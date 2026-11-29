"use client";

import { FormEvent, useEffect, useState } from "react";
import { api, getErrorMessage, ApplicationListItem, Status, STATUSES } from "@/lib/api";
import { todayInput } from "@/lib/dates";
import { STATUS_LABELS } from "./StatusBadge";

const inputClass = "w-full rounded border border-zinc-300 px-3 py-2 text-sm";
const labelClass = "flex flex-col gap-1 text-xs font-medium text-zinc-600";

export default function AddApplicationModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (application: ApplicationListItem) => void;
}) {
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [jobUrl, setJobUrl] = useState("");
  const [location, setLocation] = useState("");
  const [salary, setSalary] = useState("");
  const [status, setStatus] = useState<Status>("applied");
  const [appliedAt, setAppliedAt] = useState(todayInput);
  const [deadline, setDeadline] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.post<ApplicationListItem>("/applications", {
        company,
        role,
        status,
        jobUrl: jobUrl || undefined,
        location: location || undefined,
        salary: salary || undefined,
        appliedAt: appliedAt || undefined,
        deadline: deadline || undefined,
      });
      onCreated(res.data);
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, "Failed to create application"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-application-title"
        className="w-full max-w-lg rounded-lg bg-white p-6 shadow-lg"
      >
        <h2 id="add-application-title" className="mb-4 text-lg font-semibold text-zinc-900">
          Add application
        </h2>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className={labelClass}>
            Company *
            <input className={inputClass} value={company} onChange={(e) => setCompany(e.target.value)} required autoFocus />
          </label>
          <label className={labelClass}>
            Role *
            <input className={inputClass} value={role} onChange={(e) => setRole(e.target.value)} required />
          </label>
          <label className={`${labelClass} sm:col-span-2`}>
            Job posting URL
            <input
              className={inputClass}
              placeholder="https://..."
              value={jobUrl}
              onChange={(e) => setJobUrl(e.target.value)}
            />
          </label>
          <label className={labelClass}>
            Location
            <input
              className={inputClass}
              placeholder="e.g. Toronto / Remote"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
          </label>
          <label className={labelClass}>
            Salary / pay
            <input
              className={inputClass}
              placeholder="e.g. $28/hr"
              value={salary}
              onChange={(e) => setSalary(e.target.value)}
            />
          </label>
          <label className={labelClass}>
            Status
            <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value as Status)}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            Date applied
            <input type="date" className={inputClass} value={appliedAt} onChange={(e) => setAppliedAt(e.target.value)} />
          </label>
          <label className={labelClass}>
            Deadline
            <input type="date" className={inputClass} value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </label>

          {error && <p className="text-sm text-red-600 sm:col-span-2">{error}</p>}
          <div className="mt-2 flex justify-end gap-2 sm:col-span-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded bg-zinc-900 px-4 py-2 text-sm text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              {submitting ? "Adding..." : "Add"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
