import {
  Dataset,
  Row,
  monthBounds,
  dateLabel,
  ORGANIZATION,
  formatMoney,
  monthLabel,
  fileName,
} from './core';
import { BrandBytes, loadBrandBytes } from './brand';
import { Reading, hasReading, readingLabel, readingShort } from './quran';
export type StudentSnapshot = {
  student_name: string;
  period: string;
  attendance: {
    date: string;
    class_name: string;
    status: string;
    reading?: Reading | null;
    // Tajuk/topik program teori (KAFA, Bahasa Arab, dll.).
    topic?: string | null;
  }[];
  feedback: { date: string; text: string }[];
  progress: { date: string; mastery: number; notes: string | null }[];
  // Rumusan bebas tutor untuk bulan ini (pilihan).
  tutor_remark?: string | null;
};
const fontCache = new Map<string, Promise<Uint8Array>>();
export function loadReportFont(file: 'report-latin.woff' | 'report-latin-bold.woff') {
  let pending = fontCache.get(file);
  if (!pending) {
    pending = fetch(new URL(`fonts/${file}`, document.baseURI))
      .then((r) => {
        if (!r.ok) throw new Error(`Fon laporan tidak dapat dimuatkan (${file})`);
        return r.arrayBuffer();
      })
      .then((buf) => new Uint8Array(buf))
      .catch((err) => {
        fontCache.delete(file);
        throw err;
      });
    fontCache.set(file, pending);
  }
  return pending;
}
// Snapshot daripada data yang dimuatkan (skop RLS). Demo, dan rekod kelas tutor; laporan rasmi
// yang dihantar kepada ibu bapa tetap dibina oleh pangkalan data (prepare_student_report).
export function demoSnapshot(data: Dataset, student: Row, period: string): StudentSnapshot {
  const { start, end } = monthBounds(period);
  const sessionById = new Map<unknown, Row>();
  for (const s of data.class_sessions || []) {
    if (
      String(s.starts_at) >= start &&
      String(s.starts_at) < end &&
      !['cancelled', 'rescheduled'].includes(String(s.status))
    ) {
      sessionById.set(s.id, s);
    }
  }
  const classById = new Map<unknown, Row>((data.classes || []).map((c) => [c.id, c]));
  const attendance: StudentSnapshot['attendance'] = [];
  for (const a of data.attendance || []) {
    if (a.student_id !== student.id) continue;
    const sess = sessionById.get(a.session_id);
    if (!sess) continue;
    attendance.push({
      date: String(sess.starts_at),
      class_name: String(classById.get(sess.class_id)?.name || ''),
      status: String(a.status),
      reading: (a.reading as Reading | null) ?? null,
      topic: String(sess.topic || '') || null,
    });
  }
  const feedback: StudentSnapshot['feedback'] = [];
  for (const c of data.generated_parent_comments || []) {
    if (c.student_id !== student.id || c.status !== 'published') continue;
    const sess = sessionById.get(c.session_id);
    if (!sess) continue;
    feedback.push({ date: String(sess.starts_at), text: String(c.text) });
  }
  const progress: StudentSnapshot['progress'] = [];
  for (const p of data.student_progress || []) {
    if (p.student_id !== student.id || !p.published_at) continue;
    const sess = sessionById.get(p.session_id);
    if (!sess) continue;
    progress.push({
      date: String(sess.starts_at),
      mastery: Number(p.mastery),
      notes: String(p.parent_notes || ''),
    });
  }
  return {
    student_name: String(student.full_name),
    period,
    attendance,
    feedback,
    tutor_remark:
      String(
        (data.monthly_tutor_remarks || []).find(
          (r) => r.student_id === student.id && r.period === period,
        )?.remark ?? '',
      ) || null,
    progress,
  };
}
export function whatsappDraft(student: string, period: string, portal: string) {
  return `Assalamualaikum. Laporan pembelajaran ${student} bagi ${period} telah disemak oleh Akademi Al-Quran Ar-Riyadh (AQR). PDF dilampirkan oleh admin. Ibu bapa juga boleh melihat laporan melalui portal selamat: ${portal}. Sila log masuk menggunakan e-mel berdaftar. Terima kasih.`;
}
const attendanceLabels: Record<string, string> = {
  present: 'Hadir',
  late: 'Lewat',
  absent: 'Tidak hadir',
  excused: 'Cuti bermaklum',
  makeup: 'Ganti',
};
const malayDays = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];
export { monthLabel };
// Waktu Malaysia (UTC+8) tanpa bergantung pada zon masa peranti.
const klParts = (iso: string) => {
  const d = new Date(Date.parse(iso) + 8 * 3600000);
  return {
    day: malayDays[d.getUTCDay()],
    time: `${String(d.getUTCHours() % 12 || 12).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} ${d.getUTCHours() < 12 ? 'PG' : 'PTG'}`,
  };
};
const ATTENDED = ['present', 'late', 'makeup'];
const masteryWords = ['memerlukan bimbingan', 'asas', 'memuaskan', 'baik', 'sangat baik'];
// Ringkasan bertulis berdasarkan rekod sebenar sahaja (tiada markah atau dakwaan rekaan).
export function reportNarrative(snapshot: StudentSnapshot) {
  const month = monthLabel(snapshot.period);
  const total = snapshot.attendance.length;
  const attended = snapshot.attendance.filter((a) => ATTENDED.includes(a.status)).length;
  const absent = snapshot.attendance.filter((a) => a.status === 'absent').length;
  const excused = snapshot.attendance.filter((a) => a.status === 'excused').length;
  const parts: string[] = [];
  if (!total) parts.push(`Tiada kelas direkod bagi ${snapshot.student_name} sepanjang ${month}.`);
  else {
    parts.push(
      `Sepanjang ${month}, ${snapshot.student_name} telah mengikuti ${attended} daripada ${total} kelas yang direkod, iaitu kadar kehadiran ${Math.round((attended / total) * 100)}%.`,
    );
    if (absent || excused)
      parts.push(
        [
          absent ? `${absent} kelas tidak dihadiri` : '',
          excused ? `${excused} kelas cuti bermaklum` : '',
        ]
          .filter(Boolean)
          .join(' dan ') + '.',
      );
  }
  const lastReading = [...snapshot.attendance].reverse().find((a) => hasReading(a.reading));
  if (lastReading) parts.push(`Bacaan terkini: ${readingLabel(lastReading.reading)}.`);
  const lastTopic = [...snapshot.attendance].reverse().find((a) => a.topic);
  if (lastTopic) parts.push(`Topik terkini: ${lastTopic.topic}.`);
  const scores = snapshot.progress.map((p) => p.mastery).filter((m) => m >= 1 && m <= 5);
  if (scores.length) {
    const avg = scores.reduce((n, m) => n + m, 0) / scores.length;
    parts.push(
      `Purata tahap penguasaan ialah ${avg.toFixed(1)} daripada 5 (${masteryWords[Math.round(avg) - 1]}).`,
    );
  }
  if (snapshot.feedback.length)
    parts.push(
      `Tutor telah menulis ${snapshot.feedback.length} ulasan pembelajaran yang disertakan di bawah.`,
    );
  parts.push('Terima kasih atas sokongan ibu bapa. Teruskan latihan bersama anak di rumah.');
  return parts.join(' ');
}
// approved: true = DILULUSKAN (admin), false = DRAF, 'tutor' = rekod kelas tutor (tanpa tera draf).
export async function reportPdf(
  snapshot: StudentSnapshot,
  approved: boolean | 'tutor',
  demo = false,
  fontBytes?: Uint8Array,
  boldBytes?: Uint8Array,
  brand?: BrandBytes,
) {
  const title = approved === 'tutor' ? 'Laporan Kelas Bulanan' : 'Laporan Pembelajaran Bulanan';
  const { PDFDocument, rgb, degrees } = await import('pdf-lib');
  const fontkit = (await import('@pdf-lib/fontkit')).default;
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  // Fon setempat sahaja; dicache dalam memori supaya ZIP berbilang PDF tidak mengulangi fetch.
  const [regularBytes, boldBytesLoaded, brandLoaded] = await Promise.all([
    fontBytes ? Promise.resolve(fontBytes) : loadReportFont('report-latin.woff'),
    boldBytes
      ? Promise.resolve(boldBytes)
      : fontBytes
        ? Promise.resolve(fontBytes)
        : loadReportFont('report-latin-bold.woff'),
    brand ? Promise.resolve(brand) : fontBytes ? Promise.resolve({}) : loadBrandBytes(),
  ]);
  const font = await doc.embedFont(regularBytes, { subset: true });
  const bold = await doc.embedFont(boldBytesLoaded, { subset: true });
  const logos = await embedBrand(doc, brandLoaded);
  const C = {
    navy: rgb(0.071, 0.263, 0.239),
    gold: rgb(0.678, 0.58, 0.38),
    teal: rgb(0.227, 0.451, 0.412),
    ivory: rgb(0.973, 0.961, 0.933),
    zebra: rgb(0.984, 0.98, 0.965),
    slate: rgb(0.396, 0.443, 0.506),
    line: rgb(0.91, 0.91, 0.9),
    white: rgb(1, 1, 1),
    red: rgb(0.71, 0.14, 0.09),
    amber: rgb(0.71, 0.33, 0.04),
  };
  const W = 595.28,
    H = 841.89,
    M = 44,
    CW = W - 2 * M;
  const month = monthLabel(snapshot.period);
  type Font = typeof font;
  const wrap = (text: string, size: number, f: Font, width: number) => {
    const lines: string[] = [];
    let current = '';
    for (const word of text
      .replace(/[\r\n]+/g, ' ')
      .split(/\s+/)
      .filter(Boolean)) {
      const next = current ? `${current} ${word}` : word;
      if (f.widthOfTextAtSize(next, size) <= width) {
        current = next;
        continue;
      }
      if (current) lines.push(current);
      current = '';
      // Perkataan panjang tanpa ruang dipotong supaya tidak melimpah halaman.
      for (const ch of word) {
        if (f.widthOfTextAtSize(current + ch, size) > width) {
          lines.push(current);
          current = '';
        }
        current += ch;
      }
    }
    if (current) lines.push(current);
    return lines.length ? lines : [''];
  };
  let page = doc.addPage([W, H]);
  let y = H;
  const text = (t: string, x: number, yy: number, size: number, f: Font = font, color = C.navy) =>
    page.drawText(t, { x, y: yy, size, font: f, color });
  const right = (t: string, xr: number, yy: number, size: number, f: Font = font, color = C.navy) =>
    text(t, xr - f.widthOfTextAtSize(t, size), yy, size, f, color);
  const continuationHeader = () => {
    page.drawRectangle({ x: 0, y: H - 34, width: W, height: 34, color: C.navy });
    text(`AQR · ${title}`, M, H - 22, 9, bold, C.white);
    right(`${snapshot.student_name} · ${month}`, W - M, H - 22, 9, font, C.white);
    y = H - 60;
  };
  const ensure = (space: number) => {
    if (y - space < 70) {
      page = doc.addPage([W, H]);
      continuationHeader();
      return true;
    }
    return false;
  };
  const section = (title: string) => {
    ensure(40);
    y -= 8;
    text(title, M, y, 13, bold);
    page.drawRectangle({ x: M, y: y - 7, width: 28, height: 2.5, color: C.gold });
    y -= 22;
  };
  // --- Jalur tajuk
  page.drawRectangle({ x: 0, y: H - 112, width: W, height: 112, color: C.navy });
  page.drawRectangle({ x: 0, y: H - 116, width: W, height: 4, color: C.gold });
  // Lambang AQR lutsinar terus di atas jalur tajuk (tanpa kotak).
  const tx = logos.aqr ? M + 78 : M;
  if (logos.aqr) page.drawImage(logos.aqr, { x: M, y: H - 104, width: 62, height: 73 });
  text('AKADEMI AL-QURAN AR-RIYADH', tx, H - 40, 9, bold, C.gold);
  text(title, tx, H - 68, 21, bold, C.white);
  text(
    'Rekod kehadiran dan perkembangan individu murid',
    tx,
    H - 88,
    9.5,
    font,
    rgb(0.8, 0.84, 0.88),
  );
  right(month, W - M, H - 52, 14, bold, C.white);
  const badge = demo
    ? 'DEMO'
    : approved === 'tutor'
      ? 'REKOD TUTOR'
      : approved
        ? 'DILULUSKAN'
        : 'DRAF';
  const bw = bold.widthOfTextAtSize(badge, 8.5) + 18;
  page.drawRectangle({
    x: W - M - bw,
    y: H - 84,
    width: bw,
    height: 18,
    color: approved && !demo ? C.teal : C.gold,
  });
  text(badge, W - M - bw + 9, H - 78, 8.5, bold, C.white);
  y = H - 140;
  // --- Kad murid
  const programs = [
    ...new Set(
      snapshot.attendance.map(
        (a) => a.class_name.split(' · ').slice(1).join(' · ') || a.class_name,
      ),
    ),
  ].filter(Boolean);
  page.drawRectangle({
    x: M,
    y: y - 64,
    width: CW,
    height: 64,
    color: C.ivory,
    borderColor: C.line,
    borderWidth: 0.8,
  });
  page.drawRectangle({ x: M, y: y - 64, width: 4, height: 64, color: C.gold });
  text('NAMA MURID', M + 18, y - 18, 7.5, bold, C.slate);
  text(snapshot.student_name, M + 18, y - 38, 16, bold);
  text('PROGRAM', M + 310, y - 18, 7.5, bold, C.slate);
  wrap(programs.join(', ') || '—', 11, bold, CW - 330)
    .slice(0, 2)
    .forEach((l, i) => text(l, M + 310, y - 36 - i * 14, 11, bold));
  y -= 86;
  // --- Kotak ringkasan
  const total = snapshot.attendance.length;
  const attended = snapshot.attendance.filter((a) => ATTENDED.includes(a.status)).length;
  const tiles: [string, string][] = [
    ['KELAS DIREKOD', String(total)],
    ['HADIR', String(attended)],
    ['KADAR KEHADIRAN', total ? `${Math.round((attended / total) * 100)}%` : '—'],
    ['ULASAN TUTOR', String(snapshot.feedback.length)],
  ];
  const tw = (CW - 3 * 10) / 4;
  tiles.forEach(([label, value], i) => {
    const x = M + i * (tw + 10);
    page.drawRectangle({
      x,
      y: y - 58,
      width: tw,
      height: 58,
      color: C.white,
      borderColor: C.line,
      borderWidth: 0.8,
    });
    text(label, x + 12, y - 18, 7.5, bold, C.slate);
    text(value, x + 12, y - 44, 20, bold, i === 2 ? C.teal : C.navy);
  });
  y -= 82;
  // --- Ringkasan bertulis
  section('Ringkasan');
  for (const l of wrap(reportNarrative(snapshot), 10.5, font, CW)) {
    ensure(16);
    text(l, M, y, 10.5, font);
    y -= 16;
  }
  y -= 10;
  // Rumusan tutor: ayat tutor sendiri, dipaparkan dalam kotak petikan.
  if (snapshot.tutor_remark) {
    section('Rumusan tutor');
    const lines = snapshot.tutor_remark
      .split(/\n+/)
      .flatMap((para) => wrap(para, 10.5, font, CW - 28));
    const boxH = lines.length * 16 + 18;
    ensure(Math.min(boxH, 200));
    page.drawRectangle({ x: M, y: y - boxH + 14, width: CW, height: boxH, color: C.ivory });
    page.drawRectangle({ x: M, y: y - boxH + 14, width: 3, height: boxH, color: C.teal });
    y -= 4;
    for (const l of lines) {
      ensure(16);
      text(l, M + 16, y, 10.5, font);
      y -= 16;
    }
    y -= 12;
  }
  // Rekod kelas tutor tiada invois: rujuk admin untuk jumlah yuran.
  if (approved === 'tutor') {
    ensure(44);
    page.drawRectangle({ x: M, y: y - 22, width: CW, height: 34, color: C.ivory });
    page.drawRectangle({ x: M, y: y - 22, width: 3, height: 34, color: C.gold });
    text('Nota:', M + 14, y - 9, 9.5, bold);
    text(
      'Laporan ini merekod kelas yang dijalankan sahaja. Untuk jumlah yuran, sila rujuk admin AQR.',
      M + 48,
      y - 9,
      9.5,
      font,
      C.slate,
    );
    y -= 46;
  }
  // --- Jadual kehadiran
  section('Rekod kehadiran');
  // Lajur BACAAN (Iqra'/al-Quran) dan/atau TOPIK (program teori) hanya jika ada direkod.
  const anyReading = snapshot.attendance.some((a) => hasReading(a.reading));
  const anyTopic = snapshot.attendance.some((a) => a.topic);
  const withReading = anyReading || anyTopic;
  const detailHeader = anyReading && anyTopic ? 'BACAAN / TOPIK' : anyReading ? 'BACAAN' : 'TOPIK';
  const cols: [string, number][] = withReading
    ? [
        ['BIL', 26],
        ['TARIKH', 66],
        ['HARI', 52],
        ['MASA', 58],
        ['PROGRAM', CW - 26 - 66 - 52 - 58 - 138 - 90],
        [detailHeader, 138],
        ['KEHADIRAN', 90],
      ]
    : [
        ['BIL', 32],
        ['TARIKH', 78],
        ['HARI', 64],
        ['MASA', 66],
        ['PROGRAM', CW - 32 - 78 - 64 - 66 - 84],
        ['KEHADIRAN', 84],
      ];
  const statusCol = cols.length - 1;
  const tableHeader = () => {
    page.drawRectangle({ x: M, y: y - 8, width: CW, height: 22, color: C.ivory });
    let x = M + 8;
    cols.forEach(([h, w]) => {
      text(h, x, y, 7.5, bold, C.slate);
      x += w;
    });
    y -= 24;
  };
  if (!snapshot.attendance.length) {
    text('Tiada rekod kehadiran bagi bulan ini.', M, y, 10.5, font, C.slate);
    y -= 20;
  } else {
    tableHeader();
    snapshot.attendance.forEach((a, i) => {
      if (ensure(22)) tableHeader();
      if (i % 2) page.drawRectangle({ x: M, y: y - 7, width: CW, height: 21, color: C.zebra });
      const { day, time } = klParts(a.date);
      const status = attendanceLabels[a.status] || a.status;
      const program = a.class_name.split(' · ').slice(1).join(' · ') || a.class_name;
      const values = [
        String(i + 1),
        dateLabel(a.date),
        day,
        time,
        program,
        ...(withReading ? [readingShort(a.reading) || a.topic || '—'] : []),
        status,
      ];
      let x = M + 8;
      values.forEach((v, k) => {
        const [, w] = cols[k];
        const size = withReading && k === statusCol - 1 ? 8.5 : 9.5;
        const clipped = wrap(v, size, k === statusCol ? bold : font, w - 10)[0];
        const color =
          k === statusCol
            ? a.status === 'absent'
              ? C.red
              : a.status === 'excused'
                ? C.slate
                : a.status === 'late'
                  ? C.amber
                  : C.teal
            : C.navy;
        text(clipped, x, y, size, k === statusCol ? bold : font, color);
        x += w;
      });
      page.drawLine({
        start: { x: M, y: y - 7 },
        end: { x: M + CW, y: y - 7 },
        thickness: 0.5,
        color: C.line,
      });
      y -= 21;
    });
  }
  y -= 12;
  // --- Ulasan tutor
  section('Ulasan pembelajaran tutor');
  if (!snapshot.feedback.length) {
    text('Belum ada ulasan diterbitkan bagi bulan ini.', M, y, 10.5, font, C.slate);
    y -= 20;
  }
  snapshot.feedback.forEach((f) => {
    const lines = wrap(f.text, 10, font, CW - 18);
    ensure(20 + lines.length * 14);
    const top = y + 10;
    const { day } = klParts(f.date);
    text(`${day}, ${dateLabel(f.date)}`, M + 12, y, 8.5, bold, C.slate);
    y -= 15;
    lines.forEach((l) => {
      text(l, M + 12, y, 10, font);
      y -= 14;
    });
    page.drawRectangle({ x: M, y: y + 8, width: 2.5, height: top - (y + 8), color: C.gold });
    y -= 10;
  });
  // --- Perkembangan individu (jika ada)
  if (snapshot.progress.length) {
    y -= 4;
    section('Perkembangan individu');
    snapshot.progress.forEach((p) => {
      ensure(18);
      text(dateLabel(p.date), M, y, 9.5, bold, C.slate);
      text(`Tahap ${p.mastery}/5 · ${masteryWords[p.mastery - 1] || ''}`, M + 90, y, 9.5, bold);
      if (p.notes) text(wrap(p.notes, 9.5, font, CW - 260)[0], M + 260, y, 9.5, font, C.slate);
      y -= 18;
    });
  }
  // --- Pengaki, penanda draf dan nombor halaman pada setiap halaman
  const pages = doc.getPages();
  pages.forEach((pg, i) => {
    if (!approved)
      pg.drawText('DRAF', {
        x: 150,
        y: 330,
        size: 120,
        font: bold,
        color: C.gold,
        opacity: 0.08,
        rotate: degrees(35),
      });
    pg.drawLine({
      start: { x: M, y: 48 },
      end: { x: W - M, y: 48 },
      thickness: 0.6,
      color: C.line,
    });
    if (logos.ito) pg.drawImage(logos.ito, { x: M, y: 22, width: 30, height: 25 });
    pg.drawText('Akademi Al-Quran Ar-Riyadh · Dokumen sulit untuk ibu bapa / penjaga', {
      x: logos.ito ? M + 38 : M,
      y: 32,
      size: 8,
      font,
      color: C.slate,
    });
    const label = `Halaman ${i + 1} / ${pages.length}`;
    pg.drawText(label, {
      x: W - M - font.widthOfTextAtSize(label, 8),
      y: 32,
      size: 8,
      font,
      color: C.slate,
    });
  });
  doc.setTitle(`Laporan ${snapshot.student_name} ${month}`);
  doc.setAuthor(ORGANIZATION);
  return new Uint8Array(await doc.save());
}
export const reportFileName = (student: string, period: string) =>
  fileName(['Laporan Bulanan', student, monthLabel(period)], 'pdf');
