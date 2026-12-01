"use client";

import { ChangeEvent, FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Briefcase, Building2, Check, FileText, KeyRound, LogOut, Pencil, Trash2, Upload, X } from "lucide-react";
import { api, getErrorMessage, Resume } from "@/lib/api";
import { formatTimestamp } from "@/lib/dates";
import { fileToBase64, MAX_RESUME_BYTES, RESUME_ACCEPT } from "@/lib/files";
import { Account, clearSession, fetchAccount } from "@/lib/session";
import AppShell from "@/components/AppShell";
import { Avatar } from "@/components/AccountMenu";
import { Button, Card, CardHeader, FieldLabel, IconButton, inputClass, Tag } from "@/components/ui";

function Stat({ icon: Icon, label, value, href }: { icon: typeof Briefcase; label: string; value: ReactNode; href: string }) {
  return (
    <Link href={href} className="flex flex-col gap-1 rounded-2xl border border-line bg-surface-2 px-4 py-3 transition hover:border-subtle/60">
      <span className="flex items-center gap-1.5 text-xs text-muted">
        <Icon className="size-3.5" />
        {label}
      </span>
      <span className="text-2xl font-semibold text-fg">{value}</span>
    </Link>
  );
}

function ResumeRow({
  resume,
  onRenamed,
  onDeleted,
}: {
  resume: Resume;
  onRenamed: (r: Resume) => void;
  onDeleted: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(resume.name);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function rename(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || name.trim() === resume.name) return setEditing(false);
    setBusy(true);
    setError(null);
    try {
      const res = await api.patch<Resume>(`/resumes/${resume.id}`, { name });
      onRenamed({ ...resume, name: res.data.name });
      setEditing(false);
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't rename the resume"));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api.delete(`/resumes/${resume.id}`);
      onDeleted();
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't delete the resume"));
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-muted">
          <FileText className="size-4" />
        </span>
        {editing ? (
          <form onSubmit={rename} className="flex min-w-0 flex-1 items-center gap-2">
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={200}
              className={inputClass}
              aria-label="Resume name"
            />
            <IconButton icon={Check} label="Save name" type="submit" disabled={busy} />
            <IconButton
              icon={X}
              label="Cancel"
              type="button"
              onClick={() => {
                setName(resume.name);
                setEditing(false);
              }}
            />
          </form>
        ) : (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-fg">{resume.name}</p>
            <p className="text-xs text-subtle">
              Uploaded {formatTimestamp(resume.createdAt)} · used for {resume.applicationCount ?? 0}{" "}
              {resume.applicationCount === 1 ? "application" : "applications"}
            </p>
          </div>
        )}
        {!editing && resume.averageMatch != null && (
          <Tag tone={resume.averageMatch >= 60 ? "green" : "amber"}>{resume.averageMatch}% avg match</Tag>
        )}
        {!editing && !confirming && (
          <>
            <IconButton icon={Pencil} label={`Rename ${resume.name}`} onClick={() => setEditing(true)} />
            <IconButton icon={Trash2} label={`Delete ${resume.name}`} onClick={() => setConfirming(true)} />
          </>
        )}
      </div>
      {confirming && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-red-400/20 bg-red-400/10 px-3 py-2 text-xs text-red-200">
          <span className="mr-auto">
            Delete this resume? Applications that used it are kept but lose their match scores.
          </span>
          <Button size="sm" variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
            Cancel
          </Button>
          <Button size="sm" variant="danger" icon={Trash2} onClick={remove} disabled={busy}>
            Delete
          </Button>
        </div>
      )}
      {error && <p className="text-xs text-red-300">{error}</p>}
    </li>
  );
}

function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    if (next.length < 8) return setMessage({ ok: false, text: "New password must be at least 8 characters." });
    if (next !== confirm) return setMessage({ ok: false, text: "The new passwords don't match." });
    setBusy(true);
    try {
      await api.post("/auth/password", { currentPassword: current, newPassword: next });
      setCurrent("");
      setNext("");
      setConfirm("");
      setMessage({ ok: true, text: "Password updated." });
    } catch (err) {
      setMessage({ ok: false, text: getErrorMessage(err, "Couldn't change your password") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 px-5 pb-5">
      <FieldLabel label="Current password">
        <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={inputClass} required />
      </FieldLabel>
      <FieldLabel label="New password">
        <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={inputClass} required minLength={8} />
      </FieldLabel>
      <FieldLabel label="Confirm new password">
        <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputClass} required />
      </FieldLabel>
      {message && <p className={message.ok ? "text-xs text-accent" : "text-xs text-red-300"}>{message.text}</p>}
      <Button type="submit" disabled={busy || !current || !next || !confirm} className="self-start">
        {busy ? "Updating…" : "Update password"}
      </Button>
    </form>
  );
}

