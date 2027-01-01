<div align="center">

# 📋 Job Application Tracker

**A full-stack web application to organize and manage your job search — all in one place.**

[![Next.js](https://img.shields.io/badge/Next.js-16.2-black?logo=next.js&logoColor=white)](https://nextjs.org/)
[![Express](https://img.shields.io/badge/Express-4.21-black?logo=express&logoColor=white)](https://expressjs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-blue?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Prisma](https://img.shields.io/badge/Prisma-5.20-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)

</div>

---

## ✨ Features

- 🔐 **User Authentication** — Secure JWT-based registration and login
- 📊 **Pipeline stats** — Response rate, interview rate, and offers (counts applications that reached a stage even if later rejected)
- ⏰ **Needs attention** — Surfaces follow-ups that are due, deadlines in the next week, and applications with no update in 14+ days
- 📌 **Application tracking** — Company, role, status, location, salary, job URL, date applied, deadline, and follow-up date, all editable
- 🎯 **Interview-chance predictor** — Estimates your odds of landing an interview for each application from resume ↔ job-description match, missing key skills, required vs. actual years of experience, role seniority, referrals/recruiter contacts, and how long you've waited. Shows the factors driving it, a likely range, and what would raise it. Starts from typical hiring-funnel rates and recalibrates to your own outcomes (Bayesian logistic regression) as applications get responses — see [`backend/src/lib/predict.ts`](backend/src/lib/predict.ts)
- ✨ **Job matches** — Finds jobs posted in the last week (adjustable 1–14 days) whose keywords mostly appear on your resume (60% by default, adjustable). Postings come from the public Greenhouse, Lever and Ashby boards of ~80 companies (add any other company by pasting its careers link), not scraped job sites. Also hides roles well above your experience level and ones you already track or dismissed, filters by location/remote, and adds a match to your applications in one click with the full description saved. A scheduled Java worker collects the postings — see [`worker/`](worker/)
- 📄 **Saved job descriptions** — Keep the posting text after it's taken down, for interview prep
- 🔎 **Search, filter & sort** — By company/role/location, status, recency, date applied, or deadline
- 📤 **CSV export** — Download the applications currently shown
- 🔄 **Timeline** — Automatically records every status change
- 👤 **Contacts** — Recruiters, referrals, and interviewers with email and LinkedIn links
- 📝 **Notes** — Multi-line interview and prep notes per application
- 🧩 **Browser extension** — Automatically saves jobs you apply to on LinkedIn, Indeed, Greenhouse, Lever, Ashby, Workday, and more (see [`extension/`](extension/README.md))

---

## 🏗️ Architecture

```
Job-Application-Tracker/
├── frontend/          # Next.js 16 + React 19 + Tailwind CSS + TypeScript
├── backend/           # Express + Prisma ORM + PostgreSQL + TypeScript
├── worker/            # Spring Boot job that scans company job boards into PostgreSQL
├── extension/         # Chrome extension that saves applications automatically
└── docker-compose.yml # PostgreSQL database (containerized)
```

### Tech Stack

| Layer      | Technology                                    |
|------------|-----------------------------------------------|
| Frontend   | Next.js 16, React 19, Tailwind CSS 4, Axios, Lucide icons |
| Backend    | Node.js, Express 4, TypeScript, tsx           |
| Worker     | Java 25, Spring Boot 4, JPA/Hibernate, JUnit 5, Testcontainers |
| Database   | PostgreSQL 16 (Docker), Prisma ORM 5          |
| Auth       | JSON Web Tokens (JWT), bcrypt                 |

### Job-board worker

```
GitHub Actions (every 2 h) ─> worker ─> Greenhouse / Lever / Ashby APIs
                                │
                                v
                            PostgreSQL ─> API ─> matches for your resume
```

- **Why it's separate:** the API used to scan the boards itself and keep the results in memory, so every restart lost them and the next visitor waited for a full scan. Now they're in PostgreSQL, and the API only reads.
- **Who owns what:** the worker fetches, normalizes and stores postings. Skill extraction and matching stay in the API, because resumes go through the same code. Prisma owns the schema; Hibernate only validates against it, and the worker's tests run on the real Prisma migrations.
- **Being a polite client:** each provider has its own concurrency limit and minimum gap between requests. A 429 pauses every request to that provider, and `Retry-After` is respected. Greenhouse descriptions are downloaded only for new or edited postings.
- **When something breaks:** each board is saved in its own transaction. A board that fails keeps its last good postings.

---

## 🗄️ Data Model

```
User
 └── Application  (company, role, status, jobUrl, location, salary, jobDescription,
                   appliedAt, deadline, followUpAt)
      ├── Contact       (name, email, linkedinUrl, relationship)
      ├── Note          (content, createdAt)
      └── StatusHistory (oldStatus, newStatus, changedAt)

JobPosting  (company, title, location, url, postedAt, description, …)   written by the worker
BoardScan   (boardKey, fetchedAt, failedAt, error, postingCount)        written by the worker
```

**Application statuses:** `applied` · `oa` · `phone_screen` · `interview` · `offer` · `rejected` · `withdrawn`

---

## 🚀 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) v18+
- [Docker](https://www.docker.com/) & Docker Compose

---

### 1. Clone the Repository

```bash
git clone https://github.com/your-username/Job-Application-Tracker.git
cd Job-Application-Tracker
```

---

### 2. Start the Database

```bash
docker compose up -d
```

This spins up a PostgreSQL 16 instance on port `5432` with:
- **User / Password / DB:** `jobtracker`

---

### 3. Configure the Backend

```bash
cd backend
cp .env.example .env
```

Edit `.env` and set your values:

```env
DATABASE_URL="postgresql://jobtracker:jobtracker@localhost:5432/jobtracker"
JWT_SECRET="change-me-to-a-long-random-string"
PORT=4000
FRONTEND_URL="http://localhost:3000"
```

> ⚠️ **Security:** Always replace `JWT_SECRET` with a strong, randomly generated value before deploying.

---

### 4. Set Up & Run the Backend

```bash
# Install dependencies
npm install

# Run database migrations and generate Prisma client
npm run prisma:migrate
npm run prisma:generate

# Start the development server
npm run dev
```

The API will be available at **http://localhost:4000**.

---

### 5. Configure the Frontend

```bash
cd ../frontend
```

Create a `.env.local` file:

```env
NEXT_PUBLIC_API_URL=http://localhost:4000
```

---

### 6. Run the Frontend

```bash
npm install
npm run dev
```

Open **http://localhost:3000** in your browser.

---

### 7. Load Job Postings

Job matches stay empty until the worker has run. With Java 25 installed, from the repository root:

```bash
cd worker
./mvnw -DskipTests package
DATABASE_URL="postgresql://jobtracker:jobtracker@localhost:5432/jobtracker" java -jar target/worker.jar
```

This scans once and exits. To keep scanning every 2 hours, add `--spring.profiles.active=schedule`, or use Docker instead of Java: `docker compose --profile worker up -d`.

In production, [`scan-jobs.yml`](.github/workflows/scan-jobs.yml) runs the worker every 2 hours. It needs a repository secret named `DATABASE_URL` with the same value the API uses.

---

## 📡 API Reference

| Method | Endpoint                              | Auth | Description                        |
|--------|---------------------------------------|------|------------------------------------|
| POST   | `/auth/register`                      | ❌   | Register a new user                |
| POST   | `/auth/login`                         | ❌   | Login and receive JWT              |
| GET    | `/applications`                       | ✅   | List all applications              |
| POST   | `/applications`                       | ✅   | Create a new application           |
| GET    | `/applications/:id`                   | ✅   | Get a single application           |
| PATCH  | `/applications/:id`                   | ✅   | Update an application              |
| DELETE | `/applications/:id`                   | ✅   | Delete an application              |
| GET    | `/applications/:id/prediction`        | ✅   | Interview-chance estimate with factors and suggestions |
| POST   | `/applications/:id/contacts`          | ✅   | Add a contact                      |
| DELETE | `/contacts/:id`                       | ✅   | Remove a contact                   |
| POST   | `/applications/:id/notes`             | ✅   | Add a note                         |
| DELETE | `/notes/:id`                          | ✅   | Remove a note                      |
| GET    | `/jobs/suggestions`                   | ✅   | Recent postings matching a resume (`resumeId`, `days` 1–14, `minScore`, `location`, `remote`, `level=fit\|any`) |
| POST   | `/jobs/track`                         | ✅   | Add a suggested posting to your applications (`key`, `resumeId`) |
| POST   | `/jobs/dismissed`                     | ✅   | Hide a suggested role (`roleKey`); `DELETE` with the same body restores it |
| GET    | `/jobs/boards`                        | ✅   | Built-in and your added company job boards with load status |
| POST   | `/jobs/boards`                        | ✅   | Add a Greenhouse/Lever/Ashby careers page (`url`) |
| DELETE | `/jobs/boards/:id`                    | ✅   | Remove a job board you added       |

Contacts, notes, and status history are returned as part of `GET /applications/:id`. `GET /applications` includes a compact `interviewChance` for each application.

All authenticated routes require an `Authorization: Bearer <token>` header.

---

## 🖥️ Pages & Components

| Route                    | Description                                    |
|--------------------------|------------------------------------------------|
| `/`                      | Redirects to dashboard or login based on auth  |
| `/login`                 | Login form                                     |
| `/register`              | Registration form                              |
| `/dashboard`             | Overview of all applications with stats        |
| `/applications/:id`      | Detailed view — contacts, notes, history       |

### Reusable Components

| Component               | Description                                    |
|-------------------------|------------------------------------------------|
| `AuthForm`              | Shared login / register form                   |
| `AddApplicationModal`   | Modal for creating a new application           |
| `ApplicationCard`       | Card view for a single application             |
| `AppShell`              | Icon sidebar, stat chips, search, page header  |
| `PipelinePanel`         | Funnel of applied → heard back → interviewed → offers |
| `ui`                    | Shared buttons, cards, tags, toggles, progress bars |
| `AttentionPanel`        | Follow-ups, deadlines, and stale applications  |
| `StatusBadge`           | Color-coded badge for application status       |

---

## 🛠️ Available Scripts

### Backend (`/backend`)

| Script                  | Description                                    |
|-------------------------|------------------------------------------------|
| `npm run dev`           | Start backend in watch mode with `tsx`         |
| `npm run build`         | Generate Prisma client and compile to `dist/`  |
| `npm run start`         | Run compiled production build                  |
| `npm run prisma:migrate`| Create/apply migrations in development         |
| `npm run prisma:deploy` | Apply existing migrations in production        |
| `npm run prisma:generate`| Regenerate Prisma client                      |
| `npm test`              | Run the test suite (Vitest)                    |
| `npm run test:coverage` | Run tests with a coverage report               |
| `npm run typecheck`     | Type-check source, tests and scripts           |
| `npm run eval:skills`   | Skill-extraction precision/recall on labeled postings |
| `npm run eval:predictor`| Interview-model accuracy on synthetic data     |
| `npm run bench`         | Matching pipeline benchmark (offline)          |
| `npm run bench:postings`| Time to load stored postings after a restart (run the worker first) |

### Testing

The backend has unit tests for matching, reading stored postings, resume parsing and the interview model, plus HTTP-level tests of every API route (database mocked with Vitest, requests via Supertest). No database or network is needed. CI runs type checks, tests with coverage, and the skill-extraction evaluation on every push and pull request (`.github/workflows/test.yml`).

The worker's tests (`cd worker && ./mvnw verify`) cover rate limiting, retries, each provider's format, and full scans against a real PostgreSQL. They start one in Docker; without Docker, set `TEST_DATABASE_URL=postgresql://user:password@localhost:5432/db` and they use a temporary schema there.

- `eval/skill-labels.json` holds 40 hand-labeled job-description snippets, including non-tech roles and false-positive traps ("excel at", "go-to-market", "Series C"). A test fails if precision or recall drops below 95%.
- `eval:predictor` checks the model-fitting code against synthetic data with known true weights. It shows the fitting works, not how accurate predictions are for real applicants.

### Frontend (`/frontend`)

| Script          | Description                           |
|-----------------|---------------------------------------|
| `npm run dev`   | Start Next.js development server      |
| `npm run build` | Build production bundle               |
| `npm run start` | Serve the production build            |
| `npm run lint`  | Run ESLint                            |

---

## ☁️ Deployment

Vercel only hosts the **frontend**. The Express backend and PostgreSQL database need to be hosted separately (e.g. [Render](https://render.com) or [Railway](https://railway.app) for the backend, [Neon](https://neon.tech) or [Supabase](https://supabase.com) for Postgres).

### Database
Create a hosted PostgreSQL database and copy its connection string.

### Backend (Render / Railway)
- **Root directory:** `backend`
- **Build command:** `npm install && npm run build && npm run prisma:deploy`
- **Start command:** `npm start`
- **Environment variables:**
  - `DATABASE_URL` — your hosted Postgres connection string
  - `JWT_SECRET` — a long random string (e.g. `openssl rand -hex 32`)
  - `FRONTEND_URL` — your Vercel URL, e.g. `https://your-app.vercel.app` (comma-separate multiple origins)

Check it's up by visiting `https://<your-backend>/health`. It should return `{"ok":true}`.

### Frontend (Vercel)
- **Root directory:** `frontend`
- **Environment variable:** `NEXT_PUBLIC_API_URL` = your backend URL, e.g. `https://your-backend.onrender.com`

> ⚠️ `NEXT_PUBLIC_*` variables are baked in **at build time**. After adding or changing `NEXT_PUBLIC_API_URL`, you must **redeploy** the frontend for it to take effect.

---

## 🐳 Docker

The `docker-compose.yml` manages the PostgreSQL database only. The frontend and backend run locally via Node.js.

```bash
# Start database
docker compose up -d

# Stop database
docker compose down

# Stop and remove volumes (clears all data)
docker compose down -v
```

---

## 📁 Project Structure

<details>
<summary>Click to expand</summary>

```
Job-Application-Tracker/
├── docker-compose.yml
├── backend/
│   ├── src/
│   │   ├── index.ts              # Express app entry point
│   │   ├── lib/                  # Shared utilities (Prisma client, etc.)
│   │   ├── middleware/           # Auth middleware (JWT verification)
│   │   └── routes/
│   │       ├── auth.ts           # Register & login
│   │       ├── applications.ts   # Applications CRUD
│   │       ├── contacts.ts       # Contacts per application
│   │       └── notes.ts          # Notes per application
│   ├── prisma/
│   │   └── schema.prisma         # Database schema
│   ├── .env.example
│   └── package.json
└── frontend/
    ├── app/
    │   ├── page.tsx              # Root redirect
    │   ├── layout.tsx            # Root layout
    │   ├── globals.css
    │   ├── login/                # Login page
    │   ├── register/             # Register page
    │   ├── dashboard/            # Dashboard page
    │   └── applications/[id]/    # Application detail page
    ├── components/
    │   ├── AuthForm.tsx
    │   ├── AddApplicationModal.tsx
    │   ├── ApplicationCard.tsx
    │   ├── AttentionPanel.tsx
    │   ├── AppShell.tsx
    │   ├── PipelinePanel.tsx
    │   └── StatusBadge.tsx
    └── package.json
```

</details>

---

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/your-feature`
3. Commit your changes: `git commit -m 'feat: add your feature'`
4. Push to the branch: `git push origin feature/your-feature`
5. Open a Pull Request

---

## 📄 License

This project is open source and available under the [MIT License](LICENSE).
