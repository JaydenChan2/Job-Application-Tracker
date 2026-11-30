// Keyword-based resume <-> job description matching.
//
// We look for known skills/tools (with aliases) in the job description, then
// check which of them also appear in the resume. Skills mentioned more often in
// the posting count for more. This is deliberately simple and explainable: the
// UI shows exactly which keywords matched and which are missing.

type SkillDef = [name: string, ...aliases: string[]];

// Lowercase, whole-word matches. Ambiguous everyday words are avoided or only
// matched in an unambiguous form (e.g. "Spring Boot", not "spring").
const SKILLS: SkillDef[] = [
  // Languages
  ["JavaScript", "javascript", "js", "ecmascript"],
  ["TypeScript", "typescript", "ts"],
  ["Python", "python"],
  ["Java", "java"],
  ["C++", "c++", "cpp"],
  ["C#", "c#", "csharp"],
  ["Go", "golang"],
  ["Rust", "rust"],
  ["Ruby", "ruby"],
  ["PHP", "php"],
  ["Kotlin", "kotlin"],
  ["Swift", "swift"],
  ["Scala", "scala"],
  ["R", "r programming", "rstudio", "tidyverse"],
  ["MATLAB", "matlab"],
  ["SQL", "sql"],
  ["Bash", "bash", "shell scripting"],
  ["HTML", "html", "html5"],
  ["CSS", "css", "css3", "sass", "scss"],
  ["Solidity", "solidity"],
  ["Dart", "dart"],
  ["Haskell", "haskell"],
  ["Elixir", "elixir"],
  ["VBA", "vba"],
  ["Verilog", "verilog", "vhdl"],
  ["Assembly", "assembly language", "x86 assembly", "arm assembly"],
  // Frontend / mobile
  ["React", "react", "react.js", "reactjs"],
  ["React Native", "react native"],
  ["Next.js", "next.js", "nextjs"],
  ["Vue", "vue", "vue.js", "vuejs"],
  ["Angular", "angular", "angularjs"],
  ["Svelte", "svelte", "sveltekit"],
  ["Redux", "redux"],
  ["Tailwind CSS", "tailwind", "tailwindcss"],
  ["jQuery", "jquery"],
  ["Flutter", "flutter"],
  ["iOS", "ios"],
  ["Android", "android"],
  ["SwiftUI", "swiftui"],
  ["Figma", "figma"],
  // Backend / frameworks
  ["Node.js", "node", "node.js", "nodejs"],
  ["Express", "express.js", "expressjs"],
  ["Django", "django"],
  ["Flask", "flask"],
  ["FastAPI", "fastapi"],
  ["Spring Boot", "spring boot", "spring framework"],
  ["Ruby on Rails", "rails", "ruby on rails"],
  ["ASP.NET", "asp.net", ".net", "dotnet", ".net core"],
  ["Laravel", "laravel"],
  ["GraphQL", "graphql"],
  ["REST APIs", "restful", "rest api", "rest apis"],
  ["gRPC", "grpc"],
  ["Microservices", "microservices", "microservice"],
  ["WebSockets", "websocket", "websockets"],
  // Data / ML
  ["Machine Learning", "machine learning", "ml"],
  ["Deep Learning", "deep learning"],
  ["NLP", "nlp", "natural language processing"],
  ["Computer Vision", "computer vision"],
  ["LLMs", "llm", "llms", "large language models", "generative ai", "genai"],
  ["PyTorch", "pytorch"],
  ["TensorFlow", "tensorflow"],
  ["Keras", "keras"],
  ["scikit-learn", "scikit-learn", "sklearn"],
  ["pandas", "pandas"],
  ["NumPy", "numpy"],
  ["Spark", "spark", "pyspark", "apache spark"],
  ["Hadoop", "hadoop"],
  ["Airflow", "airflow"],
  ["dbt", "dbt"],
  ["Kafka", "kafka"],
  ["ETL", "etl", "elt", "data pipelines", "data pipeline"],
  ["Data Analysis", "data analysis", "data analytics"],
  ["Data Visualization", "data visualization", "data visualisation"],
  ["Statistics", "statistics", "statistical analysis", "statistical modeling"],
  ["A/B Testing", "a/b testing", "ab testing", "experimentation"],
  ["Tableau", "tableau"],
  ["Power BI", "power bi", "powerbi"],
  ["Looker", "looker"],
  ["Jupyter", "jupyter"],
  // Databases
  ["PostgreSQL", "postgresql", "postgres"],
  ["MySQL", "mysql"],
  ["MongoDB", "mongodb", "mongo"],
  ["Redis", "redis"],
  ["SQLite", "sqlite"],
  ["DynamoDB", "dynamodb"],
  ["Elasticsearch", "elasticsearch", "opensearch"],
  ["Snowflake", "snowflake"],
  ["BigQuery", "bigquery"],
  ["Oracle DB", "oracle database", "pl/sql"],
  ["Firebase", "firebase", "firestore"],
  ["Supabase", "supabase"],
  ["Prisma", "prisma"],
  // Cloud / DevOps
  ["AWS", "aws", "amazon web services", "ec2", "s3", "lambda"],
  ["Azure", "azure"],
  ["GCP", "gcp", "google cloud"],
  ["Docker", "docker", "containers", "containerization"],
  ["Kubernetes", "kubernetes", "k8s"],
  ["Terraform", "terraform"],
  ["CI/CD", "ci/cd", "continuous integration", "continuous delivery", "continuous deployment"],
  ["GitHub Actions", "github actions"],
  ["Jenkins", "jenkins"],
  ["Linux", "linux", "unix"],
  ["Git", "git", "github", "gitlab", "version control"],
  ["Nginx", "nginx"],
  ["Monitoring", "observability", "prometheus", "grafana", "datadog"],
  ["Serverless", "serverless"],
  // Practices
  ["Testing", "unit testing", "unit tests", "integration testing", "test automation", "automated testing"],
  ["Jest", "jest"],
  ["pytest", "pytest"],
  ["Selenium", "selenium"],
  ["Cypress", "cypress"],
  ["Playwright", "playwright"],
  ["QA", "quality assurance", "qa"],
  ["Agile", "agile", "scrum", "kanban", "sprint planning"],
  ["Jira", "jira"],
  ["System Design", "system design", "distributed systems", "scalability"],
  ["Data Structures & Algorithms", "data structures", "algorithms"],
  ["Object-Oriented Programming", "object-oriented", "object oriented", "oop"],
  ["Security", "cybersecurity", "security engineering", "application security", "penetration testing", "owasp"],
  ["Networking", "tcp/ip", "networking", "network protocols"],
  ["Embedded Systems", "embedded systems", "embedded software", "firmware", "microcontrollers", "rtos"],
  ["Accessibility", "accessibility", "wcag", "a11y"],
  ["UX/UI Design", "ux", "ui/ux", "ux/ui", "user experience", "user interface design", "wireframes", "prototyping"],
  ["APIs", "api", "apis"],
  // Business / analyst / general
  ["Excel", "microsoft excel", "ms excel", "excel spreadsheets"],
  ["PowerPoint", "powerpoint"],
  ["Google Sheets", "google sheets"],
  ["Financial Modeling", "financial modeling", "financial modelling", "valuation", "dcf"],
  ["Accounting", "accounting", "gaap", "ifrs", "bookkeeping"],
  ["SAP", "sap"],
  ["Salesforce", "salesforce", "crm"],
  ["Project Management", "project management", "pmp"],
  ["Product Management", "product management", "product roadmap", "roadmapping"],
  ["Stakeholder Management", "stakeholder management", "stakeholders"],
  ["Technical Writing", "technical writing", "documentation"],
  ["Digital Marketing", "digital marketing", "seo", "sem", "google analytics", "social media marketing"],
  ["Customer Service", "customer service", "customer support", "client-facing"],
  ["Research", "user research", "market research", "literature review"],
  ["CAD", "cad", "autocad", "solidworks", "fusion 360", "catia"],
  ["Lean / Six Sigma", "six sigma", "lean manufacturing", "kaizen"],
  ["French", "french", "bilingual"],
  ["Mandarin", "mandarin"],
  ["Spanish", "spanish"],
];

