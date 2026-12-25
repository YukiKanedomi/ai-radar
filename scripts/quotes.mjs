#!/usr/bin/env node
// 号の中の「」が、元記事に本当にある言葉かを照らす（2026-12-25）。
// 背景: 直近7号の56本を元記事と読み比べたら、直すべき14件のうち11件が「元記事に無い言葉を「」に入れていた」だった。
// 半分は題と添え書きで、本文では正しく引けていたのに、縮めるときに崩れていた。
// 使い方: node scripts/quotes.mjs [YYYY-MM-DD] [d1=https://… …]
//   日付を省くと最新号。連載の別の回やリポジトリの説明など、元記事のほかに読んだページは「記事ID=URL」で足す。
// 鳴っても発行は止めない（終了コードはいつも 0）。鳴ったら、近い所を見て元の言葉に貼り替えるか、かぎ括弧を外す。
// 見ない物: apply（うちの仮説）、画像の説明、英語など日本語でない元記事（訳なので必ず外れる）、本文が500字より少ない元記事。
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const issues = JSON.parse(readFileSync("data/issues.json", "utf8")).issues;
const day = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a));
const issue = day ? issues.find((i) => i.date === day) : issues[0];
if (!issue) { console.log(`${day} の号は無い`); process.exit(0); }
const more = args.map((a) => a.match(/^([dl]\d)=(https?:\/\/.+)$/)).filter(Boolean).map((m) => ({ id: m[1], url: m[2] }));

const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36" };
const get = async (u) => { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error("HTTP " + r.status); return r; };
const unesc = (s) => s.replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n))
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
const strip = (h) => unesc(h.replace(/<(script|style|svg|noscript)[\s\S]*?<\/\1>/gi, "")
  .replace(/<img[^>]*?alt="([^"]*)"[^>]*>/gi, " $1 ").replace(/<[a-z/!][^>]*>/gi, ""));
// 元記事の文字。note・Zenn・Qiita・DEV は公開の API から（ページの HTML だと本文が欠けることがある）
async function textOf(url) {
  let m;
  if ((m = url.match(/note\.com\/[^/]+\/n\/(\w+)/))) { const j = (await (await get("https://note.com/api/v3/notes/" + m[1])).json()).data; return j.name + "\n" + strip(j.body || ""); }
  if ((m = url.match(/zenn\.dev\/[^/]+\/articles\/([\w-]+)/))) { const j = (await (await get("https://zenn.dev/api/articles/" + m[1])).json()).article; return j.title + "\n" + strip(j.body_html || ""); }
  if ((m = url.match(/qiita\.com\/[^/]+\/items\/(\w+)/))) { const j = await (await get("https://qiita.com/api/v2/items/" + m[1])).json(); return j.title + "\n" + strip(j.rendered_body || ""); }
  if ((m = url.match(/dev\.to\/([^/]+\/[^/?#]+)/))) { const j = await (await get("https://dev.to/api/articles/" + m[1])).json(); return j.title + "\n" + strip(j.body_html || ""); }
  const raw = await (await get(url)).text(), a = raw.match(/<article[\s\S]*<\/article>/i) || raw.match(/<main[\s\S]*<\/main>/i);
  return (raw.match(/<title>([\s\S]*?)<\/title>/i) || ["", ""])[1] + "\n" + strip(a ? a[0] : raw);
}
// 全角半角・空白・記号の違いは同じと見なす
const loose = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/[\s、。，．・,.!?:;…「」『』()\[\]【】"'“”‘’`*#|\-‐‑‒–—―−ー~〜～/＝=<>→]/g, "");
const clean = (s) => String(s || "").replace(/\*\*|==/g, "").replace(/^## /gm, "").replace(/^\[図\d\]$/gm, "");
// いちばん外側の「」『』と、その前後
function quotesIn(s) {
  const out = [], st = [];
  for (let i = 0; i < s.length; i++) {
    if ("「『".includes(s[i])) st.push(i);
    else if ("」』".includes(s[i]) && st.length) { const b = st.pop(); if (!st.length) out.push({ q: s.slice(b + 1, i), pre: s.slice(Math.max(0, b - 14), b), post: s.slice(i + 1, i + 11) }); }
  }
  return out;
}
// 元の文の中で、いちばん長く重なる所
function near(a, b) {
  let best = 0, end = 0, prev = new Uint16Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Uint16Array(b.length + 1);
    for (let j = 1; j <= b.length; j++) if (a[i - 1] === b[j - 1]) { cur[j] = prev[j - 1] + 1; if (cur[j] > best) { best = cur[j]; end = j; } }
    prev = cur;
  }
  return b.slice(Math.max(0, end - best - 20), end + 20);
}

const items = [...issue.deep, ...issue.log], src = {}, skip = [];
const byHost = {};
for (const x of [...items.map((a) => ({ id: a.id, url: a.url, main: true })), ...more]) (byHost[new URL(x.url).host] ||= []).push(x);
await Promise.all(Object.values(byHost).map(async (list) => { // 同じ相手には1.3秒あける
  for (const [n, x] of list.entries()) {
    if (n) await new Promise((r) => setTimeout(r, 1300));
    try { const t = await textOf(x.url); (src[x.id] ||= []).push(t); if (x.main) src[x.id].main = t; } catch (e) { skip.push(`${x.id}（取れない: ${e.message}）`); }
  }
}));

let seen = 0, miss = 0;
const all = loose(Object.values(src).flat().join("\n"));
function check(where, value, L) {
  for (const { q, pre, post } of quotesIn(clean(value))) {
    const l = loose(q); seen++;
    if (!l || L.includes(l)) continue;
    miss++; console.log(`${where}: …${pre}「${q}」${post}…\n    元記事の近い所: …${near(l, L)}…`);
  }
}
for (const a of items) {
  const main = src[a.id]?.main;
  if (!main) continue;
  if (loose(main).length < 500) { skip.push(`${a.id}（元の文字が少ない）`); continue; }
  if ((main.match(/[ぁ-んァ-ヶ一-龠]/g) || []).length / main.length < 0.05) { skip.push(`${a.id}（日本語でない）`); continue; }
  const L = loose(src[a.id].join("\n"));
  for (const f of ["head", "dek", "titleJa", "summary", "note", "whyHead", "why"]) if (a[f]) check(`${a.id} ${f}`, a[f], L);
}
if (!skip.length) check("号の headline", issue.headline, all); // 見なかった記事があると headline は判断できない
console.log(`第${issue.no}号 ${issue.date}: 「」${seen}か所のうち、元記事に見つからない物 ${miss}${skip.length ? `／見なかった記事: ${skip.join("、")}` : ""}`);
