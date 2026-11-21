// Validasi request: pembacaan badan JSON yang aman, pembersihan teks, dan validasi berbasis skema.

import { galatInput, permintaanSalah, terlaluBesar, jenisMediaSalah } from './errors.js';

export const BATAS_BADAN_BYTE = 20000;

/** Membuang karakter kontrol dan karakter tak terlihat, lalu merapikan spasi. */
export function sanitasiTeks(nilai) {
  if (nilai === null || nilai === undefined) { return ''; }
  return String(nilai)
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function bacaTeksBerbatas(request, maksByte) {
  if (!request.body) { return ''; }
  const pembaca = request.body.getReader();
  const potongan = [];
  let total = 0;
  for (;;) {
    const { done, value } = await pembaca.read();
    if (done) { break; }
    total += value.byteLength;
    if (total > maksByte) {
      await pembaca.cancel();
      throw terlaluBesar(maksByte);
    }
    potongan.push(value);
  }
  const gabungan = new Uint8Array(total);
  let posisi = 0;
  for (const p of potongan) { gabungan.set(p, posisi); posisi += p.byteLength; }
  return new TextDecoder('utf-8', { fatal: true }).decode(gabungan);
}

/** Membaca badan permintaan sebagai objek JSON. Menolak jenis media, ukuran, dan bentuk yang salah. */
export async function bacaJson(request, maksByte = BATAS_BADAN_BYTE) {
  const jenis = (request.headers.get('content-type') || '').toLowerCase();
  if (!jenis.startsWith('application/json')) { throw jenisMediaSalah(); }
  const deklarasi = Number(request.headers.get('content-length'));
  if (Number.isFinite(deklarasi) && deklarasi > maksByte) { throw terlaluBesar(maksByte); }

  let data;
  try {
    data = JSON.parse(await bacaTeksBerbatas(request, maksByte));
  } catch (e) {
    if (e && e.kode === 'PERMINTAAN_TERLALU_BESAR') { throw e; }
    throw permintaanSalah('JSON_TIDAK_VALID', 'Isi permintaan bukan JSON yang valid.');
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw permintaanSalah('JSON_TIDAK_VALID', 'Isi permintaan harus berupa objek JSON.');
  }
  return data;
}

function adalahObjekBiasa(x) {
  return x !== null && typeof x === 'object' && !Array.isArray(x);
}

/**
 * Validasi berbasis skema. Skema: { namaField: aturan }.
 * Aturan: { tipe: 'string' | 'number' | 'integer' | 'boolean' | 'enum' | 'objek',
 *           wajib?, min?, maks?, pola?, nilai? (untuk enum), bawaan?, label? }.
 * Field yang tidak ada di skema ditolak. Opsi koersi mengubah teks menjadi angka atau boolean (untuk query string).
 * Mengembalikan objek bersih berisi hanya field di skema, atau melempar galat 422 dengan rincian per field.
 */
export function validasi(skema, data, { koersi = false } = {}) {
  const rincian = [];
  const hasil = {};
  const sumber = adalahObjekBiasa(data) ? data : {};

  for (const nama of Object.keys(sumber)) {
    if (!Object.prototype.hasOwnProperty.call(skema, nama)) {
      rincian.push({ field: nama, pesan: 'Field tidak dikenal.' });
    }
  }

  for (const [nama, aturan] of Object.entries(skema)) {
    const label = aturan.label || nama;
    let nilai = Object.prototype.hasOwnProperty.call(sumber, nama) ? sumber[nama] : undefined;

    if (typeof nilai === 'string' && aturan.tipe !== 'objek') { nilai = aturan.tipe === 'string' ? sanitasiTeks(nilai) : nilai.trim(); }
    if (nilai === undefined || nilai === null || nilai === '') {
      if (aturan.wajib) { rincian.push({ field: nama, pesan: `${label} wajib diisi.` }); }
      else if (aturan.bawaan !== undefined) { hasil[nama] = aturan.bawaan; }
      continue;
    }

    const salah = (pesan) => rincian.push({ field: nama, pesan });
    switch (aturan.tipe) {
      case 'string': {
        if (typeof nilai !== 'string') { salah(`${label} harus berupa teks.`); break; }
        if (aturan.min !== undefined && nilai.length < aturan.min) { salah(`${label} minimal ${aturan.min} karakter.`); break; }
        if (aturan.maks !== undefined && nilai.length > aturan.maks) { salah(`${label} maksimal ${aturan.maks} karakter.`); break; }
        if (aturan.pola && !aturan.pola.test(nilai)) { salah(`${label} tidak sesuai format.`); break; }
        hasil[nama] = nilai;
        break;
      }
      case 'number':
      case 'integer': {
        if (koersi && typeof nilai === 'string' && /^-?\d+(\.\d+)?$/.test(nilai)) { nilai = Number(nilai); }
        if (typeof nilai !== 'number' || !Number.isFinite(nilai)) { salah(`${label} harus berupa angka.`); break; }
        if (aturan.tipe === 'integer' && !Number.isInteger(nilai)) { salah(`${label} harus berupa bilangan bulat.`); break; }
        if (aturan.min !== undefined && nilai < aturan.min) { salah(`${label} minimal ${aturan.min}.`); break; }
        if (aturan.maks !== undefined && nilai > aturan.maks) { salah(`${label} maksimal ${aturan.maks}.`); break; }
        hasil[nama] = nilai;
        break;
      }
      case 'boolean': {
        if (koersi && nilai === 'true') { nilai = true; }
        if (koersi && nilai === 'false') { nilai = false; }
        if (typeof nilai !== 'boolean') { salah(`${label} harus berupa true atau false.`); break; }
        hasil[nama] = nilai;
        break;
      }
      case 'enum': {
        if (!(aturan.nilai || []).includes(nilai)) { salah(`${label} harus salah satu dari: ${(aturan.nilai || []).join(', ')}.`); break; }
        hasil[nama] = nilai;
        break;
      }
      case 'objek': {
        if (!adalahObjekBiasa(nilai)) { salah(`${label} harus berupa objek.`); break; }
        hasil[nama] = nilai;
        break;
      }
      default:
        throw new Error(`Tipe skema tidak dikenal untuk field "${nama}": ${aturan.tipe}`);
    }
  }

  if (rincian.length) { throw galatInput('Data yang dikirim tidak valid.', rincian); }
  return hasil;
}

/** Validasi parameter query string (nilai angka dan boolean dikonversi dari teks). */
export function bacaQuery(url, skema) {
  return validasi(skema, Object.fromEntries(url.searchParams), { koersi: true });
}
