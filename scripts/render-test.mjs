// Engine test for the 1201B picture kits (design-final §6.3, WP1).
// Parses, lints and renders (headless, through draw.ts with a small DOM stand-in) one sample short per kit — saw, EPQ saw, curve, step,
// eq, flat chart, page + opener — and the built library series, and checks that the library parses exactly as it did where this branch left main.
// draw.ts is @ts-nocheck, so tsc proves nothing about it: the director runs with strict:true, where a drawing error throws instead of
// being skipped, and zero skips are required.
// Run: node scripts/render-test.mjs          (exit 1 on any failure)
import { createJiti } from "jiti";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const jiti = createJiti(import.meta.url);
const S = await jiti.import(path.join(ROOT, "lib/film/script.ts"));
const C = await jiti.import(path.join(ROOT, "lib/film/core.ts"));
const D = await jiti.import(path.join(ROOT, "lib/film/draw.ts"));
const L = await jiti.import(path.join(ROOT, "lib/film/library.ts"));
const EQ = await jiti.import(path.join(ROOT, "lib/film/eqlayout.ts"));

let fails = 0, checks = 0;
const ok = (cond, what) => { checks++; if (!cond) { fails++; console.log("  FAIL " + what); } };
const near = (got, want, tol, what) => ok(Math.abs(got - want) <= tol, `${what}: got ${got}, want ${want} ± ${tol}`);

// ---------- a DOM stand-in: just what draw.ts touches ----------
class El {
  constructor(tag) { this.tagName = tag; this.attrs = new Map(); this.childNodes = []; this.parentNode = null; this._text = ""; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  removeAttribute(k) { this.attrs.delete(k); }
  appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.childNodes.push(c); return c; }
  insertBefore(c, ref) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; const k = ref ? this.childNodes.indexOf(ref) : -1; if (k < 0) this.childNodes.push(c); else this.childNodes.splice(k, 0, c); return c; }
  removeChild(c) { const k = this.childNodes.indexOf(c); if (k >= 0) this.childNodes.splice(k, 1); c.parentNode = null; return c; }
  get firstChild() { return this.childNodes[0] || null; }
  set textContent(v) { this._text = String(v); }
  get textContent() { return this._text; }
  getContext() { return null; } // no canvas: draw.ts falls back to estimated text widths
}
globalThis.document = { createElementNS: (_ns, tag) => new El(tag), createElement: (tag) => new El(tag) };
const walk = (e, f) => { f(e); e.childNodes.forEach((c) => walk(c, f)); };

/** Render a script at many moments; returns the number of frames, elements seen and bad attribute values. */
async function render(script, opts = {}) {
  const svg = new El("svg"), d = D.createDirector(svg, Object.assign({ strict: true }, opts));
  const info = await d.load(script, opts);
  let frames = 0, els = 0;
  const bad = [];
  for (let t = 0; t <= info.dur + 0.01; t += 0.2) {
    d.seek(Math.min(t, info.dur - 0.01));
    frames++;
    walk(svg, (e) => { els++; e.attrs.forEach((v, k) => { if (/NaN|undefined|Infinity/.test(v) && bad.length < 5) bad.push(`${e.tagName}.${k}=${v} @${t.toFixed(1)}s`); }); });
  }
  return { frames, els, bad, info, model: d.model };
}

