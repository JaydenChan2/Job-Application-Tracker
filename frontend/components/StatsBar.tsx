import { Application, STATUSES } from "@/lib/api";
import StatusBadge from "./StatusBadge";

export default function StatsBar({ applications }: { applications: Application[] }) {
  return (
    <div className="flex flex-wrap gap-4 rounded-lg border border-zinc-200 p-4">
      {STATUSES.map((status) => {
        const count = applications.filter((a) => a.status === status).length;
        return (
          <div key={status} className="flex items-center gap-2">
            <StatusBadge status={status} />
            <span className="text-sm font-medium text-zinc-700">{count}</span>
          </div>
        );
      })}
    </div>
  );
}
