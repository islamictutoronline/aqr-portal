// Sijil Khatam al-Quran: PDF A4 melintang, dijana sepenuhnya di pelayar (pdf-lib).
// Reka bentuk: kertas krim, palet matcha + pink sakura dengan cahaya lembut, panji di atas
// dengan logo AQR, motif bintang khatam (bintang lapan bucu) dan hadis Sahih al-Bukhari no. 5027.
import type { Color, PDFDocument, PDFImage, PDFPage } from 'pdf-lib';
import { createPdfTextEngine, type FontWeight, type PdfTextEngine } from './pdf-text';
import { assetUrl } from './transport';

export type KhatamCertificate = {
  studentName: string;
  icNumber?: string;
  /** Tarikh khatam, format YYYY-MM-DD. */
  khatamDate: string;
  /** Tarikh Hijrah yang dipaparkan (boleh diubah admin); kosong = tidak dipaparkan. */
  hijriDate?: string;
  /** Nama guru lengkap dengan gelaran, cth. "Ustaz Ahmad bin Ali". */
  teacherName: string;
  certificateNo?: string;
  signatoryName: string;
  signatoryTitle: string;
  signatoryOrg?: string;
  /** Tandatangan penandatangan (CEO/Pengurus) sahaja; guru tidak menandatangani. */
  signatureImage?: Uint8Array;
  showPartnerLogo?: boolean;
};

export type CertificateFontFile =
  | 'cert-cinzel-medium.ttf'
  | 'cert-cinzel-bold.ttf'
  | 'cert-cormorant-medium.woff'
  | 'cert-cormorant-bold.woff'
  | 'cert-cormorant-italic.woff'
  | 'cert-amiri-regular.ttf'
  | 'cert-amiri-bold.ttf';

export type CertificateAssets = {
  fonts: Record<CertificateFontFile, Uint8Array>;
  /** aqr-mark.png (emas + putih, untuk latar zamrud). */
  aqrMark?: Uint8Array;
  /** aqr-emblem.png (emas sahaja, untuk meterai). */
  aqrEmblem?: Uint8Array;
  /** ito-logo.png. */
  ito?: Uint8Array;
};

export const CERTIFICATE_FONT_FILES: CertificateFontFile[] = [
  'cert-cinzel-medium.ttf',
  'cert-cinzel-bold.ttf',
  'cert-cormorant-medium.woff',
  'cert-cormorant-bold.woff',
  'cert-cormorant-italic.woff',
  'cert-amiri-regular.ttf',
  'cert-amiri-bold.ttf',
];

// Hadis: Sahih al-Bukhari, Kitab Fada'il al-Quran, Bab Khayrukum man ta'allama al-Qur'an
// wa 'allamahu, no. 5027 (disemak melalui Jami' al-Sunnah). Lafaz dan harakat seperti sumber.
export const KHATAM_HADITH = 'خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ';
export const KHATAM_HADITH_MS =
  '“Sebaik-baik kamu ialah orang yang mempelajari al-Quran dan mengajarkannya.” (Riwayat al-Bukhari)';
export const KHATAM_TITLE_AR = 'شهادة ختم القرآن الكريم';

const MALAY_MONTHS = [
  'Januari',
  'Februari',
  'Mac',
  'April',
  'Mei',
  'Jun',
  'Julai',
  'Ogos',
  'September',
  'Oktober',
  'November',
  'Disember',
];
const HIJRI_MONTHS = [
  'Muharam',
  'Safar',
  'Rabiulawal',
  'Rabiulakhir',
  'Jamadilawal',
  'Jamadilakhir',
  'Rejab',
  'Syaaban',
  'Ramadan',
  'Syawal',
  'Zulkaedah',
  'Zulhijah',
];

const isoParts = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? { y, mo, d } : null;
};

/** "2026-11-25" → "25 November 2026". */
export function malayDate(iso: string): string {
  const p = isoParts(iso);
  return p ? `${p.d} ${MALAY_MONTHS[p.mo - 1]} ${p.y}` : iso;
}

/** Anggaran Hijrah (Umm al-Qura) dalam ejaan Malaysia, cth. "15 Jamadilakhir 1448H".
 *  Boleh berbeza sehari dengan takwim JAKIM; admin boleh membetulkannya pada borang. */
