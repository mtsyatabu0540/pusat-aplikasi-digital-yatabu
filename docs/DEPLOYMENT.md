# Deployment

Jalur utama: GitHub (diedit lewat browser) dan Workers Builds di dashboard Cloudflare. Nama menu di dashboard dapat berubah. Jika berbeda, cari fitur yang sama.

## Sebelum mulai

- Akun Cloudflare dengan R2 aktif.
- Repo `pusat-aplikasi-digital-yatabu` berisi seluruh isi proyek ini di branch `main`.
- Alamat produksi sudah ditetapkan: `https://digital.mtsyatabu.workers.dev` (nama Worker `digital`, subdomain akun `mtsyatabu`). Jangan mencetak QR baru sebelum langkah 0 selesai dan alamat itu terbukti terbuka. Setelah QR dicetak, nama Worker dan subdomain akun tidak boleh diganti.

## 0. Atur subdomain akun workers.dev

1. Dashboard Cloudflare, **Workers & Pages**.
2. Di samping **Your subdomain**, klik **Change**, isi `mtsyatabu`, lalu simpan. Jika nama itu sudah dipakai akun lain, Cloudflare akan menolaknya. Kabari agar kita memilih ulang sebelum ada yang dicetak.
3. Mengganti subdomain mengubah alamat semua Worker di akun ini. Pastikan tidak ada Worker lain yang bergantung pada alamat lama.

Alamat Worker berbentuk `<nama-worker>.<subdomain-akun>.workers.dev`, jadi alamatnya `https://digital.mtsyatabu.workers.dev`. Alamat `mtsyatabu.workers.dev` tanpa nama Worker tidak dipakai oleh Worker.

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
3. Nama Worker di dashboard harus **sama** dengan `name` di `wrangler.jsonc` (`digital`), jika tidak build gagal.
4. Build command dikosongkan (tidak ada proses build). Deploy command: `npx wrangler deploy`. Branch produksi: `main`.
5. Simpan dan deploy. Setiap perubahan yang di-commit ke `main` akan men-deploy ulang secara otomatis.

## 5. Uji hasil deploy

Buka `https://digital.mtsyatabu.workers.dev/api/health`. Hasil yang diharapkan:

```
{"ok":true,"data":{"layanan":"Pusat Aplikasi Digital MTs Yatabu","status":"ok","waktuServer":"...","binding":{"DB":{"status":"terhubung"},"BUCKET":{"status":"terhubung"}}}}
```

Arti `status`: `ok` (semua binding terhubung), `sebagian` (ada binding yang `belum_dikonfigurasi`), `galat` (HTTP 503, ada binding yang tidak merespons).

Buka juga `/`, `/login`, `/dashboard`, dan `/verification`. Semuanya harus tampil sebagai halaman kerangka.

## 6. Rahasia dan variabel

Rahasia (misalnya kunci tanda tangan baris pada Tahap 7) diatur di dashboard: Worker, **Settings**, **Variables and Secrets**, tambahkan dengan tipe **Secret**. Jangan menulis rahasia di `wrangler.jsonc`, kode, atau dokumen apa pun di repo. Variabel publik non-rahasia boleh di bagian `vars` di `wrangler.jsonc`. `CORS_ORIGINS` kosong berarti hanya same-origin dan sebaiknya dibiarkan kosong sampai ada situs lain yang memang perlu memanggil API. Isi hanya dengan origin lengkap (contoh `https://contoh.id`), tidak pernah `*`.

## 7. Migrasi database dan R2

Skema dibuat oleh enam berkas di `migrations/` (`0001` sampai `0200`). **Migrasi tidak berjalan otomatis saat deploy.** Jalankan dari komputer yang sudah `wrangler login`:

```
npm run d1:migrasi:produksi
```

Setelah itu `/api/health` harus menampilkan `"skema":{"status":"siap","versi":"2"}` (versi 2 berarti migrasi `0200` sudah terterap; sebelum Tahap 6 nilainya 1). Selama masih `belum_dimigrasi`, layanan dilaporkan `sebagian`. Panduan lengkap (termasuk cara lewat dashboard, pengaturan bucket R2 yang privat, dan uji pada D1 dan R2 asli) ada di `docs/DATABASE_R2.md`. Backup ada di `docs/BACKUP.md`.

## 8. Cloudflare Access

Panduan lengkap ada di `docs/AUTENTIKASI.md`: Google sebagai penyedia identitas, aplikasi Access untuk jalur `/dashboard*` dan `/api/admin*`, kebijakan Allow berdasarkan email, mengisi `POLICY_AUD` di `wrangler.jsonc`, membuat Super Admin pertama, dan panduan uji login. Selama `POLICY_AUD` kosong, semua rute admin menjawab 503 (gagal tertutup).

## 9. Kembali ke versi sebelumnya

Di dashboard, buka Worker, lalu bagian **Deployments** (atau **Versions**) dan pilih versi sebelumnya untuk dikembalikan. Atau batalkan commit di GitHub, dan Workers Builds akan men-deploy ulang.

## Masalah umum

| Gejala | Penyebab | Solusi |
|---|---|---|
| Build gagal, nama Worker tidak cocok | `name` di `wrangler.jsonc` berbeda dari nama di dashboard | Samakan keduanya |
| Deploy gagal pada D1 | `database_id` masih teks pengganti atau salah | Isi ID dari langkah 1 |
| Deploy gagal pada R2 | Bucket belum dibuat atau namanya berbeda | Buat bucket, sesuaikan `bucket_name` |
| `/api/health` menampilkan `belum_dikonfigurasi` | Binding tidak ada di konfigurasi | Periksa `d1_databases` dan `r2_buckets` di `wrangler.jsonc` |
| `/api/health` menampilkan HTTP 503 (`galat`) | D1 atau R2 tidak merespons | Periksa ID database dan nama bucket, lalu lihat log Worker dengan kode rujukan |
| Halaman `/verification` menampilkan 404 | Berkas `public/verification.html` tidak ada atau salah letak | Pastikan berkas ada di folder `public/` |
