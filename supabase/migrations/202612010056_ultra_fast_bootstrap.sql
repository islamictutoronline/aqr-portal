-- Migrasi 56: permulaan portal 1 permintaan (load_portal_bootstrap) dan pengecilan payload
-- load_portal_data (buang sesi scheduled kosong jauh ke hadapan, sesi dibatalkan, ulasan ditarik
-- balik, jadual tidak digunakan, serta snapshot laporan lama > 2 bulan yang boleh dimuat bila perlu).
-- Boleh dijalankan semula.

-- Indeks tambahan untuk tapisan pantas sesi selesai dan komen aktif.
create index if not exists class_sessions_org_status_idx on public.class_sessions(organization_id, status, starts_at);
create index if not exists comments_org_status_idx on public.generated_parent_comments(organization_id, status);

-- 1) load_portal_data dikecilkan: hanya rekod yang benar-benar digunakan dalam UI.
create or replace function private.load_portal_data(org uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 uid uuid := auth.uid();
 is_admin boolean;
 is_tutor boolean;
 v_staff uuid;
 v_today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
 v_snap_cutoff text := to_char((now() at time zone 'Asia/Kuala_Lumpur') - interval '2 months', 'YYYY-MM');
 v_read_classes uuid[] := '{}';
 v_manage_classes uuid[] := '{}';
 v_students uuid[] := '{}';
 v_skill_students uuid[] := '{}';
 v_write_sessions uuid[] := '{}';
 v_read_sessions uuid[] := '{}';
 v_guardians uuid[] := '{}';
 v_invoices uuid[] := '{}';
 v_payments uuid[] := '{}';
 part_a jsonb;
 part_b jsonb;
begin
 if uid is null then
  raise exception 'Akses tidak dibenarkan' using errcode='42501';
 end if;

 is_admin := private.has_role(org, array['owner','admin']);
 if is_admin then
  part_a := jsonb_build_object(
   'monthly_student_reports', coalesce((
    select jsonb_agg(jsonb_build_object(
     'id',id,'student_id',student_id,'period',period,'status',status,
     'snapshot', case when period >= v_snap_cutoff then snapshot else null end,
     'approved_at',approved_at,'created_at',created_at
    ) order by created_at)
    from public.monthly_student_reports where organization_id=org
   ), '[]'::jsonb),
   'monthly_tutor_remarks', coalesce((select jsonb_agg(jsonb_build_object('id',id,'student_id',student_id,'period',period,'remark',remark,'updated_at',updated_at) order by created_at) from public.monthly_tutor_remarks where organization_id=org), '[]'::jsonb),
   'report_deliveries', coalesce((select jsonb_agg(jsonb_build_object('id',id,'report_id',report_id,'guardian_id',guardian_id,'status',status,'note',note,'updated_at',updated_at,'created_at',created_at) order by created_at) from public.report_deliveries where organization_id=org), '[]'::jsonb),
   'program_fee_rates', coalesce((select jsonb_agg(jsonb_build_object('id',id,'program_code',program_code,'duration_minutes',duration_minutes,'amount_sen',amount_sen,'effective_from',effective_from,'effective_to',effective_to) order by created_at) from public.program_fee_rates where organization_id=org), '[]'::jsonb),
   'class_rate_overrides', coalesce((select jsonb_agg(jsonb_build_object('id',id,'class_id',class_id,'fee_sen',fee_sen,'allowance_sen',allowance_sen,'effective_from',effective_from,'created_at',created_at) order by created_at) from public.class_rate_overrides where organization_id=org), '[]'::jsonb),
   'tutor_rate_overrides', coalesce((select jsonb_agg(jsonb_build_object('id',id,'staff_id',staff_id,'adjustment_sen',adjustment_sen,'effective_from',effective_from,'created_at',created_at) order by created_at) from public.tutor_rate_overrides where organization_id=org), '[]'::jsonb),
   'tutor_payment_details', coalesce((select jsonb_agg(jsonb_build_object('id',id,'staff_id',staff_id,'job_title',job_title,'department',department,'bank_name',bank_name,'account_holder',account_holder,'account_number',account_number) order by created_at) from public.tutor_payment_details where organization_id=org), '[]'::jsonb),
   'tutor_month_payments', coalesce((select jsonb_agg(jsonb_build_object('id',id,'staff_id',staff_id,'period',period,'amount_sen',amount_sen,'sessions',sessions,'paid_on',paid_on,'reference',reference,'status',status,'void_reason',void_reason,'created_at',created_at) order by created_at) from public.tutor_month_payments where organization_id=org), '[]'::jsonb),
   'tutor_month_closures', coalesce((select jsonb_agg(jsonb_build_object('id',id,'staff_id',staff_id,'period',period,'sessions',sessions,'closed_at',closed_at) order by created_at) from public.tutor_month_closures where organization_id=org), '[]'::jsonb),
   'session_credits', coalesce((select jsonb_agg(jsonb_build_object('id',id,'guardian_id',guardian_id,'student_id',student_id,'period',period,'sessions',sessions,'unit_price_sen',unit_price_sen,'payment_id',payment_id,'class_id',class_id,'created_at',created_at) order by created_at) from public.session_credits where organization_id=org), '[]'::jsonb),
   'session_credit_uses', coalesce((select jsonb_agg(jsonb_build_object('id',id,'guardian_id',guardian_id,'student_id',student_id,'period',period,'sessions',sessions,'updated_at',updated_at) order by created_at) from public.session_credit_uses where organization_id=org), '[]'::jsonb),
   'payment_sessions', coalesce((select jsonb_agg(jsonb_build_object('id',id,'payment_id',payment_id,'invoice_id',invoice_id,'student_id',student_id,'sessions',sessions,'amount_sen',amount_sen) order by created_at) from public.payment_sessions where organization_id=org), '[]'::jsonb),
   'tutor_applications', coalesce((select jsonb_agg(jsonb_build_object('id',id,'display_name',display_name,'status',status,'created_at',created_at) order by created_at) from public.tutor_applications where organization_id=org), '[]'::jsonb),
   'student_guardians', coalesce((select jsonb_agg(jsonb_build_object('id',id,'student_id',student_id,'guardian_id',guardian_id,'portal_allowed',portal_allowed,'is_billing_contact',is_billing_contact) order by created_at) from public.student_guardians where organization_id=org), '[]'::jsonb),
   'organizations', coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'phone',phone,'address',address,'logo_path',logo_path) order by created_at) from public.organizations where id=org), '[]'::jsonb),
   'branches', '[]'::jsonb,
   'students', coalesce((select jsonb_agg(jsonb_build_object('id',id,'full_name',full_name,'preferred_name',preferred_name,'status',status,'registration_date',registration_date) order by created_at) from public.students where organization_id=org), '[]'::jsonb),
   'guardians', coalesce((select jsonb_agg(jsonb_build_object('id',id,'full_name',full_name,'email',email,'phone',phone,'active',active) order by created_at) from public.guardians where organization_id=org), '[]'::jsonb),
   'staff_profiles', coalesce((select jsonb_agg(jsonb_build_object('id',id,'display_name',display_name,'active',active,'role',role)) from private.staff_directory_v2(org)), '[]'::jsonb),
   'subjects', coalesce((select jsonb_agg(jsonb_build_object('id',id,'slug',slug,'name',name) order by created_at) from public.subjects where organization_id=org), '[]'::jsonb),
   'programs', coalesce((select jsonb_agg(jsonb_build_object('id',id,'subject_id',subject_id,'code',code,'name',name,'curriculum_version',curriculum_version) order by created_at) from public.programs where organization_id=org), '[]'::jsonb),
   'curriculum_units', coalesce((select jsonb_agg(jsonb_build_object('id',id,'program_id',program_id,'code',code,'name',name,'outcome',outcome,'sort_order',sort_order) order by created_at) from public.curriculum_units where organization_id=org), '[]'::jsonb),
   'classes', coalesce((select jsonb_agg(jsonb_build_object('id',id,'program_id',program_id,'name',name,'mode',mode,'delivery',delivery,'max_capacity',max_capacity,'venue',venue,'active',active,'flexible',flexible,'sessions_per_month',sessions_per_month,'created_at',created_at) order by created_at) from public.classes where organization_id=org), '[]'::jsonb),
   'class_tutors', coalesce((select jsonb_agg(jsonb_build_object('id',id,'class_id',class_id,'staff_id',staff_id,'starts_on',starts_on,'ends_on',ends_on) order by created_at) from public.class_tutors where organization_id=org), '[]'::jsonb)
  );
  part_b := jsonb_build_object(
   'class_schedules', coalesce((select jsonb_agg(jsonb_build_object('id',id,'class_id',class_id,'day_of_week',day_of_week,'start_time',start_time,'duration_minutes',duration_minutes,'effective_from',effective_from,'effective_to',effective_to) order by created_at) from public.class_schedules where organization_id=org), '[]'::jsonb),
   'enrollments', coalesce((select jsonb_agg(jsonb_build_object('id',id,'student_id',student_id,'class_id',class_id,'starts_on',starts_on,'ends_on',ends_on,'status',status,'planned_quota',planned_quota) order by created_at) from public.enrollments where organization_id=org), '[]'::jsonb),
   'class_sessions', coalesce((
    select jsonb_agg(jsonb_build_object('id',s.id,'class_id',s.class_id,'tutor_id',s.tutor_id,'starts_at',s.starts_at,'ends_at',s.ends_at,'status',s.status,'review_status',s.review_status,'topic',s.topic,'verified_by',s.verified_by,'approved_by',s.approved_by,'extra',s.extra) order by s.created_at)
    from public.class_sessions s
    where s.organization_id=org
     and (
      s.status='completed'
      or (s.status='scheduled' and (
       s.updated_at >= now() - interval '3 days'
       or (s.starts_at >= now() - interval '35 days' and s.starts_at <= now() + interval '14 days')
      ))
      or exists (select 1 from public.attendance a where a.organization_id=org and a.session_id=s.id)
     )
   ), '[]'::jsonb),
   'attendance', coalesce((select jsonb_agg(jsonb_build_object('id',id,'session_id',session_id,'student_id',student_id,'status',status,'reason',reason,'reading',reading) order by created_at) from public.attendance where organization_id=org), '[]'::jsonb),
   'generated_parent_comments', coalesce((select jsonb_agg(jsonb_build_object('id',id,'session_id',session_id,'student_id',student_id,'selections',selections,'template_version',template_version,'text',text,'status',status,'published_at',published_at,'created_at',created_at) order by created_at) from public.generated_parent_comments where organization_id=org and status<>'retracted'), '[]'::jsonb),
   'student_progress', coalesce((select jsonb_agg(jsonb_build_object('id',id,'student_id',student_id,'session_id',session_id,'mastery',mastery,'parent_notes',parent_notes,'published_at',published_at) order by created_at) from public.student_progress where organization_id=org), '[]'::jsonb),
   'student_skill_levels', coalesce((select jsonb_agg(jsonb_build_object('id',id,'student_id',student_id,'curriculum_unit_id',curriculum_unit_id,'mastery',mastery) order by created_at) from public.student_skill_levels where organization_id=org), '[]'::jsonb),
   'assessment_options', coalesce((select jsonb_agg(jsonb_build_object('id',id,'subject_id',subject_id,'group_code',group_code,'code',code,'label',label,'active',active,'rubric_version',rubric_version) order by created_at) from public.assessment_options where organization_id=org), '[]'::jsonb),
   'fee_plans', '[]'::jsonb,
   'fee_assignments', '[]'::jsonb,
   'invoices', coalesce((select jsonb_agg(jsonb_build_object('id',id,'guardian_id',guardian_id,'number',number,'issued_on',issued_on,'due_on',due_on,'period',period,'total_sen',total_sen,'status',status) order by created_at) from public.invoices where organization_id=org), '[]'::jsonb),
   'invoice_items', coalesce((select jsonb_agg(jsonb_build_object('id',id,'invoice_id',invoice_id,'student_id',student_id,'description',description,'quantity',quantity,'unit_price_sen',unit_price_sen,'discount_sen',discount_sen,'total_sen',total_sen) order by created_at) from public.invoice_items where organization_id=org), '[]'::jsonb),
   'payments', coalesce((select jsonb_agg(jsonb_build_object('id',id,'guardian_id',guardian_id,'paid_on',paid_on,'method',method,'amount_sen',amount_sen,'reference',reference,'status',status,'verified_by',verified_by) order by created_at) from public.payments where organization_id=org), '[]'::jsonb),
   'payment_allocations', coalesce((select jsonb_agg(jsonb_build_object('id',id,'payment_id',payment_id,'invoice_id',invoice_id,'amount_sen',amount_sen) order by created_at) from public.payment_allocations where organization_id=org), '[]'::jsonb),
   'payment_evidence', '[]'::jsonb,
   'receipts', coalesce((select jsonb_agg(jsonb_build_object('id',id,'payment_id',payment_id,'number',number,'details',details,'status',status) order by created_at) from public.receipts where organization_id=org), '[]'::jsonb),
   'tutor_allowance_rates', coalesce((select jsonb_agg(jsonb_build_object('id',id,'program_code',program_code,'duration_minutes',duration_minutes,'amount_sen',amount_sen,'effective_from',effective_from,'effective_to',effective_to,'source',source) order by created_at) from public.tutor_allowance_rates where organization_id=org), '[]'::jsonb),
   'tutor_allowance_entries', coalesce((select jsonb_agg(jsonb_build_object('id',id,'session_id',session_id,'tutor_id',tutor_id,'rate_snapshot_sen',rate_snapshot_sen,'amount_sen',amount_sen,'status',status,'verified_by',verified_by,'approved_by',approved_by,'batch_id',batch_id) order by created_at) from public.tutor_allowance_entries where organization_id=org), '[]'::jsonb),
   'tutor_payout_batches', coalesce((select jsonb_agg(jsonb_build_object('id',id,'period',period,'status',status,'total_sen',total_sen,'maker_id',maker_id,'checker_id',checker_id,'reference',reference) order by created_at) from public.tutor_payout_batches where organization_id=org), '[]'::jsonb),
   'tutor_payouts', coalesce((select jsonb_agg(jsonb_build_object('id',id,'batch_id',batch_id,'tutor_id',tutor_id,'amount_sen',amount_sen,'reference',reference,'paid_at',paid_at) order by created_at) from public.tutor_payouts where organization_id=org), '[]'::jsonb),
   'tutor_adjustments', coalesce((select jsonb_agg(jsonb_build_object('id',id,'tutor_id',tutor_id,'entry_id',entry_id,'amount_sen',amount_sen,'reason',reason,'maker_id',maker_id,'checker_id',checker_id,'created_at',created_at,'paid_at',paid_at,'payment_reference',payment_reference) order by created_at) from public.tutor_adjustments where organization_id=org), '[]'::jsonb),
   'export_jobs', coalesce((select jsonb_agg(jsonb_build_object('id',id,'report_type',report_type,'filters',filters,'status',status,'row_count',row_count,'created_at',created_at,'spreadsheet_url',spreadsheet_url) order by created_at) from public.export_jobs where organization_id=org and requester_id=uid), '[]'::jsonb),
   'private_import_rows', coalesce((select jsonb_agg(jsonb_build_object('id',id,'reported_name',reported_name,'note',note,'program_code',program_code,'duration_minutes',duration_minutes,'reported_date',reported_date,'planned_quota',planned_quota,'status',status,'student_id',student_id,'session_id',session_id) order by created_at) from public.private_import_rows where organization_id=org and status='needs_review'), '[]'::jsonb),
   'private_import_batches', '[]'::jsonb
  );
  return part_a || part_b;
 end if;

 is_tutor := private.has_role(org, array['tutor']);
 if is_tutor then
  v_staff := private.staff_id();
  select coalesce(array_agg(distinct t.class_id), '{}') into v_read_classes
   from public.class_tutors t
   where t.organization_id=org and t.staff_id=v_staff and (t.ends_on is null or t.ends_on>=v_today);
  select coalesce(array_agg(distinct t.class_id), '{}') into v_manage_classes
   from public.class_tutors t
   where t.organization_id=org and t.staff_id=v_staff and t.ends_on is null;
  select coalesce(array_agg(distinct e.student_id), '{}') into v_students
   from public.enrollments e
   where e.organization_id=org and e.status='active' and e.class_id=any(v_read_classes);
  select coalesce(array_agg(distinct e.student_id), '{}') into v_skill_students
   from public.enrollments e
   where e.organization_id=org and e.class_id=any(v_read_classes);
  select coalesce(array_agg(distinct sg.guardian_id), '{}') into v_guardians
   from public.student_guardians sg
   where sg.organization_id=org and sg.student_id=any(v_students);
  select coalesce(array_agg(distinct s.id), '{}') into v_write_sessions
   from public.class_sessions s
   join public.class_tutors t on t.organization_id=s.organization_id and t.class_id=s.class_id and t.staff_id=v_staff
   where s.organization_id=org
    and (
     s.status='completed'
     or (s.status='scheduled' and (
      s.updated_at >= now() - interval '3 days'
      or (s.starts_at >= now() - interval '35 days' and s.starts_at <= now() + interval '14 days')
     ))
     or exists (select 1 from public.attendance a where a.organization_id=org and a.session_id=s.id)
    )
    and t.starts_on<=(s.starts_at at time zone 'Asia/Kuala_Lumpur')::date
    and (t.ends_on is null or t.ends_on>=(s.starts_at at time zone 'Asia/Kuala_Lumpur')::date);
  select coalesce(array_agg(distinct s.id), '{}') into v_read_sessions
   from public.class_sessions s
   where s.organization_id=org
    and (s.class_id=any(v_read_classes) or s.id=any(v_write_sessions))
    and (
     s.status='completed'
     or (s.status='scheduled' and (
      s.updated_at >= now() - interval '3 days'
      or (s.starts_at >= now() - interval '35 days' and s.starts_at <= now() + interval '14 days')
     ))
     or exists (select 1 from public.attendance a where a.organization_id=org and a.session_id=s.id)
    );

  part_a := jsonb_build_object(
   'monthly_student_reports', '[]'::jsonb,
   'monthly_tutor_remarks', coalesce((select jsonb_agg(jsonb_build_object('id',id,'student_id',student_id,'period',period,'remark',remark,'updated_at',updated_at) order by created_at) from public.monthly_tutor_remarks where organization_id=org and student_id=any(v_students)), '[]'::jsonb),
   'report_deliveries', '[]'::jsonb,
   'program_fee_rates', '[]'::jsonb,
   'class_rate_overrides', coalesce((select jsonb_agg(jsonb_build_object('id',id,'class_id',class_id,'fee_sen',fee_sen,'allowance_sen',allowance_sen,'effective_from',effective_from,'created_at',created_at) order by created_at) from public.class_rate_overrides where organization_id=org and class_id=any(v_manage_classes)), '[]'::jsonb),
   'tutor_rate_overrides', coalesce((select jsonb_agg(jsonb_build_object('id',id,'staff_id',staff_id,'adjustment_sen',adjustment_sen,'effective_from',effective_from,'created_at',created_at) order by created_at) from public.tutor_rate_overrides where organization_id=org and staff_id=v_staff), '[]'::jsonb),
   'tutor_payment_details', coalesce((select jsonb_agg(jsonb_build_object('id',id,'staff_id',staff_id,'job_title',job_title,'department',department,'bank_name',bank_name,'account_holder',account_holder,'account_number',account_number) order by created_at) from public.tutor_payment_details where organization_id=org and staff_id=v_staff), '[]'::jsonb),
   'tutor_month_payments', coalesce((select jsonb_agg(jsonb_build_object('id',id,'staff_id',staff_id,'period',period,'amount_sen',amount_sen,'sessions',sessions,'paid_on',paid_on,'reference',reference,'status',status,'void_reason',void_reason,'created_at',created_at) order by created_at) from public.tutor_month_payments where organization_id=org and staff_id=v_staff), '[]'::jsonb),
   'tutor_month_closures', coalesce((select jsonb_agg(jsonb_build_object('id',id,'staff_id',staff_id,'period',period,'sessions',sessions,'closed_at',closed_at) order by created_at) from public.tutor_month_closures where organization_id=org and staff_id=v_staff), '[]'::jsonb),
   'session_credits', '[]'::jsonb,
   'session_credit_uses', '[]'::jsonb,
   'payment_sessions', '[]'::jsonb,
   'tutor_applications', coalesce((select jsonb_agg(jsonb_build_object('id',id,'display_name',display_name,'status',status,'created_at',created_at) order by created_at) from public.tutor_applications where organization_id=org and auth_user_id=uid), '[]'::jsonb),
   'student_guardians', coalesce((select jsonb_agg(jsonb_build_object('id',id,'student_id',student_id,'guardian_id',guardian_id,'portal_allowed',portal_allowed,'is_billing_contact',is_billing_contact) order by created_at) from public.student_guardians where organization_id=org and student_id=any(v_students)), '[]'::jsonb),
   'organizations', coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'phone',phone,'address',address,'logo_path',logo_path) order by created_at) from public.organizations where id=org), '[]'::jsonb),
   'branches', '[]'::jsonb,
   'students', coalesce((select jsonb_agg(jsonb_build_object('id',id,'full_name',full_name,'preferred_name',preferred_name,'status',status,'registration_date',registration_date) order by created_at) from public.students where organization_id=org and id=any(v_students)), '[]'::jsonb),
   'guardians', coalesce((select jsonb_agg(jsonb_build_object('id',id,'full_name',full_name,'email',email,'phone',phone,'active',active) order by created_at) from public.guardians where organization_id=org and id=any(v_guardians)), '[]'::jsonb),
   'staff_profiles', coalesce((select jsonb_agg(jsonb_build_object('id',id,'display_name',display_name,'active',active,'role',role)) from private.staff_directory_v2(org)), '[]'::jsonb),
   'subjects', coalesce((select jsonb_agg(jsonb_build_object('id',id,'slug',slug,'name',name) order by created_at) from public.subjects where organization_id=org), '[]'::jsonb),
   'programs', coalesce((select jsonb_agg(jsonb_build_object('id',id,'subject_id',subject_id,'code',code,'name',name,'curriculum_version',curriculum_version) order by created_at) from public.programs where organization_id=org), '[]'::jsonb),
   'curriculum_units', coalesce((select jsonb_agg(jsonb_build_object('id',id,'program_id',program_id,'code',code,'name',name,'outcome',outcome,'sort_order',sort_order) order by created_at) from public.curriculum_units where organization_id=org), '[]'::jsonb),
   'classes', coalesce((select jsonb_agg(jsonb_build_object('id',id,'program_id',program_id,'name',name,'mode',mode,'delivery',delivery,'max_capacity',max_capacity,'venue',venue,'active',active,'flexible',flexible,'sessions_per_month',sessions_per_month,'created_at',created_at) order by created_at) from public.classes where organization_id=org and id=any(v_read_classes)), '[]'::jsonb),
   'class_tutors', coalesce((select jsonb_agg(jsonb_build_object('id',id,'class_id',class_id,'staff_id',staff_id,'starts_on',starts_on,'ends_on',ends_on) order by created_at) from public.class_tutors where organization_id=org and staff_id=v_staff), '[]'::jsonb)
  );
  part_b := jsonb_build_object(
   'class_schedules', coalesce((select jsonb_agg(jsonb_build_object('id',id,'class_id',class_id,'day_of_week',day_of_week,'start_time',start_time,'duration_minutes',duration_minutes,'effective_from',effective_from,'effective_to',effective_to) order by created_at) from public.class_schedules where organization_id=org and class_id=any(v_read_classes)), '[]'::jsonb),
   'enrollments', coalesce((select jsonb_agg(jsonb_build_object('id',id,'student_id',student_id,'class_id',class_id,'starts_on',starts_on,'ends_on',ends_on,'status',status,'planned_quota',planned_quota) order by created_at) from public.enrollments where organization_id=org and class_id=any(v_read_classes)), '[]'::jsonb),
   'class_sessions', coalesce((select jsonb_agg(jsonb_build_object('id',id,'class_id',class_id,'tutor_id',tutor_id,'starts_at',starts_at,'ends_at',ends_at,'status',status,'review_status',review_status,'topic',topic,'verified_by',verified_by,'approved_by',approved_by,'extra',extra) order by created_at) from public.class_sessions where organization_id=org and id=any(v_read_sessions)), '[]'::jsonb),
   'attendance', coalesce((select jsonb_agg(jsonb_build_object('id',id,'session_id',session_id,'student_id',student_id,'status',status,'reason',reason,'reading',reading) order by created_at) from public.attendance where organization_id=org and session_id=any(v_write_sessions) and student_id=any(v_students)), '[]'::jsonb),
   'generated_parent_comments', coalesce((select jsonb_agg(jsonb_build_object('id',id,'session_id',session_id,'student_id',student_id,'selections',selections,'template_version',template_version,'text',text,'status',status,'published_at',published_at,'created_at',created_at) order by created_at) from public.generated_parent_comments where organization_id=org and status<>'retracted' and session_id=any(v_write_sessions)), '[]'::jsonb),
   'student_progress', coalesce((select jsonb_agg(jsonb_build_object('id',id,'student_id',student_id,'session_id',session_id,'mastery',mastery,'parent_notes',parent_notes,'published_at',published_at) order by created_at) from public.student_progress where organization_id=org and session_id=any(v_write_sessions)), '[]'::jsonb),
   'student_skill_levels', coalesce((select jsonb_agg(jsonb_build_object('id',id,'student_id',student_id,'curriculum_unit_id',curriculum_unit_id,'mastery',mastery) order by created_at) from public.student_skill_levels where organization_id=org and student_id=any(v_skill_students)), '[]'::jsonb),
   'assessment_options', coalesce((select jsonb_agg(jsonb_build_object('id',id,'subject_id',subject_id,'group_code',group_code,'code',code,'label',label,'active',active,'rubric_version',rubric_version) order by created_at) from public.assessment_options where organization_id=org), '[]'::jsonb),
   'fee_plans', '[]'::jsonb,
   'fee_assignments', '[]'::jsonb,
   'invoices', '[]'::jsonb,
   'invoice_items', '[]'::jsonb,
   'payments', '[]'::jsonb,
   'payment_allocations', '[]'::jsonb,
   'payment_evidence', '[]'::jsonb,
   'receipts', '[]'::jsonb,
   'tutor_allowance_rates', coalesce((select jsonb_agg(jsonb_build_object('id',id,'program_code',program_code,'duration_minutes',duration_minutes,'amount_sen',amount_sen,'effective_from',effective_from,'effective_to',effective_to,'source',source) order by created_at) from public.tutor_allowance_rates where organization_id=org), '[]'::jsonb),
   'tutor_allowance_entries', coalesce((select jsonb_agg(jsonb_build_object('id',id,'session_id',session_id,'tutor_id',tutor_id,'rate_snapshot_sen',rate_snapshot_sen,'amount_sen',amount_sen,'status',status,'verified_by',verified_by,'approved_by',approved_by,'batch_id',batch_id) order by created_at) from public.tutor_allowance_entries where organization_id=org and tutor_id=v_staff), '[]'::jsonb),
   'tutor_payout_batches', '[]'::jsonb,
   'tutor_payouts', coalesce((select jsonb_agg(jsonb_build_object('id',id,'batch_id',batch_id,'tutor_id',tutor_id,'amount_sen',amount_sen,'reference',reference,'paid_at',paid_at) order by created_at) from public.tutor_payouts where organization_id=org and tutor_id=v_staff), '[]'::jsonb),
   'tutor_adjustments', coalesce((select jsonb_agg(jsonb_build_object('id',id,'tutor_id',tutor_id,'entry_id',entry_id,'amount_sen',amount_sen,'reason',reason,'maker_id',maker_id,'checker_id',checker_id,'created_at',created_at,'paid_at',paid_at,'payment_reference',payment_reference) order by created_at) from public.tutor_adjustments where organization_id=org and tutor_id=v_staff), '[]'::jsonb),
   'export_jobs', coalesce((select jsonb_agg(jsonb_build_object('id',id,'report_type',report_type,'filters',filters,'status',status,'row_count',row_count,'created_at',created_at,'spreadsheet_url',spreadsheet_url) order by created_at) from public.export_jobs where organization_id=org and requester_id=uid), '[]'::jsonb),
   'private_import_rows', '[]'::jsonb,
   'private_import_batches', '[]'::jsonb
  );
  return part_a || part_b;
 end if;

 select coalesce(array_agg(g.id), '{}') into v_guardians
  from public.guardians g
  where g.organization_id=org and g.auth_user_id=uid and g.active;

 if coalesce(array_length(v_guardians, 1), 0) = 0 then
  raise exception 'Akses tidak dibenarkan' using errcode='42501';
 end if;

 select coalesce(array_agg(distinct sg.student_id), '{}') into v_students
  from public.student_guardians sg
  where sg.organization_id=org and sg.guardian_id=any(v_guardians) and sg.portal_allowed;
 select coalesce(array_agg(distinct e.class_id), '{}') into v_read_classes
  from public.enrollments e
  where e.organization_id=org and e.student_id=any(v_students);
 select coalesce(array_agg(i.id), '{}') into v_invoices
  from public.invoices i
  where i.organization_id=org and i.guardian_id=any(v_guardians) and i.status<>'draft';
 select coalesce(array_agg(p.id), '{}') into v_payments
  from public.payments p
  where p.organization_id=org and p.guardian_id=any(v_guardians);

 part_a := jsonb_build_object(
  'monthly_student_reports', coalesce((select jsonb_agg(jsonb_build_object('id',id,'student_id',student_id,'period',period,'status',status,'snapshot',snapshot,'approved_at',approved_at,'created_at',created_at) order by created_at) from public.monthly_student_reports where organization_id=org and status='approved' and student_id=any(v_students)), '[]'::jsonb),
  'monthly_tutor_remarks', '[]'::jsonb,
  'report_deliveries', '[]'::jsonb,
  'program_fee_rates', '[]'::jsonb,
  'class_rate_overrides', '[]'::jsonb,
  'tutor_rate_overrides', '[]'::jsonb,
  'tutor_payment_details', '[]'::jsonb,
  'tutor_month_payments', '[]'::jsonb,
  'tutor_month_closures', '[]'::jsonb,
  'session_credits', coalesce((select jsonb_agg(jsonb_build_object('id',id,'guardian_id',guardian_id,'student_id',student_id,'period',period,'sessions',sessions,'unit_price_sen',unit_price_sen,'payment_id',payment_id,'class_id',class_id,'created_at',created_at) order by created_at) from public.session_credits where organization_id=org and guardian_id=any(v_guardians)), '[]'::jsonb),
  'session_credit_uses', coalesce((select jsonb_agg(jsonb_build_object('id',id,'guardian_id',guardian_id,'student_id',student_id,'period',period,'sessions',sessions,'updated_at',updated_at) order by created_at) from public.session_credit_uses where organization_id=org and guardian_id=any(v_guardians)), '[]'::jsonb),
  'payment_sessions', coalesce((select jsonb_agg(jsonb_build_object('id',id,'payment_id',payment_id,'invoice_id',invoice_id,'student_id',student_id,'sessions',sessions,'amount_sen',amount_sen) order by created_at) from public.payment_sessions where organization_id=org and invoice_id=any(v_invoices)), '[]'::jsonb),
  'tutor_applications', '[]'::jsonb,
  'student_guardians', coalesce((select jsonb_agg(jsonb_build_object('id',id,'student_id',student_id,'guardian_id',guardian_id,'portal_allowed',portal_allowed,'is_billing_contact',is_billing_contact) order by created_at) from public.student_guardians where organization_id=org and guardian_id=any(v_guardians)), '[]'::jsonb),
  'organizations', coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'phone',phone,'address',address,'logo_path',logo_path) order by created_at) from public.organizations where id=org), '[]'::jsonb),
  'branches', '[]'::jsonb,
  'students', coalesce((select jsonb_agg(jsonb_build_object('id',id,'full_name',full_name,'preferred_name',preferred_name,'status',status,'registration_date',registration_date) order by created_at) from public.students where organization_id=org and id=any(v_students)), '[]'::jsonb),
  'guardians', coalesce((select jsonb_agg(jsonb_build_object('id',id,'full_name',full_name,'email',email,'phone',phone,'active',active) order by created_at) from public.guardians where organization_id=org and id=any(v_guardians)), '[]'::jsonb),
  'staff_profiles', '[]'::jsonb,
  'subjects', coalesce((select jsonb_agg(jsonb_build_object('id',id,'slug',slug,'name',name) order by created_at) from public.subjects where organization_id=org), '[]'::jsonb),
  'programs', coalesce((select jsonb_agg(jsonb_build_object('id',id,'subject_id',subject_id,'code',code,'name',name,'curriculum_version',curriculum_version) order by created_at) from public.programs where organization_id=org), '[]'::jsonb),
  'curriculum_units', coalesce((select jsonb_agg(jsonb_build_object('id',id,'program_id',program_id,'code',code,'name',name,'outcome',outcome,'sort_order',sort_order) order by created_at) from public.curriculum_units where organization_id=org), '[]'::jsonb),
  'classes', coalesce((select jsonb_agg(jsonb_build_object('id',id,'program_id',program_id,'name',name,'mode',mode,'delivery',delivery,'max_capacity',max_capacity,'venue',venue,'active',active,'flexible',flexible,'sessions_per_month',sessions_per_month,'created_at',created_at) order by created_at) from public.classes where organization_id=org and id=any(v_read_classes)), '[]'::jsonb),
  'class_tutors', '[]'::jsonb
 );
 part_b := jsonb_build_object(
  'class_schedules', coalesce((select jsonb_agg(jsonb_build_object('id',id,'class_id',class_id,'day_of_week',day_of_week,'start_time',start_time,'duration_minutes',duration_minutes,'effective_from',effective_from,'effective_to',effective_to) order by created_at) from public.class_schedules where organization_id=org and class_id=any(v_read_classes)), '[]'::jsonb),
  'enrollments', coalesce((select jsonb_agg(jsonb_build_object('id',id,'student_id',student_id,'class_id',class_id,'starts_on',starts_on,'ends_on',ends_on,'status',status,'planned_quota',planned_quota) order by created_at) from public.enrollments where organization_id=org and student_id=any(v_students)), '[]'::jsonb),
  'class_sessions', coalesce((
   select jsonb_agg(jsonb_build_object('id',s.id,'class_id',s.class_id,'tutor_id',s.tutor_id,'starts_at',s.starts_at,'ends_at',s.ends_at,'status',s.status,'review_status',s.review_status,'topic',s.topic,'verified_by',s.verified_by,'approved_by',s.approved_by,'extra',s.extra) order by s.created_at)
   from public.class_sessions s
   where s.organization_id=org and s.class_id=any(v_read_classes)
    and (s.status='completed' or exists (select 1 from public.attendance a where a.organization_id=org and a.session_id=s.id and a.student_id=any(v_students)))
  ), '[]'::jsonb),
  'attendance', coalesce((select jsonb_agg(jsonb_build_object('id',id,'session_id',session_id,'student_id',student_id,'status',status,'reason',reason,'reading',reading) order by created_at) from public.attendance where organization_id=org and student_id=any(v_students)), '[]'::jsonb),
  'generated_parent_comments', coalesce((select jsonb_agg(jsonb_build_object('id',id,'session_id',session_id,'student_id',student_id,'selections',selections,'template_version',template_version,'text',text,'status',status,'published_at',published_at,'created_at',created_at) order by created_at) from public.generated_parent_comments where organization_id=org and status='published' and student_id=any(v_students)), '[]'::jsonb),
  'student_progress', coalesce((select jsonb_agg(jsonb_build_object('id',id,'student_id',student_id,'session_id',session_id,'mastery',mastery,'parent_notes',parent_notes,'published_at',published_at) order by created_at) from public.student_progress where organization_id=org and published_at is not null and student_id=any(v_students)), '[]'::jsonb),
  'student_skill_levels', coalesce((select jsonb_agg(jsonb_build_object('id',id,'student_id',student_id,'curriculum_unit_id',curriculum_unit_id,'mastery',mastery) order by created_at) from public.student_skill_levels where organization_id=org and student_id=any(v_students)), '[]'::jsonb),
  'assessment_options', coalesce((select jsonb_agg(jsonb_build_object('id',id,'subject_id',subject_id,'group_code',group_code,'code',code,'label',label,'active',active,'rubric_version',rubric_version) order by created_at) from public.assessment_options where organization_id=org), '[]'::jsonb),
  'fee_plans', '[]'::jsonb,
  'fee_assignments', '[]'::jsonb,
  'invoices', coalesce((select jsonb_agg(jsonb_build_object('id',id,'guardian_id',guardian_id,'number',number,'issued_on',issued_on,'due_on',due_on,'period',period,'total_sen',total_sen,'status',status) order by created_at) from public.invoices where organization_id=org and id=any(v_invoices)), '[]'::jsonb),
  'invoice_items', coalesce((select jsonb_agg(jsonb_build_object('id',id,'invoice_id',invoice_id,'student_id',student_id,'description',description,'quantity',quantity,'unit_price_sen',unit_price_sen,'discount_sen',discount_sen,'total_sen',total_sen) order by created_at) from public.invoice_items where organization_id=org and invoice_id=any(v_invoices)), '[]'::jsonb),
  'payments', coalesce((select jsonb_agg(jsonb_build_object('id',id,'guardian_id',guardian_id,'paid_on',paid_on,'method',method,'amount_sen',amount_sen,'reference',reference,'status',status,'verified_by',verified_by) order by created_at) from public.payments where organization_id=org and id=any(v_payments)), '[]'::jsonb),
  'payment_allocations', coalesce((select jsonb_agg(jsonb_build_object('id',id,'payment_id',payment_id,'invoice_id',invoice_id,'amount_sen',amount_sen) order by created_at) from public.payment_allocations where organization_id=org and invoice_id=any(v_invoices)), '[]'::jsonb),
  'payment_evidence', '[]'::jsonb,
  'receipts', coalesce((select jsonb_agg(jsonb_build_object('id',id,'payment_id',payment_id,'number',number,'details',details,'status',status) order by created_at) from public.receipts where organization_id=org and payment_id=any(v_payments)), '[]'::jsonb),
  'tutor_allowance_rates', '[]'::jsonb,
  'tutor_allowance_entries', '[]'::jsonb,
  'tutor_payout_batches', '[]'::jsonb,
  'tutor_payouts', '[]'::jsonb,
  'tutor_adjustments', '[]'::jsonb,
  'export_jobs', coalesce((select jsonb_agg(jsonb_build_object('id',id,'report_type',report_type,'filters',filters,'status',status,'row_count',row_count,'created_at',created_at,'spreadsheet_url',spreadsheet_url) order by created_at) from public.export_jobs where organization_id=org and requester_id=uid), '[]'::jsonb),
  'private_import_rows', '[]'::jsonb,
  'private_import_batches', '[]'::jsonb
 );
 return part_a || part_b;
