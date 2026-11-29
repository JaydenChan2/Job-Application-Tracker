"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  ExternalLink,
  FileText,
  History,
  Mail,
  NotebookPen,
  Pencil,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { api, ApplicationDetail, getErrorMessage, isActive, Status, STATUSES } from "@/lib/api";
import { addDaysInput, daysUntil, formatDate, formatTimestamp, relativeDays, toDateInput } from "@/lib/dates";
import AppShell from "@/components/AppShell";
import { CompanyMark } from "@/components/ApplicationCard";
import InterviewChanceCard from "@/components/InterviewChanceCard";
import StatusBadge, { STATUS_LABELS, STATUS_PROGRESS } from "@/components/StatusBadge";
import {
  Button,
  buttonClass,
  Callout,
  Card,
  CardHeader,
  cx,
  Detail,
  FieldLabel,
  IconButton,
  inputClass,
  ProgressBar,
  Tag,
  textareaClass,
} from "@/components/ui";

const RELATIONSHIPS: Record<string, string> = {
  recruiter: "Recruiter",
  referral: "Referral",
  hiring_manager: "Hiring Manager",
  interviewer: "Interviewer",
  other: "Other",
};

function statusLabel(status: string) {
  return STATUS_LABELS[status as Status] ?? status;
}

function DueTag({ iso, active }: { iso: string | null; active: boolean }) {
  if (!iso || !active) return null;
  const days = daysUntil(iso);
  return <Tag tone={days < 0 ? "red" : days <= 3 ? "amber" : "neutral"}>{relativeDays(days)}</Tag>;
}

