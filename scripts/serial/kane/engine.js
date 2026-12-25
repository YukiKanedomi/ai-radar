/* 鐘の道具箱。全部の回で使う。使い方は doukubako.md。外に置く名前は window.K だけ */
(()=>{"use strict";
const TAU=Math.PI*2,SIDE=1.178,clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),mix=(a,b,t)=>a+(b-a)*t,ease=x=>(x=clamp(x,0,1),x*x*(3-2*x)),num=(x,d)=>Number.isFinite(x)?x:d;
const send=m=>{try{parent.postMessage({serial:1,...m},"*")}catch(e){}};
const ORD=Array.isArray(window.ORDERS)?window.ORDERS:[],calm=matchMedia("(prefers-reduced-motion:reduce)").matches;
let KEEP={...(window.KEEP||{})};

const K=window.K={W:innerWidth,H:innerHeight,b:null,m:null,f:null,t:0,hits:0,ended:false,still:false,state:{}, // still: 表紙を撮るとき true
  size:1,grow:1,zoom:1,                      // 鐘の大きさ（倍）・育ちぐあい・はなれて見る（0.1=遠く）
  look:{base:[.30,.235,.16],sabi:.5,rust:[.20,.29,.25],lamp:[1,.60,.27],lampDir:[-.85,-.25,.45],moon:[.62,.78,1],moonDir:[.75,.55,.35],carve:0,gold:0,heat:0,fill:1},
  scene:{snow:1,stars:1,hills:true,glow:1,sky:["#0a1020","#17223b","#2d3451"],hill:["#1a2440","#111a2f"],land:["#98a1b6","#2c3246","#0f131f"]},
  show:{bell:true,beam:true,parts:true},
  beam:{y:0,h:0},ground:0,geo:{top:[0,0],mouth:[0,0],left:0,right:0,crown:0,rim:0,scale:1,h:1},cur:{i:3,j:2},
  log:{on:true,pull:0,max:90,hold:num(KEEP.hit,.23),hard:0,thick:1,rope:true,hint:true,call:false},
  weight:KEEP.w||null,                       // 重り {y:口からの高さ m, kg, a:角度}。a を省くと右前67.5度。うなりが生まれる
  get news(){return book[K.fresh]?.say||"";},  // きのうの注文が届いた、の1行。無ければ ""
  has:k=>ORD.some(o=>o.k===k)};
const DAY=+(/第(\d+)回/.exec(document.title)||[])[1]||0,newest=ORD[ORD.length-1]; // 題（title）の「第3回」で、きょうを知る
K.fresh=newest&&(!DAY||newest.n===DAY-1)?newest.k:""; // きのう届いた注文。きのう選んでいなければ ""

/* ── 合図。中で赤字が出ても、画面は止めない ── */
const hooks={},told=new Set(),live=[],book={};
const call=(o,n,...a)=>{try{return o[n](...a)}catch(e){const k=o[n]||n;if(!told.has(k)){told.add(k);setTimeout(()=>{throw e});}}};
const ink={behind:1,front:1,strike:1},run=(n,...a)=>{for(const p of live)if(p[n]&&(K.show.parts||!ink[n]))call(p,n,...a);if(!K.still||n!=="strike")for(const h of hooks[n]||[])call(h,"fn",...a);};
K.on=(n,fn)=>{(hooks[n]=hooks[n]||[]).push({fn});};
K.part=(name,p)=>{book[name]=p;};

/* ── 形: 計算した25の形と、そのあいだ ── */
const N=48,LIP=5,blank=()=>({o:new Float32Array(N*4),n:new Float32Array(N*4),h:1}),bell=blank(),tgt={i:3,j:2},vel={i:0,j:0};
let G=null,C=null,Hm=0,Dm=0,shaped=true;
function curve(pts,val,n){ // 計算の15点を、なめらかな線にする。[半径, 高さ, ふるえ] の並び
  const L=pts.length-1,wt=[0],d=[0],col=[pts.map(p=>p[0]),pts.map(p=>p[1]),pts.map((_,k)=>Math.abs(val[k]||0))],out=[];
  for(let k=0;k<L;k++){const x=k/L;wt.push(wt[k]+(x<.57?2:x<.85?5:3));d.push(d[k]+Math.max(1e-6,Math.hypot(pts[k+1][0]-pts[k][0],pts[k+1][1]-pts[k][1])));}
  const tilt=col.map(y=>y.map((_,k)=>{const s=k=>(y[k+1]-y[k])/(d[k+1]-d[k]);if(!k)return s(0);if(k===L)return s(L-1);const a=s(k-1),b=s(k);return a*b<=0?0:2*a*b/(a+b);}));
  for(let q=0;q<n;q++){const s=q/(n-1)*wt[L];let k=0;while(k<L-1&&wt[k+1]<s)k++;const u=(s-wt[k])/(wt[k+1]-wt[k]),h=d[k+1]-d[k],a=u*u,b=a*u;
    out.push(col.map((y,c)=>(2*b-3*a+1)*y[k]+(b-2*a+u)*h*tilt[c][k]+(3*a-2*b)*y[k+1]+(b-a)*h*tilt[c][k+1]));}
  return out; }
function prepare(){ C=G.map(row=>row.map(c=>{ const m=c.modes.find(m=>m.n===2)||c.modes[0],u=m.u||[],r0=c.inn[0][0],r1=c.prof[0][0],w=r1-r0;
  const lip=[[r0,.010],[r0+w*.06,.002],[r0+w*.3,-.004],[r0+w*.7,-.004],[r1-w*.06,.001]].map(p=>[...p,Math.abs(u[0]||1)]),out=curve(c.prof,u,N-LIP);out[0][1]+=.008;
  const flat=l=>{const a=new Float32Array(N*4);l.forEach((p,k)=>a.set(p,k*4));return a;};
  Hm=Math.max(Hm,c.H);Dm=Math.max(Dm,r1*2);return{o:flat([...lip,...out]),n:flat(curve(c.inn,u,N)),h:c.H}; })); }
function blend(i,j,to){ // o は外がわ（下から上へ）、n は内がわ。4つずつ [半径, 高さ, ふるえ, 0]（m）
  const a=clamp(Math.floor(i),0,3),c=clamp(Math.floor(j),0,3),s=i-a,t=j-c,P=C[a][c],Q=C[a+1][c],R=C[a][c+1],S=C[a+1][c+1],w=[(1-s)*(1-t),s*(1-t),(1-s)*t,s*t];
  for(const q of["o","n"]){const o=to[q],x=P[q],y=Q[q],u=R[q],v=S[q];for(let k=0;k<o.length;k++)o[k]=(x[k]*w[0]+y[k]*w[1]+u[k]*w[2]+v[k]*w[3])*(k%4<2?K.size:1);}
  to.h=(P.h*w[0]+Q.h*w[1]+R.h*w[2]+S.h*w[3])*K.size;return to; }
K.form=(i,j)=>blend(clamp(i,0,4),clamp(j,0,4),blank());
K.shape=(i,j,fast)=>{ tgt.i=clamp(num(i,tgt.i),0,4);tgt.j=clamp(num(j,tgt.j),0,4);shaped=false; if(fast){Object.assign(K.cur,tgt);vel.i=vel.j=0;shaped=true;blend(K.cur.i,K.cur.j,bell);} };
function morph(dt){ if(shaped)return; let far=0; const n=Math.ceil(dt/.012),h=dt/n; // ねんどのように、少し行きすぎて止まる
  for(const q of["i","j"]){for(let s=0;s<n;s++){vel[q]+=((tgt[q]-K.cur[q])*300-vel[q]*25)*h;K.cur[q]+=vel[q]*h;}far+=Math.abs(tgt[q]-K.cur[q])+Math.abs(vel[q])*.05;}
  if(far<.012){Object.assign(K.cur,tgt);vel.i=vel.j=0;shaped=true;} blend(K.cur.i,K.cur.j,bell);
  if(shaped&&tgt.i%1===0&&tgt.j%1===0){warm();run("shape",tgt.i,tgt.j);} }
K.radius=(y,f=bell)=>{for(let k=LIP;k<N-1;k++){const a=f.o[k*4+1],b=f.o[k*4+5];if(b>=y)return mix(f.o[k*4],f.o[k*4+4],clamp((y-a)/(b-a||1),0,1));}return f.o[N*4-4];}; // 高さ y の外の半径

/* ── 見る位置: 下から少し見上げる ── */
const cam={s:Math.sin(-.25),c:Math.cos(.25),y:0,z:1,py:0,k:1,cx:0,cy:0,rest:16},sway={a:0,v:0,on:!calm};
function eye(x,y,z,a){ // 鐘の座標 → 画面
  if(a){const S=Math.sin(a),Q=Math.cos(a),d=y-cam.py,X=x*Q-d*S;y=cam.py+x*S+d*Q;x=X;}
  y-=cam.y;const w=cam.z-(cam.s*y+cam.c*z);return[cam.cx+cam.k*x/w,cam.cy-cam.k*(cam.c*y-cam.s*z)/w]; }
K.proj=(x,y,z=0)=>{const p=eye(x,y,z,sway.a);return[mix(K.W*.4,p[0],K.zoom),mix(K.ground,p[1],K.zoom)];};
K.fit=()=>{ // 画面の大きさから、置き場所を決める
  const {W,H}=K,s=K.size,R=Dm/2*s;
  K.beam.y=K.still?H*.07:Math.max(26+Math.min(19,W*.0487)*3.5,H*.138);K.beam.h=clamp(H*.026,14,24);K.ground=H-(K.still?H*.15:clamp(H*.205,118,190));
  Object.assign(cam,{y:Hm/2*s,py:0,z:3.6*Math.max(Hm,Dm)*s,k:1,cx:0,cy:0,rest:clamp(W*.045,14,28)});
  let wide=0,low=0,high=0;for(let a=0;a<36;a++){const p=eye(R*Math.cos(a/36*TAU),0,R*Math.sin(a/36*TAU));wide=Math.max(wide,p[0]);low=Math.max(low,p[1]);}
  for(const f of[C[0][0],C[0][4]])for(let k=LIP;k<N;k++)high=Math.min(high,eye(0,f.o[k*4+1]*s,f.o[k*4]*s)[1]);
  const under=K.beam.y+K.beam.h,m0=K.ground-H*.05,k0=Math.min(clamp(.58+(H/W-1.76)*.12,.56,.63)*W/2/wide,(m0-under-Math.max(46,H*.085))/(low-high));
  const m1=K.ground-5,k1=Math.min(k0*s,(m1-under-46)/(low-high),.37*W/wide),g=s>1?K.grow:0; // 大きい鐘は、入るだけ大きく見せる
  cam.k=mix(k0,k1,g);cam.cx=W*.4;cam.cy=mix(m0,m1,g)-cam.k*low;cam.py=cam.y+(cam.cy-under)*cam.z/(cam.k*cam.c); };
function place(){ const g=K.geo,o=bell.o,R=o[LIP*4];g.scale=cam.k/cam.z*K.zoom;g.h=bell.h;g.mouth=K.proj(0,0);g.crown=g.left=1e9;g.rim=g.right=-1e9;
  for(let k=LIP;k<N;k++){const p=K.proj(0,o[k*4+1],o[k*4]);if(p[1]<g.crown){g.crown=p[1];g.top=p;}}
  for(let a=0;a<24;a++){const p=K.proj(R*Math.cos(a/24*TAU),0,R*Math.sin(a/24*TAU));g.left=Math.min(g.left,p[0]);g.right=Math.max(g.right,p[0]);g.rim=Math.max(g.rim,p[1]);} }
K.seat=u=>{ // てっぺんのふちの点。u は左右（-1〜1）
  const o=bell.o,d=clamp(u,-1,1)*K.radius(bell.h*.93);let q=null;for(let k=LIP;k<N;k++){const r=o[k*4];if(r<Math.abs(d))continue;const p=K.proj(d,o[k*4+1],Math.sqrt(r*r-d*d));if(!q||p[1]<q[1])q=p;}return q||K.geo.top; };
K.pick=(x,y)=>{ // 画面の点 → 鐘の手前の面 {a:角度, y:高さ m, r:半径}。外れていれば null。描くときは K.proj(r*cos(a), y, r*sin(a))
  const g=K.geo;let h=(g.rim-y)/(g.rim-g.crown)*bell.h,r=0,c=0;for(let n=0;n<8;n++){h=clamp(h,0,bell.h*.93);r=K.radius(h);c=(x-K.proj(0,h)[0])/(r*g.scale);if(Math.abs(c)>1)return null;h-=(y-K.proj(r*c,h,r*Math.sqrt(1-c*c))[1])/g.scale;}
  return h<-.02||h>bell.h*.96?null:{a:Math.acos(c),y:clamp(h,0,bell.h*.93),r}; };

/* ── 音: 成分を足し合わせる ── */
const SPAN=9,STEP=900,bufs=new Map(),envs=new Map(),voices=[];let ac=null,out=null;
const save=(map,key,max,v)=>{if(map.size>=max)map.delete(map.keys().next().value);map.set(key,v);return v;};
const name=(l,...o)=>o.join()+l.map(m=>[m.f.toFixed(2),m.a.toFixed(4),m.tau.toFixed(2)]).join(";");
function full(modes,hard){ // 小さなスピーカーのために、いちばん低い音の2倍・3倍を薄く足し、300Hzより上を厚くする。固い物ほど高い成分が立つ
  const fc=900*(1+3*hard),l=modes.filter(m=>m.a>0&&m.f>0).map(m=>({f:m.f,tau:m.tau,a:m.a*Math.exp(clamp((m.f/900)**1.3-(m.f/fc)**1.3,-4,3))}));if(!l.length)return l;
  const lo=Math.min(...l.map(m=>m.f)),add=l.filter(m=>m.f<lo+12).flatMap(m=>[{f:lo+m.f,a:m.a*.30,tau:m.tau*.85},{f:lo*2+m.f,a:m.a*.22,tau:m.tau*.7}]);
  const sum=q=>q.reduce((s,m)=>s+m.a*m.a*m.tau,0),low=sum([...l,...add].filter(m=>m.f<=300)),high=sum(l.filter(m=>m.f>300)),g=high>0?clamp(Math.sqrt(.7*low/high),1,5):1;
  return [...l.map(m=>({...m,a:m.f>300?m.a*(1+(g-1)*Math.min(1,1500/m.f)):m.a})),...add]; }
function env(modes,hard=0){ // 音の大きさの移り変わり。E はうなり入り、S はうなり抜き
  const key=name(modes,hard),old=envs.get(key);if(old)return old;const l=full(modes,hard).sort((a,b)=>a.f-b.f),sets=[],E=new Float32Array(STEP+1),S=new Float32Array(STEP+1);
  for(const m of l){const g=sets[sets.length-1];g&&m.f-g[0].f<14?g.push(m):sets.push([m]);}const all=l.reduce((s,m)=>s+m.a,0)||1;
  for(let n=0;n<=STEP;n++){const t=n/STEP*SPAN;for(const g of sets){let x=0,y=0;for(const m of g){const q=m.a*Math.exp(-t/m.tau)/all,h=TAU*(m.f-g[0].f)*t;x+=q*Math.cos(h);y+=q*Math.sin(h);S[n]+=q;}E[n]+=Math.hypot(x,y);}}
  return save(envs,key,24,{E,S,lo:l.length?l[0].f:100}); }
const beat=(v,t)=>{const n=clamp(Math.round(t/SPAN*STEP),0,STEP);return v.S[n]>1e-6?v.E[n]/v.S[n]:0;};
const audio=K.audio={ctx:null,
  wake(){ if(!ac){const A=window.AudioContext||window.webkitAudioContext;if(!A)return;ac=audio.ctx=new A();out=ac.createDynamicsCompressor();out.threshold.value=-7;out.knee.value=5;out.ratio.value=14;out.attack.value=.002;out.release.value=.12;out.connect(ac.destination);}
    if(ac.state!=="running")ac.resume()?.catch(()=>{}); },
  render(modes,{hard=0,span=SPAN}={}){ // 同じ音は作り置きを返す
    if(!ac)audio.wake();if(!ac)return null;const key=name(modes,hard,span),old=bufs.get(key);if(old)return old;
    const sr=ac.sampleRate,M=Math.floor(sr*span),bu=ac.createBuffer(1,M,sr),d=bu.getChannelData(0);
    for(const m of full(modes,hard)){if(m.f>sr*.45)continue;const w=TAU*m.f/sr,k=Math.exp(-1/(m.tau*sr)),c=2*Math.cos(w)*k,q=k*k,e=Math.min(M,Math.ceil(m.tau*sr*9));let y1=0,y2=-Math.sin(w)*m.a/k;for(let n=0;n<e;n++){const y=c*y1-q*y2;y2=y1;y1=y;d[n]+=y;}}
    let top=1e-9,z=0,s=9;for(let n=0;n<M;n+=3)top=Math.max(top,Math.abs(d[n]));
    const cut=Math.max(.02,.05+.45*hard),len=sr*(.05-.03*hard);for(let n=0;n<len*4&&n<M;n++){s=s*16807%2147483647;z+=(s/1073741823-1-z)*cut;d[n]+=z*top*(1.1-.6*hard)*Math.exp(-n/len*2);} // 当たる瞬間の「コツッ」。それらしく足した物
    top=1e-9;const a=sr*(.004-.003*hard),f=sr*Math.min(.6,span*.5);for(let n=0;n<M;n++){if(n<a)d[n]*=n/a;if(M-n<f)d[n]*=(M-n)/f;top=Math.max(top,Math.abs(d[n]));}for(let n=0;n<M;n++)d[n]*=.8/top;
    return save(bufs,key,14,bu); },
  play(modes,{gain=.8,hard=0,delay=0,lowpass=6000,span=SPAN,main=false}={}){ const bu=audio.render(modes,{hard,span});if(!bu)return;audio.wake();
    const s=ac.createBufferSource(),g=ac.createGain(),l=ac.createBiquadFilter(),v={s,g,main};s.buffer=bu;l.type="lowpass";l.frequency.value=lowpass;g.gain.value=gain;s.connect(l);l.connect(g);g.connect(out);s.start(ac.currentTime+delay);
    s.onended=()=>{const k=voices.indexOf(v);if(k>=0)voices.splice(k,1);};voices.push(v);if(voices.length>9)hush(voices[0]); },
  stop(){voices.slice().forEach(v=>hush(v));} };
function hush(v,s=.09){ const k=voices.indexOf(v);if(k>=0)voices.splice(k,1);try{v.g.gain.setTargetAtTime(0,ac.currentTime,s);v.s.stop(ac.currentTime+s*7);}catch(e){} }
/* いまの鐘の、音の成分 [{f:高さHz, a:大きさ, tau:消える秒, …}]。撞く高さ y・重り・注文の効き目を入れた物。式は keisan.md */
const along=(c,q,z)=>{const p=c.prof;let k=1;while(k<p.length-1&&p[k][1]<z)k++;return mix(q[k-1],q[k],clamp((z-p[k-1][1])/(p[k][1]-p[k-1][1]),0,1));};
K.modes=(i=tgt.i,j=tgt.j,y=K.log.hold)=>{ const c=G[clamp(Math.round(i),0,4)][clamp(Math.round(j),0,4)],w=K.weight,th=w?.a??SIDE,big=K.size**3,e=(m,z)=>along(c,m.u,z)**2/m.mm;let l=c.modes.filter(m=>m.a>0).map(m=>({...m}));
  if(y!==.23){const top=Math.max(...c.modes.map(m=>e(m,.22)));l=c.modes.map(m=>({...m,a:e(m,y*c.H)/top*Math.exp(-((m.f/900)**1.3))}));} // よく動く所を撞くほど大きい
  if(w)l=l.flatMap(m=>{const [u,v,q]=[m.u,m.v,m.w].map(q=>along(c,q,w.y/K.size)),a=w.kg*(u*u+q*q)/m.mm/big,b=w.kg*v*v/m.mm/big,d=(a-b)/2,z=Math.sign(d)*Math.cos(2*m.n*th),s=1+(a+b)/2;return[{...m,f:m.f/Math.sqrt(s+Math.abs(d)),a:m.a*(1+z)/2},{...m,f:m.f/Math.sqrt(s-Math.abs(d)),a:m.a*(1-z)/2}].filter(m=>m.a>1e-4);}); // 重りで1つの音が近い2つに分かれ、うなる
  for(const p of live)if(p.modes)l=call(p,"modes",l)||l;for(const h of hooks.modes||[])l=call(h,"fn",l)||l;return l; };
const loud=l=>l.reduce((s,m)=>s+m.a,0)||1,warm=()=>{if(ac&&G)setTimeout(()=>audio.render(K.modes(),{hard:K.log.hard}),20);}; // 先に作る

/* ── 立体: 断面をぐるりと回した形。口のふるえは、大きくして見せる ── */
const TILT=`const float TS=${cam.s},TC=${cam.c};`,VS=`attribute vec2 p;uniform vec4 P[${N}];uniform vec3 c;uniform vec4 e;uniform vec2 o,v;varying vec3 n,w;varying vec2 k;${TILT}
void main(){vec4 a=P[int(p.y+.5)],b=P[int(max(p.y-1.,0.)+.5)],d=P[int(min(p.y+1.,${N-1}.)+.5)];float C=cos(p.x),S=sin(p.x),r=a.x+v.x*a.z*cos(2.*p.x)+v.y*a.z*a.z*cos(3.*p.x);
vec2 g=normalize(vec2(d.y-b.y,b.x-d.x)+vec2(1e-6,0.));w=vec3(r*C,a.y,r*S);k=vec2(p.x,p.y);float X=w.x*o.y-(w.y-c.z)*o.x,Y=c.z+w.x*o.x+(w.y-c.z)*o.y-c.x,z=c.y-(TS*Y+TC*w.z);
gl_Position=vec4(X*e.x+e.z*z,(TC*Y-TS*w.z)*e.y+e.w*z,(z/c.y-1.)*.8*z,z);n=vec3(g.x*C,TC*g.y-TS*g.x*S,TS*g.y+TC*g.x*S);}`;
// relief は浮き彫り（look.carve）: 横と縦の帯、乳（ち）の並び、撞く所の丸
const FS=`precision highp float;varying vec3 n,w;varying vec2 k;uniform float inn,hh;uniform vec4 hot;uniform vec3 base,rust,lamp,ld,moon,md,q;${TILT}
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return ns(p)*.5+ns(p*2.1)*.3+ns(p*4.7)*.2;}float ln(float x,float c,float s){return 1.-smoothstep(0.,s,abs(x-c));}
float relief(float a,float v){float c=fract(a/1.5708+.5)-.5,u=abs(c);
float r=ln(v,.055,.012)+ln(v,.145,.009)+ln(v,.29,.008)+ln(v,.365,.008)+ln(v,.605,.008)+ln(v,.83,.009)+ln(v,.885,.012)+step(.145,v)*step(v,.83)*(ln(u,.085,.014)+.6*ln(u,.125,.010));
vec2 g=vec2((fract(a/1.5708)-.145)/.71*5.,(v-.622)/.192*4.);if(g.x>0.&&g.x<5.&&g.y>0.&&g.y<4.)r+=1.5*(1.-smoothstep(.006,.021,length((fract(g)-.5)*vec2(.089,.048))));
vec2 s=vec2(c*.628,v-.3275);float d=length(s);return min(r*step(.052,d)+(1.-smoothstep(.040,.050,d))*(.75+.45*cos(8.*atan(s.y,s.x+1e-5))*step(.013,d)),1.6);}
void main(){if(w.y>hot.w*hh)discard;vec3 N=normalize(n);if(inn>.5)N=-N;float g=fb(vec2(k.x*5.,w.y*9.)),g2=fb(vec2(k.x*22.,w.y*40.)),rl=0.;N=normalize(N+vec3(g2-.5,(g-.5)*.8,0.)*.16);
if(q.y>0.&&inn<.5){float v=w.y/hh;rl=relief(k.x,v);vec3 T=vec3(-sin(k.x),-TS*cos(k.x),TC*cos(k.x)),U=cross(T,N);N=normalize(N-q.y*.0055*(T*(relief(k.x+.008,v)-rl)/.0032+U*(relief(k.x,v+.003)-rl)/.003));}
vec3 R=reflect(vec3(0,0,-1),N);float mo=pow(max(dot(N,md),0.),2.),la=pow(max(dot(N,ld),0.),1.6),sm=smoothstep(.92-q.x,1.22-q.x,g+q.y*.10*(.4-rl))*(1.-.8*q.z);
vec3 al=mix(base,rust,sm)*(1.+q.y*(.55*min(rl,1.)-.10)),col=al*(.20+.95*mo*moon+2.1*la*lamp);
vec3 sp=pow(max(dot(R,normalize(ld+vec3(.15,.30,.25))),0.),22.)*lamp*vec3(.75,.90,1.05)+pow(max(dot(R,md),0.),30.)*moon*.5;col+=sp;
if(q.z>0.){vec3 ev=mix(vec3(.05,.06,.10),vec3(.15,.18,.27),smoothstep(-.5,.6,R.y))+vec3(.28,.30,.36)*smoothstep(-.10,-.55,R.y)+lamp*1.5*pow(max(dot(R,ld),0.),3.)+moon*.55*pow(max(dot(R,md),0.),5.);
col=mix(col,vec3(1.,.70,.27)*(ev*1.15+.10)*(1.+q.y*(.5*min(rl,1.)-.15))+sp*1.2,q.z*(1.-.6*sm));}
col+=pow(1.-max(N.z,0.),3.)*moon*vec3(.16,.19,.24)+max(-N.y,0.)*vec3(.050,.056,.074);
if(inn>.5)col=(vec3(.030,.026,.028)+la*lamp*vec3(.20,.18,.167))*mix(1.5,.6,smoothstep(0.,.35,w.y/hh));
col+=hot.x*vec3(.32,.20,.08)*(1.-smoothstep(0.,.5,abs(w.y-hot.y)));
if(hot.z>0.){float z=max(N.z,0.);col=mix(col,mix(vec3(.55,.05,.01),vec3(1.5,.7,.19),clamp(hot.z*1.2-.6+.5*g+.6*(z-.5),0.,1.))*(.55+.6*z),smoothstep(0.,.35,hot.z));}
gl_FragColor=vec4(pow(max(col,0.),vec3(.86)),1.);}`;
const ROUND=112;let gl=null,glc=null,prog=null,at={},flick=1;const U=(n,...v)=>gl[`uniform${v.length}f`](at[n]=at[n]||gl.getUniformLocation(prog,n),...v);
function init3(){ gl=glc.getContext("webgl",{alpha:true,antialias:true});if(!gl)return;
  const make=(t,s)=>{const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);return x;};
  prog=gl.createProgram();at={};gl.attachShader(prog,make(gl.VERTEX_SHADER,VS));gl.attachShader(prog,make(gl.FRAGMENT_SHADER,FS));gl.linkProgram(prog);gl.useProgram(prog);
  const v=new Float32Array(N*(ROUND+1)*2),ix=new Uint16Array((N-1)*ROUND*6);let a=0,b=0; // 点は角度と段の番号だけ。形は毎コマ P で渡す
  for(let i=0;i<N;i++)for(let j=0;j<=ROUND;j++){v[a++]=j/ROUND*TAU;v[a++]=i;if(i<N-1&&j<ROUND){const p=i*(ROUND+1)+j,q=p+ROUND+1;ix.set([p,q,p+1,p+1,q,q+1],b);b+=6;}}
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,v,gl.STATIC_DRAW);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,ix,gl.STATIC_DRAW);
  const p=gl.getAttribLocation(prog,"p");gl.enableVertexAttribArray(p);gl.vertexAttribPointer(p,2,gl.FLOAT,false,0,0);gl.enable(gl.DEPTH_TEST); }
