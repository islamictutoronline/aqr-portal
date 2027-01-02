'use client';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  CircleAlert,
  Download,
  FileArchive,
  FileText,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
} from 'lucide-react';
import { Dataset, fileName, formatMoney, monthLabel } from '@/lib/core';
import { apiFetch, downloadBlob } from '@/lib/transport';
import {
  Family,
  familiesByTutor,
  familyBundles,
  familyMatches,
  familyMessage,
  invoiceDetails,
  whatsappUrl,
} from '@/lib/delivery';
import { monthClosure } from '@/lib/monthly-quota';
import { StudentSnapshot } from '@/lib/student-reports';

type Props = {
  data: Dataset;
  month: string;
  demo: boolean;
  onData: (data: Dataset) => void;
  // Jana draf laporan semua murid + invois ikut sesi bagi bulan ini (satu butang).
  onGenerate?: () => void;
  // Jana laporan (buka semula jika perlu, sediakan, luluskan) + invois bagi murid dipilih;
  // memulangkan data terkini (atau null jika gagal).
  onGenerateFamilies?: (studentIds: string[]) => Promise<Dataset | null>;
  busy?: boolean;
  // Buka dan tatal terus ke kumpulan tutor tertentu (contoh: klik notifikasi Selesai).
  focusTutor?: { id: string; seq: number } | null;
};

// Kongsi fail terus ke aplikasi WhatsApp hanya di telefon/tablet. Di komputer, kongsi pelayar membuka
// halaman web WhatsApp yang tidak boleh membawa lampiran — jadi muat turun + buka WhatsApp.
const canShareFiles = () => {
  try {
    return (
      typeof navigator !== 'undefined' &&
      typeof navigator.canShare === 'function' &&
      window.matchMedia('(pointer: coarse)').matches &&
      navigator.canShare({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] })
    );
  } catch {
    return false;
  }
};

