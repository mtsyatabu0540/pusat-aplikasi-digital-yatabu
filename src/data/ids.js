// Pembuat ID dan kunci. Semua memakai crypto.getRandomValues, tidak pernah Math.random.

const ALFABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 karakter tanpa I, O, 0, 1. 256 habis dibagi 32, jadi tanpa bias.

export const POLA_ID_DOKUMEN = /^DOK-[A-HJ-NP-Z2-9]{10}$/;
export const POLA_KODE_VERIFIKASI = /^YTB-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

function acak(panjang) {
  const bita = new Uint8Array(panjang);
  crypto.getRandomValues(bita);
  let hasil = '';
  for (const b of bita) { hasil += ALFABET[b % 32]; }
  return hasil;
}

/** Kunci utama baris (UUID v4, 122 bit acak). Tidak dapat ditebak dan tidak berurutan. */
export function idBaris() {
  return crypto.randomUUID();
}

/** ID dokumen yang tampil di antarmuka admin, contoh DOK-7KQ2M9XH4B. */
export function buatIdDokumen() {
  return 'DOK-' + acak(10);
}

/** Kode verifikasi per versi (dipakai pada QR), contoh YTB-ABCD-EF23-GH45. Format sama dengan ID lama. */
export function buatKodeVerifikasi() {
  const k = acak(12);
  return `YTB-${k.slice(0, 4)}-${k.slice(4, 8)}-${k.slice(8)}`;
}

/** Kunci pembanding nomor surat: huruf besar, tanpa spasi. */
export function kunciNomorSurat(nomor) {
  return String(nomor).toUpperCase().replace(/\s+/g, '');
}

export function normalisasiEmail(email) {
  return String(email || '').trim().toLowerCase();
}

/** Kunci pembanding email: alamat Gmail tanpa titik dan tanpa bagian setelah "+". */
export function kunciEmail(email) {
  const e = normalisasiEmail(email);
  const at = e.lastIndexOf('@');
  if (at < 1) { return e; }
  let lokal = e.slice(0, at);
  let domain = e.slice(at + 1);
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    lokal = lokal.split('+')[0].replace(/\./g, '');
    domain = 'gmail.com';
  }
  return lokal + '@' + domain;
}
