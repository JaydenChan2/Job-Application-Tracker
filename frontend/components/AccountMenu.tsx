"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, LogIn, LogOut, LucideIcon, Sparkles, UserPlus, UserRound } from "lucide-react";
import { clearSession, fetchAccount, useSession } from "@/lib/session";
import { cx } from "./ui";

export function Avatar({ email, className }: { email: string | null; className?: string }) {
  return (
    <span
      className={cx(
        "flex size-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-sm font-semibold text-accent uppercase",
        className
      )}
    >
      {email ? email[0] : <UserRound className="size-4" />}
    </span>
  );
}

const itemClass =
  "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-muted transition hover:bg-surface-2 hover:text-fg focus-visible:bg-surface-2 focus-visible:text-fg focus-visible:outline-none";

function MenuLink({ href, icon: Icon, children }: { href: string; icon: LucideIcon; children: string }) {
  return (
    <Link href={href} role="menuitem" className={itemClass}>
      <Icon className="size-4" />
      {children}
    </Link>
  );
}

/** The account button in the top bar, with a menu for the profile and logging in or out. */
export default function AccountMenu() {
  const router = useRouter();
  const pathname = usePathname();
  const { loggedIn, email } = useSession();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  // Older sessions may not have the email saved locally; fetch it once.
  useEffect(() => {
    if (loggedIn && !email) fetchAccount().catch(() => {});
  }, [loggedIn, email]);

  // Close on navigation, outside click, or Escape.
  useEffect(() => {
    queueMicrotask(() => setOpen(false));
  }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function logout() {
    clearSession();
    setOpen(false);
    router.push("/login");
  }

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center gap-2.5 rounded-full py-0.5 pr-2 pl-0.5 transition hover:bg-surface-2"
      >
        <Avatar email={loggedIn ? email : null} />
        <span className="hidden text-left leading-tight sm:block">
          <span className="block max-w-40 truncate text-sm font-medium text-fg">
            {loggedIn ? email ?? "Your account" : "Not signed in"}
          </span>
          <span className="block text-[11px] text-subtle">{loggedIn ? "Job seeker" : "Log in to continue"}</span>
        </span>
        <ChevronDown className={cx("hidden size-3.5 text-subtle transition sm:block", open && "rotate-180")} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute top-full right-0 z-50 mt-2 w-64 rounded-2xl border border-line bg-surface p-1.5 shadow-2xl shadow-black/40"
        >
          {loggedIn ? (
            <>
              <div className="flex items-center gap-2.5 px-3 py-2.5">
                <Avatar email={email} className="size-8" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-fg">{email ?? "Loading…"}</p>
                  <p className="text-[11px] text-subtle">Signed in</p>
                </div>
              </div>
              <div className="my-1 h-px bg-line" />
              <MenuLink href="/profile" icon={UserRound}>
                Profile & resumes
              </MenuLink>
              <MenuLink href="/jobs" icon={Sparkles}>
                Job matches
              </MenuLink>
              <div className="my-1 h-px bg-line" />
              <button type="button" role="menuitem" onClick={logout} className={itemClass}>
                <LogOut className="size-4" />
                Log out
              </button>
            </>
          ) : (
            <>
              <MenuLink href="/login" icon={LogIn}>
                Log in
              </MenuLink>
              <MenuLink href="/register" icon={UserPlus}>
                Create account
              </MenuLink>
            </>
          )}
        </div>
      )}
    </div>
  );
}