export function hijriDate(iso: string): string {
  const p = isoParts(iso);
  if (!p) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).formatToParts(new Date(Date.UTC(p.y, p.mo - 1, p.d)));
    const get = (t: string) => Number(parts.find((x) => x.type === t)?.value);
    const [d, mo, y] = [get('day'), get('month'), get('year')];
    if (!d || !mo || !y || mo > 12) return '';
    return `${d} ${HIJRI_MONTHS[mo - 1]} ${y}H`;
  } catch {
    return '';
  }
}

export function certificateFileName(c: Pick<KhatamCertificate, 'studentName'>): string {
  const slug = c.studentName
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `Sijil-Khatam-${slug || 'Murid'}.pdf`;
}

let assetCache: Promise<CertificateAssets> | null = null;
/** Muatkan fon dan logo sijil (sekali sahaja bagi setiap tab). */
export function loadCertificateAssets(): Promise<CertificateAssets> {
  assetCache ??= (async () => {
    const get = async (path: string) => {
      const r = await fetch(new URL(assetUrl(path), document.baseURI));
      if (!r.ok) throw new Error(`Aset sijil tidak dapat dimuatkan (${path})`);
      return new Uint8Array(await r.arrayBuffer());
    };
    const optional = (path: string) => get(path).catch(() => undefined);
    const [fontList, aqrMark, aqrEmblem, ito] = await Promise.all([
      Promise.all(CERTIFICATE_FONT_FILES.map((f) => get(`fonts/${f}`))),
      optional('brand/aqr-mark.png'),
      optional('brand/aqr-emblem.png'),
      optional('brand/ito-logo.png'),
    ]);
    const fonts = Object.fromEntries(
      CERTIFICATE_FONT_FILES.map((f, i) => [f, fontList[i]]),
    ) as CertificateAssets['fonts'];
    return { fonts, aqrMark, aqrEmblem, ito };
  })().catch((err) => {
    assetCache = null;
    throw err;
  });
  return assetCache;
}

const hex = (rgb: (r: number, g: number, b: number) => Color, h: string) =>
  rgb(
    parseInt(h.slice(1, 3), 16) / 255,
    parseInt(h.slice(3, 5), 16) / 255,
    parseInt(h.slice(5, 7), 16) / 255,
  );

async function embedImage(doc: PDFDocument, bytes?: Uint8Array): Promise<PDFImage | undefined> {
  if (!bytes || bytes.length < 4) return undefined;
  try {
    const png = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    return png ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
  } catch {
    return undefined;
  }
}

type Seg = { text: string; weight: FontWeight };

