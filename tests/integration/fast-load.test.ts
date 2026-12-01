import { PGlite } from '@electric-sql/pglite';
import { readFile, readdir } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { projections } from '../../src/lib/data';

// Migrasi 54: load_portal_data (1 RPC) mesti sepadan 100% dengan polisi RLS bagi owner, tutor,
// guardian dan menolak pengguna tanpa akses; extend_schedule berasaskan set kekal idempoten.
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const org = id(1),
  owner = id(10),
  tutorA = id(11),
  tutorB = id(12),
  guardianA = id(21),
  guardianB = id(22),
  outsider = id(99),
  subj = id(41),
  iqra = id(42);
let db: PGlite;

async function asUser(uid: string) {
  await db.exec(`reset role;
    select set_config('request.jwt.claim.sub','${uid}',false);
    set role authenticated;`);
}

async function directRlsIds(table: string): Promise<string[]> {
  if (table === 'staff_profiles') {
    const r = await db.query<{ id: string }>('select id from staff_directory_v2($1)', [org]);
    return r.rows.map((x) => x.id).sort();
  }
  const where = table === 'organizations' ? 'id=$1' : 'organization_id=$1';
  const r = await db.query<{ id: string }>(`select id from public.${table} where ${where}`, [org]);
  return r.rows.map((x) => x.id).sort();
}

beforeAll(async () => {
  const src = await readFile('tests/integration/database.test.ts', 'utf8');
  db = new PGlite();
  await db.exec(src.match(/"(create role anon;[^"]*)"/)![1]);
  for (const f of (await readdir('supabase/migrations')).filter((x) => x.endsWith('.sql')).sort())
    await db.exec(await readFile(`supabase/migrations/${f}`, 'utf8'));

  await db.exec(`
    insert into auth.users(id) values('${owner}'),('${tutorA}'),('${tutorB}'),('${guardianA}'),('${guardianB}'),('${outsider}');
    insert into organizations(id,slug,name) values('${org}','aqr-fast','AQR Fast Test');
    insert into staff_profiles(id,auth_user_id,display_name) values
      ('${owner}','${owner}','Pemilik'),
      ('${tutorA}','${tutorA}','Tutor A'),
      ('${tutorB}','${tutorB}','Tutor B');
    insert into staff_memberships(organization_id,staff_id,role) values
      ('${org}','${owner}','owner'),
      ('${org}','${tutorA}','tutor'),
      ('${org}','${tutorB}','tutor');
    insert into subjects(id,organization_id,slug,name) values('${subj}','${org}','mengaji','Mengaji');
    insert into programs(id,organization_id,subject_id,code,name) values('${iqra}','${org}','${subj}','IQRA','Iqra''');
    insert into assessment_options(organization_id,subject_id,group_code,code,label) values
      ('${org}','${subj}','skill','makhraj','makhraj'),
      ('${org}','${subj}','participation','aktif','aktif'),
      ('${org}','${subj}','focus','sebutan','sebutan yang tepat');
    insert into program_fee_rates(organization_id,program_code,duration_minutes,amount_sen,effective_from)
      values('${org}','IQRA',30,2500,'2025-01-01');
  `);

  // Tutor A mendaftar Murid A (jadual tetap) + rekod kehadiran & ulasan.
  await asUser(tutorA);
  const studentA = (
    await db.query<{ id: string }>('select tutor_enrol_student($1,$2,$3,30,$4,$5,null,$6,$7) id', [
      org,
      'Murid A',
      iqra,
      JSON.stringify([{ day: 1, time: '20:00' }]),
      '2027-12-31',
      'Waris A',
      '0121112222',
    ])
  ).rows[0].id;
  const classA = (
    await db.query<{ class_id: string }>('select class_id from enrollments where student_id=$1', [
      studentA,
    ])
  ).rows[0].class_id;
  const sessionA = (
    await db.query<{ id: string }>('select create_session($1,$2,$3,$4,30,$5) id', [
      org,
      classA,
      tutorA,
      '2026-11-10T12:00:00Z',
      'Iqra 1',
    ])
  ).rows[0].id;
  await db.query('select record_assessment($1,$2,$3,$4,$5,$6)', [
    org,
    sessionA,
    studentA,
    'present',
    JSON.stringify({
      skill: 'makhraj',
      mastery: 4,
      participation: 'aktif',
      focus: 'sebutan',
      reading: { kind: 'iqra', book: 1, page: 12 },
    }),
    true,
  ]);
  await db.query('select save_tutor_remark($1,$2,$3,$4)', [
    org,
    studentA,
    '2026-11',
    'Bacaan baik',
  ]);

  // Tutor B mendaftar Murid B (jadual fleksibel) — tidak boleh dilihat oleh Tutor A atau Waris A.
  await asUser(tutorB);
  await db.query('select tutor_enrol_student($1,$2,$3,30,$4,$5,null,$6,$7,null,true)', [
    org,
    'Murid B',
    iqra,
    JSON.stringify([{ day: 2, time: '20:00' }]),
    '2027-12-31',
    'Waris B',
    '0123334444',
  ]);

  // Pautkan Waris A & Waris B kepada auth_user_id; pemilik jana laporan diluluskan & bayaran keluarga.
  await db.exec(`reset role;
    update public.guardians set auth_user_id='${guardianA}' where organization_id='${org}' and phone='+60121112222';
    update public.guardians set auth_user_id='${guardianB}' where organization_id='${org}' and phone='+60123334444';`);

  await asUser(owner);
  const gAId = (
    await db.query<{ id: string }>('select id from guardians where auth_user_id=$1', [guardianA])
  ).rows[0].id;
  const repA = (
    await db.query<{ id: string }>('select prepare_student_report($1,$2,$3) id', [
      org,
      studentA,
      '2026-11',
    ])
  ).rows[0].id;
  await db.query('select approve_student_report($1,$2)', [org, repA]);
  await db.query('select record_family_payment($1,$2,$3,$4,$5)', [
    org,
    '2026-11',
    gAId,
    '2026-11-15',
    5000, // RM50 = 1 sesi invois (RM25) + 1 sesi kredit (RM25)
  ]);
});

