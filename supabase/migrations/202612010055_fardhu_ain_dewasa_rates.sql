-- Migrasi 55: kemas kini kadar Fardhu Ain Dewasa (30 minit) — Yuran RM20, Elaun RM18 mulai 1 Dis 2026.
-- Menutup versi kadar terdahulu pada 2026-11-30 supaya rekod elaun/invois bulan lepas kekal tepat.
-- Boleh dijalankan semula (idempotent).
do $$
declare o record; owner_staff uuid;
begin
 for o in select id from public.organizations loop
  -- 1) Yuran ibu bapa: pastikan kadar aktif FARDHU_AIN_DEWASA (30 minit) = RM20.00 (2000 sen).
  if not exists (
   select 1 from public.program_fee_rates
   where organization_id=o.id and program_code='FARDHU_AIN_DEWASA' and duration_minutes=30
     and effective_to is null and amount_sen=2000
  ) then
   if exists (
    select 1 from public.program_fee_rates
    where organization_id=o.id and program_code='FARDHU_AIN_DEWASA' and duration_minutes=30
      and effective_from>='2026-12-01' and effective_to is null
   ) then
    update public.program_fee_rates
    set amount_sen=2000, source='Keputusan pengguna 1 Dis 2026: Yuran RM20'
    where organization_id=o.id and program_code='FARDHU_AIN_DEWASA' and duration_minutes=30
      and effective_from>='2026-12-01' and effective_to is null;
   else
    update public.program_fee_rates
    set effective_to='2026-11-30'
    where organization_id=o.id and program_code='FARDHU_AIN_DEWASA' and duration_minutes=30
      and (effective_to is null or effective_to>='2026-12-01')
      and effective_from<'2026-12-01';
    insert into public.program_fee_rates(organization_id,program_code,duration_minutes,amount_sen,effective_from,source)
    values (o.id,'FARDHU_AIN_DEWASA',30,2000,'2026-12-01','Keputusan pengguna 1 Dis 2026: Yuran RM20')
    on conflict (organization_id,program_code,duration_minutes,effective_from)
    do update set amount_sen=2000, effective_to=null, source=excluded.source;
   end if;
  end if;

  -- 2) Elaun tutor: kemas kini kadar aktif FARDHU_AIN_DEWASA (30 minit) = RM18.00 (1800 sen).
  select m.staff_id into owner_staff from public.staff_memberships m
   where m.organization_id=o.id and m.role in ('owner','admin') and m.active
   order by (m.role='owner') desc, m.created_at limit 1;
  if owner_staff is null then continue; end if;

  if not exists (
   select 1 from public.tutor_allowance_rates
   where organization_id=o.id and program_code='FARDHU_AIN_DEWASA' and duration_minutes=30
     and effective_to is null and amount_sen=1800
  ) then
   if exists (
    select 1 from public.tutor_allowance_rates
    where organization_id=o.id and program_code='FARDHU_AIN_DEWASA' and duration_minutes=30
      and effective_from>='2026-12-01' and effective_to is null
   ) then
    update public.tutor_allowance_rates
    set amount_sen=1800, source='Keputusan pengguna 1 Dis 2026: Elaun RM18', updated_at=now()
    where organization_id=o.id and program_code='FARDHU_AIN_DEWASA' and duration_minutes=30
      and effective_from>='2026-12-01' and effective_to is null;
   else
    update public.tutor_allowance_rates
    set effective_to='2026-11-30', updated_at=now()
    where organization_id=o.id and program_code='FARDHU_AIN_DEWASA' and duration_minutes=30
      and (effective_to is null or effective_to>='2026-12-01')
      and effective_from<'2026-12-01';
    insert into public.tutor_allowance_rates(organization_id,program_code,duration_minutes,amount_sen,effective_from,source,created_by)
    values (o.id,'FARDHU_AIN_DEWASA',30,1800,'2026-12-01','Keputusan pengguna 1 Dis 2026: Elaun RM18',owner_staff);
   end if;
  end if;
 end loop;
end $$;
