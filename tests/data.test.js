// Uji lapisan data D1 (users, documents, document_versions, audit_logs, settings) pada SQLite sungguhan.
// Butuh Node.js 22.13 atau lebih baru (node:sqlite). Pada versi lebih lama, uji ini dilewati.

import { test } from 'node:test';
import assert from 'node:assert/strict';

let buatD1Sqlite = null;
try { ({ buatD1Sqlite } = await import('./helpers/d1-sqlite.js')); } catch (e) { /* node:sqlite tidak tersedia */ }
const lewati = buatD1Sqlite ? false : 'butuh Node.js 22.13+ (node:sqlite)';

const { buatPengguna, ubahPengguna, ambilPengguna, cariPenggunaByEmail, daftarPengguna } = await import('../src/data/users.js');
const { bacaSemuaSetelan, bacaSetelan, ubahSetelan } = await import('../src/data/settings.js');
const D = await import('../src/data/documents.js');
const { daftarAudit } = await import('../src/data/audit.js');
const { periksaSkema, petakanGalatDb, PELAKU_SISTEM, pelakuDari } = await import('../src/data/db.js');
const { buatKodeVerifikasi, buatIdDokumen, POLA_ID_DOKUMEN, POLA_KODE_VERIFIKASI } = await import('../src/data/ids.js');
const { GalatAplikasi } = await import('../src/errors.js');

async function siapkan() {
  const DB = buatD1Sqlite();
  const env = { DB };
  const admin = await buatPengguna(env, { email: 'Admin@Contoh.id', nama: 'Admin Uji', peran: 'SUPER_ADMIN' }, PELAKU_SISTEM, 'REF00001');
  const petugas = await buatPengguna(env, { email: 'petugas@contoh.id', nama: 'Petugas Uji', peran: 'OPERATOR' }, PELAKU_SISTEM, 'REF00002');
  return { env, DB, admin: pelakuDari(admin), petugas: pelakuDari(petugas), adminDto: admin };
}

const SURAT = (ubah = {}) => ({
  nomorSurat: '001/MTs.YTB/XI/2026', perihal: 'Surat uji sistem', kategori: 'Keputusan', tanggalSurat: '20-11-2026',
  namaPenandatangan: 'Kepala Uji', jabatanPenandatangan: 'Kepala Madrasah', ...ubah
});
const KUNCI_A = 'dokumen/' + 'a'.repeat(64);
const KUNCI_B = 'dokumen/' + 'b'.repeat(64);
const berkas = (kunci, n = 1) => ({ kunci, sha256: String(n).repeat(64), ukuran: 1000 + n });

async function galatDari(janji) {
  try { await janji; } catch (e) { return e; }
  assert.fail('seharusnya melempar galat');
}
function sqlGalat(DB, sql, ...param) {
  try { DB.mentah.prepare(sql).run(...param); } catch (e) { return petakanGalatDb(e); }
  assert.fail('SQL seharusnya ditolak: ' + sql);
}
async function terbitkan(env, pelaku, nomor = '001/MTs.YTB/XI/2026', n = 1) {
  const dok = (await D.buatDraf(env, SURAT({ nomorSurat: nomor }), pelaku, 'R')).dokumen;
  await D.lampirkanBerkas(env, dok.documentId, 'ASLI', berkas('dokumen/' + String(n).repeat(64).slice(0, 1).repeat(64), n), pelaku, 'R');
  await D.lampirkanBerkas(env, dok.documentId, 'FINAL', berkas('dokumen/' + String(n + 1).repeat(64).slice(0, 1).repeat(64), n + 1), pelaku, 'R');
  return (await D.aktifkanVersi(env, dok.documentId, pelaku, 'R')).dokumen;
}

// ---------- Skema ----------
test('skema: migrasi menghasilkan lima tabel, pengaturan awal, dan status siap', { skip: lewati }, async () => {
  const DB = buatD1Sqlite();
  const tabel = DB.mentah.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((b) => b.name);
  assert.deepEqual(tabel, ['audit_logs', 'document_versions', 'documents', 'settings', 'users']);
  assert.deepEqual(await periksaSkema(DB), { status: 'siap', versi: '2' });
  assert.equal(DB.mentah.prepare("SELECT value FROM settings WHERE key = 'document.categories'").get().value.split(';').length, 22);
  assert.equal(DB.mentah.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  assert.equal(DB.mentah.prepare("SELECT COUNT(*) n FROM pragma_table_info('document_versions') WHERE upper(type) = 'BLOB'").get().n, 0, 'tidak boleh ada kolom BLOB (PDF tidak disimpan di D1)');
});

test('skema: database kosong dilaporkan belum dimigrasi', { skip: lewati }, async () => {
  assert.deepEqual(await periksaSkema(buatD1Sqlite({ migrasi: false })), { status: 'belum_dimigrasi' });
});

// ---------- Pengguna ----------
test('pengguna: menambah, membaca, mengubah, dan daftar', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const baru = await buatPengguna(env, { email: ' Guru@Contoh.ID ', nama: 'Guru Satu', peran: 'OPERATOR' }, admin, 'R1');
  assert.equal(baru.email, 'guru@contoh.id');
  assert.equal(baru.aktif, true);
  assert.equal((await ambilPengguna(env, baru.id)).nama, 'Guru Satu');
  assert.equal((await cariPenggunaByEmail(env, 'GURU@contoh.id')).id, baru.id);
  assert.equal(await cariPenggunaByEmail(env, 'tidak@ada.id'), null);
  const ubah = await ubahPengguna(env, baru.id, { nama: 'Guru Dua', aktif: false }, admin, 'R2');
  assert.equal(ubah.nama, 'Guru Dua');
  assert.equal(ubah.aktif, false);
  assert.equal((await daftarPengguna(env)).length, 3);
});

