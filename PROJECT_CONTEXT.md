# PROJECT_CONTEXT: Pusat Aplikasi Digital MTs Yatabu

Dokumen panduan untuk melanjutkan proyek di chat baru. Terakhir diperbarui 08-12-2026, setelah **Tahap 6 (login dan keamanan) selesai dan dikonfirmasi pemilik** (rincian dan batasan konfirmasinya di bagian 5).

> **Untuk Claude di chat baru:** baca seluruh dokumen ini sebelum menjawab. Jangan menganggap sesuatu sudah selesai kecuali tertulis "terkonfirmasi pemilik" di bagian 5. Mulailah dengan menanyakan tahap mana yang dikerjakan berikutnya dan apakah ada perubahan sejak tanggal di atas (bagian 6), lalu ikuti aturan di bagian 8. Dokumen ini tidak memuat rahasia dan tidak boleh diisi rahasia.

---

## 1. Identitas proyek

| | |
|---|---|
| Nama | **Pusat Aplikasi Digital MTs Yatabu** |
| Lembaga | MTs Yatabu (madrasah) |
| Bahasa | Indonesia (antarmuka, dokumen, komentar kode, pesan galat) |
| Zona waktu | Asia/Jakarta (WIB, UTC+7, tanpa waktu musim panas) |
| Tujuan awal | Memindahkan **Sistem Verifikasi Dokumen Digital** (QR Code pada surat resmi) dari Google Apps Script ke Cloudflare **tanpa kehilangan fitur, data, dan QR yang sudah terbit**. Setelah itu portal dikembangkan ke modul administrasi, SDM, dan akademik |
| Batas klaim | Sistem ini memakai QR Code dan SHA-256 untuk memeriksa metadata dan integritas dokumen. **Bukan** tanda tangan elektronik tersertifikasi (PSrE) dan tidak boleh diklaim demikian |
| Pemilik proyek | Pemilik tunggal yang mengerjakan lewat browser. Pengembang AI: Claude di claude.ai |

### Alamat dan sumber daya (bukan rahasia)

| Sumber daya | Nilai |
|---|---|
| Alamat produksi | `https://digital.mtsyatabu.workers.dev` (Worker `digital`, subdomain akun workers.dev `mtsyatabu`) |
| Repo GitHub | `github.com/mtsyatabu0540/pusat-aplikasi-digital-yatabu`, branch `main`, **Private**. Pemilik pernah menyebut nama `mts-yatabu-digital`. Kode tidak bergantung pada nama repo (hanya URL clone di dokumen). Konfirmasi bila perlu |
| Cloudflare Access (team domain) | `mts-ytb-digital.cloudflareaccess.com` |
| Login petugas | **Google lewat Cloudflare Access** (Tahap 6). Pemilik melaporkan panduan uji login (`docs/AUTENTIKASI.md` bagian 7) sesuai yang diharapkan. Catatan lama: sebelum Tahap 6, login Google gagal dengan pesan "User email was not returned" dan dipakai One-time PIN. Tidak dilaporkan apakah masalah itu muncul lagi atau One-time PIN sudah dimatikan; tanyakan bila relevan |
| Konfigurasi Access di Worker | Variabel `TEAM_DOMAIN` dan `POLICY_AUD` (AUD tag) di `wrangler.jsonc`. Keduanya pengenal, bukan rahasia. Nilai `POLICY_AUD` tidak dicatat di sini |
| Skema D1 | Versi 2 (migrasi `0001` sampai `0200` terterap). `/api/health` menampilkan `skema.versi` 2 |
| D1 | database `yatabu-db` (binding `DB`) |
| R2 | bucket `yatabu-dokumen` (binding `BUCKET`), privat |
| Sistem lama (Apps Script) | Masih berjalan. 14 surat sungguhan sudah memiliki QR. Alamat verifikasi lama: `https://script.google.com/macros/s/AKfycbx_V6t5p3UWFfmcsKk7A88E4JaPcUE3mnYCyGTTDD1Zlt4N3A2rZupL_GOTAX5huNNVJw/exec` (sudah tercetak di QR, bukan rahasia). Pola QR lama: alamat itu + `?id=YTB-XXXX-XXXX-XXXX` |

`database_id` D1 **tidak** dicatat di sini. Nilainya ada di `wrangler.jsonc` milik pemilik.

### Lingkungan kerja dan batasannya

- Claude bekerja lewat **claude.ai**, bukan Claude Code, dan **tidak punya akses terminal ke komputer pemilik**. Semua berkas diberikan sebagai zip atau teks, lalu pemilik memasukkannya lewat browser GitHub.
- Repo Private tidak dapat dibaca lewat akses web biasa (github.com menolak akses otomatis). Cara yang berhasil: (a) pemilik **mengunggah repo sebagai ZIP** ke chat (tanpa `node_modules`, `.git`, `.wrangler`, `cadangan/`, `.dev.vars`; `wrangler.jsonc` dan `PROJECT_CONTEXT.md` tidak ikut pada zip Tahap 5, jadi minta terpisah bila perlu), atau (b) **konektor GitHub** yang pada Tahap 5 sampai 6 tersedia lewat aplikasi Claude Desktop. Dengan konektor, **membaca berhasil**, tetapi **commit lewat konektor pernah tidak merespons** (batas waktu 4 menit, hasilnya tidak terkonfirmasi), jadi pemilik tetap memasukkan berkas lewat browser. Konektor tidak dapat menjalankan kode. Untuk menjalankan `npm test`, unggah ZIP.
- Pemilik memakai **Windows** dan dashboard Cloudflare. Perintah dijalankan di **Command Prompt (cmd), bukan PowerShell**: tanda `>` di Windows PowerShell menyimpan berkas sebagai UTF-16 dan merusak berkas JSON untuk skrip verifikasi cadangan. Node.js di komputer pemilik terlihat v26 (memenuhi syarat 22.13+).
- Sandbox Claude (tempat Claude menjalankan uji) **tidak punya jaringan** dan dapat **di-reset di tengah pekerjaan**. Yang bertahan hanya berkas keluaran. Jangan mengandalkan folder kerja lama.
- Layanan harus **gratis**. Tanyakan lebih dulu sebelum menyarankan layanan berbayar (domain sendiri, paket Cloudflare berbayar, dan sebagainya).

