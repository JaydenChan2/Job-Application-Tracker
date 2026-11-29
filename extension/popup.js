import { APP_URL } from "./config.js";

const $ = (id) => document.getElementById(id);
const send = (message) => chrome.runtime.sendMessage(message);

function show(view) {
  for (const id of ["loading", "login", "main"]) $(id).hidden = id !== view;
}

function today() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function setResult(text, kind, link) {
  const el = $("save-result");
  el.hidden = false;
  el.className = kind;
  el.textContent = text;
  if (link) {
    const a = Object.assign(document.createElement("a"), { href: link, target: "_blank", rel: "noopener", textContent: " View \u2197" });
    el.append(a);
  }
}

// Read job details from the active tab. Pages extensions can't access
// (chrome://, the Web Store) fall back to the tab's title and URL.
async function readActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return {};
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["extract.js"] });
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => window.__jobTrackerExtract(),
    });
    return result ?? {};
  } catch {
    return { role: tab.title ?? "", jobUrl: tab.url?.startsWith("http") ? tab.url : "" };
  }
}

async function showMain(state) {
  $("who").textContent = state.email;
  $("auto-track").checked = state.autoTrack;
  $("appliedAt").value = today();
  show("main");

  const job = await readActiveTab();
  for (const field of ["company", "role", "location", "salary", "jobUrl"]) {
    if (job[field]) $(field).value = job[field];
  }
  (job.company ? $("role") : $("company")).focus();
}

async function init() {
  $("open-app").href = APP_URL;
  const state = await send({ type: "getState" });
  if (state?.loggedIn) await showMain(state);
  else show("login");
}

$("login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const button = e.submitter;
  button.disabled = true;
  button.textContent = "Logging in\u2026";
  $("login-error").hidden = true;
  const res = await send({ type: "login", email: $("email").value, password: $("password").value });
  button.disabled = false;
  button.textContent = "Log in";
  if (!res?.ok) {
    $("login-error").textContent = res?.error ?? "Login failed";
    $("login-error").hidden = false;
    return;
  }
  $("password").value = "";
  await showMain(await send({ type: "getState" }));
});

$("save").addEventListener("submit", async (e) => {
  e.preventDefault();
  const button = $("save-button");
  button.disabled = true;
  button.textContent = "Saving\u2026";
  const job = Object.fromEntries(
    ["company", "role", "location", "salary", "jobUrl", "status", "appliedAt"].map((f) => [f, $(f).value.trim()])
  );
  const res = await send({ type: "saveApplication", job });
  button.disabled = false;
  button.textContent = "Save application";

  if (!res?.ok) {
    if (res?.code === "not_logged_in") return init();
    return setResult(res?.error ?? "Couldn't save.", "error");
  }
  const link = res.application ? `${APP_URL}/applications/${res.application.id}` : null;
  if (res.result === "created") setResult("Saved!", "success", link);
  else if (res.result === "duplicate") setResult("Already in your tracker.", "muted", link);
  else setResult("Company and role are required.", "error");
});

$("auto-track").addEventListener("change", (e) => send({ type: "setAutoTrack", value: e.target.checked }));

$("logout").addEventListener("click", async (e) => {
  e.preventDefault();
  await send({ type: "logout" });
  show("login");
});

init();
