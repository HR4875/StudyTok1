// @ts-nocheck
// 원본 PDF 쪽 그림 + 대본(JSON) → 시간축. 움직임은 전부 여기서 정한다. (1202_C player.js를 거의 그대로 옮김)
// 바뀐 점: 화면 요소를 인자로 받는다 · 퀴즈는 답을 고를 때까지 멈춰 기다린다(gate) · 오답 표시는 디자인 A안
//         (빨간 테두리, 빨간 원에 흰 번호, 줄 끝 '내 답'/'정답', 안 고른 보기는 진한 글자).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function createPlayer({ pin: PIN, lay: LAY, dim: DIM, onAnswer, layout }: { pin: HTMLElement; lay: HTMLElement; dim: HTMLElement; onAnswer?: (ok: boolean, g: object) => void; layout?: "portrait" | "landscape" }): any {
const PL=40,PT=150,WH=707;
// 가로(4:3, 1080×810) 무대: 장면은 세로(1080×1920) 좌표 그대로 짜고, 그릴 때만 옮긴다.
// 쪽 창(40,150,1000×707)은 화면 가득(×1.08), 아래쪽 설명(y 900~1850)은 0.83배로 줄여 쪽 위에 겹친다. 들어 올린 조각이 떠 있는 동안 쪽은 흐려진다.
const LAND=layout==="landscape",PS=1.08,PY0=23,OS=0.83,OY=1360;
const pm=(x,y)=>[(x-PL)*PS,(y-PT)*PS+PY0],om=(x,y)=>y<300?[x,-400]:[(x-540)*OS+540,((y>1750?y-40:y)-OY)*OS+405];
const mapTxt=K=>LAND?K.map(k=>{const [x,y]=om(k[1],k[2]);return [k[0],x,y,k[3]*OS,k[4]]}):K;
let P={};const px=p=>1000/P[p].w, ph=p=>P[p].h*px(p);
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),ease=x=>x<.5?2*x*x:1-Math.pow(-2*x+2,2)/2;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rich=s=>esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/\n/g,'<br>');
const num=s=>{const v=parseFloat(String(s).replace(/[^0-9.\-]/g,''));if(!isFinite(v))throw new Error('숫자 아님: '+s);return v};
const fmt=v=>Math.abs(v)>=100?Math.round(v).toLocaleString('en-US'):String(+v.toFixed(Math.abs(v)<1?3:2));
const NAME=/^[A-Za-z_][A-Za-z_0-9]{0,11}$/;

function toks(s){const z=String(s).replace(/\s+/g,'');const t=z.match(/\d+(?:\.\d+)?|[A-Za-z_][A-Za-z_0-9]*|[()+\-*/^]/g)||[];if(t.join('')!==z)throw new Error('허용 안 된 기호: '+s);return t}
function evalExpr(s,V){const t=toks(s);let i=0;const pk=()=>t[i],nx=()=>t[i++];
 const prim=()=>{const a=nx();if(a==='('){const v=add();if(nx()!==')')throw new Error('괄호');return v}
  if(a==='-')return -prim();if(a!=null&&/^\d/.test(a))return parseFloat(a);
  if(a==='sqrt'){if(nx()!=='(')throw new Error('sqrt(');const v=add();if(nx()!==')')throw new Error('괄호');return Math.sqrt(v)}
  if(a!=null&&Object.prototype.hasOwnProperty.call(V,a))return V[a];throw new Error('모르는 변수: '+a)};
 const pow=()=>{let v=prim();while(pk()==='^'){nx();v=Math.pow(v,prim())}return v};
 const mul=()=>{let v=pow();while(pk()==='*'||pk()==='/'){const o=nx(),r=pow();v=o==='*'?v*r:v/r}return v};
 const add=()=>{let v=mul();while(pk()==='+'||pk()==='-'){const o=nx(),r=mul();v=o==='+'?v+r:v-r}return v};
 const v=add();if(i<t.length)throw new Error('식 끝이 이상함');if(!isFinite(v))throw new Error('계산 불가');return v}

