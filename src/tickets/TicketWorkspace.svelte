<script>
  import { statusNames } from "./api.js";

  let { rows, teams, cursor, busy, progress, opening, follow, openRow, nextPage } = $props();
  let search = $state("");
  let state = $state("");
  let order = $state("newest");
  const collator = new Intl.Collator("id", { sensitivity: "base", numeric: true });
  const normalize = (v) => String(v ?? "").normalize("NFKC").toLocaleLowerCase("id").trim();
  let waiting = $derived(rows.filter((row) => row.state === "waiting").length);
  let resolved = $derived(rows.filter((row) => row.state === "resolved").length);
  let visible = $derived.by(() => {
    const query = normalize(search);
    const found = rows.filter((row) =>
      (!state || row.state === state) &&
      (!query || [row.reference, row.name, "#" + row.id].some(value => normalize(value).includes(query)))
    );
    return found.sort((a, b) => {
      if (order === "subject") return collator.compare(a.name, b.name) || b.id - a.id;
      return order === "oldest" ? a.id - b.id : b.id - a.id;
    });
  });
  function resetFilters() {
    search = "";
    state = "";
  }
</script>

<section class="panel support-workspace" aria-labelledby="ticket-list-title">
  <div class="toolbar">
    <h2 id="ticket-list-title" tabindex="-1">Tiket saya</h2>
    {#if teams.length}<a class="btn" href="/portal/tiket/?baru=1" onclick={follow} class:ticket-working={progress === "form"}>{progress === "form" ? "Membuka formulir…" : "+ Buat tiket"}</a>{/if}
  </div>
  {#if rows.length}
    <dl class="support-counts" aria-label="Ringkasan tiket yang sudah dimuat">
      <div><dt>Tiket dimuat</dt><dd>{rows.length}</dd></div>
      <div><dt>Menunggu balasan</dt><dd>{waiting}</dd></div>
      <div><dt>Selesai</dt><dd>{resolved}</dd></div>
    </dl>
    <div class="support-filters">
      <label>Cari tiket<input type="search" bind:value={search} placeholder="Nomor atau subjek tiket" /></label>
      <label>Status tiket<select bind:value={state}>
        <option value="">Semua status</option>
        {#each Object.entries(statusNames) as [key, name]}<option value={key}>{name}</option>{/each}
      </select></label>
      <label>Urutkan<select bind:value={order}>
        <option value="newest">Terbaru</option><option value="oldest">Terlama</option>
        <option value="subject">Subjek A–Z</option>
      </select></label>
    </div>
    <p class="support-results" role="status">{visible.length} dari {rows.length} tiket yang dimuat{cursor > 0 ? " · Masih ada tiket sebelumnya." : "."}</p>
    {#if visible.length}
      <ul class="ticket-list">
        {#each visible as row (row.id)}
          <li><a id={"ticket-row-" + row.id} class="ticket-row" class:opening-ticket={progress === "detail" && opening === row.id} href={"/portal/tiket/?id=" + row.id} onclick={(event) => openRow(event, row.id)}>
            <span><span class="ref">{row.reference || "Tiket #" + row.id}</span><strong>{row.name}</strong>{#if progress === "detail" && opening === row.id}<span class="ticket-inline-progress" aria-hidden="true">Memuat detail…</span>{/if}</span>
            <span class={"badge " + row.state}>{statusNames[row.state] || "Status belum tersedia"}</span>
          </a></li>
        {/each}
      </ul>
    {:else}
      <div class="support-empty"><p>Tidak ada tiket yang cocok pada daftar yang sudah dimuat.</p>
        <button class="btn secondary" onclick={resetFilters}>Hapus filter</button></div>
    {/if}
  {:else}
    <p>Belum ada tiket yang dapat Anda lihat.</p>
  {/if}
  {#if cursor > 0}<button class="btn secondary load" class:ticket-working={progress === "more"} disabled={busy} onclick={nextPage}>
    {progress === "more" ? "Memuat tiket berikutnya…" : "Muat tiket berikutnya"}
  </button>{/if}
  {#if !teams.length}<p class="help-note">Belum ada tim dukungan yang menerima tiket baru melalui akun ini.</p>{/if}
</section>
