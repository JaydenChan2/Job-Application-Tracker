import Link from "next/link";
import { BellRing, CalendarClock, CheckCircle2, Clock, MessageCircleQuestion } from "lucide-react";
import { ApplicationListItem } from "@/lib/api";
import { relativeDays } from "@/lib/dates";
import { AttentionItem, getAttentionItems } from "@/lib/insights";
import StatusBadge from "./StatusBadge";
import { Card, CardHeader, Tag, Tone } from "./ui";

function describe(item: AttentionItem): { text: string; tone: Tone; icon: typeof Clock } {
  switch (item.kind) {
    case "followup":
      return {
        text: item.days < 0 ? `Follow-up overdue` : `Follow up ${relativeDays(item.days)}`,
        tone: item.days <= 0 ? "red" : "amber",
        icon: BellRing,
      };
    case "deadline":
      return {
        text: item.days < 0 ? `Deadline passed` : `Deadline ${relativeDays(item.days)}`,
        tone: item.days < 0 ? "red" : item.days <= 2 ? "amber" : "neutral",
        icon: CalendarClock,
      };
    case "stale":
      return { text: `No update in ${-item.days}d`, tone: "blue", icon: MessageCircleQuestion };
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

  return (
    <Card>
      <CardHeader
        icon={BellRing}
        title="Needs attention"
        subtitle={rows.length ? `${rows.length} application${rows.length === 1 ? "" : "s"} to act on` : "Nothing due right now"}
      />
      <div className="flex flex-col gap-2 px-3 pb-3">
        {rows.length === 0 && (
          <div className="flex items-center gap-2 rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">
            <CheckCircle2 className="size-4 text-accent" /> You&apos;re all caught up.
          </div>
        )}
        {rows.slice(0, 6).map(({ application, reasons }) => (
          <Link
            key={application.id}
            href={`/applications/${application.id}`}
            className="rounded-2xl border border-transparent bg-surface-2 px-4 py-3 transition hover:border-line"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-fg">{application.company}</p>
                <p className="truncate text-xs text-muted">{application.role}</p>
              </div>
              <StatusBadge status={application.status} />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {reasons.map(({ text, tone, icon: Icon }) => (
                <Tag key={text} tone={tone}>
                  <Icon className="size-3" />
                  {text}
                </Tag>
              ))}
            </div>
          </Link>
        ))}
        {rows.length > 6 && <p className="px-2 pt-1 text-xs text-subtle">+ {rows.length - 6} more</p>}
      </div>
    </Card>
  );
}
