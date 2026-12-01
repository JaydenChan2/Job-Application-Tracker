import { useSyncExternalStore } from "react";
import { api } from "./api";

// Login state lives in localStorage ("token", "email"). Components read it with
// useSession(), which re-renders them whenever it changes (in this tab or another).

const EVENT = "session-change";

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

const snapshot = () => `${read("token") ? "1" : "0"}|${read("email") ?? ""}`;

/** { loggedIn, email } — both unknown (false / null) during server rendering. */
export function useSession() {
  const value = useSyncExternalStore(subscribe, snapshot, () => "0|");
  const [token, email] = value.split("|");
  return { loggedIn: token === "1", email: email || null };
}

export function saveSession(token: string, email: string) {
  localStorage.setItem("token", token);
  localStorage.setItem("email", email);
  window.dispatchEvent(new Event(EVENT));
}

export function clearSession() {
  localStorage.removeItem("token");
  localStorage.removeItem("email");
  window.dispatchEvent(new Event(EVENT));
}

export interface Account {
  id: string;
  email: string;
  createdAt: string;
  stats: { applications: number; resumes: number; jobBoards: number };
}

/** Load the account from the server and remember its email (it may be missing locally). */
export async function fetchAccount() {
  const { data } = await api.get<Account>("/auth/me");
  if (read("email") !== data.email) {
    localStorage.setItem("email", data.email);
    window.dispatchEvent(new Event(EVENT));
  }
  return data;
}
