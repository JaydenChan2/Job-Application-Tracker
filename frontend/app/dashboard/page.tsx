"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApplicationListItem, getErrorMessage, Status, STATUSES } from "@/lib/api";
import { downloadApplicationsCsv } from "@/lib/csv";
import ApplicationCard from "@/components/ApplicationCard";
import AttentionPanel from "@/components/AttentionPanel";
import PipelineStats from "@/components/PipelineStats";
import StatusBadge from "@/components/StatusBadge";
import AddApplicationModal from "@/components/AddApplicationModal";

type SortKey = "recent" | "applied" | "deadline" | "company";

const SORT_LABELS: Record<SortKey, string> = {
  recent: "Recently updated",
  applied: "Date applied",
  deadline: "Deadline (soonest)",
  company: "Company (A–Z)",
};

function sortApplications(list: ApplicationListItem[], sort: SortKey) {
  const sorted = [...list];
  switch (sort) {
    case "recent":
      return sorted.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    case "applied":
      return sorted.sort((a, b) => b.appliedAt.localeCompare(a.appliedAt));
    case "deadline":
      // Applications without a deadline go last.
      return sorted.sort((a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"));
    case "company":
      return sorted.sort((a, b) => a.company.localeCompare(b.company, undefined, { sensitivity: "base" }));
  }
}

export default function DashboardPage() {
  const router = useRouter();
  const [applications, setApplications] = useState<ApplicationListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<Status | "all">("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("recent");

  useEffect(() => {
    if (!localStorage.getItem("token")) {
      router.replace("/login");
      return;
    }
    api
      .get<ApplicationListItem[]>("/applications")
      .then((res) => setApplications(res.data))
      .catch((err) => setError(getErrorMessage(err, "Failed to load applications")));
  }, [router]);

  const closeModal = useCallback(() => setModalOpen(false), []);

  const visible = useMemo(() => {
    if (!applications) return [];
    const q = search.trim().toLowerCase();
    const filtered = applications.filter(
      (a) =>
        (statusFilter === "all" || a.status === statusFilter) &&
        (!q ||
          [a.company, a.role, a.location ?? ""].some((field) => field.toLowerCase().includes(q)))
    );
    return sortApplications(filtered, sort);
  }, [applications, statusFilter, search, sort]);

  function handleLogout() {
    localStorage.removeItem("token");
    router.push("/login");
  }

  return (
    <div className="mx-auto min-h-screen w-full max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-zinc-900">Applications</h1>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setModalOpen(true)}
            className="rounded bg-zinc-900 px-4 py-2 text-sm text-white hover:bg-zinc-800"
          >
            Add application
          </button>
          <button
            onClick={() => applications && downloadApplicationsCsv(visible)}
            disabled={!applications || visible.length === 0}
            className="rounded border border-zinc-300 px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
            title="Download the applications currently shown as a CSV file"
          >
            Export CSV
          </button>
          <button
            onClick={handleLogout}
            className="rounded border border-zinc-300 px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-100"
          >
            Log out
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {!applications && !error && <p className="text-sm text-zinc-500">Loading...</p>}

      {applications && applications.length === 0 && (
        <div className="rounded-lg border border-dashed border-zinc-300 p-10 text-center">
          <p className="font-medium text-zinc-900">No applications yet</p>
          <p className="mt-1 text-sm text-zinc-500">
            Add your first one to start tracking deadlines, follow-ups, and responses.
          </p>
          <button
            onClick={() => setModalOpen(true)}
            className="mt-4 rounded bg-zinc-900 px-4 py-2 text-sm text-white hover:bg-zinc-800"
          >
            Add application
          </button>
        </div>
      )}

      {applications && applications.length > 0 && (
        <div className="flex flex-col gap-6">
          <PipelineStats applications={applications} />
          <AttentionPanel applications={applications} />

          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="search"
                placeholder="Search company, role, or location"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="flex-1 rounded border border-zinc-300 px-3 py-2 text-sm"
              />
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as SortKey)}
                className="rounded border border-zinc-300 px-3 py-2 text-sm"
                aria-label="Sort by"
              >
                {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
                  <option key={key} value={key}>
                    Sort: {SORT_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setStatusFilter("all")}
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  statusFilter === "all"
                    ? "bg-zinc-900 text-white"
                    : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                }`}
              >
                All {applications.length}
              </button>
              {STATUSES.map((status) => {
                const count = applications.filter((a) => a.status === status).length;
                return (
                  <button
                    key={status}
                    onClick={() => setStatusFilter(statusFilter === status ? "all" : status)}
                    aria-pressed={statusFilter === status}
                  >
                    <StatusBadge
                      status={status}
                      count={count}
                      dimmed={statusFilter !== "all" && statusFilter !== status}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {visible.length === 0 ? (
            <p className="text-sm text-zinc-500">No applications match these filters.</p>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((app) => (
                <ApplicationCard key={app.id} application={app} />
              ))}
            </div>
          )}
        </div>
      )}

      {modalOpen && (
        <AddApplicationModal
          onClose={closeModal}
          onCreated={(application) =>
            setApplications((prev) => (prev ? [application, ...prev] : [application]))
          }
        />
      )}
    </div>
  );
}
