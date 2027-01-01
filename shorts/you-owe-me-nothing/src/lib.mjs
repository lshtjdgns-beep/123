import { createCanvas, GlobalFonts, Path2D } from '@napi-rs/canvas'
import { fileURLToPath } from 'url'; import path from 'path'
const D=path.dirname(fileURLToPath(import.meta.url))
for(const w of ['Black','Bold']) GlobalFonts.registerFromPath(`${D}/node_modules/pretendard/dist/public/static/Pretendard-${w}.otf`,'Pre'+w)
export const W=1080,H=1920, P=s=>new Path2D(s), mk=(w=W,h=H)=>createCanvas(w,h)
export const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)), lerp=(a,b,k)=>a+(b-a)*k
export const ease=k=>{k=clamp(k);return k*k*(3-2*k)}, out=k=>1-Math.pow(1-clamp(k),3), seg=(t,a,b)=>ease((t-a)/(b-a))
export const back=k=>{k=clamp(k);const c=1.9;return 1+(c+1)*Math.pow(k-1,3)+c*Math.pow(k-1,2)}
export const rng=s=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}
export const wob=(t,s=0)=>Math.sin(t*1.7+s)*.6+Math.sin(t*2.9+s*2.3)*.4
const OL='#e9d9ba'
export class G{constructor(c,lw=2.2,ol=OL){this.c=c;this.lw=lw;this.ol=ol;this.i=[]}
 add(p,f){this.i.push([p,f]);return this}
 draw(){const c=this.c;c.lineJoin='round';c.strokeStyle=this.ol;c.lineWidth=this.lw*2;for(const[p]of this.i)c.stroke(p);for(const[p,f]of this.i){c.fillStyle=f;c.fill(p)}}}
export function limb(pts){const p=new Path2D();for(let i=0;i<pts.length;i++){const[x,y,r]=pts[i];p.moveTo(x+r,y);p.arc(x,y,r,0,7);if(i){const[a,b,q]=pts[i-1];const d=Math.hypot(x-a,y-b)||1,n=[-(y-b)/d,(x-a)/d]
 p.moveTo(a-n[0]*q,b-n[1]*q);p.lineTo(x-n[0]*r,y-n[1]*r);p.lineTo(x+n[0]*r,y+n[1]*r);p.lineTo(a+n[0]*q,b+n[1]*q);p.closePath()}}return p}
export function ik(ax,ay,bx,by,l1,l2,dir){let dx=bx-ax,dy=by-ay,d=clamp(Math.hypot(dx,dy),1,l1+l2-.5);const a=Math.atan2(dy,dx),c=Math.acos(clamp((l1*l1+d*d-l2*l2)/(2*l1*d),-1,1));return[ax+Math.cos(a+dir*c)*l1,ay+Math.sin(a+dir*c)*l1]}
export const ell=(x,y,a,b,r=0)=>{const p=new Path2D();p.ellipse(x,y,a,b,r,0,Math.PI*2);return p}
export const lg=(c,x0,y0,x1,y1,...s)=>{const g=c.createLinearGradient(x0,y0,x1,y1);s.forEach((k,i)=>g.addColorStop(i/(s.length-1),k));return g}
export const rg=(c,x,y,r,...s)=>{const g=c.createRadialGradient(x,y,0,x,y,r);s.forEach((k,i)=>g.addColorStop(i/(s.length-1),k));return g}
export const at=(c,x,y,s,flip,fn,rot=0)=>{c.save();c.translate(x,y);c.rotate(rot);c.scale(flip?-s:s,s);fn();c.restore()}

