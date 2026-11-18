// Fungsi pembantu bersama. Tidak bergantung pada modul lain.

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

/** Respons sukses API: { ok: true, data }. */
export function sukses(data, status = 200) {
  return jsonResponse({ ok: true, data }, status);
}

/** Respons galat API: { ok: false, kode, pesan, ref }. Bentuk ini sama dengan sistem lama. */
export function galat(status, kode, pesan, ref) {
  return jsonResponse({ ok: false, kode, pesan, ref }, status);
}

export function metodeTidakDiizinkan(ref, metodeBoleh) {
  return jsonResponse(
    { ok: false, kode: 'METODE_TIDAK_DIIZINKAN', pesan: `Gunakan metode ${metodeBoleh}.`, ref },
    405,
    { allow: metodeBoleh }
  );
}
