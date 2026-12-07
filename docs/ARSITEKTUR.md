# Arsitektur

## Gambaran

Satu Worker Cloudflare menyajikan berkas statis dari `public/` dan menjalankan API di `/api/*`. Metadata disimpan di D1 (binding `DB`), PDF di R2 (binding `BUCKET`). Halaman petugas dilindungi Cloudflare Access dan setiap rute admin memeriksa token Access di backend (Tahap 6, lihat `AUTENTIKASI.md`). Halaman verifikasi publik tidak memerlukan login.

## Alur permintaan

1. Berkas statis (`/`, `/login`, `/dashboard`, `/verification`, `/assets/...`) dilayani langsung dari `public/` dengan header dari `public/_headers`. Alamat tanpa `.html` melayani berkas `.html` yang bersangkutan (perilaku bawaan Workers Static Assets).
2. Permintaan `/api/*` selalu dijalankan oleh `src/index.js` (diatur `run_worker_first` di `wrangler.jsonc`). Urutannya:
   1. Preflight CORS (`src/cors.js`).
   2. Router (`src/router.js`, rute didaftarkan di `src/routes.js`).
   3. Penanganan galat terpusat (`src/errors.js`). Galat yang bukan galat aplikasi tidak pernah dibocorkan: pengguna hanya menerima kode rujukan.
   4. Header keamanan dan header CORS ditambahkan ke semua respons API.

## Peta berkas

| Berkas | Fungsi | Diisi pada |
|---|---|---|
| `src/index.js` | Titik masuk: urutan middleware | Tahap 3 (selesai) |
| `src/routes.js` | Pendaftaran semua rute (inti dan modul) | Tahap 3 (selesai) |
| `src/router.js` | Router: parameter, wildcard, 404, 405, deteksi tabrakan | Tahap 3 (selesai) |
| `src/errors.js` | `GalatAplikasi` dan penangan galat | Tahap 3 (selesai) |
| `src/validation.js` | Baca JSON aman, validasi skema, sanitasi teks | Tahap 3 (selesai) |
| `src/cors.js` | CORS aman | Tahap 3 (selesai) |
| `src/health.js` | `GET /api/health` | Tahap 3 (selesai) |
| `src/utils.js` | Respons JSON standar, kode rujukan, waktu `+07:00` | Tahap 3 (selesai) |
| `src/auth.js` | `wajibLogin` (token Access, akun terdaftar, asal permintaan, laju) dan `wajibIzin` | Tahap 6 |
| `src/akses.js` | Verifikasi JWT Cloudflare Access (RS256, issuer, audience, masa berlaku) dan penyimpanan kunci publik | Tahap 6 |
| `src/peran.js` | Empat peran dan tabel izin. Satu-satunya tempat aturan hak akses | Tahap 6 |
| `src/pembatas.js` | Pembatas laju di memori (lapisan tambahan, bukan batas global) | Tahap 6 |
| `src/admin.js` | API admin: daftar aksi, izin tiap aksi, dan penjalan aksi | Tahap 6 |
| `src/documents.js` | Hanya meneruskan ke `src/admin.js` (dipertahankan agar impor lama tetap berfungsi) | Tahap 6 |
| `src/verification.js` | Verifikasi publik | Tahap 9 |
| `modules/index.js` | Daftar modul | Tahap 3 (selesai) |
| `modules/<nama>/` | Modul tambahan (tte, administrasi, sdm, akademik) | Tahap 7 dan 12 |
| `src/storage.js` | Layanan R2: validasi PDF, kunci objek acak, simpan, ambil, periksa | Tahap 5 (selesai) |
| `src/data/` | Lapisan data D1: `db`, `ids`, `audit`, `users`, `settings`, `documents`, `berkas` | Tahap 5 (selesai) |
| `migrations/` | Skema D1 (5 berkas SQL) | Tahap 5 (selesai) |
| `tests/` | Uji backend (`npm test`) | Tahap 3 dan seterusnya |
| `scripts/` | Alat bantu pengembangan | Sesuai kebutuhan |

