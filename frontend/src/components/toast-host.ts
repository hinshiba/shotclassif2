import { LitElement, html, css } from "lit";
import { customElement, state } from "lit/decorators.js";

interface Toast {
  id: number;
  message: string;
}

const TOAST_MS = 4000;

@customElement("toast-host")
export class ToastHost extends LitElement {
  @state() private toasts: Toast[] = [];
  private seq = 0;

  static override styles = css`
    :host {
      position: fixed;
      left: 50%;
      bottom: calc(1rem + env(safe-area-inset-bottom));
      transform: translateX(-50%);
      z-index: 1000;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      width: min(90vw, var(--card-max-width, 28rem));
      pointer-events: none;
    }

    p {
      margin: 0;
      padding: 0.6rem 0.9rem;
      background: var(--color-danger);
      color: #fff;
      font-size: 0.9rem;
    }
  `;

  show(message: string): void {
    const id = ++this.seq;
    this.toasts = [...this.toasts, { id, message }];
    setTimeout(() => {
      this.toasts = this.toasts.filter((t) => t.id !== id);
    }, TOAST_MS);
  }

  override render() {
    return html`${this.toasts.map((t) => html`<p role="alert">${t.message}</p>`)}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "toast-host": ToastHost;
  }
}
