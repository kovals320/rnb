-- Rose&Bloom (rnb) — database schema as applied to the shared Supabase project "home".
-- Every object is prefixed rnb_. Access requires a row in rnb_profiles (other apps' users can't see anything).

create table public.rnb_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  email text not null,
  phone text,
  role text not null default 'worker' check (role in ('admin','worker')),
  active boolean not null default true,        -- can sign in
  schedulable boolean not null default true,   -- shown in the worker picker
  created_at timestamptz not null default now()
);

create table public.rnb_clients (
  id uuid primary key default gen_random_uuid(),
  name text not null, phone text, address text,
  active boolean not null default true,
  legacy_id text unique,                       -- Base44 id
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.rnb_client_tasks (         -- fixed (recurring) tasks per client
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.rnb_clients(id) on delete cascade,
  title text not null, position int not null default 0,
  legacy_id text unique, created_at timestamptz not null default now()
);

create table public.rnb_assignments (          -- a job: client + date
  id uuid primary key default gen_random_uuid(),
  date date not null,
  client_id uuid not null references public.rnb_clients(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending','in_progress','submitted')),
  notes text,
  submitted_at timestamptz,
  submitted_by uuid references public.rnb_profiles(id) on delete set null,
  created_by uuid references public.rnb_profiles(id) on delete set null,
  legacy_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.rnb_assignment_workers (
  assignment_id uuid not null references public.rnb_assignments(id) on delete cascade,
  worker_id uuid not null references public.rnb_profiles(id) on delete cascade,
  primary key (assignment_id, worker_id)
);

create table public.rnb_assignment_tasks (     -- one shared checklist per job
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.rnb_assignments(id) on delete cascade,
  kind text not null check (kind in ('fixed','extra')),  -- fixed = copied from client when scheduled
  title text not null, position int not null default 0,
  done boolean not null default false,
  done_by uuid references public.rnb_profiles(id) on delete set null,
  done_at timestamptz
);

create table public.rnb_assignment_photos (     -- files live in storage bucket "rnb-photos" at <assignment_id>/<file>
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.rnb_assignments(id) on delete cascade,
  path text not null,
  uploaded_by uuid references public.rnb_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.rnb_settings (key text primary key, value text);  -- report_whatsapp

-- Helpers (security definer): rnb_is_member(), rnb_is_admin(), rnb_is_assigned(assignment uuid)
-- RLS: members read profiles/clients/client tasks/settings; admins write everything;
--      workers read only assignments they are assigned to (and their tasks/photos/workers).
-- Worker writes go through RPCs: rnb_set_task_done(task, done), rnb_set_notes(assignment, notes),
--      rnb_submit(assignment). Photos: workers insert/delete their own on assigned jobs.
-- Admin RPC: rnb_create_assignment(date, client, workers[], extra_titles[]) — copies fixed tasks.
-- Storage bucket rnb-photos (private) with matching policies.
-- Edge function rnb-admin (supabase/functions/rnb-admin): create_user, set_password (admins only).

-- Stage 1 (2026-12): teams
-- rnb_teams(id, name, color, leader_id unique -> rnb_profiles, position, active)
-- rnb_profiles.role in ('admin','team_leader','worker'); rnb_profiles.team_id -> rnb_teams (fixed team)
-- rnb_assignments.team_id -> rnb_teams (defaults to the scheduled team leader's team)
-- rnb_led_team(): team the caller leads. rnb_can_view(job): admin, assigned, or leader of the job's team.
-- rnb_can_work(job): admin, or can_view and not yet submitted (submitted jobs are locked for non-admins).
-- rnb_submit keeps the first submitted_at/submitted_by (end of the job's duration).
-- rnb_create_assignment(date, client, workers[], extra[], team)

-- Stage 2 (2026-12): revenue
-- rnb_team_revenue(team_id, date, amount_gross incl. VAT, vat_rate per row, entered_by) unique(team_id, date)
-- rnb_settings.vat_rate (default 18). rnb_profiles.sees_all_revenue (Dima).
-- rnb_can_see_revenue(team): admin, sees_all_revenue, or leader of that team. Writes: admins only.
-- rnb_monthly_summary(from, to): per visible team: submitted jobs, gross, net. rnb_day_team_jobs(date).

-- ── Stage 3: start button, duration, push ──────────────────────────────
-- rnb_assignments.started_at / started_by; rnb_profiles.notify_start (who gets "team started" pushes).
-- rnb_can_start(a): admin, assigned team leader, or any assigned worker when no team leader is on the job.
-- rnb_start(a): sets started_at once, status pending→in_progress, then rnb_notify(notify_start users).
-- rnb_set_task_done / rnb_submit raise 'not started' while started_at is null (unless already submitted).
-- rnb_monthly_summary also returns timed_jobs, avg_minutes (submitted_at − started_at).
-- rnb_push_subs (own rows only). rnb_secrets (no policies: push_secret, vapid keys).
-- rnb_notify(users[], title, body, url): pg_net → edge function rnb-push (x-rnb-secret header).

-- ── Stage 4: daily team-leader check-in ────────────────────────────────
-- rnb_checkins(leader_id, date, op_score / social_score 1-5 (1 worst, 5 best), difficulty 1-5 (1 hardest, 5 easiest), notes) unique per leader/day.
-- Read: rnb_sees_checkins() (profiles.sees_checkins = Tal only) or the leader's own row for today. Write: rnb_submit_checkin() (today only).
-- pg_cron 'rnb-checkin' (0 14-17 * * 0-4 UTC) → edge function rnb-checkin-cron, which acts at 17:00 (ask) / 19:00 (remind) Israel time,
-- only for active team leaders assigned to a job that day, skipping Fri/Sat, chag days, their eves, Yom HaZikaron and Yom HaAtzma'ut (@hebcal/core, Israel).
-- rnb_checkin_sends(date, kind) dedups and logs each run.

-- ── Security hardening (Dec 2026) ──────────────────────────────────────
-- rnb_clients / rnb_client_tasks: readable only via rnb_can_see_client(c) (admin, or a job with that client the user can view).
-- rnb_profiles.managed_login: rnb-admin set_password works only for logins it created (accounts may be shared with other apps).
-- rnb_profiles_guard trigger: id, email, managed_login, sees_checkins, notify_start, sees_all_revenue change only server-side.
-- All rnb_* functions/tables revoked from anon; rnb_notify / rnb_checkin_targets service_role only.
-- rnb_profiles.checkin_form: 'team' (op/social/difficulty/notes) or 'logistics' (Dima: logistics_score + team_issues, rnb_submit_checkin_logistics).