// ---------- the sample shorts, one per kit ----------
const SAW = `TITLE 재고는 왜 톱니 모양일까?
GIVEN 1000=한 번 주문량 Q; 100=하루 수요 D
#1 ref=p.3 | 한 번에 *1,000개*를 들여와요
plot p xr=0..32 yr=0..1200 xl="시간(일)" yl="재고(개)" xt=0,10,20,30 yt=0,500,1000 textbook
psaw p inv Q=1000 D=100 n=3 c=Q "재고"
#2 ref=p.3 | 하루 *100개*씩 줄어 바닥나요
ptrace p inv dur=2.4
#3 | 바닥나면 다시 1,000개
pulse p
#4 | 평균 재고는 얼마일까요?
ask 평균 재고는? | 500개 | 1,000개 | 0개
#5 ref=p.4 | 평균은 딱 *절반*이에요
pmark p y=500 "평균 Q/2" dash
parea p inv to=0 x=0..10
#6 | 주기재고는 Q의 절반
focus p
END 주기재고 = Q/2
=== STUDY
QUIZ | kind=mcq | 주기재고가 Q/2인 이유는? | 재고가 일정하게 줄어 평균이 절반 | 주문할 때마다 Q가 쌓여서 @M-half | 안전재고 때문 @M-safety | ref=p.4 | why=Q에서 0까지 고르게 줄어요
QUIZ | kind=num | D=24000, S=2000, C=250, h=0.25일 때 EOQ는? | ans=sqrt(2*24000*2000/(0.25*250)) | tol=1 | unit=개 | wrong=876:M-no2 | ref=p.17
QUIZ | kind=recall | 재고가 톱니 모양인 이유를 한두 문장으로 | rubric=한 번에 Q가 들어옴;매일 같은 양이 나감;바닥에서 다시 채움 | ref=p.3
MIS M-half | p.4 | 주기재고는 Q다 | 재고가 Q에서 0까지 일정하게 줄어 평균은 절반 | 주기재고 = Q/2
MIS M-safety | p.4 | 주기재고는 안전재고다 | 안전재고는 수요 변동 대비분 | 주기재고는 주문량 때문에 생긴다
MIS M-no2 | p.17 | 2를 빠뜨림 | EOQ는 √(2DS/H) | 2를 곱한다
EXPLAIN core=재고는 Q에서 0까지 고르게 줄어 평균이 Q/2
EXPLAIN legend=Q:한 번 주문량[개];D:수요[개/일]
EXPLAIN derive=한 사이클 평균 = (Q+0)/2
EXPLAIN trap=M-half`;

const EPQ = `TITLE 만들면서 쓰면 재고는?
GIVEN 1131.6=로트 크기 Q; 12000=연간 수요 D; 48000=연간 생산율 P
#1 ref=p.31 | 만들면서 *동시에* 써요
plot p xr=0..0.3 yr=0..1300 xl="시간(년)" yl="재고(개)" xt=0,0.1,0.2,0.3 yt=0,500,1000 textbook
psaw p inv Q=1131.6 D=12000 P=48000 n=3 ghost c=Q "재고"
#2 | 꼭대기는 Q보다 낮아요
pulse p
#3 | 꼭대기는 얼마일까요?
ask 꼭대기 재고는? | 849개 | 1,132개 | 566개
#4 ref=p.31 | Q(1−D/P) = *849개*
pmark p y=848.7 "최대 849"
#5 | 생산율이 클수록 Q에 가까워요
focus p
END 최대재고 = Q(1−D/P)`;

const CURVE = `TITLE 총비용은 왜 U자일까?
GIVEN 12000=연간 수요 D; 4000=1회 주문비 S; 100=보관비 H; 6000000=자재비
#1 ref=p.16 | 주문을 크게 하면 *주문비*가 줄어요
plot p xr=0..2500 yr=0..250000 xl="한 번 주문량 Q" yl="1년 비용($)" xt=0,1000,2000 yt=0,100000,200000 textbook
pfn p oc "12000*4000/x" c=S "주문비"
#2 ref=p.16 | 대신 *보관비*가 늘어요
pfn p hc "100*x/2" c=H "보관비"
#3 ref=p.16 | 둘을 더하면 U자
psum p tc oc+hc c=ink w=3 "총비용"
#4 | 가장 낮은 곳은 어디일까요?
ask 총비용이 가장 낮은 Q는? | 두 비용이 비슷한 곳 | 맨 왼쪽 | 맨 오른쪽
#5 ref=p.18 | 바닥은 *980개*에서
pmin p tc "Q*"
#6 ref=p.16 | 자재비는 Q와 상관없이 평평
pflat p mc 6000000 "자재비 $6,000,000" ybreak
#7 | 바닥 근처는 *평평*해요
set p xr=700..1300 yr=95000..110000 note="확대"
ptan p tc x=980
END 최적 주문량은 약 980개`;

