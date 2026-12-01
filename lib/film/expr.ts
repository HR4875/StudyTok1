// A small expression evaluator for plot ops, formula checks, numeric quiz answers and exam problems (design-final §1.3).
// Shunting-yard to postfix, then evaluated on a stack. It never uses eval or Function, so model-written text is safe to run.
//   operators   + - * / ^ (right-assoc), unary minus, parentheses, < <= > >= == (1 or 0)
//   functions   sqrt ln log(base 10) exp abs min max if(c,a,b) clamp(x,lo,hi) argmin(a,b,…) (0-based) N(x) (normal CDF)
//   names       x and any scope constant; indexed names such as C_2 or Q_2 are plain identifiers; pi is built in
// No DOM here, so the server and the browser share it.

export type Scope = Record<string, number>;

export class ExprError extends Error {
  readonly src: string;
  constructor(msg: string, src: string) {
    super(`${msg} (식: ${src})`);
    this.src = src;
    this.name = "ExprError";
  }
}

/** Standard normal CDF, Abramowitz–Stegun 26.2.17 (|error| < 7.5e-8). */
export function normCdf(x: number): number {
  if (!Number.isFinite(x)) return Number.isNaN(x) ? NaN : x > 0 ? 1 : 0;
  const z = Math.abs(x);
  const t = 1 / (1 + 0.2316419 * z);
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const tail = (Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI)) * poly;
  return x >= 0 ? 1 - tail : tail;
}

type Fn = { min: number; max: number; f: (a: number[]) => number };
const FNS: Record<string, Fn> = {
  sqrt: { min: 1, max: 1, f: (a) => Math.sqrt(a[0]) },
  ln: { min: 1, max: 1, f: (a) => Math.log(a[0]) },
  log: { min: 1, max: 1, f: (a) => Math.log10(a[0]) },
  exp: { min: 1, max: 1, f: (a) => Math.exp(a[0]) },
  abs: { min: 1, max: 1, f: (a) => Math.abs(a[0]) },
  N: { min: 1, max: 1, f: (a) => normCdf(a[0]) },
  min: { min: 1, max: Infinity, f: (a) => Math.min(...a) },
  max: { min: 1, max: Infinity, f: (a) => Math.max(...a) },
  if: { min: 3, max: 3, f: (a) => (a[0] !== 0 && !Number.isNaN(a[0]) ? a[1] : a[2]) },
  clamp: { min: 3, max: 3, f: (a) => Math.min(Math.max(a[0], a[1]), a[2]) },
  argmin: {
    min: 1, max: Infinity,
    f: (a) => a.reduce((best, v, i) => (v < a[best] || Number.isNaN(a[best]) ? i : best), 0),
  },
};
const CONSTS: Scope = { pi: Math.PI };

/** Names the evaluator treats as functions (not variables). */
export const FUNCTIONS: readonly string[] = Object.keys(FNS);

type Op = "+" | "-" | "*" | "/" | "^" | "<" | "<=" | ">" | ">=" | "==" | "neg";
const PREC: Record<Op, number> = { "<": 1, "<=": 1, ">": 1, ">=": 1, "==": 1, "+": 2, "-": 2, "*": 3, "/": 3, neg: 4, "^": 5 };
const RIGHT: Partial<Record<Op, true>> = { "^": true, neg: true };

type Tok =
  | { t: "num"; v: number }
  | { t: "id"; v: string }
  | { t: "op"; v: Op }
  | { t: "("; fn?: string }
  | { t: ")" }
  | { t: "," };

/** Postfix code. */
type Ins = { k: "num"; v: number } | { k: "var"; v: string } | { k: "op"; v: Op } | { k: "call"; v: string; n: number };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    const num = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
    if (num) { out.push({ t: "num", v: Number(num[0]) }); i += num[0].length; continue; }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
    if (id) { out.push({ t: "id", v: id[0] }); i += id[0].length; continue; }
    const two = src.slice(i, i + 2);
    if (two === "<=" || two === ">=" || two === "==") { out.push({ t: "op", v: two }); i += 2; continue; }
    if ("+-*/^<>".includes(c)) { out.push({ t: "op", v: c as Op }); i++; continue; }
    if (c === "(") out.push({ t: "(" });
    else if (c === ")") out.push({ t: ")" });
    else if (c === ",") out.push({ t: "," });
    else throw new ExprError(`알 수 없는 글자 '${c}'`, src);
    i++;
  }
  return out;
}

