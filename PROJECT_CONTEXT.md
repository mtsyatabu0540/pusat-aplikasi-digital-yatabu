# PROJECT_CONTEXT.md

## Pedoman Utama Proyek Digital MTs Yatabu

> Dokumen ini menjadi sumber konteks utama ketika proyek dilanjutkan di
> chat Claude/ChatGPT yang baru. Perbarui bagian **Status dan Progres**
> setiap kali satu tahap selesai atau ada keputusan teknis yang berubah.

------------------------------------------------------------------------

## 1. Identitas Proyek

  -----------------------------------------------------------------------
  Elemen                              Keterangan
  ----------------------------------- -----------------------------------
  Nama proyek                         Sistem Digital Terpadu MTs Yatabu

  Nama repository                     `pusat-aplikasi-digital-yatabu`

  Visibilitas repository              Private

  Pengembang berbantuan AI            Claude.ai Free melalui browser

  Pengelolaan kode                    GitHub melalui GitHub Web

  Platform aplikasi                   Cloudflare Workers

  Database                            Cloudflare D1

  Penyimpanan berkas                  Cloudflare R2

  Bahasa utama                        JavaScript, HTML, CSS, SQL

  Sasaran                             Membangun sistem digital madrasah
                                      secara bertahap, hemat biaya, aman,
                                      dan mudah dipelihara

  Tahap aktif                         **Tahap 5 --- Membuat database D1
                                      dan penyimpanan R2**
  -----------------------------------------------------------------------

### Tujuan utama

Membangun aplikasi web terpadu untuk mendukung administrasi dan layanan
digital MTs Yatabu. Pengerjaan dilakukan bertahap dengan memprioritaskan
fondasi teknis yang aman, kemudian migrasi sistem TTE/QR yang sudah ada,
dan selanjutnya pengembangan modul madrasah lainnya.

### Prinsip arsitektur

-   **GitHub Private** menjadi tempat penyimpanan kode sumber dan
    riwayat perubahan.
-   **Cloudflare Workers** menjalankan backend/API dan dapat melayani
    aplikasi web.
-   **Cloudflare D1** menyimpan data terstruktur seperti pengguna,
    dokumen, status, dan log aktivitas.
-   **Cloudflare R2** menyimpan berkas seperti PDF. Berkas privat tidak
    boleh dibuka langsung tanpa pemeriksaan otorisasi.
-   **Cloudflare Access** digunakan untuk membatasi akses area admin,
    dengan Google sebagai metode identitas jika konfigurasi akun
    mendukungnya.
-   Frontend menggunakan HTML, CSS, dan JavaScript; backend menggunakan
    Cloudflare Workers.
-   GitHub bukan server aplikasi dan bukan database.

------------------------------------------------------------------------

## 2. Ruang Lingkup dan Fitur

### A. Sistem TTE QR dan verifikasi dokumen

Sistem awal yang akan dilanjutkan/migrasikan berasal dari Google Apps
Script.

Fitur yang direncanakan: 1. Login dan pembatasan akses admin/operator.
2. Dashboard pengelolaan dokumen. 3. Unggah dokumen PDF. 4. Pembuatan
kode/QR verifikasi unik. 5. Penempatan QR di dalam PDF dan/atau
penyediaan QR terpisah, sesuai kebutuhan dokumen. 6. Halaman verifikasi
publik yang menampilkan status dokumen. 7. Informasi dokumen, misalnya
nomor dokumen, judul, tanggal, dan status. 8. Pengelolaan status
dokumen: aktif, dicabut, atau digantikan. 9. Penyimpanan metadata di D1
dan berkas PDF di R2. 10. Pencatatan aktivitas penting ke audit log.

**Catatan penting:** sistem QR ini merupakan mekanisme identifikasi dan
verifikasi dokumen berdasarkan data sistem. Sistem ini **bukan TTE
tersertifikasi PSrE** dan tidak boleh dipromosikan sebagai tanda tangan
elektronik tersertifikasi atau dianggap otomatis membuktikan identitas
penandatangan maupun keabsahan hukum tanda tangan.

### B. Portal digital madrasah

Modul yang direncanakan setelah fondasi dan migrasi sistem TTE QR
stabil:

-   **Administrasi:** pengelolaan surat/dokumen dan layanan
    administrasi.
-   **SDM:** data guru dan tenaga kependidikan.
-   **Akademik:** data siswa dan layanan akademik yang disepakati.
-   **Dashboard manajemen:** ringkasan informasi dan aktivitas madrasah.
-   **TTE/Verifikasi:** pengelolaan dan pemeriksaan dokumen.

