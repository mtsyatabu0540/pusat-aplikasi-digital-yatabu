// Dashboard petugas: status layanan (GET /api/health) dan data akun (aksi sesi.saya).
// Menyembunyikan menu yang tidak tersedia hanyalah kenyamanan. Pembatasan sebenarnya ada di server.
(function () {
  'use strict';

  const LABEL_PERAN = { SUPER_ADMIN: 'Super Admin', ADMIN: 'Admin', OPERATOR: 'Operator', VIEWER: 'Viewer' };

  function isi(id, teks, kode) {
    const e = document.getElementById(id);
    if (!e) { return; }
    e.textContent = teks;
    if (kode) { e.dataset.status = kode; }
  }

  async function muatLayanan() {
    const Y = globalThis.Yatabu;
    isi('nilai-layanan', 'Memeriksa...');
    const hasil = await Y.ambilHealth();
    const ringkas = Y.ringkasanLayanan(hasil);
    isi('nilai-layanan', ringkas.teks, ringkas.kode);
    const db = Y.bindingInfo(hasil, 'DB');
    const bucket = Y.bindingInfo(hasil, 'BUCKET');
    isi('nilai-db', db.teks, db.kode);
    isi('nilai-bucket', bucket.teks, bucket.kode);
    const data = hasil.json && hasil.json.data;
    isi('nilai-waktu', Y.formatWaktu(data && data.waktuServer));
  }

  async function muatAkun() {
    const Y = globalThis.Yatabu;
    const pesan = document.getElementById('pesan-akun');
    const hasil = await Y.panggilAdmin('sesi.saya');
    if (!hasil.ok) {
      if (pesan) { pesan.textContent = hasil.pesan || 'Tidak dapat memuat data akun.'; pesan.hidden = false; }
      return;
    }
    if (pesan) { pesan.hidden = true; }
    const d = hasil.data;
    isi('nilai-akun-nama', d.nama);
    isi('nilai-akun-email', d.email);
    isi('nilai-akun-peran', LABEL_PERAN[d.peran] || d.peran);
    isi('nilai-akun-login', Y.formatWaktu(d.loginTerakhir));
    const menuPengguna = document.getElementById('menu-pengguna');
    if (menuPengguna) { menuPengguna.hidden = !(d.izin || []).includes('pengguna.lihat'); }
  }

  async function keluar() {
    const tombol = document.getElementById('tombol-keluar');
    if (tombol) { tombol.disabled = true; }
    const hasil = await globalThis.Yatabu.panggilAdmin('sesi.keluar');
    // Alamat keluar hanya dipakai bila berasal dari server dan berupa alamat dalam situs ini.
    const tujuan = hasil.ok && hasil.data && typeof hasil.data.urlKeluar === 'string' && hasil.data.urlKeluar.startsWith('/cdn-cgi/access/')
      ? hasil.data.urlKeluar
      : '/cdn-cgi/access/logout';
    globalThis.location.assign(tujuan);
  }

  if (typeof document !== 'undefined') {
    const tombolUlang = document.getElementById('muat-ulang');
    if (tombolUlang) { tombolUlang.addEventListener('click', muatLayanan); }
    const tombolKeluar = document.getElementById('tombol-keluar');
    if (tombolKeluar) { tombolKeluar.addEventListener('click', keluar); }
    muatLayanan();
    muatAkun();
  }
})();
