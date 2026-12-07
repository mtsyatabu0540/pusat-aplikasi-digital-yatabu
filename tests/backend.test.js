// Uji backend tanpa dependensi. Jalankan: npm test
// Memakai lingkungan tiruan (env palsu), jadi tidak menyentuh Cloudflare.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { Router } from '../src/router.js';
import { bangunRouter } from '../src/routes.js';
import { bacaJson, validasi, sanitasiTeks } from '../src/validation.js';
import { tambahHeaderCors, daftarOriginDiizinkan } from '../src/cors.js';
import { kosongkanSimpanan } from '../src/health.js';
import { GalatAplikasi } from '../src/errors.js';

const ctx = { waitUntil() {} };
const ASSETS = { fetch: async (req) => new Response('aset:' + new URL(req.url).pathname) };

const TABEL = ['users', 'documents', 'document_versions', 'audit_logs', 'settings'];
function dbTiruan({ tabel = TABEL, gagal = false, hitung = null } = {}) {
  return {
    prepare: () => ({
      first: async () => { if (gagal) { throw new Error('rahasia internal D1'); } if (hitung) { hitung.n++; } return { ok: 1, value: '1' }; },
      bind: () => ({ all: async () => ({ results: tabel.map((name) => ({ name })) }), first: async () => ({ value: '1' }) })
    })
  };
}

function envSehat(tambahan = {}) {
  return {
    ASSETS,
    DB: dbTiruan(),
    BUCKET: { list: async () => ({ objects: [] }) },
    ...tambahan
  };
}

async function panggil(metode, path, { env = envSehat(), headers = {}, badan } = {}) {
  kosongkanSimpanan();
  const r = await worker.fetch(new Request('http://x' + path, { method: metode, headers, body: badan }), env, ctx);
  const teks = await r.text();
  let json = null;
  try { json = JSON.parse(teks); } catch (e) { /* bukan JSON */ }
  return { status: r.status, json, teks, headers: r.headers };
}

const handlerTiruan = (nama) => async () => new Response(nama);
function konteksTiruan(metode, path) {
  return { request: new Request('http://x' + path, { method: metode }), url: new URL('http://x' + path), param: {} };
}

// ---------- Router ----------
test('router: rute tetap menang atas parameter, parameter menang atas wildcard', async () => {
  const r = new Router()
    .get('/api/x/*', handlerTiruan('semua'))
    .get('/api/x/:id', handlerTiruan('param'))
    .get('/api/x/ping', handlerTiruan('tetap'));
  assert.equal(await (await r.tangani(konteksTiruan('GET', '/api/x/ping'))).text(), 'tetap');
  assert.equal(await (await r.tangani(konteksTiruan('GET', '/api/x/abc'))).text(), 'param');
  assert.equal(await (await r.tangani(konteksTiruan('GET', '/api/x/abc/def'))).text(), 'semua');
});

test('router: wildcard butuh minimal satu segmen dan garis miring akhir diabaikan', async () => {
  const r = new Router().get('/api/x/*', handlerTiruan('semua')).get('/api/y', handlerTiruan('y'));
  assert.equal(await r.tangani(konteksTiruan('GET', '/api/x')), null);
  assert.equal(await (await r.tangani(konteksTiruan('GET', '/api/y/'))).text(), 'y');
});

test('router: rute bertabrakan ditolak saat didaftarkan', () => {
  const r = new Router().get('/api/x/:id', handlerTiruan('a'));
  assert.throws(() => r.get('/api/x/:nama', handlerTiruan('b')), /bertabrakan/);
  assert.throws(() => r.get('/api/x/:id', handlerTiruan('c')), /bertabrakan/);
  assert.doesNotThrow(() => r.post('/api/x/:id', handlerTiruan('d')));
});

test('router: pola tidak sah ditolak', () => {
  const r = new Router();
  assert.throws(() => r.get('api/x', handlerTiruan('a')), /diawali/);
  assert.throws(() => r.get('/api/*/x', handlerTiruan('a')), /akhir pola/);
  assert.throws(() => r.get('/api//x', handlerTiruan('a')), /kosong/);
  assert.throws(() => r.get('/api/:1x', handlerTiruan('a')), /parameter/);
});

test('router: parameter dibaca dan didekode, URL rusak menghasilkan 400', async () => {
  const r = new Router().get('/api/x/:id', async (k) => new Response(k.param.id));
  assert.equal(await (await r.tangani(konteksTiruan('GET', '/api/x/a%20b'))).text(), 'a b');
  await assert.rejects(() => r.tangani(konteksTiruan('GET', '/api/x/%E0%A4%A')), (e) => e.status === 400 && e.kode === 'URL_TIDAK_VALID');
});

