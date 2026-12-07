// Verifikasi token Cloudflare Access (JWT) di dalam Worker. Tanpa dependensi: memakai Web Crypto bawaan.
//
// Mengikuti panduan resmi Cloudflare "Validate JWTs":
//   - token dibaca dari header Cf-Access-Jwt-Assertion (cookie CF_Authorization tidak dipakai, karena Cloudflare
//     menyatakan cookie tidak dijamin diteruskan),
//   - kunci publik diambil dari https://<tim>.cloudflareaccess.com/cdn-cgi/access/certs (bukan ditulis tetap),
//   - tanda tangan RS256, issuer (iss), audience (aud, AUD tag aplikasi), dan masa berlaku (exp, nbf) diperiksa.
//
// Aturan tambahan di sini: algoritma harus tepat RS256 (menolak "none" dan HS256), token harus memuat email,
// panjang token dibatasi, dan alamat pengambilan kunci hanya boleh domain cloudflareaccess.com.
// Semua kegagalan menghasilkan galat 401 dengan pesan yang sama. Alasan rinci hanya untuk log internal (e.alasan).

import { GalatAplikasi } from './errors.js';

export const NAMA_HEADER_AKSES = 'cf-access-jwt-assertion';

const POLA_TIM = /^[a-z0-9][a-z0-9-]{0,62}\.cloudflareaccess\.com$/;
const POLA_AUD = /^[A-Za-z0-9]{32,128}$/;
const POLA_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BATAS_TOKEN = 8192;
const TOLERANSI_DETIK = 60;
const MASA_KUNCI_MS = 60 * 60 * 1000;
const JEDA_UNDUH_ULANG_MS = 60 * 1000;
const BATAS_WAKTU_UNDUH_MS = 5000;

/**
 * Membaca konfigurasi dari variabel Worker: TEAM_DOMAIN (contoh mts-ytb-digital.cloudflareaccess.com, awalan
 * https:// boleh ada) dan POLICY_AUD (AUD tag aplikasi Access). Bila salah satu kosong atau bentuknya salah,
 * semua akses admin ditolak dengan 503 (gagal tertutup).
 */
export function bacaKonfigurasi(env) {
  const tim = String((env && env.TEAM_DOMAIN) || '').trim().toLowerCase().replace(/^https:\/\//, '').replace(/\/+$/, '');
  const aud = String((env && env.POLICY_AUD) || '').trim();
  if (!POLA_TIM.test(tim)) {
    console.error('Konfigurasi akses: TEAM_DOMAIN kosong atau bukan domain *.cloudflareaccess.com.');
    throw new GalatAplikasi(503, 'AKSES_BELUM_DIKONFIGURASI', 'Login petugas belum dikonfigurasi. Hubungi pemilik sistem.');
  }
  if (!POLA_AUD.test(aud)) {
    console.error('Konfigurasi akses: POLICY_AUD kosong atau bentuknya tidak sah.');
    throw new GalatAplikasi(503, 'AKSES_BELUM_DIKONFIGURASI', 'Login petugas belum dikonfigurasi. Hubungi pemilik sistem.');
  }
  return { timDomain: tim, issuer: `https://${tim}`, aud, urlKunci: `https://${tim}/cdn-cgi/access/certs` };
}

function galatToken(alasan) {
  const e = new GalatAplikasi(401, 'TOKEN_TIDAK_VALID', 'Sesi masuk tidak valid atau sudah berakhir. Masuk kembali.');
  e.alasan = alasan;
  return e;
}

function base64UrlKeByte(teks) {
  if (!/^[A-Za-z0-9_-]+$/.test(teks)) { throw new Error('bukan base64url'); }
  let b = teks.replace(/-/g, '+').replace(/_/g, '/');
  while (b.length % 4) { b += '='; }
  const biner = atob(b);
  const hasil = new Uint8Array(biner.length);
  for (let i = 0; i < biner.length; i++) { hasil[i] = biner.charCodeAt(i); }
  return hasil;
}

function bacaBagianJson(teks) {
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(base64UrlKeByte(teks)));
}

// ---------- Kunci publik (JWKS) dengan simpanan sementara ----------

let gudang = { domain: null, kunci: new Map(), diambil: 0, percobaan: 0, menunggu: null };

/** Hanya untuk pengujian. */
export function kosongkanKunciAkses() {
  gudang = { domain: null, kunci: new Map(), diambil: 0, percobaan: 0, menunggu: null };
}

