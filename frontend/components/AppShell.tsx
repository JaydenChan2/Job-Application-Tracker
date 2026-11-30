"use client";

import { ReactNode, useEffect, useRef, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, BriefcaseBusiness, LayoutGrid, LogOut, LucideIcon, Plus, Search, Sparkles } from "lucide-react";
import { cx, IconButton, iconButtonClass } from "./ui";

export interface StatChip {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
}

// The email saved at login, read without causing a hydration mismatch.
const subscribe = () => () => {};
function useEmail() {
  return useSyncExternalStore(
    subscribe,
    () => localStorage.getItem("email"),
    () => null
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cx("inline-flex size-10 items-center justify-center rounded-2xl bg-accent text-accent-fg", className)}>
      <BriefcaseBusiness className="size-5" strokeWidth={2.25} />
    </span>
  );
}

export default function AppShell({
  title,
  subtitle,
  actions,
  chips,
  search,
  alerts,
  onAlertsClick,
  onAdd,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  chips?: StatChip[];
  search?: { value: string; onChange: (value: string) => void };
  alerts?: number;
  onAlertsClick?: () => void;
  onAdd?: () => void;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const email = useEmail();
  const searchRef = useRef<HTMLInputElement>(null);

  // ⌘K / Ctrl+K focuses search.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function logout() {
    localStorage.removeItem("token");
    localStorage.removeItem("email");
    router.push("/login");
  }

  const addButton = onAdd ? (
    <IconButton icon={Plus} label="Add application" onClick={onAdd} />
  ) : (
    <Link href="/dashboard?new=1" aria-label="Add application" title="Add application" className={iconButtonClass()}>
      <Plus className="size-4" />
    </Link>
  );

  return (
    <div className="flex min-h-screen w-full">
      {/* Icon rail */}
      <aside className="sticky top-0 hidden h-screen w-20 shrink-0 flex-col items-center gap-3 border-r border-line bg-surface py-5 md:flex">
        <Link href="/dashboard" aria-label="Job Tracker home">
          <Logo />
        </Link>
        <div className="my-2 h-px w-8 bg-line" />
        <Link
          href="/dashboard"
          aria-label="Dashboard"
          title="Dashboard"
          className={iconButtonClass(pathname.startsWith("/dashboard") || pathname.startsWith("/applications"))}
        >
          <LayoutGrid className="size-4" />
        </Link>
        <Link
          href="/jobs"
          aria-label="Job matches"
          title="Job matches"
          className={iconButtonClass(pathname.startsWith("/jobs"))}
        >
          <Sparkles className="size-4" />
        </Link>
        {addButton}
        <div className="flex-1" />
        <IconButton icon={LogOut} label="Log out" onClick={logout} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="flex flex-col gap-3 px-4 pt-4 sm:px-8 sm:pt-6">
          <div className="flex items-center gap-3">
            <Link href="/dashboard" className="md:hidden" aria-label="Job Tracker home">
              <Logo className="size-9" />
            </Link>

            {chips && chips.length > 0 && (
              <div className="no-scrollbar hidden min-w-0 flex-1 items-center gap-2 overflow-x-auto lg:flex">
                {chips.map((chip) => (
                  <span
                    key={chip.label}
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs text-muted"
                  >
                    <chip.icon className="size-3.5" />
                    {chip.label}
                    <span className="font-semibold text-fg">{chip.value}</span>
                  </span>
                ))}
              </div>
            )}
            <div className="flex-1 lg:hidden" />
            {!chips?.length && <div className="hidden flex-1 lg:block" />}

            {search && (
              <label className="hidden h-10 w-72 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-sm text-muted focus-within:border-accent/50 sm:flex">
                <Search className="size-4 shrink-0" />
                <input
                  ref={searchRef}
                  type="search"
                  value={search.value}
                  onChange={(e) => search.onChange(e.target.value)}
                  placeholder="Search applications…"
                  className="min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-subtle"
                />
                <kbd className="rounded-md bg-surface-3 px-1.5 py-0.5 font-sans text-[10px] text-muted">⌘K</kbd>
              </label>
            )}

            <div className="relative">
              {onAlertsClick ? (
                <IconButton icon={Bell} label="Needs attention" onClick={onAlertsClick} />
              ) : (
                <Link href="/dashboard#attention" aria-label="Needs attention" title="Needs attention" className={iconButtonClass()}>
                  <Bell className="size-4" />
                </Link>
              )}
              {!!alerts && (
                <span className="pointer-events-none absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-orange-500 px-1 text-[10px] font-semibold text-white">
                  {alerts > 9 ? "9+" : alerts}
                </span>
              )}
            </div>

            <div className="hidden h-8 w-px bg-line sm:block" />
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 items-center justify-center rounded-full bg-accent/15 text-sm font-semibold text-accent uppercase">
                {email?.[0] ?? "?"}
              </span>
              <div className="hidden leading-tight sm:block">
                <p className="max-w-40 truncate text-sm font-medium text-fg">{email ?? "Your account"}</p>
                <p className="text-[11px] text-subtle">Job seeker</p>
              </div>
            </div>
            <Link href="/jobs" aria-label="Job matches" title="Job matches" className={cx(iconButtonClass(pathname.startsWith("/jobs")), "md:hidden")}>
              <Sparkles className="size-4" />
            </Link>
            <IconButton icon={LogOut} label="Log out" onClick={logout} className="md:hidden" />
          </div>

          {/* Mobile: search + chips get their own row */}
          {search && (
            <label className="flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-sm text-muted sm:hidden">
              <Search className="size-4 shrink-0" />
              <input
                type="search"
                value={search.value}
                onChange={(e) => search.onChange(e.target.value)}
                placeholder="Search applications…"
                className="min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-subtle"
              />
            </label>
          )}
          {chips && chips.length > 0 && (
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:hidden">
              {chips.map((chip) => (
                <span
                  key={chip.label}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs text-muted"
                >
                  <chip.icon className="size-3.5" />
                  {chip.label}
                  <span className="font-semibold text-fg">{chip.value}</span>
                </span>
              ))}
            </div>
          )}

          {/* Page title */}
          <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-semibold tracking-tight text-fg sm:text-3xl">{title}</h1>
              {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-8">{children}</main>
      </div>
    </div>
  );
}