---

## 2. Teknologi

Cloudflare Workers (backend), Workers Static Assets (frontend statis), D1 (metadata), R2 (PDF), Cloudflare Access dengan Google (login petugas, Tahap 6), Wrangler 4, JavaScript modules (tanpa framework, tanpa build), HTML, CSS. Dependensi npm hanya `wrangler`. Node.js 20+ untuk pengembangan; uji yang memakai database butuh Node.js 22.13+ (`node:sqlite`).

Keputusan platform yang sudah diambil: **Workers**, bukan Cloudflare Pages (alamat `pages.dev` tidak dipakai). Alamat `workers.dev` dipakai sementara. Domain sendiri (berbayar) dianjurkan untuk jangka panjang tetapi belum diputuskan.

---

## 3. Struktur folder (kondisi saat ini)

```
pusat-aplikasi-digital-yatabu/
├── PROJECT_CONTEXT.md        dokumen ini
├── README.md                 ringkasan, status, perintah
├── package.json              skrip npm, dependensi (wrangler)
├── wrangler.jsonc            konfigurasi Worker, assets, D1 (DB), R2 (BUCKET), vars
├── .gitignore                melindungi rahasia dan data madrasah (*.pdf, *.csv, *.xlsx, cadangan/)
├── public/                   frontend statis (dilayani langsung oleh Cloudflare)
│   ├── _headers              header keamanan + CSP ketat (tanpa skrip/gaya inline)
│   ├── index.html            beranda
│   ├── login.html            halaman masuk petugas (tombol ke /dashboard; Access yang mengalihkan ke Google)
│   ├── dashboard.html        dashboard: status layanan, kartu Akun Anda, tombol Keluar
│   ├── dashboard/pengguna.html   daftar pengguna (Super Admin mengelola, Admin melihat)
│   ├── verification.html     halaman verifikasi publik (gagal tertutup di klien)
│   └── assets/               styles.css, common.js, admin.js, dashboard.js, pengguna.js, verification.js, favicon.svg
├── src/                      kode Worker
│   ├── index.js              titik masuk: preflight CORS, router, penanganan galat, header keamanan
│   ├── routes.js             pendaftaran semua rute (inti + modul)
│   ├── router.js             router: :param, wildcard, 404/405, deteksi rute bertabrakan
│   ├── errors.js             GalatAplikasi + penangan galat pusat
│   ├── validation.js         bacaJson aman, validasi skema, sanitasi teks
│   ├── cors.js               CORS aman (bawaan same-origin)
│   ├── health.js             GET /api/health (binding + kesiapan skema)
│   ├── utils.js              respons JSON standar, kode rujukan, waktu +07:00
│   ├── auth.js               wajibLogin (token Access, akun terdaftar, CSRF, laju, audit login) dan wajibIzin
│   ├── akses.js              verifikasi JWT Cloudflare Access (RS256, iss, aud, exp, nbf) + simpanan kunci publik
│   ├── peran.js              empat peran dan tabel izin (satu-satunya tempat aturan hak akses)
│   ├── pembatas.js           pembatas laju di memori (per instans, bukan batas global)
│   ├── admin.js              API admin POST /api/admin: daftar AKSI, izin tiap aksi, penjalan aksi
│   ├── documents.js          hanya meneruskan ke admin.js (nama lama dipertahankan agar impor lama berfungsi)
│   ├── verification.js       KERANGKA verifikasi publik, tidak pernah VALID (diisi Tahap 9)
│   ├── storage.js            layanan R2: validasi PDF, kunci acak, simpan/ambil/periksa/yatim
│   └── data/                 lapisan data D1 (BUKAN rute HTTP)
│       ├── db.js             ambilDb, pemetaan galat database, periksaSkema, pelaku
│       ├── ids.js            UUID baris, ID dokumen DOK-..., kode verifikasi YTB-..., kunci nomor/email
│       ├── audit.js          pernyataan audit (ikut batch yang sama dengan perubahan)
│       ├── users.js          pengguna: 4 peran, tidak dihapus (hanya dinonaktifkan), SUPER_ADMIN aktif terakhir dan akun sendiri dilindungi, catatLoginBila
│       ├── settings.js       pengaturan + validasi nilai
│       ├── documents.js      dokumen dan versi: buat draf, ubah, lampirkan berkas, aktifkan, revisi, cabut, batalkan, cari
│       └── berkas.js         layanan D1 + R2: simpan/ambil/batalkan berkas dokumen
├── modules/                  modul tambahan (kontrak: modules/index.js)
│   ├── index.js              daftarModul (kosong)
│   └── tte/ administrasi/ sdm/ akademik/   hanya README.md (belum dikerjakan)
├── migrations/               skema D1
│   ├── README.md
│   ├── 0001_inti.sql         users, settings, audit_logs
│   ├── 0002_pengaturan_awal.sql   nilai awal settings (tanpa nama orang)
│   ├── 0003_pemicu_inti.sql  audit tambah-saja, pengguna tidak dihapus
│   ├── 0100_dokumen.sql      documents, document_versions, indeks pencarian, indeks parsial
│   ├── 0101_pemicu_dokumen.sql    aturan status/versi/berkas di tingkat database
│   └── 0200_peran_pengguna.sql    peran menjadi SUPER_ADMIN/ADMIN/OPERATOR/VIEWER (users dibuat ulang), versi skema 2
├── tests/                    uji (node:test, tanpa dependensi)
│   ├── backend.test.js       router, validasi, CORS, health, integrasi, modul
│   ├── data.test.js          lapisan data pada SQLite sungguhan
│   ├── penyimpanan.test.js   R2 palsu + layanan berkas
│   ├── skenario.js / skenario.test.js   skenario terpadu D1+R2
│   ├── cadangan.test.js
│   ├── auth.test.js          token Access palsu: login, penolakan, matriks peran x aksi, CSRF, laju, rotasi kunci
│   ├── migrasi-peran.test.js migrasi 0200 pada database kosong dan berisi
│   ├── frontend.test.js      logika skrip dashboard dengan DOM tiruan (bukan browser sungguhan)
│   └── helpers/              d1-sqlite.js (D1 palsu di atas node:sqlite), r2-palsu.js, pdf-uji.js, access-palsu.js
├── scripts/
│   ├── periksa-proyek.mjs    berkas wajib, sintaks, wrangler.jsonc (TEAM_DOMAIN, POLICY_AUD), rahasia, frontend/CSP, migrasi (termasuk pola GLOB/LIKE maks 50 byte), LIKE/GLOB berparameter di src, modul tanpa wajibLogin
│   ├── uji-lokal.mjs         skenario D1+R2 pada simulasi Wrangler (getPlatformProxy)
│   └── verifikasi-cadangan.mjs   cocokkan salinan PDF dengan hash di D1
└── docs/
    ├── ARSITEKTUR.md         alur permintaan, kontrak API, kode galat, CORS, validasi, cara menambah modul
    ├── AUTENTIKASI.md        cara kerja login, peran dan izin, pasang Google + Access, Super Admin pertama, panduan uji login
    ├── DATABASE_R2.md        model data, rancangan R2, panduan dashboard, pengujian
    ├── BACKUP.md             backup dan pemulihan D1 + R2
    ├── DEPLOYMENT.md         langkah deploy lewat GitHub + Workers Builds
    ├── INSTALASI_LOKAL.md    menjalankan di komputer sendiri (opsional)
    └── MIGRATION_PLAN.md     hasil audit sistem Apps Script dan rencana migrasi (revisi 4). Ditaruh pemilik; tidak ada di zip
```

