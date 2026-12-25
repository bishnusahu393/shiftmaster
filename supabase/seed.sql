-- ============================================================================
-- SHIFT MASTER — Seed Data (19 Shyam Metalics, UFM Employees + Dec 2026 Roster)
-- ============================================================================

insert into public.employees (
  employee_id, sl_no, name, department, designation, status, phone, email, unit, joined_date, track, pattern_offset
)
values
  ('200167', 1,  'Himadri Sarkar',  'UFM Mechanical', 'Assistant Manager', 'Active',   '9831283677', 'himadri.sarkar@shyammetalics.demo',  'UFM Plant',     '2018-04-10', 'general',    0),
  ('200094', 2,  'Amit Sharma',     'UFM Mechanical', 'Senior Engineer',   'On Leave', '9907456166', 'amit.sharma@shyammetalics.demo',     'UFM Plant',     '2019-06-15', 'rotational', 1),
  ('200137', 3,  'Sumohit Rawal',   'UFM Mechanical', 'Engineer',          'Active',   '8529592544', 'sumohit.rawal@shyammetalics.demo',   'UFM Plant',     '2021-01-20', 'rotational', 2),
  ('200042', 4,  'Bishnu Sahu',     'UFM Mechanical', 'Senior Engineer',   'Active',   '9861640864', 'bishnu.sahu@shyammetalics.demo',     'UFM Plant',     '2020-07-01', 'rotational', 3),
  ('200203', 5,  'Aditya Giri',     'UFM Mechanical', 'GET',               'Active',   '9437525091', 'aditya.giri@shyammetalics.demo',     'UFM Plant',     '2024-07-08', 'rotational', 4),
  ('200141', 6,  'Sunil Marandi',   'UFM Mechanical', 'Senior Engineer',   'Active',   '9110281364', 'sunil.marandi@shyammetalics.demo',   'UFM Plant',     '2019-11-04', 'general',    0),
  ('200205', 7,  'Bikash Das',      'UFM Mechanical', 'GET',               'Active',   '9668812031', 'bikash.das@shyammetalics.demo',      'UFM Plant',     '2024-07-08', 'general',    0),
  ('200122', 8,  'Raman Kumar',     'UFM Mechanical', 'Supervisor',        'Active',   '8815832891', 'raman.kumar@shyammetalics.demo',     'UFM Plant',     '2018-08-19', 'general',    1),
  ('200130', 9,  'Anup Chaubey',    'UFM Mechanical', 'Supervisor',        'Active',   '8334801053', 'anup.chaubey@shyammetalics.demo',    'UFM Plant',     '2019-02-11', 'general',    0),
  ('200126', 10, 'Sushil Dubey',    'UFM Mechanical', 'Supervisor',        'Active',   '6290432036', 'sushil.dubey@shyammetalics.demo',    'UFM Plant',     '2018-12-03', 'general',    0),
  ('200303', 11, 'Manas Das',       'UFM Mechanical', 'Fitter',            'Active',   '',           'manas.das@shyammetalics.demo',       'UFM Workshop',  '2022-03-14', 'general',    1),
  ('200316', 12, 'Rakesh Kumar',    'UFM Mechanical', 'Fitter',            'Active',   '',           'rakesh.kumar@shyammetalics.demo',    'UFM Workshop',  '2022-09-21', 'general',    2),
  ('200139', 13, 'Sonu Kumar',      'UFM Mechanical', 'Fitter',            'Active',   '',           'sonu.kumar@shyammetalics.demo',      'UFM Workshop',  '2020-05-18', 'rotational', 2),
  ('200123', 14, 'Lokesh Bagde',    'UFM Mechanical', 'Fitter',            'Active',   '',           'lokesh.bagde@shyammetalics.demo',    'UFM Workshop',  '2019-07-25', 'rotational', 3),
  ('200138', 15, 'Brijesh Chaubey', 'UFM Mechanical', 'Fitter',            'Active',   '',           'brijesh.chaubey@shyammetalics.demo', 'UFM Workshop',  '2020-04-06', 'rotational', 0),
  ('200027', 16, 'Deepak Bagarti',  'UFM Mechanical', 'DET',               'Active',   '',           'deepak.bagarti@shyammetalics.demo',  'UFM Plant',     '2021-08-09', 'rotational', 1),
  ('200061', 17, 'Bivek',           'UFM Mechanical', 'ITI',               'On Leave', '',           'bivek@shyammetalics.demo',           'UFM Plant',     '2020-10-12', 'rotational', 2),
  ('200057', 18, 'Chandrashkar',    'UFM Mechanical', 'ITI',               'Active',   '',           'chandrashkar@shyammetalics.demo',    'UFM Plant',     '2019-09-16', 'rotational', 3),
  ('200229', 19, 'Naresh Sahu',     'UFM Mechanical', 'DET',               'Active',   '773590382',  'naresh.sahu@shyammetalics.demo',     'UFM Plant',     '2023-01-30', 'rotational', 4)
on conflict (employee_id) do update set
  sl_no = excluded.sl_no,
  name = excluded.name,
  department = excluded.department,
  designation = excluded.designation,
  status = excluded.status,
  phone = excluded.phone,
  email = excluded.email,
  unit = excluded.unit,
  joined_date = excluded.joined_date,
  track = excluded.track,
  pattern_offset = excluded.pattern_offset,
  updated_at = now();