function ids(p,list){const W=P[p]&&P[p].words;if(!W)throw new Error('없는 쪽: '+p);const out=[];
 for(const r of [].concat(list||[])){const m=String(r).trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);if(!m)throw new Error('번호 형식: '+r);const a=+m[1],b=m[2]?+m[2]:a;if(b-a>200)throw new Error('범위가 너무 큼');
  for(let k=a;k<=b;k++){if(!W[k])throw new Error(`p${p}에 ${k}번 단어 없음`);out.push(W[k])}}
 if(!out.length)throw new Error('번호 비어 있음');return out}
function box(ws,pad=5){let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const w of ws){x0=Math.min(x0,w[0]);y0=Math.min(y0,w[1]);x1=Math.max(x1,w[2]);y1=Math.max(y1,w[3])}
 return {x:x0-pad,y:y0-pad,w:x1-x0+2*pad,h:y1-y0+2*pad,cx:(x0+x1)/2,cy:(y0+y1)/2}}

let EL=[],CAM=[],PG={},T=10,cur=null,V={},GATES=[];
function kf(K,t){if(t<=K[0][0])return K[0].slice(1);for(let i=1;i<K.length;i++){if(t<K[i][0]){const a=K[i-1],b=K[i],e=ease((t-a[0])/(b[0]-a[0]));return a.slice(1).map((v,j)=>typeof v==='number'?v+(b[j+1]-v)*e:v).concat([e,a,b])}}return K[K.length-1].slice(1)}
function camAt(t){const r=kf(CAM,t);return {tx:r[0],ty:r[1],s:r[2]}}
function camHold(t){const c=camAt(t);CAM.push([t,c.tx,c.ty,c.s])}
function camTo(t,p,b,s,y=WH/2){const k=px(p),tx=500-b.cx*k*s,ty=y-b.cy*k*s;CAM.push([t,clamp(tx,1000-1000*s,0),clamp(ty,Math.min(0,WH-ph(p)*s),0),s])}
function camHome(t){CAM.push([t,0,0,1])}
function page(p,t){if(!PG[p])throw new Error('고르지 않은 쪽: p'+p);if(cur==p)return;if(cur!==null)PG[cur].K.push([t,0,0,1,1],[t+.45,0,0,1,0]);PG[p].K.push([t,0,0,1,0],[t+.45,0,0,1,1]);cur=p}
function mk(tag,cls,parent=LAY){const e=document.createElement(tag);if(cls)e.className=cls;parent.appendChild(e);return e}
function el(e,K,mode){if(mode==='txt')K=mapTxt(K);const o={e,K,mode};EL.push(o);return o}
function onPage(p,b,t){const c=camAt(t),k=px(p);return {x:PL+c.tx+b.cx*k*c.s,y:PT+c.ty+b.cy*k*c.s,s:c.s}}
function hlRect(parent,x,y,w,h,t,t1,cls='hl'){const d=mk('div',cls,parent);d.style.cssText=`left:${x}px;top:${y}px;width:${w}px;height:${h}px`;el(d,[[t,0,0,0,1],[t+.45,1,0,0,1],[t1,1,0,0,1],[t1+.4,1,0,0,0]],'hl');return d}
function hl(p,ws,t,t1){const k=px(p);for(const w of ws)hlRect(PG[p].e,w[0]*k-3,w[1]*k,(w[2]-w[0])*k+6,(w[3]-w[1])*k,t,t1)}
function crop(p,b){const k=px(p),d=mk('div','crop');d.style.cssText=`width:${b.w*k}px;height:${b.h*k}px;background-image:url(${P[p].img});background-size:1000px ${ph(p)}px;background-position:${-b.x*k}px ${-b.y*k}px`;return d}
function lift(p,b,t,to,end){const d=crop(p,b),st=onPage(p,b,t);let K=[[t-.001,st.x,st.y,st.s,0],[t,st.x,st.y,st.s,1],[t+.9,to[0],to[1],to[2],1]];const L=K[K.length-1];K.push([end,L[1],L[2],L[3],1],[end+.4,L[1],L[2],L[3],0]);
 if(LAND)K=K.map((k,i)=>{const [x,y]=i<2?pm(k[1],k[2]):om(k[1],k[2]);return [k[0],x,y,k[3]*(i<2?PS:OS),k[4]]});
 const o=el(d,K,'fly');o.w=b.w*px(p);o.h=b.h*px(p);o.t0=t;return o}
