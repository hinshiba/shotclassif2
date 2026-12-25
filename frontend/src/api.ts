/** API の DTO 型定義．通信そのものは util/fetchapi と各 ReactiveController が担う． */

/** スワイプで分類できる方向 */
export type Direction = "left" | "right" | "down";

/** 分類先カテゴリ */
export interface CategoryConfig {
	readonly label: string;
}

/** GET /config のレスポンス */
export interface AppConfig {
	/** 存在する方向のみ含まれる */
	readonly categories: Partial<Record<Direction, CategoryConfig>>;
}

/** GET /files の要素 */
export interface FileItem {
	readonly id: string;
	readonly name: string;
	readonly kind: "image" | "other";
}
