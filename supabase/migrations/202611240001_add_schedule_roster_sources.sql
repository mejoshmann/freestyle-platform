-- Store immutable source copies of imported coach rosters separately from live
-- assignments and attendance. This migration does not modify existing records.

create table if not exists public.schedule_roster_imports (
  id uuid primary key default gen_random_uuid(),
  original_filename text not null,
  storage_path text not null unique,
  workbook_title text not null,
  source_sheet text not null,
  parsed_schedule jsonb not null,
  parse_issues jsonb not null default '[]'::jsonb,
  uploaded_by uuid references public.coaches(id) on delete set null,
  uploaded_at timestamptz not null default now()
);

alter table public.schedule_roster_imports enable row level security;

drop policy if exists "Admins can read roster source imports" on public.schedule_roster_imports;
create policy "Admins can read roster source imports"
  on public.schedule_roster_imports for select to authenticated
  using (exists (select 1 from public.coaches c where c.id = auth.uid() and c.is_admin = true));

drop policy if exists "Admins can save roster source imports" on public.schedule_roster_imports;
create policy "Admins can save roster source imports"
  on public.schedule_roster_imports for insert to authenticated
  with check (exists (select 1 from public.coaches c where c.id = auth.uid() and c.is_admin = true)
    and (uploaded_by is null or uploaded_by = auth.uid()));

-- Source snapshots are append-only: no update or delete policy is provided.

insert into storage.buckets (id, name, public)
values ('schedule-rosters', 'schedule-rosters', false)
on conflict (id) do update set public = false;

drop policy if exists "Admins can read roster source files" on storage.objects;
create policy "Admins can read roster source files"
  on storage.objects for select to authenticated
  using (bucket_id = 'schedule-rosters'
    and exists (select 1 from public.coaches c where c.id = auth.uid() and c.is_admin = true));

drop policy if exists "Admins can upload roster source files" on storage.objects;
create policy "Admins can upload roster source files"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'schedule-rosters'
    and exists (select 1 from public.coaches c where c.id = auth.uid() and c.is_admin = true));
