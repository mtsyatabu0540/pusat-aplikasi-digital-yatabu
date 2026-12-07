# Autentikasi dan otorisasi (Tahap 6)

Dokumen ini menjelaskan cara kerja login petugas, cara memasang Google sebagai penyedia identitas di Cloudflare Access, cara membuat Super Admin pertama, dan cara menguji login. **Kode dan uji otomatis sudah ada. Login Google dan Cloudflare Access yang sebenarnya baru terbukti setelah Anda menjalankan bagian 7.**

## 1. Cara kerja

Ada tiga lapis penjaga. Lapis kedua dan ketiga tetap berlaku walau lapis pertama salah dikonfigurasi.

| Lapis | Yang memeriksa | Menolak siapa |
|---|---|---|
| 1. Cloudflare Access | Login Google, lalu daftar email di kebijakan Access | Orang yang bukan petugas, sebelum permintaan sampai ke Worker |
| 2. Worker (`src/auth.js`, `src/akses.js`) | Token Access (`Cf-Access-Jwt-Assertion`) diverifikasi: tanda tangan RS256, issuer, audience, masa berlaku. Email di token harus ada di tabel `users` dan berstatus aktif | Permintaan tanpa token, token palsu atau kedaluwarsa, email yang lolos Access tetapi tidak terdaftar, dan akun nonaktif |
| 3. Izin per aksi (`src/admin.js`, `src/peran.js`) | Peran pengguna harus memiliki izin aksi yang diminta | Peran yang tidak berhak, misalnya Viewer yang mencoba mengubah dokumen |

Prinsip yang dipakai:

- Menyembunyikan tombol di halaman hanya kenyamanan. Semua pembatasan dilakukan di server.
- Gagal tertutup: bila `POLICY_AUD` kosong, `TEAM_DOMAIN` salah, atau kunci publik Access tidak dapat diambil, rute admin menjawab 503, bukan membuka akses.
- Tidak ada kata sandi Google yang diminta atau disimpan. Google mengurus login, Cloudflare Access mengeluarkan token, dan Worker hanya membaca email dari token yang tanda tangannya sah.
- Tidak ada rahasia di GitHub. `TEAM_DOMAIN` dan `POLICY_AUD` adalah pengenal aplikasi, bukan kredensial: token tidak dapat dipalsukan tanpa kunci privat Cloudflare. **Client secret Google adalah rahasia**: simpan hanya di dashboard Cloudflare, jangan di repo, chat, atau tangkapan layar.
- Perubahan peran dan status pengguna dicatat di log audit. Login baru, login yang ditolak, penolakan izin, dan logout juga dicatat (bagian 5).

## 2. Peran dan hak akses

Peran bertingkat: tiap peran memiliki semua izin peran di bawahnya. Aturan hanya ada di `src/peran.js`.

| Aksi | Viewer | Operator | Admin | Super Admin |
|---|:---:|:---:|:---:|:---:|
| Melihat akun sendiri, keluar (`sesi.saya`, `sesi.keluar`) | ✔ | ✔ | ✔ | ✔ |
| Mencari dan melihat dokumen (`dokumen.cari`, `dokumen.detail`) | ✔ | ✔ | ✔ | ✔ |
| Membuat, mengubah, menerbitkan, merevisi, membatalkan draf (`dokumen.buat`, `.ubah`, `.terbitkan`, `.revisi`, `.batalkanDraf`) |  | ✔ | ✔ | ✔ |
| Mencabut dokumen (`dokumen.cabut`) |  |  | ✔ | ✔ |
| Melihat dan mengubah pengaturan (`pengaturan.daftar`, `pengaturan.ubah`) |  |  | ✔ | ✔ |
| Melihat log audit (`audit.daftar`) |  |  | ✔ | ✔ |
| Melihat daftar pengguna (`pengguna.daftar`) |  |  | ✔ | ✔ |
| Menambah pengguna, mengubah peran, mengaktifkan atau menonaktifkan (`pengguna.buat`, `pengguna.ubah`) |  |  |  | ✔ |

Aturan tambahan untuk pengguna:

- Tidak ada yang dapat mengubah peran atau status aktif **akunnya sendiri** (mencegah terkunci keluar dan menaikkan peran sendiri). Mengganti nama sendiri diperbolehkan.
- **Super Admin aktif terakhir** tidak dapat dinonaktifkan atau diturunkan. Pemeriksaan dilakukan di dalam pernyataan SQL, jadi dua perubahan yang datang bersamaan tidak dapat sama-sama lolos.
- Pengguna tidak pernah dihapus, hanya dinonaktifkan (aturan di database). Penonaktifan berlaku pada permintaan berikutnya, walau token Access orang itu belum kedaluwarsa.
- Peran lama `PETUGAS` sudah tidak ada. Migrasi `0200` mengubahnya menjadi `OPERATOR`, dan `ADMIN` tetap `ADMIN`.

