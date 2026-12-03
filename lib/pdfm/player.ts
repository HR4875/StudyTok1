// @ts-nocheck
// 원본 PDF 쪽 그림 + 대본(JSON) → 시간축. 움직임은 전부 여기서 정한다. (1202_C player.js를 거의 그대로 옮김)
// 바뀐 점: 화면 요소를 인자로 받는다 · 퀴즈는 답을 고를 때까지 멈춰 기다린다(gate) · 오답 표시는 디자인 A안
//         (빨간 테두리, 빨간 원에 흰 번호, 줄 끝 '내 답'/'정답', 안 고른 보기는 진한 글자).
// 1라운드 레드팀 반영: 줄 단위 들어 올리기(liftLines) · vars key · 퀴즈 가림판/보기 섞기 · 자막 시점 · 빌드 검사기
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
const UNIT=/^(%|원|만\s?원|백만\s?원|억\s?원|kN(\/m²?)?|kN\/m2|m²?|㎡|kg|회|개|명|년|개월|점|배)$/;
// vars 기호 → 식에 쓰는 ASCII 이름 (Q̄→Qbar, ΔQ→dQ, α→alpha). 기호(sym)는 화면에만 쓴다
const GREEK={α:'alpha',β:'beta',γ:'gamma',δ:'delta',ε:'eps',ϵ:'eps',ζ:'zeta',η:'eta',θ:'theta',κ:'kappa',λ:'lambda',μ:'mu',ν:'nu',ξ:'xi',π:'pi',ρ:'rho',σ:'sigma',ς:'sigma',τ:'tau',φ:'phi',ϕ:'phi',χ:'chi',ψ:'psi',ω:'omega',Γ:'Gamma',Δ:'d',Θ:'Theta',Λ:'Lambda',Ξ:'Xi',Π:'Pi',Σ:'Sigma',Φ:'Phi',Ψ:'Psi',Ω:'Omega'};
const MARK={'̄':'bar','̅':'bar','̂':'hat','̃':'tilde','̇':'dot'};
function keyOf(sym){let suf='';const s=String(sym||'').normalize('NFKD').replace(/[̀-ͯ]/g,m=>{suf=suf||MARK[m]||'';return ''});
 return (s.replace(/[^\x00-\x7f]/g,c=>GREEK[c]||'').replace(/[^A-Za-z0-9_]/g,'').replace(/^(\d)/,'_$1')+suf).slice(0,12)}
const bare=s=>String(s||'').normalize('NFKD').replace(/[̀-ͯ\s]/g,'');
// 글자 비교용 (퀴즈 힌트 가림판·검사기)
const nrm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s,'"“”‘’()\[\]{}<>!?·:;~…「」『』]/g,'').replace(/\.+$/,'');
const stem=s=>s.replace(/(이라고|이라는|이므로|이어서|이다|이며|이고|하다|한다|된다|에서|으로|에게|라고|은|는|이|가|을|를|의|에|로|와|과|도|만)$/,'');
const keyToks=s=>String(s||'').normalize('NFKC').split(/[\s,·()\[\]'"“”‘’!?/]+/).map(x=>stem(nrm(x))).filter(x=>x.length>=2);
const bigr=s=>{const z=nrm(s),o=new Set();for(let i=0;i+1<z.length;i++)o.add(z.slice(i,i+2));return o};
function seeded(str){let h=2166136261;for(const c of String(str))h=Math.imul(h^c.codePointAt(0),16777619);
 return ()=>{h=Math.imul(h^(h>>>15),2246822507)+0x6D2B79F5|0;h=Math.imul(h^(h>>>13),3266489909);h^=h>>>16;return (h>>>0)/4294967296}}
// 카드 높이 어림 (글자 폭: 한글≈1em, 영문·숫자≈0.56em, keep-all 줄바꿈 여유 12%)
const tw=(s,f)=>{let w=0;for(const c of String(s).replace(/\*\*/g,''))w+=c===' '?f*.3:c.charCodeAt(0)>0x2e80?f*.98:f*.56;return w*1.12};
const estH=(s,f,W,pad,lh)=>pad+Math.max(1,Math.ceil(tw(s,f)/W))*f*lh;
const rd=(s,a,b)=>clamp(1.4+String(s||'').length*.055,a,b);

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

// 단어 번호 → 번호 목록. 범위("12-30")는 곁글(P[p].side) 번호를 건너뛴다. 하나씩 쓴 번호는 그대로 받는다
function ixs(p,list){const W=P[p]&&P[p].words;if(!W)throw new Error('없는 쪽: '+p);const S=new Set(P[p].side||[]),out=[];
 for(const r of [].concat(list||[])){const m=String(r).trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);if(!m)throw new Error('번호 형식: '+r);const a=+m[1],b=m[2]?+m[2]:a;if(b-a>200)throw new Error('범위가 너무 큼');
  for(let k=a;k<=b;k++){if(!W[k])throw new Error(`p${p}에 ${k}번 단어 없음`);if(b>a&&S.has(k))continue;out.push(k)}}
 if(!out.length)throw new Error('번호 비어 있음');if(TRACK)for(const k of out)CV.push([p,k]);return out}
const ids=(p,list)=>ixs(p,list).map(k=>P[p].words[k]);
const medH=ws=>{const h=ws.map(w=>w[3]-w[1]).sort((a,b)=>a-b);return h[h.length>>1]||10};
// 상자: 가로 여백 pad, 세로 여백 py (기본은 글자 높이의 15%, 2pt 이하 → 이웃 줄이 끼지 않는다)
function box(ws,pad=6,py){if(py==null)py=Math.min(2,.15*medH(ws));let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const w of ws){x0=Math.min(x0,w[0]);y0=Math.min(y0,w[1]);x1=Math.max(x1,w[2]);y1=Math.max(y1,w[3])}
 return {x:x0-pad,y:y0-py,w:x1-x0+2*pad,h:y1-y0+2*py,cx:(x0+x1)/2,cy:(y0+y1)/2}}

// pdf.js가 굵은 글꼴 단어 상자를 위아래로 크게 잡는 경우(본문 10pt 줄에 23pt 상자)가 있다. 같은 줄의 보통 단어 높이에 맞춰 줄인 사본을 쓴다
function normWords(W){const o=W.map(w=>w&&w.slice()),s=o.filter(Boolean).sort((a,b)=>a[1]+a[3]-b[1]-b[3]);const md=a=>a.sort((x,y)=>x-y)[a.length>>1];
 const fl=L=>{const hm=Math.min(...L.map(w=>w[3]-w[1])),sm=L.filter(w=>w[3]-w[1]<1.3*hm);if(sm.length<2)return;const a=md(sm.map(w=>w[1])),b=md(sm.map(w=>w[3]));
  for(const w of L)if(w[3]-w[1]>1.6*hm&&/[가-힣A-Za-z]{2}/.test(w[4])){w[1]=Math.max(w[1],a-.1*hm);w[3]=Math.min(w[3],b+.1*hm)}};
 let L=[],cy=0,hm=0;for(const w of s){const c=(w[1]+w[3])/2,h=w[3]-w[1];if(L.length&&Math.abs(c-cy)<=.45*Math.min(h,hm)){L.push(w);hm=Math.min(hm,h)}else{if(L.length)fl(L);L=[w];cy=c;hm=h}}if(L.length)fl(L);return o}
let EL=[],CAM=[],PG={},T=10,cur=null,V={},GATES=[],META=[],DK=[],CV=[],TRACK=0;
function kf(K,t){if(t<=K[0][0])return K[0].slice(1);for(let i=1;i<K.length;i++){if(t<K[i][0]){const a=K[i-1],b=K[i],e=ease((t-a[0])/(b[0]-a[0]));return a.slice(1).map((v,j)=>typeof v==='number'?v+(b[j+1]-v)*e:v).concat([e,a,b])}}return K[K.length-1].slice(1)}
function camAt(t){const r=kf(CAM,t);return {tx:r[0],ty:r[1],s:r[2]}}
function camHold(t){const c=camAt(t);CAM.push([t,c.tx,c.ty,c.s])}
function camTo(t,p,b,s,y=WH/2){const k=px(p),tx=500-b.cx*k*s,ty=y-b.cy*k*s;CAM.push([t,clamp(tx,1000-1000*s,0),clamp(ty,Math.min(0,WH-ph(p)*s),0),s])}
function camHome(t){CAM.push([t,0,0,1])}
function page(p,t){if(!PG[p])throw new Error('고르지 않은 쪽: p'+p);if(cur==p)return;if(cur!==null)PG[cur].K.push([t,0,0,1,1],[t+.45,0,0,1,0]);PG[p].K.push([t,0,0,1,0],[t+.45,0,0,1,1]);cur=p}
function mk(tag,cls,parent=LAY){const e=document.createElement(tag);if(cls)e.className=cls;parent.appendChild(e);return e}
function el(e,K,mode){if(mode==='txt')K=mapTxt(K);const o={e,K,mode};EL.push(o);return o}
function onPage(p,b,t){const c=camAt(t),k=px(p);return {x:PL+c.tx+b.cx*k*c.s,y:PT+c.ty+b.cy*k*c.s,s:c.s}}
function hlRect(parent,x,y,w,h,t,t1,cls='hl',K){const d=mk('div',cls,parent);d.style.cssText=`left:${x}px;top:${y}px;width:${w}px;height:${h}px`;el(d,K||[[t,0,0,0,1],[t+.45,1,0,0,1],[t1,1,0,0,1],[t1+.4,1,0,0,0]],'hl');return d}
function hl(p,ws,t,t1){const k=px(p);for(const w of ws)hlRect(PG[p].e,w[0]*k-3,w[1]*k,(w[2]-w[0])*k+6,(w[3]-w[1])*k,t,t1)}
function crop(p,b,parent){const k=px(p),d=mk('div','crop',parent);d.style.cssText=`width:${b.w*k}px;height:${b.h*k}px;background-image:url(${P[p].img});background-size:1000px ${ph(p)}px;background-position:${-b.x*k}px ${-b.y*k}px`;return d}
function lift(p,b,t,to,end){const d=crop(p,b),st=onPage(p,b,t);let K=[[t-.001,st.x,st.y,st.s,0],[t,st.x,st.y,st.s,1],[t+.9,to[0],to[1],to[2],1]];const L=K[K.length-1];K.push([end,L[1],L[2],L[3],1],[end+.4,L[1],L[2],L[3],0]);
 if(LAND)K=K.map((k,i)=>{const [x,y]=i<2?pm(k[1],k[2]):om(k[1],k[2]);return [k[0],x,y,k[3]*(i<2?PS:OS),k[4]]});
 const o=el(d,K,'fly');o.w=b.w*px(p);o.h=b.h*px(p);o.t0=t;return o}
