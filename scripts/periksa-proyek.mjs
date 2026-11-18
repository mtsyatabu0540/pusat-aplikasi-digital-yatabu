// Pemeriksaan proyek tanpa dependensi tambahan. Jalankan: npm run periksa
// Memeriksa: berkas wajib, sintaks JavaScript, wrangler.jsonc, dan pola rahasia yang tertulis langsung.

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, extname, basename } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const akar = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const BERKAS_WAJIB = [
  'package.json', 'wrangler.jsonc', '.gitignore', 'README.md',
  'public/index.html', 'public/login.html', 'public/dashboard.html', 'public/verification.html', 'public/assets/styles.css',
  'src/index.js', 'src/auth.js', 'src/documents.js', 'src/verification.js', 'src/utils.js',
  'modules/index.js', 'migrations/README.md',
  'docs/ARSITEKTUR.md', 'docs/INSTALASI_LOKAL.md', 'docs/DEPLOYMENT.md'
];
const ABAIKAN = new Set(['node_modules', '.git', '.wrangler']);
const EKSTENSI_TEKS = new Set(['.js', '.mjs', '.json', '.jsonc', '.md', '.html', '.css', '.sql', '.txt']);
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
  const r2 = (w.r2_buckets || []).find((d) => d.binding === 'DOKUMEN');
  if (!db) { bad('Binding D1 "DB" tidak ada.'); }
  else if (String(db.database_id).startsWith('GANTI_')) { warn('database_id D1 masih teks pengganti. Isi sebelum deploy (docs/DEPLOYMENT.md).'); }
  else { ok('database_id D1 sudah diisi.'); }
  if (!r2) { bad('Binding R2 "DOKUMEN" tidak ada.'); } else { ok('Binding R2 "DOKUMEN" ada (bucket: ' + r2.bucket_name + ').'); }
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

console.log('\nRINGKASAN: ' + jumlahGalat + ' galat, ' + jumlahPeringatan + ' peringatan.');
process.exit(jumlahGalat ? 1 : 0);