Catatan penamaan yang sering membingungkan: `src/documents.js` kini hanya **meneruskan ke `src/admin.js`** (API admin), sedangkan `src/data/documents.js` adalah **lapisan data dokumen** (Tahap 5). `wrangler.jsonc` ada di repo tetapi tidak ikut zip yang diunggah pada Tahap 5.

---

## 4. Fitur

### 4.1 Sudah ada (kode dan uji otomatis; keberhasilan di Cloudflare mengikuti bagian 5)

- Routing API, penanganan galat terpusat, validasi request, respons JSON standar, CORS aman (bawaan same-origin, `*` tidak pernah diterima), header keamanan.
- `GET /api/health`: status tiap binding (`terhubung`, `belum_dikonfigurasi`, `galat`) dan `skema` (`siap`, `belum_dimigrasi`). Hasil disimpan 30 detik.
- Frontend: beranda, login (kerangka), dashboard dasar, verifikasi publik. Responsif, hijau tua, putih, aksen emas, CSP ketat.
- Skema D1: lima tabel (`users`, `documents`, `document_versions`, `audit_logs`, `settings`), FK, indeks pencarian, indeks parsial, trigger aturan.
- Lapisan data dan R2: buat draf, ubah metadata, lampirkan PDF asli dan final, terbitkan (versi lama otomatis `SUPERSEDED`), revisi, cabut, batalkan draf, cari (memakai `instr(lower())`, bukan `LIKE`, karena batas pola D1), audit atomik, pencarian objek yatim, pemeriksaan checksum.
- **Autentikasi dan otorisasi (Tahap 6):** token Cloudflare Access diverifikasi di Worker; email harus terdaftar dan aktif di tabel `users`; empat peran bertingkat (`VIEWER` < `OPERATOR` < `ADMIN` < `SUPER_ADMIN`) dengan izin per aksi diperiksa di backend; CSRF (pemeriksaan origin); batas laju per instans; audit `LOGIN_SUCCESS`, `LOGIN_DENIED`, `ACCESS_DENIED`, `LOGOUT`. Rincian dan matriks izin: `docs/AUTENTIKASI.md`.
- **API admin** `POST /api/admin` (`src/admin.js`): aksi `sesi.saya`, `sesi.keluar`, `dokumen.cari/detail/buat/ubah/terbitkan/revisi/cabut/batalkanDraf`, `pengguna.daftar/buat/ubah`, `pengaturan.daftar/ubah`, `audit.daftar`. Hanya metadata: **belum ada unggah PDF lewat HTTP**.
- Halaman dashboard: akun, tombol Keluar, dan `/dashboard/pengguna`.

### 4.2 Sengaja masih kerangka (gagal tertutup)

