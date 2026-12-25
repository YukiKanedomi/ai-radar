# 作品を、アプリと同じ箱（serial.js）の中で動かして調べる。赤字・固まり・終われない・小さい字・はみ出し・無音を数え、コマを撮る。
#   python -X utf8 scripts/serial/check.py <作品.html か .json> <出力フォルダ> [--fast] [--keep JSON] [--orders JSON] [--engine webkit]
# 最後の1行が JSON の結果。ok が false なら出さない。Chrome は同時に1つだけ動かす（ほかの検査が終わるまで待つ）
import sys, os, re, json, time, random, pathlib, threading, functools, http.server, argparse, msvcrt, subprocess
from PIL import Image
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parents[2]
ap = argparse.ArgumentParser(); ap.add_argument("src"); ap.add_argument("out"); ap.add_argument("--fast", action="store_true")
ap.add_argument("--keep", default="{}"); ap.add_argument("--orders", default="[]"); ap.add_argument("--engine", default="chromium"); ap.add_argument("--fingers", type=int, default=30); ap.add_argument("--poster", default="")
A = ap.parse_args(); out = pathlib.Path(A.out); out.mkdir(parents=True, exist_ok=True); t0 = time.time()
src = pathlib.Path(A.src).read_text(encoding="utf8"); html = json.loads(src)["html"] if A.src.endswith(".json") else src
bad, note = [], []
if "/*DATA*/" in html or "/*ENGINE*/" in html: bad.append("差し込み口（DATA か ENGINE）が埋まっていない")
if m := re.search(r"RTCPeerConnection|iframe", html, re.I): bad.append(f"使えない物（{m[0]}）が入っている。説明の文にも書かない")
if m := re.search(r"https?://(?!www\.w3\.org/)[^\s\"'`<>)]{3,60}", html): bad.append(f"よその住所（{m[0]}）が入っている")
if len(html.encode()) > 400_000: bad.append(f"大きすぎる（{len(html.encode())//1000}KB。めやす300KB）")

# ほかの検査と重ならないように順番を待つ
(ROOT / "scripts/out").mkdir(exist_ok=True); lock = open(ROOT / "scripts/out/chrome.lock", "a+")
for _ in range(300):
    try: lock.seek(0); msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1); break
    except OSError: time.sleep(1)
else: print(json.dumps({"ok": False, "broken": True, "bad": ["検査の順番が5分回ってこなかった"]}, ensure_ascii=False)); sys.exit(1)
wait = time.time() - t0; pid = None
def hang():  # 作品に終わらない繰り返しがあると、画面が返事をしなくなる。5分半で見切って（ふだんは2分前後。PC が混んだ日の早とちりを防ぐ）、自分のブラウザだけを止める
    print(json.dumps({"ok": False, "bad": bad + ["画面が固まって返事をしない（終わらない while など）"]}, ensure_ascii=False), flush=True)
    if pid: subprocess.run(["taskkill", "/F", "/T", "/PID", str(pid)], capture_output=True)
    os._exit(1)
