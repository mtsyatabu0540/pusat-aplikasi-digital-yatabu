// Penyimpanan berkas di Cloudflare R2. Bucket bersifat privat: berkas hanya keluar lewat Worker.
// Kunci objek acak (dokumen/<64 heksadesimal>) tidak diturunkan dari ID dokumen, nomor surat, atau kode verifikasi,
// dan tidak pernah ditampilkan ke publik.

import { GalatAplikasi } from './errors.js';

export const BATAS_BAWAAN = { ASLI: 10485760, FINAL: 15728640 };
export const BATAS_MUTLAK_BYTE = 52428800;
export const AWALAN_KUNCI = 'dokumen/';
export const POLA_KUNCI = /^dokumen\/[0-9a-f]{64}$/;
const POLA_SHA256 = /^[0-9a-f]{64}$/;

function ambilBucket(env) {
  if (!env || !env.BUCKET) {
    throw new GalatAplikasi(503, 'BUCKET_BELUM_DIKONFIGURASI', 'Penyimpanan berkas (R2) belum dikonfigurasi.');
  }
  return env.BUCKET;
}

export function heks(buffer) {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Kunci objek acak 256 bit. */
export function buatKunciObjek() {
  const bita = new Uint8Array(32);
  crypto.getRandomValues(bita);
  return AWALAN_KUNCI + heks(bita);
}

/**
 * Memvalidasi berkas PDF: jenis, tipe konten, tidak kosong, batas ukuran, dan tanda "%PDF-" pada 1024 byte pertama.
 * Mengembalikan Uint8Array.
 */
export function validasiBerkasPdf({ data, jenis, tipeKonten, batasByte }) {
  if (!BATAS_BAWAAN[jenis]) { throw new GalatAplikasi(422, 'JENIS_BERKAS_TIDAK_VALID', 'Jenis berkas harus ASLI atau FINAL.'); }
  const bita = data instanceof Uint8Array ? data : (data instanceof ArrayBuffer ? new Uint8Array(data) : null);
  if (!bita) { throw new GalatAplikasi(422, 'BERKAS_TIDAK_VALID', 'Isi berkas tidak valid.'); }
  if (!String(tipeKonten || '').trim().toLowerCase().startsWith('application/pdf')) {
    throw new GalatAplikasi(415, 'JENIS_BERKAS_TIDAK_DIDUKUNG', 'Hanya berkas PDF (application/pdf) yang diterima.');
  }
  if (bita.byteLength === 0) { throw new GalatAplikasi(422, 'BERKAS_KOSONG', 'Berkas kosong.'); }
  const maks = Math.min(batasByte || BATAS_BAWAAN[jenis], BATAS_MUTLAK_BYTE);
  if (bita.byteLength > maks) {
    throw new GalatAplikasi(413, 'BERKAS_TERLALU_BESAR', `Ukuran berkas melebihi batas ${Math.round(maks / 1048576 * 10) / 10} MB.`);
  }
  let kepala = '';
  const n = Math.min(1024, bita.byteLength);
  for (let i = 0; i < n; i++) { kepala += String.fromCharCode(bita[i]); }
  if (!kepala.includes('%PDF-')) { throw new GalatAplikasi(422, 'BUKAN_PDF', 'Isi berkas bukan PDF yang valid.'); }
  return bita;
}

/**
 * Menyimpan PDF ke R2 dengan kunci acak. R2 sendiri memeriksa SHA-256 saat menyimpan, jadi berkas rusak atau
 * hash yang tidak cocok ditolak. Bila sha256 tidak diberikan, Worker menghitungnya (untuk berkas besar,
 * kirim hash dari klien agar hemat CPU).
 */
export async function simpanObjek(env, { jenis, data, tipeKonten, sha256, batasByte }) {
  const bucket = ambilBucket(env);
  const bita = validasiBerkasPdf({ data, jenis, tipeKonten, batasByte });
  let hash = sha256 === undefined || sha256 === null || sha256 === '' ? null : String(sha256).trim().toLowerCase();
  if (hash !== null && !POLA_SHA256.test(hash)) {
    throw new GalatAplikasi(422, 'HASH_TIDAK_VALID', 'SHA-256 harus berupa 64 karakter heksadesimal.');
  }
  if (hash === null) { hash = heks(await crypto.subtle.digest('SHA-256', bita)); }

  const kunci = buatKunciObjek();
  try {
    await bucket.put(kunci, bita, {
      sha256: hash,
      httpMetadata: { contentType: 'application/pdf' },
      customMetadata: { jenis }
    });
  } catch (e) {
    if (/checksum|sha-?256|10037/i.test(String((e && e.message) || e))) {
      throw new GalatAplikasi(422, 'HASH_BERKAS_TIDAK_COCOK', 'SHA-256 yang dikirim tidak sama dengan isi berkas. Unggah ulang.');
    }
    throw e;
  }
  return { kunci, sha256: hash, ukuran: bita.byteLength };
}

function namaAman(nama) {
  const bersih = String(nama || 'dokumen').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80);
  return bersih || 'dokumen';
}

