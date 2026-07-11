import { configure, getConsoleSink, getLogger } from "@logtape/logtape";

// アプリ全体のロガー。category は ["app"]。
export const log = getLogger(["app"]);

let configured = false;

// logtape を console sink で初期化する。main.ts から一度だけ呼ぶ。
export async function setupLogging(): Promise<void> {
  if (configured) return;
  configured = true;
  await configure({
    sinks: { console: getConsoleSink() },
    loggers: [
      { category: ["app"], sinks: ["console"], lowestLevel: "debug" },
      { category: ["logtape", "meta"], sinks: ["console"], lowestLevel: "warning" },
    ],
  });
}
