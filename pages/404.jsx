import { base, Button, Layout } from "../components/layout";
export default function Missing() {
  return (
    <Layout title="Halaman tidak ditemukan">
      <div className="wrap inner-page">
        <h1>Halaman tidak ditemukan</h1>
        <Button href={base + "/"}>Ke beranda</Button>
      </div>
    </Layout>
  );
}
