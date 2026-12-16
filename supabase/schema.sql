-- ============================================================================
-- HitekaniSmartStudy — PostgreSQL Schema for Supabase
-- ============================================================================
-- Owner: Hitekani Ngobeni (single-user app)
--
-- HOW TO RUN:
--   1. Open Supabase Dashboard → SQL Editor → New Query
--   2. Paste this entire file and click "Run"
--   3. After you create your auth user (Authentication → Users → Add user),
--      run the seed block at the bottom (replace <OWNER_UUID>) to populate
--      the 2027 academic year, both semesters, and initial modules.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Extensions
-- ----------------------------------------------------------------------------
create extension if not exists "uuid-ossp";

-- ----------------------------------------------------------------------------
-- Helper: keep updated_at fresh on every UPDATE
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- ============================================================================
-- TABLE: profiles (1:1 with auth.users)
-- ============================================================================
create table public.profiles (
  id                        uuid primary key references auth.users(id) on delete cascade,
  full_name                 text not null default '',
  email                     text not null,
  institution               text default 'University of Mpumalanga',
  qualification             text default 'BICT',
  academic_year             integer default 2027,
  target_average            numeric(5,2) default 95.00
                            check (target_average >= 0 and target_average <= 100),
  daily_study_target_hours  numeric(4,2) default 7.00
                            check (daily_study_target_hours >= 0 and daily_study_target_hours <= 24),
  main_goal                 text default 'Faculty Top 5',
  created_at                timestamptz default now(),
  updated_at                timestamptz default now()
);

alter table public.profiles enable row level security;

create policy "Owner reads own profile"   on public.profiles for select  using (auth.uid() = id);
create policy "Owner inserts own profile" on public.profiles for insert  with check (auth.uid() = id);
create policy "Owner updates own profile" on public.profiles for update  using (auth.uid() = id) with check (auth.uid() = id);

-- Auto-create profile when an auth user is created
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', 'Hitekani Ngobeni')
  );
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- TABLE: preferences (1:1 with auth.users)
-- ============================================================================
create table public.preferences (
  user_id               uuid primary key references auth.users(id) on delete cascade,
  theme                 text default 'light' check (theme in ('light','dark','system')),
  notify_assignments    boolean default true,
  notify_exams          boolean default true,
  notify_study          boolean default true,
  notify_goals          boolean default true,
  notify_overdue        boolean default true,
  created_at            timestamptz default now(),
  updated_at            timestamptz default now()
);

alter table public.preferences enable row level security;

