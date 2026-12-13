# Deployment Backend

> Status F-20: skrip pasang, cadangan, pulih, cek, dan paket rilis sudah ada di `backend/deploy/`.
> Gladi cadangan–pulih sudah diukur (137.000 data, 16 detik). Gladi pasang dan pindah server di
> Ubuntu 22.04 sungguhan **menunggu VPS**, dan hosting belum diputuskan (D-09). Laporan:
> [tasks/F-20-deploy-cadangan-pindah-server.md](tasks/F-20-deploy-cadangan-pindah-server.md).

## Ringkasan

| Hal | Isi | Spesifikasi |
|---|---|---|
| Server | VPS **Ubuntu 22.04 LTS**, ±2 vCPU / 2 GB / 20 GB, IP publik, akses root lewat SSH | SB9-NF-16 |
| Cara pasang | Layanan **systemd** langsung, tanpa Docker (D-54) | |
| Komponen | Nginx (berkas frontend + proxy `/api/`), uvicorn 1 worker di `127.0.0.1:8000`, MariaDB 10.6 (hanya localhost), Python 3.11 (PPA deadsnakes) | |
| HTTPS | Let's Encrypt (certbot webroot, diperpanjang otomatis), hanya TLS 1.3, HTTP → 301 | SB9-NF-08 |
| Ketersediaan | `Restart=always`, cek kesehatan tiap 2 menit (restart otomatis), monitor luar | SB9-NF-09 |
| Cadangan | Harian 01.30 WIB, terenkripsi AES-256, simpan 14 hari, salinan di luar server (rclone) | SB9-NF-10 (RPO ≤ 24 jam) |
| Pemulihan | `restore.sh`, gladi 137.000 data = 16 detik | SB9-NF-10 (RTO ≤ 2 jam) |
| Pindah server | Kit pemulihan + `install.sh --kit --restore` | SB9-NF-16 (≤ 4 jam) |

Spesifikasi dan penyedia VPS **belum diputuskan**: lihat `docs/decisions.md` **D-09** (harga VPS 2 vCPU / 2 GB ±Rp1,1–1,9 juta/tahun, di atas batas SB9-C-01 Rp725.000/tahun). VPS dan domain didaftarkan **atas nama sekolah/mitra**, bukan atas nama anggota tim.

## Isi `backend/deploy/`

| Berkas | Dijalankan di | Gunanya |
|---|---|---|
| `release.sh` | komputer pengembang (Git Bash/Linux) | Paket `dist-release/sb9-<tanggal>-<commit>.tar.gz` + `.sha256`: `backend/`, `ml/` dari commit (tanpa `.env`, model, data uji), `frontend/dist`, `VERSION` |
| `install.sh` | server, `sudo` | Pasang dari nol atau pasang ulang (aman diulang): paket, MariaDB, user, rahasia, venv, model, systemd, data, Nginx + HTTPS, firewall, lalu `verify.sh` |
| `backup.sh` | server (timer harian) | Cadangan terenkripsi, rotasi, salinan luar server; `--kit DIR` untuk pindah server |
| `restore.sh` | server, `sudo` | Pulihkan cadangan dengan urutan aman (lihat bawah) |
| `verify.sh` | server, `sudo` | Daftar cek OK/GAGAL setelah pasang, pulih, atau pindah |
| `envfile.py` | dipakai skrip | Baca/tulis berkas env tanpa menimpa rahasia yang sudah ada |
| `systemd/*.service`, `*.timer` | disalin `install.sh` | `sb9-api`, `sb9-backup` (+ timer 01.30), `sb9-health` (+ timer 2 menit) |
| `nginx/sb9.conf.example` | disalin `install.sh` | Domain dan lokasi sertifikat diganti otomatis |

Skrip `.sh` wajib berakhiran baris LF (`.gitattributes`: `backend/deploy/** text eol=lf`) dan bisa dijalankan (mode 755 di git). Tes `backend/tests/test_deploy.py` memeriksa keduanya.

## Susunan di server