/* ---------- forest ---------- */
export const PAL={
 night:{sky:['#080c20','#11204a','#27506e'],far:'#1d3355',mid:'#142443',near:'#0b1430',hill:'#11203c',gr:['#13202e','#05080f'],wa:['#2a6580','#0c2436'],ol:'rgba(150,190,225,.20)',orb:'#dfe9f2',tint:'rgba(18,34,86,.36)'},
 dusk:{sky:['#1d1030','#7b2c48','#e2803f'],far:'#7d3a4c',mid:'#4e2440',near:'#26122b',hill:'#3c1b36',gr:['#33202c','#120a13'],wa:['#a4534f','#2f1a35'],ol:'rgba(255,190,150,.22)',orb:'#ffb45e',tint:'rgba(70,16,50,.26)'},
 day:{sky:['#1f4b66','#5f9d98','#efd79b'],far:'#6b9a92',mid:'#3f6f70',near:'#1f454c',hill:'#315c5c',gr:['#3c5a48','#14241e'],wa:['#7fc0bd','#24535f'],ol:'rgba(240,250,220,.28)',orb:'#fff0b8',tint:'rgba(20,60,60,.10)'},
}
const cache=new Map(); const memo=(k,f)=>{if(!cache.has(k))cache.set(k,f());return cache.get(k)}
function trees(seed,n,col,ol,w0,w1,br){const cv=mk(1700,H),c=cv.getContext('2d'),r=rng(seed);
 for(let i=0;i<n;i++){const x=(i+.2+r()*.6)*1700/n,w=lerp(w0,w1,r()),ln=(r()-.5)*90,b=1420
  const g=new G(c,1.1,ol);g.add(P(`M${x-w*.95},${b} C${x-w*.5},${b-120} ${x-w*.48+ln*.4},900 ${x-w*.4+ln},-20 L${x+w*.4+ln},-20 C${x+w*.46+ln*.4},900 ${x+w*.5},${b-120} ${x+w*.95},${b} Z`),col)
  for(let k=0;k<br;k++){const y=140+r()*820,s=r()<.5?-1:1,q=x+ln*(1-y/b),L=110+r()*190,u=.45+r()*.5
   const ex=q+s*L,ey=y-L*u; g.add(limb([[q,y,w*.17],[q+s*L*.55,y-L*u*.42,w*.11],[ex,ey,3]]),col)
   g.add(limb([[q+s*L*.55,y-L*u*.42,w*.09],[q+s*L*.62,y-L*u*.42-L*.42,2.5]]),col)}
  g.draw();c.strokeStyle=ol;c.lineWidth=1.3;for(let k=0;k<5;k++){const y=150+r()*1100,o=(r()-.5)*w*.45+ln*(1-y/b);c.beginPath();c.moveTo(x+o,y);c.lineTo(x+o+2,y+40+r()*90);c.stroke()}}
 return cv}
function hill(seed,y,a,col,ol){const cv=mk(1700,H),c=cv.getContext('2d'),r=rng(seed);let d=`M-20,${y}`;for(let x=0;x<1700;x+=260)d+=` Q${x+70+r()*120},${y-a*(.4+r())} ${x+260},${y-a*.2*r()}`;new G(c,1.1,ol).add(P(d+` L1720,${H} L-20,${H} Z`),col).draw();return cv}
export const GY=1345
export function forest(c,pn,o={}){const p=PAL[pn],cx=o.cx||0
 c.fillStyle=lg(c,0,0,0,GY+40,...p.sky);c.fillRect(-200,-200,W+400,H+400)
 if(o.orb){const[x,y,r]=o.orb;c.fillStyle=rg(c,x,y,r*3.4,p.orb+'66',p.orb+'00');c.fillRect(x-r*4,y-r*4,r*8,r*8);c.fillStyle=p.orb;c.fill(ell(x,y,r,r));c.fillStyle='rgba(0,0,0,.06)';c.fill(ell(x-r*.3,y-r*.2,r*.22,r*.18));c.fill(ell(x+r*.3,y+r*.3,r*.3,r*.22))}
 c.drawImage(memo(pn+'f',()=>trees(11,13,p.far,p.ol,34,70,2)),-300-cx*.15,0)
 c.fillStyle=lg(c,0,600,0,GY,p.sky[2]+'00',p.sky[2]+'40');c.fillRect(-200,600,W+400,GY-600)
 c.drawImage(memo(pn+'m',()=>trees(29,8,p.mid,p.ol,58,100,3)),-300-cx*.35,0)
 c.drawImage(memo(pn+'h',()=>hill(5,GY-60,150,p.hill,p.ol)),-300-cx*.5,0)
 if(!o.nonear)c.drawImage(memo(pn+'n',()=>trees(o.seed||47,4,p.near,p.ol,90,150,3)),-300-cx*.7,0)
 c.fillStyle=lg(c,0,GY,0,H,...p.gr);c.fillRect(-200,GY,W+400,H);c.fillStyle=p.ol;c.fillRect(-200,GY,W+400,2)
 const r=rng(8);c.strokeStyle=p.ol;c.lineWidth=2;for(let i=0;i<34;i++){const x=r()*1500-200-cx,y=GY+14+r()*520;c.beginPath();if(i%3){c.moveTo(x,y);c.lineTo(x+30+r()*50,y+1)}else for(const q of[-10,-3,5,11]){c.moveTo(x+q*.4,y);c.quadraticCurveTo(x+q*.6,y-14,x+q*1.5,y-22-r()*10)}c.stroke()}}
