// Uji autentikasi dan otorisasi (Tahap 6). Memakai Cloudflare Access palsu (tests/helpers/access-palsu.js):
// token RS256 ditandatangani dengan kunci RSA yang dibuat saat uji, dan alamat kunci publik dijawab dari memori.
// Yang dibuktikan di sini adalah logika verifikasi dan pembatasan di Worker. Login Google dan Cloudflare Access
// yang sebenarnya hanya dapat dibuktikan lewat panduan uji di docs/AUTENTIKASI.md.
// Butuh Node.js 22.13 atau lebih baru (node:sqlite). Pada versi lebih lama, uji ini dilewati.

import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { AKSI } from '../src/admin.js';
import { IZIN, PERAN, punyaIzin, izinUntuk } from '../src/peran.js';
import { kosongkanKunciAkses } from '../src/akses.js';
import { kosongkanPembatas } from '../src/pembatas.js';
import { buatPengguna } from '../src/data/users.js';
import { PELAKU_SISTEM } from '../src/data/db.js';
import { buatR2Palsu } from './helpers/r2-palsu.js';
import { AUD_UJI, TIM_UJI, buatPasanganKunci, buatToken, buatTokenAlgoritmaLain, pasangFetchAccess } from './helpers/access-palsu.js';

let buatD1Sqlite = null;
try { ({ buatD1Sqlite } = await import('./helpers/d1-sqlite.js')); } catch (e) { /* node:sqlite tidak tersedia */ }
const lewati = buatD1Sqlite ? false : 'butuh Node.js 22.13+ (node:sqlite)';

const ctx = { waitUntil() {} };
const ASAL = 'https://digital.mtsyatabu.workers.dev';
const EMAIL = {
  SUPER_ADMIN: 'super@contoh.id', ADMIN: 'admin@contoh.id', OPERATOR: 'operator@contoh.id', VIEWER: 'viewer@contoh.id',
  NONAKTIF: 'nonaktif@contoh.id', ASING: 'asing@contoh.id'
};
const SURAT = (nomor = '001/UJI/2026') => ({
  nomorSurat: nomor, perihal: 'Surat uji autentikasi', kategori: 'Keputusan', tanggalSurat: '20-11-2026',
  namaPenandatangan: 'Kepala Uji', jabatanPenandatangan: 'Kepala Madrasah'
});

let kunciA;
let kunciLain;
let daftarKunciAktif;
let fetchPalsu;

before(async () => {
  kunciA = await buatPasanganKunci('kid-uji-1');
  kunciLain = await buatPasanganKunci('kid-uji-1'); // kid sama, kunci berbeda: tanda tangan harus ditolak
  daftarKunciAktif = [kunciA];
  fetchPalsu = pasangFetchAccess(() => daftarKunciAktif);
});
after(() => { fetchPalsu.pulihkan(); });
beforeEach(() => {
  kosongkanKunciAkses();
  kosongkanPembatas();
  fetchPalsu.catatan.jumlah = 0;
  fetchPalsu.catatan.alamat.length = 0;
  fetchPalsu.catatan.gagal = false;
  daftarKunciAktif = [kunciA];
});

async function siapkan(tambahan = {}) {
  const DB = buatD1Sqlite();
  const env = {
    ASSETS: { fetch: async (req) => new Response('aset:' + new URL(req.url).pathname) },
    DB, BUCKET: buatR2Palsu(), TEAM_DOMAIN: TIM_UJI, POLICY_AUD: AUD_UJI, ...tambahan
  };
  for (const [peran, email] of [['SUPER_ADMIN', EMAIL.SUPER_ADMIN], ['ADMIN', EMAIL.ADMIN], ['OPERATOR', EMAIL.OPERATOR], ['VIEWER', EMAIL.VIEWER]]) {
    await buatPengguna(env, { email, nama: `Uji ${peran}`, peran }, PELAKU_SISTEM, 'SIAP0001');
  }
  await buatPengguna(env, { email: EMAIL.NONAKTIF, nama: 'Uji Nonaktif', peran: 'VIEWER', aktif: false }, PELAKU_SISTEM, 'SIAP0002');
  return env;
}

