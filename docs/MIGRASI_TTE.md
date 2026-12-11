# Migrasi TTE QR Code: Tahap 7 (bagian penerbitan dokumen baru)

Dokumen ini mencatat apa yang sudah dikerjakan, cara memasangnya, apa yang sudah dan belum diuji, dan apa yang belum dikerjakan.
Sistem ini adalah mekanisme verifikasi dokumen (QR Code dan SHA-256), bukan tanda tangan elektronik tersertifikasi.

## 1. Status

| Bagian | Status |
|---|---|
| Penerbitan dokumen baru (form, upload PDF, QR, PDF final, SHA-256, R2, D1, aktivasi) | Kode selesai, uji sebagian (lihat bagian 6) |
| Verifikasi publik (`/api/public/verify`, `/api/public/pdf`) | Kode selesai, uji sebagian |
| Daftar dokumen, detail, riwayat versi, terbitkan/batalkan draf, revisi, cabut | Kode selesai, uji sebagian |
| Impor dokumen lama (Apps Script, Sheets, Drive) ke D1 dan R2 | BELUM dikerjakan |
| Pengalihan atau penerusan QR lama (alamat Apps Script) ke sistem baru | BELUM dikerjakan |
| Penonaktifan Apps Script lama | JANGAN dilakukan; menunggu sistem baru teruji dan impor selesai |

## 2. Keputusan desain

**PDF final dibuat di browser, bukan di Worker.** Paket Free Workers hanya memberi jatah CPU sekitar 10 ms per permintaan; menyisipkan QR ke PDF dan menghitung SHA-256 berkas besar di Worker berisiko melampauinya. Di browser:
pdf-lib menempel QR vektor ke PDF, SHA-256 dihitung dengan `crypto.subtle` dari byte PDF final, lalu berkas dan hash dikirim ke Worker. Worker tidak mempercayai hash itu begitu saja: R2 menolak berkas yang SHA-256-nya berbeda, dan sebelum diaktifkan Worker memeriksa ulang checksum yang tersimpan di R2 terhadap hash di D1.

**Hash dihitung SESUDAH QR ditempel.** Pada `public/assets/penerbitan.js` urutannya tetap: draf dibuat (mengeluarkan ID verifikasi) -> QR dibuat dan ditempel -> QR pada PDF final diuji baca -> SHA-256 PDF asli dan PDF final dihitung -> unggah asli -> unggah final -> terbitkan.

**Verifikasi publik gagal tertutup.** Aturannya ada di `src/data/status-publik.js`. VALID hanya bila versi AKTIF, berkas final ada di R2, checksum SHA-256 tersimpan, dan hash serta ukuran sama dengan catatan D1. Draf tidak pernah tampak publik. Versi yang digantikan tampil DICABUT dengan pesan "digantikan versi baru". Isi berkas tidak dibaca ulang pada setiap permintaan; yang dibandingkan adalah checksum yang disimpan R2 (R2 memverifikasinya saat berkas ditulis). Pemeriksaan ulang isi berkas secara berkala (tugas terjadwal) belum dibuat.

**Alamat QR.** QR memuat `<PUBLIC_BASE_URL>/verification?id=<ID verifikasi>`. Alamat ini tercetak permanen pada surat, jadi tetapkan alamat produksi yang tidak akan berubah sebelum menerbitkan dokumen resmi.

## 3. Berkas

Baru:
- `src/penerbitan.js`: unggah dan unduh PDF biner, konfigurasi formulir, penerbitan dengan pemeriksaan R2
- `src/data/status-publik.js`: keputusan status publik (fungsi murni)
- `src/data/integritas.js`: pembaca metadata objek R2
- `src/data/konsistensi.js`: pemeriksaan konsistensi dokumen (fungsi murni)
- `public/assets/qr-pdf.js`: QR, penyisipan ke PDF, uji baca, SHA-256
- `public/assets/penerbitan.js`, `public/dashboard/dokumen-baru.html`: formulir penerbitan dan revisi
- `public/assets/dokumen.js`, `public/dashboard/dokumen.html`: daftar, detail, status
- `public/assets/dokumen.css`
- `scripts/salin-vendor.mjs`
- `tests/status-publik.test.js`, `tests/konsistensi.test.js`
- `docs/PDF_QR.md`: metode A dan B, pemeriksaan, audit, dan petunjuk pengujian

Diganti seluruhnya: `src/verification.js`, `src/routes.js`.

## 4. Pemasangan

