import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { extractResumeText, MAX_RESUME_BYTES } from "../src/lib/resumeText";

const fixture = (name: string) => readFileSync(join(__dirname, "fixtures", name));
const LONG = "Jane Doe. Software Engineer Intern at Acme. Skills: Python, TypeScript, React, PostgreSQL, Docker.";

describe("extractResumeText", () => {
  it("reads PDFs", async () => {
    const text = await extractResumeText(fixture("resume.pdf"), "resume.pdf");
    expect(text).toContain("Software Engineer Intern at Acme");
    expect(text).toContain("PostgreSQL, Docker");
  });

  it("reads Word documents", async () => {
    const text = await extractResumeText(fixture("resume.docx"), "Resume.DOCX");
    expect(text).toMatch(/^Jane Doe\n/);
    expect(text).toContain("TypeScript, React");
  });

  it("reads plain text and tidies whitespace", async () => {
    const text = await extractResumeText(Buffer.from(`  ${LONG}\u0000   \n\n\n\n\nEducation  \t `), "cv", "text/plain");
    expect(text).toBe(`${LONG}\n\nEducation`);
  });

  it("detects the type from the content type when the name has no extension", async () => {
    await expect(extractResumeText(fixture("resume.pdf"), "upload", "application/pdf")).resolves.toContain("Acme");
  });

  it.each([
    [Buffer.alloc(0), "a.txt", /empty/],
    [Buffer.alloc(MAX_RESUME_BYTES + 1), "a.txt", /5 MB/],
    [Buffer.from(LONG), "a.doc", /\.doc files/],
    [Buffer.from(LONG), "a.png", /PDF, DOCX, or TXT/],
    [Buffer.from("too short"), "a.txt", /Couldn't find any text/],
    [Buffer.from("%PDF-1.4 garbage"), "a.pdf", /Couldn't read that PDF/],
    [Buffer.from("not a zip"), "a.docx", /Couldn't read that Word document/],
  ])("rejects bad uploads (%#)", async (buffer, name, message) => {
    await expect(extractResumeText(buffer, name)).rejects.toThrow(message);
  });
});
