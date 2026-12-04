-- ============================================================================
-- Test details per monthly cell, and weekly recitation (السرد) tracking
-- ----------------------------------------------------------------------------
-- 1. `test_sessions` keeps the full breakdown of a test saved into one
--    monthly cell (week_1..week_5 or monthly_exam): when it was taken, the
--    questions asked and the mistakes recorded on each question. The score
--    itself stays in `monthly_records`; this table only adds the details.
-- 2. `recitation_records` tracks one weekly recitation per examinee: the
--    portion recited, attendance, mistakes, score and notes.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- test_sessions
-- ----------------------------------------------------------------------------
create table if not exists public.test_sessions (
  id uuid primary key default gen_random_uuid(),
  sheet_id uuid not null references public.monthly_sheets(id) on delete cascade,
  examinee_id uuid not null references public.examinees(id) on delete cascade,
  slot text not null check (
    slot in ('week_1', 'week_2', 'week_3', 'week_4', 'week_5', 'monthly_exam')
  ),
  taken_at timestamptz not null default now(),
  score numeric(10, 2) not null check (score >= 0),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint test_sessions_cell_key unique (sheet_id, examinee_id, slot)
);

comment on table public.test_sessions is
  'Question-level details of the test saved into one monthly cell; the latest save for a cell replaces the previous one.';
comment on column public.test_sessions.details is
  'Snapshot of the test: totals and every question with its surah, ayah, page and recorded mistakes.';

create index if not exists test_sessions_sheet_id_idx
  on public.test_sessions (sheet_id);

alter table public.test_sessions enable row level security;

drop policy if exists "Authenticated examiners can manage test sessions"
  on public.test_sessions;
create policy "Authenticated examiners can manage test sessions"
  on public.test_sessions
  for all
  to authenticated
  using (true)
  with check (true);

revoke all on table public.test_sessions from anon;
grant select, insert, update, delete on table public.test_sessions to authenticated;

-- ----------------------------------------------------------------------------
-- recitation_records (السرد)
-- ----------------------------------------------------------------------------
create table if not exists public.recitation_records (
  id uuid primary key default gen_random_uuid(),
  sheet_id uuid not null references public.monthly_sheets(id) on delete cascade,
  examinee_id uuid not null references public.examinees(id) on delete cascade,
  slot text not null check (
    slot in ('week_1', 'week_2', 'week_3', 'week_4', 'week_5')
  ),
  recited_on date,
  portion text not null default '',
  attended boolean not null default true,
  response_mistakes integer not null default 0 check (response_mistakes >= 0),
  prompt_mistakes integer not null default 0 check (prompt_mistakes >= 0),
  hesitations integer not null default 0 check (hesitations >= 0),
  score numeric(10, 2) check (score is null or score >= 0),
  notes text not null default '',
  updated_at timestamptz not null default now(),
  constraint recitation_records_cell_key unique (sheet_id, examinee_id, slot)
);

comment on table public.recitation_records is
  'Weekly recitation (السرد): portion recited, attendance, mistakes and score for one examinee.';
comment on column public.recitation_records.score is
  'Weighted mistakes (response = 1, prompt = 0.5, hesitation = 0.25); null when absent.';

create index if not exists recitation_records_sheet_id_idx
  on public.recitation_records (sheet_id);

drop trigger if exists recitation_records_set_updated_at on public.recitation_records;
create trigger recitation_records_set_updated_at
before update on public.recitation_records
for each row
execute function public.set_updated_at();

alter table public.recitation_records enable row level security;

drop policy if exists "Authenticated examiners can manage recitation records"
  on public.recitation_records;
create policy "Authenticated examiners can manage recitation records"
  on public.recitation_records
  for all
  to authenticated
  using (true)
  with check (true);

revoke all on table public.recitation_records from anon;
grant select, insert, update, delete on table public.recitation_records to authenticated;
