import { Route } from "lucide-react";
import { ApplicationListItem } from "@/lib/api";
import { getPipelineStats } from "@/lib/insights";
import { Card, CardHeader, ProgressBar } from "./ui";

export default function PipelinePanel({ applications }: { applications: ApplicationListItem[] }) {
  const s = getPipelineStats(applications);
  const pct = (n: number) => (s.total ? Math.round((n / s.total) * 100) : 0);
  const stages = [
    { label: "Applied", count: s.total, tone: "lime" as const },
    { label: "Heard back", count: s.responded, tone: "amber" as const },
    { label: "Interviewed", count: s.interviewed, tone: "amber" as const },
    { label: "Offers", count: s.offers, tone: "lime" as const },
  ];

  return (
    <Card>
      <CardHeader icon={Route} title="Pipeline" subtitle={`${s.total} applications · ${s.active} still active`} />
      <div className="flex flex-col gap-4 px-5 pb-5">
        {stages.map((stage) => (
          <div key={stage.label}>
            <div className="mb-1.5 flex items-baseline justify-between text-sm">
              <span className="text-fg">{stage.label}</span>
              <span className="text-muted">
                <span className="font-semibold text-fg">{stage.count}</span>{" "}
                <span className="text-xs">{pct(stage.count)}%</span>
              </span>
            </div>
            <ProgressBar value={pct(stage.count)} tone={stage.tone} />
          </div>
        ))}
      </div>
    </Card>
  );
}
