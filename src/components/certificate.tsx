'use client';
// Sijil Khatam al-Quran (admin): pilih murid atau taip manual, pratonton PDF serta-merta, muat turun.
// Tiada data disimpan ke pangkalan data; maklumat penandatangan disimpan dalam pelayar ini sahaja.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Dataset, klDay } from '@/lib/core';
import { downloadBlob } from '@/lib/transport';
import {
  certificateFileName,
  hijriDate,
  khatamCertificatePdf,
  loadCertificateAssets,
  type KhatamCertificate,
} from '@/lib/certificate';

const SIGNATORY_KEY = 'aqr.certificate.signatory.v1';
type Signatory = { name: string; title: string; org: string; signature?: string };
const DEFAULT_SIGNATORY: Signatory = {
  name: 'Muhammad Farhan bin Wan Abdul Razak',
  title: 'Pengurus',
  org: 'Akademi Quran Ar-Riyadh (003265097-K)',
};
const TITLES = ['Ustaz', 'Ustazah', 'Cikgu', ''] as const;

function readSignatory(): Signatory {
  try {
    const raw = localStorage.getItem(SIGNATORY_KEY);
    return raw
      ? { ...DEFAULT_SIGNATORY, ...(JSON.parse(raw) as Partial<Signatory>) }
      : DEFAULT_SIGNATORY;
  } catch {
    return DEFAULT_SIGNATORY;
  }
}

const dataUrlBytes = (url?: string) => {
  if (!url?.startsWith('data:')) return undefined;
  const bin = atob(url.slice(url.indexOf(',') + 1));
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
};

const readFileAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });

/** Gabungkan gelaran dengan nama tanpa menggandakannya (cth. "Ustaz Ustaz Ali"). */
export function withTitle(title: string, name: string) {
  const n = name.trim();
  if (!title || !n) return n;
  return new RegExp(`^(ustaz|ustazah|cikgu)\\b`, 'i').test(n) ? n : `${title} ${n}`;
}

