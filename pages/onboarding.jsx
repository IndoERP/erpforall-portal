import { base, Button, Crumb, Layout } from "../components/layout";

export default function Onboarding() {
  return (
    <Layout title="Onboarding">
      <div className="wrap inner-page">
        <Crumb name="Onboarding" />
        <header className="page-title">
          <h1>Onboarding</h1>
          <p>Gunakan panduan ini untuk menyiapkan hari pertama dan mengikuti tugas yang ditetapkan tim HR.</p>
        </header>
        <div className="editorial-columns">
          <section className="panel reading-panel">
            <h2>Untuk pegawai baru</h2>
            <h3>Sebelum mulai</h3>
            <p>Konfirmasikan tanggal mulai, lokasi atau tautan pertemuan, dan nama pendamping melalui kontak HR yang menangani penerimaan Anda.</p>
            <h3>Pada hari pertama</h3>
            <p>Periksa akses kerja bersama pendamping. Mintalah daftar kegiatan orientasi, penanggung jawab setiap kegiatan, dan tanggal penyelesaiannya.</p>
            <h3>Jika masih menunggu kabar</h3>
            <p>Balas percakapan terakhir dengan perekrut Anda. Cantumkan posisi yang dilamar dan tahap terakhir agar tim dapat menemukan lamaran Anda.</p>
            <Button secondary href={base + "/karier/"}>Lihat posisi terbuka</Button>
          </section>
          <section className="panel reading-panel">
            <h2>Untuk petugas HR</h2>
            <p>Setelah kandidat diterima, buka <strong>Recruitment → Onboarding</strong> di ERP. Pilih tugas kandidat, tetapkan penanggung jawab dan tanggal jatuh tempo, kemudian tandai selesai setelah kegiatannya terlaksana.</p>
            <Button href="/erp">Masuk sebagai petugas HR</Button>
          </section>
        </div>
      </div>
    </Layout>
  );
}
