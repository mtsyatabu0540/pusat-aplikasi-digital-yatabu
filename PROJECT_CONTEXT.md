# PROJECT_CONTEXT: Pusat Aplikasi Digital MTs Yatabu

Dokumen panduan untuk melanjutkan proyek di chat baru. Ditulis pada 26-11-2026, saat **Tahap 5 sedang berjalan dan checklist keberhasilannya belum dikonfirmasi pemilik**.

> **Untuk Claude di chat baru:** baca seluruh dokumen ini sebelum menjawab. Jangan menganggap sesuatu sudah selesai kecuali tertulis "terkonfirmasi pemilik" di bagian 5. Mulailah dengan meminta pemilik menyebutkan hasil langkah terakhir (bagian 6), lalu ikuti aturan di bagian 8. Dokumen ini tidak memuat rahasia dan tidak boleh diisi rahasia.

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
| Login admin sementara | One-time PIN (kode lewat email). Login Google di Access gagal dengan pesan "User email was not returned", dicoba lagi nanti |
| D1 | database `yatabu-db` (binding `DB`) |
| R2 | bucket `yatabu-dokumen` (binding `BUCKET`), privat |
| Sistem lama (Apps Script) | Masih berjalan. 14 surat sungguhan sudah memiliki QR. Alamat verifikasi lama: `https://script.google.com/macros/s/AKfycbx_V6t5p3UWFfmcsKk7A88E4JaPcUE3mnYCyGTTDD1Zlt4N3A2rZupL_GOTAX5huNNVJw/exec` (sudah tercetak di QR, bukan rahasia). Pola QR lama: alamat itu + `?id=YTB-XXXX-XXXX-XXXX` |

`database_id` D1 **tidak** dicatat di sini. Nilainya ada di `wrangler.jsonc` milik pemilik.

### Lingkungan kerja dan batasannya

- Claude bekerja lewat **claude.ai (paket Free) di browser**, bukan Claude Code. Claude **tidak punya akses terminal ke komputer pemilik** dan **tidak bisa commit atau push ke GitHub**. Semua berkas diberikan sebagai teks atau zip, lalu pemilik memasukkannya lewat browser GitHub.
- Repo Private **tidak dapat dibaca Claude** (akses otomatis ke github.com ditolak). Pemilik harus mengunggah berkas yang relevan, atau menghubungkan GitHub ke Claude bila tersedia.
- Pemilik memakai **Windows** (perintah dijalankan di Command Prompt) dan dashboard Cloudflare.
- Sandbox Claude (tempat Claude menjalankan uji) **tidak punya jaringan** dan dapat **di-reset di tengah pekerjaan**. Yang bertahan hanya berkas keluaran. Jangan mengandalkan folder kerja lama.
- Layanan harus **gratis**. Tanyakan lebih dulu sebelum menyarankan layanan berbayar (domain sendiri, paket Cloudflare berbayar, dan sebagainya).

---

## 2. Teknologi

