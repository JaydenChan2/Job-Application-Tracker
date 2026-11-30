import mammoth from "mammoth";
import { ValidationError } from "./validate";

// pdfjs-dist (Mozilla's PDF.js) is ESM-only. With "module": "CommonJS" this
// import() compiles to require(), which loads ES modules on Node >= 22.12
// (pdfjs-dist itself needs >= 22.13). It also works in the test runner, unlike
// the `new Function("return import()")` trick used before.

interface PdfJs {
  getDocument(params: Record<string, unknown>): {
    promise: Promise<{
      numPages: number;
      getPage(n: number): Promise<{ getTextContent(): Promise<{ items: { str?: string; hasEOL?: boolean }[] }> }>;
    }>;
    destroy(): Promise<void>;
  };
}
let pdfjs: Promise<PdfJs> | undefined;

const MAX_PDF_PAGES = 15;

async function pdfToText(buffer: Buffer) {
  pdfjs ??= import("pdfjs-dist/legacy/build/pdf.mjs") as unknown as Promise<PdfJs>;
  const task = (await pdfjs).getDocument({
    data: new Uint8Array(buffer), // copy: pdf.js may detach/transfer the buffer
    isEvalSupported: false, // never evaluate code from the PDF
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  });
  try {
    const doc = await task.promise;
    let text = "";
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PDF_PAGES); n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      for (const item of items) {
        if (typeof item.str !== "string") continue;
        text += item.str + (item.hasEOL ? "\n" : " ");
      }
      text += "\n";
    }
    return text;
  } finally {
    await task.destroy();
  }
}

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
const MAX_TEXT_CHARS = 100_000;

function kind(name: string, type?: string) {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "pdf" || type === "application/pdf") return "pdf";
  if (ext === "docx" || type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return "docx";
  if (ext === "txt" || ext === "md" || type?.startsWith("text/")) return "text";
  if (ext === "doc" || type === "application/msword") return "doc";
  return "unknown";
}

/** Extract plain text from an uploaded resume (PDF, DOCX, or TXT). */
export async function extractResumeText(buffer: Buffer, name: string, type?: string): Promise<string> {
  if (buffer.length === 0) throw new ValidationError("The file is empty");
  if (buffer.length > MAX_RESUME_BYTES) throw new ValidationError("Resume must be 5 MB or smaller");

  let text: string;
  switch (kind(name, type)) {
    case "pdf":
      try {
        text = await pdfToText(buffer);
      } catch (err) {
        console.warn("PDF parse failed:", (err as Error)?.message);
        throw new ValidationError("Couldn't read that PDF. Try exporting it again or uploading a DOCX.");
      }
      break;
    case "docx":
      try {
        text = (await mammoth.extractRawText({ buffer })).value;
      } catch (err) {
        console.warn("DOCX parse failed:", err);
        throw new ValidationError("Couldn't read that Word document. Try saving it as PDF.");
      }
      break;
    case "text":
      text = buffer.toString("utf8");
      break;
    case "doc":
      throw new ValidationError("Old .doc files aren't supported. Save it as PDF or DOCX.");
    default:
      throw new ValidationError("Upload a PDF, DOCX, or TXT file");
  }

  text = text
    .replace(/\u0000/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text.length < 50) {
    throw new ValidationError("Couldn't find any text in that file. If it's a scanned PDF, upload a text-based version.");
  }
  return text.slice(0, MAX_TEXT_CHARS);
}
