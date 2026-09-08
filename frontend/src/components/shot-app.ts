import { getLogger } from "@logtape/logtape";
import { css, html, LitElement } from "lit";
import { customElement, state } from "lit/decorators.js";

import {
	type AppConfig,
	ClassifyError,
	classify,
	type Direction,
	type FileItem,
	fetchConfig,
	fetchFiles,
} from "../api";
import "./swipe-card";
import "./toast-host";
import { FilesController } from "./controller/files-controller";
import { PreviewController } from "./controller/preview-controller";
import type { ToastHost } from "./toast-host";

declare global {
	interface HTMLElementTagNameMap {
		"shot-app": ShotApp;
	}
}

type Phase = "loading" | "ready" | "error";

/// アプリケーション全体を表現するコンポーネント
@customElement("shot-app")
export class ShotApp extends LitElement {
	@state() private phase: Phase = "loading";
	@state() private errorMessage = "";
	@state() private config: AppConfig = { categories: {} };
	@state() private queue: FileItem[] = [];

	private readonly filesController = new FilesController(this, "/api");

	private readonly previewController = new PreviewController(this, "/api", {
		queue: () => this.queue,
		concurrency: 3,
		lookahead: 3,
	});

	private readonly log = getLogger(["app"]);

	static override styles = css`
    :host {
      display: block;
    }

    main {
      display: flex;
      flex-direction: column;
    }

    h2 {
      color: var(--color-text-muted);
      text-align: center;
    }
  `;

	override connectedCallback(): void {
		super.connectedCallback();
		void this.load();
	}

	/// 初期設定を読み込む
	private async load(): Promise<void> {
		this.phase = "loading";
		try {
			const [config, files] = await Promise.all([fetchConfig(), fetchFiles()]);
			this.config = config;
			this.queue = files;
			this.phase = "ready";
			this.log.info("初期読み込み完了", { files: files.length });
		} catch (err) {
			this.errorMessage = err instanceof Error ? err.message : String(err);
			this.phase = "error";
			this.log.error("初期読み込みに失敗", { error: this.errorMessage });
		}
	}

	private onClassify(ev: CustomEvent<Direction>): void {
		const item = this.queue[0];
		if (!item) return;
		const direction = ev.detail;
		// 楽観的に次のカードへ進める
		this.queue = this.queue.slice(1);
		this.log.info("分類", { id: item.id, direction });
		classify(item.id, direction).catch((err: unknown) => {
			const message =
				err instanceof ClassifyError
					? err.message
					: `分類に失敗しました: ${String(err)}`;
			this.log.error("分類に失敗", {
				id: item.id,
				direction,
				error: message,
			});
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
		this.log.info("後回し", { id: item.id });
	}

	private toast(message: string): void {
		const host = this.renderRoot.querySelector<ToastHost>("toast-host");
		host?.show(message);
	}

	override render() {
		return html`
<header>
  <nav>
    <a href="/">Shot Classifier</a>
  </nav>
    <p> </p>
</header>
<main>
  <h2>${this.headline()}</h2>
  ${this.renderBody()}
</main>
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
		if (!current) {
			return html`<div class="message"><p>すべて分類しました 🎉</p></div>`;
		}
		return html`
        <swipe-card
          .file=${current}
          .preview=${this.previewController.stateOf(current.id)}
          .categories=${this.config.categories}
          @classify=${this.onClassify}
          @postpone=${this.onPostpone}
        ></swipe-card>
    `;
	}
}
