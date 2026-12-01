'use client';
import { apiFetch, isStatic } from '@/lib/transport';
import { Dataset, Role, formatMoney } from '@/lib/core';
import type { Dialog } from './app';
type Props = {
  data: Dataset;
  role: Role;
  section: string;
  month: string;
  demo: boolean;
  open: (dialog: Dialog) => void;
  mutate: (operation: string, payload: Record<string, unknown>) => Promise<boolean>;
};
function ToolsBody({ data, role, section, demo, open, mutate }: Props) {
  const academic = ['owner', 'admin'].includes(role),
    finance = ['owner', 'admin'].includes(role);
  const options = (table: string, field: string): [string, string][] =>
    (data[table] || [])
      .filter((r) => table !== 'staff_profiles' || r.role === 'tutor')
      .map((r) => [r.id, String(r[field])]);

  // Lejar pelarasan elaun legasi hanya dipaparkan apabila benar-benar ada rekod pelarasan.
  if (section === 'allowance' && finance && (data.tutor_adjustments || []).length > 0)
    return (
      <section className="card">
        <h2>Sejarah pelarasan elaun</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Amaun</th>
                <th>Sebab</th>
                <th>Status</th>
                <th>Tindakan</th>
              </tr>
            </thead>
            <tbody>
              {(data.tutor_adjustments || []).map((a) => (
                <tr key={a.id}>
                  <td>{formatMoney(Number(a.amount_sen))}</td>
                  <td>{String(a.reason)}</td>
                  <td>{a.checker_id ? 'Diluluskan' : 'Menunggu pelulus'}</td>
                  <td>
                    {Boolean(a.checker_id) && !a.paid_at && (
                      <button
                        disabled={demo}
                        onClick={() =>
                          open({
                            title: 'Catat bayaran pelarasan',
                            operation: 'pay_adjustment',
                            fields: [{ name: 'payment_ref', label: 'Rujukan bank' }],
                            transform: (v) => ({ ...v, adjustment: a.id }),
                          })
                        }
                      >
                        Catat pembayaran
                      </button>
                    )}
                    {Boolean(a.paid_at) && <span>Dibayar · {String(a.payment_reference)}</span>}
                    {!a.checker_id && (
                      <button
                        disabled={demo}
                        onClick={() =>
                          mutate('adjustment', {
                            entry: a.entry_id,
                            amount: 0,
                            reason: String(a.reason),
                            adjustment: a.id,
                          })
                        }
                      >
                        Luluskan pelarasan
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );

  // Muat naik logo hanya tersedia pada binaan pelayan (Next.js); tiada kad kosong pada Pages.
  if (section === 'settings' && role === 'owner' && !isStatic())
    return (
      <section className="card">
        <h2>Logo akademi</h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await apiFetch('/api/logo', {
              method: 'POST',
              body: new FormData(e.currentTarget),
            });
            if (r.ok) window.location.reload();
          }}
        >
          <label>
            Logo rasmi JPG / PNG (maksimum 2 MB)
            <input name="file" type="file" accept="image/jpeg,image/png" required disabled={demo} />
          </label>
          <button disabled={demo} type="submit">
            Muat naik logo
          </button>
        </form>
      </section>
    );

  if (section === 'reports' && academic && (data.private_import_rows || []).length)
    return (
      <section className="card">
        <h2>Semakan import peribadi</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Tarikh</th>
                <th>Program</th>
                <th>Status</th>
                <th>Pemetaan</th>
              </tr>
            </thead>
            <tbody>
              {data.private_import_rows.map((r) => (
                <tr key={r.id}>
                  <td>{String(r.reported_date)}</td>
                  <td>{String(r.program_code)}</td>
                  <td>{String(r.status)}</td>
                  <td>
                    <button
                      onClick={() =>
                        open({
                          title: 'Petakan catatan kepada rekod sah',
                          operation: 'map_import',
                          fields: [
                            {
                              name: 'student',
                              label: 'Murid',
                              options: options('students', 'full_name'),
                            },
                            {
                              name: 'session',
                              label: 'Sesi',
                              options: data.class_sessions
                                .filter(
                                  (s) =>
                                    String(s.starts_at).slice(0, 10) === String(r.reported_date),
                                )
                                .map((s) => [
                                  s.id,
                                  `${s.starts_at} · ${data.classes.find((c) => c.id === s.class_id)?.name}`,
                                ]),
                            },
                          ],
                          transform: (v) => ({ ...v, import_row: r.id }),
                        })
                      }
                    >
                      Semak pemetaan
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );

  return null;
}
export function AdditionalTools(props: Props) {
  const body = ToolsBody(props);
  if (!body || props.section === 'settings') return body;
  return (
    <details className="more-tools">
      <summary>Lagi pilihan</summary>
      {body}
    </details>
  );
}