const STEP = `TITLE 많이 사면 싸지는 할인, 몇 개 살까?
GIVEN 120000=연간 수요 D; 100=1회 주문비 S; 0.2=보관비율 h; 3.00=0~4,999개 단가; 2.96=5,000~9,999개 단가; 2.92=10,000개 이상 단가; 5000=구간 하한; 10000=구간 하한
#1 ref=p.31 | 많이 살수록 *단가*가 내려가요
plot pr xr=0..15000 yr=2.85..3.05 xl="한 번 주문량" yl="단가($)" xt=0,5000,10000 yt=2.9,3 h=420 textbook
pstep pr c "0..4999:3.00 5000..9999:2.96 10000..:2.92" c=ink "단가"
#2 ref=p.36 | 구간마다 *총비용* 곡선이 달라요
clear
plot p xr=0..15000 yr=350000..380000 xl="한 번 주문량 Q" yl="1년 총비용($)" xt=0,5000,10000 yt=350000,360000,370000 textbook
pfn p tc0 "120000*100/x+0.2*3.00*x/2+120000*3.00" range=0..4999 faint c=S
pfn p tc1 "120000*100/x+0.2*2.96*x/2+120000*2.96" range=5000..9999 faint c=H
pfn p tc2 "120000*100/x+0.2*2.92*x/2+120000*2.92" range=10000..15000 c=Q
#3 | 어디가 가장 쌀까요?
ask 가장 싼 주문량은? | 10,000개 | 6,410개 | 4,999개
#4 ref=p.38 | 하한 *10,000개*에서 가장 싸요
pmin p tc0,tc1,tc2 "Q*"
#5 | 계단의 끝이 답이 돼요
focus p
END 전 단위 할인: 하한으로 올려 비교`;

const EQS = `TITLE EOQ 공식에 숫자를 넣으면?
GIVEN 12000=연간 수요 D; 4000=1회 주문비 S; 100=보관비 H
#1 ref=p.17 | EOQ 공식이에요
eq e "Q^* = sqrt(2*D*S/(H))"
#2 ref=p.17 | *S*가 커지면 Q도 커져요
set e hi=S
#3 ref=p.18 | 숫자를 넣어요
set e sub="D=12000,S=4000,H=100" hi=""
#4 | 계산하면 얼마일까요?
ask 약 몇 개일까요? | 980개 | 9,800개 | 98개
#5 ref=p.18 | 곱셈부터 해요
set e step="sqrt(960000)" why="곱셈부터"
#6 ref=p.18 | 그래서 *980개*
set e step="979.8" res=980
END Q* ≈ 980개`;

const CHART = `TITLE 비용은 어디서 가장 클까?
GIVEN 120=자재비; 45=주문비; 30=보관비
GRID a b c
#1 | 세 비용을 나란히 놓아요
bar a 120 "자재비" flat
bar b 45 "주문비" flat
bar c 30 "보관비" flat
#2 | 가장 큰 건 무엇일까요?
ask 가장 큰 비용은? | 자재비 | 주문비 | 보관비
#3 | *자재비*가 가장 커요
pulse a
#4 | 주문비는 보관비보다 커요
pulse b
#5 | 그래도 Q로 바뀌는 건 둘뿐
focus b c
END 자재비가 가장 크지만 Q와는 무관`;

const PAGE = `TITLE 원문 그림부터 봐요
OPEN p=16 to=p box=0.1,0.2,0.9,0.8
GIVEN 12000=연간 수요 D; 4000=1회 주문비 S; 100=보관비 H
#1 ref=p.16 | 교재의 이 그림이에요
plot p xr=0..2500 yr=0..250000 xl="한 번 주문량 Q" yl="1년 비용($)" textbook
pfn p tc "12000*4000/x+50*x" c=ink w=3 "총비용"
#2 ref=p.16 | 원문 쪽도 함께 봐요
page pg p=16 crop box=0.1,0.2,0.9,0.8 w=700
#3 | 바닥은 어디일까요?
ask 바닥은? | 980개쯤 | 2,000개쯤 | 0개
#4 ref=p.18 | 바닥은 980개
pmin p tc "Q*"
#5 | 그래프와 원문이 같아요
focus p pg
END 원문 그림을 다시 그렸어요`;

