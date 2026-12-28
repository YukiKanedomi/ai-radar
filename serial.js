/* さわれる連載（2026-12-25）: AI が毎日1回ずつ育てる「さわれる物」。今日の1本の下に1枚だけ出し、押すと全画面で開く。
   作品は AI が書いたプログラムなので、通信も端末の記憶も使えない箱（sandbox の iframe ＋ 中身の先頭に付ける CSP）の中だけで動かす。
   箱の外（ここ）が持つのは、閉じる・音の出し方・あすの注文・次の回へ持ち越す物の記憶だけ。
   作品の約束は scripts/serial/kimari.md。置き場所は serial/index.json と serial/<作品>/NN.json・NN.jpg。
   app.js の store・esc・navigate・issueDay・READS_URL・SHOT を使う */
let SERIAL = null; // serial/index.json。無ければ連載の1枚を出さない（ほかの画面はそのまま動く）
async function loadSerial() { try { SERIAL = await getJson("serial/index.json"); } catch {} } // 読めなかったときは、前に読めた物を残す

const SBOX_CSP = "default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; worker-src blob:";
const serialPath = (w, n) => `serial/${w.slug}/${String(n).padStart(2, "0")}`;
const serialMem = (slug) => { try { return JSON.parse(store.get(`air.s.${slug}`) || "{}") || {}; } catch { return {}; } };
const serialKeep = (slug, patch) => store.set(`air.s.${slug}`, JSON.stringify({ ...serialMem(slug), ...patch }));
const dayNo = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
const isNext = (o) => o.k.startsWith("tsugi"); // 「次の作品はどれに」の答え。ふつうの注文とちがい、受け皿に届いて初めて効く
const inScript = (v) => JSON.stringify(v).replace(/</g, "\\u003c"); // <script> の中に置いても閉じタグにならない

const serialDots = (w, cur) => `<div class="s-dots">${Array.from({ length: w.total }, (_, k) => {
  const e = w.eps.find((x) => x.n === k + 1);
  return e ? `<button onclick="openSerial('${esc(w.slug)}',${e.n})" aria-label="第${e.n}回"${e === cur ? ' aria-current="true"' : ""}>${e.n}</button>` : `<i>${k + 1}</i>`;
}).join("")}</div>`;

/* ── 今日画面の1枚 ── */
function serialCard() {
  const w = SERIAL?.works?.at(-1), ep = w?.eps?.at(-1);
  if (!ep || SHOT) return "";
  const gone = dayNo(ep.date, issueDay()) - 1; // 最後の回が出てから何日たったか
  if (gone > 3) return "";
  const line = gone < 1 ? esc(ep.say) : ep.n === w.total ? "完結しました。どの回も、このままさわれます。" : "きょうの回は、まだ届いていません。これまでの回は、このままさわれます。";
  const mem = serialMem(w.slug), before = w.eps.at(-2)?.n, last = (mem.orders || []).find((o) => o.n === before);
  const took = last && (ep.takes || []).includes(last.k) ? `<p class="s-took">注文の「${esc(last.t)}」が入っています。</p>` : "";
  return `<section class="serial">
    <div class="kick">さわれる連載 · 第${ep.n}回／全${w.total}回</div>
    <h2 class="lhead">${esc(w.title)}</h2>
    <p class="ldek">${line}</p>${took}
    <button class="s-cover" style="background:${esc(w.bg)}" onclick="openSerial('${esc(w.slug)}',${ep.n})"><img src="${serialPath(w, ep.n)}.jpg" alt="" onerror="this.remove()"><span>さわる<small>約1分・音が出ます</small></span></button>
    ${serialDots(w, ep)}
    ${w.seed ? `<button class="s-seed" onclick="openItem('${esc(w.seed.date)}','${esc(w.seed.id)}',this)">もとになった記事（${mdW(w.seed.date)}）</button>` : ""}
  </section>`;
}
/* ── 下の棚の先頭のカセット。1枚は記事の下にあって、記事を途中で閉じた日は目に入らないため。
   まださわっていない回があるときだけ、橙の点が付く ── */