```
/opt/sb9/releases/<versi>/          isi paket rilis (backend/, ml/, frontend/dist, VERSION)
/opt/sb9/current  -> releases/<versi>
/opt/sb9/frontend -> current/frontend     (root Nginx: /opt/sb9/frontend/dist)
/opt/sb9/venv/                      Python 3.11 + paket ml + backend
/opt/sb9/models/                    3 file ONNX (backend + diunduh HP untuk absen offline)
/etc/sb9/sb9.env        root:sb9 640  .env aplikasi (dibaca systemd)
/etc/sb9/admin.env      root 600      pengaturan skrip admin (bukan untuk aplikasi)
/etc/sb9/backup.pass    root 600      kata sandi enkripsi cadangan
/var/backups/sb9/       root 700      cadangan .sql.gz.gpg + .sha256 + .counts, LAST_OK
```

User database:

| User | Hak | Dipakai oleh |
|---|---|---|
| `sb9_app`@localhost | `SELECT, INSERT, UPDATE, DELETE` **per tabel**; `audit_logs` hanya `SELECT, INSERT` | aplikasi (`DATABASE_URL`) |
| `sb9_migrate`@localhost | `ALL` pada `sb9.*` | `alembic upgrade head` (`MIGRATE_DATABASE_URL` di `admin.env`) |
| `root` (unix socket) | penuh | `backup.sh`, `restore.sh` (dijalankan root) |

Hak per tabel dibuat dari daftar tabel model (`Base.metadata`), jadi tabel baru di migrasi berikutnya otomatis ikut:

```bash
cd /opt/sb9/current/backend && /opt/sb9/venv/bin/python -m app.db.grants --user sb9_app --host localhost --database sb9 | sudo mysql
```

Keluarannya satu baris per tabel, mis. ``GRANT SELECT, INSERT, UPDATE, DELETE ON `sb9`.`users` TO 'sb9_app'@'localhost';`` dan ``GRANT SELECT, INSERT ON `sb9`.`audit_logs` …``. `install.sh` dan `restore.sh` menjalankannya setelah setiap migrasi. Hak tingkat database (`sb9.*`) tidak dipakai untuk `sb9_app`, karena tidak bisa dikecualikan per tabel (SB9-NF-07).

## Variabel `.env`

Di server: `/etc/sb9/sb9.env`, dibuat `install.sh`. Di komputer pengembang: salin `backend/.env.example` menjadi `backend/.env`. File `.env` tidak boleh di-commit.

| Variabel | Contoh | Keterangan |
|---|---|---|
| `APP_ENV` | `production` | `development` / `test` / `production` |
| `APP_TIMEZONE` | `Asia/Jakarta` | Zona waktu perhitungan hadir/terlambat |
| `DATABASE_URL` | `mysql+pymysql://sb9_app:***@localhost:3306/sb9` | Koneksi MySQL/MariaDB (mulai F-02). Di server: user `sb9_app` |
| `JWT_SECRET` | string acak ≥ 48 karakter | Penanda tangan token login (F-03). Di `APP_ENV=production` server **menolak jalan** bila kosong/bawaan/< 32 karakter. Mengganti nilai ini = semua pengguna harus masuk lagi |
| `JWT_EXPIRE_MINUTES` | `480` | Masa berlaku sesi login (menit), 5–10080. Bawaan 8 jam (F-03) |
| `LOGIN_MAX_ATTEMPTS` | `5` | Gagal login berturut-turut per (IP, username) sebelum dikunci (F-03) |
| `LOGIN_LOCKOUT_MINUTES` | `15` | Lama kunci login (menit) (F-03) |
| `LOGIN_IP_MAX_ATTEMPTS` | `100` | Gagal login per alamat IP untuk **semua** username sebelum IP itu dikunci (D-57). Sengaja longgar karena satu sekolah memakai satu IP publik |
| `LOGIN_IP_LOCKOUT_MINUTES` | `5` | Lama kunci per IP (menit) (D-57) |
| `FACE_EMBEDDING_KEY` | base64 32 byte acak | Kunci AES-256 embedding wajah (F-09). **Hilang = semua guru rekam wajah ulang.** `install.sh` membuatnya sekali dan tidak pernah menimpanya |
| `ALLOWED_HOSTS` | `kehadiran.sdbahari9.sch.id` | Wajib di produksi (F-17) |
| `CORS_ORIGINS` | `https://kehadiran.sdbahari9.sch.id` | Asal frontend, dipisah koma, wajib `https://` di produksi |
| `SB9_ML_MODELS_DIR` | `/opt/sb9/models` | Lokasi file ONNX |
| `SB9_ML_THREADS` | `2` | Thread per verifikasi wajah (F-18). VPS 1–2 inti: coba `1`, ukur ulang |
| `SCHOOL_LOGO_PATH` | `/opt/sb9/current/frontend/dist/icon-512.png` | Logo di kartu QR siswa (F-13). `install.sh` mengisinya dengan logo resmi dari paket rilis bila belum diatur (D-13). Bila diganti ke berkas lain, salin juga berkas itu saat pindah server |
| `TEST_DATABASE_URL` | `mysql+pymysql://sb9:***@127.0.0.1:3306/sb9_test` | Hanya untuk tes; **jangan diisi di server produksi** |
| `SEED_ADMIN_USERNAME` / `SEED_ADMIN_FULL_NAME` / `SEED_ADMIN_PASSWORD` | `admin` / `Admin TU` / ≥ 12 karakter | Hanya untuk seed pertama. `install.sh` memberi kata sandi acak lewat variabel sementara (tidak ditulis ke berkas) |

