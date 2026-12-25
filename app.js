// AI活用レーダー（ビルド不要・依存なし）
// IA: 今日 / 探す（アーカイブ・検索・映像） / 振り返る（週の読み物＋週・月の集計）
// URL: ?view=issue&date=YYYY-MM-DD&item=d1 のように日付＋安定IDで状態を表す
let DATA = null, WEEKLY = null;
let FULL = false; // 全号を読み込んだか。起動時は直近15号（data/recent.json）だけを読み、探す・振り返る・古い号で全号を読む（2026-12-22）

const $ = (s) => document.querySelector(s);
const esc = (s) => (s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const DEEP_C = ["c0", "c1", "c2"]; // 面の識別色（編集的な意味は無し・3本は同格）
const fmtViews = (n) => n == null ? "" : `視聴 ${Number(n).toLocaleString("ja-JP")}`;
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ══ 本文の書式（2026-11-23）: 改行=段落、行頭「## 」=小見出し、**太字**、==マーカー==。古い号は印が無いので1段落のまま出る ══ */
const MARKS_FROM = "2026-11-23"; // これより前の号は印を解釈しない（本文に == や ** がそのまま出てくる号がある）
const inlineMarks = (t, on = true) => !on ? esc(t) : esc(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/==(.+?)==/g, "<mark>$1</mark>");
// 引用画像（2026-12-14）: 本文の「[図1]」だけの行に、その記事の figs[0] を出す。画像は写しを持たず、元の場所から読み込む
// （referrer は送らない）。読めなければ枠ごと消える。出所を下に書き、押すと元記事が開く
const FIG_LINE = /^\[図(\d)\]$/;
function figHtml(item, n) {
  const f = (item.figs || [])[n - 1];
  if (!f || !/^https:\/\//.test(f.src || "")) return "";
  return `<figure class="fig"><a href="${esc(item.url)}" target="_blank" rel="noopener"><img src="${esc(f.src)}" alt="${esc(f.cap || "")}" loading="lazy" referrerpolicy="no-referrer" onerror="this.closest('figure').remove()"></a>
    <figcaption>${esc(f.cap || "")}<span>画像: ${esc(item.source || "")}の元記事より</span></figcaption></figure>`;
}
function rich(text, on = true, item = null) {
  if (!on) return `<p>${esc(text)}</p>`;
  return String(text || "").split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const fig = l.match(FIG_LINE);
    return fig ? (item ? figHtml(item, Number(fig[1])) : "") : l.startsWith("## ") ? `<h4>${inlineMarks(l.slice(3))}</h4>` : `<p>${inlineMarks(l)}</p>`;
  }).join("");
}
const plain = (text) => String(text || "").replace(/^\[図\d\]$/gm, "").replace(/^## /gm, "").replace(/\*\*|==/g, "").replace(/\n+/g, " ");

/* ══ 読んだ記録（2026-11-23）: 開いた(o)・末尾まで読んだ(e)・元記事を開いた(s) を端末に残す。
   合言葉（?me=… を一度開いた端末だけが持つ）と READS_URL の両方があるときだけ、集計の受け皿へも送る ══ */
const READS_URL = "https://script.google.com/macros/s/AKfycbxR719C68K6TqHSqUMrcw6qRJK14wHI4N_kVwlmLKDk-NVEB-datT_w-lbPU4aDrWFp/exec"; // Google Apps Script の受け皿の URL（scripts/reads-receiver.gs を公開して入れる）
const SHOT = location.search.includes("shot=1");
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
let READ = {};
try { READ = JSON.parse(store.get("air.read") || "{}") || {}; } catch { READ = {}; }
const readOf = (date, id) => READ[`${date}/${id}`] || {};
const readCls = (date, id) => { const r = readOf(date, id); return r.e ? " is-read" : r.o ? " is-seen" : ""; };
function track(kind, found) {
  if (SHOT || !found) return;
  const key = `${found.issue.date}/${found.item.id}`;
  const r = READ[key] || (READ[key] = {});
  if (!r[kind]) { r[kind] = Date.now(); store.set("air.read", JSON.stringify(READ)); }
  flushReads();
}
// 端末に残っていてまだ送っていない記録を受け皿へ送る（起動時と記録のたび）。
// 2026-11-24: 受け皿をつなぐ前・合言葉を登録する前に読んだ分が、端末に残ったまま送られなかった。送った印は air.sent に別に持つ
function flushReads() {
  const me = store.get("air.key");
  if (SHOT || !READS_URL || !me || !navigator.sendBeacon) return;
  let sent = {};
  try { sent = JSON.parse(store.get("air.sent") || "{}") || {}; } catch {}
  let changed = false;
  for (const [key, r] of Object.entries(READ)) for (const kind of ["o", "e", "s"]) {
    if (!r[kind] || (sent[key] || "").includes(kind)) continue;
    const [date, id] = key.split("/"), found = findItem(date, id);
    if (!found && !FULL) continue; // 古い号の記録。全号を読んだときに送る
    if (found && !navigator.sendBeacon(READS_URL, JSON.stringify({ key: me, k: kind, date, no: found.issue.no,
      id, type: found.type, genre: found.item.genre || "", wild: !!found.item.wild }))) continue; // 送れなかった分は次の機会に
    sent[key] = (sent[key] || "") + kind; changed = true;
  }
  if (changed) store.set("air.sent", JSON.stringify(sent));
}

/* ══ ひとこと（2026-11-24・本人「フリーコメントで残せるフィードバックを」）: 記事の末尾と号の末尾に出す自由記述の欄。
   出すのは登録した端末だけ（公開ページなので、ほかの人には欄そのものを出さない）。送り先は読んだ記録と同じ受け皿。
   毎朝のジョブが scripts/reads.mjs 経由で読む。id が空なら号全体へのひとこと ══ */
function commentBox(date, id, label) {
  if (SHOT || !READS_URL || !store.get("air.key")) return "";
  return `<div class="cbox"><label>${label}<textarea rows="3" maxlength="1000" placeholder="良かった、もういい、こういうのが読みたい、など何でも" oninput="saveDraft('${date}/${id}',this.value)">${esc(drafts()[`${date}/${id}`])}</textarea></label>
    <div class="crow"><button type="button" onclick="postComment(this,'${date}','${id}')">送る</button>${id ? `<button type="button" class="seed" onclick="postComment(this,'${date}','${id}',SEED)">さわれる物にして</button>` : ""}</div>
    <span class="cmsg" role="status"></span></div>`;
}
// 記事を「さわれる連載」の次の作品の種に推す（2026-12-25）。ひとことと同じ道で、この印を頭に付けて送る。scripts/serial/yoru.mjs が次の作品を始めるときに読む
const SEED = "【さわれる物にして】";
// 書きかけの文は端末に残す（画面を移っても、アプリを閉じても消えない。2026-12-22）
function drafts() { try { return JSON.parse(store.get("air.draft") || "{}") || {}; } catch { return {}; } }
window.saveDraft = (key, text) => { const d = drafts(); if (text.trim()) d[key] = text; else delete d[key]; store.set("air.draft", JSON.stringify(d)); };
window.postComment = async (btn, date, id, head = "") => {
  const box = btn.closest(".cbox"), ta = box.querySelector("textarea"), msg = box.querySelector(".cmsg");
  const text = head + ta.value.trim();
  if (!text) return;
  btn.disabled = true; msg.textContent = "送っています…";
  let ok = false;
  try { // 文字列の body は text/plain で届く（事前確認の通信なしで受け皿まで行く）
    ok = (await (await fetch(READS_URL, { method: "POST", body: JSON.stringify({ key: store.get("air.key"), k: "c", date, id, text }) })).json()).ok === true;
  } catch {}
  btn.disabled = false;
  if (ok) { ta.value = ""; saveDraft(`${date}/${id}`, ""); }
  msg.textContent = !ok ? "送れませんでした。文はそのまま残してあります。" : head ? "次の作品の候補に入れました。" : "送りました。明朝の選定から読みます。";
};

/* ══ 状態とルーター ══ */
const VIEWS = ["today", "explore", "review", "issue"];
let state = { view: "today", date: null, item: null, period: null, q: "", vf: "issues", s: null }; // s: 開いている連載（serial.js。例 kane-1）

function parseState() {
  const p = new URLSearchParams(location.search);
  let view = p.get("view") || "today";
  // 旧URL互換
  if (view === "latest") view = "today";
  if (view === "archive") view = "explore";
  if (view === "videos") { view = "explore"; state.vf = "video"; }
  if (view === "trials") view = "review"; // 2026-09-12 試してみたタブ撤去
  if (!VIEWS.includes(view)) view = "today";
  state = {
    view,
    date: p.get("date"),
    item: p.get("item"),
    period: p.get("period"),
    q: p.get("q") || "",
    vf: p.get("vf") || (view === "explore" ? state.vf || "issues" : "issues"),
    s: p.get("s"),
  };
}
function buildQuery(s) {
  const p = new URLSearchParams();
  if (s.view !== "today") p.set("view", s.view);
  if (s.date && (s.view === "issue" || s.item)) p.set("date", s.date);
  if (s.item) p.set("item", s.item);
  if (s.period && s.view === "review") p.set("period", s.period);
  if (s.q && s.view === "explore") p.set("q", s.q);
  if (s.vf && s.vf !== "issues" && s.view === "explore") p.set("vf", s.vf);
  if (s.s) p.set("s", s.s);
  const q = p.toString();
  return q ? "?" + q : location.pathname.replace(/\?.*/, "");
}
// 画面を移ったら先頭から、戻ったら元の位置から見せる（位置は履歴に覚えさせる。2026-12-22: 探すや過去の号が途中から始まっていた）
history.scrollRestoration = "manual";
function navigate(patch, { push = true } = {}) {
  if (push) history.replaceState({ ...history.state, y: scrollY }, "");
  state = { ...state, ...patch };
  const url = buildQuery(state);
  const hist = { hasItem: !!(state.item || state.s) && (push || !!history.state?.hasItem) }; // 「戻る」で閉じられるのは、ここで1つ積んだときだけ
  if (push) history.pushState(hist, "", url); else history.replaceState(hist, "", url);
  render();
  if (push && !state.item && !state.s) scrollTo(0, 0);
}
addEventListener("popstate", (e) => { parseState(); if (render()) scrollTo(0, e.state?.y || 0); });

/* ══ 起動 ══ */
async function boot() {
  try {
    DATA = await getRecent();
    const serial = loadSerial();
    try { WEEKLY = await (await fetch("data/weekly.json")).json(); } catch { WEEKLY = { weeks: [] }; }
    await serial;
    const me = new URLSearchParams(location.search).get("me");
    if (me) store.set("air.key", me); // この端末を「本人の端末」として覚える（URL からはすぐ消える）
    flushReads();
    parseState();
    history.replaceState({ hasItem: !!state.item }, "", buildQuery(state));
    render();
  } catch (e) {
    $("#main").innerHTML = `<div class="t-state">
      <p>受信に失敗しました。通信状態を確認してください。</p>
      <button class="btn main" onclick="location.reload()">再試行</button>
    </div>`;
  }
}

const getJson = async (url) => { const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); };
// recent.json は公開時に作る（scripts/split.mjs）。手元で開くときは無いので全号を読む
async function getRecent() {
  try { const d = await getJson("data/recent.json"); FULL = false; return d; }
  catch { const d = await getJson("data/issues.json"); FULL = true; return d; }
}
const needsFull = () => !FULL && (state.view === "explore" || state.view === "review" || (!!state.date && !issueByDate(state.date)));
let fullWait = null;
function loadFull() {
  return fullWait ||= getJson("data/issues.json").then((d) => { DATA = { ...d, status: DATA.status }; FULL = true; flushReads(); render(); })
    .catch(() => { $("#main").innerHTML = `<div class="t-state"><p>過去の号を読み込めませんでした。</p><button class="btn main" onclick="render()">再試行</button></div>`; })
    .finally(() => { fullWait = null; });
}

