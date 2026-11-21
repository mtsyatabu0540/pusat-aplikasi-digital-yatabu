// Halaman verifikasi publik. Aturan utama: gagal tertutup. Tampilan VALID hanya muncul bila SEMUA syarat terpenuhi.
// Selama API verifikasi belum dikerjakan (Tahap 9), jawabannya selalu "tidak dapat diverifikasi".
(function () {
  'use strict';

  const ID_RE = /^YTB-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
  const STATUS = {
    VALID: { label: 'VALID', kelas: 'ok', ikon: 'centang' },
    DICABUT: { label: 'DICABUT', kelas: 'bahaya', ikon: 'silang' },
    TIDAK_DITEMUKAN: { label: 'TIDAK DITEMUKAN', kelas: 'netral', ikon: 'tanya' },
    TIDAK_DAPAT_DIVERIFIKASI: { label: 'TIDAK DAPAT DIVERIFIKASI', kelas: 'waspada', ikon: 'seru' },
    INTEGRITAS_TIDAK_SESUAI: { label: 'INTEGRITAS TIDAK SESUAI', kelas: 'bahaya', ikon: 'seru' }
  };
  const PESAN = {
    TIDAK_DITEMUKAN: 'ID verifikasi tidak terdaftar dalam sistem. Periksa kembali ID atau tautan, atau hubungi madrasah.',
    TIDAK_DAPAT_DIVERIFIKASI: 'Dokumen tidak dapat diverifikasi saat ini. Ini tidak berarti dokumen asli maupun palsu. Coba lagi nanti atau hubungi madrasah.'
  };
  const IKON = {
    centang: 'M7 12.5l3.2 3.2L17 9',
    silang: 'M8 8l8 8M16 8l-8 8',
    seru: 'M12 7v6.5M12 16.8v.4',
    tanya: 'M9.6 9.6a2.5 2.5 0 1 1 3.5 2.3c-.8.5-1.1 1-1.1 1.8M12 16.8v.4'
  };

  function hasilLokal(status, kode, pesan) {
    return {
      status: status, kode: kode, pesan: pesan || PESAN[status] || PESAN.TIDAK_DAPAT_DIVERIFIKASI, dokumen: null,
      integritas: { diperiksa: false, cocok: null, algoritma: 'SHA-256', hashTercatat: '', hashTerhitung: '' },
      tautanPdf: '', peringatan: '', waktuPeriksa: ''
    };
  }

  /** VALID hanya lolos bila pemeriksaan integritas dilakukan, cocok, dan dokumen sesuai ID. Selain itu menjadi TIDAK_DAPAT_DIVERIFIKASI. */
  function validasiRespons(r, id) {
    try {
      if (!r || typeof r !== 'object' || !Object.prototype.hasOwnProperty.call(STATUS, r.status)) {
        return hasilLokal('TIDAK_DAPAT_DIVERIFIKASI', 'RESPONS_TIDAK_VALID');
      }
      if (r.status === 'VALID') {
        const lengkap = r.integritas && r.integritas.diperiksa === true && r.integritas.cocok === true &&
          r.dokumen && r.dokumen.documentId === id;
        if (!lengkap) { return hasilLokal('TIDAK_DAPAT_DIVERIFIKASI', 'RESPONS_TIDAK_VALID'); }
      }
      return r;
    } catch (e) {
      return hasilLokal('TIDAK_DAPAT_DIVERIFIKASI', 'RESPONS_TIDAK_VALID');
    }
  }

  /** Hanya tautan same-origin di bawah /api/public/ yang boleh ditampilkan sebagai tautan PDF. */
  function tautanAman(tp) {
    return typeof tp === 'string' && tp.startsWith('/api/public/') ? tp : '';
  }

  async function tanyaServer(id) {
    const pengendali = new AbortController();
    const pewaktu = setTimeout(function () { pengendali.abort(); }, 60000);
    try {
      const r = await fetch('/api/public/verify?id=' + encodeURIComponent(id), { headers: { accept: 'application/json' }, cache: 'no-store', signal: pengendali.signal });
      let json = null;
      try { json = await r.json(); } catch (e) { json = null; }
      if (json && typeof json === 'object' && !Object.prototype.hasOwnProperty.call(json, 'status')) {
        return hasilLokal('TIDAK_DAPAT_DIVERIFIKASI', 'GALAT_PERMINTAAN', typeof json.pesan === 'string' ? json.pesan : undefined);
      }
      return json;
    } catch (e) {
      return hasilLokal('TIDAK_DAPAT_DIVERIFIKASI', 'JARINGAN');
    } finally {
      clearTimeout(pewaktu);
    }
  }

  function bangunIkon(Y, nama) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'ikon-status ikon');
    svg.setAttribute('aria-hidden', 'true');
    const jalur = document.createElementNS(ns, 'path');
    jalur.setAttribute('d', IKON[nama] || IKON.seru);
    svg.appendChild(jalur);
    return svg;
  }

  function fmtTanggal(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    return m ? m[3] + '-' + m[2] + '-' + m[1] : (iso || '-');
  }

  function baris(Y, dl, label, nilai, mono) {
    dl.appendChild(Y.el('dt', { teks: label }));
    dl.appendChild(Y.el('dd', { teks: nilai, class: mono ? 'mono' : null }));
  }

  function tampilkan(hasil, id) {
    const Y = globalThis.Yatabu;
    const h = validasiRespons(hasil, id);
    const st = STATUS[h.status];
    const wadah = document.getElementById('hasil');
    wadah.hidden = false;
    const kotak = document.getElementById('status-kotak');
    kotak.className = 'status-kotak ' + st.kelas;
    const ikon = document.getElementById('status-ikon');
    ikon.replaceChildren(bangunIkon(Y, st.ikon));
    document.getElementById('status-label').textContent = st.label;
    document.getElementById('status-pesan').textContent = h.pesan || PESAN.TIDAK_DAPAT_DIVERIFIKASI;

    const peringatan = document.getElementById('peringatan');
    peringatan.textContent = h.peringatan || '';
    peringatan.hidden = !h.peringatan;

    const kartuDok = document.getElementById('kartu-dokumen');
    const dl = document.getElementById('data-dokumen');
    dl.replaceChildren();
    const tampilData = h.dokumen && (h.status === 'VALID' || h.status === 'DICABUT' || h.status === 'INTEGRITAS_TIDAK_SESUAI');
    if (tampilData) {
      const d = h.dokumen;
      baris(Y, dl, 'Nomor surat', d.nomorSurat);
      baris(Y, dl, 'Perihal', d.perihal);
      baris(Y, dl, 'Tanggal surat', fmtTanggal(d.tanggalSurat));
      baris(Y, dl, 'Penandatangan', d.namaPenandatangan);
      baris(Y, dl, 'Jabatan', d.jabatanPenandatangan);
      if (d.namaPenandatangan2) { baris(Y, dl, 'Penandatangan 2', d.namaPenandatangan2); }
      if (d.jabatanPenandatangan2) { baris(Y, dl, 'Jabatan penandatangan 2', d.jabatanPenandatangan2); }
      baris(Y, dl, 'Dicatat sistem pada', Y.formatWaktu(d.tanggalPencatatan));
      if (d.versiDokumen > 1) { baris(Y, dl, 'Versi dokumen', String(d.versiDokumen)); }
      if (h.status === 'DICABUT' && d.tanggalPencabutan) { baris(Y, dl, 'Dicabut pada', fmtTanggal(d.tanggalPencabutan)); }
      baris(Y, dl, 'ID verifikasi', d.documentId, true);
    }
    kartuDok.hidden = !tampilData;

    const kartuInteg = document.getElementById('kartu-integritas');
    const di = document.getElementById('data-integritas');
    di.replaceChildren();
    const adaInteg = h.integritas && h.integritas.diperiksa === true;
    if (adaInteg) {
      baris(Y, di, 'Hasil pemeriksaan', h.integritas.cocok ? 'SESUAI: berkas sama dengan yang tercatat' : 'TIDAK SESUAI: berkas berbeda dari yang tercatat');
      baris(Y, di, 'Algoritma', h.integritas.algoritma || 'SHA-256');
      baris(Y, di, 'SHA-256 tercatat', h.integritas.hashTercatat, true);
      if (!h.integritas.cocok) { baris(Y, di, 'SHA-256 berkas saat ini', h.integritas.hashTerhitung, true); }
    }
    kartuInteg.hidden = !adaInteg;

    const tautan = h.status === 'VALID' ? tautanAman(h.tautanPdf) : '';
    const kartuPdf = document.getElementById('kartu-pdf');
    if (tautan) { document.getElementById('taut-pdf').setAttribute('href', tautan); }
    kartuPdf.hidden = !tautan;

    const waktu = Y.formatWaktu(h.waktuPeriksa);
    document.getElementById('waktu-periksa').textContent = waktu !== '-' ? 'Hasil pemeriksaan pada ' + waktu + '. Status ini berlaku pada saat pemeriksaan.' : '';
  }

  function tampilMemeriksa() {
    document.getElementById('hasil').hidden = false;
    document.getElementById('status-kotak').className = 'status-kotak memeriksa';
    document.getElementById('status-ikon').replaceChildren(globalThis.Yatabu.el('span', { class: 'putar' }));
    document.getElementById('status-label').textContent = 'Memeriksa dokumen...';
    document.getElementById('status-pesan').textContent = 'Memeriksa pendaftaran dan keutuhan berkas. Ini dapat memakan waktu beberapa detik.';
    ['peringatan', 'kartu-dokumen', 'kartu-integritas', 'kartu-pdf'].forEach(function (i) { document.getElementById(i).hidden = true; });
    document.getElementById('waktu-periksa').textContent = '';
  }

  let sedang = false;
  async function periksa(id) {
    if (sedang) { return; }
    sedang = true;
    const tombol = document.getElementById('tombol-periksa');
    tombol.disabled = true;
    tampilMemeriksa();
    try { tampilkan(await tanyaServer(id), id); } finally { sedang = false; tombol.disabled = false; }
  }

  function siapkan() {
    const masukan = document.getElementById('masukan-id');
    const galat = document.getElementById('galat-id');
    document.getElementById('form-id').addEventListener('submit', function (e) {
      e.preventDefault();
      const id = String(masukan.value || '').trim().toUpperCase();
      masukan.value = id;
      if (!ID_RE.test(id)) {
        masukan.setAttribute('aria-invalid', 'true');
        galat.textContent = 'Format ID tidak dikenali. Contoh: YTB-ABCD-EF23-GH45';
        return;
      }
      masukan.removeAttribute('aria-invalid');
      galat.textContent = '';
      history.replaceState(null, '', '/verification?id=' + encodeURIComponent(id));
      periksa(id);
    });

    const awal = new URLSearchParams(location.search).get('id');
    if (awal) {
      const id = awal.trim().toUpperCase().slice(0, 40);
      masukan.value = id;
      if (ID_RE.test(id)) { periksa(id); }
      else { tampilkan(hasilLokal('TIDAK_DITEMUKAN', 'ID_FORMAT'), id); }
    }
  }

  globalThis.VerifikasiUi = { validasiRespons: validasiRespons, tautanAman: tautanAman, ID_RE: ID_RE };
  if (typeof document !== 'undefined') { siapkan(); }
})();
