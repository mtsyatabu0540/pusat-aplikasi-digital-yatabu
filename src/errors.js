// Galat aplikasi yang aman ditampilkan ke pengguna, dan penangan galat terpusat.
// Galat lain (bug, kegagalan layanan) tidak pernah dibocorkan: pengguna hanya menerima kode rujukan.

import { galat } from './utils.js';

export class GalatAplikasi extends Error {
  constructor(status, kode, pesan, rincian = null, header = {}) {
    super(pesan);
    this.name = 'GalatAplikasi';
    this.status = status;
    this.kode = kode;
    this.rincian = rincian;
    this.header = header;
  }
}

export const permintaanSalah = (kode, pesan) => new GalatAplikasi(400, kode, pesan);
export const galatInput = (pesan, rincian) => new GalatAplikasi(422, 'INPUT_TIDAK_VALID', pesan, rincian);
export const ruteTidakDitemukan = () => new GalatAplikasi(404, 'RUTE_TIDAK_DITEMUKAN', 'Rute API tidak ditemukan.');
export const terlaluBesar = (maksByte) => new GalatAplikasi(413, 'PERMINTAAN_TERLALU_BESAR', `Data yang dikirim melebihi batas ${maksByte} byte.`);
export const jenisMediaSalah = () => new GalatAplikasi(415, 'JENIS_MEDIA_TIDAK_DIDUKUNG', 'Gunakan Content-Type application/json.');
export const belumTersedia = (kode, pesan) => new GalatAplikasi(501, kode, pesan);
export const metodeTidakDiizinkan = (metodeBoleh) =>
  new GalatAplikasi(405, 'METODE_TIDAK_DIIZINKAN', `Gunakan metode ${metodeBoleh.join(' atau ')}.`, null, { allow: metodeBoleh.join(', ') });

/** Mengubah galat apa pun menjadi respons JSON standar. */
export function tanganiGalat(e, ref) {
  if (e instanceof GalatAplikasi) {
    return galat(e.status, e.kode, e.pesan, ref, e.rincian, e.header);
  }
  console.error(`[${ref}] ${e && e.stack ? e.stack : e}`);
  return galat(500, 'GALAT_INTERNAL', 'Terjadi kesalahan internal. Sampaikan kode rujukan ini kepada pemilik sistem.', ref);
}
