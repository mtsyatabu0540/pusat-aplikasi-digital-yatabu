# Instalasi lokal (opsional)

Pengembangan lokal tidak wajib. Produksi dapat dikelola dari GitHub lewat browser dan dashboard Cloudflare (lihat `DEPLOYMENT.md`). Panduan ini untuk menjalankan proyek di komputer sendiri.

## Prasyarat

- Git
- Node.js 20 atau lebih baru (versi LTS)
- Akun Cloudflare. Perintah `wrangler login` hanya diperlukan untuk perintah yang terhubung ke Cloudflare, bukan untuk mode lokal.

## Langkah

1. Ambil kode. Repo bersifat Private, jadi login GitHub atau gunakan token pribadi Anda dan jangan membagikannya.

   ```
   git clone https://github.com/mtsyatabu0540/pusat-aplikasi-digital-yatabu.git
   cd pusat-aplikasi-digital-yatabu
   ```

2. Pasang dependensi:

   ```
   npm install
   ```

3. Periksa proyek (berkas wajib, sintaks, `wrangler.jsonc`, pola rahasia):

   ```
   npm run periksa
   ```

   Peringatan tentang `database_id` yang masih teks pengganti wajar sebelum database D1 dibuat.

4. Jalankan lokal:

   ```
   npm run dev
   ```

5. Buka `http://localhost:8787/` di browser, lalu `http://localhost:8787/api/health`. Hasil yang diharapkan: JSON dengan `"ok": true` dan `"status": "ok"`.

## Rahasia lokal

Buat berkas `.dev.vars` di akar proyek, satu baris per variabel (`NAMA=nilai`). Berkas ini sudah masuk `.gitignore` dan tidak boleh di-commit atau dikirim ke siapa pun.

## Database D1 lokal

Setelah ada berkas migrasi (Tahap 5):

```
npm run d1:migrasi:lokal
```

Data lokal tersimpan di folder `.wrangler/` yang diabaikan Git.

## Masalah umum

| Gejala | Penyebab | Solusi |
|---|---|---|
| `npm install` gagal | Node.js terlalu lama | Periksa `node --version`, pasang versi 20 atau lebih baru |
| Port 8787 sudah dipakai | Program lain memakai port itu | `npx wrangler dev --port 8788` |
| `wrangler dev` menolak `database_id` | Teks pengganti tidak berbentuk ID | Di salinan lokal saja, isi ID sementara berbentuk UUID. Jangan di-commit |
| `/api/health` menampilkan `"db": false` | Binding D1 tidak terbaca | Periksa bagian `d1_databases` di `wrangler.jsonc` |
| `npm run periksa` melaporkan dugaan rahasia | Ada teks mirip token atau kata sandi | Hapus dari berkas tersebut, pindahkan ke `.dev.vars` atau dashboard |
