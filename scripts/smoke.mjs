import { ticketWorkspaceSmoke } from "./ticket-workspace-smoke.mjs";
import { ticketWaitingSmoke } from "./ticket-waiting-smoke.mjs";
import assert from "node:assert/strict";
import { careerSmoke } from "./careers-smoke.mjs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { chromium } from "playwright-core";

// Serve only the local export. Every ticket operation below uses an in-memory fixture.
const root = resolve("out");
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  if (!path.startsWith("/portal/")) {
    res.writeHead(404).end();
    return;
  }
  const file = resolve(
    root,
    path.slice("/portal/".length) + (path.endsWith("/") ? "index.html" : ""),
  );
  if (!file.startsWith(root + sep)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const data = await readFile(file);
    res
      .writeHead(200, {
        "Content-Type": types[extname(file)] || "application/octet-stream",
      })
      .end(data);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome",
    headless: true,
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 970 },
  });
  const failures = [];
  page.on("pageerror", (error) => failures.push(error.name));
  let signedIn = false,
    attempt = 0;
  const calls = [];
  const record = {
    id: 12,
    reference: "UJI-12",
    name: "Permintaan sintetis",
    state: "open",
    description: "Pesan uji.",
    active: true,
    rating: 0,
    can_reply: true,
    can_rate: true,
    can_reopen: true,
    events: [],
  };
  await page.route("**/portal/api/v1/tickets/*", async (route) => {
    const req = route.request();
    const op = new URL(req.url()).pathname.split("/").pop();
    const headers = await req.allHeaders();
    assert.equal(req.method(), "POST");
    assert.equal(headers.origin, origin);
    assert.equal(headers["content-type"], "application/json");
    assert.equal(headers.authorization, undefined);
    assert.equal(headers["x-erp-database"], undefined);
    if (signedIn) assert.equal(headers.cookie, "session_id=fixture");
    const data = req.postDataJSON();
    const key = headers["idempotency-key"];
    const answer = (status, json) => route.fulfill({ status, json });
    if (!signedIn) return answer(401, {});
    if (op === "list") {
      calls.push(op);
      const tickets =
        data.before_id === 0
          ? [record]
          : [{ ...record, id: 8, name: "Tiket sebelumnya" }];
      return answer(200, {
        tickets,
        teams: [{ id: 9, name: "Tim uji" }],
        before_id: data.before_id === 0 ? 12 : 0,
      });
    }
    if (op === "detail") {
      calls.push(op);
      assert.equal(data.ticket_id, 12);
      return answer(200, record);
    }
    assert.match(key, /^[0-9a-f-]{36}$/);
    calls.push([op, key]);
    if (op === "create") {
      assert.deepEqual(data, {
        team_id: 9,
        subject: record.name,
        body: record.description,
      });
      if (attempt++ === 0) return answer(503, {});
    } else if (op === "reply") {
      assert.deepEqual(data, {
        ticket_id: 12,
        filename: "",
        content: "",
        body: "Pesan uji kedua.",
      });
      record.events = [
        { id: 1, kind: "customer", body: data.body, at: "2026-01-01 09:30:00" },
      ];
    } else if (op === "rate") {
      assert.equal(data.stars, 4);
      record.rating = 4;
    } else if (op === "reopen") {
      assert.equal(data.ticket_id, 12);
      record.state = "open";
    } else throw new Error("Unexpected operation");
    return answer(200, record);
  });
  await page.goto(origin + "/portal/");
  await page.getByRole("heading", { name: "Portal layanan" }).waitFor();
  if (process.env.PORTAL_SCREENSHOT)
    await page.screenshot({
      path: process.env.PORTAL_SCREENSHOT,
      fullPage: true,
    });
  await page.getByRole("link", { name: "Buka tiket saya" }).click();
  assert.equal(
    await page.getByRole("link", { name: "Masuk ke ERP" }).getAttribute("href"),
    "/erp/login?redirect=%2Fportal%2Ftiket%2F",
  );
  await page
    .context()
    .addCookies([
      { name: "session_id", value: "fixture", url: origin, httpOnly: true },
    ]);
  signedIn = true;
  await page.reload();
  await page.getByRole("button", { name: "Muat tiket berikutnya" }).click();
  await page.getByText("Tiket sebelumnya").waitFor();
  await page.getByRole("link", { name: "Buat tiket" }).click();
  await page.getByLabel("Tim dukungan").selectOption("9");
  await page.getByLabel("Judul").fill(record.name);
  await page.getByLabel("Pesan").fill(record.description);
  await page.getByRole("button", { name: "Kirim tiket" }).click();
  await page.getByRole("button", { name: "Ulangi pengiriman" }).click();
  await page.getByText("Tiket berhasil dibuat.").waitFor();
  const keys = calls.filter((c) => c[0] === "create");
  assert.equal(keys.length, 2);
  assert.equal(keys[0][1], keys[1][1]);
  await page.reload();
  await page.getByLabel("Balasan Anda").fill("Pesan uji kedua.");
  await page.getByRole("button", { name: "Kirim balasan" }).click();
  await page.getByText("Balasan sudah terkirim.").waitFor();
  record.state = "resolved";
  await page.reload();
  await page.getByRole("combobox").selectOption("4");
  await page.getByRole("button", { name: "Simpan nilai" }).click();
  await page.getByText("Penilaian tersimpan.").waitFor();
  await page.getByRole("button", { name: "Buka kembali tiket" }).click();
  await page.getByText("Tiket dibuka kembali.").waitFor();
  record.can_reply = false;
  await page.reload();
  await page.getByRole("heading", { name: "Riwayat percakapan" }).waitFor();
  assert.equal(await page.getByLabel("Balasan Anda").count(), 0);
  assert.equal(
    await page.getByRole("button", { name: "Simpan nilai" }).count(),
    0,
  );
  assert.deepEqual(
    new Set(calls.map((c) => (Array.isArray(c) ? c[0] : c))),
    new Set(["list", "detail", "create", "reply", "rate", "reopen"]),
  );
  await page.setViewportSize({ width: 375, height: 750 });
  for (const path of ["", "support/", "tiket/", "karier/", "onboarding/"]) {
    await page.goto(origin + "/portal/" + path);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      true,
    );
  }
  assert.equal(
    await page
      .getByRole("link", { name: "Masuk sebagai petugas HR" })
      .getAttribute("href"),
    "/erp",
  );
  await page.goto(origin + "/portal/support/");
  await page.getByRole("heading", {name: "Pusat dukungan"}).waitFor();
  await page.getByRole("searchbox").fill("Menunggu");
  await page.getByText("Apa arti status Menunggu balasan?").click();
  await page.getByText(/Tim dukungan menunggu tanggapan pelanggan/).waitFor();
  assert.equal(await page.getByRole("link", {name: "Buat tiket"}).getAttribute("href"), "/portal/tiket/?baru=1");
  assert.equal(await page.getByRole("link", {name: "Lihat tiket saya"}).getAttribute("href"), "/portal/tiket/");
  await careerSmoke(page, origin);
  await ticketWaitingSmoke(browser, origin);
  await ticketWorkspaceSmoke(browser, origin);
  assert.deepEqual(failures, []);
  console.log(
    "Lulus: lima halaman, delapan operasi tiket, pencarian dan lamaran sintetis dengan CV, pengulangan satu UUID, akses akun dan layar 375 px.",
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