const tokenUntuk = (email, ubah = {}, opsi = {}) => buatToken(kunciA, { email, ...ubah }, opsi);

async function panggil(env, { metode = 'POST', jalur = '/api/admin', token, header = {}, badan, aksi, payload, origin = ASAL } = {}) {
  const headers = { ...header };
  if (origin) { headers.origin = origin; }
  if (token) { headers['cf-access-jwt-assertion'] = token; }
  let isi = badan;
  if (isi === undefined && metode !== 'GET') {
    headers['content-type'] = headers['content-type'] || 'application/json';
    isi = JSON.stringify({ action: aksi, payload: payload || {} });
  }
  const r = await worker.fetch(new Request(ASAL + jalur, { method: metode, headers, body: isi }), env, ctx);
  const teks = await r.text();
  let json = null;
  try { json = JSON.parse(teks); } catch (e) { json = null; }
  return { status: r.status, json, teks, headers: r.headers };
}

const audit = (env, aksi) => env.DB.mentah.prepare('SELECT * FROM audit_logs WHERE action = ? ORDER BY rowid').all(aksi);
const hitung = (env, tabel) => env.DB.mentah.prepare(`SELECT COUNT(*) AS n FROM ${tabel}`).get().n;

// ---------- Peran dan izin (tabel yang dituliskan eksplisit, bukan diturunkan dari kode) ----------

