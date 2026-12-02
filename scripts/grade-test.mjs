// Asserts for lib/film/grade.ts and the 9강 misconception bank lib/film/mis9.ts (design-final §3.3, §3.5, §6.3, WP7).
// Run: node scripts/grade-test.mjs   (jiti, as render-test.mjs: core.ts imports without .ts extensions)
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const jiti = createJiti(import.meta.url);
const G = await jiti.import(path.join(ROOT, "lib/film/grade.ts"));
const M = await jiti.import(path.join(ROOT, "lib/film/mis9.ts"));
const X = await jiti.import(path.join(ROOT, "lib/film/expr.ts"));
const C = await jiti.import(path.join(ROOT, "lib/film/core.ts"));

let n = 0;
const eq = (got, want, what) => { n++; assert.deepEqual(got, want, what); };
const ok = (v, what) => { n++; assert.ok(v, what); };
const near = (got, want, tol, what) => { n++; assert.ok(Math.abs(got - want) <= tol, `${what}: got ${got}, want ${want} ± ${tol}`); };

// ---------- gradeNum: the EOQ quiz of §3.2 ----------
const EOQ = { q: "D=24000, S=2000, C=250, h=0.25일 때 EOQ는?", choices: [], answer: 0, kind: "num", ans: "sqrt(2*24000*2000/(0.25*250))", tol: 1, unit: "개",
  wrong: [{ v: 876, mis: "M-no2" }, { v: 19596, mis: "M-hH" }, { v: 358, mis: "M-monthD" }] };
eq(G.gradeNum("876", EOQ).mis, "M-no2", "876 → M-no2");
eq(G.gradeNum("876", EOQ).ok, false, "876 is wrong");
eq(G.gradeNum("1239", EOQ).ok, true, "1239 ok");
eq(G.gradeNum("1,239", EOQ).ok, true, "1,239 ok (comma)");
eq(G.gradeNum("1240", EOQ).ok, true, "1240 ok with tol=1");
eq(G.gradeNum("1241", EOQ).ok, false, "1241 wrong");
eq(G.gradeNum("1241", EOQ).mis, undefined, "1241 has no known slip");
eq(G.gradeNum("19,596", EOQ).mis, "M-hH", "19,596 → M-hH");
eq(G.gradeNum("358개", EOQ).mis, "M-monthD", "358개 → M-monthD");
eq(G.gradeNum("abc", EOQ).got, null, "unreadable input");
eq(G.gradeNum("", EOQ).ok, false, "empty input");
near(G.gradeNum("1239", EOQ).want, 1239.355, 1e-3, "want");
// every slip value really is what the slip computes (recomputed by expr.ts)
near(X.evalNum("sqrt(24000*2000/(0.25*250))"), 876, 0.5, "slip: no 2");
near(X.evalNum("sqrt(2*24000*2000/0.25)"), 19596, 0.5, "slip: h for H");
near(X.evalNum("sqrt(2*2000*2000/(0.25*250))"), 358, 0.5, "slip: monthly D");

// time units: flow time 490/12000 년 (p.19), tol 0.001 년
const FLOW = { q: "평균 흐름 시간은?", choices: [], answer: 0, kind: "num", ans: "490/12000", unitKind: "time", unit: "년", tol: 0.001 };
eq(G.gradeNum("0.0408", FLOW).ok, true, "0.0408 년");
eq(G.gradeNum("14.9", FLOW, { unit: "일" }).ok, true, "14.9 picked 일");
eq(G.gradeNum("14.9일", FLOW).ok, true, "14.9일 typed");
eq(G.gradeNum("0.49", FLOW, { unit: "월" }).ok, true, "0.49 월");
eq(G.gradeNum("2.13주", FLOW).ok, true, "2.13주");
eq(G.gradeNum("0.49개월", FLOW).ok, true, "0.49개월");
eq(G.gradeNum("14.9", FLOW).ok, false, "14.9 with no unit is read as 년");
eq(G.gradeNum("30", FLOW, { unit: "일" }).ok, false, "30일 wrong");
near(G.convertTime(1, "년", "월"), 12, 1e-12, "1년 = 12월");
near(G.convertTime(14, "일", "주"), 2, 1e-12, "14일 = 2주");
// flow time from p.5: Q=1000, D=100/day → 5 days; answer in 일, typed in 주
const FLOW5 = { q: "흐름 시간?", choices: [], answer: 0, kind: "num", ans: "1000/(2*100)", unitKind: "time", unit: "일", tol: 0.05 };
eq(G.gradeNum("5", FLOW5).ok, true, "5일");
eq(G.gradeNum("0.714", FLOW5, { unit: "주" }).ok, true, "0.714주 = 5일");

