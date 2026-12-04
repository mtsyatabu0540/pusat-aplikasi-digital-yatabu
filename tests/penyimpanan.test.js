// Uji penyimpanan R2 dan layanan berkas dokumen, memakai SQLite (D1 palsu) dan R2 palsu di memori.
// Butuh Node.js 22.13 atau lebih baru untuk bagian yang memakai database.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buatR2Palsu } from './helpers/r2-palsu.js';
import { buatPdfUji, sha256Hex } from './helpers/pdf-uji.js';
import * as S from '../src/storage.js';

let buatD1Sqlite = null;
try { ({ buatD1Sqlite } = await import('./helpers/d1-sqlite.js')); } catch (e) { /* node:sqlite tidak tersedia */ }
const lewati = buatD1Sqlite ? false : 'butuh Node.js 22.13+ (node:sqlite)';

const { buatPengguna } = await import('../src/data/users.js');
const D = await import('../src/data/documents.js');
const B = await import('../src/data/berkas.js');
const { ubahSetelan } = await import('../src/data/settings.js');
const { PELAKU_SISTEM, pelakuDari } = await import('../src/data/db.js');

const SURAT = (ubah = {}) => ({
  nomorSurat: '001/MTs.YTB/XI/2026', perihal: 'Surat uji penyimpanan', kategori: 'Keputusan', tanggalSurat: '20-11-2026',
  namaPenandatangan: 'Kepala Uji', jabatanPenandatangan: 'Kepala Madrasah', ...ubah
});
const PDF = 'application/pdf';
async function galatDari(janji) { try { await janji; } catch (e) { return e; } assert.fail('seharusnya melempar galat'); }

async function siapkan() {
  const env = { DB: buatD1Sqlite(), BUCKET: buatR2Palsu() };
  const admin = pelakuDari(await buatPengguna(env, { email: 'admin@contoh.id', nama: 'Admin', peran: 'ADMIN' }, PELAKU_SISTEM));
  return { env, admin };
}

// ---------- Penyimpanan R2 ----------
test('R2: PDF sah disimpan dengan kunci acak, hash benar, dan metadata minimal', async () => {
  const env = { BUCKET: buatR2Palsu() };
  const data = buatPdfUji('sah');
  const hasil = await S.simpanObjek(env, { jenis: 'FINAL', data, tipeKonten: 'application/pdf; charset=binary', sha256: await sha256Hex(data) });
  assert.match(hasil.kunci, /^dokumen\/[0-9a-f]{64}$/);
  assert.equal(hasil.ukuran, data.byteLength);
  assert.equal(hasil.sha256, await sha256Hex(data));
  const tersimpan = env.BUCKET.isi.get(hasil.kunci);
  assert.equal(tersimpan.httpMetadata.contentType, 'application/pdf');
  assert.deepEqual(tersimpan.customMetadata, { jenis: 'FINAL' }, 'hanya jenis berkas yang dicatat sebagai metadata');
  assert.deepEqual(new Uint8Array(await (await env.BUCKET.get(hasil.kunci)).arrayBuffer()), data);
});

test('R2: kunci objek acak, unik, dan tidak dapat diturunkan dari data apa pun', async () => {
  const env = { BUCKET: buatR2Palsu() };
  const data = buatPdfUji('acak');
  const kunci = new Set();
  for (let i = 0; i < 60; i++) { kunci.add((await S.simpanObjek(env, { jenis: 'ASLI', data, tipeKonten: PDF })).kunci); }
  assert.equal(kunci.size, 60, 'berkas yang sama diunggah berulang tetap mendapat kunci berbeda');
  for (const k of kunci) { assert.ok(S.POLA_KUNCI.test(k)); }
  assert.notEqual(S.buatKunciObjek(), S.buatKunciObjek());
});

test('R2: hash dihitung bila tidak diberikan, dan hash yang salah atau rusak ditolak', async () => {
  const env = { BUCKET: buatR2Palsu() };
  const data = buatPdfUji('hash');
  const tanpa = await S.simpanObjek(env, { jenis: 'ASLI', data, tipeKonten: PDF });
  assert.equal(tanpa.sha256, await sha256Hex(data));
  const huruf = await S.simpanObjek(env, { jenis: 'ASLI', data, tipeKonten: PDF, sha256: (await sha256Hex(data)).toUpperCase() });
  assert.equal(huruf.sha256, await sha256Hex(data), 'huruf besar dinormalkan');

  const jumlahSebelum = env.BUCKET.isi.size;
  let e = await galatDari(S.simpanObjek(env, { jenis: 'ASLI', data, tipeKonten: PDF, sha256: 'a'.repeat(64) }));
  assert.equal(e.kode, 'HASH_BERKAS_TIDAK_COCOK');
  assert.equal(e.status, 422);
  for (const buruk of ['pendek', 'z'.repeat(64), 'a'.repeat(63)]) {
    e = await galatDari(S.simpanObjek(env, { jenis: 'ASLI', data, tipeKonten: PDF, sha256: buruk }));
    assert.equal(e.kode, 'HASH_TIDAK_VALID');
  }
  assert.equal(env.BUCKET.isi.size, jumlahSebelum, 'tidak ada objek yang tersimpan dari permintaan yang ditolak');
});

