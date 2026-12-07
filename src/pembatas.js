// Pembatas laju sederhana di memori.
//
// BATASAN YANG HARUS DIPAHAMI: hitungan disimpan di memori satu instans (isolate) Worker. Cloudflare dapat menjalankan
// banyak instans, dan instans dapat dimulai ulang kapan saja, sehingga ini lapisan pengaman tambahan, bukan jaminan
// batas global. Batas global dipasang sebagai aturan rate limiting di dashboard Cloudflare (docs/AUTENTIKASI.md).
//
// Dipakai untuk: (1) menahan alamat yang berulang kali gagal login, (2) membatasi laju permintaan per pengguna,
// dan (3) mencegah log audit penolakan membengkak oleh permintaan berulang yang sama.

import { GalatAplikasi } from './errors.js';

const MAKS_ENTRI = 5000;
const jendela = new Map();

/** Hanya untuk pengujian. */
export function kosongkanPembatas() { jendela.clear(); }

function rapikan(sekarang) {
  if (jendela.size < MAKS_ENTRI) { return; }
  for (const [kunci, nilai] of jendela) {
    if (nilai.habis <= sekarang) { jendela.delete(kunci); }
  }
  // Bila masih penuh (banyak kunci aktif), buang yang paling lama masuk agar memori tetap terbatas.
  let lebih = jendela.size - (MAKS_ENTRI - 1000);
  for (const kunci of jendela.keys()) {
    if (lebih-- <= 0) { break; }
    jendela.delete(kunci);
  }
}

/** Menambah hitungan satu kunci dalam jendela waktu `ms`. Mengembalikan { n, habis } setelah penambahan. */
export function catatHit(kunci, ms, sekarang = Date.now()) {
  const ada = jendela.get(kunci);
  if (!ada || ada.habis <= sekarang) {
    rapikan(sekarang);
    const baru = { n: 1, habis: sekarang + ms };
    jendela.set(kunci, baru);
    return baru;
  }
  ada.n += 1;
  return ada;
}

/** Membaca hitungan tanpa menambah. Mengembalikan null bila tidak ada hitungan yang masih berlaku. */
export function lihatHit(kunci, sekarang = Date.now()) {
  const ada = jendela.get(kunci);
  return ada && ada.habis > sekarang ? ada : null;
}

export function galatTerlaluBanyak(habis, sekarang = Date.now()) {
  const detik = Math.max(1, Math.ceil((habis - sekarang) / 1000));
  return new GalatAplikasi(429, 'TERLALU_BANYAK_PERMINTAAN', 'Terlalu banyak permintaan. Coba lagi beberapa saat lagi.', null, { 'retry-after': String(detik) });
}

/** Menambah hitungan dan melempar 429 bila melebihi `maks` dalam jendela `ms`. */
export function batasi(kunci, maks, ms, sekarang = Date.now()) {
  const h = catatHit(kunci, ms, sekarang);
  if (h.n > maks) { throw galatTerlaluBanyak(h.habis, sekarang); }
  return h;
}
