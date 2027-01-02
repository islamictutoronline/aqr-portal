-- Migrasi 61: betulkan bayaran yuran keluarga yang tersalah rekod (permintaan admin 2 Jan 2027: "biar buleh
-- edit semula sbb ada salah key in"). Contoh: amaun tersalah taip lalu keluarga mendapat 17 sesi kredit.
-- 1) Kredit sesi daripada bayaran yang dibalikkan tidak lagi dikira: private.credit_live(payment_id).
--    session_invoice_for dan sessions_paid (migrasi 52) ditampal di tempat supaya menapis kredit itu.
-- 2) private.reverse_payment: admin juga dibenarkan (sebelum ini owner/finance_admin sahaja); bagi bayaran
--    keluarga, invois bulan itu dikira semula (kredit yang digunakan, baki) selepas pembalikan.
-- 3) private.edit_family_payment(org,pid,amount_sen,paid_on): balikkan bayaran itu dan, jika amaun diberi,
--    rekod semula dengan amaun/tarikh yang betul dalam satu transaksi (amaun null = batalkan sahaja).
--    Sejarah kekal: bayaran asal berstatus 'reversed' dengan sebab, resitnya 'void'.
-- Boleh dijalankan semula. Tiada data dipadam.

create or replace function private.credit_live(pid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select pid is null or exists(select 1 from public.payments p where p.id=pid and p.status='verified')
$$;
revoke all on function private.credit_live(uuid) from public, anon;
grant execute on function private.credit_live(uuid) to authenticated;

-- Tampal pembacaan kredit sesi supaya kredit daripada bayaran dibalikkan diabaikan.
do $$
declare fn text; def text; patched text;
begin
 foreach fn in array array['private.session_invoice_for(uuid,text,uuid)','private.sessions_paid(uuid,uuid,text)'] loop
  select pg_get_functiondef(fn::regprocedure) into def;
  continue when position('private.credit_live(c.payment_id)' in def)>0;
  patched:=replace(def,'from public.session_credits c where c.organization_id=org',
   'from public.session_credits c where c.organization_id=org and private.credit_live(c.payment_id)');
  if patched=def then raise exception '%: bacaan session_credits tidak ditemui',fn; end if;
  execute patched;
 end loop;
end $$;

-- Tempoh bil sesuatu bayaran keluarga (kunci 'family:YYYY-MM:...'; sandaran: resit).
create or replace function private.family_payment_period(pid uuid) returns text language sql stable security definer set search_path='' as $$
 select coalesce(
  (select substring(p.idempotency_key from '^family:(\d{4}-\d{2}):') from public.payments p where p.id=pid),
  (select r.details->>'period' from public.receipts r where r.payment_id=pid order by r.created_at desc limit 1))
$$;
revoke all on function private.family_payment_period(uuid) from public, anon;
grant execute on function private.family_payment_period(uuid) to authenticated;

create or replace function private.reverse_payment(org uuid, pid uuid, reason text) returns void language plpgsql security definer set search_path='' as $$
declare inv uuid; gid uuid; period text;
begin
 perform private.require_role(org,array['owner','admin','finance_admin']);
 if length(trim(coalesce(reason,'')))<5 then raise exception 'Nyatakan sebab pembalikan'; end if;
 perform pg_advisory_xact_lock(hashtextextended(org::text||'payments',0));
 update public.payments set status='reversed',reversal_reason=reason,updated_at=now()
  where organization_id=org and id=pid and status='verified' returning guardian_id into gid;
 if not found then raise exception 'Bayaran belum disahkan atau telah dibalikkan'; end if;
 update public.receipts set status='void' where organization_id=org and payment_id=pid;
 for inv in select invoice_id from public.payment_allocations where payment_id=pid and organization_id=org loop perform private.refresh_invoice(inv); end loop;
 -- Bayaran keluarga: kira semula invois bulan itu (kredit sesi yang digunakan dan baki).
 period:=private.family_payment_period(pid);
 if period ~ '^\d{4}-(0[1-9]|1[0-2])$' then
  perform pg_advisory_xact_lock(hashtextextended(org::text||period||'session-invoices',0));
  perform private.session_invoice_for(org,period,gid);
 end if;
end $$;
create or replace function public.reverse_payment(org uuid, pid uuid, reason text) returns void language sql security invoker set search_path='' as $$ select private.reverse_payment(org,pid,reason) $$;
revoke all on function private.reverse_payment(uuid,uuid,text) from public, anon;
grant execute on function private.reverse_payment(uuid,uuid,text) to authenticated;
revoke all on function public.reverse_payment(uuid,uuid,text) from public, anon;
grant execute on function public.reverse_payment(uuid,uuid,text) to authenticated;

-- Betulkan bayaran keluarga: balikkan, kemudian rekod semula (amaun null = batalkan sahaja).
create or replace function private.edit_family_payment(org uuid, pid uuid, amount_sen bigint default null, paid_on date default null) returns uuid language plpgsql security definer set search_path='' as $$
declare p public.payments; period text;
begin
 perform private.require_role(org,array['owner','admin']);
 select * into p from public.payments where organization_id=org and id=pid;
 if p.id is null or p.status<>'verified' then raise exception 'Bayaran tidak ditemui atau telah dibatalkan'; end if;
 period:=private.family_payment_period(pid);
 if period is null or period !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'Bayaran ini bukan bayaran yuran keluarga'; end if;
 if amount_sen is not null and (amount_sen<=0 or amount_sen>10000000) then raise exception 'Amaun tidak sah'; end if;
 perform private.reverse_payment(org,pid,
  case when amount_sen is null then 'Dibatalkan oleh admin (salah rekod)'
   else 'Dibetulkan oleh admin: RM '||to_char(p.amount_sen/100.0,'FM999990.00')||' → RM '||to_char(amount_sen/100.0,'FM999990.00') end);
 if amount_sen is null then return null; end if;
 return private.record_family_payment(org,period,p.guardian_id,coalesce(paid_on,p.paid_on),amount_sen,p.method,p.reference);
end $$;
create or replace function public.edit_family_payment(org uuid, pid uuid, amount_sen bigint default null, paid_on date default null) returns uuid language sql security invoker set search_path='' as $$ select private.edit_family_payment(org,pid,amount_sen,paid_on) $$;
revoke all on function private.edit_family_payment(uuid,uuid,bigint,date) from public, anon;
grant execute on function private.edit_family_payment(uuid,uuid,bigint,date) to authenticated;
revoke all on function public.edit_family_payment(uuid,uuid,bigint,date) from public, anon;
grant execute on function public.edit_family_payment(uuid,uuid,bigint,date) to authenticated;

notify pgrst, 'reload schema';
