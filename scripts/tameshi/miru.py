# お試しの下書きを、本物の画面に差しこんで調べる（公開する前の検査）。data/ と tries/ には、まだ書かない
#   python scripts/tameshi/miru.py <下書きのフォルダ（entry.json と tries/<日付>/）> <日付>
# その日付の号がまだ無いとき（練習）は、いちばん新しい号に差しこむ。写真は sp-1.png（頭）・sp-all.png（全部）・pc.png。最後の1行が JSON
import functools, http.server, json, pathlib, sys, threading
from playwright.sync_api import sync_playwright
O = pathlib.Path(sys.argv[1]).resolve(); HI = sys.argv[2]; ROOT = pathlib.Path(__file__).resolve().parents[2]
E = json.loads((O / 'entry.json').read_text()); top = json.loads((ROOT / 'data/issues.json').read_text())['issues'][0]['date']
mae = [t for t in json.loads((ROOT / 'data/tries.json').read_text())['tries'] if t['date'] not in (HI, top)]; kari = json.dumps({'tries': [{**E, 'date': top}, *mae]}, ensure_ascii=False)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_): pass
    def translate_path(self, p): # 見本だけは、下書きのフォルダから出す
        q = p.split('?')[0]; return str(O / q.lstrip('/')) if q.startswith(f'/tries/{HI}/') else super().translate_path(p)
S = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=str(ROOT))); threading.Thread(target=S.serve_forever, daemon=True).start()
bad = []
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=metal'])
    for w, h, n in ((390, 844, 'sp'), (1180, 900, 'pc')):
        c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2 if w < 500 else 1, has_touch=w < 500, is_mobile=w < 500); g = c.new_page(); g.on('pageerror', lambda e: bad.append(f'{n}: {str(e)[:120]}'))
        g.route('**/data/tries.json*', lambda r: r.fulfill(body=kari, content_type='application/json')); g.route('**/data/recent.json*', lambda r: r.fulfill(status=404, body='')) # 手元に残った古い控えを読ませない
        g.goto(f'http://127.0.0.1:{S.server_port}/?shot=1'); g.wait_for_selector('#lcd .prose')
        try: g.wait_for_selector('#rack [data-cas=t1]', timeout=8000)
        except Exception: pass
        if not g.locator('#rack [data-cas=t1]').count(): bad.append(f'{n}: カセットが棚に無い'); continue
        g.locator('#rack [data-cas=t1]').click(); g.wait_for_timeout(1500); g.screenshot(path=str(O / f'{n}-1.png'))
        m = g.locator('.mihon video, .mihon img'); k = m.count()
        if k != len(E['mihon']): bad.append(f'{n}: 見本が{k}つ')
        for i in range(k):
            m.nth(i).scroll_into_view_if_needed(); g.wait_for_timeout(900)
            if not m.nth(i).evaluate('v => v.tagName === "VIDEO" ? !v.paused && v.currentTime > 0 : v.complete && v.naturalWidth > 0'): bad.append(f'{n}: 見本{i + 1}が出ない・動かない')
        if (x := g.evaluate('document.documentElement.scrollWidth - innerWidth')) > 0: bad.append(f'{n}: 横に{x}はみ出している')
        g.screenshot(path=str(O / f'{n}-all.png'), full_page=True); c.close()
    b.close()
S.shutdown(); print(json.dumps({'bad': bad}, ensure_ascii=False))