Yang **belum** ada di API admin: unggah PDF dan stempel QR. Itu pekerjaan tahap berikutnya dan akan memakai izin `dokumen.ubah`.

## 3. Siapkan migrasi database

Tahap 6 menambah migrasi `0200_peran_pengguna.sql` (peran baru, versi skema menjadi 2). Lakukan **sebelum** men-deploy kode Tahap 6 ke produksi, karena kode baru memakai peran baru.

1. Backup dulu: ikuti `docs/BACKUP.md` bagian ekspor D1.
2. Cek isi tabel pengguna:

   ```
   npx wrangler d1 execute yatabu-db --remote --command "SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM audit_logs) AS audit, (SELECT count(*) FROM documents) AS dokumen"
   ```

3. Jalankan migrasi: `npm run d1:migrasi:produksi`. Setujui daftar migrasi (hanya `0200` yang tertunda).
4. Cek hasilnya (angka yang diharapkan dihitung dari berkas migrasi, belum pernah dilihat pada D1 asli):

   ```
   npx wrangler d1 execute yatabu-db --remote --command "SELECT value AS versi_skema, (SELECT count(*) FROM sqlite_master WHERE type='trigger') AS pemicu FROM settings WHERE key='schema.version'"
   npx wrangler d1 migrations list yatabu-db --remote
   ```

   Harapan: `versi_skema` = `2`, `pemicu` = `15`, dan tidak ada migrasi tertunda. `/api/health` menampilkan `"skema":{"status":"siap","versi":"2"}`.

Catatan teknis: `0200` membuat ulang tabel `users` karena SQLite tidak dapat mengubah aturan CHECK. Tabel lain merujuk ke `users`, sehingga migrasi memakai `PRAGMA defer_foreign_keys`. Dokumentasi Cloudflare menyatakan D1 menjalankan migrasi dalam transaksi dan menyarankan pragma ini. Pada SQLite lokal, migrasi sudah diuji dengan data yang dirujuk tabel lain (`tests/migrasi-peran.test.js`). **Pada D1 asli belum pernah dijalankan.** Bila gagal, kirimkan pesan galatnya apa adanya. Migrasi dapat diulang dengan aman bila terhenti di tengah jalan.

## 4. Pasang Google dan Cloudflare Access

Nama menu di Google dan Cloudflare dapat berubah. Tujuan tiap langkah tetap sama. Acuan resmi: halaman "Google" pada identity providers Cloudflare One dan halaman "Validate JWTs".

### 4.1 Buat OAuth client di Google

1. Buka Google Cloud Console dan pilih (atau buat) proyek.
2. Isi layar persetujuan OAuth (OAuth consent screen): nama aplikasi (misalnya "Pusat Aplikasi Digital MTs Yatabu"), email dukungan, dan email kontak.
3. Bila status penerbitan masih **Testing**, hanya email yang didaftarkan sebagai test user yang dapat masuk. Untuk dipakai petugas, ubah menjadi **In production**. Aplikasi ini hanya meminta data dasar (email dan profil), sehingga menurut pengetahuan saya tidak memerlukan verifikasi Google. Periksa pesan yang muncul di layar Anda.
4. Buat kredensial: **Credentials > Create credentials > OAuth client ID**, jenis **Web application**.
   - **Authorized JavaScript origins**: `https://mts-ytb-digital.cloudflareaccess.com`
   - **Authorized redirect URIs**: `https://mts-ytb-digital.cloudflareaccess.com/cdn-cgi/access/callback`
5. Salin **Client ID** dan **Client secret**. Client secret hanya ditempel di dashboard Cloudflare (langkah berikutnya).

### 4.2 Tambahkan Google di Cloudflare Zero Trust

1. Dashboard Cloudflare, **Zero Trust**, **Integrations > Identity providers > Add new identity provider**, pilih **Google**.
2. Tempel Client ID dan Client secret, simpan.
3. Tekan **Test**. Anda harus melihat identitas Google Anda berhasil terbaca.

Nama tim Zero Trust Anda sudah tertulis di `wrangler.jsonc` sebagai `TEAM_DOMAIN` (`mts-ytb-digital.cloudflareaccess.com`). Pastikan sama dengan yang tampil di Zero Trust.

