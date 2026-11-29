"use client";

import { useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, CheckCircle2, Info, Lightbulb, Minus, Target } from "lucide-react";
import { api, chanceTone, formatChance, getErrorMessage, Prediction, PredictionFactor, Resume } from "@/lib/api";
import { Card, CardHeader, cx, FieldLabel, inputClass, Tag } from "./ui";

const RING: Record<"green" | "amber" | "red", string> = {
  green: "text-emerald-400",
  amber: "text-amber-400",
  red: "text-red-400",
};

function Gauge({ chance, low, high }: { chance: number; low: number; high: number }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const tone = chanceTone(chance);
  return (
    <div className="relative size-28 shrink-0">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="9" className="stroke-surface-3" />
        {/* likely range, faint */}
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          strokeWidth="9"
          stroke="currentColor"
          className={cx(RING[tone], "opacity-25")}
          strokeDasharray={`${(c * (high - low)) / 100} ${c}`}
          strokeDashoffset={(-c * low) / 100}
        />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          strokeWidth="9"
          strokeLinecap="round"
          stroke="currentColor"
          className={RING[tone]}
          strokeDasharray={`${Math.max(1, (c * chance) / 100)} ${c}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-semibold text-fg">{formatChance(chance)}</span>
        <span className="text-[10px] text-subtle">interview</span>
      </div>
    </div>
  );
}

function oddsLabel(odds: number) {
  if (odds >= 1.05) return `${odds >= 10 ? Math.round(odds) : odds.toFixed(1)}× odds`;
  if (odds <= 0.95) return `÷${(1 / odds >= 10 ? Math.round(1 / odds) : (1 / odds).toFixed(1))} odds`;
  return "neutral";
}

function FactorRow({ factor }: { factor: PredictionFactor }) {
  const up = factor.odds >= 1.05;
  const down = factor.odds <= 0.95;
  const Icon = up ? ArrowUpRight : down ? ArrowDownRight : factor.odds === 1 && factor.impact === 0 ? CheckCircle2 : Minus;
  return (
    <li className="flex gap-3">
      <span
        className={cx(
          "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full",
          up ? "bg-emerald-400/10 text-emerald-300" : down ? "bg-red-400/10 text-red-300" : "bg-white/5 text-muted"
        )}
      >
        <Icon className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-sm font-medium text-fg">{factor.label}</p>
          {(up || down) && (
            <span className={cx("shrink-0 text-xs font-medium", up ? "text-emerald-300" : "text-red-300")}>
              {oddsLabel(factor.odds)}
            </span>
          )}
        </div>
        <p className="text-xs text-subtle">{factor.detail}</p>
      </div>
    </li>
  );
}

/**
 * Estimated chance of getting an interview, with what drives it and what would
 * raise it. `refreshKey` should change whenever the application changes.
 */
export default function InterviewChanceCard({
  applicationId,
  resumeId,
  refreshKey,
  onResumeChange,
}: {
  applicationId: string;
  resumeId: string | null;
  refreshKey: string;
  onResumeChange: (resumeId: string | null) => void;
}) {
  const [prediction, setPrediction] = useState<Prediction | null>(null);
  const [resumes, setResumes] = useState<Resume[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .get<Prediction>(`/applications/${applicationId}/prediction`)
      .then((res) => !cancelled && (setPrediction(res.data), setError(null)))
      .catch((err) => !cancelled && setError(getErrorMessage(err, "Couldn't estimate interview chance")));
    return () => {
      cancelled = true;
    };
  }, [applicationId, refreshKey]);

  useEffect(() => {
    api
      .get<Resume[]>("/resumes")
      .then((res) => setResumes(res.data))
      .catch(() => setResumes([]));
  }, []);

  const resumePicker = resumes && resumes.length > 0 && (
    <FieldLabel label="Resume used">
      <select
        className={inputClass}
        value={resumeId ?? ""}
        onChange={(e) => onResumeChange(e.target.value || null)}
      >
        <option value="">No resume selected</option>
        {resumes.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </select>
    </FieldLabel>
  );

  if (error) {
    return (
      <Card>
        <CardHeader icon={Target} title="Interview chance" />
        <p className="px-5 pb-5 text-sm text-red-300">{error}</p>
      </Card>
    );
  }
  if (!prediction) {
    return (
      <Card>
        <CardHeader icon={Target} title="Interview chance" subtitle="Estimating…" />
        <div className="mx-5 mb-5 h-28 animate-pulse rounded-2xl bg-surface-2" />
      </Card>
    );
  }

  if (prediction.state !== "estimate") {
    const reached = prediction.state === "reached";
    return (
      <Card>
        <CardHeader icon={Target} title="Interview chance" />
        <div className="flex items-center gap-3 px-5 pb-5">
          <Tag tone={reached ? "green" : "neutral"}>{reached ? "Interview reached" : "Closed"}</Tag>
          <p className="text-sm text-muted">
            {reached ? "You got the interview. Nothing left to predict." : "This application is closed."}
          </p>
        </div>
      </Card>
    );
  }

  const { chance, low, high, confidence, factors, suggestions, basis } = prediction;
  const missingInputs = [!basis.hasResume && "a resume", !basis.hasDescription && "the job description"].filter(Boolean);

  return (
    <Card>
      <CardHeader
        icon={Target}
        title="Interview chance"
        subtitle="Estimate of reaching a phone screen or interview"
        action={
          <Tag tone={confidence === "high" ? "green" : confidence === "medium" ? "amber" : "neutral"}>
            {confidence} confidence
          </Tag>
        }
      />
      <div className="flex flex-col gap-5 px-5 pb-5">
        <div className="flex items-center gap-4">
          <Gauge chance={chance} low={low} high={high} />
          <div className="min-w-0 text-sm">
            <p className="text-fg">
              About <span className="font-semibold">{formatChance(chance)}</span>
            </p>
            <p className="text-xs text-muted">
              Likely range {formatChance(low)}–{formatChance(high)}
            </p>
            {basis.matchScore !== null && (
              <p className="mt-2 text-xs text-muted">
                Resume match <span className="font-medium text-fg">{basis.matchScore}%</span>
              </p>
            )}
          </div>
        </div>

        {missingInputs.length > 0 && (
          <div className="flex gap-2 rounded-2xl bg-surface-2 px-3 py-2.5 text-xs text-muted">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            <span>
              Add {missingInputs.join(" and ")} to get a sharper estimate. Without {missingInputs.length > 1 ? "them" : "it"},
              this is mostly your baseline rate.
            </span>
          </div>
        )}

        {resumePicker}

        {factors.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-medium text-muted">What&apos;s driving it</p>
            <ul className="flex flex-col gap-3">
              {factors.map((f) => (
                <FactorRow key={f.label} factor={f} />
              ))}
            </ul>
          </div>
        )}

        {suggestions.length > 0 && (
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted">
              <Lightbulb className="size-3.5" /> Ways to improve your odds
            </p>
            <ul className="flex flex-col gap-1.5">
              {suggestions.map((s) => (
                <li key={s.label} className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2 text-sm">
                  <span className="min-w-0 text-fg">{s.label}</span>
                  <span className="shrink-0 text-xs text-emerald-300">→ {formatChance(s.chance)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="text-[11px] leading-relaxed text-subtle">
          {basis.outcomes > 0
            ? `Calibrated on ${basis.outcomes} of your past application${basis.outcomes === 1 ? "" : "s"} with a known outcome (${basis.interviewed} reached an interview), on top of typical hiring-funnel rates.`
            : "Based on typical hiring-funnel rates for now. It will calibrate to your own results as applications get responses."}{" "}
          An estimate, not a guarantee.
        </p>
      </div>
    </Card>
  );
}