1. Salin berkas di atas ke repo (lewat GitHub browser atau lokal).
2. Edit `src/admin.js` (dua perubahan kecil):
   - Pada impor dari `./penerbitan.js` pastikan memuat tiga nama:
     `import { konfigurasiPenerbitan, terbitkanDokumen, periksaDokumen } from './penerbitan.js';`
   - Tambahkan entri ini tepat setelah entri `'dokumen.detail'`:
     ```js
     'dokumen.konfigurasi': { izin: 'dokumen.lihat', jalankan: ({ env }) => konfigurasiPenerbitan(env) },
     'dokumen.periksa': { izin: 'dokumen.lihat', jalankan: ({ env, payload, pelaku, ref }) => periksaDokumen(env, validasi(SKEMA_ID_DOKUMEN, payload).documentId, pelaku, ref) },
     ```
   - Ganti isi `jalankan` pada entri `'dokumen.terbitkan'` menjadi:
     ```js
     jalankan: ({ env, payload, pelaku, ref }) => terbitkanDokumen(env, validasi(SKEMA_ID_DOKUMEN, payload).documentId, pelaku, ref)
     ```
3. Edit `public/dashboard.html`: ganti baris menu
   `<li><span class="nonaktif">Dokumen dan TTE <span class="badge">Segera</span></span></li>`
   dengan `<li><a href="/dashboard/dokumen">Dokumen dan TTE</a></li>`.
4. Edit `wrangler.jsonc`: pada blok `vars`, tambahkan `"PUBLIC_BASE_URL": "https://digital.mtsyatabu.workers.dev"` (tanpa garis miring di akhir, tanpa path).
5. Pasang pustaka dan salin ke `public/assets/vendor/` (versi dikunci):
   ```
   npm install --save-dev --save-exact pdf-lib@1.17.1 pdfjs-dist@3.11.174 qrcode-generator@1.4.4 jsqr@1.4.0
   ```
   Tambahkan pada `scripts` di `package.json`: `"vendor:salin": "node scripts/salin-vendor.mjs"`, lalu `npm run vendor:salin`. Jalur berkas di dalam paket saya tulis dari ingatan; bila ada yang berbeda, skrip berhenti dengan pesan yang jelas. Commit folder `public/assets/vendor/`.
6. Logo web dan logo QR: salin `public/assets/logo-yatabu.png`, `logo-qr.png`, `favicon.svg` (menggantikan yang lama), `favicon-32.png`, `favicon-64.png`, dan `apple-touch-icon.png`. Tempel isi `docs/styles-logo.css` di AKHIR `public/assets/styles.css` (huruf "Y" pada kepala situs dan halaman masuk berganti logo tanpa mengubah HTML halaman lain). Opsional: tambahkan dua baris ini di `<head>` halaman lain agar ikon tab dan layar utama ponsel ikut berganti: `<link rel="icon" href="/assets/favicon-32.png" type="image/png" sizes="32x32">` dan `<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">`.
7. `npm run periksa`, lalu `node --test tests/status-publik.test.js`, lalu deploy.
8. Buka DevTools (Console) pada halaman `/dashboard/dokumen-baru` dan `/dashboard/dokumen` dan pastikan tidak ada pelanggaran CSP (terutama pdf.js worker). Saya tidak dapat memeriksa `public/_headers` pada giliran ini.

## 5. API

Admin (semua di bawah `/api/admin`, dilindungi Cloudflare Access dan peran):
- `POST /api/admin` aksi `dokumen.konfigurasi` (izin dokumen.lihat), `dokumen.buat`, `dokumen.revisi`, `dokumen.terbitkan`, `dokumen.cabut`, `dokumen.batalkanDraf`, `dokumen.cari`, `dokumen.detail` (sudah ada sebelumnya)
- `POST /api/admin/dokumen/:documentId/berkas/:jenis` (jenis ASLI atau FINAL; izin dokumen.ubah). Badan: byte PDF. Header wajib: `content-type: application/pdf`, `x-sha256` (64 heksadesimal). Mengembalikan detail dokumen tanpa kunci objek R2.
- `GET /api/admin/dokumen/:documentId/berkas/:jenis?versi=N&unduh=true` (izin dokumen.lihat)

