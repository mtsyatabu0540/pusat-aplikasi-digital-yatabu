# MIGRATION_PLAN: Audit dan Rencana Migrasi Sistem Verifikasi Dokumen Digital MTs Yatabu

Dari Google Apps Script ke Cloudflare (Workers, D1, R2, Access).

| | |
|---|---|
| Status | DRAFT. Menunggu persetujuan pemilik proyek. |
| Tanggal | 12-11-2026 (revisi 1), 17-11-2026 (revisi terakhir) |
| Tahap proyek | Tahap 2: Audit Google Apps Script lama |
| Revisi | 2 (13-11-2026): jawaban Q1 sampai Q6. 3 (17-11-2026): jawaban Q7. 4 (17-11-2026): konfirmasi bahwa kunci yang benar pada baris data pertama adalah `NAMA_SISTEM` |
| Dasar audit | 22 file yang dikirim pemilik lewat chat Claude.ai (bagian 2) |
| Metode | Membaca kode. Tidak ada kode yang dijalankan dan tidak ada deployment, Sheets, atau Drive yang diperiksa langsung. |
| Perubahan pada sistem lama | Tidak ada. Dokumen ini tidak mengubah atau menghapus apa pun. |

Penanda yang dipakai:

- **[BELUM DIKETAHUI]**: informasi tidak ada di file yang dikirim. Tidak diasumsikan.
- **[DUGAAN]**: pengetahuan umum tentang platform yang belum diuji pada proyek ini.
- **[TEMUAN KODE]**: hasil membaca kode, belum dibuktikan dengan menjalankannya.

---

## 0. Ringkasan

1. Sistem lama adalah satu proyek Apps Script: 16 file `.gs`, 5 file HTML, 1 manifest. Ada dua halaman web: dashboard admin (`Admin.html`, `JavaScript.html`, `JavaScriptQr.html`, `Styles.html`) dan halaman verifikasi publik (`Verify.html`). Data ada di 4 sheet Google Sheets, PDF ada di 3 folder Google Drive.
2. **Tidak ada `doPost`.** Seluruh komunikasi browser dan server memakai `google.script.run` yang memanggil dua fungsi: `adminApi` (satu pintu dengan 16 aksi) dan `publicVerify`.
3. Isi QR adalah `URL_VERIFIKASI_PUBLIK` + `?id=<ID dokumen>`, dan alamat itu harus berpola `https://script.google.com/.../exec`. Artinya **QR lama hanya hidup selama deployment Apps Script publik itu hidup di alamat yang sama**. Inilah risiko migrasi nomor satu.
4. Pembuatan QR, penyisipan ke PDF, uji baca QR pada PDF final, dan pembangunan PDF final dilakukan **di browser** (pdf.js, pdf-lib, qrcode-generator, jsQR). Bagian ini dapat dipindah hampir tanpa perubahan.
5. Yang harus ditulis ulang: akses data (Sheets ke D1), berkas (Drive ke R2), identitas (Session ke token Cloudflare Access), penguncian (LockService ke SQL atomik), cache dan pembatas laju, fungsi kripto (Utilities ke Web Crypto, menjadi asinkron), dan unggah bertahap.
6. Yang bernilai tinggi dan layak disalin aturannya: validasi input, mesin status, tanda tangan baris v2, DTO publik berdaftar putih, dan aturan "VALID hanya bila semua syarat terpenuhi".
7. Temuan (bagian 8): revisi berantai dengan nomor surat yang sama ditolak (R-12); daftar kategori yang berlaku dikonfirmasi 22 dengan penulisan "MoU", jadi catatan lama 18 kategori dan `ujiFiturBaru` sudah usang (R-13); sel kunci pertama di sheet Konfigurasi berisi ID logo padahal kunci yang benar adalah `NAMA_SISTEM`, sudah dikonfirmasi pemilik (R-21).
8. Revisi 3: pemilik sudah menjawab Q1 sampai Q7. Ada **14 surat sungguhan yang QR-nya sudah terbit**, deployment Publik berjalan sebagai pemilik dan terbuka untuk siapa saja, dan nilai konfigurasi sudah dikonfirmasi.
9. Rekomendasi: bangun sistem baru **paralel**, jangan menyentuh sistem lama sampai paritas data terbukti, dan pilih **opsi B** (bagian 9.3) karena sudah ada 14 QR sungguhan. Datanya kecil (14 surat), jadi ekspor manual cukup (D-08).

---

## 1. Cakupan dan batasan audit

**Diaudit:** kode sumber dan manifest (22 file), logika bisnis, alur data, dependensi, dan rancangan keamanan sejauh terlihat di kode.

**Tidak diaudit karena tidak ada di file yang dikirim:**

- Isi sheet `Surat`, `AuditLog`, `AdminDiizinkan`, `Konfigurasi` (data nyata).
- Isi folder Drive dan pengaturan berbagi file yang sebenarnya.
- Nilai Script Properties (termasuk `ROW_SIGNING_SECRET`; nilainya tidak boleh dikirim ke chat).
- Pengaturan tiap deployment ("Admin v0", "Publik v0"): siapa yang menjalankan dan siapa yang boleh mengakses.
- Perilaku saat dijalankan (kecepatan, kuota, kegagalan Drive).

---

## 2. Inventaris file dan fungsinya

| # | File | Fungsi file | Isi utama |
|---|---|---|---|
| 1 | `Code.gs` | Titik masuk web app | `doGet` (router halaman), `adminApi` (pintu API admin), `daftarAksi_` (16 aksi dan peran), `responGalat_`, halaman bantu (`keHtml_`, `halamanUjiKeamanan_`, `halamanTertolak_`, `halamanDashboard_`, `sertakan_`), `escapeHtml_`, `bersihkanUntukKlien_`, `ujiPublikAktif_` |
| 2 | `Config.gs` | Konstanta dan skema | `APP`, `NAMA_FOLDER`, `SHEETS`, `PROP`, `STATUS`, `ROLE`, `SCHEMA` (4 sheet), `KOLOM_ANGKA`, `DEFAULT_KONFIGURASI` (19 kunci) |
| 3 | `Utils.gs` | Pembantu umum | `withLock_`, `nowIso_`, normalisasi email, akses sheet generik (`readHeaders_`, `getHeaderMap_`, `readAllObjects_`, `appendRowObject_`), `getKonfigurasi_`, `bacaDaftarAdmin_` |
| 4 | `Audit.gs` | Pencatatan audit | `catatAudit_` (hanya menambah baris, mengembalikan true/false), `emailPelakuSaatIni_` |
| 5 | `Setup.gs` | Pemasangan awal (dijalankan pemilik dari editor) | `setupAwal`, `periksaSetup`, `bagikanAksesPetugas`, pembuat sheet, validasi data, proteksi sheet, pembuat folder |
| 6 | `Validation.gs` | Galat aplikasi dan validasi | `galat_`, `sanitizeTeks_`, validasi teks, nomor surat, tanggal (`dd-MM-yyyy`), pilihan daftar, kategori, metadata surat, ID dokumen, hasil file |
| 7 | `Security.gs` | Kripto dan ID | `sha256Hex_`, `hmacHex_`, `buatDocumentId_` (format `YTB-XXXX-XXXX-XXXX`), `tandaTanganBaris_` (v2, 19 kolom), `verifikasiTandaTanganBaris_`, `samaKonstan_` |
| 8 | `Auth.gs` | Identitas dan otorisasi | `getIdentitas_`, `evaluasiAkses_` (fungsi murni), `requireAdmin_`, `kanonikEmail_` (titik dan plus Gmail), `catatAksesDitolak_`, `pastikanPemilikAktif_` |
| 9 | `Database.gs` | Semua operasi data Surat | draft, finalisasi, batal, cabut, revisi, kedaluwarsa, daftar dan cari, detail, statistik, daftar audit, `dtoAdmin_`, `jalankanTerlacak_`, `konfigurasiKlien_`, mesin status |
| 10 | `FileService.gs` | PDF di Drive | unggah bertahap (cache sesi + berkas sementara base64), simpan PDF asli dan final, SHA-256 dari byte tersimpan, atur akses file, kunci file saat dicabut, logo, pembersihan |
| 11 | `Verifikasi.gs` | Verifikasi publik | `publicVerify`, `verifikasiDokumen_`, `periksaDokumenAktif_`, `dtoPublik_`, cache 60 detik, pembatas laju, `catatAnomali_`, `halamanVerifikasi_` |
| 12 | `AuditProyek.gs` | Alat periksa manual | `auditProyekTahap7`, `auditSemuaDokumenAktif`, `diagnosisBerkasTahap7` |
| 13 | `TestTahap3.gs` | Uji backend | `ujiBackendTahap3` |
| 14 | `TestTahap6.gs` | Uji verifikasi | `ujiVerifikasiTahap6` |
| 15 | `TestTahap7.gs` | Uji unggah dan integrasi | `ujiIntegrasiTahap7` |
| 16 | `TestFiturBaru.gs` | Uji daftar pilihan | `ujiFiturBaru` |
| 17 | `appsscript.json` | Manifest | zona waktu `Asia/Jakarta`, runtime V8, scope `spreadsheets`, `drive`, `userinfo.email`, web app `executeAs: USER_ACCESSING`, `access: ANYONE` (nilai bawaan proyek; tiap deployment punya pengaturan sendiri) |
| 18 | `Admin.html` | Kerangka dashboard | menu, ringkasan, wizard 5 langkah, daftar, audit, dialog detail; memuat 4 pustaka CDN |
| 19 | `Styles.html` | CSS dashboard | gaya, responsif, mode HP |
| 20 | `JavaScript.html` | Logika dashboard | pemanggil API (`api()`), validasi formulir, ringkasan, daftar, audit, detail, wizard, unggah dan pratinjau PDF; membuka objek `window.YTB` |
| 21 | `JavaScriptQr.html` | Logika QR dan PDF | pembuatan QR, uji baca, penempatan (seret, preset, ukuran), penyisipan ke PDF (pdf-lib), uji QR pada PDF final, unggah bertahap, penerbitan |
| 22 | `Verify.html` | Halaman verifikasi publik | tampilan status, data dokumen, integritas, tautan PDF, pencarian ID manual |

