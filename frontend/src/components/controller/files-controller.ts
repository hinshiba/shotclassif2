import { type StatusRenderer, Task } from "@lit/task";
import { getLogger } from "@logtape/logtape";
import type { ReactiveControllerHost } from "lit";

import type { FileItem } from "../../api";
import { fetchApi } from "../../util/fetchapi";
import { unwrap } from "../../util/result";

/**
 * 未取得時に返す空配列
 * 呼び出しごとに配列を作ると参照が変わり，購読側が変化を誤検知するため定数にする
 */
const NO_FILES: readonly FileItem[] = Object.freeze([]);

/**
 * 分類対象ファイル一覧を取得するコントローラ
 * GET /files を一度だけ実行する．
 */
export class FilesController {
	readonly #host: ReactiveControllerHost;

	readonly #apiBase: string;
	readonly #log = getLogger(["app", "api"]);

	readonly #getFilesTask: Task<readonly [], readonly FileItem[]>;

	constructor(host: ReactiveControllerHost, apiBase: string) {
		// Task が自身をコントローラとしてホストへ登録する
		this.#host = host;
		this.#apiBase = apiBase;

		this.#getFilesTask = new Task(this.#host, {
			task: async (_, { signal }) =>
				fetchApi(`${this.#apiBase}/files`, "get", signal)
					.then(unwrap)
					.then(async (res) => (await res.json()) as FileItem[]),
			args: () => [] as const,
			onComplete: (files) =>
				this.#log.debug("GET /files success.", { count: files.length }),
			onError: (e) => this.#log.error("GET /files failed.", { e }),
		});
	}

	/** 取得済みのファイル一覧．未取得なら空配列 */
	get files(): readonly FileItem[] {
		return this.#getFilesTask.value ?? NO_FILES;
	}

	/** 取得状態ごとの描画を振り分ける */
	render<T extends StatusRenderer<readonly FileItem[]>>(renderFunctions: T) {
		return this.#getFilesTask.render(renderFunctions);
	}
}
