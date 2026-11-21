// Titik masuk Worker. Urutan: preflight CORS, routing, penanganan galat, lalu header keamanan dan CORS.
// Berkas statis disajikan langsung oleh Cloudflare dari public/ dan tidak melewati kode ini.

import { buatRef } from './utils.js';
import { ruteTidakDitemukan, tanganiGalat } from './errors.js';
import { tanganiPreflight, tambahHeaderCors } from './cors.js';
import { bangunRouter } from './routes.js';

const router = bangunRouter();

const HEADER_KEAMANAN_API = {
  'x-content-type-options': 'nosniff',
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'"
};

function finalisasi(respons, request, env) {
  const headers = new Headers(respons.headers);
  for (const [nama, nilai] of Object.entries(HEADER_KEAMANAN_API)) {
    if (!headers.has(nama)) { headers.set(nama, nilai); }
  }
  tambahHeaderCors(headers, request, env);
  return new Response(respons.body, { status: respons.status, statusText: respons.statusText, headers });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const adalahApi = url.pathname === '/api' || url.pathname.startsWith('/api/');
    if (!adalahApi) {
      return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Halaman tidak ditemukan.', { status: 404 });
    }

    const ref = buatRef();
    let respons;
    try {
      respons = tanganiPreflight(request, env, ref);
      if (!respons) {
        respons = await router.tangani({ request, env, ctx, ref, url, param: {} });
      }
      if (!respons) { throw ruteTidakDitemukan(); }
    } catch (e) {
      respons = tanganiGalat(e, ref);
    }
    return finalisasi(respons, request, env);
  }
};