// アプリに戻ってきたとき、新しい号が出ていれば切り替える。読んでいる途中なら知らせるだけにする（2026-12-22）
let lastCheck = Date.now(), fresh = null;
async function checkNew() {
  if (!DATA || document.hidden || Date.now() - lastCheck < 60000) return;
  lastCheck = Date.now();
  try {
    const d = await getJson("data/recent.json"), was = JSON.stringify(SERIAL);
    await loadSerial(); // 連載は号より15分ほどあとに届くので、号が同じでも見に行く
    if (d.meta.currentIssue === DATA.meta.currentIssue) {
      const box = $("#serial-box");
      if (JSON.stringify(SERIAL) !== was && box) { box.innerHTML = safeCard(); todayHead(currentIssue()); }
      return;
    }
    fresh = d;
    if (state.view === "today" && !state.item && scrollY < 600) return showNew();
    const b = $("#new-issue"); b.textContent = `第${d.issues[0].no}号が届きました`; b.hidden = false;
  } catch {}
}
window.showNew = () => { DATA = fresh; FULL = false; mainKey = null; $("#new-issue").hidden = true; navigate({ view: "today", item: null, date: null, q: "" }, { push: state.view !== "today" }); scrollTo(0, 0); };
addEventListener("visibilitychange", checkNew);
addEventListener("pageshow", checkNew);

