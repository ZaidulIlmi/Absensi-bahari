# F-09 — Pendaftaran wajah guru (Backend)

- Tanggal: 2026-12-10
- Status: Selesai
- Kode spesifikasi: SB9-F-09, SB9-F-02, SB9-F-07, SB9-NF-05 (juga SB9-NF-06, SB9-NF-07)
- Referensi C300: Tabel 3.5 API-08, API-09, API-25, API-26; 3.2 `teacher_face_samples`, `teacher_profiles.face_enrolled`; Tabel 3.7 (guru: rekam wajah awal; Admin TU: kelola)

## Tes yang ditulis lebih dulu

`tests/test_faces.py` (31 kasus saat pertama ditulis), memakai paket ML asli dan foto uji publik:

| Kelompok | Kasus |
|---|---|
| Hak akses | API-25/26 hanya guru (admin, kepsek 403); API-08/09 hanya admin (kepsek, guru 403); akun guru tanpa profil 404 |
| API-25 berhasil | **rekam mengubah `face_enrolled`** (+ `face_enrolled_at`, 3 sampel, pesan); embedding `v1:` 723 karakter, bisa dibuka dengan kunci + `teacher:<id>`, **tidak bisa dibuka sebagai guru lain**; **foto tidak tersimpan di disk** (penjaga `open`/`os.open`/`tempfile` selama permintaan) **maupun database** (tidak ada byte JPEG atau potongan base64 foto); **rekam ≤ 3 detik**; rekam ulang mengganti sampel; log audit tanpa embedding |
| API-25 ditolak | foto cetak (`liveness_failed`, "Foto 2: …"); orang berbeda (`faces_inconsistent`); tanpa wajah (`no_face`, "Foto 1: …"); jumlah foto 0/2/6 dan base64 rusak; data URL diterima; foto > 1 MB; badan > 8 MB → 413; **wajah sudah terdaftar untuk guru lain → 409** (orang lain tetap bisa); sampel rusak guru lain tidak menghalangi; kunci belum diatur → 503; ambang liveness dari `school_settings` |
| API-26 | hapus wajah sendiri (sampel hilang, `face_enrolled = 0`, log); belum ada → 404 |
| API-08/09 | admin merekam wajah guru (log `by = admin`, API-04 menampilkan status); admin mereset (lalu 404 bila diulang); guru tidak ada → 404 (POST dan DELETE) |

Tes tambahan di file lama: `tests/test_auth.py` (API-02 berisi `face_enrolled`/`face_enrolled_at`; contoh login diperbarui), `tests/test_config.py` (kunci wajah opsional di pengembangan, harus base64 32 byte, wajib di produksi), `tests/test_jwt.py` (contoh produksi kini menyertakan kunci wajah).

**Hasil pertama dijalankan (sebelum kode):**
- `test_faces.py`: **31 gagal, 0 lulus** (rute belum ada → 404/405).
- `test_auth.py`: 3 gagal (kolom wajah belum ada di API-02).

Ditambahkan setelah laporan cakupan (langsung lulus): `school_settings` belum ada → 503, model hilang → 503, model dimuat saat aplikasi mulai, aplikasi tetap jalan bila model gagal dimuat (4 tes, total `test_faces.py` 35).

## Yang dibangun

- `app/api/faces.py`: API-25/26 (`/api/teacher/face`) dan API-08/09 (`/api/admin/teachers/{id}/face`).
- `app/services/faces.py`: dekode foto base64 (jumlah, ukuran), `sb9_ml.enroll_samples` dengan ambang dari `school_settings`, cek wajah guru lain, simpan embedding terenkripsi (`teacher:<id>`), hapus sampel, log audit.
- `app/core/config.py`: `FACE_EMBEDDING_KEY` (validasi base64 32 byte, wajib di produksi, `face_key_bytes`), `MAX_REQUEST_BYTES`.
- `app/main.py`: middleware `BodySizeLimit` (413 sebelum badan dibaca) dan `lifespan` yang memuat model wajah sekali saat mulai.
- `app/api/auth.py`: API-02 berisi status wajah guru.
- `app/services/audit.py`: aksi `face_enrolled`, `face_enroll_failed`, `face_deleted`.