export async function khatamCertificatePdf(
  c: KhatamCertificate,
  assets: CertificateAssets,
): Promise<Uint8Array> {
  const { PDFDocument, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  doc.setTitle(`Sijil Khatam al-Quran - ${c.studentName}`);
  doc.setAuthor('Akademi Quran Ar-Riyadh');
  doc.setCreator('AQR');

  const W = 841.89,
    H = 595.28;
  const page = doc.addPage([W, H]);
  const f = assets.fonts;

  const teacher = c.teacherName.trim();
  const name = c.studentName.trim();
  const dateText = malayDate(c.khatamDate);
  const hijri = (c.hijriDate || '').trim();

  // Tiga enjin teks pada dokumen yang sama: Cinzel (tajuk & nama), Cormorant (teks + Arab Amiri),
  // Cormorant Italic (ayat pengantar). Nama Jawi/Arab tetap dilukis dengan fon Arab laporan.
  const serif = await createPdfTextEngine(doc, [KHATAM_TITLE_AR, KHATAM_HADITH, teacher], {
    fontBytes: f['cert-cormorant-medium.woff'],
    boldBytes: f['cert-cormorant-bold.woff'],
    arabicBytes: f['cert-amiri-regular.ttf'],
    arabicBoldBytes: f['cert-amiri-bold.ttf'],
  });
  const caps = await createPdfTextEngine(doc, [name], {
    fontBytes: f['cert-cinzel-medium.ttf'],
    boldBytes: f['cert-cinzel-bold.ttf'],
    arabicBytes: f['cert-amiri-regular.ttf'],
    arabicBoldBytes: f['cert-amiri-bold.ttf'],
  });
  const italic = await createPdfTextEngine(doc, [], { fontBytes: f['cert-cormorant-italic.woff'] });

  // Palet matcha + pink sakura, dengan cahaya lembut (glow) berlapis.
  const C = {
    paper: hex(rgb, '#FDF9F3'),
    matcha: hex(rgb, '#8DB26F'),
    matchaDeep: hex(rgb, '#4A7A45'),
    matchaDark: hex(rgb, '#355E36'),
    matchaSoft: hex(rgb, '#D3E4C3'),
    pink: hex(rgb, '#E596B0'),
    pinkDeep: hex(rgb, '#C65E86'),
    pinkSoft: hex(rgb, '#F8D9E3'),
    ink: hex(rgb, '#2F3B33'),
    muted: hex(rgb, '#7A7367'),
  };
  const cx = W / 2;

  // --- Bantuan lukisan ---
  const path = (pts: [number, number][], closed = true) =>
    'M ' +
    pts.map(([x, y]) => `${x.toFixed(2)} ${(H - y).toFixed(2)}`).join(' L ') +
    (closed ? ' Z' : '');
  const shape = (
    pts: [number, number][],
    opts: Parameters<PDFPage['drawSvgPath']>[1] = {},
    closed = true,
  ) => page.drawSvgPath(path(pts, closed), { x: 0, y: H, ...opts });
  // Bintang khatam (dua segi empat bertindih) — 16 bucu berselang jejari luar/dalam.
  const starPts = (x: number, y: number, R: number, rot = 0): [number, number][] => {
    const r = (R * Math.cos(Math.PI / 4)) / Math.cos(Math.PI / 8);
    return Array.from({ length: 16 }, (_, i) => {
      const a = rot + (i * Math.PI) / 8 + Math.PI / 2;
      const rad = i % 2 === 0 ? R : r;
      return [x + rad * Math.cos(a), y + rad * Math.sin(a)] as [number, number];
    });
  };
  // Cahaya lembut: elips sepusat lutsinar bertindan → kecerunan jejari (pdf-lib tiada kabur).
  const glow = (x: number, y: number, rx: number, ry: number, color: Color, peak = 0.5) => {
    const steps = 26;
    const opacity = 1 - Math.pow(1 - peak, 1 / steps);
    for (let i = 0; i < steps; i++) {
      const k = 1 - i / steps;
      page.drawEllipse({ x, y, xScale: rx * k, yScale: ry * k, color, opacity });
    }
  };
  type Rgb = { red: number; green: number; blue: number };
  const mix = (a: Color, b: Color, t: number) => {
    const [A, B] = [a as unknown as Rgb, b as unknown as Rgb];
    return rgb(
      A.red + (B.red - A.red) * t,
      A.green + (B.green - A.green) * t,
      A.blue + (B.blue - A.blue) * t,
    );
  };
  const white = rgb(1, 1, 1);
  // "3D blend": salinan berlapis diimbangi ke bawah-kanan dengan warna beransur (seperti alat
  // Blend Illustrator) — lapisan terjauh dilukis dahulu, objek utama dilukis di atas oleh pemanggil.
  const blend3d = (
    draw: (ox: number, oy: number, color: Color) => void,
    near: Color,
    far: Color,
    depth = 6,
    step = 0.42,
  ) => {
    for (let i = depth; i >= 1; i--)
      draw(i * step, -i * step, mix(near, far, (i - 1) / Math.max(depth - 1, 1)));
  };
  // Reben 3D: keluk Bezier diadun antara dua keluk berpintal; warna beransur matcha → pink.
  type Bez = [[number, number], [number, number], [number, number], [number, number]];
  const ribbon = (a: Bez, b: Bez, from: Color, to: Color, n = 22) => {
    const curve = (t: number, ox = 0, oy = 0) => {
      const p = a.map(([x, y], k) => [
        x + (b[k][0] - x) * t + ox,
        H - (y + (b[k][1] - y) * t + oy),
      ]);
      return `M ${p[0][0]} ${p[0][1]} C ${p[1][0]} ${p[1][1]}, ${p[2][0]} ${p[2][1]}, ${p[3][0]} ${p[3][1]}`;
    };
    for (let i = 0; i <= n; i++)
      page.drawSvgPath(curve(i / n, 2.5, -2.5), {
        x: 0,
        y: H,
        borderColor: C.matchaDark,
        borderWidth: 0.9,
        borderOpacity: 0.05,
      });
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      page.drawSvgPath(curve(t), {
        x: 0,
        y: H,
        borderColor: mix(from, to, t),
        borderWidth: i === 0 || i === n ? 1.1 : 0.7,
        borderOpacity: 0.62,
      });
    }
  };
  const centered = (
    eng: PdfTextEngine,
    text: string,
    y: number,
    size: number,
    w: FontWeight,
    color: Color,
  ) => eng.draw(page, text, cx - eng.measure(text, size, w) / 2, y, size, w, color);
  const centeredAt = (
    eng: PdfTextEngine,
    text: string,
    x: number,
    yy: number,
    size: number,
    color: Color,
  ) => eng.draw(page, text, x - eng.measure(text, size, 'regular') / 2, yy, size, 'regular', color);
  const tracked = (
    eng: PdfTextEngine,
    text: string,
    x: number,
    y: number,
    size: number,
    w: FontWeight,
    color: Color,
    track: number,
    align: 'center' | 'left' | 'right' = 'center',
  ) => {
    const chars = [...eng.sanitize(text)];
    const widths = chars.map((ch) => (ch === ' ' ? size * 0.32 : eng.measure(ch, size, w)));
    const total = widths.reduce((a, b) => a + b, 0) + track * Math.max(chars.length - 1, 0);
    let px = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
    chars.forEach((ch, i) => {
      if (ch !== ' ') eng.draw(page, ch, px, y, size, w, color);
      px += widths[i] + track;
    });
    return total;
  };

  // --- Latar, cahaya dan bingkai ---
  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: C.paper });
  glow(W - 70, H - 60, 330, 250, C.pink, 0.42);
  glow(70, 60, 330, 250, C.matcha, 0.38);
  glow(70, H - 50, 200, 160, C.matchaSoft, 0.55);
  glow(W - 60, 50, 210, 160, C.pinkSoft, 0.6);
  glow(cx, H - 80, 150, 120, C.pinkSoft, 0.55);
  // Jalur bingkai matcha dilukis selepas cahaya supaya tepi kertas kekal bersih.
  for (const r of [
    { x: 0, y: 0, width: W, height: 16 },
    { x: 0, y: H - 16, width: W, height: 16 },
    { x: 0, y: 0, width: 16, height: H },
    { x: W - 16, y: 0, width: 16, height: H },
  ])
    page.drawRectangle({ ...r, color: C.matcha });
  // Tepi jalur bercerun (bevel): garis cerah di dalam, garis gelap di luar.
  page.drawRectangle({
    x: 16,
    y: 16,
    width: W - 32,
    height: H - 32,
    borderColor: white,
    borderWidth: 1,
    borderOpacity: 0.55,
  });
  page.drawRectangle({
    x: 1,
    y: 1,
    width: W - 2,
    height: H - 2,
    borderColor: C.matchaDark,
    borderWidth: 1.5,
    borderOpacity: 0.35,
  });
  page.drawRectangle({
    x: 22,
    y: 22,
    width: W - 44,
    height: H - 44,
    borderColor: C.pink,
    borderWidth: 1.4,
  });
  page.drawRectangle({
    x: 27,
    y: 27,
    width: W - 54,
    height: H - 54,
    borderColor: C.matcha,
    borderWidth: 0.6,
  });

  // Tera air: roset bintang khatam besar di tengah.
  const wm = { borderColor: C.matchaDeep, borderWidth: 1, borderOpacity: 0.07 };
  const wy = 268;
  shape(starPts(cx, wy, 205), wm);
  shape(starPts(cx, wy, 205, Math.PI / 8), wm);
  shape(starPts(cx, wy, 132), wm);
  shape(starPts(cx, wy, 132, Math.PI / 8), wm);
  page.drawCircle({ x: cx, y: wy, size: 212, ...wm });
  page.drawCircle({ x: cx, y: wy, size: 70, ...wm });

  // Reben 3D di sudut atas kanan dan bawah kiri (pepenjuru).
  ribbon(
    [
      [W - 31, H - 250],
      [W - 150, H - 215],
      [W - 160, H - 70],
      [W - 330, H - 31],
    ],
    [
      [W - 31, H - 120],
      [W - 250, H - 170],
      [W - 100, H - 40],
      [W - 275, H - 31],
    ],
    C.matcha,
    C.pink,
  );
  ribbon(
    [
      [31, 250],
      [150, 215],
      [160, 70],
      [330, 31],
    ],
    [
      [31, 120],
      [250, 170],
      [100, 40],
      [275, 31],
    ],
    C.pink,
    C.matcha,
  );

  // Hiasan bucu.
  for (const [x, y] of [
    [27, 27],
    [W - 27, 27],
    [27, H - 27],
    [W - 27, H - 27],
  ] as [number, number][]) {
    shape(starPts(x + 1.2, y - 1.2, 12), { color: C.pinkDeep, opacity: 0.35 });
    shape(starPts(x, y, 12), { color: C.paper, borderColor: C.pink, borderWidth: 1 });
    shape(starPts(x, y, 7, Math.PI / 8), { color: C.matcha });
  }
  for (const x of [8, W - 8]) shape(starPts(x, H / 2, 5), { color: C.pinkSoft });

  // Panji matcha dengan logo AQR.
  const bw = 64,
    bTop = H - 16,
    bSide = H - 104,
    bTip = H - 126;
  const bannerPts = (ox = 0, oy = 0, grow = 0): [number, number][] => [
    [cx - bw - grow + ox, bTop],
    [cx - bw - grow + ox, bSide + oy],
    [cx + ox, bTip + oy - grow],
    [cx + bw + grow + ox, bSide + oy],
    [cx + bw + grow + ox, bTop],
  ];
  // Bayang lembut di bawah panji (lapisan lutsinar makin besar = kabur).
  for (let i = 1; i <= 8; i++)
    shape(bannerPts(i * 0.5, -i * 0.9, i * 0.6), { color: C.matchaDark, opacity: 0.045 });
  shape(bannerPts(), { color: C.matchaDark });
  // Bevel: separuh kiri lebih cerah — panji kelihatan berlipat di tengah.
  shape(
    [
      [cx - bw, bTop],
      [cx - bw, bSide],
      [cx, bTip],
      [cx, bTop],
    ],
    { color: white, opacity: 0.07 },
  );
  shape(
    [
      [cx - bw + 6, bTop],
      [cx - bw + 6, bSide + 3],
      [cx, bTip + 7],
      [cx + bw - 6, bSide + 3],
      [cx + bw - 6, bTop],
    ],
    { borderColor: C.pinkSoft, borderWidth: 0.8 },
    false,
  );
  const mark = await embedImage(doc, assets.aqrMark);
  if (mark) {
    const h = 80,
      w = (mark.width / mark.height) * h;
    page.drawImage(mark, { x: cx - w / 2, y: bSide - 2, width: w, height: h });
  }

  // --- Tajuk ---
  const arW = serif.measure(KHATAM_TITLE_AR, 27, 'bold');
  blend3d(
    (ox, oy, col) =>
      serif.draw(page, KHATAM_TITLE_AR, cx - arW / 2 + ox, H - 162 + oy, 27, 'bold', col),
    C.pink,
    C.pinkSoft,
    4,
    0.4,
  );
  centered(serif, KHATAM_TITLE_AR, H - 162, 27, 'bold', C.pinkDeep);
  blend3d(
    (ox, oy, col) =>
      tracked(caps, 'SIJIL KHATAM AL-QURAN', cx + ox, H - 196 + oy, 24, 'bold', col, 3.2),
    C.pink,
    C.pinkSoft,
    6,
    0.42,
  );
  tracked(caps, 'SIJIL KHATAM AL-QURAN', cx, H - 196, 24, 'bold', C.matchaDeep, 3.2);
  const dy = H - 212;
  for (const [a, b] of [
    [cx - 120, cx - 16],
    [cx + 16, cx + 120],
  ])
    page.drawLine({ start: { x: a, y: dy }, end: { x: b, y: dy }, thickness: 0.8, color: C.pink });
  shape(starPts(cx, dy, 7), { color: C.matcha });
  page.drawCircle({ x: cx - 124, y: dy, size: 1.6, color: C.pink });
  page.drawCircle({ x: cx + 124, y: dy, size: 1.6, color: C.pink });

  centered(
    italic,
    'Dengan penuh kesyukuran, sijil ini dianugerahkan kepada',
    H - 238,
    15.5,
    'regular',
    C.muted,
  );

  // --- Nama murid (saiz disesuaikan; dibalut dua baris jika terlalu panjang) ---
  const nameMax = 640;
  let y = H - 280;
  let nameSize = caps.fitSize(name, 34, 19, 'bold', nameMax);
  let nameLines = [name];
  if (caps.measure(name, nameSize, 'bold') > nameMax) {
    nameSize = 22;
    nameLines = caps.wrap(name, nameSize, 'bold', nameMax).slice(0, 2);
  }
  const nameBlock = (nameLines.length - 1) * nameSize * 1.2;
  glow(cx, y + nameSize * 0.32 - nameBlock / 2, 330, 34 + nameBlock / 2, C.pinkSoft, 0.75);
  nameLines.forEach((line, i) => {
    if (i > 0) y -= nameSize * 1.2;
    const lw = caps.measure(line, nameSize, 'bold');
    blend3d(
      (ox, oy, col) => caps.draw(page, line, cx - lw / 2 + ox, y + oy, nameSize, 'bold', col),
      C.pinkDeep,
      C.pinkSoft,
      7,
      nameSize / 70,
    );
    centered(caps, line, y, nameSize, 'bold', C.matchaDark);
  });
  y -= 16;
  page.drawLine({
    start: { x: cx - 210, y },
    end: { x: cx + 210, y },
    thickness: 0.6,
    color: C.pink,
  });
  shape(
    [
      [cx, y + 3.5],
      [cx + 6, y],
      [cx, y - 3.5],
      [cx - 6, y],
    ],
    { color: C.matcha },
  );
  if (c.icNumber?.trim()) {
    y -= 17;
    tracked(caps, `NO. K/P: ${c.icNumber.trim()}`, cx, y, 10, 'regular', C.muted, 1.4);
  }

  // --- Teks penghargaan (teks kaya: tarikh dan guru ditebalkan) ---
  const segs: Seg[] = [
    {
      text: 'atas kejayaan mengkhatamkan bacaan al-Quran 30 juzuk secara bertajwid melalui pengajian dalam talian pada',
      weight: 'regular',
    },
    { text: hijri ? `${dateText} bersamaan ${hijri},` : `${dateText},`, weight: 'bold' },
    { text: 'di bawah bimbingan', weight: 'regular' },
    { text: `${teacher}.`, weight: 'bold' },
  ];
  const bodySize = 15;
  const space = serif.fontOf('regular').widthOfTextAtSize(' ', bodySize);
  const bodyMax = 620;
  // Frasa tebal (tarikh, nama guru) tidak dipecahkan antara baris selagi muat satu baris.
  const words = segs.flatMap((s) =>
    s.weight === 'bold' && serif.measure(s.text, bodySize, 'bold') <= bodyMax
      ? [s]
      : s.text
          .split(/\s+/)
          .filter(Boolean)
          .map((t) => ({ text: t, weight: s.weight })),
  );
  const lines: { words: Seg[]; width: number }[] = [];
  let cur: Seg[] = [],
    curW = 0;
  for (const wd of words) {
    const ww = serif.measure(wd.text, bodySize, wd.weight);
    const next = cur.length ? curW + space + ww : ww;
    if (cur.length && next > bodyMax) {
      lines.push({ words: cur, width: curW });
      cur = [wd];
      curW = ww;
    } else {
      cur.push(wd);
      curW = next;
    }
  }
  if (cur.length) lines.push({ words: cur, width: curW });
  y -= 25;
  for (const line of lines) {
    let px = cx - line.width / 2;
    for (const wd of line.words) {
      const color = wd.weight === 'bold' ? C.matchaDeep : C.ink;
      px += serif.draw(page, wd.text, px, y, bodySize, wd.weight, color) + space;
    }
    y -= 21;
  }

  // --- Hadis ---
  // Ruang di atas tandatangan/meterai (≤ y 160 di sisi) — terjemahan digugurkan dahulu jika
  // ruang tidak mencukupi (contohnya nama dua baris + No. K/P).
  const hadithY = Math.min(y - 16, 222);
  if (hadithY >= 168) {
    centered(serif, KHATAM_HADITH, hadithY, 17, 'bold', C.pinkDeep);
    if (hadithY - 16 >= 153)
      centered(italic, KHATAM_HADITH_MS, hadithY - 16, 11, 'regular', C.muted);
  }

  // --- Meterai (kiri) ---
  const sealX = 200,
    sealY = 98;
  glow(sealX, sealY, 70, 70, C.pinkSoft, 0.8);
  glow(sealX + 3, sealY - 5, 46, 46, C.matchaDark, 0.22);
  blend3d(
    (ox, oy, col) => {
      shape(starPts(sealX + ox, sealY + oy, 40), { color: col });
      shape(starPts(sealX + ox, sealY + oy, 40, Math.PI / 8), { color: col });
    },
    C.pinkDeep,
    C.pink,
    4,
    0.6,
  );
  shape(starPts(sealX, sealY, 40), { color: C.pink });
  shape(starPts(sealX, sealY, 40, Math.PI / 8), { color: C.pink });
  page.drawCircle({ x: sealX + 1.5, y: sealY - 1.5, size: 30, color: C.matchaDark, opacity: 0.5 });
  page.drawCircle({
    x: sealX,
    y: sealY,
    size: 30,
    color: C.matchaDark,
    borderColor: C.pinkSoft,
    borderWidth: 1.2,
  });
  // Kilauan (highlight) di bahagian atas kiri — kesan cembung.
  page.drawCircle({
    x: sealX - 1,
    y: sealY + 1,
    size: 28,
    borderColor: white,
    borderWidth: 1,
    borderOpacity: 0.3,
  });
  page.drawCircle({ x: sealX, y: sealY, size: 25.5, borderColor: C.pinkSoft, borderWidth: 0.5 });
  const emblem = await embedImage(doc, assets.aqrEmblem);
  if (emblem) {
    const w = 34,
      h = (emblem.height / emblem.width) * w;
    page.drawImage(emblem, { x: sealX - w / 2, y: sealY - h / 2 + 1, width: w, height: h });
  }

  // --- Tandatangan penandatangan (kanan) ---
  const sigX = W - 205,
    lineY = 100;
  const sig = await embedImage(doc, c.signatureImage);
  if (sig) {
    const s = Math.min(170 / sig.width, 60 / sig.height);
    page.drawImage(sig, {
      x: sigX - (sig.width * s) / 2,
      y: lineY - 1,
      width: sig.width * s,
      height: sig.height * s,
    });
  }
  page.drawLine({
    start: { x: sigX - 105, y: lineY },
    end: { x: sigX + 105, y: lineY },
    thickness: 0.7,
    color: C.matchaDeep,
  });
  const person = c.signatoryName.trim() || ' ';
  const pSize = serif.fitSize(person, 13, 9.5, 'bold', 250);
  const pText = serif.fit(person, pSize, 'bold', 250);
  serif.draw(
    page,
    pText,
    sigX - serif.measure(pText, pSize, 'bold') / 2,
    lineY - 15,
    pSize,
    'bold',
    C.ink,
  );
  tracked(
    caps,
    (c.signatoryTitle || 'Pengurus').toUpperCase(),
    sigX,
    lineY - 28,
    8.2,
    'regular',
    C.pinkDeep,
    1.4,
  );
  if (c.signatoryOrg?.trim()) {
    const os = serif.fitSize(c.signatoryOrg.trim(), 10.5, 8, 'regular', 250);
    centeredAt(serif, c.signatoryOrg.trim(), sigX, lineY - 40, os, C.muted);
  }

  // --- Kaki: rakan kerjasama (tengah) & no. sijil ---
  if (c.showPartnerLogo !== false) {
    const ito = await embedImage(doc, assets.ito);
    if (ito) {
      const h = 34,
        w = (ito.width / ito.height) * h;
      centeredAt(italic, 'dengan kerjasama', cx, 92, 10.5, C.muted);
      page.drawImage(ito, { x: cx - w / 2, y: 50, width: w, height: h });
    }
  }
  if (c.certificateNo?.trim())
    tracked(
      caps,
      `NO. SIJIL: ${c.certificateNo.trim()}`,
      44,
      37,
      7.5,
      'regular',
      C.muted,
      1,
      'left',
    );

  return doc.save();
}
