# Konteks serahan agen — AQR

Kemas kini: 2 Januari 2027 (Asia/Kuala_Lumpur). Fail ini ialah rekod keadaan kerja, bukan bukti sistem sudah sedia produksi. Semak keadaan fail dan perkhidmatan semasa sebelum menyambung.

## Betulkan bayaran yuran keluarga (Migrasi 61) — 2 Januari 2027 (dideploy: commit 36ea567, checks 53310730076 + Pages 53310781804 success, aset index-DSNDgooB.js; Migrasi 61 dipasang di Supabase oleh pengguna 2 Jan 2027)

- **Permintaan admin:** bahagian Yuran perlu boleh diedit semula kerana ada salah key-in (tangkapan skrin: Hana bt Mohd Nazman 17 sesi kredit).
- **Migrasi 61** (`supabase/migrations/202701020061_edit_family_payment.sql`, boleh dijalankan semula, `setup-all.sql` = 61 migrasi): `private.credit_live(payment_id)`; `session_invoice_for` dan `sessions_paid` ditampal di tempat supaya kredit sesi daripada bayaran bukan `verified` diabaikan; `private.family_payment_period(pid)` (daripada `idempotency_key` `family:YYYY-MM:` atau resit); `private.reverse_payment` kini membenarkan `admin` dan mengira semula invois bulan itu bagi bayaran keluarga; baharu `public.edit_family_payment(org,pid,amount_sen,paid_on)` — balikkan (sebab "Dibetulkan oleh admin: RM x → RM y" / "Dibatalkan oleh admin (salah rekod)", resit `void`) dan rekod semula melalui `record_family_payment` dalam satu transaksi; amaun null = batalkan sahaja.
- **Portal:** butang **Betulkan** di sebelah Sudah bayar (Kewangan → Yuran keluarga; hanya jika penjaga ada bayaran disahkan): pilih bayaran (12 terbaharu), amaun sebenar (kosong = batalkan), tarikh (kosong = kekal). `billing.ts` mengabaikan kredit sesi daripada bayaran tidak disahkan; `demoEditFamilyPayment` untuk demo; mutasi `edit_family_payment` (owner/admin).
- **Bukti setempat:** `format:check`, `typecheck`, `lint`, `npm test` **192/192** (PGlite: RM170 → RM10 menghapus 16 kredit dan sejarah kekal; batal memulihkan invois 2 sesi yang ditampung kredit), `test:pages` **128/128**.
- **Migrasi 61 dipasang** oleh pengguna (SQL Editor, 2 Jan 2027); semakan OpenAPI baca sahaja: `/rpc/edit_family_payment` wujud.

## Kredit wang bagi lebihan bayaran keluarga (Migrasi 60) — 2 Januari 2027 (dideploy: commit 276a9eb + e93614a, checks 53295519462 + Pages 53295519725 success, aset index-D6ZnVDFC.js; Migrasi 60 dipasang di Supabase oleh pengguna 2 Jan 2027)

- **Masalah (laporan admin, tangkapan skrin):** "Sudah bayar" keluarga baki RM60 dengan amaun RM64 ditolak: "Lebihan RM4.00 tidak cukup untuk satu sesi (harga sesi RM10.00)". Admin mahu bayaran tidak terikat kepada gandaan harga sesi; lebihan dibawa ke hadapan.
- **Migrasi 60** (`supabase/migrations/202701020060_family_money_credit.sql`, boleh dijalankan semula, `setup-all.sql` = 60 migrasi): lajur `payments.carry_in_sen` / `carry_out_sen` (lalai 0, semak ≥0); `private.family_money_credit(org,guardian)` = jumlah `carry_out_sen - carry_in_sen` bayaran `verified`; `private.record_family_payment` ditulis semula — dana = amaun + semua kredit wang; baki invois dahulu, kemudian kredit sesi bergilir, baki kurang daripada satu sesi → `carry_out_sen` (tiada lagi ralat; tiada harga sesi → semua jadi kredit wang). `amount_sen` null = baki − kredit wang. Resit/audit mencatat `carry_in_sen`/`carry_out_sen`. `load_portal_data` ditampal di tempat (`pg_get_functiondef` + `replace`) supaya objek bayaran memulangkan dua lajur itu.
- **Portal:** `familyMoneyCredit()` dalam `src/lib/billing.ts`; `demoFamilyPayment` meniru logik pelayan. Kewangan → Yuran keluarga: tag hijau `Kredit wang RM x`; borang Sudah bayar memaparkan kredit wang pada tajuk dan tulisan pudar = baki selepas kredit wang.
- **Bukti setempat:** `format:check`, `typecheck`, `lint`, `npm test` **190/190** (ujian PGlite baharu: RM25 bagi baki RM10 → 1 sesi kredit + RM5 kredit wang, bayaran RM5 seterusnya menghabiskannya; kosong = baki − kredit wang; `load_portal_data` memulangkan kredit wang), `test:pages` **126/126**.
- **Migrasi 60 dipasang** oleh pengguna melalui SQL Editor (2 Jan 2027); semakan REST baca sahaja: lajur `carry_in_sen`/`carry_out_sen` wujud (HTTP 200), belum ada bayaran dengan kredit wang. Nota CI: ujian Pages `assessment sections…` gagal sekali-sekala di GitHub (kedua-dua run 53294120906/53294546146); e93614a menunggu render sesi-14 sebelum kembali ke sesi-13. Sebelum Migrasi 60 dipasang, pelayan masih menolak amaun sedemikian; kod portal baharu serasi dengan skema lama.

## Teli kad "Perlu tindakan" ↔ Elaun tutor + muat semula senyap — 1 Januari 2027 (commit ecda435, dideploy; tiada migrasi)

- **Punca tidak teli:** kad Utama "N tutor sudah tekan Selesai & sedia dibayar" mengira `unpaidClosures` merentas **semua bulan** (label bulan dipilih), dan "dibayar" = ada rekod `paid` (bukan menampung elaun penuh seperti Elaun tutor). Data sebenar 1 Jan 2027 ~12:40 PTG: Dis 2026 — 33 tutor ada sesi selesai, 30 tekan Selesai, 3 belum (Fadhli Ananda, Taufiq Hidayat, Muhammad Hariz Hazmi), 0 bayaran Dis; + 1 rekod Selesai **Okt 2026** (Ahmad Muzzammil) tanpa bayaran Okt → kod lama memaparkan 31.
- **Punca "lambat":** admin tidak menerima tindakan tutor (Selesai/rekod sesi) sehingga halaman dimuat semula; tiada muat semula automatik. Taufiq merekod 18 sesi Dis pada 12:02–12:40 PTG 1 Jan.
- **Pembetulan (`src/components/app.tsx`):** `dashboard()` kira `monthPay` bagi bulan dipilih dengan takrif sama seperti lajur "Belum dibayar" Elaun tutor (pecah kepada sudah/belum Selesai; kad tunjuk "N tutor belum tekan Selesai"). `quietRefresh`: ambil `/api/data` semula apabila tab kembali aktif/fokus atau membuka Utama/Elaun, had sekali seminit, tidak dalam demo/semasa simpan/dialog. Senarai notifikasi kekal merentas bulan (sejarah).
- Butang "Elaun telah dibayar" (tindakan merekod bayaran) **tidak** ditukar — reka bentuk 11 Okt; boleh dinamakan semula jika pengguna mahu.
- Bukti setempat: `format:check`, `typecheck`, `lint`, `npm test` 188/188, `test:pages` 126/126 (ujian baharu `dashboard allowance card tallies with Elaun tutor for the selected month`).

## Laporan → Hantar kepada ibu bapa: tutor belum tekan Selesai ditanda merah — 1 Januari 2027 (dideploy: commit 6ff15ce, AQR checks 53088504540 + Pages run 53088516227 success, aset index-C74V_VSF.js; tiada migrasi)

- `src/components/guardian-delivery.tsx`: setiap kumpulan tutor disemak dengan `monthClosure(data, tutorId, month)` (`tutor_month_closures`). Belum Selesai → nama merah, jalur merah kiri (`.delivery-group.not-closed`) + tag `Belum tekan Selesai`; sudah Selesai → tag hijau `Selesai ✓`. Kumpulan "Tanpa tutor" tidak ditanda. Tujuan: admin kutip yuran hanya selepas laporan lengkap dan tutor tekan Selesai.
- `src/app/globals.css`: `.tag.danger`, gaya `.not-closed`.
- Bukti setempat: `format:check` kini bersih (baris lama `guardian-delivery.tsx` turut diformat), `npm test` 188/188, `test:pages` 124/124 (ujian baharu `delivery marks tutors who have not pressed Selesai in red`). Nota: cache pelayar Playwright pernah hilang — `npx playwright install chromium` jika semua ujian gagal 0 ms.

## Sijil Khatam al-Quran (admin) — 9 Disember 2026 (dideploy: commit 6fe9c59, AQR checks 48223035559 + Pages run 48223046754 success, aset index-CR6EgK8Y.js; tiada migrasi)

