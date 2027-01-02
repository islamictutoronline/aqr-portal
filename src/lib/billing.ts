import { Dataset, Row, findRate, invoiceBalance, klDay, Rate, feeReference } from './core';
import { classRateOverride, feeRows, CHARGEABLE_ATTENDANCE } from './reporting';
// Bayaran ikut amaun (migrasi 52): sesi dibayar, kredit sesi, sesi ganti dan tiruan demo bagi
// session_invoice_for / record_family_payment.

const sum = (rows: Row[], key = 'sessions') => rows.reduce((n, r) => n + Number(r[key] || 0), 0);
const pairKey = (a: unknown, b: unknown) => `${String(a)}\0${String(b)}`;

type BillingIndex = {
  stamp: string;
  verifiedPayments: Set<unknown>;
  paymentSessionsByInvoice: Map<unknown, Row[]>;
  itemsByInvoiceStudent: Map<string, Row[]>;
  invoicesByStudentMonth: Map<string, Row[]>;
  heldByStudentMonth: Map<string, number>;
  creditsByStudent: Map<unknown, Row[]>;
  creditUsesByStudent: Map<unknown, Row[]>;
  primaryClassByStudent: Map<unknown, unknown>;
  classesById: Map<unknown, Row>;
  programsById: Map<unknown, Row>;
  scheduleMinutesByClass: Map<unknown, number>;
  carryMemo: Map<string, number>;
};
const billingIndexCache = new WeakMap<Dataset, BillingIndex>();

const billingStamp = (data: Dataset) =>
  `${data.payments?.length ?? 0}:${data.payment_sessions?.length ?? 0}:${data.invoice_items?.length ?? 0}:${data.invoices?.length ?? 0}:${data.class_sessions?.length ?? 0}:${data.attendance?.length ?? 0}:${data.session_credits?.length ?? 0}:${data.session_credit_uses?.length ?? 0}:${data.enrollments?.length ?? 0}`;

function pushTo<K>(map: Map<K, Row[]>, key: K, row: Row) {
  const list = map.get(key);
  if (list) list.push(row);
  else map.set(key, [row]);
}