// percent
const PCT = { q: "늘어나는 비용은 몇 %?", choices: [], answer: 0, kind: "num", ans: "0.0074", unit: "%", tol: 0.0005 };
eq(G.gradeNum("0.0074%", PCT).ok, true, "0.0074%");
eq(G.gradeNum("0.0074", PCT).ok, true, "0.0074 (unit %)");
eq(G.gradeNum("2.5%", PCT).ok, false, "2.5% wrong");
const FRAC = { q: "비율은?", choices: [], answer: 0, kind: "num", ans: "0.25", unitKind: "fraction", tol: 0.005 };
eq(G.gradeNum("25%", FRAC).ok, true, "25% = 0.25");
eq(G.gradeNum("0.25", FRAC).ok, true, "0.25");
eq(G.gradeNum("25", FRAC).ok, false, "25 without % is not 0.25");
// money, minus, default tol
eq(G.gradeNum("$97,980", { ans: "97980" }).ok, true, "$97,980");
eq(G.gradeNum("−3.5", { ans: "-3.5" }).ok, true, "unicode minus");
eq(G.gradeNum("2.92", { ans: "2.923" }).ok, false, "2.92 vs C*=2.923 with the default tol (0.0005)");

// ---------- gradeSteps: the all-unit PROB of §3.2 (9강 p.36-38) ----------
const P1 = {
  id: "P1", k: 1, text: "전 단위 할인: 최적 주문량은?", ref: "p.36-38",
  vars: { D: 120000, S: 100, h: 0.2, C_0: 3, C_1: 2.96, C_2: 2.92, q_1: 5000, q_2: 10000 },
  steps: [
    { kind: "num", label: "Q_0", expr: "sqrt(2*D*S/(h*C_0))", unit: "개" },
    { kind: "pick", label: "case_0", options: ["구간 안: 그대로", "위 구간을 넘음: 무시"], answerExpr: "if(Q_0>=q_1,1,0)", mis: "M-case3" },
    { kind: "num", label: "Q_1", expr: "sqrt(2*D*S/(h*C_1))", unit: "개" },
    { kind: "pick", label: "case_1", options: ["구간 안: 그대로", "하한 미만: q_1로 올림", "위 구간을 넘음: 무시"], answerExpr: "if(Q_1<q_1,1,if(Q_1>=q_2,2,0))" },
    { kind: "num", label: "Q_2", expr: "sqrt(2*D*S/(h*C_2))", unit: "개", why: "가장 싼 구간부터 EOQ" },
    { kind: "pick", label: "case_2", options: ["구간 안: 그대로", "하한 미만: q_2로 올림"], answerExpr: "if(Q_2<q_2,1,0)", why: "6410<10000이라 하한으로 올려야 단가 2.92를 받음", mis: "M-case3" },
    { kind: "num", label: "Qs_2", expr: "max(Q_2,q_2)", unit: "개" },
    { kind: "num", label: "TC_1", expr: "D/Q_1*S + Q_1/2*h*C_1 + D*C_1", unit: "$", mis: "M-noDC" },
    { kind: "num", label: "TC_2", expr: "D/Qs_2*S + Qs_2/2*h*C_2 + D*C_2", unit: "$", mis: "M-noDC" },
    { kind: "pick", label: "best", options: ["구간1", "구간2"], answerExpr: "argmin(TC_1,TC_2)" },
  ],
  variants: [{ D: 100000, S: 150 }, { D: 1000000, S: 200 }],
};
const right = G.solveSteps(P1, G.bindOf(P1));
near(right[0], 6324.6, 0.1, "Q_0"); near(right[2], 6367.1, 0.1, "Q_1"); near(right[4], 6410.6, 0.1, "Q_2");
eq(right[5], 1, "case_2 = 하한 미만"); eq(right[6], 10000, "Qs_2");
near(right[7], 358969, 1, "TC_1 = 358,969"); near(right[8], 354520, 1, "TC_2 = 354,520"); eq(right[9], 1, "best = 구간2");
// all right
const allRight = ["6325", 1, "6367", 0, "6411", 1, "10000", "358969", "354520", 1];
eq(G.gradeSteps(allRight, P1, G.bindOf(P1)).map((g) => g.ok), allRight.map(() => true), "all steps right");
// carry-forward: Qs_2 typed as 6410 (did not lift to q_2); TC_2 computed from 6410 is accepted, carried
const slip = ["6325", 1, "6367", 0, "6411", 0, "6410", "358969", "354144", 1];
const gs = G.gradeSteps(slip, P1, G.bindOf(P1));
eq(gs[5].ok, false, "case_2 wrong pick"); eq(gs[5].mis, "M-case3", "case_2 mis");
eq(gs[6].ok, false, "Qs_2 = 6410 wrong");
eq(gs[8].ok, true, "TC_2 from the student's Qs_2 = 6410 is accepted (carry-forward)");
eq(gs[8].carried, true, "TC_2 carried");
near(gs[8].want, 354143.8, 1, "TC_2 want from 6410");
eq(gs[9].ok, true, "best from the student's own TCs (354,144 < 358,969) is 구간2");
// carry-forward on best: compare the student's own TCs
eq(gs[9].want, 1, "argmin over carried TCs");
// a slip without carry: TC_1 without DC_1 → wrong with M-noDC
const noDC = G.gradeSteps(["6325", 1, "6367", 0, "6411", 1, "10000", "3769", "354520", 1], P1, G.bindOf(P1));
eq([noDC[7].ok, noDC[7].mis], [false, "M-noDC"], "TC_1 without DC → M-noDC");
// missing inputs carry the right value
const part = G.gradeSteps(["6325"], P1, G.bindOf(P1));
eq(part[1].ok, false, "missing pick is wrong"); eq(part[8].carried, false, "missing inputs carry the right value");
// variants
eq(G.variantChangesPicks(P1, 0), false, "variant D=100000;S=150 keeps every case");
eq(G.variantChangesPicks(P1, 1), true, "variant D=1000000;S=200 changes case_2 (Q_2 > q_2)");
eq(G.bindOf(P1, 0).D, 100000, "bindOf variant");
eq(G.bindOf(P1).D, 120000, "bindOf original");
// the core lint agrees (no tol or pick errors on the fixture)
const errs = C.lintStudy({ beats: [], probs: [P1], mis: M.MIS9.slice() }).filter((i) => i.level === "error");
eq(errs.map((e) => e.msg), [], "lintStudy accepts the all-unit fixture");

