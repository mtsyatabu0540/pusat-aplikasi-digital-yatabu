// Pemeriksaan proyek tanpa dependensi tambahan. Jalankan: npm run periksa
// Memeriksa: berkas wajib, sintaks JavaScript, wrangler.jsonc, dan pola rahasia yang tertulis langsung.

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, extname, basename } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const akar = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const BERKAS_WAJIB = [
  'package.json', 'wrangler.jsonc', '.gitignore', 'README.md',
  'public/index.html', 'public/login.html', 'public/dashboard.html', 'public/verification.html', 'public/_headers',
  'public/assets/styles.css', 'public/assets/common.js', 'public/assets/dashboard.js', 'public/assets/verification.js', 'public/assets/favicon.svg',
  'src/index.js', 'src/routes.js', 'src/router.js', 'src/errors.js', 'src/validation.js', 'src/cors.js', 'src/health.js',
  'src/auth.js', 'src/documents.js', 'src/verification.js', 'src/utils.js',
  'modules/index.js', 'migrations/README.md', 'tests/backend.test.js',
  'src/storage.js', 'src/data/db.js', 'src/data/ids.js', 'src/data/audit.js', 'src/data/users.js', 'src/data/settings.js',
  'src/data/documents.js', 'src/data/berkas.js',
  'migrations/0001_inti.sql', 'migrations/0002_pengaturan_awal.sql', 'migrations/0003_pemicu_inti.sql',
  'migrations/0100_dokumen.sql', 'migrations/0101_pemicu_dokumen.sql',
  'tests/data.test.js', 'tests/penyimpanan.test.js', 'tests/skenario.js', 'tests/skenario.test.js', 'tests/cadangan.test.js',
  'tests/helpers/d1-sqlite.js', 'tests/helpers/r2-palsu.js', 'tests/helpers/pdf-uji.js',
  'scripts/uji-lokal.mjs', 'scripts/verifikasi-cadangan.mjs', 'docs/DATABASE_R2.md', 'docs/BACKUP.md',
  'docs/ARSITEKTUR.md', 'docs/INSTALASI_LOKAL.md', 'docs/DEPLOYMENT.md',
  'src/admin.js', 'src/akses.js', 'src/peran.js', 'src/pembatas.js', 'migrations/0200_peran_pengguna.sql',
  'public/dashboard/pengguna.html', 'public/assets/admin.js', 'public/assets/pengguna.js',
  'tests/auth.test.js', 'tests/migrasi-peran.test.js', 'tests/helpers/access-palsu.js', 'docs/AUTENTIKASI.md'
];
const ABAIKAN = new Set(['node_modules', '.git', '.wrangler']);
const EKSTENSI_TEKS = new Set(['.js', '.mjs', '.json', '.jsonc', '.md', '.html', '.css', '.sql', '.txt']);
// D1 membatasi pola LIKE dan GLOB maksimal 50 byte (developers.cloudflare.com/d1/platform/limits).
// SQLite lokal (uji otomatis) tidak punya batas ini, jadi pelanggarannya baru terlihat di D1 sungguhan.
const BATAS_POLA_D1 = 50;
const POLA_RAHASIA = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'kunci privat'],
  [/ghp_[A-Za-z0-9]{36}/, 'token GitHub'],
  [/github_pat_[A-Za-z0-9_]{20,}/, 'token GitHub'],
  [/AIza[0-9A-Za-z_-]{35}/, 'kunci API Google'],
  [/(secret|token|password|passwd|api[_-]?key)\s*[:=]\s*["'][^"'\s]{8,}["']/i, 'kata sandi atau token tertulis langsung']
];

let jumlahGalat = 0;
let jumlahPeringatan = 0;
const ok = (m) => console.log('[OK] ' + m);
const bad = (m) => { jumlahGalat++; console.log('[GALAT] ' + m); };
const warn = (m) => { jumlahPeringatan++; console.log('[PERINGATAN] ' + m); };

function semuaBerkas(dir) {
  const hasil = [];
  for (const nama of readdirSync(dir)) {
    if (ABAIKAN.has(nama)) { continue; }
    const jalur = join(dir, nama);
    if (statSync(jalur).isDirectory()) { hasil.push(...semuaBerkas(jalur)); } else { hasil.push(jalur); }
  }
  return hasil;
}

