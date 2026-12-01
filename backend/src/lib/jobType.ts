// Classifies a posting as an internship, full-time, part-time or contract job.
//
// Job boards label this inconsistently: Lever and Ashby have a type field,
// Greenhouse only sometimes has a custom field ("Employment Type", "Time Type",
// "Worker Sub Type", ...), and many postings say it only in the title or text.
// Signals are checked from most to least reliable, and anything without a
// signal is treated as full-time, which most postings are.

export const JOB_TYPES = ["internship", "full_time", "part_time", "contract"] as const;
export type JobType = (typeof JOB_TYPES)[number];

const INTERN = /\b(intern|interns|internship|co-?op|coop|placement student|working student|summer (?:analyst|associate|student)|apprentice(?:ship)?)\b/i;
const PART_TIME = /\bpart[- ]?time\b/i;
const CONTRACT = /\b(contract|contractor|temporary|temp|fixed[- ]term|freelance|seasonal)\b/i;
const FULL_TIME = /\b(full[- ]?time|permanent|regular|new grad|graduate|experienced|industry)\b/i;

// In titles "contract" is often the subject ("Contract Manager"), so only
// count it when it reads as the job type: "(Contract)", "- Contract", "Contractor".
const TITLE_CONTRACT =
  /\b(contractor|temporary|temp|fixed[- ]term|freelance)\b|\(\s*contract\b|\bcontract\s*\)|[-–|,]\s*contract\b|\bcontract\s*[-–|,]/i;

const DESCRIPTION: [JobType, RegExp][] = [
  [
    "internship",
    /\b(?:\d{1,2}|four|eight|ten|twelve|sixteen)[- ](?:week|month)s?\s+(?:paid\s+)?(?:internship|co-?op)\b|\b(?:internship|co-?op)\s+(?:term|position|role)\b/i,
  ],
  ["part_time", /\b(?:this is a|is a|will be a)\s+part[- ]time\b|\bpart[- ]time\s+(?:role|position|opportunity|schedule)\b/i],
  [
    "contract",
    /\b(?:\d{1,2}|three|six|nine|twelve)[- ]months?\s+(?:contract|fixed[- ]term)\b|\bthis is a\s+(?:temporary|contract|fixed[- ]term)\b|\b(?:contract|temporary|fixed[- ]term)\s+(?:role|position)\b/i,
  ],
];

/** Type from a board's own label ("FullTime", "Intern", "Part Time", "Full-Time: New Grad"). */
export function typeFromLabel(label: string): JobType | null {
  const text = label.replace(/([a-z])([A-Z])/g, "$1 $2"); // "FullTime" -> "Full Time"
  if (INTERN.test(text)) return "internship";
  if (PART_TIME.test(text)) return "part_time";
  if (CONTRACT.test(text)) return "contract";
  if (FULL_TIME.test(text)) return "full_time";
  return null;
}

export function classifyJobType(input: { title: string; labels?: (string | null | undefined)[]; description?: string }): JobType {
  const { title, labels = [], description = "" } = input;
  // Some boards label internships "Full-time", so an intern title wins.
  if (INTERN.test(title)) return "internship";
  for (const label of labels) {
    const type = label ? typeFromLabel(label) : null;
    if (type) return type;
  }
  if (PART_TIME.test(title)) return "part_time";
  if (TITLE_CONTRACT.test(title)) return "contract";
  for (const [type, pattern] of DESCRIPTION) if (pattern.test(description)) return type;
  return "full_time";
}

/** Greenhouse custom fields that describe the employment type (others, like "Workplace Type", don't). */
export function greenhouseTypeLabels(metadata: { name?: string | null; value?: unknown }[] | null | undefined) {
  return (metadata ?? [])
    .filter((m) => /employment|time type|worker|req(?:uisition)? type|job type|commitment|position type/i.test(m.name ?? ""))
    .filter((m) => !/workplace|event|quota/i.test(m.name ?? ""))
    .flatMap((m) => (Array.isArray(m.value) ? m.value : [m.value]))
    .filter((v): v is string => typeof v === "string");
}
