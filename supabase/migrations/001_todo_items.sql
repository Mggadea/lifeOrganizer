-- ============================================================================
-- Migration: to-do details — checklist lines (e.g. a shopping list).
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> Run.
-- (Already included in schema.sql for fresh installs; safe to re-run.)
--
-- The free-text "details" note reuses the todos.notes column, which already
-- exists — no change needed for that part.
-- ============================================================================

create table if not exists public.todo_items (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  todo_id    uuid not null references public.todos (id) on delete cascade,
  content    text not null,
  completed  boolean not null default false,
  position   integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.todo_items enable row level security;

drop policy if exists "own todo_items" on public.todo_items;
create policy "own todo_items" on public.todo_items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create index if not exists idx_todo_items_todo on public.todo_items (todo_id, position);
