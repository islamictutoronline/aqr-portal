# Kemajuan pelaksanaan AQR

Mula: 10 Oktober 2026, Asia/Kuala_Lumpur.

Carian & paparan Tutor+Murid di Kewangan, penyelarasan laporan adik-beradik merentas tutor & notifikasi ke Laporan tutor spesifik — 2 Disember 2026:

- [x] **Kewangan & Murid** (`src/components/app.tsx`): papar `Tutor: …` pada setiap murid di **Yuran keluarga**, **Butiran yuran**, **Invois & baki**, **Sejarah bayaran**, dialog **Sudah bayar**, dan **Direktori murid**; carian menyokong gabung nama tutor + murid (cth. `"hariz luqman"`).
- [x] **Penyelarasan laporan adik-beradik merentas tutor** (`src/lib/delivery.ts`, `src/components/guardian-delivery.tsx`, `src/components/monthly-reports.tsx`, `src/app/globals.css`): status `Sudah dijana & dihantar ✓` dan nota adik-beradik selari antara Tutor A & Tutor B serta antara tab **Hantar kepada ibu bapa** dan **Semak & lulus laporan**; `Jana semua (tutor ini)` melangkau keluarga yang sudah dihantar.
- [x] **Notifikasi Selesai → Laporan tutor spesifik** (`src/components/app.tsx`, `src/components/guardian-delivery.tsx`, `src/components/monthly-reports.tsx`): klik notifikasi terus membuka **Laporan** dengan kumpulan tutor berkenaan dibuka & ditatal ke paparan.

Penyelarasan elaun Tutor ↔ Admin (Migrasi 59) + Edit/Padam dalam Elaun saya — 1 Disember 2026 (dideploy: commit `a84fe02`, Pages `#46668642080`, Migrasi 59 dipasang):

- [x] **Migrasi 59** (`supabase/migrations/202612010059_tutor_admin_allowance_tally.sql`, `setup-all.sql` = 59 migrasi): baiki polisi RLS `academic_read` pada `public.attendance` & `load_portal_data` supaya kehadiran sesi yang diajar tutor kekal kelihatan walaupun murid diarkibkan — elaun tutor & admin sentiasa 100% selari.
- [x] **UI** (`src/components/app.tsx`): tambah butang **Edit / Padam** terus dalam jadual **Elaun saya** (tutor) di samping **Elaun tutor** (admin) + tanda **`Diarkib`**; padam kelas terus menyegerakkan elaun kedua-dua pihak.
- [x] Bukti setempat: `npm run db:sql` (59 migrasi), `format:check`, `typecheck`, `lint`, `npm test` **17/17 (`177/177`)**, `build:pages`, `test:pages` **118/118**.

Ubah tempoh sesi (20 / 30 minit) & kadar Fardhu Ain Dewasa mulai Nov 2026 — 1 Disember 2026 (Pages `#46666976368`, Migrasi 57 & 58 dipasang):

- [x] **Migrasi 57** (`supabase/migrations/202612010057_edit_session_duration.sql`): luaskan `move_session(org, sid, new_start, new_minutes default null)` dengan audit & patuh kunci bulan.
- [x] **Migrasi 58** (`supabase/migrations/202612010058_fardhu_ain_dewasa_nov2026.sql`, `setup-all.sql` = 58 migrasi): anjakkan kadar aktif `FARDHU_AIN_DEWASA` (Yuran RM20 / Elaun RM18) daripada `2026-12-01` ke `2026-11-01` (rekod Okt 2026 kekal RM13).
- [x] **UI & Mutasi** (`src/lib/mutations.ts`, `src/components/app.tsx`, `src/app/globals.css`): medan **Tempoh sesi** (20/30 minit) dalam `SessionEditor`, paparan minit pada tajuk sesi & jadual `Kelas telah dilaksanakan`, simpan melalui **Simpan tempoh** atau sekali gus dengan **Simpan perubahan**; tanda **`Diarkib`** + butang **Edit / Padam** terus dalam butiran **Elaun tutor**; notifikasi **Selesai** guna kiraan sesi langsung supaya sentiasa selari.
- [x] Bukti setempat: `npm run db:sql`, `format:check`, `typecheck`, `lint`, `npm test` **17/17 (`176/176`)**, `build:pages`, `test:pages` **118/118**.

Audit penuh anti-sekat, pembetulan bug & pecutan semua paparan — 1 Disember 2026 (dideploy: commit `3b80aaa`, Pages `#46644313315`):