Publik (tanpa login):
- `GET /api/public/verify?id=YTB-XXXX-XXXX-XXXX` -> status VALID, DICABUT, TIDAK_DITEMUKAN, INTEGRITAS_TIDAK_SESUAI, atau TIDAK_DAPAT_DIVERIFIKASI (503 saat galat sistem). Dibatasi 120 permintaan per menit per alamat (per instans Worker).
- `GET /api/public/pdf?id=...&unduh=true` hanya bila statusnya VALID. Siapa pun yang memegang tautan verifikasi dapat membuka PDF final (sama seperti sistem lama); form penerbitan meminta persetujuan eksplisit untuk ini.

## 6. Yang sudah dan belum diuji

Sudah dijalankan (di lingkungan pengembangan saya, bukan di Cloudflare):
- `tests/status-publik.test.js`, `tests/konsistensi.test.js`
- `docs/PDF_QR.md`: metode A dan B, pemeriksaan, audit, dan petunjuk pengujian: 7 uji lulus.
- Handler `src/verification.js` dengan modul pengganti untuk D1, R2, dan utilitas: semua cabang status dan penyaringan field lulus.
- `qr-pdf.js` dengan pdf-lib 1.17.1 asli: 35 PDF (halaman 0, 90, 180, 270 derajat, CropBox, preset posisi, posisi manual, halaman tambahan) dirender dengan pdfium dan QR-nya dibaca dengan OpenCV. Posisi, orientasi, dan keterbacaan cocok pada semuanya; teks asli PDF tetap utuh; hash sama dengan byte PDF final.
- Alur penuh di Chromium (form, pratinjau, seret kotak lewat papan ketik, unggah, terbitkan, kegagalan unggah memicu pembatalan draf, putus jaringan saat terbitkan tidak membatalkan, metode terpisah dan tambahan, daftar, detail, cabut) memakai server tiruan. QR pada PDF final yang diunggah terbaca dengan OpenCV, dan hash yang dikirim sama dengan byte yang diunggah.

BELUM diuji:
- Pustaka asli `qrcode-generator`, `jsQR`, dan `pdf.js` 3.11.174 (di pengujian di atas diganti penggantinya, sehingga uji baca QR di browser belum terbukti dengan jsQR asli).
- Handler Worker terhadap D1 dan R2 sungguhan, Cloudflare Access, `public/_headers` (CSP), deploy, peramban ponsel, PDF besar (memori), dan PDF yang aneh (hasil pindai berukuran besar, PDF/A).
- `npm run periksa` terhadap berkas baru.

## 7. Uji manual setelah deploy (urut)

1. Buka `/dashboard/dokumen-baru`, isi data, pilih PDF contoh kecil, metode "Di dalam halaman PDF", terbitkan. Semua langkah progres harus bercentang.
2. Buka alamat verifikasi yang ditampilkan: harus VALID, dan tautan PDF final harus terbuka.
3. Unduh PDF final dan pindai QR-nya dengan ponsel: harus membuka halaman verifikasi yang sama.
4. Unduh PDF final, hitung SHA-256 (`sha256sum`), bandingkan dengan hash di halaman hasil dan di detail dokumen: harus sama.
5. Ulangi dengan metode "Halaman verifikasi tambahan" dan "QR terpisah".
6. Buat revisi: versi lama harus tampil DICABUT ("digantikan") di halaman verifikasi, versi baru VALID.
7. Cabut dokumen: halaman verifikasi harus menampilkan DICABUT.
8. Uji kegagalan: gunakan PDF berkata sandi (harus ditolak dengan pesan jelas) dan berkas bukan PDF.

## 8. Belum dikerjakan

- Impor data lama. Format ID lama (`YTB-XXXX-XXXX-XXXX`) sama dengan format kode verifikasi baru, sehingga ID lama dapat dipertahankan sebagai kode verifikasi versi 1. Pekerjaannya membutuhkan ekspor sheet Surat (CSV) dan seluruh PDF dari Drive, serta pembacaan migrasi D1 agar tidak melanggar pemicu basis data. Tanpa data itu, skrip impor tidak dapat diuji.
- QR lama menunjuk ke alamat Apps Script. Agar dokumen lama tetap dapat diverifikasi, Apps Script lama harus tetap aktif sampai ada pengalihan ke sistem baru. Pilihan teknisnya ada di `docs/MIGRATION_PLAN.md` dan memerlukan keputusan Anda.
- Logo di tengah QR (pengaturan `qr.logo_percent` belum dipakai), pemeriksaan integritas berkala, dan pembatasan laju global di dashboard Cloudflare.
- Keputusan terbuka D-01, D-04, D-05, D-08 pada `docs/MIGRATION_PLAN.md` belum saya terapkan.
