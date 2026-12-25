import { type StatusRenderer, Task } from "@lit/task";
import { getLogger } from "@logtape/logtape";
import type { ReactiveControllerHost } from "lit";

import type { AppConfig } from "../../api";
import { fetchApi } from "../../util/fetchapi";
import { unwrap } from "../../util/result";

/** 未取得時に返す設定．参照を安定させるため定数にする */
const NO_CONFIG: AppConfig = Object.freeze({ categories: {} });

/**
 * 設定を取得するコントローラ
 * GET /config を一度だけ実行する．
 */
export class ConfigController {
	readonly #host: ReactiveControllerHost;

	readonly #apiBase: string;
	readonly #log = getLogger(["app", "api"]);

	readonly #getConfigTask: Task<readonly [], AppConfig>;

	constructor(host: ReactiveControllerHost, apiBase: string) {
		// Task が自身をコントローラとしてホストへ登録する
		this.#host = host;
		this.#apiBase = apiBase;

		this.#getConfigTask = new Task(this.#host, {
			task: async (_, { signal }) =>
				fetchApi(`${this.#apiBase}/config`, "get", signal)
					.then(unwrap)
					.then(async (res) => (await res.json()) as AppConfig),
			args: () => [] as const,
			onComplete: () => this.#log.debug("GET /config success."),
			onError: (e) => this.#log.error("GET /config failed.", { e }),
		});
	}

	/** 取得済みの設定．未取得なら空の設定 */
	get config(): AppConfig {
		return this.#getConfigTask.value ?? NO_CONFIG;
	}

	get categories(): AppConfig["categories"] {
		return this.config.categories;
	}

	/** 取得状態ごとの描画を振り分ける */
	render<T extends StatusRenderer<AppConfig>>(renderFunctions: T) {
		return this.#getConfigTask.render(renderFunctions);
	}
}