`/etc/sb9/admin.env` (hanya untuk skrip root):

| Variabel | Bawaan | Keterangan |
|---|---|---|
| `DB_NAME` | `sb9` | |
| `APP_DB_USER` | `sb9_app` | Penerima hak per tabel |
| `MIGRATE_DATABASE_URL` | `mysql+pymysql://sb9_migrate:***@localhost:3306/sb9` | Untuk `alembic` |
| `BACKUP_DIR` | `/var/backups/sb9` | |
| `BACKUP_KEEP_DAYS` | `14` | Cadangan lebih tua dihapus (di server dan di remote) |
| `BACKUP_PASSPHRASE_FILE` | `/etc/sb9/backup.pass` | |
| `BACKUP_RCLONE_REMOTE` | kosong | Mis. `gdrive-sekolah:sb9-cadangan`. **Wajib diisi** agar cadangan selamat bila server hilang |

## 1. Membuat paket rilis (komputer pengembang)

```bash
git status                    # harus bersih; semua tes lulus
backend/deploy/release.sh     # ±4 menit (npm ci + build) → dist-release/sb9-20261211-abc1234.tar.gz
```

`--allow-dirty` hanya untuk gladi (versi berakhiran `-dirty`, isi dari folder kerja). Salin paket dan `.sha256`-nya ke server (`scp`), lalu cek `sha256sum -c sb9-*.tar.gz.sha256`.

## 2. Pasang di server baru

Sebelumnya:
1. VPS Ubuntu 22.04 atas nama sekolah. Login SSH memakai kunci, bukan kata sandi.
2. Domain/subdomain (mis. `kehadiran.sdbahari9.sch.id`): catatan **A** (dan AAAA bila ada IPv6) mengarah ke IP VPS. Tunggu DNS aktif (`dig +short <domain>`).
3. Port 80 dan 443 terbuka di firewall penyedia.

```bash
tar -xzf sb9-<versi>.tar.gz sb9-<versi>/backend/deploy   # ambil skripnya saja
sudo sb9-<versi>/backend/deploy/install.sh --release sb9-<versi>.tar.gz \
     --domain kehadiran.sdbahari9.sch.id --email <email TU sekolah>
```

Urutan langkah `install.sh` (waktu tiap langkah dicetak `== [Ns]`):