// ── 글자로 친 기호: 잘라 온 조각은 이웃 글자("r)"의 괄호)를 끌고 오므로, 칠 수 있는 기호는 글꼴로 다시 쓴다 ──
// 라틴·그리스 글자, 숫자, *, ′, 결합 부호(̄ 등), 위·아래 첨자(_ ^ 또는 유니코드 첨자)
const TYPE=/^[A-Za-z0-9\u0370-\u03ff\u0300-\u036f*′″'ʹ\u2070-\u209c_^{}+\-−=.,()\/]+$/;
const typeable=s=>{const z=String(s||'').normalize('NFC').replace(/\s+/g,'');return !!z&&Array.from(z).length<=8&&TYPE.test(z)&&/[A-Za-z\u0370-\u03ff]/.test(z)};
// 수식 조판: 라틴 소문자·대문자와 그리스 소문자는 기울임, 숫자·그리스 대문자는 바로, *는 위첨자, ̄ ̅는 윗줄
function symHTML(sym){const z=String(sym).normalize('NFC').replace(/\s+/g,'');let o='',i=0;const A=Array.from(z);
 const one=()=>{let c=A[i++];if(c==='{'){let q='';while(i<A.length&&A[i]!=='}')q+=A[i++];i++;return symHTML(q)}let m='',ov=false;while(i<A.length&&/[\u0300-\u036f]/.test(A[i])){const x=A[i++];if(x==='\u0304'||x==='\u0305')ov=true;else m+=x}
  let h=c==='*'?'<sup>*</sup>':/[A-Za-z\u03b1-\u03c9\u03d1\u03d5\u03f5]/.test(c)?`<i>${esc(c+m)}</i>`:esc(c+m);return ov?`<span class="ov">${h}</span>`:h};
 while(i<A.length){const c=A[i];if((c==='_'||c==='^')&&i+1<A.length){i++;const t=c==='_'?'sub':'sup';o+=`<${t}>${one()}</${t}>`}else o+=one()}return o}
// 단어 하나 안에서 기호가 차지하는 칸만 (예: "r)"에서 r). 글자 폭을 고르게 어림한다
function symBox(sw,sym){const b=box(sw,0,0),s=bare(sym).replace(/[_^{}]/g,''),T=bare(sw.map(w=>w[4]).join(''));if(sw.length!==1||!s||T===s)return b;
 const i=T.indexOf(s);if(i<0)return b;const n=Array.from(T).length,a=Array.from(T.slice(0,i)).length,m=Array.from(s).length,w=sw[0],cw=(w[2]-w[0])/n;
 return box([[w[0]+a*cw,w[1],w[0]+(a+m)*cw,w[3]]],0,0)}
const padB=(b,px_,py)=>({x:b.x-px_,y:b.y-py,w:b.w+2*px_,h:b.h+2*py,cx:b.cx,cy:b.cy});
function hlBox(p,b,t,t1){const k=px(p);hlRect(PG[p].e,b.x*k-3,b.y*k,b.w*k+6,b.h*k,t,t1)}
// 원본 자리(쪽 위, 또는 들어 올린 줄 위 from={x,y,s})에서 잘라 온 조각으로 떠올라, 날아가는 동안 글자로 바뀌어 to에 앉는다.
// 처음 0.25초는 조각 그대로 → 0.25~0.6초에 글자로 겹쳐 바뀜. 날 때만 흰 바탕·그림자, 앉으면 카드 위에 글자만 남는다
function liftTyped(p,b,t,to,end,html,{F=76,cls='tg',maxW=190,from=null}={}){const k=px(p),bw=Math.max(1,b.w*k),bh=Math.max(1,b.h*k),H0=F*1.2,sF=H0/bh,W0=bw*sF;
 const d=mk('div','tsym');d.style.width=W0+'px';d.style.height=H0+'px';
 const c=crop(p,b,d);c.style.position='absolute';c.style.left='0';c.style.top='0';c.style.transformOrigin='0 0';c.style.transform=`scale(${sF})`;
 const g=mk('div',cls,d);g.innerHTML=html;g.style.fontSize=F+'px';g.style.opacity='0';
 const gw=g.offsetWidth||tw(g.textContent,F)*.8,sE=Math.min(1,maxW/Math.max(1,gw));
 const st=from||onPage(p,b,t),fl=!from;let K=[[t-.001,st.x,st.y,st.s/sF,0],[t,st.x,st.y,st.s/sF,1],[t+.9,to[0],to[1],sE,1],[end,to[0],to[1],sE,1],[end+.4,to[0],to[1],sE,0]];
 if(LAND)K=K.map((q,i)=>{const pg=fl&&i<2,[x,y]=pg?pm(q[1],q[2]):om(q[1],q[2]);return [q[0],x,y,q[3]*(pg?PS:OS),q[4]]});
 const o=el(d,K,'fly');o.w=W0;o.h=H0;o.t0=t;o.xf={a:c,b:g,t0:t+.25,t1:t+.6,u0:t+.55,u1:t+.9};return o}
function text(cls,html,x,y,t,end,w,fi=.45){const d=mk('div',cls);d.innerHTML=html;if(w)d.style.width=w+'px';return el(d,[[t-.01,x,y+24,1,0],[t+fi,x,y,1,1],[end,x,y,1,1],[end+.35,x,y,1,0]],'txt')}
// 하단 자막: 같은 자막은 6초 넘게 그대로 두지 않는다 (길면 끝쪽 6초만)
// 폰(약 390px)에서 18px 이상이 되게 52px. 두 줄을 넘으면 44px로 줄이고, 아래 끝(1885)에 맞춰 올린다
function cap(s,t,end){if(!s)return;let f=LAND?46:52;const n=f_=>Math.max(1,Math.ceil(tw(s,f_)/(LAND?920:980)));if(n(f)>2)f=44;const h=n(f)*f*1.45;
 const o=text('cap',rich(s),540,Math.min(1800,1885-h/2),Math.max(t,end-6),end,980);o.e.style.fontSize=f+'px'}
const fitW=(p,b,W,Hmax)=>Math.min(W/(b.w*px(p)),Hmax/(b.h*px(p)));
const zoomFor=(p,b,maxS)=>Math.min(maxS,900/(b.w*px(p)),(WH-80)/(b.h*px(p)));

// 줄 단위로 들어 올리기: 단어를 줄(y)로 묶고, 줄마다 따로 잘라 위에서부터 왼쪽 맞춤으로 쌓는다.
// 폭 W를 넘는 줄은 단어 경계에서 접는다. 글자 높이는 무대 기준 minG px 이상(1080 폭 기준, 폰에서 약 16px).
// 분수·첨자처럼 위아래가 붙은 수식 줄은 한 덩어리로 둔다. 쌓은 높이가 Hmax를 넘으면 앞줄만 쓰고 LOG에 남긴다.
// 돌려주는 것: {G:[{o,b,ws,x,y,sc}], top, bottom, k} — 조각 안 칠하기(markLift)·번호 배지(wordAt)에 쓴다
function liftLines(p,ws,t,end,{top,W=980,Hmax=400,minG=44,maxG=58,cx=540,gap=12}){
 const k=px(p),mh=medH(ws),isM=s=>s.length<=4&&/^[A-Za-zͰ-Ͽ̀-ͯ\d=+\-−×÷/≈()\[\]^_.,|]+$/.test(s);
 const lines=[];for(const w of [...ws].sort((a,b)=>a[1]+a[3]-b[1]-b[3])){const cy=(w[1]+w[3])/2,L=lines[lines.length-1];if(L&&Math.abs(cy-L.cy)<=.45*mh){L.ws.push(w);L.cy+=(cy-L.cy)/L.ws.length}else lines.push({ws:[w],cy})}
 const units=[];for(const L of lines){const b=box(L.ws,0,0),m=L.ws.filter(w=>isM(w[4])).length/L.ws.length,U=units[units.length-1];
  if(U&&(b.y-U.y1<-.3*mh||b.y-U.y1<.35*mh&&(m>=.4||U.m>=.4))){U.ws.push(...L.ws);U.multi=1;U.y1=Math.max(U.y1,b.y+b.h);U.m=Math.max(U.m,m)}else units.push({ws:L.ws.slice(),y1:b.y+b.h,m,multi:0})}
 // 가로로 크게 떨어진 곳(식 번호·쪽 끝 글)에서 토막
 for(const U of units){const s=[...U.ws].sort((a,b)=>a[0]-b[0]),segs=[];let c=null,r=-1e9;for(const w of s){if(!c||w[0]-r>1.5*mh){c=[];segs.push(c)}c.push(w);r=Math.max(r,w[2])}U.segs=segs}
 const sG=.45*mh,wOf=a=>box(a).w;
 // 문단은 이어 흘린다. 새 줄로 시작: 수식 덩어리 · 번호/기호로 시작하는 줄 · 앞 줄이 짧게 끝남(문단 끝)
 const cr=Math.max(...ws.map(w=>w[2]));units.forEach((U,i)=>{const A=units[i-1],f=U.segs[0][0][4];U.brk=!A||U.multi||A.multi||/^([①-⑳•·▶■□○●◦\-–]|\(?\d{1,2}[).]|[가-하][.)])/.test(f)||Math.max(...A.ws.map(w=>w[2]))<cr-3*mh});
 const pack=sc=>{const lim=W/(k*sc),rows=[];let row=null;const nr=()=>{row={runs:[],w:0};rows.push(row)};
  for(const U of units){if(U.brk)nr();
   for(const sg of U.segs){const atoms=U.multi?[sg]:sg.map(w=>[w]);let run=null;
    for(const a of atoms){const add=run?wOf(run.concat(a))-wOf(run):wOf(a)+(row.runs.length?sG:0);
     if(row.runs.length&&row.w+add>lim){nr();run=null}
     if(!run){run=[];row.runs.push(run);row.w+=wOf(a)+(row.runs.length>1?sG:0);run.push(...a)}else{row.w+=add;run.push(...a)}}}}
  return rows.map(r=>({runs:r.runs,w:r.w*k*sc,h:Math.max(...r.runs.map(x=>box(x).h))*k*sc}))};
 const unitW=U=>U.segs.reduce((m,s)=>m+wOf(s),0)+sG*(U.segs.length-1);
 const lo=minG/(mh*k);let sc=Math.min(maxG/(mh*k),Math.max(lo,W/(k*Math.max(...units.map(unitW)))));
 for(const U of units)if(U.multi)for(const s of U.segs)sc=Math.min(sc,W/(k*wOf(s)));
 const tot=rs=>rs.reduce((m,r)=>m+r.h,0)+gap*(rs.length-1);
 let rows=pack(sc);for(let i=0;i<4&&tot(rows)>Hmax&&sc>lo+1e-6;i++){sc=Math.max(lo,Math.min(sc*.97,sc*Hmax/tot(rows)));rows=pack(sc)}
 if(tot(rows)>Hmax){let n=1;while(n<rows.length&&tot(rows.slice(0,n+1))<=Hmax)n++;LOG.push(`조각이 너무 길어요: p${p} ${rows.length}줄 중 앞 ${n}줄만 들어 올렸어요`);rows=rows.slice(0,n)}
 const bw=Math.max(...rows.map(r=>r.w)),x0=cx-bw/2,G=[];let y=top,i=0;
 for(const r of rows){let x=x0;for(const run of r.runs){const b=clipBox(p,box(run),run),w=b.w*k*sc,h=b.h*k*sc;
   const o=lift(p,b,t+Math.min(.3,i*.05),[x+w/2,y+r.h/2,sc],end);G.push({o,b,ws:run,x,y:y+r.h/2-h/2,sc});x+=w+sG*k*sc}y+=r.h+gap;i++}
 return {G,top,bottom:y-gap,k,sc}}