function text(cls,html,x,y,t,end,w){const d=mk('div',cls);d.innerHTML=html;if(w)d.style.width=w+'px';return el(d,[[t-.01,x,y+24,1,0],[t+.45,x,y,1,1],[end,x,y,1,1],[end+.35,x,y,1,0]],'txt')}
function cap(s,t,end){if(s)text('cap',rich(s),540,1800,t,end,980)}
const fitW=(p,b,W,Hmax)=>Math.min(W/(b.w*px(p)),Hmax/(b.h*px(p)));
const zoomFor=(p,b,maxS)=>Math.min(maxS,900/(b.w*px(p)),(WH-80)/(b.h*px(p)));

const SC={
 // 시작: 오늘 정복할 자리로 확대·칠하기·들어 올리기
 intro(s,t){page(s.p,t);const ws=ids(s.p,s.focus),b=box(ws,8),z=zoomFor(s.p,b,2.4);
  const o=0;
  camHold(t+o);camTo(t+o+1.4,s.p,b,z);camHold(t+o+3.6);camHome(t+o+4.3);
  hl(s.p,ws,t+o+1.6,t+o+4.2);
  text('hook',rich(s.hook||''),540,1040,t+o+1.8,t+o+4.3,960);
  text('lbl',esc(String(s.label||'오늘 정복할 자리').slice(0,14)),540,1020,t+o+4.9,t+o+8.2);
  lift(s.p,b,t+o+4.4,[540,1260,fitW(s.p,b,880,300)],t+o+8.2);
  return o+8.8},
 vars(s,t){page(s.p,t);const items=(s.items||[]).slice(0,5);if(!items.length)throw new Error('재료 없음');const t0=t+.9,end=t0+items.length*1.7+1.6;
  items.forEach((it,n)=>{const ti=t0+n*1.7,y=990+n*165;if(!NAME.test(it.sym||''))throw new Error('변수 이름: '+it.sym);
   const sw=ids(s.p,it.symIds),sb=box(sw,3);let vw=[],vb=null;
   if(it.valIds&&it.valIds.length){vw=ids(s.p,it.valIds);vb=box(vw,3);V[it.sym]=it.val!=null?num(it.val):num(vw.map(w=>w[4]).join(''))}else if(it.val!=null)V[it.sym]=num(it.val);
   hl(s.p,sw.concat(vw),ti,ti+1.2);
   const card=mk('div','vcard');el(card,[[ti+.3,540,y,1,0],[ti+.7,540,y,1,1],[end,540,y,1,1],[end+.4,540,y,1,0]],'txt');
   const nm=mk('div','vname',card);nm.textContent=it.name||'';
   lift(s.p,sb,ti,[150,y,fitW(s.p,sb,110,96)],end);
   if(vb)lift(s.p,vb,ti+.35,[915,y,fitW(s.p,vb,250,64)],end)});
  const d=.9+items.length*1.7+2;cap(s.say,t+.6,t+d-.4);return d},
 tradeoff(s,t){const x=s.x||'Q';if(!NAME.test(x))throw new Error('x 이름');const [a,b]=(s.range||[]).map(Number);if(!(b>a&&a>0))throw new Error('range');
  const L=(s.lines||[]).slice(0,2);if(L.length<2)throw new Error('선 2개 필요');const N=120,xs=[...Array(N+1)].map((_,i)=>a+(b-a)*i/N);
  const Y=L.map(l=>xs.map(q=>evalExpr(l.expr,{...V,[x]:q}))),tot=xs.map((_,i)=>Y[0][i]+Y[1][i]);
  let bi=0;tot.forEach((v,i)=>{if(v<tot[bi])bi=i});let lo=xs[Math.max(0,bi-1)],hi=xs[Math.min(N,bi+1)];
  const f=q=>L.reduce((m,l)=>m+evalExpr(l.expr,{...V,[x]:q}),0);for(let k=0;k<60;k++){const m1=lo+(hi-lo)/3,m2=hi-(hi-lo)/3;if(f(m1)<f(m2))hi=m2;else lo=m1}const qb=(lo+hi)/2;
  const ymax=Math.max(1e-9,Math.min(Math.max(...tot),tot[bi]*2.4)),W=900,H=560,X0=90,Y0=930;
  const sx=q=>(q-a)/(b-a)*W,sy=v=>H-clamp(v/ymax,0,1.05)*H;
  const path=arr=>arr.map((v,i)=>(i?'L':'M')+sx(xs[i]).toFixed(1)+' '+sy(v).toFixed(1)).join(' ');
  const svg=mk('div','chart');svg.style.cssText=`left:${X0}px;top:${Y0}px;width:${W}px;height:${H+90}px`;
  if(LAND){const [cx,cy]=om(X0,Y0);svg.style.left=cx+'px';svg.style.top=cy+'px';svg.style.transformOrigin='0 0';svg.style.transform=`scale(${OS})`}
  const cols=['#0A5FC4','#E5303E','#191F28'];
  svg.innerHTML=`<svg width="${W}" height="${H+90}" viewBox="0 -30 ${W} ${H+90}" overflow="visible"><line x1="0" y1="${H}" x2="${W}" y2="${H}" stroke="#B0B8C1" stroke-width="3"/><line x1="0" y1="0" x2="0" y2="${H}" stroke="#B0B8C1" stroke-width="3"/>`+
   [Y[0],Y[1],tot].map((arr,i)=>`<path class="ln" d="${path(arr)}" pathLength="1" fill="none" stroke="${cols[i]}" stroke-width="${i==2?9:7}" stroke-linecap="round" stroke-dasharray="1" stroke-dashoffset="1"/>`).join('')+
   `<line class="scan" x1="0" y1="0" x2="0" y2="${H}" stroke="#191F28" stroke-width="2" stroke-dasharray="8 8" opacity="0"/>`+[0,1,2].map(i=>`<circle class="dot" r="13" fill="${cols[i]}" opacity="0"/>`).join('')+
   `<text x="${W}" y="${H+42}" text-anchor="end" font-size="26" font-weight="700" fill="#8B95A1">${esc(x)} →</text></svg>`;
  el(svg,[[t,0,0,1,0],[t+.4,0,0,1,1],[t+12.6,0,0,1,1],[t+13,0,0,1,0]],'raw');
  const lg=mk('div','legend');lg.innerHTML=L.map((l,i)=>`<span style="color:${cols[i]}">● ${esc(l.label)}</span>`).join('')+`<span style="color:${cols[2]}">● 합계</span>`;
  el(lg,[[t+.2,540,905,1,0],[t+.6,540,905,1,1],[t+12.6,540,905,1,1],[t+13,540,905,1,0]],'txt');
  const ro=mk('div','readout');el(ro,[[t+4.2,540,1650,1,0],[t+4.6,540,1630,1,1],[t+12.6,540,1630,1,1],[t+13,540,1630,1,0]],'txt');
  EL.push({mode:'fn',draw(tt){[...svg.querySelectorAll('.ln')].forEach((p,i)=>p.style.strokeDashoffset=1-ease(clamp((tt-t-.6-i*1.1)/1.3)));
    const dots=svg.querySelectorAll('.dot'),scan=svg.querySelector('.scan'),k=clamp((tt-t-4.4)/5.2);
    if(k<=0){scan.setAttribute('opacity',0);dots.forEach(d=>d.setAttribute('opacity',0));ro.textContent='';return}
    const q=k<.55?a+(b-a)*ease(k/.55):b+(qb-b)*ease((k-.55)/.45),vs=L.map(l=>evalExpr(l.expr,{...V,[x]:q})),sum=vs[0]+vs[1];
    scan.setAttribute('x1',sx(q));scan.setAttribute('x2',sx(q));scan.setAttribute('opacity',1);
    [...vs,sum].forEach((v,i)=>{dots[i].setAttribute('cx',sx(q));dots[i].setAttribute('cy',sy(v));dots[i].setAttribute('opacity',1)});
    ro.innerHTML=`${esc(x)} = <b>${fmt(q)}</b> · `+vs.map((v,i)=>`<span style="color:${cols[i]}">${fmt(v)}</span>`).join(' + ')+` = <b>${fmt(sum)}</b>`+(k>=1?`<div class="best">합계가 가장 작은 곳: ${esc(x)} ≈ ${fmt(qb)}</div>`:'')}});
  cap(s.say,t+.4,t+12.6);return 13.2},
 derive(s,t){const lines=(s.lines||[]).slice(0,4).map(String);const te=t+lines.length*1.5;
  lines.forEach((ln,i)=>{const d=mk('div','dline'+(i==lines.length-1?' last':''));d.textContent=ln;el(d,[[t+.4+i*1.5,540,950+i*125+24,1,0],[t+.85+i*1.5,540,950+i*125,1,1],[te+3.6,540,950+i*125,1,1],[te+4,540,950+i*125,1,0]],'txt')});
  const fp=s.from&&s.from.p;
  if(fp){const ws=ids(fp,s.from.ids),b=box(ws,8);page(fp,t);hl(fp,ws,te,te+3.4);lift(fp,b,te+.4,[400,1530,fitW(fp,b,600,190)],te+3.6);text('ok',esc(s.ok||'교재 공식과 같아요')+' ✓',860,1530,te+1.4,te+3.6)}
  cap(s.say,t+.4,te+3.6);return lines.length*1.5+4.2},
 // 교재 식 한 줄을 들어 올려 조각마다 뜻을 풀어 준다
 explain(s,t){page(s.p,t);const ws=ids(s.p,s.ids),b=box(ws,8),z=zoomFor(s.p,b,2.2),k=px(s.p);
  const parts=(s.parts||[]).slice(0,3);if(!parts.length)throw new Error('조각 없음');
  camHold(t);camTo(t+.8,s.p,b,z);camHold(t+2);camHome(t+2.7);
  hl(s.p,ws,t+.9,t+2.4);
  const sc=fitW(s.p,b,960,260),D=2.6,tEnd=t+2.9+parts.length*D+(s.expr?2.6:0.6);
  const o=lift(s.p,b,t+1.7,[540,1080,sc],tEnd);
  parts.forEach((pt,i)=>{const pw=ids(s.p,pt.ids),pb=box(pw,4),ti=t+2.9+i*D;
   const r=hlRect(o.e,(pb.x-b.x)*k,(pb.y-b.y)*k,pb.w*k,pb.h*k,ti,ti+D-.35,'mark');
   const c=mk('div','part');c.innerHTML=`<span class="pn">${i+1}</span><span class="pt"></span>`;c.querySelector('.pt').textContent=pt.say||'';
   el(c,[[ti-.01,540,1390,1,0],[ti+.4,540,1370,1,1],[ti+D-.4,540,1370,1,1],[ti+D-.05,540,1370,1,0]],'txt')});
  if(s.expr){const v=evalExpr(s.expr,V);if(s.as){if(!NAME.test(s.as))throw new Error('as 이름');V[s.as]=v}
   const tr=t+2.9+parts.length*D;text('res',`계산하면 <b>${esc(fmt(v))}</b>`,540,1380,tr,tEnd)}
  cap(s.say,t+1.2,tEnd);return tEnd-t+.5},
 // 긴 문장(지문·조문·정의) 한 덩어리를 들어 올려, 조각마다 쉬운 말로 다시 쓴다. 다시 쓴 줄은 쌓여서 끝에 한눈에 보인다
 rewrite(s,t){page(s.p,t);const ws=ids(s.p,s.ids),b=box(ws,8),z=zoomFor(s.p,b,2),k=px(s.p);
  const lines=(s.lines||[]).slice(0,4);if(!lines.length)throw new Error('줄 없음');
  camHold(t);camTo(t+.8,s.p,b,z);camHold(t+2);camHome(t+2.7);hl(s.p,ws,t+.9,t+2.4);
  const D=2.5,many=lines.length>3,sc=fitW(s.p,b,980,many?250:290),tl=t+2.9+lines.length*D,tEnd=tl+(s.sum?2.6:1.2);
  const ch=b.h*k*sc,o=lift(s.p,b,t+1.7,[540,900+ch/2+10,sc],tEnd),gap=many?140:160,y0=900+ch+80;
  lines.forEach((ln,i)=>{const pw=ids(s.p,ln.ids),pb=box(pw,3),ti=t+2.9+i*D,y=y0+i*gap;
   hlRect(o.e,(pb.x-b.x)*k,(pb.y-b.y)*k,pb.w*k,pb.h*k,ti,tEnd-.3,'mark');
   const bd=mk('div','mkn',o.e);bd.textContent=String(i+1);bd.style.left=((pb.x-b.x)*k-14)+'px';bd.style.top=((pb.y-b.y)*k-18)+'px';el(bd,[[ti,0,0,1,0],[ti+.3,0,0,1,1],[tEnd-.3,0,0,1,1],[tEnd,0,0,1,0]],'raw');
   const r=mk('div','rw');r.innerHTML='<span class="pn">'+(i+1)+'</span><span class="pt"></span>';r.querySelector('.pt').innerHTML=rich(ln.plain||'');
   el(r,[[ti+.25,540,y+24,1,0],[ti+.7,540,y,1,1],[tEnd,540,y,1,1],[tEnd+.35,540,y,1,0]],'txt')});
  if(s.sum)text('sum',rich(s.sum),540,y0+lines.length*gap+30,tl,tEnd,960);
  cap(s.say,t+1.2,tEnd);return tEnd-t+.5},
 // 구조 펼치기 (법 조문의 항·호, 도식의 칸, 분류표): 머리를 들어 올리고, 가지마다 카메라가 그 자리로 가서 칠한 뒤 가지 칸으로 떼어 온다
 tree(s,t){page(s.p,t);const rw=ids(s.p,s.root),rb=box(rw,8);
  const nodes=(s.nodes||[]).slice(0,4);if(nodes.length<2)throw new Error('가지 2개 이상');
  camHold(t);camTo(t+.8,s.p,rb,zoomFor(s.p,rb,2));hl(s.p,rw,t+.9,t+2);
  const D=2.9,t0=t+2.2,tEnd=t0+nodes.length*D+1.8,many=nodes.length>3,gap=many?160:190,y0=1185,ch=many?140:165;
  lift(s.p,rb,t+1.5,[540,975,fitW(s.p,rb,940,110)],tEnd);
  if(s.rootLabel)text('lbl',esc(String(s.rootLabel).slice(0,16)),540,905,t+1.9,tEnd);
  const tr=mk('div','trunk');el(tr,[[t0-.01,0,0,1,0],[t0+.2,0,0,1,1],[tEnd,0,0,1,1],[tEnd+.3,0,0,1,0]],'raw');
  tr.style.cssText=`left:66px;top:1035px;width:6px;height:${(nodes.length-1)*gap+y0-1035}px`;
  nodes.forEach((nd,i)=>{const nw=ids(s.p,nd.ids),nb=box(nw,5),ti=t0+i*D,y=y0+i*gap;
   camTo(ti,s.p,nb,zoomFor(s.p,nb,1.9));camHold(ti+D-.5);hl(s.p,nw,ti+.2,ti+D-.3);
   const card=mk('div','tcard');card.style.height=ch+'px';card.innerHTML='<span class="tb">'+esc(String(nd.label||'').slice(0,10))+'</span>';el(card,[[ti+.3,575,y,1,0],[ti+.7,575,y,1,1],[tEnd,575,y,1,1],[tEnd+.35,575,y,1,0]],'txt');
   lift(s.p,nb,ti+.5,[750,y,fitW(s.p,nb,540,ch-24)],tEnd);
   cap(nd.say,ti+.4,ti+D-.15)});
  camHome(tEnd-1.6);cap(s.say,tEnd-1.4,tEnd);return tEnd-t+.5},
 quiz(s,t){let hint=null;
  if(s.hint&&s.hint.p!=null&&P[s.hint.p]){const hp=s.hint.p,hw=ids(hp,s.hint.ids),hb=box(hw,8);page(hp,t);
   el(DIM,[[t,0,0,1,0],[t+.5,0,0,1,1],[t+30,0,0,1,1]],'raw');
   // 힌트는 퀴즈 칸의 "힌트 보기"를 눌러야 보인다 (12/3 사용자: 바로 보이면 답을 알려 주는 셈)
   const ht=text('hint','힌트!',540,250,t+.3,t+30);
   hint=lift(hp,hb,t+.2,[540,500,fitW(hp,hb,900,330)],t+30);[ht.e,hint.e].forEach(e=>e.classList.add('hintgate'))}
  const q=mk('div','quiz');
  const hbtn=hint?mk('button','hbtn',q):null;if(hbtn){hbtn.type='button';hbtn.textContent='힌트 보기';hbtn.onclick=e=>{e.stopPropagation();LAY.querySelectorAll('.hintgate').forEach(x=>x.classList.add('on'));hbtn.style.display='none'}}
  const h=mk('h3','',q);h.textContent=s.q||'';const row=mk('div','ch',q);
  const bs=(s.choices||[]).slice(0,4).map((c,i)=>{const bt=mk('button','',row);bt.type='button';bt.innerHTML=`<span class="n">${i+1}</span><span class="tx"></span><em></em>`;bt.querySelector('.tx').textContent=c;return bt});
  const wt=mk('p','wait',q);wt.textContent='보기를 누르면 이어서 재생돼요';const why=mk('div','why',q);why.textContent=s.why||'';const ans=+s.answer;if(!(ans>=0&&ans<bs.length))throw new Error('정답 번호');
  const t1=t+(hint?1.2:0);
  const G={t:t1+.6,picked:-1,ans,q:s.q||''};GATES.push(G);
  bs.forEach((bt,i)=>bt.onclick=e=>{e.stopPropagation();if(G.picked>=0)return;G.picked=i;onAnswer&&onAnswer(i===ans,G)});
  EL.push({mode:'fn',reset(){G.picked=-1;if(hbtn){hbtn.style.display='';LAY.querySelectorAll('.hintgate').forEach(x=>x.classList.remove('on'))}},draw(tt){if(tt<t1)G.picked=-1;const o=clamp((tt-t1)/.4);q.style.opacity=o;q.style.transform=`translateY(${(1-o)*30}px)`+(LAND?` scale(${OS})`:'');q.style.pointerEvents=o>.5?'auto':'none';
   const rv=G.picked>=0;bs.forEach((bt,i)=>{bt.className=rv?(i===ans?'ok':i===G.picked?'no':'rest'):'';const em=bt.querySelector('em');em.textContent=rv?(i===ans?(i===G.picked?'정답':'정답'):i===G.picked?'내 답':''):''});
   q.classList.toggle('done',rv);why.style.opacity=rv?1:0}});
  q.style.top='940px';if(LAND){const [qx,qy]=om(56,940);q.style.left=qx+'px';q.style.top=qy+'px';q.style.transformOrigin='0 0'}return (hint?1.2:0)+9}
};

