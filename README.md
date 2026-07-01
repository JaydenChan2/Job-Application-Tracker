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
- 📊 **Dashboard** — At-a-glance stats across all your applications
- 📌 **Application Tracking** — Log company, role, status, job URL, deadlines, and more
- 🔄 **Status History** — Automatically records every status change over time
- 👤 **Contacts** — Attach hiring managers or referrals to each application
- 📝 **Notes** — Keep interview notes and follow-up reminders per application

---

## 🏗️ Architecture

```
Job-Application-Tracker/
├── frontend/          # Next.js 16 + React 19 + Tailwind CSS + TypeScript
├── backend/           # Express + Prisma ORM + PostgreSQL + TypeScript
└── docker-compose.yml # PostgreSQL database (containerized)
```

### Tech Stack

| Layer      | Technology                                    |
|------------|-----------------------------------------------|
| Frontend   | Next.js 16, React 19, Tailwind CSS 4, Axios   |
| Backend    | Node.js, Express 4, TypeScript, tsx           |
| Database   | PostgreSQL 16 (Docker), Prisma ORM 5          |
| Auth       | JSON Web Tokens (JWT), bcrypt                 |

---

## 🗄️ Data Model

```
User
 └── Application  (company, role, status, jobUrl, deadline)
      ├── Contact       (name, email, linkedinUrl, relationship)
      ├── Note          (content, createdAt)
      └── StatusHistory (oldStatus, newStatus, changedAt)
```

**Application statuses:** `applied` · `phone_screen` · `interview` · `offer` · `rejected` · `withdrawn`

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

## 📡 API Reference

| Method | Endpoint                              | Auth | Description                        |
|--------|---------------------------------------|------|------------------------------------|
| POST   | `/auth/register`                      | ❌   | Register a new user                |
| POST   | `/auth/login`                         | ❌   | Login and receive JWT              |
| GET    | `/applications`                       | ✅   | List all applications              |
| POST   | `/applications`                       | ✅   | Create a new application           |
| GET    | `/applications/:id`                   | ✅   | Get a single application           |
| PUT    | `/applications/:id`                   | ✅   | Update an application              |
| DELETE | `/applications/:id`                   | ✅   | Delete an application              |
| GET    | `/applications/:id/contacts`          | ✅   | List contacts for an application   |
| POST   | `/applications/:id/contacts`          | ✅   | Add a contact                      |
| GET    | `/applications/:id/notes`             | ✅   | List notes for an application      |
| POST   | `/applications/:id/notes`             | ✅   | Add a note                         |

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
| `StatsBar`              | Summary stats strip (total, by status, etc.)   |
| `StatusBadge`           | Color-coded badge for application status       |

---

## 🛠️ Available Scripts

### Backend (`/backend`)

| Script                  | Description                                    |
|-------------------------|------------------------------------------------|
| `npm run dev`           | Start backend in watch mode with `tsx`         |
| `npm run build`         | Compile TypeScript to `dist/`                  |
| `npm run start`         | Run compiled production build                  |
| `npm run prisma:migrate`| Run DB migrations                              |
| `npm run prisma:generate`| Regenerate Prisma client                      |

### Frontend (`/frontend`)

| Script          | Description                           |
|-----------------|---------------------------------------|
| `npm run dev`   | Start Next.js development server      |
| `npm run build` | Build production bundle               |
| `npm run start` | Serve the production build            |
| `npm run lint`  | Run ESLint                            |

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
    │   ├── StatsBar.tsx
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
