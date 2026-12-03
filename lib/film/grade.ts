// Grading for the exam features (design-final §3.3, FILM_V2). Code grades every number; the model never does.
//   gradeNum     a typed answer against a num QUIZ: commas, %, $/원, a time unit (일/주/월/년) converted before comparing,
//                then the known slips (wrong=) matched within tol, so the card can say which misconception it was
//   gradeSteps   an exam problem with carry-forward: step i is checked against its expression evaluated over the problem's
//                values and the student's own earlier answers, so one early slip is not counted again in every later step
//   requeue      same-session relearning: a wrong item comes back after 2 others until it is answered right once
//   examGaps     review days when the exam is less than a week away
// No DOM and no React here, so scripts/grade-test.mjs runs it in node.
import type { Quiz, Problem, ProbStep } from "./core";
import { defaultTol } from "./core";
import { tryEval, type Scope } from "./expr";

// ---------- typed numbers ----------
export type TimeUnit = "일" | "주" | "월" | "년";
export const TIME_UNITS: readonly TimeUnit[] = ["일", "주", "월", "년"];
/** Days in a year unless the material says otherwise (D's period). */
export const DAYS_PER_YEAR = 365;

/** The time unit a unit label names ("개월" → 월, "days" → 일), or null when it is not a time unit. */
export function timeUnitOf(u?: string | null): TimeUnit | null {
  const s = String(u || "").trim().toLowerCase();
  if (!s) return null;
  if (/^(일|days?|d)$/.test(s)) return "일";
  if (/^(주|weeks?|wk|w)$/.test(s)) return "주";
  if (/^(월|개월|달|months?|mo)$/.test(s)) return "월";
  if (/^(년|연|해|years?|yr|y)$/.test(s)) return "년";
  return null;
}

/** Length of one unit in days. 월 is a twelfth of the year so 12월 = 1년 exactly. */
function daysOf(u: TimeUnit, dpy: number): number {
  return u === "일" ? 1 : u === "주" ? 7 : u === "월" ? dpy / 12 : dpy;
}
export function convertTime(v: number, from: TimeUnit, to: TimeUnit, daysPerYear = DAYS_PER_YEAR): number {
  return from === to ? v : (v * daysOf(from, daysPerYear)) / daysOf(to, daysPerYear);
}

export interface NumInput {
  v: number;
  /** a % sign was typed */
  pct: boolean;
  /** a time unit was typed after the number ("15일") */
  unit?: TimeUnit;
}

/** Read what the student typed: "1,239", "−12.5", "2.5%", "$1,200", "15일", "0.49 개월". null when it is not a number. */
export function parseNum(text: string): NumInput | null {
  let s = String(text ?? "").normalize("NFKC").trim();
  if (!s) return null;
  s = s.replace(/[−–—]/g, "-").replace(/[\s,]/g, "").replace(/^\$|^₩|원$|달러$/g, "");
  let pct = false;
  if (/(%|퍼센트)$/.test(s)) { pct = true; s = s.replace(/(%|퍼센트)$/, ""); }
  let unit: TimeUnit | undefined;
  const um = /^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)([^\d.eE+-].*)$/i.exec(s);
  if (um) {
    const tu = timeUnitOf(um[2]);
    if (tu) unit = tu;
    else if (!/^(개|회|번|자루|병|대|단위|units?)$/i.test(um[2])) return null;
    s = um[1];
  }
  if (!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(s)) return null;
  const v = Number(s);
  return Number.isFinite(v) ? { v, pct, unit } : null;
}

// ---------- num quiz ----------
export interface NumGrade {
  ok: boolean;
  /** the misconception id of a known slip the answer matched (only when not ok) */
  mis?: string;
  /** the right value, in the quiz's unit */
  want: number;
  /** what the student typed, converted into the quiz's unit (null when it could not be read) */
  got: number | null;
  tol: number;
}
export interface NumOpts {
  /** the unit picked on the keypad (time questions); a unit typed in the text wins */
  unit?: TimeUnit | null;
  /** values the answer expression may name */
  scope?: Scope;
  daysPerYear?: number;
}