## Binding

| Binding | Layanan | Nama di Cloudflare |
|---|---|---|
| `DB` | D1 | `yatabu-db` |
| `BUCKET` | R2 | `yatabu-dokumen` |
| `ASSETS` | Berkas statis | `public/` |

Kode tidak pernah menganggap binding tersedia. `/api/health` melaporkan tiap binding sebagai `belum_dikonfigurasi` (tidak ada di konfigurasi), `terhubung` (lolos pemeriksaan ringan), atau `galat` (gagal atau tidak merespons dalam 3 detik). Hasilnya disimpan 30 detik agar endpoint publik ini tidak membebani D1 dan R2.

## Kontrak API

Bentuk ini sengaja sama dengan sistem Apps Script lama agar kode klien lama mudah dipindah.

- Sukses: `{ "ok": true, "data": ... }`
- Gagal: `{ "ok": false, "kode": "...", "pesan": "...", "ref": "XXXXXXXX", "rincian": [{ "field": "...", "pesan": "..." }] }` (`rincian` hanya ada pada galat validasi)

| Endpoint | Fungsi | Status saat ini |
|---|---|---|
| `GET /api/health` | Status Worker dan binding. 200 bila semua binding yang dikonfigurasi sehat, 503 bila ada yang `galat` | Selesai |
| `GET /api/public/verify?id=...` | Verifikasi publik. Status: `VALID`, `DICABUT`, `TIDAK_DITEMUKAN`, `TIDAK_DAPAT_DIVERIFIKASI`, `INTEGRITAS_TIDAK_SESUAI` | Selalu `TIDAK_DAPAT_DIVERIFIKASI` (501) sampai Tahap 9 |
| `POST /api/admin` | Badan `{ "action": "...", "payload": { } }`. Wajib token Access sah dan akun aktif. Daftar aksi dan izinnya ada di `AUTENTIKASI.md` | 401 tanpa login, 403 bila peran tidak berhak. Unggah PDF dan stempel QR belum ada (tahap berikutnya) |

Kode galat:

| Kode | HTTP | Arti |
|---|---|---|
| `RUTE_TIDAK_DITEMUKAN` | 404 | Alamat API tidak ada |
| `METODE_TIDAK_DIIZINKAN` | 405 | Metode salah. Header `Allow` berisi metode yang benar |
| `URL_TIDAK_VALID` | 400 | Alamat mengandung karakter rusak |
| `JSON_TIDAK_VALID` | 400 | Badan bukan JSON atau bukan objek |
| `JENIS_MEDIA_TIDAK_DIDUKUNG` | 415 | Content-Type bukan `application/json` |
| `PERMINTAAN_TERLALU_BESAR` | 413 | Badan melebihi 20.000 byte |
| `INPUT_TIDAK_VALID` | 422 | Validasi gagal, rincian per field |
| `ORIGIN_DITOLAK` | 403 | Preflight dari origin yang tidak terdaftar |
| `AUTENTIKASI_DIPERLUKAN`, `TOKEN_TIDAK_VALID` | 401 | Tidak ada token Access, atau token tidak sah (alasan rinci hanya di log Worker) |
| `AKUN_TIDAK_TERDAFTAR`, `AKSES_DITOLAK`, `ORIGIN_DITOLAK` | 403 | Email tidak terdaftar atau nonaktif, peran tidak berhak, atau asal permintaan tidak diizinkan |
| `TERLALU_BANYAK_PERMINTAAN` | 429 | Batas laju terlampaui (header `Retry-After`) |
| `AKSES_BELUM_DIKONFIGURASI`, `AKSES_TIDAK_DAPAT_DIVERIFIKASI` | 503 | `TEAM_DOMAIN` atau `POLICY_AUD` belum benar, atau kunci publik Access tidak dapat diambil (gagal tertutup) |
| `BELUM_DIIMPLEMENTASIKAN` | 501 | Fitur dikerjakan di tahap berikutnya |
| `BINDING_GALAT` | 503 | D1 atau R2 tidak merespons |
| `GALAT_INTERNAL` | 500 | Kesalahan tak terduga. Hanya kode rujukan yang diberikan |

