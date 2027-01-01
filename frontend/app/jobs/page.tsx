"use client";

import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Loader2, RefreshCw, Search, SlidersHorizontal, Sparkles, Upload } from "lucide-react";
import {
  api,
  Application,
  getErrorMessage,
  JobType,
  JobSuggestion,
  Resume,
  SuggestionsResponse,
} from "@/lib/api";
import { fileToBase64, MAX_RESUME_BYTES, RESUME_ACCEPT } from "@/lib/files";
import AppShell from "@/components/AppShell";
import JobBoardsPanel from "@/components/JobBoardsPanel";
import JobSuggestionCard from "@/components/JobSuggestionCard";
import JobTypeDropdown from "@/components/JobTypeDropdown";
import { Button, Callout, Card, CardHeader, cx, FieldLabel, inputClass, Toggle } from "@/components/ui";

type SortKey = "match" | "newest";

interface Filters {
  days: number;
  minScore: number;
  location: string;
  remoteOnly: boolean;
  fitOnly: boolean;
  /** Employment types to show; empty = all. */
  jobTypes: JobType[];
  sort: SortKey;
}

const DEFAULT_FILTERS: Filters = {
  days: 7,
  minScore: 60,
  location: "",
  remoteOnly: false,
  fitOnly: true,
  jobTypes: [],
  sort: "match",
};
const FILTERS_KEY = "jobFilters";
const DAY_OPTIONS = [1, 3, 7, 14];
// The server returns everything at or above this; the slider filters further in the browser.
const SCORE_FLOOR = 40;

function loadFilters(): Filters {
  try {
    const saved = JSON.parse(localStorage.getItem(FILTERS_KEY) ?? "null");
    return saved ? { ...DEFAULT_FILTERS, ...saved } : DEFAULT_FILTERS;
  } catch {
    return DEFAULT_FILTERS;
  }
}

