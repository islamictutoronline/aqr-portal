import { Dataset, Row, klDay } from './core';
import { CHARGEABLE_ATTENDANCE } from './reporting';
import { primaryClass, studentCarry } from './billing';
// Sesi dikira ikut bulan (migrasi 50, sama seperti private.class_quota / quota_used dalam DB):
// kuota sesi sebulan setiap kelas; Hadir, Lewat, Ganti dan Tidak hadir dikira, Cuti bermaklum tidak.
// Sesi tambahan (class_sessions.extra) yang disahkan tutor dibenarkan melebihi kuota (cth. 5/4).
export const countsTowardQuota = (status: unknown) =>
  CHARGEABLE_ATTENDANCE.includes(String(status));

const pairKey = (a: unknown, b: unknown) => `${String(a)}\0${String(b)}`;

type QuotaIndex = {
  stamp: string;
  classesById: Map<unknown, Row>;
  schedulesByClass: Map<unknown, Row[]>;
  firstStudentByClass: Map<unknown, unknown>;
  sessionsById: Map<unknown, Row>;
  countedByClassMonth: Map<string, Set<unknown>>;
  closuresByStaffMonth: Map<string, Row>;
};
const quotaIndexCache = new WeakMap<Dataset, QuotaIndex>();

const quotaStamp = (data: Dataset) =>
  `${data.classes?.length ?? 0}:${data.class_schedules?.length ?? 0}:${data.enrollments?.length ?? 0}:${data.attendance?.length ?? 0}:${data.class_sessions?.length ?? 0}:${data.tutor_month_closures?.length ?? 0}`;

function getQuotaIndex(data: Dataset): QuotaIndex {
  const stamp = quotaStamp(data);
  const cached = quotaIndexCache.get(data);
  if (cached && cached.stamp === stamp) return cached;

  const classesById = new Map((data.classes ?? []).map((c) => [c.id, c] as [unknown, Row]));
  const schedulesByClass = new Map<unknown, Row[]>();
  for (const r of data.class_schedules ?? []) {
    const list = schedulesByClass.get(r.class_id);
    if (list) list.push(r);
    else schedulesByClass.set(r.class_id, [r]);
  }
  const firstStudentByClass = new Map<unknown, unknown>();
  for (const e of data.enrollments ?? []) {
    if (!firstStudentByClass.has(e.class_id)) firstStudentByClass.set(e.class_id, e.student_id);
  }
  const chargeableSessions = new Set<unknown>();
  for (const a of data.attendance ?? []) {
    if (CHARGEABLE_ATTENDANCE.includes(String(a.status))) chargeableSessions.add(a.session_id);
  }
  const sessionsById = new Map<unknown, Row>();
  const countedByClassMonth = new Map<string, Set<unknown>>();
  for (const s of data.class_sessions ?? []) {
    sessionsById.set(s.id, s);
    if (!['cancelled', 'rescheduled'].includes(String(s.status)) && chargeableSessions.has(s.id)) {
      const key = pairKey(s.class_id, klDay(String(s.starts_at)).slice(0, 7));
      let set = countedByClassMonth.get(key);
      if (!set) {
        set = new Set();
        countedByClassMonth.set(key, set);
      }
      set.add(s.id);
    }
  }
  const closuresByStaffMonth = new Map<string, Row>();
  for (const k of data.tutor_month_closures ?? []) {
    const key = pairKey(k.staff_id, k.period);
    if (!closuresByStaffMonth.has(key)) closuresByStaffMonth.set(key, k);
  }

  const index: QuotaIndex = {
    stamp,
    classesById,
    schedulesByClass,
    firstStudentByClass,
    sessionsById,
    countedByClassMonth,
    closuresByStaffMonth,
  };
  quotaIndexCache.set(data, index);
  return index;
}

