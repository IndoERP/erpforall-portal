<script>
  import { onMount, tick } from "svelte";
  import TicketDetail from "./TicketDetail.svelte";
  import TicketWorkspace from "./TicketWorkspace.svelte";
  import {
    detail,
    list,
    PortalError,
    submit,
    textFits,
  } from "./api.js";

  let { onready } = $props();
  let login = $state("/erp/login?redirect=%2Fportal%2Ftiket%2F");
  function loginFor(url) {
    const id = url.searchParams.get("id");
    const query = /^[1-9]\d*$/.test(id || "") && Number.isSafeInteger(Number(id)) ? "?id=" + id
      : url.searchParams.get("baru") === "1" ? "?baru=1" : "";
    return "/erp/login?redirect=" + encodeURIComponent("/portal/tiket/" + query);
  }
  let page = $state("loading");
  let rows = $state([]);
  let teams = $state([]);
  let selected = $state(null);
  let cursor = $state(0);
  let pending = $state("");
  let busy = $derived(Boolean(pending));
  let replying = $state(0);
  let opening = $state(null);
  let readVersion = 0;
  let returnRow = 0;
  let progress = $state("");
  const progressText = {
    list: "Memuat daftar tiket…", detail: "Memuat detail tiket…", more: "Memuat tiket berikutnya…",
    create: "Mengirim tiket…", reply: "Mengirim balasan…", reopen: "Membuka kembali tiket…", rate: "Menyimpan penilaian…",
    form: "Membuka formulir tiket…", load: "Memuat tiket…",
  };
  $effect(() => {
    const op = pending;
    const row = opening;
    progress = "";
    if (!op) return;
    const timer = setTimeout(() => {
      if (pending === op && opening === row) progress = op;
    }, 220);
    return () => clearTimeout(timer);
  });

  function plainClick(event) {
    return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
  }
  function focusPage() {
    const id = page === "detail" ? "ticket-title" : page === "create" ? "ticket-create-title"
      : page === "list" ? "ticket-row-" + returnRow : page === "failed" ? "ticket-retry" : "ticket-access-title";
    const target = document.getElementById(id) || document.getElementById("ticket-list-title");
    if (!target) return;
    target.focus({ preventScroll: true });
    const bounds = target.getBoundingClientRect();
    if (bounds.top < 0 || bounds.bottom > window.innerHeight)
      target.scrollIntoView({block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
  }
  function follow(event) {
    if (!plainClick(event)) return;
    event.preventDefault();
    if (busy) return;
    const url = new URL(event.currentTarget.href);
    history.pushState(history.state, "", url.pathname + url.search);
    load(true);
  }
  let error = $state("");
  let notice = $state("");
  let team = $state("");
  let subject = $state("");
  let description = $state("");
  let uncertain = $state(null);

  function clearDraft() {
    subject = "";
    description = "";
    team = "";
    uncertain = null;
  }
  function clearPrivate() {
    clearDraft();
    rows = [];
    teams = [];
    selected = null;
    returnRow = 0;
  }
  function denied(e, returnUrl = new URL(location.href)) {
    if (e.status !== 401 && e.status !== 403) return false;
    const wasOpen = page !== "loading";
    login = loginFor(returnUrl);
    clearPrivate();
    error = "";
    notice = "";
    page = e.status === 401 ? "login" : "forbidden";
    if (wasOpen) tick().then(focusPage);
    return true;
  }
  async function load(moveFocus = false) {
    const version = ++readVersion;
    opening = null;
    error = "";
    notice = "";
    const url = new URL(location.href);
    const id = url.searchParams.get("id");
    pending = page === "loading" || page === "failed" ? "load"
      : id ? "detail" : url.searchParams.get("baru") === "1" ? "form" : "list";
    try {
      if (id !== null) {
        if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)))
          throw new PortalError(404);
        const received = await detail(Number(id));
        if (version !== readVersion) return;
        if (!Number.isSafeInteger(received?.id) || received.id !== Number(id))
          throw new PortalError(502);
        if (page !== "detail" || selected?.id !== received.id) clearDraft();
        selected = received;
        page = "detail";
      } else {
        const result = await list(0);
        if (version !== readVersion) return;
        if (!Array.isArray(result?.tickets) || !Array.isArray(result.teams))
          throw new PortalError(502);
        rows = result.tickets;
        teams = result.teams;
        cursor = result.before_id;
        const next = url.searchParams.get("baru") === "1" && teams.length ? "create" : "list";
        if (page !== next) clearDraft();
        page = next;
      }
    } catch (e) {
      if (version !== readVersion) return;
      if (!denied(e)) {
        error = e.message;
        page = "failed";
      }
    } finally {
      if (version === readVersion) {
        pending = "";
        await tick();
        if (version === readVersion) {
          onready?.();
          if (moveFocus) focusPage();
        }
      }
    }
  }
  async function openRow(event, id) {
    if (!plainClick(event)) return;
    event.preventDefault();
    if ((busy && pending !== "detail") || opening === id) return;
    const version = ++readVersion;
    opening = id;
    pending = "detail";
    error = "";
    notice = "";
    try {
      const record = await detail(id);
      if (version !== readVersion) return;
      if (record?.id !== id) throw new PortalError(502);
      history.pushState(history.state, "", "/portal/tiket/?id=" + id);
      selected = record;
      returnRow = id;
      page = "detail";
      await tick();
      if (version === readVersion) focusPage();
    } catch (e) {
      if (version === readVersion && !denied(e, new URL("/portal/tiket/?id=" + id, location.origin))) error = e.message;
    } finally {
      if (version === readVersion) {
        opening = null;
        pending = "";
      }
    }
  }
  onMount(() => {
    load();
    const onHistory = () => load(true);
    window.addEventListener("popstate", onHistory);
    return () => {
      readVersion++;
      window.removeEventListener("popstate", onHistory);
    };
  });
  async function nextPage() {
    if (busy || !Number.isSafeInteger(cursor) || cursor <= 0) return;
    const version = readVersion;
    pending = "more";
    error = "";
    notice = "";
    try {
      const result = await list(cursor);
      if (version !== readVersion) return;
      if (
        !Array.isArray(result?.tickets) ||
        !Number.isSafeInteger(result.before_id) ||
        (result.before_id !== 0 && result.before_id >= cursor)
      )
        throw new PortalError(502);
      const ids = new Set(rows.map((row) => row.id));
      rows = [...rows, ...result.tickets.filter((row) => !ids.has(row.id))];
      cursor = result.before_id;
      notice = "Daftar tiket diperbarui.";
    } catch (e) {
      if (version === readVersion && !denied(e)) error = e.message;
    } finally {
      if (version === readVersion) pending = "";
    }
  }
  async function act(op, payload) {
    if (busy) return;
    const version = readVersion;
    pending = op;
    error = "";
    notice = "";
    try {
      const updated = await submit(op, payload);
      if (version !== readVersion) return false;
      if (op !== "create" && updated.id !== selected?.id)
        throw new PortalError(502);
      selected = updated;
      page = "detail";
      if (op === "reply") replying++;
      uncertain = null;
      history.replaceState(
        history.state,
        "",
        "/portal/tiket/?id=" + updated.id,
      );
      const messages = {
        create: "Tiket berhasil dibuat.",
        reply: "Balasan sudah terkirim.",
        reopen: "Tiket dibuka kembali.",
        rate: "Penilaian tersimpan.",
      };
      notice = messages[op];
      subject = "";
      description = "";
      if (op === "create") {
        await tick();
        if (version === readVersion) focusPage();
      }
      return true;
    } catch (e) {
      if (version !== readVersion || denied(e)) return false;
      if (!e.status || e.status >= 500 || e.status === 429) {
        uncertain = { op, payload };
        error =
          "Pengiriman belum terkonfirmasi. Coba lagi dengan referensi yang sama.";
      } else {
        uncertain = null;
        error = e.message || "Periksa kembali permintaan Anda.";
      }
      return false;
    } finally {
      if (version === readVersion) pending = "";
    }
  }
  function create(e) {
    e.preventDefault();
    const id = Number(team);
    if (
      !teams.some((row) => row.id === id) ||
      !textFits(subject, 255) ||
      !textFits(description, 65536)
    ) {
      error =
        "Pilih tim dan isi judul (maksimal 255 byte) serta pesan (maksimal 64 KiB).";
      return;
    }
    return act("create", {
      team_id: id,
      subject: subject.trim(),
      body: description.trim(),
    });
  }