test('pengguna: data tidak valid ditolak dengan galat yang jelas', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  let e = await galatDari(buatPengguna(env, { email: 'bukan-email', nama: 'X', peran: 'ADMIN' }, admin));
  assert.equal(e.status, 422);
  assert.ok(e.rincian.some((r) => r.field === 'email'));
  e = await galatDari(buatPengguna(env, { email: 'a@b.id', nama: 'X', peran: 'RAJA' }, admin));
  assert.ok(e.rincian.some((r) => r.field === 'peran'));
  e = await galatDari(buatPengguna(env, { email: 'a@b.id', nama: '', peran: 'ADMIN', lain: 1 }, admin));
  assert.ok(e.rincian.some((r) => r.field === 'nama') && e.rincian.some((r) => r.field === 'lain'));
  e = await galatDari(buatPengguna(env, { email: 'admin@contoh.id', nama: 'Ganda', peran: 'ADMIN' }, admin));
  assert.equal(e.kode, 'EMAIL_SUDAH_ADA');
  assert.equal(e.status, 409);
  e = await galatDari(ambilPengguna(env, 'tidak-ada'));
  assert.equal(e.status, 404);
  e = await galatDari(ubahPengguna(env, admin.id, {}, admin));
  assert.equal(e.status, 422);
});

test('pengguna: alamat Gmail dengan titik atau plus dianggap sama dan SUPER_ADMIN terakhir dilindungi', { skip: lewati }, async () => {
  const { env, admin, adminDto } = await siapkan();
  await buatPengguna(env, { email: 'budi.santoso@gmail.com', nama: 'Budi', peran: 'OPERATOR' }, admin);
  const e = await galatDari(buatPengguna(env, { email: 'budisantoso+x@gmail.com', nama: 'Budi 2', peran: 'OPERATOR' }, admin));
  assert.equal(e.kode, 'EMAIL_SUDAH_ADA');
  const terakhir = await galatDari(ubahPengguna(env, adminDto.id, { aktif: false }, admin));
  assert.equal(terakhir.kode, 'SUPER_ADMIN_TERAKHIR');
  const turun = await galatDari(ubahPengguna(env, adminDto.id, { peran: 'OPERATOR' }, admin));
  assert.equal(turun.kode, 'SUPER_ADMIN_TERAKHIR');
});

// ---------- Pengaturan ----------
test('pengaturan: membaca, mengubah, menolak nilai tidak valid dan kunci yang tidak ada', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  assert.equal(await bacaSetelan(env, 'qr.size_mm'), '30');
  assert.equal(await bacaSetelan(env, 'tidak.ada', 'cadangan'), 'cadangan');
  assert.deepEqual(await ubahSetelan(env, 'qr.size_mm', 32, admin, 'R'), { kunci: 'qr.size_mm', nilai: '32' });
  assert.equal((await bacaSemuaSetelan(env))['qr.size_mm'], '32');
  for (const [k, v] of [['qr.size_mm', 'abc'], ['qr.size_mm', '5'], ['qr.error_correction', 'Z'], ['qr.label', 'MUNGKIN'], ['upload.max_final_bytes', '99999999999'], ['document.categories', 'a<b']]) {
    const e = await galatDari(ubahSetelan(env, k, v, admin));
    assert.equal(e.status, 422, `${k}=${v}`);
  }
  assert.equal((await galatDari(ubahSetelan(env, 'kunci.baru', 'x', admin))).status, 404);
  assert.equal((await galatDari(ubahSetelan(env, 'Kunci Salah!', 'x', admin))).status, 422);
  const audit = await daftarAudit(env, { aksi: 'SETTING_UPDATED' });
  assert.equal(audit.total, 1, 'hanya perubahan yang berhasil yang diaudit');
});

// ---------- Dokumen: membuat dan membaca ----------
test('dokumen: membuat draf menghasilkan ID dan kode verifikasi unik beserta versi 1', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const a = await D.buatDraf(env, SURAT(), admin, 'R1');
  const b = await D.buatDraf(env, SURAT({ nomorSurat: '002/MTs.YTB/XI/2026' }), admin, 'R2');
  assert.match(a.dokumen.documentId, POLA_ID_DOKUMEN);
  assert.match(a.versi[0].kodeVerifikasi, POLA_KODE_VERIFIKASI);
  assert.notEqual(a.dokumen.documentId, b.dokumen.documentId);
  assert.notEqual(a.versi[0].kodeVerifikasi, b.versi[0].kodeVerifikasi);
  assert.equal(a.dokumen.status, 'DRAFT');
  assert.equal(a.versi.length, 1);
  assert.equal(a.versi[0].versi, 1);
  assert.equal(a.versi[0].status, 'DRAFT');
  assert.equal(a.dokumen.tanggalSurat, '2026-11-20');
  assert.equal(a.versi[0].punyaAsli, false);
  const dibaca = await D.ambilDokumenDetail(env, a.dokumen.documentId);
  assert.deepEqual(dibaca, a);
});

test('dokumen: kode dan ID acak tidak bentrok pada 2000 pembuatan', () => {
  const kode = new Set(); const id = new Set();
  for (let i = 0; i < 2000; i++) { kode.add(buatKodeVerifikasi()); id.add(buatIdDokumen()); }
  assert.equal(kode.size, 2000);
  assert.equal(id.size, 2000);
});

