"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, Application, getErrorMessage, Status, STATUSES } from "@/lib/api";
import ApplicationCard from "@/components/ApplicationCard";
import StatsBar from "@/components/StatsBar";
import StatusBadge from "@/components/StatusBadge";
import AddApplicationModal from "@/components/AddApplicationModal";

export default function DashboardPage() {
  const router = useRouter();
  const [applications, setApplications] = useState<Application[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<Status | "all">("all");

  useEffect(() => {
    if (!localStorage.getItem("token")) {
      router.replace("/login");
      return;
    }
    api
      .get<Application[]>("/applications")
      .then((res) => setApplications(res.data))
      .catch((err) => setError(getErrorMessage(err, "Failed to load applications")));
  }, [router]);

  function handleLogout() {
    localStorage.removeItem("token");
    router.push("/login");
  }

  return (
    <div className="mx-auto min-h-screen max-w-4xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-zinc-900">Applications</h1>
        <div className="flex gap-2">
          <button
            onClick={() => setModalOpen(true)}
            className="rounded bg-zinc-900 px-4 py-2 text-sm text-white hover:bg-zinc-800"
          >
            Add Application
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

      {applications && (
        <>
          <div className="mb-6">
            <StatsBar applications={applications} />
          </div>

          <div className="mb-6 flex flex-wrap gap-2">
            <button
              onClick={() => setStatusFilter("all")}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                statusFilter === "all"
                  ? "bg-zinc-900 text-white"
                  : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
              }`}
            >
              All ({applications.length})
            </button>
            {STATUSES.map((status) => (
              <button key={status} onClick={() => setStatusFilter(status)}>
                <StatusBadge status={status} dimmed={statusFilter !== "all" && statusFilter !== status} />
              </button>
            ))}
          </div>

          {(() => {
            const filtered =
              statusFilter === "all"
                ? applications
                : applications.filter((a) => a.status === statusFilter);

            if (applications.length === 0) {
              return (
                <p className="text-sm text-zinc-500">
                  No applications yet. Add your first one to get started.
                </p>
              );
            }

            if (filtered.length === 0) {
              return (
                <p className="text-sm text-zinc-500">No applications with this status.</p>
              );
            }

            return (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {filtered.map((app) => (
                  <ApplicationCard key={app.id} application={app} />
                ))}
              </div>
            );
          })()}
        </>
      )}

      {modalOpen && (
        <AddApplicationModal
          onClose={() => setModalOpen(false)}
          onCreated={(application) =>
            setApplications((prev) => (prev ? [application, ...prev] : [application]))
          }
        />
      )}
    </div>
  );
}
