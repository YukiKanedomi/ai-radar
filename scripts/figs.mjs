#!/usr/bin/env node
// 元記事の画像の候補を並べ、外から読み込めるか確かめ、目で見られるように手元へ落とす（2026-12-14・引用画像）。
// 使い方: node scripts/figs.mjs <記事のURL>        → 候補の一覧（番号・読めたか・種類・大きさ・alt・URL・落とした先）
//         node scripts/figs.mjs --check <画像URL>  → その1枚が外から読めるかだけ確かめる
// 画面は画像を写さず、元の場所から referrer なしで読み込む。だからここでも Referer を付けずに取りに行く。
// 落とした先（scripts/out/figs/）は選ぶために見るだけの場所で、コミットされない。
import { mkdirSync, writeFileSync, rmSync } from "node:fs";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const MAX = 12, MAX_BYTES = 4_000_000; // 4MB を超える画像（長い GIF など）はスマホに重いので「重い」と出す
const unesc = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const NOISE = /facebook\.com\/tr|avatar|emoji|\/icon|profile|\/topics\/|topic\.png|static\.zenn\.studio\/images|banner|badge|logo|sprite|\/assets\/|gravatar|shields\.io|\.svg(\?|$)/i;

async function probe(src) {
  try {
    const r = await fetch(src, { headers: { "User-Agent": UA }, redirect: "follow" });
    const type = (r.headers.get("content-type") || "").split(";")[0];
    if (!r.ok || !type.startsWith("image/")) return { ok: false, why: `HTTP ${r.status} ${type}` };
    const buf = Buffer.from(await r.arrayBuffer());
    return { ok: true, type, buf };
  } catch (e) { return { ok: false, why: e.message }; }
}

async function list(url) {
  // Reddit は投稿ページが読めないので、reddit-post.mjs と同じく /.rss の本文（最初の entry）から拾う
  const isReddit = /(^|\.)reddit\.com$/.test(new URL(url).hostname);
  const pageUrl = isReddit ? url.replace(/[?#].*$/, "").replace(/\/$/, "") + "/.rss" : url;
  const res = await fetch(pageUrl, { headers: { "User-Agent": UA } });
  if (!res.ok) { console.error(`HTTP ${res.status} ${pageUrl}`); return 1; }
  let html = await res.text();
  if (isReddit) html = unesc((html.match(/<entry>[\s\S]*?<\/entry>/) || [""])[0]);

  const attr = (tag, name) => { const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i")); return m ? unesc(m[2] ?? m[3]) : ""; };
  const seen = new Set(), cands = [];
  const add = (src, alt) => {
    if (!src || src.startsWith("data:")) return;
    let abs; try { abs = new URL(src, url).href; } catch { return; }
    if (!abs.startsWith("https://") || NOISE.test(abs) || seen.has(abs)) return;
    seen.add(abs); cands.push({ src: abs, alt });
  };
  for (const tag of html.match(/<img\b[^>]*>/gi) || []) {
    const w = Number(attr(tag, "width")), h = Number(attr(tag, "height"));
    if ((w && w < 200) || (h && h < 120)) continue; // 小さな飾り
    // srcset があれば、その1枚目を使う（Qiita は幅1400に縮めた版がここにある。元の置き場の原寸は 8MB の写真があった）
    add(attr(tag, "srcset").trim().split(/\s+/)[0] || attr(tag, "src") || attr(tag, "data-src"), attr(tag, "alt"));
  }
  if (isReddit) for (const m of html.match(/https:\/\/(?:i|preview)\.redd\.it\/[^\s"'<>]+/g) || []) add(unesc(m), "");

  rmSync("scripts/out/figs", { recursive: true, force: true });
  mkdirSync("scripts/out/figs", { recursive: true });
  if (!cands.length) { console.log("画像の候補なし（本文に画像が無いか、読めない形のページ）"); return 0; }
  let n = 0;
  for (const c of cands.slice(0, MAX)) {
    n++;
    const p = await probe(c.src);
    if (!p.ok) { console.log(`${n}. NG（外から読めない: ${p.why}） alt「${c.alt}」\n   ${c.src}`); continue; }
    const ext = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "image/avif": "avif" }[p.type] || "img";
    const file = `scripts/out/figs/${n}.${ext}`;
    writeFileSync(file, p.buf);
    console.log(`${n}. OK ${p.type} ${Math.round(p.buf.length / 1024)}KB${p.buf.length > MAX_BYTES ? "（重い。使わない）" : ""} alt「${c.alt}」\n   ${c.src}\n   見る: ${file}`);
  }
  if (cands.length > MAX) console.log(`（ほか ${cands.length - MAX} 枚は省いた）`);
  return 0;
}

const args = process.argv.slice(2);
if (args[0] === "--check") {
  const p = await probe(args[1] || "");
  console.log(p.ok ? `OK ${p.type} ${Math.round(p.buf.length / 1024)}KB${p.buf.length > MAX_BYTES ? "（重い）" : ""}` : `NG ${p.why}`);
  process.exitCode = p.ok ? 0 : 1;
} else if (!/^https?:\/\//.test(args[0] || "")) {
  console.error("usage: node scripts/figs.mjs <url> | --check <imageUrl>"); process.exitCode = 2;
} else process.exitCode = await list(args[0]);
