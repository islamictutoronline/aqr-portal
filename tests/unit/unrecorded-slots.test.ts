import { describe, it, expect } from 'vitest';
import { demoData } from '../../src/lib/demo';
import { unrecordedSlots } from '../../src/lib/monthly-quota';

// Demo: sesi 12–17 ialah slot `scheduled` pada 10 Okt 2026; tutor = i % 3, kelas = i % 6.
const classes = ['class-0', 'class-1', 'class-2', 'class-3', 'class-4', 'class-5'];
const ids = (rows: { id: unknown }[]) => rows.map((r) => r.id);

describe('peringatan slot jadual belum direkod (tutor)', () => {
  it('menyenaraikan slot lepas bulan yang belum Selesai', () => {
    const d = demoData();
    expect(
      ids(unrecordedSlots(d, 'tutor-0', classes, new Date('2026-10-20T12:00:00+08:00'))),
    ).toEqual(['session-12', 'session-15']);
    // Bulan lepas masih dikira (Selesai Oktober boleh ditekan pada November).
    expect(
      ids(unrecordedSlots(d, 'tutor-0', classes, new Date('2026-11-03T12:00:00+08:00'))),
    ).toEqual(['session-12', 'session-15']);
  });
  it('melangkau slot belum tamat, kelas lain, bulan lama dan bulan yang sudah Selesai', () => {
    const d = demoData();
    // Slot 08:00–08:30 belum tamat pada 08:10.
    expect(
      ids(unrecordedSlots(d, 'tutor-0', classes, new Date('2026-10-10T08:10:00+08:00'))),
    ).not.toContain('session-12');
    expect(
      unrecordedSlots(d, 'tutor-0', ['class-1'], new Date('2026-10-20T12:00:00+08:00')),
    ).toEqual([]);
    expect(unrecordedSlots(d, 'tutor-0', classes, new Date('2026-12-05T12:00:00+08:00'))).toEqual(
      [],
    );
    d.tutor_month_closures = [{ id: 'c1', staff_id: 'tutor-0', period: '2026-10' }];
    expect(unrecordedSlots(d, 'tutor-0', classes, new Date('2026-10-31T23:00:00+08:00'))).toEqual(
      [],
    );
  });
  it('melangkau slot pada hari kelas itu sudah direkod pada masa lain', () => {
    const d = demoData();
    d.class_sessions.push({
      id: 'session-extra',
      class_id: 'class-0',
      tutor_id: 'tutor-0',
      starts_at: '2026-10-10T15:00:00+08:00',
      ends_at: '2026-10-10T15:30:00+08:00',
      status: 'completed',
    });
    expect(
      ids(unrecordedSlots(d, 'tutor-0', classes, new Date('2026-10-20T12:00:00+08:00'))),
    ).toEqual(['session-15']);
  });
});