- [x] Anti-sekat & bug (`portal/client.ts`, `portal/main.tsx`, `src/components/guardian-delivery.tsx`, `src/components/monthly-reports.tsx`, `src/components/app.tsx`): had masa `25 s` pada fetch Supabase, selarikan `aqr.trusted` + lindungi storan Safari, `try/catch/finally` pada `verifyOtpCode` & `request_tutor`, pembersihan cache pada `AccessPending` & segerakkan `aqr.portalCache.v1` pada setiap `/api/data`, kunci PDF `GuardianDelivery` ikut bulan (`${month}:${gid}`), kunci `busy` pada `Tandakan dihantar` & payslip/ZIP, baiki closure `hydrateReports`, serta `Escape`/klik luar pada pratonton laporan.
- [x] Pecutan semua paparan & eksport (`src/lib/mutations.ts`, `src/lib/student-reports.ts`, `src/lib/payslip.ts`, `src/lib/brand.ts`, `src/lib/reporting.ts`, `src/lib/delivery.ts`, `src/components/*`): keserentakan terhad untuk `month_package`, `generateFamilies`, `prepare`, `approveMany`, `hydrateReports`; cache fon PDF + muat selari logo/fon; indeks O(1) `Map`/`Set` + `useMemo`/`useDeferredValue` pada semua skrin & laporan.
- [x] Bukti setempat: `format:check`, `typecheck`, `lint`, `npm test` **17/17** (`174/174`), `build:pages`, `test:pages` **116/116**.

Skrin log masuk: Log masuk (kata laluan) · Akaun baharu (OTP) & buang nota kaki — 1 Disember 2026 (dideploy: commit `f61b71f`, Pages `#46640851532`):

- [x] `portal/main.tsx`, `src/app/globals.css`: 2 tab bersih **`Log masuk`** (e-mel + kata laluan) dan **`Akaun baharu`** (e-mel → kod OTP dengan `shouldCreateUser: true` + `verifyOtp`); buang teks nota kaki _"Hanya akaun berizin boleh melihat data…"_
- [x] Bukti setempat: `format:check`, `typecheck`, `lint`, `npm test` (17/17 fail), `build:pages`, `test:pages` **116/116**.

Pembetulan punca masih perlahan (bootstrap 1 RPC, pengecilan payload, cache tab & O(N²)) — 1 Disember 2026 (dideploy: commit `df582b6`, Pages `#46617850585`, migrasi 56 dipasang):

- [x] **Migrasi 56** (`supabase/migrations/202612010056_ultra_fast_bootstrap.sql`, `setup-all.sql` = 56 migrasi): 1 RPC `load_portal_bootstrap()` menggabungkan konteks + data dalam 1 permintaan, tapisan `load_portal_data` membuang sesi `scheduled` jauh ke hadapan / `cancelled` / `retracted` / jadual tidak diguna / `snapshot` laporan arkib >2 bulan (dimuat malas melalui `/api/report-snapshot`).
- [x] **Klien & startup** (`portal/main.tsx`, `portal/client.ts`, `src/lib/data.ts`): baiki bug muat berganda `SIGNED_IN`, logo tidak menyekat render (`resolveLogoUrl` di latar), cache tab `sessionStorage` (`aqr.portalCache.v1`, dipadam pada log keluar), dan hentikan muat semula penuh kali kedua oleh `extend_schedule`.
- [x] **CPU UI O(N²) → O(1)** (`src/components/app.tsx`, `src/lib/reporting.ts`): indeks `Map`/`WeakMap` dan `useMemo` bagi `invoiceTotals`, `invoiceBalanceMap`, `programsOf`, `guardianOf`, `billingKids`, `feesMemo`, `payStatsOf`, `recordedByClass`, `effectiveAllowance`, serta tapisan `allowances` ikut halaman.
- [x] Bukti setempat & deploy: `format:check`, `typecheck`, `lint`, `npm test` (17/17 fail, termasuk `load_portal_bootstrap()` PGlite), `build:pages`, `test:pages` **116/116**. Commit `df582b6`, AQR checks `#46617770009` & Pages `#46617850585` **success**, portal sebenar HTTP 200 (`assets/index-Cl7lMZgO.js`), Migrasi 56 dipasang di Supabase (1 Dis, "Success").

Pembersihan AI slop, permudahan UX Admin/Tutor, pembetulan bug & kadar Fardhu Ain Dewasa (Yuran RM20 / Elaun RM18) — 1 Disember 2026 (dideploy: commit `c926516`, Pages `#46613316923`, migrasi 55 dipasang):

