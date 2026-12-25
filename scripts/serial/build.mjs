#!/usr/bin/env node
// 作品の元（scripts/serial/<作品>/NN.src.html）に、道具箱と材料を差し込んで1つの HTML にする。
//   node scripts/serial/build.mjs kane 2        → scripts/out/s/kane-02.html（検査用）
//   node scripts/serial/build.mjs kane 2 --put  → serial/kane/02.json（アプリが読む形）
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
const pad = (n) => String(n).padStart(2, "0");
export function build(slug, n, src = readFileSync(`scripts/serial/${slug}/${pad(n)}.src.html`, "utf8")) {
  const dir = `scripts/serial/${slug}`, read = (f) => existsSync(`${dir}/${f}`) ? readFileSync(`${dir}/${f}`, "utf8") : null;
  const data = read(`${pad(n)}.data.json`) ?? read("material.json"); // 回ごとの材料があればそれ、無ければ作品の材料
  const safe = (s) => s.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--"); // <script> の中に置くので、閉じタグに見える文字だけ避ける
  if (src.includes("/*DATA*/null") && !data) throw new Error("材料が無い");
  return src.replace("/*DATA*/null", () => safe(data)).replace("/*ENGINE*/", () => safe(["engine.js", "parts.js"].map((f) => read(f) || "").join("\n")));
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , slug, n, put] = process.argv, html = build(slug, n);
  mkdirSync("scripts/out/s", { recursive: true }); mkdirSync(`serial/${slug}`, { recursive: true });
  const out = put === "--put" ? `serial/${slug}/${pad(n)}.json` : `scripts/out/s/${slug}-${pad(n)}.html`;
  writeFileSync(out, put === "--put" ? JSON.stringify({ html }) + "\n" : html); console.log(out, Math.round(html.length / 1000) + "KB");
}