### 4.3 Buat aplikasi Access (hanya untuk bagian admin)

Jangan memakai tombol "Protect this Worker" di halaman Worker: itu melindungi seluruh Worker, termasuk halaman verifikasi publik yang harus tetap terbuka. Pakai aplikasi **berbasis hostname dan path**.

1. **Zero Trust > Access controls > Applications > Add an application > Self-hosted**.
2. Nama: `Pusat Aplikasi Digital - Petugas`. Durasi sesi: disarankan 8 jam (sesi lebih pendek mengurangi risiko perangkat yang tertinggal masuk).
3. Tambahkan tujuan (destination) dengan hostname `digital.mtsyatabu.workers.dev` dan empat path berikut. Wildcard `/*` tidak mencakup path induknya, jadi path induk ditulis terpisah:
   - `dashboard`
   - `dashboard/*`
   - `api/admin`
   - `api/admin/*`
4. Buat kebijakan **Allow**. Di **Include**, pilih **Emails** dan masukkan email tiap petugas, atau **Emails ending in** bila semua petugas memakai satu domain Google Workspace. Lebih sempit lebih baik.
5. Di **Login methods**, pilih hanya **Google** dan matikan One-time PIN, agar semua login lewat Google.
6. Simpan.

Yang **tidak** boleh tercakup: `/` (beranda), `/login`, `/verification`, `/assets/*`, `/api/health`, dan `/api/public/*`. Halaman verifikasi harus dapat dibuka tanpa login.

Tentang alamat lain: Access berbasis hostname hanya melindungi alamat yang terdaftar. Worker yang sama juga dapat dijangkau lewat alamat pratinjau. Di sana Access tidak ikut campur, tetapi **backend tetap menolak** (401) karena tidak ada token. Bila kelak Anda menambah domain sendiri, tambahkan juga ke aplikasi Access ini.

### 4.4 Salin AUD tag ke `wrangler.jsonc`

1. Buka aplikasi Access tadi dan salin **Application Audience (AUD) Tag** (di bagian informasi dasar atau ringkasan aplikasi).
2. Di repo, edit `wrangler.jsonc` pada GitHub (browser) dan isi:

   ```
   "POLICY_AUD": "tempel-AUD-tag-di-sini",
   ```

3. Commit ke `main`. Workers Builds men-deploy otomatis. Nilai ini sengaja ada di `wrangler.jsonc`, bukan hanya di dashboard, karena deploy dari konfigurasi dapat menimpa variabel yang hanya diisi di dashboard.
4. Selama `POLICY_AUD` kosong, rute admin menjawab 503 `AKSES_BELUM_DIKONFIGURASI`. `npm run periksa` menampilkan peringatan.

## 5. Buat Super Admin pertama

Tidak ada pendaftaran otomatis. Pengguna pertama dibuat dengan satu perintah dari komputer Anda. Sesudahnya, Super Admin menambah petugas lain dari halaman **Pengguna**.

1. Buat berkas `bootstrap-super-admin.sql` di folder proyek (nama berkas dikecualikan dari Git oleh `.gitignore`, karena berisi email). Ganti email dan nama. **Kolom `email_key`** untuk alamat Gmail harus tanpa titik dan tanpa bagian `+...` (mis. `budi.santoso+x@gmail.com` menjadi `budisantoso@gmail.com`). Untuk domain lain, isi sama dengan email:

   ```sql
   INSERT INTO users (id, email, email_key, display_name, role)
   VALUES ('a0000000-0000-4000-8000-000000000001', 'email.anda@contoh.id', 'email.anda@contoh.id', 'Nama Anda', 'SUPER_ADMIN');

   INSERT INTO audit_logs (id, actor_label, action, entity_type, entity_id, result, detail)
   VALUES ('a0000000-0000-4000-8000-000000000002', 'bootstrap-manual', 'USER_CREATED', 'USER', 'a0000000-0000-4000-8000-000000000001', 'SUCCESS', 'peran=SUPER_ADMIN, perintah manual awal');
   ```

2. Jalankan: `npx wrangler d1 execute yatabu-db --remote --file=bootstrap-super-admin.sql`
3. Cek: `npx wrangler d1 execute yatabu-db --remote --command "SELECT email, role, is_active FROM users"`
4. Email yang sama harus ada di kebijakan Allow Access (bagian 4.3).

## 6. Yang dicatat di log audit

