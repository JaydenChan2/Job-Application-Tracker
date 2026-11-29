"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { BellRing, CalendarClock, Route } from "lucide-react";
import { api, getErrorMessage } from "@/lib/api";
import { Logo } from "./AppShell";
import { Button, inputClass } from "./ui";

const HIGHLIGHTS = [
  { icon: BellRing, text: "Follow-up reminders so nothing goes quiet" },
  { icon: CalendarClock, text: "Deadlines surfaced before they pass" },
  { icon: Route, text: "See your response and interview rates" },
];

export default function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Already logged in? Skip the form.
  useEffect(() => {
    if (localStorage.getItem("token")) router.replace("/dashboard");
  }, [router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.post<{ token: string; user: { email: string } }>(`/auth/${mode}`, { email, password });
      localStorage.setItem("token", res.data.token);
      localStorage.setItem("email", res.data.user.email);
      router.push("/dashboard");
    } catch (err) {
      setError(getErrorMessage(err, "Something went wrong"));
    } finally {
      setSubmitting(false);
    }
  }

  const isLogin = mode === "login";

  return (
    <div className="flex min-h-screen flex-1 items-center justify-center px-4 py-10">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-3xl border border-line bg-surface md:grid-cols-2">
        {/* Brand panel */}
        <div className="relative hidden flex-col justify-between overflow-hidden bg-surface-2 p-8 md:flex">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-24 -bottom-24 size-72 rounded-full bg-accent/10 blur-3xl"
          />
          <div className="flex items-center gap-3">
            <Logo />
            <span className="text-lg font-semibold text-fg">Job Tracker</span>
          </div>
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-fg">Your job search, organized.</h2>
            <ul className="mt-5 flex flex-col gap-3">
              {HIGHLIGHTS.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-3 text-sm text-muted">
                  <span className="flex size-8 items-center justify-center rounded-full bg-surface-3 text-accent">
                    <Icon className="size-4" />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
          </div>
          <p className="text-xs text-subtle">Track jobs, co-ops, and internships in one place.</p>
        </div>

        {/* Form */}
        <div className="p-8 sm:p-10">
          <div className="mb-8 flex items-center gap-3 md:hidden">
            <Logo />
            <span className="text-lg font-semibold text-fg">Job Tracker</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg">
            {isLogin ? "Welcome back" : "Create your account"}
          </h1>
          <p className="mt-1 mb-6 text-sm text-muted">
            {isLogin ? "Log in to see your applications." : "Start tracking your applications."}
          </p>
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <input
              type="email"
              className={inputClass}
              placeholder="Email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <input
              type="password"
              className={inputClass}
              placeholder={isLogin ? "Password" : "Password (8+ characters)"}
              autoComplete={isLogin ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={isLogin ? undefined : 8}
              required
            />
            {error && <p className="text-sm text-red-300">{error}</p>}
            <Button type="submit" variant="primary" disabled={submitting} className="mt-2 w-full">
              {submitting ? "Please wait…" : isLogin ? "Log in" : "Create account"}
            </Button>
          </form>
          <p className="mt-6 text-center text-sm text-muted">
            {isLogin ? (
              <>
                Don&apos;t have an account?{" "}
                <Link href="/register" className="font-medium text-accent hover:underline">
                  Sign up
                </Link>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <Link href="/login" className="font-medium text-accent hover:underline">
                  Log in
                </Link>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