| Bagian | Perilaku sementara | Tahap |
|---|---|---|
| Verifikasi publik (`GET /api/public/verify`) | Selalu `TIDAK_DAPAT_DIVERIFIKASI` (501), tidak pernah `VALID`. Terbuka tanpa login | 9 |
| Unggah PDF lewat HTTP | Belum ada rute (lapisan data dan R2 sudah siap). Perlu izin `dokumen.ubah`, badan biner, bukan JSON (batas badan JSON 20 KB) | sebelum 8 |
| Klien PDF dan QR (pdf-lib, qrcode, jsQR) | Belum dipindah dari sistem lama | 8 |
| Antarmuka dokumen (wizard penerbitan, daftar surat, pencarian) | Belum ada. API aksinya sudah ada | 7 dan 8 |
| Antarmuka pengaturan dan log audit | Belum ada. API aksinya sudah ada (`pengaturan.*`, `audit.daftar`) | nanti |

### 4.3 Fitur sistem lama yang **wajib dipertahankan** (ringkas; rinci di `docs/MIGRATION_PLAN.md` bagian 10)

- Login hanya untuk akun terdaftar dan aktif. Peran sistem lama ADMIN dan PETUGAS kini menjadi empat peran (`SUPER_ADMIN`, `ADMIN`, `OPERATOR`, `VIEWER`); migrasi `0200` memetakan `PETUGAS` ke `OPERATOR`.
- Wizard penerbitan; nomor surat unik; tanggal `dd-MM-yyyy`; 22 kategori (penulisan "MoU"); Penandatangan 1 wajib; Penandatangan 2 dan jabatannya berpasangan dan tidak boleh sama.
- QR dengan logo, uji baca sebelum dipakai, posisi dapat digeser, uji baca QR pada PDF final; PDF asli dan final tersimpan terpisah; SHA-256 dari byte yang tersimpan.
- Revisi (surat lama otomatis tidak berlaku), pencabutan beralasan, pembatalan draf, daftar dan pencarian, audit log.
- Halaman publik tanpa login: lima status `VALID`, `DICABUT`, `TIDAK_DITEMUKAN`, `TIDAK_DAPAT_DIVERIFIKASI`, `INTEGRITAS_TIDAK_SESUAI`. `VALID` **hanya** bila semua pemeriksaan lolos. Hanya field daftar-putih yang tampil; alasan pencabutan tidak ditampilkan.
- **QR lama yang sudah terbit harus tetap dapat diverifikasi.**

---

## 5. Progres

Peta tahap dari pemilik: 1 Fondasi GitHub dan Cloudflare, 2 Audit Apps Script lama, 3 Struktur aplikasi, 4 Backend Workers, 5 Database D1 dan R2, 6 Login dan keamanan, 7 Migrasi TTE QR Code, 8 PDF dan QR Code, 9 Verifikasi publik, 10 Pengujian dan deployment, 11 Portal utama, 12 Modul administrasi, SDM, dan akademik. Pemilik tidak selalu mengikuti urutan nomor (audit dikerjakan sebelum Tahap 1).

| Tahap | Status | Catatan |
|---|---|---|
| 1 Fondasi GitHub dan Cloudflare | **Terkonfirmasi pemilik** (praktis) | Repo Private, R2 aktif, subdomain `mtsyatabu`, Worker `digital` ter-deploy, D1 dan R2 dibuat. Access dipasang pada Tahap 6 |
| 2 Audit Apps Script | **Selesai** | `docs/MIGRATION_PLAN.md` revisi 4. 22 file diaudit. Keputusan D-01 sampai D-09 **belum diputuskan** (bagian 7) |
| 3 Struktur aplikasi | **Terkonfirmasi pemilik** | Checklist berhasil semua |
| 4 Backend Workers | **Sebagian** | Fondasi (router, galat, validasi, CORS, health) terkonfirmasi. Aksi API admin untuk metadata dibuat pada Tahap 6. **Unggah PDF lewat HTTP belum ada** |
| Frontend dasar | **Terkonfirmasi pemilik** | Checklist berhasil semua |
| 5 D1 dan R2 | **Terkonfirmasi pemilik** | Checklist berhasil semua, hasil D1 sesuai (bagian di bawah) |
| 6 Login dan keamanan | **Terkonfirmasi pemilik** (dengan batas, lihat di bawah) | Cloudflare Access + Google, empat peran, otorisasi per aksi, dashboard pengguna, migrasi `0200` |
| 7 Migrasi TTE QR | Belum | Ekspor manual 14 surat, impor, uji paritas, keputusan opsi QR lama. Butuh keputusan D-01, D-04, D-05, D-08 lebih dulu |
| 8 PDF dan QR | Belum | Pindahkan klien PDF dan QR, unggah ke R2 (butuh rute unggah HTTP) |
| 9 Verifikasi publik | Belum | Halaman dan API publik sungguhan |
| 10 Pengujian dan deployment | Belum | Uji penerimaan dan cutover |
| 11, 12 | Belum | Portal dan modul lain |

### Tahap 5: selesai (laporan pemilik, 08-12-2026)

Pemilik melaporkan **semua checklist Tahap 5 berhasil**, dan hasil D1 sesuai yang dihitung dari berkas migrasi: `settings` = 18, pemicu = 15, tabel = 5, tidak ada migrasi tertunda. Itu mencakup repo Private, D1 dan R2, bucket privat, `/api/health`, uji manual D1 dan R2, serta backup pertama dan verifikasinya. Hasil per butir tidak dilaporkan satu per satu.

Kejadian yang perlu diingat (supaya tidak terulang):

