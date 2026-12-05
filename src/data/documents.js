// Data dokumen dan versi dokumen. Seluruh perubahan berjalan sebagai batch (transaksi) bersama catatan auditnya.
// Model: satu dokumen (surat) punya banyak versi. Revisi = versi baru, nomor surat tetap.
// Kunci objek R2 hanya ada di baris database dan TIDAK PERNAH masuk ke DTO yang dikirim ke klien.

import { GalatAplikasi, galatInput } from '../errors.js';
import { validasi } from '../validation.js';
import { sekarangIso } from '../utils.js';
import { ambilDb, jalankanBatch, petakanGalatDb, wajibPelakuNyata } from './db.js';
import { buatIdDokumen, buatKodeVerifikasi, idBaris, kunciNomorSurat, POLA_ID_DOKUMEN, POLA_KODE_VERIFIKASI } from './ids.js';
import { stmtAudit, stmtAuditBilaBerubah } from './audit.js';
import { bacaSemuaSetelan, daftarPilihan } from './settings.js';

const POLA_NOMOR = /^[A-Za-z0-9/.\-_ ,()#&:]+$/;
const STATUS_DOKUMEN = ['DRAFT', 'ACTIVE', 'REVOKED'];

const KOLOM_BERKAS = {
  ASLI: ['original_object_key', 'original_sha256', 'original_size_bytes'],
  FINAL: ['final_object_key', 'final_sha256', 'final_size_bytes']
};

// ---------- Validasi metadata ----------

const SKEMA_METADATA = {
  nomorSurat: { tipe: 'string', min: 3, maks: 100, pola: POLA_NOMOR, label: 'Nomor surat' },
  perihal: { tipe: 'string', wajib: true, min: 3, maks: 300, label: 'Perihal' },
  kategori: { tipe: 'string', maks: 60, bawaan: '', label: 'Kategori' },
  tanggalSurat: { tipe: 'string', wajib: true, maks: 10, label: 'Tanggal surat' },
  namaPenandatangan: { tipe: 'string', wajib: true, min: 1, maks: 150, label: 'Penandatangan 1' },
  jabatanPenandatangan: { tipe: 'string', wajib: true, min: 1, maks: 150, label: 'Jabatan penandatangan 1' },
  namaPenandatangan2: { tipe: 'string', maks: 150, bawaan: '', label: 'Penandatangan 2' },
  jabatanPenandatangan2: { tipe: 'string', maks: 150, bawaan: '', label: 'Jabatan penandatangan 2' }
};

const dua = (n) => String(n).padStart(2, '0');

/** Menerima dd-MM-yyyy atau yyyy-MM-dd. Mengembalikan yyyy-MM-dd, atau null bila tidak sah. */
export function normalisasiTanggal(teks) {
  let m;
  let y, mo, d;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(teks))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(teks))) { d = +m[1]; mo = +m[2]; y = +m[3]; }
  else { return null; }
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d || y < 2000) { return null; }
  const iso = `${y}-${dua(mo)}-${dua(d)}`;
  const batas = new Date(Date.now() + 366 * 86400000).toISOString().slice(0, 10);
  return iso > batas ? null : iso;
}

function cocokkan(nilai, daftar) {
  const k = String(nilai).toLowerCase();
  return daftar.find((x) => x.toLowerCase() === k) || null;
}

/**
 * Memvalidasi metadata surat. Daftar pilihan (kategori, penandatangan, jabatan) diambil dari tabel settings;
 * bila daftar kosong, teks bebas diterima. Mengembalikan data bersih, atau melempar galat 422 dengan rincian per field.
 */
