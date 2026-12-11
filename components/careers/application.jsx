import { useEffect, useRef, useState } from "react";
import {
  CareerError,
  pdfUpload,
  prepareApplication,
  sendApplication,
} from "./api";
import s from "../../styles/careers.module.css";

export default function Application({ job, focusOnMount }) {
  const title = useRef(null);
  useEffect(() => {
    if (focusOnMount) title.current?.focus();
  }, [focusOnMount]);
  const [state, setState] = useState("draft");
  const [notice, setNotice] = useState("");
  const delivery = useRef(null);
  const busy = useRef(false);
  const alive = useRef(true);
  const result = useRef(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      delivery.current = null;
    };
  }, []);
  useEffect(() => {
    if (state === "accepted") result.current?.focus();
  }, [state]);

  async function submit(event) {
    event.preventDefault();
    if (busy.current || state === "accepted" || state === "stopped") return;
    const form = event.currentTarget;
    busy.current = true;
    setNotice("");
    setState("sending");
    try {
      if (!delivery.current) {
        const value = new FormData(form);
        const name = value.get("name").trim();
        const email = value.get("email").trim();
        const phone = value.get("phone").trim();
        if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
          throw new CareerError(400);
        const fields = { name, email };
        if (phone) fields.phone = phone;
        const file = value.get("cv");
        if (file?.name) fields.cv = await pdfUpload(file);
        if (!alive.current) return;
        const request = await prepareApplication(job.id, fields);
        if (!alive.current) return;
        delivery.current = request;
      }
      await sendApplication(job.id, delivery.current);
      if (!alive.current) return;
      delivery.current = null;
      form.reset();
      setState("accepted");
    } catch (error) {
      if (!alive.current) return;
      const status = error instanceof CareerError ? error.status : 0;
      if (status === 404 || status === 409 || status === 403) {
        setNotice(error.message);
        setState("stopped");
      } else if (
        status === 400 ||
        status === 413 ||
        status === 415 ||
        status === 422
      ) {
        delivery.current = null;
        setNotice(error.message);
        setState("draft");
      } else if (delivery.current) {
        setNotice(
          status === 429
            ? "Layanan sedang sibuk. Tunggu sebentar lalu ulangi pengiriman."
            : "Pengiriman belum terkonfirmasi. Ulangi dengan referensi yang sama agar lamaran dikirim satu kali.",
        );
        setState("retry");
      } else {
        setNotice("Lamaran belum terkirim. Periksa berkas dan coba lagi.");
        setState("draft");
      }
    } finally {
      busy.current = false;
    }
  }
  if (state === "accepted")
    return (
      <section
        className={"panel " + s.application}
        aria-labelledby="accepted-title"
      >
        <h2 id="accepted-title" tabIndex={-1} ref={result}>
          Lamaran telah diterima
        </h2>
        <p>
          Lamaran Anda untuk posisi <strong>{job.title}</strong> telah masuk ke
          tim rekrutmen.
        </p>
        <a href="/portal/karier/" className="back">
          Kembali ke daftar lowongan
        </a>
      </section>
    );
  return (
    <section
      className={"panel " + s.application}
      id="lamaran"
      aria-labelledby="apply-title"
    >
      <h2 id="apply-title" tabIndex={-1} ref={title}>
        Lamar posisi ini
      </h2>
      <p>Isi nama dan email agar tim rekrutmen dapat menghubungi Anda.</p>
      <form onSubmit={submit}>
        <fieldset className={"fields " + s.inputs} disabled={state !== "draft"}>
          <label>
            Nama lengkap
            <input autoComplete="name" name="name" maxLength={256} required />
          </label>
          <label>
            Alamat email
            <input
              type="email"
              autoComplete="email"
              name="email"
              maxLength={320}
              required
            />
          </label>
          <label>
            Nomor telepon (opsional)
            <input type="tel" autoComplete="tel" name="phone" maxLength={64} />
          </label>
          <label>
            CV (opsional)
            <input
              type="file"
              name="cv"
              accept=".pdf,application/pdf"
              aria-describedby="cv-hint"
            />
          </label>
          <span id="cv-hint" className="help-note">
            Satu berkas PDF, maksimal 1 MiB.
          </span>
        </fieldset>
        {notice && (
          <p role="alert" className="error">
            {notice}
          </p>
        )}
        <button
          className="btn"
          disabled={state === "sending" || state === "stopped"}
          type="submit"
        >
          {state === "sending"
            ? "Sedang mengirim…"
            : state === "retry"
              ? "Ulangi pengiriman"
              : "Kirim lamaran"}
        </button>
        <span className={s.sr} role="status">
          {state === "sending" ? "Lamaran sedang dikirim." : ""}
        </span>
      </form>
    </section>
  );
}
