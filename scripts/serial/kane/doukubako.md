# 鐘の道具箱（engine.js）の使い方

鐘・冬の夜・雪・丸太・音・これまでの注文の絵は、`K.start` で全部出る。**その日の新しいさわり方だけ**を書く。使う名前は `K` だけ。題（title）の「第3回」は、きのうの注文を見分けるのに使うので必ず書く。

## 見本（全文。鐘をなでると、そこが光って鳴る）
```html
<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no"><title>大晦日までに、鐘をひとつ 第3回</title></head><body>
<script>/*ENGINE*/</script>
<script>
const DATA=/*DATA*/null;
let p=null, n=0; // さわった所 {a,y,r}・鳴らした回数
function ring(){ K.strike(.5,{y:p.y/K.geo.h,hard:.5}); if(++n===3){ K.say("あすは、…"); K.end(); } }
K.touch({ hit:(x,y)=>!!K.pick(x,y), down(x,y){p=K.pick(x,y);}, move(x,y){p=K.pick(x,y)||p;}, up:ring });
K.on("front",f=>{ if(p)K.glow(f,...K.proj(p.r*Math.cos(p.a),p.y,p.r*Math.sin(p.a)),40,"255,205,130",.8); });
K.start({data:DATA,say:(K.news||"きょうは、…")+"<br>鐘を、指でなでる。"});
window.__bot=async()=>{ for(let k=0;k<3;k++){ p={a:1,y:.2+k*.2,r:K.radius(.2+k*.2)}; ring(); await K.wait(1200); } };
</script></body></html>
```

## 始めと終わり
- `K.start({data,i,j,say,fixed})` 形は省くと KEEP（無ければ 3,2）。fixed:true で鐘をゆらさない
- `K.say("1行目<br>2行目")` 上の言葉 ／ `K.button("文",関数)` 下に1つ。並べるなら `K.button([["丸太",f],["木づち",g]])`、消すなら `K.button()`
- `K.news` きのう届いた注文の1行（無ければ ""） ／ `K.has("neko")` 注文があるか
- `K.keep({w:{y,kg}})` 次の回へ（前の分に足す） ／ `K.end()` 最後まで来た（送るのは1回だけ）
- `K.wait(ms)`・`K.swing(0〜1)`（丸太がひとりで撞く）は await 可
- `__state`（hits・i・j・ended）と `__poster` は用意ずみ。`K.state.名前=値` で足す。`__bot` はその回に合わせて書く
- 表紙を撮るときは `K.still` が true。自分で描いた線・文字・つまみは、そのとき描かない（`if(K.still)return;`）

## 場所（px。毎コマ新しい）
- `K.W K.H`、`K.geo` {top:[x,y], mouth:[x,y], left, right, crown, rim, scale（1m の px）, h（鐘の高さ m）}、`K.beam` {y,h} 梁、`K.ground` 雪の上の端
- めやす: 390×688 で、梁 y95〜113、鐘 x43〜269・y207〜513、丸太の先 x285・y434、雪 y547 から下。320×488 で、梁 81〜95、鐘 x53〜203・y141〜346、雪 370。言葉は梁の上。線やボタンは雪の所
- `K.proj(x,y,z)` 鐘の座標（m。口の中心が0、上が＋y、手前が＋z）→ [画面x,y] ／ `K.pick(x,y)` 画面 → 鐘の面 {a:角度,y,r}。外れなら null
- `K.radius(y)` 高さ y の半径 ／ `K.seat(u)` てっぺんの上（u は左右 -1〜1）
- `K.shape(i,j)` 形をなめらかに変える（小数も可。3つめを true にすると、すぐ） ／ `K.cur` {i,j}
- `K.zoom` 1=そば、.1=遠く。鐘つき堂ごと小さくなる

## 絵（重なる順: b → m → 鐘 → f）
- `K.on(名前,関数)`: "back"(b) 背景。大きさが変わったときと `K.redraw()` のときだけ ／ "behind"(m,dt,t)・"front"(f,dt,t) 毎コマ。消すのは道具箱がする。dt は秒、t はミリ秒 ／ "frame"(dt,t) ／ "strike"(p,{i,j,modes,hard,y,at}) ／ "shape"(i,j) 形が決まった ／ "resize"()
- `K.look` 鐘: base・rust（さび）・lamp・moon は色 [r,g,b]、sabi・carve（浮き彫り）・gold・heat（溶けた青銅）は 0〜1、fill は下から何割まで見せるか ／ `K.scene` 夜: snow・stars・glow 0〜1、sky・hill・land 色。変えたら `K.redraw()` ／ `K.show` {bell,beam,parts}
- `K.section(f,{fill,stroke,to})` 断面を鐘に重ねる。{i,j,x,y,h} も渡すと小さな絵
- `K.knob(x,y,dx,dy,on)` 矢印のつまみ ／ `K.finger(x,y,1)` 手本の指 ／ `K.glow(c,x,y,半径,"r,g,b",濃さ)` ／ `K.shade(c,x0,y0,x1,y1,[色,色])`
- `K.trace(true)` 音の消える線 ／ `K.line(f,{modes,p,e:撞いてからの秒,x,y,w,h,color:"r,g,b"})` 波が細かいほど高い音

## 指と丸太
- `K.touch({hit(x,y),down(x,y),move(x,y,dx,dy),up()})` dx,dy はさわった所からの動き。あとから足した物が先に受ける。どれも外れなら丸太が動く。返る関数を呼ぶと外せる
- `K.log`: on、hold 撞く高さ（口から0〜1）、hard（0 丸太、.5 木づち、1 氷。音も固くなる）、thick 太さ、rope、hint 始めの手本、call「次は撞いて」の印、`draw(f,x,y,h)` 差し替え（当たる面のまん中と太さ）

## 音（指がさわったあとだけ鳴る）
- `K.strike(p,{modes,hard,y,mute})` 音・ふるえ・輪・雪・ゆれ ／ `K.modes(i,j,y)` 成分 [{f,a,tau,…}]。注文・重り・撞く高さ入り
- `K.audio.play(modes,{gain,hard,delay,lowpass,span})` 音だけ ／ `K.audio.stop()`
- `K.weight={y:口からm,kg,a}` 付けるだけで、うなり、玉も描く。a は角度（省くとよくうなる右前）。KEEP.w があれば始めから付く。場所は `K.geo.weight`

## つまずきやすい所
- 線の太さや globalAlpha は、次の絵にも残る。変えたら save / restore で戻す
- "strike" の中で K.strike を呼ばない（止まらない）。続けて鳴らすなら `K.wait` をはさむ
- さわれる広さは半径24px以上。指が乗っても見えるよう、絵は少し上か横へずらす

## 注文（自動で出る。その日の回では描かない）
足すときは parts.js に `K.part("neko",{say,look,init,resize,sky,back,frame,behind,front,strike,modes})`。書き方は engine.js の終わりの3つが見本。猫は `K.seat(.5)`（てっぺんの右）に座るので、ほかの物は別の場所へ。parts.js のいちばん外で const や let を使わない（名前がぶつかる）。