test('dokumen: data tidak valid ditolak dengan rincian per field', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const cek = async (ubah, field) => {
    const e = await galatDari(D.buatDraf(env, SURAT(ubah), admin));
    assert.equal(e.status, 422, JSON.stringify(ubah));
    assert.ok(e.rincian.some((r) => r.field === field), `${field}: ${JSON.stringify(e.rincian)}`);
  };
  await cek({ nomorSurat: '' }, 'nomorSurat');
  await cek({ nomorSurat: '<b>1</b>' }, 'nomorSurat');
  await cek({ perihal: 'ab' }, 'perihal');
  await cek({ perihal: '<script>x</script>' }, 'perihal');
  await cek({ tanggalSurat: '31-02-2026' }, 'tanggalSurat');
  await cek({ tanggalSurat: 'besok' }, 'tanggalSurat');
  await cek({ tanggalSurat: '01-01-1999' }, 'tanggalSurat');
  await cek({ tanggalSurat: '01-01-2099' }, 'tanggalSurat');
  await cek({ kategori: 'Tidak Ada' }, 'kategori');
  await cek({ namaPenandatangan2: 'Orang Lain' }, 'namaPenandatangan2');
  await cek({ jabatanPenandatangan2: 'Wali Kelas' }, 'namaPenandatangan2');
  await cek({ namaPenandatangan2: 'Kepala Uji', jabatanPenandatangan2: 'Wali Kelas' }, 'namaPenandatangan2');
  await cek({ tidakDikenal: 'x' }, 'tidakDikenal');
  const kosong = await galatDari(D.buatDraf(env, {}, admin));
  assert.ok(kosong.rincian.length >= 4);
  assert.equal((await galatDari(D.buatDraf(env, SURAT(), { id: null, label: '(sistem)' }))).status, 403);
  assert.equal((await galatDari(D.buatDraf(env, SURAT(), { id: crypto.randomUUID(), label: 'hantu' }))).kode, 'REFERENSI_TIDAK_VALID');
  assert.equal((await D.cariDokumen(env, {})).total, 0, 'tidak ada dokumen yang tersimpan dari input tidak valid');
});

test('dokumen: kategori dan penandatangan dicocokkan dengan daftar di pengaturan, huruf dikanonkan', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  await ubahSetelan(env, 'document.signatory_names_1', 'Kepala Uji;Wakil Uji', admin);
  await ubahSetelan(env, 'document.signatory_titles_1', 'Kepala Madrasah;Waka Kurikulum', admin);
  const ok = await D.buatDraf(env, SURAT({ kategori: 'mou', namaPenandatangan: 'wakil uji', jabatanPenandatangan: 'waka kurikulum' }), admin);
  assert.equal(ok.dokumen.kategori, 'MoU');
  assert.equal(ok.dokumen.namaPenandatangan, 'Wakil Uji');
  const e = await galatDari(D.buatDraf(env, SURAT({ nomorSurat: '009/X', namaPenandatangan: 'Orang Asing' }), admin));
  assert.ok(e.rincian.some((r) => r.field === 'namaPenandatangan'));
});

test('dokumen: nomor surat ganda (beda huruf atau spasi) ditolak dan tidak meninggalkan jejak audit', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  await D.buatDraf(env, SURAT(), admin, 'R1');
  const sebelum = (await daftarAudit(env, {})).total;
  const e = await galatDari(D.buatDraf(env, SURAT({ nomorSurat: '001 / mts.ytb / xi / 2026' }), admin, 'R2'));
  assert.equal(e.kode, 'NOMOR_SURAT_SUDAH_ADA');
  assert.equal(e.status, 409);
  assert.equal((await daftarAudit(env, {})).total, sebelum, 'batch dibatalkan seluruhnya');
  assert.equal((await D.cariDokumen(env, {})).total, 1);
});

test('dokumen: ID tidak ada atau salah format memberi 404', { skip: lewati }, async () => {
  const { env } = await siapkan();
  assert.equal((await galatDari(D.ambilDokumenDetail(env, 'DOK-ABCDEFGH23'))).status, 404);
  assert.equal((await galatDari(D.ambilDokumenDetail(env, "'; DROP TABLE documents; --"))).status, 404);
  assert.equal(await D.cariByKodeVerifikasi(env, 'YTB-AAAA-AAAA-AAAA'), null);
  assert.equal(await D.cariByKodeVerifikasi(env, 'salah'), null);
});

// ---------- Pencarian ----------
test('pencarian: nomor, perihal, penandatangan, kode verifikasi, status, kategori, tanggal, dan halaman', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const a = await D.buatDraf(env, SURAT({ nomorSurat: 'A-001', perihal: 'Undangan rapat guru', kategori: 'Undangan', tanggalSurat: '2026-10-01' }), admin);
  await D.buatDraf(env, SURAT({ nomorSurat: 'B-002', perihal: 'Keputusan kepala madrasah', kategori: 'Keputusan', tanggalSurat: '2026-11-01' }), admin);
  await D.buatDraf(env, SURAT({ nomorSurat: 'C-003', perihal: 'Diskon 100% khusus_uji', tanggalSurat: '2026-11-15' }), admin);
  const n = async (q) => (await D.cariDokumen(env, q)).total;
  assert.equal(await n({}), 3);
  assert.equal(await n({ q: 'a-001' }), 1);
  assert.equal(await n({ q: 'rapat' }), 1);
  assert.equal(await n({ q: 'kepala uji' }), 3);
  assert.equal(await n({ q: a.versi[0].kodeVerifikasi.toLowerCase() }), 1);
  assert.equal(await n({ q: a.dokumen.documentId }), 1);
  assert.equal(await n({ status: 'DRAFT' }), 3);
  assert.equal(await n({ status: 'ACTIVE' }), 0);
  assert.equal(await n({ kategori: 'Undangan' }), 1);
  assert.equal(await n({ dari: '2026-10-15', sampai: '2026-11-10' }), 1);
  assert.equal(await n({ dari: '15-11-2026' }), 1);
  assert.equal(await n({ q: '%' }), 1, '% bukan wildcard');
  assert.equal(await n({ q: '_' }), 1, '_ bukan wildcard');
  assert.equal(await n({ q: "' OR 1=1 --" }), 0);
  const hal = await D.cariDokumen(env, { ukuran: 2, halaman: 2 });
  assert.equal(hal.items.length, 1);
  assert.equal(hal.totalHalaman, 2);
  assert.equal((await D.cariDokumen(env, { ukuran: 2 })).items[0].tanggalSurat, '2026-11-15', 'terbaru di atas');
  assert.equal((await D.cariDokumen(env, { halaman: 99 })).halaman, 1, 'halaman melewati batas dijepit');
  const url = (await D.cariDokumen(env, { halaman: '1', ukuran: '2' }, { koersi: true }));
  assert.equal(url.ukuran, 2);
  for (const q of [{ status: 'XYZ' }, { ukuran: 0 }, { ukuran: 51 }, { dari: 'bukan' }, { tidakAda: 1 }, { halaman: -1 }]) {
    assert.equal((await galatDari(D.cariDokumen(env, q))).status, 422, JSON.stringify(q));
  }
});