test('peran: matriks izin sesuai rancangan dan peran atau izin tak dikenal selalu ditolak', () => {
  const harapan = {
    VIEWER: ['sesi.lihat', 'dokumen.lihat'],
    OPERATOR: ['sesi.lihat', 'dokumen.lihat', 'dokumen.buat', 'dokumen.ubah', 'dokumen.terbitkan', 'dokumen.revisi', 'dokumen.batalkan'],
    ADMIN: ['sesi.lihat', 'dokumen.lihat', 'dokumen.buat', 'dokumen.ubah', 'dokumen.terbitkan', 'dokumen.revisi', 'dokumen.batalkan',
      'dokumen.cabut', 'pengaturan.lihat', 'pengaturan.ubah', 'audit.lihat', 'pengguna.lihat'],
    SUPER_ADMIN: Object.keys(IZIN)
  };
  assert.deepEqual([...PERAN], ['SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'VIEWER']);
  for (const [peran, izin] of Object.entries(harapan)) {
    assert.deepEqual(izinUntuk(peran).sort(), [...izin].sort(), peran);
  }
  assert.equal(punyaIzin('PETUGAS', 'dokumen.lihat'), false);
  assert.equal(punyaIzin(undefined, 'dokumen.lihat'), false);
  assert.equal(punyaIzin('SUPER_ADMIN', 'izin.tidak.ada'), false);
  assert.equal(punyaIzin('SUPER_ADMIN', '__proto__'), false);
  assert.equal(punyaIzin('constructor', 'dokumen.lihat'), false);
  for (const a of Object.values(AKSI)) { assert.ok(IZIN[a.izin], `aksi memakai izin yang tidak terdaftar: ${a.izin}`); }
});

// ---------- 1. Email terdaftar dapat masuk ----------

test('masuk: email terdaftar dengan token sah dapat masuk, dan login tercatat tanpa menyimpan token', { skip: lewati }, async () => {
  const env = await siapkan();
  const token = await tokenUntuk(EMAIL.OPERATOR);
  const r = await panggil(env, { aksi: 'sesi.saya', token });
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.data.email, EMAIL.OPERATOR);
  assert.equal(r.json.data.peran, 'OPERATOR');
  assert.ok(r.json.data.izin.includes('dokumen.buat'));
  assert.ok(!r.json.data.izin.includes('pengguna.kelola'));

  assert.equal(audit(env, 'LOGIN_SUCCESS').length, 1);
  const baris = env.DB.mentah.prepare('SELECT last_login_at FROM users WHERE email = ?').get(EMAIL.OPERATOR);
  assert.match(baris.last_login_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+07:00$/);

  // Permintaan lanjutan dengan token yang sama bukan login baru.
  await panggil(env, { aksi: 'sesi.saya', token });
  assert.equal(audit(env, 'LOGIN_SUCCESS').length, 1);

  // Token baru (diterbitkan sesudah login tercatat) dihitung sebagai login baru.
  const tokenBaru = await tokenUntuk(EMAIL.OPERATOR, { iat: Math.floor(Date.now() / 1000) + 30 });
  await panggil(env, { aksi: 'sesi.saya', token: tokenBaru });
  assert.equal(audit(env, 'LOGIN_SUCCESS').length, 2);

  const semuaAudit = JSON.stringify(env.DB.mentah.prepare('SELECT * FROM audit_logs').all());
  assert.ok(!semuaAudit.includes(token.slice(0, 20)) && !semuaAudit.includes('eyJ'), 'token tidak boleh masuk log audit');
});

test('masuk: email dari Gmail dengan titik atau plus dikenali sebagai akun yang sama', { skip: lewati }, async () => {
  const env = await siapkan();
  await buatPengguna(env, { email: 'budi.santoso@gmail.com', nama: 'Budi', peran: 'VIEWER' }, PELAKU_SISTEM);
  const r = await panggil(env, { aksi: 'sesi.saya', token: await tokenUntuk('budisantoso@gmail.com') });
  assert.equal(r.status, 200);
  assert.equal(r.json.data.nama, 'Budi');
});

// ---------- 2. Email tidak terdaftar ditolak ----------

test('masuk: email tidak terdaftar ditolak, tidak ada data keluar, dan penolakan dicatat sekali', { skip: lewati }, async () => {
  const env = await siapkan();
  const token = await tokenUntuk(EMAIL.ASING);
  for (let i = 0; i < 3; i++) {
    const r = await panggil(env, { aksi: 'pengguna.daftar', token });
    assert.equal(r.status, 403);
    assert.equal(r.json.kode, 'AKUN_TIDAK_TERDAFTAR');
    assert.ok(!r.teks.includes(EMAIL.OPERATOR), 'tidak boleh membocorkan data pengguna lain');
  }
  const catatan = audit(env, 'LOGIN_DENIED');
  assert.equal(catatan.length, 1, 'penolakan yang berulang tidak membengkakkan log');
  assert.equal(catatan[0].actor_label, EMAIL.ASING);
  assert.equal(catatan[0].result, 'DENIED');
  assert.equal(audit(env, 'LOGIN_SUCCESS').length, 0);
});

test('masuk: akun yang dinonaktifkan ditolak, dan penonaktifan berlaku segera walau token masih sah', { skip: lewati }, async () => {
  const env = await siapkan();
  const r = await panggil(env, { aksi: 'sesi.saya', token: await tokenUntuk(EMAIL.NONAKTIF) });
  assert.equal(r.status, 403);
  assert.equal(r.json.kode, 'AKUN_TIDAK_TERDAFTAR');

  const tokenViewer = await tokenUntuk(EMAIL.VIEWER);
  assert.equal((await panggil(env, { aksi: 'sesi.saya', token: tokenViewer })).status, 200);
  const super1 = await tokenUntuk(EMAIL.SUPER_ADMIN);
  const daftar = (await panggil(env, { aksi: 'pengguna.daftar', token: super1 })).json.data.pengguna;
  const id = daftar.find((p) => p.email === EMAIL.VIEWER).id;
  assert.equal((await panggil(env, { aksi: 'pengguna.ubah', payload: { id, aktif: false }, token: super1 })).status, 200);
  assert.equal((await panggil(env, { aksi: 'sesi.saya', token: tokenViewer })).status, 403);
});

// ---------- 3. Tanpa autentikasi tidak dapat mengakses API admin ----------

test('tanpa login: setiap aksi admin menjawab 401 dan tidak mengubah data', { skip: lewati }, async () => {
  const env = await siapkan();
  const sebelum = { dokumen: hitung(env, 'documents'), pengguna: hitung(env, 'users') };
  for (const nama of Object.keys(AKSI)) {
    kosongkanPembatas();
    const r = await panggil(env, { aksi: nama, payload: nama === 'dokumen.buat' ? SURAT() : { email: 'x@y.id', nama: 'X', peran: 'SUPER_ADMIN' } });
    assert.equal(r.status, 401, nama);
    assert.equal(r.json.kode, 'AUTENTIKASI_DIPERLUKAN', nama);
  }
  assert.equal(hitung(env, 'documents'), sebelum.dokumen);
  assert.equal(hitung(env, 'users'), sebelum.pengguna);
  assert.equal((await panggil(env, { metode: 'GET' })).status, 405);
  assert.equal(fetchPalsu.catatan.jumlah, 0, 'tanpa token, Worker tidak perlu mengambil kunci');
});

test('token tidak sah: salah tanda tangan, algoritma lain, kedaluwarsa, audience, issuer, dan lainnya ditolak 401', { skip: lewati }, async () => {
  const env = await siapkan();
  const dasar = Math.floor(Date.now() / 1000);
  const kasus = {
    'bukan token': 'abc',
    'tiga bagian tak terbaca': 'a.b.c',
    'terlalu panjang': 'a'.repeat(9000),
    'algoritma none': buatTokenAlgoritmaLain('none'),
    'algoritma HS256': buatTokenAlgoritmaLain('HS256'),
    'header HS256 padahal tanda tangan RSA sah': await tokenUntuk(EMAIL.SUPER_ADMIN, {}, { header: { alg: 'HS256' } }),
    'header none padahal tanda tangan RSA sah': await tokenUntuk(EMAIL.SUPER_ADMIN, {}, { header: { alg: 'none' } }),
    'ditandatangani kunci lain': await buatToken(kunciLain, { email: EMAIL.SUPER_ADMIN }),
    'kedaluwarsa': await tokenUntuk(EMAIL.SUPER_ADMIN, { exp: dasar - 3600 }),
    'audience salah': await tokenUntuk(EMAIL.SUPER_ADMIN, { aud: ['b'.repeat(64)] }),
    'audience bukan daftar dan salah': await tokenUntuk(EMAIL.SUPER_ADMIN, { aud: 'b'.repeat(64) }),
    'issuer salah': await tokenUntuk(EMAIL.SUPER_ADMIN, { iss: 'https://jahat.cloudflareaccess.com' }),
    'belum berlaku (nbf)': await tokenUntuk(EMAIL.SUPER_ADMIN, { nbf: dasar + 3600 }),
    'diterbitkan di masa depan': await tokenUntuk(EMAIL.SUPER_ADMIN, { iat: dasar + 3600 }),
    'tanpa email (token layanan)': await tokenUntuk(undefined, { email: undefined, common_name: 'layanan' }),
    'email bukan teks': await tokenUntuk(EMAIL.SUPER_ADMIN, { email: 123 }),
    'tanpa kid': await tokenUntuk(EMAIL.SUPER_ADMIN, {}, { header: { kid: undefined } }),
    'kid tidak dikenal': await tokenUntuk(EMAIL.SUPER_ADMIN, {}, { header: { kid: 'kid-asing' } })
  };
  for (const [nama, token] of Object.entries(kasus)) {
    kosongkanPembatas();
    const r = await panggil(env, { aksi: 'pengguna.daftar', token });
    assert.equal(r.status, 401, nama);
    assert.equal(r.json.kode, 'TOKEN_TIDAK_VALID', nama);
    assert.ok(!r.teks.includes('issuer') && !r.teks.includes('audience') && !r.teks.includes('tanda tangan'), `${nama}: alasan rinci tidak boleh bocor ke klien`);
  }
  assert.equal(audit(env, 'LOGIN_SUCCESS').length, 0);
});

test('konfigurasi akses kosong atau salah: semua rute admin menjawab 503 (gagal tertutup)', { skip: lewati }, async () => {
  const token = await tokenUntuk(EMAIL.SUPER_ADMIN);
  for (const tambahan of [{ POLICY_AUD: '' }, { POLICY_AUD: 'pendek' }, { TEAM_DOMAIN: '' }, { TEAM_DOMAIN: 'jahat.example.com' }, { TEAM_DOMAIN: 'x.cloudflareaccess.com.jahat.com' }]) {
    kosongkanPembatas();
    const env = await siapkan(tambahan);
    const r = await panggil(env, { aksi: 'sesi.saya', token });
    assert.equal(r.status, 503, JSON.stringify(tambahan));
    assert.equal(r.json.kode, 'AKSES_BELUM_DIKONFIGURASI');
  }
  assert.equal(fetchPalsu.catatan.jumlah, 0, 'domain yang salah tidak boleh dihubungi');
  const env = await siapkan({ TEAM_DOMAIN: `https://${TIM_UJI}/` });
  assert.equal((await panggil(env, { aksi: 'sesi.saya', token })).status, 200, 'awalan https:// dan garis miring akhir diterima');
});

test('kunci publik Access tidak dapat diambil: 503 dan tidak ada akses', { skip: lewati }, async () => {
  const env = await siapkan();
  fetchPalsu.catatan.gagal = true;
  const r = await panggil(env, { aksi: 'sesi.saya', token: await tokenUntuk(EMAIL.SUPER_ADMIN) });
  assert.equal(r.status, 503);
  assert.equal(r.json.kode, 'AKSES_TIDAK_DAPAT_DIVERIFIKASI');
});

test('kunci publik: disimpan sementara, diambil ulang hanya bila kid baru muncul, dan dibatasi sekali per menit', { skip: lewati }, async () => {
  const env = await siapkan();
  const kunciB = await buatPasanganKunci('kid-uji-2');
  const tokenA = await tokenUntuk(EMAIL.SUPER_ADMIN);
  for (let i = 0; i < 3; i++) { assert.equal((await panggil(env, { aksi: 'sesi.saya', token: tokenA })).status, 200); }
  assert.equal(fetchPalsu.catatan.jumlah, 1, 'tiga permintaan memakai satu unduhan');

  // Rotasi kunci: Cloudflare mulai memakai kid baru.
  daftarKunciAktif = [kunciB, kunciA];
  const tokenB = await buatToken(kunciB, { email: EMAIL.SUPER_ADMIN });
  const awal = await panggil(env, { aksi: 'sesi.saya', token: tokenB });
  assert.equal(awal.status, 401, 'unduhan ulang dibatasi sekali per menit');
  assert.equal(fetchPalsu.catatan.jumlah, 1);

  const asli = Date.now;
  Date.now = () => asli() + 61 * 1000;
  try {
    kosongkanPembatas();
    assert.equal((await panggil(env, { aksi: 'sesi.saya', token: tokenB })).status, 200, 'kunci baru dikenali setelah jeda');
    assert.equal(fetchPalsu.catatan.jumlah, 2);
  } finally { Date.now = asli; }
});

// ---------- 4. Viewer tidak dapat mengubah dokumen, dan peran lain sesuai matriks ----------

test('otorisasi: VIEWER dapat melihat tetapi tidak dapat membuat, mengubah, atau mencabut dokumen', { skip: lewati }, async () => {
  const env = await siapkan();
  const op = await tokenUntuk(EMAIL.OPERATOR);
  const viewer = await tokenUntuk(EMAIL.VIEWER);
  const admin = await tokenUntuk(EMAIL.ADMIN);

  const buat = await panggil(env, { aksi: 'dokumen.buat', payload: SURAT(), token: viewer });
  assert.equal(buat.status, 403);
  assert.equal(buat.json.kode, 'AKSES_DITOLAK');
  assert.equal(hitung(env, 'documents'), 0, 'viewer tidak membuat apa pun');

  const dibuat = await panggil(env, { aksi: 'dokumen.buat', payload: SURAT(), token: op });
  assert.equal(dibuat.status, 200);
  const id = dibuat.json.data.dokumen.documentId;
  assert.equal(hitung(env, 'documents'), 1);

  for (const [aksi, payload] of [
    ['dokumen.ubah', { documentId: id, ...SURAT(), perihal: 'Diubah oleh viewer' }],
    ['dokumen.terbitkan', { documentId: id }],
    ['dokumen.revisi', { documentId: id, alasanRevisi: 'Revisi oleh viewer' }],
    ['dokumen.cabut', { documentId: id, alasan: 'Pencabutan oleh viewer' }],
    ['dokumen.batalkanDraf', { documentId: id }]
  ]) {
    const r = await panggil(env, { aksi, payload, token: viewer });
    assert.equal(r.status, 403, aksi);
  }
  const detail = await panggil(env, { aksi: 'dokumen.detail', payload: { documentId: id }, token: viewer });
  assert.equal(detail.status, 200, 'viewer boleh melihat');
  assert.equal(detail.json.data.dokumen.perihal, 'Surat uji autentikasi', 'data tidak berubah');
  assert.equal(detail.json.data.dokumen.status, 'DRAFT');
  assert.equal((await panggil(env, { aksi: 'dokumen.cari', payload: { q: '001/UJI' }, token: viewer })).json.data.total, 1);

  assert.ok(audit(env, 'ACCESS_DENIED').length >= 1, 'penolakan peran tercatat');
  assert.ok(audit(env, 'ACCESS_DENIED').every((a) => a.actor_label === EMAIL.VIEWER && a.result === 'DENIED'));

  // Operator boleh mengubah draf tetapi tidak boleh mencabut. Admin boleh mencabut (di sini ditolak karena masih DRAFT, bukan karena peran).
  assert.equal((await panggil(env, { aksi: 'dokumen.ubah', payload: { documentId: id, ...SURAT(), perihal: 'Diubah operator' }, token: op })).status, 200);
  assert.equal((await panggil(env, { aksi: 'dokumen.cabut', payload: { documentId: id, alasan: 'Pencabutan oleh operator' }, token: op })).status, 403);
  const cabutAdmin = await panggil(env, { aksi: 'dokumen.cabut', payload: { documentId: id, alasan: 'Pencabutan oleh admin uji' }, token: admin });
  assert.equal(cabutAdmin.status, 409);
  assert.equal(cabutAdmin.json.kode, 'STATUS_TIDAK_SESUAI');
});

test('otorisasi: setiap peran hanya dapat menjalankan aksi yang diizinkan (seluruh aksi diuji untuk seluruh peran)', { skip: lewati }, async () => {
  const env = await siapkan();
  for (const peran of PERAN) {
    const token = await tokenUntuk(EMAIL[peran]);
    for (const [nama, aksi] of Object.entries(AKSI)) {
      kosongkanPembatas();
      const r = await panggil(env, { aksi: nama, payload: {}, token });
      if (punyaIzin(peran, aksi.izin)) {
        assert.ok(r.status !== 401 && r.status !== 403, `${peran} seharusnya boleh ${nama}, tetapi mendapat ${r.status} ${r.json && r.json.kode}`);
      } else {
        assert.equal(r.status, 403, `${peran} tidak boleh ${nama}`);
        assert.equal(r.json.kode, 'AKSES_DITOLAK');
      }
    }
  }
  assert.equal((await panggil(env, { aksi: 'aksi.tidak.ada', token: await tokenUntuk(EMAIL.SUPER_ADMIN) })).status, 404);
  assert.equal((await panggil(env, { aksi: 'constructor', token: await tokenUntuk(EMAIL.SUPER_ADMIN) })).status, 404);
});

test('otorisasi: hanya SUPER_ADMIN yang mengelola pengguna, dan peran PETUGAS lama tidak lagi diterima', { skip: lewati }, async () => {
  const env = await siapkan();
  const superT = await tokenUntuk(EMAIL.SUPER_ADMIN);
  const adminT = await tokenUntuk(EMAIL.ADMIN);
  const baru = { email: 'Guru.Baru@Contoh.id', nama: 'Guru Baru', peran: 'OPERATOR' };

  assert.equal((await panggil(env, { aksi: 'pengguna.buat', payload: baru, token: adminT })).status, 403);
  assert.equal((await panggil(env, { aksi: 'pengguna.daftar', token: adminT })).json.data.pengguna.length, 5, 'ADMIN boleh melihat daftar');
  const dibuat = await panggil(env, { aksi: 'pengguna.buat', payload: baru, token: superT });
  assert.equal(dibuat.status, 200);
  assert.equal(dibuat.json.data.email, 'guru.baru@contoh.id');
  assert.equal((await panggil(env, { aksi: 'pengguna.buat', payload: baru, token: superT })).json.kode, 'EMAIL_SUDAH_ADA');
  const lama = await panggil(env, { aksi: 'pengguna.buat', payload: { ...baru, email: 'lama@contoh.id', peran: 'PETUGAS' }, token: superT });
  assert.equal(lama.status, 422);

  const id = dibuat.json.data.id;
  assert.equal((await panggil(env, { aksi: 'pengguna.ubah', payload: { id, peran: 'VIEWER' }, token: adminT })).status, 403);
  const ubah = await panggil(env, { aksi: 'pengguna.ubah', payload: { id, peran: 'VIEWER' }, token: superT });
  assert.equal(ubah.json.data.peran, 'VIEWER');

  // Tidak dapat mengubah peran atau status akun sendiri.
  const idSuper = (await panggil(env, { aksi: 'pengguna.daftar', token: superT })).json.data.pengguna.find((p) => p.email === EMAIL.SUPER_ADMIN).id;
  const diri = await panggil(env, { aksi: 'pengguna.ubah', payload: { id: idSuper, peran: 'VIEWER' }, token: superT });
  assert.equal(diri.status, 409);
  assert.ok(['SUPER_ADMIN_TERAKHIR', 'UBAH_DIRI_SENDIRI'].includes(diri.json.kode));
  assert.equal((await panggil(env, { aksi: 'pengguna.ubah', payload: { id: idSuper, nama: 'Nama Baru' }, token: superT })).status, 200, 'mengganti nama sendiri boleh');

  const catatan = audit(env, 'USER_UPDATED');
  assert.ok(catatan.some((a) => /peran=VIEWER/.test(a.detail)));
});

// ---------- 5. Verifikasi publik tetap terbuka ----------

test('publik: verifikasi, kesehatan layanan, dan halaman publik tidak meminta login', { skip: lewati }, async () => {
  const env = await siapkan();
  for (const header of [{}, { 'cf-access-jwt-assertion': 'token-sampah' }]) {
    const v = await panggil(env, { metode: 'GET', jalur: '/api/public/verify?id=YTB-AAAA-AAAA-AAAA', header, origin: null });
    assert.notEqual(v.status, 401);
    assert.notEqual(v.status, 403);
    assert.equal(v.json.status, 'TIDAK_DAPAT_DIVERIFIKASI', 'jawaban dari rute publik, bukan penolakan login');
  }
  const h = await panggil(env, { metode: 'GET', jalur: '/api/health', origin: null });
  assert.equal(h.status, 200);
  for (const jalur of ['/', '/verification', '/login', '/assets/styles.css']) {
    const a = await panggil(env, { metode: 'GET', jalur, origin: null });
    assert.equal(a.status, 200, jalur);
    assert.equal(a.teks, 'aset:' + jalur);
  }
  assert.equal(fetchPalsu.catatan.jumlah, 0, 'rute publik tidak menyentuh Access');
});

// ---------- 6. Perlindungan penyalahgunaan ----------

test('CSRF: permintaan dari origin asing atau lintas situs ditolak walau token sah', { skip: lewati }, async () => {
  const env = await siapkan();
  const token = await tokenUntuk(EMAIL.SUPER_ADMIN);
  const asing = await panggil(env, { aksi: 'sesi.saya', token, origin: 'https://jahat.example' });
  assert.equal(asing.status, 403);
  assert.equal(asing.json.kode, 'ORIGIN_DITOLAK');
  const nol = await panggil(env, { aksi: 'sesi.saya', token, origin: 'null' });
  assert.equal(nol.status, 403);
  const lintas = await panggil(env, { aksi: 'sesi.saya', token, origin: null, header: { 'sec-fetch-site': 'cross-site' } });
  assert.equal(lintas.status, 403);
  assert.equal((await panggil(env, { aksi: 'sesi.saya', token, origin: null, header: { 'sec-fetch-site': 'same-origin' } })).status, 200);
  assert.equal((await panggil(env, { aksi: 'sesi.saya', token, origin: null })).status, 200, 'klien non-browser tanpa Origin tetap perlu token sah');
  const terdaftar = await siapkan({ CORS_ORIGINS: 'https://admin.contoh.id' });
  assert.equal((await panggil(terdaftar, { aksi: 'sesi.saya', token, origin: 'https://admin.contoh.id' })).status, 200);
  const bukanJson = await panggil(env, { token, header: { 'content-type': 'text/plain' }, badan: 'a=1' });
  assert.equal(bukanJson.status, 415);
  assert.equal(audit(env, 'LOGIN_SUCCESS').length, 1);
});

test('penyalahgunaan: alamat yang berulang gagal ditahan 429, dan laju per pengguna dibatasi', { skip: lewati }, async () => {
  const env = await siapkan();
  for (let i = 0; i < 20; i++) { assert.equal((await panggil(env, { aksi: 'sesi.saya' })).status, 401); }
  const tahan = await panggil(env, { aksi: 'sesi.saya' });
  assert.equal(tahan.status, 429);
  assert.equal(tahan.json.kode, 'TERLALU_BANYAK_PERMINTAAN');
  assert.ok(Number(tahan.headers.get('retry-after')) >= 1);
  const lain = await panggil(env, { aksi: 'sesi.saya', header: { 'cf-connecting-ip': '203.0.113.9' } });
  assert.equal(lain.status, 401, 'alamat lain tidak ikut tertahan');

  kosongkanPembatas();
  const token = await tokenUntuk(EMAIL.VIEWER);
  let status = 0;
  for (let i = 0; i < 121; i++) { status = (await panggil(env, { aksi: 'sesi.saya', token })).status; }
  assert.equal(status, 429, 'permintaan ke-121 dalam semenit ditolak');
});

test('keluar: aksi sesi.keluar mencatat audit dan mengembalikan alamat logout Access', { skip: lewati }, async () => {
  const env = await siapkan();
  const r = await panggil(env, { aksi: 'sesi.keluar', token: await tokenUntuk(EMAIL.OPERATOR) });
  assert.equal(r.status, 200);
  assert.equal(r.json.data.urlKeluar, '/cdn-cgi/access/logout');
  assert.equal(audit(env, 'LOGOUT').length, 1);
});

test('galat: respons admin tidak membocorkan kunci objek R2, token, atau rincian internal', { skip: lewati }, async () => {
  const env = await siapkan();
  const op = await tokenUntuk(EMAIL.OPERATOR);
  const dibuat = await panggil(env, { aksi: 'dokumen.buat', payload: SURAT(), token: op });
  const id = dibuat.json.data.dokumen.documentId;
  const batal = await panggil(env, { aksi: 'dokumen.batalkanDraf', payload: { documentId: id }, token: op });
  assert.equal(batal.status, 200);
  assert.deepEqual(Object.keys(batal.json.data).sort(), ['dibatalkan', 'dokumenDihapus']);
  for (const r of [dibuat, batal]) { assert.ok(!r.teks.includes('dokumen/'), 'tidak ada kunci objek'); }
});