// Admin: satu pakej setiap penjaga (laporan semua anak + invois) dihantar sekali melalui WhatsApp.
export function GuardianDelivery({
  data,
  month,
  demo,
  onData,
  onGenerate,
  onGenerateFamilies,
  busy: saving,
  focusTutor,
}: Props) {
  const families = useMemo(() => familyBundles(data, month), [data, month]);
  // Satu PDF gabungan setiap keluarga: dikunci ikut bulan supaya pertukaran bulan tidak guna PDF lama.
  const [files, setFiles] = useState<Record<string, File>>({});
  const fileKey = (gid: string) => `${month}:${gid}`;
  const [busy, setBusy] = useState(''),
    [message, setMessage] = useState(''),
    [query, setQuery] = useState(''),
    [filter, setFilter] = useState<'all' | 'ready' | 'missing' | 'sent'>('all');
  const groupRefs = useRef<Map<string, HTMLDetailsElement>>(new Map());
  useEffect(() => {
    if (!focusTutor?.id) return;
    setQuery('');
    setFilter('all');
    const frame = requestAnimationFrame(() => {
      const el = groupRefs.current.get(focusTutor.id);
      if (el) {
        el.open = true;
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [focusTutor?.id, focusTutor?.seq]);
  const deferredQuery = useDeferredValue(query);
  const shareable = useMemo(canShareFiles, []);
  const outstandingByInvoice = useMemo(() => {
    const verified = new Set<unknown>(
      (data.payments || []).filter((p) => p.status === 'verified').map((p) => p.id),
    );
    const paid = new Map<unknown, number>();
    for (const a of data.payment_allocations || []) {
      if (!verified.has(a.payment_id)) continue;
      paid.set(a.invoice_id, (paid.get(a.invoice_id) || 0) + Number(a.amount_sen));
    }
    const map = new Map<unknown, number>();
    for (const i of data.invoices || []) {
      map.set(i.id, Math.max(0, Number(i.total_sen || 0) - (paid.get(i.id) || 0)));
    }
    return map;
  }, [data.invoices, data.payments, data.payment_allocations]);

  // Bina PDF gabungan satu keluarga daripada data dipilih (data terkini selepas penjanaan).
  async function build(f: Family, source: Dataset = data) {
    const { reportPdf, financialPdf, mergePdfs } = await import('@/lib/student-reports');
    const parts: Uint8Array[] = [];
    for (const r of f.reports.filter((x) => x.status === 'approved')) {
      let snap = r.snapshot as StudentSnapshot | null | undefined;
      if (!snap) {
        const res = await apiFetch(`/api/report-snapshot?id=${encodeURIComponent(String(r.id))}`);
        if (!res.ok) throw new Error('Kandungan laporan tidak dapat dimuatkan.');
        const body = (await res.json()) as { snapshot?: StudentSnapshot | null };
        snap = body.snapshot ?? null;
      }
      if (!snap) throw new Error('Kandungan laporan tidak ditemui.');
      parts.push(await reportPdf(snap, true, demo));
    }
    if (f.invoice)
      parts.push(await financialPdf(f.invoice, 'invoice', demo, invoiceDetails(source, f.invoice)));
    if (!parts.length) throw new Error('Tiada laporan diluluskan atau invois');
    const name = fileName(['Laporan & Invois', f.guardian.full_name, monthLabel(month)], 'pdf');
    const merged = await mergePdfs(parts, name.replace(/\.pdf$/, ''));
    return new File([merged], name, { type: 'application/pdf' });
  }
  async function prepare(f: Family) {
    const gid = String(f.guardian.id);
    setBusy(gid);
    setMessage('');
    try {
      const file = await build(f);
      setFiles((x) => ({ ...x, [fileKey(gid)]: file }));
    } catch {
      setMessage('PDF gagal disediakan. Cuba lagi.');
    } finally {
      setBusy('');
    }
  }
  // Jana laporan + invois bagi keluarga dipilih, kemudian sediakan PDF gabungan setiap keluarga.
  // Untuk tindakan pukal satu tutor, keluarga yang sudah dihantar (contoh: adik-beradik sudah dijana
  // & dihantar di bawah tutor lain) dilangkau supaya tidak dijana semula.
  async function generate(key: string, list: Family[], skipSent = false) {
    if (!onGenerateFamilies) return;
    const targets = skipSent ? list.filter((f) => !f.sent) : list;
    const skipped = list.length - targets.length;
    if (!targets.length) {
      setMessage('Semua keluarga tutor ini sudah dijana dan dihantar — tidak perlu jana semula.');
      return;
    }
    setBusy(key);
    setMessage('');
    try {
      const ids = [...new Set(targets.flatMap((f) => f.children.map((c) => String(c.id))))];
      const next = await onGenerateFamilies(ids);
      if (!next) throw new Error('Penjanaan laporan + invois gagal. Semak makluman di atas.');
      const fresh = familyBundles(next, month);
      const freshById = new Map(fresh.map((x) => [x.guardian.id, x]));
      const built: Record<string, File> = {};
      for (const f of targets) {
        const nf = freshById.get(f.guardian.id);
        if (nf) built[fileKey(String(f.guardian.id))] = await build(nf, next);
      }
      setFiles((x) => ({ ...x, ...built }));
      const skipNote = skipped ? ` (${skipped} keluarga sudah dihantar dilangkau)` : '';
      setMessage(
        targets.length === 1 && !skipped
          ? `Laporan diluluskan, invois dijana dan PDF ${String(targets[0].guardian.full_name)} sedia.`
          : `${Object.keys(built).length} PDF keluarga sedia (laporan diluluskan + invois)${skipNote}.`,
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'PDF gagal disediakan. Cuba lagi.');
    } finally {
      setBusy('');
    }
  }
  // Satu ZIP: PDF gabungan setiap keluarga yang lengkap dalam kumpulan tutor.
  async function zipGroup(name: string, list: Family[]) {
    setBusy(`zip-${name}`);
    setMessage('');
    try {
      const ready = list.filter((f) => !f.missing.length);
      if (!ready.length) throw new Error('Tiada keluarga yang lengkap untuk dimuat turun.');
      const JSZip = (await import('jszip')).default;
      const zip = new JSZip();
      const used = new Set<string>();
      const built: Record<string, File> = {};
      for (const f of ready) {
        const gid = String(f.guardian.id);
        const fk = fileKey(gid);
        const file = files[fk] || (built[fk] = await build(f));
        let entry = file.name;
        for (let n = 2; used.has(entry); n++) entry = file.name.replace(/\.pdf$/, ` (${n}).pdf`);
        used.add(entry);
        zip.file(entry, new Uint8Array(await file.arrayBuffer()));
      }
      setFiles((x) => ({ ...x, ...built }));
      downloadBlob(
        await zip.generateAsync({ type: 'blob' }),
        fileName(['Laporan & Invois', name, monthLabel(month)], 'zip'),
      );
      setMessage(`ZIP mengandungi ${ready.length} PDF keluarga yang lengkap.`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'ZIP gagal disediakan. Cuba lagi.');
    } finally {
      setBusy('');
    }
  }

  async function updateDeliveryStatus(f: Family, deliveryStatus: 'sent' | 'prepared') {
    const gid = String(f.guardian.id);
    setBusy(`sent-${gid}`);
    try {
      const approved = f.reports.filter((r) => r.status === 'approved');
      if (demo) {
        const others = (data.report_deliveries || []).filter(
          (d) => !(approved.some((r) => r.id === d.report_id) && d.guardian_id === f.guardian.id),
        );
        onData({
          ...data,
          report_deliveries: [
            ...others,
            ...approved.map((r) => ({
              id: `delivery-${String(r.id)}`,
              report_id: r.id,
              guardian_id: f.guardian.id,
              status: deliveryStatus,
              updated_at: new Date().toISOString(),
            })),
          ],
        });
        return;
      }
      await Promise.all(
        approved.map(async (r) => {
          const res = await apiFetch('/api/mutate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              operation: 'report_delivery',
              payload: { report: r.id, guardian: f.guardian.id, delivery_status: deliveryStatus },
            }),
          });
          if (!res.ok) throw new Error('Status penghantaran tidak dapat disimpan');
        }),
      );
      const refresh = await apiFetch('/api/data', { cache: 'no-store' });
      if (refresh.ok) onData(await refresh.json());
    } finally {
      setBusy('');
    }
  }

  const markSent = (f: Family) => updateDeliveryStatus(f, 'sent');
  const reopenSent = (f: Family) => updateDeliveryStatus(f, 'prepared');

  const download = (f: Family) => {
    const file = files[fileKey(String(f.guardian.id))];
    if (file) downloadBlob(file, file.name);
  };
  const messageFor = (f: Family) =>
    familyMessage(f, month, data, f.invoice ? outstandingByInvoice.get(f.invoice.id) : undefined);
  // Telefon: kongsi PDF terus ke WhatsApp (dipanggil terus daripada klik supaya dibenarkan pelayar).
  function share(f: Family) {
    const file = files[fileKey(String(f.guardian.id))];
    if (!file) return;
    navigator
      .share({ files: [file], text: messageFor(f), title: file.name })
      .then(() => markSent(f))
      .then(() => setMessage(`Dihantar kepada ${String(f.guardian.full_name)}.`))
      .catch((e: unknown) => {
        if ((e as Error)?.name !== 'AbortError')
          setMessage('Perkongsian gagal. Muat turun PDF dan lampirkan dalam WhatsApp.');
      });
  }
  // Komputer: buka sembang WhatsApp penjaga dengan mesej siap ditulis; lampirkan PDF yang dimuat turun.
  function openChat(f: Family) {
    window.open(whatsappUrl(f.guardian.phone, messageFor(f)), '_blank', 'noopener');
    setMessage(
      `WhatsApp ${String(f.guardian.full_name)} dibuka. Lampirkan PDF yang dimuat turun, kemudian tekan "Tandakan dihantar".`,
    );
  }

  // Keluarga yang laporannya lapuk (kelas direkod selepas laporan dijana) — satu butang jana semula semua.
  const staleFamilies = useMemo(
    () => families.filter((f) => Object.values(f.childNotes).includes('stale')),
    [families],
  );
  const staleSent = staleFamilies.filter((f) => f.sent).length;
  const stateOf = (f: Family) => (f.sent ? 'sent' : f.missing.length ? 'missing' : 'ready');
  const counts = useMemo(
    () => ({
      all: families.length,
      ready: families.filter((f) => stateOf(f) === 'ready').length,
      missing: families.filter((f) => stateOf(f) === 'missing').length,
      sent: families.filter((f) => stateOf(f) === 'sent').length,
    }),
    [families],
  );
  const visibleFamilies = useMemo(
    () =>
      families.filter(
        (f) => familyMatches(f, deferredQuery) && (filter === 'all' || stateOf(f) === filter),
      ),
    [families, deferredQuery, filter],
  );
  const groups = useMemo(() => familiesByTutor(data, visibleFamilies), [data, visibleFamilies]);
  // Tindakan kumpulan meliputi semua keluarga tutor itu, walaupun carian/tapisan sedang aktif.
  const allGroups = useMemo(() => familiesByTutor(data, families), [data, families]);
  const tutorFamiliesMap = useMemo(
    () => new Map(allGroups.map((x) => [x.id, x.families])),
    [allGroups],
  );
  // Peta penjaga -> senarai tutor bagi menandakan keluarga adik-beradik yang dikongsi antara tutor.
  const tutorsByGuardian = useMemo(() => {
    const map = new Map<string, { id: string; name: string }[]>();
    for (const g of allGroups) {
      if (g.id === 'none') continue;
      for (const f of g.families) {
        const gid = String(f.guardian.id);
        const list = map.get(gid);
        if (list) list.push({ id: g.id, name: g.name });
        else map.set(gid, [{ id: g.id, name: g.name }]);
      }
    }
    return map;
  }, [allGroups]);
  const familiesOf = (id: string) => tutorFamiliesMap.get(id) || [];
  const searching = !!deferredQuery.trim() || filter !== 'all';
  const statusTag = {
    ready: ['ready', 'Sedia dihantar'],
    missing: ['neutral', 'Belum lengkap'],
    sent: ['success', 'Dihantar'],
  } as const;

  // Satu baris ringkas setiap keluarga: penjaga, tag dokumen, status dan tindakan.
  const familyRow = (f: Family, currentTutorId: string) => {
    const gid = String(f.guardian.id);
    const prepared = files[fileKey(gid)];
    const complete = !f.missing.length;
    const [tone, label] = statusTag[stateOf(f)];
    const otherTutors = (tutorsByGuardian.get(gid) || [])
      .filter((t) => t.id !== currentTutorId)
      .map((t) => t.name);
    const siblingNote = f.sent
      ? otherTutors.length
        ? `Adik-beradik bersama ${otherTutors.join(', ')} · sudah dijana & dihantar (tidak perlu jana semula)`
        : 'Sudah dijana & dihantar'
      : otherTutors.length
        ? complete
          ? `Adik-beradik bersama ${otherTutors.join(', ')} · laporan & invois sudah dijana`
          : `Adik-beradik bersama ${otherTutors.join(', ')}`
        : '';
    return (
      <div className={`family-row is-${stateOf(f)}`} key={gid}>
        <div className="family-who">
          <strong>{String(f.guardian.full_name)}</strong>
          {f.guardian.phone ? (
            <a
              className="wa-link"
              href={whatsappUrl(f.guardian.phone, messageFor(f))}
              target="_blank"
              rel="noreferrer"
              title="Buka WhatsApp dengan mesej siap ditulis"
            >
              <MessageCircle size={14} aria-hidden="true" />
              {String(f.guardian.phone)}
            </a>
          ) : (
            <span className="tag warn">Tiada no. WhatsApp</span>
          )}
          {siblingNote && <small className="family-shared-note">{siblingNote}</small>}
        </div>
        <div className="family-tags">
          {f.children.map((c) => {
            const r = f.reports.find((x) => x.student_id === c.id);
            const note = f.childNotes[String(c.id)];
            const [cls, txt] = !r
              ? ['muted', 'Tiada laporan']
              : note === 'stale'
                ? ['danger', 'Laporan lapuk — jana semula']
                : r.status === 'approved'
                  ? ['ok', note === 'empty' ? 'Diluluskan · tiada kelas bulan ini' : 'Diluluskan']
                  : ['warn', note === 'empty' ? 'Draf · tiada kelas bulan ini' : 'Draf'];
            return (
              <span key={String(c.id)} className={`tag ${cls}`}>
                <FileText size={12} aria-hidden="true" />
                {String(c.full_name)} · {txt}
              </span>
            );
          })}
          <span className={`tag ${f.invoice ? 'ok' : 'muted'}`}>
            {f.invoice?.prepaid
              ? `Prabayar · ${formatMoney(Number(f.invoice.total_sen))} ditampung kredit`
              : f.invoice
                ? `Invois ${String(f.invoice.number)} · ${formatMoney(Number(f.invoice.total_sen))}`
                : 'Invois belum dijana'}
          </span>
        </div>
        <span className={`badge ${tone}`}>{label}</span>
        <div className="family-actions">
          {!complete && onGenerateFamilies && (
            <button
              className="primary"
              disabled={!!busy || saving}
              title="Luluskan laporan semua anak, jana invois dan sediakan PDF"
              onClick={() => void generate(gid, [f])}
            >
              <FileText size={15} />
              {busy === gid ? 'Menjana…' : 'Jana & sediakan PDF'}
            </button>
          )}
          {!prepared ? (
            <button
              className={f.sent ? undefined : 'primary'}
              disabled={!complete || !!busy}
              title={complete ? '' : f.missing.join(' · ')}
              onClick={() => void prepare(f)}
            >
              <FileText size={15} />
              {busy === gid ? 'Menyediakan…' : 'Sediakan PDF'}
            </button>
          ) : (
            <>
              <button className={f.sent ? undefined : 'primary'} onClick={() => download(f)}>
                <Download size={15} />
                Muat turun PDF
              </button>
              {shareable ? (
                <button onClick={() => share(f)}>
                  <Send size={15} />
                  Kongsi
                </button>
              ) : (
                f.guardian.phone && (
                  <button onClick={() => openChat(f)}>
                    <MessageCircle size={15} />
                    Buka WhatsApp
                  </button>
                )
              )}
            </>
          )}
          <button
            disabled={!complete || f.sent || !!busy}
            onClick={() =>
              void markSent(f)
                .then(() => setMessage(`Ditanda dihantar: ${String(f.guardian.full_name)}.`))
                .catch((e: Error) => setMessage(e.message))
            }
          >
            {f.sent ? 'Sudah dijana & dihantar ✓' : 'Tandakan dihantar'}
          </button>
          {f.sent && (
            <button
              type="button"
              className="reopen-sent-btn"
              disabled={!!busy || saving}
              title="Buka semula status dihantar"
              aria-label={`Buka semula status dihantar untuk ${String(f.guardian.full_name)}`}
              onClick={() =>
                void reopenSent(f)
                  .then(() =>
                    setMessage(`Status dihantar dibuka semula: ${String(f.guardian.full_name)}.`),
                  )
                  .catch((e: Error) => setMessage(e.message))
              }
            >
              <RotateCcw size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <section className="card family-delivery">
      <div className="card-heading">
        <div>
          <h2>Laporan & invois sekeluarga</h2>
          <p>
            {monthLabel(month)} · satu PDF gabungan setiap keluarga untuk dihantar melalui WhatsApp.
          </p>
        </div>
        {onGenerate && (
          <button className="primary" disabled={saving} onClick={onGenerate}>
            <RefreshCw size={16} />
            {saving ? 'Menjana…' : 'Jana laporan + invois'}
          </button>
        )}
      </div>
      <div className="delivery-tools">
        <label className="delivery-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Cari murid, ibu bapa atau no. telefon"
            placeholder="Cari murid, ibu bapa atau no. telefon…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="filter-tags" role="tablist" aria-label="Tapis status">
          {(
            [
              ['all', 'Semua'],
              ['ready', 'Sedia dihantar'],
              ['missing', 'Belum lengkap'],
              ['sent', 'Dihantar'],
            ] as const
          ).map(([key, text]) => (
            <button
              key={key}
              role="tab"
              aria-selected={filter === key}
              className={filter === key ? 'active' : ''}
              onClick={() => setFilter(key)}
            >
              {text} <span>{counts[key]}</span>
            </button>
          ))}
        </div>
      </div>
      {staleFamilies.length > 0 && onGenerateFamilies && (
        <div className="stale-banner" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <div className="grow">
            <strong>{staleFamilies.length} keluarga ada laporan lapuk</strong>
            <p>
              Kelas direkod selepas laporan dijana, jadi laporan tidak sama dengan rekod kelas. Jana
              semula sebelum dihantar.
              {staleSent > 0 &&
                ` ${staleSent} daripadanya sudah dihantar — hantar semula PDF baharu kepada ibu bapa.`}
            </p>
          </div>
          <button
            className="primary"
            disabled={!!busy || saving}
            onClick={() => void generate('stale', staleFamilies)}
          >
            <RefreshCw size={16} />
            {busy === 'stale' ? 'Menjana…' : 'Jana semula semua laporan lapuk'}
          </button>
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {!families.length && (
        <p className="muted">Belum ada penjaga bil. Tutor mengisi penjaga semasa daftar murid.</p>
      )}
      {families.length > 0 && !visibleFamilies.length && (
        <p className="muted">Tiada keluarga sepadan dengan carian atau tapisan.</p>
      )}
      <div className="tutor-groups">
        {groups.map((g) => {
          const st = (k: string) => g.families.filter((f) => stateOf(f) === k).length;
          const allGroupFamilies = familiesOf(g.id);
          const pendingToGenerate = allGroupFamilies.filter((f) => !f.sent);
          const focused = focusTutor?.id === g.id;
          // Tutor belum tekan Selesai bagi bulan ini: nama merah supaya admin tahu yuran belum
          // boleh dikutip (yuran dikutip selepas laporan lengkap dan tutor menekan Selesai).
          const closed = g.id === 'none' ? undefined : monthClosure(data, g.id, month);
          const notClosed = g.id !== 'none' && !closed;
          return (
            <details
              ref={(el) => {
                if (el) groupRefs.current.set(g.id, el);
                else groupRefs.current.delete(g.id);
              }}
              data-tutor-id={g.id}
              className={`tutor-group delivery-group${focused ? ' is-focused' : ''}${notClosed ? ' not-closed' : ''}`}
              key={`${g.id}-${searching ? 'open' : focused ? `focus-${focusTutor?.seq}` : 'closed'}`}
              open={searching || focused}
            >
              <summary>
                <span className="tutor-group-name">{g.name}</span>
                <span className="tutor-group-meta">
                  {notClosed && (
                    <span className="tag danger" title="Tutor belum tekan Selesai bagi bulan ini">
                      Belum tekan Selesai
                    </span>
                  )}
                  {closed && (
                    <span className="tag ok" title="Tutor sudah tekan Selesai bagi bulan ini">
                      Selesai ✓
                    </span>
                  )}
                  <span className="tag">{g.families.length} keluarga</span>
                  {st('ready') > 0 && <span className="tag ok">{st('ready')} sedia</span>}
                  {st('missing') > 0 && (
                    <span className="tag warn">{st('missing')} belum lengkap</span>
                  )}
                  {st('sent') > 0 && <span className="tag sent">{st('sent')} dihantar</span>}
                </span>
              </summary>
              <div className="button-row delivery-group-actions">
                {onGenerateFamilies && (
                  <button
                    disabled={!!busy || saving || !pendingToGenerate.length}
                    title={
                      pendingToGenerate.length
                        ? 'Jana laporan & invois bagi keluarga belum dihantar'
                        : 'Semua keluarga tutor ini sudah dijana dan dihantar'
                    }
                    onClick={() => void generate(`group-${g.id}`, allGroupFamilies, true)}
                  >
                    <RefreshCw size={15} />
                    {busy === `group-${g.id}`
                      ? 'Menjana…'
                      : pendingToGenerate.length
                        ? 'Jana semua (tutor ini)'
                        : 'Semua sudah dihantar ✓'}
                  </button>
                )}
                <button
                  disabled={!!busy || !allGroupFamilies.some((f) => !f.missing.length)}
                  onClick={() => void zipGroup(g.name, allGroupFamilies)}
                >
                  <FileArchive size={15} />
                  {busy === `zip-${g.name}` ? 'Menyediakan…' : 'Muat turun semua PDF (ZIP)'}
                </button>
              </div>
              <div className="family-rows">{g.families.map((f) => familyRow(f, g.id))}</div>
            </details>
          );
        })}
      </div>
      <p className="footnote">
        Di komputer: Sediakan PDF → Muat turun PDF → Buka WhatsApp (mesej siap ditulis) → lampirkan
        PDF → Tandakan dihantar. Di telefon: Sediakan PDF → Kongsi → pilih WhatsApp dan penjaga.
        Letak tetikus pada butang kelabu untuk melihat apa yang belum lengkap.
      </p>
    </section>
  );
}