const bank=(o)=>P(`M${560+o},${GY+14} C${500+o},${GY+60} ${470+o},${GY+90} ${430+o},${GY+170} C${380+o},${GY+290} ${250+o},${GY+420} ${190+o},${H+40} L${150+o},2500 L1400,2500 L1400,${GY+14} Z`)
export function water(c,pn,t,o=0,a=1,y0=null){const p=PAL[pn];c.save();c.globalAlpha=a;const b=bank(o);c.clip(b);if(y0){c.beginPath();c.rect(-200,y0,1700,900);c.clip()}
 c.fillStyle=lg(c,0,GY,0,H+120,...p.wa);c.fillRect(-200,GY-20,1700,1200);const r=rng(3);c.strokeStyle='rgba(235,245,250,.28)';c.lineWidth=2.4;c.lineCap='round'
 for(let i=0;i<34;i++){const y=GY+30+r()*700,x=300+r()*820+Math.sin(t*.9+i)*16,w=30+r()*100;c.globalAlpha=a*(.35+.35*Math.sin(t*1.6+i*1.7));c.beginPath();c.moveTo(x-w/2,y);c.quadraticCurveTo(x,y-5,x+w/2,y);c.stroke()}
 c.restore();if(!y0){c.strokeStyle=p.ol;c.lineWidth=2.5;c.stroke(b)}}
export function ripple(c,x,y,t,n=3,R=170,col='235,245,250'){for(let i=0;i<n;i++){const k=((t*.45+i/n)%1);c.strokeStyle=`rgba(${col},${.5*(1-k)})`;c.lineWidth=2.6;c.stroke(ell(x,y,30+R*k,(30+R*k)*.2))}}

/* ---------- red thread ---------- */
export function thread(c,a,b,sag=60,t=0,w=7,al=1){const mx=(a[0]+b[0])/2+wob(t*1.3,2)*sag*.12,my=(a[1]+b[1])/2+sag+wob(t*1.6)*sag*.15;const p=new Path2D();p.moveTo(...a);p.quadraticCurveTo(mx,my,...b);tpath(c,p,w,al)}
export function tpath(c,p,w=7,al=1){c.save();c.globalAlpha=al;c.lineCap='round';c.lineJoin='round';c.strokeStyle='rgba(255,50,40,.14)';c.lineWidth=w*3.4;c.stroke(p);c.strokeStyle='#5c0f16';c.lineWidth=w+3.5;c.stroke(p);c.strokeStyle='#e23630';c.lineWidth=w;c.stroke(p);c.strokeStyle='#ff9080';c.lineWidth=w*.28;c.setLineDash([w*.9,w*1.3]);c.stroke(p);c.restore()}
export function loops(c,x,y,rx,n,w=5,gap=9){for(let i=0;i<Math.ceil(n);i++){const k=clamp(n-i),p=new Path2D();p.ellipse(x,y-i*gap,rx,rx*.34,-.12,Math.PI,Math.PI-Math.PI*k,true);tpath(c,p,w)}}