1. **Batas D1 pola `LIKE`/`GLOB` 50 byte.** `npm run d1:migrasi:produksi` gagal dengan "LIKE or GLOB pattern too complex" (SQLITE_ERROR, kode 7500). Penyebab: `CHECK` format waktu (81 byte), `document_id` (144 byte), dan `verification_code` (174 byte). Tabel berhasil dibuat tetapi setiap `INSERT` ditolak, jadi uji lokal (SQLite tanpa batas itu) tidak menangkapnya. Perbaikan: `0001` dan `0100` **ditulis ulang di tempat** (tabel masih kosong; pengecualian satu kali), skema D1 direset (`DROP TABLE` anak lebih dulu, `DELETE FROM d1_migrations`), migrasi diulang. Pencarian diganti `instr(lower())`. `npm run periksa` kini menolak pola lebih dari 50 byte. Batas ini diverifikasi di dokumentasi Cloudflare (halaman Limits).
2. **Skrip verifikasi cadangan gagal** dengan "Unexpected token '\ufffd'" karena berkas JSON dibuat dengan `>` di PowerShell (UTF-16). Solusi: gunakan Command Prompt, atau di PowerShell `| Out-File -Encoding ascii`. Dicatat di `docs/BACKUP.md`. Skrip belum diubah agar menerima UTF-16 (usulan yang belum dijawab pemilik).

### Tahap 6: keadaan rinci

**Dikerjakan Claude dan diuji otomatis (101 uji lulus, 0 gagal saat diserahkan: 73 lama + 28 baru; jalankan `npm test` untuk angka terbaru):** `src/akses.js`, `src/auth.js`, `src/peran.js`, `src/pembatas.js`, `src/admin.js`, migrasi `0200`, halaman pengguna, `docs/AUTENTIKASI.md`, uji `auth`, `migrasi-peran`, `frontend`, dan pemeriksa proyek yang diperluas. Uji token memakai kunci RSA buatan sendiri, bukan Cloudflare sungguhan. Uji mutasi (10 kelemahan sengaja dimasukkan, misalnya audience atau tanda tangan tidak diperiksa) semuanya membuat uji gagal. Satu celah uji sempat ada (pemeriksaan algoritma) dan sudah ditutup.

**Dikonfirmasi pemilik (laporan umum, 08-12-2026):** migrasi `0200` berhasil di D1 produksi, Super Admin pertama dibuat, dan panduan uji login (`docs/AUTENTIKASI.md` bagian 7, 14 langkah) sesuai yang diharapkan. Hasil per langkah tidak dilaporkan satu per satu, dan tidak ada masalah tampilan yang dilaporkan.

**Yang belum terkonfirmasi:**

1. Aturan rate limiting global di dashboard Cloudflare (pembatas di kode hanya per instans).
2. Apakah One-time PIN sudah dimatikan di aplikasi Access (disarankan hanya Google).
3. Perilaku rotasi kunci Access pada produksi (hanya diuji dengan kunci palsu).
4. Tampilan halaman di browser berbagai ukuran layar: skrip diuji dengan DOM tiruan, bukan browser sungguhan; hanya penggunaan oleh pemilik yang menjadi bukti.

**Batasan fitur yang disengaja:** API admin belum menerima unggah PDF; verifikasi publik masih kerangka (Tahap 9); halaman admin untuk dokumen, pengaturan, dan audit belum ada (API-nya ada).

---

## 6. Langkah berikutnya

1. **Tunggu perintah pemilik.** Jangan memulai tahap baru tanpa perintah. Tanyakan apakah ada perubahan sejak 08-12-2026 (kode, konfigurasi Access, daftar pengguna).
2. Urutan yang wajar: (a) rute unggah PDF lewat HTTP (badan biner, izin `dokumen.ubah`, memakai `src/data/berkas.js`), (b) Tahap 7 migrasi TTE (sebelumnya putuskan D-01, D-04, D-05, D-08 di bagian 7), (c) Tahap 8 PDF dan QR, (d) Tahap 9 verifikasi publik, (e) Tahap 10 pengujian dan cutover.
3. Pekerjaan kecil yang tertunda: pasang aturan rate limiting global (opsional, gratis di dashboard Cloudflare, `docs/AUTENTIKASI.md` bagian 9); usulan agar `scripts/verifikasi-cadangan.mjs` menerima UTF-16 dan BOM; bila Claude menjalankan uji lagi, minta zip repo terbaru.
4. Perbarui dokumen ini setiap tahap selesai dan dikonfirmasi (bagian 8.7).

### Cara memulai chat baru (tempel di pesan pertama)

```
Lanjutkan proyek Pusat Aplikasi Digital MTs Yatabu. Baca PROJECT_CONTEXT.md terlampir sepenuhnya.
Posisi: Tahap 6 (login dan keamanan) selesai dan dikonfirmasi. Berikutnya: <tulis tahap atau tugas yang diminta>.
Perubahan sejak 08-12-2026: <tulis bila ada, atau "tidak ada">.
Berkas terlampir: PROJECT_CONTEXT.md, MIGRATION_PLAN.md, <zip repo terbaru, wrangler.jsonc, atau berkas lain yang relevan>.
```

Lampirkan juga berkas yang relevan dengan pekerjaan. Zip repo memungkinkan Claude menjalankan `npm test`; tanpa zip, Claude hanya dapat membaca berkas lewat konektor GitHub (bila aktif) dan tidak dapat menjalankan kode. Jangan lampirkan rahasia, PDF surat, ekspor data madrasah, atau client secret Google.

---

## 7. Keputusan dan risiko terbuka

### Sudah diputuskan