export function validasiMetadata(input, setelan, { nomorWajib = true, tambahan = {} } = {}) {
  const skema = { ...SKEMA_METADATA, ...tambahan, nomorSurat: { ...SKEMA_METADATA.nomorSurat, wajib: nomorWajib } };
  const m = validasi(skema, input);
  const rincian = [];
  const salah = (field, pesan) => rincian.push({ field, pesan });

  for (const f of ['perihal', 'kategori', 'namaPenandatangan', 'jabatanPenandatangan', 'namaPenandatangan2', 'jabatanPenandatangan2']) {
    if (/[<>]/.test(m[f] || '')) { salah(f, 'Tidak boleh memuat karakter < atau >.'); }
  }

  const tanggal = m.tanggalSurat === undefined ? null : normalisasiTanggal(m.tanggalSurat);
  if (!tanggal) { salah('tanggalSurat', 'Tanggal harus dd-MM-yyyy atau yyyy-MM-dd, ada di kalender, tahun 2000 atau lebih, dan tidak lebih dari setahun ke depan.'); }
  m.tanggalSurat = tanggal;

  const pakaiDaftar = (nilai, kunci, field) => {
    const daftar = daftarPilihan(setelan[kunci]);
    if (!nilai || !daftar.length) { return nilai; }
    const cocok = cocokkan(nilai, daftar);
    if (!cocok) { salah(field, 'Harus dipilih dari daftar yang tersedia.'); }
    return cocok || nilai;
  };
  m.kategori = pakaiDaftar(m.kategori, 'document.categories', 'kategori');
  m.namaPenandatangan = pakaiDaftar(m.namaPenandatangan, 'document.signatory_names_1', 'namaPenandatangan');
  m.jabatanPenandatangan = pakaiDaftar(m.jabatanPenandatangan, 'document.signatory_titles_1', 'jabatanPenandatangan');
  m.namaPenandatangan2 = pakaiDaftar(m.namaPenandatangan2, 'document.signatory_names_2', 'namaPenandatangan2');
  m.jabatanPenandatangan2 = pakaiDaftar(m.jabatanPenandatangan2, 'document.signatory_titles_2', 'jabatanPenandatangan2');

  if (Boolean(m.namaPenandatangan2) !== Boolean(m.jabatanPenandatangan2)) {
    salah('namaPenandatangan2', 'Penandatangan 2 dan jabatannya harus diisi berpasangan.');
  } else if (m.namaPenandatangan2 && m.namaPenandatangan2.toLowerCase() === (m.namaPenandatangan || '').toLowerCase()) {
    salah('namaPenandatangan2', 'Penandatangan 2 tidak boleh sama dengan Penandatangan 1.');
  }

  if (rincian.length) { throw galatInput('Data surat tidak valid.', rincian); }
  return m;
}

// ---------- DTO (tanpa kunci objek R2) ----------

function dtoDokumen(d) {
  return {
    documentId: d.document_id,
    nomorSurat: d.document_number,
    perihal: d.title,
    kategori: d.category,
    tanggalSurat: d.document_date,
    namaPenandatangan: d.signatory_1_name,
    jabatanPenandatangan: d.signatory_1_title,
    namaPenandatangan2: d.signatory_2_name,
    jabatanPenandatangan2: d.signatory_2_title,
    status: d.status,
    versiTerkini: d.current_version_number ?? null,
    dibuat: d.created_at,
    diperbarui: d.updated_at
  };
}

function dtoVersi(v) {
  return {
    versi: v.version_number,
    status: v.status,
    kodeVerifikasi: v.verification_code,
    perihal: v.title,
    kategori: v.category,
    tanggalSurat: v.document_date,
    namaPenandatangan: v.signatory_1_name,
    jabatanPenandatangan: v.signatory_1_title,
    namaPenandatangan2: v.signatory_2_name,
    jabatanPenandatangan2: v.signatory_2_title,
    alasanPerubahan: v.change_reason,
    punyaAsli: Boolean(v.original_object_key),
    punyaFinal: Boolean(v.final_object_key),
    ukuranAsli: v.original_size_bytes,
    ukuranFinal: v.final_size_bytes,
    sha256Asli: v.original_sha256,
    sha256Final: v.final_sha256,
    dibuat: v.created_at,
    diaktifkan: v.activated_at,
    digantikan: v.superseded_at,
    dicabut: v.revoked_at,
    alasanPencabutan: v.revoke_reason
  };
}

