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

/** プレビュー取得結果を表す
 * abortedは内部用
 */
type FetchOutcome = PreviewState | { readonly status: "aborted" };

export type PreviewControllerOptions = {
	/** 監視対象のキュー */
	readonly queue: () => readonly FileItem[];
	/** プレビュー取得リクエストの同時実行数 */
	readonly concurrency: number;
	/** 先読みの最大数 */
	readonly lookahead: number;
};

/**
 * プレビューを取得するコントローラ
 * GET /files/:id/preview を並列数と先読み数に応じて取得し，Object URL の寿命を管理する．
 */
export class PreviewController implements ReactiveController {
	readonly #host: ReactiveControllerHost;

	readonly #apiBase: string;
	readonly #log = getLogger(["app", "api"]);

	readonly #queue: () => readonly FileItem[];
	readonly #concurrency: number;
	readonly #lookahead: number;

	/** プレビューの取得状況 */
	readonly #states = new Map<string, PreviewState>();
	/** 取得中のidとAbortController */
	readonly #connections = new Map<string, AbortController>();
	/** スロット待ちの id（窓順）． */
	#pending: string[] = [];
	/** 直近 reconcile の目標 id 列． */
	#window: readonly string[] = [];
	/** 窓の変更検出キー． */
	#lastKey = "";

	constructor(
		host: ReactiveControllerHost,
		apiBase: string,
		options: PreviewControllerOptions,
	) {
		this.#host = host;
		this.#host.addController(this);
		this.#apiBase = apiBase;
		this.#queue = options.queue;
		this.#concurrency = Math.max(1, options.concurrency);
		this.#lookahead = Math.max(1, options.lookahead);
	}

	/** プレビュー取得状態を取得する */
	stateOf(id: string): PreviewState {
		return this.#states.get(id) ?? { status: "pending" };
	}

	/** キュー先頭のプレビュー取得状態 */
	get current(): PreviewState {
		// 空文字列を渡してstateOfに存在しないIdを指定した時と同じ挙動にする
		return this.stateOf(this.#queue()[0]?.id ?? "");
	}

	hostConnected(): void {}

	hostUpdate(): void {
		const slice = this.#queue().slice(0, this.#lookahead);
		// この生成手法は?
		const key = slice.map((f) => f.id).join("\0");
		if (key === this.#lastKey) return;
		this.#lastKey = key;
		this.#reconcile(slice);
	}

	hostDisconnected(): void {
		for (const ac of this.#connections.values()) ac.abort();
		this.#connections.clear();
		for (const state of this.#states.values()) {
			if (state.status === "ready") URL.revokeObjectURL(state.preview.url);
		}
		this.#states.clear();
		this.#pending = [];
		this.#window = [];
		this.#lastKey = "";
	}

	/** 窓の内容を目標状態へ寄せる． */
	#reconcile(slice: readonly FileItem[]): void {
		const desiredIds = slice.map((f) => f.id);
		const desired = new Set(desiredIds);

		const tracked = new Set([
			...this.#states.keys(),
			...this.#connections.keys(),
		]);
		for (const id of tracked) {
			if (!desired.has(id)) this.#evict(id);
		}
		this.#pending = this.#pending.filter((id) => desired.has(id));

		for (const file of slice) {
			if (this.#states.has(file.id)) continue;
			this.#states.set(file.id, { status: "pending" });
			this.#pending.push(file.id);
		}

		this.#pending.sort((a, b) => desiredIds.indexOf(a) - desiredIds.indexOf(b));
		this.#window = desiredIds;
		this.#pump();
	}

	/** 空きスロットへ待機中の取得を割り当てる． */
	#pump(): void {
		while (
			this.#connections.size < this.#concurrency &&
			this.#pending.length > 0
		) {
			const id = this.#pending.shift();
			if (id !== undefined) this.#start(id);
		}
	}

	/** 1 件の取得を開始する */
	#start(id: string): void {
		const ac = new AbortController();
		this.#connections.set(id, ac);
		this.#log.debug("preview fetch start.", { id });
		this.#fetchPreview(id, ac.signal)
			.then((outcome) => this.#settle(id, ac, outcome))
			.catch((e) =>
				this.#log.error("GET /files/:id/preview failed.", { id, e }),
			)
			.finally(() => {
				if (this.#connections.get(id) === ac) this.#connections.delete(id);
				this.#pump();
			});
	}

	async #fetchPreview(id: string, signal: AbortSignal): Promise<FetchOutcome> {
		const r = await fetchApi(
			`${this.#apiBase}/files/${id}/preview`,
			"get",
			signal,
		);
		if (!r.ok) {
			if (r.error.failure.kind === "abort") return { status: "aborted" };
			return { status: "error", error: r.error };
		}

		const res = r.value;
		// プレビューを持たない場合
		if (res.status === 204) return { status: "none" };

		const blob = await res.blob();
		if (signal.aborted) return { status: "aborted" };
		const mime =
			blob.type ||
			res.headers.get("content-type") ||
			"application/octet-stream";
		return {
			status: "ready",
			preview: { url: URL.createObjectURL(blob), mime },
		};
	}

	/** 取得結果を状態へ反映する．窓外・世代不一致なら破棄する． */
	#settle(id: string, ac: AbortController, outcome: FetchOutcome): void {
		if (outcome.status === "aborted") return;
		if (!this.#window.includes(id) || this.#connections.get(id) !== ac) {
			if (outcome.status === "ready") URL.revokeObjectURL(outcome.preview.url);
			return;
		}
		this.#setState(id, outcome);
		this.#log.debug("GET /files/:id/preview success.", {
			id,
			status: outcome.status,
		});
		this.#host.requestUpdate();
	}

	/** 状態を差し替える．手放す `ready` の Object URL を解放する唯一の地点． */
	#setState(id: string, next: PreviewState | undefined): void {
		const prev = this.#states.get(id);
		const prevUrl = prev?.status === "ready" ? prev.preview.url : undefined;
		const nextUrl = next?.status === "ready" ? next.preview.url : undefined;
		if (prevUrl !== undefined && prevUrl !== nextUrl) {
			URL.revokeObjectURL(prevUrl);
		}
		if (next === undefined) this.#states.delete(id);
		else this.#states.set(id, next);
	}

	/** 窓を出た id を破棄する． */
	#evict(id: string): void {
		this.#connections.get(id)?.abort();
		this.#connections.delete(id);
		this.#pending = this.#pending.filter((x) => x !== id);
		this.#setState(id, undefined);
		this.#log.debug("preview evicted.", { id });
	}
}