/* ---------- deer (faces right, origin = ground under body) ---------- */
export function deer(c,o={}){const{x=0,y=0,s=1,flip=false,drink=0,walk=null,antlers=false,ear=0,blink=0,look=[0,0],n=0,neck=0,head=0,coat=['#c07c48','#8a5130'],lw=2.2,t=0}=o
 at(c,x,y,s,flip,()=>{const L=lw,pit=drink*.13,br=Math.sin(t*2.2)*2
  const rot=(px,py)=>{const a=pit,dx=px+150,dy=py;return[-150+dx*Math.cos(a)-dy*Math.sin(a)*.2,dy+dx*Math.sin(a)]}
  const leg=(hx,hy,fx,ph,hind,far)=>{let ox=0,oy=0;if(walk!==null){ox=Math.cos(walk+ph)*52;oy=Math.max(0,-Math.sin(walk+ph))*34}
   const[sx,sy]=rot(hx,hy),tx=fx+ox,ty=-16-oy,k=hind?ik(sx,sy,tx,ty,120,142,1):ik(sx,sy,tx,ty,122,128,-.55)
   const col=far?'#6d3f27':lg(c,0,-260,0,0,coat[0],coat[1]);const g=new G(c,L)
   g.add(limb(hind?[[sx,sy,50],[k[0],k[1],17],[tx,ty,12]]:[[sx,sy,36],[k[0],k[1],17],[tx,ty,12]]),col).draw()
   new G(c,L*.8).add(P(`M${tx-13},${ty-2} L${tx+12},${ty-2} L${tx+20},${ty+17} L${tx-15},${ty+17} Z`),'#2a1a18').draw();return[tx,ty,k]}
  c.fillStyle='rgba(0,0,0,.33)';c.fill(ell(0,4,240,20))
  leg(-128,-262,-112,Math.PI*.95,true,true);leg(112,-262,142,Math.PI*1.9,false,true)
  const[tx,ty]=rot(-205,-340);new G(c,L).add(P(`M${tx+20},${ty-22} C${tx-20},${ty-20} ${tx-34},${ty+20} ${tx-22},${ty+56} C${tx},${ty+40} ${tx+16},${ty+20} ${tx+24},${ty+10} Z`),'#ecd6b0').draw()
  const na=lerp(-1.12,.98,drink)+neck,nl=lerp(196,262,drink),[bx,by]=rot(128,-322),hx=bx+Math.cos(na)*nl,hy=by+Math.sin(na)*nl+br
  c.save();c.translate(-150,0);c.transform(1,Math.tan(pit),0,1,0,0);c.translate(150,0)
  const body=P('M118,-388 C60,-372 -40,-372 -110,-390 C-180,-402 -222,-360 -216,-304 C-212,-252 -170,-226 -110,-232 C-40,-212 50,-206 120,-222 C176,-236 196,-290 180,-330 C170,-372 150,-392 118,-388 Z')
  c.restore()
  const m=(px,py)=>{const q=rot(px,py);return q};const pts=[[118,-388],[-110,-390],[-216,-304]]
  // body (sheared with pitch)
  c.save();c.transform(1,Math.tan(pit),0,1,0,Math.tan(pit)*150)
  const gb=lg(c,0,-395,0,-210,coat[0],coat[1]);const g=new G(c,L).add(body,gb);g.draw()
  c.restore()
  const nk=limb([[bx-26,by+6,74],[lerp(bx,hx,.5)+(1-drink)*6,lerp(by,hy,.5)+drink*-4,46],[hx,hy,33]])
  new G(c,L).add(nk,lg(c,0,-395+drink*30,0,-210+drink*36,coat[0],coat[1])).draw()
  c.save();c.transform(1,Math.tan(pit),0,1,0,Math.tan(pit)*150)
  c.fillStyle=gb;c.save();c.clip(P('M-240,-420 L112,-420 L190,-190 L-240,-190 Z'));c.fill(body);c.restore()
  c.save();c.clip(body);c.fillStyle='#ead3ab';c.fill(ell(10,-206,170,22));c.fillStyle='rgba(50,20,10,.16)';c.fill(ell(-150,-250,80,70));
  c.fillStyle='#f4e2c0';const r=rng(4);for(let i=0;i<22;i++){const a=i%11,bx2=-190+a*29+r()*10,by2=(i<11?-364:-330)+r()*16;c.fill(ell(bx2,by2,6.5+r()*3,5.5+r()*2))}for(let i=0;i<7;i++)c.fill(ell(-165+i*34+r()*10,-296+r()*12,6,5));c.restore();c.restore()
  leg(-160,-268,-176,0,true,false);const f=leg(118,-262,108,Math.PI,false,false)
  if(n>0){const ly=f[1]-30,mx=q=>lerp(f[0],f[2][0],(f[1]-q)/(f[1]-f[2][1]));for(let i=0;i<Math.ceil(n);i++)loops(c,mx(ly-i*8.5)+1,ly-i*8.5,16.5,clamp(n-i),4.6,0);o.anchor&&o.anchor(x+(flip?-1:1)*s*(mx(ly)+16),y+s*(ly-4))}
  else o.anchor&&o.anchor(x+(flip?-1:1)*s*(f[0]+16),y+s*(f[1]-38))
  // head
  c.save();c.translate(hx,hy);c.rotate(lerp(.16,1.05,drink)+head)
  const earF=(ex,ey,a,far)=>{c.save();c.translate(ex,ey);c.rotate(a);new G(c,L).add(P('M0,12 C-26,-16 -24,-66 2,-98 C28,-66 28,-18 12,12 Z'),far?'#7d4a2c':coat[0]).draw();c.fillStyle='#e3b59a';c.fill(P('M2,0 C-12,-22 -10,-56 3,-78 C16,-56 16,-22 7,0 Z'));c.restore()}
  const tw=Math.max(0,Math.sin(t*1.3+1)-.93)*3
  earF(6,-46,lerp(-.15,-1.75,ear),true)
  if(antlers){const an=(dx,sh)=>{const g=new G(c,L);const q=(a)=>g.add(limb(a.map(([X,Y,R])=>[X*sh+dx,Y,R])),'#dcc595');q([[6,-52,9],[-22,-118,9],[-30,-180,8],[4,-250,4]]);q([[-4,-76,7],[44,-112,6],[58,-156,3]]);q([[-27,-150,7],[26,-176,6],[46,-222,3]]);q([[-30,-180,7],[-62,-214,5],[-64,-258,3]]);g.draw()};an(14,1.05);an(-2,.92)}
  new G(c,L).add(P('M-44,-8 C-42,-52 0,-68 38,-54 C64,-45 94,-24 130,-12 C150,-5 153,17 138,28 C112,43 60,45 30,43 C-6,45 -42,32 -44,-8 Z'),lg(c,0,-20,0,90,coat[0],coat[1])).draw()
  c.save();c.clip(P('M-44,-8 C-42,-52 0,-68 38,-54 C64,-45 94,-24 130,-12 C150,-5 153,17 138,28 C112,43 60,45 30,43 C-6,45 -42,32 -44,-8 Z'));c.fillStyle='#ead3ab';c.fill(ell(112,38,52,17,-.1));c.fill(ell(20,48,40,12));c.fillStyle='rgba(60,25,12,.25)';c.fill(P('M40,-60 C70,-46 100,-26 140,-16 L140,-30 L60,-70 Z'));c.restore()
  c.fillStyle='#1d1413';c.fill(ell(141,0,13,11,.3));c.fillStyle='rgba(255,255,255,.45)';c.fill(ell(140,-5,5,2.6,.3))
  c.strokeStyle='#4a2818';c.lineWidth=2.6;c.lineCap='round';c.beginPath();c.moveTo(138,24);c.quadraticCurveTo(114,ear>.5?16:31,90,ear>.5?30:22);c.stroke()
  c.fillStyle='#ead3ab';c.fill(ell(44,-15,20,20));c.fillStyle='#140d0e';c.fill(ell(45+look[0]*3,-15+look[1]*3,15,16.5));c.fillStyle='#fff';c.fill(ell(50+look[0]*6,-21+look[1]*5,4.8,5));c.fillStyle='rgba(255,255,255,.5)';c.fill(ell(40+look[0]*6,-9+look[1]*4,2.6,2.6))
  if(blink>0){c.save();c.clip(ell(44,-15,21,21));c.fillStyle=coat[0];c.fillRect(20,-38,50,44*blink);c.restore()}
  if(ear>.3){c.strokeStyle='#4a2818';c.lineWidth=4;c.beginPath();c.moveTo(24,-40);c.quadraticCurveTo(44,-52,62,-42-ear*6);c.stroke()}
  earF(-20,-42,lerp(-.75,-2.25,ear)-tw*.2,false);c.restore()
  o.headAt&&o.headAt(hx,hy)
 })}

