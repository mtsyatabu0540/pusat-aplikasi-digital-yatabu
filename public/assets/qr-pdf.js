// Pembuatan QR Code, penyisipan QR ke PDF (vektor, bukan gambar), pengujian baca QR, dan hash SHA-256.
// Semua berjalan di BROWSER. Pustaka dimuat dari /assets/vendor/ (lihat scripts/salin-vendor.mjs):
//   qrcode-generator (global qrcode), pdf-lib (global PDFLib), pdf.js (global pdfjsLib), jsQR (global jsQR).
// Urutan wajib saat menerbitkan: PDF final selesai dibuat (QR sudah di dalamnya), BARU hash SHA-256 dihitung dari byte final.
(function () {
  'use strict';

  var MM = 72 / 25.4;
  var QUIET = 4; // zona tenang QR (dalam modul)
  var TINGGI_LABEL = 9; // pt
  var VERSI_PUSTAKA_PDFJS = '3.11.174';

  function pt(mm) { return mm * MM; }

  function wajibPustaka(nama, objek) {
    if (!objek) { throw new Error('Pustaka ' + nama + ' belum dimuat. Muat ulang halaman; bila berulang, hubungi pengelola (jalankan npm run vendor:salin).'); }
    return objek;
  }

  // ---------- QR ----------

  function buatMatriks(teks, koreksi) {
    var qr = wajibPustaka('QR (qrcode-generator)', globalThis.qrcode)(0, koreksi || 'Q');
    qr.addData(String(teks), 'Byte');
    qr.make();
    return { n: qr.getModuleCount(), gelap: function (r, c) { return qr.isDark(r, c); } };
  }

  function jalurModul(m) {
    var d = [];
    for (var r = 0; r < m.n; r++) {
      for (var c = 0; c < m.n; c++) {
        if (m.gelap(r, c)) { d.push('M' + (c + QUIET) + ' ' + (r + QUIET) + 'h1v1h-1z'); }
      }
    }
    return d.join('');
  }

  function escapeXml(s) {
    return String(s).replace(/[&<>"']/g, function (k) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[k]; });
  }

  /** QR sebagai berkas SVG (vektor). opsi.label: teks di bawah QR (boleh kosong). */
  function qrKeSvg(m, opsi) {
    var label = (opsi && opsi.label) || '';
    var total = m.n + 2 * QUIET;
    var tinggi = total + (label ? 3.5 : 0);
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + tinggi + '" width="' + (total * 8) + '" height="' + (tinggi * 8) + '" shape-rendering="crispEdges">' +
      '<rect width="' + total + '" height="' + tinggi + '" fill="#fff"/>' +
      '<path d="' + jalurModul(m) + '" fill="#000"/>' +
      (label ? '<text x="' + (total / 2) + '" y="' + (total + 1.9) + '" font-family="Helvetica, Arial, sans-serif" font-size="2.2" text-anchor="middle" fill="#000">' + escapeXml(label) + '</text>' : '') +
      '</svg>';
  }

  /** QR sebagai kanvas. opsi: { label, pxPerModul }. */
  function qrKeKanvas(m, opsi) {
    var label = (opsi && opsi.label) || '';
    var px = (opsi && opsi.pxPerModul) || 10;
    var total = m.n + 2 * QUIET;
    var kanvas = document.createElement('canvas');
    kanvas.width = total * px;
    kanvas.height = Math.round((total + (label ? 3.5 : 0)) * px);
    var ctx = kanvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, kanvas.width, kanvas.height);
    ctx.fillStyle = '#000';
    for (var r = 0; r < m.n; r++) {
      for (var c = 0; c < m.n; c++) {
        if (m.gelap(r, c)) { ctx.fillRect((c + QUIET) * px, (r + QUIET) * px, px, px); }
      }
    }
    if (label) {
      ctx.font = Math.round(2.2 * px) + 'px Helvetica, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, kanvas.width / 2, (total + 1.9) * px);
    }
    return kanvas;
  }

  function kanvasKePng(kanvas) {
    return new Promise(function (selesai, gagal) {
      kanvas.toBlob(function (blob) { return blob ? selesai(blob) : gagal(new Error('Gagal membuat PNG QR.')); }, 'image/png');
    });
  }

  /** Mencoba membaca QR pada kanvas (atau sebagian). Mengembalikan teks yang terbaca atau null. */
  function bacaKanvas(kanvas, area) {
    var jsQR = wajibPustaka('pembaca QR (jsQR)', globalThis.jsQR);
    var a = area || { x: 0, y: 0, w: kanvas.width, h: kanvas.height };
    var data = kanvas.getContext('2d', { willReadFrequently: true }).getImageData(a.x, a.y, a.w, a.h);
    var hasil = jsQR(data.data, data.width, data.height, { inversionAttempts: 'attemptBoth' });
    return hasil ? hasil.data : null;
  }

  // ---------- Geometri halaman (rotasi dan CropBox dihormati) ----------

  /**
   * Koordinat "visual": titik asal kiri-atas halaman seperti yang terlihat pembaca, satuan pt, sumbu y ke bawah.
   * peta(vx, vy) menerjemahkannya ke koordinat ruang pengguna PDF (sebelum rotasi halaman).
   */
  function petaVisual(sudut, cb) {
    var w = cb.width, h = cb.height, x0 = cb.x, y0 = cb.y;
    var s = ((sudut % 360) + 360) % 360;
    if (s === 90) { return { lebar: h, tinggi: w, peta: function (vx, vy) { return [x0 + vy, y0 + vx]; } }; }
    if (s === 180) { return { lebar: w, tinggi: h, peta: function (vx, vy) { return [x0 + w - vx, y0 + vy]; } }; }
    if (s === 270) { return { lebar: h, tinggi: w, peta: function (vx, vy) { return [x0 + w - vy, y0 + h - vx]; } }; }
    return { lebar: w, tinggi: h, peta: function (vx, vy) { return [x0 + vx, y0 + h - vy]; } };
  }

  /** Matriks transformasi [a b c d e f] untuk bingkai gambar dengan sumbu y ke atas dan titik asal di visual (ox, oy). */
  function matriksBingkai(peta, ox, oy) {
    var p0 = peta(ox, oy), px = peta(ox + 1, oy), py = peta(ox, oy - 1);
    return [px[0] - p0[0], px[1] - p0[1], py[0] - p0[0], py[1] - p0[1], p0[0], p0[1]];
  }

  function ukuranBlok(ukuranMm, adaLabel) {
    var s = pt(ukuranMm);
    return { lebar: s, tinggi: s + (adaLabel ? TINGGI_LABEL : 0) };
  }

  function posisiPreset(nama, lebarHal, tinggiHal, blok, marginMm) {
    var mg = pt(marginMm);
    var x, y;
    switch (nama) {
      case 'KIRI_BAWAH': x = mg; y = tinggiHal - blok.tinggi - mg; break;
      case 'TENGAH_BAWAH': x = (lebarHal - blok.lebar) / 2; y = tinggiHal - blok.tinggi - mg; break;
      case 'KANAN_ATAS': x = lebarHal - blok.lebar - mg; y = mg; break;
      case 'KIRI_ATAS': x = mg; y = mg; break;
      default: x = lebarHal - blok.lebar - mg; y = tinggiHal - blok.tinggi - mg;
    }
    return jepit(x, y, lebarHal, tinggiHal, blok);
  }

  function jepit(x, y, lebarHal, tinggiHal, blok) {
    return [Math.max(0, Math.min(x, lebarHal - blok.lebar)), Math.max(0, Math.min(y, tinggiHal - blok.tinggi))];
  }

  // ---------- Penyisipan QR ke PDF ----------

  function gambarBlok(P, halaman, font, m, geo, bx, by, blok, label) {
    var f = matriksBingkai(geo.peta, bx, by + blok.tinggi); // asal di kiri-bawah blok (visual)
    halaman.pushOperators(P.pushGraphicsState(), P.concatTransformationMatrix(f[0], f[1], f[2], f[3], f[4], f[5]));
    halaman.drawRectangle({ x: 0, y: 0, width: blok.lebar, height: blok.tinggi, color: P.rgb(1, 1, 1), borderWidth: 0 });
    var total = m.n + 2 * QUIET;
    var sModul = blok.lebar / total;
    halaman.drawSvgPath(jalurModul(m), { x: 0, y: blok.tinggi, scale: sModul, color: P.rgb(0, 0, 0), borderWidth: 0 });
    if (label) {
      var ukuranFont = 6;
      var lebarTeks = font.widthOfTextAtSize(label, ukuranFont);
      halaman.drawText(label, { x: Math.max(0, (blok.lebar - lebarTeks) / 2), y: 2.5, size: ukuranFont, font: font, color: P.rgb(0, 0, 0) });
    }
    halaman.pushOperators(P.popGraphicsState());
  }

  function pesanGalatMuat(e) {
    var teks = String((e && e.message) || e);
    if (/encrypt/i.test(teks)) { return 'PDF terenkripsi atau dilindungi kata sandi tidak dapat diberi QR. Simpan ulang tanpa kata sandi lalu unggah lagi.'; }
    return 'PDF tidak dapat dibaca. Pastikan berkas tidak rusak, atau simpan ulang dengan "Cetak ke PDF".';
  }

  /**
   * Menyisipkan QR ke PDF dan mengembalikan { bytes, info }. bytes = PDF FINAL; hash harus dihitung dari bytes ini.
   * o: { url, koreksi, mode ('halaman'|'tambahan'), halaman (1-based), x, y (visual pt, pojok kiri-atas blok) atau preset,
   *      marginMm, ukuranMm, label (teks, boleh kosong), judul, kode }
   */
  async function sisipkanQr(bytesAsli, o) {
    var P = wajibPustaka('PDF (pdf-lib)', globalThis.PDFLib);
    var doc;
    try { doc = await P.PDFDocument.load(bytesAsli, { updateMetadata: false }); } catch (e) { throw new Error(pesanGalatMuat(e)); }
    var m = buatMatriks(o.url, o.koreksi || 'Q');
    var font = await doc.embedFont(P.StandardFonts.Helvetica);
    var blok = ukuranBlok(o.ukuranMm, Boolean(o.label));
    var jumlah = doc.getPageCount();
    if (jumlah < 1) { throw new Error('PDF tidak memiliki halaman.'); }
    var halaman, geo, indeks;

    if (o.mode === 'tambahan') {
      var terakhir = doc.getPage(jumlah - 1);
      var gt = petaVisual(terakhir.getRotation().angle, terakhir.getCropBox());
      halaman = doc.addPage([gt.lebar, gt.tinggi]);
      indeks = jumlah;
      geo = petaVisual(0, { x: 0, y: 0, width: gt.lebar, height: gt.tinggi });
      var tepi = 56;
      var lebarTeks = Math.max(100, gt.lebar - 2 * tepi);
      halaman.drawText('Halaman Verifikasi Dokumen', { x: tepi, y: gt.tinggi - 80, size: 16, font: font, color: P.rgb(0, 0, 0) });
      halaman.drawText('Keaslian dokumen ini dapat diperiksa dengan memindai QR Code di bawah ini atau membuka alamat berikut.', { x: tepi, y: gt.tinggi - 104, size: 10, font: font, maxWidth: lebarTeks, lineHeight: 13, color: P.rgb(0, 0, 0) });
      var bx0 = (gt.lebar - blok.lebar) / 2, by0 = 150;
      gambarBlok(P, halaman, font, m, geo, bx0, by0, blok, o.label);
      halaman.drawText(o.url, { x: tepi, y: gt.tinggi - (by0 + blok.tinggi + 26), size: 8, font: font, maxWidth: lebarTeks, lineHeight: 11, color: P.rgb(0, 0, 0) });
      halaman.drawText('Sistem ini memeriksa keaslian dan keutuhan dokumen. Ini bukan tanda tangan elektronik tersertifikasi.', { x: tepi, y: tepi, size: 8, font: font, maxWidth: lebarTeks, lineHeight: 11, color: P.rgb(0.25, 0.25, 0.25) });
      o = Object.assign({}, o, { x: bx0, y: by0 });
    } else {
      indeks = Math.min(Math.max(Number(o.halaman) || jumlah, 1), jumlah) - 1;
      halaman = doc.getPage(indeks);
      geo = petaVisual(halaman.getRotation().angle, halaman.getCropBox());
      var pos = (typeof o.x === 'number' && typeof o.y === 'number')
        ? jepit(o.x, o.y, geo.lebar, geo.tinggi, blok)
        : posisiPreset(o.preset, geo.lebar, geo.tinggi, blok, o.marginMm);
      o = Object.assign({}, o, { x: pos[0], y: pos[1] });
      gambarBlok(P, halaman, font, m, geo, o.x, o.y, blok, o.label);
    }

    doc.setProducer('Pusat Aplikasi Digital MTs Yatabu');
    doc.setCreator('Pusat Aplikasi Digital MTs Yatabu');
    doc.setSubject('Dokumen dengan QR Code verifikasi');
    if (o.judul) { doc.setTitle(String(o.judul)); }
    if (o.kode) { doc.setKeywords([String(o.kode)]); }
    doc.setModificationDate(new Date());
    var bytes = await doc.save({ useObjectStreams: false });
    var visualHalaman = o.mode === 'tambahan' ? { lebar: geo.lebar, tinggi: geo.tinggi } : { lebar: geo.lebar, tinggi: geo.tinggi };
    return {
      bytes: bytes,
      info: { indeksHalaman: indeks, blok: { x: o.x, y: o.y, lebar: blok.lebar, tinggi: blok.tinggi }, halaman: visualHalaman }
    };
  }

  // ---------- pdf.js: pratinjau dan uji baca ----------

  function pdfjs() {
    var lib = wajibPustaka('pratinjau PDF (pdf.js)', globalThis.pdfjsLib);
    if (!lib.GlobalWorkerOptions.workerSrc) { lib.GlobalWorkerOptions.workerSrc = '/assets/vendor/pdf.worker.min.js'; }
    return lib;
  }

  /** Membuka PDF di pdf.js (salinan byte, karena pdf.js memindahkan buffer-nya ke worker). */
  async function bukaPdf(bytes) {
    var tugas = pdfjs().getDocument({ data: bytes.slice(), isEvalSupported: false, disableFontFace: true });
    try { return await tugas.promise; } catch (e) {
      if (e && e.name === 'PasswordException') { throw new Error('PDF dilindungi kata sandi. Simpan ulang tanpa kata sandi lalu unggah lagi.'); }
      throw new Error('PDF tidak dapat dibuka. Pastikan berkas tidak rusak.');
    }
  }

  /** Menggambar satu halaman ke kanvas. Mengembalikan ukuran visual halaman dalam pt. */
  async function gambarHalaman(pdf, nomor, kanvas, lebarCss) {
    var halaman = await pdf.getPage(nomor);
    var v1 = halaman.getViewport({ scale: 1 });
    var dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    var skala = (lebarCss * dpr) / v1.width;
    var vp = halaman.getViewport({ scale: skala });
    kanvas.width = Math.ceil(vp.width);
    kanvas.height = Math.ceil(vp.height);
    kanvas.style.width = lebarCss + 'px';
    kanvas.style.height = Math.round((v1.height / v1.width) * lebarCss) + 'px';
    await halaman.render({ canvasContext: kanvas.getContext('2d'), viewport: vp }).promise;
    return { lebarPt: v1.width, tinggiPt: v1.height };
  }

  /** Merender halaman QR dari PDF FINAL lalu membaca QR-nya. Benar bila hasil bacaan sama persis dengan urlHarapan. */
  async function ujiBacaQr(bytesFinal, info, urlHarapan) {
    var pdf = await bukaPdf(bytesFinal);
    try {
      var halaman = await pdf.getPage(info.indeksHalaman + 1);
      var v1 = halaman.getViewport({ scale: 1 });
      var skala = Math.min(6, Math.max(2, 700 / info.blok.lebar), 4500 / Math.max(v1.width, v1.height));
      var vp = halaman.getViewport({ scale: skala });
      var kanvas = document.createElement('canvas');
      kanvas.width = Math.ceil(vp.width);
      kanvas.height = Math.ceil(vp.height);
      await halaman.render({ canvasContext: kanvas.getContext('2d', { willReadFrequently: true }), viewport: vp }).promise;
      var pad = 12 * skala;
      var x = Math.max(0, Math.floor(info.blok.x * skala - pad));
      var y = Math.max(0, Math.floor(info.blok.y * skala - pad));
      var w = Math.min(kanvas.width - x, Math.ceil(info.blok.lebar * skala + 2 * pad));
      var h = Math.min(kanvas.height - y, Math.ceil(info.blok.tinggi * skala + 2 * pad));
      return bacaKanvas(kanvas, { x: x, y: y, w: w, h: h }) === urlHarapan;
    } finally {
      await pdf.destroy();
    }
  }

  // ---------- Berkas dan hash ----------

  /** Mengembalikan pesan galat (teks) bila berkas bukan PDF yang layak, atau null bila lolos. */
  function periksaPdfDasar(bytes, maksByte) {
    if (!bytes || bytes.byteLength === 0) { return 'Berkas kosong.'; }
    if (bytes.byteLength > maksByte) { return 'Ukuran berkas melebihi batas ' + (Math.round(maksByte / 1048576 * 10) / 10) + ' MB.'; }
    var kepala = '';
    var n = Math.min(1024, bytes.byteLength);
    for (var i = 0; i < n; i++) { kepala += String.fromCharCode(bytes[i]); }
    return kepala.indexOf('%PDF-') === -1 ? 'Berkas bukan PDF yang valid.' : null;
  }

  async function sha256Hex(bytes) {
    var digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }

  function unduhBlob(blob, nama) {
    var tautan = document.createElement('a');
    var alamat = URL.createObjectURL(blob);
    tautan.href = alamat;
    tautan.download = nama;
    document.body.appendChild(tautan);
    tautan.click();
    tautan.remove();
    setTimeout(function () { URL.revokeObjectURL(alamat); }, 10000);
  }

  globalThis.Yatabu = Object.assign(globalThis.Yatabu || {}, {
    QrPdf: {
      pt: pt, QUIET: QUIET, TINGGI_LABEL: TINGGI_LABEL, VERSI_PDFJS: VERSI_PUSTAKA_PDFJS,
      buatMatriks: buatMatriks, qrKeSvg: qrKeSvg, qrKeKanvas: qrKeKanvas, kanvasKePng: kanvasKePng, bacaKanvas: bacaKanvas,
      petaVisual: petaVisual, matriksBingkai: matriksBingkai, ukuranBlok: ukuranBlok, posisiPreset: posisiPreset, jepit: jepit,
      sisipkanQr: sisipkanQr, bukaPdf: bukaPdf, gambarHalaman: gambarHalaman, ujiBacaQr: ujiBacaQr,
      periksaPdfDasar: periksaPdfDasar, sha256Hex: sha256Hex, unduhBlob: unduhBlob
    }
  });
})();