| Hal | Keputusan |
|---|---|
| Platform | Workers (bukan Pages) |
| Alamat | `digital.mtsyatabu.workers.dev` (gratis). Nama Worker dan subdomain tidak boleh diganti setelah QR baru dicetak |
| Login sebelum Tahap 6 | One-time PIN (sementara). Digantikan Google lewat Access pada Tahap 6 |
| Kategori surat | 22 kategori, penulisan "MoU" (catatan lama "18 kategori" keliru) |
| Nama R2 binding | `BUCKET` |
| Metode login | Google lewat Cloudflare Access, dua lapis (daftar email di Access + tabel `users` di D1). Tanpa pendaftaran otomatis. Super Admin pertama dibuat dengan perintah SQL manual (`docs/AUTENTIKASI.md` bagian 5), selanjutnya dikelola dari halaman Pengguna |
| Peran | `SUPER_ADMIN`, `ADMIN`, `OPERATOR`, `VIEWER`, bertingkat, dengan izin per aksi di `src/peran.js` |
| Cakupan Access | Hanya `/dashboard`, `/dashboard/*`, `/api/admin`, `/api/admin/*` (hostname dan path, bukan "Protect this Worker"). Halaman verifikasi, `/api/health`, dan `/api/public/*` tetap publik. Backend tetap menolak tanpa token |
| Logout | Tombol Keluar mencatat audit lalu membuka alamat logout Access |
| Perubahan migrasi yang sudah berjalan | Pengecualian satu kali: `0001` dan `0100` ditulis ulang saat tabel masih kosong (batas pola D1). Selanjutnya aturan lama berlaku: perubahan baru = berkas baru (contoh `0200`) |

### Belum diputuskan (rekomendasi Claude di `docs/MIGRATION_PLAN.md` bagian 12)

| ID | Keputusan | Rekomendasi |
|---|---|---|
| D-01 | Cara QR lama tetap hidup | Opsi B: sistem lama menjadi proksi tipis ke API publik Worker setelah paritas terbukti |
| D-02 | Izin mengubah satu fungsi lama saat cutover | Setuju hanya pada Tahap 10 |
| D-03 | Domain permanen | Domain sendiri berbayar jangka panjang; keputusan nanti, tanyakan biaya dulu |
| D-04 | Rahasia tanda tangan baris lama (`ROW_SIGNING_SECRET`): dipindah atau tanda tangan ulang | Verifikasi dulu, lalu putuskan. Nilainya tidak boleh dikirim ke chat |
| D-05 | Cakupan impor audit log lama | Semua |
| D-06 | Revisi berantai nomor sama | Sudah dipecahkan oleh model versi (nomor surat tetap), tinggal dikonfirmasi |
| D-07 | PDF final publik bagi pemegang tautan atau hanya metadata | Tetap seperti sekarang kecuali madrasah memutuskan lain |
| D-08 | Ekspor data lama | Manual (cukup untuk 14 surat) |
| D-09 | Pengelolaan daftar pilihan (kategori, penandatangan, jabatan) | Halaman admin sederhana |

### Risiko utama

| Risiko | Mitigasi |
|---|---|
| **QR lama (14 surat) bergantung pada deployment Apps Script Publik.** Jika dihapus atau diarsipkan, atau akun pemilik berubah, semua QR lama mati | **Jangan menghapus atau mengarsipkan deployment lama.** Ubah hanya lewat "Edit deployment, versi baru". Jangan ubah "Execute as" dan "Who has access" (Publik: sebagai pemilik, akses siapa saja; Admin: sebagai pengguna yang mengakses, akun Google) |
| Dua sumber kebenaran (Sheets/Drive dan D1/R2): pencabutan di sistem baru tidak terlihat di QR lama | Satu sumber kebenaran saat cutover (opsi B). Bekukan penerbitan di sistem lama sebelum impor akhir |
| PDF berubah sedikit saat dipindah (hash tidak cocok) | Hitung SHA-256 sebelum dan sesudah; tidak ada konversi PDF |
| `ROW_SIGNING_SECRET` hilang atau bocor | Cadangan oleh pemilik; Claude tidak pernah melihat nilainya |
| CPU 10 ms Workers Free untuk hash PDF besar | Hash dari klien dan diperiksa R2 saat `put`; verifikasi publik memakai checksum R2 (diukur di Tahap 9) |
| Rute admin dijangkau lewat alamat yang tidak tercakup Access (alamat pratinjau, domain tambahan) | **Sudah ditangani di kode (Tahap 6):** backend menolak (401) tanpa token Access yang sah di setiap rute admin. Bila menambah domain sendiri, tambahkan juga ke aplikasi Access |
| **Pola `LIKE`/`GLOB` lebih dari 50 byte** gagal hanya di D1 sungguhan, bukan di uji lokal, dan baru muncul saat baris ditulis | `npm run periksa` menolak pola di migrasi yang melebihi 50 byte dan menandai `LIKE ?` atau `GLOB ?` di `src`. Pencarian memakai `instr(lower())`. Uji lokal (SQLite) tidak punya batas ini |
| Batas laju hanya per instans Worker | Tambahkan aturan rate limiting di dashboard Cloudflare untuk `/api/admin*` dan `/api/public/*` (`docs/AUTENTIKASI.md` bagian 9). **Belum dikonfirmasi dipasang** |
| Kunci publik Access dirotasi Cloudflare | Worker menyimpan kunci 1 jam dan mengambil ulang bila `kid` baru muncul (paling sering sekali per menit). Token baru dapat ditolak sekitar semenit setelah rotasi |
| Backup belum ada | Backup pertama wajib setelah Tahap 5 (`docs/BACKUP.md`) |

### Fakta sistem lama yang harus diingat

