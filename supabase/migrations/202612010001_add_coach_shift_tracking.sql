-- Publish a coach-facing copy of the recurring roster and track per-coach shift actions.
create table if not exists public.published_coach_schedules (
  id boolean primary key default true check (id),
  schedules jsonb not null,
  published_by uuid references public.coaches(id) on delete set null,
  published_at timestamptz not null default now()
);

alter table public.published_coach_schedules enable row level security;
drop policy if exists "Coaches can read published schedule" on public.published_coach_schedules;
create policy "Coaches can read published schedule"
  on public.published_coach_schedules for select to authenticated using (true);
drop policy if exists "Admins can publish schedule" on public.published_coach_schedules;
create policy "Admins can publish schedule"
  on public.published_coach_schedules for insert to authenticated
  with check (exists (select 1 from public.coaches c where c.id = auth.uid() and c.is_admin = true)
    and published_by = auth.uid());
drop policy if exists "Admins can update published schedule" on public.published_coach_schedules;
create policy "Admins can update published schedule"
  on public.published_coach_schedules for update to authenticated
  using (exists (select 1 from public.coaches c where c.id = auth.uid() and c.is_admin = true))
  with check (exists (select 1 from public.coaches c where c.id = auth.uid() and c.is_admin = true)
    and published_by = auth.uid());

create table if not exists public.coach_shift_logs (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches(id) on delete cascade,
  shift_date date not null,
  mountain text not null,
  shift_label text not null,
  scheduled_start text not null,
  scheduled_end text not null,
  started_at timestamptz,
  ended_at timestamptz,
  offered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (coach_id, shift_date, mountain, shift_label),
  check (ended_at is null or started_at is not null),
  check (ended_at is null or ended_at >= started_at)
);

alter table public.coach_shift_logs enable row level security;
drop policy if exists "Coaches can read own shift logs" on public.coach_shift_logs;
create policy "Coaches can read own shift logs"
  on public.coach_shift_logs for select to authenticated using (coach_id = auth.uid());
drop policy if exists "Coaches can create own shift logs" on public.coach_shift_logs;
create policy "Coaches can create own shift logs"
  on public.coach_shift_logs for insert to authenticated with check (coach_id = auth.uid());
drop policy if exists "Coaches can update own shift logs" on public.coach_shift_logs;
create policy "Coaches can update own shift logs"
  on public.coach_shift_logs for update to authenticated
  using (coach_id = auth.uid()) with check (coach_id = auth.uid());

create index if not exists coach_shift_logs_coach_date_idx
  on public.coach_shift_logs (coach_id, shift_date);

create table if not exists public.coach_shift_offers (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches(id) on delete cascade,
  coach_name text not null,
  coach_email text not null,
  shift_date date not null,
  mountain text not null,
  shift_label text not null,
  scheduled_start text not null,
  scheduled_end text not null,
  offered_at timestamptz not null default now(),
  unique (coach_id, shift_date, mountain, shift_label)
);
alter table public.coach_shift_offers enable row level security;
drop policy if exists "Coaches can see offered shifts" on public.coach_shift_offers;
create policy "Coaches can see offered shifts"
  on public.coach_shift_offers for select to authenticated using (true);
drop policy if exists "Coaches can create own shift offers" on public.coach_shift_offers;
create policy "Coaches can create own shift offers"
  on public.coach_shift_offers for insert to authenticated with check (coach_id = auth.uid());
drop policy if exists "Coaches can update own shift offers" on public.coach_shift_offers;
create policy "Coaches can update own shift offers"
  on public.coach_shift_offers for update to authenticated
  using (coach_id = auth.uid()) with check (coach_id = auth.uid());
drop policy if exists "Coaches can withdraw own shift offers" on public.coach_shift_offers;
create policy "Coaches can withdraw own shift offers"
  on public.coach_shift_offers for delete to authenticated using (coach_id = auth.uid());

-- Create Vault secrets named `project_url` and `weekly_report_secret` before
-- applying this migration. Deploy send-weekly-hours-report and set its secrets.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select cron.unschedule(jobid) from cron.job where jobname = 'coach-weekly-hours-report';
select cron.schedule(
  'coach-weekly-hours-report',
  '0 16 * * 1',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/send-weekly-hours-report',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-weekly-report-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'weekly_report_secret')
      ),
      body := '{}'::jsonb
    );
  $job$
);