- [x] Buang AI slop & butang tidak berguna: orbit hiasan, metrik pelangi 5 warna, kapsyen `RUANG ANDA`, ikon `Sparkles`, eyebrow berulang, jargon pembangun (`Template v1`, `RLS`), kad/butang Google Sheets yang gagal di GitHub Pages, kad legasi `Pelan yuran` & `Rekod bayaran`, alat mati `tools.tsx`, dan butang berganda `Pautkan penjaga`.
- [x] Mudahkan UX Admin & Tutor: sepanduk ringkas dengan pintasan pantas, kad `Perlu tindakan` boleh diklik, `Laporan` bertab (`Hantar kepada ibu bapa` | `Semak & lulus laporan` | `Excel & CSV` untuk admin; `Laporan kelas murid saya` | `Excel & CSV` untuk tutor), `Sejarah bayaran & resit` disatukan, `Kadar elaun` dilipat dalam `<details>`, `Maklumat akademi` terisi automatik, Parent Portal kekal utuh & baca sahaja.
- [x] Betulkan bug tersekat & rosak: `PortalErrorBoundary` elak skrin putih, kawalan `month`/`Tarikh kelas`/`Jam` kosong (tiada `RangeError`), `parseJson()` selamat dalam `mutate()`, pembersihan `pendingMove`/`sessionBlock` bila gagal, reset `extraOk` bila tukar murid, dan pengindeksan `Map`/`useMemo` (carian invois, `SessionEditor`, `ReadingRecord`, `tutorsScreen`, `buildReport` ikut tab).
- [x] Kadar **Fardhu Ain Dewasa** (30 minit): Yuran **RM20** (`2000`), Elaun **RM18** (`1800`) dalam `src/lib/core.ts` dan **Migrasi 55** (`supabase/migrations/202612010055_fardhu_ain_dewasa_rates.sql`, `setup-all.sql` = 55 migrasi), serta tapisan kadar yuran aktif dalam `financeScreen()`.
- [x] Bukti setempat & deploy: `format:check`, `typecheck`, `lint`, `npm test` (17/17 fail), `build:pages`, `build` (Next.js), `test:pages` **116/116** (desktop & mobile), 7 tangkapan skrin (`overflow: false`). Commit `c926516`, AQR checks `#46612865600` & Pages `#46613316923` **success**, portal sebenar HTTP 200 (`index-Dppk65IY.js` / `index-ChIMNMV_.css`), Migrasi 55 dipasang di Supabase (1 Dis, "Success").

