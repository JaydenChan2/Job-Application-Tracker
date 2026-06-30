"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, Application } from "@/lib/api";
import ApplicationCard from "@/components/ApplicationCard";
import StatsBar from "@/components/StatsBar";
import AddApplicationModal from "@/components/AddApplicationModal";

export default function DashboardPage() {
  const router = useRouter();
  const [applications, setApplications] = useState<Application[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    if (!localStorage.getItem("token")) {
      router.replace("/login");
      return;
    }
    api
      .get<Application[]>("/applications")
      .then((res) => setApplications(res.data))
      .catch(() => setError("Failed to load applications"));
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

      {applications && (
        <>
          <div className="mb-6">
            <StatsBar applications={applications} />
          </div>

          {applications.length === 0 ? (
            <p className="text-sm text-zinc-500">
              No applications yet. Add your first one to get started.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {applications.map((app) => (
                <ApplicationCard key={app.id} application={app} />
              ))}
            </div>
          )}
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
