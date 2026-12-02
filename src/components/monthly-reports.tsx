'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Dataset, Role, Row, dateLabel, fileName, monthLabel } from '@/lib/core';
import { apiFetch, downloadBlob } from '@/lib/transport';
import {
  StudentSnapshot,
  classReportsZip,
  demoSnapshot,
  reportPdf,
  reportsZip,
  reportFileName,
  whatsappDraft,
} from '@/lib/student-reports';
type Props = {
  data: Dataset;
  role: Role;
  month: string;
  demo: boolean;
  studentId?: string;
  onData: (data: Dataset) => void;
  focusTutor?: { id: string; seq: number } | null;
};
async function runWithLimit<T>(items: T[], limit: number, worker: (item: T) => Promise<void>) {
  let next = 0;
  let failed: unknown = null;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length && !failed) {
        const item = items[next++];
        try {
          await worker(item);
        } catch (err) {
          if (!failed) failed = err;
        }
      }
    }),
  );
  if (failed) throw failed;
}
export function MonthlyReports({ data, role, month, demo, studentId, onData, focusTutor }: Props) {
  const admin = ['owner', 'admin'].includes(role);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [preview, setPreview] = useState<Row | null>(null),
    [draft, setDraft] = useState('');
  const groupRefs = useRef<Map<string, HTMLDetailsElement>>(new Map());
  useEffect(() => {
    if (!focusTutor?.id) return;
    const frame = requestAnimationFrame(() => {
      const el = groupRefs.current.get(focusTutor.id);
      if (el) {
        el.open = true;
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [focusTutor?.id, focusTutor?.seq]);
  useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreview(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview]);
  const reports = useMemo(
    () =>
      (data.monthly_student_reports || []).filter(
        (r) =>
          r.period === month &&
          (!studentId || r.student_id === studentId) &&
          (admin || r.status === 'approved'),
      ),
    [data.monthly_student_reports, month, studentId, admin],
  );
  const idx = useMemo(() => {
    const studentNameById = new Map<unknown, string>(
      (data.students || []).map((s) => [s.id, String(s.full_name || 'Murid')]),
    );
    const activeTutorByClass = new Map<unknown, string>();
    for (const t of data.class_tutors || []) {
      if (!t.ends_on && !activeTutorByClass.has(t.class_id)) {
        activeTutorByClass.set(t.class_id, String(t.staff_id));
      }
    }
    const tutorByStudent = new Map<unknown, string>();
    for (const e of data.enrollments || []) {
      if (e.status !== 'active' || tutorByStudent.has(e.student_id)) continue;
      const tid = activeTutorByClass.get(e.class_id);
      if (tid) tutorByStudent.set(e.student_id, tid);
    }
    const staffNameById = new Map<string, string>(
      (data.staff_profiles || []).map((s) => [String(s.id), String(s.display_name || 'Tutor')]),
    );
    const activeGuardianById = new Map<unknown, Row>();
    for (const g of data.guardians || []) {
      if (g.active !== false) activeGuardianById.set(g.id, g);
    }
    const guardiansByStudent = new Map<unknown, Row[]>();
    const studentsByGuardian = new Map<unknown, unknown[]>();
    for (const l of data.student_guardians || []) {
      const g = activeGuardianById.get(l.guardian_id);
      if (!g) continue;
      const list = guardiansByStudent.get(l.student_id);
      if (list) list.push(g);
      else guardiansByStudent.set(l.student_id, [g]);
      const sList = studentsByGuardian.get(l.guardian_id);
      if (sList) sList.push(l.student_id);
      else studentsByGuardian.set(l.guardian_id, [l.student_id]);
    }
    const deliveryByKey = new Map<string, string>();
    for (const d of data.report_deliveries || []) {
      deliveryByKey.set(`${String(d.report_id)}\0${String(d.guardian_id)}`, String(d.status || ''));
    }
    const approvedByStudent = new Map<unknown, Row>();
    for (const r of data.monthly_student_reports || []) {
      if (r.period === month && r.status === 'approved' && !approvedByStudent.has(r.student_id)) {
        approvedByStudent.set(r.student_id, r);
      }
    }
    // Penjaga yang sudah menerima laporan sekurang-kurangnya seorang anak bagi bulan ini
    // (selari untuk adik-beradik di bawah tutor berbeza).
    const guardianSent = new Set<string>();
    for (const r of approvedByStudent.values()) {
      for (const g of guardiansByStudent.get(r.student_id) || []) {
        const st = deliveryByKey.get(`${String(r.id)}\0${String(g.id)}`);
        if (st === 'sent' || st === 'acknowledged') guardianSent.add(String(g.id));
      }
    }
    return {
      studentNameById,
      tutorByStudent,
      staffNameById,
      guardiansByStudent,
      studentsByGuardian,
      deliveryByKey,
      approvedByStudent,
      guardianSent,
    };
  }, [
    data.students,
    data.class_tutors,
    data.enrollments,
    data.staff_profiles,
    data.guardians,
    data.student_guardians,
    data.report_deliveries,
    data.monthly_student_reports,
    month,
  ]);
  async function save(operation: string, payload: Record<string, unknown>) {
    const response = await apiFetch('/api/mutate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation, payload }),
    });
    const j = (await response.json().catch(() => null)) as { error?: string } | null;
    if (!response.ok) throw new Error(j?.error || 'Permintaan gagal disimpan.');
    return j;
  }
  async function refresh() {
    const r = await apiFetch('/api/data', { cache: 'no-store' });
    if (!r.ok) throw new Error('Muat semula gagal');
    onData(await r.json());
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Operasi gagal');
    } finally {
      setBusy(false);
    }
  }
  async function prepare() {
    const approvedIds = new Set(
      reports.filter((r) => r.status === 'approved').map((r) => r.student_id),
    );
    const targets = data.students.filter((s) => s.status !== 'archived' && !approvedIds.has(s.id));
    if (demo) {
      const next = [...(data.monthly_student_reports || [])];
      targets.forEach((s) => {
        const old = next.findIndex((r) => r.student_id === s.id && r.period === month);
        const row = {
          id: `demo-report-${s.id}-${month}`,
          student_id: s.id,
          period: month,
          status: 'draft',
          snapshot: demoSnapshot(data, s, month),
        };
        if (old >= 0) next[old] = row;
        else next.push(row);
      });
      onData({ ...data, monthly_student_reports: next });
    } else {
      try {
        await runWithLimit(targets, 5, async (s) => {
          await save('prepare_report', { student: s.id, report_month: month });
        });
      } finally {
        await refresh();
      }
    }
    setMessage(
      `${targets.length} draf disediakan. Semak kandungan setiap laporan sebelum meluluskan.`,
    );
  }
  // Lulus pukal: satu kemas kini data (demo) atau satu muat semula selepas semua disimpan.
  async function approveMany(list: Row[]) {
    const ids = new Set(list.map((r) => r.id));
    if (demo)
      onData({
        ...data,
        monthly_student_reports: (data.monthly_student_reports || []).map((x) =>
          ids.has(x.id) ? { ...x, status: 'approved', approved_at: new Date().toISOString() } : x,
        ),
      });
    else {
      try {
        await runWithLimit(list, 5, async (r) => {
          await save('approve_report', { report: r.id });
        });
      } finally {
        await refresh();
      }
    }
  }
  async function approve(r: Row, single = true) {
    if (demo)
      onData({
        ...data,
        monthly_student_reports: (data.monthly_student_reports || []).map((x) =>
          x.id === r.id ? { ...x, status: 'approved', approved_at: new Date().toISOString() } : x,
        ),
      });
    else {
      await save('approve_report', { report: r.id });
      await refresh();
    }
    if (!single) return;
    setPreview(null);
    setMessage('Laporan diluluskan dan tersedia dalam portal penjaga.');
  }
  async function delivery(r: Row, g: Row, status: string) {
    // Jika ditanda dihantar / diterima penjaga, selarikan sekali semua laporan adik-beradik yang
    // sudah diluluskan di bawah penjaga yang sama bagi bulan ini (walaupun berlainan tutor).
    const siblingReports =
      status === 'sent' || status === 'acknowledged'
        ? [
            ...new Map(
              [
                r,
                ...(idx.studentsByGuardian.get(g.id) || [])
                  .map((sid) => idx.approvedByStudent.get(sid))
                  .filter((x): x is Row => Boolean(x)),
              ].map((x) => [x.id, x]),
            ).values(),
          ]
        : [r];
    if (demo) {
      const ids = new Set<unknown>(siblingReports.map((x) => x.id));
      const rows = (data.report_deliveries || []).filter(
        (x) => !(ids.has(x.report_id) && x.guardian_id === g.id),
      );
      onData({
        ...data,
        report_deliveries: [
          ...rows,
          ...siblingReports.map((rep) => ({
            id: crypto.randomUUID(),
            report_id: rep.id,
            guardian_id: g.id,
            status,
            updated_at: new Date().toISOString(),
          })),
        ],
      });
    } else {
      await Promise.all(
        siblingReports.map((rep) =>
          save('report_delivery', { report: rep.id, guardian: g.id, delivery_status: status }),
        ),
      );
      await refresh();
    }
    setMessage(
      siblingReports.length > 1
        ? `Status penghantaran disimpan untuk ${siblingReports.length} adik-beradik di bawah penjaga ini.`
        : 'Status penghantaran manual disimpan.',
    );
  }
  const studentNameOf = (r: Row) => {
    const snap = r.snapshot as StudentSnapshot | null | undefined;
    if (snap?.student_name) return snap.student_name;
    return idx.studentNameById.get(r.student_id) || 'Murid';
  };
  const fetchSnapshot = async (r: Row): Promise<StudentSnapshot> => {
    if (r.snapshot) return r.snapshot as StudentSnapshot;
    const res = await apiFetch(`/api/report-snapshot?id=${encodeURIComponent(String(r.id))}`);
    const body = (await res.json().catch(() => null)) as {
      snapshot?: StudentSnapshot | null;
      error?: string;
    } | null;
    if (!res.ok || !body?.snapshot)
      throw new Error(body?.error || 'Kandungan laporan tidak dapat dimuatkan.');
    return body.snapshot;
  };
  const ensureSnapshot = async (r: Row): Promise<StudentSnapshot> => {
    if (r.snapshot) return r.snapshot as StudentSnapshot;
    const snap = await fetchSnapshot(r);
    onData({
      ...data,
      monthly_student_reports: (data.monthly_student_reports || []).map((x) =>
        x.id === r.id ? { ...x, snapshot: snap } : x,
      ),
    });
    return snap;
  };
  const hydrateReports = async (list: Row[]) => {
    const missing = list.filter((r) => r.status === 'approved' && !r.snapshot);
    if (!missing.length) return list;
    const loaded = new Map<unknown, StudentSnapshot>();
    await runWithLimit(missing, 4, async (r) => {
      loaded.set(r.id, await fetchSnapshot(r));
    });
    onData({
      ...data,
      monthly_student_reports: (data.monthly_student_reports || []).map((x) =>
        loaded.has(x.id) ? { ...x, snapshot: loaded.get(x.id) } : x,
      ),
    });
    return list.map((r) => (loaded.has(r.id) ? { ...r, snapshot: loaded.get(r.id) } : r));
  };
  const isReportSent = (r: Row) =>
    r.status === 'approved' &&
    (idx.guardiansByStudent.get(r.student_id) || []).some((g) => {
      const st = idx.deliveryByKey.get(`${String(r.id)}\0${String(g.id)}`);
      return st === 'sent' || st === 'acknowledged' || idx.guardianSent.has(String(g.id));
    });
  // Satu baris laporan murid (digunakan dalam kumpulan tutor untuk admin, atau grid untuk penjaga).
  const reportRow = (r: Row) => {
    const snapshot = r.snapshot as StudentSnapshot | null | undefined;
    const displayName = studentNameOf(r);
    const sent = isReportSent(r);
    return (
      <article className="report-item" key={r.id}>
        <p className="eyebrow">
          {r.status === 'approved' ? (sent ? 'DILULUSKAN · SUDAH DIHANTAR' : 'DILULUSKAN') : 'DRAF'}
        </p>
        <h3>{displayName}</h3>
        <p>
          {snapshot ? (
            <>
              {snapshot.attendance.length} rekod kehadiran · {snapshot.feedback.length} ulasan
              {snapshot.tutor_remark ? ' · rumusan tutor ✓' : ''}
            </>
          ) : (
            'Laporan arkib · klik untuk muat kandungan'
          )}
        </p>
        <div className="button-row">
          <button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const snap = await ensureSnapshot(r);
                setPreview({ ...r, snapshot: snap });
              })
            }
          >
            Lihat laporan
          </button>
          <button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const snap = await ensureSnapshot(r);
                downloadBlob(
                  new Blob([await reportPdf(snap, r.status === 'approved', demo)], {
                    type: 'application/pdf',
                  }),
                  reportFileName(snap.student_name, String(r.period)),
                );
              })
            }
          >
            {r.status === 'approved' ? 'Muat turun PDF' : 'PDF draf'}
          </button>
        </div>
        {admin &&
          r.status === 'approved' &&
          (idx.guardiansByStudent.get(r.student_id) || []).map((g) => {
            const directStatus = idx.deliveryByKey.get(`${String(r.id)}\0${String(g.id)}`) || '';
            const status = directStatus || (idx.guardianSent.has(String(g.id)) ? 'sent' : '');
            return (
              <div className="delivery-row" key={g.id}>
                <p>{String(g.full_name)}</p>
                <button
                  disabled={busy}
                  onClick={() => {
                    setDraft(
                      whatsappDraft(
                        displayName,
                        String(r.period),
                        location.origin + location.pathname.split('/demo')[0],
                      ),
                    );
                  }}
                >
                  Sediakan mesej WhatsApp
                </button>
                <label>
                  Status manual
                  <select
                    aria-label={`Status penghantaran ${displayName} kepada ${g.full_name}`}
                    disabled={busy}
                    value={String(status)}
                    onChange={(e) => void run(() => delivery(r, g, e.target.value))}
                  >
                    <option value="" disabled>
                      Belum direkod
                    </option>
                    <option value="prepared">Disediakan</option>
                    <option value="sent">Dihantar</option>
                    <option value="acknowledged">Diterima penjaga</option>
                    <option value="failed">Gagal dihantar</option>
                  </select>
                </label>
                {status && <small>Catatan admin; bukan pengesahan automatik WhatsApp.</small>}
              </div>
            );
          })}
      </article>
    );
  };
  // Kumpulkan laporan mengikut tutor semasa murid (O(N) melalui indeks).
  const tutorOf = (studentId: unknown) => idx.tutorByStudent.get(studentId) || '';
  const groups = useMemo(() => {
    const byTutor = new Map<string, Row[]>();
    for (const r of reports) {
      const tid = idx.tutorByStudent.get(r.student_id) || '';
      const list = byTutor.get(tid);
      if (list) list.push(r);
      else byTutor.set(tid, [r]);
    }
    const nameOf = (r: Row) =>
      (r.snapshot as StudentSnapshot | null | undefined)?.student_name ||
      idx.studentNameById.get(r.student_id) ||
      'Murid';
    return [...byTutor.entries()]
      .map(([id, list]) => ({
        id: id || 'none',
        name: id ? idx.staffNameById.get(id) || 'Tutor' : 'Tanpa tutor',
        reports: [...list].sort((x, y) => nameOf(x).localeCompare(nameOf(y))),
      }))
      .sort((x, y) => x.name.localeCompare(y.name));
  }, [reports, idx]);
  return (
    <section className="card monthly-reports">
      <div className="card-heading">
        <div>
          <h2>{admin ? 'Semakan & kelulusan laporan' : 'Laporan pembelajaran anak'}</h2>
          <p>
            {monthLabel(month)} ·{' '}
            {admin
              ? 'Semak draf, luluskan dan muat turun PDF.'
              : 'PDF tersedia selepas semakan admin. Portal ini baca sahaja.'}
          </p>
        </div>
      </div>
      {admin && (
        <div className="button-row">
          <button disabled={busy} onClick={() => void run(prepare)}>
            Sediakan draf bulanan
          </button>
          <button
            className="primary"
            disabled={busy || !reports.some((r) => r.status === 'approved')}
            onClick={() =>
              void run(async () => {
                downloadBlob(
                  await reportsZip(await hydrateReports(reports), demo),
                  fileName(['Laporan Bulanan', monthLabel(month)], 'zip'),
                );
                setMessage('ZIP mengandungi laporan diluluskan sahaja.');
              })
            }
          >
            Muat turun ZIP bulanan
          </button>
        </div>
      )}
      {busy && <p role="status">Sedang menyediakan laporan…</p>}
      {message && <p role="status">{message}</p>}
      {!reports.length && (
        <p className="muted">
          {admin ? 'Belum ada draf untuk bulan ini.' : 'Belum ada laporan bulanan diluluskan.'}
        </p>
      )}
      {admin ? (
        // Admin: senarai tutor; tekan nama tutor untuk membuka senarai muridnya.
        <div className="tutor-groups">
          {groups.map((g) => {
            const drafts = g.reports.filter((r) => r.status === 'draft');
            const approved = g.reports.length - drafts.length;
            const sentCount = g.reports.filter(isReportSent).length;
            const focused = focusTutor?.id === g.id;
            return (
              <details
                ref={(el) => {
                  if (el) groupRefs.current.set(g.id, el);
                  else groupRefs.current.delete(g.id);
                }}
                data-tutor-id={g.id}
                className={`tutor-group${focused ? ' is-focused' : ''}`}
                key={`${g.id}-${focused ? `focus-${focusTutor?.seq}` : 'idle'}`}
                open={focused}
              >
                <summary>
                  <span className="tutor-group-name">{g.name}</span>
                  <span className="tutor-group-meta">
                    {g.reports.length} murid · {approved} diluluskan
                    {sentCount ? ` · ${sentCount} dihantar` : ''}
                    {drafts.length ? ` · ${drafts.length} draf` : ''}
                  </span>
                </summary>
                <div className="tutor-group-body">
                  <div className="button-row">
                    <button
                      className="primary"
                      disabled={busy || !drafts.length}
                      onClick={() =>
                        void run(async () => {
                          await approveMany(drafts);
                          setMessage(
                            `${drafts.length} laporan ${g.name} diluluskan dan tersedia dalam portal penjaga.`,
                          );
                        })
                      }
                    >
                      Luluskan semua draf ({drafts.length})
                    </button>
                    <button
                      disabled={busy || !approved}
                      onClick={() =>
                        void run(async () => {
                          downloadBlob(
                            await reportsZip(await hydrateReports(g.reports), demo),
                            fileName(['Laporan Bulanan', g.name, monthLabel(month)], 'zip'),
                          );
                          setMessage('ZIP mengandungi laporan diluluskan sahaja.');
                        })
                      }
                    >
                      ZIP tutor ini
                    </button>
                    <button
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          // Laporan kelas gaya tutor (kehadiran, bacaan, ulasan) tanpa invois.
                          const snapshots = (data.students || [])
                            .filter(
                              (s) =>
                                s.status !== 'archived' &&
                                tutorOf(s.id) === (g.id === 'none' ? '' : g.id),
                            )
                            .sort((x, y) => String(x.full_name).localeCompare(String(y.full_name)))
                            .map((s) => demoSnapshot(data, s, month))
                            .filter((s) => s.attendance.length);
                          if (!snapshots.length)
                            throw new Error('Tiada kelas direkod bagi tutor ini bulan ini.');
                          downloadBlob(
                            await classReportsZip(snapshots, demo),
                            fileName(['Laporan Kelas', g.name, monthLabel(month)], 'zip'),
                          );
                          setMessage(`${snapshots.length} laporan kelas ${g.name} dimuat turun.`);
                        })
                      }
                    >
                      Laporan kelas tutor (ZIP)
                    </button>
                  </div>
                  <div className="report-list">{g.reports.map(reportRow)}</div>
                </div>
              </details>
            );
          })}
        </div>
      ) : (
        <div className="report-grid">{reports.map(reportRow)}</div>
      )}
      {draft && (
        <div className="message-draft">
          <h3>Mesej untuk disalin</h3>
          <textarea aria-label="Draf mesej WhatsApp" readOnly value={draft} />
          <p>Lampirkan PDF individu dalam WhatsApp, kemudian catat status secara manual.</p>
          <button
            onClick={() =>
              void run(async () => {
                await navigator.clipboard.writeText(draft);
                setMessage('Mesej disalin.');
              })
            }
          >
            Salin mesej
          </button>
          <button onClick={() => setDraft('')}>Tutup mesej</button>
        </div>
      )}
      {preview && (
        <div
          className="report-preview"
          role="dialog"
          aria-modal="true"
          aria-label="Pratonton laporan"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreview(null);
          }}
        >
          <div className="report-preview-body">
            <button onClick={() => setPreview(null)}>Tutup pratonton</button>
            <h2>{(preview.snapshot as StudentSnapshot).student_name}</h2>
            <p>
              {preview.period as string} ·{' '}
              {preview.status === 'approved' ? 'Diluluskan' : 'Draf untuk semakan'}
            </p>
            {(preview.snapshot as StudentSnapshot).tutor_remark && (
              <>
                <h3>Rumusan tutor</h3>
                <p className="remark-quote">{(preview.snapshot as StudentSnapshot).tutor_remark}</p>
              </>
            )}
            <h3>Kehadiran</h3>
            {(preview.snapshot as StudentSnapshot).attendance.map((a, i) => (
              <p key={i}>
                {dateLabel(a.date)} · {a.class_name} · {a.status}
              </p>
            ))}
            <h3>Ulasan Bahasa Melayu</h3>
            {(preview.snapshot as StudentSnapshot).feedback.map((f, i) => (
              <p key={i}>{f.text}</p>
            ))}
            <h3>Perkembangan individu</h3>
            {(preview.snapshot as StudentSnapshot).progress.map((p, i) => (
              <p key={i}>
                {dateLabel(p.date)} · {p.mastery}/5 · {p.notes}
              </p>
            ))}
            {admin && preview.status === 'draft' && (
              <button
                className="primary"
                disabled={busy}
                onClick={() => void run(() => approve(preview))}
              >
                Luluskan laporan ini
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export function TutorApplications({
  data,
  onData,
  demo,
}: {
  data: Dataset;
  onData: (d: Dataset) => void;
  demo: boolean;
}) {
  const [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  return (
    <section className="card">
      <h2>Permohonan tutor</h2>
      <p>Akaun baharu tidak mendapat akses murid sebelum diluluskan.</p>
      {!(data.tutor_applications || []).some((a) => a.status === 'pending') && (
        <p className="muted">Tiada permohonan menunggu.</p>
      )}
      {(data.tutor_applications || [])
        .filter((a) => a.status === 'pending')
        .map((a) => (
          <div key={a.id}>
            <strong>{String(a.display_name)}</strong>
            {[true, false].map((accept) => (
              <button
                key={String(accept)}
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    if (demo)
                      onData({
                        ...data,
                        tutor_applications: data.tutor_applications.map((x) =>
                          x.id === a.id ? { ...x, status: accept ? 'approved' : 'rejected' } : x,
                        ),
                      });
                    else {
                      const r = await apiFetch('/api/mutate', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          operation: 'tutor_application',
                          payload: { application: a.id, accept },
                        }),
                      });
                      if (!r.ok) throw new Error('Semakan gagal');
                      const next = await apiFetch('/api/data', { cache: 'no-store' });
                      if (!next.ok) throw new Error('Muat semula gagal');
                      onData(await next.json());
                    }
                  } catch (e) {
                    setMessage((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {accept ? 'Luluskan tutor' : 'Tolak permohonan'}
              </button>
            ))}
          </div>
        ))}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
