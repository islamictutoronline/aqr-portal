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
import {
  createPdfTextEngine,
  detectBaseDir,
  loadReportFont,
  type PdfFontBundle,
  type TextDir,
} from './pdf-text';

export { loadReportFont };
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
const paymentMethodLabels: Record<string, string> = {
  bank_transfer: 'Pindahan bank',
  duitnow_qr: 'DuitNow QR',
  cash: 'Tunai',
  other: 'Lain-lain',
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
  arabicBytes?: Uint8Array,
  arabicBoldBytes?: Uint8Array,
) {
  const title = approved === 'tutor' ? 'Laporan Kelas Bulanan' : 'Laporan Pembelajaran Bulanan';
  const { PDFDocument, rgb, degrees } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const narrative = reportNarrative(snapshot);
  const allTexts: (string | null | undefined)[] = [
    snapshot.student_name,
    narrative,
    snapshot.tutor_remark,
    ...snapshot.attendance.flatMap((a) => [a.class_name, a.topic]),
    ...snapshot.feedback.map((f) => f.text),
    ...snapshot.progress.map((p) => p.notes),
  ];
  const bundle: PdfFontBundle = { fontBytes, boldBytes, arabicBytes, arabicBoldBytes };
  const [t, brandLoaded] = await Promise.all([
    createPdfTextEngine(doc, allTexts, bundle),
    brand ? Promise.resolve(brand) : fontBytes ? Promise.resolve({}) : loadBrandBytes(),
  ]);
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
    CW = W - 2 * M,
    SAFE_BOTTOM = 68;
  const month = monthLabel(snapshot.period);
  let page = doc.addPage([W, H]);
  let y = H;
  const text = (
    str: string,
    x: number,
    yy: number,
    size: number,
    weight: 'regular' | 'bold' = 'regular',
    color = C.navy,
    opts?: {
      align?: 'left' | 'right' | 'center' | 'auto';
      maxWidth?: number;
      dir?: TextDir | 'auto';
    },
  ) => t.draw(page, str, x, yy, size, weight, color, opts);
  const right = (
    str: string,
    xr: number,
    yy: number,
    size: number,
    weight: 'regular' | 'bold' = 'regular',
    color = C.navy,
    dir: TextDir | 'auto' = 'auto',
  ) => t.drawRight(page, str, xr, yy, size, weight, color, dir);

  const continuationHeader = () => {
    page.drawRectangle({ x: 0, y: H - 34, width: W, height: 34, color: C.navy });
    const leftLabel = `AQR · ${title}`;
    const leftW = text(leftLabel, M, H - 22, 9, 'bold', C.white, { dir: 'ltr' });
    const suffix = ` · ${month}`;
    const suffixW = t.measure(suffix, 9, 'regular', 'ltr');
    const availNameW = Math.max(40, CW - leftW - 18 - suffixW);
    const nameDir = detectBaseDir(snapshot.student_name);
    const fittedName = t.fit(snapshot.student_name, 9, 'regular', availNameW, nameDir);
    right(suffix, W - M, H - 22, 9, 'regular', C.white, 'ltr');
    right(fittedName, W - M - suffixW, H - 22, 9, 'regular', C.white, nameDir);
    y = H - 60;
  };
  const ensure = (space: number) => {
    if (y - space < SAFE_BOTTOM) {
      page = doc.addPage([W, H]);
      continuationHeader();
      return true;
    }
    return false;
  };
  const section = (heading: string, minFollowing = 20) => {
    ensure(34 + minFollowing);
    y -= 8;
    text(heading, M, y, 13, 'bold');
    page.drawRectangle({ x: M, y: y - 7, width: 28, height: 2.5, color: C.gold });
    y -= 22;
  };

  // --- Jalur tajuk
  page.drawRectangle({ x: 0, y: H - 112, width: W, height: 112, color: C.navy });
  page.drawRectangle({ x: 0, y: H - 116, width: W, height: 4, color: C.gold });
  // Lambang AQR lutsinar terus di atas jalur tajuk (tanpa kotak).
  const tx = logos.aqr ? M + 78 : M;
  if (logos.aqr) page.drawImage(logos.aqr, { x: M, y: H - 104, width: 62, height: 73 });
  const badge = demo
    ? 'DEMO'
    : approved === 'tutor'
      ? 'REKOD TUTOR'
      : approved
        ? 'DILULUSKAN'
        : 'DRAF';
  const monthW = t.measure(month, 13.5, 'bold', 'ltr');
  const bw = t.measure(badge, 8.5, 'bold', 'ltr') + 18;
  const titleMaxW = W - M - Math.max(monthW, bw) - 16 - tx;
  const titleSize = t.fitSize(title, 20, 14, 'bold', titleMaxW);
  const subText = 'Rekod kehadiran dan perkembangan individu murid';
  const subSize = t.fitSize(subText, 9.5, 8, 'regular', W - M - bw - 16 - tx);
  text('AKADEMI AL-QURAN AR-RIYADH', tx, H - 40, 9, 'bold', C.gold, { dir: 'ltr' });
  text(title, tx, H - 68, titleSize, 'bold', C.white, { dir: 'ltr' });
  text(subText, tx, H - 88, subSize, 'regular', rgb(0.8, 0.84, 0.88), { dir: 'ltr' });
  right(month, W - M, H - 52, 13.5, 'bold', C.white, 'ltr');
  page.drawRectangle({
    x: W - M - bw,
    y: H - 84,
    width: bw,
    height: 18,
    color: approved && !demo ? C.teal : C.gold,
  });
  text(badge, W - M - bw + 9, H - 78, 8.5, 'bold', C.white, { dir: 'ltr' });
  y = H - 140;

  // --- Kad murid (nama panjang dibalut kemas dengan tinggi dinamik tanpa bertindih PROGRAM)
  const programs = [
    ...new Set(
      snapshot.attendance.map(
        (a) => a.class_name.split(' · ').slice(1).join(' · ') || a.class_name,
      ),
    ),
  ].filter(Boolean);
  const nameX = M + 18;
  const nameW = 278;
  const progX = M + 312;
  const progW = CW - 328;
  const nameDir = detectBaseDir(snapshot.student_name);
  let nameSize = 15;
  let nameLineH = 19;
  let nameLines = t.wrap(snapshot.student_name, nameSize, 'bold', nameW, nameDir);
  if (nameLines.length > 1) {
    nameSize = 13;
    nameLineH = 17;
    nameLines = t.wrap(snapshot.student_name, nameSize, 'bold', nameW, nameDir);
  }
  if (nameLines.length > 2) {
    nameSize = 11.5;
    nameLineH = 15.5;
    nameLines = t.wrap(snapshot.student_name, nameSize, 'bold', nameW, nameDir);
  }
  const progStr = programs.join(', ') || '—';
  const progDir = detectBaseDir(progStr);
  const progLineH = 14.5;
  const progLines = t.wrap(progStr, 10.5, 'bold', progW, progDir);
  const nameBlockH = nameLines.length * nameLineH;
  const progBlockH = progLines.length * progLineH;
  const cardH = Math.max(64, Math.max(nameBlockH, progBlockH) + 34);

  page.drawRectangle({
    x: M,
    y: y - cardH,
    width: CW,
    height: cardH,
    color: C.ivory,
    borderColor: C.line,
    borderWidth: 0.8,
  });
  page.drawRectangle({ x: M, y: y - cardH, width: 4, height: cardH, color: C.gold });
  text('NAMA MURID', nameX, y - 18, 7.5, 'bold', C.slate, { dir: 'ltr' });
  nameLines.forEach((l, i) =>
    text(l, nameX, y - 37 - i * nameLineH, nameSize, 'bold', C.navy, {
      align: 'left',
      maxWidth: nameW,
      dir: nameDir,
    }),
  );
  text('PROGRAM', progX, y - 18, 7.5, 'bold', C.slate, { dir: 'ltr' });
  progLines.forEach((l, i) =>
    text(l, progX, y - 36 - i * progLineH, 10.5, 'bold', C.navy, {
      align: 'left',
      maxWidth: progW,
      dir: progDir,
    }),
  );
  y -= cardH + 22;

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
    text(label, x + 12, y - 18, 7.5, 'bold', C.slate, { dir: 'ltr' });
    text(value, x + 12, y - 44, 20, 'bold', i === 2 ? C.teal : C.navy, { dir: 'ltr' });
  });
  y -= 82;

  // --- Ringkasan bertulis
  section('Ringkasan', 32);
  for (const l of t.wrap(narrative, 10.5, 'regular', CW, 'ltr')) {
    ensure(16.5);
    text(l, M, y, 10.5, 'regular', C.navy, { dir: 'ltr' });
    y -= 16.5;
  }
  y -= 10;

  // Rumusan tutor: ayat tutor sendiri, dipaparkan dalam kotak petikan yang selamat merentas halaman.
  if (snapshot.tutor_remark) {
    section('Rumusan tutor', 40);
    const remarkLineH = 16.5;
    const remarkW = CW - 28;
    const remarkLines: { text: string; dir: TextDir; gapBefore: number }[] = [];
    const paras = snapshot.tutor_remark
      .split(/\r?\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
    paras.forEach((para, pi) => {
      const pDir = detectBaseDir(para);
      t.wrap(para, 10.5, 'regular', remarkW, pDir).forEach((l, li) => {
        remarkLines.push({ text: l, dir: pDir, gapBefore: pi > 0 && li === 0 ? 6 : 0 });
      });
    });

    let idx = 0;
    while (idx < remarkLines.length) {
      ensure(remarkLineH + 22);
      const startIdx = idx;
      let usedH = 0;
      while (idx < remarkLines.length) {
        const extra = idx > startIdx ? remarkLines[idx].gapBefore : 0;
        const step = extra + remarkLineH;
        if (idx > startIdx && y - (usedH + step + 18) < SAFE_BOTTOM) break;
        usedH += step;
        idx++;
      }
      const boxH = usedH + 18;
      page.drawRectangle({ x: M, y: y - boxH + 14, width: CW, height: boxH, color: C.ivory });
      page.drawRectangle({ x: M, y: y - boxH + 14, width: 3, height: boxH, color: C.teal });
      let ly = y - 4;
      for (let k = startIdx; k < idx; k++) {
        if (k > startIdx && remarkLines[k].gapBefore) ly -= remarkLines[k].gapBefore;
        text(remarkLines[k].text, M + 16, ly, 10.5, 'regular', C.navy, {
          align: 'auto',
          maxWidth: remarkW,
          dir: remarkLines[k].dir,
        });
        ly -= remarkLineH;
      }
      y -= boxH + 8;
    }
    y -= 4;
  }

  // Rekod kelas tutor tiada invois: rujuk admin untuk jumlah yuran.
  if (approved === 'tutor') {
    const noteText =
      'Laporan ini merekod kelas yang dijalankan sahaja. Untuk jumlah yuran, sila rujuk admin AQR.';
    const noteLines = t.wrap(noteText, 9.5, 'regular', CW - 62, 'ltr');
    const noteH = Math.max(32, noteLines.length * 14 + 16);
    ensure(noteH + 12);
    page.drawRectangle({ x: M, y: y - noteH + 12, width: CW, height: noteH, color: C.ivory });
    page.drawRectangle({ x: M, y: y - noteH + 12, width: 3, height: noteH, color: C.gold });
    text('Nota:', M + 14, y - 7, 9.5, 'bold', C.navy, { dir: 'ltr' });
    noteLines.forEach((l, i) =>
      text(l, M + 48, y - 7 - i * 14, 9.5, 'regular', C.slate, { dir: 'ltr' }),
    );
    y -= noteH + 12;
  }

  // --- Jadual kehadiran (lajur seimbang, pembalutan pelbagai baris, tiada pemotongan senyap)
  const anyReading = snapshot.attendance.some((a) => hasReading(a.reading));
  const anyTopic = snapshot.attendance.some((a) => a.topic);
  const withReading = anyReading || anyTopic;
  const detailHeader = anyReading && anyTopic ? 'BACAAN / TOPIK' : anyReading ? 'BACAAN' : 'TOPIK';
  const cols: [string, number][] = withReading
    ? [
        ['BIL', 22],
        ['TARIKH', 62],
        ['HARI', 44],
        ['MASA', 60],
        ['PROGRAM', 100],
        [detailHeader, CW - 22 - 62 - 44 - 60 - 100 - 78],
        ['KEHADIRAN', 78],
      ]
    : [
        ['BIL', 28],
        ['TARIKH', 72],
        ['HARI', 60],
        ['MASA', 66],
        ['PROGRAM', CW - 28 - 72 - 60 - 66 - 92],
        ['KEHADIRAN', 92],
      ];
  const statusCol = cols.length - 1;
  const cellPad = 5;
  const cellSize = withReading ? 8.5 : 9;
  const cellLineH = withReading ? 12.5 : 13;

  type PreparedRow = {
    status: string;
    cells: { lines: string[]; dir: TextDir; weight: 'regular' | 'bold'; color: typeof C.navy }[];
    rowH: number;
  };

  const preparedRows: PreparedRow[] = snapshot.attendance.map((a, i) => {
    const { day, time } = klParts(a.date);
    const statusLabel = attendanceLabels[a.status] || a.status;
    const program = a.class_name.split(' · ').slice(1).join(' · ') || a.class_name;
    const detailText = [readingShort(a.reading), a.topic].filter(Boolean).join(' · ') || '—';
    const values = [
      String(i + 1),
      dateLabel(a.date),
      day,
      time,
      program,
      ...(withReading ? [detailText] : []),
      statusLabel,
    ];
    const cells = values.map((v, k) => {
      const [, w] = cols[k];
      const weight: 'regular' | 'bold' = k === statusCol ? 'bold' : 'regular';
      const dir = detectBaseDir(v);
      const lines = t.wrap(v, cellSize, weight, Math.max(12, w - cellPad * 2), dir);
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
      return { lines, dir, weight, color };
    });
    const maxLines = Math.max(1, ...cells.map((c) => c.lines.length));
    const rowH = Math.max(21, maxLines * cellLineH + 9);
    return { status: a.status, cells, rowH };
  });

  const headerH = 22;
  section('Rekod kehadiran', preparedRows.length ? headerH + preparedRows[0].rowH : 22);
  const tableHeader = () => {
    page.drawRectangle({ x: M, y: y - headerH + 14, width: CW, height: headerH, color: C.ivory });
    let x = M;
    cols.forEach(([h, w]) => {
      text(h, x + cellPad, y, 7.5, 'bold', C.slate, { dir: 'ltr' });
      x += w;
    });
    y -= headerH + 2;
  };
  if (!preparedRows.length) {
    text('Tiada rekod kehadiran bagi bulan ini.', M, y, 10.5, 'regular', C.slate, { dir: 'ltr' });
    y -= 20;
  } else {
    tableHeader();
    preparedRows.forEach((row, i) => {
      if (ensure(row.rowH)) tableHeader();
      const rowTop = y + 10;
      const rowBottom = rowTop - row.rowH;
      if (i % 2) {
        page.drawRectangle({ x: M, y: rowBottom, width: CW, height: row.rowH, color: C.zebra });
      }
      let x = M;
      row.cells.forEach((cell, k) => {
        const [, w] = cols[k];
        const innerW = Math.max(12, w - cellPad * 2);
        cell.lines.forEach((line, li) => {
          text(line, x + cellPad, y - li * cellLineH, cellSize, cell.weight, cell.color, {
            align: 'left',
            maxWidth: innerW,
            dir: cell.dir,
          });
        });
        x += w;
      });
      page.drawLine({
        start: { x: M, y: rowBottom },
        end: { x: M + CW, y: rowBottom },
        thickness: 0.5,
        color: C.line,
      });
      y -= row.rowH;
    });
  }
  y -= 12;

  // --- Ulasan tutor (selamat merentas halaman dan menyokong teks Arab/BiDi)
  section('Ulasan pembelajaran tutor', 30);
  if (!snapshot.feedback.length) {
    text('Belum ada ulasan diterbitkan bagi bulan ini.', M, y, 10.5, 'regular', C.slate, {
      dir: 'ltr',
    });
    y -= 20;
  }
  snapshot.feedback.forEach((f) => {
    const fbW = CW - 18;
    const fbLineH = 15;
    const fbLines: { text: string; dir: TextDir; gapBefore: number }[] = [];
    f.text
      .split(/\r?\n+/)
      .map((p) => p.trim())
      .filter(Boolean)
      .forEach((para, pi) => {
        const pDir = detectBaseDir(para);
        t.wrap(para, 10, 'regular', fbW, pDir).forEach((l, li) => {
          fbLines.push({ text: l, dir: pDir, gapBefore: pi > 0 && li === 0 ? 5 : 0 });
        });
      });
    if (!fbLines.length) fbLines.push({ text: '', dir: 'ltr', gapBefore: 0 });
    ensure(20 + Math.min(fbLines.length, 2) * fbLineH);
    let barTop = y + 10;
    const { day } = klParts(f.date);
    text(`${day}, ${dateLabel(f.date)}`, M + 12, y, 8.5, 'bold', C.slate, { dir: 'ltr' });
    y -= 15;
    for (let li = 0; li < fbLines.length; li++) {
      const item = fbLines[li];
      const step = item.gapBefore + fbLineH;
      if (y - step < SAFE_BOTTOM) {
        const barBottom = y + 8;
        if (barTop > barBottom) {
          page.drawRectangle({
            x: M,
            y: barBottom,
            width: 2.5,
            height: barTop - barBottom,
            color: C.gold,
          });
        }
        page = doc.addPage([W, H]);
        continuationHeader();
        barTop = y + 10;
      } else if (item.gapBefore) {
        y -= item.gapBefore;
      }
      text(item.text, M + 12, y, 10, 'regular', C.navy, {
        align: 'auto',
        maxWidth: fbW,
        dir: item.dir,
      });
      y -= fbLineH;
    }
    const barBottom = y + 8;
    if (barTop > barBottom) {
      page.drawRectangle({
        x: M,
        y: barBottom,
        width: 2.5,
        height: barTop - barBottom,
        color: C.gold,
      });
    }
    y -= 10;
  });

  // --- Perkembangan individu (jika ada)
  if (snapshot.progress.length) {
    y -= 4;
    section('Perkembangan individu', 24);
    const progDateW = 72;
    const masteryX = M + progDateW + 6;
    const masteryW = 176;
    const notesX = masteryX + masteryW + 8;
    const notesW = M + CW - notesX;
    snapshot.progress.forEach((p) => {
      const masteryStr = `Tahap ${p.mastery}/5 · ${masteryWords[p.mastery - 1] || ''}`;
      const masteryLines = t.wrap(masteryStr, 9.5, 'bold', masteryW, 'ltr');
      const noteText = p.notes?.trim() || '';
      const noteDir = detectBaseDir(noteText);
      const noteLines = noteText ? t.wrap(noteText, 9.5, 'regular', notesW, noteDir) : [];
      const rowH = Math.max(20, Math.max(masteryLines.length, noteLines.length, 1) * 14 + 6);
      ensure(rowH);
      text(dateLabel(p.date), M, y, 9.5, 'bold', C.slate, { dir: 'ltr' });
      masteryLines.forEach((ml, mi) =>
        text(ml, masteryX, y - mi * 14, 9.5, 'bold', C.navy, { dir: 'ltr' }),
      );
      noteLines.forEach((nl, ni) =>
        text(nl, notesX, y - ni * 14, 9.5, 'regular', C.slate, {
          align: 'auto',
          maxWidth: notesW,
          dir: noteDir,
        }),
      );
      page.drawLine({
        start: { x: M, y: y - rowH + 12 },
        end: { x: M + CW, y: y - rowH + 12 },
        thickness: 0.4,
        color: C.line,
      });
      y -= rowH;
    });
  }

  // --- Pengaki, penanda draf dan nombor halaman pada setiap halaman
  const pages = doc.getPages();
  const boldLatin = t.fontOf('bold');
  pages.forEach((pg, i) => {
    if (!approved)
      pg.drawText('DRAF', {
        x: 150,
        y: 330,
        size: 120,
        font: boldLatin,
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
    t.draw(
      pg,
      'Akademi Al-Quran Ar-Riyadh · Dokumen sulit untuk ibu bapa / penjaga',
      logos.ito ? M + 38 : M,
      32,
      8,
      'regular',
      C.slate,
      { dir: 'ltr' },
    );
    const label = `Halaman ${i + 1} / ${pages.length}`;
    t.drawRight(pg, label, W - M, 32, 8, 'regular', C.slate, 'ltr');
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
  arabicBytes?: Uint8Array;
  arabicBoldBytes?: Uint8Array;
};
const financialStatus: Record<string, string> = {
  issued: 'BELUM BAYAR',
  overdue: 'TERTUNGGAK',
  partially_paid: 'BAYARAN SEPARA',
  paid: 'DIBAYAR',
  draft: 'DRAF',
  void: 'BATAL',
};
// Invois dan resit bergaya jenama AQR: jalur tajuk berlogo, maklumat, jadual butiran pelbagai halaman dan jumlah.
export async function financialPdf(
  record: Row,
  type: 'invoice' | 'receipt',
  demo: boolean,
  extra: FinancialExtra = {},
) {
  const { PDFDocument, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const isInvoice = type === 'invoice';
  const docTitle = isInvoice ? 'Invois' : 'Resit Bayaran';
  const items = extra.items || [];
  const rawMethod = extra.payment?.method || '';
  const methodLabel = paymentMethodLabels[rawMethod] || rawMethod || '—';
  const allTexts: (string | null | undefined)[] = [
    String(record.number || ''),
    extra.guardian,
    methodLabel,
    extra.payment?.reference,
    extra.org?.phone,
    extra.org?.address,
    ...items.map((it) => it.description),
  ];
  const bundle: PdfFontBundle = {
    fontBytes: extra.fontBytes,
    boldBytes: extra.boldBytes,
    arabicBytes: extra.arabicBytes,
    arabicBoldBytes: extra.arabicBoldBytes,
  };
  const [t, brandLoaded] = await Promise.all([
    createPdfTextEngine(doc, allTexts, bundle),
    extra.brand
      ? Promise.resolve(extra.brand)
      : extra.fontBytes
        ? Promise.resolve({})
        : loadBrandBytes(),
  ]);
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
    CW = W - 2 * M,
    SAFE_BOTTOM = 78;
  let page = doc.addPage([W, H]);
  let y = H;
  const text = (
    str: string,
    x: number,
    yy: number,
    size: number,
    weight: 'regular' | 'bold' = 'regular',
    color = C.green,
    opts?: {
      align?: 'left' | 'right' | 'center' | 'auto';
      maxWidth?: number;
      dir?: TextDir | 'auto';
    },
  ) => t.draw(page, str, x, yy, size, weight, color, opts);
  const right = (
    str: string,
    xr: number,
    yy: number,
    size: number,
    weight: 'regular' | 'bold' = 'regular',
    color = C.green,
    dir: TextDir | 'auto' = 'auto',
  ) => t.drawRight(page, str, xr, yy, size, weight, color, dir);

  const recNumber = String(record.number || '—');
  const continuationHeader = () => {
    page.drawRectangle({ x: 0, y: H - 34, width: W, height: 34, color: C.green });
    const leftW = text(`AQR · ${docTitle}`, M, H - 22, 9, 'bold', C.white, { dir: 'ltr' });
    const numSuffix = `No. ${recNumber}`;
    const numW = t.measure(numSuffix, 9, 'regular', 'ltr');
    if (extra.guardian) {
      const sep = ' · ';
      const sepW = t.measure(sep, 9, 'regular', 'ltr');
      const avail = Math.max(40, CW - leftW - 18 - numW - sepW);
      const gDir = detectBaseDir(extra.guardian);
      const fittedG = t.fit(extra.guardian, 9, 'regular', avail, gDir);
      right(numSuffix, W - M, H - 22, 9, 'regular', C.white, 'ltr');
      right(sep, W - M - numW, H - 22, 9, 'regular', C.white, 'ltr');
      right(fittedG, W - M - numW - sepW, H - 22, 9, 'regular', C.white, gDir);
    } else {
      right(numSuffix, W - M, H - 22, 9, 'regular', C.white, 'ltr');
    }
    y = H - 60;
  };
  const ensure = (space: number) => {
    if (y - space < SAFE_BOTTOM) {
      page = doc.addPage([W, H]);
      continuationHeader();
      return true;
    }
    return false;
  };

  const details = (record.details || {}) as Record<string, unknown>;
  const amount = isInvoice ? Number(record.total_sen) : Number(details.amount_sen || 0);
  // --- Jalur tajuk berlogo
  page.drawRectangle({ x: 0, y: H - 112, width: W, height: 112, color: C.green });
  page.drawRectangle({ x: 0, y: H - 116, width: W, height: 4, color: C.gold });
  const tx = logos.aqr ? M + 78 : M;
  if (logos.aqr) page.drawImage(logos.aqr, { x: M, y: H - 104, width: 62, height: 73 });
  const badge = demo
    ? 'DEMO'
    : isInvoice
      ? financialStatus[String(record.status)] || ''
      : 'DITERIMA';
  const badgeW = badge ? t.measure(badge, 9, 'bold', 'ltr') + 22 : 0;
  const maxHeaderW = W - M - badgeW - (badge ? 16 : 0) - tx;
  text('AKADEMI AL-QURAN AR-RIYADH', tx, H - 40, 9, 'bold', C.gold, { dir: 'ltr' });
  text(docTitle, tx, H - 68, t.fitSize(docTitle, 22, 16, 'bold', maxHeaderW), 'bold', C.white, {
    dir: 'ltr',
  });
  text(
    t.fit(`No. ${recNumber}`, 10, 'regular', maxHeaderW, 'ltr'),
    tx,
    H - 88,
    10,
    'regular',
    C.muted,
    {
      dir: 'ltr',
    },
  );
  if (badge) {
    page.drawRectangle({
      x: W - M - badgeW,
      y: H - 80,
      width: badgeW,
      height: 22,
      color: badge === 'DIBAYAR' || badge === 'DITERIMA' ? C.teal : C.gold,
    });
    text(badge, W - M - badgeW + 11, H - 73, 9, 'bold', C.white, { dir: 'ltr' });
  }

  // --- Maklumat (nama penjaga panjang dibalut dengan tinggi kad dinamik)
  y = H - 140;
  const infoFields: { label: string; value: string; x: number; width: number }[] = isInvoice
    ? [
        { label: 'Kepada', value: extra.guardian || '—', x: M + 18, width: 320 },
        // Tiada tarikh akhir pada invois ibu bapa (keputusan pengguna 2 Nov 2026).
        {
          label: 'Bulan',
          value: record.period ? monthLabel(String(record.period)) : '—',
          x: M + 354,
          width: CW - 368,
        },
      ]
    : [
        { label: 'Diterima daripada', value: extra.guardian || '—', x: M + 18, width: 228 },
        {
          label: 'Tarikh bayaran',
          value: extra.payment?.paid_on ? dateLabel(`${extra.payment.paid_on}T04:00:00Z`) : '—',
          x: M + 260,
          width: 104,
        },
        { label: 'Kaedah', value: methodLabel, x: M + 378, width: CW - 392 },
      ];
  const fieldLineH = 15;
  const wrappedFields = infoFields.map((f) => {
    const dir = detectBaseDir(f.value);
    const lines = t.wrap(f.value, 11, 'bold', f.width, dir);
    return { ...f, dir, lines };
  });
  const maxFieldLines = Math.max(1, ...wrappedFields.map((f) => f.lines.length));
  const cardH = Math.max(64, maxFieldLines * fieldLineH + 34);
  page.drawRectangle({
    x: M,
    y: y - cardH,
    width: CW,
    height: cardH,
    color: C.ivory,
    borderColor: C.line,
    borderWidth: 0.8,
  });
  page.drawRectangle({ x: M, y: y - cardH, width: 4, height: cardH, color: C.gold });
  wrappedFields.forEach((f) => {
    text(f.label.toUpperCase(), f.x, y - 20, 7.5, 'bold', C.slate, { dir: 'ltr' });
    f.lines.forEach((l, li) =>
      text(l, f.x, y - 38 - li * fieldLineH, 11, 'bold', C.green, {
        align: 'left',
        maxWidth: f.width,
        dir: f.dir,
      }),
    );
  });
  y -= cardH + 26;

  // --- Jadual butiran (invois) — menyokong pelbagai baris & pelbagai halaman
  if (isInvoice) {
    const cols: [string, number, 'l' | 'r'][] = [
      ['BUTIRAN', CW - 56 - 86 - 92, 'l'],
      ['SESI', 56, 'r'],
      ['HARGA', 86, 'r'],
      ['JUMLAH', 92, 'r'],
    ];
    const padX = 10;
    const itemSize = 9.5;
    const itemLineH = 13.5;
    const tableHeaderH = 26;
    const drawTableHeader = () => {
      page.drawRectangle({
        x: M,
        y: y - tableHeaderH + 17,
        width: CW,
        height: tableHeaderH,
        color: C.green,
      });
      let x = M;
      cols.forEach(([h, w, align]) => {
        if (align === 'l') text(h, x + padX, y, 8, 'bold', C.white, { dir: 'ltr' });
        else right(h, x + w - padX, y, 8, 'bold', C.white, 'ltr');
        x += w;
      });
      y -= tableHeaderH + 2;
    };
    if (!items.length) {
      text('Tiada butiran invois direkodkan.', M, y, 10, 'regular', C.slate, { dir: 'ltr' });
      y -= 24;
    } else {
      const prepared = items.map((it) => {
        const descDir: TextDir = /[A-Za-z]/.test(it.description)
          ? 'ltr'
          : detectBaseDir(it.description);
        const descLines = t.wrap(
          it.description,
          itemSize,
          'regular',
          cols[0][1] - padX * 2,
          descDir,
        );
        const rowH = Math.max(24, descLines.length * itemLineH + 10);
        return { it, descDir, descLines, rowH };
      });
      ensure(tableHeaderH + prepared[0].rowH);
      drawTableHeader();
      prepared.forEach((row, i) => {
        if (ensure(row.rowH)) drawTableHeader();
        const rowTop = y + 11;
        const rowBottom = rowTop - row.rowH;
        if (i % 2) {
          page.drawRectangle({ x: M, y: rowBottom, width: CW, height: row.rowH, color: C.zebra });
        }
        let cx = M;
        row.descLines.forEach((l, li) => {
          text(l, cx + padX, y - li * itemLineH, itemSize, 'regular', C.green, {
            align: 'left',
            maxWidth: cols[0][1] - padX * 2,
            dir: row.descDir,
          });
        });
        cx += cols[0][1];
        right(
          String(row.it.quantity),
          cx + cols[1][1] - padX,
          y,
          itemSize,
          'regular',
          C.green,
          'ltr',
        );
        cx += cols[1][1];
        right(
          formatMoney(row.it.unit_price_sen),
          cx + cols[2][1] - padX,
          y,
          itemSize,
          'regular',
          C.green,
          'ltr',
        );
        cx += cols[2][1];
        right(
          formatMoney(row.it.total_sen),
          cx + cols[3][1] - padX,
          y,
          itemSize,
          'bold',
          C.green,
          'ltr',
        );
        page.drawLine({
          start: { x: M, y: rowBottom },
          end: { x: M + CW, y: rowBottom },
          thickness: 0.5,
          color: C.line,
        });
        y -= row.rowH;
      });
      y -= 16;
    }
  } else {
    const refStr = extra.payment?.reference || '—';
    const refLabel = 'Rujukan bayaran: ';
    const refLines = t.wrap(`${refLabel}${refStr}`, 10, 'regular', CW, 'ltr');
    ensure(refLines.length * 15 + 16);
    refLines.forEach((l) => {
      text(l, M, y, 10, 'regular', C.slate, { dir: 'ltr' });
      y -= 15;
    });
    y -= 16;
  }

  // --- Kotak jumlah (kekal utuh tanpa bertindih pengaki atau label)
  const bw = 250;
  const paid = Number(extra.paid_sen || 0);
  const summaryRows: [string, string][] = isInvoice
    ? [
        ['Jumlah invois', formatMoney(amount)],
        ['Telah dibayar', formatMoney(paid)],
      ]
    : [];
  const totalBlockH = summaryRows.length * 18 + 56;
  ensure(totalBlockH);
  summaryRows.forEach(([k, v]) => {
    text(k, W - M - bw, y, 10, 'regular', C.slate, { dir: 'ltr' });
    right(v, W - M, y, 10, 'bold', C.green, 'ltr');
    y -= 18;
  });
  y -= 12;
  const boxH = 42;
  page.drawRectangle({ x: W - M - bw, y: y - boxH + 18, width: bw, height: boxH, color: C.green });
  const totalLabel = isInvoice ? 'BAKI PERLU DIBAYAR' : 'JUMLAH DITERIMA';
  const totalLabelW = text(totalLabel, W - M - bw + 14, y - 5, 8.5, 'bold', C.gold, { dir: 'ltr' });
  const totalVal = formatMoney(isInvoice ? Math.max(0, amount - paid) : amount);
  const availAmtW = Math.max(60, bw - 28 - totalLabelW - 10);
  const amtSize = t.fitSize(totalVal, 15, 10.5, 'bold', availAmtW);
  right(totalVal, W - M - 14, y - 7, amtSize, 'bold', C.white, 'ltr');

  // --- Pengaki pada setiap halaman
  const pages = doc.getPages();
  const contact =
    [extra.org?.phone, extra.org?.address].filter(Boolean).join(' · ') || 'Islamic Tutor Online';
  const rightMeta = 'Dijana oleh portal AQR · MYR';
  const rightMetaW = t.measure(rightMeta, 8, 'regular', 'ltr');
  const fx = logos.ito ? M + 46 : M;
  const contactMaxW = Math.max(120, W - M - rightMetaW - 16 - fx);
  pages.forEach((pg, i) => {
    pg.drawLine({
      start: { x: M, y: 64 },
      end: { x: W - M, y: 64 },
      thickness: 0.6,
      color: C.line,
    });
    if (logos.ito) pg.drawImage(logos.ito, { x: M, y: 26, width: 38, height: 32 });
    t.draw(pg, ORGANIZATION, fx, 48, 8.5, 'bold', C.green, { dir: 'ltr' });
    t.draw(pg, t.fit(contact, 8, 'regular', contactMaxW), fx, 35, 8, 'regular', C.slate);
    t.drawRight(pg, rightMeta, W - M, 48, 8, 'regular', C.slate, 'ltr');
    if (pages.length > 1) {
      t.drawRight(
        pg,
        `Halaman ${i + 1} / ${pages.length}`,
        W - M,
        35,
        8,
        'regular',
        C.slate,
        'ltr',
      );
    }
  });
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
