-- ============================================================================
-- Life Organizer — Supabase schema
-- Run this in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Safe to re-run: it uses "if not exists" / "drop policy if exists".
-- ============================================================================

-- ---------------------------------------------------------------------------
-- CATEGORIES  (Work, Study, House, Cars, ...)
-- ---------------------------------------------------------------------------
create table if not exists public.categories (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  name       text not null,
  color      text not null default '#64748b',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- TODOS
-- ---------------------------------------------------------------------------
create table if not exists public.todos (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  category_id uuid references public.categories (id) on delete set null,
  title       text not null,
  notes       text,
  completed   boolean not null default false,
  due_date    date,
  created_at  timestamptz not null default now()
);

-- Checklist lines belonging to a todo (e.g. the shopping list for "Supermarket").
create table if not exists public.todo_items (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  todo_id    uuid not null references public.todos (id) on delete cascade,
  content    text not null,
  completed  boolean not null default false,
  position   integer not null default 0,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- HABITS
-- ---------------------------------------------------------------------------
create table if not exists public.habits (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  name       text not null,
  color      text not null default '#0ea5e9',
  created_at timestamptz not null default now()
);

-- One row per day a habit is marked done.
create table if not exists public.habit_logs (
  id       uuid primary key default gen_random_uuid(),
  user_id  uuid not null references auth.users (id) on delete cascade,
  habit_id uuid not null references public.habits (id) on delete cascade,
  log_date date not null default current_date,
  unique (habit_id, log_date)
);

-- ---------------------------------------------------------------------------
-- POMODORO SESSIONS  (optionally linked to a todo OR a habit, or neither)
-- ---------------------------------------------------------------------------
create table if not exists public.pomodoro_sessions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  todo_id          uuid references public.todos (id) on delete set null,
  habit_id         uuid references public.habits (id) on delete set null,
  label            text,
  duration_minutes integer not null,
  completed        boolean not null default false,
  started_at       timestamptz not null default now(),
  ended_at         timestamptz
);

-- ---------------------------------------------------------------------------
-- Row Level Security — every table is scoped to the owning user.
-- ---------------------------------------------------------------------------
alter table public.categories        enable row level security;
alter table public.todos             enable row level security;
alter table public.todo_items        enable row level security;
alter table public.habits            enable row level security;
alter table public.habit_logs        enable row level security;
alter table public.pomodoro_sessions enable row level security;

-- Helper: one "owner can do everything" policy per table.
drop policy if exists "own categories" on public.categories;
create policy "own categories" on public.categories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own todos" on public.todos;
create policy "own todos" on public.todos
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own todo_items" on public.todo_items;
create policy "own todo_items" on public.todo_items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own habits" on public.habits;
create policy "own habits" on public.habits
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own habit_logs" on public.habit_logs;
create policy "own habit_logs" on public.habit_logs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own pomodoro_sessions" on public.pomodoro_sessions;
create policy "own pomodoro_sessions" on public.pomodoro_sessions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Seed a few starter categories the first time a user signs up.
-- ---------------------------------------------------------------------------
create or replace function public.seed_default_categories()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.categories (user_id, name, color) values
    (new.id, 'Work',  '#2563eb'),
    (new.id, 'Study', '#7c3aed'),
    (new.id, 'House', '#059669'),
    (new.id, 'Cars',  '#d97706');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.seed_default_categories();

-- Helpful indexes
create index if not exists idx_todos_user       on public.todos (user_id);
create index if not exists idx_todos_category   on public.todos (category_id);
create index if not exists idx_todo_items_todo  on public.todo_items (todo_id, position);
create index if not exists idx_habit_logs_habit on public.habit_logs (habit_id, log_date);
create index if not exists idx_pomodoro_user    on public.pomodoro_sessions (user_id, started_at);
