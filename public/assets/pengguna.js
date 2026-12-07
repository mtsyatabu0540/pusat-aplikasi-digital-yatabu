// Halaman pengguna: daftar petugas dan (khusus Super Admin) tambah, ubah peran, dan aktifkan atau nonaktifkan.
// Semua data dari server dimasukkan sebagai teks (tanpa innerHTML). Pembatasan sebenarnya dilakukan server:
// bagian yang disembunyikan di sini tetap ditolak server bagi peran yang tidak berhak.
(function () {
  'use strict';

  const PERAN = [['SUPER_ADMIN', 'Super Admin'], ['ADMIN', 'Admin'], ['OPERATOR', 'Operator'], ['VIEWER', 'Viewer']];
  const LABEL = Object.fromEntries(PERAN);
  let sesi = null;

  function tampilkanPesan(teks, galat) {
    const e = document.getElementById('pesan-pengguna');
    if (!e) { return; }
    e.textContent = teks || '';
    e.hidden = !teks;
    e.classList.toggle('catatan-galat', Boolean(galat));
  }

  function pesanGalat(hasil) {
    const rincian = Array.isArray(hasil.rincian) ? hasil.rincian.map(function (r) { return r.pesan; }).join(' ') : '';
    const ref = hasil.ref ? ' (kode rujukan ' + hasil.ref + ')' : '';
    return (hasil.pesan || 'Terjadi kesalahan.') + (rincian ? ' ' + rincian : '') + ref;
  }

  function sel(teks, kelas) {
    return globalThis.Yatabu.el('td', { teks: teks, class: kelas || null });
  }

  function pilihanPeran(pengguna, boleh) {
    const el = globalThis.Yatabu.el;
    if (!boleh) { return el('td', { teks: LABEL[pengguna.peran] || pengguna.peran }); }
    const pilih = el('select', { 'aria-label': 'Peran ' + pengguna.nama }, PERAN.map(function (p) {
      return el('option', { value: p[0], teks: p[1], selected: p[0] === pengguna.peran });
    }));
    pilih.value = pengguna.peran;
    pilih.addEventListener('change', async function () {
      pilih.disabled = true;
      const hasil = await globalThis.Yatabu.panggilAdmin('pengguna.ubah', { id: pengguna.id, peran: pilih.value });
      if (!hasil.ok) { tampilkanPesan(pesanGalat(hasil), true); } else { tampilkanPesan('Peran ' + hasil.data.nama + ' diubah menjadi ' + (LABEL[hasil.data.peran] || hasil.data.peran) + '.'); }
      await muat();
    });
    return el('td', {}, [pilih]);
  }

  function tombolStatus(pengguna, boleh) {
    const el = globalThis.Yatabu.el;
    const label = pengguna.aktif ? 'Aktif' : 'Nonaktif';
    if (!boleh) { return el('td', {}, [el('span', { class: 'badge', teks: label })]); }
    const tombol = el('button', { type: 'button', class: 'tombol tombol-garis-gelap tombol-kecil', teks: pengguna.aktif ? 'Nonaktifkan' : 'Aktifkan', 'aria-label': (pengguna.aktif ? 'Nonaktifkan ' : 'Aktifkan ') + pengguna.nama });
    tombol.addEventListener('click', async function () {
      tombol.disabled = true;
      const hasil = await globalThis.Yatabu.panggilAdmin('pengguna.ubah', { id: pengguna.id, aktif: !pengguna.aktif });
      if (!hasil.ok) { tampilkanPesan(pesanGalat(hasil), true); } else { tampilkanPesan(hasil.data.nama + ' sekarang ' + (hasil.data.aktif ? 'aktif' : 'nonaktif') + '.'); }
      await muat();
    });
    return el('td', {}, [el('span', { class: 'badge', teks: label }), ' ', tombol]);
  }

  function gambar(daftar, bisaKelola) {
    const el = globalThis.Yatabu.el;
    const badan = document.getElementById('badan-pengguna');
    while (badan.firstChild) { badan.removeChild(badan.firstChild); }
    daftar.forEach(function (p) {
      const akunSendiri = sesi && p.email === sesi.email;
      const boleh = bisaKelola && !akunSendiri;
      badan.appendChild(el('tr', {}, [
        sel(akunSendiri ? p.nama + ' (Anda)' : p.nama),
        sel(p.email, 'mono'),
        pilihanPeran(p, boleh),
        tombolStatus(p, boleh),
        sel(globalThis.Yatabu.formatWaktu(p.loginTerakhir))
      ]));
    });
    const ket = document.getElementById('keterangan-daftar');
    if (ket) { ket.textContent = daftar.length + ' pengguna' + (bisaKelola ? '. Peran dan status akun Anda sendiri tidak dapat diubah dari sini.' : '. Anda hanya dapat melihat daftar ini.'); }
  }

  async function muat() {
    const Y = globalThis.Yatabu;
    const ket = document.getElementById('keterangan-daftar');
    const awal = await Y.panggilAdmin('sesi.saya');
    if (!awal.ok) { if (ket) { ket.textContent = awal.pesan || 'Tidak dapat memuat data.'; } return; }
    sesi = awal.data;
    const bisaKelola = sesi.izin.includes('pengguna.kelola');
    document.getElementById('kartu-tambah').hidden = !bisaKelola;
    const hasil = await Y.panggilAdmin('pengguna.daftar');
    if (!hasil.ok) {
      if (ket) { ket.textContent = hasil.kode === 'AKSES_DITOLAK' ? 'Peran Anda tidak diizinkan melihat daftar pengguna.' : (hasil.pesan || 'Tidak dapat memuat daftar.'); }
      return;
    }
    gambar(hasil.data.pengguna, bisaKelola);
  }

  async function tambah(e) {
    e.preventDefault();
    const Y = globalThis.Yatabu;
    const tombol = document.getElementById('tombol-tambah');
    const email = document.getElementById('isian-email');
    const nama = document.getElementById('isian-nama');
    const peran = document.getElementById('isian-peran');
    tombol.disabled = true;
    const hasil = await Y.panggilAdmin('pengguna.buat', { email: email.value.trim(), nama: nama.value.trim(), peran: peran.value });
    tombol.disabled = false;
    if (!hasil.ok) { tampilkanPesan(pesanGalat(hasil), true); return; }
    tampilkanPesan(hasil.data.nama + ' ditambahkan sebagai ' + (LABEL[hasil.data.peran] || hasil.data.peran) + '. Pastikan emailnya juga diizinkan di Cloudflare Access.');
    email.value = '';
    nama.value = '';
    await muat();
  }

  if (typeof document !== 'undefined') {
    const form = document.getElementById('form-tambah');
    if (form) { form.addEventListener('submit', tambah); }
    muat();
  }
})();
