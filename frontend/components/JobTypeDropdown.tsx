"use client";

import { useEffect, useRef, useState } from "react";
import { Briefcase, Check, ChevronDown } from "lucide-react";
import { JOB_TYPE_LABELS, JobType } from "@/lib/api";
import { cx } from "./ui";

const ORDER: JobType[] = ["internship", "full_time", "part_time", "contract"];
const SHORT: Record<JobType, string> = {
  internship: "Internships",
  full_time: "Full-time",
  part_time: "Part-time",
  contract: "Contract",
};

function summary(selected: JobType[]) {
  if (!selected.length || selected.length === ORDER.length) return "All job types";
  if (selected.length <= 2) return ORDER.filter((t) => selected.includes(t)).map((t) => SHORT[t]).join(", ");
  return `${selected.length} job types`;
}

/** Multi-select dropdown for the employment types to show. Empty selection = all. */
export default function JobTypeDropdown({
  selected,
  onChange,
  counts,
}: {
  selected: JobType[];
  onChange: (types: JobType[]) => void;
  /** Matches per type with the other filters applied. */
  counts?: Partial<Record<JobType, number>>;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle(type: JobType) {
    const next = selected.includes(type) ? selected.filter((t) => t !== type) : [...selected, type];
    // Everything ticked means the same as no filter.
    onChange(next.length === ORDER.length ? [] : ORDER.filter((t) => next.includes(t)));
  }

  const filtered = selected.length > 0;

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cx(
          "inline-flex h-10 items-center gap-2 rounded-full border bg-surface px-4 text-sm transition",
          filtered ? "border-accent/50 text-fg" : "border-line text-fg hover:border-subtle/60"
        )}
      >
        <Briefcase className={cx("size-4", filtered ? "text-accent" : "text-muted")} />
        {summary(selected)}
        <ChevronDown className={cx("size-3.5 text-subtle transition", open && "rotate-180")} />
      </button>

      {open && (
        <div
          role="listbox"
          aria-multiselectable="true"
          aria-label="Employment types"
          className="absolute top-full right-0 z-50 mt-2 w-64 rounded-2xl border border-line bg-surface p-1.5 shadow-2xl shadow-black/40"
        >
          <p className="px-3 pt-1.5 pb-1 text-[11px] font-medium text-subtle">Show jobs that are</p>
          {ORDER.map((type) => {
            const checked = selected.includes(type);
            return (
              <button
                key={type}
                type="button"
                role="option"
                aria-selected={checked}
                onClick={() => toggle(type)}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-muted transition hover:bg-surface-2 hover:text-fg"
              >
                <span
                  className={cx(
                    "flex size-4 shrink-0 items-center justify-center rounded border transition",
                    checked ? "border-accent bg-accent text-accent-fg" : "border-subtle"
                  )}
                >
                  {checked && <Check className="size-3" strokeWidth={3} />}
                </span>
                <span className={cx("flex-1", checked && "text-fg")}>{JOB_TYPE_LABELS[type]}</span>
                {counts && <span className="text-xs text-subtle">{counts[type] ?? 0}</span>}
              </button>
            );
          })}
          <div className="my-1 h-px bg-line" />
          <button
            type="button"
            onClick={() => onChange([])}
            disabled={!filtered}
            className="w-full rounded-xl px-3 py-2 text-left text-xs text-muted transition hover:bg-surface-2 hover:text-fg disabled:opacity-40 disabled:hover:bg-transparent"
          >
            Show all job types
          </button>
        </div>
      )}
    </div>
  );
}