---

## 3. Alur sistem saat ini

**Penerbitan (admin):**
Petugas masuk lewat deployment Admin, sistem memeriksa email terhadap sheet `AdminDiizinkan`. Petugas mengisi data, memilih PDF, lalu sistem membuat draft berstatus `DIPROSES` dan ID `YTB-XXXX-XXXX-XXXX`. Browser membuat QR, menyisipkannya ke PDF (halaman surat atau halaman tambahan), menguji bahwa QR terbaca, lalu mengunggah PDF asli dan PDF final secara bertahap. Server menyimpan keduanya di Drive, mengatur akses (final: siapa pun dengan tautan; asli: privat), menghitung SHA-256 dari byte yang tersimpan, lalu mengubah status menjadi `AKTIF`. Pada revisi, surat lama otomatis `DICABUT`.

**Verifikasi (publik):**
Pemindai membuka `URL_VERIFIKASI_PUBLIK?id=<ID>`. Halaman `Verify.html` memanggil `publicVerify`. Server memeriksa format ID, cache, pembatas laju, keberadaan baris, tanda tangan baris, status, lalu untuk dokumen `AKTIF` memeriksa berkas Drive dan menghitung ulang SHA-256. Hasil `VALID` hanya diberikan bila semua syarat terpenuhi.

**Status:** `DIPROSES` ke `AKTIF` atau `GAGAL`; `AKTIF` ke `DICABUT`. Tidak ada transisi lain.

---

## 4. Dependensi Google Apps Script

### 4.1 Layanan sisi server

| Layanan | Dipakai di | Fungsinya |
|---|---|---|
| `SpreadsheetApp` | Utils, Setup, Database, Verifikasi, AuditProyek, tes | Database 4 sheet, format teks `@`, validasi data, proteksi, `flush` |
| `DriveApp` | Setup, FileService, Verifikasi, AuditProyek, tes | Folder, buat dan baca file, `getBlob`, buang ke tong sampah, atur berbagi (`ANYONE_WITH_LINK` / `PRIVATE`), induk folder, mime, ukuran |
| `PropertiesService` | Utils, Security, Setup, Code, FileService | ID spreadsheet dan folder, `ROW_SIGNING_SECRET`, versi setup, `IZINKAN_UJI_PUBLIK` |
| `LockService` | Utils (`withLock_`) | Satu penulis pada satu waktu |
| `CacheService` | FileService, Verifikasi, Auth | Sesi unggah (3600 dtk), cache hasil verifikasi (60 dtk), pembatas laju, pembatas log akses ditolak (600 dtk) |
| `HtmlService` | Code, Verifikasi | Template (`createTemplateFromFile`), `setXFrameOptionsMode(ALLOWALL)` untuk halaman verifikasi |
| `Session` | Auth, Audit, Setup | `getActiveUser`, `getEffectiveUser`, `getScriptTimeZone` |
| `Utilities` | Security, Utils, FileService, Validation, Verifikasi | `computeDigest`, `computeHmacSha256Signature`, `getUuid`, `formatDate`, `base64Encode/Decode`, `newBlob`, `sleep` |
| `MimeType`, `Logger`, `console` | beberapa file | Tipe PDF, log |

Tidak dipakai: `UrlFetchApp`, `ScriptApp` (tidak ada trigger), `MailApp`, `doPost`.

### 4.2 Sisi klien

| Ketergantungan | Dipakai di | Catatan |
|---|---|---|
| `google.script.run` | `JavaScript.html` (`api()` memanggil `adminApi`), `Verify.html` (memanggil `publicVerify`) | Harus diganti `fetch` |
| Skriplet template `<?!= ?>`, `<? ?>`, `<?= ?>` | `Admin.html`, `Verify.html` | Harus diganti halaman statis |
| pdf.js 3.11.174 + worker | cdnjs, dengan SRI | Dapat dipakai |
| pdf-lib 1.17.1 | cdnjs tanpa SRI, cadangan unpkg | Dapat dipakai |
| qrcode-generator 1.0.3 | cdnjs, cadangan jsdelivr **1.4.4** (versi berbeda) | Dapat dipakai; seragamkan versi |
| jsQR 1.4.0 | jsdelivr, cadangan unpkg | Dapat dipakai |
| Tautan Drive `drive.google.com/file/d/<id>/view` dan `uc?export=download&id=<id>` | `Database.gs`, `FileService.gs`, `Verifikasi.gs`, klien | Diganti rute Worker |

### 4.3 Scope OAuth (manifest)

`spreadsheets` dan `drive` (akses penuh), serta `userinfo.email`. Di Cloudflare tidak ada scope Google sama sekali.

---

## 5. Kompatibilitas dengan Cloudflare Workers

| Status | Komponen | Alasan |
|---|---|---|
| Dapat dipakai langsung | `Validation.gs` (satu perubahan kecil: `Utilities.formatDate` pada batas tanggal), `evaluasiAkses_`, `kanonikEmail_`, mesin status (`pastikanTransisi_`), bentuk `dtoPublik_` dan `dtoAdmin_`, pesan status, seluruh logika klien (kecuali pemanggil API) | JavaScript murni |
| Ditulis ulang | Akses data, berkas, identitas, kunci, cache, pembatas laju, kripto, pembuat ID, format waktu, unggah, konfigurasi | API Google tidak ada di Workers |
| Dibuang | `HtmlService`, halaman uji `?uji=1`, `Setup.gs` (diganti migrasi SQL dan `wrangler`), `bagikanAksesPetugas`, `kunciFileSurat_` (ACL Drive), unggah bertahap, `bersihkanUnggahanTemporer`, introspeksi `globalThis` di `AuditProyek.gs`, `bersihkanUntukKlien_` | Tidak relevan di platform baru |

