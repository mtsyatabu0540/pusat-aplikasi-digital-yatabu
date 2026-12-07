// Uji skrip dashboard (dashboard.js, pengguna.js, admin.js) dengan DOM tiruan minimal dan fetch tiruan.
// Ini BUKAN uji di browser sungguhan: tidak ada tata letak, CSS, atau CSP yang dijalankan. Yang diuji adalah logika:
// data masuk sebagai teks (bukan HTML), menu mengikuti izin, permintaan yang dikirim benar, dan galat ditampilkan.
// Pemeriksaan CSP dan id elemen dilakukan oleh `npm run periksa`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const baca = (p) => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8');

class Elemen {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.anak = [];
    this.atribut = {};
    this.teks = '';
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.dataset = {};
    this.className = '';
    this.pendengar = {};
    const kelas = new Set();
    this.classList = { toggle: (k, on) => { if (on === undefined ? !kelas.has(k) : on) { kelas.add(k); } else { kelas.delete(k); } }, contains: (k) => kelas.has(k), add: (k) => kelas.add(k), remove: (k) => kelas.delete(k) };
  }
  get textContent() { return this.anak.length ? this.anak.map((a) => a.textContent).join('') : this.teks; }
  set textContent(v) { this.teks = String(v); this.anak = []; }
  get firstChild() { return this.anak[0] || null; }
  appendChild(a) { this.anak.push(a); return a; }
  removeChild(a) { this.anak = this.anak.filter((x) => x !== a); return a; }
  setAttribute(k, v) { this.atribut[k] = v; if (k === 'value') { this.value = v; } }
  addEventListener(t, f) { (this.pendengar[t] = this.pendengar[t] || []).push(f); }
  async picu(t) { for (const f of this.pendengar[t] || []) { await f({ preventDefault() {} }); } }
  semua(kondisi, hasil = []) { if (kondisi(this)) { hasil.push(this); } for (const a of this.anak) { if (a.semua) { a.semua(kondisi, hasil); } } return hasil; }
}

function buatHalaman(berkasHtml, aksiServer) {
  const html = baca(berkasHtml);
  const id = {};
  for (const m of html.matchAll(/<(\w+)([^>]*?)\sid="([^"]+)"([^>]*)>([^<]*)/g)) {
    const e = new Elemen(m[1]);
    e.teks = m[5].trim();
    e.hidden = /\shidden(\s|>|$)/.test(m[2] + ' ' + m[4] + '>');
    id[m[3]] = e;
  }
  const dokumen = {
    createElement: (t) => new Elemen(t),
    createTextNode: (t) => ({ nodeType: 3, textContent: String(t) }),
    getElementById: (k) => id[k] || null,
    querySelector: () => null,
    addEventListener() {}
  };
  const panggilan = [];
  const pindah = [];
  const fetchTiruan = async (url, opsi = {}) => {
    if (url === '/api/health') {
      return new Response(JSON.stringify({ ok: true, data: { status: 'ok', waktuServer: '2026-12-05T10:00:00+07:00', binding: { DB: { status: 'terhubung' }, BUCKET: { status: 'terhubung' } } } }), { status: 200 });
    }
    const badan = JSON.parse(opsi.body);
    panggilan.push(badan);
    const hasil = aksiServer(badan, opsi);
    if (hasil && hasil.opaqueredirect) { return { type: 'opaqueredirect', status: 0, json: async () => { throw new Error('tidak ada isi'); } }; }
    return new Response(JSON.stringify(hasil.json), { status: hasil.status || 200 });
  };
  const konteks = vm.createContext({ document: dokumen, fetch: fetchTiruan, console, setTimeout, clearTimeout, AbortController, location: { assign: (u) => pindah.push(u) }, Response });
  const jalankan = (berkas) => vm.runInContext(baca(berkas), konteks);
  return { id, konteks, panggilan, pindah, jalankan };
}

const tunggu = async (kondisi, ket = 'kondisi') => {
  for (let i = 0; i < 100; i++) { if (kondisi()) { return; } await new Promise((r) => setTimeout(r, 5)); }
  assert.fail(`menunggu terlalu lama: ${ket}`);
};
const SESI = (peran, izin, email = 'saya@contoh.id') => ({ ok: true, data: { email, nama: 'Uji ' + peran, peran, izin, loginTerakhir: '2026-12-04T09:30:00+07:00' } });
const IZIN_VIEWER = ['sesi.lihat', 'dokumen.lihat'];
const IZIN_ADMIN = [...IZIN_VIEWER, 'pengguna.lihat'];
const IZIN_SUPER = [...IZIN_ADMIN, 'pengguna.kelola'];