const unit=v=>{const l=Math.hypot(...v)||1;return v.map(x=>x/l);};
function draw3(t){ if(!gl)return;gl.viewport(0,0,glc.width,glc.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);const s=K.look,e=(t-hit.t)/1000,z=K.zoom,k=2*cam.k*z,{W,H}=K;if(!K.show.bell||s.fill<=0)return;
  U("c",cam.y,cam.z,cam.py);U("e",k/W,k/H,2*mix(W*.4,cam.cx,z)/W-1,1-2*mix(K.ground,cam.cy,z)/H);U("o",Math.sin(sway.a),Math.cos(sway.a));U("v",-hit.a2*beat(hit.env,e)*Math.sin(e*13)*K.size,-hit.a3*Math.sin(e*29)*K.size);
  U("hh",bell.h);U("hot",hit.glow,hit.y,s.heat,s.fill>=1?9:s.fill);U("base",...s.base);U("rust",...s.rust);U("lamp",...s.lamp.map(x=>x*flick));U("ld",...unit(s.lampDir));U("moon",...s.moon);U("md",...unit(s.moonDir));U("q",s.sabi,s.carve,s.gold);
  at.P=at.P||gl.getUniformLocation(prog,"P");for(const inner of[0,1]){gl.uniform4fv(at.P,inner?bell.n:bell.o);U("inn",inner);gl.drawElements(gl.TRIANGLES,(N-1)*ROUND*6,gl.UNSIGNED_SHORT,0);} }

