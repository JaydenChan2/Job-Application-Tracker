"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BellRing,
  Briefcase,
  Download,
  MessagesSquare,
  Plus,
  Trophy,
  Users,
} from "lucide-react";
import { api, ApplicationListItem, getErrorMessage, isActive, Status, STATUSES } from "@/lib/api";
import { downloadApplicationsCsv } from "@/lib/csv";
import { getAttentionItems, getPipelineStats } from "@/lib/insights";
import AppShell, { StatChip } from "@/components/AppShell";
import ApplicationCard from "@/components/ApplicationCard";
import AttentionPanel from "@/components/AttentionPanel";
import PipelinePanel from "@/components/PipelinePanel";
import { STATUS_LABELS } from "@/components/StatusBadge";
import AddApplicationModal from "@/components/AddApplicationModal";
import { Button, Card, cx, Toggle } from "@/components/ui";

type SortKey = "recent" | "applied" | "deadline" | "chance" | "company";

const SORT_LABELS: Record<SortKey, string> = {
  recent: "Recently updated",
  applied: "Date applied",
  deadline: "Deadline (soonest)",
  chance: "Interview chance",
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
    case "chance": {
      // Highest estimate first; reached-interview next, then no estimate, then closed.
      const rank = (a: ApplicationListItem) => {
        const c = a.interviewChance;
        if (!c) return -1;
        if (c.state === "estimate") return c.chance;
        return c.state === "reached" ? -0.5 : -2;
      };
      return sorted.sort((a, b) => rank(b) - rank(a));
    }
    case "company":
      return sorted.sort((a, b) => a.company.localeCompare(b.company, undefined, { sensitivity: "base" }));
  }
}

const todayLabel = () =>
  new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });

export default function DashboardPage() {
  const router = useRouter();
  const [applications, setApplications] = useState<ApplicationListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<Status | "all">("all");
  const [hideClosed, setHideClosed] = useState(false);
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

    // "Add application" from other pages links here with ?new=1.
    if (new URLSearchParams(window.location.search).has("new")) {
      router.replace("/dashboard");
      queueMicrotask(() => setModalOpen(true));
    }
  }, [router]);

  const closeModal = useCallback(() => setModalOpen(false), []);

  const visible = useMemo(() => {
    if (!applications) return [];
    const q = search.trim().toLowerCase();
    const filtered = applications.filter(
      (a) =>
        (statusFilter === "all" || a.status === statusFilter) &&
        (!hideClosed || isActive(a.status)) &&
        (!q || [a.company, a.role, a.location ?? ""].some((field) => field.toLowerCase().includes(q)))
    );
    return sortApplications(filtered, sort);
  }, [applications, statusFilter, hideClosed, search, sort]);

  const stats = applications ? getPipelineStats(applications) : null;
  const attentionCount = applications
    ? new Set(getAttentionItems(applications).map((i) => i.application.id)).size
    : 0;

  const chips: StatChip[] = stats
    ? [
        { icon: Briefcase, label: "Active", value: `${stats.active}/${stats.total}` },
        { icon: MessagesSquare, label: "Response", value: `${stats.responseRate}%` },
        { icon: Users, label: "Interviews", value: stats.interviewed },
        { icon: Trophy, label: "Offers", value: stats.offers },
        { icon: BellRing, label: "To do", value: attentionCount },
      ]
    : [];

  return (
    <AppShell
      title="Applications"
      subtitle={
        <>
          {todayLabel()}
          {stats && <> · {stats.active} active</>}
        </>
      }
      chips={chips}
      search={{ value: search, onChange: setSearch }}
      alerts={attentionCount}
      onAlertsClick={() => document.getElementById("attention")?.scrollIntoView({ behavior: "smooth" })}
      onAdd={() => setModalOpen(true)}
      actions={
        <>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="h-10 rounded-full border border-line bg-surface px-4 text-sm text-fg outline-none"
            aria-label="Sort by"
          >
            {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
              <option key={key} value={key}>
                {SORT_LABELS[key]}
              </option>
            ))}
          </select>
          <Button variant="primary" icon={Plus} onClick={() => setModalOpen(true)}>
            Add application
          </Button>
        </>
      }
    >
      {error && <p className="text-sm text-red-300">{error}</p>}
      {!applications && !error && <p className="text-sm text-muted">Loading…</p>}

      {applications && applications.length === 0 && (
        <Card className="flex flex-col items-center px-6 py-16 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-accent/15 text-accent">
            <Briefcase className="size-6" />
          </span>
          <p className="mt-4 text-lg font-semibold text-fg">No applications yet</p>
          <p className="mt-1 max-w-sm text-sm text-muted">
            Add your first one to start tracking deadlines, follow-ups, and responses.
          </p>
          <Button variant="primary" icon={Plus} className="mt-5" onClick={() => setModalOpen(true)}>
            Add application
          </Button>
        </Card>
      )}

      {applications && applications.length > 0 && (
        <div className="flex flex-col gap-5">
          {/* Filter bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1">
              {(["all", ...STATUSES] as const).map((status) => {
                const count =
                  status === "all" ? applications.length : applications.filter((a) => a.status === status).length;
                const selected = statusFilter === status;
                return (
                  <button
                    key={status}
                    onClick={() => setStatusFilter(status)}
                    aria-pressed={selected}
                    className={cx(
                      "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs transition",
                      selected ? "bg-surface-3 text-fg" : "text-muted hover:text-fg"
                    )}
                  >
                    {status === "all" ? "All" : STATUS_LABELS[status]}
                    <span
                      className={cx(
                        "rounded-full px-1.5 text-[10px] font-semibold",
                        selected ? "bg-fg text-canvas" : "bg-surface-3 text-muted"
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-4">
              <Toggle label="Hide closed" checked={hideClosed} onChange={setHideClosed} />
              <Button
                size="sm"
                icon={Download}
                onClick={() => downloadApplicationsCsv(visible)}
                disabled={visible.length === 0}
                title="Download the applications currently shown as a CSV file"
              >
                Export CSV
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
            <section>
              {visible.length === 0 ? (
                <Card className="px-6 py-12 text-center text-sm text-muted">No applications match these filters.</Card>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {visible.map((app) => (
                    <ApplicationCard key={app.id} application={app} />
                  ))}
                </div>
              )}
            </section>

            <aside className="flex flex-col gap-5" id="attention">
              <AttentionPanel applications={applications} />
              <PipelinePanel applications={applications} />
            </aside>
          </div>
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
    </AppShell>
  );
}
