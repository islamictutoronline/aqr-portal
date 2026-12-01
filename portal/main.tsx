import { Component, type ReactNode, useEffect, useState, FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../src/components/app';
import { Dataset, passwordProblem } from '../src/lib/core';
import { demoData } from '../src/lib/demo';
import { resolveLogoUrl } from '../src/lib/data';
import { installTransport } from '../src/lib/transport';
import {
  db,
  configured,
  bootstrapPortal,
  clearContextCache,
  primeContextCache,
  staticTransport,
  AccessPending,
  type PortalContext,
} from './client';
import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/noto-naskh-arabic/400.css';
import '../src/app/globals.css';
installTransport(staticTransport);
// Data rekaan hanya untuk pembangunan dan ujian automatik; binaan terbitan tidak membukanya.
const demoAllowed = import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO === '1';
type Loaded = { ctx: PortalContext; data: Dataset };
const TAB_CACHE_KEY = 'aqr.portalCache.v1';
type SerializedCtx = Omit<PortalContext, 'db'>;
function readTabCache(userId: string): Loaded | null {
  try {
    const raw = sessionStorage.getItem(TAB_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { userId?: string; ctx?: SerializedCtx; data?: Dataset };
    if (parsed.userId !== userId || !parsed.ctx || !parsed.data) return null;
    const ctx: PortalContext = { ...parsed.ctx, db };
    primeContextCache(userId, ctx);
    return { ctx, data: parsed.data };
  } catch {
    return null;
  }
}
function writeTabCache(userId: string, loaded: Loaded) {
  try {
    const { db: _omit, ...ctx } = loaded.ctx;
    void _omit;
    sessionStorage.setItem(TAB_CACHE_KEY, JSON.stringify({ userId, ctx, data: loaded.data }));
  } catch {
    // Storan tab penuh atau disekat: abaikan tanpa mengganggu operasi.
  }
}
function clearTabCache() {
  try {
    sessionStorage.removeItem(TAB_CACHE_KEY);
  } catch {
    // Abaikan jika storan disekat.
  }
}
// Sempadan ralat: elak skrin putih kosong jika berlaku ralat luar jangka pada pelayar.
class PortalErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' };
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Ralat paparan tidak dijangka.' };
  }
  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <main className="auth-shell">
        <div className="auth-loading auth-retry" role="alert">
          <h2>Paparan menghadapi gangguan</h2>
          <p>Tiada data yang hilang. Tekan butang di bawah untuk memuatkan semula portal.</p>
          {this.state.message && <p className="auth-slow">{this.state.message}</p>}
          <button className="primary" onClick={() => location.reload()}>
            Muat semula portal
          </button>
        </div>
      </main>
    );
  }
}
function Root() {
  const [loaded, setLoaded] = useState<Loaded | null>(null),
    [loading, setLoading] = useState(true),
    [message, setMessage] = useState(''),
    [fullName, setFullName] = useState(''),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [confirmPassword, setConfirmPassword] = useState(''),
    [token, setToken] = useState(''),
    [otpMode, setOtpMode] = useState<'email' | 'signup' | null>(null),
    [busy, setBusy] = useState(false),
    // Lalai: kekal log masuk (iPad/telefon sendiri); peranti kongsi boleh membuang tanda.
    [trusted, setTrusted] = useState(localStorage.getItem('aqr.trusted') !== 'no'),
    [authTab, setAuthTab] = useState<'login' | 'otp' | 'register'>('login'),
    [signed, setSigned] = useState(false),
    [applicantName, setApplicantName] = useState(''),
    // Pemuatan akaun gagal kerana sambungan/sesi (bukan akaun baharu): tawarkan Cuba semula.
    [failed, setFailed] = useState(''),
    [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!loading) return;
    const t = setTimeout(() => setSlow(true), 8000);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [loading]);
  const switchTab = (next: 'login' | 'otp' | 'register') => {
    setAuthTab(next);
    setMessage('');
    setPassword('');
    setConfirmPassword('');
    setToken('');
    setOtpMode(null);
  };
  const demo = demoAllowed && new URLSearchParams(location.search).get('demo') === '1';
  useEffect(() => {
    let alive = true;
    // Muat penuh ~50 jadual hanya bila perlu: sekali selepas log masuk, kemudian paling kerap setiap
    // REFRESH_MS apabila tab kembali dipaparkan. Pembaharuan token tidak memuat semula data.
    const REFRESH_MS = 5 * 60 * 1000;
    let lastLoad = 0;
    let lastUser = '';
    // Pengguna yang sedang dimuatkan (elak muat berganda apabila SIGNED_IN tiba semasa muat pertama).
    let pendingUser = '';
    let inFlight: Promise<void> | null = null;
    // Ditambah setiap kali pengguna log keluar/bertukar: hasil muat lama tidak dipaparkan.
    let generation = 0;
    const load = (background = false) => {
      if (inFlight) return inFlight;
      inFlight = run(background).finally(() => {
        inFlight = null;
      });
      return inFlight;
    };
    const run = async (background: boolean) => {
      const gen = generation;
      if (!configured || demo) {
        setLoading(false);
        return;
      }
      try {
        // Pautan e-mel/admin berbentuk ?token_hash=…&type=email disahkan sekali, kemudian dibuang dari URL.
        const params = new URLSearchParams(location.search);
        const tokenHash = params.get('token_hash');
        const type = params.get('type');
        if (tokenHash && (type === 'email' || type === 'magiclink')) {
          history.replaceState(null, '', location.pathname + location.hash);
          const { error } = await db.auth.verifyOtp({ token_hash: tokenHash, type });
          if (error) throw new Error('Pautan log masuk tidak sah atau telah tamat tempoh.');
        }
        const {
          data: { session },
        } = await db.auth.getSession();
        if (!alive) return;
        setSigned(Boolean(session));
        if (!session) {
          setLoaded(null);
          return;
        }
        const metaName = String(session.user.user_metadata?.full_name || '').trim();
        if (metaName) setApplicantName(metaName);
        pendingUser = session.user.id;
        // Jika tab sudah mempunyai cache sesi ini, papar serta-merta sambil menyegarkan di latar.
        const cached = !background && !lastUser ? readTabCache(session.user.id) : null;
        if (cached && alive && gen === generation) {
          setLoaded(cached);
          setLoading(false);
        } else if (!background) {
          // Sedang memuatkan akaun: papar skrin muat, bukan borang pendaftaran tutor.
          setLoading(true);
        }
        let got: Loaded;
        try {
          got = await bootstrapPortal(session.user, false);
        } catch (e) {
          // Cuba sekali lagi selepas memperbaharui token (iPad/telefon: token lama atau talian goyah).
          if (e instanceof AccessPending) throw e;
          clearContextCache();
          const refreshed = await db.auth.refreshSession().catch(() => undefined);
          got = await bootstrapPortal(refreshed?.data?.session?.user ?? null, true);
        }
        if (alive && gen === generation) {
          lastLoad = Date.now();
          lastUser = session.user.id;
          writeTabCache(session.user.id, got);
          setLoaded(got);
          setFailed('');
          setMessage('');
          // Muatkan URL bertandatangan logo secara tidak menyekat di latar.
          const logoPath = got.data.organizations?.[0]?.logo_path;
          if (logoPath && !got.data.organizations?.[0]?.logo_url) {
            void resolveLogoUrl(db, String(logoPath)).then((signedUrl) => {
              if (!signedUrl || !alive || gen !== generation) return;
              setLoaded((cur) => {
                if (!cur?.data.organizations?.[0]) return cur;
                const nextOrgs = cur.data.organizations.map((o, i) =>
                  i === 0 ? { ...o, logo_url: signedUrl } : o,
                );
                return { ...cur, data: { ...cur.data, organizations: nextOrgs } };
              });
            });
          }
        }
      } catch (e) {
        // Muat semula latar yang gagal (contoh: rangkaian terputus seketika) mengekalkan data sedia ada.
        const hasCache = Boolean(pendingUser && readTabCache(pendingUser));
        if (alive && !background && !hasCache && gen === generation) {
          setLoaded(null);
          const text = e instanceof Error ? e.message : 'Akses gagal';
          if (e instanceof AccessPending) {
            setFailed('');
            setMessage(text);
          } else setFailed(text);
        }
      } finally {
        if (alive) setLoading(false);
      }
    };
    void load();
    const {
      data: { subscription },
    } = db.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        generation++;
        lastUser = '';
        pendingUser = '';
        clearContextCache();
        clearTabCache();
        setLoaded(null);
        setSigned(false);
        setFailed('');
      } else if (
        event === 'SIGNED_IN' &&
        session?.user.id &&
        session.user.id !== lastUser &&
        !(inFlight && session.user.id === pendingUser)
      ) {
        // supabase-js juga menghantar SIGNED_IN semasa getSession() sedang berjalan; semak semula
        // selepas muat semasa selesai supaya tidak memuat dua kali berturut-turut.
        const incomingUser = session.user.id;
        if (lastUser) generation++;
        setTimeout(
          () =>
            void (inFlight ?? Promise.resolve()).then(() => {
              if (alive && incomingUser !== lastUser) void load();
            }),
          0,
        );
      }
    });
    const visible = () => {
      if (document.visibilityState === 'visible' && lastLoad && Date.now() - lastLoad > REFRESH_MS)
        void load(true);
    };
    document.addEventListener('visibilitychange', visible);
    return () => {
      alive = false;
      subscription.unsubscribe();
      document.removeEventListener('visibilitychange', visible);
    };
  }, [demo]);
  async function submitAuth(e: FormEvent) {
    e.preventDefault();
    setMessage('');
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setMessage('Sila masukkan alamat e-mel.');
      return;
    }
    if (authTab === 'register') {
      const cleanName = fullName.trim();
      if (cleanName.length < 2) {
        setMessage('Sila isi nama penuh sekurang-kurangnya 2 aksara.');
        return;
      }
      if (password !== confirmPassword) {
        setMessage('Kata laluan dan ulang kata laluan tidak sama.');
        return;
      }
      const problem = passwordProblem(password);
      if (problem) {
        setMessage(problem);
        return;
      }
    }
    setBusy(true);
    try {
      localStorage.setItem('aqr.trusted', trusted ? 'yes' : 'no');
      if (authTab === 'login') {
        const { error } = await db.auth.signInWithPassword({ email: cleanEmail, password });
        if (error) throw new Error('E-mel atau kata laluan salah.');
        return;
      }
      if (authTab === 'otp') {
        const { error } = await db.auth.signInWithOtp({
          email: cleanEmail,
          options: {
            shouldCreateUser: false,
            emailRedirectTo: location.origin + location.pathname,
          },
        });
        if (error) throw new Error('Kod OTP tidak dapat dihantar. Semak e-mel atau hubungi admin.');
        setOtpMode('email');
        setMessage('Semak e-mel untuk pautan atau kod OTP.');
        return;
      }
      const cleanName = fullName.trim();
      const { data, error } = await db.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: location.origin + location.pathname,
          data: { full_name: cleanName, password_set: true },
        },
      });
      if (error) {
        if (/already registered|already exists/i.test(error.message)) {
          throw new Error('E-mel ini sudah berdaftar. Sila log masuk pada tab Log masuk.');
        }
        if (/rate limit|too many/i.test(error.message)) {
          throw new Error('Terlalu banyak cubaan. Cuba semula sebentar lagi.');
        }
        throw new Error('Pendaftaran gagal. Semak maklumat anda atau hubungi admin.');
      }
      // Supabase memulangkan identities kosong jika e-mel sudah wujud semasa pengesahan e-mel aktif.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new Error('E-mel ini sudah berdaftar. Sila log masuk pada tab Log masuk.');
      }
      setApplicantName(cleanName);
      if (!data.session) {
        setOtpMode('signup');
        setMessage(
          'Akaun dicipta. Semak e-mel untuk pautan atau masukkan kod pengesahan di bawah.',
        );
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Permintaan gagal.');
    } finally {
      setBusy(false);
    }
  }
  async function verifyOtpCode(e: FormEvent) {
    e.preventDefault();
    if (!otpMode) return;
    setBusy(true);
    setMessage('');
    const { error } = await db.auth.verifyOtp({
      email: email.trim(),
      token: token.trim(),
      type: otpMode,
    });
    setBusy(false);
    if (error) setMessage('Kod tidak sah atau telah tamat tempoh.');
  }
  if (demo) {
    // ?demo=1&role=tutor membuka pratonton terus sebagai tutor (demo pembangunan sahaja).
    const tutorDemo = new URLSearchParams(location.search).get('role') === 'tutor';
    return (
      <App
        initial={demoData()}
        demo
        path={location.hash.slice(2) || 'dashboard'}
        role={tutorDemo ? 'tutor' : 'owner'}
        name={tutorDemo ? 'Tutor contoh' : 'Pentadbir contoh'}
        mustChangePassword={tutorDemo && new URLSearchParams(location.search).get('reset') === '1'}
      />
    );
  }
  if (loading)
    return (
      <main className="auth-shell">
        <div className="auth-loading" role="status">
          <p>{signed ? 'Memuatkan akaun dan data akademi…' : 'Memeriksa sesi selamat…'}</p>
          {slow && (
            <>
              <p className="auth-slow">
                Sambungan agak perlahan. Tunggu sebentar lagi, atau cuba semula.
              </p>
              <button className="primary" onClick={() => location.reload()}>
                Cuba semula
              </button>
            </>
          )}
        </div>
      </main>
    );
  if (loaded)
    return (
      <App
        key={loaded.ctx.org + loaded.ctx.role}
        initial={loaded.data}
        demo={false}
        path={location.hash.slice(2) || (loaded.ctx.role === 'guardian' ? 'parent' : 'dashboard')}
        {...loaded.ctx}
      />
    );
  return (
    <main className="auth-shell">
      <section className="auth-card">
        {/* Panel jenama (desktop) — gaya dua panel, identiti AQR sendiri. */}
        <aside className="auth-brand" aria-hidden="true">
          <img className="auth-mark" src="brand/aqr-mark.png" alt="" />
          <p className="auth-brand-name">AKADEMI AL-QURAN AR-RIYADH</p>
          <h2>Portal pembelajaran individu</h2>
          <ul>
            <li>Kehadiran dan ulasan setiap kelas</li>
            <li>Laporan bulanan untuk ibu bapa</li>
            <li>Elaun tutor dikira automatik</li>
          </ul>
          <span className="auth-partner">
            <img src="brand/ito-logo.png" alt="" />
            <span>
              Dengan kerjasama
              <b>Islamic Tutor Online</b>
            </span>
          </span>
        </aside>
        <div className="auth-form">
          <span className="auth-mobile-logo" aria-hidden="true">
            <img src="brand/aqr-emblem.png" alt="" />
          </span>
          <p className="eyebrow">AKADEMI AL-QURAN AR-RIYADH</p>
          <h1>
            {authTab === 'register' && !signed ? 'Daftar akaun baharu' : 'Selamat kembali ke AQR'}
          </h1>
          <p className="auth-lead">
            {authTab === 'register' && !signed
              ? 'Cipta akaun dengan e-mel dan kata laluan untuk memohon akses tutor atau portal keluarga.'
              : authTab === 'otp' && !signed
                ? 'Log masuk menggunakan kod pengesahan sekali guna (OTP) ke e-mel anda.'
                : 'Log masuk dengan e-mel dan kata laluan anda.'}
          </p>
          {!configured ? (
            <p role="status">
              Portal belum dikonfigurasi. Pentadbir perlu menyediakan sambungan Supabase.
            </p>
          ) : signed && failed ? (
            <div className="auth-retry" role="alert">
              <h2>Akaun belum dapat dimuatkan</h2>
              <p>
                Biasanya kerana sambungan internet perlahan atau sesi log masuk lama telah tamat.
                Anda tidak perlu mendaftar semula.
              </p>
              <p className="auth-slow">{failed}</p>
              <button className="primary" onClick={() => location.reload()}>
                Cuba semula
              </button>
              <button type="button" onClick={() => void db.auth.signOut({ scope: 'local' })}>
                Log keluar dan log masuk semula
              </button>
            </div>
          ) : signed ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                const f = new FormData(e.currentTarget);
                const r = await db.rpc('request_tutor', {
                  academy_slug: f.get('academy'),
                  applicant_name: f.get('name'),
                });
                setMessage(
                  r.error
                    ? r.error.message || 'Permohonan gagal. Cuba lagi atau hubungi admin.'
                    : 'Permohonan direkod. Akses tutor menunggu kelulusan admin.',
                );
                setBusy(false);
              }}
            >
              <h2>Pendaftaran tutor</h2>
              <p>Ibu bapa: hubungi admin untuk pautan anak. Tutor: mohon akses di bawah.</p>
              <label>
                Nama penuh
                <input
                  name="name"
                  required
                  minLength={2}
                  maxLength={120}
                  defaultValue={applicantName || fullName}
                />
              </label>
              <input type="hidden" name="academy" value="aqr" />
              <button className="primary" disabled={busy}>
                Hantar permohonan tutor
              </button>
              <button type="button" onClick={() => void db.auth.signOut({ scope: 'local' })}>
                Log keluar
              </button>
            </form>
          ) : (
            <>
              <div className="auth-tabs" role="tablist" aria-label="Mod akaun">
                <button
                  type="button"
                  role="tab"
                  aria-selected={authTab === 'login'}
                  className={authTab === 'login' ? 'active' : ''}
                  onClick={() => switchTab('login')}
                >
                  Log masuk
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authTab === 'otp'}
                  className={authTab === 'otp' ? 'active' : ''}
                  onClick={() => switchTab('otp')}
                >
                  Kod OTP
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authTab === 'register'}
                  className={authTab === 'register' ? 'active' : ''}
                  onClick={() => switchTab('register')}
                >
                  Akaun baharu
                </button>
              </div>
              <form onSubmit={submitAuth}>
                {authTab === 'register' && (
                  <label>
                    Nama penuh
                    <input
                      type="text"
                      autoComplete="name"
                      placeholder="Nama penuh anda"
                      required
                      minLength={2}
                      maxLength={120}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                  </label>
                )}
                <label>
                  E-mel
                  <input
                    type="email"
                    autoComplete="email"
                    placeholder="nama@contoh.com"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                {authTab !== 'otp' && (
                  <label>
                    Kata laluan
                    <input
                      type="password"
                      autoComplete={authTab === 'register' ? 'new-password' : 'current-password'}
                      placeholder={
                        authTab === 'register' ? 'Min. 10 aksara (huruf & nombor)' : undefined
                      }
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </label>
                )}
                {authTab === 'register' && (
                  <label>
                    Ulang kata laluan
                    <input
                      type="password"
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                  </label>
                )}
                {authTab === 'login' && (
                  <p className="auth-hint">
                    Lupa kata laluan? Hubungi admin AQR atau{' '}
                    <button type="button" className="auth-link" onClick={() => switchTab('otp')}>
                      guna Kod OTP
                    </button>
                    .
                  </p>
                )}
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={trusted}
                    onChange={(e) => setTrusted(e.target.checked)}
                  />
                  Kekalkan log masuk pada peranti ini
                </label>
                <button className="primary" disabled={busy}>
                  {busy
                    ? 'Memproses…'
                    : authTab === 'register'
                      ? 'Daftar akaun baharu'
                      : authTab === 'otp'
                        ? 'Hantar kod OTP'
                        : 'Log masuk'}
                </button>
              </form>
              {otpMode && (
                <form onSubmit={verifyOtpCode} className="auth-code">
                  <label>
                    Kod OTP daripada e-mel
                    <input
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="123456"
                      value={token}
                      onChange={(e) => setToken(e.target.value)}
                      required
                    />
                  </label>
                  <button disabled={busy}>Sahkan kod</button>
                </form>
              )}
            </>
          )}
          {message && <p role="status">{message}</p>}
          {demoAllowed && (
            <a className="auth-demo" href="?demo=1">
              Lihat demo rekaan
            </a>
          )}
        </div>
      </section>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(
  <PortalErrorBoundary>
    <Root />
  </PortalErrorBoundary>,
);