/* ── 背景: 冬の夜。大きさが変わったときだけ描く ── */
const stops=(g,l)=>{l.forEach((s,k)=>Array.isArray(s)?g.addColorStop(...s):g.addColorStop(k/(l.length-1),s));return g;},shade=(c,x0,y0,x1,y1,l)=>stops(c.createLinearGradient(x0,y0,x1,y1),l); // l は色の並び。[場所0〜1, 色] も混ぜてよい
const glow=(c,x,y,r,rgb,a)=>{c.fillStyle=stops(c.createRadialGradient(x,y,0,x,y,r),[`rgba(${rgb},${a})`,[.35,`rgba(${rgb},${a*.36})`],`rgba(${rgb},0)`]);c.fillRect(x-r,y-r,r*2,r*2);};
Object.assign(K,{clamp,mix,ease,shade,glow}); // 注文や、その日の回でも使える
K.land=c=>{const {W,H,ground:y}=K;c.beginPath();c.moveTo(0,H);c.lineTo(0,y+9);c.quadraticCurveTo(W*.42,y-10,W,y+12);c.lineTo(W,H);c.closePath();}; // 雪の地面の形
K.redraw=()=>{ const {b,W,H,ground:y,scene:s}=K;let seed=7;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;
  b.fillStyle=shade(b,0,0,0,y,[s.sky[0],[.62,s.sky[1]],[1,s.sky[2]]]);b.fillRect(0,0,W,H);
  for(let n=0;n<90;n++){const a=.15+rnd()*.55,r=rnd()<.1?1.6:1,x=rnd()*W,z=rnd()*y*.72;b.fillStyle=`rgba(230,236,255,${a*s.stars})`;b.fillRect(x,z,r,r);}
  run("sky",b);
  if(s.hills)[[.175,1,.011,22],[.095,3.4,.016,15]].forEach(([up,a,k,r],n)=>{const top=y-H*up;b.fillStyle=shade(b,0,top-r,0,y,[s.hill[n],n?s.hill[0]:s.sky[2]]);b.beginPath();b.moveTo(0,H);for(let x=0;x<=W+4;x+=4)b.lineTo(x,top+Math.sin(x*k+a)*r+Math.sin(x*k*2.7+a*2)*r*.4);b.lineTo(W,H);b.fill();});
  if(s.glow)glow(b,-10,y-H*.03,W*.98,"246,158,72",.5*s.glow);
  b.save();K.land(b);b.clip();b.fillStyle=shade(b,0,y-6,0,H,[s.land[0],[.42,s.land[1]],[1,s.land[2]]]);b.fillRect(0,y-14,W,H);
  if(s.glow)glow(b,-10,y+4,W*.75,"255,176,92",.42*s.glow);
  const w=K.geo.right-K.geo.left||W*.5;b.translate(W*.4+w*.08,y+H*.036);b.scale(1,.15);b.fillStyle=stops(b.createRadialGradient(0,0,0,0,0,w*.85),[.5,.42,.14,0].map(a=>`rgba(10,15,34,${a})`));b.fillRect(-w,-w,w*2,w*2);b.restore(); // 鐘の影
  run("back",b); };

