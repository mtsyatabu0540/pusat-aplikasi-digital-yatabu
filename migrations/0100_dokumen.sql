-- 0100_dokumen.sql
-- Tabel dokumen (TTE): documents dan document_versions.
--
-- documents          = satu surat (identitas dan data terkini).
-- document_versions  = riwayat versi surat. Tiap versi punya PDF sendiri, QR sendiri (verification_code),
--                      dan status sendiri. Revisi surat = versi baru, bukan surat baru. Karena itu nomor surat
--                      tetap sama sepanjang revisi.
-- Status versi    : DRAFT, ACTIVE, REVOKED, SUPERSEDED.
-- Status dokumen  : DRAFT, ACTIVE, REVOKED (SUPERSEDED hanya berlaku untuk versi).
-- Berkas PDF tidak disimpan di D1. Kolom *_object_key hanya menunjuk ke objek di R2 dan tidak boleh ditampilkan ke publik.
--
-- CATATAN BATAS D1: pola LIKE dan GLOB maksimal 50 byte (lihat 0001_inti.sql). ID dokumen, kode verifikasi, dan
-- waktu diperiksa dengan panjang tetap, penanda tetap, dan pola pendek per bagian.

CREATE TABLE documents (
  id                  TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
  document_id         TEXT NOT NULL UNIQUE CHECK (length(document_id) = 14 AND substr(document_id, 1, 4) = 'DOK-' AND substr(document_id, 5) NOT GLOB '*[^A-HJ-NP-Z2-9]*'),
  document_number     TEXT NOT NULL CHECK (length(document_number) BETWEEN 3 AND 100),
  document_number_key TEXT NOT NULL UNIQUE
                      CHECK (length(document_number_key) BETWEEN 3 AND 100
                             AND document_number_key = upper(document_number_key)
                             AND instr(document_number_key, ' ') = 0),
  title               TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 300),
  category            TEXT NOT NULL DEFAULT '' CHECK (length(category) <= 60),
  document_date       TEXT NOT NULL CHECK (document_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND document_date >= '2000-01-01'),
  signatory_1_name    TEXT NOT NULL CHECK (length(signatory_1_name) BETWEEN 1 AND 150),
  signatory_1_title   TEXT NOT NULL CHECK (length(signatory_1_title) BETWEEN 1 AND 150),
  signatory_2_name    TEXT NOT NULL DEFAULT '' CHECK (length(signatory_2_name) <= 150),
  signatory_2_title   TEXT NOT NULL DEFAULT '' CHECK (length(signatory_2_title) <= 150),
  status              TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'REVOKED')),
  current_version_id  TEXT REFERENCES document_versions (id) ON DELETE SET NULL,
  created_by          TEXT NOT NULL REFERENCES users (id),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', '+7 hours') || '+07:00') CHECK (length(created_at) = 25 AND created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' AND substr(created_at, 12, 8) GLOB '[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' AND substr(created_at, 20) = '+07:00'),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', '+7 hours') || '+07:00') CHECK (length(updated_at) = 25 AND updated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' AND substr(updated_at, 12, 8) GLOB '[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' AND substr(updated_at, 20) = '+07:00'),
  CONSTRAINT ck_dok_penandatangan2_berpasangan CHECK ((signatory_2_name = '') = (signatory_2_title = ''))
);

