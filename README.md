# Life Organizer

A installable PWA to organize your day: **category-based to-dos**, a **habit tracker**
with streaks, and a **pomodoro focus timer** that can lock onto any to-do or habit —
or just run a plain working session.

Built with **React + TypeScript + Vite**, styled with **CSS Modules**, data synced
across devices via **Supabase** (Postgres + email/password auth). Works offline and
is installable to your home screen.

---

## 1. Prerequisites

- Node 18+ (you have 24 ✓)
- A free [Supabase](https://supabase.com) account

## 2. Create the Supabase project

1. Go to <https://supabase.com/dashboard> → **New project**. Pick a name, a strong
   database password, and a region near you. Wait ~2 min for it to provision.
2. In the project, open **SQL Editor → New query**, paste the entire contents of
   [`supabase/schema.sql`](supabase/schema.sql), and click **Run**. This creates all
   tables, row-level-security policies, and seeds starter categories (Work, Study,
   House, Cars) for each new user.
3. (Optional, for instant testing) Go to **Authentication → Providers → Email** and
   turn **off** "Confirm email" so new accounts can sign in immediately. Leave it on
   for production.

## 3. Get your API keys

In the project: **Project Settings → API**. Copy:

- **Project URL** → `VITE_SUPABASE_URL`
- **anon public** key → `VITE_SUPABASE_ANON_KEY`

The anon key is safe to ship in a client app — row-level security is what protects
each user's data.

## 4. Configure and run

```bash
cp .env.example .env      # then paste your URL + anon key into .env
npm install
npm run dev               # http://localhost:5173
```

Sign up with any email + password, and you're in.

## 5. Build / install as an app

```bash
npm run build
npm run preview
```

Open the preview URL in Chrome/Edge/Safari and use **Install app** / **Add to Home
Screen**. It runs standalone and caches for offline use.

---

## Features

| Area        | What it does |
|-------------|--------------|
| **To-dos**  | Add tasks, assign a color-coded category (Work/Study/House/Cars/…), create your own categories, filter, complete, delete. |
| **Habits**  | One-tap daily check-off, current streak (🔥), rolling 7-day view. |
| **Focus**   | Pomodoro with adjustable work/break lengths. Link a to-do or habit — or hit **◐ Focus** on any item to jump straight in. Completing a habit-linked session marks that habit done for the day. Tracks sessions + minutes per day. |

## Data model

`categories`, `todos`, `habits`, `habit_logs`, `pomodoro_sessions` — every row is
owned by `auth.uid()` and isolated by RLS. See `supabase/schema.sql`.

## Project layout

```
src/
  components/
    Auth/       sign-in / sign-up
    Todos/      to-dos + categories
    Habits/     habit tracker
    Pomodoro/   focus timer
  contexts/     AuthContext (session)
  supabaseClient.ts
  types.ts
```
