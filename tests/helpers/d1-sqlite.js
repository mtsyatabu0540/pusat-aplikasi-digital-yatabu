// Adaptor D1 palsu di atas SQLite bawaan Node (node:sqlite, butuh Node 22.13 atau lebih baru).
// D1 adalah SQLite, jadi aturan database (CHECK, UNIQUE, FOREIGN KEY, trigger, indeks parsial) berperilaku sama.
// Yang ditiru dari D1: prepare().bind().first()/all()/run(), batch() sebagai transaksi, galat untuk nilai undefined.
// Yang TIDAK ditiru: jaringan, latensi, batas kuota. Pengujian pada D1 asli dilakukan dengan panduan di docs/DATABASE_R2.md.

import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const FOLDER_MIGRASI = fileURLToPath(new URL('../../migrations/', import.meta.url));

export function terapkanMigrasi(db, { sampai } = {}) {
  const berkas = readdirSync(FOLDER_MIGRASI).filter((f) => f.endsWith('.sql')).sort();
  for (const f of berkas) {
    if (sampai && f > sampai) { break; }
    db.exec(readFileSync(join(FOLDER_MIGRASI, f), 'utf8'));
  }
  return berkas;
}

export function buatD1Sqlite({ migrasi = true, sampai } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const cekParam = (param) => {
    for (const x of param) {
      if (x === undefined) { throw new Error("D1_TYPE_ERROR: Type 'undefined' not supported for value 'undefined'"); }
    }
  };
  const membaca = (sql) => /^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql);

  function pernyataan(sql, param = []) {
    return {
      sql,
      bind: (...p) => { cekParam(p); return pernyataan(sql, p); },
      first: async (kolom) => {
        const b = db.prepare(sql).get(...param);
        if (!b) { return null; }
        const o = { ...b };
        return kolom ? o[kolom] : o;
      },
      all: async () => ({ success: true, results: db.prepare(sql).all(...param).map((b) => ({ ...b })), meta: { changes: 0 } }),
      run: async () => {
        const r = db.prepare(sql).run(...param);
        return { success: true, results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
      }
    };
  }

  const d1 = {
    prepare: (sql) => pernyataan(sql),
    exec: async (sql) => { db.exec(sql); return { count: 1 }; },
    batch: async (daftar) => {
      db.exec('BEGIN');
      try {
        const hasil = [];
        for (const s of daftar) { hasil.push(membaca(s.sql) ? await s.all() : await s.run()); }
        db.exec('COMMIT');
        return hasil;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    mentah: db
  };
  if (migrasi) { terapkanMigrasi(db, { sampai }); }
  return d1;
}