test('router: metode salah memberi 405 dengan Allow, HEAD memakai rute GET tanpa badan', async () => {
  const r = new Router().get('/api/x', handlerTiruan('x')).post('/api/x', handlerTiruan('x'));
  await assert.rejects(() => r.tangani(konteksTiruan('DELETE', '/api/x')), (e) => e.status === 405 && e.header.allow === 'GET, HEAD, POST');
  const head = await r.tangani(konteksTiruan('HEAD', '/api/x'));
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});

// ---------- Validasi ----------
function permintaanJson(badan, headers = { 'content-type': 'application/json' }) {
  return new Request('http://x/api/admin', { method: 'POST', headers, body: badan });
}

test('bacaJson: menolak jenis media, JSON rusak, bukan objek, dan terlalu besar', async () => {
  await assert.rejects(() => bacaJson(permintaanJson('{}', { 'content-type': 'text/plain' })), (e) => e.status === 415);
  await assert.rejects(() => bacaJson(permintaanJson('{rusak')), (e) => e.status === 400 && e.kode === 'JSON_TIDAK_VALID');
  await assert.rejects(() => bacaJson(permintaanJson('[1,2]')), (e) => e.kode === 'JSON_TIDAK_VALID');
  await assert.rejects(() => bacaJson(permintaanJson('null')), (e) => e.kode === 'JSON_TIDAK_VALID');
  await assert.rejects(() => bacaJson(permintaanJson(JSON.stringify({ a: 'x'.repeat(100) })), 50), (e) => e.status === 413);
  const sah = await bacaJson(permintaanJson('{"a":1}'));
  assert.deepEqual(sah, { a: 1 });
});

