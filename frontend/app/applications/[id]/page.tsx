"use client";

import { FormEvent, ReactNode, useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApplicationDetail, getErrorMessage, isActive, Status, STATUSES } from "@/lib/api";
import { addDaysInput, daysUntil, formatDate, formatTimestamp, relativeDays, toDateInput } from "@/lib/dates";
import StatusBadge, { STATUS_LABELS } from "@/components/StatusBadge";

const inputClass = "rounded border border-zinc-300 px-2 py-1.5 text-sm";
const buttonPrimary = "rounded bg-zinc-900 px-3 py-1.5 text-sm text-white hover:bg-zinc-800 disabled:opacity-50";
const buttonSecondary = "rounded border border-zinc-300 px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-100";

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

function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="rounded-lg border border-zinc-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-zinc-900">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium text-zinc-500">{label}</span>
      {children}
      {hint}
    </div>
  );
}

function DueHint({ iso, active }: { iso: string | null; active: boolean }) {
  if (!iso || !active) return null;
  const days = daysUntil(iso);
  const tone = days < 0 ? "text-red-600" : days <= 3 ? "text-amber-700" : "text-zinc-500";
  return <span className={`text-xs ${tone}`}>{relativeDays(days)}</span>;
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

  if (error) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-8">
        <p className="text-sm text-red-600">{error}</p>
        <Link href="/dashboard" className="text-sm text-zinc-600 underline">
          Back to dashboard
        </Link>
      </div>
    );
  }

  if (!application) {
    return <div className="mx-auto w-full max-w-3xl px-4 py-8 text-sm text-zinc-500">Loading...</div>;
  }

  const active = isActive(application.status);
  const descriptionDirty = description !== (application.jobDescription ?? "");
  const meta = [application.location, application.salary].filter(Boolean).join(" · ");

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-4 px-4 py-8">
      <Link href="/dashboard" className="text-sm text-zinc-500 underline">
        ← Back to dashboard
      </Link>

      {actionError && (
        <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</p>
      )}

      {/* Header / details */}
      {editing ? (
        <form onSubmit={handleSaveDetails} className="grid grid-cols-1 gap-3 rounded-lg border border-zinc-200 bg-white p-4 sm:grid-cols-2">
          {(
            [
              ["company", "Company", true],
              ["role", "Role", true],
              ["location", "Location", false],
              ["salary", "Salary / pay", false],
            ] as const
          ).map(([key, label, required]) => (
            <Field key={key} label={label}>
              <input
                className={inputClass}
                value={draft[key]}
                required={required}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
              />
            </Field>
          ))}
          <div className="sm:col-span-2">
            <Field label="Job posting URL">
              <input
                className={inputClass}
                value={draft.jobUrl}
                placeholder="https://..."
                onChange={(e) => setDraft({ ...draft, jobUrl: e.target.value })}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" onClick={() => setEditing(false)} className={buttonSecondary}>
              Cancel
            </button>
            <button type="submit" className={buttonPrimary}>
              Save
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold text-zinc-900">{application.company}</h1>
            <p className="text-zinc-600">{application.role}</p>
            {meta && <p className="text-sm text-zinc-500">{meta}</p>}
            {application.jobUrl && (
              <a
                href={application.jobUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-block text-sm text-blue-700 underline"
              >
                View job posting ↗
              </a>
            )}
          </div>
          <div className="flex gap-2">
            <button onClick={startEditing} className={buttonSecondary}>
              Edit
            </button>
            <button
              onClick={handleDelete}
              className="rounded border border-red-300 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50"
            >
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Status & dates */}
      <Section title="Status & dates">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Status">
            <div className="flex items-center gap-2">
              <StatusBadge status={application.status} />
              <select
                value={application.status}
                onChange={(e) => handleStatusChange(e.target.value)}
                className={inputClass}
                aria-label="Change status"
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
          </Field>
          <Field label="Date applied">
            <input
              type="date"
              value={toDateInput(application.appliedAt)}
              onChange={(e) => e.target.value && update({ appliedAt: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="Deadline" hint={<DueHint iso={application.deadline} active={active} />}>
            <input
              type="date"
              value={toDateInput(application.deadline)}
              onChange={(e) => update({ deadline: e.target.value || null })}
              className={inputClass}
            />
          </Field>
          <Field
            label="Follow up on"
            hint={
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <DueHint iso={application.followUpAt} active={active} />
                {[
                  ["In 3 days", 3],
                  ["In 1 week", 7],
                  ["In 2 weeks", 14],
                ].map(([label, days]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => update({ followUpAt: addDaysInput(days as number) })}
                    className="rounded bg-zinc-100 px-2 py-0.5 text-zinc-700 hover:bg-zinc-200"
                  >
                    {label}
                  </button>
                ))}
                {application.followUpAt && (
                  <button
                    type="button"
                    onClick={() => update({ followUpAt: null })}
                    className="text-zinc-500 hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
            }
          >
            <input
              type="date"
              value={toDateInput(application.followUpAt)}
              onChange={(e) => update({ followUpAt: e.target.value || null })}
              className={inputClass}
            />
          </Field>
        </div>
      </Section>

      {/* Job description */}
      <Section
        title="Job description"
        action={
          <span className="text-xs text-zinc-500">
            {descriptionSaved ? "Saved" : "Postings get taken down. Paste it here to keep it for interviews."}
          </span>
        }
      >
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Paste the job description..."
          rows={description ? 10 : 3}
          className="w-full rounded border border-zinc-300 px-3 py-2 text-sm"
        />
        {descriptionDirty && (
          <div className="mt-2 flex justify-end gap-2">
            <button onClick={() => setDescription(application.jobDescription ?? "")} className={buttonSecondary}>
              Discard
            </button>
            <button onClick={handleSaveDescription} className={buttonPrimary}>
              Save description
            </button>
          </div>
        )}
      </Section>

      {/* Contacts */}
      <Section title="Contacts">
        <ul className="mb-3 flex flex-col gap-2">
          {application.contacts.map((c) => (
            <li
              key={c.id}
              className="flex items-start justify-between gap-2 rounded border border-zinc-200 px-3 py-2 text-sm"
            >
              <div className="min-w-0">
                <span className="font-medium text-zinc-900">{c.name}</span>{" "}
                <span className="text-zinc-500">({RELATIONSHIPS[c.relationship] ?? c.relationship})</span>
                <div className="flex flex-wrap gap-x-3">
                  {c.email && (
                    <a href={`mailto:${c.email}`} className="truncate text-blue-700 hover:underline">
                      {c.email}
                    </a>
                  )}
                  {c.linkedinUrl && (
                    <a
                      href={c.linkedinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-700 hover:underline"
                    >
                      LinkedIn ↗
                    </a>
                  )}
                </div>
              </div>
              <button onClick={() => handleDeleteContact(c.id)} className="text-xs text-red-600 hover:underline">
                Remove
              </button>
            </li>
          ))}
          {application.contacts.length === 0 && <li className="text-sm text-zinc-400">No contacts yet.</li>}
        </ul>
        <form onSubmit={handleAddContact} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
          >
            {Object.entries(RELATIONSHIPS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <input
            type="email"
            className={inputClass}
            placeholder="Email (optional)"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
          />
          <input
            className={inputClass}
            placeholder="LinkedIn URL (optional)"
            value={contactLinkedin}
            onChange={(e) => setContactLinkedin(e.target.value)}
          />
          <div className="flex justify-end sm:col-span-2">
            <button type="submit" className={buttonPrimary}>
              Add contact
            </button>
          </div>
        </form>
      </Section>

      {/* Notes */}
      <Section title="Notes">
        <form onSubmit={handleAddNote} className="mb-3 flex flex-col gap-2">
          <textarea
            className="w-full rounded border border-zinc-300 px-3 py-2 text-sm"
            placeholder="Interview questions, who you talked to, prep notes..."
            rows={3}
            value={noteContent}
            onChange={(e) => setNoteContent(e.target.value)}
          />
          <div className="flex justify-end">
            <button type="submit" disabled={!noteContent.trim()} className={buttonPrimary}>
              Add note
            </button>
          </div>
        </form>
        <ul className="flex flex-col gap-2">
          {application.notes.map((n) => (
            <li
              key={n.id}
              className="flex items-start justify-between gap-2 rounded border border-zinc-200 px-3 py-2 text-sm"
            >
              <div className="min-w-0">
                <p className="whitespace-pre-wrap break-words text-zinc-900">{n.content}</p>
                <p className="mt-1 text-xs text-zinc-400">{new Date(n.createdAt).toLocaleString()}</p>
              </div>
              <button onClick={() => handleDeleteNote(n.id)} className="text-xs text-red-600 hover:underline">
                Remove
              </button>
            </li>
          ))}
          {application.notes.length === 0 && <li className="text-sm text-zinc-400">No notes yet.</li>}
        </ul>
      </Section>

      {/* Timeline */}
      <Section title="Timeline">
        <ol className="flex flex-col gap-1.5 text-sm text-zinc-600">
          {application.statusHistory.map((h) => (
            <li key={h.id}>
              <span className="text-zinc-400">{formatTimestamp(h.changedAt)}</span>{" "}
              {h.oldStatus
                ? `${statusLabel(h.oldStatus)} → ${statusLabel(h.newStatus)}`
                : `Set to ${statusLabel(h.newStatus)}`}
            </li>
          ))}
          <li>
            <span className="text-zinc-400">{formatDate(application.appliedAt)}</span> Applied
          </li>
        </ol>
      </Section>
    </div>
  );
}
