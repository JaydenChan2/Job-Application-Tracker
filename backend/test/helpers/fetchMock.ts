import { vi } from "vitest";

export type Route = (url: URL) => { status?: number; body?: unknown } | Promise<{ status?: number; body?: unknown }> | undefined;

/**
 * Replaces global fetch with a router over fake responses. Unmatched URLs
 * return 404. Returns the list of requested URLs so tests can count calls.
 */
export function mockFetch(route: Route) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const url = new URL(String(input));
      calls.push(url.toString());
      const res = (await route(url)) ?? { status: 404, body: { error: "not found" } };
      return new Response(JSON.stringify(res.body ?? null), {
        status: res.status ?? 200,
        headers: { "Content-Type": "application/json" },
      });
    })
  );
  return calls;
}

export const daysAgo = (days: number, now = Date.now()) => new Date(now - days * 86_400_000).toISOString();