function getBillingIndex(data: Dataset): BillingIndex {
  const stamp = billingStamp(data);
  const cached = billingIndexCache.get(data);
  if (cached && cached.stamp === stamp) return cached;

  const verifiedPayments = new Set<unknown>();
  for (const p of data.payments ?? []) if (p.status === 'verified') verifiedPayments.add(p.id);

  const paymentSessionsByInvoice = new Map<unknown, Row[]>();
  for (const ps of data.payment_sessions ?? []) pushTo(paymentSessionsByInvoice, ps.invoice_id, ps);

  const itemsByInvoiceStudent = new Map<string, Row[]>();
  const studentsByInvoice = new Map<unknown, Set<unknown>>();
  for (const x of data.invoice_items ?? []) {
    pushTo(itemsByInvoiceStudent, pairKey(x.invoice_id, x.student_id), x);
    let set = studentsByInvoice.get(x.invoice_id);
    if (!set) {
      set = new Set();
      studentsByInvoice.set(x.invoice_id, set);
    }
    set.add(x.student_id);
  }

  const invoicesByStudentMonth = new Map<string, Row[]>();
  for (const inv of data.invoices ?? []) {
    if (['void', 'draft'].includes(String(inv.status))) continue;
    const students = studentsByInvoice.get(inv.id);
    if (!students) continue;
    for (const sid of students) pushTo(invoicesByStudentMonth, pairKey(sid, inv.period), inv);
  }

  const completedSessionMonth = new Map<unknown, string>();
  for (const s of data.class_sessions ?? []) {
    if (s.status === 'completed')
      completedSessionMonth.set(s.id, klDay(String(s.starts_at)).slice(0, 7));
  }
  const heldByStudentMonth = new Map<string, number>();
  for (const a of data.attendance ?? []) {
    if (!CHARGEABLE_ATTENDANCE.includes(String(a.status))) continue;
    const m = completedSessionMonth.get(a.session_id);
    if (!m) continue;
    const k = pairKey(a.student_id, m);
    heldByStudentMonth.set(k, (heldByStudentMonth.get(k) ?? 0) + 1);
  }

  // Kredit daripada bayaran yang dibalikkan/dibetulkan tidak dikira (migrasi 61).
  const creditsByStudent = new Map<unknown, Row[]>();
  for (const c of data.session_credits ?? [])
    if (c.payment_id == null || verifiedPayments.has(c.payment_id))
      pushTo(creditsByStudent, c.student_id, c);

  const creditUsesByStudent = new Map<unknown, Row[]>();
  for (const u of data.session_credit_uses ?? []) pushTo(creditUsesByStudent, u.student_id, u);

  const enrollmentsByStudent = new Map<unknown, Row[]>();
  for (const e of data.enrollments ?? []) {
    if (e.status === 'active') pushTo(enrollmentsByStudent, e.student_id, e);
  }
  const primaryClassByStudent = new Map<unknown, unknown>();
  for (const [sid, list] of enrollmentsByStudent) {
    list.sort(
      (a, b) =>
        String(a.starts_on).localeCompare(String(b.starts_on)) ||
        String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')),
    );
    if (list[0]) primaryClassByStudent.set(sid, list[0].class_id);
  }

  const classesById = new Map((data.classes ?? []).map((c) => [c.id, c] as [unknown, Row]));
  const programsById = new Map((data.programs ?? []).map((p) => [p.id, p] as [unknown, Row]));
  const scheduleMinutesByClass = new Map<unknown, number>();
  for (const r of data.class_schedules ?? []) {
    if (!scheduleMinutesByClass.has(r.class_id))
      scheduleMinutesByClass.set(r.class_id, Number(r.duration_minutes || 30));
  }

  const index: BillingIndex = {
    stamp,
    verifiedPayments,
    paymentSessionsByInvoice,
    itemsByInvoiceStudent,
    invoicesByStudentMonth,
    heldByStudentMonth,
    creditsByStudent,
    creditUsesByStudent,
    primaryClassByStudent,
    classesById,
    programsById,
    scheduleMinutesByClass,
    carryMemo: new Map(),
  };
  billingIndexCache.set(data, index);
  return index;
}

// Baki kredit sesi seorang murid, boleh dihadkan kepada kredit sehingga bulan tertentu.
export function creditBalance(data: Dataset, studentId: unknown, upto?: string, skipUse?: string) {
  const idx = getBillingIndex(data);
  const credits = (idx.creditsByStudent.get(studentId) ?? []).filter(
    (c) => !upto || String(c.period) <= upto,
  );
  const uses = (idx.creditUsesByStudent.get(studentId) ?? []).filter((u) => u.period !== skipUse);
  return sum(credits) - sum(uses);
}

// Sesi dan amaun (sen) yang sudah dibayar bagi seorang anak pada satu invois (sama seperti
// private.child_invoice_paid). Invois dibayar penuh tanpa baris sesi = semua sesinya dibayar.
export function childInvoicePaid(data: Dataset, inv: Row, studentId: unknown) {
  const idx = getBillingIndex(data);
  const items = idx.itemsByInvoiceStudent.get(pairKey(inv.id, studentId)) ?? [];
  const invPs = idx.paymentSessionsByInvoice.get(inv.id);
  if (inv.status === 'paid' && !invPs?.length)
    return {
      sessions: sum(items, 'quantity'),
      amount: items.reduce(
        (n, x) => n + (Number(x.total_sen) || Number(x.quantity) * Number(x.unit_price_sen)),
        0,
      ),
    };
  const rows = (invPs ?? []).filter(
    (r) => r.student_id === studentId && idx.verifiedPayments.has(r.payment_id),
  );
  return { sessions: sum(rows), amount: sum(rows, 'amount_sen') };
}
const monthInvoices = (data: Dataset, studentId: unknown, month: string) =>
  getBillingIndex(data).invoicesByStudentMonth.get(pairKey(studentId, month)) ?? [];
