// Service worker: owns the login token and all calls to the Job Tracker API.
// Extension pages with host_permissions for the API aren't subject to CORS, so
// the backend needs no changes for this.
import { API_URL } from "./config.js";

class ApiError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

async function getState() {
  return chrome.storage.local.get({ token: null, email: null, autoTrack: true });
}

async function api(path, { method = "GET", body } = {}) {
  const { token } = await getState();
  let res;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Can't reach Job Tracker. Check your connection and try again.", "network");
  }

  if (res.status === 401 && !path.startsWith("/auth/")) {
    await chrome.storage.local.remove(["token", "email"]);
    throw new ApiError("Your session expired. Log in again from the extension.", "not_logged_in");
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error ?? `Request failed (${res.status})`, "api");
  return data;
}

/** Today's date in the user's time zone as YYYY-MM-DD. */
function today() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

// Compare postings by host + path, ignoring "/apply"-style suffixes, case, and trailing slashes.
function normalizeUrl(url) {
  try {
    const u = new URL(url);
    const keep = ["jk", "gh_jid", "jobId", "id"].filter((k) => u.searchParams.get(k)).map((k) => `${k}=${u.searchParams.get(k)}`);
    const path = u.pathname.replace(/\/(apply|application|thanks|confirmation)\/?$/i, "").replace(/\/+$/, "");
    return `${u.hostname.replace(/^www\./, "")}${path}?${keep.join("&")}`.toLowerCase();
  } catch {
    return "";
  }
}

const same = (a, b) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

async function findExisting(job) {
  const applications = await api("/applications");
  const url = job.jobUrl ? normalizeUrl(job.jobUrl) : "";
  return applications.find(
    (a) =>
      (url && a.jobUrl && normalizeUrl(a.jobUrl) === url) ||
      (same(a.company, job.company) && same(a.role, job.role))
  );
}

async function saveApplication(job) {
  // Check duplicates first: a matching link is enough even if the page didn't
  // show the company/role (e.g. a bare "thanks for applying" page).
  const existing = await findExisting(job);
  if (existing) return { result: "duplicate", application: existing };
  if (!job.company || !job.role) return { result: "incomplete", job };

  const application = await api("/applications", {
    method: "POST",
    body: {
      company: job.company,
      role: job.role,
      status: job.status || "applied",
      location: job.location || undefined,
      salary: job.salary || undefined,
      jobUrl: job.jobUrl || undefined,
      appliedAt: job.appliedAt || today(),
    },
  });
  return { result: "created", application };
}

// The job page (where title/company are visible) usually comes before the
// "thanks for applying" page, so remember the last job seen in each tab.
const contextKey = (tabId) => `context:${tabId}`;

async function rememberJob(tabId, job) {
  if (tabId == null || !job?.confident) return;
  await chrome.storage.session.set({ [contextKey(tabId)]: { ...job, seenAt: Date.now() } });
}

async function jobForSubmission(tabId, current) {
  const stored = tabId == null ? null : (await chrome.storage.session.get(contextKey(tabId)))[contextKey(tabId)];
  const recent = stored && stored.host === current.host && Date.now() - stored.seenAt < 6 * 60 * 60 * 1000 ? stored : null;
  if (!recent) return current;
  // Prefer whichever has real job data, filling gaps from the other.
  const [primary, secondary] = current.confident ? [current, recent] : [recent, current];
  const merged = { ...secondary };
  for (const [key, value] of Object.entries(primary)) if (value) merged[key] = value;
  return merged;
}

async function handle(message, sender) {
  const tabId = sender.tab?.id;
  switch (message.type) {
    case "getState": {
      const { email, autoTrack } = await getState();
      return { loggedIn: Boolean(email), email, autoTrack };
    }
    case "login": {
      const data = await api("/auth/login", {
        method: "POST",
        body: { email: message.email, password: message.password },
      });
      await chrome.storage.local.set({ token: data.token, email: data.user.email });
      return { email: data.user.email };
    }
    case "logout":
      await chrome.storage.local.remove(["token", "email"]);
      return {};
    case "setAutoTrack":
      await chrome.storage.local.set({ autoTrack: Boolean(message.value) });
      return {};
    case "jobSeen":
      await rememberJob(tabId, message.job);
      return {};
    case "applicationSubmitted": {
      const { email, autoTrack } = await getState();
      if (!autoTrack) return { result: "disabled" };
      if (!email) return { result: "not_logged_in" };
      return saveApplication(await jobForSubmission(tabId, message.job));
    }
    case "saveApplication":
      return saveApplication(message.job);
    case "deleteApplication":
      await api(`/applications/${message.id}`, { method: "DELETE" });
      return {};
    default:
      throw new ApiError(`Unknown message: ${message.type}`, "bad_message");
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handle(message, sender).then(
    (data) => sendResponse({ ok: true, ...data }),
    (err) => sendResponse({ ok: false, error: err.message, code: err.code ?? "error" })
  );
  return true; // keep the channel open for the async response
});

chrome.tabs.onRemoved.addListener((tabId) => chrome.storage.session.remove(contextKey(tabId)));