// Case-sensitive patterns for words that are common English when lowercase.
const CASE_SENSITIVE: { name: string; pattern: RegExp }[] = [
  { name: "Excel", pattern: /\bExcel\b(?! (?:in|at)\b)/ },
  { name: "Go", pattern: /\bGo\b(?=[\s,/)]*(?:lang|programming|language|developer|services|microservices|,|\/|\)))/ },
  { name: "R", pattern: /(?:^|[\s(,/])R(?=[\s,/)]|$)(?![\s]*(?:&|and)\s*D\b)/ },
  // "C" only in a list of languages ("C, C++", "C/C++"), never "C++" itself or "Series C".
  { name: "C", pattern: /(?:^|[\s(,/])(?<!Series\s)C(?=\s*(?:,|\/|\)|\band\b|\bor\b))/ },
];

// Having the key skill implies the listed ones (PostgreSQL experience is SQL experience).
const IMPLIES: Record<string, string[]> = {
  PostgreSQL: ["SQL"],
  MySQL: ["SQL"],
  SQLite: ["SQL"],
  "Oracle DB": ["SQL"],
  Snowflake: ["SQL"],
  BigQuery: ["SQL"],
  TypeScript: ["JavaScript"],
  "Next.js": ["React", "JavaScript"],
  "React Native": ["React", "JavaScript"],
  React: ["JavaScript"],
  Vue: ["JavaScript"],
  Angular: ["JavaScript"],
  Svelte: ["JavaScript"],
  "Node.js": ["JavaScript"],
  Express: ["Node.js", "JavaScript"],
  Django: ["Python"],
  Flask: ["Python"],
  FastAPI: ["Python"],
  pandas: ["Python"],
  NumPy: ["Python"],
  PyTorch: ["Python", "Machine Learning"],
  TensorFlow: ["Python", "Machine Learning"],
  "scikit-learn": ["Python", "Machine Learning"],
  "Spring Boot": ["Java"],
  "Ruby on Rails": ["Ruby"],
  "ASP.NET": ["C#"],
  SwiftUI: ["Swift", "iOS"],
  Kubernetes: ["Docker"],
  "GitHub Actions": ["CI/CD", "Git"],
  Jenkins: ["CI/CD"],
  Jest: ["Testing"],
  pytest: ["Testing", "Python"],
  Cypress: ["Testing"],
  Playwright: ["Testing"],
  Selenium: ["Testing"],
  "REST APIs": ["APIs"],
  GraphQL: ["APIs"],
};

