# 第1作「大晦日までに、鐘をひとつ」の材料を作る。口の厚み5通り × 肩のしぼり5通り = 25 の鐘の、音の高さ・ふるえ方・重さを計算する
#   python -X utf8 scripts/serial/kane/calc.py [秒]    1形ずつ scripts/out/s/grid/ に残し、時間（既定50秒）が来たら止まる。もう一度呼ぶと続きから。25そろったら material.json を書く
#   python -X utf8 scripts/serial/kane/calc.py check   確かめ算（薄い輪の公式・輪に重りの公式・前の計算とのずれ）と、重りのめやすの表
# 形や定数を変えたら、先に scripts/out/s/grid/ の中を消す。材料の読み方と、作品の中で使う式は keisan.md
import os, sys, time
T0 = time.time()
for k in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"): os.environ.setdefault(k, "2")  # PC が混んでいるので、計算の糸は2本まで
import json, pathlib
import numpy as np, scipy.linalg as la

HERE = pathlib.Path(__file__).resolve().parent; ROOT = HERE.parents[2]; TMP = ROOT / "scripts/out/s/grid"
E, RHO, NU = 1.0e11, 8700., .34                                            # 青銅のおよその値: ヤング率 Pa、密度 kg/m3、ポアソン比
RIM, SHOULDER = (.020, .035, .050, .065, .080), (1.0, .95, .90, .85, .80)  # i=口の厚み m、j=肩の太さ（口の半径に対する比）
ZS, NS, KS = .22, range(2, 7), 2                                           # 撞く高さ m、ぐるりの波の数 n、それぞれ低い方から何個

# ── 断面の計算: 軸対称の形のふるえを、ぐるりの向きは cos(nθ) で分け、断面だけを2次の四角い要素で解く ──
def shape(xi, et):  # 9節点（1次元2次の形状関数の積）
    L = lambda s: np.array([s*(s-1)/2, 1-s*s, s*(s+1)/2]); dL = lambda s: np.array([s-.5, -2*s, s+.5])
    a, b, da, db = L(xi), L(et), dL(xi), dL(et)
    return np.outer(a, b).ravel(), np.outer(da, b).ravel(), np.outer(a, db).ravel()
GP = [(-np.sqrt(.6), 5/9), (0, 8/9), (np.sqrt(.6), 5/9)]
SH = [(shape(x, e), wx*we) for x, wx in GP for e, we in GP]
def modes(rz, n, clamp=None, k=4):
    """rz: (2*要素数+1, 3, 2) 断面の節点。1番目=壁に沿う向き、2番目=厚みの向き（内・中・外）。
    動きは 半径 u·cos(nθ)、ぐるり v·sin(nθ)、上下 w·cos(nθ)。戻り値は 高さHz・形（節点ごとに u,v,w）・質量の行列（π を掛けると kg）"""
    NL = (rz.shape[0]-1)//2; nn = rz.shape[0]*3; X = rz.reshape(-1, 2)
    c = E/((1+NU)*(1-2*NU)); D = np.zeros((6, 6)); D[:3, :3] = c*NU; D[[0, 1, 2], [0, 1, 2]] = c*(1-NU); D[[3, 4, 5], [3, 4, 5]] = c*(1-2*NU)/2
    K = np.zeros((3*nn, 3*nn)); M = np.zeros_like(K)
    for e in range(NL):
        ids = np.array([[3*(2*e+i)+j for j in range(3)] for i in range(3)]).ravel(); P = X[ids]
        ke = np.zeros((27, 27)); me = np.zeros((27, 27)); u, v, t = slice(0, 27, 3), slice(1, 27, 3), slice(2, 27, 3)
        for (N, dx, de), w in SH:
            J = np.array([dx@P, de@P]); dr, dz = np.linalg.inv(J)@np.array([dx, de]); r = N@P[:, 0]; f = w*abs(np.linalg.det(J))*r
            B = np.zeros((6, 27)); B[0, u] = dr; B[1, t] = dz; B[2, u] = N/r; B[2, v] = n*N/r; B[3, u] = dz; B[3, t] = dr
            B[4, u] = -n*N/r; B[4, v] = dr-N/r; B[5, v] = dz; B[5, t] = -n*N/r
            NN = np.zeros((3, 27)); NN[0, u] = N; NN[1, v] = N; NN[2, t] = N; ke += B.T@D@B*f; me += RHO*NN.T@NN*f
        q = (3*ids[:, None]+np.arange(3)).ravel(); K[np.ix_(q, q)] += ke; M[np.ix_(q, q)] += me
    free = np.arange(3*nn)
    if clamp is not None: free = np.setdiff1d(free, (3*np.array(clamp)[:, None]+np.arange(3)).ravel())
    w2, V = la.eigh(K[np.ix_(free, free)], M[np.ix_(free, free)], subset_by_index=[0, k+3])
    f = np.sqrt(np.maximum(w2, 0))/2/np.pi; U = np.zeros((3*nn, k+4)); U[free] = V; ok = f > 1.0
    return f[ok][:k], U[:, ok][:, :k], M