/** Whitelist field untuk halaman publik (dipakai Tahap 9). Tidak memuat kunci objek, email, atau alasan pencabutan. */
export function dtoPublikVersi(v, d) {
  return {
    nomorSurat: d.document_number,
    perihal: v.title,
    tanggalSurat: v.document_date,
    namaPenandatangan: v.signatory_1_name,
    jabatanPenandatangan: v.signatory_1_title,
    namaPenandatangan2: v.signatory_2_name,
    jabatanPenandatangan2: v.signatory_2_title,
    versi: v.version_number,
    statusVersi: v.status,
    dicatatPada: v.activated_at,
    dicabutPada: v.revoked_at ? v.revoked_at.slice(0, 10) : null,
    digantikanPada: v.superseded_at ? v.superseded_at.slice(0, 10) : null
  };
}

// ---------- Pembacaan ----------

const SELECT_DOKUMEN = `SELECT d.*, cv.version_number AS current_version_number
  FROM documents d LEFT JOIN document_versions cv ON cv.id = d.current_version_id`;

async function barisDokumen(db, documentId) {
  if (!POLA_ID_DOKUMEN.test(String(documentId))) { return null; }
  return db.prepare(`${SELECT_DOKUMEN} WHERE d.document_id = ?`).bind(documentId).first();
}

async function wajibDokumen(db, documentId) {
  const d = await barisDokumen(db, documentId);
  if (!d) { throw new GalatAplikasi(404, 'DOKUMEN_TIDAK_DITEMUKAN', 'Dokumen tidak ditemukan.'); }
  return d;
}

async function barisDraf(db, docPk) {
  return db.prepare("SELECT * FROM document_versions WHERE document_pk = ? AND status = 'DRAFT'").bind(docPk).first();
}

export async function ambilDokumenDetail(env, documentId) {
  const db = ambilDb(env);
  const d = await wajibDokumen(db, documentId);
  const v = await db.prepare('SELECT * FROM document_versions WHERE document_pk = ? ORDER BY version_number DESC').bind(d.id).all();
  return { dokumen: dtoDokumen(d), versi: v.results.map(dtoVersi) };
}

const SKEMA_CARI = {
  q: { tipe: 'string', maks: 100, label: 'Kata kunci' },
  status: { tipe: 'enum', nilai: STATUS_DOKUMEN, label: 'Status' },
  kategori: { tipe: 'string', maks: 60, label: 'Kategori' },
  dari: { tipe: 'string', maks: 10, label: 'Tanggal awal' },
  sampai: { tipe: 'string', maks: 10, label: 'Tanggal akhir' },
  halaman: { tipe: 'integer', min: 1, maks: 100000, bawaan: 1, label: 'Halaman' },
  ukuran: { tipe: 'integer', min: 1, maks: 50, bawaan: 20, label: 'Ukuran halaman' }
};

