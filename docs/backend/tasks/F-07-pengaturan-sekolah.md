# F-07 — Pengaturan sekolah (Backend)

- Tanggal: 2026-12-10
- Status: Selesai
- Kode spesifikasi: SB9-F-01, SB9-F-02, SB9-F-07 (juga SB9-NF-07, SB9-D-05, SB9-D-08)
- Referensi C300: 3.2 tabel `school_settings`; Tabel 3.5 API-20, API-21; Tabel 3.7 (Admin kelola, Kepsek baca)

## Tes yang ditulis lebih dulu

`tests/test_settings.py` (46 kasus saat pertama ditulis, termasuk parametrisasi):

| Kelompok | Kasus |
|---|---|
| Hak akses | API-20: admin dan kepsek 200, guru 403; API-21: kepsek dan guru 403 |
| API-20 | isi pengaturan dengan bawaan C200 (radius 100, wajah 0,60, liveness 0,50), `updated_at` berakhiran Z, `limits` dan `timezones`; belum disiapkan → 404 |
| API-21 berhasil | simpan + **perubahan tercatat** (`changes` lama → baru, kolom yang tidak berubah tidak ikut); tanpa perubahan tidak dicatat; 7 kasus nilai tepat di batas diterima (radius 100/10, wajah 0,60/0,99, liveness 0,50/0,99, akurasi 5, umur 72 jam, terlambat = jam buka/tutup, WITA, koordinat ekstrem); nama dan jam dirapikan; **simpan ≤ 1 detik** (10 kali) |
| API-21 ditolak | **radius > 100 m dan < 10 m, radius pecahan, ambang wajah < 0,60 dan = 1, liveness < 0,50**, akurasi di luar 5–100, umur offline 0/73, lintang/bujur di luar batas, koordinat (0, 0), format jam salah (3 kasus), jam tutup ≤ buka, batas terlambat di luar jam absen (2 kasus), nama kosong/terlalu panjang, zona waktu asing, kolom kosong; setiap kasus memeriksa **tidak ada yang tersimpan atau tercatat**; kolom hilang → pesan per kolom; `unscanned_default_status` ditolak; angka berupa teks → 422; belum disiapkan → 404; zona waktu baru dipakai API-22 |

**Hasil pertama dijalankan (sebelum kode):** **46 gagal, 0 lulus** (rute belum ada). Setelah laporan cakupan menunjukkan 4 cabang belum teruji (lintang/bujur/jam/zona waktu kosong), 4 kasus ditambahkan (jadi 50); kasus itu langsung lulus karena kodenya sudah ada.

## Yang dibangun

- `app/api/settings.py`: API-20 (pengaturan + batas isian) dan API-21 (validasi per kolom dengan pesan bahasa Indonesia, pemeriksaan urutan jam, log audit `settings_updated`).
- `app/core/settings_limits.py`: satu-satunya tempat angka batas C200 (radius 10–100 m, akurasi 5–100 m, wajah 0,60–0,99, liveness 0,50–0,99, umur offline 1–72 jam) dan daftar zona waktu WIB/WITA/WIT.
- `app/services/audit.py`: aksi `settings_updated` ("Pengaturan sekolah diubah").
- `app/api/__init__.py`: router pengaturan didaftarkan.

## File yang dibuat / diubah

- Baru: `app/api/settings.py`, `app/core/settings_limits.py`, `tests/test_settings.py`
- Diubah: `app/api/__init__.py`, `app/services/audit.py`
- Dok: `docs/backend/{api,security,database,CHANGELOG}.md`, `docs/decisions.md` (D-38, D-39), `docs/traceability.md`

## Perubahan database / API / model

- Database: tidak ada perubahan skema (tanpa migrasi).
- API: API-20, API-21 baru; kode error baru `settings_not_found` (404).
- Model ML: tidak ada.

## Cara menjalankan dan mencoba

```bash
cd backend
uvicorn app.main:app --port 8000
# login sebagai admin (API-01), lalu:
curl http://localhost:8000/api/admin/settings -H "Authorization: Bearer <token>"
curl -X PUT http://localhost:8000/api/admin/settings -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" -d @pengaturan.json   # semua kolom, lihat api.md
```

## Hasil pengujian

- Tes otomatis backend: **401 lulus, 0 gagal** (351 lama + 50 baru). Cakupan total **99%**: `settings.py` 100%, `settings_limits.py` 100%. ruff bersih.
- Tes ML (tidak tersentuh): 3 lulus.
- **Target C200 di server asli (uvicorn + MariaDB dev):**
  - radius 101 m → 422 "Gagal: Radius harus antara 10 dan 100 meter"; ambang wajah 0,59 → 422; liveness 0,49 → 422 (SB9-F-01, SB9-F-02, SB9-F-07).
  - API-20 0,071 s; API-21 10 kali rata-rata 0,015 s, maks. 0,020 s (SB9-F-06 ≤ 1 detik).
  - Pengaturan dikembalikan persis ke nilai awal setelah uji; log audit mencatat 11 `settings_updated` dengan label "Pengaturan sekolah diubah".

## Keputusan dan penyimpangan

- D-38: batas isian pengaturan (termasuk batas bawah yang tidak ada di C200: radius ≥ 10 m, akurasi ≥ 5 m, ambang ≤ 0,99), PUT wajib semua kolom, `unscanned_default_status` tidak bisa diubah, 404 bila seed belum dijalankan.
- D-39: koordinat sekolah diisi lewat isian, tempel dari peta, atau GPS perangkat admin; tanpa peta di dalam aplikasi (dipilih pengguna).

## Masalah yang diketahui / pekerjaan lanjutan

- Koordinat dan jam di database dev masih nilai sementara D-21; Admin TU wajib mengganti lewat halaman Pengaturan sebelum uji coba dengan mitra.
- Nilai pengaturan baru dipakai oleh fitur absen di F-10 (radius, akurasi, ambang, jam), F-11 (umur offline), dan F-12 (terlambat siswa).
