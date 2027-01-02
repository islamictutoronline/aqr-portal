-- Migrasi 60: lebihan bayaran keluarga yang tidak cukup untuk satu sesi disimpan sebagai KREDIT WANG
-- (keputusan pengguna 2 Jan 2027). Sebelum ini "Sudah bayar" menolak amaun seperti RM64 bagi baki RM60
-- (harga sesi RM10) dengan "Lebihan RM4.00 tidak cukup untuk satu sesi". Kini:
-- 1) Lebihan selepas baki invois tetap menjadi kredit sesi bergilir antara anak (seperti dahulu).
-- 2) Baki wang yang tidak cukup untuk satu sesi (RM4 dalam contoh) dibawa ke hadapan sebagai kredit wang
--    keluarga: payments.carry_out_sen.
-- 3) Bayaran seterusnya mengambil semua kredit wang itu dahulu (payments.carry_in_sen) dan menggabungkannya
--    dengan amaun baharu. "Kosong = baki penuh" kini bermaksud baki ditolak kredit wang.
-- Kredit wang keluarga = jumlah (carry_out_sen - carry_in_sen) bagi bayaran disahkan; bayaran yang dibatalkan
-- (status bukan verified) terkeluar dengan sendirinya.
-- 4) load_portal_data memulangkan carry_in_sen/carry_out_sen bersama setiap bayaran.
-- Boleh dijalankan semula. Tiada data dipadam.

alter table public.payments add column if not exists carry_in_sen bigint not null default 0;
alter table public.payments add column if not exists carry_out_sen bigint not null default 0;
do $$ begin
 if not exists(select 1 from pg_constraint where conname='payments_carry_nonnegative') then
  alter table public.payments add constraint payments_carry_nonnegative check(carry_in_sen>=0 and carry_out_sen>=0);
 end if;
end $$;

-- Kredit wang semasa seorang penjaga (sen).
create or replace function private.family_money_credit(org uuid,guardian uuid) returns bigint language sql stable security definer set search_path='' as $$
 select greatest(coalesce(sum(p.carry_out_sen-p.carry_in_sen),0),0)::bigint
 from public.payments p where p.organization_id=org and p.guardian_id=guardian and p.status='verified'
$$;
revoke all on function private.family_money_credit(uuid,uuid) from public, anon;
grant execute on function private.family_money_credit(uuid,uuid) to authenticated;