end $$;

-- 2) Permulaan 1 permintaan: selesaikan konteks pengguna (staf / penjaga) + muat data dalam 1 RPC.
create or replace function private.load_portal_bootstrap() returns jsonb language plpgsql security definer set search_path='' as $$
declare
 uid uuid := auth.uid();
 s_id uuid;
 s_name text;
 m_org uuid;
 m_role text;
 g_id uuid;
 g_org uuid;
 g_name text;
 v_email text;
begin
 if uid is null then
  raise exception 'Sila log masuk.' using errcode='42501';
 end if;

 select sp.id, sp.display_name into s_id, s_name
  from public.staff_profiles sp
  where sp.auth_user_id=uid and sp.active=true
  limit 1;

 if s_id is not null then
  select sm.organization_id, sm.role into m_org, m_role
   from public.staff_memberships sm
   where sm.staff_id=s_id and sm.active=true
   order by sm.created_at
   limit 1;
  if m_org is not null then
   return jsonb_build_object(
    'ctx', jsonb_build_object(
     'org', m_org,
     'role', m_role,
     'name', s_name,
     'staffId', s_id,
     'guardianId', null
    ),
    'data', private.load_portal_data(m_org)
   );
  end if;
 end if;

 -- Bukan staf aktif: tuntut akses penjaga jika e-mel sudah disahkan.
 select lower(email) into v_email from auth.users where id=uid and email_confirmed_at is not null;
 if v_email is not null then
  perform private.claim_guardian_access();
 end if;

 select g.id, g.organization_id, g.full_name into g_id, g_org, g_name
  from public.guardians g
  where g.auth_user_id=uid and g.active=true
  order by g.created_at
  limit 1;

 if g_id is not null then
  return jsonb_build_object(
   'ctx', jsonb_build_object(
    'org', g_org,
    'role', 'guardian',
    'name', g_name,
    'staffId', null,
    'guardianId', g_id
   ),
   'data', private.load_portal_data(g_org)
  );
 end if;

 return jsonb_build_object('pending', true);
end $$;

create or replace function public.load_portal_bootstrap() returns jsonb language sql security invoker set search_path='' as $$
 select private.load_portal_bootstrap()
$$;
revoke all on function private.load_portal_bootstrap() from public, anon;
grant execute on function private.load_portal_bootstrap() to authenticated;
revoke all on function public.load_portal_bootstrap() from public, anon;
grant execute on function public.load_portal_bootstrap() to authenticated;

notify pgrst, 'reload schema';