test('R2: jenis, tipe konten, ukuran, dan isi berkas divalidasi sebelum menyentuh bucket', async () => {
  const env = { BUCKET: buatR2Palsu() };
  const pdf = buatPdfUji('valid', 3000);
  const kode = async (opsi) => (await galatDari(S.simpanObjek(env, { jenis: 'FINAL', data: pdf, tipeKonten: PDF, ...opsi }))).kode;
  assert.equal(await kode({ jenis: 'LAIN' }), 'JENIS_BERKAS_TIDAK_VALID');
  assert.equal(await kode({ tipeKonten: 'image/png' }), 'JENIS_BERKAS_DIDUKUNG'.replace('BERKAS_DIDUKUNG', 'BERKAS_TIDAK_DIDUKUNG'));
  assert.equal(await kode({ tipeKonten: undefined }), 'JENIS_BERKAS_TIDAK_DIDUKUNG');
  assert.equal(await kode({ tipeKonten: 'text/html' }), 'JENIS_BERKAS_TIDAK_DIDUKUNG');
  assert.equal(await kode({ data: new Uint8Array(0) }), 'BERKAS_KOSONG');
  assert.equal(await kode({ data: 'teks biasa' }), 'BERKAS_TIDAK_VALID');
  assert.equal(await kode({ data: null }), 'BERKAS_TIDAK_VALID');
  assert.equal(await kode({ data: new TextEncoder().encode('<html>bukan pdf</html>'.repeat(50)) }), 'BUKAN_PDF');
  assert.equal(await kode({ data: new TextEncoder().encode('x'.repeat(2000) + '%PDF-1.4') }), 'BUKAN_PDF', 'tanda PDF di luar 1024 byte pertama ditolak');
  assert.equal(await kode({ batasByte: 1000 }), 'BERKAS_TERLALU_BESAR');
  const besar = new Uint8Array(S.BATAS_BAWAAN.ASLI + 1);
  besar.set(new TextEncoder().encode('%PDF-1.4'));
  assert.equal((await galatDari(S.simpanObjek(env, { jenis: 'ASLI', data: besar, tipeKonten: PDF }))).status, 413);
  assert.equal(env.BUCKET.isi.size, 0, 'tidak ada objek tersimpan');
  const ok = await S.simpanObjek(env, { jenis: 'FINAL', data: pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength), tipeKonten: PDF });
  assert.equal(ok.ukuran, pdf.byteLength, 'ArrayBuffer juga diterima');
});

test('R2: batas ukuran final lebih longgar dari asli dan tidak pernah melewati batas mutlak', async () => {
  assert.ok(S.BATAS_BAWAAN.FINAL > S.BATAS_BAWAAN.ASLI);
  const pdf = buatPdfUji('x');
  assert.doesNotThrow(() => S.validasiBerkasPdf({ data: pdf, jenis: 'ASLI', tipeKonten: PDF, batasByte: 999999999 }));
  const besar = new Uint8Array(S.BATAS_MUTLAK_BYTE + 1);
  besar.set(new TextEncoder().encode('%PDF-1.4'));
  assert.throws(() => S.validasiBerkasPdf({ data: besar, jenis: 'FINAL', tipeKonten: PDF, batasByte: 999999999 }), (e) => e.status === 413);
});

test('R2: binding yang belum dikonfigurasi memberi 503 yang jelas, bukan galat tak terduga', async () => {
  for (const env of [{}, { BUCKET: undefined }, null]) {
    const e = await galatDari(S.simpanObjek(env, { jenis: 'FINAL', data: buatPdfUji('x'), tipeKonten: PDF }));
    assert.equal(e.status, 503);
    assert.equal(e.kode, 'BUCKET_BELUM_DIKONFIGURASI');
  }
  assert.equal((await galatDari(S.ambilObjek({}, 'dokumen/' + 'a'.repeat(64)))).status, 503);
});