**Perbedaan perilaku yang harus ditangani:**

1. **Kripto menjadi asinkron.** `crypto.subtle` mengembalikan Promise, jadi `tandaTanganBaris_`, `verifikasiTandaTanganBaris_`, `buatDocumentId_`, dan semua pemanggilnya ikut `async`.
2. **Tidak ada LockService.** Keunikan nomor dan ID harus dijamin pernyataan SQL atomik, bukan kunci.
3. **Batas CPU Workers Free.** Menurut dokumentasi Cloudflare (dibaca 12-11-2026): CPU 10 ms per permintaan, 50 subrequest per permintaan, 100.000 permintaan per hari, badan permintaan maksimal 100 MB, memori 128 MB; waktu menunggu jaringan (R2, D1) tidak dihitung CPU. Sistem lama **menghitung ulang SHA-256 seluruh PDF pada setiap pemeriksaan publik**. Menghitung ulang hash PDF hingga 15 MB di Worker berisiko melewati 10 ms. **[DUGAAN]**, harus diukur di Tahap 4. Rencana: hash dihitung sekali saat unggah dan disimpan; R2 dapat memeriksa integritas saat `put` bila diberi `sha256` dan mengembalikan `checksums` pada `head/get` (dokumentasi R2). Verifikasi publik membandingkan checksum SHA-256 yang disimpan R2 dengan hash di D1, dan **gagal tertutup** bila checksum SHA-256 tidak ada. Hitung ulang penuh dijalankan sebagai tugas admin terpisah.
4. **Identitas.** `Session.getActiveUser()` diganti token JWT Cloudflare Access yang **divalidasi di Worker** (bukan sekadar membaca header email). Konsep `modePengguna` dan `MODE_SALAH` hilang.
5. **Zona waktu.** Asia/Jakarta tidak memakai waktu musim panas, jadi cap waktu ISO dengan `+07:00` dapat dibentuk tanpa pustaka tambahan, dengan format yang sama seperti sekarang.
6. **Akses data langsung oleh petugas.** Pada sistem lama, `bagikanAksesPetugas` memberi petugas hak Editor ke Spreadsheet dan folder utama (karena deployment admin berjalan "sebagai pengguna yang mengakses"). Pada sistem baru petugas tidak punya akses langsung ke data. Ini peningkatan keamanan.

---

## 6. Pemetaan fungsi lama ke teknologi pengganti

### 6.1 Titik masuk

| Lama | Perilaku lama | Baru (usulan) |
|---|---|---|
| `doGet` tanpa parameter pada deployment publik | Halaman awal pencarian ID | `GET /verifikasi` (halaman statis) |
| `doGet` dengan `?id=YTB-...` | `halamanVerifikasi_`, lalu `Verify.html`, lalu `publicVerify` | `GET /verifikasi?id=...` (statis); JS memanggil `GET /api/public/verify?id=...` |
| `doGet`, akun terdaftar di deployment admin | `halamanDashboard_` | `GET /admin/` (statis), dilindungi Cloudflare Access; Worker memvalidasi JWT |
| `doGet`, akun tidak terdaftar | `halamanTertolak_` | Respons 403 |
| `doGet ?uji=1` | Halaman uji keamanan publik | Dibuang, diganti uji otomatis |
| `doPost` | **Tidak ada di kode** | Tidak ada padanan |
| `google.script.run.adminApi({action, payload})` | Dispatcher 16 aksi | `POST /api/admin` dengan badan JSON yang sama |
| `google.script.run.publicVerify(id)` | Hanya-baca, publik | `GET /api/public/verify?id=...` |
| Tautan PDF final di Drive | Publik lewat Drive | `GET /api/public/pdf?id=...` (hanya status `AKTIF` dan lolos pemeriksaan) |
| Unduh PDF (`uc?export=download`) | Drive | Rute yang sama dengan `Content-Disposition: attachment` |
| `unggahMulai`, `unggahPotong`, `unggahSelesai` | 3 aksi + cache + berkas sementara | Satu rute unggah yang mengalirkan badan ke R2 (checksum SHA-256 diperiksa R2) |

### 6.2 Layanan Google ke layanan Cloudflare

| Lama | Baru | Catatan |
|---|---|---|
| `SpreadsheetApp` | **D1** | 4 tabel: `surat`, `audit_log`, `admin_diizinkan`, `konfigurasi` |
| `DriveApp` | **R2** | Kunci `asli/<ID>_asli.pdf`, `final/<ID>_final.pdf`; bucket tidak dibuka publik, akses hanya lewat Worker |
| `HtmlService` | **Frontend statis** (Workers Static Assets) | `Admin.html`, `Verify.html` menjadi berkas statis |
| `doGet` / `doPost` | **Routing Worker** (`fetch` handler) | Lihat 6.1 |
| `PropertiesService` | Secret dan variabel Worker + tabel `konfigurasi` | Rahasia hanya di secret Worker |
| `LockService` | `INSERT ... SELECT ... WHERE NOT EXISTS` dan `batch()` D1 | Atomik |
| `CacheService` | Cache API atau tabel D1 | Cache hasil publik harus dibatalkan saat status berubah |
| `Session` | JWT Cloudflare Access | Divalidasi terhadap kunci publik team domain dan audience |
| `Utilities.computeDigest` | `crypto.subtle.digest` / `DigestStream` | Asinkron |
| `Utilities.computeHmacSha256Signature` | `crypto.subtle` (HMAC) | Harus lolos uji vektor terhadap data lama |
| `Utilities.getUuid` | `crypto.randomUUID` | |
| `Utilities.formatDate` | Pemformat ISO `+07:00` | |
| `Utilities.base64*`, `newBlob` | Tidak diperlukan | Unggah biner langsung |
| `MimeType.PDF` | `application/pdf` | |

### 6.3 Pemetaan per file

Keterangan jenis: **Salin** = aturan dipakai ulang; **Tulis ulang** = fungsi sama, implementasi baru; **Buang** = tidak dibawa.