# ── 鐘の断面 ──
def bell(D=.80, H=.95, t0=.065, t1=.032, sh=.90, dome=.21, NL=22):
    """D=口の外径, H=胴の高さ, t0=口の厚み, t1=胴の厚み, sh=肩の太さ, dome=笠の高さ/半径（m）"""
    R = D/2; Rs = R*sh; out = []; Ld = Rs*1.12; tot = H+Ld
    for q in np.linspace(0, 1, 2*NL+1):
        l = q*tot
        if l <= H: z = l; x = l/H; r = R+(Rs-R)*(1-(1-x)**1.6); t = t1+(t0-t1)*np.exp(-(x/.13)**2)+.10*t1*x; nr, nz = 1., 0.
        else:  # 肩の曲がり角は、厚みのほうが曲がりの半径より大きいので、内側の節点が少し折り返す（高さへの影響は最大1.8%。前の回と数をそろえるため、そのまま）
            a = (l-H)/Ld*np.pi/2*.93; r = Rs*np.cos(a); z = H+dome*Rs*np.sin(a); t = t1*1.1
            nr, nz = dome*np.cos(a), np.sin(a); m = np.hypot(nr, nz); nr, nz = nr/m, nz/m
        out.append([[r-t*nr*(1-c), z-t*nz*(1-c)] for c in (0, .5, 1)])
    return np.array(out)
def param(i, j, **more): return dict(D=.80, H=.95, t0=RIM[i], t1=.020+.016*i/4, sh=SHOULDER[j], dome=.10+.22*j/4, **more)
def weight(rz):  # 回転体の体積 × 密度
    V = 0
    for a, b in zip(rz[:-1], rz[1:]):
        P = [a[0], b[0], b[2], a[2]]; V += 2*np.pi*abs(sum((x0+x1)*(x0*y1-x1*y0)/6 for (x0, y0), (x1, y1) in zip(P, P[1:]+P[:1])))
    return V*RHO
def swing(rz, n, k=KS, hold=True):
    """上の端をとめた形のふるえ。(高さHz, 動きの最大を1にそろえた形 [壁に沿う点, 内中外, u v w], モード質量 kg)"""
    nl = len(rz); f, U, M = modes(rz, n, clamp=[3*(nl-1)+j for j in range(3)] if hold else None, k=k); out = []
    for fq, x in zip(f, U.T):
        s = x.reshape(nl, 3, 3); x = x/np.max(abs(x))*(1 if s[0, 2, 0] >= 0 else -1)  # 口の外面が、外へふくらむ向きを正にそろえる
        out.append((float(fq), x.reshape(nl, 3, 3), float(np.pi*x@M@x)))              # ぐるりの積分は ∫cos²=∫sin²=π
    return out
def tones(rz, zs=ZS, Q=2600, fc=900.):
    i0 = int(np.argmin(abs(rz[:, 2, 1]-zs))); T = [(f, n, x[:, 2], mm) for n in NS for f, x, mm in swing(rz, n)]
    top = max(s[i0, 0]**2/mm for _, _, s, mm in T); cut = lambda a: [round(float(x), 3) or 0 for x in a[::3]]; out = []
    for f, n, s, mm in sorted(T, key=lambda t: t[0]):
        a = s[i0, 0]**2/mm/top*np.exp(-(f/fc)**1.3); tau = Q/np.pi/f/(1+(f/700)**1.2)  # a と tau は仮の決め方（keisan.md）
        out.append(dict(f=round(f, 1), n=n, a=round(float(a), 3) or 0, tau=round(tau, 2), mm=round(mm, 1), u=cut(s[:, 0]), v=cut(s[:, 1]), w=cut(s[:, 2])))
    return out