export async function reportsZip(reports: Row[], demo: boolean) {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  const used = new Set<string>();
  for (const r of reports) {
    if (r.status !== 'approved') continue;
    const snap = r.snapshot as StudentSnapshot;
    let name = reportFileName(snap.student_name, String(r.period));
    for (let n = 2; used.has(name); n++)
      name = reportFileName(`${snap.student_name} (${n})`, String(r.period));
    used.add(name);
    zip.file(name, await reportPdf(snap, true, demo));
  }
  return zip.generateAsync({ type: 'blob' });
}

export type FinancialExtra = {
  guardian?: string;
  items?: { description: string; quantity: number; unit_price_sen: number; total_sen: number }[];
  paid_sen?: number;
  payment?: { paid_on?: string; method?: string; reference?: string };
  org?: { phone?: string; address?: string };
  brand?: BrandBytes;
  fontBytes?: Uint8Array;
  boldBytes?: Uint8Array;
};
const financialStatus: Record<string, string> = {
  issued: 'BELUM BAYAR',
  overdue: 'TERTUNGGAK',
  partially_paid: 'BAYARAN SEPARA',
  paid: 'DIBAYAR',
  draft: 'DRAF',
  void: 'BATAL',
};
// Invois dan resit bergaya jenama AQR: jalur tajuk berlogo, maklumat, jadual butiran dan jumlah.
export async function financialPdf(
  record: Row,
  type: 'invoice' | 'receipt',
  demo: boolean,
  extra: FinancialExtra = {},
) {
  const { PDFDocument, rgb } = await import('pdf-lib');
  const fontkit = (await import('@pdf-lib/fontkit')).default;
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [regular, boldBytesLoaded, brandLoaded] = await Promise.all([
    extra.fontBytes ? Promise.resolve(extra.fontBytes) : loadReportFont('report-latin.woff'),
    extra.boldBytes
      ? Promise.resolve(extra.boldBytes)
      : extra.fontBytes
        ? Promise.resolve(extra.fontBytes)
        : loadReportFont('report-latin-bold.woff'),
    extra.brand
      ? Promise.resolve(extra.brand)
      : extra.fontBytes
        ? Promise.resolve({})
        : loadBrandBytes(),
  ]);
  const font = await doc.embedFont(regular, { subset: true });
  const bold = await doc.embedFont(boldBytesLoaded, { subset: true });
  const logos = await embedBrand(doc, brandLoaded);
  const C = {
    green: rgb(0.071, 0.263, 0.239),
    gold: rgb(0.678, 0.58, 0.38),
    teal: rgb(0.227, 0.451, 0.412),
    ivory: rgb(0.973, 0.961, 0.933),
    zebra: rgb(0.984, 0.98, 0.965),
    slate: rgb(0.396, 0.443, 0.506),
    line: rgb(0.91, 0.91, 0.9),
    white: rgb(1, 1, 1),
    muted: rgb(0.8, 0.86, 0.84),
  };
  const W = 595.28,
    H = 841.89,
    M = 44,
    CW = W - 2 * M;
  const page = doc.addPage([W, H]);
  type Font = typeof font;
  const text = (t: string, x: number, y: number, size: number, f: Font = font, color = C.green) =>
    page.drawText(t, { x, y, size, font: f, color });
  const right = (t: string, xr: number, y: number, size: number, f: Font = font, color = C.green) =>
    text(t, xr - f.widthOfTextAtSize(t, size), y, size, f, color);
  const fit = (t: string, size: number, f: Font, width: number) => {
    let v = t;
    while (v && f.widthOfTextAtSize(v, size) > width) v = v.slice(0, -1);
    return v === t ? t : `${v.slice(0, -1)}…`;
  };
  const isInvoice = type === 'invoice';
  const details = (record.details || {}) as Record<string, unknown>;
  const amount = isInvoice ? Number(record.total_sen) : Number(details.amount_sen || 0);
  // --- Jalur tajuk berlogo
  page.drawRectangle({ x: 0, y: H - 112, width: W, height: 112, color: C.green });
  page.drawRectangle({ x: 0, y: H - 116, width: W, height: 4, color: C.gold });
  const tx = logos.aqr ? M + 78 : M;
  if (logos.aqr) page.drawImage(logos.aqr, { x: M, y: H - 104, width: 62, height: 73 });
  text('AKADEMI AL-QURAN AR-RIYADH', tx, H - 40, 9, bold, C.gold);
  text(isInvoice ? 'Invois' : 'Resit Bayaran', tx, H - 68, 22, bold, C.white);
  text(`No. ${String(record.number || '—')}`, tx, H - 88, 10, font, C.muted);
  const badge = demo
    ? 'DEMO'
    : isInvoice
      ? financialStatus[String(record.status)] || ''
      : 'DITERIMA';
  if (badge) {
    const bw = bold.widthOfTextAtSize(badge, 9) + 22;
    page.drawRectangle({
      x: W - M - bw,
      y: H - 80,
      width: bw,
      height: 22,
      color: badge === 'DIBAYAR' || badge === 'DITERIMA' ? C.teal : C.gold,
    });
    text(badge, W - M - bw + 11, H - 73, 9, bold, C.white);
  }
  // --- Maklumat
  let y = H - 140;
  page.drawRectangle({
    x: M,
    y: y - 64,
    width: CW,
    height: 64,
    color: C.ivory,
    borderColor: C.line,
    borderWidth: 0.8,
  });
  page.drawRectangle({ x: M, y: y - 64, width: 4, height: 64, color: C.gold });
  const field = (label: string, value: string, x: number, width: number) => {
    text(label.toUpperCase(), x, y - 20, 7.5, bold, C.slate);
    text(fit(value || '—', 11, bold, width), x, y - 38, 11, bold);
  };
  if (isInvoice) {
    field('Kepada', extra.guardian || '—', M + 18, 200);
    // Tiada tarikh akhir pada invois ibu bapa (keputusan pengguna 2 Nov 2026).
    field('Bulan', record.period ? monthLabel(String(record.period)) : '—', M + 236, 120);
  } else {
    field('Diterima daripada', extra.guardian || '—', M + 18, 200);
    field(
      'Tarikh bayaran',
      extra.payment?.paid_on ? dateLabel(`${extra.payment.paid_on}T04:00:00Z`) : '—',
      M + 236,
      120,
    );
    field('Kaedah', extra.payment?.method || '—', M + 380, 120);
  }
  y -= 92;
  // --- Jadual butiran (invois)
  const items = extra.items || [];
  if (isInvoice && items.length) {
    const cols: [string, number, 'l' | 'r'][] = [
      ['BUTIRAN', CW - 70 - 100 - 100, 'l'],
      ['SESI', 70, 'r'],
      ['HARGA', 100, 'r'],
      ['JUMLAH', 100, 'r'],
    ];
    page.drawRectangle({ x: M, y: y - 9, width: CW, height: 26, color: C.green });
    let x = M;
    cols.forEach(([h, w, align]) => {
      if (align === 'l') text(h, x + 12, y, 8, bold, C.white);
      else right(h, x + w - 12, y, 8, bold, C.white);
      x += w;
    });
    y -= 26;
    items.forEach((it, i) => {
      if (y < 200) return;
      if (i % 2) page.drawRectangle({ x: M, y: y - 8, width: CW, height: 24, color: C.zebra });
      const vals = [
        it.description,
        String(it.quantity),
        formatMoney(it.unit_price_sen),
        formatMoney(it.total_sen),
      ];
      let cx = M;
      vals.forEach((v, k) => {
        const [, w, align] = cols[k];
        if (align === 'l') text(fit(v, 9.5, font, w - 24), cx + 12, y, 9.5, font);
        else right(v, cx + w - 12, y, 9.5, k === 3 ? bold : font);
        cx += w;
      });
      page.drawLine({
        start: { x: M, y: y - 8 },
        end: { x: M + CW, y: y - 8 },
        thickness: 0.5,
        color: C.line,
      });
      y -= 24;
    });
    y -= 16;
  } else if (!isInvoice) {
    text(`Rujukan bayaran: ${extra.payment?.reference || '—'}`, M, y, 10, font, C.slate);
    y -= 30;
  }
  // --- Kotak jumlah
  const bw = 230;
  const paid = Number(extra.paid_sen || 0);
  const rows: [string, string][] = isInvoice
    ? [
        ['Jumlah invois', formatMoney(amount)],
        ['Telah dibayar', formatMoney(paid)],
      ]
    : [];
  rows.forEach(([k, v]) => {
    text(k, W - M - bw, y, 10, font, C.slate);
    right(v, W - M, y, 10, bold);
    y -= 18;
  });
  y -= 14;
  page.drawRectangle({ x: W - M - bw, y: y - 22, width: bw, height: 40, color: C.green });
  text(
    isInvoice ? 'BAKI PERLU DIBAYAR' : 'JUMLAH DITERIMA',
    W - M - bw + 14,
    y - 5,
    8.5,
    bold,
    C.gold,
  );
  right(
    formatMoney(isInvoice ? Math.max(0, amount - paid) : amount),
    W - M - 14,
    y - 7,
    15,
    bold,
    C.white,
  );
  // --- Pengaki
  page.drawLine({
    start: { x: M, y: 64 },
    end: { x: W - M, y: 64 },
    thickness: 0.6,
    color: C.line,
  });
  const fx = logos.ito ? M + 46 : M;
  if (logos.ito) page.drawImage(logos.ito, { x: M, y: 26, width: 38, height: 32 });
  text(ORGANIZATION, fx, 48, 8.5, bold);
  const contact = [extra.org?.phone, extra.org?.address].filter(Boolean).join(' · ');
  text(fit(contact || 'Islamic Tutor Online', 8, font, CW * 0.6), fx, 35, 8, font, C.slate);
  right('Dijana oleh portal AQR · MYR', W - M, 48, 8, font, C.slate);
  doc.setTitle(`${isInvoice ? 'Invois' : 'Resit'} ${String(record.number || '')}`);
  doc.setAuthor(ORGANIZATION);
  return new Uint8Array(await doc.save());
}

