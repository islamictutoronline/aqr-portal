import { describe, it, expect } from 'vitest';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { demoData } from '../../src/lib/demo';
import {
  demoSnapshot,
  financialPdf,
  reportPdf,
  whatsappDraft,
  type StudentSnapshot,
} from '../../src/lib/student-reports';
import { payslipPdf, type Payslip } from '../../src/lib/payslip';
import { bidiVisualRuns, detectBaseDir, hasArabicText } from '../../src/lib/pdf-text';

const loadTestFonts = async () => ({
  fontBytes: new Uint8Array(await readFile('public/fonts/report-latin.woff')),
  boldBytes: new Uint8Array(await readFile('public/fonts/report-latin-bold.woff')),
  arabicBytes: new Uint8Array(await readFile('public/fonts/report-arabic.ttf')),
  arabicBoldBytes: new Uint8Array(await readFile('public/fonts/report-arabic-bold.ttf')),
});

describe('PDF BiDi & Arabic text helpers', () => {
  it('detects Arabic script and paragraph base direction', () => {
    expect(hasArabicText('Bacaan lancar')).toBe(false);
    expect(hasArabicText('سورة البقرة')).toBe(true);
    expect(hasArabicText('ڤنديديقن إسلام')).toBe(true);
    expect(detectBaseDir('Latihan سورة البقرة ayat 1-5')).toBe('ltr');
    expect(detectBaseDir('مراجعة سورة البقرة (1-5)')).toBe('rtl');
  });

  it('orders mixed LTR/RTL runs, mirrors RTL brackets, and keeps Arabic-Indic digits LTR', () => {
    const mixed = bidiVisualRuns('Latihan سورة البقرة ayat 1-5', 'ltr', true);
    expect(mixed.map((r) => [r.script, r.rtl, r.text])).toEqual([
      ['latin', false, 'Latihan '],
      ['arabic', true, 'سورة البقرة'],
      ['latin', false, ' ayat 1-5'],
    ]);

    const rtlDigits = bidiVisualRuns('آية ١٢٣', 'rtl', true);
    expect(rtlDigits[0]).toEqual({ script: 'arabic', rtl: false, text: '١٢٣' });
    expect(rtlDigits[rtlDigits.length - 1]).toEqual({
      script: 'arabic',
      rtl: true,
      text: 'آية ',
    });

    const rtlParens = bidiVisualRuns('سورة البقرة (10-25) مراجعة', 'rtl', true);
    const joined = rtlParens.map((r) => r.text).join('');
    // Dalam arah RTL, nombor berbilang digit kekal LTR (10 dan 25) dengan kurungan dicerminkan.
    expect(joined).toContain('(25-10)');
  });
});

