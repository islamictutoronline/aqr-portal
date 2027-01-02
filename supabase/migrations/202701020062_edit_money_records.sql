-- Migrasi 62: butang Edit bagi rekod wang (permintaan pengguna 2 Jan 2027: "biar semua boleh edit jika ada
-- kesalahan" → "Semua yang berkaitan wang"). Bayaran yuran keluarga sudah ada Betulkan (migrasi 61).
-- 1) private.edit_tutor_payment(org,pid,amount_sen,paid_on,payment_ref): bayaran elaun tutor yang tersalah
--    rekod dibatalkan (status 'void' dengan sebab, sejarah kekal) dan direkod semula dengan amaun / tarikh /
--    rujukan yang betul dalam satu transaksi. Tidak perlu semak Selesai semula (bayaran asal sudah sah).
-- 2) private.edit_rate(org,kind,rid,amount_sen): betulkan harga sesi (kind 'fee' → program_fee_rates) atau
--    kadar elaun (kind 'allowance' → tutor_allowance_rates) yang tersalah masukkan. Nilai lama dicatat dalam
--    audit_events. Invois yang sudah dibayar tidak diubah; invois belum dibayar dikira semula apabila dijana.
-- 3) private.set_rate (versi kadar elaun baharu): admin juga dibenarkan (sebelum ini owner/finance_admin).
-- Boleh dijalankan semula. Tiada data dipadam.

create or replace function private.edit_tutor_payment(org uuid, pid uuid, amount_sen bigint, paid_on date default null, payment_ref text default null) returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid; p public.tutor_month_payments; result uuid;
begin
 actor:=private.require_role(org,array['owner','admin']);
 select * into p from public.tutor_month_payments where organization_id=org and id=pid;
 if p.id is null or p.status<>'paid' then raise exception 'Rekod bayaran tidak ditemui atau telah dibatalkan'; end if;
 if edit_tutor_payment.amount_sen is null or edit_tutor_payment.amount_sen<=0 or edit_tutor_payment.amount_sen>10000000 then raise exception 'Amaun tidak sah'; end if;
 if edit_tutor_payment.paid_on is not null and (edit_tutor_payment.paid_on>current_date+1 or edit_tutor_payment.paid_on<current_date-730) then raise exception 'Tarikh bayaran tidak sah'; end if;
 if length(coalesce(payment_ref,''))>120 then raise exception 'Rujukan terlalu panjang'; end if;
 update public.tutor_month_payments set status='void',voided_at=now(),
  void_reason='Dibetulkan oleh admin: RM '||to_char(p.amount_sen/100.0,'FM999990.00')||' → RM '||to_char(edit_tutor_payment.amount_sen/100.0,'FM999990.00')
  where id=pid;
 insert into public.tutor_month_payments(organization_id,staff_id,period,amount_sen,sessions,paid_on,reference,paid_by)
  values(org,p.staff_id,p.period,edit_tutor_payment.amount_sen,p.sessions,coalesce(edit_tutor_payment.paid_on,p.paid_on),
   case when payment_ref is null then p.reference else nullif(trim(payment_ref),'') end,actor)
  returning id into result;
 insert into public.audit_events(organization_id,actor_id,operation,object_type,object_id,delta)
  values(org,auth.uid(),'TUTOR_PAID_EDIT','tutor_month_payments',result,
   jsonb_build_object('replaces',pid,'period',p.period,'old_amount_sen',p.amount_sen,'amount_sen',edit_tutor_payment.amount_sen));
 return result;
end $$;
create or replace function public.edit_tutor_payment(org uuid, pid uuid, amount_sen bigint, paid_on date default null, payment_ref text default null) returns uuid language sql security invoker set search_path='' as $$ select private.edit_tutor_payment(org,pid,amount_sen,paid_on,payment_ref) $$;
revoke all on function private.edit_tutor_payment(uuid,uuid,bigint,date,text) from public, anon;
grant execute on function private.edit_tutor_payment(uuid,uuid,bigint,date,text) to authenticated;
revoke all on function public.edit_tutor_payment(uuid,uuid,bigint,date,text) from public, anon;
grant execute on function public.edit_tutor_payment(uuid,uuid,bigint,date,text) to authenticated;

create or replace function private.edit_rate(org uuid, kind text, rid uuid, amount_sen bigint) returns uuid language plpgsql security definer set search_path='' as $$
declare old bigint;
begin
 perform private.require_role(org,array['owner','admin']);
 if edit_rate.amount_sen is null or edit_rate.amount_sen<0 or edit_rate.amount_sen>10000000 then raise exception 'Amaun tidak sah'; end if;
 if kind='fee' then
  select r.amount_sen into old from public.program_fee_rates r where r.organization_id=org and r.id=rid for update;
  if not found then raise exception 'Kadar yuran tidak ditemui'; end if;
  update public.program_fee_rates set amount_sen=edit_rate.amount_sen where organization_id=org and id=rid;
 elsif kind='allowance' then
  if edit_rate.amount_sen<=0 then raise exception 'Kadar elaun mesti lebih daripada RM0'; end if;
  select r.amount_sen into old from public.tutor_allowance_rates r where r.organization_id=org and r.id=rid for update;
  if not found then raise exception 'Kadar elaun tidak ditemui'; end if;
  update public.tutor_allowance_rates set amount_sen=edit_rate.amount_sen,updated_at=now() where organization_id=org and id=rid;
 else
  raise exception 'Jenis kadar tidak sah';
 end if;
 insert into public.audit_events(organization_id,actor_id,operation,object_type,object_id,delta)
  values(org,auth.uid(),'RATE_EDIT',case when kind='fee' then 'program_fee_rates' else 'tutor_allowance_rates' end,rid,
   jsonb_build_object('old_amount_sen',old,'amount_sen',edit_rate.amount_sen));
 return rid;
end $$;
create or replace function public.edit_rate(org uuid, kind text, rid uuid, amount_sen bigint) returns uuid language sql security invoker set search_path='' as $$ select private.edit_rate(org,kind,rid,amount_sen) $$;
revoke all on function private.edit_rate(uuid,text,uuid,bigint) from public, anon;
grant execute on function private.edit_rate(uuid,text,uuid,bigint) to authenticated;
revoke all on function public.edit_rate(uuid,text,uuid,bigint) from public, anon;
grant execute on function public.edit_rate(uuid,text,uuid,bigint) to authenticated;

-- Versi kadar elaun baharu: admin juga dibenarkan.
create or replace function private.set_rate(org uuid, program text, minutes integer, amount bigint, effective date, provenance text) returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid; rid uuid; begin
 actor:=private.require_role(org,array['owner','admin','finance_admin']);
 if amount<=0 or minutes not between 5 and 240 or length(provenance)<3 then raise exception 'Kadar atau sumber tidak sah'; end if;
 perform pg_advisory_xact_lock(hashtextextended(org::text||program||minutes::text,0));
 if exists(select 1 from public.tutor_allowance_rates where organization_id=org and program_code=program and duration_minutes=minutes and effective_from>=effective) then raise exception 'Tarikh kadar baharu mesti selepas versi sedia ada'; end if;
 update public.tutor_allowance_rates set effective_to=effective-1,updated_at=now() where organization_id=org and program_code=program and duration_minutes=minutes and (effective_to is null or effective_to>=effective);
 insert into public.tutor_allowance_rates(organization_id,program_code,duration_minutes,amount_sen,effective_from,source,created_by) values(org,program,minutes,amount,effective,provenance,actor) returning id into rid;
 return rid;
end $$;

notify pgrst, 'reload schema';
