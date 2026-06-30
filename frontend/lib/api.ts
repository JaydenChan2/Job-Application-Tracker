import axios from "axios";

export const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000",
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
    if (error.response?.status === 401 && typeof window !== "undefined") {
      localStorage.removeItem("token");
      window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);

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
  appliedAt: string;
  deadline: string | null;
  createdAt: string;
  updatedAt: string;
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
