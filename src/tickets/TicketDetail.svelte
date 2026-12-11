<script>
  import { onDestroy } from "svelte";
  import TicketHistory from "./TicketHistory.svelte";
  import { replyAttachment, statusNames, textFits, timestamp } from "./api.js";
  let { ticket, act, disabled, pending, replying, onDenied } = $props();
  let body = $state("");
  let stars = $state("");
  let attachment = $state();
  let preparing = $state(false);
  let active = true;
  onDestroy(() => { active = false; });
  function clearReply() {
    body = "";
    if (attachment) attachment.value = "";
  }
  // A confirmed retry may originate from the parent error banner.
  $effect(() => {
    if (replying > 0) clearReply();
  });
  let problem = $state("");
  async function reply(e) {
    e.preventDefault();
    if (disabled || preparing) return;
    if (!textFits(body, 65536)) {
      problem = "Isi balasan hingga 64 KiB.";
      return;
    }
    const message = body.trim();
    preparing = true;
    problem = "";
    try {
      const upload = await replyAttachment(attachment?.files?.[0]);
      if (active && !disabled && await act("reply", { ticket_id: ticket.id, body: message, ...upload })) clearReply();
    } catch (error) {
      if (active) problem = error.message;
    } finally { if (active) preparing = false; }
  }
  function rate(e) {
    e.preventDefault();
    const value = Number(stars);
    if (Number.isInteger(value) && value >= 1 && value <= 5)
      return act("rate", { ticket_id: ticket.id, stars: value });
  }
</script>

<article class="detail ticket-arrive">
  <div class="toolbar">
    <span class="ref">{ticket.reference || "Tiket #" + ticket.id}</span><span
      class={"badge " + ticket.state}
    >
      {statusNames[ticket.state] || "Tiket"}
    </span>
  </div>
  <h2 id="ticket-title" tabindex="-1">{ticket.name}</h2>
  {#if ticket.owner}<p class="meta">Penanggung jawab · {ticket.owner}</p>{/if}
  {#if ticket.description}<p class="record-text">{ticket.description}</p>{/if}
  {#if ticket.state !== "resolved" && (ticket.next_action || timestamp(ticket.next_update_at) || ticket.actor)}<section>
      <h3>Tindak lanjut</h3>
      {#if ticket.actor === "customer" || ticket.actor === "support"}
        <p>Pihak yang perlu menindaklanjuti · {ticket.actor === "customer" ? "Pelanggan" : "Tim dukungan"}</p>
      {/if}
      {#if ticket.next_action}<p class="record-text">
          {ticket.next_action}
        </p>{/if}{#if timestamp(ticket.next_update_at)}<p class="stamp">
          Pembaruan berikutnya · {timestamp(ticket.next_update_at)}
        </p>{/if}
    </section>{/if}
  {#if ticket.work_statement?.rows?.length}
    <section>
      <h3>Rincian pekerjaan yang dipublikasikan</h3>
      <div class="support-scroll">
        <table class="support-work"><thead><tr><th scope="col">Tanggal</th><th scope="col">Pelaksana</th><th scope="col">Pekerjaan</th><th scope="col">{ticket.work_statement.unit}</th></tr></thead>
          <tbody>{#each ticket.work_statement.rows as row}<tr><td>{row.date}</td><td>{row.worker}</td><td>{row.description}</td><td>{row.display_quantity}</td></tr>{/each}</tbody>
          {#if ticket.work_statement.display_total != null}<tfoot><tr><th scope="row" colspan="3">Total</th><td>{ticket.work_statement.display_total}</td></tr></tfoot>{/if}
        </table>
      </div>
    </section>
  {/if}
  {#if ticket.milestones?.length}
    <section><h3>Progres layanan</h3><ol class="timeline">
      {#each ticket.milestones as item}<li class="event">{#if item.reference}<strong>{item.reference}</strong>{/if}
        {#if timestamp(item.at)}<span class="stamp">{timestamp(item.at)}</span>{/if}
        <p class="record-text">{item.body || ""}</p>
      </li>{/each}
    </ol></section>
  {/if}
  {#key ticket}<TicketHistory {ticket} {onDenied} />{/key}
  {#if ticket.can_reply && ticket.active && ticket.state !== "resolved"}<section>
      <h3>Balas tiket</h3>
      {#if problem}<p class="error" role="alert">{problem}</p>{/if}
      <form class="fields" onsubmit={reply}>
        <label>
          Balasan Anda<textarea
            required
            rows="3"
            maxlength="65536"
            bind:value={body}
            disabled={disabled || preparing}></textarea>
        </label>
        <label>Lampiran balasan (opsional)
          <input type="file" bind:this={attachment} disabled={disabled || preparing} aria-describedby="attachment-limit" />
          <span id="attachment-limit" class="support-attachment-help">Satu berkas hingga 512 KiB.</span>
        </label>
        <div><button class="btn" class:ticket-working={pending === "reply"} disabled={disabled || preparing}>{pending === "reply" ? "Mengirim balasan…" : "Kirim balasan"}</button></div>
      </form>
    </section>{/if}
  {#if ticket.active && ticket.state === "resolved" && (ticket.can_rate || ticket.can_reopen)}
    <section class="stack">
      <h3>Tiket selesai</h3>
      {#if ticket.can_rate}<form class="rating" onsubmit={rate}>
          <label>
            {ticket.rating > 0
              ? "Ubah penilaian (" + ticket.rating + "/5)"
              : "Nilai layanan"}
            <select required bind:value={stars} {disabled}>
              <option value="" disabled>
                Pilih nilai
              </option>{#each [1, 2, 3, 4, 5] as n}<option value={String(n)}>
                  {n} / 5
                </option>{/each}
            </select>
          </label><button class="btn secondary" class:ticket-working={pending === "rate"} {disabled}>{pending === "rate" ? "Menyimpan nilai…" : "Simpan nilai"}</button>
        </form>{/if}
      {#if ticket.can_reopen}<div>
          <button
            class="btn secondary"
            class:ticket-working={pending === "reopen"}
            {disabled}
            onclick={() => act("reopen", { ticket_id: ticket.id })}
          >
            {pending === "reopen" ? "Membuka tiket…" : "Buka kembali tiket"}
          </button>
        </div>{/if}
    </section>
  {/if}
</article>
