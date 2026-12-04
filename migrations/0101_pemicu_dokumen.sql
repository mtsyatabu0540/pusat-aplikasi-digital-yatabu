-- 0101_pemicu_dokumen.sql
-- Pemicu (trigger) yang menjaga aturan dokumen di tingkat database, sehingga aturan tetap berlaku
-- walau data diubah lewat konsol atau skrip. Pesan diawali "ATURAN:".

-- Transisi status versi: DRAFT -> ACTIVE, ACTIVE -> REVOKED, ACTIVE -> SUPERSEDED. Selain itu ditolak.
CREATE TRIGGER versi_transisi_status
BEFORE UPDATE OF status ON document_versions
WHEN NEW.status IS NOT OLD.status AND NOT (
  (OLD.status = 'DRAFT' AND NEW.status = 'ACTIVE')
  OR (OLD.status = 'ACTIVE' AND NEW.status IN ('REVOKED', 'SUPERSEDED'))
)
BEGIN
  SELECT RAISE(ABORT, 'ATURAN: perubahan status versi tidak diizinkan');
END;

-- Versi REVOKED dan SUPERSEDED sudah final.
CREATE TRIGGER versi_final_tanpa_ubah
BEFORE UPDATE ON document_versions
WHEN OLD.status IN ('REVOKED', 'SUPERSEDED')
BEGIN
  SELECT RAISE(ABORT, 'ATURAN: versi yang sudah dicabut atau digantikan tidak boleh diubah');
END;

-- Setelah terbit (ACTIVE), data versi (metadata, penunjuk berkas, hash) tidak boleh berubah.
-- Yang boleh berubah hanya status dan kolom pencabutan atau penggantian.
CREATE TRIGGER versi_tanpa_ubah_setelah_terbit
BEFORE UPDATE ON document_versions
WHEN OLD.status = 'ACTIVE'
 AND (
  NEW.document_pk IS NOT OLD.document_pk
  OR NEW.version_number IS NOT OLD.version_number
  OR NEW.verification_code IS NOT OLD.verification_code
  OR NEW.title IS NOT OLD.title
  OR NEW.category IS NOT OLD.category
  OR NEW.document_date IS NOT OLD.document_date
  OR NEW.signatory_1_name IS NOT OLD.signatory_1_name
  OR NEW.signatory_1_title IS NOT OLD.signatory_1_title
  OR NEW.signatory_2_name IS NOT OLD.signatory_2_name
  OR NEW.signatory_2_title IS NOT OLD.signatory_2_title
  OR NEW.change_reason IS NOT OLD.change_reason
  OR NEW.original_object_key IS NOT OLD.original_object_key
  OR NEW.original_sha256 IS NOT OLD.original_sha256
  OR NEW.original_size_bytes IS NOT OLD.original_size_bytes
  OR NEW.final_object_key IS NOT OLD.final_object_key
  OR NEW.final_sha256 IS NOT OLD.final_sha256
  OR NEW.final_size_bytes IS NOT OLD.final_size_bytes
  OR NEW.created_by IS NOT OLD.created_by
  OR NEW.created_at IS NOT OLD.created_at
  OR NEW.activated_at IS NOT OLD.activated_at
  OR NEW.activated_by IS NOT OLD.activated_by
 )
BEGIN
  SELECT RAISE(ABORT, 'ATURAN: versi yang sudah terbit tidak boleh diubah');
END;

CREATE TRIGGER versi_hapus_hanya_draf
BEFORE DELETE ON document_versions
WHEN OLD.status != 'DRAFT'
BEGIN
  SELECT RAISE(ABORT, 'ATURAN: hanya versi berstatus DRAFT yang boleh dihapus');
END;

-- Transisi status dokumen: DRAFT -> ACTIVE dan ACTIVE -> REVOKED.
CREATE TRIGGER dokumen_transisi_status
BEFORE UPDATE OF status ON documents
WHEN NEW.status IS NOT OLD.status AND NOT (
  (OLD.status = 'DRAFT' AND NEW.status = 'ACTIVE')
  OR (OLD.status = 'ACTIVE' AND NEW.status = 'REVOKED')
)
BEGIN
  SELECT RAISE(ABORT, 'ATURAN: perubahan status dokumen tidak diizinkan');
END;

CREATE TRIGGER dokumen_identitas_tetap
BEFORE UPDATE OF document_id, created_by, created_at ON documents
WHEN NEW.document_id IS NOT OLD.document_id OR NEW.created_by IS NOT OLD.created_by OR NEW.created_at IS NOT OLD.created_at
BEGIN
  SELECT RAISE(ABORT, 'ATURAN: identitas dokumen tidak boleh diubah');
END;

CREATE TRIGGER dokumen_nomor_tetap_setelah_terbit
BEFORE UPDATE OF document_number, document_number_key ON documents
WHEN OLD.status != 'DRAFT'
 AND (NEW.document_number IS NOT OLD.document_number OR NEW.document_number_key IS NOT OLD.document_number_key)
BEGIN
  SELECT RAISE(ABORT, 'ATURAN: nomor surat tidak boleh diubah setelah terbit');
END;

CREATE TRIGGER dokumen_versi_terkini_sah
BEFORE UPDATE OF current_version_id ON documents
WHEN NEW.current_version_id IS NOT NULL
 AND NOT EXISTS (SELECT 1 FROM document_versions v WHERE v.id = NEW.current_version_id AND v.document_pk = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'ATURAN: versi terkini harus milik dokumen yang sama');
END;

CREATE TRIGGER dokumen_hapus_hanya_draf
BEFORE DELETE ON documents
WHEN OLD.status != 'DRAFT'
BEGIN
  SELECT RAISE(ABORT, 'ATURAN: hanya dokumen berstatus DRAFT yang boleh dihapus');
END;

-- Satu objek R2 hanya boleh dirujuk satu kali di seluruh tabel, baik sebagai PDF asli maupun PDF final.
-- (UNIQUE pada tiap kolom saja tidak mencegah kunci yang sama dipakai di kolom lain atau di versi lain.)
CREATE TRIGGER versi_kunci_berkas_tunggal_baru
BEFORE INSERT ON document_versions
WHEN (NEW.original_object_key IS NOT NULL AND EXISTS (SELECT 1 FROM document_versions v WHERE v.final_object_key = NEW.original_object_key))
  OR (NEW.final_object_key IS NOT NULL AND EXISTS (SELECT 1 FROM document_versions v WHERE v.original_object_key = NEW.final_object_key))
BEGIN
  SELECT RAISE(ABORT, 'ATURAN: satu objek berkas tidak boleh dipakai lebih dari satu kali');
END;

CREATE TRIGGER versi_kunci_berkas_tunggal_ubah
BEFORE UPDATE OF original_object_key, final_object_key ON document_versions
WHEN (NEW.original_object_key IS NOT NULL AND EXISTS (SELECT 1 FROM document_versions v WHERE v.id != NEW.id AND v.final_object_key = NEW.original_object_key))
  OR (NEW.final_object_key IS NOT NULL AND EXISTS (SELECT 1 FROM document_versions v WHERE v.id != NEW.id AND v.original_object_key = NEW.final_object_key))
BEGIN
  SELECT RAISE(ABORT, 'ATURAN: satu objek berkas tidak boleh dipakai lebih dari satu kali');
END;
