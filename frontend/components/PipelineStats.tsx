import { ApplicationListItem } from "@/lib/api";
import { getPipelineStats } from "@/lib/insights";

function Stat({ label, value, detail }: { label: string; value: string | number; detail?: string }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-zinc-900">{value}</p>
      {detail && <p className="mt-0.5 text-xs text-zinc-500">{detail}</p>}
    </div>
  );
}

export default function PipelineStats({ applications }: { applications: ApplicationListItem[] }) {
  const s = getPipelineStats(applications);
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Stat label="Applications" value={s.total} detail={`${s.active} still active`} />
      <Stat label="Response rate" value={`${s.responseRate}%`} detail={`${s.responded} heard back`} />
      <Stat label="Interview rate" value={`${s.interviewRate}%`} detail={`${s.interviewed} reached interviews`} />
      <Stat label="Offers" value={s.offers} />
    </div>
  );
}
