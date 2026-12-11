import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useRef, useState } from "react";
import { Crumb, Layout } from "../components/layout";
import { Catalog, PositionInfo, Skeleton } from "../components/careers/catalog";
import { CareerError, readJobs } from "../components/careers/api";
import Application from "../components/careers/application";
import s from "../styles/careers.module.css";

export default function Karier() {
  const router = useRouter();
  const rawId = router.query.id;
  const id =
    rawId === undefined
      ? null
      : typeof rawId === "string" &&
          /^[1-9]\d*$/.test(rawId) &&
          Number.isSafeInteger(Number(rawId))
        ? Number(rawId)
        : -1;
  const [jobs, setJobs] = useState(null);
  const [detail, setDetail] = useState(null);
  const [q, setQ] = useState("");
  const [revision, setRevision] = useState(0);
  const [request, setRequest] = useState(null);
  const heading = useRef(null);
  const checkingIntake = useRef(null);
  const chosen = useRef(null);
  const lastFocus = useRef(undefined);
  useEffect(() => {
    if (!router.isReady || id === -1) return;
    if (id === null) {
      setDetail(null);
      checkingIntake.current = null;
    }
    const controller = new AbortController();
    setRequest({ id, revision, state: "loading" });
    readJobs(id, controller.signal)
      .then((value) => {
        if (controller.signal.aborted) return;
        if (id === null) setJobs(value);
        else setDetail(value);
        setRequest({ id, revision, state: "ready" });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setRequest({ id, revision, state: "error", error });
      });
    return () => controller.abort();
  }, [router.isReady, id, revision]);
  const current =
    request?.id === id && request.revision === revision ? request : null;
  const working = id !== -1 && (!current || current.state === "loading");
  const error = id === -1 ? new CareerError(404) : current?.error;
  const closed = error instanceof CareerError && error.status === 404;
  const job = id > 0 && detail?.id === id && !closed ? detail : null;
  const showList =
    id === null ? jobs !== null || !error : jobs !== null && !job && !error;
  useEffect(() => {
    if (!router.isReady || !heading.current || lastFocus.current === id) return;
    if ((!id && jobs === null) || (id && !job && !error)) return;
    if (id !== null || lastFocus.current !== undefined) {
      const target = (id === null && chosen.current && document.getElementById(`position-${chosen.current}`)) || heading.current;
      target.focus({ preventScroll: true });
      const rect = target.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > window.innerHeight) {
        target.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
      }
    }
    lastFocus.current = id;
  }, [router.isReady, id, jobs, job, error]);
  const refresh = () => setRevision((n) => n + 1);
  const status = working
    ? id
      ? "Memuat detail lowongan…"
      : jobs
        ? "Memperbarui daftar lowongan…"
        : "Memuat daftar lowongan…"
    : "";
  return (
    <Layout title={job ? job.title + " · Karier" : "Karier"}>
      <div className="wrap inner-page">
        <Crumb name="Karier" />
        <header className="page-title">
          <h1>Karier</h1>
          <p>
            Temukan posisi yang sedang dibuka. Pilih lowongan untuk melihat perusahaan,
            unit kerja, dan formulir lamaran. Siapkan alamat email aktif agar tim rekrutmen dapat menghubungi Anda.
          </p>
        </header>
        <div className={s.workspace}>
          <p role="status" className={s.loading}>
            {status}
          </p>
          {id !== null && !showList && (
            <Link className="back" href="/karier" shallow scroll={false}>
              ← Semua lowongan
            </Link>
          )}
          {error && (
            <div className="panel" role="alert">
              <h2 tabIndex={-1} ref={heading}>
                {closed
                  ? "Lowongan tidak tersedia"
                  : "Lowongan belum dapat dimuat"}
              </h2>
              <p>
                {closed
                  ? "Posisi ini mungkin sudah ditutup. Lihat daftar untuk menemukan lowongan lain."
                  : "Periksa sambungan internet Anda lalu coba lagi."}
              </p>
              {!closed && (
                <button
                  type="button"
                  className="btn secondary"
                  onClick={refresh}
                >
                  Coba lagi
                </button>
              )}
            </div>
          )}
          {showList && (
            <Catalog
              jobs={jobs}
              opening={working ? id : null}
              onChoose={(value) => { chosen.current = value; }}
              q={q}
              setQ={setQ}
              refresh={refresh}
              working={working || id !== null}
              heading={id === null && !error ? heading : null}
            />
          )}
          {job && (
            <div className={s.columns}>
              <article className={"detail " + s.description}>
                <h2 tabIndex={-1} ref={error ? null : heading}>
                  {job.title}
                </h2>
                <PositionInfo job={job} />
                {job.description.trim() && (
                  <section>
                    <h3>Tentang posisi</h3>
                    <p className="record-text">{job.description}</p>
                  </section>
                )}
                {job.requirements.trim() && (
                  <section>
                    <h3>Persyaratan</h3>
                    <p className="record-text">{job.requirements}</p>
                  </section>
                )}
                {job.applicationsConfigured && (
                  <a className="back" href="#lamaran">
                    Ke formulir lamaran
                  </a>
                )}
              </article>
              {job.applicationsConfigured ? (
                <Application
                  key={job.id}
                  job={job}
                  focusOnMount={checkingIntake.current === job.id}
                />
              ) : (
                <section className="panel" aria-labelledby="intake-closed">
                  <h2 id="intake-closed">Lamaran online belum tersedia</h2>
                  <p>
                    Posisi ini terbuka. Periksa kembali untuk melihat apakah
                    pengiriman lamaran sudah tersedia.
                  </p>
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => {
                      checkingIntake.current = job.id;
                      refresh();
                    }}
                    disabled={working}
                  >
                    Periksa kembali
                  </button>
                </section>
              )}
            </div>
          )}
          {!job && !showList && !error && <Skeleton />}
          <noscript>
            <p>
              Aktifkan JavaScript untuk memuat lowongan dan mengirim lamaran di
              portal ini.
            </p>
          </noscript>
        </div>
      </div>
    </Layout>
  );
}