/* ---------- crocodile (faces right, origin = jaw hinge) ---------- */
export function croc(c,o={}){const{x=0,y=0,s=1,flip=false,jaw=0,glow=0,body=true,lid=.25,lw=2.4,t=0,look=0,shadow=false}=o
 at(c,x,y,s,flip,()=>{const g1=lg(c,0,-160,0,20,'#7b9a58','#4a6a3f'),g2=lg(c,0,0,0,100,'#a9b27a','#6c7f52')
  if(body){const b=new G(c,lw);let d='M-120,-60 ';for(let i=0;i<9;i++){const a=-150-i*70,h=-78+i*7;d+=`L${a},${h+18} L${a-30},${h-22} `}d+='L-900,60 L-900,160 L-170,84 L-120,40 Z';b.add(P(d),lg(c,0,-100,0,110,'#5c7c48','#37513a')).draw();c.fillStyle='rgba(20,40,20,.28)';const r=rng(6);for(let i=0;i<30;i++)c.fill(ell(-190-r()*520,-30+r()*80,9+r()*10,6+r()*6))}
  const J=[-34,-26],ua=-jaw*.34,la=jaw*.30,R=(a,px,py)=>[J[0]+(px-J[0])*Math.cos(a)-(py-J[1])*Math.sin(a),J[1]+(px-J[0])*Math.sin(a)+(py-J[1])*Math.cos(a)]
  const ro=(a,f)=>{c.save();c.translate(...J);c.rotate(a);c.translate(-J[0],-J[1]);f();c.restore()}
  if(!shadow){const u=[[60,6],[200,-4],[400,0]].map(q=>R(ua,...q)),l=[[400,10],[200,20],[60,20]].map(q=>R(la,...q));const p=new Path2D();p.moveTo(...J);[...u,...l].forEach(q=>p.lineTo(...q));p.closePath();new G(c,lw).add(p,lg(c,0,0,400,0,'#2a0710','#7c1f2b')).draw();c.fillStyle='#b3434c';if(jaw>.05)ro(la,()=>c.fill(ell(170,16,150,17)))}
  const teeth=(a,pts,dir)=>ro(a,()=>{const g=new G(c,lw*.55,'#6b5a3a');for(const[px,py,h]of pts)g.add(P(`M${px-10},${py} L${px+1},${py+dir*h} L${px+11},${py} Z`),'#f6ecd0');g.draw()})
  teeth(la,[[90,24,24],[130,24,20],[172,22,28],[214,20,20],[256,17,26],[298,14,20],[338,12,26],[376,10,24]],-1)
  ro(la,()=>{new G(c,lw).add(P('M-190,40 C-150,20 -80,10 -34,-26 C-5,2 30,18 70,22 C150,28 250,15 400,8 C422,20 412,50 380,58 C280,82 120,98 0,98 C-90,98 -160,92 -190,40 Z'),g2).draw();c.strokeStyle='rgba(60,70,35,.4)';c.lineWidth=2;for(let i=0;i<9;i++){c.beginPath();c.moveTo(-60+i*48,92-i*3.4);c.quadraticCurveTo(-52+i*48,66-i*3,-58+i*48,46-i*3);c.stroke()}})
  teeth(ua,[[74,6,22],[112,10,26],[150,2,22],[194,-8,30],[236,-10,22],[284,2,30],[330,-4,22],[366,-14,26],[398,-4,30]],1)
  ro(ua,()=>{const up=P('M-190,40 C-204,-40 -150,-98 -92,-104 C-74,-154 -6,-158 14,-108 C60,-92 130,-72 230,-64 C300,-60 336,-66 360,-82 C394,-100 432,-80 436,-48 C440,-22 426,-4 404,0 C360,-24 330,6 290,4 C250,2 235,-16 195,-8 C150,2 110,18 60,10 C20,2 -14,-14 -34,-30 C-60,-14 -110,18 -190,40 Z')
   new G(c,lw).add(up,g1).draw();c.save();c.clip(up);c.fillStyle='rgba(25,48,25,.30)';const r=rng(9);for(let i=0;i<46;i++)c.fill(ell(-170+r()*560,-130+r()*110,5+r()*11,4+r()*6));c.fillStyle='rgba(215,225,150,.16)';c.fill(ell(150,-76,210,12,.1));c.restore()
   c.strokeStyle='#22361f';c.lineWidth=4.5;c.lineCap='round';c.beginPath();c.moveTo(-64,-56);c.quadraticCurveTo(-50,-52,-34,-30);c.stroke()
   c.fillStyle='#1b2a19';c.fill(ell(398,-76,11,6,-.3))
   if(glow){c.fillStyle=rg(c,-40,-114,150,`rgba(255,205,60,${.55*glow})`,'rgba(255,190,40,0)');c.fillRect(-200,-270,320,320)}
   new G(c,lw*.8,'#22361f').add(ell(-40,-114,27,23),rg(c,-40,-114,28,'#ffe675','#f2b01f')).draw();c.fillStyle='#120d08';c.fill(ell(-38+look*9,-114,5,20));c.fillStyle='rgba(255,255,255,.85)';c.fill(ell(-31+look*9,-122,4.5,4))
   c.save();c.clip(ell(-40,-114,28,24));c.fillStyle='#55763f';c.fill(P(`M-80,-150 L10,-150 L10,${-138+lid*40} L-80,${-142+lid*16} Z`));c.restore()
   c.strokeStyle='#22361f';c.lineWidth=5;c.beginPath();c.moveTo(-72,-140+lid*14);c.lineTo(-8,-134+lid*34);c.stroke()})
  const mp=R(la,392,20);o.mouth&&o.mouth(x+(flip?-1:1)*s*mp[0],y+s*mp[1])})}