type NumQuiz = Pick<Quiz, "ans" | "tol" | "unit" | "unitKind" | "wrong">;
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol + 1e-9 * Math.max(1, Math.abs(b));

/** The value of a num quiz's answer, or null when ans does not evaluate. */
export function numAnswer(quiz: NumQuiz, scope: Scope = {}): number | null {
  return quiz.ans ? tryEval(quiz.ans, scope) : null;
}

/** Grade a typed answer to a num QUIZ (design-final §3.3). */
export function gradeNum(input: string, quiz: NumQuiz, opt: NumOpts = {}): NumGrade {
  const want = numAnswer(quiz, opt.scope);
  if (want == null) return { ok: false, want: NaN, got: null, tol: 0 };
  const tol = quiz.tol ?? defaultTol(want, quiz.ans);
  const p = parseNum(input);
  if (!p) return { ok: false, want, got: null, tol };
  let got = p.v;
  // percent: a "fraction" answer (0.25) also takes "25%"; a % answer (unit=% or pct) is compared as typed
  if (p.pct && quiz.unitKind === "fraction") got = p.v / 100;
  // time: convert the typed or picked unit into the quiz's unit
  const qu = quiz.unitKind === "time" ? timeUnitOf(quiz.unit) : null;
  const from = p.unit || opt.unit || null;
  if (qu && from) got = convertTime(got, from, qu, opt.daysPerYear);
  if (near(got, want, tol)) return { ok: true, want, got, tol };
  const slip = (quiz.wrong || []).find((w) => near(got, w.v, tol));
  return slip ? { ok: false, mis: slip.mis, want, got, tol } : { ok: false, want, got, tol };
}

// ---------- problems ----------
/** The values a problem runs with: its own, overridden by variant j (−1 or undefined = the original). */
export function bindOf(p: Pick<Problem, "vars" | "variants">, variant?: number): Record<string, number> {
  const v = variant != null && variant >= 0 ? p.variants[variant] : undefined;
  return Object.assign({}, p.vars, v || {});
}

const exprOf = (s: ProbStep) => (s.kind === "num" ? s.expr : s.answerExpr);

/** The correct value of every step when every earlier step is right (null where a step does not evaluate). */
export function solveSteps(p: Pick<Problem, "steps">, bind: Record<string, number>): (number | null)[] {
  const sc: Scope = Object.assign({}, bind);
  return p.steps.map((s) => {
    const v = tryEval(exprOf(s), sc);
    if (v != null) sc[s.label] = v;
    return v;
  });
}

export type StepInput = string | number | null | undefined;
export interface StepGrade {
  ok: boolean;
  /** the value this step should have, from the student's own earlier answers */
  want: number | null;
  /** the student's value (a pick is the 0-based option index) */
  got: number | null;
  /** the step's misconception id, when the step is wrong */
  mis?: string;
  /** want differs from the all-correct value because an earlier answer was carried forward */
  carried: boolean;
  tol: number;
}

function inputValue(s: ProbStep, x: StepInput): number | null {
  if (x == null || x === "") return null;
  if (typeof x === "number") return Number.isFinite(x) ? x : null;
  if (s.kind === "pick") { const n = Number(x); return Number.isInteger(n) ? n : null; }
  const p = parseNum(x);
  return p ? (p.pct ? p.v / 100 : p.v) : null;
}

/**
 * Grade a problem's steps with carry-forward (design-final §3.3). inputs[i] is what the student gave for step i: a typed number
 * (string or number) for a num step, the option index for a pick step. Missing inputs grade as wrong and carry the right value.
 */
