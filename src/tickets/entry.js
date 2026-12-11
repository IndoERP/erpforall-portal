import { mount, unmount } from "svelte";
import TicketApp from "./TicketApp.svelte";

class ERPForAllTickets extends HTMLElement {
  connectedCallback() {
    queueMicrotask(() => {
      if (this.app || !this.isConnected) return;
      // Preserve the server-rendered shell, including cached pages from the previous release.
      const placeholder = this.querySelector("[data-ticket-placeholder], .ticket-loading");
      let target = this.querySelector("[data-ticket-target]");
      if (!target) {
        target = document.createElement("div");
        target.setAttribute("data-ticket-target", "");
        this.append(target);
      }
      if (placeholder) placeholder.hidden = false;
      target.hidden = Boolean(placeholder);
      this.app = mount(TicketApp, {
        target,
        props: {
          onready: () => {
            if (placeholder) placeholder.hidden = true;
            target.hidden = false;
          },
        },
      });
    });
  }
  disconnectedCallback() {
    if (this.app) unmount(this.app);
    this.app = null;
  }
}
if (!customElements.get("erpforall-tickets"))
  customElements.define("erpforall-tickets", ERPForAllTickets);
