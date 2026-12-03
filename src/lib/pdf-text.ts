// Enjin teks PDF dengan sokongan fon Latin + Arab/Jawi (Noto Naskh Arabic), GPOS harakat,
// susunan dwiarah (BiDi UAX #9), pembalutan baris selamat, dan pembersihan aksara tanpa glif.
import type { Color, PDFDocument, PDFFont, PDFName, PDFPage } from 'pdf-lib';
import { assetUrl } from './transport';

export type ReportFontFile =
  'report-latin.woff' | 'report-latin-bold.woff' | 'report-arabic.ttf' | 'report-arabic-bold.ttf';

export type FontWeight = 'regular' | 'bold';
export type TextDir = 'ltr' | 'rtl';
export type TextAlign = 'left' | 'right' | 'center' | 'auto';

export type PdfFontBundle = {
  fontBytes?: Uint8Array;
  boldBytes?: Uint8Array;
  arabicBytes?: Uint8Array;
  arabicBoldBytes?: Uint8Array;
};

type FontkitGlyph = { id: number; codePoints: number[] };
type FontkitPosition = {
  xAdvance: number;
  yAdvance: number;
  xOffset: number;
  yOffset: number;
};
type FontkitRun = { glyphs: FontkitGlyph[]; positions: FontkitPosition[] };
type FontkitFont = {
  unitsPerEm: number;
  hasGlyphForCodePoint(cp: number): boolean;
  layout(
    str: string,
    userFeatures?: unknown,
    script?: string,
    language?: string,
    direction?: string,
  ): FontkitRun;
};
type FontkitModule = {
  create(bytes: Uint8Array): FontkitFont;
};

type PdfOps = {
  pushGraphicsState: typeof import('pdf-lib').pushGraphicsState;
  popGraphicsState: typeof import('pdf-lib').popGraphicsState;
  beginText: typeof import('pdf-lib').beginText;
  endText: typeof import('pdf-lib').endText;
  setFontAndSize: typeof import('pdf-lib').setFontAndSize;
  setTextMatrix: typeof import('pdf-lib').setTextMatrix;
  showText: typeof import('pdf-lib').showText;
  setFillingColor: typeof import('pdf-lib').setFillingColor;
  PDFHexString: typeof import('pdf-lib').PDFHexString;
};

const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u0870-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

const fontCache = new Map<string, Promise<Uint8Array>>();