-- "Sudah bayar": satu amaun bagi keluarga (sen); null = baki penuh bulan ini (ditolak kredit wang).
create or replace function private.record_family_payment(org uuid,billing_period text,guardian uuid,paid_on date default null,amount_sen bigint default null,payment_method text default 'bank_transfer',payment_ref text default null) returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid; pid uuid; rid uuid; it record; due jsonb; kid record; a bigint; take bigint; total bigint; owed bigint; carry bigint; allocs jsonb:='{}'::jsonb; credits jsonb:='{}'::jsonb; fees jsonb:='{}'::jsonb; inv_id text; outstanding bigint; got integer; progress boolean; sid text;
begin
 actor:=private.require_role(org,array['owner','admin']);
 if billing_period !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'Bulan tidak sah'; end if;
 if not exists(select 1 from public.student_guardians sg where sg.organization_id=org and sg.guardian_id=guardian and sg.is_billing_contact) then
  raise exception 'Penjaga bil tidak ditemui'; end if;
 if coalesce(payment_method,'') not in ('cash','bank_transfer','duitnow_qr','other') then raise exception 'Kaedah bayaran tidak sah'; end if;
 if paid_on is not null and (paid_on>current_date+1 or paid_on<current_date-730) then raise exception 'Tarikh bayaran tidak sah'; end if;
 if length(coalesce(payment_ref,''))>120 then raise exception 'Rujukan terlalu panjang'; end if;
 if amount_sen is not null and (amount_sen<=0 or amount_sen>10000000) then raise exception 'Amaun tidak sah'; end if;
 perform pg_advisory_xact_lock(hashtextextended(org::text||billing_period||'session-invoices',0));
 perform pg_advisory_xact_lock(hashtextextended(org::text||'payments',0));
 -- Invois keluarga dikemas kini ikut sesi terkini sebelum bayaran direkod.
 perform private.session_invoice_for(org,billing_period,guardian);
 -- Baki setiap anak dalam setiap invois bulan ini (invois tertua dahulu, anak ikut nama).
 select coalesce(jsonb_agg(jsonb_build_object('inv',q.inv,'student',q.student,'qty',q.qty,'value',q.value,'done',q.done,'paid',q.paid) order by q.created_at,q.full_name),'[]'::jsonb)
  into due from (
  select i.id inv,i.created_at,ii.student_id student,st.full_name,sum(ii.quantity)::integer qty,sum(ii.total_sen)::bigint value,p.sessions done,p.amount paid
  from public.invoices i join public.invoice_items ii on ii.invoice_id=i.id and ii.organization_id=i.organization_id
  join public.students st on st.id=ii.student_id
  cross join lateral private.child_invoice_paid(i.id,ii.student_id) p
  where i.organization_id=org and i.guardian_id=guardian and i.period=billing_period and i.status not in ('void','draft')
  group by i.id,i.created_at,ii.student_id,st.full_name,p.sessions,p.amount) q;
 select coalesce(sum(greatest((x->>'value')::bigint-(x->>'paid')::bigint,0)),0) into owed from jsonb_array_elements(due) x;
 carry:=private.family_money_credit(org,guardian);
 total:=coalesce(amount_sen,greatest(owed-carry,0));
 if total<=0 then
  if carry>0 and owed>0 then
   raise exception 'Kredit wang RM % sudah menampung baki bulan ini. Masukkan amaun jika ibu bapa membayar lebih awal.',to_char(carry/100.0,'FM999990.00');
  end if;
  raise exception 'Tiada baki untuk dibayar bulan ini. Masukkan amaun jika ibu bapa membayar lebih awal.';
 end if;
 -- Dana bayaran ini = amaun diterima + semua kredit wang terdahulu.
 a:=total+carry;
 insert into public.payments(organization_id,guardian_id,paid_on,method,amount_sen,reference,status,verified_by,verified_at,idempotency_key,carry_in_sen)
  values(org,guardian,coalesce(paid_on,(now() at time zone 'Asia/Kuala_Lumpur')::date),payment_method,total,
   nullif(trim(payment_ref),''),'verified',actor,now(),'family:'||billing_period||':'||guardian::text||':'||gen_random_uuid()::text,carry)
  returning id into pid;
 for it in select * from jsonb_to_recordset(due) as x(inv uuid,student uuid,qty integer,value bigint,done integer,paid bigint) loop
  exit when a<=0;
  take:=least(a,greatest(it.value-it.paid,0));
  continue when take<=0;
  got:=least(it.qty,((it.paid+take)*it.qty/nullif(it.value,0))::integer)-it.done;
  insert into public.payment_sessions(organization_id,payment_id,invoice_id,student_id,sessions,amount_sen)
   values(org,pid,it.inv,it.student,greatest(got,0),take);
  allocs:=jsonb_set(allocs,array[it.inv::text],to_jsonb(coalesce((allocs->>it.inv::text)::bigint,0)+take));
  a:=a-take;
 end loop;
 if a>0 then
  -- Lebihan: kredit sesi bergilir antara anak (harga sesi kelas utama setiap anak); baki yang tidak
  -- cukup untuk satu sesi kekal sebagai kredit wang.
  for kid in select sg.student_id from public.student_guardians sg join public.students st on st.id=sg.student_id
    where sg.organization_id=org and sg.guardian_id=guardian and sg.is_billing_contact and st.status<>'archived' order by st.full_name
  loop
   take:=private.class_fee(org,private.primary_class(org,kid.student_id),(billing_period||'-01')::date);
   if take>0 then fees:=fees||jsonb_build_object(kid.student_id::text,take); end if;
  end loop;
  if fees<>'{}'::jsonb then
   loop
    progress:=false;
    for sid in select jsonb_object_keys(fees) loop
     if a>=(fees->>sid)::bigint then
      credits:=jsonb_set(credits,array[sid],to_jsonb(coalesce((credits->>sid)::integer,0)+1));
      a:=a-(fees->>sid)::bigint; progress:=true;
     end if;
    end loop;
    exit when not progress or a<=0;
   end loop;
  end if;
  for sid in select jsonb_object_keys(credits) loop
   insert into public.session_credits(organization_id,guardian_id,student_id,period,sessions,unit_price_sen,payment_id,class_id)
    values(org,guardian,sid::uuid,billing_period,(credits->>sid)::integer,(fees->>sid)::bigint,pid,private.primary_class(org,sid::uuid));
  end loop;
 end if;
 update public.payments set carry_out_sen=greatest(a,0) where id=pid;
 for inv_id in select jsonb_object_keys(allocs) loop
  select i.total_sen-coalesce((select sum(al.amount_sen) from public.payment_allocations al join public.payments p on p.id=al.payment_id
    where al.invoice_id=i.id and p.status='verified' and p.id<>pid),0) into outstanding from public.invoices i where i.id=inv_id::uuid;
  take:=least((allocs->>inv_id)::bigint,greatest(outstanding,0));
  if take>0 then
   insert into public.payment_allocations(organization_id,payment_id,invoice_id,amount_sen) values(org,pid,inv_id::uuid,take);
  end if;
  perform private.refresh_invoice(inv_id::uuid);
 end loop;
 insert into public.receipts(organization_id,payment_id,number,details)
  values(org,pid,'AQR-RCT-'||substr(replace(pid::text,'-',''),1,16),
   jsonb_build_object('academy','Akademi Al-Quran Ar-Riyadh (AQR)','amount_sen',total,'reference',nullif(trim(payment_ref),''),
    'period',billing_period,'credit_sessions',credits,'carry_in_sen',carry,'carry_out_sen',greatest(a,0)))
  returning id into rid;
 insert into public.audit_events(organization_id,actor_id,operation,object_type,object_id,delta)
  values(org,auth.uid(),'FAMILY_PAYMENT','guardians',guardian,jsonb_build_object('period',billing_period,'amount_sen',total,'credit_sessions',credits,'carry_in_sen',carry,'carry_out_sen',greatest(a,0)));
 return rid;
