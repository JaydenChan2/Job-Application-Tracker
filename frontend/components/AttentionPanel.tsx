import Link from "next/link";
import { ApplicationListItem } from "@/lib/api";
import { relativeDays } from "@/lib/dates";
import { AttentionItem, getAttentionItems } from "@/lib/insights";

function describe(item: AttentionItem): { text: string; urgent: boolean } {
  switch (item.kind) {
    case "followup":
      return {
        text: item.days < 0 ? `Follow-up overdue (${relativeDays(item.days)})` : `Follow up ${relativeDays(item.days)}`,
        urgent: item.days <= 0,
      };
    case "deadline":
      return {
        text: item.days < 0 ? `Deadline passed ${relativeDays(item.days)}` : `Deadline ${relativeDays(item.days)}`,
        urgent: item.days <= 2,
      };
    case "stale":
      return { text: `No update in ${-item.days} days — follow up?`, urgent: false };
  }
}

export default function AttentionPanel({ applications }: { applications: ApplicationListItem[] }) {
  // One row per application, listing every reason (most urgent first).
  const rows: { application: ApplicationListItem; reasons: ReturnType<typeof describe>[] }[] = [];
  for (const item of getAttentionItems(applications)) {
    const row = rows.find((r) => r.application.id === item.application.id);
    if (row) row.reasons.push(describe(item));
    else rows.push({ application: item.application, reasons: [describe(item)] });
  }
  if (rows.length === 0) return null;

  return (
    <section className="rounded-lg border border-amber-200 bg-amber-50 p-4">
      <h2 className="mb-2 text-sm font-semibold text-amber-900">Needs attention ({rows.length})</h2>
      <ul className="flex flex-col divide-y divide-amber-200/70">
        {rows.slice(0, 8).map(({ application, reasons }) => (
          <li key={application.id}>
            <Link
              href={`/applications/${application.id}`}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2 text-sm hover:underline"
            >
              <span className="font-medium text-zinc-900">
                {application.company}{" "}
                <span className="font-normal text-zinc-600">· {application.role}</span>
              </span>
              <span>
                {reasons.map(({ text, urgent }, i) => (
                  <span key={text} className={urgent ? "font-medium text-red-700" : "text-amber-800"}>
                    {i > 0 && <span className="text-amber-800"> · </span>}
                    {text}
                  </span>
                ))}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {rows.length > 8 && <p className="mt-1 text-xs text-amber-800">+ {rows.length - 8} more</p>}
    </section>
  );
}