// 자른 상자에 다른 단어(이웃 줄·옆 단)가 걸치면 그 단어 앞에서 자른다
function clipBox(p,b,ws){const S=new Set(ws);let x0=b.x,y0=b.y,x1=b.x+b.w,y1=b.y+b.h;const r=box(ws,0,0),rx1=r.x+r.w,ry1=r.y+r.h;
 for(const w of P[p].words){if(S.has(w)||w[0]>=x1||w[2]<=x0||w[1]>=y1||w[3]<=y0)continue;
  if(w[3]<=r.y+.5)y0=Math.max(y0,w[3]);else if(w[1]>=ry1-.5)y1=Math.min(y1,w[1]);else if(w[0]>=rx1-.5)x1=Math.min(x1,w[0]-.5);else if(w[2]<=r.x+.5)x0=Math.max(x0,w[2]+.5)}
 return {x:x0,y:y0,w:x1-x0,h:y1-y0,cx:b.cx,cy:b.cy}}
function inLift(L,ws){const S=new Set(ws),r=[];for(const g of L.G){const m=g.ws.filter(w=>S.has(w));if(m.length)r.push({g,m,b:box(m,3,1)})}return r}
function markLift(L,ws,t,t1){for(const {g,b} of inLift(L,ws)){const d=hlRect(g.o.e,(b.x-g.b.x)*L.k,(b.y-g.b.y)*L.k,b.w*L.k,b.h*L.k,t,t1,'mark');d.style.boxShadow=`0 0 0 ${(3/g.sc).toFixed(2)}px #0A5FC4`;d.style.borderRadius=(4/g.sc).toFixed(2)+'px'}}
function wordAt(L,w){const h=inLift(L,[w])[0];if(!h)return null;const g=h.g;return {x:g.x+(w[0]-g.b.x)*L.k*g.sc,y:g.y+((w[1]+w[3])/2-g.b.y)*L.k*g.sc}}
// 값 바로 뒤(또는 값 끝)에 붙은 단위
function unitAfter(p,last,txt){const W=P[p].words,a=W[last],cl=s=>String(s).replace(/^[(]/,'').replace(/[,.)\]]+$/,''),same=w=>w&&Math.abs((w[1]+w[3])-(a[1]+a[3]))<(a[3]-a[1]);
 const rest=cl(String(txt).replace(/^[^0-9\-.]*-?[0-9][0-9.,]*/,'')),pre=s=>{for(let n=s.length;n>0;n--)if(UNIT.test(s.slice(0,n)))return s.slice(0,n);return ''};
 let u=pre(rest);if(u)return {unit:u,ws:[]};const b=W[last+1],c=W[last+2];if(!same(b))return null;
 if(rest){u=pre(rest+cl(b[4]))||pre(rest+' '+cl(b[4]));return u?{unit:u,ws:[b]}:null}
 if(same(c)&&UNIT.test(cl(b[4])+' '+cl(c[4])))return {unit:cl(b[4])+' '+cl(c[4]),ws:[b,c]};
 u=pre(cl(b[4]));return u?{unit:u,ws:[b]}:null}

