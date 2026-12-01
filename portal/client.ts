import { createClient, type User } from '@supabase/supabase-js';
import { Dataset, Role, passwordProblem } from '../src/lib/core';
import { applyCachedLogoUrl, loadData, normalizeDataset } from '../src/lib/data';
import { executeMutation } from '../src/lib/mutations';
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const configured = Boolean(url && key);
export const TAB_CACHE_KEY = 'aqr.portalCache.v1';
const REQUEST_TIMEOUT_MS = 25_000;
function isTrustedDevice(): boolean {
  try {
    return localStorage.getItem('aqr.trusted') !== 'no';
  } catch {
    return false;
  }
}
// Had masa permintaan rangkaian supaya skrin/butang tidak tersekat selama-lamanya apabila talian tergantung.
const timedFetch: typeof fetch = async (input, init) => {
  const controller = new AbortController();
  const callerSignal = init?.signal;
  const onCallerAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort();
    else callerSignal.addEventListener('abort', onCallerAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted && !callerSignal?.aborted) {
      throw new Error('Sambungan ke pelayan terlalu lambat (tamat masa). Cuba semula.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', onCallerAbort);
  }
};
// Session storage for shared devices; persistent local storage for trusted devices (default).
const storage = {
  getItem: (k: string) => {
    try {
      return isTrustedDevice() ? localStorage.getItem(k) : sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem: (k: string, v: string) => {
    try {
      (isTrustedDevice() ? localStorage : sessionStorage).setItem(k, v);
    } catch {
      // Abaikan jika storan pelayar disekat (mod peribadi Safari).
    }
  },
  removeItem: (k: string) => {
    try {
      localStorage.removeItem(k);
    } catch {
      // Abaikan.
    }
    try {
      sessionStorage.removeItem(k);
    } catch {
      // Abaikan.
    }
  },
};
export const db = createClient(url || 'https://unconfigured.supabase.co', key || 'unconfigured', {
  global: { fetch: timedFetch },
  auth: {
    storage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
  },
});
// Akaun benar-benar belum diluluskan / belum dipautkan (bukan ralat sambungan): papar borang permohonan.
export class AccessPending extends Error {}
export type PortalContext = {
  db: typeof db;
  org: string;
  role: Role;
  name: string;
  staffId: string | undefined;
  guardianId: string | undefined;
  passwordSet: boolean;
  mustChangePassword: boolean;
};
// Cache konteks dalam memori tab (mengikut user.id) supaya setiap simpan/muat semula tidak
// mengulangi 3–5 permintaan berjujukan (getUser → staff_profiles → staff_memberships).
// Keselamatan kekal dikawal oleh JWT + RLS pada pelayan bagi setiap pertanyaan/RPC.
let cachedCtx: { userId: string; ctx: PortalContext } | null = null;
let ctxInFlight: Promise<PortalContext> | null = null;
let missingBootstrapRpc = false;
export function clearContextCache() {
  cachedCtx = null;
  ctxInFlight = null;
}
export function primeContextCache(userId: string, ctx: PortalContext) {
  cachedCtx = { userId, ctx };
}
function isMissingBootstrap(error: { code?: string; message?: string }) {
  return (
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    (/load_portal_bootstrap/i.test(String(error.message || '')) &&
      /not find|does not exist|schema cache/i.test(String(error.message || '')))
  );
}
export async function bootstrapPortal(
  knownUser?: User | null,
  force = false,
): Promise<{ ctx: PortalContext; data: Dataset }> {
  const user = await resolveUser(knownUser, force);
  if (!missingBootstrapRpc) {
    const { data: raw, error } = await db.rpc('load_portal_bootstrap');
    if (!error && raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const box = raw as {
        pending?: boolean;
        ctx?: {
          org: string;
          role: Role;
          name: string;
          staffId?: string | null;
          guardianId?: string | null;
        };
        data?: Record<string, unknown>;
      };
      if (box.pending) throw new AccessPending('Akaun belum diluluskan atau anak belum dipautkan.');
      if (box.ctx && box.data) {
        const ctx: PortalContext = {
          db,
          org: box.ctx.org,
          role: box.ctx.role,
          name: box.ctx.name,
          staffId: box.ctx.staffId || undefined,
          guardianId: box.ctx.guardianId || undefined,
          passwordSet: Boolean(user.user_metadata?.password_set),
          mustChangePassword:
            box.ctx.role === 'guardian' ? false : Boolean(user.user_metadata?.must_change_password),
        };
        cachedCtx = { userId: user.id, ctx };
        const dataset = normalizeDataset(box.data);
        applyCachedLogoUrl(dataset);
        return { ctx, data: dataset };
      }
    }
    if (error && isMissingBootstrap(error)) {
      missingBootstrapRpc = true;
    } else if (error) {
      throw new Error(error.message || 'Akaun belum dapat dimuatkan.');
    }
  }
  const ctx = await getContext(user, force);
  return { ctx, data: await loadData(ctx) };
}
async function resolveUser(knownUser?: User | null, force = false): Promise<User> {
  if (knownUser) return knownUser;
  if (!force) {
    const {
      data: { session },
    } = await db.auth.getSession();
    if (session?.user) return session.user;
  }
  const {
    data: { user },
    error,
  } = await db.auth.getUser();
  if (error || !user) throw new Error('Sila log masuk.');
  return user;
}
async function fetchContext(user: User): Promise<PortalContext> {
  // Ralat pertanyaan (sambungan perlahan, token tamat) TIDAK boleh dianggap "bukan staf" — dahulu ia
  // memaparkan borang pendaftaran tutor kepada pemilik/admin.
  const { data: profile, error: profileError } = await db
    .from('staff_profiles')
    .select('id,display_name')
    .eq('auth_user_id', user.id)
    .eq('active', true)
    .maybeSingle();
  if (profileError) throw new Error('Profil akaun tidak dapat dimuatkan.');
  if (profile) {
    const { data: m, error: memberError } = await db
      .from('staff_memberships')
      .select('organization_id,role')
      .eq('staff_id', profile.id)
      .eq('active', true)
      .order('created_at')
      .limit(1)
      .maybeSingle();
    if (memberError) throw new Error('Keahlian akaun tidak dapat dimuatkan.');
    if (m)
      return {
        db,
        org: m.organization_id,
        role: m.role as Role,
        name: profile.display_name as string,
        staffId: profile.id as string,
        guardianId: undefined,
        passwordSet: Boolean(user.user_metadata?.password_set),
        mustChangePassword: Boolean(user.user_metadata?.must_change_password),
      };
  }
  const claimed = await db.rpc('claim_guardian_access');
  if (claimed.error) throw new Error('Akses portal belum dapat disahkan.');
  const { data: g, error: guardianError } = await db
    .from('guardians')
    .select('id,organization_id,full_name')
    .eq('auth_user_id', user.id)
    .eq('active', true)
    .order('created_at')
    .limit(1)
    .maybeSingle();
  if (guardianError) throw new Error('Akaun ibu bapa tidak dapat dimuatkan.');
  if (!g) throw new AccessPending('Akaun belum diluluskan atau anak belum dipautkan.');
  return {
    db,
    org: g.organization_id,
    role: 'guardian' as Role,
    name: g.full_name as string,
    staffId: undefined,
    guardianId: g.id as string,
    passwordSet: Boolean(user.user_metadata?.password_set),
    mustChangePassword: false,
  };
}
export async function getContext(knownUser?: User | null, force = false): Promise<PortalContext> {
  const user = await resolveUser(knownUser, force);
  if (!force && cachedCtx && cachedCtx.userId === user.id) {
    return {
      ...cachedCtx.ctx,
      passwordSet: Boolean(user.user_metadata?.password_set),
      mustChangePassword:
        cachedCtx.ctx.role === 'guardian'
          ? false
          : Boolean(user.user_metadata?.must_change_password),
    };
  }
  if (!force && ctxInFlight) return ctxInFlight;
  const run = fetchContext(user)
    .then((ctx) => {
      cachedCtx = { userId: user.id, ctx };
      return ctx;
    })
    .finally(() => {
      if (ctxInFlight === run) ctxInFlight = null;
    });
  ctxInFlight = run;
  return run;
}
export async function staticTransport(input: string, init?: RequestInit) {
  try {
    const path = new URL(input, window.location.origin).pathname;
    if (path === '/api/logout') {
      clearContextCache();
      try {
        sessionStorage.removeItem(TAB_CACHE_KEY);
      } catch {
        // Abaikan jika storan disekat.
      }
      const { error } = await db.auth.signOut({ scope: 'local' });
      if (error) throw error;
      return Response.json({ saved: true });
    }
    const ctx = await getContext();
    if (path === '/api/data') {
      const fresh = await loadData(ctx);
      try {
        const rawCache = sessionStorage.getItem(TAB_CACHE_KEY);
        if (rawCache) {
          const parsed = JSON.parse(rawCache) as Record<string, unknown>;
          sessionStorage.setItem(TAB_CACHE_KEY, JSON.stringify({ ...parsed, data: fresh }));
        }
      } catch {
        // Abaikan jika storan tab penuh atau disekat.
      }
      return Response.json(fresh);
    }
    if (path === '/api/report-snapshot') {
      const id = new URL(input, window.location.origin).searchParams.get('id');
      if (!id) throw new Error('ID laporan diperlukan.');
      const { data, error } = await db
        .from('monthly_student_reports')
        .select('snapshot')
        .eq('organization_id', ctx.org)
        .eq('id', id)
        .maybeSingle();
      if (error) throw new Error('Laporan tidak dapat dimuatkan.');
      return Response.json({ snapshot: data?.snapshot ?? null });
    }
    if (path === '/api/mutate') {
      const input = JSON.parse(String(init?.body));
      try {
        return Response.json(await executeMutation(ctx, input));
      } catch (e) {
        // Telefon: tab di latar belakang boleh menghantar token log masuk yang sudah tamat. Perbaharui
        // token dan cuba sekali lagi (pangkalan data menolak sebelum apa-apa disimpan).
        const code = (e as { code?: string }).code;
        if (!['PGRST301', 'PGRST303', '42501'].includes(String(code))) throw e;
        clearContextCache();
        const { data: refreshed, error } = await db.auth.refreshSession();
        if (error) throw new Error('Sesi log masuk tamat. Sila log masuk semula.');
        return Response.json(
          await executeMutation(await getContext(refreshed.session?.user, true), input),
        );
      }
    }
    if (path === '/api/password') {
      // Pemilik/admin dan tutor boleh menetapkan atau menukar kata laluan sendiri.
      if (!['owner', 'admin', 'tutor'].includes(ctx.role))
        throw new Error('Akses tidak dibenarkan');
      const { password } = JSON.parse(String(init?.body || '{}')) as { password?: string };
      const problem = passwordProblem(String(password || ''));
      if (problem) throw new Error(problem);
      const { error } = await db.auth.updateUser({
        password,
        data: { password_set: true, must_change_password: false },
      });
      if (error) throw new Error('Kata laluan tidak dapat disimpan. Cuba log masuk semula.');
      clearContextCache();
      return Response.json({ saved: true });
    }
    if (path === '/api/google/status')
      return Response.json({
        connected: false,
        message: 'Google Sheets memerlukan backend OAuth; XLSX tersedia.',
      });
    throw new Error('Operasi ini menggunakan backend legasi. Gunakan eksport XLSX pada Pages.');
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : 'Permintaan gagal' },
      { status: 400 },
    );
  }
}