export default function ProfilePage() {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [resumes, setResumes] = useState<Resume[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadMessage, setUploadMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!localStorage.getItem("token")) {
      router.replace("/login");
      return;
    }
    fetchAccount()
      .then(setAccount)
      .catch((err) => setError(getErrorMessage(err, "Failed to load your account")));
    api
      .get<Resume[]>("/resumes")
      .then((res) => setResumes(res.data))
      .catch((err) => setError(getErrorMessage(err, "Failed to load your resumes")));
  }, [router]);

  async function upload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadMessage(null);
    if (file.size > MAX_RESUME_BYTES) return setUploadMessage({ ok: false, text: "That file is larger than 5 MB." });
    setUploading(true);
    try {
      const res = await api.post<Resume>("/resumes", {
        fileName: file.name,
        contentType: file.type || undefined,
        data: await fileToBase64(file),
      });
      if (res.data.duplicate) {
        setUploadMessage({ ok: true, text: `"${res.data.name}" is already uploaded.` });
      } else {
        setResumes((prev) => [{ ...res.data, applicationCount: 0, averageMatch: null }, ...(prev ?? [])]);
        setAccount((prev) => prev && { ...prev, stats: { ...prev.stats, resumes: prev.stats.resumes + 1 } });
        setUploadMessage({ ok: true, text: `Uploaded "${res.data.name}".` });
      }
    } catch (err) {
      setUploadMessage({ ok: false, text: getErrorMessage(err, "Failed to upload resume") });
    } finally {
      setUploading(false);
    }
  }

  function logout() {
    clearSession();
    router.push("/login");
  }

  return (
    <AppShell
      title="Profile"
      subtitle={account ? `Member since ${formatTimestamp(account.createdAt)}` : "Your account and resumes"}
    >
      <input ref={fileInput} type="file" accept={RESUME_ACCEPT} className="hidden" onChange={upload} />
      {error && <p className="mb-4 text-sm text-red-300">{error}</p>}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card className="p-5">
            <div className="flex items-center gap-4">
              <Avatar email={account?.email ?? null} className="size-14 text-xl" />
              <div className="min-w-0">
                <p className="truncate text-lg font-semibold text-fg">{account?.email ?? "Loading…"}</p>
                <p className="text-sm text-muted">Job seeker</p>
              </div>
            </div>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Stat icon={Briefcase} label="Applications" value={account?.stats.applications ?? "–"} href="/dashboard" />
              <Stat icon={FileText} label="Resumes" value={account?.stats.resumes ?? "–"} href="#resumes" />
              <Stat icon={Building2} label="Companies you added" value={account?.stats.jobBoards ?? "–"} href="/jobs" />
            </div>
          </Card>

          <Card>
            <CardHeader
              icon={FileText}
              title="Resumes"
              subtitle="Used for keyword matching, interview chances and job matches"
              action={
                <Button size="sm" variant="primary" icon={Upload} onClick={() => fileInput.current?.click()} disabled={uploading}>
                  {uploading ? "Uploading…" : "Upload"}
                </Button>
              }
            />
            <div id="resumes" className="scroll-mt-6 px-5 pb-3">
              {uploadMessage && (
                <p className={uploadMessage.ok ? "pb-2 text-xs text-accent" : "pb-2 text-xs text-red-300"}>{uploadMessage.text}</p>
              )}
              {!resumes && <p className="pb-3 text-sm text-muted">Loading…</p>}
              {resumes && resumes.length === 0 && (
                <p className="pb-3 text-sm text-muted">No resumes yet. Upload a PDF, DOCX or TXT file (up to 5 MB).</p>
              )}
              {resumes && resumes.length > 0 && (
                <ul className="divide-y divide-line">
                  {resumes.map((r) => (
                    <ResumeRow
                      key={r.id}
                      resume={r}
                      onRenamed={(updated) => setResumes((prev) => prev?.map((x) => (x.id === updated.id ? updated : x)) ?? null)}
                      onDeleted={() => {
                        setResumes((prev) => prev?.filter((x) => x.id !== r.id) ?? null);
                        setAccount((prev) => prev && { ...prev, stats: { ...prev.stats, resumes: prev.stats.resumes - 1 } });
                      }}
                    />
                  ))}
                </ul>
              )}
            </div>
          </Card>
        </div>

        <aside className="flex flex-col gap-5">
          <Card>
            <CardHeader icon={KeyRound} title="Change password" />
            <PasswordForm />
          </Card>
          <Card>
            <CardHeader icon={LogOut} title="Session" subtitle="Logins last 7 days on each device" />
            <div className="px-5 pb-5">
              <Button variant="danger" icon={LogOut} onClick={logout}>
                Log out
              </Button>
            </div>
          </Card>
        </aside>
      </div>
    </AppShell>
  );
}