// ---------- Draf, berkas, penerbitan ----------
test('draf: metadata dapat diubah, nomor dapat diperbaiki selama draf, konflik nomor ditolak', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const a = (await D.buatDraf(env, SURAT(), admin)).dokumen;
  await D.buatDraf(env, SURAT({ nomorSurat: 'LAIN-1' }), admin);
  const hasil = await D.perbaruiMetadataDraf(env, a.documentId, SURAT({ nomorSurat: '001/BARU', perihal: 'Perihal diperbaiki' }), admin, 'R');
  assert.equal(hasil.dokumen.perihal, 'Perihal diperbaiki');
  assert.equal(hasil.dokumen.nomorSurat, '001/BARU');
  assert.equal(hasil.versi[0].perihal, 'Perihal diperbaiki');
  assert.equal((await galatDari(D.perbaruiMetadataDraf(env, a.documentId, SURAT({ nomorSurat: 'lain-1' }), admin))).kode, 'NOMOR_SURAT_SUDAH_ADA');
  assert.equal((await galatDari(D.perbaruiMetadataDraf(env, a.documentId, SURAT({ perihal: 'x' }), admin))).status, 422);
  assert.equal((await galatDari(D.perbaruiMetadataDraf(env, 'DOK-ABCDEFGH23', SURAT(), admin))).status, 404);
});

test('penerbitan: tanpa kedua berkas ditolak, dengan berkas menjadi ACTIVE, lalu tidak ada draf lagi', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const dok = (await D.buatDraf(env, SURAT(), admin)).dokumen;
  assert.equal((await galatDari(D.aktifkanVersi(env, dok.documentId, admin))).kode, 'BERKAS_BELUM_LENGKAP');
  const l1 = await D.lampirkanBerkas(env, dok.documentId, 'ASLI', berkas(KUNCI_A, 1), admin, 'R');
  assert.equal(l1.kunciLama, null);
  assert.equal((await galatDari(D.aktifkanVersi(env, dok.documentId, admin))).kode, 'BERKAS_BELUM_LENGKAP');
  await D.lampirkanBerkas(env, dok.documentId, 'FINAL', berkas(KUNCI_B, 2), admin, 'R');
  const terbit = await D.aktifkanVersi(env, dok.documentId, admin, 'R');
  assert.equal(terbit.dokumen.status, 'ACTIVE');
  assert.equal(terbit.dokumen.versiTerkini, 1);
  assert.equal(terbit.versi[0].status, 'ACTIVE');
  assert.equal(terbit.versi[0].punyaFinal, true);
  assert.ok(terbit.versi[0].diaktifkan);
  assert.equal((await galatDari(D.aktifkanVersi(env, dok.documentId, admin))).kode, 'TIDAK_ADA_DRAF');
  assert.equal((await galatDari(D.lampirkanBerkas(env, dok.documentId, 'FINAL', berkas(KUNCI_A, 3), admin))).kode, 'TIDAK_ADA_DRAF');
});

test('berkas: penggantian mengembalikan kunci lama, jenis salah ditolak, kunci yang sama dua kali ditolak', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const dok = (await D.buatDraf(env, SURAT(), admin)).dokumen;
  await D.lampirkanBerkas(env, dok.documentId, 'FINAL', berkas(KUNCI_A, 1), admin);
  const ganti = await D.lampirkanBerkas(env, dok.documentId, 'FINAL', berkas(KUNCI_B, 2), admin);
  assert.equal(ganti.kunciLama, KUNCI_A);
  assert.equal((await galatDari(D.lampirkanBerkas(env, dok.documentId, 'LAIN', berkas(KUNCI_A, 1), admin))).status, 422);
  const sama = await galatDari(D.lampirkanBerkas(env, dok.documentId, 'ASLI', berkas(KUNCI_B, 2), admin));
  assert.equal(sama.kode, 'DATA_TIDAK_VALID', 'kunci asli tidak boleh sama dengan kunci final pada versi yang sama');
  const lain = (await D.buatDraf(env, SURAT({ nomorSurat: 'LAIN-9' }), admin)).dokumen;
  const lintas = await galatDari(D.lampirkanBerkas(env, lain.documentId, 'ASLI', berkas(KUNCI_B, 2), admin));
  assert.equal(lintas.kode, 'ATURAN_DILANGGAR', 'objek final milik dokumen lain tidak boleh dipakai sebagai PDF asli');
  const ganda = await galatDari(D.lampirkanBerkas(env, lain.documentId, 'FINAL', berkas(KUNCI_B, 2), admin));
  assert.equal(ganda.kode, 'KUNCI_BERKAS_BENTROK', 'kunci yang sama pada kolom yang sama ditolak oleh UNIQUE');
  assert.equal((await galatDari(D.lampirkanBerkas(env, dok.documentId, 'ASLI', { kunci: 'bebas/kunci', sha256: '1'.repeat(64), ukuran: 5 }, admin))).status, 422);
  assert.equal((await galatDari(D.lampirkanBerkas(env, dok.documentId, 'ASLI', { kunci: KUNCI_A, sha256: 'pendek', ukuran: 5 }, admin))).status, 422);
  assert.equal((await galatDari(D.lampirkanBerkas(env, dok.documentId, 'ASLI', { kunci: KUNCI_A, sha256: '1'.repeat(64), ukuran: -5 }, admin))).status, 422);
});

