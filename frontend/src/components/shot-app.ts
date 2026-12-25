import { getLogger } from "@logtape/logtape";
import { css, html, LitElement } from "lit";
import { customElement, query } from "lit/decorators.js";

import type { AppConfig, Direction } from "../api";
import "./swipe-card";
import "./toast-host";
import { ClassifyController } from "./controller/classify-controller";
import { ConfigController } from "./controller/config-controller";
import { FilesController } from "./controller/files-controller";
import { PreviewController } from "./controller/preview-controller";
import type { ToastHost } from "./toast-host";

declare global {
	interface HTMLElementTagNameMap {
		"shot-app": ShotApp;
	}
}

/** API のベースパス */
const API_BASE = "/api";

/** プレビューを先読みする枚数 */
const LOOKAHEAD = 6;

/// アプリケーション全体を表現するコンポーネント
@customElement("shot-app")
export class ShotApp extends LitElement {
	readonly #log = getLogger(["app"]);

	readonly #config = new ConfigController(this, API_BASE);
	readonly #files = new FilesController(this, API_BASE);

	// hostUpdate は addController した順に走るため，
	// キューを更新する #classify を先読みする #preview より先に登録する
	readonly #classify = new ClassifyController(this, API_BASE, {
		source: () => this.#files.files,
		onError: (e) => this.#showToast(e.message),
	});

	readonly #preview = new PreviewController(this, API_BASE, {
		queue: () => this.#classify.queue,
		lookahead: LOOKAHEAD,
	});

	@query("toast-host") private readonly toastHost?: ToastHost;

	static override styles = css`
		:host {
			display: flex;
			flex-direction: column;
			height: 100%;
			min-height: 0;
			overflow: hidden;
		}

		header {
			flex: 0 0 auto;
			display: flex;
			align-items: baseline;
			justify-content: space-between;
			gap: var(--space-md);
			padding: var(--space-md)
				calc(var(--space-md) + env(safe-area-inset-right)) var(--space-md)
				calc(var(--space-md) + env(safe-area-inset-left));
			border-bottom: 1px solid var(--color-border);
		}

		header a {
			font-weight: 700;
			color: var(--color-text);
			text-decoration: none;
		}

		.remaining {
			color: var(--color-text-muted);
			white-space: nowrap;
		}

		/* スワイプ面の背景色をビューポート幅いっぱいに見せるため，
		   ここでは幅を絞らない．中身の横幅はカード側で抑える． */
		main {
			flex: 1 1 auto;
			display: flex;
			flex-direction: column;
			align-items: stretch;
			justify-content: center;
			width: 100%;
			min-height: 0;
			overflow: hidden;
			padding: 0 env(safe-area-inset-right) 0 env(safe-area-inset-left);
		}

		.message {
			width: 100%;
			max-width: var(--app-max-width);
			margin: 0 auto;
			padding: var(--space-lg);
			color: var(--color-text-muted);
			text-align: center;
		}

		swipe-card {
			flex: 1 1 auto;
			width: 100%;
			min-height: 0;
		}
	`;

	override render() {
		return html`
			<header>
				<nav><a href="/">Shot Classifier</a></nav>
				<p class="remaining">${this.#headline()}</p>
			</header>
			<main>${this.#renderBody()}</main>
			<toast-host></toast-host>
		`;
	}

	/** header に出す進捗の見出し */
	#headline(): string {
		return this.#files.render({
			initial: () => "読み込み中",
			pending: () => "読み込み中",
			error: () => "エラー",
			complete: () =>
				this.#classify.remaining === 0
					? "完了"
					: `残り ${this.#classify.remaining} 件`,
		});
	}

	/** 設定とファイル一覧が揃ってからカードを描画する */
	#renderBody() {
		return this.#config.render({
			initial: () => this.#renderMessage("読み込み中…"),
			pending: () => this.#renderMessage("読み込み中…"),
			error: (e) => this.#renderMessage(errorMessage(e)),
			complete: (config) =>
				this.#files.render({
					initial: () => this.#renderMessage("読み込み中…"),
					pending: () => this.#renderMessage("読み込み中…"),
					error: (e) => this.#renderMessage(errorMessage(e)),
					complete: () => this.#renderCard(config),
				}),
		});
	}

	#renderCard(config: AppConfig) {
		const current = this.#classify.current;
		if (current === undefined) {
			return this.#renderMessage("すべて分類しました 🎉");
		}

		return html`
			<swipe-card
				.file=${current}
				.preview=${this.#preview.stateOf(current.id)}
				.categories=${config.categories}
				@swipe-classify=${this.#onClassify}
				@swipe-postpone=${this.#onPostpone}
			></swipe-card>
		`;
	}

	#renderMessage(message: string) {
		return html`<p class="message">${message}</p>`;
	}

	#onClassify(ev: CustomEvent<Direction>): void {
		this.#classify.classify(ev.detail);
	}

	#onPostpone(): void {
		this.#classify.postpone();
	}

	#showToast(message: string): void {
		this.#log.error("分類に失敗", { error: message });
		this.toastHost?.show(message);
	}
}

/** Task の error を表示用の文字列にする */
function errorMessage(e: unknown): string {
	return e instanceof Error ? e.message : String(e);
}