const SC={
 // 시작: 훅은 바로(0.15s) · 오늘 볼 자리로 확대·칠하기 · 줄 단위로 들어 올리기
 intro(s,t){page(s.p,t);const ws=ids(s.p,s.focus),b=box(ws,8),z=zoomFor(s.p,b,2.4);
  let lb=String(s.label||'오늘 정복할 자리');if(/공식/.test(lb)&&!ws.some(w=>/[=＝]/.test(w[4])))lb='오늘의 핵심';
  camHold(t);camTo(t+1,s.p,b,z);camHold(t+3.4);camTo(t+4.1,s.p,b,Math.min(1.4,z));
  hl(s.p,ws,t+1.1,t+3.8);
  if(s.hook)text('hook',rich(s.hook),540,1040,t+.15,t+3.7,960,.2);
  text('lbl',esc(lb.slice(0,14)),540,1000,t+4.1,t+7.6);
  liftLines(s.p,ws,t+3.8,t+7.6,{top:1080,W:900,Hmax:520});
  return 8.2},
 vars(s,t){page(s.p,t);const W=P[s.p].words,its=[],keys=new Set();
  for(const it of (s.items||[]).slice(0,5)){const c0=CV.length;try{
   const sym=Array.from(String(it.sym||'').normalize('NFC').trim()).slice(0,6).join(''),key=String(it.key||'').trim()||keyOf(sym);
   if(!NAME.test(key))throw new Error('변수 이름(key): '+(it.key||it.sym));if(keys.has(key))throw new Error('같은 이름 '+key);
   const sw=ids(s.p,it.symIds);let vw=[],val=null,unit=String(it.unit||'').trim().slice(0,10),uIn=false;
   let vt='';if(it.valIds&&it.valIds.length){const vx=ixs(s.p,it.valIds);vw=vx.map(i=>W[i]);vt=vw.map(w=>w[4]).join('');val=it.val!=null?num(it.val):num(vt);
    const u=unitAfter(s.p,vx[vx.length-1],vt);if(u&&(!unit||bare(u.unit)===bare(unit))){unit=u.unit;uIn=true;vw=vw.concat(u.ws)}}
   else if(it.val!=null)val=num(it.val);
   // 값 조각이 깨끗한가: 숫자(통화 기호·%·단위 허용)만 있고 그 수가 val과 같아야 잘라 온다. 아니면 글자로 친다
   let vok=true;if(vw.length){const z=bare(vt),m=z.match(/^[$₩€£]?-?[\d,]*\.?\d+(.*)$/);let nv=NaN;try{nv=num(vt)}catch(e){}
    vok=!!m&&(!m[1]||m[1]==='%'||UNIT.test(m[1]))&&Math.abs(nv-val)<=1e-9*Math.max(1,Math.abs(val))}
   keys.add(key);its.push({it,sym,key,sw,vw,val,unit,uIn,vok,ty:typeable(sym),same:bare(sw.map(w=>w[4]).join(''))===bare(sym)})}catch(e){CV.length=c0;LOG.push(`vars 재료 "${it&&it.sym}"만 뺐어요: ${e.message}`)}}
  if(!its.length)throw new Error('재료 없음');const t0=t+.9,end=t0+its.length*1.7+1.6,ab=box(its.flatMap(x=>x.sw.concat(x.vw)),8);
  camHold(t);camTo(t+.7,s.p,ab,Math.max(1,zoomFor(s.p,ab,1.4)));
  its.forEach((x,n)=>{const ti=t0+n*1.7,y=990+n*165;if(x.val!=null){V[x.key]=x.val;if(NAME.test(x.sym)&&!(x.sym in V))V[x.sym]=x.val}
   // 칠 수 있는 기호: 원본 식 속 그 글자 자리만 칠하고, 거기서 글자로 바뀌며 카드로 날아간다
   const sb=x.ty?symBox(x.sw,x.sym):null;if(sb)hlBox(s.p,sb,ti,ti+1.2);else hl(s.p,x.sw,ti,ti+1.2);if(x.vw.length)hl(s.p,x.vw,ti,ti+1.2);
   const card=mk('div','vcard');el(card,[[ti+.3,540,y,1,0],[ti+.7,540,y,1,1],[end,540,y,1,1],[end+.4,540,y,1,0]],'txt');
   const nm=mk('div','vname',card);nm.textContent=(x.it.name||'')+(x.unit&&!x.uIn?` (${x.unit})`:'');if(tw(nm.textContent,46)>2*500)nm.style.fontSize='38px';
   // 잘라 온 기호 글자가 sym과 다르면("r)" ≠ "r") 원본을 자르지 않고 기호를 글자로 쓴다
   if(sb)liftTyped(s.p,clipBox(s.p,padB(sb,1.5,1.5),x.sw),ti,[160,y],end,symHTML(x.sym),{F:80,maxW:200});
   else if(x.same)lift(s.p,box(x.sw,3,1.5),ti,[150,y,fitW(s.p,box(x.sw,3,1.5),110,96)],end);else text('vsym',esc(x.sym),150,y,ti+.3,end);
   if(x.vw.length&&x.vok){const vb=box(x.vw,3,1.5);lift(s.p,vb,ti+.35,[915,y,fitW(s.p,vb,250,64)],end)}
   else if(x.vw.length)liftTyped(s.p,clipBox(s.p,box(x.vw,3,1.5),x.vw),ti+.35,[915,y],end,esc(fmt(x.val))+(x.unit?` <i>${esc(x.unit)}</i>`:''),{F:52,cls:'tg tv',maxW:250});
   else if(x.val!=null)text('vval',esc(fmt(x.val))+(x.unit?` <i>${esc(x.unit)}</i>`:''),915,y,ti+.4,end)});
  cap(s.say,t0+(its.length-1)*1.7+.6,end);return .9+its.length*1.7+2},
 // 선 그래프. mark: "min"(기본: 두 선의 합이 가장 작은 곳) · "zero"(선 1이 0이 되는 곳, 선 1개도 됨) · "cross"(두 선이 같아지는 곳). 0점·교점은 이분법
 tradeoff(s,t){const x=s.x||'Q';if(!NAME.test(x))throw new Error('x 이름');const md=s.mark==='zero'||s.mark==='cross'?s.mark:'min';
  const [a,b]=(s.range||[]).map(Number);if(!(isFinite(a)&&isFinite(b)&&b>a&&(md!=='min'||a>0)))throw new Error('range');
  const L=(s.lines||[]).slice(0,2);if(L.length<(md==='zero'?1:2))throw new Error(md==='zero'?'선 1개 이상 필요':'선 2개 필요');
  const N=120,xs=[...Array(N+1)].map((_,i)=>a+(b-a)*i/N),ev=(l,q)=>evalExpr(l.expr,{...V,[x]:q});
  const Y=L.map(l=>xs.map(q=>ev(l,q))),tot=md==='min'?xs.map((_,i)=>Y[0][i]+Y[1][i]):null,S=tot?[Y[0],Y[1],tot]:Y;let qb,ylo=0,yhi;
  if(md==='min'){let bi=0;tot.forEach((v,i)=>{if(v<tot[bi])bi=i});let lo=xs[Math.max(0,bi-1)],hi=xs[Math.min(N,bi+1)];
   const f=q=>ev(L[0],q)+ev(L[1],q);for(let k=0;k<60;k++){const m1=lo+(hi-lo)/3,m2=hi-(hi-lo)/3;if(f(m1)<f(m2))hi=m2;else lo=m1}qb=(lo+hi)/2;
   yhi=Math.max(1e-9,Math.min(Math.max(...tot),tot[bi]*2.4))}
  else{const g=md==='zero'?q=>ev(L[0],q):q=>ev(L[0],q)-ev(L[1],q),G=xs.map(g),i=G.findIndex((v,j)=>j<N&&v*G[j+1]<=0);
   if(i<0)throw new Error(md==='zero'?'범위 안에서 0이 되는 곳이 없음':'범위 안에서 두 선이 만나지 않음');
   let lo=xs[i],hi=G[i]===0?xs[i]:xs[i+1];for(let k=0;k<60&&hi>lo;k++){const m=(lo+hi)/2;if(g(lo)*g(m)<=0)hi=m;else lo=m}qb=(lo+hi)/2;
   const all=S.flat();ylo=Math.min(0,...all);yhi=Math.max(0,...all);const pd=(yhi-ylo||1)*.06;if(ylo<0)ylo-=pd;yhi+=pd}
  const W=900,H=560,X0=90,Y0=930,sx=q=>(q-a)/(b-a)*W,sy=v=>H-clamp((v-ylo)/(yhi-ylo),-.05,1.05)*H,y0=ylo<0?sy(0):H;
  const xu=String(s.xunit||'').trim().slice(0,4),fx=q=>xu==='%'&&Math.abs(b)<=1.5?fmt(q*100)+'%':fmt(q)+(xu==='%'?'%':xu?' '+xu:'');
  const path=arr=>arr.map((v,i)=>(i?'L':'M')+sx(xs[i]).toFixed(1)+' '+sy(v).toFixed(1)).join(' ');
  const svg=mk('div','chart');svg.style.cssText=`left:${X0}px;top:${Y0}px;width:${W}px;height:${H+90}px`;
  if(LAND){const [cx,cy]=om(X0,Y0);svg.style.left=cx+'px';svg.style.top=cy+'px';svg.style.transformOrigin='0 0';svg.style.transform=`scale(${OS})`}
  const cols=['#0A5FC4','#E5303E','#191F28'],tx=(X,a_,s_)=>`<text x="${X}" y="${H+48}" text-anchor="${a_}" font-size="36" font-weight="700" fill="#8B95A1">${s_}</text>`;
  svg.innerHTML=`<svg width="${W}" height="${H+90}" viewBox="0 -30 ${W} ${H+90}" overflow="visible"><line x1="0" y1="${y0}" x2="${W}" y2="${y0}" stroke="#B0B8C1" stroke-width="3"/><line x1="0" y1="0" x2="0" y2="${H}" stroke="#B0B8C1" stroke-width="3"/>`+
   (ylo<0?`<text x="-12" y="${y0+12}" text-anchor="end" font-size="36" font-weight="700" fill="#8B95A1">0</text>`:'')+
   S.map((arr,i)=>`<path class="ln" d="${path(arr)}" pathLength="1" fill="none" stroke="${cols[i]}" stroke-width="${i==2?9:7}" stroke-linecap="round" stroke-dasharray="1" stroke-dashoffset="1"/>`).join('')+
   `<line class="scan" x1="0" y1="0" x2="0" y2="${H}" stroke="#191F28" stroke-width="2" stroke-dasharray="8 8" opacity="0"/>`+S.map((_,i)=>`<circle class="dot" r="13" fill="${cols[i]}" opacity="0"/>`).join('')+
   (md!=='min'?`<circle class="hit" r="26" fill="none" stroke="#191F28" stroke-width="5" opacity="0"/>`:'')+
   (md==='min'?`<text x="${W+10}" y="${y0+12}" text-anchor="start" font-size="36" font-weight="700" fill="#8B95A1">${esc(x)}</text>`:tx(0,'start',esc(fx(a)))+tx(W/2,'middle',`${esc(x)} →`)+tx(W,'end',esc(fx(b))))+`</svg>`;
  el(svg,[[t,0,0,1,0],[t+.4,0,0,1,1],[t+12.6,0,0,1,1],[t+13,0,0,1,0]],'raw');
  const lg=mk('div','legend');lg.innerHTML=L.map((l,i)=>`<span style="color:${cols[i]}">● ${esc(l.label||'')}</span>`).join('')+(tot?`<span style="color:${cols[2]}">● 합계</span>`:'');
  {const lw=tw(lg.textContent,40)/1.12+36*(L.length+(tot?1:0)-1);if(lw>1000)lg.style.fontSize=Math.max(26,Math.floor(40*1000/lw))+'px'}
  el(lg,[[t+.2,540,905,1,0],[t+.6,540,905,1,1],[t+12.6,540,905,1,1],[t+13,540,905,1,0]],'txt');
  const ro=mk('div','readout'),ry=LAND?1610:1645;el(ro,[[t+4.2,540,ry+20,1,0],[t+4.6,540,ry,1,1],[t+12.6,540,ry,1,1],[t+13,540,ry,1,0]],'txt');
  // 읽기 줄은 한 줄에 들어가게 글자 크기를 정한다 (가장 긴 경우: 범위 끝 값으로 어림)
  {const vs=L.map(l=>ev(l,b)),w=tw(`${x} = ${fx(b)} · `+(tot?vs.map(fmt).join(' + ')+' = '+fmt(vs[0]+vs[1]):vs.map((v,i)=>`${L[i].label||''} ${fmt(v)}`).join(' · ')),44)/1.12;
   if(w>980)ro.style.fontSize=Math.max(30,Math.floor(44*980/w))+'px'}
  const best=md==='min'?'합계가 가장 작은 곳':md==='zero'?`${esc(L[0].label||'선')} = 0인 곳`:'두 선이 같아지는 곳';
  EL.push({mode:'fn',draw(tt){[...svg.querySelectorAll('.ln')].forEach((p,i)=>p.style.strokeDashoffset=1-ease(clamp((tt-t-.6-i*1.1)/1.3)));
    const dots=svg.querySelectorAll('.dot'),scan=svg.querySelector('.scan'),hit=svg.querySelector('.hit'),k=clamp((tt-t-4.4)/5.2);
    if(hit)hit.setAttribute('opacity',k>=1?1:0);
    if(k<=0){scan.setAttribute('opacity',0);dots.forEach(d=>d.setAttribute('opacity',0));ro.textContent='';return}
    const q=k<.55?a+(b-a)*ease(k/.55):b+(qb-b)*ease((k-.55)/.45),vs=L.map(l=>ev(l,q)),pts=tot?[...vs,vs[0]+vs[1]]:vs;
    scan.setAttribute('x1',sx(q));scan.setAttribute('x2',sx(q));scan.setAttribute('opacity',1);
    pts.forEach((v,i)=>{dots[i].setAttribute('cx',sx(q));dots[i].setAttribute('cy',sy(v));dots[i].setAttribute('opacity',1)});
    if(hit){hit.setAttribute('cx',sx(qb));hit.setAttribute('cy',sy(ev(L[0],qb)))}
    ro.innerHTML=`${esc(x)} = <b>${esc(fx(q))}</b> · `+(tot?vs.map((v,i)=>`<span style="color:${cols[i]}">${fmt(v)}</span>`).join(' + ')+` = <b>${fmt(pts[2])}</b>`:vs.map((v,i)=>`<span style="color:${cols[i]}">${esc(L[i].label||'')} ${fmt(v)}</span>`).join(' · '))+
     (k>=1?`<div class="best">${best}: ${esc(x)} ≈ ${esc(fx(qb))}</div>`:'')}});
  cap(s.say,t+.4,t+12.6);return 13.2},
 derive(s,t){const lines=(s.lines||[]).slice(0,4).map(String);const te=t+lines.length*1.5;
  lines.forEach((ln,i)=>{const d=mk('div','dline'+(i==lines.length-1?' last':''));d.textContent=ln;el(d,[[t+.4+i*1.5,540,950+i*125+24,1,0],[t+.85+i*1.5,540,950+i*125,1,1],[te+3.6,540,950+i*125,1,1],[te+4,540,950+i*125,1,0]],'txt')});
  const fp=s.from&&s.from.p;
  if(fp){const ws=ids(fp,s.from.ids),b=box(ws);page(fp,t);hl(fp,ws,te,te+3.4);// ok 글자(42px) 폭만큼 오른쪽을 비우고 남은 칸에 교재 식을 둔다 (겹치지 않게)
   const okS=(s.ok||'교재 공식과 같아요')+' ✓',okF=Math.max(30,Math.min(42,Math.floor(42*520/tw(okS,42)))),ow=tw(okS,okF),lw=1000-ow-30;
   lift(fp,b,te+.4,[40+lw/2,1530,fitW(fp,b,lw,190)],te+3.6);text('ok',esc(okS),1040-ow/2,1530,te+1.4,te+3.6).e.style.fontSize=okF+'px'}
  cap(s.say,t+.4,te+3.6);return lines.length*1.5+4.2},
 // 교재 식·문장을 줄 단위로 들어 올려 조각마다 뜻을 풀어 준다. 장면 자막(say)은 결과가 나올 때부터
 explain(s,t){page(s.p,t);const ws=ids(s.p,s.ids),b=box(ws,8),z=zoomFor(s.p,b,2.2);
  // 조각이 기호 하나(3글자 이하, 예: S·Q*·h)면 그 글자가 들어 올린 줄의 제자리에서 글자로 바뀌어 카드로 날아온다
  const tokOf=pw=>{if(pw.length!==1)return '';const z=bare(pw[0][4]).replace(/^[(\[]+|[)\],.;:]+$/g,'');return Array.from(z).length<=3&&typeable(z)?z:''};
  const parts=(s.parts||[]).slice(0,3).map(pt=>{const pw=ids(s.p,pt.ids);return {pt,pw,tok:tokOf(pw)}});if(!parts.length)throw new Error('조각 없음');
  let v=null,vs='';if(s.expr){v=evalExpr(s.expr,V);if(s.as&&!NAME.test(s.as))throw new Error('as 이름');
   // 들어 올린 줄에 계산값과 1% 안으로 같은 수가 있으면 교재 수를 그대로 보여 주고 쓴다 (교재 12.24 ↔ 계산 12.25). 식에 직접 쓴 수는 후보에서 뺀다
   const lit=new Set((String(s.expr).match(/\d+(?:\.\d+)?/g)||[]).map(Number)),cand=(ws.map(w=>w[4]).join(' ').match(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g)||[]).map(z=>({z,n:+z.replace(/,/g,'')})).filter(c=>isFinite(c.n)&&!lit.has(c.n));
   let bc=null;if(v!==0)for(const c of cand){const e=Math.abs(c.n-v)/Math.abs(v);if(e<=.01&&(!bc||e<bc.e))bc={...c,e}}
   // 보여 준 대로 저장한다 (반올림한 수 = 뒤 장면이 쓰는 수)
   if(bc){vs=bc.z;v=bc.n}else{vs=fmt(v);v=+vs.replace(/,/g,'')}}
  const unit=String(s.unit||'').trim().slice(0,10),then=String(s.then||'').trim().slice(0,40);
  const cardH=Math.max(...parts.map(x=>Math.max(118,estH(x.pt.say||'',42,x.tok?710:832,60,1.45)))),thH=then?estH(then,40,960,0,1.4):0,resH=(s.expr?100:0)+(then?thH+(s.expr?24:0):0);
  camHold(t);camTo(t+.6,s.p,b,z);camHold(t+1.3);camTo(t+2,s.p,b,Math.min(1.4,z));hl(s.p,ws,t+.5,t+1.5);
  let ti=t+1.6;const T0=parts.map(x=>{const a=ti;ti+=rd(x.pt.say,2.2,3.2);return a}),tr=ti;
  const tEnd=tr+(s.expr?2.6:then||s.say?2.4:.3);
  const L=liftLines(s.p,ws,t+1,tEnd,{top:895,Hmax:Math.max(220,1720-895-40-Math.max(cardH,resH))});
  const yc=(L.bottom+40+1720)/2;
  parts.forEach(({pt,pw,tok},i)=>{const a=T0[i],e=i<parts.length-1?T0[i+1]:tr;
   markLift(L,pw,a,e-.35);hl(s.p,pw,a,e-.3);
   const h=tok?inLift(L,pw)[0]:null,sg=!!h;
   const c=mk('div','part'+(sg?' sy':''));c.innerHTML=`<span class="pn">${i+1}</span>`+(sg?'<span class="sg"></span>':'')+`<span class="pt"></span>`;c.querySelector('.pt').textContent=pt.say||'';
   if(sg){const g=h.g,sb=symBox(pw,tok),cb=clipBox(s.p,padB(sb,1,1),pw);
    liftTyped(s.p,cb,a+.15,[214,yc],e-.45,symHTML(tok),{F:72,maxW:96,from:{x:g.x+(cb.cx-g.b.x)*L.k*g.sc,y:g.y+(cb.cy-g.b.y)*L.k*g.sc,s:g.sc}})}
   el(c,[[a-.01,540,yc+20,1,0],[a+.4,540,yc,1,1],[e-.4,540,yc,1,1],[e-.05,540,yc,1,0]],'txt')});
  let ry=yc-resH/2;
  if(s.expr){if(s.as)V[s.as]=v;text('res',(s.as?`${esc(s.as)} = `:'계산하면 ')+`<b>${esc(vs)}</b>`+(unit?` <i>${esc(unit)}</i>`:''),540,ry+50,tr,tEnd);ry+=124}
  if(then)text('then',rich(then),540,ry+thH/2,tr+(s.expr?.5:0),tEnd,960);
  cap(s.say,tr,tEnd);return tEnd-t+.5},
 // 긴 문장(지문·조문·정의) 한 덩어리를 줄 단위로 들어 올려, 조각마다 쉬운 말로 다시 쓴다. 다시 쓴 줄은 쌓여서 끝에 한눈에 보인다
 rewrite(s,t){page(s.p,t);const ws=ids(s.p,s.ids),b=box(ws,8),z=zoomFor(s.p,b,2);
  const lines=(s.lines||[]).slice(0,4).map(ln=>({ln,pw:ids(s.p,ln.ids)}));if(!lines.length)throw new Error('줄 없음');
  const gp=14,hs=lines.map(x=>Math.max(96,estH(x.ln.plain||'',38,846,44,1.4))),sumH=s.sum?estH(s.sum,44,960,0,1.4):0,stackH=hs.reduce((m,h)=>m+h,0)+gp*(hs.length-1)+(sumH?sumH+28:0);
  camHold(t);camTo(t+.6,s.p,b,z);camHold(t+1.3);camTo(t+2,s.p,b,Math.min(1.4,z));hl(s.p,ws,t+.5,t+1.5);
  let ti=t+1.6;const T0=lines.map(x=>{const a=ti;ti+=rd(x.ln.plain,2,3);return a}),tl=ti,tEnd=tl+Math.max(s.sum?2.4:0,s.say?2.2:0,.6);
  const L=liftLines(s.p,ws,t+1,tEnd,{top:895,Hmax:Math.max(200,1720-895-40-stackH)});
  let y=Math.max(L.bottom+40,(L.bottom+40+1720-stackH)/2);const bd=[];
  lines.forEach(({ln,pw},i)=>{const a=T0[i];markLift(L,pw,a,tEnd-.3);hl(s.p,pw,a,tEnd-.3);
   // 번호 배지: 그 범위의 첫 단어 왼쪽. 이미 놓인 배지와 겹치면 오른쪽으로 민다
   const w0=wordAt(L,pw[0]);if(w0){let x=w0.x-20,yy=w0.y;while(bd.some(q=>Math.hypot(q[0]-x,q[1]-yy)<40))x+=44;x=Math.max(26,x);bd.push([x,yy]);
    const e=mk('div','bdg');e.textContent=String(i+1);el(e,[[a-.01,x,yy,.5,0],[a+.25,x,yy,1,1],[tEnd-.3,x,yy,1,1],[tEnd,x,yy,1,0]],'txt')}
   const r=mk('div','rw');r.innerHTML='<span class="pn">'+(i+1)+'</span><span class="pt"></span>';r.querySelector('.pt').innerHTML=rich(ln.plain||'');const yc=y+hs[i]/2;
   el(r,[[a+.2,540,yc+24,1,0],[a+.65,540,yc,1,1],[tEnd,540,yc,1,1],[tEnd+.35,540,yc,1,0]],'txt');y+=hs[i]+gp});
  if(s.sum)text('sum',rich(s.sum),540,y-gp+28+sumH/2,tl,tEnd,960);
  cap(s.say,tl,tEnd);return tEnd-t+.5},
 // 구조 펼치기 (법 조문의 항·호, 도식의 칸, 분류표): 머리를 들어 올리고, 가지마다 카메라가 그 자리로 가서 칠한 뒤 가지 칸으로 떼어 온다
 // 가지는 5개까지. 잘라 온 글자가 라벨과 같은(또는 라벨을 품은) 3단어 이하 가지는 뺀다(라벨 중복: 같은 말을 두 번 보여 줄 뿐)
 tree(s,t){page(s.p,t);const rw=ids(s.p,s.root),rb=box(rw,8),rl=box(rw);
  const nodes=[];for(const nd of (s.nodes||[]).slice(0,8)){if(nodes.length>=5)break;const nw=ids(s.p,nd.ids),lb=String(nd.label||'').slice(0,10),a=nrm(nw.map(w=>w[4]).join('')),c=nrm(lb);
   if(nw.length<=3&&c&&a.includes(c)){LOG.push(`tree 가지 "${lb}"를 뺐어요: 라벨 중복 (잘라 온 글자와 같아요)`);continue}nodes.push({nd,nw,lb})}
  if(nodes.length<2)throw new Error('가지 2개 이상');
  camHold(t);camTo(t+.8,s.p,rb,zoomFor(s.p,rb,2));hl(s.p,rw,t+.9,t+2);
  const n=nodes.length,D=2.9,t0=t+2.2,tEnd=t0+n*D+1.8,gap=n>4?132:n>3?160:190,y0=n>4?1150:1185,ch=n>4?116:n>3?140:165;
  lift(s.p,rl,t+1.5,[540,s.rootLabel?990:975,fitW(s.p,rl,940,110)],tEnd);
  if(s.rootLabel)text('lbl',esc(String(s.rootLabel).slice(0,16)),540,892,t+1.9,tEnd);
  const tr=mk('div','trunk');el(tr,[[t0-.01,0,0,1,0],[t0+.2,0,0,1,1],[tEnd,0,0,1,1],[tEnd+.3,0,0,1,0]],'raw');
  tr.style.cssText=`left:66px;top:1035px;width:6px;height:${(n-1)*gap+y0-1035}px`;
  nodes.forEach(({nd,nw,lb},i)=>{const nb=box(nw),ti=t0+i*D,y=y0+i*gap;
   camTo(ti,s.p,nb,zoomFor(s.p,nb,1.9));camHold(ti+D-.5);hl(s.p,nw,ti+.2,ti+D-.3);
   const card=mk('div','tcard');card.style.height=ch+'px';card.innerHTML='<span class="tb">'+esc(lb)+'</span>';
   {let f=44;while(f>30&&Math.ceil(tw(lb,f)/1.12/(290-36))*f*1.25+24>ch)f-=2;card.firstChild.style.fontSize=f+'px'}el(card,[[ti+.3,575,y,1,0],[ti+.7,575,y,1,1],[tEnd,575,y,1,1],[tEnd+.35,575,y,1,0]],'txt');
   lift(s.p,nb,ti+.5,[750,y,fitW(s.p,nb,540,ch-24)],tEnd);
   cap(nd.say,ti+.4,ti+D-.15)});
  camHome(tEnd-1.6);cap(s.say,tEnd-1.4,tEnd);return tEnd-t+.5},
 // 표: 표 전체를 한 덩어리로 들어 올려 폭 1000에 맞춘다. 글자가 너무 작아지면 머리행 + 단계가 가리킨 행만 쌓는다.
 // 그래도 작으면(넓은 표) 단계마다 그 칸들을 열 머리와 함께 따로 잘라 크게 보여 준다(확대 띠). 칸 열은 세로 빈 줄(열 사이 틈)로 찾는다.
 // 단계마다 칸을 칠하고 카드로 설명하며, 앞 단계 표시는 흐리게 남는다. 행 하나만 가리킨 단계는 머리행도 함께 칠한다. 카메라는 표에 머문다
 table(s,t){page(s.p,t);const p=s.p,k=px(p);
  const steps=(s.steps||[]).slice(0,5).map(st=>({st,sw:ids(p,st.ids)}));if(!steps.length)throw new Error('단계 없음');
  let all=ids(p,s.ids);const mh=medH(all),g=mh*k,rowsOf=ws=>{const R=[];for(const w of [...ws].sort((a,b)=>a[1]+a[3]-b[1]-b[3])){const cy=(w[1]+w[3])/2,r=R[R.length-1];if(r&&Math.abs(cy-r.cy)<=.45*mh){r.ws.push(w);r.cy+=(cy-r.cy)/r.ws.length}else R.push({ws:[w],cy})}R.forEach(r=>r.ws.sort((a,b)=>a[0]-b[0]));return R};
  const head=s.head&&s.head.length?ids(p,s.head):rowsOf(all)[0].ws,HS=new Set(head),keep=new Set([...head,...steps.flatMap(x=>x.sw)]);
  // 표 밑 주석·본문 문장 줄(※, ■로 시작 · '~다.'로 끝나는 말 · 칸 사이 틈 없이 5단어 넘게 이어진 줄)은 표가 아니다
  const prose=r=>r.ws.length>=5&&r.ws.every((w,i)=>!i||w[0]-r.ws[i-1][2]<.8*mh);
  const drop=rowsOf(all).filter(r=>!r.ws.some(w=>keep.has(w))&&(/^[※■]/.test(r.ws[0][4])||r.ws.some(w=>/다\.$/.test(w[4]))||prose(r)));
  if(drop.length){const D=new Set(drop.flatMap(r=>r.ws));all=all.filter(w=>!D.has(w));LOG.push(`table: 표 밖 글 ${drop.length}줄은 빼고 들어 올렸어요`)}
  all=[...new Set([...all,...keep])];const AS=new Set(all),tb=clipBox(p,box(all,8,3),all);
  // 열: 머리행 낱말 묶음이 열 하나. 몸 칸은 단어가 지나가지 않는 세로 틈으로 묶은 뒤, 겹치는(없으면 가장 가까운) 머리 열에 붙인다
  // (가운데 맞춘 머리와 왼쪽·오른쪽 맞춘 칸이 어긋나도 같은 열이 된다)
  const near=(q,c)=>Math.max(0,q[0]-c[1],c[0]-q[1]),grp=(ws,gp_)=>{const o=[];for(const w of [...ws].sort((a,b)=>a[0]-b[0])){const q=o[o.length-1];if(q&&w[0]<=q[1]+gp_)q[1]=Math.max(q[1],w[2]);else o.push([w[0],w[2]])}return o};
  const hc=grp(head,.6*mh),spans=grp(all.filter(w=>!HS.has(w)&&w[2]-w[0]<.4*tb.w),.5*mh),colOf=q=>{if(!hc.length)return spans.indexOf(q);let j=0;hc.forEach((c,n)=>{if(near(q,c)<near(q,hc[j]))j=n});return j};
  const spanOf=w=>{const c=(w[0]+w[2])/2,inn=q=>c>=q[0]-.5&&c<=q[1]+.5;if(HS.has(w)&&hc.length)return Math.max(0,hc.findIndex(inn));const q=spans.find(inn);return q?colOf(q):0};
  // 시간
  let ti=t+1.6;const T0=steps.map(x=>{const a=ti;ti+=rd(x.st.say,2.4,3.4);return a}),tl=ti,tEnd=tl+(s.sum||s.say?2.6:.6);
  const cardH=Math.max(...steps.map(x=>Math.max(118,estH(x.st.say||'',42,832,60,1.45)))),sumH=s.sum?estH(s.sum,44,960,0,1.4):0;
  // 들어 올릴 띠(행 묶음)
  let bands=[{y0:tb.y,y1:tb.y+tb.h,ws:all}],gp=0,Hmax=Math.max(260,1720-895-40-Math.max(cardH,sumH));
  const fit=()=>{const hs=bands.reduce((m,b)=>m+b.y1-b.y0,0);return Math.min(1000/(tb.w*k),(Hmax-gp*(bands.length-1))/(hs*k),62/g)};
  const zoom=Math.min(1000/(tb.w*k),62/g)*g<40;let Z=null;
  if(zoom)Hmax=Math.max(200,Hmax-30-200);
  let sc=fit();
  // 촘촘한 표: 머리행 + 단계가 가리킨 행만 (확대 띠를 쓰면 높이가 모자랄 때만)
  if(zoom?sc<.85*Math.min(1000/(tb.w*k),62/g):sc*g<34){const rg=[head,...steps.map(x=>x.sw)].map(ws=>({y0:Math.min(...ws.map(w=>w[1])),y1:Math.max(...ws.map(w=>w[3]))})).sort((a,b)=>a.y0-b.y0),M=[];
   for(const r of rg){const q=M[M.length-1];if(q&&r.y0<=q.y1+.8*mh)q.y1=Math.max(q.y1,r.y1);else M.push({...r})}
   const py=Math.min(2,.15*mh)+1;bands=M.map(r=>{const ws=all.filter(w=>{const c=(w[1]+w[3])/2;return c>=r.y0-.2*mh&&c<=r.y1+.2*mh});return {y0:Math.min(...ws.map(w=>w[1]))-py,y1:Math.max(...ws.map(w=>w[3]))+py,ws}});
   gp=bands.length>1?10:0;sc=fit();if(bands.length<rowsOf(all).length)LOG.push(`table: 표가 촘촘해서 머리행과 단계가 가리킨 줄만 들어 올렸어요 (p${p})`)}
  // 확대 띠: 단계의 칸들을 (열 머리 / 행마다 칸) 격자로 따로 잘라 크게
  if(zoom){Z=steps.map(({sw})=>{const cs=[...new Set(sw.map(spanOf))].sort((a,b)=>a-b),R=rowsOf(sw.filter(w=>!HS.has(w)));
    const hd=cs.map(c=>head.filter(w=>spanOf(w)===c)),grid=R.map(r=>cs.map(c=>r.ws.filter(w=>spanOf(w)===c)));
    const rows=[hd,...grid].filter(r=>r.some(x=>x.length)),bx=ws=>ws.length?clipBox(p,box(ws,4,2),ws):null,B=rows.map(r=>r.map(bx));
    const cw=cs.map((_,j)=>Math.max(...B.map(r=>r[j]?r[j].w:0))),rh=B.map(r=>Math.max(...r.map(b=>b?b.h:0)));
    const zs=Math.min(64/g,940/(k*cw.reduce((m,v)=>m+v,0)+14*(cs.length-1)),300/(k*rh.reduce((m,v)=>m+v,0)+8*(rows.length-1)));
    return {B,cw,rh,zs,H:rh.reduce((m,v)=>m+v*k*zs,0)+8*(rows.length-1),hdRow:hd.some(x=>x.length)}});
   const zH=Math.max(...Z.map(z=>z.H));Hmax=Math.max(200,1720-895-40-30-zH-Math.max(cardH,sumH));sc=Math.min(sc,fit())}
  camHold(t);camTo(t+.6,p,tb,zoomFor(p,tb,1.6));hl(p,all,t+.5,t+1.4);
  const G=[];let y=895;bands.forEach((bd,i)=>{const b=clipBox(p,{x:tb.x,y:bd.y0,w:tb.w,h:bd.y1-bd.y0,cx:tb.cx,cy:(bd.y0+bd.y1)/2},bd.ws);
   const w=b.w*k*sc,h=b.h*k*sc,o=lift(p,b,t+1+i*.06,[540,y+h/2,sc],tEnd);G.push({o,b,ws:bd.ws,x:540-w/2,y,sc});y+=h+gp});
  const bottom=y-gp;
  // 칸 묶음(같은 줄에서 붙어 있는 단어)마다 칠한다
  const cellsOf=ws=>rowsOf(ws).flatMap(r=>{const C=[];let c=null,rx=-1e9;for(const w of r.ws){if(!c||w[0]-rx>1.2*mh){c=[];C.push(c)}c.push(w);rx=Math.max(rx,w[2])}return C});
  const paint=(ws,K,cls)=>{const S=new Set(ws);for(const gg of G){const m=gg.ws.filter(w=>S.has(w));for(const c of cellsOf(m)){const cb=box(c,4,1.5),d=hlRect(gg.o.e,(cb.x-gg.b.x)*k,(cb.y-gg.b.y)*k,cb.w*k,cb.h*k,0,0,cls,K);
   if(cls==='mark'){d.style.boxShadow=`0 0 0 ${(3/gg.sc).toFixed(2)}px #0A5FC4`;d.style.borderRadius=(4/gg.sc).toFixed(2)+'px'}}}};
  steps.forEach(({st,sw},i)=>{const a=T0[i],nx=i<steps.length-1?T0[i+1]:tl,last=nx>=tl-1e-6;
   paint(sw,last?[[a,0,0,0,1],[a+.45,1,0,0,1],[tl,1,0,0,1],[tl+.4,1,0,0,.6],[tEnd,1,0,0,.6],[tEnd+.4,1,0,0,0]]:[[a,0,0,0,1],[a+.45,1,0,0,1],[nx,1,0,0,1],[nx+.35,1,0,0,.3],[tl,1,0,0,.3],[tl+.4,1,0,0,.6],[tEnd,1,0,0,.6],[tEnd+.4,1,0,0,0]],'mark');
   hl(p,sw,a,nx-.3);
   // 행 하나만 가리키면 머리행도 함께 (무슨 칸인지 보이게)
   if(rowsOf(sw).length===1&&!sw.some(w=>HS.has(w))){const hw=head.filter(w=>AS.has(w));paint(hw,[[a,0,0,0,1],[a+.45,1,0,0,1],[nx-.3,1,0,0,1],[nx+.05,1,0,0,0]],'hl');hl(p,hw,a,nx-.3)}
   let yc=(bottom+40+1720)/2;
   if(Z){const z=Z[i],tw_=z.cw.reduce((m,v)=>m+v*k*z.zs,0)+14*(z.cw.length-1);let yy=bottom+30;
    z.B.forEach((r,ri)=>{let xx=540-tw_/2;r.forEach((b,j)=>{const W_=z.cw[j]*k*z.zs,H_=z.rh[ri]*k*z.zs;
      if(b){const o=lift(p,b,a+.1+j*.04,[xx+W_/2,yy+H_/2,z.zs],nx-.45);if(!(ri===0&&z.hdRow))o.e.classList.add('tzc')}xx+=W_+14});yy+=z.rh[ri]*k*z.zs+8});
    yc=(yy+22+1720)/2}
   const c=mk('div','part');c.innerHTML=`<span class="pn">${i+1}</span><span class="pt"></span>`;c.querySelector('.pt').textContent=st.say||'';
   el(c,[[a-.01,540,yc+20,1,0],[a+.4,540,yc,1,1],[nx-.4,540,yc,1,1],[nx-.05,540,yc,1,0]],'txt')});
  if(s.sum)text('sum',rich(s.sum),540,(bottom+40+1720)/2,tl,tEnd,960);
  cap(s.say,tl,tEnd);return tEnd-t+.5},
 // 단계 따라가기 (흐름도·그림): 들어 올리지 않고 원본 그림 위에서 진행한다. 단계마다 번호 배지 + 칠하기, 앞 단계에서 화살표,
 // 아래에 지금 단계 카드. 라벨 칩이 한 줄로 쌓여 끝에는 전체 흐름이 한 줄로 남는다
 steps(s,t){page(s.p,t);const p=s.p,k=px(p),rg=ids(p,s.ids),rb=box(rg,8),z=zoomFor(p,rb,2.4);
  const st=(s.steps||[]).slice(0,6).map(x=>({x,sw:ids(p,x.ids),lb:String(x.label||'').trim().slice(0,8)}));if(st.length<2)throw new Error('단계 2개 이상');
  camHold(t);camTo(t+.6,p,rb,z);
  let ti=t+1;const T0=st.map(x=>{const a=ti;ti+=rd(x.x.say,2.6,3.6);return a}),tl=ti,tEnd=tl+2.4,pe=PG[p].e,u=1/z;
  // 라벨 칩 한 줄: 글자 크기를 줄여서라도 한 줄에 넣는다
  const chips=mk('div','schips'),tot=f=>st.reduce((m,x)=>m+tw(x.lb||'·',f)+f*1.1,0)+(st.length-1)*f*1.3,f=clamp(Math.floor(44*Math.min(1,1000/tot(44))),24,44);
  chips.style.fontSize=f+'px';chips.innerHTML=st.map((x,i)=>(i?'<i>→</i>':'')+`<span><b>${i+1}</b>${esc(x.lb||'')}</span>`).join('');
  const CH=[...chips.querySelectorAll('span')],AR=[...chips.querySelectorAll('i')];
  el(chips,[[T0[0]-.01,540,930,1,0],[T0[0]+.3,540,930,1,1],[tEnd,540,930,1,1],[tEnd+.35,540,930,1,0]],'txt');
  EL.push({mode:'fn',draw(tt){CH.forEach((c,i)=>{c.style.opacity=tt>=T0[i]?1:0;c.classList.toggle('on',tt>=T0[i]&&(tt<(T0[i+1]??tl)||tt>=tl))});AR.forEach((a,i)=>a.style.opacity=tt>=T0[i+1]?1:0)}});
  const bd=[],B=st.map(x=>{const b=box(x.sw,3,1.5);return {x:b.x*k,y:b.y*k,w:b.w*k,h:b.h*k,cx:b.cx*k,cy:b.cy*k}});
  st.forEach(({x,sw,lb},i)=>{const a=T0[i],nx=i<st.length-1?T0[i+1]:tl;
   for(const w of sw)hlRect(pe,w[0]*k-3,w[1]*k,(w[2]-w[0])*k+6,(w[3]-w[1])*k,0,0,'hl',[[a+.2,0,0,0,1],[a+.65,1,0,0,1],[nx,1,0,0,1],[nx+.35,1,0,0,.45],[tEnd,1,0,0,.45],[tEnd+.4,1,0,0,0]]);
   // 번호 배지: 그 단계 상자 왼쪽 (화면에서 50px이 되게 카메라 배율로 나눈다), 겹치면 오른쪽으로
   // 그림에 이미 같은 번호(1, ①)만 있는 단계면 배지를 또 달지 않는다
   const own=new RegExp('^[('+(i+1)+String.fromCharCode(0x2460+i)+')]+$').test(nrm(sw.map(w=>w[4]).join('')));
   let bx=Math.max(30*u,B[i].x-30*u),by=B[i].cy;while(bd.some(q=>Math.hypot(q[0]-bx,q[1]-by)<44*u))bx+=48*u;if(!own)bd.push([bx,by]);
   const e=own?null:mk('div','sbdg',pe);if(e){e.textContent=String(i+1);e.style.transform=`translate(${bx}px,${by}px) translate(-50%,-50%) scale(${u.toFixed(3)})`;
   el(e,[[a,0,0,1,0],[a+.25,0,0,1,1],[tEnd,0,0,1,1],[tEnd+.4,0,0,1,0]],'raw')}
   // 앞 단계 상자 가장자리 → 이 단계 상자 가장자리 화살표 (선이 그려진 뒤 화살촉)
   if(i){const A=B[i-1],C=B[i],dx=C.cx-A.cx,dy=C.cy-A.cy,m=6*u,ex=(P_,s_)=>Math.min((P_.w/2+m)/Math.max(1e-6,Math.abs(dx)),(P_.h/2+m)/Math.max(1e-6,Math.abs(dy))),t1=ex(A),t2=1-ex(C);
    if(t2-t1>.04){const x1=A.cx+dx*t1,y1=A.cy+dy*t1,x2=A.cx+dx*t2,y2=A.cy+dy*t2,an=Math.atan2(y2-y1,x2-x1),hs=16*u,ln=Math.hypot(x2-x1,y2-y1),xe=x2-Math.cos(an)*hs*.8,ye=y2-Math.sin(an)*hs*.8;
     const sv=document.createElementNS('http://www.w3.org/2000/svg','svg');sv.setAttribute('class','sarw');sv.setAttribute('width',1000);sv.setAttribute('height',ph(p));sv.setAttribute('overflow','visible');pe.appendChild(sv);
     const hd=[[x2,y2],[x2-Math.cos(an-.45)*hs,y2-Math.sin(an-.45)*hs],[x2-Math.cos(an+.45)*hs,y2-Math.sin(an+.45)*hs]].map(q=>q.map(v=>v.toFixed(1)).join(',')).join(' ');
     sv.innerHTML=`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${xe.toFixed(1)}" y2="${ye.toFixed(1)}" stroke="#E5303E" stroke-width="${(5*u).toFixed(2)}" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/><polygon points="${hd}" fill="#E5303E" opacity="0"/>`;
     const L_=sv.querySelector('line'),H_=sv.querySelector('polygon');
     EL.push({mode:'fn',draw(tt){const q=clamp((tt-a)/.5);L_.style.strokeDashoffset=1-ease(q);H_.setAttribute('opacity',q>=1?1:0);sv.style.opacity=tt<a||tt>tEnd+.4?0:tt>tEnd?1-(tt-tEnd)/.4:tt>nx+.35?.55:1}})}}
   // 지금 단계 카드 (가로 무대에서는 쪽을 가리지 않게 자막으로)
   if(LAND)cap((lb?`**${lb}** · `:'')+(x.say||''),a+.2,nx-.1);
   else{const c=mk('div','stcard');c.innerHTML=`<div class="sh"><span class="pn">${i+1}</span><span class="lb"></span></div><div class="sy"></div>`;c.querySelector('.lb').textContent=lb;c.querySelector('.sy').textContent=x.say||'';
    el(c,[[a+.15,540,1290,1,0],[a+.55,540,1270,1,1],[nx-.35,540,1270,1,1],[nx,540,1270,1,0]],'txt')}});
  cap(s.say,tl,tEnd);return tEnd-t+.5},
 // 퀴즈: 보기 순서는 엔진이 섞는다(문제 글로 정해지는 고정 순서) · 힌트에 정답 글자가 있으면 답할 때까지 가린다 · 답한 뒤 3초
 quiz(s,t){const c0=(s.choices||[]).slice(0,4).map(String),a0=+s.answer;if(!(a0>=0&&a0<c0.length))throw new Error('정답 번호');
  const rnd=seeded(s.q||''),ord=c0.map((_,i)=>i);for(let i=ord.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[ord[i],ord[j]]=[ord[j],ord[i]]}
  const cs=ord.map(i=>c0[i]),ans=ord.indexOf(a0),masks=[],d=(s.hint&&s.hint.p!=null&&P[s.hint.p]?1.2:0)+.6+3,te=t+d-.2;let hint=null;
  if(s.hint&&s.hint.p!=null&&P[s.hint.p]){const hp=s.hint.p,hw=ids(hp,s.hint.ids);page(hp,t);
   // 앞 퀴즈의 흐림이 아직 걷히는 중이면(퀴즈 2개 연속) 그 걷힘을 지우고 흐림을 이어 간다 → 키프레임 시간이 거꾸로 가지 않게
   let dk=0;while(DK.length>1&&DK[DK.length-1][0]>t){DK.pop();dk=1}DK.push([t,0,0,1,dk],[t+.5,0,0,1,1],[te,0,0,1,1],[te+.4,0,0,1,0]);
   // 힌트는 퀴즈 칸의 "힌트 보기"를 눌러야 보인다 (12/3 사용자: 바로 보이면 답을 알려 주는 셈)
   const ht=text('hint','힌트!',540,250,t+.3,te);
   hint=liftLines(hp,hw,t+.2,te,{top:330,W:900,Hmax:520,minG:40});[ht.e,...hint.G.map(g=>g.o.e)].forEach(e=>e.classList.add('hintgate'));
   const C=nrm(c0[a0]),oth=c0.filter((_,i)=>i!==a0).map(nrm),tk=keyToks(c0[a0]).filter(x=>!oth.some(o=>o.includes(x)));
   const hit=hw.filter(w=>{const n=nrm(w[4]);return n.length>=2&&(C.length>=2&&n.includes(C)&&!oth.some(o=>o.length>C.length&&n.includes(o))||tk.some(x=>n.includes(x)))});
   for(const {g,m} of inLift(hint,hit))for(const w of m){const d=mk('div','qmask',g.o.e);d.style.cssText=`left:${(w[0]-g.b.x)*hint.k-2}px;top:${(w[1]-g.b.y)*hint.k-1}px;width:${(w[2]-w[0])*hint.k+4}px;height:${(w[3]-w[1])*hint.k+2}px`;masks.push(d)}
   if(hit.length)LOG.push(`퀴즈 힌트에 정답이 보여서 답할 때까지 가렸어요: ${hit.map(w=>w[4]).join(' ')}`);
   const qb=bigr(s.q),hb=bigr(hw.map(w=>w[4]).join(''));let n=0;qb.forEach(x=>{if(hb.has(x))n++});if(qb.size&&n/qb.size>.6)LOG.push(`검사: 퀴즈 힌트가 문제 글과 ${Math.round(n/qb.size*100)}% 같아요`)}
  const q=mk('div','quiz');
  const hbtn=hint?mk('button','hbtn',q):null;if(hbtn){hbtn.type='button';hbtn.textContent='힌트 보기';hbtn.onclick=e=>{e.stopPropagation();LAY.querySelectorAll('.hintgate').forEach(x=>x.classList.add('on'));hbtn.style.display='none'}}
  const h=mk('h3','',q);h.textContent=s.q||'';const row=mk('div','ch',q);
  const bs=cs.map((c,i)=>{const bt=mk('button','',row);bt.type='button';bt.innerHTML=`<span class="n">${i+1}</span><span class="tx"></span><em></em>`;bt.querySelector('.tx').textContent=c;return bt});
  const wt=mk('p','wait',q);wt.textContent='보기를 누르면 이어서 재생돼요';const why=mk('div','why',q);why.textContent=s.why||'';
  const t1=t+(hint?1.2:0);
  const G={t:t1+.6,picked:-1,ans,q:s.q||''};GATES.push(G);
  bs.forEach((bt,i)=>bt.onclick=e=>{e.stopPropagation();if(G.picked>=0)return;G.picked=i;onAnswer&&onAnswer(i===ans,G)});
  EL.push({mode:'fn',reset(){G.picked=-1;if(hbtn){hbtn.style.display='';LAY.querySelectorAll('.hintgate').forEach(x=>x.classList.remove('on'))}},draw(tt){if(tt<t1)G.picked=-1;const o=clamp((tt-t1)/.4);q.style.opacity=o;q.style.transform=`translateY(${(1-o)*30}px)`+(LAND?` scale(${OS})`:'');q.style.pointerEvents=o>.5?'auto':'none';
   const rv=G.picked>=0;bs.forEach((bt,i)=>{bt.className=rv?(i===ans?'ok':i===G.picked?'no':'rest'):'';const em=bt.querySelector('em');em.textContent=rv?(i===ans?'정답':i===G.picked?'내 답':''):''});
   masks.forEach(m=>m.style.opacity=rv?0:1);q.classList.toggle('done',rv);why.style.opacity=rv?1:0}});
  q.style.top='940px';if(LAND){const [qx,qy]=om(56,940);q.style.left=qx+'px';q.style.top=qy+'px';q.style.transformOrigin='0 0'}return d}
};