const LOG=[];
function build(pages,script){P=pages;DIM.style.opacity=0;
 EL=[];CAM=[[0,0,0,1]];PG={};cur=null;V={};GATES=[];LOG.length=0;LAY.innerHTML='';PIN.innerHTML='';
 for(const p in P){const d=mk('div','pg',PIN);d.style.height=ph(p)+'px';const im=mk('img','',d);im.src=P[p].img;im.alt='원문 p.'+p;im.style.height=ph(p)+'px';PG[p]={e:d,K:[[0,0,0,1,0]]}}
 const head=mk('div','ttl');head.textContent=String(script&&script.title||'').slice(0,30);el(head,[[0,540,96,1,0],[.4,540,96,1,1]],'txt');
 let t=.2;const first=(script.scenes||[]).find(s=>s&&P[s.p]);page(first?first.p:+Object.keys(P)[0],0);
 for(const s of (script.scenes||[]).slice(0,14)){const f=s&&SC.hasOwnProperty(s.type)&&SC[s.type];if(!f){LOG.push(`"${s&&s.type}" 장면은 모르는 종류라 뺐어요`);continue}
  const snap=[EL.length,CAM.length,cur,JSON.stringify(V),LAY.childElementCount,{...Object.fromEntries(Object.entries(PG).map(([k,v])=>[k,v.K.length]))}];
  try{t+=f(s,t)}catch(e){EL.length=snap[0];CAM.length=snap[1];cur=snap[2];V=JSON.parse(snap[3]);for(const k in PG)PG[k].K.length=snap[5][k];LOG.push(`${s.type} 장면을 뺐어요: ${e.message}`)}}
 for(const p in PG)el(PG[p].e,PG[p].K,'op');
 T=t+.6;return {log:LOG.slice(),T}}