const SAMPLES = { saw: SAW, epq: EPQ, curve: CURVE, step: STEP, eq: EQS, chart: CHART, page: PAGE };
const fakePages = { url: (n) => (n === 16 ? "blob:test-page-16" : null), aspect: () => 1.414, box: () => [0.1, 0.2, 0.9, 0.8] };

const lineOf = (script, plot, id) => { let L = null; script.beats.forEach((b) => (b.do || []).forEach((a) => { if (a.id === plot && Array.isArray(a.lines)) { const f = a.lines.find((l) => l.id === id); if (f) L = f; } })); return L; };
const minOf = (script, plot) => { let M = null; script.beats.forEach((b) => (b.do || []).forEach((a) => { if (a.id === plot && Array.isArray(a.marks)) { const f = a.marks.find((k) => k.min); if (f) M = f; } })); return M; };

console.log("kits");
let skips = 0;
const origWarn = console.warn;
console.warn = (...a) => { if (String(a[0]).includes("[film] skipped")) skips++; origWarn(...a); };
for (const [kit, text] of Object.entries(SAMPLES)) {
  const p = S.parseScript(text), errs = p.issues.filter((i) => i.level === "error"), li = C.lint(p.script), lerrs = li.filter((i) => i.level === "error");
  ok(!errs.length, `${kit}: parse errors ${errs.map((e) => e.msg).join(" / ")}`);
  ok(!lerrs.length, `${kit}: lint errors ${lerrs.map((e) => `[${e.code}] #${e.beat} ${e.msg}`).join(" / ")}`);
  ok(C.isV2(p.script), `${kit}: counts as v2`);
  // the notation round-trips: written back and read again, the same scenes
  // (a tall thing seated by the engine may be written back one row lower, an old toText habit; places are not compared)
  const again = S.parseScript(S.toText(p.script)), noPos = (bs) => JSON.stringify(bs, (k, v) => (k === "x" || k === "y" ? undefined : v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((q) => [q, v[q]])) : v));
  ok(noPos(again.script.beats) === noPos(p.script.beats), `${kit}: toText round trip keeps the scenes`);
  ok(JSON.stringify(again.script.quiz || null) === JSON.stringify(p.script.quiz || null) && JSON.stringify(again.script.explain || null) === JSON.stringify(p.script.explain || null), `${kit}: toText round trip keeps the study section`);
  try {
    const r = await render(p.script, kit === "page" ? { pages: fakePages } : kit === "chart" ? {} : {});
    ok(!r.bad.length, `${kit}: bad attribute values ${r.bad.join(", ")}`);
    console.log(`  ${kit.padEnd(6)} ${String(p.script.beats.length).padStart(2)} scenes, ${r.frames} frames, ${r.els} elements, lint warnings ${li.length - lerrs.length}${r.model.open ? `, opener ${r.model.open.kind} ${r.model.open.len}s` : ""}`);
    if (kit === "page") {
      ok(!!r.model.open && r.model.open.kind === "zoom", "page: the opener runs (zoom) when the page image exists");
      const r2 = await render(p.script, {}); // no image on this device: no opener, the page object is a chip
      ok(!r2.model.open, "page: no opener without the page image");
      ok(Math.abs(r.model.beats[0].t0 - r2.model.beats[0].t0 - C.OPEN_LEN) < 1e-9, "page: the opener shifts scene 1 by OPEN_LEN");
      const r3 = await render(p.script, { pages: fakePages, openVariant: 1 });
      ok(r3.model.open && r3.model.open.kind === "split", "page: variant 1 is the split opener");
    }
  } catch (e) { skips++; ok(false, `${kit}: render threw ${e && e.stack ? e.stack.split("\n").slice(0, 3).join(" | ") : e}`); }
}

