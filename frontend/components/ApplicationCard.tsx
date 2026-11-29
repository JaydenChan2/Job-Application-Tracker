import Link from "next/link";
import { BellRing, CalendarClock, DollarSign, MapPin, Target } from "lucide-react";
import { ApplicationListItem, chanceTone, formatChance, isActive } from "@/lib/api";
import { daysUntil, formatDate, relativeDays } from "@/lib/dates";
import StatusBadge, { STATUS_PROGRESS } from "./StatusBadge";
import { Chip, ProgressBar, Tag, Tone } from "./ui";

function dueTone(days: number): Tone {
  return days < 0 ? "red" : days <= 3 ? "amber" : "neutral";
}

export function CompanyMark({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  return (
    <span
      className={
        size === "lg"
          ? "flex size-14 shrink-0 items-center justify-center rounded-2xl bg-surface-3 text-xl font-semibold text-fg"
          : "flex size-11 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-base font-semibold text-fg"
      }
    >
      {name.trim()[0]?.toUpperCase() ?? "?"}
    </span>
  );
}

export default function ApplicationCard({ application }: { application: ApplicationListItem }) {
  const active = isActive(application.status);
  const progress = STATUS_PROGRESS[application.status];
  const chance = application.interviewChance;

  return (
    <Link
      href={`/applications/${application.id}`}
      className="group flex flex-col gap-3 rounded-3xl border border-line bg-surface p-4 transition hover:border-subtle/60 hover:bg-surface-2/60"
    >
      <div className="flex items-start gap-3">
        <CompanyMark name={application.company} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="truncate font-semibold text-fg">{application.company}</h3>
            <StatusBadge status={application.status} />
          </div>
          <p className="truncate text-sm text-muted">{application.role}</p>
        </div>
      </div>

      {(application.location || application.salary) && (
        <div className="flex flex-wrap gap-1.5">
          {application.location && <Chip icon={MapPin}>{application.location}</Chip>}
          {application.salary && <Chip icon={DollarSign}>{application.salary}</Chip>}
        </div>
      )}

      {active && progress !== undefined && <ProgressBar value={progress} tone={progress === 100 ? "lime" : "amber"} />}

      <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-3 text-xs text-subtle">
        <span className="mr-auto">Applied {formatDate(application.appliedAt)}</span>
        {chance?.state === "estimate" && (
          <span title={`Estimated interview chance (likely ${formatChance(chance.low)}–${formatChance(chance.high)})`}>
            <Tag tone={chanceTone(chance.chance)}>
              <Target className="size-3" />
              {formatChance(chance.chance)} interview
            </Tag>
          </span>
        )}
        {application.deadline && active && (
          <Tag tone={dueTone(daysUntil(application.deadline))}>
            <CalendarClock className="size-3" />
            Due {relativeDays(daysUntil(application.deadline))}
          </Tag>
        )}
        {application.followUpAt && active && (
          <Tag tone={dueTone(daysUntil(application.followUpAt))}>
            <BellRing className="size-3" />
            Follow up {relativeDays(daysUntil(application.followUpAt))}
          </Tag>
        )}
      </div>
    </Link>
  );
}
