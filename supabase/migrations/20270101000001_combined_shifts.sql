-- ============================================================================
-- SHIFT MASTER — Combined / Double Shift Support Migration
-- Stores canonical combined shift_code (e.g. 'A+B') with unique (employee_id, shift_date)
-- and exposes shift_components text[] for component-level reporting & queries.
-- Safe & non-destructive: preserves all existing single-shift records and backups.
-- ============================================================================

-- 1. Pure immutable helpers for shift normalization, splitting, and validation
create or replace function public.split_shift_components(p_code text)
returns text[]
language sql
immutable
strict
set search_path = ''
as $$
  select coalesce(
    array(
      select upper(btrim(part))
      from unnest(string_to_array(btrim(p_code), '+')) as part
    ),
    '{}'::text[]
  );
$$;

create or replace function public.normalize_shift_code(p_code text)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  select array_to_string(public.split_shift_components(p_code), '+');
$$;

create or replace function public.is_valid_shift_code(p_code text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_parts text[];
  v_len integer;
  v_distinct_len integer;
begin
  if p_code is null or btrim(p_code) = '' then
    return false;
  end if;

  v_parts := public.split_shift_components(p_code);
  v_len := coalesce(array_length(v_parts, 1), 0);

  if v_len = 0 then
    return false;
  end if;

  -- Disallow empty segments like 'A+' or 'A++B'
  if '' = any(v_parts) then
    return false;
  end if;

  if v_len = 1 then
    return v_parts[1] in ('A', 'B', 'C', 'G', 'OFF', 'L');
  end if;

  -- Combined shifts: all components must be distinct working shifts (A, B, C, G)
  if exists (
    select 1
    from unnest(v_parts) as p
    where p not in ('A', 'B', 'C', 'G')
  ) then
    return false;
  end if;

  select count(distinct p) into v_distinct_len
  from unnest(v_parts) as p;

  return v_distinct_len = v_len;
end;
$$;

-- 2. Safely update check constraints on shift_schedules and shift_change_logs
do $$
declare
  v_con text;
begin
  for v_con in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'shift_schedules'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%shift_code%'
  loop
    execute format('alter table public.shift_schedules drop constraint if exists %I', v_con);
  end loop;

  for v_con in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'shift_change_logs'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%new_shift%'
  loop
    execute format('alter table public.shift_change_logs drop constraint if exists %I', v_con);
  end loop;
end $$;

alter table public.shift_schedules
  add constraint shift_schedules_shift_code_check
  check (public.is_valid_shift_code(shift_code));

alter table public.shift_change_logs
  add constraint shift_change_logs_new_shift_check
  check (public.is_valid_shift_code(new_shift));

-- 3. Add stored generated array column for individual shift components
alter table public.shift_schedules
  add column if not exists shift_components text[]
  generated always as (public.split_shift_components(shift_code)) stored;

create index if not exists shift_schedules_components_gin_idx
  on public.shift_schedules using gin (shift_components);

-- 4. Update transactional monthly publish RPC to validate & store combined shifts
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

  create temp table if not exists _staging_shifts (
    employee_id text not null,
    shift_date date not null,
    shift_code text not null
  ) on commit drop;
  truncate table _staging_shifts;

  insert into _staging_shifts (employee_id, shift_date, shift_code)
  select
    btrim(r->>'employee_id'),
    (r->>'shift_date')::date,
    public.normalize_shift_code(r->>'shift_code')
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

  -- Check single & combined shift codes
  select string_agg(distinct shift_code, ', ') into v_invalid_codes
  from _staging_shifts
  where not public.is_valid_shift_code(shift_code);
  if v_invalid_codes is not null then
    raise exception 'Invalid or disallowed shift code(s) found: %', v_invalid_codes;
  end if;

  -- Check employee matching against public.employees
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
    p_target_year, p_target_month, v_backup_count, v_backup_snapshot, coalesce(nullif(btrim(p_uploaded_by), ''), 'Admin')
  )
  returning id into v_backup_id;

  select count(*) into v_total_records from _staging_shifts;
  select count(distinct employee_id) into v_emp_count from _staging_shifts;

  select count(*) into v_existing_count
  from _staging_shifts s
  join public.shift_schedules ss
    on ss.employee_id = s.employee_id
   and ss.shift_date = s.shift_date;

  v_updated_count := v_existing_count;
  v_inserted_count := v_total_records - v_existing_count;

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
    coalesce(nullif(btrim(p_file_name), ''), 'schedule_upload'),
    case when p_source_type in ('excel', 'csv', 'paste', 'sample') then p_source_type else 'excel' end,
    coalesce(nullif(btrim(p_uploaded_by), ''), 'Admin'),
    v_emp_count,
    v_inserted_count,
    v_updated_count,
    v_total_records,
    coalesce(nullif(btrim(p_leave_meaning), ''), 'Approved Leave'),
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

  if coalesce(btrim(p_leave_meaning), '') <> '' then
    update public.plant_settings
    set leave_meaning = btrim(p_leave_meaning),
        shift_timings = jsonb_set(shift_timings, '{L}', to_jsonb(btrim(p_leave_meaning))),
        updated_at = now()
    where id = 1;
  end if;

  insert into public.shift_schedules (
    employee_id, shift_date, shift_code, upload_id, updated_by, reason, updated_at
  )
  select
    s.employee_id,
    s.shift_date,
    s.shift_code,
    v_upload_id,
    coalesce(nullif(btrim(p_uploaded_by), ''), 'Admin'),
    'Monthly schedule upload: ' || coalesce(nullif(btrim(p_file_name), ''), 'upload'),
    now()
  from _staging_shifts s
  on conflict (employee_id, shift_date)
  do update set
    shift_code = excluded.shift_code,
    upload_id = excluded.upload_id,
    updated_by = excluded.updated_by,
    reason = excluded.reason,
    updated_at = now();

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

-- 5. Update single-shift override RPC to accept combined shifts (e.g. A+B)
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

  v_clean_new := public.normalize_shift_code(p_new_shift);
  if not public.is_valid_shift_code(v_clean_new) then
    raise exception 'Invalid or disallowed shift code: %', p_new_shift;
  end if;

  select name into v_emp_name
  from public.employees
  where employee_id = btrim(p_employee_id);

  if v_emp_name is null then
    raise exception 'Employee ID % not found', p_employee_id;
  end if;

  select shift_code into v_old_shift
  from public.shift_schedules
  where employee_id = btrim(p_employee_id)
    and shift_date = p_shift_date;

  insert into public.shift_schedules (
    employee_id, shift_date, shift_code, updated_by, reason, updated_at
  )
  values (
    btrim(p_employee_id), p_shift_date, v_clean_new, coalesce(nullif(btrim(p_updated_by), ''), 'Admin'), coalesce(btrim(p_reason), ''), now()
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
    btrim(p_employee_id), v_emp_name, p_shift_date, v_old_shift, v_clean_new, coalesce(nullif(btrim(p_reason), ''), 'Manual shift override'), coalesce(nullif(btrim(p_updated_by), ''), 'Admin')
  );

  insert into public.notifications (title, message, category, target_page, unread)
  values (
    'Employee shift updated',
    format('%s (%s) shift for %s updated from %s to %s.', v_emp_name, btrim(p_employee_id), p_shift_date, coalesce(v_old_shift, 'Unassigned'), v_clean_new),
    'Shift Change',
    'roster',
    true
  );

  return jsonb_build_object(
    'employee_id', btrim(p_employee_id),
    'shift_date', p_shift_date,
    'old_shift', v_old_shift,
    'new_shift', v_clean_new
  );
end;
$$;
