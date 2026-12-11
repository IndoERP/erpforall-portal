# Menghubungkan portal ke ERPForAll

Contoh memakai `https://erp.example.org`, database `contoh`, dan satu perusahaan perekrut. Ganti dengan nilai dari instalasi Anda. Acuan kontrak ERP di panduan ini adalah [revisi c6a598fe](https://github.com/IndoERP/ERPForAll/tree/c6a598fe77ba78629b320531b551b8da32334577). Jika memakai revisi lain, ikuti pemeriksaan staging di bagian akhir.

## Arsitektur dan prasyarat

| Dari browser | Tujuan di server | Identitas yang memeriksa akses |
| --- | --- | --- |
| `GET /portal/…` | Ekspor Next.js di Nginx | Publik |
| `POST /portal/api/v1/tickets/<operasi>` | Nginx memetakan delapan nama operasi ke JSON-2 Helpdesk | Cookie HttpOnly sesi pelanggan, kontak dan perusahaan diperiksa ERP |
| `GET /portal/api/v1/careers/jobs[/<id>]` | Gunicorn membaca view PostgreSQL yang terbatas | Role pembaca khusus untuk satu perusahaan |
| `POST /portal/api/v1/careers/jobs/<id>/applications` | Gunicorn mengirim satu `hr.applicant.create` | Kunci create-only terikat origin dan perusahaan di server |
| `/erp/login`, callback, logout, `/erp/content/…` | Jalur ERP yang sudah ada | ERP atau penyedia OIDC yang dikonfigurasi di ERP |

Siapkan virtual host Nginx dengan TLS di port 443. Nama pertama di `server_name` harus sama persis dengan host publik. Jalur ERP-nya harus sudah bisa dipakai untuk login, mengikat satu database, meneruskan cookie serta header idempotensi, menimpa header proxy yang dipercaya, dan mengirim respons sesi/RPC dengan cache nonaktif. Pakai domain yang sama untuk frontend dan ERP agar cookie sesi dan kontrol Origin bekerja. Gunakan basis data staging terpisah sewaktu mencoba konfigurasi. [Panduan deployment ERPForAll](https://github.com/IndoERP/ERPForAll/blob/c6a598fe77ba78629b320531b551b8da32334577/docs/deployment.md)

## 1. Siapkan Helpdesk dan login

1. Pasang addon `helpdesk`, termasuk aset kliennya di bundle web ERP. Dari **Helpdesk → Configuration → Support teams**, aktifkan akses portal pada tim di perusahaan tujuan. Beri staf yang membalas peran Helpdesk Agent atau Manager.
2. Siapkan akun pelanggan aktif dengan grup `base.group_portal`. Tautkan akun ke kontak pelanggan dan beri akses ke perusahaan yang benar. Untuk kasus yang dibatasi pada kontak bernama, atur **Portal access** di tiket. Hak balas, unduh, buka kembali, dan penilaian mengikuti tiket dan kontak tersebut. [Panduan Helpdesk](https://github.com/IndoERP/ERPForAll/blob/c6a598fe77ba78629b320531b551b8da32334577/docs/helpdesk.md)
3. Tambahkan jalur tiket ke daftar tingkat teratas pada berkas konfigurasi ERP. Pertahankan entri yang sudah diperlukan portal lain. Terapkan konfigurasi ke semua node ERP.

```toml
portal_return_paths = ["/portal/tiket/"]
```

Pelanggan yang memulai dari `/portal/tiket/?baru=1` masuk melalui `/erp/login?redirect=%2Fportal%2Ftiket%2F%3Fbaru%3D1`. Setelah berhasil, pelanggan kembali ke formulir yang sama. Halaman tiket juga mempertahankan tautan `?id=…`. Path di konfigurasi harus cocok sampai garis miring terakhir. Akun pelanggan memerlukan aksi portal Helpdesk yang tersedia di ERP. Akun staf membuka `/erp` untuk menangani balasan.

**OpenID Connect.** Jika ERP sudah terhubung ke IdP, pengguna memilih penyedia di halaman login ERP. Daftarkan callback persis `https://erp.example.org/erp/login/external/callback`, petakan identitas ke akun portal pelanggan, dan periksa issuer, signing keys, serta status provider di ERP. ERP menangani pertukaran kode dan membuat sesi. Simpan client secret di ERP. Login kata sandi dan logout mengikuti kebijakan instalasi yang sama. [Konfigurasi OIDC ERPForAll](https://github.com/IndoERP/ERPForAll/blob/c6a598fe77ba78629b320531b551b8da32334577/docs/deployment.md#openid-connect-sign-in)

## 2. Pasang frontend dan gateway tiket

Pada mesin build, jalankan `npm ci`, `npm run build` dan `npm run smoke` seperti dijelaskan di [README](../README.md#build-dan-pemeriksaan). Salin isi `out/` dan direktori `deploy/nginx/` ke server. Contoh berikut dijalankan pada Linux dengan izin menulis direktori tujuan. Gunakan SHA dari checkout yang menghasilkan ekspor. Saat dijalankan langsung dari checkout:

```sh
set -eu
release=$(git rev-parse --verify HEAD)
portal_root=/srv/erpforall-portal
install -d -m 0755 "$portal_root/releases" "$portal_root/shared/portal/_next/static" "$portal_root/shared/portal/assets"
mkdir -m 0755 "$portal_root/releases/$release"
install -d -m 0755 "$portal_root/releases/$release/portal"
rsync -a --chmod=D755,F644 out/ "$portal_root/releases/$release/portal/"
rsync -a --ignore-existing --chmod=D755,F644 out/_next/static/ "$portal_root/shared/portal/_next/static/"
rsync -a --ignore-existing --chmod=F644 out/assets/tickets-*.js "$portal_root/shared/portal/assets/"
# Pertahankan bundle yang dirujuk HTML lama saat beralih dari rilis tanpa fingerprint.
if [ -f "$portal_root/current/portal/assets/tickets.js" ]; then
  install -m 0644 "$portal_root/current/portal/assets/tickets.js" "$portal_root/shared/portal/assets/tickets.js"
fi
install -d /etc/nginx/erpforall-portal
install -m 0644 deploy/nginx/*.conf /etc/nginx/erpforall-portal/
# Nginx membentuk ETag file statis dari ukuran dan detik modifikasi.
# Aktivasi serial dengan detik publikasi berbeda menjaga validator HTML antarversi.
sleep 1
find "$portal_root/releases/$release/portal" -name '*.html' -type f -exec touch -m -d "@$(date +%s)" {} +
ln -s "$portal_root/releases/$release" "$portal_root/current.$release"
mv -Tf "$portal_root/current.$release" "$portal_root/current"
```

Jalankan satu aktivasi pada satu waktu. Simpan aset Next.js dan bundle tiket ber-hash di `shared` selama tab dan versi rollback masih memerlukannya. Aset ini memakai cache satu tahun. Shell HTML statis tidak berisi data pengguna. Browser merevalidasi ETag-nya dan menerima 304 jika halaman masih sama. Gunakan kembali direktori rilis yang sudah tersimpan saat rollback. File `deploy/nginx/static.conf` melayani halaman 404 portal untuk alamat halaman yang tidak dikenal.

Konfigurasi statis mengompresi HTML, CSS, JavaScript dan SVG berukuran minimal 1 KiB bila browser menerima gzip. Pastikan konfigurasi `http` memuat tabel `mime.types` distribusi agar JavaScript, CSS dan gambar dikirim dengan tipe yang sesuai. Jika ada CDN atau reverse proxy, teruskan `Vary: Accept-Encoding` dan kebijakan cache dari Nginx hingga ke browser. Periksa dari hostname publik dengan `curl -sSI -H 'Accept-Encoding: gzip' <URL-chunk-JS>`. Respons untuk chunk di atas ambang kompresi menyertakan `Content-Encoding: gzip`, `Vary: Accept-Encoding` dan `Cache-Control: public, max-age=31536000, immutable`.

Di blok **http** Nginx yang sudah ada:

```nginx
include /etc/nginx/erpforall-portal/routes.conf;
```

Di blok **server** HTTPS untuk ERP yang sama:

```nginx
include /etc/nginx/erpforall-portal/static.conf;
include /etc/nginx/erpforall-portal/api.conf;
```

Gunakan `include` sekali per konteks. Pertahankan konfigurasi upstream `/erp/`. Perhatikan lokasi akhir setelah *internal rewrite*. Sertakan `include /etc/nginx/erpforall-portal/rpc-cache.conf;` di lokasi RPC `/erp/json/2/` yang meneruskan panggilan ke ERP. Jika memakai proxy umum, terapkan aturan tersebut pada lokasi data ERP yang sesuai dengan konfigurasi host. Pertahankan header keamanan lain yang sebelumnya diwarisi lokasi tersebut oleh Nginx. Konfirmasi lewat permintaan aktual bahwa hasil sukses maupun gagal memiliki `Cache-Control: private, no-store`. Bagian jawaban privat termasuk lampiran memerlukan kebijakan cache yang sama. Jalankan `nginx -t && systemctl reload nginx`. Untuk pemasangan minimal tiket, ini sudah cukup. Halaman karier menggunakan konfigurasi berikut.

## 3. Tampilkan lowongan yang dipublikasikan

1. Pasang addon `hr_recruitment`. Di ERP, tentukan perusahaan dan jumlah posisi tersisa pada lowongan aktif, buka rekrutmen, lalu publikasikan. View hanya menampilkan posisi yang memenuhi seluruh kondisi tersebut dan dimiliki perusahaan aktif yang ditetapkan.
2. Gunakan Linux dengan Python 3.10+, PostgreSQL 18, dan Unix socket PostgreSQL. Jalankan gateway sebagai pengguna OS khusus. Contoh sekali pada host gateway dan PostgreSQL yang sama:

```sh
sudo useradd --system --user-group --no-create-home --shell /usr/sbin/nologin portal_careers
sudo install -d /opt/erpforall-portal/gateway /etc/erpforall-portal
sudo install -m 0644 gateway/*.py gateway/requirements.txt /opt/erpforall-portal/gateway/
sudo python3 -m venv /opt/erpforall-portal/venv
sudo /opt/erpforall-portal/venv/bin/pip install -r /opt/erpforall-portal/gateway/requirements.txt
sudo -u postgres createuser --login --no-superuser --no-createdb --no-createrole portal_careers
sudo -u postgres psql -X -d contoh -v database=contoh -v reader=portal_careers -v company_id=1 < gateway/published-jobs.sql
```

Pilih ID perusahaan dari database tujuan. Gunakan konfigurasi autentikasi lokal PostgreSQL yang mengizinkan user OS `portal_careers` memakai role bernama sama melalui `peer`. Role ini harus punya `CONNECT` ke database dan hanya dapat membaca view `portal_careers.published_jobs`. Skrip membatalkan transaksi jika menemukan hak tambahan yang tidak sesuai. Cek hak bawaan `PUBLIC` bila instalasi menolak. Contoh memasang satu view untuk satu perusahaan per database. Untuk situs perusahaan kedua di database yang sama, perlukan proyeksi dan pembaca yang terisolasi sebelum menambah layanan. Pertahankan kepemilikan skema dan view pada administrator.

3. Salin [contoh konfigurasi karier](../deploy/careers.example.json). Isi origin HTTPS kanonik, endpoint ERP tepercaya, database, nama role, dan ID perusahaan sebenarnya. `key_file` adalah berkas privat dan `state` adalah direktori persisten lintas rilis untuk kuitansi pengiriman. Untuk katalog saja, biarkan berkas kunci belum ada. Jika PostgreSQL memakai socket atau port lain, atur `PGHOST` (direktori socket) dan `PGPORT` melalui systemd override. Contoh unit mengasumsikan Nginx dan Gunicorn berada di host yang sama.

```sh
sudo install -o root -g portal_careers -m 0640 deploy/careers.example.json /etc/erpforall-portal/careers.json
sudoedit /etc/erpforall-portal/careers.json
sudo install -m 0644 deploy/erpforall-portal-careers.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now erpforall-portal-careers.service
```

4. Tambahkan `include /etc/nginx/erpforall-portal/careers-http.conf;` ke **http** dan `include /etc/nginx/erpforall-portal/careers.conf;` ke **server** HTTPS yang sama. Jalankan `nginx -t && systemctl reload nginx`. Prefix karier yang lebih panjang diteruskan ke Gunicorn di loopback. Browser tidak perlu membawa cookie saat melihat posisi atau melamar.
5. Buka `/portal/karier/`. Detail lowongan menyediakan judul, perusahaan, unit kerja dan jumlah posisi. Gateway bawaan mengirim string kosong untuk deskripsi dan persyaratan sampai tersedia sumber teks yang disetujui untuk publik.

## 4. Aktifkan pengiriman lamaran

Buat akun layanan khusus dalam perusahaan yang sama. Beri peran **Recruitment Form Intake** (`hr_recruitment.group_intake`). Endpoint `POST /erp/session/api-key` mengikuti kebijakan penerbitan kunci instalasi. Jika penerbitan mandiri dinonaktifkan, gunakan proses penerbitan oleh administrator ERP yang diizinkan pada instalasi Anda. Pertahankan cakupan yang sama.

Contoh isi permintaan privat ke issuer, dengan nilai contoh untuk diganti di luar repo:

```json
{
  "db": "contoh",
  "login": "portal-intake@example.org",
  "password": "<diisi saat provisioning>",
  "device_name": "Portal careers",
  "audience": "rpc",
  "intake_access": {
    "origin": "https://erp.example.org",
    "fields": {"hr.applicant": ["name", "email", "phone", "source", "job_id", "company_id", "cv"]},
    "per_minute": 10
  }
}
```

Gunakan HTTPS dan kirim JSON melalui klien provisioning tepercaya. Simpan hanya nilai `api_key` dari respons berhasil pada `key_file` dengan pemilik `portal_careers` dan mode `0400` atau `0600`. Catat `expires_at` pada pengelola kredensial. Lindungi permintaan, respons dan file sementara dengan mode privat. Gateway membaca berkas pada saat pengiriman. Setelah kunci dipasang, detail lowongan akan mengirim `X-Careers-Applications: configured`; uji lamaran sintetis untuk memverifikasi bahwa kunci benar-benar diterima ERP. Batas body Nginx dan ERP untuk route create harus cukup untuk PDF 1 MiB yang dikodekan menjadi base64 plus JSON (konfigurasi Nginx contoh memakai 1405 KiB). [Scope kunci layanan](https://github.com/IndoERP/ERPForAll/blob/c6a598fe77ba78629b320531b551b8da32334577/docs/deployment.md#create-only-form-connections) · [Kontrak rekrutmen ERP](https://github.com/IndoERP/ERPForAll/blob/c6a598fe77ba78629b320531b551b8da32334577/addons/hr_recruitment/docs/form-intake.md)

**Rotasi.** Sebelum `expires_at`, terbitkan kunci pengganti dengan akun, perusahaan, origin, dan field yang sama. Tulis ke file privat baru pada filesystem yang sama, lalu ganti `key_file` secara atomik. Verifikasi satu pengiriman sintetis di staging sebelum mencabut kunci lama sesuai prosedur ERP. Pertahankan direktori kuitansi. Jika pengiriman sebelumnya belum terkonfirmasi saat kunci berubah atau sudah lewat 50 menit, periksa catatan HR dan audit ERP sebelum memutuskan untuk mengirim kembali. Backend menahan replay yang sudah keluar dari jendela pengulangan aman.

## Verifikasi

Uji di database staging dengan akun, lowongan, PDF serta kontak sintetis.

| Pemeriksaan | Hasil yang diharapkan |
| --- | --- |
| `curl -I https://erp.example.org/portal/` dan jalur halaman asing | Beranda 200, halaman asing 404. HTML direvalidasi. |
| POST daftar tiket tanpa sesi dengan Origin yang sesuai, seperti contoh di bawah | 401. Pengguna bisa masuk kembali ke deep link tiket. |
| Pelanggan masuk → buat tiket → balas dengan satu lampiran | Agen dapat melihat tiket dan lampiran di Helpdesk. |
| Agen mengirim balasan pelanggan, kemudian pelanggan membuka ulang tiket | Balasan dan unduhan tersedia. Catatan internal hanya terlihat oleh staf yang berwenang. Kontak lain tanpa akses tidak dapat membaca tiket tersebut. |
| Publikasikan satu lowongan dan biarkan satu lowongan sebagai draf | Hanya posisi publik dari perusahaan pilihan muncul. Setelah posisi ditutup, URL detail menghasilkan 404. |
| Kirim lamaran sintetis berikut PDF, periksa di Recruitment | Formulir mengonfirmasi penerimaan dan HR melihat satu lamaran beserta CV. Pengulangan payload dengan referensi yang sama tidak membuat lamaran kedua. |

```sh
curl -sS -i -X POST https://erp.example.org/portal/api/v1/tickets/list \
  -H 'Origin: https://erp.example.org' -H 'Content-Type: application/json' \
  --data '{"before_id":0}'
curl -fsS https://erp.example.org/portal/api/v1/careers/jobs
```

Untuk memeriksa gateway tanpa memakai lingkungan bisnis, jalankan `python -m pip install pytest` di virtualenv pengembangan lalu `python -m pytest -q tests/test_careers.py`. Fixture mengganti transport ERP serta katalog dan memeriksa kuitansi sesungguhnya di SQLite. Uji SQL ini membuat role dan tabel sintetis. Jalankan hanya pada **cluster PostgreSQL 18 baru yang terisolasi** dengan pengguna uji yang berhak membuat role: `psql -X -v ON_ERROR_STOP=1 -d portal_fixture -f tests/published-jobs.sql`. Gunakan database kosong bernama `portal_fixture` di cluster tersebut. Fixture memeriksa isolasi perusahaan, lowongan draf atau terisi, dan hak pembaca.

## Diagnosis dan rollback

| Gejala | Yang diperiksa |
| --- | --- |
| Login kembali ke halaman ERP | Cocokkan `portal_return_paths`, trailing slash, jenis akun, grup portal dan aksi Helpdesk. |
| Daftar tiket 403 atau tim kosong | Periksa kontak yang ditautkan, perusahaan aktif pelanggan, opsi portal pada tim, dan exact Origin gateway. |
| API membalas HTML atau 404 | Periksa urutan/prefix lokasi Nginx dan delapan pemetaan tiket. Pastikan `/erp/` tetap menuju ERP. |
| Katalog 503 atau kosong | Cek status unit, koneksi socket dan role pembaca. Periksa syarat publikasi, perusahaan dan posisi tersisa. |
| Katalog tampil tetapi tombol lamar belum tersedia | Cek header detail, path, kepemilikan serta mode kunci. Jika kunci sudah kedaluwarsa, form bisa tampil tetapi pengiriman membutuhkan rotasi. |
| 413 / 429 / 503 saat kirim | Periksa ukuran request di setiap hop, quota, dan ketersediaan upstream. Untuk hasil belum pasti, gunakan tombol ulang dengan UUID yang sama. |
| Aset 404 setelah aktivasi | Pastikan aset immutable sudah disalin sebelum mengganti symlink dan seluruh direktori dapat dibaca worker Nginx. |

Untuk rollback frontend, arahkan `current` ke direktori rilis sebelumnya memakai penggantian symlink atomik yang sama, lalu uji halaman, API, dan login. Bila mengubah snippet Nginx, pulihkan versi sebelumnya, jalankan `nginx -t` dan reload. Simpan direktori kuitansi, kunci serta catatan di ERP lintas rollback. Untuk menjeda lamaran baru sambil tetap menampilkan posisi, tarik berkas kunci dari lokasi yang dipantau gateway ke penyimpanan privat operator.
