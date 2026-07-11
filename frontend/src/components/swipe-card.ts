import { LitElement, html, css, nothing, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { AppConfig, Direction, FileItem } from "../api.js";

type SwipeDir = Direction | "up";

// 画面寸法に対する確定閾値の割合
const THRESHOLD_X = 0.22;
const THRESHOLD_Y = 0.2;

@customElement("swipe-card")
export class SwipeCard extends LitElement {
  @property({ attribute: false }) file!: FileItem;
  @property({ attribute: false }) previewUrl: string | null = null;
  @property({ attribute: false }) categories: AppConfig["categories"] = {};

  @state() private dx = 0;
  @state() private dy = 0;
  @state() private dragging = false;
  @state() private activeDir: SwipeDir | null = null;

  private startX = 0;
  private startY = 0;
  private pointerId: number | null = null;

  static styles = css`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }

    .card {
      position: relative;
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      max-width: var(--card-max-width, 28rem);
      margin: 0 auto;
      border: 1px solid var(--color-border, #333a47);
      border-radius: var(--radius, 0.75rem);
      background: var(--color-surface, #1b1f27);
      overflow: hidden;
      touch-action: none;
      user-select: none;
      -webkit-user-select: none;
      cursor: grab;
      will-change: transform;
    }

    .card.dragging {
      cursor: grabbing;
    }

    .card h2 {
      flex: 0 0 auto;
      padding: 0.5rem 0.75rem;
      font-size: 0.9rem;
      font-weight: 600;
      color: var(--color-text, #e7e9ee);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .card figure {
      flex: 1 1 auto;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 0;
      background: var(--color-bg, #0f1115);
    }

    .card img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
      -webkit-user-drag: none;
      user-select: none;
      pointer-events: none;
    }

    .placeholder {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--gap, 0.75rem);
      color: var(--color-text-muted, #9aa2b1);
    }

    .placeholder span {
      font-size: 3rem;
      line-height: 1;
    }

    .hints {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }

    .hints span {
      position: absolute;
      padding: 0.25rem 0.6rem;
      border-radius: 999px;
      font-size: 0.85rem;
      font-weight: 700;
      background: var(--color-surface-raised, #232833);
      opacity: 0.35;
      transition: opacity 0.12s ease, transform 0.12s ease;
    }

    .hints .hint-left {
      top: 50%;
      left: 0.6rem;
      transform: translateY(-50%);
      color: var(--color-left, #e5534b);
    }

    .hints .hint-right {
      top: 50%;
      right: 0.6rem;
      transform: translateY(-50%);
      color: var(--color-right, #3fb950);
    }

    .hints .hint-down {
      bottom: 0.6rem;
      left: 50%;
      transform: translateX(-50%);
      color: var(--color-down, #d29922);
    }

    .hints .hint-up {
      top: 0.6rem;
      left: 50%;
      transform: translateX(-50%);
      color: var(--color-up, #58a6ff);
    }

    .hints span.active {
      opacity: 1;
    }
  `;

  // Lit は要素インスタンスを使い回すため，表示するファイルが変わったら
  // ドラッグ状態（飛ばした後の座標など）をリセットして次カードを中央に戻す。
  protected willUpdate(changed: PropertyValues): void {
    if (changed.has("file")) {
      this.dx = 0;
      this.dy = 0;
      this.dragging = false;
      this.activeDir = null;
      this.pointerId = null;
    }
  }

  render() {
    const rot = this.dx / 20;
    const transform = `translate(${this.dx}px, ${this.dy}px) rotate(${rot}deg)`;
    const transition = this.dragging ? "none" : "transform 0.25s ease";
    const style = `transform:${transform};transition:${transition};`;
    const cats = this.categories;
    return html`
      <article
        class="card ${this.dragging ? "dragging" : ""}"
        style=${style}
        @pointerdown=${this.onPointerDown}
        @pointermove=${this.onPointerMove}
        @pointerup=${this.onPointerUp}
        @pointercancel=${this.onPointerUp}
      >
        <h2>${this.file.name}</h2>
        <figure>${this.renderPreview()}</figure>
        <div class="hints">
          ${cats.up === undefined
            ? html`<span class="hint-up ${this.activeDir === "up" ? "active" : ""}">後回し</span>`
            : nothing}
          ${cats.left
            ? html`<span class="hint-left ${this.activeDir === "left" ? "active" : ""}">${cats.left.label}</span>`
            : nothing}
          ${cats.right
            ? html`<span class="hint-right ${this.activeDir === "right" ? "active" : ""}">${cats.right.label}</span>`
            : nothing}
          ${cats.down
            ? html`<span class="hint-down ${this.activeDir === "down" ? "active" : ""}">${cats.down.label}</span>`
            : nothing}
        </div>
      </article>
    `;
  }

  private renderPreview() {
    if (this.file.kind === "image" && this.previewUrl) {
      return html`<img src=${this.previewUrl} alt=${this.file.name}>`;
    }
    return html`
      <div class="placeholder">
        <span>📄</span>
        <p>${this.file.name}</p>
      </div>
    `;
  }

  private onPointerDown(ev: PointerEvent) {
    this.pointerId = ev.pointerId;
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    this.dragging = true;
    this.startX = ev.clientX;
    this.startY = ev.clientY;
  }

  private onPointerMove(ev: PointerEvent) {
    if (!this.dragging || ev.pointerId !== this.pointerId) return;
    this.dx = ev.clientX - this.startX;
    this.dy = ev.clientY - this.startY;
    this.activeDir = this.resolveDirection();
  }

  private onPointerUp(ev: PointerEvent) {
    if (ev.pointerId !== this.pointerId) return;
    this.dragging = false;
    this.pointerId = null;
    const dir = this.resolveDirection();
    if (dir && this.isAllowed(dir)) {
      this.commit(dir);
    } else {
      this.reset();
    }
  }

  // ドラッグ量から確定方向を決める。閾値未満なら null。
  private resolveDirection(): SwipeDir | null {
    const w = this.clientWidth || 1;
    const h = this.clientHeight || 1;
    const ax = Math.abs(this.dx);
    const ay = Math.abs(this.dy);
    if (ax >= ay) {
      if (ax < w * THRESHOLD_X) return null;
      return this.dx < 0 ? "left" : "right";
    }
    if (ay < h * THRESHOLD_Y) return null;
    return this.dy < 0 ? "up" : "down";
  }

  private isAllowed(dir: SwipeDir): boolean {
    if (dir === "up") return true;
    return this.categories[dir] !== undefined;
  }

  private commit(dir: SwipeDir) {
    // カードを画面外へ飛ばす演出（控えめ）
    const w = this.clientWidth || 1;
    const h = this.clientHeight || 1;
    if (dir === "left") this.dx = -w * 1.5;
    else if (dir === "right") this.dx = w * 1.5;
    else if (dir === "up") this.dy = -h * 1.2;
    else this.dy = h * 1.2;
    this.activeDir = null;
    if (dir === "up") {
      this.dispatchEvent(new CustomEvent("postpone", { bubbles: true, composed: true }));
    } else {
      this.dispatchEvent(
        new CustomEvent<Direction>("classify", {
          detail: dir,
          bubbles: true,
          composed: true,
        }),
      );
    }
  }

  private reset() {
    this.dx = 0;
    this.dy = 0;
    this.activeDir = null;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "swipe-card": SwipeCard;
  }
}