| File | Fungsi lama | Pengganti | Jenis |
|---|---|---|---|
| Code.gs | `doGet` | `fetch` handler + aset statis | Tulis ulang |
| | `adminApi`, `daftarAksi_`, `aksiPing_` | `POST /api/admin`, kontrak `{action,payload}` dan `{ok,data}` / `{ok:false,kode,pesan,ref}` dipertahankan | Tulis ulang |
| | `responGalat_` | Penangan galat (kode `GALAT_INTERNAL`, rujukan 8 karakter); cabang "lock" dibuang | Salin sebagian |
| | `keHtml_`, `halamanUjiKeamanan_`, `ujiPublikAktif_`, `halamanTertolak_`, `halamanDashboard_`, `sertakan_`, `escapeHtml_`, `bersihkanUntukKlien_` | Halaman statis, 403, uji otomatis | Buang |
| Config.gs | `APP`, `STATUS`, `ROLE`, `SCHEMA`, `KOLOM_ANGKA` | Modul konfigurasi dan skema D1 | Salin |
| | `SHEETS`, `PROP`, `NAMA_FOLDER` | Nama binding dan kunci R2 | Tulis ulang |
| | `DEFAULT_KONFIGURASI` | Seed D1 dari **nilai yang berlaku** (R-13) | Tulis ulang |
| Utils.gs | `withLock_` | SQL atomik | Tulis ulang |
| | `nowIso_` | Pemformat `+07:00` | Tulis ulang |
| | `normalizeEmail_`, `isEmailFormatValid_`, `getKonfigAngka_` | Sama | Salin |
| | `getProps_`, `getSpreadsheet_`, `getSheet_`, `readHeaders_`, `getHeaderMap_`, `readAllObjects_`, `appendRowObject_` | Query D1 | Buang |
| | `getKonfigurasi_`, `bacaDaftarAdmin_` | Baca tabel D1 | Tulis ulang |
| Audit.gs | `catatAudit_` | `INSERT` ke `audit_log` | Tulis ulang |
| | `emailPelakuSaatIni_` | Email dari JWT | Tulis ulang |
| Setup.gs | `setupAwal`, `periksaSetup`, helper | Migrasi SQL, `wrangler`, rute diagnostik admin | Buang |
| | `bagikanAksesPetugas` | Kebijakan Access (tidak ada berbagi Drive) | Buang |
| Validation.gs | semua fungsi | Modul validasi | Salin |
| Security.gs | `KOLOM_TTD_`, `ID_ALFABET_` | Sama | Salin |
| | `sha256Hex_`, `hmacHex_`, `bytesKeHex_`, `samaKonstan_`, `buatDocumentId_`, `tandaTanganBaris_`, `verifikasiTandaTanganBaris_`, `ambilRahasiaTtd_` | Web Crypto, asinkron; rahasia = secret Worker | Tulis ulang |
| Auth.gs | `kanonikEmail_`, `evaluasiAkses_`, `tolak_` | Sama | Salin |
| | `getIdentitas_` | Validasi JWT Access | Tulis ulang |
| | `requireAdmin_`, `catatAksesDitolak_`, `bacaDaftarAdminAman_` | Logika sama, penyimpanan baru | Tulis ulang |
| | `pastikanPemilikAktif_` | Tidak diperlukan | Buang |
| Database.gs | `BOLEH_DIUBAH_`, `pastikanTransisi_`, `dtoAdmin_`, `buatUrlVerifikasi_` | Aturan sama | Salin |
| | `cekNomorBentrok_`, `buatIdUnik_`, `buatDraft_`, `siapkanPenerbitan_`, `finalisasiPenerbitan_`, `batalkanProses_`, `cabutSurat_`, `siapkanRevisi_`, `tandaiDraftKedaluwarsa_`, `perbaruiBarisSurat_`, `pastikanTtdValid_`, `jalankanTerlacak_` | SQL; semantik audit "_MULAI wajib berhasil, jika gagal operasi batal" dipertahankan | Tulis ulang |
| | `daftarSurat_`, `bacaRiwayatAudit_`, `detailSurat_`, `statistikSurat_`, `daftarAudit_`, `konfigurasiKlien_` | Query D1 dengan indeks | Tulis ulang |
| | `pastikanUrlDasar_` | Pola URL baru (bukan `script.google.com`) | Tulis ulang |
| FileService.gs | `unggahMulai_`, `unggahPotong_`, `unggahSelesai_`, `bacaSesi_`, `namaTemp_`, `kunciSesi_`, `bersihkanUnggahanTemporer` | Satu rute unggah ke R2 | Buang |
| | `ambilDraftUntukUnggah_`, `catatFileDraft_`, `selesaikanPenerbitan_` | Alur sama | Tulis ulang |
| | `sha256DariFileDrive_`, `periksaFileTersimpan_` | R2 `head` (ukuran, tipe, checksum) | Tulis ulang |
| | `kunciFileSurat_` | Akses R2 hanya lewat Worker yang mengecek status | Buang |
| | `ambilLogo_` | Aset statis | Buang |
| Verifikasi.gs | `pesanStatus_`, `integritasKosong_`, `hasilPublik_`, `dtoPublik_` | Sama | Salin |
| | `verifikasiDokumen_`, `periksaDokumenAktif_` | Urutan syarat sama; cara cek hash lihat bagian 5 | Tulis ulang |
| | cache, `lajuBoleh_`, `catatAnomali_` | Cache API atau D1 | Tulis ulang |
| | `publicVerify`, `halamanVerifikasi_` | `GET /api/public/verify`, halaman statis + `GET /api/public/config` | Tulis ulang |
| AuditProyek.gs | tiga fungsi | Rute diagnostik admin dan uji otomatis; `auditSemuaDokumenAktif` menjadi tugas admin | Tulis ulang |
| Test*.gs | empat fungsi uji | Matriks uji penerimaan (bagian 10.5) | Tulis ulang |
| Admin.html | kerangka | `public/admin/index.html` (skriplet diganti tag `<link>` dan `<script src>`) | Tulis ulang |
| Styles.html | CSS | `styles.css` (tag `<style>` dibuang) | Salin |
| JavaScript.html | logika | `app.js`; `api()` memakai `fetch`; cek `google.script` dibuang; jalur worker pdf.js lokal | Salin + ubah |
| JavaScriptQr.html | QR dan PDF | `qr.js`; `unggahBerkas` menjadi satu permintaan; pustaka dihosting sendiri | Salin + ubah |
| Verify.html | halaman publik | `public/verifikasi/index.html`; skriplet diganti `fetch`; `data-id` dari `location.search` | Salin + ubah |

### 6.4 Kontrak API yang dipertahankan

16 aksi pada `adminApi`:

- **Admin dan petugas:** `ping`, `konfigurasiKlien`, `statistik`, `daftarSurat`, `detailSurat`, `siapkanPenerbitan`, `batalkanProses` (petugas hanya untuk draft miliknya), `ambilLogo`, `unggahMulai`, `unggahPotong`, `unggahSelesai`, `selesaikanPenerbitan`.
- **Admin saja:** `siapkanRevisi`, `cabutSurat`, `tandaiDraftKedaluwarsa`, `daftarAudit`.

Aksi `ambilLogo`, `unggahMulai`, `unggahPotong`, `unggahSelesai` tidak dibawa (diganti aset statis dan rute unggah). Sisanya mempertahankan nama dan bentuk respons agar `JavaScript.html` hampir tidak berubah.

Kode galat yang dipakai klien untuk mengunci layar dan **harus dipertahankan**: `TIDAK_LOGIN`, `TIDAK_TERDAFTAR`, `AKUN_NONAKTIF`, `AKUN_GANDA`, `PERAN_TIDAK_VALID`, `AKSES_DITOLAK` (`MODE_SALAH` hilang bersama konsep mode eksekusi).

Status publik: `VALID`, `DICABUT`, `TIDAK_DITEMUKAN`, `TIDAK_DAPAT_DIVERIFIKASI`, `INTEGRITAS_TIDAK_SESUAI`.

---

## 7. Data yang perlu dipindahkan