| Aksi | Kapan | Catatan |
|---|---|---|
| `LOGIN_SUCCESS` | Token Access yang lebih baru dari login terakhir dipakai pertama kali | Dicatat sekali per token baru, bukan tiap permintaan. Token tidak pernah disimpan |
| `LOGIN_DENIED` | Token sah, tetapi email tidak terdaftar atau akun nonaktif | Paling sering sekali per 10 menit per email |
| `ACCESS_DENIED` | Peran tidak memiliki izin aksi | Memuat nama aksi, izin, dan peran. Paling sering sekali per 10 menit untuk kombinasi yang sama |
| `LOGOUT` | Tombol Keluar ditekan | Pencatatan niat keluar. Sesi Access sendiri diakhiri oleh Cloudflare |
| `USER_CREATED`, `USER_UPDATED` | Pengelolaan pengguna | Termasuk peran baru |
| Aksi dokumen | Seperti sebelumnya | Dicatat satu transaksi dengan perubahannya |

Yang **tidak** dicatat: permintaan tanpa token atau dengan token palsu. Pencatatan itu akan memberi penyerang cara menuliskan baris ke database tanpa batas. Penolakan semacam itu hanya muncul di log Worker (dashboard Cloudflare, bagian Observability) bersama kode rujukan permintaan.

## 7. Panduan pengujian login (dijalankan oleh pemilik)

Gunakan jendela penyamaran (incognito) agar tidak terbawa sesi lama. Catat hasil tiap baris. Bila ada yang tidak sesuai, kirimkan nomor langkah dan apa yang tampil.

Prasyarat: bagian 3, 4, dan 5 selesai, dan deploy terakhir berhasil.

| No | Langkah | Hasil yang diharapkan |
|---|---|---|
| 1 | Buka `/verification` tanpa login | Terbuka tanpa diminta login |
| 2 | Buka `/api/health` | Terbuka, `ok` bernilai true, `versi` skema 2 |
| 3 | Buka `/dashboard` tanpa login | Dialihkan ke halaman login Cloudflare Access dengan pilihan Google |
| 4 | Masuk dengan Google memakai email Super Admin dari bagian 5 | Masuk ke dashboard. Kartu **Akun Anda** menampilkan nama, email, peran Super Admin. Menu **Pengguna** tampil |
| 5 | Di Command Prompt: `curl -i https://digital.mtsyatabu.workers.dev/api/admin -X POST -H "content-type: application/json" -d "{\"action\":\"sesi.saya\"}"` | **401** dengan kode `AUTENTIKASI_DIPERLUKAN` atau halaman pengalihan Access (302). Tidak boleh ada data pengguna |
| 6 | Buka **Pengguna**, tambahkan petugas uji dengan peran **Viewer** memakai email Google kedua milik Anda, dan tambahkan email itu ke kebijakan Allow Access | Petugas uji muncul di daftar |
| 7 | Di jendela penyamaran lain, masuk dengan email Viewer tadi | Masuk. Peran Viewer. Menu **Pengguna** tidak tampil |
| 8 | Sebagai Viewer, buka `/dashboard/pengguna` | Halaman terbuka tetapi menampilkan bahwa peran tidak diizinkan, tanpa daftar dan tanpa formulir |
| 9 | Masuk dengan akun Google yang emailnya **tidak** ada di kebijakan Access | Cloudflare menampilkan akses ditolak (lapis 1) |
| 10 | Tambahkan email itu ke kebijakan Access, tetapi **jangan** daftarkan di halaman Pengguna, lalu masuk | Lolos Access, tetapi dashboard menampilkan "Akun Anda tidak terdaftar atau tidak aktif" (lapis 2). Setelah itu, lihat `LOGIN_DENIED` di audit |
| 11 | Sebagai Super Admin, nonaktifkan petugas uji, lalu muat ulang di jendela Viewer | Viewer langsung ditolak (akun tidak terdaftar atau tidak aktif), walau sesi Access belum berakhir |
| 12 | Sebagai Super Admin, coba ubah peran akun Anda sendiri lewat API (atau cek bahwa halaman Pengguna tidak menyediakan kontrolnya) | Tidak ada kontrol untuk akun sendiri. Lewat API: 409, dengan kode `UBAH_DIRI_SENDIRI` (atau `SUPER_ADMIN_TERAKHIR` bila Anda satu-satunya Super Admin) |
| 13 | Tekan **Keluar** | Anda dialihkan ke alamat logout Access dan sesi berakhir. Membuka `/dashboard` lagi meminta login. **Ini perlu dicermati**: bila alamat `/cdn-cgi/access/logout` tidak bekerja untuk aplikasi berbasis path, kabari saya |
| 14 | Cek log audit: `npx wrangler d1 execute yatabu-db --remote --command "SELECT created_at, actor_label, action, result, detail FROM audit_logs ORDER BY created_at DESC LIMIT 20"` | Ada `LOGIN_SUCCESS`, `LOGIN_DENIED`, `LOGOUT`, `USER_CREATED`, dan tidak ada token di kolom mana pun |