/* ---------- faceless person (front, origin = feet) ---------- */
export function person(c,o={}){const{x=0,y=0,s=1,flip=false,skin=['#c9966f','#7a5140'],top=['#4f6b8a','#2e435c'],pants='#232838',hair='#191419',style=0,smile=1,tilt=0,droop=0,hl=[-132,-196],hr=[132,-196],legs=true,tie=null,suit=false,lw=2.2,t=0,bust=false,walk=null}=o
 at(c,x,y,s,flip,()=>{const dy=droop*30+Math.sin(t*2)*2
  if(legs){c.fillStyle='rgba(0,0,0,.35)';c.fill(ell(0,4,130,15));for(const k of[-1,1]){const a=walk===null?0:Math.sin(walk)*k;const fx=k*38+a*46,ky=ik(k*34,-235,fx,-22,112,108,-.5*k);new G(c,lw).add(limb([[k*34,-235,36],[...ky,27],[fx,-22,20]]),pants).draw();new G(c,lw).add(P(`M${fx-22},-26 L${fx+22},-26 C${fx+28},-8 ${fx+34+k*6},0 ${fx+30},2 L${fx-30},2 C${fx-34+k*6},0 ${fx-28},-8 ${fx-22},-26 Z`),'#14141c').draw()}}
  const arm=(k,h)=>{const e=ik(k*84,-418+dy,h[0],h[1]+dy*.4,118,118,k*(h[1]<-420?-1:1)*(Math.abs(h[0])<70?-1:-1));const g=new G(c,lw);const a=Math.atan2(h[1]-e[1],h[0]-e[0]);new G(c,lw).add(ell(h[0]+Math.cos(a)*16,h[1]+dy*.4+Math.sin(a)*16,23,18,a),skin[0]).add(limb([[h[0]+Math.cos(a)*6,h[1]+dy*.4+Math.sin(a)*6,10],[h[0]+Math.cos(a-.9*k)*26,h[1]+dy*.4+Math.sin(a-.9*k)*26,7]]),skin[0]).draw();g.add(limb([[k*84,-418+dy,33],[...e,27],[h[0],h[1]+dy*.4,20]]),lg(c,0,-450,0,-200,...top)).draw()}
  const th=P(`M-58,${-470+dy} C-96,${-462+dy} -118,${-440+dy} -116,${-400+dy} L-86,-216 C-40,-204 40,-204 86,-216 L116,${-400+dy} C118,${-440+dy} 96,${-462+dy} 58,${-470+dy} Z`)
  new G(c,lw).add(P(`M-24,${-510+dy} L24,${-510+dy} L30,${-462+dy} L-30,${-462+dy} Z`),skin[1]).draw()
  new G(c,lw).add(th,lg(c,0,-470,0,-210,...top)).draw()
  if(suit){new G(c,lw).add(P(`M-34,${-472+dy} L34,${-472+dy} L0,${-318+dy} Z`),'#e6dccb').draw();new G(c,lw).add(P(`M-10,${-462+dy} L10,${-462+dy} L7,${-440+dy} L15,${-350+dy} L0,${-326+dy} L-15,${-350+dy} L-7,${-440+dy} Z`),tie||'#b88a2e').draw();for(const k of[-1,1])new G(c,lw).add(P(`M${k*34},${-474+dy} L${k*62},${-430+dy} L${k*44},${-414+dy} L${k*52},${-400+dy} L0,${-300+dy} Z`),top[1]).draw()}
  else{c.strokeStyle='rgba(235,220,190,.5)';c.lineWidth=2;c.beginPath();c.moveTo(-32,-470+dy);c.quadraticCurveTo(0,-446+dy,32,-470+dy);c.stroke()}
  arm(-1,hl);arm(1,hr)
  c.save();c.translate(0,-510+dy);c.rotate(tilt+droop*.12);c.translate(0,-52+droop*10)
  if(style===1)new G(c,lw).add(P('M-78,-10 C-86,-96 86,-96 78,-10 C86,40 84,78 70,92 L-70,92 C-84,78 -86,40 -78,-10 Z'),hair).draw()
  for(const k of[-1,1])new G(c,lw).add(ell(k*63,8,12,18),skin[1]).draw()
  new G(c,lw).add(P('M-62,-14 C-64,-84 64,-84 62,-14 C62,40 36,76 0,78 C-36,76 -62,40 -62,-14 Z'),lg(c,0,-70,0,78,skin[1],skin[0])).draw()
  new G(c,lw).add(style===1?P('M-70,2 C-78,-92 78,-92 70,2 C56,-20 46,-44 20,-48 C-10,-46 -50,-30 -70,2 Z'):P('M-67,0 C-80,-98 80,-98 67,0 C60,-18 58,-34 46,-40 C10,-52 -30,-50 -48,-38 C-58,-30 -60,-16 -67,0 Z'),hair).draw()
  if(smile){c.strokeStyle='#24100f';c.lineWidth=5.5;c.lineCap='round';c.beginPath();if(Math.abs(smile)<.1){c.moveTo(-15,42);c.lineTo(15,42)}else if(smile>0){c.moveTo(-30*smile,30);c.quadraticCurveTo(2,30+28*smile,32*smile,26);c.moveTo(27*smile,19);c.lineTo(38*smile,28)}else{c.moveTo(-18,48);c.quadraticCurveTo(0,38,18,48)}c.stroke()}
  c.restore()})}