- 22 berkas Apps Script (16 `.gs`, 5 HTML, 1 manifest). **Tidak ada `doPost`.** Komunikasi lewat `google.script.run` ke `adminApi` (16 aksi) dan `publicVerify`.
- ID dokumen lama `YTB-XXXX-XXXX-XXXX` (alfabet tanpa I, O, 0, 1). Di sistem baru, kode yang sama dimuat sebagai `verification_code` per versi.
- Tanda tangan baris v2 (HMAC-SHA256 atas 19 kolom) melindungi baris dari perubahan manual.
- Sheet `Konfigurasi` lama: sel kunci baris data pertama tertulis ID logo, seharusnya `NAMA_SISTEM` (tidak mengganggu fungsi; perbaikan opsional).
- Temuan R-12 sistem lama (revisi kedua dengan nomor sama ditolak) tidak terjadi di model baru.

---

## 8. Aturan pengembangan

### 8.1 Cara kerja

1. **Bertahap, berhenti setelah tiap tahap.** Jangan mengerjakan beberapa tahap sekaligus. Setelah selesai, berhenti dan tunggu perintah atau konfirmasi pemilik. Pemilik biasa mengetik "Lanjutkan" atau "Mulai Tahap N".
2. **Format jawaban setiap tahap:** A tujuan, B file yang dibuat atau diubah, C kode lengkap tiap file, D cara memasukkan ke GitHub (lewat browser), E konfigurasi Cloudflare (dashboard), F cara menguji, G hasil yang seharusnya, H solusi jika error, I checklist keberhasilan. Untuk jawaban yang sangat panjang, taruh ringkasan, deployment, dan checklist **di depan** dan kode di akhir.
3. **Kode lengkap**, bukan potongan. Tidak ada placeholder untuk fungsi inti. Kerangka yang sengaja kosong harus **gagal tertutup** dan diberi label jelas.
4. Berikan nama file dan lokasi folder yang tepat. Jangan mengubah berkas yang tidak berkaitan. Jangan menghapus fitur tanpa persetujuan pemilik.
5. Sertakan zip proyek terbaru untuk kemudahan, **dan** kode lengkap di chat bila pemilik memintanya.
6. Bahasa Indonesia untuk semua yang dibaca pemilik.

### 8.2 Kejujuran tentang pengujian dan deployment

- **Jangan mengklaim sesuatu sudah diuji, di-deploy, atau berhasil** kecuali benar-benar dijalankan. Nyatakan terpisah: (a) yang dijalankan Claude dan hasilnya, (b) yang **belum** diuji, (c) yang harus diuji pemilik.
- Jangan menganggap database, bucket, atau binding sudah ada sebelum dikonfigurasi dan terbukti (`/api/health`).
- Bila uji gagal, periksa dulu apakah penyebabnya kode atau ujinya sendiri, lalu laporkan apa adanya. Uji alat pemeriksa dengan salinan yang sengaja dirusak agar tidak memberi rasa aman palsu.
- Perilaku platform (Cloudflare, D1, R2, Wrangler) yang mungkin berubah: **cari dokumentasi terbaru** sebelum menyatakan, dan beri label "dugaan" bila tidak terverifikasi.
- Kesalahan Claude sendiri diakui dan dikoreksi, termasuk di dokumen.

### 8.3 Aturan sistem lama dan data

- **Jangan mengubah atau menghapus kode Apps Script lama** dan jangan menjalankan migrasi data sebelum pemilik menyetujui (Tahap 7 dan 10).
- **Pertahankan QR lama yang masih berlaku**: `documentId`, format ID, dan hash tidak berubah.
- Halaman verifikasi harus dapat diakses publik tanpa login.
- Jangan membuat asumsi tentang isi berkas yang belum diberikan pemilik.

### 8.4 Keamanan

- **Tidak ada password, token, atau rahasia di GitHub, dokumen, atau chat.** Rahasia lewat secret Worker atau `.dev.vars` lokal. `.dev.vars`, `.env`, dan kunci diabaikan `.gitignore`.
- PDF surat, ekspor spreadsheet, dan hasil backup **tidak boleh masuk GitHub**.
- API admin wajib dilindungi: setiap rute admin memanggil `wajibLogin` dan memeriksa izin lewat `wajibIzin` (daftar `AKSI` di `src/admin.js`). Urutannya tidak boleh diubah: login, baca badan, cari aksi, cek izin, jalankan. Aksi baru wajib mendaftarkan izin di `src/peran.js`. Pembatasan di frontend hanya kenyamanan. Modul baru yang mendaftarkan rute tanpa `wajibLogin` ditandai `npm run periksa` (beri komentar `RUTE-PUBLIK` bila memang publik).
- Variabel Access (`TEAM_DOMAIN`, `POLICY_AUD`) diletakkan di `wrangler.jsonc`, bukan hanya di dashboard, karena deploy dari konfigurasi dapat menimpa variabel dashboard. Tidak ada pintu pintas login untuk pengembangan lokal (disengaja).
- Verifikasi publik **gagal tertutup**: tidak pernah `VALID` kecuali semua pemeriksaan lolos. Klien juga menurunkan `VALID` yang tidak lengkap.
- Gunakan SHA-256 untuk integritas PDF final. Gunakan audit log. Log audit tambah-saja.
- Bucket R2 privat; berkas keluar hanya lewat Worker. Kunci objek acak dan **tidak pernah** muncul di DTO, respons, header, atau log.
- CORS bawaan same-origin; tanda `*` tidak pernah diterima.
- CSP ketat di frontend: tidak ada skrip, gaya, atau atribut event inline; data dari server dimasukkan sebagai teks (tanpa `innerHTML`).
- Jangan menyimpan data pribadi (nama, email staf, dan sebagainya) di kode atau migrasi. Daftar penandatangan dan jabatan ada di tabel `settings`, bukan di kode.
- Sistem bukan PSrE; jangan menulis klaim sebaliknya di antarmuka atau dokumen.