-- Publish December 2026 baseline roster via the same atomic function (if no uploads exist yet)
do $$
declare
  v_records jsonb;
begin
  if not exists (select 1 from public.schedule_uploads where target_year = 2026 and target_month = 12) then
    with raw_matrix(emp_id, codes) as (
      values
        ('200167', array['G','G','A','A','G','OFF','G','G','G','G','G','G','OFF','G','G','G','G','A','A','OFF','G','G','G','G','A','A','OFF','L','L','L','L']),
        ('200094', array['C','C','OFF','B','B','B','B','B','B','OFF','A','A','A','A','A','A','OFF','L','L','L','L','L','L','OFF','L','L','L','L','L','L','L']),
        ('200137', array['B','B','B','OFF','G','A','A','A','A','A','OFF','B','C','C','C','C','C','OFF','B','B','B','B','B','B','OFF','B','G','A','A','A','A']),
        ('200042', array['A','A','C','OFF','A','C','C','C','C','C','C','OFF','B','B','B','B','B','B','OFF','A','A','A','A','A','B','OFF','C','C','C','C','C']),
        ('200203', array['L','L','L','C','C','OFF','G','G','G','B','B','C','OFF','G','G','G','A','C','C','OFF','C','C','C','C','C','C','OFF','B','B','B','B']),
        ('200141', array['G','G','G','G','G','OFF','G','G','G','G','G','G','OFF','G','G','G','G','G','G','OFF','G','G','G','G','G','G','OFF','G','G','G','G']),
        ('200205', array['G','G','G','G','G','OFF','G','G','G','G','G','G','OFF','G','G','G','G','G','G','OFF','G','G','G','G','G','G','OFF','G','G','G','G']),
        ('200122', array['C','C','C','C','C','OFF','G','G','G','G','B','B','OFF','G','G','G','G','G','G','OFF','G','G','G','G','C','C','OFF','G','G','G','G']),
        ('200130', array['G','G','G','G','G','OFF','G','G','G','G','G','G','OFF','G','G','G','G','G','G','OFF','G','G','G','G','G','G','OFF','G','G','G','G']),
        ('200126', array['L','G','G','G','OFF','G','G','G','G','G','G','OFF','G','G','G','G','G','G','OFF','G','G','G','G','G','G','OFF','G','G','G','G','G']),
        ('200303', array['OFF','G','G','G','G','C','OFF','B','G','G','G','G','G','G','OFF','G','G','G','G','C','OFF','G','G','G','G','G','C','OFF','B','G','G']),
        ('200316', array['A','A','G','G','B','B','B','OFF','B','B','G','G','B','OFF','G','G','G','A','A','A','G','OFF','G','B','G','G','B','B','OFF','B','G']),
        ('200139', array['L','L','L','OFF','L','L','L','L','L','B','OFF','A','A','A','A','A','A','OFF','C','C','C','C','C','C','OFF','B','B','B','B','B','B']),
        ('200123', array['B','B','B','B','OFF','A','A','A','A','A','A','OFF','C','C','C','C','C','C','OFF','B','B','B','B','B','B','OFF','A','A','A','A','A']),
        ('200138', array['G','A','A','A','A','OFF','C','C','C','C','C','C','OFF','B','B','B','B','B','B','OFF','A','A','A','A','A','A','OFF','C','C','C','C']),
        ('200027', array['B','G','OFF','A','G','G','A','G','B','OFF','B','C','C','C','C','C','OFF','A','A','A','C','C','C','OFF','A','A','A','A','C','C','C']),
        ('200061', array['C','C','C','OFF','C','C','C','C','C','C','C','OFF','A','A','A','A','C','OFF','B','B','B','A','A','L','OFF','L','L','L','L','L','B']),
        ('200057', array['A','B','A','B','A','A','OFF','A','A','L','L','B','B','OFF','B','B','B','C','C','C','OFF','B','B','C','C','C','C','OFF','A','A','A']),
        ('200229', array['OFF','A','B','C','B','B','B','B','OFF','A','A','A','G','B','OFF','G','A','B','G','G','A','OFF','G','A','B','B','B','C','OFF','G','G'])
    )
    select jsonb_agg(
      jsonb_build_object(
        'employee_id', m.emp_id,
        'shift_date', (date '2026-12-01' + (d.idx - 1)::integer)::text,
        'shift_code', d.code
      )
    )
    into v_records
    from raw_matrix m
    cross join lateral unnest(m.codes) with ordinality as d(code, idx);

    perform public.publish_monthly_schedule(
      2026,
      12,
      'ShyamMetalics_UFM_Dec2026_Baseline.xlsx',
      'excel',
      'System Seed',
      'Approved Leave',
      v_records,
      '1234'
    );
  end if;
end $$;

insert into public.shift_change_logs (employee_id, emp_name, shift_date, old_shift, new_shift, reason, updated_by)
select '200094', 'Amit Sharma', date '2026-12-25', 'A', 'L', 'Approved planned leave', 'Admin (Seed)'
where not exists (select 1 from public.shift_change_logs);