/* ── 鐘のまわり: 梁、つもった雪、縄、ひろがる輪、ふる雪 ── */
const heap=k=>3.4+1.5*Math.sin(k*1.7)+1.2*Math.sin(k*.6+2),cap=Array.from({length:36},(_,k)=>heap(k)),rope=(c,x0,y0,x1,y1,w)=>{const l=Math.hypot(x1-x0,y1-y0);c.save();c.translate(x0,y0);c.rotate(Math.atan2(y1-y0,x1-x0));c.fillStyle="#54422c";c.fillRect(0,-w/2,l,w);
  c.strokeStyle="#ab8c5e";c.lineWidth=w*.3;c.beginPath();for(let s=w*.2;s<l-w*.6;s+=w*.66){c.moveTo(s,w*.46);c.lineTo(s+w*.55,-w*.46);}c.stroke();c.restore();};
const away=(c,fn)=>{const z=K.zoom;c.save();c.translate(K.W*.4*(1-z),K.ground*(1-z));c.scale(z,z);fn();c.restore();}; // はなれて見るときは、小さく描く
const tip=()=>K.size>1?.14*K.grow:0; // 大きい鐘は丸太も右へ寄るので、横木と右の柱を、縄のある所までのばす
function hang(m){ if(!K.show.beam)return;const {W,H,beam:{y,h}}=K,z=1-K.zoom,x0=-W*.16,x1=W*(1.16+tip());
  if(z>.01){ // はなれると、鐘つき堂が見えてくる
    m.globalAlpha=clamp(z*5,0,1);m.fillStyle="#0d1018";for(const x of[-W*.10,W*(1.05+tip())])m.fillRect(x,y,W*.05,K.ground-y+4);
    for(const [c,a,u,v] of[["#aab4cc",.2,.285,.10],["#0a0d15",.22,.215,.06]]){m.fillStyle=c;m.beginPath();m.moveTo(-W*.38,y-6);m.quadraticCurveTo(W*(a-.18),y-H*v,W*a,y-H*u);m.lineTo(W*(1-a),y-H*u);m.quadraticCurveTo(W*(1.18-a),y-H*v,W*1.38,y-6);m.lineTo(W*1.38,y+1);m.lineTo(-W*.38,y+1);m.fill();} // 軒の下は、横木までふさぐ
    m.globalAlpha=1; }
  m.fillStyle=shade(m,0,y,0,y+h,["#2b2420","#15121a","#090a11"]);m.fillRect(x0,y,x1-x0,h);m.fillStyle=shade(m,0,0,W*.7,0,["rgba(255,164,82,.20)","rgba(255,164,82,0)"]);m.fillRect(x0,y,W,h);
  m.fillStyle=shade(m,0,0,W,0,["#f0dcc2",[.35,"#c6cee0"],[1,"#93a1c2"]]);m.beginPath();m.moveTo(x0,y+1);m.lineTo(x0,y-cap[0]);for(let k=0;k<35;k++){const a=x0+(x1-x0)*k/35,b=x0+(x1-x0)*(k+1)/35;m.quadraticCurveTo(a,y-cap[k],(a+b)/2,y-(cap[k]+cap[k+1])/2);}m.lineTo(x1,y+1);m.fill();
  if(!K.show.bell||K.look.fill<1)return;const s=cam.k/cam.z,T=eye(0,bell.h,0,sway.a),w=.085*s*K.size,u=.17*s*K.size,cx=cam.cx,q=Math.max(5,.022*s*K.size); // 竜頭（吊る輪）と縄
  for(const d of[-1,1])rope(m,cx+d*q*1.3,y+h,T[0]+d*q*.8,T[1]-u,q*1.25);
  m.save();m.translate(T[0],T[1]);m.rotate(-sway.a);m.lineJoin="round";for(const [c,k] of[["#17130f",.052],[shade(m,-w,0,w,0,["#a8642f","#4a3521","#5d7488"]),.036]]){m.strokeStyle=c;m.lineWidth=k*s*K.size;m.beginPath();m.moveTo(-w,0);m.bezierCurveTo(-w*1.25,-u*.75,-w*.7,-u,0,-u);m.bezierCurveTo(w*.7,-u,w*1.25,-u*.75,w,0);m.stroke();}for(const d of[-1,1])rope(m,d*q*.8,-u*1.16,d*q*.8,-u*.85,q*1.35);m.restore(); }
