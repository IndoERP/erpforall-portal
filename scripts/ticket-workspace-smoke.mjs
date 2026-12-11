import assert from "node:assert/strict";

export async function ticketWorkspaceSmoke(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 1040, height: 850 }, acceptDownloads: true });
  const rows = [
    { id: 82, reference: "CASE-0082", name: "Penggantian perangkat", state: "open" },
    { id: 78, reference: "CASE-0078", name: "Akses layanan", state: "waiting" },
    { id: 65, reference: "CASE-0065", name: "Pemeriksaan berkala", state: "resolved" },
  ];
  let revoked = false;
  const record = {
    ...rows[1], active: true, can_reply: true, can_reopen: false, can_rate: false,
    actor: "customer", next_action: "Kirim hasil pemeriksaan.", next_update_at: "2026-01-02 03:15:00",
    events: [{ id: 61, kind: "agent", body: "Pembaruan sintetis", at: "2026-01-02 02:12:00",
      files: [{ id: 23, name: "petunjuk.txt" }, { id: 24, name: "arsip.txt", attachment_id: 33 }] }],
    before_event: 61,
  };
  const seen = { history: 0, file: 0, reply: 0 };
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.name));
  try {
    await page.route("**/portal/api/v1/tickets/*", async route => {
      const request = route.request();
      const operation = new URL(request.url()).pathname.split("/").pop();
      const body = request.postDataJSON(), headers = await request.allHeaders();
      assert.equal(request.method(), "POST");
      assert.equal(headers.origin, origin);
      assert.equal(headers.authorization, undefined);
      assert.equal(headers["x-erp-database"], undefined);
      if (operation !== "reply") assert.equal(headers["idempotency-key"], undefined);
      if (revoked) return route.fulfill({ status: 403, json: {} });
      switch (operation) {
        case "list":
          assert.ok(body.before_id === 0 || body.before_id === 78);
          return route.fulfill({ json: { teams: [], tickets: body.before_id ? rows.slice(2) : rows.slice(0, 2), before_id: body.before_id ? 0 : 78 } });
        case "detail":
          assert.deepEqual(body, { ticket_id: 78 });
          return route.fulfill({ json: record });
        case "history":
          seen.history++;
          assert.deepEqual(body, { ticket_id: 78, before_id: 61 });
          return route.fulfill({ json: { events: [{ id: 88, kind: "customer", body: "Percakapan awal", at: "2026-01-01 01:00:00" }], before_event: 0 } });
        case "file":
          seen.file++;
          assert.deepEqual(body, { ticket_id: 78, file_id: 23 });
          return route.fulfill({ json: Buffer.from("pub-fixture").toString("base64") });
        case "reply":
          seen.reply++;
          assert.deepEqual(body, { ticket_id: 78, body: "Hasil sintetis", filename: "hasil.txt", content: Buffer.from("fixture").toString("base64") });
          assert.match(headers["idempotency-key"], /^[0-9a-f-]{36}$/);
          return route.fulfill({ json: record });
        default: throw new Error("Unexpected support operation: " + operation);
      }
    });
    await page.goto(origin + "/portal/tiket/");
    const search = page.getByRole("searchbox", { name: "Cari tiket" });
    await search.waitFor();
    assert.equal(await page.getByRole("link", { name: /Buat tiket/ }).count(), 0);
    const workspace = page.getByRole("region", { name: "Tiket saya" });
    const results = workspace.getByRole("listitem");
    await search.fill("perangkat");
    await workspace.getByRole("link", { name: /CASE-0082/ }).waitFor();
    await workspace.getByText("1 dari 2 tiket yang dimuat", { exact: false }).waitFor();
    assert.equal(await results.count(), 1);
    await search.fill("case-0078");
    await workspace.getByRole("link", { name: /Akses layanan/ }).waitFor();
    assert.equal(await results.count(), 1);
    await workspace.getByRole("combobox", { name: "Status tiket", exact: true }).selectOption("resolved");
    await page.getByText("Tidak ada tiket yang cocok pada daftar yang sudah dimuat.").waitFor();
    await page.getByRole("button", { name: "Hapus filter" }).click();
    await page.getByRole("button", { name: "Muat tiket berikutnya" }).click();
    await page.getByText("3 dari 3 tiket yang dimuat.").waitFor();
    await workspace.getByRole("combobox", { name: "Urutkan", exact: true }).selectOption("subject");
    assert.match(await results.first().innerText(), /Akses layanan/);
    await workspace.getByRole("combobox", { name: "Urutkan", exact: true }).selectOption("oldest");
    assert.match(await results.first().innerText(), /Pemeriksaan berkala/);
    await page.getByRole("link", { name: /Akses layanan/ }).click();
    await page.getByText("Kirim hasil pemeriksaan.").waitFor();
    await page.getByText("Pihak yang perlu menindaklanjuti · Pelanggan").waitFor();
    assert.equal(await page.getByRole("button", { name: "Buka kembali tiket" }).count(), 0);
    await page.getByRole("button", { name: "Muat pembaruan sebelumnya" }).click();
    await page.getByText("Percakapan awal").waitFor();
    assert.match(await page.locator(".timeline li").first().innerText(), /Percakapan awal/);
    assert.equal(await page.getByRole("button", { name: "Muat pembaruan sebelumnya" }).count(), 0);
    assert.equal(await page.getByRole("link", { name: "arsip.txt" }).getAttribute("href"), "/erp/content/33?download=true");
    const saved = page.waitForEvent("download");
    await page.getByRole("button", { name: "petunjuk.txt" }).click();
    assert.equal((await saved).suggestedFilename(), "petunjuk.txt");
    await page.getByLabel("Balasan Anda").fill("Hasil sintetis");
    const upload = page.locator("input[type=file]");
    await upload.setInputFiles({ name: "terlalu-besar.txt", mimeType: "text/plain", buffer: Buffer.alloc(512 * 1024 + 1) });
    await page.getByRole("button", { name: "Kirim balasan" }).click();
    await page.getByText("Pilih berkas berukuran 1 byte hingga 512 KiB.").waitFor();
    assert.equal(seen.reply, 0);
    await upload.setInputFiles({ name: "hasil.txt", mimeType: "text/plain", buffer: Buffer.from("fixture") });
    await page.getByRole("button", { name: "Kirim balasan" }).click();
    await page.getByText("Balasan sudah terkirim.").waitFor();
    assert.deepEqual(seen, { history: 1, file: 1, reply: 1 });
    revoked = true;
    await page.getByRole("button", { name: "Muat pembaruan sebelumnya" }).click();
    await page.locator(".timeline").waitFor({ state: "detached" });
    assert.equal(await page.getByText("Pembaruan sintetis").count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