// Baki (sen) seorang anak dalam invois bulan itu.
export function childOwed(data: Dataset, studentId: unknown, month: string) {
  const idx = getBillingIndex(data);
  return monthInvoices(data, studentId, month).reduce((n, inv) => {
    const value = (idx.itemsByInvoiceStudent.get(pairKey(inv.id, studentId)) ?? []).reduce(
      (v, x) => v + (Number(x.total_sen) || Number(x.quantity) * Number(x.unit_price_sen)),
      0,
    );
    return n + Math.max(0, value - childInvoicePaid(data, inv, studentId).amount);
  }, 0);
}

export type SessionPay = { recorded: number; paid: number; unpaid: number; credit: number };
// Kotak "sesi dibayar" seorang murid bagi sebulan.
export function sessionPayStats(data: Dataset, studentId: unknown, month: string): SessionPay {
  const idx = getBillingIndex(data);
  const recorded = sessionsHeld(data, studentId, month);
  let paid = monthInvoices(data, studentId, month).reduce(
    (n, inv) => n + childInvoicePaid(data, inv, studentId).sessions,
    0,
  );
  paid += sum((idx.creditUsesByStudent.get(studentId) ?? []).filter((u) => u.period === month));
  paid = Math.min(paid, recorded);
  return {
    recorded,
    paid,
    unpaid: Math.max(0, recorded - paid),
    credit: Math.max(0, creditBalance(data, studentId)),
  };
}

// Sesi direkod (dicaj) seorang murid bagi sebulan.
export function sessionsHeld(data: Dataset, studentId: unknown, month: string) {
  return getBillingIndex(data).heldByStudentMonth.get(pairKey(studentId, month)) ?? 0;
}
// Sesi dibayar bagi sebulan: sesi dalam bayaran invois bulan itu + kredit yang dibeli bulan itu.
export function sessionsPaid(data: Dataset, studentId: unknown, month: string) {
  const idx = getBillingIndex(data);
  return (
    monthInvoices(data, studentId, month).reduce(
      (n, inv) => n + childInvoicePaid(data, inv, studentId).sessions,
      0,
    ) + sum((idx.creditsByStudent.get(studentId) ?? []).filter((c) => c.period === month))
  );
}
// Sesi ganti (migrasi 52): sudah dibayar bulan lepas tetapi belum dilaksanakan, dibawa ke bulan ini.
// Bermula November 2026 (demo boleh menetapkan organizations.quota_carry_from).
export const CARRY_FROM = '2026-11';
const prevOf = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
};
export function studentCarry(data: Dataset, studentId: unknown, month: string): number {
  const from = String(data.organizations?.[0]?.quota_carry_from || CARRY_FROM);
  const prev = prevOf(month);
  if (prev < from) return 0;
  const idx = getBillingIndex(data);
  const memoKey = pairKey(studentId, month);
  const hit = idx.carryMemo.get(memoKey);
  if (hit !== undefined) return hit;
  const val = Math.max(
    0,
    studentCarry(data, studentId, prev) +
      sessionsPaid(data, studentId, prev) -
      sessionsHeld(data, studentId, prev),
  );
  idx.carryMemo.set(memoKey, val);
  return val;
}
// Kelas utama murid: pendaftaran aktif terawal.
export function primaryClass(data: Dataset, studentId: unknown) {
  return getBillingIndex(data).primaryClassByStudent.get(studentId);
}
// Harga sesi kelas (kadar khas kelas, jika tidak kadar program + tempoh jadual).
export function classFee(data: Dataset, classId: unknown, day: string) {
  const override = classRateOverride(data, classId, day).fee_sen;
  if (override != null) return override;
  const idx = getBillingIndex(data);
  const cls = idx.classesById.get(classId);
  const code = idx.programsById.get(cls?.program_id)?.code;
  const minutes = idx.scheduleMinutesByClass.get(classId) ?? 30;
  const stored = data.program_fee_rates ?? [];
  const rates = (stored.length
    ? stored
    : feeReference.map(([program_code, duration_minutes, amount_sen]) => ({
        id: `${program_code}-${duration_minutes}`,
        program_code,
        duration_minutes,
        amount_sen,
        effective_from: '2000-01-01',
      }))) as unknown as Rate[];
  try {
    return Number(findRate(rates, String(code), minutes, day).amount_sen);
  } catch {
    return null;
  }
}

