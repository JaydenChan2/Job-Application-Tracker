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