/** Mengalirkan PDF dari R2 sebagai Response. Kunci objek tidak pernah muncul di respons. */
export async function ambilObjek(env, kunci, { namaBerkas = 'dokumen', lampiran = false } = {}) {
  const bucket = ambilBucket(env);
  if (!POLA_KUNCI.test(String(kunci))) { throw new GalatAplikasi(404, 'BERKAS_TIDAK_DITEMUKAN', 'Berkas tidak ditemukan.'); }
  const objek = await bucket.get(kunci);
  if (!objek) { throw new GalatAplikasi(404, 'BERKAS_TIDAK_DITEMUKAN', 'Berkas tidak ditemukan.'); }
  return new Response(objek.body, {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-length': String(objek.size),
      'content-disposition': `${lampiran ? 'attachment' : 'inline'}; filename="${namaAman(namaBerkas)}.pdf"`,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'cross-origin-resource-policy': 'same-origin',
      'content-security-policy': "frame-ancestors 'none'"
    }
  });
}

export async function hapusObjek(env, kunci) {
  const bucket = ambilBucket(env);
  if (!POLA_KUNCI.test(String(kunci))) { return; }
  await bucket.delete(kunci);
}

/**
 * Memeriksa objek tanpa membaca isinya: ada atau tidak, ukuran, dan checksum SHA-256 yang disimpan R2.
 * Gagal tertutup: tanpa checksum SHA-256 hasilnya tidak cocok.
 */
export async function periksaObjek(env, kunci, sha256Diharapkan) {
  const bucket = ambilBucket(env);
  if (!POLA_KUNCI.test(String(kunci))) { return { ada: false, cocok: false }; }
  const objek = await bucket.head(kunci);
  if (!objek) { return { ada: false, cocok: false }; }
  const tersimpan = objek.checksums && objek.checksums.sha256 ? heks(objek.checksums.sha256) : null;
  return { ada: true, ukuran: objek.size, cocok: tersimpan !== null && tersimpan === String(sha256Diharapkan).toLowerCase() };
}

/** Mencari objek di R2 yang tidak dirujuk database dan lebih tua dari usiaMinimumMs. Hanya melaporkan, tidak menghapus. */
export async function cariObjekYatim(env, kunciDipakai, { usiaMinimumMs = 3600000, maksPeriksa = 10000 } = {}) {
  const bucket = ambilBucket(env);
  const yatim = [];
  let diperiksa = 0;
  let kursor;
  do {
    const halaman = await bucket.list({ prefix: AWALAN_KUNCI, limit: 1000, cursor: kursor });
    for (const o of halaman.objects) {
      diperiksa++;
      const tua = Date.now() - new Date(o.uploaded).getTime() > usiaMinimumMs;
      if (tua && !kunciDipakai.has(o.key)) { yatim.push(o.key); }
    }
    kursor = halaman.truncated ? halaman.cursor : undefined;
  } while (kursor && diperiksa < maksPeriksa);
  return { diperiksa, yatim };
}
