import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";

export const base = "/portal";
export const siteName = process.env.NEXT_PUBLIC_PORTAL_NAME || "ERPForAll";

const paths = {
  ticket: "M3 7h18v4a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4Z M8 7v3m0 3v2m0 2v1",
  briefcase: "M3 8h18v12H3z M8 8V5h8v3 M3 12c5 3 13 3 18 0 M11 14h2",
  people:
    "M4 20v-2a5 5 0 0 1 10 0v2 M9 5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 1 1 0-7 M16 6a3 3 0 0 1 0 6 M17 15a4 4 0 0 1 3 4",
  arrow: "M4 12h15 M13 6l6 6-6 6",
  outside: "M6 18L18 6 M6 6h12v12",
  login: "M14 4h5v16h-5 M3 12h11 M10 8l4 4-4 4",
};
export function Icon({ name, size = 20 }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export const sections = [
  {
    route: "/support",
    name: "Pusat dukungan",
    icon: "ticket",
    text: "Ajukan permintaan, ikuti perkembangannya, dan balas tim dukungan.",
  },
  {
    route: "/karier",
    name: "Karier",
    icon: "briefcase",
    text: "Temukan posisi yang sesuai, baca persyaratannya, dan kirim lamaran di portal ini.",
  },
  {
    route: "/onboarding",
    name: "Onboarding",
    icon: "people",
    text: "Cari panduan onboarding untuk pegawai baru dan petugas HR.",
  },
];
export function Button({ href, children, icon = "arrow", secondary = false }) {
  const local = href.startsWith(base + "/");
  const Anchor = local ? Link : "a";
  return (
    <Anchor prefetch={local ? false : undefined} className={"button" + (secondary ? " secondary" : "")} href={local ? href.slice(base.length) : href}>
      {children}
      <Icon name={icon} size={17} />
    </Anchor>
  );
}
export function Layout({ title, children }) {
  const { pathname } = useRouter();
  return (
    <>
      <Head>
        <title>{title} · {siteName}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="referrer" content="no-referrer" />
      </Head>
      <a className="skip" href="#isi">
        Langsung ke isi
      </a>
      <header className="mast">
        <div className="wrap mast-inner">
          <Link prefetch={false}
            className="brand"
            href="/"
            aria-label={siteName + ", beranda"}
          >
            <strong>{siteName}</strong>
            <span className="brand-divider"></span>
            <span className="brand-product">Portal</span>
          </Link>
          <nav aria-label="Menu utama">
            {[{ route: "/", name: "Beranda" }, ...sections].map((s) => (
              <Link prefetch={false}
                key={s.route}
                aria-current={pathname === s.route ? "page" : pathname === "/tiket" && s.route === "/support" ? "location" : undefined}
                href={s.route}
              >
                {s.name}
              </Link>
            ))}
          </nav>
          <a className="account" href="/erp">
            <Icon name="login" size={16} />
            Akun ERP
          </a>
        </div>
      </header>
      <main id="isi" tabIndex={-1}>
        {children}
      </main>
      <footer>
        <div className="wrap foot-inner">
          <span>{siteName}</span>
          <nav aria-label="Layanan portal">
            <Link prefetch={false} href="/support">Pusat dukungan</Link>
            <Link prefetch={false} href="/">Beranda portal</Link>
          </nav>
        </div>
      </footer>
    </>
  );
}
export function Crumb({ name }) {
  return (
    <nav className="crumb" aria-label="Jejak halaman">
      <Link prefetch={false} href="/">Beranda</Link>
      <span aria-hidden="true">/</span>
      <span aria-current="page">{name}</span>
    </nav>
  );
}