export default function ApplicationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [application, setApplication] = useState<ApplicationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Edit-details form
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ company: "", role: "", jobUrl: "", location: "", salary: "" });

  // Job description
  const [description, setDescription] = useState("");
  const [descriptionSaved, setDescriptionSaved] = useState(false);

  // Contact form
  const [contactName, setContactName] = useState("");
  const [contactRelationship, setContactRelationship] = useState("recruiter");
  const [contactEmail, setContactEmail] = useState("");
  const [contactLinkedin, setContactLinkedin] = useState("");

  const [noteContent, setNoteContent] = useState("");

  const load = useCallback(() => {
    return api
      .get<ApplicationDetail>(`/applications/${id}`)
      .then((res) => setApplication(res.data))
      .catch((err) => setError(getErrorMessage(err, "Failed to load application")));
  }, [id]);

  useEffect(() => {
    if (!localStorage.getItem("token")) {
      router.replace("/login");
      return;
    }
    api
      .get<ApplicationDetail>(`/applications/${id}`)
      .then((res) => {
        setApplication(res.data);
        setDescription(res.data.jobDescription ?? "");
      })
      .catch((err) => setError(getErrorMessage(err, "Failed to load application")));
  }, [id, router]);

  // Runs a mutation and surfaces any failure instead of failing silently.
  async function run(action: () => Promise<void>): Promise<boolean> {
    setActionError(null);
    try {
      await action();
      return true;
    } catch (err) {
      setActionError(getErrorMessage(err));
      return false;
    }
  }

  // PATCH some fields and merge the result, keeping contacts/notes/history.
  function update(fields: Record<string, unknown>) {
    return run(async () => {
      const res = await api.patch<ApplicationDetail>(`/applications/${id}`, fields);
      setApplication((prev) => (prev ? { ...prev, ...res.data } : prev));
    });
  }

  function handleStatusChange(status: string) {
    return run(async () => {
      await api.patch(`/applications/${id}`, { status });
      await load();
    });
  }

  function startEditing() {
    if (!application) return;
    setDraft({
      company: application.company,
      role: application.role,
      jobUrl: application.jobUrl ?? "",
      location: application.location ?? "",
      salary: application.salary ?? "",
    });
    setEditing(true);
  }

  async function handleSaveDetails(e: FormEvent) {
    e.preventDefault();
    if (await update(draft)) setEditing(false);
  }

  async function handleSaveDescription() {
    if (!(await update({ jobDescription: description }))) return;
    setDescriptionSaved(true);
    setTimeout(() => setDescriptionSaved(false), 2000);
  }

  function handleDelete() {
    if (!confirm("Delete this application? This cannot be undone.")) return;
    return run(async () => {
      await api.delete(`/applications/${id}`);
      router.push("/dashboard");
    });
  }

  function handleAddContact(e: FormEvent) {
    e.preventDefault();
    return run(async () => {
      await api.post(`/applications/${id}/contacts`, {
        name: contactName,
        relationship: contactRelationship,
        email: contactEmail || undefined,
        linkedinUrl: contactLinkedin || undefined,
      });
      setContactName("");
      setContactEmail("");
      setContactLinkedin("");
      await load();
    });
  }

  function handleDeleteContact(contactId: string) {
    return run(async () => {
      await api.delete(`/contacts/${contactId}`);
      await load();
    });
  }

  function handleAddNote(e: FormEvent) {
    e.preventDefault();
    const content = noteContent.trim();
    if (!content) return;
    return run(async () => {
      await api.post(`/applications/${id}/notes`, { content });
      setNoteContent("");
      await load();
    });
  }

  function handleDeleteNote(noteId: string) {
    return run(async () => {
      await api.delete(`/notes/${noteId}`);
      await load();
    });
  }

  if (error || !application) {
    return (
      <AppShell title={error ? "Application not found" : "Loading…"}>
        {error && (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-red-300">{error}</p>
            <Link href="/dashboard" className={buttonClass("secondary")}>
              <ArrowLeft className="size-4" /> Back to dashboard
            </Link>
          </div>
        )}
      </AppShell>
    );
  }

  const active = isActive(application.status);
  const progress = STATUS_PROGRESS[application.status];
  const deadlineDays = application.deadline ? daysUntil(application.deadline) : null;
  const descriptionDirty = description !== (application.jobDescription ?? "");

  return (
    <AppShell
      title={
        <span className="flex items-center gap-3">
          <Link
            href="/dashboard"
            aria-label="Back to dashboard"
            className="flex size-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-muted transition hover:text-fg"
          >
            <ArrowLeft className="size-4" />
          </Link>
          <span className="truncate">{application.company}</span>
          <StatusBadge status={application.status} />
        </span>
      }
      subtitle={application.role}
      actions={
        <>
          {application.jobUrl && (
            <a href={application.jobUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary")}>
              <ExternalLink className="size-4" /> Job posting
            </a>
          )}
          <Button icon={Pencil} onClick={startEditing}>
            Edit
          </Button>
          <Button variant="danger" icon={Trash2} onClick={handleDelete}>
            Delete
          </Button>
        </>
      }
    >
      {actionError && (
        <div className="mb-5">
          <Callout icon={AlertTriangle} tone="red" title={actionError} />
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        {/* ---------- Main column ---------- */}
        <div className="flex min-w-0 flex-col gap-5">
          {editing ? (
            <Card>
              <CardHeader
                icon={Pencil}
                title="Edit details"
                action={<IconButton icon={X} label="Cancel editing" onClick={() => setEditing(false)} className="size-8" />}
              />
              <form onSubmit={handleSaveDetails} className="grid grid-cols-1 gap-3 px-5 pb-5 sm:grid-cols-2">
                {(
                  [
                    ["company", "Company", true],
                    ["role", "Role", true],
                    ["location", "Location", false],
                    ["salary", "Salary / pay", false],
                  ] as const
                ).map(([key, label, required]) => (
                  <FieldLabel key={key} label={label}>
                    <input
                      className={inputClass}
                      value={draft[key]}
                      required={required}
                      onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                    />
                  </FieldLabel>
                ))}
                <FieldLabel label="Job posting URL" className="sm:col-span-2">
                  <input
                    className={inputClass}
                    value={draft.jobUrl}
                    placeholder="https://…"
                    onChange={(e) => setDraft({ ...draft, jobUrl: e.target.value })}
                  />
                </FieldLabel>
                <div className="flex justify-end gap-2 sm:col-span-2">
                  <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary">
                    Save changes
                  </Button>
                </div>
              </form>
            </Card>
          ) : (
            <Card>
              <div className="flex items-start gap-4 p-5">
                <CompanyMark name={application.company} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-semibold text-fg">{application.role}</p>
                  <p className="text-sm text-muted">{application.company}</p>
                </div>
              </div>

              {/* Progress, like a route: Applied → Offer */}
              <div className="mx-5 rounded-2xl bg-surface-2 p-4">
                <div className="mb-2 flex items-baseline justify-between text-sm">
                  <span className="font-medium text-fg">Applied → Offer</span>
                  <span className="text-muted">
                    <span className="font-semibold text-fg">{statusLabel(application.status)}</span>
                    {active && progress !== undefined && <> {progress}%</>}
                  </span>
                </div>
                <ProgressBar
                  value={active ? progress ?? 0 : 100}
                  tone={!active ? "red" : progress === 100 ? "lime" : "amber"}
                />
                <p className="mt-2 flex items-center gap-1.5 text-xs text-subtle">
                  <CalendarDays className="size-3.5" />
                  Applied {formatDate(application.appliedAt)}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-4 p-5 sm:grid-cols-4">
                <Detail label="Location">{application.location || <span className="text-subtle">—</span>}</Detail>
                <Detail label="Salary / pay">{application.salary || <span className="text-subtle">—</span>}</Detail>
                <Detail label="Deadline">
                  {application.deadline ? formatDate(application.deadline) : <span className="text-subtle">—</span>}
                </Detail>
                <Detail label="Follow up">
                  {application.followUpAt ? formatDate(application.followUpAt) : <span className="text-subtle">—</span>}
                </Detail>
              </div>

              {active && deadlineDays !== null && deadlineDays <= 3 && (
                <div className="px-5 pb-5">
                  <Callout
                    icon={AlertTriangle}
                    tone={deadlineDays < 0 ? "red" : "amber"}
                    title={deadlineDays < 0 ? `Deadline passed ${relativeDays(deadlineDays)}` : `Deadline ${relativeDays(deadlineDays)}`}
                  >
                    {formatDate(application.deadline!)}. Make sure anything still outstanding is submitted.
                  </Callout>
                </div>
              )}
            </Card>
          )}

          {/* Job description */}
          <Card>
            <CardHeader
              icon={FileText}
              title="Job description"
              subtitle={descriptionSaved ? "Saved" : "Postings get taken down. Keep a copy here for interview prep."}
            />
            <div className="px-5 pb-5">
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Paste the job description…"
                rows={description ? 12 : 4}
                className={textareaClass}
              />
              {descriptionDirty && (
                <div className="mt-3 flex justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setDescription(application.jobDescription ?? "")}>
                    Discard
                  </Button>
                  <Button variant="primary" size="sm" onClick={handleSaveDescription}>
                    Save description
                  </Button>
                </div>
              )}
            </div>
          </Card>

          {/* Notes */}
          <Card>
            <CardHeader
              icon={NotebookPen}
              title="Notes"
              subtitle={`${application.notes.length} note${application.notes.length === 1 ? "" : "s"}`}
            />
            <div className="flex flex-col gap-3 px-5 pb-5">
              <form onSubmit={handleAddNote} className="flex flex-col gap-2">
                <textarea
                  className={textareaClass}
                  placeholder="Interview questions, who you talked to, prep notes…"
                  rows={3}
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                />
                <div className="flex justify-end">
                  <Button type="submit" variant="primary" size="sm" disabled={!noteContent.trim()}>
                    Add note
                  </Button>
                </div>
              </form>
              {application.notes.map((n) => (
                <div key={n.id} className="rounded-2xl bg-surface-2 px-4 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 text-sm break-words whitespace-pre-wrap text-fg">{n.content}</p>
                    <button
                      onClick={() => handleDeleteNote(n.id)}
                      className="shrink-0 text-subtle transition hover:text-red-300"
                      aria-label="Delete note"
                      title="Delete note"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] text-subtle">{new Date(n.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* ---------- Side column ---------- */}
        <div className="flex min-w-0 flex-col gap-5">
          <InterviewChanceCard
            applicationId={application.id}
            resumeId={application.resumeId}
            refreshKey={`${application.updatedAt}|${application.contacts.map((c) => c.relationship).join(",")}`}
            onResumeChange={(resumeId) => update({ resumeId })}
          />

          <Card>
            <CardHeader icon={CalendarDays} title="Status & dates" />
            <div className="flex flex-col gap-4 px-5 pb-5">
              <FieldLabel label="Status">
                <select
                  value={application.status}
                  onChange={(e) => handleStatusChange(e.target.value)}
                  className={inputClass}
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
              </FieldLabel>
              <FieldLabel label="Date applied">
                <input
                  type="date"
                  value={toDateInput(application.appliedAt)}
                  onChange={(e) => e.target.value && update({ appliedAt: e.target.value })}
                  className={inputClass}
                />
              </FieldLabel>
              <div className="flex flex-col gap-1.5">
                <span className="flex items-center justify-between text-xs font-medium text-muted">
                  Deadline <DueTag iso={application.deadline} active={active} />
                </span>
                <input
                  type="date"
                  aria-label="Deadline"
                  value={toDateInput(application.deadline)}
                  onChange={(e) => update({ deadline: e.target.value || null })}
                  className={inputClass}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="flex items-center justify-between text-xs font-medium text-muted">
                  Follow up on <DueTag iso={application.followUpAt} active={active} />
                </span>
                <input
                  type="date"
                  aria-label="Follow up on"
                  value={toDateInput(application.followUpAt)}
                  onChange={(e) => update({ followUpAt: e.target.value || null })}
                  className={inputClass}
                />
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["+3 days", 3],
                      ["+1 week", 7],
                      ["+2 weeks", 14],
                    ] as const
                  ).map(([label, days]) => (
                    <Button key={label} size="sm" type="button" onClick={() => update({ followUpAt: addDaysInput(days) })}>
                      {label}
                    </Button>
                  ))}
                  {application.followUpAt && (
                    <Button size="sm" variant="ghost" type="button" onClick={() => update({ followUpAt: null })}>
                      Clear
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </Card>

          {/* Contacts */}
          <Card>
            <CardHeader icon={Users} title="Contacts" subtitle={`${application.contacts.length} saved`} />
            <div className="flex flex-col gap-2 px-5 pb-5">
              {application.contacts.map((c) => (
                <div key={c.id} className="flex items-start gap-3 rounded-2xl bg-surface-2 px-3 py-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-3 text-sm font-semibold text-fg uppercase">
                    {c.name[0]}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-fg">{c.name}</p>
                    <p className="text-xs text-subtle">{RELATIONSHIPS[c.relationship] ?? c.relationship}</p>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
                      {c.email && (
                        <a
                          href={`mailto:${c.email}`}
                          className="inline-flex min-w-0 items-center gap-1 text-accent hover:underline"
                        >
                          <Mail className="size-3 shrink-0" /> <span className="truncate">{c.email}</span>
                        </a>
                      )}
                      {c.linkedinUrl && (
                        <a
                          href={c.linkedinUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-accent hover:underline"
                        >
                          <ExternalLink className="size-3" /> LinkedIn
                        </a>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => handleDeleteContact(c.id)}
                    className="text-subtle transition hover:text-red-300"
                    aria-label={`Remove ${c.name}`}
                    title="Remove contact"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))}
              <form onSubmit={handleAddContact} className="mt-1 grid grid-cols-2 gap-2">
                <input
                  className={inputClass}
                  placeholder="Name"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  required
                />
                <select
                  className={inputClass}
                  value={contactRelationship}
                  onChange={(e) => setContactRelationship(e.target.value)}
                  aria-label="Relationship"
                >
                  {Object.entries(RELATIONSHIPS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <input
                  type="email"
                  className={cx(inputClass, "col-span-2")}
                  placeholder="Email (optional)"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                />
                <input
                  className={cx(inputClass, "col-span-2")}
                  placeholder="LinkedIn URL (optional)"
                  value={contactLinkedin}
                  onChange={(e) => setContactLinkedin(e.target.value)}
                />
                <Button type="submit" size="sm" icon={UserPlus} className="col-span-2">
                  Add contact
                </Button>
              </form>
            </div>
          </Card>

          {/* Timeline */}
          <Card>
            <CardHeader icon={History} title="Timeline" />
            <ol className="relative mx-5 mb-5 flex flex-col gap-4 border-l border-line pl-5">
              {application.statusHistory.map((h) => (
                <li key={h.id} className="relative">
                  <span className="absolute top-1.5 -left-[25px] size-2.5 rounded-full bg-amber-400 ring-4 ring-surface" />
                  <p className="text-sm text-fg">
                    {h.oldStatus
                      ? `${statusLabel(h.oldStatus)} → ${statusLabel(h.newStatus)}`
                      : `Set to ${statusLabel(h.newStatus)}`}
                  </p>
                  <p className="text-xs text-subtle">{formatTimestamp(h.changedAt)}</p>
                </li>
              ))}
              <li className="relative">
                <span className="absolute top-1.5 -left-[25px] size-2.5 rounded-full bg-accent ring-4 ring-surface" />
                <p className="text-sm text-fg">Applied</p>
                <p className="text-xs text-subtle">{formatDate(application.appliedAt)}</p>
              </li>
            </ol>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
