import { Task } from "@lit/task";
import { getLogger } from "@logtape/logtape";
import type { ReactiveController, ReactiveControllerHost } from "lit";

import type { FileItem } from "../../api";
import { fetchApi } from "../../util/fetchapi";
import { unwrap } from "../../util/result";

export class FilesController implements ReactiveController {
	readonly #host: ReactiveControllerHost;

	readonly #apiBase;
	readonly #log = getLogger(["app", "api"]);
	readonly #getFilesTask: Task<readonly [], FileItem[]>;

	#fileItems: FileItem[] = [];

	get fileItems(): FileItem[] {
		return this.#fileItems;
	}

	constructor(host: ReactiveControllerHost, apiBase: string) {
		this.#host = host;
		this.#host.addController(this);
		this.#apiBase = apiBase;

		this.#getFilesTask = new Task(host, {
			task: async (_, { signal }) => {
				return fetchApi(`${this.#apiBase}/files`, "get", signal)
					.then(unwrap)
					.then(async (res) => (await res.json()) as FileItem[]);
			},
			args: () => [] as const,
			onComplete: () => this.#log.debug("GET /files success."),
			onError: (e) => this.#log.error("GET /files failed.", { e }),
		});
	}

	hostConnected(): void {}

	hostDisconnected(): void {}

	hostUpdate(): void {}

	hostUpdated(): void {}
}
