import Link from "next/link";
import { ArrowUpRight, Briefcase, Check, DollarSign, EyeOff, Globe, MapPin, Plus } from "lucide-react";
import { JOB_TYPE_LABELS, JobSuggestion } from "@/lib/api";
import { CompanyMark } from "./ApplicationCard";
import { Button, buttonClass, Chip, ProgressBar, Tag, Tone } from "./ui";

export function scoreTone(score: number): Tone {
  return score >= 75 ? "lime" : score >= 60 ? "green" : "amber";
}

function postedLabel(iso: string, now: number) {
  const hours = (now - new Date(iso).getTime()) / 3_600_000;
  if (hours < 1) return "Posted just now";
  if (hours < 24) return `Posted ${Math.floor(hours)}h ago`;
  const days = Math.floor(hours / 24);
  return `Posted ${days === 1 ? "yesterday" : `${days} days ago`}`;
}

const SOURCE_LABELS = { greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby" } as const;
const MAX_MATCHED = 8;
const MAX_MISSING = 5;

export default function JobSuggestionCard({
  job,
  now,
  trackedId,
  busy,
  onTrack,
  onDismiss,
}: {
  job: JobSuggestion;
  /** Reference time for "posted N days ago". */
  now: number;
  trackedId?: string;
  busy?: boolean;
  onTrack: () => void;
  onDismiss: () => void;
}) {
  const isNew = now - new Date(job.postedAt).getTime() < 48 * 3_600_000;
  const [firstLocation, ...otherLocations] = job.locations;

  return (
    <article className="flex flex-col gap-3 rounded-3xl border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        <CompanyMark name={job.company} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="truncate font-semibold text-fg">{job.company}</h3>
            <Tag tone={scoreTone(job.score)} className="text-xs">
              {job.score}% match
            </Tag>
          </div>
          <p className="text-sm text-muted">{job.title}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {firstLocation && (
          <Chip icon={MapPin}>
            {firstLocation}
            {otherLocations.length > 0 && ` +${otherLocations.length} more`}
          </Chip>
        )}
        {job.remote && <Chip icon={Globe}>Remote</Chip>}
        <Chip icon={Briefcase}>{JOB_TYPE_LABELS[job.jobType]}</Chip>
        {job.salary && <Chip icon={DollarSign}>{job.salary}</Chip>}
      </div>

      <ProgressBar value={job.score} tone={job.score >= 75 ? "lime" : "amber"} />

      <ul className="flex flex-col gap-0.5 text-xs text-muted">
        {job.reasons.map((reason) => (
          <li key={reason} className="flex gap-1.5">
            <Check className="mt-0.5 size-3 shrink-0 text-accent" />
            {reason}
          </li>
        ))}
        {!job.fitsLevel && (
          <li className="text-amber-300">This role may be above your experience level.</li>
        )}
      </ul>

      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap gap-1">
          {job.matchedKeywords.slice(0, MAX_MATCHED).map((k) => (
            <Tag key={k} tone="green">
              {k}
            </Tag>
          ))}
          {job.matchedKeywords.length > MAX_MATCHED && (
            <Tag tone="green">+{job.matchedKeywords.length - MAX_MATCHED}</Tag>
          )}
        </div>
        {job.missingKeywords.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-0.5 text-[11px] text-subtle">Missing:</span>
            {job.missingKeywords.slice(0, MAX_MISSING).map((k) => (
              <Tag key={k}>{k}</Tag>
            ))}
            {job.missingKeywords.length > MAX_MISSING && <Tag>+{job.missingKeywords.length - MAX_MISSING}</Tag>}
          </div>
        )}
      </div>

      <div className="mt-auto flex flex-col gap-2.5 border-t border-line pt-3">
        <span className="flex items-center gap-1.5 text-xs text-subtle">
          {isNew && <Tag tone="lime">New</Tag>}
          <span title={new Date(job.postedAt).toLocaleString()}>{postedLabel(job.postedAt, now)}</span>
          <span aria-hidden>·</span>
          <span>{SOURCE_LABELS[job.source]}</span>
        </span>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {trackedId ? (
            <Link href={`/applications/${trackedId}`} className={buttonClass("secondary", "sm")}>
              <Check className="size-3.5 text-accent" />
              Tracked
            </Link>
          ) : (
            <>
              <Button
                size="sm"
                variant="ghost"
                icon={EyeOff}
                onClick={onDismiss}
                disabled={busy}
                title="Hide this role"
                className="mr-auto"
              >
                Not interested
              </Button>
              <Button
                size="sm"
                icon={Plus}
                onClick={onTrack}
                disabled={busy}
                title="Add to your applications with this resume and the full job description"
              >
                Mark applied
              </Button>
            </>
          )}
          <a href={job.url} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "sm")}>
            View posting
            <ArrowUpRight className="size-3.5" />
          </a>
        </div>
      </div>
    </article>
  );
}