// ---------- Versi dan revisi ----------
test('revisi: versi baru, versi lama menjadi SUPERSEDED, nomor tetap, revisi berantai dengan nomor sama berhasil', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const v1 = await terbitkan(env, admin);
  let e = await galatDari(D.buatRevisi(env, v1.documentId, { perihal: 'Perihal baru' }, admin));
  assert.ok(e.rincian.some((r) => r.field === 'alasan'), 'alasan revisi wajib');
  const r2 = await D.buatRevisi(env, v1.documentId, { perihal: 'Perihal versi dua', alasanRevisi: 'Koreksi perihal surat' }, admin, 'R');
  assert.equal(r2.versi[0].versi, 2);
  assert.equal(r2.versi[0].status, 'DRAFT');
  assert.equal(r2.versi[0].alasanPerubahan, 'Koreksi perihal surat');
  assert.equal(r2.dokumen.perihal, 'Surat uji sistem', 'dokumen belum berubah sampai versi baru terbit');
  e = await galatDari(D.buatRevisi(env, v1.documentId, { alasanRevisi: 'Revisi kedua bersamaan' }, admin));
  assert.equal(e.kode, 'REVISI_SEDANG_BERJALAN');
  e = await galatDari(D.buatRevisi(env, v1.documentId, { nomorSurat: 'NOMOR-LAIN', alasanRevisi: 'Mengganti nomor surat' }, admin));
  assert.equal(e.status === 409 || e.status === 422, true);

  await D.lampirkanBerkas(env, v1.documentId, 'ASLI', berkas('dokumen/' + 'c'.repeat(64), 3), admin);
  await D.lampirkanBerkas(env, v1.documentId, 'FINAL', berkas('dokumen/' + 'd'.repeat(64), 4), admin);
  const terbit2 = await D.aktifkanVersi(env, v1.documentId, admin, 'R');
  assert.equal(terbit2.dokumen.versiTerkini, 2);
  assert.equal(terbit2.dokumen.perihal, 'Perihal versi dua');
  assert.equal(terbit2.dokumen.nomorSurat, v1.nomorSurat);
  assert.deepEqual(terbit2.versi.map((v) => [v.versi, v.status]), [[2, 'ACTIVE'], [1, 'SUPERSEDED']]);
  assert.ok(terbit2.versi[1].digantikan);
  assert.notEqual(terbit2.versi[0].kodeVerifikasi, terbit2.versi[1].kodeVerifikasi);

  // temuan R-12 pada sistem lama: revisi kedua dengan nomor yang sama tidak lagi ditolak
  const r3 = await D.buatRevisi(env, v1.documentId, { alasanRevisi: 'Revisi ketiga dengan nomor sama' }, admin);
  assert.equal(r3.versi[0].versi, 3);
});

test('revisi: dokumen DRAFT atau REVOKED tidak dapat direvisi', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const draf = (await D.buatDraf(env, SURAT(), admin)).dokumen;
  assert.equal((await galatDari(D.buatRevisi(env, draf.documentId, { alasanRevisi: 'Alasan revisi uji' }, admin))).kode, 'STATUS_TIDAK_SESUAI');
  const terbit = await terbitkan(env, admin, 'REV-1', 5);
  await D.cabutDokumen(env, terbit.documentId, { alasan: 'Surat dicabut karena salah' }, admin);
  assert.equal((await galatDari(D.buatRevisi(env, terbit.documentId, { alasanRevisi: 'Alasan revisi uji' }, admin))).kode, 'STATUS_TIDAK_SESUAI');
});

test('versi: lookup lewat kode verifikasi memberi versi dan dokumen, DTO publik tanpa data internal', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const dok = await terbitkan(env, admin);
  const detail = await D.ambilDokumenDetail(env, dok.documentId);
  const ketemu = await D.cariByKodeVerifikasi(env, detail.versi[0].kodeVerifikasi.toLowerCase());
  assert.equal(ketemu.dokumen.document_id, dok.documentId);
  assert.equal(ketemu.versi.status, 'ACTIVE');
  const publik = D.dtoPublikVersi(ketemu.versi, ketemu.dokumen);
  const teks = JSON.stringify(publik);
  for (const terlarang of ['dokumen/', 'object_key', 'revoke', '@', ketemu.versi.final_sha256, ketemu.versi.created_by, ketemu.versi.id]) {
    assert.ok(!teks.includes(terlarang), `DTO publik memuat "${terlarang}"`);
  }
  assert.equal(publik.nomorSurat, dok.nomorSurat);
  assert.equal(publik.statusVersi, 'ACTIVE');
});

test('DTO admin tidak pernah memuat kunci objek R2', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const dok = await terbitkan(env, admin);
  const teks = JSON.stringify([await D.ambilDokumenDetail(env, dok.documentId), await D.cariDokumen(env, {})]);
  assert.ok(!teks.includes('dokumen/'), 'kunci objek bocor ke DTO');
  assert.ok(!teks.includes('object_key'));
});