function rings(c,near){ if(hit.p<=0||!K.show.bell)return;const e=(K.t-hit.t)/1000,g=K.geo,x=g.mouth[0],y=mix(g.rim,g.crown,.15),r0=(g.right-g.left)/2; // 輪の上半分が手前
  for(let k=0;k<30;k++){const a=e-k*.17;if(a<0)break;const r=r0+a*150*K.zoom,al=.5*hit.p*Math.exp(-k*.17/1.7)*beat(hit.env,k*.17)*Math.exp(-a/1.6);if(al<.012||r>K.W*1.3)continue;c.strokeStyle=`rgba(255,214,150,${al})`;c.lineWidth=1.6;c.beginPath();c.ellipse(x,y,r,r*.40,0,near?Math.PI:0,near?TAU:Math.PI);c.stroke();} }
const snow=Array.from({length:96},(_,k)=>({x:Math.random(),y:Math.random(),r:k%24===0?3.1+Math.random():k%2?.5+Math.random()*.7:1+Math.random()*1.5,s:Math.random()*9}));let puffs=[],thin=1;
function flakes(c,near,dt,t){ if(thin<.02)return;c.fillStyle="#fff";snow.forEach((s,k)=>{ if(k>=thin*96||s.r>=1!==near)return; // 小さな粒は鐘のうしろ、大きな粒は手前
  s.y+=(.012+s.r*.017)*dt;s.x+=Math.sin(t/1400+s.s)*.0004+.00012*s.r;if(s.y*K.H>(near?K.H+4:K.ground)){s.y=-.02;s.x=Math.random();}if(s.x>1.02)s.x-=1.04;
  c.globalAlpha=(near?s.r<3?.62:.2:.42)*Math.min(1,thin*2.5);c.beginPath();c.arc(s.x*K.W,s.y*K.H,s.r,0,TAU);c.fill();});c.globalAlpha=1; }
function drops(c,dt){ c.fillStyle="#f4f6ff";puffs=puffs.filter(p=>p.l>0);for(const p of puffs){p.vy+=420*K.zoom*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.l-=dt*.9;c.globalAlpha=clamp(p.l,0,1);c.beginPath();c.arc(p.x,p.y,p.r,0,TAU);c.fill();}c.globalAlpha=1; }
function shakeOff(p,x,y){ const z=K.zoom,add=(x,y,vx,vy,r,l)=>puffs.push({x,y,vx:vx*z,vy:vy*z,r:r*(.3+.7*z),l}),R=Math.random; // 梁の雪が落ちる。当たった所からも散る
  if(K.show.beam)for(let k=0,n=(14+46*p)*clamp(cap.reduce((a,b)=>a+b)/110,.3,1);k<n;k++){const q=Math.floor(R()*36);cap[q]*=.72;add(mix(K.W*.4,(q/35*(1.32+tip())-.16)*K.W,z),mix(K.ground,K.beam.y,z),(R()-.5)*30,R()*40,.8+R()*2.2,1+R()*.4);}
  for(let k=0;k<9*p;k++)add(x,y,20+R()*120,-40-R()*130,.6+R()*1.2,.8);puffs=puffs.slice(-170); }
/* 音の線: 波の細かさ=音の高さ、線の長さ=音の残り方。e は撞いてからの秒 */
K.line=(c,{modes,p=1,e=99,x=24,y=K.H-58,w=K.W-48,h=20,hard=0,color="241,180,92"})=>{ const v=env(modes,hard),vol=.45+.55*p;let n=STEP;while(n>0&&v.E[n]*vol<.02)n--;const all=Math.max(1,w*n/STEP),to=Math.min(all,w*e/SPAN),k=clamp(.5*v.lo/112,.16,1.15);if(!(to>1))return;
  c.strokeStyle=shade(c,x,0,x+all,0,[[0,`rgba(${color},.98)`],[.6,`rgba(${color},.7)`],[1,`rgba(${color},0)`]]);c.lineWidth=h<16?1.5:2;c.lineJoin="round";c.beginPath();c.moveTo(x,y);for(let q=1;q<=to;q++)c.lineTo(x+q,y-Math.sin(q*k)*Math.pow(v.E[Math.round(q/w*STEP)]*vol,.6)*h);c.stroke(); };
function lump(f){ const w=K.weight;K.geo.weight=null;if(!w||!K.show.bell||K.look.fill<1)return;const R=K.radius(w.y),q=w.a??SIDE,r=Math.cbrt(w.kg/36400)*K.geo.scale,[x,y]=K.geo.weight=K.proj(R*Math.cos(q),w.y,R*Math.sin(q)); // 重り。本物の大きさ（青銅の玉）で描く
  f.fillStyle="rgba(0,0,0,.4)";f.beginPath();f.ellipse(x+r*.25,y+r*.35,r*1.1,r*1.05,0,0,TAU);f.fill();f.fillStyle=stops(f.createRadialGradient(x-r*.35,y-r*.3,0,x,y,r*1.05),["#ffdca0",[.3,"#b5793c"],[.75,"#4a3220"],"#2b2a33"]);f.beginPath();f.arc(x,y,r,0,TAU);f.fill(); }