// Demo: invois sesi penjaga (semua jika `guardians` kosong) — sama seperti session_invoice_for.
export function demoSessionInvoices(
  next: Dataset,
  period: string,
  id: string,
  guardians?: unknown[],
) {
  const rows = feeRows(next, period).filter(
    (f) => f.guardianId && f.rate_sen !== null && (!guardians || guardians.includes(f.guardianId)),
  );
  next.session_credit_uses ||= [];
  for (const gid of new Set(rows.map((f) => f.guardianId!))) {
    const base = `sessions:${period}:${gid}`;
    const mine = next.invoices.filter(
      (i) =>
        i.status !== 'void' &&
        (i.idempotency_key === base || String(i.idempotency_key).startsWith(`${base}:`)),
    );
    // Bayaran yang ditolak/dibalikkan tidak mengunci invois.
    const paidSome = (i: Row) =>
      (next.payment_allocations || []).some(
        (a) =>
          a.invoice_id === i.id &&
          !['rejected', 'reversed'].includes(
            String(next.payments.find((p) => p.id === a.payment_id)?.status),
          ),
      );
    const open = mine
      .filter((i) => ['issued', 'draft', 'overdue'].includes(String(i.status)) && !paidSome(i))
      .slice(-1)[0];
    // Sesi yang sudah dibilkan dikira mengikut murid (sama seperti migrasi 48), bukan teks/harga.
    const billed = new Map<unknown, number>();
    for (const x of next.invoice_items)
      if (x.invoice_id !== open?.id && mine.some((i) => i.id === x.invoice_id))
        billed.set(x.student_id, (billed.get(x.student_id) ?? 0) + Number(x.quantity));
    // Kredit sesi menampung sesi yang belum dibilkan (dikira semula setiap kali).
    const mineRows = rows.filter((f) => f.guardianId === gid);
    next.session_credit_uses = next.session_credit_uses.filter(
      (u) => !(u.guardian_id === gid && u.period === period),
    );
    billingIndexCache.delete(next);
    for (const sid of new Set(mineRows.map((f) => f.studentId))) {
      const count = mineRows.filter((f) => f.studentId === sid).reduce((n, f) => n + f.sessions, 0);
      const remaining = count - (billed.get(sid) ?? 0);
      const used = Math.max(0, Math.min(remaining, creditBalance(next, sid, period, period)));
      if (used > 0) {
        next.session_credit_uses.push({
          id: `${id}-use-${sid}`,
          guardian_id: gid,
          student_id: sid,
          period,
          sessions: used,
        });
        billingIndexCache.delete(next);
        billed.set(sid, (billed.get(sid) ?? 0) + used);
      }
    }
    const rest = mineRows
      .map((f) => {
        const skip = Math.min(billed.get(f.studentId) ?? 0, f.sessions);
        billed.set(f.studentId, (billed.get(f.studentId) ?? 0) - skip);
        return { f, quantity: f.sessions - skip };
      })
      .filter((x) => x.quantity > 0);
    if (!rest.length) {
      if (open) open.status = 'void';
      continue;
    }
    let key = base;
    for (let k = 2; next.invoices.some((i) => i.idempotency_key === key); k++) key = `${base}:${k}`;
    const invId = open?.id || `${id}-${gid}`;
    next.invoice_items = next.invoice_items.filter((x) => x.invoice_id !== invId);
    rest.forEach(({ f, quantity }, k) =>
      next.invoice_items.push({
        id: `${invId}-${k}`,
        invoice_id: invId,
        student_id: f.studentId,
        description: `${f.student} · ${f.program} (${f.minutes} minit)`,
        quantity,
        unit_price_sen: f.rate_sen,
        discount_sen: 0,
      }),
    );
    const total = rest.reduce((n, x) => n + x.quantity * Number(x.f.rate_sen), 0);
    if (open) open.total_sen = total;
    else
      next.invoices.push({
        id: invId,
        number: `DEMO-${next.invoices.length + 1}`,
        guardian_id: gid,
        total_sen: total,
        period: period,
        due_on: `${period}-28`,
        status: 'issued',
        idempotency_key: key,
      });
  }
  billingIndexCache.delete(next);
}

