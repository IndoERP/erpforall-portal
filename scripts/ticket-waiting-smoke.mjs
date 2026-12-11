import assert from "node:assert/strict";

export async function ticketWaitingSmoke(browser, origin) {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const record = { id: 19, name: "Permintaan uji", state: "open", active: true, can_reply: true, events: [] };
  let listRequest, detailRequest, replyRequest;
  const listReady = new Promise(resolve => { listRequest = resolve; });
  const detailReady = new Promise(resolve => { detailRequest = resolve; });
  const replyReady = new Promise(resolve => { replyRequest = resolve; });
  try {
    await page.route("**/portal/api/v1/tickets/*", route => {
      const op = new URL(route.request().url()).pathname.split("/").pop();
      if (op === "list") listRequest(route);
      else if (op === "detail") detailRequest(route);
      else if (op === "reply") replyRequest(route);
      else throw new Error("Unexpected ticket request");
    });
    let holdBundle;
    const bundleReady = new Promise(resolve => { holdBundle = resolve; });
    await page.route(/\/assets\/tickets-[A-Z0-9]{8}\.js$/, route => holdBundle(route));
    await page.goto(origin + "/portal/tiket/", { waitUntil: "commit" });
    const placeholder = page.locator("[data-ticket-placeholder]");
    await placeholder.waitFor();
    const firstPaint = await placeholder.elementHandle();
    const bundle = await bundleReady;
    await bundle.continue();
    const list = await listReady;
    assert.equal(await firstPaint.evaluate(el => el === document.querySelector("[data-ticket-placeholder]") && !el.hidden), true);
    assert.equal(await page.locator(".ghost-heading").evaluate(el => getComputedStyle(el).animationName), "none");
    await list.fulfill({ json: { tickets: [record], teams: [], before_id: 0 } });
    await placeholder.waitFor({state:"hidden"});
    await page.getByRole("link", { name: /Permintaan uji/ }).click();
    const detail = await detailReady;
    await page.getByText("Memuat detail…", { exact: true }).waitFor();
    assert.equal(await page.getByRole("heading", {name: "Tiket saya"}).isVisible(), true);
    await detail.fulfill({ json: record });
    await page.waitForFunction(() => document.activeElement?.id === "ticket-title");
    const draft = page.getByLabel("Balasan Anda");
    await draft.fill("Balasan sintetis");
    await page.getByRole("button", {name: "Kirim balasan"}).click();
    const reply = await replyReady;
    assert.equal(await draft.inputValue(), "Balasan sintetis");
    assert.equal(await page.getByRole("button", {name:"Mengirim balasan…"}).isDisabled(), true);
    await reply.fulfill({status:503, json:{}});
    await page.getByRole("button", {name:"Ulangi pengiriman"}).waitFor();
    assert.equal(await draft.inputValue(), "Balasan sintetis");
  } finally {
    await page.close();
  }
}
