import { setupLogging, log } from "./logger.js";

// ログを初期化してからコンポーネントを登録する。
// shot-app は接続時に読み込みログを出すため、先に logtape を構成しておく。
await setupLogging();
log.info("フロントエンド起動");

await import("./components/shot-app.js");