// Fon setempat sahaja; dicache dalam memori supaya ZIP berbilang PDF tidak mengulangi fetch.
export function loadReportFont(file: ReportFontFile) {
  let pending = fontCache.get(file);
  if (!pending) {
    pending = fetch(new URL(assetUrl(`fonts/${file}`), document.baseURI))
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

export function hasArabicText(text: string): boolean {
  return ARABIC_RE.test(text);
}

export function anyArabicText(texts: (string | null | undefined)[]): boolean {
  for (const t of texts) {
    if (t && ARABIC_RE.test(t)) return true;
  }
  return false;
}

// --- Pengelasan Unicode & BiDi (UAX #9) ---

type BidiType = 'L' | 'AL' | 'EN' | 'AN' | 'ES' | 'CS' | 'ET' | 'NSM' | 'ON' | 'WS';
type ScriptKind = 'latin' | 'arabic';

const MIRROR_PAIRS: Record<string, string> = {
  '(': ')',
  ')': '(',
  '[': ']',
  ']': '[',
  '{': '}',
  '}': '{',
  '<': '>',
  '>': '<',
  '«': '»',
  '»': '«',
};

const OPEN_TO_CLOSE: Record<string, string> = {
  '(': ')',
  '[': ']',
  '{': '}',
  '<': '>',
  '«': '»',
};

const CLOSE_SET = new Set(Object.values(OPEN_TO_CLOSE));

function isArabicBlock(cp: number): boolean {
  return (
    (cp >= 0x0600 && cp <= 0x06ff) ||
    (cp >= 0x0750 && cp <= 0x077f) ||
    (cp >= 0x0870 && cp <= 0x08ff) ||
    (cp >= 0xfb50 && cp <= 0xfdff) ||
    (cp >= 0xfe70 && cp <= 0xfeff)
  );
}

function isArabicMark(cp: number): boolean {
  return (
    (cp >= 0x0610 && cp <= 0x061a) ||
    (cp >= 0x064b && cp <= 0x065f) ||
    cp === 0x0670 ||
    (cp >= 0x06d6 && cp <= 0x06dc) ||
    (cp >= 0x06df && cp <= 0x06e4) ||
    (cp >= 0x06e7 && cp <= 0x06e8) ||
    (cp >= 0x06ea && cp <= 0x06ed) ||
    (cp >= 0x08d3 && cp <= 0x08ff)
  );
}

function isArabicIndicDigit(cp: number): boolean {
  return (cp >= 0x0660 && cp <= 0x0669) || (cp >= 0x06f0 && cp <= 0x06f9);
}

function isArabicPunctuation(cp: number): boolean {
  return (
    cp === 0x060c || // ،
    cp === 0x061b || // ؛
    cp === 0x061f || // ؟
    cp === 0x066a || // ٪
    cp === 0x066b || // ٫
    cp === 0x066c || // ٬
    cp === 0x06d4 || // ۔
    cp === 0xfd3e || // ﴾
    cp === 0xfd3f // ﴿
  );
}

function isCombiningMark(cp: number): boolean {
  return (
    isArabicMark(cp) ||
    (cp >= 0x0300 && cp <= 0x036f) ||
    (cp >= 0xfe20 && cp <= 0xfe2f) ||
    cp === 0x200c ||
    cp === 0x200d
  );
}

function classifyBidi(cp: number): BidiType {
  if (cp === 0x20 || cp === 0x09) return 'WS';
  if (cp >= 0x30 && cp <= 0x39) return 'EN';
  if (isArabicIndicDigit(cp)) return 'AN';
  if (isArabicMark(cp) || (cp >= 0x0300 && cp <= 0x036f)) return 'NSM';
  if (isArabicPunctuation(cp)) return 'ON';
  if (isArabicBlock(cp)) return 'AL';
  if (cp === 0x2b || cp === 0x2d) return 'ES'; // + -
  if (cp === 0x2c || cp === 0x2e || cp === 0x3a || cp === 0x2f) return 'CS'; // , . : /
  if (cp === 0x25 || cp === 0x24 || cp === 0x23) return 'ET'; // % $ #
  if (
    (cp >= 0x41 && cp <= 0x5a) ||
    (cp >= 0x61 && cp <= 0x7a) ||
    (cp >= 0xc0 && cp <= 0x024f && cp !== 0xd7 && cp !== 0xf7)
  ) {
    return 'L';
  }
  return 'ON';
}

// Kesan arah asas perenggan mengikut aksara kuat pertama (UAX #9 P2–P3).
export function detectBaseDir(text: string): TextDir {
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (cp === 0x200f) return 'rtl';
    if (cp === 0x200e) return 'ltr';
    const t = classifyBidi(cp);
    if (t === 'AL') return 'rtl';
    if (t === 'L') return 'ltr';
  }
  return 'ltr';
}

export type VisualRun = {
  text: string;
  script: ScriptKind;
  rtl: boolean;
};

// Susun semula satu baris teks secara visual (UAX #9) dan pecahkan kepada larian fon Latin/Arab.
export function bidiVisualRuns(
  line: string,
  baseDir: TextDir,
  hasArabicFont: boolean,
): VisualRun[] {
  if (!line) return [];
  if (!hasArabicFont || !ARABIC_RE.test(line)) {
    return [{ text: line, script: 'latin', rtl: false }];
  }

  const chars = Array.from(line);
  const n = chars.length;
  const cps = chars.map((c) => c.codePointAt(0)!);
  const origTypes = cps.map(classifyBidi);
  const types: BidiType[] = [...origTypes];
  const baseLevel = baseDir === 'rtl' ? 1 : 0;
  const sos: 'L' | 'R' = baseDir === 'rtl' ? 'R' : 'L';
  const eos: 'L' | 'R' = sos;

  // W1: Tanda gabung (NSM) mewarisi jenis aksara sebelumnya.
  for (let i = 0; i < n; i++) {
    if (types[i] === 'NSM') {
      types[i] = i === 0 ? (sos === 'R' ? 'AL' : 'L') : types[i - 1];
    }
  }

  // W2: Nombor Eropah selepas huruf Arab (AL) menjadi AN (kekal LTR pada aras 2 dalam konteks RTL).
  let lastStrong: 'L' | 'AL' = sos === 'R' ? 'AL' : 'L';
  for (let i = 0; i < n; i++) {
    if (types[i] === 'L' || types[i] === 'AL') lastStrong = types[i] as 'L' | 'AL';
    else if (types[i] === 'EN' && lastStrong === 'AL') types[i] = 'AN';
  }

  // W4: Pemisah tunggal (+, -, ., ,, :, /) antara dua nombor sejenis mengikut jenis nombor itu.
  for (let i = 1; i < n - 1; i++) {
    if (types[i] === 'ES' && types[i - 1] === 'EN' && types[i + 1] === 'EN') {
      types[i] = 'EN';
    } else if (
      types[i] === 'CS' &&
      ((types[i - 1] === 'EN' && types[i + 1] === 'EN') ||
        (types[i - 1] === 'AN' && types[i + 1] === 'AN'))
    ) {
      types[i] = types[i - 1];
    }
  }

  // W5: Penamat nombor (%, $) bersebelahan EN menjadi EN.
  for (let i = 0; i < n; i++) {
    if (types[i] !== 'ET') continue;
    let j = i;
    while (j < n && types[j] === 'ET') j++;
    const adjEN = (i > 0 && types[i - 1] === 'EN') || (j < n && types[j] === 'EN');
    if (adjEN) {
      for (let k = i; k < j; k++) types[k] = 'EN';
    }
    i = j - 1;
  }

  // W6: ES, ET, CS yang tinggal menjadi neutral (ON).
  for (let i = 0; i < n; i++) {
    if (types[i] === 'ES' || types[i] === 'ET' || types[i] === 'CS') types[i] = 'ON';
  }

  // W7: EN yang didahului kuat L (dalam perenggan LTR) menjadi L.
  let prevStrongW7: 'L' | 'AL' = sos === 'R' ? 'AL' : 'L';
  for (let i = 0; i < n; i++) {
    if (types[i] === 'L' || types[i] === 'AL') prevStrongW7 = types[i] as 'L' | 'AL';
    else if (types[i] === 'EN' && prevStrongW7 === 'L') types[i] = 'L';
  }

  // N0: Kurungan berpasangan mengikut arah kandungan atau konteks perenggan.
  const strongOf = (t: BidiType): 'L' | 'R' | null => {
    if (t === 'L') return 'L';
    if (t === 'AL' || t === 'EN' || t === 'AN') return 'R';
    return null;
  };
  const stack: { idx: number; close: string }[] = [];
  const pairs: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const ch = chars[i];
    if (OPEN_TO_CLOSE[ch]) {
      stack.push({ idx: i, close: OPEN_TO_CLOSE[ch] });
    } else if (CLOSE_SET.has(ch)) {
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s].close === ch) {
          pairs.push([stack[s].idx, i]);
          stack.length = s;
          break;
        }
      }
    }
  }
  pairs.sort((a, b) => a[0] - b[0]);
  const embedStrong: 'L' | 'R' = baseDir === 'rtl' ? 'R' : 'L';
  for (const [openIdx, closeIdx] of pairs) {
    let foundEmbed = false;
    let foundOpp = false;
    for (let k = openIdx + 1; k < closeIdx; k++) {
      const s = strongOf(types[k]);
      if (s === embedStrong) {
        foundEmbed = true;
        break;
      }
      if (s) foundOpp = true;
    }
    let resolved: 'L' | 'AL' | null = null;
    if (foundEmbed) {
      resolved = embedStrong === 'R' ? 'AL' : 'L';
    } else if (foundOpp) {
      let ctx: 'L' | 'R' = sos;
      for (let k = openIdx - 1; k >= 0; k--) {
        const s = strongOf(types[k]);
        if (s) {
          ctx = s;
          break;
        }
      }
      resolved = ctx === 'R' ? 'AL' : 'L';
    }
    if (resolved) {
      types[openIdx] = resolved;
      types[closeIdx] = resolved;
    }
  }

  // N1 & N2: Leraikan neutral (ON, WS) mengikut jiran kuat atau arah asas.
  for (let i = 0; i < n; i++) {
    if (types[i] !== 'ON' && types[i] !== 'WS') continue;
    let j = i;
    while (j < n && (types[j] === 'ON' || types[j] === 'WS')) j++;
    let before: 'L' | 'R' = sos;
    for (let k = i - 1; k >= 0; k--) {
      const s = strongOf(types[k]);
      if (s) {
        before = s;
        break;
      }
    }
    let after: 'L' | 'R' = eos;
    for (let k = j; k < n; k++) {
      const s = strongOf(types[k]);
      if (s) {
        after = s;
        break;
      }
    }
    const resolved: BidiType =
      before === after ? (before === 'R' ? 'AL' : 'L') : baseDir === 'rtl' ? 'AL' : 'L';
    for (let k = i; k < j; k++) types[k] = resolved;
    i = j - 1;
  }

  // I1 & I2: Tetapkan aras benaman bagi setiap aksara.
  const levels = new Array<number>(n).fill(baseLevel);
  for (let i = 0; i < n; i++) {
    const t = types[i];
    if (baseLevel === 0) {
      if (t === 'AL') levels[i] = 1;
      else if (t === 'AN' || t === 'EN') levels[i] = 2;
      else levels[i] = 0;
    } else {
      if (t === 'L' || t === 'EN' || t === 'AN') levels[i] = 2;
      else levels[i] = 1;
    }
  }

  // L1: Ruang kosong di hujung baris kembali kepada arah asas.
  for (let i = n - 1; i >= 0 && origTypes[i] === 'WS'; i--) {
    levels[i] = baseLevel;
  }

  // Tentukan skrip fon bagi setiap aksara (sebelum pembalikan).
  const scripts: ScriptKind[] = cps.map((cp) => (isArabicBlock(cp) ? 'arabic' : 'latin'));
  // Ruang di antara dua aksara Arab pada aras ganjil kekal dalam larian fon Arab.
  for (let i = 0; i < n; i++) {
    if (origTypes[i] === 'WS' && levels[i] % 2 === 1) {
      const prevAr = i > 0 && scripts[i - 1] === 'arabic';
      const nextAr = i + 1 < n && scripts[i + 1] === 'arabic';
      if (prevAr || nextAr) scripts[i] = 'arabic';
    }
  }

  // Cerminkan kurungan pada aras RTL (L4), kecuali kurungan tidak berpasangan yang melekat pada huruf Latin (cth. "(Encik" yang terbalut).
  const pairedIndices = new Set<number>();
  for (const [o, c] of pairs) {
    pairedIndices.add(o);
    pairedIndices.add(c);
  }
  const items = chars.map((ch, i) => {
    let outCh = ch;
    if (levels[i] % 2 === 1 && MIRROR_PAIRS[ch]) {
      const isOpen = Boolean(OPEN_TO_CLOSE[ch]);
      const isClose = CLOSE_SET.has(ch);
      const unpairedNextToLatin =
        !pairedIndices.has(i) &&
        ((isOpen && i + 1 < n && origTypes[i + 1] === 'L') ||
          (isClose && i > 0 && origTypes[i - 1] === 'L'));
      if (!unpairedNextToLatin) outCh = MIRROR_PAIRS[ch];
    }
    return {
      ch: outCh,
      level: levels[i],
      script: scripts[i],
    };
  });

  // L2: Balikkan jujukan bersebelahan daripada aras tertinggi ke aras 1.
  let maxLevel = 0;
  for (const lv of levels) if (lv > maxLevel) maxLevel = lv;
  for (let lv = maxLevel; lv >= 1; lv--) {
    let i = 0;
    while (i < n) {
      if (items[i].level < lv) {
        i++;
        continue;
      }
      let j = i;
      while (j < n && items[j].level >= lv) j++;
      for (let a = i, b = j - 1; a < b; a++, b--) {
        const tmp = items[a];
        items[a] = items[b];
        items[b] = tmp;
      }
      i = j;
    }
  }

  // Kumpulkan aksara bersebelahan mengikut (skrip, arah RTL).
  const runs: VisualRun[] = [];
  for (let i = 0; i < n;) {
    const script = items[i].script;
    const rtl = script === 'arabic' && items[i].level % 2 === 1;
    let j = i + 1;
    while (
      j < n &&
      items[j].script === script &&
      (items[j].script === 'arabic' && items[j].level % 2 === 1) === rtl
    ) {
      j++;
    }
    const slice = items.slice(i, j).map((x) => x.ch);
    // Untuk larian Arab RTL, balikkan kembali ke susunan logik supaya fontkit.layout membentuk &
    // membalikkan glif mengikut GSUB/GPOS OpenType (sambil mengekalkan harakat selepas huruf asas).
    const text = rtl ? slice.reverse().join('') : slice.join('');
    runs.push({ text, script, rtl });
    i = j;
  }
  return runs;
}