Cloudflare Workers (backend), Workers Static Assets (frontend statis), D1 (metadata), R2 (PDF), Cloudflare Access (login petugas, Tahap 6), Wrangler 4, JavaScript modules (tanpa framework, tanpa build), HTML, CSS. Dependensi npm hanya `wrangler`. Node.js 20+ untuk pengembangan; uji yang memakai database butuh Node.js 22.13+ (`node:sqlite`).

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
│   ├── login.html            halaman masuk petugas (kerangka)
│   ├── dashboard.html        dashboard dasar (status layanan dari /api/health)
│   ├── verification.html     halaman verifikasi publik (gagal tertutup di klien)
│   └── assets/               styles.css, common.js, dashboard.js, verification.js, favicon.svg
├── src/                      kode Worker
│   ├── index.js              titik masuk: preflight CORS, router, penanganan galat, header keamanan
│   ├── routes.js             pendaftaran semua rute (inti + modul)
│   ├── router.js             router: :param, wildcard, 404/405, deteksi rute bertabrakan
│   ├── errors.js             GalatAplikasi + penangan galat pusat
│   ├── validation.js         bacaJson aman, validasi skema, sanitasi teks
│   ├── cors.js               CORS aman (bawaan same-origin)
│   ├── health.js             GET /api/health (binding + kesiapan skema)
│   ├── utils.js              respons JSON standar, kode rujukan, waktu +07:00
│   ├── auth.js               KERANGKA: wajibLogin selalu menolak (diisi Tahap 6)
│   ├── documents.js          KERANGKA API admin POST /api/admin (diisi Tahap 4)
│   ├── verification.js       KERANGKA verifikasi publik, tidak pernah VALID (diisi Tahap 9)
│   ├── storage.js            layanan R2: validasi PDF, kunci acak, simpan/ambil/periksa/yatim
│   └── data/                 lapisan data D1 (BUKAN rute HTTP)
│       ├── db.js             ambilDb, pemetaan galat database, periksaSkema, pelaku
│       ├── ids.js            UUID baris, ID dokumen DOK-..., kode verifikasi YTB-..., kunci nomor/email
│       ├── audit.js          pernyataan audit (ikut batch yang sama dengan perubahan)
│       ├── users.js          pengguna (tidak dihapus, hanya dinonaktifkan)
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
│   └── 0101_pemicu_dokumen.sql    aturan status/versi/berkas di tingkat database
├── tests/                    uji (node:test, tanpa dependensi)
│   ├── backend.test.js       router, validasi, CORS, health, integrasi, modul
│   ├── data.test.js          lapisan data pada SQLite sungguhan
│   ├── penyimpanan.test.js   R2 palsu + layanan berkas
│   ├── skenario.js / skenario.test.js   skenario terpadu D1+R2
│   ├── cadangan.test.js
│   └── helpers/              d1-sqlite.js (D1 palsu di atas node:sqlite), r2-palsu.js, pdf-uji.js
├── scripts/
│   ├── periksa-proyek.mjs    berkas wajib, sintaks, wrangler.jsonc, rahasia, frontend/CSP, migrasi
│   ├── uji-lokal.mjs         skenario D1+R2 pada simulasi Wrangler (getPlatformProxy)
│   └── verifikasi-cadangan.mjs   cocokkan salinan PDF dengan hash di D1
└── docs/
    ├── ARSITEKTUR.md         alur permintaan, kontrak API, kode galat, CORS, validasi, cara menambah modul
    ├── DATABASE_R2.md        model data, rancangan R2, panduan dashboard, pengujian
    ├── BACKUP.md             backup dan pemulihan D1 + R2
    ├── DEPLOYMENT.md         langkah deploy lewat GitHub + Workers Builds
    ├── INSTALASI_LOKAL.md    menjalankan di komputer sendiri (opsional)
    └── MIGRATION_PLAN.md     hasil audit sistem Apps Script dan rencana migrasi (revisi 4). Ditaruh pemilik; tidak ada di zip
