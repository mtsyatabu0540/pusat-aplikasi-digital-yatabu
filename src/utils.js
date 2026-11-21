// Fungsi pembantu bersama dan bentuk respons JSON standar. Tidak bergantung pada modul lain.
//
// Sukses : { "ok": true, "data": ... }
// Gagal  : { "ok": false, "kode": "...", "pesan": "...", "ref": "XXXXXXXX", "rincian": [...]? }
// Bentuk ini sama dengan sistem Apps Script lama.

const HEADER_JSON = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff'
};

/** Kode rujukan 8 karakter untuk melacak galat (setara kode rujukan di sistem lama). */
export function buatRef() {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
}

/** Waktu ISO 8601 zona Asia/Jakarta, contoh 2026-11-17T14:05:00+07:00. Jakarta tidak memakai waktu musim panas. */
export function sekarangIso(tanggal = new Date()) {
  const wib = new Date(tanggal.getTime() + 7 * 3600 * 1000);
  return wib.toISOString().slice(0, 19) + '+07:00';
}

export function jsonResponse(isi, status = 200, headerTambahan = {}) {
  return new Response(JSON.stringify(isi), {
    status,
    headers: { ...HEADER_JSON, ...headerTambahan }
  });
}

/** Respons sukses API. */
export function sukses(data, status = 200) {
  return jsonResponse({ ok: true, data }, status);
}

/** Respons galat API. `rincian` berisi daftar { field, pesan } untuk galat validasi. */
export function galat(status, kode, pesan, ref, rincian = null, headerTambahan = {}) {
  const badan = { ok: false, kode, pesan, ref };
  if (rincian) { badan.rincian = rincian; }
  return jsonResponse(badan, status, headerTambahan);
}
