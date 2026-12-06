import { Dataset, ORGANIZATION, Rate, formatMoney, dateLabel, fileName } from './core';
import { allowanceRows } from './reporting';
import { monthLabel, embedBrand } from './student-reports';
import { BrandBytes, loadBrandBytes } from './brand';
import { createPdfTextEngine, detectBaseDir, type PdfFontBundle, type TextDir } from './pdf-text';

export type PayslipLine = { label: string; rate_sen: number; sessions: number; total_sen: number };
export type Payslip = {
  tutorId: string;
  tutorName: string;
  month: string;
  jobTitle: string;
  department: string;
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  lines: PayslipLine[];
  sessions: number;
  total_sen: number;
};

// Penyata pendapatan tutor: satu baris bagi setiap program × tempoh yang ada sesi dibayar,
// dikira daripada elaun automatik (sesi selesai; Cuti bermaklum tidak dibayar).
export function buildPayslip(data: Dataset, tutorId: string, month: string): Payslip {
  const all = (t: string) => data[t] || [];
  const rows = allowanceRows(data, month).filter((r) => r.tutorId === tutorId && r.payable_sen > 0);
  const classesById = new Map<unknown, (typeof data.classes)[number]>(
    all('classes').map((c) => [c.id, c]),
  );
  const programsById = new Map<unknown, (typeof data.programs)[number]>(
    all('programs').map((p) => [p.id, p]),
  );
  const programsByCode = new Map<unknown, (typeof data.programs)[number]>(
    all('programs').map((p) => [p.code, p]),
  );
  const programOf = (classId: unknown) => programsById.get(classesById.get(classId)?.program_id);
  const lastDay = `${month}-28`;
  const rates = (all('tutor_allowance_rates') as unknown as Rate[]).filter(
    (r) =>
      String(r.effective_from) <= lastDay && (!r.effective_to || r.effective_to >= `${month}-01`),
  );
  const counted = new Set<unknown>();
  const lines: PayslipLine[] = rates.map((rate) => {
    const program = programsByCode.get(rate.program_code);
    const matched = rows.filter(
      (r) =>
        programOf(r.session.class_id)?.code === rate.program_code &&
        r.minutes === rate.duration_minutes &&
        r.rate_sen === Number(rate.amount_sen),
    );
    matched.forEach((r) => counted.add(r));
    return {
      label: `${String(program?.name || rate.program_code)} (${rate.duration_minutes} minit)`,
      rate_sen: Number(rate.amount_sen),
      sessions: matched.length,
      total_sen: matched.reduce((n, r) => n + r.payable_sen, 0),
    };
  });
  // Sesi berbayar dengan kadar khas (kelas/tutor, migrasi 38) atau kadar lama yang tiada dalam
  // senarai semasa: satu baris bagi setiap program × tempoh × kadar sebenar.
  const extra = new Map<string, PayslipLine>();
  for (const r of rows.filter((r) => !counted.has(r))) {
    const program = programOf(r.session.class_id);
    const label = `${String(program?.name || 'Lain-lain')} (${r.minutes} minit) · kadar khas`;
    const key = `${label}|${r.rate_sen}`;
    const line = extra.get(key) || { label, rate_sen: r.rate_sen ?? 0, sessions: 0, total_sen: 0 };
    line.sessions += 1;
    line.total_sen += r.payable_sen;
    extra.set(key, line);
  }
  lines.push(...extra.values());
  // Hanya baris yang ada sesi bagi tutor ini (tiada senarai program kosong).
  const used = lines.filter((l) => l.sessions > 0);
  const details: Record<string, unknown> =
    all('tutor_payment_details').find((d) => d.staff_id === tutorId) || {};
  return {
    tutorId,
    tutorName: String(all('staff_profiles').find((s) => s.id === tutorId)?.display_name || 'Tutor'),
    month,
    jobTitle: String(details.job_title || 'Guru Online Part Time'),
    department: String(details.department || 'Al-Quran'),
    bankName: String(details.bank_name || ''),
    accountHolder: String(details.account_holder || ''),
    accountNumber: String(details.account_number || ''),
    lines: used,
    sessions: rows.length,
    total_sen: rows.reduce((n, r) => n + r.payable_sen, 0),
  };
}