// ── 빌드 검사기: AI를 다시 부르지 않고 LOG에 경고만 남긴다 ──
const SKIPK=/^(type|p|ids|symIds|valIds|focus|root|head|expr|answer|x|range|key|unit|mark|xunit)$/;
function txtOf(o,acc=[]){if(o==null)return acc;if(typeof o==='string'){acc.push(o);return acc}if(typeof o!=='object')return acc;
 if(Array.isArray(o)){o.forEach(v=>txtOf(v,acc));return acc}for(const k in o)if(!SKIPK.test(k)&&k!=='hint')txtOf(o[k],acc);return acc}
const ownTxt=s=>txtOf(s).join(' ');
function srcTxt(s){try{if(s.type==='intro')return ids(s.p,s.focus).map(w=>w[4]).join(' ');if(s.type==='tree')return ids(s.p,[].concat(s.root||[],...(s.nodes||[]).map(n=>n.ids||[]))).map(w=>w[4]).join(' ');
 if(s.ids&&s.p!=null)return ids(s.p,s.ids).map(w=>w[4]).join(' ')}catch(e){}return ''}
function check(meta,T){const W=m=>LOG.push('검사: '+m);
 for(const p in P)if(!meta.some(m=>m.s.type!=='quiz'&&(m.s.p==p||m.s.from&&m.s.from.p==p)))W(`p${p}를 한 번도 안 썼어요 (본문 장면 0개)`);
 for(let i=2;i<meta.length;i++)if(meta[i].s.type===meta[i-1].s.type&&meta[i].s.type===meta[i-2].s.type)W(`${meta[i].s.type} 장면이 3번 연달아 나와요`);
 const nr=meta.filter(m=>m.s.type==='rewrite').length;if(nr>2)W(`rewrite가 ${nr}개예요 (2개 이하 권장)`);
 meta.forEach((m,i)=>{const s=m.s,mine=ownTxt(s),src=srcTxt(s);
  if(s.type==='quiz'){const before=meta.slice(0,i).filter(x=>x.s.type!=='quiz').map(x=>ownTxt(x.s)).join(' '),B=nrm(before),tk=keyToks((s.choices||[])[+s.answer]);
   if(tk.length&&!tk.some(x=>B.includes(x)||x.length>=3&&B.includes(x.slice(0,-1))))W(`퀴즈 정답 "${(s.choices||[])[+s.answer]}": 앞 장면에서 가르치지 않은 말이에요`);return}
  if(!src)return;
  if(/율/.test(src)&&/rewrite|explain/.test(s.type)&&!/율|%/.test(mine))W(`${s.type}: 원문의 '~율'이 쉬운 말에서 빠졌어요`);
  for(const x of ['최악','항상','반드시','정확히','모두'])if(mine.includes(x)&&!src.includes(x))W(`${s.type}: 원문에 없는 "${x}"를 썼어요`);
  if(s.type==='explain'&&s.expr){const seen=(src.replace(/(\d),(\d)/g,'$1$2').match(/\d+(?:\.\d+)?/g)||[]).map(Number).concat(Object.values(m.V||{}));
   const miss=[...new Set((String(s.expr).match(/\d+(?:\.\d+)?/g)||[]).map(Number))].filter(n=>n!==0&&n!==1&&n!==100&&!seen.some(v=>Math.abs(v-n)<1e-9));
   if(miss.length)W(`explain: 식의 숫자 ${miss.join(', ')}: 들어 올린 줄·앞의 vars에 안 보여요`)}});
 if(T<55||T>95)W(`영상 길이 ${T.toFixed(1)}초 (55~95초 권장)`)}