// Pecahkan perkataan kepada gugusan huruf + tanda gabung supaya pemotongan tidak memisahkan harakat.
function splitClusters(word: string): string[] {
  const clusters: string[] = [];
  for (const ch of word) {
    const cp = ch.codePointAt(0)!;
    if (clusters.length > 0 && isCombiningMark(cp)) {
      clusters[clusters.length - 1] += ch;
    } else {
      clusters.push(ch);
    }
  }
  return clusters;
}

const CHAR_REPLACEMENTS: Record<string, string> = {
  '\u00a0': ' ',
  '\u202f': ' ',
  '\u2009': ' ',
  '\u2002': ' ',
  '\u2003': ' ',
  '\u2004': ' ',
  '\u2005': ' ',
  '\u2006': ' ',
  '\u2007': ' ',
  '\u2008': ' ',
  '\u200a': ' ',
  '\u02bf': "'", // ʿ (ayn transliterasi)
  '\u02be': "'", // ʾ (hamzah transliterasi)
  '\u02bb': "'",
  '\u02bc': "'",
  '\u02b9': "'",
  '\u02c8': "'",
  '\u2010': '-',
  '\u2011': '-',
  '\u2012': '-',
  '\u2212': '-',
  '\u2022': '·',
};

// Aksara kawalan halimunan yang tidak patut dicetak sebagai kotak .notdef.
function isStrippedControl(cp: number): boolean {
  return (
    cp === 0x00ad || // soft hyphen
    cp === 0x200b || // ZWSP
    cp === 0x200e || // LRM
    cp === 0x200f || // RLM
    (cp >= 0x202a && cp <= 0x202e) || // LRE/RLE/PDF/LRO/RLO
    (cp >= 0x2066 && cp <= 0x2069) || // LRI/RLI/FSI/PDI
    cp === 0xfeff || // BOM
    (cp >= 0xfe00 && cp <= 0xfe0f) || // variation selectors
    (cp >= 0x00 && cp <= 0x08) ||
    cp === 0x0b ||
    cp === 0x0c ||
    (cp >= 0x0e && cp <= 0x1f)
  );
}