export async function payslipPdf(
  slip: Payslip,
  payDate: string,
  org: { phone?: string; address?: string } = {},
  fontBytes?: Uint8Array,
  boldBytes?: Uint8Array,
  brand?: BrandBytes,
  arabicBytes?: Uint8Array,
  arabicBoldBytes?: Uint8Array,
) {
  const { PDFDocument, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const monthText = monthLabel(slip.month);
  const allTexts: (string | null | undefined)[] = [
    slip.tutorName,
    slip.jobTitle,
    slip.department,
    slip.bankName,
    slip.accountHolder,
    slip.accountNumber,
    org.phone,
    org.address,
    ...slip.lines.map((l) => l.label),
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
    ivory: rgb(0.973, 0.961, 0.933),
    zebra: rgb(0.984, 0.98, 0.965),
    slate: rgb(0.396, 0.443, 0.506),
    line: rgb(0.91, 0.91, 0.9),
    white: rgb(1, 1, 1),
    muted: rgb(0.8, 0.84, 0.88),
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
    const leftW = text('AQR · Penyata Pendapatan', M, H - 22, 9, 'bold', C.white, { dir: 'ltr' });
    const suffix = ` · ${monthText}`;
    const suffixW = t.measure(suffix, 9, 'regular', 'ltr');
    const avail = Math.max(40, CW - leftW - 18 - suffixW);
    const nDir = detectBaseDir(slip.tutorName);
    const fittedName = t.fit(slip.tutorName, 9, 'regular', avail, nDir);
    right(suffix, W - M, H - 22, 9, 'regular', C.white, 'ltr');
    right(fittedName, W - M - suffixW, H - 22, 9, 'regular', C.white, nDir);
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

  // --- Jalur tajuk
  page.drawRectangle({ x: 0, y: H - 112, width: W, height: 112, color: C.navy });
  page.drawRectangle({ x: 0, y: H - 116, width: W, height: 4, color: C.gold });
  const tx = logos.aqr ? M + 78 : M;
  if (logos.aqr) page.drawImage(logos.aqr, { x: M, y: H - 104, width: 62, height: 73 });
  const badge = 'SULIT';
  const bw = t.measure(badge, 14, 'bold', 'ltr') + 30;
  const maxHeaderW = W - M - bw - 16 - tx;
  text('AKADEMI AL-QURAN AR-RIYADH', tx, H - 40, 9, 'bold', C.gold, { dir: 'ltr' });
  text(
    'Penyata Pendapatan',
    tx,
    H - 68,
    t.fitSize('Penyata Pendapatan', 22, 16, 'bold', maxHeaderW),
    'bold',
    C.white,
    { dir: 'ltr' },
  );
  text(`Bulan ${monthText}`, tx, H - 88, 10, 'regular', C.muted, { dir: 'ltr' });
  page.drawRectangle({ x: W - M - bw, y: H - 82, width: bw, height: 32, color: C.gold });
  text(badge, W - M - bw + 15, H - 71, 14, 'bold', C.white, { dir: 'ltr' });

  // --- Maklumat tutor (nama/jawatan/jabatan panjang dibalut dengan tinggi kad dinamik)
  y = H - 140;
  const col1X = M + 18;
  const col1W = 240;
  const col2X = M + 274;
  const col2W = CW - 288;
  const fieldLineH = 14.5;
  const wrapField = (value: string, w: number) => {
    const val = value || '—';
    const dir = detectBaseDir(val);
    return { dir, lines: t.wrap(val, 11, 'bold', w, dir) };
  };
  const fNama = wrapField(slip.tutorName, col1W);
  const fJawatan = wrapField(slip.jobTitle, col2W);
  const fJabatan = wrapField(slip.department, col1W);
  const fBulan = wrapField(monthText, col2W);
  const row1Lines = Math.max(fNama.lines.length, fJawatan.lines.length);
  const row2Lines = Math.max(fJabatan.lines.length, fBulan.lines.length);
  const row1H = row1Lines * fieldLineH + 22;
  const row2H = row2Lines * fieldLineH + 22;
  const cardH = Math.max(86, row1H + row2H + 10);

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
  const drawCardField = (
    label: string,
    field: { dir: TextDir; lines: string[] },
    x: number,
    yy: number,
    width: number,
  ) => {
    text(label.toUpperCase(), x, yy, 7.5, 'bold', C.slate, { dir: 'ltr' });
    field.lines.forEach((l, i) =>
      text(l, x, yy - 16 - i * fieldLineH, 11, 'bold', C.navy, {
        align: 'left',
        maxWidth: width,
        dir: field.dir,
      }),
    );
  };
  drawCardField('Nama', fNama, col1X, y - 18, col1W);
  drawCardField('Jawatan', fJawatan, col2X, y - 18, col2W);
  drawCardField('Jabatan', fJabatan, col1X, y - 18 - row1H, col1W);
  drawCardField('Bulan', fBulan, col2X, y - 18 - row1H, col2W);
  y -= cardH + 24;

  // --- Jadual butiran (menyokong pembalutan pelbagai baris & pelbagai halaman)
  const cols: [string, number, 'l' | 'r'][] = [
    ['BUTIRAN', CW - 84 - 84 - 94, 'l'],
    ['HARGA', 84, 'r'],
    ['BILANGAN SESI', 84, 'r'],
    ['JUMLAH', 94, 'r'],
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
      color: C.navy,
    });
    let x = M;
    cols.forEach(([h, w, align]) => {
      if (align === 'l') text(h, x + padX, y, 8, 'bold', C.white, { dir: 'ltr' });
      else right(h, x + w - padX, y, 8, 'bold', C.white, 'ltr');
      x += w;
    });
    y -= tableHeaderH + 2;
  };

  if (!slip.lines.length) {
    ensure(tableHeaderH + 26);
    drawTableHeader();
    text('Tiada sesi dibayar bagi bulan ini.', M + padX, y, 10, 'regular', C.slate, { dir: 'ltr' });
    y -= 24;
  } else {
    const prepared = slip.lines.map((l) => {
      const dir: TextDir = /[A-Za-z]/.test(l.label) ? 'ltr' : detectBaseDir(l.label);
      const descLines = t.wrap(l.label, itemSize, 'regular', cols[0][1] - padX * 2, dir);
      const rowH = Math.max(24, descLines.length * itemLineH + 10);
      return { l, dir, descLines, rowH };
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
      const muted = row.l.sessions === 0;
      const color = muted ? C.slate : C.navy;
      let cx = M;
      row.descLines.forEach((dl, li) => {
        text(dl, cx + padX, y - li * itemLineH, itemSize, 'regular', color, {
          align: 'left',
          maxWidth: cols[0][1] - padX * 2,
          dir: row.dir,
        });
      });
      cx += cols[0][1];
      right(
        row.l.rate_sen ? formatMoney(row.l.rate_sen) : '—',
        cx + cols[1][1] - padX,
        y,
        itemSize,
        'regular',
        color,
        'ltr',
      );
      cx += cols[1][1];
      right(String(row.l.sessions), cx + cols[2][1] - padX, y, itemSize, 'regular', color, 'ltr');
      cx += cols[2][1];
      right(
        formatMoney(row.l.total_sen),
        cx + cols[3][1] - padX,
        y,
        itemSize,
        muted ? 'regular' : 'bold',
        color,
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
  }

  ensure(36);
  page.drawRectangle({ x: M, y: y - 10, width: CW, height: 28, color: C.ivory });
  page.drawRectangle({ x: M, y: y + 17, width: CW, height: 1.5, color: C.gold });
  text('JUMLAH', M + padX, y, 10, 'bold', C.navy, { dir: 'ltr' });
  right(String(slip.sessions), M + CW - cols[3][1] - padX, y, 10, 'bold', C.navy, 'ltr');
  right(formatMoney(slip.total_sen), M + CW - padX, y, 10, 'bold', C.navy, 'ltr');
  y -= 36;

  // --- Maklumat bayaran & pendapatan bersih (dibalut kemas & kekal di atas pengaki)
  const leftW = CW * 0.6;
  const leftBoxW = leftW - 10;
  const valX = M + 126;
  const valW = M + leftBoxW - valX - 12;
  const payLineH = 13.5;
  const payRowsRaw: [string, string][] = [
    ['Tarikh bayaran', payDate ? dateLabel(`${payDate}T04:00:00Z`) : '—'],
    ['Nama bank', slip.bankName || '—'],
    ['Pemegang akaun', slip.accountHolder || '—'],
    ['No. akaun', slip.accountNumber || '—'],
  ];
  const payRows = payRowsRaw.map(([k, v]) => {
    const dir = detectBaseDir(v);
    const lines = t.wrap(v, 9, 'bold', valW, dir);
    return { k, dir, lines, h: Math.max(16, lines.length * payLineH + 3) };
  });
  const payContentH = payRows.reduce((sum, r) => sum + r.h, 0);
  const boxH = Math.max(104, 38 + payContentH + 10);

  const disclaimer =
    'Elaun dikira automatik daripada sesi yang direkod: Hadir, Lewat, Ganti dan Tidak hadir dibayar; Cuti bermaklum tidak dibayar.';
  const disclaimerLines = t.wrap(disclaimer, 8, 'regular', CW, 'ltr');
  const bottomBlockH = boxH + 18 + disclaimerLines.length * 11.5;
  ensure(bottomBlockH);

  page.drawRectangle({
    x: M,
    y: y - boxH,
    width: leftBoxW,
    height: boxH,
    color: C.white,
    borderColor: C.line,
    borderWidth: 0.8,
  });
  text('MAKLUMAT BAYARAN', M + 14, y - 20, 8, 'bold', C.slate, { dir: 'ltr' });
  let py = y - 40;
  payRows.forEach((row) => {
    text(row.k, M + 14, py, 9, 'regular', C.slate, { dir: 'ltr' });
    row.lines.forEach((l, li) =>
      text(l, valX, py - li * payLineH, 9, 'bold', C.navy, {
        align: 'left',
        maxWidth: valW,
        dir: row.dir,
      }),
    );
    py -= row.h;
  });

  const rx = M + leftW;
  const rw = CW - leftW;
  page.drawRectangle({ x: rx, y: y - boxH, width: rw, height: boxH, color: C.navy });
  text('PENDAPATAN BERSIH', rx + 16, y - 24, 8.5, 'bold', C.gold, { dir: 'ltr' });
  const netStr = formatMoney(slip.total_sen);
  const netSize = t.fitSize(netStr, 23, 13, 'bold', rw - 32);
  text(netStr, rx + 16, y - Math.min(62, boxH * 0.56), netSize, 'bold', C.white, { dir: 'ltr' });
  text(`${slip.sessions} sesi dibayar`, rx + 16, y - boxH + 18, 9, 'regular', C.muted, {
    dir: 'ltr',
  });

  y -= boxH + 18;
  disclaimerLines.forEach((l) => {
    text(l, M, y, 8, 'regular', C.slate, { dir: 'ltr' });
    y -= 11.5;
  });

  // --- Pengaki organisasi pada setiap halaman
  const pages = doc.getPages();
  const contact = [org.phone, org.address].filter(Boolean).join(' · ') || 'Islamic Tutor Online';
  const rightMeta = 'Dokumen sulit · dijana oleh portal AQR';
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
    t.draw(pg, ORGANIZATION, fx, 48, 8.5, 'bold', C.navy, { dir: 'ltr' });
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
  doc.setTitle(`Penyata Pendapatan ${slip.tutorName} ${monthText}`);
  doc.setAuthor(ORGANIZATION);
  return new Uint8Array(await doc.save());
}

export const payslipFileName = (s: Payslip) =>
  fileName(['Payslip', s.tutorName, monthLabel(s.month)], 'pdf');
export async function payslipsZip(
  slips: Payslip[],
  payDate: string,
  org: { phone?: string; address?: string },
) {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  for (const s of slips) zip.file(payslipFileName(s), await payslipPdf(s, payDate, org));
  return zip.generateAsync({ type: 'blob' });
}