```

Catatan penamaan yang sering membingungkan: `src/documents.js` adalah **kerangka API admin** (Tahap 4), sedangkan `src/data/documents.js` adalah **lapisan data dokumen** (Tahap 5).

---

## 4. Fitur

### 4.1 Sudah ada (kode dan uji otomatis; keberhasilan di Cloudflare mengikuti bagian 5)

- Routing API, penanganan galat terpusat, validasi request, respons JSON standar, CORS aman (bawaan same-origin, `*` tidak pernah diterima), header keamanan.
- `GET /api/health`: status tiap binding (`terhubung`, `belum_dikonfigurasi`, `galat`) dan `skema` (`siap`, `belum_dimigrasi`). Hasil disimpan 30 detik.
- Frontend: beranda, login (kerangka), dashboard dasar, verifikasi publik. Responsif, hijau tua, putih, aksen emas, CSP ketat.
- Skema D1: lima tabel (`users`, `documents`, `document_versions`, `audit_logs`, `settings`), FK, indeks pencarian, indeks parsial, trigger aturan.
- Lapisan data dan R2: buat draf, ubah metadata, lampirkan PDF asli dan final, terbitkan (versi lama otomatis `SUPERSEDED`), revisi, cabut, batalkan draf, cari, audit atomik, pencarian objek yatim, pemeriksaan checksum.

### 4.2 Sengaja masih kerangka (gagal tertutup)

| Bagian | Perilaku sementara | Tahap |
|---|---|---|
| Autentikasi admin (`src/auth.js`) | Selalu menolak (501 `AUTENTIKASI_BELUM_TERSEDIA`) | 6 |
| API admin (`POST /api/admin`) | 501, tidak ada aksi | 4 dan 6 |
| Verifikasi publik (`GET /api/public/verify`) | Selalu `TIDAK_DAPAT_DIVERIFIKASI` (501), tidak pernah `VALID` | 9 |
| Unggah PDF lewat HTTP | Belum ada rute | 4 dan 6 |
| Klien PDF dan QR (pdf-lib, qrcode, jsQR) | Belum dipindah dari sistem lama | 8 |

### 4.3 Fitur sistem lama yang **wajib dipertahankan** (ringkas; rinci di `docs/MIGRATION_PLAN.md` bagian 10)

- Login hanya untuk akun terdaftar dan aktif, peran ADMIN dan PETUGAS.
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
| 1 Fondasi GitHub dan Cloudflare | **Terkonfirmasi pemilik** (praktis) | Repo Private, R2 aktif, Access dengan One-time PIN, subdomain `mtsyatabu`, Worker `digital` ter-deploy, D1 dan R2 dibuat |
| 2 Audit Apps Script | **Selesai** | `docs/MIGRATION_PLAN.md` revisi 4. 22 file diaudit. Keputusan D-01 sampai D-09 **belum diputuskan** (bagian 7) |
| 3 Struktur aplikasi | **Terkonfirmasi pemilik** | Checklist berhasil semua |
| 4 Backend Workers | **Sebagian** | Fondasi (router, galat, validasi, CORS, health) terkonfirmasi. **Aksi API admin belum dibuat** |
| Frontend dasar | **Terkonfirmasi pemilik** | Checklist berhasil semua |
| **5 D1 dan R2** | **BERJALAN, belum dikonfirmasi** | Lihat di bawah |
| 6 Login dan keamanan | Belum | Validasi JWT Access, allowlist, peran, CSRF, CSP/frame policy |
| 7 Migrasi TTE QR | Belum | Ekspor manual 14 surat, impor, uji paritas, keputusan opsi QR lama |
| 8 PDF dan QR | Belum | Pindahkan klien PDF dan QR, unggah ke R2 |
| 9 Verifikasi publik | Belum | Halaman dan API publik sungguhan |
| 10 Pengujian dan deployment | Belum | Uji penerimaan dan cutover |
| 11, 12 | Belum | Portal dan modul lain |

### Tahap 5: keadaan rinci

**Sudah dikerjakan Claude (di sandbox, hasil uji otomatis 73 lulus dan 0 gagal saat dokumen ini dibuat):** lima migrasi SQL, `src/storage.js`, `src/data/*`, pemeriksaan skema di `/api/health`, uji (SQLite sungguhan + R2 palsu), skenario terpadu, skrip uji lokal, skrip verifikasi cadangan, `docs/DATABASE_R2.md`, `docs/BACKUP.md`. Zip diserahkan kepada pemilik.

**Langkah terakhir pemilik:** menjalankan `npm run d1:migrasi:produksi` dan mendapat galat `'wrangler' is not recognized`. Penyebab hampir pasti: `npm install` belum dijalankan (Wrangler adalah dependensi proyek). Claude sudah memberi langkah perbaikan: `node --version`, `npm install`, `npx wrangler login`, ulang migrasi, cek `/api/health`. **Hasilnya belum dilaporkan.**

**Belum terbukti (jangan dianggap selesai):**

1. Zip Tahap 5 sudah di-commit dan ter-deploy atau belum.
2. Lima migrasi sudah berjalan di D1 produksi.
3. `/api/health` melaporkan `skema.status = siap`.
4. Bucket `yatabu-dokumen` privat (akses `r2.dev` Disabled, tanpa domain kustom dan CORS).
5. Uji manual pada D1 dan R2 asli (`docs/DATABASE_R2.md` bagian 5.2) dan backup pertama (`docs/BACKUP.md`).
6. Perilaku D1 dan R2 asli: opsi `sha256` pada `put` R2, pesan galat persis, dan apakah konsol D1 di dashboard menerima `CREATE TRIGGER`. Semuanya mengikuti dokumentasi Cloudflare dan baru terbukti setelah diuji pemilik.
7. `npm install`, `wrangler dev`, dan `npm run uji:lokal` belum pernah dijalankan siapa pun (sandbox Claude tanpa jaringan).
8. **Frontend tidak diuji ulang di browser pada Tahap 5.** Uji browser Tahap 3 lulus (60 pemeriksaan), tetapi alatnya hilang saat sandbox direset. Frontend tidak berubah; hanya respons health menambah field `skema`.

**Checklist keberhasilan Tahap 5 (belum dikonfirmasi pemilik):**

- [ ] Zip di-commit, repo tetap Private.
- [ ] D1 `yatabu-db` ada dan `database_id` benar.
- [ ] Bucket `yatabu-dokumen` ada, akses publik Disabled.
- [ ] Migrasi berjalan dengan satu cara; lima tabel terlihat.
- [ ] `/api/health`: `ok`, binding `terhubung`, `skema` `siap` versi `1`.
- [ ] Uji manual D1 dan R2 asli berhasil, termasuk penolakan data salah.
- [ ] Backup pertama dibuat dan `verifikasi-cadangan` melaporkan semuanya cocok.
- [ ] Hasil backup disimpan di luar GitHub.

---

## 6. Langkah berikutnya

1. Minta pemilik melaporkan hasil: `node --version`, `npm install`, `npx wrangler login`, `npm run d1:migrasi:produksi`, dan `/api/health` (bagian `binding` dan `skema`).
2. Selesaikan checklist Tahap 5 (bagian 5). Perbaiki hanya yang gagal. **Jangan mulai Tahap 6 sebelum pemilik mengonfirmasi checklist.**
3. Setelah dikonfirmasi: perbarui dokumen ini (progres), lalu tunggu perintah pemilik untuk tahap berikutnya. Urutan yang wajar: Tahap 4 (aksi API admin) dan 6 (login) sebelum unggah PDF lewat HTTP; lalu 7, 8, 9, 10.

### Cara memulai chat baru (tempel di pesan pertama)

```
Lanjutkan proyek Pusat Aplikasi Digital MTs Yatabu. Baca PROJECT_CONTEXT.md terlampir sepenuhnya.
Posisi: Tahap 5 (D1 dan R2) berjalan, checklist belum dikonfirmasi.
Hasil langkah terakhir saya: <tempel hasil npm install / migrasi / health di sini>
Berkas terlampir: PROJECT_CONTEXT.md, MIGRATION_PLAN.md, <zip atau berkas yang relevan>.
```

Lampirkan juga berkas yang relevan dengan pekerjaan (Claude tidak dapat membaca repo Private). Jangan lampirkan rahasia, PDF surat, atau ekspor data madrasah.

---

## 7. Keputusan dan risiko terbuka

### Sudah diputuskan

| Hal | Keputusan |
|---|---|
| Platform | Workers (bukan Pages) |
| Alamat | `digital.mtsyatabu.workers.dev` (gratis). Nama Worker dan subdomain tidak boleh diganti setelah QR baru dicetak |
| Login sementara | One-time PIN |
| Kategori surat | 22 kategori, penulisan "MoU" (catatan lama "18 kategori" keliru) |
| Nama R2 binding | `BUCKET` |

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
| Rute admin tanpa validasi JWT bisa dijangkau lewat alamat lain | Validasi JWT Access di setiap rute admin (Tahap 6) |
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
- API admin wajib dilindungi: setiap rute admin memanggil `wajibLogin`. Sebelum Tahap 6, semuanya ditolak.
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
- **Migrasi:** berkas `NNNN_deskripsi.sql`, nomor naik dan tidak dipakai ulang; berkas yang sudah dijalankan tidak diubah. Rentang: 0001 sampai 0099 inti, 0100 sampai 0199 TTE, 0200 sampai 0299 administrasi, 0300 sampai 0399 SDM, 0400 sampai 0499 akademik. Tidak ada kolom `BLOB` (PDF tidak disimpan di D1).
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
| `npm run d1:migrasi:lokal` / `npm run d1:migrasi:produksi` | Menjalankan migrasi (lokal atau Cloudflare). Pilih satu cara, jangan dicampur dengan konsol dashboard |
| `npm run uji:lokal` | Skenario D1+R2 pada simulasi Wrangler |
| `npm run deploy` | Deploy manual (biasanya otomatis lewat Workers Builds saat commit ke `main`) |

Deploy normal: commit ke `main`, lalu Workers Builds (Worker `digital`) men-deploy otomatis. Nama Worker di dashboard harus sama dengan `name` di `wrangler.jsonc`. Panduan: `docs/DEPLOYMENT.md`, `docs/DATABASE_R2.md`.

### 8.7 Mengelola dokumen ini

Perbarui PROJECT_CONTEXT.md **setiap tahap selesai dan dikonfirmasi**: bagian 5 (progres), 6 (langkah berikutnya), 7 (keputusan dan risiko), dan struktur folder bila berubah. Pemilik dapat memintanya kapan saja ("perbarui PROJECT_CONTEXT.md"). Dokumen ini bukan pengganti `docs/ARSITEKTUR.md` dan `docs/MIGRATION_PLAN.md`; rujuk keduanya untuk rincian.