// Menghapus komentar // dan /* */ pada JSONC tanpa merusak teks di dalam tanda kutip.
function hapusKomentar(teks) {
  let keluar = '';
  let dalamTeks = false;
  for (let i = 0; i < teks.length; i++) {
    const c = teks[i];
    const n = teks[i + 1];
    if (dalamTeks) {
      keluar += c;
      if (c === '\\') { keluar += n; i++; } else if (c === '"') { dalamTeks = false; }
    } else if (c === '"') {
      dalamTeks = true; keluar += c;
    } else if (c === '/' && n === '/') {
      while (i < teks.length && teks[i] !== '\n') { i++; }
      keluar += '\n';
    } else if (c === '/' && n === '*') {
      i += 2;
      while (i < teks.length && !(teks[i] === '*' && teks[i + 1] === '/')) { i++; }
      i++;
    } else {
      keluar += c;
    }
  }
  return keluar;
}

// 1. Berkas wajib
const hilang = BERKAS_WAJIB.filter((b) => !existsSync(join(akar, b)));
if (hilang.length) { bad('Berkas wajib tidak ada: ' + hilang.join(', ')); } else { ok(BERKAS_WAJIB.length + ' berkas wajib ada.'); }

const berkas = semuaBerkas(akar);

// 2. Sintaks JavaScript
const skrip = berkas.filter((b) => ['.js', '.mjs'].includes(extname(b)));
let sintaksBuruk = 0;
for (const b of skrip) {
  const h = spawnSync(process.execPath, ['--check', b], { encoding: 'utf8' });
  if (h.status !== 0) { sintaksBuruk++; bad('Sintaks salah di ' + relative(akar, b) + ': ' + (h.stderr || '').split('\n')[0]); }
}
if (!sintaksBuruk) { ok('Sintaks ' + skrip.length + ' berkas JavaScript benar.'); }

// 3. wrangler.jsonc
try {
  const w = JSON.parse(hapusKomentar(readFileSync(join(akar, 'wrangler.jsonc'), 'utf8')));
  if (w.name && w.main && existsSync(join(akar, w.main))) { ok('wrangler.jsonc terbaca (name: ' + w.name + ', main: ' + w.main + ').'); }
  else { bad('wrangler.jsonc: name atau main tidak valid.'); }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(w.compatibility_date || '')) { bad('wrangler.jsonc: compatibility_date harus berformat yyyy-MM-dd.'); }
  const db = (w.d1_databases || []).find((d) => d.binding === 'DB');
  const r2 = (w.r2_buckets || []).find((d) => d.binding === 'BUCKET');
  if (!db) { bad('Binding D1 "DB" tidak ada.'); }
  else if (String(db.database_id).startsWith('GANTI_')) { warn('database_id D1 masih teks pengganti. Isi sebelum deploy (docs/DEPLOYMENT.md).'); }
  else { ok('database_id D1 sudah diisi.'); }
  if (!r2) { bad('Binding R2 "BUCKET" tidak ada.'); } else { ok('Binding R2 "BUCKET" ada (bucket: ' + r2.bucket_name + ').'); }
  if (w.vars && String(w.vars.CORS_ORIGINS || '').includes('*')) { bad('CORS_ORIGINS tidak boleh memuat "*".'); }
  // Cloudflare Access (Tahap 6): TEAM_DOMAIN wajib berbentuk <tim>.cloudflareaccess.com. POLICY_AUD wajib diisi agar login berfungsi.
  const tim = String((w.vars && w.vars.TEAM_DOMAIN) || '').trim().replace(/^https:\/\//, '').replace(/\/+$/, '');
  if (!/^[a-z0-9][a-z0-9-]{0,62}\.cloudflareaccess\.com$/i.test(tim)) { bad('wrangler.jsonc: vars.TEAM_DOMAIN harus berbentuk <nama-tim>.cloudflareaccess.com.'); }
  else { ok('TEAM_DOMAIN Access terisi (' + tim + ').'); }
  const aud = String((w.vars && w.vars.POLICY_AUD) || '').trim();
  if (!aud) { warn('vars.POLICY_AUD masih kosong. Selama kosong, semua rute admin menjawab 503. Isi dengan AUD tag aplikasi Access (docs/AUTENTIKASI.md).'); }
  else if (!/^[A-Za-z0-9]{32,128}$/.test(aud)) { bad('wrangler.jsonc: vars.POLICY_AUD bentuknya tidak sah (harus 32 sampai 128 huruf atau angka).'); }
  else { ok('POLICY_AUD Access terisi.'); }
} catch (e) {
  bad('wrangler.jsonc tidak dapat dibaca: ' + e.message);
}