describe('Individual learning reports', () => {
  it('uses only one child and one MYT month, with no draft feedback', () => {
    const d = demoData();
    const student = d.students[0];
    const s = demoSnapshot(d, student, '2026-10');
    expect(s.student_name).toBe(student.full_name);
    expect(
      s.feedback.every((f) =>
        d.generated_parent_comments.some(
          (c) => c.student_id === student.id && c.status === 'published' && c.text === f.text,
        ),
      ),
    ).toBe(true);
    expect(demoSnapshot(d, student, '2020-01').attendance).toHaveLength(0);
  });

  it('generates a real multi-page PDF with a local embedded font', async () => {
    const pdf = await reportPdf(
      {
        student_name: 'Murid Ujian',
        period: '2026-10',
        attendance: [],
        progress: [],
        feedback: Array.from({ length: 120 }, () => ({
          date: '2026-10-10T02:00:00Z',
          text: 'Bacaan murid semakin lancar. Teruskan latihan di rumah.',
        })),
      },
      true,
      true,
      new Uint8Array(await readFile('public/fonts/report-latin.woff')),
    );
    expect(Buffer.from(pdf).subarray(0, 5).toString()).toBe('%PDF-');
    const parsed = await PDFDocument.load(pdf);
    expect(parsed.getPageCount()).toBeGreaterThan(1);
  });

  it('renders long student names, Arabic/Jawi/BiDi text, multi-line attendance, and long remarks across pages', async () => {
    const { fontBytes, boldBytes, arabicBytes, arabicBoldBytes } = await loadTestFonts();
    const snap: StudentSnapshot = {
      student_name: 'Sharifah Nur Qaisara Azzahra binti Syed Muhammad Farhan Al-Attas',
      period: '2026-10',
      tutor_remark:
        'Alhamdulillah, prestasi sangat baik dalam سورة البقرة (ayat 1-25) dan hukum إِدْغَام بِغُنَّة 👍.\n' +
        'ما شاء الله، الطالبة ممتازة في القراءة والحفظ (الدرس ١-٥).\n' +
        Array.from(
          { length: 12 },
          () => 'Teruskan latihan bacaan harian di rumah bersama ibu bapa.',
        ).join(' '),
      attendance: Array.from({ length: 24 }, (_, i) => ({
        date: `2026-10-${String((i % 28) + 1).padStart(2, '0')}T12:30:00Z`,
        class_name:
          i % 3 === 0
            ? 'Individu · Kelancaran Al-Quran'
            : i % 3 === 1
              ? 'Individu · Bahasa Arab Madinah'
              : 'Individu · Tajwid & Teori Praktikal',
        status: ['present', 'late', 'excused', 'absent', 'makeup'][i % 5],
        reading:
          i % 2 === 0
            ? {
                kind: 'quran',
                surah: 26,
                ayah_from: 10,
                ayah_to: 25,
                page: 367,
                page_to: 368,
                last_ayah: 25,
              }
            : null,
        topic:
          i % 2 === 1
            ? 'الدرس ٣: إِعْرَابُ الفِعْلِ المُضَارِعِ (1-5) · ڤنديديقن إسلام · Qurʾān'
            : null,
      })),
      feedback: [
        {
          date: '2026-10-14T12:30:00Z',
          text: 'Bacaan سورة الملك sangat lancar. Perbaiki إِدْغَام بِغُنَّة.',
        },
        {
          date: '2026-10-20T12:30:00Z',
          text: 'أحسنتِ بارك الله فيكِ، القراءة واضحة ومرتلة (الدرس 4-6).',
        },
      ],
      progress: [
        {
          date: '2026-10-14T12:30:00Z',
          mastery: 1,
          notes: 'Ulang huruf ح dan خ (مَخَارِجُ الحُرُوفِ) bersama ibu bapa setiap malam.',
        },
      ],
    };

    const pdf = await reportPdf(
      snap,
      true,
      false,
      fontBytes,
      boldBytes,
      {},
      arabicBytes,
      arabicBoldBytes,
    );
    expect(Buffer.from(pdf).subarray(0, 5).toString()).toBe('%PDF-');
    const parsed = await PDFDocument.load(pdf);
    expect(parsed.getPageCount()).toBeGreaterThan(1);
    expect(parsed.getTitle()).toContain(snap.student_name);

    const tutorPdf = await reportPdf(
      {
        student_name: 'أحمد بن عبد الله الرحمان',
        period: '2026-11',
        attendance: snap.attendance.slice(0, 2),
        feedback: [],
        progress: [],
        tutor_remark: null,
      },
      'tutor',
      false,
      fontBytes,
      boldBytes,
      {},
      arabicBytes,
      arabicBoldBytes,
    );
    expect((await PDFDocument.load(tutorPdf)).getPageCount()).toBe(1);
  });

  it('paginates invoices with many wrapped items and renders receipts with Arabic/BiDi text', async () => {
    const { fontBytes, boldBytes, arabicBytes, arabicBoldBytes } = await loadTestFonts();
    const invoice = await financialPdf(
      {
        id: 'inv-1',
        number: 'INV-2026-10-0042',
        period: '2026-10',
        status: 'partially_paid',
        total_sen: 1250000,
      },
      'invoice',
      false,
      {
        guardian: "Puan Hajah Siti Nurhaliza binti Dato' Seri Haji Abdul Rahman Al-Khatib",
        items: Array.from({ length: 22 }, (_, i) => ({
          description:
            i % 2 === 0
              ? `Sharifah Nur Qaisara Azzahra — Kelancaran Al-Quran (30 minit) · سورة البقرة #${i + 1}`
              : `أحمد بن عبد الله — Bahasa Arab Madinah (30 minit) · Tolakan kredit #${i + 1}`,
          quantity: 4,
          unit_price_sen: 1500,
          total_sen: 6000,
        })),
        paid_sen: 15500,
        org: { phone: '+60 12-345 6789', address: 'Kota Bharu, Kelantan' },
        brand: {},
        fontBytes,
        boldBytes,
        arabicBytes,
        arabicBoldBytes,
      },
    );
    const invDoc = await PDFDocument.load(invoice);
    expect(invDoc.getPageCount()).toBeGreaterThan(1);

    const receipt = await financialPdf(
      {
        id: 'rcp-1',
        number: 'RCP-2026-10-0088',
        status: 'verified',
        details: { amount_sen: 32000 },
      },
      'receipt',
      false,
      {
        guardian: 'الأستاذ محمد عبد الله بن حسن العطاس (Encik Muhammad Abdullah)',
        payment: {
          paid_on: '2026-10-28',
          method: 'bank_transfer',
          reference:
            'FPX-20261028-MYR-AQR-998877665544332211 · Bayaran yuran penuh bulan Oktober (مراجعة)',
        },
        brand: {},
        fontBytes,
        boldBytes,
        arabicBytes,
        arabicBoldBytes,
      },
    );
    const rcpDoc = await PDFDocument.load(receipt);
    expect(rcpDoc.getPageCount()).toBe(1);
  });

  it('paginates payslips with many lines, long names/bank details, and Arabic text', async () => {
    const { fontBytes, boldBytes, arabicBytes, arabicBoldBytes } = await loadTestFonts();
    const slip: Payslip = {
      tutorId: 't1',
      tutorName: 'Ustaz Muhammad Firdaus Al-Hafiz bin Haji Abdullah Sani Al-Kelantani',
      month: '2026-10',
      jobTitle: 'Guru Al-Quran & Bahasa Arab Kanan (Part Time)',
      department: 'Al-Quran & اللغة العربية',
      bankName: 'Bank Muamalat Malaysia Berhad (Cawangan Kota Bharu)',
      accountHolder: 'MUHAMMAD FIRDAUS AL-HAFIZ BIN HAJI ABDULLAH SANI',
      accountNumber: '0301-0045-6789-0123',
      lines: Array.from({ length: 16 }, (_, i) => ({
        label: `Bahasa Arab Madinah (30 minit) · kadar khas (المستوى ${i + 1})`,
        rate_sen: 1800,
        sessions: 10,
        total_sen: 18000,
      })),
      sessions: 160,
      total_sen: 1248000,
    };
    const pdf = await payslipPdf(
      slip,
      '2026-11-01',
      { phone: '+60 12-345 6789', address: 'Kota Bharu, Kelantan' },
      fontBytes,
      boldBytes,
      {},
      arabicBytes,
      arabicBoldBytes,
    );
    const parsed = await PDFDocument.load(pdf);
    expect(parsed.getPageCount()).toBeGreaterThan(1);
  });

  it('prepares a message without public report tokens or sending it', () => {
    const text = whatsappDraft('Murid Contoh', '2026-10', 'https://example.test/aqr/');
    expect(text).toContain('https://example.test/aqr/');
    expect(text).toContain('e-mel berdaftar');
    expect(text).not.toContain('token=');
  });
});