test('R2: pengambilan berkas lewat Worker, header aman, kunci tidak bocor, nama berkas disanitasi', async () => {
  const env = { BUCKET: buatR2Palsu() };
  const data = buatPdfUji('ambil', 5000);
  const { kunci } = await S.simpanObjek(env, { jenis: 'FINAL', data, tipeKonten: PDF });
  const r = await S.ambilObjek(env, kunci, { namaBerkas: '../../etc/passwd "001/MTs" \r\nX-Injeksi: 1' });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'application/pdf');
  assert.equal(r.headers.get('content-length'), String(data.byteLength));
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-injeksi'), null);
  const disposisi = r.headers.get('content-disposition');
  assert.match(disposisi, /^inline; filename="[A-Za-z0-9._-]+\.pdf"$/);
  assert.ok(!disposisi.includes('/') && !disposisi.includes('..\\'), disposisi);
  for (const [, nilai] of r.headers) { assert.ok(!nilai.includes(kunci.slice(8)), 'kunci objek bocor di header'); }
  assert.deepEqual(new Uint8Array(await r.arrayBuffer()), data);
  assert.match((await S.ambilObjek(env, kunci, { lampiran: true })).headers.get('content-disposition'), /^attachment;/);
});

test('R2: berkas yang tidak ada atau kunci berformat salah memberi 404 tanpa menyentuh bucket', async () => {
  const env = { BUCKET: buatR2Palsu() };
  let panggilan = 0;
  const asli = env.BUCKET.get; env.BUCKET.get = async (k) => { panggilan++; return asli(k); };
  for (const k of ['dokumen/' + 'a'.repeat(64), 'dokumen/../rahasia', '../dokumen/' + 'a'.repeat(64), '', undefined, 'dokumen/' + 'A'.repeat(64)]) {
    const e = await galatDari(S.ambilObjek(env, k));
    assert.equal(e.status, 404, String(k));
    assert.equal(e.kode, 'BERKAS_TIDAK_DITEMUKAN');
  }
  assert.equal(panggilan, 1, 'hanya kunci berformat benar yang sampai ke bucket');
});

test('R2: hapus, periksa checksum (gagal tertutup), dan pencarian objek yatim', async () => {
  const env = { BUCKET: buatR2Palsu() };
  const data = buatPdfUji('periksa');
  const hash = await sha256Hex(data);
  const { kunci } = await S.simpanObjek(env, { jenis: 'FINAL', data, tipeKonten: PDF, sha256: hash });
  assert.deepEqual(await S.periksaObjek(env, kunci, hash), { ada: true, ukuran: data.byteLength, cocok: true });
  assert.equal((await S.periksaObjek(env, kunci, 'f'.repeat(64))).cocok, false);
  assert.deepEqual(await S.periksaObjek(env, 'dokumen/' + 'c'.repeat(64), hash), { ada: false, cocok: false });
  const tanpaChecksum = 'dokumen/' + 'd'.repeat(64);
  await env.BUCKET.put(tanpaChecksum, data);
  assert.equal((await S.periksaObjek(env, tanpaChecksum, hash)).cocok, false, 'tanpa checksum SHA-256 tidak dianggap cocok');

  const lama = 'dokumen/' + 'e'.repeat(64);
  await env.BUCKET.put(lama, data, { diunggahPada: new Date(Date.now() - 3 * 3600000) });
  const dipakai = new Set([kunci]);
  const yatim = await S.cariObjekYatim(env, dipakai);
  assert.deepEqual(yatim.yatim, [lama], 'objek lama tanpa rujukan dilaporkan; objek baru (mungkin sedang diunggah) tidak');
  assert.equal(yatim.diperiksa, 3, "tiga objek tersimpan: kunci sah, objek tanpa checksum, dan objek lama");
  await S.hapusObjek(env, lama);
  await S.hapusObjek(env, 'bukan-kunci-sah');
  assert.equal(env.BUCKET.isi.has(lama), false);
});