console.log("numbers");
{
  const cv = S.parseScript(CURVE).script, mn = minOf(cv, "p");
  near(mn.x, 979.8, 0.1, "EOQ pmin x"); near(mn.y, 97980, 1, "EOQ pmin y");
  const tc = lineOf(cv, "p", "tc");
  ok(tc && tc.gen === "psum" && tc.fx.includes("12000*4000/x"), "psum combines the functions of its lines");
  ok(tc && tc.inside >= 0.6, `tc is inside the axes for ${tc && tc.inside}`);
  const oc = lineOf(cv, "p", "oc");
  ok(oc.pts.some((q) => q[1] === 250000), "the ordering hyperbola is cut exactly at the top edge");
  const mc = lineOf(cv, "p", "mc");
  ok(mc && mc.ybreak && mc.flat === 6000000, "pflat keeps its true value above the break");
  const tan = lineOf(cv, "p", "tc_tan");
  ok(tan && Math.abs(tan.slope) < 0.5, `the tangent at the minimum is flat (slope ${tan && tan.slope})`);
  const st = S.parseScript(STEP).script, m2 = minOf(st, "p");
  near(m2.x, 10000, 1e-6, "all-unit pmin x"); near(m2.y, 354520, 1, "all-unit pmin y");
  const pr = lineOf(st, "pr", "c");
  ok(pr && pr.steps.length === 2 && pr.steps[0][0] === 5000, "pstep breaks at 5000 and 10000");
  const ep = S.parseScript(EPQ).script, inv = lineOf(ep, "p", "inv");
  near(inv.saw.peak, 1131.6 * (1 - 12000 / 48000), 1e-6, "EPQ peak Q(1−D/P)"); near(inv.saw.peak, 848.7, 0.05, "EPQ peak ≈ 849");
  near(inv.saw.T, 1131.6 / 12000, 1e-9, "EPQ cycle Q/D");
  ok(!!lineOf(ep, "p", "inv_ghost"), "EPQ ghost EOQ tooth");
  const sw = S.parseScript(SAW).script, si = lineOf(sw, "p", "inv");
  ok(JSON.stringify(si.pts.slice(0, 4)) === JSON.stringify([[0, 1000], [10, 0], [10, 1000], [20, 0]]), "sawtooth teeth with vertical refills");
  ok(!!lineOf(sw, "p", "inv_area") && lineOf(sw, "p", "inv_area").fill === 0, "parea lowers to a fill line");
  // the EPQ peak lint: a wrong peak label is an error
  const badPeak = C.lint(S.parseScript(EPQ.replace("pmark p y=848.7", "pmark p y=900")).script);
  ok(badPeak.some((i) => i.code === "saw"), "lint saw catches a wrong EPQ peak");
  // pmin and a calc that disagrees
  const badNum = C.lint(S.parseScript(CURVE.replace("pmin p tc \"Q*\"", "pmin p tc \"Q*\"\nnum v 990 c=blue")).script);
  ok(badNum.some((i) => i.code === "num"), "lint num catches a value that is not the computed minimum");
  // the study section
  const sq = S.parseScript(SAW).script;
  ok(sq.quiz.length === 3 && sq.quiz[0].mis.filter(Boolean).length === 2 && sq.quiz[0].choices[sq.quiz[0].answer].startsWith("재고가 일정하게"), "study mcq with misconceptions");
  ok(sq.quiz[1].kind === "num" && sq.quiz[1].wrong[0].v === 876 && sq.quiz[1].tol === 1, "study num quiz");
  ok(sq.explain && sq.explain.legend.length === 2 && sq.explain.legend[0].unit === "개", "EXPLAIN legend with units");
  ok(sq.mis.length === 3, "MIS lines");
  // eq: the steps agree; a wrong step is an error
  const badEq = C.lint(S.parseScript(EQS.replace('step="979.8" res=980', 'step="989.8" res=990')).script);
  ok(badEq.some((i) => i.code === "num"), "lint num catches a wrong eq step");
  const L1 = EQ.layoutEq("Q^* = sqrt(2*D*S/(H))", { size: 72 });
  ok(L1.w > 200 && L1.prims.some((q) => q.k === "l") && L1.prims.some((q) => q.k === "p"), "eqlayout: fraction bar and radical");
  ok(EQ.eqSvg("Q^* = sqrt(2*D*S/H)").startsWith("<svg"), "eqSvg");
  const srcEq = C.lint(S.parseScript(EQS).script, { v2: { formulas: { Q: "sqrt(2*D*S/(h*C))" }, defs: { H: "h*C" } } });
  ok(!srcEq.some((i) => i.code === "src-eq"), "src-eq accepts the source formula through H = hC");
  const srcBad = C.lint(S.parseScript(EQS).script, { v2: { formulas: { Q: "sqrt(D*S/(h*C))" }, defs: { H: "h*C" } } });
  ok(srcBad.some((i) => i.code === "src-eq" && i.level === "error"), "src-eq rejects a formula that is not the source's");
}