// ---------- Pencabutan dan pembatalan ----------
test('pencabutan: alasan wajib, ACTIVE menjadi REVOKED, tidak dapat dicabut dua kali, tidak saat ada draf revisi', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const dok = await terbitkan(env, admin);
  assert.equal((await galatDari(D.cabutDokumen(env, dok.documentId, { alasan: 'singkat' }, admin))).status, 422);
  assert.equal((await galatDari(D.cabutDokumen(env, dok.documentId, {}, admin))).status, 422);
  await D.buatRevisi(env, dok.documentId, { alasanRevisi: 'Revisi yang sedang berjalan' }, admin);
  assert.equal((await galatDari(D.cabutDokumen(env, dok.documentId, { alasan: 'Alasan pencabutan uji' }, admin))).kode, 'REVISI_SEDANG_BERJALAN');
  await D.batalkanDraf(env, dok.documentId, admin);
  const hasil = await D.cabutDokumen(env, dok.documentId, { alasan: 'Alasan pencabutan uji' }, admin, 'R');
  assert.equal(hasil.dokumen.status, 'REVOKED');
  assert.equal(hasil.versi[0].status, 'REVOKED');
  assert.equal(hasil.versi[0].alasanPencabutan, 'Alasan pencabutan uji');
  assert.equal((await galatDari(D.cabutDokumen(env, dok.documentId, { alasan: 'Alasan pencabutan uji' }, admin))).kode, 'STATUS_TIDAK_SESUAI');
  assert.equal((await galatDari(D.cabutDokumen(env, 'DOK-ABCDEFGH23', { alasan: 'Alasan pencabutan uji' }, admin))).status, 404);
});

test('pembatalan draf: draf versi 1 menghapus dokumen dan membebaskan nomor, draf revisi hanya menghapus versinya', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const a = (await D.buatDraf(env, SURAT(), admin)).dokumen;
  await D.lampirkanBerkas(env, a.documentId, 'FINAL', berkas(KUNCI_A, 1), admin);
  const hasil = await D.batalkanDraf(env, a.documentId, admin, 'R');
  assert.deepEqual(hasil, { kunciDihapus: [KUNCI_A], dokumenDihapus: true });
  assert.equal((await galatDari(D.ambilDokumenDetail(env, a.documentId))).status, 404);
  assert.equal((await D.buatDraf(env, SURAT(), admin)).dokumen.status, 'DRAFT', 'nomor surat dapat dipakai lagi');
  assert.equal((await galatDari(D.batalkanDraf(env, a.documentId, admin))).status, 404);

  const t = await terbitkan(env, admin, 'BTL-1', 6);
  await D.buatRevisi(env, t.documentId, { alasanRevisi: 'Revisi yang akan dibatalkan' }, admin);
  const rev = await D.batalkanDraf(env, t.documentId, admin);
  assert.equal(rev.dokumenDihapus, false);
  const sisa = await D.ambilDokumenDetail(env, t.documentId);
  assert.equal(sisa.versi.length, 1);
  assert.equal(sisa.dokumen.status, 'ACTIVE');
  assert.equal((await galatDari(D.batalkanDraf(env, t.documentId, admin))).kode, 'TIDAK_ADA_DRAF');
});

// ---------- Aturan di tingkat database (SQL langsung, melewati kode aplikasi) ----------
test('aturan database: versi terbit tidak dapat diubah, transisi ilegal dan penghapusan dokumen terbit ditolak', { skip: lewati }, async () => {
  const { env, DB, admin } = await siapkan();
  const dok = await terbitkan(env, admin);
  const v = DB.mentah.prepare("SELECT id, verification_code FROM document_versions WHERE status = 'ACTIVE'").get();
  assert.equal(sqlGalat(DB, "UPDATE document_versions SET title = 'Diubah diam-diam' WHERE id = ?", v.id).kode, 'ATURAN_DILANGGAR');
  assert.equal(sqlGalat(DB, "UPDATE document_versions SET final_sha256 = ? WHERE id = ?", 'f'.repeat(64), v.id).kode, 'ATURAN_DILANGGAR');
  assert.equal(sqlGalat(DB, "UPDATE document_versions SET verification_code = 'YTB-AAAA-AAAA-AAAA' WHERE id = ?", v.id).kode, 'ATURAN_DILANGGAR');
  assert.equal(sqlGalat(DB, "UPDATE document_versions SET status = 'DRAFT' WHERE id = ?", v.id).kode, 'ATURAN_DILANGGAR');
  assert.equal(sqlGalat(DB, "DELETE FROM document_versions WHERE id = ?", v.id).kode, 'ATURAN_DILANGGAR');
  assert.equal(sqlGalat(DB, "DELETE FROM documents WHERE document_id = ?", dok.documentId).kode, 'ATURAN_DILANGGAR');
  assert.equal(sqlGalat(DB, "UPDATE documents SET document_number = 'UBAH-1', document_number_key = 'UBAH-1' WHERE document_id = ?", dok.documentId).kode, 'ATURAN_DILANGGAR');
  assert.equal(sqlGalat(DB, "UPDATE documents SET document_id = 'DOK-ABCDEFGH23' WHERE document_id = ?", dok.documentId).kode, 'ATURAN_DILANGGAR');
  assert.equal(sqlGalat(DB, "UPDATE documents SET status = 'DRAFT' WHERE document_id = ?", dok.documentId).kode, 'ATURAN_DILANGGAR');

  await D.cabutDokumen(env, dok.documentId, { alasan: 'Dicabut untuk uji aturan' }, admin);
  assert.equal(sqlGalat(DB, "UPDATE document_versions SET status = 'ACTIVE' WHERE id = ?", v.id).kode, 'ATURAN_DILANGGAR');
  assert.equal(sqlGalat(DB, "UPDATE document_versions SET revoke_reason = 'Diganti diam-diam' WHERE id = ?", v.id).kode, 'ATURAN_DILANGGAR');
  assert.equal(sqlGalat(DB, "UPDATE documents SET status = 'ACTIVE' WHERE document_id = ?", dok.documentId).kode, 'ATURAN_DILANGGAR');
});