Setelah semuanya sesuai, hapus petugas uji (nonaktifkan) bila tidak dipakai.

## 8. Pemecahan masalah

| Gejala | Kemungkinan penyebab | Tindakan |
|---|---|---|
| `/api/admin` menjawab 503 `AKSES_BELUM_DIKONFIGURASI` | `POLICY_AUD` kosong atau `TEAM_DOMAIN` salah | Isi sesuai bagian 4.4, commit, tunggu deploy selesai |
| 503 `AKSES_TIDAK_DAPAT_DIVERIFIKASI` | Worker tidak dapat mengambil kunci dari `https://<tim>.cloudflareaccess.com/cdn-cgi/access/certs` | Periksa nama tim, coba lagi sebentar. Lihat log Worker |
| 401 `TOKEN_TIDAK_VALID` padahal sudah login | AUD tag salah, atau aplikasi Access tidak mencakup path yang dipakai | Samakan `POLICY_AUD` dengan AUD aplikasi yang melindungi path itu. Alasan rinci ada di log Worker (`Token Access ditolak: ...`) |
| 401 `AUTENTIKASI_DIPERLUKAN` setelah login | Path itu tidak tercakup aplikasi Access, sehingga header token tidak ditambahkan | Tambahkan path ke destination (ingat `dashboard` dan `dashboard/*` terpisah) |
| 403 `AKUN_TIDAK_TERDAFTAR` | Email lolos Access tetapi belum ada di tabel pengguna, atau nonaktif | Super Admin menambahkan atau mengaktifkannya di halaman Pengguna |
| 403 `ORIGIN_DITOLAK` | Permintaan dari origin lain | Pakai halaman dashboard di alamat resmi. Untuk domain tambahan, isi `CORS_ORIGINS` |
| 429 | Terlalu banyak permintaan atau terlalu banyak gagal dari satu alamat | Tunggu sesuai header `Retry-After` |
| Dashboard memuat tetapi data akun kosong dengan pesan "Sesi masuk Anda berakhir" | Sesi Access habis, permintaan dialihkan | Muat ulang halaman untuk masuk lagi |

## 9. Batasan yang perlu diketahui

- **Pembatas laju per instans.** `src/pembatas.js` menyimpan hitungan di memori satu instans Worker, sehingga bukan batas global. Untuk batas global, tambahkan aturan rate limiting di dashboard Cloudflare untuk `/api/admin*` dan `/api/public/*`.
- **Logout.** Worker tidak melihat halaman logout Access, jadi yang dicatat adalah penekanan tombol Keluar. Sesi Access diakhiri oleh Cloudflare lewat alamat logout (langkah 13 pada panduan uji).
- **Rotasi kunci Access.** Worker menyimpan kunci publik selama 1 jam dan mengambil ulang bila ada `kid` baru (paling sering sekali per menit). Setelah Cloudflare merotasi kunci, token yang baru dapat ditolak paling lama sekitar semenit sebelum kunci baru terambil.
- **Verifikasi publik.** Rute ini sengaja tidak memerlukan login dan tidak menyentuh Access. Isinya masih kerangka (menjawab `TIDAK_DAPAT_DIVERIFIKASI`) sampai Tahap 9.
- **Satu akun Google, satu email.** Alamat Gmail dengan titik atau plus dikenali sebagai akun yang sama. Domain lain dicocokkan persis (huruf besar-kecil diabaikan).

## 10. Uji otomatis

`npm test` menjalankan `tests/auth.test.js` (verifikasi token, penolakan, matriks peran untuk seluruh aksi, CSRF, batas laju, rotasi kunci), `tests/migrasi-peran.test.js`, dan `tests/frontend.test.js` (logika skrip dashboard dengan DOM tiruan, bukan browser sungguhan). Token uji ditandatangani dengan kunci RSA yang dibuat saat uji dan kunci publiknya dijawab dari memori. Itu membuktikan logika di Worker, bukan konfigurasi Google atau Cloudflare Anda.
