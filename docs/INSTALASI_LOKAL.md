# Instalasi lokal (opsional)

Pengembangan lokal tidak wajib. Produksi dapat dikelola dari GitHub lewat browser dan dashboard Cloudflare (lihat `DEPLOYMENT.md`). Panduan ini untuk menjalankan proyek di komputer sendiri.

## Prasyarat

- Git
- Node.js 20 atau lebih baru (versi LTS)
- Akun Cloudflare. Perintah `wrangler login` hanya diperlukan untuk perintah yang terhubung ke Cloudflare, bukan untuk mode lokal.

## Catatan tentang login

Login petugas memakai Cloudflare Access, yang hanya ada di alamat produksi. Di komputer sendiri (`npm run dev`), rute admin menjawab 401 atau 503 karena tidak ada token Access. Ini disengaja: tidak ada pintu pintas untuk melewati login. Logika login diuji otomatis lewat `npm test` memakai token uji.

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

4. Jalankan seluruh uji:

   ```
   npm test
   ```

   Uji yang memakai database membutuhkan Node.js 22.13 atau lebih baru (memakai `node:sqlite`). Pada Node yang lebih lama, uji itu dilewati dan ditandai. Untuk menjalankan skenario D1 dan R2 pada simulasi Wrangler (setelah `npm install`):

   ```
   npm run uji:lokal
   ```

5. Jalankan lokal:

   ```
   npm run dev
   ```

6. Buka `http://localhost:8787/` di browser, lalu `http://localhost:8787/api/health`. Hasil yang diharapkan: JSON dengan `"ok": true`. Di mode lokal, binding `DB` dan `BUCKET` dibuat oleh Wrangler dan seharusnya `terhubung`. Jika salah satu tertulis `belum_dikonfigurasi`, binding itu tidak ada di `wrangler.jsonc`.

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
| `/api/health` menampilkan `"DB": { "status": "belum_dikonfigurasi" }` | Binding D1 tidak terbaca | Periksa bagian `d1_databases` di `wrangler.jsonc` |
| `/api/health` menampilkan `"status": "galat"` dan HTTP 503 | D1 atau R2 tidak merespons | Lihat log `wrangler dev`, cari baris dengan kode rujukan yang sama |
| `npm test` gagal pada versi Node lama | Node di bawah 20 | Pasang Node.js 20 atau lebih baru |
| `npm run periksa` melaporkan dugaan rahasia | Ada teks mirip token atau kata sandi | Hapus dari berkas tersebut, pindahkan ke `.dev.vars` atau dashboard |