// 4. .gitignore melindungi berkas rahasia
const gi = existsSync(join(akar, '.gitignore')) ? readFileSync(join(akar, '.gitignore'), 'utf8') : '';
const perluDiabaikan = ['.dev.vars', '.env', 'node_modules/', '.wrangler/'];
const takDiabaikan = perluDiabaikan.filter((p) => !gi.split('\n').map((x) => x.trim()).includes(p));
if (takDiabaikan.length) { bad('.gitignore belum memuat: ' + takDiabaikan.join(', ')); } else { ok('.gitignore melindungi berkas rahasia.'); }

// 5. Pola rahasia
const temuan = [];
for (const b of berkas) {
  if (!EKSTENSI_TEKS.has(extname(b)) || basename(b) === 'periksa-proyek.mjs') { continue; }
  const isi = readFileSync(b, 'utf8');
  for (const [pola, nama] of POLA_RAHASIA) {
    if (pola.test(isi)) { temuan.push(relative(akar, b) + ' (' + nama + ')'); }
  }
}
if (temuan.length) { bad('Dugaan rahasia tertulis di: ' + temuan.join('; ')); } else { ok('Tidak ada pola rahasia yang dikenal di berkas teks.'); }

// 6. Frontend: tautan lokal, id elemen yang dipakai skrip, dan kepatuhan CSP (tanpa skrip atau gaya inline)
const halamanHtml = berkas.filter((b) => extname(b) === '.html' && relative(akar, b).startsWith('public'));
const masalahFrontend = [];
function adaBerkasPublik(jalur) {
  const bersih = jalur.split('#')[0].split('?')[0];
  if (bersih === '/' || bersih === '') { return existsSync(join(akar, 'public/index.html')); }
  return existsSync(join(akar, 'public' + bersih)) || existsSync(join(akar, 'public' + bersih + '.html'));
}
for (const h of halamanHtml) {
  const isi = readFileSync(h, 'utf8');
  const nama = relative(akar, h);
  for (const m of isi.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
    if (m[1].startsWith('//') || m[1].startsWith('/api/')) { continue; }
    if (!adaBerkasPublik(m[1])) { masalahFrontend.push(nama + ': tautan ' + m[1] + ' tidak menuju berkas yang ada'); }
  }
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(isi)) { masalahFrontend.push(nama + ': ada <script> inline (melanggar CSP)'); }
  if (/<style[\s>]/i.test(isi) || /\sstyle="/i.test(isi)) { masalahFrontend.push(nama + ': ada gaya inline (melanggar CSP)'); }
  if (/\son[a-z]+\s*=\s*["']/i.test(isi)) { masalahFrontend.push(nama + ': ada atribut event inline (melanggar CSP)'); }
  const idHalaman = new Set([...isi.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const s of isi.matchAll(/<script[^>]*\ssrc="\/assets\/([^"]+)"/g)) {
    if (s[1] === 'common.js') { continue; }
    const js = readFileSync(join(akar, 'public/assets', s[1]), 'utf8');
    // id dibaca lewat getElementById('x') langsung atau lewat fungsi bantu isi('x', ...) di dashboard.js
    for (const g of js.matchAll(/(?:getElementById|isi)\('([^']+)'/g)) {
      if (!idHalaman.has(g[1])) { masalahFrontend.push(nama + ': ' + s[1] + ' memakai id "' + g[1] + '" yang tidak ada di halaman'); }
    }
  }
}
if (masalahFrontend.length) { masalahFrontend.forEach((m) => bad('Frontend: ' + m)); } else { ok('Frontend: ' + halamanHtml.length + ' halaman, tautan lokal, id skrip, dan aturan CSP sesuai.'); }

// 7. Migrasi D1: penamaan berurutan, tanpa BLOB (PDF tidak boleh disimpan di D1), pola GLOB/LIKE sesuai batas D1,
//    dan peringatan untuk perintah merusak
const berkasMigrasi = berkas.filter((b) => relative(akar, b).startsWith('migrations') && extname(b) === '.sql').map((b) => basename(b)).sort();
const masalahMigrasi = [];
let nomorSebelumnya = -1;
for (const nama of berkasMigrasi) {
  const m = /^(\d{4})_[a-z0-9_]+\.sql$/.exec(nama);
  if (!m) { masalahMigrasi.push(nama + ': nama harus berformat NNNN_deskripsi.sql'); continue; }
  if (Number(m[1]) <= nomorSebelumnya) { masalahMigrasi.push(nama + ': nomor tidak naik atau dipakai ganda'); }
  nomorSebelumnya = Number(m[1]);
  const isi = readFileSync(join(akar, 'migrations', nama), 'utf8').replace(/--.*$/gm, '');
  if (/\bBLOB\b/i.test(isi)) { masalahMigrasi.push(nama + ': memuat kolom BLOB (PDF tidak boleh disimpan di D1)'); }
  // Pola yang terlalu panjang tidak gagal saat tabel dibuat, tetapi saat baris ditulis ("LIKE or GLOB pattern too complex").
  for (const pola of isi.matchAll(/\b(?:GLOB|LIKE)\s+'((?:[^']|'')*)'/gi)) {
    const byte = Buffer.byteLength(pola[1].replace(/''/g, "'"), 'utf8');
    if (byte > BATAS_POLA_D1) { masalahMigrasi.push(nama + ': pola GLOB/LIKE ' + byte + ' byte melebihi batas D1 (' + BATAS_POLA_D1 + ' byte); pecah menjadi pola pendek per bagian'); }
  }
  if (/\bDROP\s+TABLE\b/i.test(isi)) { warn('Migrasi ' + nama + ' memuat DROP TABLE. Pastikan sudah ada backup (docs/BACKUP.md).'); }
}
if (masalahMigrasi.length) { masalahMigrasi.forEach((m) => bad('Migrasi: ' + m)); } else { ok('Migrasi: ' + berkasMigrasi.length + ' berkas berurutan, tanpa kolom BLOB, pola GLOB/LIKE dalam batas D1.'); }

