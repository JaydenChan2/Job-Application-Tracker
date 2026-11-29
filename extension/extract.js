// Reads job details (company, role, location, salary, link) from the current page.
// Defines window.__jobTrackerExtract(). Used by content.js on supported sites and
// injected by the popup on any page the user is viewing.
(() => {
  if (window.__jobTrackerExtract) return;

  const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
  const text = (selectors) => {
    for (const selector of selectors) {
      const value = clean(document.querySelector(selector)?.textContent);
      if (value) return value;
    }
    return "";
  };
  const meta = (name) =>
    clean(document.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.content);
  const titleCase = (slug) =>
    clean(decodeURIComponent(slug || "").replace(/[-_]+/g, " ")).replace(/\b\w/g, (c) => c.toUpperCase());

  function formatSalary(baseSalary) {
    if (!baseSalary || typeof baseSalary !== "object") return "";
    const v = baseSalary.value ?? {};
    const fmt = (n) => (typeof n === "number" ? n.toLocaleString() : clean(String(n ?? "")));
    const amount =
      v.minValue != null && v.maxValue != null && v.minValue !== v.maxValue
        ? `${fmt(v.minValue)}\u2013${fmt(v.maxValue)}`
        : fmt(v.value ?? v.minValue ?? v.maxValue);
    if (!amount) return "";
    const unit = clean(v.unitText).toLowerCase();
    return clean(`${baseSalary.currency ?? ""} ${amount}${unit ? ` / ${unit}` : ""}`);
  }

  // schema.org JobPosting data, which most ATS and job boards include for SEO.
  function fromJsonLd() {
    for (const el of document.querySelectorAll('script[type="application/ld+json"]')) {
      let data;
      try {
        data = JSON.parse(el.textContent);
      } catch {
        continue;
      }
      const items = [data, ...(Array.isArray(data) ? data : []), ...(data?.["@graph"] ?? [])].flat();
      const job = items.find((i) => i && [].concat(i["@type"]).includes("JobPosting"));
      if (!job) continue;

      const org = job.hiringOrganization;
      const address = [].concat(job.jobLocation ?? [])[0]?.address ?? {};
      const location =
        clean([address.addressLocality, address.addressRegion].filter(Boolean).join(", ")) ||
        (job.jobLocationType === "TELECOMMUTE" ? "Remote" : "");
      return {
        role: clean(job.title),
        company: clean(typeof org === "string" ? org : org?.name),
        location,
        salary: formatSalary(job.baseSalary),
      };
    }
    return {};
  }

  // Re-read on every extraction: on single-page sites (LinkedIn, Indeed) the
  // URL changes as you click between jobs without reloading this script.
  let host, path, params;

  // Site-specific readers. `spa` sites swap jobs without reloading, so their
  // JSON-LD can be stale and the visible page is trusted first.
  const SITES = [
    {
      test: () => host.endsWith("linkedin.com"),
      spa: true,
      read: () => {
        const id = params.get("currentJobId") || location.pathname.match(/\/jobs\/view\/(\d+)/)?.[1];
        return {
          role: text([
            ".job-details-jobs-unified-top-card__job-title",
            ".jobs-unified-top-card__job-title",
            ".top-card-layout__title",
            ".jobs-details h1",
          ]),
          company: text([
            ".job-details-jobs-unified-top-card__company-name",
            ".jobs-unified-top-card__company-name",
            ".topcard__org-name-link",
          ]),
          jobUrl: id ? `https://www.linkedin.com/jobs/view/${id}/` : "",
        };
      },
    },
    {
      test: () => host.endsWith("indeed.com"),
      spa: true,
      read: () => {
        const jk = params.get("jk") || params.get("vjk");
        return {
          role: text([
            '[data-testid="jobsearch-JobInfoHeader-title"]',
            "h1.jobsearch-JobInfoHeader-title",
            '[data-testid="jobTitle"]',
          ]).replace(/\s*-\s*job post$/i, ""),
          company: text(['[data-testid="inlineHeader-companyName"]', '[data-company-name="true"]']),
          location: text(['[data-testid="inlineHeader-companyLocation"]', '[data-testid="job-location"]']),
          jobUrl: jk ? `https://www.indeed.com/viewjob?jk=${jk}` : "",
        };
      },
    },
    {
      test: () => host.endsWith("greenhouse.io"),
      read: () => ({
        role: text(["h1.section-header", ".app-title", ".job__title h1", "h1"]),
        location: text([".job__location", ".location"]),
        company:
          text([".company-name"]).replace(/^at\s+/i, "") ||
          titleCase(params.get("for") || (path[0] !== "embed" ? path[0] : "")),
      }),
    },
    {
      test: () => host === "jobs.lever.co",
      read: () => ({
        role: text([".posting-headline h2"]),
        company: clean(document.title.split(" - ")[0]) || titleCase(path[0]),
        location: text([".posting-categories .location", ".posting-category.location"]),
      }),
    },
    {
      test: () => host === "jobs.ashbyhq.com",
      read: () => ({ role: text(["h1"]), company: titleCase(path[0]) }),
    },
    {
      test: () => host.endsWith("myworkdayjobs.com"),
      spa: true,
      read: () => ({
        role: text(['[data-automation-id="jobPostingHeader"]', "h2"]),
        location: text(['[data-automation-id="locations"] dd']),
        company: titleCase(host.split(".")[0]),
      }),
    },
    {
      test: () => host === "apply.workable.com",
      read: () => ({ role: text(['[data-ui="job-title"]', "h1"]), company: titleCase(path[0]) }),
    },
    {
      test: () => host === "jobs.smartrecruiters.com",
      read: () => ({ role: text([".job-title", "h1"]), company: titleCase(path[0]) }),
    },
  ];

  // Drop tracking params and "apply"/"thanks" suffixes so the saved link points at the posting.
  function canonicalUrl() {
    const canonical = document.querySelector('link[rel="canonical"]')?.href;
    const url = new URL(canonical && canonical.startsWith("http") ? canonical : location.href);
    const keep = new URLSearchParams();
    for (const key of ["gh_jid", "jk", "jobId", "id"]) {
      if (url.searchParams.get(key)) keep.set(key, url.searchParams.get(key));
    }
    url.search = keep.toString();
    url.hash = "";
    // Some sites declare an http:// canonical link while being served over https.
    if (url.hostname === location.hostname) url.protocol = location.protocol;
    url.pathname = url.pathname.replace(/\/(apply|application|thanks|confirmation)\/?$/i, "");
    return url.toString();
  }

  function merge(...sources) {
    const out = {};
    for (const source of sources) {
      for (const [key, value] of Object.entries(source)) {
        if (!out[key] && value) out[key] = value;
      }
    }
    return out;
  }

  // Confirmation pages often use "Thank you for applying" etc. as their heading.
  const NOT_A_ROLE = /thank|application (was |has been )?(submitted|received|sent|complete)|you('ve| have) applied/i;
  const withoutBogusRole = (data) => (NOT_A_ROLE.test(data.role || "") ? { ...data, role: "" } : data);

  window.__jobTrackerExtract = () => {
    host = location.hostname;
    path = location.pathname.split("/").filter(Boolean);
    params = new URLSearchParams(location.search);
    const site = SITES.find((s) => s.test());
    const siteData = withoutBogusRole(site ? site.read() : {});
    const ld = fromJsonLd();
    const generic = withoutBogusRole({
      role: meta("og:title") || clean(document.querySelector("h1")?.textContent) || clean(document.title),
      company: meta("og:site_name"),
    });
    const job = site?.spa ? merge(siteData, ld, generic) : merge(ld, siteData, generic);
    return {
      // True when the role came from real job data rather than a page-title guess.
      confident: Boolean(ld.role || siteData.role),
      company: (job.company || "").slice(0, 200),
      role: (job.role || "").slice(0, 200),
      location: (job.location || "").slice(0, 200),
      salary: (job.salary || "").slice(0, 100),
      jobUrl: job.jobUrl || canonicalUrl(),
      host,
    };
  };
})();
