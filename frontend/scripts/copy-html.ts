// index.html を dist へコピーする（Windows でも確実に動くよう bun の API を使う）
import { mkdir } from "node:fs/promises";

await mkdir("dist", { recursive: true });
const src = Bun.file("src/index.html");
await Bun.write("dist/index.html", src);
console.log("copied src/index.html -> dist/index.html");