let tracing=false;K.trace=on=>{tracing=!!on;};
/* 断面。鐘に重ねる。x,y（下のまん中）と h（高さ px）を渡すと、小さな絵になる。to は下から何割まで */
K.section=(c,{i,j,x,y,h,to=1,fill,stroke,width=1.3}={})=>{ const q=i===undefined?bell:K.form(i,j),k=h/(Hm*K.size),side=(w,s)=>{const l=[];for(let n=0;n<N&&q[w][n*4+1]<=q.h*to+1e-4;n++){const r=s*q[w][n*4],z=q[w][n*4+1];l.push(h?[x+r*k,y-z*k]:K.proj(r,z));}return l;};
  const a=side("o",-1),b=side("o",1).reverse(),d=side("n",1),e=side("n",-1).reverse();
  for(const l of to<1?[[...a,...e],[...d,...b]]:[[...a,...b,...d,...e]]){c.beginPath();l.forEach(p=>c.lineTo(...p));c.closePath();if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}} };
K.knob=(x,y,dx=0,dy=0,on=false)=>{ if(K.still)return;const f=K.f;f.save();f.translate(x,y);f.rotate(Math.atan2(dy,dx));f.beginPath();f.arc(0,0,17,0,TAU);f.fillStyle=on?"#F1B45C":"rgba(14,20,36,.86)";f.fill();f.strokeStyle="#F1B45C";f.lineWidth=1.8;f.stroke();
  f.strokeStyle=on?"#14192a":"#FFE3B5";f.lineWidth=2.2;f.lineCap=f.lineJoin="round";f.beginPath();f.moveTo(-7,0);f.lineTo(7,0);f.moveTo(2,-5);f.lineTo(7,0);f.lineTo(2,5);f.stroke();f.restore(); };
K.finger=(x,y,s=1)=>{ if(K.still||s<=0)return;const f=K.f,a=clamp(s,0,1),r=20-5*a;f.save();f.globalAlpha=a;f.beginPath();f.arc(x+6,y+8,r,0,TAU);f.fillStyle="rgba(255,255,255,.42)";f.fill();f.strokeStyle="rgba(255,255,255,.92)";f.lineWidth=2;f.stroke();f.restore(); };

/* ── 丸太: 引いて、はなす。だんだん速くなって当たる ── */
let swing=null,auto=null,back=0,idle=0,held=null,pull0=0;
K.log.draw=(f,x,y,h)=>{ const W=K.W,end=x+W*.62+30; // 当たる面のまん中が (x, y)、太さ h
  f.fillStyle=shade(f,0,y-h/2,0,y+h/2,["#9a774d","#6f5032","#2a1c13"]);f.beginPath();f[f.roundRect?"roundRect":"rect"](x+3,y-h/2,end-x,h,h*.12);f.fill();
  f.strokeStyle="rgba(20,12,6,.35)";f.lineWidth=1;f.beginPath();for(let k=1;k<5;k++){const v=y-h/2+h*k/5;f.moveTo(x+9,v);f.quadraticCurveTo(x+W*.2,v+(k%2?3:-2),end,v+2);}f.stroke();
  f.fillStyle="#cda976";f.beginPath();f.ellipse(x+5,y,h*.13,h/2-1,0,0,TAU);f.fill();f.strokeStyle="rgba(92,58,28,.6)";for(const r of[.3,.62]){f.beginPath();f.ellipse(x+5,y,h*.13*r,(h/2-1)*r,0,0,TAU);f.stroke();}
  if(K.log.rope){f.strokeStyle="#4a3b28";f.lineWidth=5;f.beginPath();for(const o of[W*.085,W*.42]){f.moveTo(x+o-2,y-h/2);f.quadraticCurveTo(x+o+2,y,x+o-2,y+h/2);}f.stroke();} };
const edge=y=>{let q=null;const r=K.radius(y);for(let a=0;a<.6;a+=.05){const p=eye(r*Math.cos(a),y,r*Math.sin(a));if(!q||p[0]>q[0])q=p;}return q;}; // 鐘の右のふち。丸太が当たる所
function drawLog(f,t){ const L=K.log;if(!L.on)return;const p=edge(L.hold*bell.h),x=p[0]+cam.rest+L.pull,y=p[1],h=clamp(K.W*.115,34,60)*L.thick,B=K.beam.y+K.beam.h;L.x=x;L.y=y;L.h=h;
  if(L.rope)for(const o of[K.W*.085,K.W*.42])rope(f,p[0]+cam.rest+o+L.pull*.25,B,x+o,y-h/2+2,4.5);call(L,"draw",f,x,y,h);
  if(L.call&&!held&&!swing&&!auto&&!K.still){const a=t/1300%1;f.fillStyle=`rgba(255,236,200,${.9*(1-a)})`;f.beginPath();f.arc(x+24+a*56,y,9,0,TAU);f.fill();} }
function moveLog(dt){ const L=K.log;L.max=Math.min(K.W*.24,180);if(!L.on){L.pull=0;if(auto){const a=auto;auto=null;K.strike(a.p);a.ok();}return;}
  if(auto){auto.t+=dt;L.pull=mix(auto.from,auto.p*L.max,ease(auto.t/.36));if(auto.t>.4){swing={v:0,p:auto.p,ok:auto.ok};auto=null;}return;}
  if(swing){swing.v-=(1400+Math.max(0,L.pull)*9)*dt*(L.max/94);L.pull+=swing.v*dt;if(L.pull<=-cam.rest){const s=swing;swing=null;L.pull=-cam.rest;back=90+170*s.p;K.strike(s.p);s.ok&&s.ok();}return;}
  if(held&&held.h===grip)return; idle+=dt;
  const c=demo();if(c>=0&&c<1.25){L.pull=ease((c-.25)/.75)*L.max*.5;back=0;return;}
  const n=Math.ceil(dt/.016),h=dt/n;for(let k=0;k<n;k++){back+=(-55*L.pull-9*back)*h;L.pull=Math.max(2-cam.rest,L.pull+back*h);} }
const demo=()=>!K.log.on||!K.log.hint||K.hits||held||swing||auto||K.still||idle<.8?-1:(idle-.8)%3.4; // 手本: 指の印が丸太を引く
function hintLog(){ const c=demo();if(c>=0)K.finger(K.log.x+16,K.log.y,c<.25?c*4:c<1.2?1:1-(c-1.2)*4); }
const grip={ // どの物も受けなかった指は、丸太を引く
  down(){K.log.on&&letGo();swing=null;pull0=Math.max(0,K.log.pull);warm();},
  move(x,y,dx,dy){const m=K.log.max,d=pull0+Math.max(0,dx,Math.abs(dy)*.7);K.log.pull=d<m*.75?d:m*(1-.25*Math.exp(3-4*d/m));}, // 引ききるほど重くなる
  up(){const L=K.log;swing=L.pull<14?{v:150,p:.3}:{v:0,p:clamp(L.pull/L.max,.25,1)};} };
const letGo=()=>{const a=auto||swing;auto=null;a&&a.ok&&a.ok();};
K.swing=(p=.7)=>new Promise(ok=>{letGo();swing=null;auto={p:clamp(p,.1,1),t:0,from:Math.max(0,K.log.pull),ok};}); // ひとりで引かれて、撞く。撞いた瞬間に終わる
K.wait=ms=>new Promise(r=>setTimeout(r,ms));

/* ── 指: あとから足した物が先に受ける。dx,dy は、さわった所からの動き ── */
const touch=[];let touched=false;
K.touch=h=>{touch.push(h);return()=>{const k=touch.indexOf(h);if(k>=0)touch.splice(k,1);};};
function listen(){
  addEventListener("pointerdown",e=>{ audio.wake();if(!touched){touched=true;send({t:"touch"});}idle=0;if(held||e.target.closest?.("button"))return;
    const x=e.clientX,y=e.clientY;let h=null;for(let k=touch.length-1;k>=0&&!h;k--)if(!touch[k].hit||call(touch[k],"hit",x,y))h=touch[k];
    if(!h&&!K.log.on)return;held={id:e.pointerId,h:h||grip,x,y};try{document.documentElement.setPointerCapture(e.pointerId)}catch(q){} held.h.down&&call(held.h,"down",x,y); });
  addEventListener("pointermove",e=>{if(held&&e.pointerId===held.id&&held.h.move)call(held.h,"move",e.clientX,e.clientY,e.clientX-held.x,e.clientY-held.y);});
  const up=e=>{if(!held||e.pointerId!==held.id)return;audio.wake();idle=0;const h=held.h;held=null;h.up&&call(h,"up");};addEventListener("pointerup",up);addEventListener("pointercancel",up);
  addEventListener("touchend",()=>audio.wake(),{passive:true});addEventListener("resize",size);document.addEventListener("visibilitychange",()=>{if(document.hidden)audio.stop();}); }

