// Director 2 core: turns a scene script into a timeline, answers "what is on screen at time t",
// checks a script before anyone sees it, and describes each scene in plain words for a reviewer.
// No DOM here, so the server and the browser share it.
import { clamp, lerp, E, dict } from "./ease";
import { ICONS, ICON_KO } from "./icons";
import { tryEval } from "./expr";
import { layoutEq, eqSides, eqSymbols, type EqOpts } from "./eqlayout";

export const W = 1080, H = 1920;
export const LEAD = 0.3, TAIL = 0.9, TWEEN = 0.55;
/** Design F opens every film with its title as kinetic type and closes it with a card (CARD).
 * The hook is drawn on a 2-second clock (one chunk per half second) and played HOOK_SLOW times slower: 4 chunks take 3.2 film seconds (11/27: the words came too fast). */
export const HOOK_SLOW = 1.6, HOOK = 2.0 * HOOK_SLOW, CARD = 2.6;
/** Where pictures may sit: the sentence owns the top of the stage, the app's controls the bottom. */
export const ZONE = { x0: 36, x1: 1044, y0: 500, y1: 1800 };
/** The player's right rail (원문 · 쉽게) covers x 904..1053 from about y 880 to 1270. A textbook plot (v2 only, so the library
 *  series draws as before) keeps its card, x-axis arrow, ticks and line names left of RAIL_X so nothing sits under the buttons. */
export const RAIL_X = 880;
/** While a question is on screen its answer buttons own everything below this line. */
export const ASK_Y = 1290;
/** The part of the screen the camera keeps the picture in (the sentence sits above it). */
export const FRAME = { y0: 560, y1: 1790 };
/** The grid: a row holds one thing (M), two (L R) or three (A B C). */
export const COLS: Record<string, number> = dict({ A: 200, B: 540, C: 880, L: 290, R: 790, M: 540 });
export const ROWS = [640, 890, 1140, 1390, 1640];

export type Props = Record<string, any>;
export interface Action extends Props { op?: string; id?: string; type?: string; at?: number }
export interface Ask { q?: string; choices: string[]; answer: number; why?: string }
/** ref (v2): the source spot this scene shows, such as "p.16" or "p.18-19" (the caption's 원문 chip). */
export interface Beat { dur?: number; say?: string; step?: number; hard?: boolean; cam?: { x?: number; y?: number; zoom?: number }; focus?: string[]; do?: Action[]; ask?: Ask; ref?: string }
export interface PlanStep { q?: string; idea?: string; why?: string; show?: string; new?: { v: number | string; from?: string }[]; hard?: boolean }
export interface Plan {
  viewer?: string; goal?: string; known?: string[]; route?: string; needs?: string; picture?: string; grid?: string;
  given?: { v: number | string; is?: string }[]; steps?: PlanStep[]; terms?: { t: string; plain?: string }[]; trap?: string;
  part?: { n: number; of: number; next?: string };
}
/** A study question. v1 quizzes are multiple choice and use only q/choices/answer/why; every other field is v2 (FILM_V2).
 *  kind: mcq (default) | num (typed number, graded by code against ans) | order | recall (self-graded against rubric) | sign (STRETCH).
 *  mis: per choice, the misconception id (Mis.id) that choice stands for, or null.
 *  ans: an expression (lib/film/expr.ts) whose value is the answer; tol is absolute; unitKind time lets the grader convert 일/주/월/년.
 *  wrong: known slip values (recomputed by expr.ts) and the misconception each one shows.
 *  ref: source spot ("p.17"); item: the inventory ITEM id it tests; exam: written in exam style (q ≤120, choices ≤40). */
export interface Quiz {
  q: string; choices: string[]; answer: number; why?: string;
  kind?: QuizKind;
  mis?: (string | null)[];
  ans?: string; tol?: number; unit?: string; unitKind?: UnitKind;
  wrong?: { v: number; mis: string }[];
  rubric?: string[];
  ref?: string; item?: string; exam?: boolean;
}
export type QuizKind = "mcq" | "num" | "order" | "recall" | "sign";
export type UnitKind = "time" | "count" | "money" | "pct" | "fraction";
/** A misconception: what the student thinks, why it is wrong, the right idea; counter is a concrete counterexample. */
export interface Mis { id: string; text: string; whyWrong: string; fix: string; ref?: string; counter?: string }
/** One step of an exam-style problem. num: the student types the value of expr (evaluated over the problem's vars and the earlier
 *  steps' labels). pick: the student picks one of options; answerExpr evaluates to the 0-based index of the right one. */
export type ProbStep =
  | { kind: "num"; label: string; expr: string; unit?: string; tol?: number; why?: string; mis?: string }
  | { kind: "pick"; label: string; options: string[]; answerExpr: string; why?: string; mis?: string };
/** A multi-step exam problem (PROB/PSTEP/PICK/PVAR lines). k: the short it belongs to; variants: other bindings for a retry. */
export interface Problem {
  id: string; k: number; text: string; vars: Record<string, number>; steps: ProbStep[];
  variants: Record<string, number>[]; ref?: string;
}
/** The "쉽게 풀어보기" sheet (EXPLAIN lines). whatIf is STRETCH. */
export interface Explain {
  core: string; legend: { sym: string; name: string; unit?: string }[]; derive: string[];
  table?: { head: string[]; rows: string[][] }; example?: string; why: string[]; traps: string[];
  whatIf?: { sym: string; expr: string; range: [number, number] }[];
}
/** The opener (v2): start the short from source page p, zooming to the crop of item, landing on object to. */
export interface Open { p: number; item?: string; to?: string; box?: number[] }
/** Short aliases used by the spec's work packages. */
export type Prob = Problem;
export type PStep = ProbStep;
/** hook: the 3 or 4 chunks of type that open the film; card: the end card (big title, highlighted part, rest); time: the stage labels of a picture
 *  that runs left to right over a time axis; vname: the name of its vertical axis. All four are optional.
 *  v2 (FILM_V2) adds the study section written after "=== STUDY": explain, probs, mis (the misconceptions its quizzes point at), and open. */
export interface Script {
  title?: string; skin?: string; speed?: number; plan?: Plan; beats: Beat[]; quiz?: Quiz[]; takeaway?: string; hook?: string[]; card?: string[]; time?: string[]; vname?: string;
  explain?: Explain; probs?: Problem[]; mis?: Mis[]; open?: Open;
}

export interface MObj { id: string; type: string; tAdd: number; tDel: number; keys: { t: number; p: Props }[]; pulses: number[]; order: number; beat: number; auto?: boolean }
export interface Send { from: string; to: string; icon?: string; str?: string; color?: string; t0: number; dur: number; i: number }
export interface AskM { i: number; n: number; t0: number; hold: number; t1: number; ask: Ask }
export interface Cue extends Props { k: string }
export interface BeatM { t0: number; dur: number; b: Beat; i: number }
export interface Model {
  script: Script; speed: number; beats: BeatM[]; objs: Map<string, MObj>; list: MObj[];
  cams: { t: number; c: { x: number; y: number; zoom: number } }[];
  says: { t0: number; t1: number; text: string; i: number }[];
  cues: Cue[]; sends: Send[]; focus: { t0: number; t1: number; ids: Set<string>; i: number }[]; asks: AskM[];
  /** length on the script's own clock, and length as played (divided by the speed) */
  DUR: number; dur: number; warn: string[];
  /** ids that had no seat and were placed by the engine */
  seated: string[];
  /** the title as kinetic type before scene 1 (len 0: none), and the end card after the last scene, on the script's clock */
  hook: { t0: number; len: number; chunks: string[] };
  end: { t0: number; len: number };
  /** v2: the opener from the source page, after the hook (zoom: page → crop → seat of the first object; split: crop card over the redraw;
   *  card: a short "이 쪽" card when the landing object is not in scene 1). Absent when there is no opener. */
  open?: { t0: number; len: number; kind: "zoom" | "split" | "card"; p: number; item?: string; to?: string; box?: number[] };
}
export interface Issue { level: "error" | "warn"; beat: number; code: string; msg: string }

export const TYPES = ["node", "box", "text", "num", "bar", "icon", "arrow", "line", "brace", "calc", "note", "plot", "dot", "table", "sign", "scale", "dots", "axis", "eq", "page"];
// The time axis ("axis", added by the parser for a TIME line) is the floor of the picture, not a thing in it: it is in none of the sets below,
// so it never counts as a thing on screen, never overlaps anything and is never seated. Only the camera's whole-picture box, the calculation
// line and the tags look at it, through axisBox().
const SOLID = new Set(["node", "box", "text", "num", "icon", "bar", "calc", "plot", "table", "scale", "dots", "eq", "page"]);
const PLACED = new Set(["node", "box", "text", "num", "bar", "icon", "plot", "table", "scale", "dots", "eq", "page"]);
const NUMK = ["x", "y", "w", "h", "r", "size", "value", "x2", "y2", "opacity", "frac", "px", "py", "show", "scale", "tilt", "hi", "hi2"];
/** the size of a grid of dots */
export function dotsDims(p: Props) {
  const n = Math.max(1, Math.min(400, Math.round(Number(p.n) || 100))), cols = Number(p.cols) || (n <= 10 ? n : n <= 100 ? 10 : 20), d = Number(p.size) || (cols <= 10 ? 44 : 30), pitch = d * 1.3, rows = Math.ceil(n / cols);
  return { n, cols, d, pitch, rows, w: cols * pitch - d * 0.3, h: rows * pitch - d * 0.3 };
}
/** how far a tall thing hangs below the top of its row: its centre is this far under the row's top edge */
export function hangOf(type: string, p: Props): number | null {
  if (type === "plot") return (Number(p.h) || 560) / 2;
  if (type === "table") return tableDims(p).h / 2;
  if (type === "scale") return 110;
  if (type === "dots") return dotsDims(p).h / 2;
  if (type === "page") return pageDims(p).h / 2;
  return null;
}
/** The size of a source page on the stage: landscape A4 by default, or the shape of its crop. */
export function pageDims(p: Props): { w: number; h: number } {
  const w = Number(p.w) || 900, bx = Array.isArray(p.box) && p.box.length === 4 ? p.box.map(Number) : null, aspect = Number(p.aspect) || 1.414;
  const a = p.crop && bx && bx[2] > bx[0] && bx[3] > bx[1] ? ((bx[2] - bx[0]) * aspect) / (bx[3] - bx[1]) : aspect;
  return { w, h: Math.min(1000, w / Math.max(0.3, a)) };
}

// ---------- the formula object (eq) ----------
/** The colours a formula's symbols wear: the series' fixed symbol colours. */
export const EQ_COLORS: Record<string, string> = dict({ Q: "#7B4FD6", S: "#F08A24", H: "#2F6FDB" });
/** What an eq shows now: the formula, the formula with numbers in (sub=), or a step (step=, with res= its rounded result). */
export function eqView(p: Props): { src: string; opts: EqOpts } {
  const f = String(p.str ?? ""), vals: Record<string, string> = dict();
  String(p.sub ?? "").split(/[,;]\s*/).forEach((b) => { const k = b.indexOf("="); if (k > 0) vals[b.slice(0, k).trim().replace(/_\{([^}]*)\}/, "_$1")] = b.slice(k + 1).trim(); });
  let src = f;
  if (p.step != null && p.step !== "") { const sd = eqSides(f), lhs = (/^(.*?)(=|≈)/.exec(f) || [])[1]; src = `${lhs != null ? lhs.trim() : sd.lhs} = ${p.step}`; }
  if (p.res != null && p.res !== "") src += ` ≈ ${p.res}`;
  const hi = typeof p.hi === "string" && p.hi.trim() ? p.hi.split(/[,;\s]+/).filter(Boolean) : undefined;
  return { src, opts: { size: Number(p.size) || 72, colors: EQ_COLORS, vals: Object.keys(vals).length ? vals : undefined, hi } };
}
/** The laid-out formula at the size it is drawn: a formula wider than the stage is drawn smaller. */
export function eqLaid(p: Props, ink?: string) {
  const v = eqView(p), o = ink ? Object.assign({}, v.opts, { ink }) : v.opts, L = layoutEq(v.src, o);
  if (L.w <= 960) return { L, size: o.size as number };
  const size = Math.max(36, ((o.size as number) * 960) / L.w);
  return { L: layoutEq(v.src, Object.assign({}, o, { size })), size };
}

