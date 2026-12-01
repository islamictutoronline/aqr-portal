import type { SupabaseClient } from '@supabase/supabase-js';
import { Dataset, Role, Row } from './core';
export const projections: Record<string, string> = {
  monthly_student_reports: 'id,student_id,period,status,snapshot,approved_at,created_at',
  monthly_tutor_remarks: 'id,student_id,period,remark,updated_at',
  report_deliveries: 'id,report_id,guardian_id,status,note,updated_at,created_at',
  program_fee_rates: 'id,program_code,duration_minutes,amount_sen,effective_from,effective_to',
  // Kadar khas (migrasi 38): sejarah kadar kelas dan pelarasan elaun tutor.
  class_rate_overrides: 'id,class_id,fee_sen,allowance_sen,effective_from,created_at',
  tutor_rate_overrides: 'id,staff_id,adjustment_sen,effective_from,created_at',
  tutor_payment_details: 'id,staff_id,job_title,department,bank_name,account_holder,account_number',
  tutor_month_payments:
    'id,staff_id,period,amount_sen,sessions,paid_on,reference,status,void_reason,created_at',
  // Selesai bulan oleh tutor (migrasi 50).
  tutor_month_closures: 'id,staff_id,period,sessions,closed_at',
  // Bayaran ikut sesi (migrasi 52): kredit sesi, penggunaannya dan sesi + amaun bagi setiap bayaran.
  session_credits:
    'id,guardian_id,student_id,period,sessions,unit_price_sen,payment_id,class_id,created_at',
  session_credit_uses: 'id,guardian_id,student_id,period,sessions,updated_at',
  payment_sessions: 'id,payment_id,invoice_id,student_id,sessions,amount_sen',
  tutor_applications: 'id,display_name,status,created_at',
  student_guardians: 'id,student_id,guardian_id,portal_allowed,is_billing_contact',
  organizations: 'id,name,phone,address,logo_path',
  branches: 'id,name,timezone',
  students: 'id,full_name,preferred_name,status,registration_date',
  guardians: 'id,full_name,email,phone,active',
  staff_profiles: 'id,display_name,active',
  subjects: 'id,slug,name',
  programs: 'id,subject_id,code,name,curriculum_version',
  curriculum_units: 'id,program_id,code,name,outcome,sort_order',
  classes:
    'id,program_id,name,mode,delivery,max_capacity,venue,active,flexible,sessions_per_month,created_at',
  class_tutors: 'id,class_id,staff_id,starts_on,ends_on',
  class_schedules:
    'id,class_id,day_of_week,start_time,duration_minutes,effective_from,effective_to',
  enrollments: 'id,student_id,class_id,starts_on,ends_on,status,planned_quota',
  class_sessions:
    'id,class_id,tutor_id,starts_at,ends_at,status,review_status,topic,verified_by,approved_by,extra',
  attendance: 'id,session_id,student_id,status,reason,reading',
  generated_parent_comments:
    'id,session_id,student_id,selections,template_version,text,status,published_at,created_at',
  student_progress: 'id,student_id,session_id,mastery,parent_notes,published_at',
  student_skill_levels: 'id,student_id,curriculum_unit_id,mastery',
  assessment_options: 'id,subject_id,group_code,code,label,active,rubric_version',
  fee_plans: 'id,name,basis,amount_sen,due_day,active',
  fee_assignments: 'id,enrollment_id,fee_plan_id,override_sen,effective_from,effective_to',
  invoices: 'id,guardian_id,number,issued_on,due_on,period,total_sen,status',
  invoice_items:
    'id,invoice_id,student_id,description,quantity,unit_price_sen,discount_sen,total_sen',
  payments: 'id,guardian_id,paid_on,method,amount_sen,reference,status,verified_by',
  payment_allocations: 'id,payment_id,invoice_id,amount_sen',
  payment_evidence: 'id,payment_id,content_type,size_bytes',
  receipts: 'id,payment_id,number,details,status',
  tutor_allowance_rates:
    'id,program_code,duration_minutes,amount_sen,effective_from,effective_to,source',
  tutor_allowance_entries:
    'id,session_id,tutor_id,rate_snapshot_sen,amount_sen,status,verified_by,approved_by,batch_id',
  tutor_payout_batches: 'id,period,status,total_sen,maker_id,checker_id,reference',
  tutor_payouts: 'id,batch_id,tutor_id,amount_sen,reference,paid_at',
  tutor_adjustments:
    'id,tutor_id,entry_id,amount_sen,reason,maker_id,checker_id,created_at,paid_at,payment_reference',
  export_jobs: 'id,report_type,filters,status,row_count,created_at,spreadsheet_url',
  private_import_rows:
    'id,reported_name,note,program_code,duration_minutes,reported_date,planned_quota,status,student_id,session_id',
  private_import_batches: 'id,period,reported_count,planned_count,indicative_sen,status',
};
const OPTIONAL_TABLES = [
  'class_rate_overrides',
  'tutor_rate_overrides',
  'tutor_month_closures',
  'session_credits',
  'session_credit_uses',
  'payment_sessions',
];
// Lajur baharu yang belum wujud sebelum migrasinya dipasang: baca semula tanpa lajur itu.
const FALLBACK_FIELDS: Record<string, string> = {
  classes: 'id,program_id,name,mode,delivery,max_capacity,venue,active,flexible',
  class_sessions:
    'id,class_id,tutor_id,starts_at,ends_at,status,review_status,topic,verified_by,approved_by',
};
// Jadual yang tidak pernah dipaparkan dalam UI (elak permintaan HTTP sia-sia dalam mod sandaran).
const UNUSED_FALLBACK_TABLES = new Set(['branches', 'private_import_batches', 'payment_evidence']);
// Jadual yang sentiasa kosong mengikut polisi RLS bagi tutor/penjaga (elak imbasan RLS sia-sia).
const SKIP_BY_ROLE: Partial<Record<Role, Set<string>>> = {
  tutor: new Set([
    'monthly_student_reports',
    'report_deliveries',
    'program_fee_rates',
    'session_credits',
    'session_credit_uses',
    'payment_sessions',
    'fee_plans',
    'fee_assignments',
    'invoices',
    'invoice_items',
    'payments',
    'payment_allocations',
    'receipts',
    'tutor_payout_batches',
    'private_import_rows',
  ]),
  guardian: new Set([
    'monthly_tutor_remarks',
    'report_deliveries',
    'program_fee_rates',
    'class_rate_overrides',
    'tutor_rate_overrides',
    'tutor_payment_details',
    'tutor_month_payments',
    'tutor_month_closures',
    'tutor_applications',
    'staff_profiles',
    'class_tutors',
    'fee_plans',
    'fee_assignments',
    'tutor_allowance_rates',
    'tutor_allowance_entries',
    'tutor_payout_batches',
    'tutor_payouts',
    'tutor_adjustments',
    'private_import_rows',
  ]),
};
const FALLBACK_CONCURRENCY = 8;
const LOGO_TTL_MS = 45 * 60 * 1000;
// Ingat jika migrasi 54 (load_portal_data) belum dipasang pada pelayan ini supaya muat berikutnya
// tidak membazir satu permintaan RPC yang gagal.
const missingPortalRpc = new WeakSet<SupabaseClient>();
const logoUrlCache = new Map<string, { url: string; expiresAt: number }>();