// ---------- study helpers ----------
eq(G.requeue(["a", "b", "c", "d"], false), ["b", "c", "a", "d"], "wrong → after 2 others");
eq(G.requeue(["a", "b"], false), ["b", "a"], "wrong with 1 left → at the end");
eq(G.requeue(["a"], false), ["a"], "wrong alone → again");
eq(G.requeue(["a", "b", "c"], true), ["b", "c"], "right → leaves");
eq(G.requeue([], true), [], "empty");
eq(G.examGaps(6), [1, 2, 5], "6 days: {1, 2, 5}");
eq(G.examGaps(3), [1, 2], "3 days: {1, 1, 2}");
eq(G.examGaps(2), [1], "2 days");
eq(G.examGaps(1), [1], "1 day");
eq(G.examGaps(7), null, "a week away: normal steps");
eq(G.examGaps(0), null, "exam passed");
eq(G.suggestGrade(3, 3), "correct", "all ticked"); eq(G.suggestGrade(1, 3), "partial", "some"); eq(G.suggestGrade(0, 3), "wrong", "none");
eq(G.reviewResult("partial"), "partial", "partial"); eq(G.reviewResult("correct"), true, "correct");
eq(G.parseNum("15일"), { v: 15, pct: false, unit: "일" }, "parse 15일");
eq(G.parseNum("1e5"), { v: 100000, pct: false, unit: undefined }, "parse 1e5");
eq(G.parseNum("12kg"), null, "unknown unit");
eq(G.groupDigits("1239.50"), "1,239.50", "groupDigits");
eq(G.groupDigits("-.5"), "-0.5", "groupDigits leading point");
eq(G.fmtNum(354519.99), "354,520", "fmtNum");