/* ── 撞く: 音・ふるえ・輪・落ちる雪・ゆれ ── */
const hit={p:0,t:-1e9,a2:0,a3:0,glow:0,y:.2,shake:0,flash:0,at:[0,0],env:env([]),modes:null,hard:0};
K.strike=(p=.7,{modes,hard=K.log.hard,y=K.log.hold,mute}={})=>{ p=clamp(num(p,.7),.1,1);const list=modes||K.modes(tgt.i,tgt.j,y),q=edge(y*bell.h);
  if(!mute){voices.filter(v=>v.main).forEach(v=>hush(v));audio.play(list,{gain:(.18+.82*p*p)*clamp(loud(list)/loud(K.modes(tgt.i,tgt.j,.23)),.2,1.25),hard,lowpass:1400+p*4200,main:true});}
  Object.assign(hit,{p,t:K.t,a2:.030*p,a3:.009*p,glow:p,flash:p,y:y*bell.h,shake:calm?0:p,env:env(list,hard),modes:list,hard,at:[mix(K.W*.4,q[0],K.zoom),mix(K.ground,q[1],K.zoom)]});if(sway.on)sway.v-=.055*p;
  shakeOff(p,...hit.at);K.hits++;K.log.call=false;run("strike",p,{i:Math.round(tgt.i),j:Math.round(tgt.j),modes:list,hard,y,at:hit.at}); };

/* ── 毎コマ ── */
let last=0,ready=false,freeze=0;
function tick(t){ if(!freeze||t<freeze)requestAnimationFrame(tick);const dt=clamp((t-last)/1000||.016,.001,.05),{m,f,W,H}=K;last=K.t=t;
  morph(dt);moveLog(dt);const w=TAU/1.9/Math.sqrt(K.size);sway.v+=(-w*w*sway.a-.8*sway.v)*dt;sway.a+=sway.v*dt; // 鐘は、ゆっくりゆれる
  hit.a2*=Math.exp(-dt/1.9);hit.a3*=Math.exp(-dt/.8);hit.glow*=Math.exp(-dt/.7);hit.flash*=Math.exp(-dt/.11);hit.shake*=Math.exp(-dt/.12);flick=1+.03*Math.sin(t*.0023)+.02*Math.sin(t*.0061);
  thin+=(K.scene.snow-thin)*Math.min(1,dt*1.3);if(K.scene.snow>0)for(let k=0;k<36;k++)cap[k]=Math.min(cap[k]+dt*.12*K.scene.snow,heap(k));
  place();run("frame",dt,t);place();
  const q=hit.shake*5,s=q>.1?`translate(${Math.sin(t)*q}px,${Math.cos(t*1.3)*q*.6}px)`:"";for(const c of cans)if(c.style.transform!==s)c.style.transform=s;
  m.clearRect(0,0,W,H);run("behind",m,dt,t);flakes(m,false,dt,t);rings(m,false);away(m,()=>hang(m));draw3(t);
  f.clearRect(0,0,W,H);lump(f);rings(f,true);if(K.show.beam)away(f,()=>drawLog(f,t));if(hit.flash>.02){f.globalCompositeOperation="lighter";glow(f,...hit.at,70*hit.p*K.zoom+10,"255,214,150",hit.flash*.8);f.globalCompositeOperation="source-over";}
  if(tracing&&hit.modes&&!K.still)K.line(f,{modes:hit.modes,p:hit.p,hard:hit.hard,e:(t-hit.t)/1000,y:H-(foot.firstChild?96:58)});
  run("front",f,dt,t);flakes(f,true,dt,t);drops(f,dt);hintLog();
  if(!ready){ready=true;send({t:"ready"});} }

/* ── 始める・言葉・合図 ── */
let cans=[],sayEl=null,foot=null;
function dom(){ if(foot)return;const s=document.createElement("style");s.textContent=`*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;height:100%;overflow:hidden;background:#0c1220;color:#EDE7DA;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;font-family:"Hiragino Mincho ProN","Yu Mincho",serif}
canvas{position:fixed;inset:0;width:100%;height:100%}
.k-say{position:fixed;margin:0;left:24px;right:24px;top:18px;font-size:min(19px,4.87vw);line-height:1.75;font-weight:600;letter-spacing:.02em;white-space:nowrap;text-shadow:0 0 14px #0c1220,0 0 5px #0c1220;pointer-events:none}
.k-foot{position:fixed;left:24px;right:24px;bottom:14px;display:flex;gap:8px;pointer-events:none}
.k-foot button{flex:1;min-width:0;height:46px;padding:0 6px;font:600 15px/1.2 inherit;font-family:inherit;color:#FFD694;background:rgba(24,32,54,.92);border:1px solid #F1B45C;border-radius:8px;pointer-events:auto;touch-action:manipulation}
.k-foot button:active,.k-foot [aria-pressed="true"]{color:#14192a;background:#F1B45C}`;document.head.append(s);
  cans=["b","m","gl","f"].map(n=>{const c=document.createElement("canvas");document.body.append(c);if(n==="gl")glc=c;else K[n]=c.getContext("2d");return c;});
  sayEl=document.createElement("p");sayEl.className="k-say";sayEl.setAttribute("role","status");foot=document.createElement("div");foot.className="k-foot";document.body.append(sayEl,foot); }
let said=null;K.say=h=>{ dom();h=h||"";if(h===said)return;said=sayEl.innerHTML=h;sayEl.animate?.([{opacity:0},{opacity:1}],{duration:420,easing:"ease-out"}); };
K.button=(a,fn)=>{ dom();foot.textContent="";const l=Array.isArray(a)?a:a?[[a,fn]]:[]; // 1つなら (文, 関数)。並べるなら ([[文, 関数], …])。消すなら ()
  l.forEach(([text,g],k)=>{const b=document.createElement("button");b.textContent=text;if(l.length>1)b.setAttribute("aria-pressed",k===0);b.onclick=()=>{if(l.length>1)[...foot.children].forEach(x=>x.setAttribute("aria-pressed",x===b));g&&call({g},"g",k);};foot.append(b);}); };
K.keep=v=>{KEEP={...KEEP,...v};send({t:"keep",v:KEEP});};
K.end=()=>{if(K.ended)return;K.ended=true;send({t:"end"});};
function size(){ const R=Math.min(2,window.devicePixelRatio||1);K.W=innerWidth||390;K.H=innerHeight||688;for(const c of cans){c.width=K.W*R;c.height=K.H*R;}for(const n of["b","m","f"])K[n].setTransform(R,0,0,R,0,0);K.fit();place();run("resize");K.redraw(); }
K.start=({data,i,j,say="",fixed=false}={})=>{ G=data.grid;prepare();dom();if(fixed)sway.on=false; // fixed: 鐘をゆらさない
  for(const o of ORD){const p=book[o.k];if(p&&!live.includes(p))live.push(p);}for(const p of live){Object.assign(K.look,p.look);p.init&&call(p,"init");}
  thin=K.scene.snow;
  K.shape(Math.round(num(i,num(KEEP.i,3))),Math.round(num(j,num(KEEP.j,2))),true);init3();glc.addEventListener("webglcontextlost",e=>e.preventDefault());glc.addEventListener("webglcontextrestored",init3);
  size();listen();K.say(say);requestAnimationFrame(tick); };
K.poster=()=>{ K.still=true;dom();sayEl.style.display=foot.style.display="none";letGo();held=swing=null;K.log.pull=0;back=0;size();K.strike(.95,{mute:true});K.hits=0;hit.shake=0;freeze=K.t+640; };
window.__poster=()=>K.poster();
window.__state=()=>({hits:K.hits,i:Math.round(tgt.i),j:Math.round(tgt.j),ended:K.ended,...K.state});
window.__bot=async()=>{for(let n=0;n<3;n++){await K.swing(.5+.25*n);await K.wait(900);}};
})();
/* ══ 注文: ORDERS にある物だけが働く。ほかの注文は parts.js に、同じ形で書く。say は届いた日の1行。
   呼ぶ順: 始めに look init resize sky back、毎コマ frame behind front、撞いた瞬間 strike、音を作るとき modes ══ */
