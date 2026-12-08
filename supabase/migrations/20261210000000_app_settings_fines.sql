-- ============================================================================
-- App settings: editable absence fine rules
-- ----------------------------------------------------------------------------
-- One row per setting key. `absence_fines` holds the fine rules the app uses:
--   unexcusedFine  fine of an absence without an excuse        (default 200)
--   excusedFine    fine of each excused absence after the free ones (default 50)
--   freeExcused    excused absences per month without a fine   (default 1)
-- The app falls back to these defaults when the row or the table is missing.
-- ============================================================================

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

comment on table public.app_settings is 'Small app-wide settings, one JSON value per key.';

drop trigger if exists app_settings_set_updated_at on public.app_settings;
create trigger app_settings_set_updated_at
before update on public.app_settings
for each row
execute function public.set_updated_at();

insert into public.app_settings (key, value)
values (
  'absence_fines',
  '{"unexcusedFine": 200, "excusedFine": 50, "freeExcused": 1}'::jsonb
)
on conflict (key) do nothing;

alter table public.app_settings enable row level security;

drop policy if exists "Authenticated examiners can manage app settings"
  on public.app_settings;
create policy "Authenticated examiners can manage app settings"
  on public.app_settings
  for all
  to authenticated
  using (true)
  with check (true);

revoke all on table public.app_settings from anon;
grant select, insert, update, delete on table public.app_settings to authenticated;
