// Penghantaran bulanan ikut keluarga: seorang penjaga bil → semua anak (adik-beradik digabung),
// laporan bulanan setiap anak + invois penjaga untuk bulan itu, dihantar sekali melalui WhatsApp.
import { Dataset, Row, formatMoney, invoiceBalance, monthLabel } from './core';

export type Family = {
  guardian: Row;
  children: Row[];
  reports: Row[];
  invoice?: Row;
  // Sebab pakej belum lengkap (laporan belum diluluskan / invois belum dijana).
  missing: string[];
  sent: boolean;
};

export function familyBundles(data: Dataset, month: string): Family[] {
  const activeById = new Map<unknown, Row>();
  for (const s of data.students || []) {
    if (s.status !== 'archived') activeById.set(s.id, s);
  }
  const byGuardian = new Map<string, Row[]>();
  for (const l of data.student_guardians || []) {
    if (!l.is_billing_contact) continue;
    const child = activeById.get(l.student_id);
    if (!child) continue;
    const gid = String(l.guardian_id);
    const list = byGuardian.get(gid);
    if (list) list.push(child);
    else byGuardian.set(gid, [child]);
  }
  const activeGuardians = new Map<string, Row>();
  for (const g of data.guardians || []) {
    if (g.active !== false) activeGuardians.set(String(g.id), g);
  }
  const reportByStudent = new Map<unknown, Row>();
  for (const r of data.monthly_student_reports || []) {
    if (r.period === month && !reportByStudent.has(r.student_id)) {
      reportByStudent.set(r.student_id, r);
    }
  }
  const invoiceByGuardian = new Map<string, Row>();
  for (const i of data.invoices || []) {
    if (i.period !== month || ['void', 'draft'].includes(String(i.status))) continue;
    const gid = String(i.guardian_id);
    if (!invoiceByGuardian.has(gid)) invoiceByGuardian.set(gid, i);
  }
  const sentDeliveries = new Set<string>();
  for (const d of data.report_deliveries || []) {
    if (['sent', 'acknowledged'].includes(String(d.status))) {
      sentDeliveries.add(`${String(d.report_id)}\0${String(d.guardian_id)}`);
    }
  }
  const families: Family[] = [];
  for (const [gid, children] of byGuardian) {
    const guardian = activeGuardians.get(gid);
    if (!guardian) continue;
    children.sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)));
    const reports: Row[] = [];
    const missing: string[] = [];
    for (const c of children) {
      const r = reportByStudent.get(c.id);
      if (r) reports.push(r);
      if (!r) missing.push(`Laporan ${c.full_name} belum disediakan`);
      else if (r.status !== 'approved') missing.push(`Laporan ${c.full_name} belum diluluskan`);
    }
    const invoice = invoiceByGuardian.get(gid);
    if (!invoice) missing.push('Invois bulan ini belum dijana');
    if (!guardian.phone) missing.push('Tiada no. WhatsApp penjaga');
    const approved = reports.filter((r) => r.status === 'approved');
    // Keluarga dianggap sudah dihantar apabila semua laporan anak diluluskan, invois wujud,
    // dan sekurang-kurangnya satu laporan keluarga itu sudah ditanda dihantar/diterima penjaga
    // (selari antara semua tutor adik-beradik dan tab Semak & lulus laporan).
    const sent =
      approved.length > 0 &&
      approved.length === children.length &&
      Boolean(invoice) &&
      approved.some((r) => sentDeliveries.has(`${String(r.id)}\0${gid}`));
    families.push({ guardian, children, reports, invoice, missing, sent });
  }
  return families.sort((a, b) =>
    String(a.guardian.full_name).localeCompare(String(b.guardian.full_name)),
  );
}

// Senarai nama dalam Bahasa Melayu: "A", "A dan B", "A, B dan C".
const joinNames = (names: string[]) =>
  names.length <= 1
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} dan ${names[names.length - 1]}`;

export function familyMessage(
  family: Family,
  month: string,
  data: Dataset,
  outstandingSen?: number,
) {
  const names = joinNames(family.children.map((c) => String(c.full_name)));
  const lines = [
    `Assalamualaikum ${String(family.guardian.full_name)},`,
    '',
    `Bersama ini kami kongsikan dokumen bulan ${monthLabel(month)}:`,
    `• Laporan pembelajaran ${names}`,
  ];
  if (family.invoice) {
    const balance =
      outstandingSen ??
      invoiceBalance(family.invoice, data.payments || [], data.payment_allocations || [])
        .outstanding;
    // Tiada tarikh akhir: ibu bapa kadang-kadang membayar lewat (keputusan pengguna 2 Nov 2026).
    lines.push(`• Invois ${String(family.invoice.number)} · baki ${formatMoney(balance)}`);
  }
  lines.push('', 'Terima kasih kerana bersama Akademi Al-Quran Ar-Riyadh (AQR).');
  return lines.join('\n');
}

// Pautan terus ke sembang WhatsApp penjaga dengan mesej siap ditulis.
export const whatsappUrl = (phone: unknown, text = '') =>
  `https://wa.me/${String(phone).replace(/[^0-9]/g, '')}${text ? `?text=${encodeURIComponent(text)}` : ''}`;

