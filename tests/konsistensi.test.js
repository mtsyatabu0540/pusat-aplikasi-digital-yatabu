import test from 'node:test';
import assert from 'node:assert/strict';
import { nilaiKonsistensi } from '../src/data/konsistensi.js';

const H1 = 'a'.repeat(64), H2 = 'b'.repeat(64);
const kode = (n) => `YTB-AAAA-BBBB-CC${n}${n}`;
function versi(n, status, extra = {}) {
  return { id: 'v' + n, version_number: n, status, verification_code: kode(n + 1),
    original_object_key: `dokumen/asli${n}`, original_sha256: H1, original_size_bytes: 10,
    final_object_key: `dokumen/final${n}`, final_sha256: H2, final_size_bytes: 20, ...extra };
}
const objekBaik = (daftar) => new Map(daftar.flatMap((v) => [
  [v.original_object_key, { ada: true, ukuran: v.original_size_bytes, sha256: v.original_sha256 }],
  [v.final_object_key, { ada: true, ukuran: v.final_size_bytes, sha256: v.final_sha256 }]
]));
const cari = (h, kode2) => h.pemeriksaan.find((x) => x.kode === kode2);

test('dokumen aktif dengan satu versi aktif: semua pemeriksaan lolos', () => {
  const v = [versi(1, 'ACTIVE')];
  const h = nilaiKonsistensi({ status: 'ACTIVE', current_version_id: 'v1' }, v, objekBaik(v));
  assert.equal(h.ok, true);
  assert.ok(cari(h, 'VERIFIKASI_PUBLIK').ok);
});

test('revisi: versi lama digantikan, versi baru aktif', () => {
  const v = [versi(1, 'SUPERSEDED'), versi(2, 'ACTIVE')];
  assert.equal(nilaiKonsistensi({ status: 'ACTIVE', current_version_id: 'v2' }, v, objekBaik(v)).ok, true);
});

test('dokumen aktif dengan revisi berupa draf tanpa berkas tetap konsisten', () => {
  const v = [versi(1, 'ACTIVE'), versi(2, 'DRAFT', { original_object_key: null, original_sha256: null, original_size_bytes: null, final_object_key: null, final_sha256: null, final_size_bytes: null })];
  assert.equal(nilaiKonsistensi({ status: 'ACTIVE', current_version_id: 'v1' }, v, objekBaik([v[0]])).ok, true);
});

test('dokumen dicabut konsisten bila versi terkini dicabut dan tidak ada yang aktif', () => {
  const v = [versi(1, 'REVOKED')];
  assert.equal(nilaiKonsistensi({ status: 'REVOKED', current_version_id: 'v1' }, v, objekBaik(v)).ok, true);
});

test('status dokumen ACTIVE tetapi versi terkini bukan versi aktif -> gagal', () => {
  const v = [versi(1, 'SUPERSEDED'), versi(2, 'ACTIVE')];
  const h = nilaiKonsistensi({ status: 'ACTIVE', current_version_id: 'v1' }, v, objekBaik(v));
  assert.equal(h.ok, false); assert.equal(cari(h, 'STATUS_KONSISTEN').ok, false);
});

test('dua versi aktif -> gagal', () => {
  const v = [versi(1, 'ACTIVE'), versi(2, 'ACTIVE')];
  const h = nilaiKonsistensi({ status: 'ACTIVE', current_version_id: 'v2' }, v, objekBaik(v));
  assert.equal(cari(h, 'SATU_AKTIF').ok, false);
});

test('celah nomor versi dan kode kembar terdeteksi', () => {
  const v = [versi(1, 'SUPERSEDED'), versi(3, 'ACTIVE', { verification_code: kode(2) })];
  const h = nilaiKonsistensi({ status: 'ACTIVE', current_version_id: 'v3' }, v, objekBaik(v));
  assert.equal(cari(h, 'NOMOR_VERSI').ok, false); assert.equal(cari(h, 'KODE_VERIFIKASI').ok, false);
});

test('berkas hilang, hash berbeda, ukuran berbeda, dan checksum kosong terdeteksi dan disebut per versi', () => {
  const v = [versi(1, 'SUPERSEDED'), versi(2, 'ACTIVE')];
  const o = objekBaik(v);
  o.delete('dokumen/asli1');
  o.set('dokumen/final1', { ada: true, ukuran: 20, sha256: 'c'.repeat(64) });
  o.set('dokumen/asli2', { ada: true, ukuran: 11, sha256: H1 });
  o.set('dokumen/final2', { ada: true, ukuran: 20, sha256: null });
  const h = nilaiKonsistensi({ status: 'ACTIVE', current_version_id: 'v2' }, v, o);
  const c = cari(h, 'BERKAS_TERSIMPAN');
  assert.equal(c.ok, false);
  for (const s of ['versi 1 PDF asli: berkas tidak ada', 'versi 1 PDF final: hash berbeda', 'versi 2 PDF asli: ukuran berbeda', 'versi 2 PDF final: checksum tidak tersimpan']) assert.ok(c.catatan.includes(s), s);
  assert.equal(cari(h, 'VERIFIKASI_PUBLIK').ok, false);
});

test('versi terbit tanpa catatan berkas -> BERKAS_LENGKAP gagal', () => {
  const v = [versi(1, 'ACTIVE', { final_sha256: null })];
  const h = nilaiKonsistensi({ status: 'ACTIVE', current_version_id: 'v1' }, v, objekBaik([versi(1, 'ACTIVE')]));
  assert.equal(cari(h, 'BERKAS_LENGKAP').ok, false);
});

test('dokumen draf: hanya satu versi draf tanpa versi terkini', () => {
  const v = [versi(1, 'DRAFT')];
  assert.equal(nilaiKonsistensi({ status: 'DRAFT', current_version_id: null }, v, objekBaik(v)).ok, true);
  assert.equal(nilaiKonsistensi({ status: 'DRAFT', current_version_id: 'v1' }, v, objekBaik(v)).ok, false);
});
