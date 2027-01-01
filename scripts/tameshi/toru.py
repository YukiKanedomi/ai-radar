# お試しの作品を、通信を切ったブラウザの中で動かして撮る。外のコードを Mac の上でじかに動かさないための箱
#   python scripts/tameshi/toru.py <フォルダ> --still 1.5 [--still 3]   絵を out-<秒>.png に
#   python scripts/tameshi/toru.py <フォルダ> --sheet 8                 1周を並べた絵を sheet.png に
#   python scripts/tameshi/toru.py <フォルダ> --mp4                     動画を out.mp4 に（くり返し用。音なし）
# --json を付けると、最後の1行に調べた数（動き・つなぎ目・まちがい）を JSON で出す。--limit は、固まったときに見切る秒数
# フォルダの index.html が、window.DUR（秒）・window.FPS と、その時刻の絵を描き終えてから戻る window.seek(t) を持つ。
# 通すのは、フォルダの中と three.js（jsdelivr の three@ だけ）。ほかの通信は止めて、止めた先を書き出す。
import argparse, functools, http.server, io, json, os, pathlib, signal, subprocess, sys, threading, time
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops, ImageStat
OK = 'https://cdn.jsdelivr.net/npm/three@'
a = argparse.ArgumentParser(); a.add_argument('dir'); a.add_argument('--still', type=float, action='append', default=[]); a.add_argument('--sheet', type=int); a.add_argument('--mp4', action='store_true')
a.add_argument('--size', default='1200x900'); a.add_argument('--json', action='store_true'); a.add_argument('--limit', type=int, default=0); a = a.parse_args(); D = pathlib.Path(a.dir).resolve(); W, H = map(int, a.size.split('x'))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_): pass
Q.extensions_map = {**Q.extensions_map, '.mjs': 'text/javascript', '.js': 'text/javascript', '.wasm': 'application/wasm'}
S = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=str(D))); threading.Thread(target=S.serve_forever, daemon=True).start()
def owari(d, code=1):
    if a.json: print(json.dumps(d, ensure_ascii=False), flush=True)
    else: print('だめ:' if code else 'できた', d, flush=True)
pid = None
def katamari(): # 終わらない計算があると、画面が返事をしなくなる。自分が開いたブラウザだけを止めて終わる
    owari({'ok': False, 'bad': ['画面が固まって返事をしない（終わらないくり返しか、1コマの計算が重すぎる）']})
    if pid: os.kill(pid, signal.SIGKILL)
    os._exit(1)
if a.limit: dog = threading.Timer(a.limit, katamari); dog.daemon = True; dog.start()
HOME = f'http://127.0.0.1:{S.server_port}/'; tome = set(); t0 = time.time()
def gate(r):
    u = r.request.url
    if u.startswith((HOME, 'data:', 'blob:')) or (u.startswith(OK) and r.request.method == 'GET'): return r.continue_()
    tome.add(u[:120]); r.abort()
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp']); pid = next((x['id'] for x in b.new_browser_cdp_session().send('SystemInfo.getProcessInfo')['processInfo'] if x['type'] == 'browser'), None)
    c = b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=1, service_workers='block')
    c.route('**/*', gate); c.add_init_script('delete window.RTCPeerConnection; delete window.webkitRTCPeerConnection; delete window.WebSocket; delete window.WebTransport;')
    g = c.new_page(); err = []; g.on('pageerror', lambda e: err.append(str(e)[:400])); g.on('console', lambda m: m.type == 'error' and err.append(m.text[:300]))
    g.goto(HOME)
    try: g.wait_for_function('typeof window.seek === "function"', timeout=90000)
    except Exception: owari({'ok': False, 'bad': ['window.seek が出てこない'], 'err': err[:6], 'tome': sorted(tome)[:6]}); sys.exit(1)
    dur, fps = g.evaluate('[window.DUR || 0, window.FPS || 24]')
    def shot(t): g.evaluate('async t => { await window.seek(t); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }', t); return g.screenshot(type='png')
    for t in a.still: (D / f'out-{t:g}.png').write_bytes(shot(t))
    if a.sheet:
        n = a.sheet; I = [Image.open(io.BytesIO(shot(dur * k / n))).convert('RGB').resize((W // 2, H // 2)) for k in range(n)]; o = Image.new('RGB', (W // 2 * 4, H // 2 * -(-n // 4)))
        for k, i in enumerate(I): o.paste(i, (k % 4 * (W // 2), k // 4 * (H // 2)))
        o.save(D / 'sheet.png')
    if a.mp4:
        f = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', str(fps), '-i', '-', '-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(D / 'out.mp4')], stdin=subprocess.PIPE)
        for k in range(round(dur * fps)): f.stdin.write(shot(k / fps))
        f.stdin.close(); f.wait()
    d = {'ok': True, 'dur': dur, 'fps': fps, 'bad': []}
    if a.json:
        small = lambda t: Image.open(io.BytesIO(shot(t))).convert('L').resize((200, 150)); sa = lambda x, y: round(ImageStat.Stat(ImageChops.difference(x, y)).mean[0], 2)
        ks = [dur * k / 10 for k in range(10)] if dur else [0]; I = [small(t) for t in ks]; d['hiroi'] = round(max(ImageStat.Stat(i).stddev[0] for i in I), 1)
        if d['hiroi'] < 6: d['bad'].append('画面がほとんど1色（何も写っていない）')
        if dur:
            d['ugoki'] = max(sa(I[0], i) for i in I[1:]); d['komagoto'] = sa(small(dur * .4), small(dur * .4 + 1 / fps)); d['tsunagi'] = sa(I[0], small(dur - 1 / fps))
            if d['ugoki'] < .4: d['bad'].append('絵がほとんど動いていない')
            if sa(small(dur * .37), small(dur * .37)) > .3: d['bad'].append('同じ時刻なのに、呼ぶたびに絵がちがう（時計や乱数を使っている）')
    d['err'], d['tome'], d['sec'] = err[:6], sorted(tome)[:6], round(time.time() - t0); d['bad'] += [f'プログラムのまちがい: {e}' for e in err[:3]]; d['ok'] = not d['bad']
    b.close()
S.shutdown(); owari(d, 0)
if a.limit: os._exit(0)
