const jobs = "/portal/api/v1/careers/jobs";
export const maxPdf = 1024 * 1024;
const messages = {
  400: "Periksa nama, email, telepon, dan format CV Anda.",
  403: "Layanan tidak dapat menerima pengiriman ini.",
  404: "Lowongan ini sudah ditutup atau tidak tersedia.",
  409: "Referensi pengiriman sudah digunakan. Hubungi tim rekrutmen jika Anda perlu memastikan status lamaran.",
  413: "Ukuran CV melebihi 1 MiB. Pilih PDF yang lebih kecil.",
  415: "Gunakan berkas PDF untuk CV.",
  422: "Isian belum dapat diterima. Periksa kembali data lamaran Anda.",
};
export class CareerError extends Error {
  constructor(status) {
    super(messages[status] || "Layanan rekrutmen belum dapat dihubungi.");
    this.status = status;
  }
}
const positive = (value) => Number.isSafeInteger(value) && value > 0;
function jobValid(value) {
  return (
    value &&
    positive(value.id) &&
    typeof value.title === "string" &&
    !!value.title.trim() &&
    typeof value.company === "string" &&
    (value.department == null || typeof value.department === "string") &&
    positive(value.openings)
  );
}
export async function readJobs(id, signal) {
  const res = await fetch(id ? `${jobs}/${id}` : jobs, {
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
  });
  if (!res.ok) throw new CareerError(res.status);
  const value = await res.json();
  if (id) {
    if (
      !jobValid(value) ||
      value.id !== id ||
      typeof value.description !== "string" ||
      typeof value.requirements !== "string"
    )
      throw new CareerError(502);
  } else if (!Array.isArray(value?.jobs) || !value.jobs.every(jobValid))
    throw new CareerError(502);
  return id
    ? {
        ...value,
        applicationsConfigured:
          res.headers.get("X-Careers-Applications") === "configured",
      }
    : value.jobs;
}
export async function pdfUpload(file) {
  if (file.size > maxPdf) throw new CareerError(413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const text = new TextDecoder("latin1");
  let end = bytes.length;
  while (end && [9, 10, 11, 12, 13, 32].includes(bytes[end - 1])) end--;
  if (
    text.decode(bytes.subarray(0, 5)) !== "%PDF-" ||
    text.decode(bytes.subarray(Math.max(0, end - 5), end)) !== "%%EOF"
  )
    throw new CareerError(415);
  const parts = [];
  for (let i = 0; i < bytes.length; i += 16384)
    parts.push(String.fromCharCode(...bytes.subarray(i, i + 16384)));
  return { filename: "CV.pdf", content: btoa(parts.join("")) };
}
// Only a payload fingerprint and a random delivery reference survive a reload.
const references = new Map();
export async function prepareApplication(id, fields) {
  const body = JSON.stringify(fields);
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${id}\n${body}`),
  );
  const slot =
    "erpforall.careers." +
    Array.from(new Uint8Array(bytes), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join("");
  let key = references.get(slot);
  try {
    key ??= sessionStorage.getItem(slot);
  } catch {
    /* Restricted browsing. */
  }
  if (!key) key = crypto.randomUUID();
  references.set(slot, key);
  try {
    sessionStorage.setItem(slot, key);
  } catch {
    /* Keep in memory. */
  }
  return { body, key };
}
export async function sendApplication(id, { body, key }) {
  const res = await fetch(`${jobs}/${id}/applications`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": key },
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
    body,
  });
  if (!res.ok) throw new CareerError(res.status);
  if ((await res.json())?.accepted !== true) throw new CareerError(502);
}