test('aturan database: satu versi ACTIVE dan satu DRAFT per dokumen, versi terkini harus milik dokumen sendiri', { skip: lewati }, async () => {
  const { env, DB, admin } = await siapkan();
  const a = await terbitkan(env, admin, 'ATR-1', 1);
  const b = await terbitkan(env, admin, 'ATR-2', 3);
  const pkA = DB.mentah.prepare('SELECT id FROM documents WHERE document_id = ?').get(a.documentId).id;
  const verB = DB.mentah.prepare("SELECT id FROM document_versions WHERE document_pk = (SELECT id FROM documents WHERE document_id = ?)").get(b.documentId).id;
  const salinan = (status, nomor, kode) => DB.mentah.prepare(`INSERT INTO document_versions (id, document_pk, version_number, status, verification_code, title, document_date, signatory_1_name, signatory_1_title, change_reason, created_by, original_object_key, original_sha256, original_size_bytes, final_object_key, final_sha256, final_size_bytes, activated_at, activated_by)
    SELECT ?, ?, ?, ?, ?, 'Judul', '2026-11-20', 'S', 'J', 'Alasan perubahan uji', created_by, ?, ?, 10, ?, ?, 10, '2026-11-20T08:00:00+07:00', created_by FROM document_versions LIMIT 1`)
    .run(crypto.randomUUID(), pkA, nomor, status, kode, 'dokumen/' + String(nomor).repeat(64).slice(0, 1).repeat(64).replace(/^(.)/, 'e'), '9'.repeat(64), 'dokumen/' + 'f'.repeat(63) + nomor, '8'.repeat(64));
  assert.throws(() => salinan('ACTIVE', 2, 'YTB-AAAA-AAAA-BBBB'), /UNIQUE/);
  const g = sqlGalat(DB, "UPDATE documents SET current_version_id = ? WHERE document_id = ?", verB, a.documentId);
  assert.equal(g.kode, 'ATURAN_DILANGGAR');
  await D.buatRevisi(env, a.documentId, { alasanRevisi: 'Revisi untuk uji aturan' }, admin);
  assert.throws(() => DB.mentah.prepare(`INSERT INTO document_versions (id, document_pk, version_number, status, verification_code, title, document_date, signatory_1_name, signatory_1_title, change_reason, created_by) SELECT ?, ?, 7, 'DRAFT', 'YTB-CCCC-CCCC-CCCC', 'Judul', '2026-11-20', 'S', 'J', 'Alasan perubahan uji', created_by FROM document_versions LIMIT 1`).run(crypto.randomUUID(), pkA), /UNIQUE/);
});

test('aturan database: audit_logs tambah-saja dan pengguna tidak dapat dihapus', { skip: lewati }, async () => {
  const { env, DB, admin } = await siapkan();
  await D.buatDraf(env, SURAT(), admin);
  assert.equal(sqlGalat(DB, "UPDATE audit_logs SET action = 'DIUBAH'").kode, 'ATURAN_DILANGGAR');
  assert.equal(sqlGalat(DB, 'DELETE FROM audit_logs').kode, 'ATURAN_DILANGGAR');
  assert.equal(sqlGalat(DB, 'DELETE FROM users').kode, 'ATURAN_DILANGGAR');
  assert.equal(sqlGalat(DB, "UPDATE users SET id = ?", crypto.randomUUID()).kode, 'ATURAN_DILANGGAR');
});

