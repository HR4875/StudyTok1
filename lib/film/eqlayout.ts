// Formula layout for the `eq` object (design-final §1.4): a fraction bar, a radical with its overline, superscripts and subscripts at
// 0.7 scale, and a centred baseline. It returns drawing primitives (text, lines, paths) in its own coordinates, so the video
// (draw.ts) and the Explain sheet (eqSvg, an SVG string) draw the same formula. No DOM and no KaTeX.
//
// The notation is the expression syntax of lib/film/expr.ts with a few display additions:
//   Q^*  Q_i^*  are reserved tokens (a starred symbol); * anywhere else multiplies and is drawn as juxtaposition (2DS) or × between numbers
//   a/b  is drawn as a fraction (outer parentheses of the parts are dropped); sqrt(x) as a radical; x^2 as a superscript; C_2 / C_{i} subscripts
//   =  ≈  separate the sides of an equation
// Text widths are estimated (like core.approxW) unless the caller passes a measure function.

export type EqPrim =
  | { k: "t"; x: number; y: number; s: string; size: number; color?: string; italic?: boolean; o?: number }
  | { k: "l"; x1: number; y1: number; x2: number; y2: number; w: number; color?: string; o?: number }
  | { k: "p"; d: string; w: number; color?: string; o?: number };
/** A laid-out formula: origin at the left end of the baseline; asc is the height above it, desc the depth below. */
export interface EqLayout { w: number; asc: number; desc: number; prims: EqPrim[] }
export interface EqOpts {
  size?: number;
  /** colour of a symbol by its base name ("Q", "S", "C_2" or "C") */
  colors?: Record<string, string>;
  /** a symbol replaced by its number (sub=): drawn in the symbol's colour */
  vals?: Record<string, string>;
  /** symbols that stay bright; every other symbol is drawn at 40% (hi=) */
  hi?: string[];
  ink?: string;
  measure?: (s: string, size: number) => number;
}

// ---------- parsing ----------
type Node =
  | { t: "num"; v: string }
  | { t: "id"; name: string; sub?: string; star?: boolean }
  | { t: "op"; op: string; a: Node; b: Node }
  | { t: "frac"; a: Node; b: Node }
  | { t: "pow"; a: Node; b: Node }
  | { t: "sqrt"; a: Node }
  | { t: "fn"; name: string; args: Node[] }
  | { t: "neg"; a: Node }
  | { t: "par"; a: Node }
  | { t: "txt"; s: string };