// Benamkan logo PNG ke dalam dokumen PDF (tiada logo jika bait tidak tersedia).
export async function embedBrand(
  doc: import('pdf-lib').PDFDocument,
  bytes: BrandBytes,
): Promise<{ aqr?: import('pdf-lib').PDFImage; ito?: import('pdf-lib').PDFImage }> {
  const safe = async (b?: Uint8Array) => {
    try {
      return b ? await doc.embedPng(b) : undefined;
    } catch {
      return undefined;
    }
  };
  return { aqr: await safe(bytes.aqr), ito: await safe(bytes.ito) };
}

export const classReportFileName = (student: string, period: string) =>
  fileName(['Laporan Kelas', student, monthLabel(period)], 'pdf');
// Rekod kelas tutor: semua murid tutor dalam satu ZIP (tanpa invois).
export async function classReportsZip(snapshots: StudentSnapshot[], demo: boolean) {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  const used = new Set<string>();
  for (const snap of snapshots) {
    let name = classReportFileName(snap.student_name, snap.period);
    for (let n = 2; used.has(name); n++)
      name = classReportFileName(`${snap.student_name} (${n})`, snap.period);
    used.add(name);
    zip.file(name, await reportPdf(snap, 'tutor', demo));
  }
  return zip.generateAsync({ type: 'blob' });
}

// Gabung beberapa PDF (laporan semua anak + invois) menjadi satu fail untuk ibu bapa.
export async function mergePdfs(parts: Uint8Array[], title: string) {
  const { PDFDocument } = await import('pdf-lib');
  const out = await PDFDocument.create();
  for (const bytes of parts) {
    const src = await PDFDocument.load(bytes);
    for (const page of await out.copyPages(src, src.getPageIndices())) out.addPage(page);
  }
  out.setTitle(title);
  out.setAuthor(ORGANIZATION);
  return new Uint8Array(await out.save());
}
