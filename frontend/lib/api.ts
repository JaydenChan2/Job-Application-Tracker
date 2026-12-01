import axios, { isAxiosError } from "axios";

// NEXT_PUBLIC_* variables are inlined at BUILD time. On Vercel this must be set
// in Project Settings → Environment Variables *before* deploying, otherwise the
// deployed site will try to call localhost.
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/+$/, "");

export const api = axios.create({
  baseURL: API_URL,
});

api.interceptors.request.use((config) => {
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    // A 401 from /auth/login or /auth/register just means bad credentials; let
    // the form show the error instead of redirecting (which reloads the page).
    const isAuthRequest = error.config?.url?.startsWith("/auth/");
    if (error.response?.status === 401 && !isAuthRequest && typeof window !== "undefined") {
      localStorage.removeItem("token");
      localStorage.removeItem("email");
      window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);

export function getErrorMessage(err: unknown, fallback = "Something went wrong"): string {
  if (isAxiosError(err)) {
    const message = (err.response?.data as { error?: unknown } | undefined)?.error;
    if (typeof message === "string") return message;
    if (!err.response) {
      return `Can't reach the server at ${API_URL}. Check that the backend is running and that NEXT_PUBLIC_API_URL / CORS are configured.`;
    }
  }
  return fallback;
}

export type Status =
  | "applied"
  | "oa"
  | "phone_screen"
  | "interview"
  | "offer"
  | "rejected"
  | "withdrawn";

export const STATUSES: Status[] = [
  "applied",
  "oa",
  "phone_screen",
  "interview",
  "offer",
  "rejected",
  "withdrawn",
];

export interface Application {
  id: string;
  company: string;
  role: string;
  status: Status;
  jobUrl: string | null;
  location: string | null;
  salary: string | null;
  jobDescription: string | null;
  appliedAt: string;
  deadline: string | null;
  followUpAt: string | null;
  resumeId: string | null;
  resume?: { id: string; name: string } | null;
  matchScore: number | null;
  matchedKeywords: string[];
  missingKeywords: string[];
  createdAt: string;
  updatedAt: string;
}

/** Shape returned by GET /applications (includes past statuses for stats). */
export interface ApplicationListItem extends Application {
  statusHistory?: { newStatus: string }[];
  interviewChance?: PredictionSummary | null;
}

// ---------- Interview-chance predictor (GET /applications/:id/prediction) ----------

export type Confidence = "low" | "medium" | "high";

export type PredictionSummary =
  | { state: "estimate"; chance: number; low: number; high: number; confidence: Confidence }
  | { state: "reached" | "closed" };

export interface PredictionFactor {
  label: string;
  detail: string;
  /** Percentage points (+ helps). */
  impact: number;
  /** Odds multiplier (>1 helps). */
  odds: number;
}

export type Prediction =
  | {
      state: "estimate";
      chance: number;
      low: number;
      high: number;
      confidence: Confidence;
      factors: PredictionFactor[];
      suggestions: { label: string; chance: number }[];
      basis: {
        outcomes: number;
        interviewed: number;
        hasResume: boolean;
        hasDescription: boolean;
        matchScore: number | null;
        requiredYears: number | null;
        resumeYears: number | null;
        roleLevel: "intern" | "entry" | "mid" | "senior";
        student: boolean;
        daysWaiting: number | null;
      };
    }
  | { state: "reached"; status: string }
  | { state: "closed"; status: string };

/** "12%", or "<1%" for tiny chances. */
export function formatChance(chance: number) {
  return chance < 1 ? "<1%" : `${Math.round(chance)}%`;
}

export function chanceTone(chance: number): "green" | "amber" | "red" {
  return chance >= 25 ? "green" : chance >= 8 ? "amber" : "red";
}

/** Statuses where the process is still ongoing. */
export const ACTIVE_STATUSES: Status[] = ["applied", "oa", "phone_screen", "interview", "offer"];

export function isActive(status: Status) {
  return ACTIVE_STATUSES.includes(status);
}

export interface Resume {
  id: string;
  name: string;
  createdAt: string;
  applicationCount?: number;
  averageMatch?: number | null;
  text?: string;
  duplicate?: boolean;
}

export interface Contact {
  id: string;
  applicationId: string;
  name: string;
  email: string | null;
  linkedinUrl: string | null;
  relationship: string;
}

export interface Note {
  id: string;
  applicationId: string;
  content: string;
  createdAt: string;
}

export interface StatusHistoryEntry {
  id: string;
  applicationId: string;
  oldStatus: string | null;
  newStatus: string;
  changedAt: string;
}

export interface ApplicationDetail extends Application {
  contacts: Contact[];
  notes: Note[];
  statusHistory: StatusHistoryEntry[];
}

/* ---------- Job suggestions ---------- */

export type JobSource = "greenhouse" | "lever" | "ashby";

export type JobType = "internship" | "full_time" | "part_time" | "contract";

export const JOB_TYPE_LABELS: Record<JobType, string> = {
  internship: "Internship / Co-op",
  full_time: "Full-time",
  part_time: "Part-time",
  contract: "Contract / Temporary",
};

export interface JobSuggestion {
  /** Posting id, used to track it as an application. */
  key: string;
  /** "company|title", used to dismiss the role (all locations). */
  roleKey: string;
  company: string;
  title: string;
  locations: string[];
  remote: boolean;
  url: string;
  postedAt: string;
  salary: string | null;
  employmentType: string | null;
  jobType: JobType;
  level: "intern" | "entry" | "mid" | "senior";
  requiredYears: number | null;
  score: number;
  matchedKeywords: string[];
  missingKeywords: string[];
  reasons: string[];
  /** False when the role looks well above the resume's experience level. */
  fitsLevel: boolean;
  source: JobSource;
}

export interface SuggestionsResponse {
  resume: { id: string; name: string };
  profile: { student: boolean; resumeYears: number | null; skills: string[] };
  stats: {
    scanned: number;
    recent: number;
    alreadyTracked: number;
    dismissed: number;
    boards: number;
    boardsReady: number;
    boardsLoading: number;
    boardsFailed: number;
  };
  suggestions: JobSuggestion[];
}

export interface JobBoardInfo {
  id?: string;
  provider: JobSource;
  slug: string;
  name: string;
  url: string;
  state: "ready" | "loading" | "error";
  postings: number;
  error: string | null;
}

export interface JobBoardsResponse {
  defaults: JobBoardInfo[];
  custom: JobBoardInfo[];
}
