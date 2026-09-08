import { type StatusRenderer, Task } from "@lit/task";
import { getLogger } from "@logtape/logtape";
import type { ReactiveController, ReactiveControllerHost } from "lit";

import type { AppConfig } from "../../api";
import { fetchApi } from "../../util/fetchapi";
import { unwrap } from "../../util/result";

/**
 * 設定を取得するコントローラ
 * GET /config を一度だけ実行する．
 */
export class ConfigController implements ReactiveController {
	readonly #host: ReactiveControllerHost;

	readonly #apiBase: string;
	readonly #log = getLogger(["app", "api"]);

	readonly #getConfigTask: Task<readonly [], AppConfig>;

	constructor(host: ReactiveControllerHost, apiBase: string) {
		this.#host = host;
		this.#host.addController(this);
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

	get config(): AppConfig | undefined {
		return this.#getConfigTask.value;
	}

	get categories(): AppConfig["categories"] | undefined {
		return this.config?.categories;
	}

	render(renderFunctions: StatusRenderer<AppConfig>) {
		return this.#getConfigTask.render(renderFunctions);
	}

	hostConnected(): void {}
}
