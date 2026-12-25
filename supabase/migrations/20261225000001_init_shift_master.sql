-- ============================================================================
-- SHIFT MASTER — Initial PostgreSQL Schema, RLS, Realtime & Atomic Upload RPCs
-- Plant: Shyam Metalics, UFM
-- ============================================================================

-- 1. Private schema for admin passcode verification (never exposed via Data API)
create schema if not exists private;

create table if not exists private.app_secrets (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

insert into private.app_secrets (key, value)
values ('admin_passcode', '1234')
on conflict (key) do nothing;

-- 2. Plant Settings (singleton config table)
create table if not exists public.plant_settings (
  id integer primary key check (id = 1),
  plant_name text not null default 'Shyam Metalics, UFM',
  plant_code text not null default 'SM-UFM',
  plant_location text not null default 'Odisha Industrial Corridor',
  cycle_type text not null default 'Monthly UFM Roster',
  shift_timings jsonb not null default '{
    "A": "06:00 AM – 02:00 PM",
    "B": "02:00 PM – 10:00 PM",
    "C": "10:00 PM – 06:00 AM",
    "G": "09:00 AM – 06:00 PM",
    "OFF": "Rest Day",
    "L": "Approved Leave"
  }'::jsonb,
  leave_meaning text not null default 'Approved Leave',
  admin_prefs jsonb not null default '{
    "allowSwapRequests": true,
    "requireChangeReason": true,
    "enforceMinOff": true
  }'::jsonb,
  updated_at timestamptz not null default now()
);

insert into public.plant_settings (id)
values (1)
on conflict (id) do nothing;