const LOG=[];
function run(pages,script,list){P=pages;DIM.style.opacity=0;
 EL=[];CAM=[[0,0,0,1]];PG={};cur=null;V={};GATES=[];META=[];DK=[[0,0,0,1,0]];CV=[];LOG.length=0;LAY.innerHTML='';PIN.innerHTML='';
 for(const p in P){const d=mk('div','pg',PIN);d.style.height=ph(p)+'px';const im=mk('img','',d);im.src=P[p].img;im.alt='원문 p.'+p;im.style.height=ph(p)+'px';PG[p]={e:d,K:[[0,0,0,1,0]]}}
 const head=mk('div','ttl');head.textContent=String(script&&script.title||'').slice(0,30);el(head,[[0,540,96,1,0],[.4,540,96,1,1]],'txt');
 let t=.2;const first=list.find(s=>s&&P[s.p]);page(first?first.p:+Object.keys(P)[0],0);
 for(const s of list){const f=s&&SC.hasOwnProperty(s.type)&&SC[s.type];if(!f){LOG.push(`"${s&&s.type}" 장면은 모르는 종류라 뺐어요`);continue}
  const snap=[EL.length,CAM.length,cur,JSON.stringify(V),LAY.childElementCount,{...Object.fromEntries(Object.entries(PG).map(([k,v])=>[k,v.K.length]))},LOG.length,GATES.length,DK.length],V0={...V},cv0=CV.length;
  TRACK=1;try{const d=f(s,t);TRACK=0;META.push({s,t0:t,d,V:V0});t+=d}catch(e){TRACK=0;CV.length=cv0;EL.length=snap[0];CAM.length=snap[1];cur=snap[2];V=JSON.parse(snap[3]);for(const k in PG)PG[k].K.length=snap[5][k];LOG.length=snap[6];GATES.length=snap[7];DK.length=snap[8];
   while(LAY.childElementCount>snap[4])LAY.lastChild.remove();LOG.push(`${s.type} 장면을 뺐어요: ${e.message}`)}}
 for(const p in PG)el(PG[p].e,PG[p].K,'op');
 el(DIM,DK,'raw');return t+.6}
