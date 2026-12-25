import { css, html, LitElement, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import { when } from "lit/directives/when.js";

interface Toast {
	readonly id: number;
	readonly message: string;
}

/** トーストを表示し続ける時間 */
const TOAST_MS = 4000;

declare global {
	interface HTMLElementTagNameMap {
		"toast-host": ToastHost;
	}
}

/** 画面下部に一時的な通知を積むコンポーネント */
@customElement("toast-host")
export class ToastHost extends LitElement {
	@state() private toasts: readonly Toast[] = [];

	/** 発番用の連番 */
	#seq = 0;

	/** 消去待ちのタイマ．切断時にまとめて止める */
	readonly #timers = new Set<ReturnType<typeof setTimeout>>();

	static override styles = css`
		:host {
			position: fixed;
			left: 50%;
			bottom: calc(var(--space-lg) + env(safe-area-inset-bottom));
			transform: translateX(-50%);
			z-index: 1000;
			display: flex;
			flex-direction: column;
			gap: var(--space-sm);
			width: min(90vw, var(--card-max-width));
			pointer-events: none;
		}

		p {
			padding: var(--space-sm) var(--space-md);
			background: var(--color-danger);
			color: var(--color-bg);
		}
	`;

	/** メッセージを一定時間表示する */
	show(message: string): void {
		const id = ++this.#seq;
		this.toasts = [...this.toasts, { id, message }];

		const timer = setTimeout(() => {
			this.#timers.delete(timer);
			this.toasts = this.toasts.filter((t) => t.id !== id);
		}, TOAST_MS);
		this.#timers.add(timer);
	}

	override disconnectedCallback(): void {
		for (const timer of this.#timers) clearTimeout(timer);
		this.#timers.clear();
		super.disconnectedCallback();
	}

	override render() {
		return when(
			this.toasts.length > 0,
			() =>
				repeat(
					this.toasts,
					(t) => t.id,
					(t) => html`<p role="alert">${t.message}</p>`,
				),
			() => nothing,
		);
	}
}