export function gradeSteps(inputs: readonly StepInput[], p: Pick<Problem, "steps">, bind: Record<string, number> = {}): StepGrade[] {
  const sc: Scope = Object.assign({}, bind);
  const pure = solveSteps(p, bind);
  return p.steps.map((s, i) => {
    const want = tryEval(exprOf(s), sc);
    const got = inputValue(s, inputs[i]);
    const tol = s.kind === "pick" ? 0 : s.tol ?? (want != null ? defaultTol(want) : 0);
    const ok = want != null && got != null && (s.kind === "pick" ? got === want : near(got, want, tol));
    const pv = pure[i];
    const carried = want != null && pv != null && !near(want, pv, s.kind === "pick" ? 0 : tol);
    // carry the student's own value forward; when they gave none, the right one
    const next = got != null ? got : want;
    if (next != null) sc[s.label] = next;
    return { ok, want, got, mis: ok ? undefined : s.mis, carried, tol };
  });
}

/** Does variant j change the outcome of any pick step? Such a variant is shown as "다른 경우 연습". */
export function variantChangesPicks(p: Pick<Problem, "steps" | "vars" | "variants">, j: number): boolean {
  const a = solveSteps(p, bindOf(p, -1)), b = solveSteps(p, bindOf(p, j));
  return p.steps.some((s, i) => s.kind === "pick" && a[i] !== b[i]);
}

// ---------- study helpers (lib/film/study.ts uses these) ----------
/**
 * Same-session relearning: queue[0] was just answered. Right: it leaves. Wrong: it comes back after `gap` others
 * (at the end when fewer are left), until it is answered right once.
 */
export function requeue<T>(queue: readonly T[], correct: boolean, gap = 2): T[] {
  if (!queue.length) return [];
  const [cur, ...rest] = queue;
  if (correct) return rest;
  const at = Math.min(gap, rest.length);
  return [...rest.slice(0, at), cur, ...rest.slice(at)];
}

/**
 * Review days when the exam is d days away and d < 7: {1, ⌈d/3⌉, d−1}, counted from today, without repeats.
 * null when the exam is a week or more away (the normal 1·3·7 steps apply) or already past.
 */
export function examGaps(d: number): number[] | null {
  if (!(d >= 1) || d >= 7) return null;
  const out = Array.from(new Set([1, Math.ceil(d / 3), d - 1].filter((x) => x >= 1))).sort((a, b) => a - b);
  return out.length ? out : [1];
}

/** Recall self-grade: 다 맞음 / 일부 / 못함. */
export type SelfGrade = "correct" | "partial" | "wrong";
export const SELF_GRADES: readonly { g: SelfGrade; label: string }[] = [
  { g: "correct", label: "다 맞음" },
  { g: "partial", label: "일부" },
  { g: "wrong", label: "못함" },
];
/** What a self-grade means for the review schedule (recordReview). */
export const reviewResult = (g: SelfGrade): boolean | "partial" => (g === "partial" ? "partial" : g === "correct");
/** The self-grade a ticked rubric suggests: every point → 다 맞음, none → 못함. */
export function suggestGrade(ticked: number, total: number): SelfGrade {
  return total > 0 && ticked >= total ? "correct" : ticked > 0 ? "partial" : "wrong";
}

/** Thousands separators for display ("1,239.4"), keeping what the student typed after the point. */
export function groupDigits(text: string): string {
  const m = /^(-?)(\d*)(\.?\d*)$/.exec(text);
  if (!m) return text;
  return m[1] + (m[2] ? m[2].replace(/\B(?=(\d{3})+(?!\d))/g, ",") : m[3] ? "0" : "") + m[3];
}

/** A value for display: integers grouped, others to at most 4 significant decimals. */
export function fmtNum(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "-";
  const a = Math.abs(v);
  const r = a >= 1000 ? Math.round(v * 10) / 10 : a >= 1 ? Math.round(v * 1000) / 1000 : +v.toPrecision(3);
  const [i, d] = String(r).split(".");
  return groupDigits(i) + (d ? "." + d : "");
}
