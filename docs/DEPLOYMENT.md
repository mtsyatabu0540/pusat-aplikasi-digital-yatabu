# Deployment

Jalur utama: GitHub (diedit lewat browser) dan Workers Builds di dashboard Cloudflare. Nama menu di dashboard dapat berubah. Jika berbeda, cari fitur yang sama.

## Sebelum mulai

- Akun Cloudflare dengan R2 aktif.
- Repo `pusat-aplikasi-digital-yatabu` berisi seluruh isi proyek ini di branch `main`.
- Jangan mencetak QR baru sebelum alamat publik diputuskan (lihat `docs/ARSITEKTUR.md`, bagian keputusan terbuka). Nama Worker ikut membentuk alamat `workers.dev`.

## 1. Buat database D1

1. Dashboard Cloudflare, menu **Storage & databases**, lalu **D1 SQL Database**, lalu **Create database**.
2. Nama: `yatabu-db`.
3. Salin **Database ID** dari halaman database.

## 2. Buat bucket R2

1. Menu **R2 object storage**, lalu **Create bucket**.
2. Nama: `yatabu-dokumen`.
3. Jangan aktifkan akses publik (termasuk alamat `r2.dev`). PDF hanya dilayani lewat Worker.

## 3. Isi `database_id`

Di GitHub, buka `wrangler.jsonc`, klik ikon pensil, ganti `GANTI_DENGAN_ID_DATABASE_D1` dengan Database ID dari langkah 1, lalu **Commit changes**. ID ini bukan rahasia. Jika nama database atau bucket Anda berbeda, sesuaikan `database_name` dan `bucket_name` di berkas yang sama.

## 4. Hubungkan repo ke Cloudflare

1. Dashboard, **Workers & Pages**, lalu buat Worker baru dari repositori Git (**Import a repository**).
2. Izinkan aplikasi GitHub Cloudflare hanya pada repo ini, lalu pilih `pusat-aplikasi-digital-yatabu`.
3. Nama Worker di dashboard harus **sama** dengan `name` di `wrangler.jsonc` (`pusat-aplikasi-digital-yatabu`), jika tidak build gagal.
4. Build command dikosongkan (tidak ada proses build). Deploy command: `npx wrangler deploy`. Branch produksi: `main`.
5. Simpan dan deploy. Setiap perubahan yang di-commit ke `main` akan men-deploy ulang secara otomatis.

## 5. Uji hasil deploy

Buka `https://<nama-worker>.<subdomain-akun>.workers.dev/api/health`. Hasil yang diharapkan:

```
{"ok":true,"data":{"status":"ok","waktuServer":"...","binding":{"db":true,"dokumen":true,"aset":true}}}
```

Buka juga `/`, `/login`, `/dashboard`, dan `/verification`. Semuanya harus tampil sebagai halaman kerangka.

## 6. Rahasia dan variabel

Rahasia (misalnya kunci tanda tangan baris pada Tahap 7) diatur di dashboard: Worker, **Settings**, **Variables and Secrets**, tambahkan dengan tipe **Secret**. Jangan menulis rahasia di `wrangler.jsonc`, kode, atau dokumen apa pun di repo. Variabel publik non-rahasia boleh di bagian `vars` di `wrangler.jsonc`.

## 7. Migrasi database

Belum ada migrasi (dibuat pada Tahap 5). Setelah ada, jalankan dengan `npm run d1:migrasi:produksi` dari komputer yang sudah `wrangler login`, atau salin SQL-nya ke konsol D1 di dashboard.

## 8. Cloudflare Access

Dipasang pada Tahap 6: aplikasi Access untuk jalur `/dashboard` dan `/api/admin`, kebijakan Allow berdasarkan email, dan validasi token di `src/auth.js`. Sampai saat itu rute admin ditutup oleh kode (`wajibLogin` selalu menolak), tetapi halaman `/dashboard` hanya kerangka tanpa data.

## 9. Kembali ke versi sebelumnya

Di dashboard, buka Worker, lalu bagian **Deployments** (atau **Versions**) dan pilih versi sebelumnya untuk dikembalikan. Atau batalkan commit di GitHub, dan Workers Builds akan men-deploy ulang.

## Masalah umum

| Gejala | Penyebab | Solusi |
|---|---|---|
| Build gagal, nama Worker tidak cocok | `name` di `wrangler.jsonc` berbeda dari nama di dashboard | Samakan keduanya |
| Deploy gagal pada D1 | `database_id` masih teks pengganti atau salah | Isi ID dari langkah 1 |
| Deploy gagal pada R2 | Bucket belum dibuat atau namanya berbeda | Buat bucket, sesuaikan `bucket_name` |
| `/api/health` menampilkan `"db": false` atau `"dokumen": false` | Binding tidak terpasang | Periksa `d1_databases` dan `r2_buckets` di `wrangler.jsonc` |
| Halaman `/verification` menampilkan 404 | Berkas `public/verification.html` tidak ada atau salah letak | Pastikan berkas ada di folder `public/` |