// --- Konteks Penulisan PDF (Latin + Arab GPOS + BiDi) ---

export type PdfTextEngine = {
  hasArabic: boolean;
  sanitize: (text: string) => string;
  measure: (text: string, size: number, weight?: FontWeight, dir?: TextDir | 'auto') => number;
  wrap: (
    text: string,
    size: number,
    weight: FontWeight,
    maxWidth: number,
    dir?: TextDir | 'auto',
  ) => string[];
  fit: (
    text: string,
    size: number,
    weight: FontWeight,
    maxWidth: number,
    dir?: TextDir | 'auto',
  ) => string;
  fitSize: (
    text: string,
    maxSize: number,
    minSize: number,
    weight: FontWeight,
    maxWidth: number,
  ) => number;
  draw: (
    page: PDFPage,
    text: string,
    x: number,
    y: number,
    size: number,
    weight: FontWeight,
    color: Color,
    opts?: { align?: TextAlign; maxWidth?: number; dir?: TextDir | 'auto' },
  ) => number;
  drawRight: (
    page: PDFPage,
    text: string,
    xr: number,
    y: number,
    size: number,
    weight: FontWeight,
    color: Color,
    dir?: TextDir | 'auto',
  ) => number;
  fontOf: (weight?: FontWeight) => PDFFont;
};