| # | Data | Sumber | Jumlah | Tujuan | Catatan |
|---|---|---|---|---|---|
| 1 | Surat (23 kolom) | Sheet `Surat` | **14 surat sungguhan** dengan QR terbit (jawaban Q3). Status tiap surat belum diketahui. | D1 `surat` | Semua nilai teks kecuali `versiDokumen`. Baris `UJI-*`, bila ada, tidak dipindah. |
| 2 | Audit log (7 kolom) | Sheet `AuditLog` | 354 baris saat Tahap 7 ditutup; jumlah sekarang **[BELUM DIKETAHUI]** | D1 `audit_log` | Riwayat tidak dihapus. Cakupan impor diputuskan (D-05). |
| 3 | Akun admin dan petugas | Sheet `AdminDiizinkan` | 1 ADMIN + 2 PETUGAS aktif (catatan proyek) | D1 `admin_diizinkan` + kebijakan Access | Email harus cocok dengan email yang dipakai untuk login Access. |
| 4 | Konfigurasi | Sheet `Konfigurasi` | 19 baris; nilai sudah dikonfirmasi (Q5, Q7) | D1 `konfigurasi` | Pakai nilai yang berlaku: 22 kategori dengan "MoU" (R-13). Seed `NAMA_SISTEM` diisi "SISTEM VERIFIKASI DOKUMEN DIGITAL MTs YATABU" karena di sheet lama kuncinya tertulis ID logo (R-21). |
| 5 | PDF asli | Drive `Surat_Asli` | tergantung baris 1 | R2 `asli/` | Salin biner persis, uji SHA-256 sebelum dan sesudah. |
| 6 | PDF final | Drive `Surat_Final` | tergantung baris 1 | R2 `final/` | Wajib identik; hash harus sama dengan `sha256Final`. |
| 7 | Logo | Drive (`LOGO_FILE_ID`) | 1 berkas, PNG/JPG | Aset statis | `LOGO_FILE_ID` sudah diterima (Q4). Berkasnya diunduh pemilik. |
| 8 | Rahasia tanda tangan baris | Script Properties `ROW_SIGNING_SECRET` | 1 nilai | Secret Worker (oleh pemilik) | Tidak boleh dikirim ke chat. Lihat D-04. |
| 9 | ID spreadsheet dan folder | Script Properties | 5 nilai | Tidak dipindah | Hanya rujukan saat ekspor. |
| 10 | Alamat deployment Publik dan Admin | Manage deployments | 2 alamat | Dicatat sebagai bukti | Alamat Publik sudah diterima (9.7). Alamat Admin tidak diperlukan. |
| 11 | Kode sumber | 22 file | | `legacy/apps-script/` di GitHub | Salinan baca-saja, tanpa rahasia. |

### 7.1 Usulan skema D1 (difinalkan di Tahap 5)

```sql
CREATE TABLE surat (
  documentId TEXT PRIMARY KEY,
  nomorSurat TEXT NOT NULL,
  nomorSuratKey TEXT NOT NULL,
  perihal TEXT NOT NULL,
  kategori TEXT NOT NULL DEFAULT '',
  tanggalSurat TEXT NOT NULL,              -- yyyy-MM-dd
  namaPenandatangan TEXT NOT NULL,
  jabatanPenandatangan TEXT NOT NULL,
  namaPenandatangan2 TEXT NOT NULL DEFAULT '',
  jabatanPenandatangan2 TEXT NOT NULL DEFAULT '',
  tanggalPencatatan TEXT NOT NULL,         -- ISO 8601 dengan +07:00
  emailPetugas TEXT NOT NULL,
  originalFileId TEXT NOT NULL DEFAULT '', -- kunci R2 (data impor memuat ID Drive lama di kolom terpisah)
  finalFileId TEXT NOT NULL DEFAULT '',
  verificationUrl TEXT NOT NULL DEFAULT '',
  sha256Final TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('DIPROSES','AKTIF','DICABUT','GAGAL')),
  tanggalPencabutan TEXT NOT NULL DEFAULT '',
  alasanPencabutan TEXT NOT NULL DEFAULT '',
  emailPencabut TEXT NOT NULL DEFAULT '',
  versiDokumen INTEGER NOT NULL DEFAULT 1,
  menggantikanDocumentId TEXT NOT NULL DEFAULT '',
  rowSignature TEXT NOT NULL DEFAULT '',
  sumber TEXT NOT NULL DEFAULT 'baru'      -- 'apps-script' untuk data impor; tidak ikut ditandatangani
);
CREATE INDEX idx_surat_nomor ON surat(nomorSuratKey);
CREATE INDEX idx_surat_status ON surat(status);
CREATE INDEX idx_surat_catat ON surat(tanggalPencatatan);
```

Nama kolom sengaja sama dengan sheet lama agar uji paritas dan tanda tangan baris mudah dibandingkan. Keunikan nomor surat **tidak** memakai indeks unik polos (lihat R-12); aturannya ditegakkan dengan `INSERT ... SELECT ... WHERE NOT EXISTS` dalam satu pernyataan atomik.

Tabel lain: `audit_log` (logId, waktu, emailPelaku, aksi, documentId, hasil, detail), `admin_diizinkan` (email, nama, peran, aktif, ditambahkanPada, catatan), `konfigurasi` (kunci, nilai, keterangan).

---

## 8. Risiko

Tingkat: T = tinggi, S = sedang, R = rendah.