/** Mencari dokumen: nomor, perihal, penandatangan, ID dokumen, atau kode verifikasi; filter status, kategori, tanggal. */
export async function cariDokumen(env, query, opsi = {}) {
  const db = ambilDb(env);
  const p = validasi(SKEMA_CARI, query, opsi);
  const rincian = [];
  const dari = p.dari ? normalisasiTanggal(p.dari) : null;
  const sampai = p.sampai ? normalisasiTanggal(p.sampai) : null;
  if (p.dari && !dari) { rincian.push({ field: 'dari', pesan: 'Format tanggal tidak sah.' }); }
  if (p.sampai && !sampai) { rincian.push({ field: 'sampai', pesan: 'Format tanggal tidak sah.' }); }
  if (rincian.length) { throw galatInput('Filter pencarian tidak valid.', rincian); }

  const syarat = [];
  const param = [];
  if (p.q) {
    // D1 membatasi pola LIKE/GLOB maksimal 50 byte, padahal kata kunci boleh sampai 100 karakter.
    // Karena itu pencarian memakai instr(lower(kolom), lower(?)): tanpa batas pola, tanpa karakter khusus,
    // dan % atau _ diperlakukan sebagai teks biasa. Huruf besar-kecil diabaikan (sama seperti sebelumnya).
    const kolom = ['d.document_number', 'd.title', 'd.signatory_1_name', 'd.signatory_2_name', 'd.document_id'];
    let klausa = kolom.map((k) => `instr(lower(${k}), lower(?)) > 0`).join(' OR ');
    kolom.forEach(() => param.push(p.q));
    if (POLA_KODE_VERIFIKASI.test(p.q.toUpperCase())) {
      klausa += ' OR EXISTS (SELECT 1 FROM document_versions kv WHERE kv.document_pk = d.id AND kv.verification_code = ?)';
      param.push(p.q.toUpperCase());
    }
    syarat.push(`(${klausa})`);
  }
  if (p.status) { syarat.push('d.status = ?'); param.push(p.status); }
  if (p.kategori) { syarat.push('d.category = ?'); param.push(p.kategori); }
  if (dari) { syarat.push('d.document_date >= ?'); param.push(dari); }
  if (sampai) { syarat.push('d.document_date <= ?'); param.push(sampai); }
  const where = syarat.length ? 'WHERE ' + syarat.join(' AND ') : '';

  const total = (await db.prepare(`SELECT COUNT(*) AS n FROM documents d ${where}`).bind(...param).first()).n;
  const totalHalaman = Math.max(1, Math.ceil(total / p.ukuran));
  const halaman = Math.min(p.halaman, totalHalaman);
  const baris = await db
    .prepare(`${SELECT_DOKUMEN} ${where} ORDER BY d.document_date DESC, d.created_at DESC, d.rowid DESC LIMIT ? OFFSET ?`)
    .bind(...param, p.ukuran, (halaman - 1) * p.ukuran)
    .all();
  return { total, halaman, ukuran: p.ukuran, totalHalaman, items: baris.results.map(dtoDokumen) };
}

/** Pencarian internal berdasarkan kode verifikasi pada QR. Mengembalikan baris mentah (memuat kunci objek): jangan kirim ke klien. */
export async function cariByKodeVerifikasi(env, kode) {
  const db = ambilDb(env);
  const k = String(kode || '').trim().toUpperCase();
  if (!POLA_KODE_VERIFIKASI.test(k)) { return null; }
  const v = await db.prepare('SELECT * FROM document_versions WHERE verification_code = ?').bind(k).first();
  if (!v) { return null; }
  const d = await db.prepare('SELECT * FROM documents WHERE id = ?').bind(v.document_pk).first();
  return { versi: v, dokumen: d };
}

/** Seluruh kunci objek R2 yang dirujuk database (untuk mencari objek yatim). */
export async function semuaKunciBerkas(env) {
  const r = await ambilDb(env)
    .prepare('SELECT original_object_key AS a, final_object_key AS b FROM document_versions WHERE original_object_key IS NOT NULL OR final_object_key IS NOT NULL')
    .all();
  const himpunan = new Set();
  for (const b of r.results) { if (b.a) { himpunan.add(b.a); } if (b.b) { himpunan.add(b.b); } }
  return himpunan;
}

/** Untuk layanan berkas: versi DRAFT milik dokumen (baris mentah). */
export async function ambilDrafMentah(env, documentId) {
  const db = ambilDb(env);
  const d = await wajibDokumen(db, documentId);
  const v = await barisDraf(db, d.id);
  if (!v) { throw new GalatAplikasi(409, 'TIDAK_ADA_DRAF', 'Dokumen ini tidak memiliki versi DRAFT.'); }
  return { dokumen: d, versi: v };
}

/** Untuk layanan berkas: versi tertentu (atau yang terkini bila nomor tidak diberikan). Baris mentah. */
export async function ambilVersiMentah(env, documentId, nomorVersi) {
  const db = ambilDb(env);
  const d = await wajibDokumen(db, documentId);
  const v = nomorVersi
    ? await db.prepare('SELECT * FROM document_versions WHERE document_pk = ? AND version_number = ?').bind(d.id, nomorVersi).first()
    : await db.prepare("SELECT * FROM document_versions WHERE document_pk = ? AND status IN ('ACTIVE', 'REVOKED') ORDER BY version_number DESC LIMIT 1").bind(d.id).first();
  if (!v) { throw new GalatAplikasi(404, 'VERSI_TIDAK_DITEMUKAN', 'Versi dokumen tidak ditemukan.'); }
  return { dokumen: d, versi: v };
}

