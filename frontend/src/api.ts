import { log } from "./logger.js";

export type Direction = "left" | "right" | "down";

export interface CategoryConfig {
  label: string;
}

export interface AppConfig {
  // 存在する方向のみ含まれる
  categories: Partial<Record<Direction, CategoryConfig>>;
}

export interface FileItem {
  id: string;
  name: string;
  kind: "image" | "other";
}

// 分類 API が失敗したときに投げるエラー。HTTP ステータスとサーバのメッセージを保持する。
export class ClassifyError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ClassifyError";
  }
}

async function readErrorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string };
    if (body && typeof body.error === "string") return body.error;
  } catch {
    // JSON でない場合は無視
  }
  return `HTTP ${res.status}`;
}

export async function fetchConfig(): Promise<AppConfig> {
  const res = await fetch("/api/config");
  if (!res.ok) throw new Error(`config の取得に失敗しました (HTTP ${res.status})`);
  const data = (await res.json()) as AppConfig;
  log.debug("config を取得しました", { categories: Object.keys(data.categories) });
  return data;
}

export async function fetchFiles(): Promise<FileItem[]> {
  const res = await fetch("/api/files");
  if (!res.ok) throw new Error(`files の取得に失敗しました (HTTP ${res.status})`);
  const data = (await res.json()) as FileItem[];
  log.debug("files を取得しました", { count: data.length });
  return data;
}

// プレビュー画像を Object URL として取得する。非画像 (204) は null を返す。
// 返した URL は不要になったら revokePreview で解放すること。
export async function fetchPreview(id: string): Promise<string | null> {
  const res = await fetch(`/api/files/${id}/preview`);
  if (res.status === 204) return null;
  if (!res.ok) throw new Error(`preview の取得に失敗しました (HTTP ${res.status})`);
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export function revokePreview(url: string | null): void {
  if (url) URL.revokeObjectURL(url);
}

// ファイルを指定方向へ分類する。成功時 204。失敗時 ClassifyError を投げる。
export async function classify(id: string, direction: Direction): Promise<void> {
  const res = await fetch(`/api/files/${id}/classify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ direction }),
  });
  if (res.status === 204) return;
  const message = await readErrorMessage(res);
  throw new ClassifyError(message, res.status);
}
