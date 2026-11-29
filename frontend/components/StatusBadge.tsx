import { Status } from "@/lib/api";

const STYLES: Record<Status, string> = {
  applied: "bg-zinc-100 text-zinc-700",
  oa: "bg-blue-100 text-blue-700",
  phone_screen: "bg-yellow-100 text-yellow-700",
  interview: "bg-purple-100 text-purple-700",
  offer: "bg-green-100 text-green-700",
  rejected: "bg-red-100 text-red-700",
  withdrawn: "bg-zinc-200 text-zinc-500",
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

export default function StatusBadge({
  status,
  dimmed = false,
  count,
}: {
  status: Status;
  dimmed?: boolean;
  count?: number;
}) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${STYLES[status]} ${
        dimmed ? "opacity-40" : ""
      }`}
    >
      {STATUS_LABELS[status]}
      {count !== undefined && <span className="ml-1 opacity-70">{count}</span>}
    </span>
  );
}