console.log("study problems");
{
  const PROB = `#1 | x
text t "x"
=== STUDY
PROB P1 | 전 단위 할인: 최적 주문량은? | D=120000;S=100;h=0.2;C_0=3;C_1=2.96;C_2=2.92;q_1=5000;q_2=10000 | ref=p.36-38
PSTEP P1 Q_0 = sqrt(2*D*S/(h*C_0)) | unit=개
PICK P1 case_0 = if(Q_0<q_1,0,1) | 구간 안: 그대로 | 구간 밖: 버림
PSTEP P1 TC_0 = D/Q_0*S + Q_0/2*h*C_0 + D*C_0 | unit=$
PSTEP P1 Q_1 = sqrt(2*D*S/(h*C_1)) | unit=개
PICK P1 case_1 = if(Q_1<q_1,1,0) | 구간 안: 그대로 | 하한 미만: q_1로 올림
PSTEP P1 Qs_1 = max(Q_1,q_1) | unit=개
PSTEP P1 TC_1 = D/Qs_1*S + Qs_1/2*h*C_1 + D*C_1 | unit=$
PSTEP P1 Q_2 = sqrt(2*D*S/(h*C_2)) | unit=개 | why=가장 싼 구간부터 EOQ
PICK P1 case_2 = if(Q_2<q_2,1,0) | 구간 안: 그대로 | 하한 미만: q_2로 올림 | why=6410<10000 | mis=M-case3
PSTEP P1 Qs_2 = max(Q_2,q_2) | unit=개
PSTEP P1 TC_2 = D/Qs_2*S + Qs_2/2*h*C_2 + D*C_2 | unit=$ | mis=M-noDC
PICK P1 best = argmin(TC_0,TC_1,TC_2) | 구간0 | 구간1 | 구간2
PVAR P1 D=100000;S=150`;
  const p = S.parseScript(PROB).script, pr = p.probs && p.probs[0];
  ok(pr && pr.steps.length === 12 && pr.variants.length === 1, "PROB with 12 steps and a variant");
  const iss = C.lintStudy(p, { mis: ["M-case3", "M-noDC"] });
  ok(!iss.some((i) => i.level === "error"), `PROB lint: ${iss.filter((i) => i.level === "error").map((i) => i.msg).join(" / ")}`);
  const sc = Object.assign({}, pr.vars); let best = null;
  pr.steps.forEach((s) => { const v = (s.kind === "num" ? null : null); void v; });
  const ex = await jiti.import(path.join(ROOT, "lib/film/expr.ts"));
  pr.steps.forEach((s) => { const v = ex.evalNum(s.kind === "num" ? s.expr : s.answerExpr, sc); sc[s.label] = v; if (s.label === "best") best = v; });
  ok(best === 2 && Math.abs(sc.TC_2 - 354520) < 1, `all-unit best bracket 2 at 354,520 (got ${best}, ${sc.TC_2})`);
  ok(S.parseScript(S.toText(p)).script.probs[0].steps.length === 12, "study section round trip");
}