function toPostfix(src: string): Ins[] {
  const toks = tokenize(src);
  const out: Ins[] = [];
  // the operator stack; a "(" frame remembers its function (if any) and how many arguments it has seen
  type Frame = { k: "op"; v: Op } | { k: "("; fn?: string; args: number };
  const st: Frame[] = [];
  let operand = false; // true when the last token finished an operand (so "-" is binary and "(" would be a call or an error)
  const flushTo = () => {
    while (st.length && st[st.length - 1].k === "op") out.push(st.pop() as Ins);
  };
  for (let j = 0; j < toks.length; j++) {
    const tk = toks[j];
    if (tk.t === "num" || tk.t === "id") {
      if (operand) throw new ExprError("값 두 개가 연산자 없이 붙어 있어요", src);
      if (tk.t === "id" && toks[j + 1]?.t === "(") {
        if (!FNS[tk.v]) throw new ExprError(`모르는 함수 '${tk.v}'`, src);
        st.push({ k: "(", fn: tk.v, args: 0 });
        j++;
        operand = false;
        continue;
      }
      if (tk.t === "id" && FNS[tk.v]) throw new ExprError(`함수 '${tk.v}' 뒤에 괄호가 없어요`, src);
      out.push(tk.t === "num" ? { k: "num", v: tk.v } : { k: "var", v: tk.v });
      operand = true;
    } else if (tk.t === "op") {
      if (!operand) {
        if (tk.v === "-") { st.push({ k: "op", v: "neg" }); continue; }
        if (tk.v === "+") continue; // unary plus
        throw new ExprError(`'${tk.v}' 앞에 값이 없어요`, src);
      }
      const o1 = tk.v;
      while (st.length) {
        const top = st[st.length - 1];
        if (top.k !== "op") break;
        const p2 = PREC[top.v], p1 = PREC[o1];
        if (p2 > p1 || (p2 === p1 && !RIGHT[o1])) out.push(st.pop() as Ins);
        else break;
      }
      st.push({ k: "op", v: o1 });
      operand = false;
    } else if (tk.t === "(") {
      if (operand) throw new ExprError("값 바로 뒤에 괄호가 있어요 (곱하기는 *로 써 주세요)", src);
      st.push({ k: "(", args: 0 });
    } else if (tk.t === ",") {
      if (!operand) throw new ExprError("쉼표 앞에 값이 없어요", src);
      flushTo();
      const top = st[st.length - 1];
      if (!top || top.k !== "(" || !top.fn) throw new ExprError("함수 밖에 쉼표가 있어요", src);
      top.args++;
      operand = false;
    } else {
      flushTo();
      const top = st.pop();
      if (!top || top.k !== "(") throw new ExprError("닫는 괄호가 남아요", src);
      if (top.fn) {
        const fn = FNS[top.fn];
        let n = top.args;
        if (operand) n++;
        else if (n > 0 || fn.min > 0) throw new ExprError(`'${top.fn}(…)'의 인자가 비었어요`, src);
        if (n < fn.min || n > fn.max) throw new ExprError(`'${top.fn}'의 인자 수가 맞지 않아요 (${n}개)`, src);
        out.push({ k: "call", v: top.fn, n });
      } else if (!operand) throw new ExprError("빈 괄호가 있어요", src);
      operand = true;
    }
  }
  if (!operand) throw new ExprError(toks.length ? "식이 연산자로 끝나요" : "빈 식이에요", src);
  while (st.length) {
    const top = st.pop() as Frame;
    if (top.k === "(") throw new ExprError("여는 괄호가 닫히지 않았어요", src);
    out.push(top);
  }
  return out;
}

function apply(op: Op, a: number, b: number): number {
  switch (op) {
    case "+": return a + b;
    case "-": return a - b;
    case "*": return a * b;
    case "/": return a / b;
    case "^": return Math.pow(a, b);
    case "<": return a < b ? 1 : 0;
    case "<=": return a <= b ? 1 : 0;
    case ">": return a > b ? 1 : 0;
    case ">=": return a >= b ? 1 : 0;
    case "==": return a === b ? 1 : 0;
    default: return NaN;
  }
}

export interface Compiled {
  src: string;
  /** the free names it reads (not functions, not built-in constants), in first-use order */
  vars: string[];
  /** evaluate; throws ExprError when a name is not in scope */
  run: (scope?: Scope) => number;
}

const cache = new Map<string, Compiled>();

/** Parse once. Throws ExprError on bad syntax, an unknown function, or (when known is given) a name outside known. */
export function compile(src: string, known?: readonly string[]): Compiled {
  let c = cache.get(src);
  if (!c) {
    const code = toPostfix(src);
    const vs: string[] = [];
    for (const ins of code) if (ins.k === "var" && !(ins.v in CONSTS) && !vs.includes(ins.v)) vs.push(ins.v);
    const run = (scope: Scope = {}): number => {
      const st: number[] = [];
      for (const ins of code) {
        if (ins.k === "num") st.push(ins.v);
        else if (ins.k === "var") {
          const v = Object.prototype.hasOwnProperty.call(scope, ins.v) ? scope[ins.v] : CONSTS[ins.v];
          if (typeof v !== "number") throw new ExprError(`모르는 이름 '${ins.v}'`, src);
          st.push(v);
        } else if (ins.k === "op") {
          if (ins.v === "neg") st.push(-(st.pop() as number));
          else { const b = st.pop() as number, a = st.pop() as number; st.push(apply(ins.v, a, b)); }
        } else st.push(FNS[ins.v].f(st.splice(st.length - ins.n, ins.n)));
      }
      return st[0];
    };
    c = { src, vars: vs, run };
    if (cache.size > 2000) cache.clear();
    cache.set(src, c);
  }
  if (known) {
    const bad = c.vars.filter((v) => !known.includes(v));
    if (bad.length) throw new ExprError(`모르는 이름 '${bad.join("', '")}'`, src);
  }
  return c;
}

/** Evaluate src over scope (x is just another scope name). Throws ExprError on bad syntax or an unknown name. */
export function evalNum(src: string, scope: Scope = {}): number {
  return compile(src).run(scope);
}

/** Like evalNum, but null instead of throwing, and null for a result that is not finite. */
export function tryEval(src: string, scope: Scope = {}): number | null {
  try {
    const v = evalNum(src, scope);
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

/** The free names src reads (not function names, not pi). Throws ExprError on bad syntax. */
export function vars(src: string): string[] {
  return compile(src).vars.slice();
}