/* ---------- post ---------- */
const vig=memo('v',()=>{const v=mk(),c=v.getContext('2d');const g=c.createRadialGradient(540,980,520,540,980,1240);g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,'rgba(0,0,0,.66)');c.fillStyle=g;c.fillRect(0,0,W,H);return v})
const grain=[1,2,3].map(s=>{const v=mk(W/1.5|0,H/1.5|0),c=v.getContext('2d'),d=c.createImageData(v.width,v.height),r=rng(s);for(let i=0;i<d.data.length;i+=4){const n=r()*255|0;d.data[i]=d.data[i+1]=d.data[i+2]=n;d.data[i+3]=26}c.putImageData(d,0,0);return v})
export function post(c,f){c.save();c.setTransform(1,0,0,1,0,0);c.drawImage(vig,0,0);c.globalCompositeOperation='overlay';c.drawImage(grain[(f/3|0)%3],0,0,W,H);c.restore()}
export function caption(c,txt,k,col='#fff',y=700,sz=104){const s=lerp(.8,1,back(k));c.save();c.translate(W/2,y);c.scale(s,s);c.font=`${sz}px PreBlack`;c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';const w=c.measureText(txt).width;if(w>940)c.scale(940/w,940/w);c.strokeStyle='rgba(0,0,0,.35)';c.lineWidth=30;c.strokeText(txt,0,5);c.strokeStyle='#0a0708';c.lineWidth=18;c.strokeText(txt,0,0);c.fillStyle=col;c.fillText(txt,0,0);c.restore()}
