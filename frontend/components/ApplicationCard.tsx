import Link from "next/link";
import { Application, isActive } from "@/lib/api";
import { daysUntil, formatDate, relativeDays } from "@/lib/dates";
import StatusBadge from "./StatusBadge";

function DueChip({ label, iso, active }: { label: string; iso: string; active: boolean }) {
  const days = daysUntil(iso);
  const tone = !active
    ? "bg-zinc-100 text-zinc-500"
    : days < 0
      ? "bg-red-100 text-red-700"
      : days <= 3
        ? "bg-amber-100 text-amber-800"
        : "bg-zinc-100 text-zinc-600";
  return (
    <span className={`rounded px-1.5 py-0.5 ${tone}`} title={formatDate(iso)}>
      {label} {relativeDays(days)}
    </span>
  );
}

export default function ApplicationCard({ application }: { application: Application }) {
  const active = isActive(application.status);
  const meta = [application.location, application.salary].filter(Boolean).join(" · ");

  return (
    <Link
      href={`/applications/${application.id}`}
      className="flex flex-col rounded-lg border border-zinc-200 bg-white p-4 transition-colors hover:border-zinc-400"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate font-semibold text-zinc-900">{application.company}</h3>
          <p className="truncate text-sm text-zinc-600">{application.role}</p>
          {meta && <p className="mt-0.5 truncate text-xs text-zinc-500">{meta}</p>}
        </div>
        <StatusBadge status={application.status} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
        <span>Applied {formatDate(application.appliedAt)}</span>
        {application.deadline && <DueChip label="Deadline" iso={application.deadline} active={active} />}
        {application.followUpAt && active && (
          <DueChip label="Follow up" iso={application.followUpAt} active={active} />
        )}
      </div>
    </Link>
  );
}