function draw(t){const c=camAt(t);PIN.style.transform=`translate(${c.tx}px,${c.ty}px) scale(${c.s})`;
 for(const o of EL){if(o.mode==='fn'){o.draw(t);continue}
  const r=kf(o.K,t),[x,y,s,a]=r;
  if(o.mode==='op'||o.mode==='raw'){o.e.style.opacity=a;continue}
  if(o.mode==='hl'){o.e.style.transform=`scaleX(${x})`;o.e.style.opacity=a;continue}
  if(o.mode==='txt'){o.e.style.opacity=a;o.e.style.transform=`translate(${x}px,${y}px) translate(-50%,-50%)`+(s!==1?` scale(${s})`:'');continue}
  let yy=y;if(r.length>5){const e=r[4],A=r[5],B=r[6],dist=Math.hypot(B[1]-A[1],B[2]-A[2]);yy-=Math.min(90,dist*.14)*Math.sin(Math.PI*e)}
  o.e.style.opacity=a;o.e.style.transform=`translate(${x-o.w/2}px,${yy-o.h/2}px) scale(${s})`;o.e.classList.toggle('up',t>o.t0+.05&&a>0)}
 if(LAND){let dm=0;for(const o of EL){if(o.e===DIM)dm=Math.max(dm,kf(o.K,t)[3]);else if(o.mode==='fly'){const a=kf(o.K,t)[3];dm=Math.max(dm,a*clamp((t-o.t0)/.6))}else if(o.mode==='raw'&&o.e!==DIM&&o.e.classList.contains('chart'))dm=Math.max(dm,+o.e.style.opacity||0)}DIM.style.opacity=String(dm)}}
function clear(){EL=[];GATES=[];LAY.innerHTML='';PIN.innerHTML='';DIM.style.opacity=0;T=1}
/** from에서 to로 갈 때 걸리는, 아직 답하지 않은 퀴즈 (그 자리에서 멈춘다) */
function gate(from,to){for(const g of GATES)if(g.picked<0&&g.t>from-1e-6&&g.t<=to)return g;return null}
return {build,draw,clear,gate,get gates(){return GATES},get T(){return T},reset(){EL.forEach(o=>o.reset&&o.reset())},evalExpr};
}
