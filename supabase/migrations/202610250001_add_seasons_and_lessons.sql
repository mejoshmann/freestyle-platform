-- Add seasonal lesson organization without changing or reassigning existing evaluations.
-- Existing evaluations retain a NULL season_lesson_id and remain available as before.

create table if not exists seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  starts_on date,
  ends_on date,
  is_archived boolean not null default false,
  created_by uuid references coaches(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint seasons_dates_valid check (starts_on is null or ends_on is null or starts_on <= ends_on)
);

create table if not exists season_lessons (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references seasons(id) on delete restrict,
  lesson_number integer not null check (lesson_number between 1 and 13),
  lesson_date date not null,
  created_at timestamptz not null default now(),
  unique (season_id, lesson_number)
);

-- Nullable by design: historical evaluations are not backfilled or modified.
alter table evaluations
  add column if not exists season_lesson_id uuid
  references season_lessons(id) on delete set null;

create index if not exists season_lessons_season_date_idx
  on season_lessons (season_id, lesson_date);
create index if not exists evaluations_season_lesson_idx
  on evaluations (season_lesson_id);

alter table seasons enable row level security;
alter table season_lessons enable row level security;

drop policy if exists "Authenticated users can read seasons" on seasons;
create policy "Authenticated users can read seasons"
  on seasons for select to authenticated using (true);

drop policy if exists "Admins can insert seasons" on seasons;
create policy "Admins can insert seasons"
  on seasons for insert to authenticated
  with check (exists (select 1 from coaches c where c.id = auth.uid() and c.is_admin = true));

drop policy if exists "Admins can update seasons" on seasons;
create policy "Admins can update seasons"
  on seasons for update to authenticated
  using (exists (select 1 from coaches c where c.id = auth.uid() and c.is_admin = true))
  with check (exists (select 1 from coaches c where c.id = auth.uid() and c.is_admin = true));

drop policy if exists "Authenticated users can read season lessons" on season_lessons;
create policy "Authenticated users can read season lessons"
  on season_lessons for select to authenticated using (true);

drop policy if exists "Admins can insert season lessons" on season_lessons;
create policy "Admins can insert season lessons"
  on season_lessons for insert to authenticated
  with check (exists (select 1 from coaches c where c.id = auth.uid() and c.is_admin = true));

drop policy if exists "Admins can update season lessons" on season_lessons;
create policy "Admins can update season lessons"
  on season_lessons for update to authenticated
  using (exists (select 1 from coaches c where c.id = auth.uid() and c.is_admin = true))
  with check (exists (select 1 from coaches c where c.id = auth.uid() and c.is_admin = true));
