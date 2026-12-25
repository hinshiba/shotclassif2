import { getLogger } from "@logtape/logtape";
import type { ReactiveController, ReactiveControllerHost } from "lit";

import type { Direction, FileItem } from "../../api";
import { type ApiError, fetchApi } from "../../util/fetchapi";

export type ClassifyControllerOptions = {
	/** キューの供給元 */
	readonly source: () => readonly FileItem[];

	/** 分類の失敗を通知する */
	readonly onError: (error: ApiError) => void;
};

/**
 * 分類キューを保持し，分類を実行するコントローラ
 * POST /files/:id/classify を投げ，結果を待たずにキューを進める．
 */
export class ClassifyController implements ReactiveController {
	readonly #host: ReactiveControllerHost;

	readonly #apiBase: string;
	readonly #log = getLogger(["app", "api"]);

	readonly #source: () => readonly FileItem[];
	readonly #onError: (error: ApiError) => void;

	/** 直近に取り込んだ供給元．参照の同一性で差し替えを検知する */
	#origin: readonly FileItem[] = [];

	/** 分類待ちのキュー */
	#queue: readonly FileItem[] = [];

	/** ホストの寿命に紐づく中断用 */
	#ac = new AbortController();

	constructor(
		host: ReactiveControllerHost,
		apiBase: string,
		options: ClassifyControllerOptions,
	) {
		this.#host = host;
		this.#host.addController(this);
		this.#apiBase = apiBase;
		this.#source = options.source;
		this.#onError = options.onError;
	}

	/** 分類待ちのキュー */
	get queue(): readonly FileItem[] {
		return this.#queue;
	}

	/** キュー先頭のファイル．空なら undefined */
	get current(): FileItem | undefined {
		return this.#queue[0];
	}

	/** 残りの枚数 */
	get remaining(): number {
		return this.#queue.length;
	}

	/**
	 * キュー先頭を指定方向へ分類する
	 * 応答を待たずに次のカードへ進め，失敗したらキュー先頭へ戻す．
	 */
	classify(direction: Direction): void {
		const item = this.#queue[0];
		if (item === undefined) return;

		// 楽観的に次のカードへ進める
		this.#queue = this.#queue.slice(1);
		this.#host.requestUpdate();
		this.#log.info("分類", { id: item.id, direction });

		void this.#postClassify(item, direction);
	}

	/** キュー先頭を後回しにする．API は呼ばず末尾へ回す */
	postpone(): void {
		const item = this.#queue[0];
		if (item === undefined) return;

		this.#queue = [...this.#queue.slice(1), item];
		this.#host.requestUpdate();
		this.#log.info("後回し", { id: item.id });
	}

	hostConnected(): void {
		// disconnect 後に再接続されうるため作り直す
		this.#ac = new AbortController();
	}

	hostUpdate(): void {
		const source = this.#source();
		if (source === this.#origin) return;

		this.#origin = source;
		this.#queue = source;
	}

	hostDisconnected(): void {
		this.#ac.abort();
	}

	/** 分類要求を送り，失敗したらキューを巻き戻す */
	async #postClassify(item: FileItem, direction: Direction): Promise<void> {
		const r = await fetchApi(
			`${this.#apiBase}/files/${item.id}/classify`,
			"post",
			this.#ac.signal,
			{ direction },
		);

		if (r.ok) {
			this.#log.debug("POST /files/:id/classify success.", { id: item.id });
			return;
		}

		// カードをキュー先頭へ戻す
		this.#queue = [item, ...this.#queue];
		this.#host.requestUpdate();
		this.#onError(r.error);
	}
}