// Kredit wang keluarga (sen, migrasi 60): lebihan bayaran yang tidak cukup untuk satu sesi, dibawa ke
// bayaran seterusnya. = jumlah (carry_out_sen - carry_in_sen) bagi bayaran disahkan penjaga itu.
export function familyMoneyCredit(data: Dataset, guardianId: unknown) {
  let n = 0;
  for (const p of data.payments ?? [])
    if (p.guardian_id === guardianId && p.status === 'verified')
      n += Number(p.carry_out_sen || 0) - Number(p.carry_in_sen || 0);
  return Math.max(0, n);
}

// Demo: record_family_payment — satu amaun keluarga (null = baki penuh): baki invois tertua dahulu,
// lebihan menjadi kredit sesi bergilir antara anak.
export function demoFamilyPayment(next: Dataset, payload: Record<string, unknown>, id: string) {
  const period = String(payload.billing_period);
  const gid = payload.guardian;
  demoSessionInvoices(next, period, `${id}-inv`, [gid]);
  const kids = (next.student_guardians ?? [])
    .filter((l) => l.guardian_id === gid && l.is_billing_contact)
    .map((l) => next.students.find((x) => x.id === l.student_id))
    .filter((x): x is Row => !!x && x.status !== 'archived')
    .sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)));
  const due = next.invoices
    .filter(
      (i) =>
        i.guardian_id === gid &&
        i.period === period &&
        !['void', 'draft'].includes(String(i.status)),
    )
    .flatMap((inv) =>
      kids
        .map((k) => {
          const items = next.invoice_items.filter(
            (x) => x.invoice_id === inv.id && x.student_id === k.id,
          );
          const value = items.reduce(
            (v, x) => v + (Number(x.total_sen) || Number(x.quantity) * Number(x.unit_price_sen)),
            0,
          );
          return {
            inv,
            sid: k.id,
            qty: sum(items, 'quantity'),
            value,
            ...childInvoicePaid(next, inv, k.id),
          };
        })
        .filter((x) => x.qty > 0),
    );
  const owed = due.reduce((n, x) => n + Math.max(0, x.value - x.amount), 0);
  // Migrasi 60: kredit wang terdahulu digabung dengan amaun baharu; kosong = baki ditolak kredit wang.
  const carry = familyMoneyCredit(next, gid);
  const total = payload.amount_sen == null ? Math.max(0, owed - carry) : Number(payload.amount_sen);
  if (!(total > 0)) {
    if (carry > 0 && owed > 0)
      throw new Error(
        `Kredit wang RM ${(carry / 100).toFixed(2)} sudah menampung baki bulan ini. Masukkan amaun jika ibu bapa membayar lebih awal.`,
      );
    throw new Error(
      'Tiada baki untuk dibayar bulan ini. Masukkan amaun jika ibu bapa membayar lebih awal.',
    );
  }
  let a = total + carry;
  const pid = `${id}-pay`;
  next.payment_sessions ||= [];
  next.session_credits ||= [];
  const rows: Row[] = [];
  const allocs = new Map<unknown, number>();
  for (const x of due) {
    if (a <= 0) break;
    const take = Math.min(a, Math.max(0, x.value - x.amount));
    if (take <= 0) continue;
    const got = Math.min(x.qty, Math.floor(((x.amount + take) * x.qty) / x.value)) - x.sessions;
    rows.push({
      id: `${pid}-${String(x.inv.id)}-${String(x.sid)}`,
      payment_id: pid,
      invoice_id: x.inv.id,
      student_id: x.sid,
      sessions: Math.max(0, got),
      amount_sen: take,
    });
    allocs.set(x.inv.id, (allocs.get(x.inv.id) ?? 0) + take);
    a -= take;
  }
  const credits = new Map<unknown, { n: number; fee: number }>();
  if (a > 0) {
    const fees = kids
      .map((k) => ({ sid: k.id, fee: classFee(next, primaryClass(next, k.id), `${period}-01`) }))
      .filter((x): x is { sid: string; fee: number } => !!x.fee && x.fee > 0);
    for (let progress = fees.length > 0; progress && a > 0;) {
      progress = false;
      for (const f of fees)
        if (a >= f.fee) {
          const c = credits.get(f.sid) ?? { n: 0, fee: f.fee };
          c.n += 1;
          credits.set(f.sid, c);
          a -= f.fee;
          progress = true;
        }
    }
    // Baki yang tidak cukup untuk satu sesi kekal sebagai kredit wang keluarga.
  }
  next.payments.push({
    id: pid,
    guardian_id: gid,
    paid_on: payload.paid_on,
    method: 'bank_transfer',
    amount_sen: total,
    reference: null,
    status: 'verified',
    period,
    carry_in_sen: carry,
    carry_out_sen: Math.max(0, a),
  });
  next.payment_sessions.push(...rows);
  for (const [sid, c] of credits)
    next.session_credits.push({
      id: `${pid}-credit-${String(sid)}`,
      guardian_id: gid,
      student_id: sid,
      period,
      sessions: c.n,
      unit_price_sen: c.fee,
      payment_id: pid,
      class_id: primaryClass(next, sid),
    });
  for (const [invId, amount] of allocs) {
    const inv = next.invoices.find((x) => x.id === invId)!;
    const left = invoiceBalance(inv, next.payments, next.payment_allocations).outstanding;
    const take = Math.min(amount, Math.max(0, left));
    if (take > 0)
      next.payment_allocations.push({
        id: `${pid}-alloc-${String(invId)}`,
        payment_id: pid,
        invoice_id: invId,
        amount_sen: take,
      });
    const paid = invoiceBalance(inv, next.payments, next.payment_allocations).paid;
    inv.status = paid >= Number(inv.total_sen) ? 'paid' : paid > 0 ? 'partially_paid' : inv.status;
  }
  next.receipts.push({
    id: `${pid}-receipt`,
    payment_id: pid,
    number: `DEMO-RCT-${next.receipts.length + 1}`,
    details: { amount_sen: total, carry_in_sen: carry, carry_out_sen: Math.max(0, a) },
    status: 'valid',
  });
  billingIndexCache.delete(next);
}

