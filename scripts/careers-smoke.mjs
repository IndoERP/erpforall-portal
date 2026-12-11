import assert from "node:assert/strict";

// Browser-only fixture. No request goes to a live career service.
export async function careerSmoke(page, origin) {
  const jobs = [
    {
      id: 71,
      title: "Analis Uji",
      company: "Perusahaan Uji",
      department: "",
      openings: 2,
    },
    {
      id: 72,
      title: "Penulis Uji",
      company: "Perusahaan Uji",
      department: "Dokumentasi",
      openings: 1,
    },
  ];
  let list = 0,
    attempts = 0,
    slowDetail;
  const [firstRead, secondRead, post] = Array.from({ length: 3 }, () =>
    Promise.withResolvers(),
  );
  let configured = false;
  const calls = [];
  await page.route(
    (url) =>
      url.origin === origin &&
      /^\/portal\/api\/v1\/careers\/jobs(?:\/|$)/.test(url.pathname),
    async (route) => {
      const req = route.request(),
        path = new URL(req.url()).pathname;
      const headers = await req.allHeaders();
      assert.equal(headers.authorization, undefined);
      assert.equal(headers.cookie, undefined);
      const reply = (status, json) =>
        route.fulfill({
          status,
          json,
          headers: {
            "X-Careers-Applications": configured ? "configured" : "unavailable",
          },
        });
      if (path.endsWith("/applications")) {
        assert.equal(req.method(), "POST");
        assert.equal(headers.origin, origin);
        const key = headers["idempotency-key"];
        assert.match(key, /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/);
        const data = req.postDataJSON();
        assert.deepEqual(data, {
          name: "Pelamar Sintetis",
          email: "pelamar@example.invalid",
          cv: {
            filename: "CV.pdf",
            content: Buffer.from("%PDF-1.7\nfixture\n%%EOF\n").toString(
              "base64",
            ),
          },
        });
        calls.push(key);
        if (++attempts === 1) {
          await post.promise;
          return reply(503, {});
        }
        return reply(200, { accepted: true });
      }
      assert.equal(req.method(), "GET");
      if (path.endsWith("/jobs")) {
        list++;
        if (list === 1) await firstRead.promise;
        else if (list === 2) {
          await secondRead.promise;
          return reply(503, {});
        }
        return reply(200, { jobs });
      }
      const id = Number(path.split("/").pop());
      const job = jobs.find((row) => row.id === id);
      if (!job) return reply(404, {});
      if (id === 72 && slowDetail) await slowDetail;
      return reply(200, {
        ...job,
        description: id === 71 ? "Teks <b>aman</b>" : "",
        requirements: "",
      });
    },
  );
  await page.goto(origin + "/portal/karier/");
  await page.getByRole("status").filter({ hasText: "Memuat daftar" }).waitFor();
  firstRead.resolve();
  const first = page.getByRole("link", { name: /Analis Uji/ });
  await first.waitFor();
  await page.getByLabel("Cari lowongan").fill("dokumentasi");
  assert.equal(await first.count(), 0);
  await page.getByText("1 lowongan ditemukan").waitFor();
  await page.getByLabel("Cari lowongan").fill("");
  const refreshing = page.waitForRequest((req) =>
    req.url().endsWith("/careers/jobs"),
  );
  await page.getByRole("button", { name: "Perbarui daftar" }).click();
  await refreshing;
  await first.waitFor();
  const busy = page
    .getByRole("status")
    .filter({ hasText: "Memperbarui daftar" });
  await busy.waitFor();
  secondRead.resolve();
  await page
    .getByRole("alert")
    .filter({ hasText: "belum dapat dimuat" })
    .waitFor();
  await first.waitFor();
  await page.getByRole("button", { name: "Coba lagi" }).click();
  await page
    .getByRole("alert")
    .filter({ hasText: "belum dapat dimuat" })
    .waitFor({ state: "detached" });
  let finish;
  slowDetail = new Promise((resolve) => {
    finish = resolve;
  });
  await page.getByRole("link", { name: /Penulis Uji/ }).click();
  await page.getByText("Memuat detail lowongan…", { exact: true }).waitFor();
  await first.click();
  await page
    .getByRole("heading", { name: "Analis Uji", exact: true })
    .waitFor();
  finish();
  slowDetail = null;
  await page.getByText("Teks <b>aman</b>", { exact: true }).waitFor();
  assert.equal(
    await page.getByRole("heading", { name: "Persyaratan" }).count(),
    0,
  );
  assert.equal(await page.locator(":focus").textContent(), "Analis Uji");
  assert.equal(await page.locator('a[href^="http"]').count(), 0);
  await page
    .getByRole("heading", { name: "Lamaran online belum tersedia" })
    .waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Kirim lamaran" }).count(),
    0,
  );
  assert.equal(
    await page.getByRole("link", { name: "Ke formulir lamaran" }).count(),
    0,
  );
  configured = true;
  await page.getByRole("button", { name: "Periksa kembali" }).click();
  await page.getByLabel("Nama lengkap").fill("Pelamar Sintetis");
  await page.getByLabel("Alamat email").fill("pelamar@example.invalid");
  const cv = page.getByLabel("CV (opsional)");
  await cv.setInputFiles({
    name: "invalid.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("not a PDF"),
  });
  await page.getByRole("button", { name: "Kirim lamaran" }).click();
  await page
    .getByRole("alert")
    .filter({ hasText: "Gunakan berkas PDF" })
    .waitFor();
  assert.equal(attempts, 0);
  await cv.setInputFiles({
    name: "sample.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7\nfixture\n%%EOF\n"),
  });
  const sent = page.waitForRequest((req) =>
    req.url().endsWith("/applications"),
  );
  await page.getByRole("button", { name: "Kirim lamaran" }).click();
  await sent;
  await page.getByRole("button", { name: "Sedang mengirim…" }).waitFor();
  assert.equal(
    await page.getByLabel("Nama lengkap").inputValue(),
    "Pelamar Sintetis",
  );
  post.resolve();
  await page
    .getByRole("alert")
    .filter({ hasText: "belum terkonfirmasi" })
    .waitFor();
  assert.equal(
    await page.getByLabel("Alamat email").inputValue(),
    "pelamar@example.invalid",
  );
  await page.getByRole("button", { name: "Ulangi pengiriman" }).click();
  await page.getByRole("heading", { name: "Lamaran telah diterima" }).waitFor();
  assert.equal(attempts, 2);
  assert.equal(calls[0], calls[1]);
  const storage = await page.evaluate(() =>
    JSON.stringify(Object.entries(sessionStorage)),
  );
  for (const secret of [
    "Pelamar",
    "@example",
    "JVBER",
    "sample.pdf",
    "fixture",
  ])
    assert.ok(!storage.includes(secret));
  await page.goto(origin + "/portal/karier/?id=999");
  await page
    .getByRole("heading", { name: "Lowongan tidak tersedia" })
    .waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Kirim lamaran" }).count(),
    0,
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
}