function isMissingRpc(error: { code?: string; message?: string }) {
  return (
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    (/load_portal_data/i.test(String(error.message || '')) &&
      /not find|does not exist|schema cache/i.test(String(error.message || '')))
  );
}

export function normalizeDataset(raw: Record<string, unknown>): Dataset {
  const out: Dataset = {};
  for (const table of Object.keys(projections)) {
    const rows = raw[table];
    out[table] = Array.isArray(rows) ? (rows as Row[]) : [];
  }
  return out;
}

export function applyCachedLogoUrl(dataset: Dataset) {
  const logo = dataset.organizations?.[0]?.logo_path;
  if (!logo) return;
  const cached = logoUrlCache.get(String(logo));
  if (cached && cached.expiresAt > Date.now()) {
    dataset.organizations[0].logo_url = cached.url;
  }
}

export async function resolveLogoUrl(db: SupabaseClient, logoPath: string): Promise<string | null> {
  const cached = logoUrlCache.get(logoPath);
  if (cached && cached.expiresAt > Date.now()) return cached.url;
  try {
    const { data } = await db.storage.from('academy-logos').createSignedUrl(logoPath, 3600);
    if (data?.signedUrl) {
      logoUrlCache.set(logoPath, { url: data.signedUrl, expiresAt: Date.now() + LOGO_TTL_MS });
      return data.signedUrl;
    }
  } catch {
    // Logo ialah hiasan pilihan; kegagalan storan tidak boleh melambatkan atau menggagalkan muat data.
  }
  return null;
}

