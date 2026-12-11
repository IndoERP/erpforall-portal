import Link from "next/link";
import { base, Button, Icon, Layout, sections } from "../components/layout";

export default function Home() {
  return (
    <Layout title="Portal layanan">
      <div className="wrap">
        <header className="hero">
          <div className="hero-copy">
            <h1>Portal layanan</h1>
            <p>Butuh bantuan, mencari pekerjaan, atau bersiap untuk hari pertama? Mulai di sini.</p>
            <Button href={base + "/tiket/"}>Buka tiket saya</Button>
          </div>
        </header>
        <section className="services" aria-labelledby="services-title">
          <h2 id="services-title">Pilih layanan</h2>
          <div className="service-grid">
            {sections.map(({route, name, icon, text}) => (
              <Link prefetch={false} key={route} href={route} className="service">
                <span className="card-top">
                  <span className="icon-box"><Icon name={icon} /></span>
                  <span className="round-arrow"><Icon name="arrow" size={16} /></span>
                </span>
                <h3>{name}</h3>
                <p>{text}</p>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </Layout>
  );
}
