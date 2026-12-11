// Daftar dokumen: pencarian, detail, riwayat versi, dan pengelolaan status (terbitkan draf, batalkan draf, revisi, cabut).
// Tombol yang tidak tersedia untuk peran pengguna disembunyikan, tetapi pembatasan yang sebenarnya dilakukan di server.
(function () {
  'use strict';

  var panggil = globalThis.Yatabu.panggilAdmin;
  var Q = globalThis.Yatabu.QrPdf;
  var $ = function (id) { return document.getElementById(id); };
  var LABEL_STATUS = { DRAFT: 'Draf', ACTIVE: 'Aktif', REVOKED: 'Dicabut', SUPERSEDED: 'Digantikan' };
  var UKURAN_HALAMAN = 20;

  var S = { izin: [], konfig: null, halaman: 1, totalHalaman: 1, dokumenId: null };

  function punya(izin) { return S.izin.indexOf(izin) !== -1; }
  function teksPesan(el, teks) { el.textContent = teks || ''; el.hidden = !teks; }
  function el(tag, teks, kelas) { var e = document.createElement(tag); if (teks !== undefined && teks !== null) { e.textContent = teks; } if (kelas) { e.className = kelas; } return e; }
  function tanggal(t) { return /^\d{4}-\d{2}-\d{2}/.test(t || '') ? t.slice(8, 10) + '-' + t.slice(5, 7) + '-' + t.slice(0, 4) : (t || '-'); }
  function waktu(t) { return /^\d{4}-\d{2}-\d{2}T/.test(t || '') ? tanggal(t) + ' ' + t.slice(11, 16) : '-'; }
  function ukuranTeks(b) { return b ? (b >= 1048576 ? (Math.round(b / 104857.6) / 10) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB') : '-'; }
  function lencana(status) { var s = el('span', LABEL_STATUS[status] || status, 'dk-status'); s.dataset.status = status; return s; }
  function urlVerifikasi(kode) { return ((S.konfig && S.konfig.urlDasar) || window.location.origin) + ((S.konfig && S.konfig.jalurVerifikasi) || '/verification?id=') + kode; }
  function namaAman(t) { return String(t || 'dokumen').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'dokumen'; }

  // ---------- Daftar ----------

  function payloadCari(halaman) {
    var p = { halaman: halaman, ukuran: UKURAN_HALAMAN };
    [['q', 'cari-q'], ['status', 'cari-status'], ['kategori', 'cari-kategori'], ['dari', 'cari-dari'], ['sampai', 'cari-sampai']].forEach(function (b) {
      var v = $(b[1]).value.trim(); if (v) { p[b[0]] = v; }
    });
    return p;
  }

  async function cari(halaman) {
    teksPesan($('pesan-halaman'), '');
    $('info-hasil').textContent = 'Memuat...';
    var r = await panggil('dokumen.cari', payloadCari(halaman));
    if (!r.ok) {
      $('info-hasil').textContent = '';
      var rinci = Array.isArray(r.rincian) && r.rincian.length ? ' ' + r.rincian.map(function (x) { return x.pesan; }).join(' ') : '';
      teksPesan($('pesan-halaman'), r.pesan + rinci);
      return;
    }
    var d = r.data;
    S.halaman = d.halaman; S.totalHalaman = d.totalHalaman;
    var tbody = $('isi-tabel');
    tbody.textContent = '';
    d.items.forEach(function (x) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', x.nomorSurat));
      tr.appendChild(el('td', x.perihal));
      tr.appendChild(el('td', x.kategori || '-'));
      tr.appendChild(el('td', tanggal(x.tanggalSurat)));
      var tdS = document.createElement('td'); tdS.appendChild(lencana(x.status)); tr.appendChild(tdS);
      tr.appendChild(el('td', x.versiTerkini === null ? '-' : String(x.versiTerkini)));
      var tdA = document.createElement('td');
      var b = el('button', 'Buka', 'tombol tombol-garis-gelap'); b.type = 'button';
      b.setAttribute('aria-label', 'Buka detail ' + x.nomorSurat);
      b.addEventListener('click', function () { bukaDetail(x.documentId); });
      tdA.appendChild(b); tr.appendChild(tdA);
      tbody.appendChild(tr);
    });
    $('info-hasil').textContent = d.total === 0 ? 'Tidak ada dokumen yang cocok.' : d.total + ' dokumen ditemukan.';
    $('info-halaman').textContent = 'Halaman ' + d.halaman + ' dari ' + d.totalHalaman;
    $('halaman-sebelum').disabled = d.halaman <= 1;
    $('halaman-berikut').disabled = d.halaman >= d.totalHalaman;
  }

  // ---------- Detail ----------

  function barisRincian(label, nilai) {
    var div = document.createElement('div');
    div.appendChild(el('dt', label));
    div.appendChild(el('dd', nilai === '' || nilai === null || nilai === undefined ? '-' : nilai));
    return div;
  }

  function tombolAksi(label, kelas, fn) {
    var b = el('button', label, 'tombol ' + kelas); b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }

  async function bukaDetail(documentId) {
    S.dokumenId = documentId;
    var dlg = $('dialog-detail');
    teksPesan($('detail-pesan'), '');
    if (!dlg.open) { dlg.showModal(); }
    var r = await panggil('dokumen.detail', { documentId: documentId });
    if (!r.ok) { teksPesan($('detail-pesan'), r.pesan); return; }
    var dok = r.data.dokumen, versi = r.data.versi;
    $('detail-judul').textContent = 'Dokumen ' + dok.nomorSurat;

    var dl = $('detail-rincian'); dl.textContent = '';
    var st = document.createElement('div'); st.appendChild(el('dt', 'Status')); var dd = document.createElement('dd'); dd.appendChild(lencana(dok.status)); st.appendChild(dd); dl.appendChild(st);
    [['ID dokumen', dok.documentId], ['Perihal', dok.perihal], ['Jenis surat', dok.kategori], ['Tanggal surat', tanggal(dok.tanggalSurat)],
      ['Penandatangan', dok.namaPenandatangan + ', ' + dok.jabatanPenandatangan],
      ['Penandatangan kedua', dok.namaPenandatangan2 ? dok.namaPenandatangan2 + ', ' + dok.jabatanPenandatangan2 : ''],
      ['Dibuat', waktu(dok.dibuat)], ['Diperbarui', waktu(dok.diperbarui)]
    ].forEach(function (b) { dl.appendChild(barisRincian(b[0], b[1])); });

    var tb = $('detail-versi'); tb.textContent = '';
    versi.forEach(function (v) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', String(v.versi)));
      var tdS = document.createElement('td'); tdS.appendChild(lencana(v.status)); tr.appendChild(tdS);
      tr.appendChild(el('td', v.kodeVerifikasi, 'dk-kode'));
      var tdW = document.createElement('td');
      tdW.appendChild(el('div', 'Dibuat ' + waktu(v.dibuat)));
      if (v.diaktifkan) { tdW.appendChild(el('div', 'Aktif ' + waktu(v.diaktifkan))); }
      if (v.digantikan) { tdW.appendChild(el('div', 'Digantikan ' + waktu(v.digantikan))); }
      if (v.dicabut) { tdW.appendChild(el('div', 'Dicabut ' + waktu(v.dicabut))); }
      if (v.alasanPerubahan) { tdW.appendChild(el('div', 'Alasan revisi: ' + v.alasanPerubahan, 'kecil')); }
      if (v.alasanPencabutan) { tdW.appendChild(el('div', 'Alasan pencabutan: ' + v.alasanPencabutan, 'kecil')); }
      tr.appendChild(tdW);
      var tdB = document.createElement('td');
      var dasar = '/api/admin/dokumen/' + encodeURIComponent(dok.documentId) + '/berkas/';
      if (v.punyaAsli) { var a1 = el('a', 'PDF asli (' + ukuranTeks(v.ukuranAsli) + ')'); a1.href = dasar + 'ASLI?versi=' + v.versi + '&unduh=true'; tdB.appendChild(a1); tdB.appendChild(document.createElement('br')); }
      if (v.punyaFinal) {
        var a2 = el('a', 'PDF final (' + ukuranTeks(v.ukuranFinal) + ')'); a2.href = dasar + 'FINAL?versi=' + v.versi + '&unduh=true'; tdB.appendChild(a2); tdB.appendChild(document.createElement('br'));
        tdB.appendChild(el('span', 'SHA-256 ' + String(v.sha256Final || '').slice(0, 16) + '…', 'kecil dk-kode'));
        tdB.lastChild.title = v.sha256Final || '';
      }
      if (v.status !== 'DRAFT') {
        var aksiQr = el('div', '', 'dk-aksi');
        aksiQr.appendChild(tombolAksi('QR SVG', 'tombol-garis-gelap', function () { unduhQr(v, dok, 'svg'); }));
        aksiQr.appendChild(tombolAksi('QR PNG', 'tombol-garis-gelap', function () { unduhQr(v, dok, 'png'); }));
        tdB.appendChild(aksiQr);
        var tv = el('a', 'Buka halaman verifikasi'); tv.href = '/verification?id=' + encodeURIComponent(v.kodeVerifikasi); tv.target = '_blank'; tv.rel = 'noopener'; tdB.appendChild(tv);
      }
      tr.appendChild(tdB);
      tb.appendChild(tr);
    });

    var aksi = $('detail-aksi'); aksi.textContent = '';
    var draf = versi.filter(function (v) { return v.status === 'DRAFT'; })[0];
    if (dok.status === 'ACTIVE' && !draf && punya('dokumen.revisi')) {
      var rev = el('a', 'Buat revisi', 'tombol tombol-hijau'); rev.href = '/dashboard/dokumen-baru?revisi=' + encodeURIComponent(dok.documentId); aksi.appendChild(rev);
    }
    if (dok.status === 'ACTIVE' && !draf && punya('dokumen.cabut')) {
      aksi.appendChild(tombolAksi('Cabut dokumen', 'tombol-garis-gelap', function () { bukaCabut(); }));
    }
    if (draf && draf.punyaAsli && draf.punyaFinal && punya('dokumen.terbitkan')) {
      aksi.appendChild(tombolAksi('Terbitkan draf', 'tombol-hijau', function () { terbitkanDraf(dok.documentId); }));
    }
    if (draf && punya('dokumen.batalkan')) {
      aksi.appendChild(tombolAksi('Batalkan draf', 'tombol-garis-gelap', function () { batalkanDraf(dok.documentId); }));
    }
    if (draf && !(draf.punyaAsli && draf.punyaFinal)) {
      aksi.appendChild(el('p', 'Draf ini belum memiliki PDF asli dan PDF final. Batalkan draf lalu buat ulang lewat Dokumen Baru.', 'kecil'));
    }
    aksi.appendChild(tombolAksi('Periksa konsistensi', 'tombol-garis-gelap', function () { periksaKonsistensi(dok.documentId); }));
    $('detail-periksa').textContent = '';
    $('detail-periksa-info').textContent = 'Belum dijalankan. Gunakan tombol "Periksa konsistensi" untuk memeriksa urutan versi, status, penyimpanan PDF, hash, dan halaman verifikasi publik.';
    muatAudit(dok.documentId);
  }

  async function periksaKonsistensi(documentId) {
    var info = $('detail-periksa-info'), ul = $('detail-periksa');
    ul.textContent = '';
    info.textContent = 'Memeriksa...';
    var r = await panggil('dokumen.periksa', { documentId: documentId });
    if (!r.ok) { info.textContent = r.pesan + (r.ref ? ' (kode rujukan ' + r.ref + ')' : ''); return; }
    info.textContent = (r.data.ok ? 'Semua pemeriksaan lolos.' : 'Ada pemeriksaan yang gagal. Jangan bagikan dokumen ini sebelum masalahnya diperiksa.') + ' (' + waktu(r.data.waktu) + ')';
    r.data.pemeriksaan.forEach(function (p) {
      var li = document.createElement('li');
      li.dataset.status = p.ok ? 'ok' : 'gagal';
      li.appendChild(el('span', p.ok ? 'Lolos' : 'Gagal', 'dk-lencana'));
      var isi = el('span', p.label);
      if (p.catatan) { isi.appendChild(el('span', p.catatan, 'dk-catatan')); }
      li.appendChild(isi);
      ul.appendChild(li);
    });
    muatAudit(documentId);
  }

  async function muatAudit(documentId) {
    var ul = $('detail-audit'); ul.textContent = '';
    var info = $('detail-audit-info');
    if (!punya('audit.lihat')) { info.textContent = 'Log aktivitas lengkap hanya tersedia untuk peran dengan izin audit. Riwayat versi di atas tersedia untuk semua petugas.'; return; }
    info.textContent = 'Memuat...';
    var r = await panggil('audit.daftar', { idEntitas: documentId, ukuran: 50 });
    if (!r.ok) { info.textContent = r.pesan; return; }
    info.textContent = r.data.items.length ? '' : 'Belum ada catatan aktivitas.';
    r.data.items.forEach(function (x) {
      var li = document.createElement('li');
      li.textContent = waktu(x.waktu) + ' | ' + x.aksi + ' | ' + (x.pelaku || '-') + (x.detail ? ' | ' + x.detail : '');
      ul.appendChild(li);
    });
  }

  async function unduhQr(v, dok, jenis) {
    try {
      var url = urlVerifikasi(v.kodeVerifikasi);
      var logo = null;
      try { logo = await Q.muatLogo(S.konfig && S.konfig.qr && S.konfig.qr.logoPersen); } catch (e) { logo = null; }
      var m = Q.buatMatriks(url, Q.koreksiUntuk(logo, (S.konfig && S.konfig.qr && S.konfig.qr.koreksi) || 'Q'));
      if (jenis === 'svg') { Q.unduhBlob(new Blob([Q.qrKeSvg(m, { label: v.kodeVerifikasi, logo: logo })], { type: 'image/svg+xml' }), 'QR-' + v.kodeVerifikasi + '.svg'); }
      else { Q.unduhBlob(await Q.kanvasKePng(Q.qrKeKanvas(m, { label: v.kodeVerifikasi, pxPerModul: 12, logo: logo })), 'QR-' + v.kodeVerifikasi + '.png'); }
    } catch (e) { teksPesan($('detail-pesan'), e.message); }
  }

  // ---------- Pengelolaan status ----------

  async function sesudahAksi(r, pesanSukses) {
    if (!r.ok) { teksPesan($('detail-pesan'), r.pesan + (r.ref ? ' (kode rujukan ' + r.ref + ')' : '')); return false; }
    teksPesan($('detail-pesan'), '');
    await cari(S.halaman);
    if (pesanSukses) { $('info-hasil').textContent = pesanSukses; }
    return true;
  }

  async function terbitkanDraf(id) {
    if (!window.confirm('Terbitkan draf ini? Versi aktif sebelumnya (bila ada) akan menjadi Digantikan.')) { return; }
    var r = await panggil('dokumen.terbitkan', { documentId: id });
    if (await sesudahAksi(r, 'Dokumen diterbitkan.')) { await bukaDetail(id); }
  }

  async function batalkanDraf(id) {
    if (!window.confirm('Batalkan draf ini? Berkas draf dihapus dan, bila ini versi pertama, nomor surat bebas kembali.')) { return; }
    var r = await panggil('dokumen.batalkanDraf', { documentId: id });
    if (!await sesudahAksi(r, 'Draf dibatalkan.')) { return; }
    if (r.data && r.data.dokumenDihapus) { $('dialog-detail').close(); } else { await bukaDetail(id); }
  }

  function bukaCabut() {
    $('alasan-cabut').value = ''; $('setuju-cabut').checked = false; teksPesan($('pesan-cabut'), '');
    $('dialog-cabut').showModal();
  }

  async function kirimCabut(e) {
    e.preventDefault();
    var alasan = $('alasan-cabut').value.trim().replace(/\s+/g, ' ');
    if (alasan.length < 10 || alasan.length > 500) { teksPesan($('pesan-cabut'), 'Alasan harus 10 sampai 500 karakter.'); return; }
    if (/[<>]/.test(alasan)) { teksPesan($('pesan-cabut'), 'Alasan tidak boleh memuat karakter < atau >.'); return; }
    if (!$('setuju-cabut').checked) { teksPesan($('pesan-cabut'), 'Centang pernyataan keyakinan terlebih dahulu.'); return; }
    var r = await panggil('dokumen.cabut', { documentId: S.dokumenId, alasan: alasan });
    if (!r.ok) { teksPesan($('pesan-cabut'), r.pesan); return; }
    $('dialog-cabut').close();
    await sesudahAksi(r, 'Dokumen dicabut.');
    await bukaDetail(S.dokumenId);
  }

  // ---------- Awal ----------

  async function mulai() {
    var sesi = await panggil('sesi.saya');
    if (!sesi.ok) { teksPesan($('pesan-halaman'), sesi.pesan); $('info-hasil').textContent = ''; return; }
    S.izin = sesi.data.izin || [];
    if (punya('pengguna.lihat')) { $('menu-pengguna').hidden = false; }
    if (punya('dokumen.buat')) { $('menu-dokumen-baru').hidden = false; $('aksi-atas').hidden = false; }
    var k = await panggil('dokumen.konfigurasi');
    if (k.ok) { S.konfig = k.data; }
    $('form-cari').addEventListener('submit', function (e) { e.preventDefault(); cari(1); });
    $('halaman-sebelum').addEventListener('click', function () { cari(S.halaman - 1); });
    $('halaman-berikut').addEventListener('click', function () { cari(S.halaman + 1); });
    $('tutup-detail').addEventListener('click', function () { $('dialog-detail').close(); });
    $('batal-cabut').addEventListener('click', function () { $('dialog-cabut').close(); });
    $('form-cabut').addEventListener('submit', kirimCabut);
    await cari(1);
  }

  document.addEventListener('DOMContentLoaded', mulai);
})();
