-- 0003_pemicu_inti.sql
-- Pemicu (trigger) perlindungan tabel inti. Pesan diawali "ATURAN:" agar aplikasi dapat menampilkannya dengan aman.

-- Log audit hanya boleh ditambah. Untuk pembersihan terencana, hapus pemicu ini lebih dulu (lihat docs/BACKUP.md).
CREATE TRIGGER audit_logs_tanpa_ubah
BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'ATURAN: log audit bersifat tambah-saja dan tidak boleh diubah');
END;

CREATE TRIGGER audit_logs_tanpa_hapus
BEFORE DELETE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'ATURAN: log audit bersifat tambah-saja dan tidak boleh dihapus');
END;

-- Pengguna tidak dihapus agar riwayat tetap utuh. Nonaktifkan dengan is_active = 0.
CREATE TRIGGER users_tanpa_hapus
BEFORE DELETE ON users
BEGIN
  SELECT RAISE(ABORT, 'ATURAN: pengguna tidak boleh dihapus, nonaktifkan saja');
END;

CREATE TRIGGER users_identitas_tetap
BEFORE UPDATE OF id, created_at ON users
WHEN NEW.id IS NOT OLD.id OR NEW.created_at IS NOT OLD.created_at
BEGIN
  SELECT RAISE(ABORT, 'ATURAN: ID dan waktu pembuatan pengguna tidak boleh diubah');
END;