Modul dibuat bertahap. Jangan membangun semua modul sekaligus sebelum
fondasi autentikasi, database, penyimpanan, dan pola API stabil.

------------------------------------------------------------------------

## 3. Struktur Folder Proyek

Struktur sasaran yang telah direncanakan:

``` text
pusat-aplikasi-digital-yatabu/
├── public/
│   ├── index.html
│   ├── login.html
│   ├── dashboard.html
│   ├── verification.html
│   └── assets/
│       ├── css/
│       ├── js/
│       └── images/
├── src/
│   ├── index.js
│   ├── auth.js
│   ├── documents.js
│   ├── verification.js
│   └── utils.js
├── migrations/
│   └── 0001_initial_schema.sql
├── modules/
│   ├── tte/
│   ├── administrasi/
│   ├── sdm/
│   └── akademik/
├── docs/
│   └── PROJECT_CONTEXT.md
├── scripts/
├── wrangler.jsonc
├── package.json
├── .gitignore
└── README.md
```

Keterangan: - Struktur di atas adalah struktur sasaran, bukan pernyataan
bahwa semua file/folder sudah dibuat. - Sesuaikan dengan kondisi
repository yang benar-benar ada. Jangan menghapus atau mengganti file
yang sudah berfungsi tanpa memeriksa isinya. - Simpan dokumen ini di
root repository sebagai `PROJECT_CONTEXT.md` atau di
`docs/PROJECT_CONTEXT.md`. Pilih satu lokasi utama dan gunakan secara
konsisten. Jika file ini disimpan di root, ubah contoh struktur di atas
sesuai lokasi aktual.

------------------------------------------------------------------------

## 4. Status dan Progres Pengerjaan

### Tahap-tahap proyek

  -----------------------------------------------------------------------
  Tahap                   Pekerjaan               Status
  ----------------------- ----------------------- -----------------------
  1                       Menetapkan identitas    Sudah ditetapkan
                          proyek, tujuan, dan     
                          arsitektur              

  2                       Audit kode lama Google  Direncanakan/harus
                          Apps Script dan         dikonfirmasi
                          pemetaan migrasi        berdasarkan hasil audit
                                                  aktual

  3                       Menyiapkan struktur     Struktur sasaran telah
                          repository GitHub       dirancang; keberadaan
                                                  file aktual perlu dicek

  4                       Menyiapkan fondasi      Tahap sebelumnya;
                          Cloudflare Workers,     verifikasi hasil aktual
                          konfigurasi proyek, dan sebelum melanjutkan
                          API dasar               

  **5**                   **Membuat database      **TAHAP AKTIF
                          Cloudflare D1 dan       SEKARANG**
                          penyimpanan Cloudflare  
                          R2**                    

  6                       Menyiapkan autentikasi  Belum dimulai/menunggu
                          admin dengan Cloudflare tahap 5
                          Access dan peran        
                          pengguna                

  7                       Migrasi fitur inti TTE  Belum dimulai
                          QR dari Google Apps     
                          Script                  

  8                       Pembuatan/pemrosesan    Belum dimulai
                          PDF dan QR              

  9                       Halaman verifikasi      Belum dimulai
                          publik                  

  10                      Pengujian, keamanan,    Belum dimulai
                          dan deployment          

  11                      Pengembangan portal     Belum dimulai
                          utama madrasah          

  12                      Pengembangan modul      Belum dimulai
                          administrasi, SDM, dan  
                          akademik                
  -----------------------------------------------------------------------

### Fokus pekerjaan saat ini: Tahap 5

Chat baru harus melanjutkan dari **Tahap 5 --- Membuat database D1 dan
penyimpanan R2**, bukan mengulang perancangan dari awal.

Target tahap 5:

1.  Memastikan nama database D1 dan binding yang digunakan oleh Worker.
2.  Membuat database D1 untuk lingkungan pengembangan dan/atau produksi
    sesuai kebutuhan.
3.  Menyiapkan migration SQL awal.
4.  Menentukan tabel inti dan relasinya.
5.  Menjalankan migration dan memverifikasi tabel benar-benar terbentuk.
6.  Membuat bucket R2 untuk menyimpan PDF.
7.  Menghubungkan binding R2 ke Worker.
8.  Menguji operasi dasar unggah, baca, dan hapus objek melalui endpoint
    yang dibatasi otorisasi.
9.  Memastikan file PDF privat tidak dapat diakses publik secara
    langsung.
10. Memperbarui README dan dokumen konteks dengan nama resource,
    binding, perintah, dan hasil pengujian yang benar-benar sudah
    dilakukan.

