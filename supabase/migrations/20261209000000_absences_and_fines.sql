-- ============================================================================
-- Absences and absence fines (الغياب وغراماته)
-- ----------------------------------------------------------------------------
-- 1. `test_absences` records that an examinee missed one monthly cell
--    (week_1..week_5 or monthly_exam), with or without an excuse.
-- 2. `recitation_records` gains `excused` and `auto_marked`, so an absent
--    recitation can also be excused.
--
-- Fines are calculated by the app per examinee per month and per tab
-- (tests and recitation are counted apart):
--   unexcused absence        → −200
--   first excused absence    → free
--   every later excused one  → −50
-- Exempt examinees (`is_accountable = false`) pay no fines.
--
-- `auto_marked` is true when the app filled the absence on its own: a score
-- was saved for a later week while earlier weeks were still empty. Those are
-- unexcused until the examiner adds an excuse or removes them.
-- ============================================================================

create table if not exists public.test_absences (
  id uuid primary key default gen_random_uuid(),
  sheet_id uuid not null references public.monthly_sheets(id) on delete cascade,
  examinee_id uuid not null references public.examinees(id) on delete cascade,
  slot text not null check (
    slot in ('week_1', 'week_2', 'week_3', 'week_4', 'week_5', 'monthly_exam')
  ),
  excused boolean not null default false,
  reason text not null default '',
  auto_marked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint test_absences_cell_key unique (sheet_id, examinee_id, slot)
);

comment on table public.test_absences is
  'An examinee missed one monthly test cell; excused or not. Fines are derived by the app.';
comment on column public.test_absences.auto_marked is
  'True when the app marked the absence because a later week was scored first.';

create index if not exists test_absences_sheet_id_idx
  on public.test_absences (sheet_id);

drop trigger if exists test_absences_set_updated_at on public.test_absences;
create trigger test_absences_set_updated_at
before update on public.test_absences
for each row
execute function public.set_updated_at();

alter table public.test_absences enable row level security;

drop policy if exists "Authenticated examiners can manage test absences"
  on public.test_absences;
create policy "Authenticated examiners can manage test absences"
  on public.test_absences
  for all
  to authenticated
  using (true)
  with check (true);

revoke all on table public.test_absences from anon;
grant select, insert, update, delete on table public.test_absences to authenticated;

-- ----------------------------------------------------------------------------
-- Excused recitation absences
-- ----------------------------------------------------------------------------
alter table public.recitation_records
  add column if not exists excused boolean not null default false,
  add column if not exists auto_marked boolean not null default false;

comment on column public.recitation_records.excused is
  'For an absent recitation: whether the absence had an excuse.';
comment on column public.recitation_records.auto_marked is
  'True when the app marked the week absent because a later week was recorded first.';
