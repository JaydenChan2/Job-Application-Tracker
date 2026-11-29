import { Status } from "@/lib/api";
import { Tag, Tone } from "./ui";

export const STATUS_TONES: Record<Status, Tone> = {
  applied: "neutral",
  oa: "blue",
  phone_screen: "amber",
  interview: "purple",
  offer: "green",
  rejected: "red",
  withdrawn: "neutral",
};

export const STATUS_LABELS: Record<Status, string> = {
  applied: "Applied",
  oa: "OA",
  phone_screen: "Phone Screen",
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

/** How far through the process an active application is, for progress bars. */
export const STATUS_PROGRESS: Partial<Record<Status, number>> = {
  applied: 20,
  oa: 40,
  phone_screen: 60,
  interview: 80,
  offer: 100,
};

export default function StatusBadge({ status }: { status: Status }) {
  return <Tag tone={STATUS_TONES[status]}>{STATUS_LABELS[status]}</Tag>;
}
