// Dashboard dasar: menampilkan status layanan dari GET /api/health. Belum memuat data apa pun dari database.
(function () {
  'use strict';

  function isi(id, teks, kode) {
    const e = document.getElementById(id);
    if (!e) { return; }
    e.textContent = teks;
    if (kode) { e.dataset.status = kode; }
  }

  async function muat() {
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

  if (typeof document !== 'undefined') {
    const tombol = document.getElementById('muat-ulang');
    if (tombol) { tombol.addEventListener('click', muat); }
    muat();
  }
})();