def one(i, j):
    p = param(i, j); rz = bell(**p); line = lambda c: [[round(float(r), 4), round(float(z), 4)] for r, z in rz[::3, c]]
    return dict(D=p["D"], H=round(float(rz[-1, 2, 1]), 3), kg=round(float(weight(rz))), prof=line(2), inn=line(0), modes=tones(rz))

def main(limit):
    TMP.mkdir(parents=True, exist_ok=True); done, each = 0, 0; ij = [(i, j) for i in range(5) for j in range(5)]
    for i, j in ij:
        fn = TMP/f"{i}{j}.json"
        if fn.exists(): continue
        if done and time.time()-T0+each > limit: break  # 混んでいて読み込みだけで時間が過ぎても、1回に1形は進める
        t = time.time(); fn.write_text(json.dumps(one(i, j), separators=(",", ":"))); each = time.time()-t; done += 1
    have = [f for i, j in ij if (f := TMP/f"{i}{j}.json").exists()]; print(f"今回 {done} 形、合計 {len(have)}/25、{time.time()-T0:.0f}秒（1形 {each:.1f}秒）")
    if len(have) < 25: return print("続きは、もう一度同じ命令で")
    G = [[json.loads((TMP/f"{i}{j}.json").read_text()) for j in range(5)] for i in range(5)]
    s = json.dumps({"grid": G}, separators=(",", ":")); (HERE/"material.json").write_text(s+"\n"); print(f"material.json {len(s)/1000:.1f}KB")

# ── 確かめ算 ──
def split(f, mm, d, m):
    """重り m kg を付けたときの2つの高さ。d=重りの所の (u, v, w)。腹が重りに来る向きでは u と w、節が来る向きでは v だけが重りを動かす"""
    u, v, w = d; return f/np.sqrt(1+m*(u*u+w*w)/mm), f/np.sqrt(1+m*v*v/mm)
def together(S, iz, m):
    """split の答え合わせ: ふるえ方 S をぜんぶ混ぜて、重り付きの鐘を解き直す。S の順に (式の分かれ方, 解き直した分かれ方) Hz"""
    mm = np.array([s[3]*(2 if s[0] == 0 else 1) for s in S]); w = 2*np.pi*np.array([s[1] for s in S]); F = []  # n=0 だけ、ぐるりの積分が 2π
    for col in ([0, 2], [1]):  # 重りの所が腹になる仲間、節になる仲間
        P = np.array([s[2][iz, 2, col] for s in S]); w2, V = la.eigh(np.diag(w*w*mm), np.diag(mm)+m*P@P.T)
        F.append(np.sqrt(w2[np.argmax(abs(V)*np.sqrt(mm)[:, None], axis=1)])/2/np.pi)  # もとのふるえ方に、いちばん近い答えを選ぶ
    return [(b-a, d-c) for (a, b), c, d in zip([split(f, q, x[iz, 2], m) for _, f, x, q in S], *F)]
