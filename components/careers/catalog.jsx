import Link from "next/link";
import { Icon } from "../layout";
import s from "../../styles/careers.module.css";

export function Skeleton() {
  return (
    <div className={s.skeleton} aria-hidden="true">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i}>
          <b />
          <i />
        </div>
      ))}
    </div>
  );
}
export function PositionInfo({ job }) {
  return (
    <p className={s.info}>
      <span>{job.company}</span>
      {job.department && <span>{job.department}</span>}
      <span>{job.openings.toLocaleString("id-ID")} posisi</span>
    </p>
  );
}
export function Catalog({ jobs, q, setQ, refresh, working, heading, opening, onChoose }) {
  const terms = q
    .trim()
    .toLocaleLowerCase("id-ID")
    .split(/\s+/)
    .filter(Boolean);
  const rows = (jobs ?? []).filter((job) => {
    const text = [job.title, job.company, job.department]
      .join(" ")
      .toLocaleLowerCase("id-ID");
    return terms.every((term) => text.includes(term));
  });
  return (
    <section className={s.catalog} aria-labelledby="positions-title">
      <div className={s.toolbar}>
        <h2 ref={heading} tabIndex={-1} id="positions-title">
          Lowongan terbuka
        </h2>
        <button
          type="button"
          className="text-btn"
          disabled={working}
          onClick={refresh}
        >
          Perbarui daftar
        </button>
      </div>
      <div className={"fields " + s.search}>
        <label>
          Cari lowongan
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Jabatan, perusahaan, atau departemen"
          />
        </label>
      </div>
      <p className={s.count} role="status">
        {jobs && `${rows.length} lowongan ditemukan`}
      </p>
      {jobs === null ? (
        <Skeleton />
      ) : rows.length ? (
        <ul className={s.jobs}>
          {rows.map((job) => (
            <li key={job.id}>
              <Link
                id={`position-${job.id}`}
                aria-busy={opening === job.id || undefined}
                href={{ pathname: "/karier", query: { id: job.id } }}
                shallow
                scroll={false}
                onNavigate={() => onChoose(job.id)}
              >
                <div>
                  <h3>{job.title}</h3>
                  <PositionInfo job={job} />
                </div>
                <span className={s.arrow} aria-hidden="true">
                  <Icon name="arrow" size={18} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="panel">
          <p>
            {jobs.length
              ? "Coba kata lain atau hapus pencarian untuk melihat semua lowongan."
              : "Saat ini belum ada lowongan yang dibuka. Silakan kembali di lain waktu."}
          </p>
          {q && (
            <button className="text-btn" type="button" onClick={() => setQ("")}>
              Hapus pencarian
            </button>
          )}
        </div>
      )}
    </section>
  );
}
