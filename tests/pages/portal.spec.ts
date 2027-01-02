import { test, expect, type Page, type Locator } from '@playwright/test';
// Isi borang Daftar murid (model individu dengan satu slot mingguan).
async function enrol(page: Page, name: string, program: string) {
  await page.getByRole('button', { name: 'Daftar murid', exact: true }).click();
  await page.getByLabel('Nama penuh', { exact: true }).fill(name);
  await page.getByLabel('No. WhatsApp penjaga').fill('012-345 6789');
  await page.getByRole('combobox', { name: 'Program' }).selectOption({ label: program });
  await page.getByRole('combobox', { name: 'Minit setiap sesi' }).selectOption('30');
  await page.getByRole('combobox', { name: 'Kelas 1: hari' }).selectOption({ label: 'Isnin' });
  await page.getByLabel('Jam').first().fill('20:00');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
}
import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
// Tekan nama murid → borang "Rekod kelas baharu" (tarikh lalai hari ini); isi tarikh/jam dan teruskan.
async function newClassRecord(page: Page, pick: Locator, date?: string, time?: string) {
  await pick.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: /Rekod kelas baharu/ })).toBeVisible();
  if (date) await dialog.getByLabel('Tarikh kelas').fill(date);
  if (time) await dialog.getByLabel('Jam').fill(time);
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
}
// Rekod sedia ada hanya dibuka melalui amaran "Sudah ada rekod" → Ubah rekod itu (atau Edit).
async function openRecorded(page: Page, pick: Locator, date: string) {
  await pick.click();
  await page.getByRole('dialog').getByLabel('Tarikh kelas').fill(date);
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(page.getByText(/Sudah ada rekod kelas pada/)).toBeVisible();
  await page.getByRole('button', { name: 'Ubah rekod itu' }).click();
}

test('static entrance is locked and does not default to an admin demo', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Selamat kembali ke AQR' })).toBeVisible();
  await expect(page.getByLabel('Pratonton peranan demo')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Daftar murid', exact: true })).toHaveCount(0);
});
test('mobile search remains usable and the menu traps and restores keyboard focus', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1#/students');
  const search = page.getByRole('searchbox', { name: 'Cari rekod' });
  await expect(search).toBeVisible();
  await search.fill('Murid Contoh 01');
  await expect(page.locator('table').getByText('Murid Contoh 01', { exact: true })).toBeVisible();
  await expect(page.locator('table').getByText('Murid Contoh 02', { exact: true })).toHaveCount(0);
  const toggle = page.getByRole('button', { name: 'Buka menu', exact: true });
  await toggle.click();
  const menu = page.getByRole('dialog', { name: 'Menu utama' });
  const close = menu.getByRole('button', { name: 'Tutup menu', exact: true });
  await expect(close).toBeFocused();
  await close.press('Shift+Tab');
  await expect(menu.locator('nav button').last()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.sidebar')).toHaveAttribute('inert', '');
  await toggle.click();
  await page.getByRole('button', { name: 'Tutup latar menu', exact: true }).click({
    position: { x: 370, y: 200 },
  });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});