// Demo: edit_family_payment (migrasi 61) — balikkan bayaran keluarga dan, jika amaun diberi, rekod semula.
export function demoEditFamilyPayment(next: Dataset, payload: Record<string, unknown>, id: string) {
  const p = next.payments.find((x) => x.id === payload.pid);
  if (!p || p.status !== 'verified') throw new Error('Bayaran tidak ditemui atau telah dibatalkan');
  const period = String(p.period || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period))
    throw new Error('Bayaran ini bukan bayaran yuran keluarga');
  const amount = payload.amount_sen == null ? null : Number(payload.amount_sen);
  p.status = 'reversed';
  p.reversal_reason =
    amount == null
      ? 'Dibatalkan oleh admin (salah rekod)'
      : `Dibetulkan oleh admin: RM ${(Number(p.amount_sen) / 100).toFixed(2)} → RM ${(amount / 100).toFixed(2)}`;
  for (const r of next.receipts) if (r.payment_id === p.id) r.status = 'void';
  billingIndexCache.delete(next);
  for (const al of next.payment_allocations.filter((x) => x.payment_id === p.id)) {
    const inv = next.invoices.find((x) => x.id === al.invoice_id);
    if (!inv) continue;
    const paid = invoiceBalance(inv, next.payments, next.payment_allocations).paid;
    inv.status = paid >= Number(inv.total_sen) ? 'paid' : paid > 0 ? 'partially_paid' : 'issued';
  }
  if (amount == null) demoSessionInvoices(next, period, `${id}-inv`, [p.guardian_id]);
  else
    demoFamilyPayment(
      next,
      {
        billing_period: period,
        guardian: p.guardian_id,
        paid_on: payload.paid_on || p.paid_on,
        amount_sen: amount,
      },
      id,
    );
  billingIndexCache.delete(next);
}