test('dashboard: menampilkan akun, menu Pengguna mengikuti izin, dan layanan dimuat', async () => {
  for (const [peran, izin, tampil] of [['VIEWER', IZIN_VIEWER, false], ['ADMIN', IZIN_ADMIN, true]]) {
    const h = buatHalaman('public/dashboard.html', () => ({ json: SESI(peran, izin) }));
    h.jalankan('public/assets/common.js'); h.jalankan('public/assets/admin.js'); h.jalankan('public/assets/dashboard.js');
    await tunggu(() => h.id['nilai-akun-nama'].textContent !== '-', 'nama akun');
    assert.equal(h.id['nilai-akun-nama'].textContent, 'Uji ' + peran);
    assert.equal(h.id['nilai-akun-email'].textContent, 'saya@contoh.id');
    assert.equal(h.id['nilai-akun-peran'].textContent, { VIEWER: 'Viewer', ADMIN: 'Admin' }[peran]);
    assert.equal(h.id['nilai-akun-login'].textContent, '04-12-2026 09:30 WIB');
    assert.equal(h.id['menu-pengguna'].hidden, !tampil, `menu Pengguna untuk ${peran}`);
    assert.equal(h.id['pesan-akun'].hidden, true);
    await tunggu(() => h.id['nilai-layanan'].textContent === 'Layanan aktif', 'status layanan');
  }
});

test('dashboard: galat akun dan sesi berakhir ditampilkan, bukan diabaikan', async () => {
  let h = buatHalaman('public/dashboard.html', () => ({ status: 403, json: { ok: false, kode: 'AKUN_TIDAK_TERDAFTAR', pesan: 'Akun Anda tidak terdaftar atau tidak aktif. Hubungi Super Admin.', ref: 'ABCD1234' } }));
  h.jalankan('public/assets/common.js'); h.jalankan('public/assets/admin.js'); h.jalankan('public/assets/dashboard.js');
  await tunggu(() => !h.id['pesan-akun'].hidden, 'pesan galat');
  assert.match(h.id['pesan-akun'].textContent, /tidak terdaftar/);
  assert.equal(h.id['nilai-akun-nama'].textContent, '-');

  h = buatHalaman('public/dashboard.html', () => ({ opaqueredirect: true }));
  h.jalankan('public/assets/common.js'); h.jalankan('public/assets/admin.js'); h.jalankan('public/assets/dashboard.js');
  await tunggu(() => !h.id['pesan-akun'].hidden, 'pesan sesi berakhir');
  assert.match(h.id['pesan-akun'].textContent, /Sesi masuk Anda berakhir/);
});

test('dashboard: tombol Keluar mencatat logout lalu pindah ke alamat logout Access, dan menolak alamat asing', async () => {
  for (const [dariServer, tujuan] of [['/cdn-cgi/access/logout', '/cdn-cgi/access/logout'], ['https://jahat.example/phish', '/cdn-cgi/access/logout']]) {
    const h = buatHalaman('public/dashboard.html', (b) => (b.action === 'sesi.keluar' ? { json: { ok: true, data: { urlKeluar: dariServer } } } : { json: SESI('OPERATOR', IZIN_VIEWER) }));
    h.jalankan('public/assets/common.js'); h.jalankan('public/assets/admin.js'); h.jalankan('public/assets/dashboard.js');
    await tunggu(() => h.id['nilai-akun-nama'].textContent !== '-');
    await h.id['tombol-keluar'].picu('click');
    assert.ok(h.panggilan.some((p) => p.action === 'sesi.keluar'));
    assert.deepEqual(h.pindah, [tujuan]);
  }
});

function serverPengguna(peranSaya, izin, daftar) {
  return (b) => {
    if (b.action === 'sesi.saya') { return { json: SESI(peranSaya, izin, 'saya@contoh.id') }; }
    if (b.action === 'pengguna.daftar') { return { json: { ok: true, data: { pengguna: daftar } } }; }
    if (b.action === 'pengguna.ubah') { return { json: { ok: true, data: { ...daftar.find((p) => p.id === b.payload.id), ...b.payload } } }; }
    if (b.action === 'pengguna.buat') { return { json: { ok: true, data: { id: 'x', ...b.payload, aktif: true } } }; }
    return { status: 404, json: { ok: false, kode: 'AKSI_TIDAK_DIKENAL', pesan: 'x' } };
  };
}
const DAFTAR = [
  { id: 'id-saya', email: 'saya@contoh.id', nama: 'Saya', peran: 'SUPER_ADMIN', aktif: true, loginTerakhir: '2026-12-04T09:30:00+07:00' },
  { id: 'id-lain', email: 'lain@contoh.id', nama: '<img src=x onerror=alert(1)>', peran: 'OPERATOR', aktif: true, loginTerakhir: null }
];

