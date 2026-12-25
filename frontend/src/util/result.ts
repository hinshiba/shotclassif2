export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export function ok<T>(value: T): { ok: true; value: T } {
	return { ok: true, value };
}

export function err<E>(error: E): { ok: false; error: E } {
	return { ok: false, error };
}

/** ResultをPromiseへ変換する */
export const unwrap = <T, E extends Error>(r: Result<T, E>): Promise<T> =>
	r.ok ? Promise.resolve(r.value) : Promise.reject(r.error);