// Kuota asas kelas. Tanpa nilai tersimpan: 4 × slot mingguan yang masih aktif.
export function baseQuota(
  data: Dataset,
  classId: unknown,
  today = klDay(new Date().toISOString()),
) {
  const idx = getQuotaIndex(data);
  const cls = idx.classesById.get(classId);
  const stored = Number(cls?.sessions_per_month);
  if (stored > 0) return stored;
  const slots = (idx.schedulesByClass.get(classId) ?? []).filter(
    (r) => !r.effective_to || String(r.effective_to) >= today,
  ).length;
  return 4 * Math.min(7, Math.max(1, slots));
}
// Sesi ganti (migrasi 52): sesi yang sudah dibayar bulan lepas tetapi belum dilaksanakan. Hanya kelas
// individu yang menjadi kelas utama murid (sama seperti private.quota_carry).
export function prevMonth(month: string) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}
export function quotaCarry(data: Dataset, classId: unknown, month: string): number {
  const idx = getQuotaIndex(data);
  const cls = idx.classesById.get(classId);
  if (cls?.mode !== 'one_to_one') return 0;
  const student = idx.firstStudentByClass.get(classId);
  if (!student || primaryClass(data, student) !== classId) return 0;
  return studentCarry(data, student, month);
}
// Kuota bulan = kuota asas + sesi ganti.
export function classQuota(data: Dataset, classId: unknown, month: string) {
  return baseQuota(data, classId) + quotaCarry(data, classId, month);
}
// Sesi kelas dalam bulan (YYYY-MM, tarikh KL) yang sudah dikira dalam kuota, kecuali sesi `skip`.
export function quotaUsed(data: Dataset, classId: unknown, month: string, skip?: unknown) {
  const set = getQuotaIndex(data).countedByClassMonth.get(pairKey(classId, month));
  if (!set) return 0;
  return skip !== undefined && set.has(skip) ? set.size - 1 : set.size;
}
// Mesej jika rekod kehadiran ini melebihi kuota bulan sesi; null jika dibenarkan.
export function quotaProblem(data: Dataset, sessionId: unknown, status: string) {
  if (!CHARGEABLE_ATTENDANCE.includes(status)) return null;
  const s = getQuotaIndex(data).sessionsById.get(sessionId);
  if (!s || s.extra) return null;
  const month = klDay(String(s.starts_at)).slice(0, 7);
  const quota = classQuota(data, s.class_id, month);
  if (quotaUsed(data, s.class_id, month, s.id) < quota) return null;
  const [y, m] = month.split('-');
  return `Kuota ${quota} sesi sebulan bagi bulan ${m}/${y} sudah penuh. Tandakan Cuti bermaklum, atau rekod sebagai sesi tambahan.`;
}
export function monthClosure(data: Dataset, staffId: unknown, month: string) {
  return getQuotaIndex(data).closuresByStaffMonth.get(pairKey(staffId, month));
}
// Butang Selesai dibuka pada hari terakhir bulan dan kekal boleh ditekan pada bulan berikutnya.
export function closeOpensOn(month: string) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
// Rekod sesi dikunci selepas tutor sesi itu menekan Selesai bagi bulan sesi (migrasi 51).
export function sessionLocked(data: Dataset, session: Row) {
  return !!monthClosure(data, session.tutor_id, klDay(String(session.starts_at)).slice(0, 7));
}
export function canCloseMonth(month: string, today = klDay(new Date().toISOString())) {
  return month <= today.slice(0, 7) && today >= closeOpensOn(month);
}
// Slot jadual lepas yang belum direkod (masih `scheduled`) bagi seorang tutor: bulan semasa dan bulan
// lepas yang belum ditekan Selesai sahaja. Slot pada hari kelas itu sudah direkod (masa berlainan)
// dilangkau. Slot yang tidak direkod tidak dicaj dan tidak masuk laporan; peringatan ini supaya
// kelas yang benar-benar berlangsung tidak terlupa direkod sebelum Selesai.
export function unrecordedSlots(
  data: Dataset,
  tutorId: unknown,
  classIds: Iterable<unknown>,
  now = new Date(),
): Row[] {
  const mine = new Set(classIds);
  const thisMonth = klDay(now.toISOString()).slice(0, 7);
  const [y, m] = thisMonth.split('-').map(Number);
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  const months = new Set([prev, thisMonth].filter((p) => !monthClosure(data, tutorId, p)));
  const sessions = data.class_sessions || [];
  const recordedDays = new Set(
    sessions
      .filter((s) => s.status === 'completed')
      .map((s) => pairKey(s.class_id, klDay(String(s.starts_at)))),
  );
  return sessions
    .filter((s) => {
      if (s.status !== 'scheduled' || s.tutor_id !== tutorId || !mine.has(s.class_id)) return false;
      const end = Date.parse(String(s.ends_at || s.starts_at));
      const day = klDay(String(s.starts_at));
      return (
        end < now.getTime() &&
        months.has(day.slice(0, 7)) &&
        !recordedDays.has(pairKey(s.class_id, day))
      );
    })
    .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)));
}
