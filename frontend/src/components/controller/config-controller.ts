import { Task } from "@lit/task";
import { getLogger } from "@logtape/logtape";
import type { ReactiveController, ReactiveControllerHost } from "lit";

import type { AppConfig } from "../../api";
import { fetchApi } from "../../util/fetchapi";
import { unwrap } from "../../util/result";

export class ConfigController implements ReactiveController {
	readonly #host: ReactiveControllerHost;

	readonly #apiBase;
	readonly #log = getLogger(["app", "api"]);
	readonly #getConfigTask: Task<readonly [], AppConfig>;

	#config: AppConfig | undefined = undefined;

	get config(): AppConfig {
		if (this.#config === undefined) {
			this.#log.error("read config before receive.");
			throw new Error("read config before receive.");
		}
		return this.#config;
	}

	constructor(host: ReactiveControllerHost, apiBase: string) {
		this.#host = host;
		this.#host.addController(this);
		this.#apiBase = apiBase;

		this.#getConfigTask = new Task(host, {
			task: async (_, { signal }) => {
				return fetchApi(`${this.#apiBase}/config`, "get", signal)
					.then(unwrap)
					.then(async (res) => (await res.json()) as AppConfig);
			},
			args: () => [] as const,
			onComplete: () => this.#log.debug("GET /config success."),
			onError: (e) => this.#log.error("GET /config failed.", { e }),
		});
	}

	hostConnected(): void {}

	hostDisconnected(): void {}

	hostUpdate(): void {}

	hostUpdated(): void {}
}