const untouched = () => { const w = SERIAL.works.at(-1); return (serialMem(w.slug).tn || 0) < w.eps.at(-1).n; };
function serialCas() {
  const w = SERIAL?.works?.at(-1), ep = w?.eps?.at(-1);
  if (!ep || SHOT || dayNo(ep.date, issueDay()) - 1 > 3) return "";
  return `<button class="s-cas${untouched() ? " new" : ""}" onclick="openSerial('${esc(w.slug)}',${ep.n})" aria-label="さわれる連載「${esc(w.title)}」第${ep.n}回を開く">${casHtml(11, `<img src="${serialPath(w, ep.n)}.jpg" alt="" onerror="this.remove()">`)}</button>`;
}
/* ── 「振り返る」の棚: これまでの作品。絵を押すと最後の回、数字でその回が開く ── */
function serialShelf() {
  const works = (SERIAL?.works || []).filter((w) => w.eps?.length).reverse();
  if (!works.length || SHOT) return "";
  return secHtml("さわれる連載", `${works.length}作`) + works.map((w) => {
    const e = w.eps.at(-1);
    return `<section class="s-work"><button class="s-thumb" style="background:${esc(w.bg)}" onclick="openSerial('${esc(w.slug)}',${e.n})" aria-label="${esc(w.title)} 第${e.n}回を開く"><img src="${serialPath(w, e.n)}.jpg" alt="" loading="lazy" onerror="this.remove()"></button>
      <div><h3>${esc(w.title)}</h3><p>${e.n === w.total ? `全${w.total}回・完結` : `第${e.n}回まで／全${w.total}回`}</p></div>${serialDots(w)}</section>`;
  }).join("");
}
window.openSerial = (slug, n) => navigate({ s: `${slug}-${n}` });
const findSerial = (s) => {
  const [, slug, n] = /^([a-z0-9]+)-(\d+)$/.exec(s || "") || [];
  const w = SERIAL?.works?.find((x) => x.slug === slug), ep = w?.eps.find((x) => x.n === Number(n));
  return ep ? { w, ep } : null;
};

/* ── 箱: URL の ?s=作品-回 で開き、閉じたら枠ごと捨てる（音も計算も止まる） ── */
let sbox = null; // { key, el, off }
function syncSerial(s) {
  const f = findSerial(s), key = f ? s : null;
  if (sbox && sbox.key !== key) { sbox.off(); sbox = null; }
  if (key && !sbox) sbox = { key, ...openBox(f.w, f.ep) };
}
// iPhone の消音スイッチ: 「したがう」なら、消音中は鳴らず、聴いている音楽も止めない。「鳴らす」はその逆。枠の中からは変えられないので外で持つ
const loudOn = () => store.get("air.loud") === "1";
const setAudio = (type) => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch {} };

const isLight = (c) => [1, 3, 5].reduce((a, i, k) => a + parseInt(c.slice(i, i + 2), 16) * [.299, .587, .114][k], 0) > 140; // 地の色が明るいか

