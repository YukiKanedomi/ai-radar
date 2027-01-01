# お試しの作品を、通信を切ったブラウザの中で動かして撮る。外のコードを Mac の上でじかに動かさないための箱
#   python scripts/tameshi/toru.py <フォルダ> --still 1.5 [--still 3]   絵を out-<秒>.png に
#   python scripts/tameshi/toru.py <フォルダ> --sheet 8                 1周を並べた絵を sheet.png に
#   python scripts/tameshi/toru.py <フォルダ> --mp4                     動画を out.mp4 に（くり返し用。音なし）
# フォルダの index.html が、window.DUR（秒）・window.FPS と、その時刻の絵を描き終えてから戻る window.seek(t) を持つ。
# 通すのは、フォルダの中と three.js（jsdelivr の three@ だけ）。ほかの通信は止めて、止めた先を書き出す。
import argparse, functools, http.server, io, pathlib, subprocess, sys, threading, time
from playwright.sync_api import sync_playwright
from PIL import Image
OK = 'https://cdn.jsdelivr.net/npm/three@'
a = argparse.ArgumentParser(); a.add_argument('dir'); a.add_argument('--still', type=float, action='append', default=[]); a.add_argument('--sheet', type=int); a.add_argument('--mp4', action='store_true')
a.add_argument('--size', default='1200x900'); a = a.parse_args(); D = pathlib.Path(a.dir).resolve(); W, H = map(int, a.size.split('x'))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_): pass
Q.extensions_map = {**Q.extensions_map, '.mjs': 'text/javascript', '.js': 'text/javascript', '.wasm': 'application/wasm'}
S = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=str(D))); threading.Thread(target=S.serve_forever, daemon=True).start()
HOME = f'http://127.0.0.1:{S.server_port}/'; tome = set(); t0 = time.time()
def gate(r):
    u = r.request.url
    if u.startswith((HOME, 'data:', 'blob:')) or (u.startswith(OK) and r.request.method == 'GET'): return r.continue_()
    tome.add(u[:120]); r.abort()
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp']); c = b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=1, service_workers='block')
    c.route('**/*', gate); c.add_init_script('delete window.RTCPeerConnection; delete window.webkitRTCPeerConnection; delete window.WebSocket; delete window.WebTransport;')
    g = c.new_page(); err = []; g.on('pageerror', lambda e: err.append(str(e)[:400])); g.on('console', lambda m: m.type == 'error' and err.append(m.text[:300]))
    g.goto(HOME)
    try: g.wait_for_function('typeof window.seek === "function"', timeout=180000)
    except Exception: print('だめ: window.seek が出てこない', err[:6], '止めた通信', sorted(tome)[:6]); sys.exit(1)
    dur, fps = g.evaluate('[window.DUR, window.FPS || 24]')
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
    b.close()
S.shutdown(); print(f'できた {time.time() - t0:.0f}秒', '| まちがい', err[:4], '| 止めた通信', sorted(tome)[:6])
