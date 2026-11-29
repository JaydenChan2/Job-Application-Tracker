import { ApplicationListItem, isActive, Status } from "./api";
import { daysSince, daysUntil } from "./dates";

export const STALE_AFTER_DAYS = 14;

export type AttentionKind = "followup" | "deadline" | "stale";

export interface AttentionItem {
  application: ApplicationListItem;
  kind: AttentionKind;
  /** Days until due (negative = overdue). For "stale", negative days since last update. */
  days: number;
}

/**
 * Things the user should act on: follow-ups that are due, deadlines in the next
 * week (or just missed), and active applications with no update in a while.
 * Sorted most urgent first.
 */
export function getAttentionItems(applications: ApplicationListItem[]): AttentionItem[] {
  const items: AttentionItem[] = [];

  for (const application of applications) {
    if (!isActive(application.status)) continue;

    if (application.followUpAt) {
      const days = daysUntil(application.followUpAt);
      if (days <= 2) items.push({ application, kind: "followup", days });
    }

    if (application.deadline) {
      const days = daysUntil(application.deadline);
      if (days >= -3 && days <= 7) items.push({ application, kind: "deadline", days });
    }

    // Offers are waiting on *you*, not the company, so they're never "stale".
    if (!application.followUpAt && application.status !== "offer") {
      const idle = daysSince(application.updatedAt);
      if (idle >= STALE_AFTER_DAYS) items.push({ application, kind: "stale", days: -idle });
    }
  }

  return items.sort((a, b) => a.days - b.days);
}

const RESPONDED: Status[] = ["oa", "phone_screen", "interview", "offer", "rejected"];
const INTERVIEWED: Status[] = ["phone_screen", "interview", "offer"];

function everReached(application: ApplicationListItem, statuses: Status[]) {
  return (
    statuses.includes(application.status) ||
    (application.statusHistory ?? []).some((h) => statuses.includes(h.newStatus as Status))
  );
}

export function getPipelineStats(applications: ApplicationListItem[]) {
  const total = applications.length;
  const active = applications.filter((a) => isActive(a.status)).length;
  const responded = applications.filter((a) => everReached(a, RESPONDED)).length;
  const interviewed = applications.filter((a) => everReached(a, INTERVIEWED)).length;
  const offers = applications.filter((a) => everReached(a, ["offer"])).length;
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);

  return {
    total,
    active,
    responded,
    responseRate: pct(responded),
    interviewed,
    interviewRate: pct(interviewed),
    offers,
  };
}

// ---------- Resume match vs. interviews ----------

/** Applications needed (with a match score and an outcome) before estimating. */
export const MIN_OUTCOMES = 10;
const MIN_BUCKET = 3;
/** "Applied" for this long with no change counts as no response. */
const NO_RESPONSE_AFTER_DAYS = 21;

export const MATCH_BUCKETS = [
  { key: "strong", label: "Strong match", range: "70+", min: 70, max: 101 },
  { key: "partial", label: "Partial match", range: "40–69", min: 40, max: 70 },
  { key: "weak", label: "Weak match", range: "<40", min: 0, max: 40 },
] as const;

export function matchBucket(score: number) {
  return MATCH_BUCKETS.find((b) => score >= b.min && score < b.max)!;
}

// Do we know how this one turned out? Withdrawn ones say nothing about the employer.
function hasOutcome(a: ApplicationListItem) {
  if (a.status === "withdrawn") return false;
  if (a.status !== "applied") return true;
  return daysSince(a.appliedAt) >= NO_RESPONSE_AFTER_DAYS;
}

export function getMatchInsights(applications: ApplicationListItem[], excludeId?: string) {
  const scored = applications.filter((a) => a.id !== excludeId && a.matchScore != null && hasOutcome(a));
  const buckets = MATCH_BUCKETS.map((bucket) => {
    const inBucket = scored.filter((a) => a.matchScore! >= bucket.min && a.matchScore! < bucket.max);
    const interviewed = inBucket.filter((a) => everReached(a, INTERVIEWED)).length;
    return { ...bucket, total: inBucket.length, interviewed, rate: inBucket.length ? interviewed / inBucket.length : null };
  });
  const interviewed = scored.filter((a) => everReached(a, INTERVIEWED)).length;
  return {
    sample: scored.length,
    enough: scored.length >= MIN_OUTCOMES,
    overallRate: scored.length ? interviewed / scored.length : null,
    buckets,
  };
}

export type InterviewEstimate =
  | { kind: "estimate"; rate: number; sample: number; interviewed: number; bucketLabel: string }
  | { kind: "overall"; rate: number; sample: number; bucketLabel: string }
  | { kind: "not_enough"; have: number; need: number };

/** Interview chance for one application, from the user's own past results at a similar match. */
export function estimateInterviewChance(
  application: Pick<ApplicationListItem, "id" | "matchScore">,
  applications: ApplicationListItem[]
): InterviewEstimate | null {
  if (application.matchScore == null) return null;
  const insights = getMatchInsights(applications, application.id);
  if (!insights.enough) return { kind: "not_enough", have: insights.sample, need: MIN_OUTCOMES };
  const bucket = insights.buckets.find((b) => b.key === matchBucket(application.matchScore!).key)!;
  if (bucket.total >= MIN_BUCKET) {
    return { kind: "estimate", rate: bucket.rate!, sample: bucket.total, interviewed: bucket.interviewed, bucketLabel: bucket.label.toLowerCase() };
  }
  return { kind: "overall", rate: insights.overallRate!, sample: insights.sample, bucketLabel: bucket.label.toLowerCase() };
}