// ---------- numbers and text ----------
export function fmtV(v: number, dec?: number): string {
  if (!isFinite(v)) return String(v);
  let s: string;
  if (dec != null) s = v.toFixed(dec);
  else if (Math.abs(v - Math.round(v)) < 1e-9) s = String(Math.round(v));
  else s = String(+v.toFixed(4));
  if (/^-[0.]+$/.test(s)) s = s.slice(1); // −0 and −0.0 (a line sampled a hair below zero) read 0
  const [a, b] = s.split(".");
  return a.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (b ? "." + b : "");
}
export const sayChars = (s?: string) => String(s || "").replace(/[*\s]/g, "").length;
/** Numbers that only name or order something (3년째, 제14조, 3월 31일, 2024년, 2단계) are not quantities: nobody has to see where they come from. */
const LABEL_RE = /제\s*\d+\s*(?:조|항|호|장|절|편|과|차|회|기|강)?|\d+\s*(?:번째|년째|일째|회째|째|단계|위|편|호|차|학년|교시|쪽|페이지|주차|년차|세기|등(?!분))|(?:1\d{3}|20\d{2})\s*년(?!\s*(?:뒤|후|간|동안|치|마다|째))(?:\s*\d{1,2}\s*월)?(?:\s*\d{1,2}\s*일)?|\d{1,2}\s*월\s*\d{1,2}\s*일|\d{1,2}\s*월(?!\s*(?:간|동안|치))|[①-⑳]|\b(?:step|no\.?|ch\.?|part|p\.)\s*\d+/gi;
export const quantitiesIn = (s: unknown): number[] => (typeof s === "string" ? numsIn(s.replace(LABEL_RE, " ")) : numsIn(s));
const NUM_RE = /\d[\d,]*(?:\.\d+)?/g;
export function numsIn(s: unknown): number[] {
  if (s == null) return [];
  if (typeof s === "number") return isFinite(s) ? [Math.abs(s)] : [];
  return (String(s).match(NUM_RE) || []).map((x) => parseFloat(x.replace(/,/g, ""))).filter((x) => isFinite(x));
}
const HANGUL = (c: number) => (c >= 0x1100 && c <= 0x11ff) || (c >= 0x2e80 && c <= 0x9fff) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xff00 && c <= 0xffef);
/** rough width of bold Korean text, good enough to catch overflow before drawing */
export function approxW(str: unknown, size: number): number {
  let w = 0;
  for (const ch of String(str ?? "")) {
    const c = ch.codePointAt(0) || 0;
    w += HANGUL(c) ? 0.93 : ch === " " ? 0.27 : /[0-9]/.test(ch) ? 0.6 : /[A-Z]/.test(ch) ? 0.68 : /[a-z]/.test(ch) ? 0.56 : /[.,:;!'"|]/.test(ch) ? 0.3 : 0.62;
  }
  return w * size;
}

// ---------- calc terms ----------
export interface Term { kind: "num" | "op" | "txt"; v?: number; text: string; from?: string; color?: string }
const OPS: Record<string, string> = dict({ "+": "+", "-": "−", "−": "−", "–": "−", "*": "×", x: "×", X: "×", "×": "×", "/": "÷", "÷": "÷", "=": "=", "(": "(", ")": ")", "≈": "≈" });
export function normTerms(p: Props): Term[] {
  const out: Term[] = [];
  for (const raw of Array.isArray(p.terms) ? p.terms : []) {
    if (raw == null) continue;
    if (typeof raw === "number") { out.push({ kind: "num", v: raw, text: (p.pre || "") + fmtV(raw, p.dec) + (p.suf || "") }); continue; }
    if (typeof raw === "string") {
      const s = raw.trim();
      if (OPS[s]) out.push({ kind: "op", text: OPS[s] });
      else if (/^-?[\d,]+(\.\d+)?$/.test(s)) { const v = parseFloat(s.replace(/,/g, "")); out.push({ kind: "num", v, text: (p.pre || "") + fmtV(v, p.dec) + (p.suf || "") }); }
      else out.push({ kind: "txt", text: s });
      continue;
    }
    if (typeof raw === "object") {
      const v = typeof raw.v === "number" ? raw.v : typeof raw.v === "string" && /^-?[\d,]+(\.\d+)?$/.test(raw.v.trim()) ? parseFloat(raw.v.replace(/,/g, "")) : NaN;
      // "−10000원" is written with the typographic minus the notation uses as its operator: the sign belongs to the number (it is drawn as written, and counted as negative)
      const pre = String(raw.pre ?? p.pre ?? ""), sign = /[−–]\s*$/.test(pre) && v >= 0 ? -1 : 1;
      if (isFinite(v)) out.push({ kind: "num", v: v * sign, text: pre + fmtV(v, raw.dec ?? p.dec) + (raw.suf ?? p.suf ?? ""), from: raw.from == null ? undefined : String(raw.from), color: raw.color });
      else if (raw.s != null || raw.str != null || typeof raw.v === "string") out.push({ kind: "txt", text: String(raw.s ?? raw.str ?? raw.v), from: raw.from == null ? undefined : String(raw.from), color: raw.color });
    }
  }
  return out;
}
/** A long calc is drawn smaller so that it fits the width of the screen. */
export function calcSize(p: Props): number {
  const s0 = p.size || 64, ts = normTerms(p), raw = ts.reduce((a, q) => a + approxW(q.text, s0), 0) + Math.max(0, ts.length - 1) * s0 * 0.34;
  return raw > 980 ? Math.floor((s0 * 980) / raw) : s0;
}
/** Does the left side of a calc equal its right side? null when it cannot be judged (words as operands, no "="). */
export function checkCalc(terms: Term[]): { ok: boolean; lhs: number; rhs: number } | null {
  const eq = terms.findIndex((t) => t.kind === "op" && (t.text === "=" || t.text === "≈"));
  if (eq < 1 || eq === terms.length - 1) return null;
  const left = terms.slice(0, eq), right = terms.slice(eq + 1);
  if (left.some((t) => t.kind === "txt") || right.length !== 1 || right[0].kind !== "num") return null;
  // a percent is either the number written ("10% ÷ 100") or a hundredth of it ("100 × 10% = 10", "1만 ÷ 3만 = 33%"): both are how people write it
  const pct = (t: Term) => /%\s*$/.test(t.text);
  let i = 0, hundredths = false;
  const peek = () => left[i], next = () => left[i++];
  const atom = (): number => {
    const t = next();
    if (!t) return NaN;
    if (t.kind === "num") return hundredths && pct(t) ? (t.v as number) / 100 : (t.v as number);
    if (t.text === "(") { const v = sum(); next(); return v; }
    if (t.text === "−") return -atom();
    return NaN;
  };
  const prod = (): number => { let v = atom(); while (peek() && (peek().text === "×" || peek().text === "÷")) { const o = next().text, r = atom(); v = o === "×" ? v * r : v / r; } return v; };
  const sum = (): number => { let v = prod(); while (peek() && (peek().text === "+" || peek().text === "−")) { const o = next().text, r = prod(); v = o === "+" ? v + r : v - r; } return v; };
  const lhs = sum(), rhs = right[0].v as number;
  if (!isFinite(lhs)) return null;
  const shown = (right[0].text.split(".")[1] || "").replace(/\D/g, "").length;
  const tol = Math.max(Math.abs(rhs) * 0.004, 0.6 * Math.pow(10, -shown));
  const ways = [lhs];
  if (left.some((t) => t.kind === "num" && pct(t))) { i = 0; hundredths = true; ways.push(sum()); }
  // a percent result: the reading as written ("20% + 30% = 50%"), or the hundredth reading times 100 ("1만 ÷ 3만 = 33%", "10% × 10% = 1%")
  if (pct(right[0])) ways.splice(0, ways.length, lhs, ways[ways.length - 1] * 100);
  return { ok: ways.some((v) => Math.abs(v - rhs) <= tol), lhs, rhs };
}

// ---------- timing ----------
export function animLen(a: Action): number {
  const op = a.op || (a.type ? "add" : "set");
  if (op === "send") return Number(a.dur) || 0.9;
  if (op === "add") {
    if (a.type === "calc") return 0.5 + 0.32 * (Array.isArray(a.terms) ? a.terms.length : 3);
    if (a.type === "plot") return 0.9 + 0.3 * (Array.isArray(a.lines) ? a.lines.length : 0);
    if (a.type === "table") return 0.5 + 0.16 * (Array.isArray(a.rows) ? a.rows.length : 0);
    if (a.type === "dot" && Number(a.trace) > 0) return Number(a.trace);
    if (a.type === "eq" || a.type === "page") return 0.6;
    return 0.5;
  }
  return op === "set" ? TWEEN : 0.3;
}
/** A scene lasts at least long enough to read its sentence and to watch its moves finish. */
export function beatTiming(b: Beat, i: number) {
  const acts = (b.do || []).filter((a) => a && typeof a === "object");
  const ats = acts.map((a, k) => (a.at == null ? (i === 0 ? 0.25 : 0.5) + 0.4 * k : Math.max(0, Number(a.at) || 0)));
  let end = 0;
  acts.forEach((a, k) => { end = Math.max(end, ats[k] + animLen(a)); });
  const hasCalc = acts.some((a) => (a.op || "add") === "add" && a.type === "calc");
  // time to read the sentence, then to look at each thing that changed, then a beat of rest
  const changes = acts.filter((a) => (a.op || (a.type ? "add" : "set")) !== "clear").length;
  const read = 0.6 + sayChars(b.say || b.ask?.q) / 7;
  let min = Math.max(read + 0.5 * Math.min(changes, 4) + 0.9, end + (hasCalc ? 1.4 : 0.9));
  if (b.hard) min += 0.8;
  if (b.ask) min = Math.max(min, 7.2);
  const dur = Math.min(11, Math.max(Number(b.dur) || 0, min));
  return { dur, ats, min };
}

/** The ids a scene works with: what it changes, pulses, points at, joins or computes with. */
function refsOf(b: Beat): Set<string> {
  const s = new Set<string>((b.focus || []).map(String));
  (b.do || []).forEach((a) => {
    if (!a || typeof a !== "object") return;
    const op = a.op || (a.type ? "add" : "set");
    if ((op === "set" || op === "pulse") && a.id != null) s.add(String(a.id));
    for (const k of ["from", "to", "plot"]) if (a[k] != null) s.add(String(a[k]));
    if (Array.isArray(a.between)) a.between.forEach((x: unknown) => s.add(String(x)));
    if (Array.isArray(a.terms)) a.terms.forEach((x: Props) => { if (x && typeof x === "object" && x.from != null) s.add(String(x.from)); });
  });
  return s;
}

/** The ids whose numbers a scene's calculation takes: together with what the scene adds, the part of the picture the viewer must watch. */
function srcOf(b: Beat): Set<string> {
  const s = new Set<string>();
  (b.do || []).forEach((a) => { if (a && typeof a === "object" && Array.isArray(a.terms)) a.terms.forEach((x: Props) => { if (x && typeof x === "object" && x.from != null) s.add(String(x.from)); }); });
  return s;
}

/** The ids a scene changes. A change nobody sees is lost, so these come before the things a calculation merely takes its numbers from. */
function setOf(b: Beat): Set<string> {
  const s = new Set<string>();
  (b.do || []).forEach((a) => { if (a && typeof a === "object" && (a.op || (a.type ? "add" : "set")) === "set" && a.id != null) s.add(String(a.id)); });
  return s;
}

// ---------- the hook ----------
// Korean words that lean on the next word (a counter, a number word, an adverb, a modifier ending in ㄹ): a chunk must not end on one.
const LEAN = new Set(["몇", "한", "두", "세", "네", "새", "첫", "이", "그", "저", "각", "온", "왜", "더", "또", "안", "못", "꼭", "늘", "곧", "좀", "잘", "다", "총", "약", "및", "제", "딱", "꽤", "참"]);
// words that lean on the word before (a bound noun or a counter): a chunk must not start with one
const HANG = new Set(["수", "것", "뿐", "때", "줄", "데", "등", "만", "쯤", "번", "개", "원", "주", "명", "년", "달", "점", "배", "속", "위", "뒤", "앞", "밖", "옆", "중", "끝", "아니라", "아니고", "아닌"]);
const leansOn = (w: string) => { const a = [...w]; if (a.length !== 1 || /[,，]$/.test(w)) return false; const c = (a[0].codePointAt(0) || 0) - 0xac00; return LEAN.has(w) || (c >= 0 && c < 11172 && c % 28 === 8); };
/** The title cut at spaces into 3 or 4 chunks, one per half second of the hook. A chunk keeps to 8 characters (spaces and the closing ? or !
 *  not counted) when the words allow it, and to 9 at most; a longer title uses its last clause, and failing that drops words from the front
 *  (the type also shrinks, down to about 96 px). The ? or ! stays at the end of the last chunk. */
export function hookChunks(title: string): string[] {
  const clean = String(title || "").replace(/[*_`#]/g, "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const chars = (s: string) => [...s.replace(/[\s,，]/g, "").replace(/[?!？！.]+$/, "")].length; // commas are thin: they do not count
  const cut = (words: string[]) => { // the best way to cut these words into 3 or 4 chunks
    const n = words.length;
    if (n <= 3) return { chunks: words.slice(), max: Math.max(0, ...words.map(chars)) };
    let best: { chunks: string[]; max: number; cost: number } | null = null;
    for (const k of [3, 4]) {
      const go = (from: number, left: number, acc: string[]) => {
        if (left === 1) {
          const ch = acc.concat(words.slice(from).join(" ")), ls = ch.map(chars), max = Math.max(...ls);
          let cost = max * 10 + ls.reduce((a, l) => a + l * l, 0) / ch.length / 4 + (k === 3 ? 2 : 0);
          ch.forEach((c, j) => {
            const ws = c.split(" ");
            if (j < ch.length - 1 && leansOn(ws[ws.length - 1])) cost += 15;
            if (j < ch.length - 1 && /[,，]$/.test(c)) cost -= 8; // a clause ends here: the best place to cut
            else if (j < ch.length - 1 && /(면|고|서)$/.test(c)) cost -= 3; // "if ...", "and ...": a clause without its comma
            if (/[,，]./.test(c)) cost += 15; // and a chunk that runs over the end of a clause reads as two thoughts
            if (j > 0 && HANG.has(ws[0])) cost += 12;
            if (ws.length === 1 && chars(c) <= 1) cost += 20;
          });
          if (!best || cost < best.cost) best = { chunks: ch, max, cost };
          return;
        }
        for (let e = from + 1; e <= n - left + 1; e++) go(e, left - 1, acc.concat(words.slice(from, e).join(" ")));
      };
      go(0, k, []);
    }
    return best as unknown as { chunks: string[]; max: number };
  };
  const words = clean.split(" ");
  const all = cut(words);
  if (all.max <= 9) return all.chunks;
  const comma = clean.search(/[,，][^,，]*$/), tail = comma > 0 ? clean.slice(comma + 1).trim() : "";
  if (tail && tail.split(" ").length >= 3) { const c = cut(tail.split(" ")); if (c.max <= 9) return c.chunks; }
  // still too long: the type shrinks to the widest line, but below about 96 px it would not read, so words go from the front
  let ws = words;
  while (ws.length > 3 && Math.max(...cut(ws).chunks.map((c, j, a) => approxW(c, 1) + (j === a.length - 1 ? 0.54 : 0))) * 96 > 900) ws = ws.slice(1);
  return cut(ws).chunks;
}

// ---------- timeline ----------
/** The opener's length on the script's clock (design-final §1.5): 0.4 s full page, 0.8 s zoom to the crop, 0.6 s into the first seat. */
export const OPEN_LEN = 1.8, OPEN_CARD = 1.2;
export function prep(script: Script, opt: { speed?: number; hook?: boolean; opener?: boolean | { variant?: number } } = {}): Model {
  const speed = clamp(Number(opt.speed ?? script.speed ?? 1.1) || 1.1, 0.5, 2);
  const m: Model = { script, speed, beats: [], objs: new Map(), list: [], cams: [{ t: 0, c: { x: 540, y: 960, zoom: 1 } }], says: [], cues: [], sends: [], focus: [], asks: [], DUR: 0, dur: 0, warn: [], seated: [], hook: { t0: 0, len: 0, chunks: [] }, end: { t0: 0, len: CARD } };
  // the hook comes first and everything else simply starts later, so no scene needs to know about it
  const given = (script as Props).hook, chunks = opt.hook === false ? [] : Array.isArray(given) && given.length >= 3 && given.length <= 4 && given.every((x: unknown) => typeof x === "string" && x.trim()) ? given.map((x: string) => x.trim()) : hookChunks(String(script.title || ""));
  if (chunks.length) { m.hook = { t0: 0, len: HOOK, chunks }; chunks.forEach((_, k) => m.cues.push({ k: "pop", t: 0.5 * HOOK_SLOW * k, step: [0, 2, 4, 7][k % 4], v: 0.08 })); }
  let t = (m.hook.len ? 0.05 : LEAD) + m.hook.len; // after a hook scene 1 starts at once: the dot that survives the title is already on its way
  // v2: the opener from the source page goes after the hook in the same way. It runs only when the caller has the page image.
  const op = script.open;
  if (op && opt.opener && Number(op.p) > 0) {
    const first = Array.isArray(script.beats) && script.beats[0] ? script.beats[0].do || [] : [];
    const lands = !op.to || first.some((a) => a && String(a.id) === String(op.to) && !!a.type && (a.op || "add") === "add");
    const v = typeof opt.opener === "object" ? Number(opt.opener.variant) || 0 : 0, kind = !lands ? "card" : v % 2 === 1 ? "split" : "zoom";
    m.open = { t0: t, len: kind === "card" ? OPEN_CARD : OPEN_LEN, kind, p: Number(op.p), item: op.item, to: lands ? op.to : undefined, box: Array.isArray(op.box) ? op.box : undefined };
    m.cues.push({ k: "whoosh", t0: t + 0.4, t1: t + 1.2, v: 0.06 });
    t += m.open.len;
  }
  (Array.isArray(script.beats) ? script.beats : []).forEach((b, i) => {
    if (!b || typeof b !== "object") return;
    const { dur, ats } = beatTiming(b, i), t0 = t;
    m.beats.push({ t0, dur, b, i });
    const sayText = b.say || b.ask?.q;
    if (sayText) m.says.push({ t0: t0 + 0.05, t1: t0 + dur - 0.1, text: String(sayText), i });
    if (Array.isArray(b.focus) && b.focus.length) m.focus.push({ t0: t0 + 0.15, t1: t0 + dur - 0.05, ids: new Set(b.focus.map(String)), i });
    if (b.ask && Array.isArray(b.ask.choices) && b.ask.choices.length >= 2) {
      const a: AskM = { i, n: m.asks.length, t0: t0 + 0.8, hold: t0 + dur * 0.6, t1: t0 + dur, ask: b.ask };
      m.asks.push(a);
      m.cues.push({ k: "pop", t: a.t0, step: 4, v: 0.08 }, { k: "chord", t: a.hold + 0.05, deg: 1, v: 0.1, strum: 0.03 });
    }
    (b.do || []).filter((a) => a && typeof a === "object").forEach((a, k) => {
      const at = t0 + Math.min(ats[k], Math.max(0, dur - 0.3));
      const op = a.op || (a.type ? "add" : "set");
      if (op === "send") {
        const d = Number(a.dur) || 0.9;
        m.sends.push({ from: String(a.from), to: String(a.to), icon: a.icon, str: a.str, color: a.color, t0: at, dur: d, i });
        m.cues.push({ k: "whoosh", t0: at, t1: at + d, v: 0.07 }, { k: "tick", t: at + d, step: 7, oct: 1, v: 0.09 });
        return;
      }
      if (op === "clear") {
        const keep = new Set((Array.isArray(a.keep) ? a.keep : []).map(String));
        m.list.forEach((o) => { if (!keep.has(o.id) && o.tDel > at && o.tAdd <= at) o.tDel = at; });
        return;
      }
      const id = a.id == null ? "" : String(a.id);
      if (!id) { m.warn.push(`scene ${i + 1}: an action has no id`); return; }
      if (op === "add") {
        const old = m.objs.get(id);
        if (old && old.tDel > at) old.tDel = at; // the same id again: the old one leaves
        const p0: Props = Object.assign({}, a);
        if (a.type === "dot" && Number(a.trace) > 0) p0._t0 = at; // a tracing dot runs along its line from the moment it appears
        if (a.type === "calc") {
          if (typeof p0.x !== "number") p0.x = 540;
          if (typeof p0.y !== "number") { p0.y = 1700; p0._autoY = true; }
          m.list.forEach((c) => { if (c.type === "calc" && c.tDel > at && c.tAdd <= at) c.tDel = at; }); // one calculation on screen at a time
        }
        if (PLACED.has(String(a.type)) && (typeof p0.x !== "number" || typeof p0.y !== "number")) {
          // no seat was given: take the middle of the first free row under what is on screen
          let low = 0;
          m.list.forEach((q) => { if (!(q.tAdd <= at && q.tDel > at) || !PLACED.has(q.type)) return; const bx = boxOf(m, q, q.keys[q.keys.length - 1].p, at); if (bx) low = Math.max(low, bx.y1); });
          const r = ROWS.findIndex((y) => y - 105 >= low - 20);
          p0.x = 540; p0.y = ROWS[r < 0 ? ROWS.length - 1 : r]; p0._auto = true;
          const hang = hangOf(String(a.type), p0);
          if (hang != null) p0.y = p0.y - 80 + hang;
          m.seated.push(id);
        }
        if (a.type === "sign") { // a new sign between the same two things replaces the old one
          const key = Array.isArray(p0.between) ? p0.between.map(String).sort().join("~") : `${p0.x},${p0.y}`;
          m.list.forEach((q) => { if (q.type !== "sign" || !(q.tAdd <= at && q.tDel > at)) return; const qp = q.keys[0].p, qk = Array.isArray(qp.between) ? qp.between.map(String).sort().join("~") : `${qp.x},${qp.y}`; if (qk === key) q.tDel = at; });
        }
        const o: MObj = { id, type: String(a.type || "text"), tAdd: at, tDel: Infinity, keys: [{ t: at, p: p0 }], pulses: [], order: m.list.length, beat: i };
        m.objs.set(id, o);
        m.list.push(o);
        if (o.type === "calc") {
          const n = normTerms(a).length;
          for (let j = 0; j < n - 1; j++) m.cues.push({ k: "tick", t: at + 0.32 * j + 0.3, step: 2 + j, oct: 1, v: 0.07 });
          m.cues.push({ k: "note", inst: "bell", t: at + 0.32 * Math.max(0, n - 1) + 0.2, step: 7, v: 0.12, dec: 1.1 });
        } else if (!["arrow", "line", "brace", "note"].includes(o.type)) m.cues.push({ k: "pop", t: at, step: [0, 2, 4, 7][m.list.length % 4], v: 0.07 });
        else m.cues.push({ k: "tick", t: at + 0.1, step: 4, oct: 1, v: 0.05 });
      } else {
        const o = m.objs.get(id);
        if (!o) { m.warn.push(`scene ${i + 1}: "${op}" names an id that was never added: ${id}`); return; }
        if (op === "set") { o.keys.push({ t: at, p: Object.assign({}, o.keys[o.keys.length - 1].p, a) }); m.cues.push({ k: "tick", t: at, step: 9, oct: 1, v: 0.06 }); }
        else if (op === "del") o.tDel = Math.min(o.tDel, at);
        else if (op === "pulse") { o.pulses.push(at); m.cues.push({ k: "note", inst: "bell", t: at, step: 4, v: 0.1, dec: 1 }); }
        else m.warn.push(`scene ${i + 1}: unknown op "${op}"`);
      }
    });
    t += dur;
  });
  m.end = { t0: t, len: CARD }; // the end card takes the place of the old rest at the end
  m.DUR = t + CARD;
  m.dur = m.DUR / speed;
  // a calculation belongs to its scene: it leaves when the next scene starts, unless that scene uses it
  const refs = m.beats.map(({ b }) => refsOf(b));
  // a line, bracket, sign or tag that names something not on screen yet waits until it is
  m.list.forEach((o) => {
    if (!["arrow", "line", "brace", "sign", "note"].includes(o.type)) return;
    const p = o.keys[0].p, ids: string[] = [];
    for (const k of ["from", "to"]) if (p[k] != null) ids.push(String(p[k]));
    if (Array.isArray(p.between)) p.between.forEach((x: unknown) => ids.push(String(x)));
    let t = o.tAdd;
    for (const id of ids) { const q = m.objs.get(id); if (q && q !== o && q.tAdd > t) t = q.tAdd + 0.25; }
    if (t > o.tAdd) { const d = t - o.tAdd; o.tAdd = t; o.keys.forEach((k) => { if (k.t < t) k.t = t; }); o.pulses = o.pulses.map((x) => Math.max(x, t)); if (o.tDel <= t) o.tDel = t; void d; }
  });
  m.list.forEach((o) => {
    if (o.type !== "calc") return;
    for (const bm of m.beats) {
      if (bm.i <= o.beat || refs[bm.i].has(o.id)) continue;
      if (o.tDel > bm.t0 + 0.1) { o.tDel = bm.t0 + 0.1; o.auto = true; }
      break;
    }
  });
  // a calculation with no place of its own sits just under the picture of its scene
  m.list.forEach((o) => {
    if (o.type !== "calc" || !o.keys[0].p._autoY) return;
    const bm = m.beats.find((x) => x.i === o.beat);
    if (!bm) return;
    const t1 = bm.t0 + bm.dur - 0.02;
    let low = 0;
    m.list.forEach((q) => { if (q === o || q.type === "calc" || !(SOLID.has(q.type) || q.type === "axis") || !(q.tAdd <= t1 && q.tDel > t1)) return; const bx = q.type === "axis" ? axisBox(stateOfEnd(q, t1)) : boxOf(m, q, stateOfEnd(q, t1), t1); if (bx) low = Math.max(low, bx.y1); }); // under the stage labels too
    const y = Math.max(700, low ? low + 150 : 1100); // the camera frames whatever the picture needs
    o.keys.forEach((k) => { k.p.y = y; });
  });
  // the label of a line or arrow sits beside the middle of the line, on the side where it covers nothing: above a level line first, because captions hang under things
  const labelled: Box[] = [];
  m.list.forEach((o) => {
    if (o.type !== "arrow" && o.type !== "line") return;
    const p0 = o.keys[0].p;
    if (!p0.str || p0.from == null || p0.to == null) return;
    const t1 = o.tAdd + 0.7, A = anchorOf(m, String(p0.from), t1), B = anchorOf(m, String(p0.to), t1);
    if (!A || !B) return;
    const others: Box[] = labelled.slice();
    m.list.forEach((q) => {
      if (q === o || q.type === "calc" || !(q.tAdd < o.tDel && q.tDel > o.tAdd) || !(SOLID.has(q.type) || q.type === "sign")) return;
      const tq = Math.max(t1, q.tAdd + 0.6), qb = boxOf(m, q, stateOfEnd(q, tq), tq);
      if (qb) others.push(qb);
    });
    const [a, b] = lineEnds(A, B, p0), ux = (b[0] - a[0]) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1), bend = Number(p0.curve) || 0;
    // how far the middle of the label sits from the line: half of the label across the line plus a gap, so a label beside an upright line does not sit on it
    const uy = (b[1] - a[1]) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1), far = Math.max(50, Math.abs(uy) * (approxW(String(p0.str), 40) + 36) / 2 + Math.abs(ux) * 31 + 12);
    const d = bend ? (bend < 0 ? -50 : 50) : Math.abs(ux) > 0.6 ? (ux > 0 ? -far : far) : far;
    const cost = (off: number, pos: number) => {
      const lb = lineLabel(m, p0, t1, off, pos);
      if (!lb) return 0;
      let c = lb.x0 < 16 || lb.x1 > W - 16 ? 1e6 : 0;
      others.forEach((bx) => { const ix = Math.min(lb.x1, bx.x1) - Math.max(lb.x0, bx.x0) + 8, iy = Math.min(lb.y1, bx.y1) - Math.max(lb.y0, bx.y0) + 4; if (ix > 0 && iy > 0) c += ix * iy; });
      return c;
    };
    let best = { off: d, pos: 0.5, c: Infinity };
    for (const [off, pos] of bend ? [[d, 0.5]] : [[d, 0.5], [-d, 0.5], [d, 0.34], [d, 0.66], [-d, 0.34], [-d, 0.66], [d + (d < 0 ? -55 : 55), 0.5], [-d - (d < 0 ? -55 : 55), 0.5]]) { const c = cost(off, pos); if (c < best.c) best = { off, pos, c }; if (c < 1) break; }
    o.keys.forEach((k) => { k.p.loff = best.off; k.p.lpos = best.pos; });
    const lb = lineLabel(m, p0, t1, best.off, best.pos);
    if (lb) labelled.push(lb);
  });
  // a note takes the side it was given unless something is in the way there, now or later while the note is up; then it takes the first free side.
  // Lines and arrows count as in the way too: a tag never sits on a line.
  m.list.forEach((o) => {
    if (o.type !== "note") return;
    const bm = m.beats.find((x) => x.i === o.beat);
    if (!bm) return;
    const t1 = Math.max(bm.t0 + bm.dur - 0.02, o.tAdd + 0.1), p = stateOfEnd(o, t1), want = String(p.side || "right");
    const others: Box[] = [], segs: { s: number[]; now: boolean }[] = [], mine: Record<string, number> = dict(); // mine: how far out the tags this thing already has reach, per side
    m.list.forEach((q) => {
      if (q === o || !(q.tAdd < o.tDel && q.tDel > o.tAdd)) return;
      const tq = Math.max(t1, q.tAdd + 0.6);
      // the thing the tag hangs on is no obstacle, but when that thing is a line, the line's own label is
      if (q.id === String(p.to)) { if (q.type === "arrow" || q.type === "line") { const lb = lineLabel(m, q.keys[0].p, tq); if (lb) others.push(lb); } return; }
      if (q.type === "arrow" || q.type === "line") {
        const qp = q.keys[0].p;
        if (qp.from == null || qp.to == null) return;
        const A = anchorOf(m, String(qp.from), tq), B = anchorOf(m, String(qp.to), tq);
        if (A && B) segs.push({ s: [A.x, A.y, B.x, B.y], now: q.tAdd <= t1 });
        const lb = lineLabel(m, qp, tq);
        if (lb) others.push(lb);
        return;
      }
      if (q.type === "note" && q.order < o.order) { const qp = stateOfEnd(q, tq); if (String(qp.to) === String(p.to)) mine[String(qp.side)] = Math.max(mine[String(qp.side)] || 0, (Number(qp.push) || 0) + 78); }
      if (q.type === "axis") { const ap = stateOfEnd(q, tq); others.push({ x0: Number(ap.x) - 30, y0: Number(ap.y) - 20, x1: Number(ap.x2) + 40, y1: Number(ap.y) + 92 }); return; } // a tag never sits on the line or the stage labels
      const qb = q.type === "note" ? (q.order < o.order ? noteBox(m, stateOfEnd(q, tq), tq) : null) : SOLID.has(q.type) || q.type === "sign" ? boxOf(m, q, stateOfEnd(q, tq), tq) : null;
      if (qb) others.push(qb);
    });
    // how much a tag on side sd would cover; a second tag on the same side of the same thing stacks on the first. Nothing covered is a free place.
    const pushOf = (sd: string) => (sd === "top" || sd === "bottom" ? mine[sd] || 0 : 0);
    const cost = (sd: string, slide = 0) => {
      const nb = noteBox(m, Object.assign({}, p, { push: slide ? 0 : pushOf(sd), slide }), t1, sd);
      if (!nb) return 0;
      const an = anchorOf(m, String(p.to), t1);
      let c = an && an.box && (sd === "left" ? nb.x1 > an.box.x0 : sd === "right" ? nb.x0 < an.box.x1 : false) ? 1e6 : 0; // squeezed against the edge of the stage, it would cover its own thing
      segs.forEach(({ s: [x0, y0, x1, y1], now }) => { for (let k = 1; k < 24; k++) { const x = x0 + ((x1 - x0) * k) / 24, y = y0 + ((y1 - y0) * k) / 24; if (x > nb.x0 - 10 && x < nb.x1 + 10 && y > nb.y0 - 10 && y < nb.y1 + 10) { c += now ? 3000 : 150; break; } } }); // a line drawn later passes behind the tag, which is the lesser evil
      others.forEach((bx) => { const ix = Math.min(nb.x1, bx.x1) - Math.max(nb.x0, bx.x0) + 10, iy = Math.min(nb.y1, bx.y1) - Math.max(nb.y0, bx.y0) + 6; if (ix > 0 && iy > 0) c += ix * iy; });
      return c;
    };
    let best = { s: want, slide: 0, c: Infinity };
    const sides = [want, "right", "left", "bottom", "top"].filter((v, i, a) => a.indexOf(v) === i);
    search: for (const slide of [0, 78, -78, 156, -156]) for (const sd of sides) {
      if (slide && (sd === "top" || sd === "bottom") && Math.abs(slide) > 78) continue;
      const c = cost(sd, slide) + Math.abs(slide) * 0.005;
      if (c < best.c) best = { s: sd, slide, c };
      if (c < 1) break search;
    }
    o.keys.forEach((k) => { k.p.side = best.s; if (best.slide) k.p.slide = best.slide; else if (pushOf(best.s)) k.p.push = pushOf(best.s); });
  });
  // framing. Three wishes, in this order: words stay large enough to read on a phone (outside a question the zoom never goes under ZMIN),
  // what a scene is about is never off screen, and the camera moves as rarely as it can.
  // So the camera takes the longest stretch of coming scenes whose whole picture fits one frame, and holds that frame for the stretch.
  // A picture that has outgrown one frame is followed: the frame holds what the coming scenes are about and as much of the rest as fits.
  {
    type Cam = { x: number; y: number; zoom: number };
    const B = m.beats, top = FRAME.y0, bot = FRAME.y1, rail = isV2(script); // only a v2 short has the right rail (원문 · 쉽게)
    const wipe = B.map(({ b }, k) => k > 0 && (b.do || []).some((x) => x && x.op === "clear"));
    const all = B.map((bm) => sceneBox(m, bm.i)), core = B.map((bm, k) => aboutBox(m, bm.i, refs[k], bm.b));
    const sees = (c: Cam, r: Rect | null, hi = bot) => !r || (960 + (r.y0 - c.y) * c.zoom >= top - 4 && 960 + (r.y1 - c.y) * c.zoom <= hi + 4 && (r.x0 - c.x) * c.zoom >= -524 && (r.x1 - c.x) * c.zoom <= (rail && hi === bot ? RAIL_X - 540 + 4 : 524));
    const camOf = (f: Fit): Cam => ({ x: f.x, y: f.y, zoom: f.zoom });
    const same = (p: Cam, q: Cam) => Math.abs(p.x - q.x) < 1 && Math.abs(p.y - q.y) < 1 && Math.abs(p.zoom - q.zoom) < 0.005;
    /** a box grown with the nearest other things on screen in scene k, for as long as it still fits one frame */
    const grow = (c0: Rect, k: number, ask: boolean, zmin: number): Rect => {
      const t1 = B[k].t0 + B[k].dur - 0.02, rest: Rect[] = [];
      m.list.forEach((o) => {
        if (!(o.tAdd <= t1 && o.tDel > t1) || !(SOLID.has(o.type) || o.type === "note")) return;
        const bx = o.type === "note" ? noteBox(m, stateOfEnd(o, t1), t1) : boxOf(m, o, stateOfEnd(o, t1), t1);
        if (bx) rest.push({ x0: bx.x0, y0: bx.y0, x1: bx.x1, y1: bx.y1, wide: false });
      });
      const gap = (r: Rect) => Math.max(0, r.y0 - c0.y1, c0.y0 - r.y1) + 0.2 * Math.max(0, r.x0 - c0.x1, c0.x0 - r.x1);
      rest.sort((p, q) => gap(p) - gap(q));
      let c = c0;
      for (const r of rest) { const v = join(c, r) as Rect; if (!roomy(v, ask, zmin)) break; c = v; }
      return c;
    };
    /** the frame to take at scene k when the frame in force no longer serves */
    const plan = (k: number): Cam | null => {
      const here = all[k];
      if (!here || roomy(here, false, ZMIN)) { // the whole picture, of as many coming scenes as one frame holds
        let u: Rect | null = null;
        for (let j = k; j < B.length && !(j > k && wipe[j]); j++) { const v = join(u, all[j]); if (v && !roomy(v, false, ZMIN)) break; u = v; }
        return u ? camOf(fitBox(u, false, 1.25, ZMIN, rail)) : null;
      }
      let c: Rect | null = null; // too big for one frame: follow what the coming scenes are about
      for (let j = k; j < B.length && !(j > k && wipe[j]); j++) { const v = join(c, core[j]); if (v && c && !roomy(v, false, ZMIN)) break; c = v; }
      if (!c) { for (let j = k - 1; j >= 0 && !c; j--) { c = core[j]; if (wipe[j]) break; } }
      if (!c) c = here;
      const z = clamp(needOf(c, false) - 1e-6, ZLOW, ZMIN); // a scene that only points at far ends of the picture is seen whole, even if that costs some size
      return camOf(fitBox(grow(Object.assign({}, c, { wide: false }), k, false, z), false, 1, z, rail));
    };
    let cur: Cam = { x: 540, y: 960, zoom: 1 }, held: Cam | null = null, first = true; // held: the frame in force outside questions
    B.forEach(({ b, t0 }, k) => {
      let next = cur;
      if (wipe[k]) held = null;
      if (b.cam) { next = Object.assign({}, cur, b.cam); held = next; }
      else if (b.ask) { // a question first tries to leave the picture where it is; the buttons take the lower part of the screen
        const base = held || plan(k), here = all[k], hi = ASK_Y - 70;
        // over a time axis the picture is one graph: a part of it without its axis reads as a broken one, so the whole is shown a little smaller before a part is
        const whole = m.list.some((o) => o.type === "axis") ? 0.62 : 0.8;
        if (base && (!here || sees(base, here, hi))) next = base;
        else if (here && roomy(here, true, whole)) next = camOf(fitBox(here, true));
        else if (here) { // a big picture: show what the scenes just before were about, at a size that can still be read
          let c: Rect | null = core[k];
          for (let j = k - 1; j >= 0 && j >= k - 2; j--) { const v = join(c, core[j]); if (v && c && !roomy(v, true, 0.8)) break; c = v; if (wipe[j]) break; }
          next = c && roomy(c, true, 0.7) ? camOf(fitBox(grow(Object.assign({}, c, { wide: false }), k, true, 0.8), true, 1, 0.7)) : camOf(fitBox(here, true));
        }
      } else {
        const here = all[k], whole = !here || roomy(here, false, ZMIN);
        if (!(held && sees(held, whole ? here : core[k]))) held = plan(k) || held;
        if (held) next = held;
      }
      if (!same(next, cur) || first) { if (first) m.cams = [{ t: 0, c: next }]; else m.cams.push({ t: t0, c: next }); cur = next; }
      first = false;
    });
  }
  return m;
}
/** The camera that shows everything on screen at the end of scene i, centred in the free part of the stage. */
type Fit = { x: number; y: number; zoom: number; x0: number; y0: number; x1: number; y1: number; fits: boolean };
/** The box around everything that is on screen at the end of scene i, and whether a bracket is among it. */
function sceneBox(m: Model, i: number): { x0: number; y0: number; x1: number; y1: number; wide: boolean; ask: boolean } | null {
  const bm = m.beats.find((x) => x.i === i);
  if (!bm) return null;
  const t1 = bm.t0 + bm.dur - 0.02;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  m.list.forEach((o) => {
    if (!(o.tAdd <= t1 && o.tDel > t1) || !(SOLID.has(o.type) || o.type === "note" || o.type === "arrow" || o.type === "line" || o.type === "axis")) return; // the time axis belongs to the whole picture, never to what one scene is about (coreBox)
    const bx = o.type === "axis" ? axisBox(stateOfEnd(o, t1)) : o.type === "note" ? noteBox(m, stateOfEnd(o, t1), t1) : o.type === "arrow" || o.type === "line" ? lineLabel(m, stateOfEnd(o, t1), t1) : boxOf(m, o, stateOfEnd(o, t1), t1);
    if (!bx) return;
    x0 = Math.min(x0, bx.x0); y0 = Math.min(y0, bx.y0); x1 = Math.max(x1, bx.x1); y1 = Math.max(y1, bx.y1);
  });
  if (!isFinite(x0)) return null;
  return { x0, y0, x1, y1, wide: m.list.some((o) => o.type === "brace" && o.tAdd <= t1 && o.tDel > t1), ask: !!bm.b.ask }; // a bracket's label sits outside the things it joins
}
/** Below this zoom the words of a picture are too small to read on a phone. */
export const ZMIN = 0.86;
/** The zoom is allowed to go this low when the things one scene works with are spread over a tall picture. */
export const ZLOW = 0.74;
type Rect = { x0: number; y0: number; x1: number; y1: number; wide: boolean };
const join = (a: Rect | null, b: Rect | null): Rect | null => (!a ? b : !b ? a : { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1), wide: a.wide || b.wide });
/** how far a box must be scaled to fill the free part of the stage (above the buttons during a question) */
const needOf = (r: { x0: number; y0: number; x1: number; y1: number }, ask: boolean) => Math.min(((ask ? ASK_Y - 70 : FRAME.y1) - FRAME.y0) / (r.y1 - r.y0 + 30), 1010 / (r.x1 - r.x0 + 30));
const roomy = (r: Rect, ask: boolean, zmin: number) => needOf(r, ask) >= zmin - 1e-6;
/** The camera that puts a box in the middle of the free part of the stage. A question may shrink the picture further: the buttons need the room. */
function fitBox(bx: { x0: number; y0: number; x1: number; y1: number; wide: boolean }, ask: boolean, zmax = 1.16, lo = ask ? 0.5 : ZMIN, rail = false): Fit {
  const top = FRAME.y0, bot = ask ? ASK_Y - 70 : FRAME.y1, need = needOf(bx, ask);
  let zoom = clamp(need, lo, bx.wide ? 1 : zmax), x = 540 + ((bx.wide ? 540 : (bx.x0 + bx.x1) / 2) - 540) * clamp((zoom - 1) / 0.1);
  // v2 outside a question: the player's right rail (원문 · 쉽게) stands over screen x RAIL_X..1053, so the picture's right edge stays left of it.
  // First the camera slides the picture left (as far as the left margin allows), then it zooms out, never under lo.
  if (rail && !ask && 540 + (bx.x1 - x) * zoom > RAIL_X) {
    const room = 540 + (bx.x0 - x) * zoom - ZONE.x0, over = 540 + (bx.x1 - x) * zoom - RAIL_X;
    x += Math.max(0, Math.min(over, room)) / zoom;
    if (540 + (bx.x1 - x) * zoom > RAIL_X + 0.5) { zoom = Math.max(lo, Math.min(zoom, (RAIL_X - ZONE.x0) / (bx.x1 - bx.x0 || 1))); x = bx.x1 - (RAIL_X - 540) / zoom; }
  }
  return { x, y: (bx.y0 + bx.y1) / 2 - ((top + bot) / 2 - 960) / zoom, zoom, x0: bx.x0, y0: bx.y0, x1: bx.x1, y1: bx.y1, fits: need >= lo - 1e-6 };
}
/** The box around what scene i is about: the things it adds, changes, points at or computes with. */
function coreBox(m: Model, i: number, ids: Set<string>): Rect | null {
  const bm = m.beats.find((x) => x.i === i);
  if (!bm) return null;
  const t1 = bm.t0 + bm.dur - 0.02;
  let r: Rect | null = null;
  m.list.forEach((o) => {
    if (!(o.tAdd <= t1 && o.tDel > t1) || !(o.beat === i || ids.has(o.id)) || !(SOLID.has(o.type) || o.type === "note" || o.type === "arrow" || o.type === "line")) return;
    const bx = o.type === "note" ? noteBox(m, stateOfEnd(o, t1), t1) : o.type === "arrow" || o.type === "line" ? lineLabel(m, stateOfEnd(o, t1), t1) : boxOf(m, o, stateOfEnd(o, t1), t1);
    if (bx) r = join(r, { x0: bx.x0, y0: bx.y0, x1: bx.x1, y1: bx.y1, wide: false });
  });
  return r;
}
/** What the camera must show in scene i. Everything the scene works with, when one frame holds that at a readable size;
 *  else what is new, what it changes and the things its calculation takes numbers from; else what is new and what it changes;
 *  else what is new and the sources; else only what is new (a number may then fly in from off screen). */
function aboutBox(m: Model, i: number, ids: Set<string>, b: Beat): Rect | null {
  const full = coreBox(m, i, ids);
  if (!full || roomy(full, false, ZMIN)) return full;
  const src = srcOf(b), set = setOf(b);
  if (set.size) {
    const both = coreBox(m, i, new Set<string>([...src, ...set]));
    if (both && roomy(both, false, ZMIN)) return both;
    const changed = coreBox(m, i, set);
    if (changed && roomy(changed, false, ZMIN)) return changed;
  }
  const made = coreBox(m, i, src);
  if (made && roomy(made, false, ZMIN)) return made;
  const fresh = coreBox(m, i, new Set<string>());
  return fresh && roomy(fresh, false, ZMIN) ? fresh : full;
}
/** Framing of one scene by itself. */
export function frameOf(m: Model, i: number): Fit | null {
  const bx = sceneBox(m, i);
  return bx ? fitBox(bx, bx.ask) : null;
}

/** The properties of an object at time t. New values glide in over TWEEN seconds. */
export function stateOf(o: MObj, t: number): Props {
  let p: Props = o.keys[0].p;
  for (let i = 1; i < o.keys.length; i++) {
    const k = o.keys[i];
    if (t < k.t) break;
    const u = E.rest(clamp((t - k.t) / TWEEN)), from = p;
    if (u >= 1) { p = k.p; continue; }
    const q: Props = Object.assign({}, k.p);
    for (const n of NUMK) if (typeof from[n] === "number" && typeof k.p[n] === "number") q[n] = lerp(from[n], k.p[n], u);
    // a plot that zooms (set p xr=… yr=…) glides to its new ranges
    for (const n of ["xr", "yr"]) { const a = from[n], b = k.p[n]; if (Array.isArray(a) && Array.isArray(b) && a.length === 2 && b.length === 2 && (a[0] !== b[0] || a[1] !== b[1])) q[n] = [lerp(a[0], b[0], u), lerp(a[1], b[1], u)]; }
    q._prev = from; q._u = u;
    p = q;
  }
  return p;
}
export const alive = (o: MObj, t: number) => t >= o.tAdd && t < o.tDel;
export function camAt(m: Model, t: number) {
  let a = m.cams[0], b = m.cams[0];
  for (const c of m.cams) if (t >= c.t) { a = b; b = c; }
  const u = E.cam(clamp((t - b.t) / 1.0));
  return { x: lerp(a.c.x, b.c.x, u), y: lerp(a.c.y, b.c.y, u), zoom: Math.exp(lerp(Math.log(a.c.zoom || 1), Math.log(b.c.zoom || 1), u)) };
}
export function beatAt(m: Model, t: number): BeatM | null {
  let cur: BeatM | null = null;
  for (const b of m.beats) if (t >= b.t0) cur = b;
  return cur;
}

// ---------- geometry (estimates; the drawing code measures real text) ----------
export interface Box { x0: number; y0: number; x1: number; y1: number }
export const plotMap = (p: Props) => {
  let w = p.w || 800, x0 = (p.x || 540) - w / 2;
  const h = p.h || 560, y1 = (p.y || 1100) + h / 2;
  // the numbers of the vertical axis stand left of it ("20,000" is 120 wide): the plot gives up that much of its width so they stay on screen
  const lab = p.textbook ? plotLeft(p) - 20 : Math.min(150, Math.max(0, ...(Array.isArray(p.yt) ? p.yt : []).map((v: unknown) => approxW(fmtV(Number(v)), 36)))), need = ZONE.x0 + lab + 20; // a textbook plot also writes its lowest point's value there
  if (lab > 0 && x0 < need && w - (need - x0) > 300) { w -= need - x0; x0 = need; }
  if (p.textbook && x0 + w + 20 > RAIL_X) w = Math.max(300, RAIL_X - 20 - x0); // the card ends at x0 + w + 20
  const xr = Array.isArray(p.xr) && p.xr.length === 2 ? p.xr : [0, 1], yr = Array.isArray(p.yr) && p.yr.length === 2 ? p.yr : [0, 1];
  // a flat line far above the data (pflat … ybreak) sits in a band at the top, over a ≈ break of the vertical axis: the data takes the rest
  if (Array.isArray(p.lines) && p.lines.some((l: Props) => l && l.ybreak)) {
    const hd = h * 0.84;
    return { x0, y1, w, h, xr, yr, hd, yBreak: y1 - h * 0.95, sx: (v: number) => x0 + ((v - xr[0]) / (xr[1] - xr[0] || 1)) * w, sy: (v: number) => y1 - ((v - yr[0]) / (yr[1] - yr[0] || 1)) * hd };
  }
  return { x0, y1, w, h, xr, yr, sx: (v: number) => x0 + ((v - xr[0]) / (xr[1] - xr[0] || 1)) * w, sy: (v: number) => y1 - ((v - yr[0]) / (yr[1] - yr[0] || 1)) * h };
};
/** How far a textbook plot reaches left of its vertical axis: the widest number written there (ticks and the lowest point's value). */
export function plotLeft(p: Props): number {
  const ys: number[] = (Array.isArray(p.yt) ? p.yt : []).map(Number);
  (Array.isArray(p.marks) ? p.marks : []).forEach((k: Props) => { if (k && k.min && typeof k.y === "number") ys.push(Math.abs(k.y) >= 100 ? Math.round(k.y) : +k.y.toFixed(2)); });
  return Math.max(70, ...ys.map((v) => approxW(fmtV(v), 34) + 36));
}
/** y of a plot line at data x (straight segments between its points) */
export function lineY(pts: number[][], x: number): number {
  if (!Array.isArray(pts) || !pts.length) return 0;
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0); }
  return pts[pts.length - 1][1];
}
export function tableDims(p: Props) {
  const cols = Array.isArray(p.cols) ? p.cols.length : Array.isArray(p.rows) && p.rows[0] ? p.rows[0].length : 1;
  const nrows = Array.isArray(p.rows) ? p.rows.length : 0, head = Array.isArray(p.cols) ? 1 : 0;
  const w = p.w || 920, rowH = p.rowH || 112, h = rowH * (nrows + head);
  return { cols, nrows, head, w, rowH, h, x0: (p.x || 540) - w / 2, y0: (p.y || 1100) - h / 2 };
}
/** Screen position of a dot that rides on a plot. */
export function dotPos(m: Model, p: Props, t: number): [number, number] | null {
  const po = m.objs.get(String(p.plot));
  if (!po) return null;
  const pp = stateOf(po, t), map = plotMap(pp);
  let px = Number(p.px) || 0, py = Number(p.py) || 0;
  if (Number(p.trace) > 0 && typeof p._t0 === "number" && typeof p.px2 === "number") px = lerp(px, p.px2, E.inOut(clamp((t - p._t0) / Number(p.trace)))); // ptrace
  if (p.line != null) { const ln = (Array.isArray(pp.lines) ? pp.lines : []).find((l: Props) => String(l.id) === String(p.line)); if (ln) py = lineY(ln.pts, px); }
  return [map.sx(px), map.sy(py)];
}
/** How tall a bar's column is, in px (below zero: it hangs down). A bar that has no number yet but gets one later keeps that room:
 *  it is drawn as an empty slot of that size, so the viewer sees what is about to be filled. */
export function barSlot(o: MObj | null | undefined, p: Props): number {
  if (p.scale == null) return p.h || 0;
  if (p.value != null) return Number(p.value) * p.scale;
  const later = o ? o.keys.find((k) => k.p.value != null) : undefined;
  return later ? Number(later.p.value) * (later.p.scale ?? p.scale) : p.h || 0;
}
/** Does the straight way from (ax,ay) to (bx,by), without its two ends, cross the box? */
function crosses(ax: number, ay: number, bx: number, by: number, r: Box): boolean {
  let u0 = 0.15, u1 = 0.85; // the ends belong to the two things themselves
  const dx = bx - ax, dy = by - ay;
  for (const [pp, qq] of [[-dx, ax - r.x0], [dx, r.x1 - ax], [-dy, ay - r.y0], [dy, r.y1 - ay]]) {
    if (Math.abs(pp) < 1e-9) { if (qq < 0) return false; continue; }
    const u = qq / pp;
    if (pp < 0) u0 = Math.max(u0, u); else u1 = Math.min(u1, u);
    if (u0 > u1) return false;
  }
  return true;
}
/** A sign reads only between neighbours. This is the thing that sits on the way between its two ends, if there is one. */
export function signBlocker(m: Model, p: Props, t: number): MObj | null {
  if (!Array.isArray(p.between) || p.between.length < 2) return null;
  const ends = new Set(p.between.map(String)), A = anchorOf(m, String(p.between[0]), t), B = anchorOf(m, String(p.between[1]), t);
  if (!A || !B) return null;
  for (const o of m.list) {
    if (!SOLID.has(o.type) || o.type === "calc" || ends.has(String(o.id)) || !alive(o, t)) continue;
    const b = boxOf(m, o, stateOf(o, t), t);
    if (b && crosses(A.x, A.y, B.x, B.y, { x0: b.x0 - 24, y0: b.y0 - 24, x1: b.x1 + 24, y1: b.y1 + 24 })) return o;
  }
  return null;
}
/** Where a sign between two things is drawn: halfway, or beside them when they are stacked one above the other (a caption sits between those).
 *  With another thing on the way between the two there is no place where the sign would read as theirs, so it is not drawn (null). */
export function signAt(m: Model, p: Props, t: number): [number, number] | null {
  const A = anchorOf(m, String(p.between[0]), t), B = anchorOf(m, String(p.between[1]), t);
  if (!A || !B) return null;
  if (signBlocker(m, p, t)) return null;
  const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
  if (Math.abs(A.x - B.x) < 120 && Math.abs(A.y - B.y) > 120) { const right = Math.max(A.box ? A.box.x1 : A.x + A.r, B.box ? B.box.x1 : B.x + B.r); return [right + 90 > 1000 ? Math.min(A.box ? A.box.x0 : A.x - A.r, B.box ? B.box.x0 : B.x - B.r) - 90 : right + 90, my]; }
  return [mx, my];
}
/** Half the width of a node. A value too long for the circle at a readable size widens the circle into a pill; the text is not shrunk to fit. */
export function nodeHalf(p: Props): number {
  const r = p.r || 80, str = p.value != null ? (p.pre || "") + fmtV(Number(p.value), p.dec) + (p.suf || "") : p.str;
  if (str == null || str === "" || (p.frac != null && p.frac < 0.999)) return r;
  const size = Math.min(p.size || r * 0.62, 46);
  if (approxW(str, size) <= r * 1.72) return r;
  return Math.min(Math.max(r, approxW(str, size) / 2 + r * 0.36), r * 2);
}
type Anchor = { x: number; y: number; r: number; hw?: number; box: Box | null; body?: Box };
/** Where a line from a's centre towards a point leaves a's body. */
export function edgePt(a: Anchor, towards: number[], pad = 10): number[] {
  const dx = towards[0] - a.x, dy = towards[1] - a.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
  if (a.r > 0) {
    let out = a.r;
    if (a.hw && a.hw > a.r + 1) { const A = a.hw - a.r, ax = Math.abs(ux), ay = Math.abs(uy); out = ay > 1e-6 && (a.r / ay) * ax <= A ? a.r / ay : A * ax + Math.sqrt(Math.max(0, a.r * a.r - A * A * ay * ay)); } // a pill: a bar with round ends
    return [a.x + ux * (out + pad - 8), a.y + uy * (out + pad - 8)];
  }
  const bb = a.body || a.box;
  if (bb) { const hw = (bb.x1 - bb.x0) / 2 + pad, hh = (bb.y1 - bb.y0) / 2 + pad, cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2, k = Math.min(Math.abs(ux) > 1e-6 ? hw / Math.abs(ux) : 1e9, Math.abs(uy) > 1e-6 ? hh / Math.abs(uy) : 1e9); return [cx + ux * Math.min(k, L * 0.9), cy + uy * Math.min(k, L * 0.9)]; }
  return [a.x, a.y];
}
/** The two ends of a line or arrow between A and B. A caption sits under its circle or icon: a line that leaves or arrives from below starts under the caption instead of crossing it. */
export function lineEnds(A: Anchor, B: Anchor, p: Props): number[][] {
  let a = p.from != null ? edgePt(A, [B.x, B.y]) : [A.x, A.y], b = p.to != null ? edgePt(B, [A.x, A.y], 14) : [B.x, B.y];
  const capUnder = (q: Anchor) => !!(q.box && (q.body ? q.box.y1 - q.body.y1 > 30 : q.r && q.box.y1 - (q.y + q.r) > 30));
  // across: a line of a TIME picture that runs from one column to another meets its circles from the side; the caption rule is for trees that grow down
  if (p.from != null && p.to != null && !p.curve && !(p.across && Math.abs(B.x - A.x) > 120)) {
    if (capUnder(A) && B.y - A.y > 60) { a = [A.x, A.box!.y1 + 6]; b = edgePt(B, a, 14); }
    else if (capUnder(B) && A.y - B.y > 60) { b = [B.x, B.box!.y1 + 16]; a = edgePt(A, b); }
  }
  return [a, b];
}
/** Where the label of a line or arrow sits: beside the middle of the line; off says how far and on which side. */
export function lineLabel(m: Model, p: Props, t: number, off?: number, pos?: number): (Box & { cx: number; cy: number }) | null {
  if (!p.str || p.from == null || p.to == null) return null;
  const A = anchorOf(m, String(p.from), t), B = anchorOf(m, String(p.to), t);
  if (!A || !B) return null;
  const [a, b] = lineEnds(A, B, p), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, bend = Number(p.curve) || 0;
  const o = off != null ? off : p.loff != null ? Number(p.loff) : bend < 0 ? -50 : 50;
  const at = bend ? 0.5 : pos != null ? pos : p.lpos != null ? Number(p.lpos) : 0.5;
  const cx = a[0] + (b[0] - a[0]) * at - uy * (bend * 0.5 + o), cy = a[1] + (b[1] - a[1]) * at + ux * (bend * 0.5 + o), w = approxW(p.str, 40) + 36, h = 62;
  return { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2, cx, cy };
}
export function boxOf(m: Model, o: MObj, p: Props, t: number): Box | null {
  const x = Number(p.x) || 0, y = Number(p.y) || 0;
  switch (o.type) {
    case "node": { const r = p.r || 80, capW = p.cap ? Math.min(340, approxW(p.cap, 42)) / 2 : 0, hw = Math.max(nodeHalf(p), capW); return { x0: x - hw, y0: y - r, x1: x + hw, y1: y + r + (p.cap ? 66 : 0) }; }
    case "box": { const w = p.w || 240, h = p.h || 120, hw = Math.max(w / 2, p.cap ? Math.min(340, approxW(p.cap, 42)) / 2 : 0); return { x0: x - hw, y0: y - h / 2, x1: x + hw, y1: y + h / 2 + (p.cap ? 66 : 0) }; }
    case "text": { const s = p.size || 56, w = Math.min(p.maxW || 1000, approxW(p.str, s)); return p.align === "left" ? { x0: x, y0: y - s * 0.62, x1: x + w, y1: y + s * 0.62 } : { x0: x - w / 2, y0: y - s * 0.62, x1: x + w / 2, y1: y + s * 0.62 }; }
    case "num": { const s = p.size || 120, w = approxW((p.pre || "") + fmtV(Number(p.value) || 0, p.dec) + (p.suf || ""), s); return { x0: x - w / 2, y0: y - s * 0.62 - (p.cap ? 62 : 0), x1: x + w / 2, y1: y + s * 0.62 }; }
    case "icon": { const s = p.size || 160, capW = p.cap ? Math.min(340, approxW(p.cap, 42)) / 2 : 0, hw = Math.max(s / 2, capW); return { x0: x - hw, y0: y - s / 2, x1: x + hw, y1: y + s / 2 + (p.cap ? 62 : 0) }; }
    case "bar": { const w = p.w || 120, h = Math.abs(barSlot(o, p)); return { x0: x - w / 2, y0: y - h - (p.value != null ? 95 : 0), x1: x + w / 2, y1: y + (p.str ? 82 : 44) }; } // a pillar: its number's pill rides 95 px over the top, its floor and name reach 82 px under the seat
    case "calc": { const s = calcSize(p), ts = normTerms(p), w = ts.reduce((a, q) => a + approxW(q.text, s), 0) + Math.max(0, ts.length - 1) * s * 0.34; return { x0: x - w / 2, y0: y - s * 0.7, x1: x + w / 2, y1: y + s * 0.7 }; }
    case "plot": { const map = plotMap(p), left = p.textbook ? plotLeft(p) : 70; return { x0: map.x0 - left, y0: map.y1 - map.h - 50, x1: map.x0 + map.w + 20, y1: map.y1 + 70 }; }
    case "table": { const d = tableDims(p); return { x0: d.x0, y0: d.y0, x1: d.x0 + d.w, y1: d.y0 + d.h }; }
    case "dot": { const c = dotPos(m, p, t); return c ? { x0: c[0] - 20, y0: c[1] - 20, x1: c[0] + 20, y1: c[1] + 20 } : null; }
    case "scale": { const hw = (p.w || 700) / 2; return { x0: x - hw - 150, y0: y - 110, x1: x + hw + 150, y1: y + 270 }; }
    case "dots": { const d = dotsDims(p); return { x0: x - d.w / 2, y0: y - d.h / 2, x1: x + d.w / 2, y1: y + d.h / 2 + (p.cap ? 66 : 0) }; }
    case "sign": {
      let sx = x, sy = y;
      if (Array.isArray(p.between)) { const c = signAt(m, p, t); if (!c) return null; sx = c[0]; sy = c[1]; }
      const s = p.size || 96, w = Math.max(s * 0.6, approxW(p.str || "=", s));
      return { x0: sx - w / 2, y0: sy - s * 0.5, x1: sx + w / 2, y1: sy + s * 0.5 };
    }
    case "eq": { const { L } = eqLaid(p), hh = L.asc + L.desc; return { x0: x - L.w / 2, y0: y - hh / 2, x1: x + L.w / 2, y1: y + hh / 2 + (p.why ? 70 : 0) }; }
    case "page": { const d = pageDims(p); return { x0: x - d.w / 2, y0: y - d.h / 2, x1: x + d.w / 2, y1: y + d.h / 2 }; }
    case "axis": return null; // the floor of the picture: nothing collides with it, and it is never cut at the edges of the frame (see axisBox)
    default: return null;
  }
}
/** The room the time axis takes: its line, its stage labels under the line and, with a vertical axis, the line up the left with its name. */
export function axisBox(p: Props): Box {
  const x = Number(p.x) || 0, y = Number(p.y) || 0, x2 = Number(p.x2) || x, xs: number[] = Array.isArray(p.xs) ? p.xs.map(Number) : [];
  const half = xs.length > 1 ? (xs[1] - xs[0]) / 2 : 120, top = p.vname != null && typeof p.y2 === "number" ? p.y2 - 70 : y - 30;
  return { x0: Math.min(x - 30, xs.length ? xs[0] - half : x), y0: top, x1: Math.max(x2 + 40, xs.length ? xs[xs.length - 1] + half : x2), y1: y + 92 };
}
/** Where a note sits: beside the object it tags, on the given side. */
export function noteBox(m: Model, p: Props, t: number, side?: string): (Box & { cx: number; cy: number; w: number; h: number; tip: [number, number] }) | null {
  const A = anchorOf(m, String(p.to), t);
  if (!A) return null;
  const bx = A.box || { x0: A.x - A.r, x1: A.x + A.r, y0: A.y - A.r, y1: A.y + A.r }, size = p.size || 40, w = Math.min(520, approxW(p.str || "", size) + size * 0.9), h = size * 1.6, off = 30 + (Number(p.push) || 0), s = side || p.side || "right";
  let x = A.x, y = A.y, tip: [number, number];
  const sl = Number(p.slide) || 0; // a tag that found no free place beside its thing slides along that side: a second and third tag form a list
  if (s === "right") { x = bx.x1 + off + w / 2; y += sl; tip = [bx.x1 + 6, A.y]; } else if (s === "left") { x = bx.x0 - off - w / 2; y += sl; tip = [bx.x0 - 6, A.y]; } else if (s === "top") { y = bx.y0 - off - h / 2; x += sl; tip = [A.x, bx.y0 - 6]; } else { y = bx.y1 + off + h / 2; x += sl; tip = [A.x, bx.y1 + 6]; }
  x = clamp(x, w / 2 + 24, W - w / 2 - 24);
  return { x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2, cx: x, cy: y, w, h, tip };
}
/** The point other things aim at (arrows, flying numbers, tokens), with the radius to stop short of it. */
export function anchorOf(m: Model, id: string, t: number, deep = 0): Anchor | null {
  const o = m.objs.get(String(id));
  if (!o) return null;
  const p = stateOf(o, t), b = boxOf(m, o, p, t);
  // a tag hung on a line sits at the middle of that line, and a tag hung on another tag sits on the thing that tag names: neither is dropped
  if ((o.type === "arrow" || o.type === "line") && p.from != null && p.to != null && deep < 3) {
    const A = anchorOf(m, String(p.from), t, deep + 1), B = anchorOf(m, String(p.to), t, deep + 1);
    if (!A || !B) return null;
    const [a, c] = lineEnds(A, B, p);
    return { x: (a[0] + c[0]) / 2, y: (a[1] + c[1]) / 2, r: 10, box: null };
  }
  if (o.type === "note" && p.to != null && deep < 3) return anchorOf(m, String(p.to), t, deep + 1);
  if (o.type === "node") return { x: p.x, y: p.y, r: (p.r || 80) + 8, hw: nodeHalf(p) + 8, box: b };
  if (o.type === "icon") return { x: p.x, y: p.y, r: (p.size || 160) / 2 + 6, box: b };
  if (o.type === "box" && b && p.cap) { const w = p.w || 240, h = p.h || 120; return { x: p.x, y: p.y, r: 0, box: b, body: { x0: p.x - w / 2, y0: p.y - h / 2, x1: p.x + w / 2, y1: p.y + h / 2 } }; }
  if (o.type === "bar" && b) return { x: p.x, y: (b.y0 + (p.value != null ? 70 : 0) + p.y) / 2, r: 0, box: b };
  if (b) return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, r: 0, box: b };
  if (typeof p.x === "number" && typeof p.y === "number") return { x: p.x, y: p.y, r: 0, box: null };
  return null;
}

// ---------- a plain description of what the viewer sees (for the reviewer model) ----------
const q = (s: unknown) => `"${String(s ?? "").replace(/\*/g, "")}"`;
function nameOf(m: Model, o: MObj, p: Props): string {
  const val = p.value != null ? (p.pre || "") + fmtV(Number(p.value), p.dec) + (p.suf || "") : p.str;
  const ref = (id: unknown) => { const r = objAt(m, id, o.tAdd); return r ? shortName(m, r, o.tAdd) : String(id); };
  switch (o.type) {
    case "node": return `원 ${q(val)}${p.cap ? `(아래 설명: ${p.cap})` : ""}${p.frac != null && p.frac < 1 ? ` (원의 ${fmtV(p.frac * 100)}%만 채워짐)` : ""}`;
    case "box": return `상자 ${q(val)}${p.sub ? ` / 둘째 줄 ${q(p.sub)}` : ""}`;
    case "text": return `글 ${q(p.str)}`;
    case "num": return `큰 숫자 ${q(val)}${p.cap ? `(위 설명: ${p.cap})` : ""}`;
    case "bar": return `막대${p.str ? ` ${q(p.str)}` : ""}${p.value != null ? ` 값 ${val}` : ""}`;
    case "icon": return `그림(${ICON_KO[p.name] || p.name})${p.cap ? ` ${q(p.cap)}` : ""}${p.badge ? ` 배지 ${q(p.badge)}` : ""}`;
    case "arrow": case "line": return `${o.type === "arrow" ? "화살표" : "선"} ${p.from != null ? ref(p.from) : "한 점"} → ${p.to != null ? ref(p.to) : "한 점"}${p.str ? ` 꼬리표 ${q(p.str)}` : ""}`;
    case "brace": return `구간 표시(${p.from != null ? ref(p.from) : "한 점"} ~ ${p.to != null ? ref(p.to) : "한 점"}) ${q(p.str)}`;
    case "calc": return `계산식 ${q(normTerms(p).map((x) => x.text).join(" "))}`;
    case "note": return `${ref(p.to)}에 붙은 쪽지 ${q(p.str)}`;
    case "plot": return `그래프(가로축 ${q(p.xl || "")}, 세로축 ${q(p.yl || "")}, 선: ${(Array.isArray(p.lines) ? p.lines : []).map((l: Props) => (l.str || l.id) + " " + linePts(l)).join("; ") || "없음"}${Array.isArray(p.marks) && p.marks.length ? `, 표시선: ${p.marks.map((k: Props) => (k.str || "") + (k.min ? ` 최저점 (${fmtV(+Number(k.x).toPrecision(5))}, ${fmtV(+Number(k.y).toPrecision(6))})` : k.x != null ? ` x=${k.x}` : ` y=${k.y}`)).join("; ")}` : ""}${p.note ? `, 표시 ${q(p.note)}` : ""})`;
    case "eq": { const v = eqView(p); return `수식 ${q(v.src)}${v.opts.hi ? ` (${v.opts.hi.join(", ")} 강조)` : ""}${p.why ? ` 아래 설명 ${q(p.why)}` : ""}`; }
    case "page": return `원문 p.${p.p ?? "?"}${p.crop ? " (잘라낸 부분)" : ""}`;
    case "dot": return `그래프 위의 점(가로 ${fmtV(Number(p.px) || 0)})${p.str ? ` ${q(p.str)}` : ""}`;
    case "table": return `표(머리: ${(p.cols || []).join(" | ")}; 행: ${(p.rows || []).slice(0, p.show == null ? undefined : Math.round(p.show)).map((r: unknown[]) => r.join(" | ")).join(" / ")})`;
    case "sign": return `큰 기호 ${q(p.str)}${Array.isArray(p.between) ? ` (${ref(p.between[0])} 과 ${ref(p.between[1])} 사이)` : ""}`;
    case "scale": return `저울(왼쪽 접시 ${q(p.left || "")}, 오른쪽 접시 ${q(p.right || "")}, ${(p.tilt || 0) < -0.2 ? "왼쪽으로 기울어짐" : (p.tilt || 0) > 0.2 ? "오른쪽으로 기울어짐" : "수평"})`;
    case "axis": return `맨 아래 가로 시간축(왼쪽부터 ${(Array.isArray(p.labels) ? p.labels : []).map((x: unknown) => q(x)).join(", ")})${p.vname ? `, 왼쪽 세로축 ${q(p.vname)}` : ""}`;
    case "dots": return `점 ${dotsDims(p).n}개 격자(색칠된 점 ${Math.round(p.hi || 0)}개${p.hi2 ? `, 다른 색 점 ${Math.round(p.hi2)}개` : ""})${p.cap ? ` 설명 ${q(p.cap)}` : ""}`;
    default: return `${o.type} ${q(val)}`;
  }
}
function shortName(m: Model, o: MObj, t?: number): string {
  const p = t == null ? o.keys[o.keys.length - 1].p : stateOfEnd(o, t);
  const val = p.value != null ? (p.pre || "") + fmtV(Number(p.value), p.dec) + (p.suf || "") : p.str ?? p.cap ?? p.name ?? o.id;
  const kind: Record<string, string> = dict({ node: "원", box: "상자", text: "글", num: "숫자", bar: "막대", icon: "그림", calc: "계산식", plot: "그래프", table: "표", dot: "점", arrow: "화살표", line: "선", brace: "구간 표시", note: "쪽지", sign: "기호", scale: "저울", dots: "점 격자" });
  if (o.type === "scale") return "저울";
  if (o.type === "dots") return `점 격자${p.cap ? " " + q(p.cap) : ""}`;
  if (o.type === "icon") return `그림 ${q(p.cap || ICON_KO[p.name] || p.name)}`;
  if (o.type === "node" && p.cap) return `원 ${q(p.cap)}`;
  if (o.type === "bar" && p.str) return `막대 ${q(p.str)}`;
  if (o.type === "calc") return `계산식 ${q(normTerms(p).map((x) => x.text).join(" "))}`;
  if (o.type === "plot") return `그래프 ${q([p.yl, p.xl].filter(Boolean).join(" / ") || o.id)}`;
  if (o.type === "table") return `표 ${q((p.rows || []).map((r: unknown[]) => r[0]).join(", ") || o.id)}`;
  if (o.type === "dot") return "그래프 위의 점";
  if (o.type === "eq") return `수식 ${q(eqView(p).src)}`;
  if (o.type === "page") return `원문 p.${p.p ?? "?"}`;
  return `${kind[o.type] || o.type} ${q(val)}`;
}
/** A line's points for the reviewer: a line the code sampled (120 points) is cut to 8 and keeps its function. */
function linePts(l: Props): string {
  const pts: number[][] = Array.isArray(l.pts) ? l.pts : [];
  if (pts.length <= 8) return JSON.stringify(l.pts);
  const pick = Array.from({ length: 8 }, (_, k) => pts[Math.round((k * (pts.length - 1)) / 7)].map((v) => +Number(v).toPrecision(4)));
  return (l.fx ? `y=${l.fx} ` : "") + JSON.stringify(pick);
}
/** the last properties set at or before t, without the glide */
function stateOfEnd(o: MObj, t: number): Props { let p = o.keys[0].p; for (const k of o.keys) if (k.t <= t) p = k.p; return p; }
/** the object an id means at time t (an id can be reused after its first owner has left) */
function objAt(m: Model, id: unknown, t: number): MObj | undefined {
  const all = m.list.filter((o) => o.id === String(id));
  return all.filter((o) => o.tAdd <= t + 1e-6).pop() || all[0];
}
export const DESCRIBE_KEY = "표기: + 새로 나타남, − 사라짐, ~ 바뀜, → 무언가 이동, ! 잠깐 커지며 강조. 계산식의 (22원←원 \"…\")는 그 숫자가 그 물체에서 날아와 식이 된다는 뜻.";
/** What a first-time viewer sees, scene by scene, in words. The reviewer reads this instead of watching. */
export function describe(script: Script, opt: { speed?: number } = {}): string {
  const m = prep(script, opt), out: string[] = [];
  m.beats.forEach((bm) => {
    const { b, t0, dur, i } = bm, t1 = t0 + dur - 0.02, L: string[] = [];
    L.push(`[${i + 1}] ${b.ask ? "질문 장면" : q(b.say || "(문장 없음)")}`);
    const plus: string[] = [];
    m.list.filter((o) => o.beat === i).forEach((o) => {
      const p = o.keys[0].p;
      let s = nameOf(m, o, p);
      if (o.type === "calc") {
        const terms = normTerms(p), eq = terms.findIndex((y) => y.text === "=" || y.text === "≈");
        const src = terms.filter((x) => x.from).map((x) => { const r = objAt(m, x.from, o.tAdd); return `${x.text}←${r ? shortName(m, r, o.tAdd) : x.from}`; });
        const bare = terms.filter((x, k) => x.kind === "num" && !x.from && (eq < 0 || k < eq)).map((x) => x.text);
        if (src.length) s += ` (${src.join(", ")})`;
        if (bare.length) s += ` (어디서 왔는지 표시 없이 식에 나타나는 숫자: ${bare.join(", ")})`;
      }
      plus.push(s);
    });
    if (plus.length) L.push(" + " + plus.join(" · "));
    const minus: string[] = [], bang: string[] = [];
    m.list.forEach((o) => {
      for (let k = 1; k < o.keys.length; k++) {
        const key = o.keys[k];
        if (key.t < t0 || key.t >= t0 + dur) continue;
        const a = nameOf(m, o, o.keys[k - 1].p), z = nameOf(m, o, key.p), pa = o.keys[k - 1].p, pz = key.p, notes: string[] = [];
        if (a !== z) notes.push(`${a} → ${z}`);
        if (pa.color !== pz.color && pz.color) notes.push(`색이 ${pz.color}(으)로`);
        if ((pa.x !== pz.x || pa.y !== pz.y) && typeof pz.x === "number") notes.push("자리를 옮김");
        if (notes.length) L.push(` ~ ${a === z ? shortName(m, o, key.t) + ": " : ""}${notes.join(", ")}`);
      }
      if (o.tDel >= t0 && o.tDel < t0 + dur && !(o.type === "calc" && (o.auto || m.list.some((c) => c.type === "calc" && c !== o && Math.abs(c.tAdd - o.tDel) < 1e-6)))) minus.push(shortName(m, o, o.tDel - 0.01));
      if (o.pulses.some((x) => x >= t0 && x < t0 + dur)) bang.push(shortName(m, o, t1));
    });
    m.sends.filter((s) => s.i === i).forEach((s) => {
      const a = objAt(m, s.from, s.t0), z = objAt(m, s.to, s.t0);
      L.push(` → ${s.icon ? `그림(${ICON_KO[s.icon] || s.icon})` : "조각"}${s.str ? ` ${q(s.str)}` : ""}: ${a ? shortName(m, a, s.t0) : s.from}에서 ${z ? shortName(m, z, s.t0) : s.to}(으)로`);
    });
    if (bang.length) L.push(" ! " + bang.join(" · "));
    const cleared = (b.do || []).some((a) => a && a.op === "clear");
    if (cleared) { const on = m.list.filter((o) => alive(o, t1) && SOLID.has(o.type)).map((o) => shortName(m, o, t1)); L.push(` 화면을 정리함. 남은 것: ${on.join(" · ") || "없음"}`); }
    else if (minus.length) L.push(" − " + minus.join(" · "));
    if (b.ask) L.push(` 묻는 말: ${q(b.ask.q || "")} 보기 ${b.ask.choices.map((c, k) => `${k + 1}) ${c}`).join("  ")} → 잠시 뒤 정답 ${b.ask.answer + 1}번이 밝혀짐${b.ask.why ? `, 한마디 ${q(b.ask.why)}` : ""}`);
    out.push(L.join("\n"));
  });
  return out.join("\n");
}

// ---------- checks ----------
const TRIVIAL = new Set([0, 1, 2]);
/** "5만원" is 50,000 written the Korean way: a number before 만, 천, 억 (천만, 백만, 십만 …) also counts as its full amount. */
const BIG: Record<string, number> = { 천만: 1e7, 백만: 1e6, 십만: 1e5, 만: 1e4, 천억: 1e11, 백억: 1e10, 십억: 1e9, 억: 1e8, 조: 1e12, 천: 1e3 };
const BIG_RE = /(\d[\d,]*(?:\.\d+)?)\s*(천만|백만|십만|천억|백억|십억|만|억|조|천)/g;
const SIZED = /^\s*(?:천만|백만|십만|천억|백억|십억|만|억|조|천|%)/;
/** The quantities of a text in the order they stand, each with its full amount: [5, 50000] for "5만원", [5, 5] for "5개". */
export function amountsIn(s: unknown): [number, number][] {
  const bare = quantitiesIn(s);
  if (typeof s !== "string") return bare.map((v) => [v, v]);
  const full = quantitiesIn(s.replace(BIG_RE, (_all, n: string, u: string) => `${parseFloat(n.replace(/,/g, "")) * BIG[u]} `));
  return bare.map((v, k) => [v, full.length === bare.length ? full[k] : v]);
}
const near = (set: Set<number>, v: number) => { if (set.has(v)) return true; for (const s of set) if (Math.abs(s - v) <= Math.max(1e-9, Math.abs(v) * 1e-6)) return true; return false; };
function textsOf(type: string, p: Props, prev?: Props): unknown[] {
  const keys = ["str", "sub", "cap", "badge", "xl", "yl", "left", "right"], out: unknown[] = [];
  for (const k of keys) if (p[k] != null && (!prev || prev[k] !== p[k])) out.push(p[k]);
  // a value whose unit changes its size keeps it ("5만원" is 50,000, "10%" is also 0.1): the origin check reads both
  if (p.value != null && (!prev || prev.value !== p.value) && type !== "dot") out.push(typeof p.suf === "string" && SIZED.test(p.suf) && isFinite(Number(p.value)) ? `${Math.abs(Number(p.value))}${p.suf}` : Number(p.value));
  if (type === "table") { const a = JSON.stringify([p.cols, p.rows]); if (!prev || JSON.stringify([prev.cols, prev.rows]) !== a) { (p.cols || []).forEach((c: unknown) => out.push(c)); (p.rows || []).forEach((r: unknown[]) => (r || []).forEach((c) => out.push(c))); } }
  if (type === "plot") { (p.marks || []).forEach((k: Props) => { if (k && k.str != null) out.push(k.str); }); (p.lines || []).forEach((l: Props) => { if (l && l.str != null) out.push(l.str); }); }
  return out;
}
/** Problems a script must not ship with. Errors go back to the writer; warnings are advice. */
export function lint(script: Script, opt: { speed?: number; v2?: V2Ctx } = {}): Issue[] {
  const out: Issue[] = [], err = (beat: number, code: string, msg: string) => out.push({ level: "error", beat, code, msg }), warn = (beat: number, code: string, msg: string) => out.push({ level: "warn", beat, code, msg });
  if (!script || !Array.isArray(script.beats) || !script.beats.length) { err(0, "empty", "The script has no scenes."); return out; }
  const COVER = err; // the engine has already taken the least bad place, so only the script can make room: the one repair says it another way
  const m = prep(script, opt);
  // over a time axis of 4 stages the columns are only 250 apart, so wide values touch: the repair must hear the way out
  const crampT = (script.time || []).length >= 4 ? " Over a time axis of 4 stages the columns are only 250 apart: use 2 or 3 stages, or shorter values and captions." : "";
  m.warn.forEach((w) => err(0, "ref", w));
  if (m.seated.length) warn(0, "seat", `No seat in GRID for: ${m.seated.join(", ")}. They were placed in the first free row.`);
  if (m.beats.length < 5) warn(0, "short", `Only ${m.beats.length} scenes: a short needs a hook, the build-up and a pay-off.`);
  if (m.beats.length > 14) err(0, "long", `${m.beats.length} scenes are too many for one short (13 at most). Merge or delete the least important scenes.`);
  if (m.asks.length !== 1) err(0, "ask", m.asks.length ? `${m.asks.length} scenes ask a question; exactly one, right before the key reveal.` : "No scene asks the viewer to predict. Put exactly one ask scene right before the key reveal.");
  const clears = m.beats.filter(({ b, t0, dur, i }) => (b.do || []).some((a) => a && a.op === "clear") && m.list.filter((o) => SOLID.has(o.type) && o.type !== "calc" && o.beat < i && o.tDel >= t0 && o.tDel < t0 + dur).length >= 3).length;
  if (clears > 2) err(0, "slides", `The screen is wiped in ${clears} scenes. Build one picture and keep it: wipe at most twice, and never draw again what was already on screen.`);
  const body = (m.DUR - m.hook.len - m.end.len + TAIL) / m.speed; // the hook and the end card are the engine's, not the writer's: they do not count
  if (body > 66) err(0, "long", `The short runs ${body.toFixed(0)} s; keep it under 60 s by cutting scenes or splitting into parts.`);
  else if (body > 60) warn(0, "long", `The short runs ${body.toFixed(0)} s; 60 s or less holds attention better.`);
  // numbers: nothing may appear without a visible origin
  const plan = script.plan || {}, given = new Set<number>(), seen = new Set<number>();
  // a percent is also its hundredth: "10%" on screen or in GIVEN gives "× 0.1" its origin
  const hundredths = (s: unknown) => (typeof s === "string" ? Array.from(s.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*%/g), (q) => parseFloat(q[1].replace(/,/g, "")) / 100) : []);
  // and a rate r brings its growth factors 1 + r and 1 − r ("연 10%" gives "× 1.1"), which a viewer of money over time reads at sight
  const rate = (to: Set<number>, r: number) => { to.add(r); to.add(1 + r); if (r < 1) to.add(1 - r); };
  // GIVEN 10%=이자율, GIVEN 1000000=원금(연 5%) and GIVEN 10=이자율(%): the percent that is written is the rate. A "%" that belongs to
  // another number of the description says nothing about the value itself (1,000,000 is not a rate of 10,000)
  (plan.given || []).forEach((g) => {
    const is = String((g && g.is) || "");
    numsIn(g && g.v).forEach((v) => given.add(v));
    hundredths(String(g && g.v)).concat(hundredths(is)).forEach((v) => rate(given, v));
    if (typeof g?.v === "number" && /%/.test(is) && !/\d\s*%/.test(is)) rate(given, g.v / 100);
  });
  m.list.forEach((o) => { if (o.type === "axis") [o.keys[0].p.vname].concat(o.keys[0].p.labels || []).forEach((s) => numsIn(s).forEach((v) => given.add(v))); }); // the stage labels are on screen from the start ("3년 뒤")
  const ok = (v: number) => TRIVIAL.has(v) || near(given, v) || near(seen, v);
  const seenIds = new Set<string>(), computed = new Set<number>();
  // v2: a number typed in a set-up scene (a table cell, a label) that a later scene computes was shown before its origin
  const v2 = isV2(script) || !!opt.v2, explicit = new Set<number>(), early: { v: number; n: number; s: string }[] = [], flagged = new Set<number>();
  (plan.given || []).forEach((g) => numsIn(g && g.v).forEach((v) => explicit.add(v)));
  const earlyHit = (v: number, n: number) => {
    if (!v2 || !isFinite(v) || near(computed, v) || near(computed, Math.round(v))) return; // computed before: only the first computation counts
    const e = early.find((x) => x.n < n && !flagged.has(x.v) && Math.abs(x.v - v) <= Math.max(0.6 * Math.pow(10, -decOf(x.v)), Math.abs(v) * 1e-9));
    if (!e) return;
    flagged.add(e.v);
    err(e.n, "early", `${fmtV(e.v)} (in "${e.s}") appears in scene ${e.n}, but scene ${n} computes it. Show a computed number only when it is computed: leave the cell or label empty ("?") and fill it with set in scene ${n}.`);
  };
  const everIds = new Set<string>(); m.beats.forEach(({ b }) => (b.do || []).forEach((a) => { if (a.id != null && (a.type || (a.op || "add") === "add")) everIds.add(String(a.id)); }));
  let calcSeen = false;
  m.beats.forEach(({ b, i, t0, dur }) => {
    const n = i + 1, acts = (b.do || []).filter((a) => a && typeof a === "object");
    if (!b.say && !b.ask) warn(n, "say", "This scene has no sentence.");
    const chars = sayChars(b.say || b.ask?.q);
    // v2: a scene that works on a formula may use a caption of two lines
    const eqScene = (b.do || []).some((a) => a && (a.type === "eq" || ((a.op || "add") === "set" && m.objs.get(String(a.id))?.type === "eq")));
    if (eqScene) { if (chars > 50) err(n, "say", `The sentence has ${chars} characters without spaces; a formula scene may use two lines, 44 at most.`); else if (chars > 44) warn(n, "say", `The sentence has ${chars} characters without spaces; aim for 40 in a formula scene.`); }
    else if (chars > 30) err(n, "say", `The sentence has ${chars} characters without spaces; 24 at most so it can be read at a glance.`);
    else if (chars > 24) warn(n, "say", `The sentence has ${chars} characters without spaces; aim for 20.`);
    const pic = acts.length > 0 || !!b.ask || !!b.cam || (Array.isArray(b.focus) && b.focus.length > 0);
    if (!pic) err(n, "still", "Nothing changes in the picture in this scene. Every scene must show its idea, not only say it.");
    const adds = acts.filter((a) => (a.op || (a.type ? "add" : "set")) === "add");
    const heavy = adds.filter((a) => !["arrow", "line", "note", "brace", "sign", "dot", "calc", "axis"].includes(String(a.type)));
    if (heavy.length > 4) err(n, "crowd", `${heavy.length} new objects appear in one scene; 3 at most. Keep what is already on screen instead of drawing it again, or spread the new things over two scenes.`);
    if (adds.filter((a) => a.type === "calc").length > 1) err(n, "crowd", "Two calculations in one scene. One calculation per scene.");
    // ids and types
    for (const a of acts) {
      const op = a.op || (a.type ? "add" : "set");
      if (!["add", "set", "del", "pulse", "send", "clear"].includes(op)) { err(n, "op", `Unknown op "${op}".`); continue; }
      if (op === "add") {
        if (!TYPES.includes(String(a.type))) err(n, "type", `Unknown type "${a.type}" (id ${a.id}).`);
        if (a.id != null && seenIds.has(String(a.id))) warn(n, "dup", `id "${a.id}" is added twice; the first one is removed when the second appears.`);
        if (a.id != null) seenIds.add(String(a.id));
        if (a.type === "icon" && !ICONS[String(a.name)]) warn(n, "icon", `Unknown icon name "${a.name}" (id ${a.id}); a plain circle is drawn. Use a name from the list.`);
        for (const k of ["from", "to", "plot"]) if (a[k] != null && a.type !== "calc" && !(k === "plot" ? seenIds : everIds).has(String(a[k]))) err(n, "ref", `"${a.id}" points at "${a[k]}" which does not exist.`);
        if (a.type === "sign" && Array.isArray(a.between)) a.between.forEach((r: unknown) => { if (!everIds.has(String(r))) err(n, "ref", `sign "${a.id}" sits between "${r}" which does not exist.`); });
        if (["arrow", "line", "brace"].includes(String(a.type)) && (a.from == null || a.to == null) && [a.x, a.y, a.x2, a.y2].some((v) => typeof v !== "number")) err(n, "ref", `"${a.id}" needs from and to, or x, y, x2, y2.`);
        if (a.type === "note" && a.to == null) err(n, "ref", `note "${a.id}" needs "to".`);
      } else if (op === "send") {
        for (const k of ["from", "to"]) if (!seenIds.has(String(a[k]))) err(n, "ref", `send: "${a[k]}" does not exist yet.`);
        if (a.icon != null && !ICONS[String(a.icon)]) err(n, "icon", `send: unknown icon name "${a.icon}".`);
      }
    }
    (b.focus || []).forEach((id) => { if (!seenIds.has(String(id))) err(n, "ref", `focus names "${id}" which does not exist.`); });
    if (b.ask) {
      const right = numsIn((b.ask.choices || [])[b.ask.answer]);
      if (right.length && right.every((v) => near(computed, v))) err(n, "ask", "The question comes after its answer was already worked out on screen. Move the ask scene to just before the scene that reveals the answer.");
      if (!Array.isArray(b.ask.choices) || b.ask.choices.length < 2 || b.ask.choices.length > 3) err(n, "ask", "A question needs 2 or 3 choices.");
      else if (!(b.ask.answer >= 0 && b.ask.answer < b.ask.choices.length)) err(n, "ask", "The answer index is out of range.");
      (b.ask.choices || []).forEach((c) => { if (approxW(c, 52) > 820) err(n, "ask", `Choice "${c}" is too long for a button (14 characters at most).`); });
    }
    // calculations
    for (const a of adds.filter((x) => x.type === "calc")) {
      const terms = normTerms(a), eq = terms.findIndex((x) => x.text === "=" || x.text === "≈");
      if (terms.length < 3) { err(n, "calc", `calc "${a.id}" needs at least two operands and a result.`); continue; }
      terms.forEach((x, k) => {
        if (x.from && !seenIds.has(x.from)) err(n, "ref", `calc "${a.id}": term ${x.text} flies from "${x.from}" which does not exist yet.`);
        if (x.kind === "num" && (eq < 0 || k < eq)) {
          const av = Math.abs(x.v as number); // where a number comes from is asked of its size: "−1,000" comes from the 1,000 on screen
          const am = amountsIn(x.text), fullV = am.length === 1 ? am[0][1] : av; // "5만원" in a calc is the 50,000 of GIVEN
          if (!ok(av) && !ok(fullV)) err(n, "orphan", `calc "${a.id}" uses ${x.text}, but that number has not been shown before and is not in GIVEN. Show where it comes from first.`);
          else if (!x.from && !TRIVIAL.has(av) && near(seen, av)) warn(n, "from", `calc "${a.id}": give term ${x.text} a "from" so the viewer sees which object it comes from.`);
        }
      });
      const c = checkCalc(terms);
      if (c && !c.ok) err(n, "math", `calc "${a.id}" is wrong: the left side is ${fmtV(c.lhs)}, but the result shown is ${fmtV(c.rhs)}.`);
      if (eq >= 0) terms.slice(eq + 1).forEach((x) => { if (x.kind === "num") { seen.add(Math.abs(x.v as number)); computed.add(Math.abs(x.v as number)); earlyHit(Math.abs(x.v as number), n); if (/%\s*$/.test(x.text)) seen.add(Math.abs(x.v as number) / 100); } });
      const operands = terms.filter((x, k) => x.kind === "num" && (eq < 0 || k < eq)).length;
      if (operands > 3 || calcSize(a) < 44) err(n, "fit", `calc "${a.id}" is too long to read on a phone (${operands} numbers before "="; 3 at most). Split it into two calculations in two scenes.`);
      terms.forEach((x) => { if (x.from) { const src = m.objs.get(x.from); if (src && !(src.tAdd <= t0 + dur && src.tDel > t0 + 0.2)) warn(n, "from", `calc "${a.id}": term ${x.text} comes from "${x.from}", which is no longer on screen. Keep that result in a node or box.`); } });
    }
    // every other number that appears in this scene
    const texts: unknown[] = [b.say, b.ask?.q]; // the reason shown with the answer may name what the next scene works out
    if (adds.some((a) => a.type === "calc")) calcSeen = true;
    m.list.forEach((o) => {
      if (o.beat === i && o.type !== "calc") texts.push(...textsOf(o.type, o.keys[0].p));
      for (let k = 1; k < o.keys.length; k++) if (o.keys[k].t >= t0 - 1e-6 && o.keys[k].t < t0 + dur) texts.push(...textsOf(o.type, o.keys[k].p, o.keys[k - 1].p));
    });
    m.sends.filter((x) => x.i === i).forEach((x) => texts.push(x.str));
    // v2: values the engine computes on screen are origins too: a pmin's lowest point, a dot riding a plot line, an eq step and its res
    const shown = (v: number) => { if (!isFinite(v)) return; earlyHit(Math.abs(v), n); for (const w of [v, +v.toPrecision(6), Math.round(v), Math.round(v * 100) / 100]) { seen.add(Math.abs(w)); computed.add(Math.abs(w)); } };
    m.list.forEach((o) => o.keys.forEach((k, j) => {
      if (!(k.t >= t0 - 1e-6 && k.t < t0 + dur) && !(j === 0 && o.beat === i)) return;
      const p = k.p;
      if (o.type === "plot") (p.marks || []).forEach((mk: Props) => { if (mk && mk.min) { shown(Number(mk.x)); shown(Number(mk.y)); } });
      else if (o.type === "dot" && p.plot != null && p.line != null) {
        const po = m.objs.get(String(p.plot)), pp = po ? stateOf(po, t0 + dur - 0.02) : null;
        const ln = pp && Array.isArray(pp.lines) ? pp.lines.find((l: Props) => String(l.id) === String(p.line)) : null;
        shown(Number(p.px)); if (ln) shown(lineY(ln.pts, Number(p.px)));
      } else if (o.type === "eq") for (const key of ["res", "step"]) if (p[key] != null) numsIn(String(p[key])).forEach(shown);
    }));
    const bad = new Map<number, string>();
    if (!calcSeen) texts.forEach((s, ti) => numsIn(s).forEach((v) => { given.add(v); if (v2 && ti >= 2 && !TRIVIAL.has(v) && v >= 10 && !explicit.has(v) && !near(computed, v) && !early.some((x) => x.v === v)) early.push({ v, n, s: String(s).replace(/\*/g, "").slice(0, 24) }); })); // the set-up scenes introduce what is given
    // a run of whole numbers counted out in one scene (1, 2, 3, 4 on four things) numbers the things; it is not a quantity either
    const here = new Set<number>();
    texts.forEach((s) => quantitiesIn(s).forEach((v) => here.add(v)));
    const counted = (v: number) => Number.isInteger(v) && v >= 3 && v <= 30 && here.has(v - 1) && here.has(v - 2);
    // "5만원" is the 50,000 of GIVEN written the Korean way: each number is asked as written and as its full amount (see amountsIn)
    texts.forEach((s) => amountsIn(s).forEach(([v, full]) => { if (!ok(v) && !ok(full) && !counted(v) && !bad.has(v)) bad.set(v, String(s).replace(/\*/g, "").slice(0, 24)); }));
    if (bad.size) err(n, "orphan", `Number${bad.size > 1 ? "s" : ""} ${[...bad.keys()].map((v) => `${fmtV(v)} (in "${bad.get(v)}")`).join(", ")} appear${bad.size > 1 ? "" : "s"} in this scene with no visible origin. A number must be given at the start (list it in GIVEN) or be the result of a calc the viewer has watched.`);
    texts.forEach((s) => numsIn(s).forEach((v) => { if (near(given, v)) seen.add(v); }));
    texts.forEach((s) => amountsIn(s).forEach(([v, full]) => { if (full !== v && ok(full)) seen.add(v); })); // the 5 of "5만원" is on screen now: a calc may take it
    texts.forEach((s) => hundredths(s).forEach((v) => { if (ok(v * 100)) rate(seen, v); }));
    // layout at the end of the scene
    const t1 = t0 + dur - 0.02, boxes: { o: MObj; b: Box; core?: Box }[] = [];
    m.list.forEach((o) => {
      if (!alive(o, t1) || !(SOLID.has(o.type) || o.type === "sign")) return;
      const p = stateOf(o, t1), bx = boxOf(m, o, p, t1);
      if (o.type === "sign" && o.beat === i) { const w = signBlocker(m, p, t1); if (w) warn(n, "apart", `sign "${o.id}" is not drawn: "${w.id}" sits between "${p.between[0]}" and "${p.between[1]}". A sign reads only between two neighbours; for things that are apart, pulse both and say it in the sentence.`); }
      if (!bx) return;
      if (o.beat === i || o.keys.some((k) => k.t >= t0 && k.t < t0 + dur)) {
        if (bx.x0 < ZONE.x0 - 6 || bx.x1 > ZONE.x1 + 6) err(n, "layout", `"${o.id}" runs off the side of the screen (x ${Math.round(bx.x0)}..${Math.round(bx.x1)}; keep within ${ZONE.x0}..${ZONE.x1}).`);
        // text that would shrink too far
        if (o.type === "box" && p.str != null) { const s = Math.floor(((p.w || 240) - 28) / Math.max(1e-6, approxW(p.str, 1))); if (s < 34) err(n, "fit", `The text of box "${o.id}" does not fit its width; shorten it or widen the box.`); }
        if (o.type === "node" && (p.str != null || p.value != null)) { const str = p.value != null ? (p.pre || "") + fmtV(Number(p.value), p.dec) + (p.suf || "") : p.str, r = p.r || 80, hw = nodeHalf(p), s = Math.floor((hw > r ? 2 * hw - r * 0.5 : r * 1.72) / Math.max(1e-6, approxW(str, 1))); if (s < 30) err(n, "fit", `The text of node "${o.id}" is too long even for a widened circle; shorten it (about 9 characters at most) or use a box.`); }
        if (o.type === "text" && approxW(p.str, 34) > 1000) err(n, "fit", `text "${o.id}" is too long for one line.`);
        if (o.type === "scale") [["left", p.left], ["right", p.right]].forEach(([side, str]) => { if (str != null && str !== "" && Math.floor(272 / Math.max(1e-6, approxW(str, 1))) < 38) err(n, "fit", `The name on the ${side} pan of scale "${o.id}" ("${str}") is too long to read on a phone; 8 characters at most, so say the rest in the sentence or in a node beside the scale.`); });
      }
      // a sign sits beside the circle, level with its middle: against a sign a node counts without the caption under it
      const core = o.type === "node" && p.cap ? { x0: (Number(p.x) || 0) - nodeHalf(p), x1: (Number(p.x) || 0) + nodeHalf(p), y0: (Number(p.y) || 0) - (p.r || 80), y1: (Number(p.y) || 0) + (p.r || 80) } : undefined;
      boxes.push({ o, b: bx, core });
    });
    const fr = frameOf(m, i), ids = refsOf(b), full = coreBox(m, i, ids), cb = aboutBox(m, i, ids, b);
    if (fr && !fr.fits && b.ask) warn(n, "crowd", "Much is on screen above the answer buttons; the picture is shown small during the question.");
    else if (cb && !b.ask && !roomy(cb, false, ZLOW)) err(n, "crowd", "What this scene adds is spread too far apart to show in one frame at a readable size. Put the things one scene adds in the same row or in neighbouring rows, and keep the picture within four rows.");
    else if (full && !b.ask && !roomy(full, false, ZMIN)) warn(n, "tall", "This scene works with things that are far apart in a tall picture, so part of what it points at is off screen. Keep the things one scene works with in neighbouring rows.");
    for (let a = 0; a < boxes.length; a++) for (let c = a + 1; c < boxes.length; c++) {
      // (a sign between two things one above the other hangs lower, where the caption is: there the whole thing counts)
      const level = (sg: Box, c: Box) => { const y = (sg.y0 + sg.y1) / 2; return y >= c.y0 && y <= c.y1; };
      const A0 = boxes[a], B0 = boxes[c], A = { o: A0.o, b: B0.o.type === "sign" && A0.core && level(B0.b, A0.core) ? A0.core : A0.b }, B = { o: B0.o, b: A0.o.type === "sign" && B0.core && level(A0.b, B0.core) ? B0.core : B0.b };
      if (A.o.beat !== i && B.o.beat !== i && !A.o.keys.some((k) => k.t >= t0 && k.t < t0 + dur) && !B.o.keys.some((k) => k.t >= t0 && k.t < t0 + dur)) continue; // already reported in an earlier scene
      const ix = Math.min(A.b.x1, B.b.x1) - Math.max(A.b.x0, B.b.x0), iy = Math.min(A.b.y1, B.b.y1) - Math.max(A.b.y0, B.b.y0);
      if (ix <= -16 || iy <= -8) continue; // text that almost touches reads as one lump
      const small = Math.min((A.b.x1 - A.b.x0) * (A.b.y1 - A.b.y0), (B.b.x1 - B.b.x0) * (B.b.y1 - B.b.y0));
      if (((ix + 16) * (iy + 8)) / Math.max(1, small) > 0.06) err(n, "overlap", `"${A.o.id}" and "${B.o.id}" overlap or touch on screen. Put them in different slots (a row holds M, or L R, or A B C), shorten a caption, or delete what is no longer needed.${crampT}`);
    }
    // a tag or a line label that still covers something after the engine took the best place there was
    m.list.forEach((o) => {
      const isTag = o.type === "note", isLab = (o.type === "arrow" || o.type === "line") && !!o.keys[0].p.str;
      if (!(isTag || isLab) || !alive(o, t1)) return;
      const p = stateOf(o, t1), tb = isTag ? noteBox(m, p, t1) : lineLabel(m, p, t1);
      if (!tb) return;
      for (const { o: q, b: qb } of boxes) {
        if ((isTag && q.id === String(p.to)) || q.type === "calc" || (o.beat !== i && q.beat !== i)) continue; // reported in the scene where the later of the two arrives
        const ix = Math.min(tb.x1, qb.x1) - Math.max(tb.x0, qb.x0), iy = Math.min(tb.y1, qb.y1) - Math.max(tb.y0, qb.y0);
        if (ix > 14 && iy > 12 && ix * iy > 700) { COVER(n, "cover", `The ${isTag ? "tag" : "label of the line"} "${o.id}" (${p.str}) has no free place and covers "${q.id}". There is too much in that spot: say it in the caption of the thing instead (set <id> cap="..."), tag a thing that has room beside it, or drop it.`); break; }
      }
    });
    const onScreen = boxes.length;
    if (onScreen > 9) warn(n, "crowd", `${onScreen} objects are on screen at once; delete what is no longer needed (use "clear").`);
  });
  // pillars: a bar with no number never stands, and bars of one row stand on one floor tile, so a thing seated between them sits on that floor
  const bars = m.list.filter((o) => o.type === "bar"), seat = (o: MObj) => o.keys[0].p, both = (a: MObj, b: MObj) => a.tAdd < b.tDel && b.tAdd < a.tDel;
  bars.forEach((o) => { if (o.keys.every((k) => k.p.value == null)) err(o.beat + 1, "bar", `bar "${o.id}" never gets a number, so no pillar stands. Give it its amount, or fill it in a later scene ("set ${o.id} 10원"); an amount nobody knows yet is a node: node ${o.id} "?" c=yellow.`); });
  m.list.forEach((o) => {
    if (!PLACED.has(o.type) || o.type === "bar") return;
    const mates = bars.filter((b) => Math.abs(Number(seat(b).y) - Number(seat(o).y)) < 2 && both(b, o)), xs = mates.map((b) => Number(seat(b).x)), x = Number(seat(o).x);
    if (mates.length > 1 && x > Math.min(...xs) && x < Math.max(...xs)) err(Math.max(o.beat, ...mates.map((b) => b.beat)) + 1, "floor", `"${o.id}" sits in the row of the bars ${mates.map((b) => b.id).join(", ")}, between them, so it stands on their floor. Bars of one row share one floor: give "${o.id}" a row of its own in GRID and keep the bars side by side.`);
  });
  // plan coverage
  const steps = (plan.steps || []).length;
  if (steps) {
    const used = new Set(m.beats.map((x) => x.b.step).filter((x) => x != null));
    for (let s = 1; s <= steps; s++) if (!used.has(s)) warn(0, "plan", `Plan step ${s} has no scene (set "step" on the scene that shows it).`);
  }
  // v2 (FILM_V2): plot kits, formulas, the opener and the study section. A script without any of them is checked exactly as before.
  // a v2 brief (opt.v2) runs them too: a short whose study section is missing or cut off must not slip past as a v1 script
  if (isV2(script) || opt.v2) out.push(...lintV2(script, m, opt.v2 || {}), ...lintStudy(script, opt.v2 || {}));
  return out;
}

// ---------- v2 checks (design-final §1.3, §1.4, §1.5, §3.2) ----------
/** What the brief and the series ledger tell the v2 checks: the short's kit (pic=) and figure page (fig=), the SYMBOL names, the FORMULA
 *  right-hand sides by their symbol, symbols defined by others (H = h*C), and the misconception ids of the MIS bank. All optional. */
export interface V2Ctx {
  pic?: string; fig?: string; symbols?: string[]; formulas?: Record<string, string>; defs?: Record<string, string>; mis?: string[];
  /** v2 brief: this short must have its "=== STUDY" section (set for every short written from a ledger) */
  study?: boolean;
  /** the FORMULA lines this short covers (lhs and the symbols of the expression): each needs EXPLAIN with a legend and a derivation, and a computed question */
  teach?: { item: string; lhs: string; syms: string[] }[];
  /** ERRATA on the pages this short covers: a quiz may not mark the slide's wrong reading as correct */
  errata?: { slide: string; fix: string }[];
  /** the ITEM lines this short covers (kind, vital, the material's text): definitions on screen, the material's hedges, terms the quizzes use */
  items?: { id: string; kind: string; vital: boolean; text: string }[];
  /** numbers the covered ledger lines and the BASE give (a pfn constant that is none of these and not in GIVEN is a fitted, invented one) */
  nums?: number[];
}
export const PLOT_KITS = new Set(["saw", "curve", "step", "payoff"]);
const GEN_LINES = new Set(["pfn", "psum", "psaw", "pstep"]);
/** Does this script use anything of v2? Only then do the v2 checks run, so the built series keep their lint exactly. */
export function isV2(script: Script): boolean {
  if (!script) return false;
  if (script.explain || script.probs || script.open || script.mis || (script.quiz || []).some((q) => q.kind != null || q.ref != null || q.mis != null)) return true;
  return (script.beats || []).some((b) => !!b && (b.ref != null || (b.do || []).some((a) => !!a && (a.type === "eq" || a.type === "page" || a.textbook === true || a.flat === true || a.src != null || (Array.isArray(a.lines) && a.lines.some((l: Props) => l && l.gen))))));
}
const decOf = (s: unknown) => { const m = /\.(\d+)\s*$/.exec(String(s ?? "").replace(/[^\d.]+$/, "")); return m ? m[1].length : 0; };
/** Two numbers agree "within the source's rounding": the one written with fewer decimals sets how close they must be. */
const agrees = (shown: number, exact: number, text?: unknown) => Math.abs(shown - exact) <= Math.max(0.6 * Math.pow(10, -decOf(text ?? shown)), Math.abs(exact) * 1e-9);
const beatAtT = (m: Model, t: number) => { let i = 0; m.beats.forEach((b) => { if (t >= b.t0 - 1e-6) i = b.i; }); return i + 1; };
const isLiteral = (s: string) => /^\s*-?[\d,]*\.?\d+\s*$/.test(s);
function lintV2(script: Script, m: Model, ctx: V2Ctx): Issue[] {
  const out: Issue[] = [], err = (beat: number, code: string, msg: string) => out.push({ level: "error", beat, code, msg }), warn = (beat: number, code: string, msg: string) => out.push({ level: "warn", beat, code, msg });
  const mins: { x: number; y: number; str: string; n: number }[] = [];
  let genLines = 0;
  // plots: what the code computed must be on the plot
  m.list.filter((o) => o.type === "plot").forEach((o) => {
    const p0 = o.keys[0].p, seenL = new Set<string>(), seenM = new Set<string>();
    if (!p0.xl || !p0.yl) warn(o.beat + 1, "axes", `plot "${o.id}" needs both axis names (xl="…" yl="…").`);
    o.keys.forEach((k) => {
      const p = k.p, n = beatAtT(m, k.t), xr = Array.isArray(p.xr) ? p.xr : [0, 1], yr = Array.isArray(p.yr) ? p.yr : [0, 1];
      const inX = (x: number) => x >= Math.min(xr[0], xr[1]) - 1e-9 && x <= Math.max(xr[0], xr[1]) + 1e-9, inY = (y: number) => y >= Math.min(yr[0], yr[1]) - 1e-9 && y <= Math.max(yr[0], yr[1]) + 1e-9;
      (Array.isArray(p.lines) ? p.lines : []).forEach((L: Props) => {
        if (!L || seenL.has(JSON.stringify([L.id, L.fx, L.src]))) return;
        seenL.add(JSON.stringify([L.id, L.fx, L.src]));
        if (GEN_LINES.has(String(L.gen))) genLines++;
        if ((L.gen === "pfn" || L.gen === "psum") && typeof L.inside === "number" && L.inside < 0.6) err(n, "fit", `Line "${L.id}" of plot "${o.id}" (${L.fx}) is inside the axes for only ${Math.round(L.inside * 100)}% of its width: choose xr/yr so that at least 60% of the curve shows (or give it range=).`);
      });
      const saws = (Array.isArray(p.lines) ? p.lines : []).filter((L: Props) => L && L.saw && L.saw.P != null);
      (Array.isArray(p.marks) ? p.marks : []).forEach((M: Props) => {
        if (!M || seenM.has(JSON.stringify(M))) return;
        seenM.add(JSON.stringify(M));
        if (M.min) mins.push({ x: Number(M.x), y: Number(M.y), str: String(M.str || ""), n });
        saws.forEach((L: Props) => {
          if (M.y == null || M.min) return;
          const y = Number(M.y), peak = L.saw.peak, half = peak / 2, Q = Number(L.saw.Q), label = String(M.str || "");
          // 가장 흔한 함정: EPQ의 평균재고를 Q/2로 둔다 (참은 최고 재고의 절반 Q(1−D/P)/2)
          const avgLabel = /평균|avg|average|Q\s*\/\s*2/i.test(label);
          if (avgLabel || (Number.isFinite(Q) && Math.abs(y - Q / 2) <= 0.02 * Q && !agrees(y, half, M.y))) {
            if (!agrees(y, half, M.y)) err(n, "saw", `The mark at y=${M.y}${label ? ` "${label}"` : ""} on plot "${o.id}" is not the EPQ average: with production the average inventory is half the peak, Q(1−D/P)/2 = ${fmtV(+half.toPrecision(6))}, not Q/2.`);
            return;
          }
          if (Math.abs(y - peak) <= 0.15 * peak && !agrees(y, peak, M.y)) err(n, "saw", `The mark at y=${M.y} on plot "${o.id}" must show the EPQ peak Q(1−D/P) = ${fmtV(+peak.toPrecision(6))}.`);
        });
        if ((M.x != null && !inX(Number(M.x))) || (M.min && M.y != null && !inY(Number(M.y)))) err(n, "fit", `${M.min ? "The lowest point" : "The mark"} ${M.str ? `"${M.str}" ` : ""}of plot "${o.id}" lies outside its axes (x ${fmtV(Number(M.x))}${M.min ? `, y ${fmtV(Number(M.y))}` : ""}). Widen xr/yr.`);
        else if (M.y != null && !M.min && !inY(Number(M.y))) err(n, "fit", `The mark y=${M.y} of plot "${o.id}" lies outside its y range.`);
      });
    });
  });
  m.list.filter((o) => o.type === "dot").forEach((o) => {
    const po = m.objs.get(String(o.keys[0].p.plot));
    if (!po) return;
    o.keys.forEach((k) => {
      const pp = stateOf(po, k.t + 0.6), xr = Array.isArray(pp.xr) ? pp.xr : [0, 1];
      [k.p.px, k.p.px2].forEach((x) => { if (typeof x === "number" && (x < Math.min(xr[0], xr[1]) - 1e-9 || x > Math.max(xr[0], xr[1]) + 1e-9)) err(beatAtT(m, k.t), "fit", `dot "${o.id}" at x=${x} lies outside plot "${po.id}".`); });
    });
  });
  // numbers shown elsewhere that name the lowest point must agree with it
  const shown: { v: number; text: string; n: number; what: string }[] = [];
  m.list.forEach((o) => {
    if (o.type === "calc") { const ts = normTerms(o.keys[0].p), eq = ts.findIndex((x) => x.text === "=" || x.text === "≈"); if (eq >= 0) ts.slice(eq + 1).forEach((x) => { if (x.kind === "num") shown.push({ v: Math.abs(x.v as number), text: x.text, n: o.beat + 1, what: `calc "${o.id}"` }); }); }
    if (o.type === "num") o.keys.forEach((k) => { if (k.p.value != null) shown.push({ v: Math.abs(Number(k.p.value)), text: fmtV(Number(k.p.value), k.p.dec), n: beatAtT(m, k.t), what: `num "${o.id}"` }); });
    if (o.type === "eq") o.keys.forEach((k) => { for (const key of ["res", "step"]) { const v = k.p[key]; if (v != null && isLiteral(String(v))) shown.push({ v: Math.abs(parseFloat(String(v).replace(/,/g, ""))), text: String(v), n: beatAtT(m, k.t), what: `eq "${o.id}"` }); } });
  });
  mins.forEach((mn) => shown.forEach((s) => {
    for (const exact of [mn.x, mn.y]) if (Math.abs(s.v - exact) <= Math.abs(exact) * 0.02 && !agrees(s.v, exact, s.text)) err(s.n, "num", `${s.what} shows ${s.text}, but the lowest point ${mn.str ? `"${mn.str}" ` : ""}of the plot is ${fmtV(+exact.toPrecision(7))}. Use the value the plot computes (rounded as the source rounds it).`);
  }));
  // a step kit draws each price's total only where that price is paid (range=): over the whole axis, pmin lands on a quantity the price does not allow
  if (ctx.pic === "step") m.list.filter((o) => o.type === "plot").forEach((o) => {
    const free = new Set<string>();
    o.keys.forEach((k) => (Array.isArray(k.p.lines) ? k.p.lines : []).forEach((L: Props) => { if (L && L.gen === "pfn" && !L.range) free.add(String(L.id)); }));
    if (free.size >= 2) err(o.beat + 1, "step", `Plot "${o.id}" draws ${[...free].join(", ")} over the whole x axis. In a step short each piece is drawn only over its bracket (pfn … range=0..4999), so pmin cannot pick a quantity that price does not allow.`);
  });
  // a constant inside a plot function comes from the material (GIVEN, the covered ITEM/EX lines, the BASE), not from fitting a curve
  // through a point; a curve with no source function is a schematic labelled "개형". The same holds for a hand-typed polyline's corners
  if (ctx.study) {
    const own = new Set<number>([0, 1, 2, ...(ctx.nums || []), ...((script.plan && script.plan.given) || []).map((g) => Number(g.v)).filter((v) => isFinite(v))].map((v) => Math.abs(v)));
    const known = (v: number) => [...own].some((g) => Math.abs(g - v) <= Math.max(1e-9, 1e-6 * g));
    const told = new Set<string>();
    m.list.filter((o) => o.type === "plot").forEach((o) => o.keys.forEach((k) => (Array.isArray(k.p.lines) ? k.p.lines : []).forEach((L: Props) => {
      if (!L || told.has(String(L.id)) || /개형|schematic/i.test(String(L.str || "") + String(k.p.note || ""))) return;
      let bad: number[] = [];
      if (L.gen === "pfn" && typeof L.fx === "string") bad = (L.fx.replace(/\^\s*\(?[\d.]+\)?/g, "").match(/\d+(?:\.\d+)?/g) || []).map(Number).filter((v) => !known(v));
      else if (!L.gen && Array.isArray(L.pts) && L.pts.length > 2) bad = L.pts.slice(1, -1).map((q: number[]) => Math.abs(Number(q[0]))).filter((v: number) => !known(v));
      if (!bad.length) return;
      told.add(String(L.id));
      warn(beatAtT(m, k.t), "fn-num", `Line "${L.id}" of plot "${o.id}" uses ${[...new Set(bad)].map((v) => fmtV(v)).join(", ")}, which neither GIVEN nor the material gives. Build the function from the material's numbers; a curve the material only sketches is drawn as a schematic labelled "개형", and no answer is read off it.`);
    })));
  }
  if (ctx.pic && PLOT_KITS.has(ctx.pic) && !genLines) err(0, "kit", `This short's picture is "${ctx.pic}": draw it with a plot and at least one pfn, psaw or pstep line.`);
  if (ctx.fig && ctx.pic !== "chart" && m.list.some((o) => o.type === "bar")) err(0, "fig", `This short redraws the figure on ${ctx.fig}: draw it as the figure is drawn (a plot), not with bars.`);
  // formulas
  m.list.filter((o) => o.type === "eq").forEach((o) => {
    const f = String(o.keys[0].p.str || ""), n0 = o.beat + 1;
    if (!/[=≈]/.test(f)) warn(n0, "eq", `eq "${o.id}" has no "=": write the formula with its left side ("Q^* = …").`);
    if (ctx.symbols && ctx.symbols.length) unknownEqSymbols(f, ctx.symbols).forEach((sy) => err(n0, "sym", `eq "${o.id}" uses the symbol ${sy}, which is not in the series' SYMBOL list (a word such as Payoff or tv is a symbol too: add it to SYMBOL with its meaning).`));
    const sides = eqSides(f);
    let vals: Record<string, number> = dict(), prev: number | null = null, prevText = "";
    o.keys.forEach((k, j) => {
      const p = k.p, n = beatAtT(m, k.t), before = j ? o.keys[j - 1].p : null;
      if (p.sub != null && (!before || before.sub !== p.sub)) {
        vals = dict();
        String(p.sub).split(/[,;]\s*/).forEach((b) => { const q2 = b.indexOf("="); if (q2 > 0) { const v = tryEval(b.slice(q2 + 1).replace(/,/g, "")); if (v != null) vals[b.slice(0, q2).trim().replace(/_\{([^}]*)\}/, "_$1")] = v; } });
        prev = tryEval(sides.rhs, vals); prevText = sides.rhs;
      }
      if (p.step != null && (!before || before.step !== p.step)) {
        const v = tryEval(String(p.step).replace(/(\d),(\d{3})/g, "$1$2"), vals);
        if (v == null) warn(n, "num", `eq "${o.id}": the step "${p.step}" could not be evaluated; write it with numbers and + - * / ^ sqrt.`);
        else if (prev != null && !(isLiteral(String(p.step)) ? agrees(v, prev, p.step) : Math.abs(v - prev) <= Math.max(1e-6 * Math.abs(prev), 1e-9))) err(n, "num", `eq "${o.id}": the step "${p.step}" is ${fmtV(+v.toPrecision(7))}, but the line before ("${prevText}") is ${fmtV(+prev.toPrecision(7))}.`);
        if (v != null) { prev = v; prevText = String(p.step); }
      }
      if (p.res != null && (!before || before.res !== p.res) && prev != null) { const v = Number(String(p.res).replace(/,/g, "")); if (isFinite(v) && !agrees(v, prev, p.res)) err(n, "num", `eq "${o.id}": res=${p.res} is not ${fmtV(+prev.toPrecision(7))} rounded.`); }
    });
    // the formula must be the source's formula
    const lhs = sides.lhs.trim(), src = ctx.formulas && lhs ? ctx.formulas[lhs] : undefined;
    if (src) {
      const sub = (e: string) => { let r = e; for (let it = 0; it < 3; it++) r = r.replace(/[A-Za-z_]\w*/g, (w) => (ctx.defs && ctx.defs[w] && !FN_NAMES.has(w) ? `(${ctx.defs[w]})` : w)); return r; };
      const a = sub(sides.rhs), b = sub(src), names = Array.from(new Set((a + " " + b).match(/[A-Za-z_]\w*/g) || [])).filter((w) => !FN_NAMES.has(w));
      let same = true, tried = 0;
      for (let r = 0; r < 5; r++) { const sc: Record<string, number> = dict(); names.forEach((w, k) => { sc[w] = 0.5 + ((Math.sin(r * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1 * 9; }); const va = tryEval(a, sc), vb = tryEval(b, sc); if (va == null || vb == null) continue; tried++; if (Math.abs(va - vb) > 1e-6 * Math.max(1, Math.abs(vb))) same = false; }
      if (!tried) warn(n0, "src-eq", `eq "${o.id}" could not be compared with the source's formula for ${lhs} (${src}).`);
      else if (!same) err(n0, "src-eq", `eq "${o.id}" does not agree with the source's formula ${lhs} = ${src}. Write the source's formula (a rearranged line names a different left side).`);
    }
  });
  // the opener lands on a thing of scene 1
  if (script.open && script.open.to) {
    const first = (script.beats[0] && script.beats[0].do) || [];
    if (!first.some((a) => a && String(a.id) === String(script.open!.to) && !!a.type)) err(1, "open-to", `OPEN to=${script.open.to}: the opener lands on that object, so scene 1 must add it. Otherwise the opener is only a short "이 쪽" card.`);
  }
  // a scene that computes should say where in the source it comes from
  script.beats.forEach((b, i) => {
    if (b.ref) return;
    const acts = b.do || [];
    if (acts.some((a) => a && (a.type === "calc" || a.type === "eq" || (typeof a.src === "string" && /^\s*pmin\b/.test(a.src))))) warn(i + 1, "ref", `Scene ${i + 1} computes something: give its header the source spot ("#${i + 1} ref=p.16 | …").`);
  });
  return out;
}
const FN_NAMES = new Set(["sqrt", "ln", "log", "exp", "abs", "min", "max", "if", "clamp", "argmin", "N", "pi"]);
/** The symbols of an eq formula that the series' SYMBOL list does not name. One rule for the writer lint ("sym") and the coverage check (C7):
 *  a symbol is listed as itself (Q_i or Q_{i}), as a family (C_{i} covers C_1, C_2), or with the optimum mark (Q^* is Q); x is the plot variable. */
export function unknownEqSymbols(f: string, symbols: string[]): string[] {
  const norm = (x: string) => x.replace(/_\{([^}]*)\}/, "_$1").replace(/\^\*$/, "");
  const known = new Set(symbols.map(norm)), fam = new Set(symbols.filter((x) => /_\{?[a-z]\}?$/.test(x)).map((x) => x.replace(/_.*$/, "")));
  return eqSymbols(f).filter((sy) => { const k = norm(sy); return k !== "x" && !FN_NAMES.has(k) && k !== "sum" && !known.has(k) && !fam.has(k.replace(/_.*$/, "")); });
}
/** The tolerance of a typed answer, from the source's rounding: whole units ±1, two decimals ±0.005. */
export function defaultTol(v: number, ans?: string): number {
  if (ans != null && isLiteral(ans)) { const d = decOf(ans); return d ? 0.5 * Math.pow(10, -d) : 1; }
  const a = Math.abs(v);
  return a >= 100 ? 1 : a >= 1 ? 0.005 : 0.0005;
}
/** Checks of the study section: answers that evaluate, tolerances that cannot accept a neighbouring number, problems that run in order. */
export function lintStudy(script: Script, ctx: V2Ctx = {}): Issue[] {
  const out: Issue[] = [], err = (code: string, msg: string) => out.push({ level: "error", beat: 0, code, msg }), warn = (code: string, msg: string) => out.push({ level: "warn", beat: 0, code, msg });
  const bank = new Set<string>([...(ctx.mis || []), ...(script.mis || []).map((x) => x.id)]), checkMis = (id: string | null | undefined, where: string) => { if (id && bank.size && !bank.has(id)) err("mis", `${where} names the misconception ${id}, which is not in the MIS bank.`); };
  (script.quiz || []).forEach((q, i) => {
    const where = `QUIZ ${i + 1} ("${String(q.q).slice(0, 24)}")`;
    if (q.exam) { if (Array.from(q.q).length > 120) err("exam", `${where}: an exam-style question has 120 characters at most.`); q.choices.forEach((c) => { if (Array.from(c).length > 40) err("exam", `${where}: the choice "${c.slice(0, 20)}…" is longer than 40 characters.`); }); }
    (q.mis || []).forEach((id) => checkMis(id, where));
    if (q.kind === "num") {
      const v = q.ans ? tryEval(q.ans) : null;
      if (v == null) { err("quiz", `${where}: ans=${q.ans} does not evaluate to a finite number.`); return; }
      const tol = q.tol ?? defaultTol(v, q.ans), others = quantitiesIn(q.q).concat((q.wrong || []).map((w) => w.v)).filter((x) => Math.abs(x - v) > 1e-9);
      const gap = Math.min(...others.map((x) => Math.abs(x - v)));
      if (isFinite(gap) && tol >= gap / 2) err("tol", `${where}: tol=${tol} would accept ${fmtV(+others.find((x) => Math.abs(x - v) === gap)!.toPrecision(7))}; keep tol under half the gap (${fmtV(+(gap / 2).toPrecision(4))}).`);
      (q.wrong || []).forEach((w) => { if (Math.abs(w.v - v) < 2 * tol) err("tol", `${where}: the slip value ${fmtV(w.v)} is within 2·tol of the answer ${fmtV(+v.toPrecision(7))}.`); checkMis(w.mis, where); });
      if (/%|퍼센트/.test(q.q) && !q.unit && q.unitKind !== "fraction" && q.unitKind !== "pct") err("unit", `${where}: a percent answer must say unit=% or unitKind=fraction.`);
    } else if (q.kind === "recall") {
      if (!q.rubric || q.rubric.length < 2 || q.rubric.length > 4) warn("quiz", `${where}: a recall question checks 2 to 4 rubric points.`);
    } else if (!q.kind || q.kind === "mcq") {
      if (q.choices.length < 2 || q.choices.length > 5) err("quiz", `${where}: 2 to 5 choices.`);
    }
  });
  (script.probs || []).forEach((p) => {
    const where = `PROB ${p.id}`, run = (bind: Record<string, number>) => {
      const sc: Record<string, number> = Object.assign(dict<number>(), bind), vals: (number | null)[] = [];
      p.steps.forEach((s) => { const v = tryEval(s.kind === "num" ? s.expr : s.answerExpr, sc); vals.push(v); if (v != null) sc[s.label] = v; });
      return vals;
    };
    if (!p.steps.length) { err("prob", `${where} has no PSTEP or PICK lines.`); return; }
    const vals = run(p.vars);
    p.steps.forEach((s, k) => {
      const v = vals[k];
      checkMis(s.mis, `${where} ${s.label}`);
      if (v == null) { err("prob", `${where}: step ${s.label} = ${s.kind === "num" ? s.expr : s.answerExpr} does not evaluate (the steps run in order over the problem's values and the earlier labels).`); return; }
      if (s.kind === "pick") { if (!(Number.isInteger(v) && v >= 0 && v < s.options.length)) err("prob", `${where}: PICK ${s.label} gives ${v}, which is no option (0 to ${s.options.length - 1}).`); return; }
      const tol = s.tol ?? defaultTol(v), others = p.steps.map((x, j) => (x.kind === "num" && j !== k ? vals[j] : null)).filter((x): x is number => x != null && Math.abs(x - v) > 1e-9);
      const gap = Math.min(...others.map((x) => Math.abs(x - v)));
      if (isFinite(gap) && tol >= gap / 2) err("tol", `${where}: tol ${tol} of ${s.label} (${fmtV(+v.toPrecision(7))}) would accept a neighbouring step's value; keep it under ${fmtV(+(gap / 2).toPrecision(4))}.`);
    });
    // a procedure over brackets (labels ending _0, _1 …): a pick in every bracket and a final argmin pick
    const brackets = new Set(p.steps.filter((s) => s.kind === "num").map((s) => (/_(\d+)$/.exec(s.label) || [])[1]).filter((x): x is string => !!x));
    if (brackets.size >= 2) {
      brackets.forEach((b) => { if (!p.steps.some((s) => s.kind === "pick" && new RegExp(`_${b}$`).test(s.label))) err("prob", `${where}: bracket ${b} has no PICK step (which case applies).`); });
      const last = p.steps[p.steps.length - 1];
      if (!(last.kind === "pick" && /argmin\s*\(/.test(last.answerExpr))) err("prob", `${where}: end with a PICK whose answer is argmin(…) over the brackets.`);
    }
    p.variants.forEach((vb, j) => {
      const again = run(Object.assign({}, p.vars, vb));
      if (again.some((v) => v == null)) err("prob", `${where}: variant ${j + 1} makes a step impossible to evaluate.`);
      else if (p.steps.some((s, k) => s.kind === "pick" && again[k] !== vals[k])) warn("variant", `${where}: variant ${j + 1} changes a PICK outcome; it is shown as "다른 경우 연습".`);
    });
  });
  const e = script.explain;
  if (ctx.study && !e && !(script.quiz || []).length && !(script.probs || []).length) err("study", `The study section is missing: write "=== STUDY" after the scenes, with EXPLAIN, the questions and the problem.`);
  if (ctx.study) {
    // the path a beginner walks (STEP lines) and a question that asks for the reason in words
    const steps = ((script.plan && script.plan.steps) || []).filter((x) => x && (x.q || x.idea)).length;
    if (steps < 3) err("path", `Write the path first: 5 to 8 STEP lines ("STEP n question => what the screen shows"); this short has ${steps}.`);
    else if (steps < 5) warn("path", `Only ${steps} STEP lines; 5 to 8 keep a beginner with you.`);
    const qz = script.quiz || [];
    if (qz.length && !qz.some((q) => q.kind === "recall")) err("recall", `Add a QUIZ | kind=recall question: the student explains the idea's reason in a sentence or two (rubric= 2 to 4 points).`);
  }
  // a covered FORMULA: explained (legend, at least two derive steps, an example) and practised with a computed question or a PROB
  if (ctx.teach && ctx.teach.length) {
    const what = ctx.teach.map((f) => f.lhs || f.item).join(", ");
    if (!e) err("teach", `This short covers the formula ${what}: write EXPLAIN core=, legend=, derive= (two steps or more) and example=.`);
    else {
      // a derive step works something out: a symbol, a number or an operator. "외워 두세요" or "교재에 나와 있어요" explains nothing
      const empty = (d: string) => /외우|외워|암기|교재에\s*(?:나와|있)|공식을\s*쓰|memori[sz]e/i.test(d) || !/[A-Za-z0-9=+×÷−\-/√·²]/.test(d);
      const real = Array.from(new Set(e.derive.map((d) => d.replace(/\s+/g, " ").trim()))).filter((d) => !empty(d));
      if (real.length < 2) err("teach", `EXPLAIN for ${what} needs at least two derive= steps that show where the formula comes from (each with its symbols or numbers; "외워 두세요" is not a step)${e.derive.length > real.length ? `: ${e.derive.length - real.length} of yours say${e.derive.length - real.length > 1 ? "" : "s"} nothing` : ""}.`);
      else if (!/\d/.test(e.derive[e.derive.length - 1])) warn("teach", `The last EXPLAIN derive= step for ${what} should put in the material's numbers.`);
      const legend = new Set(e.legend.map((x) => x.sym.replace(/[{}]/g, "")));
      const miss = [...new Set(ctx.teach.flatMap((f) => f.syms))].filter((sy) => !legend.has(sy.replace(/[{}]/g, "")) && !legend.has(sy.replace(/_.*$/, "")));
      if (miss.length) err("teach", `EXPLAIN legend= lacks ${miss.join(", ")} (every symbol of ${what} with its meaning and unit).`);
      if (!e.example) warn("teach", `EXPLAIN for ${what} has no example= (one worked line with the material's numbers).`);
    }
    if (!(script.quiz || []).some((q) => q.kind === "num") && !(script.probs || []).length) err("teach", `This short covers the formula ${what}: add a computed question (QUIZ kind=num) or a PROB.`);
  }
  // ERRATA: the slide's wrong reading is never the right answer
  if (ctx.errata && ctx.errata.length) {
    // compared without spaces, quotes, brackets and marks (최적 주문 "주기" n* = 최적 주문 주기); a choice that is the slide's wording, or holds it,
    // or is held by it (4 characters or more), and is not the correct reading, repeats the error
    const norm = (x: string) => String(x || "").normalize("NFKC").replace(/\s+/g, "").replace(/[“”"'‘’「」『』()[\]{}<>.,·:;!?*^_~`]/g, "").toLowerCase();
    const isSlide = (choice: string, x: { slide: string; fix: string }) => {
      const c = norm(choice), sl = norm(x.slide), fx = norm(x.fix);
      if (!c || !sl || sl === fx || c === fx || (fx && (fx.includes(c) || c.includes(fx)))) return false;
      return c === sl || (Array.from(c).length >= 4 && sl.includes(c)) || (Array.from(sl).length >= 4 && c.includes(sl));
    };
    (script.quiz || []).forEach((q, i) => {
      const right = q.choices && q.choices.length && q.answer != null ? q.choices[q.answer] : "";
      if (!right) return;
      ctx.errata!.forEach((x) => { if (isSlide(right, x)) err("errata", `QUIZ ${i + 1} marks "${right}" correct, but that is the slide's error ("${x.slide}"); the correct reading is "${x.fix}".`); });
    });
    (script.probs || []).forEach((p) => p.steps.forEach((st) => {
      if (st.kind !== "pick") return;
      ctx.errata!.forEach((x) => { const hit = st.options.findIndex((o) => isSlide(o, x)); if (hit >= 0 && /^\s*\d+\s*$/.test(st.answerExpr) && +st.answerExpr === hit) err("errata", `PROB ${p.id} ${st.label} picks "${st.options[hit]}", the slide's error; the correct reading is "${x.fix}".`); });
    }));
  }
  if (e) {
    e.traps.forEach((t) => { const id = (/^(M[-\w]+)/.exec(t.trim()) || [])[1]; if (id) checkMis(id, "EXPLAIN trap"); });
    if (ctx.symbols && ctx.symbols.length) {
      const known = new Set(ctx.symbols.map((x) => x.replace(/_\{?([^}]*)\}?$/, ""))), seenS = new Set<string>();
      e.derive.forEach((d) => (d.match(/(?<![A-Za-z가-힣])[A-Z](?![A-Za-z])/g) || []).forEach((sy) => { if (!known.has(sy) && !seenS.has(sy)) { seenS.add(sy); err("sym", `EXPLAIN derive uses the symbol ${sy}, which is not in the series' SYMBOL list.`); } }));
    }
  }
  return out.concat(lintTeach(script, ctx));
}

// ---------- v2: what the student needs to pass (dry runs on 인적자원관리 and 파생상품) ----------
/** words a definition, a quiz or a misconception is compared by: letters and digits, two or more, a Korean word by its stem (particle dropped) */
const STOP_W = new Set(["the", "and", "of", "to", "in", "for", "an", "is", "are", "be", "or", "by", "with", "on", "at", "as", "it", "its", "that", "this", "if", "when", "then", "그리고", "그래서", "하지만", "그런데", "있다", "없다", "된다", "한다", "이다", "하는", "되는", "있는", "것이", "것은", "것을", "경우", "때문", "때문에", "다른", "같은", "이런", "그런", "이것", "그것"]);
const teachWords = (s: unknown): string[] => (String(s ?? "").normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*/gu) || []).filter((w) => Array.from(w).length >= 2 && !STOP_W.has(w) && !/^\d+$/.test(w));
const stemOf = (w: string): string => (/^[가-힣]/.test(w) ? Array.from(w).slice(0, 2).join("") : w); // 승진하는, 승진은 → 승진
/** everything the viewer reads in the film: captions, tags, labels, table cells, the ask, hook, card and end line */
export function screenText(script: Script): string {
  const out: string[] = [];
  const walk = (v: unknown): void => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.entries(v as Props).forEach(([k, x]) => { if (k !== "id" && k !== "type" && k !== "ref" && k !== "fx" && k !== "pts") walk(x); });
  };
  (script.beats || []).forEach((b) => { if (!b) return; if (b.say) out.push(b.say); walk(b.do); if (b.ask) { out.push(b.ask.q || "", ...b.ask.choices, b.ask.why || ""); } });
  out.push(...(script.hook || []), ...(script.card || []), script.takeaway || "");
  return out.join("\n").replace(/\*/g, "").normalize("NFKC").toLowerCase();
}
const explainText = (e?: Explain): string => !e ? "" : [e.core, ...e.legend.map((g) => `${g.sym} ${g.name}`), ...e.derive, ...(e.table ? [e.table.head.join(" "), ...e.table.rows.map((r) => r.join(" "))] : []), e.example || "", ...e.why].join("\n");
const HEDGE = /수\s*(?:도\s*)?있|\bmay\b|\bmight\b|\bcan\b|\bcould\b|가능성|경향이|흔히|대체로|일\s*수/i;
const ABSOLUTE = /아예|언제나|항상|반드시|무조건|결코|절대(?!값|가치|적|오차)|(?<![가-힣])늘(?=\s)|\balways\b|\bnever\b/i;
const misBody = (x: Mis) => [x.text, x.whyWrong, x.fix, x.counter || ""].join(" ");
/** The checks behind the dry-run judges' findings: a definition's own clause on screen, every wrong choice with its own reason, the material's
 *  hedges kept, quiz terms that the short teaches, and slip values explained with the question's numbers. */