// 95초를 넘으면 낮은 순위 장면(두 번째 퀴즈 → 가장 짧은 rewrite)부터 뺀다. 그 쪽의 유일한 본문 장면은 남긴다
function build(pages,script){pages=Object.fromEntries(Object.entries(pages||{}).map(([p,d])=>[p,{...d,words:normWords(d.words||[])}]));let list=((script&&script.scenes)||[]).slice(0,14),Tt=run(pages,script,list);const cut=[];
 for(let n=0;n<6&&Tt>95;n++){const qz=META.filter(m=>m.s.type==='quiz'),body=p=>META.filter(m=>m.s.type!=='quiz'&&m.s.p==p).length;
  const rw=META.filter(m=>m.s.type==='rewrite'&&body(m.s.p)>1).sort((a,b)=>a.d-b.d),x=qz.length>1?qz[1]:rw[0];if(!x)break;
  cut.push(`${Tt.toFixed(1)}초라 ${x.s.type} 장면(${x.d.toFixed(1)}초)을 뺐어요`);list=list.filter(s=>s!==x.s);Tt=run(pages,script,list)}
 T=Tt;LOG.push(...cut.map(c=>'길이: '+c));check(META,T);
 // 보는 화면용: 장면 눈금(진행 막대), 빠진 장면 수, 쪽마다 쓴 단어 번호(칠하기·들어 올리기·퀴즈 힌트 포함; 마무리 체크리스트)
 const coverage={};for(const [p,k] of CV)(coverage[p]=coverage[p]||new Set()).add(k);for(const p in coverage)coverage[p]=[...coverage[p]].sort((a,b)=>a-b);
 return {log:LOG.slice(),T,scenes:META.map(m=>({type:m.s.type,t0:+m.t0.toFixed(2),t1:+(m.t0+m.d).toFixed(2)})),dropped:Math.max(0,((script&&script.scenes)||[]).length-META.length),coverage}}