const issueByDate = (d) => DATA.issues.find((i) => i.date === d);
// meta.currentIssue は日付文字列が正だが、自動配信が号番号(数値)を書いた時期がある（2026-09-12 発覚: 今日/振り返るが落ちていた）。
// どちらでも解決し、見つからなければ先頭の号にする。
const currentIssue = () => DATA.issues.find((i) => i.date === DATA.meta.currentIssue || i.no === DATA.meta.currentIssue) || DATA.issues[0];
// 最新号が「今日の号」かを判定する。配信は毎朝7:15（JST）なので、その前は前日号を今日の号として扱う。
const issueDay = () => new Date(Date.now() + (9 * 60 - 7 * 60 - 15) * 60000).toISOString().slice(0, 10);
const preparing = () => { const t = new Date(Date.now() + 9 * 3600000).toISOString().slice(11, 16); return t >= "07:15" && t < "08:00"; };
const mdW = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}（${"日月火水木金土"[new Date(d + "T00:00:00Z").getUTCDay()]}）`;

function findItem(date, id) {
  const issue = issueByDate(date);
  if (!issue) return null;
  for (const [type, list] of [["deep", issue.deep], ["log", issue.log], ["video", issue.videos || []]]) {
    const item = list.find((x) => x.id === id);
    if (item) return { issue, item, type, color: colorOf(issue, item) };
  }
  return null;
}
// 記事の色: 号の中の並び順で3色を回す（一覧の小さな絵と、開いた記事の色が同じになる）
const colorOf = (issue, item) => DEEP_C[Math.max(0, [...issue.deep, ...issue.log, ...(issue.videos || [])].indexOf(item)) % 3];

/* ══ 描画 ══ */
let mainKey = null; // いま出している一覧の中身。記事を開閉しただけなら一覧は作り直さない（画像の読み直し・位置のずれ・書きかけの文の消失を防ぐ）
function render() { // 返り値: 一覧を作り直したか
  document.querySelectorAll(".app-nav button").forEach((b) => {
    const v = b.dataset.nav;
    const on = state.view === v || (state.view === "issue" && (state.date === currentIssue().date ? v === "today" : v === "explore"));
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  const stale = currentIssue().date < issueDay();
  $('.app-nav button[data-nav="today"]').textContent = stale ? "最新号" : "今日";
  const m = $("#main");
  if (needsFull()) {
    mainKey = null; m.innerHTML = `<div class="t-state">過去の号を読み込んでいます…</div>`;
    loadFull(); return true;
  }
  navAway(false); navY = null; // 画面を作り直したらナビを出す
  const key = [state.view, state.view === "issue" ? state.date : "", state.period, state.q, state.vf, DATA.meta.currentIssue, stale].join("|");
  if (key === mainKey) { markRead(); syncSheet(); return false; }
  mainKey = key;
  const shown = state.view === "issue" ? (issueByDate(state.date) || currentIssue()) : currentIssue();
  applyPalette(shown); // 号ごとの色（art.js）
  if (state.view === "today") {
    const issue = currentIssue();
    todayHead(issue);
    m.innerHTML = (stale ? `<div class="t-notice">${preparing() ? "今日の号は準備中です。7時半ごろに届きます。" : `最新号は${mdW(issue.date)}です。今日の号はまだ届いていません。`}</div>` : "") + todayView(issue);
  } else if (state.view === "issue") {
    const issue = issueByDate(state.date) || currentIssue();
    setHeadSub(`第${issue.no}号 · ${mdW(issue.date)}`);
    m.innerHTML = `<div class="chips"><button class="btn" onclick="navTo('explore')">← 探すへ戻る</button></div>` + issueView(issue);
  } else if (state.view === "explore") {
    const total = DATA.issues.reduce((n, i) => n + i.deep.length + i.log.length + (i.videos || []).length, 0);
    setHeadSub(`全${DATA.issues.length}号 · ${total}本`);
    m.innerHTML = exploreView();
    const inp = $("#search-in");
    if (inp) {
      // ホーム画面のアイコンから開く画面は Safari と記憶が別で、?me= の URL を開けない（2026-11-24）。
      // 検索欄に「me:合言葉」を入れて確定すると、この端末を登録する。合言葉は検索語にも URL にも残さない
      inp.addEventListener("change", () => {
        const k = /^me:(\S{8,})$/.exec(inp.value.trim());
        if (!k) return;
        if (store.get("air.key") !== k[1]) store.set("air.sent", "{}"); // 合言葉を入れ直したら、送り直す
        store.set("air.key", k[1]); inp.value = ""; state.q = "";
        $("#explore-body").innerHTML = `<div class="t-state"><p>この端末を登録しました。読んだ記録を送ります。</p></div>`;
        flushReads();
      });
      inp.addEventListener("input", () => {
        if (inp.value.trim().startsWith("me:")) return;
        state.q = inp.value.trim(); hitsShown = HITS;
        history.replaceState({ hasItem: false }, "", buildQuery(state));
        $("#explore-body").innerHTML = exploreBody();
      });
    }
  } else {
    m.innerHTML = reviewView();
  }
  watchLead(state.view === "today" ? leadOf(currentIssue()) : null);
  syncSheet();
  return true;
}
window.render = render;
// 記事を読んで戻ったとき、一覧の「読んだ／途中」の印だけ付け直す
function markRead() {
  document.querySelectorAll("#main [data-read]").forEach((el) => {
    const c = readCls(...el.dataset.read.split("/"));
    el.classList.toggle("is-read", c === " is-read"); el.classList.toggle("is-seen", c === " is-seen");
  });
}
// 下のナビ: 読み進める間は隠し、少し戻すか、いちばん下まで来たら出す（2026-12-22）
let navY = null;
const navAway = (on) => $(".app-nav").classList.toggle("away", on);
addEventListener("scroll", () => {
  const y = Math.max(0, scrollY);
  if (navY === null) { navY = y; return; }
  if (y < 80 || y + innerHeight > document.documentElement.scrollHeight - 60) { navAway(false); navY = y; }
  else if (Math.abs(y - navY) > 10) { navAway(y > navY); navY = y; }
}, { passive: true });
function setHeadSub(html) { $("#head-sub").innerHTML = html; }
window.navTo = (v) => navigate({ view: v, item: null, q: "", date: null });
document.querySelectorAll(".app-nav button").forEach((b) => {
  b.onclick = () => navigate({ view: b.dataset.nav, item: null, date: null, q: "" });
});

/* 後記・受信メモに出てくる記事の記号（d1・l3・v2）を、読める呼び名に直す。その号に実在する記号だけ */
const ID_NAME = { d: "深掘り", l: "短信", v: "映像" };
function nameIds(text, issue) {
  const ids = new Set([...issue.deep, ...issue.log, ...(issue.videos || [])].map((x) => x.id));
  return esc(text).replace(/(?:(?:深掘り|短信|映像)の)?(?<![A-Za-z0-9.])([dlv])([1-9])(?![A-Za-z0-9.])/g,
    (m, k, n) => (ids.has(k + n) ? ID_NAME[k] + n : m));
}

/* ══ 今日画面（2026-12-08・本人「おすすめで」）: 「号を届ける」から「1本を読ませる」へ。
   読んだ記録を本人と見て、開いたらもう今日の1本の本文が始まっている形にした。
   読み終えた先に、きょうのほかの記事を行で並べ、その下に過去2週間の読み残しを出す（2026-12-22 に順を入れ替えた）。
   依拠した実例: The Atlantic の記事の頭（題→添え書き→絵）／Substack・Readwise の読み残しの棚／Reeder の静かな行。見本は research/2026-12-reading ══ */
// 短い題と添え書き。新しい号は head・dek を持つ。無い号は、一文で書かれた titleJa を最初の「。」で分ける
const splitTitle = (t) => { const k = t.indexOf("。"); return k > 0 && k < t.length - 1 ? [t.slice(0, k), t.slice(k + 1)] : [t.replace(/。$/, ""), ""]; };
const headOf = (x) => x.head || splitTitle(x.titleJa || x.title || "")[0];
const dekOf = (x) => x.head ? (x.dek || "") : splitTitle(x.titleJa || x.title || "")[1];
const minsOf = (x) => Math.max(1, Math.round(((x.summary || x.note || "").length + (x.why || "").length) / 500));
// 今日の1本: 号の lead（記事の id）。無ければ深掘りの1本目
const leadOf = (issue) => findItem(issue.date, issue.lead || "") || (issue.deep[0] ? findItem(issue.date, issue.deep[0].id) : null);
// 元記事の画像を引用している記事は、行の小さな絵の上にその1枚目を重ねる（読めなければ下の絵が見える。2026-12-22）
const photoOf = (x) => /^https:\/\//.test(x.figs?.[0]?.src || "") ? `<img class="ph" src="${esc(x.figs[0].src)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : "";
const photoBy = (x) => photoOf(x) ? ` · 画像 ${esc(x.source)}` : "";
const thumbOf = (issue, x) => photoOf(x) + drawnOf(issue, x);
const drawnOf = (issue, x) => x.videoId ? `<img src="https://i.ytimg.com/vi/${esc(x.videoId)}/mqdefault.jpg" alt="" loading="lazy" onerror="this.remove()">`
  : x.art ? artFor(issue, x) : motifOf(x.genre);