1. zona waktu server `Asia/Jakarta`; paket `nginx mariadb-server python3.11 python3.11-venv certbot ufw rclone`;
2. MariaDB `/etc/mysql/mariadb.conf.d/60-sb9.cnf`: `default-time-zone '+00:00'` (D-20), utf8mb4, `bind-address 127.0.0.1`;
3. user sistem `sb9`, folder, ekstrak rilis, symlink `current` dan `frontend`;
4. rahasia di `/etc/sb9`. Nilai yang sudah ada **tidak ditimpa** (`JWT_SECRET`, `FACE_EMBEDDING_KEY`, password database), jadi pasang ulang aman;
5. database `sb9` + user `sb9_app` dan `sb9_migrate`;
6. venv Python 3.11, `pip install ml backend`, model ONNX diunduh dan dicek SHA-256 (`--models-from DIR` untuk menyalin dari folder, mis. tanpa internet);
7. unit systemd;
8. `alembic upgrade head`, hak per tabel, seed. Database kosong → **kata sandi Admin TU pertama dicetak sekali** di layar. Catat, masuk, lalu ganti lewat **Akun Saya**;
9. Nginx: konfigurasi HTTP sementara → `certbot certonly --webroot` → konfigurasi penuh dari `sb9.conf.example` (domain dan lokasi sertifikat diganti). Perpanjangan otomatis lewat `certbot.timer` bawaan paket, dengan `--deploy-hook "systemctl reload nginx"`;
10. `ufw`: hanya OpenSSH, 80, 443;
11. `verify.sh`.

Setelah selesai:
- **Simpan kit pemulihan offline** (bagian 5) dan **isi `BACKUP_RCLONE_REMOTE`** (bagian 4).
- Masuk sebagai Admin TU: ganti kata sandi, isi koordinat sekolah dan jam absen di **Pengaturan** (F-07).
- Daftarkan monitor luar (bagian 7).

Opsi gladi tanpa domain: `--self-signed` (sertifikat 30 hari buatan sendiri) dan `--no-firewall`.

## 3. Memperbarui aplikasi (rilis baru)

```bash
sudo /opt/sb9/current/backend/deploy/backup.sh --label sebelum-rilis
sudo /opt/sb9/current/backend/deploy/install.sh --release sb9-<versi-baru>.tar.gz --domain <domain> --email <email>
```

`install.sh` memakai ulang rahasia dan sertifikat yang ada, menjalankan migrasi, memperbarui hak per tabel, lalu me-restart API. Rilis lama tetap ada di `/opt/sb9/releases/`.

Kembali ke rilis lama:
- bila **tidak ada migrasi baru**: `sudo ln -sfn /opt/sb9/releases/<versi-lama> /opt/sb9/current && sudo systemctl restart sb9-api`;
- bila ada migrasi: pulihkan cadangan `sebelum-rilis` (bagian 6) setelah mengganti symlink.

Hapus rilis lama secara manual bila disk penuh (sisakan 2 terakhir).

## 4. Cadangan harian (SB9-NF-10, RPO ≤ 24 jam)

- `sb9-backup.timer` jalan setiap hari **01.30 WIB**, di luar jam sekolah 06.00–17.00. `Persistent=true`: bila server mati pada jam itu, cadangan dibuat saat menyala lagi.
- Isi: `mysqldump --single-transaction` (tanpa mengunci aplikasi) `| gzip | gpg --symmetric --cipher-algo AES256`. Tidak pernah ada berkas `.sql` polos di disk. gpg juga memeriksa keutuhan (MDC): berkas yang diubah ditolak saat dibuka.
- Berkas: `sb9-sb9-<YYYYmmdd-HHMMSS>[-label].sql.gz.gpg`, plus `.sha256` dan `.counts` (jumlah baris 5 tabel utama, tanpa data pribadi). `LAST_OK` berisi waktu cadangan terakhir yang berhasil.
- Rotasi: lebih tua dari `BACKUP_KEEP_DAYS` (14) hari dihapus, di server dan di remote.
- Ukuran: 137.000 data presensi (±1 tahun ajaran) = **1,5 MB**, dibuat dalam 3 detik. 14 hari ≈ 21 MB.

**Salinan di luar server (wajib).** Cadangan yang hanya ada di VPS ikut hilang bila VPS dihapus atau penyedia bermasalah. Siapkan sekali:

```bash
sudo rclone config                  # buat remote, mis. "gdrive-sekolah" (Google Drive akun sekolah)
sudo nano /etc/sb9/admin.env        # BACKUP_RCLONE_REMOTE=gdrive-sekolah:sb9-cadangan
sudo systemctl start sb9-backup     # uji sekarang
sudo journalctl -u sb9-backup -n 20 # harus ada "disalin ke gdrive-sekolah:sb9-cadangan"
```

Berkas di remote tetap terenkripsi; pemilik Drive tidak bisa membacanya tanpa `backup.pass`.

Perintah lain:

```bash
sudo systemctl list-timers 'sb9-*'               # jadwal berikutnya
sudo cat /var/backups/sb9/LAST_OK                # cadangan terakhir berhasil
sudo /opt/sb9/current/backend/deploy/backup.sh   # cadangan sekarang
```

## 5. Kit pemulihan (simpan offline)

Cadangan database **tidak** berisi kunci. Tanpa kunci yang sama, data tidak berguna:

| Isi kit | Bila hilang |
|---|---|
| `sb9.env` (`FACE_EMBEDDING_KEY`, `JWT_SECRET`, `DATABASE_URL`, pengaturan) | Semua embedding wajah tidak bisa dibuka → semua guru rekam wajah ulang |
| `backup.pass` | Semua cadangan tidak bisa dibuka |
| `models/` (3 file ONNX, 40,7 MB) | Bisa diunduh lagi (SHA-256 dicek). Disimpan agar pindah server tidak bergantung pada GitHub/Hugging Face |
| cadangan terbaru + `.sha256` | Ada juga di remote rclone |

```bash
sudo /opt/sb9/current/backend/deploy/backup.sh --kit /root/kit-sb9
sudo tar -czf - -C /root kit-sb9 | ssh <laptop-tu> 'cat > kit-sb9-$(date +%F).tar.gz'
sudo rm -rf /root/kit-sb9
```

Simpan di **dua tempat** yang dipegang sekolah (mis. flashdisk di brankas TU + akun Drive sekolah yang berbeda dari remote cadangan). Buat ulang kit setiap kali `sb9.env` berubah. Kit berisi rahasia: jangan dikirim lewat chat atau email.

## 6. Memulihkan dari cadangan (SB9-NF-10, RTO ≤ 2 jam)

```bash
sudo ls -lt /var/backups/sb9/                 # atau: sudo rclone copy gdrive-sekolah:sb9-cadangan/<berkas> /var/backups/sb9/
sudo /opt/sb9/current/backend/deploy/restore.sh /var/backups/sb9/sb9-sb9-20261211-013000.sql.gz.gpg
# ketik PULIHKAN untuk melanjutkan
```

Urutan `restore.sh` (berhenti di langkah pertama yang gagal):

1. `sha256sum -c` (berkas rusak saat disalin?) dan dekripsi penuh + `gzip -t` (kata sandi benar? berkas utuh?) **sebelum** data disentuh;
2. konfirmasi `PULIHKAN` (dilewati dengan `--yes`, dipakai `install.sh`);
3. hentikan `sb9-api`;
4. cadangkan data yang ada sekarang dengan label `sebelum-pulih`, agar salah pilih berkas masih bisa dibatalkan;
5. `DROP` + `CREATE DATABASE` (utf8mb4), impor;
6. `alembic upgrade head` (cadangan dari versi lama dinaikkan ke skema rilis ini), hak per tabel;
7. hidupkan API, tunggu `/api/health` sehat (maks. 120 detik). Lama pemulihan dicetak di akhir.

Setelah pulih: `sudo verify.sh <domain>` dan bandingkan jumlah baris dengan berkas `.counts` cadangan itu.

Data yang masuk **setelah** cadangan terakhir hilang (maks. 24 jam). Absen guru tanpa internet yang masih tersimpan di HP dikirim ulang otomatis saat HP online (F-11). Data lain dimasukkan ulang oleh Admin TU dari catatan.