def check():
    R, h = .5, .01; rz = np.array([[[R-h/2, z], [R, z], [R+h/2, z]] for z in np.linspace(-h/2, h/2, 5)]); M0 = 2*np.pi*R*h*h*RHO
    print("1. 薄い輪（半径0.5m、太さ1cm角）")
    for n in (2, 3, 4):
        th = n*(n*n-1)/np.sqrt(n*n+1)*np.sqrt(E*h*h/12/(RHO*R**4))/2/np.pi; f, x, mm = max(swing(rz, n, 2, hold=False), key=lambda s: abs(s[1][2, 1, 0])); d = x[2, 1]/x[2, 1, 0]
        print(f"   n={n} 高さ: 公式 {th:.2f} 計算 {f:.2f}Hz / モード質量: 公式 {M0*(1+1/n**2)/2:.3f} 計算 {mm/x[2, 1, 0]**2:.3f}kg / 重りでの分かれ方:", end="")
        for mu in (.001, .01, .05):  # 輪の公式: 腹 f/√(1+2μn²/(n²+1))、節 f/√(1+2μ/(n²+1))。μ=重り÷輪の重さ
            a, b = (th/np.sqrt(1+2*mu*c/(n*n+1)) for c in (n*n, 1)); p, q = split(f, mm/x[2, 1, 0]**2, d, mu*M0); print(f" μ={mu*100:g}% 公式 {b-a:.4f} 計算 {q-p:.4f}Hz", end="")
        print()
    rz = bell(**param(3, 2)); M = modes(rz, 2, k=1)[2]; o = np.zeros(len(M)); o[::3] = 1; print(f"2. 鐘 i=3 j=2 の重さ: 体積から {weight(rz):.1f}kg、質量の行列から {2*np.pi*o@M@o:.1f}kg")
    fs = lambda **q: np.array([s[0] for n in NS for s in swing(bell(**param(3, 2, **q)), n)]); print("3. 網の目を2倍細かくしたときの高さのずれ（%）:", " ".join(f"{x:+.2f}" for x in (fs(NL=44)/fs()-1)*100))
    print("4. 口や胴に 3kg 付けたときの分かれ方。重りの式と、ふるえ方を99通り混ぜて解き直した答え（いちばん低い音、Hz）"); worst = {}
    for i, j in ((3, 2), (0, 0), (4, 4)):
        rz = bell(**param(i, j)); S = [(n, *s) for n in range(11) for s in swing(rz, n, 9)]; line = []
        for iz in (0, 7, 16, 23):
            R = together(S, iz, 3); seen = {}
            for s, (p, q) in zip(S, R):
                seen[s[0]] = seen.get(s[0], 0)+1; k = {(2, 1): "いちばん低い音", (3, 1): "n=3 の1番目"}.get((s[0], seen[s[0]]), "ほかの音" if s[0] in NS and seen[s[0]] <= KS else None)
                if k and abs(q) > .05: worst.setdefault(k, []).append(abs(p/q-1)*100)
                if k == "いちばん低い音": line.append(f"{rz[iz, 2, 1]:.2f}m 式 {p:.3f} 解き直し {q:.3f}")
        print(f"   i={i} j={j}:", "　".join(line))
    print("   ずれ:", " / ".join(f"{k} 最大{max(v):.1f}%・まん中{np.median(v):.1f}%" for k, v in worst.items()))
    G = json.loads((HERE/"material.json").read_text())["grid"]; old = ROOT/"scripts/out/review1225/blank/grid"
    if old.exists():
        d = {"f": 0, "a": 0, "tau": 0, "u": 0}
        for i in range(5):
            for j in range(5):
                for x in json.loads((old/f"{i}{j}.json").read_text())["modes"]:
                    y = min((m for m in G[i][j]["modes"] if m["n"] == x["n"]), key=lambda m: abs(m["f"]-x["f"]))
                    for k in ("f", "a", "tau"): d[k] = max(d[k], abs(x[k]-y[k]))
                    d["u"] = max(d["u"], max(abs(abs(p)-abs(q)) for p, q in zip(x["u"], y["u"])))
        print("5. 前の計算（1形ずつの結果）とのずれの最大:", " ".join(f"{k} {v:.4f}" for k, v in d.items()))
    print("6. いちばん低い音が 1秒・2秒・3秒に1回うなる重り kg（口に付ける。幅は j=0〜4）")
    def need(m, sec, k=1.):  # 重りの式を逆に解く
        for _ in range(9): a, b = split(m["f"], m["mm"], [m[c][0] for c in "uvw"], k); k /= (b-a)*sec
        return k
    for i in range(5): print(f"   i={i}", " / ".join(f"{min(q):.1f}〜{max(q):.1f}" for q in ([need(g["modes"][0], sec) for g in G[i]] for sec in (1, 2, 3))))

if __name__ == "__main__":
    a = sys.argv[1] if len(sys.argv) > 1 else "50"
    check() if a == "check" else main(float(a))