// 読み残しの棚: 過去14号の、まだ開いていない記事。この端末で末尾まで読んだ記事の種類に近い順（記録が無ければ新しい深掘りから）
function shelfItems(issue, n = 4) {
  const aff = {};
  for (const [key, r] of Object.entries(READ)) {
    if (!r.e) continue;
    const f = findItem(...key.split("/"));
    if (f) aff[f.item.genre] = (aff[f.item.genre] || 0) + 1;
  }
  const pool = DATA.issues.filter((i) => i.date < issue.date).slice(0, 14).flatMap((i, age) => [
    ...i.deep.map((x) => ({ i, x, w: 2 })), ...i.log.map((x) => ({ i, x, w: 1 })), ...(i.videos || []).map((x) => ({ i, x, w: 0.5 })),
  ].filter((o) => !readOf(i.date, o.x.id).o).map((o) => ({ ...o, score: (aff[o.x.genre] || 0) * 2 + o.w - age * 0.15 })));
  pool.sort((a, b) => b.score - a.score);
  const out = [], per = {};
  for (const o of pool) { // 同じ種類は2本まで
    if ((per[o.x.genre] = (per[o.x.genre] || 0) + 1) > 2) continue;
    out.push(o); if (out.length === n) break;
  }
  return out;
}

// 記事の1行。どの一覧もこの形（2026-12-22 に全画面でそろえた）。tag は esc 済みの文字列を渡す
function rowHtml(issue, x, { tag = "", dek = "", full = false, thumb = true } = {}) {
  const color = colorOf(issue, x);
  return `<button class="t-row ${color}${readCls(issue.date, x.id)}" data-item="${esc(x.id)}" data-read="${esc(issue.date)}/${esc(x.id)}" onclick="openItem('${esc(issue.date)}','${esc(x.id)}',this)">
      <span class="body"><span class="tag">${tag}</span><h3>${esc(headOf(x))}</h3>${dek && !full ? `<span class="dek">${esc(dek)}</span>` : ""}</span>
      ${thumb ? `<span class="th">${thumbOf(issue, x)}</span>` : ""}${full ? `<span class="dek full">${esc(dek)}</span>` : ""}</button>`;
}
const kindOf = (issue, x) => issue.deep.includes(x) ? "深掘り" : issue.log.includes(x) ? "短信" : "映像";
const secHtml = (title, note = "") => `<h2 class="sec">${title}${note ? `<span>${note}</span>` : ""}</h2>`;
const othersHtml = (issue, lead, title) => {
  const rest = [...issue.deep, ...issue.log, ...(issue.videos || [])].filter((x) => x !== lead);
  return rest.length ? secHtml(title, `${rest.length}本`) + `<div class="rows">${rest.map((x) =>
    rowHtml(issue, x, { tag: `${x.wild ? `<span class="wild">圏外</span> · ` : ""}${kindOf(issue, x)} · 約${minsOf(x)}分${photoBy(x)}` })).join("")}</div>` : "";
};
// 号の末尾（後記・受信メモ・ひとこと）
function issueTail(issue) {
  const after = issue.afterword || issue.outro; // データの鍵は outro（古い号の一部は afterword）
  let h = "";
  if (after) h += `<p class="note"><b>後記</b>${nameIds(after, issue)}</p>`;
  if (issue.intro) h += `<details class="t-memo"><summary>この号の受信メモ</summary><p>${nameIds(issue.intro, issue)}</p></details>`;
  return h;
}

