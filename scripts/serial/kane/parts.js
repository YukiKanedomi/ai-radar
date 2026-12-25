/* 注文の絵と音（12個）。engine.js のすぐあとにつながる。呼ばれる順は engine.js の終わり、見え方の一覧は doukubako.md の終わり。
   鐘のそばの物は near() の中で描く（はなれて見るとき、鐘と一緒に小さくなる）。遠くの景色は above() の中で描く（足もとの地面にかからない） */
(()=>{"use strict";
const {clamp,mix,ease,glow,shade}=K,{sin,cos,exp,abs,min,max,random}=Math,TAU=Math.PI*2;
const dice=s=>()=>(s=s*16807%2147483647)/2147483647; // いつも同じ並びの、でたらめな数
const dye=(a,b,t)=>{const l=[a,b].map(c=>[1,3,5].map(k=>parseInt(c.slice(k,k+2),16)));return"#"+l[0].map((v,k)=>Math.round(mix(v,l[1][k],t)).toString(16).padStart(2,"0")).join("");}; // 色を t だけ混ぜる
const paper=(w,h,q=min(2,window.devicePixelRatio||1))=>{const c=document.createElement("canvas"),g=c.getContext("2d");c.width=Math.ceil(w*q);c.height=Math.ceil(h*q);g.scale(q,q);return[c,g];}; // 描きためておく紙
const blur=rgb=>{const [c,g]=paper(32,32,1);glow(g,16,16,16,rgb,1);return c;}; // にじんだ光の点
const near=(c,fn)=>{const z=K.zoom;c.save();c.translate(K.W*.4*(1-z),K.ground*(1-z));c.scale(z,z);fn();c.restore();};
const above=(c,fn)=>{c.save();K.land(c);c.rect(0,0,K.W,K.H);c.clip("evenodd");fn();c.restore();};

/* ══ 第2回の終わりの注文 ══ */
K.part("yukkuri",{ // うなりを、ゆっくりに: 近い2つの音の差を6割にする。雪の上の明るみも、うなりに合わせて息をする
  say:"うなりが、ゆっくりになります。",p:0,t:0,
  modes(l){for(let k=1;k<l.length;k++){const a=l[k-1],b=l[k];if(a.u&&a.u===b.u&&abs(a.f-b.f)<14){const m=(a.f+b.f)/2,d=(b.f-a.f)*.3;a.f=m-d;b.f=m+d;k++;}}return l;},
  strike(p,s){const [a,b]=s.modes;this.p=p;this.t=K.t;this.a=a;this.b=b&&b.u&&b.u===a.u?b:null;},
  now(){ if(!this.p||!K.show.bell)return[0,0];const {a,b}=this,e=(K.t-this.t)/1000,x=b?b.a/a.a:0,E=b?Math.sqrt(1+x*x+2*x*cos(TAU*(b.f-a.f)*e))/(1+x):.6;return[this.p*min(1,e*6)*exp(-e/a.tau*.6)*E*E,E]; }, // [明るさ, ふくらみ]
  behind(m){ const [o,E]=this.now();if(o<.01)return;near(m,()=>{m.globalCompositeOperation="lighter";m.translate(K.W*.4,K.ground+K.H*.036);m.scale(1,.2);glow(m,0,0,K.W*(.30+.14*E),"255,176,96",.42*o);}); },
  front(f){ const [o,E]=this.now(),g=K.geo,r=(g.right-g.left)/2;if(o<.01)return;f.save();f.globalCompositeOperation="lighter";f.translate(g.mouth[0],g.mouth[1]);f.scale(1,(g.rim-g.mouth[1])/r);glow(f,0,0,r*(.62+.2*E),"255,170,84",.8*o);f.restore(); }
});

let soft=[1,1,1],echo={t:-1e9,p:0},peaks=null; // こだま ／ 音を返す山のりんかく [1回め, 2回め]。x → 画面の y。景色の注文が入れかえる
const hill=(up,a,k,r)=>x=>K.ground-K.H*up+sin(x*k+a)*r+sin(x*k*2.7+a*2)*r*.4,HILLS=[hill(.095,3.4,.016,15),hill(.175,1,.011,22)]; // engine.js の丘と同じ線
function shine(m){ [1.15,2.05].forEach((late,n)=>{ const e=(K.t-echo.t)/1000-late,l=peaks||HILLS,y=l[n]||l[0];if(e<0||e>2.4)return;
  const a=echo.p*ease(e/.16)*exp(-max(0,e-.2)/.55)*(n?.8:1),L=[];let hi=1e9,lo=0;for(let x=max(-6,y.from??-6);x<=K.W+6;x+=5){const v=y(x);L.push([x,v]);hi=min(hi,v);lo=max(lo,v);} // 高い所ほど明るい
  m.lineJoin=m.lineCap="round";for(const [w,o] of[[20,.07],[8,.15],[1.7,.95]]){m.lineWidth=w;m.strokeStyle=shade(m,0,hi,0,lo+2,[`rgba(214,226,255,${o*a})`,`rgba(190,206,250,${o*a*.35})`]);m.beginPath();for(const q of L)m.lineTo(...q);m.stroke();}m.lineCap="butt"; }); }
K.part("kodama",{ // 山に、こだまさせる: 1.15秒と2.05秒あとに、小さく丸い音が返り、遠くの山のりんかくが明るむ
  say:"山から、こだまが返ります。",
  init(){ const play=K.audio.play;K.audio.play=(modes,o={})=>{ play(modes,o);const {gain=.8,delay=0,span=9,lowpass=6000}=o,gap=K.t-echo.t;if(span<5||gain<.08)return; // 鐘の音のたびに返す。短い音には返さない
      echo={t:K.t+delay*1000,p:clamp(gain*1.15,.35,1)};if(gap<900)return; // 続けて早く撞いたときは、重ねない
      const f=modes.reduce((a,m)=>m.f>300&&m.a>a.a?m:a,{f:400,a:0}).f;for(const [late,g,low] of[[1.15,.30,900],[2.05,.20,650]])play(modes,{...o,main:false,gain:gain*g,delay:delay+Math.round(late*f)/f,lowpass:min(lowpass,low)}); }; }, // よく聞こえる成分の波の山をそろえて、打ち消し合わないようにする
  behind(m){if(!K.has("yama"))shine(m);}
});

const SIT=new Path2D("M.54 .72L.41 .79C.37 .9 .28 .95 .17 .94C.03 .93 -.04 .83 -.1 .72C-.2 .62 -.33 .5 -.38 .34L-.86 .2L-.84 .08L-.36 .12C-.26 .03 -.1 0 .05 0C.28 0 .43 .16 .44 .36C.45 .5 .4 .57 .39 .64L.42 .69Z"); // ふくらんだ雀。高さ1、右向き
K.part("tori",{ // 鳥をとまらせる: 梁に3羽。撞くと飛び立ち、1羽ずつ戻る
  say:"鳥が、3羽とまりました。",
  init(){ const far=K.fresh==="tori"; // x 梁の上の場所、d 向き、to 飛んでいく道（横は幅の、縦は梁から雪までの割合）、q 0=梁の上 1=遠く
    this.b=[[.775,1,[.66,-.05],[.36,.13],[-.07,.15]],[.862,-1,[.90,-.07],[1.08,.30],[.74,.47]],[.945,-1,[1.0,-.06],[.68,.13],[.97,.34]]].map(([x,d,...to],k)=>({x,d,to,q:far?1:0,go:far?-1:0,wait:far?.5+k*.55:0,hop:0,turn:1+k*1.3,wing:k*2,sq:0})); },
  resize(){ const s=this.s=clamp(K.W*.062,19,26),{lamp,moon}=K.look,tone=(c,a)=>`rgba(${c.map(v=>min(255,60+v*195|0))},${a})`; // 影絵に、ふちの光。右向きと左向き
    this.pic=[1,-1].map(d=>{const [c,g]=paper(s*2,s*1.2);g.translate(s,s*1.08);g.scale(s*d,-s);g.fillStyle=shade(g,-.5*d,0,.5*d,0,["#33231c",[.45,"#14131c"],[1,"#1c2542"]]);g.fill(SIT);
      g.fillStyle="rgba(214,220,238,.42)";g.beginPath();g.ellipse(.2,.72,.085,.07,0,0,TAU);g.fill();g.strokeStyle="rgba(214,220,238,.16)";g.lineWidth=.05;g.beginPath();g.moveTo(.16,.42);g.quadraticCurveTo(-.1,.2,-.5,.2);g.stroke();
      g.save();g.clip(SIT);g.lineWidth=.15;g.strokeStyle=shade(g,-.6*d,0,.6*d,0,[tone(lamp,.9),[.45,tone(lamp,.12)],[.55,tone(moon,.2)],[1,tone(moon,.95)]]);g.stroke(SIT);g.restore();return c;}); },
  strike(){ const l=[0,1,2].sort(()=>random()-.5);this.b.forEach((b,k)=>{if(b.go<0)b.q=1-(1-ease(b.q))**(1/1.7);b.wait=b.q>=1?max(b.wait,2+l[k]*1.3):k*.05+random()*.07;b.go=1;b.home=1.4+l[k]*1.3+random()*.4;}); },
  frame(dt){ if(K.still)return;for(const b of this.b){ b.wing+=dt*TAU*(b.go<0?8:10.5);b.wait-=dt;
      if(b.go>0&&b.wait<0){b.q=min(1,b.q+dt/1.9);if(b.q===1){b.go=-1;b.wait=b.home;}}
      else if(b.go<0&&b.wait<0){b.q=max(0,b.q-dt/1.8);if(!b.q){b.go=0;b.sq=1;b.turn=.8+random();}}
      b.sq*=exp(-dt*9);b.hop=max(0,b.hop-dt*4.2);
      if(!b.go&&(b.turn-=dt)<0){b.turn=1.2+random()*2.6;if(random()<.55)b.d*=-1;b.hop=1;} } }, // ときどき向きを変えて、ちょんと跳ねる
  far:b=>b.go<0?ease(b.q):1-(1-b.q)**1.7, // 進みぐあい。行きは初めが速く、帰りは終わりがゆっくり
  at(b,q){ const {W,beam}=K,y0=beam.y+3,h=K.ground-beam.y,u=1-q,P=[[b.x,0],...b.to],w=[u*u*u,3*u*u*q,3*u*q*q,q*q*q];return[W*P.reduce((s,p,k)=>s+p[0]*w[k],0),y0+h*P.reduce((s,p,k)=>s+p[1]*w[k],0)]; },
  draw(c,b){ const s=this.s,q=this.far(b),[x,y]=this.at(b,q);
    if(!b.q){const look=K.log.pull>6?1:0,w=1+.22*b.sq-.10*look,h=1-.25*b.sq+.10*look;c.drawImage(this.pic[(look?-1:b.d)>0?0:1],x-s*w,y-s*1.08*h-Math.sin(b.hop*Math.PI)*s*.28,s*2*w,s*1.2*h);return;} // 丸太が引かれると、首をのばす
    const [x2,y2]=this.at(b,clamp(q+.02*b.go,0,1)),z=s*mix(1.1,.3,ease(q)),d=x2<x?-1:1,f=sin(b.wing);c.save();c.globalAlpha=min(1,(1-b.q)*7);c.translate(x,y-z*.4);c.scale(z*d,-z);c.rotate(clamp(Math.atan2(y-y2,abs(x2-x)+.01),-.7,.9)*.7+(b.go<0&&b.q<.15?.5:0));
    c.fillStyle="#4d5574";c.beginPath();c.ellipse(0,0,.36,.17,0,0,TAU);c.ellipse(.32,.08,.14,.13,0,0,TAU);c.moveTo(.42,.12);c.lineTo(.58,.05);c.lineTo(.42,.02);c.moveTo(-.25,.08);c.lineTo(-.78,.1);c.lineTo(-.74,-.06);c.lineTo(-.2,-.08);c.fill();
    for(const [k,col] of[[.13,"#3d4562"],[-.02,"#8a93b2"]]){c.fillStyle=col;c.beginPath();c.moveTo(.2+k,.06);c.quadraticCurveTo(.1+k,.15+f*.7,-.28+k,.12+f*.98);c.quadraticCurveTo(-.3+k,.05+f*.4,-.2+k,-.02);c.fill();}c.restore(); },
  behind(m){if(K.show.beam)near(m,()=>{for(const b of this.b)if(b.q>=.16&&b.q<1)this.draw(m,b);});},
  front(f){if(K.show.beam)near(f,()=>{for(const b of this.b)if(b.q<.16)this.draw(f,b);});}
});

/* ══ 第3回の終わりの注文 ══ */
K.part("kagaribi",{ // かがり火をたく: 鐘の左下。灯りの色と向きがゆらぎ、撞くと炎が立って火の粉が散る
  say:"かがり火を、たきました。",f:.5,up:0,grow:1,burst:0,due:0,
  init(){ const L=K.look;this.warm=blur("255,132,44");this.lamp=L.lamp.map((v,k)=>v/soft[k]);L.lamp=[...L.lamp];L.lampDir=[-.74,-.50,.42];this.s=Array.from({length:28},()=>({l:0}));if(K.fresh==="kagaribi")this.grow=0; },
  strike(p){this.up=max(this.up,p);this.burst=Math.round(13*p);},
  frame(dt,t){ this.grow=min(1,this.grow+dt/1.3);this.up*=exp(-dt*1.5);const g=ease(this.grow),f=this.f=.5+.24*sin(t*.0067)+.17*sin(t*.0129+1)+.12*sin(t*.0231+2),a=g*(.35+.5*f+.5*this.up);
    [1.28,.60,.26].forEach((v,k)=>{K.look.lamp[k]=mix(this.lamp[k]*.8,v,a)*soft[k];});
    this.due+=dt*(6+10*this.up)*g;let n=Math.floor(this.due)+this.burst;this.due%=1;this.burst=0;for(const s of this.s){if(s.l>0){s.l-=dt/s.t;s.x+=(s.v+sin(t*.004+s.k)*14)*dt;s.y+=s.u*dt;s.u*=exp(-dt*.5);}else if(n>0){n--;Object.assign(s,{l:1,t:.8+random()*1.1,x:(random()-.5)*.5,y:.2+random()*.5,v:(random()-.35)*16,u:-46-random()*60,k:random()*9});s.x*=this.u;s.y*=-this.u;}} },
  tongue(f,x,w,h,lean){f.moveTo(x-w,0);f.bezierCurveTo(x-w*1.2,-h*.36,x-w*.15+lean*.4,-h*.55,x+lean,-h);f.bezierCurveTo(x+w*.3+lean*.4,-h*.6,x+w*1.2,-h*.33,x+w,0);},
  resize(){this.u=clamp(K.W*.1,32,43);},
  front(f,dt,t){ const u=this.u,g=ease(this.grow),b=.45+.5*this.f+.6*this.up;near(f,()=>{ f.translate(K.W*.066,K.ground+K.H*.044); // 足もとが (0,0)
      f.globalCompositeOperation="lighter";f.save();f.scale(1,.26);glow(f,0,0,u*3.1,"255,138,58",.34*b*g);f.restore();glow(f,u*1.1,-u*2.1,u*4.2,"255,92,30",.30*b*g);f.globalCompositeOperation="source-over";
      f.lineCap="round";f.strokeStyle="#15100f";f.lineWidth=u*.075;f.beginPath();for(const x of[-.36,.34,.03]){f.moveTo(x*.4*u,-u*.86);f.lineTo(x*u,x===.03?-3:0);}f.stroke();
      f.translate(0,-u*1.3);const basket=()=>{f.beginPath();f.moveTo(-.42*u,0);f.lineTo(.42*u,0);f.lineTo(.25*u,.46*u);f.lineTo(-.25*u,.46*u);f.closePath();}; // かごの口が (0,0)
      basket();f.fillStyle=shade(f,0,-.05*u,0,.46*u,[`rgba(255,${150+60*b|0},70,${.95*g+.05})`,[.55,`rgba(214,66,20,${.9*g})`],[1,"#2a100a"]]);f.fill();
      f.strokeStyle="#1c1210";f.lineWidth=u*.11;f.beginPath();f.moveTo(-.34*u,.10*u);f.lineTo(.30*u,-.10*u);f.moveTo(.34*u,.08*u);f.lineTo(-.26*u,-.13*u);f.stroke();
      f.globalCompositeOperation="lighter";[["255,84,18",1,1,.60],["255,140,40",.70,.72,.62],["255,214,120",.40,.44,.72]].forEach(([c,h,w,a])=>{f.fillStyle=shade(f,0,.05*u,0,-1.35*u*h*(1+.4*this.up),[`rgba(${c},${a*g})`,[.6,`rgba(${c},${a*.75*g})`],[1,`rgba(${c},0)`]]);
        [.62,.98,1.28,.90,.58].forEach((H,n)=>{const v=n*2.1,k=H*h*g*(1+.38*this.up)*(.82+.24*sin(t*.0093*(1+n*.06)+v)*sin(t*.0052+v*.6)+.08*sin(t*.021+v));f.beginPath();this.tongue(f,(n-2)*.155*u*mix(1,.8,1-w),.17*u*w,k*u,(.10*sin(t*.0047+n)+.07*sin(t*.0113+v)+.05)*u*h);f.fill();}); });
      f.globalCompositeOperation="source-over";f.strokeStyle="#191110";f.lineWidth=u*.055;f.beginPath();for(const x of[-.42,-.21,0,.21,.42]){f.moveTo(x*u,.02*u);f.lineTo(x*.6*u,.46*u);}f.stroke();f.lineWidth=u*.075;f.beginPath();f.ellipse(0,.01*u,.43*u,.085*u,0,0,Math.PI);f.moveTo(.25*u,.46*u);f.ellipse(0,.46*u,.25*u,.05*u,0,0,TAU);f.stroke();
      f.globalCompositeOperation="lighter";for(const s of this.s)if(s.l>0){f.fillStyle=`rgba(255,${90+130*s.l|0},${30+60*s.l|0},${min(1,s.l*1.8)})`;f.beginPath();f.ellipse(s.x,s.y,.35+.5*s.l,.5+.7*s.l,0,0,TAU);f.fill();}f.globalCompositeOperation="source-over"; }); }
});
K.part("futoi",{ // 丸太を、もっと太く: 音は、高い成分ほど弱くして丸く
  say:"丸太を、太くしました。",t:0,
  init(){const d=K.log.draw;K.log.thick=1.6;if(K.fresh==="futoi")K.log.thick=1;else this.t=9;K.log.draw=(f,x,y,h)=>{d(f,x,y,h);if(K.log.hard>.2)return;f.strokeStyle="rgba(92,58,28,.45)";f.lineWidth=1;for(const r of[.14,.46,.80]){f.beginPath();f.ellipse(x+5,y,h*.13*r,(h/2-1)*r,0,0,TAU);f.stroke();}};}, // 年輪を足す
  frame(dt){if(this.t>2)return;this.t+=dt;const x=clamp((this.t-.7)/.7,0,1)-1;K.log.thick=1+.6*(1+2.6*x*x*x+1.6*x*x);},
  modes(l){return K.log.hard>.2?l:l.map(m=>({...m,a:m.a/(1+(m.f/620)**2.4)}));}
});
K.part("moyou",{ // 鐘に、模様を入れる: 横の帯と縦の帯、乳の並び、撞く所の花
  say:"鐘に、模様が入りました。",look:{carve:1},t:1,
  init(){if(K.fresh==="moyou")this.t=K.look.carve=0;},
  frame(dt){if(this.t<1)K.look.carve=this.t=min(1,this.t+dt/1.6);} // 届いた日は、浮かび上がる
});

/* ══ 第4回の終わりの注文: 色 ══ */
const crown=(...l)=>{const m=K.m,make=m.createLinearGradient;m.createLinearGradient=function(...a){const g=make.apply(this,a),add=g.addColorStop;g.addColorStop=(p,c)=>add.call(g,p,l[["#a8642f","#4a3521","#5d7488"].indexOf(c)]||c);return g;};}; // 鐘を吊る輪（竜頭）の色を、鐘に合わせる。engine.js の hang の3色を読みかえる
const light=(lamp,moon)=>{const L=K.look;soft=lamp;L.lamp=L.lamp.map((v,k)=>v*lamp[k]);L.moon=L.moon.map((v,k)=>v*moon[k]);}; // 鐘に当たる灯りと月明かりの、赤・緑・青の効き
K.part("kin",{say:"鐘は、金色になります。",look:{gold:1,base:[.40,.23,.08],rust:[.12,.06,.02],sabi:.56},init(){if(!K.has("kagaribi"))K.look.lampDir=[-.58,-.17,.79];crown("#c98a3e","#5b4019","#b9a16a");light([.62,.70,.84],[.82,.70,.56]);}}); // 暗い夜に、ろうそくで見る金
K.part("kuro",{say:"鐘は、黒くしぶくなります。",look:{base:[.040,.042,.050],rust:[.075,.070,.070],sabi:.42},init(){crown("#3d2d25","#14151b","#5b7094");light([1,1,1],[1.15,1.15,1.15]);}}); // 鉄に近い黒。ふちだけが光る
K.part("aosabi",{say:"鐘に、青いさびが付きます。",look:{base:[.19,.31,.29],rust:[.29,.45,.45],sabi:.54},init(){crown("#7d8f70","#33483f","#6c9aa6");light([.72,.87,1.26],[1,1,.95]);}}); // 緑青

/* ══ 第5回の終わりの注文: 吊る所。丘の絵を消して、かわりの景色を描く ══ */
K.part("machi",{ // 町の見える所: 丘の向こうの、低い町明かり。鐘が鳴ると、窓がともる
  say:"町の見える所に、吊りました。",
  init(){K.scene.hills=false;this.warm=blur("255,190,108");this.dots=[];peaks=[HILLS[1]];},
  resize(){ const {W,H,ground:g}=K,r=dice(23),old=this.win;this.house=[];this.win=[];this.dots=[]; // 家は奥から手前へ6列。大きさは手前ほど大きく
    for(let q=0;q<6;q++){const d=q/5,s=mix(5,20,d**1.5)*clamp(W/390,.85,1.12),y=g-H*mix(.090,-.010,d**.85);
      for(let x=-r()*s*2;x<W+s;x+=s*(1.25+r()*(q<2?1.1:2))){const w=s*(.95+r()*.6),h=s*(.5+r()*.25),v=y+(r()-.5)*s*.6,k=1+(r()*2.4|0);this.house.push([x,v,w,h,s*(.30+r()*.16),q]);
        for(let n=0;n<k;n++)if(r()<.85)this.win.push({x:x+w*(n+.5+(r()-.5)*.2)/k,y:v-h*.48,w:s*.13+.6,h:s*.17+.6,q,f:r()*6.3,c:r(),on:0,to:r()<.36?1:0,at:0}); } }
    this.win=this.win.filter(w=>!this.house.some(([x,y,a,h,t,q])=>q>w.q&&w.x>x-1&&w.x<x+a+1&&w.y>y-h-t&&w.y<y+1));this.win.forEach((w,k)=>{if(old)[w.on,w.to,w.at]=old[k]?[old[k].on,old[k].to,old[k].at]:[w.to,w.to,0];else if(K.fresh==="machi")w.at=.8+2.6*r();else w.on=w.to;});
    for(let k=0;k<34;k++)this.dots.push({x:r()*W,y:g-H*(.092+r()*.016),r:.6+r()*.7,f:r()*6.3,c:r()});for(let k=0;k<11;k++){const u=k/10;this.dots.push({x:W*mix(1.02,.70,ease(u))+W*.13*u*u,y:g-H*mix(.004,.088,u**.6),r:mix(1.5,.7,u),f:k,c:.9});} }, // 遠くの明かりと、道の灯り
  sky(b){ const {W,H,ground:g,scene:s}=K,snow=dye(s.hill[0],s.land[0],.42),y=HILLS[1],top=g-H*.175;
    b.fillStyle=shade(b,0,top-22,0,g,[s.hill[0],[.55,dye(s.sky[2],s.hill[0],.35)],[1,s.hill[1]]]);b.beginPath();b.moveTo(0,H);for(let x=0;x<=W+4;x+=4)b.lineTo(x,y(x));b.lineTo(W,H);b.fill();
    b.fillStyle=shade(b,0,g-H*.112,0,g,[dye(s.sky[2],s.hill[0],.3)+"00",[.16,dye(s.sky[2],s.land[0],.10)],[1,s.hill[1]]]);b.fillRect(0,g-H*.112,W,H*.13);glow(b,W*.80,g-H*.08,W*.5,"255,196,128",.13);
    for(const [x,v,w,h,t,q] of this.house){const d=q/5;b.fillStyle=dye(dye(s.hill[0],s.sky[2],.4),"#0c1122",.35+.5*d);b.fillRect(x,v-h,w,h);b.fillStyle=dye(dye(s.sky[2],s.land[0],.18),snow,d);b.beginPath();b.moveTo(x-w*.1,v-h+t*.12);b.lineTo(x+w*.2,v-h-t);b.lineTo(x+w*.8,v-h-t);b.lineTo(x+w*1.1,v-h+t*.12);b.fill();} },
  strike(p){ const g=K.geo,l=this.win.filter(w=>!w.to&&w.y<K.ground-2),see=l.filter(w=>w.x>g.right+3||w.x<g.left-3||w.y>g.rim+2);for(let k=0,n=2+Math.round(3*p);k<n;k++){const a=see.length&&random()<.8?see:l,w=a.splice(random()*a.length|0,1)[0];if(w){w.to=1;w.at=.3+(5-w.q)*.23+random()*.35;}} }, // 音のとどく順に、手前から
  behind(m,dt,t){ above(m,()=>{ for(const d of this.dots){m.globalAlpha=.55+.3*sin(t*.0011*(1+d.c)+d.f);m.fillStyle=d.c>.72?"#ffc987":d.c<.12?"#cfe0ff":"#ffdcae";m.fillRect(d.x-d.r/2,d.y-d.r/2,d.r,d.r);}
      for(const w of this.win){if(w.to&&w.on<1&&(w.at-=dt)<0)w.on=min(1,w.on+dt*3);if(!w.on)continue;const a=w.on*(.86+.14*sin(t*.0012*(1+w.c)+w.f)),r=w.w*3+2;m.globalAlpha=a*.5;m.drawImage(this.warm,w.x-r,w.y-r,r*2,r*2);m.globalAlpha=a;m.fillStyle=w.c<.2?"#fff0d2":"#ffc878";m.fillRect(w.x-w.w/2,w.y-w.h/2,w.w,w.h);} });m.globalAlpha=1; }
});
K.part("umi",{ // 海の見える所: 水平線と、月か星の光の道。鐘が鳴ると、光が沖へさざめく
  say:"海の見える所に、吊りました。",t:-1e9,p:0,
  init(){K.scene.hills=false;K.scene.glow*=.6;const [c,g]=paper(64,16,1);g.scale(1,.25);glow(g,32,32,32,"255,255,255",1);glow(g,32,32,20,"255,255,255",.8);this.dot=c;const [d,h]=paper(64,16,1);h.drawImage(c,0,0);h.globalCompositeOperation="source-in";h.fillStyle=K.has("tsuki")?"#fff0cc":"#d5e2ff";h.fillRect(0,0,64,16);this.gold=d;},
  resize(){ const {W,H,ground:g,beam}=K,r=dice(41),moon=this.moon=K.has("tsuki"),low=beam.y+beam.h+5+2*min(W*.31,(g-beam.y)*.3),y=this.y=max(g-H*.225,moon?low+H*.03:0),h=this.h=g+8-y; // 水平線。月が出ていれば、その下
    this.x=W*(moon?.66:.865);this.l=Array.from({length:moon?170:110},()=>({v:r()**.8,o:r()+r()+r()+r()-2,w:.5+r(),f:r()*6.3,s:.0009+r()*.0015}));this.swell=Array.from({length:40},()=>({v:r(),x:r(),w:.5+r(),f:r()*6.3}));
    const [c,p]=paper(W,h,1);for(let q=0;q<h;q+=2){const v=(q/h)**.6,s=W*(.05+.30*v)*(moon?1:.5),a=(moon?.46:.26)*(1-.8*v);p.fillStyle=shade(p,this.x-s,0,this.x+s,0,[0,.22,.72,1,.72,.22,0].map(k=>`rgba(${moon?"255,236,200":"196,214,255"},${a*k})`));p.fillRect(0,q,W,2);}this.sheen=c; // 光の道の、にじみ
    const cape=x=>{const u=(x-W*.70)/(W*.34);return y-H*.036*ease(u*1.15)*(1+.22*sin(u*7)+.10*sin(u*17+1));};cape.from=W*.70;this.cape=cape;this.isle=x=>{const u=(x-W*.02)/(W*.16);return y-H*.016*max(0,sin(clamp(u,0,1)*Math.PI))*(1+.3*sin(u*9));};peaks=[cape]; },
  sky(b){ const {W,H,ground:g,scene:s}=K,y=this.y,far=dye(s.sky[1],s.sky[2],.45);b.fillStyle=shade(b,0,y-H*.16,0,y,["rgba(132,158,216,0)","rgba(132,158,216,.26)"]);b.fillRect(0,y-H*.16,W,H*.16); // 水平線の上の、うす明かり
    for(const [f,a,c] of[[this.isle,0,.35],[this.cape,W*.70,.15]]){b.fillStyle=dye(s.hill[1],far,c);b.beginPath();b.moveTo(a,y+1);for(let x=a;x<=W+4;x+=3)b.lineTo(x,f(x));b.lineTo(W+4,y+1);b.fill();}
    b.fillStyle=shade(b,0,y,0,g+12,[dye(far,"#0b142b",.45),[.2,dye(s.sky[1],"#081022",.45)],[1,dye(s.sky[0],"#050914",.30)]]);b.fillRect(0,y,W,g+14-y);
    if(!this.moon){glow(b,this.x,y-H*.20,W*.048,"206,222,255",.5);b.fillStyle="#f4f7ff";b.beginPath();b.arc(this.x,y-H*.20,1.9,0,TAU);b.fill();} },
  strike(p){this.t=K.t;this.p=p;},
  behind(m,dt,t){ const {W,ground:g}=K,{x:X,y,h,moon}=this,e=(K.t-this.t)/1000,put=(c,x,v,w,z,a)=>{m.globalAlpha=min(1,a);m.drawImage(c,x-w/2,y+h*v**1.65-z/2,w,z);};above(m,()=>{
      m.globalAlpha=.86+.14*sin(t*.0009);m.drawImage(this.sheen,0,y,W,h);
      for(const l of this.swell){l.v+=dt*.011*(.4+l.v);if(l.v>1){l.v=.02;l.x=random();}const v=l.v;put(this.dot,(l.x*1.2-.1)*W+6*sin(t*.0003+l.f),v,W*(.10+.34*v)*l.w,1.6+3.6*v,.17*sin(v*Math.PI)*(.7+.3*sin(t*.0006+l.f)));} // 沖から寄せる、ゆっくりした波
      for(const l of this.l){l.v+=dt*.009*(.3+l.v);if(l.v>1)l.v=.01;const v=l.v,wave=this.p*exp(-(((e-.2-(1-v)*1.5)/.26)**2)),a=(.10+.90*max(0,sin(t*l.s*1.6+l.f))**3)*exp(-l.o*l.o*1.6)*(.7+.3*sin(v*24-t*.0012))*(moon?1:.8)+wave*.8*exp(-l.o*l.o*.8);
        if(a>.03)put(this.gold,X+l.o*W*(.035+.20*v)*(moon?1:.5)*(1+wave*.5),v,(5+34*v)*l.w*(moon?1:.7),1.7+3.4*v,a);}m.globalAlpha=1; // 光の道。撞くと、岸から沖へさざめく
      const edge=x=>{const u=x/W;return g+9*(1-u)*(1-u)-20*u*(1-u)+12*u*u;};for(const [d,a,q] of[[0,.42,1],[2.4,.20,5]]){const s=1+sin(t*.00055+d);m.fillStyle=`rgba(222,232,252,${a*(.6+.2*s)})`;m.beginPath();for(let x=-6;x<=W+6;x+=8)m.lineTo(x,edge(x)-q-3.4*s+sin(x*.05+d*3+t*.0004)*1.2);for(let x=W+6;x>=-6;x-=8)m.lineTo(x,edge(x)-q-3.4*s+1.5+1.5*sin(x*.031+d)+sin(x*.05+d*3+t*.0004)*1.2+1);m.fill();} }); } // 雪の浜に寄せる波
});
const G=Float32Array.from({length:4096},dice(5)),ns=(x,y)=>{const i=Math.floor(x),j=Math.floor(y),u=ease(x-i),v=ease(y-j),g=(p,q)=>G[(p&63)+(q&63)*64];return mix(mix(g(i,j),g(i+1,j),u),mix(g(i,j+1),g(i+1,j+1),u),v);};
const puff=(x,y,n)=>{let s=0,a=1,t=0;while(n--){s+=a*abs(2*ns(x,y)-1);t+=a;a*=.55;[x,y]=[x*1.7+y*1.1+5.2,y*1.7-x*1.1+1.7];}return s/t;}; // 上から見た雲の、もこもこ
const side=(c,l,n,k,d,e,r)=>{const [x,y]=l[n];c.beginPath();c.moveTo(x,y);for(let i=1;i<=k;i++)if(l[n+i])c.lineTo(...l[n+i]);c.lineTo(x+d*.5*e,y+d);for(const [a,b] of[[.18,.80],[.26,.62],[.03,.46],[.13,.30],[-.03,.16]])c.lineTo(x+d*(a*e+(r()-.5)*.10),y+d*(b+(r()-.5)*.08));}; // 頂 l[n] から右下へ、ぎざぎざの面
K.part("yama",{ // 山の上: 雲の海と、遠くの峰。足もとは岩
  say:"山の上に、吊りました。",t:-1e9,p:0,
  init(){ const s=K.scene,m=K.has("tsuki");s.hills=false;s.snow*=.5;s.glow*=.7;s.stars=max(s.stars,m?.6:1);K.land=c=>{c.beginPath();c.moveTo(0,K.H);for(const p of this.rock)c.lineTo(...p);c.lineTo(K.W,K.H);c.closePath();}; },
  resize(){ const {W,H,ground:g,scene:s}=K,r=dice(31),m=K.has("tsuki"),base=x=>{const u=x/W;return g+9*(1-u)*(1-u)-20*u*(1-u)+12*u*u+2.2*sin(x*.11)+1.5*sin(x*.27+1);},on=(l,x)=>{for(let k=1;k<l.length;k++)if(l[k][0]>=x){const [a,b]=l[k-1],[c,d]=l[k];return x<a?1e9:mix(b,d,(x-a)/(c-a||1));}return 1e9;};
    this.crag=[[-.03,.050,.012,.053,.028,.034,.058,.031,.070,.013,.105,.010,.122,0],[.195,0,.208,.007,.236,.008,.250,0],[.598,0,.612,.009,.642,.011,.656,.004,.672,0],[.735,0,.755,.013,.772,.031,.800,.033,.812,.053,.838,.057,.850,.046,.872,.050,.886,.073,.906,.078,.918,.060,.940,.055,.950,.036,.976,.041,.992,.055,1.04,.052]]
      .map(l=>l.flatMap((u,k)=>k%2?[]:[[u*W,base(u*W)-H*l[k+1]]]));const xs=this.crag.flatMap(c=>c.map(p=>p[0]));for(let x=-6;x<=W+6;x+=6)xs.push(x);this.rock=xs.sort((a,b)=>a-b).map(x=>[x,min(base(x),...this.crag.map(c=>on(c,x)))]);this.base=base; // 足もとの線。雪の尾根から、段のある岩が出る
    const S=[[-.05,.215],[.035,.275],[.10,.225],[.19,.262],[.28,.215],[.39,.25],[.49,.22],[.59,.275],[.675,.232],[.745,.262],[.80,.238],[.885,.296],[.955,.24],[1.01,.262],[1.08,.22]].map(([x,h])=>[x*W,g-H*h]),top=[]; // 遠くの峰。谷と頂の並び
    for(let k=0;k<S.length-1;k++){const [a,b]=S[k],[c,d]=S[k+1];for(let n=0;n<5;n++)top.push([mix(a,c,n/5)+(n?(r()-.5)*W*.010:0),mix(b,d,n/5)+(n?(r()-.5)*H*.011:0)]);}peaks=[x=>min(g-H*.19,on(top,x))];
    const y0=this.y0=g-H*.32,[c,p]=paper(W,H*.17),lit=dye(s.sky[2],"#dbe6ff",m?.60:.42),dim=dye(s.sky[2],"#dbe6ff",.14);p.translate(0,-y0);p.fillStyle=shade(p,0,g-H*.30,0,g-H*.17,[dye(s.sky[1],s.hill[1],.4),dim]);p.beginPath();p.moveTo(-9,g);for(const v of top)p.lineTo(...v);p.lineTo(W+9,g);p.fill();
    p.fillStyle=shade(p,0,g-H*.30,0,g-H*.185,[lit,[.55,lit+"b0"],[1,lit+"00"]]);for(let n=5;n<top.length;n+=10){side(p,top,n,5,g-H*.18-top[n][1],.55+r()*.8,r);p.fill();}this.far=c; // 片側だけ、月明かりの面
    const Q=2.5,Y=this.y=g-H*.19,h=g+18-Y,w=Math.ceil(W*1.24/Q),n=Math.ceil(h/Q),[sea,q]=paper(w,n,1),im=q.createImageData(w,n),lo=dye(s.sky[2],"#1d2a50",.45),hi=dye(s.sky[2],"#e2eaff",m?.86:.62),C=[lo,hi].map(c=>[1,3,5].map(k=>parseInt(c.slice(k,k+2),16)));this.h=n*Q;
    for(let j=0;j<n;j++)for(let i=0;i<w;i++){const v=(j*Q-12)/(h-12),k=max(v,0),Z=2.4/(k*1.2+.10),x=(i/w-.5)*1.24*Z+20,y=Z*.62+9,N=k<.12?2:k<.3?3:4,B=puff(x,y,N),I=mix(.50,.12+.72*ease((B-.05)/.72)+.85*(B-puff(x+.10,y+.10,N)),ease(k/.4+.12)),o=(j*w+i)*4;
      for(let c=0;c<3;c++)im.data[o+c]=mix(C[0][c],C[1][c],clamp(I,0,1));im.data[o+3]=255*ease((v+.06+(ns(i*Q*.028,3.3)-.5)*.12)/.10);}q.putImageData(im,0,0);this.sea=sea;this.rocks(); }, // 雲の海。遠いほど細かく、うすれる
  sky(b){const {W,H,ground:g}=K;b.fillStyle=shade(b,0,g-H*.46,0,g-H*.2,["rgba(128,152,212,0)","rgba(128,152,212,.24)"]);b.fillRect(0,g-H*.46,W,H*.3);},
  rocks(){ const {W,H,ground}=K,m=K.has("tsuki")?1:.62,r=dice(9),y0=ground-H*.10,[pic,g]=paper(W,H*.16),fill=(l,f)=>{g.fillStyle=f;g.beginPath();for(const p of l)g.lineTo(...p);g.fill();};g.translate(0,-y0);K.land(g);g.clip();
    for(const c of this.crag){const a=c[0][0]-9,z=c[c.length-1][0]+9,foot=x=>this.base(x)+7+2*sin(x*.13)+.8*sin(x*.31+2),top=min(...c.map(p=>p[1])),low=foot((a+z)/2)+6,tone=shade(g,0,top,0,low,[dye("#56689a","#a9bfee",m*.6),dye("#2b3556","#4a5a86",m*.6)]);
      fill([[a,low+30],...c,[z,low+30]],shade(g,0,top,0,low,["#222a47","#141a30"]));
      for(let k=1;k<c.length-1;k++){const [x,y]=c[k],[X,Y]=c[k+1],d=foot(x)+4-y,down=q=>c[q+1]&&c[q+1][1]-c[q][1]>.7*(c[q+1][0]-c[q][0]);
        if(down(k)&&!down(k-1)){side(g,c,k,down(k+1)?2:1,d,.75+r()*.5,r);g.fillStyle=tone;g.fill();}
        else if(Y-y<-.7*(X-x))fill([[x,y],[X,Y],[X+d*.10,y+d*.30],[x+d*.16,y+d*.62],[x-d*.05,y+d*.34]],"#0e1326");} // 右の面は明るく、段の奥は暗く
      for(let k=0;k<c.length-1;k++){const [x,y]=c[k],[X,Y]=c[k+1];if(abs((Y-y)/(X-x))<.45&&X-x>5)fill([[x-1.5,y-2],[X+1.5,Y-2],[X,Y+1.6],[x*.4+X*.6,(y+Y)/2+3.4],[x*.75+X*.25,(y+Y)/2+2],[x,y+2.2]],`rgba(222,232,252,${.45+.45*m})`);} // 段につもった雪
      const q=min(20,(low-top)*.6);g.globalCompositeOperation="destination-out";g.fillStyle=shade(g,0,0,0,q,["rgba(0,0,0,0)","#000"]);for(let x=Math.floor(a);x<z;x++){const y=foot(x)-q;g.translate(0,y);g.fillRect(x,0,1,60);g.translate(0,-y);}g.globalCompositeOperation="source-over";}this.pic=pic; }, // すそは、雪にうまる
  back(b){b.drawImage(this.pic,0,K.ground-K.H*.10,K.W,K.H*.16);},
  strike(p){this.t=K.t;this.p=p;},
  behind(m,dt,t){ const {W,H}=K,e=(K.t-this.t)/1000,a=this.p*ease(e/.5)*exp(-max(0,e-.4)/1.1),x=-W*.12*(1+.95*sin(t*.00006)),put=()=>m.drawImage(this.sea,x,this.y+1.2*sin(t*.0007),W*1.24,this.h);above(m,()=>{ m.drawImage(this.far,0,this.y0,W,H*.17);shine(m);put();if(a>.02){m.globalCompositeOperation="lighter";m.globalAlpha=.28*a;put();} }); } // 撞くと、雲がふわっと明るむ
});
})();
