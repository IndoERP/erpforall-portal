import Head from "next/head";
import Script from "next/script";
import ticketBundle from "../components/ticket-bundle.json";
import { base, Crumb, Layout } from "../components/layout";

const bundle = base + "/assets/" + ticketBundle;

export default function Tiket() {
  return (
    <Layout title="Tiket dukungan">
      <Head><link rel="modulepreload" href={bundle} /></Head>
      <div className="wrap inner-page">
        <Crumb name="Tiket dukungan" />
        <header className="page-title">
          <h1>Tiket dukungan</h1>
          <p>Tinjau permintaan Anda dan percakapan dengan tim dukungan.</p>
        </header>
        <erpforall-tickets>
          <div className="panel ticket-loading" data-ticket-placeholder role="status">
            <span className="ticket-sr-only">Memuat tiket…</span>
            <div aria-hidden="true">
              <div className="toolbar ticket-placeholder-toolbar">
                <span className="ticket-ghost ghost-heading" />
                <span className="ticket-ghost ghost-action" />
              </div>
              <div className="ticket-placeholder-filters">
                <span className="ticket-ghost ghost-search" /><span className="ticket-ghost ghost-filter" />
              </div>
              <ul className="ticket-list">
                {[0, 1, 2].map((row) => (
                  <li key={row}>
                    <div className="ticket-row ticket-placeholder-row">
                      <span className="ticket-placeholder-copy">
                        <span className="ticket-ghost ghost-reference" />
                        <span className="ticket-ghost ghost-subject" />
                      </span>
                      <span className="ticket-ghost ghost-badge" />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div data-ticket-target hidden />
        </erpforall-tickets>
        <noscript>
          <p>
            Aktifkan JavaScript untuk membuka tiket atau gunakan{" "}
            <a href="/erp">portal ERP</a>.
          </p>
        </noscript>
        <Script
          src={bundle}
          type="module"
          strategy="afterInteractive"
        />
      </div>
    </Layout>
  );
}