**Jangan menganggap target di atas sudah selesai.** Tandai setiap item
selesai hanya setelah pengguna menjalankan langkahnya dan hasilnya telah
diverifikasi.

### Rancangan tabel D1 awal

Skema berikut adalah rancangan awal yang dapat disesuaikan setelah
memeriksa kebutuhan dan kode lama:

-   `users`: identitas pengguna aplikasi, email, nama, peran, status.
-   `documents`: metadata dokumen, nomor dokumen, judul, kode
    verifikasi, status, pemilik/pembuat, waktu pembuatan.
-   `document_versions`: riwayat versi dan referensi objek PDF di R2,
    ukuran, tipe berkas, hash SHA-256, waktu unggah.
-   `audit_logs`: aktivitas penting seperti pembuatan, unggah,
    finalisasi, pencabutan, dan perubahan status.
-   `settings`: konfigurasi aplikasi yang bukan rahasia.

Status dokumen yang direncanakan: - `DRAFT` - `ACTIVE` - `REVOKED` -
`SUPERSEDED`

Nama kolom, tipe data, constraint, indeks, foreign key, dan strategi
migrasi harus ditentukan melalui migration SQL yang ditinjau sebelum
dijalankan.

### Rancangan penyimpanan R2

-   Simpan PDF dengan object key yang tidak mudah ditebak dan tidak
    menggunakan nama file asli sebagai satu-satunya pengenal.
-   Simpan object key dan metadata file di D1.
-   Jangan menyimpan isi PDF di D1.
-   Jangan membuat bucket PDF privat menjadi publik hanya agar tautan
    mudah dibuka.
-   Unduhan/akses PDF harus melalui Worker yang memeriksa status dokumen
    dan otorisasi yang sesuai.
-   Jangan mengunggah file rahasia atau dokumen nyata ke repository
    GitHub.
-   Pertimbangkan batas ukuran unggahan, validasi MIME type, validasi
    ekstensi, dan pemeriksaan nama file.
-   Hash SHA-256 dihitung atas PDF final yang benar-benar disimpan. Jika
    QR ditanam ke PDF, finalisasi QR dilakukan sebelum hash dihitung.

------------------------------------------------------------------------

## 5. Rencana API

Rancangan endpoint awal (dapat berubah setelah audit dan implementasi):

  -------------------------------------------------------------------------------
  Metode                  Endpoint                        Kegunaan
  ----------------------- ------------------------------- -----------------------
  `GET`                   `/api/health`                   Memeriksa Worker aktif

  `POST`                  `/api/documents`                Membuat metadata
                                                          dokumen

  `GET`                   `/api/documents`                Menampilkan daftar
                                                          dokumen untuk admin

  `GET`                   `/api/documents/:id`            Detail dokumen

  `POST`                  `/api/documents/:id/upload`     Mengunggah PDF

  `POST`                  `/api/documents/:id/finalize`   Memfinalisasi dokumen
                                                          dan statusnya

  `POST`                  `/api/documents/:id/revoke`     Mencabut dokumen

  `GET`                   `/api/verify/:code`             Verifikasi publik
                                                          berdasarkan kode

  `GET`                   `/api/verify/:code/pdf`         Akses PDF sesuai
                                                          kebijakan akses
  -------------------------------------------------------------------------------

Endpoint admin wajib memeriksa autentikasi dan otorisasi di sisi server.
Menyembunyikan tombol di frontend bukan pengamanan.

------------------------------------------------------------------------

## 6. Peran Pengguna

Peran yang direncanakan:

-   `SUPER_ADMIN`: pengaturan sistem dan seluruh kewenangan.
-   `ADMIN`: pengelolaan operasional sesuai kewenangan.
-   `OPERATOR`: input dan pengelolaan dokumen sesuai batas kewenangan.
-   `VIEWER`: akses baca sesuai izin.

Daftar peran ini masih rancangan. Terapkan prinsip hak akses minimum
(*least privilege*). Jangan mempercayai role yang dikirim oleh browser;
periksa identitas dan role di backend.

------------------------------------------------------------------------

## 7. Aturan Pengembangan

### A. Cara kerja dengan Claude.ai Free dan GitHub

1.  Pengerjaan dilakukan melalui browser menggunakan Claude.ai Free dan
    GitHub Web.
2.  Jangan mengasumsikan tersedia terminal lokal, VS Code, Claude Code,
    atau akses langsung Claude untuk melakukan commit ke repository.
3.  Claude harus memberikan instruksi yang dapat dijalankan melalui
    dashboard Cloudflare dan GitHub Web, kecuali pengguna menyatakan
    memiliki lingkungan terminal.