## 7. Ketersediaan (SB9-NF-09, ≥ 99% pukul 06.00–17.00 WIB)

- `sb9-api.service`: `Restart=always`, jalan otomatis saat server menyala.
- `sb9-health.timer`: setiap 2 menit memanggil `/api/health` (3 kali). Bila tidak sehat → `systemctl restart sb9-api`, tercatat di `journalctl -u sb9-health`.
- **Monitor luar** (disiapkan saat VPS ada): UptimeRobot/Better Stack gratis, cek `https://<domain>/api/health` tiap 5 menit, kirim email/Telegram ke TU dan tim. Laporan bulanan monitor ini dipakai sebagai bukti SB9-NF-09 (diukur saat UAT F-21).
- Pekerjaan perawatan (pembaruan, pemulihan) dilakukan **di luar 06.00–17.00 WIB**.
- Pembaruan keamanan Ubuntu: pastikan `unattended-upgrades` aktif (`systemctl status unattended-upgrades`; sebagian image VPS minimal tidak memasangnya: `apt install unattended-upgrades`). Restart server yang dibutuhkan dilakukan malam hari.
- 99% dari 11 jam × ±22 hari sekolah = batas mati ±2,4 jam per bulan.

## 8. Pindah server (SB9-NF-16, ≤ 4 jam)

Perkiraan waktu (dari langkah yang diukur dan perkiraan; **belum digladi penuh**, lihat laporan F-20):

| # | Langkah | Perkiraan |
|---|---|---|
| 0 | Sehari sebelumnya: VPS baru siap, SSH, paket rilis yang sama dengan server lama sudah disalin. Turunkan TTL DNS ke 300 detik | — |
| 1 | Umumkan jeda (di luar jam sekolah). Di server lama: `systemctl stop sb9-api`, lalu `backup.sh --kit /root/kit-sb9` | 5 menit |
| 2 | Salin kit ke server baru (`scp -r`), cek `sha256sum -c` cadangan | 5 menit |
| 3 | Ubah catatan A DNS ke IP baru | 5 menit + propagasi |
| 4 | Di server baru: `sudo install.sh --release sb9-<versi>.tar.gz --domain <domain> --email <email> --kit /root/kit-sb9 --restore /root/kit-sb9/<cadangan>.gpg` | 15–30 menit (paket apt + pip; perkiraan, belum diukur) |
| 5 | `verify.sh <domain>` semua OK; bandingkan jumlah baris dengan `.counts`; masuk sebagai Admin, Guru, Kepsek; coba absen masuk dan pindai kartu | 15 menit |
| 6 | Monitor luar diarahkan ke server baru; server lama dibiarkan mati (jangan dihapus) 7 hari | 5 menit |

`install.sh --kit` memakai `sb9.env` dan `backup.pass` server lama, sehingga embedding wajah tetap terbaca dan pengguna cukup masuk lagi. Model disalin dari kit (tidak perlu internet ke GitHub/Hugging Face).

Bila DNS belum mengarah saat langkah 4, certbot gagal. Pilihannya: tunggu DNS lalu ulangi langkah 4 (aman diulang), atau pasang dulu dengan `--self-signed` lalu ulangi tanpa opsi itu setelah DNS aktif.

## 9. Cek setelah pasang, pulih, atau pindah server

```bash
sudo /opt/sb9/current/backend/deploy/verify.sh kehadiran.sdbahari9.sch.id
```

Isi pemeriksaan (keluar 1 bila ada GAGAL):
- layanan `mariadb`, `nginx`, `sb9-api` aktif; timer cadangan dan kesehatan aktif;
- `/api/health` lokal; `alembic current` = `(head)`;
- model ONNX lengkap dan SHA-256 cocok (`python -m sb9_ml.download --verify`);
- HTTPS lewat domain: `/api/health` 200 dengan HSTS, halaman depan dengan CSP, HTTP → 301, **TLS 1.2 ditolak** (SB9-NF-08);
- user aplikasi **ditolak** saat `UPDATE`/`DELETE` `audit_logs` (MariaDB error 1142, SB9-NF-07);
- cadangan terakhir ≤ 26 jam (SB9-NF-10);
- jumlah baris tabel utama (dibandingkan manual dengan `.counts`).