end $$;
create or replace function public.record_family_payment(org uuid,billing_period text,guardian uuid,paid_on date default null,amount_sen bigint default null,payment_method text default 'bank_transfer',payment_ref text default null) returns uuid language sql security invoker set search_path='' as $$select private.record_family_payment(org,billing_period,guardian,paid_on,amount_sen,payment_method,payment_ref)$$;
revoke all on function private.record_family_payment(uuid,text,uuid,date,bigint,text,text) from public;
grant execute on function private.record_family_payment(uuid,text,uuid,date,bigint,text,text) to authenticated;
revoke all on function public.record_family_payment(uuid,text,uuid,date,bigint,text,text) from public,anon;
grant execute on function public.record_family_payment(uuid,text,uuid,date,bigint,text,text) to authenticated;

-- load_portal_data (migrasi 59): tambah carry_in_sen/carry_out_sen pada setiap objek bayaran. Definisi
-- semasa diubah di tempat supaya fungsi besar itu tidak disalin semula.
do $$
declare def text; patched text;
begin
 select pg_get_functiondef('private.load_portal_data(uuid)'::regprocedure) into def;
 if position('''carry_out_sen'',carry_out_sen' in def)>0 then return; end if;
 patched:=replace(def,
  '''verified_by'',verified_by) order by created_at) from public.payments',
  '''verified_by'',verified_by,''carry_in_sen'',carry_in_sen,''carry_out_sen'',carry_out_sen) order by created_at) from public.payments');
 if patched=def then raise exception 'load_portal_data: objek bayaran tidak ditemui'; end if;
 execute patched;
end $$;

notify pgrst, 'reload schema';