const safeCard = () => { try { return serialCard(); } catch { return ""; } }; // 連載がこけても、号は読めるように
const todayHead = (issue) => { let ring = ""; try { ring = serialRing(); } catch {} setHeadSub(`第${issue.no}号 · ${mdW(issue.date)}${ring}`); };
function todayView(issue) {
  const lead = leadOf(issue);
  if (!lead) return issueView(issue);
  let h = articleHtml(lead, true) + `<div id="serial-box">${safeCard()}</div>` + othersHtml(issue, lead.item, "きょうのほか");
  const shelf = shelfItems(issue);
  if (shelf.length) {
    h += secHtml("読み残しから");
    shelf.forEach((o, n) => {
      h += `<button class="t-next ${DEEP_C[n % 3]}" onclick="openItem('${esc(o.i.date)}','${esc(o.x.id)}',this)">
        <span class="th">${thumbOf(o.i, o.x)}</span>
        <span class="body"><span class="tag">${mdW(o.i.date)} · 約${minsOf(o.x)}分${photoBy(o.x)}</span><h3>${esc(headOf(o.x))}</h3></span></button>`;
    });
  }
  h += issueTail(issue);
  const silent = store.get("air.key") ? DATA.status?.silent || [] : []; // 3日以上0本の収集源（collect.mjs が調べる）。本人の端末にだけ出す
  if (silent.length) h += `<div class="t-notice">収集が止まっています: ${silent.map((s) => `${esc(s.source)}（${+s.days}日続けて0本）`).join("、")}</div>`;
  return h + commentBox(issue.date, "", "この号へのひとこと");
}

/* ── 過去の号: 今日画面と同じ頭（押すと本文が開く）と、ほかの記事の行 ── */
function issueView(issue) {
  const lead = leadOf(issue);
  let h = "";
  if (lead) h += `<button class="t-hero ${lead.color}${readCls(issue.date, lead.item.id)}" data-item="${esc(lead.item.id)}" data-read="${esc(issue.date)}/${esc(lead.item.id)}" onclick="openItem('${esc(issue.date)}','${esc(lead.item.id)}',this)">
      ${headHtml(lead, "この号の1本")}<span class="sheet-art">${artFor(issue, lead.item)}</span></button>`;
  return h + othersHtml(issue, lead?.item, "この号のほか") + issueTail(issue) + commentBox(issue.date, "", "この号へのひとこと");
}
window.openItem = async (date, id, el) => {
  if (!FULL && !issueByDate(date)) await loadFull(); // 古い号の記事は、読み終えてから開く（いまの画面を消さず、閉じると元の位置に戻る）
  pendingOrigin = el || null;
  navigate({ item: id, date });
};

/* ── 探す ── */
function exploreView() {
  return `<input id="search-in" class="t-search" type="search" placeholder="全号から探す" value="${esc(state.q)}" aria-label="全号から探す">
    <div id="explore-body">${exploreBody()}</div>`;
}
window.setVf = (vf) => navigate({ vf, q: "" }, { push: false });