Kode galat data dan penyimpanan (Tahap 5):

| Kode | HTTP | Arti |
|---|---|---|
| `DB_BELUM_DIKONFIGURASI`, `BUCKET_BELUM_DIKONFIGURASI` | 503 | Binding D1 atau R2 belum dikonfigurasi |
| `DOKUMEN_TIDAK_DITEMUKAN`, `VERSI_TIDAK_DITEMUKAN`, `PENGGUNA_TIDAK_DITEMUKAN`, `SETELAN_TIDAK_DITEMUKAN`, `BERKAS_TIDAK_DITEMUKAN` | 404 | Data atau berkas tidak ada |
| `NOMOR_SURAT_SUDAH_ADA`, `EMAIL_SUDAH_ADA`, `REVISI_SEDANG_BERJALAN`, `STATUS_TIDAK_SESUAI`, `TIDAK_ADA_DRAF`, `BERKAS_BELUM_LENGKAP`, `SUPER_ADMIN_TERAKHIR`, `UBAH_DIRI_SENDIRI`, `DRAF_BERUBAH` | 409 | Konflik dengan keadaan data saat ini |
| `ATURAN_DILANGGAR` | 409 | Aturan database menolak perubahan (pesan aman dari trigger) |
| `DATA_TIDAK_VALID`, `DATA_TIDAK_LENGKAP` | 422 | Data melanggar aturan database |
| `JENIS_BERKAS_TIDAK_DIDUKUNG` | 415 | Tipe konten bukan PDF |
| `BERKAS_TERLALU_BESAR` | 413 | Melebihi batas ukuran |
| `BERKAS_KOSONG`, `BUKAN_PDF`, `HASH_TIDAK_VALID`, `HASH_BERKAS_TIDAK_COCOK` | 422 | Berkas atau hash tidak sah |

## CORS

Bawaan hanya same-origin: tidak ada header CORS. Origin lain didaftarkan di variabel `CORS_ORIGINS` pada `wrangler.jsonc`, dipisah koma (contoh `https://contoh.id`). Aturannya:

- Origin dipantulkan persis, tidak pernah `*`. Entri `*` atau yang bukan origin sah diabaikan.
- Hanya `https`, atau `http` untuk `localhost`.
- Metode: `GET, POST, OPTIONS`. Header: `Content-Type`. Tanpa kredensial lintas origin.
- Preflight dari origin yang tidak terdaftar dijawab 403.
- Perlindungan CSRF rute admin: metode yang mengubah data hanya diterima dari origin yang sama (atau yang terdaftar di `CORS_ORIGINS`), ditambah badan wajib `application/json` dan CORS tanpa kredensial.

## Validasi request

- `bacaJson(request)` menolak jenis media yang salah, badan melebihi batas (dibaca sambil diukur, tidak mengandalkan `Content-Length`), JSON rusak, dan JSON yang bukan objek.
- `validasi(skema, data)` memeriksa tipe, wajib, panjang, pola, enum, dan menolak field yang tidak ada di skema. Hasilnya hanya berisi field di skema.
- `bacaQuery(url, skema)` memvalidasi query string dengan konversi angka dan boolean.

Contoh skema:

```js
const SKEMA = {
  nomor: { tipe: 'string', wajib: true, min: 3, maks: 100, label: 'Nomor surat' },
  versi: { tipe: 'integer', min: 1, bawaan: 1 }
};
```

## Menambah modul tanpa mengubah fondasi

