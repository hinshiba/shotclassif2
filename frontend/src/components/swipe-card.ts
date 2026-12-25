import { css, html, LitElement, nothing, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { classMap } from "lit/directives/class-map.js";
import { type StyleInfo, styleMap } from "lit/directives/style-map.js";
import { when } from "lit/directives/when.js";

import type { AppConfig, Direction, FileItem } from "../api";
import type { PreviewState } from "./controller/preview-controller";
import { previewStyles, renderPreview } from "./preview-renderers";

/** スワイプで指定できる方向．up は後回し */
type SwipeDir = Direction | "up";

/** 方向が定まっていないことを表す */
type NoDir = "none";

/** ホスト寸法に対する確定しきい値の割合 */
const THRESHOLD_RATIO = 0.08;

/** 確定しきい値の下限・上限（px）．画面が大きくても指を遠くまで運ばせない */
const THRESHOLD_MIN = 24;
const THRESHOLD_MAX = 72;

/** 距離が足りなくてもフリックとして確定する速度（px/ms）と最小移動量（px） */
const FLICK_SPEED = 0.35;
const FLICK_MIN_DISTANCE = 16;

/** 速度の指数移動平均で直近のサンプルに与える重み */
const VELOCITY_WEIGHT = 0.7;

/** 最後の移動からこれ以上経っていたら，指は止まっていたとみなす（ms） */
const VELOCITY_STALE_MS = 100;

/** 画面外へ飛ばす距離のホスト寸法比 */
const FLYOUT_RATIO = 1.5;

/** ファイル未設定時の既定値 */
const NO_FILE: FileItem = Object.freeze({ id: "", name: "", kind: "other" });

/** 取得前の既定のプレビュー状態 */
const NO_PREVIEW: PreviewState = Object.freeze({ status: "pending" });

/** カテゴリ未設定時の既定値 */
const NO_CATEGORIES: AppConfig["categories"] = Object.freeze({});

/** 後回しのラベル．config には含まれないため固定で持つ */
const POSTPONE_LABEL = "後回し";

declare global {
	interface HTMLElementTagNameMap {
		"swipe-card": SwipeCard;
	}

	interface HTMLElementEventMap {
		"swipe-classify": CustomEvent<Direction>;
		"swipe-postpone": CustomEvent<undefined>;
	}
}

/**
 * 1 件のファイルをスワイプで分類するカード
 *
 * ポインタ操作はカードそのものではなく背景（stage）全体で受ける．
 * カードの外側を掴んでも同じようにスワイプできる．
 *
 * @fires swipe-classify - 左右下へ確定したとき．detail は確定した方向
 * @fires swipe-postpone - 上へ確定したとき．後回しを表す
 */
@customElement("swipe-card")
export class SwipeCard extends LitElement {
	@property({ attribute: false }) file: FileItem = NO_FILE;
	@property({ attribute: false }) preview: PreviewState = NO_PREVIEW;
	@property({ attribute: false }) categories: AppConfig["categories"] =
		NO_CATEGORIES;

	@state() private dx = 0;
	@state() private dy = 0;
	@state() private dragging = false;
	@state() private activeDir: SwipeDir | NoDir = "none";

	/** ドラッグ開始位置 */
	#startX = 0;
	#startY = 0;

	/** 速度の推定に使う直近のサンプル */
	#lastX = 0;
	#lastY = 0;
	#lastTime = 0;
	#vx = 0;
	#vy = 0;

	/** 追跡中のポインタ．未追跡なら undefined */
	#pointerId: number | undefined;

	/** ドラッグ開始時に測ったホスト寸法．毎フレームの再測定を避ける */
	#width = 1;
	#height = 1;

	/** willUpdate で導出するカードの変形 */
	#cardStyle: StyleInfo = {};

	static override styles = [
		previewStyles,
		css`
			:host {
				display: block;
				width: 100%;
				height: 100%;
			}

			/* スワイプ面．ブラウザのパン・ズームに操作を奪われないようにする */
			.stage {
				position: relative;
				display: flex;
				align-items: center;
				justify-content: center;
				width: 100%;
				height: 100%;
				padding: var(--space-sm);
				background: var(--color-bg);
				transition: background-color 0.15s ease;
				touch-action: none;
				user-select: none;
				-webkit-user-select: none;
				cursor: grab;
			}

			.stage.dragging {
				cursor: grabbing;
			}

			.stage.dir-left {
				background: var(--color-left);
			}

			.stage.dir-right {
				background: var(--color-right);
			}

			.stage.dir-down {
				background: var(--color-down);
			}

			.stage.dir-up {
				background: var(--color-up);
			}

			.card {
				display: flex;
				flex-direction: column;
				width: 100%;
				height: 100%;
				max-width: var(--card-max-width);
				margin: 0;
				overflow: hidden;
				background: var(--color-surface);
				/* ポインタは stage が受けるため，カードは当たり判定を持たない */
				pointer-events: none;
				will-change: transform;
			}

			figcaption {
				padding: var(--space-sm) var(--space-md);
				font-weight: 600;
				color: var(--color-text);
				white-space: nowrap;
				overflow: hidden;
				text-overflow: ellipsis;
			}

			.body {
				flex: 1 1 auto;
				display: flex;
				align-items: center;
				justify-content: center;
				min-height: 0;
				padding: var(--space-md);
				background: var(--color-bg);
			}

			.badge {
				position: absolute;
				top: var(--space-lg);
				left: 50%;
				transform: translateX(-50%);
				padding: var(--space-sm) var(--space-lg);
				background: var(--color-surface);
				color: var(--color-text);
				font-weight: 700;
				pointer-events: none;
			}
		`,
	];

	// Lit は要素インスタンスを使い回すため，表示するファイルが変わったら
	// ドラッグ状態（飛ばした後の座標など）をリセットして次カードを中央に戻す．
	protected override willUpdate(changed: PropertyValues<this>): void {
		if (changed.has("file")) this.#resetDrag();

		this.activeDir = this.#resolveDirection();
		this.#cardStyle = {
			transform: `translate(${this.dx}px, ${this.dy}px) rotate(${this.dx / 20}deg)`,
			transition: this.dragging ? "none" : "transform 0.25s ease",
		};
	}

	override render() {
		return html`
			<div
				class=${classMap({
					stage: true,
					dragging: this.dragging,
					[`dir-${this.activeDir}`]: this.activeDir !== "none",
				})}
				@pointerdown=${this.#onPointerDown}
				@pointermove=${this.#onPointerMove}
				@pointerup=${this.#onPointerUp}
				@pointercancel=${this.#onPointerCancel}
			>
				<figure
					class="card"
					style=${styleMap(this.#cardStyle)}
					role="group"
					aria-label=${this.file.name}
				>
					<figcaption>${this.file.name}</figcaption>
					<div class="body">${renderPreview(this.preview, this.file)}</div>
				</figure>
				${when(
					this.dragging && this.activeDir !== "none",
					() => html`<p class="badge">${this.#labelOf(this.activeDir)}</p>`,
					() => nothing,
				)}
			</div>
		`;
	}

	/** 方向に対応する表示名 */
	#labelOf(dir: SwipeDir | NoDir): string {
		if (dir === "up") return POSTPONE_LABEL;
		if (dir === "none") return "";
		return this.categories[dir]?.label ?? "";
	}

	/** その方向へ分類できるか */
	#isAllowed(dir: SwipeDir): boolean {
		// up は常に後回しとして受け付ける
		if (dir === "up") return true;
		return this.categories[dir] !== undefined;
	}

	/** 横方向のスワイプか */
	#isHorizontal(dir: SwipeDir): boolean {
		return dir === "left" || dir === "right";
	}

	/** 移動量の大きい軸から向きだけを決める．しきい値は見ない */
	#axisDirection(): SwipeDir {
		const ax = Math.abs(this.dx);
		const ay = Math.abs(this.dy);
		return ax >= ay
			? this.dx < 0
				? "left"
				: "right"
			: this.dy < 0
				? "up"
				: "down";
	}

	/** その軸で確定に必要な移動量（px） */
	#thresholdFor(dir: SwipeDir): number {
		const size = this.#isHorizontal(dir) ? this.#width : this.#height;
		return Math.min(
			Math.max(size * THRESHOLD_RATIO, THRESHOLD_MIN),
			THRESHOLD_MAX,
		);
	}

	/** その軸の移動量（px） */
	#movedOn(dir: SwipeDir): number {
		return Math.abs(this.#isHorizontal(dir) ? this.dx : this.dy);
	}

	/** ドラッグ量から確定方向を決める．しきい値未満・分類先が無いなら none */
	#resolveDirection(): SwipeDir | NoDir {
		const dir = this.#axisDirection();
		if (this.#movedOn(dir) < this.#thresholdFor(dir)) return "none";
		return this.#isAllowed(dir) ? dir : "none";
	}

	/**
	 * 指を離した時点の確定方向
	 * 距離が足りなくても，勢いよく払っていれば確定する．
	 */
	#resolveRelease(at: number): SwipeDir | NoDir {
		const byDistance = this.#resolveDirection();
		if (byDistance !== "none") return byDistance;

		const dir = this.#axisDirection();
		if (this.#movedOn(dir) < FLICK_MIN_DISTANCE) return "none";

		// 動きを止めてから離したなら，フリックではなく戻す操作とみなす
		if (at - this.#lastTime > VELOCITY_STALE_MS) return "none";

		const speed = Math.abs(this.#isHorizontal(dir) ? this.#vx : this.#vy);
		if (speed < FLICK_SPEED) return "none";

		return this.#isAllowed(dir) ? dir : "none";
	}

	#onPointerDown(ev: PointerEvent): void {
		this.#pointerId = ev.pointerId;
		(ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);

		// ドラッグ中は寸法が変わらない前提で一度だけ測る
		const rect = this.getBoundingClientRect();
		this.#width = rect.width || 1;
		this.#height = rect.height || 1;

		this.#startX = ev.clientX;
		this.#startY = ev.clientY;
		this.#lastX = ev.clientX;
		this.#lastY = ev.clientY;
		this.#lastTime = ev.timeStamp;
		this.#vx = 0;
		this.#vy = 0;
		this.dragging = true;
	}

	#onPointerMove(ev: PointerEvent): void {
		if (!this.dragging || ev.pointerId !== this.#pointerId) return;

		const dt = ev.timeStamp - this.#lastTime;
		if (dt > 0) {
			// 指数移動平均．単一サンプルより手ぶれに強い
			const vx = (ev.clientX - this.#lastX) / dt;
			const vy = (ev.clientY - this.#lastY) / dt;
			this.#vx = vx * VELOCITY_WEIGHT + this.#vx * (1 - VELOCITY_WEIGHT);
			this.#vy = vy * VELOCITY_WEIGHT + this.#vy * (1 - VELOCITY_WEIGHT);
			this.#lastX = ev.clientX;
			this.#lastY = ev.clientY;
			this.#lastTime = ev.timeStamp;
		}

		this.dx = ev.clientX - this.#startX;
		this.dy = ev.clientY - this.#startY;
	}

	#onPointerUp(ev: PointerEvent): void {
		if (ev.pointerId !== this.#pointerId) return;
		this.dragging = false;
		this.#pointerId = undefined;

		const dir = this.#resolveRelease(ev.timeStamp);
		if (dir === "none") {
			this.#resetDrag();
			return;
		}
		this.#commit(dir);
	}

	/** 取り消されたドラッグは確定させず，必ず中央へ戻す */
	#onPointerCancel(ev: PointerEvent): void {
		if (ev.pointerId !== this.#pointerId) return;
		this.#resetDrag();
	}

	/** カードを画面外へ飛ばしてイベントを送る */
	#commit(dir: SwipeDir): void {
		if (dir === "left") this.dx = -this.#width * FLYOUT_RATIO;
		else if (dir === "right") this.dx = this.#width * FLYOUT_RATIO;
		else if (dir === "up") this.dy = -this.#height * FLYOUT_RATIO;
		else this.dy = this.#height * FLYOUT_RATIO;

		if (dir === "up") {
			this.dispatchEvent(
				new CustomEvent<undefined>("swipe-postpone", {
					bubbles: true,
					composed: true,
				}),
			);
			return;
		}

		this.dispatchEvent(
			new CustomEvent<Direction>("swipe-classify", {
				detail: dir,
				bubbles: true,
				composed: true,
			}),
		);
	}

	#resetDrag(): void {
		this.dx = 0;
		this.dy = 0;
		this.dragging = false;
		this.activeDir = "none";
		this.#pointerId = undefined;
		this.#vx = 0;
		this.#vy = 0;
	}
}