Bacaan al-Quran (15 Okt): surah + muka surat wajib, ayat + juzuk pilihan — dideploy (`279651c`, Pages #38746070030 success).

Pembetulan rekod kelas + rekod bacaan gaya Tahfiz — 15 Oktober 2026:

- [x] Butang Edit kelas direkod: tatal ke editor + penanda "Sedang dibuka di atas"; mesej simpan dipaparkan di sebelah butang Simpan.
- [x] Kelas direkod lewat / hari lain: tarikh-jam yang diubah disimpan bersama kehadiran; migrasi 39 (`extend_backdated`, `create_session` hidupkan semula slot dipadam, `free_voided_slot` dalam `move_session`).
- [x] Rekod bacaan gaya SMAP: Juzuk (auto), Muka surat, Surah/Jilid, sejarah 3 terkini setiap perkara dengan Edit (tiada medan Status — rekod disimpan = selesai).
- [x] Program teori (KAFA, Bahasa Arab, Faraid, Tajwid, Tadabbur, Tarannum): tajuk/topik ditulis sendiri menggantikan kemahiran; masuk ulasan, sesi, laporan kemajuan dan PDF bulanan (migrasi 40).
- [x] Typecheck/lint/Prettier; `npm test` 124/124; `test:pages` 72/72; Pages/Next.js build; E2E 8/8.
- [x] Migrasi 39 dan 40 dipasang di Supabase sebenar dan disahkan (15 Okt).
- [x] Push dan deploy: commit `7be11e8`; AQR checks #38741932570 dan Pages #38741943641 success; laman sebenar HTTP 200 dengan aset baharu.

Push dan deploy — 13 Oktober 2026:

- [x] Commit UI `80fd127` dipush ke `main`; AQR checks [#38396303210](https://github.com/islamictutoronline/aqr-portal/actions/runs/38396303210) dan Pages [#38396313209](https://github.com/islamictutoronline/aqr-portal/actions/runs/38396313209) **success**.
- [x] [Portal sebenar](https://islamictutoronline.github.io/aqr-portal/) HTTP 200; CSS dan JavaScript tema bersama disahkan. Log masuk desktop/telefon tanpa ralat, telefon 390px tanpa limpahan, demo produksi kekal terkunci.
- [x] Tiada perubahan data/migrasi atau ujian semula Supabase berautentikasi. Catatan selepas deploy ialah dokumentasi sahaja (`[skip ci]`); aset terbitan kekal daripada `80fd127`.

Tema emerald semua tab — 13 Oktober 2026:

- [x] `portal-theme.css` menggantikan `dashboard.css`; kelas tema dikongsi oleh semua tab `App`. Sidebar, subtab, kad, jadual, borang/dialog, profil, program, sesi, laporan, kewangan, tetapan dan Parent Portal kini seragam emerald/mint/sage.
- [x] Sebelas halaman × empat lebar (320/390/768/1440px), 44 paparan tanpa limpahan dokumen atau ralat JavaScript. Jadual lejar elaun dalam “Lagi pilihan” kini skrol di dalam pembalut pada telefon. Borang, profil tutor, editor sesi dan peranan penjaga turut disemak.
- [x] Typecheck/lint/Prettier, binaan Pages/Next.js, Pages 68/68 dan E2E Next.js 8/8 lulus. Bukti rekaan `docs/evidence/portal-emerald-*.png` disimpan setempat. Parent Portal kekal baca sahaja; cetakan asal dikekalkan. Tiada perubahan data/cloud atau deploy.

Dashboard emerald cerah — 13 Oktober 2026 (arahan susulan dengan imej rujukan):

- [x] Tema gelap awal diganti dengan latar mint, sidebar putih, kad bulat berbayang lembut dan pelbagai tona emerald/sage/hijau muda. Hero mengekalkan identiti AQR. Perubahan CSS dashboard sahaja; fitur dan data asal dikekalkan.
- [x] Semakan 320/390/768/1024/1440px tanpa limpahan, dengan carian dan carta kelihatan; kad bertindan pada tablet. Menu telefon/Escape memulangkan fokus dengan betul.
- [x] Typecheck/lint/Prettier dan binaan Pages/Next.js lulus; Pages 68/68, E2E Next.js 8/8. Bukti rekaan terkini: `docs/evidence/dashboard-emerald-desktop.png` dan `docs/evidence/dashboard-emerald-mobile.png` (setempat, diabaikan Git). Tiada perubahan data/cloud, migrasi atau deploy.

Tema futuristik awal — 13 Oktober 2026 (diganti oleh tema emerald cerah):

- [x] Lapisan CSS dashboard sahaja: zamrud gelap, aksen cyan/emas, panel berlapis, grid dan orbit hiasan. Kandungan, pengiraan, handler dan akses sedia ada dikekalkan; Parent Portal dan cetakan menggunakan paparan asal.
- [x] Typecheck, lint, Prettier UI, binaan Pages/Next.js lulus; Pages 68/68 dan E2E Next.js 8/8. Dashboard 320/390/768/1440px tanpa limpahan; semakan visual desktop/telefon/tutor dan navigasi ke halaman lain lulus tanpa ralat JavaScript.
- [x] Pratonton rekaan disimpan dalam `docs/evidence/dashboard-futuristic-desktop.png` dan `docs/evidence/dashboard-futuristic-mobile.png` (setempat, diabaikan Git). Tiada perubahan data/cloud, migrasi, push atau deploy. Amaran bundle/import Vite sedia ada kekal.

Kemasan paparan — 12 Oktober 2026:

- [x] UI hijau/emas lebih seragam: kad, angka ringkasan, tipografi, tab, butang dan log masuk; ringkasan perhatian pentadbir dalam tiga ruang pada desktop.
- [x] Carian telefon, menu dengan latar boleh ditutup/Escape, perangkap fokus dan `inert` semasa tertutup; sasaran sentuh butang utama sekurang-kurangnya 44px.
- [x] Betulkan limpahan ringkasan kewangan, keluarga laporan dan bar navigasi pada telefon 320px. Semakan 7 halaman pada 320/390/768/1440px tanpa limpahan mendatar.
- [x] Typecheck, lint, build Pages dan Next.js lulus; ujian Pages 56/56, E2E Next.js 8/8. Semakan visual menggunakan fixture rekaan; Parent Portal kekal baca sahaja. Tiada perubahan pangkalan data/cloud atau deploy dalam sesi kemasan ini. Amaran saiz chunk Vite sedia ada masih muncul.
- [x] Arahan susulan “push dan deploy”: commit UI `5ecb3b6` dipush ke `main`; AQR checks #38223466508 dan Pages #38223480585 berjaya. Laman sebenar HTTP 200, CSS baharu disahkan, log masuk desktop/telefon tanpa ralat, demo terbitan terkunci. Tiada ujian sesi berautentikasi, perubahan data atau migrasi. Catatan selepas deploy hanya mengubah dokumentasi.

- [x] Periksa bahan rujukan: folder asal tiada kod, Node 24/npm 11 tersedia.
- [x] Semak dokumentasi rasmi Next.js, Supabase SSR, RLS dan Storage.
- [x] Skema berbilang organisasi, RLS, transaksi kewangan dan ujian PostgreSQL.
- [x] Kod OTP, lapisan akses server dan bootstrap pemilik; SMTP/akses cloud belum diuji.
- [x] Pengurusan akademik asas, sesi, kehadiran, penilaian tap dan portal ibu bapa.
- [x] Kadar berversi, pengiraan elaun, pengesahan, maker-checker dan pelarasan.
- [x] XLSX/CSV, cetak/PDF pelayar, kod OAuth/API Google dengan audit dan retry.
- [x] Import September peribadi: dry-run CSV/workbook sebenar; tiada apply cloud.
- [x] Typecheck, lint, unit/SQL/E2E, build dan dokumentasi batas sebenar.
- [x] Pusingan 2 (`docs/REQUIREMENTS_FINAL.md`): binaan statik GitHub Pages (Vite, `portal/` → `dist-pages/`), laporan bulanan diluluskan + PDF/ZIP, rekod penghantaran WhatsApp manual, permohonan tutor, tuntutan akses penjaga, Edge Function `aqr-admin`, migrasi 15–16.
- [x] Permudahan atas permintaan pengguna (10 Okt): menu 11 → 6 kumpulan dengan tab dalam halaman (laluan asal kekal), alat jarang guna dilipat di bawah "Lagi pilihan", label status lebih mudah; **peranan admin akademik + admin kewangan disatukan menjadi `admin`** (migrasi 17); demo dibuang daripada binaan terbitan (hanya dev/ujian); `docs/SETUP_SUPABASE.md`, `.env.local` kosong dan `npm run db:sql` untuk pemasangan sebenar.
- [x] Laporan Excel admin: status Bahasa Melayu (`statusLabels` kini dalam `src/lib/core.ts`), nama penyemak/pelulus menggantikan ID, label pilihan penilaian, lajur wang dipaparkan sebagai RM dua perpuluhan (data asas kekal integer sen). Contoh fiksyen dalam `contoh-laporan/` (diabaikan Git).
- [x] Sambungan 10 Okt (agen kedua): folder Vite dinamakan semula `pages/` → `portal/` kerana `next build` gagal (Next menganggap `pages/` sebagai Pages Router); 13 fail diformat Prettier (gaya sahaja).

Tiada `.env`, Supabase CLI atau Docker ditemui. Sambungan cloud belum disahkan. Data demo mesti rekaan dan tidak mengandungi murid daripada fail sumber.

## Hasil dan bukti setempat

| Arahan                                                    | Keputusan sebenar                                                                     |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `npm install` / lockfile                                  | Berjaya; versi dipin dalam package-lock.json                                          |
| `npm run typecheck`                                       | Lulus TypeScript strict                                                               |
| `npm run lint`                                            | Lulus tanpa amaran                                                                    |
| `npm test`                                                | **69/69 lulus**, 5 fail, termasuk 23 ujian PostgreSQL dengan semua 17 migrasi         |
| `npm run build`                                           | Lulus Next.js 16.4.0 App Router + proxy (selepas `pages/` → `portal/`)                |
| `npm run format:check`                                    | Lulus selepas Prettier pada 13 fail                                                   |
| `npm run build:pages`                                     | Lulus; amaran saiz chunk > 500 kB sahaja (workbook/fontkit/PDF)                       |
| `npm run test:pages`                                      | **8/8 lulus** (4 ujian × desktop/telefon) pada `dist-pages/` setempat                 |
| `npm run test:e2e`                                        | **8/8 lulus** pada desktop 1440px dan telefon 390px                                   |
| `npm audit`                                               | **0 vulnerabilities** pada semakan sesi ini                                           |
| Import CSV + workbook tanpa `--apply`                     | **72 / 92 / 56200 sen anggaran / 0 sen layak**; 1 kumpulan tarikh kabur               |
| Screenshot                                                | `docs/evidence/dashboard-desktop.png`, `dashboard-mobile.png`; kedua-duanya diperiksa |
| pgTAP pada Supabase / OTP / Storage HTTP / Google sebenar | **Belum dijalankan**: tiada sambungan/kredensial staging                              |

Ujian pelayar membuka kesemua 10 skrin modul tanpa ralat JavaScript atau overflow dokumen, kemudian menguji penerbitan penilaian tanpa menaip, ketidakhadiran, peranan keluarga dan fail XLSX/CSV sebenar. Ujian eksport turut meliputi 10,000 baris dan escaping formula. Ujian DB menggunakan PostgreSQL PGlite dengan skema Auth/Storage stub; ia menguji SQL/RLS, bukan keseluruhan platform Supabase.

## Jadual pelaksanaan

| Modul                                                         | Status                  | Batas / tindakan seterusnya                                                                               |
| ------------------------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------- |
| Asas, branding, locale, fon tempatan, UI telefon              | Dilaksanakan            | Semakan aksesibiliti formal penuh belum dibuat                                                            |
| Organisasi, pelajar, penjaga, pautan, tutor, kelas, kurikulum | Dilaksanakan sebahagian | Cipta/paut/tugas/arkib ada; suntingan umum dan branch scoping belum lengkap                               |
| RLS / data access / composite FK / audit                      | Dilaksanakan, diuji SQL | Jalankan semula di Supabase staging dengan pengguna sebenar                                               |
| OTP, jemputan pemilik, cookie, logout lokal                   | Kod dilaksanakan        | Konfigurasikan SMTP, URL dan matikan signup; uji tamat tempoh / refresh                                   |
| Sesi/jadual/penjana/pembatalan/jadual semula                  | Kod dilaksanakan        | Uji pengecualian dan pertindihan operasi di staging                                                       |
| Kehadiran & ulasan tap / draft / published                    | Dilaksanakan, diuji     | Template v1 digunakan; editor template berversi penuh dan koreksi selepas kunci payroll belum lengkap     |
| Milestone dan paparan unit penjaga                            | Dilaksanakan, diuji SQL | Perlu bukti kehadiran/unit sepadan; trend longitudinal belum lengkap                                      |
| Yuran, invois, bayaran, peruntukan, resit, pembalikan         | Dilaksanakan, diuji SQL | Tiada kadar yuran AQR dicipta; refund bank sebenar dan ageing lengkap belum ada                           |
| Pelan & invois bulanan idempotent                             | Dilaksanakan, diuji SQL | Per sesi/pakej masih melalui invois eksplisit; polisi lanjutan perlu ditetapkan                           |
| Kadar, snapshot, semakan, kelompok, payout, pelarasan         | Dilaksanakan, diuji SQL | Bayaran ialah catatan rujukan sebenar, bukan pemindahan bank automatik                                    |
| Bukti bayaran / logo                                          | Kod dilaksanakan        | Bucket private; server sniff saiz/MIME/bait; uji Storage API dan pengendalian orphan di staging           |
| 9 jenis laporan XLSX/CSV                                      | Dilaksanakan, diuji     | DTO sama pada pratonton/eksport, peranan demo juga diskop; penapis tutor/program lanjutan belum lengkap   |
| Google OAuth / tokens / create / RAW / retry / audit          | Kod dilaksanakan        | Owner/finance sahaja; tiada ujian akaun sebenar; update spreadsheet pilihan pengguna belum ada            |
| PDF                                                           | Sebahagian              | Cetak/Simpan PDF pelayar; bukan penjana PDF server                                                        |
| Import September                                              | Dry-run disahkan        | Opt-in apply ke staging sahaja; petakan 16 nama dan blok tanpa nama secara manual; jangan automatik bayar |
| WhatsApp tanpa e-mel                                          | Belum dilaksanakan      | Fallback OTP e-mel, seperti pilihan selamat dalam master prompt                                           |
| Revocation peranti lain / retention automatik / produksi      | Belum dilaksanakan      | Perlu konfigurasi operasi dan semakan staging                                                             |
| Logo AQR + Islamic Tutor Online (11 Okt)                      | Dilaksanakan, diuji     | PDF laporan/payslip/invois/resit, Excel setiap tab, UI & favicon; CSV teks sahaja (tiada imej)            |
| Kata laluan tutor (11 Okt)                                    | Dilaksanakan, diuji     | Kod e-mel hanya kali pertama/lupa; diuji setempat (demo), log masuk sebenar perlu disahkan pengguna       |

## Langkah berikut yang nyata

1. Konfigurasikan Supabase staging peribadi dan `.env.local` seperti README; jalankan migrasi serta bootstrap pemilik tanpa reset.
2. Jemput admin kewangan kedua, tutor dan dua penjaga ujian. Jalankan matriks akses terhadap HTTP Auth/Storage dan eksport sebenar.
3. Sahkan tarikh kadar, tetapkan yuran pusat sendiri, kemudian uji satu kitaran sesi → semak → lulus → payout, serta invois → bayaran separa → resit → pembalikan.
4. Sambungkan OAuth Google dengan akaun ujian dan uji kegagalan, revocation serta retry. Tiada URL kejayaan cloud diberikan tanpa pengakuan API.
5. Tutup baki modul yang disenaraikan di atas sebelum go-live. Tiada tuntutan bahawa sistem penuh telah dideploy atau bersedia produksi dibuat.

## Log deploy terkini

- 17 Okt 2026: deploy b850a78 (laporan kotak skrol/carian, hanya sesi selesai, skrip reset janaan); skrip peribadi penilaian rawak tutor Ahmad Muzzammil disediakan (di luar repo).
- 17 Okt 2026: migrasi 42 `202610170042_supplementary_invoices.sql` — jana yuran sesi boleh diulang; sesi selepas invois dibayar masuk invois tambahan (`sessions:<bulan>:<penjaga>:2`), tiada sesi dibilkan dua kali. Diuji PGlite + Pages demo; dipasang pengguna di Supabase; deploy 2eb7c06.
- 17 Okt 2026: migrasi 43 `202610170043_reset_tutor_password.sql` — admin reset kata laluan tutor (kata laluan sementara ditaip admin; tutor wajib tukar). Diuji PGlite + Pages demo.
- 17 Okt 2026: migrasi 44 `202610170044_tutor_sees_upcoming.sql` — tutor nampak murid sebaik didaftar walaupun tarikh mula akan datang (RLS baca). Diuji PGlite.
- 17 Okt 2026: migrasi 45 `202610170045_reading_surah_juz.sql` — surah & juzuk automatik daripada muka surat dalam label bacaan; senarai penjaga di profil tutor. Diuji PGlite + Pages demo.
- 17 Okt 2026: prestasi (tiada muat semula penuh pada setiap fokus; indeks id). Migrasi 46 `202610170046_multi_skill.sql` — penilaian pilihan berbilang + julat tahap penguasaan. Diuji PGlite + Pages demo.
- 17 Okt 2026: carian surah dengan cadangan; migrasi 47 `202610170047_last_ayah.sql` — ayat terakhir dibaca (pilihan) untuk Kelancaran/Tahsin.
- 17 Okt 2026: prestasi render (pemformat Intl dikongsi, indeks); migrasi 48 `202610170048_invoice_reset_fixes.sql` — invois tambahan tidak mengecaj semula sesi dibayar, reset kata laluan lebih ketat.
- 2 Nov 2026: buang hiasan "AI slop" daripada UI (gradient, bulatan bercahaya, tera air, label huruf besar, kad metrik pelbagai warna) dan daripada tiga slaid Panduan\_\*.pptx. Tiada perubahan fungsi atau pangkalan data.
- 2 Nov 2026: perubahan UI "AI slop" dibatalkan atas permintaan pengguna; pembetulan ujian bergantung tarikh dikekalkan.
- 2 Nov 2026: senarai kehadiran dan Rekod bacaan di skrin sesi ditapis ikut bulan dipilih (lalai bulan semasa). Migrasi 49 `202611020049_change_program.sql` — tutor/admin Tukar program (betulkan atau mulai tarikh, rekod lama kekal) dan Padam program tanpa memadam murid. Diuji PGlite + Pages demo; commit 11cf1da, migrasi 49 dipasang pengguna; deploy Pages belum dijalankan.
- 2 Nov 2026: tarikh akhir dibuang daripada mesej WhatsApp dokumen bulanan dan PDF invois ibu bapa (ibu bapa kadang-kadang bayar lewat); laporan Excel admin kekal. Cadangan bayaran separuh/lebih disimpan dalam AGENT_HANDOFF (belum dilaksana).
- 2 Nov 2026: deploy d4f9244 — [AQR checks #41450593978](https://github.com/islamictutoronline/aqr-portal/actions/runs/41450593978) + [AQR GitHub Pages #41450611123](https://github.com/islamictutoronline/aqr-portal/actions/runs/41450611123) success; laman sebenar HTTP 200, aset index-B4V1Bqaj.js mengandungi Tukar/Padam program, tapisan bulan, tanpa tarikh akhir dalam mesej.
- 19 Nov 2026: sesi dikira ikut bulan + butang Selesai bulan tutor. Migrasi 50 `202611190050_monthly_quota.sql` (kuota sesi sebulan, jadual `tutor_month_closures`, `mark_tutor_paid` disekat sebelum Selesai; sesi tambahan melebihi kuota selepas pengesahan tutor). `npm test` 152/152, `test:pages` 92/92, typecheck/lint/Prettier, binaan Pages + Next. Migrasi 50 dipasang pengguna; dideploy `63e7be5` — AQR checks #44527140098 + Pages #44527934511 success, laman sebenar HTTP 200 dengan aset baharu.
- 19 Nov 2026: rekod bulan dikunci selepas Selesai, admin Buka semula (ditolak jika elaun sudah dibayar), butang Selesai dibuka hari terakhir bulan. Migrasi 51 `202611190051_month_lock.sql`. `npm test` 154/154, `test:pages` 92/92. Migrasi 51 dipasang pengguna; dideploy `6386fce` — AQR checks #44531581972 + Pages #44532560691 success, laman sebenar HTTP 200.
- 20 Nov 2026: Yuran ikut keluarga — satu butang **Sudah bayar** (satu amaun keluarga + tarikh), lebihan jadi kredit bergilir antara anak, ansuran; sesi ganti terus kepada tutor (dibayar tetapi belum dilaksanakan, bar kedua amber); invois ikut penjaga. Migrasi 52. `npm test` 161/161, `test:pages` 98/98. Migrasi 52 dipasang pengguna; dideploy `056c4fa` — AQR checks #44689953692 + Pages #44690328406 success, laman sebenar HTTP 200.
- 21 Nov 2026: pembetulan borang Sudah bayar — admin menaip "RM72.00" ditolak; kini amaun nombor sahaja (72 / 72.50; RM dan koma ribu juga diterima), papan kekunci nombor, tulisan pudar = baki tanpa RM. Dideploy `f609235` — AQR checks #44853380132 + Pages #44853394874 success. Tiada migrasi.
- 21 Nov 2026: Sudah bayar pada telefon — koma perpuluhan, kod ralat dipaparkan, token diperbaharui dan dicuba semula; migrasi 53 (nama penjaga "-" → "Ibu/Bapa <murid>" termasuk tutor/murid baharu, fungsi bayaran tanpa jadual sementara). `npm test` 163/163, `test:pages` 98/98. Migrasi 53 dipasang; dideploy `7ee97b7` — AQR checks #44857838149 + Pages #44857854264 success.
- 22 Nov 2026: tekan nama murid = Rekod kelas baharu (tarikh sebenar, lalai hari ini); amaran jika tarikh sudah ada rekod (Ubah rekod itu / Tukar tarikh); jalur amber semasa mengubah rekod; rekod ditutup selepas simpan. `test:pages` 100/100, `npm test` 163/163. Tiada migrasi. Dideploy `2728e60` (Pages #45027440778).
- 22 Nov 2026: tutor — butang **Senarai (n)** pada kad murid (senarai kelas direkod tanpa membuka rekod) dan tab **Semua kelas bulan ini**; selepas Simpan kembali ke halaman asal. `test:pages` 104/104, `npm test` 163/163. Tiada migrasi. Dideploy `794cfc3` (Pages #45033423818).
- 24 Nov 2026: log masuk — ralat sambungan tidak lagi memaparkan borang pendaftaran tutor (skrin Cuba semula, cubaan semula automatik, mesej perlahan 15 s, kekal log masuk lalai); 2–3 sesi sehari (amaran ikut masa, Ya rekod kelas ke-N, Bilangan sesi berturut-turut). `test:pages` 110/110, `npm test` 163/163. Tiada migrasi. Dideploy `7a000c5` (Pages #45316121158).
- 1 Dis 2026: pemuatan data pantas — migrasi 54 (`load_portal_data` 1 RPC pariti RLS, 29 indeks hilang, `extend_schedule` berasaskan set); `loadData` 1 RPC + sandaran berfokus peranan (had serentak 8, cache logo); cache `getContext` dalam `portal/client.ts`; `extend_schedule` sekali sehari + memo malas `app.tsx` + indeks O(1) `billing.ts`/`monthly-quota.ts`. `npm test` 171/171, `test:pages` 110/110. Migrasi 54 dipasang; dideploy `8c43e43` (checks #46550269876, Pages #46550270323, aset `index-w7OuiiQs.js`).
- 1 Dis 2026: baiki kotak tick & teks `.extra-confirm` (reset `input[type='checkbox']` 20px + pembalutan teks dalam kotak) + notifikasi ikon mesej untuk admin apabila tutor menekan Selesai (lencana baharu + senarai tutor Selesai terus ke Elaun tutor; tersembunyi untuk tutor/penjaga). `test:pages` 114/114, `npm test` 171/171. Tiada migrasi; dideploy `27a2d75` (checks #46601041968, Pages #46601042930, aset `index-Dg7cpw6C.js` / `index-CQqdLRuL.css`).
- 9 Dis 2026: Sijil Khatam al-Quran untuk admin (Laporan → Sijil khatam): PDF A4 melintang matcha + pink, 3D blend, tandatangan Pengurus sahaja (localStorage), hadis Bukhari 5027. `npm test` 188/188, `test:pages` 122/122. Tiada migrasi. Dideploy `6fe9c59` (checks #48223035559, Pages #48223046754, aset `index-CR6EgK8Y.js`).
- 1 Jan 2027: Laporan → Hantar kepada ibu bapa — nama tutor yang belum tekan Selesai bulan itu dipaparkan merah (tag `Belum tekan Selesai`; tag hijau `Selesai ✓` jika sudah). `npm test` 188/188, `test:pages` 124/124. Tiada migrasi. Dideploy `6ff15ce` (checks #53088504540, Pages #53088516227, aset `index-C74V_VSF.js`).
- 1 Jan 2027: kad Utama "sedia dibayar" kini bulan dipilih sahaja & teli dengan Elaun tutor (+ bilangan belum tekan Selesai); muat semula data senyap semasa kembali ke tab / buka Utama atau Elaun (had 1 minit). `npm test` 188/188, `test:pages` 126/126. Tiada migrasi. Commit ecda435; checks 53105237575 ✓, Pages 53105246722 ✓, aset live `index-C_yfpb8P.js`.
- 2 Jan 2027: **Migrasi 60** kredit wang — lebihan bayaran keluarga yang tidak cukup untuk satu sesi dibawa ke hadapan (`payments.carry_in_sen`/`carry_out_sen`), tidak lagi ditolak; tag `Kredit wang` di Yuran keluarga. `npm test` 190/190, `test:pages` 126/126. Dideploy `276a9eb`+`e93614a` (Pages #53295519725, aset `index-D6ZnVDFC.js`). Migrasi 60 dipasang di Supabase (disemak: lajur wujud).
- 2 Jan 2027: **Migrasi 61** — butang Betulkan di Yuran keluarga: bayaran tersalah rekod dibalikkan (sejarah kekal) dan direkod semula / dibatalkan; kredit sesi daripada bayaran dibalikkan tidak dikira. `npm test` 192/192, `test:pages` 128/128. Dideploy `36ea567` (Pages #53310781804, aset `index-DSNDgooB.js`). Migrasi 61 dipasang di Supabase (disemak: RPC wujud).
- 2 Jan 2027: kunci bulan (localStorage); **Migrasi 62** Edit bayaran elaun tutor + kadar yuran/elaun; PDF Laporan & Invois kini ada penyata prabayar bagi keluarga yang semua sesinya ditampung kredit (13 keluarga Dis 2026). `npm test` 195/195, `test:pages` 132/132. Dideploy `44f9091`; Migrasi 62 dipasang di Supabase (disemak: RPC wujud).
- 2 Jan 2027: audit laporan Dis 2026 — Hantar kepada ibu bapa kini menandakan laporan **lapuk** (kelas dalam snapshot ≠ kelas direkod; sekat hantar, tekan Jana laporan + invois) dan laporan **tanpa kelas** (amaran). `npm test` 196/196, `test:pages` 132/132.
- 2 Jan 2027: butang **Jana semula semua laporan lapuk** di Hantar kepada ibu bapa + amaran "N keluarga ada laporan lapuk" di Utama → Perlu tindakan. `npm test` 196/196, `test:pages` 134/134.
- 2 Jan 2027: keputusan pengguna — sesi `scheduled` yang tertinggal diuruskan tutor sendiri; tiada pembatalan automatik semasa Selesai.
- 3 Jan 2027: peringatan tutor "N slot jadual lepas belum direkod" di Utama + tab Kehadiran "Slot belum direkod" (butang Rekod; tiada pembatalan automatik). `npm test` 199/199, `test:pages` 136/136.