## File yang dibuat / diubah

- Baru: `app/api/faces.py`, `app/services/faces.py`, `tests/test_faces.py`
- Diubah: `app/api/__init__.py`, `app/api/auth.py`, `app/core/config.py`, `app/main.py`, `app/services/audit.py`, `tests/test_auth.py`, `tests/test_config.py`, `tests/test_jwt.py`, `.env.example`, `README.md`, `pyproject.toml` (catatan paket ML)
- Bersama: `.github/workflows/ci.yml` (job backend memasang `ml` dan mengunduh model + foto uji), `README.md` akar
- Dok: `docs/backend/{api,security,database,deployment,CHANGELOG}.md`, `docs/decisions.md` (D-43), `docs/traceability.md`

## Perubahan database / API / model

- Database: tidak ada perubahan skema; `teacher_face_samples` mulai diisi.
- API: API-08, 09, 25, 26 baru; API-02 ditambah `face_enrolled`, `face_enrolled_at`; kode error baru `request_too_large` (413), `face_service_unavailable` (503), `face_registered_elsewhere` (409), `face_not_enrolled`, `teacher_profile_not_found` dan kode error wajah dari `sb9_ml`.
- Model: tidak ada (memakai F-08).

## Cara menjalankan dan mencoba

```bash
cd backend
pip install -e ../ml && python -m sb9_ml.download --test-data
# .env: FACE_EMBEDDING_KEY=<base64 32 byte>
uvicorn app.main:app --port 8000
# body: {"photos": ["<base64 JPEG>", "<…>", "<…>"]}
curl -X POST http://localhost:8000/api/admin/teachers/3/face -H "Authorization: Bearer <token admin>" \
  -H "Content-Type: application/json" -d @foto.json
```

## Hasil pengujian

- Tes otomatis backend: **440 lulus, 0 gagal** (401 lama + 39 baru). Cakupan total **99%**: `api/faces.py` 100%, `services/faces.py` 100%, `main.py` 100%, `config.py` 100%. ruff bersih.
- Tes ML: 87 lulus (lihat laporan ML F-09).
- **Server asli (uvicorn + MariaDB dev + model asli):**
  - API-08 rekam 3 foto: 1,099 / 0,916 / 1,175 s (SB9-F-09 ≤ 3 detik).
  - Foto wajah yang sama untuk guru kedua → 409 "Wajah ini sudah terdaftar untuk guru lain"; foto cetak → 422 "Foto 2: Wajah terindikasi foto atau layar".
  - API-04 menampilkan `face_enrolled` true/false; API-09 reset → 200.
  - Dua guru uji lalu dihapus (wajah direset dulu); log audit tetap menyimpan jejaknya.
  - Kunci wajah pengembangan dibuat acak dan ditambahkan ke `backend/.env` lokal (tidak di-commit).

## Keputusan dan penyimpangan

- D-43:
  - foto dikirim ke server (base64 JSON) dan embedding dihitung di server;
  - 3–5 foto per rekam;
  - wajah ganda antar-guru ditolak;
  - status wajah ditambahkan ke API-02;
  - kotak kamera 62vh.

## Masalah yang diketahui / pekerjaan lanjutan

- Cek wajah ganda membuka semua sampel guru lain (±15 guru × 3 sampel = 45 dekripsi; sudah termasuk di waktu rekam ±1 detik di atas). Bila guru ratusan, perlu indeks.
- Rotasi kunci embedding belum ada (awalan `v1:` disiapkan).
- Rekam wajah awal oleh guru sendiri memakai HP guru; kualitas kamera/cahaya memengaruhi tolak palsu saat absen (pantau di F-10).