function exploreBody() {
  if (state.q) return searchResults(state.q);
  const chips = `<div class="chips" role="group" aria-label="表示切替">
      <button class="btn" aria-pressed="${state.vf !== "video"}" onclick="setVf('issues')">号</button>
      <button class="btn" aria-pressed="${state.vf === "video"}" onclick="setVf('video')">映像</button>
    </div>`;
  if (state.vf === "video") return chips + allVideos();
  return chips + byMonth(DATA.issues, (i) => i.date, issueRow);
}
// 月ごとに見出しをつけて、行を1枚の面にまとめる
function byMonth(list, dateOf, row, cls = "") {
  const months = new Map();
  for (const x of list) { const m = dateOf(x).slice(0, 7); months.set(m, (months.get(m) || "") + row(x)); }
  return [...months].map(([m, rows]) => secHtml(periodLabel(m)) + `<div class="rows ${cls}">${rows}</div>`).join("");
}
function issueRow(i) {
  // 題は「この号の1本」の短い題、その下にほかの深掘り。号の見出し（3つの話をつないだ長い文）は一覧では切れてしまう
  const lead = leadOf(i), others = i.deep.filter((x) => x !== lead?.item).map(headOf).join(" ／ ");
  return `<button class="t-row ${DEEP_C[i.no % 3]}" onclick="navigate({view:'issue',date:'${esc(i.date)}',item:null})">
      <span class="body"><span class="tag">${mdW(i.date)} · 第${i.no}号${readCount(i)}</span><h3>${esc(lead ? headOf(lead.item) : i.headline)}</h3>${others ? `<span class="dek others">${esc(others)}</span>` : ""}</span>
      ${lead ? `<span class="th">${drawnOf(i, lead.item)}</span>` : ""}</button>`;
}
window.navigate = navigate;
function readCount(i) {
  const all = [...i.deep, ...i.log, ...(i.videos || [])];
  const n = all.filter((x) => readOf(i.date, x.id).e).length;
  return n ? ` · 読んだ ${n}/${all.length}` : "";
}

function allVideos() {
  const all = DATA.issues.flatMap((issue) => (issue.videos || []).map((v) => ({ issue, v })));
  return byMonth(all, (o) => o.issue.date, ({ issue, v }) => rowHtml(issue, v, { tag: `${mdW(issue.date)} · ${esc(v.channel)}` }), "wide")
    || `<div class="t-state">まだ映像の受信はありません。</div>`;
}

