# SEKOLAH CERDAS — Versi Tanpa Login

Portal pembelajaran digital kelas 1–6. Frontend statis di Vercel, backend Google Apps Script (API), file di Google Drive, metadata di Google Sheets. Frontend memanggil API melalui proxy serverless Vercel (`/api/gas`) sehingga tidak lagi memakai iframe/`postMessage`.

## Perubahan utama
- Login Google, token ID, dashboard per-guru, dan logout dihapus.
- Semua pengunjung dapat melihat materi publik dan menambah materi.
- Dua mode materi:
  - **File** — diunggah ke Google Drive sekolah (maks. **3 MB**).
  - **Tautan** — untuk video (YouTube), game (Scratch, Canva, platform edukasi lain), atau link apa pun.
- **Thumbnail otomatis** untuk video YouTube; **thumbnail manual** (opsional) khusus materi **Game**.
- Validasi kelas, mata pelajaran, jenis materi, ekstensi, ukuran file, dan skema URL tetap dilakukan di backend.
- Batas unggah global default: 30 materi per hari (zona waktu Asia/Jakarta). Ubah Script Property `DAILY_UPLOAD_LIMIT` untuk menyesuaikan.

## Peringatan penting
Pilihan tanpa login berarti endpoint tambah bersifat publik. Siapa pun yang mengetahui alamat website/API dapat menambah materi. Gunakan `API_SECRET` (lihat di bawah) agar `/exec` tidak bisa dipanggil langsung tanpa kunci, dan gunakan hanya untuk materi nonrahasia. Cadangkan Google Drive dan Spreadsheet secara rutin.

## Arsitektur
```
Browser (Vercel)  --fetch-->  /api/gas (Vercel Function)  --POST-->  GAS /exec  -->  Drive + Sheets
```
- Frontend tidak menyimpan URL `/exec` maupun secret.
- GAS membalas JSON murni (`ContentService`) untuk panggilan proxy.

## Persiapan Google
1. Buat folder Google Drive khusus materi sekolah.
2. Buat Google Spreadsheet database.
3. Di Apps Script > Project Settings > Script Properties, isi:
   - `SPREADSHEET_ID`
   - `DRIVE_FOLDER_ID`
   - `ALLOWED_ORIGINS` (opsional, URL Vercel persis, dipisahkan koma)
   - `API_SECRET` (disarankan — string acak)
   - Opsional: `DAILY_UPLOAD_LIMIT` (default 30)
4. Jalankan `setupSchoolSystem()` sekali dari editor Apps Script dan setujui izin Drive/Sheets. Fungsi ini juga menambahkan kolom baru (`sourceType`, `thumbnailUrl`) ke sheet `MATERIALS` tanpa menghapus data lama.
5. Deploy > New deployment > Web app:
   - Execute as: Me
   - Who has access: Anyone
6. Salin URL `/exec` deployment.

## Konfigurasi Vercel
Set Environment Variables (Project Settings > Environment Variables):
- `GAS_EXEC_URL` = URL `/exec` hasil deploy Apps Script
- `GAS_API_SECRET` = harus sama dengan Script Property `API_SECRET`

Lalu deploy. Frontend otomatis memanggil `/api/gas` (same-origin).

> Catatan: membuka `index.html` langsung (file://) tidak akan berfungsi karena butuh fungsi `/api/gas`. Gunakan `vercel dev` atau deploy ke Vercel.

## Aturan thumbnail
| Jenis materi | Thumbnail |
|---|---|
| Game (tautan) | Manual — isi "URL thumbnail Game" (opsional); fallback ke ikon |
| Video (YouTube) | Otomatis dari ID video (`i.ytimg.com`) |
| Materi file (Modul, LKPD, Presentasi, Gambar, Evaluasi) | Ikon saja |
| Tautan lain (bukan Video/Game) | Ikon saja |

Materi tautan dibuka di tab baru (`rel="noopener noreferrer"`).

## Catatan migrasi
- Sheet `MATERIALS` lama tetap dipakai; materi lama otomatis dianggap `sourceType = file`.
- Jalankan ulang `setupSchoolSystem()` agar kolom `sourceType` dan `thumbnailUrl` ditambahkan.
- Sheet `TEACHERS` tidak lagi digunakan. `GOOGLE_CLIENT_ID` dan `ADMIN_EMAILS` tidak lagi diperlukan.

## Batasan
- Maksimum ukuran file **3 MB** (batas body request Vercel Functions ~4,5 MB; base64 menambah ~33%).
- Link (video/game) tidak terkena batas ukuran file — inilah jalur yang disarankan untuk game/video.
- Ekstensi file yang diizinkan: PDF, DOCX, PPTX, JPG, JPEG, PNG.
- Setiap materi yang disimpan **langsung dipublikasikan** (tidak ada draft/pilihan "Publikasikan"). File diatur menjadi Anyone with the link: Viewer bila diizinkan; jika tidak, akses publik mengikuti folder Drive sekolah.
- Halaman publik hanya menampilkan Perpustakaan Digital (materi tersimpan); tidak ada tabel pengelolaan atau tombol hapus.
