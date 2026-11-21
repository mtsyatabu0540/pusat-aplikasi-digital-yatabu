// Router API terstruktur. Mendukung segmen tetap, parameter (:nama), dan wildcard akhir (/*).
// Rute yang bentuknya sama (bertabrakan) ditolak saat didaftarkan. Bila beberapa rute cocok,
// rute paling spesifik menang: tetap lebih utama dari parameter, parameter lebih utama dari wildcard.

import { GalatAplikasi, metodeTidakDiizinkan } from './errors.js';

const SKOR = { tetap: 3, param: 2, semua: 1 };

function pecah(pola) {
  if (!pola.startsWith('/')) { throw new Error(`Pola rute harus diawali "/": ${pola}`); }
  const bagian = pola === '/' ? [] : pola.slice(1).split('/');
  return bagian.map((s, i) => {
    if (s === '') { throw new Error(`Pola rute tidak boleh punya segmen kosong: ${pola}`); }
    if (s === '*') {
      if (i !== bagian.length - 1) { throw new Error(`"*" hanya boleh di akhir pola: ${pola}`); }
      return { jenis: 'semua' };
    }
    if (s.startsWith(':')) {
      if (!/^:[A-Za-z][A-Za-z0-9_]*$/.test(s)) { throw new Error(`Nama parameter tidak valid pada pola: ${pola}`); }
      return { jenis: 'param', nama: s.slice(1) };
    }
    return { jenis: 'tetap', nilai: s };
  });
}

function pecahPath(pathname) {
  const bersih = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  return bersih === '/' ? [] : bersih.slice(1).split('/');
}

function cocokkan(segmenPath, rute) {
  const param = {};
  for (let i = 0; i < rute.segmen.length; i++) {
    const s = rute.segmen[i];
    if (s.jenis === 'semua') { return segmenPath.length > i ? param : null; }
    if (i >= segmenPath.length) { return null; }
    if (s.jenis === 'tetap') {
      if (s.nilai !== segmenPath[i]) { return null; }
    } else {
      try { param[s.nama] = decodeURIComponent(segmenPath[i]); }
      catch (e) { throw new GalatAplikasi(400, 'URL_TIDAK_VALID', 'Alamat mengandung karakter yang tidak valid.'); }
    }
  }
  return segmenPath.length === rute.segmen.length ? param : null;
}

function bandingkanSkor(a, b) {
  const n = Math.min(a.segmen.length, b.segmen.length);
  for (let i = 0; i < n; i++) {
    const d = SKOR[a.segmen[i].jenis] - SKOR[b.segmen[i].jenis];
    if (d !== 0) { return d; }
  }
  return a.segmen.length - b.segmen.length;
}

export class Router {
  constructor() {
    this.rute = [];
    this.kunci = new Set();
  }

  /** Mendaftarkan rute. Melempar galat bila bentuk rute sama dengan rute yang sudah ada untuk metode yang sama. */
  tambah(metode, pola, tangani) {
    if (typeof tangani !== 'function') { throw new Error(`Penangan rute harus berupa fungsi: ${metode} ${pola}`); }
    const segmen = pecah(pola);
    const bentuk = segmen.map((s) => (s.jenis === 'tetap' ? s.nilai : s.jenis === 'param' ? ':' : '*')).join('/');
    const kunci = `${metode.toUpperCase()} /${bentuk}`;
    if (this.kunci.has(kunci)) { throw new Error(`Rute bertabrakan: ${metode.toUpperCase()} ${pola}`); }
    this.kunci.add(kunci);
    this.rute.push({ metode: metode.toUpperCase(), pola, segmen, tangani });
    return this;
  }

  get(pola, tangani) { return this.tambah('GET', pola, tangani); }
  post(pola, tangani) { return this.tambah('POST', pola, tangani); }

  /**
   * Menjalankan rute yang cocok. Mengembalikan Response, atau null bila tidak ada rute untuk alamat itu.
   * Melempar 405 (dengan header Allow) bila alamat dikenal tetapi metodenya tidak.
   */
  async tangani(konteks) {
    const segmenPath = pecahPath(konteks.url.pathname);
    const metodeAsli = konteks.request.method.toUpperCase();
    const metode = metodeAsli === 'HEAD' ? 'GET' : metodeAsli;

    const cocok = [];
    for (const r of this.rute) {
      const param = cocokkan(segmenPath, r);
      if (param) { cocok.push({ r, param }); }
    }
    if (!cocok.length) { return null; }

    const untukMetode = cocok.filter((c) => c.r.metode === metode);
    if (!untukMetode.length) {
      const boleh = [...new Set(cocok.map((c) => c.r.metode))];
      if (boleh.includes('GET')) { boleh.push('HEAD'); }
      throw metodeTidakDiizinkan(boleh.sort());
    }

    untukMetode.sort((a, b) => bandingkanSkor(b.r, a.r));
    const terpilih = untukMetode[0];
    const respons = await terpilih.r.tangani({ ...konteks, param: terpilih.param });
    return metodeAsli === 'HEAD'
      ? new Response(null, { status: respons.status, statusText: respons.statusText, headers: respons.headers })
      : respons;
  }
}