function searchAll(q) {
  const needle = q.toLowerCase();
  const hit = (...fields) => fields.some((f) => plain(f).toLowerCase().includes(needle));
  const out = [];
  for (const issue of DATA.issues) for (const x of [...issue.deep, ...issue.log, ...(issue.videos || [])])
    if (hit(x.title, x.titleJa, x.head, x.dek, x.summary, x.note, x.why, x.apply, x.genre, x.source, x.channel)) out.push({ issue, x });
  return out;
}
const HITS = 40; // 一度に並べる数（全部並べると、1文字打つごとに重くなる）
let hitsShown = HITS;
function searchResults(q) {
  const rs = searchAll(q);
  if (!rs.length) return `<div class="t-state">「${esc(q)}」に一致する記事はありません。</div>`;
  return secHtml(`「${esc(q)}」`, `${rs.length}本`) + `<div class="rows">${rs.slice(0, hitsShown).map(({ issue, x }) =>
    rowHtml(issue, x, { tag: `${mdW(issue.date)} · ${kindOf(issue, x)} · ${esc(x.source || x.channel || "")}`, dek: dekOf(x), thumb: false })).join("")}</div>`
    + (rs.length > hitsShown ? `<button class="btn" onclick="moreHits()">続きを見る（あと${rs.length - hitsShown}本）</button>` : "");
}
window.moreHits = () => { hitsShown += HITS; $("#explore-body").innerHTML = exploreBody(); };
/* ── 振り返る ── */
function isoWeekStr(dateStr) {
  const d = new Date(dateStr + "T00:00:00Z");
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3); // 木曜へ
  const y = d.getUTCFullYear();
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const week = 1 + Math.round(((d - jan4) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `${y}-W${String(week).padStart(2, "0")}`;
}
function periodOf(dateStr, mode) { return mode === "week" ? isoWeekStr(dateStr) : dateStr.slice(0, 7); }
function periodLabel(p) {
  if (/W/.test(p)) { const [y, w] = p.split("-W"); return `${y}年 第${Number(w)}週`; }
  const [y, mo] = p.split("-"); return `${y}年${Number(mo)}月`;
}
function reviewView() {
  const mode = state.period && /W/.test(state.period) ? "week" : "month";
  const periods = [...new Set(DATA.issues.map((i) => periodOf(i.date, mode)))].sort().reverse();
  const cur = periods.includes(state.period) ? state.period : periods[0];
  const idx = periods.indexOf(cur);
  setHeadSub(esc(periodLabel(cur)));

  const issues = DATA.issues.filter((i) => periodOf(i.date, mode) === cur);
  const items = issues.flatMap((i) => [...i.deep, ...i.log]);
  const vids = issues.flatMap((i) => i.videos || []);
  const genres = {};
  for (const it of items) genres[it.genre] = (genres[it.genre] || 0) + 1;
  const sources = {};
  for (const it of items) { const s = (it.source || "").split(" ")[0]; sources[s] = (sources[s] || 0) + 1; }
  // 週の読み物: 日曜の自動実行が data/weekly.json に書く。週は to（日曜）の属する週・月で引く
  const weeklies = (WEEKLY.weeks || []).filter((w) => w.to && periodOf(w.to, mode) === cur);

  const go = (p) => `onclick="navigate({period:'${esc(p)}'},{push:false})"`;
  let h = `<div class="chips" role="group" aria-label="期間">
      <button class="btn" aria-pressed="${mode === "week"}" ${go(periodOf(currentIssue().date, "week"))}>週</button>
      <button class="btn" aria-pressed="${mode === "month"}" ${go(periodOf(currentIssue().date, "month"))}>月</button>
      <span class="sp"></span>
      <button class="btn pn" ${idx >= periods.length - 1 ? "disabled" : ""} ${go(periods[idx + 1] || cur)} aria-label="前の期間">←</button>
      <button class="btn pn" ${idx <= 0 ? "disabled" : ""} ${go(periods[idx - 1] || cur)} aria-label="次の期間">→</button>
    </div>`;
  if (weeklies.length) h += weeklies.map(weeklyTile).join("");
  else if (mode === "week" && idx === 0) h += `<p class="note">週の読み物は日曜の朝に届きます。</p>`;
  if (idx === 0) try { h += serialShelf(); } catch {}
  h += secHtml(`${esc(periodLabel(cur))}の号`, `${issues.length}号 · 記事${items.length}本 · 映像${vids.length}本`) + `<div class="rows">${issues.map(issueRow).join("")}</div>`;
  const tally = (title, o) => secHtml(title) + `<div class="rows"><ul class="tally">${Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<li>${esc(k)}<span>${n}本</span></li>`).join("")}</ul></div>`;
  return h + tally("ジャンルの内訳", genres) + tally("出どころの内訳", sources);
}
// 週の読み物。理由・所感は切らずに全文を出す（2026-11-14）。題は記事の短い題
function weeklyTile(w) {
  const picks = (w.picks || []).map((p) => ({ p, f: findItem(p.date, p.id) })).filter((o) => o.f);
  return `<section class="t-weekly c0">
    <div class="kick">週の読み物 · ${mdW(w.from)}〜${mdW(w.to)}</div>
    <h2 class="lhead">${esc(w.title || "今週の3本")}</h2>
    ${w.trend ? `<p class="ldek">${esc(w.trend)}</p>` : ""}
    <div class="rows">${picks.map(({ p, f }) => rowHtml(f.issue, f.item, { tag: `${mdW(p.date)} · 約${minsOf(f.item)}分${photoBy(f.item)}`, dek: p.reason, full: true })).join("")}</div>
  </section>`;
}

/* ══ 記事シート（URL駆動・dialog・液体モーションV2） ══ */
let pendingOrigin = null;   // タップされたタイル（開くアニメの起点）
let openedKey = null;       // "date/id"
let originEl = null;        // 開いた時の起点タイル
let returnFocusEl = null;

// 記事の中身（絵・本文・編集部の読み・うちでやるなら・元記事・ひとこと）。記事シートと、今日画面の「今日の1本」の両方が使う
function articleBody(found) {
  const { issue, item, type } = found;
  const on = issue.date >= MARKS_FROM;
  let body = "";
  if (type === "deep") body += `<div class="sheet-art">${artFor(issue, item)}</div>`;
  // 映像は「読む動画」（2026-11-23）: 本文が主役。サムネは小さく添え、根拠は末尾に置く
  if (type === "video") {
    body += `<div class="vsrc"><img src="https://i.ytimg.com/vi/${esc(item.videoId)}/hqdefault.jpg" alt="" onerror="this.remove()">
      <span>${item.publishedAt ? `公開 ${esc(item.publishedAt)}<br>` : ""}${fmtViews(item.views)}${item.views == null ? "" : "（収集時点）"}</span></div>`;
  }
  body += `<div class="prose">${rich(type === "log" ? item.note : (item.summary || item.note), on, item)}</div>`;
  // 編集部の読み（why）は、記事の最後の一節として続けて出す（2026-11-23: 「なぜ面白いか」「仮説」の札は面白くない、と本人）。
  // whyHead（その一節の小見出し）がある号は札なしで本文に続け、無い古い号は「読みどころ」の札を付ける
  if (type === "deep" && item.why) body += item.whyHead
    ? `<div class="prose tail"><h4>${esc(item.whyHead)}</h4>${rich(item.why, on)}</div>`
    : `<span class="lb">読みどころ</span><div class="prose">${rich(item.why, on)}</div>`;
  if (item.apply) body += `<span class="lb">うちでやるなら</span><div class="apply">${inlineMarks(item.apply, on)}</div>`;
  if (type === "video" && item.basis) body += `<div class="basis">${esc(item.basis)}</div>`;
  body += `<a class="src-link" href="${esc(item.url)}" target="_blank" rel="noopener" onclick="trackSrc('${esc(issue.date)}','${esc(item.id)}')">${type === "video" ? "YouTubeで観る" : "元記事を読む"} ↗</a>${item.titleJa && item.title ? `<p class="orig">${esc(item.title)}</p>` : ""}<i class="end-mark"></i>`;
  body += commentBox(issue.date, item.id, "この記事へのひとこと");
  return body;
}

// 記事の頭（題→添え書き→出どころ）。今日の1本・記事シート・過去の号の1本目が同じ形で使う
function headHtml({ item, type }, label) {
  const head = headOf(item), dek = dekOf(item);
  return `<div class="kick">${label} · ${esc(item.genre)}</div>
    <h2 class="lhead${head.length > 40 ? " long" : ""}">${esc(head)}</h2>
    ${dek ? `<p class="ldek">${esc(dek)}</p>` : ""}
    <div class="lby">${esc(item.source || item.channel || "")}の${type === "video" ? "動画" : "記事"}から · 約${minsOf(item)}分</div>`;
}
const articleHtml = (found, today = false) => `<article class="lead ${found.color}">
    ${headHtml(found, today ? "今日の1本" : kindOf(found.issue, found.item))}
    ${articleBody(found)}
  </article>`;

const sheetHtml = (found) => `<div class="sheet-inner">
    <button class="close" onclick="requestCloseSheet()" aria-label="閉じる">×</button>
    ${articleHtml(found)}
  </div>`;

function syncSheet() {
  try { syncSerial(state.s); } catch {}
  const key = state.item && state.date ? `${state.date}/${state.item}` : null;
  if (key && key !== openedKey) {
    const found = findItem(state.date, state.item);
    if (!found) { openedKey = null; hideOverlayNow(); return; }
    showSheet(found, key);
  } else if (!key && openedKey) {
    animateClose();
  } else if (key && openedKey === key) {
    // 再描画後もタイル参照を更新（閉じアニメの戻り先）
    originEl = document.querySelector(`[data-item="${CSS.escape(state.item)}"]`) || originEl;
  }
}

function showSheet(found, key) {
  const ov = $("#overlay"), sh = $("#sheet");
  openedKey = key;
  originEl = pendingOrigin || document.querySelector(`[data-item="${CSS.escape(found.item.id)}"]`);
  returnFocusEl = pendingOrigin || null;
  pendingOrigin = null;
  sh.setAttribute("aria-label", found.item.titleJa || found.item.title || "記事");
  sh.innerHTML = sheetHtml(found);
  watchRead(found, key, sh);
  ov.hidden = false;
  document.body.style.overflow = "hidden";

  const finish = () => {
    sh.classList.add("content-in");
    sh.querySelector(".close")?.focus({ preventScroll: true });
  };
  if (originEl && !reduceMotion()) {
    const r = originEl.getBoundingClientRect();
    sh.classList.remove("anim", "anim-close", "content-in");
    sh.style.transform = `translate(${r.left}px,${r.top}px) scale(${r.width / innerWidth},${r.height / innerHeight})`;
    sh.style.borderRadius = "48px";
    requestAnimationFrame(() => requestAnimationFrame(() => {
      ov.classList.add("show");
      sh.classList.add("anim");
      sh.style.transform = "none";
      sh.style.borderRadius = "0";
      setTimeout(finish, 330);
    }));
  } else {
    sh.classList.remove("anim", "anim-close");
    sh.style.transform = "none"; sh.style.borderRadius = "0";
    ov.classList.add("show");
    finish();
  }
}

// 「読んだ」= 本文の末尾が画面に入り、開いてから4秒以上たっている（開いてすぐ閉じたものは数えない）
let currentFound = null, endObserver = null;
function watchRead(found, key, sh) {
  currentFound = found;
  track("o", found);
  endObserver?.disconnect();
  const mark = sh.querySelector(".end-mark"), opened = Date.now();
  if (!mark || !("IntersectionObserver" in window)) return;
  endObserver = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    endObserver.disconnect();
    setTimeout(() => { if (openedKey === key) track("e", found); }, Math.max(0, 4000 - (Date.now() - opened)));
  }, { root: sh.querySelector(".sheet-inner") });
  endObserver.observe(mark);
}
window.trackSrc = (date, id) => track("s", findItem(date, id));

// 今日の1本は、今日画面にそのまま本文が出ている（シートを開かない）。「開いた」= 本文を読み進めた（最初の小見出しか3段落目が画面に入った）、
// 「読んだ」= 末尾が画面に入り、表示から8秒以上たっている
let leadObs = null;
function watchLead(found) {
  leadObs?.disconnect(); leadObs = null;
  const box = document.querySelector("#main .lead");
  if (!found || !box || !("IntersectionObserver" in window)) return;
  const start = box.querySelector(".prose h4, .prose p:nth-of-type(3)") || box.querySelector(".prose"), end = box.querySelector(".end-mark"), shown = Date.now();
  leadObs = new IntersectionObserver((es) => {
    for (const e of es) {
      if (!e.isIntersecting) continue;
      leadObs.unobserve(e.target);
      if (e.target === start) track("o", found);
      else setTimeout(() => { if (document.contains(end)) track("e", found); }, Math.max(0, 8000 - (Date.now() - shown)));
    }
  });
  if (start) leadObs.observe(start);
  if (end) leadObs.observe(end);
}

function animateClose() {
  const ov = $("#overlay"), sh = $("#sheet");
  if (ov.hidden) { openedKey = null; return; }
  openedKey = null;
  const el = originEl && document.contains(originEl) ? originEl : null;
  sh.classList.remove("content-in"); // 本文を先にフェードアウト
  const after = () => { hideOverlayNow(); returnFocusEl?.focus?.({ preventScroll: true }); };
  if (el && !reduceMotion()) {
    setTimeout(() => {
      const r = el.getBoundingClientRect();
      sh.classList.remove("anim"); sh.classList.add("anim-close");
      sh.style.transform = `translate(${r.left}px,${r.top}px) scale(${r.width / innerWidth},${r.height / innerHeight})`;
      sh.style.borderRadius = "48px";
      ov.classList.remove("show");
      setTimeout(after, 250);
    }, 140);
  } else {
    ov.classList.remove("show");
    setTimeout(after, reduceMotion() ? 0 : 170);
  }
}
function hideOverlayNow() {
  const ov = $("#overlay"), sh = $("#sheet");
  ov.hidden = true; ov.classList.remove("show");
  sh.classList.remove("anim", "anim-close", "content-in");
  sh.style.transform = ""; sh.style.borderRadius = "";
  document.body.style.overflow = "";
}
window.requestCloseSheet = () => {
  if (history.state && history.state.hasItem) history.back();
  else navigate({ item: null }, { push: false });
};
$("#scrim").onclick = () => requestCloseSheet();
addEventListener("keydown", (e) => {
  if ($("#overlay").hidden) return;
  if (e.key === "Escape") { e.preventDefault(); requestCloseSheet(); }
  if (e.key === "Tab") { // 簡易フォーカストラップ
    const f = [...$("#sheet").querySelectorAll("button, a[href]")];
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});

boot();
