"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApplicationDetail, getErrorMessage, Status, STATUSES } from "@/lib/api";
import StatusBadge, { STATUS_LABELS } from "@/components/StatusBadge";

function statusLabel(status: string) {
  return STATUS_LABELS[status as Status] ?? status;
}

export default function ApplicationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [application, setApplication] = useState<ApplicationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [contactName, setContactName] = useState("");
  const [contactRelationship, setContactRelationship] = useState("recruiter");
  const [contactEmail, setContactEmail] = useState("");
  const [contactLinkedin, setContactLinkedin] = useState("");

  const [noteContent, setNoteContent] = useState("");

  const load = useCallback(() => {
    api
      .get<ApplicationDetail>(`/applications/${id}`)
      .then((res) => setApplication(res.data))
      .catch((err) => setError(getErrorMessage(err, "Failed to load application")));
  }, [id]);

  useEffect(() => {
    if (!localStorage.getItem("token")) {
      router.replace("/login");
      return;
    }
    load();
  }, [load, router]);

  // Runs a mutation and surfaces any failure instead of failing silently.
  async function run(action: () => Promise<void>) {
    setActionError(null);
    try {
      await action();
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  }

  function handleStatusChange(status: string) {
    return run(async () => {
      await api.patch(`/applications/${id}`, { status });
      load();
    });
  }

  function handleDeadlineChange(deadline: string) {
    return run(async () => {
      const res = await api.patch<ApplicationDetail>(`/applications/${id}`, {
        deadline: deadline || null,
      });
      setApplication((prev) => (prev ? { ...prev, ...res.data } : prev));
    });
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
      load();
    });
  }

  function handleDeleteContact(contactId: string) {
    return run(async () => {
      await api.delete(`/contacts/${contactId}`);
      load();
    });
  }

  function handleAddNote(e: FormEvent) {
    e.preventDefault();
    const content = noteContent.trim();
    if (!content) return;
    return run(async () => {
      await api.post(`/applications/${id}/notes`, { content });
      setNoteContent("");
      load();
    });
  }

  function handleDeleteNote(noteId: string) {
    return run(async () => {
      await api.delete(`/notes/${noteId}`);
      load();
    });
  }

  if (error) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-8">
        <p className="text-sm text-red-600">{error}</p>
        <Link href="/dashboard" className="text-sm text-zinc-600 underline">
          Back to dashboard
        </Link>
      </div>
    );
  }

  if (!application) {
    return <div className="mx-auto max-w-2xl px-4 py-8 text-sm text-zinc-500">Loading...</div>;
  }

  return (
    <div className="mx-auto min-h-screen max-w-2xl px-4 py-8">
      <Link href="/dashboard" className="text-sm text-zinc-500 underline">
        ← Back to dashboard
      </Link>

      <div className="mt-4 flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900">{application.company}</h1>
          <p className="text-zinc-600">{application.role}</p>
        </div>
        <button
          onClick={handleDelete}
          className="rounded border border-red-300 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50"
        >
          Delete
        </button>
      </div>

      {actionError && <p className="mt-4 text-sm text-red-600">{actionError}</p>}

      {application.jobUrl && (
        <a
          href={application.jobUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-block text-sm text-zinc-500 underline"
        >
          Job posting
        </a>
      )}

      <section className="mt-6">
        <h2 className="mb-2 text-sm font-medium text-zinc-700">Status</h2>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={application.status} />
          <select
            value={application.status}
            onChange={(e) => handleStatusChange(e.target.value)}
            className="rounded border border-zinc-300 px-2 py-1 text-sm"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className="mt-6">
        <h2 className="mb-2 text-sm font-medium text-zinc-700">Deadline</h2>
        <input
          type="date"
          value={application.deadline ? application.deadline.slice(0, 10) : ""}
          onChange={(e) => handleDeadlineChange(e.target.value)}
          className="rounded border border-zinc-300 px-2 py-1.5 text-sm"
        />
      </section>

      <section className="mt-8">
        <h2 className="mb-2 text-sm font-medium text-zinc-700">Contacts</h2>
        <ul className="mb-3 flex flex-col gap-2">
          {application.contacts.map((c) => (
            <li
              key={c.id}
              className="flex items-center justify-between rounded border border-zinc-200 px-3 py-2 text-sm"
            >
              <div>
                <span className="font-medium text-zinc-900">{c.name}</span>{" "}
                <span className="text-zinc-500">({c.relationship})</span>
                {c.email && <div className="text-zinc-500">{c.email}</div>}
              </div>
              <button
                onClick={() => handleDeleteContact(c.id)}
                className="text-xs text-red-600 hover:underline"
              >
                Remove
              </button>
            </li>
          ))}
          {application.contacts.length === 0 && (
            <li className="text-sm text-zinc-400">No contacts yet.</li>
          )}
        </ul>
        <form onSubmit={handleAddContact} className="flex flex-wrap gap-2">
          <input
            className="rounded border border-zinc-300 px-2 py-1.5 text-sm"
            placeholder="Name"
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            required
          />
          <select
            className="rounded border border-zinc-300 px-2 py-1.5 text-sm"
            value={contactRelationship}
            onChange={(e) => setContactRelationship(e.target.value)}
          >
            <option value="recruiter">Recruiter</option>
            <option value="referral">Referral</option>
            <option value="hiring_manager">Hiring Manager</option>
          </select>
          <input
            className="rounded border border-zinc-300 px-2 py-1.5 text-sm"
            placeholder="Email (optional)"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
          />
          <input
            className="rounded border border-zinc-300 px-2 py-1.5 text-sm"
            placeholder="LinkedIn URL (optional)"
            value={contactLinkedin}
            onChange={(e) => setContactLinkedin(e.target.value)}
          />
          <button
            type="submit"
            className="rounded bg-zinc-900 px-3 py-1.5 text-sm text-white hover:bg-zinc-800"
          >
            Add Contact
          </button>
        </form>
      </section>

      <section className="mt-8">
        <h2 className="mb-2 text-sm font-medium text-zinc-700">Notes</h2>
        <ul className="mb-3 flex flex-col gap-2">
          {application.notes.map((n) => (
            <li
              key={n.id}
              className="flex items-start justify-between rounded border border-zinc-200 px-3 py-2 text-sm"
            >
              <div>
                <p className="text-zinc-900">{n.content}</p>
                <p className="text-xs text-zinc-400">{new Date(n.createdAt).toLocaleString()}</p>
              </div>
              <button
                onClick={() => handleDeleteNote(n.id)}
                className="text-xs text-red-600 hover:underline"
              >
                Remove
              </button>
            </li>
          ))}
          {application.notes.length === 0 && (
            <li className="text-sm text-zinc-400">No notes yet.</li>
          )}
        </ul>
        <form onSubmit={handleAddNote} className="flex gap-2">
          <input
            className="flex-1 rounded border border-zinc-300 px-2 py-1.5 text-sm"
            placeholder="Add a note..."
            value={noteContent}
            onChange={(e) => setNoteContent(e.target.value)}
          />
          <button
            type="submit"
            className="rounded bg-zinc-900 px-3 py-1.5 text-sm text-white hover:bg-zinc-800"
          >
            Add Note
          </button>
        </form>
      </section>

      {application.statusHistory.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 text-sm font-medium text-zinc-700">Status History</h2>
          <ul className="flex flex-col gap-1 text-sm text-zinc-500">
            {application.statusHistory.map((h) => (
              <li key={h.id}>
                {h.oldStatus
                  ? `${statusLabel(h.oldStatus)} → ${statusLabel(h.newStatus)}`
                  : `Set to ${statusLabel(h.newStatus)}`} on{" "}
                {new Date(h.changedAt).toLocaleString()}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