// 8. Kode Worker: pola dari parameter (LIKE ? atau GLOB ?) bisa melebihi batas 50 byte D1 bila diisi masukan pengguna.
//    Uji lokal tidak menangkapnya. Gunakan instr(lower(kolom), lower(?)) untuk pencarian teks.
const masalahKode = [];
for (const b of berkas.filter((x) => relative(akar, x).startsWith('src') && ['.js', '.mjs'].includes(extname(x)))) {
  if (/\b(?:LIKE|GLOB)\s+\?/i.test(readFileSync(b, 'utf8'))) {
    masalahKode.push(relative(akar, b) + ': memakai LIKE/GLOB dengan parameter; D1 membatasi pola 50 byte. Pakai instr(lower(kolom), lower(?))');
  }
}
if (masalahKode.length) { masalahKode.forEach((m) => bad('Kode: ' + m)); } else { ok('Kode: tidak ada LIKE/GLOB berparameter di src (batas pola D1 50 byte).'); }

// 9. Modul: setiap rute modul wajib memanggil wajibLogin kecuali sengaja publik (tandai dengan komentar "RUTE-PUBLIK").
const berkasModul = berkas.filter((x) => /^modules\/[^/]+\/.+\.m?js$/.test(relative(akar, x).replace(/\\/g, '/')));
const tanpaLogin = [];
for (const b of berkasModul) {
  const isi = readFileSync(b, 'utf8');
  if (/\btangani\s*:/.test(isi) && !/\bwajibLogin\b/.test(isi) && !/RUTE-PUBLIK/.test(isi)) { tanpaLogin.push(relative(akar, b)); }
}
if (tanpaLogin.length) { tanpaLogin.forEach((m) => bad('Modul ' + m + ' mendaftarkan rute tetapi tidak memanggil wajibLogin (beri komentar RUTE-PUBLIK bila memang publik).')); }
else { ok('Modul: semua rute memanggil wajibLogin atau ditandai publik.'); }

console.log('\nRINGKASAN: ' + jumlahGalat + ' galat, ' + jumlahPeringatan + ' peringatan.');
process.exit(jumlahGalat ? 1 : 0);