// ---------- Penulisan ----------

const KOLOM_INSERT_DOK = 'id, document_id, document_number, document_number_key, title, category, document_date, signatory_1_name, signatory_1_title, signatory_2_name, signatory_2_title, status, created_by, created_at, updated_at';
const KOLOM_INSERT_VERSI = 'id, document_pk, version_number, status, verification_code, title, category, document_date, signatory_1_name, signatory_1_title, signatory_2_name, signatory_2_title, created_by, created_at';

/** Membuat dokumen baru berstatus DRAFT beserta versi 1. */
export async function buatDraf(env, input, pelaku, ref) {
  const db = ambilDb(env);
  wajibPelakuNyata(pelaku);
  const m = validasiMetadata(input, await bacaSemuaSetelan(env));
  for (let percobaan = 1; ; percobaan++) {
    const pk = idBaris();
    const vid = idBaris();
    const docId = buatIdDokumen();
    const t = sekarangIso();
    try {
      await jalankanBatch(db, [
        db.prepare(`INSERT INTO documents (${KOLOM_INSERT_DOK}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?)`)
          .bind(pk, docId, m.nomorSurat, kunciNomorSurat(m.nomorSurat), m.perihal, m.kategori, m.tanggalSurat,
            m.namaPenandatangan, m.jabatanPenandatangan, m.namaPenandatangan2, m.jabatanPenandatangan2, pelaku.id, t, t),
        db.prepare(`INSERT INTO document_versions (${KOLOM_INSERT_VERSI}) VALUES (?, ?, 1, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .bind(vid, pk, buatKodeVerifikasi(), m.perihal, m.kategori, m.tanggalSurat,
            m.namaPenandatangan, m.jabatanPenandatangan, m.namaPenandatangan2, m.jabatanPenandatangan2, pelaku.id, t),
        stmtAudit(db, { pelaku, aksi: 'DOCUMENT_CREATED', tipe: 'DOCUMENT', idEntitas: docId, detail: `nomor=${m.nomorSurat}`, ref, waktu: t })
      ]);
      return ambilDokumenDetail(env, docId);
    } catch (e) {
      const g = petakanGalatDb(e);
      if ((g.kode === 'ID_BENTROK' || g.kode === 'KODE_BENTROK') && percobaan < 3) { continue; }
      throw g;
    }
  }
}

/** Mengubah metadata versi DRAFT. Pada dokumen yang belum terbit, data dokumen ikut berubah. */
export async function perbaruiMetadataDraf(env, documentId, input, pelaku, ref) {
  const db = ambilDb(env);
  wajibPelakuNyata(pelaku);
  const { dokumen: d, versi: v } = await ambilDrafMentah(env, documentId);
  const belumTerbit = d.status === 'DRAFT';
  const m = validasiMetadata(input, await bacaSemuaSetelan(env), { nomorWajib: false });
  if (!belumTerbit && m.nomorSurat !== undefined && kunciNomorSurat(m.nomorSurat) !== d.document_number_key) {
    throw galatInput('Nomor surat tidak dapat diubah setelah dokumen terbit.', [{ field: 'nomorSurat', pesan: 'Nomor surat tetap sama pada revisi.' }]);
  }
  const t = sekarangIso();
  const pernyataan = [
    db.prepare(`UPDATE document_versions SET title = ?, category = ?, document_date = ?, signatory_1_name = ?, signatory_1_title = ?, signatory_2_name = ?, signatory_2_title = ?
      WHERE id = ? AND status = 'DRAFT'`)
      .bind(m.perihal, m.kategori, m.tanggalSurat, m.namaPenandatangan, m.jabatanPenandatangan, m.namaPenandatangan2, m.jabatanPenandatangan2, v.id)
  ];
  if (belumTerbit) {
    const nomor = m.nomorSurat ?? d.document_number;
    pernyataan.push(
      db.prepare(`UPDATE documents SET document_number = ?, document_number_key = ?, title = ?, category = ?, document_date = ?, signatory_1_name = ?, signatory_1_title = ?,
        signatory_2_name = ?, signatory_2_title = ?, updated_at = ? WHERE id = ? AND status = 'DRAFT'`)
        .bind(nomor, kunciNomorSurat(nomor), m.perihal, m.kategori, m.tanggalSurat, m.namaPenandatangan, m.jabatanPenandatangan, m.namaPenandatangan2, m.jabatanPenandatangan2, t, d.id)
    );
  }
  pernyataan.push(stmtAuditBilaBerubah(db, { pelaku, aksi: 'DRAFT_UPDATED', tipe: 'DOCUMENT_VERSION', idEntitas: d.document_id, detail: `versi=${v.version_number}`, ref, waktu: t }));
  const hasil = await jalankanBatch(db, pernyataan);
  if (hasil[0].meta.changes === 0) { throw new GalatAplikasi(409, 'DRAF_BERUBAH', 'Draf sudah tidak dapat diubah.'); }
  return ambilDokumenDetail(env, documentId);
}

/** Mencatat penunjuk berkas (kunci R2, hash, ukuran) pada versi DRAFT. Mengembalikan kunci lama agar dapat dihapus dari R2. */
export async function lampirkanBerkas(env, documentId, jenis, berkas, pelaku, ref) {
  const db = ambilDb(env);
  wajibPelakuNyata(pelaku);
  const kolom = KOLOM_BERKAS[jenis];
  if (!kolom) { throw galatInput('Jenis berkas tidak dikenal.', [{ field: 'jenis', pesan: 'Gunakan ASLI atau FINAL.' }]); }
  const { dokumen: d, versi: v } = await ambilDrafMentah(env, documentId);
  const kunciLama = v[kolom[0]] || null;
  const t = sekarangIso();
  const hasil = await jalankanBatch(db, [
    db.prepare(`UPDATE document_versions SET ${kolom[0]} = ?, ${kolom[1]} = ?, ${kolom[2]} = ? WHERE id = ? AND status = 'DRAFT'`)
      .bind(berkas.kunci, berkas.sha256, berkas.ukuran, v.id),
    stmtAuditBilaBerubah(db, { pelaku, aksi: 'FILE_ATTACHED', tipe: 'FILE', idEntitas: d.document_id, detail: `jenis=${jenis} versi=${v.version_number} ukuran=${berkas.ukuran}`, ref, waktu: t })
  ]);
  if (hasil[0].meta.changes === 0) { throw new GalatAplikasi(409, 'DRAF_BERUBAH', 'Draf sudah tidak dapat diubah.'); }
  return { kunciLama };
}

/** Menerbitkan versi DRAFT. Versi ACTIVE sebelumnya otomatis menjadi SUPERSEDED. Semua dalam satu transaksi. */
export async function aktifkanVersi(env, documentId, pelaku, ref) {
  const db = ambilDb(env);
  wajibPelakuNyata(pelaku);
  const { dokumen: d, versi: v } = await ambilDrafMentah(env, documentId);
  if (!v.original_object_key || !v.final_object_key) {
    throw new GalatAplikasi(409, 'BERKAS_BELUM_LENGKAP', 'PDF asli dan PDF final harus tersimpan sebelum diterbitkan.');
  }
  const t = sekarangIso();
  const hasil = await jalankanBatch(db, [
    db.prepare(`UPDATE document_versions SET status = 'SUPERSEDED', superseded_at = ?, superseded_by_version_id = ?
      WHERE document_pk = ? AND status = 'ACTIVE' AND EXISTS (SELECT 1 FROM document_versions WHERE id = ? AND status = 'DRAFT')`)
      .bind(t, v.id, d.id, v.id),
    db.prepare("UPDATE document_versions SET status = 'ACTIVE', activated_at = ?, activated_by = ? WHERE id = ? AND status = 'DRAFT'")
      .bind(t, pelaku.id, v.id),
    db.prepare(`UPDATE documents SET status = 'ACTIVE', current_version_id = ?, title = ?, category = ?, document_date = ?, signatory_1_name = ?, signatory_1_title = ?,
      signatory_2_name = ?, signatory_2_title = ?, updated_at = ?
      WHERE id = ? AND EXISTS (SELECT 1 FROM document_versions WHERE id = ? AND status = 'ACTIVE')`)
      .bind(v.id, v.title, v.category, v.document_date, v.signatory_1_name, v.signatory_1_title, v.signatory_2_name, v.signatory_2_title, t, d.id, v.id),
    stmtAuditBilaBerubah(db, { pelaku, aksi: 'VERSION_ACTIVATED', tipe: 'DOCUMENT_VERSION', idEntitas: d.document_id, detail: `versi=${v.version_number}`, ref, waktu: t })
  ]);
  if (hasil[1].meta.changes !== 1) { throw new GalatAplikasi(409, 'DRAF_BERUBAH', 'Draf berubah saat diterbitkan. Muat ulang lalu coba lagi.'); }
  return ambilDokumenDetail(env, documentId);
}

const SKEMA_ALASAN = { alasan: { tipe: 'string', wajib: true, min: 10, maks: 500, label: 'Alasan' } };

/** Membuat versi DRAFT baru (revisi) untuk dokumen yang sedang ACTIVE. Nomor surat tetap. */
export async function buatRevisi(env, documentId, input, pelaku, ref) {
  const db = ambilDb(env);
  wajibPelakuNyata(pelaku);
  const d = await wajibDokumen(db, documentId);
  if (d.status !== 'ACTIVE') { throw new GalatAplikasi(409, 'STATUS_TIDAK_SESUAI', `Hanya dokumen ACTIVE yang dapat direvisi (status saat ini: ${d.status}).`); }
  if (await barisDraf(db, d.id)) { throw new GalatAplikasi(409, 'REVISI_SEDANG_BERJALAN', 'Sudah ada versi DRAFT untuk dokumen ini.'); }

  const gabungan = {
    perihal: d.title, kategori: d.category, tanggalSurat: d.document_date,
    namaPenandatangan: d.signatory_1_name, jabatanPenandatangan: d.signatory_1_title,
    namaPenandatangan2: d.signatory_2_name, jabatanPenandatangan2: d.signatory_2_title,
    ...(input || {})
  };
  const { alasanRevisi, ...metadata } = gabungan;
  const alasan = validasi(SKEMA_ALASAN, { alasan: alasanRevisi }).alasan;
  const m = validasiMetadata(metadata, await bacaSemuaSetelan(env), { nomorWajib: false });
  if (m.nomorSurat !== undefined && kunciNomorSurat(m.nomorSurat) !== d.document_number_key) {
    throw galatInput('Nomor surat tidak dapat diubah pada revisi.', [{ field: 'nomorSurat', pesan: 'Nomor surat tetap sama pada revisi.' }]);
  }

  for (let percobaan = 1; ; percobaan++) {
    const vid = idBaris();
    const t = sekarangIso();
    try {
      await jalankanBatch(db, [
        db.prepare(`INSERT INTO document_versions (id, document_pk, version_number, status, verification_code, title, category, document_date,
            signatory_1_name, signatory_1_title, signatory_2_name, signatory_2_title, change_reason, created_by, created_at)
          SELECT ?, ?, COALESCE(MAX(version_number), 0) + 1, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
          FROM document_versions WHERE document_pk = ?`)
          .bind(vid, d.id, buatKodeVerifikasi(), m.perihal, m.kategori, m.tanggalSurat, m.namaPenandatangan, m.jabatanPenandatangan,
            m.namaPenandatangan2, m.jabatanPenandatangan2, alasan, pelaku.id, t, d.id),
        stmtAuditBilaBerubah(db, { pelaku, aksi: 'REVISION_CREATED', tipe: 'DOCUMENT', idEntitas: d.document_id, detail: 'versi DRAFT baru dibuat', ref, waktu: t })
      ]);
      return ambilDokumenDetail(env, documentId);
    } catch (e) {
      const g = petakanGalatDb(e);
      if (g.kode === 'KODE_BENTROK' && percobaan < 3) { continue; }
      throw g;
    }
  }
}

/** Mencabut dokumen ACTIVE: versi ACTIVE menjadi REVOKED dan dokumen menjadi REVOKED. */
export async function cabutDokumen(env, documentId, input, pelaku, ref) {
  const db = ambilDb(env);
  wajibPelakuNyata(pelaku);
  const alasan = validasi(SKEMA_ALASAN, input).alasan;
  if (/[<>]/.test(alasan)) { throw galatInput('Alasan tidak valid.', [{ field: 'alasan', pesan: 'Tidak boleh memuat karakter < atau >.' }]); }
  const d = await wajibDokumen(db, documentId);
  if (d.status !== 'ACTIVE') { throw new GalatAplikasi(409, 'STATUS_TIDAK_SESUAI', `Hanya dokumen ACTIVE yang dapat dicabut (status saat ini: ${d.status}).`); }
  if (await barisDraf(db, d.id)) { throw new GalatAplikasi(409, 'REVISI_SEDANG_BERJALAN', 'Batalkan draf revisi lebih dulu sebelum mencabut dokumen.'); }
  const t = sekarangIso();
  const hasil = await jalankanBatch(db, [
    db.prepare("UPDATE document_versions SET status = 'REVOKED', revoked_at = ?, revoked_by = ?, revoke_reason = ? WHERE id = ? AND status = 'ACTIVE'")
      .bind(t, pelaku.id, alasan, d.current_version_id),
    db.prepare("UPDATE documents SET status = 'REVOKED', updated_at = ? WHERE id = ? AND EXISTS (SELECT 1 FROM document_versions WHERE id = ? AND status = 'REVOKED')")
      .bind(t, d.id, d.current_version_id),
    stmtAuditBilaBerubah(db, { pelaku, aksi: 'DOCUMENT_REVOKED', tipe: 'DOCUMENT', idEntitas: d.document_id, detail: `versi=${d.current_version_number}`, ref, waktu: t })
  ]);
  if (hasil[0].meta.changes !== 1) { throw new GalatAplikasi(409, 'DOKUMEN_BERUBAH', 'Dokumen berubah saat dicabut. Muat ulang lalu coba lagi.'); }
  return ambilDokumenDetail(env, documentId);
}

/**
 * Membatalkan versi DRAFT. Draf versi 1 menghapus dokumennya (nomor surat bebas kembali), draf revisi hanya menghapus versinya.
 * Mengembalikan kunci objek R2 yang harus dihapus oleh pemanggil.
 */
export async function batalkanDraf(env, documentId, pelaku, ref) {
  const db = ambilDb(env);
  wajibPelakuNyata(pelaku);
  const { dokumen: d, versi: v } = await ambilDrafMentah(env, documentId);
  const kunci = [v.original_object_key, v.final_object_key].filter(Boolean);
  const hapusDokumen = v.version_number === 1 && d.status === 'DRAFT';
  const t = sekarangIso();
  const hasil = await jalankanBatch(db, [
    hapusDokumen
      ? db.prepare("DELETE FROM documents WHERE id = ? AND status = 'DRAFT'").bind(d.id)
      : db.prepare("DELETE FROM document_versions WHERE id = ? AND status = 'DRAFT'").bind(v.id),
    stmtAuditBilaBerubah(db, { pelaku, aksi: 'DRAFT_CANCELLED', tipe: hapusDokumen ? 'DOCUMENT' : 'DOCUMENT_VERSION', idEntitas: d.document_id, detail: `versi=${v.version_number}`, ref, waktu: t })
  ]);
  if (hasil[0].meta.changes === 0) { throw new GalatAplikasi(409, 'DRAF_BERUBAH', 'Draf sudah tidak dapat dibatalkan.'); }
  return { kunciDihapus: kunci, dokumenDihapus: hapusDokumen };
}