-- 3. Employees Table (Primary matching key: employee_id)
create table if not exists public.employees (
  employee_id text primary key,
  sl_no integer not null default 1,
  name text not null,
  department text not null default 'UFM Mechanical',
  designation text not null,
  status text not null default 'Active' check (status in ('Active', 'On Leave', 'Inactive')),
  phone text not null default '',
  email text not null default '',
  unit text not null default 'UFM Plant',
  joined_date date not null default current_date,
  track text not null default 'rotational' check (track in ('rotational', 'general')),
  pattern_offset integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists employees_sl_no_idx on public.employees (sl_no);
create index if not exists employees_department_idx on public.employees (department);

-- 4. Schedule Backups Table (stores previous month snapshot before overwrite)
create table if not exists public.schedule_backups (
  id bigint generated always as identity primary key,
  upload_id bigint,
  target_year integer not null check (target_year between 2000 and 2100),
  target_month integer not null check (target_month between 1 and 12),
  record_count integer not null default 0,
  snapshot jsonb not null default '[]'::jsonb,
  created_by text not null default 'Admin',
  created_at timestamptz not null default now()
);

create index if not exists schedule_backups_month_idx on public.schedule_backups (target_year, target_month, created_at desc);

-- 5. Schedule Uploads History Table
create table if not exists public.schedule_uploads (
  id bigint generated always as identity primary key,
  target_year integer not null check (target_year between 2000 and 2100),
  target_month integer not null check (target_month between 1 and 12),
  file_name text not null,
  source_type text not null default 'excel' check (source_type in ('excel', 'csv', 'paste', 'sample')),
  uploaded_by text not null default 'Admin',
  uploaded_at timestamptz not null default now(),
  employee_count integer not null default 0,
  records_inserted integer not null default 0,
  records_updated integer not null default 0,
  records_total integer not null default 0,
  leave_meaning text not null default 'Approved Leave',
  backup_id bigint references public.schedule_backups (id) on delete set null,
  status text not null default 'Published' check (status in ('Published', 'Failed', 'Rolled Back')),
  summary jsonb not null default '{}'::jsonb
);

create index if not exists schedule_uploads_uploaded_at_idx on public.schedule_uploads (uploaded_at desc);
create index if not exists schedule_uploads_backup_id_idx on public.schedule_uploads (backup_id);

-- 6. Normalized Shift Schedules Table (unique employee_id + shift_date)
create table if not exists public.shift_schedules (
  id bigint generated always as identity primary key,
  employee_id text not null references public.employees (employee_id) on update cascade on delete restrict,
  shift_date date not null,
  shift_code text not null check (shift_code in ('A', 'B', 'C', 'G', 'OFF', 'L')),
  upload_id bigint references public.schedule_uploads (id) on delete set null,
  updated_by text not null default 'System',
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shift_schedules_emp_date_unique unique (employee_id, shift_date)
);

create index if not exists shift_schedules_date_idx on public.shift_schedules (shift_date);
create index if not exists shift_schedules_upload_id_idx on public.shift_schedules (upload_id);

-- 7. Shift Change Audit Logs
create table if not exists public.shift_change_logs (
  id bigint generated always as identity primary key,
  employee_id text not null references public.employees (employee_id) on update cascade on delete restrict,
  emp_name text not null,
  shift_date date not null,
  old_shift text,
  new_shift text not null check (new_shift in ('A', 'B', 'C', 'G', 'OFF', 'L')),
  reason text not null default '',
  updated_by text not null default 'Admin',
  created_at timestamptz not null default now()
);

create index if not exists shift_change_logs_employee_idx on public.shift_change_logs (employee_id);
create index if not exists shift_change_logs_created_idx on public.shift_change_logs (created_at desc);

-- 8. Notifications Table
create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  title text not null,
  message text not null,
  category text not null default 'Roster',
  target_page text not null default 'roster',
  unread boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists notifications_created_idx on public.notifications (created_at desc);

-- ============================================================================
-- Data API Grants & Row Level Security (RLS)
-- ============================================================================

grant usage on schema public to anon, authenticated;

grant select on public.plant_settings to anon, authenticated;
grant select on public.employees to anon, authenticated;
grant select on public.shift_schedules to anon, authenticated;
grant select on public.schedule_uploads to anon, authenticated;
grant select on public.schedule_backups to anon, authenticated;
grant select on public.shift_change_logs to anon, authenticated;
grant select on public.notifications to anon, authenticated;

alter table public.plant_settings enable row level security;
alter table public.employees enable row level security;
alter table public.shift_schedules enable row level security;
alter table public.schedule_uploads enable row level security;
alter table public.schedule_backups enable row level security;
alter table public.shift_change_logs enable row level security;
alter table public.notifications enable row level security;

drop policy if exists "Public read plant_settings" on public.plant_settings;
create policy "Public read plant_settings" on public.plant_settings
  for select to anon, authenticated using (true);

drop policy if exists "Public read employees" on public.employees;
create policy "Public read employees" on public.employees
  for select to anon, authenticated using (true);

drop policy if exists "Public read shift_schedules" on public.shift_schedules;
create policy "Public read shift_schedules" on public.shift_schedules
  for select to anon, authenticated using (true);

drop policy if exists "Public read schedule_uploads" on public.schedule_uploads;
create policy "Public read schedule_uploads" on public.schedule_uploads
  for select to anon, authenticated using (true);

drop policy if exists "Public read schedule_backups" on public.schedule_backups;
create policy "Public read schedule_backups" on public.schedule_backups
  for select to anon, authenticated using (true);

drop policy if exists "Public read shift_change_logs" on public.shift_change_logs;
create policy "Public read shift_change_logs" on public.shift_change_logs
  for select to anon, authenticated using (true);

drop policy if exists "Public read notifications" on public.notifications;
create policy "Public read notifications" on public.notifications
  for select to anon, authenticated using (true);

-- ============================================================================
-- Helper & Transactional RPC Functions (all search_path hardened)
-- ============================================================================

create or replace function private.assert_admin_passcode(p_passcode text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expected text;
begin
  select value into v_expected
  from private.app_secrets
  where key = 'admin_passcode';

  if v_expected is null or coalesce(p_passcode, '') <> v_expected then
    raise exception 'Unauthorized: invalid admin passcode' using errcode = '28000';
  end if;
end;
$$;

create or replace function public.admin_verify_passcode(p_passcode text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expected text;
begin
  select value into v_expected
  from private.app_secrets
  where key = 'admin_passcode';

  return v_expected is not null and coalesce(p_passcode, '') = v_expected;
end;
$$;

create or replace function public.admin_update_passcode(p_old_passcode text, p_new_passcode text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_admin_passcode(p_old_passcode);
  if coalesce(trim(p_new_passcode), '') = '' then
    raise exception 'New passcode cannot be empty';
  end if;

  update private.app_secrets
  set value = trim(p_new_passcode), updated_at = now()
  where key = 'admin_passcode';
end;
$$;

create or replace function public.publish_monthly_schedule(
  p_target_year integer,
  p_target_month integer,
  p_file_name text,
  p_source_type text,
  p_uploaded_by text,
  p_leave_meaning text,
  p_records jsonb,
  p_admin_passcode text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month_start date;
  v_month_end date;
  v_total_records integer;
  v_emp_count integer;
  v_existing_count integer;
  v_inserted_count integer;
  v_updated_count integer;
  v_unmatched_ids text;
  v_invalid_codes text;
  v_out_of_range integer;
  v_dup_count integer;
  v_backup_snapshot jsonb;
  v_backup_count integer;
  v_backup_id bigint;
  v_upload_id bigint;
  v_month_label text;
begin
  perform private.assert_admin_passcode(p_admin_passcode);

  if p_target_year < 2000 or p_target_year > 2100 then
    raise exception 'Invalid target year: %', p_target_year;
  end if;
  if p_target_month < 1 or p_target_month > 12 then
    raise exception 'Invalid target month: %', p_target_month;
  end if;
  if p_records is null or jsonb_typeof(p_records) <> 'array' or jsonb_array_length(p_records) = 0 then
    raise exception 'Upload contains no shift records to publish';
  end if;

  v_month_start := make_date(p_target_year, p_target_month, 1);
  v_month_end := (v_month_start + interval '1 month - 1 day')::date;
  v_month_label := to_char(v_month_start, 'FMMonth YYYY');

  -- Parse normalized staging rows in a temp table for single-transaction validation
  create temp table if not exists _staging_shifts (
    employee_id text not null,
    shift_date date not null,
    shift_code text not null
  ) on commit drop;
  truncate table _staging_shifts;

  insert into _staging_shifts (employee_id, shift_date, shift_code)
  select
    trim(r->>'employee_id'),
    (r->>'shift_date')::date,
    upper(trim(r->>'shift_code'))
  from jsonb_array_elements(p_records) as r;

  -- Check duplicate (employee_id, shift_date) in payload
  select count(*) into v_dup_count
  from (
    select employee_id, shift_date
    from _staging_shifts
    group by employee_id, shift_date
    having count(*) > 1
  ) d;
  if v_dup_count > 0 then
    raise exception 'Duplicate employee_id + shift_date entries detected in upload payload (% duplicates)', v_dup_count;
  end if;

  -- Check out-of-month dates
  select count(*) into v_out_of_range
  from _staging_shifts
  where shift_date < v_month_start or shift_date > v_month_end;
  if v_out_of_range > 0 then
    raise exception 'Upload contains % date(s) outside %', v_out_of_range, v_month_label;
  end if;

  -- Check shift codes
  select string_agg(distinct shift_code, ', ') into v_invalid_codes
  from _staging_shifts
  where shift_code not in ('A', 'B', 'C', 'G', 'OFF', 'L');
  if v_invalid_codes is not null then
    raise exception 'Invalid shift code(s) found: %', v_invalid_codes;
  end if;

  -- Check employee matching against public.employees (do NOT silently skip unmatched)
  select string_agg(distinct s.employee_id, ', ') into v_unmatched_ids
  from _staging_shifts s
  left join public.employees e on e.employee_id = s.employee_id
  where e.employee_id is null;
  if v_unmatched_ids is not null then
    raise exception 'Unmatched Employee ID(s) not found in database: %', v_unmatched_ids;
  end if;

  -- Snapshot previous published schedule for the target month before updating
  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'employee_id', ss.employee_id,
          'shift_date', ss.shift_date,
          'shift_code', ss.shift_code
        )
        order by ss.employee_id, ss.shift_date
      ),
      '[]'::jsonb
    ),
    count(*)
  into v_backup_snapshot, v_backup_count
  from public.shift_schedules ss
  where ss.shift_date between v_month_start and v_month_end;

  insert into public.schedule_backups (
    target_year, target_month, record_count, snapshot, created_by
  )
  values (
    p_target_year, p_target_month, v_backup_count, v_backup_snapshot, coalesce(nullif(trim(p_uploaded_by), ''), 'Admin')
  )
  returning id into v_backup_id;

  -- Calculate insert vs update counts accurately prior to upsert
  select count(*) into v_total_records from _staging_shifts;
  select count(distinct employee_id) into v_emp_count from _staging_shifts;

  select count(*) into v_existing_count
  from _staging_shifts s
  join public.shift_schedules ss
    on ss.employee_id = s.employee_id
   and ss.shift_date = s.shift_date;

  v_updated_count := v_existing_count;
  v_inserted_count := v_total_records - v_existing_count;

  -- Create upload history entry first so shift_schedules can link to upload_id
  insert into public.schedule_uploads (
    target_year,
    target_month,
    file_name,
    source_type,
    uploaded_by,
    employee_count,
    records_inserted,
    records_updated,
    records_total,
    leave_meaning,
    backup_id,
    status,
    summary
  )
  values (
    p_target_year,
    p_target_month,
    coalesce(nullif(trim(p_file_name), ''), 'schedule_upload'),
    case when p_source_type in ('excel', 'csv', 'paste', 'sample') then p_source_type else 'excel' end,
    coalesce(nullif(trim(p_uploaded_by), ''), 'Admin'),
    v_emp_count,
    v_inserted_count,
    v_updated_count,
    v_total_records,
    coalesce(nullif(trim(p_leave_meaning), ''), 'Approved Leave'),
    v_backup_id,
    'Published',
    jsonb_build_object(
      'previous_backup_records', v_backup_count,
      'month_label', v_month_label
    )
  )
  returning id into v_upload_id;

  update public.schedule_backups
  set upload_id = v_upload_id
  where id = v_backup_id;

  -- Save configured Leave meaning in plant_settings
  if coalesce(trim(p_leave_meaning), '') <> '' then
    update public.plant_settings
    set leave_meaning = trim(p_leave_meaning),
        shift_timings = jsonb_set(shift_timings, '{L}', to_jsonb(trim(p_leave_meaning))),
        updated_at = now()
    where id = 1;
  end if;

  -- Atomic UPSERT into shift_schedules (no duplicates, historical months untouched)
  insert into public.shift_schedules (
    employee_id, shift_date, shift_code, upload_id, updated_by, reason, updated_at
  )
  select
    s.employee_id,
    s.shift_date,
    s.shift_code,
    v_upload_id,
    coalesce(nullif(trim(p_uploaded_by), ''), 'Admin'),
    'Monthly schedule upload: ' || coalesce(nullif(trim(p_file_name), ''), 'upload'),
    now()
  from _staging_shifts s
  on conflict (employee_id, shift_date)
  do update set
    shift_code = excluded.shift_code,
    upload_id = excluded.upload_id,
    updated_by = excluded.updated_by,
    reason = excluded.reason,
    updated_at = now();

  -- Notify all employees that the monthly schedule has been updated
  insert into public.notifications (title, message, category, target_page, unread)
  values (
    v_month_label || ' schedule published',
    format(
      'Admin published %s schedule (%s employees, %s inserted, %s updated).',
      v_month_label, v_emp_count, v_inserted_count, v_updated_count
    ),
    'Roster',
    'roster',
    true
  );

  return jsonb_build_object(
    'upload_id', v_upload_id,
    'backup_id', v_backup_id,
    'target_year', p_target_year,
    'target_month', p_target_month,
    'month_label', v_month_label,
    'employee_count', v_emp_count,
    'records_inserted', v_inserted_count,
    'records_updated', v_updated_count,
    'records_total', v_total_records,
    'previous_backup_records', v_backup_count,
    'status', 'Published'
  );
end;
$$;

create or replace function public.admin_update_single_shift(
  p_employee_id text,
  p_shift_date date,
  p_new_shift text,
  p_reason text,
  p_updated_by text,
  p_admin_passcode text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp_name text;
  v_old_shift text;
  v_clean_new text;
begin
  perform private.assert_admin_passcode(p_admin_passcode);

  v_clean_new := upper(trim(p_new_shift));
  if v_clean_new not in ('A', 'B', 'C', 'G', 'OFF', 'L') then
    raise exception 'Invalid shift code: %', p_new_shift;
  end if;

  select name into v_emp_name
  from public.employees
  where employee_id = trim(p_employee_id);

  if v_emp_name is null then
    raise exception 'Employee ID % not found', p_employee_id;
  end if;

  select shift_code into v_old_shift
  from public.shift_schedules
  where employee_id = trim(p_employee_id)
    and shift_date = p_shift_date;

  insert into public.shift_schedules (
    employee_id, shift_date, shift_code, updated_by, reason, updated_at
  )
  values (
    trim(p_employee_id), p_shift_date, v_clean_new, coalesce(nullif(trim(p_updated_by), ''), 'Admin'), coalesce(trim(p_reason), ''), now()
  )
  on conflict (employee_id, shift_date)
  do update set
    shift_code = excluded.shift_code,
    updated_by = excluded.updated_by,
    reason = excluded.reason,
    updated_at = now();

  insert into public.shift_change_logs (
    employee_id, emp_name, shift_date, old_shift, new_shift, reason, updated_by
  )
  values (
    trim(p_employee_id), v_emp_name, p_shift_date, v_old_shift, v_clean_new, coalesce(nullif(trim(p_reason), ''), 'Manual shift override'), coalesce(nullif(trim(p_updated_by), ''), 'Admin')
  );

  insert into public.notifications (title, message, category, target_page, unread)
  values (
    'Employee shift updated',
    format('%s (%s) shift for %s updated from %s to %s.', v_emp_name, trim(p_employee_id), p_shift_date, coalesce(v_old_shift, 'Unassigned'), v_clean_new),
    'Shift Change',
    'roster',
    true
  );

  return jsonb_build_object(
    'employee_id', trim(p_employee_id),
    'shift_date', p_shift_date,
    'old_shift', v_old_shift,
    'new_shift', v_clean_new
  );
end;
$$;

create or replace function public.admin_upsert_employee(
  p_employee_id text,
  p_name text,
  p_designation text,
  p_phone text,
  p_department text,
  p_status text,
  p_unit text,
  p_email text,
  p_track text,
  p_sl_no integer,
  p_admin_passcode text
)
returns public.employees
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.employees;
begin
  perform private.assert_admin_passcode(p_admin_passcode);

  insert into public.employees (
    employee_id, sl_no, name, department, designation, status, phone, email, unit, track, updated_at
  )
  values (
    trim(p_employee_id),
    coalesce(p_sl_no, 1),
    trim(p_name),
    coalesce(nullif(trim(p_department), ''), 'UFM Mechanical'),
    trim(p_designation),
    case when p_status in ('Active', 'On Leave', 'Inactive') then p_status else 'Active' end,
    coalesce(trim(p_phone), ''),
    coalesce(trim(p_email), ''),
    coalesce(nullif(trim(p_unit), ''), 'UFM Plant'),
    case when p_track in ('rotational', 'general') then p_track else 'rotational' end,
    now()
  )
  on conflict (employee_id)
  do update set
    name = excluded.name,
    department = excluded.department,
    designation = excluded.designation,
    status = excluded.status,
    phone = excluded.phone,
    email = excluded.email,
    unit = excluded.unit,
    track = excluded.track,
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.admin_update_plant_settings(
  p_plant_name text,
  p_plant_code text,
  p_plant_location text,
  p_shift_timings jsonb,
  p_leave_meaning text,
  p_admin_prefs jsonb,
  p_admin_passcode text
)
returns public.plant_settings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.plant_settings;
begin
  perform private.assert_admin_passcode(p_admin_passcode);

  update public.plant_settings
  set
    plant_name = coalesce(nullif(trim(p_plant_name), ''), plant_name),
    plant_code = coalesce(nullif(trim(p_plant_code), ''), plant_code),
    plant_location = coalesce(nullif(trim(p_plant_location), ''), plant_location),
    shift_timings = coalesce(p_shift_timings, shift_timings),
    leave_meaning = coalesce(nullif(trim(p_leave_meaning), ''), leave_meaning),
    admin_prefs = coalesce(p_admin_prefs, admin_prefs),
    updated_at = now()
  where id = 1
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.mark_notification_read(p_notification_id bigint default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_notification_id is null then
    update public.notifications set unread = false where unread = true;
  else
    update public.notifications set unread = false where id = p_notification_id;
  end if;
end;
$$;

grant execute on function public.admin_verify_passcode(text) to anon, authenticated;
grant execute on function public.admin_update_passcode(text, text) to anon, authenticated;
grant execute on function public.publish_monthly_schedule(integer, integer, text, text, text, text, jsonb, text) to anon, authenticated;
grant execute on function public.admin_update_single_shift(text, date, text, text, text, text) to anon, authenticated;
grant execute on function public.admin_upsert_employee(text, text, text, text, text, text, text, text, text, integer, text) to anon, authenticated;
grant execute on function public.admin_update_plant_settings(text, text, text, jsonb, text, jsonb, text) to anon, authenticated;
grant execute on function public.mark_notification_read(bigint) to anon, authenticated;

-- ============================================================================
-- Realtime Publication Setup
-- ============================================================================

alter table public.employees replica identity full;
alter table public.shift_schedules replica identity full;
alter table public.schedule_uploads replica identity full;
alter table public.notifications replica identity full;
alter table public.shift_change_logs replica identity full;
alter table public.plant_settings replica identity full;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'employees',
    'shift_schedules',
    'schedule_uploads',
    'notifications',
    'shift_change_logs',
    'plant_settings'
  ] loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end $$;
