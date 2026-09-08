import { LitElement, html, css, type PropertyValues } from "lit";
import { choose } from "lit/directives/choose.js";
import { customElement, property, state } from "lit/decorators.js";
import type { AppConfig, Direction, FileItem } from "../api.js";
import type {
  Preview,
  PreviewState,
} from "./controller/preview-controller.js";

type SwipeDir = Direction | "up";

// 画面寸法に対する確定閾値の割合
const THRESHOLD_X = 0.22;
const THRESHOLD_Y = 0.2;

declare global {
  interface HTMLElementTagNameMap {
    "swipe-card": SwipeCard;
  }
}

@customElement("swipe-card")
export class SwipeCard extends LitElement {
  @property({ attribute: false }) file!: FileItem;
  @property({ attribute: false }) preview: PreviewState = { status: "pending" };
  @property({ attribute: false }) categories: AppConfig["categories"] = {};

  @state() private dx = 0;
  @state() private dy = 0;
  @state() private dragging = false;
  @state() private activeDir: SwipeDir | null = null;

  private startX = 0;
  private startY = 0;
  private pointerId: number | null = null;

  static override styles = css`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }

    .card {
      position: relative;
      display: flex;
      flex-direction: column;
      max-width: var(--card-max-width);
      margin: 0;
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
      padding: 0.5rem 0.75rem;
      font-size: 0.9rem;
      font-weight: 600;
      color: var(--color-text);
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
      background: var(--color-bg);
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
      color: var(--color-text-muted);
    }

    .placeholder span {
      font-size: 3rem;
      line-height: 1;
    }

  `;

  // Lit は要素インスタンスを使い回すため，表示するファイルが変わったら
  // ドラッグ状態（飛ばした後の座標など）をリセットして次カードを中央に戻す。
  protected override willUpdate(changed: PropertyValues): void {
    if (changed.has("file")) {
      this.dx = 0;
      this.dy = 0;
      this.dragging = false;
      this.activeDir = null;
      this.pointerId = null;
    }
  }

  override render() {
    const rot = this.dx / 20;
    const transform = `translate(${this.dx}px, ${this.dy}px) rotate(${rot}deg)`;
    const transition = this.dragging ? "none" : "transform 0.25s ease";
    const style = `transform:${transform};transition:${transition};`;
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
      </article>
    `;
  }

  private renderPreview() {
    const p = this.preview;
    switch (p.status) {
      case "ready":
        return this.renderReady(p.preview);
      case "none":
        return this.renderPlaceholder("📄");
      case "error":
        return this.renderPlaceholder("⚠");
      default:
        return this.renderPlaceholder("…");
    }
  }

  // mime に応じて描画を切り替える。対応拡張子を増やすときはここへ分岐を足す。
  private renderReady(preview: Preview) {
    return choose(
      preview.mime.split("/")[0],
      [["image", () => html`<img src=${preview.url} alt=${this.file.name}>`]],
      () => this.renderPlaceholder("📄"),
    );
  }

  private renderPlaceholder(icon: string) {
    return html`
      <div class="placeholder">
        <span>${icon}</span>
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