// ---------- Layanan berkas dokumen (D1 + R2) ----------
test('layanan: menyimpan dan mengambil dokumen dari pembuatan draf sampai terbit, byte persis sama', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const asli = buatPdfUji('asli', 4000);
  const final = buatPdfUji('final dengan QR', 6000);
  const dok = (await D.buatDraf(env, SURAT(), admin, 'R')).dokumen;

  const setelahAsli = await B.simpanBerkasDokumen(env, { documentId: dok.documentId, jenis: 'ASLI', data: asli, tipeKonten: PDF, sha256: await sha256Hex(asli), pelaku: admin, ref: 'R' });
  assert.equal(setelahAsli.versi[0].punyaAsli, true);
  assert.equal(setelahAsli.versi[0].ukuranAsli, asli.byteLength);
  assert.equal(setelahAsli.versi[0].sha256Asli, await sha256Hex(asli));
  await B.simpanBerkasDokumen(env, { documentId: dok.documentId, jenis: 'FINAL', data: final, tipeKonten: PDF, pelaku: admin, ref: 'R' });
  const terbit = await D.aktifkanVersi(env, dok.documentId, admin, 'R');
  assert.equal(terbit.dokumen.status, 'ACTIVE');
  assert.equal(env.BUCKET.isi.size, 2);
  assert.ok(!JSON.stringify(terbit).includes('dokumen/'), 'kunci objek tidak ada di detail dokumen');

  const r = await B.ambilBerkasDokumen(env, { documentId: dok.documentId });
  assert.equal(r.status, 200);
  assert.deepEqual(new Uint8Array(await r.arrayBuffer()), final);
  assert.match(r.headers.get('content-disposition'), /^inline; filename="001_MTs.YTB_XI_2026-v1-final\.pdf"$/);
  const ra = await B.ambilBerkasDokumen(env, { documentId: dok.documentId, jenis: 'ASLI', versi: 1, lampiran: true });
  assert.deepEqual(new Uint8Array(await ra.arrayBuffer()), asli);

  const kunciFinal = D.ambilDokumenDetail && (await D.cariByKodeVerifikasi(env, terbit.versi[0].kodeVerifikasi)).versi.final_object_key;
  assert.equal((await S.periksaObjek(env, kunciFinal, terbit.versi[0].sha256Final)).cocok, true, 'checksum R2 sama dengan hash di D1');
});

test('layanan: mengganti berkas menghapus objek lama, dan hanya draf yang dapat menerima berkas', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const dok = (await D.buatDraf(env, SURAT(), admin)).dokumen;
  const kirim = (data, jenis = 'FINAL') => B.simpanBerkasDokumen(env, { documentId: dok.documentId, jenis, data, tipeKonten: PDF, pelaku: admin, ref: 'R' });
  await kirim(buatPdfUji('v1'));
  const kunciPertama = [...env.BUCKET.isi.keys()][0];
  await kirim(buatPdfUji('v2'));
  assert.equal(env.BUCKET.isi.size, 1, 'objek lama dihapus setelah diganti');
  assert.ok(!env.BUCKET.isi.has(kunciPertama));
  assert.equal((await galatDari(B.simpanBerkasDokumen(env, { documentId: 'DOK-ABCDEFGH23', jenis: 'FINAL', data: buatPdfUji('x'), tipeKonten: PDF, pelaku: admin }))).status, 404);
  assert.equal((await galatDari(B.simpanBerkasDokumen(env, { documentId: dok.documentId, jenis: 'LAIN', data: buatPdfUji('x'), tipeKonten: PDF, pelaku: admin }))).status, 422);
  await kirim(buatPdfUji('asli'), 'ASLI');
  await D.aktifkanVersi(env, dok.documentId, admin);
  const e = await galatDari(kirim(buatPdfUji('terlambat')));
  assert.equal(e.kode, 'TIDAK_ADA_DRAF');
  assert.equal(env.BUCKET.isi.size, 2, 'tidak ada objek baru dari permintaan yang ditolak');
});

test('layanan: berkas tidak valid tidak meninggalkan objek atau data, dan batas ukuran mengikuti pengaturan', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const dok = (await D.buatDraf(env, SURAT(), admin)).dokumen;
  const kirim = (data, ekstra = {}) => B.simpanBerkasDokumen(env, { documentId: dok.documentId, jenis: 'FINAL', data, tipeKonten: PDF, pelaku: admin, ref: 'R', ...ekstra });
  assert.equal((await galatDari(kirim(new TextEncoder().encode('bukan pdf')))).kode, 'BUKAN_PDF');
  assert.equal((await galatDari(kirim(buatPdfUji('x'), { tipeKonten: 'image/jpeg' }))).kode, 'JENIS_BERKAS_TIDAK_DIDUKUNG');
  assert.equal((await galatDari(kirim(buatPdfUji('x'), { sha256: 'b'.repeat(64) }))).kode, 'HASH_BERKAS_TIDAK_COCOK');
  assert.equal(env.BUCKET.isi.size, 0);
  assert.equal((await D.ambilDokumenDetail(env, dok.documentId)).versi[0].punyaFinal, false);

  await ubahSetelan(env, 'upload.max_final_bytes', '3000', admin);
  assert.equal((await galatDari(kirim(buatPdfUji('besar', 5000)))).kode, 'BERKAS_TERLALU_BESAR');
  assert.equal(env.BUCKET.isi.size, 0);
  await kirim(buatPdfUji('kecil', 2000));
  assert.equal(env.BUCKET.isi.size, 1);
});