| ID | Risiko | Tk | Mitigasi |
|---|---|---|---|
| R-01 | **QR lama bergantung pada alamat `script.google.com/.../exec`** (dari `buatUrlVerifikasi_` dan `pastikanUrlDasar_`). Bila deployment Publik dihapus atau diarsipkan, akun pemilik ditutup, atau aksesnya diubah, semua QR lama mati. **Revisi 2: sudah ada 14 QR sungguhan, jadi risiko ini nyata.** | T | Catat alamat deployment. Jangan hapus atau arsipkan. Untuk perubahan kode gunakan "Edit deployment, versi baru" (alamat tetap), bukan "New deployment" (alamat baru) **[DUGAAN, sepengetahuan saya]**. Simpan salinan kode di GitHub. Pastikan kesinambungan akun pemilik. |
| R-02 | Apps Script tidak dapat membalas dengan redirect HTTP, dan navigasi otomatis dari halaman Apps Script ke domain lain kemungkinan diblokir oleh sandbox iframe (hanya boleh setelah klik pengguna) **[DUGAAN]**. | S | Rencana tidak bergantung pada redirect otomatis. Diuji di Tahap 10 sebelum diandalkan. |
| R-03 | **Dua sumber kebenaran** (Sheets/Drive dan D1/R2). Surat dicabut di sistem baru tetapi QR lama masih membaca Sheets dan tetap menampilkan `VALID`. **Revisi 2: dengan 14 surat sungguhan, skenario ini mungkin terjadi.** | T | Satu sumber kebenaran saat cutover. Opsi B atau C (bagian 9.3). Bekukan penerbitan di sistem lama sebelum impor akhir. |
| R-04 | **[TERSELESAIKAN pada revisi 2]** Deployment Publik dijalankan sebagai pemilik dengan akses "siapa saja" (jawaban Q2), jadi pemindai tidak perlu login Google. Deployment Admin dijalankan sebagai pengguna yang mengakses, dengan akses "siapa saja yang memiliki akun Google". Catatan: karena Publik berjalan sebagai pemilik dengan scope Drive penuh, fungsi yang dapat dipanggil dari halaman publik harus tetap dijaga. | R | Tidak ada tindakan. Di sistem baru tidak ada pengguna anonim yang berjalan sebagai pemilik. |
| R-05 | Integritas berkas saat dipindah. PDF harus identik bit demi bit agar `sha256Final` tetap cocok. | T | Hitung SHA-256 sebelum dan sesudah, bandingkan satu per satu. Jangan konversi atau buka-simpan ulang PDF. |
| R-06 | `ROW_SIGNING_SECRET` hanya ada di Script Properties. Hilang: baris lama tidak dapat diverifikasi. Bocor: baris dapat dipalsukan. | T | Cadangkan di tempat aman milik pemilik. Pemilik memindahkannya sendiri ke secret Worker (saya tidak pernah melihatnya). Atau tanda tangani ulang setelah diverifikasi (D-04). |
| R-07 | Representasi data berbeda. Tanda tangan baris dihitung dari string kanonik, sehingga bentuk nilai (mis. `versiDokumen` sebagai `"1"`, tanggal sebagai teks) harus identik. | S | Ekspor sebagai teks. Verifikasi tanda tangan setiap baris di Worker sebelum impor dianggap sah. |
| R-08 | Batas CPU 10 ms Workers Free (bagian 5, poin 3). | S | Hash disimpan dan dibandingkan lewat checksum R2. Ukur di Tahap 4. |
| R-09 | Hilangnya penguncian: dua penerbitan bersamaan dapat membuat nomor atau ID ganda. | S | SQL atomik, `batch()`, kunci primer `documentId`. |
| R-10 | Rute admin yang tidak memvalidasi JWT Access dapat dibuka lewat alamat lain (mis. `workers.dev`). Header email saja mudah dipalsukan bila Worker terbuka. | T | Validasi JWT (kunci publik team domain dan audience) di setiap rute admin. |
| R-11 | Login Google di Access belum berhasil (email tidak dikembalikan). Sementara memakai One-time PIN, yang bergantung pada pengiriman email. | S | Dua admin terdaftar. Google dicoba lagi nanti. |
| R-12 | **[TEMUAN KODE]** Revisi berantai. `cekNomorBentrok_` hanya mengecualikan surat yang sedang direvisi dan yang berstatus `GAGAL`. Pada revisi kedua dengan nomor yang sama, versi 1 yang berstatus `DICABUT` masih menahan nomor, sehingga ditolak dengan `NOMOR_SUDAH_ADA`. Uji lama hanya menguji satu tingkat revisi. Indeks unik polos di D1 juga akan memblokir revisi pertama. | S | Putuskan kebijakan (D-06). Di sistem baru tegakkan aturan dengan pernyataan atomik yang mengecualikan rantai revisi. |
| R-13 | **[TERSELESAIKAN pada revisi 3]** Pemilik mengonfirmasi bahwa daftar kategori yang berlaku berjumlah **22**, dengan penulisan **"MoU"**. Catatan proyek lama (18 kategori, penulisan "Mou") dan `ujiFiturBaru` (memeriksa 18 kategori dan "Mou") sudah usang. Menurut pembacaan kode, `ujiFiturBaru` akan gagal pada dua pemeriksaan bila dijalankan terhadap sheet saat ini **[TEMUAN KODE, belum dijalankan]**. Revisi 1 dokumen ini sempat menyatakan 18 kategori tanpa dasar data; itu sudah dikoreksi. Daftar nama penandatangan tertanam di kode lama. | R | Seed D1 memakai 22 kategori. Uji penerimaan sistem baru memakai 22 kategori dan "MoU". Daftar disimpan di D1, bukan di kode baru. |
| R-14 | Tanda tangan baris tidak mencakup `kategori`, `nomorSuratKey`, `verificationUrl` (disengaja). Perubahan manual pada kolom itu tidak terdeteksi. | R | Catatan. Putuskan apakah versi tanda tangan berikutnya memasukkan `kategori`. |
| R-15 | Pustaka CDN: pdf-lib dan qrcode-generator tanpa SRI; cadangan unpkg dan jsdelivr memakai versi berbeda. | S | Hosting sendiri, versi dipaku, CSP ketat. |
| R-16 | Domain QR baru harus permanen. QR yang sudah tercetak mengikat alamat; subdomain `workers.dev` bergantung pada nama akun dan Worker. | T | Putuskan domain sebelum QR pertama diterbitkan (D-03). Domain sendiri berbayar: tanya dulu sesuai aturan layanan gratis. |
| R-17 | Catatan kebijakan privasi: kategori seperti Rapor, Panggilan, Peringatan, Mutasi, Lulus berpotensi memuat data siswa, dan PDF final dapat dibuka siapa pun yang memegang tautan (sudah disadari lewat kotak persetujuan di wizard). Migrasi tidak mengubah kebijakan ini kecuali diminta. | S | D-07. |
| R-18 | Alat uji lama bergantung pada Apps Script. Tanpa penggantian, paritas perilaku tidak dapat dibuktikan. | S | Petakan menjadi uji penerimaan (bagian 10.5). |
| R-19 | Teks usang di UI: `JavaScriptQr.html` setelah penerbitan masih menyebut "halaman verifikasi sementara ... dibuat di Tahap 6". Komentar di `Code.gs` juga menyebut halaman sementara. | R | Perbarui saat porting. |
| R-20 | Prototipe tanda tangan digital internal (opsi P2) dan penyematan Google Sites (Tahap 8 lama) belum diintegrasikan. | R | Tetap sebagai catatan di bagian 10.6. |
| R-21 | **[TEMUAN DATA, dikonfirmasi pemilik pada revisi 4]** Pada sheet `Konfigurasi`, sel kunci pada baris data pertama berisi ID logo, sedangkan kunci yang benar adalah `NAMA_SISTEM` (nilainya "SISTEM VERIFIKASI DOKUMEN DIGITAL MTs YATABU"). Selama sel itu belum diganti, kunci `NAMA_SISTEM` tidak ditemukan. Menurut pembacaan kode, `konfigurasiKlien_` dan `halamanVerifikasi_` memakai teks cadangan dari `APP.NAMA_SISTEM`, jadi tampilan tidak terganggu. Namun `periksaSetup` dan `auditProyekTahap7` seharusnya melaporkan "Kunci Konfigurasi hilang: NAMA_SISTEM", dan `setupAwal` yang dijalankan ulang akan menambah baris baru. Apakah sel di sheet sudah diganti, belum saya ketahui. | R | Seed D1 memakai `NAMA_SISTEM`. Mengganti sel di sheet lama hanya mengubah data (bukan kode atau QR) dan menjadi tindakan pemilik; setelahnya `periksaSetup` seharusnya tidak lagi melaporkan kunci hilang. |

---

## 9. Strategi migrasi tanpa kehilangan verifikasi QR

### 9.1 Fakta dari kode

- QR memuat `verificationUrl` baris itu, yaitu `URL_VERIFIKASI_PUBLIK + "?id=" + encodeURIComponent(documentId)`.
- QR lama tetap bisa dipakai hanya bila tiga hal terjaga: (1) deployment Publik hidup di alamat yang sama, (2) `documentId` tetap terdaftar, (3) status dan hash tetap benar.
- PDF final lama tidak boleh diubah (hash tercatat).
- Surat sungguhan dengan QR yang sudah terbit: **14** (jawaban Q3). Berapa yang sudah tercetak atau terkirim, dan berapa yang sudah dicabut, belum diketahui, jadi semuanya dianggap beredar.

### 9.2 Prinsip

1. Tidak ada perubahan pada deployment atau alamat lama sebelum paritas terbukti.
2. `documentId`, format ID, dan hash tidak berubah.
3. Satu sumber kebenaran pada saat cutover.
4. Gagal tertutup: bila ragu, tampilkan `TIDAK DAPAT DIVERIFIKASI`, bukan `VALID`.

### 9.3 Opsi untuk QR lama

| Opsi | Cara | Kelebihan | Kekurangan |
|---|---|---|---|
| A. Bekukan sistem lama | Deployment Publik lama dibiarkan membaca Sheets dan Drive apa adanya | Tanpa mengubah kode | R-03 berlaku. Aman hanya bila tidak ada QR sungguhan, atau tidak akan ada pencabutan. |
| **B. Sistem lama menjadi proksi tipis** | Setelah paritas terbukti, satu fungsi (`publicVerify`) diubah agar memanggil API publik Worker lewat `UrlFetchApp`, lalu deployment yang sama diberi versi baru (alamat tetap) | Satu sumber kebenaran, QR lama tetap menampilkan hasil terbaru | Mengubah kode lama (perlu persetujuan). Perlu scope tambahan dan otorisasi ulang oleh pemilik. Gagal tertutup bila Worker tidak terjangkau. |
| C. Halaman lama hanya berisi tautan | Halaman lama tidak memberi putusan, hanya tombol menuju halaman baru | Tidak ada putusan usang | Mengubah kode lama. Pemindai harus mengetuk tombol. |
| D. Redirect otomatis | Tidak diandalkan (R-02) | | |