test('bacaJson: batas ukuran berlaku walau Content-Length tidak jujur atau tidak ada', async () => {
  const aliran = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{"a":"' + 'x'.repeat(200) + '"}')); c.close(); } });
  const req = new Request('http://x/api/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: aliran, duplex: 'half' });
  await assert.rejects(() => bacaJson(req, 100), (e) => e.status === 413);
});

test('validasi: wajib, tipe, panjang, pola, enum, bawaan, dan pembersihan teks', () => {
  const skema = {
    nama: { tipe: 'string', wajib: true, min: 3, maks: 10, label: 'Nama' },
    kode: { tipe: 'string', pola: /^[A-Z]+$/ },
    umur: { tipe: 'integer', min: 1, maks: 120 },
    aktif: { tipe: 'boolean', bawaan: false },
    peran: { tipe: 'enum', nilai: ['ADMIN', 'PETUGAS'] },
    ekstra: { tipe: 'objek' }
  };
  const ok = validasi(skema, { nama: '  Budi\u0000  Santo ', umur: 20, peran: 'ADMIN' });
  assert.equal(ok.nama, 'Budi Santo');
  assert.equal(ok.aktif, false);
  assert.equal(ok.umur, 20);
  assert.equal(ok.peran, 'ADMIN');
  // nama yang setelah dibersihkan melebihi batas harus ditolak
  assert.throws(() => validasi(skema, { nama: '  Budi\u0000  Santoso ' }), (e) => e.rincian.some((r) => r.field === 'nama'));
  assert.equal(sanitasiTeks(' a\u0000  b\u200B\n c '), 'a b c');

  const cek = (data, field, pecah = (e) => e.rincian.map((r) => r.field)) => {
    try { validasi(skema, data); assert.fail('seharusnya ditolak'); }
    catch (e) { assert.ok(e instanceof GalatAplikasi); assert.equal(e.status, 422); assert.ok(pecah(e).includes(field), JSON.stringify(e.rincian)); }
  };
  cek({}, 'nama');
  cek({ nama: 'Bu' }, 'nama');
  cek({ nama: 'Budi', kode: 'abc' }, 'kode');
  cek({ nama: 'Budi', umur: 1.5 }, 'umur');
  cek({ nama: 'Budi', umur: '20' }, 'umur');
  cek({ nama: 'Budi', peran: 'RAJA' }, 'peran');
  cek({ nama: 'Budi', ekstra: [] }, 'ekstra');
  cek({ nama: 'Budi', tidakAda: 1 }, 'tidakAda');
  cek({ nama: 'Budi', aktif: 'ya' }, 'aktif');
});

test('validasi: koersi query mengubah teks menjadi angka dan boolean', () => {
  const hasil = validasi({ halaman: { tipe: 'integer', min: 1 }, urut: { tipe: 'boolean' } }, { halaman: '3', urut: 'true' }, { koersi: true });
  assert.deepEqual(hasil, { halaman: 3, urut: true });
});

// ---------- CORS ----------
test('cors: bawaan tanpa header CORS, origin terdaftar dipantulkan, wildcard dan origin tidak sah diabaikan', () => {
  const env = { CORS_ORIGINS: 'https://contoh.id, *, http://evil.com, http://localhost:8787, bukan-url' };
  assert.deepEqual(daftarOriginDiizinkan(env), ['https://contoh.id', 'http://localhost:8787']);

  const h1 = new Headers();
  tambahHeaderCors(h1, new Request('http://x/api/health'), env);
  assert.equal(h1.get('access-control-allow-origin'), null);

  const h2 = new Headers();
  tambahHeaderCors(h2, new Request('http://x/api/health', { headers: { origin: 'https://contoh.id' } }), env);
  assert.equal(h2.get('access-control-allow-origin'), 'https://contoh.id');
  assert.match(h2.get('vary'), /Origin/);

  const h3 = new Headers();
  tambahHeaderCors(h3, new Request('http://x/api/health', { headers: { origin: 'https://asing.id' } }), env);
  assert.equal(h3.get('access-control-allow-origin'), null);
  assert.equal(h3.get('access-control-allow-credentials'), null);
});

test('cors: preflight diizinkan 204, tidak diizinkan 403, dan OPTIONS biasa bukan preflight', async () => {
  const env = envSehat({ CORS_ORIGINS: 'https://contoh.id' });
  const pre = { origin: 'https://contoh.id', 'access-control-request-method': 'POST' };
  let r = await panggil('OPTIONS', '/api/admin', { env, headers: pre });
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://contoh.id');
  assert.equal(r.headers.get('access-control-allow-methods'), 'GET, POST, OPTIONS');

  r = await panggil('OPTIONS', '/api/admin', { env, headers: { ...pre, origin: 'https://asing.id' } });
  assert.equal(r.status, 403);
  assert.equal(r.json.kode, 'ORIGIN_DITOLAK');
  assert.equal(r.headers.get('access-control-allow-origin'), null);

  r = await panggil('OPTIONS', '/api/admin', { env });
  assert.equal(r.status, 405);
});

// ---------- Health ----------
test('health: semua binding terhubung memberi 200 dan status ok', async () => {
  const r = await panggil('GET', '/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.data.status, 'ok');
  assert.deepEqual(r.json.data.binding, { DB: { status: 'terhubung' }, BUCKET: { status: 'terhubung' } });
  assert.deepEqual(r.json.data.skema, { status: 'siap', versi: '1' });
  assert.match(r.json.data.waktuServer, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+07:00$/);
  assert.equal(r.json.data.layanan, 'Pusat Aplikasi Digital MTs Yatabu');
});

test('health: binding yang belum dikonfigurasi tidak dianggap tersedia', async () => {
  const r = await panggil('GET', '/api/health', { env: { ASSETS } });
  assert.equal(r.status, 200);
  assert.equal(r.json.data.status, 'sebagian');
  assert.equal(r.json.data.binding.DB.status, 'belum_dikonfigurasi');
  assert.equal(r.json.data.binding.BUCKET.status, 'belum_dikonfigurasi');
});

test('health: binding yang gagal memberi 503 tanpa membocorkan pesan galat', async () => {
  const env = envSehat({ DB: dbTiruan({ gagal: true }) });
  const r = await panggil('GET', '/api/health', { env });
  assert.equal(r.status, 503);
  assert.equal(r.json.ok, false);
  assert.equal(r.json.kode, 'BINDING_GALAT');
  assert.equal(r.json.data.binding.DB.status, 'galat');
  assert.equal(r.json.data.binding.BUCKET.status, 'terhubung');
  assert.ok(!r.teks.includes('rahasia internal'));
});

test('health: hasil disimpan sebentar sehingga D1 tidak dipanggil berulang', async () => {
  const hitung = { n: 0 };
  const env = envSehat({ DB: dbTiruan({ hitung }) });
  kosongkanSimpanan();
  await worker.fetch(new Request('http://x/api/health'), env, ctx);
  const setelahPertama = hitung.n;
  assert.ok(setelahPertama >= 1, 'pemeriksaan pertama memanggil D1');
  for (let i = 0; i < 4; i++) { await worker.fetch(new Request('http://x/api/health'), env, ctx); }
  assert.equal(hitung.n, setelahPertama, 'permintaan berikutnya dalam 30 detik memakai hasil simpanan');
});

// ---------- Integrasi ----------
test('integrasi: rute API tidak dikenal memberi 404 JSON standar dengan kode rujukan', async () => {
  const r = await panggil('GET', '/api/tidak-ada');
  assert.equal(r.status, 404);
  assert.equal(r.json.ok, false);
  assert.equal(r.json.kode, 'RUTE_TIDAK_DITEMUKAN');
  assert.match(r.json.ref, /^[0-9A-F]{8}$/);
});

test('integrasi: metode salah memberi 405 dengan header Allow', async () => {
  const r = await panggil('POST', '/api/health');
  assert.equal(r.status, 405);
  assert.equal(r.headers.get('allow'), 'GET, HEAD');
  assert.equal(r.json.kode, 'METODE_TIDAK_DIIZINKAN');
});

test('integrasi: API admin menolak permintaan tanpa login walau badan permintaan salah', async () => {
  for (const badan of ['{"action":"daftarSurat"}', 'bukan json', '']) {
    const r = await panggil('POST', '/api/admin', { headers: { 'content-type': 'application/json' }, badan });
    assert.equal(r.status, 401);
    assert.equal(r.json.kode, 'AUTENTIKASI_DIPERLUKAN');
  }
});

test('integrasi: verifikasi publik memvalidasi query dan tidak pernah menjawab VALID', async () => {
  let r = await panggil('GET', '/api/public/verify');
  assert.equal(r.status, 422);
  assert.equal(r.json.rincian[0].field, 'id');
  r = await panggil('GET', '/api/public/verify?id=YTB-AAAA-AAAA-AAAA');
  assert.equal(r.status, 501);
  assert.equal(r.json.status, 'TIDAK_DAPAT_DIVERIFIKASI');
  assert.ok(!r.teks.includes('YTB-AAAA'));
});

test('integrasi: respons API memuat header keamanan dan non-API diteruskan ke aset', async () => {
  const r = await panggil('GET', '/api/health');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.match(r.headers.get('vary'), /Origin/);
  const a = await panggil('GET', '/verification');
  assert.equal(a.status, 200);
  assert.equal(a.teks, 'aset:/verification');
});

// ---------- Modul ----------
test('modul: rute modul dilayani, parameter terbaca, dan aturan awalan ditegakkan', async () => {
  const modul = [{ nama: 'uji', rute: [{ metode: 'GET', pola: '/api/uji/surat/:id', tangani: async (k) => new Response(k.param.id) }] }];
  const r = bangunRouter(modul);
  const respons = await r.tangani({ request: new Request('http://x/api/uji/surat/YTB-1'), url: new URL('http://x/api/uji/surat/YTB-1'), param: {} });
  assert.equal(await respons.text(), 'YTB-1');
  assert.throws(() => bangunRouter([{ nama: 'uji', rute: [{ metode: 'GET', pola: '/api/lain/x', tangani: handlerTiruan('x') }] }]), /harus diawali/);
  assert.throws(() => bangunRouter([{ nama: 'health', rute: [{ metode: 'GET', pola: '/api/health/x', tangani: handlerTiruan('x') }, { metode: 'GET', pola: '/api/health/x', tangani: handlerTiruan('y') }] }]), /bertabrakan/);
  assert.throws(() => bangunRouter([{ nama: 'api', rute: [{ metode: 'GET', pola: '/api/health', tangani: handlerTiruan('x') }] }]), /harus diawali/);
});

test('health: database terhubung tetapi migrasi belum dijalankan dilaporkan sebagai belum dimigrasi', async () => {
  const env = envSehat({ DB: dbTiruan({ tabel: ['users'] }) });
  const r = await panggil('GET', '/api/health', { env });
  assert.equal(r.status, 200);
  assert.equal(r.json.data.binding.DB.status, 'terhubung');
  assert.deepEqual(r.json.data.skema, { status: 'belum_dimigrasi' });
  assert.equal(r.json.data.status, 'sebagian', 'layanan tidak dianggap siap sebelum skema ada');
});

test('health: tanpa DB, skema tidak diperiksa dan tidak dianggap siap', async () => {
  const r = await panggil('GET', '/api/health', { env: { ASSETS } });
  assert.deepEqual(r.json.data.skema, { status: 'tidak_diperiksa' });
});
