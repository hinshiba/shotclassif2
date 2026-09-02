import { LitElement, html, css, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import {
  fetchConfig,
  fetchFiles,
  fetchPreview,
  revokePreview,
  classify,
  ClassifyError,
  type AppConfig,
  type Direction,
  type FileItem,
} from "../api.js";
import { log } from "../logger.js";
import "./swipe-card.js";
import "./toast-host.js";
import type { ToastHost } from "./toast-host.js";

type Phase = "loading" | "ready" | "error";

@customElement("shot-app")
export class ShotApp extends LitElement {
  @state() private phase: Phase = "loading";
  @state() private errorMessage = "";
  @state() private config: AppConfig = { categories: {} };
  @state() private queue: FileItem[] = [];

  // id -> プレビュー Object URL（画像でない場合は null）
  private previews = new Map<string, string | null>();
  private inflight = new Set<string>();

  static override styles = css`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }

    .stage {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
    }

    .stage h2 {
      flex: 0 0 auto;
      padding: 0 0 0.5rem;
      font-size: 0.85rem;
      font-weight: 600;
      color: var(--color-text-muted, #9aa2b1);
      text-align: center;
    }

    .stack {
      position: relative;
      flex: 1 1 auto;
      min-height: 0;
      padding-bottom: calc(0.5rem + env(safe-area-inset-bottom));
    }

    .stack swipe-card {
      position: absolute;
      inset: 0;
    }

    .stack .behind {
      transform: scale(0.96) translateY(0.5rem);
      opacity: 0.6;
      pointer-events: none;
    }

    .message {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: var(--gap, 0.75rem);
      height: 100%;
      text-align: center;
      color: var(--color-text-muted, #9aa2b1);
    }
  `;

  override connectedCallback(): void {
    super.connectedCallback();
    void this.load();
  }

  private async load(): Promise<void> {
    this.phase = "loading";
    try {
      const [config, files] = await Promise.all([fetchConfig(), fetchFiles()]);
      this.config = config;
      this.queue = files;
      this.phase = "ready";
      log.info("初期読み込み完了", { files: files.length });
      this.prefetch();
    } catch (err) {
      this.errorMessage = err instanceof Error ? err.message : String(err);
      this.phase = "error";
      log.error("初期読み込みに失敗", { error: this.errorMessage });
    }
  }

  // 先頭と次のカードのプレビューを先読みする
  private prefetch(): void {
    for (const item of this.queue.slice(0, 2)) {
      if (this.previews.has(item.id) || this.inflight.has(item.id)) continue;
      if (item.kind !== "image") {
        this.previews.set(item.id, null);
        continue;
      }
      this.inflight.add(item.id);
      fetchPreview(item.id)
        .then((url) => {
          this.previews.set(item.id, url);
          this.requestUpdate();
        })
        .catch((err) => {
          log.error("プレビュー取得に失敗", { id: item.id, error: String(err) });
          this.previews.set(item.id, null);
          this.requestUpdate();
        })
        .finally(() => this.inflight.delete(item.id));
    }
  }

  private dropPreview(id: string): void {
    revokePreview(this.previews.get(id) ?? null);
    this.previews.delete(id);
  }

  private onClassify(ev: CustomEvent<Direction>): void {
    const item = this.queue[0];
    if (!item) return;
    const direction = ev.detail;
    // 楽観的に次のカードへ進める
    this.queue = this.queue.slice(1);
    this.prefetch();
    log.info("分類", { id: item.id, direction });
    classify(item.id, direction)
      .then(() => this.dropPreview(item.id))
      .catch((err: unknown) => {
        const message = err instanceof ClassifyError ? err.message : `分類に失敗しました: ${String(err)}`;
        log.error("分類に失敗", { id: item.id, direction, error: message });
        // カードをキュー先頭へ戻す
        this.queue = [item, ...this.queue];
        this.toast(message);
      });
  }

  private onPostpone(): void {
    const item = this.queue[0];
    if (!item) return;
    // API は呼ばず，末尾へ回す
    this.queue = [...this.queue.slice(1), item];
    log.info("後回し", { id: item.id });
    this.prefetch();
  }

  private toast(message: string): void {
    const host = this.renderRoot.querySelector<ToastHost>("toast-host");
    host?.show(message);
  }

  override render() {
    return html`
      <section class="stage">
        <h2>${this.headline()}</h2>
        ${this.renderBody()}
      </section>
      <toast-host></toast-host>
    `;
  }

  private headline(): string {
    if (this.phase === "loading") return "読み込み中";
    if (this.phase === "error") return "エラー";
    if (this.queue.length === 0) return "完了";
    return `残り ${this.queue.length} 件`;
  }

  private renderBody() {
    if (this.phase === "loading") {
      return html`<div class="message"><p>読み込み中…</p></div>`;
    }
    if (this.phase === "error") {
      return html`<div class="message"><p>${this.errorMessage}</p></div>`;
    }
    const current = this.queue[0];
    const next = this.queue[1];
    if (!current) {
      return html`<div class="message"><p>すべて分類しました 🎉</p></div>`;
    }
    return html`
      <div class="stack">
        ${next
        ? html`<swipe-card
              class="behind"
              .file=${next}
              .previewUrl=${this.previews.get(next.id) ?? null}
              .categories=${this.config.categories}
            ></swipe-card>`
        : nothing}
        <swipe-card
          .file=${current}
          .previewUrl=${this.previews.get(current.id) ?? null}
          .categories=${this.config.categories}
          @classify=${this.onClassify}
          @postpone=${this.onPostpone}
        ></swipe-card>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "shot-app": ShotApp;
  }
}