**Rekomendasi (revisi 2):** karena sudah ada 14 QR sungguhan, pakai **B**. Opsi A tidak lagi aman: satu pencabutan di sistem baru setelah cutover akan membuat QR lama menampilkan status yang salah.

### 9.4 QR baru

QR baru mengarah ke `https://<domain-permanen>/verifikasi?id=<ID>`. Format ID sama. PDF final dibangun di browser dengan pdf-lib seperti sekarang. Domain diputuskan sebelum QR pertama diterbitkan (D-03).

### 9.5 Kriteria paritas (wajib lulus sebelum cutover)

Untuk setiap ID yang ada di sistem lama:

1. ID ada di D1 dan field publik identik (nomor surat, perihal, tanggal surat, penandatangan 1 dan 2, jabatan 1 dan 2, tanggal pencatatan, versi).
2. Status sama (`AKTIF` menjadi `VALID`, `DICABUT` menjadi `DICABUT`).
3. SHA-256 berkas final di R2 sama dengan `sha256Final` lama dan sama dengan hitungan independen (`Get-FileHash` atau `shasum -a 256`).
4. Ukuran byte sama.
5. Tanda tangan baris valid (bila dipertahankan).
6. Respons publik tidak memuat `emailPetugas`, `emailPencabut`, `alasanPencabutan`, ID berkas, atau `rowSignature`.
7. Kasus ID tidak dikenal, format salah, dicabut, hash tidak cocok, dan berkas hilang menghasilkan status yang benar.
8. Minimal satu QR lama yang dicetak dipindai dengan HP dan menampilkan halaman yang benar setelah opsi B atau C aktif.

### 9.6 Rollback

Sampai cutover, kode dan alamat lama tidak diubah, jadi rollback berarti tetap memakai sistem lama. Setelah opsi B atau C diterapkan, rollback berarti memilih kembali versi sebelumnya pada deployment yang sama di Manage deployments (alamat tidak berubah) **[DUGAAN, sepengetahuan saya]**.

### 9.7 Aset kritis sistem lama (ditambahkan pada revisi 2)

- `URL_VERIFIKASI_PUBLIK` saat ini (sudah tercetak di QR semua surat, jadi bukan rahasia):
  `https://script.google.com/macros/s/AKfycbx_V6t5p3UWFfmcsKk7A88E4JaPcUE3mnYCyGTTDD1Zlt4N3A2rZupL_GOTAX5huNNVJw/exec`
- Deployment Publik: dijalankan sebagai pemilik, akses siapa saja. Deployment Admin: dijalankan sebagai pengguna yang mengakses, akses siapa saja yang memiliki akun Google.
- Aturan sampai ada keputusan resmi: deployment tidak dihapus atau diarsipkan; perubahan hanya lewat "Edit deployment, versi baru" (bukan "New deployment"); setelan "Execute as" dan "Who has access" tidak diubah; akun pemilik tetap aktif.
- Pengaman yang tidak mengubah apa pun (disarankan sebelum Tahap 1):
  1. Unduh sheet `Surat`, `AuditLog`, `AdminDiizinkan`, dan `Konfigurasi` sebagai CSV.
  2. Unduh PDF asli dan PDF final dari ke-14 surat.
  3. Hitung SHA-256 tiap PDF final (`Get-FileHash namafile.pdf -Algorithm SHA256`) dan bandingkan dengan kolom `sha256Final`.
  4. Simpan di tempat offline milik pemilik. Jangan simpan di GitHub karena berisi data surat.

---

## 10. Fitur yang harus dipertahankan

### 10.1 Admin

- F-01 Login hanya untuk akun terdaftar dan aktif; peran ADMIN dan PETUGAS; akun ganda, nonaktif, dan peran tidak valid ditolak.
- F-02 Ringkasan: jumlah per status, jumlah bulan ini, jumlah per kategori, banner bila URL verifikasi belum siap.
- F-03 Wizard 5 langkah: data surat, PDF dan pratinjau, tinjau, QR dan terbit, selesai.
- F-04 Validasi: nomor surat unik (tanpa membedakan huruf besar/kecil dan spasi); tanggal `dd-MM-yyyy`; perihal 3 sampai 300 karakter; kategori dari daftar di sheet Konfigurasi (22 pilihan, penulisan "MoU"); Penandatangan 1 dan Jabatan 1 wajib; Penandatangan 2 dan Jabatan 2 opsional tetapi berpasangan dan tidak boleh sama dengan yang pertama.
- F-05 Batas ukuran PDF (`MAKS_UKURAN_MB`, final 1,5 kali), pemeriksaan tanda `%PDF-`, penolakan PDF terenkripsi.
- F-06 Pratinjau PDF, rotasi dan crop box dihormati.
- F-07 QR: koreksi galat otomatis (Q atau H), logo dengan penurunan persen otomatis, uji baca QR sebelum dipakai, preset posisi, geser dengan seret atau tombol, ukuran 20 sampai 50 mm, label di bawah QR, mode "pada halaman" dan "halaman tambahan di akhir".
- F-08 Uji baca QR pada PDF final sebelum diunggah; gagal berarti tidak ada yang diunggah.
- F-09 Metadata PDF (judul, penulis, subjek, kata kunci, pembuat) tanpa klaim tanda tangan elektronik tersertifikasi.
- F-10 Penerbitan: PDF asli dan final tersimpan terpisah, SHA-256 dari byte yang benar-benar tersimpan, status menjadi `AKTIF`.
- F-11 Pembatalan draft (pemilik draft atau ADMIN), draft kedaluwarsa (ADMIN) untuk membebaskan nomor.
- F-12 Revisi (ADMIN): versi bertambah, surat lama otomatis dicabut setelah revisi aktif.
- F-13 Pencabutan (ADMIN): alasan 10 sampai 500 karakter dan pernyataan persetujuan; berkas final tidak lagi dapat dibuka publik.
- F-14 Daftar surat dengan pencarian, filter status dan tanggal, paginasi; detail dengan riwayat audit; salin tautan verifikasi; unduh PDF final.
- F-15 Audit log (ADMIN) dengan pencarian.

### 10.2 Publik

- F-20 Lima status dengan pesan baku; `VALID` hanya bila: format ID benar, baris ada, tanda tangan baris valid, status `AKTIF`, hash dan ID berkas tercatat benar, berkas ada dan berupa PDF tidak kosong, hash cocok.
- F-21 Hanya field daftar putih yang tampil. Yang dicabut hanya menampilkan tanggal pencabutan, bukan alasan.
- F-22 Tautan PDF hanya untuk `VALID` dan hanya bila PDF memang dapat dibuka publik.
- F-23 Klien juga menolak `VALID` yang tidak lengkap dan mengubahnya menjadi `TIDAK DAPAT DIVERIFIKASI`.
- F-24 Pencarian ID manual, teks "cara memeriksa sendiri", disclaimer bahwa sistem bukan PSrE.
- F-25 Pembatas laju (120 pencarian dan 20 pemeriksaan hash per menit), cache singkat yang dibatalkan saat status berubah, pencatatan anomali ke audit tanpa membanjiri log.
- F-26 Halaman dapat disematkan (frame) untuk keperluan portal.

### 10.3 Keamanan dan integritas

- F-30 Audit "_MULAI" wajib tercatat sebelum aksi sensitif; bila gagal, aksi dibatalkan.
- F-31 Tanda tangan baris v2 (19 kolom) dan penolakan operasi pada baris yang tidak konsisten.
- F-32 Deteksi ID ganda; ID dibuat acak dengan alfabet 32 karakter tanpa I, O, 0, 1.
- F-33 Daftar putih kolom yang boleh diubah setelah terbit; transisi status terbatas.
- F-34 Sanitasi input (karakter kontrol, karakter tak terlihat, `<`, `>`, awalan `= + - @`).
- F-35 Perbandingan hash dengan waktu konstan.
- F-36 Email Gmail dikanonkan (titik dan `+`) saat mencocokkan akun.