function withImplied(skills: Map<string, number>) {
  const out = new Set(skills.keys());
  for (const skill of skills.keys()) for (const implied of IMPLIES[skill] ?? []) out.add(implied);
  return out;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Whole-word matcher that treats + # . / as part of a token (so "c++" and
// ".net" work, "react" doesn't match inside "reactive", and "js" doesn't match
// the end of "node.js").
function aliasPattern(alias: string) {
  return new RegExp(`(?<![a-z0-9+#]|[a-z0-9]\\.)${escapeRegex(alias)}(?![a-z0-9+#]|\\.[a-z0-9])`, "g");
}

const COMPILED = SKILLS.map(([name, ...aliases]) => ({
  name,
  patterns: aliases.map(aliasPattern),
}));

function countMentions(text: string, lower: string) {
  const counts = new Map<string, number>();
  for (const { name, patterns } of COMPILED) {
    let n = 0;
    for (const p of patterns) n += lower.match(p)?.length ?? 0;
    if (n) counts.set(name, (counts.get(name) ?? 0) + n);
  }
  for (const { name, pattern } of CASE_SENSITIVE) {
    const n = text.match(new RegExp(pattern.source, "g"))?.length ?? 0;
    if (n) counts.set(name, (counts.get(name) ?? 0) + n);
  }
  return counts;
}

/** Normalize text for matching: lowercase, unify dashes/quotes/whitespace. */
function normalize(text: string) {
  return text
    .replace(/<[^>]+>/g, " ") // stray HTML from scraped postings
    .replace(/[‐-―]/g, "-")
    .replace(/\s+/g, " ");
}

export interface MatchResult {
  score: number | null;
  matched: string[];
  missing: string[];
}

/** Match plus the per-skill weights behind the score (used by the interview predictor). */
export interface MatchAnalysis extends MatchResult {
  /** Skill -> weight in the score, most-mentioned first. */
  weights: Map<string, number>;
  totalWeight: number;
}

/** Minimum distinct skills a posting needs before we trust a score. */
export const MIN_KEYWORDS = 3;

// Skills mentioned more often in the posting matter more (diminishing returns).
const weight = (mentions: number) => 1 + Math.log2(mentions);

/** Skills a posting asks for, with how often each is mentioned. */
export function postingSkills(jobDescription: string): Map<string, number> {
  const jd = normalize(jobDescription);
  return countMentions(jd, jd.toLowerCase());
}

/** Skills a resume shows, including ones implied by others (PostgreSQL => SQL). */
export function resumeSkills(resumeText: string): Set<string> {
  const resume = normalize(resumeText);
  return withImplied(countMentions(resume, resume.toLowerCase()));
}

export function analyzeMatch(resumeText: string, jobDescription: string): MatchAnalysis {
  return scoreSkills(postingSkills(jobDescription), resumeSkills(resumeText));
}

/** Score precomputed skill sets (lets callers reuse them across many comparisons). */
export function scoreSkills(wanted: Map<string, number>, have: Set<string>): MatchAnalysis {
  const ranked = [...wanted.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const weights = new Map(ranked.map(([name, n]) => [name, weight(n)]));
  const matched = ranked.filter(([name]) => have.has(name)).map(([name]) => name);
  const missing = ranked.filter(([name]) => !have.has(name)).map(([name]) => name);
  const totalWeight = [...weights.values()].reduce((a, b) => a + b, 0);

  if (ranked.length < MIN_KEYWORDS) return { score: null, matched, missing, weights, totalWeight };

  const got = matched.reduce((sum, name) => sum + weights.get(name)!, 0);
  return { score: Math.round((got / totalWeight) * 100), matched, missing, weights, totalWeight };
}

export function matchResume(resumeText: string, jobDescription: string): MatchResult {
  const { score, matched, missing } = analyzeMatch(resumeText, jobDescription);
  return { score, matched, missing };
}