test('pengguna: Super Admin dapat mengubah peran dan status orang lain, tidak akun sendiri, dan nama berbahaya tetap teks', async () => {
  const h = buatHalaman('public/dashboard/pengguna.html', serverPengguna('SUPER_ADMIN', IZIN_SUPER, DAFTAR));
  h.jalankan('public/assets/common.js'); h.jalankan('public/assets/admin.js'); h.jalankan('public/assets/pengguna.js');
  await tunggu(() => h.id['badan-pengguna'].anak.length === 2, 'baris pengguna');
  assert.equal(h.id['kartu-tambah'].hidden, false);
  const [barisSaya, barisLain] = h.id['badan-pengguna'].anak;
  assert.equal(barisSaya.semua((e) => e.tagName === 'SELECT').length, 0, 'akun sendiri tidak punya pilihan peran');
  assert.equal(barisSaya.semua((e) => e.tagName === 'BUTTON').length, 0, 'akun sendiri tidak punya tombol status');
  assert.match(barisSaya.textContent, /Saya \(Anda\)/);
  assert.ok(barisLain.textContent.includes('<img src=x onerror=alert(1)>'), 'nama tampil apa adanya sebagai teks');
  assert.equal(h.id['badan-pengguna'].semua((e) => e.tagName === 'IMG').length, 0, 'tidak ada elemen gambar yang terbentuk');

  const pilih = barisLain.semua((e) => e.tagName === 'SELECT')[0];
  pilih.value = 'VIEWER';
  await pilih.picu('change');
  assert.deepEqual(h.panggilan.find((p) => p.action === 'pengguna.ubah').payload, { id: 'id-lain', peran: 'VIEWER' });
  const tombol = barisLain.semua((e) => e.tagName === 'BUTTON')[0];
  await tombol.picu('click');
  assert.deepEqual(h.panggilan.filter((p) => p.action === 'pengguna.ubah')[1].payload, { id: 'id-lain', aktif: false });

  h.id['isian-email'].value = '  guru@contoh.id ';
  h.id['isian-nama'].value = ' Guru Baru ';
  h.id['isian-peran'].value = 'OPERATOR';
  await h.id['form-tambah'].picu('submit');
  assert.deepEqual(h.panggilan.find((p) => p.action === 'pengguna.buat').payload, { email: 'guru@contoh.id', nama: 'Guru Baru', peran: 'OPERATOR' });
  assert.match(h.id['pesan-pengguna'].textContent, /Cloudflare Access/);
  assert.equal(h.id['isian-email'].value, '');
});

test('pengguna: Admin hanya melihat daftar, tanpa formulir tambah dan tanpa kontrol ubah', async () => {
  const h = buatHalaman('public/dashboard/pengguna.html', serverPengguna('ADMIN', IZIN_ADMIN, DAFTAR));
  h.jalankan('public/assets/common.js'); h.jalankan('public/assets/admin.js'); h.jalankan('public/assets/pengguna.js');
  await tunggu(() => h.id['badan-pengguna'].anak.length === 2);
  assert.equal(h.id['kartu-tambah'].hidden, true);
  assert.equal(h.id['badan-pengguna'].semua((e) => e.tagName === 'SELECT' || e.tagName === 'BUTTON').length, 0);
  assert.match(h.id['keterangan-daftar'].textContent, /hanya dapat melihat/);
});

test('pengguna: Viewer ditolak server dan halaman menjelaskannya tanpa menampilkan data', async () => {
  const h = buatHalaman('public/dashboard/pengguna.html', (b) => (b.action === 'sesi.saya'
    ? { json: SESI('VIEWER', IZIN_VIEWER) }
    : { status: 403, json: { ok: false, kode: 'AKSES_DITOLAK', pesan: 'Peran Anda tidak diizinkan melakukan tindakan ini.' } }));
  h.jalankan('public/assets/common.js'); h.jalankan('public/assets/admin.js'); h.jalankan('public/assets/pengguna.js');
  await tunggu(() => /tidak diizinkan/.test(h.id['keterangan-daftar'].textContent));
  assert.equal(h.id['badan-pengguna'].anak.length, 0);
  assert.equal(h.id['kartu-tambah'].hidden, true);
});

test('pengguna: galat dari server (email ganda) ditampilkan dengan kode rujukan', async () => {
  const h = buatHalaman('public/dashboard/pengguna.html', (b) => (b.action === 'pengguna.buat'
    ? { status: 409, json: { ok: false, kode: 'EMAIL_SUDAH_ADA', pesan: 'Email sudah terdaftar.', ref: 'REF12345' } }
    : serverPengguna('SUPER_ADMIN', IZIN_SUPER, DAFTAR)(b)));
  h.jalankan('public/assets/common.js'); h.jalankan('public/assets/admin.js'); h.jalankan('public/assets/pengguna.js');
  await tunggu(() => h.id['badan-pengguna'].anak.length === 2);
  h.id['isian-email'].value = 'lain@contoh.id'; h.id['isian-nama'].value = 'Ganda';
  await h.id['form-tambah'].picu('submit');
  assert.match(h.id['pesan-pengguna'].textContent, /Email sudah terdaftar\. \(kode rujukan REF12345\)/);
  assert.equal(h.id['pesan-pengguna'].classList.contains('catatan-galat'), true);
});
