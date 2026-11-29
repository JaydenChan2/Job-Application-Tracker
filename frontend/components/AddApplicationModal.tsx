"use client";

import { FormEvent, useState } from "react";
import { api, getErrorMessage, Application } from "@/lib/api";

export default function AddApplicationModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (application: Application) => void;
}) {
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [jobUrl, setJobUrl] = useState("");
  const [deadline, setDeadline] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.post<Application>("/applications", {
        company,
        role,
        jobUrl: jobUrl || undefined,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-lg">
        <h2 className="mb-4 text-lg font-semibold text-zinc-900">Add Application</h2>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <input
            className="rounded border border-zinc-300 px-3 py-2 text-sm"
            placeholder="Company"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            required
          />
          <input
            className="rounded border border-zinc-300 px-3 py-2 text-sm"
            placeholder="Role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            required
          />
          <input
            className="rounded border border-zinc-300 px-3 py-2 text-sm"
            placeholder="Job URL (optional)"
            value={jobUrl}
            onChange={(e) => setJobUrl(e.target.value)}
          />
          <label className="text-xs font-medium text-zinc-600">
            Deadline (optional)
            <input
              type="date"
              className="mt-1 w-full rounded border border-zinc-300 px-3 py-2 text-sm"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
            />
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="mt-2 flex justify-end gap-2">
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