async function mapWithLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const idx = next++;
      results[idx] = await worker(items[idx]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

export async function loadData(ctx: {
  db: SupabaseClient;
  org: string;
  role?: Role;
}): Promise<Dataset> {
  // Laluan pantas (migrasi 54/56): 1 panggilan RPC berbanding ~48 permintaan jadual berasingan.
  if (!missingPortalRpc.has(ctx.db)) {
    const { data, error } = await ctx.db.rpc('load_portal_data', { org: ctx.org });
    if (!error && data && typeof data === 'object' && !Array.isArray(data)) {
      const dataset = normalizeDataset(data as Record<string, unknown>);
      // Jangan sekat paparan menunggu URL bertandatangan logo; guna cache jika ada.
      applyCachedLogoUrl(dataset);
      return dataset;
    }
    if (error && isMissingRpc(error)) {
      missingPortalRpc.add(ctx.db);
    } else if (error) {
      throw new Error(error.message || 'Gagal membaca data portal');
    }
  }

  // Sandaran sebelum migrasi 54 dipasang: langkau jadual tidak diguna/tiada akses peranan dan hadkan
  // keserentakan supaya sambungan pelayan/PostgREST tidak sesak.
  const roleSkip = ctx.role ? SKIP_BY_ROLE[ctx.role] : undefined;
  const entries = Object.entries(projections);
  const pairs = await mapWithLimit(entries, FALLBACK_CONCURRENCY, async ([table, fields]) => {
    if (UNUSED_FALLBACK_TABLES.has(table) || roleSkip?.has(table)) {
      return [table, [] as Row[]] as const;
    }
    if (table === 'staff_profiles') {
      const { data, error } = await ctx.db.rpc('staff_directory_v2', { org: ctx.org });
      if (error) throw new Error('Gagal membaca direktori tutor');
      return [table, (data ?? []) as Row[]] as const;
    }
    const build = (columns: string) => {
      const query = ctx.db.from(table).select(columns).order('created_at');
      if (table === 'organizations') return query.eq('id', ctx.org);
      return query.eq('organization_id', ctx.org);
    };
    let query = build(fields);
    // Pagination avoids Supabase's default 1000-row truncation. Every page remains under RLS.
    const rows: Row[] = [];
    for (let offset = 0; ; offset += 1000) {
      let { data, error } = await query.range(offset, offset + 999);
      if (error && offset === 0 && FALLBACK_FIELDS[table]) {
        query = build(FALLBACK_FIELDS[table]);
        ({ data, error } = await query.range(offset, offset + 999));
      }
      // Jadual kadar khas belum wujud sebelum migrasi 38 dipasang: anggap kosong.
      if (error && OPTIONAL_TABLES.includes(table)) break;
      if (error) throw new Error(`Gagal membaca ${table}`);
      rows.push(...((data ?? []) as unknown as Row[]));
      if (!data || data.length < 1000) break;
    }
    return [table, rows] as const;
  });
  const dataset = Object.fromEntries(pairs) as unknown as Dataset;
  applyCachedLogoUrl(dataset);
  return dataset;
}