type Tk = { k: "num" | "id" | "op" | "(" | ")" | ","; v: string };
function lex(src: string): Tk[] {
  const out: Tk[] = [];
  const s = String(src || "").replace(/\s+/g, " ");
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === " ") { i++; continue; }
    if (/[0-9.]/.test(c)) { let j = i; while (j < s.length && /[0-9.,]/.test(s[j]) && !(s[j] === "," && !/\d{3}(?!\d)/.test(s.slice(j + 1, j + 5)))) j++; out.push({ k: "num", v: s.slice(i, j) }); i = j; continue; }
    if (/[A-Za-zͰ-Ͽ가-힣]/.test(c)) {
      let j = i + 1;
      while (j < s.length && /[A-Za-z0-9Ͱ-Ͽ가-힣]/.test(s[j])) j++;
      let v = s.slice(i, j);
      // C_2, C_{i}, Q_i^*: the subscript and the star belong to the symbol
      if (s[j] === "_") { const m = /^_(\{[^}]*\}|[A-Za-z0-9]+)/.exec(s.slice(j)); if (m) { v += "_" + m[1].replace(/[{}]/g, ""); j += m[0].length; } }
      if (s.slice(j, j + 2) === "^*") { v += "^*"; j += 2; }
      out.push({ k: "id", v }); i = j; continue;
    }
    if (c === "(" || c === ")" || c === ",") { out.push({ k: c, v: c }); i++; continue; }
    if (s.slice(i, i + 2) === "<=" || s.slice(i, i + 2) === ">=" || s.slice(i, i + 2) === "==") { out.push({ k: "op", v: s.slice(i, i + 2) }); i += 2; continue; }
    if ("+-*/^=≈<>−×÷·".includes(c)) { out.push({ k: "op", v: c === "−" ? "-" : c === "×" || c === "·" ? "*" : c === "÷" ? "/" : c }); i++; continue; }
    out.push({ k: "id", v: c }); i++;
  }
  return out;
}
function parse(src: string): Node {
  const tk = lex(src);
  let i = 0;
  const peek = () => tk[i], next = () => tk[i++];
  const isOp = (v: string) => !!peek() && peek().k === "op" && peek().v === v;
  const rel = (): Node => { let a = sum(); while (peek() && peek().k === "op" && ["=", "≈", "<", ">", "<=", ">=", "=="].includes(peek().v)) { const op = next().v; a = { t: "op", op, a, b: sum() }; } return a; };
  const sum = (): Node => { let a = prod(); while (isOp("+") || isOp("-")) { const op = next().v; a = { t: "op", op, a, b: prod() }; } return a; };
  const prod = (): Node => {
    let a = unary();
    for (;;) {
      if (isOp("*")) { next(); a = { t: "op", op: "*", a, b: unary() }; }
      else if (isOp("/")) { next(); a = { t: "frac", a, b: unary() }; }
      else if (peek() && (peek().k === "id" || peek().k === "(" || peek().k === "num")) a = { t: "op", op: "*", a, b: unary() }; // 2DS written as juxtaposition
      else return a;
    }
  };
  const unary = (): Node => (isOp("-") ? (next(), { t: "neg", a: unary() }) : power());
  const power = (): Node => { const a = atom(); if (isOp("^")) { next(); return { t: "pow", a, b: unary() }; } return a; };
  const atom = (): Node => {
    const t = next();
    if (!t) return { t: "txt", s: "" };
    if (t.k === "num") return { t: "num", v: t.v };
    if (t.k === "(") { const a = rel(); if (peek() && peek().k === ")") next(); return { t: "par", a }; }
    if (t.k === "id") {
      if (peek() && peek().k === "(" && /^[a-z]+$/i.test(t.v) && t.v.length > 1) {
        next();
        const args: Node[] = [];
        if (!(peek() && peek().k === ")")) { args.push(rel()); while (peek() && peek().k === ",") { next(); args.push(rel()); } }
        if (peek() && peek().k === ")") next();
        return t.v === "sqrt" && args.length === 1 ? { t: "sqrt", a: args[0] } : { t: "fn", name: t.v, args };
      }
      const m = /^(.*?)(?:_([^^]+))?(\^\*)?$/.exec(t.v) as RegExpExecArray;
      return { t: "id", name: m[1] || t.v, sub: m[2], star: !!m[3] };
    }
    return { t: "txt", s: t.v };
  };
  const out = rel();
  while (i < tk.length) next(); // trailing tokens are ignored, never thrown on: a formula always draws
  return out;
}

