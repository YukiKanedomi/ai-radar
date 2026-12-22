#!/usr/bin/env node
// AI活用レーダー 候補収集スクリプト
// 8源（Hacker News / Zenn / Qiita / note / はてなブックマーク / DEV / GitHub / YouTube）＋YouTube検索発見から候補を集め、
// scripts/out/candidates-YYYY-MM-DD.json に保存する。外部依存なし（Node 18+ fetch）。
// YouTube の字幕は scripts/yt-transcript.mjs で選定時に読む。
// Reddit は 2026-12-22 に外した（11月下旬からフィードが 404/429 を返し、候補がほぼ0本だった。無理に取りに行かない）。

import { writeFileSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const UA = { "User-Agent": "ai-radar/1.0 (personal news digest; contact: github.com/YukiKanedomi)" };
const today = new Date();
const ymd = (d) => d.toISOString().slice(0, 10);

const ZENN_TOPICS = ["ai", "claudecode", "%E7%94%9F%E6%88%90ai", "%E5%80%8B%E4%BA%BA%E9%96%8B%E7%99%BA"]; // 生成ai / 個人開発（作ってみた系の供給源・2026-08-09追加）
const QIITA_QUERIES = ["tag:生成AI", "tag:ClaudeCode", "tag:個人開発 tag:生成AI"]; // AND検索可（2026-08-09 実測済み）
// note のタグ（2026-12-22 追加。暮らし・手作り・非エンジニアの体験談が多い）。broad=AI 以外の記事も流れるタグは、題か冒頭に AI の語がある物だけ通す
const NOTE_TAGS = [{ t: "AIで作ってみた" }, { t: "ClaudeCode" }, { t: "バイブコーディング" }, { t: "電子工作", broad: true }, { t: "3Dプリンター", broad: true }, { t: "個人開発", broad: true }];
const HATENA_QUERIES = ["Claude Code", "AI 作った", "Codex"]; // 3人以上がブックマークした記事の題を引く
const DEV_TAGS = ["ai", "showdev"];
// YouTube: チャンネルRSS方式（キー不要）。ID実在とRSS疎通は2026-07-18 / 2026-09-12 に検証済み。
// 追加時は動画の watch ページHTMLから "channelId":"UC..." を取り（@handle ページは取れないことがある）、
// feeds/videos.xml でチャンネル名と最新動画を必ず目視確認する（ハンドル推測は別チャンネルを掴む事故あり）。
// type: 個人=自分の活用・作品を語る人（最優先）/ 解説=手口の解説 / ニュース=週次まとめ系（号に1本まで）
// days: 遡る日数（個人は投稿が疎なので30日）。filter: 混合チャンネルはAI関連タイトルのみ通す。
const AI_TITLE = /\bAI\b|Claude|ChatGPT|Codex|GPT|Gemini|エージェント|生成AI|LLM|自動化/; // 大文字小文字を区別（/i だと AirPods・Fitbit Air を拾う。2026-09-12 実測）
const YT_CHANNELS = [
  // 個人の活用・作品（2026-09-12 オーナー指定の5本から）
  { id: "UCIB6sLX_RdbgpG1tZiB4khQ", name: "だるまと赤べこ", type: "個人", days: 30 },                        // AIにゲームを作らせて遊ぶ
  { id: "UCz0SS4o79KmEdaHUSZ0XWCQ", name: "建築 AI Studio", type: "個人", days: 30 },                        // 建築業の現場でAIを使う
  { id: "UCho69xUaQCXBNyaCbkhtSjg", name: "ミヤマの資料室", type: "個人", days: 30, filter: AI_TITLE },      // 記録・生活系。AI回のみ
  { id: "UC9AuyS7U4PxeDSNMJ2srarA", name: "AIでサボろうチャンネル", type: "個人", days: 30 },                // 非エンジニア向けのやさしい話
  { id: "UCzH-IRXHeF4jox0P4qBxWAQ", name: "monograph/ 堀口英剛", type: "個人", days: 14, filter: AI_TITLE }, // ガジェット系。AI回のみ
  // 手口の解説（英語）
  { id: "UC_x36zCEGilGpB1m-V4gmjg", name: "IndyDevDan", type: "解説" },   // Claude Code/agentic
  { id: "UCMwVTLZIRRUyyVrkjDpn4pA", name: "Cole Medin", type: "解説" },   // エージェント/自動化
  { id: "UCrXSVX9a1mj8l0CMLwKgMVw", name: "AI Jason", type: "解説" },     // エージェント実装
  // ニュース・動向（量産型に寄りやすいので号に1本まで）
  { id: "UCsBjURrPoezykLs9EqgamOA", name: "Fireship", type: "ニュース" },     // 開発文化・新技術
  { id: "UChpleBmo18P08aKCIgti38g", name: "Matt Wolfe", type: "ニュース" },   // AIツールニュース
  { id: "UCIgnGlGkVRhd4qNFcEwLL4A", name: "AI Search", type: "ニュース" },    // ツール発掘
  { id: "UCNJ1Ymd5yFuUPtn21xtRbbw", name: "AI Explained", type: "ニュース" }, // モデル動向解説
  // 撤去: ClaudeCodeチャンネル（56号で採用0。全動画がLINE誘導・顧問販売つきで毎回除外されていた）
];
// YouTube 検索発見（キー不要・検索結果ページの ytInitialData を読む。2026-09-12 実測）。
// 狙いは「本人の仕事や生活に根ざした一人称の体験談」（オーナーが良いと挙げた5本の共通属性）。
// タイトルに AI と無い動画が多いので、ツール名（Claude Code / Codex / Claude）＋体験の言葉で引く。
// 月内・視聴数順の1パス（週・新着順は無関係な中国語ドラマ等を大量に返したので 2026-09-12 に撤去）。量産型はタイトルで落とす。
const YT_SEARCH_QUERIES = [
  "Claude Code 作らせてみた", "Claude Code 自作 ツール", "Codex 使ってみた", "Claude Code 非エンジニア",
  "AIに作らせた ゲーム", "Claude 1ヶ月 使って", "Claude Code 生活 変わった", "Claude Code 仕事 任せてみた",
  "AI 自作 アプリ", "Claude 使ってみた",
];
const YT_SEARCH_PASSES = [
  { label: "月・視聴数順", sp: "CAMSBAgDEAE%253D" },
];
const YT_SEARCH_MIN_VIEWS = 1500;
const YT_SEARCH_MIN_SEC = 240; // 4分未満は除外（Shorts・宣伝）
// 量産型講座・煽り・収益系のタイトル語（該当は候補にしない。2026-09-12 実測で決めた語）
const YT_NOISE_TITLE = /完全ガイド|完全解説|徹底解説|超解説|\d+選|TOP\d+|神活用|神AI|裏技|最初の一歩|初心者向け|入門|使い方解説|始め方|保存版|講座|LINE|副業|稼ぐ|月収|収益化|速報|まとめ|ニュース|驚愕|凄すぎ|ヤバすぎ|ぶっ壊れ|高過ぎ/;

async function jget(url, extraHeaders = {}) {
  const res = await fetch(url, { headers: { ...UA, ...extraHeaders } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}
async function tget(url) {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- Hacker News (Algolia): 過去24hの高得点ストーリー ---
async function hackernews() {
  const out = [];
  const since = Math.floor((Date.now() - 24 * 3600 * 1000) / 1000);
  const queries = ["AI", "LLM", "Claude", "agent"];
  for (const q of queries) {
    try {
      const j = await jget(`https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=story&numericFilters=created_at_i%3E${since},points%3E30&hitsPerPage=15`);
      for (const h of j.hits) {
        out.push({
          source: "Hacker News",
          title: h.title,
          url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
          discussUrl: `https://news.ycombinator.com/item?id=${h.objectID}`,
          score: h.points,
          comments: h.num_comments,
          publishedAt: h.created_at,
          excerpt: "",
        });
      }
    } catch (e) { console.error(`[hn:${q}] ${e.message}`); }
  }
  return out;
}

// --- Zenn: トピックフィード(RSS) ---
function parseRss(xml, sourceName) {
  const items = [];
  const blocks = xml.match(/<item[ >][\s\S]*?<\/item>|<entry>[\s\S]*?<\/entry>/g) || [];
  for (const b of blocks) {
    const pick = (tag) => {
      const m = b.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`));
      return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, "").trim() : "";
    };
    const linkAttr = b.match(/<link[^>]*href="([^"]+)"/);
    const url = linkAttr ? linkAttr[1] : pick("link");
    if (!url) continue;
    items.push({
      source: sourceName,
      title: pick("title"),
      url,
      score: null,
      comments: null,
      publishedAt: pick("pubDate") || pick("published") || pick("dc:date") || "",
      excerpt: (pick("description") || pick("content")).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300),
    });
  }
  return items;
}
async function zenn() {
  const out = [];
  for (const t of ZENN_TOPICS) {
    try {
      const xml = await tget(`https://zenn.dev/topics/${t}/feed`);
      out.push(...parseRss(xml, "Zenn"));
    } catch (e) { console.error(`[zenn:${t}] ${e.message}`); }
  }
  // 48h以内のみ
  const cutoff = Date.now() - 48 * 3600 * 1000;
  return out.filter((i) => !i.publishedAt || new Date(i.publishedAt).getTime() > cutoff);
}

// --- note / はてなブックマーク / DEV（2026-12-22 追加。どれも公開フィード・公開API・キー不要） ---
const unent = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const tidy = (i) => ({ ...i, title: unent(i.title), excerpt: unent(i.excerpt) });
const within = (hours) => (i) => new Date(i.publishedAt).getTime() > Date.now() - hours * 3600 * 1000;
const NOISE_TITLE = /完全ガイド|完全解説|徹底解説|\d+選|初心者向け|入門|始め方|保存版|講座|セミナー|副業|稼ぐ|稼げ|月収|収益化|速報|%OFF|ニュース/;
async function note() {
  const out = [];
  for (const { t, broad } of NOTE_TAGS) {
    try {
      const items = parseRss(await tget(`https://note.com/hashtag/${encodeURIComponent(t)}/rss`), "note").map(tidy);
      out.push(...items.filter((i) => !NOISE_TITLE.test(i.title) && (!broad || AI_TITLE.test(i.title + i.excerpt))));
    } catch (e) { console.error(`[note:${t}] ${e.message}`); }
    await sleep(1000);
  }
  return out.filter(within(48));
}
async function hatena() {
  const out = [];
  for (const [n, q] of HATENA_QUERIES.entries()) {
    try {
      if (n) await sleep(5000); // robots.txt の Crawl-delay: 5
      const xml = await tget(`https://b.hatena.ne.jp/q/${encodeURIComponent(q)}?mode=rss&target=title&sort=recent&users=3`);
      out.push(...parseRss(xml, "はてなブックマーク").map(tidy));
    } catch (e) { console.error(`[hatena:${q}] ${e.message}`); }
  }
  // ほかの源で直接取っている場所は除く
  return out.filter((i) => within(72)(i) && !/\/\/(www\.)?(zenn\.dev|qiita\.com|note\.com|github\.com|youtube\.com)\//.test(i.url) && !NOISE_TITLE.test(i.title));
}
async function devto() {
  const out = [];
  for (const t of DEV_TAGS) {
    try {
      for (const a of await jget(`https://dev.to/api/articles?tag=${t}&top=2&per_page=15`)) {
        if (a.public_reactions_count < 10) continue;
        out.push({ source: "DEV", title: a.title, url: a.url, score: a.public_reactions_count, comments: a.comments_count, publishedAt: a.published_at, excerpt: a.description || "" });
      }
    } catch (e) { console.error(`[dev:${t}] ${e.message}`); }
  }
  return out;
}

// --- Qiita: タグ別新着（公開API・認証なし60req/h） ---
async function qiita() {
  const out = [];
  for (const q of QIITA_QUERIES) {
    try {
      const j = await jget(`https://qiita.com/api/v2/items?page=1&per_page=15&query=${encodeURIComponent(q)}`);
      for (const a of j) {
        out.push({
          source: "Qiita",
          title: a.title,
          url: a.url,
          score: a.likes_count,
          comments: a.comments_count,
          publishedAt: a.created_at,
          excerpt: (a.body || "").replace(/[#`\-\*\|]/g, "").slice(0, 300),
        });
      }
    } catch (e) { console.error(`[qiita:${q}] ${e.message}`); }
  }
  const cutoff = Date.now() - 48 * 3600 * 1000;
  return out.filter((i) => new Date(i.publishedAt).getTime() > cutoff);
}

// --- GitHub: 直近1週間に作られた注目AIリポジトリ ---
async function github() {
  const out = [];
  const weekAgo = ymd(new Date(Date.now() - 7 * 24 * 3600 * 1000));
  try {
    const j = await jget(
      `https://api.github.com/search/repositories?q=${encodeURIComponent(`created:>${weekAgo} topic:ai`)}&sort=stars&order=desc&per_page=15`,
      { Accept: "application/vnd.github+json" }
    );
    for (const r of j.items) {
      if (r.stargazers_count < 30) continue;
      out.push({
        source: "GitHub",
        title: `${r.full_name} — ${r.description || ""}`.slice(0, 200),
        url: r.html_url,
        score: r.stargazers_count,
        comments: null,
        publishedAt: r.created_at,
        excerpt: (r.description || "").slice(0, 300),
      });
    }
  } catch (e) { console.error(`[github] ${e.message}`); }
  return out;
}

// --- YouTube: チャンネルRSS（既定は直近7日・個人チャンネルは30日・視聴数つき） ---
async function youtube() {
  const out = [];
  for (const ch of YT_CHANNELS) {
    const cutoff = Date.now() - (ch.days || 7) * 24 * 3600 * 1000;
    try {
      const xml = await tget(`https://www.youtube.com/feeds/videos.xml?channel_id=${ch.id}`);
      const blocks = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
      for (const b of blocks) {
        const pick = (re) => { const m = b.match(re); return m ? m[1] : ""; };
        const videoId = pick(/<yt:videoId>([^<]+)<\/yt:videoId>/);
        const published = pick(/<published>([^<]+)<\/published>/);
        if (!videoId || new Date(published).getTime() < cutoff) continue;
        // Shorts除外の素朴な判定（タイトルの#shortsのみ。URL判定はRSSからは不可）
        const title = pick(/<title>([^<]+)<\/title>/);
        if (/#shorts/i.test(title)) continue;
        if (ch.filter && !ch.filter.test(title)) continue;
        out.push({
          source: "YouTube",
          channel: ch.name,
          channelType: ch.type,
          title,
          url: `https://www.youtube.com/watch?v=${videoId}`,
          videoId,
          thumb: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          score: Number(pick(/views="(\d+)"/)) || null, // score=視聴数（収集時点）
          comments: null,
          publishedAt: published,
          excerpt: pick(/<media:description>([\s\S]*?)<\/media:description>/).replace(/\s+/g, " ").trim().slice(0, 300),
        });
      }
    } catch (e) { console.error(`[youtube:${ch.name}] ${e.message}`); }
  }
  return out;
}

// --- YouTube 検索発見: 今週・視聴数順の検索結果ページから、登録外の個人投稿を拾う ---
function parseDurationSec(s) { // "1:02:33" / "12:34"
  const p = String(s || "").split(":").map(Number);
  if (p.some(isNaN) || !p.length) return 0;
  return p.reduce((a, n) => a * 60 + n, 0);
}
function approxPublished(txt) { // "3 時間前" / "2 日前" / "1 週間前" → 収集時刻からの概算ISO
  const m = String(txt || "").match(/(\d+)\s*(分|時間|日|週間)/);
  if (!m) return "";
  const unit = { 分: 60e3, 時間: 3600e3, 日: 86400e3, 週間: 7 * 86400e3 }[m[2]];
  return new Date(Date.now() - Number(m[1]) * unit).toISOString();
}
async function ytSearchPage(q, sp) {
  const res = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=${sp}`, {
    headers: { "User-Agent": BROWSER_UA, "Accept-Language": "ja", Cookie: "CONSENT=YES+cb; SOCS=CAI; PREF=hl=ja&gl=JP" },
  });
  if (!res.ok) throw new Error(`${res.status}`);
  const html = await res.text();
  const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  if (!m) throw new Error("ytInitialData not found");
  const vids = [];
  (function walk(o) {
    if (!o || typeof o !== "object") return;
    if (o.videoRenderer) { vids.push(o.videoRenderer); return; }
    for (const k in o) walk(o[k]);
  })(JSON.parse(m[1]));
  return vids;
}
// 表示タイトルは YouTube が日本語へ自動翻訳していることがある。oEmbed の原題と比べて言語を判定する
async function ytOriginalTitle(videoId) {
  try {
    const j = await jget(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`);
    return j.title || "";
  } catch { return ""; }
}
async function youtubeSearch() {
  const found = new Map();
  let first = true;
  for (const pass of YT_SEARCH_PASSES) {
    for (const q of YT_SEARCH_QUERIES) {
      try {
        if (!first) await sleep(1200);
        first = false;
        for (const v of await ytSearchPage(q, pass.sp)) {
          const views = Number(String(v.viewCountText?.simpleText || "").replace(/[^\d]/g, "")) || 0;
          const sec = parseDurationSec(v.lengthText?.simpleText);
          const title = v.title?.runs?.[0]?.text || "";
          if (!v.videoId || views < YT_SEARCH_MIN_VIEWS || sec < YT_SEARCH_MIN_SEC || YT_NOISE_TITLE.test(title)) continue;
          if (found.has(v.videoId)) continue;
          found.set(v.videoId, {
            source: "YouTube",
            channel: v.ownerText?.runs?.[0]?.text || "",
            channelType: "検索発見", // 登録外。個人の体験談かどうかは選定側が字幕を読んで判断する
            query: q,
            pass: pass.label,
            title,
            url: `https://www.youtube.com/watch?v=${v.videoId}`,
            videoId: v.videoId,
            thumb: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
            score: views,
            comments: null,
            durationSec: sec,
            publishedAt: approxPublished(v.publishedTimeText?.simpleText),
            excerpt: (v.detailedMetadataSnippets?.[0]?.snippetText?.runs || []).map((r) => r.text).join("").replace(/\s+/g, " ").slice(0, 300),
          });
        }
      } catch (e) { console.error(`[youtube-search:${pass.label}:${q}] ${e.message}`); }
    }
  }
  // 原題で言語判定（翻訳タイトルの英語動画を「日本語」と誤認しないため）
  for (const v of found.values()) {
    await sleep(250);
    const orig = await ytOriginalTitle(v.videoId);
    v.titleOriginal = orig || v.title;
    v.titleTranslated = !!orig && orig !== v.title;
    v.lang = /[぀-ゟ゠-ヿ]/.test(v.titleOriginal) ? "ja" : "other"; // かなを含むものだけ日本語（漢字のみは中国語の可能性）
  }
  return [...found.values()];
}

// --- main ---
const results = await Promise.all([hackernews(), zenn(), qiita(), note(), hatena(), devto(), github(), youtube(), youtubeSearch()]);
let all = results.flat();

// URL重複除去
const seen = new Set();
all = all.filter((i) => {
  // YouTubeは ?v= が本体なのでvideoIdをキーにする（クエリ除去すると全動画が同一URLに潰れる）
  const key = i.videoId ? `yt:${i.videoId}` : i.url.replace(/[?#].*$/, "").replace(/\/$/, "");
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
});

const outDir = join(__dirname, "out");
mkdirSync(outDir, { recursive: true });
const outPath = join(outDir, `candidates-${ymd(today)}.json`);
writeFileSync(outPath, JSON.stringify({ collectedAt: today.toISOString(), count: all.length, items: all }, null, 1));

const bySource = {};
for (const i of all) bySource[i.source] = (bySource[i.source] || 0) + 1;
console.log(`candidates: ${all.length}件 → ${outPath}`);
console.log(Object.entries(bySource).map(([k, v]) => `${k}: ${v}`).join(" / "));

// --- 止まった収集源の見張り（2026-12-22）: Reddit が1か月0本だったのに、だれも気づかなかった。
// 3日続けて0本の源を data/status.json に書く（画面が本人の端末にだけ出す）。run-daily.ps1 は3日目に job-alerts.md へも1行書く
const SOURCES = ["Hacker News", "Zenn", "Qiita", "note", "はてなブックマーク", "DEV", "GitHub", "YouTube"];
const files = readdirSync(outDir).filter((f) => /^candidates-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().reverse();
const days = files.map((f) => new Set(JSON.parse(readFileSync(join(outDir, f), "utf8")).items.map((i) => i.source)));
const silent = [];
for (const s of SOURCES) {
  let n = 0;
  while (n < days.length && !days[n].has(s)) n++;
  if (n >= 3 && n < days.length) silent.push({ source: s, days: n }); // 一度も取れていない源（足したばかり）は数えない
}
writeFileSync(join(__dirname, "..", "data", "status.json"), JSON.stringify({ checkedAt: today.toISOString(), silent }, null, 1) + "\n");
if (silent.length) console.log(`注意: ${silent.map((s) => `${s.source} が${s.days}日続けて0本`).join(" / ")}`);
