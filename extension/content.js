// Runs on supported job sites. Remembers the job you're looking at, and when the
// site shows its "application submitted" message, asks the background worker
// to save it, then shows a small confirmation with Undo.
(() => {
  // Content scripts can't import modules; keep in sync with config.js.
  const APP_URL = "https://job-application-tracker-nine-jade.vercel.app";
  const host = location.hostname;

  // Messages each site shows after you submit. LinkedIn and Indeed get narrow
  // phrases because "Application submitted" also appears as a badge on jobs
  // you applied to in the past.
  const GENERIC_SUCCESS =
    /thank(s| you) for (applying|your application|your interest and for applying)|application (was |has been )?(successfully )?(submitted|received)|we('ve| have) received your application|your application (was|has been) (sent|submitted|received)|application complete/i;
  const SITE_RULES = [
    { test: () => host.endsWith("linkedin.com"), success: /your application was sent to/i, scope: '[role="dialog"], .artdeco-modal' },
    { test: () => host.endsWith("indeed.com"), success: /your application has been submitted|application submitted!/i },
  ];
  const rule = SITE_RULES.find((r) => r.test()) ?? { success: GENERIC_SUCCESS };

  const send = (message) =>
    new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (response) => {
          resolve(chrome.runtime.lastError ? { ok: false, error: "Extension was reloaded. Refresh this page." } : response);
        });
      } catch {
        resolve({ ok: false, error: "Extension was reloaded. Refresh this page." });
      }
    });

  // ---- Confirmation toast (shadow DOM so the site's CSS can't affect it) ----
  let toastHost;
  function toast(html, { actions = [], timeout = 10000 } = {}) {
    toastHost?.remove();
    toastHost = document.createElement("div");
    toastHost.style.cssText = "all:initial;position:fixed;z-index:2147483647;bottom:20px;right:20px;";
    const root = toastHost.attachShadow({ mode: "closed" });
    root.innerHTML = `
      <style>
        .t{font:14px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#18181b;color:#fafafa;
           border-radius:10px;padding:12px 14px;max-width:340px;box-shadow:0 8px 24px rgba(0,0,0,.25);display:flex;gap:12px;align-items:flex-start}
        .b{font-weight:600;color:#a1a1aa;font-size:12px;margin-bottom:2px}
        .a{display:flex;gap:10px;margin-top:8px}
        button,a{all:unset;cursor:pointer;color:#93c5fd;font-weight:600;font-size:13px}
        button:hover,a:hover{text-decoration:underline}
        .x{color:#a1a1aa;font-size:16px;line-height:1}
      </style>
      <div class="t"><div style="flex:1"><div class="b">Job Tracker</div><div class="m"></div><div class="a"></div></div><button class="x" aria-label="Close">\u00d7</button></div>`;
    root.querySelector(".m").innerHTML = html;
    const bar = root.querySelector(".a");
    for (const action of actions) {
      const el = document.createElement(action.href ? "a" : "button");
      el.textContent = action.label;
      if (action.href) Object.assign(el, { href: action.href, target: "_blank", rel: "noopener" });
      else el.addEventListener("click", action.onClick);
      bar.append(el);
    }
    root.querySelector(".x").addEventListener("click", () => toastHost.remove());
    document.documentElement.append(toastHost);
    if (timeout) setTimeout(() => toastHost?.isConnected && toastHost.remove(), timeout);
  }

  const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  async function onSubmitted() {
    const job = window.__jobTrackerExtract();
    toast("Saving this application\u2026", { timeout: 0 });
    const res = await send({ type: "applicationSubmitted", job });
    if (!res?.ok) {
      toast(escape(res?.error ?? "Couldn't save this application."));
      return;
    }
    const label = (a) => `<b>${escape(a.role)}</b> at <b>${escape(a.company)}</b>`;
    switch (res.result) {
      case "created": {
        const app = res.application;
        toast(`Saved ${label(app)}`, {
          actions: [
            { label: "View", href: `${APP_URL}/applications/${app.id}` },
            {
              label: "Undo",
              onClick: async () => {
                const undo = await send({ type: "deleteApplication", id: app.id });
                toast(undo?.ok ? "Removed from Job Tracker." : escape(undo?.error ?? "Couldn't undo."));
              },
            },
          ],
        });
        break;
      }
      case "duplicate":
        toast(`${label(res.application)} is already in your tracker.`, {
          actions: [{ label: "View", href: `${APP_URL}/applications/${res.application.id}` }],
        });
        break;
      case "not_logged_in":
        toast("Looks like you just applied! Click the Job Tracker extension icon and log in to save applications automatically.", { timeout: 15000 });
        break;
      case "incomplete":
        toast("Looks like you just applied, but I couldn't read the job details. Click the Job Tracker extension icon to save it.", { timeout: 15000 });
        break;
      // "disabled": auto-tracking is off, stay quiet.
    }
  }

  // ---- Detection ----
  const handled = new Set();
  let lastSeen = "";

  function check() {
    // Remember the job on screen whenever it changes (SPA sites load details late).
    const job = window.__jobTrackerExtract();
    const seenKey = `${job.jobUrl}|${job.company}|${job.role}`;
    if (job.confident && seenKey !== lastSeen) {
      lastSeen = seenKey;
      send({ type: "jobSeen", job });
    }

    const scope = rule.scope ? [...document.querySelectorAll(rule.scope)] : [document.body];
    const visibleText = scope.map((el) => el?.innerText ?? "").join("\n");
    if (!rule.success.test(visibleText)) return;

    // Fire once per job (LinkedIn/Indeed keep the same page across many jobs).
    const key = job.jobUrl || location.href;
    if (handled.has(key)) return;
    handled.add(key);
    onSubmitted();
  }

  let pending = false;
  const schedule = () => {
    if (pending) return;
    pending = true;
    setTimeout(() => {
      pending = false;
      check();
    }, 1000);
  };

  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  check();
})();