async function unduhKunci(konf) {
  const pengendali = new AbortController();
  const pewaktu = setTimeout(() => pengendali.abort(), BATAS_WAKTU_UNDUH_MS);
  try {
    const r = await fetch(konf.urlKunci, { headers: { accept: 'application/json' }, signal: pengendali.signal });
    if (!r.ok) { throw new Error(`HTTP ${r.status}`); }
    const data = await r.json();
    const baru = new Map();
    for (const jwk of Array.isArray(data && data.keys) ? data.keys : []) {
      if (!jwk || jwk.kty !== 'RSA' || typeof jwk.kid !== 'string' || typeof jwk.n !== 'string' || typeof jwk.e !== 'string') { continue; }
      const kunci = await crypto.subtle.importKey(
        'jwk',
        { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
      );
      baru.set(jwk.kid, kunci);
    }
    if (!baru.size) { throw new Error('tidak ada kunci RSA'); }
    return baru;
  } finally {
    clearTimeout(pewaktu);
  }
}

/**
 * Mengambil kunci untuk `kid`. Kunci disimpan 1 jam. Bila `kid` belum dikenal (kunci baru karena rotasi),
 * kunci diunduh ulang, tetapi paling sering sekali per menit agar token palsu tidak dapat dipakai membebani
 * layanan Cloudflare. Permintaan yang datang bersamaan berbagi satu unduhan.
 */
async function ambilKunci(konf, kid, sekarang) {
  if (gudang.domain !== konf.timDomain) {
    gudang = { domain: konf.timDomain, kunci: new Map(), diambil: 0, percobaan: 0, menunggu: null };
  }
  const segar = gudang.kunci.size > 0 && sekarang - gudang.diambil < MASA_KUNCI_MS;
  if (segar && gudang.kunci.has(kid)) { return gudang.kunci.get(kid); }

  if (gudang.menunggu) {
    await gudang.menunggu.catch(() => {});
    return gudang.kunci.get(kid) || null;
  }
  const bolehUnduh = !gudang.percobaan || sekarang - gudang.percobaan >= JEDA_UNDUH_ULANG_MS;
  if (!bolehUnduh) { return gudang.kunci.get(kid) || null; }

  gudang.percobaan = sekarang;
  const sesi = gudang;
  sesi.menunggu = (async () => {
    try {
      sesi.kunci = await unduhKunci(konf);
      sesi.diambil = sekarang;
    } catch (e) {
      console.error(`Gagal mengambil kunci Access: ${e && e.message}`);
      if (!sesi.kunci.size) {
        throw new GalatAplikasi(503, 'AKSES_TIDAK_DAPAT_DIVERIFIKASI', 'Layanan masuk sedang tidak dapat diperiksa. Coba lagi sebentar lagi.');
      }
      // Kunci lama masih ada: tetap dipakai sampai unduhan berikutnya berhasil.
    }
  })();
  try {
    await sesi.menunggu;
  } finally {
    sesi.menunggu = null;
  }
  return sesi.kunci.get(kid) || null;
}

// ---------- Verifikasi token ----------

/**
 * Memverifikasi token Access. Mengembalikan { email, sub, iat, exp } bila sah.
 * Melempar GalatAplikasi 401 bila token tidak sah, atau 503 bila kunci verifikasi tidak dapat diambil.
 */
export async function verifikasiTokenAkses(token, konf, { sekarang = () => Date.now() } = {}) {
  if (typeof token !== 'string' || token.length === 0 || token.length > BATAS_TOKEN) { throw galatToken('panjang token'); }
  const bagian = token.split('.');
  if (bagian.length !== 3 || bagian.some((b) => b.length === 0)) { throw galatToken('bentuk token'); }

  let header;
  let isi;
  try {
    header = bacaBagianJson(bagian[0]);
    isi = bacaBagianJson(bagian[1]);
  } catch (e) {
    throw galatToken('token tidak dapat dibaca');
  }
  if (!header || typeof header !== 'object' || header.alg !== 'RS256') { throw galatToken('algoritma bukan RS256'); }
  if (typeof header.kid !== 'string' || header.kid.length === 0 || header.kid.length > 200) { throw galatToken('kid tidak ada'); }
  if (!isi || typeof isi !== 'object' || Array.isArray(isi)) { throw galatToken('isi token bukan objek'); }

  const waktu = sekarang();
  const kunci = await ambilKunci(konf, header.kid, waktu);
  if (!kunci) { throw galatToken('kid tidak dikenal'); }

  let tandaTangan;
  try { tandaTangan = base64UrlKeByte(bagian[2]); } catch (e) { throw galatToken('tanda tangan tidak terbaca'); }
  const sah = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', kunci, tandaTangan, new TextEncoder().encode(`${bagian[0]}.${bagian[1]}`));
  if (!sah) { throw galatToken('tanda tangan salah'); }

  const detik = Math.floor(waktu / 1000);
  if (isi.iss !== konf.issuer) { throw galatToken('issuer tidak cocok'); }
  const aud = Array.isArray(isi.aud) ? isi.aud : [isi.aud];
  if (!aud.includes(konf.aud)) { throw galatToken('audience tidak cocok'); }
  if (typeof isi.exp !== 'number' || !Number.isFinite(isi.exp) || detik > isi.exp + TOLERANSI_DETIK) { throw galatToken('token kedaluwarsa'); }
  if (isi.nbf !== undefined && (typeof isi.nbf !== 'number' || !Number.isFinite(isi.nbf) || isi.nbf > detik + TOLERANSI_DETIK)) { throw galatToken('token belum berlaku'); }
  if (typeof isi.iat !== 'number' || !Number.isFinite(isi.iat) || isi.iat > detik + TOLERANSI_DETIK) { throw galatToken('waktu terbit tidak sah'); }
  if (typeof isi.email !== 'string' || isi.email.length > 254 || !POLA_EMAIL.test(isi.email)) { throw galatToken('token tanpa email'); }

  return { email: isi.email.trim().toLowerCase(), sub: typeof isi.sub === 'string' ? isi.sub : null, iat: isi.iat, exp: isi.exp };
}
