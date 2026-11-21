// Middleware CORS yang aman.
// Bawaan: hanya same-origin (tidak ada header CORS sama sekali).
// Origin lain harus didaftarkan eksplisit di variabel CORS_ORIGINS (dipisah koma, contoh https://contoh.id).
// Tanda "*" tidak pernah dipakai, dan cookie atau kredensial lintas origin tidak diizinkan.

import { galat } from './utils.js';

const METODE_BOLEH = 'GET, POST, OPTIONS';
const HEADER_BOLEH = 'Content-Type';
const MAKS_USIA_DETIK = '600';

function originSahih(origin) {
  try {
    const u = new URL(origin);
    const lokal = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    return u.origin === origin && (u.protocol === 'https:' || (lokal && u.protocol === 'http:'));
  } catch (e) {
    return false;
  }
}

/** Daftar origin yang diizinkan. Entri yang bukan origin sahih (termasuk "*") diabaikan. */
export function daftarOriginDiizinkan(env) {
  return String((env && env.CORS_ORIGINS) || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && originSahih(s));
}

function originDiizinkan(request, env) {
  const origin = request.headers.get('origin');
  return origin && daftarOriginDiizinkan(env).includes(origin) ? origin : null;
}

/** Menjawab preflight CORS. Mengembalikan Response bila permintaan adalah preflight, selain itu null. */
export function tanganiPreflight(request, env, ref) {
  if (request.method !== 'OPTIONS') { return null; }
  if (!request.headers.get('origin') || !request.headers.get('access-control-request-method')) { return null; }
  const origin = originDiizinkan(request, env);
  if (!origin) { return galat(403, 'ORIGIN_DITOLAK', 'Asal permintaan tidak diizinkan.', ref); }
  return new Response(null, {
    status: 204,
    headers: {
      'access-control-allow-origin': origin,
      'access-control-allow-methods': METODE_BOLEH,
      'access-control-allow-headers': HEADER_BOLEH,
      'access-control-max-age': MAKS_USIA_DETIK
    }
  });
}

/** Menambah header CORS ke respons API (mengubah objek Headers yang diberikan). */
export function tambahHeaderCors(headers, request, env) {
  headers.append('vary', 'Origin');
  const origin = originDiizinkan(request, env);
  if (origin) { headers.set('access-control-allow-origin', origin); }
}