function draw(t){const c=camAt(t);PIN.style.transform=`translate(${c.tx}px,${c.ty}px) scale(${c.s})`;
 for(const o of EL){if(o.mode==='fn'){o.draw(t);continue}
  const r=kf(o.K,t),[x,y,s,a]=r;
  if(o.mode==='op'||o.mode==='raw'){o.e.style.opacity=a;continue}
  if(o.mode==='hl'){o.e.style.transform=`scaleX(${x})`;o.e.style.opacity=a;continue}
  if(o.mode==='txt'){o.e.style.opacity=a;o.e.style.transform=`translate(${x}px,${y}px) translate(-50%,-50%)`+(s!==1?` scale(${s})`:'');continue}
  let yy=y;if(r.length>5){const e=r[4],A=r[5],B=r[6],dist=Math.hypot(B[1]-A[1],B[2]-A[2]);yy-=Math.min(90,dist*.14)*Math.sin(Math.PI*e)}
  o.e.style.opacity=a;o.e.style.transform=`translate(${x-o.w/2}px,${yy-o.h/2}px) scale(${s})`;
  if(o.xf){const X=o.xf,q=clamp((t-X.t0)/(X.t1-X.t0)),u=t>o.t0+.05&&a>0?1-clamp((t-X.u0)/(X.u1-X.u0)):0;X.a.style.opacity=String(1-q);X.b.style.opacity=String(q);
   o.e.style.backgroundColor=`rgba(255,255,255,${u.toFixed(3)})`;o.e.style.boxShadow=u>0?`0 10px 30px rgba(0,23,51,${(.18*u).toFixed(3)})`:'none';continue}
  o.e.classList.toggle('up',t>o.t0+.05&&a>0)}
 if(LAND){let dm=0;for(const o of EL){if(o.e===DIM)dm=Math.max(dm,kf(o.K,t)[3]);else if(o.mode==='fly'){const a=kf(o.K,t)[3];dm=Math.max(dm,a*clamp((t-o.t0)/.6))}else if(o.mode==='raw'&&o.e!==DIM&&o.e.classList.contains('chart'))dm=Math.max(dm,+o.e.style.opacity||0)}DIM.style.opacity=String(dm)}}
function clear(){EL=[];GATES=[];LAY.innerHTML='';PIN.innerHTML='';DIM.style.opacity=0;T=1}
/** from에서 to로 갈 때 걸리는, 아직 답하지 않은 퀴즈 (그 자리에서 멈춘다) */
function gate(from,to){for(const g of GATES)if(g.picked<0&&g.t>from-1e-6&&g.t<=to)return g;return null}
return {build,draw,clear,gate,get gates(){return GATES},get T(){return T},reset(){EL.forEach(o=>o.reset&&o.reset())},evalExpr};
}
