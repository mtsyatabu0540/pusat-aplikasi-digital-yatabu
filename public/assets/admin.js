// Pemanggil API admin untuk halaman dashboard. Semua jawaban dikembalikan dalam bentuk { ok, ... }, tidak pernah melempar.
// Sesi Cloudflare Access yang berakhir membuat permintaan dialihkan ke halaman login Access. Pengalihan itu
// tidak diikuti (redirect: 'manual'), lalu pengguna diberi tahu agar memuat ulang halaman untuk masuk kembali.
(function () {
  'use strict';

  async function panggilAdmin(aksi, payload) {
    let r;
    try {
      r = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ action: aksi, payload: payload || {} }),
        cache: 'no-store',
        credentials: 'same-origin',
        redirect: 'manual'
      });
    } catch (e) {
      return { ok: false, kode: 'JARINGAN', pesan: 'Tidak dapat menghubungi server. Periksa koneksi Anda.' };
    }
    if (r.type === 'opaqueredirect' || (r.status >= 300 && r.status < 400)) {
      return { ok: false, kode: 'SESI_BERAKHIR', pesan: 'Sesi masuk Anda berakhir. Muat ulang halaman untuk masuk kembali.' };
    }
    let json = null;
    try { json = await r.json(); } catch (e) { json = null; }
    if (!json || typeof json.ok !== 'boolean') {
      return { ok: false, kode: 'RESPONS_TIDAK_DIKENAL', pesan: 'Server memberi jawaban yang tidak dikenali (HTTP ' + r.status + ').' };
    }
    return json;
  }

  globalThis.Yatabu = Object.assign(globalThis.Yatabu || {}, { panggilAdmin: panggilAdmin });
})();