// ---------- the 9강 misconception bank (§3.5) ----------
const IDS = ["M-half", "M-HQ", "M-no2", "M-monthD", "M-hH", "M-linear", "M-Sk", "M-maxK", "M-case3", "M-marg3", "M-noDC", "M-V2", "M-QiC", "M-cross", "M-nPeriod"];
eq([...M.MIS9_IDS].sort(), [...IDS].sort(), "15 ids");
for (const m of M.MIS9) {
  ok(m.text && m.whyWrong && m.fix && m.counter && /^p\.\d+/.test(m.ref || ""), `${m.id} is complete`);
  ok(!/[A-Za-z]{4,}/.test(m.text.replace(/EOQ/g, "")), `${m.id}: text is Korean`);
}
eq(M.misOf("M-no2")?.id, "M-no2", "misOf bank");
eq(M.misOf("M-no2", [{ id: "M-no2", text: "own", whyWrong: "", fix: "" }])?.text, "own", "script MIS wins");
eq(M.misOf("M-none"), null, "unknown id");
// every number the bank quotes, recomputed
const v = (s, sc) => X.evalNum(s, sc);
near(v("sqrt(2*12000*4000/(0.2*500))"), 980, 0.5, "Q* 980 (M-half, M-linear)");
near(v("sqrt(2*12000*4000/(0.2*500))") / 2 * 100, 49000, 30, "holding 49,000 (M-HQ)");
near(v("sqrt(2*1000*4000/100)"), 283, 0.5, "monthly D 283 (M-monthD)");
near(v("sqrt(2*48000*4000/100)"), 1960, 0.5, "D×4 → 1,960 (M-linear)");
near(v("sqrt(2*12000*250/100)"), 245, 0.5, "S=250 → 245 (M-Sk)");
near(v("sqrt(2*12000*1000/100)"), 490, 0.5, "S=1000 → 490 (M-Sk)");
near(v("12000/800*4000 + 800/2*100"), 100000, 0.5, "K=800 cost (M-maxK)");
near(v("120000/4999*100 + 4999/2*0.2*3 + 120000*3"), 363900, 1, "TC_0 at 4,999 (M-case3)");
near(v("120000/5000*100 + 5000/2*0.2*2.96 + 120000*2.96"), 359080, 1, "5,000 at 2.96 (M-case3)");
near(v("sqrt(2*120000*300/(0.2*2.96))"), 11028, 1, "marginal Q_1 (M-marg3)");
near(v("120000/6367.145*100 + 6367.145/2*0.2*2.96"), 3769, 1, "no-DC cost at 6,367 (M-noDC)");
near(v("120000/10000*100 + 10000/2*0.2*2.92"), 4120, 0.5, "no-DC cost at 10,000 (M-noDC, M-cross 1,200 + 2,920)");
near(v("3*5000 + 2.96*5000"), 29800, 1e-6, "V_2 (M-V2)");
near(v("sqrt(2*120000*700/(0.2*2.92))"), 16961, 1, "marginal Q_2 (M-QiC)");
near(v("sqrt(2*120000*100/(0.2*2.92))"), 6410, 1, "6,410 (M-QiC)");
near(v("12000/980"), 12.24, 0.005, "n* (M-nPeriod)");
near(v("980/12000*365"), 29.8, 0.05, "period 29.8일 (M-nPeriod)");

console.log(`grade-test: ${n} asserts passed`);
