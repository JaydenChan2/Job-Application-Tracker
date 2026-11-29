# Job Tracker browser extension

Saves the jobs you apply to into your Job Tracker account automatically.

## Install (Chrome, Edge, Brave, Arc)

1. Go to `chrome://extensions` and turn on **Developer mode** (top right).
2. Click **Load unpacked** and select this `extension/` folder.
3. Pin the extension, click its icon, and log in with your Job Tracker account.

After changing any file here, click the reload icon on the extension's card in
`chrome://extensions` and refresh any open job pages.

## How it works

**Automatic saving.** On supported sites, the extension remembers the job
you're viewing (company, role, location, salary, link). When the site shows its
"application submitted" message, it saves that job to your account and shows a
small confirmation with **View** and **Undo**. Jobs already in your tracker
(same link, or same company + role) aren't saved twice.

Supported: LinkedIn (Easy Apply), Indeed, Greenhouse, Lever, Ashby, Workday,
Workable, SmartRecruiters.

**Manual saving.** On any other page (company career sites, WaterlooWorks, etc.),
click the extension icon. It pre-fills what it can read from the page; check the
fields and click **Save application**.

You can turn automatic saving off in the popup.

## Files

| File | Purpose |
|------|---------|
| `manifest.json` | Permissions, supported sites |
| `config.js` | Backend and dashboard URLs |
| `background.js` | Login, duplicate check, and all API calls |
| `extract.js` | Reads job details from a page (structured data first, then site-specific selectors) |
| `content.js` | Detects "application submitted" and shows the confirmation |
| `popup.*` | Login and manual save UI |

## Notes

- Job sites change their pages often. If a site stops being detected, the
  selectors in `extract.js` or the success phrases in `content.js` need updating.
- Your login lasts 7 days, after which the extension asks you to log in again.
- For local development, point `config.js` (and `APP_URL` in `content.js`) at
  `http://localhost:4000` / `http://localhost:3000`.
