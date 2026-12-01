import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { loadData, projections, resolveLogoUrl } from '../../src/lib/data';
import { demoData } from '../../src/lib/demo';
import { demoFamilyPayment, sessionPayStats, studentCarry } from '../../src/lib/billing';
import { quotaCarry, quotaUsed } from '../../src/lib/monthly-quota';

describe('loadData (RPC pantas & sandaran berfokus peranan)', () => {
  it('menggunakan 1 panggilan RPC load_portal_data tanpa menyekat pada logo dan mencache URL logo', async () => {
    const sample = {
      organizations: [{ id: 'org-1', name: 'AQR', logo_path: 'org-1/logo.png' }],
      students: [{ id: 's-1', full_name: 'Ali' }],
    };
    const rpc = vi.fn().mockResolvedValue({ data: sample, error: null });
    const from = vi.fn();
    const createSignedUrl = vi.fn().mockResolvedValue({
      data: { signedUrl: 'https://cdn.example/logo.png' },
      error: null,
    });
    const db = {
      rpc,
      from,
      storage: { from: () => ({ createSignedUrl }) },
    } as unknown as SupabaseClient;

    // Muat pertama tidak menyekat pada createSignedUrl (logo dimuat di latar).
    const first = await loadData({ db, org: 'org-1', role: 'owner' });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('load_portal_data', { org: 'org-1' });
    expect(from).not.toHaveBeenCalled();
    expect(createSignedUrl).not.toHaveBeenCalled();
    expect(first.students).toEqual([{ id: 's-1', full_name: 'Ali' }]);
    expect(Object.keys(first).sort()).toEqual(Object.keys(projections).sort());

    // Resolve logo di latar sekali, kemudian cache digunakan secara segerak pada muat kedua.
    expect(await resolveLogoUrl(db, 'org-1/logo.png')).toBe('https://cdn.example/logo.png');
    expect(await resolveLogoUrl(db, 'org-1/logo.png')).toBe('https://cdn.example/logo.png');
    expect(createSignedUrl).toHaveBeenCalledTimes(1);

    const second = await loadData({ db, org: 'org-1', role: 'owner' });
    expect(createSignedUrl).toHaveBeenCalledTimes(1);
    expect(second.organizations[0].logo_url).toBe('https://cdn.example/logo.png');
  });

  it('beralih ke sandaran berfokus peranan apabila PGRST202 dan menghadkan keserentakan <= 8', async () => {
    let active = 0;
    let peak = 0;
    const queriedTables: string[] = [];
    const rpc = vi.fn(async (name: string) => {
      if (name === 'load_portal_data')
        return { data: null, error: { code: 'PGRST202', message: 'Could not find function' } };
      return {
        data: [{ id: 't-1', display_name: 'Tutor', active: true, role: 'tutor' }],
        error: null,
      };
    });
    const from = vi.fn((table: string) => {
      queriedTables.push(table);
      const chain = {
        select: () => chain,
        order: () => chain,
        eq: () => chain,
        range: async () => {
          active++;
          peak = Math.max(peak, active);
          await new Promise((r) => setTimeout(r, 2));
          active--;
          return { data: [], error: null };
        },
      };
      return chain;
    });
    const db = {
      rpc,
      from,
      storage: { from: () => ({ createSignedUrl: vi.fn() }) },
    } as unknown as SupabaseClient;

    const data = await loadData({ db, org: 'org-1', role: 'tutor' });
    expect(peak).toBeLessThanOrEqual(8);
    expect(queriedTables).not.toContain('invoices');
    expect(queriedTables).not.toContain('branches');
    expect(queriedTables).not.toContain('private_import_batches');
    expect(queriedTables).not.toContain('monthly_student_reports');
    expect(data.invoices).toEqual([]);
    expect(data.staff_profiles).toHaveLength(1);

    // Muat seterusnya pada klien sama tidak lagi membazir panggilan RPC load_portal_data.
    rpc.mockClear();
    await loadData({ db, org: 'org-1', role: 'tutor' });
    expect(rpc).not.toHaveBeenCalledWith('load_portal_data', expect.anything());
  });
});

describe('indeks billing & monthly-quota (WeakMap)', () => {
  it('mengira kuota, sesi ganti dan statistik bayaran dengan tepat termasuk selepas mutasi demo', () => {
    const data = demoData();
    const s12 = data.students.find((s) => s.full_name === 'Murid Contoh 12')!;
    const e12 = data.enrollments.find((e) => e.student_id === s12.id)!;
    const g12 = data.student_guardians.find(
      (l) => l.student_id === s12.id && l.is_billing_contact,
    )!;

    expect(studentCarry(data, s12.id, '2026-10')).toBe(2);
    expect(quotaCarry(data, e12.class_id, '2026-10')).toBe(2);
    expect(quotaUsed(data, e12.class_id, '2026-10')).toBe(2);

    const before = sessionPayStats(data, s12.id, '2026-10');
    expect(before.recorded).toBe(2);
    expect(before.paid).toBe(0);

    // Mutasi in-place demoFamilyPayment membatalkan cache dan mengemas kini statistik dengan tepat.
    const next = structuredClone(data);
    // Warm up cache pada `next` dahulu untuk menguji invalidasi cache.
    expect(sessionPayStats(next, s12.id, '2026-10').paid).toBe(0);
    demoFamilyPayment(
      next,
      {
        billing_period: '2026-10',
        guardian: g12.guardian_id,
        paid_on: '2026-10-20',
        amount_sen: 12000,
      },
      'test-pay',
    );
    const after = sessionPayStats(next, s12.id, '2026-10');
    expect(after.paid).toBe(2);
    expect(after.unpaid).toBe(0);
  });
});
