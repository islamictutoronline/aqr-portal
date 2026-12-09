import { describe, it, expect } from 'vitest';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import {
  CERTIFICATE_FONT_FILES,
  certificateFileName,
  hijriDate,
  khatamCertificatePdf,
  malayDate,
  type CertificateAssets,
} from '../../src/lib/certificate';
import { withTitle } from '../../src/components/certificate';

const assets: CertificateAssets = {
  fonts: Object.fromEntries(
    await Promise.all(
      CERTIFICATE_FONT_FILES.map(async (f) => [
        f,
        new Uint8Array(await readFile(`public/fonts/${f}`)),
      ]),
    ),
  ) as CertificateAssets['fonts'],
  aqrMark: new Uint8Array(await readFile('public/brand/aqr-mark.png')),
  aqrEmblem: new Uint8Array(await readFile('public/brand/aqr-emblem.png')),
  ito: new Uint8Array(await readFile('public/brand/ito-logo.png')),
};

const base = {
  studentName: 'Murid Contoh binti Rekaan',
  khatamDate: '2026-11-25',
  hijriDate: hijriDate('2026-11-25'),
  teacherName: 'Ustaz Guru Rekaan',
  signatoryName: 'Pengurus Rekaan',
  signatoryTitle: 'Pengurus',
  signatoryOrg: 'Akademi Quran Ar-Riyadh',
};

describe('sijil khatam', () => {
  it('format tarikh Melayu dan Hijrah', () => {
    expect(malayDate('2026-11-25')).toBe('25 November 2026');
    expect(malayDate('2026-03-01')).toBe('1 Mac 2026');
    expect(hijriDate('2026-11-25')).toBe('15 Jamadilakhir 1448H');
    expect(hijriDate('bukan-tarikh')).toBe('');
  });

  it('gelaran guru tidak digandakan', () => {
    expect(withTitle('Ustaz', 'Ahmad')).toBe('Ustaz Ahmad');
    expect(withTitle('Ustaz', 'ustaz Ahmad')).toBe('ustaz Ahmad');
    expect(withTitle('', 'Ahmad')).toBe('Ahmad');
  });

  it('nama fail selamat', () => {
    expect(certificateFileName({ studentName: ' Ali bin Abu / Ahmad ' })).toBe(
      'Sijil-Khatam-Ali-bin-Abu-Ahmad.pdf',
    );
    expect(certificateFileName({ studentName: '' })).toBe('Sijil-Khatam-Murid.pdf');
  });

  it('menjana satu halaman A4 melintang, termasuk nama sangat panjang dan nama Jawi', async () => {
    for (const studentName of [
      base.studentName,
      'MUHAMMAD NUR AMIRUL HAKIMI BIN MOHAMAD ZULKARNAIN AL-HAFIZ ABDULLAH SHAHRUL NIZAM',
      'محمد بن عبد الله',
    ]) {
      const bytes = await khatamCertificatePdf(
        { ...base, studentName, icNumber: '000000-00-0000', certificateNo: 'AQR/KHT/2026/001' },
        assets,
      );
      const doc = await PDFDocument.load(bytes);
      expect(doc.getPageCount()).toBe(1);
      const { width, height } = doc.getPage(0).getSize();
      expect(Math.round(width)).toBe(842);
      expect(Math.round(height)).toBe(595);
    }
  });

  it('tandatangan rosak diabaikan, bukan menggagalkan sijil', async () => {
    const bytes = await khatamCertificatePdf(
      { ...base, signatureImage: new Uint8Array([1, 2, 3, 4, 5]), showPartnerLogo: false },
      assets,
    );
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });
});