dog = threading.Timer(330, hang); dog.daemon = True; dog.start()

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=str(ROOT))); srv.daemon_threads = True
threading.Thread(target=srv.serve_forever, daemon=True).start(); base = f"http://127.0.0.1:{srv.server_address[1]}"
# 枠の中だけに入れる計器: 赤字・1コマの計算時間・鳴らした音
METER = """if(window!==top){const m=window.__m={err:[],raf:[],n:0,snd:[]};
addEventListener('error',e=>m.err.push(String(e.message).slice(0,200)));addEventListener('unhandledrejection',e=>m.err.push('Promise: '+String(e.reason).slice(0,200)));
const r=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>r(t=>{const a=performance.now();try{f(t)}finally{m.n++;m.raf.push(performance.now()-a);if(m.raf.length>400)m.raf.shift();}});
if(window.AudioScheduledSourceNode||window.AudioBufferSourceNode){const S=(window.AudioScheduledSourceNode||AudioBufferSourceNode).prototype,o=S.start;const P=window.AudioBufferSourceNode&&AudioBufferSourceNode.prototype;
const go=function(...a){let p=null;try{if(this.buffer){const d=this.buffer.getChannelData(0);p=0;let nan=0;for(let i=0;i<d.length;i+=7){const v=Math.abs(d[i]);if(v!==v)nan++;else if(v>p)p=v;}if(nan)m.err.push('音に数でない値');}}catch(e){}m.snd.push(p);return o.apply(this,a)};
S.start=go;if(P&&Object.prototype.hasOwnProperty.call(P,'start')){const q=P.start;P.start=function(...a){let p=0;try{const d=this.buffer.getChannelData(0);for(let i=0;i<d.length;i+=7){const v=Math.abs(d[i]);if(v>p)p=v;}}catch(e){}m.snd.push(p);return q.apply(this,a)}}}}"""
# 文字の小ささ・はみ出し・押す所の小ささ（DOM に置いた文字だけ。canvas に描いた文字は目で見る）
TEXT = """()=>{const W=innerWidth,H=innerHeight,r=[];for(const e of document.querySelectorAll('body *')){if(!e.checkVisibility||!e.checkVisibility({opacityProperty:true,visibilityProperty:true}))continue;
const own=[...e.childNodes].some(n=>n.nodeType===3&&n.data.trim());const b=e.getBoundingClientRect(),s=(e.textContent||'').trim().slice(0,14);if(!b.width)continue;
if(own&&parseFloat(getComputedStyle(e).fontSize)<12)r.push('小さい字 '+s);if(own&&(b.left<-1||b.right>W+1||b.top<-1||b.bottom>H+1))r.push('はみ出し '+s);
if(own&&e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).overflow==='hidden')r.push('切れている '+s);if(e.tagName==='BUTTON'&&(b.height<43||b.width<43))r.push('押す所が小さい '+s);}
if(document.documentElement.scrollWidth>W+1)r.push('横にはみ出し');return [...new Set(r)]}"""
fps = None; state = None; sounds = []; laps = {}; last = [time.time()]
def lap(k): laps[k] = round(time.time() - last[0], 1); last[0] = time.time()
with sync_playwright() as p:
    args = ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu"] if A.engine == "chromium" else []
    b = getattr(p, A.engine).launch(args=args)
    # 閉じるのに20秒から3分かかることがある（PC が混んでいるとき）。自分が開いたブラウザの番号を控え、最後にその1つだけを止める
    pid = next((x["id"] for x in b.new_browser_cdp_session().send("SystemInfo.getProcessInfo")["processInfo"] if x["type"] == "browser"), None) if A.engine == "chromium" else None
    c = b.new_context(viewport={"width": 390, "height": 740}, has_touch=True, device_scale_factor=2 if A.poster else 1, **({"is_mobile": True} if A.engine == "chromium" else {})); c.add_init_script(METER); g = c.new_page()
    g.on("request", lambda r: None if r.url.startswith((base, "data:", "blob:", "about:")) else bad.append("外への通信 " + r.url[:80]))
    g.goto(base + "/scripts/serial/check.html"); lap("起動")
    def open_at(w, h, keep="{}", g=g):  # 画面は1枚を使い回し、箱だけ開き直す。持ち越し（KEEP）のある人と、きょう初めて開いた人の両方を通す
        g.set_viewport_size({"width": w, "height": h}); g.evaluate("([h,k,o])=>go(h,JSON.parse(k),JSON.parse(o))", [html, keep, A.orders]); s = time.time()
        while time.time() - s < 25 and not g.evaluate("LOG.some(m=>m.t==='ready')"): g.wait_for_timeout(100)
        f = next((x for x in g.frames if x is not g.main_frame), None)
        if not g.evaluate("LOG.some(m=>m.t==='ready')"): bad.append(f"{w}x{h}: ready が来ない")
        g.wait_for_timeout(500); lap(f"開く{w}"); return f
    def bot(g, f, shots=None):  # 実演。遅い PC でも待てるよう、時間でなく合図で終わりを見る
        f.evaluate("()=>{window.__done=0;Promise.resolve(window.__bot()).then(()=>window.__done=1,e=>{window.__done=2;__m.err.push('bot: '+e)})}"); s = time.time(); k = 1
        while time.time() - s < 40:
            g.wait_for_timeout(250)
            if shots and k < 4 and time.time() - s > k * 1.9: g.screenshot(path=str(out / f"{k}.png")); k += 1
            if f.evaluate("window.__done"): break
        else: bad.append("実演が40秒たっても終わらない")
        if shots:
            for j in range(k, 4): g.screenshot(path=str(out / f"{j}.png"))
        return time.time() - s
    try:
        if A.poster:  # 表紙（縦4:5・780x975）だけを撮って終わる。__poster() があればその絵、無ければ最初の絵
            f = open_at(390, 540); f.evaluate("window.__poster&&window.__poster()"); g.wait_for_timeout(900)
            g.screenshot(path=A.poster, type="jpeg", quality=82, clip={"x": 0, "y": 52, "width": 390, "height": 488}); raise StopIteration
        # 1. ふつうの大きさで、最初から最後まで
        f = open_at(390, 740, A.keep); g.screenshot(path=str(out / "0.png"))
        if bad and "ready が来ない" in bad[-1]: bad += ["赤字 " + x for x in dict.fromkeys(f.evaluate("window.__m.err"))]; raise StopIteration  # 始まらない物は、先を調べても同じ
        bad += [f"390: {x}" for x in f.evaluate(TEXT)]
        s0 = json.dumps(f.evaluate("window.__state()")); took = bot(g, f, True); g.wait_for_timeout(700); g.screenshot(path=str(out / "4.png"))
        state = f.evaluate("window.__state()"); m = f.evaluate("window.__m"); sounds = m["snd"]; raf = sorted(m["raf"]); fps = round(raf[len(raf) // 2], 1) if raf else None
        if json.dumps(state) == s0: bad.append("実演しても様子（__state）が変わらない")
        if not state.get("ended") or not g.evaluate("LOG.some(m=>m.t==='end')"): bad.append("最後（end）まで行かない")
        if g.evaluate("LOG.filter(m=>m.t==='end').length") > 1: note.append("end の合図が2回以上")
        if took > 14: note.append(f"実演に{took:.0f}秒（PC が混んでいると延びる）")
        if fps and fps > 12: note.append(f"1コマの計算が重め（まん中の値 {fps}ミリ秒）")
        bad += [f"390 最後: {x}" for x in f.evaluate(TEXT)]; bad += ["赤字 " + x for x in dict.fromkeys(m["err"])]; keep = g.evaluate("LOG.filter(m=>m.t==='keep').at(-1)?.v||null"); lap("最初から最後まで")
        if len(json.dumps(keep, ensure_ascii=False)) > 1000: bad.append("持ち越す物（keep）が大きすぎる（1,000字まで）")
        if not A.fast:
            # 2. でたらめな指。赤字・固まり・そのあと最後まで行けない、が無いか
            f = open_at(390, 740, A.keep); rnd = random.Random(7)
            for i in range(A.fingers):
                x, y = rnd.uniform(5, 385), rnd.uniform(60, 735); g.mouse.move(x, y); g.mouse.down()
                if rnd.random() < .7: g.mouse.move(min(389, max(1, x + rnd.uniform(-220, 220))), min(739, max(55, y + rnd.uniform(-260, 260))), steps=rnd.randint(2, 6))
                g.wait_for_timeout(rnd.choice((0, 20, 90))); g.mouse.up(); g.wait_for_timeout(rnd.choice((10, 50, 140)))
            n1 = f.evaluate("__m.n"); g.wait_for_timeout(700); n2 = f.evaluate("__m.n"); g.screenshot(path=str(out / "yubi.png"))
            if n2 <= n1: bad.append("でたらめにさわると画面が固まる")
            sounds += f.evaluate("__m.snd")  # 実演は指でさわった扱いにならず、音が出せないことがある。本物の指の分も数える
            if not f.evaluate("window.__state().ended"): bot(g, f)
            if not f.evaluate("window.__state().ended"): bad.append("でたらめにさわったあと、最後まで行けない")
            bad += ["でたらめな指で赤字 " + x for x in dict.fromkeys(f.evaluate("__m.err"))]; bad += [f"でたらめな指のあと: {x}" for x in f.evaluate(TEXT)]; lap("でたらめな指")
            # 3. 小さい画面と、大きい画面（こちらは iPhone と同じ3倍の細かさで。まん中を実物大で切り取り、粗さを見る）
            g3 = b.new_context(viewport={"width": 430, "height": 900}, has_touch=True, device_scale_factor=3, **({"is_mobile": True} if A.engine == "chromium" else {})); g3.add_init_script(METER); g3 = g3.new_page(); g3.goto(base + "/scripts/serial/check.html")
            for w, h, g in ((320, 540, g), (430, 900, g3)):
                f = open_at(w, h, g=g); bad += [f"{w}: {x}" for x in f.evaluate(TEXT)]; bot(g, f); g.wait_for_timeout(500); g.screenshot(path=str(out / f"w{w}.png")); g is g3 and Image.open(out / "w430.png").convert("RGB").crop((95, 900, 1195, 2000)).save(out / "komakai.png"); bad += [f"{w} 最後: {x}" for x in f.evaluate(TEXT)]; bad += [f"{w} 赤字 {x}" for x in dict.fromkeys(f.evaluate("__m.err"))]; lap(f"大きさ{w}")
        if not sounds: note.append("音を1度も鳴らしていない")
        elif max([x for x in sounds if x is not None] or [1]) < .02: bad.append("音が小さすぎる")
    except StopIteration: pass
    except Exception as e: bad.append("検査の途中で止まった: " + str(e).split("\n")[0][:200])
    if pid: subprocess.run(["taskkill", "/F", "/T", "/PID", str(pid)], capture_output=True)
    else: b.close()
    lap("閉じる")
dog.cancel(); srv.shutdown()
ims = [Image.open(out / f"{i}.png").convert("RGB") for i in range(5) if (out / f"{i}.png").exists()]
if ims:
    s = Image.new("RGB", (400 * len(ims) - 10, 740), "white"); [s.paste(x, (i * 400, 0)) for i, x in enumerate(ims)]; s.save(out / "sheet.png")
bad = list(dict.fromkeys(bad)); r = dict(ok=not bad, bad=bad, note=note, state=state, keep=locals().get("keep"), sounds=len(sounds), frame_ms=fps, sec=round(time.time() - t0), waited=round(wait), laps=laps)
(out / "result.json").write_text(json.dumps(r, ensure_ascii=False), encoding="utf8"); print(json.dumps(r, ensure_ascii=False))
