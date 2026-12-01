import {
  Dataset,
  Row,
  ReportCode,
  Role,
  ORGANIZATION,
  REPORTS,
  allowedReport,
  safeCell,
  monthBounds,
  dateLabel,
  statusLabel,
  findRate,
  klDay,
  skillCodes,
  pickedCodes,
  Rate,
  feeReference,
} from './core';
export type Report = {
  code: ReportCode;
  title: string;
  month: string;
  headers: string[];
  rows: (string | number)[][];
  total_sen: number;
  generated_at: string;
  generated_by: string;
  demo: boolean;
};
// Elaun automatik (keputusan pengguna Okt 2026): tiada semakan manual. Sesi selesai dibayar
// sekali mengikut kadar program + tempoh pada tarikh sesi. Hadir, Lewat, Ganti dan Tidak hadir
// dibayar; Cuti bermaklum tidak dibayar. Sesi tanpa kadar dipaparkan dengan rate_sen null.
// Kadar khas (migrasi 38). Baris sejarah dengan effective_from terbesar <= tarikh sesi (KL)
// terpakai; seri dipecahkan oleh created_at terkini. Medan null = guna kadar standard.
type OverrideIndex = {
  classLen: number;
  tutorLen: number;
  byClass: Map<unknown, Row[]>;
  byTutor: Map<unknown, Row[]>;
};
const overrideCache = new WeakMap<Dataset, OverrideIndex>();
function getOverrideIndex(data: Dataset): OverrideIndex {
  const cRows = data.class_rate_overrides ?? [];
  const tRows = data.tutor_rate_overrides ?? [];
  const existing = overrideCache.get(data);
  if (existing && existing.classLen === cRows.length && existing.tutorLen === tRows.length) {
    return existing;
  }
  const byClass = new Map<unknown, Row[]>();
  for (const r of cRows) {
    const list = byClass.get(r.class_id);
    if (list) list.push(r);
    else byClass.set(r.class_id, [r]);
  }
  const byTutor = new Map<unknown, Row[]>();
  for (const r of tRows) {
    const list = byTutor.get(r.staff_id);
    if (list) list.push(r);
    else byTutor.set(r.staff_id, [r]);
  }
  const next: OverrideIndex = { classLen: cRows.length, tutorLen: tRows.length, byClass, byTutor };
  overrideCache.set(data, next);
  return next;
}
function latestEffective(rows: Row[] | undefined, day: string) {
  if (!rows?.length) return undefined;
  let best: Row | undefined;
  for (const r of rows) {
    const eff = String(r.effective_from);
    if (eff > day) continue;
    if (
      !best ||
      eff > String(best.effective_from) ||
      (eff === String(best.effective_from) &&
        String(r.created_at ?? '') > String(best.created_at ?? ''))
    ) {
      best = r;
    }
  }
  return best;
}
export function classRateOverride(data: Dataset, classId: unknown, day: string) {
  const row = latestEffective(getOverrideIndex(data).byClass.get(classId), day);
  const sen = (v: unknown) => (v == null || v === '' ? null : Number(v));
  return { fee_sen: sen(row?.fee_sen), allowance_sen: sen(row?.allowance_sen) };
}
export function tutorRateAdjustment(data: Dataset, staffId: unknown, day: string) {
  const row = latestEffective(getOverrideIndex(data).byTutor.get(staffId), day);
  return row ? Number(row.adjustment_sen) || 0 : 0;
}
// Elaun sesi: kadar kelas khas jika ada; jika tidak, kadar standard + pelarasan tutor (minimum 0).
export function effectiveAllowance(
  data: Dataset,
  standard: number | null,
  classId: unknown,
  staffId: unknown,
  day: string,
) {
  const override = classRateOverride(data, classId, day).allowance_sen;
  if (override != null) return override;
  if (standard == null) return null;
  return Math.max(0, standard + tutorRateAdjustment(data, staffId, day));
}
export const PAYABLE_ATTENDANCE = ['present', 'late', 'makeup', 'absent'];
export type AllowanceRow = {
  session: Row;
  tutorId: string;
  label: string;
  minutes: number;
  attendance: string;
  rate_sen: number | null;
  payable_sen: number;
};
export function allowanceRows(data: Dataset, month: string): AllowanceRow[] {
  const { start, end } = monthBounds(month);
  const all = (table: string) => data[table] ?? [];
  const rates = all('tutor_allowance_rates') as unknown as Rate[];
  const startMs = Date.parse(start);
  const endMs = Date.parse(end);
  const classes = new Map(all('classes').map((c) => [c.id, c] as [unknown, Row]));
  const programs = new Map(all('programs').map((p) => [p.id, p] as [unknown, Row]));
  const marksBySession = new Map<unknown, Row[]>();
  for (const a of all('attendance')) {
    const list = marksBySession.get(a.session_id);
    if (list) list.push(a);
    else marksBySession.set(a.session_id, [a]);
  }
  return all('class_sessions')
    .filter((s) => {
      const t = Date.parse(String(s.starts_at));
      return s.status === 'completed' && t >= startMs && t < endMs;
    })
    .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)))
    .map((s) => {
      const cls = classes.get(s.class_id);
      const program = programs.get(cls?.program_id);
      const minutes =
        (new Date(String(s.ends_at)).getTime() - new Date(String(s.starts_at)).getTime()) / 60000;
      const marks = marksBySession.get(s.id) ?? [];
      const paid = marks.some((a) => PAYABLE_ATTENDANCE.includes(String(a.status)));
      const day = klDay(String(s.starts_at));
      let standard: number | null = null;
      try {
        standard = Number(findRate(rates, String(program?.code), minutes, day).amount_sen);
      } catch {
        standard = null;
      }
      const rate = effectiveAllowance(data, standard, s.class_id, s.tutor_id, day);
      return {
        session: s,
        tutorId: String(s.tutor_id),
        label: String(cls?.name ?? '—'),
        minutes,
        attendance:
          marks.length === 1
            ? statusLabel(marks[0].status)
            : `${marks.filter((a) => PAYABLE_ATTENDANCE.includes(String(a.status))).length}/${marks.length} dibayar`,
        rate_sen: rate,
        payable_sen: paid && rate ? rate : 0,
      };
    });
}
// Yuran ibu bapa ikut sesi yang dijalankan (sama seperti generate_session_invoices dalam DB):
// Hadir, Lewat, Ganti dan Tidak hadir dicaj; Cuti bermaklum tidak. Satu baris bagi murid × program × tempoh.
export const CHARGEABLE_ATTENDANCE = ['present', 'late', 'makeup', 'absent'];
export type FeeRow = {
  studentId: string;
  student: string;
  program: string;
  minutes: number;
  sessions: number;
  rate_sen: number | null;
  total_sen: number;
  guardianId: string | null;
};
export function feeRows(data: Dataset, month: string): FeeRow[] {
  const { start, end } = monthBounds(month);
  const all = (table: string) => data[table] ?? [];
  const stored = all('program_fee_rates');
  const rates: Row[] = stored.length
    ? stored
    : feeReference.map(([program_code, duration_minutes, amount_sen]) => ({
        id: `${program_code}-${duration_minutes}`,
        program_code,
        duration_minutes,
        amount_sen,
        effective_from: '2000-01-01',
      }));
  const groups = new Map<string, FeeRow>();
  // Indeks id → baris (elak carian linear bagi setiap kehadiran).
  const index = (table: string) => new Map(all(table).map((r) => [r.id, r] as [unknown, Row]));
  const startMs = Date.parse(start);
  const endMs = Date.parse(end);
  const sessions = new Map(
    all('class_sessions')
      .filter((s) => {
        const t = Date.parse(String(s.starts_at));
        return s.status === 'completed' && t >= startMs && t < endMs;
      })
      .map((s) => [s.id, s] as [unknown, Row]),
  );
  const classes = index('classes');
  const programs = index('programs');
  const students = index('students');
  const billingGuardianByStudent = new Map<unknown, string>();
  for (const l of all('student_guardians')) {
    if (l.is_billing_contact && !billingGuardianByStudent.has(l.student_id)) {
      billingGuardianByStudent.set(l.student_id, String(l.guardian_id || ''));
    }
  }
  for (const a of all('attendance')) {
    if (!CHARGEABLE_ATTENDANCE.includes(String(a.status))) continue;
    const s = sessions.get(a.session_id);
    if (!s) continue;
    const t = new Date(String(s.starts_at));
    const cls = classes.get(s.class_id);
    const program = programs.get(cls?.program_id);
    const minutes = (new Date(String(s.ends_at)).getTime() - t.getTime()) / 60000;
    const day = klDay(String(s.starts_at));
    const rate = rates.find(
      (r) =>
        r.program_code === program?.code &&
        Number(r.duration_minutes) === minutes &&
        String(r.effective_from) <= day &&
        (!r.effective_to || String(r.effective_to) >= day),
    );
    // Kadar kelas khas mengatasi kadar program (juga apabila tiada kadar standard).
    const fee =
      classRateOverride(data, s.class_id, day).fee_sen ?? (rate ? Number(rate.amount_sen) : null);
    const key = `${a.student_id}|${program?.id}|${minutes}|${fee}`;
    const row = groups.get(key) || {
      studentId: String(a.student_id),
      student: String(students.get(a.student_id)?.full_name || '—'),
      program: String(program?.name || '—'),
      minutes,
      sessions: 0,
      rate_sen: fee,
      total_sen: 0,
      guardianId: billingGuardianByStudent.get(a.student_id) || null,
    };
    row.sessions += 1;
    row.total_sen += row.rate_sen || 0;
    groups.set(key, row);
  }
  return [...groups.values()].sort((x, y) => x.student.localeCompare(y.student));
}
export function buildReport(
  data: Dataset,
  code: ReportCode,
  month: string,
  role: Role,
  by: string,
  demo = false,
): Report {
  if (!allowedReport(role, code)) throw new Error('Laporan tidak dibenarkan');
  const { start, end } = monthBounds(month);
  const startMs = Date.parse(start);
  const endMs = Date.parse(end);
  const all = (table: string) => data[table] ?? [];
  const tableMaps: Record<string, Map<unknown, Row>> = {};
  const byId = (table: string) =>
    (tableMaps[table] ??= new Map(all(table).map((r) => [r.id, r] as [unknown, Row])));
  const find = (table: string, id: unknown, key: string) =>
    String(byId(table).get(id)?.[key] ?? '—');
  const sessions = all('class_sessions').filter((s) => {
    const t = Date.parse(String(s.starts_at));
    return t >= startMs && t < endMs;
  });
  const sessionById = new Map<unknown, Row>(sessions.map((s) => [s.id, s]));
  const inMonth = (r: Row) => sessionById.has(r.session_id);
  let headers: string[] = [],
    rows: (string | number)[][] = [],
    total_sen = 0;
  const optionMap = new Map<unknown, string>(
    all('assessment_options').map((o) => [o.code, String(o.label)]),
  );
  const option = (code: unknown) => (code == null ? '—' : String(optionMap.get(code) ?? code));
  const sessionProgram = (s: Row) =>
    byId('programs').get(byId('classes').get(s.class_id)?.program_id);
  const invoiceBalanceFast = () => {
    const verified = new Set<unknown>(
      all('payments')
        .filter((p) => p.status === 'verified')
        .map((p) => p.id),
    );
    const paidByInvoice = new Map<unknown, number>();
    for (const a of all('payment_allocations')) {
      if (!verified.has(a.payment_id)) continue;
      paidByInvoice.set(
        a.invoice_id,
        (paidByInvoice.get(a.invoice_id) || 0) + Number(a.amount_sen),
      );
    }
    return (inv: Row) => {
      const invoiced = Number(inv.total_sen || 0);
      const paid = paidByInvoice.get(inv.id) || 0;
      return { invoiced, paid, outstanding: Math.max(0, invoiced - paid) };
    };
  };
  if (code === 'monthly_teaching') {
    headers = ['Tarikh', 'Tutor', 'Murid', 'Program', 'Tempoh min', 'Kehadiran', 'Nota'];
    const enrollmentsByClass = new Map<unknown, Row[]>();
    for (const e of all('enrollments')) {
      const list = enrollmentsByClass.get(e.class_id);
      if (list) list.push(e);
      else enrollmentsByClass.set(e.class_id, [e]);
    }
    const markByKey = new Map<string, Row>();
    for (const a of all('attendance')) {
      if (!sessionById.has(a.session_id)) continue;
      markByKey.set(`${String(a.session_id)}\0${String(a.student_id)}`, a);
    }
    // Hanya kelas yang dilaksanakan: slot jadual yang tidak direkod tidak dilaporkan (jadual fleksibel).
    rows = [...sessions]
      .filter((s) => s.status === 'completed')
      .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)))
      .flatMap((s) => {
        const dayPrefix = String(s.starts_at).slice(0, 10);
        const dur = (Date.parse(String(s.ends_at)) - Date.parse(String(s.starts_at))) / 60000;
        const tutorName = find('staff_profiles', s.tutor_id, 'display_name');
        const progName = String(sessionProgram(s)?.name ?? '—');
        const dateStr = dateLabel(String(s.starts_at));
        const topic = String(s.topic ?? '');
        return (enrollmentsByClass.get(s.class_id) ?? [])
          .filter(
            (e) =>
              e.starts_on &&
              String(e.starts_on) <= dayPrefix &&
              (!e.ends_on || String(e.ends_on) >= dayPrefix),
          )
          .map((e) => {
            const mark = markByKey.get(`${String(s.id)}\0${String(e.student_id)}`);
            return [
              dateStr,
              tutorName,
              find('students', e.student_id, 'full_name'),
              progName,
              dur,
              mark ? statusLabel(mark.status) : '—',
              topic,
            ];
          });
      });
  } else if (code === 'attendance') {
    headers = ['Tarikh', 'Murid', 'Program', 'Kehadiran', 'Catatan'];
    rows = all('attendance')
      .filter(inMonth)
      .map((a) => {
        const s = sessionById.get(a.session_id)!;
        return [
          dateLabel(String(s.starts_at)),
          find('students', a.student_id, 'full_name'),
          String(sessionProgram(s)?.name ?? '—'),
          statusLabel(a.status),
          String(a.reason ?? ''),
        ];
      });
  } else if (code === 'student_progress') {
    headers = [
      'Tarikh',
      'Murid',
      'Kemahiran / topik',
      'Skala',
      'Penglibatan',
      'Fokus',
      'Ulasan',
      'Status',
    ];
    rows = all('generated_parent_comments')
      .filter(inMonth)
      .filter((c) => role !== 'guardian' || c.status === 'published')
      .map((c) => {
        const a = (c.selections || {}) as Record<string, unknown>;
        return [
          dateLabel(String(sessionById.get(c.session_id)!.starts_at)),
          find('students', c.student_id, 'full_name'),
          a.topic ? String(a.topic) : skillCodes(a).map(option).join(', '),
          Array.isArray(a.masteries) && a.masteries.length > 1
            ? `${Math.min(...(a.masteries as number[]))}–${Math.max(...(a.masteries as number[]))}`
            : typeof a.mastery === 'number'
              ? a.mastery
              : 'Belum dinilai',
          pickedCodes(a, 'participations', 'participation').map(option).join(', ') || '—',
          pickedCodes(a, 'focuses', 'focus').map(option).join(', ') || '—',
          String(c.text),
          statusLabel(c.status),
        ];
      });
  } else if (code === 'tutor_workload') {
    headers = [
      'Tutor',
      'Dirancang',
      'Dilaksana',
      'Dilaporkan',
      'Disahkan',
      'Diluluskan',
      'Dibayar',
    ];
    const byTutor = new Map<unknown, Row[]>();
    for (const s of sessions) {
      const list = byTutor.get(s.tutor_id);
      if (list) list.push(s);
      else byTutor.set(s.tutor_id, [s]);
    }
    rows = [...byTutor.entries()].map(([t, ss]) => [
      find('staff_profiles', t, 'display_name'),
      ss.length,
      ss.filter((s) => s.status === 'completed').length,
      ss.filter((s) => s.review_status === 'reported').length,
      ss.filter((s) => ['verified', 'approved', 'paid'].includes(String(s.review_status))).length,
      ss.filter((s) => ['approved', 'paid'].includes(String(s.review_status))).length,
      ss.filter((s) => s.review_status === 'paid').length,
    ]);
  } else if (code === 'tutor_allowance') {
    headers = [
      'Tarikh',
      'Tutor',
      'Murid · Program',
      'Tempoh min',
      'Kehadiran',
      'Kadar (sen)',
      'Layak dibayar (sen)',
    ];
    rows = allowanceRows(data, month).map((r) => {
      total_sen += r.payable_sen;
      return [
        dateLabel(String(r.session.starts_at)),
        find('staff_profiles', r.tutorId, 'display_name'),
        r.label,
        r.minutes,
        r.attendance,
        r.rate_sen ?? 'Tiada kadar',
        r.payable_sen,
      ];
    });
  } else if (code === 'tutor_payout') {
    headers = ['Tutor', 'Bulan', 'Jenis', 'Amaun (sen)', 'Rujukan', 'Tarikh'];
    const monthBatches = new Set<unknown>(
      all('tutor_payout_batches')
        .filter((b) => b.period === month)
        .map((b) => b.id),
    );
    rows = all('tutor_payouts')
      .filter((p) => monthBatches.has(p.batch_id))
      .map((p) => {
        total_sen += Number(p.amount_sen);
        return [
          find('staff_profiles', p.tutor_id, 'display_name'),
          month,
          'Bayaran elaun',
          Number(p.amount_sen),
          String(p.reference),
          dateLabel(String(p.paid_at)),
        ];
      });
    for (const adjustment of all('tutor_adjustments').filter((a) => {
      if (!a.checker_id || !a.paid_at) return false;
      const t = Date.parse(String(a.paid_at));
      return t >= startMs && t < endMs;
    })) {
      total_sen += Number(adjustment.amount_sen);
      rows.push([
        find('staff_profiles', adjustment.tutor_id, 'display_name'),
        month,
        'Pelarasan',
        Number(adjustment.amount_sen),
        String(adjustment.payment_reference),
        dateLabel(String(adjustment.paid_at)),
      ]);
    }
  } else if (code === 'student_fees') {
    headers = [
      'Invois',
      'Penjaga',
      'Bulan',
      'Jumlah (sen)',
      'Bayaran disahkan (sen)',
      'Baki (sen)',
      'Tarikh akhir',
      'Status',
    ];
    const balanceOf = invoiceBalanceFast();
    rows = all('invoices')
      .filter((i) => i.period === month && !['draft', 'void'].includes(String(i.status)))
      .map((i) => {
        const b = balanceOf(i);
        total_sen += b.outstanding;
        return [
          String(i.number),
          find('guardians', i.guardian_id, 'full_name'),
          month,
          b.invoiced,
          b.paid,
          b.outstanding,
          dateLabel(String(i.due_on)),
          statusLabel(i.status),
        ];
      });
  } else if (code === 'cash_collection') {
    headers = [
      'Tarikh',
      'Kaedah',
      'Rujukan',
      'Bayaran (sen)',
      'Diperuntukkan (sen)',
      'Kredit belum diperuntukkan (sen)',
    ];
    const allocByPayment = new Map<unknown, number>();
    for (const a of all('payment_allocations')) {
      allocByPayment.set(
        a.payment_id,
        (allocByPayment.get(a.payment_id) || 0) + Number(a.amount_sen),
      );
    }
    rows = all('payments')
      .filter((p) => p.status === 'verified' && String(p.paid_on).startsWith(month))
      .map((p) => {
        const allocated = allocByPayment.get(p.id) || 0;
        total_sen += Number(p.amount_sen);
        return [
          dateLabel(String(p.paid_on)),
          String(p.method),
          String(p.reference ?? ''),
          Number(p.amount_sen),
          allocated,
          Number(p.amount_sen) - allocated,
        ];
      });
  } else {
    headers = ['Ukuran', 'Nilai', 'Unit'];
    const inv = all('invoices').filter(
      (i) => i.period === month && !['draft', 'void'].includes(String(i.status)),
    );
    const balanceOf = invoiceBalanceFast();
    rows = [
      ['Murid aktif', all('students').filter((s) => s.status === 'active').length, 'murid'],
      ['Kelas aktif', all('classes').filter((c) => c.active).length, 'kelas'],
      ['Sesi dilaksana', sessions.filter((s) => s.status === 'completed').length, 'sesi'],
      ['Jumlah dibilkan', inv.reduce((n, i) => n + Number(i.total_sen), 0), 'sen'],
      ['Baki belum bayar', inv.reduce((n, i) => n + balanceOf(i).outstanding, 0), 'sen'],
    ];
  }
  return {
    code,
    title: REPORTS[code],
    month,
    headers,
    rows,
    total_sen,
    generated_at: new Date().toISOString(),
    generated_by: by,
    demo,
  };
}
export function reportMetadata(r: Report) {
  return [
    ['Akademi', ORGANIZATION],
    ['Laporan', r.title],
    ['Bulan', r.month],
    ['Dijana oleh', r.generated_by],
    ['Dijana pada', r.generated_at],
    ['Zon masa', 'Asia/Kuala_Lumpur'],
    ['Jumlah baris', r.rows.length],
    ['Unit wang', 'RM (dikira daripada integer sen)'],
    ['Jumlah laporan (RM)', r.total_sen / 100],
    ['Versi skema', '1'],
    ['Mod', r.demo ? 'DEMO FIKSYEN' : 'Pangkalan data berizin'],
  ];
}
export function toCsv(r: Report) {
  return (
    '\uFEFF' +
    [r.headers, ...r.rows]
      .map((row) => row.map((v) => `"${String(safeCell(v)).replace(/"/g, '""')}"`).join(','))
      .join('\r\n')
  );
}