// Sediakan enjin teks PDF untuk satu dokumen: muatkan fon Arab secara malas hanya apabila perlu.
export async function createPdfTextEngine(
  doc: PDFDocument,
  allTexts: (string | null | undefined)[],
  bundle: PdfFontBundle = {},
): Promise<PdfTextEngine> {
  const pdflib = await import('pdf-lib');
  const fontkit = (await import('@pdf-lib/fontkit')).default as unknown as FontkitModule;
  doc.registerFontkit(fontkit as unknown as Parameters<PDFDocument['registerFontkit']>[0]);

  const needAr = anyArabicText(allTexts);
  const canFetch = typeof document !== 'undefined';

  const loadOptionalArabic = async (
    provided: Uint8Array | undefined,
    file: 'report-arabic.ttf' | 'report-arabic-bold.ttf',
  ): Promise<Uint8Array | undefined> => {
    if (provided) return provided;
    if (!needAr || !canFetch) return undefined;
    try {
      return await loadReportFont(file);
    } catch {
      return undefined;
    }
  };

  const [regularBytes, boldBytesLoaded, arRegularBytes, arBoldBytes] = await Promise.all([
    bundle.fontBytes ? Promise.resolve(bundle.fontBytes) : loadReportFont('report-latin.woff'),
    bundle.boldBytes
      ? Promise.resolve(bundle.boldBytes)
      : bundle.fontBytes
        ? Promise.resolve(bundle.fontBytes)
        : loadReportFont('report-latin-bold.woff'),
    loadOptionalArabic(bundle.arabicBytes, 'report-arabic.ttf'),
    loadOptionalArabic(bundle.arabicBoldBytes ?? bundle.arabicBytes, 'report-arabic-bold.ttf'),
  ]);

  const latinRegular = await doc.embedFont(regularBytes, { subset: true });
  const latinBold = await doc.embedFont(boldBytesLoaded, { subset: true });

  let arRegularPdf: PDFFont | undefined;
  let arBoldPdf: PDFFont | undefined;
  let arRegularFk: FontkitFont | undefined;
  let arBoldFk: FontkitFont | undefined;

  if (arRegularBytes) {
    arRegularPdf = await doc.embedFont(arRegularBytes, { subset: false });
    arRegularFk = fontkit.create(arRegularBytes);
    if (arBoldBytes && arBoldBytes !== arRegularBytes) {
      arBoldPdf = await doc.embedFont(arBoldBytes, { subset: false });
      arBoldFk = fontkit.create(arBoldBytes);
    } else {
      arBoldPdf = arRegularPdf;
      arBoldFk = arRegularFk;
    }
  }

  // Semak liputan glif fon Latin melalui embedder dalaman jika tersedia, atau fontkit.create.
  const latinRegularFk =
    (latinRegular as unknown as { embedder?: { font?: FontkitFont } }).embedder?.font ??
    fontkit.create(regularBytes);

  const ops: PdfOps = {
    pushGraphicsState: pdflib.pushGraphicsState,
    popGraphicsState: pdflib.popGraphicsState,
    beginText: pdflib.beginText,
    endText: pdflib.endText,
    setFontAndSize: pdflib.setFontAndSize,
    setTextMatrix: pdflib.setTextMatrix,
    showText: pdflib.showText,
    setFillingColor: pdflib.setFillingColor,
    PDFHexString: pdflib.PDFHexString,
  };

  // Cache kunci sumber fon bagi setiap halaman supaya kamus fon halaman tidak berulang.
  const pageFontKeys = new WeakMap<PDFPage, Map<PDFFont, PDFName>>();
  const getFontKey = (page: PDFPage, pdfFont: PDFFont): PDFName => {
    let map = pageFontKeys.get(page);
    if (!map) {
      map = new Map();
      pageFontKeys.set(page, map);
    }
    let key = map.get(pdfFont);
    if (!key) {
      key = page.node.newFontDictionary(pdfFont.name, pdfFont.ref);
      map.set(pdfFont, key);
    }
    return key;
  };

  const hasAr = Boolean(arRegularPdf && arRegularFk);
  const latinOf = (w: FontWeight = 'regular') => (w === 'bold' ? latinBold : latinRegular);
  const arPdfOf = (w: FontWeight = 'regular') => (w === 'bold' ? arBoldPdf : arRegularPdf);
  const arFkOf = (w: FontWeight = 'regular') => (w === 'bold' ? arBoldFk : arRegularFk);

  // Bersihkan aksara yang tidak wujud dalam kedua-dua fon (emoji, transliterasi, kawalan halimunan).
  const sanitize = (raw: string): string => {
    let out = '';
    let dropped = false;
    for (const ch of String(raw ?? '')) {
      if (ch === '\n' || ch === '\r') {
        out += ch;
        continue;
      }
      const mapped = CHAR_REPLACEMENTS[ch];
      if (mapped !== undefined) {
        out += mapped;
        continue;
      }
      const cp = ch.codePointAt(0)!;
      if (isStrippedControl(cp)) continue;
      if (isArabicBlock(cp)) {
        if (hasAr && arRegularFk!.hasGlyphForCodePoint(cp)) {
          out += ch;
        } else {
          dropped = true;
        }
        continue;
      }
      if ((cp === 0x200c || cp === 0x200d) && hasAr) {
        out += ch;
        continue;
      }
      if (latinRegularFk.hasGlyphForCodePoint(cp)) {
        out += ch;
        continue;
      }
      // Cuba tanggalkan diakritik Latin (contoh: Qurʾān → Qur'an, Ṣalāh → Salah).
      const decomposed = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (decomposed && decomposed !== ch) {
        let added = false;
        for (const dch of decomposed) {
          if (latinRegularFk.hasGlyphForCodePoint(dch.codePointAt(0)!)) {
            out += dch;
            added = true;
          }
        }
        if (!added) dropped = true;
      } else {
        dropped = true;
      }
    }
    return dropped ? out.replace(/ {2,}/g, ' ').replace(/ ([.,;:!?])/g, '$1') : out;
  };

  // Skala saiz fon Arab sedikit lebih besar (1.06×) supaya seimbang secara visual dengan Plus Jakarta Sans.
  const arSize = (size: number) => size * 1.06;

  const layoutArabic = (text: string, weight: FontWeight, rtl: boolean): FontkitRun => {
    const fk = arFkOf(weight)!;
    return fk.layout(text, undefined, undefined, undefined, rtl ? 'rtl' : 'ltr');
  };

  const measureRun = (run: VisualRun, size: number, weight: FontWeight): number => {
    if (!run.text) return 0;
    if (run.script === 'arabic' && hasAr) {
      const fk = arFkOf(weight)!;
      const laid = layoutArabic(run.text, weight, run.rtl);
      const scale = arSize(size) / fk.unitsPerEm;
      let total = 0;
      for (const p of laid.positions) total += p.xAdvance * scale;
      return total;
    }
    return latinOf(weight).widthOfTextAtSize(run.text, size);
  };

  const resolveDir = (text: string, dir: TextDir | 'auto' = 'auto'): TextDir =>
    dir === 'auto' ? detectBaseDir(text) : dir;

  const measure = (
    raw: string,
    size: number,
    weight: FontWeight = 'regular',
    dir: TextDir | 'auto' = 'auto',
  ): number => {
    const clean = sanitize(raw).replace(/[\r\n]+/g, ' ');
    if (!clean) return 0;
    const runs = bidiVisualRuns(clean, resolveDir(clean, dir), hasAr);
    let total = 0;
    for (const r of runs) total += measureRun(r, size, weight);
    return total;
  };

  const wrapSingleParagraph = (
    para: string,
    size: number,
    weight: FontWeight,
    maxWidth: number,
    dir: TextDir,
  ): string[] => {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) return [''];
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measure(candidate, size, weight, dir) <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current) lines.push(current);
      if (measure(word, size, weight, dir) <= maxWidth) {
        current = word;
        continue;
      }
      // Perkataan panjang tanpa ruang dipotong mengikut gugusan huruf (tidak memisahkan harakat).
      current = '';
      for (const cluster of splitClusters(word)) {
        const next = current + cluster;
        if (current && measure(next, size, weight, dir) > maxWidth) {
          lines.push(current);
          current = cluster;
        } else {
          current = next;
        }
      }
    }
    if (current) lines.push(current);
    return lines.length ? lines : [''];
  };

  const wrap = (
    raw: string,
    size: number,
    weight: FontWeight,
    maxWidth: number,
    dir: TextDir | 'auto' = 'auto',
  ): string[] => {
    const clean = sanitize(raw);
    if (!clean.trim()) return [''];
    const paragraphs = clean.split(/\r?\n/);
    const out: string[] = [];
    for (const p of paragraphs) {
      const trimmed = p.trim();
      if (!trimmed) continue;
      const pDir = resolveDir(trimmed, dir);
      out.push(...wrapSingleParagraph(trimmed, size, weight, maxWidth, pDir));
    }
    return out.length ? out : [''];
  };

  const fit = (
    raw: string,
    size: number,
    weight: FontWeight,
    maxWidth: number,
    dir: TextDir | 'auto' = 'auto',
  ): string => {
    const clean = sanitize(raw)
      .replace(/[\r\n]+/g, ' ')
      .trim();
    if (!clean) return '';
    const d = resolveDir(clean, dir);
    if (measure(clean, size, weight, d) <= maxWidth) return clean;
    const clusters = splitClusters(clean);
    let lo = 0;
    let hi = clusters.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      const cand = `${clusters.slice(0, mid).join('').trimEnd()}…`;
      if (measure(cand, size, weight, d) <= maxWidth) lo = mid;
      else hi = mid - 1;
    }
    const prefix = clusters.slice(0, lo).join('').trimEnd();
    return prefix ? `${prefix}…` : '…';
  };

  const fitSize = (
    raw: string,
    maxSize: number,
    minSize: number,
    weight: FontWeight,
    maxWidth: number,
  ): number => {
    let s = maxSize;
    while (s > minSize && measure(raw, s, weight) > maxWidth) {
      s = Math.max(minSize, Number((s - 0.5).toFixed(1)));
    }
    return s;
  };

  const drawArabicRun = (
    page: PDFPage,
    run: VisualRun,
    x: number,
    y: number,
    size: number,
    weight: FontWeight,
    color: Color,
  ): number => {
    const pdfFont = arPdfOf(weight)!;
    const fk = arFkOf(weight)!;
    const drawSz = arSize(size);
    const scale = drawSz / fk.unitsPerEm;
    const laid = layoutArabic(run.text, weight, run.rtl);
    if (!laid.glyphs.length) return 0;
    const fontKey = getFontKey(page, pdfFont);
    const commands = [
      ops.pushGraphicsState(),
      ops.setFillingColor(color),
      ops.beginText(),
      ops.setFontAndSize(fontKey, drawSz),
    ];
    let cx = x;
    for (let i = 0; i < laid.glyphs.length; i++) {
      const g = laid.glyphs[i];
      const p = laid.positions[i];
      const gx = cx + p.xOffset * scale;
      const gy = y + p.yOffset * scale;
      commands.push(ops.setTextMatrix(1, 0, 0, 1, gx, gy));
      commands.push(
        ops.showText(ops.PDFHexString.of(g.id.toString(16).padStart(4, '0').toUpperCase())),
      );
      cx += p.xAdvance * scale;
    }
    commands.push(ops.endText(), ops.popGraphicsState());
    page.pushOperators(...commands);
    return cx - x;
  };

  const draw = (
    page: PDFPage,
    raw: string,
    x: number,
    y: number,
    size: number,
    weight: FontWeight,
    color: Color,
    opts: { align?: TextAlign; maxWidth?: number; dir?: TextDir | 'auto' } = {},
  ): number => {
    const clean = sanitize(raw).replace(/[\r\n]+/g, ' ');
    if (!clean) return 0;
    const dir = resolveDir(clean, opts.dir ?? 'auto');
    const runs = bidiVisualRuns(clean, dir, hasAr);
    let totalW = 0;
    for (const r of runs) totalW += measureRun(r, size, weight);

    let cx = x;
    const align = opts.align ?? 'left';
    if (align === 'right' && opts.maxWidth !== undefined) {
      cx = x + opts.maxWidth - totalW;
    } else if (align === 'center' && opts.maxWidth !== undefined) {
      cx = x + (opts.maxWidth - totalW) / 2;
    } else if (align === 'auto' && dir === 'rtl' && opts.maxWidth !== undefined) {
      cx = x + opts.maxWidth - totalW;
    }

    const lf = latinOf(weight);
    for (const run of runs) {
      if (!run.text) continue;
      if (run.script === 'arabic' && hasAr) {
        cx += drawArabicRun(page, run, cx, y, size, weight, color);
      } else {
        page.drawText(run.text, { x: cx, y, size, font: lf, color });
        cx += lf.widthOfTextAtSize(run.text, size);
      }
    }
    return totalW;
  };

  const drawRight = (
    page: PDFPage,
    raw: string,
    xr: number,
    y: number,
    size: number,
    weight: FontWeight,
    color: Color,
    dir: TextDir | 'auto' = 'auto',
  ): number => {
    const w = measure(raw, size, weight, dir);
    return draw(page, raw, xr - w, y, size, weight, color, { dir });
  };

  return {
    hasArabic: hasAr,
    sanitize,
    measure,
    wrap,
    fit,
    fitSize,
    draw,
    drawRight,
    fontOf: latinOf,
  };
}
