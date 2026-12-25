import { getLogger } from "@logtape/logtape";
import type { ReactiveController, ReactiveControllerHost } from "lit";

import type { FileItem } from "../../api";
import { type ApiError, fetchApi } from "../../util/fetchapi";

/** 解決済みのプレビュー */
export type Preview = {
	/** Object URL */
	readonly url: string;
	/** Content-Type */
	readonly mime: string;
};

/** ファイルのプレビュー取得状態 */
export type PreviewState =
	| { readonly status: "pending" }
	| { readonly status: "ready"; readonly preview: Preview }
	| { readonly status: "none" }
	| { readonly status: "error"; readonly error: ApiError };

/**
 * #states が保持する内部状態
 * pending のみ中断用の AbortController を伴う
 */
type PreviewEntry =
	| { readonly status: "pending"; readonly ac: AbortController }
	| Exclude<PreviewState, { readonly status: "pending" }>;

/** 取得中・未着手を表す公開状態．参照を安定させるため定数にする */
const PENDING: PreviewState = Object.freeze({ status: "pending" });

export type PreviewControllerOptions = {
	/** 監視対象のキュー */
	readonly queue: () => readonly FileItem[];

	/** 先読みの最大数 */
	readonly lookahead: number;
};

/**
 * プレビューを取得するコントローラ
 * GET /files/:id/preview を先読み数に応じて取得し，Object URL の寿命を管理する．
 */
export class PreviewController implements ReactiveController {
	readonly #host: ReactiveControllerHost;

	readonly #apiBase: string;
	readonly #log = getLogger(["app", "api"]);

	readonly #queue: () => readonly FileItem[];
	readonly #lookahead: number;

	/** プレビューの取得状況 */
	readonly #states = new Map<string, PreviewEntry>();

	constructor(
		host: ReactiveControllerHost,
		apiBase: string,
		options: PreviewControllerOptions,
	) {
		this.#host = host;
		this.#host.addController(this);
		this.#apiBase = apiBase;
		this.#queue = options.queue;
		this.#lookahead = Math.max(1, options.lookahead);
	}

	/** プレビュー取得状態を取得する．未着手・取得中はいずれも pending を返す */
	stateOf(id: string): PreviewState {
		const entry = this.#states.get(id);
		if (entry === undefined || entry.status === "pending") return PENDING;
		return entry;
	}

	/** キュー先頭のプレビュー取得状態 */
	get current(): PreviewState {
		// 空文字列を渡してstateOfに存在しないIdを指定した時と同じ挙動にする
		return this.stateOf(this.#queue()[0]?.id ?? "");
	}

	// キューの先頭を取得し処理する
	hostUpdate(): void {
		/// アプリケーションのキューから取得した読み込むべきidのスライス
		const slice = this.#queue()
			.slice(0, this.#lookahead)
			.map((f) => f.id);

		const window = new Set(slice);

		// 不要になったプレビューを解放
		for (const [id, state] of this.#states) {
			if (window.has(id)) continue;
			clearPreviewEntry(state);
			this.#states.delete(id);
		}

		// 必要なリクエストを発行
		for (const item of slice) {
			if (!this.#states.has(item)) {
				this.#makeFetchPreview(item);
			}
		}
	}

	hostDisconnected(): void {
		for (const state of this.#states.values()) {
			clearPreviewEntry(state);
		}
		this.#states.clear();
	}

	/** 単一のプレビューの取得処理を生成して完了後に登録する */
	#makeFetchPreview(id: string): void {
		const ac = new AbortController();
		this.#states.set(id, { status: "pending", ac });
		this.#log.debug("preview fetch start.", { id });

		this.#fetchPreview(id, ac.signal)
			.then((res) => this.#settle(id, ac, res))
			.catch((e) =>
				this.#log.error("GET /files/:id/preview failed.", { id, e }),
			);
	}

	async #fetchPreview(id: string, signal: AbortSignal): Promise<PreviewEntry> {
		const r = await fetchApi(
			`${this.#apiBase}/files/${id}/preview`,
			"get",
			signal,
		);
		if (!r.ok) {
			return { status: "error", error: r.error };
		}

		const res = r.value;
		// プレビューを持たない場合
		if (res.status === 204) return { status: "none" };

		// 持つ場合
		const blob = await res.blob();
		const mime =
			blob.type ||
			res.headers.get("content-type") ||
			"application/octet-stream";
		return {
			status: "ready",
			preview: { url: URL.createObjectURL(blob), mime },
		};
	}

	/** 取得結果を状態へ反映する． */
	#settle(id: string, ac: AbortController, result: PreviewEntry): void {
		// 同じリクエストがpendingのときのみ更新する
		const previousStat = this.#states.get(id);
		if (previousStat?.status !== "pending" || previousStat.ac !== ac) {
			this.#log.debug("GET /files/:id/preview, but already old request.");
			clearPreviewEntry(result);
			return;
		}

		this.#states.set(id, result);
		this.#log.debug("GET /files/:id/preview success.", {
			id,
			status: result.status,
		});
		this.#host.requestUpdate();
	}
}

/** プレビューを解放する */
function clearPreviewEntry(state: PreviewEntry): void {
	if (state.status === "ready") URL.revokeObjectURL(state.preview.url);
	else if (state.status === "pending") state.ac.abort();
	// それ以外ならなにもしない
}
