# Arsitektur

## Gambaran

Satu Worker Cloudflare menyajikan berkas statis dari `public/` dan menjalankan API di `/api/*`. Metadata disimpan di D1 (binding `DB`), PDF di R2 (binding `DOKUMEN`). Halaman petugas dilindungi Cloudflare Access (Tahap 6). Halaman verifikasi publik tidak memerlukan login.

## Alur permintaan

1. Permintaan berkas statis (`/`, `/login`, `/dashboard`, `/verification`, `/assets/...`) dilayani dari `public/`. Alamat tanpa `.html` melayani berkas `.html` yang bersangkutan (perilaku bawaan Workers Static Assets).
2. Permintaan `/api/*` selalu dijalankan oleh `src/index.js` (diatur `run_worker_first` di `wrangler.jsonc`).
3. `src/index.js` hanya melakukan routing: rute inti, lalu rute modul dari `modules/index.js`, lalu 404.

## Peta berkas

| Berkas | Fungsi | Diisi pada |
|---|---|---|
| `src/index.js` | Routing, penangan galat | Tahap 3 (selesai) |
| `src/utils.js` | Respons JSON, kode rujukan, waktu `+07:00` | Tahap 3 (selesai) |
| `src/auth.js` | Validasi token Access, daftar akun, peran | Tahap 6 |
| `src/documents.js` | API admin surat dan dokumen | Tahap 4 |
| `src/verification.js` | Verifikasi publik | Tahap 9 |
| `modules/index.js` | Daftar modul | Tahap 3 (selesai) |
| `modules/<nama>/` | Modul tambahan (tte, administrasi, sdm, akademik) | Tahap 7 dan 12 |
| `migrations/` | Skema D1 | Tahap 5 |
| `scripts/` | Alat bantu pengembangan | Sesuai kebutuhan |

## Kontrak API

Bentuk ini sengaja sama dengan sistem Apps Script lama agar kode klien lama mudah dipindah.

- `GET /api/health`: `{ "ok": true, "data": { "status": "ok", "waktuServer": "...", "binding": { "db": true, "dokumen": true, "aset": true } } }`
- `GET /api/public/verify?id=YTB-XXXX-XXXX-XXXX`: status `VALID`, `DICABUT`, `TIDAK_DITEMUKAN`, `TIDAK_DAPAT_DIVERIFIKASI`, atau `INTEGRITAS_TIDAK_SESUAI`. Selama Tahap 9 belum dikerjakan, jawabannya selalu `TIDAK_DAPAT_DIVERIFIKASI` (HTTP 501).
- `POST /api/admin` dengan badan `{ "action": "...", "payload": { } }`. Sukses: `{ "ok": true, "data": ... }`. Gagal: `{ "ok": false, "kode": "...", "pesan": "...", "ref": "XXXXXXXX" }`. Selama Tahap 6 dan 4 belum dikerjakan, jawabannya selalu 501.

## Menambah modul tanpa mengubah fondasi

1. Buat `modules/<nama>/index.js` yang mengekspor objek modul:

```js
import { sukses } from '../../src/utils.js';

export default {
  nama: 'tte',
  rute: [
    { metode: 'GET', pola: '/api/tte/ping', tangani: async (request, env, ctx, ref) => sukses({ pesan: 'pong' }) }
  ]
};
```

2. Daftarkan di `modules/index.js`:

```js
import tte from './tte/index.js';
export const daftarModul = [tte];
```

3. Semua rute wajib diawali `/api/<nama>/`. Worker gagal dimuat jika aturan ini dilanggar.
4. Rute admin wajib memanggil `wajibLogin` dari `src/auth.js` di awal.
5. Skema database ditambahkan sebagai migrasi pada rentang nomor modul (lihat `migrations/README.md`).
6. Halaman antarmuka modul, bila ada, ditaruh di `public/<nama>/`.

## Aturan keamanan

- Tidak ada rahasia, token, atau kata sandi di repo. Rahasia diatur lewat dashboard Cloudflare atau `.dev.vars` lokal.
- Setiap rute admin memerlukan autentikasi dan otorisasi. Sampai Tahap 6 selesai, `wajibLogin` menolak semuanya.
- Bucket R2 tidak dibuka publik. PDF hanya dilayani lewat Worker.
- Verifikasi publik gagal tertutup: tidak pernah menjawab `VALID` kecuali semua pemeriksaan lolos.
- Setiap perubahan data penting dicatat di audit log (Tahap 4 dan 5).
- Sistem ini bukan tanda tangan elektronik tersertifikasi (PSrE).

## Keputusan terbuka yang memengaruhi struktur

- Alamat publik sudah ditetapkan: `https://digital.mtsyatabu.workers.dev` (Worker `digital`, subdomain akun `mtsyatabu`). Alamat ini tidak boleh berubah setelah QR baru dicetak. Cloudflare menyarankan domain sendiri untuk produksi jangka panjang. Itu keputusan terpisah di kemudian hari.
- Jalur `/verification?id=...` akan tercetak di QR baru, jadi jalur ini tidak boleh berubah setelah itu.
- Kebijakan penyematan (frame) halaman verifikasi dan CSP belum ditetapkan. `public/_headers` baru memuat header dasar. Penambahannya masuk Tahap 6.