Cek manual tambahan dari luar server:
- `curl -I http://<domain>/` → 301 ke `https://`;
- `openssl s_client -connect <domain>:443 -tls1_2` → gagal (hanya TLS 1.3);
- buka `https://<domain>` di HP, masuk, cek kamera dan lokasi bisa dipakai (butuh HTTPS).

## 10. Menjalankan untuk pengembangan

Lihat `README.md` dan `backend/README.md`. Ringkasnya:

```bash
pip install -e ../ml          # F-09: paket wajah sb9_ml
python -m sb9_ml.download     # model ONNX (±40,7 MB, SHA-256 dicek) ke ml/models atau SB9_ML_MODELS_DIR
pip install -e .
alembic upgrade head && python -m app.db.seed
uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 1 --proxy-headers --forwarded-allow-ips 127.0.0.1
```

## Catatan per fitur (masih berlaku, sudah dipakai `install.sh`)

- **F-02:** server MariaDB memakai `default-time-zone = '+00:00'` (aplikasi tetap memaksa UTC per koneksi, D-20). Seed aman diulang.
- **F-03:** **satu worker** (`--workers 1`), karena pembatas percobaan login ada di memori proses (D-29). uvicorn wajib `--proxy-headers --forwarded-allow-ips 127.0.0.1` dan Nginx mengirim `X-Forwarded-For`, agar IP di log audit dan kunci login adalah IP pengguna. Restart server = hitungan gagal login kembali nol.
- **D-57:** dua pembatas login berjalan berdampingan: per (IP, username) 5 gagal/15 menit, dan per IP 100 gagal/5 menit untuk semua username. Yang kedua menjaga agar percobaan gagal tidak menulis `audit_logs` tanpa batas dengan mengganti-ganti username. Naikkan `LOGIN_IP_MAX_ATTEMPTS` bila satu sekolah punya lebih dari ±100 salah sandi per 5 menit (mis. awal tahun ajaran).
- **F-06 / F-09:** `client_max_body_size 8m` di Nginx (sama dengan `MAX_REQUEST_BYTES`); `python-multipart` dan `tzdata` terpasang otomatis.
- **F-09:** model dimuat sekali saat uvicorn mulai (log "Model wajah belum dimuat" bila file belum ada; fitur lain tetap jalan).
- **F-11:** Nginx menyajikan `/models/` dari `/opt/sb9/models/` (HP mengunduh file yang sama dan mencocokkan SHA-256); `/ort/` ikut di `dist/ort/`; `index.html` dan `sw.js` tanpa cache. HTTPS wajib (service worker, kamera, lokasi).
- **F-17:** produksi gagal-cepat bila `ALLOWED_HOSTS` kosong/`*`, `CORS_ORIGINS` memakai `http://`, atau `REQUIRE_HTTPS=false`. `/api/docs` mati di produksi.
- **F-23:** penjadwal penutupan otomatis sesi berjalan di proses uvicorn (bawaan aktif, periksa tiap 60 detik; `AUTO_CLOSE_JOB=false` mematikan). Wajib tetap **satu worker** (D-29/D-56); jam tutup diatur Admin TU di menu Pengaturan (`session_auto_close_time`, bawaan 17:00 waktu sekolah).
- **F-18:** setelah server siap, ulangi uji beban dari komputer lain: `locust … -H https://<domain>` dengan database terpisah berakhiran `_perf`, **bukan** database produksi.
- **F-19:** bagian frontend Nginx memakai `frame-ancestors 'self'` dan `X-Frame-Options "SAMEORIGIN"` (pratinjau PDF di Safari, D-53).
- **F-20:** Nginx 1.18 (bawaan Ubuntu 22.04) belum mengenal `http2 on;`; contoh memakai `listen 443 ssl http2;`. Server yang menyalin contoh F-17 perlu mengganti baris itu, lalu `nginx -t && systemctl reload nginx`.