CREATE TABLE document_versions (
  id                       TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
  document_pk              TEXT NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
  version_number           INTEGER NOT NULL CHECK (version_number >= 1),
  status                   TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'REVOKED', 'SUPERSEDED')),
  verification_code        TEXT NOT NULL UNIQUE
                           CHECK (length(verification_code) = 18 AND substr(verification_code, 1, 4) = 'YTB-'
                                  AND substr(verification_code, 9, 1) = '-' AND substr(verification_code, 14, 1) = '-'
                                  AND substr(verification_code, 5, 4) NOT GLOB '*[^A-HJ-NP-Z2-9]*'
                                  AND substr(verification_code, 10, 4) NOT GLOB '*[^A-HJ-NP-Z2-9]*'
                                  AND substr(verification_code, 15, 4) NOT GLOB '*[^A-HJ-NP-Z2-9]*'),

  -- Salinan metadata saat versi dibuat. Tidak berubah setelah versi keluar dari DRAFT.
  title                    TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 300),
  category                 TEXT NOT NULL DEFAULT '' CHECK (length(category) <= 60),
  document_date            TEXT NOT NULL CHECK (document_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND document_date >= '2000-01-01'),
  signatory_1_name         TEXT NOT NULL CHECK (length(signatory_1_name) BETWEEN 1 AND 150),
  signatory_1_title        TEXT NOT NULL CHECK (length(signatory_1_title) BETWEEN 1 AND 150),
  signatory_2_name         TEXT NOT NULL DEFAULT '' CHECK (length(signatory_2_name) <= 150),
  signatory_2_title        TEXT NOT NULL DEFAULT '' CHECK (length(signatory_2_title) <= 150),
  change_reason            TEXT CHECK (change_reason IS NULL OR length(change_reason) BETWEEN 10 AND 500),

  -- Penunjuk ke objek R2 (bukan isi PDF). Kunci acak 64 karakter heksadesimal: dokumen/<64 hex>.
  original_object_key      TEXT UNIQUE
                           CHECK (original_object_key IS NULL OR (length(original_object_key) = 72
                                  AND original_object_key GLOB 'dokumen/*' AND substr(original_object_key, 9) NOT GLOB '*[^0-9a-f]*')),
  original_sha256          TEXT CHECK (original_sha256 IS NULL OR (length(original_sha256) = 64 AND original_sha256 NOT GLOB '*[^0-9a-f]*')),
  original_size_bytes      INTEGER CHECK (original_size_bytes IS NULL OR original_size_bytes BETWEEN 1 AND 52428800),
  final_object_key         TEXT UNIQUE
                           CHECK (final_object_key IS NULL OR (length(final_object_key) = 72
                                  AND final_object_key GLOB 'dokumen/*' AND substr(final_object_key, 9) NOT GLOB '*[^0-9a-f]*')),
  final_sha256             TEXT CHECK (final_sha256 IS NULL OR (length(final_sha256) = 64 AND final_sha256 NOT GLOB '*[^0-9a-f]*')),
  final_size_bytes         INTEGER CHECK (final_size_bytes IS NULL OR final_size_bytes BETWEEN 1 AND 52428800),

  created_by               TEXT NOT NULL REFERENCES users (id),
  created_at               TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', '+7 hours') || '+07:00') CHECK (length(created_at) = 25 AND created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' AND substr(created_at, 12, 8) GLOB '[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' AND substr(created_at, 20) = '+07:00'),
  activated_at             TEXT CHECK (activated_at IS NULL OR (length(activated_at) = 25 AND activated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' AND substr(activated_at, 12, 8) GLOB '[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' AND substr(activated_at, 20) = '+07:00')),
  activated_by             TEXT REFERENCES users (id),
  superseded_at            TEXT CHECK (superseded_at IS NULL OR (length(superseded_at) = 25 AND superseded_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' AND substr(superseded_at, 12, 8) GLOB '[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' AND substr(superseded_at, 20) = '+07:00')),
  superseded_by_version_id TEXT REFERENCES document_versions (id),
  revoked_at               TEXT CHECK (revoked_at IS NULL OR (length(revoked_at) = 25 AND revoked_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' AND substr(revoked_at, 12, 8) GLOB '[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' AND substr(revoked_at, 20) = '+07:00')),
  revoked_by               TEXT REFERENCES users (id),
  revoke_reason            TEXT CHECK (revoke_reason IS NULL OR length(revoke_reason) BETWEEN 10 AND 500),

  CONSTRAINT uq_versi_nomor UNIQUE (document_pk, version_number),
  CONSTRAINT ck_versi_penandatangan2_berpasangan CHECK ((signatory_2_name = '') = (signatory_2_title = '')),
  CONSTRAINT ck_versi_alasan_revisi CHECK (version_number = 1 OR change_reason IS NOT NULL),
  CONSTRAINT ck_versi_asli_lengkap CHECK ((original_object_key IS NULL) = (original_sha256 IS NULL) AND (original_sha256 IS NULL) = (original_size_bytes IS NULL)),
  CONSTRAINT ck_versi_final_lengkap CHECK ((final_object_key IS NULL) = (final_sha256 IS NULL) AND (final_sha256 IS NULL) = (final_size_bytes IS NULL)),
  CONSTRAINT ck_versi_kunci_beda CHECK (original_object_key IS NULL OR final_object_key IS NULL OR original_object_key != final_object_key),
  CONSTRAINT ck_versi_aktif_berkas CHECK (status NOT IN ('ACTIVE', 'SUPERSEDED') OR (original_object_key IS NOT NULL AND final_object_key IS NOT NULL)),
  CONSTRAINT ck_versi_aktif_waktu CHECK (status NOT IN ('ACTIVE', 'SUPERSEDED', 'REVOKED') OR (activated_at IS NOT NULL AND activated_by IS NOT NULL)),
  CONSTRAINT ck_versi_digantikan_lengkap CHECK (status != 'SUPERSEDED' OR (superseded_at IS NOT NULL AND superseded_by_version_id IS NOT NULL)),
  CONSTRAINT ck_versi_dicabut_lengkap CHECK (status != 'REVOKED' OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revoke_reason IS NOT NULL))
);

-- Paling banyak satu versi ACTIVE dan satu versi DRAFT untuk setiap dokumen.
CREATE UNIQUE INDEX uq_versi_aktif ON document_versions (document_pk) WHERE status = 'ACTIVE';
CREATE UNIQUE INDEX uq_versi_draf ON document_versions (document_pk) WHERE status = 'DRAFT';

-- Indeks pencarian dokumen.
CREATE INDEX idx_documents_status_date ON documents (status, document_date DESC);
CREATE INDEX idx_documents_category_date ON documents (category, document_date DESC);
CREATE INDEX idx_documents_created ON documents (created_at DESC);
CREATE INDEX idx_documents_title ON documents (title COLLATE NOCASE);
CREATE INDEX idx_documents_signatory ON documents (signatory_1_name COLLATE NOCASE);
CREATE INDEX idx_documents_created_by ON documents (created_by);
CREATE INDEX idx_documents_current_version ON documents (current_version_id);
CREATE INDEX idx_versions_document ON document_versions (document_pk, version_number DESC);
CREATE INDEX idx_versions_status ON document_versions (status);
CREATE INDEX idx_versions_created_by ON document_versions (created_by);
