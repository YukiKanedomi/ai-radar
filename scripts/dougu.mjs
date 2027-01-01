// 作る道具・手引き（スキル）・素材の候補を探す（2027-01-01 本人「一級のものを効率よく作るノウハウみたいなものも、aiレーダーで最新のものを探したい」）。
//   node scripts/dougu.mjs        見つけた物を一覧で出す（試し用）。ふだんは collect.mjs から呼ばれる
// ふつうの収集は「作られて7日以内」「題に AI の語」で絞るので、作られて2週間後に人気が出た claymation（12/28 に Hacker News 1位）が漏れた。
// ここは45日まで広げ、人気の伸び（前に見たときの星との差）も付ける。星の控えは scripts/out/dougu-hoshi.json（この Mac の中だけ）。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."), HIKAE = join(ROOT, "scripts/out/dougu-hoshi.json");
const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
// 鍵なしの検索は1分に10回まで。ふつうの収集の2回と合わせて収まる数にする
const GITHUB = [
  ["skill blender", 60], ["skill three.js", 60], ["skill animation", 80], ["skill motion design", 60], ["skill design ui", 200], ["3d assets free", 40], ["image generation skill", 80],
];
const HN = ["three.js", "Blender", "animation", "3D", "textures", "pixel art", "typography", "SVG", "design skill", "game assets"];
const HN_ITA = /three\.?js|blender|animat|clay|\b3d\b|textur|pixel art|typograph|\bfonts?\b|\bsvg\b|shader|illustrat|\bdesign|game assets|sprite|motion/i; // 検索は本文の語でも当たるので、題で絞る
const get = async (u, again = true) => { const r = await fetch(u, { headers: { "User-Agent": "ai-radar", Accept: "application/json" }, signal: AbortSignal.timeout(20000) }); if ((r.status === 403 || r.status === 429) && again) { await new Promise((ok) => setTimeout(ok, 65000)); return get(u, false); } if (!r.ok) throw new Error(`${r.status}`); return r.json(); }; // 回数の上限に当たったら、1分待って1回だけやり直す

// zenbu: もう号で紹介した物も入れる（お試しの係は、紹介ずみの道具も試してよい）
export async function dougu(zenbu = false) {
  const mae = existsSync(HIKAE) ? JSON.parse(readFileSync(HIKAE, "utf8")) : {}, ima = {}, out = new Map();
  const deta = new Set((JSON.parse(readFileSync(join(ROOT, "data/issues.json"), "utf8")).issues || []).flatMap((i) => [...i.deep, ...i.log, ...(i.videos || [])].map((x) => x.url)));
  await Promise.all([...GITHUB.map(async ([q, min]) => { try {
    for (const r of (await get(`https://api.github.com/search/repositories?q=${encodeURIComponent(`${q} created:>${day(45)} stars:>=${min}`)}&sort=stars&order=desc&per_page=8`)).items) {
      ima[r.full_name] = r.stargazers_count;
      const was = mae.hoshi?.[r.full_name], nobi = was == null ? "" : `、前に見たときから+${r.stargazers_count - was}`;
      out.set(r.html_url, { source: "GitHub", kind: "作る道具", title: `${r.full_name} — ${r.description || ""}`.slice(0, 200), url: r.html_url, score: r.stargazers_count, comments: null, publishedAt: r.created_at,
        excerpt: `${r.created_at.slice(0, 10)}に作られた。ライセンス: ${r.license?.spdx_id || "書かれていない"}${nobi}。${(r.description || "").slice(0, 200)}`, nobi: was == null ? null : r.stargazers_count - was });
    }
  } catch (e) { console.error(`[dougu:${q}] ${e.message}`); } }), ...HN.map(async (q) => { try {
    for (const h of (await get(`https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=story&numericFilters=created_at_i%3E${Math.floor(Date.now() / 1000) - 7 * 86400},points%3E80&hitsPerPage=10`)).hits) {
      const url = h.url || `https://news.ycombinator.com/item?id=${h.objectID}`;
      if (!HN_ITA.test(h.title) || out.has(url)) continue;
      out.set(url, { source: "Hacker News", kind: "作る道具", title: h.title, url, discussUrl: `https://news.ycombinator.com/item?id=${h.objectID}`, score: h.points, comments: h.num_comments, publishedAt: h.created_at, excerpt: "" });
    }
  } catch (e) { console.error(`[dougu:hn:${q}] ${e.message}`); } })]);
  try { mkdirSync(dirname(HIKAE), { recursive: true }); writeFileSync(HIKAE, JSON.stringify({ at: new Date().toISOString(), hoshi: { ...mae.hoshi, ...ima } })); } catch (e) { console.error(`[dougu] ${e.message}`); }
  return [...out.values()].filter((x) => zenbu || !deta.has(x.url)).sort((a, b) => b.score - a.score).slice(0, 40);
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) for (const x of await dougu()) console.log(x.source.slice(0, 6), x.score, x.publishedAt.slice(0, 10), x.title.slice(0, 130));
