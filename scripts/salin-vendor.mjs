// Menyalin pustaka pihak ketiga dari node_modules ke public/assets/vendor/ agar disajikan dari domain sendiri
// (CSP situs hanya mengizinkan skrip dari 'self'). Versi dikunci; skrip berhenti bila versi terpasang berbeda.
// Pemakaian:
//   npm install --save-dev --save-exact pdf-lib@1.17.1 pdfjs-dist@3.11.174 qrcode-generator@1.4.4 jsqr@1.4.0
//   npm run vendor:salin
// Lalu commit folder public/assets/vendor/ ke GitHub.

import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// fileURLToPath (bukan URL.pathname) agar jalur benar di Windows maupun Linux/macOS.
const AKAR = join(dirname(fileURLToPath(import.meta.url)), '..');
const TUJUAN = join(AKAR, 'public', 'assets', 'vendor');

const PAKET = { 'pdf-lib': '1.17.1', 'pdfjs-dist': '3.11.174', 'qrcode-generator': '1.4.4', jsqr: '1.4.0' };
const BERKAS = [
  ['qrcode-generator', 'qrcode.js', 'qrcode.js'],
  ['pdf-lib', 'dist/pdf-lib.min.js', 'pdf-lib.min.js'],
  ['pdfjs-dist', 'build/pdf.min.js', 'pdf.min.js'],
  ['pdfjs-dist', 'build/pdf.worker.min.js', 'pdf.worker.min.js'],
  ['jsqr', 'dist/jsQR.js', 'jsQR.js']
];

let galat = 0;
for (const [nama, versi] of Object.entries(PAKET)) {
  const p = join(AKAR, 'node_modules', nama, 'package.json');
  if (!existsSync(p)) { console.error(`GAGAL: ${p} tidak ditemukan. Paket ${nama} belum terpasang di ${AKAR}. Jalankan perintah npm install di komentar atas berkas ini dari folder proyek tersebut.`); galat++; continue; }
  const terpasang = JSON.parse(readFileSync(p, 'utf8')).version;
  if (terpasang !== versi) { console.error(`GAGAL: ${nama} terpasang ${terpasang}, seharusnya ${versi}.`); galat++; }
}
if (galat) { process.exit(1); }

mkdirSync(TUJUAN, { recursive: true });
for (const [nama, sumber, tujuan] of BERKAS) {
  const asal = join(AKAR, 'node_modules', nama, sumber);
  if (!existsSync(asal)) { console.error(`GAGAL: ${asal} tidak ditemukan (struktur paket ${nama} berbeda dari yang diperkirakan).`); process.exit(1); }
  const keluar = join(TUJUAN, tujuan);
  copyFileSync(asal, keluar);
  const hash = createHash('sha256').update(readFileSync(keluar)).digest('hex');
  console.log(`${tujuan.padEnd(22)} ${String(statSync(keluar).size).padStart(8)} byte  sha256 ${hash.slice(0, 16)}...  (${nama}@${PAKET[nama]})`);
}
console.log('Selesai. Commit public/assets/vendor/ ke GitHub.');