export function lintTeach(script: Script, ctx: V2Ctx = {}): Issue[] {
  const out: Issue[] = [], err = (code: string, msg: string) => out.push({ level: "error", beat: 0, code, msg }), warn = (code: string, msg: string) => out.push({ level: "warn", beat: 0, code, msg });
  const screen = screenText(script), study = explainText(script.explain).normalize("NFKC").toLowerCase(), terms = ((script.plan && script.plan.terms) || []).map((t) => `${t.t} ${t.plain || ""}`).join("\n").toLowerCase();
  const items = ctx.items || [];
  // a definition is taught in the material's own words on screen; a metaphor may follow it but never replaces it
  items.filter((it) => it.vital && it.kind === "def").forEach((it) => {
    const body0 = it.text.split(/\s*(?:예:|예\)|예를 들어|e\.g\.|\(예)/)[0], colon = body0.search(/[:：]/);
    const head = colon > 0 && colon < 60 ? body0.slice(0, colon) : "", body = colon > 0 && colon < 60 ? body0.slice(colon + 1) : body0;
    const headW = new Set(teachWords(head).map(stemOf)), want = [...new Set(teachWords(body).map(stemOf))].filter((w) => !headW.has(w));
    if (want.length < 3) return;
    const got = want.filter((w) => screen.includes(w));
    if (got.length / want.length < 0.3) {
      const miss = want.filter((w) => !screen.includes(w)).slice(0, 6).join(", ");
      (ctx.study ? err : warn)("define", `${it.id} is a definition the exam asks word for word, but the screen shows only ${got.length} of its ${want.length} key words (missing: ${miss}). Put its defining clause on screen in the material's terms (a caption or a note); a metaphor may follow it, never replace it.`);
    }
  });
  // the material's hedges ("may", "~할 수 있다") are kept: no 아예, 항상, 늘 where the material says "can"
  if (items.some((it) => HEDGE.test(it.text))) {
    const plan = script.plan || {}, hits: string[] = [];
    const look = (where: string, s?: string) => { const t = String(s || "").replace(/\*/g, ""); if (t && ABSOLUTE.test(t) && !HEDGE.test(t)) hits.push(`${where} "${t.slice(0, 30)}"`); };
    look("GOAL", plan.goal);
    (plan.steps || []).forEach((st, i) => look(`STEP ${i + 1}`, `${st.q || ""} ${st.idea || ""}`));
    (script.beats || []).forEach((b, i) => { if (!b) return; look(`scene ${i + 1}`, b.say); if (b.ask) look(`the ask's answer`, b.ask.choices[b.ask.answer]); });
    (script.quiz || []).forEach((q, i) => { if ((!q.kind || q.kind === "mcq") && q.choices[q.answer]) look(`QUIZ ${i + 1}'s answer`, q.choices[q.answer]); });
    look("END", script.takeaway);
    if (hits.length) warn("hedge", `The material says this can happen ("~할 수 있다", may), but ${hits.slice(0, 3).join("; ")} state${hits.length > 1 ? "" : "s"} it as certain. Keep the material's modality; write 아예, 항상, 늘, 반드시 only when the material does.`);
  }
  // wrong choices: each one tagged with the misconception that produces it, explained in that MIS line
  const mine = new Map((script.mis || []).map((x) => [x.id, x] as [string, Mis]));
  (script.quiz || []).forEach((q, i) => {
    const where = `QUIZ ${i + 1} ("${String(q.q).slice(0, 24)}")`;
    if (!q.kind || q.kind === "mcq") {
      const tags = q.choices.map((_, k) => (q.mis && q.mis[k]) || null), wrong = q.choices.map((c, k) => ({ c, k, id: tags[k] })).filter((x) => x.k !== q.answer);
      const bare = wrong.filter((x) => !x.id);
      if (bare.length && (q.kind || q.ref || q.mis)) (ctx.study ? err : warn)("mis-tag", `${where}: the wrong choice${bare.length > 1 ? "s" : ""} ${bare.map((x) => `"${x.c}"`).join(", ")} carr${bare.length > 1 ? "y" : "ies"} no @M-id. Tag every wrong choice with the misconception that produces it (add a MIS line whose "why wrong" explains that choice).`);
      const seen = new Map<string, string>();
      wrong.forEach((x) => { if (!x.id) return; if (seen.has(x.id)) warn("mis-tag", `${where}: "${seen.get(x.id)}" and "${x.c}" share ${x.id}. Choices wrong for different reasons get their own MIS.`); seen.set(x.id, x.c); });
      wrong.forEach((x) => {
        const m = x.id ? mine.get(x.id) : undefined;
        if (!m) return;
        const body = misBody(m), nums = numsIn(x.c), bodyN = numsIn(body), bodyL = body.normalize("NFKC").toLowerCase();
        const fits = nums.length ? nums.some((v) => bodyN.some((b) => Math.abs(b - v) <= 1e-9 * Math.max(1, v))) : teachWords(x.c).some((w) => bodyL.includes(stemOf(w)));
        if (!fits) warn("mis-fit", `${where}: "${x.c}" points at ${x.id}, but that MIS line never mentions it ("${m.text.slice(0, 30)}"). The MIS a choice points at explains that choice's error.`);
      });
    } else if (q.kind === "num") {
      (q.wrong || []).forEach((w) => {
        const m = mine.get(w.mis), pool = numsIn(`${m ? misBody(m) : ""} ${q.why || ""}`);
        if (!pool.some((b) => Math.abs(b - Math.abs(w.v)) <= Math.max(1e-6 * Math.abs(w.v), 0.005))) warn("mis-num", `${where}: the slip value ${fmtV(w.v)} (${w.mis}) is not worked out with this question's numbers. Show in why= or in its MIS line how a student gets ${fmtV(w.v)}.`);
      });
    }
  });
  // a quiz tests what the short taught: a term (Latin, or one of the material's own words in a right answer) shown or explained somewhere
  const pool = `${screen}\n${study}\n${terms}`, itemText = items.map((it) => it.text).join("\n").normalize("NFKC").toLowerCase(), told = new Set<string>();
  (script.quiz || []).forEach((q, i) => {
    // a Latin phrase counts as taught when one of its words is ("Hold-up problem" after "Hold-up"); the untaught one is named
    const latin = ([q.q, ...q.choices].join(" ").match(/[A-Za-z][A-Za-z]+(?:[- ][A-Za-z]+)*/g) || []).map((ph) => ph.split(" ").filter((w) => w.length >= 2 && !STOP_W.has(w.toLowerCase()))).filter((ws) => ws.length && !ws.some((w) => pool.includes(w.toLowerCase()))).map((ws) => ws.join(" "));
    const right = (!q.kind || q.kind === "mcq") && q.choices[q.answer] ? q.choices[q.answer] : "";
    const ko = teachWords(right).filter((w) => /^[가-힣]/.test(w) && Array.from(w).length >= 3 && itemText.includes(stemOf(w)) && !pool.includes(stemOf(w)));
    const miss = [...new Set([...latin, ...ko])].filter((w) => !told.has(w));
    miss.forEach((w) => told.add(w));
    if (miss.length) warn("quiz-term", `QUIZ ${i + 1} uses ${miss.map((w) => `"${w}"`).join(", ")}, which the short never shows or explains. Teach it on screen or in EXPLAIN, or ask in the words the short used.`);
  });
  return out;
}