test('all existing modules work as static pages with hash navigation and no local APIs', async ({
  page,
}) => {
  const errors: string[] = [];
  const apis: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (new URL(r.url()).pathname.startsWith('/api/')) apis.push(r.url());
  });
  for (const screen of [
    'students',
    'guardians',
    'tutors',
    'classes',
    'calendar',
    'finance',
    'allowance',
    'reports',
    'parent',
    'settings',
  ]) {
    await page.goto(`/?demo=1#/${screen}`);
    await expect(page.locator('#main')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
  }
  expect(errors).toEqual([]);
  expect(apis).toEqual([]);
});
test('compact phones retain search and keep reports and money summaries inside the viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 850 });
  for (const screen of ['dashboard', 'students', 'reports', 'finance', 'allowance']) {
    await page.goto(`/?demo=1#/${screen}`);
    // Utama dan Laporan tiada carian umum (Laporan ada carian sendiri).
    const search = page.getByRole('searchbox', { name: 'Cari rekod' });
    if (['dashboard', 'reports'].includes(screen)) await expect(search).toHaveCount(0);
    else await expect(search).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
  }
});
test('admin approves a report, downloads actual PDF and ZIP, then parent sees only own approved report', async ({
  page,
}) => {
  await page.goto('/?demo=1#/reports');
  await page.getByRole('tab', { name: 'Semak & lulus laporan' }).click();
  await page.getByRole('button', { name: 'Sediakan draf bulanan' }).click();
  // Laporan dikumpulkan mengikut tutor; buka semua kumpulan.
  for (const summary of await page.locator('.tutor-group > summary').all()) await summary.click();
  const card = page
    .locator('.report-item')
    .filter({ has: page.getByRole('heading', { name: 'Murid Contoh 01', exact: true }) });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Lihat laporan' }).click();
  await page.getByRole('button', { name: 'Luluskan laporan ini' }).click();
  await expect(card.getByText('DILULUSKAN', { exact: true })).toBeVisible();
  const pdfWait = page.waitForEvent('download');
  await card.getByRole('button', { name: 'Muat turun PDF' }).click();
  const pdf = await pdfWait;
  await pdf.saveAs(`docs/evidence/student-report-${test.info().project.name}.pdf`);
  const bytes = await readFile((await pdf.path())!);
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(0);
  const zipWait = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Muat turun ZIP bulanan' }).click();
  const zip = await zipWait;
  const files = await JSZip.loadAsync(await readFile((await zip.path())!));
  expect(Object.keys(files.files)).toHaveLength(1);
  await card.getByRole('button', { name: 'Sediakan mesej WhatsApp' }).first().click();
  await expect(page.getByLabel('Draf mesej WhatsApp')).toHaveValue(/Murid Contoh 01/);
  await page.getByRole('button', { name: 'Tutup mesej' }).click();
  await card.getByRole('combobox').first().selectOption('sent');
  await expect(card.getByRole('combobox').first()).toHaveValue('sent');
  await page.getByLabel('Pratonton peranan demo').selectOption('guardian');
  await expect(page.getByRole('heading', { name: 'Perjalanan ilmu anak anda' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Muat turun PDF', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hantar bayaran' })).toHaveCount(0);
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sediakan draf bulanan' })).toHaveCount(0);
  await expect(page.getByText('Murid Contoh 02', { exact: true })).toHaveCount(0);
  // The fixture links more than one child to this guardian.
  expect(await page.locator('.child-selector button').count()).toBeGreaterThan(1);
  await page.locator('.child-selector button').nth(1).click();
  await expect(page.getByRole('button', { name: 'Muat turun PDF', exact: true })).toHaveCount(0);
});
test('delivery marks tutors who have not pressed Selesai in red', async ({ page }) => {
  await page.goto('/?demo=1#/reports');
  // Data demo belum ada rekod Selesai: setiap kumpulan tutor ditanda merah.
  const group = page.locator('.delivery-group[data-tutor-id]:not([data-tutor-id="none"])').first();
  await expect(group).toHaveClass(/not-closed/);
  await expect(group.locator('summary .tag.danger')).toHaveText('Belum tekan Selesai');
  await expect(group.locator('.tutor-group-name')).toHaveCSS('color', 'rgb(180, 35, 24)');
});
test('stale reports are flagged on the dashboard and regenerated with one button', async ({
  page,
}) => {
  await page.goto('/?demo=1#/reports');
  await page.getByLabel('Bulan laporan').fill('2026-10');
  await page.getByRole('tab', { name: 'Semak & lulus laporan' }).click();
  await page.getByRole('button', { name: 'Sediakan draf bulanan' }).click();
  for (const summary of await page.locator('.monthly-reports .tutor-group > summary').all())
    await summary.click();
  for (const approve of await page.getByRole('button', { name: /Luluskan semua draf/ }).all())
    if (await approve.isEnabled()) await approve.click();
  await page.getByRole('tab', { name: 'Hantar kepada ibu bapa' }).click();
  await expect(page.locator('.stale-banner')).toHaveCount(0);
  // Kelas direkod selepas laporan diluluskan → laporan lapuk.
  await page.goto('/?demo=1#/sessions/session-12');
  await page.getByRole('button', { name: 'Hadir', exact: true }).click();
  await page.getByLabel("Jilid Iqra'").selectOption('2');
  await page.getByLabel('Muka surat').fill('5');
  await page.getByRole('button', { name: /Simpan (kehadiran|perubahan)/ }).click();
  await expect(page.locator('.save-notice')).toContainText('memori tab');
  // Admin nampak amaran di Utama tanpa perlu diberitahu.
  await page.goto('/?demo=1#/dashboard');
  const alert = page.locator('button.attention.stale');
  await expect(alert).toContainText(/\d+ keluarga ada laporan lapuk/);
  await alert.click();
  const banner = page.locator('.stale-banner');
  await expect(banner).toContainText(/\d+ keluarga ada laporan lapuk/);
  await banner.getByRole('button', { name: 'Jana semula semua laporan lapuk' }).click();
  await expect(banner).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('.family-delivery [role=status]')).toContainText('PDF');
  await page.goto('/?demo=1#/dashboard');
  await expect(page.locator('button.attention.stale')).toHaveCount(0);
});
test('tutor dashboard reminds about past schedule slots not yet recorded', async ({ page }) => {
  // Data demo ialah Oktober 2026: tetapkan jam pelayar kepada 20 Okt supaya slot 10 Okt sudah lepas.
  await page.clock.setFixedTime(new Date('2026-10-20T12:00:00+08:00'));
  await page.goto('/?demo=1#/dashboard');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  const reminder = page.locator('button.attention.stale');
  await expect(reminder).toContainText(/\d+ slot jadual lepas belum direkod/);
  await reminder.click();
  await expect(page.getByRole('tab', { name: /Slot belum direkod \(\d+\)/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByText('Slot jadual belum direkod')).toBeVisible();
  await page.getByRole('button', { name: 'Rekod', exact: true }).first().click();
  await expect(page).toHaveURL(/#\/sessions\/session-\d+/);
  await expect(page.getByRole('button', { name: 'Hadir', exact: true })).toBeVisible();
});
test('admin generates a khatam certificate PDF from a picked student', async ({ page }) => {
  await page.goto('/?demo=1#/reports');
  await page.getByRole('tab', { name: 'Sijil khatam' }).click();
  const panel = page.locator('.certificate-panel');
  await panel.getByLabel('Pilih murid (pilihan)').selectOption({ label: 'Murid Contoh 01' });
  await expect(panel.getByLabel('Nama penuh murid *')).toHaveValue('Murid Contoh 01');
  await expect(panel.getByLabel('Guru pembimbing *')).not.toHaveValue('');
  await expect(panel.getByRole('textbox', { name: 'Tarikh Hijrah' })).toHaveValue(/\d+ \S+ \d{4}H/);
  // Iframe PDF jika pelayar ada pemapar PDF; jika tiada (headless/Android), pautan pratonton.
  await expect(
    panel.locator('.certificate-preview iframe, .certificate-preview a[href^="blob:"]'),
  ).toBeVisible();
  // Penandatangan lalai ialah Pengurus AQR; tiada medan tandatangan guru.
  await expect(panel.getByRole('textbox', { name: 'Nama', exact: true })).toHaveValue(/Farhan/);
  await expect(panel.getByText('Tandatangan guru')).toHaveCount(0);
  const wait = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Muat turun PDF' }).click();
  const pdf = await wait;
  expect(pdf.suggestedFilename()).toBe('Sijil-Khatam-Murid-Contoh-01.pdf');
  const bytes = await readFile((await pdf.path())!);
  const doc = await PDFDocument.load(bytes);
  expect(doc.getPageCount()).toBe(1);
  expect(Math.round(doc.getPage(0).getWidth())).toBe(842);
  // Tutor tidak nampak tab sijil.
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  await expect(page.getByRole('tab', { name: 'Sijil khatam' })).toHaveCount(0);
});
test('tutor can register a student in assigned class and retain tap-only assessment', async ({
  page,
}) => {
  await page.goto('/?demo=1#/students');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  // Role switch lands on dashboard; use a hash reload to inspect the existing form as owner first is avoided by navigation.
  if ((page.viewportSize()?.width || 0) > 700)
    await page.getByRole('button', { name: 'Murid', exact: true }).click();
  else {
    await page.getByRole('button', { name: 'Buka menu' }).click();
    await page.getByRole('button', { name: 'Murid', exact: true }).click();
  }
  await enrol(page, 'Murid Ujian Baharu', "Iqra'");
  await expect(page.getByText('Murid Ujian Baharu', { exact: true })).toBeVisible();
  await page.goto('/?demo=1#/sessions/session-6');
  await page.reload();
  await page.getByRole('button', { name: 'Hadir', exact: true }).click();
  await page.getByRole('button', { name: 'bacaan', exact: true }).click();
  await page.getByRole('button', { name: '3 Memuaskan', exact: true }).click();
  await page.getByRole('button', { name: 'aktif', exact: true }).click();
  await page.getByRole('button', { name: 'sebutan yang tepat', exact: true }).click();
  await expect(page.getByRole('button', { name: /Simpan (kehadiran|perubahan)/ })).toBeEnabled();
});
test('individual model: tutor registers by program, adds a program and schedules a session', async ({
  page,
}) => {
  await page.goto('/?demo=1#/students');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Murid', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Kelas' })).toHaveCount(0);
  await enrol(page, 'Murid Individu', "Iqra'");
  const row = page.getByRole('row').filter({ hasText: 'Murid Individu' });
  await expect(row).toContainText("Iqra'");
  await row.getByRole('button', { name: /Lihat profil/ }).click();
  await page.getByRole('button', { name: 'Tambah program' }).click();
  await page.getByRole('combobox', { name: 'Program' }).selectOption({ label: 'Bahasa Arab' });
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(page.getByText('Bahasa Arab', { exact: true })).toBeVisible();
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Sesi & kehadiran', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Rekod kehadiran' })).toBeVisible();
  await newClassRecord(
    page,
    page.locator('.student-picker button').filter({ hasText: 'Murid Individu' }).first(),
  );
  await expect(page.getByLabel('Tarikh kelas')).not.toHaveValue('');
  await page.getByLabel('Jam', { exact: true }).fill('21:30');
  await page.getByRole('button', { name: 'Simpan tarikh & jam' }).click();
  await expect(page.getByLabel('Jam', { exact: true })).toHaveValue('21:30');
  await expect(page.getByText('Pencapaian unit kurikulum')).toHaveCount(0);
});
test('admin starts from tutors: list, then tutor profile with students and sessions', async ({
  page,
}) => {
  await page.goto('/?demo=1#/tutors');
  await expect(page.getByRole('tab', { name: 'Tutor', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  const row = page.getByRole('row').filter({ hasText: 'Tutor Contoh 1' });
  await row.getByRole('button', { name: /Lihat/ }).click();
  await expect(page.getByRole('heading', { name: 'Tutor Contoh 1', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sesi bulan ini' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Lihat murid/ }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Semua tutor' }).click();
  await expect(page.getByRole('heading', { name: 'Senarai tutor' })).toBeVisible();
});
test('tutor registers a student with a weekly schedule, sees sessions, then removes the student', async ({
  page,
}) => {
  await page.goto('/?demo=1#/students');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Murid', exact: true }).click();
  await page.getByRole('button', { name: 'Daftar murid', exact: true }).click();
  await page.getByLabel('Nama penuh', { exact: true }).fill('Murid Jadual');
  await page.getByLabel('No. WhatsApp penjaga').fill('019-888 7777');
  await page.getByRole('combobox', { name: 'Program' }).selectOption({ label: "Iqra'" });
  await page.getByRole('combobox', { name: 'Minit setiap sesi' }).selectOption('30');
  // Tiada medan tarikh semasa daftar (tarikh lalai digunakan).
  await expect(page.getByLabel('Sehingga tarikh')).toHaveCount(0);
  await expect(page.getByLabel('Mula tarikh')).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Hari kelas seminggu' }).selectOption('2');
  await page.getByRole('combobox', { name: 'Kelas 1: hari' }).selectOption({ label: 'Isnin' });
  await page.getByLabel('Jam').nth(0).fill('20:00');
  await page.getByRole('combobox', { name: 'Kelas 2: hari' }).selectOption({ label: 'Khamis' });
  await page.getByLabel('Jam').nth(1).fill('21:00');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  const row = page.getByRole('row').filter({ hasText: 'Murid Jadual' });
  await expect(row).toContainText("Iqra'");
  await row.getByRole('button', { name: /Lihat profil/ }).click();
  const detail = page.locator('.program-detail').first();
  await expect(detail).toContainText('30 minit');
  await expect(detail).toContainText('8 sesi');
  await expect(detail.locator('.slot-chip')).toHaveText(['Isnin 20:00', 'Khamis 21:00']);
  await expect(detail).toContainText('31/12/2027');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Murid', exact: true }).first().click();
  await row.getByRole('button', { name: 'Padam' }).click();
  await expect(page.getByText(/sesi akan datang dibatalkan/)).toBeVisible();
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Murid Jadual' })).toHaveCount(0);
});
test('admin has no Sesi & kehadiran menu; allowance per tutor stays', async ({ page }) => {
  await page.goto('/?demo=1#/dashboard');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await expect(page.getByRole('button', { name: 'Sesi & kehadiran', exact: true })).toHaveCount(0);
  // Tutor masih mempunyai menu itu.
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await expect(page.getByRole('button', { name: 'Sesi & kehadiran', exact: true })).toBeVisible();
  await page.goto('/?demo=1#/allowance');
  await page.reload();
  await expect(page.getByText('Jumlah perlu dibayar').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Semakan sesi' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Tutor Contoh 2' }).click();
  await expect(page.locator('.tab-total')).toContainText('RM');
  await expect(page.locator('td[data-label="Kehadiran"]').first()).toBeVisible();
});
test('admin and tutor dashboards hide the learning sessions list', async ({ page }) => {
  await page.goto('/?demo=1#/dashboard');
  await expect(page.getByRole('heading', { name: 'Perlu tindakan' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sesi pembelajaran' })).toHaveCount(0);
  const tile = page.locator('.metric').filter({ hasText: 'Tutor aktif' });
  await expect(tile).toContainText('3');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  await expect(page.getByRole('heading', { name: 'Perlu tindakan' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sesi pembelajaran' })).toHaveCount(0);
  await expect(page.getByText('Jadual dan tindakan tutor')).toHaveCount(0);
  await expect(page.locator('.metric').filter({ hasText: 'Tutor aktif' })).toHaveCount(0);
});
test('tutor edits a recorded attendance, sees remaining sessions and voids a class', async ({
  page,
}) => {
  await page.goto('/?demo=1#/dashboard');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Sesi & kehadiran', exact: true }).click();
  await expect(page.locator('.student-picker button').first()).toContainText(/\d+\/\d+ sesi/);
  await openRecorded(page, page.locator('.student-picker button').first(), '2026-10-09');
  await expect(page.locator('.editing-banner')).toContainText('Anda sedang mengubah rekod kelas');
  const history = page.locator('.card').filter({
    has: page.getByRole('heading', { name: 'Kelas telah dilaksanakan' }),
  });
  await expect(history).toContainText('sesi sebulan');
  await expect(history.getByRole('progressbar')).toBeVisible();
  await expect(history.getByText('Sedang dibuka di atas')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Simpan perubahan' })).toBeVisible();
  // Slot lepas yang tidak direkod tidak dipaparkan lagi.
  await expect(page.getByRole('heading', { name: 'Belum direkod' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Tidak hadir', exact: true }).click();
  await page.getByRole('button', { name: 'Tidak hadir', exact: true }).click();
  await page.getByRole('button', { name: 'Simpan perubahan' }).click();
  await expect(page.getByRole('status')).toContainText('memori tab');
  // Kelas berkumpulan: editor beralih ke murid seterusnya (rekod ditutup selepas murid terakhir).
  const rows = await history.getByRole('button', { name: 'Padam' }).count();
  await history.getByRole('button', { name: 'Padam' }).first().click();
  await expect(page.getByText(/tidak dikira elaun/)).toBeVisible();
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(history.getByRole('button', { name: 'Padam' })).toHaveCount(rows - 1);
});
test('tutor backdates a recorded class and saves attendance without assessment taps', async ({
  page,
}) => {
  await page.goto('/?demo=1#/dashboard');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Sesi & kehadiran', exact: true }).click();
  await openRecorded(page, page.locator('.student-picker button').first(), '2026-10-09');
  const history = page.locator('.card').filter({
    has: page.getByRole('heading', { name: 'Kelas telah dilaksanakan' }),
  });
  await expect(history.getByText('Sedang dibuka di atas')).toBeVisible();
  const date = page.getByLabel('Tarikh kelas');
  await expect(date).toBeEnabled();
  await date.fill('2026-09-15');
  await page.getByRole('button', { name: 'Simpan tarikh & jam' }).click();
  await expect(date).toHaveValue('2026-09-15');
  await expect(page.getByRole('button', { name: 'Simpan tarikh & jam' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Hadir', exact: true }).click();
  for (const label of ['bacaan', 'aktif', 'sebutan yang tepat']) {
    const chip = page.getByRole('button', { name: label, exact: true });
    if ((await chip.getAttribute('aria-pressed')) === 'true') await chip.click();
  }
  const save = page.getByRole('button', { name: /Simpan (kehadiran|perubahan)/ });
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByRole('status')).toContainText('memori tab');
  // Kelas baharu: hanya kehadiran, tiada tap penilaian.
  await page.getByRole('button', { name: 'Rekod kelas baharu' }).first().click();
  await expect(page.getByLabel('Tarikh kelas').last()).not.toHaveValue('');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Simpan kehadiran' })).toBeDisabled();
  await expect(page.getByText('Pilih kehadiran dahulu.')).toBeVisible();
  await page.getByRole('button', { name: 'Hadir', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Simpan kehadiran' })).toBeEnabled();
  await page.getByRole('button', { name: 'Simpan kehadiran' }).click();
  await expect(page.getByRole('status')).toContainText('memori tab');
});
test('voiding the open class returns to the list; a voided class is locked', async ({ page }) => {
  await page.goto('/?demo=1#/dashboard');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Sesi & kehadiran', exact: true }).click();
  await page.locator('.student-picker button').first().click();
  await expect(page.getByLabel('Tarikh kelas').last()).not.toHaveValue('');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await page.getByRole('button', { name: 'Hadir', exact: true }).click();
  await page.getByRole('button', { name: 'Simpan kehadiran' }).click();
  // Senarai hanya bulan dipilih; kelas baharu bertarikh hari ini (demo lalai Oktober 2026).
  await page
    .getByLabel('Bulan laporan')
    .fill(new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 7));
  const history = page.locator('.card').filter({
    has: page.getByRole('heading', { name: 'Kelas telah dilaksanakan' }),
  });
  await history.getByRole('button', { name: 'Padam' }).first().click();
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Rekod kehadiran' })).toBeVisible();
});
test('pressing a student always starts a NEW class record on the real date; a date with a record warns', async ({
  page,
}) => {
  await page.goto('/?demo=1#/dashboard');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Sesi & kehadiran', exact: true }).click();
  const pick = page.locator('.student-picker button').first();
  // Tarikh yang sudah ada rekod: amaran, rekod lama tidak ditimpa; Tukar tarikh menutup amaran.
  await pick.click();
  let dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Tarikh kelas')).toHaveValue(
    new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10),
  );
  await dialog.getByLabel('Tarikh kelas').fill('2026-10-08');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(dialog.getByText(/Sudah ada rekod kelas pada 08\/10\/2026/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Simpan dalam demo', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Tukar tarikh' }).click();
  await expect(dialog.getByText(/Sudah ada rekod kelas/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Tutup borang' }).click();
  // Tarikh lain (kelas dibuat awal): rekod baharu pada tarikh itu.
  await pick.click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tarikh kelas').fill('2026-10-02');
  await dialog.getByLabel('Jam').fill('20:00');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(page.getByLabel('Tarikh kelas')).toHaveValue('2026-10-02');
  await page.getByRole('button', { name: 'Hadir', exact: true }).click();
  await page.getByRole('button', { name: 'Simpan kehadiran' }).click();
  await expect(page.getByRole('status')).toContainText('memori tab');
});
test('admin removes a tutor only after typing the exact name in the confirmation', async ({
  page,
}) => {
  await page.goto('/?demo=1#/tutors');
  const row = page.getByRole('row').filter({ hasText: 'Tutor Contoh 3' });
  await row.getByRole('button', { name: /Lihat/ }).click();
  await page.getByRole('button', { name: 'Padam tutor' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Akses tutor ke portal ditarik serta-merta.')).toBeVisible();
  const input = dialog.getByLabel(/Taip nama tutor/);
  await input.fill('Tutor Contoh');
  await dialog.getByRole('button', { name: 'Simpan dalam demo' }).click();
  await expect(dialog).toBeVisible();
  await input.fill('Tutor Contoh 3');
  await dialog.getByRole('button', { name: 'Simpan dalam demo' }).click();
  await expect(page.getByRole('heading', { name: 'Senarai tutor' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Tutor Contoh 3' })).toHaveCount(0);
});
test('admin approves all drafts of one tutor at once from the tutor group', async ({ page }) => {
  await page.goto('/?demo=1#/reports');
  await page.getByRole('tab', { name: 'Semak & lulus laporan' }).click();
  await page.getByRole('button', { name: 'Sediakan draf bulanan' }).click();
  const group = page.locator('.tutor-group').first();
  await expect(group.locator('summary')).toContainText('draf');
  await group.locator('summary').click();
  const approveAll = group.getByRole('button', { name: /Luluskan semua draf/ });
  await approveAll.click();
  await expect(group.locator('summary')).not.toContainText('draf');
  await expect(approveAll).toBeDisabled();
  await expect(group.getByText('DILULUSKAN', { exact: true }).first()).toBeVisible();
});
test('admin saves bank details and downloads tutor payslips; tutor sees own payslip', async ({
  page,
}) => {
  await page.goto('/?demo=1#/allowance');
  await page.getByRole('tab', { name: 'Tutor Contoh 2' }).click();
  await page.getByRole('button', { name: 'Maklumat bank tutor' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nama bank').fill('Bank Contoh');
  await dialog.getByLabel('Nama pemegang akaun').fill('Tutor Contoh 2');
  await dialog.getByLabel('No. akaun').fill('0000 1111 2222');
  await dialog.getByRole('button', { name: 'Simpan dalam demo' }).click();
  const [pdf] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Muat turun payslip' }).click(),
  ]);
  expect(pdf.suggestedFilename()).toBe('Payslip - Tutor Contoh 2 - Oktober 2026.pdf');
  await page.getByRole('tab', { name: 'Semua tutor' }).click();
  const [zip] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Payslip semua tutor (ZIP)' }).click(),
  ]);
  expect(zip.suggestedFilename()).toBe('Payslip Semua Tutor - Oktober 2026.zip');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  await page.goto('/?demo=1#/allowance');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Elaun tutor', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Muat turun payslip saya' })).toBeVisible();
});
test('login uses password and Akaun baharu uses OTP without extra footnote', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Selamat kembali ke AQR' })).toBeVisible();
  await expect(page.getByText('Hanya akaun berizin boleh melihat data.')).toHaveCount(0);
  // CI membina tanpa sambungan Supabase; borang log masuk hanya wujud apabila dikonfigurasi.
  test.skip(
    (await page.getByText('Portal belum dikonfigurasi').count()) > 0,
    'Supabase tidak dikonfigurasi dalam binaan ini',
  );
  await expect(page.getByRole('tab', { name: 'Log masuk' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByRole('tab', { name: 'Kod OTP' })).toHaveCount(0);
  await expect(page.getByLabel('Kata laluan', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Akaun baharu' }).click();
  await expect(page.getByRole('heading', { name: 'Daftar akaun baharu' })).toBeVisible();
  await expect(page.getByLabel('Kata laluan', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Hantar kod OTP' })).toBeVisible();
});
test('tutor is reminded to set a password and can change it in Settings', async ({ page }) => {
  await page.goto('/?demo=1#/dashboard');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  await expect(page.getByRole('heading', { name: 'Tetapkan kata laluan anda' })).toBeVisible();
  await page.getByLabel('Kata laluan baharu').fill('pendek');
  await page.getByLabel('Ulang kata laluan').fill('pendek');
  await page.getByRole('button', { name: 'Simpan kata laluan' }).click();
  await expect(page.getByText('sekurang-kurangnya 10 aksara').first()).toBeVisible();
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Tetapan', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Kata laluan log masuk' })).toBeVisible();
});
test('tutor enters the guardian while enrolling; blank name defaults to Ibu/Bapa (student)', async ({
  page,
}) => {
  await page.goto('/?demo=1#/students');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Murid', exact: true }).click();
  await enrol(page, 'Murid Waris Ujian', "Iqra'");
  await expect(page.getByText('Ibu/Bapa Murid Waris Ujian')).toBeVisible();
  await expect(page.getByText('+60123456789').first()).toBeVisible();
  // Kemaskini nama sebenar dari profil murid.
  await page
    .getByRole('row', { name: /Murid Waris Ujian/ })
    .getByRole('button', { name: /Lihat profil/ })
    .click();
  await page.getByRole('button', { name: 'Kemaskini penjaga' }).click();
  await page.getByLabel('Nama penjaga').fill('Puan Aminah');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(page.locator('.guardian-line')).toContainText('Puan Aminah');
  await expect(page.locator('.guardian-line a')).toHaveAttribute(
    'href',
    'https://wa.me/60123456789',
  );
  // Penjaga di luar negara: pilih kod negara; nombor tidak sah dipaparkan dalam borang.
  await page.getByRole('button', { name: 'Kemaskini penjaga' }).click();
  await expect(page.getByRole('combobox', { name: 'Kod negara' })).toHaveValue('+60');
  await expect(page.getByLabel('No. WhatsApp penjaga')).toHaveValue('123456789');
  await page.getByRole('combobox', { name: 'Kod negara' }).selectOption('+65');
  await page.getByLabel('No. WhatsApp penjaga').fill('12');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('No. WhatsApp tidak sah');
  await page.getByLabel('No. WhatsApp penjaga').fill('9123 4567');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(page.locator('.guardian-line')).toContainText('+6591234567');
});
test('admin sends one WhatsApp package per family: all siblings reports + invoice together', async ({
  page,
  context,
}) => {
  // Jangan hubungi WhatsApp sebenar semasa ujian.
  await context.route('https://wa.me/**', (r) => r.fulfill({ body: 'WhatsApp' }));
  await page.goto('/?demo=1#/reports');
  await page.getByLabel('Bulan laporan').fill('2026-10');
  await page.getByRole('tab', { name: 'Semak & lulus laporan' }).click();
  await page.getByRole('button', { name: 'Sediakan draf bulanan' }).click();
  for (const summary of await page.locator('.monthly-reports .tutor-group > summary').all())
    await summary.click();
  for (const approve of await page.getByRole('button', { name: /Luluskan semua draf/ }).all())
    if (await approve.isEnabled()) await approve.click();
  // Kembali ke tab Hantar kepada ibu bapa; kumpulan penghantaran tertutup sehingga dicari.
  await page.getByRole('tab', { name: 'Hantar kepada ibu bapa' }).click();
  const delivery = page.locator('.family-delivery');
  await expect(delivery.locator('.family-row').first()).toBeHidden();
  // Tag penapis menunjukkan bilangan; carian membuka kumpulan tutor yang sepadan.
  await expect(delivery.getByRole('tab', { name: /Sedia dihantar/ })).toContainText(/\d/);
  await delivery.getByLabel('Cari murid, ibu bapa atau no. telefon').fill('Murid Contoh 06');
  const family = delivery.locator('.family-row').filter({ hasText: 'Penjaga Contoh 1' }).first();
  await expect(family).toBeVisible();
  await expect(delivery.locator('.family-row').filter({ hasText: 'Penjaga Contoh 2' })).toHaveCount(
    0,
  );
  await expect(family).toContainText('Sedia dihantar');
  // Adik-beradik: tiga tag laporan + satu tag invois dalam baris yang sama.
  await expect(family.locator('.family-tags .tag')).toHaveCount(4);
  // Carian no. telefon juga berfungsi.
  await delivery.getByLabel('Cari murid, ibu bapa atau no. telefon').fill('0001');
  await expect(family).toBeVisible();
  const link = family.locator('a.wa-link');
  await expect(link).toHaveAttribute('href', /^https:\/\/wa\.me\/60110000001\?text=.*DEMO-001/);
  await family.getByRole('button', { name: 'Sediakan PDF' }).click();
  // Satu PDF gabungan: laporan semua anak + invois.
  const dl = page.waitForEvent('download');
  await family.getByRole('button', { name: 'Muat turun PDF' }).click();
  const file = await dl;
  expect(file.suggestedFilename()).toMatch(/^Laporan & Invois - Penjaga Contoh 1 - .*\.pdf$/);
  const merged = await PDFDocument.load(await readFile((await file.path())!));
  expect(merged.getPageCount()).toBeGreaterThanOrEqual(4);
  // Komputer: Buka WhatsApp dengan mesej siap ditulis.
  const popup = context.waitForEvent('page');
  await family.getByRole('button', { name: 'Buka WhatsApp' }).click();
  expect((await popup).url()).toContain('wa.me/60110000001');
  await family.getByRole('button', { name: 'Tandakan dihantar' }).click();
  await expect(family).toContainText('Dihantar');
});
test('session reading: Iqra jilid/page and Quran surah/ayah appear in the parent comment; other programs have none', async ({
  page,
}) => {
  await page.goto('/?demo=1#/sessions/session-12');
  await page.reload();
  await page.getByRole('button', { name: 'Hadir', exact: true }).click();
  await page.getByLabel("Jilid Iqra'").selectOption('2');
  await page.getByLabel('Muka surat').fill('5');
  await expect(page.locator('.preview-comment')).toContainText("Bacaan: Iqra' 2, muka surat 5.");
  await page.getByRole('button', { name: /Simpan (kehadiran|perubahan)/ }).click();
  // Kelancaran/Tahsin (bacaan): hanya muka surat; surah dan juzuk automatik.
  await page.goto('/?demo=1#/sessions/session-13');
  await page.reload();
  await page.getByRole('button', { name: 'Hadir', exact: true }).click();
  await expect(page.getByLabel('Surah')).toHaveCount(0);
  await expect(page.getByLabel('Ayat dari')).toHaveCount(0);
  await expect(page.locator('.reading-issue')).toContainText('Isi muka surat dahulu');
  await page.getByLabel('Muka surat').fill('105-107');
  await expect(page.locator('.reading-auto')).toContainText(
    "Surah An-Nisa' – Al-Ma'idah · Juzuk 6",
  );
  await expect(page.locator('.preview-comment')).toContainText(
    "Bacaan: Surah An-Nisa' – Al-Ma'idah, juzuk 6, muka surat 105–107.",
  );
  await page.getByLabel('Muka surat').fill('100-102');
  await expect(page.locator('.reading-auto')).toContainText("Surah An-Nisa' · Juzuk 5–6");
  // Ayat terakhir dibaca (pilihan) apabila berhenti di tengah muka surat.
  await page.getByLabel('Ayat terakhir dibaca').fill('999');
  await expect(page.locator('.reading-issue')).toContainText("An-Nisa' hanya 176 ayat");
  await page.getByLabel('Ayat terakhir dibaca').fill('45');
  await expect(page.locator('.preview-comment')).toContainText(
    'muka surat 100–102, berhenti di ayat 45.',
  );
  await expect(page.getByRole('button', { name: /Simpan (kehadiran|perubahan)/ })).toBeEnabled();
  // Pra Tahfiz: surah dipilih sendiri (wajib); muka surat mencadangkan surah jika kosong.
  await page.goto('/?demo=1#/sessions/session-14');
  await page.reload();
  await page.getByRole('button', { name: 'Hadir', exact: true }).click();
  await page.getByLabel('Muka surat').fill('582');
  await expect(page.getByRole('combobox', { name: 'Surah' })).toHaveValue("78. An-Naba'");
  await page.getByLabel('Muka surat').fill('');
  // Carian surah: taip sebahagian nama, pilih daripada cadangan.
  const surah = page.getByRole('combobox', { name: 'Surah' });
  await surah.fill('mulk');
  await expect(
    page.getByRole('listbox', { name: 'Cadangan surah' }).getByRole('option').first(),
  ).toContainText('67. Al-Mulk');
  await surah.fill('36');
  await expect(
    page.getByRole('listbox', { name: 'Cadangan surah' }).getByRole('option').first(),
  ).toContainText('Yasin');
  await surah.fill('ikhl');
  await page
    .getByRole('listbox', { name: 'Cadangan surah' })
    .getByRole('option', { name: /112\. Al-Ikhlas/ })
    .click();
  await expect(surah).toHaveValue('112. Al-Ikhlas');
  // Fokus semula dan tekan Enter tanpa menaip: surah tidak bertukar kepada Al-Fatihah.
  await surah.focus();
  await surah.press('Enter');
  await surah.blur();
  await expect(surah).toHaveValue('112. Al-Ikhlas');
  await page.getByLabel('Ayat hingga').fill('9');
  await expect(page.locator('.reading-issue')).toContainText('hanya 4 ayat');
  await expect(page.getByRole('button', { name: /Simpan (kehadiran|perubahan)/ })).toBeDisabled();
  await page.getByLabel('Ayat dari').fill('1');
  await page.getByLabel('Ayat hingga').fill('4');
  // Surah dan muka surat wajib; ayat dan juzuk pilihan.
  await expect(page.locator('.reading-issue')).toContainText('Isi surah dan muka surat dahulu');
  await expect(page.getByRole('button', { name: /Simpan (kehadiran|perubahan)/ })).toBeDisabled();
  await page.getByLabel('Muka surat').fill('604-602');
  await expect(page.locator('.reading-issue')).toContainText('akhir mesti selepas');
  await page.getByLabel('Muka surat').fill('600-604');
  await expect(page.locator('.preview-comment')).toContainText('muka surat 600–604');
  await page.getByLabel('Muka surat').fill('604');
  await expect(page.getByLabel('Juzuk')).toHaveAttribute('placeholder', '30 (auto)');
  await expect(page.locator('.preview-comment')).toContainText(
    'Bacaan: Surah Al-Ikhlas ayat 1–4, juzuk 30, muka surat 604.',
  );
  await expect(page.getByRole('button', { name: /Simpan (kehadiran|perubahan)/ })).toBeEnabled();
  await page.getByLabel('Ayat dari').fill('');
  await page.getByLabel('Ayat hingga').fill('');
  await expect(page.getByRole('button', { name: /Simpan (kehadiran|perubahan)/ })).toBeEnabled();
  // Cuti bermaklum: tiada bacaan.
  await page.getByRole('button', { name: 'Cuti bermaklum', exact: true }).click();
  await expect(page.locator('.reading-fields')).toHaveCount(0);
  await page.goto('/?demo=1#/sessions/session-15');
  await page.reload();
  await page.getByRole('button', { name: 'Hadir', exact: true }).click();
  await expect(page.locator('.reading-fields')).toHaveCount(0);
});
test('tutor downloads class reports without invoices; admin generates reports + invoices in one click', async ({
  page,
}) => {
  await page.goto('/?demo=1#/reports');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Laporan', exact: true }).click();
  const card = page.locator('.tutor-class-reports');
  await expect(card).toContainText('Laporan kelas murid saya');
  await expect(card).toContainText('Untuk jumlah yuran, ibu bapa boleh rujuk admin AQR.');
  await expect(page.locator('.family-delivery')).toHaveCount(0);
  const pdfWait = page.waitForEvent('download');
  await card.getByRole('button', { name: 'PDF', exact: true }).first().click();
  expect((await pdfWait).suggestedFilename()).toMatch(/^Laporan Kelas .*\.pdf$/);
  const zipWait = page.waitForEvent('download');
  await card.getByRole('button', { name: /Muat turun semua/ }).click();
  expect((await zipWait).suggestedFilename()).toMatch(/^Laporan Kelas .*\.zip$/);
  // Admin
  await page.goto('/?demo=1#/reports');
  await page.reload();
  await page.getByLabel('Bulan laporan').fill('2026-10');
  await page.getByRole('button', { name: 'Jana laporan + invois' }).click();
  await page.getByRole('tab', { name: 'Semak & lulus laporan' }).click();
  await expect(page.locator('.tutor-group-meta').first()).toContainText('draf');
});
// Tutor Contoh 1 (pratonton tutor) menekan Selesai Oktober 2026, kemudian kembali sebagai admin ke Elaun.
async function tutorClosesMonth(page: Page) {
  await page.goto('/?demo=1#/dashboard');
  await page.reload();
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Sesi & kehadiran', exact: true }).click();
  await page.getByRole('button', { name: 'Selesai Oktober 2026' }).click();
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(page.locator('.month-close')).toContainText('Dikunci');
  await page.getByLabel('Pratonton peranan demo').selectOption('admin');
  await page.goto('/?demo=1#/allowance');
}
test('one-tap payments: tutor allowance paid (with void kept as history) and invoice fee paid without reference', async ({
  page,
}) => {
  await tutorClosesMonth(page);
  const firstRow = page.getByRole('row').filter({ hasText: 'Tutor Contoh 1' });
  await firstRow.getByRole('button', { name: 'Elaun telah dibayar' }).click();
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(firstRow).toContainText('Dibayar ·');
  // Butiran tutor: sejarah bayaran, batal kekal sebagai rekod.
  await firstRow.getByRole('button', { name: /Butiran/ }).click();
  const history = page.locator('.pay-history');
  await expect(history).toContainText('Tiada rujukan');
  await history.getByRole('button', { name: 'Batal' }).click();
  await page.getByLabel('Sebab (cth. tersilap tekan)').fill('Tersilap tekan');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(history).toContainText('Dibatalkan');
  await expect(page.getByRole('button', { name: 'Elaun telah dibayar' })).toBeVisible();
  // Yuran (invois manual dalam Lagi pilihan): satu langkah, tanpa rujukan.
  await page.goto('/?demo=1#/finance');
  await page.reload();
  await page.locator('details.finance-more > summary').click();
  const inv = page.getByRole('row').filter({ hasText: 'DEMO-001' });
  await inv.getByRole('button', { name: 'Yuran telah dibayar' }).click();
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(inv.getByRole('button', { name: 'Yuran telah dibayar' })).toHaveCount(0);
  await expect(inv).toContainText('RM 0.00');
});
test('money edits: tutor allowance payment and allowance rate can be corrected', async ({
  page,
}) => {
  await tutorClosesMonth(page);
  const save = page.getByRole('button', { name: 'Simpan dalam demo', exact: true });
  const firstRow = page.getByRole('row').filter({ hasText: 'Tutor Contoh 1' });
  await firstRow.getByRole('button', { name: 'Elaun telah dibayar' }).click();
  await save.click();
  await expect(firstRow).toContainText('Dibayar ·');
  await firstRow.getByRole('button', { name: /Butiran/ }).click();
  const history = page.locator('.pay-history');
  await history.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Amaun sebenar dibayar (RM)').fill('12.34');
  await page.getByLabel(/No. rujukan bank/).fill('BANK-BETUL');
  await save.click();
  await expect(history).toContainText('Dibatalkan');
  await expect(history).toContainText('12.34');
  await expect(history).toContainText('BANK-BETUL');
  // Kadar elaun yang tersalah masukkan.
  await page.locator('summary', { hasText: 'Kadar elaun mengikut program' }).click();
  const rateRow = page.getByRole('row').filter({ hasText: 'minit' }).first();
  await rateRow.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Kadar elaun betul (RM)').fill('99.50');
  await save.click();
  await expect(rateRow).toContainText('99.50');
});
test('month lock keeps the chosen month after reopening the portal', async ({ page }) => {
  await page.goto('/?demo=1#/dashboard');
  const month = page.getByLabel('Bulan laporan');
  await expect(month).toHaveValue('2026-10');
  await month.fill('2026-09');
  await page.getByRole('button', { name: 'Kunci bulan ini' }).click();
  await expect(page.getByRole('button', { name: 'Buka kunci bulan' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.reload();
  await expect(month).toHaveValue('2026-09');
  // Tukar bulan semasa dikunci → bulan baharu dikunci.
  await month.fill('2026-08');
  await page.reload();
  await expect(month).toHaveValue('2026-08');
  await page.getByRole('button', { name: 'Buka kunci bulan' }).click();
  await page.reload();
  await expect(month).toHaveValue('2026-10');
});
test('siblings: pick existing guardian or type the same number; "Daftar adik-beradik" prefills the guardian', async ({
  page,
}) => {
  await page.goto('/?demo=1#/students');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Murid', exact: true }).click();
  // Kakak: penjaga baharu.
  await page.getByRole('button', { name: 'Daftar murid', exact: true }).click();
  await page.getByLabel('Nama penuh', { exact: true }).fill('Kakak Ujian');
  await page.getByLabel('Nama penjaga').fill('Puan Rahmah');
  await page.getByLabel('No. WhatsApp penjaga').fill('019-777 8888');
  await page.getByRole('combobox', { name: 'Program' }).selectOption({ label: "Iqra'" });
  await page.getByRole('combobox', { name: 'Minit setiap sesi' }).selectOption('30');
  await page.getByRole('combobox', { name: 'Kelas 1: hari' }).selectOption({ label: 'Isnin' });
  await page.getByLabel('Jam').first().fill('20:00');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  // Taip no. yang sama → amaran adik-beradik terus dipaparkan.
  await page.getByRole('button', { name: 'Daftar murid', exact: true }).click();
  await page.getByLabel('No. WhatsApp penjaga').fill('0197778888');
  await expect(page.locator('.sibling-note')).toContainText('Kakak Ujian');
  await page.getByRole('button', { name: 'Tutup borang' }).click();
  // Dari profil kakak: Daftar adik-beradik dengan penjaga sudah dipilih.
  await page
    .getByRole('row', { name: /Kakak Ujian/ })
    .getByRole('button', { name: /Lihat profil/ })
    .click();
  await page.getByRole('button', { name: 'Daftar adik-beradik' }).click();
  await expect(page.getByRole('heading', { name: 'Daftar adik-beradik' })).toBeVisible();
  await expect(page.getByLabel('Nama penjaga')).toHaveValue('Puan Rahmah');
  await expect(page.getByLabel('No. WhatsApp penjaga')).toHaveValue('197778888');
  await expect(page.locator('.sibling-note')).toContainText('Kakak Ujian');
  await page.getByLabel('Nama penuh', { exact: true }).fill('Adik Ujian');
  await page.getByRole('combobox', { name: 'Program' }).selectOption({ label: "Iqra'" });
  await page.getByRole('combobox', { name: 'Minit setiap sesi' }).selectOption('30');
  await page.getByRole('combobox', { name: 'Kelas 1: hari' }).selectOption({ label: 'Selasa' });
  await page.getByLabel('Jam').first().fill('20:00');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Murid', exact: true }).first().click();
  for (const name of ['Kakak Ujian', 'Adik Ujian'])
    await expect(page.getByRole('row', { name: new RegExp(name) })).toContainText('+60197778888');
});
test('student profile: rename student and change weekly schedule (prefilled), sessions follow the new days', async ({
  page,
}) => {
  await page.goto('/?demo=1#/students');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Murid', exact: true }).click();
  await enrol(page, 'Murid Ubah Jadual', "Iqra'");
  await page
    .getByRole('row', { name: /Murid Ubah Jadual/ })
    .getByRole('button', { name: /Lihat profil/ })
    .click();
  // Ubah jadual: nilai semasa diisi.
  await page.getByRole('button', { name: 'Ubah jadual' }).click();
  await expect(page.getByRole('combobox', { name: 'Kelas 1: hari' })).toHaveValue('1');
  await expect(page.getByLabel('Jam').first()).toHaveValue('20:00');
  await page.getByRole('combobox', { name: 'Hari kelas seminggu' }).selectOption('2');
  await page.getByRole('combobox', { name: 'Kelas 1: hari' }).selectOption({ label: 'Rabu' });
  await page.getByRole('combobox', { name: 'Kelas 2: hari' }).selectOption({ label: 'Jumaat' });
  await page.getByLabel('Jam').nth(1).fill('17:30');
  await page.getByRole('combobox', { name: 'Minit setiap sesi' }).selectOption('20');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  const detail = page.locator('.program-detail').first();
  await expect(detail.locator('.slot-chip')).toHaveText(['Rabu 20:00', 'Jumaat 17:30']);
  await expect(detail).toContainText('20 minit');
  await expect(detail).toContainText('8 sesi');
  // Kemaskini nama murid.
  await page.getByRole('button', { name: 'Kemaskini murid' }).click();
  await page.getByLabel('Nama penuh murid').fill('Murid Nama Baharu');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Murid Nama Baharu', level: 1 })).toBeVisible();
});
test('tutor writes own summary (rumusan) for a student; admin sees it in the monthly report preview', async ({
  page,
}) => {
  await page.goto('/?demo=1#/reports');
  await page.getByLabel('Bulan laporan').fill('2026-10');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Laporan', exact: true }).click();
  const row = page.locator('.class-report-list li').filter({ hasText: 'Murid Contoh 01' });
  await row.getByRole('button', { name: 'Tulis rumusan' }).click();
  await page
    .getByLabel('Rumusan untuk laporan bulanan (ayat sendiri)')
    .fill('Alhamdulillah, bacaan semakin lancar. Fokus bulan depan ialah mad asli.');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(row).toContainText('Ada rumusan');
  await expect(row.getByRole('button', { name: 'Ubah rumusan' })).toBeVisible();
  // Admin: draf laporan membawa rumusan tutor.
  await page.getByLabel('Pratonton peranan demo').selectOption('owner');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Laporan', exact: true }).click();
  await page.getByLabel('Bulan laporan').fill('2026-10');
  await page.getByRole('tab', { name: 'Semak & lulus laporan' }).click();
  await page.getByRole('button', { name: 'Sediakan draf bulanan' }).click();
  for (const summary of await page.locator('.monthly-reports .tutor-group > summary').all())
    await summary.click();
  const card = page
    .locator('.report-item')
    .filter({ has: page.getByRole('heading', { name: 'Murid Contoh 01', exact: true }) });
  await expect(card).toContainText('rumusan tutor ✓');
  await card.getByRole('button', { name: 'Lihat laporan' }).click();
  await expect(page.locator('.remark-quote')).toContainText('Fokus bulan depan ialah mad asli.');
});
test('finance invoices: search by parent, student, tutor or number in two paid/unpaid columns', async ({
  page,
}) => {
  await page.goto('/?demo=1#/finance');
  await page.locator('details.finance-more > summary').click();
  const due = page.getByRole('region', { name: 'Belum bayar' });
  const done = page.getByRole('region', { name: 'Sudah bayar' });
  await expect(due).toContainText('DEMO-001');
  await expect(due).toContainText('DEMO-003');
  // Draf kekal dalam Belum bayar dengan lencana Draf.
  await expect(due.getByRole('row').filter({ hasText: 'DEMO-004' })).toContainText('Draf');
  await expect(done).toContainText('DEMO-002');
  await expect(done).not.toContainText('DEMO-001');
  await expect(due).toContainText('3 invois');
  await expect(done).toContainText('1 invois');
  // Tindakan per invois dikekalkan.
  await expect(
    due.getByRole('row').filter({ hasText: 'DEMO-003' }).getByRole('button', {
      name: 'Yuran telah dibayar',
    }),
  ).toBeVisible();
  await expect(done.getByRole('link', { name: 'Cetak / PDF' })).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Cari invois' });
  await search.fill('Murid Contoh 03');
  await expect(due).toContainText('DEMO-003');
  await expect(due).not.toContainText('DEMO-001');
  await expect(done).toContainText('Tiada padanan.');
  await search.fill('penjaga contoh 2');
  await expect(done).toContainText('DEMO-002');
  await expect(due).not.toContainText('DEMO-');
  await search.fill('Tutor Contoh 3');
  await expect(due).toContainText('DEMO-003');
  await expect(due).not.toContainText('DEMO-001');
  await search.fill('demo-004');
  await expect(due).toContainText('DEMO-004');
  await expect(due).not.toContainText('DEMO-003');
  // Bayar: invois berpindah ke lajur Sudah bayar.
  await search.fill('');
  await due
    .getByRole('row')
    .filter({ hasText: 'DEMO-003' })
    .getByRole('button', { name: 'Yuran telah dibayar' })
    .click();
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(done).toContainText('DEMO-003');
  await expect(due).not.toContainText('DEMO-003');
  if ((page.viewportSize()?.width || 0) <= 760) {
    const [a, b] = [await due.boundingBox(), await done.boundingBox()];
    expect(b!.y).toBeGreaterThan(a!.y + a!.height - 1);
  } else {
    const [a, b] = [await due.boundingBox(), await done.boundingBox()];
    expect(Math.abs(a!.y - b!.y)).toBeLessThan(2);
    expect(b!.x).toBeGreaterThan(a!.x);
  }
});
test('tutor allowance: unpaid and paid tutors in two columns; paying moves the tutor across', async ({
  page,
}) => {
  await page.goto('/?demo=1#/allowance');
  const unpaid = page.getByRole('region', { name: 'Belum dibayar' });
  const paid = page.getByRole('region', { name: 'Sudah dibayar' });
  // Tutor yang belum menekan Selesai tidak boleh dibayar.
  const blocked = unpaid.getByRole('row').filter({ hasText: 'Tutor Contoh 1' });
  await expect(blocked).toContainText('Belum tekan Selesai');
  await expect(blocked.getByRole('button', { name: 'Elaun telah dibayar' })).toHaveCount(0);
  await tutorClosesMonth(page);
  await expect(paid).toContainText('Belum ada elaun dibayar bulan ini.');
  await expect(unpaid).toContainText(/\d tutor · baki RM/);
  const row = unpaid.getByRole('row').filter({ hasText: 'Tutor Contoh 1' });
  await row.getByRole('button', { name: 'Elaun telah dibayar' }).click();
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  const moved = paid.getByRole('row').filter({ hasText: 'Tutor Contoh 1' });
  await expect(moved).toContainText('Dibayar ·');
  await expect(unpaid).not.toContainText('Tutor Contoh 1');
  await expect(paid).toContainText('1 tutor');
  await moved.getByRole('button', { name: /Butiran/ }).click();
  await expect(page.locator('.tab-total')).toContainText('RM');
});
test('dashboard allowance card tallies with Elaun tutor for the selected month', async ({
  page,
}) => {
  await tutorClosesMonth(page);
  const unpaid = page.getByRole('region', { name: 'Belum dibayar' });
  await expect(unpaid.getByRole('button', { name: 'Elaun telah dibayar' })).toHaveCount(1);
  const ready = await unpaid.getByRole('button', { name: 'Elaun telah dibayar' }).count();
  const notClosed = await unpaid
    .locator('.badge.danger', { hasText: 'Belum tekan Selesai' })
    .count();
  await page.goto('/?demo=1#/dashboard');
  const card = page.locator('.attention-card .attention').first();
  await expect(card).toContainText(`${ready} tutor sudah tekan Selesai & sedia dibayar`);
  if (notClosed) await expect(card).toContainText(`${notClosed} tutor belum tekan Selesai`);
});
// Admin mendaftar murid bagi pihak tutor; jadual fleksibel tidak menjana sesi automatik.
async function adminEnrol(page: Page, name: string, tutor: string, flexible = false) {
  await page.getByRole('button', { name: 'Daftar murid', exact: true }).click();
  await page.getByLabel('Nama penuh', { exact: true }).fill(name);
  await page.getByRole('combobox', { name: 'Tutor', exact: true }).selectOption({ label: tutor });
  await page.getByLabel('No. WhatsApp penjaga').fill('019-555 1212');
  await page.getByRole('combobox', { name: 'Program' }).selectOption({ label: "Iqra'" });
  await page.getByRole('combobox', { name: 'Minit setiap sesi' }).selectOption('30');
  await page.getByRole('combobox', { name: 'Kelas 1: hari' }).selectOption({ label: 'Rabu' });
  await page.getByLabel('Jam').first().fill('18:15');
  if (flexible) {
    await page.getByLabel('Jadual fleksibel').check();
    await expect(page.getByText(/sesi tidak dijana automatik/)).toBeVisible();
  }
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
}
test('admin registers a flexible student for a tutor; the tutor records a class on the real date', async ({
  page,
}) => {
  await page.goto('/?demo=1#/students');
  // Admin melihat semua penjaga yang mempunyai anak aktif.
  await page.getByRole('button', { name: 'Daftar murid', exact: true }).click();
  expect(
    await page.getByRole('combobox', { name: 'Penjaga', exact: true }).locator('option').count(),
  ).toBeGreaterThan(3);
  await page.getByRole('button', { name: 'Tutup borang' }).click();
  await adminEnrol(page, 'Murid Fleksibel', 'Tutor Contoh 1', true);
  await page
    .getByRole('row', { name: /Murid Fleksibel/ })
    .getByRole('button', { name: /Lihat profil/ })
    .click();
  const detail = page.locator('.program-detail').first();
  await expect(detail).toContainText('Tutor Contoh 1');
  await expect(detail).toContainText('Jadual fleksibel');
  await expect(detail).toContainText('0/4 sesi');
  await expect(detail).not.toContainText('berbaki');
  await expect(detail.locator('.slot-chip')).toHaveText(['Rabu 18:15']);
  // Ubah jadual: pilihan fleksibel diisi.
  await detail.getByRole('button', { name: 'Ubah jadual' }).click();
  await expect(page.getByLabel('Jadual fleksibel')).toBeChecked();
  await page.getByRole('button', { name: 'Tutup borang' }).click();
  // Tutor: tiada sesi dijana, jadi pilih murid membuka Tambah rekod sesi dengan masa pilihan.
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Sesi & kehadiran', exact: true }).click();
  const pick = page.locator('.student-picker button').filter({ hasText: 'Murid Fleksibel' });
  await expect(pick).toContainText('Jadual fleksibel');
  await expect(pick).toContainText('0/4 sesi');
  await pick.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: /Rekod kelas baharu/ })).toBeVisible();
  await expect(dialog.getByLabel('Jam')).toHaveValue('18:15');
  await dialog.getByLabel('Tarikh kelas').fill('2026-10-07');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(page.getByLabel('Tarikh kelas')).toHaveValue('2026-10-07');
  await page.getByRole('button', { name: 'Hadir', exact: true }).click();
  await page.getByRole('button', { name: 'Simpan kehadiran' }).click();
  // Rekod ditutup selepas simpan: kembali ke senarai murid dengan 1/4 sesi.
  await expect(pick).toContainText('1/4 sesi');
});
test('admin transfers a class to another tutor and sets special fee and tutor allowance rates', async ({
  page,
}) => {
  await page.goto('/?demo=1#/students');
  await adminEnrol(page, 'Murid Pindah', 'Tutor Contoh 1');
  await page
    .getByRole('row', { name: /Murid Pindah/ })
    .getByRole('button', { name: /Lihat profil/ })
    .click();
  const detail = page.locator('.program-detail').first();
  await expect(detail.locator('.tutor-chip')).toHaveText('Tutor Contoh 1');
  // Pindah tutor mulai hari ini.
  await detail.getByRole('button', { name: 'Pindah tutor' }).click();
  await expect(page.getByLabel('Berkuat kuasa mulai')).not.toHaveValue('');
  await page
    .getByRole('combobox', { name: 'Tutor baharu' })
    .selectOption({ label: 'Tutor Contoh 2' });
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(detail.locator('.tutor-chip')).toHaveText('Tutor Contoh 2');
  // Kadar khas: yuran sahaja; elaun kosong = kadar standard.
  await detail.getByRole('button', { name: 'Kadar khas' }).click();
  await page.getByLabel('Yuran setiap sesi (RM)').fill('12.50');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(detail).toContainText(/Yuran khas RM\s?12\.50/);
  await expect(detail).not.toContainText('Elaun khas');
  await detail.getByRole('button', { name: 'Kadar khas' }).click();
  await expect(page.getByLabel('Yuran setiap sesi (RM)')).toHaveValue('12.50');
  await page.getByLabel('Elaun tutor setiap sesi (RM)').fill('7');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(detail).toContainText(/Elaun khas RM\s?7\.00/);
  // Elaun khas tutor (potongan) dalam Kewangan → Elaun tutor.
  await page.goto('/?demo=1#/allowance');
  await page.getByRole('tab', { name: 'Tutor Contoh 2', exact: true }).click();
  const rate = page.locator('.tutor-rate-row');
  await expect(rate).toContainText('Tiada (kadar standard)');
  await rate.getByRole('button', { name: 'Elaun khas tutor' }).click();
  await page.getByLabel('Tambahan/potongan setiap sesi (RM, boleh negatif)').fill('-1.50');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(rate).toContainText(/−RM\s?1\.50 setiap sesi/);
});
test('admin generates reports + invoice for one family at once, then ZIPs a tutor group', async ({
  page,
}) => {
  await page.goto('/?demo=1#/reports');
  await page.getByLabel('Bulan laporan').fill('2026-10');
  const delivery = page.locator('.family-delivery');
  await delivery.getByLabel('Cari murid, ibu bapa atau no. telefon').fill('Murid Contoh 06');
  const family = delivery.locator('.family-row').filter({ hasText: 'Penjaga Contoh 1' }).first();
  await expect(family).toContainText('Belum lengkap');
  await expect(family.getByRole('button', { name: 'Sediakan PDF', exact: true })).toBeDisabled();
  await family.getByRole('button', { name: 'Jana & sediakan PDF' }).click();
  await expect(family.getByRole('button', { name: 'Muat turun PDF' })).toBeVisible();
  await expect(family).toContainText('Sedia dihantar');
  await expect(family.getByRole('button', { name: 'Jana & sediakan PDF' })).toHaveCount(0);
  const dl = page.waitForEvent('download');
  await family.getByRole('button', { name: 'Muat turun PDF' }).click();
  const file = await dl;
  expect(file.suggestedFilename()).toMatch(/^Laporan & Invois - Penjaga Contoh 1 - .*\.pdf$/);
  const merged = await PDFDocument.load(await readFile((await file.path())!));
  expect(merged.getPageCount()).toBeGreaterThanOrEqual(4);
  // ZIP semua PDF keluarga yang lengkap dalam kumpulan tutor ini.
  const group = delivery.locator('.delivery-group').filter({ hasText: 'Penjaga Contoh 1' }).first();
  const zipWait = page.waitForEvent('download');
  await group.getByRole('button', { name: 'Muat turun semua PDF (ZIP)' }).click();
  const zipFile = await zipWait;
  expect(zipFile.suggestedFilename()).toMatch(/^Laporan & Invois - .*\.zip$/);
  const zip = await JSZip.loadAsync(await readFile((await zipFile.path())!));
  expect(Object.keys(zip.files).some((n) => n.includes('Penjaga Contoh 1'))).toBe(true);
  // Jana semua keluarga tutor ini sekali gus.
  await group.getByRole('button', { name: 'Jana semua (tutor ini)' }).click();
  await expect(delivery.getByRole('status')).toContainText(/PDF keluarga sedia/);
  // Laporan kelas gaya tutor (tanpa invois) bagi satu kumpulan tutor dalam semakan laporan.
  await page.getByRole('tab', { name: 'Semak & lulus laporan' }).click();
  await page.locator('.monthly-reports .tutor-group > summary').first().click();
  const classZip = page.waitForEvent('download');
  await page
    .locator('.monthly-reports .tutor-group')
    .first()
    .getByRole('button', { name: 'Laporan kelas tutor (ZIP)' })
    .click();
  expect((await classZip).suggestedFilename()).toMatch(/^Laporan Kelas .*\.zip$/);
});
test('tutor records a class held on another day with one save; reading record lists it', async ({
  page,
}) => {
  await page.goto('/?demo=1#/dashboard');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Sesi & kehadiran', exact: true }).click();
  // Kelas sebenar berlaku pada hari lain dan jam lain: tarikh/jam dipilih semasa rekod dibuka.
  await newClassRecord(page, page.locator('.student-picker button').first(), '2026-10-07', '21:00');
  const first = page.locator('.student-tabs button').first();
  await first.click();
  await page.getByRole('button', { name: 'Hadir', exact: true }).click();
  await page.getByLabel("Jilid Iqra'").selectOption('3');
  await page.getByLabel('Muka surat').fill('12');
  await page.getByRole('button', { name: /Simpan (kehadiran|perubahan)/ }).click();
  await expect(page.locator('.save-notice')).toContainText('memori tab');
  await expect(page.getByLabel('Tarikh kelas').first()).toHaveValue('2026-10-07');
  await first.click();
  const record = page.locator('.reading-record');
  await expect(record).toContainText('Sesi ini');
  await expect(record).toContainText("Iqra' 3");
});
test('theory programme (KAFA) asks for a written topic instead of skill taps', async ({ page }) => {
  await page.goto('/?demo=1&role=tutor#/calendar');
  await newClassRecord(
    page,
    page.locator('.student-picker button').filter({ hasText: 'Fardhu Ain KAFA' }).first(),
  );
  await expect(page.getByText('2. Kemahiran dinilai')).toHaveCount(0);
  await page.getByRole('button', { name: 'Hadir', exact: true }).click();
  const save = page.getByRole('button', { name: /Simpan (kehadiran|perubahan)/ });
  const topic = page.getByLabel('Tajuk / topik pembelajaran');
  await topic.fill('');
  await expect(save).toBeDisabled();
  await expect(page.getByText('Isi tajuk/topik pembelajaran dahulu.')).toBeVisible();
  await topic.fill('Bab wuduk — rukun dan perkara sunat');
  await expect(page.locator('.preview-comment')).toContainText(
    'Topik pembelajaran: Bab wuduk — rukun dan perkara sunat.',
  );
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.locator('.save-notice')).toContainText('memori tab');
});
test('report preview scrolls in a box and can be searched; export history is folded', async ({
  page,
}) => {
  await page.goto('/?demo=1#/reports');
  await page.getByRole('tab', { name: 'Excel & CSV' }).click();
  const meta = page.locator('.report-meta');
  await expect(meta).toContainText(/\d+ baris/);
  // Laporan mengajar hanya mengandungi kelas yang dilaksanakan.
  await expect(page.locator('.report-scroll td[data-label="Kehadiran"]').first()).not.toHaveText(
    'Dijadualkan',
  );
  await page.getByLabel('Cari dalam laporan').fill('Tutor Contoh 2');
  await expect(meta).toContainText(/daripada \d+ baris/);
  await expect(page.locator('.report-scroll td[data-label="Tutor"]').first()).toHaveText(
    'Tutor Contoh 2',
  );
  const history = page.locator('details.export-history');
  if ((await history.count()) > 0) await expect(history).not.toHaveAttribute('open', '');
});
test('session invoices: regenerating after payment does not bill the same sessions twice', async ({
  page,
}) => {
  await page.goto('/?demo=1#/finance');
  const generate = page.getByRole('button', { name: 'Jana semua invois' });
  await generate.click();
  await page.locator('details.finance-more > summary').click();

  const due = page.getByRole('region', { name: 'Belum bayar' });
  const done = page.getByRole('region', { name: 'Sudah bayar' });
  const row = due.getByRole('row').filter({ hasText: 'DEMO-5 ' });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Yuran telah dibayar' }).click();
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(done).toContainText('DEMO-5 ');
  const before = await page.locator('tbody tr').count();
  await generate.click();
  await expect(page.locator('tbody tr')).toHaveCount(before);
  await expect(page.getByText('Invois tambahan', { exact: true })).toHaveCount(0);
});
test('admin resets a tutor password; tutor must change it before continuing', async ({ page }) => {
  await page.goto('/?demo=1#/tutors');
  await page
    .getByRole('button', { name: /^Lihat/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Reset kata laluan' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Tutor log masuk dengan e-mel dan kata laluan ini');
  await expect(dialog.getByLabel(/Kata laluan sementara/)).toHaveValue('');
  await dialog.getByRole('button', { name: 'Tutup borang' }).click();
  // Tutor yang kata laluannya di-reset: hanya kad tukar kata laluan dipaparkan.
  await page.goto('/?demo=1&role=tutor&reset=1#/dashboard');
  await expect(page.getByRole('heading', { name: 'Tukar kata laluan sementara' })).toBeVisible();
  await expect(page.locator('.metrics')).toHaveCount(0);
  await page.getByLabel('Kata laluan baharu').fill('abcde12345');
  await page.getByLabel('Ulang kata laluan').fill('abcde12345');
  await page.getByRole('button', { name: 'Simpan kata laluan' }).click();
  await expect(page.getByText('terlalu mudah diteka')).toBeVisible();
  await page.getByLabel('Kata laluan baharu').fill('Murid2026Baru');
  await page.getByLabel('Ulang kata laluan').fill('Murid2026Baru');
  await page.getByRole('button', { name: 'Simpan kata laluan' }).click();
  await expect(page.getByRole('heading', { name: 'Tukar kata laluan sementara' })).toHaveCount(0);
  await expect(page.locator('.metrics').first()).toBeVisible();
});
test('every search box filters its own list and shows a single frame when focused', async ({
  page,
}) => {
  const search = () => page.getByRole('searchbox', { name: 'Cari rekod' });
  const rows = (text: string) => page.locator('main tbody tr').filter({ hasText: text });
  const singleFrame = async (name: string) => {
    const input = page.getByRole('searchbox', { name });
    await input.focus();
    const style = await input.evaluate((el) => {
      const own = getComputedStyle(el);
      const frame = getComputedStyle(el.parentElement!);
      return { outline: own.outlineStyle, shadow: own.boxShadow, frame: frame.boxShadow };
    });
    expect(style.outline).toBe('none');
    expect(style.shadow).toBe('none');
    expect(style.frame).not.toBe('none');
  };
  // Murid
  await page.goto('/?demo=1#/students');
  await expect(rows('Murid Contoh 01')).toHaveCount(1);
  await singleFrame('Cari rekod');
  await search().fill('murid contoh 03');
  await expect(rows('Murid Contoh 03')).toHaveCount(1);
  await expect(rows('Murid Contoh 01')).toHaveCount(0);
  // ID dalaman tidak dipadankan.
  await search().fill('demo-');
  await expect(page.locator('main tbody tr').filter({ hasText: 'Murid Contoh' })).toHaveCount(0);
  // Penjaga
  await page.goto('/?demo=1#/guardians');
  await search().fill('Penjaga Contoh 3');
  await expect(rows('Penjaga Contoh 3')).not.toHaveCount(0);
  await expect(rows('Penjaga Contoh 1')).toHaveCount(0);
  // Tutor
  await page.goto('/?demo=1#/tutors');
  await search().fill('Tutor Contoh 2');
  await expect(rows('Tutor Contoh 2')).not.toHaveCount(0);
  await expect(rows('Tutor Contoh 1')).toHaveCount(0);
  // Elaun
  await page.goto('/?demo=1#/allowance');
  await expect(rows('Tutor Contoh 1')).not.toHaveCount(0);
  await search().fill('Tutor Contoh 2');
  await expect(rows('Tutor Contoh 1')).toHaveCount(0);
  // Yuran: carian umum dan carian invois
  await page.goto('/?demo=1#/finance');
  await search().fill('Murid Contoh 03');
  await expect(rows('Murid Contoh 03')).not.toHaveCount(0);
  await expect(rows('Murid Contoh 01')).toHaveCount(0);
  await search().fill('');
  await page.locator('details.finance-more > summary').click();
  await singleFrame('Cari invois');
  // Kurikulum
  await page.goto('/?demo=1#/classes');
  await search().fill('Asas');
  await expect(rows('Asas')).not.toHaveCount(0);
  await expect(rows('Latihan')).toHaveCount(0);
  // Laporan: carian laporan sendiri sahaja
  await page.goto('/?demo=1#/reports');
  await expect(search()).toHaveCount(0);
  await page.getByRole('tab', { name: 'Excel & CSV' }).click();
  await singleFrame('Cari dalam laporan');
  // Utama: tiada carian kerana tiada senarai untuk ditapis
  await page.goto('/?demo=1#/dashboard');
  await expect(search()).toHaveCount(0);
  // Tutor: rekod kehadiran ditapis ikut nama murid
  await page.goto('/?demo=1&role=tutor#/calendar');
  const picker = page.locator('.student-picker button');
  const first = (await picker.first().locator('strong').textContent())!.trim();
  await search().fill(first);
  await expect(picker).not.toHaveCount(0);
  for (const name of await picker.locator('strong').allTextContents())
    expect(name).toContain(first);
  await search().fill('tiada-murid-sebegini');
  await expect(picker).toHaveCount(0);
});
test('tutor profile lists only that tutor’s guardians in a collapsible box', async ({ page }) => {
  await page.goto('/?demo=1#/tutors');
  await page
    .getByRole('row')
    .filter({ hasText: 'Tutor Contoh 1' })
    .getByRole('button', { name: /^Lihat/ })
    .click();
  const box = page.locator('details.guardian-box');
  await expect(box.locator('summary')).toContainText('Penjaga murid tutor ini');
  // Tertutup secara lalai; dibuka apabila ditekan.
  await expect(box.locator('table')).toBeHidden();
  await box.locator('summary').click();
  await expect(box.locator('tbody tr').first()).toBeVisible();
  const mine = (
    await page
      .locator('.card')
      .filter({ has: page.getByRole('heading', { name: 'Murid', exact: true }) })
      .locator('tbody tr td:first-child strong')
      .allTextContents()
  ).map((t) => t.trim());
  expect(mine.length).toBeGreaterThan(0);
  const count = Number(await box.locator('.count-pill').textContent());
  await expect(box.locator('tbody tr')).toHaveCount(count);
  for (const cell of await box.locator('tbody tr td:nth-child(3)').allTextContents())
    for (const kid of cell
      .replace(/^Anak \(murid tutor ini\)/, '')
      .split(',')
      .map((x) => x.trim()))
      expect(mine).toContain(kid);
});
test('assessment sections allow several choices and the parent comment follows every change', async ({
  page,
}) => {
  await page.goto('/?demo=1#/sessions/session-13');
  await page.reload();
  await page.getByRole('button', { name: 'Hadir', exact: true }).click();
  await page.getByLabel('Muka surat').fill('3');
  const section = (legend: RegExp) =>
    page.locator('fieldset').filter({ has: page.locator('legend', { hasText: legend }) });
  const preview = page.locator('.preview-comment');
  const skills = section(/Kemahiran dinilai/).locator('button');
  await skills.nth(0).click();
  await skills.nth(1).click();
  await expect(skills.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(skills.nth(1)).toHaveAttribute('aria-pressed', 'true');
  const mastery = section(/Penguasaan/);
  await mastery.getByRole('button', { name: /^3/ }).click();
  await mastery.getByRole('button', { name: /^4/ }).click();
  const parts = section(/Penglibatan/).locator('button');
  await parts.nth(0).click();
  await parts.nth(1).click();
  const focus = section(/Fokus latihan/).locator('button');
  await focus.nth(0).click();
  await focus.nth(1).click();
  const [s1, s2] = (await skills.allTextContents()).slice(0, 2).map((t) => t.trim());
  await expect(preview).toContainText(
    `penguasaan yang memuaskan hingga baik dalam ${s1.toLowerCase() === s1 ? s1 : ''}`,
  );
  await expect(preview).toContainText(` dan ${s2}`);
  // Nyahpilih: ulasan dikemas kini serta-merta.
  await mastery.getByRole('button', { name: /^4/ }).click();
  await expect(preview).toContainText('penguasaan yang memuaskan dalam');
  await skills.nth(1).click();
  await expect(preview).not.toContainText(` dan ${s2}`);
  await expect(page.getByRole('button', { name: /Simpan (kehadiran|perubahan)/ })).toBeEnabled();
  await page.getByRole('button', { name: /Simpan (kehadiran|perubahan)/ }).click();
  await expect(page.getByRole('status')).toContainText('memori tab');
  // Pilihan yang disimpan dimuat semula apabila sesi dibuka semula.
  // Tunggu setiap halaman sesi siap sebelum beralih (CI perlahan boleh melangkau render sesi-14).
  await page.goto('/?demo=1#/sessions/session-14');
  await expect(page).toHaveURL(/session-14$/);
  await expect(page.getByRole('button', { name: 'Hadir', exact: true })).toBeVisible();
  await page.goto('/?demo=1#/sessions/session-13');
  await expect(page).toHaveURL(/session-13$/);
  await expect(section(/Penglibatan/).locator('button[aria-pressed="true"]')).toHaveCount(2);
  await expect(section(/Penguasaan/).locator('button[aria-pressed="true"]')).toHaveCount(1);
});
test('attendance list and reading record show the selected month only', async ({ page }) => {
  await page.goto('/?demo=1&role=tutor#/calendar');
  await newClassRecord(page, page.locator('.student-picker button').first(), '2026-10-07', '21:00');
  const first = page.locator('.student-tabs button').first();
  await first.click();
  await page.getByRole('button', { name: 'Hadir', exact: true }).click();
  await page.getByLabel("Jilid Iqra'").selectOption('3');
  await page.getByLabel('Muka surat').fill('12');
  await page.getByRole('button', { name: /Simpan (kehadiran|perubahan)/ }).click();
  await expect(page.locator('.save-notice')).toContainText('memori tab');
  await first.click();
  const record = page.locator('.reading-record');
  const history = page.locator('.card').filter({
    has: page.getByRole('heading', { name: 'Kelas telah dilaksanakan' }),
  });
  await expect(record).toContainText("Iqra' 3");
  await expect(history).toContainText(/\/10\/2026/);
  await page.getByLabel('Bulan laporan').fill('2026-09');
  await expect(record).not.toContainText("Iqra' 3");
  await expect(record).toContainText('Belum direkod');
  await expect(history).toContainText('Belum ada kelas direkod');
  await page.getByLabel('Bulan laporan').fill('2026-10');
  await expect(record).toContainText("Iqra' 3");
});
test('tutor changes a student programme and removes an extra programme without re-registering', async ({
  page,
}) => {
  await page.goto('/?demo=1#/students');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Murid', exact: true }).click();
  await enrol(page, 'Murid Tukar Program', "Iqra'");
  await page
    .getByRole('row', { name: /Murid Tukar Program/ })
    .getByRole('button', { name: /Lihat profil/ })
    .click();
  const programs = page.locator('.program-detail');
  // Satu program sahaja: tiada Padam program (guna Tukar program).
  await expect(programs.getByRole('button', { name: 'Padam program' })).toHaveCount(0);
  await programs.first().getByRole('button', { name: 'Tukar program' }).click();
  await page
    .getByRole('combobox', { name: 'Program baharu' })
    .selectOption({ label: 'Kelancaran al-Quran' });
  await page
    .getByRole('combobox', { name: 'Sebab' })
    .selectOption({ label: 'Tersalah pilih program (betulkan semua rekod)' });
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(programs).toHaveCount(1);
  await expect(programs.first().getByRole('heading', { level: 3 })).toHaveText(
    'Kelancaran al-Quran',
  );
  await expect(programs.first().locator('.slot-chip')).toHaveText(['Isnin 20:00']);
  // Program tambahan boleh dipadam; murid dan program asal kekal.
  await page.getByRole('button', { name: 'Tambah program' }).click();
  await page.getByRole('combobox', { name: 'Program' }).selectOption({ label: 'Bahasa Arab' });
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(programs).toHaveCount(2);
  await programs
    .filter({ hasText: 'Bahasa Arab' })
    .getByRole('button', { name: 'Padam program' })
    .click();
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(programs).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Murid Tukar Program', level: 1 })).toBeVisible();
});
test('sessions per month: tutor sees a quota bar per student and presses Selesai once; admin can then pay', async ({
  page,
}) => {
  await page.goto('/?demo=1#/dashboard');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Sesi & kehadiran', exact: true }).click();
  const first = page.locator('.student-picker button').first();
  await expect(first.getByRole('progressbar')).toBeVisible();
  await expect(first).toContainText(/\d+\/\d+ sesi/);
  const card = page.locator('.card').filter({
    has: page.getByRole('heading', { name: 'Selesai bulan · Oktober 2026' }),
  });
  await expect(card).toContainText('Wajib tekan Selesai');
  await card.getByRole('button', { name: 'Selesai Oktober 2026' }).click();
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(card).toContainText('Dikunci · Selesai');
  await expect(card.getByRole('button', { name: 'Selesai Oktober 2026' })).toHaveCount(0);
  // Rekod bulan itu kini dikunci: editor sesi baca sahaja.
  await openRecorded(page, first, '2026-10-09');
  await expect(
    page.getByText('Rekod bulan ini dikunci kerana Selesai sudah ditekan.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Simpan (perubahan|kehadiran)/ })).toBeDisabled();
  // Pentadbir kini boleh merekod elaun Tutor Contoh 1 sebagai dibayar.
  await page.getByLabel('Pratonton peranan demo').selectOption('admin');
  await page.goto('/?demo=1#/allowance');
  const row = page
    .getByRole('region', { name: 'Belum dibayar' })
    .getByRole('row')
    .filter({ hasText: 'Tutor Contoh 1' });
  await expect(row.getByRole('button', { name: 'Elaun telah dibayar' })).toBeVisible();
  // Admin Buka semula: bulan tidak lagi Selesai, elaun disekat semula.
  await row.getByRole('button', { name: /Butiran/ }).click();
  const lock = page.locator('.pay-row').filter({ hasText: 'Selesai Oktober 2026' });
  await expect(lock).toContainText('Dikunci · ditekan');
  await lock.getByRole('button', { name: 'Buka semula' }).click();
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(lock).toContainText('Belum ditekan tutor');
  await expect(page.locator('.tab-total')).toContainText('Belum tekan Selesai');
});
test('schedule form asks for sessions per month; one class day per 4 sessions', async ({
  page,
}) => {
  await page.goto('/?demo=1#/students');
  await page.getByRole('button', { name: 'Daftar murid', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Sesi sebulan' })).toHaveValue('4');
  await expect(page.getByRole('combobox', { name: 'Hari kelas seminggu' })).toHaveValue('1');
  await page.getByRole('combobox', { name: 'Sesi sebulan' }).selectOption('8');
  await expect(page.getByRole('combobox', { name: 'Hari kelas seminggu' })).toHaveValue('2');
  await expect(page.getByText('Tetap 8 sesi setiap bulan')).toBeVisible();
});
test('extra session: beyond the monthly quota the tutor confirms a sesi tambahan and sees 5/4', async ({
  page,
}) => {
  await page.goto('/?demo=1#/dashboard');
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  if ((page.viewportSize()?.width || 0) <= 700)
    await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('button', { name: 'Sesi & kehadiran', exact: true }).click();
  await expect(page.locator('.student-picker button').first()).toContainText('2/4 sesi');
  const history = page.locator('.card').filter({
    has: page.getByRole('heading', { name: 'Kelas telah dilaksanakan' }),
  });
  const save = page.getByRole('button', { name: 'Simpan kehadiran' });
  for (const day of ['2026-10-20', '2026-10-21', '2026-10-22']) {
    // Kelas berkumpulan: selepas simpan, editor beralih ke murid seterusnya; rekod baharu dari butang atas.
    if (day === '2026-10-20') await page.locator('.student-picker button').first().click();
    else
      await page
        .locator('.card')
        .first()
        .getByRole('button', { name: 'Rekod kelas baharu' })
        .click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Tarikh kelas').fill(day);
    await dialog.getByLabel('Jam').fill('20:00');
    await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
    await expect(page.getByLabel('Tarikh kelas')).toHaveValue(day);
    await page.getByRole('button', { name: 'Hadir', exact: true }).click();
    if (day === '2026-10-22') {
      // Sesi ke-5: perlu disahkan sebagai sesi tambahan sebelum disimpan.
      await expect(save).toBeDisabled();
      await expect(page.getByText('Tandakan kotak sesi tambahan dahulu.')).toBeVisible();
      await page.getByLabel(/Rekod sebagai sesi tambahan/).check();
    }
    await save.click();
    await expect(page.getByRole('status')).toContainText('memori tab');
  }
  await expect(history).toContainText('4/4 sesi · +1 tambahan');
  await expect(history.getByText('Tambahan', { exact: true })).toBeVisible();
});
test('Betulkan fixes a mistyped family payment and can cancel it', async ({ page }) => {
  await page.goto('/?demo=1#/finance');
  const family = page.getByRole('region', { name: 'Penjaga Contoh 3' });
  const save = page.getByRole('button', { name: 'Simpan dalam demo', exact: true });
  // Tersalah taip RM170 bagi baki RM40 → banyak sesi kredit.
  await family.getByRole('button', { name: 'Sudah bayar' }).click();
  await page.getByLabel(/Amaun diterima \(RM\)/).fill('170');
  await save.click();
  await expect(page.getByRole('status')).toContainText('memori tab');
  const kid = family.locator('.family-pay-kid').filter({ hasText: 'Murid Contoh 03' });
  await expect(kid.locator('.pay-cell.credit strong')).toHaveText(/^[1-9]\d*$/);
  // Betulkan kepada RM40: kredit hilang, baki lunas.
  await family.getByRole('button', { name: 'Betulkan' }).click();
  await expect(page.getByLabel('Bayaran yang tersalah rekod')).toContainText('170.00');
  await page.getByLabel(/Amaun sebenar diterima/).fill('40');
  await save.click();
  await expect(kid.locator('.pay-cell.credit')).toHaveCount(0);
  await expect(family).toContainText('Tiada baki');
  // Batalkan (amaun kosong): baki kembali.
  await family.getByRole('button', { name: 'Betulkan' }).click();
  await save.click();
  await expect(family.locator('.family-owed.due')).toContainText('40.00');
  await expect(family.getByRole('button', { name: 'Betulkan' })).toHaveCount(0);
});
test('Sudah bayar per family: one amount; balance first, extra becomes credit shared between children', async ({
  page,
}) => {
  await page.goto('/?demo=1#/finance');
  const family = page.getByRole('region', { name: 'Penjaga Contoh 3' });
  await expect(family.locator('.family-pay-kid')).toHaveCount(2);
  await expect(family.getByRole('button', { name: 'Sudah bayar' })).toHaveCount(1);
  await family.getByRole('button', { name: 'Sudah bayar' }).click();
  // Borang ringkas: satu amaun + tarikh (lalai hari ini).
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('input, select')).toHaveCount(2);
  // Baki RM 40 (2 anak × 2 sesi × RM 10); ibu bapa bayar RM 60 → RM 20 lebihan = 1 sesi kredit setiap anak.
  // Tulisan pudar = baki sebagai nombor sahaja (tanpa RM).
  await expect(page.getByLabel(/Amaun diterima \(RM\)/)).toHaveAttribute('placeholder', '40');
  await page.getByLabel(/Amaun diterima \(RM\)/).fill('60');
  await expect(page.getByLabel(/Amaun diterima \(RM\)/)).toHaveAttribute('inputmode', 'decimal');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('memori tab');
  for (const name of ['Murid Contoh 03', 'Murid Contoh 08']) {
    const kid = family.locator('.family-pay-kid').filter({ hasText: name });
    await expect(kid.locator('.pay-cell.ok strong')).toHaveText('2');
    await expect(kid.locator('.pay-cell.credit strong')).toHaveText('1');
  }
  await expect(family).toContainText('Tiada baki');
  // Kosong = baki penuh.
  const second = page.getByRole('region', { name: 'Penjaga Contoh 5' });
  await second.getByRole('button', { name: 'Sudah bayar' }).click();
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(second).toContainText('Tiada baki');
  // Lebihan yang tidak cukup untuk satu sesi disimpan sebagai kredit wang (migrasi 60).
  const third = page.getByRole('region', { name: 'Penjaga Contoh 4' });
  await third.getByRole('button', { name: 'Sudah bayar' }).click();
  await page.getByLabel(/Amaun diterima \(RM\)/).fill('50.00');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('memori tab');
  await expect(page.getByText(/Lebihan RM.*Semak amaun/)).toHaveCount(0);
  const credit = third.locator('.money-credit');
  await expect(credit).toHaveText(/^Kredit wang RM\s?\d+\.\d{2}$/);
  // Borang seterusnya memaparkan kredit wang pada tajuk.
  await third.getByRole('button', { name: 'Sudah bayar' }).click();
  await expect(page.getByRole('dialog')).toContainText('kredit wang');
});
test('parent portal shows the sessions paid box', async ({ page }) => {
  await page.goto('/?demo=1#/dashboard');
  await page.getByLabel('Pratonton peranan demo').selectOption('guardian');
  const box = page
    .locator('.card')
    .filter({ has: page.getByRole('heading', { name: /Sesi dibayar ·/ }) });
  await expect(box.locator('.pay-cell')).toHaveCount(4);
  await expect(box).toContainText('Kredit');
});
test('sesi ganti: sessions paid last month but not held show as a second amber bar for the tutor', async ({
  page,
}) => {
  await page.goto('/?demo=1&role=tutor#/calendar');
  const kid = page.locator('.student-picker button').filter({ hasText: 'Murid Contoh 12' });
  await expect(kid.locator('.quota-bar')).toHaveCount(2);
  await expect(kid.locator('.quota-bar.ganti')).toContainText('Sesi ganti');
  await expect(kid.locator('.quota-bar.ganti')).toContainText('0/2 sesi');
  // Murid lain (bayar ikut invois) hanya ada satu bar.
  const other = page.locator('.student-picker button').filter({ hasText: 'Murid Contoh 01' });
  await expect(other.locator('.quota-bar')).toHaveCount(1);
});
test('individual class: after Simpan the record closes and the tutor is back on the student list', async ({
  page,
}) => {
  await page.goto('/?demo=1&role=tutor#/calendar');
  const pick = page.locator('.student-picker button').filter({ hasText: 'Murid Contoh 12' });
  await expect(pick).toContainText('2/4 sesi');
  await newClassRecord(page, pick, '2026-10-15', '20:00');
  await page.getByRole('button', { name: 'Tidak hadir', exact: true }).click();
  await page.getByRole('button', { name: 'Simpan kehadiran' }).click();
  // Rekod ditutup: kembali ke senarai murid, bukan kekal terbuka.
  await expect(page.getByRole('heading', { name: 'Rekod kehadiran' })).toBeVisible();
  await expect(page.locator('#session-editor')).toHaveCount(0);
  await expect(pick).toContainText('3/4 sesi');
  // Tekan nama murid sekali lagi = rekod baharu, bukan rekod tadi.
  await pick.click();
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: /Rekod kelas baharu/ }),
  ).toBeVisible();
});
test('tutor: Senarai shows recorded classes without opening a record; Edit then Simpan returns to the list', async ({
  page,
}) => {
  await page.goto('/?demo=1&role=tutor#/calendar');
  await page.getByRole('button', { name: /^Senarai kelas Murid Contoh 12 \(2\)/ }).click();
  await expect(page).toHaveURL(/#\/calendar\/[^/]+$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('#session-editor')).toHaveCount(0);
  const history = page.locator('section.card').filter({
    has: page.getByRole('heading', { name: 'Kelas telah dilaksanakan' }),
  });
  await expect(history.locator('.quota-bar').first()).toContainText('2/4 sesi');
  await expect(history.locator('tbody tr')).toHaveCount(2);
  // Ubah rekod hanya secara sengaja (Edit); selepas Simpan kembali ke senarai ini.
  await history.getByRole('button', { name: 'Edit' }).first().click();
  await expect(page.locator('.editing-banner')).toBeVisible();
  await page.getByRole('button', { name: 'Tidak hadir', exact: true }).click();
  await page.getByRole('button', { name: 'Simpan perubahan' }).click();
  await expect(page.getByRole('heading', { name: 'Kelas telah dilaksanakan' })).toBeVisible();
  await expect(page.locator('#session-editor')).toHaveCount(0);
  await expect(page).toHaveURL(/#\/calendar\/[^/]+$/);
  // Rekod baharu boleh dibuat terus dari senarai.
  await history.getByRole('button', { name: 'Rekod kelas baharu' }).click();
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: /Rekod kelas baharu/ }),
  ).toBeVisible();
});
test('tutor: Semua kelas bulan ini lists every recorded class of the month', async ({ page }) => {
  await page.goto('/?demo=1&role=tutor#/calendar');
  await page.getByRole('tab', { name: /Semua kelas bulan ini/ }).click();
  await expect(page).toHaveURL(/#\/calendar\/semua$/);
  const all = page.locator('section.card').filter({
    has: page.getByRole('heading', { name: 'Semua kelas bulan ini' }),
  });
  await expect(all.locator('tbody tr').first()).toBeVisible();
  await expect(all).toContainText('Murid Contoh 12');
  await all
    .getByRole('button', { name: /Lihat \/ Edit/ })
    .first()
    .click();
  await expect(page.locator('#session-editor')).toHaveCount(1);
  await page.getByRole('tab', { name: 'Rekod kehadiran' }).waitFor({ state: 'detached' });
});
test('second class on the same day: different time asks to confirm; same time is a clash', async ({
  page,
}) => {
  await page.goto('/?demo=1&role=tutor#/calendar');
  const pick = page.locator('.student-picker button').filter({ hasText: 'Murid Contoh 12' });
  await expect(pick).toContainText('2/4 sesi');
  const dialog = page.getByRole('dialog');
  // Masa sama dengan rekod 09/10 (1:00 PTG): amaran keras, tiada pilihan teruskan.
  await pick.click();
  await dialog.getByLabel('Tarikh kelas').fill('2026-10-09');
  await dialog.getByLabel('Jam').fill('13:00');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(dialog.getByText(/Sudah ada rekod kelas pada 09\/10\/2026/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Ya, rekod kelas/ })).toHaveCount(0);
  // Masa lain pada hari yang sama: kelas ke-2 hari ini boleh diteruskan.
  await dialog.getByRole('button', { name: 'Tukar tarikh/jam' }).click();
  await dialog.getByLabel('Jam').fill('20:00');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(dialog.getByText(/Ini kelas ke-2 hari ini\?/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Ya, rekod kelas ke-2' }).click();
  await expect(page.locator('#session-editor')).toHaveCount(1);
  await page.getByRole('button', { name: 'Tidak hadir', exact: true }).click();
  await page.getByRole('button', { name: 'Simpan kehadiran' }).click();
  await expect(pick).toContainText('3/4 sesi');
});
test('consecutive sessions: one record fills a block of 3 sessions', async ({ page }) => {
  await page.goto('/?demo=1&role=tutor#/calendar');
  const pick = page.locator('.student-picker button').filter({ hasText: 'Murid Contoh 12' });
  await expect(pick).toContainText('2/4 sesi');
  await pick.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tarikh kelas').fill('2026-10-20');
  await dialog.getByLabel('Jam').fill('20:00');
  await dialog.getByLabel('Bilangan sesi').selectOption('3');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  const banner = page.locator('.block-banner');
  await expect(banner).toContainText('3 sesi berturut-turut');
  await expect(banner).toContainText('08:00 PTG, 08:30 PTG, 09:00 PTG');
  await page.getByRole('button', { name: 'Tidak hadir', exact: true }).click();
  // Kuota 4 + 2 sesi ganti = 6: blok ini (2 + 3 = 5) tidak perlu sesi tambahan.
  await expect(page.locator('.extra-confirm')).toHaveCount(0);
  await page.getByRole('button', { name: 'Simpan kehadiran' }).click();
  await expect(page.getByRole('heading', { name: 'Rekod kehadiran' })).toBeVisible();
  await page.getByRole('button', { name: /^Senarai kelas Murid Contoh 12/ }).click();
  const history = page.locator('section.card').filter({
    has: page.getByRole('heading', { name: 'Kelas telah dilaksanakan' }),
  });
  await expect(history.locator('tbody tr')).toHaveCount(5);
  await expect(history.getByText('Tidak hadir')).toHaveCount(3);
});
test('consecutive sessions beyond the monthly quota must be confirmed as extra', async ({
  page,
}) => {
  await page.goto('/?demo=1&role=tutor#/calendar');
  const pick = page.locator('.student-picker button').filter({ hasText: 'Murid Contoh 01' });
  await expect(pick).toContainText('2/4 sesi');
  await pick.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tarikh kelas').fill('2026-10-21');
  await dialog.getByLabel('Jam').fill('20:00');
  await dialog.getByLabel('Bilangan sesi').selectOption('3');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await expect(page.locator('.block-banner')).toContainText('3 sesi berturut-turut');
  await page.getByRole('button', { name: 'Tidak hadir', exact: true }).click();
  // 2 + 3 = 5 > 4: sesi berlebihan perlu disahkan sebagai sesi tambahan.
  await expect(page.locator('.extra-confirm')).toContainText('Blok 3 sesi');
  await expect(page.getByRole('button', { name: 'Simpan kehadiran' })).toBeDisabled();
  await page.locator('.extra-confirm input').check();
  await page.getByRole('button', { name: 'Simpan kehadiran' }).click();
  // Kelas kumpulan: editor beralih ke murid seterusnya; senarai di bawah menunjukkan blok itu.
  const history = page.locator('section.card').filter({
    has: page.getByRole('heading', { name: 'Kelas telah dilaksanakan' }),
  });
  await expect(history.locator('tbody tr')).toHaveCount(5);
  await expect(history.locator('.pill', { hasText: 'Tambahan' })).toHaveCount(1);
  await expect(history.locator('.quota-bar').first()).toContainText('4/4 sesi · +1 tambahan');
});
test('extra-session confirmation checkbox and statement stay strictly inside the box', async ({
  page,
}) => {
  await page.goto('/?demo=1&role=tutor#/calendar');
  const pick = page.locator('.student-picker button').filter({ hasText: 'Murid Contoh 01' });
  await pick.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tarikh kelas').fill('2026-10-21');
  await dialog.getByLabel('Jam').fill('20:00');
  await dialog.getByLabel('Bilangan sesi').selectOption('3');
  await page.getByRole('button', { name: 'Simpan dalam demo', exact: true }).click();
  await page.getByRole('button', { name: 'Tidak hadir', exact: true }).click();
  const label = page.locator('.extra-confirm');
  await expect(label).toBeVisible();
  // Ukur ketiga-tiga kotak dalam satu frame (elak perbezaan semasa smooth-scroll #session-editor).
  const { box, input, text } = await label.evaluate((el) => {
    const r = (n: Element) => {
      const b = n.getBoundingClientRect();
      return { x: b.x, y: b.y, width: b.width, height: b.height };
    };
    return {
      box: r(el),
      input: r(el.querySelector('input[type="checkbox"]')!),
      text: r(el.querySelector('span')!),
    };
  });
  // Kotak tick bersaiz normal (bukan 100% lebar) dan tick serta teks berada sepenuhnya dalam kotak.
  expect(input.width).toBeLessThanOrEqual(26);
  expect(input.height).toBeLessThanOrEqual(26);
  expect(input.x).toBeGreaterThanOrEqual(box.x);
  expect(input.x + input.width).toBeLessThanOrEqual(box.x + box.width);
  expect(input.y).toBeGreaterThanOrEqual(box.y);
  expect(input.y + input.height).toBeLessThanOrEqual(box.y + box.height);
  expect(text.x).toBeGreaterThanOrEqual(input.x + input.width);
  expect(text.x + text.width).toBeLessThanOrEqual(box.x + box.width + 1);
  expect(text.y).toBeGreaterThanOrEqual(box.y);
  expect(text.y + text.height).toBeLessThanOrEqual(box.y + box.height + 1);
});
test('admin sees message notification when tutors press Selesai and can open the list', async ({
  page,
}) => {
  await page.goto('/?demo=1#/dashboard');
  // Demo bermula tanpa Selesai: ikon mesej kelihatan tanpa lencana, dan memaparkan keadaan kosong.
  const bell = page.getByRole('button', { name: /Notifikasi selesai tutor/ });
  await expect(bell).toBeVisible();
  await expect(bell.locator('.notif-badge')).toHaveCount(0);
  await bell.click();
  const panel = page.getByRole('dialog', { name: 'Notifikasi selesai tutor' });
  await expect(panel).toContainText('Belum ada tutor yang menekan Selesai.');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);

  // Tutor tidak melihat ikon notifikasi; apabila Tutor Contoh 1 tekan Selesai, admin dapat lencana 1.
  await page.getByLabel('Pratonton peranan demo').selectOption('tutor');
  await expect(page.getByRole('button', { name: /Notifikasi selesai tutor/ })).toHaveCount(0);
  await page.getByLabel('Pratonton peranan demo').selectOption('owner');
  await tutorClosesMonth(page);
  await expect(bell).toBeVisible();
  await expect(bell.locator('.notif-badge')).toHaveText('1');
  await bell.click();
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Tutor Contoh 1');
  await expect(panel).toContainText('Oktober 2026');
  await expect(panel.locator('.notif-item').first()).toContainText('Baharu');
  await expect(panel.locator('.notif-item').first()).toContainText('Belum dibayar');
  // Selepas dibuka, lencana baharu hilang; klik item membawa admin terus ke Laporan -> tutor spesifik.
  await expect(bell.locator('.notif-badge')).toHaveCount(0);
  await panel.locator('.notif-item').first().click();
  await expect(panel).toHaveCount(0);
  await expect(page).toHaveURL(/#\/reports/);
  await expect(page.locator('.delivery-group[data-tutor-id="tutor-0"]')).toHaveAttribute(
    'open',
    '',
  );
  await expect(page.locator('.delivery-group[data-tutor-id="tutor-1"]')).not.toHaveAttribute(
    'open',
    '',
  );

  // Parent Portal (penjaga) tidak memaparkan ikon notifikasi admin.
  await page.getByLabel('Pratonton peranan demo').selectOption('guardian');
  await expect(page.getByRole('button', { name: /Notifikasi selesai tutor/ })).toHaveCount(0);
});
test('finance shows tutor + student names for combined search; sibling delivery tallies across tutors', async ({
  page,
}) => {
  // 1) Kewangan -> Yuran: papar nama tutor pada setiap murid & menyokong carian gabung "tutor murid".
  await page.goto('/?demo=1#/finance');
  const firstFamily = page.locator('.family-pay').filter({ hasText: 'Penjaga Contoh 1' }).first();
  await expect(firstFamily).toContainText('Tutor: Tutor Contoh 1');
  const search = page.getByRole('searchbox', { name: 'Cari rekod' });
  await search.fill('Tutor Contoh 2 Murid Contoh 02');
  await expect(page.locator('.family-pay')).toHaveCount(1);
  await expect(page.locator('.family-pay').first()).toContainText('Murid Contoh 02');
  await expect(page.locator('.family-pay').first()).toContainText('Tutor: Tutor Contoh 2');
  await page.locator('.family-pay').first().getByRole('button', { name: 'Sudah bayar' }).click();
  await expect(page.getByRole('dialog')).toContainText('Tutor Contoh 2');
  await page.keyboard.press('Escape');

  // 2) Laporan adik-beradik merentas tutor: Penjaga Contoh 2 ada anak di Tutor Contoh 1 (Murid 12)
  //    dan Tutor Contoh 2 (Murid 02 & 07). Jana & tanda dihantar di Tutor 1 -> Tutor 2 terus selari.
  await page.goto('/?demo=1#/reports');
  await page.getByLabel('Bulan laporan').fill('2026-10');
  const tutor1 = page.locator('.delivery-group[data-tutor-id="tutor-0"]');
  const tutor2 = page.locator('.delivery-group[data-tutor-id="tutor-1"]');
  await tutor1.locator('> summary').click();
  const rowInTutor1 = tutor1.locator('.family-row').filter({ hasText: 'Penjaga Contoh 2' }).first();
  await rowInTutor1.getByRole('button', { name: 'Jana & sediakan PDF' }).click();
  await rowInTutor1.getByRole('button', { name: 'Tandakan dihantar' }).click();
  await expect(rowInTutor1).toContainText('Sudah dijana & dihantar ✓');

  // Di bawah Tutor Contoh 2 (tutor bagi adik), keluarga sama terus bertanda sudah dijana & dihantar.
  await tutor2.locator('> summary').click();
  const rowInTutor2 = tutor2.locator('.family-row').filter({ hasText: 'Penjaga Contoh 2' }).first();
  await expect(rowInTutor2).toContainText('Dihantar');
  await expect(rowInTutor2).toContainText('Sudah dijana & dihantar ✓');
  await expect(rowInTutor2).toContainText('Adik-beradik bersama Tutor Contoh 1');
  await expect(rowInTutor2.getByRole('button', { name: 'Jana & sediakan PDF' })).toHaveCount(0);

  // Semak & lulus laporan juga selari: adik di bawah Tutor Contoh 2 bertanda SUDAH DIHANTAR.
  await page.getByRole('tab', { name: 'Semak & lulus laporan' }).click();
  const reviewTutor2 = page.locator('.monthly-reports .tutor-group[data-tutor-id="tutor-1"]');
  await expect(reviewTutor2.locator('> summary')).toContainText('dihantar');
  await reviewTutor2.locator('> summary').click();
  await expect(reviewTutor2).toContainText('DILULUSKAN · SUDAH DIHANTAR');
});
test('cleaned admin/tutor UI hides obsolete static controls and guards blank date/month inputs', async ({
  page,
}) => {
  // Admin Dashboard: pintasan pantas dan item Perlu tindakan boleh diklik.
  await page.goto('/?demo=1#/dashboard');
  await expect(page.getByRole('button', { name: 'Elaun tutor' }).first()).toBeVisible();
  await expect(page.locator('button.attention').first()).toBeVisible();

  // Bulan laporan dikosongkan tidak merosakkan portal.
  await page.getByLabel('Bulan laporan').fill('');
  await expect(page.getByRole('heading', { name: 'Perlu tindakan' })).toBeVisible();

  // Tetapan (Pages statik): tiada kad Google Sheets; maklumat akademi terisi apabila dikemaskini.
  await page.goto('/?demo=1#/settings');
  await expect(page.getByRole('heading', { name: 'Google Sheets' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Putuskan sambungan' })).toHaveCount(0);

  // Laporan (Pages statik): tab berasingan dan tiada butang Google Sheets.
  await page.goto('/?demo=1#/reports');
  await expect(page.getByRole('tab', { name: 'Hantar kepada ibu bapa' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByRole('tab', { name: 'Excel & CSV' }).click();
  await expect(page.getByRole('button', { name: 'Google Sheets' })).toHaveCount(0);

  // Kewangan: tiada kad Pelan yuran / butang Rekod bayaran legasi.
  await page.goto('/?demo=1#/finance');
  await page.locator('details.finance-more > summary').click();
  await expect(page.getByRole('heading', { name: 'Pelan yuran' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Rekod bayaran' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Sejarah bayaran & resit' })).toBeVisible();

  // Tutor: mengosongkan Tarikh kelas tidak mencetuskan ralat skrin putih dan mematikan butang Simpan.
  await page.goto('/?demo=1#/sessions/session-6');
  await page.reload();
  await page.getByRole('button', { name: 'Hadir', exact: true }).click();
  await page.getByLabel('Tarikh kelas').fill('');
  await expect(page.getByRole('button', { name: /Simpan (kehadiran|perubahan)/ })).toBeDisabled();
});

test('tutor can edit session duration between 20 and 30 minutes inside edit view', async ({
  page,
}) => {
  await page.goto('/?demo=1&role=tutor#/sessions/session-6');
  const durationSelect = page.getByLabel('Tempoh sesi');
  await expect(durationSelect).toBeVisible();
  const initialValue = await durationSelect.inputValue();
  const nextValue = initialValue === '30' ? '20' : '30';
  await durationSelect.selectOption(nextValue);
  await expect(page.getByRole('button', { name: 'Simpan tempoh' })).toBeVisible();
  await page.getByRole('button', { name: 'Simpan tempoh' }).click();
  await expect(page.locator('#session-editor + .card .card-heading p')).toContainText(
    `${nextValue} minit`,
  );
  await expect(page.getByRole('button', { name: 'Simpan tempoh' })).toHaveCount(0);
  // Tukar semula kepada nilai asal melalui butang Simpan kehadiran/perubahan.
  await durationSelect.selectOption(initialValue);
  await page.getByRole('button', { name: 'Hadir', exact: true }).click();
  await page.getByRole('button', { name: 'Simpan tempoh' }).click();
  await expect(page.locator('#session-editor + .card .card-heading p')).toContainText(
    `${initialValue} minit`,
  );
});