1. Buat `modules/<nama>/index.js` yang mengekspor objek modul:

```js
import { sukses } from '../../src/utils.js';
import { wajibLogin } from '../../src/auth.js';

export default {
  nama: 'tte',
  rute: [
    {
      metode: 'GET',
      pola: '/api/tte/surat/:id',
      tangani: async (konteks) => {
        await wajibLogin(konteks);
        return sukses({ id: konteks.param.id });
      }
    }
  ]
};
```

2. Daftarkan di `modules/index.js`:

```js
import tte from './tte/index.js';
export const daftarModul = [tte];
```

3. `konteks` berisi `{ request, env, ctx, ref, url, param }`.
4. Semua rute wajib diawali `/api/<nama>/`. Rute yang bertabrakan dengan rute lain membuat Worker gagal dimuat, jadi kesalahan terlihat saat pengembangan.
5. Bila beberapa rute cocok, yang paling spesifik menang: segmen tetap, lalu parameter, lalu wildcard.
6. Rute admin wajib memanggil `wajibLogin` di awal.
7. Skema database ditambahkan sebagai migrasi pada rentang nomor modul (lihat `migrations/README.md`).
8. Halaman antarmuka modul, bila ada, ditaruh di `public/<nama>/`.

## Frontend

- Halaman: `index.html`, `login.html`, `dashboard.html`, `verification.html`. Gaya di `assets/styles.css`, tanpa font atau pustaka eksternal.
- Skrip: `common.js` (menu seluler dan status layanan), `dashboard.js`, `verification.js`. Semua skrip berasal dari domain sendiri.
- Aturan CSP (`public/_headers`): tidak ada skrip, gaya, atau atribut event inline. Data dari server selalu dimasukkan sebagai teks (tanpa `innerHTML`). `npm run periksa` memeriksa aturan ini.
- Halaman verifikasi gagal tertutup di sisi klien: `VALID` hanya ditampilkan bila pemeriksaan integritas dilakukan, cocok, dan dokumen sesuai ID. Tautan PDF hanya ditampilkan bila berasal dari `/api/public/`.
- Warna: hijau tua, putih, dan aksen emas. Responsif untuk desktop dan ponsel.

## Aturan keamanan

- Tidak ada rahasia, token, atau kata sandi di repo. Rahasia diatur lewat dashboard Cloudflare atau `.dev.vars` lokal.
- Setiap rute admin wajib memanggil `wajibLogin` dan memeriksa izin lewat `wajibIzin` (di `src/admin.js`, izin tiap aksi tercantum di daftar `AKSI`). `npm run periksa` menandai modul yang mendaftarkan rute tanpa `wajibLogin`, kecuali diberi komentar `RUTE-PUBLIK`.
- Bucket R2 tidak dibuka publik. PDF hanya dilayani lewat Worker.
- Verifikasi publik gagal tertutup: tidak pernah menjawab `VALID` kecuali semua pemeriksaan lolos.
- Setiap perubahan data penting dicatat di audit log (Tahap 4 dan 5).
- Sistem ini bukan tanda tangan elektronik tersertifikasi (PSrE).

## Keputusan terbuka yang memengaruhi struktur

- Alamat publik sudah ditetapkan: `https://digital.mtsyatabu.workers.dev` (Worker `digital`, subdomain akun `mtsyatabu`). Alamat ini tidak boleh berubah setelah QR baru dicetak. Cloudflare menyarankan domain sendiri untuk produksi jangka panjang. Itu keputusan terpisah di kemudian hari.
- Jalur `/verification?id=...` akan tercetak di QR baru, jadi jalur ini tidak boleh berubah setelah itu.
- Kebijakan penyematan (frame) halaman verifikasi belum ditetapkan. Saat ini semua halaman melarang disematkan (`frame-ancestors 'none'`). Jika halaman verifikasi perlu disematkan di situs lain, itu keputusan tersendiri di Tahap 6.
