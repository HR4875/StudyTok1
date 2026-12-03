// @ts-nocheck
// 원본 PDF 쪽 그림 + 대본(JSON) → 시간축. 움직임은 전부 여기서 정한다. (1202_C player.js를 거의 그대로 옮김)
// 바뀐 점: 화면 요소를 인자로 받는다 · 퀴즈는 답을 고를 때까지 멈춰 기다린다(gate) · 오답 표시는 디자인 A안
//         (빨간 테두리, 빨간 원에 흰 번호, 줄 끝 '내 답'/'정답', 안 고른 보기는 진한 글자).
// 1라운드 레드팀 반영: 줄 단위 들어 올리기(liftLines) · vars key · 퀴즈 가림판/보기 섞기 · 자막 시점 · 빌드 검사기
import {doneOf,secMap,covOf as covT,listed} from './types';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function createPlayer({ pin: PIN, lay: LAY, dim: DIM, onAnswer, layout }: { pin: HTMLElement; lay: HTMLElement; dim: HTMLElement; onAnswer?: (ok: boolean, g: object) => void; layout?: "portrait" | "landscape" }): any {
// 쪽 창 높이 WH는 장면마다 정한다 (세로 화면에서 아래 설명이 적으면 900까지 키운다, 3라운드). 아래 설명은 LT()부터 1720까지
const PL=40,PT=150,WH0=707,WMAX=900;let WH=WH0;const LT=()=>PT+WH+38;
// 가로(4:3, 1080×810) 무대: 장면은 세로(1080×1920) 좌표 그대로 짜고, 그릴 때만 옮긴다.
// 쪽 창(40,150,1000×707)은 화면 가득(×1.08), 아래쪽 설명(y 900~1850)은 0.83배로 줄여 쪽 위에 겹친다. 들어 올린 조각이 떠 있는 동안 쪽은 흐려진다.
const LAND=layout==="landscape",PS=1.08,PY0=23,OS=0.83,OY=1360;
const pm=(x,y)=>[(x-PL)*PS,(y-PT)*PS+PY0],om=(x,y)=>y<300?[x,-400]:[(x-540)*OS+540,((y>1750?y-40:y)-OY)*OS+405];
const mapTxt=K=>LAND?K.map(k=>{const [x,y]=om(k[1],k[2]);return [k[0],x,y,k[3]*OS,k[4]]}):K;
let P={};const px=p=>1000/P[p].w, ph=p=>P[p].h*px(p);
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),ease=x=>x<.5?2*x*x:1-Math.pow(-2*x+2,2)/2;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// 4라운드 ⑨ 글 꾸미기: _x·^x는 아래·위 첨자(L_0, 10^9). 밑줄 없이 쓴 L0·k1은 원문 쪽에 그 기호가 첨자로 찍혀 있을 때만(SUBS, run에서 모은다).
// 숫자는 span으로 감싸고, 숫자 바로 뒤 첫소리 ㅇ 글자(이·에·은·을·와…) 앞에 얇은 칸 ("67→1이에요"가 "67→10에요"로 읽히지 않게)
let SUBS=new Set();
const OI=c=>{const x=c.charCodeAt(0)-0xAC00;return x>=0&&x<11172&&(x/588|0)===11};
const deco=h=>h.replace(/([A-Za-z0-9Ͱ-Ͽ)\]])\^(?:\{([^{}<]*)\}|\(([^()<]*)\)|(-?[A-Za-z0-9.]+))/g,(m,a,b,c,d)=>`${a}<sup>${b??c??d}</sup>`)
 .replace(/([A-Za-zͰ-Ͽ)])_(?:\{([^{}<]*)\}|([A-Za-z0-9]+))/g,(m,a,b,c)=>`${a}<sub>${b??c}</sub>`)
 .replace(/(^|[^A-Za-z0-9_&#;])([A-Za-z])(\d{1,2}|[a-z])(?![A-Za-z0-9.,])/g,(m,a,b,c)=>SUBS.has(b+c)?`${a}${b}<sub>${c}</sub>`:m)
 .replace(/(\d)([가-힣])/g,(m,a,b)=>OI(b)?a+' '+b:m).replace(/&#?\w+;|\d+(?:[.,]\d+)*/g,m=>m[0]==='&'?m:`<span class="nm">${m}</span>`);
const rich=s=>deco(esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>')).replace(/\n/g,'<br>');
// 글이 이미 번호로 시작하면(①, "1." "2)") 번호 배지를 또 달지 않는다. 라벨(LBN)은 숫자·"(a) "·"가) "로 시작하기만 해도 (그림에 제 번호가 있다)
const OWNN=s=>/^\s*([\u2460-\u2473\u2776-\u277f]|\(?\d{1,2}[.)]\s)/.test(String(s||'')),LBN=s=>/^\s*([\u2460-\u2473\u2776-\u277f]|\d|\(?[a-zA-Z가-하]\)\s)/.test(String(s||''));
const num=s=>{const v=parseFloat(String(s).replace(/[^0-9.\-]/g,''));if(!isFinite(v))throw new Error('숫자 아님: '+s);return v};
// 소수 자릿수: dp(원문 수의 자릿수)를 주면 그대로 따른다 (1,469.3 → 1,469.3). 없으면 100 이상은 정수, 1 미만은 3자리, 그 밖은 2자리
// fmtUp: 원문 자릿수는 정밀도를 더할 때만 쓴다 (기본보다 줄이지 않는다: 0.7513 옆에 "0.1"이 있어도 0.751)
const fmt=(v,dp=-1)=>{if(dp>0&&dp<=6&&(v===0||Math.abs(v)>=Math.pow(10,-dp)))return v.toLocaleString('en-US',{minimumFractionDigits:dp,maximumFractionDigits:dp});
 return Math.abs(v)>=100?Math.round(v).toLocaleString('en-US'):String(+v.toFixed(Math.abs(v)<1?3:2))};
// 글 속 수들의 최대 소수 자릿수 (수가 없으면 -1). near를 주면 그 값과 자릿수(정수부)가 ±1 안인 수만 본다 (1.4693 × 1000 = 1,469.3에서 1.4693의 4자리를 따르지 않게)
// 식·절·그림 번호("식 (4.2)", "4.3절", "(4-1)")는 수가 아니라 이름이라 뺀다
const dpOf=(s,near)=>{let d=-1;const z=String(s||'').replace(/(식|절|그림|표|예제|Eq\.?|Fig\.?|Table)\s*\(?\s*\d+(?:[.\-–]\d+)*\)?|\(\s*\d+(?:[.\-–]\d+)+\s*\)|\d+(?:\.\d+)+\s*절/g,' ');for(const m of z.match(/\d[\d,]*(?:\.\d+)?/g)||[]){const n=+m.replace(/,/g,''),f=m.split('.')[1];
 if(near!=null&&n&&near&&Math.abs(Math.log10(Math.abs(n))-Math.log10(Math.abs(near)))>1)continue;d=Math.max(d,f?f.length:0)}return d};
const fmtUp=(v,dp)=>{const b=fmt(v),bd=(b.split('.')[1]||'').length;return dp>bd?fmt(v,dp):b};
const NAME=/^[A-Za-z_][A-Za-z_0-9]{0,11}$/;
const UNIT=/^(%|원|만\s?원|백만\s?원|억\s?원|kN(\/m²?)?|kN\/m2|m²?|㎡|kg|회|개|명|년|개월|점|배)$/;
// 5라운드 ⑤: 값 뒤 큰 수 단위(3만 원의 '만')는 값에 붙여 보인다 ("3 원"이 되지 않게). 칩: 3만 <i>원</i>
const MAGR=/^(백만|천만|만|천|억|조)\s*/,magU=(a,b)=>{const x=bare(a),y=bare(b);return MAGR.test(x)&&!!y&&x!==y&&x.endsWith(y)};
const valU=(v,u)=>{u=String(u||'').trim();const m=u.match(MAGR),r=m?u.slice(m[0].length):u;return esc(v)+(m?esc(m[1]):'')+(r?` <i>${esc(r)}</i>`:'')};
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
// 6라운드 템포 압축(TZ): 75초 상한을 지키려고 ★ 장면을 빼기 전에 읽기 시간 아래·위 끝을 0.85배로
// 7라운드: TZ=2 (마지막 수단, ×0.78)은 상한을 조금(3초 안) 넘겨 아까운 장면(★·훅의 답·계산·숫자 출처)을 통째로 빼게 될 때만
let TZ=0;const rd=(s,a,b)=>{const k=TZ===2?.78:TZ?.85:1;return clamp(1.4+String(s||'').length*.055,a*k,b*k)};
// 6라운드 ⑥: 장면 say는 장면 시작에 (끝에 두면 카드가 다 사라진 빈 화면에 한 줄만 남는다)
const sayAt=(s,t,lim)=>{if(!s)return;const e=t+.25+rd(s,2.2,4);cap(s,t+.25,lim!=null?Math.max(t+1.6,Math.min(e,lim)):e)};
// '무단위'·'단위 없음' 같은 단위 라벨은 보이지 않는다
const noU=u=>/^(무단위|단위\s*없음|없음|-|—|–|none|n\/a)$/i.test(String(u||'').trim())?'':String(u||'').trim();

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
// 비슷한 꼴도 받는다: "12~40" · "12–40"(대시) · "12..40" · "12, 13" · 문자열 숫자 · 거꾸로 쓴 범위("40-12")
const idItems=list=>[].concat(list||[]).flat(2).flatMap(r=>{const z=String(r).normalize('NFKC').trim().replace(/\s*(?:[-–—~〜∼－]|\.\.)\s*/g,'-');return /^[\d\s,-]+$/.test(z)&&/[\s,]/.test(z.replace(/\s*-\s*/g,'-'))?z.split(/[\s,]+/).filter(Boolean):[z]});
function ixs(p,list){const W=P[p]&&P[p].words;if(!W)throw new Error('없는 쪽: '+p);const S=new Set(P[p].side||[]),out=[];
 for(const r of idItems(list)){const m=r.match(/^(\d+)(?:-(\d+))?$/);if(!m)throw new Error('번호 형식: '+r);let a=+m[1],b=m[2]?+m[2]:a;if(b<a)[a,b]=[b,a];if(b-a>200)throw new Error('범위가 너무 큼');
  for(let k=a;k<=b;k++){if(!W[k])throw new Error(`p${p}에 ${k}번 단어 없음`);if(b>a&&S.has(k))continue;out.push(k)}}
 if(!out.length)throw new Error('번호 비어 있음');if(TRACK)for(const k of out)CV.push([p,k]);return out}
const ids=(p,list)=>ixs(p,list).map(k=>P[p].words[k]);
// ids 꼴 칸(ids·root·head·parts/lines/steps/nodes[].ids·from.ids·hint.ids)의 정수 2개 [a,b](b−a≥2)는 범위 a~b다 (AI가 "a-b" 대신 쓰는 꼴).
// focus·symIds·valIds는 낱말 여러 개가 맞을 수 있어 그대로 둔다 (focus는 intro에서 따로 본다)
const IDK=/^(ids|root|head)$/,isInt=x=>/^\s*\d+\s*$/.test(String(x)),pairR=a=>Array.isArray(a)&&a.length===2&&a.every(isInt)&&+a[1]-+a[0]>=2;
const nIds=v=>v==null?v:pairR(v)?[`${+v[0]}-${+v[1]}`]:[].concat(v).flatMap(x=>Array.isArray(x)?(pairR(x)?[`${+x[0]}-${+x[1]}`]:x):[x]);
function normSc(o){if(Array.isArray(o))return o.map(normSc);if(!o||typeof o!=='object')return o;const r={};for(const k in o)r[k]=IDK.test(k)?nIds(o[k]):/^(focus|symIds|valIds)$/.test(k)?o[k]:normSc(o[k]);return r}
// focus가 [a,b]이고 a~b가 한두 줄 안에 이어진 글(b−a≥2)이면 범위로 본다 (양 끝 두 낱말만 칠해지는 것 방지)
function focusIds(p,f){const a=[].concat(f||[]);if(a.length!==2||!a.every(isInt))return f;const x=+a[0],y=+a[1],W=P[p]&&P[p].words;if(!W||y-x<2||y-x>60||!W[x]||!W[y])return f;
 const mh=medH([W[x],W[y]]),cy=w=>(w[1]+w[3])/2;if(cy(W[y])-cy(W[x])>3*mh||cy(W[y])<cy(W[x])-.5*mh)return f;
 for(let k=x;k<=y;k++)if(W[k]&&(cy(W[k])<cy(W[x])-mh||cy(W[k])>cy(W[y])+mh))return f;LOG.push(`intro focus [${x},${y}]를 범위 ${x}-${y}로 읽었어요`);return [`${x}-${y}`]}
const medH=ws=>{const h=ws.map(w=>w[3]-w[1]).sort((a,b)=>a-b);return h[h.length>>1]||10};
// 상자: 가로 여백 pad, 세로 여백 py (기본은 글자 높이의 15%, 2pt 이하 → 이웃 줄이 끼지 않는다)
function box(ws,pad=6,py){if(py==null)py=Math.min(2,.15*medH(ws));let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const w of ws){x0=Math.min(x0,w[0]);y0=Math.min(y0,w[1]);x1=Math.max(x1,w[2]);y1=Math.max(y1,w[3])}
 return {x:x0-pad,y:y0-py,w:x1-x0+2*pad,h:y1-y0+2*py,cx:(x0+x1)/2,cy:(y0+y1)/2}}

// pdf.js가 굵은 글꼴 단어 상자를 위아래로 크게 잡는 경우(본문 10pt 줄에 23pt 상자)가 있다. 같은 줄의 보통 단어 높이에 맞춰 줄인 사본을 쓴다
function normWords(W){const o=W.map(w=>w&&w.slice()),s=o.filter(Boolean).sort((a,b)=>a[1]+a[3]-b[1]-b[3]);const md=a=>a.sort((x,y)=>x-y)[a.length>>1];
 const fl=L=>{const hm=Math.min(...L.map(w=>w[3]-w[1])),sm=L.filter(w=>w[3]-w[1]<1.3*hm);if(sm.length<2)return;const a=md(sm.map(w=>w[1])),b=md(sm.map(w=>w[3]));
  for(const w of L)if(w[3]-w[1]>1.6*hm&&/[가-힣A-Za-z]{2}/.test(w[4])){w[1]=Math.max(w[1],a-.1*hm);w[3]=Math.min(w[3],b+.1*hm)}};
 let L=[],cy=0,hm=0;for(const w of s){const c=(w[1]+w[3])/2,h=w[3]-w[1];if(L.length&&Math.abs(c-cy)<=.45*Math.min(h,hm)){L.push(w);hm=Math.min(hm,h)}else{if(L.length)fl(L);L=[w];cy=c;hm=h}}if(L.length)fl(L);return o}
let EL=[],CAM=[],PG={},T=10,cur=null,V={},GATES=[],META=[],DK=[],CV=[],TRACK=0,CVB=new Set(),TXB=[],FAILS=[],WK=[[0,WH0]];
// FLY: 들어 올린 조각에 든 단어 [p,k] (커버 증거 'fly'. CV에만 있고 FLY에 없으면 'hl' = 칠하기만) · ANS: intro.answer 자리 {p,ks} · RC: 끝 정리 카드 {t0,d}
let FLY=[],ANS=null,RC=null,NORC=0;
// FX: 장면(대본 객체) → explain 식 처리 기록 {numSrc, exprDropped} · FLG: check()가 채우는 구조화 경고 (build 결과 flags)
let FX=new Map(),FLG={};
// SECF: 쪽·단어 번호 → 절 이름 (types secMap, run에서 만든다)
let SECF=(p,k)=>'p'+p;
const WIN=PIN.parentElement;
function kf(K,t){if(t<=K[0][0])return K[0].slice(1);for(let i=1;i<K.length;i++){if(t<K[i][0]){const a=K[i-1],b=K[i],e=ease((t-a[0])/(b[0]-a[0]));return a.slice(1).map((v,j)=>typeof v==='number'?v+(b[j+1]-v)*e:v).concat([e,a,b])}}return K[K.length-1].slice(1)}
function camAt(t){const r=kf(CAM,t);return {tx:r[0],ty:r[1],s:r[2]}}
function camHold(t){const c=camAt(t);CAM.push([t,c.tx,c.ty,c.s])}
// 배율은 대상 상자 전체가 창에 들어오는 만큼까지만 (오른쪽 끝이 잘리지 않게). 1보다 작으면 쪽을 가운데에
function camTo(t,p,b,s,y=WH/2){const k=px(p);s=Math.min(s,984/Math.max(1,b.w*k),(WH-16)/Math.max(1,b.h*k));const tx=500-b.cx*k*s,ty=y-b.cy*k*s;
 CAM.push([t,s<1?(1000-1000*s)/2:clamp(tx,1000-1000*s,0),clamp(ty,Math.min(0,WH-ph(p)*s),0),s])}
function camHome(t){CAM.push([t,0,0,1])}
function page(p,t){if(!PG[p])throw new Error('고르지 않은 쪽: p'+p);if(cur==p)return;if(cur!==null)PG[cur].K.push([t,0,0,1,1],[t+.45,0,0,1,0]);PG[p].K.push([t,0,0,1,0],[t+.45,0,0,1,1]);cur=p}
function mk(tag,cls,parent=LAY){const e=document.createElement(tag);if(cls)e.className=cls;parent.appendChild(e);return e}
function el(e,K,mode){if(mode==='txt')K=mapTxt(K);const o={e,K,mode};EL.push(o);return o}
function onPage(p,b,t){const c=camAt(t),k=px(p);return {x:PL+c.tx+b.cx*k*c.s,y:PT+c.ty+b.cy*k*c.s,s:c.s}}
function hlRect(parent,x,y,w,h,t,t1,cls='hl',K){const d=mk('div',cls,parent);d.style.cssText=`left:${x}px;top:${y}px;width:${w}px;height:${h}px`;el(d,K||[[t,0,0,0,1],[t+.45,1,0,0,1],[t1,1,0,0,1],[t1+.4,1,0,0,0]],'hl');return d}
function hl(p,ws,t,t1){const k=px(p);for(const w of ws)hlRect(PG[p].e,w[0]*k-3,w[1]*k,(w[2]-w[0])*k+6,(w[3]-w[1])*k,t,t1)}
// 조각 상자 안에 넓이 40% 이상 든 단어를 'fly'로 적는다 (기호 하나만 자른 조각도 그 단어를 든 것으로)
function flyMark(p,b){const W=P[p].words;for(let k=0;k<W.length;k++){const w=W[k];if(!w)continue;const ix=Math.min(w[2],b.x+b.w)-Math.max(w[0],b.x),iy=Math.min(w[3],b.y+b.h)-Math.max(w[1],b.y);
 if(ix>0&&iy>0&&ix*iy>=.4*Math.min(Math.max(1e-6,(w[2]-w[0])*(w[3]-w[1])),b.w*b.h))FLY.push([p,k])}}
function crop(p,b,parent){if(TRACK)flyMark(p,b);const k=px(p),d=mk('div','crop',parent);d.style.cssText=`width:${b.w*k}px;height:${b.h*k}px;background-image:url(${P[p].img});background-size:1000px ${ph(p)}px;background-position:${-b.x*k}px ${-b.y*k}px`;return d}
function lift(p,b,t,to,end){const d=crop(p,b),st=onPage(p,b,t);let K=[[t-.001,st.x,st.y,st.s,0],[t,st.x,st.y,st.s,1],[t+.9,to[0],to[1],to[2],1]];const L=K[K.length-1];K.push([end,L[1],L[2],L[3],1],[end+.4,L[1],L[2],L[3],0]);
 if(LAND)K=K.map((k,i)=>{const [x,y]=i<2?pm(k[1],k[2]):om(k[1],k[2]);return [k[0],x,y,k[3]*(i<2?PS:OS),k[4]]});
 const o=el(d,K,'fly');o.w=b.w*px(p);o.h=b.h*px(p);o.t0=t;return o}
// 날지 않고 제자리(to)에서 나타나는 조각 (표 확대 띠: 쪽 창·표 조각 위를 가로질러 날지 않게)
function pop(p,b,t,to,end){const d=crop(p,b);let K=[[t-.001,to[0],to[1]+14,to[2],0],[t+.35,to[0],to[1],to[2],1],[end,to[0],to[1],to[2],1],[end+.4,to[0],to[1],to[2],0]];
 if(LAND)K=K.map(k=>{const [x,y]=om(k[1],k[2]);return [k[0],x,y,k[3]*OS,k[4]]});const o=el(d,K,'fly');o.w=b.w*px(p);o.h=b.h*px(p);o.t0=t;return o}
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
// 한 줄 라벨 글자 크기: 폭 W에 들 때까지 줄인다 (잘라 내지 않는다, 4라운드 ⑨)
const fitF=(s,f,W,lo)=>{while(f>lo&&tw(s,f)/1.12>W)f-=2;return f};
// 알약 라벨(.lbl): 줄이고, 30px에서도 넘치면 두 줄로
function lblFit(o,s){const f=fitF(s,44,900,30);if(f<44)o.e.style.fontSize=f+'px';if(tw(s,f)/1.12>900)Object.assign(o.e.style,{whiteSpace:'normal',width:'900px',textAlign:'center',lineHeight:'1.25',borderRadius:'28px'})}
const fitW=(p,b,W,Hmax)=>Math.min(W/(b.w*px(p)),Hmax/(b.h*px(p)));
const zoomFor=(p,b,maxS)=>Math.min(maxS,900/(b.w*px(p)),(WH-80)/(b.h*px(p)));

// 단어 → 글줄(y 가운데가 같은 것) · 글줄 → 표 행 (위아래 틈이 0.8줄 높이보다 좁으면 한 칸 안에서 감싼 줄로 보고 한 행에 넣는다)
const lineRows=(ws,mh)=>{const R=[];for(const w of [...ws].sort((a,b)=>a[1]+a[3]-b[1]-b[3])){const cy=(w[1]+w[3])/2,r=R[R.length-1];if(r&&Math.abs(cy-r.cy)<=.45*mh){r.ws.push(w);r.cy+=(cy-r.cy)/r.ws.length}else R.push({ws:[w],cy})}R.forEach(r=>r.ws.sort((a,b)=>a[0]-b[0]));return R};
const mergeRows=(R,mh)=>{const o=[];for(const r of R){const y0=Math.min(...r.ws.map(w=>w[1])),y1=Math.max(...r.ws.map(w=>w[3])),q=o[o.length-1];if(q&&y0<q.y1+.8*mh){q.ws.push(...r.ws);q.y1=Math.max(q.y1,y1)}else o.push({ws:[...r.ws],y0,y1,cy:(y0+y1)/2})}return o};
// 표 안 낱말인가 (읽기 단계의 표 개념 ids에 60% 이상 + 칸 꼴)
function inTable(p,ws){const W=P[p].words,C=(P[p].concepts||[]).filter(c=>c&&c.kind==='table'&&c.ids);if(!C.length)return false;const S=new Set(C.flatMap(c=>c.ids.map(i=>W[i])));if(ws.filter(w=>S.has(w)).length<.6*ws.length)return false;
 // 칸 꼴인지도 본다: 글줄의 절반 이상이 칸 사이 틈(1.5줄 높이보다 넓은 가로 빈칸)을 가져야 표다 (표로 읽힌 예제 풀이 문단은 줄 단위로)
 const mh=medH(ws),R=lineRows(ws,mh);return R.filter(r=>r.ws.some((w,i)=>i&&w[0]-r.ws[i-1][2]>1.5*mh)).length>=.5*R.length}
// 표 칸 들어 올리기 (3라운드): 칸 글을 낱말로 흩어 다시 흘리면 "납기 (" / "0.25)"처럼 칸 안에서 끊긴다. 번호가 닿은 표 행(감싼 줄 포함)을
// 번호의 가로 범위만큼 통째로 잘라, 열이 맞게 위에서부터 쌓는다. 너무 작아지면 null (줄 단위로 돌아간다)
function tableBands(p,ws,t,end,{top,W=980,Hmax=400,minG=44,maxG=58,cx=540,dim=true}){const k=px(p),mh=medH(ws),B=mergeRows(lineRows(ws,mh),mh),gap=10;
 const x0=Math.min(...ws.map(w=>w[0])),x1=Math.max(...ws.map(w=>w[2]));
 const bs=B.map(r=>{const y0=r.y0-.5,y1=r.y1+.5,inn=P[p].words.filter(w=>w&&(w[0]+w[2])/2>=x0-1&&(w[0]+w[2])/2<=x1+1&&(w[1]+w[3])/2>=y0&&(w[1]+w[3])/2<=y1),u=inn.length?inn:r.ws;return {b:clipBox(p,box(u,4,1.5),u),ws:u}});
 const mx=Math.min(...bs.map(q=>q.b.x)),Mx=Math.max(...bs.map(q=>q.b.x+q.b.w)),hs=bs.reduce((m,q)=>m+q.b.h,0);
 const sc=Math.min(maxG/(mh*k),W/((Mx-mx)*k),(Hmax-gap*(bs.length-1))/(hs*k));if(sc*mh*k<.45*minG)return null;
 const X0=cx-(Mx-mx)*k*sc/2,G=[];let y=top;
 bs.forEach((q,i)=>{const w=q.b.w*k*sc,h=q.b.h*k*sc,x=X0+(q.b.x-mx)*k*sc,o=lift(p,q.b,t+Math.min(.3,i*.05),[x+w/2,y+h/2,sc],end);G.push({o,b:q.b,ws:q.ws,x,y,sc,t0:t,t1:end,tb:1});y+=h+gap});
 if(dim)dimP(t,t+.9);LOG.push(`표 칸이라 표 행 ${bs.length}개를 통째로 들어 올렸어요: p${p}`);return {G,top,bottom:y-gap,k,sc}}
// 칸 꼴 줄 = 틈 2개 이상이고 낱말 사이의 40% 이상이 칸 틈 (수식이 섞인 본문 줄의 우연한 넓은 틈은 아니다)
// 한 줄 안의 칸 사이 틈 수 (읽기 단계 입력의 " | "와 같은 기준: 글자 높이 2배보다 넓거나, 0.9배보다 넓고 보통 틈의 2.5배보다 넓음)
function cellGaps(L){const s=[...L].sort((a,b)=>a[0]-b[0]),G=s.slice(1).map((w,i)=>w[0]-s[i][2]),gm=[...G].sort((a,b)=>a-b)[G.length>>1]||0;let n=0;
 G.forEach((g,i)=>{const h=Math.min(s[i][3]-s[i][1],s[i+1][3]-s[i+1][1]);if(g>2*h||g>.9*h&&g>2.5*gm)n++});return n}
// 줄 단위로 들어 올리기: 단어를 줄(y)로 묶고, 줄마다 따로 잘라 위에서부터 왼쪽 맞춤으로 쌓는다.
// 폭 W를 넘는 줄은 단어 경계에서 접는다. 글자 높이는 무대 기준 minG px 이상(1080 폭 기준, 폰에서 약 16px).
// 분수·첨자처럼 위아래가 붙은 수식 줄은 한 덩어리로 둔다. 쌓은 높이가 Hmax를 넘으면 아래 '너무 길면'.
// 돌려주는 것: {G:[{o,b,ws,x,y,sc}], top, bottom, k} — 조각 안 칠하기(markLift)·번호 배지(wordAt)에 쓴다
function liftLines(p,ws,t,end,opt){
 // 끝 낱말 바로 뒤에 붙은 아래·위 첨자(E 뒤 d)는 같이 든다 (조각 끝에서 기호가 반만 잘리지 않게)
 if(!opt._s){const PW=P[p].words,S0=new Set(ws);for(const w of [...ws]){const n=PW[PW.indexOf(w)+1];if(n&&!S0.has(n)&&n[0]>=w[0]&&n[0]-w[2]<.4&&n[3]-n[1]<.95*(w[3]-w[1])&&n[1]<w[3]&&n[3]>w[1]&&n[4].length<=3){ws=ws.concat([n]);S0.add(n)}}}
 if(!opt._s&&!opt.noTable&&inTable(p,ws)){const r=tableBands(p,ws,t,end,opt);if(r)return r}
 const {top,W=980,Hmax=400,minG=44,maxG=58,cx=540,gap=12,pri=null,dim=true}=opt;
 const EQW=new Set((P[p].concepts||[]).filter(c=>c&&c.kind==='equation'&&c.ids).flatMap(c=>c.ids.map(i=>P[p].words[i])));
 const k=px(p),mh=medH(ws),isM=s=>s.length<=4&&/^[A-Za-zͰ-Ͽ̀-ͯ\d=+\-−×÷/≈()\[\]^_.,|]+$/.test(s),sG=.45*mh,wOf=a=>box(a).w,cr=Math.max(...ws.map(w=>w[2]));
 // 단어 묶음 → 줄 덩어리(units). 나눠 들어 올릴 때 조각마다 다시 쓴다
 const unitsOf=ws=>{const lines=[];for(const w of [...ws].sort((a,b)=>a[1]+a[3]-b[1]-b[3])){const cy=(w[1]+w[3])/2,L=lines[lines.length-1];if(L&&Math.abs(cy-L.cy)<=.45*mh){L.ws.push(w);L.cy+=(cy-L.cy)/L.ws.length}else lines.push({ws:[w],cy})}
  // 칸 꼴 줄 후보: 틈 조건 + 식 줄이 아님(식 개념에 든 낱말·식 번호 "(6.1)"이 있으면 식) + 위나 아래 이웃 줄도 칸 꼴이고 칸 틈 자리가 맞을 때만 (분수의 분자·분모를 따로 자르지 않게)
  const gx=L=>{const s=[...L.ws].sort((a,b)=>a[0]-b[0]),o=[];s.slice(1).forEach((w,i)=>{const g=w[0]-s[i][2],h=Math.min(s[i][3]-s[i][1],w[3]-w[1]);if(g>2*h||g>.9*h)o.push((w[0]+s[i][2])/2)});return o};
  const GC=lines.map(L=>{const gc=cellGaps(L.ws);return gc>=2&&gc>=.4*(L.ws.length-1)&&!L.ws.some(w=>EQW.has(w)||/^\(\d{1,2}[.\-]\d{1,2}\)$/.test(w[4]))}),GX=lines.map(gx);
  const al=(i,j)=>j>=0&&j<lines.length&&GC[j]&&Math.abs(lines[j].cy-lines[i].cy)<4*mh&&GX[i].some(x=>GX[j].some(y=>Math.abs(x-y)<2*mh));
  const GD=GC.map((g,i)=>g&&(al(i,i-1)||al(i,i+1)));
  const units=[];lines.forEach((L,li)=>{const b=box(L.ws,0,0),m=L.ws.filter(w=>isM(w[4])).length/L.ws.length,U=units[units.length-1],gd=GD[li];
   // 칸 꼴 줄(칸 사이 틈 2개 이상, 입력의 " | "): 이어진 칸 줄끼리 한 덩어리로, 다시 흘리지 않고 사각형 그대로 잘라 든다 (4라운드 ⑨: 67이 h(k) 줄로 밀리지 않게)
   // 칸 안에서 감싼 짧은 줄(4단어 이하, 첫 칸보다 오른쪽에서 시작, 바로 밑)은 그 칸 덩어리에 붙인다
   const cont=!gd&&U&&U.grid&&L.ws.length<=4&&b.y-U.y1<.6*mh&&b.x>Math.min(...U.ws.map(w=>w[0]))+2*mh;
   if(gd||U&&U.grid){if((gd||cont)&&U&&U.grid&&b.y-U.y1<1.2*mh){U.ws.push(...L.ws);U.y1=Math.max(U.y1,b.y+b.h)}else units.push({ws:L.ws.slice(),y1:b.y+b.h,m,multi:gd?1:0,grid:gd?1:0});return}
   if(U&&(b.y-U.y1<-.3*mh||b.y-U.y1<.35*mh&&(m>=.4||U.m>=.4))){U.ws.push(...L.ws);U.multi=1;U.y1=Math.max(U.y1,b.y+b.h);U.m=Math.max(U.m,m)}else units.push({ws:L.ws.slice(),y1:b.y+b.h,m,multi:0})});
  // 가로로 크게 떨어진 곳(식 번호·쪽 끝 글)에서 토막
  for(const U of units){if(U.grid){U.segs=[[...U.ws].sort((a,b)=>a[0]-b[0])];continue}const s=[...U.ws].sort((a,b)=>a[0]-b[0]),segs=[];let c=null,r=-1e9;for(const w of s){if(!c||w[0]-r>1.5*mh){c=[];segs.push(c)}c.push(w);r=Math.max(r,w[2])}U.segs=segs}
  // 문단은 이어 흘린다. 새 줄로 시작: 수식 덩어리 · 번호/기호로 시작하는 줄 · 앞 줄이 짧게 끝남(문단 끝)
  units.forEach((U,i)=>{const A=units[i-1],f=U.segs[0][0][4];U.brk=!A||U.multi||A.multi||/^([①-⑳•·▶■□○●◦\-–]|\(?\d{1,2}[).]|[가-하][.)])/.test(f)||Math.max(...A.ws.map(w=>w[2]))<cr-3*mh});return units};
 const pack=(sc,units)=>{const lim=W/(k*sc),rows=[];let row=null;const nr=()=>{row={runs:[],w:0};rows.push(row)};
  for(const U of units){if(U.brk)nr();
   // 칸 꼴 덩어리는 혼자 한 줄, 제 배율(폭 W에 맞춤, 글 배율보다 크지 않게)로 (글 줄의 배율을 끌어내리지 않는다)
   if(U.grid){const run=[...U.segs[0]];run.grid=1;if(row.runs.length)nr();row.runs.push(run);row.gs=Math.min(sc,W/(k*wOf(run)));nr();continue}
   for(const sg of U.segs){const atoms=U.multi?[sg]:sg.map(w=>[w]);let run=null;
    for(const a of atoms){const add=run?wOf(run.concat(a))-wOf(run):wOf(a)+(row.runs.length?sG:0);
     if(row.runs.length&&row.w+add>lim){nr();run=null}
     if(!run){run=[];if(U.grid)run.grid=1;row.runs.push(run);row.w+=wOf(a)+(row.runs.length>1?sG:0);run.push(...a)}else{row.w+=add;run.push(...a)}}}}
  return rows.filter(r=>r.runs.length).map(r=>{const q=r.gs||sc;return {runs:r.runs,w:r.gs?wOf(r.runs[0])*k*q:r.w*k*sc,h:Math.max(...r.runs.map(x=>box(x).h))*k*q,gs:r.gs}})};
 const units=unitsOf(ws),unitW=U=>U.segs.reduce((m,s)=>m+wOf(s),0)+sG*(U.segs.length-1);
 const lo=minG/(mh*k);let sc=Math.min(maxG/(mh*k),Math.max(lo,W/(k*Math.max(...units.map(unitW)))));
 for(const U of units)if(U.multi&&!U.grid)for(const s of U.segs)sc=Math.min(sc,W/(k*wOf(s)));
 const tot=rs=>rs.reduce((m,r)=>m+r.h,0)+gap*(rs.length-1);
 let rows=pack(sc,units);for(let i=0;i<4&&tot(rows)>Hmax&&sc>lo+1e-6;i++){sc=Math.max(lo,Math.min(sc*.97,sc*Hmax/tot(rows)));rows=pack(sc,units)}
 // 너무 길면 (3라운드): ① 번호가 가리킨 단어(pri: 조각·줄의 ids)가 든 문장만 남긴다 ② 그래도 길면 문장 경계에서 나눠, 그 조각을 설명할 때 차례로 들어 올린다.
 // pri가 없으면(intro·퀴즈 힌트) 앞 문장들만
 const send=w=>/[.?!。]["”’)\]]*$/.test(w[4]),ss=[];{let c=[];for(const w of ws){c.push(w);if(send(w)){ss.push(c);c=[]}}if(c.length)ss.push(c)}
 if(tot(rows)>Hmax&&pri&&pri.length&&!opt._s){const PS=new Set(pri.flatMap(x=>x.ws)),kp=ss.filter(q=>q.some(w=>PS.has(w))).flat();
  if(kp.length&&kp.length<ws.length){LOG.push(`조각이 길어서 번호가 가리킨 문장만 들어 올렸어요: p${p} 단어 ${ws.length}개 중 ${kp.length}개`);return liftLines(p,kp,t,end,{...opt,_s:1})}}
 let C=[rows];
 if(tot(rows)>Hmax){const rf=a=>pack(sc,unitsOf(a)),CW=[];let cu=[];
  for(const q of ss){if(cu.length&&tot(rf(cu.concat(q)))>Hmax){CW.push(cu);cu=[]}cu=cu.concat(q)}if(cu.length)CW.push(cu);
  // 한 문장이 혼자 넘치면 줄 단위로 나눈다
  C=CW.flatMap(a=>{const rs=rf(a);if(tot(rs)<=Hmax)return [rs];const o=[];let c=[];for(const r of rs){if(c.length&&tot(c.concat([r]))>Hmax){o.push(c);c=[]}c.push(r)}if(c.length)o.push(c);return o});
  if(pri&&pri.length)LOG.push(`조각이 길어서 ${C.length}번에 나눠 들어 올렸어요: p${p} ${rows.length}줄`);
  else{LOG.push(`조각이 너무 길어요: p${p} ${rows.length}줄 중 앞 ${C[0].length}줄만 들어 올렸어요`);C=[C[0]]}}
 // 조각마다 보이는 때: pri 항목(시간 순)이 닿는 조각을 그 항목의 설명 시간 안에서 차례로 보인다 (1초 먼저 내려온다). 어느 항목에도 안 닿는 조각은 뺀다
 let S=[t];if(C.length>1){const cOf=w=>C.findIndex(rs=>rs.some(r=>r.runs.some(q=>q.includes(w)))),it=[...pri].sort((x,y)=>x.t-y.t),st=C.map(()=>Infinity);
  it.forEach((x,i)=>{const js=[...new Set(x.ws.map(cOf).filter(j=>j>=0))].sort((a,b)=>a-b),d=(i<it.length-1?it[i+1].t:end-1)-x.t;js.forEach((j,r)=>{st[j]=Math.min(st[j],x.t+r*d/js.length)})});
  const keep=C.map((_,j)=>isFinite(st[j]));if(keep.some(v=>!v))LOG.push(`나눈 조각 ${keep.filter(v=>!v).length}개는 번호가 가리키지 않아 뺐어요`);
  const C2=[],S2=[];C.forEach((rs,j)=>{if(keep[j]){C2.push(rs);S2.push(st[j])}});if(C2.length){C=C2;S=S2}else C=[C[0]]}
 // 조각 N+1은 조각 N이 다 사라진 뒤에만 뜬다 (1.6초 간격). 장면 끝(end−1.2) 안에 못 드는 뒤 조각은 겹쳐 띄우지 않고 뺀다
 S[0]=t;for(let j=1;j<C.length;j++)S[j]=Math.max(S[j-1]+1.6,S[j]-1);
 {const n=S.filter(v=>v<=end-1.2).length||1;if(n<C.length){LOG.push(`나눈 조각 ${C.length-n}개는 장면 안에 차례로 띄울 시간이 없어 뺐어요: p${p}`);C=C.slice(0,n);S=S.slice(0,n)}}
 const bw=Math.max(...C.flat().map(r=>r.w)),x0=cx-bw/2,G=[];let bot=top;
 // 앞 조각은 다음 조각이 뜨기 전에 다 사라진다 (사라지는 0.4초 + 여유 0.1초)
 C.forEach((rs,j)=>{const t0=S[j],t1=j<C.length-1?Math.max(t0+1,S[j+1]-.5):end;let y=top,i=0;
  for(const r of rs){const q=r.gs||sc;let x=r.gs?cx-r.w/2:x0;for(const run of r.runs){const b=clipBox(p,box(run),run),w=b.w*k*q,h=b.h*k*q;
    const o=lift(p,b,t0+Math.min(.3,i*.05),[x+w/2,y+r.h/2,q],t1);G.push({o,b,ws:run,x,y:y+r.h/2-h/2,sc:q,t0,t1,tb:run.grid?1:0});x+=w+sG*k*q}y+=r.h+gap;i++}
  bot=Math.max(bot,y-gap)});
 if(dim)dimP(t,t+.9);
 return {G,top,bottom:bot,k,sc}}
// 들어 올린 조각이 쪽 위를 지나가는 동안 쪽을 살짝 흐린다 (같은 글이 두 벌로 겹쳐 보이지 않게). 세로 화면만
function dimP(a,b){if(LAND||DK[DK.length-1][0]>a)return;DK.push([a,0,0,1,0],[a+.15,0,0,1,.5],[b,0,0,1,.5],[b+.3,0,0,1,0])}
// 자른 상자에 다른 단어(이웃 줄·옆 단)가 걸치면 그 단어 앞에서 자른다
function clipBox(p,b,ws){const S=new Set(ws);let x0=b.x,y0=b.y,x1=b.x+b.w,y1=b.y+b.h;const r=box(ws,0,0),rx1=r.x+r.w,ry1=r.y+r.h;
 for(const w of P[p].words){if(S.has(w)||w[0]>=x1||w[2]<=x0||w[1]>=y1||w[3]<=y0)continue;
  if(w[3]<=r.y+.5)y0=Math.max(y0,Math.min(w[3],r.y));else if(w[1]>=ry1-.5)y1=Math.min(y1,Math.max(w[1],ry1));else if(w[0]>=rx1-.5)x1=Math.min(x1,Math.max(w[0]-.5,rx1));else if(w[2]<=r.x+.5)x0=Math.max(x0,Math.min(w[2]+.5,r.x))}
 return {x:x0,y:y0,w:x1-x0,h:y1-y0,cx:b.cx,cy:b.cy}}
function inLift(L,ws){const S=new Set(ws),r=[];for(const g of L.G){const m=g.ws.filter(w=>S.has(w));if(m.length)r.push({g,m,b:box(m,3,1)})}return r}
// 표 띠(tableBands)의 칠하기는 떨어진 칸마다 따로 (표 행에서 6·9·8 칸이 한 상자로 이어지지 않게): 같은 줄에서 1.2줄 높이보다 벌어지면 나눈다
const clus=m=>{const mh=medH(m);return lineRows(m,mh).flatMap(r=>{const C=[];let c=null,rx=-1e9;for(const w of r.ws){if(!c||w[0]-rx>1.2*mh){c=[];C.push(c)}c.push(w);rx=Math.max(rx,w[2])}return C})};
function markLift(L,ws,t,t1){for(const {g,m:m0} of inLift(L,ws))for(const b of (g.tb?clus(m0):[m0]).map(c=>box(c,3,1))){const d=hlRect(g.o.e,(b.x-g.b.x)*L.k,(b.y-g.b.y)*L.k,b.w*L.k,b.h*L.k,t,t1,'mark');d.style.boxShadow=`0 0 0 ${(3/g.sc).toFixed(2)}px #0A5FC4`;d.style.borderRadius=(4/g.sc).toFixed(2)+'px'}}
function wordAt(L,w){const h=inLift(L,[w])[0];if(!h)return null;const g=h.g;return {x:g.x+(w[0]-g.b.x)*L.k*g.sc,y:g.y+((w[1]+w[3])/2-g.b.y)*L.k*g.sc,t1:g.t1}}
// 값 바로 뒤(또는 값 끝)에 붙은 단위
function unitAfter(p,last,txt){const W=P[p].words,a=W[last],cl=s=>String(s).replace(/^[(]/,'').replace(/[,.)\]]+$/,''),same=w=>w&&Math.abs((w[1]+w[3])-(a[1]+a[3]))<(a[3]-a[1]);
 const rest=cl(String(txt).replace(/^[^0-9\-.]*-?[0-9][0-9.,]*/,'')),pre=s=>{for(let n=s.length;n>0;n--)if(UNIT.test(s.slice(0,n)))return s.slice(0,n);return ''};
 let u=pre(rest);if(u)return {unit:u,ws:[]};const b=W[last+1],c=W[last+2];if(!same(b))return null;
 if(rest){u=pre(rest+cl(b[4]))||pre(rest+' '+cl(b[4]));return u?{unit:u,ws:[b]}:null}
 if(same(c)&&UNIT.test(cl(b[4])+' '+cl(c[4])))return {unit:cl(b[4])+' '+cl(c[4]),ws:[b,c]};
 u=pre(cl(b[4]));return u?{unit:u,ws:[b]}:null}

// 표 머리행: 번호·범위는 그대로, 글자("연도", "날짜 | 적요")는 그 글자를 가장 많이 품은 표 줄(여러 줄 머리면 바로 아래 줄까지), 못 찾으면 첫 줄
function headOf(p,hd,all,rowsOf,mh){const R=rowsOf(all),it=[].concat(hd||[]).filter(x=>x!=null&&String(x).trim());if(!it.length)return R[0].ws;
 const nm=it.filter(x=>/^[\d\s,~–—\-.]+$/.test(String(x).normalize('NFKC'))),tx=it.filter(x=>!nm.includes(x)).flatMap(x=>String(x).split(/[|\t]+/)).map(nrm).filter(Boolean);
 let out=[];if(nm.length){try{out=ids(p,nIds(nm))}catch(e){LOG.push(`table: 머리행 번호 ${nm.join(',')}를 못 써서 글자로 찾았어요 (${e.message})`)}}
 if(tx.length){const sc=R.map(r=>{const z=nrm(r.ws.map(w=>w[4]).join(''));return new Set(tx.filter(x=>z.includes(x)||x.length>=4&&[...bigr(x)].filter(g=>z.includes(g)).length>=.7*bigr(x).size))});
  let bi=-1;sc.forEach((m,i)=>{if(m.size&&(bi<0||m.size>sc[bi].size))bi=i});
  if(bi>=0){const got=new Set(sc[bi]),ws=[...R[bi].ws];for(let j=bi+1;j<Math.min(R.length,bi+3);j++){if(R[j].cy-R[j-1].cy>2.2*mh)break;const nw=[...sc[j]].filter(x=>!got.has(x));if(!nw.length)break;nw.forEach(x=>got.add(x));ws.push(...R[j].ws)}
   out=out.concat(ws);if(got.size<tx.length)LOG.push(`table: 머리행 글자 ${tx.length}개 중 ${got.size}개를 표 줄에서 찾았어요`)}
  else LOG.push('table: 머리행 글자를 표에서 못 찾아 첫 줄을 머리행으로 썼어요')}
 return out.length?[...new Set(out)]:R[0].ws}
// ── 표 카드 모드 (4라운드 ⑥): 칸 글자가 폰에서 안 읽히는 표. 쪽 창은 1초 뒤 표만 보이게 접고, 단계마다 행 머리 칩 + "열 머리: 칸" 카드를 쌓는다.
// 카드 글은 원문 낱말을 그대로 이어 쓴다 (AI 글·새 숫자 없음). 2×2 행렬처럼 행 머리(A국 군축)와 열 머리(B국 군축)가 따로 있으면 둘 다 붙는다
// 원문 낱말 → 글: 줄 안은 틈이 있으면 띄우고, 줄이 바뀔 때 한 글자짜리 한글 조각("지"+"급")은 붙인다
// 바로 붙은 작고 낮은(높은) 짧은 낱말은 아래(위) 첨자 표시(_ ^)로 → rich가 sub/sup으로 그린다 (E d → E_d)
const joinW=ws=>{if(!ws.length)return '';let o='',pz='';lineRows(ws,medH(ws)).forEach((r,i)=>{let z='';r.ws.forEach((w,j)=>{if(j){const v=r.ws[j-1],h=v[3]-v[1],g=w[0]-v[2];
  if(g<.3*h&&w[3]-w[1]<.85*h&&/^[A-Za-z0-9\u0370-\u03ff]{1,3}$/.test(w[4])&&/[A-Za-z\u0370-\u03ff)]$/.test(v[4])){const d=(w[1]+w[3])/2-(v[1]+v[3])/2;if(Math.abs(d)>.08*h){z+=(d>0?'_':'^')+(w[4].length>1?`{${w[4]}}`:w[4]);return}}
  if(g>.15*Math.min(w[3]-w[1],h))z+=' '}z+=w[4]});
 // 짧은 두 줄(각 10자 이하: "1"/"31", "(차) 현금"/"(대) 자본금", "자산 증가"/"자본 증가")은 감싼 줄이 아니라 항목이라 ' · '로
 if(i){const a=o.split(' ').pop(),b=z.split(' ')[0],n=x=>x.replace(/\s/g,'').length;o+=/^[가-힣]$/.test(a)||/^[가-힣][.,)]?$/.test(b)?'':n(pz)<=10&&n(z)<=10&&!/^[)\]]/.test(z)&&!/[(\[]$/.test(pz)?' · ':' '}o+=z;pz=z});return o.trim()};
let FOLD=null,LAYK='';
function tableCards({p,k,s,t,steps,all,head,mh,tb,T0,tl,tEnd,sumH}){const W=P[p].words,HS=new Set(head),HR=lineRows(head,mh),bot=HR[HR.length-1].ws;
 // 열: 맨 아래 머리 줄의 낱말 묶음. 열 경계는 이웃 열 사이 가운데. 첫 열보다 왼쪽(1줄 높이 넘게)은 행 머리 칸(-1)
 const C=[];for(const w of [...bot].sort((a,b)=>a[0]-b[0])){const q=C[C.length-1];if(q&&w[0]<=q[1]+.6*mh)q[1]=Math.max(q[1],w[2]);else C.push([w[0],w[2]])}
 // 열 경계: 두 머리 사이에서 몸 낱말이 지나가지 않는 세로 틈(가운데에 가장 가까운 것). 없으면 두 머리 사이 가운데
 // (넓은 열 가운데 맞춘 머리 때문에 "(차) 현금"의 "(차)"가 날짜 열로 가지 않게)
 const SP=[];for(const w of all.filter(w=>!HS.has(w)&&w[2]-w[0]<.4*tb.w).sort((a,b)=>a[0]-b[0])){const q=SP[SP.length-1];if(q&&w[0]<=q[1]+.5*mh)q[1]=Math.max(q[1],w[2]);else SP.push([w[0],w[2]])}
 // 행 머리 칸(-1): 첫 머리 열 가운데보다 왼쪽에 몸 낱말의 세로 틈이 있을 때만 (없으면 첫 열이 곧 행 머리 열: "A → B (A 기준)"이 쪼개지지 않게)
 const GP=SP.slice(1).map((q,i)=>(SP[i][1]+q[0])/2),L0=(g=>g.length?Math.max(...g):-1e9)(GP.filter(x=>x<(C[0][0]+C[0][1])/2&&x>tb.x+mh));
 const R=C.map((c,j)=>{if(j===C.length-1)return 1e9;const a=(c[0]+c[1])/2,b=(C[j+1][0]+C[j+1][1])/2,m=(c[1]+C[j+1][0])/2,g=GP.filter(x=>x>a&&x<b).sort((x,y)=>Math.abs(x-m)-Math.abs(y-m));return g.length?g[0]:m}),Lb=C.map((c,j)=>j?R[j-1]:L0);
 const colOf=w=>{const cx=(w[0]+w[2])/2;if(cx<L0)return -1;const j=R.findIndex(r=>cx<r);return j<0?C.length-1:j};
 const body=all.filter(w=>!HS.has(w)),rc=body.some(w=>colOf(w)<0)?-1:0,cy=w=>(w[1]+w[3])/2;
 // 열 머리 글: 맨 아래 머리 줄의 그 열 + 위 머리 줄 가운데 그 열에 걸친 낱말 (B국처럼 두 열에 걸친 머리는 두 열 모두에)
 // 붙은 괄호·쉼표 낱말(번호 범위 밖)도 같이: "(3, 3)"이 "3, 3"으로, "(거의 없음)"이 "(거의 없음"으로 보이지 않게
 const ext=ws=>{const S=new Set(ws);for(const w of ws){const i=W.indexOf(w);for(const d of [-1,1]){const n=W[i+d];if(n&&!S.has(n)&&/^[()\[\]{}.,·:;'"“”‘’]+$/.test(n[4])&&Math.abs(cy(n)-cy(w))<=.45*mh&&(d>0?n[0]-w[2]:w[0]-n[2])<mh)S.add(n)}}return [...S]};
 // 위 머리 줄은 낱말 묶음(틈 0.6줄 높이)마다, 각 열에 가장 가까운 묶음을 붙인다 (B국처럼 하나뿐이면 모든 열에)
 const sgs=lineRows(head.filter(w=>!bot.includes(w)),mh).map(r=>{const o=[];for(const w of r.ws){const q=o[o.length-1];if(q&&w[0]-q.x1<=.6*mh){q.ws.push(w);q.x1=Math.max(q.x1,w[2])}else o.push({ws:[w],x0:w[0],x1:w[2]})}return o.filter(q=>(q.x0+q.x1)/2>=Math.max(L0,C[0][0]-mh))}).filter(o=>o.length);
 const chW=j=>{const c=(C[j][0]+C[j][1])/2;return ext(sgs.flatMap(o=>o.reduce((a,b)=>Math.abs((b.x0+b.x1)/2-c)<Math.abs((a.x0+a.x1)/2-c)?b:a).ws).concat(bot.filter(w=>colOf(w)===j)))};
 const cor=rc===0?joinW(chW(0)):'',corOk=!!cor&&!/[＼\\/]|구분/.test(cor);
 const xr=[Math.max(L0,tb.x)-2*mh,C[C.length-1][1]+3*mh];
  // 5라운드 ③: 표 밖 낱말(본문 문장·오른쪽 범례)은 칸에 섞지 않고 따로 설명 줄로. 표 개념이 표 범위를 덮으면 그 개념 밖, 아니면 열 범위 밖
  const TB=new Set((P[p].concepts||[]).filter(c=>c&&c.kind==='table'&&c.ids).flatMap(c=>c.ids.map(i=>W[i])).filter(Boolean)),tbOk=all.filter(w=>TB.has(w)).length>=.6*all.length;
  const outT=w=>tbOk?!TB.has(w):w[2]<xr[0]||w[0]>xr[1];
  // 한 행(여러 줄 칸 포함)의 카드: 행 머리 칩 + 열마다 칸
  const rowOf=bw=>{
  let rh=bw.filter(w=>colOf(w)===rc);const y0=Math.min(...bw.map(w=>w[1])),y1=Math.max(...bw.map(w=>w[3]));
  if(!rh.length){rh=body.filter(w=>colOf(w)===rc&&cy(w)>=y0-.6*mh&&cy(w)<=y1+.6*mh);
   if(!rh.length){const m=(y0+y1)/2,c=body.filter(w=>colOf(w)===rc).sort((a,b)=>Math.abs(cy(a)-m)-Math.abs(cy(b)-m));if(c.length&&Math.abs(cy(c[0])-m)<3*mh)rh=c.filter(w=>Math.abs(cy(w)-cy(c[0]))<=.45*mh)}}
  // 더 왼쪽에 있는 바깥 행 머리(A국): 3줄 높이 안
  let ro=[];if(rh.length){const x0=Math.min(...rh.map(w=>w[0])),m=(Math.min(...rh.map(w=>w[1]))+Math.max(...rh.map(w=>w[3])))/2;ro=body.filter(w=>!rh.includes(w)&&w[2]<x0-.3*mh&&Math.abs(cy(w)-m)<3*mh)}
  // 행 머리 글: 가로로 떨어진 묶음(바깥 머리 A국 | 안쪽 머리 군축(협력))을 왼쪽부터
  rh=ro.concat(ext(rh));const XC=[];for(const w of [...rh].sort((a,b)=>a[0]-b[0])){const q=XC[XC.length-1];if(q&&w[0]<=q.x1+mh){q.ws.push(w);q.x1=Math.max(q.x1,w[2])}else XC.push({ws:[w],x1:w[2]})}
  const rt=XC.map(q=>joinW(q.ws)).filter(Boolean).join(' ');
  const by={};for(const w of bw)if(!rh.includes(w)){const j=colOf(w);if(j===rc||j<0)continue;(by[j]=by[j]||[]).push(w)}
  const cells=Object.keys(by).map(Number).sort((a,b)=>a-b).slice(0,5).map(j=>{const hw=chW(j),cw=ext(by[j]);return {hw,h:joinW(hw),v:joinW(cw),ws:cw}});
  return {rh,rt,cells,ws:bw.concat(cells.flatMap(c=>c.ws))}};
 // 단계가 여러 행에 걸치면 행마다 카드 (행 경계는 0.8줄 높이 넘는 틈). 합계·총계 줄은 따로 떼어 맨 끝 카드로
 const SUMR=/^(합계|총계|합산|소계)/;
 const rows=steps.map(({sw})=>{const b0=sw.filter(w=>!HS.has(w)),ox=b0.filter(outT),bw=b0.filter(w=>!outT(w));
  let G=bw.length?mergeRows(lineRows(bw,mh),mh).map(r=>r.ws):[];
  G=G.flatMap(g=>{const L=lineRows(g,mh),si=L.findIndex(r=>SUMR.test(r.ws.map(w=>w[4]).join('')));if(si<0||L.length<2)return [g];const S_=new Set(L[si].ws);return [g.filter(w=>!S_.has(w)),L[si].ws].filter(x=>x.length)});
  const R=G.slice(0,4).map(rowOf);return {R,ox,ws:R.flatMap(r=>r.ws).concat(ox),rh:R.flatMap(r=>r.rh)}});
 // 안전 검사: 열 수가 머리 칸 수와 다르거나(합쳐진 열), 한 칸에 숫자 2개 이상(행·열이 섞임), 괄호가 안 맞으면 카드 대신 행 크롭 확대로 (틀린 카드를 보이지 않는다)
 // 5라운드 검수: 글자만 든 표도 행이 섞인다(델파이법 장점+한계가 머리 없는 칸 하나로). 머리 없는 칸이 있거나 카드 행의 칸 수가 열 수와 다르면(합계 줄은 모자라도 됨) 행 크롭으로
 {const nc=cellGaps(bot)+1,body_=all.filter(w=>!HS.has(w)&&!outT(w)),bc=Math.max(0,...lineRows(body_,mh).map(r=>cellGaps(r.ws)+1)),exp=C.length+(rc<0?1:0);
  const nums=v=>nlist(String(v).replace(/[A-Za-z]\d+/g,' ').replace(/^\(\s*-?[\d.,]+\s*,\s*-?[\d.,]+\s*\)$/,'0')).length,brk=v=>{const z=String(v);return (z.match(/[(\[]/g)||[]).length!==(z.match(/[)\]]/g)||[]).length};
  const ncol=C.length-(rc===0?1:0),cnt=rows.flatMap(r=>r.R).find(q=>q.cells.length>ncol||q.cells.length<ncol&&!SUMR.test(nrm(q.rt)));
  const why=nc!==C.length?`열 ${C.length}개 ≠ 머리 칸 ${nc}개`:bc>exp?`몸 줄 칸 ${bc}개 > 열 ${exp}개`:
   C.length&&rows.some(r=>r.R.some(q=>q.cells.some(c=>!c.h)))?'머리 없는 칸':cnt?`카드 칸 ${cnt.cells.length}개 ≠ 열 ${ncol}개 (${String(cnt.rt).slice(0,12)})`:
   rows.some(r=>r.R.some(q=>q.cells.some(c=>nums(c.v)>=2)))?'한 칸에 숫자 2개 이상':rows.some(r=>r.R.some(q=>brk(q.rt)||q.cells.some(c=>brk(c.v)||brk(c.h))))?'괄호가 안 맞음':'';
  if(why){LOG.push(`table: 카드 모드를 그만두고 행 크롭 확대로 보였어요: ${why} (p${p})`);return null}}
 LAYK='cards';
 // 단계마다 카드 묶음(행 머리 칩 · 칸 카드 · 단계 설명)을 먼저 만들어 높이를 잰다
  const ES=rows.map((r0,i)=>{const st=steps[i].st,E=[];
  for(const r of r0.R){if(r.rt){const e=mk('div','tchip');e.innerHTML=(corOk&&rc===0?`<i>${rich(cor)}</i>`:'')+rich(r.rt);E.push({e,h:e.offsetHeight||estH(r.rt,44,900,28,1.3)})}
   r.cells.forEach(c=>{const e=mk('div','tcell');e.innerHTML=(c.h?`<span class="th">${rich(c.h)}</span>`:'')+`<span class="tv">${rich(c.v)}</span>`;E.push({e,h:e.offsetHeight||(c.h?50:0)+estH(c.v,42,900,32,1.35)})})}
  if(r0.ox.length){const v=joinW(r0.ox),e=mk('div','tcell');e.innerHTML=`<span class="tv">${rich(v)}</span>`;E.push({e,h:e.offsetHeight||estH(v,42,900,32,1.35)})}
  {const e=mk('div','part');e.innerHTML=(OWNN(st.say)?'':`<span class="pn">${i+1}</span>`)+`<span class="pt">${rich(st.say||'')}</span>`;E.push({e,h:e.offsetHeight||Math.max(118,estH(st.say||'',42,832,60,1.45)),pt:1})}
  return E});
 const gap=14,HS_=ES.map(E=>E.reduce((m,x)=>m+x.h,0)+gap*(E.length-1)),need=Math.max(sumH,...HS_);
 // 카메라·창: 표 전체로 확대 → 1초 뒤 창을 카드가 들어갈 만큼만 접는다(세로 화면, 300~707) → 단계마다 그 행으로
 const zt=Math.min(1.6,984/(tb.w*k)),FH=LAND?WH:Math.round(clamp(1720-40-PT-38-40-need,300,WH0));
 camHold(t);camTo(t+.6,p,tb,zoomFor(p,tb,1.6));hl(p,all,t+.5,t+1.4);if(!LAND){FOLD={t:t+1,h:FH};WH=FH}camHold(t+1);camTo(t+1.5,p,tb,zt);
 // 가로 화면: 카드가 쪽 위에 겹치므로 카드가 떠 있는 동안 쪽을 흐린다
 if(LAND&&DK[DK.length-1][0]<=T0[0])DK.push([T0[0],0,0,1,0],[T0[0]+.3,0,0,1,1],[tEnd,0,0,1,1],[tEnd+.3,0,0,1,0]);
 const top=LT()+20,avail=1720-40-top,fly=ws=>{if(TRACK)for(const w of ws){const i=W.indexOf(w);if(i>=0)FLY.push([p,i])}};
 rows.forEach((r,i)=>{const a=T0[i],nx=i<rows.length-1?T0[i+1]:tl,rb=r.ws.length||r.rh.length?box(r.rh.concat(r.ws),6):tb,E=ES[i];
  camHold(a);camTo(a+.4,p,{x:tb.x,w:tb.w,y:rb.y,h:rb.h,cx:tb.cx,cy:rb.cy},zt);
  const hw=r.R.flatMap(q=>q.cells.flatMap(c=>c.hw));hl(p,r.ws,a,nx-.3);hl(p,r.rh.concat(hw),a,nx-.3);fly(r.ws.concat(r.rh,hw));
  const sc=Math.min(1,avail/HS_[i]);let y=top;
  E.forEach((x,j)=>{const yc=y+x.h*sc/2,d=x.pt?.25:j*.12;el(x.e,[[a+d-.01,540,yc+20,sc,0],[a+d+.4,540,yc,sc,1],[nx-.4,540,yc,sc,1],[nx-.05,540,yc,sc,0]],'txt');y+=(x.h+gap)*sc})});
 camHold(tl);camTo(tl+.5,p,tb,zt);
 if(s.sum)text('sum',rich(s.sum),540,top+20+sumH/2,tl,tEnd,960);
 sayAt(s.say,t);return tEnd-t+.3}
const SC={
 // 시작: 훅은 바로(0.15s) · 오늘 볼 자리로 확대·칠하기 · 줄 단위로 들어 올리기
 // 4라운드: AI 라벨은 focus 종류와 맞으면 그대로 쓴다. 분명히 틀릴 때만(라벨은 '표'인데 focus에 표가 없음) 바꾸고, focus가 여러 종류에 걸치면 '오늘의 질문'. focus가 제목뿐이면 그 쪽의 첫 ★ 개념으로 바꾼다.
 // answer {p,ids}(선택): 훅의 답이 있는 원문 자리. 화면에는 안 쓰고, 검사(앞 60% 안에 들어 올렸나)·길이 컷 점수(훅답변)에만 쓴다
 // 0.5초 안에 확대. 표·그림은 낱말로 흩지 않고 통째로 잘라 들어 올린다
 intro(s,t){page(s.p,t);const p=s.p,k=px(p),tr=TRACK;TRACK=0;let fx;try{fx=ixs(p,focusIds(p,s.focus))}finally{TRACK=tr}
  const C=(P[p].concepts||[]).filter(c=>c&&c.ids&&c.ids.length),hit=(c,a)=>{const S=new Set(a);return c.ids.filter(i=>S.has(i)).length};
  const big=c=>/^(equation|table|figure|example)$/.test(c.kind),inH=fx.filter(i=>C.some(c=>c.kind==='heading'&&c.ids.includes(i))).length;
  if(inH>=.6*fx.length){const alt=C.find(c=>c.star&&big(c))||C.find(c=>c.star&&c.kind!=='heading'&&c.kind!=='goal')||C.find(big);
   if(alt){LOG.push(`intro: focus가 제목이라 ★ "${alt.label}"로 바꿨어요`);fx=alt.ids.filter(i=>P[p].words[i])}}
  if(TRACK)for(const i of fx)CV.push([p,i]);
  let best=null;for(const c of C){const n=hit(c,fx);if(n&&(n>=.5*fx.length||n>=.5*c.ids.length)&&(!best||n>best.n||best.c.kind==='heading'))best={c,n}}
  const KL={equation:'오늘 정복할 식',table:'오늘 볼 표',figure:'오늘 볼 그림',example:'오늘 풀 예제',term:'오늘의 핵심 용어',goal:'오늘의 목표',box:'오늘의 핵심',heading:'오늘의 주제'};
  let ws=fx.map(i=>P[p].words[i]);const ai=String(s.label||'').trim(),kd=best&&best.c.kind;
  // focus가 닿은 큰 개념 종류들 (2개 이상이면 섞인 focus)
  const KS=new Set(C.filter(c=>big(c)&&hit(c,fx)).map(c=>c.kind)),mixed=KS.size>=2;
  const bad=!ai?false:/식|공식/.test(ai)?!(KS.has('equation')||ws.some(w=>/[=＝]/.test(w[4]))):/표/.test(ai)?!KS.has('table'):/그림|도식|그래프/.test(ai)?!KS.has('figure'):/예제/.test(ai)?!KS.has('example'):false;
  const lb=ai&&!bad?ai:mixed?'오늘의 질문':kd&&KL[kd]?KL[kd]:ai?'오늘의 질문':'오늘의 핵심';if(ai&&lb!==ai)LOG.push(`intro 라벨 "${ai}" 대신 "${lb}" (focus: ${[...KS].join('·')||kd||'본문'})`);
  // 표·그림: 개념 전체를 한 조각으로
  const whole=kd==='table'||kd==='figure';if(whole){const cw=best.c.ids.map(i=>P[p].words[i]).filter(Boolean);if(TRACK)for(const i of best.c.ids)CV.push([p,i]);ws=[...new Set(ws.concat(cw))]}
  const b=box(ws,8),z=zoomFor(p,b,2.4);
  camHold(t);camTo(t+.5,p,b,z);camHold(t+3.4);camTo(t+4.1,p,b,Math.min(1.4,z));
  hl(p,fx.map(i=>P[p].words[i]),t+.55,t+3.8);
  const Y=LAND?{h:1040,l:1000,top:1080}:{h:LT()+150,l:LT()+40,top:LT()+100};
  if(s.hook)text('hook',rich(s.hook),540,Y.h,t+.15,t+3.7,960,.2);
  lblFit(text('lbl',rich(lb.slice(0,40)),540,Y.l,t+4.1,t+7.6),lb.slice(0,40));
  const Hm=LAND?520:Math.max(300,1720-Y.top-20);
  if(whole){const cb=clipBox(p,box(ws,6,3),ws),sc=Math.min(1000/(cb.w*k),Hm/(cb.h*k),2.4);lift(p,cb,t+3.8,[540,Y.top+cb.h*k*sc/2,sc],t+7.6);dimP(t+3.8,t+4.7)}
  else liftLines(p,ws,t+3.8,t+7.6,{top:Y.top,W:900,Hmax:Hm});
  return 8.2},
 vars(s,t){page(s.p,t);const W=P[s.p].words,its=[],keys=new Set();
  for(const it of (s.items||[]).slice(0,5)){const c0=CV.length;try{
   const sym=Array.from(String(it.sym||'').normalize('NFC').trim()).slice(0,6).join(''),key=String(it.key||'').trim()||keyOf(sym);
   if(!NAME.test(key))throw new Error('변수 이름(key): '+(it.key||it.sym));if(keys.has(key))throw new Error('같은 이름 '+key);
   const sw=ids(s.p,it.symIds);let vw=[],val=null,unit=noU(it.unit).slice(0,10),uIn=false;
   let vt='';if(it.valIds&&it.valIds.length){const vx=ixs(s.p,it.valIds);vw=vx.map(i=>W[i]);vt=vw.map(w=>w[4]).join('');val=it.val!=null?num(it.val):num(vt);
    const u=unitAfter(s.p,vx[vx.length-1],vt);if(u&&(!unit||bare(u.unit)===bare(unit)||magU(u.unit,unit))){unit=u.unit;uIn=true;vw=vw.concat(u.ws)}
    // 값 낱말에 큰 수 단위가 붙어 있는데(3만) 단위에 없으면 앞에 붙인다
    {const mg=bare(vt).match(/^[^\d\-]*-?[\d,.]+(백만|천만|만|천|억|조)/);if(mg&&!MAGR.test(bare(unit))){unit=mg[1]+(unit?' '+unit:'');LOG.push(`vars: 값 "${vt}"의 '${mg[1]}'을 단위에 붙였어요`)}}
    if(MAGR.test(unit))unit=unit.replace(MAGR,'$1 ').trim()}
   else if(it.val!=null)val=num(it.val);
   // 값 조각이 깨끗한가: 숫자(통화 기호·%·단위 허용)만 있고 그 수가 val과 같아야 잘라 온다. 아니면 글자로 친다
   let vok=true;if(vw.length){const z=bare(vt),m=z.match(/^[$₩€£]?-?[\d,]*\.?\d+(.*)$/);let nv=NaN;try{nv=num(vt)}catch(e){}
    vok=!!m&&(!m[1]||m[1]==='%'||UNIT.test(m[1]))&&Math.abs(nv-val)<=1e-9*Math.max(1,Math.abs(val))}
   // coef(선택): 기호에 곱하는 계수 (D = 고정하중, coef 1.2). 이름과 섞지 않게 따로 받는다. 수는 그 쪽 원문에 있어야 보인다
   let coef=it.coef!=null?String(it.coef).trim().slice(0,12):'';if(coef){const pt=nrm(W.map(w=>w?w[4]:'').join(' '));if((coef.match(/\d+(?:\.\d+)?/g)||[]).some(n=>!pt.includes(n))){LOG.push(`vars: 계수 "${coef}"의 수가 원문 쪽에 없어 안 보였어요`);coef=''}}
   keys.add(key);its.push({it,sym,key,sw,vw,val,unit,uIn,vok,coef,dp:dpOf(vt||(it.val!=null?String(it.val):'')),ty:typeable(sym),same:bare(sw.map(w=>w[4]).join(''))===bare(sym)})}catch(e){CV.length=c0;LOG.push(`vars 재료 "${it&&it.sym}"만 뺐어요: ${e.message}`)}}
  if(!its.length)throw new Error('재료 없음');const t0=t+.9,end=t0+its.length*1.7+1.6,ab=box(its.flatMap(x=>x.sw.concat(x.vw)),8);
  camHold(t);camTo(t+.7,s.p,ab,Math.max(1,zoomFor(s.p,ab,1.4)));
  its.forEach((x,n)=>{const ti=t0+n*1.7,y=LT()+95+n*165;if(x.val!=null){V[x.key]=x.val;if(NAME.test(x.sym)&&!(x.sym in V))V[x.sym]=x.val}
   // 칠 수 있는 기호: 원본 식 속 그 글자 자리만 칠하고, 거기서 글자로 바뀌며 카드로 날아간다
   const sb=x.ty?symBox(x.sw,x.sym):null;if(sb)hlBox(s.p,sb,ti,ti+1.2);else hl(s.p,x.sw,ti,ti+1.2);if(x.vw.length)hl(s.p,x.vw,ti,ti+1.2);
   const card=mk('div','vcard');el(card,[[ti+.3,540,y,1,0],[ti+.7,540,y,1,1],[end,540,y,1,1],[end+.4,540,y,1,0]],'txt');
   const nm=mk('div','vname',card);nm.textContent=(x.it.name||'')+(x.unit&&!x.uIn?` (${x.unit})`:'')+(x.coef?` · 계수 ${x.coef}`:'');if(tw(nm.textContent,46)>2*500)nm.style.fontSize='38px';
   // 잘라 온 기호 글자가 sym과 다르면("r)" ≠ "r") 원본을 자르지 않고 기호를 글자로 쓴다
   if(sb)liftTyped(s.p,clipBox(s.p,padB(sb,1.5,1.5),x.sw),ti,[160,y],end,symHTML(x.sym),{F:80,maxW:200});
   else if(x.same)lift(s.p,box(x.sw,3,1.5),ti,[150,y,fitW(s.p,box(x.sw,3,1.5),110,96)],end);else text('vsym',esc(x.sym),150,y,ti+.3,end);
   if(x.vw.length&&x.vok){const vb=box(x.vw,3,1.5);lift(s.p,vb,ti+.35,[915,y,fitW(s.p,vb,250,64)],end)}
   else if(x.vw.length)liftTyped(s.p,clipBox(s.p,box(x.vw,3,1.5),x.vw),ti+.35,[915,y],end,valU(fmt(x.val,x.dp),x.unit),{F:52,cls:'tg tv',maxW:250});
   else if(x.val!=null)text('vval',valU(fmt(x.val,x.dp),x.unit),915,y,ti+.4,end)});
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
  const Y0=LT()+55,LY=LAND?Y0+580:Y0+lines.length*125+90;lines.forEach((ln,i)=>{const d=mk('div','dline'+(i==lines.length-1?' last':''));d.textContent=ln;el(d,[[t+.4+i*1.5,540,Y0+i*125+24,1,0],[t+.85+i*1.5,540,Y0+i*125,1,1],[te+3.6,540,Y0+i*125,1,1],[te+4,540,Y0+i*125,1,0]],'txt')});
  const fp=s.from&&s.from.p;
  if(fp){const ws=ids(fp,s.from.ids),b=box(ws);page(fp,t);hl(fp,ws,te,te+3.4);// ok 글자(42px) 폭만큼 오른쪽을 비우고 남은 칸에 교재 식을 둔다 (겹치지 않게)
   const okS=(s.ok||'교재 공식과 같아요')+' ✓',okF=Math.max(30,Math.min(42,Math.floor(42*520/tw(okS,42)))),ow=tw(okS,okF),lw=1000-ow-30;
   lift(fp,b,te+.4,[40+lw/2,LY,fitW(fp,b,lw,190)],te+3.6);text('ok',esc(okS),1040-ow/2,LY,te+1.4,te+3.6).e.style.fontSize=okF+'px'}
  cap(s.say,t+.4,te+3.6);return lines.length*1.5+4.2},
 // 교재 식·문장을 줄 단위로 들어 올려 조각마다 뜻을 풀어 준다. 장면 자막(say)은 결과가 나올 때부터
 // 5라운드 ①: 바깥 범위가 200단어를 넘으면 버리지 않고 parts 번호의 합집합으로 (steps와 같은 방식). 합집합도 200단어를 넘으면 조각을 앞에서부터 200단어 안으로 묶어
 // 묶음마다 explain을 차례로 이어 붙인다 (expr·then·say는 마지막 묶음에만). 한 장면으로 센다
 explain(s,t){page(s.p,t);let ws;
  try{ws=ids(s.p,s.ids)}catch(e){if(!/범위가 너무 큼/.test(e.message))throw e;
   const PS=(s.parts||[]).slice(0,3).map(x=>({x,k:quiet(()=>ixs(s.p,x&&x.ids))||[]})).filter(q=>q.k.length),n=PS.reduce((m,q)=>m+q.k.length,0);if(!PS.length)throw e;
   if(n<=200){ws=ids(s.p,[...new Set(PS.flatMap(q=>q.k))].sort((a,b)=>a-b).map(String));LOG.push(`explain: 바깥 범위가 너무 커서 조각 번호를 합쳐 다시 잡았어요 (p${s.p})`)}
   else{const G=[];for(const q of PS){const g=G[G.length-1];if(g&&g.n+q.k.length<=200){g.q.push(q);g.n+=q.k.length}else G.push({q:[q],n:q.k.length})}
    if(G.length<2)throw e;LOG.push(`explain: 범위가 너무 커서 조각 ${PS.length}개를 ${G.length}번에 나눠 풀었어요 (p${s.p})`);let d=0;
    G.forEach((g,i)=>{const L=i===G.length-1,o={...s,ids:[...new Set(g.q.flatMap(q=>q.k))].sort((a,b)=>a-b).map(String),parts:g.q.map(q=>q.x)};if(!L){delete o.expr;delete o.as;delete o.unit;delete o.then;delete o.say}d+=SC.explain(o,t+d)});return d}}
  const b=box(ws,8),z=zoomFor(s.p,b,2.2);
  // 조각이 기호 하나(3글자 이하, 예: S·Q*·h)면 그 글자가 들어 올린 줄의 제자리에서 글자로 바뀌어 카드로 날아온다
  const tokOf=pw=>{if(pw.length!==1)return '';const z=bare(pw[0][4]).replace(/^[(\[]+|[)\],.;:]+$/g,'');return Array.from(z).length<=3&&typeable(z)?z:''};
  const parts=(s.parts||[]).slice(0,3).map(pt=>{const pw=ids(s.p,pt.ids);return {pt,pw,tok:tokOf(pw)}});if(!parts.length)throw new Error('조각 없음');
  // 6라운드 ③: 식(expr)이 장면 전체를 버리지 않는다. 식의 숫자가 들어 올린 줄·앞 값에 없으면 그 숫자가 든 원문 줄을 들어 올림에 더하고, 못 찾거나 계산이 안 되면 expr/as/unit만 뺀다
  let EX=s.expr?String(s.expr):'',AS=s.as,UN=s.unit;const fx=FX.get(s)||{};FX.set(s,fx);delete fx.numSrc;delete fx.exprDropped;
  const dropX=why=>{LOG.push(`explain: ${why} → 식만 빼고 조각·then은 보였어요 (p${s.p})`);fx.exprDropped=why;EX='';AS=null;UN=''};
  if(EX){const lit=[...new Set(nlist(EX))].filter(n=>n!==0&&n!==1&&n!==100),seen=new Set([...nlist(ws.map(w=>w[4]).join(' ')),...Object.values(V)]),miss=lit.filter(n=>![...seen].some(v=>Math.abs(v-n)<1e-9));
   if(miss.length){const W=P[s.p].words,SD=new Set(P[s.p].side||[]),have=new Set(ws),i0=W.indexOf(ws[0]),i1=W.indexOf(ws[ws.length-1]),add=new Set();let ok=true;
    for(const n of miss){let bk=-1;W.forEach((w,k)=>{if(!w||SD.has(k)||!nlist(w[4]).some(x=>Math.abs(x-n)<1e-9))return;const d=k<i0?i0-k:k>i1?k-i1:0;if(bk<0||d<(bk<i0?i0-bk:bk>i1?bk-i1:0))bk=k});
     if(bk<0){ok=false;break}const a=W[bk],h=a[3]-a[1],cy=(a[1]+a[3])/2;for(let k=Math.max(0,bk-12);k<=Math.min(W.length-1,bk+12);k++){const w=W[k];if(w&&!SD.has(k)&&!have.has(w)&&Math.abs((w[1]+w[3])/2-cy)<=.45*h)add.add(k)}}
    if(ok&&add.size&&add.size<=40&&ws.length+add.size<=220){if(TRACK)for(const k of add)CV.push([s.p,k]);ws=[...new Set([...ws,...[...add].map(k=>W[k])])].sort((a,b)=>W.indexOf(a)-W.indexOf(b));
     fx.numSrc={nums:miss,fix:'lifted'};LOG.push(`explain: 식의 숫자 ${miss.join(', ')}가 든 원문 줄(${add.size}단어)을 같이 들어 올렸어요 (p${s.p})`)}
    else{fx.numSrc={nums:miss,fix:'dropped'};dropX(`식의 숫자 ${miss.join(', ')}가 원문 쪽에 없어요`)}}}
  if(AS&&!NAME.test(AS)){LOG.push(`explain: as 이름 "${AS}"를 못 써서 '계산하면'으로 보였어요`);AS=null}
  let v=null,vs='';if(EX){try{v=evalExpr(EX,V)}catch(e){dropX('식 계산 실패: '+e.message)}}
  if(EX){
   // 들어 올린 줄에 계산값과 1% 안으로 같은 수가 있으면 교재 수를 그대로 보여 주고 쓴다 (교재 12.24 ↔ 계산 12.25). 식에 직접 쓴 수는 후보에서 뺀다
   const lit=new Set((String(EX).match(/\d+(?:\.\d+)?/g)||[]).map(Number)),cand=(ws.map(w=>w[4]).join(' ').match(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g)||[]).map(z=>({z,n:+z.replace(/,/g,'')})).filter(c=>isFinite(c.n)&&!lit.has(c.n));
   let bc=null;if(v!==0)for(const c of cand){const e=Math.abs(c.n-v)/Math.abs(v);if(e<=.01&&(!bc||e<bc.e))bc={...c,e}}
   // 보여 준 대로 저장한다 (반올림한 수 = 뒤 장면이 쓰는 수)
   if(bc){vs=bc.z;v=bc.n}else{vs=fmtUp(v,dpOf(ws.map(w=>w[4]).join(' '),v));v=+vs.replace(/,/g,'')}}
  const unit=noU(UN).slice(0,10),then=String(s.then||'').trim().slice(0,40);
  const cardH=Math.max(...parts.map(x=>Math.max(118,estH(x.pt.say||'',42,x.tok?710:832,60,1.45)))),thH=then?estH(then,40,960,0,1.4):0,resH=(EX?100:0)+(then?thH+(EX?24:0):0);
  camHold(t);camTo(t+.6,s.p,b,z);camHold(t+1.3);camTo(t+2,s.p,b,Math.min(1.4,z));hl(s.p,ws,t+.5,t+1.5);
  let ti=t+1.6;const T0=parts.map(x=>{const a=ti;ti+=rd(x.pt.say,2.2,3.2);return a}),tr=ti;
  // 6라운드 ⑥: 끝 꼬리 = 식 결과 2.6초(템포 압축 1.8) · then만 1.4초 · 없으면 0.8초 (식 없는 장면의 say는 장면 시작으로 옮겼다)
  // 7라운드: 식 결과가 있으면 say는 예전처럼 결과 카드와 같이 끝에 둔다 (시작에 두면 계산 전에 답을 말한다: s03 '0.43이에요'. 9강 예시 타임라인도 그대로)
  const tEnd=tr+(EX?(TZ?1.8:2.6):then?1.4:.8);
  const L=liftLines(s.p,ws,t+1,tEnd,{top:LT(),Hmax:Math.max(220,1720-LT()-40-Math.max(cardH,resH)),pri:parts.map((x,i)=>({ws:x.pw,t:T0[i]}))});
  // 세로: 카드는 조각 바로 아래에 붙이고, 장면 전체를 run()이 세로 가운데로 옮긴다
  const yc=LAND?(L.bottom+40+1720)/2:L.bottom+40+Math.max(cardH,resH)/2;
  parts.forEach(({pt,pw,tok},i)=>{const a=T0[i],e=i<parts.length-1?T0[i+1]:tr;
   markLift(L,pw,a,e-.35);hl(s.p,pw,a,e-.3);
   const h=tok?inLift(L,pw)[0]:null,sg=!!h;
   const c=mk('div','part'+(sg?' sy':''));c.innerHTML=(OWNN(pt.say)?'':`<span class="pn">${i+1}</span>`)+(sg?'<span class="sg"></span>':'')+`<span class="pt">${rich(pt.say||'')}</span>`;
   if(sg){const g=h.g,sb=symBox(pw,tok),cb=clipBox(s.p,padB(sb,1,1),pw);
    liftTyped(s.p,cb,a+.15,[214,yc],e-.45,symHTML(tok),{F:72,maxW:96,from:{x:g.x+(cb.cx-g.b.x)*L.k*g.sc,y:g.y+(cb.cy-g.b.y)*L.k*g.sc,s:g.sc}})}
   el(c,[[a-.01,540,yc+20,1,0],[a+.4,540,yc,1,1],[e-.4,540,yc,1,1],[e-.05,540,yc,1,0]],'txt')});
  let ry=yc-resH/2;
  // as 기호는 들어 올린 줄에 그 글자가 있을 때만 보인다 (없는 기호를 화면에 새로 만들지 않는다). 없으면 '계산하면'
  const asOn=AS&&(()=>{const a=nrm(AS),tk=ws.map(w=>nrm(w[4]).replace(/^[(\[]+|[)\],.;:=]+$/g,''));return tk.some(x=>x===a||keyOf(x)===AS)||a.length>=2&&nrm(ws.map(w=>w[4]).join('')).includes(a)})();
  if(AS&&!asOn)LOG.push(`explain: as "${AS}"는 들어 올린 줄에 없는 기호라 '계산하면'으로 보였어요`);
  if(EX){if(AS)V[AS]=v;text('res',(asOn?`${esc(AS)} = `:'계산하면 ')+`<b>${esc(vs)}</b>`+(unit?` <i>${esc(unit)}</i>`:''),540,ry+50,tr,tEnd);ry+=124}
  if(then)text('then',rich(then),540,ry+thH/2,tr+(EX?.5:0),tEnd,960);
  if(EX){cap(s.say,tr,tEnd);return tEnd-t+(TZ?.3:.5)}
  sayAt(s.say,t);return tEnd-t+.3},
 // 긴 문장(지문·조문·정의) 한 덩어리를 줄 단위로 들어 올려, 조각마다 쉬운 말로 다시 쓴다. 다시 쓴 줄은 쌓여서 끝에 한눈에 보인다
 rewrite(s,t){page(s.p,t);const ws=ids(s.p,s.ids),b=box(ws,8),z=zoomFor(s.p,b,2);
  const lines=(s.lines||[]).slice(0,4).map(ln=>({ln,pw:ids(s.p,ln.ids)}));if(!lines.length)throw new Error('줄 없음');
  const gp=14,hs=lines.map(x=>Math.max(96,estH(x.ln.plain||'',38,846,44,1.4))),sumH=s.sum?estH(s.sum,44,960,0,1.4):0,stackH=hs.reduce((m,h)=>m+h,0)+gp*(hs.length-1)+(sumH?sumH+28:0);
  camHold(t);camTo(t+.6,s.p,b,z);camHold(t+1.3);camTo(t+2,s.p,b,Math.min(1.4,z));hl(s.p,ws,t+.5,t+1.5);
  let ti=t+1.6;const T0=lines.map(x=>{const a=ti;ti+=rd(x.ln.plain,2,3);return a}),tl=ti,tEnd=tl+(s.sum?(TZ?1.9:2.2):.8);
  const L=liftLines(s.p,ws,t+1,tEnd,{top:LT(),Hmax:Math.max(200,1720-LT()-40-stackH),pri:lines.map((x,i)=>({ws:x.pw,t:T0[i]}))});
  let y=LAND?Math.max(L.bottom+40,(L.bottom+40+1720-stackH)/2):L.bottom+40;const bd=[];
  lines.forEach(({ln,pw},i)=>{const a=T0[i];markLift(L,pw,a,tEnd-.3);hl(s.p,pw,a,tEnd-.3);
   // 번호 배지: 그 범위의 첫 단어 왼쪽. 이미 놓인 배지와 겹치면 오른쪽으로 민다
   // 나눠 들어 올린 경우 배지는 그 조각이 내려갈 때 같이 사라진다
   const w0=wordAt(L,pw[0]);if(w0){const e1=Math.min(tEnd,w0.t1==null?tEnd:w0.t1+.1);let x=w0.x-20,yy=w0.y;while(bd.some(q=>q[2]===e1&&Math.hypot(q[0]-x,q[1]-yy)<40))x+=44;x=Math.max(26,x);bd.push([x,yy,e1]);
    const e=mk('div','bdg');e.textContent=String(i+1);el(e,[[a-.01,x,yy,.5,0],[a+.25,x,yy,1,1],[e1-.3,x,yy,1,1],[e1,x,yy,1,0]],'txt')}
   const r=mk('div','rw');r.innerHTML=(OWNN(ln.plain)?'':'<span class="pn">'+(i+1)+'</span>')+'<span class="pt"></span>';r.querySelector('.pt').innerHTML=rich(ln.plain||'');const yc=y+hs[i]/2;
   el(r,[[a+.2,540,yc+24,1,0],[a+.65,540,yc,1,1],[tEnd,540,yc,1,1],[tEnd+.35,540,yc,1,0]],'txt');y+=hs[i]+gp});
  if(s.sum)text('sum',rich(s.sum),540,y-gp+28+sumH/2,tl,tEnd,960);
  sayAt(s.say,t);return tEnd-t+.3},
 // 구조 펼치기 (법 조문의 항·호, 도식의 칸, 분류표): 머리를 들어 올리고, 가지마다 카메라가 그 자리로 가서 칠한 뒤 가지 칸으로 떼어 온다
 // 가지는 5개까지. 잘라 온 글자가 라벨과 같은(또는 라벨을 품은) 3단어 이하 가지는 뺀다(라벨 중복: 같은 말을 두 번 보여 줄 뿐)
 tree(s,t){page(s.p,t);const rw=ids(s.p,s.root),rb=box(rw,8),rl=box(rw);
  const nodes=[];for(const nd of (s.nodes||[]).slice(0,8)){if(nodes.length>=5)break;const nw=ids(s.p,nd.ids),lb=String(nd.label||'').trim().slice(0,24),a=nrm(nw.map(w=>w[4]).join('')),c=nrm(lb);
   if(nw.length<=3&&c&&a.includes(c)){LOG.push(`tree 가지 "${lb}"를 뺐어요: 라벨 중복 (잘라 온 글자와 같아요)`);continue}nodes.push({nd,nw,lb})}
  if(nodes.length<2)throw new Error('가지 2개 이상');
  camHold(t);camTo(t+.8,s.p,rb,zoomFor(s.p,rb,2));hl(s.p,rw,t+.9,t+2);
  const n=nodes.length,D=TZ?2.5:2.9,t0=t+2.2,tEnd=t0+n*D+.8,gap=n>4?132:n>3?160:190,y0=n>4?1150:1185,ch=n>4?116:n>3?140:165;
  // 뿌리 조각도 글자가 20px보다 작으면(회색 덩어리) 라벨이 있을 때는 띄우지 않고 라벨만 (원문은 쪽 창에서 칠한다)
  const rs=fitW(s.p,rl,940,110),rok=!s.rootLabel||medH(rw)*px(s.p)*rs>=20;if(rok)lift(s.p,rl,t+1.5,[540,s.rootLabel?990:975,rs],tEnd);
  if(s.rootLabel){const rl_=String(s.rootLabel).slice(0,40);lblFit(text('lbl',rich(rl_),540,rok?892:960,t+1.9,tEnd),rl_)}
  const tr=mk('div','trunk');el(tr,[[t0-.01,0,0,1,0],[t0+.2,0,0,1,1],[tEnd,0,0,1,1],[tEnd+.3,0,0,1,0]],'raw');
  tr.style.cssText=`left:66px;top:1035px;width:6px;height:${(n-1)*gap+y0-1035}px`;
  nodes.forEach(({nd,nw,lb},i)=>{const nb=box(nw),ti=t0+i*D,y=y0+i*gap;
   camTo(ti,s.p,nb,zoomFor(s.p,nb,1.9));camHold(ti+D-.5);hl(s.p,nw,ti+.2,ti+D-.3);
   // 4라운드 ⑥: 잘라 온 가지 글자가 22px보다 작으면(회색 덩어리) 조각 대신 가지 설명(say)을 칩으로 쓴다. 라벨은 자르지 않고 글자를 줄인다(2~3줄)
   const fs=fitW(s.p,nb,540,ch-24),thumb=medH(nw)*px(s.p)*fs>=22,sy=String(nd.say||'').trim(),chip=!thumb&&!!sy;
   const card=mk('div','tcard');card.style.height=ch+'px';card.innerHTML='<span class="tb">'+rich(lb)+'</span>'+(chip?'<span class="tsay">'+rich(sy)+'</span>':'');
   {let f=44;while(f>26&&Math.ceil(tw(lb,f)/1.12/(290-36))*f*1.25+24>ch)f-=2;card.firstChild.style.fontSize=f+'px'}
   if(chip){let f=36;while(f>26&&Math.ceil(tw(sy,f)/1.12/540)*f*1.3+20>ch)f-=2;card.lastChild.style.fontSize=f+'px'}
   el(card,[[ti+.3,575,y,1,0],[ti+.7,575,y,1,1],[tEnd,575,y,1,1],[tEnd+.35,575,y,1,0]],'txt');
   if(thumb)lift(s.p,nb,ti+.5,[750,y,fs],tEnd);else{LOG.push(`tree 가지 "${lb}": 조각 글자가 작아서(${(medH(nw)*px(s.p)*fs).toFixed(0)}px) 설명 칩으로 보였어요`)}
   if(!chip)cap(nd.say,ti+.4,ti+D-.15)});
  camHome(tEnd-.8);sayAt(s.say,t,t0+.3);return tEnd-t+.3},
 // 표: 표 전체를 한 덩어리로 들어 올려 폭 1000에 맞춘다. 글자가 너무 작아지면 머리행 + 단계가 가리킨 행만 쌓는다.
 // 그래도 작으면(넓은 표) 단계마다 그 칸들을 열 머리와 함께 따로 잘라 크게 보여 준다(확대 띠). 칸 열은 세로 빈 줄(열 사이 틈)로 찾는다.
 // 단계마다 칸을 칠하고 카드로 설명하며, 앞 단계 표시는 흐리게 남는다. 행 하나만 가리킨 단계는 머리행도 함께 칠한다. 카메라는 표에 머문다
 table(s,t){page(s.p,t);const p=s.p,k=px(p);
  const steps=(s.steps||[]).slice(0,5).map(st=>({st,sw:ids(p,st.ids)}));if(!steps.length)throw new Error('단계 없음');
  let all=ids(p,s.ids);const mh=medH(all),g=mh*k,rowsOf=ws=>{const R=[];for(const w of [...ws].sort((a,b)=>a[1]+a[3]-b[1]-b[3])){const cy=(w[1]+w[3])/2,r=R[R.length-1];if(r&&Math.abs(cy-r.cy)<=.45*mh){r.ws.push(w);r.cy+=(cy-r.cy)/r.ws.length}else R.push({ws:[w],cy})}R.forEach(r=>r.ws.sort((a,b)=>a[0]-b[0]));return R};
  let head=headOf(p,s.head,all,rowsOf,mh);
  // 4라운드 ⑨: 머리행 번호가 몸 행과 겹치면 (머리 두 번 그리기 방지) 머리 낱말이 절반 넘는 줄은 머리로 두고 단계(몸)에서 빼고, 아니면 그 줄을 머리에서 뺀다
  {const H0=new Set(head),SW=new Set(steps.flatMap(x=>x.sw)),AR=rowsOf(all),dr=new Set();
   for(const r of rowsOf(head)){if(!r.ws.some(w=>SW.has(w)))continue;const L=(AR.find(q=>Math.abs(q.cy-r.cy)<=.45*mh)||r).ws;
    if(L.filter(w=>H0.has(w)).length>=.5*L.length){for(const x of steps){const n=x.sw.filter(w=>!H0.has(w));if(n.length&&n.length<x.sw.length)x.sw=n}}else r.ws.forEach(w=>dr.add(w))}
   if(dr.size&&dr.size<head.length){head=head.filter(w=>!dr.has(w));LOG.push(`table: 머리행 번호가 몸 행과 겹쳐서 그 줄은 머리에서 뺐어요 (p${p})`)}}
  const HS=new Set(head),keep=new Set([...head,...steps.flatMap(x=>x.sw)]);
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
  let ti=t+1.6;const T0=steps.map(x=>{const a=ti;ti+=rd(x.st.say,2.4,3.4);return a}),tl=ti,tEnd=tl+(s.sum?(TZ?1.9:2.4):.8);
  const cardH=Math.max(...steps.map(x=>Math.max(118,estH(x.st.say||'',42,832,60,1.45)))),sumH=s.sum?estH(s.sum,44,960,0,1.4):0;
  // 들어 올릴 띠(행 묶음)
  let bands=[{y0:tb.y,y1:tb.y+tb.h,ws:all}],gp=0,Hmax=Math.max(260,1720-LT()-40-Math.max(cardH,sumH));
  const fit=()=>{const hs=bands.reduce((m,b)=>m+b.y1-b.y0,0);return Math.min(1000/(tb.w*k),(Hmax-gp*(bands.length-1))/(hs*k),62/g)};
  // 4라운드 ⑥ 카드 모드: 머리행+단계 행만 들어 올려도 글자가 28px보다 작으면(폰에서 안 읽힘) 칸 글을 카드로 옮긴다
  const dense=()=>{const rg=[head,...steps.map(x=>x.sw)].map(ws=>({y0:Math.min(...ws.map(w=>w[1])),y1:Math.max(...ws.map(w=>w[3]))})).sort((a,b)=>a.y0-b.y0),M=[];
   for(const r of rg){const q=M[M.length-1];if(q&&r.y0<=q.y1+.8*mh)q.y1=Math.max(q.y1,r.y1);else M.push({...r})}
   const py=Math.min(2,.15*mh)+1;return M.map(r=>{const ws=all.filter(w=>{const c=(w[1]+w[3])/2;return c>=r.y0-.2*mh&&c<=r.y1+.2*mh});return {y0:Math.min(...ws.map(w=>w[1]))-py,y1:Math.max(...ws.map(w=>w[3]))+py,ws}})};
  // 5라운드 ③ 행 크롭 확대(RZ): 카드 모드가 안전 검사에 걸린 표. 표 전체는 들어 올리지 않고(쪽 창에서 그 행으로 카메라), 단계마다 머리 줄 + 그 행을 원문 그대로 잘라 글자 28px 이상으로 띄운다
  let RZ=false;
  {const b0=bands;let s1=fit();if(s1*g<34){bands=dense();gp=bands.length>1?10:0;s1=fit()}bands=b0;gp=0;
   if(s1*g<28){LOG.push(`table: 들어 올린 표 글자가 ${(s1*g).toFixed(0)}px라 카드 모드로 보였어요 (p${p})`);const r=tableCards({p,k,s,t,steps,all,head,mh,tb,T0,tl,tEnd,sumH});if(r!=null)return r;RZ=true}}
  const zoom=!RZ&&Math.min(1000/(tb.w*k),62/g)*g<40;let Z=null;
  if(zoom)Hmax=Math.max(200,Hmax-30-200);
  let sc=fit();
  // 촘촘한 표: 머리행 + 단계가 가리킨 행만 (확대 띠를 쓰면 높이가 모자랄 때만)
  if(!RZ&&(zoom?sc<.85*Math.min(1000/(tb.w*k),62/g):sc*g<34)){bands=dense();
   gp=bands.length>1?10:0;sc=fit();if(bands.length<rowsOf(all).length)LOG.push(`table: 표가 촘촘해서 머리행과 단계가 가리킨 줄만 들어 올렸어요 (p${p})`)}
  // 확대 띠: 단계의 칸들을 (열 머리 / 행마다 칸) 격자로 따로 잘라 크게
  if(zoom){Z=steps.map(({sw})=>{const cs=[...new Set(sw.map(spanOf))].sort((a,b)=>a-b),R=mergeRows(rowsOf(sw.filter(w=>!HS.has(w))),mh);
    const hd=cs.map(c=>head.filter(w=>spanOf(w)===c)),grid=R.map(r=>cs.map(c=>r.ws.filter(w=>spanOf(w)===c)));
    const rows=[hd,...grid].filter(r=>r.some(x=>x.length)),bx=ws=>ws.length?clipBox(p,box(ws,4,2),ws):null,B=rows.map(r=>r.map(bx));
    const cw=cs.map((_,j)=>Math.max(...B.map(r=>r[j]?r[j].w:0))),rh=B.map(r=>Math.max(...r.map(b=>b?b.h:0)));
    const zs=Math.min(64/g,940/(k*cw.reduce((m,v)=>m+v,0)+14*(cs.length-1)),300/(k*rh.reduce((m,v)=>m+v,0)+8*(rows.length-1)));
    return {B,cw,rh,zs,H:rh.reduce((m,v)=>m+v*k*zs,0)+8*(rows.length-1),hdRow:hd.some(x=>x.length)}});
   const zH=Math.max(...Z.map(z=>z.H));Hmax=Math.max(200,1720-LT()-40-30-zH-Math.max(cardH,sumH));sc=Math.min(sc,fit())}
  if(RZ){const Hz=Math.max(260,1720-LT()-40-30-Math.max(cardH,sumH)-40);
   // 행이 넓어 28px이 안 되면 칸 틈(1줄 높이)에서 가로로 나눠, 토막마다 (그 범위의 머리 + 행) 크롭을 아래로 쌓는다
   const WX=980*mh/28/1.04;
   Z=steps.map(({sw})=>{const bw=sw.filter(w=>!HS.has(w)),src=bw.length?bw:sw,SG=[];
    for(const w of [...src].sort((a,b)=>a[0]-b[0])){const q=SG[SG.length-1];if(q&&w[0]-q[1]<=mh)q[1]=Math.max(q[1],w[2]);else SG.push([w[0],w[2]])}
    const CK=[];for(const q of SG){const c=CK[CK.length-1];if(c&&q[1]-c[0]<=WX)c[1]=q[1];else CK.push([q[0],q[1]])}
    const R0=mergeRows(rowsOf(src),mh).map(r=>r.ws),RR=[],hd=new Set();
    for(const [x0,x1] of CK){const inX=w=>(w[0]+w[2])/2>=x0-.5&&(w[0]+w[2])/2<=x1+.5,hw=head.filter(w=>inX(w)||CK.length===1&&w[2]>x0-mh&&w[0]<x1+mh);
     if(hw.length){hd.add(RR.length);RR.push({ws:hw,x0,x1})}for(const r of R0){const ws=r.filter(inX);if(ws.length)RR.push({ws,x0,x1})}}
    const B=RR.slice(0,8).map(({ws,x0,x1})=>{const b=box(ws,4,2),a=Math.min(b.x,x0-4),e=Math.max(b.x+b.w,x1+4);return [clipBox(p,{x:a,y:b.y,w:e-a,h:b.h,cx:(a+e)/2,cy:b.cy},ws)]});
    const cw=[Math.max(...B.map(r=>r[0].w))],rh=B.map(r=>r[0].h),zs=Math.min(64/g,980/(k*cw[0]),(Hz-8*(B.length-1))/(k*rh.reduce((m,v)=>m+v,0)));
    if(zs*g<28)LOG.push(`table: 행 크롭 글자가 ${(zs*g).toFixed(0)}px예요 (p${p})`);
    return {B,cw,rh,zs,H:rh.reduce((m,v)=>m+v*k*zs,0)+8*(B.length-1),hdRow:hd.has(0),hd}});bands=[]}
  camHold(t);camTo(t+.6,p,tb,zoomFor(p,tb,1.6));hl(p,all,t+.5,t+1.4);
  const G=[];let y=LT();bands.forEach((bd,i)=>{const b=clipBox(p,{x:tb.x,y:bd.y0,w:tb.w,h:bd.y1-bd.y0,cx:tb.cx,cy:(bd.y0+bd.y1)/2},bd.ws);
   const w=b.w*k*sc,h=b.h*k*sc,o=lift(p,b,t+1+i*.06,[540,y+h/2,sc],tEnd);G.push({o,b,ws:bd.ws,x:540-w/2,y,sc});y+=h+gp});
  const bottom=RZ?LT()-30:y-gp;if(!RZ)dimP(t+1,t+1.9);
  // 칸 묶음(같은 줄에서 붙어 있는 단어)마다 칠한다
  const cellsOf=ws=>rowsOf(ws).flatMap(r=>{const C=[];let c=null,rx=-1e9;for(const w of r.ws){if(!c||w[0]-rx>1.2*mh){c=[];C.push(c)}c.push(w);rx=Math.max(rx,w[2])}return C});
  const paint=(ws,K,cls)=>{const S=new Set(ws);for(const gg of G){const m=gg.ws.filter(w=>S.has(w));for(const c of cellsOf(m)){const cb=box(c,4,1.5),d=hlRect(gg.o.e,(cb.x-gg.b.x)*k,(cb.y-gg.b.y)*k,cb.w*k,cb.h*k,0,0,cls,K);
   if(cls==='mark'){d.style.boxShadow=`0 0 0 ${(3/gg.sc).toFixed(2)}px #0A5FC4`;d.style.borderRadius=(4/gg.sc).toFixed(2)+'px'}}}};
  steps.forEach(({st,sw},i)=>{const a=T0[i],nx=i<steps.length-1?T0[i+1]:tl,last=nx>=tl-1e-6;
   paint(sw,last?[[a,0,0,0,1],[a+.45,1,0,0,1],[tl,1,0,0,1],[tl+.4,1,0,0,.6],[tEnd,1,0,0,.6],[tEnd+.4,1,0,0,0]]:[[a,0,0,0,1],[a+.45,1,0,0,1],[nx,1,0,0,1],[nx+.35,1,0,0,.3],[tl,1,0,0,.3],[tl+.4,1,0,0,.6],[tEnd,1,0,0,.6],[tEnd+.4,1,0,0,0]],'mark');
   hl(p,sw,a,nx-.3);if(RZ){const rb=box(sw,8);camHold(a);camTo(a+.4,p,rb,zoomFor(p,rb,1.6))}
   // 행 하나만 가리키면 머리행도 함께 (무슨 칸인지 보이게)
   if(rowsOf(sw).length===1&&!sw.some(w=>HS.has(w))){const hw=head.filter(w=>AS.has(w));paint(hw,[[a,0,0,0,1],[a+.45,1,0,0,1],[nx-.3,1,0,0,1],[nx+.05,1,0,0,0]],'hl');hl(p,hw,a,nx-.3)}
   let yc=LAND?(bottom+40+1720)/2:bottom+40+cardH/2;
   if(Z){const z=Z[i],tw_=z.cw.reduce((m,v)=>m+v*k*z.zs,0)+14*(z.cw.length-1);let yy=bottom+30;
    z.B.forEach((r,ri)=>{let xx=540-tw_/2;r.forEach((b,j)=>{const W_=z.cw[j]*k*z.zs,H_=z.rh[ri]*k*z.zs;
      if(b){const o=pop(p,b,Math.max(a+.1,t+2)+j*.04,[xx+W_/2,yy+H_/2,z.zs],nx-.45);if(!(z.hd?z.hd.has(ri):ri===0&&z.hdRow))o.e.classList.add('tzc')}xx+=W_+14});yy+=z.rh[ri]*k*z.zs+8});
    yc=LAND?(yy+22+1720)/2:yy+22+cardH/2}
   const c=mk('div','part');c.innerHTML=(OWNN(st.say)?'':`<span class="pn">${i+1}</span>`)+`<span class="pt">${rich(st.say||'')}</span>`;
   el(c,[[a-.01,540,yc+20,1,0],[a+.4,540,yc,1,1],[nx-.4,540,yc,1,1],[nx-.05,540,yc,1,0]],'txt')});
  if(s.sum)text('sum',rich(s.sum),540,LAND?(bottom+40+1720)/2:bottom+40+sumH/2,tl,tEnd,960);
  sayAt(s.say,t);return tEnd-t+.3},
 // 단계 따라가기 (흐름도·그림): 들어 올리지 않고 원본 그림 위에서 진행한다. 단계마다 번호 배지 + 칠하기, 앞 단계에서 화살표,
 // 아래에 지금 단계 카드. 라벨 칩이 한 줄로 쌓여 끝에는 전체 흐름이 한 줄로 남는다
 // 바깥 범위가 200단어를 넘으면(그림 + 예제처럼 두 블록에 걸침) 버리지 않고 단계 번호의 합집합으로 다시 잡는다
 steps(s,t){page(s.p,t);const p=s.p,k=px(p);let rg;try{rg=ids(p,s.ids)}catch(e){if(!/범위가 너무 큼/.test(e.message))throw e;rg=ids(p,(s.steps||[]).slice(0,6).flatMap(x=>[].concat(x&&x.ids||[])));LOG.push(`steps: 바깥 범위가 너무 커서 단계 번호를 합쳐 다시 잡았어요 (p${p})`)}
  const rb=box(rg,8),z=zoomFor(p,rb,2.4);
  // 라벨은 자르지 않는다 (칩 글자를 줄이고 두 줄까지, 4라운드 ⑨). 라벨이 ①·숫자로 시작하면 번호 배지를 따로 달지 않는다
  const st=(s.steps||[]).slice(0,6).map(x=>{const lb=String(x.label||'').trim().slice(0,30);return {x,sw:ids(p,x.ids),lb,own:LBN(lb)}});if(st.length<2)throw new Error('단계 2개 이상');
  camHold(t);camTo(t+.6,p,rb,z);
  // 그림 블록: 단계 낱말의 60% 이상이 든 그림 개념 (그 단계는 아래 빈 칸에 크게 잘라 띄운다)
  const W_=P[p].words,FG=(P[p].concepts||[]).filter(c=>c&&c.kind==='figure'&&c.ids&&c.ids.length).map(c=>({c,S:new Set(c.ids.map(i=>W_[i]).filter(Boolean))}));
  st.forEach(q=>{const f=FG.find(g=>q.sw.filter(w=>g.S.has(w)).length>=.6*q.sw.length);if(f)q.fg=[...f.S]});
  let ti=t+1;const T0=st.map(x=>{const a=ti;ti+=TZ?clamp(1.4+String(x.x.say||'').length*.055,2.4,3.1):rd(x.x.say,2.6,3.6);return a}),tl=ti,tEnd=tl+(TZ?1.2:1.6),pe=PG[p].e,u=1/z;
  // 라벨 칩 줄: 실제 폭을 재서 980px을 넘으면 글자를 줄이고(32px까지), 그래도 넘으면 두 줄로 감싼다 (칩이 화면 밖으로 잘리지 않게)
  const chips=mk('div','schips'),tot=f=>st.reduce((m,x)=>m+tw(x.lb||'·',f)+f*1.1,0)+(st.length-1)*f*1.3;
  chips.innerHTML=st.map((x,i)=>(i?'<i>→</i>':'')+`<span>${x.own&&x.lb?'':`<b>${i+1}</b>`}<span class="cl">${rich(x.lb||'')}</span></span>`).join('');
  const cw=f=>{chips.style.fontSize=f+'px';return Math.max(chips.offsetWidth,chips.scrollWidth)||tot(f)};let f=44;while(f>32&&cw(f)>980)f-=2;
  if(cw(f)>980){f=38;chips.classList.add('wrap');cw(f)}
  const chH=chips.offsetHeight||(chips.classList.contains('wrap')?2.6:1.4)*f,chY=LAND?930:LT()+30+chH/2;
  const CH=[...chips.querySelectorAll(':scope>span')],AR=[...chips.querySelectorAll(':scope>i')];
  el(chips,[[T0[0]-.01,540,chY,1,0],[T0[0]+.3,540,chY,1,1],[tEnd,540,chY,1,1],[tEnd+.35,540,chY,1,0]],'txt');
  // 지금 단계 카드: 실제 높이를 재서 칩 줄 바로 아래에 (가장 큰 카드 기준으로 가운데)
  const cards=LAND?[]:st.map(({x,lb,own},i)=>{const c=mk('div','stcard');c.innerHTML=`<div class="sh">${own&&lb?'':`<span class="pn">${i+1}</span>`}<span class="lb">${rich(lb)}</span></div><div class="sy">${rich(x.say||'')}</div>`;return c});
  const cdH=Math.max(0,...cards.map((c,i)=>c.offsetHeight||(150+estH(st[i].x.say||'',42,904,0,1.45)))),cdY=chY+chH/2+40+cdH/2;
  EL.push({mode:'fn',draw(tt){CH.forEach((c,i)=>{c.style.opacity=tt>=T0[i]?1:0;c.classList.toggle('on',tt>=T0[i]&&(tt<(T0[i+1]??tl)||tt>=tl))});AR.forEach((a,i)=>a.style.opacity=tt>=T0[i+1]?1:0)}});
  const WW=P[p].words.filter(Boolean),WB=WW.map(w=>[w[0]*k-2,w[1]*k-1,w[2]*k+2,w[3]*k+1,w[4]]),vwOf=()=>{const c=CAM[CAM.length-1],sc_=c[3];return {l:-c[1]/sc_,t:-c[2]/sc_,r:(1000-c[1])/sc_,b:(WH-c[2])/sc_}};
  const bd=[],B=st.map(x=>{const b=box(x.sw,3,1.5);return {x:b.x*k,y:b.y*k,w:b.w*k,h:b.h*k,cx:b.cx*k,cy:b.cy*k}});
  st.forEach(({x,sw,lb,fg},i)=>{const a=T0[i],nx=i<st.length-1?T0[i+1]:tl;
   // 4라운드 ⑥: 단계마다 카메라가 그 단계 상자로 (창 높이의 60% 이상이 되게, 폭이 먼저 차면 거기까지). 배지·화살표 크기는 그 배율로
   {const bi=box(sw,8);camHold(a);camTo(a+.5,p,bi,clamp(.6*WH/Math.max(1,bi.h*k),z,3.2))}const u=1/CAM[CAM.length-1][3];
   // 그림 블록 단계: 그 줄(그림 폭 전체, 위아래 0.8줄 여유)을 잘라 카드 아래 빈 칸에 크게 띄운다 (다음 단계 전에 사라진다)
   if(!LAND&&fg){const m_=medH(sw),sb=box(sw,0,0),fb=box(fg,0,0),band=P[p].words.filter(w=>w&&(w[1]+w[3])/2>=sb.y&&(w[1]+w[3])/2<=sb.y+sb.h&&w[0]>=fb.x-1&&w[2]<=fb.x+fb.w+1);
    const cb=clipBox(p,{x:fb.x-4,y:sb.y-.8*m_,w:fb.w+8,h:sb.h+1.6*m_,cx:fb.cx,cy:sb.cy},sw.concat(band)),top=cdY+cdH/2+36,H=1700-top;
    // 창 안 배율보다 1.3배 이상 커질 때만 (같은 크기 사본은 군더더기)
    const sc=Math.min(1000/(cb.w*k),H/(cb.h*k),3);if(H>=140&&sc>=1.3/u){lift(p,cb,a+.3,[540,top+cb.h*k*sc/2,sc],Math.max(a+1.3,nx-.5))}}
   for(const w of sw)hlRect(pe,w[0]*k-3,w[1]*k,(w[2]-w[0])*k+6,(w[3]-w[1])*k,0,0,'hl',[[a+.2,0,0,0,1],[a+.65,1,0,0,1],[nx,1,0,0,1],[nx+.35,1,0,0,.45],[tEnd,1,0,0,.45],[tEnd+.4,1,0,0,0]]);
   // 번호 배지: 그 단계 상자 왼쪽 (화면에서 50px이 되게 카메라 배율로 나눈다), 겹치면 오른쪽으로
   // 그림에 이미 같은 번호(1, ①)만 있는 단계면 배지를 또 달지 않는다
   const own=st[i].own&&!!lb||new RegExp('^[('+(i+1)+String.fromCharCode(0x2460+i)+')]+$').test(nrm(sw.map(w=>w[4]).join('')));
   // 카메라가 당겨져 쪽 왼쪽 끝이 창 밖이면 배지를 창 안쪽(보이는 왼쪽 끝 + 30)에 둔다
   // 배지 자리 (4라운드 검증): 상자 왼쪽 여백 → 위 → 오른쪽 → 아래 중 창 안에 들고 낱말 상자·다른 배지와 안 겹치는 첫 곳. 없으면 창 안 첫 곳에 0.7배로
   const VW=vwOf(),bR=27*u,Bi=B[i],cand=[[Bi.x-bR-4*u,Bi.cy],[Bi.x+bR,Bi.y-bR-3*u],[Bi.x+Bi.w+bR+4*u,Bi.cy],[Bi.x+bR,Bi.y+Bi.h+bR+3*u],[Bi.x-bR-4*u,Bi.y-bR]];
   const inV=([x,y])=>x-bR>=VW.l&&x+bR<=VW.r&&y-bR>=VW.t&&y+bR<=VW.b,hit=([x,y],r)=>bd.some(q=>Math.hypot(q[0]-x,q[1]-y)<2*r)||WB.some(w=>x+r>w[0]&&x-r<w[2]&&y+r>w[1]&&y-r<w[3]);
   let bp=cand.find(c=>inV(c)&&!hit(c,bR)),bs=u;if(!bp){bp=cand.find(c=>inV(c)&&!hit(c,.7*bR))||cand.find(inV)||[clamp(Bi.x-bR,VW.l+bR,VW.r-bR),clamp(Bi.cy,VW.t+bR,VW.b-bR)];bs=.7*u}
   const [bx,by]=bp;if(!own)bd.push([bx,by]);
   const e=own?null:mk('div','sbdg',pe);if(e){e.textContent=String(i+1);e.style.transform=`translate(${bx}px,${by}px) translate(-50%,-50%) scale(${bs.toFixed(3)})`;
   el(e,[[a,0,0,1,0],[a+.25,0,0,1,1],[tEnd,0,0,1,1],[tEnd+.4,0,0,1,0]],'raw')}
   // 앞 단계 상자 가장자리 → 이 단계 상자 가장자리 화살표 (선이 그려진 뒤 화살촉)
   if(i){const A=B[i-1],C=B[i],dx=C.cx-A.cx,dy=C.cy-A.cy,m=6*u,ex=(P_,s_)=>Math.min((P_.w/2+m)/Math.max(1e-6,Math.abs(dx)),(P_.h/2+m)/Math.max(1e-6,Math.abs(dy))),t1=ex(A),t2=1-ex(C);
    const x1_=A.cx+dx*t1,y1_=A.cy+dy*t1,x2_=A.cx+dx*t2,y2_=A.cy+dy*t2,VW=vwOf(),inW=(x,y)=>x>=VW.l&&x<=VW.r&&y>=VW.t&&y<=VW.b,SW=new Set(st[i-1].sw.concat(st[i].sw));
    // 선분이 지나는 낱말 상자 (두 단계 낱말 빼고): 숫자 든 낱말 1개나 낱말 4개 이상이면 본문을 긋는 셈이라 뺀다
    const cr=WB.filter((w,j)=>!SW.has(WW[j])&&segBox(x1_,y1_,x2_,y2_,w)),arOk=!cr.some(w=>/\d/.test(w[4]))&&cr.length<4,aa=inW(x1_,y1_)&&inW(x2_,y2_)?a:tl+.4;// 단계 확대 창 밖에서 시작하면 끝 전체 보기에서 긋는다
    if(t2-t1>.04&&arOk){const x1=x1_,y1=y1_,x2=x2_,y2=y2_,an=Math.atan2(y2-y1,x2-x1),hs=16*u,ln=Math.hypot(x2-x1,y2-y1),xe=x2-Math.cos(an)*hs*.8,ye=y2-Math.sin(an)*hs*.8;
     const sv=document.createElementNS('http://www.w3.org/2000/svg','svg');sv.setAttribute('class','sarw');sv.setAttribute('width',1000);sv.setAttribute('height',ph(p));sv.setAttribute('overflow','visible');pe.appendChild(sv);
     const hd=[[x2,y2],[x2-Math.cos(an-.45)*hs,y2-Math.sin(an-.45)*hs],[x2-Math.cos(an+.45)*hs,y2-Math.sin(an+.45)*hs]].map(q=>q.map(v=>v.toFixed(1)).join(',')).join(' ');
     sv.innerHTML=`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${xe.toFixed(1)}" y2="${ye.toFixed(1)}" stroke="#E5303E" stroke-width="${(5*u).toFixed(2)}" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/><polygon points="${hd}" fill="#E5303E" opacity="0"/>`;
     const L_=sv.querySelector('line'),H_=sv.querySelector('polygon');
     EL.push({mode:'fn',draw(tt){const q=clamp((tt-aa)/.5);L_.style.strokeDashoffset=1-ease(q);H_.setAttribute('opacity',q>=1?1:0);sv.style.opacity=tt<aa||tt>tEnd+.4?0:tt>tEnd?1-(tt-tEnd)/.4:aa===a&&tt>nx+.35?.55:1}})}}
   // 지금 단계 카드 (가로 무대에서는 쪽을 가리지 않게 자막으로)
   if(LAND)cap((lb?`**${lb}** · `:'')+(x.say||''),a+.2,nx-.1);
   else el(cards[i],[[a+.15,540,cdY+20,1,0],[a+.55,540,cdY,1,1],[nx-.35,540,cdY,1,1],[nx,540,cdY,1,0]],'txt')});
  // 끝: 전체 흐름이 보이게 처음 배율로 돌아온다
  camHold(tl);camTo(tl+.6,p,rb,z);
  // 가로 화면은 단계 카드가 자막이라 장면 say는 끝에 (겹치지 않게)
  if(LAND)cap(s.say,tl,tEnd);else sayAt(s.say,t);return tEnd-t+.3},
 // 퀴즈: 보기 순서는 엔진이 섞는다(문제 글로 정해지는 고정 순서) · 힌트에 정답 글자가 있으면 답할 때까지 가린다
 // 답한 뒤 해설(why)은 max(2.5초, 글자수/12초) 동안 보인다 · 게이트에 걸리면 힌트를 앞 장면이 짚은 자리로 다시 이어 본 뒤에야 뺀다
 quiz(s,t){const c0=(s.choices||[]).slice(0,4).map(String),a0=+s.answer;if(!(a0>=0&&a0<c0.length))throw new Error('정답 번호');let BR=null;
  {let g=quizGate(s,c0,a0);if(!g.ok){const h=relink(s,c0,a0);if(h){LOG.push(`퀴즈 힌트를 앞 장면이 짚은 자리 p${h.p} ${h.ids[0]}로 다시 이었어요 (${g.why})`);s.hint=h;g=quizGate(s,c0,a0)}}
   // 5라운드 ⑤: 그래도 걸리면 버리지 않고, 힌트 자리를 퀴즈 바로 앞에서 원문 그대로 짧게 들어 올린다 (새 글 없음, 정답 낱말은 가림)
   if(!g.ok){BR=bridge(s,c0,a0,t);if(BR){LOG.push(`퀴즈 게이트에 걸려서(${g.why}) 힌트 자리를 퀴즈 앞에 ${BR.d.toFixed(1)}초 먼저 짚었어요`);t+=BR.d}else throw new Error('퀴즈 게이트: '+g.why)}}
  const rnd=seeded(s.q||''),ord=c0.map((_,i)=>i);for(let i=ord.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[ord[i],ord[j]]=[ord[j],ord[i]]}
  const cs=ord.map(i=>c0[i]),ans=ord.indexOf(a0),masks=[],wv=Math.max(2.5,String(s.why||'').length/12),d=(s.hint&&s.hint.p!=null&&P[s.hint.p]?1.2:0)+.6+wv+.5,te=t+d-.5;let hint=null;
  if(s.hint&&s.hint.p!=null&&P[s.hint.p]){const hp=s.hint.p,hw=ids(hp,s.hint.ids);page(hp,t);
   // 앞 퀴즈의 흐림이 아직 걷히는 중이면(퀴즈 2개 연속) 그 걷힘을 지우고 흐림을 이어 간다 → 키프레임 시간이 거꾸로 가지 않게
   let dk=0;while(DK.length>1&&DK[DK.length-1][0]>t){DK.pop();dk=1}DK.push([t,0,0,1,dk],[t+.5,0,0,1,1],[te,0,0,1,1],[te+.4,0,0,1,0]);
   // 힌트는 퀴즈 칸의 "힌트 보기"를 눌러야 보인다 (12/3 사용자: 바로 보이면 답을 알려 주는 셈)
   const ht=text('hint','힌트!',540,250,t+.3,te);
   hint=liftLines(hp,hw,t+.2,te,{top:330,W:900,Hmax:520,minG:40,dim:false});[ht.e,...hint.G.map(g=>g.o.e)].forEach(e=>e.classList.add('hintgate'));
   const hit=ansHit(hw,c0,a0);masks.push(...maskL(hint,hit));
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
  EL.push({mode:'fn',reset(){G.picked=-1;if(hbtn){hbtn.style.display='';LAY.querySelectorAll('.hintgate').forEach(x=>x.classList.remove('on'))}},draw(tt){if(tt<t1)G.picked=-1;// 퀴즈 칸·해설은 장면 끝(te)에 걷힌다 (다음 장면에 남지 않게)
   const o=Math.min(clamp((tt-t1)/.4),1-clamp((tt-te)/.35));q.style.opacity=o;q.style.transform=`translateY(${(1-o)*30}px)`+(LAND?` scale(${OS})`:'');q.style.pointerEvents=o>.5?'auto':'none';
   const rv=G.picked>=0;bs.forEach((bt,i)=>{bt.className=rv?(i===ans?'ok':i===G.picked?'no':'rest'):'';const em=bt.querySelector('em');em.textContent=rv?(i===ans?'정답':i===G.picked?'내 답':''):''});
   masks.forEach(m=>m.style.opacity=rv?0:1);if(!rv)QZ=Math.max(QZ,o);q.classList.toggle('done',rv);why.style.opacity=rv?1:0}});
  // 세로: 칸 높이를 재서(해설 자리 포함: why는 투명해도 자리를 차지한다) 1880 안에 들게 한다. 넘치면 글자를 줄이고(cmp), 그래도 넘치면 위로 올린다(힌트 조각 아래까지)
  let qt=940;if(!LAND){const QB=1880,mH=()=>q.offsetHeight||0;if(qt+mH()>QB)q.classList.add('cmp');const lo=hint?Math.min(qt,hint.bottom+30):200;if(qt+mH()>QB)qt=Math.max(lo,QB-mH());
   if(qt+mH()>QB)LOG.push(`퀴즈 칸이 길어서 아래가 ${Math.round(qt+mH()-QB)}px 넘쳐요`)}
  if(BR)masks.push(...BR.ms);
  q.style.top=qt+'px';if(LAND){const [qx,qy]=om(56,940);q.style.left=qx+'px';q.style.top=qy+'px';q.style.transformOrigin='0 0'}return d+(BR?BR.d:0)}
};
// 힌트 글 가운데 정답이 보이는 낱말 (답할 때까지 가린다)
// 정답이 수면("0보다 크다"의 0) 그 수가 든 낱말도 (다른 보기에 같은 수가 있으면 뺀다)
function ansHit(hw,c0,a0){const C=nrm(c0[a0]),oth=c0.filter((_,i)=>i!==a0).map(nrm),tk=keyToks(c0[a0]).filter(x=>!oth.some(o=>o.includes(x)));
 const on=new Set(c0.filter((_,i)=>i!==a0).flatMap(x=>nlist(x).map(String))),nm=nouns(c0[a0]).filter(x=>/^\d/.test(x)&&!on.has(x));
 return hw.filter(w=>{const n=nrm(w[4]);return nm.length&&nlist(w[4]).some(v=>nm.includes(String(v)))||n.length>=2&&(C.length>=2&&n.includes(C)&&!oth.some(o=>o.length>C.length&&n.includes(o))||tk.some(x=>n.includes(x)))})}
function maskL(L,hit){const o=[];for(const {g,m} of inLift(L,hit))for(const w of m){const d=mk('div','qmask',g.o.e);d.style.cssText=`left:${(w[0]-g.b.x)*L.k-2}px;top:${(w[1]-g.b.y)*L.k-1}px;width:${(w[2]-w[0])*L.k+4}px;height:${(w[3]-w[1])*L.k+2}px`;o.push(d)}return o}
// 힌트 브리지 (2초): 힌트 자리로 확대·칠하고 줄 단위로 들어 올린다. 60단어 넘는 힌트·없는 쪽이면 못 한다(null)
function bridge(s,c0,a0,t){const hp=s.hint&&s.hint.p;if(hp==null||!P[hp])return null;const tr=TRACK;TRACK=0;let hw=null;try{hw=ids(hp,s.hint.ids)}catch(e){}TRACK=tr;if(!hw||!hw.length||hw.length>60)return null;
 if(TRACK)for(const w of hw)CV.push([hp,P[hp].words.indexOf(w)]);
 const D=2.2,b=box(hw,8);page(hp,t);camHold(t);camTo(t+.4,hp,b,zoomFor(hp,b,1.8));hl(hp,hw,t+.3,t+D-.3);
 const L=liftLines(hp,hw,t+.4,t+D-.4,{top:LT(),W:900,Hmax:Math.max(220,1720-LT()-160)});
 const lb=text('lbl','퀴즈 전에 이 자리를 볼게요',540,Math.min(1680,L.bottom+70),t+.5,t+D-.4);lblFit(lb,'퀴즈 전에 이 자리를 볼게요');
 return {d:D,ms:maskL(L,ansHit(hw,c0,a0))}}

// ── 퀴즈 게이트: 앞 장면(퀴즈 말고)에서 가르친 것만 묻는다. 통과 조건(둘 중 하나)
// ① hint.ids의 50% 이상을 앞 장면이 실제로 짚었다(CVB: 칠하기·들어 올리기한 단어) ② 정답의 핵심 낱말(2글자 이상 명사 줄기, 다른 보기에도 있는 말은 뺌)의 절반 이상이 앞 장면 글(say·then·sum·plain…)에 나온다
const jm=s=>String(s).normalize('NFD');
const tokHit=(x,ET,BJ)=>{if(x.length>=3&&BJ.includes(x))return true;const X=jm(x);for(const y of ET){if(y===x)return true;const Y=jm(y);let c=0;while(c<X.length&&c<Y.length&&X[c]===Y[c])c++;if(c>=4&&c>=X.length-3&&Y.length>=X.length-3)return true}return false};
// 용언만 뺀다: 여러 글자 어미(한다·된다·하고·해서·어서…)이거나 3글자 이상이 '다'로 끝나는 말. 수요·재고·무게·토지·손익계산서 같은 명사는 남긴다
const VEND=/(한다|된다|진다|난다|있다|없다|니다|하고|하며|하면|하지|하게|해서|해요|되고|되며|되면|돼서|어서|아서|라서|으면|어요|아요|세요)$/;
const numT=x=>{const m=String(x).normalize('NFKC').match(/^-?\d[\d,]*(?:\.\d+)?/);return m?String(+m[0].replace(/,/g,'')):null};
const nouns=s=>String(s||'').normalize('NFKC').replace(/(\d),(\d{3})/g,'$1$2').split(/[\s,·()\[\]'"“”‘’!?/]+/).flatMap(x=>{const n=numT(x);if(n!=null)return [n];
 const y=stem(nrm(x)).replace(/(마다|까지|부터|보다|처럼|만큼)$/,'');return y.length>=2&&!(VEND.test(y)||y.length>=3&&/[가-힣]다$/.test(y))?[y]:[]});
function quizGate(s,c0,a0){let fr=null,why=[];
 if(s.hint&&s.hint.p!=null&&P[s.hint.p]){const tr=TRACK;TRACK=0;try{const hx=ixs(s.hint.p,s.hint.ids);fr=hx.filter(k=>CVB.has(s.hint.p+':'+k)).length/hx.length}catch(e){why.push('힌트 번호: '+e.message)}TRACK=tr;
  if(fr!=null){if(fr>=.5)return {ok:true};why.push(`힌트 단어 ${Math.round(fr*100)}%만 앞 장면에서 짚음`)}}
 const oth=new Set(c0.filter((_,i)=>i!==a0).flatMap(nouns)),all=nouns(c0[a0]),nn=all.filter(x=>!oth.has(x)),N=nn.length?nn:all;
 if(N.length){const BJ=nrm(TXB.join(' ')),ET=new Set([...keyToks(TXB.join(' ')),...nlist(TXB.join(' ')).map(String)]),hit=N.filter(x=>/^\d/.test(x)?ET.has(x):tokHit(x,ET,BJ));if(hit.length>=Math.ceil(N.length/2))return {ok:true};
  why.push(`정답 낱말 ${N.join('·')} 중 앞 장면 글에 나온 것 ${hit.length}개`)}else why.push('정답에 비교할 낱말 없음');
 return {ok:false,why:why.join(' / ')}}

// 게이트 실패 → 힌트를 앞 장면이 이미 짚은 자리(CVB) 가운데 정답 핵심 낱말이 든 단어로 다시 잇는다. 원래 힌트와 가장 가까운 것 (같은 쪽 먼저),
// 그 단어 앞뒤로 짚은 단어가 이어지는 만큼(±6). 정답에 명사가 없으면(예: "줄어든다") 잇지 않는다
const quiet=f=>{const tr=TRACK;TRACK=0;try{return f()}catch(e){return null}finally{TRACK=tr}};
// 5라운드 ⑤: 원래 힌트와 같은 절(secMap) 안에서만 옮긴다. 정답 명사가 2개 이상이면 옮길 자리 글에 2개 이상 나와야 한다 (다른 개념 쪽으로 잇지 않게)
function relink(s,c0,a0){const oth=new Set(c0.filter((_,i)=>i!==a0).flatMap(nouns)),all=nouns(c0[a0]),nn=all.filter(x=>!oth.has(x)),N=nn.length?nn:all;if(!N.length)return null;
 const hp=s.hint&&s.hint.p!=null&&P[s.hint.p]?String(s.hint.p):null,hx=hp?quiet(()=>ixs(hp,s.hint.ids)):null,hm=hx&&hx.length?(hx[0]+hx[hx.length-1])/2:0,hs=hx&&hx.length?SECF(hp,hx[0]):null;
 const has=(w,x)=>/^\d/.test(x)?nlist(w[4]).map(String).includes(x):nrm(w[4]).includes(x),C=[];
 for(const key of CVB){const [p,ks]=key.split(':'),k=+ks,w=P[p]&&P[p].words[k];if(!w)continue;if(nrm(w[4]).length<2&&!/\d/.test(w[4])||!N.some(x=>has(w,x)))continue;
  if(hs!=null&&SECF(p,k)!==hs)continue;C.push({p,k,dd:p===hp?Math.abs(k-hm):1e6+k})}
 for(const {p,k} of C.sort((x,y)=>x.dd-y.dd)){let a=k,b=k;while(a>k-6&&CVB.has(p+':'+(a-1)))a--;while(b<k+6&&CVB.has(p+':'+(b+1)))b++;
  const ws=P[p].words.slice(a,b+1).filter(Boolean),n=N.filter(x=>ws.some(w=>has(w,x))).length;if(n<Math.min(2,N.length))continue;
  return {p:isNaN(+p)?p:+p,ids:[`${a}-${b}`]}}
 return null}

// ── 빌드 검사기: AI를 다시 부르지 않고 LOG에 경고만 남긴다 ──
const SKIPK=/^(type|p|ids|symIds|valIds|focus|root|head|expr|answer|x|range|key|unit|mark|xunit)$/;
function txtOf(o,acc=[]){if(o==null)return acc;if(typeof o==='string'){acc.push(o);return acc}if(typeof o!=='object')return acc;
 if(Array.isArray(o)){o.forEach(v=>txtOf(v,acc));return acc}for(const k in o)if(!SKIPK.test(k)&&k!=='hint')txtOf(o[k],acc);return acc}
const ownTxt=s=>txtOf(s).join(' ');
function srcTxt(s){try{if(s.type==='intro')return ids(s.p,s.focus).map(w=>w[4]).join(' ');if(s.type==='tree')return ids(s.p,[].concat(s.root||[],...(s.nodes||[]).map(n=>n.ids||[]))).map(w=>w[4]).join(' ');
 if(s.ids&&s.p!=null)return ids(s.p,s.ids).map(w=>w[4]).join(' ')}catch(e){}return ''}
// 장면 m이 훅의 답 자리(ANS)를 얼마나 짚었나 (fo: 들어 올린 것만)
const ansFr=(m,fo)=>{if(!ANS||!m||!m.cv)return 0;const S=new Set();for(const [p,k] of (fo?m.fly:m.cv.concat(m.fly)))if(String(p)===ANS.p)S.add(k);return ANS.ks.filter(k=>S.has(k)).length/ANS.ks.length};
// 숫자 모으기 (1,000 → 1000). 원문 쪽 단어의 숫자 집합은 한 번만
const nlist=t=>(String(t).replace(/(\d),(?=\d{3})/g,'$1').match(/\d+(?:\.\d+)?/g)||[]).map(Number),nset=t=>new Set(nlist(t));
let PNS=null,PNP=null;const PN=()=>{if(PNP!==P){PNP=P;PNS=new Set();for(const p in P)for(const w of P[p].words||[])if(w)for(const v of nlist(w[4]))PNS.add(v);
 // 쪽 단어가 "1," "000"처럼 갈라진 값도 잇는다
 for(const p in P){const W=P[p].words||[];for(let k=0;k+1<W.length;k++)if(W[k]&&W[k+1]&&/\d,?$/.test(W[k][4])&&/^\d/.test(W[k+1][4]))for(const v of nlist(String(W[k][4]).replace(/,$/,'')+String(W[k+1][4])))PNS.add(v)}}return PNS};
const KN={'두':2,'세':3,'네':4,'다섯':5,'여섯':6,'일곱':7,'여덟':8,'아홉':9,'열':10};
const cntOf=t=>{const m=String(t).match(/(?:^|[\s(])(\d{1,2}|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s?(단계|지대|가지|칸|갈래|과정)/);const n=m?(KN[m[1]]||+m[1]):0;return n>=2&&n<=12?n:0};
function check(meta,T){const W=m=>LOG.push('검사: '+m);FLG={hook:ANS?'ok':null,hookT:null,same:[],gaps:[]};
 // 훅 회수: 퀴즈 아닌 장면이 영상 앞 60% 안에 intro.answer 자리를 들어 올려야 한다
 if(ANS&&!meta.some(m=>m.s.type!=='quiz'&&m.s.type!=='intro'&&m.t0<.6*T&&ansFr(m,1)>=.5)){const h=meta.find(m=>m.s.type!=='quiz'&&m.s.type!=='intro'&&ansFr(m,0)>=.5);
  FLG.hook=!h?'none':ansFr(h,1)<.5?'hlOnly':'late';if(FLG.hook==='late')FLG.hookT=h.t0;
  W(!h?`훅의 답 자리(p${ANS.p})를 어느 장면도 짚지 않았어요`:ansFr(h,1)<.5?`훅의 답 자리(p${ANS.p})를 ${h.s.type} 장면이 칠하기만 하고 들어 올리지 않았어요`:`훅의 답 자리(p${ANS.p})를 ${h.t0.toFixed(1)}초에야 들어 올려요 (앞 60% 안 권장)`)}
 // 6라운드 ⑥: 세로 화면 아래쪽(쪽 창 밑)이 0.8초 넘게 비는 구간 (자막 포함, 제목 줄 제외). 퀴즈·그래프·정리 카드 구간은 찬 것으로
 if(!LAND){const I=[],lo=PT+WH0;for(const o of EL){if(o.mode!=='txt'&&o.mode!=='fly'||o.e.classList.contains('ttl'))continue;const vis=o.K.filter(k=>k[4]>.3);if(!vis.length)continue;// 7라운드: 불투명도 0.3 넘는 키프레임 사이만 보이는 것으로
   if(!o.K.some(k=>k[2]>lo))continue;I.push([vis[0][0],vis[vis.length-1][0]])}
  // 퀴즈는 칸이 올라온 뒤(힌트 브리지 1.2초 뒤)부터 찬 것으로
  for(const m of meta)if(/^(quiz|tradeoff)$/.test(m.s.type))I.push([m.t0+(m.s.type==='quiz'&&m.s.hint?1.2:0),m.t0+m.d]);if(RC)I.push([RC.t0,RC.t0+RC.d]);
  I.sort((a,b)=>a[0]-b[0]);let e=1;for(const [a,b] of I){if(a-e>.8&&a<T-.6)FLG.gaps.push({t0:+e.toFixed(1),t1:+a.toFixed(1)});e=Math.max(e,b)}
  if(FLG.gaps.length)W(`아래쪽이 0.8초 넘게 빈 구간 ${FLG.gaps.length}곳: ${FLG.gaps.slice(0,4).map(g=>g.t0+'~'+g.t1+'초').join(', ')}`)}
 for(const p in P)if(!meta.some(m=>m.s.type!=='quiz'&&(m.s.p==p||m.s.from&&m.s.from.p==p)))W(`p${p}를 한 번도 안 썼어요 (본문 장면 0개)`);
 // 같은 화면 꼴(rewrite·explain·derive는 '줄 들어 올리기 + 카드'로 같은 꼴)이 3장면 연달아면 단조롭다
 for(let i=2;i<meta.length;i++){const L=meta[i].lay;if(L&&L===meta[i-1].lay&&L===meta[i-2].lay&&(FLG.same.push({lay:L,ms:meta.slice(i-2,i+1)}),1))W(`같은 화면 꼴(${L})이 3장면 연달아 나와요: ${meta.slice(i-2,i+1).map(m=>m.s.type).join('·')} (${meta[i-2].t0.toFixed(0)}~${(meta[i].t0+meta[i].d).toFixed(0)}초)`)}
 const nr=meta.filter(m=>m.s.type==='rewrite').length;if(nr>2)W(`rewrite가 ${nr}개예요 (2개 이하 권장)`);
 meta.forEach((m,i)=>{const s=m.s,mine=ownTxt(s),src=srcTxt(s);
  // vars: 이름에 '계수'가 있는데 기호가 영문 변수면 (D = "고정하중 계수") 기호와 계수를 섞은 것. 계수는 coef로
  if(s.type==='vars')for(const it of s.items||[])if(it&&/계수/.test(String(it.name||''))&&/^[A-Za-z]/.test(String(it.sym||'').trim())&&it.coef==null)W(`vars: "${it.sym} = ${it.name}": 기호는 변수인데 이름이 계수예요 (계수는 coef로 따로)`);
  // 퀴즈 숫자: q·choices의 숫자는 교재 단어에 있어야 한다 (why 안에서 계산해 나온 보기 값은 봐준다)
  // 문제(q)의 주어진 값만 본다: 보기는 오답(흔한 실수의 계산값)이나 why에서 계산해 나온 값이라 새 숫자일 수 있다
  if(s.type==='quiz'){const bad=[...new Set(nlist(String(s.q||'')))].filter(v=>v!==0&&v!==1&&!PN().has(v));
   if(bad.length)W(`quiz: 원문에 없는 숫자 ${bad.slice(0,4).join(', ')}를 썼어요 ("${String(s.q||'').slice(0,24)}…")`)}
  // 말한 개수 ("4지대", "네 단계")와 보이는 단계 수가 다르면
  if(/^(steps|table|tree)$/.test(s.type)){const A=s.steps||s.nodes;if(Array.isArray(A)&&A.length){const n=cntOf(String(s.say||'')),o=A.filter(x=>x&&ORD.test(String(x.label||x.say||''))).length,k=o>=2?o:A.length;if(n&&n!==k&&n!==A.length)W(`${s.type}: say는 ${n}개라는데 화면 단계는 ${k}개예요 ("${String(s.say).slice(0,24)}")`)}}
  if(s.type==='quiz')return;// 퀴즈는 quizGate에서 이미 걸렀다
  if(!src)return;
  if(/율/.test(src)&&/rewrite|explain/.test(s.type)&&!/율|%/.test(mine))W(`${s.type}: 원문의 '~율'이 쉬운 말에서 빠졌어요`);
  // 같은 쪽 어딘가(표 아래 주석 등)에 있는 말이면 원문에 있는 것으로 본다
  const pgT=s.p!=null&&P[s.p]?(P[s.p].words||[]).map(w=>w&&w[4]).join(''):'';
  for(const x of ['최악','항상','반드시','정확히','모두'])if(mine.includes(x)&&!src.includes(x)&&!pgT.includes(x))W(`${s.type}: 원문에 없는 "${x}"를 썼어요`);
  if(s.type==='explain'&&s.expr&&!(FX.get(s)||{}).exprDropped){const seen=(src.replace(/(\d),(\d)/g,'$1$2').match(/\d+(?:\.\d+)?/g)||[]).map(Number).concat(Object.values(m.V||{}),nlist(m.fly.map(([p,k])=>P[p]&&P[p].words[k]?P[p].words[k][4]:'').join(' ')));
   const miss=[...new Set((String(s.expr).match(/\d+(?:\.\d+)?/g)||[]).map(Number))].filter(n=>n!==0&&n!==1&&n!==100&&!seen.some(v=>Math.abs(v-n)<1e-9));
   if(miss.length)W(`explain: 식의 숫자 ${miss.join(', ')}: 들어 올린 줄·앞의 vars에 안 보여요`)}});
 if(T<45||T>CAP)W(`영상 길이 ${T.toFixed(1)}초 (45~${CAP}초 권장)`)}

// ── 세로 화면 아래 묶음 (3라운드): 이 장면이 아래(쪽 창 밑)에 놓은 글·조각의 실제 위아래 끝 (자막은 뺀다) ──
// 화면 꼴 (검사기의 '같은 꼴 3번 연속'): 줄을 들어 올려 아래에 카드를 쌓는 장면은 한 꼴
const LAYOF={rewrite:'lift',explain:'lift',derive:'lift',intro:'intro',table:'table',steps:'steps',tree:'tree',vars:'vars',quiz:'quiz',tradeoff:'chart'};
const GROW=/^(intro|explain|rewrite|table|steps|vars|derive)$/;
function grpOf(i0){const lo=PT+WH,L=[];let y0=1e9,y1=-1e9;
 for(const o of EL.slice(i0)){if(o.mode!=='txt'&&o.mode!=='fly'||o.e.classList.contains('cap'))continue;const q=o.K[o.mode==='fly'?2:1];if(!q||q[2]<=lo)continue;
  const h=(o.mode==='fly'?o.h:o.e.offsetHeight||estH(o.e.textContent||'',44,900,40,1.45))*q[3];y0=Math.min(y0,q[2]-h/2);y1=Math.max(y1,q[2]+h/2);L.push(o)}
 return L.length?{y0,y1,L}:null}
function centre(i0){const r=grpOf(i0);if(!r)return;const dy=Math.round((LT()+1720)/2-(r.y0+r.y1)/2),lo=PT+WH;if(dy<=2||r.y0+dy<LT()-1)return;
 for(const o of r.L)for(const q of o.K)if(q[2]>lo)q[2]+=dy}
// 선분이 상자(x0,y0,x1,y1)를 지나나 (양 끝 안이거나 네 변과 만남)
function segBox(ax,ay,bx,by,w){const inb=(x,y)=>x>=w[0]&&x<=w[2]&&y>=w[1]&&y<=w[3];if(inb(ax,ay)||inb(bx,by))return true;
 const X=(p1,p2,p3,p4)=>{const d=(a,b,c)=>(c[0]-a[0])*(b[1]-a[1])-(c[1]-a[1])*(b[0]-a[0]);const d1=d(p3,p4,p1),d2=d(p3,p4,p2),d3=d(p1,p2,p3),d4=d(p1,p2,p4);return d1*d2<0&&d3*d4<0};
 const A=[ax,ay],B=[bx,by],c=[[w[0],w[1]],[w[2],w[1]],[w[2],w[3]],[w[0],w[3]]];return c.some((q,i)=>X(A,B,q,c[(i+1)%4]))}
const LOG=[];
// 대본이 선언한 번호(나누기 전 ids·lines·parts·steps·nodes…): 퀴즈 게이트가 같이 본다 (조각을 나눠 들어 올려도 장면이 맡은 자리는 짚은 것으로)
function declOf(s){const o=[],add=(p,l)=>{if(p!=null&&P[p]&&l!=null)o.push([p,l])};if(s.from)add(s.from.p,s.from.ids);if(s.p==null)return o;
 for(const k of ['ids','focus','root','head'])add(s.p,s[k]);for(const k of ['lines','parts','steps','nodes'])for(const x of s[k]||[])add(s.p,x&&x.ids);
 for(const it of s.items||[]){add(s.p,it&&it.symIds);add(s.p,it&&it.valIds)}return o}
// ── 끝 정리 카드 (엔진이 자동으로 붙임, 2.6초): 대본에 이미 있는 글만 쓴다 (훅 질문 + 가장 중요한 sum/then 한 줄). 새 AI 글·새 숫자 없음 ──
// 가장 중요한 줄: 훅의 답 자리를 짚은 장면의 것 → 없으면 ★를 가장 많이 짚은 장면(같으면 뒤 장면)의 것
// 답 자리 원문 낱말: 문장으로 나눠 훅과 숫자를 가장 많이 나누는 문장(같으면 앞 문장). 70자를 넘으면 앞쪽만 '…'
function ansTxt(hook){const W=P[ANS.p].words,ws=ANS.ks.map(k=>W[k]).filter(Boolean);if(!ws.length)return '';const hn=nset(hook),SS=[];let c=[];
 for(const w of ws){c.push(w);if(/[.?!。]["”’)\]]*$/.test(w[4])){SS.push(c);c=[]}}if(c.length)SS.push(c);
 const sc=SS.map(q=>nlist(q.map(w=>w[4]).join(' ')).filter(v=>hn.has(v)).length),z=joinW(SS[sc.indexOf(Math.max(...sc))]);return z.length>70?z.slice(0,68).trimEnd()+'…':z}
function recapOf(){const it=META.find(m=>m.s.type==='intro'),hk=it?String(it.s.hook||'').trim():'';
 // 5라운드 ⑤: 훅의 답 자리를 본문 장면이 절반 이상 들어 올렸을 때만 Q/A. 아니면 훅 줄 없이 (답 없는 질문을 되풀이하지 않는다)
 const got=!!ANS&&!!hk&&META.some(m=>!/^(quiz|intro)$/.test(m.s.type)&&ansFr(m,1)>=.5),hook=hk,ans=got?ansTxt(hk):'';
 const L=META.filter(m=>!/^(quiz|intro)$/.test(m.s.type)).map((m,i)=>({m,i,n:0,l:String(m.s.sum||m.s.then||'').trim()})).filter(x=>x.l);if(!L.length)return null;
 let b=ANS?L.find(x=>ansFr(x.m,0)>=.5):null;
 // intro.answer가 없으면: 훅과 숫자·명사를 가장 많이 나누는 줄 (숫자 하나 = 3, 명사 하나 = 1). 장면의 say·then·vars 값까지 본다
 if(!b&&hook){const hn=nset(hook),hw=new Set(nouns(hook));
  for(const x of L){const s=x.m.s,t=[x.l,s.say,s.then,s.sum].map(z=>String(z||'')).join(' '),N=new Set([...nlist(t),...Object.values(x.m.V||{}).filter(v=>typeof v==='number')]);
   x.h=[...hn].filter(v=>v!==0&&v!==1&&[...N].some(u=>Math.abs(u-v)<1e-9)).length*3+nouns(t).filter((w,k,a)=>a.indexOf(w)===k&&hw.has(w)).length}
  const c=[...L].sort((u,v)=>v.h-u.h||v.i-u.i)[0];if(c&&c.h>=2)b=c}
 if(!got)LOG.push('정리 카드: 훅의 답을 들어 올린 장면이 없어 훅 줄을 뺐어요');
 const ST=starsOf(),D=doneSet(ST,covOf(META));
 if(!b){for(const x of L){const S=new Set(x.m.cv.concat(x.m.fly).map(([p,k])=>p+':'+k));x.n=ST.filter(y=>y.c.ids.some(k=>S.has(y.p+':'+k))).length}b=[...L].sort((u,v)=>v.n-u.n||v.i-u.i)[0]}
 // 다룬 ★ 이름 2~3개 (짧은 것, 용어·식 먼저): 카드 아래 칩
 const ks={term:0,equation:1,table:2,figure:3,example:4},chips=ST.filter(y=>D.has(y.p+':'+y.c.id)).map(y=>String(y.c.label||'').trim()).filter((l,k,a)=>l.length>=2&&l.length<=14&&a.indexOf(l)===k);
 chips.sort((u,v)=>(ks[(ST.find(y=>y.c.label.trim()===u)||{c:{}}).c.kind]??5)-(ks[(ST.find(y=>y.c.label.trim()===v)||{c:{}}).c.kind]??5));
 return {hook:got&&ans?hook.replace(/\s*\n\s*/g,' '):'',ans:got?ans:'',line:b.l,chips:chips.slice(0,3)}}
function recap({hook,ans,line,chips},t,mini){camHold(t);camHome(t+.6);if(mini){hook='';chips=[]}const D=mini?1.5:chips&&chips.length?3.2:2.6,E=t+D+.6,W=960,hH=hook?estH('Q '+hook,44,W,0,1.45):0,aH=hook&&ans?estH('A '+ans,40,W,0,1.4):0,lH=estH(line,44,W,0,1.4),cH=chips&&chips.length?120:0,H=90+(hook?hH+aH+40:0)+lH+cH;
 // 영상 끝(T)까지 카드를 둔다
 let y=Math.max(LT()+10,(LT()+1720)/2-H/2);text('lbl','정리',540,y+30,t+.1,E);y+=90;
 if(hook){text('hook','<b>Q</b> '+rich(hook),540,y+hH/2,t+.15,E,W,.25).e.style.fontSize='44px';y+=hH+12;
  if(ans){const o=text('then','<b>A</b> '+rich(ans),540,y+aH/2,t+.3,E,W);o.e.style.fontSize='40px';y+=aH}y+=28}
 text('sum',rich(line),540,y+lH/2,t+.45,E,W);y+=lH;
 if(cH){const o=text('schips wrap',chips.map(c=>`<span>${rich(c)}</span>`).join(''),540,y+70,t+1.1,E);o.e.style.fontSize='38px'}
 return D}
// 원문 쪽에 아래 첨자로 찍힌 기호 (글자 하나 + 바로 붙은 작고 낮은 숫자: L 0 → "L0", k 1 → "k1")
function subsOf(){const o=new Set();for(const p in P){const W=P[p].words||[];for(let k=0;k+1<W.length;k++){const w=W[k],n=W[k+1];if(!w||!n)continue;const m=String(w[4]).match(/(?:^|[^A-Za-z])([A-Za-z])$/),h=w[3]-w[1];
 if(m&&/^(\d{1,2}|[a-z])$/.test(n[4])&&n[0]>=w[2]-.3*h&&n[0]-w[2]<.4*h&&n[3]-n[1]<.85*h&&(n[1]+n[3])/2>(w[1]+w[3])/2+.08*h)o.add(m[1]+n[4])}}return o}
function run(pages,script,list){P=pages;DIM.style.opacity=0;SUBS=subsOf();SECF=secMap(P);
 EL=[];CAM=[[0,0,0,1]];WK=[[0,WH0]];WH=WH0;PG={};cur=null;V={};GATES=[];META=[];DK=[[0,0,0,1,0]];CV=[];CVB=new Set();TXB=[];FAILS=[];FLY=[];RC=null;LOG.length=0;FX=new Map();LAY.innerHTML='';PIN.innerHTML='';
 for(const p in P){const d=mk('div','pg',PIN);d.style.height=ph(p)+'px';const im=mk('img','',d);im.src=P[p].img;im.alt='원문 p.'+p;im.style.height=ph(p)+'px';PG[p]={e:d,K:[[0,0,0,1,0]]}}
 // 훅의 답 자리 (intro.answer, 선택)
 ANS=null;{const it=list.find(s=>s&&s.type==='intro'),a=it&&it.answer;if(a&&a.p!=null&&P[a.p]){const ks=quiet(()=>ixs(a.p,a.ids));if(ks&&ks.length)ANS={p:String(a.p),ks};else LOG.push('intro answer 번호를 못 읽어서 안 썼어요')}else if(a)LOG.push('intro answer 쪽이 없어서 안 썼어요')}
 const head=mk('div','ttl');head.textContent=String(script&&script.title||'').slice(0,30);el(head,[[0,540,96,1,0],[.4,540,96,1,1]],'txt');
 let t=.2;const first=list.find(s=>s&&P[s.p]);page(first?first.p:+Object.keys(P)[0],0);
 list.forEach((s,si)=>{const f=s&&SC.hasOwnProperty(s.type)&&SC[s.type];if(!f){LOG.push(`"${s&&s.type}" 장면은 모르는 종류라 뺐어요`);FAILS.push({i:si,type:String(s&&s.type),reason:'모르는 종류'});return}
  const snap=[EL.length,CAM.length,cur,JSON.stringify(V),LAY.childElementCount,{...Object.fromEntries(Object.entries(PG).map(([k,v])=>[k,v.K.length]))},LOG.length,GATES.length,DK.length],V0={...V},cv0=CV.length,f0=FLY.length;
  const undo=()=>{TRACK=0;CV.length=cv0;FLY.length=f0;EL.length=snap[0];CAM.length=snap[1];cur=snap[2];V=JSON.parse(snap[3]);for(const k in PG)PG[k].K.length=snap[5][k];LOG.length=snap[6];GATES.length=snap[7];DK.length=snap[8];
   while(LAY.childElementCount>snap[4])LAY.lastChild.remove()};
  const go=()=>{TRACK=1;FOLD=null;LAYK='';const d=f(s,t);TRACK=0;return d};
  WH=WH0;try{let d=go();
   // 세로 화면: 아래 설명이 적으면 쪽 창을 키워(최대 900) 장면을 다시 짜고, 아래 묶음을 실제 높이로 재서 LT()~1720 세로 가운데에 둔다
   // 표 카드 모드(FOLD)는 창을 스스로 접으므로 키우지 않고 가운데만 맞춘다
   if(!LAND&&FOLD)centre(snap[0]);
   else if(!LAND&&GROW.test(s.type)){const r=grpOf(snap[0]),g=r?Math.min(WMAX-WH0,Math.floor(1720-LT()-(r.y1-r.y0)-70)):0;
    if(g>=40){undo();WH=WH0+g;try{d=go()}catch(e){undo();WH=WH0;d=go()}}
    centre(snap[0])}
   if(FOLD)WK.push([t,kf(WK,t)[0]],[t+.5,WH0],[FOLD.t,WH0],[FOLD.t+.5,FOLD.h]);else WK.push([t,kf(WK,t)[0]],[t+.5,WH]);
   // 장면별 커버 증거: cv = 짚은 단어 전부, fly = 들어 올린 조각에 든 단어
   // 잔상 검사: 이 장면의 첫 조각이 앞 장면 조각이 다 사라지기 전에 뜨면 적어 둔다
   // 같은 장면 안 조각끼리: 보이는 시간이 겹치고 자리(내려앉은 사각형)도 겹치면 적어 둔다 (들어 올린 줄이 서로 덮인다)
   {const F=EL.slice(snap[0]).filter(o=>o.mode==='fly'&&o.K.length>=4),R=o=>{const q=o.K[2],w=o.w*q[3],h=o.h*q[3];return [q[0]-o.K[2][0],q[1]-w/2,q[2]-h/2,q[1]+w/2,q[2]+h/2,o.K[1][0],o.K[o.K.length-1][0]]};let nO=0;
    for(let a=0;a<F.length;a++)for(let b=a+1;b<F.length;b++){const A=R(F[a]),B=R(F[b]);if(A[5]<B[6]-.05&&B[5]<A[6]-.05&&A[1]<B[3]-2&&B[1]<A[3]-2&&A[2]<B[4]-2&&B[2]<A[4]-2)nO++}
    if(nO)LOG.push(`검사: ${s.type} 장면 안 조각 ${nO}쌍이 같은 때 같은 자리에 겹쳐요`)}
   {const fe=EL.slice(0,snap[0]).filter(o=>o.mode==='fly').reduce((m,o)=>Math.max(m,o.K[o.K.length-1][0]),0),fs=EL.slice(snap[0]).filter(o=>o.mode==='fly').reduce((m,o)=>Math.min(m,o.K[0][0]),1e9);if(fs<fe-.05)LOG.push(`검사: ${s.type} 장면 조각이 앞 장면 조각이 사라지기 전(${fs.toFixed(1)}s < ${fe.toFixed(1)}s)에 떠요`)}
   META.push({s,t0:t,d,V:V0,Va:{...V},cv:CV.slice(cv0).map(([p,k])=>[String(p),k]),fly:FLY.slice(f0).map(([p,k])=>[String(p),k]),lay:LAYK||LAYOF[s.type]||s.type});t+=d;
   if(s.type!=='quiz'){for(let j=cv0;j<CV.length;j++)CVB.add(CV[j][0]+':'+CV[j][1]);for(const [p,l] of declOf(s))for(const k of quiet(()=>ixs(p,l))||[])CVB.add(p+':'+k);TXB.push(ownTxt(s))}}catch(e){undo();WH=WH0;FX.delete(s);LOG.push(`${s.type} 장면을 뺐어요: ${e.message}`);FAILS.push({i:si,type:s.type,reason:e.message})}});
 WH=WH0;
 // 정리 카드: 75초 상한까지 남은 자리로 고른다. 3.2초 넘게 남으면 칩까지 · 2.6초 넘게면 칩 없이 · 아니면 결론 한 줄 1.5초(mini, 6라운드 ⑥). 그래도 넘치면 build가 카드째 뺀다(NORC)
 {const r=NORC?null:recapOf();let md='full';if(r){const room=CAP-(t+.6);if(room<3.2){r.chips=[];md='short'}if(room<2.6)md='mini'}
 if(r){const n0=EL.length,c0=CAM.length;try{RC={t0:t,d:recap(r,t,md==='mini'),md};t+=RC.d}catch(e){EL.length=n0;CAM.length=c0;RC=null;LOG.push('정리 카드를 뺐어요: '+e.message)}}}
 for(const p in PG)el(PG[p].e,PG[p].K,'op');
 el(DIM,DK,'raw');return t+.6}
// ── 길이 (5라운드): 한 편 75초 상한(CAP). 정리 카드·퀴즈 해설·끝 0.6초까지 다 친다. 본문 목표 TGT = CAP−3.2(칩 있는 정리 카드)
// ⓪ explain은 한 편에 2개까지: 값(고유★×10 + 훅답변×5)/길이가 낮은 것부터 뺀다 (빼면 퀴즈가 빠지는 것은 뒤로)
// ① 압축: table·steps 단계를 3개로 (첫 단계·대비 단계·끝 단계, 훅의 답이 든 단계 우선), sum과 같은 say는 뺀다. 줄일 만큼만 장면을 고른다
// ② 그래도 넘치면 값이 낮은 장면부터 뺀다. 값 = (고유★×10 + 훅답변×5 + 유일퀴즈×3) / 길이
//    고유★ = 그 장면을 빼면 doneOf가 거짓이 되는 ★ 수 (퀴즈 힌트는 커버로 안 친다). 고유★ 장면·마지막 퀴즈 1개·intro·그 쪽의 유일한 본문 장면은 빼지 않는다
//    빼면 전부 다시 짠다 (퀴즈 게이트도 다시 본다)
//    연쇄 실패 잠금: 빼거나 다듬었더니 다른 장면이 따라 실패하면(FAILS 증가·본문 장면 2개 이상 감소, 예: vars의 D를 tradeoff·explain이 씀) 되돌리고 다시 안 뺀다 (⓪·끝 컷은 그런 장면을 뒤로)
//    넘친 만큼이 값 0 장면 길이의 절반도 안 되고 다듬기로도 못 줄이면, 장면을 지키고 ③에서 정리 카드를 뺀다 (9강 예시: 74.7초, 7장면 그대로)
// ③ 상한: 그래도 75초를 넘으면 정리 카드를 빼고, 잠금을 하나씩 푼다 (쪽의 유일한 장면 → 퀴즈 힌트 장면 → 고유★ 장면·★ 잃는 다듬기, 값 낮은 순).
//    intro와 퀴즈 1개는 남긴다. 끝으로 뒤 본문 장면부터. 잃은 ★는 cut.stars로 돌려 끝 화면 체크리스트에 남긴다. 줄어서 자리가 나면 정리 카드를 다시 붙인다
// 5라운드: 고유★는 '가르친 커버'(들어 올림·장면 글에 나온 낱말, intro·퀴즈·머리글 칠하기 제외)로 센다 · 절(x.y)의 유일한 본문 장면도 lv0에서 잠근다 · 장면을 빼기 전에 늘 다듬기부터
// 6라운드: 본문 목표 TGT = CAP−1.5 (결론 한 줄짜리 정리 카드 mini가 들어가는 만큼). 정리 카드는 남는 자리에 맞춰 run()이 full·short·mini로 고른다
const CAP=75,TGT=CAP-1.5;
// ★ 개념: read.ts가 star를 붙인다. 쪽 자료에 star 표시가 하나도 없으면(예전 자료) 같은 규칙으로 여기서 고른다
// (번호 붙은 식, 그림·표·예제·학습목표, 제목에 나오는 용어)
function starsOf(){const o=[],has=Object.values(P).some(d=>(d.concepts||[]).some(c=>c&&'star' in c));
 for(const p in P){const C=(P[p].concepts||[]).filter(c=>c&&c.ids&&c.ids.length),H=C.filter(c=>c.kind==='heading').map(c=>nrm(c.label)).join('|');
  for(const c of C){const st=has?!!c.star:c.kind==='equation'?/\d/.test(c.label):/^(figure|table|example|goal)$/.test(c.kind)?true:c.kind==='term'&&nrm(c.label).length>=2&&H.includes(nrm(c.label));if(st)o.push({p,c})}}return o}
// 커버: 끝 화면 체크리스트(types covOf·doneOf)와 같은 꼴 {all, fly}로 만든다 (식은 들어 올려야 다룬 것). 퀴즈 힌트는 치지 않는다
const covOf=ms=>{const o={},g=p=>o[p]=o[p]||{all:new Set(),fly:new Set()};for(const m of ms)if(m.s.type!=='quiz'){for(const [p,k] of m.cv)g(p).all.add(k);for(const [p,k] of m.fly){g(p).all.add(k);g(p).fly.add(k)}}return o};
const NOC={all:new Set(),fly:new Set()};
const doneSet=(ST,cv)=>new Set(ST.filter(x=>doneOf(x.c,cv[x.p]||NOC)).map(x=>x.p+':'+x.c.id));
const same=(a,b)=>{const x=nrm(a),y=nrm(b);if(!x||!y)return false;if(x===y)return true;const A=bigr(a),B=bigr(b);let n=0;A.forEach(z=>{if(B.has(z))n++});return n/Math.max(1,Math.min(A.size,B.size))>=.7};
// 순서가 있는 단계(①②, (a), 1.)나 예제 풀이(숫자 계산이 든 단계 2개 이상)는 줄이거나 다듬지 않는다 (번호가 빠지거나 풀이가 끊긴다)
const ORD=/^\s*([\u2460-\u2473\u2776-\u277f]|\(?[0-9a-zA-Z가-하]\)\s|\d{1,2}[.)]\s)/,CALC=/\d[\d.,]*\s*[=≈×÷+−]|[=≈]\s*[\d−-]|\d\S*\s*(을|를)?\s*(곱|나누|나눠|더하|더해|빼|합하)/;
// 절차 장면이 say로 단계 수를 말하면("여섯 칸을 차례로", "네 단계") 그 순서도 보호한다
const seqOf=s=>{const A=(s&&(s.steps||s.lines||s.parts))||[];return s&&s.type==='steps'&&cntOf(String(s.say||''))>=3||A.some(x=>x&&(ORD.test(String(x.label||''))||ORD.test(String(x.say||''))))||A.filter(x=>x&&CALC.test(String(x.say||'')+' '+String(x.label||''))).length>=2};
// 압축한 장면 사본과 줄어들 초(어림)
function squeeze(s,ST){let o=s,sv=0;const S=s.steps||[];
 if(/^(table|steps)$/.test(s.type)&&S.length>3&&!seqOf(s)){const S0=S.slice(0,s.type==='table'?5:6),n=S0.length,A=new Set(ANS&&String(s.p)===ANS.p?ANS.ks:[]),SI=new Set(ST.filter(x=>x.p===String(s.p)).flatMap(x=>x.c.ids)),b0=bigr(S0[0]&&S0[0].say||'');
  const v=S0.map((st,i)=>{if(!i||i===n-1)return 1e9;const ks=quiet(()=>ixs(s.p,st&&st.ids))||[],hb=bigr(st&&st.say||'');let sh=0;hb.forEach(x=>{if(b0.has(x))sh++});
   return ks.filter(k=>A.has(k)).length*10+Math.min(5,ks.filter(k=>SI.has(k)).length*.2)+(1-sh/Math.max(1,hb.size))});
  const keep=S0.map((_,i)=>i).sort((a,b)=>v[b]-v[a]).slice(0,3).sort((a,b)=>a-b),lo=s.type==='table'?[2.4,3.4]:[2.6,3.6];
  S0.forEach((st,i)=>{if(!keep.includes(i))sv+=rd(st&&st.say,lo[0],lo[1])});o={...s,steps:keep.map(i=>S0[i])}}
 if(o.say&&o.sum&&same(o.say,o.sum)){o={...o};delete o.say}
 return {o,sv}}
// 다듬기 (①의 둘째 단계): 장면 안 항목(단계·줄·조각·가지·재료) 하나를 뺀 사본. 첫·끝 항목과 훅의 답이 든 항목은 남기고, ★ 번호를 가장 적게 짚은 것부터.
// 장면마다 최소 2개는 남긴다. 고를 것이 없으면 null
const TRIM={rewrite:['lines',4],explain:['parts',3],table:['steps',5],steps:['steps',6],tree:['nodes',5],vars:['items',5]};
// 순서·풀이 장면(seqOf)은 번호도 계산도 없는 앞쪽 항목(예: 풀이 앞의 '그림 곡선')만 뺄 수 있다 (끝 항목·번호 항목·계산 항목은 남긴다)
const plainIt=x=>!ORD.test(String(x&&x.label||''))&&!ORD.test(String(x&&x.say||''))&&!CALC.test(String(x&&x.say||'')+' '+String(x&&x.label||''));
// 6라운드 ② 다듬기 잠금 (ctx = trimCtx: 이 장면과 뒤 장면의 say·expr·then, 퀴즈 힌트·정답 낱말, ★):
// (a) 항목의 기호·숫자가 이 장면이나 뒤 장면의 say·expr·then에 나옴 (u02 I₀, u04 n) (b) 퀴즈 힌트 번호나 정답 낱말과 겹침 (u03 풍하중)
// (c) 대비 쌍의 한쪽 (라벨이 서로를 품거나 비·무·불·반만 다름: 탄력적/비탄력적) (d) ★ 용어가 든 줄(번호 전부 또는 say의 **굵은 ★ 용어**)
// 남은 후보 가운데 ★ 번호를 가장 적게 짚은 것, 같으면 가운데 항목부터 뺀다
const hdOf=(s,it)=>{const z=nrm(it&&(it.label||it.name||it.sym)||'');if(z)return z;const ks=quiet(()=>ixs(s.p,it&&(it.ids||it.symIds)))||[];return nrm(ks.slice(0,2).map(k=>P[s.p].words[k][4]).join(''))};
const cOff=z=>z.replace(/^(비|무|불|반|미|非|un|non|in)/,'');
const bigN=n=>n>=10||n!==Math.round(n);
const symRe=x=>new RegExp('(^|[^A-Za-z0-9_])'+x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![A-Za-z0-9_])');
function itemUsed(s,it,ks,ctx){const W=P[s.p].words,iw=ks.map(k=>W[k]&&W[k][4]).join(' ');
 if(s.type==='vars'){const key=String(it&&it.key||'').trim()||keyOf(it&&it.sym),sym=bare(it&&it.sym||'').replace(/[_^{}]/g,'');
  if(key&&ctx.tok.has(key))return 'expr';if(sym&&/[A-Za-z\u0370-\u03ff]/.test(sym)&&symRe(sym).test(ctx.txt.normalize('NFKD').replace(/[\u0300-\u036f_^{}]/g,'')))return 'say';
  // 7라운드: 값 자리(valIds) 글자의 수도 본다 (s03 Q̄ = 70kg → 식 (20/70)/(2/3)의 70)
  const vw=(quiet(()=>ixs(s.p,it&&it.valIds))||[]).map(k=>W[k]&&W[k][4]).join(' ');
  const vs=[...nlist(iw),...nlist(vw),...(it&&it.val!=null?nlist(String(it.val)):[])].filter(bigN);if(vs.some(v=>ctx.num.has(v)))return 'num'}
 else{const vs=nlist(iw).filter(bigN);if(vs.some(v=>ctx.num.has(v)))return 'num';for(const z of iw.split(/\s+/)){const t=bare(z).replace(/^[(\[]+|[)\],.;:]+$/g,'');if(t&&typeable(t)&&Array.from(t).length<=3&&ctx.tok.has(keyOf(t)))return 'expr'}}
 return ''}
function trimCtx(list,i,ST){const s0=list[i],L=list.slice(i+1).filter(x=>x&&x.type!=='quiz'),ex=[s0,...L].flatMap(x=>[x.expr,...(x.lines||[]).map(l=>typeof l==='string'?l:l&&l.expr)].filter(Boolean).map(String));
 const tok=new Set(ex.flatMap(e=>e.match(/[A-Za-z_][A-Za-z_0-9]*/g)||[])),txt=[s0.say,s0.then,s0.sum,...L.map(ownTxt)].filter(Boolean).join(' ');
 const num=new Set([...nlist(ex.join(' ')),...nlist(txt)]),Q=list.filter(x=>x&&x.type==='quiz').map(q=>{const c0=(q.choices||[]).map(String),a0=+q.answer,oth=new Set(c0.filter((_,j)=>j!==a0).flatMap(nouns));
  const hp=q.hint&&q.hint.p!=null?String(q.hint.p):null;return {hp,hk:new Set(hp&&P[hp]?quiet(()=>ixs(hp,q.hint.ids))||[]:[]),N:nouns(c0[a0]||'').filter(x=>!oth.has(x)&&x.length>=2&&!/^\d/.test(x))}});
 // 7라운드: 앞 vars 장면의 기호 (뒤 explain·rewrite 항목이 그 기호를 풀어 말하면 그 항목을 잠근다: s03 '분모를 평균 Q̄, P̄로', u04 'α는 n을 m으로 나눈 값')
 const VS=[...new Set(list.slice(0,i).filter(x=>x&&x.type==='vars').flatMap(x=>(x.items||[]).map(it=>bare(it&&it.sym||'').normalize('NFKD').replace(/[\u0300-\u036f_^{}]/g,''))).filter(z=>z&&/[A-Za-z\u0370-\u03ff]/.test(z)))];
 return {tok,txt,num,Q,ST,VS}}
function lockOf(s,it,i,A,ks,ctx){const u=itemUsed(s,it,ks,ctx);if(u)return u;const p=String(s.p),KS=new Set(ks),W=P[s.p].words;
 for(const q of ctx.Q){if(q.hp===p&&ks.some(k=>q.hk.has(k)))return 'quiz';const z=nrm([it&&it.say,it&&it.label,it&&it.plain,it&&it.name].filter(Boolean).join(' ')+ks.map(k=>W[k]&&W[k][4]).join(''));if(q.N.some(x=>z.includes(x)))return 'quiz'}
 if(s.type!=='vars'&&ctx.VS&&ctx.VS.length){const z=[it&&it.say,it&&it.label,it&&it.plain].filter(Boolean).join(' ').normalize('NFKD').replace(/[\u0300-\u036f_^{}]/g,'');if(ctx.VS.some(y=>symRe(y).test(z)))return 'def'}
 // 7라운드: 대비 쌍 — 항목의 괄호 수 묶음 (4,1)·(2,2)를 이 장면 글이나 뒤 장면이 다시 말하면 남긴다 (u05 표 2-1 증강 행)
 {const tp=z0=>(String(z0).match(/\(\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*\)/g)||[]).map(x=>x.replace(/\s+/g,'')),own=tp([it&&it.say,it&&it.label,it&&it.plain].filter(Boolean).join(' ')+' '+ks.map(k=>W[k]&&W[k][4]).join(' '));
  if(own.length){const oth=tp(ctx.txt+' '+A.filter((_,j)=>j!==i).map(x=>[x&&x.say,x&&x.plain].filter(Boolean).join(' ')).join(' '));if(own.some(x=>oth.includes(x)))return 'pair'}}
 const a=hdOf(s,it);if(a.length>=2)for(let j=0;j<A.length;j++){if(j===i)continue;const b=hdOf(s,A[j]);if(b.length>=2&&a!==b&&(a.includes(b)||b.includes(a)||cOff(a)===cOff(b)))return 'pair'}
 const TM=ctx.ST.filter(x=>x.p===p&&x.c.kind==='term');if(TM.some(x=>[x.c.ids,...(x.c.alt||[])].some(q=>q&&q.length&&q.every(k=>KS.has(k)))))return 'star';
 const bd=(String(it&&it.say||'')+' '+String(it&&it.plain||'')).match(/\*\*(.+?)\*\*/g)||[];if(bd.length&&ctx.ST.some(x=>x.c.kind==='term'&&bd.some(b=>{const z=nrm(b.replace(/\*/g,''));const l=stem(nrm(x.c.label));return l.length>=2&&z.includes(l)})))return 'star';
 return ''}
function trimOf(s,ST,ban,ctx,rx){const z=TRIM[s.type];if(!z||s.type==="steps"&&cntOf(String(s.say||""))>=3)return null;const sq_=seqOf(s);const A=(s[z[0]]||[]).slice(0,z[1]),n=A.length;if(n<=2)return null;
 const AK=new Set(ANS&&String(s.p)===ANS.p?ANS.ks:[]),SI=new Set(ST.filter(x=>x.p===String(s.p)).flatMap(x=>x.c.ids));let bi=-1,bv=1e9,bm=1e9,bl='';
 A.forEach((it,i)=>{if(sq_?i===n-1||!plainIt(it)||ban.has(it):!i||i===n-1||ban.has(it))return;const ks=quiet(()=>ixs(s.p,it&&(it.ids||it.symIds)))||[];if(ks.some(k=>AK.has(k)))return;
  let lk='';if(ctx){lk=lockOf(s,it,i,A,ks,ctx);if(lk&&!(rx&&rx.has(lk)))return}const v=ks.filter(k=>SI.has(k)).length,md=Math.abs(i-(n-1)/2);if(v<bv||v===bv&&md<bm){bv=v;bi=i;bm=md;bl=lk}});
 if(bi<0)return null;return {o:{...s,[z[0]]:A.filter((_,i)=>i!==bi)},it:A[bi],n,lk:bl}}
const nQ=()=>META.filter(m=>m.s.type==='quiz').length;
// 연쇄 실패: 한 장면을 뺐더니 다른 장면이 따라 빠짐 (vars·explain as 기호를 뒤 장면이 쓰는 경우 등). 실패가 늘거나 본문 장면이 2개 이상 줄면 참
const nB=()=>META.filter(m=>m.s.type!=='quiz').length,snap=()=>[FAILS.length,nB()],casc=([f0,b0])=>FAILS.length>f0||b0-nB()>1;
// ── 6라운드 ④ 커버 판정 (끝 화면 체크리스트·재요청·길이 컷이 같은 기준, coverageBy[p].judged로 내보낸다) ──
// 표·그림: 단계로 짚은 행(단계·줄·조각·가지 번호, 표 장면이 아닌 장면의 들어 올림)이 뜻 있는 행의 60% 이상 (뜻 있는 행이 2개 미만이면 판정 안 함)
// 예제: '풀이' 낱말로 문제·풀이를 나눠 한쪽이라도 절반 이상 (나눌 수 없으면 판정 안 함) · 용어: 같은 쪽 어느 자리(ids·alt·같은 글자)든 가르친 장면이 다 짚음
// 가르친 장면 = intro·퀴즈 말고. 용어는 표·단계·가지 장면의 통째 칠하기로 치지 않고, 그 장면 글에 용어가 나와야 그 칠하기를 친다
const JC=new WeakMap();
function geo(p,c){let g=JC.get(c);if(g&&g.P===P)return g;const W=P[p].words,SD=new Set(P[p].side||[]);g={P};
 if(c.kind==='table'||c.kind==='figure'){const ix=new Map(),ws=[];for(const i of c.ids)if(W[i]){ix.set(W[i],i);ws.push(W[i])}
  // 뜻 있는 행: 글자가 있고, 캡션 줄(표 3-3 …)·주석 줄(※, 주:, 자료:)·바로 위 행에 감긴 2낱말 이하 조각(숫자 없음)은 뺀다
  if(ws.length){const mh=medH(ws);let py=-1e9;g.rows=lineRows(ws,mh).filter(r=>{const z=r.ws.map(w=>w[4]).join(' '),cy=r.cy,wr=r.ws.length<=2&&!/\d/.test(z)&&cy-py<1.7*mh;py=cy;
   return /[0-9A-Za-z가-힣]/.test(z)&&nrm(z).length>=2&&!wr&&!/^\s*[\[(]?\s*(표|그림|도표|Table|Figure|Fig\.?)\s*[\[(]?\s*\d/i.test(z)&&!/^\s*(※|\*|주\s*[:)]|자료\s*:|출처)/.test(z)}).map(r=>r.ws.map(w=>ix.get(w)))}}
 if(c.kind==='example'){const k=c.ids.findIndex(i=>W[i]&&/^[\[(【<]?\s*(풀이|해답|해설|solution|sol\.?)\s*[\])】>:：.]?$/i.test(String(W[i][4]).trim()));if(k>=5&&c.ids.length-k>=5)g.split=k}
 if(c.kind==='term'){const L=stem(nrm(c.label));g.L=L;g.occ=[c.ids,...(c.alt||[])].filter(a=>a&&a.length);
  if(L.length>=2)for(let k=0;k<W.length;k++){if(!W[k]||SD.has(k))continue;let z='';for(let j=k;j<Math.min(W.length,k+4);j++){if(!W[j])break;z+=nrm(W[j][4]);
   if(z.startsWith(L)&&z.length<=L.length+3){if(k!==c.ids[0]){const a=[];for(let q=k;q<=j;q++)a.push(q);g.occ.push(a)}break}if(!L.startsWith(z))break}}}
 JC.set(c,g);return g}
const TXC=new WeakMap(),txN=s=>{let z=TXC.get(s);if(z==null){z=nrm(ownTxt(s));TXC.set(s,z)}return z};
function itemIds(s){const o=[];if(s.p==null||!P[s.p])return o;for(const k0 of ['steps','lines','parts','nodes','items'])for(const x of s[k0]||[])for(const l of [x&&x.ids,x&&x.symIds,x&&x.valIds])if(l!=null)for(const k of quiet(()=>ixs(s.p,l))||[])o.push([String(s.p),k]);return o}
function judge(ms){const SP={},AL={},FL={},IT={},g=(o,p)=>o[p]=o[p]||new Set(),T=ms.filter(m=>!/^(quiz|intro)$/.test(m.s.type)),J={};
 for(const m of T){const tb=m.s.type==='table';for(const [p,k] of m.fly){g(AL,p).add(k);g(FL,p).add(k);if(!tb)g(SP,p).add(k)}for(const [p,k] of m.cv)g(AL,p).add(k);for(const [p,k] of itemIds(m.s)){g(SP,p).add(k);g(IT,p).add(k)}}
 for(const p in P)for(const c of P[p].concepts||[]){if(!c||!c.ids||!c.ids.length||!listed(c)||!/^(table|figure|example|term|equation|rule)$/.test(c.kind))continue;const G=geo(p,c),sp=SP[p]||NOC.all,al=AL[p]||NOC.all;let v;
  if(c.kind==='term'){const TS=new Set(sp);if(G.L&&G.L.length>=2)for(const m of T)if(txN(m.s).includes(G.L))for(const [q,k] of m.cv.concat(m.fly))if(q===p)TS.add(k);
   for(const m of T)if(m.s.type!=='table')for(const [q,k] of m.fly)if(q===p)TS.add(k);v=G.occ.some(a=>a.every(k=>TS.has(k)));
   // 7라운드: 장면 글이 용어를 말하고, 그 장면이 용어가 나온 자리 바로 옆(±8단어)을 짚었으면 다룸 (u04 '나눗셈법': 500-579를 들어 올린 explain, 용어는 496·580)
   if(!v&&G.L&&G.L.length>=2)for(const m of T){if(!txN(m.s).includes(G.L))continue;const K=new Set();for(const [q,k] of m.cv.concat(m.fly))if(q===p)K.add(k);
    if(K.size&&G.occ.some(a=>a.every(k=>{for(let d=-8;d<=8;d++)if(K.has(k+d))return true;return false}))){v=true;break}}}
  // 식: 본문 장면이 번호 절반 이상을 들어 올렸거나, 단계·조각 번호로 절반 이상을 짚었음 (u04 식(7-2)를 steps 단계 ids로 짚은 경우)
  else if(c.kind==='equation'){const F=FL[p]||NOC.all,I=IT[p]||NOC.all;v=c.ids.filter(k=>F.has(k)).length*2>=c.ids.length||c.ids.filter(k=>I.has(k)).length*2>=c.ids.length}
  // 규칙: 가르친 장면(intro·퀴즈 말고)이 번호 절반 이상을 짚음 (intro·퀴즈 칠하기는 치지 않는다)
  else if(c.kind==='rule')v=c.ids.filter(k=>al.has(k)).length*2>=c.ids.length
  else if(c.kind==='example'){if(G.split==null)continue;const fr=a=>a.filter(k=>al.has(k)).length/a.length;v=fr(c.ids.slice(0,G.split))>=.5||fr(c.ids.slice(G.split))>=.5}
  else{if(!G.rows||G.rows.length<2)continue;v=G.rows.filter(r=>r.some(k=>sp.has(k))).length>=Math.min(.6*G.rows.length,5)}
  (J[p]=J[p]||{})[c.id]=v}
 return J}
// 끝 화면 체크리스트가 받는 커버 (coverage: 짚은 단어 전부, coverageBy: fly = 들어 올린 조각에 든 단어(퀴즈 힌트는 눌러야 보여서 hl), hl = 칠하기만 한 단어)
function outCov(){const coverage={};for(const [p,k] of CV)(coverage[p]=coverage[p]||new Set()).add(k);for(const p in coverage)coverage[p]=[...coverage[p]].sort((a,b)=>a-b);
 const cb={},put=(p,k,f)=>{const o=cb[p]=cb[p]||{fly:new Set(),hl:new Set()};o[f].add(k)};
 // 6라운드 ④: intro가 잠깐 들어 올린 것은 칠하기(hl)로만 친다 (커버 아님)
 for(const m of META){const nf=/^(quiz|intro)$/.test(m.s.type);if(!nf)for(const [p,k] of m.fly)put(p,k,'fly');for(const [p,k] of nf?m.cv.concat(m.fly):m.cv)put(p,k,'hl')}
 const J=judge(META),coverageBy={};for(const p in cb){const F=cb[p].fly;coverageBy[p]={fly:[...F].sort((a,b)=>a-b),hl:[...cb[p].hl].filter(k=>!F.has(k)).sort((a,b)=>a-b)}}
 for(const p in J){coverageBy[p]=coverageBy[p]||{fly:[],hl:[]};coverageBy[p].judged=J[p]}
 return {coverage,coverageBy}}
// 퀴즈 재검사에서 빼는 말 (부사·수량 말: 가르친 개념이 아니다)
const QSTOP=/^(전체|앞으로|오래|계속|모두|항상|가장|매우|서로|함께|다시|먼저|이미|아주|더욱|점점|자주|바로)$/;
// 6라운드 ③ 구조화 경고 (types BuildFlags). ix: 대본 객체 → 원래 장면 번호
function flagsOf(coverage,coverageBy,ix){const cv=covT(coverage,coverageBy),lab=(p,c)=>`p${p} ${String(c.label).slice(0,20)}`,body=META.filter(m=>!/^(quiz|intro)$/.test(m.s.type));
 const eq=[],fg=[],un=[];
 for(const p in P)for(const c of P[p].concepts||[]){if(!c||!c.star||!c.ids||!c.ids.length||!listed(c))continue;
  if(!doneOf(c,cv[p]||{all:new Set()}))un.push(lab(p,c));
  if(c.kind==='equation'&&!doneOf(c,cv[p]||{all:new Set()}))eq.push(lab(p,c));
  if(c.kind==='figure'){const A=new Set(body.flatMap(m=>m.cv.concat(m.fly).filter(([q])=>q===p).map(([,k])=>k)));if(c.ids.filter(i=>A.has(i)).length<.3*c.ids.length)fg.push(lab(p,c))}}
 // 컷·다듬기 뒤 퀴즈 재검사: 정답만의 낱말(다른 보기에 없는 명사) 절반 이상과 해설(why)에 나온 ★ 용어가 남은 본문 장면 글·들어 올린 원문에 있어야 한다
 const BT=body.map(m=>ownTxt(m.s)+' '+m.fly.map(([p,k])=>P[p]&&P[p].words[k]?P[p].words[k][4]:'').join(' ')).join(' '),BJ=nrm(BT),ET=new Set([...keyToks(BT),...nlist(BT).map(String)]);
 const TL=Object.entries(P).flatMap(([p,d])=>(d.concepts||[]).filter(c=>c&&c.star&&c.kind==='term').map(c=>stem(nrm(c.label)))).filter(x=>x.length>=2);
 const qu=[];for(const m of META){if(m.s.type!=='quiz')continue;const s=m.s,c0=(s.choices||[]).map(String),a0=+s.answer,oth=new Set(c0.filter((_,i)=>i!==a0).flatMap(nouns)),all=nouns(c0[a0]||''),nn=all.filter(x=>!oth.has(x)),N=(nn.length?nn:all).filter(x=>!/[\d²³¹⁰-⁹^√±×÷=+]/.test(x)&&!QSTOP.test(x)&&!/(한|된|되지|하지|져서|져요|진|워서|아서|어서)$/.test(x));
  const miss=N.filter(x=>!tokHit(x,ET,BJ)),wz=nrm(String(s.why||'')+' '+(c0[a0]||'')),tm=[...new Set(TL.filter(l=>wz.includes(l)&&!BJ.includes(l)))];
  if(N.length&&miss.length>N.length/2||tm.length)qu.push({i:ix(s),q:String(s.q||'').slice(0,40),miss:[...new Set([...(miss.length>N.length/2?miss:[]),...tm])]})}
 if(qu.length)LOG.push(...qu.map(x=>`검사: 퀴즈 정답 낱말 ${x.miss.join('·')}을 남은 장면이 가르치지 않아요 ("${x.q}")`));
 const ns=[],xd=[];for(const m of META){const f=FX.get(m.s);if(!f)continue;if(f.numSrc)ns.push({i:ix(m.s),nums:f.numSrc.nums,fix:f.numSrc.fix});if(f.exprDropped)xd.push({i:ix(m.s),reason:f.exprDropped})}
 const F=FLG||{};
 return {sameShape3:(F.same||[]).map(x=>({lay:x.lay,types:x.ms.map(m=>m.s.type),i:x.ms.map(m=>ix(m.s)),t0:+x.ms[0].t0.toFixed(1),t1:+(x.ms[2].t0+x.ms[2].d).toFixed(1)})),
  hook:F.hook||null,hookT:F.hookT!=null?+F.hookT.toFixed(1):null,starEqNotLifted:eq,starFigNotLifted:fg,
  shortUncovered:T<65&&un.length?{T:+T.toFixed(1),free:+(CAP-T).toFixed(1),stars:un}:null,quizUntaught:qu,numSrc:ns,exprDropped:xd,
  bottomGaps:F.gaps||[],tempo:!!TZ,recap:RC?RC.md||'full':'none'}}
// 끝 화면 체크리스트 기준(types covOf·doneOf)으로 다룬 ★ 열쇠 (p쪽 라벨20자)
function ckSet(){const {coverage,coverageBy}=outCov(),cv=covT(coverage,coverageBy),o=new Set();for(const p in P)for(const c of P[p].concepts||[])if(c&&c.star&&listed(c)&&doneOf(c,cv[p]||{all:new Set()}))o.add(`p${p} ${String(c.label).slice(0,20)}`);return o}
function build(pages,script){pages=Object.fromEntries(Object.entries(pages||{}).map(([p,d])=>[p,{...d,words:normWords(d.words||[])}]));const sc0=((script&&script.scenes)||[]).slice(0,14).map(normSc);
 NORC=0;TZ=0;const OI=new Map(sc0.map((s,i)=>[s,i])),note=[],CUT=[];let list=sc0,Tt=run(pages,script,list);const ST=starsOf(),TC=()=>Tt-(RC?RC.d:0),FT0=TC();
 const key=x=>x.p+':'+x.c.id,lab=y=>`p${y.p} ${y.c.label.slice(0,20)}`,re=()=>{Tt=run(pages,script,list)},B0=ckSet();
 // 장면 m을 빼면 잃는 ★ 수 (지금 다룬 것 중)
 // 5라운드 ①: 길이 컷의 ★는 '가르친 커버'로만 센다 — 들어 올린 번호(fly), 또는 장면 글(say·plain·parts…)에 그 낱말이 나오는 장면·표/그림을 단계로 짚은 장면의 칠하기.
 // intro·퀴즈·머리글 칠하기만으로는 다룬 것이 아니다 (그 ★의 유일한 설명 장면이 값 0으로 잘리지 않게)
 const TL=new Map(ST.map(x=>[x,/^(term|box)$/.test(x.c.kind)?stem(nrm(x.c.label)):''])),TX=new Map(),txOf=m=>{if(!TX.has(m.s))TX.set(m.s,nrm(ownTxt(m.s)));return TX.get(m.s)};
 // 5라운드 검수: 예제·그림·표·상자 ★는 장면 글이 그 번호를 부르거나("예제 3-4", "그림 6.1"), 장면이 ★ 낱말 절반 이상을 짚으면 가르친 것 (explain 하나가 예제를 통째로 풀어도 값 0으로 잘리던 것)
 const esc=z=>z.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),dz=z=>String(z||'').normalize('NFKC').replace(/\s+/g,'').replace(/[–—]/g,'-');
 const LN=new Map(ST.map(x=>{const g=/^(example|figure|table|box)$/.test(x.c.kind)&&dz(x.c.label).match(/(예제|그림|표|사례|도표|example|figure|fig\.?|table)\[?(\d+(?:[.\-]\d+)*)/i);return [x,g?new RegExp(esc(g[1])+'\\[?'+esc(g[2])+'(?![\\d])','i'):null]}));
 const RX=new Map(),rxOf=m=>{if(!RX.has(m.s))RX.set(m.s,dz(ownTxt(m.s)));return RX.get(m.s)};
 const HI=new Map(),hiOf=(m,p)=>{let o=HI.get(m);if(!o){o={};for(const [q,k] of m.cv.concat(m.fly))(o[q]=o[q]||new Set()).add(k);HI.set(m,o)}return o[p]||NOC.all};
 const half=(m,x)=>{const S=hiOf(m,x.p),n=x.c.ids.filter(i=>S.has(i)).length;return x.c.kind==='term'?n===x.c.ids.length&&!/^(steps|tree|table)$/.test(m.s.type):n*2>=x.c.ids.length};
 const teach=(m,x)=>x.c.kind!=='term'&&/^(steps|tree|table)$/.test(m.s.type)||TL.get(x).length>=2&&txOf(m).includes(TL.get(x))||!!LN.get(x)&&LN.get(x).test(rxOf(m))||!/^(quiz|intro)$/.test(m.s.type)&&half(m,x);
 const doneT=ms=>{const o=new Set(),J=judge(ms);for(const x of ST){const all=new Set(),fly=new Set();for(const m of ms){if(/^(quiz|intro)$/.test(m.s.type))continue;
   // 용어는 표·단계·가지 장면의 머리글·칸에 걸린 것으로 치지 않는다 (그 장면 글에 낱말이 나와야)
   if(x.c.kind==='term'&&/^(table|steps|tree)$/.test(m.s.type)&&!teach(m,x))continue;
   for(const [p,k] of m.fly)if(String(p)===x.p){all.add(k);fly.add(k)}if(teach(m,x))for(const [p,k] of m.cv)if(String(p)===x.p)all.add(k)}// 길이 컷은 너그럽게: 예전 규칙(가르친 커버 절반) 또는 체크리스트 판정(judged)이 다룸이면 다룸 (표의 짚은 행이 60% 미만이어도 그 표 장면은 ★를 맡는다)
   if(doneOf(x.c,{all,fly})||J[x.p]&&J[x.p][x.c.id])o.add(key(x))}return o};
 // 6라운드: 너그러운 기준으로 잃는 ★가 없어도, 끝 화면 체크리스트 판정(judged)에서 이 장면만 맡은 ★가 있으면 그것도 고유★로 센다
 const uOf=(m,D0)=>{const R=META.filter(x=>x!==m),D1=doneT(R);let u=ST.filter(x=>D0.has(key(x))&&!D1.has(key(x))).length;
  if(!u){const J0=judge(META),J1=judge(R),on=(J,x)=>!!(J[x.p]&&J[x.p][x.c.id]);u=ST.filter(x=>on(J0,x)&&!on(J1,x)).length}return u};
 // 잃은 ★: 가르친 커버(doneT) 기준 + 끝 화면 체크리스트(ckSet) 기준 둘 다 (체크리스트엔 다룸인데 컷으로 빠진 ★가 '길이 컷' 표시 없이 사라지지 않게)
 const dz0=()=>{const d=doneT(META);d.ck=ckSet();return d};
 const lostOf=D0=>{const D1=doneT(META),C1=ckSet(),o=new Set(ST.filter(y=>D0.has(key(y))&&!D1.has(key(y))).map(lab));if(D0.ck)for(const k of D0.ck)if(!C1.has(k))o.add(k);return [...o]};
 // 절(x.y) 단위 유일 장면: 장면이 가장 많이 짚은 절. 머리말(절 앞, "0")은 치지 않는다
 const secM=m=>{const c={};for(const [p,k] of m.cv.concat(m.fly)){const z=SECF(p,k);c[z]=(c[z]||0)+1}let b=null;for(const z in c)if(!b||c[z]>c[b])b=z;return b&&b!=='0'?b:null};
 const secN=m=>{const z=secM(m);return z==null?9:META.filter(x=>!/^(quiz|intro)$/.test(x.s.type)&&secM(x)===z).length};
 const cutRec=(type,reason,lost)=>{const c={type,reason,stars:lost};CUT.push(c);note.push('길이: '+reason+(lost.length?` · ★ ${lost.join(', ')}가 빠졌어요`:''))};
 // ⓪ explain 2개까지
 for(let n=0;n<14;n++){const E=META.filter(m=>m.s.type==='explain');if(E.length<=2)break;const D0=dz0(),q0=nQ(),old=list;
  const C=E.map(m=>{const u=uOf(m,D0),h=ansFr(m,0)>=.5?1:0;return {m,u,h,v:(u*10+h*5)/Math.max(.1,m.d)}}).sort((a,b)=>a.v-b.v||a.u-b.u);
  // 퀴즈도 안 잃고 다른 장면도 안 끌고 가는 것 → 퀴즈만 지키는 것 → 가장 싼 것
  const k0=snap();let x=null,y=null;for(const c of C){list=old.filter(s=>s!==c.m.s);re();if(nQ()>=q0){if(!casc(k0)){x=c;break}y=y||c}}
  x=x||y||C[0];list=old.filter(s=>s!==x.m.s);re()
  cutRec('explain',`설명 장면이 ${E.length}개라 2개 초과분 explain 장면(${x.m.d.toFixed(1)}초)을 뺐어요 (값 ${x.v.toFixed(2)}${x.h?', 훅답변':''})`,lostOf(D0))}
 // ① 압축
 if(TC()>TGT){let need=TC()-TGT;const sq=list.map(s=>squeeze(s,ST)),use=new Set(sq.map((x,i)=>i).filter(i=>!sq[i].sv&&sq[i].o!==list[i]));
  for(const i of sq.map((x,i)=>i).filter(i=>sq[i].sv>0).sort((a,b)=>sq[b].sv-sq[a].sv)){if(need<=0)break;use.add(i);need-=sq[i].sv}
  if(use.size){const T0=TC(),q0=nQ(),D0=dz0(),L0=list,bad=()=>{if(nQ()<q0)return true;const D1=doneT(META);if([...D0].some(k=>!D1.has(k)))return true;const C1=ckSet();return [...D0.ck].some(k=>!C1.has(k))},put=U=>{list=L0.map((s,i)=>{if(!U.has(i))return s;OI.set(sq[i].o,OI.get(s));return sq[i].o});Tt=run(pages,script,list)};
   put(use);
   // 퀴즈나 ★를 잃으면 장면 하나씩 다시 해 보고 잃게 하는 것은 빼 둔다
   if(bad()){const ok=new Set();for(const i of use){put(new Set([...ok,i]));if(bad())note.push(`압축: ${sq[i].o.type} 장면은 줄이면 퀴즈·★를 잃어서 그대로 뒀어요`);else ok.add(i)}use.clear();ok.forEach(i=>use.add(i));put(use)}
   {const lo=lostOf(D0);if(lo.length)cutRec('squeeze',`압축으로 체크리스트 ★가 빠졌어요`,lo)}
   note.push(`압축: ${T0.toFixed(1)}초라 단계를 3개로 줄였어요 (${[...use].filter(i=>sq[i].sv).length}장면) · sum과 같은 say ${[...use].filter(i=>!sq[i].sv).length}개 뺌 → ${TC().toFixed(1)}초`)}}
 // ② 값 기반 컷 (lv 0) → ③ 상한 (lv 1~3: 잠금을 하나씩 푼다)
 let HOLD=0;const BAN=new Set(),KEEP=new Set(),DEP=new Set(),over=lv=>lv?Tt>CAP:TC()>TGT;
 // 6라운드 ②: 숫자·기호 출처 장면(DEP)은 값이 0이어도 빼지 않는다: 뒤 explain 식의 숫자를 혼자 대는 장면(그 explain이 스스로 들어 올리지 않은 수),
 // 재료의 기호·값을 뒤 장면의 식·say·then이 쓰는 vars
 const wTxt=a=>a.map(([p,k])=>P[p]&&P[p].words[k]?P[p].words[k][4]:'').join(' ');
 const depSet=()=>{const o=new Set();META.forEach((e,j)=>{
   if(e.s.type==='vars'){const i=list.indexOf(e.s);if(i>=0){const cx=trimCtx(list,i,ST);cx.txt=cx.txt.replace(String(e.s.say||''),'');if((e.s.items||[]).some(it=>itemUsed(e.s,it,quiet(()=>ixs(e.s.p,it&&it.symIds))||[],cx)))o.add(e.s)}}
   if(e.s.type!=='explain'||!e.s.expr||(FX.get(e.s)||{}).exprDropped)return;const own=new Set(nlist(wTxt(e.fly.concat(e.cv))));
   for(const n of [...new Set(nlist(String(e.s.expr)))].filter(n=>n!==0&&n!==1&&n!==100&&!own.has(n))){
    const sup=META.slice(0,j).filter(m=>m.s.type!=='quiz'&&m.s.type!=='intro'&&(Object.keys(m.Va||{}).some(k=>Math.abs(m.Va[k]-n)<1e-9&&m.V[k]!==m.Va[k])||nlist(wTxt(m.fly)).some(v=>Math.abs(v-n)<1e-9)));
    if(sup.length===1)o.add(sup[0].s)}});return o};
 // 7라운드: 식(expr)을 계산하는 유일한 explain은 lv0(목표 길이)에서 빼지 않는다 (s04 T계정: 영상의 유일한 계산 장면이 값 0으로 빠짐)
 const soleX=m=>m.s.type==='explain'&&!!m.s.expr&&!(FX.get(m.s)||{}).exprDropped&&META.filter(x=>x.s.type==='explain'&&x.s.expr&&!(FX.get(x.s)||{}).exprDropped).length===1;
 // 7라운드: 숫자·기호 출처(DS)는 lv0에서만 잠근다. 상한(lv1~)에서도 잠그면 출처를 남기고 그것을 쓰는 장면(훅의 답 explain)을 빼는 거꾸로 된 컷이 난다 (r4 s03)
 const cutLoop=lv=>{for(let n=0;n<16&&over(lv);n++){const nq=nQ(),body=p=>META.filter(m=>m.s.type!=='quiz'&&m.s.p!=null&&String(m.s.p)===String(p)).length;
  const D0=dz0(),ex=lv?Tt-CAP:TC()-TGT,DS=lv<1?depSet():new Set();
  const C=META.filter(m=>m.s.type!=='intro').map(m=>{const q=m.s.type==='quiz',u=q?0:uOf(m,D0);
   const h=!q&&ansFr(m,0)>=.5?1:0,oq=q&&nq<=1?1:0;return {m,u,h,oq,v:(u*10+h*5+oq*3)/Math.max(.1,m.d),lock:oq>0||u>0&&lv<3||KEEP.has(m.s)&&lv<2||DEP.has(m.s)||lv<1&&(DS.has(m.s)||!q&&(h>0||soleX(m)||m.s.p!=null&&body(m.s.p)<2||secN(m)<2))}}).filter(x=>!x.lock);
  // 값이 같으면: ★ 적은 것 → 넘친 만큼을 한 번에 덮는 가장 짧은 장면 → 없으면 가장 긴 장면
  // lv3(★ 잠금을 푼 뒤)은 잃는 ★가 적은 것 먼저, 같으면 훅의 답이 없는 것 → 넘친 만큼을 덮는 가장 짧은 것 → 값. lv0은 훅의 답 장면(h)을 잠근다
  const fit=x=>x.m.d>=ex?x.m.d:1e3-x.m.d;C.sort(lv>=3?(a,b)=>a.u-b.u||a.h-b.h||fit(a)-fit(b)||a.v-b.v:(a,b)=>a.v-b.v||a.u-b.u||fit(a)-fit(b));
  // 값 0인 장면(★·훅답변 없음, 남는 퀴즈)이 없으면 장면을 빼기 전에 항목부터 하나씩 다듬는다 (★를 잃으면 되돌리고 그 항목은 다시 안 본다)
  // lv3: 다듬기가 잃는 ★가 가장 싼 장면 컷보다 적으면 받아들인다
  // 값 0 장면이라도 넘친 만큼이 그 장면 길이의 절반이 안 되면 통째로 빼기 전에 다듬기부터 (예: 9강 derive 10초를 2.9초 때문에 빼지 않게)
  // 5라운드 ①: 장면을 통째로 빼기 전에 늘 다듬기부터 (값 0 장면이라도)
  // 7라운드: 상한(lv1~)에서 잠긴 항목밖에 없고 다음 컷이 아까운 장면(★·훅의 답·유일한 계산·숫자 출처)이면, 약한 잠금부터 하나씩 풀어 다듬기를 다시 본다 (대비 쌍·★ 줄 → 퀴즈·기호 풀이 → 수·say). 식(expr)에 쓰는 재료는 끝까지 잠근다
  // 7라운드: 상한을 3초 안으로 넘겼는데 빼려는 장면이 아까우면(★·훅의 답·유일한 계산·숫자 출처) 템포를 한 번 더 줄여 본다 (r4 u05: 0.1초 때문에 훅의 답 표 12.5초를 뺌).
  // 약한 잠금(대비 쌍·★ 줄)을 푼 다듬기 다음, 강한 잠금(퀴즈·기호 풀이·수·say)을 풀기 전에
  const z2=()=>{if(!(lv&&TZ===1&&Tt-CAP<3&&C.length&&(C[0].u>0||C[0].h>0||soleX(C[0].m)||depSet().has(C[0].m.s))))return false;const T0=Tt;TZ=2;re();
   if(Tt<T0-.05){note.push(`템포 압축 2단: ${T0.toFixed(1)}초라 ${C[0].m.s.type} 장면을 빼기 전에 읽기 시간을 더 줄였어요 → ${Tt.toFixed(1)}초`);return true}TZ=1;re();return false};
  {let ok=false,ri=0,dv=null;const dear=()=>{if(dv==null){const c=C[0];dv=!!c&&(c.u>0||c.h>0||soleX(c.m)||(lv<1?DS:depSet()).has(c.m.s))}return dv},mx=lv<3?0:C.length?C[0].u-1:99,RX=[null,new Set(['pair']),new Set(['pair','star']),new Set(['pair','star','quiz','def']),new Set(['pair','star','quiz','def','num','say'])];
   for(let g=0;g<10&&!ok;g++){const T0=TC(),tc=list.map((s,i)=>({i,r:trimOf(s,ST,BAN,trimCtx(list,i,ST),RX[ri])})).filter(x=>x.r).sort((a,b)=>b.r.n-a.r.n||META.findIndex(m=>m.s===list[b.i])-META.findIndex(m=>m.s===list[a.i]));
    if(!tc.length){if(lv>=1&&dear()){if(ri===2&&z2()){ok=true;break}if(ri<RX.length-1){ri++;continue}}break}
    const {i,r}=tc[0],old=list,q0=nQ(),k0=snap();OI.set(r.o,OI.get(list[i]));list=list.map((s,j)=>j===i?r.o:s);re();const lost=lostOf(D0);
    if(lost.length>mx||nQ()<q0||casc(k0)||TC()>=T0-.3){BAN.add(r.it);list=old;re();continue}
    ok=true;const iz=String(r.it&&(r.it.sym||r.it.label||r.it.say||r.it.plain||r.it.name)||'').replace(/\*\*/g,'').slice(0,18),msg=`다듬기: ${T0.toFixed(1)}초라 ${r.o.type} 장면의 항목 하나를 뺐어요 (${r.n}→${r.n-1}${iz?` "${iz}"`:''}${r.lk?`, 잠금 ${r.lk}를 풀고`:''}) → ${TC().toFixed(1)}초`;
    if(lost.length)cutRec(r.o.type,`${CAP}초 상한 `+msg,lost);else note.push(msg)}
   if(ok)continue}
  if(!C.length)return false;
  // lv0에서 다듬기로도 못 줄였고, 넘친 만큼이 장면 길이의 절반이 안 되며 정리 카드만 빼면 상한 안이면: 장면을 지키고 ③에서 정리 카드를 뺀다
  if(!lv&&C[0].v===0&&ex*2<C[0].m.d&&TC()<=CAP){note.push(`길이 컷 보류: ${TC().toFixed(1)}초로 ${ex.toFixed(1)}초 넘쳤지만 ${C[0].m.s.type} 장면(${C[0].m.d.toFixed(1)}초)을 통째로 빼는 대신 정리 카드를 줄여요`);HOLD=1;return false}
  // 6라운드 ②: 장면을 통째로 빼기 전에 템포 압축부터 (한 번만, 상한 안이면 끝에서 다시 풀어 본다)
  if(!TZ){const T0=TC();TZ=1;re();note.push(`템포 압축: ${T0.toFixed(1)}초라 장면을 빼기 전에 읽기 시간을 줄였어요 → ${TC().toFixed(1)}초`);continue}
  if(z2())continue;
  const x=C[0],msg=`${lv?Tt.toFixed(1)+`초(상한 ${CAP}초)`:TC().toFixed(1)+'초'}라 ${x.m.s.type} 장면(${x.m.d.toFixed(1)}초)을 뺐어요`;
  {const q0=nQ()-(x.m.s.type==='quiz'?1:0),old=list,k0=snap();list=list.filter(s=>s!==x.m.s);re();
   // 다른 장면이 이 장면에 기대고 있었으면(빼면 따라 실패) 되돌리고 어느 단계에서도 다시 보지 않는다 (마지막 뒤에서부터 컷만 예외)
   if(casc(k0)){DEP.add(x.m.s);list=old;re();note.push(`길이 컷 보류: ${x.m.s.type} 장면은 빼면 다른 장면이 따라 빠져서 남겼어요`);continue}
   // 이 장면이 다른 퀴즈의 힌트 자리를 맡고 있었으면(퀴즈 게이트에서 퀴즈가 빠짐) 되돌리고 다시 보지 않는다. lv2부터는 퀴즈가 하나라도 남으면 뺀다
   if(lv<2&&nQ()<q0||nQ()<1&&q0>=1){KEEP.add(x.m.s);list=old;re();note.push(`길이 컷 보류: ${x.m.s.type} 장면은 빼면 퀴즈가 빠져서 남겼어요`);continue}}
  cutRec(x.m.s.type,msg+` (값 ${x.v.toFixed(2)}${x.h?', 훅답변':''}${x.u?`, 고유★ ${x.u}`:''})`,lostOf(D0))}return true};
 cutLoop(0);if(TC()>TGT&&!HOLD)note.push(`잠금 안에서는 더 못 줄여요: ${TC().toFixed(1)}초 (남은 장면은 ★를 혼자 맡거나 마지막 퀴즈·쪽의 유일한 장면)`);
 // ③ 상한
 // 6라운드 ②: 장면을 더 빼기 전에 템포 압축 (읽기 시간 아래·위 끝 ×0.85, 식 결과 2.6→1.8초, 단계 최소 2.4초). 75초 상한은 그대로
 // 단, ⓪~②에서 장면을 지키려고 정리 카드를 줄이기로 했으면(HOLD, 9강 예시) 정리 카드부터 빼 본다
 if(HOLD&&Tt>CAP&&RC){NORC=1;re();note.push(`상한: ${CAP}초라 끝 정리 카드를 뺐어요`)}
 if(Tt>CAP&&!TZ){const T0=Tt;TZ=1;re();note.push(`템포 압축: ${T0.toFixed(1)}초라 장면을 빼기 전에 읽기 시간을 줄였어요 → ${Tt.toFixed(1)}초`)}
 const cap=Tt>CAP;if(cap&&RC){NORC=1;re();note.push(`상한: ${CAP}초라 끝 정리 카드를 뺐어요`)}
 for(let lv=1;lv<=3&&Tt>CAP;lv++)cutLoop(lv);
 // 끝으로: 뒤 본문 장면부터 (퀴즈 1개는 남긴다)
 for(let n=0;n<14&&Tt>CAP;n++){const D0=dz0(),q0=nQ(),B=META.filter(m=>!/^(intro|quiz)$/.test(m.s.type)).reverse(),old=list;if(!B.length)break;
  const k0=snap();let x=null,y=null;for(const m of B){list=old.filter(s=>s!==m.s);re();if(nQ()>=Math.min(1,q0)){if(!casc(k0)){x=m;break}y=y||m}}
  x=x||y||B[0];list=old.filter(s=>s!==x.s);re()
  cutRec(x.s.type,`${CAP}초 상한이라 뒤쪽 ${x.s.type} 장면(${x.d.toFixed(1)}초)을 뺐어요`,lostOf(D0))}
 if(Tt>CAP)note.push(`상한: ${Tt.toFixed(1)}초로 ${CAP}초 상한을 못 지켰어요 (intro·퀴즈만으로 넘침)`);
 // 줄어서 자리가 나면 정리 카드를 다시 붙인다
 if(NORC){NORC=0;re();if(Tt>CAP){NORC=1;re()}else note.push(`정리 카드를 다시 붙였어요 → ${Tt.toFixed(1)}초`)}
 // 컷으로 자리가 났으면 템포 압축을 푼다 (상한 안일 때만)
 if(TZ){const z0=TZ;TZ=0;re();if(Tt>CAP&&z0===2){TZ=1;re()}if(Tt>CAP){TZ=z0;re()}else note.push(`템포 압축을 ${TZ?'1단으로 ':''}풀었어요 → ${Tt.toFixed(1)}초`)}
 // 안전망: 처음 빌드(B0)에서 체크리스트에 다룸이던 ★가 끝에 빠졌는데 어느 컷에도 안 적혔으면 길이 컷으로 적는다
 {const C1=ckSet(),had=new Set(CUT.flatMap(c=>c.stars)),miss=[...B0].filter(k=>!C1.has(k)&&!had.has(k));if(miss.length)cutRec('length','길이를 줄이다 체크리스트 ★가 빠졌어요',miss)}
 // 실패 번호(i)는 원래 대본의 장면 번호로 돌린다 (길이 때문에 뺀 장면은 실패가 아니다)
 const fails=FAILS.map(f=>({...f,i:OI.has(list[f.i])?OI.get(list[f.i]):-1}));
 T=Tt;LOG.push(...note);check(META,T);
 // 보는 화면용: 장면 눈금(진행 막대), 빠진 장면 수, 쪽마다 쓴 단어 번호(칠하기·들어 올리기·퀴즈 힌트 포함; 마무리 체크리스트)
 const {coverage,coverageBy}=outCov();
 // 6라운드 ③: 구조화 경고 (make.ts problemsOf가 패치 사유로 쓴다, 이름은 types BuildFlags)
 const ix=s=>OI.has(s)?OI.get(s):-1,flags={T0:+FT0.toFixed(1),...flagsOf(coverage,coverageBy,ix)};
 return {log:LOG.slice(),T,scenes:META.map(m=>({type:m.s.type,t0:+m.t0.toFixed(2),t1:+(m.t0+m.d).toFixed(2),pages:[...new Set(m.cv.concat(m.fly).map(([p])=>+p))].filter(isFinite).sort((a,b)=>a-b)})),dropped:Math.max(0,((script&&script.scenes)||[]).length-META.length),fails,coverage,coverageBy,cut:CUT,capped:cap,flags}}

// 답 안 한 퀴즈가 보이는 동안 쪽을 블러 (퀴즈 칸 뒤 쪽에 정답이 그대로 읽히지 않게). draw마다 퀴즈 fn이 QZ를 올린다
let QZ=0;
function draw(t){const c=camAt(t);PIN.style.transform=`translate(${c.tx}px,${c.ty}px) scale(${c.s})`;QZ=0;
 if(!LAND&&WIN){const h=kf(WK,t)[0]+'px';WIN.style.height=h;DIM.style.height=h}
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
 PIN.style.filter=QZ>.01?`blur(${(9*QZ).toFixed(1)}px)`:'';
 if(LAND){let dm=0;for(const o of EL){if(o.e===DIM)dm=Math.max(dm,kf(o.K,t)[3]);else if(o.mode==='fly'){const a=kf(o.K,t)[3];dm=Math.max(dm,a*clamp((t-o.t0)/.6))}else if(o.mode==='raw'&&o.e!==DIM&&o.e.classList.contains('chart'))dm=Math.max(dm,+o.e.style.opacity||0)}DIM.style.opacity=String(dm)}}
function clear(){PIN.style.filter='';EL=[];GATES=[];WK=[[0,WH0]];LAY.innerHTML='';PIN.innerHTML='';DIM.style.opacity=0;if(!LAND&&WIN){WIN.style.height='';DIM.style.height=''}T=1}
/** from에서 to로 갈 때 걸리는, 아직 답하지 않은 퀴즈 (그 자리에서 멈춘다) */
function gate(from,to){for(const g of GATES)if(g.picked<0&&g.t>from-1e-6&&g.t<=to)return g;return null}
return {build,draw,clear,gate,get gates(){return GATES},get T(){return T},reset(){EL.forEach(o=>o.reset&&o.reset())},evalExpr};
}
