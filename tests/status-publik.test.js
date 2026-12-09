import test from 'node:test';
import assert from 'node:assert/strict';
import { tentukanStatusPublik } from '../src/data/status-publik.js';

const H = 'a'.repeat(64);
const aktif = { status: 'ACTIVE', final_object_key: 'x/y', final_sha256: H, final_size_bytes: 10 };
const objekBaik = { ada: true, ukuran: 10, sha256: H };

test('VALID hanya bila versi aktif, berkas ada, hash dan ukuran cocok', () => {
  const h = tentukanStatusPublik(aktif, objekBaik);
  assert.equal(h.status, 'VALID');
  assert.equal(h.integritas.diperiksa, true);
  assert.equal(h.integritas.cocok, true);
  assert.equal(h.tautanPdfBoleh, true);
});

test('hash berbeda menjadi INTEGRITAS_TIDAK_SESUAI', () => {
  const h = tentukanStatusPublik(aktif, { ada: true, ukuran: 10, sha256: 'b'.repeat(64) });
  assert.equal(h.status, 'INTEGRITAS_TIDAK_SESUAI');
  assert.equal(h.tautanPdfBoleh, false);
});

test('ukuran berbeda menjadi INTEGRITAS_TIDAK_SESUAI', () => {
  assert.equal(tentukanStatusPublik(aktif, { ada: true, ukuran: 11, sha256: H }).status, 'INTEGRITAS_TIDAK_SESUAI');
});

test('gagal tertutup: berkas hilang, checksum tidak ada, data tidak lengkap', () => {
  assert.equal(tentukanStatusPublik(aktif, { ada: false }).status, 'TIDAK_DAPAT_DIVERIFIKASI');
  assert.equal(tentukanStatusPublik(aktif, null).status, 'TIDAK_DAPAT_DIVERIFIKASI');
  assert.equal(tentukanStatusPublik(aktif, { ada: true, ukuran: 10, sha256: null }).kode, 'CHECKSUM_TIDAK_ADA');
  assert.equal(tentukanStatusPublik({ ...aktif, final_sha256: null }, objekBaik).kode, 'DATA_TIDAK_LENGKAP');
  assert.equal(tentukanStatusPublik({ ...aktif, final_object_key: null }, objekBaik).kode, 'DATA_TIDAK_LENGKAP');
});

test('draf dan kode tak dikenal tidak dibocorkan', () => {
  assert.equal(tentukanStatusPublik({ status: 'DRAFT' }, null).status, 'TIDAK_DITEMUKAN');
  assert.equal(tentukanStatusPublik(null, null).status, 'TIDAK_DITEMUKAN');
});

test('dicabut dan digantikan keduanya tampil DICABUT dengan pesan berbeda', () => {
  const a = tentukanStatusPublik({ status: 'REVOKED' }, null);
  const b = tentukanStatusPublik({ status: 'SUPERSEDED' }, null);
  assert.equal(a.status, 'DICABUT');
  assert.equal(b.status, 'DICABUT');
  assert.notEqual(a.pesan, b.pesan);
  assert.equal(a.integritas.diperiksa, false);
});

test('status tak dikenal gagal tertutup', () => {
  assert.equal(tentukanStatusPublik({ status: 'ANEH' }, null).status, 'TIDAK_DAPAT_DIVERIFIKASI');
});
