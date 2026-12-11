# Kontrak API portal

Contoh menggunakan ID fiktif. Path dinilai dari origin HTTPS utama ERP. Gunakan `Content-Type: application/json` untuk POST. Frontend memperlakukan konten dari ERP sebagai teks. Identitas perusahaan dan pilihan database ditentukan operator di server.

## Tiket pelanggan

Semua operasi menerima **POST** di `/portal/api/v1/tickets/<operasi>`, termasuk pembacaan. Gunakan `credentials: "same-origin"`, `cache: "no-store"`, dan ikuti sesi browser ERP. Browser mengirim Origin. Gateway menolak Authorization, header pilihan database dari browser, query string, dan operasi yang belum terdaftar.

| Operasi | Contoh body | Hasil HTTP 200 |
| --- | --- | --- |
| `list` | `{"before_id":0}` | `{"tickets":[],"teams":[],"before_id":0}`. Gunakan cursor dari respons untuk halaman berikutnya. |
| `detail` | `{"ticket_id":12}` | Tiket dengan izin, status, pembaruan dan lampiran yang dapat diakses. |
| `history` | `{"ticket_id":12,"before_id":48}` | `{"events":[],"before_event":0}`. Cursor awal berasal dari `before_event` pada detail. |
| `file` | `{"ticket_id":12,"file_id":15}` | String JSON berisi base64 untuk berkas publik pada pembaruan tiket tersebut. |
| `create` | `{"team_id":9,"subject":"Cetak label","body":"Label uji belum tercetak."}` | Detail tiket yang baru dibuat. Ambil `team_id` dari `list.teams`. |
| `reply` | `{"ticket_id":12,"body":"Sudah dicoba kembali.","filename":"","content":""}` | Detail tiket sesudah balasan. Untuk lampiran, isi nama berkas dan standard padded base64 (maksimum 512 KiB sebelum encoding). |
| `reopen` | `{"ticket_id":12}` | Detail tiket setelah dibuka kembali. |
| `rate` | `{"ticket_id":12,"stars":4}` | Detail tiket setelah penilaian, dengan nilai 1–5. |

Gunakan satu UUID v4 sebagai `Idempotency-Key` untuk setiap `create`, `reply`, `reopen`, dan `rate`. Simpan UUID sebelum mengirim. Gunakan kembali dengan payload identik bila koneksi putus. Gunakan izin `can_reply`, `can_reopen`, dan `can_rate` pada detail untuk menentukan kontrol yang terlihat. ERP memeriksa ulang izin pada setiap operasi.

Lampiran dari pembaruan yang menyertakan `attachment_id` dapat diunduh lewat `GET /erp/content/<attachment_id>?download=true` dengan sesi pengguna. Gunakan operasi `file` untuk lampiran inline yang hanya memberi `file_id` (nilai `id` pada objek di `events[].files`). Jangan menerbitkan berkas melalui direktori statis yang bisa diakses pelanggan lain.

Contoh pembacaan dari JavaScript di origin portal:

```js
const response = await fetch("/portal/api/v1/tickets/list", {
  method: "POST",
  credentials: "same-origin",
  cache: "no-store",
  redirect: "error",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ before_id: 0 }),
});
if (response.status === 401) {
  const redirect = "/portal/tiket/" + location.search;
  location.assign("/erp/login?" + new URLSearchParams({ redirect }));
} else if (response.ok) {
  const { tickets, teams, before_id } = await response.json();
  // Render tickets and teams; before_id === 0 ends pagination.
} else {
  throw new Error("Gagal memuat tiket (HTTP " + response.status + ")");
}
```

[Definisi gateway dan kontrak Helpdesk di ERPForAll](https://github.com/IndoERP/ERPForAll/tree/c6a598fe77ba78629b320531b551b8da32334577/integrations/portal)

## Karier publik

Prefix `/portal/api/v1/careers/jobs` ditangani [gateway karier](../gateway/careers.py). Gunakan `credentials: "omit"`, `cache: "no-store"`, dan path tanpa query. Semua respons sukses berasal dari data ERP yang memenuhi syarat publikasi.

| Request | Hasil |
| --- | --- |
| `GET /portal/api/v1/careers/jobs` | `{"jobs":[{"id":7,"title":"Analis","company":"Contoh","department":"Operasi","openings":2}]}`. Daftar kosong yang sah mengembalikan 200. |
| `GET /portal/api/v1/careers/jobs/7` | Objek posisi yang sama ditambah `description` dan `requirements` (teks, dapat kosong). Periksa header `X-Careers-Applications`: `configured` mengaktifkan formulir, `unavailable` berarti hanya baca. Posisi yang tidak tersedia menghasilkan 404. |
| `POST /portal/api/v1/careers/jobs/7/applications` | Pada HTTP 200 dengan `{"accepted":true}`, lamaran sudah diterima. Portal hanya mengirim tanda terima kepada pelamar. |

Body lamaran memerlukan `name` dan `email`. `phone` dan `cv` opsional. Bentuk `cv` adalah `{"filename":"CV.pdf","content":"<base64 PDF>"}`. Ukuran asli maksimum **1 MiB**. Origin POST harus sama dengan konfigurasi. Gateway menetapkan perusahaan dan posisi dari konfigurasi serta URL, kemudian ERP mengecek kembali ketersediaan posisi saat menyimpan lamaran.

Contoh kiriman browser tanpa CV:

```js
// Pertahankan objek ini sampai penerimaan terkonfirmasi.
const submission = {
  uuid: crypto.randomUUID(),
  body: JSON.stringify({ name: "Pelamar Contoh", email: "pelamar@example.org" }),
};
async function sendApplication(jobId) {
  const response = await fetch("/portal/api/v1/careers/jobs/" + jobId + "/applications", {
    method: "POST",
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    headers: { "Content-Type": "application/json", "Idempotency-Key": submission.uuid },
    body: submission.body,
  });
  if (!response.ok || (await response.json()).accepted !== true) {
    throw new Error("Pengiriman belum terkonfirmasi (HTTP " + response.status + ")");
  }
}
```

Kode frontend menyimpan UUID dan sidik jari permintaan di tab agar pengiriman ulang payload identik memakai referensi semula. Isi pesan, data kandidat, dan CV tidak disimpan di sessionStorage. Untuk karier, backend menyimpan kuitansi di SQLite dalam direktori privat persisten. Pelamar tidak memperoleh ID internal atau akses baca ke berkas kandidat lain.

## Status yang ditangani

| HTTP | Arti dan tindakan |
| --- | --- |
| 400 / 415 / 422 | Periksa JSON, format field, header, dan jenis file. |
| 401 | Untuk tiket, masuk lewat `/erp/login` dengan tujuan kembali yang terdaftar. |
| 403 | Periksa origin, kontak, perusahaan, dan hak operasi. |
| 404 | Lowongan, tiket, berkas, atau operasi tidak tersedia bagi pemanggil. |
| 405 | Sesuaikan metode HTTP dengan endpoint. |
| 409 | Referensi pengiriman sudah terikat pada isi lain. Periksa transaksi sebelum mengirim lagi. |
| 413 | Kurangi ukuran lampiran atau cek batas body di gateway dan ERP. |
| 429 | Ikuti `Retry-After` bila tersedia dan gunakan referensi yang sama untuk pengiriman ulang. |
| 503 / timeout | Pertahankan draf dan UUID. Cek koneksi backend dan status transaksi sebelum membuat kiriman baru. |
