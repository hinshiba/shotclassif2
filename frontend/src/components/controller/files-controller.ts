import { type StatusRenderer, Task } from "@lit/task";
import { getLogger } from "@logtape/logtape";
import type { ReactiveController, ReactiveControllerHost } from "lit";

import type { FileItem } from "../../api";
import { fetchApi } from "../../util/fetchapi";
import { unwrap } from "../../util/result";

/**
 * 分類対象ファイル一覧を取得するコントローラ
 * GET /files を一度だけ実行する．
 */
export class FilesController implements ReactiveController {
	readonly #host: ReactiveControllerHost;

	readonly #apiBase: string;
	readonly #log = getLogger(["app", "api"]);

	readonly #getFilesTask: Task<readonly [], readonly FileItem[]>;

	constructor(host: ReactiveControllerHost, apiBase: string) {
		this.#host = host;
		this.#host.addController(this);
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

	get files(): readonly FileItem[] | undefined {
		return this.#getFilesTask.value ?? [];
	}

	render(renderFunctions: StatusRenderer<readonly FileItem[]>) {
		return this.#getFilesTask.render(renderFunctions);
	}

	hostConnected(): void {}
}