// ---------- layout ----------
const HANG = (c: number) => (c >= 0xac00 && c <= 0xd7a3) || (c >= 0x3130 && c <= 0x318f);
function approx(s: string, size: number): number {
  let w = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0) || 0;
    w += HANG(c) ? 0.93 : /[0-9]/.test(ch) ? 0.58 : /[A-Z]/.test(ch) ? 0.66 : /[a-z]/.test(ch) ? 0.52 : /[.,]/.test(ch) ? 0.28 : ch === " " ? 0.27 : 0.62;
  }
  return w * size;
}
interface Ctx { o: EqOpts; ink: string; measure: (s: string, size: number) => number }
const shift = (L: EqLayout, dx: number, dy: number): EqPrim[] => L.prims.map((p) => (p.k === "t" ? { ...p, x: p.x + dx, y: p.y + dy } : p.k === "l" ? { ...p, x1: p.x1 + dx, x2: p.x2 + dx, y1: p.y1 + dy, y2: p.y2 + dy } : { ...p, d: movePath(p.d, dx, dy) }));
function movePath(d: string, dx: number, dy: number): string {
  let k = 0;
  return d.replace(/-?\d+(?:\.\d+)?/g, (v) => String(+(parseFloat(v) + (k++ % 2 === 0 ? dx : dy)).toFixed(2)));
}
function text(c: Ctx, s: string, size: number, color?: string, italic = false, o?: number): EqLayout {
  return { w: c.measure(s, size), asc: size * 0.74, desc: size * 0.22, prims: [{ k: "t", x: 0, y: 0, s, size, color: color || c.ink, italic, o }] };
}
function row(parts: EqLayout[]): EqLayout {
  let x = 0, asc = 0, desc = 0;
  const prims: EqPrim[] = [];
  for (const p of parts) { prims.push(...shift(p, x, 0)); x += p.w; asc = Math.max(asc, p.asc); desc = Math.max(desc, p.desc); }
  return { w: x, asc, desc, prims };
}
const gap = (w: number): EqLayout => ({ w, asc: 0, desc: 0, prims: [] });
const fmtNum = (v: string) => (/^\d{5,}(\.\d+)?$/.test(v) ? v.replace(/^(\d+)/, (a) => a.replace(/\B(?=(\d{3})+(?!\d))/g, ",")) : v);
function symColor(c: Ctx, n: Extract<Node, { t: "id" }>): string | undefined {
  const cs = c.o.colors || {}, full = n.sub ? `${n.name}_${n.sub}` : n.name;
  return cs[full] || cs[n.name];
}
function symKey(n: Extract<Node, { t: "id" }>): string { return n.sub ? `${n.name}_${n.sub}` : n.name; }
function dimOf(c: Ctx, key: string, name: string): number | undefined {
  const hi = c.o.hi;
  if (!hi || !hi.length) return undefined;
  return hi.includes(key) || hi.includes(name) ? undefined : 0.4;
}
function lay(c: Ctx, n: Node, size: number): EqLayout {
  switch (n.t) {
    case "num": return text(c, fmtNum(n.v), size);
    case "txt": return text(c, n.s, size);
    case "id": {
      const key = symKey(n), color = symColor(c, n), o = dimOf(c, key, n.name), val = c.o.vals ? c.o.vals[key] ?? (n.sub ? undefined : c.o.vals[n.name]) : undefined;
      if (val != null && !n.star) return text(c, fmtNum(val), size, color || c.ink, false, o);
      const greek: Record<string, string> = { alpha: "α", beta: "β", sigma: "σ", mu: "μ", pi: "π", lambda: "λ", delta: "δ", Delta: "Δ" };
      const base = text(c, greek[n.name] || n.name, size, color, /^[A-Za-z]$/.test(n.name), o);
      const parts: EqLayout[] = [base];
      if (n.sub || n.star) {
        const s2 = size * 0.7, sup = n.star ? text(c, "*", s2, color, false, o) : null, sub = n.sub ? text(c, n.sub, s2, color, /^[a-z]$/.test(n.sub), o) : null;
        const w = Math.max(sup ? sup.w : 0, sub ? sub.w : 0), prims: EqPrim[] = [];
        if (sup) prims.push(...shift(sup, size * 0.04, -size * 0.42));
        if (sub) prims.push(...shift(sub, size * 0.04, size * 0.22));
        parts.push({ w: w + size * 0.08, asc: sup ? size * 0.42 + sup.asc : base.asc, desc: sub ? size * 0.22 + sub.desc : base.desc, prims });
      }
      return row(parts);
    }
    case "neg": return row([text(c, "−", size), lay(c, n.a, size)]);
    case "par": return paren(c, lay(c, n.a, size), size);
    case "pow": {
      const b = lay(c, n.a, size), e = lay(c, n.b.t === "par" ? n.b.a : n.b, size * 0.7), up = Math.max(size * 0.42, b.asc - e.asc * 0.5);
      return { w: b.w + e.w + size * 0.06, asc: Math.max(b.asc, up + e.asc), desc: b.desc, prims: [...b.prims, ...shift(e, b.w + size * 0.06, -up)] };
    }
    case "frac": {
      const s2 = size * 0.9, a = lay(c, n.a.t === "par" ? n.a.a : n.a, s2), b = lay(c, n.b.t === "par" ? n.b.a : n.b, s2), w = Math.max(a.w, b.w) + size * 0.3, axis = -size * 0.3, g = size * 0.14;
      const prims: EqPrim[] = [...shift(a, (w - a.w) / 2, axis - g - a.desc), ...shift(b, (w - b.w) / 2, axis + g + b.asc), { k: "l", x1: 0, y1: axis, x2: w, y2: axis, w: Math.max(3, size * 0.06), color: c.ink }];
      return { w: w + size * 0.1, asc: -axis + g + a.desc + a.asc, desc: axis + g + b.asc + b.desc, prims };
    }
    case "sqrt": {
      const a = lay(c, n.a, size), lw = Math.max(3, size * 0.06), top = a.asc + size * 0.12, bot = a.desc + size * 0.04, hook = size * 0.5;
      const d = `M 0 ${(-top * 0.35).toFixed(2)} L ${(hook * 0.25).toFixed(2)} ${(-top * 0.45).toFixed(2)} L ${(hook * 0.55).toFixed(2)} ${bot.toFixed(2)} L ${hook.toFixed(2)} ${(-top).toFixed(2)} L ${(hook + a.w + size * 0.12).toFixed(2)} ${(-top).toFixed(2)}`;
      return { w: hook + a.w + size * 0.2, asc: top + lw, desc: bot, prims: [{ k: "p", d, w: lw, color: c.ink }, ...shift(a, hook + size * 0.06, 0)] };
    }
    case "fn": {
      const parts: EqLayout[] = [text(c, n.name, size)], args: EqLayout[] = [];
      n.args.forEach((x, k) => { if (k) args.push(text(c, ", ", size)); args.push(lay(c, x, size)); });
      parts.push(paren(c, row(args), size));
      return row(parts);
    }
    case "op": {
      const a = lay(c, n.a, size), b = lay(c, n.b, size);
      if (n.op === "*") {
        // juxtaposition (2DS, hC) unless two numbers meet, or a number follows anything: then ×
        const rightNum = n.b.t === "num" || (n.b.t === "op" && leftmost(n.b).t === "num") || (n.b.t === "id" && !!c.o.vals && (c.o.vals[symKey(n.b)] != null || c.o.vals[n.b.name] != null));
        const leftNum = rightmost(n.a).t === "num" || (rightmost(n.a).t === "id" && !!c.o.vals && valued(c, rightmost(n.a)));
        if (rightNum || (leftNum && n.b.t === "id" && valued(c, n.b))) return row([a, gap(size * 0.12), text(c, "×", size), gap(size * 0.12), b]);
        return row([a, gap(size * 0.04), b]);
      }
      const sym = n.op === "-" ? "−" : n.op === "<=" ? "≤" : n.op === ">=" ? "≥" : n.op;
      const sp = n.op === "=" || n.op === "≈" ? size * 0.28 : size * 0.18;
      return row([a, gap(sp), text(c, sym, size), gap(sp), b]);
    }
  }
}
function valued(c: Ctx, n: Node): boolean { return n.t === "id" && !!c.o.vals && (c.o.vals[symKey(n)] != null || (!n.sub && c.o.vals[n.name] != null)); }
function leftmost(n: Node): Node { return n.t === "op" ? leftmost(n.a) : n; }
function rightmost(n: Node): Node { return n.t === "op" ? rightmost(n.b) : n; }
function paren(c: Ctx, inner: EqLayout, size: number): EqLayout {
  const tall = inner.asc + inner.desc > size * 1.25;
  if (!tall) return row([text(c, "(", size), inner, text(c, ")", size)]);
  const top = inner.asc + size * 0.05, bot = inner.desc + size * 0.05, pw = size * 0.32, lw = Math.max(3, size * 0.05);
  const left = `M ${pw.toFixed(2)} ${(-top).toFixed(2)} Q 0 ${((bot - top) / 2).toFixed(2)} ${pw.toFixed(2)} ${bot.toFixed(2)}`;
  const right = `M 0 ${(-top).toFixed(2)} Q ${pw.toFixed(2)} ${((bot - top) / 2).toFixed(2)} 0 ${bot.toFixed(2)}`;
  return row([{ w: pw + size * 0.06, asc: top, desc: bot, prims: [{ k: "p", d: left, w: lw, color: c.ink }] }, inner, gap(size * 0.06), { w: pw, asc: top, desc: bot, prims: [{ k: "p", d: right, w: lw, color: c.ink }] }]);
}

