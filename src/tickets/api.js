const base = "/portal/api/v1/tickets/";
const writeOps = new Set(["create", "reply", "reopen", "rate"]);
const labels = {
  400: "Periksa isian lalu kirim kembali.",
  401: "Masuk dengan akun portal pelanggan untuk membuka tiket.",
  403: "Akun ini tidak mempunyai akses untuk tindakan tersebut.",
  404: "Tiket atau layanan yang diminta tidak tersedia.",
  409: "Ada perubahan pada permintaan ini. Periksa tiket sebelum melanjutkan.",
  422: "Isian belum dapat diproses. Periksa kembali data tiket.",
  429: "Terlalu banyak permintaan. Coba lagi sebentar.",
};
export class PortalError extends Error {
  constructor(status) {
    super(
      labels[status] || "Layanan belum dapat dihubungi. Silakan coba lagi.",
    );
    this.status = status;
  }
}
async function post(operation, payload, key) {
  const headers = { "Content-Type": "application/json" };
  if (key) headers["Idempotency-Key"] = key;
  let response;
  try {
    response = await fetch(base + operation, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(25000),
    });
  } catch {
    throw new PortalError(0);
  }
  if (!response.ok) throw new PortalError(response.status);
  try {
    return await response.json();
  } catch {
    throw new PortalError(502);
  }
}
export const list = (cursor) => post("list", { before_id: cursor });
export const detail = (id) => post("detail", { ticket_id: id });

const inMemory = new Map();
async function receipt(operation, payload) {
  const data = new TextEncoder().encode(JSON.stringify([operation, payload]));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  const slot =
    "erpforall.portal.receipt." +
    Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
  let key = inMemory.get(slot);
  try {
    key ??= sessionStorage.getItem(slot);
  } catch {
    /* Storage can be disabled. */
  }
  key ||= crypto.randomUUID();
  inMemory.set(slot, key);
  try {
    sessionStorage.setItem(slot, key);
  } catch {
    /* Keep the in-memory receipt. */
  }
  return { slot, key };
}
export async function submit(operation, payload) {
  if (!writeOps.has(operation)) throw new PortalError(400);
  const { slot, key } = await receipt(operation, payload);
  const value = await post(operation, payload, key);
  if (!Number.isSafeInteger(value?.id) || value.id <= 0)
    throw new PortalError(502);
  inMemory.delete(slot);
  try {
    sessionStorage.removeItem(slot);
  } catch {
    /* No persistent copy. */
  }
  return value;
}
export const statusNames = {
  new: "Baru",
  open: "Diproses",
  waiting: "Menunggu balasan",
  resolved: "Selesai",
};
export const eventNames = {
  status: "Status tiket",
  agent: "Tim dukungan",
  customer: "Pelanggan",
  promise: "Jadwal tindak lanjut",
  correspondence: "Korespondensi",
};
const dates = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});
export function timestamp(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value)
  )
    return "";
  const now = new Date(value.replace(" ", "T") + "Z");
  return Number.isNaN(now.getTime()) ? "" : dates.format(now) + " WIB";
}
export function textFits(value, limit) {
  return (
    !!value.trim() &&
    !value.includes("\0") &&
    new TextEncoder().encode(value.trim()).length <= limit
  );
}

export const positiveId = (value) => Number.isSafeInteger(value) && value > 0;

export async function earlierEvents(ticket, cursor) {
  if (!positiveId(ticket) || !positiveId(cursor)) throw new PortalError(400);
  const result = await post("history", { ticket_id: ticket, before_id: cursor });
  if (!Array.isArray(result?.events) || !result.events.every(e => positiveId(e?.id)) ||
      !(result.before_event === 0 || positiveId(result.before_event)) ||
      (result.before_event && result.before_event !== result.events.at(-1)?.id)) throw new PortalError(502);
  return result;
}

const fileLimit = 512 * 1024;
export async function replyAttachment(file) {
  if (!file) return { filename: "", content: "" };
  if (!textFits(file.name, 255) || /[\\/\p{Cc}]/u.test(file.name)) {
    throw new Error("Gunakan nama berkas biasa hingga 255 byte.");
  }
  if (file.size < 1 || file.size > fileLimit) throw new Error("Pilih berkas berukuran 1 byte hingga 512 KiB.");
  let bytes;
  try { bytes = new Uint8Array(await file.arrayBuffer()); }
  catch { throw new Error("Berkas belum dapat dibaca. Pilih kembali lampiran."); }
  let data = "";
  for (let i = 0; i < bytes.length; i += 8192) data += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return { filename: file.name.trim(), content: btoa(data) };
}

export async function ticketFile(ticket, file) {
  if (!positiveId(ticket) || !positiveId(file)) throw new PortalError(400);
  const content = await post("file", { ticket_id: ticket, file_id: file });
  if (typeof content !== "string" || !content || content.length > 4 * Math.ceil(fileLimit / 3)) throw new PortalError(502);
  try {
    const raw = atob(content);
    if (!raw.length || raw.length > fileLimit) throw new Error();
    return new Blob([Uint8Array.from(raw, char => char.charCodeAt(0))], { type: "application/octet-stream" });
  } catch { throw new PortalError(502); }
}