describe('migrasi 54: load_portal_data dan extend_schedule', () => {
  for (const [label, uid] of [
    ['owner', owner],
    ['tutor', tutorA],
    ['guardian', guardianA],
  ] as const) {
    it(`load_portal_data bagi ${label} sepadan 100% dengan polisi RLS semua jadual`, async () => {
      await asUser(uid);
      const data = (
        await db.query<{ data: Record<string, { id: string }[]> }>(
          'select load_portal_data($1) data',
          [org],
        )
      ).rows[0].data;

      const tables = Object.keys(projections);
      expect(Object.keys(data).sort()).toEqual([...tables].sort());

      const trimmedTables = new Set([
        'class_sessions',
        'generated_parent_comments',
        'branches',
        'fee_plans',
        'fee_assignments',
        'payment_evidence',
        'private_import_rows',
        'private_import_batches',
      ]);
      for (const table of tables) {
        const rpcIds = data[table].map((r) => r.id).sort();
        const rlsIds = await directRlsIds(table);
        if (trimmedTables.has(table)) {
          // Jadual ditapis tidak pernah membocorkan baris luar RLS.
          const allowed = new Set(rlsIds);
          expect(
            rpcIds.every((x) => allowed.has(x)),
            `jadual ${table} (${label})`,
          ).toBe(true);
        } else {
          expect(rpcIds, `jadual ${table} (${label})`).toEqual(rlsIds);
        }
      }
      // Semua sesi selesai sentiasa dipulangkan oleh load_portal_data.
      expect(data.class_sessions.length).toBeGreaterThanOrEqual(1);

      if (label === 'tutor') {
        expect(data.students.length).toBe(1);
        expect(data.invoices.length).toBe(0);
        expect(data.session_credits.length).toBe(0);
      }
      if (label === 'guardian') {
        expect(data.students.length).toBe(1);
        expect(data.monthly_student_reports.length).toBe(1);
        expect(data.invoices.length).toBe(1);
        expect(data.session_credits.length).toBe(1);
        expect(data.staff_profiles.length).toBe(0);
      }
    });
  }

  it('menolak pengguna luar tanpa akses organisasi (42501)', async () => {
    await asUser(outsider);
    await expect(db.query('select load_portal_data($1)', [org])).rejects.toThrow(
      /Akses tidak dibenarkan/,
    );
  });

  it('migrasi 56: load_portal_bootstrap memulangkan konteks + data dalam 1 RPC dan menanda orang luar pending', async () => {
    for (const [uid, expectedRole] of [
      [owner, 'owner'],
      [tutorA, 'tutor'],
      [guardianA, 'guardian'],
    ] as const) {
      await asUser(uid);
      const res = (
        await db.query<{
          res: {
            pending?: boolean;
            ctx?: { org: string; role: string; name: string };
            data?: Record<string, unknown[]>;
          };
        }>('select load_portal_bootstrap() res')
      ).rows[0].res;
      expect(res.pending).toBeUndefined();
      expect(res.ctx?.org).toBe(org);
      expect(res.ctx?.role).toBe(expectedRole);
      expect(res.data?.students?.length).toBeGreaterThanOrEqual(1);
    }

    await asUser(outsider);
    const out = (
      await db.query<{ res: { pending?: boolean; data?: unknown } }>(
        'select load_portal_bootstrap() res',
      )
    ).rows[0].res;
    expect(out.pending).toBe(true);
    expect(out.data).toBeUndefined();
  });

  it('extend_schedule berasaskan set idempoten dan melangkau kelas fleksibel', async () => {
    await asUser(owner);
    // Kali pertama selepas enrol sudah diisi: 0 baris baharu.
    const first = (await db.query<{ n: number }>('select extend_schedule($1) n', [org])).rows[0].n;
    expect(first).toBe(0);

    // Padam sesi akan datang kelas tetap, jalankan extend_schedule: ia menjana semula, kemudian 0.
    await db.exec(`reset role;
      delete from public.class_sessions where organization_id='${org}' and status='scheduled' and starts_at>now();`);
    await asUser(tutorA);
    const regenerated = (await db.query<{ n: number }>('select extend_schedule($1) n', [org]))
      .rows[0].n;
    expect(regenerated).toBeGreaterThan(0);
    const again = (await db.query<{ n: number }>('select extend_schedule($1) n', [org])).rows[0].n;
    expect(again).toBe(0);

    // Kelas fleksibel Tutor B tetap tidak dijana sesi automatik.
    await asUser(tutorB);
    const flexCount = (await db.query<{ n: number }>('select extend_schedule($1) n', [org])).rows[0]
      .n;
    expect(flexCount).toBe(0);
  });

  it('migrasi 59: elaun tutor dan admin sentiasa selari selepas Padam murid dan Padam kelas', async () => {
    // Tutor B daftar murid baharu, rekod 1 kelas, kemudian tekan Padam murid (remove_student).
    await asUser(tutorB);
    const st = (
      await db.query<{ id: string }>(
        'select tutor_enrol_student($1,$2,$3,30,$4,$5,null,$6,$7) id',
        [
          org,
          'Murid Arkib Tally',
          iqra,
          JSON.stringify([{ day: 3, time: '20:00' }]),
          '2027-12-31',
          'Waris Tally',
          '0129998888',
        ],
      )
    ).rows[0].id;
    const cid = (
      await db.query<{ class_id: string }>('select class_id from enrollments where student_id=$1', [
        st,
      ])
    ).rows[0].class_id;
    const sid = (
      await db.query<{ id: string }>('select create_session($1,$2,$3,$4,30,$5) id', [
        org,
        cid,
        tutorB,
        '2026-11-18T12:00:00Z',
        'Iqra 1',
      ])
    ).rows[0].id;
    await db.query('select record_assessment($1,$2,$3,$4,$5,true)', [
      org,
      sid,
      st,
      'present',
      JSON.stringify({ mastery: 'not_assessed' }),
    ]);
    await db.query('select remove_student($1,$2)', [org, st]);

    // Tutor B masih melihat kehadiran sesi yang dia ajar (sama seperti Admin → 100% tally).
    const tutorData = (
      await db.query<{ data: { attendance: { session_id: string }[] } }>(
        'select load_portal_data($1) data',
        [org],
      )
    ).rows[0].data;
    expect(tutorData.attendance.some((a) => a.session_id === sid)).toBe(true);

    // Apabila Tutor B menekan Padam kelas (void_session), ia hilang serentak di Tutor dan Admin.
    await db.query('select void_session($1,$2)', [org, sid]);
    const tutorAfter = (
      await db.query<{
        data: {
          attendance: { session_id: string }[];
          class_sessions: { id: string; status: string }[];
        };
      }>('select load_portal_data($1) data', [org])
    ).rows[0].data;
    expect(tutorAfter.attendance.some((a) => a.session_id === sid)).toBe(false);
    expect(tutorAfter.class_sessions.some((s) => s.id === sid && s.status === 'completed')).toBe(
      false,
    );

    await asUser(owner);
    const adminAfter = (
      await db.query<{
        data: {
          attendance: { session_id: string }[];
          class_sessions: { id: string; status: string }[];
        };
      }>('select load_portal_data($1) data', [org])
    ).rows[0].data;
    expect(adminAfter.attendance.some((a) => a.session_id === sid)).toBe(false);
    expect(adminAfter.class_sessions.some((s) => s.id === sid && s.status === 'completed')).toBe(
      false,
    );
  });
});