</script>

<div class="ticket-sr-only" role="status" aria-atomic="true">{progressText[progress] || ""}</div>
<div class="workspace" aria-busy={busy}>
  {#if error}<div class="error" role="alert">
      {error}
      {#if uncertain}<button
          class="text-btn"
          disabled={busy}
          onclick={() => act(uncertain.op, uncertain.payload)}
        >
          Ulangi pengiriman
        </button>{/if}
    </div>{/if}
  {#if notice}<p class="notice" role="status">{notice}</p>{/if}
  {#if page === "login"}
    <section class="panel">
      <h2 id="ticket-access-title" tabindex="-1">Masuk untuk melihat tiket</h2>
      <p>
        Gunakan akun portal pelanggan yang terhubung dengan perusahaan Anda.
      </p>
      <a class="button" href={login}>Masuk ke ERP</a>
    </section>
  {:else if page === "forbidden"}
    <section class="panel">
      <h2 id="ticket-access-title" tabindex="-1">Akses tiket tidak tersedia</h2>
      <p>Tiket ini hanya tersedia untuk kontak pelanggan yang berwenang.</p>
      <div class="row-actions">
        <a class="btn secondary" href="/portal/tiket/">Daftar tiket</a><a
          class="text-btn"
          href="/erp"
        >
          Buka akun ERP
        </a>
      </div>
    </section>
  {:else if page === "failed"}
    <div class="panel row-actions">
      <button id="ticket-retry" class="btn" disabled={busy} onclick={() => load(true)} class:ticket-working={progress === "load"}>{progress === "load" ? "Memuat tiket…" : "Coba lagi"}</button><a
        class="text-btn"
        href="/portal/tiket/"
      >
        Daftar tiket
      </a>
    </div>
  {:else if page === "create"}
    <a class="back" href="/portal/tiket/" onclick={follow}>← Daftar tiket{#if progress === "list"} <span class="ticket-inline-progress">Memuat daftar…</span>{/if}</a>
    <section class="panel">
      <h2 id="ticket-create-title" tabindex="-1">Buat tiket</h2>
      <p>Pilih tim yang akan menerima permintaan Anda.</p>
      <form class="fields" onsubmit={create}>
        <label>
          Tim dukungan<select
            required
            bind:value={team}
            disabled={busy || !!uncertain}
          >
            <option disabled value="">
              Pilih tim
            </option>{#each teams as t (t.id)}<option value={String(t.id)}>
                {t.name}
              </option>{/each}
          </select>
        </label>
        <label>
          Judul<input
            required
            maxlength="255"
            bind:value={subject}
            disabled={busy || !!uncertain}
          />
        </label>
        <label>
          Pesan<textarea
            required
            rows="5"
            maxlength="65536"
            bind:value={description}
            disabled={busy || !!uncertain}></textarea>
        </label>
        <div class="row-actions">
          <button class="btn" class:ticket-working={progress === "create"} disabled={busy || !!uncertain}>
            {progress === "create" ? "Mengirim tiket…" : "Kirim tiket"}
          </button>
        </div>
      </form>
    </section>
  {:else if page === "detail" && selected}
    <a class="back" href="/portal/tiket/" onclick={follow}>← Daftar tiket{#if progress === "list"} <span class="ticket-inline-progress">Memuat daftar…</span>{/if}</a>
    {#key selected.id}<TicketDetail
        ticket={selected}
        pending={progress}
        {replying}
        {act}
        onDenied={denied}
        disabled={busy || !!uncertain}
      />{/key}
  {:else if page === "list"}
    <TicketWorkspace {rows} {teams} {cursor} {busy} {pending} {progress} {opening} {openRow} {nextPage} {follow} />
  {/if}
</div>
