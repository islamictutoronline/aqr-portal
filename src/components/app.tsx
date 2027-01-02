'use client';
import { useState, useMemo, useEffect, useRef, useDeferredValue } from 'react';
import {
  apiFetch,
  navigatePath,
  loginPath,
  isStatic,
  downloadBlob,
  assetUrl,
} from '@/lib/transport';
import { GuardianDelivery } from './guardian-delivery';
import { familyBundles, whatsappUrl } from '@/lib/delivery';
import { MonthlyReports, TutorApplications } from './monthly-reports';
import {
  LayoutDashboard,
  Users,
  BookOpen,
  CalendarDays,
  Wallet,
  ChartNoAxesCombined,
  Settings,
  GraduationCap,
  HeartHandshake,
  ArrowUpRight,
  Plus,
  Search,
  ChevronRight,
  ChevronLeft,
  List,
  Check,
  X,
  Menu,
  LogOut,
  Download,
  FileText,
  ShieldCheck,
  CircleAlert,
  Clock,
  Send,
  Layers,
  Pencil,
  MessageCircle,
  MessageSquare,
  KeyRound,
  Lock,
  LockOpen,
} from 'lucide-react';
import {
  Dataset,
  Row,
  Role,
  roleLabels,
  ORGANIZATION,
  formatMoney,
  dateLabel,
  timeLabel,
  invoiceBalance,
  monthBounds,
  skillOptions,
  participationOptions,
  focusOptions,
  practiceOptions,
  generateComment,
  Assessment,
  REPORTS,
  ReportCode,
  allowedReport,
  integerSen,
  findRate,
  Rate,
  statusLabels,
  passwordProblem,
  klDay,
  pickedCodes,
  normalizePhone,
  countryCodes,
  joinPhone,
  splitPhone,
  feeReference,
  fileName,
  monthLabel,
} from '@/lib/core';
import { buildReport, allowanceRows, feeRows } from '@/lib/reporting';
import {
  baseQuota,
  canCloseMonth,
  classQuota,
  closeOpensOn,
  countsTowardQuota,
  monthClosure,
  quotaCarry,
  quotaProblem,
  quotaUsed,
  sessionLocked,
  unrecordedSlots,
} from '@/lib/monthly-quota';
import { buildPayslip, payslipPdf, payslipsZip, payslipFileName } from '@/lib/payslip';
import {
  SessionPay,
  childOwed,
  classFee,
  demoEditFamilyPayment,
  demoFamilyPayment,
  demoSessionInvoices,
  familyMoneyCredit,
  primaryClass,
  sessionPayStats,
} from '@/lib/billing';
import { loadBrandBytes } from '@/lib/brand';
import { demoSnapshot } from '@/lib/student-reports';
import { TutorClassReports } from './tutor-reports';
import { SurahPicker } from './surah-picker';
import {
  Reading,
  hasReading,
  formatPages,
  juzOf,
  parsePages,
  readingKind,
  readingLabel,
  readingProblem,
  surahFromPage,
  surahs,
  surahsOnPages,
  juzLabel,
} from '@/lib/quran';
import { scopeDemo } from '@/lib/demo';
import { AdditionalTools } from './tools';
import { ContactAdmin } from './contact-admin';
import { GoogleStatus } from './google-status';
import { PublishedMilestones } from './milestone';
import { KhatamCertificatePanel } from './certificate';
type Field = {
  name: string;
  label: string;
  type?: string;
  pattern?: string;
  placeholder?: string;
  options?: [string, string][];
  optional?: boolean;
  value?: string;
  choices?: GuardianChoice[];
};
export type Dialog = {
  title: string;
  operation: string;
  fields: Field[];
  transform?: (values: Record<string, string>) => Record<string, unknown>;
  extra?: React.ReactNode;
  after?: (payload: Record<string, unknown>) => void;
  // Semakan sebelum simpan: pulangkan amaran (dengan tindakan alternatif) untuk menghentikan simpanan.
  // proceedLabel: amaran lembut — pengguna boleh meneruskan simpanan (contoh: kelas ke-2 hari ini).
  check?: (values: Record<string, string>) => DialogWarning | null;
};
type DialogWarning = {
  message: string;
  actionLabel: string;
  action: () => void;
  proceedLabel?: string;
};
const weekDays: [string, string][] = [
  ['1', 'Isnin'],
  ['2', 'Selasa'],
  ['3', 'Rabu'],
  ['4', 'Khamis'],
  ['5', 'Jumaat'],
  ['6', 'Sabtu'],
  ['0', 'Ahad'],
];
// Sesi dikira ikut bulan: tutor memilih sesi sebulan (kuota tetap); pasangan hari + jam ialah masa
// kelas mingguan, lalai satu slot bagi setiap 4 sesi sebulan.
// No. WhatsApp: kod negara + nombor ditaip bebas; pratonton menunjukkan nombor yang akan disimpan.
function PhoneField({
  label,
  initial,
  onPreview,
}: {
  label: string;
  initial?: string;
  onPreview?: (phone: string | null) => void;
}) {
  const [start] = useState(() => (initial ? splitPhone(initial) : ['+60', '']));
  const [code, setCode] = useState(start[0]);
  const [num, setNum] = useState(start[1]);
  let preview: string | null = null;
  let problem = '';
  try {
    preview = joinPhone(code, num);
  } catch (e) {
    problem = e instanceof Error ? e.message : 'No. tidak sah';
  }
  useEffect(() => onPreview?.(preview), [preview, onPreview]);
  return (
    <div className="phone-field">
      <label>
        Kod negara
        <select name="guardian_cc" value={code} onChange={(e) => setCode(e.target.value)}>
          {countryCodes.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label>
        {label}
        <input
          name="guardian_phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required
          placeholder="cth. 0123456789"
          value={num}
          onChange={(e) => setNum(e.target.value)}
        />
      </label>
      <p className={`phone-preview ${problem ? 'bad' : preview ? 'good' : ''}`} aria-live="polite">
        {problem ? (
          problem
        ) : preview ? (
          <>
            Akan disimpan: <strong>{preview}</strong> ·{' '}
            <a href={`https://wa.me/${preview.slice(1)}`} target="_blank" rel="noreferrer">
              Uji di WhatsApp
            </a>
          </>
        ) : (
          'Taip bebas: 012…, 6012…, +6012… — sengkang dan jarak dibuang automatik.'
        )}
      </p>
    </div>
  );
}
export type GuardianChoice = { id: string; name: string; phone: string; children: string[] };
// Penjaga semasa daftar murid: pilih penjaga sedia ada (adik-beradik) atau isi penjaga baharu.
// No. WhatsApp yang sama dengan penjaga sedia ada digabung sebagai adik-beradik (satu invois).
function GuardianField({
  choices,
  initialId,
  tutorView = false,
}: {
  choices: GuardianChoice[];
  initialId?: string;
  // Tutor: laporan tutor kekal berasingan; penggabungan laporan + invois dibuat oleh admin.
  tutorView?: boolean;
}) {
  const [pick, setPick] = useState(initialId || '');
  const [typed, setTyped] = useState<string | null>(null);
  const chosen = choices.find((c) => c.id === pick);
  const match = !chosen && typed ? choices.find((c) => c.phone === typed) : undefined;
  const siblings = (chosen || match)?.children.join(', ');
  return (
    <div className="guardian-field">
      {choices.length > 0 && (
        <label>
          Penjaga
          <select value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Penjaga baharu</option>
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · anak: {c.children.join(', ')}
              </option>
            ))}
          </select>
        </label>
      )}
      <label key={`name-${pick}`}>
        Nama penjaga <small>(pilihan)</small>
        <input
          name="guardian_name"
          defaultValue={chosen?.name ?? ''}
          placeholder="Kosongkan → Ibu/Bapa (nama murid)"
        />
      </label>
      <PhoneField
        key={`phone-${pick}`}
        label="No. WhatsApp penjaga"
        initial={chosen?.phone}
        onPreview={setTyped}
      />
      {siblings &&
        (tutorView ? (
          <p className="sibling-note" role="status">
            Adik-beradik: penjaga yang sama. Laporan anda kekal berasingan untuk setiap murid; admin
            menggabungkan laporan + invois untuk penjaga.{' '}
            <small>
              Anak lain penjaga ini: <strong>{siblings}</strong>
            </small>
          </p>
        ) : (
          <p className="sibling-note" role="status">
            Adik-beradik: murid ini akan digabung dengan <strong>{siblings}</strong> di bawah
            penjaga yang sama — satu invois dan satu penghantaran laporan.
          </p>
        ))}
    </div>
  );
}
// Jadual fleksibel: slot mingguan menjadi masa pilihan sahaja; tutor merekod setiap kelas sendiri.
function FlexibleField({ initial = false }: { initial?: boolean }) {
  return (
    <div className="flexible-field">
      <label className="check-label">
        <input type="checkbox" name="flexible" defaultChecked={initial} />
        Jadual fleksibel
      </label>
      <p className="schedule-note">
        Masa kelas tetap diisi sebagai masa pilihan; sesi tidak dijana automatik — rekod setiap
        kelas dengan Rekod kelas baharu pada tarikh sebenar.
      </p>
    </div>
  );
}
function WeeklySlots({
  initial = [],
  quota = 4,
}: {
  initial?: { day: number; time: string }[];
  quota?: number;
}) {
  const [perMonth, setPerMonth] = useState(quota);
  const [count, setCount] = useState(Math.max(1, initial.length || Math.ceil(quota / 4)));
  return (
    <>
      <label>
        Sesi sebulan
        <select
          name="per_month"
          value={perMonth}
          onChange={(e) => {
            const n = Number(e.target.value);
            setPerMonth(n);
            setCount(Math.min(5, Math.max(1, Math.ceil(n / 4))));
          }}
        >
          {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n} sesi
            </option>
          ))}
        </select>
      </label>
      <p className="schedule-note">
        Tetap {perMonth} sesi setiap bulan walaupun bulan itu ada 5 minggu. Rekod melebihi{' '}
        {perMonth} sesi ditolak; Cuti bermaklum tidak dikira.
      </p>
      <label>
        Hari kelas seminggu
        <select
          name="per_week"
          value={count}
          onChange={(e) => {
            const n = Number(e.target.value);
            setCount(n);
            setPerMonth(Math.min(20, n * 4));
          }}
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <option key={n} value={n}>
              {n} hari
            </option>
          ))}
        </select>
      </label>
      {Array.from({ length: count }, (_, i) => (
        <div className="slot-row" key={i}>
          <label>
            Kelas {i + 1}: hari
            <select
              name={`day_${i + 1}`}
              required
              defaultValue={initial[i] ? String(initial[i].day) : ''}
            >
              <option value="" disabled>
                Pilih…
              </option>
              {weekDays.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label>
            Jam
            <input
              name={`time_${i + 1}`}
              type="time"
              required
              defaultValue={initial[i]?.time ?? ''}
            />
          </label>
        </div>
      ))}
    </>
  );
}
// Kotak sesi dibayar seorang murid bagi sebulan (admin dan Parent Portal); kredit = sesi dibayar lebih.
function PayBox({ stats, compact = false }: { stats: SessionPay; compact?: boolean }) {
  const cells: [string, number, string][] = [
    ['Direkod', stats.recorded, ''],
    ['Dibayar', stats.paid, 'ok'],
    ['Belum dibayar', stats.unpaid, stats.unpaid ? 'due' : ''],
    ['Kredit', stats.credit, stats.credit ? 'credit' : ''],
  ];
  return (
    <span className={`pay-box${compact ? ' compact' : ''}`}>
      {cells.map(([label, n, tone]) => (
        <span key={label} className={`pay-cell ${tone}`}>
          <strong>{n}</strong>
          <small>{label}</small>
        </span>
      ))}
    </span>
  );
}
// Bar kemajuan sesi: bar pertama = sesi bulan semasa (kuota asas); bar kedua (amber, hanya jika ada) =
// sesi ganti, iaitu sesi yang sudah dibayar bulan lepas tetapi belum dilaksanakan.
function Bar({
  done,
  of,
  label,
  note,
  tone = '',
}: {
  done: number;
  of: number;
  label: string;
  note?: string;
  tone?: string;
}) {
  return (
    <span className={`quota-bar ${tone}${done >= of ? ' full' : ''}`}>
      <span className="quota-text">
        <span>{label}</span>
        <span className="quota-count">
          {done}/{of} sesi{note ?? (done >= of ? ' · penuh' : '')}
        </span>
      </span>
      <span
        className="progress-track"
        role="progressbar"
        aria-label={`${label}: ${done} daripada ${of} sesi`}
        aria-valuemin={0}
        aria-valuemax={of}
        aria-valuenow={done}
      >
        <i style={{ width: `${Math.max(0, Math.min(100, (done / of) * 100))}%` }} />
      </span>
    </span>
  );
}
function QuotaBar({
  done,
  quota,
  label,
  carry = 0,
}: {
  done: number;
  quota: number;
  label: string;
  carry?: number;
}) {
  const base = quota - carry;
  const extra = done - quota;
  return (
    <span className="quota-bars">
      <Bar
        done={Math.min(done, base)}
        of={base}
        label={label}
        note={extra > 0 ? ` · +${extra} tambahan` : undefined}
      />
      {carry > 0 && (
        <Bar
          done={Math.min(Math.max(done - base, 0), carry)}
          of={carry}
          label="Sesi ganti"
          tone="ganti"
        />
      )}
    </span>
  );
}
const nav = [
  ['dashboard', 'Utama', LayoutDashboard],
  ['students', 'Murid', Users],
  ['guardians', 'Penjaga', HeartHandshake],
  ['tutors', 'Tutor', GraduationCap],
  ['classes', 'Program', BookOpen],
  ['calendar', 'Sesi & kehadiran', CalendarDays],
  ['finance', 'Yuran', Wallet],
  ['allowance', 'Elaun tutor', Layers],
  ['reports', 'Laporan', ChartNoAxesCombined],
  ['parent', 'Anak saya', HeartHandshake],
  ['settings', 'Tetapan', Settings],
] as const;
// Menu ringkas: halaman berkaitan dikumpulkan; laluan asal kekal sebagai tab dalam kumpulan.
const menu = [
  ['dashboard', 'Utama', LayoutDashboard, ['dashboard']],
  ['parent', 'Anak saya', HeartHandshake, ['parent']],
  // Pentadbir bermula dari tutor; tutor sendiri hanya nampak "Murid".
  ['tutors', 'Tutor', GraduationCap, ['tutors', 'students', 'guardians']],
  ['calendar', 'Sesi & kehadiran', CalendarDays, ['calendar']],
  ['reports', 'Laporan', ChartNoAxesCombined, ['reports']],
  ['finance', 'Kewangan', Wallet, ['finance', 'allowance']],
  ['settings', 'Tetapan', Settings, ['classes', 'settings']],
] as const;
function Badge({ value }: { value: unknown }) {
  const s = String(value);
  return (
    <span
      className={`badge ${['active', 'present', 'completed', 'verified', 'approved', 'paid', 'published'].includes(s) ? 'success' : ['overdue', 'absent', 'rejected', 'reversed'].includes(s) ? 'danger' : 'neutral'}`}
    >
      {statusLabels[s] ?? s}
    </span>
  );
}
function Empty({
  text = 'Belum ada rekod. Tambah rekod pertama untuk bermula.',
}: {
  text?: string;
}) {
  return (
    <div className="empty">
      <BookOpen size={28} />
      <p>{text}</p>
    </div>
  );
}
function Table({ headers, rows }: { headers: string[]; rows: React.ReactNode[][] }) {
  return rows.length ? (
    <div className="table-wrap">
      <table className="responsive">
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th key={i} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j} data-label={headers[j]}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty />
  );
}
// Satu lajur dalam paparan dua lajur Kewangan (Belum / Sudah bayar), dengan bilangan dan jumlah.
function PayColumn({
  title,
  summary,
  tone,
  children,
}: {
  title: string;
  summary: string;
  tone: 'due' | 'done';
  children: React.ReactNode;
}) {
  return (
    <section className={`pay-column ${tone}`} aria-label={title}>
      <header>
        <h3>{title}</h3>
        <span>{summary}</span>
      </header>
      {children}
    </section>
  );
}
function Card({
  title,
  subtitle,
  children,
  action,
  className = '',
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      <div className="card-heading">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
export function App({
  initial,
  demo,
  path,
  role: initialRole,
  name,
  staffId,
  guardianId,
  passwordSet = false,
  mustChangePassword = false,
}: {
  initial: Dataset;
  demo: boolean;
  path: string;
  role: Role;
  name: string;
  staffId?: string;
  guardianId?: string;
  passwordSet?: boolean;
  mustChangePassword?: boolean;
}) {
  const [data, setData] = useState(initial);
  // Demo: tindakan berturut-turut (cth. sesi tambahan → kehadiran) membina atas data terkini.
  const demoData = useRef(initial);
  useEffect(() => {
    demoData.current = data;
  }, [data]);
  const [hasPassword, setHasPassword] = useState(passwordSet);
  // Kata laluan ditetapkan semula oleh admin: tutor wajib menukarnya sebelum meneruskan.
  const [mustChange, setMustChange] = useState(mustChangePassword);
  const [page, setPage] = useState(path);
  useEffect(() => {
    setData(initial);
  }, [initial]);
  useEffect(() => {
    if (!isStatic()) return;
    const changed = () => {
      const next = window.location.hash.slice(2) || 'dashboard';
      setPage(next);
      setDrawer(false);
      // Carian lama tidak dibawa ke halaman lain (pautan, Back/Forward).
      setSearch('');
      if (next.startsWith('sessions/')) setSelectedSession(next.split('/')[1]);
    };
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  const [role, setRole] = useState<Role>(initialRole);
  const [notifOpen, setNotifOpen] = useState(false);
  const [freshNotifIds, setFreshNotifIds] = useState<Set<string>>(() => new Set());
  const [seenClosures, setSeenClosures] = useState<string[]>(() => {
    if (demo) return [];
    try {
      const saved = JSON.parse(localStorage.getItem('aqr.seenClosures') || '[]');
      return Array.isArray(saved) ? saved.map(String) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    if (!notifOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [notifOpen]);
  const [search, setSearch] = useState('');
  const currentKlMonth = () =>
    demo
      ? '2026-10'
      : new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Kuala_Lumpur',
          year: 'numeric',
          month: '2-digit',
        }).format(new Date());
  // Kunci bulan: admin yang sedang mengira bulan lepas tidak dibawa semula ke bulan semasa setiap kali
  // portal dibuka. Bulan dikunci disimpan dalam pelayar ini sehingga kunci dibuka.
  const MONTH_LOCK_KEY = 'aqr.month.lock.v1';
  const validMonth = (v: unknown): v is string =>
    typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
  const storedLock = () => {
    try {
      const v = localStorage.getItem(MONTH_LOCK_KEY);
      return validMonth(v) ? v : null;
    } catch {
      return null;
    }
  };
  const [monthLocked, setMonthLocked] = useState(() => storedLock() !== null);
  const [month, setMonthState] = useState(() => storedLock() ?? currentKlMonth());
  const saveLock = (value: string | null) => {
    try {
      if (value) localStorage.setItem(MONTH_LOCK_KEY, value);
      else localStorage.removeItem(MONTH_LOCK_KEY);
    } catch {
      // Pelayar menyekat storan: kunci kekal untuk tab ini sahaja.
    }
  };
  const setMonth = (value: string) => {
    const next = validMonth(value) ? value : currentKlMonth();
    setMonthState(next);
    if (monthLocked) saveLock(next);
  };
  const toggleMonthLock = () => {
    saveLock(monthLocked ? null : month);
    setMonthLocked(!monthLocked);
  };
  const [reportTab, setReportTab] = useState<
    'delivery' | 'review' | 'class' | 'export' | 'certificate'
  >(
    ['owner', 'admin'].includes(initialRole)
      ? 'delivery'
      : initialRole === 'tutor'
        ? 'class'
        : 'export',
  );
  // Tutor yang difokuskan dalam halaman Laporan (contoh: apabila admin klik notifikasi Selesai).
  const [focusReportTutor, setFocusReportTutor] = useState<{ id: string; seq: number } | null>(
    null,
  );
  const [dialog, setDialogState] = useState<Dialog | null>(null);
  // Borang baharu bermula tanpa mesej lama.
  const setDialog = (d: Dialog | null) => {
    if (d) setNotice('');
    setDialogWarning(null);
    setDialogState(d);
  };
  const [dialogWarning, setDialogWarning] = useState<
    (DialogWarning & { values: Record<string, string> }) | null
  >(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  // Simpan borang dialog (selepas semakan, atau selepas pengguna meneruskan amaran lembut).
  const submitDialog = (d: Dialog, values: Record<string, string>) => {
    try {
      const payload = d.transform
        ? d.transform(values)
        : Object.fromEntries(Object.entries(values).filter(([, v]) => v !== ''));
      const after = d.after;
      void mutate(d.operation, payload).then((ok) => {
        if (ok) after?.(payload);
        else {
          setPendingMove(null);
          setSessionBlock(null);
        }
      });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Input tidak sah');
    }
  };
  const [drawer, setDrawer] = useState(false);
  const [mobileNavigation, setMobileNavigation] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)');
    const changed = () => {
      setMobileNavigation(media.matches);
      setDrawer(false);
    };
    changed();
    media.addEventListener('change', changed);
    return () => media.removeEventListener('change', changed);
  }, []);
  useEffect(() => {
    if (!drawer || !mobileNavigation) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const controls = () =>
      Array.from(sidebarRef.current?.querySelectorAll<HTMLButtonElement>('button') || []);
    controls()[0]?.focus();
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setDrawer(false);
      } else if (event.key === 'Tab') {
        const items = controls();
        const first = items[0];
        const last = items.slice(-1)[0];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('keydown', close);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [drawer, mobileNavigation]);
  const [selectedSession, setSelectedSession] = useState(
    path.startsWith('sessions/') ? path.split('/')[1] : '',
  );
  // Butang Edit/Rekod di bawah membuka sesi dalam editor di atas: tatal ke editor supaya jelas.
  useEffect(() => {
    if (!selectedSession) return;
    document
      .getElementById('session-editor')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [selectedSession]);
  const [child, setChild] = useState('');
  const [sessionTab, setSessionTab] = useState('today');
  const [tutorBack, setTutorBack] = useState('calendar');
  const [reviewClass, setReviewClass] = useState('');
  const [allowanceTab, setAllowanceTab] = useState('all');
  const [invoiceQuery, setInvoiceQuery] = useState('');
  const deferredInvoiceQuery = useDeferredValue(invoiceQuery);
  const [payDate, setPayDate] = useState(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date()),
  );
  // Selepas sesi dicipta atau dijadual semula, buka sesi baharu itu sebaik data dimuat semula.
  const [pendingMove, setPendingMove] = useState<{ cid: unknown; start: string } | null>(null);
  // Sesi berturut-turut (2–3 sesi satu blok): kehadiran sesi pertama disalin ke sesi lain dalam blok.
  const [sessionBlock, setSessionBlock] = useState<{ cid: unknown; starts: string[] } | null>(null);
  useEffect(() => {
    if (!pendingMove) return;
    const target = (data.class_sessions || []).find(
      (s) =>
        s.class_id === pendingMove.cid &&
        !['cancelled', 'rescheduled'].includes(String(s.status)) &&
        new Date(String(s.starts_at)).getTime() === new Date(pendingMove.start).getTime(),
    );
    if (target) {
      setPendingMove(null);
      setSelectedSession(target.id);
      setPage(`sessions/${target.id}`);
      navigatePath(`sessions/${target.id}`, demo);
    }
  }, [data, pendingMove, demo]);
  // Jadual mingguan dilanjutkan sehingga hujung bulan hadapan; idempoten, cukup sekali sehari
  // bagi setiap peranti dan ditangguhkan sebentar supaya tidak melambatkan paparan awal.
  useEffect(() => {
    if (demo || !['owner', 'admin', 'tutor'].includes(initialRole)) return;
    const todayKey = `aqr.extended.${initialRole}.${staffId || 'staff'}.${klDay(new Date())}`;
    try {
      if (localStorage.getItem(todayKey) === '1') return;
    } catch {
      // Storan pelayar disekat: tetap jalankan sekali untuk muat halaman ini.
    }
    let alive = true;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const r = await apiFetch('/api/mutate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ operation: 'extend_schedule', payload: {} }),
          });
          if (!r.ok || !alive) return;
          try {
            localStorage.setItem(todayKey, '1');
          } catch {
            // Abaikan jika storan pelayar disekat.
          }
          // Tidak perlu muat semula seluruh pangkalan data: sesi akan datang kosong tidak digunakan
          // oleh senarai murid/rekod (tutor sentiasa mencipta kelas pada tarikh sebenar).
        } catch {
          // Lanjutan jadual ialah bantuan; kegagalan tidak menghalang penggunaan lain.
        }
      })();
    }, 1500);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [demo, initialRole, staffId]);
  const [reportCode, setReportCode] = useState<ReportCode>('monthly_teaching');
  const [reportQuery, setReportQuery] = useState('');
  const deferredReportQuery = useDeferredValue(reportQuery);
  const academic = ['owner', 'admin'].includes(role);
  const finance = ['owner', 'admin'].includes(role);
  const activeGuardian = guardianId || 'guardian-0';
  const activeTutor = staffId || 'tutor-0';
  // Demo role previews are scoped locally and never drive server permissions.
  const visible = useMemo(
    () => (demo ? scopeDemo(data, role, activeGuardian, activeTutor) : data),
    [data, demo, role, activeGuardian, activeTutor],
  );
  const all = (table: string) => visible[table] || [];
  // Indeks id → baris bagi setiap jadual (dibina sekali bagi setiap set data) supaya paparan
  // jadual besar tidak mencari secara linear untuk setiap sel.
  const indexes = useMemo(() => ({}) as Record<string, Map<unknown, Row>>, [visible]);
  const byId = (table: string) =>
    (indexes[table] ??= new Map(all(table).map((r) => [r.id, r] as [unknown, Row])));
  const lookup = (table: string, id: unknown, field = 'full_name') =>
    String(byId(table).get(id)?.[field] ?? '—');
  // Indeks hubungan O(1) bagi setiap set data (elak imbasan O(N²) pada setiap ketukan papan kekunci).
  const rel = useMemo(() => {
    const today = klDay(new Date());
    const enrollmentsByStudent = new Map<unknown, Row[]>();
    const activeEnrollmentsByClass = new Map<unknown, Row[]>();
    for (const e of visible.enrollments || []) {
      if (e.status !== 'active') continue;
      const bySt = enrollmentsByStudent.get(e.student_id);
      if (bySt) bySt.push(e);
      else enrollmentsByStudent.set(e.student_id, [e]);
      const byCls = activeEnrollmentsByClass.get(e.class_id);
      if (byCls) byCls.push(e);
      else activeEnrollmentsByClass.set(e.class_id, [e]);
    }
    const activeTutorByClass = new Map<unknown, Row>();
    const activeClassIdsByTutor = new Map<unknown, unknown[]>();
    const staffNameById = new Map<unknown, string>(
      (visible.staff_profiles || []).map((t) => [t.id, String(t.display_name || '—')]),
    );
    const tutorsByClassNames = new Map<unknown, string[]>();
    for (const t of visible.class_tutors || []) {
      if (t.ends_on) continue;
      if (!activeTutorByClass.has(t.class_id)) activeTutorByClass.set(t.class_id, t);
      const tClasses = activeClassIdsByTutor.get(t.staff_id);
      if (tClasses) tClasses.push(t.class_id);
      else activeClassIdsByTutor.set(t.staff_id, [t.class_id]);
      const names = tutorsByClassNames.get(t.class_id);
      const tName = staffNameById.get(t.staff_id) || '—';
      if (names) names.push(tName);
      else tutorsByClassNames.set(t.class_id, [tName]);
    }
    const tutorsByStudent = new Map<unknown, string[]>();
    for (const [sid, list] of enrollmentsByStudent) {
      const names = new Set<string>();
      for (const e of list) {
        for (const tName of tutorsByClassNames.get(e.class_id) || []) names.add(tName);
      }
      if (names.size) tutorsByStudent.set(sid, [...names]);
    }
    const activeSchedulesByClass = new Map<unknown, Row[]>();
    for (const r of visible.class_schedules || []) {
      if (r.effective_to && String(r.effective_to) < today) continue;
      const list = activeSchedulesByClass.get(r.class_id);
      if (list) list.push(r);
      else activeSchedulesByClass.set(r.class_id, [r]);
    }
    for (const list of activeSchedulesByClass.values()) {
      list.sort(
        (a, b) =>
          ((Number(a.day_of_week) + 6) % 7) - ((Number(b.day_of_week) + 6) % 7) ||
          String(a.start_time).localeCompare(String(b.start_time)),
      );
    }
    const studentsById = new Map<unknown, Row>((visible.students || []).map((s) => [s.id, s]));
    const billingGuardianByStudent = new Map<unknown, unknown>();
    const billingKidsByGuardian = new Map<unknown, Row[]>();
    const allStudentIdsByGuardian = new Map<unknown, unknown[]>();
    for (const l of visible.student_guardians || []) {
      const linked = allStudentIdsByGuardian.get(l.guardian_id);
      if (linked) linked.push(l.student_id);
      else allStudentIdsByGuardian.set(l.guardian_id, [l.student_id]);
      if (!l.is_billing_contact) continue;
      if (!billingGuardianByStudent.has(l.student_id))
        billingGuardianByStudent.set(l.student_id, l.guardian_id);
      const st = studentsById.get(l.student_id);
      if (st && st.status !== 'archived') {
        const list = billingKidsByGuardian.get(l.guardian_id);
        if (list) list.push(st);
        else billingKidsByGuardian.set(l.guardian_id, [st]);
      }
    }
    for (const list of billingKidsByGuardian.values()) {
      list.sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)));
    }
    const itemsByInvoice = new Map<unknown, unknown[]>();
    for (const x of visible.invoice_items || []) {
      if (!x.student_id) continue;
      const list = itemsByInvoice.get(x.invoice_id);
      if (list) list.push(x.student_id);
      else itemsByInvoice.set(x.invoice_id, [x.student_id]);
    }
    const verifiedPayIds = new Set<unknown>(
      (visible.payments || []).filter((p) => p.status === 'verified').map((p) => p.id),
    );
    const paidByInvoice = new Map<unknown, number>();
    for (const a of visible.payment_allocations || []) {
      if (!verifiedPayIds.has(a.payment_id)) continue;
      paidByInvoice.set(
        a.invoice_id,
        (paidByInvoice.get(a.invoice_id) || 0) + Number(a.amount_sen),
      );
    }
    const invoiceBalanceMap = new Map<
      unknown,
      { invoiced: number; paid: number; outstanding: number }
    >();
    for (const inv of visible.invoices || []) {
      const invoiced = Number(inv.total_sen || 0);
      const paid = paidByInvoice.get(inv.id) || 0;
      invoiceBalanceMap.set(inv.id, {
        invoiced,
        paid,
        outstanding: Math.max(0, invoiced - paid),
      });
    }
    const attendanceBySession = new Map<unknown, Row[]>();
    for (const a of visible.attendance || []) {
      const list = attendanceBySession.get(a.session_id);
      if (list) list.push(a);
      else attendanceBySession.set(a.session_id, [a]);
    }
    const commentBySession = new Map<unknown, string>();
    for (const c of visible.generated_parent_comments || []) {
      if (c.status !== 'retracted' && !commentBySession.has(c.session_id)) {
        commentBySession.set(c.session_id, String(c.text || '—'));
      }
    }
    const latestFrom = (rows: Row[], keyField: 'class_id' | 'staff_id') => {
      const map = new Map<unknown, Row>();
      for (const r of rows) {
        const eff = String(r.effective_from || '');
        if (eff > today) continue;
        const key = r[keyField];
        const cur = map.get(key);
        if (
          !cur ||
          eff > String(cur.effective_from || '') ||
          (eff === String(cur.effective_from || '') &&
            String(r.created_at || '') > String(cur.created_at || ''))
        ) {
          map.set(key, r);
        }
      }
      return map;
    };
    const latestClassRateByClass = latestFrom(visible.class_rate_overrides || [], 'class_id');
    const latestTutorRateByTutor = latestFrom(visible.tutor_rate_overrides || [], 'staff_id');
    const tutorPaymentsByKey = new Map<string, Row[]>();
    for (const p of visible.tutor_month_payments || []) {
      const key = `${String(p.staff_id)}\0${String(p.period)}`;
      const list = tutorPaymentsByKey.get(key);
      if (list) list.push(p);
      else tutorPaymentsByKey.set(key, [p]);
    }
    for (const list of tutorPaymentsByKey.values()) {
      list.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    }
    return {
      enrollmentsByStudent,
      activeEnrollmentsByClass,
      activeTutorByClass,
      activeClassIdsByTutor,
      tutorsByStudent,
      activeSchedulesByClass,
      billingGuardianByStudent,
      billingKidsByGuardian,
      allStudentIdsByGuardian,
      itemsByInvoice,
      invoiceBalanceMap,
      attendanceBySession,
      commentBySession,
      latestClassRateByClass,
      latestTutorRateByTutor,
      tutorPaymentsByKey,
    };
  }, [visible]);
  const options = (table: string, field = 'full_name'): [string, string][] =>
    all(table)
      .filter((r) => table !== 'staff_profiles' || r.role === 'tutor')
      .map((r) => [r.id, String(r[field])]);
  const go = (p: string) => {
    // Selepas Simpan, tutor kembali ke halaman asal (senarai murid, senarai kelas atau Semua kelas).
    if (p.startsWith('sessions/') && !page.startsWith('sessions/'))
      setTutorBack(page.startsWith('calendar') ? page : 'calendar');
    setPage(p);
    setDrawer(false);
    setNotifOpen(false);
    setSearch('');
    setNotice('');
    if (p.startsWith('sessions/')) setSelectedSession(p.split('/')[1]);
    navigatePath(p, demo);
  };
  // Notifikasi admin: senarai tutor yang sudah menekan Selesai (terkini di atas).
  // Bilangan sesi dikira terus daripada rekod sesi semasa supaya sentiasa selari dengan Elaun tutor.
  const closureNotifications = useMemo(() => {
    if (!['owner', 'admin'].includes(role)) return [];
    const paidKeys = new Set(
      (visible.tutor_month_payments || [])
        .filter((p) => p.status === 'paid')
        .map((p) => `${String(p.staff_id)}\0${String(p.period)}`),
    );
    const staffMap = new Map(
      (visible.staff_profiles || []).map((t) => [t.id, String(t.display_name)]),
    );
    const livePayableCount = new Map<string, number>();
    for (const s of visible.class_sessions || []) {
      if (s.status !== 'completed') continue;
      const marks = rel.attendanceBySession.get(s.id) || [];
      if (!marks.some((a) => countsTowardQuota(a.status))) continue;
      const key = `${String(s.tutor_id)}\0${klDay(String(s.starts_at)).slice(0, 7)}`;
      livePayableCount.set(key, (livePayableCount.get(key) || 0) + 1);
    }
    return [...(visible.tutor_month_closures || [])]
      .sort((a, b) => String(b.closed_at ?? '').localeCompare(String(a.closed_at ?? '')))
      .map((c) => {
        const key = `${String(c.staff_id)}\0${String(c.period)}`;
        return {
          id: String(c.id),
          staffId: String(c.staff_id),
          tutorName: staffMap.get(String(c.staff_id)) ?? '—',
          period: String(c.period),
          sessions: livePayableCount.get(key) ?? Number(c.sessions || 0),
          closedAt: String(c.closed_at || ''),
          paid: paidKeys.has(key),
        };
      });
  }, [visible, role, rel.attendanceBySession]);
  const seenClosureSet = useMemo(() => new Set(seenClosures), [seenClosures]);
  const unreadClosures = useMemo(
    () => closureNotifications.filter((n) => !seenClosureSet.has(n.id)),
    [closureNotifications, seenClosureSet],
  );
  const unpaidClosures = useMemo(
    () => closureNotifications.filter((n) => !n.paid).length,
    [closureNotifications],
  );
  const toggleNotifications = () => {
    if (!notifOpen) {
      const currentUnread = unreadClosures.map((n) => n.id);
      setFreshNotifIds(new Set(currentUnread));
      if (currentUnread.length) {
        const merged = [...new Set([...seenClosures, ...currentUnread])];
        setSeenClosures(merged);
        if (!demo) {
          try {
            localStorage.setItem('aqr.seenClosures', JSON.stringify(merged));
          } catch {
            // Abaikan jika storan disekat.
          }
        }
      }
    }
    setNotifOpen((v) => !v);
  };
  const navigation = nav.filter(
    ([p]) =>
      p === 'dashboard' ||
      p === 'settings' ||
      // Pentadbir tidak memerlukan menu Sesi & kehadiran (menyerabutkan); sesi dibuka dari profil.
      (academic && ['students', 'guardians', 'tutors', 'classes', 'reports'].includes(p)) ||
      (finance && ['finance', 'allowance', 'reports'].includes(p)) ||
      (role === 'tutor' && ['students', 'calendar', 'allowance', 'reports'].includes(p)) ||
      (role === 'guardian' && ['parent', 'reports'].includes(p)) ||
      (demo && role === 'owner' && p === 'parent'),
  );
  const section = page.split('/')[0];
  // Muat semula senyap: tindakan tutor (Selesai, rekod sesi) tidak sampai ke skrin admin sehingga
  // data dimuat semula. Ambil data terkini apabila tab kembali aktif atau admin membuka Utama/Elaun,
  // paling kerap sekali seminit, dan tidak semasa menyimpan atau borang sedang dibuka.
  const lastLoadAt = useRef(Date.now());
  const quietRefresh = useRef<() => void>(() => {});
  quietRefresh.current = () => {
    if (demo || busy || dialog || Date.now() - lastLoadAt.current < 60_000) return;
    lastLoadAt.current = Date.now();
    void apiFetch('/api/data', { cache: 'no-store' })
      .then(async (r) => (r.ok ? setData((await r.json()) as Dataset) : undefined))
      .catch(() => undefined);
  };
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') quietRefresh.current();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);
  useEffect(() => {
    if (['dashboard', 'allowance'].includes(section)) quietRefresh.current();
  }, [section]);
  // Kotak "Cari rekod" hanya dipaparkan pada senarai yang benar-benar ditapis olehnya (laporan,
  // invois dan penghantaran mempunyai carian sendiri).
  const searchable =
    (!page.split('/')[1] || page === 'calendar/semua') &&
    ['students', 'guardians', 'tutors', 'classes', 'calendar', 'finance', 'allowance'].includes(
      section,
    );
  const allowed = navigation.map((n) => n[0] as string);
  const groups = menu
    .map(([id, label, Icon, members]) => {
      const visibleMembers = (members as readonly string[]).filter((m) => allowed.includes(m));
      // Kumpulan berahli tunggal mengambil nama dan ikon halaman itu sendiri.
      const single =
        visibleMembers.length === 1 ? nav.find((n) => n[0] === visibleMembers[0]) : undefined;
      return {
        id,
        label: single ? single[1] : label,
        Icon: single ? single[2] : Icon,
        members: visibleMembers,
      };
    })
    .filter((g) => g.members.length);
  const group = groups.find((g) => g.members.includes(section));
  const title =
    nav.find((n) => n[0] === section)?.[1] ??
    (section === 'sessions' ? 'Rekod sesi' : 'Halaman tidak ditemui');
  const allowedPage =
    navigation.some((n) => n[0] === section) ||
    (section === 'sessions' && (academic || role === 'tutor'));
  // Carian umum: padan teks yang dipaparkan sahaja (bukan ID dalaman atau rujukan *_id).
  // Taipan dalam kotak carian kekal lancar: penapisan senarai besar ditangguhkan sedikit.
  const deferredSearch = useDeferredValue(search);
  const matches = (row: Row) => {
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return true;
    const values = Object.entries(row)
      .filter(([k, v]) => k !== 'id' && !k.endsWith('_id') && typeof v === 'string')
      .map(([k, v]) => [k, (v as string).toLowerCase()] as const);
    // 1) Padanan tepat frasa penuh dalam mana-mana medan.
    if (values.some(([, v]) => v.includes(q))) return true;
    // 2) Padanan gabung berbilang medan (contoh: "hariz luqman" = tutor + murid),
    //    mengabaikan medan tarikh/masa supaya angka seperti "01" tidak terpadan dengan tarikh.
    const parts = q.split(/\s+/).filter(Boolean);
    if (parts.length < 2) return false;
    const nonDateText = values
      .filter(([k, v]) => !/(date|at|on|from|to|period)$/.test(k) && !/^\d{4}-\d{2}-\d{2}/.test(v))
      .map(([, v]) => v)
      .join(' ');
    return parts.every((part) => nonDateText.includes(part));
  };
  async function mutate(operation: string, payload: Record<string, unknown>) {
    setBusy(true);
    setNotice('');
    try {
      if (demo) {
        const next = structuredClone(demoData.current);
        const id = `demo-${crypto.randomUUID()}`;
        // Kunci bulan (sama seperti pencetus DB): sesi direkod dalam bulan yang sudah Selesai.
        if (['assessment', 'void_session', 'move_session', 'extra_session'].includes(operation)) {
          const sess = next.class_sessions.find((x) => x.id === payload.sid);
          const recorded = next.attendance.some((a) => a.session_id === payload.sid);
          const target =
            operation === 'move_session' && sess
              ? { ...sess, starts_at: payload.new_start }
              : undefined;
          if (
            sess &&
            (operation === 'assessment' || recorded) &&
            (sessionLocked(next, sess) || (target && sessionLocked(next, target)))
          )
            throw new Error(
              'Rekod bulan ini sudah dikunci kerana tutor telah menekan Selesai. Minta admin Buka semula untuk membuat pembetulan.',
            );
        }
        const table: Record<string, string> = {
          student: 'students',
          guardian: 'guardians',
          link: 'student_guardians',
          class: 'classes',
          enrollment: 'enrollments',
          assignment: 'class_tutors',
          schedule: 'class_schedules',
          program: 'programs',
          unit: 'curriculum_units',
          fee_plan: 'fee_plans',
          fee_assignment: 'fee_assignments',
          assessment_option: 'assessment_options',
        };
        if (table[operation])
          next[table[operation]].push({ id, ...payload, status: 'active', active: true });
        else if (operation === 'generate_session_invoices')
          demoInvoices(next, String(payload.billing_period), id);
        else if (operation === 'guardian_invoice')
          demoInvoices(next, String(payload.billing_period), id, [payload.guardian]);
        else if (operation === 'family_payment') demoFamilyPayment(next, payload, id);
        else if (operation === 'edit_family_payment') demoEditFamilyPayment(next, payload, id);
        else if (operation === 'month_package') {
          const period = String(payload.billing_period);
          next.monthly_student_reports ||= [];
          for (const st of next.students.filter((x) => x.status !== 'archived')) {
            const old = next.monthly_student_reports.find(
              (r) => r.student_id === st.id && r.period === period,
            );
            if (old?.status === 'approved') continue;
            const row = {
              id: old?.id || `demo-report-${st.id}-${period}`,
              student_id: st.id,
              period,
              status: 'draft',
              snapshot: demoSnapshot(next, st, period),
            };
            if (old) Object.assign(old, row);
            else next.monthly_student_reports.push(row);
          }
          demoInvoices(next, period, id);
        } else if (operation === 'save_payment_details') {
          next.tutor_payment_details = [
            ...(next.tutor_payment_details || []).filter((x) => x.staff_id !== payload.staff_id),
            { id, ...payload },
          ];
        } else if (operation === 'remove_tutor') {
          const sid = payload.staff_id;
          next.staff_profiles.find((x) => x.id === sid)!.active = false;
          const today = new Date().toISOString().slice(0, 10);
          next.class_tutors
            .filter((t) => t.staff_id === sid && !t.ends_on)
            .forEach((t) => (t.ends_on = today));
          next.class_sessions
            .filter(
              (x) =>
                x.tutor_id === sid &&
                x.status === 'scheduled' &&
                new Date(String(x.starts_at)) > new Date(),
            )
            .forEach((x) => (x.status = 'cancelled'));
        } else if (operation === 'move_session') {
          const sess = next.class_sessions.find((x) => x.id === payload.sid)!;
          const length = payload.new_minutes
            ? Number(payload.new_minutes) * 60000
            : new Date(String(sess.ends_at)).getTime() - new Date(String(sess.starts_at)).getTime();
          const start = new Date(String(payload.new_start));
          sess.starts_at = start.toISOString();
          sess.ends_at = new Date(start.getTime() + length).toISOString();
        } else if (operation === 'void_session') {
          const sess = next.class_sessions.find((x) => x.id === payload.sid)!;
          const local = new Date(new Date(String(sess.starts_at)).getTime() + 8 * 3600000);
          const slot = next.class_schedules.some(
            (r) =>
              r.class_id === sess.class_id &&
              Number(r.day_of_week) === local.getUTCDay() &&
              String(r.start_time).slice(0, 5) === local.toISOString().slice(11, 16),
          );
          sess.status = slot ? 'scheduled' : 'cancelled';
          next.attendance = next.attendance.filter((a) => a.session_id !== payload.sid);
          next.generated_parent_comments
            .filter((c) => c.session_id === payload.sid)
            .forEach((c) => (c.status = 'retracted'));
        } else if (operation === 'change_session') {
          const old = next.class_sessions.find((x) => x.id === payload.sid)!;
          old.status = payload.new_status;
          if (payload.new_status === 'rescheduled') {
            const start = new Date(String(payload.new_start));
            const minutes =
              (new Date(String(old.ends_at)).getTime() -
                new Date(String(old.starts_at)).getTime()) /
              60000;
            next.class_sessions.push({
              ...old,
              id,
              status: 'scheduled',
              starts_at: start.toISOString(),
              ends_at: new Date(start.getTime() + minutes * 60000).toISOString(),
            });
          }
        } else if (operation === 'tutor_enrol') {
          const studentId = `${id}-student`;
          const program = next.programs.find((x) => x.id === payload.program_id)!;
          // Admin mendaftar bagi pihak tutor yang dipilih; tutor mendaftar untuk diri sendiri.
          const tutorId = payload.tutor_id || activeTutor;
          if (academic && !payload.tutor_id) throw new Error('Pilih tutor');
          next.students.push({ id: studentId, full_name: payload.student_name, status: 'active' });
          next.classes.push({
            id,
            program_id: program.id,
            name: `${payload.student_name} · ${program.name}`,
            mode: 'one_to_one',
            delivery: 'online',
            max_capacity: 1,
            active: true,
            flexible: !!payload.flexible,
            sessions_per_month: payload.sessions_per_month ?? null,
          });
          const today = new Date().toISOString().slice(0, 10);
          next.class_tutors.push({
            id: `${id}-tutor`,
            class_id: id,
            staff_id: tutorId,
            starts_on: today,
          });
          next.enrollments.push({
            id: `${id}-enrollment`,
            student_id: studentId,
            class_id: id,
            status: 'active',
            starts_on: today,
          });
          (payload.slots as { day: number; time: string }[]).forEach((slot, k) =>
            next.class_schedules.push({
              id: `${id}-rule-${k}`,
              class_id: id,
              day_of_week: slot.day,
              start_time: `${slot.time}:00`,
              duration_minutes: payload.minutes,
              effective_from: payload.start_date || today,
              effective_to: payload.end_date,
            }),
          );
          // Demo: jana empat minggu sesi daripada slot mingguan (kecuali jadual fleksibel).
          for (const slot of payload.flexible
            ? []
            : (payload.slots as { day: number; time: string }[]))
            for (let d = 0; d < 42; d++) {
              const day = new Date(Date.parse(String(payload.start_date || today)) + d * 86400000);
              if (day.getDay() !== slot.day) continue;
              const start = new Date(`${day.toISOString().slice(0, 10)}T${slot.time}:00+08:00`);
              next.class_sessions.push({
                id: `${id}-${slot.day}-${d}`,
                class_id: id,
                tutor_id: tutorId,
                starts_at: start.toISOString(),
                ends_at: new Date(start.getTime() + Number(payload.minutes) * 60000).toISOString(),
                status: 'scheduled',
                review_status: 'reported',
              });
            }
          demoGuardian(next, studentId, payload.guardian_name, payload.guardian_phone);
        } else if (operation === 'save_guardian') {
          demoGuardian(next, payload.student_id, payload.guardian_name, payload.guardian_phone);
        } else if (operation === 'remove_student') {
          const sid = payload.student_id;
          next.enrollments
            .filter((e) => e.student_id === sid && e.status === 'active')
            .forEach((e) => {
              e.status = 'withdrawn';
              next.class_sessions
                .filter(
                  (x) =>
                    x.class_id === e.class_id &&
                    x.status === 'scheduled' &&
                    new Date(String(x.starts_at)) > new Date(),
                )
                .forEach((x) => (x.status = 'cancelled'));
            });
          next.students.find((x) => x.id === sid)!.status = 'archived';
        } else if (operation === 'tutor_add_student' || operation === 'add_program') {
          const studentId =
            operation === 'add_program' ? String(payload.student_id) : `${id}-student`;
          if (operation === 'tutor_add_student')
            next.students.push({
              id: studentId,
              full_name: payload.student_name,
              status: 'active',
            });
          const student = next.students.find((x) => x.id === studentId)!;
          const program = next.programs.find((x) => x.id === payload.program_id)!;
          next.classes.push({
            id,
            program_id: program.id,
            name: `${student.full_name} · ${program.name}`,
            mode: 'one_to_one',
            delivery: 'online',
            max_capacity: 1,
            active: true,
          });
          next.class_tutors.push({
            id: `${id}-tutor`,
            class_id: id,
            staff_id: payload.tutor_id || activeTutor,
            starts_on: new Date().toISOString().slice(0, 10),
          });
          next.enrollments.push({
            id: `${id}-enrollment`,
            student_id: studentId,
            class_id: id,
            status: 'active',
            starts_on: new Date().toISOString().slice(0, 10),
          });
        } else if (operation === 'change_program') {
          // Sama seperti change_student_program: tanpa tarikh atau tiada kehadiran sebelum tarikh →
          // betulkan di tempatnya; jika tidak, kelas baharu mulai tarikh itu dan rekod lama kekal.
          const cls = next.classes.find((c) => c.id === payload.cid)!;
          const enr = next.enrollments.find(
            (e) => e.class_id === payload.cid && e.status === 'active',
          )!;
          const program = next.programs.find((x) => x.id === payload.new_program)!;
          if (cls.program_id === program.id)
            throw new Error('Program baharu sama dengan program semasa');
          const name = `${next.students.find((x) => x.id === enr.student_id)!.full_name} · ${program.name}`;
          const from = payload.from_date ? String(payload.from_date) : '';
          const inClass = (s: Row | undefined) => s?.class_id === cls.id;
          const history =
            from &&
            next.attendance.some((a) => {
              const s = next.class_sessions.find((x) => x.id === a.session_id);
              return inClass(s) && klDay(String(s!.starts_at)) < from;
            });
          if (!history) {
            cls.program_id = program.id;
            cls.name = name;
          } else {
            const before = new Date(Date.parse(from) - 86400000).toISOString().slice(0, 10);
            next.classes.push({ ...cls, id, program_id: program.id, name });
            cls.active = false;
            const tutor = next.class_tutors.find((t) => t.class_id === cls.id && !t.ends_on);
            next.class_tutors.push({
              id: `${id}-tutor`,
              class_id: id,
              staff_id: tutor?.staff_id || activeTutor,
              starts_on: from,
            });
            next.class_schedules
              .filter(
                (r) => r.class_id === cls.id && (!r.effective_to || String(r.effective_to) >= from),
              )
              .forEach((r, k) =>
                next.class_schedules.push({
                  ...r,
                  id: `${id}-rule-${k}`,
                  class_id: id,
                  effective_from: String(r.effective_from) > from ? r.effective_from : from,
                }),
              );
            next.class_schedules = next.class_schedules.filter(
              (r) => !(r.class_id === cls.id && String(r.effective_from) >= from),
            );
            next.class_schedules
              .filter(
                (r) => r.class_id === cls.id && (!r.effective_to || String(r.effective_to) >= from),
              )
              .forEach((r) => (r.effective_to = before));
            (next.class_rate_overrides || [])
              .filter((o) => o.class_id === cls.id)
              .forEach((o) =>
                next.class_rate_overrides.push({ ...o, id: `${o.id}-${id}`, class_id: id }),
              );
            next.class_sessions
              .filter((s) => inClass(s) && klDay(String(s.starts_at)) >= from)
              .forEach((s) => (s.class_id = id));
            enr.status = 'completed';
            next.enrollments.push({
              id: `${id}-enrollment`,
              student_id: enr.student_id,
              class_id: id,
              status: 'active',
              starts_on: from,
            });
          }
        } else if (operation === 'remove_program') {
          const enr = next.enrollments.find(
            (e) => e.class_id === payload.cid && e.status === 'active',
          )!;
          if (
            !next.enrollments.some(
              (e) =>
                e.student_id === enr.student_id &&
                e.status === 'active' &&
                e.class_id !== payload.cid,
            )
          )
            throw new Error(
              'Ini satu-satunya program murid. Guna Tukar program, atau Padam murid jika murid berhenti.',
            );
          enr.status = 'withdrawn';
          next.classes.find((c) => c.id === payload.cid)!.active = false;
          next.class_sessions
            .filter(
              (s) =>
                s.class_id === payload.cid &&
                s.status === 'scheduled' &&
                !next.attendance.some((a) => a.session_id === s.id),
            )
            .forEach((s) => (s.status = 'cancelled'));
        } else if (operation === 'tutor_class') {
          next.classes.push({
            id,
            program_id: payload.program_id,
            name: payload.class_name,
            mode: payload.class_mode,
            delivery: payload.class_delivery,
            max_capacity: payload.capacity,
            venue: payload.class_venue,
            active: true,
          });
          next.class_tutors.push({
            id: `${id}-tutor`,
            class_id: id,
            staff_id: activeTutor,
            starts_on: new Date().toISOString().slice(0, 10),
          });
        } else if (operation === 'tutor_student') {
          next.students.push({ id, full_name: payload.student_name, status: 'active' });
          next.enrollments.push({
            id: `${id}-enrollment`,
            student_id: id,
            class_id: payload.cid,
            status: 'active',
            starts_on: new Date().toISOString().slice(0, 10),
          });
        } else if (operation === 'assessment') {
          // Kuota sesi sebulan (sama seperti pencetus DB): rekod murid yang sama disimpan semula dibenarkan.
          const already = next.attendance.some(
            (a) =>
              a.session_id === payload.sid &&
              ['present', 'late', 'makeup', 'absent'].includes(String(a.status)),
          );
          const over = already
            ? null
            : quotaProblem(next, payload.sid, String(payload.attendance_status));
          if (over) throw new Error(over);
          const sess = next.class_sessions.find((s) => s.id === payload.sid)!;
          const cls = next.classes.find((c) => c.id === sess.class_id)!;
          const program = next.programs.find((p) => p.id === cls.program_id)!;
          const subject = next.subjects.find((s) => s.id === program.subject_id)!;
          const comment = generateComment(
            String(subject.slug),
            String(payload.attendance_status),
            payload.selected as Assessment,
            next.assessment_options.filter((o) => o.subject_id === subject.id),
          );
          next.attendance = next.attendance.filter(
            (a) => !(a.session_id === payload.sid && a.student_id === payload.student),
          );
          const sel = payload.selected as Assessment;
          const attended = ['present', 'late', 'makeup'].includes(
            String(payload.attendance_status),
          );
          if (attended && sel.reading && hasReading(sel.reading)) {
            const problem = readingProblem(sel.reading);
            if (problem) throw new Error(problem);
          }
          next.attendance.push({
            id,
            session_id: payload.sid,
            student_id: payload.student,
            status: payload.attendance_status,
            reading: attended && hasReading(sel.reading) ? sel.reading : null,
          });
          if (payload.publish)
            next.generated_parent_comments
              .filter(
                (c) =>
                  c.session_id === payload.sid &&
                  c.student_id === payload.student &&
                  c.status === 'published',
              )
              .forEach((c) => {
                c.status = 'retracted';
              });
          next.generated_parent_comments.push({
            id,
            session_id: payload.sid,
            student_id: payload.student,
            selections: payload.selected,
            text: comment,
            status: payload.publish ? 'published' : 'draft',
            template_version: '1',
            created_at: sess.starts_at,
          });
          sess.status = 'completed';
          if (attended && sel.topic) sess.topic = sel.topic;
        } else if (
          operation === 'session' &&
          next.class_sessions.some(
            (x) =>
              x.class_id === payload.cid &&
              new Date(String(x.starts_at)).getTime() ===
                new Date(String(payload.start_time)).getTime(),
          )
        ) {
          const old = next.class_sessions.find(
            (x) =>
              x.class_id === payload.cid &&
              new Date(String(x.starts_at)).getTime() ===
                new Date(String(payload.start_time)).getTime(),
          )!;
          if (['cancelled', 'rescheduled'].includes(String(old.status))) old.status = 'scheduled';
        } else if (operation === 'session')
          next.class_sessions.push({
            id,
            class_id: payload.cid,
            tutor_id: payload.tid,
            starts_at: payload.start_time,
            ends_at: new Date(
              new Date(String(payload.start_time)).getTime() + Number(payload.minutes) * 60000,
            ).toISOString(),
            topic: payload.lesson_topic,
            status: 'scheduled',
            review_status: 'reported',
          });
        else if (operation === 'rate') {
          next.tutor_allowance_rates
            .filter(
              (r) =>
                r.program_code === payload.program &&
                r.duration_minutes === payload.minutes &&
                !r.effective_to,
            )
            .forEach((r) => {
              if (String(r.effective_from) >= String(payload.effective))
                throw new Error('Tarikh kadar baharu mesti selepas versi sedia ada');
              r.effective_to = new Date(new Date(String(payload.effective)).getTime() - 86400000)
                .toISOString()
                .slice(0, 10);
            });
          next.tutor_allowance_rates.push({
            id,
            program_code: payload.program,
            duration_minutes: payload.minutes,
            amount_sen: payload.amount,
            effective_from: payload.effective,
            source: payload.provenance,
          });
        } else if (operation === 'review') {
          const s = next.class_sessions.find((s) => s.id === payload.sid)!;
          if (s.status !== 'completed') throw new Error('Sesi belum selesai');
          if (payload.approve) {
            if (s.review_status !== 'verified' || s.verified_by === 'demo-owner')
              throw new Error('Penyemak dan pelulus mesti berlainan');
            s.review_status = 'approved';
            s.approved_by = 'demo-owner';
            const e = next.tutor_allowance_entries.find((e) => e.session_id === s.id)!;
            e.status = 'approved';
            e.approved_by = 'demo-owner';
          } else {
            const cls = next.classes.find((c) => c.id === s.class_id)!;
            const program = next.programs.find((p) => p.id === cls.program_id)!;
            const rate = findRate(
              next.tutor_allowance_rates as unknown as Rate[],
              String(program.code),
              (new Date(String(s.ends_at)).getTime() - new Date(String(s.starts_at)).getTime()) /
                60000,
              String(s.starts_at).slice(0, 10),
            );
            s.review_status = 'verified';
            s.verified_by = 'demo-finance';
            next.tutor_allowance_entries.push({
              id,
              session_id: s.id,
              tutor_id: s.tutor_id,
              rate_snapshot_sen: rate.amount_sen,
              amount_sen: rate.amount_sen,
              status: 'verified',
              verified_by: 'demo-finance',
            });
          }
        } else if (operation === 'invoice') {
          const items = payload.items as Record<string, unknown>[];
          const total = items.reduce(
            (n, i) =>
              n + Number(i.quantity) * Number(i.unit_price_sen) - Number(i.discount_sen || 0),
            0,
          );
          next.invoices.push({
            id,
            number: `DEMO-${next.invoices.length + 1}`,
            guardian_id: payload.guardian,
            total_sen: total,
            period: payload.billing_period,
            due_on: payload.due,
            status: 'issued',
          });
          items.forEach((i, k) =>
            next.invoice_items.push({ id: `${id}-${k}`, ...i, invoice_id: id }),
          );
        } else if (operation === 'payment')
          next.payments.push({
            id,
            guardian_id: payload.guardian,
            amount_sen: payload.amount,
            paid_on: `${month}-10`,
            status: 'pending_verification',
            method: payload.payment_method,
            reference: payload.payment_ref,
          });
        else if (operation === 'verify') {
          const p = next.payments.find((p) => p.id === payload.pid)!;
          const i = next.invoices.find((i) => i.id === payload.inv)!;
          const balance = invoiceBalance(i, next.payments, next.payment_allocations);
          if (
            p.guardian_id !== i.guardian_id ||
            Number(payload.allocation) > Number(p.amount_sen) ||
            Number(payload.allocation) > balance.outstanding ||
            p.status !== 'pending_verification'
          )
            throw new Error('Amaun, penjaga atau status tidak sah');
          p.status = 'verified';
          next.payment_allocations.push({
            id,
            payment_id: p.id,
            invoice_id: i.id,
            amount_sen: payload.allocation,
          });
          i.status = Number(payload.allocation) === balance.outstanding ? 'paid' : 'partially_paid';
        } else if (operation === 'reverse') {
          const p = next.payments.find((p) => p.id === payload.pid)!;
          p.status = 'reversed';
          p.reversal_reason = payload.reason;
        } else if (operation === 'reject') {
          const p = next.payments.find((p) => p.id === payload.pid)!;
          if (p.status !== 'pending_verification') throw new Error('Bayaran bukan dalam semakan');
          p.status = 'rejected';
        } else if (operation === 'adjustment') {
          next.tutor_adjustments.push({
            id,
            entry_id: payload.entry,
            amount_sen: payload.amount,
            reason: payload.reason,
            maker_id: 'demo-finance',
          });
        } else if (operation === 'archive')
          next.students.find((s) => s.id === payload.id)!.status = 'archived';
        else if (operation === 'settings') Object.assign(next.organizations[0], payload);
        else if (operation === 'payout') {
          if (payload.action === 'create') {
            if (next.tutor_payout_batches.some((b) => b.period === payload.billing_period))
              throw new Error('Kelompok bulan ini sudah wujud');
            const entries = next.tutor_allowance_entries.filter(
              (e) =>
                e.status === 'approved' &&
                !e.batch_id &&
                next.class_sessions.some(
                  (s) =>
                    s.id === e.session_id &&
                    String(s.starts_at).startsWith(String(payload.billing_period)),
                ),
            );
            if (!entries.length) throw new Error('Tiada sesi diluluskan');
            next.tutor_payout_batches.push({
              id,
              period: payload.billing_period,
              status: 'review',
              total_sen: entries.reduce((n, e) => n + Number(e.amount_sen), 0),
            });
            entries.forEach((e) => (e.batch_id = id));
          } else {
            const b = next.tutor_payout_batches.find((b) => b.id === payload.batch)!;
            b.status = payload.action === 'approve' ? 'approved' : 'paid';
            if (payload.action === 'pay') {
              b.reference = payload.payment_ref;
              next.tutor_allowance_entries
                .filter((e) => e.batch_id === b.id)
                .forEach((e) => (e.status = 'paid'));
            }
          }
        } else if (operation === 'save_tutor_remark') {
          const text = String(payload.remark || '').trim();
          next.monthly_tutor_remarks = (next.monthly_tutor_remarks || []).filter(
            (r) => !(r.student_id === payload.student_id && r.period === payload.period),
          );
          if (text)
            next.monthly_tutor_remarks.push({
              id,
              student_id: payload.student_id,
              period: payload.period,
              remark: text,
              updated_at: new Date().toISOString(),
            });
        } else if (operation === 'update_student') {
          const st = next.students.find((x) => x.id === payload.student_id)!;
          const old = String(st.full_name);
          st.full_name = payload.full_name;
          const mine = next.enrollments
            .filter((e) => e.student_id === st.id)
            .map((e) => e.class_id);
          next.classes
            .filter((c) => mine.includes(c.id) && String(c.name).startsWith(`${old} · `))
            .forEach(
              (c) => (c.name = `${String(payload.full_name)}${String(c.name).slice(old.length)}`),
            );
        } else if (operation === 'update_schedule') {
          const cid = payload.cid;
          const eff = String(payload.effective_from);
          const hhmm = (iso: string) => {
            const d = new Date(Date.parse(iso) + 8 * 3600000);
            return {
              dow: d.getUTCDay(),
              time: `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`,
            };
          };
          const oldRules = next.class_schedules.filter(
            (r) => r.class_id === cid && (!r.effective_to || String(r.effective_to) >= eff),
          );
          // Buang slot berjadual lama yang belum direkod; sesi direkod dan tambahan kekal.
          next.class_sessions = next.class_sessions.filter((x) => {
            if (x.class_id !== cid || x.status !== 'scheduled') return true;
            if (klDate(String(x.starts_at)) < eff) return true;
            if (next.attendance.some((a) => a.session_id === x.id)) return true;
            const at = hhmm(String(x.starts_at));
            return !oldRules.some(
              (r) =>
                Number(r.day_of_week) === at.dow && String(r.start_time).slice(0, 5) === at.time,
            );
          });
          const dayBefore = new Date(Date.parse(`${eff}T00:00:00Z`) - 86400000)
            .toISOString()
            .slice(0, 10);
          next.class_schedules = next.class_schedules.filter(
            (r) => !(r.class_id === cid && String(r.effective_from) >= eff),
          );
          next.class_schedules
            .filter((r) => r.class_id === cid && (!r.effective_to || String(r.effective_to) >= eff))
            .forEach((r) => (r.effective_to = dayBefore));
          const tutorId =
            next.class_tutors.find((t) => t.class_id === cid && !t.ends_on)?.staff_id ||
            activeTutor;
          const cls = next.classes.find((c) => c.id === cid);
          if (cls && payload.flexible !== null && payload.flexible !== undefined)
            cls.flexible = !!payload.flexible;
          if (cls && payload.sessions_per_month)
            cls.sessions_per_month = payload.sessions_per_month;
          (payload.slots as { day: number; time: string }[]).forEach((slot, k) => {
            next.class_schedules.push({
              id: `${id}-rule-${k}`,
              class_id: cid,
              day_of_week: slot.day,
              start_time: `${slot.time}:00`,
              duration_minutes: payload.minutes,
              effective_from: eff,
              effective_to: payload.end_date,
            });
            // Jadual fleksibel: slot disimpan sebagai masa pilihan sahaja; tiada sesi dijana.
            for (let d = 0; d < (cls?.flexible ? 0 : 42); d++) {
              const day = new Date(Date.parse(`${eff}T00:00:00Z`) + d * 86400000);
              const iso = day.toISOString().slice(0, 10);
              if (day.getUTCDay() !== slot.day || iso > String(payload.end_date)) continue;
              const start = new Date(`${iso}T${slot.time}:00+08:00`);
              if (
                next.class_sessions.some(
                  (x) => x.class_id === cid && Date.parse(String(x.starts_at)) === start.getTime(),
                )
              )
                continue;
              next.class_sessions.push({
                id: `${id}-${slot.day}-${d}`,
                class_id: cid,
                tutor_id: tutorId,
                starts_at: start.toISOString(),
                ends_at: new Date(start.getTime() + Number(payload.minutes) * 60000).toISOString(),
                status: 'scheduled',
                review_status: 'reported',
              });
            }
          });
        } else if (operation === 'transfer_class') {
          // Tamatkan tugasan tutor lama, tambah tugasan baharu, pindah sesi berjadual belum direkod.
          const cid = payload.cid;
          const eff = String(payload.effective_from);
          const dayBefore = new Date(Date.parse(`${eff}T00:00:00Z`) - 86400000)
            .toISOString()
            .slice(0, 10);
          next.class_tutors
            .filter((t) => t.class_id === cid && !t.ends_on)
            .forEach((t) => (t.ends_on = dayBefore));
          next.class_tutors.push({
            id: `${id}-tutor`,
            class_id: cid,
            staff_id: payload.new_tutor,
            starts_on: eff,
          });
          next.class_sessions
            .filter(
              (x) =>
                x.class_id === cid &&
                x.status === 'scheduled' &&
                klDate(String(x.starts_at)) >= eff &&
                !next.attendance.some((a) => a.session_id === x.id),
            )
            .forEach((x) => (x.tutor_id = payload.new_tutor));
        } else if (operation === 'class_rates') {
          (next.class_rate_overrides ||= []).push({
            id,
            class_id: payload.cid,
            fee_sen: payload.fee_sen ?? null,
            allowance_sen: payload.allowance_sen ?? null,
            effective_from: payload.effective_from,
            created_at: new Date().toISOString(),
          });
        } else if (operation === 'tutor_rate') {
          (next.tutor_rate_overrides ||= []).push({
            id,
            staff_id: payload.staff_id,
            adjustment_sen: payload.adjustment_sen,
            effective_from: payload.effective_from,
            created_at: new Date().toISOString(),
          });
        } else if (operation === 'reopen_report') {
          const r = (next.monthly_student_reports || []).find((x) => x.id === payload.report);
          if (!r || r.status !== 'approved')
            throw new Error('Laporan ini bukan laporan diluluskan');
          r.status = 'draft';
          r.approved_at = null;
        } else if (operation === 'invoice_paid') {
          const inv = next.invoices.find((x) => x.id === payload.inv)!;
          const due = invoiceBalance(inv, next.payments, next.payment_allocations).outstanding;
          if (due <= 0) throw new Error('Invois ini sudah dibayar sepenuhnya');
          const pid = `${id}-pay`;
          next.payments.push({
            id: pid,
            guardian_id: inv.guardian_id,
            paid_on: payload.paid_on,
            method: payload.payment_method,
            amount_sen: due,
            reference: payload.payment_ref || null,
            status: 'verified',
          });
          next.payment_allocations.push({
            id: `${id}-alloc`,
            payment_id: pid,
            invoice_id: inv.id,
            amount_sen: due,
          });
          next.receipts.push({
            id: `${id}-receipt`,
            payment_id: pid,
            number: `DEMO-RCT-${next.receipts.length + 1}`,
            details: { amount_sen: due, reference: payload.payment_ref || null },
            status: 'valid',
          });
          inv.status = 'paid';
        } else if (operation === 'reopen_month') {
          if (
            (next.tutor_month_payments || []).some(
              (x) =>
                x.staff_id === payload.staff_id &&
                x.period === payload.period &&
                x.status === 'paid',
            )
          )
            throw new Error(
              'Elaun bulan ini sudah direkod dibayar. Batalkan rekod bayaran dahulu sebelum Buka semula.',
            );
          next.tutor_month_closures = (next.tutor_month_closures || []).filter(
            (k) => !(k.staff_id === payload.staff_id && k.period === payload.period),
          );
        } else if (operation === 'extra_session') {
          next.class_sessions.find((s) => s.id === payload.sid)!.extra = true;
        } else if (operation === 'close_month') {
          if (monthClosure(next, activeTutor, String(payload.period)))
            throw new Error('Bulan ini sudah ditanda Selesai');
          if (!canCloseMonth(String(payload.period)))
            throw new Error('Butang Selesai dibuka pada 7 hari terakhir bulan');
          (next.tutor_month_closures ||= []).push({
            id,
            staff_id: activeTutor,
            period: payload.period,
            sessions: allowances.filter((r) => r.tutorId === activeTutor && r.payable_sen > 0)
              .length,
            closed_at: new Date().toISOString(),
          });
        } else if (operation === 'tutor_paid') {
          if (!monthClosure(next, payload.staff_id, String(payload.period)))
            throw new Error(
              'Tutor belum menekan Selesai bagi bulan ini; elaun belum boleh dibayar',
            );
          (next.tutor_month_payments ||= []).push({
            id,
            staff_id: payload.staff_id,
            period: payload.period,
            amount_sen: payload.amount_sen,
            sessions: payload.sessions,
            paid_on: payload.paid_on,
            reference: payload.payment_ref || null,
            status: 'paid',
            created_at: new Date().toISOString(),
          });
        } else if (operation === 'void_tutor_paid') {
          const pay = next.tutor_month_payments.find((x) => x.id === payload.pid)!;
          pay.status = 'void';
          pay.void_reason = payload.reason;
        } else if (operation === 'edit_tutor_payment') {
          const pay = next.tutor_month_payments.find((x) => x.id === payload.pid);
          if (!pay || pay.status !== 'paid')
            throw new Error('Rekod bayaran tidak ditemui atau telah dibatalkan');
          const amount = Number(payload.amount_sen);
          pay.status = 'void';
          pay.void_reason = `Dibetulkan oleh admin: RM ${(Number(pay.amount_sen) / 100).toFixed(2)} → RM ${(amount / 100).toFixed(2)}`;
          next.tutor_month_payments.push({
            ...pay,
            id,
            amount_sen: amount,
            paid_on: payload.paid_on || pay.paid_on,
            reference: payload.payment_ref == null ? pay.reference : payload.payment_ref || null,
            status: 'paid',
            void_reason: null,
            created_at: new Date().toISOString(),
          });
        } else if (operation === 'edit_rate') {
          const table = payload.kind === 'fee' ? 'program_fee_rates' : 'tutor_allowance_rates';
          const rate = (next[table] || []).find((r) => r.id === payload.rid);
          if (!rate) throw new Error('Kadar tidak ditemui');
          if (payload.kind === 'allowance' && !(Number(payload.amount_sen) > 0))
            throw new Error('Kadar elaun mesti lebih daripada RM0');
          next[table] = (next[table] || []).map((r) =>
            r.id === payload.rid ? { ...r, amount_sen: Number(payload.amount_sen) } : r,
          );
        } else throw new Error('Tindakan ini memerlukan sambungan sebenar');
        const committed = { ...next };
        demoData.current = committed;
        setData(committed);
        setNotice('Demo: perubahan disimpan dalam memori tab sahaja.');
      } else {
        const parseJson = async (res: Response) => {
          try {
            return await res.json();
          } catch {
            return null;
          }
        };
        const r = await apiFetch('/api/mutate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ operation, payload }),
        });
        const result = (await parseJson(r)) as { error?: string } | null;
        if (!r.ok) throw new Error(result?.error || 'Permintaan gagal disimpan. Cuba semula.');
        const refresh = await apiFetch('/api/data', { cache: 'no-store' });
        const fresh = refresh.ok ? await parseJson(refresh) : null;
        if (!refresh.ok || !fresh)
          throw new Error('Disimpan tetapi muat semula gagal. Muat semula halaman.');
        setData(fresh as Dataset);
        try {
          const rawCache = sessionStorage.getItem('aqr.portalCache.v1');
          if (rawCache) {
            const parsed = JSON.parse(rawCache) as Record<string, unknown>;
            sessionStorage.setItem(
              'aqr.portalCache.v1',
              JSON.stringify({ ...parsed, data: fresh }),
            );
          }
        } catch {
          // Abaikan jika storan tab tidak tersedia.
        }
        setNotice('Rekod berjaya disimpan dalam pangkalan data.');
      }
      setDialog(null);
      if (operation === 'void_session' && payload.sid === selectedSession)
        go(role === 'tutor' ? 'calendar' : 'tutors');
      return true;
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Permintaan gagal');
      return false;
    } finally {
      setBusy(false);
    }
  }
  // Admin: jana laporan + invois sekali gus bagi murid dipilih (satu keluarga atau satu tutor).
  // Laporan diluluskan dibuka semula, disediakan semula daripada rekod terkini dan diluluskan;
  // kemudian invois ikut sesi dijana. Dibenarkan walaupun kehadiran belum lengkap.
  // Pulangkan data terkini supaya PDF gabungan dibina daripada rekod baharu.
  // Penjaga bil bagi murid-murid ini (satu invois setiap penjaga).
  const guardiansOf = (studentIds: string[]) => [
    ...new Set(
      all('student_guardians')
        .filter((l) => l.is_billing_contact && studentIds.includes(String(l.student_id)))
        .map((l) => String(l.guardian_id)),
    ),
  ];
  async function generateFamilies(studentIds: string[]): Promise<Dataset | null> {
    setBusy(true);
    setNotice('');
    try {
      if (demo) {
        const next = structuredClone(data);
        next.monthly_student_reports ||= [];
        for (const sid of studentIds) {
          const st = next.students.find((x) => x.id === sid);
          if (!st) continue;
          const old = next.monthly_student_reports.find(
            (r) => r.student_id === sid && r.period === month,
          );
          const row = {
            id: old?.id || `demo-report-${sid}-${month}`,
            student_id: sid,
            period: month,
            status: 'approved',
            approved_at: new Date().toISOString(),
            snapshot: demoSnapshot(next, st, month),
          };
          if (old) Object.assign(old, row);
          else next.monthly_student_reports.push(row);
        }
        demoInvoices(next, month, `demo-${crypto.randomUUID()}`, guardiansOf(studentIds));
        const committed = { ...next };
        demoData.current = committed;
        setData(committed);
        setNotice('Demo: laporan diluluskan dan invois dijana dalam memori tab sahaja.');
        return committed;
      }
      const save = async (operation: string, payload: Record<string, unknown>) => {
        const r = await apiFetch('/api/mutate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ operation, payload }),
        });
        const result = (await r.json().catch(() => null)) as {
          id?: unknown;
          error?: string;
        } | null;
        if (!r.ok) throw new Error(result?.error || 'Permintaan gagal disimpan.');
        return (result || {}) as { id: unknown };
      };
      const runBatch = async <T,>(items: T[], limit: number, fn: (item: T) => Promise<void>) => {
        let next = 0;
        let failed: unknown = null;
        await Promise.all(
          Array.from({ length: Math.min(limit, items.length) }, async () => {
            while (next < items.length && !failed) {
              const item = items[next++];
              try {
                await fn(item);
              } catch (err) {
                if (!failed) failed = err;
              }
            }
          }),
        );
        if (failed) throw failed;
      };
      const existingReports = new Map<unknown, Row>();
      for (const r of data.monthly_student_reports || []) {
        if (r.period === month && !existingReports.has(r.student_id)) {
          existingReports.set(r.student_id, r);
        }
      }
      let latest: Dataset | null = null;
      try {
        await runBatch(studentIds, 4, async (sid) => {
          const old = existingReports.get(sid);
          if (old?.status === 'approved') await save('reopen_report', { report: old.id });
          const prepared = await save('prepare_report', { student: sid, report_month: month });
          await save('approve_report', { report: prepared.id || old?.id });
        });
        // Invois keluarga terpilih sahaja, bukan semua penjaga.
        await runBatch(guardiansOf(studentIds), 4, async (guardian) => {
          await save('guardian_invoice', { billing_period: month, guardian });
        });
      } finally {
        const refresh = await apiFetch('/api/data', { cache: 'no-store' });
        // Muat semula walaupun satu langkah gagal, supaya paparan sepadan dengan pangkalan data.
        if (refresh.ok) {
          latest = (await refresh.json()) as Dataset;
          setData(latest);
        }
      }
      setNotice('Laporan diluluskan dan invois dijana.');
      return latest;
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Penjanaan gagal');
      return null;
    } finally {
      setBusy(false);
    }
  }
  // Demo: tiru generate_session_invoices / generate_guardian_invoice (yuran ikut sesi, kredit).
  function demoInvoices(next: Dataset, period: string, id: string, guardians?: unknown[]) {
    demoSessionInvoices(next, period, id, guardians);
  }
  // Demo: tiru private.save_student_guardian (nama lalai, no. sama = penjaga sama, penjaga bil).
  function demoGuardian(next: Dataset, studentId: unknown, rawName: unknown, rawPhone: unknown) {
    const student = next.students.find((x) => x.id === studentId);
    // Nama tanpa huruf/nombor ("-", ".") dianggap kosong (migrasi 53).
    const raw = String(rawName || '').trim();
    const typed =
      /[\p{L}\p{N}]/u.test(raw) && !/^(tiada|tiada nama|nil|n\/a|na|none)$/i.test(raw) ? raw : '';
    const name = typed || `Ibu/Bapa ${String(student?.full_name ?? '')}`;
    const phone = normalizePhone(String(rawPhone || ''));
    let g = phone ? next.guardians.find((x) => x.phone === phone && x.active !== false) : undefined;
    if (g) {
      if (typed && String(g.full_name).startsWith('Ibu/Bapa ')) g.full_name = name;
    } else {
      const link = next.student_guardians.find(
        (l) => l.student_id === studentId && l.is_billing_contact,
      );
      const current = link ? next.guardians.find((x) => x.id === link.guardian_id) : undefined;
      const shared =
        current && next.student_guardians.filter((l) => l.guardian_id === current.id).length > 1;
      if (current && !shared) {
        Object.assign(current, { full_name: name, phone });
        g = current;
      } else {
        g = { id: `guardian-${Date.now()}`, full_name: name, phone, email: null, active: true };
        next.guardians.push(g);
      }
    }
    const gid = g.id;
    next.student_guardians.forEach((l) => {
      if (l.student_id === studentId) l.is_billing_contact = l.guardian_id === gid;
    });
    if (!next.student_guardians.some((l) => l.student_id === studentId && l.guardian_id === gid))
      next.student_guardians.push({
        id: `link-${Date.now()}`,
        student_id: studentId,
        guardian_id: gid,
        portal_allowed: true,
        is_billing_contact: true,
      });
  }
  // Penjaga bil murid (untuk invois dan hubungan WhatsApp).
  const guardianOf = (studentId: unknown) => {
    const gid = rel.billingGuardianByStudent.get(studentId);
    return gid ? byId('guardians').get(gid) : undefined;
  };
  const editGuardian = (studentId: unknown, studentName: unknown) => {
    const g = guardianOf(studentId);
    setDialog({
      title: `Penjaga · ${String(studentName)}`,
      operation: 'save_guardian',
      fields: [
        {
          name: 'guardian_name',
          label: 'Nama penjaga',
          optional: true,
          placeholder: `Ibu/Bapa ${String(studentName)}`,
          value: g ? String(g.full_name) : '',
        },
        {
          name: 'guardian_phone',
          label: 'No. WhatsApp penjaga',
          type: 'whatsapp',
          value: g?.phone ? String(g.phone) : '',
        },
      ],
      transform: (v) => ({
        student_id: studentId,
        guardian_name: v.guardian_name || '',
        guardian_phone: joinPhone(v.guardian_cc, v.guardian_phone) ?? '',
      }),
    });
  };
  // Tutor mendaftar murid bersama jadual mingguan; sesi dijana terus ke Sesi & kehadiran.
  // Rumusan tutor (ayat sendiri) bagi laporan bulanan seorang murid.
  const editRemark = (student: Row) => {
    const current = all('monthly_tutor_remarks').find(
      (r) => r.student_id === student.id && r.period === month,
    );
    setDialog({
      title: `Rumusan tutor · ${String(student.full_name)} · ${monthLabel(month)}`,
      operation: 'save_tutor_remark',
      fields: [
        {
          name: 'remark',
          label: 'Rumusan untuk laporan bulanan (ayat sendiri)',
          type: 'textarea',
          optional: true,
          placeholder:
            'Contoh: Alhamdulillah, bacaan semakin lancar. Fokus bulan depan ialah tajwid mad.',
          value: current ? String(current.remark) : '',
        },
      ],
      transform: (v) => ({ student_id: student.id, period: month, remark: v.remark || '' }),
    });
  };
  const editStudent = (student: Row) =>
    setDialog({
      title: 'Kemaskini murid',
      operation: 'update_student',
      fields: [{ name: 'full_name', label: 'Nama penuh murid', value: String(student.full_name) }],
      transform: (v) => ({ student_id: student.id, full_name: v.full_name }),
    });
  // Ubah hari/jam/minit kelas mulai tarikh dipilih; sesi yang sudah direkod tidak berubah.
  const editSchedule = (classId: unknown, program: string) => {
    const today = klDate(new Date().toISOString());
    const rules = all('class_schedules')
      .filter((r) => r.class_id === classId && (!r.effective_to || String(r.effective_to) >= today))
      .sort(
        (a, b) =>
          ((Number(a.day_of_week) + 6) % 7) - ((Number(b.day_of_week) + 6) % 7) ||
          String(a.start_time).localeCompare(String(b.start_time)),
      );
    const initial = rules.map((r) => ({
      day: Number(r.day_of_week),
      time: String(r.start_time).slice(0, 5),
    }));
    const flexible = !!byId('classes').get(classId)?.flexible;
    setDialog({
      title: `Ubah jadual · ${program}`,
      operation: 'update_schedule',
      fields: [
        {
          name: 'minutes',
          label: 'Minit setiap sesi',
          options: [
            ['30', '30 minit'],
            ['20', '20 minit'],
          ],
          value: String(rules[0]?.duration_minutes || 30),
        },
        { name: 'effective_from', label: 'Jadual baharu mulai', type: 'date', value: today },
        {
          name: 'end_date',
          label: 'Sehingga tarikh',
          type: 'date',
          value: String(rules[0]?.effective_to || '2027-12-31'),
        },
      ],
      extra: (
        <>
          <WeeklySlots initial={initial} quota={baseQuota(visible, classId)} />
          <FlexibleField initial={flexible} />
          <p className="schedule-note">
            Sesi yang sudah direkod dan sesi tambahan tidak berubah. Sesi akan datang yang belum
            direkod dijana semula mengikut jadual baharu.
          </p>
        </>
      ),
      transform: (v) => ({
        cid: classId,
        minutes: Number(v.minutes),
        effective_from: v.effective_from,
        end_date: v.end_date,
        flexible: v.flexible === 'on',
        sessions_per_month: Number(v.per_month),
        slots: Array.from({ length: Number(v.per_week) }, (_, i) => ({
          day: Number(v[`day_${i + 1}`]),
          time: v[`time_${i + 1}`],
        })),
      }),
    });
  };
  // Penjaga sedia ada (yang mempunyai anak aktif) untuk dipilih semasa daftar adik-beradik.
  const guardianChoices = (): GuardianChoice[] =>
    all('guardians')
      .filter((g) => g.phone && g.active !== false)
      .map((g) => ({
        id: String(g.id),
        name: String(g.full_name),
        phone: String(g.phone),
        children: all('student_guardians')
          .filter((l) => l.guardian_id === g.id && l.is_billing_contact)
          .map((l) => all('students').find((x) => x.id === l.student_id && x.status !== 'archived'))
          .filter(Boolean)
          .map((x) => String(x!.full_name)),
      }))
      .filter((c) => c.children.length)
      .sort((a, b) => a.name.localeCompare(b.name));
  // Tutor aktif (untuk admin mendaftar murid atau memindah kelas bagi pihak tutor).
  const activeTutors = (): [string, string][] =>
    all('staff_profiles')
      .filter((t) => t.role === 'tutor' && t.active !== false)
      .map((t) => [String(t.id), String(t.display_name)]);
  // Admin juga boleh mendaftar murid bagi pihak tutor (tutor wajib dipilih).
  const createStudent = (guardianId?: string) =>
    setDialog({
      title: guardianId ? 'Daftar adik-beradik' : 'Daftar murid',
      operation: 'tutor_enrol',
      fields: [
        { name: 'student_name', label: 'Nama penuh' },
        ...(academic ? [{ name: 'tutor_id', label: 'Tutor', options: activeTutors() }] : []),
        {
          name: 'guardian',
          label: 'Penjaga',
          type: 'guardian',
          choices: guardianChoices(),
          value: guardianId,
        },
        { name: 'program_id', label: 'Program', options: options('programs', 'name') },
        {
          name: 'minutes',
          label: 'Minit setiap sesi',
          options: [
            ['30', '30 minit'],
            ['20', '20 minit'],
          ],
        },
      ],
      extra: (
        <>
          <WeeklySlots />
          <FlexibleField />
        </>
      ),
      transform: (v) => ({
        student_name: v.student_name,
        program_id: v.program_id,
        minutes: Number(v.minutes),
        // Tiada medan tarikh semasa daftar: mula dari awal bulan semasa (rekod sesi lepas bulan ini
        // dibenarkan), berterusan sehingga 31/12/2027. Boleh diubah kemudian melalui Ubah jadual.
        end_date: '2027-12-31',
        start_date: `${klDate(new Date().toISOString()).slice(0, 8)}01`,
        guardian_name: v.guardian_name || '',
        guardian_phone: joinPhone(v.guardian_cc, v.guardian_phone) ?? '',
        tutor_id: academic ? v.tutor_id : null,
        flexible: v.flexible === 'on',
        sessions_per_month: Number(v.per_month),
        slots: Array.from({ length: Number(v.per_week) }, (_, i) => ({
          day: Number(v[`day_${i + 1}`]),
          time: v[`time_${i + 1}`],
        })),
      }),
    });
  const removeStudent = (studentId: unknown, studentName: unknown) =>
    setDialog({
      title: `Padam murid · ${String(studentName)}`,
      operation: 'remove_student',
      fields: [],
      transform: () => ({ student_id: studentId }),
    });
  const addProgram = (studentId: string) =>
    setDialog({
      title: 'Tambah program',
      operation: 'add_program',
      fields: [
        { name: 'program_id', label: 'Program', options: options('programs', 'name') },
        ...(academic
          ? [
              {
                name: 'tutor_id',
                label: 'Tutor',
                options: options('staff_profiles', 'display_name'),
              },
            ]
          : []),
      ],
      transform: (v) => ({ ...v, student_id: studentId }),
    });
  // Tukar program tanpa memadam murid: murid bertukar (cth. Iqra' → al-Quran) atau tersalah pilih.
  const changeProgram = (classId: unknown, program: string, programId: unknown) =>
    setDialog({
      title: `Tukar program · ${program}`,
      operation: 'change_program',
      fields: [
        {
          name: 'new_program',
          label: 'Program baharu',
          options: options('programs', 'name').filter(([pid]) => pid !== String(programId)),
        },
        {
          name: 'mode',
          label: 'Sebab',
          options: [
            ['move', 'Murid bertukar program (rekod lama kekal)'],
            ['fix', 'Tersalah pilih program (betulkan semua rekod)'],
          ],
        },
        {
          name: 'from_date',
          label: 'Mulai tarikh (jika murid bertukar program)',
          type: 'date',
          value: klDate(new Date().toISOString()),
        },
      ],
      extra: (
        <p className="schedule-note">
          Nama murid, penjaga, tutor dan jadual kekal. Bertukar program: kehadiran dan bacaan
          sebelum tarikh dikekalkan pada program lama. Tersalah pilih: semua sesi dipindah ke
          program baharu.
        </p>
      ),
      transform: (v) => ({
        cid: classId,
        new_program: v.new_program,
        from_date: v.mode === 'fix' ? null : v.from_date,
      }),
    });
  const removeProgram = (classId: unknown, program: string) =>
    setDialog({
      title: `Padam program · ${program}`,
      operation: 'remove_program',
      fields: [],
      transform: () => ({ cid: classId }),
    });
  // Kadar khas kelas yang berkuat kuasa hari ini (diindeks sekali dalam `rel`).
  const classRates = (cid: unknown) =>
    rel.latestClassRateByClass.get(cid) as
      { fee_sen?: number | null; allowance_sen?: number | null } | undefined;
  const tutorRate = (tid: unknown) => rel.latestTutorRateByTutor.get(tid);
  // Admin: pindah kelas kepada tutor lain mulai tarikh dipilih.
  const transferClass = (classId: unknown, program: string, currentTutor: string) =>
    setDialog({
      title: `Pindah tutor · ${program}`,
      operation: 'transfer_class',
      fields: [
        {
          name: 'new_tutor',
          label: 'Tutor baharu',
          options: activeTutors().filter(([id]) => id !== currentTutor),
        },
        {
          name: 'effective_from',
          label: 'Berkuat kuasa mulai',
          type: 'date',
          value: klDate(new Date().toISOString()),
        },
      ],
      extra: (
        <p className="schedule-note">
          Sesi yang sudah direkod kekal pada tutor asal. Sesi berjadual yang belum direkod mulai
          tarikh ini dipindah kepada tutor baharu.
        </p>
      ),
      transform: (v) => ({
        cid: classId,
        new_tutor: v.new_tutor,
        effective_from: v.effective_from,
      }),
    });
  // Ringgit pilihan → sen (kosong = kadar standard).
  const optionalSen = (value: string) => (value.trim() ? integerSen(value.trim()) : null);
  // Admin: yuran dan elaun khas setiap sesi bagi satu kelas.
  const classRateForm = (classId: unknown, program: string) => {
    const current = classRates(classId);
    const ringgit = (sen: unknown) =>
      sen === null || sen === undefined ? '' : (Number(sen) / 100).toFixed(2);
    setDialog({
      title: `Kadar khas · ${program}`,
      operation: 'class_rates',
      fields: [
        {
          name: 'fee',
          label: 'Yuran setiap sesi (RM)',
          optional: true,
          placeholder: 'Kosongkan → kadar standard',
          value: ringgit(current?.fee_sen),
        },
        {
          name: 'allowance',
          label: 'Elaun tutor setiap sesi (RM)',
          optional: true,
          placeholder: 'Kosongkan → kadar standard',
          value: ringgit(current?.allowance_sen),
        },
        {
          name: 'effective_from',
          label: 'Berkuat kuasa mulai',
          type: 'date',
          value: klDate(new Date().toISOString()),
        },
      ],
      transform: (v) => ({
        cid: classId,
        fee_sen: optionalSen(v.fee || ''),
        allowance_sen: optionalSen(v.allowance || ''),
        effective_from: v.effective_from,
      }),
    });
  };
  // Admin: tambahan/potongan elaun setiap sesi bagi seorang tutor (nilai negatif = potongan).
  const tutorRateForm = (tid: string) => {
    const current = tutorRate(tid);
    setDialog({
      title: `Elaun khas tutor · ${lookup('staff_profiles', tid, 'display_name')}`,
      operation: 'tutor_rate',
      fields: [
        {
          name: 'adjustment',
          label: 'Tambahan/potongan setiap sesi (RM, boleh negatif)',
          pattern: '-?\\d+(\\.\\d{1,2})?',
          placeholder: 'cth. 2.00 atau -1.50',
          value: current ? (Number(current.adjustment_sen) / 100).toFixed(2) : '',
        },
        {
          name: 'effective_from',
          label: 'Berkuat kuasa mulai',
          type: 'date',
          value: klDate(new Date().toISOString()),
        },
      ],
      transform: (v) => {
        const raw = v.adjustment.trim();
        const sign = raw.startsWith('-') ? -1 : 1;
        return {
          staff_id: tid,
          adjustment_sen: sign * integerSen(raw.replace(/^[-+]/, '')),
          effective_from: v.effective_from,
        };
      },
    });
  };
  // Program aktif murid dan tutornya (kelas individu disembunyikan daripada pengguna).
  const dayNames = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];
  const programsOf = (studentId: unknown) =>
    (rel.enrollmentsByStudent.get(studentId) || []).map((e) => {
      const c = byId('classes').get(e.class_id);
      const t = rel.activeTutorByClass.get(e.class_id);
      const program = lookup('programs', c?.program_id, 'name');
      const tutorName = t ? lookup('staff_profiles', t.staff_id, 'display_name') : '';
      const rules = rel.activeSchedulesByClass.get(e.class_id) || [];
      const rates = classRates(e.class_id);
      return {
        id: String(e.id),
        classId: e.class_id,
        programId: c?.program_id,
        program,
        tutor: tutorName === '—' ? '' : tutorName,
        tutorId: t ? String(t.staff_id) : '',
        // Lajur `flexible` dibaca secara defensif (mungkin belum ada dalam data lama).
        flexible: !!c?.flexible,
        feeSen: rates?.fee_sen ?? null,
        allowanceSen: rates?.allowance_sen ?? null,
        status: e.status,
        slots: rules.map(
          (r) => `${dayNames[Number(r.day_of_week)]} ${String(r.start_time).slice(0, 5)}`,
        ),
        minutes: rules[0] ? Number(rules[0].duration_minutes) : null,
        until: rules[0]?.effective_to ? dateLabel(String(rules[0].effective_to)) : '',
      };
    });
  const createGuardian = () =>
    setDialog({
      title: 'Tambah penjaga',
      operation: 'guardian',
      fields: [
        { name: 'full_name', label: 'Nama penuh' },
        { name: 'email', label: 'E-mel', type: 'email', optional: true },
        { name: 'phone', label: 'WhatsApp (+60…)', type: 'tel', optional: true },
      ],
    });
  const invoiceForm = () =>
    setDialog({
      title: 'Invois baharu · kadar ditetapkan admin',
      operation: 'invoice',
      fields: [
        { name: 'guardian', label: 'Penjaga bil', options: options('guardians') },
        { name: 'student_id', label: 'Murid', options: options('students') },
        { name: 'description', label: 'Perihal' },
        { name: 'amount', label: 'Amaun MYR', type: 'text' },
        { name: 'due', label: 'Tarikh akhir', type: 'date' },
        { name: 'billing_period', label: 'Bulan', type: 'month', value: month },
      ],
      transform: (v) => ({
        guardian: v.guardian,
        due: v.due,
        billing_period: v.billing_period,
        idem: crypto.randomUUID(),
        items: [
          {
            student_id: v.student_id,
            description: v.description,
            quantity: 1,
            unit_price_sen: integerSen(v.amount),
            discount_sen: 0,
          },
        ],
      }),
    });
  const rateForm = () =>
    setDialog({
      title: 'Versi kadar elaun baharu',
      operation: 'rate',
      fields: [
        {
          name: 'program',
          label: 'Program',
          options: all('programs').map((p) => [String(p.code), String(p.name)]),
        },
        { name: 'minutes', label: 'Tempoh minit', type: 'number', value: '30' },
        { name: 'amount', label: 'Kadar MYR' },
        { name: 'effective', label: 'Berkuat kuasa', type: 'date' },
        { name: 'provenance', label: 'Sumber / sebab' },
      ],
      transform: (v) => ({ ...v, minutes: Number(v.minutes), amount: integerSen(v.amount) }),
    });
  // Edit kadar yang tersalah masukkan (migrasi 62). Untuk kadar baharu mulai tarikh lain, guna versi kadar.
  const editRateForm = (kind: 'fee' | 'allowance', r: Row) => {
    const program = String(
      all('programs').find((p) => p.code === r.program_code)?.name || r.program_code,
    );
    setDialog({
      title: `Edit ${kind === 'fee' ? 'harga sesi' : 'kadar elaun'} · ${program} · ${r.duration_minutes} minit`,
      operation: 'edit_rate',
      fields: [
        {
          name: 'amount',
          label: kind === 'fee' ? 'Harga sesi betul (RM)' : 'Kadar elaun betul (RM)',
          type: 'money',
          value: (Number(r.amount_sen) / 100).toFixed(2),
        },
      ],
      extra: (
        <p className="schedule-note">
          Pembetulan ini mengubah kadar sedia ada (mulai {dateLabel(String(r.effective_from))}).
          Invois yang sudah dibayar tidak berubah.
        </p>
      ),
      transform: (v) => ({ kind, rid: r.id, amount_sen: integerSen(String(v.amount).trim()) }),
    });
  };
  const currentSession = byId('class_sessions').get(selectedSession);
  const report = useMemo(() => {
    if (section !== 'reports' || (role !== 'guardian' && reportTab !== 'export')) return null;
    const code = allowedReport(role, reportCode)
      ? reportCode
      : (Object.keys(REPORTS) as ReportCode[]).find((c) => allowedReport(role, c))!;
    return buildReport(visible, code, month, role, name, demo);
  }, [section, reportTab, visible, reportCode, month, role, name, demo]);
  async function exportReport(format: string) {
    if (!report) return;
    if (format === 'xlsx' || format === 'csv') {
      setBusy(true);
      try {
        if (format === 'xlsx') {
          const { toXlsx } = await import('@/lib/workbook');
          downloadBlob(
            new Blob([new Uint8Array(await toXlsx(report, (await loadBrandBytes()).aqr))]),
            fileName(['AQR', report.title, monthLabel(month)], 'xlsx'),
          );
        } else {
          const { toCsv } = await import('@/lib/reporting');
          downloadBlob(
            new Blob([toCsv(report)], { type: 'text/csv;charset=utf-8' }),
            fileName(['AQR', report.title, monthLabel(month)], 'csv'),
          );
        }
      } catch {
        setNotice('Eksport gagal.');
      } finally {
        setBusy(false);
      }
      return;
    }
    if (format === 'pdf') {
      window.print();
      return;
    }
    setBusy(true);
    try {
      const url = `/api/export?format=${format}&code=${report.code}&month=${month}${demo ? `&demo=1&role=${role}` : ''}`;
      const r = await apiFetch(url, { method: format === 'sheets' ? 'POST' : 'GET' });
      if (!r.ok) {
        const j = await r.json();
        throw new Error(j.error || 'Eksport gagal');
      }
      if (format === 'sheets') {
        const j = await r.json();
        window.open(j.url, '_blank', 'noopener,noreferrer');
        setNotice('Spreadsheet berjaya dicipta dalam akaun Google anda.');
      } else {
        const blob = await r.blob();
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = fileName(['AQR', report.title, monthLabel(month)], format);
        a.click();
        URL.revokeObjectURL(a.href);
      }
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Eksport gagal');
    } finally {
      setBusy(false);
    }
  }
  const klDate = (iso: string) => klDay(iso);
  // Tekan nama murid = sentiasa rekod kelas BAHARU pada tarikh sebenar (lalai hari ini). Rekod lama
  // tidak dibuka secara automatik — ubah rekod hanya melalui Edit dalam senarai kelas.
  const openStudentSession = (cid: unknown) => addSessionFor(cid);
  // Ringkasan sesi bagi satu murid (kelas individu): selesai dan berbaki bulan dipilih.
  // Kemajuan kuota bulan dipilih: sesi yang dikira (Cuti bermaklum tidak) berbanding sesi sebulan.
  // Sesi ganti: baki bulan lepas yang tidak dihabiskan ditambah pada kuota (warna lain).
  const classCounts = (cid: unknown) => {
    const carry = quotaCarry(visible, cid, month);
    const quota = baseQuota(visible, cid) + carry;
    const done = quotaUsed(visible, cid, month);
    return { done, quota, carry, left: Math.max(0, quota - done) };
  };
  // Tambah rekod sesi terus dari skrin rekod: tarikh lalai hari ini, boleh backdated. Jam diisi
  // daripada masa pilihan kelas (slot hari ini jika ada, jika tidak slot pertama), atau jam sekarang.
  const addSessionFor = (cid: unknown) => {
    const now = new Date();
    const date = klDate(now.toISOString());
    const rules = all('class_schedules').filter(
      (r) => r.class_id === cid && (!r.effective_to || String(r.effective_to) >= date),
    );
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const preferred = rules.find((r) => Number(r.day_of_week) === weekday) || rules[0];
    const time = preferred
      ? String(preferred.start_time).slice(0, 5)
      : new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Kuala_Lumpur',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(now);
    const minutes = String(
      preferred?.duration_minutes ||
        all('class_schedules').find((r) => r.class_id === cid)?.duration_minutes ||
        30,
    );
    let count = 1;
    setDialog({
      title: `Rekod kelas baharu · ${lookup('classes', cid, 'name')}`,
      operation: 'session',
      fields: [
        { name: 'date', label: 'Tarikh kelas', type: 'date', value: date },
        { name: 'time', label: 'Jam', type: 'time', value: time },
        {
          name: 'minutes',
          label: 'Tempoh',
          value: minutes,
          options: [
            ['30', '30 minit'],
            ['20', '20 minit'],
          ],
        },
        {
          name: 'count',
          label: 'Bilangan sesi',
          value: '1',
          options: [
            ['1', '1 sesi'],
            ['2', '2 sesi berturut-turut'],
            ['3', '3 sesi berturut-turut'],
          ],
        },
      ],
      transform: (v) => {
        count = Math.min(3, Math.max(1, Number(v.count) || 1));
        return {
          cid,
          tid: activeTutor,
          start_time: new Date(`${v.date}T${v.time}:00+08:00`).toISOString(),
          minutes: Number(v.minutes),
          lesson_topic: '',
        };
      },
      // Kelas yang sudah direkod pada hari itu. Masa bertindih = rekod yang sama (amaran keras: ubah
      // rekod itu atau tukar masa); masa berlainan = kelas ke-2/ke-3 hari ini (boleh diteruskan).
      check: (v) => {
        const n = Math.min(3, Math.max(1, Number(v.count) || 1));
        const start = Date.parse(`${v.date}T${v.time}:00+08:00`);
        const end = start + n * Number(v.minutes || 30) * 60000;
        const sameDay = all('class_sessions')
          .filter(
            (x) =>
              x.class_id === cid &&
              !['cancelled', 'rescheduled'].includes(String(x.status)) &&
              klDate(String(x.starts_at)) === v.date &&
              all('attendance').some((a) => a.session_id === x.id),
          )
          .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)));
        if (!sameDay.length) return null;
        const clash = sameDay.find((x) => {
          const s0 = Date.parse(String(x.starts_at));
          const s1 = x.ends_at ? Date.parse(String(x.ends_at)) : s0 + 30 * 60000;
          return s0 < end && s1 > start;
        });
        const target = clash || sameDay[sameDay.length - 1];
        const times = sameDay.map((x) => timeLabel(String(x.starts_at))).join(', ');
        return clash
          ? {
              message: `Sudah ada rekod kelas pada ${dateLabel(String(clash.starts_at))} (${timeLabel(String(clash.starts_at))}). Ubah rekod itu, atau tukar tarikh/jam kelas.`,
              actionLabel: 'Ubah rekod itu',
              action: () => go(`sessions/${clash.id}`),
            }
          : {
              message: `Sudah ada rekod kelas pada ${dateLabel(String(target.starts_at))} (${times}). Ini kelas ke-${sameDay.length + 1} hari ini?`,
              proceedLabel: `Ya, rekod kelas ke-${sameDay.length + 1}`,
              actionLabel: 'Ubah rekod itu',
              action: () => go(`sessions/${target.id}`),
            };
      },
      // Blok 2–3 sesi: sesi seterusnya dicipta berturut-turut; kehadiran diisi sekali sahaja.
      after: (payload) => {
        const first = String(payload.start_time);
        const step = Number(payload.minutes) * 60000;
        void (async () => {
          const starts = [first];
          for (let k = 1; k < count; k++) {
            const start = new Date(Date.parse(first) + k * step).toISOString();
            if (!(await mutate('session', { ...payload, start_time: start }))) break;
            starts.push(start);
          }
          setSessionBlock(starts.length > 1 ? { cid, starts } : null);
          setPendingMove({ cid, start: first });
        })();
      },
    });
  };
  function sessionHistory(cid: unknown, currentId?: unknown, action?: React.ReactNode) {
    const counts = classCounts(cid);
    // Bulan dipilih sahaja (lalai bulan semasa); bulan lain dilihat melalui penapis bulan.
    const done = monthlySessions
      .filter((s) => s.class_id === cid && s.status === 'completed')
      .sort((a, b) => String(b.starts_at).localeCompare(String(a.starts_at)));
    const markOf = (sid: unknown) =>
      statusLabels[String(rel.attendanceBySession.get(sid)?.[0]?.status)] || '—';
    // Sesi yang dikira, ikut tertib masa: selepas kuota asas = sesi ganti (amber).
    const counted = done
      .filter((s) =>
        (rel.attendanceBySession.get(s.id) || []).some((a) => countsTowardQuota(a.status)),
      )
      .slice()
      .reverse();
    const gantiIds = new Set(
      counted
        .filter((s) => !s.extra)
        .slice(counts.quota - counts.carry, counts.quota)
        .map((s) => s.id),
    );
    // Slot jadual lepas yang tidak direkod tidak dipaparkan: jadual kerap ditukar oleh tutor/ibu bapa.
    return (
      <>
        <Card
          title="Kelas telah dilaksanakan"
          action={action}
          subtitle={`${monthLabel(month)}: ${counts.done} daripada ${counts.quota} sesi sebulan${
            byId('classes').get(cid)?.flexible ? ' · jadual fleksibel' : ''
          }`}
        >
          <QuotaBar
            done={counts.done}
            quota={counts.quota}
            carry={counts.carry}
            label="Sesi bulan ini"
          />
          {!done.length && <Empty text={`Belum ada kelas direkod pada ${monthLabel(month)}.`} />}
          <Table
            headers={['Tarikh', 'Masa', 'Kehadiran', '']}
            rows={done.map((s) => {
              const mins = Math.round(
                (Date.parse(String(s.ends_at)) - Date.parse(String(s.starts_at))) / 60000,
              );
              return [
                dateLabel(String(s.starts_at)),
                `${timeLabel(String(s.starts_at))}${mins > 0 ? ` · ${mins} min` : ''}`,
                s.extra ? (
                  <span key="m">
                    {markOf(s.id)} <span className="pill">Tambahan</span>
                  </span>
                ) : gantiIds.has(s.id) ? (
                  <span key="m">
                    {markOf(s.id)} <span className="pill ganti">Ganti</span>
                  </span>
                ) : (
                  markOf(s.id)
                ),
                <div key="a" className="button-row">
                  {s.id === currentId ? (
                    <span className="pill">Sedang dibuka di atas</span>
                  ) : (
                    <button className="text-link" onClick={() => go(`sessions/${s.id}`)}>
                      Edit
                    </button>
                  )}
                  {!['verified', 'approved', 'paid'].includes(String(s.review_status)) &&
                    !sessionLocked(visible, s) && (
                      <button
                        className="text-link danger"
                        onClick={() =>
                          setDialog({
                            title: `Padam kelas ${dateLabel(String(s.starts_at))}`,
                            operation: 'void_session',
                            fields: [],
                            transform: () => ({ sid: s.id }),
                          })
                        }
                      >
                        Padam
                      </button>
                    )}
                </div>,
              ];
            })}
          />
        </Card>
      </>
    );
  }
  // Sesi lain dalam blok berturut-turut bagi sesi pertama yang sedang dibuka (jika ada).
  const blockLinked = (current: Row) => {
    if (!sessionBlock || current.class_id !== sessionBlock.cid) return undefined;
    const ms = (x: unknown) => new Date(String(x)).getTime();
    if (ms(current.starts_at) !== ms(sessionBlock.starts[0])) return undefined;
    const ids = sessionBlock.starts.slice(1).flatMap((st) => {
      const hit = all('class_sessions').find(
        (x) =>
          x.class_id === sessionBlock.cid &&
          !['cancelled', 'rescheduled'].includes(String(x.status)) &&
          ms(x.starts_at) === ms(st),
      );
      return hit ? [hit] : [];
    });
    return ids.length ? ids : undefined;
  };
  // Alih sesi atau ubah tempoh di tempatnya: kehadiran kekal dan halaman kekal pada sesi yang sama.
  const rescheduleSession = (session: Row, start: string, minutes?: number) =>
    mutate('move_session', {
      sid: session.id,
      new_start: start,
      ...(minutes !== undefined ? { new_minutes: minutes } : {}),
    });
  const needsAllowances =
    role !== 'guardian' &&
    ['dashboard', 'allowance', 'tutors', 'calendar', 'sessions'].includes(section);
  const allowances = useMemo(
    () => (needsAllowances ? allowanceRows(visible, month) : []),
    [visible, month, needsAllowances],
  );
  const { allowanceByTutor, allowanceBySession, allowanceByClass, allowanceCountByTutor } =
    useMemo(() => {
      const byTutor = new Map<unknown, number>();
      const bySession = new Map<unknown, (typeof allowances)[number]>();
      const byClass = new Map<unknown, number>();
      const countByTutor = new Map<unknown, number>();
      for (const r of allowances) {
        byTutor.set(r.tutorId, (byTutor.get(r.tutorId) || 0) + r.payable_sen);
        bySession.set(r.session.id, r);
        byClass.set(r.session.class_id, (byClass.get(r.session.class_id) || 0) + r.payable_sen);
        if (r.payable_sen > 0) countByTutor.set(r.tutorId, (countByTutor.get(r.tutorId) || 0) + 1);
      }
      return {
        allowanceByTutor: byTutor,
        allowanceBySession: bySession,
        allowanceByClass: byClass,
        allowanceCountByTutor: countByTutor,
      };
    }, [allowances]);
  const allowanceOf = (tid: unknown) => allowanceByTutor.get(String(tid)) || 0;
  const feesMemo = useMemo(
    () => (section === 'finance' ? feeRows(visible, month) : []),
    [section, visible, month],
  );
  const payStatsCache = useMemo(
    () => new Map<unknown, ReturnType<typeof sessionPayStats>>(),
    [visible, month],
  );
  const payStatsOf = (sid: unknown) => {
    let cached = payStatsCache.get(sid);
    if (!cached) {
      cached = sessionPayStats(visible, sid, month);
      payStatsCache.set(sid, cached);
    }
    return cached;
  };
  const metricCards = (items: [string, React.ReactNode, string][]) => (
    <div className="metrics">
      {items.map(([label, value, hint]) => (
        <div className="metric" key={label}>
          <div className="metric-top">
            <span>{label}</span>
          </div>
          <strong>{value}</strong>
          <small>{hint}</small>
        </div>
      ))}
    </div>
  );
  // Sesi bulan dipilih (perbandingan masa, tanpa memformat tarikh bagi setiap sesi).
  const monthlySessions = useMemo(() => {
    const range = monthBounds(month);
    const start = Date.parse(range.start);
    const end = Date.parse(range.end);
    return (visible.class_sessions || []).filter((s) => {
      const t = Date.parse(String(s.starts_at));
      return t >= start && t < end;
    });
  }, [visible, month]);
  const invoiceTotals = useMemo(() => {
    let invoiced = 0,
      paid = 0,
      outstanding = 0;
    for (const i of visible.invoices || []) {
      if (i.period !== month || ['draft', 'void'].includes(String(i.status))) continue;
      const b = rel.invoiceBalanceMap.get(i.id);
      if (!b) continue;
      invoiced += b.invoiced;
      paid += b.paid;
      outstanding += b.outstanding;
    }
    return { invoiced, paid, outstanding };
  }, [visible.invoices, month, rel]);
  const metrics =
    role === 'guardian'
      ? [
          ['Anak berdaftar', all('students').length, 'Dalam portal keluarga'],
          [
            'Ulasan diterbitkan',
            all('generated_parent_comments').filter((c) => c.status === 'published').length,
            'Rekod daripada tutor',
          ],
          ['Baki yuran', formatMoney(invoiceTotals.outstanding), 'Daripada invois sebenar'],
        ]
      : academic
        ? [
            [
              'Tutor aktif',
              all('staff_profiles').filter((t) => t.role === 'tutor' && t.active !== false).length,
              'Tutor berdaftar',
            ],
            [
              'Murid aktif',
              all('students').filter((s) => s.status === 'active').length,
              `${all('enrollments').filter((e) => e.status === 'active').length} pendaftaran program`,
            ],
            [
              'Sesi dilaksana',
              monthlySessions.filter((s) => s.status === 'completed').length,
              monthLabel(month),
            ],
            [
              'Baki yuran',
              formatMoney(invoiceTotals.outstanding),
              `Belum dibayar · ${monthLabel(month)}`,
            ],
          ]
        : [
            [
              'Murid aktif',
              all('students').filter((s) => s.status === 'active').length,
              'Murid anda',
            ],
            [
              'Program aktif',
              all('enrollments').filter((e) => e.status === 'active').length,
              'Kelas aktif',
            ],
            [
              'Sesi dilaksana',
              monthlySessions.filter((s) => s.status === 'completed').length,
              monthLabel(month),
            ],
            ['Elaun bulan ini', formatMoney(allowanceOf(activeTutor)), monthLabel(month)],
          ];
  function dashboard() {
    // Selari dengan Elaun tutor → "Belum dibayar" bagi bulan dipilih: dibayar = bayaran bulan ini
    // menampung elaun penuh; selebihnya dipecah kepada sudah/belum tekan Selesai.
    const monthPay = { ready: 0, notClosed: 0 };
    for (const tid of new Set(allowances.map((r) => r.tutorId))) {
      if (tutorPaidSen(tid) > 0 && tutorPaidSen(tid) >= allowanceOf(tid)) continue;
      if (monthClosure(visible, tid, month)) monthPay.ready++;
      else monthPay.notClosed++;
    }
    const pendingApps = all('tutor_applications').filter((a) => a.status === 'pending').length;
    // Laporan lapuk: kelas direkod selepas laporan dijana — admin perlu jana semula sebelum dihantar.
    const staleFamilies = academic
      ? familyBundles(visible, month).filter((f) => Object.values(f.childNotes).includes('stale'))
          .length
      : 0;
    const tutorClosed = role === 'tutor' ? monthClosure(visible, activeTutor, month) : undefined;
    const pendingSlots =
      role === 'tutor'
        ? unrecordedSlots(visible, activeTutor, rel.activeClassIdsByTutor.get(activeTutor) || [])
        : [];
    const programStats = all('programs')
      .map((p) => {
        const classIds = new Set(
          all('classes')
            .filter((c) => c.program_id === p.id)
            .map((c) => c.id),
        );
        const count = monthlySessions.filter(
          (s) => classIds.has(String(s.class_id)) && s.status === 'completed',
        ).length;
        return { id: p.id, name: String(p.name), count };
      })
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count);
    const maxProgramCount = Math.max(1, ...programStats.map((x) => x.count));
    return (
      <>
        <div className="welcome">
          <div className="welcome-text">
            <h1>
              Assalamualaikum,{' '}
              {role === 'guardian' ? 'ibu bapa' : role === 'tutor' ? 'tutor' : 'pentadbir'}
            </h1>
            <p className="welcome-date">
              {new Intl.DateTimeFormat('ms-MY', {
                timeZone: 'Asia/Kuala_Lumpur',
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              }).format(new Date())}
            </p>
          </div>
          {role === 'tutor' && (
            <div className="welcome-actions">
              <button type="button" onClick={() => go('calendar')}>
                <Plus size={16} /> Rekod kehadiran
              </button>
              <button type="button" className="ghost" onClick={() => go('students')}>
                Murid saya
              </button>
            </div>
          )}
          {academic && (
            <div className="welcome-actions">
              <button type="button" onClick={() => go('allowance')}>
                Elaun tutor
              </button>
              <button type="button" className="ghost" onClick={() => go('finance')}>
                Yuran keluarga
              </button>
              <button type="button" className="ghost" onClick={() => go('reports')}>
                Laporan & WhatsApp
              </button>
            </div>
          )}
        </div>
        {role === 'tutor' && !hasPassword && passwordCard(true)}
        <div className="metrics">
          {metrics.map(([label, value, hint]) => (
            <div className="metric" key={String(label)}>
              <div className="metric-top">
                <span>{label}</span>
                {
                  {
                    'Tutor aktif': <GraduationCap key="g" />,
                    'Murid aktif': <Users key="u" />,
                    'Anak berdaftar': <Users key="u" />,
                    'Program aktif': <BookOpen key="b" />,
                    'Sesi dilaksana': <CalendarDays key="c" />,
                    'Baki yuran': <Wallet key="w" />,
                    'Elaun bulan ini': <Wallet key="w" />,
                  }[String(label)]
                }
              </div>
              <strong>{value}</strong>
              <small>{hint}</small>
            </div>
          ))}
        </div>
        <div className={academic || role === 'tutor' ? 'dashboard-grid single' : 'dashboard-grid'}>
          {!academic && role !== 'tutor' && (
            <Card
              title="Sesi pembelajaran"
              subtitle="Rekod kelas bulan ini"
              action={
                <button className="text-link" onClick={() => go('parent')}>
                  Lihat semua <ArrowUpRight size={16} />
                </button>
              }
            >
              <div className="session-list">
                {monthlySessions.slice(-5).map((s) => (
                  <div className="session-item" key={s.id}>
                    <div className="time-tile">
                      <strong>{timeLabel(String(s.starts_at))}</strong>
                      <small>{dateLabel(String(s.starts_at)).slice(0, 5)}</small>
                    </div>
                    <div className="grow">
                      <strong>{lookup('classes', s.class_id, 'name')}</strong>
                      <p>
                        {lookup('staff_profiles', s.tutor_id, 'display_name')} ·{' '}
                        {all('enrollments').filter((e) => e.class_id === s.class_id).length} murid
                      </p>
                    </div>
                    <Badge value={s.status} />
                  </div>
                ))}
                {!monthlySessions.length && <Empty text="Tiada sesi bagi bulan ini." />}
              </div>
            </Card>
          )}
          <Card
            title="Perlu tindakan"
            subtitle={monthLabel(month)}
            className={academic ? 'attention-card' : ''}
          >
            <div className="attention-items">
              {academic ? (
                <>
                  {staleFamilies > 0 && (
                    <button
                      type="button"
                      className="attention stale"
                      onClick={() => {
                        setReportTab('delivery');
                        go('reports');
                      }}
                    >
                      <CircleAlert />
                      <div>
                        <strong>{staleFamilies} keluarga ada laporan lapuk</strong>
                        <p>
                          Kelas direkod selepas laporan dijana. Buka dan tekan &ldquo;Jana semula
                          semua laporan lapuk&rdquo;.
                        </p>
                      </div>
                      <ChevronRight size={16} className="attention-go" />
                    </button>
                  )}
                  <button type="button" className="attention" onClick={() => go('allowance')}>
                    <Clock />
                    <div>
                      <strong>
                        {monthPay.ready > 0
                          ? `${monthPay.ready} tutor sudah tekan Selesai & sedia dibayar`
                          : `${formatMoney(allowances.reduce((n, r) => n + r.payable_sen, 0))} elaun bulan ini`}
                      </strong>
                      <p>
                        {monthPay.notClosed > 0
                          ? `${monthPay.notClosed} tutor belum tekan Selesai · `
                          : ''}
                        Semak dan rekod bayaran elaun tutor.
                      </p>
                    </div>
                    <ChevronRight size={16} className="attention-go" />
                  </button>
                  <button type="button" className="attention" onClick={() => go('finance')}>
                    <Wallet />
                    <div>
                      <strong>
                        {formatMoney(invoiceTotals.outstanding)} baki yuran belum bayar
                      </strong>
                      <p>Rekod bayaran keluarga dan semak sesi dibayar.</p>
                    </div>
                    <ChevronRight size={16} className="attention-go" />
                  </button>
                  <button
                    type="button"
                    className="attention"
                    onClick={() => go(pendingApps > 0 ? 'tutors' : 'reports')}
                  >
                    <FileText />
                    <div>
                      <strong>
                        {pendingApps > 0
                          ? `${pendingApps} permohonan tutor menunggu kelulusan`
                          : 'Laporan & invois bulanan'}
                      </strong>
                      <p>
                        {pendingApps > 0
                          ? 'Semak dan luluskan akses tutor baharu.'
                          : 'Sediakan PDF keluarga dan hantar melalui WhatsApp.'}
                      </p>
                    </div>
                    <ChevronRight size={16} className="attention-go" />
                  </button>
                </>
              ) : role === 'tutor' ? (
                <>
                  {pendingSlots.length > 0 && (
                    <button
                      type="button"
                      className="attention stale"
                      onClick={() => go('calendar/belum')}
                    >
                      <CircleAlert />
                      <div>
                        <strong>{pendingSlots.length} slot jadual lepas belum direkod</strong>
                        <p>
                          Rekod kelas yang berlangsung sebelum tekan Selesai. Jika kelas tidak
                          berlangsung, biarkan — slot itu tidak dicaj dan tidak masuk laporan.
                        </p>
                      </div>
                      <ChevronRight size={16} className="attention-go" />
                    </button>
                  )}
                  <button type="button" className="attention" onClick={() => go('calendar')}>
                    <Check />
                    <div>
                      <strong>
                        {tutorClosed
                          ? `Selesai ${monthLabel(month)} telah ditekan`
                          : `Belum tekan Selesai bagi ${monthLabel(month)}`}
                      </strong>
                      <p>
                        {tutorClosed
                          ? `Ditekan pada ${dateLabel(String(tutorClosed.closed_at))}.`
                          : 'Rekod semua kelas bulan ini dan tekan Selesai di akhir bulan.'}
                      </p>
                    </div>
                    <ChevronRight size={16} className="attention-go" />
                  </button>
                  <button type="button" className="attention" onClick={() => go('allowance')}>
                    <Wallet />
                    <div>
                      <strong>
                        {formatMoney(allowanceOf(activeTutor))} anggaran elaun bulan ini
                      </strong>
                      <p>Lihat butiran sesi dibayar dan penyata pendapatan.</p>
                    </div>
                    <ChevronRight size={16} className="attention-go" />
                  </button>
                </>
              ) : (
                <button type="button" className="attention" onClick={() => go('parent')}>
                  <FileText />
                  <div>
                    <strong>Buka rekod anak anda</strong>
                    <p>Lihat kehadiran, ulasan tutor, laporan bulanan dan yuran.</p>
                  </div>
                  <ChevronRight size={16} className="attention-go" />
                </button>
              )}
            </div>
          </Card>
        </div>
        <div className="dashboard-grid">
          <Card title="Aktiviti program" subtitle={`Sesi selesai pada ${monthLabel(month)}`}>
            {programStats.length ? (
              <div className="bar-chart">
                {programStats.map((p) => (
                  <div key={p.id}>
                    <span>{p.name}</span>
                    <div className="bar-track">
                      <div style={{ width: `${Math.round((p.count / maxProgramCount) * 100)}%` }} />
                    </div>
                    <strong>{p.count}</strong>
                  </div>
                ))}
              </div>
            ) : (
              <Empty text={`Belum ada sesi direkod pada ${monthLabel(month)}.`} />
            )}
          </Card>
          <Card title="Ulasan terkini" subtitle="Ulasan kelas yang diterbitkan">
            {all('generated_parent_comments')
              .filter((c) => c.status === 'published')
              .slice(-2)
              .map((c) => (
                <div className="comment-mini" key={c.id}>
                  <span className="avatar">{lookup('students', c.student_id).slice(0, 1)}</span>
                  <div>
                    <strong>{lookup('students', c.student_id)}</strong>
                    <p>{String(c.text)}</p>
                  </div>
                </div>
              ))}
            {!all('generated_parent_comments').some((c) => c.status === 'published') && (
              <Empty text="Belum ada ulasan diterbitkan." />
            )}
          </Card>
        </div>
      </>
    );
  }
  function studentsScreen() {
    const id = page.split('/')[1];
    const student = byId('students').get(id);
    return student ? (
      <>
        <div className="profile-hero">
          <span className="avatar large">{String(student.full_name).slice(0, 1)}</span>
          <div className="profile-id">
            <h1>{String(student.full_name)}</h1>
            <div className="profile-meta">
              <Badge value={student.status} />
              <span>
                {programsOf(id).length} program
                {student.registration_date
                  ? ` · Daftar ${dateLabel(String(student.registration_date))}`
                  : ''}
              </span>
            </div>
          </div>
          <div className="profile-actions">
            {(academic || role === 'tutor') && (
              <button className="secondary" onClick={() => editStudent(student)}>
                <Pencil size={15} />
                Kemaskini murid
              </button>
            )}
            {academic && (
              <button
                className="secondary"
                onClick={() =>
                  setDialog({
                    title: 'Arkib murid · sejarah kekal',
                    operation: 'archive',
                    fields: [],
                    transform: () => ({ id: student.id }),
                  })
                }
              >
                Arkib murid
              </button>
            )}
          </div>
        </div>
        <Card
          title="Program & jadual kelas"
          subtitle="Kelas individu yang sedang berjalan"
          action={
            (academic || role === 'tutor') && (
              <button onClick={() => addProgram(id)}>
                <Plus size={15} />
                Tambah program
              </button>
            )
          }
        >
          <div className="program-list">
            {programsOf(id).map((p) => {
              const counts = classCounts(p.classId);
              return (
                <article key={p.id} className="program-detail">
                  <header className="program-head">
                    <div>
                      <h3>{p.program}</h3>
                      <div className="program-tags">
                        {p.tutor && (
                          <span className="tutor-chip">
                            <GraduationCap size={14} aria-hidden="true" />
                            {p.tutor}
                          </span>
                        )}
                        {p.flexible && <span className="tag warn">Jadual fleksibel</span>}
                        {p.feeSen !== null && (
                          <span className="tag ok">Yuran khas {formatMoney(Number(p.feeSen))}</span>
                        )}
                        {p.allowanceSen !== null && (
                          <span className="tag ok">
                            Elaun khas {formatMoney(Number(p.allowanceSen))}
                          </span>
                        )}
                      </div>
                    </div>
                    <Badge value={p.status} />
                  </header>
                  <dl className="program-stats">
                    <div className="wide">
                      <dt>{p.flexible ? 'Masa pilihan' : 'Hari & jam'}</dt>
                      <dd className="slot-chips">
                        {p.slots.length
                          ? p.slots.map((slot) => (
                              <span key={slot} className="slot-chip">
                                {slot}
                              </span>
                            ))
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt>Sebulan</dt>
                      <dd>{counts.quota} sesi</dd>
                    </div>
                    <div>
                      <dt>Tempoh sesi</dt>
                      <dd>{p.minutes ? `${p.minutes} minit` : '—'}</dd>
                    </div>
                    <div>
                      <dt>Sehingga</dt>
                      <dd>{p.until || '—'}</dd>
                    </div>
                  </dl>
                  <footer className="program-foot">
                    <div className="month-progress">
                      <QuotaBar
                        done={counts.done}
                        quota={counts.quota}
                        carry={counts.carry}
                        label={monthLabel(month)}
                      />
                    </div>
                    <div className="button-row compact">
                      {(academic || role === 'tutor') && p.status === 'active' && (
                        <button
                          className="schedule-button"
                          onClick={() => editSchedule(p.classId, p.program)}
                        >
                          <CalendarDays size={15} />
                          Ubah jadual
                        </button>
                      )}
                      {(academic || role === 'tutor') && p.status === 'active' && (
                        <button
                          className="schedule-button"
                          onClick={() => changeProgram(p.classId, p.program, p.programId)}
                        >
                          <Pencil size={15} />
                          Tukar program
                        </button>
                      )}
                      {(academic || role === 'tutor') &&
                        p.status === 'active' &&
                        programsOf(id).length > 1 && (
                          <button
                            className="schedule-button danger-button"
                            onClick={() => removeProgram(p.classId, p.program)}
                          >
                            <X size={15} />
                            Padam program
                          </button>
                        )}
                      {academic && p.status === 'active' && (
                        <button
                          className="schedule-button"
                          onClick={() => transferClass(p.classId, p.program, p.tutorId)}
                        >
                          <GraduationCap size={15} />
                          Pindah tutor
                        </button>
                      )}
                      {academic && p.status === 'active' && (
                        <button
                          className="schedule-button"
                          onClick={() => classRateForm(p.classId, p.program)}
                        >
                          <Wallet size={15} />
                          Kadar khas
                        </button>
                      )}
                    </div>
                  </footer>
                </article>
              );
            })}
            {!programsOf(id).length && <Empty text="Belum berdaftar dalam mana-mana program." />}
          </div>
        </Card>
        <Card title="Penjaga" subtitle="Untuk invois, laporan dan WhatsApp">
          {(() => {
            const g = guardianOf(id);
            return (
              <div className="guardian-line">
                <div className="guardian-id">
                  <span className="avatar">{g ? String(g.full_name).slice(0, 1) : '?'}</span>
                  <div>
                    <strong>{g ? String(g.full_name) : 'Belum diisi'}</strong>
                    {g?.phone ? (
                      <a
                        className="wa-link"
                        href={whatsappUrl(g.phone)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <MessageCircle size={14} aria-hidden="true" />
                        {String(g.phone)}
                      </a>
                    ) : (
                      <span className="muted">Tiada no. WhatsApp — invois tidak dapat dijana</span>
                    )}
                  </div>
                </div>
                <div className="button-row compact">
                  {(academic || role === 'tutor') && (
                    <button onClick={() => editGuardian(id, student.full_name)}>
                      <Pencil size={15} />
                      {g ? 'Kemaskini penjaga' : 'Isi penjaga'}
                    </button>
                  )}
                  {(role === 'tutor' || academic) && !!g?.phone && (
                    <button onClick={() => createStudent(String(g.id))}>
                      <Plus size={15} />
                      Daftar adik-beradik
                    </button>
                  )}
                </div>
              </div>
            );
          })()}
        </Card>
        <Card title="Ulasan pembelajaran">
          {all('generated_parent_comments')
            .filter((c) => c.student_id === id)
            .map((c) => (
              <div className="progress-comment" key={c.id}>
                <Badge value={c.status} />
                <p>{String(c.text)}</p>
              </div>
            ))}
        </Card>
      </>
    ) : (
      <Card
        title="Direktori murid"

        action={
          (role === 'tutor' || academic) && (
            <button className="primary" onClick={() => createStudent()}>
              <Plus size={16} />
              Daftar murid
            </button>
          )
        }
      >
        <Table
          headers={['Murid', 'Program', 'Penjaga', 'Status', '']}
          rows={all('students')
            .filter((s) =>
              matches({
                ...s,
                tutor: (rel.tutorsByStudent.get(s.id) || []).join(', '),
                guardian: String(guardianOf(s.id)?.full_name ?? ''),
              }),
            )
            .filter((s) => role !== 'tutor' || s.status === 'active')
            .map((s) => {
              const studentTutors = rel.tutorsByStudent.get(s.id) || [];
              return [
                <div key="name" className="person">
                  <span className="avatar">{String(s.full_name).slice(0, 1)}</span>
                  <span className="guardian-cell">
                    <strong>{String(s.full_name)}</strong>
                    {academic && studentTutors.length > 0 && (
                      <small>Tutor: {studentTutors.join(', ')}</small>
                    )}
                  </span>
                </div>,
                programsOf(s.id)
                  .map((p) => p.program)
                  .join(', ') || 'Belum berdaftar',
                (() => {
                  const g = guardianOf(s.id);
                  return g ? (
                    <span key="guardian" className="guardian-cell">
                      {String(g.full_name)}
                      {g.phone ? (
                        <a
                          className="wa-link"
                          href={whatsappUrl(g.phone)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {String(g.phone)}
                        </a>
                      ) : null}
                    </span>
                  ) : (
                    <button
                      key="guardian"
                      className="text-link"
                      onClick={() => editGuardian(s.id, s.full_name)}
                    >
                      Isi penjaga
                    </button>
                  );
                })(),
                <Badge key="status" value={s.status} />,
                <div key="open" className="button-row">
                  <button className="text-link" onClick={() => go(`students/${s.id}`)}>
                    Lihat profil <ChevronRight size={16} />
                  </button>
                  {role === 'tutor' && (
                    <button
                      className="text-link danger"
                      onClick={() => removeStudent(s.id, s.full_name)}
                    >
                      Padam
                    </button>
                  )}
                </div>,
              ];
            })}
        />
      </Card>
    );
  }
  function guardiansScreen() {
    return (
      <Card
        title="Penjaga & keluarga"
        subtitle="Ibu bapa yang boleh melihat rekod anak"
        action={
          <button className="primary" onClick={createGuardian}>
            <Plus size={16} />
            Tambah penjaga
          </button>
        }
      >
        <Table
          headers={['Penjaga', 'WhatsApp', 'Anak', ...(isStatic() ? [] : ['Akses portal'])]}
          rows={all('guardians')
            .filter(matches)
            .map((g) => [
              <span key="name" className="guardian-cell">
                {String(g.full_name)}
                {g.email ? <small>{String(g.email)}</small> : null}
              </span>,
              g.phone ? (
                <a
                  key="wa"
                  className="wa-link"
                  href={whatsappUrl(g.phone)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {String(g.phone)}
                </a>
              ) : (
                'Tiada'
              ),
              (rel.allStudentIdsByGuardian.get(g.id) || [])
                .map((sid) => lookup('students', sid))
                .join(', '),
              // Jemputan e-mel memerlukan fungsi pelayan; tiada dalam binaan statik (Pages).
              ...(isStatic()
                ? []
                : [
                    <button
                      key="invite"
                      disabled={!g.email || !['owner'].includes(role) || busy}
                      onClick={() => invite(String(g.email), 'guardian', g.id)}
                    >
                      Jemput OTP
                    </button>,
                  ]),
            ])}
        />
        <p className="footnote">
          Penjaga tanpa e-mel: jemputan WhatsApp belum tersedia. Tiada pautan awam kepada rekod
          anak.
        </p>
      </Card>
    );
  }
  async function invite(email: string, inviteRole: string, guardian?: string) {
    if (demo) {
      setNotice('Demo tidak menghantar e-mel. Jemputan memerlukan Supabase Auth sebenar.');
      return;
    }
    setBusy(true);
    try {
      const r = await apiFetch('/api/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, role: inviteRole, guardianId: guardian }),
      });
      const j = (await r.json().catch(() => null)) as { error?: string } | null;
      if (!r.ok) throw new Error(j?.error || 'Jemputan gagal');
      setNotice('Jemputan dihantar melalui Supabase Auth.');
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Jemputan gagal');
    } finally {
      setBusy(false);
    }
  }
  function classesScreen() {
    return (
      <>
        <Card
          title="Kurikulum"
          subtitle="Program, unit pembelajaran dan pilihan penilaian"
          action={
            academic && (
              <div className="button-row compact">
                <button
                  onClick={() =>
                    setDialog({
                      title: 'Tambah program',
                      operation: 'program',
                      fields: [
                        {
                          name: 'subject_id',
                          label: 'Subjek',
                          options: options('subjects', 'name'),
                        },
                        { name: 'code', label: 'Kod program' },
                        { name: 'name', label: 'Nama program' },
                      ],
                    })
                  }
                >
                  <Plus size={15} />
                  Program
                </button>
                <button
                  onClick={() =>
                    setDialog({
                      title: 'Tambah pilihan tap penilaian',
                      operation: 'option',
                      fields: [
                        {
                          name: 'subject_id',
                          label: 'Subjek',
                          options: options('subjects', 'name'),
                        },
                        {
                          name: 'group_code',
                          label: 'Kumpulan',
                          options: [
                            ['skill', 'Kemahiran'],
                            ['participation', 'Penglibatan'],
                            ['focus', 'Fokus latihan'],
                            ['home_practice', 'Latihan rumah'],
                          ],
                        },
                        { name: 'code', label: 'Kod' },
                        { name: 'label', label: 'Label paparan' },
                        { name: 'sort_order', label: 'Susunan', type: 'number', value: '0' },
                      ],
                      transform: (v) => ({ ...v, sort_order: Number(v.sort_order) }),
                    })
                  }
                >
                  <Plus size={15} />
                  Pilihan tap
                </button>
                <button
                  className="primary"
                  onClick={() =>
                    setDialog({
                      title: 'Tambah unit kurikulum',
                      operation: 'unit',
                      fields: [
                        {
                          name: 'program_id',
                          label: 'Program',
                          options: options('programs', 'name'),
                        },
                        { name: 'code', label: 'Kod' },
                        { name: 'name', label: 'Nama unit' },
                        { name: 'outcome', label: 'Hasil pembelajaran', optional: true },
                        { name: 'sort_order', label: 'Susunan', type: 'number', value: '0' },
                      ],
                      transform: (v) => ({ ...v, sort_order: Number(v.sort_order) }),
                    })
                  }
                >
                  <Plus size={15} />
                  Tambah unit
                </button>
              </div>
            )
          }
        >
          <Table
            headers={['Program', 'Unit', 'Hasil pembelajaran']}
            rows={all('curriculum_units')
              .filter((u) =>
                matches({ ...u, program: String(lookup('programs', u.program_id, 'name')) }),
              )
              .map((u) => [
                lookup('programs', u.program_id, 'name'),
                String(u.name),
                String(u.outcome || 'Belum ditetapkan'),
              ])}
          />
        </Card>
      </>
    );
  }
  // Butang Selesai bulan (satu untuk semua murid): wajib ditekan sebelum elaun bulan itu dibayar.
  // Rekod tidak dikunci; elaun tetap dikira daripada sesi yang direkod pada bulan itu sahaja.
  function monthCloseCard() {
    const today = klDate(new Date().toISOString());
    if (month > today.slice(0, 7)) return null;
    const closed = monthClosure(visible, activeTutor, month);
    const mine = allowances.filter((r) => r.tutorId === activeTutor && r.payable_sen > 0);
    const summary = `${mine.length} sesi direkod · elaun ${formatMoney(allowanceOf(activeTutor))}`;
    const open = canCloseMonth(month, today);
    return (
      <Card
        title={`Selesai bulan · ${monthLabel(month)}`}
        subtitle={
          closed
            ? `${summary}. Rekod bulan ini dikunci. Jika perlu pembetulan, minta admin Buka semula.`
            : `${summary}. Elaun dibayar ikut sesi yang direkod bulan ini sahaja, dan hanya selepas butang Selesai ditekan.`
        }
        // Belum Selesai: kad dan butang merah supaya tutor perasan.
        className={`month-close${closed ? '' : ' pending'}`}
        action={
          closed ? (
            <span className="badge success">
              <Check size={14} /> Dikunci · Selesai {dateLabel(String(closed.closed_at))}
            </span>
          ) : (
            <button
              className="primary alert-button"
              disabled={busy || !open}
              onClick={() =>
                setDialog({
                  title: `Selesai ${monthLabel(month)} · ${summary} · selepas ini rekod bulan ini dikunci`,
                  operation: 'close_month',
                  fields: [],
                  transform: () => ({ period: month }),
                })
              }
            >
              <Check size={16} />
              Selesai {monthLabel(month)}
            </button>
          )
        }
      >
        {!closed && !open && (
          <p className="schedule-note">
            Butang Selesai dibuka pada hari terakhir bulan (
            {dateLabel(`${closeOpensOn(month)}T12:00:00+08:00`)}) dan masih boleh ditekan pada bulan
            berikutnya.
          </p>
        )}
        {!closed && open && (
          <p className="schedule-note alert">
            Wajib tekan Selesai selepas semua kelas {monthLabel(month)} direkod. Elaun bulan ini
            tidak boleh dibayar selagi butang ini belum ditekan. Selepas ditekan, rekod bulan ini
            dikunci.
          </p>
        )}
      </Card>
    );
  }
  function calendarScreen() {
    if (role === 'tutor') {
      const mineList = rel.activeClassIdsByTutor.get(activeTutor) || [];
      const mineSet = new Set<unknown>(mineList);
      const rows = mineList.flatMap((cid) => rel.activeEnrollmentsByClass.get(cid) || []);
      const sub = page.split('/')[1] || '';
      // Kelas yang sudah direkod bulan dipilih (sama seperti senarai "Kelas telah dilaksanakan").
      const recorded = monthlySessions
        .filter((s) => mineSet.has(s.class_id) && s.status === 'completed')
        .sort((a, b) => String(b.starts_at).localeCompare(String(a.starts_at)));
      // Nama murid kelas itu (kelas kumpulan: dua nama pertama + bilangan selebihnya).
      const who = (cid: unknown) => {
        const names = (rel.activeEnrollmentsByClass.get(cid) || [])
          .map((e) => lookup('students', e.student_id))
          .sort((x, y) => x.localeCompare(y));
        return names.length > 2
          ? `${names.slice(0, 2).join(', ')} +${names.length - 2}`
          : names.join(', ') || '—';
      };
      const pending = unrecordedSlots(visible, activeTutor, mineList);
      const tabs = (
        <div className="subtabs session-tabs" role="tablist" aria-label="Paparan kehadiran">
          {[
            ['', 'Rekod kehadiran'],
            ['semua', `Semua kelas bulan ini (${recorded.length})`],
            ...(pending.length || sub === 'belum'
              ? [['belum', `Slot belum direkod (${pending.length})`]]
              : []),
          ].map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={sub === id}
              className={sub === id ? 'active' : ''}
              onClick={() => go(id ? `calendar/${id}` : 'calendar')}
            >
              {label}
            </button>
          ))}
        </div>
      );
      // Slot jadual lepas yang belum direkod (bulan semasa & bulan lepas yang belum Selesai).
      if (sub === 'belum') {
        return (
          <>
            {tabs}
            <Card
              title="Slot jadual belum direkod"
              subtitle="Tekan Rekod jika kelas berlangsung. Jika tidak berlangsung, biarkan — slot tidak dicaj dan tidak masuk laporan."
            >
              {!pending.length && <Empty text="Semua slot jadual lepas sudah diuruskan." />}
              <Table
                headers={['Tarikh', 'Masa', 'Murid · Program', '']}
                rows={pending.map((s) => [
                  dateLabel(String(s.starts_at)),
                  timeLabel(String(s.starts_at)),
                  <span key="w" className="cell-stack">
                    <strong>{who(s.class_id)}</strong>
                    <small>{lookup('classes', s.class_id, 'name')}</small>
                  </span>,
                  <button key="o" className="text-link" onClick={() => go(`sessions/${s.id}`)}>
                    Rekod <ChevronRight size={16} />
                  </button>,
                ])}
              />
            </Card>
          </>
        );
      }
      // Senarai kelas seorang murid: lihat sahaja; ubah rekod hanya melalui Edit.
      if (sub && sub !== 'semua') {
        if (!mineSet.has(sub)) return <Empty text="Kelas tidak ditemui atau bukan kelas anda." />;
        return (
          <>
            <div className="class-log-head">
              <button className="text-link" onClick={() => go('calendar')}>
                <ChevronLeft size={16} /> Kembali ke rekod kehadiran
              </button>
              <h3>{who(sub)}</h3>
              <small>{lookup('classes', sub, 'name')}</small>
            </div>
            {sessionHistory(
              sub,
              undefined,
              <button className="primary" onClick={() => addSessionFor(sub)}>
                <Plus size={16} />
                Rekod kelas baharu
              </button>,
            )}
          </>
        );
      }
      if (sub === 'semua') {
        const marks = (sid: unknown) => {
          const own = rel.attendanceBySession.get(sid) || [];
          if (own.length <= 1) return statusLabels[String(own[0]?.status)] || '—';
          const n = new Map<string, number>();
          for (const a of own) {
            const l = statusLabels[String(a.status)] || String(a.status);
            n.set(l, (n.get(l) || 0) + 1);
          }
          return [...n].map(([l, c]) => `${l} ${c}`).join(' · ');
        };
        const shown = recorded.filter((s) =>
          matches({
            id: '',
            name: `${who(s.class_id)} ${lookup('classes', s.class_id, 'name')}`,
            attendance: marks(s.id),
          }),
        );
        return (
          <>
            {monthCloseCard()}
            {tabs}
            <Card
              title="Semua kelas bulan ini"
              subtitle={`${recorded.length} kelas direkod pada ${monthLabel(month)} · semak sebelum tekan Selesai`}
            >
              {!shown.length && (
                <Empty text={`Belum ada kelas direkod pada ${monthLabel(month)}.`} />
              )}
              <Table
                headers={['Tarikh', 'Masa', 'Murid · Program', 'Kehadiran', '']}
                rows={shown.map((s) => [
                  dateLabel(String(s.starts_at)),
                  timeLabel(String(s.starts_at)),
                  <span key="w" className="cell-stack">
                    <strong>{who(s.class_id)}</strong>
                    <small>{lookup('classes', s.class_id, 'name')}</small>
                  </span>,
                  s.extra ? (
                    <span key="m">
                      {marks(s.id)} <span className="pill">Tambahan</span>
                    </span>
                  ) : (
                    marks(s.id)
                  ),
                  <button key="o" className="text-link" onClick={() => go(`sessions/${s.id}`)}>
                    Lihat / Edit <ChevronRight size={16} />
                  </button>,
                ])}
              />
            </Card>
          </>
        );
      }
      const recordedByClass = new Map<unknown, number>();
      for (const s of recorded)
        recordedByClass.set(s.class_id, (recordedByClass.get(s.class_id) || 0) + 1);
      return (
        <>
          {monthCloseCard()}
          {tabs}
          <Card title="Rekod kehadiran" subtitle="Tekan nama murid untuk merekod kelas">
            <div className="student-picker">
              {rows
                .filter((e) =>
                  matches({
                    id: '',
                    name: lookup('students', e.student_id),
                    program: lookup('classes', e.class_id, 'name'),
                  }),
                )
                .map((e) => {
                  const c = byId('classes').get(e.class_id);
                  const counts = classCounts(e.class_id);
                  const name = lookup('students', e.student_id);
                  const listed = recordedByClass.get(e.class_id) || 0;
                  return (
                    <div key={e.id} className="student-card">
                      <button
                        className="student-main"
                        onClick={() => void openStudentSession(e.class_id)}
                      >
                        <span className="avatar">{name.slice(0, 1)}</span>
                        <span>
                          <strong>{name}</strong>
                          <small>
                            {lookup('programs', c?.program_id, 'name')}
                            {c?.flexible ? ' · Jadual fleksibel' : ''}
                          </small>
                          <QuotaBar
                            done={counts.done}
                            quota={counts.quota}
                            carry={counts.carry}
                            label={monthLabel(month)}
                          />
                        </span>
                      </button>
                      <div className="student-actions">
                        <button
                          className="student-record"
                          aria-label={`Rekod kelas baharu untuk ${name}`}
                          onClick={() => void openStudentSession(e.class_id)}
                        >
                          <Plus size={16} /> Rekod kelas baharu
                        </button>
                        <button
                          className="student-list"
                          aria-label={`Senarai kelas ${name} (${listed})`}
                          onClick={() => go(`calendar/${e.class_id}`)}
                        >
                          <List size={16} /> Senarai ({listed})
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
            {!rows.length && <Empty text="Belum ada murid. Daftar murid di menu Murid." />}
          </Card>
        </>
      );
    }
    // Pentadbir hanya melihat ringkasan bulan dan sesi hari ini; butiran penuh di profil tutor.
    const live = monthlySessions.filter(
      (x) => !['cancelled', 'rescheduled'].includes(String(x.status)),
    );
    const nowMs = Date.now();
    const today = klDate(new Date().toISOString());
    // Sesi hari ini (tarikh KL) tidak bergantung pada bulan yang dipilih.
    const todays = all('class_sessions')
      .filter(
        (x) =>
          !['cancelled', 'rescheduled'].includes(String(x.status)) &&
          klDate(String(x.starts_at)) === today,
      )
      .sort((x, y) => String(x.starts_at).localeCompare(String(y.starts_at)));
    // Tab Hari ini hanya menyenaraikan tutor yang ada sekurang-kurangnya satu sesi hari ini.
    const todayTutors = [...new Set(todays.map((x) => String(x.tutor_id)))];
    const attendanceOf = (sid: unknown) => {
      const mark = rel.attendanceBySession.get(sid)?.[0];
      return mark ? statusLabels[String(mark.status)] : '—';
    };
    return (
      <>
        {metricCards([
          ['Dijadualkan', live.length, `Bulan ${month}`],
          ['Selesai', live.filter((x) => x.status === 'completed').length, 'Telah direkod tutor'],
          [
            'Belum direkod',
            live.filter(
              (x) => x.status !== 'completed' && new Date(String(x.ends_at)).getTime() < nowMs,
            ).length,
            'Masa sesi sudah berlalu',
          ],
          ['Hari ini', todays.length, 'Sesi hari ini'],
        ])}
        {/* Tab khas setiap tutor: lihat sesi dan elaun bulan ini, tiada kelulusan satu persatu. */}
        <div className="subtabs session-tabs" role="tablist" aria-label="Pilih tutor">
          {[
            ['today', 'Hari ini'] as [string, string],
            ['students', 'Semua murid'] as [string, string],
            ...all('staff_profiles')
              .filter(
                (t) =>
                  t.role === 'tutor' &&
                  t.active !== false &&
                  (sessionTab !== 'today' || todayTutors.includes(String(t.id))),
              )
              .map((t) => [String(t.id), String(t.display_name)] as [string, string]),
          ].map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={sessionTab === id}
              className={sessionTab === id ? 'active' : ''}
              onClick={() => {
                setSessionTab(id);
                setReviewClass('');
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {sessionTab === 'today' ? (
          <Card
            title="Sesi hari ini"
            subtitle={
              todayTutors.length
                ? `${todayTutors.length} tutor ada sesi hari ini · pilih tab tutor untuk semua sesinya bulan ini`
                : 'Pilih Semua murid atau tab tutor untuk sesi bulan ini'
            }
          >
            {todays.length ? (
              <div className="today-tutors">
                {todayTutors
                  .map((tid) => [tid, lookup('staff_profiles', tid, 'display_name')])
                  .sort((x, y) => x[1].localeCompare(y[1]))
                  .map(([tid, name]) => {
                    const own = todays.filter((x) => x.tutor_id === tid);
                    return (
                      <section className="today-tutor" key={tid} aria-label={name}>
                        <header>
                          <h3>{name}</h3>
                          <span>{own.length} sesi</span>
                          <button
                            className="text-link"
                            onClick={() => {
                              setSessionTab(tid);
                              setReviewClass('');
                            }}
                          >
                            Sesi bulan ini <ChevronRight size={16} />
                          </button>
                        </header>
                        <Table
                          headers={['Masa', 'Murid · Program', 'Status', 'Kehadiran', '']}
                          rows={own
                            .filter((x) =>
                              matches({
                                id: '',
                                name: lookup('classes', x.class_id, 'name'),
                                attendance: attendanceOf(x.id),
                              }),
                            )
                            .map((x) => [
                              timeLabel(String(x.starts_at)),
                              lookup('classes', x.class_id, 'name'),
                              <Badge key="s" value={x.status} />,
                              attendanceOf(x.id),
                              <button
                                key="o"
                                className="text-link"
                                onClick={() => go(`sessions/${x.id}`)}
                              >
                                Lihat <ChevronRight size={16} />
                              </button>,
                            ])}
                        />
                      </section>
                    );
                  })}
              </div>
            ) : (
              <Empty text="Tiada sesi hari ini." />
            )}
          </Card>
        ) : (
          (() => {
            // Semakan mengikut murid: satu baris setiap murid · program, semak semua sesinya sekali gus.
            const byTutor = sessionTab !== 'students';
            const scoped = live.filter((x) => !byTutor || x.tutor_id === sessionTab);
            const classIds = [...new Set(scoped.map((x) => String(x.class_id)))].sort((x, y) =>
              lookup('classes', x, 'name').localeCompare(lookup('classes', y, 'name')),
            );
            const countMarks = (ss: Row[], statuses: string[]) =>
              ss.filter((x) =>
                (rel.attendanceBySession.get(x.id) || []).some((a) =>
                  statuses.includes(String(a.status)),
                ),
              ).length;
            const review = classIds.includes(reviewClass) ? reviewClass : '';
            const reviewed = scoped
              .filter((x) => x.class_id === review)
              .sort((x, y) => String(x.starts_at).localeCompare(String(y.starts_at)));
            const commentOf = (sid: unknown) => rel.commentBySession.get(sid) || '—';
            return (
              <>
                <Card
                  title={
                    byTutor ? lookup('staff_profiles', sessionTab, 'display_name') : 'Semua murid'
                  }
                  subtitle={`Bulan ${month} · tekan Semak untuk melihat semua kelas seorang murid`}
                  action={
                    byTutor && (
                      <button className="text-link" onClick={() => go(`tutors/${sessionTab}`)}>
                        Profil tutor <ChevronRight size={16} />
                      </button>
                    )
                  }
                >
                  <Table
                    headers={[
                      'Murid · Program',
                      ...(byTutor ? [] : ['Tutor']),
                      'Selesai',
                      'Hadir',
                      'Tidak hadir',
                      'Cuti bermaklum',
                      'Elaun',
                      '',
                    ]}
                    rows={classIds
                      .filter((cid) => matches({ id: cid, name: lookup('classes', cid, 'name') }))
                      .map((cid) => {
                        const ss = scoped.filter((x) => x.class_id === cid);
                        const done = ss.filter((x) => x.status === 'completed').length;
                        const pay = allowanceByClass.get(cid) || 0;
                        return [
                          <strong key="n">{lookup('classes', cid, 'name')}</strong>,
                          ...(byTutor
                            ? []
                            : [lookup('staff_profiles', ss[0]?.tutor_id, 'display_name')]),
                          `${done} / ${ss.length}`,
                          countMarks(ss, ['present', 'late', 'makeup']),
                          countMarks(ss, ['absent']),
                          countMarks(ss, ['excused']),
                          formatMoney(pay),
                          <button
                            key="r"
                            className={review === cid ? 'primary' : 'secondary'}
                            onClick={() => setReviewClass(review === cid ? '' : cid)}
                          >
                            {review === cid ? 'Tutup' : 'Semak'}
                          </button>,
                        ];
                      })}
                  />
                </Card>
                {review && (
                  <Card
                    title={`Semakan: ${lookup('classes', review, 'name')}`}
                    subtitle={`Semua kelas bulan ${month} · ${reviewed.filter((x) => x.status === 'completed').length} selesai daripada ${reviewed.length}`}
                    action={
                      <button className="secondary" onClick={() => setReviewClass('')}>
                        Tutup semakan
                      </button>
                    }
                  >
                    <Table
                      headers={['Tarikh', 'Masa', 'Kehadiran', 'Ulasan tutor', 'Elaun']}
                      rows={reviewed.map((x) => {
                        const r = allowanceBySession.get(x.id);
                        return [
                          `${dateLabel(String(x.starts_at))}`,
                          timeLabel(String(x.starts_at)),
                          x.status === 'completed' ? attendanceOf(x.id) : 'Belum direkod',
                          <span key="c" className="review-comment">
                            {commentOf(x.id)}
                          </span>,
                          r ? formatMoney(r.payable_sen) : '—',
                        ];
                      })}
                    />
                  </Card>
                )}
              </>
            );
          })()
        )}
      </>
    );
  }
  function financeScreen() {
    const fees = feesMemo;
    const unbilled = fees.filter((f) => !f.guardianId);
    const noRate = fees.filter((f) => f.rate_sen === null);
    const today = klDate(new Date().toISOString());
    const feeRates = all('program_fee_rates').length
      ? all('program_fee_rates').filter((r) => !r.effective_to || String(r.effective_to) >= today)
      : feeReference.map(([program_code, duration_minutes, amount_sen]) => ({
          id: `${program_code}-${duration_minutes}`,
          program_code,
          duration_minutes,
          amount_sen,
        }));
    return (
      <>
        {/* Satu baris setiap keluarga: kotak sesi dibayar setiap anak + satu butang "Sudah bayar". */}
        <Card
          title={`Yuran keluarga · ${monthLabel(month)}`}
          subtitle="Tekan Sudah bayar dan masukkan amaun yang diterima. Lebihan menjadi kredit sesi; baki yang tidak cukup untuk satu sesi disimpan sebagai kredit wang dan ditolak daripada bayaran seterusnya. Sesi yang dibayar tetapi belum dilaksanakan menjadi sesi ganti tutor bulan depan."
          action={
            academic && (
              <button
                className="primary"
                disabled={busy || !fees.length}
                onClick={() => void mutate('generate_session_invoices', { billing_period: month })}
              >
                <FileText size={16} />
                Jana semua invois
              </button>
            )
          }
        >
          {(unbilled.length > 0 || noRate.length > 0) && (
            <div className="inline-note">
              {unbilled.length > 0 &&
                `${new Set(unbilled.map((f) => f.studentId)).size} murid tiada penjaga bil — pautkan penjaga di profil murid supaya invois dapat dijana. `}
              {noRate.length > 0 &&
                `${noRate.length} baris tiada harga sesi untuk program/tempohnya.`}
            </div>
          )}
          {(() => {
            const families = [
              ...new Set(
                all('student_guardians')
                  .filter((l) => l.is_billing_contact)
                  .map((l) => String(l.guardian_id)),
              ),
            ]
              .map((gid) => {
                const kids = billingKids(gid);
                const tutors = [
                  ...new Set(kids.flatMap((k) => rel.tutorsByStudent.get(k.id) || [])),
                ];
                return { gid, kids, tutors };
              })
              .filter(
                (f) =>
                  f.kids.length &&
                  matches({
                    id: '',
                    name: lookup('guardians', f.gid),
                    kids: f.kids.map((k) => k.full_name).join(' '),
                    tutors: f.tutors.join(' '),
                  }),
              )
              .sort((a, b) => lookup('guardians', a.gid).localeCompare(lookup('guardians', b.gid)));
            return families.length ? (
              <div className="family-pay-list">
                {families.map(({ gid, kids }) => {
                  const owed = kids.reduce((n, k) => n + childDue(k.id), 0);
                  const money = familyMoneyCredit(visible, gid);
                  return (
                    <section className="family-pay" key={gid} aria-label={lookup('guardians', gid)}>
                      <header>
                        <strong>{lookup('guardians', gid)}</strong>
                        <span className={owed ? 'family-owed due' : 'family-owed'}>
                          {owed ? `Baki ${formatMoney(owed)}` : 'Tiada baki'}
                        </span>
                        {money > 0 && (
                          <span className="family-owed money-credit">
                            Kredit wang {formatMoney(money)}
                          </span>
                        )}
                        {finance && familyPayments(gid).length > 0 && (
                          <button
                            className="pay-button edit-pay"
                            disabled={busy}
                            onClick={() => editFamilyPaymentForm(gid)}
                          >
                            <Pencil size={14} />
                            Betulkan
                          </button>
                        )}
                        {finance && (
                          <button
                            className="pay-button"
                            disabled={busy}
                            onClick={() => familyPaymentForm(gid)}
                          >
                            <Check size={15} />
                            Sudah bayar
                          </button>
                        )}
                      </header>
                      {kids.map((k) => {
                        const kidTutors = rel.tutorsByStudent.get(k.id) || [];
                        const kidPrograms = programsOf(k.id)
                          .map((p) => p.program)
                          .join(', ');
                        return (
                          <div className="family-pay-kid" key={k.id}>
                            <span>
                              {String(k.full_name)}
                              <small>
                                {[
                                  kidPrograms,
                                  kidTutors.length ? `Tutor: ${kidTutors.join(', ')}` : '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </small>
                            </span>
                            <PayBox stats={payStatsOf(k.id)} compact />
                          </div>
                        );
                      })}
                    </section>
                  );
                })}
              </div>
            ) : (
              <Empty text="Tiada keluarga sepadan." />
            );
          })()}
        </Card>
        <div className="metrics">
          {[
            ['Jumlah dibilkan', invoiceTotals.invoiced],
            ['Bayaran diperuntukkan', invoiceTotals.paid],
            ['Baki belum bayar', invoiceTotals.outstanding],
          ].map(([l, v]) => (
            <div className="metric" key={String(l)}>
              <span>{l}</span>
              <strong>{formatMoney(Number(v))}</strong>
              <small>Invois aktif · {month}</small>
            </div>
          ))}
        </div>
        <details className="more-tools finance-more">
          <summary>Lagi pilihan · butiran yuran, kadar dan senarai invois</summary>
          <Card
            title="Butiran yuran ikut program"
            subtitle={`Ikut sesi yang dijalankan · ${month}. Hadir, Lewat, Ganti dan Tidak hadir dicaj; Cuti bermaklum tidak.`}
          >
            <Table
              headers={['Murid', 'Program', 'Sesi dicaj', 'Harga sesi', 'Jumlah', 'Penjaga bil']}
              rows={fees
                .filter((f) =>
                  matches({
                    id: f.studentId,
                    name: f.student,
                    program: f.program,
                    tutor: (rel.tutorsByStudent.get(f.studentId) || []).join(' '),
                    guardian: f.guardianId ? lookup('guardians', f.guardianId) : '',
                  }),
                )
                .map((f) => {
                  const tutors = rel.tutorsByStudent.get(f.studentId) || [];
                  return [
                    <span key="n" className="guardian-cell">
                      <strong>{f.student}</strong>
                      {tutors.length > 0 && <small>Tutor: {tutors.join(', ')}</small>}
                    </span>,
                    `${f.program} (${f.minutes} minit)`,
                    f.sessions,
                    f.rate_sen === null ? 'Tiada harga' : formatMoney(f.rate_sen),
                    formatMoney(f.total_sen),
                    f.guardianId ? lookup('guardians', f.guardianId) : 'Tiada',
                  ];
                })}
            />
            {fees.length > 0 && (
              <p className="tab-total">
                Jumlah yuran bulan ini:{' '}
                <strong>{formatMoney(fees.reduce((n, f) => n + f.total_sen, 0))}</strong>
              </p>
            )}
          </Card>
          <Card title="Kadar yuran" subtitle="Harga sesi untuk ibu bapa (Borang Pendaftaran AQR)">
            <Table
              headers={['Program', 'Tempoh', 'Harga sesi', ...(finance ? [''] : [])]}
              rows={feeRates.map((r) => [
                String(
                  all('programs').find((p) => p.code === r.program_code)?.name || r.program_code,
                ),
                `${r.duration_minutes} minit`,
                formatMoney(Number(r.amount_sen)),
                ...(finance
                  ? [
                      all('program_fee_rates').some((x) => x.id === r.id) ? (
                        <button
                          key="e"
                          className="text-link"
                          disabled={busy}
                          onClick={() => editRateForm('fee', r as Row)}
                        >
                          Edit
                        </button>
                      ) : (
                        ''
                      ),
                    ]
                  : []),
              ])}
            />
          </Card>
          <Card
            title="Invois & baki"
            subtitle="Cari mengikut ibu bapa, murid, tutor atau no. invois"
            action={
              <button className="primary" onClick={invoiceForm}>
                <Plus size={16} />
                Cipta invois
              </button>
            }
          >
            {(() => {
              const studentsOf = (i: Row) => {
                const ids = rel.itemsByInvoice.get(i.id);
                return [
                  ...new Set(
                    ids?.length ? ids : rel.allStudentIdsByGuardian.get(i.guardian_id) || [],
                  ),
                ];
              };
              const tutorsOf = (studentIds: unknown[]) => [
                ...new Set(studentIds.flatMap((sid) => rel.tutorsByStudent.get(sid) || [])),
              ];
              const q = deferredInvoiceQuery.trim().toLowerCase();
              const items = all('invoices')
                .map((i) => {
                  const studentIds = studentsOf(i);
                  const students = studentIds.map((id) => lookup('students', id));
                  const tutors = tutorsOf(studentIds);
                  return {
                    i,
                    b: rel.invoiceBalanceMap.get(i.id) || {
                      invoiced: Number(i.total_sen || 0),
                      paid: 0,
                      outstanding: Number(i.total_sen || 0),
                    },
                    students,
                    tutors,
                    haystack: [i.number, lookup('guardians', i.guardian_id), ...students, ...tutors]
                      .join(' ')
                      .toLowerCase(),
                  };
                })
                .filter((x) =>
                  matches({
                    ...x.i,
                    guardian: lookup('guardians', x.i.guardian_id),
                    students: x.students.join(' '),
                    tutors: x.tutors.join(' '),
                  }),
                )
                .filter((x) => !q || q.split(/\s+/).every((part) => x.haystack.includes(part)));
              const isVoid = (i: Row) => i.status === 'void';
              const due = items.filter(
                (x) => !isVoid(x.i) && (x.i.status === 'draft' || x.b.outstanding > 0),
              );
              const done = items.filter((x) => !isVoid(x.i) && !due.includes(x));
              const voided = items.filter((x) => isVoid(x.i));
              const rowsOf = (list: typeof items) =>
                list.map(({ i, b, students, tutors }) => [
                  <span key="n" className="guardian-cell">
                    <strong>{String(i.number)}</strong>
                    {/^sessions:.+:\d+$/.test(String(i.idempotency_key ?? '')) && (
                      <small>Invois tambahan</small>
                    )}
                  </span>,
                  <span key="g" className="guardian-cell">
                    {lookup('guardians', i.guardian_id)}
                    {(students.length > 0 || tutors.length > 0) && (
                      <small>
                        {[students.join(', '), tutors.length ? `Tutor: ${tutors.join(', ')}` : '']
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    )}
                  </span>,
                  <span key="j" className="guardian-cell">
                    {formatMoney(b.invoiced)}
                    {b.paid > 0 && b.outstanding > 0 && (
                      <small>Dibayar {formatMoney(b.paid)}</small>
                    )}
                  </span>,
                  formatMoney(b.outstanding),
                  <Badge key="s" value={i.status} />,
                  <div key="act" className="button-row compact">
                    {b.outstanding > 0 && !['draft', 'void'].includes(String(i.status)) && (
                      <button
                        className="pay-button"
                        disabled={busy}
                        onClick={() => markInvoicePaid(i, b.outstanding)}
                      >
                        <Check size={15} />
                        Yuran telah dibayar
                      </button>
                    )}
                    <a
                      key="print"
                      className="text-link"
                      target="_blank"
                      rel="noreferrer"
                      href={`/api/document?type=invoice&id=${i.id}${demo ? '&demo=1' : ''}`}
                      onClick={(e) => {
                        if (isStatic()) {
                          e.preventDefault();
                          void import('@/lib/student-reports')
                            .then(async ({ financialPdf }) =>
                              downloadBlob(
                                new Blob(
                                  [await financialPdf(i, 'invoice', demo, invoiceExtra(i))],
                                  {
                                    type: 'application/pdf',
                                  },
                                ),
                                fileName(
                                  ['Invois', i.number, lookup('guardians', i.guardian_id)],
                                  'pdf',
                                ),
                              ),
                            )
                            .catch(() => setNotice('Dokumen gagal dijana.'));
                        }
                      }}
                    >
                      Cetak / PDF
                    </a>
                  </div>,
                ]);
              const headers = ['Invois', 'Ibu bapa · murid', 'Jumlah', 'Baki', 'Status', ''];
              return (
                <>
                  <div className="delivery-tools">
                    <label className="delivery-search">
                      <Search size={16} aria-hidden="true" />
                      <input
                        type="search"
                        aria-label="Cari invois"
                        placeholder="Cari ibu bapa, murid, tutor atau no. invois…"
                        value={invoiceQuery}
                        onChange={(e) => setInvoiceQuery(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="pay-columns invoice-columns">
                    <PayColumn
                      title="Belum bayar"
                      tone="due"
                      summary={`${due.length} invois · baki ${formatMoney(due.reduce((n, x) => n + x.b.outstanding, 0))}`}
                    >
                      {due.length ? (
                        <Table headers={headers} rows={rowsOf(due)} />
                      ) : (
                        <Empty text={q ? 'Tiada padanan.' : 'Tiada invois belum bayar.'} />
                      )}
                    </PayColumn>
                    <PayColumn
                      title="Sudah bayar"
                      tone="done"
                      summary={`${done.length} invois · ${formatMoney(done.reduce((n, x) => n + x.b.paid, 0))}`}
                    >
                      {done.length ? (
                        <Table headers={headers} rows={rowsOf(done)} />
                      ) : (
                        <Empty text={q ? 'Tiada padanan.' : 'Belum ada invois dibayar.'} />
                      )}
                    </PayColumn>
                  </div>
                  {voided.length > 0 && (
                    <details className="more-tools">
                      <summary>Invois dibatalkan ({voided.length})</summary>
                      <Table headers={headers} rows={rowsOf(voided)} />
                    </details>
                  )}
                </>
              );
            })()}
          </Card>
          {/* Muat naik bukti memerlukan fungsi pelayan; hanya papar jika ada bayaran menunggu semakan. */}
          {!isStatic() && all('payments').some((p) => p.status === 'pending_verification') && (
            <Card title="Bukti bayaran (admin)">
              {all('payments')
                .filter((p) => p.status === 'pending_verification')
                .map((p) => (
                  <label className="file-label" key={p.id}>
                    {String(p.reference || p.id)} · Pilih JPG / PNG / PDF
                    <input
                      type="file"
                      accept="image/jpeg,image/png,application/pdf"
                      disabled={demo || busy}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void uploadProof(p.id, file);
                      }}
                    />
                  </label>
                ))}
            </Card>
          )}
          <Card
            title="Sejarah bayaran & resit"
            subtitle="Rekod bayaran yuran yang telah direkodkan"
          >
            {(() => {
              const receiptByPayment = new Map(all('receipts').map((r) => [r.payment_id, r]));
              return (
                <Table
                  headers={['Tarikh', 'Penjaga', 'Amaun', 'Kaedah', 'Status', 'Tindakan']}
                  rows={all('payments')
                    .map((p) => {
                      const sIds = rel.allStudentIdsByGuardian.get(p.guardian_id) || [];
                      const students = [...new Set(sIds.map((id) => lookup('students', id)))];
                      const tutors = [
                        ...new Set(sIds.flatMap((id) => rel.tutorsByStudent.get(id) || [])),
                      ];
                      return { p, students, tutors };
                    })
                    .filter(({ p, students, tutors }) =>
                      matches({
                        ...p,
                        guardian: lookup('guardians', p.guardian_id),
                        students: students.join(' '),
                        tutors: tutors.join(' '),
                      }),
                    )
                    .map(({ p, students, tutors }) => {
                      const receipt = receiptByPayment.get(p.id);
                      return [
                        p.paid_on ? dateLabel(String(p.paid_on)) : '—',
                        <span key="g" className="guardian-cell">
                          {lookup('guardians', p.guardian_id)}
                          {(students.length > 0 || tutors.length > 0) && (
                            <small>
                              {[
                                students.join(', '),
                                tutors.length ? `Tutor: ${tutors.join(', ')}` : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </small>
                          )}
                        </span>,
                        formatMoney(Number(p.amount_sen)),
                        paymentMethods.find(([v]) => v === p.method)?.[1] ?? String(p.method),
                        <Badge key="s" value={p.status} />,
                        <div key="act" className="button-row compact">
                          {receipt && (
                            <a
                              className="text-link"
                              target="_blank"
                              rel="noreferrer"
                              href={`/api/document?type=receipt&id=${receipt.id}${demo ? '&demo=1' : ''}`}
                              onClick={(e) => {
                                if (isStatic()) {
                                  e.preventDefault();
                                  void import('@/lib/student-reports')
                                    .then(async ({ financialPdf }) =>
                                      downloadBlob(
                                        new Blob(
                                          [
                                            await financialPdf(
                                              receipt,
                                              'receipt',
                                              demo,
                                              receiptExtra(receipt),
                                            ),
                                          ],
                                          { type: 'application/pdf' },
                                        ),
                                        fileName(
                                          [
                                            'Resit',
                                            receipt.number ||
                                              dateLabel(
                                                String(
                                                  receipt.created_at || new Date().toISOString(),
                                                ),
                                              ),
                                          ],
                                          'pdf',
                                        ),
                                      ),
                                    )
                                    .catch(() => setNotice('Dokumen gagal dijana.'));
                                }
                              }}
                            >
                              Resit PDF
                            </a>
                          )}
                          {p.status === 'verified' && (
                            <button
                              className="text-link danger"
                              onClick={() =>
                                setDialog({
                                  title: 'Balikkan bayaran · sejarah kekal',
                                  operation: 'reverse',
                                  fields: [
                                    { name: 'reason', label: 'Sebab pembalikan (min. 5 aksara)' },
                                  ],
                                  transform: (v) => ({ ...v, pid: p.id }),
                                })
                              }
                            >
                              Pembalikan
                            </button>
                          )}
                        </div>,
                      ];
                    })}
                />
              );
            })()}
          </Card>
        </details>
      </>
    );
  }
  // Maklumat untuk PDF invois/resit (nama penjaga, butiran, bayaran).
  const paymentMethods: [string, string][] = [
    ['bank_transfer', 'Pindahan bank'],
    ['duitnow_qr', 'DuitNow QR'],
    ['cash', 'Tunai'],
    ['other', 'Lain-lain'],
  ];
  // Satu langkah: baki invois ditanda dibayar; rujukan pilihan; resit dijana.
  // Satu langkah: baki invois ditanda dibayar; rujukan pilihan; resit dijana (invois manual).
  const markInvoicePaid = (i: Row, due: number) =>
    setDialog({
      title: `Yuran telah dibayar · ${String(i.number)} · ${formatMoney(due)}`,
      operation: 'invoice_paid',
      fields: [
        {
          name: 'paid_on',
          label: 'Tarikh bayaran',
          type: 'date',
          value: klDate(new Date().toISOString()),
        },
        {
          name: 'payment_method',
          label: 'Kaedah',
          options: paymentMethods,
          value: 'bank_transfer',
        },
        {
          name: 'payment_ref',
          label: 'No. rujukan',
          optional: true,
          placeholder: 'Kosongkan jika tiada',
        },
      ],
      transform: (v) => ({
        inv: i.id,
        paid_on: v.paid_on,
        payment_method: v.payment_method,
        payment_ref: v.payment_ref || '',
      }),
    });
  // Baki anak bulan ini: baki invois, atau sesi belum dibayar × harga sesi jika invois belum dijana.
  const childDue = (sid: unknown) => {
    const fee = classFee(visible, primaryClass(visible, sid), `${month}-01`);
    return Math.max(childOwed(visible, sid, month), payStatsOf(sid).unpaid * (fee || 0));
  };
  // Anak bil seorang penjaga (tidak diarkibkan).
  const billingKids = (gid: unknown) => rel.billingKidsByGuardian.get(gid) || [];
  // "Sudah bayar": satu amaun keluarga (kosong = baki penuh); tarikh lalai hari ini. Sistem melunaskan
  // baki invois dahulu; lebihan menjadi kredit sesi; sesi dibayar yang belum dilaksanakan menjadi sesi
  // ganti tutor (migrasi 52).
  const familyPaymentForm = (gid: unknown) => {
    const kids = billingKids(gid);
    const owed = kids.reduce((n, k) => n + childDue(k.id), 0);
    // Kredit wang (migrasi 60) ditolak daripada baki; kosong = baki selepas kredit wang.
    const money = familyMoneyCredit(visible, gid);
    const toPay = Math.max(0, owed - money);
    const kidSummary = kids
      .map((k) => {
        const ts = rel.tutorsByStudent.get(k.id) || [];
        return ts.length ? `${String(k.full_name)} (${ts.join(', ')})` : String(k.full_name);
      })
      .join(', ');
    setDialog({
      title: `Sudah bayar · ${lookup('guardians', gid)}${kidSummary ? ` · ${kidSummary}` : ''}${owed ? ` · baki ${formatMoney(owed)}` : ''}${money ? ` · kredit wang ${formatMoney(money)}` : ''}`,
      operation: 'family_payment',
      fields: [
        {
          name: 'amount',
          // Tulisan pudar = baki sebagai nombor sahaja (tanpa RM); kosong = baki penuh.
          label: toPay
            ? `Amaun diterima (RM) · kosong = baki penuh${money ? ' selepas kredit wang' : ''}`
            : 'Amaun diterima (RM)',
          type: 'money',
          optional: true,
          placeholder: toPay ? String(toPay % 100 ? (toPay / 100).toFixed(2) : toPay / 100) : '72',
        },
        {
          name: 'paid_on',
          label: 'Tarikh bayaran',
          type: 'date',
          value: klDate(new Date().toISOString()),
        },
      ],
      transform: (v) => ({
        billing_period: month,
        guardian: gid,
        paid_on: v.paid_on,
        amount_sen: String(v.amount ?? '').trim() ? integerSen(String(v.amount).trim()) : null,
      }),
    });
  };
  // Bayaran disahkan seorang penjaga, terbaharu dahulu (untuk "Betulkan").
  const familyPayments = (gid: unknown) =>
    all('payments')
      .filter((p) => p.guardian_id === gid && p.status === 'verified')
      .sort(
        (a, b) =>
          String(b.paid_on).localeCompare(String(a.paid_on)) ||
          String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')),
      )
      .slice(0, 12);
  // "Betulkan" (migrasi 61): bayaran asal dibalikkan (sejarah kekal) dan direkod semula dengan amaun /
  // tarikh yang betul; amaun kosong = batalkan bayaran itu.
  const editFamilyPaymentForm = (gid: unknown) => {
    const list = familyPayments(gid);
    setDialog({
      title: `Betulkan bayaran · ${lookup('guardians', gid)}`,
      operation: 'edit_family_payment',
      fields: [
        {
          name: 'pid',
          label: 'Bayaran yang tersalah rekod',
          options: list.map((p) => [
            String(p.id),
            `${p.paid_on ? dateLabel(String(p.paid_on)) : '—'} · ${formatMoney(Number(p.amount_sen))}`,
          ]),
          value: list[0] ? String(list[0].id) : '',
        },
        {
          name: 'amount',
          label: 'Amaun sebenar diterima (RM) · kosong = batalkan bayaran ini',
          type: 'money',
          optional: true,
          placeholder: 'Contoh: 60',
        },
        {
          name: 'paid_on',
          label: 'Tarikh bayaran sebenar · kosong = kekalkan',
          type: 'date',
          optional: true,
        },
      ],
      transform: (v) => ({
        pid: v.pid,
        amount_sen: String(v.amount ?? '').trim() ? integerSen(String(v.amount).trim()) : null,
        paid_on: String(v.paid_on ?? '').trim() || null,
      }),
    });
  };
  const invoiceExtra = (i: Row) => ({
    guardian: lookup('guardians', i.guardian_id),
    items: all('invoice_items')
      .filter((x) => x.invoice_id === i.id)
      .map((x) => ({
        description: String(x.description),
        quantity: Number(x.quantity),
        unit_price_sen: Number(x.unit_price_sen),
        total_sen:
          Number(x.total_sen) ||
          Number(x.quantity) * Number(x.unit_price_sen) - Number(x.discount_sen || 0),
      })),
    paid_sen: invoiceBalance(i, all('payments'), all('payment_allocations')).paid,
    org: orgContact(),
  });
  const receiptExtra = (r: Row) => {
    const p = byId('payments').get(r.payment_id);
    return {
      guardian: p ? lookup('guardians', p.guardian_id) : '',
      payment: {
        paid_on: p?.paid_on ? String(p.paid_on) : undefined,
        method: p?.method ? String(p.method) : undefined,
        reference: p?.reference ? String(p.reference) : undefined,
      },
      org: orgContact(),
    };
  };
  // Payslip (penyata pendapatan) dan maklumat bank tutor.
  const orgContact = () => {
    const o = all('organizations')[0] || {};
    return { phone: o.phone ? String(o.phone) : '', address: o.address ? String(o.address) : '' };
  };
  const editPaymentDetails = (tid: string) => {
    const d: Record<string, unknown> =
      all('tutor_payment_details').find((x) => x.staff_id === tid) || {};
    setDialog({
      title: `Maklumat bayaran · ${lookup('staff_profiles', tid, 'display_name')}`,
      operation: 'save_payment_details',
      fields: [
        {
          name: 'job_title',
          label: 'Jawatan',
          value: String(d.job_title || 'Guru Online Part Time'),
        },
        { name: 'department', label: 'Jabatan', value: String(d.department || 'Al-Quran') },
        { name: 'bank_name', label: 'Nama bank', optional: true, value: String(d.bank_name || '') },
        {
          name: 'account_holder',
          label: 'Nama pemegang akaun',
          optional: true,
          value: String(d.account_holder || ''),
        },
        {
          name: 'account_number',
          label: 'No. akaun',
          optional: true,
          value: String(d.account_number || ''),
          pattern: '[0-9 \\-]{6,40}',
        },
      ],
      transform: (v) => ({
        staff_id: tid,
        job_title: v.job_title || '',
        department: v.department || '',
        bank_name: v.bank_name || '',
        account_holder: v.account_holder || '',
        account_number: v.account_number || '',
      }),
    });
  };
  // Bayaran elaun bulan dipilih (diindeks sekali dalam `rel`; rekod 'void' kekal sebagai sejarah).
  const tutorPayments = (tid: string) => rel.tutorPaymentsByKey.get(`${tid}\0${month}`) || [];
  const tutorPaidSen = (tid: string) =>
    tutorPayments(tid)
      .filter((p) => p.status === 'paid')
      .reduce((n, p) => n + Number(p.amount_sen), 0);
  const lastTutorPayment = (tid: string) =>
    tutorPayments(tid)
      .filter((p) => p.status === 'paid')
      .slice(-1)[0];
  const markTutorPaid = (tid: string) => {
    const due = allowanceOf(tid) - tutorPaidSen(tid);
    setDialog({
      title: `Elaun telah dibayar · ${lookup('staff_profiles', tid, 'display_name')} · ${formatMoney(due)}`,
      operation: 'tutor_paid',
      fields: [
        {
          name: 'paid_on',
          label: 'Tarikh bayaran',
          type: 'date',
          value: klDate(new Date().toISOString()),
        },
        {
          name: 'payment_ref',
          label: 'No. rujukan bank',
          optional: true,
          placeholder: 'Kosongkan jika tiada',
        },
      ],
      transform: (v) => ({
        staff_id: tid,
        period: month,
        amount_sen: due,
        sessions: allowances.filter((r) => r.tutorId === tid && r.payable_sen > 0).length,
        paid_on: v.paid_on,
        payment_ref: v.payment_ref || '',
      }),
    });
  };
  // Status bayaran elaun: Dibayar / Baki / butang "Elaun telah dibayar".
  const tutorPayStatus = (tid: string) => {
    const due = allowanceOf(tid);
    const paid = tutorPaidSen(tid);
    const last = lastTutorPayment(tid);
    if (paid > 0 && paid >= due)
      return (
        <span key="pay" className="badge success">
          Dibayar · {dateLabel(String(last?.paid_on))}
        </span>
      );
    // Elaun hanya boleh dibayar selepas tutor menekan Selesai bagi bulan itu.
    if (due - paid > 0 && !monthClosure(visible, tid, month))
      return (
        <span
          key="pay"
          className="badge danger"
          title="Tutor perlu tekan Selesai di Sesi & kehadiran"
        >
          Belum tekan Selesai
        </span>
      );
    if (!finance)
      return (
        <span key="pay" className="badge neutral">
          {paid > 0 ? `Baki ${formatMoney(due - paid)}` : 'Belum dibayar'}
        </span>
      );
    return (
      <button
        key="pay"
        className="pay-button"
        disabled={busy || due - paid <= 0}
        onClick={() => markTutorPaid(tid)}
      >
        <Check size={15} />
        {paid > 0 ? `Bayar baki ${formatMoney(due - paid)}` : 'Elaun telah dibayar'}
      </button>
    );
  };
  // Edit bayaran elaun (migrasi 62): rekod lama dibatalkan dengan sebab, rekod baharu dengan nilai betul.
  const editTutorPaymentForm = (p: Row) =>
    setDialog({
      title: `Edit bayaran elaun · ${lookup('staff_profiles', p.staff_id, 'display_name')} · ${monthLabel(String(p.period))}`,
      operation: 'edit_tutor_payment',
      fields: [
        {
          name: 'amount',
          label: 'Amaun sebenar dibayar (RM)',
          type: 'money',
          value: (Number(p.amount_sen) / 100).toFixed(2),
        },
        { name: 'paid_on', label: 'Tarikh bayar', type: 'date', value: String(p.paid_on || '') },
        {
          name: 'payment_ref',
          label: 'No. rujukan bank',
          optional: true,
          value: String(p.reference || ''),
        },
      ],
      transform: (v) => ({
        pid: p.id,
        amount_sen: integerSen(String(v.amount).trim()),
        paid_on: String(v.paid_on || '').trim() || null,
        payment_ref: String(v.payment_ref ?? '').trim(),
      }),
    });
  // Sejarah bayaran elaun bulan ini (termasuk yang dibatalkan) sebagai rujukan.
  const tutorPaymentHistory = (tid: string) =>
    tutorPayments(tid).length ? (
      <div className="pay-history">
        <h4>Rekod bayaran elaun · {monthLabel(month)}</h4>
        <Table
          headers={['Tarikh bayar', 'Amaun', 'Sesi', 'Rujukan', 'Status', '']}
          rows={tutorPayments(tid).map((p) => [
            dateLabel(String(p.paid_on)),
            formatMoney(Number(p.amount_sen)),
            String(p.sessions ?? '—'),
            String(p.reference || 'Tiada rujukan'),
            p.status === 'void' ? (
              <span key="s" className="badge neutral" title={String(p.void_reason || '')}>
                Dibatalkan
              </span>
            ) : (
              <span key="s" className="badge success">
                Dibayar
              </span>
            ),
            finance && p.status === 'paid' ? (
              <div key="v" className="button-row compact">
                <button className="text-link" onClick={() => editTutorPaymentForm(p)}>
                  Edit
                </button>
                <button
                  className="text-link danger"
                  onClick={() =>
                    setDialog({
                      title: 'Batal rekod bayaran elaun · rekod kekal sebagai sejarah',
                      operation: 'void_tutor_paid',
                      fields: [{ name: 'reason', label: 'Sebab (cth. tersilap tekan)' }],
                      transform: (v) => ({ pid: p.id, reason: v.reason }),
                    })
                  }
                >
                  Batal
                </button>
              </div>
            ) : (
              ''
            ),
          ])}
        />
      </div>
    ) : null;
  const downloadPayslip = async (tid: string) => {
    setBusy(true);
    setNotice('');
    try {
      const slip = buildPayslip(visible, tid, month);
      const paidOn = lastTutorPayment(tid)?.paid_on;
      downloadBlob(
        new Blob([await payslipPdf(slip, paidOn ? String(paidOn) : payDate, orgContact())], {
          type: 'application/pdf',
        }),
        payslipFileName(slip),
      );
    } catch {
      setNotice('Payslip gagal dijana. Cuba semula.');
    } finally {
      setBusy(false);
    }
  };
  const payslipBar = (tid?: string) => (
    <div className="payslip-bar">
      <label>
        Tarikh bayaran
        <input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
      </label>
      {tid ? (
        <button className="primary" disabled={busy} onClick={() => void downloadPayslip(tid)}>
          <FileText size={16} />
          {role === 'tutor' ? 'Muat turun payslip saya' : 'Muat turun payslip'}
        </button>
      ) : (
        <button
          className="primary"
          disabled={busy || !allowances.length}
          onClick={() =>
            void (async () => {
              setBusy(true);
              setNotice('');
              try {
                const ids = [...new Set(allowances.map((r) => r.tutorId))];
                downloadBlob(
                  await payslipsZip(
                    ids.map((id) => buildPayslip(visible, id, month)),
                    payDate,
                    orgContact(),
                  ),
                  fileName(['Payslip Semua Tutor', monthLabel(month)], 'zip'),
                );
              } catch {
                setNotice('ZIP payslip gagal dijana. Cuba semula.');
              } finally {
                setBusy(false);
              }
            })()
          }
        >
          <FileText size={16} />
          Payslip semua tutor (ZIP)
        </button>
      )}
      {tid && (
        <button className="secondary" onClick={() => editPaymentDetails(tid)}>
          {role === 'tutor' ? 'Maklumat bank saya' : 'Maklumat bank tutor'}
        </button>
      )}
    </div>
  );
  function allowanceScreen() {
    const total = allowances.reduce((n, r) => n + r.payable_sen, 0);
    const missing = allowances.filter((r) => r.rate_sen === null).length;
    // Carian: nama tutor, murid · program atau kehadiran.
    const rowMatch = (r: (typeof allowances)[number]) =>
      matches({ id: '', label: r.label, attendance: r.attendance });
    const tutorIds = [...new Set(allowances.map((r) => r.tutorId))].filter(
      (tid) =>
        matches({ id: '', name: String(lookup('staff_profiles', tid, 'display_name')) }) ||
        allowances.some((r) => r.tutorId === tid && rowMatch(r)),
    );
    return (
      <>
        {metricCards([
          [
            role === 'tutor' ? 'Elaun saya' : 'Jumlah perlu dibayar',
            formatMoney(total),
            `Bulan ${month}`,
          ],
          ['Sesi dibayar', allowances.filter((r) => r.payable_sen > 0).length, 'Sesi selesai'],
          [
            'Tidak dibayar',
            allowances.filter((r) => r.payable_sen === 0).length,
            'Cuti bermaklum / tiada kadar',
          ],
        ])}
        {missing > 0 && (
          <div className="inline-note">
            {missing} sesi tiada kadar elaun untuk program dan tempohnya. Semak senarai kadar di
            bawah.
          </div>
        )}
        <Card
          title={role === 'tutor' ? 'Elaun saya' : 'Elaun tutor'}
          subtitle="Dikira automatik. Hadir, Lewat, Ganti dan Tidak hadir dibayar; Cuti bermaklum tidak dibayar."
        >
          {role === 'tutor' && payslipBar(activeTutor)}
          {role === 'tutor' && (
            <div className="tab-total pay-row">
              <span>
                Status bayaran {monthLabel(month)}:{' '}
                <strong>
                  {lastTutorPayment(activeTutor)
                    ? `${formatMoney(tutorPaidSen(activeTutor))} dibayar pada ${dateLabel(String(lastTutorPayment(activeTutor)!.paid_on))}`
                    : 'Belum dibayar'}
                </strong>
              </span>
              {tutorPayStatus(activeTutor)}
            </div>
          )}
          {role === 'tutor' && tutorPaymentHistory(activeTutor)}
          {role === 'tutor' ? (
            <Table
              headers={['Tarikh', 'Murid · Program', 'Tempoh', 'Kehadiran', 'Elaun', '']}
              rows={allowances.filter(rowMatch).map((r) => [
                dateLabel(String(r.session.starts_at)),
                byId('classes').get(r.session.class_id)?.active === false ? (
                  <span key="l">
                    {r.label} <span className="pill">Diarkib</span>
                  </span>
                ) : (
                  r.label
                ),
                `${r.minutes} min`,
                r.attendance,
                r.rate_sen === null ? 'Tiada kadar' : formatMoney(r.payable_sen),
                <div key="a" className="button-row compact">
                  <button className="text-link" onClick={() => go(`sessions/${r.session.id}`)}>
                    Edit
                  </button>
                  {!['verified', 'approved', 'paid'].includes(String(r.session.review_status)) &&
                    !sessionLocked(visible, r.session) && (
                      <button
                        className="text-link danger"
                        onClick={() =>
                          setDialog({
                            title: `Padam kelas ${dateLabel(String(r.session.starts_at))}`,
                            operation: 'void_session',
                            fields: [],
                            transform: () => ({ sid: r.session.id }),
                          })
                        }
                      >
                        Padam
                      </button>
                    )}
                </div>,
              ])}
            />
          ) : (
            <>
              {/* Tab khas setiap tutor dalam Kewangan: semak paparan sahaja, tiada kelulusan. */}
              <div className="subtabs session-tabs" role="tablist" aria-label="Pilih tutor">
                {[
                  ['all', 'Semua tutor'] as [string, string],
                  ...all('staff_profiles')
                    .filter((t) => t.role === 'tutor' && t.active !== false)
                    .map((t) => [String(t.id), String(t.display_name)] as [string, string]),
                ].map(([id, label]) => (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={allowanceTab === id}
                    className={allowanceTab === id ? 'active' : ''}
                    onClick={() => setAllowanceTab(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {payslipBar(allowanceTab === 'all' ? undefined : allowanceTab)}
              {allowanceTab === 'all' ? (
                (() => {
                  // Dua lajur: dibayar = bayaran bulan ini > 0 dan menampung elaun penuh.
                  const isPaid = (tid: string) =>
                    tutorPaidSen(tid) > 0 && tutorPaidSen(tid) >= allowanceOf(tid);
                  const unpaid = tutorIds.filter((tid) => !isPaid(tid));
                  const paid = tutorIds.filter(isPaid);
                  const rowsOf = (ids: string[]) =>
                    ids.map((tid) => [
                      <strong key="n">{lookup('staff_profiles', tid, 'display_name')}</strong>,
                      allowanceCountByTutor.get(tid) || 0,
                      <strong key="t">{formatMoney(allowanceOf(tid))}</strong>,
                      tutorPayStatus(tid),
                      <button key="o" className="text-link" onClick={() => setAllowanceTab(tid)}>
                        Butiran <ChevronRight size={16} />
                      </button>,
                    ]);
                  const headers = ['Tutor', 'Sesi dibayar', 'Jumlah', 'Bayaran', ''];
                  return (
                    <div className="pay-columns allowance-columns">
                      <PayColumn
                        title="Belum dibayar"
                        tone="due"
                        summary={`${unpaid.length} tutor · baki ${formatMoney(unpaid.reduce((n, tid) => n + Math.max(0, allowanceOf(tid) - tutorPaidSen(tid)), 0))}`}
                      >
                        {unpaid.length ? (
                          <Table headers={headers} rows={rowsOf(unpaid)} />
                        ) : (
                          <Empty text="Semua elaun bulan ini sudah dibayar." />
                        )}
                      </PayColumn>
                      <PayColumn
                        title="Sudah dibayar"
                        tone="done"
                        summary={`${paid.length} tutor · ${formatMoney(paid.reduce((n, tid) => n + tutorPaidSen(tid), 0))}`}
                      >
                        {paid.length ? (
                          <Table headers={headers} rows={rowsOf(paid)} />
                        ) : (
                          <Empty text="Belum ada elaun dibayar bulan ini." />
                        )}
                      </PayColumn>
                    </div>
                  );
                })()
              ) : (
                <>
                  <div className="tab-total pay-row">
                    <span>
                      Jumlah perlu dibayar:{' '}
                      <strong>{formatMoney(allowanceOf(allowanceTab))}</strong>
                    </span>
                    {tutorPayStatus(allowanceTab)}
                  </div>
                  {/* Selesai bulan: rekod dikunci; Buka semula hanya sebelum elaun direkod dibayar. */}
                  {(() => {
                    const closed = monthClosure(visible, allowanceTab, month);
                    return (
                      <div className="pay-row month-lock-row">
                        <span>
                          Selesai {monthLabel(month)}:{' '}
                          <strong>
                            {closed
                              ? `Dikunci · ditekan ${dateLabel(String(closed.closed_at))}`
                              : 'Belum ditekan tutor'}
                          </strong>
                        </span>
                        {finance && closed && (
                          <button
                            disabled={busy || tutorPaidSen(allowanceTab) > 0}
                            title={
                              tutorPaidSen(allowanceTab) > 0
                                ? 'Batalkan rekod bayaran elaun dahulu'
                                : undefined
                            }
                            onClick={() =>
                              setDialog({
                                title: `Buka semula ${monthLabel(month)} · ${lookup('staff_profiles', allowanceTab, 'display_name')} · tutor boleh membetulkan rekod dan perlu tekan Selesai sekali lagi`,
                                operation: 'reopen_month',
                                fields: [],
                                transform: () => ({ staff_id: allowanceTab, period: month }),
                              })
                            }
                          >
                            Buka semula
                          </button>
                        )}
                      </div>
                    );
                  })()}
                  {/* Elaun khas tutor: tambahan/potongan setiap sesi atas kadar standard. */}
                  <div className="pay-row tutor-rate-row">
                    <span>
                      Elaun khas tutor:{' '}
                      <strong>
                        {(() => {
                          const r = tutorRate(allowanceTab);
                          if (!r || !Number(r.adjustment_sen)) return 'Tiada (kadar standard)';
                          const sen = Number(r.adjustment_sen);
                          return `${sen > 0 ? '+' : '−'}${formatMoney(Math.abs(sen))} setiap sesi mulai ${dateLabel(String(r.effective_from))}`;
                        })()}
                      </strong>
                    </span>
                    {finance && (
                      <button onClick={() => tutorRateForm(allowanceTab)}>
                        <Pencil size={15} />
                        Elaun khas tutor
                      </button>
                    )}
                  </div>
                  {tutorPaymentHistory(allowanceTab)}
                  <Table
                    headers={['Tarikh', 'Murid · Program', 'Tempoh', 'Kehadiran', 'Elaun', '']}
                    rows={allowances
                      .filter((r) => r.tutorId === allowanceTab && rowMatch(r))
                      .map((r) => [
                        dateLabel(String(r.session.starts_at)),
                        byId('classes').get(r.session.class_id)?.active === false ? (
                          <span key="l">
                            {r.label} <span className="pill">Diarkib</span>
                          </span>
                        ) : (
                          r.label
                        ),
                        `${r.minutes} min`,
                        r.attendance,
                        r.rate_sen === null ? 'Tiada kadar' : formatMoney(r.payable_sen),
                        <div key="a" className="button-row compact">
                          <button
                            className="text-link"
                            onClick={() => go(`sessions/${r.session.id}`)}
                          >
                            Edit
                          </button>
                          {!['verified', 'approved', 'paid'].includes(
                            String(r.session.review_status),
                          ) &&
                            !sessionLocked(visible, r.session) && (
                              <button
                                className="text-link danger"
                                onClick={() =>
                                  setDialog({
                                    title: `Padam kelas ${dateLabel(String(r.session.starts_at))}`,
                                    operation: 'void_session',
                                    fields: [],
                                    transform: () => ({ sid: r.session.id }),
                                  })
                                }
                              >
                                Padam
                              </button>
                            )}
                        </div>,
                      ])}
                  />
                </>
              )}
            </>
          )}
        </Card>
        <details className="more-tools">
          <summary>Kadar elaun mengikut program</summary>
          <Card
            title="Kadar elaun"
            subtitle="Kadar mengikut program dan tempoh sesi"
            action={
              finance && (
                <button className="primary" onClick={rateForm}>
                  <Plus size={16} />
                  Versi kadar
                </button>
              )
            }
          >
            <Table
              headers={['Program', 'Tempoh', 'Kadar', 'Berkuat kuasa', ...(finance ? [''] : [])]}
              rows={all('tutor_allowance_rates')
                .filter(
                  (r) =>
                    !r.effective_to || String(r.effective_to) >= klDate(new Date().toISOString()),
                )
                .map((r) => [
                  String(
                    all('programs').find((p) => p.code === r.program_code)?.name || r.program_code,
                  ),
                  `${r.duration_minutes} minit`,
                  formatMoney(Number(r.amount_sen)),
                  `Mulai ${dateLabel(String(r.effective_from))}`,
                  ...(finance
                    ? [
                        <button
                          key="e"
                          className="text-link"
                          disabled={busy}
                          onClick={() => editRateForm('allowance', r)}
                        >
                          Edit
                        </button>,
                      ]
                    : []),
                ])}
            />
          </Card>
        </details>
      </>
    );
  }
  function reportsScreen() {
    if (!report) return null;
    return (
      <>
        <Card title="Laporan Excel & CSV" subtitle="Pilih laporan, semak, kemudian muat turun">
          <div className="report-toolbar">
            <label>
              Jenis laporan
              <select
                value={report.code}
                onChange={(e) => setReportCode(e.target.value as ReportCode)}
              >
                {Object.entries(REPORTS)
                  .filter(([code]) => allowedReport(role, code as ReportCode))
                  .map(([code, label]) => (
                    <option key={code} value={code}>
                      {label}
                    </option>
                  ))}
              </select>
            </label>
            <div className="button-row">
              <button disabled={busy} onClick={() => exportReport('xlsx')}>
                <Download size={16} />
                Excel .xlsx
              </button>
              <button disabled={busy} onClick={() => exportReport('csv')}>
                CSV
              </button>
              <button onClick={() => exportReport('pdf')}>Cetak / PDF</button>
              {!isStatic() && (
                <button
                  disabled={busy || demo || !['owner', 'admin'].includes(role)}
                  onClick={() => exportReport('sheets')}
                >
                  Google Sheets
                </button>
              )}
            </div>
          </div>
          {(() => {
            // Pratonton dalam kotak skrol dengan carian; muat turun tetap mengandungi semua baris.
            const q = deferredReportQuery.trim().toLowerCase();
            const shown = q
              ? report.rows.filter((row) => row.some((v) => String(v).toLowerCase().includes(q)))
              : report.rows;
            return (
              <>
                <div className="report-meta">
                  <strong>{report.title}</strong>
                  <span>
                    {month} · {q ? `${shown.length} daripada ` : ''}
                    {report.rows.length} baris · {demo ? 'Demo rekaan' : 'Data berizin'}
                  </span>
                </div>
                <label className="report-search">
                  <Search size={16} aria-hidden="true" />
                  <input
                    type="search"
                    aria-label="Cari dalam laporan"
                    placeholder="Cari murid, tutor, program…"
                    value={reportQuery}
                    onChange={(e) => setReportQuery(e.target.value)}
                  />
                </label>
                <div className="report-scroll">
                  <Table
                    headers={report.headers.map((h) => h.replace('(sen)', '(RM)'))}
                    rows={shown.map((row) =>
                      row.map((v, i) =>
                        report.headers[i].includes('(sen)') && typeof v === 'number'
                          ? formatMoney(v)
                          : v,
                      ),
                    )}
                  />
                </div>
                <p className="footnote">
                  Pratonton boleh diskrol dalam kotak. Excel/CSV yang dimuat turun mengandungi semua{' '}
                  {report.rows.length} baris.
                </p>
              </>
            );
          })()}
        </Card>
        {all('export_jobs').length > 0 && (
          <details className="card export-history">
            <summary>Sejarah eksport ({all('export_jobs').length})</summary>
            <Table
              headers={['Laporan', 'Masa', 'Baris', 'Status']}
              rows={all('export_jobs').map((j) => [
                String(j.report_type),
                dateLabel(String(j.created_at)),
                Number(j.row_count || 0),
                <Badge key="s" value={j.status} />,
              ])}
            />
          </details>
        )}
        {!isStatic() && (
          <p className="footnote">
            PDF melalui dialog cetak pelayar. Google Sheets memerlukan sambungan OAuth dalam
            Tetapan.
          </p>
        )}
      </>
    );
  }
  function parentScreen() {
    const children =
      role === 'guardian'
        ? all('students')
        : all('students').filter((s) =>
            all('student_guardians').some(
              (g) => g.student_id === s.id && g.guardian_id === activeGuardian && g.portal_allowed,
            ),
          );
    const selected = children.find((s) => s.id === child) || children[0];
    if (!selected) return <Empty text="Tiada anak dipautkan kepada penjaga ini." />;
    const comments = all('generated_parent_comments').filter(
      (c) => c.student_id === selected.id && c.status === 'published',
    );
    const relatedInvoices = all('invoices').filter(
      (i) => i.guardian_id === activeGuardian && !['draft', 'void'].includes(String(i.status)),
    );
    return (
      <>
        <div className="parent-welcome">
          <HeartHandshake size={32} />
          <div>
            <p className="eyebrow">RUANG KELUARGA</p>
            <h1>Perjalanan ilmu anak anda</h1>
            <p>Ikuti kehadiran dan ulasan yang diterbitkan oleh tutor.</p>
          </div>
        </div>
        <div className="child-selector">
          {children.map((s) => (
            <button
              className={s.id === selected.id ? 'selected' : ''}
              key={s.id}
              onClick={() => setChild(s.id)}
            >
              <span className="avatar">{String(s.full_name).slice(0, 1)}</span>
              {String(s.full_name)}
              {s.id === selected.id && <Check size={16} />}
            </button>
          ))}
        </div>
        <Card
          title={`Pembelajaran ${selected.full_name}`}
          subtitle={`${comments.length} ulasan diterbitkan`}
        >
          {comments.map((c) => (
            <article className="progress-comment" key={c.id}>
              <div>
                <Badge value="published" />
                <span className="muted">Versi {String(c.template_version)}</span>
              </div>
              <p>{String(c.text)}</p>
            </article>
          ))}
          {!comments.length && <Empty text="Tutor belum menerbitkan ulasan untuk anak ini." />}
        </Card>
        <Card title="Kehadiran anak">
          <Table
            headers={['Tarikh', 'Kelas', 'Kehadiran']}
            rows={all('attendance')
              .filter((a) => a.student_id === selected.id)
              .map((a) => {
                const s = byId('class_sessions').get(a.session_id);
                return [
                  s ? dateLabel(String(s.starts_at)) : '—',
                  lookup('classes', s?.class_id, 'name'),
                  <Badge key="s" value={a.status} />,
                ];
              })}
          />
        </Card>
        <MonthlyReports
          data={visible}
          role={role}
          month={month}
          demo={demo}
          studentId={selected.id}
          onData={setData}
        />
        <Card
          title={`Sesi dibayar · ${String(selected.full_name)} · ${monthLabel(month)}`}
          subtitle="Kiraan sesi yang direkod tutor dan yang sudah dibayar bulan ini."
        >
          <PayBox stats={sessionPayStats(visible, selected.id, month)} />
        </Card>
        <Card title="Invois keluarga">
          <Table
            headers={['Invois', 'Jumlah', 'Baki', 'Status']}
            rows={relatedInvoices.map((i) => [
              String(i.number),
              formatMoney(Number(i.total_sen)),
              formatMoney(rel.invoiceBalanceMap.get(i.id)?.outstanding ?? Number(i.total_sen || 0)),
              <Badge key="status" value={i.status} />,
            ])}
          />
          <p className="footnote">
            Rekod bayaran untuk rujukan sahaja. Hubungi admin untuk sebarang pembetulan.
          </p>
        </Card>
        <Card title="Rekod bayaran yuran">
          <Table
            headers={['Tarikh', 'Rujukan', 'Amaun', 'Status']}
            rows={all('payments')
              .filter((p) => p.guardian_id === activeGuardian)
              .map((p) => [
                String(p.paid_on),
                String(p.reference || '—'),
                formatMoney(Number(p.amount_sen)),
                <Badge key="status" value={p.status} />,
              ])}
          />
        </Card>
      </>
    );
  }
  async function uploadProof(paymentId: string, file: File) {
    setBusy(true);
    try {
      const form = new FormData();
      form.set('paymentId', paymentId);
      form.set('file', file);
      const r = await apiFetch('/api/upload', { method: 'POST', body: form });
      const j = (await r.json().catch(() => null)) as { error?: string } | null;
      if (!r.ok) throw new Error(j?.error || 'Muat naik gagal');
      setNotice('Bukti berjaya dimuat naik untuk semakan.');
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Muat naik gagal');
    } finally {
      setBusy(false);
    }
  }
  function passwordCard(reminder = false, forced = false) {
    return (
      <Card
        title={
          forced
            ? 'Tukar kata laluan sementara'
            : reminder
              ? 'Tetapkan kata laluan anda'
              : 'Kata laluan log masuk'
        }
        subtitle={
          forced
            ? 'Admin telah menetapkan semula kata laluan anda. Tetapkan kata laluan baharu sebelum meneruskan.'
            : reminder
              ? 'Tetapkan kata laluan untuk log masuk ke portal.'
              : hasPassword
                ? 'Kata laluan sudah ditetapkan. Isi di bawah untuk menukarnya.'
                : 'Isi di bawah untuk menetapkan kata laluan log masuk anda.'
        }
      >
        <form
          className="invite-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const v = new FormData(form);
            const password = String(v.get('password'));
            if (password !== String(v.get('confirm')))
              return setNotice('Kata laluan dan pengesahan tidak sama.');
            const problem = passwordProblem(password);
            if (problem) return setNotice(problem);
            if (demo) {
              setMustChange(false);
              return setNotice('Demo: kata laluan tidak disimpan.');
            }
            setBusy(true);
            try {
              const r = await apiFetch('/api/password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password }),
              });
              const result = (await r.json().catch(() => null)) as { error?: string } | null;
              if (!r.ok) throw new Error(result?.error || 'Kata laluan tidak dapat disimpan.');
              form.reset();
              setHasPassword(true);
              setMustChange(false);
              setNotice('Kata laluan berjaya disimpan.');
            } catch (error) {
              setNotice(error instanceof Error ? error.message : 'Gagal menyimpan');
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Kata laluan baharu
            <input name="password" type="password" autoComplete="new-password" required />
          </label>
          <label>
            Ulang kata laluan
            <input name="confirm" type="password" autoComplete="new-password" required />
          </label>
          <button disabled={busy} type="submit">
            Simpan kata laluan
          </button>
        </form>
        <p className="footnote">
          Sekurang-kurangnya 10 aksara dengan huruf dan nombor. Jangan gunakan kata laluan yang
          mudah diteka seperti &quot;admin&quot;.
        </p>
      </Card>
    );
  }
  function settingsScreen() {
    const org = all('organizations')[0] || {};
    return (
      <>
        <Card title="Maklumat akademi" subtitle="Dipaparkan pada invois, resit dan payslip">
          <dl className="settings-list">
            <div>
              <dt>Nama akademi</dt>
              <dd>{String(org.name || ORGANIZATION)}</dd>
            </div>
            <div>
              <dt>Telefon / WhatsApp</dt>
              <dd>{String(org.phone || 'Belum diisi')}</dd>
            </div>
            <div>
              <dt>Alamat</dt>
              <dd>{String(org.address || 'Belum diisi')}</dd>
            </div>
            <div>
              <dt>Zon masa & mata wang</dt>
              <dd>Asia/Kuala_Lumpur · MYR</dd>
            </div>
          </dl>
          {role === 'owner' && (
            <button
              onClick={() =>
                setDialog({
                  title: 'Maklumat akademi',
                  operation: 'settings',
                  fields: [
                    {
                      name: 'phone',
                      label: 'Telefon (+60…)',
                      optional: true,
                      value: String(org.phone || ''),
                    },
                    {
                      name: 'address',
                      label: 'Alamat',
                      optional: true,
                      value: String(org.address || ''),
                    },
                  ],
                  transform: (v) => ({
                    name: ORGANIZATION,
                    phone: v.phone || null,
                    address: v.address || null,
                  }),
                })
              }
            >
              Kemaskini maklumat akademi
            </button>
          )}
        </Card>
        {role !== 'guardian' && passwordCard()}
        {!isStatic() && (
          <Card title="Google Sheets" subtitle="Sambungan Google Sheets">
            <GoogleStatus demo={demo} />
            <p>
              Sambungkan akaun Google untuk mencipta spreadsheet peribadi. Eksport Excel sentiasa
              tersedia.
            </p>
            <div className="button-row">
              <a
                className={`button ${demo ? 'disabled' : ''}`}
                href={demo ? undefined : '/api/google/connect'}
                aria-disabled={demo}
              >
                Hubungkan akaun Google
              </a>
              <button
                disabled={demo || busy}
                onClick={async () => {
                  const r = await apiFetch('/api/google/disconnect', { method: 'POST' });
                  setNotice(
                    r.ok ? 'Sambungan Google dibatalkan.' : 'Sambungan tidak dapat dibatalkan.',
                  );
                }}
              >
                Putuskan sambungan
              </button>
            </div>
          </Card>
        )}
        <Card title="Peranti ini">
          <p>Log keluar membatalkan sesi pada peranti ini. Sahkan semula untuk membuka sistem.</p>
          <button
            disabled={demo}
            onClick={async () => {
              const r = await apiFetch('/api/logout', { method: 'POST' });
              if (r.ok) window.location.href = loginPath();
              else setNotice('Log keluar gagal.');
            }}
          >
            <LogOut size={16} />
            Log keluar daripada peranti ini
          </button>
        </Card>
      </>
    );
  }
  // Tutor terlupa kata laluan: admin menaip kata laluan sementara; tutor wajib menukarnya.
  const resetTutorPassword = (tutor: Row) =>
    setDialog({
      title: `Reset kata laluan · ${String(tutor.display_name)}`,
      operation: 'reset_tutor_password',
      fields: [
        {
          name: 'temp_password',
          label: 'Kata laluan sementara (min. 8 aksara, huruf dan nombor)',
        },
      ],
      extra: (
        <div className="inline-note">
          Berikan kata laluan ini kepada tutor (contohnya melalui WhatsApp). Tutor log masuk dengan
          e-mel dan kata laluan ini, kemudian diminta menukarnya serta-merta.
        </div>
      ),
      transform: (v) => ({ staff_id: tutor.id, temp_password: v.temp_password }),
      after: () =>
        setNotice(
          `Kata laluan ${String(tutor.display_name)} telah ditetapkan semula. Tutor perlu menukarnya selepas log masuk.`,
        ),
    });
  // Padam tutor dengan pengesahan dua langkah: amaran + menaip nama tutor.
  const removeTutor = (tutor: Row) => {
    const name = String(tutor.display_name);
    const students = new Set(
      all('enrollments')
        .filter(
          (e) =>
            e.status === 'active' &&
            all('class_tutors').some(
              (t) => t.class_id === e.class_id && t.staff_id === tutor.id && !t.ends_on,
            ),
        )
        .map((e) => e.student_id),
    ).size;
    setDialog({
      title: `Padam tutor · ${name}`,
      operation: 'remove_tutor',
      fields: [
        {
          name: 'confirm',
          label: `Taip nama tutor untuk mengesahkan: ${name}`,
          pattern: name.replace(/[\^$.*+?()[\]{}|/]/g, '\\$&'),
          placeholder: name,
        },
      ],
      extra: (
        <div className="danger-note">
          <strong>Tindakan ini tidak boleh dibatalkan sendiri.</strong>
          <ul>
            <li>Akses tutor ke portal ditarik serta-merta.</li>
            <li>
              {students} murid tidak lagi mempunyai tutor; sesi akan datang yang belum direkod
              dibatalkan.
            </li>
            <li>Rekod kehadiran, laporan dan elaun yang lepas dikekalkan.</li>
          </ul>
        </div>
      ),
      transform: (v) => {
        if (v.confirm.trim() !== name) throw new Error('Nama tidak sepadan. Tutor tidak dipadam.');
        return { staff_id: tutor.id };
      },
      after: () => go('tutors'),
    });
  };
  // Paparan pentadbir berpusatkan tutor: senarai tutor, kemudian profil dengan murid dan sesi.
  function tutorsScreen() {
    const sessionsByTutor = new Map<unknown, Row[]>();
    for (const s of monthlySessions) {
      const list = sessionsByTutor.get(s.tutor_id);
      if (list) list.push(s);
      else sessionsByTutor.set(s.tutor_id, [s]);
    }
    const studentsOf = (tid: unknown) =>
      (rel.activeClassIdsByTutor.get(tid) || []).flatMap(
        (cid) => rel.activeEnrollmentsByClass.get(cid) || [],
      );
    const sessionsOf = (tid: unknown) =>
      [...(sessionsByTutor.get(tid) || [])].sort((x, y) =>
        String(x.starts_at).localeCompare(String(y.starts_at)),
      );
    const done = (ss: Row[]) => ss.filter((s) => s.status === 'completed').length;
    const tutors = all('staff_profiles').filter((t) => t.role === 'tutor' && t.active !== false);
    const tutorId = page.split('/')[1];
    const tutor = tutors.find((t) => t.id === tutorId);
    if (tutor) {
      const ss = sessionsOf(tutor.id);
      const enrol = studentsOf(tutor.id);
      return (
        <>
          <div className="profile-hero">
            <span className="avatar large">{String(tutor.display_name).slice(0, 1)}</span>
            <div>
              <h1>{String(tutor.display_name)}</h1>
              <Badge value={tutor.active ? 'active' : 'archived'} />
            </div>
            <div className="button-row">
              <button className="secondary" onClick={() => go('tutors')}>
                Semua tutor
              </button>
              {academic && Boolean(tutor.active) && (
                <button className="secondary" onClick={() => resetTutorPassword(tutor)}>
                  <KeyRound size={16} />
                  Reset kata laluan
                </button>
              )}
              {academic && (
                <button className="danger-button" onClick={() => removeTutor(tutor)}>
                  Padam tutor
                </button>
              )}
            </div>
          </div>
          <div className="metrics">
            {[
              ['Murid', new Set(enrol.map((e) => e.student_id)).size, 'Murid aktif'],
              ['Sesi selesai', done(ss), 'Telah dilaksanakan'],
              ['Elaun perlu dibayar', formatMoney(allowanceOf(tutor.id)), 'Dikira automatik'],
            ].map(([label, value, hint]) => (
              <div className="metric" key={String(label)}>
                <div className="metric-top">
                  <span>{label}</span>
                </div>
                <strong>{value}</strong>
                <small>{hint}</small>
              </div>
            ))}
          </div>
          <Card title="Murid" subtitle="Murid dan program yang diajar oleh tutor ini">
            <Table
              headers={['Murid', 'Program', 'Sesi selesai bulan ini', '']}
              rows={enrol.map((e) => {
                const c = byId('classes').get(e.class_id);
                return [
                  <strong key="n">{lookup('students', e.student_id)}</strong>,
                  lookup('programs', c?.program_id, 'name'),
                  done(ss.filter((s) => s.class_id === e.class_id)),
                  <button
                    key="o"
                    className="text-link"
                    onClick={() => go(`students/${e.student_id}`)}
                  >
                    Lihat murid <ChevronRight size={16} />
                  </button>,
                ];
              })}
            />
          </Card>
          {(() => {
            // Penjaga murid tutor ini sahaja (tidak bercampur dengan penjaga tutor lain).
            const kids = new Set(enrol.map((e) => e.student_id));
            const links = all('student_guardians').filter((l) => kids.has(l.student_id));
            const list = [...new Set(links.map((l) => l.guardian_id))]
              .map((gid) => byId('guardians').get(gid))
              .filter((g): g is Row => Boolean(g))
              .sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)));
            return (
              <details className="card guardian-box">
                <summary>
                  Penjaga murid tutor ini <span className="count-pill">{list.length}</span>
                </summary>
                {list.length ? (
                  <Table
                    headers={['Penjaga', 'WhatsApp', 'Anak (murid tutor ini)']}
                    rows={list.map((g) => [
                      <strong key="n">{String(g.full_name)}</strong>,
                      g.phone ? (
                        <a
                          key="wa"
                          className="wa-link"
                          href={whatsappUrl(g.phone)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {String(g.phone)}
                        </a>
                      ) : (
                        'Tiada'
                      ),
                      [
                        ...new Set(
                          links
                            .filter((l) => l.guardian_id === g.id)
                            .map((l) => lookup('students', l.student_id)),
                        ),
                      ].join(', '),
                    ])}
                  />
                ) : (
                  <Empty text="Tiada penjaga dipautkan kepada murid tutor ini." />
                )}
              </details>
            );
          })()}
          <Card title="Sesi bulan ini" subtitle="Kelas yang telah dilaksanakan">
            <Table
              headers={['Tarikh', 'Masa', 'Murid · Program', 'Tempoh', 'Kehadiran', 'Elaun', '']}
              rows={ss
                .filter((s) => s.status === 'completed')
                .map((s) => [
                  dateLabel(String(s.starts_at)),
                  timeLabel(String(s.starts_at)),
                  lookup('classes', s.class_id, 'name'),
                  `${(new Date(String(s.ends_at)).getTime() - new Date(String(s.starts_at)).getTime()) / 60000} min`,
                  <Badge key="s" value={rel.attendanceBySession.get(s.id)?.[0]?.status || '—'} />,
                  (() => {
                    const r = allowanceBySession.get(s.id);
                    return r ? formatMoney(r.payable_sen) : '—';
                  })(),
                  <button key="o" className="text-link" onClick={() => go(`sessions/${s.id}`)}>
                    Buka sesi <ChevronRight size={16} />
                  </button>,
                ])}
            />
          </Card>
        </>
      );
    }
    return (
      <Card title="Senarai tutor" subtitle={`Ringkasan bulan ${month}. Klik tutor untuk butiran.`}>
        <Table
          headers={['Tutor', 'Murid', 'Sesi selesai', 'Elaun bulan ini', 'Status', '']}
          rows={tutors.filter(matches).map((t) => {
            const ss = sessionsOf(t.id);
            return [
              <strong key="n">{String(t.display_name)}</strong>,
              new Set(studentsOf(t.id).map((e) => e.student_id)).size,
              done(ss),
              formatMoney(allowanceOf(t.id)),
              <Badge key="s" value={t.active ? 'active' : 'archived'} />,
              <div key="o" className="button-row">
                <button className="text-link" onClick={() => go(`tutors/${t.id}`)}>
                  Lihat <ChevronRight size={16} />
                </button>
                {academic && (
                  <button className="text-link danger" onClick={() => removeTutor(t)}>
                    Padam
                  </button>
                )}
              </div>,
            ];
          })}
        />
        {/* Jemputan kakitangan memerlukan fungsi pelayan; di Pages tutor memohon sendiri. */}
        {role === 'owner' && !isStatic() && (
          <form
            className="invite-form"
            onSubmit={(e) => {
              e.preventDefault();
              const v = new FormData(e.currentTarget);
              invite(String(v.get('email')), String(v.get('role')));
            }}
          >
            <label>
              E-mel kakitangan
              <input name="email" type="email" required />
            </label>
            <label>
              Peranan
              <select name="role">
                <option value="tutor">Tutor</option>
                <option value="admin">Admin</option>
              </select>
            </label>
            <button disabled={busy} type="submit">
              <Send size={16} />
              Jemput kakitangan
            </button>
          </form>
        )}
      </Card>
    );
  }
  return (
    <div className="app portal-theme">
      <a className="skip-link" href="#main">
        Langkau ke kandungan
      </a>
      {drawer && (
        <button
          className="drawer-backdrop"
          aria-label="Tutup latar menu"
          onClick={() => setDrawer(false)}
          tabIndex={-1}
        />
      )}
      {notifOpen && ['owner', 'admin'].includes(role) && (
        <>
          <button
            type="button"
            className="notif-backdrop"
            aria-label="Tutup panel notifikasi"
            onClick={() => setNotifOpen(false)}
            tabIndex={-1}
          />
          <section
            id="admin-notifications"
            className="notif-panel"
            role="dialog"
            aria-label="Notifikasi selesai tutor"
          >
            <div className="notif-head">
              <div>
                <h3>Tutor tekan Selesai</h3>
                <small>
                  {closureNotifications.length
                    ? `${closureNotifications.length} rekod · ${unpaidClosures} belum dibayar`
                    : 'Tiada notifikasi buat masa ini'}
                </small>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label="Tutup notifikasi"
                onClick={() => setNotifOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            {closureNotifications.length ? (
              <>
                <ul className="notif-list">
                  {closureNotifications.map((n) => (
                    <li key={n.id}>
                      <button
                        type="button"
                        className={`notif-item${freshNotifIds.has(n.id) ? ' fresh' : ''}`}
                        onClick={() => {
                          setMonth(n.period);
                          setReportTab('delivery');
                          setFocusReportTutor((prev) => ({
                            id: n.staffId,
                            seq: (prev?.seq || 0) + 1,
                          }));
                          setNotifOpen(false);
                          go('reports');
                        }}
                      >
                        <div className="notif-item-top">
                          <strong>{n.tutorName}</strong>
                          <span className="notif-item-tags">
                            {freshNotifIds.has(n.id) && (
                              <span className="notif-tag new">Baharu</span>
                            )}
                            <span className={`notif-tag ${n.paid ? 'paid' : 'unpaid'}`}>
                              {n.paid ? 'Sudah dibayar' : 'Belum dibayar'}
                            </span>
                          </span>
                        </div>
                        <span className="notif-item-meta">
                          {monthLabel(n.period)} · {n.sessions} sesi · Ditekan{' '}
                          {n.closedAt ? `${dateLabel(n.closedAt)}, ${timeLabel(n.closedAt)}` : '—'}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="notif-foot">
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => {
                      setReportTab('delivery');
                      setNotifOpen(false);
                      go('reports');
                    }}
                  >
                    Buka Laporan <ChevronRight size={16} />
                  </button>
                </div>
              </>
            ) : (
              <p className="notif-empty">Belum ada tutor yang menekan Selesai.</p>
            )}
          </section>
        </>
      )}
      <aside
        ref={sidebarRef}
        id="main-navigation"
        className={`sidebar ${drawer ? 'open' : ''}`}
        inert={mobileNavigation && !drawer}
        role={mobileNavigation && drawer ? 'dialog' : undefined}
        aria-modal={mobileNavigation && drawer ? true : undefined}
        aria-label="Menu utama"
      >
        <div className="sidebar-brand">
          {all('organizations')[0]?.logo_url ? (
            <img
              className="academy-logo"
              src={String(all('organizations')[0].logo_url)}
              alt="Logo rasmi akademi"
            />
          ) : (
            <span className="sidebar-emblem" aria-hidden="true">
              <img src={assetUrl('brand/aqr-emblem.png')} alt="" />
            </span>
          )}
          <span className="sidebar-brand-copy">
            <strong>
              AQR<span className="gold">.</span>
            </strong>
            <small>Akademi Al-Quran Ar-Riyadh</small>
          </span>
          <button
            className="mobile-only icon-button"
            aria-label="Tutup menu"
            onClick={() => setDrawer(false)}
          >
            <X />
          </button>
        </div>
        <nav aria-label="Navigasi utama">
          {groups.map(({ id, label, Icon, members }) => (
            <button
              key={id}
              className={group?.id === id ? 'active' : ''}
              aria-current={group?.id === id ? 'page' : undefined}
              onClick={() => go(members[0])}
            >
              <Icon size={19} aria-hidden="true" />
              <span>{label}</span>
              {group?.id === id && <span className="active-dot" aria-hidden="true" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="account">
            <span className="avatar">{name.slice(0, 1)}</span>
            <div>
              <strong>{demo ? 'Pengguna demo' : name}</strong>
              <small>{roleLabels[role]}</small>
            </div>
            <ShieldCheck size={18} />
          </div>
        </div>
      </aside>
      <div className="main-area">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="mobile-only icon-button"
              id="menu-toggle"
              aria-label="Buka menu"
              aria-controls="main-navigation"
              aria-expanded={drawer}
              onClick={() => setDrawer(true)}
            >
              <Menu />
            </button>
            <span>AQR</span>
            <ChevronRight size={14} />
            <strong>{title}</strong>
          </div>
          <div className="topbar-controls">
            {['owner', 'admin'].includes(role) && (
              <button
                type="button"
                className={`icon-button notif-button${unreadClosures.length ? ' has-unread' : ''}`}
                aria-label={
                  unreadClosures.length
                    ? `Notifikasi selesai tutor (${unreadClosures.length} baharu)`
                    : 'Notifikasi selesai tutor'
                }
                aria-expanded={notifOpen}
                aria-controls="admin-notifications"
                title="Notifikasi tutor tekan Selesai"
                onClick={toggleNotifications}
              >
                <MessageSquare size={19} aria-hidden="true" />
                {unreadClosures.length > 0 && (
                  <span className="notif-badge" aria-hidden="true">
                    {unreadClosures.length > 99 ? '99+' : unreadClosures.length}
                  </span>
                )}
              </button>
            )}
            {!demo && (
              <span className="workspace-role">
                <ShieldCheck size={16} aria-hidden="true" />
                {roleLabels[role]}
              </span>
            )}
            {demo && (
              <label className="role-select">
                <span className="sr-only">Pratonton peranan demo</span>
                <select
                  value={role}
                  onChange={(e) => {
                    const nextRole = e.target.value as Role;
                    setRole(nextRole);
                    setReportTab(
                      nextRole === 'guardian'
                        ? 'export'
                        : nextRole === 'tutor'
                          ? 'class'
                          : 'delivery',
                    );
                    go(nextRole === 'guardian' ? 'parent' : 'dashboard');
                  }}
                >
                  {Object.entries(roleLabels).map(([r, l]) => (
                    <option key={r} value={r}>
                      {l} · demo
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </header>
        {demo && (
          <div className="demo-banner">
            <CircleAlert size={16} />
            <span>
              <strong>MOD DEMO</strong> · Data rekaan. Perubahan dalam memori tab sahaja; muat
              semula akan menetapkan semula.
            </span>
            <a href={loginPath()}>
              Akses sebenar <ArrowUpRight size={14} />
            </a>
          </div>
        )}
        <main id="main" className="content">
          <div className="page-tools">
            <div>
              <h2>{group && group.members.length > 1 ? group.label : title}</h2>
              <p className="page-description">
                {section === 'dashboard'
                  ? 'Ringkasan akademi, dalam satu pandangan.'
                  : section === 'parent'
                    ? 'Ikuti kehadiran dan perkembangan anak anda.'
                    : section === 'students' || section === 'guardians' || section === 'classes'
                      ? 'Maklumat murid, penjaga dan pembelajaran.'
                      : section === 'calendar' || section === 'sessions'
                        ? 'Jadual kelas dan rekod pembelajaran.'
                        : section === 'reports'
                          ? 'Laporan dan rumusan pembelajaran bulanan.'
                          : section === 'finance' || section === 'allowance'
                            ? 'Semak rekod dan status bayaran bulan ini.'
                            : section === 'tutors'
                              ? 'Maklumat dan pengurusan tutor akademi.'
                              : 'Urus akaun dan pilihan akademi.'}
              </p>
              {group && group.members.length > 1 && (
                <div className="subtabs" role="tablist" aria-label={group.label}>
                  {group.members.map((m) => (
                    <button
                      key={m}
                      role="tab"
                      aria-selected={section === m}
                      className={section === m ? 'active' : ''}
                      onClick={() => go(m)}
                    >
                      {nav.find((n) => n[0] === m)?.[1]}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="filters">
              {searchable && (
                <label className="search">
                  <Search size={16} aria-hidden="true" />
                  <input
                    type="search"
                    aria-label="Cari rekod"
                    placeholder={
                      section === 'finance' || section === 'students'
                        ? 'Cari murid, tutor atau penjaga…'
                        : 'Cari rekod…'
                    }
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
              )}
              <div className={monthLocked ? 'month-filter locked' : 'month-filter'}>
                <CalendarDays size={16} aria-hidden="true" />
                <input
                  aria-label="Bulan laporan"
                  type="month"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                />
                <button
                  type="button"
                  className="month-lock"
                  aria-pressed={monthLocked}
                  aria-label={monthLocked ? 'Buka kunci bulan' : 'Kunci bulan ini'}
                  title={
                    monthLocked
                      ? `Bulan dikunci pada ${monthLabel(month)} — tekan untuk buka kunci`
                      : 'Kunci bulan ini supaya tidak kembali ke bulan semasa'
                  }
                  onClick={toggleMonthLock}
                >
                  {monthLocked ? <Lock size={15} /> : <LockOpen size={15} />}
                </button>
              </div>
            </div>
          </div>
          {notice && (
            <div className="notice" role="status">
              <CircleAlert size={18} />
              <span>{notice}</span>
              <button aria-label="Tutup makluman" onClick={() => setNotice('')}>
                <X size={16} />
              </button>
            </div>
          )}
          {mustChange ? (
            passwordCard(true, true)
          ) : !allowedPage ? (
            <Empty text="Halaman ini tidak tersedia bagi peranan anda." />
          ) : section === 'dashboard' ? (
            dashboard()
          ) : section === 'students' ? (
            studentsScreen()
          ) : section === 'guardians' ? (
            guardiansScreen()
          ) : section === 'tutors' ? (
            <>
              {!page.split('/')[1] && (
                <TutorApplications data={visible} onData={setData} demo={demo} />
              )}
              {tutorsScreen()}
            </>
          ) : section === 'classes' ? (
            classesScreen()
          ) : section === 'calendar' ? (
            calendarScreen()
          ) : section === 'finance' ? (
            financeScreen()
          ) : section === 'allowance' ? (
            allowanceScreen()
          ) : section === 'reports' ? (
            <>
              {academic && (
                <div className="subtabs" role="tablist" aria-label="Bahagian laporan">
                  {(
                    [
                      ['delivery', 'Hantar kepada ibu bapa'],
                      ['review', 'Semak & lulus laporan'],
                      ['certificate', 'Sijil khatam'],
                      ['export', 'Excel & CSV'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      role="tab"
                      aria-selected={reportTab === id}
                      className={reportTab === id ? 'active' : ''}
                      onClick={() => setReportTab(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {role === 'tutor' && (
                <div className="subtabs" role="tablist" aria-label="Bahagian laporan tutor">
                  {(
                    [
                      ['class', 'Laporan kelas murid saya'],
                      ['export', 'Excel & CSV'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      role="tab"
                      aria-selected={reportTab === id}
                      className={reportTab === id ? 'active' : ''}
                      onClick={() => setReportTab(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {academic && reportTab === 'delivery' && (
                <GuardianDelivery
                  data={visible}
                  month={month}
                  demo={demo}
                  onData={setData}
                  busy={busy}
                  onGenerate={() => void mutate('month_package', { billing_period: month })}
                  onGenerateFamilies={generateFamilies}
                  focusTutor={focusReportTutor}
                />
              )}
              {academic && reportTab === 'review' && (
                <MonthlyReports
                  data={visible}
                  role={role}
                  month={month}
                  demo={demo}
                  onData={setData}
                  focusTutor={focusReportTutor}
                />
              )}
              {academic && reportTab === 'certificate' && (
                <KhatamCertificatePanel data={visible} demo={demo} />
              )}
              {role === 'tutor' && reportTab === 'class' && (
                <TutorClassReports
                  data={visible}
                  month={month}
                  demo={demo}
                  onRemark={(st) => editRemark(st)}
                />
              )}
              {(role === 'guardian' || reportTab === 'export') && reportsScreen()}
            </>
          ) : section === 'parent' ? (
            parentScreen()
          ) : section === 'settings' ? (
            settingsScreen()
          ) : section === 'sessions' && currentSession ? (
            <SessionEditor
              key={currentSession.id}
              session={currentSession}
              data={visible}
              busy={busy}
              mutate={mutate}
              reschedule={rescheduleSession}
              onOpen={(sid) => go(`sessions/${sid}`)}
              month={month}
              notice={notice}
              onAdd={role === 'tutor' ? () => addSessionFor(currentSession.class_id) : undefined}
              linked={blockLinked(currentSession)}
              onSaved={
                role === 'tutor'
                  ? () => {
                      setSessionBlock(null);
                      go(tutorBack);
                    }
                  : undefined
              }
            />
          ) : (
            <Empty text="Sesi tidak ditemui atau akses tidak dibenarkan." />
          )}
          {section === 'sessions' &&
            currentSession &&
            sessionHistory(currentSession.class_id, currentSession.id)}
          {section === 'parent' && <ContactAdmin data={visible} />}{' '}
          {section === 'parent' && (
            <PublishedMilestones data={visible} student={child || all('students')[0]?.id || ''} />
          )}{' '}
          <AdditionalTools
            data={visible}
            role={role}
            section={section}
            month={month}
            demo={demo}
            open={setDialog}
            mutate={mutate}
          />
          <footer>
            {ORGANIZATION}
            <span>{demo ? 'Demo · semua identiti rekaan' : 'Rekod peribadi · akses berizin'}</span>
          </footer>
        </main>
      </div>
      {dialog && (
        <div
          className="modal-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDialog(null);
          }}
        >
          <section
            className="modal"
            onKeyDown={(event) => {
              if (event.key === 'Escape') setDialog(null);
              if (event.key === 'Tab') {
                const targets = Array.from(
                  event.currentTarget.querySelectorAll<HTMLElement>(
                    'button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href]',
                  ),
                );
                const first = targets[0],
                  last = targets[targets.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                  event.preventDefault();
                  last?.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                  event.preventDefault();
                  first?.focus();
                }
              }
            }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="dialog-title"
          >
            <div className="card-heading">
              <h2 id="dialog-title">{dialog.title}</h2>
              <button aria-label="Tutup borang" onClick={() => setDialog(null)}>
                <X size={18} />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const values = Object.fromEntries(
                  new FormData(e.currentTarget).entries(),
                ) as Record<string, string>;
                const warning = dialog.check?.(values);
                if (warning) {
                  setDialogWarning({ ...warning, values });
                  return;
                }
                submitDialog(dialog, values);
              }}
            >
              {dialog.fields.map((f) =>
                f.type === 'whatsapp' ? (
                  <PhoneField key={f.name} label={f.label} initial={f.value} />
                ) : f.type === 'guardian' ? (
                  <GuardianField
                    key={f.name}
                    choices={f.choices || []}
                    initialId={f.value}
                    tutorView={role === 'tutor'}
                  />
                ) : f.type === 'textarea' ? (
                  <label key={f.name}>
                    {f.label}
                    {f.optional && <small> (pilihan)</small>}
                    <textarea
                      autoFocus
                      name={f.name}
                      rows={6}
                      maxLength={1500}
                      required={!f.optional}
                      placeholder={f.placeholder}
                      defaultValue={f.value}
                    />
                  </label>
                ) : (
                  <label key={f.name}>
                    {f.label}
                    {f.optional && <small> (pilihan)</small>}
                    {f.options ? (
                      <select
                        autoFocus={dialog.fields[0] === f}
                        name={f.name}
                        required={!f.optional}
                        defaultValue={f.value ?? ''}
                      >
                        <option value="" disabled>
                          Pilih…
                        </option>
                        {f.options.map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        autoFocus={dialog.fields[0] === f}
                        name={f.name}
                        // Amaun ringgit: papan kekunci nombor; perpuluhan pilihan (72 atau 72.50).
                        type={f.type === 'money' ? 'text' : f.type || 'text'}
                        inputMode={f.type === 'money' ? 'decimal' : undefined}
                        required={!f.optional}
                        defaultValue={f.value}
                        min={f.type === 'number' ? 0 : undefined}
                        pattern={f.pattern}
                        placeholder={f.placeholder}
                        title={f.pattern ? 'Taip tepat seperti yang diminta' : undefined}
                      />
                    )}
                  </label>
                ),
              )}
              {dialog.extra}
              {!dialog.fields.length && (
                <p>
                  {dialog.operation === 'remove_student'
                    ? 'Murid dikeluarkan dan sesi akan datang dibatalkan. Rekod kehadiran dan elaun yang lepas dikekalkan — jika tersilap daftar/rekod, guna Edit/Tukar program atau padam kelas dahulu (jangan padam murid dan daftar semula supaya elaun tidak berganda).'
                    : dialog.operation === 'remove_program'
                      ? 'Program ini sahaja ditamatkan; murid dan program lain kekal. Sesi yang belum direkod dibatalkan; kehadiran dan elaun lepas dikekalkan.'
                      : dialog.operation === 'void_session'
                        ? 'Kelas ini dibatalkan: tidak dikira elaun dan ulasan ditarik daripada ibu bapa.'
                        : 'Sahkan tindakan ini. Rekod sejarah tidak dipadam.'}
                </p>
              )}
              {/* Ralat ditunjukkan dalam borang supaya tidak terlindung di belakang tetingkap. */}
              {notice && (
                <p role="alert" className="dialog-error">
                  {notice}
                </p>
              )}
              {dialogWarning && (
                <div role="alert" className="dialog-warning">
                  <p>{dialogWarning.message}</p>
                  <div className="button-row compact">
                    {dialogWarning.proceedLabel && (
                      <button
                        type="button"
                        className="primary"
                        disabled={busy}
                        onClick={() => {
                          const values = dialogWarning.values;
                          setDialogWarning(null);
                          submitDialog(dialog, values);
                        }}
                      >
                        {dialogWarning.proceedLabel}
                      </button>
                    )}
                    <button
                      type="button"
                      className={dialogWarning.proceedLabel ? '' : 'primary'}
                      onClick={() => {
                        const go = dialogWarning.action;
                        setDialog(null);
                        go();
                      }}
                    >
                      {dialogWarning.actionLabel}
                    </button>
                    <button type="button" onClick={() => setDialogWarning(null)}>
                      Tukar tarikh/jam
                    </button>
                  </div>
                </div>
              )}
              <button className="primary wide" type="submit" disabled={busy || !!dialogWarning}>
                {busy ? 'Menyimpan…' : demo ? 'Simpan dalam demo' : 'Simpan rekod'}
                <Check size={16} />
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
function SessionEditor({
  session,
  data,
  busy,
  mutate,
  reschedule,
  onOpen,
  month,
  notice,
  onAdd,
  onSaved,
  linked,
}: {
  session: Row;
  data: Dataset;
  busy: boolean;
  mutate: (operation: string, payload: Record<string, unknown>) => Promise<boolean>;
  reschedule: (session: Row, start: string, minutes?: number) => Promise<boolean>;
  onOpen: (sid: string) => void;
  month: string;
  notice?: string;
  onAdd?: () => void;
  // Selepas rekod disimpan (murid terakhir), rekod ditutup — tutor kembali ke senarai murid.
  onSaved?: () => void;
  // Sesi lain dalam blok berturut-turut: kehadiran dan penilaian yang sama disimpan untuk semuanya.
  linked?: Row[];
}) {
  const startIso = String(session.starts_at);
  const initialDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(
    new Date(startIso),
  );
  const initialTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(startIso));
  const initialMinutes = Math.max(
    5,
    Math.round((Date.parse(String(session.ends_at)) - Date.parse(startIso)) / 60000) || 30,
  );
  const [classDate, setClassDate] = useState(initialDate);
  const [classTime, setClassTime] = useState(initialTime);
  const [classMinutes, setClassMinutes] = useState(String(initialMinutes));
  const students = useMemo(() => {
    const enrolledIds = new Set(
      data.enrollments.filter((e) => e.class_id === session.class_id).map((e) => e.student_id),
    );
    return data.students.filter((s) => enrolledIds.has(s.id));
  }, [data.enrollments, data.students, session.class_id]);
  const sessionAttendanceByStudent = useMemo(() => {
    const map = new Map<unknown, Row>();
    for (const a of data.attendance) {
      if (a.session_id === session.id && !map.has(a.student_id)) map.set(a.student_id, a);
    }
    return map;
  }, [data.attendance, session.id]);
  // Rekod sedia ada dimuatkan semula supaya tutor boleh membetulkan kehadiran yang tersilap.
  const savedAttendance = (sid: unknown) =>
    String(sessionAttendanceByStudent.get(sid)?.status || '');
  const savedAssessment = (sid: unknown) => {
    const latest = data.generated_parent_comments
      .filter(
        (c) => c.session_id === session.id && c.student_id === sid && c.status !== 'retracted',
      )
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
    const sel = (latest?.selections || {}) as Partial<Assessment>;
    return sel.mastery === 'not_assessed' ? {} : sel;
  };
  // Tajuk/topik program teori: daripada rekod murid ini, atau topik sesi yang sudah diisi.
  const savedTopic = (sid: unknown) => {
    const latest = data.generated_parent_comments
      .filter(
        (c) => c.session_id === session.id && c.student_id === sid && c.status !== 'retracted',
      )
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
    return String(
      (latest?.selections as Partial<Assessment> | undefined)?.topic || session.topic || '',
    );
  };
  // Bacaan sesi (Iqra'/al-Quran) yang disimpan, atau kosong.
  const savedReading = (sid: unknown): Partial<Reading> =>
    (sessionAttendanceByStudent.get(sid)?.reading as Reading | null) || {};
  // Bacaan sesi terdahulu murid ini sebagai rujukan untuk menyambung (diindeks sekali).
  const previousReadingByStudent = useMemo(() => {
    const sessionStart = new Map<unknown, string>(
      data.class_sessions.map((x) => [x.id, String(x.starts_at || '')]),
    );
    const map = new Map<unknown, { reading: Reading; at: string }>();
    for (const a of data.attendance) {
      if (a.session_id === session.id || !hasReading(a.reading as Reading)) continue;
      const at = sessionStart.get(a.session_id) || '';
      if (!at || at >= startIso) continue;
      const cur = map.get(a.student_id);
      if (!cur || at > cur.at) map.set(a.student_id, { reading: a.reading as Reading, at });
    }
    return map;
  }, [data.attendance, data.class_sessions, session.id, startIso]);
  const previousReading = (sid: unknown) => previousReadingByStudent.get(sid);
  const [studentId, setStudentId] = useState(students[0]?.id || '');
  const [reading, setReading] = useState<Partial<Reading>>(savedReading(students[0]?.id));
  // Muka surat ditaip sebagai teks: "100" atau julat "100-102".
  const [pageText, setPageText] = useState(formatPages(savedReading(students[0]?.id)));
  const [attendance, setAttendance] = useState(savedAttendance(students[0]?.id));
  const [extraOk, setExtraOk] = useState(false);
  const [assessment, setAssessment] = useState<Partial<Assessment>>(
    savedAssessment(students[0]?.id),
  );
  const [topic, setTopic] = useState(savedTopic(students[0]?.id));
  const cls = data.classes.find((c) => c.id === session.class_id);
  const program = data.programs.find((p) => p.id === cls?.program_id);
  const subject = data.subjects.find((s) => s.id === program?.subject_id);
  const subjectSlug = String(subject?.slug || 'mengaji');
  const kind = readingKind(program?.code);
  // Program bukan bacaan al-Quran (KAFA, Bahasa Arab, Faraid, Tajwid, dll.): tutor menulis topik.
  const topicMode = !kind;
  const attendedNow = ['present', 'late', 'makeup'].includes(attendance);
  const topicText = topic.trim();
  const topicMissing = topicMode && attendedNow && !topicText;
  const lastTopic = useMemo(() => {
    if (!topicMode) return '';
    let latestAt = '';
    let best = '';
    for (const x of data.class_sessions) {
      if (x.class_id !== session.class_id || x.id === session.id) continue;
      const at = String(x.starts_at || '');
      const t = String(x.topic || '').trim();
      if (!t || at >= startIso) continue;
      if (!latestAt || at > latestAt) {
        latestAt = at;
        best = t;
      }
    }
    return best;
  }, [data.class_sessions, session.class_id, session.id, startIso, topicMode]);
  // Bacaan al-Quran (Kelancaran/Tahsin): tutor menaip muka surat sahaja; surah dan juzuk automatik.
  const autoSurah = kind === 'quran' && surahFromPage(program?.code);
  const autoReading = (r: Partial<Reading>): Partial<Reading> => ({
    kind: 'quran',
    page: r.page,
    page_to: r.page_to,
    last_ayah: r.last_ayah,
    ...(surahsOnPages(r.page, r.page_to) ?? {}),
  });
  const readingInput = (): Reading | undefined =>
    kind && attendedNow && hasReading(reading)
      ? ((autoSurah ? autoReading(reading) : { ...reading, kind }) as Reading)
      : undefined;
  // Bacaan: muka surat wajib. Pra Tahfiz/Tahfiz: surah juga wajib; ayat dan juzuk pilihan.
  const readingRequired =
    kind === 'quran' && attendedNow && autoSurah && !reading.page
      ? 'Isi muka surat dahulu'
      : kind === 'quran' && attendedNow && !autoSurah && (!reading.surah || !reading.page)
        ? 'Isi surah dan muka surat dahulu'
        : null;
  const pageFormatIssue =
    kind && attendedNow && pageText.trim() && !parsePages(pageText)
      ? 'Muka surat tidak sah (contoh: 100 atau 100-102)'
      : null;
  const readingIssue =
    pageFormatIssue || (readingInput() ? readingProblem(readingInput()!) : null) || readingRequired;
  const voided = ['cancelled', 'rescheduled'].includes(String(session.status));
  // Bulan sesi sudah Selesai: rekod dikunci sehingga admin Buka semula (migrasi 51).
  const monthLocked = sessionLocked(data, session);
  const locked =
    voided ||
    monthLocked ||
    ['verified', 'approved', 'paid'].includes(String(session.review_status));
  const pageField = (
    <label>
      <span>
        Muka surat{' '}
        {kind === 'quran' && (
          <small className="req" title="Wajib diisi">
            *
          </small>
        )}
      </span>
      <input
        type="text"
        inputMode="numeric"
        placeholder="cth 100-102"
        disabled={locked}
        value={pageText}
        onChange={(e) => {
          setPageText(e.target.value);
          const parsed = parsePages(e.target.value);
          setReading((r) => ({
            ...r,
            page: parsed?.page,
            page_to: parsed?.page_to,
            // Pra Tahfiz: cadangkan surah daripada muka surat jika belum dipilih (boleh diubah).
            ...(kind === 'quran' && !autoSurah && !r.surah && parsed?.page
              ? { surah: surahsOnPages(parsed.page)?.surah }
              : {}),
          }));
        }}
      />
    </label>
  );
  let preview = 'Pilih kehadiran dan penilaian untuk melihat ulasan.';
  let valid = false;
  // Penilaian adalah pilihan: tanpa sebarang tap, sesi disimpan sebagai "belum dinilai".
  const noAssessment =
    !assessment.mastery && !assessment.skill && !assessment.participation && !assessment.focus;
  const assessmentInput = (): Assessment => {
    const base: Assessment =
      ['absent', 'excused'].includes(attendance) || noAssessment
        ? { mastery: 'not_assessed' }
        : ({ ...assessment, reading: undefined } as Assessment);
    const r = readingInput();
    const withTopic = topicMode && attendedNow && topicText ? { ...base, topic: topicText } : base;
    return r ? { ...withTopic, reading: r } : withTopic;
  };
  try {
    if (attendance) {
      const input = assessmentInput();
      preview = generateComment(
        subjectSlug,
        attendance,
        input,
        data.assessment_options.filter((o) => o.subject_id === subject?.id),
      );
      valid = !readingIssue && !topicMissing;
    }
  } catch {
    /* Explicit choices required. */
  }
  // Kuota sebulan: rekod baharu melebihi kuota hanya disimpan selepas disahkan sebagai sesi tambahan.
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(classDate);
  const validTime = /^\d{2}:\d{2}$/.test(classTime);
  const safeDate = validDate ? classDate : initialDate;
  const safeTime = validTime ? classTime : initialTime;
  const monthQuota = classQuota(data, session.class_id, safeDate.slice(0, 7));
  const monthUsed = quotaUsed(data, session.class_id, safeDate.slice(0, 7), session.id);
  const blockSize = 1 + (linked?.length || 0);
  const overQuota =
    !session.extra &&
    countsTowardQuota(attendance) &&
    !data.attendance.some((a) => a.session_id === session.id && countsTowardQuota(a.status)) &&
    monthUsed + blockSize > monthQuota;
  if (overQuota && !extraOk) valid = false;
  if (!validDate || !validTime) valid = false;
  // Pilihan berbilang: medan jamak menyimpan semua pilihan; medan tunggal = pilihan pertama.
  const plural = {
    skill: 'skills',
    participation: 'participations',
    focus: 'focuses',
    practice: 'practices',
  } as const;
  const pickedOf = (field: keyof typeof plural) =>
    pickedCodes(assessment as Record<string, unknown>, plural[field], field);
  const toggle = (field: keyof typeof plural, value: string) =>
    setAssessment((a) => {
      const current = pickedCodes(a as Record<string, unknown>, plural[field], field);
      const next = current.includes(value)
        ? current.filter((x) => x !== value)
        : [...current, value];
      return { ...a, [plural[field]]: next.length ? next : undefined, [field]: next[0] };
    });
  // Penguasaan: satu tahap atau julat; mastery = tahap tertinggi.
  const levels =
    assessment.masteries ?? (typeof assessment.mastery === 'number' ? [assessment.mastery] : []);
  const toggleLevel = (n: number) =>
    setAssessment((a) => {
      const current =
        a.masteries ?? (typeof a.mastery === 'number' ? [a.mastery] : ([] as number[]));
      const next = (current.includes(n) ? current.filter((x) => x !== n) : [...current, n]).sort(
        (x, y) => x - y,
      );
      return {
        ...a,
        masteries: next.length ? next : undefined,
        mastery: next.length ? next[next.length - 1] : undefined,
      } as Partial<Assessment>;
    });
  const optionList = (
    field: keyof Assessment,
    fallback: readonly (readonly [string, string])[],
  ) => {
    const groupCode = field === 'practice' ? 'home_practice' : field;
    const configured = data.assessment_options
      .filter(
        (o) =>
          o.subject_id === subject?.id &&
          o.group_code === groupCode &&
          o.active &&
          o.rubric_version === '1',
      )
      .map((o) => [String(o.code), String(o.label)] as [string, string]);
    return configured.length ? configured : fallback;
  };
  const group = (
    title: string,
    field: keyof typeof plural,
    fallback: readonly (readonly [string, string])[],
  ) => (
    <fieldset>
      <legend>{title}</legend>
      <div className="chips">
        {optionList(field, fallback).map(([v, label]) => (
          <button
            type="button"
            key={v}
            disabled={locked}
            aria-pressed={pickedOf(field).includes(v)}
            className={pickedOf(field).includes(v) ? 'selected' : ''}
            onClick={() => toggle(field, v)}
          >
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  );
  const dateChanged = safeDate !== initialDate || safeTime !== initialTime;
  const parsedMinutes = Number(classMinutes) || initialMinutes;
  const durationChanged = parsedMinutes !== initialMinutes;
  const whenChanged = dateChanged || durationChanged;
  const durationChoices = [30, 20].includes(initialMinutes) ? [30, 20] : [initialMinutes, 30, 20];
  async function save(publish: boolean) {
    // Kelas direkod lewat, pada hari lain atau tempoh ditukar: disimpan bersama kehadiran.
    // Jika sudah ada kelas pada tarikh/jam itu, kehadiran direkod terus ke kelas tersebut.
    if (!validDate || !validTime) return;
    let sid = String(session.id);
    if (whenChanged && !locked) {
      const parsed = new Date(`${safeDate}T${safeTime}:00+08:00`);
      if (Number.isNaN(parsed.getTime())) return;
      const newStart = dateChanged ? parsed.toISOString() : startIso;
      const nextMinutes = durationChanged ? parsedMinutes : undefined;
      if (dateChanged) {
        const other = data.class_sessions.find(
          (x) =>
            x.class_id === session.class_id &&
            x.id !== session.id &&
            !['cancelled', 'rescheduled'].includes(String(x.status)) &&
            new Date(String(x.starts_at)).getTime() === new Date(newStart).getTime(),
        );
        if (other) {
          sid = String(other.id);
          if (durationChanged && !(await reschedule(other, String(other.starts_at), parsedMinutes)))
            return;
        } else if (!(await reschedule(session, newStart, nextMinutes))) return;
      } else if (!(await reschedule(session, startIso, parsedMinutes))) {
        return;
      }
    }
    // Blok berturut-turut (tarikh/jam tidak diubah): rekod yang sama untuk setiap sesi dalam blok.
    const block = [sid, ...(dateChanged ? [] : (linked || []).map((x) => String(x.id)))];
    if (!dateChanged && durationChanged && !locked && linked?.length) {
      for (const other of linked) {
        if (!(await reschedule(other, String(other.starts_at), parsedMinutes))) return;
      }
    }
    for (let i = 0; i < block.length; i++)
      if (overQuota && extraOk && monthUsed + i + 1 > monthQuota)
        if (!(await mutate('extra_session', { sid: block[i] }))) return;
    const record = {
      student: studentId,
      attendance_status: attendance,
      selected: assessmentInput(),
      publish,
    };
    const success = await mutate('assessment', { sid, ...record });
    if (success)
      for (const other of block.slice(1))
        if (!(await mutate('assessment', { sid: other, ...record }))) return;
    if (success && sid !== String(session.id)) {
      if (onSaved) onSaved();
      else onOpen(sid);
      return;
    }
    if (success) {
      const next = students[students.findIndex((s) => s.id === studentId) + 1];
      if (next) {
        setStudentId(next.id);
        setAttendance(savedAttendance(next.id));
        setAssessment(savedAssessment(next.id));
        setTopic(savedTopic(next.id));
        setReading(savedReading(next.id));
        setPageText(formatPages(savedReading(next.id)));
        setExtraOk(false);
      } else onSaved?.();
    }
  }
  return (
    <>
      <span id="session-editor" />
      <Card
        title={String(cls?.name || 'Sesi')}
        subtitle={`${dateLabel(String(session.starts_at))} · ${timeLabel(String(session.starts_at))} · ${initialMinutes} minit · ${students.length} murid`}
        action={
          onAdd && (
            <button className="primary" onClick={onAdd}>
              <Plus size={16} />
              Rekod kelas baharu
            </button>
          )
        }
      >
        {/* Rekod yang sudah disimpan dibuka melalui Edit: jelaskan bahawa ini mengubah rekod lama. */}
        {students.some((s) => savedAttendance(s.id)) && !locked && (
          <div className="editing-banner" role="note">
            <strong>
              Anda sedang mengubah rekod kelas {dateLabel(String(session.starts_at))}.
            </strong>{' '}
            Simpan hanya jika mahu membetulkan rekod ini. Untuk kelas lain, tekan{' '}
            <em>Rekod kelas baharu</em>.
          </div>
        )}
        {linked && (
          <div className="block-banner" role="note">
            <strong>
              {blockSize} sesi berturut-turut:{' '}
              {[session, ...linked].map((x) => timeLabel(String(x.starts_at))).join(', ')}.
            </strong>{' '}
            Kehadiran dan penilaian yang sama disimpan untuk setiap sesi ini.
          </div>
        )}
        <div className="session-when">
          <label>
            Tarikh kelas
            <input
              type="date"
              value={classDate}
              disabled={locked || busy}
              onChange={(e) => setClassDate(e.target.value)}
            />
          </label>
          <label>
            Jam
            <input
              type="time"
              value={classTime}
              disabled={locked || busy}
              onChange={(e) => setClassTime(e.target.value)}
            />
          </label>
          <label className="session-duration">
            Tempoh sesi
            <select
              value={classMinutes}
              disabled={locked || busy}
              onChange={(e) => setClassMinutes(e.target.value)}
            >
              {durationChoices.map((m) => (
                <option key={m} value={String(m)}>
                  {m} minit
                </option>
              ))}
            </select>
          </label>
          {whenChanged && !locked && (
            <button
              className="secondary"
              disabled={busy || !validDate || !validTime}
              onClick={() => {
                if (!validDate || !validTime) return;
                const parsed = new Date(`${safeDate}T${safeTime}:00+08:00`);
                if (Number.isNaN(parsed.getTime())) return;
                void reschedule(
                  session,
                  dateChanged ? parsed.toISOString() : startIso,
                  durationChanged ? parsedMinutes : undefined,
                );
              }}
            >
              {dateChanged && durationChanged
                ? 'Simpan tarikh, jam & tempoh'
                : durationChanged
                  ? 'Simpan tempoh'
                  : 'Simpan tarikh & jam'}
            </button>
          )}
          {whenChanged && !locked && (
            <p className="inline-note session-when-note">
              {durationChanged && !dateChanged
                ? 'Tempoh baharu (20/30 minit) akan mengemas kini elaun dan yuran sesi ini.'
                : 'Tarikh/jam baharu akan disimpan bersama kehadiran apabila anda tekan Simpan.'}
            </p>
          )}
        </div>
        <div className="student-tabs">
          {students.map((s) => (
            <button
              key={s.id}
              className={s.id === studentId ? 'selected' : ''}
              onClick={() => {
                setStudentId(s.id);
                setAttendance(savedAttendance(s.id));
                setAssessment(savedAssessment(s.id));
                setTopic(savedTopic(s.id));
                setReading(savedReading(s.id));
                setPageText(formatPages(savedReading(s.id)));
                setExtraOk(false);
              }}
            >
              {String(s.full_name)}
              {data.attendance.some(
                (a) => a.session_id === session.id && a.student_id === s.id,
              ) && <Check size={14} />}
            </button>
          ))}
        </div>
        {locked && (
          <div className="inline-note">
            {voided
              ? 'Kelas ini telah dipadam atau dijadual semula, jadi tidak boleh diedit. Pilih kelas lain dari senarai di bawah.'
              : 'Sesi telah disahkan. Rekod dikunci untuk menjaga sejarah elaun.'}
          </div>
        )}
        {!students.length ? (
          <Empty text="Tiada murid berdaftar pada kelas ini." />
        ) : (
          <div className="assessment-grid">
            <div>
              <fieldset>
                <legend>1. Kehadiran</legend>
                <div className="chips">
                  {['present', 'late', 'absent', 'excused', 'makeup'].map((a) => (
                    <button
                      key={a}
                      disabled={locked}
                      aria-pressed={attendance === a}
                      className={attendance === a ? 'selected' : ''}
                      onClick={() => {
                        setAttendance(a);
                        setAssessment({});
                      }}
                    >
                      {statusLabels[a]}
                    </button>
                  ))}
                </div>
              </fieldset>
              {kind && attendedNow && (
                <fieldset className="reading-fields">
                  <legend>Bacaan sesi ini (untuk laporan)</legend>
                  {(() => {
                    const prev = previousReading(studentId);
                    return prev ? (
                      <p className="reading-prev">
                        Sesi lepas: <strong>{readingLabel(prev.reading)}</strong>
                      </p>
                    ) : null;
                  })()}
                  <div className="reading-grid">
                    {kind === 'iqra' ? (
                      <label>
                        Jilid Iqra'
                        <select
                          disabled={locked}
                          value={reading.jilid ?? ''}
                          onChange={(e) =>
                            setReading((r) => ({
                              ...r,
                              jilid: e.target.value ? Number(e.target.value) : undefined,
                            }))
                          }
                        >
                          <option value="">—</option>
                          {[1, 2, 3, 4, 5, 6].map((n) => (
                            <option key={n} value={n}>
                              Iqra' {n}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : autoSurah ? (
                      <>
                        {pageField}
                        <p className="reading-auto" aria-live="polite">
                          {(() => {
                            const r = autoReading(reading);
                            if (!r.surah) return 'Surah dan juzuk dipaparkan automatik.';
                            const name =
                              surahs[r.surah - 1][0] +
                              (r.surah_to ? ` – ${surahs[r.surah_to - 1][0]}` : '');
                            return (
                              <>
                                Surah <strong>{name}</strong> · Juzuk <strong>{juzLabel(r)}</strong>
                              </>
                            );
                          })()}
                        </p>
                        <label>
                          <span>
                            Ayat terakhir dibaca <small className="opt">pilihan</small>
                          </span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={286}
                            disabled={locked}
                            placeholder="jika berhenti di tengah muka surat"
                            value={reading.last_ayah ?? ''}
                            onChange={(e) =>
                              setReading((r) => ({
                                ...r,
                                last_ayah: e.target.value ? Number(e.target.value) : undefined,
                              }))
                            }
                          />
                        </label>
                      </>
                    ) : (
                      <>
                        <SurahPicker
                          required
                          disabled={locked}
                          value={reading.surah}
                          onChange={(surah) => setReading((r) => ({ ...r, surah }))}
                        />
                        {pageField}
                        {(['ayah_from', 'ayah_to'] as const).map((f) => (
                          <label key={f}>
                            <span>
                              {f === 'ayah_from' ? 'Ayat dari' : 'Ayat hingga'}{' '}
                              <small className="opt">pilihan</small>
                            </span>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={1}
                              max={reading.surah ? surahs[reading.surah - 1][1] : 286}
                              disabled={locked}
                              value={reading[f] ?? ''}
                              onChange={(e) =>
                                setReading((r) => ({
                                  ...r,
                                  [f]: e.target.value ? Number(e.target.value) : undefined,
                                }))
                              }
                            />
                          </label>
                        ))}
                        <label>
                          <span>
                            Juzuk <small className="opt">pilihan</small>
                          </span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={30}
                            disabled={locked}
                            placeholder={juzOf(reading.page) ? `${juzOf(reading.page)} (auto)` : ''}
                            value={reading.juz ?? ''}
                            onChange={(e) =>
                              setReading((r) => ({
                                ...r,
                                juz: e.target.value ? Number(e.target.value) : undefined,
                              }))
                            }
                          />
                        </label>
                      </>
                    )}
                    {kind === 'iqra' && pageField}
                  </div>
                  {readingIssue && <p className="reading-issue">{readingIssue}</p>}
                </fieldset>
              )}
              {!['absent', 'excused'].includes(attendance) && (
                <>
                  {topicMode ? (
                    <fieldset className="topic-field">
                      <legend>2. Tajuk / topik pembelajaran</legend>
                      <input
                        type="text"
                        aria-label="Tajuk / topik pembelajaran"
                        maxLength={120}
                        disabled={locked}
                        placeholder="Contoh: Bab wuduk — rukun dan perkara sunat"
                        value={topic}
                        onChange={(e) => setTopic(e.target.value)}
                      />
                      {lastTopic && (
                        <p className="reading-prev">
                          Sesi lepas: <strong>{lastTopic}</strong>
                        </p>
                      )}
                    </fieldset>
                  ) : (
                    group('2. Kemahiran dinilai', 'skill', skillOptions[subjectSlug])
                  )}
                  <fieldset>
                    <legend>3. Penguasaan</legend>
                    <div className="chips mastery">
                      {['Bimbingan', 'Asas', 'Memuaskan', 'Baik', 'Sangat baik'].map((l, i) => (
                        <button
                          key={l}
                          disabled={locked}
                          aria-pressed={levels.includes(i + 1)}
                          className={levels.includes(i + 1) ? 'selected' : ''}
                          onClick={() => toggleLevel(i + 1)}
                        >
                          <strong>{i + 1}</strong>
                          {l}
                        </button>
                      ))}
                      <button
                        disabled={locked}
                        className={assessment.mastery === 'not_assessed' ? 'selected' : ''}
                        onClick={() =>
                          setAssessment((a) => ({
                            ...a,
                            mastery: 'not_assessed',
                            masteries: undefined,
                          }))
                        }
                      >
                        Belum dapat dinilai
                      </button>
                    </div>
                  </fieldset>
                  {assessment.mastery !== 'not_assessed' && (
                    <>
                      {group('4. Penglibatan', 'participation', participationOptions)}
                      {group('5. Fokus latihan', 'focus', focusOptions)}
                      {group('Latihan rumah (pilihan)', 'practice', practiceOptions)}
                    </>
                  )}
                </>
              )}
            </div>
            <aside className="preview-comment">
              <h3>Pratonton ulasan ibu bapa</h3>
              <p>{preview}</p>
              {monthLocked && (
                <p className="schedule-note alert">
                  Rekod bulan ini dikunci kerana Selesai sudah ditekan. Minta admin Buka semula
                  untuk membuat pembetulan.
                </p>
              )}
              {overQuota && (
                <label className="extra-confirm">
                  <input
                    type="checkbox"
                    checked={extraOk}
                    disabled={locked}
                    onChange={(e) => setExtraOk(e.target.checked)}
                  />
                  <span>
                    {blockSize > 1
                      ? `Blok ${blockSize} sesi ini menjadikan ${monthUsed + blockSize} sesi, melebihi ${monthQuota} sesi sebulan. Sesi yang berlebihan direkod sebagai `
                      : `Ini sesi ke-${monthUsed + 1}, melebihi ${monthQuota} sesi sebulan. Rekod sebagai `}
                    <strong>sesi tambahan</strong> (dikira dalam elaun dan yuran).
                  </span>
                </label>
              )}
              <div className="button-row">
                <button
                  className="primary wide"
                  disabled={!valid || locked || busy}
                  onClick={() => save(true)}
                >
                  <Check size={16} />
                  {savedAttendance(studentId) ? 'Simpan perubahan' : 'Simpan kehadiran'}
                </button>
              </div>
              {!valid && (
                <small className="save-hint">
                  {!attendance
                    ? 'Pilih kehadiran dahulu.'
                    : overQuota && !extraOk
                      ? 'Tandakan kotak sesi tambahan dahulu.'
                      : readingIssue
                        ? `Betulkan bacaan: ${readingIssue}.`
                        : topicMissing
                          ? 'Isi tajuk/topik pembelajaran dahulu.'
                          : topicMode
                            ? 'Lengkapkan penilaian (tahap, penglibatan dan fokus), atau biarkan kosong.'
                            : 'Lengkapkan penilaian (kemahiran, tahap, penglibatan dan fokus), atau biarkan kosong.'}
                </small>
              )}
              {notice && !busy && (
                <small className="save-notice" aria-live="polite">
                  {notice}
                </small>
              )}
              <small>
                {monthLocked
                  ? 'Rekod ini baca sahaja.'
                  : savedAttendance(studentId)
                    ? 'Kehadiran sudah direkod. Ubah pilihan di atas dan simpan untuk membetulkannya.'
                    : 'Selepas disimpan, ibu bapa boleh melihat kehadiran dan ulasan ini.'}
              </small>
            </aside>
          </div>
        )}
      </Card>
      {kind && studentId && (
        <ReadingRecord
          data={data}
          kind={kind}
          student={String(studentId)}
          current={String(session.id)}
          month={month}
          onOpen={onOpen}
        />
      )}
    </>
  );
}

// Rekod bacaan gaya rekod Tahfiz: setiap perkara (juzuk / muka surat / surah, atau jilid Iqra')
// dengan tiga rekod terkini dalam bulan dipilih, catatan dan guru. Edit membuka sesi pada tarikh itu.
// Bacaan jenis lain (cth. Iqra' sebelum murid bertukar ke al-Quran) tidak dicampur.
function ReadingRecord({
  data,
  kind,
  student,
  current,
  month,
  onOpen,
}: {
  data: Dataset;
  kind: 'iqra' | 'quran';
  student: string;
  current: string;
  month: string;
  onOpen: (sid: string) => void;
}) {
  const entries = useMemo(() => {
    const range = monthBounds(month);
    const [from, to] = [Date.parse(range.start), Date.parse(range.end)];
    const sessionById = new Map<unknown, Row>(data.class_sessions.map((x) => [x.id, x]));
    const staffById = new Map<unknown, Row>((data.staff_profiles || []).map((t) => [t.id, t]));
    return data.attendance
      .filter(
        (a) =>
          a.student_id === student &&
          hasReading(a.reading as Reading) &&
          ((a.reading as Reading).kind || ((a.reading as Reading).jilid ? 'iqra' : 'quran')) ===
            kind,
      )
      .map((a) => {
        const sess = sessionById.get(a.session_id);
        const tutor = sess ? staffById.get(sess.tutor_id) : undefined;
        return {
          sid: String(a.session_id),
          at: String(sess?.starts_at || ''),
          reading: a.reading as Reading,
          tutor: String(tutor?.display_name || tutor?.full_name || '—'),
        };
      })
      .filter((x) => x.at && Date.parse(x.at) >= from && Date.parse(x.at) < to)
      .sort((a, b) => b.at.localeCompare(a.at));
  }, [data.attendance, data.class_sessions, data.staff_profiles, kind, month, student]);
  const items: [string, (r: Reading) => string | number | null | undefined][] =
    kind === 'iqra'
      ? [
          ['JILID', (r) => (r.jilid ? `Iqra' ${r.jilid}` : null)],
          ['MUKA SURAT', (r) => formatPages(r) || null],
        ]
      : [
          ['JUZUK', (r) => juzLabel(r) || null],
          [
            'MUKA SURAT',
            (r) =>
              formatPages(r)
                ? `${formatPages(r)}${r.last_ayah ? ` · berhenti ayat ${r.last_ayah}` : ''}`
                : null,
          ],
          [
            'SURAH',
            (r) => {
              // Rekod lama tanpa surah: dikira daripada muka surat.
              const x = r.surah ? r : { ...r, ...surahsOnPages(r.page, r.page_to) };
              if (!x.surah) return null;
              if (x.surah_to && x.surah_to !== x.surah)
                return `${surahs[x.surah - 1][0]} – ${surahs[x.surah_to - 1][0]}`;
              return `${surahs[x.surah - 1][0]}${x.ayah_from ? ` ${x.ayah_from}${x.ayah_to && x.ayah_to !== x.ayah_from ? `–${x.ayah_to}` : ''}` : ''}`;
            },
          ],
        ];
  const name = String(data.students.find((x) => x.id === student)?.full_name || '');
  const rows: React.ReactNode[][] = [];
  items.forEach(([label, value], i) => {
    const list = entries.filter((e) => value(e.reading)).slice(0, 3);
    if (!list.length) {
      rows.push([String(i + 1), label, '—', 'Belum direkod', '—', '']);
      return;
    }
    list.forEach((e, k) =>
      rows.push([
        k === 0 ? String(i + 1) : '',
        k === 0 ? label : '',
        dateLabel(e.at),
        String(value(e.reading)),
        e.tutor,
        e.sid === current ? (
          <span key="o" className="pill">
            Sesi ini
          </span>
        ) : (
          <button key="o" className="text-link" onClick={() => onOpen(e.sid)}>
            Edit
          </button>
        ),
      ]),
    );
  });
  return (
    <Card
      title={`Rekod bacaan${name ? ` · ${name}` : ''}`}
      subtitle={`${monthLabel(month)} · tiga rekod terkini bagi setiap perkara. Tekan Edit untuk membetulkan rekod pada tarikh lain.`}
      className="reading-record"
    >
      <Table headers={['#', 'Perkara', 'Tarikh', 'Catatan', 'Guru', 'Operasi']} rows={rows} />
    </Card>
  );
}