test('aturan database: nilai tidak valid ditolak oleh CHECK, NOT NULL, dan FOREIGN KEY', { skip: lewati }, async () => {
  const { DB, adminDto } = await siapkan();
  const dokumen = (ubah) => {
    const k = { id: crypto.randomUUID(), document_id: 'DOK-ABCDEFGH23', document_number: 'N-1', document_number_key: 'N-1', title: 'Judul', document_date: '2026-11-20', signatory_1_name: 'S', signatory_1_title: 'J', status: 'DRAFT', created_by: adminDto.id, ...ubah };
    return () => DB.mentah.prepare(`INSERT INTO documents (${Object.keys(k).join(',')}) VALUES (${Object.keys(k).map(() => '?').join(',')})`).run(...Object.values(k));
  };
  for (const [nama, ubah, pola] of [
    ['status tidak dikenal', { status: 'SUPERSEDED' }, /CHECK/],
    ['format ID dokumen salah', { document_id: 'DOK-abc' }, /CHECK/],
    ['ID dokumen memuat huruf terlarang (I, O, 0, 1)', { document_id: 'DOK-IIIIIIIIII' }, /CHECK/],
    ['tanggal bukan format', { document_date: '20-11-2026' }, /CHECK/],
    ['tanggal sebelum 2000', { document_date: '1999-01-01' }, /CHECK/],
    ['kunci nomor huruf kecil', { document_number_key: 'n-1' }, /CHECK/],
    ['kunci nomor memuat spasi', { document_number_key: 'N 1' }, /CHECK/],
    ['penandatangan 2 tidak berpasangan', { signatory_2_name: 'Orang' }, /CHECK/],
    ['judul terlalu pendek', { title: 'ab' }, /CHECK/],
    ['pembuat tidak ada', { created_by: crypto.randomUUID() }, /FOREIGN KEY/],
    ['ID baris bukan UUID', { id: 'pendek' }, /CHECK/],
    ['waktu bukan format', { created_at: '2026-11-20 08:00:00' }, /CHECK/]
  ]) {
    assert.throws(dokumen(ubah), pola, nama);
  }
  assert.doesNotThrow(dokumen({}), 'baris yang sah harus diterima');
  const versi = (ubah) => {
    const pk = DB.mentah.prepare('SELECT id FROM documents').get().id;
    const k = { id: crypto.randomUUID(), document_pk: pk, version_number: 1, verification_code: 'YTB-ABCD-EFGH-JKLM', title: 'Judul', document_date: '2026-11-20', signatory_1_name: 'S', signatory_1_title: 'J', created_by: adminDto.id, ...ubah };
    return () => DB.mentah.prepare(`INSERT INTO document_versions (${Object.keys(k).join(',')}) VALUES (${Object.keys(k).map(() => '?').join(',')})`).run(...Object.values(k));
  };
  for (const [nama, ubah, pola] of [
    ['kode verifikasi salah format', { verification_code: 'abc' }, /CHECK/],
    ['kode memuat huruf terlarang', { verification_code: 'YTB-OOOO-1111-0000' }, /CHECK/],
    ['kunci objek salah format', { original_object_key: 'bebas/abc', original_sha256: 'a'.repeat(64), original_size_bytes: 5 }, /CHECK/],
    ['kunci objek huruf besar', { final_object_key: 'dokumen/' + 'A'.repeat(64), final_sha256: 'a'.repeat(64), final_size_bytes: 5 }, /CHECK/],
    ['hash bukan heksadesimal', { final_object_key: 'dokumen/' + 'a'.repeat(64), final_sha256: 'z'.repeat(64), final_size_bytes: 5 }, /CHECK/],
    ['ukuran nol', { final_object_key: 'dokumen/' + 'a'.repeat(64), final_sha256: 'a'.repeat(64), final_size_bytes: 0 }, /CHECK/],
    ['ukuran melebihi batas mutlak', { final_object_key: 'dokumen/' + 'a'.repeat(64), final_sha256: 'a'.repeat(64), final_size_bytes: 52428801 }, /CHECK/],
    ['data berkas tidak lengkap', { final_object_key: 'dokumen/' + 'a'.repeat(64) }, /CHECK/],
    ['versi 2 tanpa alasan', { version_number: 2 }, /CHECK/],
    ['status ACTIVE tanpa berkas', { status: 'ACTIVE', activated_at: '2026-11-20T08:00:00+07:00', activated_by: adminDto.id }, /CHECK/],
    ['status REVOKED tanpa alasan', { status: 'REVOKED', revoked_at: '2026-11-20T08:00:00+07:00', revoked_by: adminDto.id }, /CHECK/],
    ['dokumen induk tidak ada', { document_pk: crypto.randomUUID() }, /FOREIGN KEY/]
  ]) {
    assert.throws(versi(ubah), pola, nama);
  }
  assert.doesNotThrow(versi({}), 'versi draf yang sah harus diterima');
});

test('pemetaan galat: pesan database dijadikan galat aplikasi yang aman dan galat tak dikenal tidak dibocorkan', () => {
  assert.equal(petakanGalatDb(new Error('D1_ERROR: UNIQUE constraint failed: users.email: SQLITE_CONSTRAINT')).kode, 'EMAIL_SUDAH_ADA');
  assert.equal(petakanGalatDb(new Error('D1_ERROR: ATURAN: nomor surat tidak boleh diubah setelah terbit: SQLITE_CONSTRAINT')).kode, 'ATURAN_DILANGGAR');
  assert.equal(petakanGalatDb(new Error('D1_ERROR: ATURAN: nomor surat tidak boleh diubah setelah terbit: SQLITE_CONSTRAINT')).message, 'nomor surat tidak boleh diubah setelah terbit');
  assert.equal(petakanGalatDb(new Error('CHECK constraint failed: ck_versi_dicabut_lengkap')).status, 422);
  assert.equal(petakanGalatDb(new Error('NOT NULL constraint failed: documents.title')).kode, 'DATA_TIDAK_LENGKAP');
  const asing = new Error('D1_ERROR: no such table: rahasia');
  assert.equal(petakanGalatDb(asing), asing, 'galat tak dikenal diteruskan ke penangan pusat (500 tanpa detail)');
  const g = new GalatAplikasi(404, 'X', 'y');
  assert.equal(petakanGalatDb(g), g);
});

// ---------- Audit ----------
test('audit: setiap perubahan tercatat bersama pelaku, dan dapat difilter', { skip: lewati }, async () => {
  const { env, admin } = await siapkan();
  const dok = await terbitkan(env, admin);
  await D.cabutDokumen(env, dok.documentId, { alasan: 'Alasan pencabutan uji' }, admin, 'REFCABUT');
  const semua = await daftarAudit(env, { ukuran: 100 });
  const aksi = semua.items.map((a) => a.aksi);
  for (const harus of ['USER_CREATED', 'DOCUMENT_CREATED', 'FILE_ATTACHED', 'VERSION_ACTIVATED', 'DOCUMENT_REVOKED']) {
    assert.ok(aksi.includes(harus), `audit ${harus} tidak ada`);
  }
  const cabut = (await daftarAudit(env, { aksi: 'DOCUMENT_REVOKED' })).items[0];
  assert.equal(cabut.pelaku, 'admin@contoh.id');
  assert.equal(cabut.ref, 'REFCABUT');
  assert.equal(cabut.idEntitas, dok.documentId);
  assert.ok(!JSON.stringify(semua).includes('dokumen/'), 'audit tidak memuat kunci objek');
  assert.equal((await daftarAudit(env, { idEntitas: dok.documentId })).total >= 4, true);
});