### 8.5 Konvensi kode

- JavaScript modules; `"type": "module"`. Tanpa framework dan tanpa langkah build.
- Nama fungsi, variabel, dan pesan galat dalam Bahasa Indonesia. Nama tabel dan kolom database dalam bahasa Inggris snake_case (`documents`, `verification_code`).
- Respons API: sukses `{ ok: true, data }`; gagal `{ ok: false, kode, pesan, ref, rincian? }`. Kode galat huruf besar bergaris bawah. Setiap respons galat membawa `ref` 8 karakter.
- Rute modul wajib diawali `/api/<nama>/` dan didaftarkan lewat `modules/index.js`. Rute yang bertabrakan membuat Worker gagal dimuat (disengaja).
- Setiap perubahan data penting berjalan sebagai **batch (transaksi)** bersama catatan audit. Gunakan `changes() > 0` untuk mengikat audit pada perubahan yang benar-benar terjadi.
- Aturan data dijaga di database (CHECK, UNIQUE, FK, indeks parsial, trigger), bukan hanya di kode.
- **Batas D1 untuk `LIKE`/`GLOB`:** pola maksimal **50 byte**. Pola lebih panjang tidak gagal saat tabel dibuat, tetapi saat baris ditulis ("LIKE or GLOB pattern too complex"). Pecah pemeriksaan format menjadi `length()`, `substr()`, dan pola pendek per bagian. Pencarian teks memakai `instr(lower(kolom), lower(?))`.
- **Migrasi:** berkas `NNNN_deskripsi.sql`, nomor naik dan tidak dipakai ulang; berkas yang sudah dijalankan tidak diubah (pengecualian satu kali pada bagian 7). Mengubah aturan CHECK sebuah tabel berarti membuat ulang tabel, dengan `PRAGMA defer_foreign_keys = ON` dan salinan sementara (contoh `0200`). D1 menjalankan migrasi dalam transaksi dengan foreign key aktif. Rentang: 0001 sampai 0099 inti, 0100 sampai 0199 TTE, 0200 sampai 0299 administrasi, 0300 sampai 0399 SDM, 0400 sampai 0499 akademik. Tidak ada kolom `BLOB` (PDF tidak disimpan di D1).
- Waktu disimpan sebagai teks ISO 8601 `+07:00`. Tanggal surat `yyyy-MM-dd` di database, `dd-MM-yyyy` untuk tampilan.
- **Model data:** satu dokumen punya banyak versi. Revisi = versi baru dengan nomor surat tetap. Status versi: `DRAFT`, `ACTIVE`, `REVOKED`, `SUPERSEDED`. Status dokumen: `DRAFT`, `ACTIVE`, `REVOKED`. Kode verifikasi ada pada versi. Paling banyak satu versi `ACTIVE` dan satu `DRAFT` per dokumen.
- **R2:** kunci `dokumen/<64 hex acak>`; validasi jenis, tipe konten `application/pdf`, ukuran (bawaan 10 MB asli dan 15 MB final, batas mutlak 50 MB), tanda `%PDF-`, dan SHA-256 (dikirim klien, diperiksa R2 saat `put`).

### 8.6 Perintah (Windows, Command Prompt, di folder proyek)

| Perintah | Fungsi |
|---|---|
| `npm install` | Memasang Wrangler. **Wajib sebelum perintah npm lain** |
| `npx wrangler login` | Login Cloudflare (sekali) |
| `npm test` | Seluruh uji otomatis (uji database butuh Node.js 22.13+, bila lebih lama dilewati dan ditandai) |
| `npm run periksa` | Berkas wajib, sintaks, wrangler.jsonc, pola rahasia, aturan frontend/CSP, migrasi |
| `npm run dev` | Menjalankan lokal di `http://localhost:8787` |
| `npm run d1:migrasi:lokal` / `npm run d1:migrasi:produksi` | Menjalankan migrasi (lokal atau Cloudflare). Pilih satu cara, jangan dicampur dengan konsol dashboard. Backup D1 dulu bila migrasi membuat ulang tabel |
| `npx wrangler d1 execute yatabu-db --remote --file=...` | Menjalankan berkas SQL sekali pakai (contoh Super Admin pertama). Berkas `bootstrap-*.sql` dikecualikan `.gitignore` karena berisi email |
| `npm run uji:lokal` | Skenario D1+R2 pada simulasi Wrangler |
| `npm run deploy` | Deploy manual (biasanya otomatis lewat Workers Builds saat commit ke `main`) |

Deploy normal: commit ke `main`, lalu Workers Builds (Worker `digital`) men-deploy otomatis. Nama Worker di dashboard harus sama dengan `name` di `wrangler.jsonc`. Panduan: `docs/DEPLOYMENT.md`, `docs/DATABASE_R2.md`.

### 8.7 Mengelola dokumen ini

Perbarui PROJECT_CONTEXT.md **setiap tahap selesai dan dikonfirmasi**: bagian 5 (progres), 6 (langkah berikutnya), 7 (keputusan dan risiko), dan struktur folder bila berubah. Pemilik dapat memintanya kapan saja ("perbarui PROJECT_CONTEXT.md"). Dokumen ini bukan pengganti `docs/ARSITEKTUR.md` dan `docs/MIGRATION_PLAN.md`; rujuk keduanya untuk rincian.