export default function JobsPage() {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [resumes, setResumes] = useState<Resume[] | null>(null);
  const [resumeId, setResumeId] = useState<string | null>(null);
  const [data, setData] = useState<SuggestionsResponse | null>(null);
  // When suggestions were loaded; "posted N days ago" and the date filter are relative to it.
  const [loadedAt, setLoadedAt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [search, setSearch] = useState("");
  const [tracked, setTracked] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<JobSuggestion[]>([]);

  const setFilter = <K extends keyof Filters>(key: K, value: Filters[K]) =>
    setFilters((prev) => {
      const next = { ...prev, [key]: value };
      try {
        localStorage.setItem(FILTERS_KEY, JSON.stringify(next));
      } catch {
        // Storage unavailable (private mode); filters just won't be remembered.
      }
      return next;
    });

  useEffect(() => {
    if (!localStorage.getItem("token")) {
      router.replace("/login");
      return;
    }
    queueMicrotask(() => setFilters(loadFilters()));
    api
      .get<Resume[]>("/resumes")
      .then((res) => {
        setResumes(res.data);
        setResumeId(res.data[0]?.id ?? null);
      })
      .catch((err) => setError(getErrorMessage(err, "Failed to load resumes")));
  }, [router]);

  const loadSuggestions = useCallback(async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<SuggestionsResponse>("/jobs/suggestions", {
        params: { resumeId: id, days: 14, minScore: SCORE_FLOOR, level: "any" },
        timeout: 120_000,
      });
      setData(res.data);
      setLoadedAt(Date.now());
      setDismissed([]);
    } catch (err) {
      setError(getErrorMessage(err, "Failed to load job suggestions"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (resumeId) queueMicrotask(() => loadSuggestions(resumeId));
  }, [resumeId, loadSuggestions]);

  async function upload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_RESUME_BYTES) {
      setError("That file is larger than 5 MB.");
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const res = await api.post<Resume>("/resumes", {
        fileName: file.name,
        contentType: file.type || undefined,
        data: await fileToBase64(file),
      });
      const resume = res.data;
      setResumes((prev) => [resume, ...(prev ?? []).filter((r) => r.id !== resume.id)]);
      setResumeId(resume.id);
      setNotice(resume.duplicate ? `"${resume.name}" was already uploaded — using it.` : `Uploaded "${resume.name}".`);
    } catch (err) {
      setError(getErrorMessage(err, "Failed to upload resume"));
    } finally {
      setUploading(false);
    }
  }

  async function track(job: JobSuggestion) {
    setBusyKey(job.key);
    setError(null);
    try {
      const res = await api.post<Application>("/jobs/track", { key: job.key, resumeId });
      setTracked((prev) => ({ ...prev, [job.key]: res.data.id }));
    } catch (err) {
      setError(getErrorMessage(err, "Failed to add the application"));
    } finally {
      setBusyKey(null);
    }
  }

  async function dismiss(job: JobSuggestion) {
    setBusyKey(job.key);
    try {
      await api.post("/jobs/dismissed", { roleKey: job.roleKey });
      setDismissed((prev) => [job, ...prev]);
    } catch (err) {
      setError(getErrorMessage(err, "Failed to hide that job"));
    } finally {
      setBusyKey(null);
    }
  }

  async function undoDismiss(job: JobSuggestion) {
    try {
      await api.delete("/jobs/dismissed", { data: { roleKey: job.roleKey } });
      setDismissed((prev) => prev.filter((j) => j.key !== job.key));
    } catch (err) {
      setError(getErrorMessage(err, "Failed to restore that job"));
    }
  }

  // Everything except the job-type filter, so the dropdown can show counts per type.
  const beforeTypeFilter = useMemo(() => {
    if (!data) return [];
    const since = loadedAt - filters.days * 24 * 3_600_000;
    const places = filters.location.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
    const q = search.trim().toLowerCase();
    const hidden = new Set(dismissed.map((j) => j.key));
    return data.suggestions.filter(
      (j) =>
        !hidden.has(j.key) &&
        j.score >= filters.minScore &&
        Date.parse(j.postedAt) >= since &&
        (!filters.fitOnly || j.fitsLevel) &&
        (!filters.remoteOnly || j.remote) &&
        (!places.length ||
          places.some((p) => [...j.locations, j.remote ? "remote" : ""].some((l) => l.toLowerCase().includes(p)))) &&
        (!q || [j.company, j.title, ...j.matchedKeywords].some((f) => f.toLowerCase().includes(q)))
    );
  }, [data, loadedAt, filters.days, filters.location, filters.minScore, filters.fitOnly, filters.remoteOnly, search, dismissed]);

  const typeCounts = useMemo(() => {
    const counts: Partial<Record<JobType, number>> = {};
    for (const j of beforeTypeFilter) counts[j.jobType] = (counts[j.jobType] ?? 0) + 1;
    return counts;
  }, [beforeTypeFilter]);

  const visible = useMemo(() => {
    const list = filters.jobTypes.length
      ? beforeTypeFilter.filter((j) => filters.jobTypes.includes(j.jobType))
      : [...beforeTypeFilter];
    return filters.sort === "newest"
      ? list.sort((a, b) => b.postedAt.localeCompare(a.postedAt))
      : list.sort((a, b) => b.score - a.score || b.postedAt.localeCompare(a.postedAt));
  }, [beforeTypeFilter, filters.jobTypes, filters.sort]);

  const hasResumes = resumes && resumes.length > 0;

  return (
    <AppShell
      title="Job matches"
      subtitle={`Recent postings that match your resume · posted in the last ${filters.days === 1 ? "day" : `${filters.days} days`}`}
      search={{ value: search, onChange: setSearch }}
      actions={
        hasResumes && (
          <>
            <JobTypeDropdown
              selected={filters.jobTypes}
              onChange={(types) => setFilter("jobTypes", types)}
              counts={data ? typeCounts : undefined}
            />
            <select
              value={filters.sort}
              onChange={(e) => setFilter("sort", e.target.value as SortKey)}
              className="h-10 rounded-full border border-line bg-surface px-4 text-sm text-fg outline-none"
              aria-label="Sort by"
            >
              <option value="match">Best match</option>
              <option value="newest">Newest</option>
            </select>
            <Button icon={RefreshCw} onClick={() => resumeId && loadSuggestions(resumeId)} disabled={loading || !resumeId}>
              Refresh
            </Button>
          </>
        )
      }
    >
      <input ref={fileInput} type="file" accept={RESUME_ACCEPT} className="hidden" onChange={upload} />
      {error && (
        <div className="mb-4">
          <Callout icon={FileText} title="Something went wrong" tone="red">
            {error}
          </Callout>
        </div>
      )}
      {!resumes && !error && <p className="text-sm text-muted">Loading…</p>}

      {resumes && resumes.length === 0 && (
        <Card className="flex flex-col items-center px-6 py-16 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-accent/15 text-accent">
            <Sparkles className="size-6" />
          </span>
          <p className="mt-4 text-lg font-semibold text-fg">Upload your resume to find matching jobs</p>
          <p className="mt-1 max-w-md text-sm text-muted">
            We scan company career boards for jobs posted in the last week and show the ones where most of the
            posting&apos;s keywords are on your resume. PDF, DOCX or TXT, up to 5 MB.
          </p>
          <Button variant="primary" icon={Upload} className="mt-5" onClick={() => fileInput.current?.click()} disabled={uploading}>
            {uploading ? "Uploading…" : "Upload resume"}
          </Button>
        </Card>
      )}

      {hasResumes && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <section className="flex min-w-0 flex-col gap-4">
            {data && !loading && (
              <p className="text-xs text-subtle">
                {visible.length} {visible.length === 1 ? "match" : "matches"} · scanned {data.stats.recent.toLocaleString()} postings
                from the last 2 weeks across {data.stats.boardsReady} companies
                {data.stats.alreadyTracked > 0 && ` · ${data.stats.alreadyTracked} already in your applications`}
              </p>
            )}
            {data && data.stats.boardsLoading > 0 && !loading && (
              <Callout icon={Loader2} title={`${data.stats.boardsLoading} company ${data.stats.boardsLoading === 1 ? "board hasn't" : "boards haven't"} been scanned yet`}>
                Boards are scanned every couple of hours. Their jobs will show up after the next scan.
              </Callout>
            )}
            {dismissed.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface px-4 py-2.5 text-xs text-muted">
                Hid {dismissed[0].title} at {dismissed[0].company}.
                <button className="font-medium text-accent hover:underline" onClick={() => undoDismiss(dismissed[0])}>
                  Undo
                </button>
              </div>
            )}

            {loading && (
              <Card className="flex flex-col items-center gap-2 px-6 py-16 text-center">
                <Loader2 className="size-6 animate-spin text-accent" />
                <p className="text-sm font-medium text-fg">Finding matches…</p>
                <p className="max-w-sm text-xs text-muted">
                  Comparing your resume with recent postings. This takes longer if the server was asleep.
                </p>
              </Card>
            )}

            {!loading && data && visible.length === 0 && (
              <Card className="px-6 py-12 text-center">
                <Search className="mx-auto size-6 text-subtle" />
                <p className="mt-3 text-sm font-medium text-fg">No jobs match these filters</p>
                <p className="mx-auto mt-1 max-w-md text-xs text-muted">
                  Try a lower minimum match, a longer time window, or add companies you&apos;re interested in on the right.
                  Adding the tools and skills you&apos;ve used to your resume also helps.
                </p>
              </Card>
            )}

            {!loading && visible.length > 0 && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {visible.map((job) => (
                  <JobSuggestionCard
                    key={job.key}
                    job={job}
                    now={loadedAt}
                    trackedId={tracked[job.key]}
                    busy={busyKey === job.key}
                    onTrack={() => track(job)}
                    onDismiss={() => dismiss(job)}
                  />
                ))}
              </div>
            )}
          </section>

          <aside className="flex flex-col gap-5">
            <Card>
              <CardHeader icon={FileText} title="Resume" subtitle="Jobs are matched against this resume" />
              <div className="flex flex-col gap-3 px-5 pb-5">
                <div className="flex gap-2">
                  <select
                    className={inputClass}
                    value={resumeId ?? ""}
                    onChange={(e) => setResumeId(e.target.value)}
                    aria-label="Resume"
                  >
                    {resumes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                  <Button icon={Upload} onClick={() => fileInput.current?.click()} disabled={uploading} className="shrink-0">
                    {uploading ? "…" : "New"}
                  </Button>
                </div>
                {notice && <p className="text-xs text-accent">{notice}</p>}
                {data && (
                  <div className="text-xs text-muted">
                    <p>
                      {data.profile.student ? "Current student" : "Graduate"}
                      {data.profile.resumeYears !== null && ` · ~${data.profile.resumeYears} yrs experience`}
                      {` · ${data.profile.skills.length} skills detected`}
                    </p>
                    {data.profile.skills.length > 0 && (
                      <p className="mt-1 line-clamp-3 text-subtle">{data.profile.skills.join(", ")}</p>
                    )}
                  </div>
                )}
              </div>
            </Card>

            <Card>
              <CardHeader icon={SlidersHorizontal} title="Filters" />
              <div className="flex flex-col gap-4 px-5 pb-5">
                <FieldLabel label={`Minimum keyword match: ${filters.minScore}%`}>
                  <input
                    type="range"
                    min={SCORE_FLOOR}
                    max={90}
                    step={5}
                    value={filters.minScore}
                    onChange={(e) => setFilter("minScore", Number(e.target.value))}
                    className="accent-[var(--accent)]"
                  />
                </FieldLabel>
                <FieldLabel label="Posted within">
                  <div className="flex gap-1 rounded-full border border-line bg-surface-2 p-1">
                    {DAY_OPTIONS.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setFilter("days", d)}
                        aria-pressed={filters.days === d}
                        className={cx(
                          "h-8 flex-1 rounded-full text-xs transition",
                          filters.days === d ? "bg-surface-3 text-fg" : "text-muted hover:text-fg"
                        )}
                      >
                        {d === 1 ? "24h" : `${d} days`}
                      </button>
                    ))}
                  </div>
                </FieldLabel>
                <FieldLabel label="Location (comma-separated)">
                  <input
                    className={inputClass}
                    value={filters.location}
                    onChange={(e) => setFilter("location", e.target.value)}
                    placeholder="Toronto, New York, Remote"
                  />
                </FieldLabel>
                <div className="flex flex-col items-start gap-3">
                  <Toggle label="Remote only" checked={filters.remoteOnly} onChange={(v) => setFilter("remoteOnly", v)} />
                  <Toggle
                    label="Hide roles above my level"
                    checked={filters.fitOnly}
                    onChange={(v) => setFilter("fitOnly", v)}
                  />
                </div>
              </div>
            </Card>

            <JobBoardsPanel onChange={() => resumeId && loadSuggestions(resumeId)} />
          </aside>
        </div>
      )}
    </AppShell>
  );
}
