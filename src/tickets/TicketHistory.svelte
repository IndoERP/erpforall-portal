<script>
  import { onDestroy, tick } from "svelte";
  import { earlierEvents, eventNames, positiveId, PortalError, ticketFile, timestamp } from "./api.js";
  let { ticket, onDenied } = $props();
  let older = $state([]);
  let after = $state(null);
  let cursor = $derived(after ?? ticket.before_event ?? 0);
  let loaded = $derived([...(ticket.events || []), ...older].reverse());
  const visited = new Set();
  let pending = $state("");
  let problem = $state("");
  let active = true;
  onDestroy(() => { active = false; });
  const localized = {
    "Ticket received.": "Tiket diterima.",
    "Support is working on your ticket.": "Tim dukungan sedang menangani tiket Anda.",
    "Support is waiting for your reply.": "Tim dukungan menunggu balasan Anda.",
    "Ticket resolved.": "Tiket diselesaikan.",
  };
  function report(error) {
    if (active && !onDenied?.(error)) problem = error.message;
  }
  async function previous() {
    if (pending || !positiveId(cursor)) return;
    const from = cursor;
    pending = "history";
    problem = "";
    try {
      const result = await earlierEvents(ticket.id, from);
      if (!active) return;
      // ERP orders by (event time, id), so cursors can increase for imported conversations.
      if (result.before_event && (result.before_event === from || visited.has(result.before_event))) throw new PortalError(502);
      const ids = new Set(loaded.map(e => e.id));
      const fresh = result.events.filter(e => { if (ids.has(e.id)) return false; ids.add(e.id); return true; });
      if (result.before_event && !fresh.length) throw new PortalError(502);
      visited.add(from);
      older = [...older, ...fresh];
      after = result.before_event;
      if (fresh.length) {
        await tick();
        if (active) document.getElementById("update-" + fresh.at(-1).id)?.focus();
      }
    } catch (error) { report(error); }
    finally { if (active) pending = ""; }
  }
  async function download(file) {
    if (pending) return;
    pending = "file-" + file.id;
    problem = "";
    try {
      const blob = await ticketFile(ticket.id, file.id);
      if (!active) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = file.name;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { report(error); }
    finally { if (active) pending = ""; }
  }
</script>
<section class="support-history">
  <h3>Riwayat percakapan</h3>
  {#if problem}<p class="error" role="alert">{problem}</p>{/if}
  {#if positiveId(cursor)}
    <nav aria-label="Halaman riwayat tiket"><button class="btn secondary" disabled={!!pending} onclick={previous}>
      {pending === "history" ? "Memuat riwayat…" : "Muat pembaruan sebelumnya"}
    </button></nav>
  {/if}
  {#if loaded.length}
    <ol class="timeline">
      {#each loaded as event (event.id)}
        <li class="event" id={"update-" + event.id} tabindex="-1">
          <strong>{event.author || eventNames[event.kind] || "Pembaruan"}</strong>
          {#if timestamp(event.at)}<span class="stamp">{timestamp(event.at)}</span>{/if}
          {#if event.body}<p class="record-text">{event.kind === "status" ? localized[event.body] || event.body : event.body}</p>{/if}
          {#if event.reference}<p class="ref">{event.reference}</p>{/if}
          {#if event.files?.length}
            <ul class="support-files" aria-label="Lampiran pembaruan">
              {#each event.files as file}
                {#if file.name && positiveId(file.attachment_id)}
                  <li><a class="support-download" href={"/erp/content/" + file.attachment_id + "?download=true"} download>{file.name}</a></li>
                {:else if file.name && file.attachment_id == null && positiveId(file.id)}
                  <li><button type="button" class="support-download" disabled={!!pending} onclick={() => download(file)}>
                    {file.name}{pending === "file-" + file.id ? " · Mengunduh…" : ""}
                  </button></li>
                {/if}
              {/each}
            </ul>
          {/if}
        </li>
      {/each}
    </ol>
  {:else}<p class="muted">Belum ada pembaruan.</p>{/if}
</section>
