// Skrip bersama semua halaman: menu seluler dan pemeriksaan status layanan (GET /api/health).
// Tidak memakai innerHTML, sehingga tahan terhadap injeksi dan sesuai CSP (script-src 'self').
(function () {
  'use strict';

  const LABEL_BINDING = { terhubung: 'Terhubung', belum_dikonfigurasi: 'Belum dikonfigurasi', galat: 'Bermasalah' };
  const KODE_BINDING = { terhubung: 'ok', belum_dikonfigurasi: 'sebagian', galat: 'galat' };

  /** Membuat elemen DOM dengan aman. Teks selalu dimasukkan sebagai teks, bukan HTML. */
  function el(tag, atribut, anak) {
    const e = document.createElement(tag);
    Object.entries(atribut || {}).forEach(function ([k, v]) {
      if (v === null || v === undefined || v === false) { return; }
      if (k === 'teks') { e.textContent = v; } else if (k === 'class') { e.className = v; } else { e.setAttribute(k, v === true ? '' : v); }
    });
    (anak || []).forEach(function (a) {
      if (a !== null && a !== undefined) { e.appendChild(typeof a === 'string' ? document.createTextNode(a) : a); }
    });
    return e;
  }

  async function ambilHealth() {
    const pengendali = new AbortController();
    const pewaktu = setTimeout(function () { pengendali.abort(); }, 8000);
    try {
      const r = await fetch('/api/health', { headers: { accept: 'application/json' }, cache: 'no-store', signal: pengendali.signal });
      let json = null;
      try { json = await r.json(); } catch (e) { json = null; }
      return { httpStatus: r.status, json: json };
    } catch (e) {
      return { httpStatus: 0, json: null };
    } finally {
      clearTimeout(pewaktu);
    }
  }

  function ringkasanLayanan(hasil) {
    const data = hasil && hasil.json && hasil.json.data;
    if (!data || typeof data.status !== 'string') { return { kode: 'tidak-terjangkau', teks: 'Tidak dapat memeriksa layanan' }; }
    if (data.status === 'ok') { return { kode: 'ok', teks: 'Layanan aktif' }; }
    if (data.status === 'sebagian') { return { kode: 'sebagian', teks: 'Sebagian layanan belum dikonfigurasi' }; }
    return { kode: 'galat', teks: 'Layanan bermasalah' };
  }

  function bindingInfo(hasil, nama) {
    const data = hasil && hasil.json && hasil.json.data;
    const b = data && data.binding && data.binding[nama];
    const status = b && b.status;
    return { teks: LABEL_BINDING[status] || 'Tidak diketahui', kode: KODE_BINDING[status] || 'tidak-terjangkau' };
  }

  /** ISO 8601 menjadi "dd-MM-yyyy HH:mm WIB". Nilai yang tidak dikenal dikembalikan sebagai tanda hubung. */
  function formatWaktu(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso || '');
    return m ? m[3] + '-' + m[2] + '-' + m[1] + ' ' + m[4] + ':' + m[5] + ' WIB' : '-';
  }

  function siapkanMenu() {
    const tombol = document.querySelector('.menu-tombol');
    const menu = document.getElementById('menu-utama');
    if (!tombol || !menu) { return; }
    function tutup() { menu.classList.remove('terbuka'); tombol.setAttribute('aria-expanded', 'false'); }
    tombol.addEventListener('click', function () {
      const buka = !menu.classList.contains('terbuka');
      menu.classList.toggle('terbuka', buka);
      tombol.setAttribute('aria-expanded', buka ? 'true' : 'false');
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { tutup(); } });
    menu.addEventListener('click', function (e) { if (e.target.closest('a')) { tutup(); } });
  }

  async function isiStatusChip() {
    const chip = document.getElementById('status-layanan');
    if (!chip) { return; }
    const ringkas = ringkasanLayanan(await ambilHealth());
    chip.dataset.status = ringkas.kode;
    chip.textContent = ringkas.teks;
  }

  globalThis.Yatabu = { el: el, ambilHealth: ambilHealth, ringkasanLayanan: ringkasanLayanan, bindingInfo: bindingInfo, formatWaktu: formatWaktu };

  if (typeof document !== 'undefined') {
    siapkanMenu();
    isiStatusChip();
  }
})();
