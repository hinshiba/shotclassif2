import { getLogger } from "@logtape/logtape";

import { err, ok, type Result } from "./result";

const log = getLogger(["api"]);

/** リクエストのタイムアウト時間 */
const REQUEST_TIMEOUT_MS = 10_000;

/** このモジュールが返すResultの別名 */
export type ApiResult<T> = Result<T, ApiError>;

/** Api呼出しの失敗内容 */
export type ApiFailure =
	| { readonly kind: "client" | "server"; readonly status: number }
	| { readonly kind: "timeout" | "network" | "abort" | "other" };

/** Api呼出しで発生しうるエラー */
export class ApiError extends Error {
	override readonly name = "ApiError";

	constructor(
		readonly failure: ApiFailure,
		readonly method: string,
		readonly path: string,
		options?: ErrorOptions,
	) {
		// 標準のmessageを自動生成して埋める
		const tail = "status" in failure ? failure.status : failure.kind;
		super(`${method} ${path} failed. ${tail}`, options);
	}
}

export type ApiErrorKind = ApiFailure["kind"];

/**
 * エラーログを出力し，ApiErrorを持つerrを生成する
 */
function apiError(
	failure: ApiFailure,
	method: string,
	path: string,
	cause?: unknown,
): ApiResult<never> {
	log.error("{method} {path} failed. status: {status}.", {
		method,
		path,
		status: "status" in failure ? failure.status : failure.kind,
	});
	return err(new ApiError(failure, method, path, { cause }));
}

/**
 * API を呼び出す
 * bodyを渡した場合のみ JSON として送信する
 */
export function fetchApi(
	path: string,
	method: "get" | "post",
	signal: AbortSignal,
	body?: unknown,
): Promise<ApiResult<Response>> {
	return fetch(path, {
		method,
		signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
		...(body === undefined
			? {}
			: {
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
				}),
	}).then(
		async (res) => {
			if (!res.ok) {
				const kind: ApiErrorKind = res.status < 500 ? "client" : "server";
				const body = await res.text().catch(() => undefined);
				return apiError({ kind, status: res.status }, method, path, body);
			}
			return ok(res);
		},
		(e) => {
			if (e instanceof DOMException) {
				if (e.name === "TimeoutError") {
					return apiError({ kind: "timeout" }, method, path, e);
				}

				if (e.name === "AbortError") {
					return apiError({ kind: "abort" }, method, path, e);
				}
			}

			if (e instanceof TypeError) {
				return apiError({ kind: "network" }, method, path, e);
			}

			return apiError({ kind: "other" }, method, path, e);
		},
	);
}
