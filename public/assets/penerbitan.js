// Formulir penerbitan dokumen. Dua metode:
//   Metode A: QR di dalam PDF (halaman tertentu atau halaman verifikasi tambahan), sistem membuat PDF final.
//   Metode B: QR terpisah; PDF tidak diubah, QR diunduh sebagai PNG/SVG, plus lembar informasi verifikasi.
// Urutan yang tidak boleh diubah: (1) draf dibuat di server dan memberi ID verifikasi, (2) QR dibuat dan ditempel ke PDF,
// (3) PDF final dan QR diperiksa, (4) SHA-256 dihitung dari byte PDF final, (5) unggah, (6) terbitkan, (7) pemeriksaan akhir.
(function () {
  'use strict';

  var Q = globalThis.Yatabu.QrPdf;
  var panggil = globalThis.Yatabu.panggilAdmin;
  var $ = function (id) { return document.getElementById(id); };

  var BIDANG = ['nomorSurat', 'kategori', 'perihal', 'tanggalSurat', 'namaPenandatangan', 'jabatanPenandatangan', 'namaPenandatangan2', 'jabatanPenandatangan2', 'alasanRevisi'];
  var DAFTAR_BIDANG = { kategori: 'kategori', namaPenandatangan: 'namaPenandatangan1', jabatanPenandatangan: 'jabatanPenandatangan1' };
  // Nilai awal Penandatangan 1 pada dokumen baru (tetap dapat diubah). Revisi memakai data dokumen yang direvisi.
  var BAWAAN_PENANDATANGAN = { nama: 'Muhammad, S.Pd.', jabatan: 'Kepala Madrasah' };
  var POLA_NOMOR = /^[A-Za-z0-9/.\-_ ,()#&:]+$/;
  var ALFABET_KODE = '[A-HJ-NP-Z2-9]';
  // ID contoh untuk pratinjau. Angka 0 tidak ada di alfabet kode asli, sehingga ID ini tidak pernah bisa menjadi ID sungguhan.
  var KODE_PRATINJAU = 'YTB-0000-0000-0000';
  var MODUL_MM_BAIK = 0.6;   // di atas ini aman untuk cetak biasa
  var MODUL_MM_MINIMUM = 0.4; // di bawah ini QR sulit dipindai kamera ponsel
  var LANGKAH_PROGRES = ['Membuat draf dokumen', 'Membuat QR Code dan PDF final', 'Memeriksa PDF final dan membaca QR', 'Menghitung SHA-256', 'Mengunggah PDF asli', 'Mengunggah PDF final', 'Menerbitkan dokumen', 'Memeriksa penyimpanan, status, dan halaman verifikasi publik'];

  var S = {
    konfig: null, izin: [], revisi: null,
    bytesAsli: null, namaBerkas: '', pdf: null, jumlahHalaman: 0, lebarPt: 0, tinggiPt: 0, lebarCss: 0, pos: null,
    sedangJalan: false, hasil: null, tokenGambar: 0, pratinjauOk: false, logo: null
  };

  // ---------- Pembantu tampilan ----------

  function teksPesan(el, teks) { el.textContent = teks || ''; el.hidden = !teks; }
  function ke(n) {
    for (var i = 1; i <= 4; i++) { $('langkah-' + i).hidden = i !== n; }
    var li = $('penunjuk-langkah').children;
    for (var j = 0; j < li.length; j++) { if (j + 1 === n) { li[j].setAttribute('aria-current', 'step'); } else { li[j].removeAttribute('aria-current'); } }
    window.scrollTo(0, 0);
    var judul = $('judul-' + n); if (judul) { judul.focus(); }
  }
  function isiDaftar(idDatalist, daftar) {
    var dl = $(idDatalist);
    dl.textContent = '';
    (daftar || []).forEach(function (t) { var o = document.createElement('option'); o.value = t; dl.appendChild(o); });
  }
  function galatApi(r) {
    var e = new Error(r.pesan || 'Terjadi kesalahan.');
    e.kode = r.kode; e.rincian = r.rincian; e.ref = r.ref;
    return e;
  }
  function pesanLengkap(e) { return (e && e.message ? e.message : 'Terjadi kesalahan.') + (e && e.ref ? ' (kode rujukan ' + e.ref + ')' : ''); }
  function metodeA() { return document.querySelector('input[name="metode"]:checked').value === 'A'; }
  /** 'halaman' | 'tambahan' (Metode A) atau 'terpisah' (Metode B). */
  function nilaiMetode() { return metodeA() ? document.querySelector('input[name="lokasi"]:checked').value : 'terpisah'; }
  function labelAktif() { return $('tampil-label').checked; }
  /** Logo yang dipakai (objek logo) atau null bila tidak dipilih atau gagal dimuat. */
  function logoDipakai() { return S.logo && $('tampil-logo').checked ? S.logo : null; }
  function koreksiQr() { return Q.koreksiUntuk(logoDipakai(), S.konfig.qr.koreksi); }
  function ukuranMm() { return Number($('ukuran-qr').value); }
  function blok() { return Q.ukuranBlok(ukuranMm(), labelAktif()); }
  function formatTanggal(t) { return /^\d{4}-\d{2}-\d{2}$/.test(t || '') ? t.slice(8, 10) + '-' + t.slice(5, 7) + '-' + t.slice(0, 4) : (t || ''); }
  /** Tanggal hari ini menurut Asia/Jakarta, format dd-MM-yyyy (bukan zona waktu perangkat). */
  function hariIniJakarta() {
    var bagian = {};
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', day: '2-digit', month: '2-digit', year: 'numeric' })
      .formatToParts(new Date()).forEach(function (b) { bagian[b.type] = b.value; });
    return bagian.day + '-' + bagian.month + '-' + bagian.year;
  }
  /** Mengisi <select>; bila nilai tidak ada di opsi (mis. data revisi lama), opsinya ditambahkan agar data tidak hilang. */
  function setPilihan(select, nilai) {
    var v = nilai || '';
    var ada = Array.prototype.some.call(select.options, function (o) { return o.value === v; });
    if (!ada) { var o = document.createElement('option'); o.value = v; o.textContent = v; select.appendChild(o); }
    select.value = v;
  }
  function ukuranTeks(b) { return b >= 1048576 ? (Math.round(b / 104857.6) / 10) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
  function namaAman(t) { return String(t || 'dokumen').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'dokumen'; }
  function escapeRegex(t) { return String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  /** Menampilkan daftar pemeriksaan. item: { status: 'ok' | 'peringatan' | 'gagal', teks, catatan }. */
  function tampilDaftar(ul, items) {
    ul.textContent = '';
    items.forEach(function (it) {
      var li = document.createElement('li');
      li.dataset.status = it.status;
      var lencana = document.createElement('span'); lencana.className = 'dk-lencana';
      lencana.textContent = { ok: 'Lolos', peringatan: 'Perhatian', gagal: 'Gagal' }[it.status];
      var isi = document.createElement('span'); isi.textContent = it.teks;
      if (it.catatan) { var c = document.createElement('span'); c.className = 'dk-catatan'; c.textContent = it.catatan; isi.appendChild(c); }
      li.appendChild(lencana); li.appendChild(isi);
      ul.appendChild(li);
    });
  }

  // ---------- Alamat QR ----------

  function urlDasar() { return S.konfig.urlDasar || window.location.origin; }
  function urlQrUntuk(kode) { return urlDasar() + S.konfig.jalurVerifikasi + kode; }
  /** QR hanya boleh memuat alamat verifikasi resmi dengan ID acak: tanpa nomor surat, nama, atau data lain. */
  function urlQrSah(url, pratinjau) {
    var kode = ALFABET_KODE + '{4}-' + ALFABET_KODE + '{4}-' + ALFABET_KODE + '{4}';
    var pola = new RegExp('^' + escapeRegex(urlDasar() + S.konfig.jalurVerifikasi) + '(YTB-' + kode + (pratinjau ? '|' + escapeRegex(KODE_PRATINJAU) : '') + ')$');
    return pola.test(url);
  }

  // ---------- Data surat ----------

  function ambilData() {
    var d = {};
    BIDANG.forEach(function (k) { var el = $(k); if (el) { d[k] = el.value.trim().replace(/\s+/g, ' '); } });
    return d;
  }

  function tanggalSah(t) {
    var m, y, mo, d;
    if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(t))) { d = +m[1]; mo = +m[2]; y = +m[3]; }
    else { return false; }
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d || y < 2000) { return false; }
    return dt.getTime() <= Date.now() + 366 * 86400000;
  }

  function cocokDaftar(nilai, daftar) {
    var k = nilai.toLowerCase();
    for (var i = 0; i < daftar.length; i++) { if (daftar[i].toLowerCase() === k) { return daftar[i]; } }
    return null;
  }

  /** Pemeriksaan awal di browser agar kesalahan ketahuan sebelum draf dibuat. Server tetap memeriksa ulang. */
  function validasiData(d) {
    var g = {};
    if (!S.revisi) {
      if (d.nomorSurat.length < 3) { g.nomorSurat = 'Nomor surat minimal 3 karakter.'; }
      else if (!POLA_NOMOR.test(d.nomorSurat)) { g.nomorSurat = 'Nomor surat hanya boleh huruf, angka, dan / . - _ , ( ) # & :'; }
    }
    if (d.perihal.length < 3) { g.perihal = 'Perihal minimal 3 karakter.'; }
    if (!tanggalSah(d.tanggalSurat)) { g.tanggalSurat = 'Tanggal harus dd-MM-yyyy, ada di kalender, tahun 2000 atau lebih, dan tidak lebih dari setahun ke depan.'; }
    if (!d.namaPenandatangan) { g.namaPenandatangan = 'Nama penandatangan wajib diisi.'; }
    if (!d.jabatanPenandatangan) { g.jabatanPenandatangan = 'Jabatan penandatangan wajib diisi.'; }
    ['perihal', 'kategori', 'namaPenandatangan', 'jabatanPenandatangan', 'namaPenandatangan2', 'jabatanPenandatangan2'].forEach(function (k) {
      if (/[<>]/.test(d[k] || '')) { g[k] = 'Tidak boleh memuat karakter < atau >.'; }
    });
    Object.keys(DAFTAR_BIDANG).forEach(function (k) {
      var daftar = (S.konfig.pilihan[DAFTAR_BIDANG[k]]) || [];
      if (d[k] && daftar.length && !g[k]) {
        var cocok = cocokDaftar(d[k], daftar);
        if (!cocok) { g[k] = 'Pilih dari daftar yang tersedia.'; } else { d[k] = cocok; }
      }
    });
    if (Boolean(d.namaPenandatangan2) !== Boolean(d.jabatanPenandatangan2)) { g.namaPenandatangan2 = 'Penandatangan kedua dan jabatannya harus diisi berpasangan.'; }
    else if (d.namaPenandatangan2 && d.namaPenandatangan2.toLowerCase() === d.namaPenandatangan.toLowerCase()) { g.namaPenandatangan2 = 'Penandatangan kedua tidak boleh sama dengan yang pertama.'; }
    if (S.revisi && (d.alasanRevisi.length < 10 || d.alasanRevisi.length > 500)) { g.alasanRevisi = 'Alasan revisi 10 sampai 500 karakter.'; }
    return g;
  }

  function tampilkanGalatBidang(g) {
    var pertama = null;
    BIDANG.forEach(function (k) {
      var gal = $('galat-' + k), el = $(k);
      if (!gal || !el) { return; }
      gal.textContent = g[k] || '';
      if (g[k]) { el.setAttribute('aria-invalid', 'true'); if (!pertama) { pertama = el; } } else { el.removeAttribute('aria-invalid'); }
    });
    if (pertama) { pertama.focus(); }
  }

  // ---------- PDF dan penentuan posisi ----------

  async function gambarPenempatan() {
    var area = $('area-pratinjau');
    if (!S.pdf || nilaiMetode() !== 'halaman') { area.hidden = true; return; }
    var token = ++S.tokenGambar;
    area.hidden = false;
    var nomor = Math.min(Math.max(parseInt($('nomor-halaman').value, 10) || S.jumlahHalaman, 1), S.jumlahHalaman);
    var lebarCss = Math.max(240, Math.min(560, area.clientWidth || 560));
    try {
      var ukuran = await Q.gambarHalaman(S.pdf, nomor, $('kanvas-pratinjau'), lebarCss);
      if (token !== S.tokenGambar) { return; }
      S.lebarPt = ukuran.lebarPt; S.tinggiPt = ukuran.tinggiPt; S.lebarCss = lebarCss;
      terapkanPreset();
      perbaruiKotak();
    } catch (e) {
      teksPesan($('pesan-langkah2'), 'Halaman PDF gagal ditampilkan: ' + pesanLengkap(e));
    }
  }

  function terapkanPreset() {
    var preset = $('preset-posisi').value;
    if (preset === 'BEBAS' || !S.lebarPt) { return; }
    S.pos = Q.posisiPreset(preset, S.lebarPt, S.tinggiPt, blok(), S.konfig.qr.marginMm);
  }

  function perbaruiKotak() {
    var kotak = $('kotak-qr');
    if (!S.pos || !S.lebarPt) { return; }
    var skala = S.lebarCss / S.lebarPt;
    var b = blok();
    S.pos = Q.jepit(S.pos[0], S.pos[1], S.lebarPt, S.tinggiPt, b);
    kotak.style.left = (S.pos[0] * skala) + 'px';
    kotak.style.top = (S.pos[1] * skala) + 'px';
    kotak.style.width = (b.lebar * skala) + 'px';
    kotak.style.height = (b.tinggi * skala) + 'px';
  }

  function pasangSeret() {
    var kotak = $('kotak-qr'), kanvas = $('kanvas-pratinjau');
    var seret = null;
    kotak.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      kotak.setPointerCapture(e.pointerId);
      var r = kotak.getBoundingClientRect();
      seret = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    });
    kotak.addEventListener('pointermove', function (e) {
      if (!seret) { return; }
      var r = kanvas.getBoundingClientRect();
      var skala = S.lebarCss / S.lebarPt;
      S.pos = [(e.clientX - r.left - seret.dx) / skala, (e.clientY - r.top - seret.dy) / skala];
      $('preset-posisi').value = 'BEBAS';
      perbaruiKotak();
    });
    function lepas() { seret = null; }
    kotak.addEventListener('pointerup', lepas);
    kotak.addEventListener('pointercancel', lepas);
    kotak.addEventListener('keydown', function (e) {
      var langkah = e.shiftKey ? 10 : 2;
      var d = { ArrowLeft: [-langkah, 0], ArrowRight: [langkah, 0], ArrowUp: [0, -langkah], ArrowDown: [0, langkah] }[e.key];
      if (!d || !S.pos) { return; }
      e.preventDefault();
      S.pos = [S.pos[0] + d[0], S.pos[1] + d[1]];
      $('preset-posisi').value = 'BEBAS';
      perbaruiKotak();
    });
  }

  function aturTampilanOpsi() {
    var a = metodeA();
    $('opsi-a').hidden = !a;
    $('opsi-b').hidden = a;
    var lokasiHalaman = nilaiMetode() === 'halaman';
    $('opsi-halaman').hidden = !lokasiHalaman;
    $('opsi-posisi').hidden = !lokasiHalaman;
    gambarPenempatan();
  }

  async function pilihBerkas() {
    var input = $('berkas-pdf');
    teksPesan($('pesan-langkah2'), '');
    $('galat-berkas').textContent = '';
    $('info-berkas').textContent = '';
    S.bytesAsli = null; S.pdf = null; S.jumlahHalaman = 0; S.pos = null;
    $('area-pratinjau').hidden = true;
    var f = input.files && input.files[0];
    if (!f) { return; }
    try {
      var bytes = new Uint8Array(await f.arrayBuffer());
      var galat = Q.periksaPdfDasar(bytes, S.konfig.batas.asliByte);
      if (galat) { $('galat-berkas').textContent = galat; input.value = ''; return; }
      var pdf = await Q.bukaPdf(bytes);
      S.bytesAsli = bytes; S.namaBerkas = f.name; S.pdf = pdf; S.jumlahHalaman = pdf.numPages;
      $('nomor-halaman').max = String(pdf.numPages);
      $('nomor-halaman').value = String(pdf.numPages);
      $('info-berkas').textContent = f.name + ' (' + ukuranTeks(bytes.byteLength) + ', ' + pdf.numPages + ' halaman)';
      await gambarPenempatan();
    } catch (e) {
      $('galat-berkas').textContent = pesanLengkap(e);
      input.value = '';
    }
  }

  // ---------- Pratinjau dan pemeriksaan sebelum terbit ----------

  /** Opsi penempelan QR. Dipakai sama persis oleh pratinjau (ID contoh) dan PDF final (ID asli) agar hasilnya identik. */
  function opsiPenempelan(url, kode, perihal) {
    var o = { url: url, koreksi: S.konfig.qr.koreksi, logo: logoDipakai(), mode: nilaiMetode(), halaman: Number($('nomor-halaman').value), ukuranMm: ukuranMm(), label: labelAktif() ? kode : '', judul: perihal, kode: kode, marginMm: S.konfig.qr.marginMm };
    if (o.mode === 'halaman') {
      if ($('preset-posisi').value === 'BEBAS' && S.pos) { o.x = S.pos[0]; o.y = S.pos[1]; } else { o.preset = $('preset-posisi').value; }
    }
    return o;
  }

  function perbaruiTombolTerbit() {
    $('tombol-terbitkan').disabled = !($('setuju').checked && S.pratinjauOk) || S.sedangJalan;
  }

  async function buatPratinjau() {
    var token = ++S.tokenGambar;
    S.pratinjauOk = false;
    perbaruiTombolTerbit();
    var hasil = [];
    var statusEl = $('status-pratinjau');
    statusEl.textContent = 'Membuat pratinjau...';
    var a = metodeA();
    $('pratinjau-a').hidden = !a;
    $('pratinjau-b').hidden = a;
    tampilDaftar($('daftar-periksa-awal'), []);
    var d = ambilData();
    var urlUji = urlQrUntuk(KODE_PRATINJAU);
    try {
      hasil.push({ status: 'ok', teks: 'PDF valid dan dapat dibuka', catatan: S.jumlahHalaman + ' halaman, ' + ukuranTeks(S.bytesAsli.byteLength) });
      var matriks = Q.buatMatriks(urlUji, koreksiQr());
      var qrSah = urlQrSah(urlUji, true);
      hasil.push({
        status: qrSah ? (S.konfig.urlDasar ? 'ok' : 'peringatan') : 'gagal',
        teks: 'QR hanya memuat alamat verifikasi resmi dan ID acak (tanpa data surat)',
        catatan: qrSah ? (S.konfig.urlDasar ? '' : 'Alamat dasar resmi (PUBLIC_BASE_URL) belum diatur; QR memakai ' + window.location.origin + '.') : 'Isi QR tidak sesuai format alamat verifikasi resmi.'
      });

      hasil.push(logoDipakai()
        ? { status: 'ok', teks: 'Logo MTs Yatabu di tengah QR dengan koreksi galat tertinggi (H)', catatan: 'Logo menutupi sekitar ' + Math.round(Math.pow(Q.kotakLogo(matriks.n, logoDipakai().persen).modul / matriks.n, 2) * 1000) / 10 + '% luas QR.' }
        : { status: 'ok', teks: 'QR tanpa logo', catatan: 'Koreksi galat ' + koreksiQr() + '.' });
      if (a) {
        var opsi = opsiPenempelan(urlUji, KODE_PRATINJAU, d.perihal);
        var r = await Q.sisipkanQr(S.bytesAsli, opsi);
        var pdfHasil = await Q.bukaPdf(r.bytes);
        try {
          var harapan = S.jumlahHalaman + (opsi.mode === 'tambahan' ? 1 : 0);
          hasil.push({ status: pdfHasil.numPages === harapan ? 'ok' : 'gagal', teks: 'PDF hasil penempelan QR dapat diproses dan tidak rusak', catatan: pdfHasil.numPages + ' halaman (seharusnya ' + harapan + ')' });
          if (token !== S.tokenGambar) { return; }
          await Q.gambarHalaman(pdfHasil, r.info.indeksHalaman + 1, $('kanvas-hasil'), Math.max(240, Math.min(560, $('pratinjau-a').clientWidth || 560)));
        } finally { await pdfHasil.destroy(); }
        var terbaca = await Q.ujiBacaQr(r.bytes, r.info, urlUji);
        hasil.push({ status: terbaca ? 'ok' : 'gagal', teks: 'QR dapat dibaca dari hasil pratinjau', catatan: terbaca ? '' : 'Perbesar QR atau pindahkan ke area yang bersih (tanpa gambar atau tulisan).' });
        var mm = Q.modulMm(ukuranMm(), matriks.n);
        hasil.push({
          status: mm >= MODUL_MM_BAIK ? 'ok' : (mm >= MODUL_MM_MINIMUM ? 'peringatan' : 'gagal'),
          teks: 'Ukuran QR layak cetak dan mudah dipindai kamera ponsel',
          catatan: 'QR ' + ukuranMm() + ' mm, satu titik QR ' + (Math.round(mm * 100) / 100) + ' mm.' + (mm >= MODUL_MM_BAIK ? '' : (mm >= MODUL_MM_MINIMUM ? ' Cukup, tetapi perbesar bila akan dicetak kecil atau pada kertas buram.' : ' Terlalu kecil; perbesar ukuran QR.'))
        });
      } else {
        var kv = Q.qrKeKanvas(matriks, { label: labelAktif() ? KODE_PRATINJAU : '', pxPerModul: 6, logo: logoDipakai() });
        var kt = $('kanvas-qr-b');
        kt.width = kv.width; kt.height = kv.height;
        kt.getContext('2d').drawImage(kv, 0, 0);
        kt.style.width = Math.min(kv.width, 260) + 'px'; kt.style.height = Math.round(kv.height * Math.min(kv.width, 260) / kv.width) + 'px';
        hasil.push({ status: 'ok', teks: 'PDF tidak diubah dan disimpan apa adanya', catatan: 'PDF asli dan PDF final identik.' });
        var tb = Q.bacaKanvas(Q.qrKeKanvas(matriks, { label: labelAktif() ? KODE_PRATINJAU : '', pxPerModul: 8, logo: logoDipakai() })) === urlUji;
        hasil.push({ status: tb ? 'ok' : 'gagal', teks: 'Gambar QR dapat dibaca', catatan: tb ? 'PNG dibuat 12 piksel per titik sehingga tajam saat dicetak.' : 'Gambar QR tidak terbaca; coba lagi.' });
      }
    } catch (e) {
      hasil.push({ status: 'gagal', teks: 'Pratinjau tidak dapat dibuat', catatan: pesanLengkap(e) });
    }
    if (token !== S.tokenGambar) { return; }
    tampilDaftar($('daftar-periksa-awal'), hasil);
    S.pratinjauOk = hasil.every(function (h) { return h.status !== 'gagal'; });
    statusEl.textContent = S.pratinjauOk ? 'Pratinjau siap. Periksa gambar dan hasil pemeriksaan di bawah.' : 'Ada pemeriksaan yang gagal. Kembali ke langkah sebelumnya untuk memperbaikinya.';
    perbaruiTombolTerbit();
  }

  // ---------- Ringkasan ----------

  function barisRingkasan(label, nilai) {
    var div = document.createElement('div');
    var dt = document.createElement('dt'); dt.textContent = label;
    var dd = document.createElement('dd'); dd.textContent = nilai || '-';
    div.appendChild(dt); div.appendChild(dd);
    return div;
  }

  async function tampilkanRingkasan() {
    var d = ambilData();
    var dl = $('ringkasan');
    dl.textContent = '';
    var metode = { halaman: 'Metode A: QR di dalam halaman ' + $('nomor-halaman').value + ' PDF', tambahan: 'Metode A: halaman verifikasi tambahan di akhir PDF', terpisah: 'Metode B: QR terpisah (PDF tidak diubah)' }[nilaiMetode()];
    var hashAsli = await Q.sha256Hex(S.bytesAsli);
    [
      ['Nomor surat', d.nomorSurat], ['Jenis surat', d.kategori], ['Perihal', d.perihal], ['Tanggal surat', formatTanggal(d.tanggalSurat) || d.tanggalSurat],
      ['Penandatangan', d.namaPenandatangan + ', ' + d.jabatanPenandatangan],
      ['Penandatangan kedua', d.namaPenandatangan2 ? d.namaPenandatangan2 + ', ' + d.jabatanPenandatangan2 : ''],
      ['Alasan revisi', S.revisi ? d.alasanRevisi : ''],
      ['Berkas', S.namaBerkas + ' (' + ukuranTeks(S.bytesAsli.byteLength) + ')'],
      ['SHA-256 PDF asli', hashAsli], ['Metode', metode]
    ].forEach(function (b) { if (b[1] !== '' || b[0] === 'Jenis surat') { dl.appendChild(barisRingkasan(b[0], b[1])); } });
  }

  // ---------- Penerbitan ----------

  function siapkanProgres() {
    var ol = $('daftar-progres');
    ol.textContent = '';
    LANGKAH_PROGRES.forEach(function (t) {
      var li = document.createElement('li');
      li.dataset.status = 'menunggu';
      var tanda = document.createElement('span'); tanda.className = 'dk-tanda'; tanda.textContent = '○';
      var isi = document.createElement('span'); isi.textContent = t;
      li.appendChild(tanda); li.appendChild(isi);
      ol.appendChild(li);
    });
  }
  function tandai(i, status) {
    var li = $('daftar-progres').children[i];
    if (!li) { return; }
    li.dataset.status = status;
    li.firstChild.textContent = { menunggu: '○', jalan: '…', selesai: '✓', gagal: '✗' }[status];
  }

  async function unggahBerkas(documentId, jenis, bytes, sha256) {
    var r;
    try {
      r = await fetch('/api/admin/dokumen/' + encodeURIComponent(documentId) + '/berkas/' + jenis, {
        method: 'POST',
        headers: { 'content-type': 'application/pdf', 'x-sha256': sha256, accept: 'application/json' },
        body: bytes, cache: 'no-store', credentials: 'same-origin', redirect: 'manual'
      });
    } catch (e) { throw galatApi({ kode: 'JARINGAN', pesan: 'Tidak dapat menghubungi server saat mengunggah PDF. Periksa koneksi Anda.' }); }
    if (r.type === 'opaqueredirect' || (r.status >= 300 && r.status < 400)) {
      throw galatApi({ kode: 'SESI_BERAKHIR', pesan: 'Sesi masuk Anda berakhir. Muat ulang halaman untuk masuk kembali.' });
    }
    var json = null;
    try { json = await r.json(); } catch (e) { json = null; }
    if (!json || typeof json.ok !== 'boolean') { throw galatApi({ kode: 'RESPONS_TIDAK_DIKENAL', pesan: 'Server memberi jawaban yang tidak dikenali (HTTP ' + r.status + ').' }); }
    if (!json.ok) { throw galatApi(json); }
    return json.data;
  }

  function versiDraf(detail) { return ((detail && detail.versi) || []).filter(function (v) { return v.status === 'DRAFT'; })[0]; }

  async function verifikasiPublik(kode, hashFinal) {
    try {
      var r = await fetch('/api/public/verify?id=' + encodeURIComponent(kode), { cache: 'no-store', credentials: 'omit', headers: { accept: 'application/json' } });
      var j = await r.json();
      var cocok = j.status === 'VALID' && j.integritas && j.integritas.cocok === true && j.integritas.hashTercatat === hashFinal;
      return { ok: Boolean(cocok), status: j.status };
    } catch (e) { return { ok: false, status: 'TIDAK_DAPAT_DIHUBUNGI' }; }
  }

  async function terbitkan() {
    if (S.sedangJalan) { return; }
    S.sedangJalan = true;
    $('tombol-terbitkan').disabled = true; $('kembali-3').disabled = true;
    teksPesan($('pesan-terbit'), '');
    siapkanProgres();
    var d = ambilData();
    var documentId = S.revisi ? S.revisi.documentId : null;
    var draftDibuat = false;
    var langkahSekarang = 0;
    var statusTidakPasti = false;
    var akhir = [];
    var catat = function (status, teks, catatan) { akhir.push({ status: status, teks: teks, catatan: catatan || '' }); };
    try {
      // 1. Draf di server (mengeluarkan ID verifikasi acak)
      tandai(0, 'jalan');
      var payload = {
        perihal: d.perihal, kategori: d.kategori, tanggalSurat: d.tanggalSurat,
        namaPenandatangan: d.namaPenandatangan, jabatanPenandatangan: d.jabatanPenandatangan,
        namaPenandatangan2: d.namaPenandatangan2, jabatanPenandatangan2: d.jabatanPenandatangan2
      };
      var r = S.revisi
        ? await panggil('dokumen.revisi', Object.assign({ documentId: documentId, alasanRevisi: d.alasanRevisi }, payload))
        : await panggil('dokumen.buat', Object.assign({ nomorSurat: d.nomorSurat }, payload));
      if (!r.ok) { throw galatApi(r); }
      draftDibuat = true;
      documentId = r.data.dokumen.documentId;
      var draf = versiDraf(r.data);
      if (!draf) { throw new Error('Server tidak mengembalikan versi draf.'); }
      var kode = draf.kodeVerifikasi;
      tandai(0, 'selesai');

      var urlQr = urlQrUntuk(kode);
      if (!urlQrSah(urlQr, false)) { throw new Error('Alamat QR tidak sesuai format verifikasi resmi, sehingga penerbitan dihentikan.'); }
      var label = labelAktif() ? kode : '';
      var logoTerbit = logoDipakai();
      var matriks = Q.buatMatriks(urlQr, koreksiQr());

      // 2. PDF final: QR ditempel lebih dulu, hash dihitung sesudahnya
      langkahSekarang = 1; tandai(1, 'jalan');
      var bytesFinal, info = null;
      if (nilaiMetode() === 'terpisah') {
        bytesFinal = S.bytesAsli;
      } else {
        var hasilQr = await Q.sisipkanQr(S.bytesAsli, opsiPenempelan(urlQr, kode, d.perihal));
        bytesFinal = hasilQr.bytes; info = hasilQr.info;
      }
      if (bytesFinal.byteLength > S.konfig.batas.finalByte) { throw new Error('PDF final (' + ukuranTeks(bytesFinal.byteLength) + ') melebihi batas ' + ukuranTeks(S.konfig.batas.finalByte) + '.'); }
      tandai(1, 'selesai');

      // 3. PDF final dibuka ulang (tidak rusak, jumlah halaman benar) dan QR diuji baca
      langkahSekarang = 2; tandai(2, 'jalan');
      var pdfF = await Q.bukaPdf(bytesFinal);
      var halamanHarapan = S.jumlahHalaman + (nilaiMetode() === 'tambahan' ? 1 : 0);
      var halamanFinal = pdfF.numPages;
      await pdfF.destroy();
      if (halamanFinal !== halamanHarapan) { throw new Error('PDF final memiliki ' + halamanFinal + ' halaman, seharusnya ' + halamanHarapan + '.'); }
      catat('ok', 'PDF final valid, dapat dibuka, dan tidak rusak', halamanFinal + ' halaman');
      var qrTerbaca = info ? await Q.ujiBacaQr(bytesFinal, info, urlQr) : (Q.bacaKanvas(Q.qrKeKanvas(matriks, { label: label, pxPerModul: 8, logo: logoTerbit })) === urlQr);
      if (!qrTerbaca) { throw new Error('QR tidak terbaca saat diuji pada ' + (info ? 'PDF final' : 'gambar QR') + '. Perbesar ukuran QR atau pindahkan ke area yang bersih, lalu coba lagi.'); }
      catat('ok', info ? 'QR dapat dibaca dari PDF final' : 'Gambar QR dapat dibaca', 'Isi QR sama dengan alamat verifikasi resmi.');
      tandai(2, 'selesai');

      // 4. Hash dihitung dari byte PDF final yang akan diunggah (sesudah QR ditempel)
      langkahSekarang = 3; tandai(3, 'jalan');
      var hashAsli = await Q.sha256Hex(S.bytesAsli);
      var hashFinal = await Q.sha256Hex(bytesFinal);
      catat('ok', 'SHA-256 dihitung dari PDF final setelah QR ditempel', hashFinal.slice(0, 16) + '...');
      tandai(3, 'selesai');

      // 5-6. Unggah. R2 menolak berkas yang hash-nya tidak sama; di sini jawaban server dibandingkan lagi.
      langkahSekarang = 4; tandai(4, 'jalan');
      var detailAsli = await unggahBerkas(documentId, 'ASLI', S.bytesAsli, hashAsli);
      var vA = versiDraf(detailAsli);
      if (!vA || vA.sha256Asli !== hashAsli || vA.ukuranAsli !== S.bytesAsli.byteLength) { throw new Error('Server mencatat hash atau ukuran PDF asli yang berbeda dari yang dikirim.'); }
      tandai(4, 'selesai');
      langkahSekarang = 5; tandai(5, 'jalan');
      var detailFinal = await unggahBerkas(documentId, 'FINAL', bytesFinal, hashFinal);
      var vF = versiDraf(detailFinal);
      var cocokServer = Boolean(vF) && vF.sha256Final === hashFinal && vF.ukuranFinal === bytesFinal.byteLength;
      if (!cocokServer) { throw new Error('Server mencatat hash atau ukuran PDF final yang berbeda dari yang dikirim.'); }
      catat('ok', 'Hash dan ukuran PDF final di server sama dengan yang dihitung', ukuranTeks(bytesFinal.byteLength));
      tandai(5, 'selesai');

      // 7. Terbitkan
      langkahSekarang = 6; tandai(6, 'jalan');
      var t = await panggil('dokumen.terbitkan', { documentId: documentId });
      if (!t.ok) {
        if (t.kode === 'JARINGAN' || t.kode === 'SESI_BERAKHIR' || t.kode === 'RESPONS_TIDAK_DIKENAL') { statusTidakPasti = true; }
        throw galatApi(t);
      }
      tandai(6, 'selesai');

      // 8. Pemeriksaan akhir. Dokumen sudah terbit, jadi kegagalan di sini ditampilkan sebagai peringatan, tidak dibatalkan.
      langkahSekarang = 7; tandai(7, 'jalan');
      var periksa = await panggil('dokumen.periksa', { documentId: documentId });
      if (periksa.ok) {
        periksa.data.pemeriksaan.forEach(function (p) { catat(p.ok ? 'ok' : 'gagal', p.label, p.catatan); });
      } else {
        catat('gagal', 'Pemeriksaan konsistensi di server tidak dapat dijalankan', periksa.pesan);
      }
      var pub = await verifikasiPublik(kode, hashFinal);
      catat(pub.ok ? 'ok' : 'gagal', 'Halaman verifikasi publik menjawab VALID dan hash cocok', pub.ok ? '' : 'Jawaban: ' + pub.status);
      var semuaOk = akhir.every(function (x) { return x.status === 'ok'; });
      tandai(7, semuaOk ? 'selesai' : 'gagal');

      S.hasil = {
        documentId: documentId, kode: kode, versi: draf.versi, urlQr: urlQr, bytesFinal: bytesFinal, matriks: matriks, label: label, hashFinal: hashFinal,
        nomor: d.nomorSurat || (S.revisi ? S.revisi.nomorSurat : ''), data: d, metode: nilaiMetode(), logo: logoTerbit, pemeriksaan: akhir, semuaOk: semuaOk
      };
      tampilkanHasil();
    } catch (e) {
      tandai(langkahSekarang, 'gagal');
      var pesan = pesanLengkap(e);
      if (draftDibuat && documentId) {
        if (statusTidakPasti) {
          pesan += ' Status penerbitan tidak pasti. Buka Daftar Dokumen untuk memeriksa sebelum mengulang.';
        } else {
          var b = await panggil('dokumen.batalkanDraf', { documentId: documentId });
          pesan += b.ok ? ' Draf dibatalkan sehingga nomor surat bebas kembali; Anda dapat mengulang.' : ' Draf belum dapat dibatalkan otomatis; batalkan lewat Daftar Dokumen sebelum mengulang.';
        }
      }
      teksPesan($('pesan-terbit'), pesan);
      if (e && Array.isArray(e.rincian) && e.rincian.length) {
        var g = {};
        e.rincian.forEach(function (x) { if (x && x.field && !g[x.field]) { g[x.field] = x.pesan; } });
        ke(1); tampilkanGalatBidang(g);
      }
      S.sedangJalan = false;
      $('kembali-3').disabled = false;
      perbaruiTombolTerbit();
      return;
    }
    S.sedangJalan = false;
  }

  function tampilkanHasil() {
    var h = S.hasil;
    $('judul-4').textContent = h.semuaOk ? 'Dokumen berhasil diterbitkan' : 'Dokumen terbit, tetapi ada pemeriksaan yang gagal';
    teksPesan($('peringatan-akhir'), h.semuaOk ? '' : 'Jangan bagikan dokumen ini sebelum masalahnya diperiksa. Buka Daftar Dokumen, pilih dokumen ini, lalu jalankan "Periksa konsistensi". Bila perlu, cabut dokumen dan terbitkan ulang.');
    $('hasil-nomor').textContent = h.nomor || '-';
    $('hasil-versi').textContent = String(h.versi);
    $('hasil-kode').textContent = h.kode;
    var tautan = $('hasil-tautan');
    tautan.textContent = h.urlQr;
    tautan.href = '/verification?id=' + encodeURIComponent(h.kode);
    $('hasil-hash').textContent = h.hashFinal;
    tampilDaftar($('daftar-periksa-akhir'), h.pemeriksaan);
    var b = h.metode === 'terpisah';
    $('unduh-final').hidden = b;
    $('unduh-asli').hidden = !b;
    $('unduh-lembar').hidden = !b;
    ke(4);
  }

  function pasangHasil() {
    $('unduh-final').addEventListener('click', function () {
      Q.unduhBlob(new Blob([S.hasil.bytesFinal], { type: 'application/pdf' }), namaAman(S.hasil.nomor) + '-v' + S.hasil.versi + '.pdf');
    });
    $('unduh-asli').addEventListener('click', function () {
      Q.unduhBlob(new Blob([S.bytesAsli], { type: 'application/pdf' }), namaAman(S.hasil.nomor) + '-v' + S.hasil.versi + '-asli.pdf');
    });
    $('unduh-svg').addEventListener('click', function () {
      Q.unduhBlob(new Blob([Q.qrKeSvg(S.hasil.matriks, { label: S.hasil.label, logo: S.hasil.logo })], { type: 'image/svg+xml' }), 'QR-' + S.hasil.kode + '.svg');
    });
    $('unduh-png').addEventListener('click', async function () {
      try { Q.unduhBlob(await Q.kanvasKePng(Q.qrKeKanvas(S.hasil.matriks, { label: S.hasil.label, pxPerModul: 12, logo: S.hasil.logo })), 'QR-' + S.hasil.kode + '.png'); }
      catch (e) { teksPesan($('pesan-hasil'), pesanLengkap(e)); }
    });
    $('unduh-lembar').addEventListener('click', async function () {
      try {
        var h = S.hasil, d = h.data;
        var bytes = await Q.buatLembarInformasi({
          lembaga: 'MTs Yatabu', url: h.urlQr, kode: h.kode, koreksi: S.konfig.qr.koreksi, ukuranMm: 45, logo: h.logo,
          baris: [
            ['Nomor surat', h.nomor], ['Jenis surat', d.kategori], ['Perihal', d.perihal], ['Tanggal surat', formatTanggal(d.tanggalSurat) || d.tanggalSurat],
            ['Penandatangan', d.namaPenandatangan + ', ' + d.jabatanPenandatangan],
            ['Penandatangan kedua', d.namaPenandatangan2 ? d.namaPenandatangan2 + ', ' + d.jabatanPenandatangan2 : '-'],
            ['Versi', String(h.versi)], ['ID verifikasi', h.kode], ['SHA-256 PDF final', h.hashFinal]
          ]
        });
        Q.unduhBlob(new Blob([bytes], { type: 'application/pdf' }), 'Informasi-verifikasi-' + h.kode + '.pdf');
      } catch (e) { teksPesan($('pesan-hasil'), pesanLengkap(e)); }
    });
    $('salin-tautan').addEventListener('click', async function () {
      try { await navigator.clipboard.writeText(S.hasil.urlQr); $('pesan-hasil').textContent = 'Alamat verifikasi disalin.'; }
      catch (e) { $('pesan-hasil').textContent = 'Penyalinan diblokir browser. Salin manual dari alamat di atas.'; }
    });
  }

  // ---------- Awal ----------

  function sembunyikanSemuaKartu() { document.querySelectorAll('section.kartu').forEach(function (s) { s.hidden = true; }); }

  async function mulai() {
    // Nilai awal diisi lebih dulu (sebelum menunggu server) dan tidak menimpa isian yang sudah diketik operator.
    if (!$('namaPenandatangan').value) { $('namaPenandatangan').value = BAWAAN_PENANDATANGAN.nama; }
    if (!$('jabatanPenandatangan').value) { $('jabatanPenandatangan').value = BAWAAN_PENANDATANGAN.jabatan; }
    var sesi = await panggil('sesi.saya');
    if (!sesi.ok) { teksPesan($('pesan-halaman'), sesi.pesan); sembunyikanSemuaKartu(); return; }
    S.izin = sesi.data.izin || [];
    if (S.izin.indexOf('pengguna.lihat') !== -1) { $('menu-pengguna').hidden = false; }
    if (S.izin.indexOf('dokumen.buat') !== -1) { $('menu-dokumen-baru').hidden = false; }

    var idRevisi = new URLSearchParams(window.location.search).get('revisi');
    var perluIzin = idRevisi ? 'dokumen.revisi' : 'dokumen.buat';
    if (S.izin.indexOf(perluIzin) === -1) {
      teksPesan($('pesan-halaman'), 'Peran Anda tidak diizinkan melakukan tindakan ini.');
      sembunyikanSemuaKartu();
      return;
    }
    var k = await panggil('dokumen.konfigurasi');
    if (!k.ok) { teksPesan($('pesan-halaman'), k.pesan); return; }
    S.konfig = k.data;
    isiDaftar('dl-kategori', S.konfig.pilihan.kategori);
    isiDaftar('dl-nama1', S.konfig.pilihan.namaPenandatangan1);
    isiDaftar('dl-jabatan1', S.konfig.pilihan.jabatanPenandatangan1);
    try { S.logo = await Q.muatLogo(S.konfig.qr.logoPersen); }
    catch (e) {
      S.logo = null; $('tampil-logo').checked = false; $('tampil-logo').disabled = true;
      $('info-logo').textContent = 'Logo tidak dapat dimuat (' + e.message + '). QR dibuat tanpa logo.';
    }
    var u = Math.min(50, Math.max(S.logo ? 35 : 20, S.konfig.qr.ukuranMm));
    $('ukuran-qr').value = String(u); $('nilai-ukuran').textContent = String(u);
    $('tampil-label').checked = S.konfig.qr.label;
    $('preset-posisi').value = S.konfig.qr.posisi;
    if (!S.konfig.urlDasar) {
      var info = $('info-url');
      info.textContent = 'Alamat dasar QR (PUBLIC_BASE_URL) belum ditetapkan, sehingga QR memakai alamat halaman ini: ' + window.location.origin + '. Tetapkan alamat produksi yang permanen sebelum menerbitkan dokumen resmi, karena QR yang sudah tercetak tidak dapat diubah.';
      info.hidden = false;
    }

    $('tombol-hari-ini').addEventListener('click', function () {
      $('tanggalSurat').value = hariIniJakarta();
      $('galat-tanggalSurat').textContent = '';
      $('tanggalSurat').removeAttribute('aria-invalid');
      $('tanggalSurat').focus();
    });

    if (idRevisi) {
      var det = /^[A-Za-z0-9-]{3,40}$/.test(idRevisi) ? await panggil('dokumen.detail', { documentId: idRevisi }) : { ok: false, pesan: 'ID dokumen tidak valid.' };
      if (!det.ok) { teksPesan($('pesan-halaman'), det.pesan); sembunyikanSemuaKartu(); return; }
      var dok = det.data.dokumen;
      if (dok.status !== 'ACTIVE') { teksPesan($('pesan-halaman'), 'Hanya dokumen berstatus Aktif yang dapat direvisi (status saat ini: ' + dok.status + ').'); sembunyikanSemuaKartu(); return; }
      if (det.data.versi.some(function (v) { return v.status === 'DRAFT'; })) { teksPesan($('pesan-halaman'), 'Dokumen ini masih punya draf. Batalkan atau terbitkan draf itu lewat Daftar Dokumen lebih dulu.'); sembunyikanSemuaKartu(); return; }
      S.revisi = { documentId: dok.documentId, nomorSurat: dok.nomorSurat };
      $('judul-halaman').textContent = 'Revisi dokumen ' + dok.nomorSurat;
      $('nomorSurat').value = dok.nomorSurat; $('nomorSurat').readOnly = true;
      $('kategori').value = dok.kategori || ''; $('perihal').value = dok.perihal; $('tanggalSurat').value = formatTanggal(dok.tanggalSurat);
      $('namaPenandatangan').value = dok.namaPenandatangan; $('jabatanPenandatangan').value = dok.jabatanPenandatangan;
      setPilihan($('namaPenandatangan2'), dok.namaPenandatangan2); setPilihan($('jabatanPenandatangan2'), dok.jabatanPenandatangan2);
      $('bidang-alasan').hidden = false;
    }

    $('form-surat').addEventListener('submit', function (e) {
      e.preventDefault();
      var data = ambilData();
      var g = validasiData(data);
      tampilkanGalatBidang(g);
      if (Object.keys(g).length) { return; }
      BIDANG.forEach(function (k2) { if ($(k2) && data[k2] !== undefined && DAFTAR_BIDANG[k2]) { $(k2).value = data[k2]; } });
      ke(2);
    });
    $('berkas-pdf').addEventListener('change', pilihBerkas);
    document.querySelectorAll('input[name="metode"], input[name="lokasi"]').forEach(function (el) { el.addEventListener('change', aturTampilanOpsi); });
    $('nomor-halaman').addEventListener('change', function () { S.pos = null; gambarPenempatan(); });
    $('preset-posisi').addEventListener('change', function () { terapkanPreset(); perbaruiKotak(); });
    $('ukuran-qr').addEventListener('input', function () { $('nilai-ukuran').textContent = $('ukuran-qr').value; terapkanPreset(); perbaruiKotak(); });
    $('tampil-label').addEventListener('change', function () { terapkanPreset(); perbaruiKotak(); });
    $('tampil-logo').addEventListener('change', function () { S.pratinjauOk = false; });
    $('kembali-2').addEventListener('click', function () { ke(1); });
    $('lanjut-2').addEventListener('click', async function () {
      if (!S.bytesAsli) { teksPesan($('pesan-langkah2'), 'Pilih berkas PDF terlebih dahulu.'); return; }
      teksPesan($('pesan-langkah2'), '');
      $('setuju').checked = false; S.pratinjauOk = false; perbaruiTombolTerbit();
      teksPesan($('pesan-terbit'), ''); $('daftar-progres').textContent = '';
      await tampilkanRingkasan();
      ke(3);
      await buatPratinjau();
    });
    $('kembali-3').addEventListener('click', function () { if (!S.sedangJalan) { ke(2); gambarPenempatan(); } });
    $('setuju').addEventListener('change', perbaruiTombolTerbit);
    $('tombol-terbitkan').addEventListener('click', terbitkan);
    pasangSeret();
    pasangHasil();
    aturTampilanOpsi();
    window.addEventListener('beforeunload', function (e) { if (S.sedangJalan) { e.preventDefault(); e.returnValue = ''; } });
  }

  document.addEventListener('DOMContentLoaded', mulai);
})();
