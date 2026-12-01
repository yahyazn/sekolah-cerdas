# SEKOLAH CERDAS — Versi Tanpa Login

Website ini menggunakan Vercel (frontend), Google Apps Script (API), Google Drive (file), dan Google Sheets (metadata).

## Perubahan utama
- Login Google, token ID, dashboard per-guru, dan logout dihapus.
- Semua pengunjung dapat melihat materi publik.
- Semua pengunjung dapat mengunggah materi.
- Semua pengunjung dapat menghapus materi dari katalog dan memindahkan file terkait ke Trash Google Drive.
- Validasi kelas, mata pelajaran, jenis materi, ekstensi, dan ukuran file tetap dilakukan di backend.
- Batas unggah global default: 30 file per hari (zona waktu Asia/Jakarta). Ubah Script Property `DAILY_UPLOAD_LIMIT` untuk menyesuaikan.

## Peringatan penting
Pilihan tanpa login berarti endpoint upload dan delete terbuka untuk publik. Siapa pun yang mengetahui alamat website/API dapat mengunggah file dan menghapus materi siapa pun. Pemeriksaan `ALLOWED_ORIGINS` hanya pemeriksaan asal permintaan berbasis nilai dari browser, bukan autentikasi atau perlindungan dari klien yang memalsukan request.

Gunakan hanya untuk materi nonrahasia. Buat cadangan Google Drive dan Spreadsheet secara rutin. Jika situs dipakai untuk sekolah sungguhan, pertimbangkan kembali pembatasan penghapusan atau autentikasi admin.

## Persiapan Google
1. Buat folder Google Drive khusus materi sekolah.
2. Buat Google Spreadsheet database.
3. Di Apps Script > Project Settings > Script Properties, isi:
   - `SPREADSHEET_ID`
   - `DRIVE_FOLDER_ID`
   - `ALLOWED_ORIGINS` (URL Vercel persis, dipisahkan koma jika lebih dari satu)
   - Opsional: `DAILY_UPLOAD_LIMIT` (default 30)
4. Jalankan `setupSchoolSystem()` sekali dari editor Apps Script dan setujui izin Drive/Sheets.
5. Deploy > New deployment > Web app:
   - Execute as: Me
   - Who has access: Anyone
6. Salin URL `/exec` deployment.
7. Pada `app.js`, isi `CONFIG.GAS_URL` dengan URL `/exec`.
8. Deploy frontend ke Vercel.

## Catatan migrasi
Sheet `MATERIALS` yang sudah ada tetap digunakan, jadi materi lama tidak perlu dipindahkan. Sheet `TEACHERS` tidak lagi digunakan. `GOOGLE_CLIENT_ID` dan `ADMIN_EMAILS` tidak lagi diperlukan.

## Batasan
- Maksimum ukuran file 8 MB.
- Ekstensi yang diizinkan: PDF, DOCX, PPTX, JPG, JPEG, PNG.
- Materi yang dicentang "Publikasikan" akan diatur menjadi Anyone with the link: Viewer.
- Materi draft tidak muncul di perpustakaan publik, tetapi tetap terlihat di tabel pengelolaan publik.