function openBox(w, ep, src = null) {
  const el = document.createElement("div");
  el.className = `s-full${isLight(w.bg) ? " s-day" : ""}`; el.tabIndex = -1; el.style.background = w.bg; el.style.setProperty("--bar", w.bg);
  el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", `${w.title} 第${ep.n}回`);
  const next = w.eps.find((x) => x.n > ep.n), mem = serialMem(w.slug), mine = (mem.orders || []).find((o) => o.n === ep.n);
  const orders = (ep.orders || []).filter((o) => !isNext(o) || store.get("air.key")); // 次の作品を選べるのは、登録した端末だけ
  const pics = orders.length && orders.every((o) => o.img); // 絵が全部そろっているときだけ、絵の札にする
  const got = (o) => !o ? "" : isNext(o) && o.u ? `「${o.t}」を選びました。まだ送れていないので、次に開いたときに送ります。` : `「${o.t}」、受けとりました。`;
  el.innerHTML = `<div class="s-bar">${navigator.audioSession ? `<button class="s-loud" aria-pressed="${loudOn()}">消音でも鳴らす</button>` : ""}<button class="s-back" hidden>つづき</button><span>第${ep.n}回</span><button class="s-x" aria-label="閉じる">×</button></div>
    <div class="s-stage"><img src="${serialPath(w, ep.n)}.jpg" alt="" onerror="this.remove()"><p class="s-msg" role="status"></p></div>
    <div class="s-end" hidden>
      <p class="s-next">${esc(ep.next)}</p>
      ${next ? `<button class="s-go">つづきの第${next.n}回へ</button>` : orders.length ? `<p class="s-ask">${esc(ep.ask || "あす、どれを足しますか。")}</p>
      <div class="s-ord${pics ? " pics" : ""}">${orders.map((o) => `<button data-k="${esc(o.k)}" aria-pressed="${mine?.k === o.k}">${pics ? `<img src="${esc(o.img)}" alt="">` : ""}${esc(o.t)}</button>`).join("")}</div>
      <div class="s-more"${mine || orders.some(isNext) ? "" : " hidden"}><p class="s-got" role="status">${esc(got(mine))}</p>
      ${store.get("air.key") ? `<label>${orders.some(isNext) ? "思いつきも書けます。どれも選ばずに送ると、それが次の作品になります" : "ほかに足したいこと"}<textarea rows="2" maxlength="300" placeholder="思いつきを、そのまま"></textarea></label>
      <div class="s-row"><button class="s-send">送る</button><small>作品はだれでも見られます。名前などは書かないでください。</small></div>` : ""}</div>` : ""}
      <button class="s-again">もうすこし、さわる</button>
    </div>`;
  const q = (s) => el.querySelector(s), stage = q(".s-stage");
  let frame = null, ended = false, closed = false, held = null;
  // 次の回へ持ち越す物。前の回をさわり直しただけでは、先の回で育てた物を消さない（最後まで行ったときだけ、足す形で入れかえる）
  const saveKeep = () => { const m = serialMem(w.slug); if (held && (ended || ep.n >= (m.kn || 0))) serialKeep(w.slug, { keep: { ...m.keep, ...held }, kn: Math.max(ep.n, m.kn || 0) }); };
  const fail = () => { if (!closed && !el.classList.contains("on")) q(".s-msg").textContent = "うまく動かせませんでした。右上の × で戻れます。"; };
  const wait = setTimeout(fail, 9000);
  const onMsg = (e) => {
    if (!frame || e.source !== frame.contentWindow || e.data?.serial !== 1) return; // 自分の枠から来た合図だけを聞く
    const { t, v } = e.data;
    if (t === "ready") el.classList.add("on");
    if (t === "touch") { serialKeep(w.slug, { tn: Math.max(ep.n, serialMem(w.slug).tn || 0) }); serialLog(w, ep, "o"); }
    if (t === "keep" && v && typeof v === "object" && JSON.stringify(v).length <= 1000) { held = v; saveKeep(); }
    if (t === "end" && !ended) { ended = true; saveKeep(); serialLog(w, ep, "e"); setTimeout(() => { if (!closed) q(".s-end").hidden = false; }, 1800); }
  };
  addEventListener("message", onMsg);
  (async () => {
    try {
      const html = src ?? (await getJson(`${serialPath(w, ep.n)}.json`)).html;
      if (closed) return;
      const m = serialMem(w.slug);
      frame = document.createElement("iframe");
      frame.setAttribute("sandbox", "allow-scripts"); frame.setAttribute("allow", "autoplay"); frame.title = w.title;
      frame.srcdoc = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${SBOX_CSP}">`
        + `<script>delete window.RTCPeerConnection;delete window.webkitRTCPeerConnection;window.KEEP=${inScript(m.keep || {})};window.ORDERS=${inScript((m.orders || []).filter((o) => o.n < ep.n && !isNext(o)).map(({ n, k, t }) => ({ n, k, t })))};<\/script>` + html.replace(/^\s*<!doctype html>/i, "");
      frame.addEventListener("touchstart", () => {}, { passive: true }); // iPhone の Safari は、これが無いと枠の中へ指の動きを渡さない
      stage.append(frame);
    } catch { fail(); }
  })();
  flushOrders(w);
  setAudio(loudOn() ? "playback" : "ambient");
  // さわらずに見ている回（大晦日の15分）があるので、開いているあいだは、画面を消さないように頼む。置き忘れても、20分でやめる
  let lock = null, since = Date.now();
  const awake = async () => { try { if (closed || document.hidden || Date.now() - since > 12e5) return; lock = await navigator.wakeLock.request("screen"); if (closed) lock.release(); } catch {} };
  const dim = setTimeout(() => lock?.release(), 12e5); document.addEventListener("visibilitychange", awake); awake();
  document.body.style.overflow = "hidden";
  document.body.append(el);
  q(".s-x").onclick = () => closeSerial();
  el.focus({ preventScroll: true });
  if (q(".s-loud")) q(".s-loud").onclick = (e) => { const on = !loudOn(); store.set("air.loud", on ? "1" : "0"); e.currentTarget.setAttribute("aria-pressed", on); setAudio(on ? "playback" : "ambient"); };
  const card = (show) => { q(".s-end").hidden = !show; q(".s-back").hidden = show; };
  q(".s-again").onclick = () => card(false); q(".s-back").onclick = () => card(true);
  if (q(".s-go")) q(".s-go").onclick = () => navigate({ s: `${w.slug}-${next.n}` }, { push: false });
  el.querySelectorAll(".s-ord button").forEach((b) => { b.onclick = () => {
    const o = { n: ep.n, k: b.dataset.k, t: b.textContent, u: 1 }; // u は「まだ受け皿に届いていない」の印
    serialKeep(w.slug, { orders: [...(serialMem(w.slug).orders || []).filter((x) => x.n !== ep.n), o].sort((a, c) => a.n - c.n) });
    el.querySelectorAll(".s-ord button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    q(".s-more").hidden = false; q(".s-got").textContent = isNext(o) ? "送っています…" : got(o);
    flushOrders(w).then(() => { if (isNext(o)) q(".s-got").textContent = got((serialMem(w.slug).orders || []).find((x) => x.n === ep.n)); });
  }; });
  if (q(".s-send")) q(".s-send").onclick = async (e) => {
    const ta = q(".s-more textarea"), text = ta.value.trim(), b = e.currentTarget; if (!text) return;
    b.disabled = true; q(".s-got").textContent = "送っています…";
    const ok = await serialSend(w, ep, (serialMem(w.slug).orders || []).find((o) => o.n === ep.n), text);
    b.disabled = false; if (ok) ta.value = "";
    q(".s-got").textContent = ok ? `受けとりました。${orders.some(isNext) ? "次の作品を始める" : "あすの回を作る"}ときに読みます。` : "送れませんでした。文はそのまま残してあります。";
  };
  return { el, off() { closed = true; clearTimeout(wait); clearTimeout(dim); document.removeEventListener("visibilitychange", awake); lock?.release(); removeEventListener("message", onMsg); setAudio("auto"); el.remove(); document.querySelector(".s-cas")?.classList.toggle("new", untouched()); document.body.style.overflow = ""; } };
}
// ふつうは「戻る」と同じ。リンクからじかに開いたときや、作品が履歴を使ったときは戻る先が無いので、少し待って残っていたら、その場で閉じる
const closeSerial = () => {
  const shut = () => navigate({ s: null }, { push: false }), was = sbox;
  if (!history.state?.hasItem) return shut();
  history.back(); setTimeout(() => { if (sbox && sbox === was) shut(); }, 500);
};
addEventListener("keydown", (e) => { if (sbox && e.key === "Escape") { e.preventDefault(); closeSerial(); } });

/* ── 受け皿へ: 注文とひとことは「ひとこと」と同じ道で、空いている記事の番号 v9 を使って送る（reads.mjs は v9 を選定に混ぜない）。
   登録した端末だけが送る。端末の中の注文だけでも、次の回は変わる ── */
async function serialSend(w, ep, o, text) {
  if (SHOT || !READS_URL || !store.get("air.key")) return false;
  try {
    const body = { key: store.get("air.key"), k: "c", date: ep.date, id: "v9", text: `[${w.slug} ${ep.n}] ${o?.k || "-"} ${o?.t || ""}｜${text}` };
    return (await (await fetch(READS_URL, { method: "POST", body: JSON.stringify(body) })).json()).ok === true;
  } catch { return false; }
}
// まだ届いていない注文を、古い順に1つずつ送る。続けて選び直しても、最後に選んだ物が最後に着く
let sending = Promise.resolve();
const flushOrders = (w) => (sending = sending.then(async () => {
  for (const o of (serialMem(w.slug).orders || []).filter((x) => x.u)) {
    const ep = w.eps.find((x) => x.n === o.n); if (!ep || !(await serialSend(w, ep, o, ""))) return;
    serialKeep(w.slug, { orders: serialMem(w.slug).orders.map((x) => x.n === o.n && x.k === o.k ? { n: x.n, k: x.k, t: x.t } : x) });
  }
}).catch(() => {}));
// さわった(o)・最後まで行った(e) を、回ごとに1度だけ記録する
function serialLog(w, ep, kind) {
  const me = store.get("air.key"), sent = serialMem(w.slug).sent || {};
  if (SHOT || !READS_URL || !me || !navigator.sendBeacon || (sent[ep.n] || "").includes(kind)) return;
  if (navigator.sendBeacon(READS_URL, JSON.stringify({ key: me, k: kind, date: ep.date, no: ep.n, id: "v9", type: "連載", genre: `${w.slug} 第${ep.n}回` })))
    serialKeep(w.slug, { sent: { ...sent, [ep.n]: (sent[ep.n] || "") + kind } });
}