create policy "Owner does all on preferences" on public.preferences
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create or replace function public.handle_new_user_preferences()
returns trigger as $$
begin
  insert into public.preferences (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created_preferences
  after insert on auth.users
  for each row execute function public.handle_new_user_preferences();

-- ============================================================================
-- TABLE: academic_years
-- ============================================================================
create table public.academic_years (
  id          uuid primary key default uuid_generate_v4(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  year        integer not null check (year >= 2000 and year <= 2100),
  is_active   boolean not null default false,
  created_at  timestamptz default now(),
  updated_at  timestamptz default now(),
  unique (user_id, year)
);

create index idx_academic_years_user on public.academic_years(user_id);
alter table public.academic_years enable row level security;
create policy "Owner does all on academic_years" on public.academic_years
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- TABLE: semesters
-- ============================================================================
create table public.semesters (
  id                uuid primary key default uuid_generate_v4(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  academic_year_id  uuid not null references public.academic_years(id) on delete cascade,
  name              text not null,
  number            integer not null check (number in (1, 2)),
  start_date        date,
  end_date          date,
  created_at        timestamptz default now(),
  updated_at        timestamptz default now(),
  unique (academic_year_id, number)
);

create index idx_semesters_year on public.semesters(academic_year_id);
create index idx_semesters_user on public.semesters(user_id);
alter table public.semesters enable row level security;
create policy "Owner does all on semesters" on public.semesters
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- TABLE: modules
-- ============================================================================
create table public.modules (
  id           uuid primary key default uuid_generate_v4(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  semester_id  uuid not null references public.semesters(id) on delete cascade,
  code         text not null,
  name         text not null,
  credits      integer not null default 12 check (credits > 0 and credits <= 100),
  lecturer     text,
  description  text,
  color        text default '#2563eb',
  created_at   timestamptz default now(),
  updated_at   timestamptz default now(),
  unique (user_id, code)
);

create index idx_modules_semester on public.modules(semester_id);
create index idx_modules_user     on public.modules(user_id);
alter table public.modules enable row level security;
create policy "Owner does all on modules" on public.modules
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- TABLE: assessments
-- ============================================================================
create table public.assessments (
  id             uuid primary key default uuid_generate_v4(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  module_id      uuid not null references public.modules(id) on delete cascade,
  title          text not null,
  type           text not null check (type in ('assignment','test','practical','project','exam','other')),
  weighting      numeric(5,2) not null check (weighting >= 0 and weighting <= 100),
  mark_obtained  numeric(6,2),
  max_mark       numeric(6,2),
  due_date       date,
  completed      boolean not null default false,
  notes          text,
  created_at     timestamptz default now(),
  updated_at     timestamptz default now(),
  check ((mark_obtained is null) = (max_mark is null)),
  check (max_mark is null or max_mark > 0),
  check (mark_obtained is null or mark_obtained >= 0)
);

create index idx_assessments_module on public.assessments(module_id);
create index idx_assessments_user   on public.assessments(user_id);
alter table public.assessments enable row level security;
create policy "Owner does all on assessments" on public.assessments
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- TABLE: study_sessions  (kind='focus' marks Focus Timer entries so dashboard
--                         never double-counts with regular study sessions)
-- ============================================================================
create table public.study_sessions (
  id                uuid primary key default uuid_generate_v4(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  module_id         uuid references public.modules(id) on delete set null,
  kind              text not null default 'study' check (kind in ('study','focus')),
  title             text,
  topic             text,
  scheduled_start   timestamptz not null,
  scheduled_end     timestamptz not null,
  actual_start      timestamptz,
  actual_end        timestamptz,
  focus_seconds     integer default 0 check (focus_seconds >= 0),
  completed         boolean not null default false,
  notes             text,
  created_at        timestamptz default now(),
  updated_at        timestamptz default now(),
  check (scheduled_end > scheduled_start)
);

create index idx_study_sessions_user   on public.study_sessions(user_id);
create index idx_study_sessions_module on public.study_sessions(module_id);
create index idx_study_sessions_start  on public.study_sessions(scheduled_start);
create index idx_study_sessions_kind   on public.study_sessions(user_id, kind);
alter table public.study_sessions enable row level security;
create policy "Owner does all on study_sessions" on public.study_sessions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- TABLE: assignments  (academic work: statuses + priorities)
-- ============================================================================
create table public.assignments (
  id              uuid primary key default uuid_generate_v4(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  module_id       uuid references public.modules(id) on delete set null,
  title           text not null,
  description     text,
  status          text not null default 'not_started'
                  check (status in ('not_started','in_progress','completed','submitted','graded')),
  priority        text not null default 'medium'
                  check (priority in ('low','medium','high','urgent')),
  due_date        timestamptz,
  progress        integer not null default 0 check (progress >= 0 and progress <= 100),
  submitted_at    timestamptz,
  graded_at       timestamptz,
  grade           numeric(6,2),
  attachment_path text,
  created_at      timestamptz default now(),
  updated_at      timestamptz default now()
);

create index idx_assignments_user   on public.assignments(user_id);
create index idx_assignments_module on public.assignments(module_id);
create index idx_assignments_due    on public.assignments(due_date);
create index idx_assignments_status on public.assignments(user_id, status);
alter table public.assignments enable row level security;
create policy "Owner does all on assignments" on public.assignments
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- TABLE: examinations
-- ============================================================================
create table public.examinations (
  id                uuid primary key default uuid_generate_v4(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  module_id         uuid not null references public.modules(id) on delete cascade,
  exam_date         timestamptz not null,
  venue             text,
  duration_minutes  integer check (duration_minutes is null or duration_minutes > 0),
  notes             text,
  created_at        timestamptz default now(),
  updated_at        timestamptz default now()
);

create index idx_examinations_user   on public.examinations(user_id);
create index idx_examinations_module on public.examinations(module_id);
create index idx_examinations_date   on public.examinations(exam_date);
alter table public.examinations enable row level security;
create policy "Owner does all on examinations" on public.examinations
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- TABLE: revision_tasks
-- ============================================================================
create table public.revision_tasks (
  id              uuid primary key default uuid_generate_v4(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  module_id       uuid references public.modules(id) on delete cascade,
  examination_id  uuid references public.examinations(id) on delete cascade,
  topic           text not null,
  status          text not null default 'pending'
                  check (status in ('pending','in_progress','completed','needs_revision')),
  priority        text not null default 'medium'
                  check (priority in ('low','medium','high')),
  notes           text,
  completed_at    timestamptz,
  created_at      timestamptz default now(),
  updated_at      timestamptz default now()
);

create index idx_revision_tasks_user   on public.revision_tasks(user_id);
create index idx_revision_tasks_module on public.revision_tasks(module_id);
create index idx_revision_tasks_exam   on public.revision_tasks(examination_id);
alter table public.revision_tasks enable row level security;
create policy "Owner does all on revision_tasks" on public.revision_tasks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- TABLE: notes
-- ============================================================================
create table public.notes (
  id          uuid primary key default uuid_generate_v4(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  module_id   uuid references public.modules(id) on delete set null,
  title       text not null,
  content     text default '',
  category    text default 'general',
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);

create index idx_notes_user   on public.notes(user_id);
create index idx_notes_module on public.notes(module_id);
alter table public.notes enable row level security;
create policy "Owner does all on notes" on public.notes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- TABLE: resources (files in Supabase Storage + external links)
-- ============================================================================
create table public.resources (
  id             uuid primary key default uuid_generate_v4(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  module_id      uuid references public.modules(id) on delete set null,
  title          text not null,
  type           text not null check (type in ('pdf','doc','ppt','image','link','other')),
  storage_path   text,
  external_url   text,
  file_size      bigint,
  notes          text,
  created_at     timestamptz default now(),
  updated_at     timestamptz default now(),
  check (
    (type = 'link'    and external_url is not null and storage_path is null) or
    (type <> 'link'   and storage_path is not null)
  )
);

create index idx_resources_user   on public.resources(user_id);
create index idx_resources_module on public.resources(module_id);
alter table public.resources enable row level security;
create policy "Owner does all on resources" on public.resources
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- TABLE: goals
-- ============================================================================
create table public.goals (
  id            uuid primary key default uuid_generate_v4(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  title         text not null,
  description   text,
  category      text not null default 'academic' check (category in ('academic','personal','other')),
  timeframe     text not null default 'monthly'
                check (timeframe in ('annual','semester','monthly','weekly','daily')),
  target_value  numeric(10,2),
  current_value numeric(10,2) default 0,
  unit          text,
  due_date      date,
  status        text not null default 'active'
                check (status in ('active','completed','paused','abandoned')),
  completed_at  timestamptz,
  created_at    timestamptz default now(),
  updated_at    timestamptz default now()
);

create index idx_goals_user   on public.goals(user_id);
create index idx_goals_status on public.goals(user_id, status);
alter table public.goals enable row level security;
create policy "Owner does all on goals" on public.goals
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- TABLE: personal_tasks  (daily / weekly to-dos, separate from assignments)
-- ============================================================================
create table public.personal_tasks (
  id            uuid primary key default uuid_generate_v4(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  title         text not null,
  description   text,
  status        text not null default 'pending' check (status in ('pending','completed')),
  priority      text not null default 'medium'
                check (priority in ('low','medium','high','urgent')),
  timeframe     text not null default 'daily'
                check (timeframe in ('daily','weekly','monthly')),
  due_date      date,
  completed_at  timestamptz,
  created_at    timestamptz default now(),
  updated_at    timestamptz default now()
);

create index idx_personal_tasks_user   on public.personal_tasks(user_id);
create index idx_personal_tasks_status on public.personal_tasks(user_id, status);
alter table public.personal_tasks enable row level security;
create policy "Owner does all on personal_tasks" on public.personal_tasks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- TABLE: notifications
-- ============================================================================
create table public.notifications (
  id          uuid primary key default uuid_generate_v4(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  type        text not null check (type in ('assignment','exam','study','goal','system')),
  title       text not null,
  message     text,
  link        text,
  read        boolean not null default false,
  created_at  timestamptz default now()
);

create index idx_notifications_user on public.notifications(user_id);
create index idx_notifications_read on public.notifications(user_id, read);
alter table public.notifications enable row level security;
create policy "Owner does all on notifications" on public.notifications
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- UPDATED_AT TRIGGERS (auto-attach to every table that has the column)
-- ============================================================================
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles','preferences','academic_years','semesters','modules',
    'assessments','study_sessions','assignments','examinations',
    'revision_tasks','notes','resources','goals','personal_tasks'
  ]
  loop
    execute format(
      'create trigger trg_updated_at before update on public.%I
       for each row execute function public.set_updated_at();',
      t
    );
  end loop;
end $$;

-- ============================================================================
-- STORAGE BUCKET: "resources" (private — per-user, 50 MB max per file)
-- Files are stored under  resources/<user_id>/<filename>
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'resources',
  'resources',
  false,
  52428800,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/png',
    'image/jpeg',
    'image/gif',
    'image/webp'
  ]
)
on conflict (id) do nothing;

-- Only the file's owner (first folder segment = their UUID) can read/write it
create policy "Owner reads own files"   on storage.objects for select
  using (bucket_id = 'resources' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "Owner uploads own files" on storage.objects for insert
  with check (bucket_id = 'resources' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "Owner updates own files" on storage.objects for update
  using (bucket_id = 'resources' and auth.uid()::text = (storage.foldername(name))[1])
  with check (bucket_id = 'resources' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "Owner deletes own files" on storage.objects for delete
  using (bucket_id = 'resources' and auth.uid()::text = (storage.foldername(name))[1]);

-- ============================================================================
-- OPTIONAL SEED — 2027 academic year + initial modules
-- ============================================================================
-- After you create your auth user (Supabase → Authentication → Users → Add user),
-- copy their UUID and uncomment the block below, replacing <OWNER_UUID>.
-- Codes and credits are placeholders — edit them in the app after first login.
--
-- do $$
-- declare
--   v_user uuid := '<OWNER_UUID>';
--   v_year uuid;
--   v_sem1 uuid;
--   v_sem2 uuid;
-- begin
--   insert into public.academic_years (user_id, year, is_active)
--     values (v_user, 2027, true) returning id into v_year;
--
--   insert into public.semesters (user_id, academic_year_id, name, number)
--     values (v_user, v_year, 'Semester 1', 1) returning id into v_sem1;
--   insert into public.semesters (user_id, academic_year_id, name, number)
--     values (v_user, v_year, 'Semester 2', 2) returning id into v_sem2;
--
--   insert into public.modules (user_id, semester_id, code, name, credits) values
--     (v_user, v_sem1, 'JAV101', 'Java Programming', 12),
--     (v_user, v_sem1, 'WEB101', 'HTML and CSS Web Development', 12),
--     (v_user, v_sem1, 'MYS101', 'MySQL Data Systems', 12),
--     (v_user, v_sem1, 'SEN101', 'Software Engineering', 12),
--     (v_user, v_sem2, 'PYM201', 'Python and MySQL Data Structures and Algorithms', 12),
--     (v_user, v_sem2, 'KOT201', 'Kotlin Mobile Application Development', 12),
--     (v_user, v_sem2, 'ELC201', 'Data Analytics or IoT Elective (TBC)', 12);
-- end $$;
-- ============================================================================
-- DATA API GRANTS (required since Supabase's Oct 2026 breaking change —
-- tables created via raw SQL are no longer auto-granted to anon/authenticated)
-- ============================================================================
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;