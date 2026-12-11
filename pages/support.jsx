import { useState } from "react";
import { base, Button, Crumb, Layout } from "../components/layout";
import s from "../styles/support-center.module.css";

const topics = [
  ["Akses akun", "Bagaimana cara membuka tiket perusahaan saya?", "Pilih Lihat tiket saya, lalu masuk dengan akun pelanggan ERP. Daftar mengikuti akses yang diberikan pada akun tersebut. Jika tiket yang Anda cari belum terlihat, pastikan akun yang digunakan sudah benar."],
  ["Tiket baru", "Informasi apa yang dibutuhkan tim dukungan?", "Tulis subjek yang spesifik. Di bagian uraian, sertakan langkah sebelum kendala muncul, pesan yang terlihat, waktu kejadian, serta dampaknya pada pekerjaan. Kirim satu topik per tiket agar percakapannya mudah diikuti."],
  ["Percakapan", "Bagaimana menambahkan informasi ke tiket?", "Buka tiket dari daftar Anda, lalu gunakan Balas tiket. Percakapan dan perubahan status yang dibagikan tim tercatat dalam riwayat tiket. Anda dapat kembali ke tiket yang sama untuk mengikutinya."],
  ["Status", "Apa arti status Menunggu balasan?", "Tim dukungan menunggu tanggapan pelanggan. Buka tiket dan baca pembaruan terakhir untuk mengetahui informasi atau konfirmasi yang diperlukan."],
  ["Lampiran", "Bagaimana mengirim bukti kendala?", "Buka percakapan pada tiket terkait. Tulis keterangan, tambahkan satu berkas hingga 512 KiB pada balasan, lalu kirim. Samarkan informasi pelanggan, pegawai, dan kredensial pada bukti yang Anda lampirkan."],
  ["Pelaporan", "Bagaimana menjelaskan dampak pada operasional?", "Sebutkan proses yang terhenti, unit yang terdampak, dan kapan kendala mulai terjadi. Misalnya, jelaskan apakah satu kasir atau seluruh toko kesulitan menyelesaikan transaksi."],
  ["Penyelesaian", "Bagaimana jika kendala muncul lagi?", "Buka tiket yang sudah selesai. Gunakan Buka kembali tiket jika tindakan tersebut tersedia, lalu jelaskan kondisi terbaru. Anda juga dapat menilai layanan pada tiket yang mengizinkan penilaian."],
];

export default function Support() {
  const [query, setQuery] = useState("");
  const words = query.trim().toLocaleLowerCase("id-ID").split(/\s+/).filter(Boolean);
  const matches = topics.filter(topic => words.every(word => topic.join(" ").toLocaleLowerCase("id-ID").includes(word)));
  return (
    <Layout title="Pusat dukungan">
      <div className="wrap inner-page">
        <Crumb name="Pusat dukungan" />
        <section className={s.hero} aria-labelledby="support-title">
          <div>
            <h1 id="support-title">Pusat dukungan</h1>
            <p>Ajukan kendala, ikuti penanganannya, dan lanjutkan percakapan dengan tim dukungan.</p>
            <div className={s.actions}>
              <Button href={base + "/tiket/?baru=1"}>Buat tiket</Button>
              <Button secondary href={base + "/tiket/"}>Lihat tiket saya</Button>
            </div>
          </div>
          <aside className={s.tip}>
            <h2>Saat melaporkan kendala</h2>
            <ul>
              <li>Sertakan waktu kejadian dan langkah yang Anda lakukan.</li>
              <li>Jelaskan pekerjaan yang terdampak serta hasil yang diharapkan.</li>
              <li>Samarkan kata sandi dan data pribadi pada bukti pendukung.</li>
            </ul>
          </aside>
        </section>
        <section className={s.guides} aria-labelledby="guides-title">
          <div className={s.tools}>
            <h2 id="guides-title">Panduan pelanggan</h2>
            <label className={s.search}>Cari panduan
              <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Cari topik atau kata kunci" />
            </label>
          </div>
          <span role="status" className={s.sr}>{query.trim() && matches.length + " panduan ditemukan"}</span>
          <div className={s.topics}>
            {matches.map(([category, question, answer]) => (
              <details key={question} className={s.topic}>
                <summary><span className={s.category}>{category}</span><strong>{question}</strong></summary>
                <p>{answer}</p>
              </details>
            ))}
            {!matches.length && <div className={s.empty}>
              <p>Tidak ada panduan yang cocok dengan pencarian Anda.</p>
              <button type="button" className="text-btn" onClick={() => setQuery("")}>Tampilkan semua panduan</button>
            </div>}
          </div>
        </section>
      </div>
    </Layout>
  );
}