test('layanan: bila pencatatan di D1 gagal, objek baru di R2 dibersihkan', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const dok = (await D.buatDraf(env, SURAT(), admin)).dokumen;
  const rusak = { ...env, DB: { ...env.DB, batch: async () => { throw new Error('D1 sedang bermasalah'); } } };
  const e = await galatDari(B.simpanBerkasDokumen(rusak, { documentId: dok.documentId, jenis: 'FINAL', data: buatPdfUji('x'), tipeKonten: PDF, pelaku: admin, ref: 'R' }));
  assert.match(e.message, /D1 sedang bermasalah/);
  assert.equal(env.BUCKET.isi.size, 0, 'objek yatim tidak tertinggal');
  assert.equal((await D.ambilDokumenDetail(env, dok.documentId)).versi[0].punyaFinal, false);
});

test('layanan: mengambil berkas yang belum ada atau milik dokumen lain memberi 404', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const dok = (await D.buatDraf(env, SURAT(), admin)).dokumen;
  assert.equal((await galatDari(B.ambilBerkasDokumen(env, { documentId: dok.documentId }))).status, 404, 'belum ada versi terbit');
  assert.equal((await galatDari(B.ambilBerkasDokumen(env, { documentId: dok.documentId, versi: 1 }))).kode, 'BERKAS_TIDAK_DITEMUKAN', 'draf belum punya berkas');
  assert.equal((await galatDari(B.ambilBerkasDokumen(env, { documentId: dok.documentId, versi: 9 }))).status, 404);
  assert.equal((await galatDari(B.ambilBerkasDokumen(env, { documentId: dok.documentId, jenis: 'LAIN' }))).status, 422);
  assert.equal((await galatDari(B.ambilBerkasDokumen(env, { documentId: 'DOK-ABCDEFGH23' }))).status, 404);
});

test('layanan: membatalkan draf menghapus data di D1 dan objek di R2', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const dok = (await D.buatDraf(env, SURAT(), admin)).dokumen;
  await B.simpanBerkasDokumen(env, { documentId: dok.documentId, jenis: 'ASLI', data: buatPdfUji('a'), tipeKonten: PDF, pelaku: admin });
  await B.simpanBerkasDokumen(env, { documentId: dok.documentId, jenis: 'FINAL', data: buatPdfUji('b'), tipeKonten: PDF, pelaku: admin });
  assert.equal(env.BUCKET.isi.size, 2);
  assert.deepEqual(await B.batalkanDrafDokumen(env, { documentId: dok.documentId, pelaku: admin, ref: 'R' }), { dibatalkan: true, dokumenDihapus: true });
  assert.equal(env.BUCKET.isi.size, 0);
  assert.equal((await galatDari(D.ambilDokumenDetail(env, dok.documentId))).status, 404);
});

test('layanan: revisi memiliki berkas sendiri dan berkas versi lama tetap utuh', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const dok = (await D.buatDraf(env, SURAT(), admin)).dokumen;
  const v1 = buatPdfUji('final v1', 3000);
  await B.simpanBerkasDokumen(env, { documentId: dok.documentId, jenis: 'ASLI', data: buatPdfUji('asli v1'), tipeKonten: PDF, pelaku: admin });
  await B.simpanBerkasDokumen(env, { documentId: dok.documentId, jenis: 'FINAL', data: v1, tipeKonten: PDF, pelaku: admin });
  await D.aktifkanVersi(env, dok.documentId, admin);
  await D.buatRevisi(env, dok.documentId, { alasanRevisi: 'Koreksi isi surat' }, admin);
  const v2 = buatPdfUji('final v2', 3500);
  await B.simpanBerkasDokumen(env, { documentId: dok.documentId, jenis: 'ASLI', data: buatPdfUji('asli v2'), tipeKonten: PDF, pelaku: admin });
  await B.simpanBerkasDokumen(env, { documentId: dok.documentId, jenis: 'FINAL', data: v2, tipeKonten: PDF, pelaku: admin });
  assert.equal(env.BUCKET.isi.size, 4);
  await D.aktifkanVersi(env, dok.documentId, admin);
  assert.deepEqual(new Uint8Array(await (await B.ambilBerkasDokumen(env, { documentId: dok.documentId })).arrayBuffer()), v2, 'tanpa nomor versi: versi terbit terbaru');
  assert.deepEqual(new Uint8Array(await (await B.ambilBerkasDokumen(env, { documentId: dok.documentId, versi: 1 })).arrayBuffer()), v1, 'versi lama tetap dapat diambil admin');
});
