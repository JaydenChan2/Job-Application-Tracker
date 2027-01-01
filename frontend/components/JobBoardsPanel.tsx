"use client";

import { FormEvent, useEffect, useState } from "react";
import { Building2, ChevronDown, Plus, Trash2 } from "lucide-react";
import { api, getErrorMessage, JobBoardInfo, JobBoardsResponse } from "@/lib/api";
import { Button, Card, CardHeader, cx, IconButton, inputClass } from "./ui";

function BoardRow({ board, onRemove }: { board: JobBoardInfo; onRemove?: () => void }) {
  return (
    <li className="flex items-center gap-2 py-1.5 text-sm">
      <span
        className={cx(
          "size-1.5 shrink-0 rounded-full",
          board.state === "ready" ? "bg-accent" : board.state === "error" ? "bg-red-400" : "bg-amber-400"
        )}
        title={board.error ?? board.state}
      />
      <a href={board.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate text-fg hover:underline">
        {board.name}
      </a>
      <span className="shrink-0 text-xs text-subtle">
        {board.state === "error" ? "Unavailable" : board.state === "loading" ? "Scans soon" : `${board.postings} recent`}
      </span>
      {onRemove && <IconButton icon={Trash2} label={`Remove ${board.name}`} onClick={onRemove} className="size-8" />}
    </li>
  );
}

/** Companies whose careers boards are scanned, plus a form to add more. */
export default function JobBoardsPanel({ onChange }: { onChange: () => void }) {
  const [boards, setBoards] = useState<JobBoardsResponse | null>(null);
  const [url, setUrl] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDefaults, setShowDefaults] = useState(false);

  useEffect(() => {
    api
      .get<JobBoardsResponse>("/jobs/boards")
      .then((res) => setBoards(res.data))
      .catch(() => setBoards({ defaults: [], custom: [] }));
  }, []);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!url.trim()) return;
    setError(null);
    setAdding(true);
    try {
      const res = await api.post<JobBoardInfo>("/jobs/boards", { url });
      setBoards((prev) => prev && { ...prev, custom: [...prev.custom, res.data] });
      setUrl("");
      onChange();
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't add that job board"));
    } finally {
      setAdding(false);
    }
  }

  async function remove(board: JobBoardInfo) {
    if (!board.id) return;
    try {
      await api.delete(`/jobs/boards/${board.id}`);
      setBoards((prev) => prev && { ...prev, custom: prev.custom.filter((b) => b.id !== board.id) });
      onChange();
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't remove that job board"));
    }
  }

  const total = boards ? boards.defaults.length + boards.custom.length : null;

  return (
    <Card>
      <CardHeader
        icon={Building2}
        title="Companies"
        subtitle={total !== null ? `Scanning ${total} company career boards` : "Loading…"}
      />
      <div className="flex flex-col gap-3 px-5 pb-5">
        <form onSubmit={add} className="flex flex-col gap-2">
          <div className="flex gap-2">
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="jobs.lever.co/acme"
              className={inputClass}
              aria-label="Careers page link"
            />
            <Button type="submit" icon={Plus} disabled={adding || !url.trim()} className="shrink-0">
              {adding ? "Adding…" : "Add"}
            </Button>
          </div>
          <p className="text-[11px] text-subtle">
            Paste any company&apos;s Greenhouse, Lever or Ashby careers page link to include its jobs.
          </p>
          {error && <p className="text-xs text-red-300">{error}</p>}
        </form>

        {boards && boards.custom.length > 0 && (
          <div>
            <p className="text-[11px] font-medium text-subtle">Added by you</p>
            <ul className="divide-y divide-line">
              {boards.custom.map((b) => (
                <BoardRow key={b.id} board={b} onRemove={() => remove(b)} />
              ))}
            </ul>
          </div>
        )}

        {boards && boards.defaults.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setShowDefaults((v) => !v)}
              className="flex w-full items-center justify-between text-[11px] font-medium text-subtle hover:text-fg"
              aria-expanded={showDefaults}
            >
              Built-in ({boards.defaults.length})
              <ChevronDown className={cx("size-3.5 transition", showDefaults && "rotate-180")} />
            </button>
            {showDefaults && (
              <ul className="mt-1 max-h-72 divide-y divide-line overflow-y-auto pr-1">
                {boards.defaults.map((b) => (
                  <BoardRow key={`${b.provider}:${b.slug}`} board={b} />
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