/** Lay out a formula. Never throws: text it cannot read is drawn as it is. */
export function layoutEq(src: string, opt: EqOpts = {}): EqLayout {
  const size = opt.size || 72, c: Ctx = { o: opt, ink: opt.ink || "#191F28", measure: opt.measure || approx };
  try { return lay(c, parse(src), size); } catch { return text(c, String(src || ""), size); }
}

/** The two sides of a formula written for display, as expressions lib/film/expr.ts can evaluate ("Q^*" becomes "Q", "C_{i}" becomes "C_i"). */
export function eqSides(src: string): { lhs: string; rhs: string; rel: string } {
  const s = String(src || "").replace(/\^\*/g, "").replace(/_\{([^}]*)\}/g, "_$1").replace(/[−]/g, "-").replace(/[×·]/g, "*").replace(/÷/g, "/");
  const m = /^(.*?)(=|≈)(.*)$/.exec(s);
  return m ? { lhs: m[1].trim(), rhs: m[3].trim(), rel: m[2] } : { lhs: "", rhs: s.trim(), rel: "" };
}

/** The symbols a formula names (C_2, Q, D …), without functions and numbers. */
export function eqSymbols(src: string): string[] {
  const out = new Set<string>(), walk = (n: Node) => {
    switch (n.t) {
      case "id": out.add(symKey(n)); break;
      case "op": case "frac": case "pow": walk(n.a); walk(n.b); break;
      case "sqrt": case "neg": case "par": walk(n.a); break;
      case "fn": n.args.forEach(walk); break;
      default: break;
    }
  };
  try { walk(parse(src)); } catch { /* nothing to name */ }
  return Array.from(out);
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** The same layout as an SVG string (Explain sheet, misconception card). */
export function eqSvg(src: string, opt: EqOpts & { pad?: number; font?: string } = {}): string {
  const L = layoutEq(src, opt), pad = opt.pad ?? 8, w = L.w + pad * 2, h = L.asc + L.desc + pad * 2, font = opt.font || "'Wanted Sans Variable', Pretendard, sans-serif";
  const body = L.prims.map((p) => {
    const op = p.o != null ? ` opacity="${p.o}"` : "";
    if (p.k === "t") return `<text x="${(p.x + pad).toFixed(1)}" y="${(p.y + pad + L.asc).toFixed(1)}" font-size="${p.size.toFixed(1)}" font-weight="700" fill="${p.color || "currentColor"}"${p.italic ? ' font-style="italic"' : ""}${op}>${esc(p.s)}</text>`;
    if (p.k === "l") return `<line x1="${(p.x1 + pad).toFixed(1)}" y1="${(p.y1 + pad + L.asc).toFixed(1)}" x2="${(p.x2 + pad).toFixed(1)}" y2="${(p.y2 + pad + L.asc).toFixed(1)}" stroke="${p.color || "currentColor"}" stroke-width="${p.w.toFixed(1)}"${op}/>`;
    return `<path d="${movePath(p.d, pad, pad + L.asc)}" fill="none" stroke="${p.color || "currentColor"}" stroke-width="${p.w.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"${op}/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" font-family="${font}">${body}</svg>`;
}