console.log("base");
{
  const BASE = 'BASE b1 plot xr=0..2500 yr=0..250000 xl="한 번 주문량 Q" yl="1년 비용($)" fns=oc:"48e6/x";hc:"50*x";tc:oc+hc';
  const lines = S.lowerBase(BASE);
  ok(lines.length === 4 && lines[3].startsWith("psum b1 tc"), "BASE lowers to a plot and three lines");
  const good = S.parseScript(`#1 | a\n${lines.join("\n")}\n#2 | b\nset b1 xr=800..1200 yr=95000..110000 note="확대"`).script;
  ok(!S.lintBase(good, BASE).length, "base lint passes a short that keeps the BASE");
  const bad = S.parseScript(`#1 | a\n${lines.join("\n").replace('"50*x"', '"60*x"')}\n#2 | b\nset b1 xr=800..1200`).script;
  const bi = S.lintBase(bad, BASE);
  ok(bi.length >= 2 && bi.every((i) => i.code === "base"), "base lint catches a changed function and an unmarked zoom");
}

console.log("library");
{
  // the built series parse, time and lint exactly as at the merge-base with main (design-final: v1 and the library stay byte-identical)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rt-head-")), dir = path.join(tmp, "lib/film");
  fs.mkdirSync(dir, { recursive: true });
  let head = null;
  // the baseline is where this branch left main (RT_BASE overrides), never HEAD itself: HEAD would compare the new code with itself
  const BASE = (() => {
    if (process.env.RT_BASE) return process.env.RT_BASE;
    for (const ref of ["origin/main", "main"]) {
      try { return execFileSync("git", ["merge-base", "HEAD", ref], { cwd: ROOT, stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { /* next */ }
    }
    return "";
  })();
  try {
    if (!BASE) throw new Error("no merge-base with origin/main or main (set RT_BASE)");
    console.log(`  baseline ${BASE.slice(0, 10)}`);
    for (const f of execFileSync("git", ["ls-tree", "--name-only", BASE, "lib/film/"], { cwd: ROOT }).toString().split("\n").filter((x) => x.endsWith(".ts")).map((x) => path.basename(x, ".ts"))) fs.writeFileSync(path.join(dir, f + ".ts"), execFileSync("git", ["show", `${BASE}:lib/film/${f}.ts`], { cwd: ROOT, maxBuffer: 1 << 26 }));
    const jh = createJiti(path.join(tmp, "x.mjs"));
    head = { S: await jh.import(path.join(dir, "script.ts")), C: await jh.import(path.join(dir, "core.ts")) };
  } catch (e) { ok(false, `could not read the baseline for the library comparison: ${e.message}`); }
  const snap = (SS, CC, raw) => { const p = SS.parseScript(raw), m = CC.prep(p.script); return JSON.stringify({ s: p.script, i: p.issues, t: SS.toText(p.script), l: CC.lint(p.script), d: CC.describe(p.script), c: m.cams, D: m.DUR, o: m.list.map((o) => [o.id, o.type, o.tAdd, o.tDel, o.keys]) }); };
  let n = 0, same = 0;
  const all = [];
  for (const s of L.BUILT_SERIES) for (const k of Object.keys(s.shorts)) all.push([`${s.id}:${k}`, s.shorts[k].raw]);
  L.SAMPLES.forEach((s, i) => all.push([`sample:${i}`, s.raw]));
  for (const [name, raw] of all) {
    n++;
    if (head) { const a = snap(head.S, head.C, raw), b = snap(S, C, raw); if (a === b) same++; else ok(false, `library ${name} parses differently than at the baseline`); }
    const p = S.parseScript(raw);
    ok(!C.isV2(p.script), `library ${name} is not v2`);
  }
  if (head) ok(same === n, `library unchanged: ${same}/${n}`);
  console.log(`  ${same}/${n} library shorts identical to the baseline`);
  // and they still draw: three of them in strict mode
  for (const [name, raw] of all.slice(0, 3)) {
    try { const r = await render(S.parseScript(raw).script, { skin: "paper" }); ok(!r.bad.length, `${name}: bad attribute values ${r.bad.join(", ")}`); console.log(`  ${name.padEnd(10)} ${r.frames} frames, ${r.els} elements`); }
    catch (e) { skips++; ok(false, `${name}: render threw ${e && e.stack ? e.stack.split("\n").slice(0, 3).join(" | ") : e}`); }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.warn = origWarn;

ok(skips === 0, `skips: ${skips}`);
console.log(`\n${checks - fails}/${checks} checks passed, ${skips} skips`);
process.exit(fails ? 1 : 0);
