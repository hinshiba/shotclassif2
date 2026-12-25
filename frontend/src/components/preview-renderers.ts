import { css, type CSSResult, html, type TemplateResult } from "lit";

import type { FileItem } from "../api";
import type { Preview, PreviewState } from "./controller/preview-controller";

/** 解決済みプレビューの描画関数 */
export type PreviewRenderer = (
	preview: Preview,
	file: FileItem,
) => TemplateResult;

/**
 * MIME のトップレベル型ごとの描画関数
 * 対応形式を増やすときはここへ追加し，必要な CSS を previewStyles へ足す．
 */
const RENDERERS: ReadonlyMap<string, PreviewRenderer> = new Map<
	string,
	PreviewRenderer
>([
	[
		"image",
		(preview, file) => html`<img src=${preview.url} alt=${file.name} />`,
	],
]);

/**
 * アイコンだけを見せる代替表示
 * ファイル名はカード側の figcaption が出すためここでは繰り返さない．
 */
function renderPlaceholder(icon: string): TemplateResult {
	return html`<div class="placeholder"><span>${icon}</span></div>`;
}

/** プレビュー取得状態から描画内容を返す */
export function renderPreview(
	state: PreviewState,
	file: FileItem,
): TemplateResult {
	switch (state.status) {
		case "ready": {
			// "image/png" のような値の前半だけで描画方法を選ぶ
			const kind = state.preview.mime.split("/")[0] ?? "";
			const renderer = RENDERERS.get(kind);
			return renderer === undefined
				? renderPlaceholder("📄")
				: renderer(state.preview, file);
		}
		case "none":
			return renderPlaceholder("📄");
		case "error":
			return renderPlaceholder("⚠");
		case "pending":
			return renderPlaceholder("…");
	}
}

/** renderPreview が返す DOM に対応するスタイル */
export const previewStyles: CSSResult = css`
	img {
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
		-webkit-user-drag: none;
		user-select: none;
		pointer-events: none;
	}

	.placeholder {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-md);
		padding: var(--space-lg);
		color: var(--color-text-muted);
		text-align: center;
		overflow-wrap: anywhere;
	}

	.placeholder span {
		font-size: 3rem;
		line-height: 1;
	}
`;