// Butiran invois untuk PDF (sama seperti skrin Kewangan).
export function invoiceDetails(data: Dataset, invoice: Row) {
  const g = (data.guardians || []).find((x) => x.id === invoice.guardian_id);
  const o = (data.organizations || [])[0] || {};
  return {
    guardian: g ? String(g.full_name) : '',
    items: (data.invoice_items || [])
      .filter((x) => x.invoice_id === invoice.id)
      .map((x) => ({
        description: String(x.description),
        quantity: Number(x.quantity),
        unit_price_sen: Number(x.unit_price_sen),
        total_sen:
          Number(x.total_sen) ||
          Number(x.quantity) * Number(x.unit_price_sen) - Number(x.discount_sen || 0),
      })),
    paid_sen: invoiceBalance(invoice, data.payments || [], data.payment_allocations || []).paid,
    org: { phone: o.phone ? String(o.phone) : '', address: o.address ? String(o.address) : '' },
  };
}

// Tutor semasa bagi seorang murid (pendaftaran aktif + tugasan tutor yang belum tamat).
export function tutorsOfStudent(data: Dataset, studentId: unknown): string[] {
  const classIds = (data.enrollments || [])
    .filter((e) => e.student_id === studentId && e.status === 'active')
    .map((e) => e.class_id);
  return [
    ...new Set(
      (data.class_tutors || [])
        .filter((t) => classIds.includes(t.class_id) && !t.ends_on)
        .map((t) => String(t.staff_id)),
    ),
  ];
}
// Kumpulkan keluarga ikut tutor (keluarga dengan anak di bawah beberapa tutor muncul di setiap tutor).
export function familiesByTutor(data: Dataset, families: Family[]) {
  const classesByStudent = new Map<unknown, unknown[]>();
  for (const e of data.enrollments || []) {
    if (e.status !== 'active') continue;
    const list = classesByStudent.get(e.student_id);
    if (list) list.push(e.class_id);
    else classesByStudent.set(e.student_id, [e.class_id]);
  }
  const tutorsByClass = new Map<unknown, string[]>();
  for (const t of data.class_tutors || []) {
    if (t.ends_on) continue;
    const list = tutorsByClass.get(t.class_id);
    const sid = String(t.staff_id);
    if (list) list.push(sid);
    else tutorsByClass.set(t.class_id, [sid]);
  }
  const staffNameById = new Map<string, string>(
    (data.staff_profiles || []).map((s) => [String(s.id), String(s.display_name || 'Tutor')]),
  );
  const groups = new Map<string, Family[]>();
  for (const f of families) {
    const tutorSet = new Set<string>();
    for (const c of f.children) {
      for (const cid of classesByStudent.get(c.id) || []) {
        for (const tid of tutorsByClass.get(cid) || []) tutorSet.add(tid);
      }
    }
    const tutors = tutorSet.size ? [...tutorSet] : [''];
    for (const t of tutors) {
      const list = groups.get(t);
      if (list) list.push(f);
      else groups.set(t, [f]);
    }
  }
  return [...groups.entries()]
    .map(([id, list]) => ({
      id: id || 'none',
      name: id ? staffNameById.get(id) || 'Tutor' : 'Tanpa tutor',
      families: list,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
// Carian: nama penjaga, nama anak atau no. telefon (menyokong beberapa perkataan serentak).
export function familyMatches(f: Family, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/[^0-9]/g, '');
  const text = [f.guardian.full_name, ...f.children.map((c) => c.full_name)]
    .map((x) => String(x).toLowerCase())
    .join(' ');
  const phoneDigits = String(f.guardian.phone || '').replace(/[^0-9]/g, '');
  return (
    q.split(/\s+/).every((part) => text.includes(part)) ||
    (digits.length >= 3 && phoneDigits.includes(digits))
  );
}