### 10.4 Operasional

- F-40 Pemeriksaan kesehatan setara `periksaSetup` dan `auditProyekTahap7`.
- F-41 Audit ulang hash semua dokumen `AKTIF` setara `auditSemuaDokumenAktif`.
- F-42 Daftar pilihan (kategori, penandatangan, jabatan) dapat diubah tanpa mengubah kode (cara pengelolaannya: D-09).

### 10.5 Matriks uji penerimaan

Setiap pemeriksaan pada empat fungsi uji lama dan `auditProyekTahap7` dijadikan satu kasus uji baru. Menurut catatan hasil uji pemilik, jumlahnya sekitar 179 pemeriksaan uji (71 + 29 + 44 + 35) ditambah 38 pemeriksaan audit. Kelompoknya: primitif (SHA-256 "abc", 150 ID unik, sanitasi, tanggal), otorisasi (10 skenario), alur data (draft, nomor ganda, finalisasi, cabut, revisi, perubahan manual terdeteksi), verifikasi publik (ID salah, draft, hash berbeda, berkas di tong sampah, baris diubah, dicabut, daftar putih, kebocoran data), unggah (validasi ukuran, jenis, kepemilikan, isi bukan PDF), dan daftar pilihan. Catatan: `ujiFiturBaru` memeriksa 18 kategori dan penulisan "Mou", yang sudah usang terhadap konfigurasi yang berlaku (22 kategori, "MoU"); kasus ujinya diperbarui saat dipindah.

### 10.6 Di luar cakupan migrasi (backlog)

- Penyematan di Google Sites (Tahap 8 lama): digantikan portal Tahap 11.
- Prototipe tanda tangan digital internal (opsi P2) yang belum diintegrasikan ke produksi.
- Sistem ini bukan tanda tangan elektronik tersertifikasi (PSrE) dan tidak boleh diklaim demikian.

---

## 11. Rencana migrasi bertahap

| Fase | Tahap proyek | Keluaran | Kriteria selesai | Perubahan pada sistem lama |
|---|---|---|---|---|
| M0 | 1. Fondasi GitHub dan Cloudflare | Struktur repo, salinan `legacy/apps-script/`, `wrangler`, D1 dan R2 dibuat, Access (One-time PIN), keputusan domain | Worker contoh berjalan; `/admin` dilindungi Access | Tidak ada |
| M1 | 2. Audit (dokumen ini) | Laporan dan rencana | Disetujui pemilik | Tidak ada |
| M2 | 3. Struktur aplikasi | Struktur folder, modul, kontrak API | Ditinjau | Tidak ada |
| M3 | 4. Backend Workers | Logika murni disalin, rute admin dan publik (tanpa data nyata) | Uji unit lulus | Tidak ada |
| M4 | 5. D1 dan R2 | Skema, migrasi SQL, tata letak R2, skrip impor (belum dijalankan di produksi) | Impor ke D1 uji lulus | Tidak ada |
| M5 | 6. Login dan keamanan | Validasi JWT, allowlist, peran, CSP, pembatas laju | 10 skenario akses lulus | Tidak ada |
| M6 | 7. Migrasi TTE QR Code | Ekspor baca-saja, impor, uji paritas (9.5) | Paritas 100% | Ekspor baca-saja (D-08) |
| M7 | 8. PDF dan QR | Klien dipindah, unggah ke R2 | PDF final uji lolos pindai | Tidak ada |
| M8 | 9. Verifikasi publik | Halaman dan API publik | Semua status teruji | Tidak ada |
| M9 | 10. Pengujian dan deployment | Uji penerimaan dan cutover | Daftar periksa cutover lulus | Deployment Publik (opsi B atau C, perlu persetujuan) |
| M10 | 11 dan 12 | Portal dan modul lain | Sesuai tahap | Tidak ada |

**Langkah cutover (M9):**

1. Jadwalkan pembekuan penerbitan di sistem lama.
2. Ekspor delta terakhir (baca-saja).
3. Impor delta ke D1 dan R2.
4. Jalankan seluruh uji paritas (9.5).
5. Aktifkan sistem baru untuk penerbitan.
6. Terapkan opsi B atau C pada deployment Publik lama (versi baru, alamat tetap).
7. Pindai uji QR lama dan QR baru.
8. Pantau minimal dua minggu.
9. Deployment lama tidak dihapus.

---

## 12. Pertanyaan dan keputusan terbuka

**Informasi yang masih dibutuhkan**

| ID | Informasi |
|---|---|
| Q1 | Link verifikasi: **terjawab** (9.7). |
| Q2 | Pengaturan deployment: **terjawab** (Publik: sebagai pemilik, akses siapa saja; Admin: sebagai pengguna yang mengakses, akun Google). |
| Q3 | Jumlah surat sungguhan: **terjawab, 14**. Belum diketahui: berapa yang tercetak atau terkirim dan status tiap surat. |
| Q4 | `LOGO_FILE_ID`: **terjawab**. |
| Q5 | Isi Konfigurasi: **terjawab** (lihat Q7). |
| Q6 | Tidak ada file lain di proyek: **terjawab**, inventaris 22 file lengkap. |
| Q7 | **Terjawab (revisi 3 dan 4).** (a) Kunci yang benar pada baris data pertama adalah `NAMA_SISTEM`; saat tangkapan layar diambil, sel itu berisi ID logo (R-21). (b) Kategori berjumlah 22 dan "MoU" yang benar (R-13). |
| Q8 | **Opsional.** Hasil `auditProyekTahap7` dan `diagnosisBerkasTahap7` (fungsi lama yang hanya membaca) agar status tiap dari 14 surat dan keadaan berkasnya diketahui. |

**Keputusan**

| ID | Keputusan | Rekomendasi |
|---|---|---|
| D-01 | Opsi untuk QR lama (A, B, atau C) | **B** (sudah ada 14 QR sungguhan) |
| D-02 | Persetujuan mengubah satu fungsi lama saat cutover (hanya fase M9) | Setuju hanya pada M9 |
| D-03 | Domain permanen: `workers.dev` (gratis) atau domain sendiri (berbayar) | Putuskan sebelum QR baru pertama; tanya biaya dulu |
| D-04 | Tanda tangan baris: pindahkan rahasia lama atau tanda tangani ulang setelah verifikasi | Verifikasi di sumber lalu putuskan |
| D-05 | Cakupan impor audit log: semua, atau sejak tanggal tertentu | Semua, sebagai arsip riwayat |
| D-06 | Kebijakan revisi berantai dengan nomor yang sama (R-12) | Izinkan, aturan dikecualikan untuk rantai revisi |
| D-07 | PDF final publik bagi pemegang tautan (seperti sekarang) atau hanya metadata publik | Tetap seperti sekarang kecuali madrasah memutuskan lain |
| D-08 | Ekspor data lama: tambah satu fungsi ekspor baca-saja di proyek lama, atau ekspor manual (CSV dan unduh Drive) | **Ekspor manual** (cukup untuk 14 surat; tidak perlu menambah fungsi di proyek lama) |
| D-09 | Pengelolaan daftar pilihan di sistem baru: halaman admin atau lewat konsol D1 | Halaman admin sederhana (ADMIN saja) |

---

## 13. Persetujuan

- [ ] Saya telah membaca dokumen ini.
- [ ] Q1 sampai Q7 sudah dijawab (Q8 opsional).
- [ ] Keputusan D-01 sampai D-09 sudah saya putuskan atau saya serahkan pada rekomendasi.
- [ ] Saya menyetujui kelanjutan ke Tahap 1 (Fondasi GitHub dan Cloudflare).

Tanggal persetujuan: ____________________