K.part("neko",{ // 猫を乗せる: てっぺんの右よりに座る（まん中は縄）。影絵の形で、かわいさは動きで出す
  say:"猫が、乗りました。",up:0,v:0,fur:0,wide:0,sq:0,sv:0,watch:0,wink:1.5,
  strike(p){this.v=2.2+1.4*p;this.fur=this.wide=1;}, // 毛を逆立てて、跳び上がる
  frame(dt){
    if(this.v||this.up){this.v-=10*dt;this.up+=this.v*dt;if(this.up<=0){this.up=this.v=0;this.sv-=2.6;}} // 着地で、少しつぶれる
    this.sv+=(-190*this.sq-15*this.sv)*dt;this.sq+=this.sv*dt;
    if(!this.up){this.fur*=Math.exp(-dt*1.7);this.wide*=Math.exp(-dt*.8);}
    this.watch+=((K.log.pull>6?1:0)-this.watch)*Math.min(1,dt*9); // 丸太が引かれると、そちらを見る
    this.wink-=dt;if(this.wink<-.15)this.wink=1.6+Math.random()*3.4;
  },
  front(f,dt,t){ const [x,y]=K.seat(.5),s=Math.min(K.geo.scale*.2,y-K.mix(K.ground,K.beam.y+K.beam.h,K.zoom)),fur=K.ease(this.fur),ear=Math.max(.35*this.watch,.45*fur),sway=Math.sin(t*.0017)*.6+Math.sin(t*.0041)*.35;
    f.save();f.translate(x,y+2);f.fillStyle="rgba(0,0,0,.35)";f.beginPath();f.ellipse(0,0,s*.3,s*.045,0,0,7);f.fill();
    f.translate(0,-this.up*s);f.scale(s*(1-this.sq*.5),-s*(1+this.sq)); // ここからは、猫の高さが1、上が＋
    const line=(l,fill)=>{const p=new Path2D();l.forEach(q=>p.lineTo(...q));p.closePath();f.fillStyle=fill;f.fill(p);return p;},tone=(c,a)=>`rgba(${c.map(v=>Math.min(255,60+v*195|0))},${a})`,{lamp,moon}=K.look;
    f.lineWidth=.022;f.strokeStyle=tone(moon,.4);f.stroke(line(this.tail(fur,sway),"#100f16"));
    const body=line(this.body(fur,ear,Math.min(1,this.up*8),this.watch),K.shade(f,-.3,0,.3,0,["#2c1f1a",[.35,"#0f0e15"],[.7,"#0f1119"],[1,"#1b2440"]]));
    f.save();f.clip(body);f.lineWidth=.075;f.strokeStyle=K.shade(f,-.3,0,.3,0,[tone(lamp,.95),[.4,tone(lamp,0)],[.6,tone(moon,0)],[1,tone(moon,.85)]]);f.stroke(body);f.restore();
    const open=this.wink<0?.06:1;for(const e of[-1,1]){const u=e*.096+this.watch*.055,w=1+.3*this.wide;f.fillStyle="#ffcd78";f.beginPath();f.ellipse(u,.705,.038*w,.039*open*w,0,0,7);f.fill();if(open===1){f.fillStyle="#120d0a";f.beginPath();f.ellipse(u+this.watch*.011,.705,.011+.014*this.wide,.036*w,0,0,7);f.fill();}}
    f.restore(); },
  body(fur,ear,air,watch){ // 右と左を、足もとから耳へ。数は [半分の幅, 高さ]
    const R=[[0,.09*air],[.13,.05*air],[.215,0],[.275,.035],[.29,.13],[.262,.26],[.215,.38],[.178,.48],[.168,.545],[.203,.605],[.235,.685],[.228,.77],[.2,.835]],lean=y=>watch*.045*K.clamp((y-.35)/.4,0,1),L=[];
    for(const s of[1,-1]){const l=[];for(let n=0;n<60;n++){const k=n/5|0,u=n/5-k,g=q=>R[K.clamp(k+q,0,12)],c=e=>{const a=g(-1)[e],b=g(0)[e],m=g(1)[e],d=g(2)[e];return.5*(2*b+(m-a)*u+(2*a-5*b+4*m-d)*u*u+(3*b-a-3*m+d)*u*u*u);},up=n>9&&n%3===0?fur*(.045+.022*Math.sin(n*1.7)):0,y=c(1);l.push([s*(c(0)+up)+lean(y),y+up*.35]);}
      const x=K.mix(.215,.33,ear),y=K.mix(1,.875,ear),h=lean(1);l.push([s*(x*.55+.102)+h,K.mix(.835,y,.55)],[s*x+h,y],[s*(x*.45+.044)+h,K.mix(.892,y,.42)],[s*.08+h,.892]);L.push(...(s>0?l:l.reverse()));}
    return L; },
  tail(fur,sway){ const n=24,A=[],B=[];let x=.2,y=.075; // 根もとから先へ、向きを変えながらのばす。おどろくと立つ
    for(let k=0;k<=n;k++){const q=k/n,a=K.mix(q<.3?K.mix(.05,-1.35,q/.3):K.mix(-1.35,-1.62+sway*1.15,(q-.3)/.7),K.mix(.3,1.6,Math.min(1,q*1.5)),fur),c=Math.cos(a),s=Math.sin(a),w=(.046-.013*q)*(1+1.7*fur*Math.sin(Math.min(1,q*1.15)*2.6+.2))*(k===n?.6:1)+(k%3===1?fur*.03:0);
      A.push([x-s*w,y+c*w]);B.push([x+s*w,y-c*w]);x+=c*.86/n;y+=s*.86/n;}return[...A,...B.reverse()]; }
});
K.part("hikuku",{ // もっと大きく、低く: 同じ材料で大きさだけ 1.35 倍なら、音の高さは 1/1.35。消える長さは仮に 1.35 倍
  say:"鐘を、大きくしました。",t:0,
  init(){K.size=1.35;if(K.fresh==="hikuku")K.grow=0;}, // 届いた日だけ、目の前で大きくなる
  modes(l){return l.map(m=>({...m,f:m.f/1.35,tau:m.tau*1.35}));},
  frame(dt){if(K.grow===1)return;this.t+=dt;const x=K.clamp((this.t-.6)/.8,0,1)-1;K.grow=x>=0?1:1+2.6*x*x*x+1.6*x*x;K.fit();if(x>=0)K.redraw();}
});
K.part("tsuki",{ // 雪をやませて、月を出す: 月明かりを鐘と雪にも当てる
  say:"雪がやんで、月が出ました。",a:1,look:{moon:[.95,1.12,1.4],moonDir:[.82,.38,.1],lamp:[.86,.51,.23]},
  init(){Object.assign(K.scene,{stars:.45,glow:.7,sky:["#0b1530","#1f3159","#445786"],hill:["#2b3b63","#1a2746"],land:["#c3d0ea","#3b4a70","#131a30"]});if(K.fresh==="tsuki")this.a=0;else K.scene.snow=0;},
  resize(){ const r=this.r=Math.min(K.W*.31,(K.ground-K.beam.y)*.3),q=Math.min(2,window.devicePixelRatio||1),c=this.pic=document.createElement("canvas"),g=c.getContext("2d");this.x=K.W*.66;this.y=K.beam.y+K.beam.h+r+5;
    c.width=c.height=Math.ceil(r*2*q);g.scale(c.width/2,c.width/2);g.translate(1,1);const disc=(x,y,r0,X,Y,r,l)=>{const d=g.createRadialGradient(x,y,r0,X,Y,r);l.forEach((v,k)=>d.addColorStop(k/(l.length-1),v));g.fillStyle=d;g.fillRect(-1,-1,2,2);};
    g.beginPath();g.arc(0,0,.995,0,7);g.clip();disc(-.2,-.2,.1,0,0,1,["#fffaf0","#f7eed9","#e3d8c0"]);g.rotate(-.5);
    for(const [x,y,s] of[[-.25,-.52,.3],[-.62,-.2,.33],[-.4,.08,.2],[.28,-.46,.2],[.48,-.14,.25],[.8,-.28,.12],[.72,.08,.17],[.54,.27,.11],[-.25,.36,.21],[-.6,.42,.13]]) // 月の海。場所は、本物の並びをまねた
      for(let k=0;k<6;k++){const u=x+Math.cos(k*2.4+s*9)*s*.45,v=y+Math.sin(k*2.4+s*9)*s*.45;disc(u,v,s*.35,u,v,s,["rgba(118,122,146,.085)","rgba(118,122,146,0)"]);} },
  behind(m,dt,t){ if(this.a<1){this.a=Math.min(1,this.a+dt/1.8);K.scene.snow=0;}const a=K.ease(this.a),{x,r}=this,y=this.y+(1-a)*26;K.glow(m,x,y,r*2.5,"176,200,255",.42*a);
    m.globalAlpha=a;m.drawImage(this.pic,x-r,y-r,r*2,r*2);m.globalAlpha=1; },
  back(b){ b.save();K.land(b);b.clip();b.translate(this.x,K.ground+6);b.scale(1,.34);K.glow(b,0,0,K.W*.62,"222,234,255",.55);b.restore(); }
});
