# ERPForAll Portal

[Situs resmi ERPForAll](https://erfora.org/id/) · [Panduan portal](https://erfora.org/id/portal/) · [Rekrutmen](https://erfora.org/id/recruitment/) · [Panduan integrasi portal](https://github.com/IndoERP/ERPForAll/tree/main/integrations/portal)

Portal layanan pelanggan dan rekrutmen berbahasa Indonesia untuk organisasi yang menggunakan ERPForAll. Pelanggan bisa membuka tiket, mengirim lampiran, lalu membaca balasan agen dari percakapan yang sama. Pelamar bisa melihat posisi yang masih terbuka dan, setelah penerimaan lamaran diaktifkan, mengirim CV langsung ke tim HR.

Next.js menghasilkan situs statis yang bisa dilayani Nginx. Ruang tiket menggunakan Svelte. ERP tetap menjadi sumber data dan pemilik sesi. Seluruh halaman memakai origin ERP yang sama. Browser tidak memerlukan API key.

[![Pusat dukungan ERPForAll dengan panduan akses akun dan riwayat tiket](https://erfora.org/assets/customer-portal.jpg)](https://erfora.org/id/portal/)

**Tiket belum terlihat?** Buka panduan akses akun dan periksa akun yang digunakan sebelum membuat tiket baru. Jika kendala berlanjut, sertakan langkah yang sudah dicoba agar tim dukungan dapat melanjutkan pemeriksaan.

## Coba di komputer Anda

Siapkan Git, Node.js 22.12+ dan npm. Jalankan dari terminal:

```sh
git clone https://github.com/IndoERP/erpforall-portal.git
cd erpforall-portal
npm ci
npm run dev
```

Buka [portal lokal](http://localhost:3000/portal/). Beranda, panduan dukungan, dan panduan onboarding langsung bisa dibaca. Daftar tiket dan lowongan memerlukan gateway. Untuk mencoba alur transaksi dengan data sintetis tanpa memasang ERP, jalankan uji browser di bawah. Untuk data dari ERP Anda, ikuti [panduan integrasi](docs/integrasi.md).

| Halaman | Pengguna dan fungsi |
| --- | --- |
| `/portal/` | Pintu masuk ke layanan |
| `/portal/support/` | Panduan dukungan yang bisa dicari dan tautan tiket |
| `/portal/tiket/` | Pelanggan yang masuk dapat mencari tiket yang sudah dimuat, membuka halaman berikutnya, membuat tiket, membalas dengan lampiran, mengakses riwayat dan unduhan. Hak untuk membuka kembali dan memberi nilai berasal dari ERP. `?baru=1` membuka formulir dan `?id=12` membuka satu tiket sesuai izin. |
| `/portal/karier/` | Daftar dan pencarian lowongan untuk publik. `?id=7` membuka detail dan formulir bila tersedia. |
| `/portal/onboarding/` | Panduan awal pegawai dan pintu masuk ERP untuk HR. Tugas kandidat dikelola di ERP. |

## Hubungkan ke ERP Anda

1. Siapkan domain HTTPS utama ERP dan addon Helpdesk atau Recruitment sesuai layanan. Tautkan akun pelanggan ke kontak, perusahaan, dan tim dukungan yang tepat.
2. Pasang ekspor statis di `/portal/`, aktifkan gateway tiket, dan daftarkan halaman kembali setelah login. OIDC dapat digunakan melalui penyedia identitas yang sudah dikonfigurasi di ERP.
3. Untuk karier, pasang gateway yang disertakan. Mulailah dari katalog posisi publik milik satu perusahaan. Aktifkan pengiriman lamaran setelah kunci layanan dengan izin terbatas siap.
4. Verifikasi dengan pelanggan, agen, dan kandidat sintetis di staging sebelum mengaktifkan rilis di domain utama.

[Panduan instalasi, Nginx, login, karier, rotasi kunci, penerapan dan rollback](docs/integrasi.md) · [Kontrak HTTP dengan contoh request, respons dan penanganan galat](docs/api.md)

## Build dan pemeriksaan

```sh
npm ci
NEXT_TELEMETRY_DISABLED=1 npm run build
CHROME_BIN=/usr/bin/google-chrome npm run smoke
# Dengan Nginx terpasang di Linux, uji header HTTP, 304, bundle lintas rilis dan isolasi sesi.
python3 tests/test_nginx_cache.py
```

Sesuaikan `CHROME_BIN` ke executable Chrome atau Chromium setempat. Smoke menyalakan server loopback dan browser headless untuk menguji ekspor sebenarnya pada desktop dan ponsel. Gateway disimulasikan untuk menguji login yang dibutuhkan, delapan operasi tiket, kondisi lambat/gagal, lamaran dengan CV, dan pengiriman ulang. Artefak produksi ada di `out/`. Produksi hanya membutuhkan server statis untuk bagian frontend.

Pengujian gateway Python dan proyeksi PostgreSQL ada di [panduan integrasi](docs/integrasi.md#verifikasi).

## Sesuaikan untuk organisasi Anda

Nama portal di header, judul halaman, dan footer ditentukan saat build:

```sh
NEXT_PUBLIC_PORTAL_NAME='Portal Contoh' npm run build
```

Palet dan tipografi ada di [styles/portal.css](styles/portal.css), navigasi di [components/layout.jsx](components/layout.jsx), dan isi beranda di [pages/index.jsx](pages/index.jsx). Data contoh untuk browser ada di [scripts](scripts/). Variabel `NEXT_PUBLIC_*` menjadi bagian dari JavaScript publik. Semua kredensial integrasi disimpan pada server gateway. Jalur `/portal/` merupakan bagian dari kontrak frontend, gateway, tautan login, dan konfigurasi Nginx.

## Isi repo

| Lokasi | Fungsi |
| --- | --- |
| `pages/` dan `components/` | Halaman Next.js, katalog, dan formulir lamaran |
| `src/tickets/` | Komponen Svelte, klien gateway, riwayat, dan unduhan pelanggan |
| `gateway/` | Gateway WSGI karier, proyeksi lowongan PostgreSQL, dan pencatatan penerimaan lamaran |
| `deploy/` | Konfigurasi Nginx, contoh konfigurasi karier, dan unit systemd |
| `tests/` | Skenario sintetis gateway karier dan isolasi data antarperusahaan |

## Lisensi

Tersedia menurut pilihan Anda di bawah [MIT](LICENSE-MIT) atau [Apache-2.0](LICENSE-APACHE). Dependensi pihak ketiga menggunakan lisensi masing-masing. Laporkan masalah dengan contoh sintetis di [GitHub Issues](https://github.com/IndoERP/erpforall-portal/issues).


## Cache portal

HTML publik menyimpan validator untuk kunjungan ulang. Aset Next.js dan bundle tiket dengan nama ber-hash dapat digunakan dari cache browser hingga satu tahun. Data tiket, lampiran, katalog lowongan dan kiriman formulir menggunakan `no-store`. [Konfigurasi dan aktivasi Nginx](docs/integrasi.md#2-pasang-frontend-dan-gateway-tiket)

Pada ekspor contoh dengan Chromium desktop, Nginx dan gzip di loopback, pembukaan beranda dengan cache kosong turun dari 23 menjadi 12 permintaan dan dari 164.090 menjadi 150.575 byte isi respons setelah prefetch navigasi dibatasi. Pembukaan ulang memvalidasi HTML dengan satu respons 304 pada kedua versi. Pengambilan kedua bundle tiket dalam sesi browser yang sama turun dari satu permintaan 304 menjadi nol permintaan jaringan.