4.  Jika Claude menghasilkan kode, sebutkan nama/path file secara jelas
    dan berikan isi file lengkap ketika diminta membuat atau mengganti
    file.
5.  Jelaskan apakah tindakan dilakukan di Claude, GitHub, atau
    Cloudflare.
6.  Jangan mengklaim telah mengubah repository, membuat resource
    Cloudflare, menjalankan migration, atau melakukan deployment jika
    pengguna belum melakukannya dan belum ada bukti hasil.
7.  Jika integrasi GitHub Claude tersedia, gunakan hanya sesuai izin
    yang diberikan. Jangan menganggap integrasi tersebut otomatis dapat
    melakukan commit/push.
8.  Untuk perubahan file melalui GitHub Web: buka repository, pilih
    **Add file → Create new file** atau buka file yang ada untuk diedit,
    masukkan path dan isi, lalu **Commit changes**.

### B. Pola pengerjaan bertahap

-   Kerjakan satu tahap pada satu waktu.
-   Sebelum memberi instruksi, periksa status tahap dan file yang sudah
    ada.
-   Berikan langkah berurutan, rinci, dan ramah pemula.
-   Jangan melompat ke tahap berikutnya sebelum tahap saat ini diuji.
-   Setelah setiap langkah penting, minta pengguna menjalankan dan
    mengirim hasil/screenshot/error yang relevan.
-   Jika terjadi error, cari akar masalah dan perbaiki bagian terkait.
    Jangan membangun ulang seluruh proyek tanpa alasan.
-   Pertahankan kode yang sudah berfungsi.
-   Setelah perubahan, jelaskan file yang dibuat/diubah, alasannya, dan
    cara menguji.
-   Perbarui tabel progres setelah pengguna mengonfirmasi hasil.

### C. Standar kode

-   Gunakan JavaScript yang kompatibel dengan Cloudflare Workers.
-   Ikuti API dan konfigurasi Cloudflare yang berlaku saat implementasi;
    jangan mengarang nama binding atau properti.
-   Pisahkan routing, autentikasi, logika dokumen, verifikasi, dan
    utilitas secara wajar.
-   Validasi semua input di backend.
-   Tangani error dengan respons yang konsisten dan tidak membocorkan
    detail internal.
-   Gunakan prepared statements/bind parameters untuk query D1.
-   Gunakan migration SQL yang berurutan dan dapat dilacak.
-   Jangan mengandalkan data dari frontend sebagai sumber kebenaran.
-   Tambahkan indeks dan constraint sesuai kebutuhan query dan
    integritas data.
-   Hindari duplikasi kode dan konfigurasi.

### D. Keamanan dan privasi

-   Jangan pernah menaruh API token, secret, password, private key,
    credential, atau data pribadi di kode sumber maupun GitHub.
-   Gunakan mekanisme secret/binding Cloudflare yang sesuai.
-   Jangan pernah menampilkan secret di log atau pesan error.
-   Bucket R2 untuk PDF harus privat secara default.
-   Batasi ukuran dan jenis file yang dapat diunggah.
-   Validasi autentikasi dan izin pada setiap endpoint admin.
-   Validasi token Cloudflare Access di backend sesuai issuer dan
    audience yang benar; jangan hanya memeriksa keberadaan header.
-   Gunakan HTTPS.
-   Terapkan pencatatan audit untuk tindakan penting.
-   Jangan menyimpan dokumen madrasah nyata di repository.
-   Uji dengan data dummy terlebih dahulu.

### E. Migrasi dari Google Apps Script

-   Jangan menghapus atau mematikan aplikasi Google Apps Script lama
    sebelum sistem baru diuji dan disetujui.
-   Pertahankan kode verifikasi/ID lama jika diperlukan agar QR yang
    sudah beredar tetap dapat diverifikasi.
-   Petakan `SpreadsheetApp` ke D1, `DriveApp` ke R2, `HtmlService` ke
    frontend, dan `doGet`/`doPost` ke routing Worker sesuai fungsi
    aktual.
-   Audit kode lama terlebih dahulu; jangan mengasumsikan seluruh fungsi
    dapat dipindahkan satu banding satu.
-   Siapkan strategi migrasi data dan pengujian kompatibilitas.
-   Selama masa transisi, pertahankan sistem lama dalam kondisi
    aman/read-only jika memungkinkan.

------------------------------------------------------------------------

## 8. Definisi Selesai (Definition of Done)

Satu tahap baru boleh dinyatakan selesai apabila:

1.  Semua pekerjaan dalam ruang lingkup tahap telah dilakukan.
2.  Pengguna telah menjalankan instruksi pada akun/repository miliknya.
3.  Hasil utama telah diuji dan bukti hasilnya tersedia (misalnya
    output, screenshot, atau respons API).
4.  Tidak ada error kritis yang belum ditangani.
5.  Dokumentasi dan status progres diperbarui.
6.  Tahap berikutnya dan prasyaratnya jelas.

Jangan memberi label "selesai" hanya karena kode sudah ditulis oleh AI.

------------------------------------------------------------------------

## 9. Informasi yang Harus Dikonfirmasi pada Chat Baru

Sebelum memberi perintah yang mengubah resource, minta/konfirmasi hanya
informasi yang memang belum tersedia:

-   Nama repository dan branch aktif.
-   Apakah fondasi Worker tahap 4 sudah berjalan dan endpoint health
    berhasil.
-   Nama Worker yang sebenarnya.
-   Nama database D1 yang sebenarnya dan binding yang digunakan.
-   Nama bucket R2 yang sebenarnya dan binding yang digunakan.
-   Apakah pengguna sedang mengerjakan lingkungan development atau
    production.
-   Isi `wrangler.jsonc`/`wrangler.toml` dan file terkait yang sudah
    ada, jika perlu ditinjau.

Jangan meminta token, password, atau secret kepada pengguna. Jika perlu
memeriksa konfigurasi, minta pengguna menyamarkan nilai rahasia terlebih
dahulu.

------------------------------------------------------------------------

## 10. Instruksi Pembuka untuk Chat Baru

Gunakan pesan penghubung berikut untuk memulai chat baru. Sertakan
dokumen `PROJECT_CONTEXT.md` sebagai lampiran atau tempelkan isinya jika
integrasi file tidak tersedia.

**Pesan penghubung:**

Saya melanjutkan proyek **Sistem Digital Terpadu MTs Yatabu** dari chat
sebelumnya. Jadikan file `PROJECT_CONTEXT.md` sebagai pedoman utama dan
sumber konteks proyek.

Kondisi penting: - Saya menggunakan **Claude.ai Free melalui browser**
dan **GitHub Private melalui GitHub Web**. - Arsitektur yang dipilih:
GitHub Private + Cloudflare Workers + Cloudflare D1 + Cloudflare R2. -
Proyek mencakup migrasi sistem TTE QR/verifikasi dokumen dari Google
Apps Script dan pengembangan portal digital madrasah. - Posisi
pengerjaan sekarang adalah **Tahap 5 --- Membuat database D1 dan
penyimpanan R2**. - Jangan mengulang perancangan dari awal dan jangan
langsung melompat ke tahap 6. - Lanjutkan secara bertahap dari kondisi
repository dan Cloudflare yang benar-benar ada. - Berikan instruksi yang
cocok untuk pemula, dengan penjelasan jelas apakah langkah dilakukan di
Claude, GitHub, atau dashboard Cloudflare. - Jangan mengklaim telah
membuat atau mengubah resource/file jika saya belum menjalankannya. -
Jangan meminta atau menampilkan secret, token, password, atau
credential. - Sebelum mengubah file, periksa struktur dan isi file yang
sudah ada agar tidak menimpa pekerjaan sebelumnya.

**Tugas pertama Anda:** lanjutkan Tahap 5. Mulailah dengan menjelaskan
tujuan tahap ini dan memeriksa konfigurasi Worker yang sudah ada,
khususnya `wrangler.jsonc` atau `wrangler.toml`, `package.json`, dan
file entry point Worker. Setelah itu pandu saya membuat D1, migration
SQL, bucket R2, binding, dan pengujian dasar satu per satu. Jangan
lanjut ke tahap berikutnya sebelum pengujian tahap 5 berhasil.

Jika saya belum memberikan isi file konfigurasi, minta saya menempelkan
isi file yang relevan (hapus/samarkan semua nilai rahasia terlebih
dahulu). Setelah setiap langkah, tunggu hasil dari saya sebelum
melanjutkan.

------------------------------------------------------------------------

## 11. Catatan Pemeliharaan Dokumen

Setiap kali ada perubahan keputusan atau progres: - Perbarui bagian
arsitektur jika teknologi/binding berubah. - Perbarui struktur folder
berdasarkan repository aktual. - Catat nama resource Cloudflare yang
benar-benar dibuat. - Tandai status tahap hanya berdasarkan hasil yang
sudah diuji. - Catat keputusan penting dan alasan perubahan. - Jangan
menyimpan credential atau secret di dokumen ini.