- **Lokasi:** Laporan → sub-tab **Sijil khatam** (owner/admin sahaja; tutor & penjaga tidak nampak). Komponen `src/components/certificate.tsx`, penjana PDF `src/lib/certificate.ts`.
- **Aliran:** pilih murid (nama + guru diisi daripada enrolmen → `class_tutors` → `staff_profiles`) atau taip manual; No. K/P, No. sijil, tarikh Hijrah (Umm al-Qura, boleh diubah) pilihan; pratonton iframe (atau pautan "Buka pratonton" jika `navigator.pdfViewerEnabled === false`, cth. Chrome Android); muat turun PDF A4 melintang. Sijil **tidak disimpan** dalam pangkalan data.
- **Penandatangan:** hanya Pengurus/CEO (lalai: Muhammad Farhan bin Wan Abdul Razak, Pengurus, Akademi Quran Ar-Riyadh (003265097-K) — atas arahan pengguna). Guru tidak menandatangani (nama guru hanya dalam ayat sijil). Imej tandatangan dimuat naik sekali dan disimpan dalam `localStorage` (`aqr.certificate.signatory.v1`) — **sengaja tidak dibundel dalam `public/`** supaya tandatangan tidak terdedah di laman awam. Fail lutsinar disediakan untuk pengguna di `~/Downloads/SIGNATURE AQR CEO (lutsinar).png` (di luar repo).
- **Reka bentuk:** palet matcha + pink sakura, cahaya lembut (elips lutsinar bertindan), teks "3D blend" berlapis (`blend3d`), reben Bezier diadun (`ribbon`), panji berbayang/bevel, meterai timbul, motif bintang khatam, hadis Sahih al-Bukhari no. 5027 (lafaz disahkan melalui Jami' al-Sunnah).
- **Fon baharu (OFL, `public/fonts/OFL-certificate.txt`):** Cinzel (ttf), Cormorant Garamond (woff Fontsource — fail TTF Google Fonts rosak dalam fontkit, jangan guna), Amiri (ttf).
- **Bukti setempat:** `typecheck`, `lint`, `npm test` 188/188 (termasuk `tests/unit/certificate.test.ts`), `test:pages` 122/122 (ujian baharu sijil desktop + mudah alih). `format:check` hanya gagal pada `guardian-delivery.tsx` yang sedia ada sebelum kerja ini.
- **Belum dibuat:** simpan rekod sijil dikeluarkan (jadual + nombor siri automatik), paparan sijil dalam Portal ibu bapa.

## Carian & paparan Tutor+Murid di Kewangan, penyelarasan laporan adik-beradik merentas tutor & notifikasi ke Laporan tutor spesifik — 2 Disember 2026 (tiada migrasi baharu)

Permintaan pengguna: (1) mudahkan pencarian dan bezakan murid bernama sama di Kewangan dengan memaparkan nama tutor + murid; (2) selarikan laporan adik-beradik merentas tutor supaya apabila abang (Tutor A) sudah dijana & dihantar, adik (Tutor B) terus bertanda sudah dijana & dihantar dan tidak dijana semula; (3) klik notifikasi tutor tekan Selesai masuk terus ke **Laporan → tutor yang spesifik**, bukan ke Kewangan.

- **Kewangan & Direktori murid (`src/components/app.tsx`)**:
  - `rel.tutorsByStudent` dinyahduplikasi; `matches(row)` menyokong carian berbilang perkataan merentas medan (cth. `"hariz luqman"` atau `"luqman hariz"`).
  - **Yuran keluarga**, **Butiran yuran ikut program**, **Invois & baki**, **Sejarah bayaran & resit**, **Direktori murid**, serta tajuk dialog **Sudah bayar** kini memaparkan nama tutor bersama murid dan menapis mengikut nama tutor, murid & penjaga.
- **Telikan laporan adik-beradik merentas tutor (`src/lib/delivery.ts`, `src/components/guardian-delivery.tsx`, `src/components/monthly-reports.tsx`, `src/app/globals.css`)**:
  - `familyBundles` mengira `sent = true` hanya apabila semua anak diluluskan + invois wujud + sekurang-kurangnya satu laporan keluarga itu ditanda dihantar/diterima penjaga.
  - Dalam **Hantar kepada ibu bapa**: keluarga adik-beradik merentas tutor memaparkan nota `Adik-beradik bersama … · sudah dijana & dihantar (tidak perlu jana semula)` + butang `Sudah dijana & dihantar ✓`, butang PDF tidak lagi `.primary`, dan **`Jana semua (tutor ini)`** melangkau keluarga yang sudah dihantar secara automatik.
  - Dalam **Semak & lulus laporan**: penandaan `sent`/`acknowledged` menyelarikan semua laporan adik-beradik diluluskan di bawah penjaga yang sama, kad murid memaparkan `DILULUSKAN · SUDAH DIHANTAR`, dan tajuk kumpulan tutor memaparkan kiraan `dihantar`.
- **Notifikasi Selesai → Laporan tutor spesifik (`src/components/app.tsx`, `src/components/guardian-delivery.tsx`, `src/components/monthly-reports.tsx`)**:
  - Klik mana-mana notifikasi dalam `#admin-notifications` menetapkan bulan notifikasi, membuka **`Laporan`** (`delivery`), serta membuka & menatal terus ke `<details data-tutor-id="…">` tutor yang berkenaan (dengan sorotan `.is-focused`); pautan kaki notifikasi ditukar kepada **Buka Laporan**.

## Penyelarasan elaun Tutor ↔ Admin (Migrasi 59) + Edit/Padam terus dalam Elaun saya — 1 Disember 2026 (dideploy: commit a84fe02, Pages run 46668642080, aset index-DW8_KKpV.js; Migrasi 59 dipasang di Supabase)

Aduan pengguna: selepas tutor menekan **Padam murid** dan mendaftar semula, elaun di Admin (2×) tidak selari dengan elaun di Tutor (1×). Punca sebenar: polisi RLS `academic_read` pada `public.attendance` (`core.sql:340`) dan `load_portal_data` (`Migrasi 56:186`) menapis `attendance` tutor dengan `can_student` / `v_students` (`enrollments.status = 'active'` sahaja) — jadi kehadiran murid yang sudah diarkibkan hilang daripada skrin tutor (`RM0`) tetapi masih dikira pada skrin admin (`RM18`).

- **Migrasi 59** (`supabase/migrations/202612010059_tutor_admin_allowance_tally.sql`, `setup-all.sql` = 59 migrasi): kemas kini polisi RLS `academic_read` pada `public.attendance` dan `private.load_portal_data` supaya tutor sentiasa membaca `attendance` bagi semua sesi yang dia sendiri ajar (`can_session(..., true)` / `session_id = any(v_write_sessions)`), memastikan kiraan **Elaun saya** (tutor) dan **Elaun tutor** (admin) sentiasa 100% selari.
- **UI** (`src/components/app.tsx`): tambah pautan **Edit** dan **Padam** (`void_session`, untuk sesi belum dikunci) terus pada jadual **Elaun saya** tutor (sama seperti Admin) bersama tanda **`Diarkib`** — apabila tutor atau admin menekan **Padam**, kehadiran & sesi terbatal serentak di kedua-dua belah.
- **Bukti setempat:** `npm run db:sql` (59 migrasi), `format:check`, `typecheck`, `lint`, `npm test` **17/17 (`177/177`)** termasuk ujian PGlite Migrasi 59 dalam `tests/integration/fast-load.test.ts`, `build:pages`, `test:pages` **118/118**.

## Ubah tempoh sesi (20 / 30 minit) & kadar Fardhu Ain Dewasa mulai Nov 2026 — 1 Disember 2026 (dideploy: commit 59b5f96 + b4c129b + 16bf1c6, Pages run 46666976368; Migrasi 57 & 58 dipasang di Supabase)

Permintaan pengguna: (1) tutor kadang-kadang tersalah pilih 20/30 minit semasa mendaftar/merekod kelas, jadi mahu tempoh 20/30 minit boleh diubah terus dalam paparan Edit sesi; (2) anjakkan kadar baharu **Fardhu Ain Dewasa** (Yuran RM20 / Elaun RM18) daripada `2026-12-01` kepada **`2026-11-01`** untuk semua tutor dan murid.

- **Migrasi 57** (`supabase/migrations/202612010057_edit_session_duration.sql`): memperluas `private.move_session` & `public.move_session` dengan parameter pilihan `new_minutes integer default null` (serasi panggilan 3 argumen lama; patuh pencetus kunci bulan `class_sessions_month_lock` kerana memeriksa `ends_at`, serta audit `MOVE`).
- **Migrasi 58** (`supabase/migrations/202612010058_fardhu_ain_dewasa_nov2026.sql`, `setup-all.sql` = 58 migrasi): menutup kadar lama `FARDHU_AIN_DEWASA` (30 minit) pada `2026-10-31` dan menganjakkan kadar aktif Yuran **RM20** / Elaun **RM18** kepada `effective_from = '2026-11-01'` (idempoten, tanpa pertindihan tarikh dan mengekalkan rekod Okt 2026).
- **UI & Mutasi** (`src/lib/mutations.ts`, `src/components/app.tsx`, `src/app/globals.css`): tambah medan **Tempoh sesi (`30 minit` / `20 minit`)** dalam `SessionEditor` (`.session-when`), papar tempoh pada tajuk kecil kad sesi dan jadual `Kelas telah dilaksanakan`, serta sokong simpan terus melalui **Simpan tempoh** / **Simpan tarikh, jam & tempoh** atau sekali gus ketika menekan **Simpan kehadiran / Simpan perubahan** (termasuk blok berturut-turut). Elaun tutor dan yuran ibu bapa dikira semula automatik daripada `ends_at - starts_at`. Tambah tanda **`Diarkib`** + pautan **Edit / Padam** terus dalam butiran **Elaun tutor**, selarikan bilangan sesi notifikasi **Selesai** dengan kiraan langsung sesi dibayar, dan perjelas amaran dialog `Padam murid` supaya tutor tidak padam & daftar semula.
- **Bukti setempat:** `npm run db:sql` (58 migrasi), `format:check`, `typecheck`, `lint`, `npm test` **17/17 (`176/176`)** termasuk ujian PGlite Migrasi 57 & 58 dalam `tests/integration/session-fixes.test.ts`, `build:pages`, `test:pages` **118/118** (desktop & mudah alih).

## Audit penuh anti-sekat, pembetulan bug & pecutan semua paparan — 1 Disember 2026 (dideploy: commit 3b80aaa, Pages run 46644313315, aset index-S2EBhKuS.js; tiada migrasi)

Permintaan pengguna: _"semak code sekali lagi, baiki jangan ada stuck dan bug- pastikan laju semua bahagian dan paparan"_.

- **Elak tersekat & bug (`portal/client.ts`, `portal/main.tsx`, `src/components/guardian-delivery.tsx`, `src/components/monthly-reports.tsx`, `src/components/app.tsx`)**:
  - Tambah had masa `25 s` (`timedFetch` + `AbortController`) pada klien Supabase supaya skrin muat / butang tidak boleh tergantung selama-lamanya bila talian mudah alih terputus.
  - Baiki ketidakpadanan `aqr.trusted` (`portal/client.ts` kini selari `!== 'no'` dengan `portal/main.tsx`) serta balut `localStorage`/`sessionStorage` dengan `try/catch` (selamat dalam mod peribadi Safari).
  - Tambah `try/catch/finally { setBusy(false) }` pada `verifyOtpCode` dan borang `request_tutor`, serta semakan JSON selamat pada `generateFamilies`, `MonthlyReports.save`, `invite`, `uploadProof`, dan `passwordCard`.
  - Apabila `bootstrapPortal` memulangkan `AccessPending`, cache tab dibersihkan terus (akaun dibatalkan/menunggu tidak tersekat pada data lama); semua muat semula `/api/data` dalam `staticTransport` kini menyegerakkan `aqr.portalCache.v1` secara automatik.
  - Baiki bug PDF bulan lama di `GuardianDelivery` (kunci fail kini `${month}:${gid}`), tambah kunci `busy` + `Promise.all` pada `Tandakan dihantar`, baiki bug closure `data` lapuk dalam `MonthlyReports.hydrateReports`, tambah tutup `Escape`/klik latar pada pratonton laporan, dan lindungi butang `downloadPayslip` / `Payslip semua tutor (ZIP)` dengan `busy` + pengendalian ralat.
- **Pecutan semua bahagian & paparan (`src/lib/mutations.ts`, `src/lib/student-reports.ts`, `src/lib/payslip.ts`, `src/lib/brand.ts`, `src/lib/reporting.ts`, `src/lib/delivery.ts`, `src/components/*`)**:
  - Jalankan kelompok RPC secara selari terhad (`month_package` had 5, `generateFamilies` had 4, `MonthlyReports.prepare`/`approveMany`/`hydrateReports` had 4–5) — mengelak rantaian puluhan permintaan bersiri yang kelihatan tersekat.
  - Cache fon PDF (`report-latin.woff`, `report-latin-bold.woff`) dalam memori serta muat fon + logo (`brand.ts`) secara selari (`Promise.all`) supaya janaan PDF & ZIP berganda jauh lebih pantas.
  - Indeks O(1) (`Map`/`Set`) dan `useMemo`/`useDeferredValue` penuh merentas `reporting.ts` (`buildReport`, `feeRows`), `delivery.ts` (`familyBundles`, `familiesByTutor`, `familyMessage`), `student-reports.ts` (`demoSnapshot`), `payslip.ts`, `tutor-reports.tsx`, `monthly-reports.tsx`, `guardian-delivery.tsx`, dan `app.tsx` (`tutorsScreen`, `calendarScreen`, `financeScreen`, `allowanceScreen`, `reportsScreen`, `parentScreen`, `SessionEditor`).
- **Bukti setempat:** `format:check`, `typecheck`, `lint`, `npm test` **17/17** (`174/174`), `build:pages`, `test:pages` **116/116** (desktop & mudah alih).

## Kemaskini skrin log masuk: Log masuk (kata laluan) · Akaun baharu (OTP) & buang nota kaki — 1 Disember 2026 (dideploy: commit f61b71f, Pages run 46640851532, aset index-oCG7UMK8.js; tiada migrasi)

Permintaan pengguna: buang tab OTP pada paparan log masuk (dahulu gagal untuk akaun baharu kerana `shouldCreateUser: false`), tukar tab kedua kepada **Akaun baharu → OTP** (`shouldCreateUser: true`), dan buang nota kaki _"Hanya akaun berizin boleh melihat data. Log keluar selepas menggunakan peranti berkongsi."_

- **`portal/main.tsx`, `src/app/globals.css`**: 2 tab bersih (`Log masuk` | `Akaun baharu`). `Log masuk` guna e-mel + kata laluan (lupa kata laluan rujuk admin AQR); `Akaun baharu` guna e-mel → **Hantar kod OTP** (`signInWithOtp` dengan `shouldCreateUser: true`) → kotak **Kod OTP daripada e-mel** (`verifyOtp({ type: 'email' })`). Teks nota kaki bawah dibuang.
- **`src/components/app.tsx`, `portal/client.ts`**: bersihkan ayat rujukan kod e-mel pada kad kata laluan.
- **Bukti setempat:** `format:check`, `typecheck`, `lint`, `npm test` (17/17 fail), `build:pages`, `test:pages` **116/116**.

## Pembetulan punca masih perlahan: bootstrap 1 RPC, pengecilan payload, cache tab & pembetulan O(N²) — 1 Disember 2026 (dideploy: commit df582b6, Pages run 46617850585, aset index-Cl7lMZgO.js; migrasi 56 dipasang)

Aduan pengguna: "semak bug kenapa masih slow" (selepas Migrasi 54). Enam punca sebenar ditemui dan dibaiki:

1. **Bug perlumbaan muat berganda (`portal/main.tsx`)**: ketika `getSession()` sedang berjalan, acara `SIGNED_IN` tiba semasa `pendingUser` masih kosong lalu menempah `.then(() => load())` tanpa menyemak semula `incomingUser !== lastUser` — menyebabkan skrin memuat dua kali berturut-turut. Dibaiki dengan semakan semula di dalam `.then()`.
2. **4–5 pusingan rangkaian berjujukan + logo menyekat render (`portal/main.tsx`, `portal/client.ts`, `src/lib/data.ts`)**: `getSession` → `staff_profiles` → `staff_memberships` → `load_portal_data` → `await createSignedUrl(logo)`. Disatukan kepada **1 RPC `public.load_portal_bootstrap()`** (Migrasi 56) yang memulangkan `{ ctx, data }` sekali gus (sandaran automatik ke `getContext + loadData` jika Migrasi 56 belum dipasang), dan `resolveLogoUrl` kini dijalankan di latar tanpa menyekat paparan.
3. **Payload `load_portal_data` terlalu besar (`supabase/migrations/202612010056_ultra_fast_bootstrap.sql`)**: sebelum ini ia memuat turun ribuan baris `class_sessions` `scheduled` kosong jauh ke hadapan (sehingga 2027), sesi `cancelled`/`rescheduled`, komen `retracted`, 5 jadual tidak diguna (`branches`, `fee_plans`, `fee_assignments`, `payment_evidence`, `private_import_batches`), dan `snapshot` JSON besar laporan bulanan lama (>2 bulan). Kini ditapis kepada rekod aktif sahaja; laporan arkib (>2 bulan) dimuat secara malas melalui `/api/report-snapshot?id=…` (`monthly-reports.tsx`, `guardian-delivery.tsx`).
4. **Muat semula penuh kali kedua selepas 1.5 s (`src/components/app.tsx`)**: `extend_schedule` tidak lagi mencetuskan `/api/data` penuh kerana senarai murid/rekod tutor sentiasa mencipta kelas pada tarikh sebenar (`create_session`).
5. **Tiada cache tab (`portal/main.tsx`, `src/components/app.tsx`)**: ditambah cache `sessionStorage` (`aqr.portalCache.v1` ikut `user.id`, dipadam pada log keluar) supaya muat semula dalam tab sama dipaparkan serta-merta sambil menyegar di latar.
6. **Imbasan CPU O(N²) pada setiap klik/ketukan papan kekunci (`src/components/app.tsx`, `src/lib/reporting.ts`)**: `invoiceTotals` (dahulu O(I × (P + A)) tidak dimemo pada setiap render), `programsOf`/`guardianOf`/`billingKids`, `feeRows`, `sessionPayStats` (dipanggil 2× setiap anak), `effectiveAllowance` (`class_rate_overrides`/`tutor_rate_overrides`), `recordedByClass` dan `allowances` (kini hanya dikira pada halaman berkaitan) semuanya diindeks ke `Map`/`WeakMap` O(1) dan dimemo.

- **Bukti setempat:** `npm run db:sql` (56 migrasi), `format:check`, `typecheck`, `lint`, `npm test` (17/17 fail termasuk ujian PGlite `load_portal_bootstrap()` dan tapisan RLS dalam `tests/integration/fast-load.test.ts` + `tests/unit/fast-load.test.ts`), `build:pages`, `test:pages` **116/116**.
- **Status:** commit `df582b6`; [AQR checks #46617770009](https://github.com/islamictutoronline/aqr-portal/actions/runs/46617770009) dan [AQR GitHub Pages #46617850585](https://github.com/islamictutoronline/aqr-portal/actions/runs/46617850585) **success**; portal sebenar HTTP 200 dengan aset `assets/index-Cl7lMZgO.js` (`load_portal_bootstrap`, `aqr.portalCache.v1`, `/api/report-snapshot`); **Migrasi 56 dipasang pengguna di Supabase (1 Dis, "Success")**. **Belum:** ujian beban sebenar (cth. 40 tutor serentak) pada pelayan Supabase sebenar.

## Pembersihan AI slop, permudahan UI/UX Admin & Tutor, pembetulan bug, dan kadar Fardhu Ain Dewasa (Yuran RM20 / Elaun RM18) — 1 Disember 2026 (dideploy: commit c926516, Pages run 46613316923, aset index-Dppk65IY.js / index-ChIMNMV_.css; migrasi 55 dipasang)

Permintaan pengguna: (1) buang semua AI slop dan butang yang tidak berguna bagi Admin dan Tutor; mudahkan paparan Admin & Tutor serta buang ciri berulang/memeningkan; selesaikan semua bug yang menyebabkan web tersekat/rosak; (2) tukar kadar **Fardhu Ain Dewasa** (30 minit) kepada Yuran **RM20** dan Elaun **RM18**, kemudian push dan deploy.

- **Pembersihan AI slop & butang tidak berguna (`src/app/portal-theme.css`, `src/app/globals.css`, `src/components/app.tsx`, `src/components/tools.tsx`, `src/components/guardian-delivery.tsx`, `src/components/monthly-reports.tsx`, `src/components/tutor-reports.tsx`)**:
  - Buang orbit hiasan (`welcome::before`), hero 224px terlalu tinggi, kad metrik 5 warna pastel pelangi (seragamkan kepada kad putih bersih bertema emerald), kapsyen `RUANG ANDA`, ikon `Sparkles` pada butang PDF/jana, eyebrow huruf besar (`HANTAR KEPADA IBU BAPA`, `LAPORAN BULANAN`, `LAPORAN KELAS`, `PRATONTON ULASAN IBU BAPA`), jargon pembangun (`Template v1`, `Mod operasi`, `Supabase · RLS`, nota audit anggaran), dan kotak arahan 3 langkah berulang.
  - Buang kad & butang lapuk/tidak berfungsi di GitHub Pages: kad **Google Sheets** + butang `Putuskan sambungan` yang sentiasa gagal di Pages (dalam `Tetapan` & `Laporan`), alat pentadbir `calendar` mati dan bil legasi dalam `tools.tsx` (`Tetapkan yuran murid`, `Jana invois YYYY-MM`, `Tolak bukti tidak sah`, kad `Logo` kosong di Pages), kad legasi `Pelan yuran` / `Tambah pelan` & `Rekod bayaran` / `Semak bayaran` dalam `Kewangan`, serta butang berganda `Pautkan penjaga` di profil murid (`Kemaskini penjaga` sudah mencukupi).
- **Permudahan UX Admin & Tutor**:
  - **Utama (`dashboard`)**: sepanduk emerald ringkas dengan pintasan pantas terus ke tugas harian (Admin: `Elaun tutor`, `Yuran keluarga`, `Laporan & WhatsApp`; Tutor: `+ Rekod kehadiran`, `Murid saya`), 4 metrik paling penting, kad **Perlu tindakan** yang boleh diklik terus ke halaman berkaitan (buang kad `"0 ulasan draf"`), dan carta **Aktiviti program** yang hanya memaparkan program aktif dengan skala betul (`maxProgramCount`).
  - **Laporan (`reports`)**: dipecahkan kepada tab bersih — Admin (`Hantar kepada ibu bapa` | `Semak & lulus laporan` | `Excel & CSV`) dan Tutor (`Laporan kelas murid saya` | `Excel & CSV`) supaya tidak lagi panjang bertimbun. `Sejarah eksport` hanya muncul jika ada rekod.
  - **Kewangan & Elaun**: `Bayaran & pengesahan` + `Resit disahkan` digabung menjadi satu kad **Sejarah bayaran & resit** (dengan pautan `Resit PDF` & `Pembalikan`); jadual panjang `Kadar elaun` dilipat dalam `<details>` (`Kadar elaun mengikut program`).
  - **Kurikulum (`Tetapan → Kurikulum`)**: butang `Program`, `Pilihan tap`, dan `Tambah unit` diletakkan terus di kepala kad (bukan tersorok di bawah `Lagi pilihan`).
  - **Tetapan**: paparan `Maklumat akademi` bersih (Nama akademi, Telefon/WhatsApp, Alamat, Zon masa & mata wang) dengan nilai sedia ada terisi automatik apabila klik `Kemaskini maklumat akademi`.
  - **Editor sesi tutor**: legend penilaian diringkaskan (buang ulangan `"boleh pilih lebih daripada satu"` 4×). Parent Portal kekal 100% utuh dan baca sahaja.
- **Pembetulan bug tersekat & rosak (`portal/main.tsx`, `src/components/app.tsx`)**:
  - Tambah `PortalErrorBoundary` di `portal/main.tsx` supaya ralat runtime tidak meninggalkan skrin putih kosong (papar kad pemulihan dengan butang `Muat semula portal`) + turunkan amaran sambungan perlahan 15 s → 8 s.
  - Kawalan tarikh/bulan kosong: `setMonth` menapis format `YYYY-MM` dan guna bulan semasa KL (bukan jatuh ke `'2026-10'` pada mod sebenar); `SessionEditor` menyemak `validDate`/`validTime` supaya mengosongkan tarikh/jam di Safari/iOS tidak melempar `RangeError: Invalid time value` atau merosakkan `classQuota`/`quotaUsed`.
  - `mutate()` menggunakan `parseJson()` selamat (ralat HTML 502/504 tidak lagi melempar `Unexpected token '<'`); `submitDialog()` membersihkan `pendingMove` & `sessionBlock` jika mutasi gagal; `SessionEditor` set semula `extraOk` apabila bertukar murid dalam kelas kumpulan.
  - Prestasi UI: `buildReport` hanya dikira pada tab `Excel & CSV` (atau penjaga); `previousReading`, `ReadingRecord`, `financeScreen` (carian invois) dan `tutorsScreen` diindeks/dimemo dengan `Map` & `Date.parse` bagi menghapuskan tersekat O(N²) ketika menaip.
- **Kadar Fardhu Ain Dewasa (`src/lib/core.ts`, `src/components/app.tsx`, `supabase/migrations/202612010055_fardhu_ain_dewasa_rates.sql`, `supabase/setup-all.sql`)**:
  - `rateReference` untuk `FARDHU_AIN_DEWASA` (30 minit) dikemas kini daripada RM13 (`1300`) → **RM18 (`1800`)**; `feeReference` kekal **RM20 (`2000`)**; `financeScreen()` menapis `program_fee_rates` aktif sahaja (`!effective_to || effective_to >= today`) supaya versi kadar lama tidak berulang dalam jadual.
  - **Migrasi 55** (`supabase/migrations/202612010055_fardhu_ain_dewasa_rates.sql`, idempotent, `setup-all.sql` = 55 migrasi): menutup kadar lama `FARDHU_AIN_DEWASA` pada `2026-11-30` dan menetapkan Yuran **RM20** + Elaun **RM18** mulai `2026-12-01` tanpa mengganggu rekod bulan lepas. Perlu dijalankan di Supabase SQL Editor untuk pangkalan data sebenar.
- **Bukti setempat:** `format:check`, `typecheck`, `lint`, `npm test` (17/17 fail, termasuk semakan kadar `FARDHU_AIN_DEWASA` + PGlite 55 migrasi), `build:pages`, `build` (Next.js 16.4.3 — amaran keselamatan Next.js sedia ada), `test:pages` **116/116**, dan 7 tangkapan skrin desktop & telefon 390px (`overflow: false`).
- **Status:** commit `c926516`; [AQR checks #46612865600](https://github.com/islamictutoronline/aqr-portal/actions/runs/46612865600) dan [AQR GitHub Pages #46613316923](https://github.com/islamictutoronline/aqr-portal/actions/runs/46613316923) **success**; portal sebenar HTTP 200 dengan aset `assets/index-Dppk65IY.js` dan `assets/index-ChIMNMV_.css`; **Migrasi 55 dipasang pengguna di Supabase (1 Dis, "Success")**. **Belum:** ujian sesi log masuk sebenar pada Supabase.

## Pembetulan kotak sesi tambahan + notifikasi mesej Selesai untuk admin — 1 Disember 2026 (dideploy: commit 27a2d75, Pages run 46601042930, aset index-Dg7cpw6C.js / index-CQqdLRuL.css; tiada migrasi)

Permintaan pengguna: (1) kotak tick dan tulisan pernyataan sesi tambahan (`.extra-confirm`) tidak masuk dalam kotak; (2) notifikasi ikon mesej kepada admin apabila tutor menekan **Selesai** di akhir bulan, dan apabila dibuka memaparkan senarai tutor yang sudah menekan Selesai.

- **Kotak `.extra-confirm`** (`src/app/globals.css`): puncanya peraturan global `input { width: 100%; min-height: 44px; padding: 10px 12px }` menolak teks `<span>` keluar ke kanan kotak. Ditambah reset global `input[type='checkbox']` (`20px × 20px`, `padding: 0`) dan gaya khusus `.extra-confirm` / `.extra-confirm input[type='checkbox']` / `.extra-confirm span` (`flex: 1; min-width: 0; overflow-wrap: break-word`).
- **Notifikasi admin (ikon mesej)** (`src/components/app.tsx`, `src/app/globals.css`): butang ikon `MessageSquare` (`.notif-button`) pada bar atas khusus untuk `owner`/`admin` (tersembunyi untuk tutor dan Parent Portal) dengan lencana merah bilangan `tutor_month_closures` baharu yang belum dilihat (`localStorage` `aqr.seenClosures`). Apabila dibuka, panel **Tutor tekan Selesai** memaparkan senarai semua rekod Selesai terkini dahulu (nama tutor, bulan, bilangan sesi, tarikh/masa ditekan, pil `Baharu` serta status `Belum dibayar` / `Sudah dibayar`); klik mana-mana baris menukar bulan dan membawa admin terus ke halaman **Elaun tutor**. Tiada migrasi DB diperlukan (`tutor_month_closures` sudah dimuatkan).
- **Bukti setempat:** `test:pages` **114/114** (ujian baharu: semakan `boundingBox` kotak tick + teks `.extra-confirm` berada sepenuhnya dalam kotak; aliran notifikasi mesej admin termasuk keadaan kosong, tutor tekan Selesai → lencana `1`, buka senarai → ke Elaun tutor, serta tersembunyi untuk tutor/penjaga), tangkapan skrin disemak secara visual, `npm test` 171/171, `typecheck`, `lint`, `format:check`, `build:pages`.
- **Status:** commit `6210a08` + `27a2d75` (ujian `boundingBox` atomik dalam satu frame); [AQR checks #46601041968](https://github.com/islamictutoronline/aqr-portal/actions/runs/46601041968) dan [AQR GitHub Pages #46601042930](https://github.com/islamictutoronline/aqr-portal/actions/runs/46601042930) **success**; laman sebenar HTTP 200 dengan aset `index-Dg7cpw6C.js` (`Notifikasi selesai tutor`) dan `index-CQqdLRuL.css` (`notif-panel`). **Belum:** ujian log masuk sebenar pada Supabase.

## Pemuatan data pantas (1 RPC + indeks DB + cache konteks + indeks memori) — 1 Disember 2026 (dideploy: commit 8c43e43, Pages run 46550270323, aset index-w7OuiiQs.js; migrasi 54 dipasang)

Aduan pengguna: pemuatan data sangat perlahan ("data loading sangat perlahan — semak dan selesaikan masalah").

Punca utama yang ditemui dalam kod dan skema:

1. **~48 permintaan HTTP PostgREST serentak pada setiap muat & setiap simpan** (`src/lib/data.ts`): `loadData` menembak 48 pertanyaan jadual serentak (termasuk jadual tidak dipakai serta 15–19 jadual yang sentiasa kosong oleh RLS bagi tutor/penjaga), memadatkan kolam sambungan PostgREST, menambah gelung paginasi 1,000 baris, dan memanggil `createSignedUrl` logo setiap kali.
2. **Penilaian fungsi RLS `SECURITY DEFINER` per baris + 29 indeks hilang**: fungsi seperti `can_session`, `can_student`, `has_role`, `tutor_reads_class` dipanggil berulang kali bagi setiap baris tanpa indeks pada lajur hubungan (`enrollments`, `class_tutors`, `class_sessions`, `attendance`, `invoice_items`, `payment_sessions`, dll.).
3. **Permintaan auth/profil berulang** (`portal/client.ts`, `portal/main.tsx`): `getContext()` membuat 3–5 permintaan berjujukan (`auth.getUser` → `staff_profiles` → `staff_memberships` / penjaga) pada setiap `/api/mutate` dan `/api/data` (menjadikan satu simpan kehadiran ~54 permintaan HTTP).
4. **Muat berganda pada permulaan daripada `extend_schedule`** (`src/components/app.tsx`): dijalankan setiap kali halaman dibuka tanpa had harian dan menggunakan gelung PL/pgSQL harian untuk setiap kelas; apabila 1 sesi dijana (cth. 1 haribulan baharu), ia memuat semula semua 48 jadual buat kali kedua.
5. **Pengiraan render O(N²)** (`src/components/app.tsx`, `src/lib/billing.ts`, `src/lib/monthly-quota.ts`): `buildReport` dan `allowanceRows` dijalankan walaupun di halaman lain; `quotaUsed`/`quotaCarry`/`studentCarry`/`sessionPayStats` mengimbas penuh `class_sessions`, `attendance` dan `invoices` serta memformat `klDay` bagi setiap murid pada setiap render.

Penyelesaian yang dilaksanakan:

- **Migrasi 54** `supabase/migrations/202612010054_fast_portal_load.sql` (`setup-all.sql` = 54 migrasi):
  - `private.load_portal_data(org)` / `public.load_portal_data(org)`: memuatkan semua data portal mengikut peranan (`owner`/`admin`, `tutor`, `guardian`) dalam **1 panggilan RPC JSONB**, menyelesaikan peranan dan set ID dibenarkan sekali sahaja dengan pariti penuh RLS.
  - 29 indeks `CREATE INDEX IF NOT EXISTS` pada lajur hubungan/carian utama.
  - `private.extend_schedule(org)` ditulis semula berasaskan set (1 penyataan SQL) dan melangkau kelas fleksibel.
- **`src/lib/data.ts`**: memanggil `load_portal_data` dahulu (1 permintaan); jika migrasi 54 belum dipasang (`PGRST202`), beralih automatik ke sandaran pantas yang melangkau jadual tidak diguna dan jadual tiada akses mengikut `role`, mengehadkan keserentakan kepada 8, serta mencache URL bertandatangan logo selama 45 minit.
- **`portal/client.ts` & `portal/main.tsx`**: cache `getContext` dalam memori tab mengikut `user.id` (dibersihkan pada `SIGNED_OUT`, tukar kata laluan, atau cuba semula token), dan menggunakan `session.user` daripada `getSession()` tanpa pusingan `auth.getUser()` berulang.
- **`src/components/app.tsx`**: `extend_schedule` dihadkan sekali sehari per peranan+staf (`localStorage`) dan ditangguhkan 1.5 s; `report` hanya dikira pada tab `reports`; `allowances` dilangkau bagi penjaga; `monthlySessions` dimemo.
- **`src/lib/billing.ts` & `src/lib/monthly-quota.ts`**: pengindeksan O(1) menggunakan `WeakMap<Dataset, Index>` dengan semakan cap panjang tatasusunan + pemecahan rujukan pada mutasi demo, serta memo `studentCarry`.
- **Bukti setempat:** `npm test` **171/171** (baharu: `tests/integration/fast-load.test.ts` 5 ujian PGlite mengesahkan pariti 100% RLS semua 48 jadual bagi `owner`/`tutor`/`guardian`, penolakan 42501 orang luar dan `extend_schedule`; `tests/unit/fast-load.test.ts` 3 ujian RPC/sandaran/cache), `test:pages` **110/110**, `typecheck`, `lint`, `format:check`, `build:pages`, `build` (Next.js).
- **Status:** migrasi 54 dipasang pengguna di Supabase (1 Dis, "Success"); commit `8c43e43`; [AQR checks #46550269876](https://github.com/islamictutoronline/aqr-portal/actions/runs/46550269876) dan [AQR GitHub Pages #46550270323](https://github.com/islamictutoronline/aqr-portal/actions/runs/46550270323) **success**; laman sebenar HTTP 200 dengan aset `index-w7OuiiQs.js` mengandungi `load_portal_data`. **Belum:** ujian masa muat sebenar dengan log masuk pada Supabase/peranti pengguna.

## Log masuk iPad dan 2–3 sesi sehari — 24 November 2026 (dideploy: commit 7a000c5, Pages run 45316121158, aset index-wcMP9ENQ.js; tiada migrasi)

Aduan pengguna (pemilik): log masuk iPad ~10 minit, kadang-kadang OTP, kemudian borang "Nama penuh" seperti pendaftaran tutor. Punca dalam kod: (1) `getContext` mengabaikan ralat pertanyaan `staff_profiles`/`staff_memberships` → dianggap bukan staf → borang pendaftaran tutor; (2) selepas OTP, `signed` = true semasa data masih dimuat → borang pendaftaran tutor dipaparkan sepanjang pemuatan; (3) "Kekalkan log masuk" tidak ditanda secara lalai → sessionStorage → OTP semula setiap kali tab Safari ditutup. Log Supabase sebenar tidak disemak.

- `portal/client.ts`: ralat pertanyaan profil/keahlian/penjaga dilempar sebagai ralat sambungan; `AccessPending` hanya apabila benar-benar tiada staf aktif dan tiada penjaga.
- `portal/main.tsx`: skrin muat "Memuatkan akaun dan data akademi…" semasa memuat (bukan borang); cubaan semula automatik sekali selepas `refreshSession`; skrin **Akaun belum dapat dimuatkan** (Cuba semula / Log keluar) untuk ralat sambungan; mesej "Sambungan agak perlahan" + Cuba semula selepas 15 s; "Kekalkan log masuk" ditanda secara lalai (`aqr.trusted !== 'no'`).
- Disahkan dengan pelayan Vite + Supabase palsu (laluan Playwright): ralat 503 → skrin Cuba semula (tiada borang pendaftaran, refresh dicuba sekali); 20 s lambat → skrin muat + mesej perlahan; pengguna tanpa staf/penjaga → borang pendaftaran tutor kekal. Belum diuji pada Supabase/iPad sebenar.

2–3 sesi sehari (permintaan pelajar/ibu bapa):

- Borang **Rekod kelas baharu**: medan **Bilangan sesi** (1 / 2 / 3 berturut-turut). `after` mencipta sesi seterusnya (mula + k × tempoh); `sessionBlock` menyimpan masa mula blok; editor sesi pertama menerima `linked` dan memaparkan `.block-banner`; Simpan merekod kehadiran/penilaian yang sama untuk setiap sesi blok; sesi melebihi kuota ditanda `extra_session` selepas pengesahan ("Blok N sesi ini menjadikan …").
- `Dialog.check` kini ikut tarikh **dan** masa: masa bertindih = amaran keras (Ubah rekod itu / Tukar tarikh/jam); hari sama masa lain = amaran lembut "Ini kelas ke-N hari ini?" dengan butang **Ya, rekod kelas ke-N** (`DialogWarning.proceedLabel`, `submitDialog`).
- Pangkalan data sudah membenarkan beberapa sesi sehari; tiada migrasi.
- Bukti: `test:pages` 110/110 (baharu: kelas ke-2 hari sama / masa bertindih; blok 3 sesi dalam kuota ganti; blok melebihi kuota → Tambahan), `npm test` 163/163, typecheck/lint/Prettier, binaan Pages.

## Senarai kelas tutor tanpa membuka rekod — 22 November 2026 (dideploy: commit 794cfc3, Pages run 45033423818, aset index-DwNjlzE_.js; tiada migrasi)

Permintaan pengguna: tutor tidak boleh melihat senarai kelas yang sudah direkod kecuali selepas membuka satu rekod. Keputusan: buat kedua-dua cadangan.

- Kad murid (`.student-card`): kawasan utama dan butang **+ Rekod kelas baharu** = borang rekod baharu; butang **Senarai (n)** (n = sesi `completed` bulan dipilih) membuka `#/calendar/<class_id>`.
- Halaman senarai `calendar/<class_id>`: tajuk nama murid + nama kelas, `sessionHistory(cid, currentId?, action?)` (dahulu menerima baris sesi) dengan butang Rekod kelas baharu; lihat sahaja, ubah melalui Edit.
- Tab tutor **Rekod kehadiran | Semua kelas bulan ini (n)** (`calendar/semua`): semua kelas direkod bulan itu (Tarikh, Masa, nama murid + kelas, kehadiran; kelas kumpulan "Hadir 2 · Tidak hadir 1"), Lihat / Edit; carian aktif.
- `tutorBack`: `go()` mengingati halaman `calendar…` sebelum membuka sesi; `onSaved` kembali ke situ (senarai murid, senarai kelas atau Semua kelas).
- Bukti: `test:pages` 104/104 (baharu: Senarai tanpa dialog/editor, Edit → Simpan kembali ke senarai; tab Semua kelas), `npm test` 163/163, typecheck/lint/Prettier, binaan Pages. Tiada migrasi.

## Rekod kelas ikut tarikh sebenar; rekod ditutup selepas simpan — 22 November 2026 (dideploy: commit 2728e60, Pages run 45027440778, aset index-CX6VDDzq.js; tiada migrasi)

Komen tutor: kadang-kadang perlu tekan "Tambah rekod sesi", kadang-kadang paparan luar; paparan luar kadang-kadang mengubah rekod lama. Punca: `bestSession` membuka sendiri sesi hari ini (termasuk yang sudah direkod), sesi seterusnya ikut jadual (tarikh salah jika kelas dibuat awal) atau kelas terakhir yang direkod (ditimpa). Keputusan pengguna: ikut cadangan; selepas Simpan rekod ditutup, bukan kekal terbuka.

- `bestSession` dibuang. Tekan nama murid = borang **Rekod kelas baharu** (`addSessionFor`: tarikh lalai hari ini, jam ikut jadual). Butang dalam editor dinamakan **Rekod kelas baharu**.
- `Dialog.check`: jika tarikh dipilih sudah ada rekod (sesi berkehadiran), panel amaran "Sudah ada rekod kelas pada … Ubah rekod itu, atau tukar tarikh kelas." dengan butang **Ubah rekod itu** / **Tukar tarikh**; Simpan tidak aktif selagi amaran dipaparkan.
- Editor: jalur amber `.editing-banner` apabila mengubah rekod yang sudah disimpan (tidak dipaparkan jika dikunci). `onSaved`: selepas murid terakhir disimpan, tutor kembali ke senarai murid (kelas individu = terus ditutup; kelas berkumpulan beralih ke murid seterusnya dahulu).
- Bukti: `test:pages` 100/100 (pembantu ujian `newClassRecord`/`openRecorded`; baharu: amaran tarikh berekod + Tukar tarikh; kelas individu ditutup selepas simpan dan tekan semula = rekod baharu), `npm test` 163/163, typecheck/lint/Prettier, binaan Pages. Tiada migrasi.
- **Belum:** commit/push/deploy (pratonton dahulu).

## Pembetulan Sudah bayar pada telefon + nama penjaga "-" — 21 November 2026 (dideploy `7ee97b7`)

Laporan pengguna: (1) "RM72.00" ditolak; (2) pada telefon "Rekod tidak dapat disimpan. Semak kelayakan…" walaupun di web berjaya; (3) borang memaparkan penjaga "-" (tutor tidak tahu nama ibu bapa); minta pastikan tidak berulang bagi tutor/murid baharu. Diagnostik SQL (rollback) membuktikan `record_family_payment` berjaya di pangkalan data untuk keluarga itu; API mengenali fungsi (anon → 42501).

- `integerSen`: terima "72", "72.50", "RM72", "1,200.50" dan koma perpuluhan telefon "128,00" (= RM128, bukan RM12,800). Medan amaun jenis `money` (papan kekunci nombor), tulisan pudar = baki tanpa RM (dideploy `f609235` kecuali koma perpuluhan).
- `executeMutation`: ralat bukan P0001 memaparkan `(kod …)` dan membawa `code`; `portal/client.ts` memperbaharui token (`refreshSession`) dan mencuba sekali lagi untuk PGRST301/PGRST303/42501 (tab telefon di latar belakang menghantar token tamat — punca paling mungkin; belum disahkan dengan kod ralat sebenar).
- **Migrasi 53** `202611210053_guardian_placeholder_names.sql`: `private.placeholder_name`; pencetus `student_guardians_default_name` (penjaga bil bernama "-"/kosong/"Tiada" → "Ibu/Bapa <murid>") dan `guardians_keep_name` (nama sebenar tidak ditimpa); data sedia ada dibetulkan; `record_family_payment` ditulis semula tanpa jadual sementara (jsonb), logik sama.
- `vitest.config.ts` `hookTimeout: 60000` (mesin sibuk — Parallels — menyebabkan persediaan PGlite 53 migrasi > 10 s).
- Bukti: `npm test` 163/163 (baharu `tests/integration/guardian-names.test.ts`: daftar/kemas kini, tutor baharu + murid baharu + adik-beradik), `test:pages` 98/98, typecheck/lint/Prettier, binaan Pages, `setup-all.sql` = 53 migrasi.
- **Status:** **migrasi 53 dipasang pengguna** (21 Nov, "Success"); commit `7ee97b7`; [AQR checks #44857838149](https://github.com/islamictutoronline/aqr-portal/actions/runs/44857838149) dan [AQR GitHub Pages #44857854264](https://github.com/islamictutoronline/aqr-portal/actions/runs/44857854264) **success**; aset `index-BuDpZyJ2.js` mengandungi cuba semula token dan kod ralat. **Belum:** pengguna menguji semula Sudah bayar pada telefon (kod ralat akan dipaparkan jika masih gagal).

## Sudah bayar ikut amaun, kredit sesi, sesi ganti terus kepada tutor — 20 November 2026 (dideploy `056c4fa`)

Arahan pengguna (beberapa pusingan): butang admin terlalu banyak; ibu bapa bayar dengan cara berbeza (ikut invois hujung bulan, bayar awal bulan, separuh-separuh); istilah **kredit** (bukan prabayar); admin tekan **Sudah bayar** dan **masukkan amaun dibayar**; sistem terus menjana sesi ganti kepada tutor jika sesi yang dibayar belum dilaksanakan; dua bar berasingan (sesi bulan semasa + **Sesi ganti**, tanpa perkataan "sudah dibayar"). Pengguna minta pratonton sebelum push.

- **Migrasi 52** `202611200052_session_payments.sql`: `session_credits` (kredit sesi, `class_id` = kelas utama), `session_credit_uses` (murid × bulan, dikira semula setiap jana), `payment_sessions` (sesi + `amount_sen` bagi setiap bayaran/invois/anak); RLS admin atau penjaga sendiri. `private.session_invoice_for` (logik migrasi 48 + tolakan kredit bulan ≤ bulan invois); `generate_session_invoices` (semua) dan `generate_guardian_invoice` (seorang; dipakai "Jana & sediakan PDF" keluarga). **`record_family_payment(org,period,guardian,paid_on,amount_sen,method,ref)`** — satu amaun keluarga (null = baki penuh; borang hanya Amaun + Tarikh, kaedah lalai pindahan bank): jana semula invois penjaga, lunaskan baki invois tertua dahulu (anak ikut nama; ansuran: sesi dibayar = sesi penuh dilunaskan), lebihan → kredit sesi **bergilir** antara anak ikut harga sesi kelas utama (baki kurang daripada satu sesi ditolak). Pembantu: `primary_class`, `class_fee`, `child_invoice_paid` (invois dibayar penuh tanpa baris sesi = semua sesi dibayar). **Sesi ganti**: `sessions_paid` (sesi bayaran invois bulan itu + kredit dibeli bulan itu), `sessions_held`, `student_carry` = ganti lepas + dibayar − direkod, rekursif mulai bulan **November 2026**; `quota_carry` hanya kelas individu yang menjadi kelas utama; `class_quota` = `base_quota` + ganti. Bayar ikut invois hujung bulan → tiada ganti.
- **Aplikasi:** `src/lib/billing.ts` (cermin DB: `childInvoicePaid`, `childOwed`, `sessionPayStats`, `sessionsPaid/Held`, `studentCarry`, `primaryClass`, `classFee`, `demoSessionInvoices`, `demoFamilyPayment`). Yuran: kad **Yuran keluarga** — satu baris setiap penjaga, kotak setiap anak (Direkod/Dibayar/Belum dibayar/Kredit), baki (invois atau sesi belum dibayar × harga), satu butang **Sudah bayar** (borang ringkas: "Amaun diterima (RM)" + tarikh; kosong = baki penuh); **Jana semua invois** kekal; butiran yuran, kadar, senarai invois (Cipta invois, "Yuran telah dibayar" untuk invois manual → `mark_invoice_paid`), bukti, pelan dan resit dilipat dalam **Lagi pilihan**. Parent Portal: kad "Sesi dibayar". Tutor: `QuotaBar` = dua bar (bulan semasa; **Sesi ganti** amber hanya jika ada), pil Ganti dalam senarai kelas. Demo: Murid Contoh 12 (kelas individu, kini dipegang Tutor Contoh 1) ada 2 sesi kredit September → 2 sesi ganti Oktober; `organizations.quota_carry_from='2026-09'`.
- **Bukti:** `npm test` 161/161 (`tests/integration/session-payments.test.ts` 7 ujian: invois penjaga, bayar lebih → kredit, ansuran, lebihan tidak cukup sesi ditolak, bayar awal, kredit adik-beradik bergilir, ganti vs bayar ikut invois), `test:pages` 98/98, typecheck/lint/Prettier, binaan Pages, `setup-all.sql` = 52 migrasi.
- **Status:** commit `056c4fa`; [AQR checks #44689953692](https://github.com/islamictutoronline/aqr-portal/actions/runs/44689953692) dan [AQR GitHub Pages #44690328406](https://github.com/islamictutoronline/aqr-portal/actions/runs/44690328406) **success**. **Migrasi 52 dipasang pengguna** (20 Nov, "Success") sebelum deploy. Laman sebenar HTTP 200, aset `index-CKcN21id.js` mengandungi Yuran keluarga, Sudah bayar, Amaun diterima, Sesi ganti. **Belum:** diuji dengan log masuk admin/tutor sebenar. Had: murid dengan dua program — kredit/ganti pada kelas utama sahaja; kiraan ganti bergantung pada bayaran direkod.

## Kunci rekod selepas Selesai + Buka semula admin — 19 November 2026 (dideploy `6386fce`)

Arahan pengguna: rekod yang masih boleh diubah selepas Selesai menyukarkan admin membuat bayaran. Keputusan: kunci rekod bulan itu selepas Selesai; admin **Buka semula** jika perlu pembetulan; butang Selesai dibuka pada **hari terakhir bulan** dan masih boleh ditekan pada bulan berikutnya (tiada tarikh akhir).

- **Migrasi 51** `202611190051_month_lock.sql`: `private.month_closed`; pencetus `attendance_month_lock` (insert/update/delete kehadiran pada sesi bulan yang Selesai bagi tutor sesi itu ditolak) dan `class_sessions_month_lock` (sesi yang sudah direkod tidak boleh dialih/dibatal/dipindah/dipadam keluar atau masuk ke bulan yang Selesai; sesi berjadual tanpa kehadiran tidak terjejas). Dikecualikan apabila `auth.uid()` kosong (SQL Editor/penyelenggaraan). `reopen_tutor_month(org,staff_id,period)` (pemilik/admin; ditolak jika ada `tutor_month_payments` berstatus `paid` — batalkan rekod bayaran dahulu; audit `REOPEN_MONTH`). `close_tutor_month` kini dibuka pada hari terakhir bulan.
- **Aplikasi:** `sessionLocked()` dalam `monthly-quota.ts`; editor sesi baca sahaja + nota merah apabila bulan dikunci; butang Padam disembunyikan; kad Selesai "Dikunci · Selesai <tarikh>"; Elaun → Butiran tutor: baris "Selesai <bulan>: Dikunci · ditekan …" + butang **Buka semula** (disekat jika elaun sudah dibayar). Operasi `reopen_month`. Demo: kunci yang sama ditiru; fixture demo kini tanpa Selesai (ujian bayaran menekan Selesai sebagai Tutor Contoh 1 dahulu, `tutorClosesMonth`).
- `remove-tutor-data.sql`: `tutor_month_closures` dipadam sebelum kehadiran.
- **Bukti:** `npm test` 154/154 (ujian kunci/Buka semula + hari terakhir bulan), `test:pages` 92/92, typecheck/lint/Prettier, binaan Pages, `setup-all.sql` = 51 migrasi. Gambar panduan `Panduan_Selesai_Bulan/` dijana semula.
- **Status:** commit `6386fce`; [AQR checks #44531581972](https://github.com/islamictutoronline/aqr-portal/actions/runs/44531581972) dan [AQR GitHub Pages #44532560691](https://github.com/islamictutoronline/aqr-portal/actions/runs/44532560691) **success**. **Migrasi 51 dipasang pengguna** (19 Nov) sebelum deploy. Laman sebenar HTTP 200, aset `index-Mgygx1xp.js` mengandungi Buka semula, `reopen_month`, kunci rekod. **Belum:** diuji dengan log masuk tutor/admin sebenar.

## Sesi dikira ikut bulan + butang Selesai bulan — 19 November 2026 (dideploy `63e7be5`)

Arahan pengguna: sesi dikira ikut bulan, bukan minggu (dulu 1×seminggu kadang-kadang jadi 5 sesi); "tutor tanda 4 sesi, fix 4 sesi sahaja"; bar kemajuan bawah sesi murid; tutor wajib tekan **Selesai** di akhir bulan dan hanya dibayar ikut sesi yang direkod bulan itu. Keputusan pengguna (soalan pilihan): satu butang Selesai sebulan untuk semua murid; rekod **tidak dikunci** selepas Selesai; elaun **tidak boleh dibayar** sebelum Selesai; yuran ibu bapa ikut sesi direkod dengan had N.

- **Migrasi 50** `202611190050_monthly_quota.sql`: `classes.sessions_per_month` (1–31; kelas sedia ada diisi 4 × slot mingguan aktif). `private.class_quota`/`quota_used`/`quota_check`; pencetus `attendance_monthly_quota` (rekod Hadir/Lewat/Ganti/Tidak hadir baharu atau daripada Cuti bermaklum ditolak jika kuota bulan sesi penuh; simpan semula rekod sedia ada dibenarkan; Cuti bermaklum tidak dikira) dan `class_sessions_monthly_quota` (alih kelas direkod ke bulan lain). `set_class_quota(org,cid,n)` (tutor kelas atau pemilik/admin). Jadual `tutor_month_closures` + `close_tutor_month(org,period)` (tutor sendiri; bulan lepas bila-bila masa, bulan semasa pada 7 hari terakhir; simpan bilangan sesi sebagai rujukan). `mark_tutor_paid` ditolak jika tiada Selesai. Rekod lama tidak disentuh (pencetus hanya pada tulisan baharu).
- **Aplikasi:** `src/lib/monthly-quota.ts` (cermin logik DB). Borang daftar/Ubah jadual: **Sesi sebulan** (1–20, lalai 4) + **Hari kelas seminggu** (disegerakkan: 4 sesi ↔ 1 hari). `mutations.ts`: `tutor_enrol`/`update_schedule` memanggil `set_class_quota` selepas RPC asal (tandatangan RPC lama tidak berubah); operasi `close_month`. Tutor → Sesi & kehadiran: kad "Selesai bulan · <bulan>" di atas senarai murid, bar kemajuan `x/N sesi` setiap murid, dalam "Kelas telah dilaksanakan" dan profil murid ("Sebulan N sesi"). Elaun admin: "Belum tekan Selesai" menggantikan butang bayar. `data.ts` membaca `sessions_per_month` dengan sandaran jika migrasi 50 belum dipasang; `tutor_month_closures` jadual pilihan. Demo: Tutor Contoh 2 & 3 sudah Selesai Oktober 2026, Tutor Contoh 1 belum.
- **Sesi tambahan (susulan pengguna, 19 Nov):** tutor boleh melebihi kuota selepas mengesahkan. `class_sessions.extra` + `mark_extra_session(org,sid)` (akses `can_session`); pencetus kuota mengecualikan sesi `extra`. Editor sesi memaparkan kotak "Rekod sebagai sesi tambahan" apabila rekod baharu melebihi kuota (Simpan tidak aktif sehingga ditanda); operasi `extra_session` dipanggil sebelum `assessment`. Keputusan pengguna: sesi tambahan dikira seperti biasa — tutor dibayar, ibu bapa dicaj. Paparan `5/4 sesi · +1 tambahan` (bar kekal penuh) dan pil "Tambahan" dalam senarai kelas. Demo `mutate` kini membina atas `demoData` (ref data terkini) supaya tindakan berturut-turut tidak memakai data lama.
- **Skrip:** `reset-test-data.sql`, `reset-generated-data.sql`, `remove-tutor-data.sql` turut membersihkan `tutor_month_closures` (perlu migrasi 50 dipasang dahulu).
- **Bukti:** `npm test` 152/152 (baharu `tests/integration/monthly-quota.test.ts` termasuk sesi tambahan; ujian lama yang merekod >4 sesi sebulan menetapkan lalai kuota 31), `test:pages` 92/92 (baharu: Selesai + bar kemajuan; borang sesi sebulan; sesi tambahan 5/4), typecheck/lint/Prettier, binaan Pages + Next, `setup-all.sql` = 50 migrasi. Pratonton: `npm run dev:pages -- --host 127.0.0.1 --port 4173` → `/?demo=1&role=tutor#/calendar`.
- **Status:** commit `63e7be5` dipush; [AQR checks #44527140098](https://github.com/islamictutoronline/aqr-portal/actions/runs/44527140098) dan [AQR GitHub Pages #44527934511](https://github.com/islamictutoronline/aqr-portal/actions/runs/44527934511) **success**. **Migrasi 50 dipasang pengguna** (19 Nov) sebelum deploy. Laman sebenar HTTP 200, aset `index-DMkcVGA_.js` mengandungi Selesai bulan, `close_month`, `extra_session`, Sesi sebulan. Butang Selesai merah sehingga ditekan. Panduan bergambar untuk tutor (data demo rekaan) disimpan setempat dalam `Panduan_Selesai_Bulan/` (PNG, diabaikan Git). **Belum:** diuji dengan log masuk tutor sebenar. Pertimbangkan: admin menanda Selesai bagi pihak tutor; kelas baharu daripada Tukar program (mulai tarikh) tidak menyalin kuota — guna 4 × slot.

## CADANGAN DISIMPAN (belum dilaksana): bayaran separuh / lebih — 2 November 2026

Pengguna minta "simpan dulu"; jangan laksana tanpa arahan. Keadaan kod sekarang: "Yuran telah dibayar" (`mark_invoice_paid`) sentiasa merekod baki penuh tanpa medan amaun; "Rekod bayaran" → "Semak bayaran" (`submit_payment`/`verify_payment`) membenarkan amaun sendiri tetapi diperuntukkan ke satu invois sahaja, dan lebihan tergantung (tiada kredit, tidak boleh diperuntukkan kemudian, tidak ditolak bulan depan; resit menunjukkan jumlah penuh).

Cadangan yang dipersetujui secara prinsip (matlamat: mudahkan admin):

1. Satu butang **Rekod bayaran** pada invois; amaun diisi lalai = baki, boleh diubah; tarikh + kaedah + rujukan.
2. Amaun < baki → "Dibayar sebahagian · baki RM X"; baki kekal pada invois itu (tidak dibawa ke bulan depan).
3. Amaun > baki → lebihan auto ke invois tertunggak lain penjaga sama (paling lama dahulu), baki lebihan jadi **kredit penjaga** yang ditolak automatik semasa jana invois bulan berikut (baris "Kredit bulan lepas −RM X"). "Pulangan kredit" untuk kes refund.
4. Resit = amaun sebenar diterima + peruntukan. Kredit/baki dipapar kepada admin dan Parent Portal (baca sahaja).
5. Buang kad lama "Bayaran & pengesahan"; rekod lama kekal dan dikira.
   Perlu migrasi 50 (jadual kredit, fungsi bayaran, tolakan kredit dalam `generate_session_invoices`) + UI Kewangan.

## Kehadiran bulan semasa + Tukar/Padam program — 2 November 2026 (dideploy bersama `d4f9244`)

Arahan pengguna: (1) rekod bacaan dan senarai kehadiran di skrin sesi hanya bulan semasa; (2) tutor boleh tukar/padam program tanpa padam murid dan daftar semula (murid naik Iqra' → al-Quran, atau tersalah isi).

- **Bulan semasa:** "Kelas telah dilaksanakan" (`sessionHistory`) dan kad **Rekod bacaan** (`ReadingRecord`, prop `month`) kini ditapis ikut penapis "Bulan laporan" (lalai bulan semasa KL; demo lalai 2026-10). Rekod bacaan juga hanya memaparkan bacaan jenis program semasa (`reading.kind`), jadi bacaan Iqra' lama tidak bercampur selepas bertukar ke al-Quran.
- **Migrasi 49** `202611020049_change_program.sql`: `change_student_program(org,cid,new_program,from_date)` — `from_date` null = betulkan di tempatnya (semua sesi ikut program baharu); dengan tarikh dan ada kehadiran sebelum tarikh = kelas baharu (tutor, jadual, fleksibel, kadar khas disalin), sesi mulai tarikh dipindah, pendaftaran lama `completed`, kelas lama tidak aktif. Tarikh: dua bulan lepas hingga hari ini. `remove_student_program(org,cid)` — tamatkan satu program (sesi belum direkod dibatalkan, rekod lepas kekal); program terakhir ditolak. Akses: `can_manage_class` (tutor kelas atau pemilik/admin); audit `CHANGE_PROGRAM`/`REMOVE_PROGRAM`.
- **UI profil murid:** butang **Tukar program** (pilih program baharu + sebab "Murid bertukar program" dengan tarikh / "Tersalah pilih program") dan **Padam program** (hanya jika murid ada >1 program). Operasi `change_program`/`remove_program` dalam `mutations.ts` + tiruan demo.
- Bukti: `npm test` **149/149** (baharu `tests/integration/change-program.test.ts` 4 ujian PGlite), `test:pages` **86/86** (baharu: tapisan bulan; tukar/padam program; ujian padam kelas kini memilih bulan semasa), typecheck/lint/Prettier, binaan Pages + Next. `setup-all.sql` = 49 migrasi.
- **Status:** commit `11cf1da` dipush; [AQR checks #41443570643](https://github.com/islamictutoronline/aqr-portal/actions/runs/41443570643) **success**. **Migrasi 49 dipasang pengguna** di Supabase (2 Nov, "Success"). **Belum:** workflow AQR GitHub Pages (manual, `workflow_dispatch`) belum dijalankan — agen disekat kebenaran deploy produksi; belum diuji dengan log masuk tutor sebenar.

## Laporan ringkas, tiada sesi dijadualkan, skrip reset janaan — 17 Oktober 2026 (deploy b850a78, Pages + AQR checks lulus; aset live disahkan)

- **Laporan Excel & CSV:** pratonton dalam kotak skrol (`.report-scroll`, maks 60vh, tajuk lajur melekat) dengan carian (`reportQuery`); "Sejarah eksport" dilipat (`details.export-history`). Muat turun kekal penuh.
- **Tiada sesi dijadualkan dalam paparan:** Laporan mengajar bulanan hanya kelas `completed`, lajur Status → **Kehadiran** (status murid), disusun ikut tarikh. Tab Tutor: kad "Sesi dijadualkan" dibuang; "Sesi bulan ini" hanya kelas dilaksanakan dengan lajur Kehadiran; senarai tutor memaparkan bilangan sesi selesai sahaja.
- **`supabase/reset-generated-data.sql`** (bukan migrasi; **dijalankan pengguna 17 Okt**: murid 12, kehadiran kekal 30, janaan 0): TRUNCATE invois/item/bayaran/peruntukan/resit/bukti, laporan bulanan + penghantaran, rumusan tutor, elaun dibayar/kelompok/payout/entri/pelarasan, sejarah eksport; padam kehadiran (+ulasan/penilaian/kemajuan) pada kelas yang tutornya bukan tutor 'AHMAD MUZZAMMIL%' dan kembalikan kelas itu ke `scheduled`; buka kunci `review_status`. Dikekalkan: murid, penjaga, kelas, jadual, akaun, kadar, kehadiran tutor itu. Diuji PGlite (invois/laporan/elaun 0; murid dan kehadiran tutor itu kekal).
- Ujian: Pages 72/72 (baharu: carian laporan + tiada Dijadualkan), `npm test` 128/128.

## Buang menu Sesi & kehadiran untuk pentadbir — 17 Oktober 2026 (dideploy `64900e3`)

**Push dan deploy:** [AQR checks #39033025289](https://github.com/islamictutoronline/aqr-portal/actions/runs/39033025289) dan [AQR GitHub Pages #39033026176](https://github.com/islamictutoronline/aqr-portal/actions/runs/39033026176) **success**; laman sebenar HTTP 200, aset `index-01iAVwen.js` tanpa kad "Belum direkod".

Arahan pengguna: "tab sesi dan kehadiran tak perlu ada di dashboard admin, menyerabutkan". `navigation` tidak lagi memasukkan `calendar` bagi owner/admin (halaman itu kini "tidak ditemui" untuk pentadbir); tutor kekal. Selepas padam kelas yang dibuka, pentadbir dibawa ke `tutors` (tutor ke `calendar`). Ringkasan sesi/elaun per tutor kekal di Kewangan → Elaun tutor. Ujian Pages: ujian halaman Sesi pentadbir ditukar kepada semakan menu (pentadbir tiada, tutor ada); ujian "admin Hari ini" dibuang. 70/70.

## Buang kad "Belum direkod" dalam rekod sesi — 17 Oktober 2026 (dideploy `64900e3`)

Arahan pengguna: slot jadual lepas yang tidak direkod tidak perlu dipaparkan (jadual kerap ditukar tutor/ibu bapa). `sessionHistory` tidak lagi memaparkan kad "Belum direkod". `bestSession` tidak lagi membuka slot lepas yang belum direkod: keutamaan kini sesi hari ini (belum → sudah direkod), sesi seterusnya, kemudian kelas terakhir yang direkod (tidak mencipta kelas baharu secara automatik). Kelas lepas direkod dengan menukar tarikh/jam atau Tambah rekod sesi. Metrik admin "Belum direkod" di halaman Sesi & kehadiran admin dikekalkan. Ujian Pages dikemas kini (72/72).

## Julat muka surat + import Oktober tutor Ahmad Muzzammil — 17 Oktober 2026

**Push dan deploy:** commit `8c16c64`; [AQR checks #39030187815](https://github.com/islamictutoronline/aqr-portal/actions/runs/39030187815) dan [AQR GitHub Pages #39030187868](https://github.com/islamictutoronline/aqr-portal/actions/runs/39030187868) **success**; laman sebenar HTTP 200, aset `index-C5tb3aCD.js` mengandungi medan julat muka surat.

Arahan pengguna: masukkan jadual kehadiran/bacaan Oktober tutor AHMAD MUZZAMMIL (12 murid; TRUE = hadir; bacaan Tahsin sebagai julat muka surat, contoh 531-535) dan "buatkan kolum mukasurat boleh diisi macam 100-102".

- **Julat muka surat:** `readingSchema.page_to`, `parsePages()` / `formatPages()` dalam `src/lib/quran.ts`; medan Muka surat kini teks (`100` atau `100-102`, ralat format dipaparkan); label/PDF/Rekod bacaan memaparkan "531–535". **Migrasi 41** `202610170041_page_range.sql`: `reading_label` mengesahkan `page_to` dan melabel julat.
- **Import data:** skrip `~/Desktop/AQR-data-peribadi/import-oktober-2026-ahmad-muzzammil.sql` (FAIL PERIBADI, di luar repo — mengandungi nama murid; jangan commit). Bahagian A semak padanan nama (mesti 1 setiap nama, terhad kepada murid tutor itu); Bahagian B bertindak sebagai tutor (`request.jwt.claim.sub`), guna sesi sedia ada pada tarikh itu atau `create_session` pada jam jadual, kemudian `record_assessment` (hadir, `not_assessed`, bacaan + kind ikut program). Keputusan pengguna: rekod sedia ada dikekalkan; bacaan yang ditulis pada baris sehari lewat dialih ke hari hadir (tiga murid); 'IQ: 25' = Iqra' 5 ms 25. Diuji pada PGlite dengan nama rekaan: 30 kehadiran, rekod sedia ada kekal, ulang tanpa pendua.
- Bukti: `npm test` 128/128, `test:pages` 72/72, Next build, E2E 8/8, `setup-all.sql` 41 migrasi. **Migrasi 41 dipasang pengguna** (17 Okt, "Success"). **Belum:** import data belum dijalankan.

## Bacaan al-Quran: surah + muka surat wajib — 15 Oktober 2026 (dideploy)

**Push dan deploy:** commit `279651c`; [AQR checks #38746066036](https://github.com/islamictutoronline/aqr-portal/actions/runs/38746066036) dan [AQR GitHub Pages #38746070030](https://github.com/islamictutoronline/aqr-portal/actions/runs/38746070030) **success**; laman sebenar HTTP 200, aset `index-CZY6z6sk.js` mengandungi semakan surah/muka surat dan Juzuk auto.

Arahan pengguna: "ayat, juzu optional sahaja; yang penting muka surat dan surah". Bagi program bacaan al-Quran (`kind === 'quran'`), editor sesi kini mewajibkan **Surah** dan **Muka surat** (tanda `*`; `readingRequired` → "Isi surah dan muka surat dahulu", butang Simpan tidak aktif) apabila murid hadir; **Ayat dari/hingga** dan **Juzuk** bertanda "pilihan". Juzuk kini boleh diisi (`readingSchema.juz` 1–30, disimpan dalam `attendance.reading`); jika kosong, placeholder dan jadual Rekod bacaan menggunakan `juzOf(page)`. Iqra' tidak berubah. Tiada migrasi (pangkalan data menerima kunci `juz` tambahan; `reading_label` tidak berubah). Ujian Pages bacaan dikemas kini; 72/72, `npm test` 124/124, Next build, E2E 8/8.

## Pembetulan rekod kelas + rekod bacaan gaya Tahfiz — 15 Oktober 2026 (dideploy)

**Push dan deploy (15 Okt):** commit `7be11e8` dipush ke `main`; [AQR checks #38741932570](https://github.com/islamictutoronline/aqr-portal/actions/runs/38741932570) dan [AQR GitHub Pages #38741943641](https://github.com/islamictutoronline/aqr-portal/actions/runs/38741943641) **success**. Laman sebenar HTTP 200; aset `index-BakUtwBZ.js` mengandungi "Tajuk / topik pembelajaran", "Sedang dibuka di atas", "Rekod bacaan" dan nota tarikh/jam; demo terbitan kekal terkunci. Belum diuji dengan log masuk tutor sebenar.

Aduan pengguna: (1) butang **Edit** bagi kelas yang telah direkod "tidak berfungsi"; (2) kelas yang direkod selepas waktu kelas / pada hari lain tidak boleh disimpan; (3) integrasikan contoh rekod Tahfiz SMAP (Perkara JUZUK / MUKA SURAT / SURAH, Tarikh, Catatan, Guru, Edit); (4) program teori (KAFA, Bahasa Arab, dll.) isi tajuk/topik sendiri menggantikan kemahiran.

Punca dan pembetulan:

- **Edit:** sesi memang dibuka, tetapi editor di atas halaman manakala senarai "Kelas telah dilaksanakan" di bawah, jadi tiada perubahan kelihatan. Kini `useEffect` pada `selectedSession` menatal ke `#session-editor`, dan baris sesi semasa ditanda "Sedang dibuka di atas".
- **Mesej ralat tidak kelihatan:** notis hanya di atas halaman; kini juga dipaparkan sebagai `.save-notice` di sebelah butang Simpan (`aria-live`, bukan `role=status` — ujian Pages bergantung pada satu `role=status`).
- **Tarikh/jam diubah tidak disimpan:** "Simpan kehadiran" kini memanggil `move_session` dahulu jika tarikh/jam diubah, atau merekod terus ke kelas aktif sedia ada pada tarikh/jam itu (`onOpen` ke sesi itu). `rescheduleSession` memulangkan boolean.
- **Migrasi 39** `202610150039_session_fixes.sql` (tambahan): `private.extend_backdated` dipanggil oleh `record_assessment` (kelas individu: tarikh mula tugasan/pendaftaran dilanjutkan ke tarikh sesi, maks 1 tahun); `create_session` menghidupkan semula sesi dibatalkan pada masa sama (sebelum ini memulangkan sesi dibatalkan → skrin rekod tidak terbuka); `private.free_voided_slot` dalam `move_session` mengundur kelas dibatalkan beberapa saat supaya slotnya boleh digunakan.
- **Rekod bacaan gaya SMAP:** `juzOf()` dalam `src/lib/quran.ts`; editor sesi ada medan Juzuk (dikira dari muka surat, mushaf 604); komponen `ReadingRecord` dalam `app.tsx` memaparkan 3 rekod terkini bagi setiap perkara (Perkara · Tarikh · Catatan · Guru · Edit). Medan **Status dibuang atas arahan pengguna** ("kalau dah rekod, selesai").
- **Tajuk/topik program teori (migrasi 40 `202610150040_session_topic.sql`):** program bukan bacaan al-Quran (`readingKind` null: Fardhu Ain KAFA/Dewasa, Bahasa Arab/KSSM/Madinah, Faraid, Tajwid TP, Tadabbur, Tarannum) memaparkan "2. Tajuk / topik pembelajaran" (teks bebas ≤120, wajib apabila hadir) menggantikan "Kemahiran dinilai". `assessmentSchema.topic`; `record_assessment` menggunakan topik sebagai label kemahiran (`assessment_responses.skill='topik'`), menulis `class_sessions.topic`, dan ulasan "Topik pembelajaran: … ." jika tanpa penilaian; `prepare_student_report` membawa `topic` dalam snapshot; PDF bulanan lajur TOPIK / BACAAN / TOPIK + "Topik terkini"; laporan kemajuan lajur "Kemahiran / topik". Demo: `?demo=1&role=tutor` membuka pratonton sebagai tutor (portal/main.tsx).

Bukti setempat: typecheck/lint/Prettier lulus; `npm test` **124/124** (termasuk `tests/integration/session-fixes.test.ts` 8 ujian: 4 untuk migrasi 39 — gagal tanpanya, disahkan — dan 4 untuk migrasi 40); `test:pages` **72/72** (ujian baharu: rekod kelas hari lain dengan sekali Simpan + rekod bacaan; topik KAFA); binaan Pages/Next.js lulus; E2E Next.js **8/8**; `setup-all.sql` = 40 migrasi. **Migrasi 39 dan 40 dipasang pengguna** di Supabase `itglyiypxcavdegouoyz` dan disahkan 15 Okt (query semakan `pg_proc`: "SEMUA OK"). **Belum:** tiada commit/push/deploy; data sebenar pengguna tidak diperiksa (punca berdasarkan kod + ujian PGlite).

## Push dan deploy tema semua tab — 13 Oktober 2026

Atas arahan pengguna “push dan deploy”, perubahan UI semua tab dipush ke `main` pada commit `80fd127` (`Apply emerald theme across all portal tabs`). Workflow [AQR checks #38396303210](https://github.com/islamictutoronline/aqr-portal/actions/runs/38396303210) dan [AQR GitHub Pages #38396313209](https://github.com/islamictutoronline/aqr-portal/actions/runs/38396313209) selesai **success**, termasuk job build dan deploy.

[Portal sebenar](https://islamictutoronline.github.io/aqr-portal/) memberi HTTP 200. CSS terbitan `index-6_jgIB9Q.css` mengandungi `.portal-theme` dan gaya subtab; JavaScript `index-Cl_7F_Vq.js` menggunakan `app portal-theme`. Halaman log masuk desktop/telefon disemak tanpa ralat JavaScript atau respons HTTP gagal, lebar 390px tanpa limpahan, dan `?demo=1` tidak membuka demo produksi. Ini mengesahkan penerbitan aset dan halaman awam; operasi berautentikasi serta integrasi Supabase sebenar tidak diuji semula. Tiada migrasi atau perubahan data dalam deploy ini.

Commit catatan selepas deploy hanya mengubah dokumentasi, menggunakan `[skip ci]`; aset aplikasi yang diterbitkan kekal daripada commit `80fd127`. Catatan “tiada deploy” di bawah merujuk fasa pembangunan sebelum arahan penerbitan ini.

## Tema emerald semua tab — 13 Oktober 2026

Arahan terbaru pengguna: “cantikkan pada semua bahagian tab — bukan dashboard sahaja”. Tema kini dikongsi oleh seluruh `App` menggunakan `className="app portal-theme"`. Fail `src/app/dashboard.css` telah dinamakan semula menjadi `src/app/portal-theme.css` dan import `globals.css` dikemas kini. Gaya emerald/mint/sage meliputi sidebar, subtab, kad, jadual, borang/dialog, profil murid/tutor, program, sesi/kehadiran, laporan, yuran/elaun, tetapan dan Parent Portal. Paparan log masuk tidak termasuk permintaan tab ini. Tiada perubahan pengiraan, handler, skema, data atau matriks akses; Parent Portal kekal baca sahaja. Semua gaya baharu dalam media skrin; cetakan kekal dengan sidebar tersembunyi dan kad putih.

QA setempat: typecheck, lint, Prettier UI, binaan Pages/Next.js lulus; Pages **68/68**, E2E Next.js **8/8**. Sebelas halaman × 320/390/768/1440px disemak (44 paparan) tanpa limpahan dokumen atau ralat JavaScript. Jadual lejar dalam “Lagi pilihan” elaun diperbetulkan supaya skrol mendatar di dalam pembalut; kad tidak lagi memotong jadual pada 320/390px. Borang daftar murid, profil tutor, editor sesi tutor dan Parent Portal penjaga turut disemak. Bukti rekaan setempat dalam `docs/evidence/portal-emerald-*.png`, termasuk tutor, laporan, kewangan, tetapan dan Parent Portal. Tiada push/deploy, perubahan cloud atau ujian Supabase sebenar; amaran bundle/import Vite sedia ada kekal.

Pratonton: `http://127.0.0.1:4173/?demo=1#/dashboard` (Vite pembangunan sahaja). Catatan tema dashboard di bawah ialah sejarah; had “dashboard sahaja” telah diganti oleh arahan semua tab.

## Dashboard emerald cerah berdasarkan rujukan — 13 Oktober 2026 (sejarah sebelum peluasan semua tab)

Arahan susulan pengguna: contoh UI dengan panel cerah/kad bulat, warna kekal green emerald dengan tambahan tona hijau lain. `src/app/dashboard.css` kini menggantikan tema gelap awal dengan latar mint, sidebar putih, ruang kandungan berbingkai bulat, hero gradient emerald/fern, kad metrik mint/sage/hijau muda dan panel putih berbayang lembut. Imej contoh digunakan sebagai rujukan visual sahaja; kandungan dan data imej tidak diimport. Perubahan kekal CSS dashboard sahaja; tiada perubahan pengiraan, handler, fitur, skema atau akses. Parent Portal dan cetakan kekal dengan gaya asal.

Semakan setempat: typecheck/lint/Prettier dan binaan Pages/Next.js lulus; Pages **68/68**, E2E Next.js **8/8**. Lima lebar 320/390/768/1024/1440px disemak tanpa limpahan, dengan carian dan bar carta kelihatan. Tablet menggunakan kad carta/rekod bertindan supaya kandungan kekal mudah dibaca. Menu telefon/Escape memulangkan fokus dengan betul; tiada ralat JavaScript dalam semakan pelayar. Pratonton fixture rekaan terkini: `docs/evidence/dashboard-emerald-desktop.png` dan `docs/evidence/dashboard-emerald-mobile.png` (setempat, diabaikan Git). Tiada perubahan data/cloud, migrasi, push/deploy atau ujian Supabase sebenar; amaran bundle/import Vite sedia ada kekal.

Server pembangunan masih tersedia di `http://127.0.0.1:4173/?demo=1#/dashboard` selagi proses Vite berjalan. Jalankan `npm run dev:pages -- --host 127.0.0.1 --port 4173` jika perlu. Binaan terbitan kekal mengunci demo.

## Tema futuristik awal — 13 Oktober 2026 (diganti oleh kemasan emerald cerah di atas)

Arahan terkini: ubah rupa dashboard supaya futuristik tanpa mengubah sistem atau fitur. Gaya baharu dalam `src/app/dashboard.css`, diimport oleh `globals.css`, menggunakan selector `.dashboard-theme` yang hanya dipasang apabila `section === 'dashboard'` dalam `src/components/app.tsx`. Palet zamrud gelap/cyan/emas, grid latar halus, orbit hiasan hero, panel berlapis dan carta gradient. Semua kandungan, pengiraan, handler, navigasi dan akses sedia ada dikekalkan. Parent Portal kekal baca sahaja dengan paparan asal. CSS baharu dibataskan kepada media skrin; cetakan menggunakan gaya asal. Tiada dependency baharu.

Bukti setempat: typecheck, lint, Prettier fail UI, binaan Pages dan Next.js lulus; ujian Pages **68/68**, E2E Next.js **8/8**. Dashboard diperiksa pada 320/390/768/1440px tanpa limpahan mendatar, termasuk pratonton tutor dan navigasi ke halaman lain yang membuang tema dashboard. Tiada ralat JavaScript dalam semakan pelayar. Tangkapan skrin fixture rekaan: `docs/evidence/dashboard-futuristic-desktop.png` dan `docs/evidence/dashboard-futuristic-mobile.png` (bukti setempat, folder diabaikan Git). Amaran bundle/import Vite sedia ada masih muncul. Tiada perubahan data, migrasi, push/deploy atau ujian Supabase sebenar dalam sesi ini.

Pratonton pembangunan: `http://127.0.0.1:4173/?demo=1#/dashboard`; jika server sudah berhenti, jalankan `npm run dev:pages -- --host 127.0.0.1 --port 4173`. Binaan terbitan masih mengunci demo.

## Kemasan paparan terkini — 12 Oktober 2026

Permintaan pengguna: “cantikkan paparan dan perkemaskan”. Perubahan setempat dalam `src/app/globals.css` dan `src/components/app.tsx`: identiti hijau/emas dikekalkan dengan latar lebih tenang, bayang ringan, kad dan tipografi seragam; menu AQR dengan penanda halaman aktif; penerangan ringkas halaman; carian kini tersedia pada telefon; ringkasan “Perlu perhatian” pentadbir dalam tiga ruang pada desktop; tab, butang penghantaran dan bayaran mempunyai sasaran sentuh sekurang-kurangnya 44px. Pautan demo pada log masuk diasingkan secara visual daripada pendaftaran tutor. Tiada perubahan skema atau pengiraan kewangan.

Menu telefon mempunyai latar yang boleh ditekan untuk menutup, sokongan Escape, perangkap fokus Tab/Shift+Tab dan pemulangan fokus; menu tertutup menggunakan `inert`, dan skrol latar dikunci sementara menu terbuka. Ujian regresi ditambah di `tests/pages/portal.spec.ts` untuk carian/menu dan paparan 320px. Parent Portal kekal baca sahaja dengan skop akses asal.

Bukti akhir setempat: `npm run typecheck`, `npm run lint`, `npm run build:pages`, `npm run build` lulus; `npm run test:pages` **56/56**, `npm run test:e2e` **8/8**. Semakan pelayar tambahan merangkumi 7 halaman × lebar 320/390/768/1440px tanpa limpahan mendatar; tangkapan skrin dashboard, direktori murid, laporan dan log masuk diperiksa secara visual, serta pratonton tutor/penjaga diperiksa. Binaan Vite masih memberi amaran saiz chunk yang sedia ada. Tiada deploy, perubahan data cloud, reset atau ujian integrasi Supabase sebenar dalam sesi ini. Server pratonton Vite pada `http://127.0.0.1:4173/` (jika sudah berhenti, jalankan `npm run dev:pages`; `?demo=1` menggunakan fixture rekaan dalam pembangunan sahaja).

Bahagian terdahulu di bawah ialah sejarah pelaksanaan; kenyataan cloud lama mesti dibaca bersama catatan bertarikh terkini.

**Push dan deploy atas arahan pengguna — 12 Oktober 2026:** perubahan UI dipush ke `main` pada commit `5ecb3b6`. Workflow [AQR GitHub Pages #38223480585](https://github.com/islamictutoronline/aqr-portal/actions/runs/38223480585) selesai `success`; workflow AQR checks #38223466508 juga `success`. [Portal sebenar](https://islamictutoronline.github.io/aqr-portal/) disemak tanpa log masuk: HTTP 200, CSS kemasan baharu dimuatkan, halaman log masuk desktop/telefon dipaparkan tanpa ralat pelayar atau respons HTTP gagal, tiada limpahan telefon 390px, dan `?demo=1` tidak membuka demo dalam binaan terbitan. Ini mengesahkan penerbitan dan halaman awam sahaja; sesi berautentikasi serta operasi Supabase tidak diuji semula. Tiada perubahan data atau migrasi dalam deploy ini. Commit catatan serahan selepas deploy hanya mengubah dokumentasi.

## Permintaan pengguna dan titik sambung

Pengguna meminta “baca dan buat” berdasarkan `/Users/sufyanthawry/Downloads/02_MASTER_PROMPT_CODEX_AQR.md`, kemudian meminta “sediakan context- jika terhenti ai agent lain boleh sambung”. Aplikasi awal telah dibina dalam folder pakej asal.

Selepas serahan pertama, pengguna memberi keperluan muktamad (`docs/REQUIREMENTS_FINAL.md`). Codex kemudian membina pusingan 2: binaan statik GitHub Pages, laporan bulanan + PDF/ZIP, penghantaran WhatsApp manual, permohonan tutor dan tuntutan akses penjaga (lihat `docs/GITHUB_PAGES.md`). Codex terhenti sebelum memformat kod dan mengemas kini fail ini.

**Permudahan (permintaan pengguna 10 Okt, selepas melihat preview):** pengguna mahu sistem lebih ringkas tanpa membuang fungsi, satu peranan admin, dan tiada demo — data sebenar melalui Supabase.

- Menu: `menu` dalam `src/components/app.tsx` mengumpulkan laluan asal (Utama, Anak saya, Sesi & kehadiran, Murid[Murid/Penjaga/Kelas], Laporan, Kewangan[Yuran/Elaun tutor], Tetapan[Tutor/Tetapan]). Tab dalam halaman menggunakan `role="tab"`. `AdditionalTools` dilipat dalam `<details>` “Lagi pilihan” kecuali Tetapan.
- Peranan: `Role = 'owner' | 'admin' | 'tutor' | 'guardian'`. Migrasi `202610100017_single_admin.sql` menukar keahlian lama kepada `admin`, mengehadkan semakan kepada owner/admin/tutor, dan `private.has_role` menganggap `admin` memenuhi semakan `academic_admin`/`finance_admin` dalam polisi lama. Maker-checker masih memerlukan dua orang berbeza.
- Demo: `portal/main.tsx` hanya membenarkan `?demo=1` apabila `import.meta.env.DEV` atau `VITE_ENABLE_DEMO=1`. `test:pages` membina salinan `dist-pages-test/` pada port 4174. Fixture `src/lib/demo.ts` kekal untuk ujian sahaja.
- Pemasangan sebenar: `docs/SETUP_SUPABASE.md`; `npm run db:sql` → `supabase/setup-all.sql` (diuji pada PGlite: 47 jadual); `.env.local` placeholder kosong dicipta; bootstrap menerima `VITE_SUPABASE_URL` dan memaparkan mesej ralat. **Menunggu pengguna mencipta projek Supabase dan mengisi `.env.local` sendiri. Jangan minta secret key ditampal dalam chat.**

**Model individu (keputusan pengguna 10 Okt):** AQR mengajar secara individu, jadi konsep "kelas" disembunyikan. **Hanya tutor** mendaftar murid (nama + program) melalui `tutor_add_student`; setiap pasangan murid+program menjadi kelas `one_to_one` tersembunyi bernama "Murid · Program" (`private.individual_class`), supaya kehadiran, kadar elaun dan laporan kekal berfungsi. `add_student_program` menambah program kedua (tutor: murid sendiri; admin: boleh pilih tutor lain). `create_session` kini membenarkan tutor untuk dirinya sendiri. Tab Kelas dibuang dari Murid; admin mengurus Program/kurikulum di Tetapan. Migrasi 19 (admin daftar ke kelas) dan 20 (`tutor_create_class`) kekal di DB tetapi tidak digunakan oleh UI. Hiasan doa/slogan dibuang atas permintaan pengguna. Migrasi 19–21 dijalankan pengguna secara manual dalam SQL Editor (semak 21).

**Jadual mingguan, kemasan dan log masuk pentadbir (10 Okt):** Migrasi 22 menambah `tutor_enrol_student` (nama, program, 20/30 minit, 1–5 slot hari+jam, `end_date` lalai 2027-12-31), `extend_schedule` (dipanggil sekali setiap kali portal dimuatkan oleh pemilik/admin/tutor; menjana sesi sehingga hujung bulan hadapan, berhenti pada `effective_to`) dan `remove_student` (withdraw + batal sesi akan datang yang belum direkod + arkib; sejarah kekal). Pengguna perlu menjalankan migrasi 22 dalam SQL Editor (semak dengan RPC: PGRST202 = belum). Paparan pentadbir berpusatkan tutor (menu Tutor: Tutor | Murid | Penjaga; profil tutor dengan murid, sesi dan elaun). Kemasan visual: saiz teks minimum 12px/asas 15px, kad/jadual/butang/lencana dikemas, sari kata teknikal dipermudah, hiasan doa/slogan dibuang. **Pengguna meminta log masuk `admin/admin`; ditolak atas sebab keselamatan.** Sebagai ganti, pemilik/admin menetapkan kata laluan kuat di Tetapan (`/api/password` → `updateUser`, semakan `passwordProblem`) dan log masuk melalui `signInWithPassword`; tutor/ibu bapa kekal OTP. Ruangan Kod akademi disembunyikan (`aqr`).

**Elaun automatik, tiada semakan manual (keputusan pengguna 10 Okt):** admin hanya _melihat_. `allowanceRows` (`src/lib/reporting.ts`) mengira elaun bagi setiap sesi `completed` = kadar program + tempoh pada tarikh sesi; **Hadir/Lewat/Ganti/Tidak hadir dibayar, Berizin tidak**. Digunakan oleh laporan Excel `tutor_allowance`, Kewangan → Elaun tutor (tab Semua tutor | setiap tutor), Sesi & kehadiran admin (ringkasan bulan + tab Hari ini | setiap tutor), senarai/profil tutor dan Utama. Kad "Semakan sesi" (lulus satu persatu) dan "Kelompok pembayaran" (maker-checker) dibuang dari UI; jadual/fungsi DB `tutor_allowance_entries`, `review_session`, `payout_batch` kekal tetapi tidak digunakan UI. Tutor: Sesi & kehadiran = senarai nama · program; tekan untuk rekod sesi dengan tarikh/jam boleh diubah (migrasi 23, `change_session` untuk tutor). Kad "Pencapaian unit kurikulum" dibuang. Permintaan seterusnya yang belum dibina: borang pentaksiran gaya Tahfiz (Perkara: Juzuk/Muka surat/Surah/Ayat + tarikh + status) dan butang Tambah pentaksiran/Ulasan/PDF di senarai murid — perlu sahkan nilai, pilihan status dan perkara setiap program dengan pengguna.

**Kehadiran tutor (10 Okt, lanjutan):** borang sesi memuatkan kehadiran/penilaian sedia ada (boleh dibetulkan); satu butang "Simpan kehadiran/perubahan" (terus diterbitkan). `bestSession` mengutamakan sesi belum direkod (hari ini, kemudian sesi lepas terkini). Di bawah borang: kad "Belum direkod" (Rekod) dan "Kelas telah dilaksanakan" (Edit/Padam), ringkasan selesai/berbaki bulan, dan "Rekod kelas sekarang". Migrasi 24 `void_session` (batal + tarik ulasan + audit) telah dijalankan pengguna. Utama admin tidak lagi memaparkan senarai "Sesi pembelajaran". Migrasi 25 (`create_session` melanjutkan tarikh mula kelas individu ke belakang, maks 1 tahun) dan 26 (`move_session`: alih sesi di tempatnya termasuk yang sudah direkod; slot jadual asal ditanda pengecualian) telah dijalankan. UI: tarikh/jam sesi sentiasa boleh diubah (kecuali dikunci), butang Simpan aktif dengan kehadiran sahaja (penilaian pilihan, disimpan `not_assessed`). Migrasi 27 (tarikh mula jadual, lalai 1 haribulan; `fill_class_sessions` menjana dari `effective_from` maks 1 tahun ke belakang; `void_session` mengosongkan slot berjadual dan membatalkan sesi tambahan sahaja; pembetulan data: semua pendaftaran Oktober 2026 dimulakan 1/10) dan 28 (`move_session` membuang tanda pengecualian pada slot destinasi; pembetulan data memulihkan slot BAIHAQI 12/10 & 13/10 yang dialih semasa ujian) telah dijalankan. Disahkan 11 Okt: 12/12 pendaftaran aktif mempunyai slot Oktober penuh. Migrasi 1–28 kini dipasang pada projek `itglyiypxcavdegouoyz`.

**11 Okt — laporan & UI:** PDF laporan murid direka semula (`reportPdf` + `reportNarrative` dalam `src/lib/student-reports.ts`: jalur tajuk, kad murid, kotak ringkasan, ringkasan bertulis, jadual kehadiran berwarna, ulasan, pengaki sulit, penanda DRAF; fon tebal `public/fonts/report-latin-bold.woff`, Plus Jakarta Sans OFL). Excel (`src/lib/workbook.ts`) kini ada helaian pertama `LAPORAN` bertajuk sedia cetak + baris JUMLAH; helaian `MAKLUMAT_LAPORAN`/`DATA`/`RINGKASAN` dikekalkan. UI: log masuk dua panel dengan tab Kod e-mel | Kata laluan, `Table` menambah `data-label` dan jadual menjadi kad di ≤760px, skrin sesi telefon dikemas, kad salam ringkas, kadar elaun dipermudah. `financialPdf` (invois/resit) belum direka semula. Kemudian: Sesi & kehadiran admin menyemak **mengikut murid** (tab Hari ini | Semua murid | setiap tutor; satu baris setiap murid · program; butang Semak memaparkan semua kelas murid itu sebulan sekali gus). Excel menambah tab `SENARAI MURID` (berpautan) dan satu tab kemas bagi setiap murid (`formattedSheet`, `sheetName` disanitasi). Kemudian: kotak Tutor aktif di Utama admin; padam tutor (migrasi 29 `remove_tutor` + `staff_directory_v2` memulangkan ahli tidak aktif; pop up memerlukan nama ditaip); laporan bulanan admin dikumpulkan mengikut tutor dengan Luluskan semua draf/ZIP tutor; payslip tutor (`src/lib/payslip.ts`, migrasi 30 `tutor_payment_details` + `save_payment_details`, RLS tutor sendiri/admin). Migrasi 1–30 dipasang dan disahkan. Migrasi 31 (yuran ikut sesi dijalankan: `program_fee_rates` daripada Borang Pendaftaran AQR berkuat kuasa 2026-10-01, 5 program baharu tanpa kadar elaun tutor lagi, `generate_session_invoices` — Hadir/Lewat/Ganti/Tidak hadir dicaj, Berizin tidak; invois belum dibayar dijana semula) dipasang 11 Okt. Laporan tanpa lajur ID; nama fail melalui `fileName()`/`monthLabel()` dalam core; payslip hanya baris bersesi. Pada 11 Okt: 12 murid aktif tetapi 0 pautan penjaga bil — invois tidak akan dijana sehingga admin memautkan penjaga.

**11 Okt — logo & identiti jenama:** palet ditukar daripada biru laut kepada hijau AQR (`#12433d`, emas `#ad9461`). Aset dalam `public/brand/` (dikecualikan daripada `*.png` dalam `.gitignore`): `aqr-mark.png` (lambang emas + teks putih, untuk latar hijau), `aqr-emblem.png` (lambang sahaja), `aqr-logo.png` (asal, jubin hijau), `ito-logo.png` (Islamic Tutor Online, latar telus), `icon.png` (favicon 192px). `src/lib/brand.ts` `loadBrandBytes()` memuatkan logo untuk PDF/Excel di pelayar; `assetUrl()` dalam `transport.ts` menyelesaikan laluan Pages vs Next. Logo dipasang pada: PDF laporan murid, payslip, invois & resit (`financialPdf` direka semula: jalur hijau, lencana status, kotak maklumat, jadual BUTIRAN/SESI/HARGA/JUMLAH, kotak BAKI PERLU DIBAYAR, pengaki logo ITO), Excel (`toXlsx(report, logo)` — logo di kiri jalur tajuk setiap tab; laluan API membaca `public/brand/aqr-mark.png`), bar sisi, kad salam Utama (hero hijau + lambang + cip "Bersama Islamic Tutor Online"), log masuk (panel jenama + cip rakan kerjasama; lambang pada telefon). **CSV tidak boleh mengandungi imej** — kekal teks sahaja.

**11 Okt — kata laluan untuk tutor:** tutor (selain pemilik/admin) boleh menetapkan/menukar kata laluan sendiri (`passwordCard()` di Tetapan; `/api/password` dalam `portal/client.ts` membenarkan `tutor`, `updateUser({ password, data: { password_set: true } })`). Kod e-mel hanya diperlukan semasa daftar/log masuk pertama atau lupa kata laluan. Utama tutor memaparkan kad "Tetapkan kata laluan anda" sehingga `user_metadata.password_set` benar (`getContext` → prop `passwordSet`). Log masuk: tab **Kata laluan** (lalai) | **Kod e-mel**; pilihan diingati dalam `localStorage` `aqr.loginMethod`. Ibu bapa kekal dengan kod e-mel. Tiada migrasi DB.

**11 Okt — reset untuk ujian kali ke-2:** atas permintaan jelas pengguna, `supabase/reset-test-data.sql` (bukan migrasi) memadam semua data operasi, tutor (profil, keahlian, akaun Auth) dan pemohon; mengekalkan organisasi, program, kurikulum, pilihan, kadar elaun, kadar yuran dan akaun pemilik/admin. Diuji pada PGlite (ujian integrasi terakhir). Sebelum reset (11 Okt): 1 pemilik, 2 tutor (1 tidak aktif), 17 murid, 162 sesi, 596 audit. Pengguna menjalankan skrip sendiri dalam SQL Editor. **Jangan jalankan skrip ini tanpa permintaan pengguna.**

**11 Okt — keputusan kadar:** kadar yuran dalam sistem disahkan sama dengan senarai pengguna. Nama program "Bahasa Arab" dikekalkan (bukan "Bahasa Arab Kafa"). Elaun tutor bagi BA KSSM, BA Madinah, Tadabbur, Faraid dan Tarannum diputuskan pengguna: **yuran sesi − RM2** (RM15/18/18/23/18, 30 minit, mula 2026-10-01) — migrasi 34 `202610110034_new_program_allowance.sql`; Bahasa Arab Madinah dikekalkan. Tahsin al-Quran tiada dalam senarai yuran pengguna tetapi dibiarkan aktif (belum diputuskan).

**11 Okt — penjaga semasa daftar murid:** migrasi 32 (`202610110032_enrol_guardian.sql`): `tutor_enrol_student` menerima `guardian_name` (lalai "Ibu/Bapa <nama murid>") dan `guardian_phone` (wajib dalam UI; `private.normalize_phone` → E.164, cth. 012-345 6789 → +60123456789) dalam transaksi yang sama; `save_student_guardian` (admin atau tutor murid itu) untuk kemas kini. No. telefon sama = penjaga sama (adik-beradik satu invois). Penjaga ditanda `is_billing_contact` → `generate_session_invoices` boleh terus menjana invois. RLS baharu: tutor membaca penjaga/pautan murid yang diajarnya. UI: medan penjaga dalam Daftar murid, lajur Penjaga dalam senarai, kotak Penjaga (pautan wa.me) + Kemaskini penjaga dalam profil. No. WhatsApp ditaip bebas dan dibaiki automatik (`PhoneField` + `joinPhone`: sengkang/jarak/0 depan dibuang, 60…/+60…/+6 0… dikesan, semakan panjang nombor Malaysia) dengan pratonton "Akan disimpan: +60…" dan pautan Uji di WhatsApp; disimpan tanpa sengkang (E.164). Borang kini ada pilihan **Kod negara** (lalai Malaysia +60; `countryCodes`/`joinPhone`/`splitPhone` dalam core; nombor bermula '+' mengatasi pilihan) atas permintaan pengguna; ralat borang dipaparkan dalam tetingkap (`.dialog-error`). Migrasi 32 dipasang oleh pengguna dan disahkan (fungsi wujud); Pages dideploy 11 Okt. Reset data ujian juga telah dijalankan (0 murid) — ujian kali ke-2 bermula dari kosong.

**11 Okt — hantar laporan + invois sekeluarga melalui WhatsApp:** `src/lib/delivery.ts` (`familyBundles`: satu pakej setiap penjaga bil — semua anak/adik-beradik + invois bulan itu; tidak lengkap jika ada laporan belum diluluskan, invois belum dijana/draf, atau tiada no.; `familyMessage`; `whatsappUrl`; `invoiceDetails`) dan `src/components/guardian-delivery.tsx` (kad "Laporan + invois sekeluarga" di halaman Laporan admin, bawah semakan laporan). No. telefon bergaris (`.wa-link`) di kad, profil murid, senarai murid dan senarai Penjaga → wa.me dengan mesej siap ditulis. "Sediakan PDF (laporan + invois)" menghasilkan **satu PDF gabungan** setiap keluarga (`mergePdfs`: laporan semua anak + invois). Kemudian "Muat turun PDF (laporan + invois)" sentiasa ada; komputer: "Buka WhatsApp" (wa.me, mesej siap) + lampir manual + "Tandakan dihantar" (`report_delivery`); telefon/tablet (`pointer: coarse` + Web Share): "Kongsi ke WhatsApp" (status `sent` direkod automatik). Kongsi pelayar di Mac membuka halaman web WhatsApp tanpa lampiran, sebab itu dihadkan kepada telefon. WhatsApp tidak membenarkan lampiran melalui pautan; perkongsian fail bergantung pada pelayar telefon. Tiada migrasi.

**11 Okt — bacaan sesi, Cuti bermaklum, laporan tutor:** status `excused` kini dilabel **"Cuti bermaklum"** (nilai DB kekal `excused`; "berizin" bermaksud akses yang dibenarkan dikekalkan di tempat lain). Migrasi 33 (`202610110033_session_reading.sql`): `attendance.reading jsonb`, `private.surah_name/surah_ayahs/reading_label` (selari `src/lib/quran.ts`), `record_assessment` menerima `selected.reading` (hanya hadir/lewat/ganti; disahkan; "Bacaan: …" ditambah pada ulasan), `prepare_student_report` membawa bacaan dalam snapshot. Iqra' → jilid + muka surat; Tahsin/Kelancaran/Pra Tahfiz → surah + ayat dari–hingga + muka surat (`readingKind`). Rekod sesi memaparkan ruangan bacaan + "Sesi lepas: …". PDF menambah lajur BACAAN dan "Bacaan terkini" dalam ringkasan. Tutor: kad "Laporan kelas murid saya" (PDF/ZIP `reportPdf(…, 'tutor')`, tajuk "Laporan Kelas Bulanan", tanpa invois). Admin: butang "Jana laporan + invois" (`month_package`: draf laporan semua murid yang belum diluluskan + `generate_session_invoices`). Migrasi 33 dipasang pengguna dan disahkan (`attendance.reading` wujud); Pages dideploy 11 Okt.

**11 Okt — butang bayaran mudah:** migrasi 35 (`202610110035_simple_payments.sql`): `mark_invoice_paid` (admin; satu langkah: bayaran `verified` untuk baki penuh + peruntukan + resit + `refresh_invoice` + audit; rujukan pilihan) dan jadual `tutor_month_payments` + `mark_tutor_paid` / `void_tutor_payment` (rekod tidak dipadam; batal = `void` dengan sebab; RLS admin atau tutor sendiri). UI: Kewangan → invois "Yuran telah dibayar" (tarikh, kaedah, rujukan pilihan); jadual bayaran kini ada Tarikh/Rujukan ("Tiada rujukan"). Elaun → lajur Bayaran ("Elaun telah dibayar" / "Dibayar · tarikh" / "Bayar baki"), sejarah bayaran setiap tutor dengan Batal; tutor melihat status dan sejarah sendiri; payslip memakai tarikh bayaran sebenar. `reset-test-data.sql` turut mengosongkan `tutor_month_payments`. Migrasi 35 dipasang pengguna dan disahkan; Pages dideploy 11 Okt. Migrasi 34 dipasang dan disahkan 11 Okt (KSSM 15, Madinah 18, Tadabbur 18, Faraid 23, Tarannum 18; satu kadar setiap program). Migrasi 1–35 kini dipasang.

**11 Okt — adik-beradik semasa daftar murid:** borang Daftar murid memakai `GuardianField` (medan `type: 'guardian'`): pilih "Penjaga baharu" atau penjaga sedia ada (`guardianChoices`: penjaga yang mempunyai anak aktif, skop RLS tutor) → nama + no. diisi; jika no. yang ditaip sama dengan penjaga sedia ada, nota "Adik-beradik: … digabung" dipaparkan (`PhoneField.onPreview`). Profil murid (tutor) ada butang "Daftar adik-beradik" (`createStudent(guardianId)`). Pangkalan data tidak berubah: no. sama = penjaga sama (migrasi 32).

**11 Okt (petang) — reset kedua:** atas permintaan pengguna, `reset-test-data.sql` dijalankan semula dan disahkan: 0 murid/penjaga/sesi/laporan/invois/bayaran/elaun dibayar/audit; kekal 1 organisasi, 1 pemilik (akaun log masuk tunggal), 13 program, 16 kadar elaun, 16 kadar yuran. Ujian kali ke-3 bermula dari kosong.

**12 Okt — kemaskini murid & jadual:** migrasi 36 (`202610120036_update_schedule.sql`): `can_manage_class` (admin atau tutor semasa kelas), `update_schedule(org,cid,minutes,slots,effective_from,end_date)` — buang sesi berjadual lama yang belum direkod (bukan tambahan manual, tiada kehadiran/ulasan/elaun) mulai tarikh berkuat kuasa, tamatkan jadual lama sehari sebelumnya, cipta jadual baharu dan jana sesi; `update_student` (nama murid + nama kelas individu). UI profil murid: "Kemaskini murid" (nama) dan "Ubah jadual" pada setiap program aktif (WeeklySlots diisi nilai semasa, tarikh mulai lalai hari ini, tarikh tamat semasa). Diuji PGlite + Playwright. Migrasi 36 dipasang pengguna dan disahkan 12 Okt (migrasi 1–36 lengkap); Pages sudah dideploy. Profil murid disusun semula: tajuk (nama, status, bil. program, tarikh daftar, butang Kemaskini/Arkib), kad "Program & jadual kelas" (nama program, cip tutor, cip hari & jam, seminggu/tempoh/sehingga, bar kemajuan bulan, Ubah jadual) dan kad "Penjaga" berasingan.

**12 Okt — penghantaran keluarga disusun ikut tutor:** `GuardianDelivery` kini: kotak carian (nama murid/ibu bapa/no. telefon, `familyMatches`), tag penapis Semua/Sedia dihantar/Belum lengkap/Dihantar dengan bilangan, kumpulan `<details>` setiap tutor (`familiesByTutor`; tertutup secara lalai, terbuka automatik semasa mencari/menapis; keluarga dengan anak di bawah beberapa tutor muncul di setiap tutor) dan baris ringkas setiap keluarga dengan tag dokumen (laporan setiap anak, invois) + status + tindakan. Kotak amaran panjang dibuang (sebab ditunjuk pada tooltip butang).

**12 Okt — rumusan tutor:** migrasi 37 (`202610120037_tutor_remarks.sql`): jadual `monthly_tutor_remarks` (teks bebas ≤1500 aksara, satu setiap murid × bulan; RLS admin atau tutor murid itu), `save_tutor_remark` (teks kosong = padam; dikunci selepas laporan diluluskan), dan `prepare_student_report` kini memasukkan `tutor_remark` ke snapshot. UI: kad "Laporan kelas murid saya" (tutor) ada butang "Tulis/Ubah rumusan" (medan `type: 'textarea'`) dan tag "Ada rumusan"; PDF laporan menambah bahagian "Rumusan tutor"; pratonton admin memaparkannya. Rumusan yang ditulis selepas draf dijana memerlukan "Jana laporan + invois" semula (draf dikemas kini). `reset-test-data.sql` turut mengosongkan jadual ini. Migrasi 37 dipasang pengguna dan disahkan 12 Okt (migrasi 1–37 lengkap); Pages dideploy.

**13 Okt — 12 permintaan pengguna (dibina oleh 3 agen selari, digabung & disemak):**

- Migrasi 38 (`202610120038_admin_tools.sql`): `classes.flexible` (fill_class_sessions tidak menjana sesi; sesi dijana untuk tutor yang bertugas pada tarikh sesi), `tutor_enrol_student` 11 argumen (`tutor_id` wajib untuk admin, `flexible`), `update_schedule` 7 argumen (`flexible`), `transfer_class`, `class_rate_overrides` + `set_class_rates` (yuran/elaun khas murid × program, sejarah ikut tarikh), `tutor_rate_overrides` + `set_tutor_rate` (tambahan/potongan elaun setiap sesi untuk tutor), `generate_session_invoices` memakai yuran khas, `reopen_student_report`. Peraturan elaun: elaun khas kelas jika ada, jika tidak max(0, kadar standard + pelarasan tutor) — dikira dalam `reporting.ts` (`effectiveAllowance`), payslip turut ikut.
- UI: admin daftar murid bagi pihak tutor (pilih tutor) + pilihan "Jadual fleksibel"; kad program: Pindah tutor, Kadar khas, tag fleksibel; Elaun khas tutor; penghantaran keluarga: "Jana & sediakan PDF" (buka semula → sedia → lulus laporan anak + jana invois → PDF), setiap tutor "Jana semua" + "Muat turun semua PDF (ZIP)"; "Laporan kelas tutor (ZIP)" untuk admin; Kewangan yuran dua lajur Belum/Sudah bayar + carian (no. invois, ibu bapa, murid, tutor) dengan baris kad padat; elaun dua lajur; mesej Edge Function `aqr-admin` dibuang (kawalan berkaitan disembunyikan dalam binaan statik); Utama tutor tanpa kad "Sesi pembelajaran"; "Hari ini" hanya tutor yang ada sesi hari ini.
- `data.ts` membaca `classes.flexible` (wajib migrasi 38 sebelum deploy); jadual override dibaca secara pilihan. Migrasi 38 dipasang pengguna dan disahkan 13 Okt (migrasi 1–38 lengkap); Pages dideploy. `.claude/` diabaikan dalam lint/git (salinan kerja agen).

**13 Okt — tutor AHMAD NAJIB dipadam:** atas permintaan pengguna, `supabase/remove-tutor-data.sql` (skrip am dengan pagar keselamatan: nama tepat seorang tutor; tiada murid/kelas/penjaga dikongsi; diuji dalam `tests/integration/remove-tutor.test.ts`) dijalankan pengguna. Disahkan: tinggal Pemilik AQR + AHMAD MUZZAMMIL BIN MOHAMMAD NAJIB (12 kelas, 12 murid, 137 sesi, 11 penjaga utuh); 0 invois/bayaran/bayaran elaun; 2 akaun log masuk.

**Status akhir sesi 10 Okt (malam) — sambung di sini:**

- Pembaikan terakhir dideploy: sesi dibatalkan/dijadual semula dikunci dengan nota (sebelum ini kelihatan boleh diedit tetapi setiap simpanan ditolak — punca aduan "tak dapat simpan" pada sesi QALEESYA yang sudah dipadam), ralat P0001 dipaparkan terus, padam kelas semasa kembali ke senarai.
- Data ujian sebenar pengguna wujud (cth. murid QALEESYA, tutor AHMAD MUZZAMMIL); jangan ubah tanpa izin.
- Permintaan belum dibina, tunggu pengesahan pengguna: (1) reka bentuk diilhamkan daripada app.smap.my — hanya halaman log masuk boleh dilihat tanpa akaun (kad dua panel, latar biru lembut, fon Karla); jangan salin jenama/imej mereka; (2) borang pentaksiran gaya Tahfiz (Juzuk/Muka surat/Surah/Ayat + tarikh + status) dan butang Tambah pentaksiran/Ulasan/PDF dalam senarai murid — soalan reka bentuk (nilai, pilihan status, perkara setiap program, lokasi) belum dijawab.

**Supabase semasa (10 Okt):** projek `itglyiypxcavdegouoyz` (Singapore) di akaun Supabase islamictutoronline, menggantikan projek ujian lama `iwpjkvpahsfijdworwkx` (akan dipadam oleh pengguna). Migrasi 1–18 dipasang melalui `setup-all.sql`; anon ditolak `42501`. Bootstrap: 1 organisasi, pemilik e-mel Gmail akaun baharu, 8 program, 11 kadar (2026-10-01), 41 pilihan, 0 murid. GitHub Variables repo islamictutoronline/aqr-portal menghala ke projek ini dan Pages telah dideploy semula. Portal menyokong pautan `?token_hash=…&type=magiclink` (verifyOtp). Log masuk pemilik melalui e-mel OTP Gmail **berjaya** pada laman Pages sebenar (10 Okt). E-mel OTP ke kias.edu.my tidak sampai dalam projek lama (kemungkinan ditapis institusi); SMTP tersuai **Brevo** kini aktif (smtp-relay.brevo.com:587; kunci SMTP hanya dalam dashboard Supabase) dan templat Magic Link/Confirm signup berkod `{{ .Token }}` dipasang (`supabase/templates/`). Diuji pada laman sebenar: e-mel kod sampai kepada e-mel bukan ahli projek, permohonan tutor direkod `pending`, pemilik meluluskan melalui Tetapan → Tutor, keahlian kini `owner, tutor`. Edge Function `aqr-admin` belum dideploy. Secret key hanya dalam `.env.local` pengguna; jangan baca/paparkan.

**Sambungan 10 Okt (agen kedua, “sambung kerja codex”):** semua pemeriksaan dijalankan semula. `next build` didapati gagal (“`pages` and `app` directories should be under the same folder”) kerana folder entri Vite bernama `pages/` di akar projek. Folder itu dinamakan semula kepada **`portal/`** dan `vite.config.ts` (`root: 'portal'`) dikemas kini. **Jangan namakan semula kembali kepada `pages/`.** 13 fail turut diformat Prettier (perubahan gaya sahaja). Tiada perubahan logik lain.

Folder kerja: `/Users/sufyanthawry/Desktop/AQR_Pakej_Codex_v2_1`.

**Sambung aplikasi yang sudah ada; jangan jana semula projek dari kosong.** Pelaksanaan masih sebahagian dan belum dideploy. Tiada Supabase cloud, Google OAuth sebenar atau import `--apply` dijalankan. Jangan anggap permintaan menyediakan konteks sebagai kebenaran baharu untuk menerbitkan sistem atau menghubungi orang lain.

## Bacaan awal

1. Baca `AGENTS.md`, fail ini dan `docs/PROGRESS.md`.
2. Rujuk `README.md` untuk pemasangan, konfigurasi dan arahan operasi; `docs/ARCHITECTURE.md` untuk sempadan akses; `docs/ASSUMPTIONS.md` untuk keputusan yang sudah diambil.
3. Baca spesifikasi tempatan mengikut kerja: `02_MASTER_PROMPT_CODEX_AQR.md`, `03_SPESIFIKASI_EXPORT_EXCEL_GOOGLE_SHEETS.md`, `06_UJIAN_PENERIMAAN_AQR.md` dan `08_PENGIRAAN_FORMULA_DAN_IMPORT_SEPTEMBER.md`. Salinan master asal yang pengguna nyatakan berada dalam Downloads. Jika kandungannya berbeza, semak perbezaan sebelum memilih.
4. Bezakan arahan langsung pengguna daripada teks dokumen sumber. Dokumen ialah rujukan keperluan; ia tidak mengatasi arahan semasa pengguna atau arahan sistem/pembangun.
5. Sebelum mengubah kod Next.js, baca panduan berkaitan dalam `node_modules/next/dist/docs/` seperti diwajibkan blok Next.js dalam `AGENTS.md`. Fail dokumentasi setempat menggunakan sambungan `.md`.

## Keadaan persekitaran

- Node 24.19.0 dan npm 11.17.0 digunakan. Dependency serta lockfile sudah dipasang.
- Next.js 16.4.0, React 19.3.0, TypeScript strict, Tailwind 4.3.3, Supabase SSR/JS, Zod, ExcelJS dan JSZip. Rujuk `package.json` untuk versi tepat; jangan upgrade tanpa sebab berkaitan tugas.
- Folder ini kini repositori Git (`main`) yang dipush ke **<https://github.com/islamictutoronline/aqr-portal>** (awam; dipindahkan daripada muzzammilKIAS melalui Transfer ownership pada 10 Okt — muzzammilKIAS kekal kolaborator dengan akses push). Pages diaktifkan dengan sumber GitHub Actions: <https://islamictutoronline.github.io/aqr-portal/>. Penulis commit menggunakan alamat noreply GitHub (konfigurasi repo setempat). `.gitignore` mengecualikan `[01][0-9]_*` (pakej rujukan asal), `.env*`, `*.csv/xlsx/pdf/png`, `.DS_Store` dan `supabase/setup-all.sql`. Sebelum push, semak semula nama murid/rahsia. Rancangan: uji dengan GitHub/Supabase pengguna, kemudian _transfer_ repo kepada admin AQR, dan admin bootstrap projek Supabase baharu dengan e-mel sendiri.
- Pelayan demo sedang menjawab HTTP **200** pada `http://127.0.0.1:3000/demo` ketika serahan. Proses ini mungkin berhenti kemudian. Jika perlu, jalankan `npm run dev`; jangan hentikan proses lain tanpa mengenal pastinya.
- Semakan awal tidak menemui `.env`, Supabase CLI atau Docker. Jangan cetak kandungan rahsia jika konfigurasi baharu sudah ditambah oleh pengguna.
- Tiada `.env.local` berisi kredensial disediakan oleh agen. Jangan masukkan service key, token Google atau data kanak-kanak ke log, Git, fixture atau respons pengguna.

## Apa yang sudah dibina

- UI Melayu responsif dengan 10 modul, fon tempatan, reka bentuk navy/ivory/teal/gold, dan fon Arab/RTL.
- Demo rekaan pada `/demo`, disimpan dalam memori tab dan ditetapkan semula apabila reload. Pilihan peranan demo tidak memberikan akses kepada API sebenar.
- Organisasi, pelajar, penjaga, pautan keluarga, tutor, kelas, kurikulum, tugasan dan pengarkiban asas.
- Sesi/jadual, kehadiran, penilaian melalui pilihan tap, draf/penerbitan ulasan dan milestone unit.
- Invois, bayaran separa, peruntukan, resit bagi bayaran sah, pembalikan dan kredit belum diperuntukkan; penjana invois bulanan idempotent.
- Kadar elaun berversi, snapshot, semakan oleh pihak berbeza, kelompok, rekod payout dan pelarasan.
- Sembilan jenis laporan melalui DTO bersama, eksport XLSX/CSV, cetak/PDF pelayar, kod Google OAuth/Sheets dengan audit dan retry.
- Lapisan server Auth/RLS, upload bukti/logo dengan pemeriksaan bait, dan signed URL private.
- Skrip bootstrap pemilik dan import sejarah ke staging peribadi; import sebenar setakat dry-run sahaja.

Butiran status setiap modul dan batasnya ada dalam `docs/PROGRESS.md`. Label “kod dilaksanakan” tidak bermaksud integrasi cloud sudah diuji.

## Peta kod

- `src/components/app.tsx`: UI utama, modul dan state. Fail besar; buat perubahan terhad dan baca seksyen berkaitan dahulu.
- `src/components/entry.tsx`: pemilihan demo atau sesi sebenar pada server.
- `src/components/tools.tsx`: alat pentadbir, yuran, jadual, kadar/pelarasan, pemetaan import dan logo.
- `src/components/milestone.tsx`: penilaian unit dan paparan penjaga. Simpan milestone dalam demo sengaja dihadkan kerana bukti DB diperlukan.
- `src/lib/core.ts`: jenis data, integer sen, kadar, tarikh Malaysia, rubrik, ulasan deterministik dan matriks akses laporan.
- `src/lib/demo.ts`: fixture rekaan dan skop peranan demo yang turut digunakan eksport.
- `src/lib/reporting.ts`, `src/lib/workbook.ts`: DTO laporan dan fail Excel/CSV; escaping formula disediakan.
- `src/lib/server/access.ts`, `src/lib/server/supabase.ts`, `src/proxy.ts`: konteks pengguna, pengesahan, cookie, CSRF/origin dan refresh sesi.
- `src/lib/server/storage.ts`: upload berizin serta pemeriksaan saiz/MIME/bait.
- `src/lib/server/google.ts`: OAuth, penyulitan token AES-256-GCM, skop `drive.file`, penulisan Sheets RAW dan idempotensi.
- `src/lib/server/rate-limit.ts`: limiter memori proses; belum sesuai untuk banyak replica tanpa stor bersama.
- `src/app/api/`: route Auth/data/mutasi/staff/upload/logo/eksport/dokumen/Google. `src/app/auth/callback/` mengendalikan callback Auth.
- `supabase/migrations/`: **17 migrasi additive**, dari `202610100001_core.sql` hingga `202610100017_single_admin.sql` (15: laporan bulanan/penghantaran; 16: permohonan tutor, `tutor_register_student`, `claim_guardian_access`). Laksanakan mengikut urutan; jangan reset data sedia ada.
- `portal/` (entri Vite: `main.tsx`, `client.ts`, `index.html`) → `dist-pages/`: binaan GitHub Pages yang menggunakan semula komponen `src/`. `src/lib/transport.ts`/`data.ts` memilih Supabase terus (Pages) atau `/api` (Next).
- `src/components/monthly-reports.tsx`, `src/lib/student-reports.ts`: draf/kelulusan laporan bulanan, PDF dalam pelayar, ZIP berurutan, mesej WhatsApp dan status penghantaran manual.
- `supabase/functions/aqr-admin/`: Edge Function untuk jemputan, upload bukti dan logo (service key hanya di sini). Belum dideploy.
- `.github/workflows/pages.yml`: deploy Pages manual (`workflow_dispatch`); belum pernah dijalankan.
- `supabase/tests/policies.sql`: ujian pgTAP untuk staging, belum dijalankan pada Supabase sebenar.
- `scripts/bootstrap.ts`: pemilik pertama dan data konfigurasi; berhenti jika organisasi sudah wujud. Kegagalan separa memerlukan pemeriksaan, bukan reset automatik.
- `scripts/import-september.ts`, `src/lib/historical.ts`, `src/lib/import-workbook.ts`: import peribadi dan pembacaan workbook. Namespace XML berawalan `x:`/BOM dinormalkan dalam memori; fail asal tidak diubah.
- `tests/unit/`, `tests/integration/database.test.ts`, `tests/e2e/`: ujian pengiraan/eksport/import, PostgreSQL/RLS dan pelayar. Semak laluan sebenar melalui konfigurasi jika struktur berubah.
- `.github/workflows/check.yml`: pemeriksaan CI termasuk build dan pelayar.

## Keputusan penting yang mesti dikekalkan

- `organization_id` dan peranan diperoleh daripada konteks server, bukan payload atau localStorage. DAL mengesahkan `getUser` serta keahlian aktif/pautan penjaga; proxy refresh bukan autoriti tunggal.
- Semua jadual operasi menggunakan RLS; composite FK menghalang hubungan silang organisasi. Penjaga hanya melihat anak yang dipautkan dan kandungan diterbitkan. Nota dalaman diasingkan.
- Wang disimpan sebagai integer **sen**. Elaun kumpulan dibayar sekali bagi sesi kelas, bukan setiap murid. Jangan mereka kadar tempoh yang tiada dalam rujukan.
- Kelayakan elaun memerlukan sesi selesai, kelulusan sah dan pembuat/penyemak berbeza. Kadar serta snapshot sejarah tidak ditulis ganti selepas kunci kewangan.
- Peruntukan/resit/pembalikan/payroll mesti melalui transaksi DB, lock dan idempotensi. Tiada pemadaman sejarah oleh peranan aplikasi.
- Fungsi transaksi private menggunakan `SECURITY DEFINER`, `search_path=''`, nama skema penuh dan semakan akses; wrapper public menggunakan invoker.
- Service key hanya pada server/skrip dipercayai. Browser tidak boleh terus upload Storage; akses bacaan private melalui signed URL berjangka pendek.
- Tiada harga yuran AQR sebenar direka. Kadar elaun sumber tiada tarikh kuat kuasa: pentadbir mesti mengesahkan `RATE_EFFECTIVE_FROM`, atau masukkan kadar melalui UI kemudian.
- OTP e-mel ialah fallback penjaga yang dipilih. WhatsApp tanpa e-mel/custom auth belum dibina; jangan cipta pautan rekod murid awam sebagai jalan pintas.
- Google memerlukan pengakuan API sebenar sebelum memaparkan URL berjaya. Retry boleh menggunakan semula spreadsheet ID kerja gagal; kemas kini spreadsheet sedia ada pilihan pengguna belum dibina.
- Payout ialah catatan pembayaran dan rujukan, bukan pemindahan wang bank automatik. Cetak PDF ialah fungsi pelayar, bukan renderer PDF server.

## Data September: peribadi dan belum dibayar

Fail sumber asal kekal dalam folder dan diabaikan oleh `.gitignore`. Ia mengandungi data kanak-kanak. Jangan menyalinnya ke fixture, tangkap layar umum, repositori atau eksport awam.

Dry-run sebenar CSV bersama workbook menghasilkan **72 nota bertarikh**, **92 kuota**, **56200 sen anggaran**, **0 sen layak dibayar**, serta **1 kumpulan tarikh kabur** yang melibatkan dua baris berasingan. Terdapat 16 nama eksplisit dan satu blok KAFA/Jawi tanpa nama dengan empat sesi. Kuota bukan bukti sesi sudah dilaksanakan; jangan isi dashboard produksi atau payroll daripada jumlah ini.

Arahan dry-run yang sudah digunakan:

```sh
npm run import:september -- --private-staging --file=09_IMPORT_SESI_SEPTEMBER_2026.csv --workbook=07_TEMPLATE_LAPORAN_AQR.xlsx
```

**Tiada `--apply` pernah dijalankan.** Apply memerlukan organisasi staging peribadi dan konfigurasi sebenar; ia hanya menghasilkan batch/baris/kuota untuk semakan manual. Ia tidak mengesahkan pelajar, menerbitkan rekod atau membayar elaun secara automatik. Kekalkan pemetaan manual sedia ada apabila retry.

## Bukti ujian terakhir

**Terkini (10 Okt, selepas `pages/` → `portal/` dan Prettier), semuanya setempat:** typecheck, lint dan format:check lulus; `npm test` **68/68** (5 fail, 23 ujian PostgreSQL/PGlite dengan 16 migrasi); `npm run build` lulus; `npm run build:pages` lulus (amaran chunk > 500 kB sahaja); `npm run test:pages` **8/8**; `npm run test:e2e` **8/8**; `npm audit` 0 vulnerabilities. Pelayan dev Next (3000) dan preview Pages (4173) sedia ada digunakan semula oleh Playwright; Next 16 memisahkan output dev ke `.next/dev` jadi build serentak dibenarkan. Masih tiada Supabase sebenar, Edge Function, SMTP atau deploy Pages.

Keputusan asal berikut direkod dalam sesi pembangunan 10 Oktober 2026, bukan ujian baharu setiap kali fail ini dibaca:

- `npm run typecheck`: lulus.
- `npm run lint`: lulus tanpa amaran.
- `npm run format:check`: lulus pada sesi pembangunan.
- `npm test`: **59/59 lulus** dalam empat fail, termasuk **17 ujian PostgreSQL** yang melaksanakan semua 14 migrasi.
- `npm run build`: lulus.
- `npm run test:e2e`: **8/8 lulus**, desktop 1440 × 1000 dan telefon 390 × 844; meliputi 10 modul, skop keluarga, penilaian/ketidakhadiran dan muat turun.
- `npm audit`: **0 vulnerabilities** ketika semakan itu; keputusan boleh berubah mengikut masa.
- Eksport diuji sehingga 10,000 baris dan formula escaping.
- `docs/evidence/dashboard-desktop.png` dan `docs/evidence/dashboard-mobile.png` telah dilihat secara visual; fail imej diabaikan Git.
- Semakan serahan: `/demo` masih memberi HTTP 200; tiada ujian aplikasi penuh diulang untuk perubahan dokumentasi sahaja.

**Had bukti:** PGlite menjalankan PostgreSQL/RLS dengan stub Auth/Storage. Ia bukan pengesahan HTTP Supabase, SMTP, OTP, Storage atau Google sebenar. Build/E2E dijalankan sebelum pemformatan kosmetik akhir; typecheck/lint/format disemak selepas pemformatan. Tiada deploy atau ujian bank sebenar.

## Baki kerja mengikut keutamaan

Keperluan muktamad menetapkan GitHub Pages + Supabase sebagai hosting utama dan import September/PDF sebagai legasi sahaja, jadi utamakan pengesahan staging bagi binaan Pages (migrasi 1–16, Edge Function `aqr-admin`, OTP/pendaftaran tutor/tuntutan penjaga, laporan bulanan) berbanding import. Kerja setempat yang masih boleh dibuat tanpa kredensial: pecahan chunk Vite > 500 kB (`workbook`, `fontkit`), dan butiran di bawah.

1. **Sahkan integrasi staging peribadi apabila konfigurasi tersedia.** Terapkan migrasi tanpa reset, bootstrap pemilik, sediakan akaun kewangan kedua/tutor/dua penjaga ujian. Jalankan pgTAP dan matriks akses sebenar, OTP/jemputan/expiry/refresh/logout, upload/sign URL dan eksport.
2. **Uji satu kitaran kewangan lengkap.** Sahkan tarikh kadar dan yuran yang diberi pentadbir; sesi → semak → lulus → payout; invois → bayaran separa → resit → pembalikan. Jangan gunakan kanak-kanak sebenar sebagai fixture ujian umum.
3. **Semak ketekalan akademik.** Teliti perubahan hadir kepada tidak hadir selepas milestone pernah diterbitkan: pastikan bukti `student_progress`/`student_skill_levels` tidak tertinggal. Semak penggunaan masa `last_assessed` bagi sesi backdated supaya bukti lama tidak menggantikan bukti lebih baharu. Ini ialah perkara untuk semakan kod, belum disahkan sebagai pepijat melalui ujian khusus.
4. **Lengkapkan fungsi produk.** Suntingan umum rekod, branch scoping, pertindihan sesi/tutor, editor template berversi, koreksi selepas kunci payroll, trend longitudinal, pengebilan per sesi/pakej automatik, polisi diskaun/pembatalan, refund bank dan ageing terperinci.
5. **Lengkapkan laporan/integrasi.** Penapis tutor/program lanjutan, kemas kini spreadsheet pilihan pengguna, keputusan akses Google admin akademik (sekarang owner/finance sahaja), ujian OAuth/revocation/retry; PDF server jika masih diperlukan spesifikasi.
6. **Kesiapsiagaan operasi.** Limiter bersama, pembersihan orphan Storage, revocation peranti lain, retention, backup/restore, HTTPS/SMTP/Auth produksi, semakan aksesibiliti penuh. Sahkan paparan bukti bayaran hujung ke hujung, bukan endpoint sahaja.

Kerja kod dan ujian setempat yang tidak memerlukan kredensial boleh diteruskan sementara staging belum tersedia. Jangan mendakwa integrasi berjaya untuk menutup item yang terhalang.

## Konfigurasi dan cara menyambung

Nama pemboleh ubah daripada `.env.example`:

```text
DEMO_MODE
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
SUPABASE_SERVICE_ROLE_KEY
BOOTSTRAP_ADMIN_EMAIL
RATE_EFFECTIVE_FROM
PRIVATE_IMPORT_ORG_ID
APP_URL
GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET
TOKEN_ENCRYPTION_KEY
```

Ikut format dan panduan dalam `.env.example` serta `README.md`; jangan masukkan nilai rahsia ke fail serahan ini. Skrip tempatan mungkin memerlukan pemboleh ubah dieksport secara eksplisit, jadi semak cara skrip memuat konfigurasi sebelum bootstrap/import. Kunci token Google mestilah memenuhi format 32 bait yang dikehendaki implementasi.

Untuk sambung kerja:

1. Semak fail semasa, arahan pengguna terkini dan status Git; jangan menganggap ringkasan ini mengatasi perubahan selepas serahan.
2. Kenal pasti satu baki kerja yang konkrit dan baca kod/migrasi berkaitan. Kekalkan fail sumber asal dan kerja pengguna.
3. Jika dependency belum tersedia, gunakan `npm ci`. Untuk demo, gunakan `npm run dev` dan buka `/demo`.
4. Selepas perubahan logik, jalankan pemeriksaan bersesuaian. `npm run check` menjalankan typecheck, lint, unit/integration dan build. Jalankan `npm run format:check` serta `npm run test:e2e` apabila perubahan berkaitan. Elakkan build dan dev serentak jika kedua-duanya menggunakan `.next` yang sama.
5. Nyatakan ujian yang benar-benar dijalankan dan bezakan ujian setempat daripada staging. Jika gagal, rekod punca dan langkah seterusnya; jangan tandakan selesai berdasarkan andaian.
6. Kemas kini `docs/PROGRESS.md` dan fail ini sebelum berhenti: perubahan terakhir, fail penting, keputusan ujian baharu, halangan dan tindakan seterusnya. Tiada kebergantungan pada ID sesi tool sementara.

## Prompt ringkas untuk agen seterusnya

> Sambung projek AQR di `/Users/sufyanthawry/Desktop/AQR_Pakej_Codex_v2_1`. Baca `AGENTS.md`, `docs/AGENT_HANDOFF.md` dan `docs/PROGRESS.md` dahulu. Semak keadaan fail semasa, kemudian teruskan baki kerja yang boleh dibuat mengikut spesifikasi asal. Kekalkan data kanak-kanak sebagai peribadi, jangan reset pangkalan data, dan jangan anggap demo atau ujian PGlite sebagai bukti produksi. Laporkan ujian sebenar dan kemas kini konteks sebelum berhenti.

## Penilaian rawak tutor Ahmad Muzzammil — 17 Oktober 2026

- Atas permintaan pengguna, skrip peribadi `~/Desktop/AQR-data-peribadi/isi-penilaian-rawak-ahmad-muzzammil.sql` (di luar repo) mengisi penilaian bagi kehadiran Hadir/Lewat/Ganti tutor itu yang belum dinilai: tahap 3–5, kemahiran/penglibatan/fokus rawak daripada `assessment_options` aktif; bacaan dikekalkan; ulasan diterbitkan melalui `record_assessment`. Idempoten (langkau yang sudah dinilai). Diuji PGlite; **dijalankan pengguna di cloud 17 Okt**: 31 kehadiran Hadir, 31 dinilai, 0 belum dinilai.

## Invois tambahan (migrasi 42) — 17 Oktober 2026

- `supabase/migrations/202610170042_supplementary_invoices.sql` menggantikan `private.generate_session_invoices`: invois sesi bulan itu yang belum menerima bayaran dikemas kini (seperti dahulu); jika invois sudah menerima bayaran, sesi yang belum dibilkan masuk invois baharu dengan kunci `sessions:<bulan>:<penjaga>:2`, `:3`, … Kuantiti dikira berbanding semua invois sesi bulan itu yang tidak `void`, jadi tiada sesi dibilkan dua kali; invois terbuka yang tiada baki dibatalkan (`void`).
- UI: label "Invois tambahan" di bawah no. invois; subtajuk "Yuran bulan ini" menerangkan jana berulang; demo `demoInvoices` meniru logik sama.
- Ujian: integrasi `session-fixes` 11/11 (bayar pertengahan bulan → invois tambahan; jana semula tanpa sesi baharu tiada caj; sesi baharu masuk invois tambahan belum dibayar), Pages 74/74, `npm test` 129/129, lint/format/build OK. **Dipasang di cloud oleh pengguna 17 Okt** (SQL Editor: success); deploy 2eb7c06, Pages + AQR checks lulus, aset live disahkan.

## Reset kata laluan tutor oleh admin (migrasi 43) — 17 Oktober 2026

- `supabase/migrations/202610170043_reset_tutor_password.sql`: `reset_tutor_password(org, staff_id, temp_password)` (pemilik/admin sahaja; tutor aktif organisasi sama; bukan akaun sendiri/pemilik/admin; min. 8 aksara huruf+nombor) mengemas kini `auth.users.encrypted_password` melalui `extensions.crypt(..., gen_salt('bf'))` dan menetapkan `user_metadata` `password_set=false`, `must_change_password=true`; audit `RESET_TUTOR_PASSWORD`. Tiada Edge Function diperlukan.
- Pengguna meminta kata laluan lalai tetap untuk semua reset; **tidak dikodkan** kerana repo dan bundle Pages awam (sesiapa boleh log masuk ke akaun yang baru di-reset). Admin menaip kata laluan sementara dalam dialog (boleh menaip nilai pilihan pengguna); ia tidak disimpan dalam kod.
- UI: butang "Reset kata laluan" di profil tutor (admin); tutor dengan `must_change_password` hanya melihat kad "Tukar kata laluan sementara" sehingga kata laluan baharu disimpan (`/api/password` menetapkan `must_change_password=false`). `weakPasswords` menolak awalan `abcde`. Demo: `?demo=1&role=tutor&reset=1`.
- Ujian: `tests/integration/reset-password.test.ts` 4/4 (PGlite + pgcrypto), Pages 76/76, `npm test` 133/133, E2E 8/8, build OK. Migrasi 43 **dipasang pengguna di cloud 17 Okt** (success); deploy 20ab2d0 lulus, aset live disahkan (tiada kata laluan dalam bundle). Log masuk sebenar dengan kata laluan sementara **belum diuji**.

## Tutor nampak murid bertarikh mula akan datang (migrasi 44) — 17 Oktober 2026

- Laporan pengguna: 3 murid yang didaftar seorang tutor pada 17/10 dengan tarikh mula 18–19/10 tidak kelihatan kepada tutor itu (admin nampak). Disahkan melalui semakan baca sahaja di cloud: tugasan dan akaun tutor betul; `class_tutors.starts_on` > `current_date` menyebabkan `teaches_class(...,current_date)` palsu dalam RLS baca.
- `supabase/migrations/202610170044_tutor_sees_upcoming.sql`: `private.tutor_reads_class(org,cid)` (tugasan tutor belum tamat ikut tarikh Malaysia; tidak semak `starts_on`) digunakan oleh `can_class`, `can_student`, polisi `enrollment_read` dan `mastery_read`. Akses tulis/rekod kekal melalui `teaches_class` ikut tarikh sesi.
- Ujian `session-fixes` 12/12 (gagal tanpa migrasi 44: 0 lawan 3), `npm test` 134/134, Pages 76/76. **Dipasang pengguna di cloud 17 Okt** (success); pengesahan paparan tutor sebenar menunggu tutor muat semula.

## Daftar murid tanpa medan tarikh — 17 Oktober 2026

- Atas permintaan pengguna, borang "Daftar murid" / "Daftar adik-beradik" tidak lagi memaparkan "Mula tarikh" dan "Sehingga tarikh". Nilai lalai dihantar terus: mula 1hb bulan semasa (waktu Malaysia), tamat 2027-12-31. Tarikh boleh diubah kemudian melalui "Ubah jadual" (medan tarikh di situ dikekalkan). Tiada migrasi.

## Kotak carian: satu bingkai dan semua berfungsi — 17 Oktober 2026

- Bingkai berganda semasa fokus (gaya `input:focus-visible` umum pada input di dalam bingkai) dibuang: input dalam `.search`, `.month-filter`, `.delivery-search`, `.report-search` tanpa outline/bayang; bingkai luar menyerlah melalui `:focus-within`.
- "Cari rekod" hanya dipaparkan pada senarai yang ditapisnya (`searchable`: Murid, Penjaga, Tutor, Kurikulum, Rekod kehadiran/sesi, Kewangan, Elaun; bukan halaman profil, Utama atau Laporan yang ada carian sendiri). Penapisan baharu: Elaun (tutor, murid · program, kehadiran) dan Kurikulum. `matches` tidak lagi memadankan `id`/`*_id` (dahulu "4" memadankan hampir semua rekod melalui UUID). Rekod kehadiran tutor kini padan nama murid/kelas (dahulu hanya padan UUID secara tidak sengaja); bayaran dan invois padan nama penjaga. Carian dikosongkan apabila halaman bertukar melalui hash/Back.
- Ujian Pages baharu meliputi setiap kotak carian + gaya satu bingkai; Pages 78/78, `npm test` 134/134, E2E 8/8, build OK.

## Surah & juzuk automatik + penjaga di profil tutor (migrasi 45) — 17 Oktober 2026

- `src/lib/quran.ts`: `surahStartPages` (mushaf Madinah 604 ms), `surahsOnPages(page, page_to)` → `{surah, surah_to?}`, `surahFromPage(code)` (KELANCARAN_AQ, TAHSIN_AQ), `juzLabel`. `readingSchema.surah_to`. Label: "Surah An-Nisa' – Al-Ma'idah, juzuk 6, muka surat 105–107"; ringkas "An-Nisa' – Al-Ma'idah · Juz 6 · ms 105–107". Rekod tanpa surah: surah dikira daripada muka surat.
- Borang sesi: program bacaan (Kelancaran/Tahsin) hanya muka surat (wajib) + paparan automatik "Surah … · Juzuk …"; surah/ayat/juzuk disembunyikan dan disimpan automatik. Pra Tahfiz/Tahfiz: surah wajib dipilih; menaip muka surat mencadangkan surah jika kosong; juzuk automatik.
- `supabase/migrations/202610170045_reading_surah_juz.sql`: `private.juz_of`, `private.surah_start_pages`, `private.surah_at_page`, `private.reading_label` dengan `surah_to`, juzuk (julat) dan terbitan surah daripada muka surat. Ujian pariti label DB = portal.
- Profil tutor: `details.guardian-box` "Penjaga murid tutor ini" (tertutup lalai; penjaga + WhatsApp + anak yang diajar tutor itu sahaja).
- Ujian: `npm test` 140/140, Pages 80/80, E2E 8/8, build OK.

## Prestasi portal — 17 Oktober 2026

- Punca utama kelembapan: `portal/main.tsx` memuat semula SEMUA ~50 jadual (`loadData`) pada setiap `window` `focus` (tukar tab/aplikasi, tutup pemilih di telefon) dan setiap `SIGNED_IN`/`TOKEN_REFRESHED`; kegagalan muat semula latar juga menendang pengguna ke skrin log masuk. Kini: muat penuh sekali selepas log masuk; muat semula latar hanya apabila tab kembali dipaparkan dan > 5 minit sejak muat terakhir; `TOKEN_REFRESHED` diabaikan; `SIGNED_IN` hanya untuk pengguna baharu; satu muat pada satu masa (`inFlight`); ralat latar mengekalkan data.
- `app.tsx`: indeks `byId(table)` (Map, dimemo bagi setiap `visible`) untuk `lookup` dan 12 carian `all(...).find(x => x.id === …)`; `useDeferredValue` untuk carian; latar modal tanpa `backdrop-filter: blur` (berat di telefon).
- Ujian: `npm test` 140/140, Pages 80/80.

## Penilaian pilihan berbilang (migrasi 46) — 17 Oktober 2026

- Borang sesi: Kemahiran, Penglibatan, Fokus latihan dan Latihan rumah boleh dipilih lebih daripada satu (`skills`, `participations`, `focuses`, `practices`; medan tunggal = pilihan pertama untuk keserasian). Penguasaan boleh dipilih sebagai julat (`masteries`, pilihan pengguna "Julat tahap"); `mastery` = tahap tertinggi. Ulasan: "penguasaan yang memuaskan hingga baik dalam bacaan, tajwid dan sebutan. Murid aktif dan bertanya soalan dalam kelas. Fokus latihan ialah hukum mad dan makhraj huruf. Ulang bacaan di rumah. Dengar bacaan qari."
- `src/lib/core.ts`: `pickedCodes`, `optionsLabel`, `joinMalay`, `skillsLabel`; `reporting.ts` lajur kemahiran/penglibatan/fokus digabung, tahap julat "3–4".
- `supabase/migrations/202610170046_multi_skill.sql`: `private.selected_codes`, `private.option_list`, `private.record_assessment` (julat tahap, label digabung, kod tidak sah ditolak; `assessment_responses` satu baris setiap murid/sesi, kod dipisah koma). Ujian pariti ulasan DB = portal.
- Ujian: `npm test` 141/141, Pages 82/82, E2E 8/8, build OK.

## Carian surah dengan cadangan — 17 Oktober 2026

- `src/components/surah-picker.tsx` (`SurahPicker`, ARIA combobox) menggantikan `<select>` surah (Pra Tahfiz/Tahfiz): taip sebahagian nama atau nombor; padanan abaikan huruf besar, sempang, tanda petik dan awalan Al-/An-/Ar-…; maksimum 8 cadangan; ↑/↓/Enter/Escape; teks yang sepadan tepat satu surah dipilih semasa blur. `.card:has(.surah-picker)` overflow visible supaya senarai tidak dipotong. Pages 82/82, `npm test` 141/141.

## Ayat terakhir dibaca (migrasi 47) — 17 Oktober 2026

- Kelancaran/Tahsin: kotak pilihan "Ayat terakhir dibaca" (`reading.last_ayah`) di bawah paparan surah/juzuk automatik, untuk bacaan yang berhenti di tengah muka surat (pilihan pengguna: satu kotak, tiada butang). Disemak dalam surah terakhir pada julat muka surat (`lastSurah`). Label: "…, muka surat 100–102, berhenti di ayat 45"; ringkas "… · berhenti ayat 45"; jadual rekod bacaan memaparkannya dalam lajur muka surat.
- `supabase/migrations/202610170047_last_ayah.sql`: `private.reading_label` (berasaskan migrasi 45) dengan `last_ayah`. Memerlukan fungsi migrasi 45. Ujian pariti DB = portal; `npm test` 142/142, Pages 82/82, E2E 8/8. **Migrasi 45, 46 dan 47 dipasang pengguna di cloud 17 Okt** (satu tampalan, success); deploy 9c8143d disahkan live. Ujian penggunaan sebenar oleh tutor belum dilaporkan.

## Semakan pepijat + prestasi (migrasi 48) — 17 Oktober 2026

- **Prestasi (diukur pada 120 murid / ~6,000 sesi, binaan demo berskala setempat yang tidak di-commit):** punca utama ialah `dateLabel`/`timeLabel`/`formatMoney`/`klDay` mencipta `Intl.DateTimeFormat`/`NumberFormat` baharu setiap panggilan (~85% CPU) dan kad metrik memformat setiap sesi setiap render + kiraan kehadiran kuadratik; `feeRows` mencari sesi secara linear bagi setiap kehadiran; `allowanceRows` menapis semua kehadiran bagi setiap sesi. Kini pemformat dikongsi, `monthlySessions` ikut julat masa + Set, indeks Map dalam `feeRows`/`allowanceRows`. Hasil: tukar skrin 150–260 ms → 16–60 ms; taip carian 1.9 s → 42 ms; CPU 4× lebih perlahan: semua < 170 ms.
- **Pepijat disahkan & dibetulkan:** (1) invois tambahan mengecaj semula sesi yang sudah dibayar apabila nama murid/program, kadar khas atau tempoh berubah selepas bayaran (padanan teks+harga) — migrasi 48 mengira sesi dibilkan ikut murid secara kronologi (`row_number`), demo diselaraskan; (2) `SurahPicker` Enter tanpa menaip menukar surah kepada Al-Fatihah — Enter hanya selepas menaip, tambah `onClick`.
- **Turut dibetulkan:** invois dengan bayaran ditolak/dibalikkan boleh dikemas kini semula; `reset_tutor_password` menolak akaun pemilik/admin mana-mana organisasi dan memadam `auth.sessions` tutor (jika jadual wujud); `findLastIndex`/`.at()` diganti (iOS < 15.4); `portal/main.tsx` kiraan `generation` (hasil muat lama selepas log keluar/tukar pengguna diabaikan) + `pendingUser` (tiada muat berganda semasa SIGNED_IN pertama).
- **Tidak diubah (dimaklumkan):** heuristik surah bagi muka surat yang mana surah lama tamat dan surah baharu bermula (contoh ms 106) memaparkan surah baharu sahaja; `can_student` (migrasi 44) turut membenarkan tutor dengan tugasan bertarikh hadapan menulis rekod murid itu.
- Ujian: `npm test` 145/145 (ujian 48 gagal tanpa migrasi: 2000 → [2000, 3000]), Pages 82/82, E2E 8/8, build OK.

## Buang hiasan "AI slop" — 2 November 2026

- **UI (`globals.css`, `portal-theme.css`):** gradient diganti warna rata (latar halaman, hero Utama, nav aktif, butang utama, bar aktiviti, `program-head`, `progress-track`, `profile-hero`, logo mudah alih); buang bulatan bercahaya `.welcome::before`, garis emas `.welcome::after`, tera air `welcome-watermark`, `drop-shadow` logo (membentuk segi empat pada latar rata), `backdrop-filter` modal, jalur emas `inset` pada nav aktif dan `.active-dot`. Kad metrik kini putih seragam (dahulu 5 warna pastel). `.eyebrow` tanpa `letter-spacing`.
- **Teks:** buang titik emas selepas "AQR" dan "pentadbir", label "RUANG ANDA", kicker hero, eyebrow berulang (LAPORAN BULANAN, LAPORAN KELAS, RUANG KELUARGA); label lain huruf biasa ("Diluluskan"/"Draf", "Hantar kepada penjaga", "Pratonton ulasan ibu bapa", nama akademi di log masuk). "Perjalanan ilmu anak anda" → "Kemajuan anak anda"; "Ringkasan akademi, dalam satu pandangan." → "Ringkasan akademi bagi bulan dipilih."; slogan log masuk Next ("Ilmu dipantau. Potensi dibimbing.") → "Portal AQR". Ujian dikemas kini mengikut teks baharu.
- **Slaid `Panduan_Admin/Tutor/Portal_AQR.pptx` (belum di-commit):** buang garis emas bawah tajuk, eyebrow huruf besar hiasan, pil kulit "PANDUAN PENGGUNAAN", jalur atas kad, jalur tegak menu, pembahagi kad; laluan menu kekal sebagai teks kelabu huruf biasa ("Menu Kewangan → Yuran"); bulatan nombor seragam hijau. Kandungan dan tangkapan skrin tidak berubah.
- `tests/integration/remove-tutor.test.ts` bergantung pada tarikh: slot Isnin 20:00 dari 1 haribulan tiada sesi lepas pada awal bulan (gagal 2 Nov). Kini slot hari ini 00:00 (KL) dan sesi lepas terkini dipilih.
- Ujian: `npm test` 145/145, Pages 82/82, E2E 8/8, typecheck/lint/prettier/build OK. Slaid .pptx tidak di-commit (repo awam).
- **Deploy 2 Nov:** commit 47916a0, 70c9e1c, 4adaab1 dipush; Pages run 41391377647 berjaya dan laman live disahkan. Dua run sebelumnya gagal pada ujian Pages mudah alih "assessment sections … parent comment follows every change" (baris ~1282: pilihan Penglibatan tidak dimuat semula selepas buka semula sesi, 0 dan bukan 2). Ujian ini tidak gagal di Mac (82/82 walaupun dengan CI=1/UTC) dan lulus pada run ketiga; jadi ia rapuh di Linux CI dan puncanya belum diketahui. Langkah tunggu notis simpanan sudah ditambah. `pages.yml` kini memuat naik `test-results` apabila ujian gagal; semak artifak itu jika ujian ini gagal lagi.
- **Revert UI 2 Nov (atas permintaan pengguna):** bahagian UI dalam commit 47916a0 dibatalkan. `src/` dan `portal/` kini sama seperti sebelum perubahan (gradient, kicker, titik emas, kad metrik berwarna dan teks asal dipulihkan). Yang dikekalkan: pembetulan `remove-tutor.test.ts`, penantian simpanan dalam ujian Pages dan muat naik artifak dalam `pages.yml`. Slaid Panduan\_\*.pptx kekal versi yang sudah dibersihkan (tidak di-commit).