export function KhatamCertificatePanel({ data, demo }: { data: Dataset; demo: boolean }) {
  const students = useMemo(
    () =>
      [...(data.students || [])].sort((a, b) =>
        String(a.full_name).localeCompare(String(b.full_name), 'ms'),
      ),
    [data.students],
  );
  const tutors = useMemo(
    () =>
      [...(data.staff_profiles || [])]
        .filter((t) => t.display_name)
        .sort((a, b) => String(a.display_name).localeCompare(String(b.display_name), 'ms')),
    [data.staff_profiles],
  );
  // Tutor murid: enrolmen (aktif dahulu) → tutor kelas (yang belum tamat dahulu).
  const tutorOf = (studentId: string) => {
    const enr = (data.enrollments || [])
      .filter((e) => e.student_id === studentId)
      .sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active'));
    for (const e of enr) {
      const ct = (data.class_tutors || [])
        .filter((t) => t.class_id === e.class_id)
        .sort((a, b) => Number(!a.ends_on) - Number(!b.ends_on))
        .pop();
      const name = ct && tutors.find((t) => t.id === ct.staff_id)?.display_name;
      if (name) return String(name);
    }
    return '';
  };

  const [studentId, setStudentId] = useState('');
  const [studentName, setStudentName] = useState('');
  const [icNumber, setIcNumber] = useState('');
  const [khatamDate, setKhatamDate] = useState(() => klDay(new Date()));
  const [showHijri, setShowHijri] = useState(true);
  const [hijri, setHijri] = useState(() => hijriDate(klDay(new Date())));
  const [teacherTitle, setTeacherTitle] = useState<string>('Ustaz');
  const [teacher, setTeacher] = useState('');
  const [certificateNo, setCertificateNo] = useState('');
  const [showPartner, setShowPartner] = useState(true);
  const [signatory, setSignatory] = useState<Signatory>(DEFAULT_SIGNATORY);
  const [previewUrl, setPreviewUrl] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  // Pelayar tanpa pemapar PDF terbina dalam (cth. Chrome Android) tidak memaparkan iframe PDF.
  const [inlinePdf, setInlinePdf] = useState(true);
  useEffect(() => {
    setInlinePdf(
      (navigator as Navigator & { pdfViewerEnabled?: boolean }).pdfViewerEnabled !== false,
    );
  }, []);
  const lastUrl = useRef('');

  useEffect(() => setSignatory(readSignatory()), []);
  const updateSignatory = (patch: Partial<Signatory>) => {
    const next = { ...signatory, ...patch };
    setSignatory(next);
    try {
      localStorage.setItem(SIGNATORY_KEY, JSON.stringify(next));
    } catch {
      setStatus(
        'Tandatangan terlalu besar untuk disimpan dalam pelayar; ia digunakan untuk sesi ini sahaja.',
      );
    }
  };

  const pickStudent = (id: string) => {
    setStudentId(id);
    const s = students.find((x) => x.id === id);
    if (!s) return;
    setStudentName(String(s.full_name || ''));
    const t = tutorOf(id);
    if (t) setTeacher(t);
  };
  const changeDate = (value: string) => {
    setKhatamDate(value);
    setHijri(hijriDate(value));
  };

  const cert: KhatamCertificate = {
    studentName: studentName.trim() || 'Nama Murid',
    icNumber: icNumber.trim() || undefined,
    khatamDate,
    hijriDate: showHijri ? hijri : '',
    teacherName: withTitle(teacherTitle, teacher) || 'Nama Guru',
    certificateNo: certificateNo.trim() || undefined,
    signatoryName: signatory.name,
    signatoryTitle: signatory.title,
    signatoryOrg: signatory.org,
    signatureImage: dataUrlBytes(signatory.signature),
    showPartnerLogo: showPartner,
  };
  const key = JSON.stringify({
    ...cert,
    signatureImage: signatory.signature?.length,
  });
  const ready = Boolean(
    studentName.trim() && teacher.trim() && /^\d{4}-\d{2}-\d{2}$/.test(khatamDate),
  );

  // Pratonton dijana semula selepas pengguna berhenti menaip (≈0.5 s).
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const bytes = await khatamCertificatePdf(cert, await loadCertificateAssets());
        if (cancelled) return;
        const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
        if (lastUrl.current) URL.revokeObjectURL(lastUrl.current);
        lastUrl.current = url;
        setPreviewUrl(url);
      } catch (err) {
        if (!cancelled) setStatus(`Pratonton gagal: ${(err as Error).message}`);
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key]);
  useEffect(
    () => () => {
      if (lastUrl.current) URL.revokeObjectURL(lastUrl.current);
    },
    [],
  );

  const download = async () => {
    setBusy(true);
    setStatus('');
    try {
      const bytes = await khatamCertificatePdf(cert, await loadCertificateAssets());
      downloadBlob(
        new Blob([bytes as BlobPart], { type: 'application/pdf' }),
        certificateFileName(cert),
      );
      setStatus(`Sijil ${cert.studentName} dimuat turun.`);
    } catch (err) {
      setStatus(`Sijil gagal dijana: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const onImage = async (file: File | undefined, apply: (url: string | undefined) => void) => {
    if (!file) return apply(undefined);
    if (!/^image\/(png|jpe?g)$/.test(file.type)) {
      setStatus('Tandatangan mesti fail PNG atau JPG (PNG latar lutsinar paling cantik).');
      return;
    }
    if (file.size > 1.5 * 1024 * 1024) {
      setStatus('Fail tandatangan terlalu besar (had 1.5 MB).');
      return;
    }
    apply(await readFileAsDataUrl(file));
  };

  return (
    <section className="card certificate-panel">
      <h2>Sijil khatam al-Quran</h2>
      <p className="footnote">
        Pilih murid (nama dan guru diisi automatik) atau taip sendiri. Pratonton dikemas kini
        serta-merta; sijil tidak disimpan dalam sistem.
        {demo && ' Mod demo: semua nama ialah rekaan.'}
      </p>
      <div className="certificate-layout">
        <div className="certificate-form">
          <label>
            Pilih murid (pilihan)
            <select value={studentId} onChange={(e) => pickStudent(e.target.value)}>
              <option value="">— Taip nama sendiri —</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {String(s.full_name)}
                  {s.status && s.status !== 'active' ? ' (arkib)' : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            Nama penuh murid *
            <input
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="Seperti dalam MyKid / MyKad"
              autoComplete="off"
            />
          </label>
          <label>
            No. K/P (pilihan)
            <input
              value={icNumber}
              onChange={(e) => setIcNumber(e.target.value)}
              placeholder="Kosongkan jika tidak mahu dipaparkan"
              inputMode="numeric"
              autoComplete="off"
            />
          </label>
          <div className="certificate-row">
            <label>
              Tarikh khatam *
              <input type="date" value={khatamDate} onChange={(e) => changeDate(e.target.value)} />
            </label>
            <label>
              Tarikh Hijrah
              <input
                value={hijri}
                onChange={(e) => setHijri(e.target.value)}
                disabled={!showHijri}
                placeholder="cth. 15 Jamadilakhir 1448H"
              />
            </label>
          </div>
          <label className="check-line">
            <input
              type="checkbox"
              checked={showHijri}
              onChange={(e) => setShowHijri(e.target.checked)}
            />
            Papar tarikh Hijrah (dikira automatik — semak dengan takwim JAKIM jika perlu)
          </label>
          <div className="certificate-row">
            <label className="narrow">
              Gelaran
              <select value={teacherTitle} onChange={(e) => setTeacherTitle(e.target.value)}>
                {TITLES.map((t) => (
                  <option key={t} value={t}>
                    {t || '(tiada)'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Guru pembimbing *
              <input
                value={teacher}
                onChange={(e) => setTeacher(e.target.value)}
                list="certificate-tutors"
                placeholder="Nama guru"
                autoComplete="off"
              />
              <datalist id="certificate-tutors">
                {tutors.map((t) => (
                  <option key={t.id} value={String(t.display_name)} />
                ))}
              </datalist>
            </label>
          </div>
          <label>
            No. sijil (pilihan)
            <input
              value={certificateNo}
              onChange={(e) => setCertificateNo(e.target.value)}
              placeholder={`cth. AQR/KHT/${khatamDate.slice(0, 4)}/001`}
            />
          </label>
          <label className="check-line">
            <input
              type="checkbox"
              checked={showPartner}
              onChange={(e) => setShowPartner(e.target.checked)}
            />
            Papar logo Islamic Tutor Online
          </label>

          <details className="certificate-signatory" open={!signatory.signature}>
            <summary>
              Penandatangan sijil · {signatory.name || '—'}
              {signatory.signature ? '' : ' (belum ada tandatangan)'}
            </summary>
            <p className="footnote">
              Hanya penandatangan ini menandatangani sijil. Tandatangan dimuat naik sekali dan
              disimpan dalam pelayar ini sahaja (tidak diterbitkan di laman awam).
            </p>
            <label>
              Nama
              <input
                value={signatory.name}
                onChange={(e) => updateSignatory({ name: e.target.value })}
              />
            </label>
            <label>
              Jawatan
              <input
                value={signatory.title}
                onChange={(e) => updateSignatory({ title: e.target.value })}
              />
            </label>
            <label>
              Organisasi (baris bawah)
              <input
                value={signatory.org}
                onChange={(e) => updateSignatory({ org: e.target.value })}
                placeholder="cth. Akademi Quran Ar-Riyadh (No. pendaftaran)"
              />
            </label>
            <label className="file-label">
              Tandatangan (PNG lutsinar disyorkan)
              <input
                type="file"
                accept="image/png,image/jpeg"
                onChange={(e) =>
                  void onImage(e.target.files?.[0], (url) => updateSignatory({ signature: url }))
                }
              />
            </label>
            {signatory.signature && (
              <button
                type="button"
                className="secondary"
                onClick={() => updateSignatory({ signature: undefined })}
              >
                Buang tandatangan
              </button>
            )}
          </details>

          <div className="button-row">
            <button
              type="button"
              className="primary"
              disabled={!ready || busy}
              onClick={() => void download()}
            >
              {busy ? 'Menjana…' : 'Muat turun PDF'}
            </button>
            {!ready && <span className="footnote">Isi nama murid, tarikh dan guru dahulu.</span>}
          </div>
          {status && (
            <p className="footnote" role="status">
              {status}
            </p>
          )}
        </div>
        <div className="certificate-preview">
          {previewUrl && !inlinePdf ? (
            <a className="button primary" href={previewUrl} target="_blank" rel="noreferrer">
              Buka pratonton sijil
            </a>
          ) : previewUrl ? (
            <iframe
              title="Pratonton sijil khatam"
              src={`${previewUrl}#toolbar=0&navpanes=0&view=Fit`}
            />
          ) : (
            <p className="footnote">Menyediakan pratonton…</p>
          )}
        </div>
      </div>
    </section>
  );
}
