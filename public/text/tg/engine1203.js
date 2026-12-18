/* =====================================================================
   텍스트 그래픽 엔진1203 (TGE1203) — StudyTok TEXT
   Pure, subject-neutral engine: the model reads a PDF, designs a visual
   language for THAT material, and draws each concept as a constrained SVG
   scene. This file validates, sanitizes, lays out and animates it.
   API: window.TGE1203 (see SCHEMA.md). Fallback primitives come from engine A1.
   ===================================================================== */
(function () {
  'use strict';
  'use strict';

  /* ---------------- small utils ---------------- */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const str = (s) => (s == null ? '' : typeof s === 'string' ? s : typeof s === 'number' ? String(s) : typeof s === 'object' && (s.l || s.t || s.text) ? String(s.l || s.t || s.text) : String(s));
  function clampS(s, n) {
    s = str(s).replace(/\s+/g, ' ').trim();
    if (s.length > n) s = s.slice(0, n - 1).trimEnd() + '…';
    // never leave a dangling marker
    if ((s.match(/==/g) || []).length % 2) s = s.replace(/==(?!.*==)/, '');
    if ((s.match(/\$/g) || []).length % 2) s = s.replace(/\$(?!.*\$)/, '');
    return s;
  }
  /* code lines: keep leading spaces (tabs -> 2 spaces), never add '…'; too long -> null (caller falls back) */
  function clampCode(s, n) {
    s = str(s).replace(/\t/g, '  ').replace(/\r/g, '').replace(/\s+$/, '');
    return s.length > n ? null : s;
  }
  const plain = (s) => str(s).replace(/==|\*\*|\$/g, '');
  const arr = (a) => (Array.isArray(a) ? a : a == null ? [] : [a]);
  const num = (v, d) => { const n = typeof v === 'number' ? v : parseFloat(v); return isFinite(n) ? n : d; };
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  let UID = 0;
  const uid = () => 'tg' + (++UID);

  /* approximate text width for SVG layout (Wanted Sans) */
  function tw(s, fs) {
    let w = 0;
    for (const ch of String(s)) {
      const c = ch.codePointAt(0);
      if (c > 0x2e80) w += fs * 0.95;
      else if (ch === ' ') w += fs * 0.27;
      else if (/[il.,:;'|!()\[\]]/.test(ch)) w += fs * 0.3;
      else if (/[A-Z0-9#%&@MWmw]/.test(ch)) w += fs * 0.64;
      else w += fs * 0.53;
    }
    return w;
  }
  function wrap(s, maxW, fs, maxLines) {
    s = plain(s);
    const words = s.split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    const push = (l) => lines.push(l);
    for (const w of words) {
      const cand = cur ? cur + ' ' + w : w;
      if (tw(cand, fs) <= maxW) { cur = cand; continue; }
      if (cur) push(cur);
      if (tw(w, fs) <= maxW) { cur = w; continue; }
      // break long word by characters
      let piece = '';
      for (const ch of w) {
        if (tw(piece + ch, fs) > maxW && piece) { push(piece); piece = ch; } else piece += ch;
      }
      cur = piece;
    }
    if (cur) push(cur);
    if (maxLines && lines.length > maxLines) {
      const keep = lines.slice(0, maxLines);
      keep[maxLines - 1] = keep[maxLines - 1].replace(/.$/, '…');
      return keep;
    }
    return lines.length ? lines : [''];
  }
  // arrowhead drawn as its own element so it can appear when its line finishes drawing
  function arrowHead(x, y, ang, cls, delayAttr) {
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${((ang * 180) / Math.PI).toFixed(1)})"><path d="M-7 -5.5L0.5 0L-7 5.5" class="${cls}" data-a="pop" ${delayAttr}/></g>`;
  }
  function hash(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

  /* ---------------- mini math (TeX-lite -> HTML) ---------------- */
  const GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', omega: 'ω', rho: 'ρ', eta: 'η', kappa: 'κ', nu: 'ν', xi: 'ξ', chi: 'χ', psi: 'ψ', zeta: 'ζ', iota: 'ι', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Sigma: 'Σ', Phi: 'Φ', Omega: 'Ω', Pi: 'Π', Psi: 'Ψ', Xi: 'Ξ' };
  const SYM = { cdot: '·', times: '×', div: '÷', pm: '±', mp: '∓', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼', to: '→', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', leftrightarrow: '↔', iff: '⇔', implies: '⇒', infty: '∞', sum: '∑', prod: '∏', int: '∫', oint: '∮', partial: '∂', nabla: '∇', in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', supset: '⊃', cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅', forall: '∀', exists: '∃', neg: '¬', lnot: '¬', land: '∧', lor: '∨', wedge: '∧', vee: '∨', angle: '∠', degree: '°', circ: '°', perp: '⊥', parallel: '∥', therefore: '∴', because: '∵', propto: '∝', cdots: '⋯', ldots: '…', dots: '…', quad: '\u2003', qquad: '\u2003\u2003', ',': '\u2009', ';': '\u2005', '!': '', '%': '%', '{': '{', '}': '}', '_': '_', '#': '#', '&': '&amp;', triangle: '△', square: '□', prime: '′', hbar: 'ħ', ell: 'ℓ', Re: 'ℜ', Im: 'ℑ', aleph: 'ℵ', langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', mid: '|', vert: '|', star: '⋆', oplus: '⊕', otimes: '⊗', uparrow: '↑', downarrow: '↓', mapsto: '↦', rightleftharpoons: '⇌', leftrightharpoons: '⇋', longrightarrow: '⟶', longleftarrow: '⟵', Longrightarrow: '⟹', rightharpoonup: '⇀', bullet: '•', checkmark: '✓', deg: '°', gets: '←', ll: '≪', gg: '≫', cong: '≅', simeq: '≃' };
  const FN = new Set(['sin', 'cos', 'tan', 'log', 'ln', 'exp', 'lim', 'max', 'min', 'det', 'sec', 'csc', 'cot', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'mod', 'gcd', 'lcm', 'dim', 'ker', 'deg', 'arg', 'Pr', 'Var', 'Cov', 'E']);
  function mathHTML(src) {
    const s = String(src);
    let i = 0;
    const isL = (c) => c && /[a-zA-Z]/.test(c);
    function rawGroup() {
      while (s[i] === ' ') i++;
      if (s[i] !== '{') return s[i++] || '';
      let depth = 0, out = '';
      i++;
      while (i < s.length) { const c = s[i++]; if (c === '{') depth++; else if (c === '}') { if (!depth) break; depth--; } out += c; }
      return out;
    }
    function group() {
      while (s[i] === ' ') i++;
      if (s[i] === '{') { i++; const o = seq('}'); i++; return o; }
      return atom();
    }
    function seq(end) { let o = ''; let guard = 0; while (i < s.length && s[i] !== end && guard++ < 5000) o += item(); return o; }
    function item() {
      let base = atom();
      for (let g = 0; g < 4; g++) {
        if (s[i] === '^') { i++; base += '<sup>' + group() + '</sup>'; }
        else if (s[i] === '_') { i++; base += '<sub>' + group() + '</sub>'; }
        else if (s[i] === "'") { i++; base += '′'; }
        else break;
      }
      return base;
    }
    function atom() {
      const c = s[i];
      if (c === undefined) return '';
      if (c === '\\') {
        i++;
        let name = '';
        if (isL(s[i])) { while (isL(s[i])) name += s[i++]; } else name = s[i++] || '';
        if (name === 'frac' || name === 'dfrac' || name === 'tfrac') { const a = group(), b = group(); return '<span class="mf"><span class="mn">' + a + '</span><span class="md">' + b + '</span></span>'; }
        if (name === 'sqrt') { let idx = ''; if (s[i] === '[') { i++; idx = seq(']'); i++; } const a = group(); return '<span class="msq">' + (idx ? '<sup class="mrx">' + idx + '</sup>' : '') + '<span class="mrs">√</span><span class="mri">' + a + '</span></span>'; }
        if (name === 'text' || name === 'mathrm' || name === 'textbf' || name === 'operatorname' || name === 'mbox') return '<span class="mt">' + esc(rawGroup()) + '</span>';
        if (name === 'vec' || name === 'overline' || name === 'bar' || name === 'hat' || name === 'overrightarrow') { const a = group(); return '<span class="mov' + (name === 'vec' || name === 'overrightarrow' ? ' mvec' : '') + '">' + a + '</span>'; }
        if (name === 'left' || name === 'right' || name === 'big' || name === 'Big' || name === 'displaystyle') return atom();
        if (GREEK[name]) return '<span class="mg">' + GREEK[name] + '</span>';
        if (SYM[name] !== undefined) { const v = SYM[name]; return /[=≤≥≠≈≡→←⇒⇔↔∈∉⊂⊆∪∩∝×÷±·]/.test(v) ? '<span class="mo">' + v + '</span>' : v; }
        if (FN.has(name)) return '<span class="mfn">' + name + '</span>';
        if (name === 'xrightarrow' || name === 'xleftarrow') { let under = ''; if (s[i] === '[') { i++; under = seq(']'); i++; } const a = group(); return '<span class="mxa"><span class="mxa-t">' + a + '</span><span class="mxa-a">' + (name === 'xrightarrow' ? '⟶' : '⟵') + '</span>' + (under ? '<span class="mxa-b">' + under + '</span>' : '') + '</span>'; }
        if (name === 'ce') return chemHTML(rawGroup());
        // unknown command: show its argument (if any), never the command name
        while (s[i] === ' ') i++;
        return s[i] === '{' ? group() : '';
      }
      if (c === '{') { i++; const o = seq('}'); i++; return o; }
      if (c === '}') { i++; return ''; }
      if (isL(c)) {
        let w = '';
        while (isL(s[i])) w += s[i++];
        if (FN.has(w) && w.length > 1) return '<span class="mfn">' + w + '</span>';
        return w.split('').map((ch) => '<i>' + ch + '</i>').join('');
      }
      if (/[0-9]/.test(c)) { let w = ''; while (i < s.length && (/[0-9.]/.test(s[i]) || (s[i] === ',' && /[0-9]/.test(s[i + 1] || '') && /[0-9]/.test(s[i - 1] || '')))) w += s[i++]; return w; }
      i++;
      if (c === ' ') { const p = s[i - 2], n = s[i]; return (p && p.charCodeAt(0) > 0x2e80) || (n && n.charCodeAt(0) > 0x2e80) ? ' ' : ''; }
      if (c === '*') return '<span class="mo">·</span>';
      if (c === '-') return '<span class="mo">−</span>';
      if ('+=<>'.indexOf(c) >= 0) return '<span class="mo">' + esc(c) + '</span>';
      if (c === '~') return '\u2009';
      if (c === ',') return ',\u2009';
      return esc(c);
    }
    let out = '';
    let guard = 0;
    while (i < s.length && guard++ < 5000) out += item();
    return out;
  }

  /* \ce{...}: upright element symbols, digits after a symbol/bracket -> subscript, ^charges -> superscript */
  function chemHTML(src) {
    const s = String(src);
    let out = '', i = 0;
    while (i < s.length) {
      const c = s[i];
      if (s.startsWith('<=>', i)) { out += '<span class="mo">⇌</span>'; i += 3; continue; }
      if (s.startsWith('->', i)) { out += '<span class="mo">⟶</span>'; i += 2; continue; }
      if (c === '^') {
        i++;
        let sup = '';
        if (s[i] === '{') { i++; while (i < s.length && s[i] !== '}') sup += s[i++]; i++; } else { while (i < s.length && /[0-9+\-]/.test(s[i])) sup += s[i++]; }
        out += '<sup>' + esc(sup.replace(/-/g, '−')) + '</sup>'; continue;
      }
      if (c === '_') { i++; let sub = ''; if (s[i] === '{') { i++; while (i < s.length && s[i] !== '}') sub += s[i++]; i++; } else sub = s[i++] || ''; out += '<sub>' + esc(sub) + '</sub>'; continue; }
      if (/[0-9]/.test(c)) {
        let w = ''; while (i < s.length && /[0-9]/.test(s[i])) w += s[i++];
        const prev = out.replace(/<[^>]*>/g, '').slice(-1);
        out += /[A-Za-z)\]]/.test(prev) ? '<sub>' + w + '</sub>' : w; continue;
      }
      if (c === '+') { out += /\s/.test(s[i - 1] || ' ') ? '<span class="mo">+</span>' : '<sup>+</sup>'; i++; continue; }
      if (c === '-' && !/\s/.test(s[i - 1] || ' ') && /[\s)]|$/.test(s[i + 1] || '')) { out += '<sup>−</sup>'; i++; continue; }
      if (c === '=') { out += '<span class="mo">=</span>'; i++; continue; }
      out += c === ' ' ? ' ' : esc(c); i++;
    }
    return '<span class="mce">' + out + '</span>';
  }

  /* rich text: $math$, ==highlight==, **bold** */
  function inline(t) {
    let h = esc(t);
    h = h.replace(/==(.+?)==/g, (_, x) => '<mark class="hl' + (x.length > 18 ? ' hl-long' : '') + '">' + x + '</mark>');
    h = h.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    return h;
  }
  function rich(s) {
    s = str(s);
    let out = '', last = 0, m;
    const re = /\$([^$]+)\$/g;
    while ((m = re.exec(s))) { out += inline(s.slice(last, m.index)); out += '<span class="m">' + mathHTML(m[1]) + '</span>'; last = re.lastIndex; }
    return out + inline(s.slice(last));
  }

  /* ---------------- safe expression evaluator (no eval) ---------------- */
  const FNS = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, log: Math.log10, ln: Math.log, sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, floor: Math.floor, ceil: Math.ceil, round: Math.round };
  const NAMES = Object.keys(FNS).concat(['pi', 'e', 'x']).sort((a, b) => b.length - a.length);
  function compileExpr(src) {
    let s = String(src).toLowerCase().trim()
      .replace(/^\s*(y|f\s*\(\s*x\s*\)|g\s*\(\s*x\s*\)|h\s*\(\s*x\s*\))\s*=/, '')
      .replace(/\*\*/g, '^').replace(/[·×]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/π/g, 'pi').replace(/√/g, 'sqrt').replace(/\s+/g, '');
    if (!s || s.length > 120) throw new Error('empty');
    const toks = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/[0-9.]/.test(c)) { let w = ''; while (i < s.length && /[0-9.]/.test(s[i])) w += s[i++]; const n = parseFloat(w); if (!isFinite(n)) throw new Error('num'); toks.push({ t: 'n', v: n }); continue; }
      if (/[a-z]/.test(c)) {
        let w = ''; while (i < s.length && /[a-z]/.test(s[i])) w += s[i++];
        while (w) { const nm = NAMES.find((n) => w.startsWith(n)); if (!nm) throw new Error('name ' + w); toks.push(FNS[nm] ? { t: 'f', v: nm } : { t: 'id', v: nm }); w = w.slice(nm.length); }
        continue;
      }
      if ('+-*/^()|,'.indexOf(c) >= 0) { toks.push({ t: c }); i++; continue; }
      throw new Error('char ' + c);
    }
    let p = 0;
    const peek = () => toks[p];
    const startsOperand = (t) => t && (t.t === 'n' || t.t === 'id' || t.t === 'f' || t.t === '(');
    function expr() { let a = term(); while (peek() && (peek().t === '+' || peek().t === '-')) { const op = toks[p++].t; const b = term(); const A = a; a = op === '+' ? (x) => A(x) + b(x) : (x) => A(x) - b(x); } return a; }
    function term() {
      let a = unary();
      for (;;) {
        const t = peek();
        if (t && (t.t === '*' || t.t === '/')) { p++; const b = unary(); const A = a; a = t.t === '*' ? (x) => A(x) * b(x) : (x) => A(x) / b(x); }
        else if (startsOperand(t)) { const b = power(); const A = a; a = (x) => A(x) * b(x); }
        else break;
      }
      return a;
    }
    function unary() { const t = peek(); if (t && t.t === '-') { p++; const a = unary(); return (x) => -a(x); } if (t && t.t === '+') { p++; return unary(); } return power(); }
    function power() { const a = primary(); if (peek() && peek().t === '^') { p++; const b = unary(); return (x) => Math.pow(a(x), b(x)); } return a; }
    function primary() {
      const t = toks[p++];
      if (!t) throw new Error('end');
      if (t.t === 'n') { const v = t.v; return () => v; }
      if (t.t === 'id') { if (t.v === 'x') return (x) => x; const v = t.v === 'pi' ? Math.PI : Math.E; return () => v; }
      if (t.t === 'f') {
        const f = FNS[t.v];
        if (peek() && peek().t === '(') { p++; const a = expr(); if (!peek() || peek().t !== ')') throw new Error(')'); p++; return (x) => f(a(x)); }
        let a = power();
        while (startsOperand(peek()) && peek().t !== 'f') { const A = a, b2 = power(); a = (x) => A(x) * b2(x); }
        const arg = a; return (x) => f(arg(x));
      }
      if (t.t === '(') { const a = expr(); if (!peek() || peek().t !== ')') throw new Error(')'); p++; return a; }
      if (t.t === '|') { const a = expr(); if (!peek() || peek().t !== '|') throw new Error('|'); p++; return (x) => Math.abs(a(x)); }
      throw new Error('tok ' + t.t);
    }
    const f = expr();
    if (p !== toks.length) throw new Error('trailing');
    const test = f(0.5);
    if (typeof test !== 'number') throw new Error('nan');
    return f;
  }

  /* ---------------- validator + light auto-repair ---------------- */
  const LIM = { title: 30, line: 70, lines: 3, think: 90 };
  const S = (n) => (v) => clampS(v, n);
  const list = (a, max, f) => arr(a).map(f).filter((x) => x !== null && x !== undefined && x !== '').slice(0, max);

  const FIX = {
    def: (v) => { const term = clampS(plain(v.term || v.w || v.t), 22); const mean = clampS(v.mean || v.m || v.d, 100); if (!term || !mean) return null; return { term, sub: clampS(v.sub, 30), mean, ex: clampS(v.ex, 80), not: clampS(v.not, 80) }; },
    key: (v) => { const t = clampS(v.t || v.text, 120); return t ? { t, note: clampS(v.note, 80) } : null; },
    big: (v) => { const w = clampS(plain(v.w || v.t), 16); return w ? { w, sub: clampS(v.sub, 60) } : null; },
    annot: (v) => {
      const code = !!v.code;
      const lines = code ? codeLines(v.lines, 12) : list(v.lines, 7, S(44));
      if (!lines || !lines.length) return null;
      const marks = list(v.marks, 5, (m) => { const q = code ? str(m && (m.q || m.t)).trim().slice(0, 60) : clampS(plain(m && (m.q || m.t)), 40); if (!q || !lines.some((l) => (code ? l : plain(l)).includes(q))) return null; return { q, k: /^[ucbh]$/.test(m.k) ? m.k : 'u', n: clampS(m.n, 46) }; });
      return { lines, marks, cap: clampS(v.cap, 40), code };
    },
    parse: (v) => { const segs = list(v.segs, 7, (g) => { const t = clampS(g && (g.t || g), 18); return t ? { t, r: clampS(g.r, 10) } : null; }); return segs.length >= 2 ? { segs, note: clampS(v.note, 80) } : null; },
    vocab: (v) => { const items = list(v.items, 8, (it) => { const w = clampS(it && it.w, 20); const m = clampS(it && it.m, 36); return w && m ? { w, m, h: clampS(it.h, 30) } : null; }); return items.length >= 2 ? { items } : null; },
    mnemo: (v) => { const parts = list(v.parts, 6, (x) => { const l = clampS(x && (x.l || x), 4); return l ? { l, w: clampS(x.w, 14) } : null; }); return parts.length >= 2 ? { key: clampS(v.key, 24), parts, hint: clampS(v.hint, 70) } : null; },
    map: (v) => {
      const nodes = list(v.nodes, 7, (n, i) => { const l = clampS(plain(n && (n.l || n)), 16); return l ? { id: str(n.id || 'n' + i), l } : null; });
      if (nodes.length < 2) return null;
      const ids = new Set(nodes.map((n) => n.id));
      const edges = list(v.edges, 9, (e) => (e && ids.has(str(e.a)) && ids.has(str(e.b)) && str(e.a) !== str(e.b) ? { a: str(e.a), b: str(e.b), l: clampS(plain(e.l), 10) } : null));
      return { nodes, edges };
    },
    tree: (v) => { const ch = list(v.ch, 5, (c) => { const l = clampS(c && (c.l || c), 18); return l ? { l, d: clampS(c.d, 40), ch: list(c.ch, 4, S(14)) } : null; }); return ch.length ? { root: clampS(v.root || v.l, 18) || '분류', ch } : null; },
    venn: (v) => { const a = clampS(v.a, 12), b = clampS(v.b, 12); if (!a || !b) return null; return { a, b, ao: list(v.ao, 3, S(16)), bo: list(v.bo, 3, S(16)), both: list(v.both, 3, S(14)) }; },
    chain: (v) => { const steps = list(v.steps, 5, (x) => { const l = clampS(x && (x.l || x), 34); return l ? { l, d: clampS(x.d, 50), via: clampS(x.via, 10), r: clampS(x.r, 6) } : null; }); return steps.length >= 2 ? { steps } : null; },
    flow: (v) => { const steps = list(v.steps, 6, (x) => { const l = clampS(x && (x.l || x), 30); return l ? { l, d: clampS(x.d, 54) } : null; }); return steps.length >= 2 ? { steps } : null; },
    cycle: (v) => { const steps = list(v.steps, 6, (x) => clampS(plain(x && (x.l || x)), 12)); return steps.length >= 3 ? { steps, c: clampS(plain(v.c), 10) } : null; },
    timeline: (v) => { const ev = list(v.ev || v.events, 6, (e) => { const l = clampS(e && e.l, 36); return l ? { t: clampS(e.t, 12), l, d: clampS(e.d, 46), hi: !!e.hi } : null; }); return ev.length >= 2 ? { ev } : null; },
    ba: (v) => { const b = list(v.b, 4, S(26)), a = list(v.a, 4, S(26)); return b.length && a.length ? { bl: clampS(v.bl, 10) || '전', al: clampS(v.al, 10) || '후', b, a, via: clampS(v.via, 14) } : null; },
    table: (v) => {
      // compact symbol grid (truth tables, element blocks, ledgers): up to 8 columns when every cell is <= 6 chars
      const rawCols = arr(v.cols).map((c) => plain(c).trim()).filter(Boolean);
      const rawRows = arr(v.rows).filter((r) => Array.isArray(r));
      const short = rawCols.length >= 5 && rawCols.every((c) => c.length <= 6) && rawRows.every((r) => r.every((c) => plain(c).trim().length <= 6));
      const cols = list(v.cols, short ? 8 : 4, S(short ? 6 : 14));
      if (cols.length < 2) return null;
      const rows = list(v.rows, short ? 9 : 6, (r) => { const rr = arr(r).slice(0, cols.length).map(S(short ? 6 : cols.length >= 4 ? 18 : 26)); while (rr.length < cols.length) rr.push(''); return rr.some(Boolean) ? rr : null; });
      const hiCells = short ? list(v.hiCells, 12, (rc) => (Array.isArray(rc) && rc.length === 2 ? [rc[0] | 0, rc[1] | 0] : null)) : [];
      return rows.length ? { cols, rows, hi: Number.isInteger(v.hi) ? v.hi : -1, compact: short, hiCells } : null;
    },
    proscons: (v) => { const pros = list(v.pros, 4, S(32)), cons = list(v.cons, 4, S(32)); return pros.length || cons.length ? { pl: clampS(v.pl, 8) || '장점', cl: clampS(v.cl, 8) || '단점', pros, cons } : null; },
    matrix: (v) => {
      const x = list(v.x, 3, S(10)), y = list(v.y, 3, S(10));
      if (x.length < 2 || y.length < 2) return null;
      const cells = y.map((_, r) => x.map((__, c) => clampS(arr(arr(v.cells)[r])[c], 32)));
      const hi = Array.isArray(v.hi) && v.hi.length === 2 ? [v.hi[0] | 0, v.hi[1] | 0] : null;
      return { x, y, cells, xl: clampS(v.xl, 14), yl: clampS(v.yl, 14), hi };
    },
    steps: (v) => { const code = !!v.code; const steps = list(v.steps, 6, (x) => { const t = code ? clampCode(x && (x.t || x), 120) : clampS(x && (x.t || x), 70); return t ? { t, n: clampS(x.n, 40) } : null; }); return steps.length ? { steps, ans: clampS(v.ans, 60), code } : null; },
    calc: (v) => { const rows = list(v.rows, 5, (x) => { const t = clampS(x && (x.t || x), 50); return t ? { t, n: clampS(x.n, 22) } : null; }); return rows.length ? { rows, ans: clampS(v.ans, 40) } : null; },
    plot: (v) => {
      const fns = list(v.fns, 3, (f) => { const src = str(f && (f.f || f)); try { compileExpr(src); return { f: src.slice(0, 120), l: clampS(f.l, 18) }; } catch (e) { return null; } });
      const x = Array.isArray(v.x) && v.x.length === 2 && num(v.x[0]) < num(v.x[1]) ? [num(v.x[0]), num(v.x[1])] : [-5, 5];
      const y = Array.isArray(v.y) && v.y.length === 2 && num(v.y[0]) < num(v.y[1]) ? [num(v.y[0]), num(v.y[1])] : null;
      const pts = list(v.pts, 5, (p) => (p && isFinite(num(p.x)) && isFinite(num(p.y)) ? { x: num(p.x), y: num(p.y), l: clampS(p.l, 14) } : null));
      if (!fns.length && pts.length < 2) return null;
      let mark = null;
      const m = v.mark;
      if (m && typeof m === 'object') {
        const k = m.k;
        if (k === 'cross' && fns.length >= 2) mark = { k, f: [cl(num(arr(m.f)[0], 0) | 0, 0, fns.length - 1), cl(num(arr(m.f)[1], 1) | 0, 0, fns.length - 1)] };
        else if ((k === 'tan' || k === 'move') && fns.length) mark = { k, f: cl(num(m.f, 0) | 0, 0, fns.length - 1), a: num(m.a, x[0]), b: num(m.b, x[1]), l: clampS(m.l, 16) };
        else if (k === 'shade' && fns.length) mark = { k, f: cl(num(m.f, 0) | 0, 0, fns.length - 1), a: num(m.a, x[0]), b: num(m.b, x[1]), l: clampS(m.l, 16) };
        else if (k === 'line' && Array.isArray(m.p) && m.p.length === 2) mark = { k, p: m.p.map((q) => [num(arr(q)[0], 0), num(arr(q)[1], 0)]), l: clampS(m.l, 16) };
        if (mark && mark.f && fns[0] && mark.f[0] === mark.f[1]) mark = null;
      }
      return { fns, x, y, pts, mark, xl: clampS(v.xl, 8), yl: clampS(v.yl, 8) };
    },
    chart: (v) => { const items = list(v.items, 8, (it) => (it && isFinite(num(it.v)) ? { l: clampS(it.l, 10), v: num(it.v) } : null)); if (items.length < 2) return null; const k = ['bar', 'line', 'pie'].includes(v.k) ? v.k : 'bar'; if (k === 'pie' && items.some((i) => i.v < 0)) return null; return { k, items, unit: clampS(v.unit, 8), hi: Number.isInteger(v.hi) ? v.hi : -1 }; },
    numline: (v) => {
      let min = num(v.min, NaN), max = num(v.max, NaN);
      const marks = list(v.marks, 6, (m) => (m && isFinite(num(m.v)) ? { v: num(m.v), l: clampS(m.l, 12) } : null));
      const range = v.range && isFinite(num(v.range.a)) && isFinite(num(v.range.b)) ? { a: num(v.range.a), b: num(v.range.b), ao: !!v.range.ao, bo: !!v.range.bo, l: clampS(v.range.l, 14) } : null;
      if (!isFinite(min) || !isFinite(max) || min >= max) { const all = marks.map((m) => m.v).concat(range ? [range.a, range.b] : []); if (!all.length) return null; min = Math.min(...all) - 1; max = Math.max(...all) + 1; }
      return { min, max, marks, range };
    },
    formula: (v) => {
      let terms = list(v.terms, 9, (t) => { const tt = str(t && (t.t !== undefined ? t.t : t)); return tt ? { t: tt.slice(0, 40), l: clampS(t.l, 12) } : null; });
      if (!terms.length && v.f) terms = [{ t: str(v.f).slice(0, 80), l: '' }];
      let n = 0; terms.forEach((t) => { if (t.l && ++n > 5) t.l = ''; });
      return terms.length ? { terms, note: clampS(v.note, 70) } : null;
    },
    struct: (v) => { const ch = list(v.ch, 6, (c) => { const l = clampS(c && (c.l || c), 16); return l ? { l, d: clampS(c.d, 36), ch: list(c.ch, 3, S(10)), hi: !!c.hi } : null; }); return ch.length ? { l: clampS(v.l, 20) || '전체', ch } : null; },
    stack: (v) => { const layers = list(v.layers, 6, (x) => { const l = clampS(x && (x.l || x), 18); return l ? { l, d: clampS(x.d, 36) } : null; }); return layers.length >= 2 ? { layers, ax: Array.isArray(v.ax) && v.ax.length === 2 ? v.ax.map(S(8)) : null } : null; },
    regions: (v) => { const cells = list(v.cells, 8, (c) => { const l = clampS(c && (c.l || c), 14); return l ? { l, d: clampS(c.d, 34), w: c.w === 2 ? 2 : 1, hi: !!c.hi } : null; }); return cells.length >= 2 ? { cells, cols: v.cols === 3 ? 3 : 2 } : null; },
    src: (v) => { const p = num(v.p, NaN) | 0; const q = clampS(v.q, 120); return p > 0 && q ? { p, q, note: clampS(v.note, 70) } : null; },
    fig: (v) => { const p = num(v.p, NaN) | 0; const labels = list(v.labels, 8, (x) => clampS(plain(x), 18)); return p > 0 && labels.length ? { p, labels, hide: v.hide !== false, note: clampS(v.note, 70) } : null; },
    mcq: (v) => { const opts = list(v.opts, 5, S(72)); const a = num(v.a, -1) | 0; if (opts.length < 2 || a < 0 || a >= opts.length) return null; return { q: clampS(v.q, 110), opts, a, why: clampS(v.why, 120), ctx: fixCtx(v.ctx), n: qNo(v.n) }; },
    ox: (v) => { const q = clampS(v.q, 110); const a = v.a === 'o' || v.a === 'O' ? true : v.a === 'x' || v.a === 'X' ? false : v.a; if (!q || typeof a !== 'boolean') return null; return { q, a, why: clampS(v.why, 120), ctx: fixCtx(v.ctx), n: qNo(v.n) }; },
    blank: (v) => { const t = clampS(v.t, 130); const blanks = (t.match(/\[\[(.+?)\]\]/g) || []).length; return t && blanks >= 1 && blanks <= 4 ? { t, why: clampS(v.why, 90), wrong: list(v.wrong, 3, S(30)), hint: clampS(v.hint, 90), ctx: fixCtx(v.ctx), n: qNo(v.n) } : null; },
    order: (v) => { const items = list(v.items, 6, S(30)); return items.length >= 3 && new Set(items).size === items.length ? { q: clampS(v.q, 80), items, why: clampS(v.why, 90) } : null; },
    match: (v) => { const pairs = list(v.pairs, 5, (pr) => (Array.isArray(pr) && pr.length >= 2 && str(pr[0]) && str(pr[1]) ? [clampS(pr[0], 16), clampS(pr[1], 22)] : null)); return pairs.length >= 3 ? { q: clampS(v.q, 80), pairs } : null; },
    recap: (v) => {
      const rows = list(v.rows, 8, (r) => (r && typeof r === 'object' && str(r.n) ? { n: clampS(plain(r.n), 22), k: clampS(r.k, 40), d: clampS(r.d, 130), p: num(r.p, 0) | 0, w: num(r.w, 2) | 0, trap: clampS(r.trap, 60) } : null));
      if (!rows.length) return null;
      const q = v.q && str(v.q.t) ? { t: clampS(v.q.t, 60), a: clampS(v.q.a, 80) } : null;
      return { rows, q, title: clampS(v.title, 20) };
    },
    cheat: (v) => { const sec = list(v.sec, 6, (s) => { const items = list(s && s.items, 8, S(120)); return items.length ? { h: clampS(s.h, 20), items } : null; }); return sec.length ? { sec } : null; },
  };
  function codeLines(a, max) {
    const out = [];
    for (const l of arr(a).slice(0, max)) { const c = clampCode(l, 64); if (c === null) return null; out.push(c); }
    while (out.length && !out[out.length - 1].trim()) out.pop();
    return out;
  }
  // quiz context: the passage / code / case the question is about
  function fixCtx(c) {
    if (!c) return null;
    if (typeof c === 'string' || Array.isArray(c)) c = { lines: arr(c) };
    const code = !!c.code;
    const lines = code ? codeLines(c.lines, 14) : list(c.lines, 12, S(140));
    return lines && lines.length ? { lines, code, cap: clampS(c.cap, 30) } : null;
  }
  const qNo = (n) => { const k = parseInt(n, 10); return k > 0 && k < 1000 ? k : 0; };
  const CHECK_TYPES = new Set(['mcq', 'ox', 'blank', 'order', 'match']);
  const ALIASES = { definition: 'def', keysentence: 'key', quote: 'key', passage: 'annot', annotate: 'annot', sentence: 'parse', breakdown: 'parse', glossary: 'vocab', words: 'vocab', mnemonic: 'mnemo', conceptmap: 'map', graph: 'plot', function: 'plot', hierarchy: 'tree', classify: 'tree', compare: 'table', grid: 'matrix', process: 'flow', procedure: 'flow', cause: 'chain', causeeffect: 'chain', time: 'timeline', beforeafter: 'ba', solution: 'steps', proof: 'steps', bar: 'chart', pie: 'chart', number: 'numline', equation: 'formula', diagram: 'struct', layers: 'stack', blocks: 'regions', source: 'src', figure: 'fig', labelfigure: 'fig', quiz: 'mcq', fill: 'blank', pairs: 'match', keyword: 'big' };

  function fixVisual(v) {
    if (!v || typeof v !== 'object') return null;
    let t = String(v.type || v.t || '').toLowerCase().replace(/[^a-z]/g, '');
    if (!FIX[t] && ALIASES[t]) t = ALIASES[t];
    if (!FIX[t]) return null;
    try { const out = FIX[t](v); if (out) out.type = t; return out; } catch (e) { return null; }
  }

  /** validate a list of shorts; returns {shorts, report:{dropped, repaired, fallback}} */
  function validateShorts(input, opts) {
    opts = opts || {};
    const report = { kept: 0, fallback: 0, dropped: 0, notes: [] };
    const out = [];
    for (const raw of arr(input)) {
      if (!raw || typeof raw !== 'object') { report.dropped++; continue; }
      const sh = {};
      sh.k = raw.k === 'q' || raw.k === 'r' ? raw.k : 'c';
      sh.c = arr(raw.c).map(str).filter(Boolean).slice(0, 4);
      sh.title = clampS(plain(raw.title), LIM.title);
      sh.lines = list(raw.lines, LIM.lines, S(LIM.line));
      sh.think = list(raw.think, 2, S(LIM.think));
      sh.tag = clampS(raw.tag, 10);
      if (raw.src && num(raw.src.p, 0) > 0) sh.src = { p: num(raw.src.p, 1) | 0, q: clampS(raw.src.q, 120) };
      const v = fixVisual(raw.v);
      if (v) sh.v = v;
      else if (raw.v) { report.fallback++; report.notes.push('visual "' + str(raw.v.type) + '" repaired to text layout'); }
      if (sh.v && CHECK_TYPES.has(sh.v.type)) sh.k = 'q';
      if (sh.k === 'q' && !sh.v) { report.dropped++; continue; } // a quiz without a working check is useless
      if (!sh.title) sh.title = sh.k === 'q' ? '확인 문제' : sh.v && sh.v.term ? sh.v.term : sh.lines.length ? plain(sh.lines[0]).slice(0, 20) : '';
      if (!sh.title && !sh.v && !sh.lines.length) { report.dropped++; continue; }
      if (!sh.v && sh.k === 'c') {
        // text-only fallback: a big keyword visual from the title
        sh.v = { type: 'big', w: clampS(plain(sh.title).split(/[\s,·:—-]/).filter(Boolean).sort((a, b) => b.length - a.length)[0] || sh.title, 14), sub: '' };
      }
      out.push(sh);
      report.kept++;
    }
    return { shorts: out, report };
  }

  /* ---------------- renderers ---------------- */
  // Each renderer: (v, D, ctx) -> html string, may push hooks into ctx.after / ctx.play
  // D(ms) -> style attr carrying the entrance delay (relative to the visual's start).
  const R = {};

  R.big = (v, D) => `<div class="v-big"><div class="big-w" data-a="pop" ${D(0)}><span class="pulse">${esc(v.w)}</span></div>${v.sub ? `<p class="big-sub" data-a="rise" ${D(220)}>${rich(v.sub)}</p>` : ''}</div>`;

  R.def = (v, D) => `<div class="v-def">
    <div class="def-term" data-a="rise" ${D(0)}><mark class="hl">${esc(v.term)}</mark>${v.sub ? `<span class="def-sub">${rich(v.sub)}</span>` : ''}</div>
    <p class="def-mean" data-a="rise" ${D(160)}>${rich(v.mean)}</p>
    ${v.ex ? `<p class="def-ex" data-a="rise" ${D(300)}><span class="tag-s">예</span><span>${rich(v.ex)}</span></p>` : ''}
    ${v.not ? `<div class="def-not" data-a="rise" ${D(440)}><span class="tag-s tag-n">혼동 주의</span><span>${rich(v.not)}</span></div>` : ''}
  </div>`;

  R.key = (v, D) => `<div class="v-key"><div class="key-bar" data-a="wipeY" ${D(0)}></div><p class="key-t" data-a="rise" ${D(80)}>${rich(v.t)}</p>${v.note ? `<p class="key-note" data-a="rise" ${D(320)}>${rich(v.note)}</p>` : ''}</div>`;

  R.annot = (v, D) => {
    let n = 0;
    const used = new Set();
    const notes = [];
    const eol = [];
    const lines = v.lines.map((ln, li) => {
      let h = esc(v.code ? ln : plain(ln));
      for (const m of v.marks) {
        if (used.has(m)) continue;
        const qe = esc(m.q);
        const at = h.indexOf(qe);
        if (at < 0 || /<[^>]*$/.test(h.slice(0, at))) continue;
        used.add(m);
        const k = ++n;
        if (m.n) notes.push({ k, n: m.n, kind: m.k });
        // code keeps its columns: the number goes to the end of the line instead of inside it
        h = h.slice(0, at) + `<span class="mk mk-${m.k}" data-k="${k}" style="--d2:${520 + k * 150}ms">${qe}${m.n && !v.code ? `<sup class="mk-n">${k}</sup>` : ''}</span>` + h.slice(at + qe.length);
        if (m.n && v.code) eol.push(k);
      }
      if (eol.length) { h += eol.map((k) => `<span class="mk-n eol">${k}</span>`).join(''); eol.length = 0; }
      return `<div class="an-line" data-a="rise" ${D(li * (v.code ? 50 : 80))}>${h || ' '}</div>`;
    }).join('');
    return `<div class="v-annot${v.code ? ' code' : ''}"><div class="an-box">${lines}${v.cap ? `<div class="an-cap" data-a="fade" ${D(300)}>${esc(v.cap)}</div>` : ''}</div>
      ${notes.length ? `<ol class="an-notes">${notes.map((x, i) => `<li data-a="rise" ${D(620 + i * 130)}><span class="an-k">${x.k}</span><span>${rich(x.n)}</span></li>`).join('')}</ol>` : ''}</div>`;
  };

  R.parse = (v, D) => `<div class="v-parse"><div class="ps-row">${v.segs.map((g, i) => `<div class="ps-seg c${i % 3}" data-a="rise" ${D(i * 110)}><span class="ps-t">${rich(g.t)}</span><span class="ps-u" data-a="growX" ${D(i * 110 + 200)}></span><span class="ps-r">${esc(g.r)}</span></div>`).join('')}</div>${v.note ? `<p class="ps-note" data-a="rise" ${D(v.segs.length * 110 + 200)}>${rich(v.note)}</p>` : ''}</div>`;

  R.vocab = (v, D, ctx) => {
    const id = uid();
    ctx.after.push((root) => {
      const box = root.querySelector('#' + id);
      if (!box) return;
      box.addEventListener('click', (e) => {
        const row = e.target.closest('.vc-row');
        const all = e.target.closest('.vc-all');
        if (all) { const open = !box.classList.contains('vc-open'); box.classList.toggle('vc-open', open); box.querySelectorAll('.vc-row').forEach((r) => r.classList.toggle('on', open)); all.textContent = open ? '다시 가리기' : '전부 보기'; return; }
        if (row) row.classList.toggle('on');
      });
    });
    return `<div class="v-vocab" id="${id}"><div class="vc-head" data-a="fade" ${D(0)}><span>뜻을 떠올리고 탭해서 확인</span><button class="vc-all" type="button">전부 보기</button></div>${v.items.map((it, i) => `<button type="button" class="vc-row" data-a="rise" ${D(60 + i * 70)}><span class="vc-w">${rich(it.w)}</span><span class="vc-m"><span class="vc-cover"></span><span class="vc-mt">${rich(it.m)}${it.h ? `<span class="vc-h">${rich(it.h)}</span>` : ''}</span></span></button>`).join('')}</div>`;
  };

  R.mnemo = (v, D) => `<div class="v-mnemo">${v.key ? `<div class="mn-key" data-a="pop" ${D(0)}>${esc(v.key)}</div>` : ''}<div class="mn-row">${v.parts.map((p, i) => `<div class="mn-tile" data-a="pop" ${D(120 + i * 110)}><span class="mn-l">${esc(p.l)}</span><span class="mn-w">${esc(p.w)}</span></div>`).join('')}</div>${v.hint ? `<p class="mn-hint" data-a="rise" ${D(160 + v.parts.length * 110)}>${rich(v.hint)}</p>` : ''}</div>`;

  /* ---- relations ---- */
  R.map = (v, D) => {
    const W = 342, n = v.nodes.length;
    const deg = {};
    v.nodes.forEach((x) => (deg[x.id] = 0));
    v.edges.forEach((e) => { deg[e.a]++; deg[e.b]++; });
    const hub = v.nodes.slice().sort((a, b) => deg[b.id] - deg[a.id])[0];
    const radial = deg[hub.id] >= Math.max(2, n - 2);
    const H = n <= 4 ? 250 : n <= 6 ? 300 : 330;
    const pos = {};
    const fs = 14;
    const box = (l, maxW) => { const ls = wrap(l, maxW, fs, 2); const w = Math.max(...ls.map((x) => tw(x, fs))) + 24; return { ls, w: Math.max(56, w), h: ls.length * 18 + 16 }; };
    if (radial) {
      pos[hub.id] = { x: W / 2, y: H / 2 };
      const others = v.nodes.filter((x) => x !== hub);
      const rx = 118, ry = H / 2 - 34;
      others.forEach((o, i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / others.length + (others.length === 2 ? Math.PI / 2 : 0); pos[o.id] = { x: W / 2 + rx * Math.cos(a), y: H / 2 + ry * Math.sin(a) }; });
    } else {
      // layered by BFS from nodes with no incoming edge
      const inc = {}; v.nodes.forEach((x) => (inc[x.id] = 0)); v.edges.forEach((e) => inc[e.b]++);
      const lvl = {}; const q = v.nodes.filter((x) => !inc[x.id]).map((x) => x.id);
      if (!q.length) q.push(v.nodes[0].id);
      q.forEach((id) => (lvl[id] = 0));
      for (let k = 0; k < q.length; k++) { const id = q[k]; v.edges.filter((e) => e.a === id).forEach((e) => { if (lvl[e.b] === undefined) { lvl[e.b] = lvl[id] + 1; q.push(e.b); } }); }
      v.nodes.forEach((x) => { if (lvl[x.id] === undefined) lvl[x.id] = 0; });
      let maxL = Math.max(...Object.values(lvl));
      // too many in a row -> spill
      const rows = [];
      v.nodes.forEach((x) => { (rows[lvl[x.id]] = rows[lvl[x.id]] || []).push(x); });
      const flat = []; rows.forEach((r) => { for (let k = 0; k < r.length; k += 3) flat.push(r.slice(k, k + 3)); });
      maxL = flat.length - 1;
      flat.forEach((r, ri) => r.forEach((x, ci) => { pos[x.id] = { x: (W * (ci + 1)) / (r.length + 1), y: maxL ? 32 + ((H - 64) * ri) / maxL : H / 2 }; }));
    }
    const B = {};
    v.nodes.forEach((x) => { B[x.id] = box(x.l, radial && x !== hub ? 96 : 110); });
    // keep boxes inside
    v.nodes.forEach((x) => { const p = pos[x.id], b = B[x.id]; p.x = cl(p.x, b.w / 2 + 2, W - b.w / 2 - 2); p.y = cl(p.y, b.h / 2 + 2, H - b.h / 2 - 2); });
    const clip = (p, q, b) => { const dx = q.x - p.x, dy = q.y - p.y; const sx = dx ? (b.w / 2 + 4) / Math.abs(dx) : Infinity, sy = dy ? (b.h / 2 + 4) / Math.abs(dy) : Infinity; const s = Math.min(sx, sy, 1); return { x: p.x + dx * s, y: p.y + dy * s }; };
    const mid = uid();
    let edges = '', labels = '';
    v.edges.forEach((e, i) => {
      const p = pos[e.a], q = pos[e.b];
      const s = clip(p, q, B[e.a]), t = clip(q, p, B[e.b]);
      edges += `<line x1="${s.x.toFixed(1)}" y1="${s.y.toFixed(1)}" x2="${t.x.toFixed(1)}" y2="${t.y.toFixed(1)}" class="mp-e" pathLength="1" data-a="draw" ${D(420 + i * 90)}/>` + arrowHead(t.x, t.y, Math.atan2(t.y - s.y, t.x - s.x), 'mp-ah', D(900 + i * 90));
      if (e.l) { const mx = (s.x + t.x) / 2, my = (s.y + t.y) / 2, w = tw(e.l, 13) + 12; labels += `<g data-a="fade" ${D(700 + i * 90)}><rect x="${(mx - w / 2).toFixed(1)}" y="${(my - 10).toFixed(1)}" width="${w.toFixed(1)}" height="20" rx="10" class="mp-lb"/><text x="${mx.toFixed(1)}" y="${(my + 4.5).toFixed(1)}" class="mp-lt">${esc(e.l)}</text></g>`; }
    });
    let nodes = '';
    v.nodes.forEach((x, i) => {
      const p = pos[x.id], b = B[x.id], isHub = radial && x === hub;
      nodes += `<g class="mp-n${isHub ? ' hub' : ''}" data-a="pop" ${D(isHub ? 0 : 120 + i * 80)}><rect x="${(p.x - b.w / 2).toFixed(1)}" y="${(p.y - b.h / 2).toFixed(1)}" width="${b.w.toFixed(1)}" height="${b.h}" rx="12"/>${b.ls.map((l, k) => `<text x="${p.x.toFixed(1)}" y="${(p.y - (b.ls.length - 1) * 9 + k * 18 + 5).toFixed(1)}">${esc(l)}</text>`).join('')}</g>`;
    });
    return `<svg class="v-svg v-map" viewBox="0 0 ${W} ${H}" role="img"><defs><marker id="${mid}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1L9 5L1 9" fill="none" stroke="#6B7684" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>${edges}${labels}${nodes}</svg>`;
  };

  R.tree = (v, D) => `<div class="v-tree"><div class="tr-root" data-a="pop" ${D(0)}>${esc(v.root)}</div><div class="tr-kids">${v.ch.map((c, i) => `<div class="tr-kid" data-a="rise" ${D(160 + i * 120)}><div class="tr-l">${esc(c.l)}</div>${c.d ? `<div class="tr-d">${rich(c.d)}</div>` : ''}${c.ch.length ? `<div class="tr-chips">${c.ch.map((g) => `<span>${esc(g)}</span>`).join('')}</div>` : ''}</div>`).join('')}</div></div>`;

  R.venn = (v, D) => {
    const reg = (items, cls) => `<div class="vn-items ${cls}">${items.map((t) => `<span>${esc(t)}</span>`).join('')}</div>`;
    return `<div class="v-venn"><div class="vn-heads" data-a="fade" ${D(0)}><span class="a">${esc(v.a)}</span><span class="m">공통</span><span class="b">${esc(v.b)}</span></div>
    <div class="vn-stage"><svg viewBox="0 0 342 220" class="vn-svg"><circle cx="118" cy="110" r="104" class="vn-a" data-a="draw" pathLength="1" ${D(60)}/><circle cx="224" cy="110" r="104" class="vn-b" data-a="draw" pathLength="1" ${D(200)}/></svg>
    <div class="vn-lay" data-a="fade" ${D(520)}>${reg(v.ao, 'l')}${reg(v.both, 'c')}${reg(v.bo, 'r')}</div></div></div>`;
  };

  const vchain = (steps, D, kind) => `<div class="v-chain ${kind}">${steps.map((s, i) => {
    const first = i === 0, last = i === steps.length - 1;
    const tag = kind === 'chain' ? (s.r || (first ? '원인' : last ? '결과' : '')) : String(i + 1);
    const arrow = i ? `<div class="ch-arrow" data-a="wipeY" ${D(i * 170 - 70)}><span class="ch-line"></span>${s.via ? `<span class="ch-via">${esc(s.via)}</span>` : ''}</div>` : '';
    return `${arrow}<div class="ch-card${last && kind === 'chain' ? ' end' : ''}" data-a="rise" ${D(i * 170)}>${tag ? `<span class="ch-tag">${esc(tag)}</span>` : ''}<div class="ch-body"><div class="ch-l">${rich(s.l)}</div>${s.d ? `<div class="ch-d">${rich(s.d)}</div>` : ''}</div></div>`;
  }).join('')}</div>`;
  R.chain = (v, D) => vchain(v.steps, D, 'chain');
  R.flow = (v, D) => vchain(v.steps, D, 'flow');

  R.table = (v, D) => v.compact ? `<div class="v-table compact" style="--n:${v.cols.length}"><div class="tb-row tb-h" data-a="fade" ${D(0)}>${v.cols.map((c) => `<div>${rich(c)}</div>`).join('')}</div>${v.rows.map((r, i) => `<div class="tb-row${i === v.hi ? ' hi' : ''}" data-a="rise" ${D(100 + i * 70)}>${r.map((c, k) => `<div${v.hiCells.some((h) => h[0] === i && h[1] === k) ? ' class="hc"' : ''}>${rich(c)}</div>`).join('')}</div>`).join('')}</div>` : `<div class="v-table c${v.cols.length}"><div class="tb-row tb-h" data-a="fade" ${D(0)}>${v.cols.map((c) => `<div>${rich(c)}</div>`).join('')}</div>${v.rows.map((r, i) => `<div class="tb-row${i === v.hi ? ' hi' : ''}" data-a="rise" ${D(120 + i * 110)}>${r.map((c) => `<div>${rich(c)}</div>`).join('')}</div>`).join('')}</div>`;

  R.proscons = (v, D) => `<div class="v-pc"><div class="pc-col pro" data-a="rise" ${D(0)}><div class="pc-h"><span class="pc-i">+</span>${esc(v.pl)}</div>${v.pros.map((t, i) => `<p data-a="rise" ${D(120 + i * 90)}>${rich(t)}</p>`).join('')}</div><div class="pc-col con" data-a="rise" ${D(160)}><div class="pc-h"><span class="pc-i">−</span>${esc(v.cl)}</div>${v.cons.map((t, i) => `<p data-a="rise" ${D(280 + i * 90)}>${rich(t)}</p>`).join('')}</div></div>`;

  R.matrix = (v, D) => {
    const cols = v.x.length;
    return `<div class="v-matrix">${v.yl || v.xl ? `<div class="mx-axes" data-a="fade" ${D(0)}>${v.yl ? `<span>↓ ${esc(v.yl)}</span>` : '<span></span>'}${v.xl ? `<span>${esc(v.xl)} →</span>` : ''}</div>` : ''}
    <div class="mx-grid" style="grid-template-columns: 64px repeat(${cols}, 1fr)"><div></div>${v.x.map((x) => `<div class="mx-xh" data-a="fade" ${D(60)}>${esc(x)}</div>`).join('')}
    ${v.y.map((y, r) => `<div class="mx-yh" data-a="fade" ${D(60)}>${esc(y)}</div>${v.cells[r].map((c, k) => `<div class="mx-c${v.hi && v.hi[0] === r && v.hi[1] === k ? ' hi' : ''}" data-a="pop" ${D(160 + (r * cols + k) * 90)}>${rich(c)}</div>`).join('')}`).join('')}</div></div>`;
  };

  /* ---- order & time ---- */
  R.cycle = (v, D) => {
    const W = 342, H = 300, cx = 171, cy = 150, r = 106, n = v.steps.length;
    const mid = uid();
    const ang = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
    let arcs = '', nodes = '';
    for (let i = 0; i < n; i++) {
      const a1 = ang(i) + 0.36, a2 = ang(i + 1) - 0.36;
      const p1 = [cx + r * Math.cos(a1), cy + r * Math.sin(a1)], p2 = [cx + r * Math.cos(a2), cy + r * Math.sin(a2)];
      arcs += `<path d="M${p1[0].toFixed(1)} ${p1[1].toFixed(1)} A${r} ${r} 0 0 1 ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}" class="cy-arc" pathLength="1" data-a="draw" ${D(150 + i * 140)}/>` + arrowHead(p2[0], p2[1], a2 + Math.PI / 2, 'cy-ah', D(150 + i * 140 + 560));
      const x = cx + r * Math.cos(ang(i)), y = cy + r * Math.sin(ang(i));
      const ls = wrap(v.steps[i], 84, 14, 2);
      const w = Math.max(62, Math.max(...ls.map((l) => tw(l, 14))) + 22), h = ls.length * 18 + 16;
      const bx = cl(x - w / 2, 2, W - w - 2), by = cl(y - h / 2, 2, H - h - 2);
      nodes += `<g class="cy-n" data-a="pop" ${D(i * 140)}><rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${w.toFixed(1)}" height="${h}" rx="12"/><text class="cy-i" x="${(bx + 12).toFixed(1)}" y="${(by - 5).toFixed(1)}">${i + 1}</text>${ls.map((l, k) => `<text x="${(bx + w / 2).toFixed(1)}" y="${(by + 22 + k * 18).toFixed(1)}">${esc(l)}</text>`).join('')}</g>`;
    }
    const center = v.c ? `<g data-a="pop" ${D(n * 140 + 100)}><circle cx="${cx}" cy="${cy}" r="44" class="cy-c"/>${wrap(v.c, 70, 15, 2).map((l, k, all) => `<text x="${cx}" y="${cy + 5 - (all.length - 1) * 9 + k * 18}" class="cy-ct">${esc(l)}</text>`).join('')}</g>` : '';
    return `<svg class="v-svg v-cycle" viewBox="0 0 ${W} ${H}"><defs><marker id="${mid}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M1 1L8 5L1 9" fill="none" stroke="#0A5FC4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>${arcs}${center}${nodes}</svg>`;
  };

  R.timeline = (v, D) => `<div class="v-tl"><div class="tl-rail" data-a="wipeY" ${D(0)}></div>${v.ev.map((e, i) => `<div class="tl-ev${e.hi ? ' hi' : ''}" data-a="rise" ${D(120 + i * 140)}><div class="tl-t">${esc(e.t)}</div><div class="tl-dot"><span class="${e.hi ? 'pulse' : ''}"></span></div><div class="tl-b"><div class="tl-l">${rich(e.l)}</div>${e.d ? `<div class="tl-d">${rich(e.d)}</div>` : ''}</div></div>`).join('')}</div>`;

  R.ba = (v, D) => `<div class="v-ba"><div class="ba-col b" data-a="rise" ${D(0)}><div class="ba-h">${esc(v.bl)}</div>${v.b.map((t) => `<p>${rich(t)}</p>`).join('')}</div><div class="ba-mid" data-a="pop" ${D(260)}><span class="ba-ar">→</span>${v.via ? `<span class="ba-via">${esc(v.via)}</span>` : ''}</div><div class="ba-col a" data-a="rise" ${D(420)}><div class="ba-h">${esc(v.al)}</div>${v.a.map((t) => `<p>${rich(t)}</p>`).join('')}</div></div>`;

  R.steps = (v, D, ctx) => {
    const id = uid();
    const n = v.steps.length;
    const show = n >= 3 ? 1 : n; // with 3+ steps the learner reveals one at a time
    ctx.after.push((root) => {
      const box = root.querySelector('#' + id);
      if (!box) return;
      const btn = box.querySelector('.st-next');
      if (!btn) return;
      btn.addEventListener('click', () => {
        const hidden = box.querySelectorAll('.st-row.hide, .st-ans.hide');
        if (hidden[0]) reveal(hidden[0]);
        const left = box.querySelectorAll('.st-row.hide, .st-ans.hide').length;
        if (!left) ctl(); else btn.querySelector('b').textContent = String(n - box.querySelectorAll('.st-row.hide').length) + '/' + n;
        root.dispatchEvent(new CustomEvent('tg:refit', { bubbles: true }));
      });
      // a revealed row leaves the entrance system so it shows at once (no replay of its entrance delay)
      const reveal = (x) => { x.removeAttribute('data-a'); x.style.removeProperty('--d'); x.classList.remove('hide'); x.classList.add('reveal'); };
      const ctl = () => { const c = box.querySelector('.st-ctl'); if (c) c.remove(); };
      box.querySelector('.st-all') && box.querySelector('.st-all').addEventListener('click', () => { box.querySelectorAll('.hide').forEach(reveal); ctl(); root.dispatchEvent(new CustomEvent('tg:refit', { bubbles: true })); });
    });
    return `<div class="v-steps${v.code ? ' code' : ''}" id="${id}">${v.steps.map((s, i) => `<div class="st-row${i >= show ? ' hide' : ''}" data-a="rise" ${D(i * 150)}><span class="st-n">${i + 1}</span><div class="st-b"><div class="st-t">${v.code ? `<code>${esc(s.t)}</code>` : rich(s.t)}</div>${s.n ? `<div class="st-note">${rich(s.n)}</div>` : ''}</div></div>`).join('')}
      ${v.ans ? `<div class="st-ans${show < n ? ' hide' : ''}" data-a="pop" ${D(n * 150)}><span class="st-al">답</span><span class="pulse">${rich(v.ans)}</span></div>` : ''}
      ${show < n ? `<div class="st-ctl" data-a="fade" ${D(300)}><button type="button" class="st-next">다음 단계 <b>${show}/${n}</b></button><button type="button" class="st-all">전부 보기</button></div>` : ''}</div>`;
  };

  R.calc = (v, D) => `<div class="v-calc">${v.rows.map((r, i) => `<div class="cc-row" data-a="rise" ${D(i * 160)}><span class="cc-eq">${i ? '=' : ''}</span><span class="cc-t"><span class="m">${mathHTML(r.t)}</span></span>${r.n ? `<span class="cc-n">${rich(r.n)}</span>` : ''}</div>`).join('')}${v.ans ? `<div class="cc-ans" data-a="pop" ${D(v.rows.length * 160 + 60)}><span class="pulse"><span class="m">${mathHTML(v.ans)}</span></span></div>` : ''}</div>`;

  /* ---- quantity & math ---- */
  function niceStep(span, target) { const raw = span / Math.max(1, target); const p = Math.pow(10, Math.floor(Math.log10(raw))); const m = raw / p; return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p; }
  const fmt = (n) => { if (Math.abs(n) < 1e-9) return '0'; const r = Math.round(n * 1000) / 1000; return String(r).replace('-', '−'); };

  R.plot = (v, D0, ctx) => {
    // the whole build (curves -> moving point -> reveal) must finish ~1.8s after the short enters
    const K = Math.min(1, Math.max(0.5, (1450 - (ctx.v0 || 0)) / 1150));
    const D = (ms) => D0(ms * K);
    D.t = (ms, dur) => D0.t(ms * K, dur * K);
    const W = 342, H = 300, L = 30, Rr = 12, T = 12, Bm = 26;
    const fs = v.fns.map((f) => compileExpr(f.f));
    const [x0, x1] = v.x;
    let y0, y1;
    if (v.y) [y0, y1] = v.y;
    else {
      const ys = [];
      fs.forEach((f) => { for (let k = 0; k <= 120; k++) { const y = f(x0 + ((x1 - x0) * k) / 120); if (isFinite(y)) ys.push(y); } });
      v.pts.forEach((p) => ys.push(p.y));
      ys.sort((a, b) => a - b);
      if (!ys.length) { y0 = -5; y1 = 5; } else {
        y0 = ys[Math.floor(ys.length * 0.03)]; y1 = ys[Math.ceil(ys.length * 0.97) - 1];
        if (y1 - y0 < 1e-6) { y0 -= 1; y1 += 1; }
        const pad = (y1 - y0) * 0.12; y0 -= pad; y1 += pad;
        if (y0 > 0 && y0 < (y1 - y0) * 0.6) y0 = -(y1 - y0) * 0.06;
        if (y1 < 0 && -y1 < (y1 - y0) * 0.6) y1 = (y1 - y0) * 0.06;
      }
    }
    const X = (x) => L + ((x - x0) / (x1 - x0)) * (W - L - Rr);
    const Y = (y) => T + ((y1 - y) / (y1 - y0)) * (H - T - Bm);
    const inY = (y) => y >= y0 - (y1 - y0) * 0.02 && y <= y1 + (y1 - y0) * 0.02;
    // grid + ticks
    let g = '';
    const sx = niceStep(x1 - x0, 6), sy = niceStep(y1 - y0, 5);
    for (let x = Math.ceil(x0 / sx) * sx; x <= x1 + 1e-9; x += sx) { g += `<line x1="${X(x).toFixed(1)}" x2="${X(x).toFixed(1)}" y1="${T}" y2="${H - Bm}" class="pl-g"/>`; if (Math.abs(x) > 1e-9) g += `<text x="${X(x).toFixed(1)}" y="${H - Bm + 17}" class="pl-tk">${fmt(x)}</text>`; }
    for (let y = Math.ceil(y0 / sy) * sy; y <= y1 + 1e-9; y += sy) { g += `<line x1="${L}" x2="${W - Rr}" y1="${Y(y).toFixed(1)}" y2="${Y(y).toFixed(1)}" class="pl-g"/>`; if (Math.abs(y) > 1e-9) g += `<text x="${L - 6}" y="${(Y(y) + 4.5).toFixed(1)}" class="pl-tk r">${fmt(y)}</text>`; }
    const ax0 = cl(X(0), L, W - Rr), ay0 = cl(Y(0), T, H - Bm);
    const axes = `<line x1="${L}" x2="${W - Rr}" y1="${ay0.toFixed(1)}" y2="${ay0.toFixed(1)}" class="pl-ax"/><line x1="${ax0.toFixed(1)}" x2="${ax0.toFixed(1)}" y1="${T}" y2="${H - Bm}" class="pl-ax"/>${x0 < 0 && x1 > 0 && y0 < 0 && y1 > 0 ? `<text x="${(ax0 - 6).toFixed(1)}" y="${(ay0 + 15).toFixed(1)}" class="pl-tk r">0</text>` : ''}<text x="${W - Rr}" y="${(ay0 - 6).toFixed(1)}" class="pl-al r">${esc(v.xl || 'x')}</text><text x="${(ax0 + 6).toFixed(1)}" y="${T + 12}" class="pl-al">${esc(v.yl || 'y')}</text>`;
    const pathOf = (f, a, b, n) => {
      let d = '', pen = false, py = null;
      for (let k = 0; k <= n; k++) {
        const x = a + ((b - a) * k) / n, y = f(x);
        if (!isFinite(y) || !inY(y) || (py !== null && Math.abs(y - py) > (y1 - y0) * 0.8)) { pen = false; py = isFinite(y) ? y : null; continue; }
        d += (pen ? 'L' : 'M') + X(x).toFixed(1) + ' ' + Y(y).toFixed(1);
        pen = true; py = y;
      }
      return d;
    };
    const COLORS = ['#0A5FC4', '#191F28', '#6B7684'];
    let curves = '', clabels = '';
    fs.forEach((f, i) => {
      curves += `<path d="${pathOf(f, x0, x1, 260)}" class="pl-c" stroke="${COLORS[i]}" pathLength="1" data-a="draw" ${D.t(i * 120, 520)}/>`;
      if (v.fns[i].l) {
        // label at the rightmost visible sample
        let lx = null, ly = null;
        for (let k = 100; k >= 0; k--) { const x = x0 + ((x1 - x0) * (0.12 + 0.82 * k / 100)); const y = f(x); if (isFinite(y) && y > y0 + (y1 - y0) * 0.1 && y < y1 - (y1 - y0) * 0.08) { lx = X(x); ly = Y(y); break; } }
        if (lx !== null) { const w = tw(v.fns[i].l, 13) + 12; const bx = cl(lx - w + 4, L + 2, W - Rr - w); const by = cl(ly - 30 + i * 4, T, H - Bm - 22); clabels += `<g data-a="fade" ${D(520 + i * 120)}><rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${w.toFixed(1)}" height="21" rx="7" class="pl-lb"/><text x="${(bx + w / 2).toFixed(1)}" y="${(by + 15).toFixed(1)}" class="pl-lt" fill="${COLORS[i]}">${esc(v.fns[i].l)}</text></g>`; }
      }
    });
    let marks = '';
    const dot = (x, y, cls, delay, label) => {
      const px = X(x), py = Y(y);
      const lw = label ? tw(label, 13) + 12 : 0;
      const lx = cl(px + 10, L, W - Rr - lw), ly = cl(py - 30, T, H - Bm - 22);
      return `<g data-a="pop" ${D(delay)}><circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="5.5" class="${cls}"/></g>${label ? `<g data-a="fade" ${D.t(delay + 120, 320)}><rect x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" width="${lw.toFixed(1)}" height="21" rx="7" class="pl-lb"/><text x="${(lx + lw / 2).toFixed(1)}" y="${(ly + 15).toFixed(1)}" class="pl-lt">${esc(label)}</text></g>` : ''}`;
    };
    v.pts.forEach((p, i) => { marks += dot(p.x, p.y, 'pl-pt', 700 + i * 100, p.l); });
    const m = v.mark;
    const mover = (f, a, b, delay, dur) => {
      const n = 36, kf = [];
      for (let k = 0; k <= n; k++) { const x = a + ((b - a) * k) / n; const y = f(x); if (isFinite(y) && inY(y)) kf.push({ transform: `translate(${X(x).toFixed(1)}px, ${Y(y).toFixed(1)}px)` }); }
      if (kf.length < 2) return '';
      const id = uid();
      ctx.play.push((root) => { const el = root.querySelector('#' + id); if (el && el.animate) { const an = el.animate(kf, { duration: dur * K, delay: ctx.v0 + delay * K, easing: 'cubic-bezier(.45,.05,.3,1)', fill: 'backwards' }); ctx.anims.push(an); } });
      return `<g data-a="fade" ${D.t(delay, 200)}><circle id="${id}" r="6.5" class="pl-mv" style="transform:${kf[kf.length - 1].transform}"/></g>`;
    };
    if (m && m.k === 'cross') {
      const f = fs[m.f[0]], gg = fs[m.f[1]];
      const roots = [];
      const N = 600;
      let pd = null, px = null;
      for (let k = 0; k <= N; k++) {
        const x = x0 + ((x1 - x0) * k) / N, d = f(x) - gg(x);
        if (isFinite(d) && pd !== null && isFinite(pd) && (d === 0 || pd * d < 0)) {
          let a = px, b = x;
          for (let it = 0; it < 50; it++) { const c = (a + b) / 2, dc = f(c) - gg(c); if ((f(a) - gg(a)) * dc <= 0) b = c; else a = c; }
          const r = (a + b) / 2;
          if (Math.abs(f(r) - gg(r)) < 1e-4 * (1 + Math.abs(f(r))) && !roots.some((q) => Math.abs(q - r) < (x1 - x0) / 200)) roots.push(r);
        }
        pd = d; px = x;
      }
      roots.slice(0, 3).forEach((r, i) => {
        const y = f(r);
        if (!inY(y)) return;
        const lab = m.l || `(${fmt(r)}, ${fmt(y)})`;
        if (i === 0) marks += mover(f, x0 + (x1 - x0) * 0.02, r, 450, 650);
        marks += `<g data-a="fade" ${D(1050 + i * 120)}><line x1="${X(r).toFixed(1)}" x2="${X(r).toFixed(1)}" y1="${Y(y).toFixed(1)}" y2="${ay0.toFixed(1)}" class="pl-guide"/><line x1="${ax0.toFixed(1)}" x2="${X(r).toFixed(1)}" y1="${Y(y).toFixed(1)}" y2="${Y(y).toFixed(1)}" class="pl-guide"/></g>`;
        marks += `<circle cx="${X(r).toFixed(1)}" cy="${Y(y).toFixed(1)}" r="12" class="pl-ring pulse-r" data-a="fade" ${D(1050)}/>`;
        marks += dot(r, y, 'pl-hit', 1050 + i * 120, i === 0 ? lab : `(${fmt(r)}, ${fmt(y)})`);
      });
    } else if (m && m.k === 'move') {
      marks += mover(fs[m.f], cl(m.a, x0, x1), cl(m.b, x0, x1), 450, 700);
      const y = fs[m.f](cl(m.b, x0, x1));
      if (isFinite(y) && inY(y) && m.l) marks += dot(cl(m.b, x0, x1), y, 'pl-hit', 1150, m.l);
    } else if (m && m.k === 'tan') {
      const f = fs[m.f], a = cl(m.a, x0, x1), h = (x1 - x0) * 1e-4;
      const y = f(a), s = (f(a + h) - f(a - h)) / (2 * h);
      if (isFinite(y) && isFinite(s)) {
        const span = (x1 - x0) * 0.32;
        const xa = a - span, xb = a + span;
        marks += `<line x1="${X(xa).toFixed(1)}" y1="${Y(y - s * span).toFixed(1)}" x2="${X(xb).toFixed(1)}" y2="${Y(y + s * span).toFixed(1)}" class="pl-tan" pathLength="1" data-a="draw" ${D(700)}/>`;
        marks += dot(a, y, 'pl-hit', 600, m.l || `기울기 ${fmt(s)}`);
      }
    } else if (m && m.k === 'shade') {
      const f = fs[m.f], a = cl(Math.min(m.a, m.b), x0, x1), b = cl(Math.max(m.a, m.b), x0, x1);
      let d = `M${X(a).toFixed(1)} ${ay0.toFixed(1)}`;
      for (let k = 0; k <= 80; k++) { const x = a + ((b - a) * k) / 80; const y = cl(f(x), y0, y1); if (isFinite(y)) d += `L${X(x).toFixed(1)} ${Y(y).toFixed(1)}`; }
      d += `L${X(b).toFixed(1)} ${ay0.toFixed(1)}Z`;
      marks = `<path d="${d}" class="pl-shade" data-a="wipe" ${D(550)}/>` + marks;
      if (m.l) { const xm = (a + b) / 2, ym = f(xm) / 2; if (isFinite(ym)) marks += `<g data-a="fade" ${D(900)}><text x="${X(xm).toFixed(1)}" y="${Y(ym).toFixed(1)}" class="pl-sl">${esc(m.l)}</text></g>`; }
    } else if (m && m.k === 'line') {
      const [[ax, ay], [bx, by]] = m.p;
      if (ax !== bx) {
        const sl = (by - ay) / (bx - ax), F = (x) => ay + sl * (x - ax);
        marks += `<line x1="${X(x0).toFixed(1)}" y1="${Y(F(x0)).toFixed(1)}" x2="${X(x1).toFixed(1)}" y2="${Y(F(x1)).toFixed(1)}" class="pl-tan" pathLength="1" data-a="draw" ${D(550)}/>`;
      } else marks += `<line x1="${X(ax).toFixed(1)}" y1="${T}" x2="${X(ax).toFixed(1)}" y2="${H - Bm}" class="pl-tan" pathLength="1" data-a="draw" ${D(550)}/>`;
      marks += dot(ax, ay, 'pl-pt', 450, '') + dot(bx, by, 'pl-pt', 550, m.l);
    }
    const clipId = uid();
    return `<svg class="v-svg v-plot" viewBox="0 0 ${W} ${H}"><defs><clipPath id="${clipId}"><rect x="${L}" y="${T - 2}" width="${W - L - Rr}" height="${H - T - Bm + 4}"/></clipPath></defs><g data-a="fade" ${D(0)}>${g}</g><g data-a="fade" ${D(80)}>${axes}</g><g clip-path="url(#${clipId})">${curves}</g>${marks}${clabels}</svg>`;
  };

  R.chart = (v, D) => {
    const W = 342, n = v.items.length;
    const fmtv = (x) => (Math.round(x * 100) / 100).toLocaleString('ko-KR') + (v.unit || '');
    if (v.k === 'pie') {
      const tot = v.items.reduce((s, i) => s + i.v, 0) || 1;
      const C = ['#0A5FC4', '#064489', '#7FB3EE', '#B0B8C1', '#FFD43B', '#C9E2FF', '#6B7684', '#191F28'];
      const r = 70, cx = 92, cy = 100, circ = 2 * Math.PI * r;
      let acc = 0, segs = '', leg = '';
      v.items.forEach((it, i) => {
        const frac = it.v / tot;
        segs += `<circle cx="${cx}" cy="${cy}" r="${r}" class="pie-s" stroke="${C[i % C.length]}" stroke-dasharray="${(frac * circ).toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-acc * circ).toFixed(2)}" data-a="fade" ${D(i * 130)}/>`;
        acc += frac;
        leg += `<g data-a="rise" ${D(200 + i * 110)}><rect x="196" y="${22 + i * 22}" width="12" height="12" rx="3" fill="${C[i % C.length]}"/><text x="216" y="${33 + i * 22}" class="ch-lg">${esc(it.l)} <tspan class="ch-lgv">${Math.round(frac * 100)}%</tspan></text></g>`;
      });
      const H = Math.max(200, 40 + n * 22);
      return `<svg class="v-svg v-chart" viewBox="0 0 ${W} ${H}"><g transform="rotate(-90 ${cx} ${cy})">${segs}</g><circle cx="${cx}" cy="${cy}" r="44" fill="#fff"/><text x="${cx}" y="${cy + 6}" class="pie-c">${esc(v.unit ? '단위 ' + v.unit : '')}</text>${leg}</svg>`;
    }
    const H = 240, L = 10, Rr = 10, T = 26, Bm = 44;
    const max = Math.max(0, ...v.items.map((i) => i.v)), min = Math.min(0, ...v.items.map((i) => i.v));
    const Y = (y) => T + ((max - y) / (max - min || 1)) * (H - T - Bm);
    const bw = (W - L - Rr) / n;
    let out = `<line x1="${L}" x2="${W - Rr}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" class="pl-ax" data-a="fade" ${D(0)}/>`;
    let pts = [];
    v.items.forEach((it, i) => {
      const cx = L + bw * (i + 0.5);
      const hi = v.hi === i;
      const ls = wrap(it.l, bw - 4, 13, 2);
      out += ls.map((l, k) => `<text x="${cx.toFixed(1)}" y="${H - Bm + 18 + k * 16}" class="ch-x${hi ? ' hi' : ''}" data-a="fade" ${D(80)}>${esc(l)}</text>`).join('');
      if (v.k === 'bar') {
        const y = Y(Math.max(0, it.v)), h = Math.abs(Y(it.v) - Y(0));
        const w = Math.min(46, bw * 0.62);
        out += `<rect x="${(cx - w / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" rx="6" class="ch-bar${v.hi >= 0 && !hi ? ' dim' : ''}" data-a="grow" ${D(140 + i * 90)}/>`;
        out += `<text x="${cx.toFixed(1)}" y="${(it.v >= 0 ? y - 8 : y + h + 16).toFixed(1)}" class="ch-v${hi ? ' hi' : ''}" data-a="fade" ${D(420 + i * 90)}>${esc(fmtv(it.v))}</text>`;
      } else pts.push([cx, Y(it.v), it.v, hi]);
    });
    if (v.k === 'line') {
      out += `<polyline points="${pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" class="ch-line" pathLength="1" data-a="draw" ${D.t(160, 1000)}/>`;
      pts.forEach((p, i) => { out += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${p[3] ? 6 : 4.5}" class="ch-pt${p[3] ? ' hi' : ''}" data-a="pop" ${D(300 + i * 110)}/><text x="${p[0].toFixed(1)}" y="${(p[1] - 11).toFixed(1)}" class="ch-v${p[3] ? ' hi' : ''}" data-a="fade" ${D(360 + i * 110)}>${esc(fmtv(p[2]))}</text>`; });
    }
    return `<svg class="v-svg v-chart" viewBox="0 0 ${W} ${H}">${out}</svg>`;
  };

  R.numline = (v, D) => {
    const W = 342, L = 18, Rr = 18;
    const X = (x) => L + ((x - v.min) / (v.max - v.min)) * (W - L - Rr);
    // stack mark labels above the line so close marks never collide
    const ms = v.marks.map((m) => ({ m, x: X(cl(m.v, v.min, v.max)), w: m.l ? tw(m.l, 14) + 10 : 0 })).sort((a, b) => a.x - b.x);
    const lanes = [];
    ms.forEach((o) => { let k = 0; while (lanes[k] !== undefined && lanes[k] > o.x - o.w / 2 - 4) k++; lanes[k] = o.x + o.w / 2; o.lane = k; });
    const nl = Math.max(1, lanes.length);
    const y = 34 + nl * 24;
    const H = y + 72;
    const st = niceStep(v.max - v.min, 8);
    let ticks = '';
    for (let x = Math.ceil(v.min / st) * st; x <= v.max + 1e-9; x += st) ticks += `<line x1="${X(x).toFixed(1)}" x2="${X(x).toFixed(1)}" y1="${y - 6}" y2="${y + 6}" class="nl-tk"/><text x="${X(x).toFixed(1)}" y="${y + 24}" class="pl-tk">${fmt(x)}</text>`;
    let rg = '';
    if (v.range) {
      const a = X(cl(v.range.a, v.min, v.max)), b = X(cl(v.range.b, v.min, v.max));
      rg = `<line x1="${a.toFixed(1)}" x2="${b.toFixed(1)}" y1="${y}" y2="${y}" class="nl-rg" pathLength="1" data-a="draw" ${D(300)}/>`;
      if (v.range.a > v.min) rg += `<circle cx="${a.toFixed(1)}" cy="${y}" r="6.5" class="nl-end${v.range.ao ? ' open' : ''}" data-a="pop" ${D(260)}/>`;
      if (v.range.b < v.max) rg += `<circle cx="${b.toFixed(1)}" cy="${y}" r="6.5" class="nl-end${v.range.bo ? ' open' : ''}" data-a="pop" ${D(700)}/>`;
      if (v.range.l) { const w = tw(v.range.l, 14) + 16, cx = cl((a + b) / 2, w / 2, W - w / 2); rg += `<g data-a="fade" ${D(800)}><rect x="${(cx - w / 2).toFixed(1)}" y="${y + 36}" width="${w.toFixed(1)}" height="24" rx="8" class="nl-rb"/><text x="${cx.toFixed(1)}" y="${y + 52.5}" class="nl-rl">${esc(v.range.l)}</text></g>`; }
    }
    let mk = '';
    ms.forEach((o, i) => {
      const ly = y - 18 - o.lane * 24;
      mk += `<g data-a="pop" ${D(500 + i * 120)}>${o.lane ? `<line x1="${o.x.toFixed(1)}" x2="${o.x.toFixed(1)}" y1="${y - 6}" y2="${ly + 4}" class="nl-lead"/>` : ''}<circle cx="${o.x.toFixed(1)}" cy="${y}" r="5.5" class="nl-m"/>${o.m.l ? `<text x="${cl(o.x, o.w / 2, W - o.w / 2).toFixed(1)}" y="${ly}" class="nl-ml">${esc(o.m.l)}</text>` : ''}</g>`;
    });
    const mid = uid();
    return `<svg class="v-svg v-numline" viewBox="0 0 ${W} ${H}"><defs><marker id="${mid}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M1 1L9 5L1 9" fill="none" stroke="#191F28" stroke-width="1.6"/></marker></defs><line x1="4" x2="${W - 4}" y1="${y}" y2="${y}" class="nl-ax" marker-end="url(#${mid})" marker-start="url(#${mid})" data-a="wipe" ${D(0)}/><g data-a="fade" ${D(120)}>${ticks}</g>${rg}${mk}</svg>`;
  };

  R.formula = (v, D, ctx) => {
    const id = uid();
    ctx.after.push((root) => layoutFormula(root.querySelector('#' + id)));
    const labeled = v.terms.filter((t) => t.l).length;
    return `<div class="v-formula" id="${id}"><div class="fm-up"></div><div class="fm-main" data-a="pop" ${D(0)}><span class="fm-row">${v.terms.map((t, i) => `<span class="fm-t${t.l ? ' lab' : ''}" data-i="${i}"><span class="m">${mathHTML(t.t)}</span></span>`).join('')}</span></div><div class="fm-dn"></div>
      <svg class="fm-lines" data-a="fade" ${D(380)}></svg>${v.terms.map((t, i) => (t.l ? `<span class="fm-lab" data-for="${i}" data-a="rise" ${D(420 + i * 90)}>${esc(t.l)}</span>` : '')).join('')}
      ${v.note ? `<p class="fm-note" data-a="rise" ${D(500 + labeled * 90)}>${rich(v.note)}</p>` : ''}</div>`;
  };
  function layoutFormula(box) {
    if (!box || !box.offsetWidth) return;
    const main = box.querySelector('.fm-main');
    // shrink formula font to fit width
    let fs = 44;
    main.style.fontSize = fs + 'px';
    const row = main.querySelector('.fm-row');
    while (row.offsetWidth > box.clientWidth - 8 && fs > 20) { fs -= 2; main.style.fontSize = fs + 'px'; }
    const labs = [...box.querySelectorAll('.fm-lab')];
    const up = box.querySelector('.fm-up'), dn = box.querySelector('.fm-dn');
    const hasUp = labs.length >= 3;
    up.style.height = hasUp ? '46px' : '0px';
    dn.style.height = labs.length ? '46px' : '0px';
    const bw = box.clientWidth;
    const mainTop = main.offsetTop, mainBot = main.offsetTop + main.offsetHeight;
    const rows = { up: [], dn: [] };
    labs.forEach((lab, k) => {
      const t = box.querySelector(`.fm-t[data-i="${lab.dataset.for}"]`);
      const cx = t.offsetLeft + t.offsetWidth / 2;
      const where = hasUp && k % 2 === 1 ? 'up' : 'dn';
      rows[where].push({ lab, t, cx, w: lab.offsetWidth });
    });
    let lines = '';
    for (const where of ['up', 'dn']) {
      const r = rows[where].sort((a, b) => a.cx - b.cx);
      // place centered under terms, then push apart
      r.forEach((o) => { o.x = cl(o.cx - o.w / 2, 0, bw - o.w); });
      for (let k = 1; k < r.length; k++) if (r[k].x < r[k - 1].x + r[k - 1].w + 6) r[k].x = r[k - 1].x + r[k - 1].w + 6;
      for (let k = r.length - 1; k >= 0; k--) { const lim = k === r.length - 1 ? bw - r[k].w : r[k + 1].x - 6 - r[k].w; if (r[k].x > lim) r[k].x = Math.max(0, lim); }
      r.forEach((o) => {
        const y = where === 'up' ? up.offsetTop + 4 : dn.offsetTop + 46 - o.lab.offsetHeight - 2;
        o.lab.style.left = o.x + 'px';
        o.lab.style.top = y + 'px';
        const lx = o.x + o.w / 2;
        const ty = where === 'up' ? mainTop + 4 : mainBot - 4;
        const ly = where === 'up' ? y + o.lab.offsetHeight + 2 : y - 2;
        lines += `<path d="M${o.cx.toFixed(1)} ${ty} L${lx.toFixed(1)} ${ly}" /><circle cx="${o.cx.toFixed(1)}" cy="${ty}" r="2.5"/>`;
      });
    }
    const svg = box.querySelector('.fm-lines');
    svg.setAttribute('viewBox', `0 0 ${bw} ${box.offsetHeight}`);
    svg.style.width = bw + 'px'; svg.style.height = box.offsetHeight + 'px';
    svg.innerHTML = lines;
  }

  /* ---- space & structure ---- */
  R.struct = (v, D) => `<div class="v-struct" data-a="pop" ${D(0)}><div class="sx-l">${esc(v.l)}</div><div class="sx-grid${v.ch.length <= 2 ? ' one' : ''}">${v.ch.map((c, i) => `<div class="sx-c${c.hi ? ' hi' : ''}" data-a="rise" ${D(200 + i * 110)}><div class="sx-cl">${esc(c.l)}</div>${c.d ? `<div class="sx-cd">${rich(c.d)}</div>` : ''}${c.ch.length ? `<div class="sx-sub">${c.ch.map((g) => `<span>${esc(g)}</span>`).join('')}</div>` : ''}</div>`).join('')}</div></div>`;

  R.stack = (v, D) => `<div class="v-stack${v.ax ? ' ax' : ''}">${v.ax ? `<div class="sk-ax" data-a="fade" ${D(0)}><span>${esc(v.ax[0])}</span><i></i><span>${esc(v.ax[1])}</span></div>` : ''}<div class="sk-layers">${v.layers.map((l, i) => `<div class="sk-l s${Math.min(5, Math.round((i * 5) / Math.max(1, v.layers.length - 1)))}" data-a="rise" ${D(i * 120)}><span class="sk-n">${esc(l.l)}</span>${l.d ? `<span class="sk-d">${rich(l.d)}</span>` : ''}</div>`).join('')}</div></div>`;

  R.regions = (v, D) => `<div class="v-regions" style="grid-template-columns:repeat(${v.cols},1fr)">${v.cells.map((c, i) => `<div class="rg-c${c.hi ? ' hi' : ''}" style="grid-column:span ${Math.min(c.w, v.cols)}" data-a="pop" ${D(i * 100)}><div class="rg-l">${esc(c.l)}</div>${c.d ? `<div class="rg-d">${rich(c.d)}</div>` : ''}</div>`).join('')}</div>`;

  /* ---- source ---- */
  R.src = (v, D, ctx) => {
    const id = uid();
    ctx.after.push((root) => {
      const el = root.querySelector('#' + id);
      if (!el || el.dataset.done) return;
      el.dataset.done = '1';
      const done = (res) => {
        const cite = `<blockquote class="sr-cite">“${esc(plain(v.q))}”<cite>p.${v.p}</cite></blockquote>`;
        if (!res) { el.querySelector('.sr-wrap').outerHTML = cite; root.dispatchEvent(new CustomEvent('tg:refit', { bubbles: true })); return; }
        const clip = el.querySelector('.sr-clip');
        clip.classList.remove('loading');
        clip.style.aspectRatio = res.w + ' / ' + res.h;
        clip.innerHTML = `<img alt="원문 p.${v.p}" src="${res.url}">${(res.boxes || (res.box ? [res.box] : [])).map((b) => `<span class="sr-hl" style="left:${(b.x * 100).toFixed(2)}%;top:${(b.y * 100).toFixed(2)}%;width:${(b.w * 100).toFixed(2)}%;height:${(b.h * 100).toFixed(2)}%"></span>`).join('')}`;
        const pg = document.createElement('span'); pg.className = 'sr-pg'; pg.textContent = 'p.' + v.p; clip.parentNode.appendChild(pg);
        root.dispatchEvent(new CustomEvent('tg:refit', { bubbles: true }));
      };
      if (!ctx.source) return done(null);
      Promise.resolve().then(() => ctx.source(v.p, plain(v.q))).then(done, () => done(null));
    });
    return `<div class="v-src" id="${id}"><div class="sr-wrap" data-a="pop" ${D(0)}><div class="sr-clip loading"></div></div>${v.note ? `<p class="sr-note" data-a="rise" ${D(300)}>${rich(v.note)}</p>` : ''}</div>`;
  };

  /* fig: the material's own figure, its labels numbered on the picture; hide -> labels covered, tap to recall */
  R.fig = (v, D, ctx) => {
    const id = uid();
    ctx.after.push((root) => {
      const el = root.querySelector('#' + id);
      if (!el || el.dataset.done) return;
      el.dataset.done = '1';
      const reveal = (k) => { el.querySelectorAll(`[data-k="${k}"]`).forEach((x) => x.classList.add('on')); };
      el.addEventListener('click', (e) => {
        const t = e.target.closest('[data-k]');
        if (t) { reveal(t.dataset.k); return; }
        if (e.target.closest('.fg-all')) { el.querySelectorAll('[data-k]').forEach((x) => x.classList.add('on')); e.target.closest('.fg-all').remove(); }
      });
      const done = (res) => {
        const stage = el.querySelector('.fg-stage');
        if (!res) { stage.outerHTML = `<div class="fg-none">p.${v.p}의 그림을 떠올려 보세요</div>`; root.dispatchEvent(new CustomEvent('tg:refit', { bubbles: true })); return; }
        stage.classList.remove('loading');
        stage.style.aspectRatio = res.w + ' / ' + res.h;
        stage.innerHTML = `<img alt="p.${v.p} 그림" src="${res.url}">` + (res.pins || []).map((b) => `<button type="button" class="fg-pin${v.hide ? ' cover' : ''}" data-k="${b.i + 1}" style="left:${(b.x * 100).toFixed(2)}%;top:${(b.y * 100).toFixed(2)}%;width:${(b.w * 100).toFixed(2)}%;height:${(b.h * 100).toFixed(2)}%"><span>${b.i + 1}</span></button>`).join('');
        // labels not found on the picture keep their number in the legend only
        root.dispatchEvent(new CustomEvent('tg:refit', { bubbles: true }));
      };
      if (!ctx.figure) return done(null);
      Promise.resolve().then(() => ctx.figure(v.p, v.labels)).then(done, () => done(null));
    });
    return `<div class="v-fig${v.hide ? ' hidelab' : ''}" id="${id}"><div class="fg-wrap" data-a="pop" ${D(0)}><div class="fg-stage loading"></div><span class="sr-pg">p.${v.p}</span></div>
      <div class="fg-leg">${v.labels.map((l, i) => `<button type="button" class="fg-li" data-k="${i + 1}" data-a="rise" ${D(260 + i * 70)}><span class="fg-n">${i + 1}</span><span class="fg-t"><span class="fg-cv"></span><span class="fg-tx">${esc(l)}</span></span></button>`).join('')}</div>
      ${v.hide ? `<div class="fg-ctl" data-a="fade" ${D(400)}><span>번호를 보고 이름을 떠올린 뒤 탭</span><button type="button" class="fg-all">전부 보기</button></div>` : ''}${v.note ? `<p class="sr-note" data-a="rise" ${D(500)}>${rich(v.note)}</p>` : ''}</div>`;
  };

  /* ---- check (quizzes) ---- */
  function ctxBox(c, D) {
    if (!c) return '';
    return `<div class="qz-ctx${c.code ? ' code' : ''}" data-a="rise" ${D(0)}>${c.lines.map((l) => `<div class="an-line">${c.code ? esc(l) || ' ' : rich(l)}</div>`).join('')}${c.cap ? `<div class="an-cap">${esc(c.cap)}</div>` : ''}</div>`;
  }
  const qNum = (v) => (v.n ? `<span class="qz-no">${v.n}번</span>` : '');
  function quizDone(root, ok, ctx) { if (ctx && ctx.onAnswer) ctx.onAnswer(!!ok); root.dispatchEvent(new CustomEvent('tg:refit', { bubbles: true })); }
  R.blank = (v, D, ctx) => {
    const id = uid();
    let k = 0;
    const html = rich(v.t).replace(/\[\[(.+?)\]\]/g, (_, a) => `<button type="button" class="bl-b" data-k="${k++}"><span class="bl-a">${a}</span></button>`);
    ctx.after.push((root) => {
      const box = root.querySelector('#' + id);
      box.addEventListener('click', (e) => {
        const b = e.target.closest('.bl-b');
        if (!b || b.classList.contains('on')) return;
        b.classList.add('on');
        if (!box.querySelector('.bl-b:not(.on)')) { const w = box.querySelector('.qz-why'); if (w) w.hidden = false; const sc = box.querySelector('.bl-self'); if (sc) sc.hidden = false; root.dispatchEvent(new CustomEvent('tg:refit', { bubbles: true })); }
      });
      const sc = box.querySelector('.bl-self');
      if (sc) sc.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b || sc.classList.contains('done')) return;
        sc.classList.add('done');
        sc.querySelectorAll('button').forEach((o) => { o.disabled = true; o.classList.toggle('on', o === b); });
        quizDone(root, b.dataset.ok === '1', ctx);
      });
    });
    return `<div class="v-quiz v-blank" id="${id}">${ctxBox(v.ctx, D)}<p class="bl-hint" data-a="fade" ${D(0)}>${qNum(v)}빈칸을 떠올린 뒤 탭해서 확인</p><p class="bl-t" data-a="rise" ${D(100)}>${html}</p>${v.why ? `<p class="qz-why ok" hidden><b>포인트</b>${rich(v.why)}</p>` : ''}<div class="bl-self" hidden><span>떠올린 답이</span><button type="button" data-ok="1">맞았어요</button><button type="button" data-ok="0">틀렸어요</button></div></div>`;
  };
  R.order = (v, D, ctx) => {
    const id = uid();
    const idx = v.items.map((_, i) => i);
    let seed = hash(v.items.join('|'));
    for (let i = idx.length - 1; i > 0; i--) { seed = (seed * 1103515245 + 12345) >>> 0; const j = seed % (i + 1); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    if (idx.every((x, i) => x === i)) idx.reverse();
    ctx.after.push((root) => {
      const box = root.querySelector('#' + id);
      let seq = [];
      box.addEventListener('click', (e) => {
        const b = e.target.closest('.od-b');
        if (b && !box.classList.contains('done')) {
          const i = +b.dataset.i;
          if (seq.includes(i)) { seq = seq.filter((x) => x !== i); } else seq.push(i);
          box.querySelectorAll('.od-b').forEach((o) => { const p = seq.indexOf(+o.dataset.i); o.querySelector('.od-n').textContent = p >= 0 ? p + 1 : ''; o.classList.toggle('sel', p >= 0); });
          if (seq.length === v.items.length) {
            box.classList.add('done');
            const ok = seq.every((x, k) => x === k);
            box.querySelectorAll('.od-b').forEach((o) => { const i2 = +o.dataset.i; o.disabled = true; o.classList.remove('sel'); o.classList.add(seq.indexOf(i2) === i2 ? 'right' : 'wrong'); });
            const w = box.querySelector('.qz-why');
            w.classList.add(ok ? 'ok' : 'no'); w.querySelector('b').textContent = ok ? '정답' : '정답 순서';
            const ans = w.querySelector('.od-ans');
            ans.hidden = ok;
            ans.textContent = ok ? '' : v.items.map((t) => plain(t)).join(' → ');
            w.hidden = false;
            quizDone(root, ok, ctx);
          }
        }
      });
    });
    return `<div class="v-quiz v-order" id="${id}"><p class="qz-q" data-a="rise" ${D(0)}>${rich(v.q || '맞는 순서대로 탭하세요')}</p><div class="od-list">${idx.map((i, k) => `<button type="button" class="od-b" data-i="${i}" data-a="rise" ${D(120 + k * 90)}><span class="od-n"></span><span class="qz-t">${rich(v.items[i])}</span></button>`).join('')}</div><div class="qz-why" hidden><b></b><span class="od-ans"></span>${v.why ? `<span class="qz-why-t">${rich(v.why)}</span>` : ''}</div></div>`;
  };
  R.match = (v, D, ctx) => {
    const id = uid();
    const n = v.pairs.length;
    const rIdx = v.pairs.map((_, i) => i);
    let seed = hash(v.pairs.map((p) => p[1]).join('|'));
    for (let i = n - 1; i > 0; i--) { seed = (seed * 1103515245 + 12345) >>> 0; const j = seed % (i + 1); [rIdx[i], rIdx[j]] = [rIdx[j], rIdx[i]]; }
    if (rIdx.every((x, i) => x === i)) rIdx.push(rIdx.shift());
    ctx.after.push((root) => {
      const box = root.querySelector('#' + id);
      let selL = null, miss = 0, got = 0;
      box.addEventListener('click', (e) => {
        const b = e.target.closest('.mt-b');
        if (!b || b.classList.contains('right') || box.classList.contains('done')) return;
        if (b.dataset.s === 'l') { box.querySelectorAll('.mt-b.l').forEach((o) => o.classList.remove('sel')); b.classList.add('sel'); selL = b; return; }
        if (!selL) { b.classList.add('nudge'); setTimeout(() => b.classList.remove('nudge'), 400); return; }
        if (selL.dataset.i === b.dataset.i) {
          got++;
          [selL, b].forEach((o) => { o.classList.remove('sel'); o.classList.add('right'); o.disabled = true; o.querySelector('.mt-n').textContent = got; });
          selL = null;
          if (got === n) { box.classList.add('done'); const w = box.querySelector('.qz-why'); w.classList.add(miss ? 'no' : 'ok'); w.querySelector('b').textContent = miss ? `완료 · 실수 ${miss}번` : '완벽해요'; w.hidden = false; quizDone(root, !miss, ctx); }
        } else {
          miss++;
          b.classList.add('wrong'); selL.classList.add('wrong');
          const a = selL;
          setTimeout(() => { b.classList.remove('wrong'); a.classList.remove('wrong'); }, 650);
        }
      });
    });
    return `<div class="v-quiz v-match" id="${id}"><p class="qz-q" data-a="rise" ${D(0)}>${rich(v.q || '짝을 이어 보세요: 왼쪽 → 오른쪽')}</p><div class="mt-grid"><div class="mt-col">${v.pairs.map((p, i) => `<button type="button" class="mt-b l" data-s="l" data-i="${i}" data-a="rise" ${D(120 + i * 80)}><span class="mt-n"></span><span>${rich(p[0])}</span></button>`).join('')}</div><div class="mt-col">${rIdx.map((i, k) => `<button type="button" class="mt-b r" data-s="r" data-i="${i}" data-a="rise" ${D(160 + k * 80)}><span class="mt-n"></span><span>${rich(v.pairs[i][1])}</span></button>`).join('')}</div></div><p class="qz-why" hidden><b></b></p></div>`;
  };

  /* ---- wrap-up ---- */
  R.recap = (v, D) => `<div class="v-recap">${v.q ? `<div class="rc-q" data-a="rise" ${D(0)}><span class="rc-qk">아까 질문</span><p>${rich(v.q.t)}</p>${v.q.a ? `<p class="rc-qa"><b>답</b>${rich(v.q.a)}</p>` : ''}</div>` : ''}<ul class="rc-rows">${v.rows.map((r, i) => `<li class="rc-row${r.w >= 3 ? ' core' : ''}" data-a="rise" ${D((v.q ? 260 : 0) + i * 180)}><div class="rc-top"><b class="rc-n">${r.w >= 3 ? '<i class="rc-star" aria-label="핵심">★</i>' : ''}${esc(r.n)}</b>${r.p ? `<span class="rc-p">p.${r.p}</span>` : ''}</div>${r.k ? `<p class="rc-k" data-a="fade" ${D((v.q ? 260 : 0) + i * 180 + 420)}>${rich(r.k)}</p>` : ''}${r.d ? `<p class="rc-d">${rich(r.d)}</p>` : ''}${r.trap ? `<p class="rc-trap"><span>함정</span>${rich(r.trap)}</p>` : ''}</li>`).join('')}</ul></div>`;
  R.cheat = (v, D) => `<div class="v-cheat">${v.sec.map((s, i) => `<section class="cs-sec" data-a="rise" ${D(i * 140)}>${s.h ? `<h4>${esc(s.h)}</h4>` : ''}<ul>${s.items.map((t) => { const k = str(t).indexOf(':'); return `<li>${k > 0 && k < 24 ? `<b>${rich(t.slice(0, k))}</b><span>${rich(t.slice(k + 1))}</span>` : rich(t)}</li>`; }).join('')}</ul></section>`).join('')}</div>`;


  /* =====================================================================
     1203 LAYER — bespoke per-PDF scenes, layout zones, choreography,
     1203 quiz, feed controller, generation pipeline.
     Everything above this line is the A1 core (rich text, TeX-lite,
     expression parser, validator for the fallback primitives and their
     renderers). It is kept as the FALLBACK when a model SVG is missing
     or broken, and for quizzes / recap UI.
     ===================================================================== */
  const VERSION = '1203.1';
  const SVGNS = 'http://www.w3.org/2000/svg';
  const reduce = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const normK = (s) => plain(s).toLowerCase().replace(/[\s.,·:;!?'"“”‘’()\[\]{}~\-–—_/\\|]+/g, '');

  /* ---------------- colour → theme token ---------------- */
  const NAMED = { black: '#000', white: '#fff', red: '#f00', green: '#080', blue: '#00f', yellow: '#ff0', orange: '#fa0', gray: '#888', grey: '#888', navy: '#008', purple: '#808', pink: '#f9c', skyblue: '#8cf', lightgray: '#ddd', lightgrey: '#ddd', darkgray: '#555', silver: '#ccc', gold: '#fd4', teal: '#088', crimson: '#d14', tomato: '#f64' };
  function parseColor(s) {
    s = String(s || '').trim().toLowerCase();
    if (NAMED[s]) s = NAMED[s];
    let m;
    if ((m = s.match(/^#([0-9a-f]{3,8})$/))) {
      let h = m[1];
      if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
      if (h.length !== 6 && h.length !== 8) return null;
      return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
    }
    if ((m = s.match(/^rgba?\(([^)]+)\)$/))) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat); if (p.length < 3 || p.some((x) => !isFinite(x))) return null; return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; }
    if ((m = s.match(/^hsla?\(([^)]+)\)$/))) {
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
      if (p.length < 3) return null;
      const h = (((p[0] % 360) + 360) % 360) / 360, sat = p[1] / 100, l = p[2] / 100;
      const q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat, pp = 2 * l - q;
      const f = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? pp + (q - pp) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? pp + (q - pp) * (2 / 3 - t) * 6 : pp; };
      return { r: f(h + 1 / 3) * 255, g: f(h) * 255, b: f(h - 1 / 3) * 255, a: p.length > 3 ? p[3] : 1 };
    }
    return null;
  }
  /* a literal colour from the model becomes a theme token, so the same SVG is right in light and dark */
  function colorToken(val, isText) {
    const s = String(val || '').trim();
    if (!s) return null;
    if (/^none$|^transparent$/i.test(s)) return 'none';
    if (/^currentcolor$/i.test(s)) return 'currentColor';
    if (/^var\(--tge-[a-z-]+\)$/.test(s)) return s;
    const c = parseColor(s);
    if (!c) return null;
    if (c.a < 0.05) return 'none';
    const r = c.r / 255, g = c.g / 255, b = c.b / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    let h = 0;
    if (d) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; }
    if (isText) {
      if (l > 0.86) return 'var(--tge-on-accent)';
      if (sat < 0.18 || l < 0.18) return l < 0.42 ? 'var(--tge-ink)' : 'var(--tge-muted)';
      if (h < 20 || h >= 335) return 'var(--tge-bad)';
      if (h < 70) return 'var(--tge-hl-text, #B78A00)';
      return 'var(--tge-accent)';
    }
    if (l > 0.965) return sat > 0.3 && h >= 180 && h < 270 ? 'var(--tge-accent-soft)' : 'var(--tge-box)';
    if (sat < 0.14 || l < 0.16) {
      if (l < 0.3) return 'var(--tge-ink)';
      if (l < 0.62) return 'var(--tge-muted)';
      if (l < 0.82) return 'var(--tge-grey)';
      return 'var(--tge-line)';
    }
    const soft = l > 0.8;
    if (h < 18 || h >= 335) return soft ? 'var(--tge-bad-soft)' : 'var(--tge-bad)';
    if (h < 70) return soft ? 'var(--tge-hl-soft)' : 'var(--tge-hl)';
    if (h < 175) return soft ? 'var(--tge-accent-soft)' : 'var(--tge-accent-fill)'; // one blue: green → blue (design lead #7, #50)
    return soft ? (l > 0.9 ? 'var(--tge-accent-soft)' : 'var(--tge-pale)') : 'var(--tge-accent-fill)';
  }

  /* ---------------- SVG sanitizer ---------------- */
  const SVG_EL = { svg: 'svg', g: 'g', path: 'path', rect: 'rect', circle: 'circle', ellipse: 'ellipse', line: 'line', polyline: 'polyline', polygon: 'polygon', text: 'text', tspan: 'tspan', textpath: 'textPath', defs: 'defs', marker: 'marker', lineargradient: 'linearGradient', radialgradient: 'radialGradient', stop: 'stop', clippath: 'clipPath', title: 'title', desc: 'desc', use: 'use' };
  const TEXTY = new Set(['text', 'tspan', 'textPath', 'title', 'desc']);
  const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);
  const A_NUM = ['x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'fx', 'fy', 'refX', 'refY', 'markerWidth', 'markerHeight', 'startOffset', 'pathLength'];
  const A_LIST = ['dx', 'dy']; // number lists
  const A_ENUM = {
    'text-anchor': /^(start|middle|end)$/, 'dominant-baseline': /^(auto|middle|central|hanging|alphabetic|text-before-edge|text-after-edge|mathematical|ideographic)$/, 'alignment-baseline': /^(auto|middle|central|hanging|alphabetic|baseline)$/,
    'font-weight': /^(normal|bold|bolder|lighter|[1-9]00)$/, 'font-style': /^(normal|italic)$/, 'stroke-linecap': /^(butt|round|square)$/, 'stroke-linejoin': /^(miter|round|bevel)$/,
    'fill-rule': /^(nonzero|evenodd)$/, 'clip-rule': /^(nonzero|evenodd)$/, orient: /^(auto|auto-start-reverse|-?\d+(\.\d+)?)$/, markerUnits: /^(strokeWidth|userSpaceOnUse)$/, gradientUnits: /^(userSpaceOnUse|objectBoundingBox)$/, clipPathUnits: /^(userSpaceOnUse|objectBoundingBox)$/,
    spreadMethod: /^(pad|reflect|repeat)$/, lengthAdjust: /^(spacing|spacingAndGlyphs)$/, 'text-decoration': /^(none|underline|line-through)$/, visibility: /^(visible|hidden)$/,
  };
  const A_OPAC = ['opacity', 'fill-opacity', 'stroke-opacity', 'stop-opacity'];
  const ROLE_CLASSES = new Set(['ink', 'muted', 'grey', 'line', 'surface', 'paper', 'accent', 'accent-soft', 'pale', 'hl', 'hl-soft', 'good', 'good-soft', 'bad', 'bad-soft', 'on-accent', 'on-hl', 'on-ink', 'none',
    's-ink', 's-muted', 's-grey', 's-line', 's-accent', 's-pale', 's-hl', 's-good', 's-bad', 's-surface', 's-paper', 'dash', 'thin', 'thick',
    't-title', 't-big', 't-label', 't-body', 't-cap', 't-num', 't-math', 't-serif', 't-mono', 'mid', 'end', 'b']);
  const ANIMS = { draw: 'draw', pop: 'pop', fade: 'fade', rise: 'rise', slide: 'slide', grow: 'grow', growx: 'growx', 'grow-x': 'growx', sweep: 'sweep', count: 'count', move: 'move', 'move-along': 'move', movealong: 'move', type: 'fade', appear: 'fade', none: 'none' };
  const LOOPS = new Set(['pulse', 'float', 'wobble', 'blink', 'ring', 'flow']);
  const STYLE_OK = { fill: 'paint', stroke: 'paint', 'stop-color': 'paint', 'stroke-width': 'num', opacity: 'op', 'fill-opacity': 'op', 'stroke-opacity': 'op', 'stop-opacity': 'op', 'font-size': 'fs', 'font-weight': 'enum', 'text-anchor': 'enum', 'dominant-baseline': 'enum', 'letter-spacing': 'num', 'stroke-dasharray': 'dash', 'stroke-linecap': 'enum', 'stroke-linejoin': 'enum', 'font-style': 'enum' };
  const MAX_SVG = 14000, MAX_NODES = 420;
  let SCN = 0;

  /**
   * sanitizeSVG(markup) -> {svg: clean markup string, vb:[x,y,w,h], alt, nodes, steps, notes} | null
   * Whitelist only: no script, no event handlers, no foreignObject/image/a/style elements, no external
   * hrefs, no url() except url(#local-id). Colours → theme tokens. Ids are made unique per scene.
   */
  function sanitizeSVG(src, opts) {
    opts = opts || {};
    const notes = [];
    src = String(src || '').trim();
    if (!src || src.length > MAX_SVG * 1.6) return null;
    // tolerate a fenced or escaped string
    src = src.replace(/^```(?:svg|xml|html)?\s*/i, '').replace(/```$/, '').trim();
    if (!/^<svg[\s>]/i.test(src)) { const k = src.search(/<svg[\s>]/i); if (k < 0) return null; src = src.slice(k); }
    let doc;
    try { doc = new DOMParser().parseFromString('<!doctype html><html><body>' + src + '</body></html>', 'text/html'); } catch (e) { return null; }
    const inSvg = doc.body && doc.body.querySelector('svg');
    if (!inSvg) return null;
    const pre = 'tgs' + (++SCN) + '-';
    const ids = new Map();
    inSvg.querySelectorAll('[id]').forEach((n) => { const id = n.getAttribute('id'); if (/^[A-Za-z_][\w.-]{0,40}$/.test(id) && !ids.has(id)) ids.set(id, pre + id.replace(/\./g, '_')); });
    const refId = (v) => { const m = String(v || '').trim().match(/^url\(\s*['"]?#([\w.-]+)['"]?\s*\)$/) || String(v || '').trim().match(/^#([\w.-]+)$/); return m && ids.has(m[1]) ? ids.get(m[1]) : null; };
    // viewBox
    let vb = String(inSvg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(parseFloat);
    if (vb.length !== 4 || vb.some((x) => !isFinite(x)) || vb[2] <= 0 || vb[3] <= 0) {
      const w = parseFloat(inSvg.getAttribute('width')), h = parseFloat(inSvg.getAttribute('height'));
      vb = isFinite(w) && isFinite(h) && w > 20 && h > 20 ? [0, 0, w, h] : [0, 0, 360, 300];
      notes.push('viewBox missing → ' + vb.join(' '));
    }
    vb = [cl(vb[0], -4000, 4000), cl(vb[1], -4000, 4000), cl(vb[2], 60, 1600), cl(vb[3], 40, 2400)];
    // text must land >= 13px on a ~330px wide zone: scale min font with the viewBox width
    const minFs = Math.max(13, Math.round(13 * vb[2] / 330 * 10) / 10);
    let nodes = 0, steps = 0, hasStep = false;
    const out = document.createElementNS(SVGNS, 'svg');
    const numOk = (v) => { const n = parseFloat(v); return isFinite(n) ? String(Math.round(cl(n, -20000, 20000) * 100) / 100) : null; };
    function fontSize(v) { const n = parseFloat(String(v).replace(/px$/, '')); if (!isFinite(n)) return null; return String(cl(n, minFs, 72)); }
    function cleanStyle(st, tag) {
      const keep = [];
      String(st || '').split(';').forEach((d) => {
        const k = d.indexOf(':'); if (k < 0) return;
        const p = d.slice(0, k).trim().toLowerCase(), v = d.slice(k + 1).trim();
        const kind = STYLE_OK[p];
        if (!kind || /url\s*\(|expression|javascript|@import|\\/i.test(v) && !(kind === 'paint' && refId(v))) return;
        if (kind === 'paint') { const r = refId(v) ? `url(#${refId(v)})` : colorToken(v, TEXTY.has(tag) && p === 'fill'); if (r) keep.push(p + ':' + r); }
        else if (kind === 'num') { const n = numOk(v); if (n !== null) keep.push(p + ':' + n + 'px'); }
        else if (kind === 'op') { const n = parseFloat(v); if (isFinite(n)) keep.push(p + ':' + cl(n, 0, 1)); }
        else if (kind === 'fs') { const n = fontSize(v); if (n) keep.push('font-size:' + n + 'px'); }
        else if (kind === 'dash') { if (/^[\d.,\s]+$|^none$/.test(v)) keep.push(p + ':' + v); }
        else if (kind === 'enum') { const re = A_ENUM[p]; if (!re || re.test(v)) keep.push(p + ':' + v); }
      });
      return keep;
    }
    function walk(src, dst, depth, parentTag) {
      for (const ch of Array.from(src.childNodes)) {
        if (ch.nodeType === 3) { if (TEXTY.has(parentTag) && ch.nodeValue) dst.appendChild(document.createTextNode(ch.nodeValue.replace(/\s+/g, ' ').slice(0, 200))); continue; }
        if (ch.nodeType !== 1) continue;
        const tag = SVG_EL[ch.localName.toLowerCase()];
        if (!tag || tag === 'svg' || depth > 14) { if (!tag) notes.push('dropped <' + ch.localName + '>'); continue; }
        if (++nodes > MAX_NODES) return;
        const el = document.createElementNS(SVGNS, tag);
        const styles = [];
        let fs = null;
        for (const at of Array.from(ch.attributes)) {
          const name = at.name, low = name.toLowerCase(), v = at.value;
          if (/^on/i.test(name) || /javascript:|data:|expression\(/i.test(v)) continue;
          if (A_NUM.includes(name) || A_NUM.map((x) => x.toLowerCase()).includes(low)) { const real = A_NUM.find((x) => x.toLowerCase() === low); if (real === 'pathLength') continue; const n = numOk(v); if (n !== null && !(['width', 'height', 'r', 'rx', 'ry'].includes(real) && parseFloat(n) < 0)) el.setAttribute(real, n); continue; }
          if (A_LIST.includes(low)) { const parts = v.trim().split(/[\s,]+/).map(numOk).filter((x) => x !== null).slice(0, 40); if (parts.length) el.setAttribute(low, parts.join(' ')); continue; }
          if (low === 'd') { if (v.length <= 6000 && /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]*$/.test(v)) el.setAttribute('d', v); else notes.push('bad path data'); continue; }
          if (low === 'points') { if (v.length <= 3000 && /^[0-9eE.,+\-\s]*$/.test(v)) el.setAttribute('points', v); continue; }
          if (low === 'transform' || low === 'gradienttransform') { if (v.length <= 300 && /^(\s*(translate|scale|rotate|matrix|skewX|skewY)\s*\([-+0-9eE.,\s]*\)\s*,?)*\s*$/.test(v)) el.setAttribute(low === 'transform' ? 'transform' : 'gradientTransform', v.replace(/(scale|matrix)\s*\(([^)]*)\)/g, (m, f, a) => f + '(' + a.trim().split(/[\s,]+/).map((x, i) => { const n = parseFloat(x); if (!isFinite(n)) return '0'; return String(f === 'matrix' && i > 3 ? cl(n, -20000, 20000) : cl(n, -50, 50)); }).join(' ') + ')')); continue; }
          if (low === 'viewbox') { if (tag === 'marker' && /^[-+0-9eE.,\s]+$/.test(v)) el.setAttribute('viewBox', v); continue; }
          if (low === 'offset') { const n = parseFloat(v); if (isFinite(n)) el.setAttribute('offset', /%$/.test(v) ? cl(n, 0, 100) + '%' : String(cl(n, 0, 1))); continue; }
          if (A_ENUM[low] || low === 'markerunits' || low === 'gradientunits' || low === 'clippathunits' || low === 'spreadmethod' || low === 'lengthadjust') {
            const real = { markerunits: 'markerUnits', gradientunits: 'gradientUnits', clippathunits: 'clipPathUnits', spreadmethod: 'spreadMethod', lengthadjust: 'lengthAdjust' }[low] || low;
            const re = A_ENUM[real]; if (re && re.test(v.trim())) { if (['font-weight', 'text-anchor', 'dominant-baseline', 'font-style'].includes(real)) styles.push(real + ':' + v.trim()); else el.setAttribute(real, v.trim()); }
            continue;
          }
          if (A_OPAC.includes(low)) { const n = parseFloat(v); if (isFinite(n)) el.setAttribute(low, String(cl(n, 0, 1))); continue; }
          if (low === 'stroke-width' || low === 'stroke-miterlimit' || low === 'stroke-dashoffset' || low === 'letter-spacing') { const n = numOk(v); if (n !== null) el.setAttribute(low, String(cl(parseFloat(n), low === 'letter-spacing' ? -5 : 0, 40))); continue; }
          if (low === 'stroke-dasharray') { if (/^[\d.,\s]+$|^none$/.test(v.trim())) el.setAttribute(low, v.trim()); continue; }
          if (low === 'font-size') { fs = fontSize(v); continue; }
          if (low === 'fill' || low === 'stroke' || low === 'stop-color') {
            const r = refId(v);
            if (r && low !== 'stop-color') { el.setAttribute(low, `url(#${r})`); continue; }
            const t = colorToken(v, TEXTY.has(tag) && low === 'fill');
            if (t === 'none' || t === 'currentColor') el.setAttribute(low, t); else if (t) styles.push(low + ':' + t);
            continue;
          }
          if (low === 'clip-path' || low === 'marker-start' || low === 'marker-mid' || low === 'marker-end') { const r = refId(v); if (r) el.setAttribute(low, `url(#${r})`); continue; }
          if (low === 'href' || low === 'xlink:href') { if ((tag === 'use' || tag === 'textPath') && refId(v)) el.setAttribute('href', '#' + refId(v)); continue; }
          if (low === 'id') { if (ids.has(v)) el.setAttribute('id', ids.get(v)); continue; }
          if (low === 'class') { const cls = v.split(/\s+/).filter((c) => ROLE_CLASSES.has(c)); if (cls.length) el.setAttribute('class', cls.join(' ')); continue; }
          if (low === 'style') { styles.push(...cleanStyle(v, tag)); continue; }
          if (low === 'data-step') { const n = parseInt(v, 10); if (n >= 0 && n <= 30) { el.setAttribute('data-step', String(n)); hasStep = true; steps = Math.max(steps, n); } continue; }
          if (low === 'data-anim') { const a = ANIMS[v.trim().toLowerCase()]; if (a) el.setAttribute('data-anim', a); continue; }
          if (low === 'data-loop') { const a = v.trim().toLowerCase(); if (LOOPS.has(a)) el.setAttribute('data-loop', a); continue; }
          if (low === 'data-path') { const r = refId('#' + v.replace(/^#/, '')); if (r) el.setAttribute('data-path', r); continue; }
          if (['data-wrap', 'data-dur', 'data-from', 'data-delay'].includes(low)) { const n = parseFloat(v); if (isFinite(n)) el.setAttribute(low, String(cl(n, low === 'data-from' ? -1e9 : 0, low === 'data-from' ? 1e9 : 4000))); continue; }
          if (low === 'aria-label') { el.setAttribute('aria-label', String(v).slice(0, 120)); continue; }
        }
        if (fs) styles.push('font-size:' + fs + 'px');
        // a stroke-only shape must not fall back to the default black fill
        const clsList = (el.getAttribute('class') || '').split(' ');
        const hasFillRole = clsList.some((c) => ['ink', 'muted', 'grey', 'line', 'surface', 'paper', 'accent', 'accent-soft', 'pale', 'hl', 'hl-soft', 'good', 'good-soft', 'bad', 'bad-soft', 'on-accent', 'on-hl', 'on-ink'].includes(c));
        const hasStroke = el.hasAttribute('stroke') || styles.some((s) => s.startsWith('stroke:')) || clsList.some((c) => /^s-/.test(c));
        if (SHAPES.has(tag) && hasStroke && !hasFillRole && !el.hasAttribute('fill') && !styles.some((s) => s.startsWith('fill:'))) {
          el.setAttribute('fill', 'none'); // outline only: never the default black fill
        }
        if (hasStroke && !el.hasAttribute('stroke-width') && !styles.some((s) => s.startsWith('stroke-width')) && SHAPES.has(tag) && !clsList.some((c) => c === 'thin' || c === 'thick')) el.setAttribute('stroke-width', '2.5');
        if (styles.length) el.setAttribute('style', styles.join(';'));
        if (tag === 'use' && !el.getAttribute('href')) continue;
        walk(ch, el, depth + 1, tag);
        if (tag === 'text' && !el.textContent.trim()) continue;
        dst.appendChild(el);
      }
    }
    walk(inSvg, out, 0, 'svg');
    if (nodes < 1) return null;
    // <use> only one level deep, pointing at an element that holds no <use> ('billion laughs' guard)
    let uses = 0;
    out.querySelectorAll('use').forEach((u) => {
      const id = (u.getAttribute('href') || '').slice(1);
      let t = null;
      if (id) out.querySelectorAll('[id]').forEach((n) => { if (!t && n.getAttribute('id') === id) t = n; });
      if (!t || ++uses > 24 || t.localName === 'use' || t.querySelector('use') || t.contains(u)) { u.remove(); notes.push('dropped nested <use>'); }
    });
    // white text on an ink box turns invisible in dark mode (ink flips to light): use on-ink there
    out.querySelectorAll('text.on-accent').forEach((t) => {
      let p = t.previousElementSibling;
      while (p && p.tagName.toLowerCase() === 'text') p = p.previousElementSibling;
      if (p && /^(rect|path|circle|ellipse|polygon)$/i.test(p.tagName) && p.classList.contains('ink')) { t.classList.remove('on-accent'); t.classList.add('on-ink'); }
    });
    // root-level text sizes / classes the model put on <svg> are ignored on purpose: sizes come from the engine
    out.setAttribute('viewBox', vb.map((x) => Math.round(x * 100) / 100).join(' '));
    out.setAttribute('class', 'scene');
    out.setAttribute('role', 'img');
    if (opts.alt) out.setAttribute('aria-label', String(opts.alt).slice(0, 160));
    out.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    const svg = new XMLSerializer().serializeToString(out).replace(/ xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, '');
    if (svg.length > MAX_SVG * 1.4) return null;
    return { svg, vb, nodes, steps: hasStep ? steps : 0, notes, minFs };
  }

  /* ---------------- 1203 short validator ---------------- */
  const KINDS = { c: 'c', concept: 'c', '개념': 'c', q: 'q', quiz: 'q', check: 'q', '퀴즈': 'q', r: 'r', recap: 'r', summary: 'r', '정리': 'r' };
  function addHighlights(lines, hls) {
    const words = arr(hls).map((h) => clampS(plain(h), 24)).filter((h) => h.length >= 1).slice(0, 3);
    if (!words.length) return lines;
    return lines.map((l) => {
      let out = l;
      words.forEach((w) => {
        if (out.includes('==' + w) || out.includes(w + '==')) return;
        const k = out.indexOf(w);
        if (k >= 0 && !/==[^=]*$/.test(out.slice(0, k)) && !/\$[^$]*$/.test(out.slice(0, k))) out = out.slice(0, k) + '==' + w + '==' + out.slice(k + w.length);
      });
      return out;
    });
  }
  function fixQuiz(q) {
    if (!q || typeof q !== 'object') return null;
    let t = String(q.type || q.t || (Array.isArray(q.opts || q.options || q.choices) ? 'mcq' : typeof q.a === 'boolean' || q.a === 'o' || q.a === 'x' ? 'ox' : '')).toLowerCase().replace(/[^a-z]/g, '');
    if (t === 'multiple' || t === 'choice' || t === 'quiz') t = 'mcq';
    if (t === 'truefalse' || t === 'tf') t = 'ox';
    if (t === 'fill' || t === 'cloze') t = 'blank';
    if (t === 'pairs') t = 'match';
    const v = Object.assign({}, q, { opts: q.opts || q.options || q.choices, a: q.a !== undefined ? q.a : q.answer, why: q.why || q.explain || q.explanation });
    if (t === 'mcq') {
      const fx = FIX.mcq(v);
      if (!fx) return null;
      fx.q = clampS(v.q || v.question, 120);
      fx.ex = arr(v.ex || v.optEx || v.explains).slice(0, fx.opts.length).map((x) => clampS(x, 100));
      fx.hint = clampS(v.hint, 90);
      fx.type = 'mcq';
      return fx;
    }
    if (t === 'ox') { const fx = FIX.ox(Object.assign({}, v, { q: v.q || v.question })); if (!fx) return null; fx.type = 'ox'; fx.hint = clampS(v.hint, 90); return fx; }
    if (t === 'blank' || t === 'order' || t === 'match') { const fx = FIX[t](v); if (!fx) return null; fx.type = t; return fx; }
    return null;
  }
  const qSrc = (x) => { x = String(x == null ? '' : x); return /ai|풀이|추론/i.test(x) ? 'AI' : /자료|material|key|답지/i.test(x) ? '자료' : ''; };
  /** validate one short (1203 schema, A1 schema accepted too) */
  function validateShort(raw, report) {
    if (!raw || typeof raw !== 'object') { report.dropped++; return null; }
    const sh = { k: KINDS[String(raw.kind || raw.k || '').toLowerCase()] || 'c' };
    if (raw.scene) { /* 12/9 읽는 썰: one scene of a page's story (picture part + lines); nothing else on the card */
      const sc = fixScene(raw.scene);
      if (sc) {
        const o = { k: 'c', c: arr(raw.c || raw.concepts).map(str).filter(Boolean).slice(0, 4), title: clampR(plainR(raw.title), 26), hook: clampR(plainR(raw.hook || ''), 26), lines: [], think: [], tag: '', scene: sc, pal: PALS.includes(raw.pal) ? raw.pal : 'midnight' };
        if (Array.isArray(raw.sn) && raw.sn.length === 2) o.sn = [cl(raw.sn[0] | 0, 1, 20), cl(raw.sn[1] | 0, 1, 20)];
        if (raw.cname) o.cname = clampR(plainR(raw.cname), 18);
        if (raw.ceasy) o.ceasy = clampR(plainR(raw.ceasy), 44);   /* 12/10 the strip under the captions: 개념 = 쉬운 설명 */
        if (raw.keep) o.keep = clampR(plainR(raw.keep), 44);
        const s0 = raw.source || raw.src;
        if (s0 && num(s0.page !== undefined ? s0.page : s0.p, 0) > 0) o.src = { p: num(s0.page !== undefined ? s0.page : s0.p, 1) | 0, q: '' };
        report.kept++;
        Object.defineProperty(o, '_ok', { value: true });
        return o;
      }
    }
    sh.c = arr(raw.c || raw.concepts || raw.covers).map(str).filter(Boolean).slice(0, 4);
    sh.title = clampS(plain(raw.title), 34);
    sh.lines = addHighlights(list(raw.lines || raw.text, 3, S(84)), raw.highlights || raw.hl);
    const th = raw.think;
    sh.think = Array.isArray(th) ? list(th, 2, S(110)) : th && typeof th === 'object' ? [th.what, th.how].map((x) => clampS(x, 110)).filter(Boolean) : [];
    sh.tag = clampS(raw.tag, 10);
    sh.hook = clampS(plain(raw.hook || ''), 30);
    sh.keep = clampS(raw.keep, 28);
    /* 12/9 owner: "매번 설계하게 해야한다니까? 맞춤형으로" — the writer designs each short's own screen: colors of the band,
       title, panel and accent, and whether the picture or the words come first. Only valid hex colors are kept, and a
       title/band pair that would be hard to read falls back to white on the band. */
    const lk = raw.look && typeof raw.look === 'object' ? raw.look : null;
    if (lk) {
      const hx = (v) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim() : '');
      const lum = (h) => { const c = [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
      const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
      const L = { bg: hx(lk.bg), title: hx(lk.title), hook: hx(lk.hook), panel: hx(lk.panel), accent: hx(lk.accent) };
      if (L.bg) {
        const wb = lum(L.bg) > 0.4 ? '#111111' : '#FFFFFF';
        if (!L.title || cr(L.title, L.bg) < 3) L.title = wb;
        if (!L.hook || cr(L.hook, L.bg) < 3) L.hook = wb;
      } else { L.title = ''; L.hook = ''; }
      if (L.panel && lum(L.panel) < 0.6) L.panel = ''; /* the panel holds dark text and pictures: keep it light */
      L.order = lk.order === 'words' ? 'words' : 'pic';
      if (L.bg || L.panel || L.accent || L.order === 'words') sh.look = L;
    }
    const an = raw.analogy || raw.an;
    if (an && typeof an === 'object' && str(an.t)) sh.an = { t: clampS(an.t, 48), limit: clampS(an.limit, 48) };
    else if (typeof an === 'string' && an.trim()) sh.an = { t: clampS(an, 48), limit: clampS(raw.limit, 48) };
    sh.extra = clampS(raw.extra, 64);
    if (raw.calm) sh.calm = true; // tragedy case: the app adds no memes, mascot or sfx
    if (!sh.calm) { const cm = arr(raw.cmts || raw.comments).map((x) => clampS(plain(x), 32)).filter(Boolean).slice(0, 2); if (cm.length) sh.cmts = cm; } // 커뮤 댓글 (tg-shorts)
    const s = raw.source || raw.src;
    if (s && num(s.page !== undefined ? s.page : s.p, 0) > 0) sh.src = { p: num(s.page !== undefined ? s.page : s.p, 1) | 0, q: clampS(s.quote !== undefined ? s.quote : s.q, 170) };
    // quiz
    const qz = raw.quiz || (raw.v && CHECK_TYPES.has(String(raw.v.type)) ? raw.v : null) || (raw.visual && CHECK_TYPES.has(String(raw.visual.type)) ? raw.visual : null);
    if (qz) { const q = fixQuiz(qz); if (q) { q.src = qSrc(qz.src || qz.ans_src); sh.quiz = q; sh.k = 'q'; } else if (sh.k === 'q') { report.dropped++; report.notes.push('quiz dropped: invalid'); return null; } }
    else if (sh.k === 'q') { report.dropped++; report.notes.push('quiz short without quiz'); return null; }
    // visual: scene (model SVG) first, then a primitive, then the text fallback
    const vis = raw.visual || (raw.v && !CHECK_TYPES.has(String(raw.v.type)) ? raw.v : null) || (raw.svg ? { svg: raw.svg } : null);
    if (vis && typeof vis === 'object' && vis.type === 'cover') sh.v = fixCover(vis);
    else if (vis && typeof vis === 'object' && vis.svg) {
      const r = sanitizeSVG(vis.svg, { alt: vis.alt });
      if (r) { sh.v = { type: 'scene', svg: r.svg, vb: r.vb, alt: clampS(vis.alt, 140), minFs: r.minFs }; if (r.notes.length) report.notes.push('svg: ' + r.notes.slice(0, 3).join(', ')); }
      else { report.fallback++; report.notes.push('svg rejected → fallback'); }
      if (!sh.v && vis.fallback) { const fv = fixVisual(vis.fallback); if (fv && !CHECK_TYPES.has(fv.type)) sh.v = fv; }
    } else if (vis && typeof vis === 'object' && (vis.type || vis.t)) {
      const fv = fixVisual(vis);
      if (fv && !CHECK_TYPES.has(fv.type)) sh.v = fv; else { report.fallback++; report.notes.push('visual "' + str(vis.type) + '" → fallback'); }
    } else if (typeof vis === 'string' && /<svg/i.test(vis)) {
      const r = sanitizeSVG(vis, {}); if (r) sh.v = { type: 'scene', svg: r.svg, vb: r.vb, alt: '', minFs: r.minFs };
    }
    if (sh.k === 'q' && sh.v && sh.v.type !== 'scene') delete sh.v; // a quiz may carry a small scene only
    if (!sh.title) sh.title = sh.k === 'q' ? ({ blank: '빈칸 떠올리기', ox: '맞을까, 틀릴까', order: '순서 맞히기', match: '짝 맞히기', calc: '직접 풀어 보기' }[sh.quiz && sh.quiz.type] || '한 번 골라 보세요') : sh.v && sh.v.term ? plain(sh.v.term) : sh.lines.length ? plain(sh.lines[0]).slice(0, 20) : '';
    if (!sh.title && !sh.v && !sh.lines.length && !sh.quiz) { report.dropped++; return null; }
    if (!sh.v && sh.k !== 'q') {
      if (raw.cheat || (sh.k === 'r' && raw.items)) { const fv = fixVisual({ type: 'cheat', sec: raw.cheat || [{ h: '', items: raw.items }] }); if (fv) sh.v = fv; }
      if (!sh.v && raw.cover) sh.v = fixCover(raw.cover);
      if (!sh.v) { sh.v = { type: 'big', w: clampS(plain(sh.title).split(/[\s,·:—-]/).filter(Boolean).sort((a, b) => b.length - a.length)[0] || sh.title, 14), sub: '' }; report.fallback++; }
    }
    if (sh.k !== 'q') { const bt = fixBeats(raw.beats, report); if (bt) sh.beats = bt; }
    report.kept++;
    Object.defineProperty(sh, '_ok', { value: true });
    return sh;
  }
  /* 12/9 owner: a short is a 20-second story, not a card. "사장님 썰, 일상 공감", chat, stamp, checklist lighting up line
     by line, a caption that changes every beat, a play bar. Each beat = one caption + one screen. The engine draws every
     screen itself (no model layout), so text never overlaps. A beat without a screen keeps the previous one. */
  const BEAT_T = new Set(['stamp', 'chat', 'list', 'formula', 'big', 'vs', 'svg', 'emoji']);
  function fixBeats(raw, report) {
    const out = [];
    arr(raw).slice(0, 20).forEach((b) => {
      if (!b || typeof b !== 'object') return;
      const cap = clampS(b.cap || b.caption || b.t || '', 30);
      if (!cap) return;
      let v0 = b.v || b.screen || null;
      if (!v0 && str(b.svg)) v0 = { type: 'svg', svg: b.svg };
      if (typeof v0 === 'string' && /<svg/i.test(v0)) v0 = { type: 'svg', svg: v0 };
      let v = null;
      if (v0 && typeof v0 === 'object' && BEAT_T.has(String(v0.type))) {
        const t = v0.type;
        if (t === 'stamp' && str(v0.t)) v = { type: t, t: clampS(plain(v0.t), 14), sub: clampS(plain(v0.sub), 12) };
        else if (t === 'chat' && str(v0.t)) v = { type: t, who: clampS(plain(v0.who || '사장님'), 8), role: clampS(plain(v0.role), 10), t: clampS(v0.t, 40), me: !!v0.me };
        else if (t === 'list') { const it = arr(v0.items).map((x) => clampS(plain(x), 18)).filter(Boolean).slice(0, 6); if (it.length >= 2) v = { type: t, items: it, on: cl(num(v0.on, -1) | 0, -1, it.length - 1), title: clampS(plain(v0.title), 16) }; }
        else if (t === 'formula' && str(v0.f)) v = { type: t, f: clampS(v0.f, 60), label: clampS(plain(v0.label), 16), title: clampS(plain(v0.title), 16) };
        else if (t === 'big' && str(v0.n)) v = { type: t, n: clampS(plain(v0.n), 12), t: clampS(plain(v0.t), 20), bad: !!v0.bad };
        else if (t === 'vs' && str(v0.a) && str(v0.b)) v = { type: t, a: clampS(plain(v0.a), 10), b: clampS(plain(v0.b), 10), an: clampS(plain(v0.an), 18), bn: clampS(plain(v0.bn), 18), win: v0.win === 'a' || v0.win === 'b' ? v0.win : '' };
        else if (t === 'emoji' && str(v0.e)) v = { type: t, e: clampS(v0.e, 8), t: clampS(plain(v0.t), 18) };
        else if (t === 'svg' && str(v0.svg)) { const r = sanitizeSVG(v0.svg, { alt: v0.alt }); if (r) v = { type: 'svg', svg: r.svg }; else if (report) report.notes.push('beat svg rejected'); }
      }
      const big = clampS(plain(b.big || ''), 12);
      const o = v ? { cap, v } : { cap }; if (big) o.big = big;
      if (b.tone === 'red' || b.tone === 'yellow') o.tone = b.tone; /* 12/9: 결정타 빨강, 전환 노랑 기울임 (부산 쇼츠 자막) */
      out.push(o);
    });
    if (out.length < 2) return null;
    if (!out[0].v) out[0].v = { type: 'big', n: clampS(plain(raw && raw[0] && (raw[0].cap || '')).split(/\s+/)[0] || '👀', 10), t: '' };
    return out;
  }
  function fixCover(c) {
    const items = arr(c.items || c).map((x) => (x && typeof x === 'object' ? { l: clampS(x.l || x.name, 24), d: clampS(x.d, 40), n: num(x.n, 0) | 0, ok: x.ok !== false, id: str(x.id) } : null)).filter((x) => x && x.l).slice(0, 40);
    return items.length ? { type: 'cover', items } : null;
  }
  /** validate(deck | shorts[]) -> {deck:{v,title,plan,shorts}, report} */
  function validate(deck) {
    const report = { kept: 0, fallback: 0, dropped: 0, notes: [] };
    const src = Array.isArray(deck) ? { shorts: deck } : deck && typeof deck === 'object' ? deck : { shorts: [] };
    const shorts = [];
    arr(src.shorts).forEach((raw) => { if (raw && raw._ok) { shorts.push(raw); report.kept++; return; } const sh = validateShort(raw, report); if (sh) shorts.push(sh); });
    return { deck: { v: 2, engine: VERSION, title: clampS(src.title || (src.plan && src.plan.title), 40), plan: src.plan || null, shorts }, report };
  }

  /* ---------------- scene: mount-time fitting + choreography ---------------- */
  function wrapTexts(svg) {
    svg.querySelectorAll('text[data-wrap]').forEach((t) => {
      const W = parseFloat(t.getAttribute('data-wrap'));
      if (!(W > 20) || t.querySelector('tspan')) return;
      const words = t.textContent.split(/\s+/).filter(Boolean);
      if (words.length < 2) return;
      const x = t.getAttribute('x') || '0';
      const fs = parseFloat(getComputedStyle(t).fontSize) || 16;
      t.textContent = '';
      const lines = [];
      let cur = '';
      const probe = document.createElementNS(SVGNS, 'tspan');
      t.appendChild(probe);
      const width = (s) => { probe.textContent = s; try { return probe.getComputedTextLength(); } catch (e) { return tw(s, fs); } };
      for (const w of words) { const cand = cur ? cur + ' ' + w : w; if (!cur || width(cand) <= W) cur = cand; else { lines.push(cur); cur = w; } }
      if (cur) lines.push(cur);
      t.removeChild(probe);
      const lh = fs * 1.3;
      const shift = (t.getAttribute('dominant-baseline') || '').match(/middle|central/) ? -((lines.length - 1) * lh) / 2 : 0;
      lines.slice(0, 6).forEach((l, i) => { const sp = document.createElementNS(SVGNS, 'tspan'); sp.setAttribute('x', x); sp.setAttribute('dy', String(i ? lh : shift)); sp.textContent = l; t.appendChild(sp); });
    });
  }
  /* 12/9 owner screenshot: two labels the model put on the same spot ("옵션주식+무위험자산" on top of each other).
     After wrapping, any text that overlaps an earlier text is moved down just below it (its y attribute, so CSS
     entrance animations that use transform still work). Texts are taken top to bottom, so a pushed label can push
     the next one. */
  function untangleTexts(svg) {
    const ts = [...svg.querySelectorAll('text')].filter((t) => t.textContent.trim() && t.hasAttribute('y') && !t.closest('[transform*="rotate"]'));
    const box = (t) => { try { const b = t.getBBox(); return b && b.width ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; } catch (e) { return null; } };
    const items = ts.map((t) => ({ t, b: box(t) })).filter((x) => x.b).sort((a, b) => a.b.y - b.b.y || a.b.x - b.b.x);
    let moved = 0;
    for (let i = 1; i < items.length && moved < 12; i++) {
      const cur = items[i];
      for (let j = 0; j < i; j++) {
        const a = items[j].b, b = cur.b;
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ox <= 2 || oy <= 2) continue;
        if (ox * oy < 0.2 * Math.min(a.w * a.h, b.w * b.h)) continue;
        const dy = a.y + a.h + 3 - b.y;
        const y = parseFloat(cur.t.getAttribute('y')) || 0;
        cur.t.setAttribute('y', String(Math.round((y + dy) * 10) / 10));
        cur.b = box(cur.t) || { x: b.x, y: b.y + dy, w: b.w, h: b.h };
        moved++;
      }
    }
    return moved;
  }
  /* grow the viewBox to the drawn content so nothing the model placed a little outside is cut */
  function fitViewBox(svg) {
    let bb;
    try { bb = svg.getBBox(); } catch (e) { return; }
    if (!bb || !bb.width) return;
    const vb = svg.viewBox.baseVal;
    let x0 = vb.x, y0 = vb.y, x1 = vb.x + vb.width, y1 = vb.y + vb.height;
    const pad = 4;
    let grew = false;
    if (bb.x < x0 - 0.5) { x0 = bb.x - pad; grew = true; }
    if (bb.y < y0 - 0.5) { y0 = bb.y - pad; grew = true; }
    if (bb.x + bb.width > x1 + 0.5) { x1 = bb.x + bb.width + pad; grew = true; }
    if (bb.y + bb.height > y1 + 0.5) { y1 = bb.y + bb.height + pad; grew = true; }
    // trim a viewBox that is mostly empty at the bottom (model drew in the top half only)
    if (!grew && bb.y + bb.height < y1 - vb.height * 0.22) { y1 = bb.y + bb.height + 12; grew = true; }
    if (grew) svg.setAttribute('viewBox', [x0, y0, x1 - x0, y1 - y0].map((v) => Math.round(v * 10) / 10).join(' '));
  }
  function minSceneFont(svg) {
    let min = 99;
    const rect = svg.getBoundingClientRect();
    const vb = svg.viewBox.baseVal;
    if (!rect.width || !vb || !vb.width) return 16;
    const s = Math.min(rect.width / vb.width, rect.height / vb.height);
    svg.querySelectorAll('text').forEach((t) => { if (!t.textContent.trim()) return; const fs = parseFloat(getComputedStyle(t).fontSize) || 16; min = Math.min(min, fs * s); });
    return min === 99 ? 16 : min;
  }
  function animKind(el) {
    const tag = el.localName;
    let a = el.getAttribute('data-anim');
    const st = el.getAttribute('style') || '';
    const cls = el.getAttribute('class') || '';
    const dashed = el.hasAttribute('stroke-dasharray') || /stroke-dasharray/.test(st) || /\bdash\b/.test(cls);
    const fillNone = el.getAttribute('fill') === 'none' || /fill:none/.test(st) || /\bnone\b/.test(cls);
    const stroked = el.hasAttribute('stroke') || /stroke:/.test(st) || /\bs-/.test(cls);
    if (a === 'none') return null;
    if (a === 'draw') { if (SHAPES.has(tag) && stroked && !dashed) return fillNone || tag === 'line' || tag === 'polyline' ? 'draw' : 'pop'; return tag === 'g' ? 'draw-g' : tag === 'text' ? 'rise' : 'fade'; }
    if (a === 'count') return tag === 'text' || tag === 'tspan' ? 'count' : 'pop';
    if (a === 'move') return 'move';
    if (a) return a;
    if (tag === 'text') return 'rise';
    if ((tag === 'line' || tag === 'polyline' || (tag === 'path' && fillNone) || ((tag === 'circle' || tag === 'ellipse' || tag === 'rect' || tag === 'polygon') && fillNone)) && stroked && !dashed) return 'draw';
    if (tag === 'line' || tag === 'polyline' || tag === 'path') return 'fade';
    return 'pop';
  }
  const TRANSFORM_ANIMS = new Set(['pop', 'rise', 'slide', 'grow', 'growx', 'sweep']);
  function liftTransform(el, attrs) {
    // CSS transform animations replace a transform attribute: move the attribute to a wrapper <g>
    const g = document.createElementNS(SVGNS, 'g');
    if (el.hasAttribute('transform')) { g.setAttribute('transform', el.getAttribute('transform')); el.removeAttribute('transform'); }
    el.parentNode.insertBefore(g, el);
    g.appendChild(el);
    (attrs || []).forEach(([k, v]) => g.setAttribute(k, v));
    return g;
  }
  /**
   * choreograph(svg, t0) — assigns data-tga + --d to elements by data-step.
   * Returns {end, movers, counts} for the play hook. Timing follows the design lead's entrance
   * rule (pop .42s, elements in reading order, labels .2s after their element), compressed so a
   * scene finishes in about 2 s.
   */
  function choreograph(svg, t0) {
    let stepped = Array.from(svg.querySelectorAll('[data-step]')).filter((e) => !e.parentNode.closest('[data-step]') && !e.closest('defs, marker, clipPath, linearGradient, radialGradient'));
    if (!stepped.length) {
      // no plan from the model: top-level children in document order, at most 7 beats
      const kids = Array.from(svg.children).filter((e) => !/^(defs|title|desc)$/.test(e.localName));
      const beats = Math.min(7, kids.length);
      let lastShape = 0;
      kids.forEach((e, i) => {
        let s = Math.floor((i * beats) / Math.max(1, kids.length)) + 1;
        if (e.localName === 'text' && lastShape) s = lastShape; // a label rides with its shape
        else lastShape = s;
        e.setAttribute('data-step', String(s));
      });
      stepped = kids;
    }
    const values = [...new Set(stepped.map((e) => parseInt(e.getAttribute('data-step'), 10) || 0))].sort((a, b) => a - b);
    const S = values.length;
    const gap = S <= 1 ? 0 : cl(1100 / (S - 1), 200, 480);
    const movers = [], counts = [];
    let end = t0;
    stepped.forEach((e) => {
      const rank = values.indexOf(parseInt(e.getAttribute('data-step'), 10) || 0);
      const stepEls = stepped.filter((x) => x.getAttribute('data-step') === e.getAttribute('data-step'));
      const labelLag = e.localName === 'text' && stepEls.some((x) => x.localName !== 'text') ? 180 : 0;
      const extra = parseFloat(e.getAttribute('data-delay')) || 0;
      let d = Math.round(t0 + rank * gap + labelLag + Math.min(extra, 1200));
      let kind = animKind(e);
      if (!kind) return;
      let target = e;
      if (kind === 'draw-g') {
        const parts = Array.from(e.querySelectorAll('path, line, polyline, circle, ellipse, rect, polygon')).filter((p) => animKind(p) === 'draw' || p.getAttribute('fill') === 'none');
        parts.forEach((p, k) => { p.setAttribute('pathLength', '1'); p.setAttribute('data-tga', 'draw'); p.style.setProperty('--d', d + k * 90 + 'ms'); });
        e.querySelectorAll('text').forEach((tx) => { tx.setAttribute('data-tga', 'fade'); tx.style.setProperty('--d', d + 300 + 'ms'); });
        end = Math.max(end, d + 640 + parts.length * 90);
        return;
      }
      if (kind === 'move') {
        const pid = e.getAttribute('data-path');
        if (!pid || !svg.querySelector('#' + CSS.escape(pid))) kind = 'pop';
        else {
          let dur = cl(parseFloat(e.getAttribute('data-dur')) || 1000, 400, 1600);
          if (d + dur > t0 + 2100) dur = Math.max(450, t0 + 2100 - d); // the whole scene settles by ~2.4 s
          const g = liftTransform(e, []);
          const mv = document.createElementNS(SVGNS, 'g');
          g.parentNode.insertBefore(mv, g); mv.appendChild(g);
          mv.setAttribute('data-tga', 'move'); mv.style.setProperty('--d', d + 'ms');
          movers.push({ el: mv, inner: g, path: pid, d, dur });
          end = Math.max(end, d + dur);
          return;
        }
      }
      if (kind === 'count') counts.push({ el: e, d, from: parseFloat(e.getAttribute('data-from')) || 0 });
      if (TRANSFORM_ANIMS.has(kind) && e.hasAttribute('transform')) liftTransform(e, []); // e keeps the animation, the wrapper keeps the transform
      if (kind === 'draw') e.setAttribute('pathLength', '1');
      target.setAttribute('data-tga', kind);
      target.style.setProperty('--d', d + 'ms');
      end = Math.max(end, d + (kind === 'draw' ? 640 : kind === 'count' ? 760 : 460));
    });
    // loops start after the whole entrance; an element that also enters gets its loop on a wrapper
    svg.querySelectorAll('[data-loop]').forEach((e) => {
      if (e.hasAttribute('data-tga') || e.hasAttribute('transform')) { // one element cannot run its entrance and a loop at once
        const loop = e.getAttribute('data-loop');
        e.removeAttribute('data-loop');
        liftTransform(e, [['data-loop', loop]]);
      }
    });
    return { end, movers, counts };
  }
  function easeIO(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function moverAt(m, svg, t) {
    const p = svg.querySelector('#' + CSS.escape(m.path));
    if (!p || !p.getTotalLength) return;
    if (!m.geo) {
      let L = 0; try { L = p.getTotalLength(); } catch (e) { return; }
      const p0 = p.getPointAtLength(0), p1 = p.getPointAtLength(L);
      let c = { x: 0, y: 0 };
      try { const b = m.inner.getBBox(); c = { x: b.x + b.width / 2, y: b.y + b.height / 2 }; } catch (e) {}
      const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      const ref = dist(c, p1) < 14 ? p1 : dist(c, p0) < 14 ? p0 : c;
      m.geo = { L, ref };
    }
    const q = p.getPointAtLength(m.geo.L * t);
    m.el.setAttribute('transform', `translate(${(q.x - m.geo.ref.x).toFixed(2)} ${(q.y - m.geo.ref.y).toFixed(2)})`);
  }
  function countText(el, v) {
    if (!el._tgeFinal) el._tgeFinal = el.textContent;
    const fin = el._tgeFinal;
    const m = fin.match(/-?\d[\d,]*(\.\d+)?/);
    if (!m) return;
    const target = parseFloat(m[0].replace(/,/g, ''));
    const dec = (m[1] || '').length - 1;
    const val = v >= 1 ? target : (el._tgeFrom || 0) + (target - (el._tgeFrom || 0)) * v;
    let s = dec > 0 ? val.toFixed(dec) : String(Math.round(val));
    if (m[0].includes(',')) s = Number(s).toLocaleString('en-US', { minimumFractionDigits: Math.max(0, dec), maximumFractionDigits: Math.max(0, dec) });
    el.textContent = fin.slice(0, m.index) + s + fin.slice(m.index + m[0].length);
  }

  /* ---------------- 1203 quiz renderers (design lead #52-56) ---------------- */
  const OPT_NUM = ['1', '2', '3', '4', '5'];
  function particles(card, from) {
    if (reduce() || !card || !from) return;
    const cr = card.getBoundingClientRect(), r = from.getBoundingClientRect();
    const x = r.left - cr.left + r.width * 0.5, y = r.top - cr.top + r.height * 0.5;
    const cols = ['var(--tge-accent-fill)', '#FFD43B', 'var(--tge-pale)', 'var(--tge-accent-fill)'];
    for (let i = 0; i < 18; i++) {
      const b = document.createElement('i');
      b.className = 'fx';
      const a = (i / 18) * Math.PI * 2 + Math.random() * 0.4, dist = 60 + Math.random() * 80;
      b.style.cssText = `left:${x - 4}px;top:${y - 4}px;background:${cols[i % 4]};--fx:${(Math.cos(a) * dist).toFixed(0)}px;--fy:${(Math.sin(a) * dist * 0.8).toFixed(0)}px;--fr:${(Math.random() * 540 - 270).toFixed(0)}deg;border-radius:${i % 3 ? 2 : 4}px`;
      card.appendChild(b);
      setTimeout(() => b.remove(), 800);
    }
  }
  function hintFor(v, answerText) {
    const h = plain(v.hint || '');
    if (!h) return '';
    const a = normK(answerText || '');
    if (a && a.length >= 2 && normK(h).includes(a)) return ''; // a hint must never give the answer away (#56)
    return v.hint;
  }
  function quizHTML(sh, D, ctx) {
    const v = sh.quiz;
    const id = uid();
    let body = '';
    let answerText = '';
    if (v.type === 'mcq') {
      answerText = v.opts[v.a];
      const long = v.opts.some((o) => plain(o).length > 34);
      const lab = v.opts.some((o) => /^[\s\d.,−\-+%/]+$/.test(plain(o))) ? 'ABCDE' : OPT_NUM; // "1 | 1" would read badly
      v._lab = lab;
      body = `<div class="qz-opts">${v.opts.map((o, i) => `<button type="button" class="qz-opt" data-i="${i}" data-a="rise" ${D(120 + i * 90)}><span class="qz-n">${lab[i]}</span><span class="qz-t">${rich(o)}</span><span class="qz-tag"></span></button>`).join('')}</div>`;
      if (long) body = body.replace('class="qz-opts"', 'class="qz-opts long"');
    } else if (v.type === 'ox') {
      answerText = v.a ? '맞아요' : '틀려요';
      body = `<div class="ox-row"><button type="button" class="ox-b" data-v="o" data-a="rise" ${D(120)}><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="13"/></svg><span>맞아요</span></button><button type="button" class="ox-b" data-v="x" data-a="rise" ${D(200)}><svg viewBox="0 0 40 40"><path d="M10 10L30 30M30 10L10 30"/></svg><span>틀려요</span></button></div>`;
    } else {
      body = R[v.type](v, D, ctx);
      if (!v.q) body = body.replace(/<p class="qz-q"[^>]*>[\s\S]*?<\/p>/, '').replace(/<p class="bl-hint"[^>]*>[\s\S]*?<\/p>/, ''); // the question is the title already (#51)
    }
    const hint = v.type === 'mcq' || v.type === 'ox' ? hintFor(v, answerText) : '';
    const sv = sh.v && sh.v.type === 'scene' ? `<div class="qz-vis v-scene" data-a="rise" ${D(0)}>${sh.v.svg}</div>` : '';
    const ctxB = v.ctx ? ctxBox(v.ctx, D) : '';
    const footTx = { mcq: '정답을 골라 보세요 · 넘기면 건너뛰어요', ox: '정답을 골라 보세요 · 넘기면 건너뛰어요', order: '먼저 일어난 것부터 차례로 탭해요', match: '왼쪽을 누르고 짝을 눌러요', blank: '떠올린 뒤 빈칸을 탭해요' }[v.type];
    const foot = `<div class="qz-hintrow" data-a="rise" ${D(520)}>${hint ? '<button type="button" class="hint-btn">힌트 보기</button>' : ''}<span class="qz-foot">${footTx}</span></div>${hint ? `<div class="hint-box" hidden>${rich(hint)}</div>` : ''}`;
    if (v.type === 'mcq' || v.type === 'ox') {
      ctx.after.push((root) => {
        const box = root.querySelector('#' + id);
        if (!box) return;
        const hb = box.querySelector('.hint-btn');
        if (hb) hb.addEventListener('click', () => { box.querySelector('.hint-box').hidden = false; hb.remove(); root.dispatchEvent(new CustomEvent('tg:refit', { bubbles: true })); });
        box.addEventListener('click', (e) => {
          const b = e.target.closest('.qz-opt, .ox-b');
          if (!b || box.classList.contains('done')) return;
          box.classList.add('done');
          let ok, pick;
          if (v.type === 'mcq') {
            pick = +b.dataset.i; ok = pick === v.a;
            box.querySelectorAll('.qz-opt').forEach((o) => { const i = +o.dataset.i; o.disabled = true; if (i === v.a) { o.classList.add('right'); o.querySelector('.qz-tag').textContent = '정답'; } else if (i === pick) { o.classList.add('wrong'); o.querySelector('.qz-tag').textContent = '내 답'; } });
          } else {
            pick = b.dataset.v === 'o'; ok = pick === v.a;
            box.querySelectorAll('.ox-b').forEach((o) => { o.disabled = true; const isO = o.dataset.v === 'o'; if (isO === v.a) o.classList.add('right'); else if (o === b) o.classList.add('wrong'); });
          }
          const right = box.querySelector('.right');
          if (ok) { right && right.classList.add('pop'); particles(root.querySelector('.card'), right); }
          if (ctx.onAnswer) ctx.onAnswer(!!ok, { short: sh, pick });
          setTimeout(() => answerSheet(root, sh, ok, pick, ctx), ok ? 420 : 520);
        });
      });
    }
    return `<div class="qz" id="${id}">${sv}${ctxB}${body}${foot}</div>`;
  }
  const ICON_OK = '<svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7"/></svg>';
  const ICON_NO = '<svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
  function sheet(root, html, onClose) {
    const card = root.querySelector('.card');
    if (!card) return null;
    closeSheets(root);
    const bg = document.createElement('div'); bg.className = 'tge-sheet-bg';
    const sh = document.createElement('div'); sh.className = 'tge-sheet'; sh.setAttribute('role', 'dialog');
    sh.innerHTML = '<div class="grab"></div>' + html;
    const close = () => { sh.classList.add('out'); bg.remove(); setTimeout(() => sh.remove(), reduce() ? 0 : 240); if (onClose) onClose(); };
    bg.addEventListener('click', close);
    card.appendChild(bg); card.appendChild(sh);
    sh._close = close;
    return sh;
  }
  function closeSheets(root) { root.querySelectorAll('.tge-sheet').forEach((s) => { s.remove(); }); root.querySelectorAll('.tge-sheet-bg').forEach((b) => b.remove()); }
  function answerSheet(root, sh, ok, pick, ctx) {
    const v = sh.quiz;
    let ans = v.type === 'mcq' ? v.opts[v.a] : v.a ? 'O' : 'X';
    let sub = '';
    const lab = v._lab || OPT_NUM;
    if (v.type === 'mcq' && (plain(ans).length > 12 || /[요다.]$/.test(plain(ans)))) { sub = `<p class="sh-p"><b>${lab[v.a]}${lab === OPT_NUM ? '번' : ''}</b> ${rich(ans)}</p>`; ans = lab[v.a] + (lab === OPT_NUM ? '번' : ''); }
    const tail = hasBatchim(plain(ans)) ? '이에요' : '예요';
    const RIGHT = ['정답이에요', '맞아요', '정확해요', '이건 이제 내 거예요'];
    const head = ok ? `<div class="sh-h"><span class="sh-ic ok">${ICON_OK}</span><span>${RIGHT[(answerSheet.n = ((answerSheet.n || 0) + 1)) % RIGHT.length]}</span></div>`
      : `<div class="sh-h"><span class="sh-ic no">${ICON_NO}</span><span>아까워요. 정답은 <em>${rich(ans)}</em>${tail}</span></div>${sub}`;
    const ex = v.type === 'mcq' && !ok && v.ex && v.ex[pick] ? `<div class="sh-ex"><b>내가 고른 ${lab[pick]}${lab === OPT_NUM ? '번' : ''}</b>${rich(v.ex[pick])}</div>` : '';
    const srcLab = v.src === 'AI' ? '<span class="sh-src ai">AI 풀이 · 확인 필요</span>' : v.src === '자료' && v.n ? '<span class="sh-src">자료 정답</span>' : '';
    const note = !ok && ctx.wrongNote !== false ? `<p class="sh-note">${esc(ctx.noteText || '오답노트에 담았어요 · 내일 다시 나와요')}</p>` : '';
    const html = head + (v.why ? `<p class="sh-p">${rich(v.why)}${srcLab}</p>` : srcLab ? `<p class="sh-p">${srcLab}</p>` : '') + ex + note + `<button type="button" class="sh-btn">${esc(ctx.nextLabel || '다음')}</button>`;
    const s = sheet(root, html);
    if (!s) return;
    s.querySelector('.sh-btn').addEventListener('click', () => { s._close(); if (ctx.next) ctx.next(); });
  }
  function hasBatchim(s) { s = String(s).replace(/[\s.)\]}'"’”]+$/, ''); const c = s.charCodeAt(s.length - 1); if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 !== 0; if (/[0-9]$/.test(s)) return /[013678]$/.test(s); if (/[A-Za-z]$/.test(s)) return /[lmnLMNRr]$/.test(s); return false; }

  /* ---------------- recap / coverage primitive ---------------- */
  R.cover = (v, D, ctx) => {
    const ok = v.items.filter((x) => x.ok).length;
    const id = uid();
    if (ctx.onFill && ok < v.items.length) ctx.after.push((root) => { const b = root.querySelector('#' + id + ' .cv-fill'); if (b) b.addEventListener('click', () => ctx.onFill()); });
    const compact = v.items.length > 7;
    return `<div class="v-cover${compact ? ' compact' : ''}" id="${id}"><div class="cv-sum" data-a="rise" ${D(0)}><b>${ok}/${v.items.length}</b><span>개념을 모두 다뤘는지 확인했어요</span></div><div class="cv-bar" data-a="rise" ${D(60)}><i style="width:${Math.round((100 * ok) / Math.max(1, v.items.length))}%"></i></div>${v.items.map((x, i) => `<div class="cv-row${x.ok ? '' : ' miss'}" data-a="rise" ${D(140 + Math.min(i, 8) * 70)}><span class="cv-ck">${x.ok ? '<svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7"/></svg>' : ''}</span><span class="cv-tx">${esc(x.l)}${x.d ? `<span>${esc(x.d)}</span>` : ''}</span>${x.n ? `<span class="cv-n">숏폼 ${x.n}</span>` : !x.ok ? '<span class="cv-n">빠짐</span>' : ''}</div>`).join('')}${ok < v.items.length && ctx.onFill ? '<button type="button" class="cv-fill">빠진 개념 만들기</button>' : ''}</div>`;
  };

  /* ======================= 12/9 owner: 읽는 썰 쇼츠 (read scene) =======================
     "영상형 말고, 텍스트가 쭉 뜨는 걸로. 초반 모션그래픽으로 글·그림이 팝업하고 그대로 정지. 씬을 여러 개로 나눠 스크롤로 넘긴다."
     "그래픽이 너무 쓰레기다" → the model no longer draws SVG coordinates. Each scene picks ONE picture part and fills in
     its data (about 40~80 output tokens instead of 500+); the engine draws it. "획일화된 디자인만 피해줘" → 20 parts,
     one type used once per page, and every page gets its own palette (12, rotated by page number).
     A page = one call (pagePass): the page's own agent decides skip / story / pictures / quiz in a single answer.
     Money is written with $ in many textbooks, so nothing here reads $...$ as math (clampR / plainR / inline). */
  const PALS = ['midnight', 'ember', 'paper', 'forest', 'grape', 'ocean', 'gold', 'rose', 'mint', 'slate', 'sunset', 'lime'];
  const palOf = (n, seed) => PALS[Math.abs(((n | 0) * 5 + (seed | 0))) % PALS.length];
  const plainR = (s) => str(s).replace(/==|\*\*/g, '');
  function clampR(s, n) {
    s = str(s).replace(/\s+/g, ' ').trim();
    if (s.length > n) s = s.slice(0, n - 1).trimEnd() + '…';
    if ((s.match(/==/g) || []).length % 2) s = s.replace(/==(?!.*==)/, '');
    return s;
  }
  const T_ = (v, n) => clampR(plainR(typeof v === 'number' ? String(v) : v), n);
  const emo = (e) => {
    e = str(e).trim();
    if (!e || /^[\x00-\x7F]+$/.test(e)) return '';
    try { if (typeof Intl !== 'undefined' && Intl.Segmenter) { const it = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(e)[Symbol.iterator]().next(); if (it && it.value) return it.value.segment; } } catch (x) {}
    return Array.from(e).slice(0, 2).join('');
  };
  const nval = (x) => { if (typeof x === 'number') return isFinite(x) ? x : NaN; const m = str(x).replace(/[,\s]/g, '').replace(/[−–]/g, '-').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : NaN; };
  const SV_ALIAS = { quadrant: 'quad', map2: 'quad', axes: 'quad', plane: 'quad', bar: 'bars', chart: 'bars', graph: 'line', pie: 'donut', compare: 'vs', formula: 'eq', equation: 'eq', steps: 'flow', number: 'big', dict: 'term', word: 'term', check: 'list', checklist: 'list', people: 'cast', actors: 'cast', balance: 'scale', seesaw: 'scale', meter: 'gauge', bill: 'receipt', calc: 'receipt', message: 'chat', talk: 'chat', kakao: 'chat', class: 'tree', kinds: 'tree', program: 'code', python: 'code', ranges: 'range', bracket: 'range', brackets: 'range', sentence: 'parse', annotate: 'parse', stacks: 'stack', layers: 'stack' };
  const SVF = {
    big: (v) => { const n = T_(v.n !== undefined ? v.n : v.w, 12); return n ? { n, t: T_(v.t, 26), bad: !!v.bad } : null; },
    chat: (v) => { const msgs = list(v.msgs || v.items, 4, (m) => { if (typeof m === 'string') m = { t: m }; const t = clampR(m && (m.t || m.text), 42); return t ? { who: T_(m.who, 8) || (m.me ? '나' : '?'), e: emo(m.e), t, me: !!m.me } : null; }); return msgs.length ? { msgs } : null; },
    vs: (v) => { const side = (s) => { if (typeof s === 'string') s = { t: s }; const t = T_(s && s.t, 10); return t ? { e: emo(s.e), t, d: T_(s.d, 26) } : null; }; const a = side(v.a), b = side(v.b); return a && b ? { a, b, win: v.win === 'a' || v.win === 'b' ? v.win : '' } : null; },
    bars: (v) => { const items = list(v.items, 5, (it) => { const l = T_(it && it.l, 10), n = nval(it && it.n); return l && isFinite(n) ? { l, n, t: T_(it.t, 10) || String(it.n) } : null; }); if (items.length < 2) return null; const o = { title: T_(v.title, 20), items, hi: Number.isInteger(v.hi) && v.hi >= 0 && v.hi < items.length ? v.hi : -1 }; const gap = T_(v.gap, 10); if (gap && gapOK(gap, items)) o.gap = gap; /* 12/10: the difference the scene is about, written on the graph ("100만 차이", "4배"); a number that is not the bars' difference or ratio is not shown */ return o; },
    line: (v) => { const pts = arr(v.pts).map(nval).filter((x) => isFinite(x)).slice(0, 12); if (pts.length < 3) return null; const p2 = arr(v.pts2).map(nval).filter((x) => isFinite(x)).slice(0, 12); const o = { title: T_(v.title, 18), pts, labels: list(v.labels, pts.length, (x) => T_(x, 6)), end: T_(v.end, 10), bad: !!v.bad }; if (p2.length === pts.length) { o.pts2 = p2; o.names = list(v.names, 2, (x) => T_(x, 8)); /* a zone comes as the writer's "!적자" or, the second time a scene is cleaned (cleanPage, then validate when the card is built), as the {t, bad} made here */ const zs = arr(v.zones).slice(0, 2).map((z) => { const zo = !!z && typeof z === 'object', t0 = String(zo ? (z.t == null ? '' : z.t) : z == null ? '' : z).trim(), t = T_(t0.replace(/^!\s*/, ''), 6); return t ? { t, bad: /^!/.test(t0) || (zo && !!z.bad) } : null; }); if (zs.length === 2 && zs[0] && zs[1]) o.zones = zs; const cn = T_(v.cross, 14); if (cn) o.cross = cn; } const ax = T_(v.x, 8), ay = T_(v.y, 8); if (ax) o.x = ax; if (ay) o.y = ay; const un = T_(v.u || v.unit, 4); if (un) o.u = un; const mk = v.mark && typeof v.mark === 'object' ? v.mark : Number.isInteger(v.mark) ? { i: v.mark } : null; if (mk && Number.isInteger(mk.i) && mk.i >= 0 && mk.i < pts.length) o.mark = { i: mk.i, t: T_(mk.t, 10) }; return o; },
    donut: (v) => { const items = list(v.items, 4, (it) => { const l = T_(it && it.l, 10), n = nval(it && it.n); if (!(l && n > 0)) return null; const o = { l, n }, t = T_(it.t, 9); if (t) o.t = t; /* the slice's own value with its unit, next to the share */ return o; }); return items.length >= 2 ? { items, center: T_(v.center, 8) } : null; },
    eq: (v) => { const parts = list(v.parts, 9, (p) => { if (typeof p === 'string' || typeof p === 'number') { const s = String(p).trim(); if (/^(?:->|=>|[→⇒➜])$/.test(s)) return { op: '→' }; if (/^[+\-−–×x*÷/=<>≥≤≠≈]$/.test(s)) return { op: s.replace(/[-–]/, '−').replace(/[x*]/, '×').replace('/', '÷') }; const t = T_(s, 12); return t ? { t, s: '' } : null; } if (p && p.op) return { op: /^(?:->|=>|[→⇒➜])$/.test(String(p.op).trim()) ? '→' : T_(p.op, 2) }; const t = T_(p && p.t, 12); return t ? { t, s: T_(p.s, 14) } : null; }); if (!(parts.filter((p) => p.t).length >= 2 && parts.some((p) => p.op))) return null; const o = { parts }; if (v.bad === true || v.wrong === true) o.bad = true; return o; },
    flow: (v) => { const steps = list(v.steps || v.items, 5, (s) => { if (typeof s === 'string') s = { t: s }; const t = T_(s && s.t, 14); return t ? { e: emo(s.e), t, d: T_(s.d, 22) } : null; }); return steps.length >= 2 ? (v.loop ? { steps, loop: true } : { steps }) : null; },
    list: (v) => { const items = list(v.items, 6, (x) => clampR(typeof x === 'string' ? x : x && x.t, 28)); if (items.length < 2) return null; const o = { title: T_(v.title, 20), items, mark: /^(check|x|num|dot)$/.test(v.mark) ? v.mark : 'check' }; const from = v.from | 0; if (from > 1 && from < 100) o.from = from; /* a numbered list that goes on from an earlier card */ return o; },
    table: (v) => { const cols = list(v.cols, 4, (c) => T_(c, 10)); const n = cl(Math.max(cols.length, ...arr(v.rows).map((r) => arr(r).length), 2), 2, 4); const rows = list(v.rows, 6, (r) => { const rr = arr(r).slice(0, n).map((c) => T_(c, n >= 4 ? 9 : n === 3 ? 12 : 16)); while (rr.length < n) rr.push(''); return rr.some(Boolean) ? rr : null; }); return rows.length ? { cols: cols.length === n ? cols : [], rows, hi: Number.isInteger(v.hi) && v.hi >= 0 && v.hi < rows.length ? v.hi : -1 } : null; },
    receipt: (v) => { const row = (r) => { const a = Array.isArray(r) ? r : r && typeof r === 'object' ? [r.l, r.n !== undefined ? r.n : r.t] : null; if (!a) return null; const l = T_(a[0], 18), n = T_(a[1], 12); return l && n ? [l, n] : null; }; let rows = list(v.rows, 7, row); const total = row(v.total); /* 12/10: a line of nothing ("받은 쌀 −0말", "이미 낸 돈 −0원") is noise */ const some = rows.filter((r) => !/^[\s+\-−–]*0+(?:\.0+)?(?![\d.,])/.test(r[1])); if (some.length >= 2) rows = some; if (rows.length < 2) return null; const o = { title: T_(v.title, 24), rows, total }; const fl = fallOf(rows, total); if (fl) o.fall = fl; return o; },
    scale: (v) => { const side = (s) => { if (typeof s === 'string') s = { t: s }; const t = T_(s && s.t, 8); return t ? { t, n: T_(s.n, 9) } : null; }; const a = side(v.a), b = side(v.b); return a && b ? { a, b, heavy: v.heavy === 'a' || v.heavy === 'b' ? v.heavy : 'even' } : null; },
    quote: (v) => { const t = clampR(v.t || v.q, 130); if (!t) return null; const o = { t, p: num(v.p, 0) | 0 }; if (typeof v.exact === 'boolean') o.exact = v.exact; return o; },
    term: (v) => { const w = T_(v.w || v.term, 16), easy = clampR(v.easy || v.mean, 46); if (!w || !easy) return null; const o = { w, en: T_(v.en, 32), easy, ex: clampR(v.ex, 46) }; const like = clampR(v.like || v.as, 46); if (like) o.like = like; return o; },   /* 12/10 round 8: "like" = the analogy line of an easy-explainer scene (owner: "개념이 어렵다 싶으면 매우 쉽고 재밌게 설명하는 슬라이드") */
    emoji: (v) => { const e = emo(v.e); return e ? { e, t: T_(v.t, 24) } : null; },
    cast: (v) => { const items = list(v.items, 3, (s) => { const e = emo(s && s.e), t = T_(s && s.t, 8); return e && t ? { e, t, d: T_(s.d, 10) } : null; }); if (items.length < 2) return null; const links = Array.isArray(v.links) ? v.links.slice(0, items.length - 1).map((x) => T_(x, 10)) : [T_(v.link, 10)]; return { items, links }; },
    gauge: (v) => { const n = nval(v.v !== undefined ? v.v : v.n); return isFinite(n) ? { v: cl(n, 0, 100), l: T_(v.l, 14), t: T_(v.t, 10) || Math.round(n) + '%', bad: !!v.bad } : null; },
    timeline: (v) => { const ev = list(v.ev || v.events || v.items, 5, (e) => { if (typeof e === 'string') e = { l: e }; const l = T_(e && e.l, 20); return l ? { t: T_(e.t, 8), l } : null; }); return ev.length >= 2 ? { ev } : null; },
    stamp: (v) => { const t = T_(v.t, 8); return t ? { t, sub: T_(v.sub, 16) } : null; },
    tree: (v) => { const root = T_(v.root || v.t, 14); const kids = list(v.kids || v.items, 5, (s) => { if (typeof s === 'string') s = { t: s }; const t = T_(s && s.t, 12); return t ? { e: emo(s.e), t, d: T_(s.d, 18) } : null; }); return root && kids.length >= 2 ? { root, kids } : null; },
    /* 12/10 parts for every subject (owner: "모든 개념 및 과목들에 맞아야 해"): code for programming pages, range for brackets and
       thresholds, parse for a sentence taken apart (language, law, definitions), stack for what a whole is made of */
    code: (v) => { const lines = arr(v.lines || v.code).slice(0, 7).map((x) => String(x == null ? '' : x).replace(/\t/g, '    ').replace(/\s+$/, '').slice(0, 36)).filter((x) => x.trim()); return lines.length ? { lines, hi: Number.isInteger(v.hi) && v.hi >= 0 && v.hi < lines.length ? v.hi : -1, out: clampR(str(v.out), 30) } : null; },
    range: (v) => { const segs = list(v.segs || v.items, 5, (g) => { if (typeof g === 'string') g = { l: g }; const l = T_(g && g.l, 10); return l ? { l, to: T_(g.to, 10) } : null; }); return segs.length >= 2 ? { title: T_(v.title, 20), segs, at: Number.isInteger(v.at) && v.at >= 0 && v.at < segs.length ? v.at : -1 } : null; },
    parse: (v) => { const t = clampR(plainR(v.t || v.s), 96); if (!t) return null; const marks = list(v.marks || v.items, 3, (m) => { const w = clampR(plainR(m && m.w), 32), g = T_(m && m.s, 18); return w && g && t.indexOf(w) >= 0 ? { w, s: g } : null; }); return marks.length ? { t, marks } : null; },
    /* 12/18 owner (품질경영 p.3: "그래프를 그려야지"): a map on two axes. Four corner names (인질·사도·테러리스트·용병), curves
       from bottom-left to top-right bent toward a corner (bend 0 = hugs top-left, 1 = hugs bottom-right), and an optional dot. */
    quad: (v) => {
      const ax = (a) => { a = a && typeof a === 'object' && !Array.isArray(a) ? a : { t: a }; const lh = Array.isArray(a.lh) ? a.lh : [a.lo, a.hi]; return { t: T_(a.t || a.l, 8), lo: T_(lh[0], 8), hi: T_(lh[1], 8) }; };
      const c = v.corners || v.c || {};
      const corners = { tl: T_(c.tl || v.tl, 7), tr: T_(c.tr || v.tr, 7), bl: T_(c.bl || v.bl, 7), br: T_(c.br || v.br, 7) };
      const nc = Object.values(corners).filter(Boolean).length;
      const curves = list(v.curves || v.lines, 5, (g) => { if (typeof g === 'string') g = { l: g }; const l = T_(g && g.l, 7); let b = Number(g && (g.bend != null ? g.bend : g.b));   /* cleaned twice (cleanPage, then the card): the second time it is b */ if (!isFinite(b)) return null; b = Math.max(0, Math.min(1, b)); return l ? { l, b } : null; });
      const areas = list(v.areas, 2, (a) => { const l = T_(a && a.l, 8), at = String(a && a.at || ''); return l && /^(tl|tr|bl|br)$/.test(at) ? { l, at } : null; });
      let me = null; if (v.me && isFinite(Number(v.me.x)) && isFinite(Number(v.me.y))) me = { x: Math.max(0, Math.min(1, +v.me.x)), y: Math.max(0, Math.min(1, +v.me.y)), l: T_(v.me.l || '나', 6) };
      if (nc < 2 && curves.length < 2) return null;
      return { title: T_(v.title, 20), x: ax(v.x), y: ax(v.y), corners, curves, areas, me };
    },
    stack: (v) => { const cols = list(v.cols, 2, (c) => { const items = list(c && c.items, 4, (it) => { const l = T_(it && it.l, 10), n = nval(it && it.n); return l && n > 0 ? { l, n, t: T_(it.t, 10) } : null; }); return items.length ? { t: T_(c.t, 12), items } : null; }); return cols.length && cols.some((c) => c.items.length >= 2) ? { title: T_(v.title, 20), cols } : null; }
  };
  /* the gap written on a bar graph must be true: its one number is the difference, the ratio ("…배") or the % difference of
     two of the bars. The bars give their values twice (n and the text t with its unit), and either reading may match:
     n 200·300 with "100만 부족", t "6천 원"·"2만 원" with "1만 4천 원". Words without a number ("딱 절반") pass. */
  function gapOK(gap, items) {
    const g = String(gap).replace(/,/g, ''), toks = g.match(/\d+(?:\.\d+)?\s?[십백천만억조]*(?:\s?\d+\s?[십백천만억조]+)*/g);
    if (!toks) return true;
    if (toks.length !== 1) return false;
    const tok = toks[0].replace(/\s/g, ''), gk = kNum(tok), gm = parseFloat(tok);
    if (!gk || !isFinite(gm)) return false;
    const near = (a, b) => isFinite(a) && isFinite(b) && Math.abs(a - b) <= Math.max(Math.abs(b) * 0.012, 1e-9);
    const vals = items.map((x) => { const m = String(x.t).replace(/,/g, '').match(/\d+(?:\.\d+)?\s?[십백천만억조]*(?:\s?\d+\s?[십백천만억조]+)*/); const k = m ? kNum(m[0].replace(/\s/g, '')) : null; return { n: Math.abs(x.n), full: k ? k.v : NaN, mant: m ? parseFloat(m[0]) : NaN }; });
    for (let i = 0; i < vals.length; i++) for (let j = i + 1; j < vals.length; j++) {
      const a = vals[i], b = vals[j];
      for (const [x, y] of [[a.n, b.n], [a.full, b.full], [a.mant, b.mant]]) {
        if (!isFinite(x) || !isFinite(y)) continue;
        const hi = Math.max(x, y), lo = Math.min(x, y), d = hi - lo;
        if (/배/.test(g)) { if (lo > 0 && (near(hi / lo, gm) || near(Math.round((hi / lo) * 10) / 10, gm) || near(Math.round(hi / lo), gm) && Math.abs(hi / lo - gm) < 0.5)) return true; continue; }
        if (/%/.test(g)) { if ((lo > 0 && Math.abs((d / lo) * 100 - gm) <= 1) || (hi > 0 && Math.abs((d / hi) * 100 - gm) <= 1) || near(d, gm)) return true; continue; }
        if (near(d, gk.v) || near(d, gm)) return true;
      }
    }
    return false;
  }
  const SV_BARE = new Set(['big', 'emoji', 'stamp', 'chat', 'vs', 'cast', 'receipt', 'quote', 'term']); /* these bring their own surface (no panel behind) */
  function fixSV(v) {
    if (!v || typeof v !== 'object') return null;
    if (v.type && SVF[v.type] && v._ok) return v;
    let t = String(v.type || '').toLowerCase().replace(/[^a-z]/g, '');
    if (!SVF[t] && SV_ALIAS[t]) t = SV_ALIAS[t];
    if (!SVF[t]) return null;
    try { const o = SVF[t](v); if (o) { o.type = t; return o; } } catch (e) {}
    return null;
  }
  /* a line of the story. Marks at the start: "!" 결정타(빨강·크게) "~" 전환(노랑) "#" 크게, a whole line in (괄호) = 작게 */
  const LINE_MARK = { '!': 'red', '~': 'yellow', '#': 'big' };
  function fixLine(x) {
    let t = '', tone = '';
    if (typeof x === 'string') t = x;
    else if (x && typeof x === 'object') { t = str(x.t || x.text); tone = str(x.tone || x.s); }
    t = t.trim();
    const m = t.match(/^([!~#])\s*(?=\S)/);
    if (m) { tone = tone || LINE_MARK[m[1]]; t = t.slice(m[0].length); }
    if (!tone && /^\(.+\)$/.test(t)) tone = 'small';
    /* 12/10: a formula line keeps its numbers whole (cut at 40 it ended "= 1,72…" and failed the sum check); the story lint asks for a shorter one */
    t = clampR(t, /=/.test(t) && /\d/.test(t) ? 64 : 40);
    if (!t) return null;
    return /^(red|yellow|big|small)$/.test(tone) ? { t, tone } : { t };
  }
  function fixScene(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const lines = arr(raw.lines || raw.text).slice(0, 9).map(fixLine).filter(Boolean);
    const v = fixSV(raw.v || raw.visual);
    if (!lines.length && !v) return null;
    const o = v ? { v, lines } : { lines };
    if (v && raw.after && lines.length) o.after = true;
    /* notes survive: cleanPage attaches them (noteScenes), and the scene passes through here again when the feed validates its card */
    const notes = arr(raw.notes).slice(0, 3).map((g) => (g && typeof g === 'object' ? { w: clampR(plainR(g.w), 18), t: clampR(plainR(g.t), 28) } : null)).filter((g) => g && g.w && g.t);
    if (notes.length) o.notes = notes;
    return o;
  }
  const fmtPct = (f) => { const p = f * 100; return (p >= 10 || p === 0 ? Math.round(p) : Math.round(p * 10) / 10) + '%'; };
  /* 12/10 owner: "xy좌표 그래프 이게 잘 그려지는지 봐봐" — two lines on real axes (break-even, supply and demand, one
     catching up with the other). Numbers stand on the y axis, the two lines are equals (accent and ink), the point where
     they meet is found here (not trusted from the writer) and read off on both axes, and the two sides of that point are
     tinted and named when the writer names them ("zones":["!손실","이익"], ! marks the bad side). */
  function xyGraph(v, D) {
    const n = v.pts.length, a = v.pts, b = v.pts2, W = 320;
    /* x: the labels' own numbers when every label is "number + the same tail" in rising order (a bare 0 may open the axis) */
    const lp = v.labels.length === n ? v.labels.map((l) => { const m = /^\s*([+\-−]?\d[\d,]*(?:\.\d+)?)\s*(.*)$/.exec(String(l || '')); return m ? { x: parseFloat(m[1].replace(/,/g, '').replace('−', '-')), tail: m[2].trim() } : null; }) : [];
    const tails = lp.filter((p) => p && !(p.x === 0 && !p.tail)).map((p) => p.tail);
    const numX = lp.length === n && lp.every((p, i) => p && isFinite(p.x) && (!i || p.x > lp[i - 1].x)) && tails.every((t) => t === tails[0]);
    const xs = numX ? lp.map((p) => p.x) : a.map((_, i) => i), xTail = numX && tails.length ? tails[0] : '';
    const xComma = v.labels.some((l) => /\d,\d/.test(String(l)));
    const fx = (x) => { if (Math.abs(x * 100 - Math.round(x * 100)) > 1e-6) return ''; const r = Math.round(x * 100) / 100; return (xComma && Math.abs(r) >= 1000 ? r.toLocaleString('en-US') : String(r)) + (/^[A-Za-z]/.test(xTail) ? ' ' : '') + xTail; };
    /* y: from zero when the values sit near it (an origin is what makes it a coordinate plane), round numbers on the axis */
    const all = a.concat(b);
    let lo = Math.min(...all), hi = Math.max(...all);
    if (hi === lo) { hi += 1; lo -= 1; }
    if (lo >= 0 && lo <= hi * 0.45) lo = 0; else lo -= (hi - lo) * 0.12;
    hi += (hi - lo) * 0.08;
    const cnt = (st) => Math.floor(hi / st + 1e-9) - Math.ceil(lo / st - 1e-9) + 1;
    let step = 0;
    for (let k = Math.ceil(Math.log10(hi - lo)); k >= -6 && !step; k--) for (const m of [5, 2, 1]) { const st = m * Math.pow(10, k), c = cnt(st); if (c >= 4) { step = c > 7 ? 2.5 * Math.pow(10, k) : st;   /* too many numbers at 2, too few at 5: 2.5 sits between */ if (c > 7 && cnt(step) < 4) step = st; break; } }
    if (!step) step = (hi - lo) / 4;
    const ticks = [];
    for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + 1e-9; k++) ticks.push(+(k * step).toPrecision(12));
    const man = ticks.every((t) => t % 1000 === 0) && Math.max(...ticks.map(Math.abs)) >= 10000;
    const fy = (y) => { const r = Math.round(y * 100) / 100; if (man && Math.abs(r) >= 10000 && r % 100 === 0) return Math.abs(r) >= 1e8 ? (+(r / 1e8).toFixed(2)).toLocaleString('en-US') + '억' : (+(r / 1e4).toFixed(2)).toLocaleString('en-US') + '만'; return Math.abs(r) >= 1000 ? r.toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(r); };
    /* where the lines meet (starting together is not meeting) */
    const cr = [];
    for (let i = 1; i < n; i++) {
      const d0 = a[i - 1] - b[i - 1], d1 = a[i] - b[i];
      if (d1 === 0) { if (d0 !== 0) cr.push({ x: xs[i], y: a[i], i }); } else if (d0 * d1 < 0) { const t = d0 / (d0 - d1); cr.push({ x: xs[i - 1] + t * (xs[i] - xs[i - 1]), y: a[i - 1] + t * (a[i] - a[i - 1]), i: -1, seg: i - 1 }); }
    }
    const one = cr.length === 1 ? cr[0] : null;
    const cyT = one ? (Math.abs(one.y * 100 - Math.round(one.y * 100)) > 1e-6 ? '약 ' + fy(+one.y.toPrecision(3)) : fy(one.y)) : '';
    /* where each line starts is read on the y axis too (a break-even chart's fixed cost, a line's intercept) */
    const st0 = [];
    const L = Math.max(24, Math.max(...ticks.map((t) => tw(fy(t), 10.5)), one ? tw(cyT, 11.5) : 0, tw(fy(a[0]), 11.5), tw(fy(b[0]), 11.5)) + 11), R = 14;
    const T = (v.title ? 30 : 8) + 28, PH = 160, base = T + PH, H = base + 23 + (v.x ? 17 : 0);
    const x0 = xs[0], x1 = xs[n - 1], PW = W - L - R;
    const X = (x) => L + (PW * (x - x0)) / (x1 - x0), Y = (y) => T + PH * (1 - (y - lo) / (hi - lo));
    const path = (q) => q.map((y, i) => (i ? 'L' : 'M') + X(xs[i]).toFixed(1) + ' ' + Y(y).toFixed(1)).join('');
    const lerp = (q, x) => { for (let i = 0; i < n - 1; i++) if (x <= xs[i + 1] || i === n - 2) return q[i] + ((x - xs[i]) / (xs[i + 1] - xs[i])) * (q[i + 1] - q[i]); return q[n - 1]; };
    const cx = one ? X(one.x) : 0, cy = one ? Y(one.y) : 0;
    const xZero = numX && xs[0] === 0;
    const grid = ticks.map((t) => (Math.abs(Y(t) - base) < 0.5 ? '' : `<line class="gr" x1="${L}" x2="${W - R}" y1="${Y(t).toFixed(1)}" y2="${Y(t).toFixed(1)}"/>`)).join('');
    [[a, 'sa'], [b, 'sb']].forEach(([q, c]) => { const py = Y(q[0]); if (q[0] === 0 || (one && Math.abs(py - cy) < 13) || st0.some((o) => Math.abs(o.py - py) < 13) || Math.abs(X(xs[0]) - L) > 1) return; st0.push({ py, c, t: fy(q[0]) }); });
    const near = (py) => (one && Math.abs(py - cy) < 13) || st0.some((o) => Math.abs(o.py - py) < 12);
    const yt = ticks.map((t) => near(Y(t)) || (t === 0 && xZero && Math.abs(Y(0) - base) < 0.5) ? '' : `<text class="yt" x="${L - 6}" y="${(Y(t) + 3.7).toFixed(1)}" text-anchor="end">${esc(fy(t))}</text>`).join('')
      + st0.map((o) => `<text class="cv ${o.c}" x="${L - 6}" y="${(o.py + 4).toFixed(1)}" text-anchor="end" data-a="fade" ${D(700)}>${esc(o.t)}</text>`).join('');
    /* x labels; the meeting point's own label stands out (added when the lines meet between two labels) */
    const cxT = one ? (one.i >= 0 ? (v.labels[one.i] || '') : numX ? fx(one.x) : '') : '';
    const xl = v.labels.length ? v.labels.map((l, i) => {
      if (i >= n || (n > 6 && i % 2 && i !== n - 1)) return '';
      const px = X(xs[i]), w = tw(l, 11), on = !!(one && one.i === i);
      if (one && one.i < 0 && cxT && Math.abs(px - cx) < (w + tw(cxT, 11.5)) / 2 + 4) return '';
      const anc = px + w / 2 > W - 2 ? 'end' : px - w / 2 < 2 ? 'start' : 'middle';
      return `<text class="xl${on ? ' on' : ''}" x="${px.toFixed(1)}" y="${base + 15}" text-anchor="${anc}">${esc(l)}</text>`;
    }).join('') + (one && one.i < 0 && cxT ? `<text class="xl on" x="${cx.toFixed(1)}" y="${base + 15}" text-anchor="middle" data-a="fade" ${D(1250)}>${esc(cxT)}</text>` : '') : '';
    const row = v.title ? 46 : 22;
    const axes = `<path class="axl" d="M${L} ${T - 8}V${base}H${W - R + 6}"/>`
      + (v.y || v.u ? `<text class="ax" x="${Math.max(2, L - 14)}" y="${row}">↑ ${esc(v.y || '')}${v.u ? `${v.y ? ' ' : ''}(${esc(v.u)})` : ''}</text>` : '')
      + (v.x ? `<text class="ax" x="${W - R + 6}" y="${H - 5}" text-anchor="end">${esc(v.x)} →</text>` : '');
    const lg = v.names && (v.names[0] || v.names[1]) ? `<text class="lg" x="${W - 6}" y="${row}" text-anchor="end" data-a="fade" ${D(500)}>${v.names[0] ? `<tspan class="k1">● ${esc(v.names[0])}</tspan>` : ''}${v.names[0] && v.names[1] ? '  ' : ''}${v.names[1] ? `<tspan class="k2">● ${esc(v.names[1])}</tspan>` : ''}</text>` : '';
    /* the two sides of the meeting point */
    let zones = '';
    if (one && v.zones) {
      const reg = (xa, xb) => { const mid = xs.filter((x) => x > xa + 1e-9 && x < xb - 1e-9); const fw = [xa].concat(mid, [xb]).map((x) => [x, lerp(a, x)]), bw = [xb].concat(mid.slice().reverse(), [xa]).map((x) => [x, lerp(b, x)]); return fw.concat(bw).map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('') + 'Z'; };
      const nBad = v.zones.filter((z) => z.bad).length;
      zones = [[x0, one.x, 0.3], [one.x, x1, 0.7]].map((s, k) => {
        if (!(s[1] - s[0] > (x1 - x0) * 0.04)) return '';
        const z = v.zones[k], cls = z.bad ? ' bad' : nBad === 1 ? ' good' : '';
        const xz = s[0] + (s[1] - s[0]) * s[2], ya = Y(lerp(a, xz)), yb = Y(lerp(b, xz)), gap = Math.abs(ya - yb), w = tw(z.t, 12.5);
        let ty = (ya + yb) / 2 + 4.5;
        if (gap < 19) { ty = Math.max(ya, yb) + 17; if (ty > base - 5) ty = Math.min(ya, yb) - 9; }
        const tx = Math.min(Math.max(X(xz), L + w / 2 + 5), W - R - w / 2 - 1);
        return `<path class="zn${cls}" d="${reg(s[0], s[1])}" data-a="fade" ${D(900 + k * 160)}/><text class="zt${cls}" x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle" data-a="pop" ${D(1320 + k * 160)}>${esc(z.t)}</text>`;
      }).join('');
    }
    /* the meeting point: guides to both axes, its two values, its name */
    let meet = '', mark = '';
    const mk = v.mark || null, mkMeet = !!(one && mk && (one.i >= 0 ? mk.i === one.i : mk.i === one.seg || mk.i === one.seg + 1));
    const name = one ? v.cross || (mkMeet ? mk.t : '') : '';
    if (one) {
      const sl = (q) => { const i = one.i >= 0 ? Math.min(Math.max(one.i, 1), n - 1) : one.seg + 1; return q[i] - q[i - 1]; };
      const ra = sl(a), rb = sl(b), side = ra > 0 && rb > 0 ? -1 : ra < 0 && rb < 0 ? 1 : 0;   /* -1: the free corner is up-left, 1: up-right, 0: straight up */
      let bub = '';
      if (name) {
        const w = Math.max(34, tw(name, 12.5) + 16), up = cy - T > 40;
        let bx = side < 0 ? cx - w + 12 : side > 0 ? cx - 12 : cx - w / 2;
        if (!up) bx = side < 0 ? cx - 12 : side > 0 ? cx - w + 12 : cx - w / 2;
        bx = Math.min(Math.max(bx, L + 3), W - R - w + 8);
        const by = up ? cy - 36 : cy + 14;
        bub = `<rect class="mb" x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${w.toFixed(0)}" height="22" rx="7"/><text class="mt" x="${(bx + w / 2).toFixed(1)}" y="${(by + 15.4).toFixed(1)}" text-anchor="middle">${esc(name)}</text>`;
      }
      meet = `<path class="gd" d="M${cx.toFixed(1)} ${base}V${cy.toFixed(1)}H${L}" data-a="fade" ${D(1100)}/><text class="cv" x="${L - 6}" y="${(cy + 4).toFixed(1)}" text-anchor="end" data-a="fade" ${D(1250)}>${esc(cyT)}</text><g data-a="pop" ${D(1180)}><circle class="cp" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="6.5"/>${bub}</g>`;
    } else if (cr.length > 1) meet = cr.map((c, k) => `<circle class="cp" cx="${X(c.x).toFixed(1)}" cy="${Y(c.y).toFixed(1)}" r="5" data-a="pop" ${D(1100 + k * 120)}/>`).join('');
    if (mk && !(one && mkMeet) && !(one && !name && false)) {
      const mx = X(xs[mk.i]), my = Y(a[mk.i]), mw = mk.t ? Math.max(34, tw(mk.t, 12.5) + 16) : 0, bx = Math.min(Math.max(mx - mw / 2, L + 3), W - R - mw + 8), up = my - T > 40, by = up ? my - 36 : my + 14;
      mark = `<g data-a="pop" ${D(1320)}><circle class="pk" cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="8"/>${mk.t ? `<rect class="mb" x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${mw.toFixed(0)}" height="22" rx="7"/><text class="mt" x="${(bx + mw / 2).toFixed(1)}" y="${(by + 15.4).toFixed(1)}" text-anchor="middle">${esc(mk.t)}</text>` : ''}</g>`;
    }
    const dots = (q, c) => q.map((y, i) => `<circle class="${c}" cx="${X(xs[i]).toFixed(1)}" cy="${Y(y).toFixed(1)}" r="3" data-a="pop" ${D(260 + (i * 520) / n)}/>`).join('');
    return `<div class="sv2 sv2-line xy"><svg viewBox="0 0 ${W} ${H}" role="img">${v.title ? `<text class="tt" x="2" y="22" data-a="fade" ${D(0)}>${esc(v.title)}</text>` : ''}${lg}${grid}${zones}${axes}${yt}${xl}
        <path class="lb" d="${path(b)}" pathLength="1" data-a="draw" ${D(380)}/><path class="la" d="${path(a)}" pathLength="1" data-a="draw" ${D(120)}/>
        ${dots(b, 'db')}${dots(a, 'da')}${meet}${mark}</svg></div>`;
  }

  const SVR = {
    big: (v, D) => `<div class="sv2 sv2-big${v.bad ? ' bad' : ''}"><b class="n n${v.n.length <= 4 ? 1 : v.n.length <= 6 ? 2 : v.n.length <= 9 ? 3 : 4}" data-a="pop" ${D(0)}>${esc(v.n)}</b>${v.t ? `<p data-a="rise" ${D(260)}>${esc(v.t)}</p>` : ''}</div>`,
    chat: (v, D) => `<div class="sv2 sv2-chat">${v.msgs.map((m, i) => `<div class="m${m.me ? ' me' : ''}" data-a="rise" ${D(i * 300)}>${m.me ? '' : `<span class="av">${esc(m.e || Array.from(m.who)[0] || '?')}</span>`}<div class="b"><small>${esc(m.who)}</small><p>${inline(m.t)}</p></div></div>`).join('')}</div>`,
    vs: (v, D) => { const side = (s, k, i) => `<div class="s ${k}${v.win === k ? ' win' : v.win ? ' lose' : ''}" data-a="rise" ${D(i * 200)}>${s.e ? `<span class="e">${esc(s.e)}</span>` : ''}<b>${esc(s.t)}</b>${s.d ? `<p>${esc(s.d)}</p>` : ''}</div>`; return `<div class="sv2 sv2-vs">${side(v.a, 'a', 0)}<i data-a="pop" ${D(380)}>VS</i>${side(v.b, 'b', 1)}</div>`; },
    bars: (v, D) => {
      const mx = Math.max(...v.items.map((x) => Math.abs(x.n))) || 1, n = v.items.length;
      const cls = (x, i) => (i === v.hi ? ' hi' : '') + (x.n < 0 ? ' neg' : '');
      /* 12/10 owner: "그래프는 그리는 거지? 시각적인 자료가 핵심이야" — up to four short-named bars stand up as columns with the
         value on top (read as a graph at a glance); the difference the scene is about (gap) is written between two columns */
      const cols = n <= 4 && v.items.every((x) => x.l.length <= 7 && x.t.length <= 8);
      if (cols) {
        const H = 132, hs = v.items.map((x) => Math.max(6, Math.round((H * Math.abs(x.n)) / mx)));
        let gp = '';
        if (v.gap && n === 2 && Math.abs(hs[0] - hs[1]) >= 4) { const lo = Math.min(hs[0], hs[1]), hi = Math.max(hs[0], hs[1]); gp = `<span class="gl" style="bottom:${lo}px" data-a="fade" ${D(520)}></span><span class="gp" style="bottom:${lo}px;height:${hi - lo}px" data-a="fade" ${D(560)}></span><em class="gt" style="bottom:${Math.round(Math.max(lo + (hi - lo) / 2 - 12, 4))}px" data-a="pop" ${D(680)}>${esc(v.gap)}</em>`; }
        const cap = v.gap && !gp ? `<em class="gt" data-a="pop" ${D(680)}>${esc(v.gap)}</em>` : '';
        return `<div class="sv2 sv2-bars cv n${n}">${v.title || cap ? `<p class="tt${cap ? ' wg' : ''}"><span data-a="rise" ${D(0)}>${esc(v.title)}</span>${cap}</p>` : ''}<div class="cw">${v.items.map((x, i) => `<div class="cc${cls(x, i)}"><b data-a="rise" ${D(300 + i * 140)}>${esc(x.t)}</b><i style="height:${hs[i]}px;--d:${Math.round(D.at(140 + i * 140))}ms" data-a="grow"></i></div>`).join('')}${gp}</div><div class="cl">${v.items.map((x, i) => `<span class="${cls(x, i).trim()}" data-a="fade" ${D(80 + i * 140)}>${esc(x.l)}</span>`).join('')}</div></div>`;
      }
      return `<div class="sv2 sv2-bars">${v.title ? `<p class="tt" data-a="rise" ${D(0)}>${esc(v.title)}</p>` : ''}${v.items.map((x, i) => { const c = cls(x, i); return `<span class="l${c}" data-a="rise" ${D(80 + i * 120)}>${esc(x.l)}</span><span class="tr${c}" data-a="fade" ${D(80 + i * 120)}><i style="width:${Math.max(4, Math.round((100 * Math.abs(x.n)) / mx))}%;--d:${Math.round(D.at(220 + i * 120))}ms" data-a="growX"></i></span><b class="${c.trim()}" data-a="rise" ${D(260 + i * 120)}>${esc(x.t)}</b>`; }).join('')}${v.gap ? `<em class="gt row" data-a="pop" ${D(300 + n * 120)}>${esc(v.gap)}</em>` : ''}</div>`;
    },
    line: (v, D) => {
      if (v.pts2) return xyGraph(v, D);
      /* 12/10: a graph is read by its numbers — with six points or fewer (one line) every point carries its value (and unit) */
      const fmtV = (y) => { const r = Math.round(y * 100) / 100; return (Math.abs(r) >= 1000 ? r.toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(r)) + (v.u ? (/^[A-Za-z]/.test(v.u) ? ' ' : '') + v.u : ''); };
      const vals = !v.pts2 && v.pts.length <= 6, ends = !v.pts2 && v.pts.length > 6;
      const W = 320, H = vals ? 216 : 196, L = vals ? 18 : 14, R = v.end ? Math.max(40, tw(v.end, 13) + 26) : vals ? 26 : 20, T = (v.title || v.pts2 ? 42 : 18) + (v.y ? 16 : 0) + (vals || ends ? 12 : 0), XB = v.x ? 16 : 0, B = (v.labels.length ? 30 : 14) + XB;
      const all = v.pts.concat(v.pts2 || []);
      let lo = Math.min(...all), hi = Math.max(...all);
      if (hi === lo) { hi += 1; lo -= 1; }
      const pad = (hi - lo) * 0.16; lo -= pad; hi += pad;
      const n = v.pts.length;
      const X = (i) => L + ((W - L - R) * i) / (n - 1), Y = (y) => T + (H - T - B) * (1 - (y - lo) / (hi - lo));
      const path = (pts) => pts.map((y, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(y).toFixed(1)).join('');
      const id = uid(), p1 = path(v.pts);
      const grid = [0, 0.33, 0.66, 1].map((f) => `<line class="gr" x1="${L}" x2="${W - R}" y1="${(T + (H - T - B) * f).toFixed(1)}" y2="${(T + (H - T - B) * f).toFixed(1)}"/>`).join('');
      const labs = v.labels.length ? v.labels.map((l, i) => (i >= n || (v.labels.length > 6 && i % 2 && i !== n - 1) ? '' : `<text class="xl" x="${X(i).toFixed(1)}" y="${H - 8 - XB}" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}">${esc(l)}</text>`)).join('') : '';
      /* 12/10: what the two axes are, and one point picked out with a word (where two things meet, the top, the turn) */
      const axes = (v.y ? `<text class="ax" x="${L}" y="${T - (vals || ends ? 22 : 8)}">↑ ${esc(v.y)}</text>` : '') + (v.x ? `<text class="ax" x="${W - R}" y="${H - 5}" text-anchor="end">${esc(v.x)} →</text>` : '');
      let mark = '';
      if (v.mark) { const mx = X(v.mark.i), my = Y(v.pts[v.mark.i]), mw = v.mark.t ? Math.max(34, tw(v.mark.t, 12.5) + 16) : 0, bx = Math.min(Math.max(mx - mw / 2, 2), W - mw - 2), up = my - T > 34, by = up ? my - 36 : my + 14; mark = `<g data-a="pop" ${D(980)}><circle class="pk" cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="8.5"/>${v.mark.t ? `<rect class="mb" x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${mw.toFixed(0)}" height="22" rx="7"/><text class="mt" x="${(bx + mw / 2).toFixed(1)}" y="${(by + 15.4).toFixed(1)}" text-anchor="middle">${esc(v.mark.t)}</text>` : ''}</g>`; }
      const ex = X(n - 1), ey = Y(v.pts[n - 1]), ew = Math.max(30, tw(v.end, 13) + 14);
      let pv = '';
      if (vals || ends) {
        const txt = v.pts.map(fmtV), gapX = (W - L - R) / (n - 1), tooWide = Math.max(...txt.map((t) => tw(t, 12))) > gapX - 4;
        const iMax = v.pts.indexOf(Math.max(...v.pts)), iMin = v.pts.indexOf(Math.min(...v.pts));
        pv = v.pts.map((y, i) => {
          if (ends ? i !== iMax && i !== iMin : tooWide && i && i !== n - 1) return '';
          if (v.mark && v.mark.i === i && v.mark.t) return '';
          const x = X(i), py = Y(y), w = tw(txt[i], 12);
          /* above the point; under it when the line climbs steeply into the label from the left or the label would leave the top */
          const prev = i ? Y(v.pts[i - 1]) : py, next = i < n - 1 ? Y(v.pts[i + 1]) : py;
          const under = py - 20 < T - 14 || (prev < py - 14 && next < py - 14);
          const lean = under ? 0 : prev < py - 12 ? w / 2 - 3 : next < py - 12 ? 3 - w / 2 : 0;
          const tx = Math.min(Math.max(x + lean, 2 + w / 2), W - 2 - w / 2);
          return `<text class="pv" x="${tx.toFixed(1)}" y="${(under ? py + 19 : py - 10).toFixed(1)}" text-anchor="middle" data-a="fade" ${D(520 + (i * 500) / n)}>${esc(txt[i])}</text>`;
        }).join('');
      }
      return `<div class="sv2 sv2-line${v.bad ? ' bad' : ''}"><svg viewBox="0 0 ${W} ${H}" role="img"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="g0"/><stop offset="1" class="g1"/></linearGradient></defs>${grid}
        ${v.title ? `<text class="tt" x="${L}" y="24" data-a="fade" ${D(0)}>${esc(v.title)}</text>` : ''}
        ${v.pts2 ? `<text class="lg" x="${W - 8}" y="24" text-anchor="end" data-a="fade" ${D(500)}>${v.names && v.names[0] ? `<tspan class="k1">● ${esc(v.names[0])}</tspan>  ` : ''}<tspan class="k2">● ${esc((v.names && v.names[1]) || '')}</tspan></text><path class="ln2" d="${path(v.pts2)}" data-a="fade" ${D(420)}/>` : ''}
        <path class="ar" d="${p1}L${ex.toFixed(1)} ${H - B}L${L} ${H - B}Z" fill="url(#${id})" data-a="fade" ${D(640)}/>
        <path class="ln1" d="${p1}" pathLength="1" data-a="draw" ${D(120)}/>
        ${v.pts.map((y, i) => `<circle class="dt" cx="${X(i).toFixed(1)}" cy="${Y(y).toFixed(1)}" r="${i === n - 1 ? 6 : 3.5}" data-a="pop" ${D(160 + (i * 600) / n)}/>`).join('')}
        ${v.end ? `<g data-a="pop" ${D(880)}><rect class="eb" x="${(ex + 9).toFixed(1)}" y="${(ey - 13).toFixed(1)}" width="${ew.toFixed(0)}" height="26" rx="8"/><text class="et" x="${(ex + 9 + ew / 2).toFixed(1)}" y="${(ey + 4.6).toFixed(1)}" text-anchor="middle">${esc(v.end)}</text></g>` : ''}
        ${pv}${labs}${axes}${mark}</svg></div>`;
    },
    donut: (v, D) => {
      const tot = v.items.reduce((a, x) => a + x.n, 0) || 1, C = 2 * Math.PI * 42;
      let acc = 0;
      const segs = v.items.map((x, i) => { const f = x.n / tot; const s = `<g data-a="fade" ${D(i * 200)}><circle class="sg sg${i}" cx="60" cy="60" r="42" fill="none" stroke-width="17" stroke-dasharray="${Math.max(0, f * C - 2).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-acc * C).toFixed(2)}"/></g>`; acc += f; return s; }).join('');
      const top = v.items.reduce((a, x) => (x.n > a.n ? x : a), v.items[0]);
      const ct = v.center || fmtPct(top.n / tot);
      const cz = tw(ct, 22) <= 50 ? '' : tw(ct, 16) <= 54 ? ' sm' : ' xs';
      return `<div class="sv2 sv2-donut"><svg viewBox="0 0 120 120" role="img"><g transform="rotate(-90 60 60)">${segs}</g><text class="ct${cz}" x="60" y="${cz ? 65 : 67}" text-anchor="middle" data-a="pop" ${D(520)}>${esc(ct)}</text></svg><div class="lg">${v.items.map((x, i) => `<div class="lr" data-a="rise" ${D(200 + i * 160)}><i class="sw sw${i}"></i><span>${esc(x.l)}${x.t ? `<small>${esc(x.t)}</small>` : ''}</span><b>${fmtPct(x.n / tot)}</b></div>`).join('')}</div></div>`;
    },
    eq: (v, D) => {
      let seenEq = false;
      const wide = v.parts.reduce((a, p) => a + (p.op ? 26 : Math.max(tw(p.t, 17), tw(p.s || '', 12)) + 30), 0) > 300;
      return `<div class="sv2 sv2-eq${wide ? ' wide' : ''}${v.bad ? ' bad' : ''}">${v.bad ? `<em class="xb" data-a="pop" ${D(v.parts.length * 140 + 160)}>✕ ${mathBad(v.parts.map((p) => (p.op ? p.op : p.t)).join(' ')) ? '틀린 셈' : '틀린 생각'}</em>` : ''}${v.parts.map((p, i) => { if (p.op) { const br = p.op === '=' && wide && !seenEq ? '<span class="br"></span>' : ''; if (p.op === '=' || p.op === '→') seenEq = true; return `${br}<i class="op" data-a="pop" ${D(i * 140)}>${esc(p.op)}</i>`; } return `<div class="p${seenEq ? ' res' : ''}" data-a="rise" ${D(i * 140)}><b>${esc(p.t)}</b>${p.s ? `<small>${esc(p.s)}</small>` : ''}</div>`; }).join('')}</div>`;
    },
    flow: (v, D) => { const hz = v.steps.length <= 3 && v.steps.every((s) => s.t.length <= 6 && (!s.d || s.d.length <= 8)); return `<div class="sv2 sv2-flow ${hz ? 'h' : 'v'}">${v.steps.map((s, i) => `${i && hz ? `<i class="ar" data-a="fade" ${D(i * 260 - 60)}>➜</i>` : ''}<div class="st" data-a="rise" ${D(i * 260)}>${hz ? '' : `<span class="no">${i + 1}</span>`}${s.e ? `<span class="e">${esc(s.e)}</span>` : ''}<span class="tx"><b>${esc(s.t)}</b>${s.d ? `<small>${esc(s.d)}</small>` : ''}</span></div>`).join('')}${v.loop ? `<div class="lp" data-a="fade" ${D(v.steps.length * 260 + 80)}><svg viewBox="0 0 300 26" preserveAspectRatio="none" aria-hidden="true"><path d="M262 1V11Q262 19 254 19H46Q38 19 38 11V7"/><path class="hd" d="M31 10L38 1L45 10Z"/></svg><span>다시 처음으로</span></div>` : ''}</div>`; },
    list: (v, D) => `<div class="sv2 sv2-list mk-${v.mark}">${v.title ? `<p class="tt" data-a="rise" ${D(0)}>${esc(v.title)}</p>` : ''}${v.items.map((x, i) => `<div class="li" data-a="rise" ${D(100 + i * 160)}><i>${v.mark === 'num' ? (v.from || 1) + i : v.mark === 'x' ? '✕' : v.mark === 'dot' ? '' : '✓'}</i><span>${inline(x)}</span></div>`).join('')}</div>`,
    table: (v, D) => `<div class="sv2 sv2-table c${v.rows[0].length}"><table>${v.cols.length ? `<thead><tr data-a="fade" ${D(0)}>${v.cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>` : ''}<tbody>${v.rows.map((r, i) => `<tr class="${i === v.hi ? 'hi' : ''}" data-a="rise" ${D(100 + i * 140)}>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`,
    receipt: (v, D) => {
      /* 12/10 owner: "시각적인 자료가 핵심이야" — a ledger that runs from a first amount to its total is a staircase graph:
         every line's bar starts where the line above ended, what is taken away runs back, and the total stands on its own */
      if (v.fall) {
        const d = v.fall.d, tot = v.fall.tot, lv = [];
        let run = 0; d.forEach((x) => { run += x; lv.push(run); });
        const lo = Math.min(0, tot, ...lv), hi = Math.max(0, tot, ...lv), span = hi - lo || 1;
        const at = (x) => ((x - lo) / span) * 100;
        const sg = (t, x, i) => (/^\s*[+\-−–]/.test(t) || !i ? t : (x < 0 ? '−' : '+') + t);
        const zero = lo < 0 ? `<s style="left:${at(0).toFixed(2)}%"></s>` : '';
        const rows = v.rows.map((r, i) => {
          const from = i ? lv[i - 1] : 0, to = lv[i], k = !i ? 'st' : d[i] < 0 ? 'neg' : 'pos';
          const left = at(Math.min(from, to)), w = Math.max(1.6, (Math.abs(to - from) / span) * 100);
          return `<span class="l" data-a="rise" ${D(80 + i * 170)}>${esc(r[0])}</span><span class="tr ${k}" data-a="fade" ${D(80 + i * 170)}>${zero}<i style="left:${left.toFixed(2)}%;width:${w.toFixed(2)}%;--d:${Math.round(D.at(200 + i * 170))}ms" data-a="growX"></i><u style="left:${at(to).toFixed(2)}%"></u></span><b class="${k}" data-a="rise" ${D(240 + i * 170)}>${esc(sg(r[1], d[i], i))}</b>`;
        }).join('');
        const n = v.rows.length, tl = at(Math.min(0, tot)), tw2 = Math.max(1.6, (Math.abs(tot) / span) * 100);
        return `<div class="sv2 sv2-fall">${v.title ? `<p class="tt" data-a="rise" ${D(0)}>${esc(v.title)}</p>` : ''}${rows}<span class="l tot" data-a="rise" ${D(160 + n * 170)}>${esc(v.total[0])}</span><span class="tr tot${tot < 0 ? ' neg' : ''}" data-a="fade" ${D(160 + n * 170)}>${zero}<i style="left:${tl.toFixed(2)}%;width:${tw2.toFixed(2)}%;--d:${Math.round(D.at(280 + n * 170))}ms" data-a="growX"></i></span><b class="tot${tot < 0 ? ' neg' : ''}" data-a="pop" ${D(380 + n * 170)}>${esc(v.total[1])}</b></div>`;
      }
      const cls = (n) => (/^\s*[-−–]/.test(n) ? 'neg' : /^\s*\+/.test(n) ? 'pos' : ''); return `<div class="sv2 sv2-receipt"><div class="rot"><div class="paper" data-a="rise" ${D(0)}><p class="tt">${esc(v.title || '영수증')}</p>${v.rows.map((r, i) => `<div class="rw" data-a="fade" ${D(240 + i * 150)}><span>${esc(r[0])}</span><b class="${cls(r[1])}">${esc(r[1])}</b></div>`).join('')}${v.total ? `<div class="tot" data-a="pop" ${D(320 + v.rows.length * 150)}><span>${esc(v.total[0])}</span><b class="${cls(v.total[1])}">${esc(v.total[1])}</b></div>` : ''}</div></div></div>`; },
    scale: (v, D) => {
      const s = v.heavy === 'a' ? 1 : v.heavy === 'b' ? -1 : 0, th = (s * 9 * Math.PI) / 180, cx = 160, cy = 126, hl = 100;
      const lx = cx - hl * Math.cos(th), ly = cy + hl * Math.sin(th), rx = cx + hl * Math.cos(th), ry = cy - hl * Math.sin(th);
      const box = (x, y, sd, k, i) => `<g class="bx ${k}${v.heavy === k ? ' hv' : ''}" data-a="pop" ${D(220 + i * 220)}><rect x="${(x - 56).toFixed(1)}" y="${(y - 72).toFixed(1)}" width="112" height="66" rx="13"/><text class="bl" x="${x.toFixed(1)}" y="${(y - (sd.n ? 46 : 33)).toFixed(1)}" text-anchor="middle">${esc(sd.t)}</text>${sd.n ? `<text class="bn" x="${x.toFixed(1)}" y="${(y - 20).toFixed(1)}" text-anchor="middle">${esc(sd.n)}</text>` : ''}</g>`;
      return `<div class="sv2 sv2-scale"><svg viewBox="0 0 320 178" role="img"><polygon class="fu" points="${cx - 24},170 ${cx + 24},170 ${cx},${cy + 2}" data-a="fade" ${D(0)}/><line class="gd" x1="64" x2="256" y1="171" y2="171"/><line class="bm" x1="${lx.toFixed(1)}" y1="${ly.toFixed(1)}" x2="${rx.toFixed(1)}" y2="${ry.toFixed(1)}" data-a="fade" ${D(80)}/>${box(lx, ly, v.a, 'a', 0)}${box(rx, ry, v.b, 'b', 1)}</svg></div>`;
    },
    quote: (v, D) => `<div class="sv2 sv2-quote"><div class="q" data-a="rise" ${D(0)}><span class="tg">교재${v.p ? ' p.' + v.p : ''}${v.exact === false ? ' 내용' : ' 원문'}</span><p>${inline(v.t)}</p></div></div>`,
    term: (v, D) => `<div class="sv2 sv2-term${v.like ? ' lk' : ''}"><div class="c" data-a="rise" ${D(0)}><span class="k">${v.like ? '쉽게 말하면' : '용어 풀이'}</span><b>${esc(v.w)}</b>${v.en ? `<small>${esc(v.en)}</small>` : ''}<p class="ez" data-a="rise" ${D(260)}>${v.like ? '<em>=</em>' : ''}${inline(v.easy)}</p>${v.like ? `<p class="lk" data-a="pop" ${D(520)}><i>비유</i><span>${inline(v.like)}</span></p>` : ''}${v.ex ? `<p class="ex" data-a="rise" ${D(v.like ? 700 : 420)}><i>예</i><span>${inline(v.ex)}</span></p>` : ''}</div></div>`,
    emoji: (v, D) => `<div class="sv2 sv2-emoji"><span class="e" data-a="pop" ${D(0)}>${esc(v.e)}</span>${v.t ? `<p data-a="rise" ${D(260)}>${esc(v.t)}</p>` : ''}</div>`,
    cast: (v, D) => `<div class="sv2 sv2-cast n${v.items.length}">${v.items.map((s, i) => `${i ? `<div class="lk" data-a="fade" ${D(i * 280 - 80)}><em>${esc(v.links[i - 1] || '') || '&nbsp;'}</em><i></i></div>` : ''}<div class="a" data-a="pop" ${D(i * 280)}><span class="e">${esc(s.e)}</span><b>${esc(s.t)}</b>${s.d ? `<small>${esc(s.d)}</small>` : ''}</div>`).join('')}</div>`,
    gauge: (v, D) => `<div class="sv2 sv2-gauge${v.bad ? ' bad' : ''}"><svg viewBox="0 0 220 134" role="img"><path class="bg" d="M20 112A90 90 0 0 1 200 112" pathLength="100"/><path class="fg" d="M20 112A90 90 0 0 1 200 112" pathLength="100" stroke-dasharray="${v.v.toFixed(1)} 100" data-a="fade" ${D(140)}/><text class="gt" x="110" y="102" text-anchor="middle" data-a="pop" ${D(440)}>${esc(v.t)}</text>${v.l ? `<text class="gl" x="110" y="127" text-anchor="middle">${esc(v.l)}</text>` : ''}</svg></div>`,
    timeline: (v, D) => `<div class="sv2 sv2-tl">${v.ev.map((e, i) => `<div class="ev${i === v.ev.length - 1 ? ' last' : ''}" data-a="rise" ${D(i * 220)}><span class="t">${esc(e.t)}</span><i></i><b>${esc(e.l)}</b></div>`).join('')}</div>`,
    stamp: (v, D) => `<div class="sv2 sv2-stamp"><div class="rot"><div class="s" data-a="slam" ${D(160)}>${v.sub ? `<small>${esc(v.sub)}</small>` : ''}<b class="${v.t.length > 5 ? 'sm' : ''}">${esc(v.t)}</b></div></div></div>`,
    tree: (v, D) => `<div class="sv2 sv2-tree"><div class="rt" data-a="pop" ${D(0)}>${esc(v.root)}</div><div class="ks">${v.kids.map((k, i) => `<div class="kd" data-a="rise" ${D(200 + i * 170)}>${k.e ? `<span class="e">${esc(k.e)}</span>` : ''}<span class="tx"><b>${esc(k.t)}</b>${k.d ? `<small>${esc(k.d)}</small>` : ''}</span></div>`).join('')}</div></div>`,
    /* 12/10 parts for every subject. code: an editor window, the line that matters lit, what it prints underneath.
       range: bands in a row (or a ladder when the names are long) with each boundary written on the line between two bands.
       parse: the sentence itself with its pieces coloured, and each piece named underneath in the same colour.
       stack: one or two columns built from their parts; two columns stand on the same floor so their heights compare. */
    code: (v, D) => `<div class="sv2 sv2-code"><div class="cw" data-a="rise" ${D(0)}><div class="cb"><i></i><i></i><i></i></div>${v.lines.map((l, i) => `<div class="cl${i === v.hi ? ' hi' : ''}" data-a="fade" ${D(180 + i * 110)}><span class="no">${i + 1}</span><code>${esc(l)}</code></div>`).join('')}</div>${v.out ? `<div class="co" data-a="pop" ${D(300 + v.lines.length * 110)}><span>실행 결과</span><b>${esc(v.out)}</b></div>` : ''}</div>`,
    quad: (v, D) => {
      const W = 300, H = 230, L = 40, T = 26, R = 260, B = 196, pw = R - L, ph = B - T;
      const P = (x, y) => [(L + x * pw).toFixed(1), (B - y * ph).toFixed(1)];
      const cn = { tl: [L + 6, T + 4, 'start', 'tl'], tr: [R - 6, T + 4, 'end', 'tr'], bl: [L + 6, B - 6, 'start', 'bl'], br: [R - 6, B - 6, 'end', 'br'] };
      const chip = (k, i) => { const t = v.corners[k]; if (!t) return ''; const [x, y, an] = cn[k]; const w = Math.max(30, t.length * 13 + 14), rx = an === 'end' ? x - w : x, ry = k[0] === 't' ? y : y - 22; return `<g class="qc qc-${k}" data-a="pop" ${D(700 + i * 160)}><rect x="${rx}" y="${ry}" width="${w}" height="22" rx="11"/><text x="${rx + w / 2}" y="${ry + 15.5}" text-anchor="middle">${esc(t)}</text></g>`; };
      const curves = v.curves.map((g, i) => { const [x0, y0] = P(0, 0), [x1, y1] = P(1, 1), [cx, cy] = P(g.b, 1 - g.b); const t = v.curves.length > 2 ? 0.3 + (i * 0.5) / (v.curves.length - 1) : 0.72, mx = (1 - t) * (1 - t) * +x0 + 2 * t * (1 - t) * +cx + t * t * +x1, my = (1 - t) * (1 - t) * +y0 + 2 * t * (1 - t) * +cy + t * t * +y1; return `<g data-a="fade" ${D(300 + i * 150)}><path class="qv" d="M${x0} ${y0} Q${cx} ${cy} ${x1} ${y1}"/><text class="ql" x="${(mx + 6).toFixed(1)}" y="${(my + 12).toFixed(1)}">${esc(g.l)}</text></g>`; }).join('');
      const areas = v.areas.map((a, i) => { const l = a.at[1] === 'l', x = l ? L + 8 : R - 8, y = a.at[0] === 't' ? T + 42 : B - 32; return `<text class="qa" x="${x}" y="${y}" text-anchor="${l ? 'start' : 'end'}" data-a="fade" ${D(500 + i * 150)}>${esc(a.l)}</text>`; }).join('');
      const me = v.me ? (() => { const [x, y] = P(v.me.x, v.me.y); return `<g data-a="pop" ${D(1400)}><circle class="qm" cx="${x}" cy="${y}" r="7"/><text class="qml" x="${(+x + 10).toFixed(1)}" y="${(+y + 4).toFixed(1)}">${esc(v.me.l)}</text></g>`; })() : '';
      const axes = `<g data-a="fade" ${D(0)}><path class="qx" d="M${L} ${T - 8} L${L} ${B} L${R + 8} ${B}"/><path class="qg" d="M${(L + pw / 2).toFixed(1)} ${T} L${(L + pw / 2).toFixed(1)} ${B} M${L} ${(T + ph / 2).toFixed(1)} L${R} ${(T + ph / 2).toFixed(1)}"/>`
        + (v.x.t ? `<text class="qt" x="${(L + pw / 2).toFixed(1)}" y="${B + 30}" text-anchor="middle">${esc(v.x.t)} →</text>` : '')
        + (v.x.lo ? `<text class="qs" x="${L}" y="${B + 14}">${esc(v.x.lo)}</text>` : '') + (v.x.hi ? `<text class="qs" x="${R}" y="${B + 14}" text-anchor="end">${esc(v.x.hi)}</text>` : '')
        + (v.y.t ? `<text class="qt" transform="translate(${L - 24} ${(T + ph / 2).toFixed(1)}) rotate(-90)" text-anchor="middle">${esc(v.y.t)} →</text>` : '')
        + (v.y.hi ? `<text class="qs" x="${L - 4}" y="${T + 4}" text-anchor="end">${esc(v.y.hi)}</text>` : '') + (v.y.lo ? `<text class="qs" x="${L - 4}" y="${B}" text-anchor="end">${esc(v.y.lo)}</text>` : '') + '</g>';
      return `<div class="sv2 sv2-quad">${v.title ? `<p class="tt" data-a="rise" ${D(0)}>${esc(v.title)}</p>` : ''}<svg viewBox="0 0 ${W} ${H + 12}" role="img">${axes}${areas}${curves}${['tl', 'tr', 'bl', 'br'].map(chip).join('')}${me}</svg></div>`;
    },
    range: (v, D) => {
      const tall = v.segs.length > 3 || v.segs.some((g) => g.l.length > 5 || (g.to || '').length > 6);
      return `<div class="sv2 sv2-range ${tall ? 'v' : 'h'}">${v.title ? `<p class="tt" data-a="rise" ${D(0)}>${esc(v.title)}</p>` : ''}<div class="rg">${v.segs.map((g, i) => `<div class="sg${i === v.at ? ' at' : ''}" data-a="rise" ${D(120 + i * 170)}><b>${esc(g.l)}</b>${i === v.at ? '<i class="pin">여기</i>' : ''}</div>${i < v.segs.length - 1 ? `<span class="bd" data-a="fade" ${D(220 + i * 170)}>${g.to ? `<small>${esc(g.to)}</small>` : ''}</span>` : ''}`).join('')}</div></div>`;
    },
    parse: (v, D) => {
      const hits = [];
      v.marks.forEach((m, k) => { let at = v.t.indexOf(m.w); while (at >= 0 && hits.some((h) => at < h.b && at + m.w.length > h.a)) at = v.t.indexOf(m.w, at + 1); if (at >= 0) hits.push({ a: at, b: at + m.w.length, k }); });
      hits.sort((x, y) => x.a - y.a);
      let html = '', pos = 0;
      hits.forEach((h) => { html += esc(v.t.slice(pos, h.a)) + `<mark class="k${h.k}">${esc(v.t.slice(h.a, h.b))}</mark>`; pos = h.b; });
      html += esc(v.t.slice(pos));
      return `<div class="sv2 sv2-parse"><p class="s${v.t.length > 34 ? ' sm' : ''}" data-a="rise" ${D(0)}>${html}</p><div class="ms">${v.marks.map((m, k) => `<div class="pm k${k}" data-a="rise" ${D(320 + k * 200)}><b>${esc(m.w)}</b><span>${esc(m.s)}</span></div>`).join('')}</div></div>`;
    },
    stack: (v, D) => {
      const tot = v.cols.map((c) => c.items.reduce((a, x) => a + x.n, 0)), mx = Math.max(...tot) || 1, H = v.cols.length > 1 ? 176 : 150;
      return `<div class="sv2 sv2-stack n${v.cols.length}">${v.title ? `<p class="tt" data-a="rise" ${D(0)}>${esc(v.title)}</p>` : ''}<div class="cs">${v.cols.map((c, ci) => `<div class="c" data-a="rise" ${D(100 + ci * 240)}><div class="col" style="min-height:${Math.max(60, Math.round((H * tot[ci]) / mx))}px">${c.items.map((x, i) => `<div class="sg k${i % 4}" style="flex:${Math.max(0.05, x.n / (tot[ci] || 1)).toFixed(3)} 1 0" data-a="fade" ${D(260 + ci * 240 + i * 140)}><span>${esc(x.l)}</span>${x.t ? `<b>${esc(x.t)}</b>` : ''}</div>`).join('')}</div>${c.t ? `<small class="ct">${esc(c.t)}</small>` : ''}</div>`).join('')}</div></div>`;
    }
  };
  /* 12/10 owner: "제목 / 이미지·그림·그래프 / 하단 썰 자막, 이렇게 3구조로" · "그 사각형이 좌우 끝까지 꽉 채우게" ·
     "실제로 들어가서 보면 이런 형식이야. 두번째 사진은 인트로" · "줌인, 단순한 편집들이 정말 맛있어".
     Measured on the owner's reference short, frame by frame (30 fps, 42.7 s): the headline never moves; the first 2.5 s is a
     white post card carrying the headline; pictures change on hard cuts (median shot 1.6 s); inside one picture the image
     jumps to x1.10 within 3 frames when the next caption beat starts (a punch-in) and holds; a key number slams in over
     4 frames; a caption beat fades in within 3 frames. A reading card keeps its captions on screen, so the same grammar is
     used once per scene: the picture cuts in, the lines land one beat apart, the picture punches in on the decisive line. */
  const RD_INTRO = 1150; /* ms the headline card holds before the first picture cuts in */
  const RD_STEP = 230;   /* ms between two caption lines */
  function readHTML(sh, ctx) {
    const sc = sh.scene, first = !sh.sn || sh.sn[0] === 1;
    const hasV = !!(sc.v && SVR[sc.v.type]);
    const intro = first && hasV ? Math.max(ctx.v0 || 0, RD_INTRO) : 0;
    const base = intro || (ctx.v0 || 0) + 120;
    const mk = (b) => { const D = (ms) => `style="--d:${Math.round(b + ms)}ms"`; D.at = (ms) => b + ms; return D; };
    const nL = sc.lines.length, after = !!(sc.after && sc.v);
    const tL = after ? base : base + (sc.v ? 420 : 0), tV = after ? base + nL * RD_STEP + 160 : base;
    let vis = '';
    if (hasV) { try { vis = SVR[sc.v.type](sc.v, mk(tV)); } catch (e) { console.warn('[tge] read visual failed', sc.v.type, e); vis = ''; } }
    const lines = sc.lines.map((l, k) => `<p class="ln${l.tone ? ' t-' + l.tone : ''}" data-a="${l.tone === 'red' || l.tone === 'big' ? 'slam' : 'cap'}" style="--d:${Math.round(tL + k * RD_STEP)}ms">${inline(l.t)}</p>`).join('');
    const tN = Math.max(tL + nL * RD_STEP, vis ? tV + 700 : 0) + 160;
    const notes = (sc.notes || []).slice(0, 3).map((g, k) => `<p class="nt" data-a="fade" style="--d:${Math.round(tN + k * 160)}ms"><b>${esc(g.w)}</b><span>${esc(g.t)}</span></p>`).join('');
    const foot = '';
    const notesHTML = notes ? `<div class="rd-notes" aria-label="낱말 풀이" data-a="fade" style="--d:${Math.round(tN - 60)}ms;--t:360ms">${notes}</div>` : '';
    ctx.entranceEnd = Math.max(tL + nL * RD_STEP, vis ? tV + 1100 : 0, notes ? tN + 320 : 0) + 420;
    const pips = sh.sn && sh.sn[1] > 1 ? `<div class="rd-pg" aria-label="장면 ${sh.sn[0]} / ${sh.sn[1]}">${Array.from({ length: sh.sn[1] }, (_, k) => `<i class="${k + 1 === sh.sn[0] ? 'on' : k + 1 < sh.sn[0] ? 'did' : ''}"></i>`).join('')}</div>` : '';
    const pg = sh.src && sh.src.p ? 'p.' + sh.src.p : '';
    const pk = vis && !after ? sc.lines.findIndex((l) => l.tone === 'red') : -1;   /* the line the picture punches in on */
    const introHTML = vis && intro ? `<div class="rd-intro" aria-hidden="true" style="--ti:${Math.round(intro)}ms"><div class="bx"><p class="bd"><span>📚</span><i>|</i>공부 썰 게시판${pg ? ' · ' + pg : ''}<i>›</i></p><p class="tt">${sh.hook ? esc(sh.hook) + '<br>' : ''}${esc(plainR(sh.title))}</p></div></div>` : '';
    const bare = vis && SV_BARE.has(sc.v.type) && !(sc.v.type === 'receipt' && sc.v.fall);
    const stage = vis ? `<div class="rd-stage vt-${sc.v.type}${bare ? ' bare' : ''}">${introHTML}<div class="rd-in${pk >= 0 ? ' punch' : ''}"${pk >= 0 ? ` style="--pd:${Math.round(tL + pk * RD_STEP + 30)}ms"` : ''}>${vis}</div></div>` : '';
    const text = nL ? `<div class="rd-text n${Math.min(nL, 9)}">${lines}</div>` : '';
    /* the concept and its one-line meaning stay under the captions for the whole story */
    /* 12/11 owner: "아래쪽 빈 공간에 개념 초간단 정리 하자": the concept, its one-line meaning and this scene's words in one
       block at the foot of the full-screen short */
    const cx = sh.cname || notesHTML ? `<div class="rd-sum"><p class="rd-sum-k"><span>개념 초간단 정리</span>${pg ? `<i>${pg}</i>` : ''}</p>${sh.cname ? `<p class="rd-sum-h"><b>${esc(sh.cname)}</b>${sh.ceasy ? `<span>${esc(sh.ceasy)}</span>` : ''}</p>` : ''}${notesHTML}</div>` : '';
    /* 12/11 owner: one play bar for the whole story, above the summary: it runs smoothly and can be dragged */
    const bar = sh.sn && sh.sn[1] > 1 ? `<div class="rd-bar" role="slider" tabindex="0" aria-label="재생 위치" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round((sh.sn[0] - 1) / sh.sn[1] * 100)}" data-i="${sh.sn[0]}" data-n="${sh.sn[1]}"><span class="rd-bar-t"><i style="width:${((sh.sn[0] - 1) / sh.sn[1] * 100).toFixed(2)}%"></i><b style="left:${((sh.sn[0] - 1) / sh.sn[1] * 100).toFixed(2)}%"></b></span></div>` : '';
    return `<div class="z-body rd-body${vis ? '' : ' no-v'}${nL ? '' : ' no-t'}${after ? ' v-after' : ''}">${stage}<div class="rd-mid rd-cap">${text}${foot}</div>${bar}${cx}</div>`;
  }
  /* one scene = one full card in three bands: the story's two-line headline (the same on every scene, like a Shorts title),
     one picture part edge to edge, the story lines */
  function renderRead(sh, i, ctx0) {
    const ctx = Object.assign({ after: [], play: [], anims: [] }, ctx0 || {});
    const el = document.createElement('section');
    const first = !sh.sn || sh.sn[0] === 1;
    el.className = 'short k-c pre rd-short pal-' + (PALS.includes(sh.pal) ? sh.pal : 'midnight') + (first ? ' rd-first' : ' rd-next');
    el.dataset.i = i;
    let head = '';
    if (first) {
      const words = plainR(sh.title).split(/\s+/).filter(Boolean);
      const gap = Math.min(60, 380 / Math.max(1, words.length)), t0 = sh.hook ? 200 : 60;
      head = `<div class="z-title rd-head">${sh.hook ? `<p class="s-hook" data-a="rise" style="--d:0ms">${inline(sh.hook)}</p>` : ''}<h2 class="s-title">${words.map((w, k) => `<span class="w" data-a="word" style="--d:${Math.round(t0 + k * gap)}ms">${esc(w)}</span>`).join(' ')}</h2></div>`;
      ctx.v0 = t0 + Math.min(420, Math.round((words.length - 1) * gap) + 220);
    } else {
      head = `<div class="z-title rd-head">${sh.hook ? `<p class="s-hook">${inline(sh.hook)}</p>` : ''}<h2 class="s-title">${esc(plainR(sh.title))}</h2></div>`;
      ctx.v0 = 0;
    }
    el.innerHTML = `<div class="tge-pile"><div class="card">${head}${readHTML(sh, ctx)}</div></div>`;
    el._tg = ctx;
    el._short = sh;
    el.addEventListener('tg:refit', () => fit(el));
    return el;
  }
  /* nothing may clip: the headline shrinks to one line, then the words shrink (down to 15px), then the picture.
     The picture band takes all the height the captions leave; a picture with room to spare in its band grows (an HTML
     picture up to 1.4x), then the words (up to 1.15x). Growing never adds a line break to a story line. */
  const RD_SVG = new Set(['line', 'scale', 'gauge', 'donut']); /* drawn in a viewBox: they follow the width (--rz), not zoom */
  function fitRead(el) {
    const card = el.querySelector('.card');
    if (!card || !card.offsetHeight) return;
    const setF = (n, px) => { if (px) n.style.setProperty('font-size', px + 'px', 'important'); else n.style.removeProperty('font-size'); };
    el.classList.add('fit');   /* measured without the punch-in */
    try {
      el.querySelectorAll('.rd-head .s-hook, .rd-head .s-title').forEach((h) => {
        setF(h, 0); h.classList.remove('wrap');
        let fs = parseFloat(getComputedStyle(h).fontSize) || 24, g = 0;
        const lo = Math.max(16, Math.round(fs * 0.62));
        while (h.scrollWidth > h.clientWidth + 1 && fs > lo && g++ < 24) { fs -= 1; setF(h, fs); }
        if (h.scrollWidth > h.clientWidth + 1) h.classList.add('wrap');
      });
      const body = el.querySelector('.rd-body'), tx = el.querySelector('.rd-text'), st = el.querySelector('.rd-stage'), inn = st ? st.querySelector('.rd-in') : null;
      if (!body || !body.clientHeight) return;
      const giants = () => {
        el.querySelectorAll('.sv2-big .n').forEach((n) => { setF(n, 0); let fs = parseFloat(getComputedStyle(n).fontSize) || 60, g = 0; while (n.scrollWidth > n.clientWidth + 1 && fs > 26 && g++ < 30) { fs -= 3; setF(n, fs); } });
        el.querySelectorAll('.sv2-stamp b').forEach((n) => { setF(n, 0); const s = n.closest('.s'), box = n.closest('.rd-in'); if (!s || !box) return; let fs = parseFloat(getComputedStyle(n).fontSize) || 60, g = 0; while (s.offsetWidth > box.clientWidth - 30 && fs > 24 && g++ < 30) { fs -= 3; setF(n, fs); } });
      };
      if (tx) tx.style.fontSize = '';
      let z = 1;
      const setZ = (v) => { z = Math.round(v * 100) / 100; inn.style.zoom = z === 1 ? '' : String(z); if (z < 1) inn.style.setProperty('--rz', String(z)); else inn.style.removeProperty('--rz'); };
      if (inn) setZ(1);
      giants();
      const cs = st ? getComputedStyle(st) : null, padV = cs ? (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) : 0;
      /* screen px per layout px (the player scales the whole card), so heights read off the screen compare with layout numbers */
      const K = () => (st && st.offsetHeight ? st.getBoundingClientRect().height / st.offsetHeight : 1);
      const hI = () => inn.getBoundingClientRect().height;
      /* room left in the picture band, in layout px (negative: the picture is taller than its band) */
      const room = () => (inn ? st.clientHeight - padV - hI() / K() : 0);
      const over = () => body.scrollHeight - body.clientHeight > 1 || (!!inn && room() < -1);
      const wide = () => !!inn && inn.scrollWidth > inn.clientWidth + 1;
      let fs = tx ? parseFloat(getComputedStyle(tx).fontSize) || 20 : 0, g = 0;
      while (wide() && z > 0.7) setZ(z - 0.04);
      if (over()) {
        while (tx && over() && fs > 17 && g++ < 10) { fs -= 1; tx.style.fontSize = fs + 'px'; }
        while (inn && over() && z > 0.8) setZ(z - 0.04);
        while (tx && over() && fs > 15 && g++ < 16) { fs -= 1; tx.style.fontSize = fs + 'px'; }
        while (inn && over() && z > 0.58) setZ(z - 0.04);
        return;
      }
      if (z < 1) return;
      const type = st ? (st.className.match(/vt-([a-z]+)/) || [])[1] : '';
      if (inn && !RD_SVG.has(type)) {
        /* a taller-than-scaled picture means something inside wrapped to a new row: stop one step earlier */
        const h0 = hI();
        const wrapped = () => hI() > h0 * z * 1.035 + 1;
        g = 0;
        while (z < 1.42 && room() > 18 && g++ < 15) { setZ(z + 0.03); if (over() || wide() || wrapped() || room() < 8) { setZ(z - 0.03); break; } }
        if (z !== 1) { giants(); if (over()) { setZ(1); giants(); } }
      }
      if (tx) {
        const lns = Array.from(tx.children);
        const rows = () => lns.map((p) => Math.round(p.offsetHeight / (parseFloat(getComputedStyle(p).lineHeight) || 1))).join();
        const r0 = rows(), top = Math.round(fs * (inn ? 1.15 : 1.2));
        g = 0;
        while (fs < top && (inn ? room() > 44 : body.clientHeight - body.scrollHeight >= 0) && g++ < 12) { fs += 1; tx.style.fontSize = fs + 'px'; if (over() || rows() !== r0 || (!inn && tx.parentNode.scrollHeight > tx.parentNode.clientHeight + 1)) { fs -= 1; tx.style.fontSize = fs + 'px'; break; } }
      }
    } finally { el.classList.remove('fit'); }
  }
  function cleanQuiz(q) {
    if (!q || typeof q !== 'object') return null;
    const qq = clampR(q.q, 100), opts = list(q.opts || q.choices, 4, (x) => clampR(plainR(x), 56));
    /* the prompt asks for the right answer first (the app shuffles); an explicit index still wins */
    let a = Number.isInteger(q.a) ? q.a : Number.isInteger(q.answer) ? q.answer : 0;
    if (!qq || opts.length < 2 || a < 0 || a >= opts.length) return null;
    /* 12/17 (red team): now and then the writer put the right answer elsewhere than first, so a false statement was marked
       right ("만기에 거래를 반드시 이행해야 한다 · 정답" while why explained option 3). When why shares almost nothing
       with the marked option and most of its words with another one, that other one is the answer. */
    const bg = (t) => { const n = String(t || '').replace(/[\s\p{P}\p{S}]+/gu, ''); const o = new Set(); for (let i = 0; i + 1 < n.length; i++) o.add(n.slice(i, i + 2)); return o; };
    const wb = bg(q.why), sc = opts.map((o) => { const b = bg(o); let h = 0; b.forEach((x) => { if (wb.has(x)) h++; }); return b.size ? h / b.size : 0; });
    let best = 0; sc.forEach((v, i) => { if (v > sc[best]) best = i; });
    if (wb.size && best !== a && sc[a] < 0.12 && sc[best] >= 0.5) { try { console.info('[quiz] 정답 위치 바로잡음: ' + a + ' → ' + best + ' · ' + opts[best]); } catch (e) {} a = best; }
    return { q: qq, opts, a, why: clampR(q.why, 130) };
  }
  const normQ = (t) => String(t || '').replace(/[\s ·•‧∙'"“”‘’`ü=]/g, '').replace(/[‐-―−]/g, '-').toLowerCase();

  /* ---- arithmetic check: "628 − 391 − 130 = 107" in a line or a picture must really add up (a study card with a wrong
     sum is worse than no card). Only pure number expressions are read; anything with words in it is left alone.
     Korean units stack ("2천만", "1억 2천만", "1,509백만"), and a table often writes its unit once and drops it on the
     other rows ("$1,509백만 − 750 − 65"): when at most one unit is in play, the bare numbers are checked as well, so a
     way of writing is never reported as a wrong sum (12/9: "1억 × 20% = 2천만" was read as 2천 and sent back). ---- */
  const K_SMALL = { '십': 10, '백': 100, '천': 1e3 }, K_BIG = { '만': 1e4, '억': 1e8, '조': 1e12 };
  /* "2천만" → {v: 2e7, tol: 5e6, mant: 2, dec: 0, unit: '천만'} · "1억2천만" → {v: 1.2e8, …, mant: null, unit: '*'} */
  function kNum(str) {
    const src = String(str);
    let s = src, total = 0, groups = 0, lastUnit = 1, dec = 0, m;
    while (s) {
      let small = 0, got = false, u = 1;
      while ((m = s.match(/^(\d+(?:\.\d+)?)?(십|백|천)/))) { small += (m[1] ? parseFloat(m[1]) : 1) * K_SMALL[m[2]]; u = K_SMALL[m[2]]; dec = m[1] ? (m[1].split('.')[1] || '').length : 0; s = s.slice(m[0].length); got = true; }
      if ((m = s.match(/^\d+(?:\.\d+)?/))) { small += parseFloat(m[0]); u = 1; dec = (m[0].split('.')[1] || '').length; s = s.slice(m[0].length); got = true; }
      m = s.match(/^(만|억|조)/);
      if (m) { total += (got ? small : 1) * K_BIG[m[1]]; lastUnit = u * K_BIG[m[1]]; s = s.slice(1); }
      else if (got) { total += small; lastUnit = u; if (s) return null; }
      else return null;
      groups++;
    }
    if (!groups || !isFinite(total)) return null;
    const one = src.match(/^(\d+(?:\.\d+)?)([십백천만억조]*)$/);
    return { v: total, tol: 0.5 * Math.pow(10, -dec) * lastUnit, mant: one ? parseFloat(one[1]) : null, dec: one ? (one[1].split('.')[1] || '').length : 0, unit: one ? one[2] : '*' };
  }
  /** one number with its sign, unit and % → {v, tol, unit}; bare = read only the written digits ("1,509백만" → 1509) */
  function numTok(str0, bare) {
    const m = String(str0).replace(/[,\s$₩]/g, '').replace(/[−–]/g, '-').match(/^([+-]?)([\d.십백천만억조]+?)(?:원|달러)?(%)?$/);
    if (!m) return null;
    const k = kNum(m[2]);
    if (!k) return null;
    const pc = m[3] ? 0.01 : 1, sg = m[1] === '-' ? -1 : 1;
    if (bare) return k.mant === null ? null : { v: sg * k.mant * pc, tol: 0.5 * Math.pow(10, -k.dec) * pc, unit: k.unit };
    return { v: sg * k.v * pc, tol: k.tol * pc, unit: k.unit };
  }
  const numToks = (src) => String(src).replace(/[,\s$₩]/g, '').replace(/[−–]/g, '-').replace(/원|달러/g, '').match(/[\d.십백천만억조]+%?/g) || [];
  function calcExpr(src, bare) {
    const toks = String(src).replace(/[,\s$₩]/g, '').replace(/[−–]/g, '-').replace(/×/g, '*').replace(/÷/g, '/').replace(/원|달러/g, '').match(/[\d.십백천만억조]+%?|[-+*/()]/g);
    if (!toks) return null;
    let i = 0, ops = 0;
    const atom = () => {
      const t = toks[i++];
      if (t === '(') { const v = sum(); if (toks[i++] !== ')') throw 0; return v; }
      if (t === '-') return -atom();
      if (t === '+') return atom();
      const n = numTok(t, bare); if (!n) throw 0; return n.v;
    };
    const prod = () => { let v = atom(); while (toks[i] === '*' || toks[i] === '/') { const o = toks[i++]; const r = atom(); ops++; v = o === '*' ? v * r : v / r; } return v; };
    const sum = () => { let v = prod(); while (toks[i] === '+' || toks[i] === '-') { const o = toks[i++]; const r = prod(); ops++; v = o === '+' ? v + r : v - r; } return v; };
    try { const v = sum(); return i === toks.length && ops > 0 && isFinite(v) ? v : null; } catch (e) { return null; }
  }
  /* true when the numbers carry at most one kind of unit: then a dropped unit is a way of writing, not a mistake */
  function oneUnit(strs) {
    const us = new Set();
    for (const t of strs) { const k = numTok(t); if (!k) return false; if (k.unit) us.add(k.unit); }
    return us.size <= 1 && !us.has('*');
  }
  /* 12/10 owner: "시각적인 자료가 핵심이야". A ledger whose lines really run from a first amount to the total (a start, then
     what is added and what is taken away) is drawn as a staircase graph → {d: the signed steps, tot}. Null keeps the paper
     receipt: a plain list of prices, amounts the checker cannot read, more than five lines, a total that does not follow. */
  function fallOf(rows, total) {
    if (!total || rows.length < 2 || rows.length > 5) return null;
    const read = (bare) => {
      const ns = rows.map((r) => numTok(r[1], bare)), tot = numTok(total[1], bare);
      if (!tot || !ns.every(Boolean)) return null;
      const tol = Math.max(tot.tol, ...ns.map((x) => x.tol)) + 1e-9;
      const signs = rows.slice(1).some((r) => /^\s*[+\-−–]/.test(r[1]));
      /* the steps as written (signs given), or a first amount with the rest taken away ("받은 돈 5만 / 쓴 돈 3만 → 남은 돈 2만").
         A plain list that only adds up (prices on a bill) stays a paper receipt. */
      const d = signs ? ns.map((x) => x.v) : ns.map((x, i) => (i ? -Math.abs(x.v) : Math.abs(x.v)));
      if (!(d[0] > 0) || d.some((x) => x === 0)) return null;
      const sum = d.reduce((a, x) => a + x, 0);
      /* "가진 돈 10만 / 빚 −30만 → 모자란 돈 20만": a total written without its minus still ends below zero on the graph */
      return Math.abs(sum - tot.v) <= tol || Math.abs(sum + tot.v) <= tol ? { d, tot: sum } : null;
    };
    return read(false) || (oneUnit(rows.map((r) => r[1]).concat([total[1]])) ? read(true) : null);
  }
  /* what the left side of a wrong equation really comes to ("4,507 − 2,633 − 952 = 921" → "922"): the rewrite is told the value */
  function mathRight(eq) {
    const t = String(eq || ''), k = t.lastIndexOf('=');
    if (k < 0) return '';
    let v = null;
    try { v = calcExpr(t.slice(0, k), false); } catch (e) { v = null; }
    if (v === null || !isFinite(v)) return '';
    const unit = /억/.test(t) && Math.abs(v) >= 1e8 ? ['억', 1e8] : /만/.test(t) && Math.abs(v) >= 1e4 ? ['만', 1e4] : ['', 1];
    const r = Math.round((v / unit[1]) * 100) / 100;
    return (Math.abs(r) >= 1000 ? r.toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(r)) + unit[0];
  }
  const EQ_RE = /[\d$₩(][\d\s.,$₩()+\-−–×*÷\/%십백천만억조원]*?=\s*[+\-−]?[$₩]?\d[\d,]*(?:\.\d+)?[십백천만억조]*(?:\s?\d[\d,]*(?:\.\d+)?[십백천만억조]+)*(?:\s?(?:원|달러))?%?/g;
  /** '' when every pure-number equation in the text holds, else the first one that does not */
  function mathBad(text) {
    /* "20만 ÷ 30만 = 3분의 2": a fraction said in words is the number it names (12/10: it was read as "= 3" and sent back) */
    const t = String(text || '').replace(/==|\*\*/g, '').replace(/(\d[\d,]*(?:\.\d+)?)\s*분의\s*(\d[\d,]*(?:\.\d+)?)/g, (m, a, b) => {
      const x = parseFloat(a.replace(/,/g, '')), y = parseFloat(b.replace(/,/g, ''));
      return x > 0 && isFinite(y) ? String(Math.round((y / x) * 1e6) / 1e6) : m;
    });
    const holds = (L, R, bare) => {
      const lhs = calcExpr(L, bare), rhs = numTok(R, bare);
      if (lhs === null || !rhs) return null;
      return Math.abs(lhs - rhs.v) <= rhs.tol + Math.abs(rhs.v) * 1e-9 + 1e-9;
    };
    const fine = (m) => {
      const k = m.lastIndexOf('='), L = m.slice(0, k), R = m.slice(k + 1);
      const ok = holds(L, R, false);
      if (ok === null || ok || (oneUnit(numToks(L).concat([R])) && !!holds(L, R, true))) return true;
      /* "20 ÷ 250 × 100 = 8%": the textbook way of writing a percentage (× 100 has already made it one) */
      if (/%\s*$/.test(R) && !/%/.test(L) && /[×*]\s*100\s*$/.test(L.trim())) return !!holds(L, R.replace(/%\s*$/, ''), false);
      return false;
    };
    const re = new RegExp(EQ_RE.source, 'g');
    let hit;
    while ((hit = re.exec(t))) {
      /* a sign in front of the first number may belong to it ("−30만 + 0원 = −30만") or be a dash that joins two things
         ("A-30 + 5 = 35"): the equation is fine when either reading holds (12/9: the first one was sent back as "30만 + 0원 = −30만") */
      const b1 = t[hit.index - 1], b2 = t[hit.index - 2];
      const signed = !!b1 && /[-−–]/.test(b1);
      /* a chain "(3 + 4 + 5) ÷ 3 = 12 ÷ 3 = 4": the number after the first "=" opens the next step. The step holds when
         the left side equals that number or the whole next step, and the next step is then checked from that number on */
      const cont = t.slice(hit.index + hit[0].length).match(/^\s*[×÷+*\/\-−–]\s*[\d(][\d\s.,()+\-−–×*÷\/%십백천만억조원]*?(?==)/);
      if (cont) {
        const k = hit[0].lastIndexOf('=');
        re.lastIndex = hit.index + k + 1;
        let a = null, b = null;
        try { a = calcExpr(hit[0].slice(0, k), false); b = calcExpr(hit[0].slice(k + 1) + cont[0], false); } catch (e) { a = b = null; }
        if (a !== null && b !== null && Math.abs(a - b) <= Math.abs(b) * 1e-6 + 1e-9) continue;
      }
      if (fine(hit[0]) || (signed && fine('-' + hit[0]))) continue;
      const unary = signed && (b2 === undefined || !/[\d)%십백천만억조원A-Za-z가-힣]/.test(b2));
      return ((unary ? '−' : '') + hit[0]).trim();
    }
    return '';
  }
  function sceneMath(sc) {
    for (const l of sc.lines) { if (/…$/.test(l.t)) continue; const b = mathBad(l.t); if (b) return b; }
    const v = sc.v;
    if (v && v.type === 'eq' && !v.bad) { const b = mathBad(v.parts.map((p) => (p.op ? p.op : p.t)).join(' ')); if (b) return b; }
    if (v && v.type === 'big' && v.t) { const b = mathBad(v.t + ' = ' + v.n); if (b) return b; }
    if (v && v.type === 'receipt' && v.total) {
      const adds = (bare) => {
        const ns = v.rows.map((r) => numTok(r[1], bare)), tot = numTok(v.total[1], bare);
        if (!tot || !ns.every(Boolean) || ns.length < 2) return null;
        const signed = ns.reduce((a, x) => a + x.v, 0), abs = ns.reduce((a, x) => a + Math.abs(x.v), 0), firstMinus = Math.abs(ns[0].v) * 2 - abs;
        const tol = Math.max(tot.tol, ...ns.map((x) => x.tol)) + 1e-9;
        return [signed, abs, firstMinus].some((x) => Math.abs(x - tot.v) <= tol || Math.abs(x + tot.v) <= tol);
      };
      if (adds(false) === false && !(oneUnit(v.rows.map((r) => r[1]).concat([v.total[1]])) && adds(true))) return (v.title || '장부') + ': ' + v.rows.map((r) => r[1]).join(', ') + ' → ' + v.total[1];
    }
    return '';
  }
  /* ---- 낱말 풀이: "용어 = 쉬운 말" pairs from the writer. Each is shown once, as a small footnote, in the scene where the
     term first appears (12/9 owner: "유동자산이 뭔데? 유동부채가 뭔데?" · judges: 8 of 18 pages used a term it never explained).
     A scene that already explains the term in its own words, or shows a term card for it, gets no footnote. ---- */
  function cleanWords(raw, max) {
    const out = [];
    arr(raw).slice(0, max || 10).forEach((x) => {
      let w = '', t = '';
      if (typeof x === 'string') { const k = x.indexOf('='); if (k > 0) { w = x.slice(0, k); t = x.slice(k + 1); } }
      else if (x && typeof x === 'object') { w = x.w || x.term || ''; t = x.t || x.easy || ''; }
      w = clampR(plainR(w).trim(), 18); t = clampR(plainR(t).trim(), 28);
      if (w.length >= 2 && t.length >= 2 && normQ(w) !== normQ(t) && !out.some((o) => normQ(o.w) === normQ(w))) out.push({ w, t });
    });
    return out;
  }
  const strsOf = (v, out) => { if (typeof v === 'string') out.push(v); else if (Array.isArray(v)) v.forEach((x) => strsOf(x, out)); else if (v && typeof v === 'object') Object.keys(v).forEach((k) => { if (k !== 'type') strsOf(v[k], out); }); return out; };
  /* length of the longest run of characters two strings share */
  function sharedRun(a, b) {
    let best = 0, prev = new Array(b.length + 1).fill(0);
    for (let i = 1; i <= a.length; i++) {
      const cur = new Array(b.length + 1).fill(0);
      for (let j = 1; j <= b.length; j++) if (a[i - 1] === b[j - 1]) { cur[j] = prev[j - 1] + 1; if (cur[j] > best) best = cur[j]; }
      prev = cur;
    }
    return best;
  }
  function noteScenes(scenes, words) {
    if (!words.length) { scenes.forEach((sc) => { delete sc.notes; }); return; }   /* notes come only from the page's own word list */
    const pend = words.map((g) => ({ w: g.w, t: g.t, k: normQ(g.w), e: normQ(g.t), done: false })).filter((g) => g.k).sort((a, b) => b.k.length - a.k.length);
    scenes.forEach((sc) => {
      const full = normQ(sc.lines.map((l) => l.t).concat(sc.v ? strsOf(sc.v, []) : []).join(' '));
      let hay = full;
      const here = [];
      /* longer terms first, and a found term is masked: "자산" inside "유동자산" is not an appearance of its own */
      pend.forEach((g) => { if (g.done) return; const at = hay.indexOf(g.k); if (at < 0) return; here.push({ g, at: full.indexOf(g.k) }); hay = hay.split(g.k).join('\u0001'); });
      const notes = [];
      here.sort((a, b) => a.at - b.at).forEach(({ g }) => {
        const card = sc.v && sc.v.type === 'term' && normQ(sc.v.w) === g.k;
        const said = g.e && sharedRun(full, g.e) >= (g.e.length <= 4 ? 2 : Math.min(5, Math.ceil(g.e.length * 0.6)));
        if (card || said) { g.done = true; return; }
        if (notes.length < 3) { notes.push({ w: g.w, t: g.t }); g.done = true; }   /* a fourth one waits for its next appearance */
      });
      if (notes.length) sc.notes = notes; else delete sc.notes;
    });
  }
  /* the page agent's answer → {skip} or {name, easy, keep, hook, title, scenes[], quiz, words?, lint?} */
  /* formulas this page taught ("순운전자본 = 유동자산 − 유동부채"): a later exercise page is told them, so it solves with the textbook's own formula.
     A formula has "=" and an operator, and is not a worked number example (at most 3 digits). */
  function cleanFormulas(raw, keep) { /* formula v2 */
    const out = [], seen = {}, op = /[+−×÷]|\s[-–\/*]\s/;
    arr(raw).concat([keep]).forEach((x) => {
      plainR(typeof x === 'string' ? x : '').split(/,\s+|;\s*/).forEach((piece) => {
        let t = piece.replace(/^[^=:]{1,20}:\s*/, '').replace(/\s*\([^()=+−×÷]*\)\s*$/, '').trim();
        /* 12/10: "CFFA = 채권자에로의 CF + 주주에로의 현금흐름 = $24 + $83 = $107" teaches the formula in its first two links:
           the chain is cut where the numbers start, so a solved example still hands its formula to the later pages */
        const links = t.split(/\s+=\s+/);
        if (links.length > 2) { const k = links.findIndex((x, i) => i > 0 && !/[가-힣A-Za-z]{2}/.test(x.replace(/[원개명잔두말%$]|만|억|천/g, ''))); if (k >= 2) t = links.slice(0, k).join(' = '); }
        t = clampR(t, 60);
        if (t.length < 5 || t.indexOf('=') < 0 || !op.test(t) || /=\s*[(−-]?\d/.test(t) || (t.match(/\d/g) || []).length > 3) return;
        const k = t.replace(/\s+/g, '');
        if (seen[k] || out.length >= 8) return;
        seen[k] = 1; out.push(t);
      });
    });
    return out;
  }
  /* scene-level finish shared by a fresh answer and an edited one: one picture type once, quote check, footnotes, sums.
     12/10: a formula page needs the formula and then its numbers, a code page the broken code and the fixed one, a story
     its opening and closing exchange — these three parts may come twice (the judges asked for the fixed line as code). */
  const SV_TWICE = { eq: 1, code: 1, chat: 1, bars: 1, line: 1, receipt: 1 };
  /* how wide a line reads: Hangul 1, a space 0.3, digits·Latin·signs 0.55 ("3 + 4 + 5 + 6 + 82 = 100" is a short line) */
  const lineWide = (t) => { let w = 0; for (const ch of String(t || '')) { const c = ch.codePointAt(0); w += ch === ' ' ? 0.3 : c < 0x2000 ? 0.55 : 1; } return w; };
  /* extra: how many times more than usual a part may come. The editor's pass gives 1: a scene it added for a missing item with
     a part the story already used keeps its picture (a scene with no picture reads worse than a part seen twice). */
  /* 12/10 round 4: bars drawn as "3" and "2" under lines that say "3만 원" and "2만 원" (a judge: "단위 표기가 어긋난다").
     When every bar's value is a bare number and the scene's lines give each of those numbers the same unit, the bars get it. */
  const UNIT_RE = '(만\\s?원|억\\s?원|천\\s?원|원|달러|%|명|개월|개|잔|번|배|대|장|권|마리|살|년|주|일|시간|분|초|kg|g|km|cm|mm|m\\/s²|m\\/s|m|L|mL|N|J|W|V|℃|도|점|표|칸|쪽|말|두|결|상자|건)';
  function unitFill(sc) {
    const v = sc.v;
    if (!v || v.type !== 'bars' || !v.items.every((x) => /^[-−]?\d[\d,.]*$/.test(x.t))) return;
    const text = sc.lines.map((l) => l.t).join(' \n ');
    let unit = null;
    for (const x of v.items) {
      const m = text.match(new RegExp('(?:^|[^\\d.,])' + x.t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s?' + UNIT_RE + '(?![a-zA-Z])'));
      if (!m) return;
      const u = m[1].replace(/\s/g, '');
      if (unit !== null && unit !== u) return;
      unit = u;
    }
    if (unit) v.items.forEach((x) => { x.t = clampR(x.t + (/^[%℃]/.test(unit) ? '' : ' ') + unit.replace(/^(만|억|천)원$/, '$1 원'), 10); });
  }
  function finishPage(out, n, text, words, extra) {
    const seen = {}, src = normQ(text), dropped = [], more = extra | 0;
    let lint = '';
    out.scenes.forEach((s, i) => {
      unitFill(s);
      if (!lint) lint = sceneMath(s);
      if (!s.v) return;
      /* 12/10 round 8: one use more than the writer is told it has. A scene that lost its picture for a second quote or flow
         read worse to every judge than a part seen twice ("그림이 없이 글만 있어 밋밋하다"). */
      if ((seen[s.v.type] | 0) >= (SV_TWICE[s.v.type] ? 3 : 2) + more && s.lines.length >= 2) { delete s.v; delete s.after; dropped.push(i); return; }
      seen[s.v.type] = (seen[s.v.type] | 0) + 1;
      if (s.v.type === 'quote') { s.v.p = n; const q = normQ(s.v.t.replace(/…$/, '')); s.v.exact = !!src && q.length >= 6 && src.indexOf(q) >= 0; }
    });
    noteScenes(out.scenes, words);
    if (!lint && out.quiz) lint = mathBad(out.quiz.why) || mathBad(out.quiz.q);
    if (lint) out.lint = lint; else delete out.lint;
    if (dropped.length) out.dropped = dropped; else delete out.dropped;
    return out;
  }
  /* 12/10 v3: the writer hands over the first scene on its own ("open") before it lists the facts and plans the rest, so
     the reader has something to read at once. Here it becomes scene 1 again (a writer that repeats it in scenes: once). */
  const sameScene = (x, y) => !!x && !!y && typeof x === 'object' && typeof y === 'object' && arr(x.lines).length > 0 && JSON.stringify(arr(x.lines)) === JSON.stringify(arr(y.lines));
  /* 12/18 owner: "맨날 2초에 채팅 형식 이렇게 획일화되면 안된다고". A writer that still opens with a chat gets its talk shown
     as a timeline of who said what, so no short opens on the same chat bubbles (designs made ahead keep their own opening) */
  function unChat(op) {
    if (!op || typeof op !== 'object' || !op.v || op.v.type !== 'chat' || !Array.isArray(op.v.msgs)) return op;
    const ev = op.v.msgs.slice(0, 4).map((m) => ({ t: String((m && m.who) || '').slice(0, 8), l: String((m && m.t) || '').replace(/\s+/g, ' ').trim() })).filter((e) => e.l);
    return ev.length >= 2 ? Object.assign({}, op, { v: { type: 'timeline', ev } }) : op;
  }
  function withOpen(raw, keep) {
    if (!raw || typeof raw !== 'object' || !raw.open || typeof raw.open !== 'object' || Array.isArray(raw.open)) return raw;
    const rest = arr(raw.scenes), out = Object.assign({}, raw), op = keep ? raw.open : unChat(raw.open);
    out.scenes = [op].concat(sameScene(raw.open, rest[0]) ? rest.slice(1) : rest);
    delete out.open;
    return out;
  }
  /* 12/10 owner: "표지는 생략, 목차는 간단하게 정리" (12/9: "목차에 퀴즈를 왜 내ㅋㅋㅋ"). A contents page or a lecture schedule
     is no story and has no quiz. Its writer answers {"toc":[the big topics in order],"title","lines"} and the page
     becomes one calm card: the topics as a numbered list and two lines on what the material is about (two cards when
     the list is long). data.brief marks it: no concept, no quiz, no game word. */
  const TOC_TITLE = '이 자료에서 배울 것', TOC_LINES = ['이 자료는 이 순서로 감', '(한 쪽씩 썰로 풀어 줌)'];
  function tocOf(raw) {
    const t = raw && raw.toc;
    const src = Array.isArray(t) ? t : t && typeof t === 'object' && Array.isArray(t.items) ? t.items : null;
    if (!src) return null;
    const items = [];
    src.forEach((x) => {
      let s = plainR(typeof x === 'string' || typeof x === 'number' ? String(x) : x && typeof x === 'object' ? x.t || x.name || x.title || '' : '');
      /* the list is numbered by the card: the book's own numbering and its dot leaders go */
      s = s.replace(/^\s*(?:제\s*\d+\s*[부장절편주강]\s*|\d{1,2}\s*[.)]\s*|\d{1,2}\s*(?:주차|주|장|절|강)\s+|[-•·▪■□]+\s*)/, '').replace(/\s*[.·…]{3,}\s*\d{1,4}\s*$/, '');
      s = clampR(s, 24);
      if (s.length >= 2 && items.indexOf(s) < 0 && items.length < 12) items.push(s);
    });
    return items.length >= 2 ? items : null;
  }
  function briefPage(raw, items) {
    const title = clampR(plainR(typeof raw.title === 'string' ? raw.title : ''), 16) || TOC_TITLE;
    let lines = arr(raw.lines || raw.say).slice(0, 3).map(fixLine).filter(Boolean);
    if (!lines.length) lines = TOC_LINES.map(fixLine);
    const half = items.length > 6 ? Math.ceil(items.length / 2) : items.length;
    const groups = half < items.length ? [items.slice(0, half), items.slice(half)] : [items];
    const scenes = groups.map((g, i) => fixScene({ v: { type: 'list', items: g, mark: 'num', from: i ? half + 1 : 1 },
      lines: groups.length === 1 ? lines : i === 0 ? lines.slice(0, Math.max(1, lines.length - 1)) : lines.length > 1 ? lines.slice(-1) : ['(목차 이어서)'] })).filter(Boolean);
    if (!scenes.length) return null;
    return { brief: 'toc', name: '목차', easy: '', keep: '', hook: '', title, scenes, quiz: null };
  }
  /* card: the page's lesson card (12/10 chain). With one, the words, the name and the formulas come from the card, not from the writer. */
  function cleanPage(raw, n, text, card, design, opt) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw { code: 'invalid_json' };
    const partial = !!(opt && opt.partial);   /* 12/10: an answer still being written (its first scenes are shown at once) */
    raw = withOpen(raw);
    const scenes = arr(raw.scenes).slice(0, card ? 9 : 8).map(fixScene).filter(Boolean);
    /* 12/11 owner: "목차랑 표지는 아예 만들지 말자". A contents page is skipped like a cover (no brief card). */
    if (!card && scenes.length < 2 && (tocOf(raw) || (raw.toc != null && raw.toc !== false))) return { skip: '목차' }; /* 12/16: a one-item list too (was '장면이 부족해요') */
    if (raw.skip && scenes.length < 2) return { skip: clampR(plainR(typeof raw.skip === 'string' ? raw.skip : '배울 내용이 없는 쪽'), 16) || '배울 내용이 없는 쪽' };
    if (scenes.length < (partial ? 1 : 3)) throw { code: 'invalid_json', message: '장면이 부족해요' };
    /* 12/10: the writer notes a scene's new terms on the scene itself ("w"), so a footnote is there the moment the scene is */
    const sceneW = []; arr(raw.scenes).slice(0, 9).forEach((sc) => { if (sc && typeof sc === 'object') arr(sc.w || sc.words).forEach((x) => sceneW.push(x)); });
    const words = card ? cleanWords(card.words) : cleanWords(arr(raw.words || raw.gloss || raw.map).concat(sceneW), 14);
    const hook = clampR(plainR(raw.hook), 22) || (design && design.hook) || '', title = clampR(plainR(raw.title), 22) || (design && design.title) || '';
    const name = clampR(plainR((card && card.name) || raw.name), 24) || title || 'p.' + n;
    const quiz = cleanQuiz(raw.quiz);
    const out = { name, easy: clampR(plainR(raw.easy || (card && card.core)), 70), keep: clampR(plainR(raw.keep), 44), hook, title: title || name, scenes, quiz };
    /* 12/17 owner ("왜 빼먹어?"): what the writer read off the page, picture labels included, is kept and shown as it is,
       so a term that never made it into the story is still on screen. */
    out.facts = arr(raw.facts).map((f) => clampR(plainR(String(f || '').replace(/[「」]/g, '')), 140)).filter(Boolean).slice(0, 10);
    if (words.length) out.words = words;
    const formulas = card ? arr(card.formulas) : cleanFormulas(raw.facts, raw.keep);
    if (formulas.length) out.formulas = formulas;
    if (card) {
      const form = (design && design.form) || clampR(plainR(raw.form), 30), plan = (design && design.plan) || clampR(plainR(raw.plan), 320);
      if (form) out.form = form;
      if (plan) out.plan = plan;
      /* the design this story was written from (the debug window shows it, the editor reads its scene plan) */
      if (design) out.design = { ideas: design.ideas, pick: design.pick, why: design.why, lesson: design.lesson || '', map: design.map, cuts: design.cuts };
    }
    if (partial) out.partial = true;
    const done = finishPage(out, n, text, words);
    /* 12/10 round 6: a problem page solved "4,507 − 2,633 − 952 = 921" in its facts and every later number followed it.
       The solution lines are checked too, and the rewrite is told what the left side really comes to. */
    if (!card && !partial && !done.lint) { for (const f of arr(raw.facts)) { const b = mathBad(plainR(typeof f === 'string' ? f : '')); if (b) { done.lint = b; break; } } }
    if (done.lint && !/다시 계산하면/.test(done.lint)) { const r = mathRight(done.lint); if (r) done.lint += ' (다시 계산하면 ' + r + ')'; }
    return done;
  }
  /* ---------------- 12/10 쪽마다 3단계: ① 해부 카드 · 기계 검사 · ③ 고친 장면 갈아 끼우기 ---------------- */
  const CARD_KINDS = ['개념', '공식', '예제', '문제', '자료', '사례', '규칙'];
  /** ① the answer of pageRead → {skip} or the lesson card {kind, name, core, must[{k,t,easy,why}], words[], calc[], trap, shape, formulas?, lint?} */
  function cleanCard(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw { code: 'invalid_json' };
    const must = arr(raw.must).slice(0, 10).map((m) => {
      if (typeof m === 'string') m = { t: m };
      if (!m || typeof m !== 'object') return null;
      const t = clampR(plainR(m.t || m.text), 96);
      return t ? { k: clampR(plainR(m.k || m.key), 20), t, easy: clampR(plainR(m.easy), 46), why: clampR(plainR(m.why), 60) } : null;
    }).filter(Boolean);
    if (raw.skip && must.length < 2) return { skip: clampR(plainR(typeof raw.skip === 'string' ? raw.skip : '배울 내용이 없는 쪽'), 16) || '배울 내용이 없는 쪽' };
    if (!must.length) throw { code: 'invalid_json', message: '해부 카드가 비었어요' };
    const kd = str(raw.kind);
    const card = { kind: CARD_KINDS.find((k) => kd.indexOf(k) >= 0) || '개념', name: clampR(plainR(raw.name), 24), core: clampR(plainR(raw.core), 96), must,
      words: cleanWords(raw.words, 12).map((g) => g.w + ' = ' + g.t), /* a step has an "="; a line that only copies the page's data is not a step (it used to push the last steps out) */
      calc: arr(raw.calc).map((x) => clampR(plainR(typeof x === 'string' ? x : ''), 110)).filter((x) => x && x.indexOf('=') > 0).slice(0, 18),
      trap: clampR(plainR(raw.trap), 76), shape: clampR(plainR(raw.shape), 64) };
    const formulas = cleanFormulas(must.map((m) => m.t).concat(card.calc), '');
    if (formulas.length) card.formulas = formulas;
    let lint = '';
    for (const c of card.calc.concat(must.map((m) => m.t))) { lint = mathBad(c); if (lint) break; }
    if (lint) card.lint = lint;
    return card;
  }
  /** ② the answer of pageDesign → {ideas[], pick, why, form, plan, map[], cuts[], hook, title}.
      A cut is "역할 · 부품 · m1,m2 · 그 장면에서 벌어지는 일". */
  /* the number slot of a cut ("m1,m2,c1"): which musts and which solution steps the scene teaches */
  const cutSlot = (c) => str(c).split(/\s*·\s*/).filter((x) => /^(?:[mc]\d+\s*[,，]?\s*)+$/i.test(x.trim())).join(',');
  const cutPart = (c) => str(c).split(/\s*·\s*/).map((x) => x.trim().toLowerCase()).find((x) => SVF[x] && x !== 'emoji' && x !== 'stamp') || '';
  function cleanDesign(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw { code: 'invalid_json' };
    const line = (x, n) => clampR(plainR(typeof x === 'string' ? x : ''), n);
    const ideas = arr(raw.ideas).slice(0, 3).map((x) => line(x, 70)).filter(Boolean);
    /* a model that numbers its own lines ("3) 꼬임 · bars · …") would have the number twice once the prompts number them */
    const cuts = arr(raw.cuts).slice(0, 9).map((x) => line(typeof x === 'string' ? x.replace(/^\s*(?:\d{1,2}\s*[).:]|장면\s*\d{1,2}\s*[).:]?)\s*/, '') : x, 320)).filter(Boolean);
    const plan = clampR(plainR(raw.plan), 320);
    if (cuts.length < 3 || !plan) throw { code: 'invalid_json', message: '설계도가 비었어요' };
    return { ideas, pick: cl((raw.pick | 0) || 1, 1, Math.max(1, ideas.length)), why: clampR(plainR(raw.why), 170), form: clampR(plainR(raw.form), 30), plan, lesson: clampR(plainR(raw.lesson), 60),
      map: arr(raw.map).slice(0, 10).map((x) => line(x, 100)).filter(Boolean), cuts, hook: clampR(plainR(raw.hook), 22), title: clampR(plainR(raw.title), 22) };
  }
  /** what a machine can tell about a design → lines the designer is asked to fix (once). o: {text, opens?: [the first part of the page just before this one, when its design is known]}
      - a must that no scene teaches, a scene without a part, a part used too often (the engine would drop the picture)
      - the frame that fits any concept: something at stake that comes from outside the event (a score, a prize, a bet) */
  const OUTSIDE_STAKE = /점수|만점|성적|등수|석차|학점|상품|상금|벌칙|내기|시험|수행평가|숙제|퀴즈|골든벨/;
  function lintDesign(d, card, o) {
    o = o || {};
    const out = [], must = (card && card.must) || [], all = d.cuts.join(' / '), seen = {};
    if (d.cuts.length < 5 && must.length >= 3) out.push('장면이 ' + d.cuts.length + '개뿐이다. 5~8개로 짠다');
    d.cuts.forEach((c, i) => {
      const p = cutPart(c);
      if (!p) { out.push((i + 1) + '번째 장면에 부품 이름이 없다(부품 목록의 이름을 그대로 쓴다): ' + clampR(c, 40)); return; }
      seen[p] = (seen[p] | 0) + 1;
    });
    Object.keys(seen).forEach((p) => { const max = SV_TWICE[p] ? 2 : 1; if (seen[p] > max) out.push('부품 ' + p + '를 ' + seen[p] + '번 썼다(' + max + '번까지). 다른 부품으로 바꾼다'); });
    const miss = must.map((m, i) => (new RegExp('m' + (i + 1) + '(?!\\d)').test(all) ? '' : 'm' + (i + 1) + (m.k ? '(' + m.k + ')' : ''))).filter(Boolean);
    if (miss.length) out.push('어느 장면에도 없는 must: ' + miss.join(', ') + '. 모든 must 번호를 장면에 넣는다');
    const seg = (name) => { const m = d.plan.match(new RegExp(name + '\\s*:\\s*([^/]*)')); return m ? m[1] : ''; };
    const page = str(o.text) + ' ' + ((card && card.name) || '');
    if (!OUTSIDE_STAKE.test(page) && card && card.kind !== '문제' && card.kind !== '예제' && (OUTSIDE_STAKE.test(seg('건 것')) || OUTSIDE_STAKE.test(seg('누가·어디서'))))
      out.push('시험·점수·상·내기는 어떤 개념을 넣어도 굴러가는 틀이다. 이 쪽의 개념이 생활에서 실제로 벌어지는 사건으로 바꾸고, 건 것은 그 사건 안에서 잃게 되는 것으로 잡는다');
    /* 12/10 round 4 (judges on 5 of 12 pages): only face at stake; a worked page whose values come with no working; a closing line that teaches something else */
    const FACE = /체면|자존심|망신|평판|이미지|쪽팔|창피/g, stake = seg('건 것');
    if (/체면|자존심|망신|평판|이미지|쪽팔|창피/.test(stake) && !/\d|돈|원|값|물건|자리|시간|약속|티켓|용돈|보너스|선물|점심|간식/.test(stake.replace(FACE, ''))) out.push('건 것이 체면뿐이다. 착각대로 한 행동이 곧바로 망가뜨리는 돈·물건·시간·자리·약속을 건다(체면은 덤으로만)');
    const calc = (card && card.calc) || [];
    if (calc.length >= 2 && (card.kind === '예제' || card.kind === '문제')) {
      const slots = d.cuts.map(cutSlot).join(',');
      const missC = calc.map((x, i) => (new RegExp('c' + (i + 1) + '(?!\\d)', 'i').test(slots) ? '' : 'c' + (i + 1))).filter(Boolean);
      if (missC.length) out.push('어느 장면에도 실리지 않은 풀이 단계: ' + missC.join(', ') + '. calc의 모든 단계를 장면에 싣고 그 장면의 번호 칸에 c 번호를 적는다');
    }
    if (!d.lesson) out.push('lesson이 없다. 이 썰을 본 독자가 얻는 한 줄(core와 같은 뜻)을 적는다');
    const first = cutPart(d.cuts[0]);
    if (first && arr(o.opens)[0] === first) out.push('첫 장면 부품 ' + first + '는 바로 앞 쪽이 첫 장면에 썼다. 다른 부품으로 시작한다');
    return out.slice(0, 7);
  }
  /** what a machine can tell about a story before the editor reads it → lines for the editor (must on screen, a picture
      that fell out, long lines, the wrong voice, too many new numbers in one scene, a sum that does not hold) */
  const sceneFlat = (sc) => normQ(sc.lines.map((l) => l.t).concat(sc.v ? strsOf(sc.v, []) : []).join(' '));
  /* a key is on screen when it is there letter for letter, or (a key of several words) when each of its words is:
     "오른쪽 절반" is taught by "오른쪽 500칸만 남김 … 매번 절반씩". A one-letter word ("log₂ n"의 n) and a trailing particle do not count. */
  const keyOn = (all, key) => { const k = normQ(key); if (k.length < 2 || all.indexOf(k) >= 0) return true; const toks = str(key).split(/\s+/), ws = toks.map((w) => normQ(w.replace(/(으로|에서|까지|부터|이면|면|은|는|이|가|을|를|과|와|의|에|도|만|로)$/, ''))).filter((w) => w.length >= 2); return toks.length >= 2 && ws.length >= 1 && ws.every((w) => all.indexOf(w) >= 0); };
  function lintStory(data, card) {
    const out = [], scenes = (data && data.scenes) || [];
    const flat = sceneFlat;
    const all = scenes.map(flat).join(' ');
    if (data.lint) out.push('계산이 맞지 않는다: ' + data.lint);
    const onScreen = (key) => keyOn(all, key);
    ((card && card.must) || []).forEach((m, i) => { if (!onScreen(m.k)) out.push('빠짐: must ' + (i + 1) + '번의 "' + m.k + '"가 화면 어디에도 안 나온다 (' + m.t + ')'); });
    const seen = new Set();
    scenes.forEach((sc, i) => {
      if (!sc.v) out.push((i + 1) + '장면: 그림이 없다' + ((data.dropped || []).includes(i) ? '(같은 부품을 두 번 써서 빠졌다. 이 편에서 아직 안 쓴 부품으로 넣는다)' : ''));
      if (sc.lines.length < 2) out.push((i + 1) + '장면: 글이 너무 적다');
      const fresh = new Set();
      sc.lines.forEach((l, k) => {
        const t = plainR(l.t), L = Math.round(lineWide(t));
        if (L > 20) out.push((i + 1) + '장면 ' + (k + 1) + '째 줄이 길다(' + t.length + '자): ' + (/=/.test(t) && /\d/.test(t) ? '긴 식은 그림(eq·receipt·table)에 싣고 글에는 짧게 적는다' : '두 줄로 나눈다'));
        if (/(어요|아요|해요|예요|이에요|니다|세요|까요|군요|네요|죠)[.!?~]*$/.test(t) && !/['"’”)]\s*$/.test(t) && !/^['"‘“(]/.test(t)) out.push((i + 1) + '장면 ' + (k + 1) + '째 줄: 썰 말투(…했음)가 아니다 "' + t + '"');
        (t.match(/\d[\d,]*(?:\.\d+)?/g) || []).forEach((x) => { if (!seen.has(x)) fresh.add(x); });
      });
      if (fresh.size >= 5) out.push((i + 1) + '장면: 글에 새 숫자가 ' + fresh.size + '개 쏟아진다. 그림(표·영수증)에 맡기고 글에서는 3개까지만 짚는다');
      fresh.forEach((x) => seen.add(x));
      if (sc.v) strsOf(sc.v, []).forEach((t) => { (String(t).match(/\d[\d,]*(?:\.\d+)?/g) || []).forEach((x) => seen.add(x)); });
    });
    /* 12/10 round 4: pictures that show nothing new (the judges faulted one on 9 of 12 pages) */
    const FEEL = /체면|자존심|기분|멘탈|눈치|분위기|민망|창피|쪽팔/;
    const numsOf = (strs) => { const set = new Set(); strs.forEach((t) => (String(t).match(/\d[\d,]*(?:\.\d+)?/g) || []).forEach((x) => set.add(x.replace(/,/g, '')))); return set; };
    const NUMERIC = { eq: 1, bars: 1, table: 1, receipt: 1, stack: 1, donut: 1, scale: 1 };
    let prevPic = null;
    scenes.forEach((sc, i) => {
      const v = sc.v;
      if (!v) { prevPic = null; return; }
      const vs = strsOf(v, []), pic = numsOf(vs), txt = numsOf(sc.lines.map((l) => l.t));
      if (NUMERIC[v.type] && !pic.size && txt.size >= 2) out.push((i + 1) + '장면: 글에는 숫자(' + Array.from(txt).slice(0, 3).join(', ') + ')가 있는데 그림(' + v.type + ')에는 숫자가 없다. 그림에 그 장면의 숫자를 넣는다');
      if (v.type === 'scale' && v.a.n && normQ(v.a.n) === normQ(v.b.n)) out.push((i + 1) + '장면: 저울 양쪽 값이 같다(' + v.a.n + '). 크기가 다른 두 값을 올리거나 이 장면에서 새로 알게 되는 것을 보여 주는 다른 부품으로 바꾼다');
      if ((v.type === 'gauge' || v.type === 'bars') && FEEL.test(vs.join(' '))) out.push((i + 1) + '장면: 그림이 기분·체면을 잰다. 이 장면의 숫자·관계를 보여 주는 그림으로 바꾼다');
      if (v.type === 'cast' && i >= 1 && !v.links.some(Boolean)) out.push((i + 1) + '장면: 인물만 세워 둔 그림이다. 둘 사이에 오가는 것을 links에 적거나 이 장면의 내용을 보여 주는 다른 부품으로 바꾼다');
      if (prevPic && pic.size >= 2 && pic.size === prevPic.size && Array.from(pic).every((x) => prevPic.has(x))) out.push((i + 1) + '장면: 그림이 바로 앞 장면의 그림과 같은 숫자(' + Array.from(pic).slice(0, 3).join(', ') + ')만 다시 보여 준다. 새로 알게 되는 것을 넣는다');
      prevPic = pic;
    });
    /* a worked page teaches the working: the value of every step is on screen */
    const allNum = all.replace(/,/g, '');
    ((card && card.calc) || []).slice(0, 14).forEach((c) => {
      const m = String(c).split('=').pop().match(/\d[\d,]*(?:\.\d+)?/);
      if (!m) return;
      const val = m[0].replace(/,/g, '');
      if (val.replace(/\D/g, '').length >= 2 && allNum.indexOf(val) < 0) out.push('풀이 빠짐: "' + clampR(c, 60) + '"의 값 ' + m[0] + '이 화면에 없다. 그 단계의 식과 값을 알맞은 장면에 넣는다');
    });
    if (scenes.length < 5 && ((card && card.must) || []).length >= 4) out.push('장면이 ' + scenes.length + '개뿐이다(must가 ' + card.must.length + '개인데)');
    const cuts = (data.design && data.design.cuts) || [];
    if (cuts.length && scenes.length < cuts.length) out.push('설계는 ' + cuts.length + '장면인데 ' + scenes.length + '장면만 썼다. 빠진 장면: ' + cuts.slice(scenes.length).join(' / '));
    if (!data.quiz) out.push('퀴즈가 없다');
    return out.slice(0, 12);
  }
  /** ④ the checker's answer laid over the story → {data, changed, issues[], refused?}.
      12/10 round 4: for three rounds the editor's rewrites broke as much as they mended (it fixed a wrong label on one page and
      wrote a wrong conclusion on two others; net effect on the judges' score: zero). So a fix is now ONE line or ONE picture,
      and it is taken only with a ground the machine can see: a sentence the page or the card really holds, a sum that holds,
      or a fault the machine check had already found in that scene. Whole-scene rewrites are no longer read. */
  /* a story is written in 5~8 scenes; the checker may add up to this many in all */
  const SCENE_MAX = 10;
  function applyEdit(data, raw, n, text, card) {
    const issues = arr(raw && raw.issues).slice(0, 12).map((x) => clampR(str(x), 170)).filter(Boolean);
    if (!raw || typeof raw !== 'object' || raw.ok === true) return { data, changed: 0, issues };
    const scenes = data.scenes.map((sc) => JSON.parse(JSON.stringify(sc)));
    let changed = 0;
    /* terms found on screen with no footnote: "words", and any line written as "낱말 풀이: 용어 = 뜻". They join the page's
       word list; noteScenes puts each under the scene where the term first shows. */
    const plus = arr(raw.words).slice(0, 8);
    const NOTE_LINE = /^\s*[!~#(]?\s*낱말\s*풀이\s*[:：]\s*/;
    const takeNotes = (p) => {
      if (!p || !Array.isArray(p.lines)) return p;
      const keep = [];
      p.lines.forEach((l) => { const t = typeof l === 'string' ? l : l && (l.t || l.text); if (typeof t === 'string' && NOTE_LINE.test(t)) t.replace(NOTE_LINE, '').replace(/\)\s*$/, '').split(/\s+\/\s+/).forEach((x) => plus.push(x.replace(NOTE_LINE, ''))); else keep.push(l); });
      return Object.assign({}, p, { lines: keep });
    };
    /* what the machine had already faulted: a fix there needs no quote */
    const lintNow = lintStory(data, card);
    const flagged = (i) => lintNow.some((x) => x.indexOf((i + 1) + '장면') === 0);
    const missKeys = lintNow.filter((x) => /^빠짐/.test(x)).map((x) => (x.match(/"([^"]+)"/) || [])[1]).filter(Boolean);
    const missVals = lintNow.filter((x) => /^풀이 빠짐/.test(x)).map((x) => ((x.match(/값 ([\d,.]+)/) || [])[1] || '').replace(/,/g, '').replace(/\.$/, '')).filter(Boolean);
    const fills = (t) => { const q = normQ(t); return missKeys.some((k) => keyOn(q, k)) || missVals.some((v) => q.replace(/,/g, '').indexOf(v) >= 0); };
    const srcText = normQ(str(text) + ' ' + (card ? [card.core, card.trap].concat(card.must.map((m) => [m.k, m.t, m.easy, m.why].join(' ')), card.calc, card.words).join(' ') : ''));
    const grounded = (g) => {
      g = plainR(str(g));
      if (!g) return false;
      if (/=/.test(g) && /\d/.test(g) && /[+\-−×÷*\/]/.test(g)) return !mathBad(g);
      const q = normQ(g).slice(0, 90);
      return q.length >= 6 && sharedRun(q, srcText) >= Math.min(12, Math.ceil(q.length * 0.6));
    };
    const patched = [];
    let loose = 0;
    arr(raw.fixes).slice(0, 8).forEach((f) => {
      const i = ((f && f.i) | 0) - 1;
      if (!f || typeof f !== 'object' || i < 0 || i >= scenes.length) return;
      const sc = scenes[i];
      if (typeof f.to === 'string' && f.to.trim()) {
        const k = (f.n | 0) - 1, old = sc.lines[k], nl = fixLine(f.to);
        if (!old || !nl || NOTE_LINE.test(f.to)) return;
        if (!(grounded(f.src) || flagged(i) || fills(nl.t))) { loose++; return; }
        if (!nl.tone && old.tone && old.tone !== 'small') nl.tone = old.tone;
        if (nl.t === old.t) return;
        sc.lines[k] = nl; changed++; if (patched.indexOf(i) < 0) patched.push(i);
      } else if (f.v && typeof f.v === 'object') {
        const v = fixSV(f.v);
        if (!v) return;
        const free = flagged(i) || !sc.v;
        if (!free && !(v.type === sc.v.type && (grounded(f.src) || fills(strsOf(v, []).join(' '))))) { loose++; return; }
        sc.v = v; changed++; if (patched.indexOf(i) < 0) patched.push(i);
      }
    });
    /* a scene is added only for something the machine found missing; added scenes keep the order they were written in */
    const mayAdd = missKeys.length || missVals.length || lintNow.some((x) => /빠진 장면|장면이 \d+개뿐/.test(x));
    const adds = mayAdd ? arr(raw.add).slice(0, 2).map((p, k) => ({ after: (p && p.after) | 0, k, sc: fixScene(takeNotes(p)) })).filter((a) => a.sc && a.sc.lines.length >= 2) : [];
    const fits = scenes.length + adds.length <= SCENE_MAX;
    let undone = [];
    /* a fix must not take a must off the screen: the scene that carried the key goes back to what the writer wrote */
    const musts = (card && card.must) || [], was = data.scenes.map(sceneFlat).join(' ');
    const lost = () => { const all = scenes.map(sceneFlat).concat(fits ? adds.map((a) => sceneFlat(a.sc)) : []).join(' '); return musts.filter((m) => keyOn(was, m.k) && !keyOn(all, m.k)); };
    let gone = lost();
    if (gone.length) {
      patched.forEach((i) => { const old = sceneFlat(data.scenes[i]), now = sceneFlat(scenes[i]); if (gone.some((m) => { const k = normQ(m.k); return k.length >= 2 && old.indexOf(k) >= 0 && now.indexOf(k) < 0; })) { scenes[i] = JSON.parse(JSON.stringify(data.scenes[i])); undone.push(i + 1); } });
      gone = lost();
      if (gone.length) patched.forEach((i) => { if (undone.indexOf(i + 1) < 0) { scenes[i] = JSON.parse(JSON.stringify(data.scenes[i])); undone.push(i + 1); } });
      if (undone.length) changed = Math.max(0, changed - arr(raw.fixes).filter((f) => f && undone.indexOf(f.i | 0) >= 0).length);
    }
    if (fits) adds.sort((a, b) => b.after - a.after || b.k - a.k).forEach((a) => { delete a.sc.notes; scenes.splice(cl(a.after, 0, scenes.length), 0, a.sc); changed++; });
    const next = Object.assign({}, data, { scenes });
    const quiz = raw.quiz && typeof raw.quiz === 'object' ? cleanQuiz(raw.quiz) : null;
    if (quiz) { next.quiz = quiz; changed++; }
    const base = card ? cleanWords(card.words) : (data.words || []);
    const words = plus.length ? cleanWords(base.map((g) => g.w + ' = ' + g.t).concat(plus), 18) : base;
    if (words.length > base.length) { next.words = words; changed++; }
    const notes = [];
    if (loose) notes.push('근거가 없는 수정 ' + loose + '곳은 받지 않았다');
    if (!fits && adds.length) notes.push('장면이 ' + SCENE_MAX + '개를 넘어 더한 장면 ' + adds.length + '개는 받지 않았다');
    if (undone.length) notes.push('must를 화면에서 지운 수정은 되돌렸다: ' + undone.sort((a, b) => a - b).join(', ') + '장면');
    const note = notes.join(' · ');
    if (changed <= 0) return note ? { data, changed: 0, issues, refused: note } : { data, changed: 0, issues };
    finishPage(next, n, text, words, 1);
    if (next.lint && !data.lint) return { data, changed: 0, issues, refused: next.lint };
    return note ? { data: next, changed, issues, refused: note } : { data: next, changed, issues };
  }
  /* what a page call is given: the cleaned text and, for a picture page, its photo. One place, so the page's writer
     (pagePass) and the tail check (skipPass) always look at the same thing. */
  /* 12/17 owner (품질경영 p.3·p.5: 그래프·도식 한 장뿐인 쪽이 "배울 내용 없음"으로 통째로 빠졌는데 시험에 나왔다): a page that is a
     figure, or has little text beside a picture, is never skipped for "nothing to learn"; only a cover, contents, a blank or
     an end page is. */
  function figKeep(pg, img, why) {
    if (/목차|차례|표지|빈 ?쪽|간지|감사|참고문헌|끝|Q ?& ?A|질문/.test(String(why || ''))) return false;
    return !!(img || (pg && (pg.fig || (pg.chars | 0) < 150)));
  }
  /* 12/17: one picture page copied out as text (memo per page, so a retry or a continuation does not pay again) */
  const FIG_OCR = new Map();
  async function figText(sample, P, pg, img, meter, signal) {
    const key = pg.n + ':' + (pg.chars | 0) + ':' + (img && img.size ? img.size : 0);
    if (FIG_OCR.has(key)) return FIG_OCR.get(key);
    let out = '';
    try {
      const res = await askJSON(sample, P.transcribe({ pages: [pg.n], figs: [pg.n] }), { meter, signal, model: LIGHT_MODEL, modelTier: 'quick', images: [img], tag: '그림 글자 p.' + pg.n });
      out = arr(res && res.pages).map((x) => String((x && x.text) || '')).join('\n').trim().slice(0, 3000);
    } catch (e) { if (e && e.code === 'cancelled') throw e; out = ''; }
    FIG_OCR.set(key, out);
    return out;
  }
  /* the names written in a picture (label lines and short items), less what the page's own text already says */
  function labelsOf(ocr, text0) {
    const sq = (x) => String(x || '').replace(/\s+/g, '');
    const have = sq(text0), out = [];
    String(ocr || '').split(/\n/).forEach((ln) => {
      ln = ln.replace(/^\s*[-•·*]\s*/, '').replace(/\[그림:?[^\]]*\]/g, '').trim();
      ln.split(/[,|/→←↔·:()（）]| - /).forEach((w) => {
        w = w.replace(/["'“”‘’\[\]]/g, '').trim();
        if (w.length < 2 || w.length > 10 || !/[가-힣A-Za-z]/.test(w) || /^[\d.%\s]+$/.test(w) || /판독|축|위쪽|아래쪽|왼쪽|오른쪽|가운데|라벨|모서리|그래프|곡선|화살표|이름표|제목|높음|낮음|세로|가로|표시|^위$|^아래$|^그림/.test(w)) return;
        /* 12/18: a name printed in the page text too is still checked (p.3: the four customer types are in both) */
        if (out.indexOf(w) >= 0) return;
        out.push(w);
      });
    });
    return out.slice(0, 12);
  }
  /* 「terms」 written in a page answer's facts that its shown parts (title, open, scenes, quiz) never say */
  function missingTerms(raw) {
    if (!raw || typeof raw !== 'object') return [];
    const want = []; const add = (t) => { t = String(t || '').trim(); if (t && want.indexOf(t) < 0) want.push(t); };
    (Array.isArray(raw.facts) ? raw.facts : []).forEach((f) => {
      f = String(f || '');
      f.replace(/「([^」]{1,16})」/g, (m, t) => { add(t); return m; });
      /* 12/18: the writer also lists names as "인질: 충성도 높음, 만족도 낮음" without the corner marks (p.3, second run) */
      const m = f.match(/^\s*([가-힣A-Za-z][가-힣A-Za-z0-9 ]{0,10}?)\s*[:：]\s*\S/);
      if (m && !/그림|축|곡선|순서|이름표/.test(m[1]) && m[1].split(' ').length <= 2) add(m[1]);
    });
    if (!want.length) return [];
    const sq = (x) => String(x || '').replace(/[\s「」=*]/g, '');
    /* the closing line (keep) and the quiz are not counted: a name said only there is never explained */
    const shown = sq(JSON.stringify([raw.hook, raw.title, raw.open, raw.scenes]));
    return want.filter((t) => shown.indexOf(sq(t)) < 0).slice(0, 6);
  }
  async function pageGiven(o, sample) {
    const pg = normPages([o.page])[0];
    if (!pg) throw { code: 'no_text', message: '읽을 쪽이 없어요' };
    let lim = null;
    try { lim = sample.limits ? await sample.limits() : null; } catch (e) { lim = null; }
    const canImg = !!(lim && lim.images);
    const img = canImg && pg.imageBlob && (pg.chars < 40 || pg.fig) ? pg.imageBlob : null;
    const text = pageText(pg, o.rep || new Set()).slice(0, 9000);
    return { pg, img, text, blank: text.replace(/\s/g, '').length < 3 && !img };
  }
  /** skipPass({page:{n,text,imageBlob?,fig?}, title, rep?, signal, fresh?}) -> {page, skip: reason | '', usage}
      12/9 tail check. A short call (Haiku, a fraction of the page prompt) that only tells whether pagePass would skip
      this page; '' = it has something to learn. It decides the ORDER pages are written in: a page at the end of the
      file that is not a skip waits for its turn, so its writer gets the words and formulas of the pages before it.
      What is shown always comes from pagePass. */
  const SKIP_TEXT = 2500;
  /** conceptPass({title, pages:[{n,text}], signal}) -> {map:{n:[names]}, usage}  (12/10: a short per concept, not per page)
      One short call for a few pages: the concepts each page holds. A page missing from the answer is left out of the
      map (the caller then writes it as one short, as before). */
  /* 12/16: one concept under two names ('한계비용(MC)' · 'MC 공식', '경제적 주문량(EOQ)' · 'EOQ 공식') is one short */
  function sameConcept(a, b) {
    const part = (x) => { const m = String(x).match(/^(.*?)\s*[(（]([^)）]*)[)）]?(.*)$/); const c = (s) => String(s || '').replace(/\s+/g, '').replace(/의?(?:공식|정의|계산식|뜻|개념)$/, '').toLowerCase(); return m ? { o: c(m[1] + m[3]), i: c(m[2]) } : { o: c(x), i: '' }; };
    const p = part(a), q = part(b);
    if (p.i && q.i) return p.o === q.o && p.i === q.i;
    return (p.o.length > 1 && (p.o === q.o || p.o === q.i)) || (q.o.length > 1 && q.o === p.i);
  }
  async function conceptPass(o) {
    o = o || {};
    const P = window.PROMPTS1203;
    if (!P || !P.pageConcepts) throw { code: 'no_prompts', message: 'prompts1203.js가 없어요' };
    const sample = await getSample(o.sample);
    const meter = { calls: 0, input: 0, output: 0, images: 0, usd: 0 };
    const pages = (o.pages || []).map((p) => ({ n: p.n, text: String(p.text || '').slice(0, 6000) })); /* 12/16: a long page is read to its end */
    const po = { meter, signal: o.signal, model: LIGHT_MODEL, modelTier: 'quick', tag: '개념 세기 p.' + pages.map((p) => p.n).join(',') };
    const raw = await askJSON(sample, P.pageConcepts({ title: o.title || '', pages }), po);
    const map = {};
    pages.forEach((p) => {
      const v = raw && (raw['p' + p.n] || raw[String(p.n)]);
      if (!Array.isArray(v)) return;
      const seen = {}, names = [];
      v.forEach((x) => { const t = clampR(plainR(String(x == null ? '' : x)), 32); /* 12/16: 'Transfer of Training' was cut */ const key = t.replace(/\s+/g, ''); if (t && !seen[key]) { seen[key] = 1; names.push(t); } });
      map[p.n] = names.filter((x, k) => !names.slice(0, k).some((y) => sameConcept(y, x))).slice(0, 12); /* 12/16: a page of 10 terms lost 4 at 6; '한계비용(MC)' and 'MC 공식' are one */
    });
    return { map, usage: meter };
  }
  async function skipPass(o) {
    o = o || {};
    const P = window.PROMPTS1203;
    if (!P || !P.pageSkip) throw { code: 'no_prompts', message: 'prompts1203.js가 없어요' };
    const sample = await getSample(o.sample);
    const meter = { calls: 0, input: 0, output: 0, images: 0, usd: 0 };
    const { pg, img, text, blank } = await pageGiven(o, sample);
    if (blank) return { page: pg.n, skip: '빈 쪽', usage: meter };
    const po = { meter, signal: o.signal, model: LIGHT_MODEL, modelTier: 'quick', tag: '끝 쪽 확인 p.' + pg.n };
    if (o.fresh) po.cache = false; /* asked twice */
    if (img) po.images = [img];
    let raw;
    try { raw = await askJSON(sample, P.pageSkip({ n: pg.n, title: o.title || '', text: text.slice(0, SKIP_TEXT), hasImage: !!img, cut: text.length > SKIP_TEXT }), po); }
    catch (e) { if (e && typeof e === 'object' && !e.usage) { try { e.usage = meter; } catch (x) { /* frozen */ } } throw e; }
    let why = raw && typeof raw.skip === 'string' ? clampR(plainR(raw.skip), 16) : (raw && raw.skip === true ? '배울 내용이 없는 쪽' : '');
    if (why && figKeep(pg, img, why)) why = '';
    return { page: pg.n, skip: why, usage: meter };
  }
  /** pagePass({page:{n,text,imageBlob?,fig?}, title, seed?, near?:{prev,next}, prior?:[titles already written], learned?:["개념 = 쉬운 말" of earlier pages], formulas?:[formulas earlier pages taught], rep?, signal, fresh?, fix?, onPart?, taken?, given?, slots?, keepLint?}) -> {page, skip? | data, usage, raw?}
      One call per page (Haiku). A page with nothing on it costs no call. A wrong sum throws {code:'bad_math'} once
      (the caller asks again with o.fix = that sum); the second answer is taken as it is.
      12/10 owner: "첫 쇼츠는 진짜 순식간에". With o.onPart the answer is read while it is written:
        onPart({name})                           the page's concept is known (wait screen, game)
        onPart({toc: true})                      the page is a contents page (it becomes a brief card: data.brief)
        onPart({note})                           a step of the design is done (wait screen)
        onPart({data, got, slots, raw})          one more scene is finished: data is the story so far, cleaned like the
                                                 final one (data.partial), got = scenes in it, slots = scenes the design
                                                 promised, raw = {head, scenes} as written (what a continuation is given)
      With o.given = {head, scenes, slots} the story is CONTINUED: those scenes were already shown, so they stay as they
      are and the answer brings only the scenes after them.
      o.taken() says whether the scenes sent so far were really shown to the reader. A story that was shown is never
      thrown away for a wrong sum (data.lint tells the caller instead) and ends with exactly the promised number of
      scenes (slots; o.slots promises a number for a story written afresh into pages that already exist). */
  const HEAD_KEYS = ['name', 'len', 'quiz', 'plot', 'hook', 'title', 'facts', 'cuts', 'easy', 'keep', 'words'];
  const headOf = (keys) => { const h = {}; HEAD_KEYS.forEach((k) => { if (keys && keys[k] != null) h[k] = keys[k]; }); return h; };
  /* how many scenes the story will have: what the writer said first (len), else its plan (the opening scene + one per cut), else six */
  const slotsOf = (head, got) => { const L = head && Number.isFinite(+head.len) ? Math.round(+head.len) : 0, c = arr(head && head.cuts).length; return cl(L >= 3 ? L : c >= 2 ? c + 1 : Math.max(6, got), Math.max(3, got), 8); };
  /* the continued answer joined to what was given: the first answer's design and scenes stay, the new answer adds the rest */
  function joinGiven(given, raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
    const out = Object.assign({}, raw, headOf(given.head));
    HEAD_KEYS.forEach((k) => { if (out[k] == null && raw[k] != null) out[k] = raw[k]; });
    let more = arr(raw.scenes);
    /* a writer that repeats the given scenes before going on: its copy of them is dropped */
    if (raw.open && typeof raw.open === 'object') more = [raw.open].concat(more);
    if (more.length > given.scenes.length && given.scenes.every((g, i) => sameScene(g, more[i]))) more = more.slice(given.scenes.length);
    else { while (more.length && given.scenes.some((g) => sameScene(g, more[0]))) more = more.slice(1); }
    out.scenes = given.scenes.concat(more);
    delete out.skip; delete out.open;
    return out;
  }
  /* 12/10 round 9: the finished story is read once more against its page by a small second call, and the scenes that trip
     a reader are rewritten (things that do not add up from scene to scene were named in 5 of round 8's 12 stories).
     A fix is taken only if the cleaner can read the rewritten scene; a failed or empty review leaves the story as written.
     held: the story's first scenes are on the reader's screen and stay as they are. */
  async function reviewStory(sample, raw, pg, text, po, held) {
    const P = window.PROMPTS1203;
    const scenes = arr(raw && raw.scenes).slice();
    if (!P || !P.review || scenes.length < 3) return raw;
    const o2 = Object.assign({}, po, { tag: '검수 p.' + pg.n, cache: false });
    delete o2.images;
    let ans = null;
    try { ans = await askJSON(sample, P.review({ n: pg.n, text, story: raw, held: held | 0 }), o2); } catch (e) { if (e && (e.name === 'AbortError' || e.code === 'aborted')) throw e; return raw; }
    const fixes = arr(ans && ans.fix).filter((f) => f && typeof f === 'object').slice(0, 4), why = [];
    fixes.forEach((f) => {
      const i = (f.i | 0) - 1;
      if (i < (held | 0) || i >= scenes.length || !Array.isArray(f.lines) || f.lines.length < 2) return;
      const old = scenes[i] && typeof scenes[i] === 'object' ? scenes[i] : {};
      const next = Object.assign({}, old, { lines: f.lines.slice(0, 6) });
      if (f.v && typeof f.v === 'object' && f.v.type && (!old.v || f.v.type === old.v.type)) next.v = f.v;
      if (Array.isArray(f.w) && f.w.length) next.w = arr(old.w).concat(f.w).slice(0, 4);
      const ok = fixScene(next);
      if (!ok || !ok.lines.length || (old.v && !ok.v)) return;   /* a rewritten scene must still be a whole scene */
      scenes[i] = next; why.push((i + 1) + ': ' + clampR(plainR(f.why || ''), 40));
    });
    return why.length ? Object.assign({}, raw, { scenes, reviewed: why }) : raw;
  }
  /* 12/18 owner ("첫 쇼츠 5개는 Opus 5.5로 디자인 템플릿을 미리 만들어놔 … 발표 당일 실제로 그 파일을 넣을때는 Haiku로
     빠르게"): a page that window.TG_PRESET (tg/pre1218.js) knows has a story designed ahead. The light model is still
     called, live and streamed: it says the design's captions again in its own words, scene by scene, and each scene it
     finishes goes to the reader at once. Pictures, quiz, facts and words stay as designed; a scene whose new lines lose a
     number, a marked term or the line count keeps the designed lines, and a call that fails or is late leaves the design. */
  const PRESET_WAIT = 14000;
  function presetLines(mine, want) {
    if (!Array.isArray(mine) || !Array.isArray(want)) return null;
    const ls = mine.map((l) => String(l == null ? '' : l).trim()).filter(Boolean);
    if (ls.length < Math.max(2, want.length - 1) || ls.length > want.length + 1) return null;
    if (ls.some((l) => lineWide(l.replace(/==|^[!~#]/g, '')) > 19)) return null;
    const nums = (a) => (a.join(' ').match(/\d[\d,.]*/g) || []).map((x) => x.replace(/[,.]$/, ''));
    const had = nums(want), got = nums(ls);
    if (got.some((x) => had.indexOf(x) < 0) || had.some((x) => got.indexOf(x) < 0)) return null;
    const marks = (a) => (a.join(' ').match(/==([^=]+)==/g) || []).map((x) => x.replace(/\s/g, '')).sort().join('|');
    if (marks(ls) !== marks(want)) return null;
    if (want.some((l) => /^!/.test(l)) && !ls.some((l) => /^!/.test(l))) return null;
    return ls;
  }
  async function presetPass(o, sample, pg, text, pre, meter) {
    const tpl = withOpen(pre.raw, true), base = arr(tpl.scenes), head = headOf(tpl), N = base.length;
    const say = (v) => { if (typeof o.onPart === 'function') { try { o.onPart(v); } catch (e) {} } };
    say({ name: clampR(plainR(tpl.name), 24) });
    const made = base.map(() => null);
    /* a story already begun (o.given) keeps the lines the reader saw */
    arr(o.given && o.given.scenes).forEach((g, i) => { if (i < N && g && Array.isArray(g.lines) && g.lines.length) made[i] = g.lines.slice(); });
    const join = (k) => Object.assign({}, tpl, { scenes: base.slice(0, k).map((sc, i) => (made[i] ? Object.assign({}, sc, { lines: made[i] }) : sc)) });
    let sent = 0;
    const send = (k) => {
      if (k <= sent || typeof o.onPart !== 'function') return;
      let part = null;
      try { part = cleanPage(join(k), pg.n, text, null, null, { partial: k < N }); } catch (e) { part = null; }
      if (!part || part.skip || !part.scenes.length) return;
      sent = k;
      say({ data: part, got: part.scenes.length, slots: N, raw: { head, scenes: join(k).scenes.slice(0, 8) } });
    };
    const ask = {
      task: '아래 design은 이 교재 쪽(p.' + pg.n + ')을 위해 미리 설계·검수된 썰 쇼츠다. page와 맞춰 보며 장면마다 최종 자막(lines)을 확정해 출력하라.',
      rules: ['장면 수와 순서는 그대로. s[0]이 첫 장면이다.', '자막은 이미 목소리 녹음이 끝난 문장이다. page와 어긋나는 숫자·용어가 있는 줄만 고치고, 나머지 줄은 글자 하나 바꾸지 않고 그대로 옮긴다.', '고치는 줄도 한 줄 6~16자, 숫자·단위·교재 용어는 page 글자 그대로. ==용어==, 줄 앞의 "!"·"~", 괄호 표시는 그대로 둔다.', '사건·인물·결말은 바꾸지 않는다. page에 없는 사실을 넣지 않는다.'],
      out: '{"s":[["줄","줄"],["줄","줄"]]} 형식의 JSON 하나만 출력한다.',
      page: clampR(plainR(text), 1400),
      design: { hook: tpl.hook, title: tpl.title, s: base.map((sc) => ({ pic: sc.v ? sc.v.type : '', lines: sc.lines })) }
    };
    const prompt = '[[TGE1203:PRESET p=' + pg.n + ']]\n' + JSON.stringify(ask);
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    if (o.signal && ctl) { if (o.signal.aborted) ctl.abort(); else o.signal.addEventListener('abort', () => ctl.abort(), { once: true }); }
    const po = { meter, signal: ctl ? ctl.signal : o.signal, model: LIGHT_MODEL, modelTier: 'quick', tag: '썰 p.' + pg.n, cache: false };
    let first = false, timer = null, closed = false;
    const take = (items) => {
      if (closed) return;
      arr(items).forEach((ls, i) => { if (i < N && !made[i]) { const ok = presetLines(ls, base[i].lines); made[i] = ok || base[i].lines.slice(); } });
      const k = Math.min(N, arr(items).length);
      if (k) { first = true; send(k); }
    };
    if (!(window.TG_PRESET && window.TG_PRESET.dry)) try {
      const late = new Promise((res) => { timer = setTimeout(() => res('late'), PRESET_WAIT); });
      const call = askStream(sample, prompt, po, (t) => { const pj = partialJSON(t); const items = Array.isArray(pj.keys.s) ? pj.keys.s : pj.at === 's' ? pj.items : []; take(items); }).then((v) => { take(v && v.s); return 'done'; });
      const r = await Promise.race([call.catch((e) => { if (o.signal && o.signal.aborted) throw e; return 'fail'; }), late]);
      /* late: no caption is back yet, so the reader gets the design now; a call that has started keeps going a little */
      if (r === 'late') { if (!first) { if (ctl) ctl.abort(); } else { await Promise.race([call.catch(() => 'fail'), new Promise((res) => setTimeout(res, 8000))]); } }
    } catch (e) {
      if (o.signal && o.signal.aborted) throw e;
    } finally { if (timer) clearTimeout(timer); closed = true; }
    if (ctl && !ctl.signal.aborted) { try { ctl.abort(); } catch (e) {} }
    for (let i = 0; i < N; i++) if (!made[i]) made[i] = base[i].lines.slice();
    const raw = join(N);
    const data = cleanPage(raw, pg.n, text);
    data.preset = true;
    return { page: pg.n, data, usage: meter, raw: { head, scenes: arr(raw.scenes).slice(0, 8) } };
  }
  async function pagePass(o) {
    o = o || {};
    const P = window.PROMPTS1203;
    if (!P || !P.page) throw { code: 'no_prompts', message: 'prompts1203.js가 없어요' };
    const sample = await getSample(o.sample);
    const meter = { calls: 0, input: 0, output: 0, images: 0, usd: 0 };
    const { pg, img, text: text0, blank } = await pageGiven(o, sample);
    if (blank) return { page: pg.n, skip: '빈 쪽', usage: meter };
    { const PR = typeof window !== 'undefined' && window.TG_PRESET; const pre = PR && !o.fix && typeof PR.find === 'function' ? PR.find(text0, pg.n) : null; if (pre) return presetPass(o, sample, pg, text0, pre, meter); }
    /* 12/17 owner ("왜 빼먹어?"): asked to read a picture AND write a story at once, the light model wrote the picture's
       labels down only some of the time (p.3: 인질 missing in two of four runs). A picture page is first copied out on
       its own (a plain transcription call, well under 1 won), and the words are handed to the writer as text. */
    let text = text0, labels = [];
    if (img && P.transcribe) {
      const ocr = await figText(sample, P, pg, img, meter, o.signal);
      if (ocr) { text = (text0 + '\n[그림 속 글자, 사진에서 옮겨 적음]\n' + ocr + '\n[주의: 그림 속 이름표(유형·영역·칸 이름)는 시험에 그대로 나온다. 썰 장면 안에서 이름표 하나하나를 이름과 뜻으로 말하고, 축·곡선·칸이 있는 그림은 글이나 표로 풀지 말고 quad 부품으로 그 그림을 그대로 다시 그린다(네 모서리 이름, 곡선, 축 이름 모두)]').slice(0, 9400); labels = labelsOf(ocr, text0); }
    }
    /* owner 12/9: "Haiku로 값싸게, 100쪽에 1000원". A host that only takes a tier gets the cheapest one. */
    /* 12/11 시각자료 테스트 아티팩트: window.TG_TEST.storyModel lets one page hand the story and its pictures to another model (Opus 5.5) */
    /* 12/18 owner ("첫 쇼츠가 왜 이렇게 오래?"): the first story written goes to the light model so the feed opens fast;
       the stories after it, written while the first one plays, go to storyModel */
    let sm = typeof window !== 'undefined' && window.TG_TEST && window.TG_TEST.storyModel;
    if (sm && window.TG_TEST.fastFirst && !(window.__tgStoryN = (window.__tgStoryN | 0) + 1, window.__tgStoryN > 1)) sm = '';
    const po = { meter, signal: o.signal, model: sm || LIGHT_MODEL, modelTier: sm ? 'complex' : 'quick', tag: (o.given ? '썰 이어쓰기 p.' : '썰 p.') + pg.n };
    /* 12/18 owner ("첫 쇼츠 20초, Opus는 그대로"): Opus writes without a long think first (effort low, like the site's Opus designer) */
    if (sm) po.effort = (window.TG_TEST && window.TG_TEST.storyEffort) || 'low';
    const given = o.given && Array.isArray(o.given.scenes) && o.given.scenes.length ? { head: o.given.head || {}, scenes: o.given.scenes.slice(0, 8), slots: o.given.slots | 0 } : null;
    if (o.fresh || o.fix || given) po.cache = false;
    if (img) po.images = [img];
    /* 12/18 shorts split from one page (one per concept) each get their own brief, so they don't open on the same picture */
    const brief = P.pageBrief ? P.pageBrief(pg.n + (o.focus && o.focus.i ? o.focus.i * 4 : 0), o.seed | 0) : {};
    const prompt = P.page(Object.assign({ n: pg.n, title: o.title || '', text, hasImage: !!img, near: o.near || null, prior: Array.isArray(o.prior) ? o.prior.slice(0, 8) : [], learned: Array.isArray(o.learned) ? o.learned.slice(0, 8) : [], formulas: Array.isArray(o.formulas) ? o.formulas.slice(0, 16) : [], fix: o.fix || '', given, focus: o.focus && o.focus.name ? o.focus : null }, brief));
    const live = typeof o.onPart === 'function' && typeof sample === 'function';
    /* taken: the story's first scenes are on the reader's screen (the caller handed them out, or this is a continuation).
       Only then is the story bound to what was shown: its scene count stays as promised and a wrong sum is not sent back. */
    const taken = () => !!given || (typeof o.taken === 'function' && !!o.taken());
    let raw, data, sent = given ? given.scenes.length : 0, promised = given && given.slots ? given.slots : cl(o.slots | 0, 0, 8);
    /* a failed call still cost money: the caller's budget reads e.usage */
    try {
      if (live) {
        const told = {};
        const tell = (k, v) => { if (told[k]) return; told[k] = 1; try { o.onPart(v); } catch (e) {} };
        raw = await askStream(sample, prompt, po, (t) => {
          const pj = partialJSON(t), K = pj.keys;
          if (K.skip) return;
          /* a contents page is known the moment its first key starts: no story, no scenes to send */
          if (K.toc != null || pj.at === 'toc') { if (!given) tell('toc', { toc: true }); return; }
          if (typeof K.name === 'string' && K.name.trim() && !given) tell('name', { name: clampR(plainR(K.name), 24) });
          /* 12/10 round 9: what the page teaches is listed before the story is chosen (an answer in the older order has its quiz first: no note then) */
          if (Array.isArray(K.facts) && K.facts.length && !K.quiz && !given) tell('facts', { note: '배울 것 ' + K.facts.length + '가지를 뽑았어요 · 확인 문제를 내는 중' });
          if (K.quiz && typeof K.quiz === 'object' && !given) tell('quiz', { note: '확인 문제를 냈어요 · 썰을 고르는 중' });
          if (Array.isArray(K.ideas) && K.ideas.length && !given) tell('ideas', { note: '썰 후보 ' + K.ideas.length + '개 중에서 골랐어요 · 썰을 짜는 중' });   /* 12/10 round 8: three candidate stories, one picked */
          if (typeof K.plot === 'string' && K.plot.trim() && !given) tell('plot', { note: '썰을 짰어요 · 제목을 뽑는 중' });
          if (typeof K.hook === 'string' && K.hook.trim() && typeof K.title === 'string' && K.title.trim() && !given) tell('title', { note: '「' + clampR(plainR(K.hook + ' ' + K.title), 30) + '」 첫 장면을 쓰는 중' });
          let sc = Array.isArray(K.scenes) ? K.scenes : pj.at === 'scenes' ? pj.items : [];
          if (K.open && typeof K.open === 'object' && !Array.isArray(K.open)) sc = [unChat(K.open)].concat(sameScene(K.open, sc[0]) ? sc.slice(1) : sc);
          if (!sc.length) return;
          const head = given ? Object.assign(headOf(K), headOf(given.head)) : headOf(K);
          let all = sc;
          if (given) { let more = sc; while (more.length && given.scenes.some((g) => sameScene(g, more[0]))) more = more.slice(1); all = given.scenes.concat(more); }
          if (all.length <= sent) return;
          let part = null;
          try { part = cleanPage(Object.assign({}, head, { scenes: all }), pg.n, text, null, null, { partial: true }); } catch (e) { part = null; }
          if (!part || part.skip || !part.scenes.length) return;
          sent = all.length;
          if (!promised) promised = slotsOf(head, all.length);   /* said once: the feed lays out this many pages */
          else if (all.length > promised && !taken()) promised = Math.min(8, all.length);   /* nobody holds the count yet: it follows the story */
          try { o.onPart({ data: part, got: part.scenes.length, slots: promised, raw: { head, scenes: all.slice(0, 8) } }); } catch (e) {}
        });
      } else raw = await askJSON(sample, prompt, po);
      if (given) raw = joinGiven(given, raw);
      raw = withOpen(raw);
      data = cleanPage(raw, pg.n, text);
      if (!data.skip && !data.brief && promised && taken()) { raw = fitSlots(raw, data, promised, pg.n, text); data = cleanPage(raw, pg.n, text); }
      if (o.review && !data.skip && !data.brief) {
        const r2 = await reviewStory(sample, raw, pg, text, po, taken() ? Math.max(1, typeof o.held === 'function' ? o.held() | 0 : 1) : 0);
        if (r2 !== raw) {
          let d2 = null;
          try { d2 = cleanPage(r2, pg.n, text); } catch (x) { d2 = null; }
          /* the reviewed story replaces the written one only if it is still the same size and brought no wrong sum of its own */
          if (d2 && !d2.skip && !d2.brief && d2.scenes.length === data.scenes.length && !(d2.lint && !data.lint)) { raw = r2; data = d2; data.reviewed = r2.reviewed; }
        }
      }
    } catch (e) { if (e && typeof e === 'object' && !e.usage) { try { e.usage = meter; } catch (x) { /* frozen */ } } throw e; }
    if (data.skip && pg.n > 1 && figKeep(pg, img, data.skip) && !o.fix) throw { code: 'bad_math', message: '용어 빠짐: 이 쪽은 그림·도식에 시험에 나올 내용이 있다. 건너뛰지 말고 그림 속 이름표를 모두 다룬다', usage: meter };
    if (data.skip) return { page: pg.n, skip: data.skip, usage: meter };
    if (data.lint && !o.fix && !o.keepLint && !taken()) throw { code: 'bad_math', message: data.lint, usage: meter };
    /* 12/17 owner (품질경영 p.3: 인질·사도·테러리스트·용병이 시험에 나왔는데 쇼츠에는 용병만): every 「term」 the writer listed in
       facts must appear somewhere in the story it shows. A term that never does sends the page back once, like a wrong sum. */
    /* asking again did not bring them back (two tries on p.3 both left them in facts only) and costs a whole page, so the
       missing names go on a page of their own at no cost: "시험에 나오는 이름" with each name and its meaning from facts.
       When the feed already holds the page count, they take the last page's place instead of adding one. */
    if (!data.brief) {
      const miss = missingTerms(raw);
      let lost = [];
      /* labels copied out of the picture that the story never says (and that are not on the page as text) */
      if (labels.length) {
        const sq = (x) => String(x || '').replace(/[\s「」=*]/g, '');
        const shown = sq(JSON.stringify([raw.hook, raw.title, raw.open, raw.scenes]));
        lost = labels.filter((t) => shown.indexOf(sq(t)) < 0 && miss.indexOf(t) < 0);
        if (lost.length) {
          raw = Object.assign({}, raw, { facts: arr(raw.facts).concat(['그림 속 이름표: ' + lost.slice(0, 8).join(', ')]) });
          data = Object.assign({}, data, { facts: arr(data.facts).concat(['그림 속 이름표: ' + lost.slice(0, 8).join(', ')]) });
        }
      }
      if (miss.length || lost.length) {
        const facts = Array.isArray(raw.facts) ? raw.facts.map(String) : [];
        /* a picture label the facts explain ("테러리스트: ...") gets its meaning line too, not only a place in the label list */
        lost = lost.filter((t) => { const def = facts.some((x) => x.indexOf('「' + t + '」') >= 0 || x.replace(/^\s+/, '').indexOf(t) === 0); if (def && miss.indexOf(t) < 0) { miss.unshift(t); return false; } return true; });
        const lines = ['📌 시험에 나오는 이름 ' + (miss.length + lost.length) + '개'];
        miss.slice(0, 5).forEach((t) => {
          let f = facts.find((x) => x.indexOf('「' + t + '」') >= 0), at = 0;
          if (f) at = f.indexOf('「' + t + '」') + t.length + 2;
          else { f = facts.find((x) => x.replace(/^\s+/, '').indexOf(t) === 0) || ''; at = f ? f.indexOf(t) + t.length : 0; }
          let d = f.slice(at).replace(/\([^)]*\)/g, '').replace(/^[\s:：=·,-]+/, '').replace(/^(이란|란|은|는|이|가)\s+/, '').replace(/^[\s:：=·,-]+/, '').split(/[;「]/)[0].split(/\s[—–-]\s/).pop().replace(/[,.\s]+$/, '').trim();
          if (d && (t + d).length > 26) { const c = d.split(/[,，]\s*/)[0].trim(); if (c.length >= 4) d = c; }
          lines.push(clampR(t + (d ? ' = ' + d : ''), 30));
        });
        if (lost.length) lines.push(clampR('그림 속 이름: ' + lost.slice(0, 5).join(', '), 30));
        const sc = arr(raw.scenes).slice();
        const page = { lines: lines.slice(0, 7) };
        if ((promised && taken() && sc.length >= promised) || sc.length >= 8) sc[sc.length - 1] = page; else sc.push(page);
        const r2 = Object.assign({}, raw, { scenes: sc });
        try { const d2 = cleanPage(r2, pg.n, text); if (d2 && !d2.skip && d2.scenes.length) { raw = r2; data = d2; } } catch (e) { /* keep the story as written */ }
      }
    }
    const out = { page: pg.n, data, usage: meter };
    if (live || given) out.raw = { head: headOf(raw), scenes: arr(raw.scenes).slice(0, 8) };
    return out;
  }
  /* the story was promised with S scenes (its first scenes are on screen and the feed has S pages for it): a story that
     came out longer loses scenes from its middle (the opening and the ending stay), a shorter one gets a closing page
     with the line to keep. Rare: the writer names the number itself (len) before it writes. */
  function fitSlots(raw, data, S, n, text) {
    const sc = arr(raw.scenes).filter((x) => x && typeof x === 'object');
    const ok = sc.filter((x) => fixScene(x));
    if (ok.length === S) return Object.assign({}, raw, { scenes: ok });
    if (ok.length > S) return Object.assign({}, raw, { scenes: ok.slice(0, S - 1).concat([ok[ok.length - 1]]) });
    const keep = plainR(raw.keep || data.keep || raw.easy || data.easy || data.name || ''), cut = [];
    let rest = keep;
    while (rest && cut.length < 3) { let k = rest.length <= 18 ? rest.length : Math.max(rest.lastIndexOf(' ', 18), 8); cut.push(rest.slice(0, k).trim()); rest = rest.slice(k).trim(); }
    const pads = [];
    for (let i = ok.length; i < S; i++) pads.push(i === ok.length ? { lines: ['시험 전에 볼 한 줄'].concat(cut.length ? cut : [clampR(plainR(data.name || ''), 18) || '여기까지']) } : { lines: ['여기까지가 이 쪽의 썰', '(다음 쪽으로 넘어감)'] });
    return Object.assign({}, raw, { scenes: ok.concat(pads) });
  }
  /* what is left of a streamed answer that broke: its design and finished scenes ({head, scenes} or null) */
  function pagePartial(text) {
    const pj = partialJSON(text), K = pj.keys;
    let sc = Array.isArray(K.scenes) ? K.scenes : pj.at === 'scenes' ? pj.items : [];
    if (K.open && typeof K.open === 'object' && !Array.isArray(K.open)) sc = [unChat(K.open)].concat(sameScene(K.open, sc[0]) ? sc.slice(1) : sc);
    return sc.length ? { head: headOf(K), scenes: sc.slice(0, 8) } : null;
  }

  /** 12/10 쪽마다 4단계 (Haiku 네 번, 쪽당 10원 안).
      readPass({page, title, formulas?, signal, fresh?})  -> {page, skip | card, usage}          ① 해부
      designPass({page, title, card, near?, prior?, opens?, signal, fresh?, fix?, prev?}) -> {page, design, usage}   ② 설계 (bad_design once: the caller asks again with fix = e.message and prev = e.design)
      writePass({page, title, card, design, near?, learned?, signal, fresh?, fix?}) -> {page, data, usage}    ③ 집필 (bad_math once, like pagePass)
      editPass({page, title, card, data, signal})          -> {page, data, changed, issues, lint, usage}     ④ 검수·수정 (never throws away a story: on any failure the story stays as written) */
  async function chainCall(o, tag, build, images) {
    const P = window.PROMPTS1203;
    if (!P || !P.pageRead || !P.pageDesign || !P.pagePlot || !P.pageWrite || !P.pageEdit) throw { code: 'no_prompts', message: 'prompts1203.js가 없어요' };
    const sample = await getSample(o.sample);
    const meter = { calls: 0, input: 0, output: 0, images: 0, usd: 0 };
    const given = await pageGiven(o, sample);
    if (given.blank) return { given, meter, blank: true };
    const po = { meter, signal: o.signal, model: LIGHT_MODEL, modelTier: 'quick', tag: tag + ' p.' + given.pg.n };
    if (o.fresh || o.fix) po.cache = false;
    if (given.img && images !== false) po.images = [given.img];
    try { return { given, meter, raw: await askJSON(sample, build(P, given), po) }; }
    catch (e) { if (e && typeof e === 'object' && !e.usage) { try { e.usage = meter; } catch (x) { /* frozen */ } } throw e; }
  }
  async function readPass(o) {
    o = o || {};
    const r = await chainCall(o, '해부', (P, g) => P.pageRead({ n: g.pg.n, title: o.title || '', text: g.text, hasImage: !!g.img, formulas: Array.isArray(o.formulas) ? o.formulas.slice(0, 16) : [] }));
    if (r.blank) return { page: r.given.pg.n, skip: '빈 쪽', usage: r.meter };
    let card;
    try { card = cleanCard(r.raw); } catch (e) { if (e && typeof e === 'object' && !e.usage) e.usage = r.meter; throw e; }
    if (card.skip) return { page: r.given.pg.n, skip: card.skip, usage: r.meter };
    return { page: r.given.pg.n, card, usage: r.meter };
  }
  /* ② the design call sees no photo: the card already holds what the picture says. What the machine check faults is
     left on design.lint: the plot check (②b plotPass) is told and mends it together with the holes it finds itself.
     With o.reask the old way stays: a faulted design throws {code:'bad_design', message, design} once (the caller asks
     again with o.fix = message, or keeps e.design). */
  async function designPass(o) {
    o = o || {};
    if (!o.card) throw { code: 'no_card', message: '해부 카드가 없어요' };
    const r = await chainCall(o, '설계', (P, g) => P.pageDesign({ n: g.pg.n, title: o.title || '', text: g.text, card: cardForPrompt(o.card), near: o.near || null, prior: Array.isArray(o.prior) ? o.prior.slice(0, 6) : [], fix: o.fix || '', prev: o.fix && o.prev ? designForPrompt(o.prev) : null }), false);
    if (r.blank) return { page: r.given.pg.n, skip: '빈 쪽', usage: r.meter };
    let design;
    try { design = cleanDesign(r.raw); } catch (e) { if (e && typeof e === 'object' && !e.usage) e.usage = r.meter; throw e; }
    const lint = lintDesign(design, o.card, { text: r.given.text, opens: o.opens });
    if (lint.length && !o.fix && o.reask) throw { code: 'bad_design', message: lint.join(' / '), design, usage: r.meter };
    if (lint.length) design.lint = lint;
    return { page: r.given.pg.n, design, usage: r.meter };
  }
  /** ②b the plot check's answer on a design → { design, holes, changed, refused? }.
      {"ok":true} or no holes: the design stays. Holes with a mended plan/map/cuts: the mended design replaces the first one,
      unless the machine check faults it more than the first (then the first stays and the holes are only noted). */
  function applyPlot(design, raw, card, o) {
    const holes = arr(raw && raw.holes).slice(0, 8).map((x) => clampR(plainR(str(x)), 190)).filter(Boolean);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !holes.length) return { design, holes: [], changed: false };
    const noted = Object.assign({}, design, { holes });
    if (arr(raw.cuts).length < 3) return { design: noted, holes, changed: false };
    let next;
    try { next = cleanDesign({ ideas: design.ideas, pick: design.pick, why: design.why, form: design.form, plan: str(raw.plan) || design.plan, lesson: str(raw.lesson) || design.lesson, map: arr(raw.map).length ? raw.map : design.map, cuts: raw.cuts, hook: str(raw.hook) || design.hook, title: str(raw.title) || design.title }); }
    catch (e) { return { design: noted, holes, changed: false }; }
    const before = lintDesign(design, card, o), after = lintDesign(next, card, o);
    if (after.length > before.length) return { design: noted, holes, changed: false, refused: after };
    next.holes = holes;
    if (after.length) next.lint = after;
    return { design: next, holes, changed: true };
  }
  /* ②b 줄거리 점검·수선: a short call with only the card and the design (no page text, no photo, no examples). A fault at this
     point costs one small call; the same fault found in the finished story cannot be mended scene by scene. A failed call
     keeps the design as it was. */
  async function plotPass(o) {
    o = o || {};
    const meter0 = { calls: 0, input: 0, output: 0, images: 0, usd: 0 };
    if (!o.card || !o.design) return { page: o.page && o.page.n, design: o.design, holes: [], changed: false, usage: meter0 };
    let r;
    try { r = await chainCall(o, '점검', (P, g) => P.pagePlot({ n: g.pg.n, card: cardForPrompt(o.card), design: designForPrompt(o.design), lint: arr(o.design.lint) }), false); }
    catch (e) { if (e && (e.name === 'AbortError' || e.code === 'aborted')) throw e; return { page: o.page && o.page.n, design: o.design, holes: [], changed: false, failed: (e && (e.code || e.message)) || 'error', usage: (e && e.usage) || meter0 }; }
    if (r.blank) return { page: r.given.pg.n, design: o.design, holes: [], changed: false, usage: r.meter };
    const ap = applyPlot(o.design, r.raw, o.card, { text: r.given.text, opens: o.opens });
    return { page: r.given.pg.n, design: ap.design, holes: ap.holes, changed: ap.changed, refused: ap.refused || null, usage: r.meter };
  }
  async function writePass(o) {
    o = o || {};
    if (!o.card) throw { code: 'no_card', message: '해부 카드가 없어요' };
    if (!o.design) throw { code: 'no_design', message: '설계도가 없어요' };
    const r = await chainCall(o, '썰', (P, g) => P.pageWrite({ n: g.pg.n, title: o.title || '', text: g.text, hasImage: !!g.img, card: cardForPrompt(o.card), design: o.design, near: o.near || null, prior: Array.isArray(o.prior) ? o.prior.slice(0, 6) : [], learned: Array.isArray(o.learned) ? o.learned.slice(0, 8) : [], fix: o.fix || '' }));
    if (r.blank) return { page: r.given.pg.n, skip: '빈 쪽', usage: r.meter };
    let data;
    try { data = cleanPage(r.raw, r.given.pg.n, r.given.text, o.card, o.design); } catch (e) { if (e && typeof e === 'object' && !e.usage) e.usage = r.meter; throw e; }
    if (data.skip) return { page: r.given.pg.n, skip: data.skip, usage: r.meter };
    if (data.lint && !o.fix) throw { code: 'bad_math', message: data.lint, usage: r.meter };
    return { page: r.given.pg.n, data, usage: r.meter };
  }
  /* the design as the designer wrote it (asked again, it gets its first answer back and mends only what was faulted) */
  const designForPrompt = (d) => ({ ideas: d.ideas, pick: d.pick, why: d.why, form: d.form, plan: d.plan, lesson: d.lesson || '', map: d.map, cuts: d.cuts, hook: d.hook, title: d.title });
  /* the card as the writer and the editor see it (no engine-only fields) */
  const cardForPrompt = (c) => ({ kind: c.kind, name: c.name, core: c.core, must: c.must, words: c.words, calc: c.calc, trap: c.trap, shape: c.shape });
  async function editPass(o) {
    o = o || {};
    const meter0 = { calls: 0, input: 0, output: 0, images: 0, usd: 0 };
    if (!o.card || !o.data) return { page: o.page && o.page.n, data: o.data, changed: 0, issues: [], lint: [], usage: meter0 };
    const lint = lintStory(o.data, o.card);
    let r;
    try { r = await chainCall(o, '검수', (P, g) => P.pageEdit({ n: g.pg.n, title: o.title || '', text: g.text, hasImage: !!g.img, card: cardForPrompt(o.card), data: o.data, lint, plan: o.data.plan || '', cuts: (o.data.design && o.data.design.cuts) || [], lesson: (o.data.design && o.data.design.lesson) || '' })); }
    catch (e) { if (e && (e.name === 'AbortError' || e.code === 'aborted')) throw e; return { page: o.page && o.page.n, data: o.data, changed: 0, issues: [], lint, failed: (e && (e.code || e.message)) || 'error', usage: (e && e.usage) || meter0 }; }
    if (r.blank) return { page: r.given.pg.n, data: o.data, changed: 0, issues: [], lint, usage: r.meter };
    let ap;
    try { ap = applyEdit(o.data, r.raw, r.given.pg.n, r.given.text, o.card); } catch (e) { ap = { data: o.data, changed: 0, issues: [] }; }
    return { page: r.given.pg.n, data: ap.data, changed: ap.changed, issues: ap.issues, refused: ap.refused || '', lint, left: ap.changed ? lintStory(ap.data, o.card) : lint, usage: r.meter };
  }

  /* ---------------- short assembly (layout zones) ---------------- */
  const KIND_L = { c: '개념', q: '확인 문제', r: '정리' };

  /* ---------------- 12/9 story short: beats with a caption and one engine-drawn screen ---------------- */
  const beatMs = (b) => cl(700 + plain(b.cap).length * 90, 1700, 3400);
  const mmss = (ms) => { const t = Math.round(ms / 1000); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  function storyHTML(sh) {
    const total = sh.beats.reduce((a, b) => a + beatMs(b), 0);
    return `<div class="z-body st-body"><div class="st-frame"><div class="st-stage" aria-live="polite"></div><div class="st-over" aria-hidden="true"></div>
      <div class="st-cap"><p></p></div></div>
      <div class="st-bar"><span class="st-src"></span><span class="st-time">0:00 / ${mmss(total)}</span><i class="st-prog"><b></b></i></div>
      <div class="st-ctl" hidden><button type="button" class="st-prev" aria-label="이전 장면">‹</button><button type="button" class="st-pp" aria-label="재생">▶</button><button type="button" class="st-next" aria-label="다음 장면">›</button></div>`;
  }
  /* the screen a beat shows: its own, or the last one before it */
  function beatScreen(beats, i) { for (let k = i; k >= 0; k--) if (beats[k].v) return { v: beats[k].v, at: k }; return { v: null, at: 0 }; }
  function screenHTML(v, beats, at, i) {
    if (!v) return '';
    if (v.type === 'stamp') return `<div class="sv sv-stamp"><div class="stp">${v.sub ? `<small>${esc(v.sub)}</small>` : ''}<b>${esc(v.t)}</b></div></div>`;
    if (v.type === 'emoji') return `<div class="sv sv-emoji"><div class="em">${esc(v.e)}</div>${v.t ? `<p>${esc(v.t)}</p>` : ''}</div>`;
    if (v.type === 'big') return `<div class="sv sv-big${v.bad ? ' bad' : ''}"><b>${esc(v.n)}</b>${v.t ? `<p>${esc(v.t)}</p>` : ''}</div>`;
    if (v.type === 'formula') return `<div class="sv sv-formula">${v.title ? `<p class="ft">${esc(v.title)}</p>` : ''}<div class="f">${rich(/\$/.test(v.f) ? v.f : '$' + v.f + '$')}</div>${v.label ? `<span class="fl">${esc(v.label)}</span>` : ''}</div>`;
    if (v.type === 'vs') return `<div class="sv sv-vs"><div class="vs-a${v.win === 'a' ? ' win' : ''}"><b>${esc(v.a)}</b>${v.an ? `<p>${esc(v.an)}</p>` : ''}</div><i>VS</i><div class="vs-b${v.win === 'b' ? ' win' : ''}"><b>${esc(v.b)}</b>${v.bn ? `<p>${esc(v.bn)}</p>` : ''}</div></div>`;
    if (v.type === 'svg') return `<div class="sv sv-svg">${v.svg}</div>`;
    if (v.type === 'list') {
      /* the list stays; beats after it that carry {type:'list', on} or no screen move the light down the rows */
      let on = v.on;
      for (let k = at + 1; k <= i; k++) { const w = beats[k].v; if (w && w.type === 'list') on = w.on; else if (!w && on < v.items.length - 1) on++; }
      return `<div class="sv sv-list">${v.title ? `<p class="lt">${esc(v.title)}</p>` : ''}${v.items.map((x, k) => `<div class="li${k === on ? ' on' : ''}${k < on ? ' did' : ''}"><i>✓</i>${esc(x)}</div>`).join('')}</div>`;
    }
    if (v.type === 'chat') {
      /* a run of chat beats builds one conversation */
      let k0 = at; while (k0 > 0 && beats[k0 - 1].v && beats[k0 - 1].v.type === 'chat') k0--;
      const msgs = []; for (let k = k0; k <= i; k++) if (beats[k].v && beats[k].v.type === 'chat') msgs.push(beats[k].v);
      return `<div class="sv sv-chat">${msgs.slice(-3).map((m, k, a) => `<div class="msg${m.me ? ' me' : ''}${k === a.length - 1 ? ' new' : ''}">${m.me ? '' : `<span class="av">${esc(m.who.slice(0, 1))}</span>`}<div><small>${esc(m.who)}${m.role ? ' · ' + esc(m.role) : ''}</small><p>${rich(m.t)}</p></div></div>`).join('')}</div>`;
    }
    return '';
  }
  function storyWire(el, sh, ctx) {
    const B = sh.beats, dur = B.map(beatMs), total = dur.reduce((a, b) => a + b, 0);
    const stage = el.querySelector('.st-stage'), cap = el.querySelector('.st-cap p'), prog = el.querySelector('.st-prog b'), time = el.querySelector('.st-time'), pp = el.querySelector('.st-pp');
    const S = { i: -1, t: 0, playing: false, timer: 0, raf: 0, key: '', rate: 1 };
    const startOf = (i) => dur.slice(0, i).reduce((a, b) => a + b, 0);
    function show(i) {
      S.i = i;
      const sc = beatScreen(B, i);
      const key = sc.at + ':' + (sc.v && (sc.v.type === 'list' || sc.v.type === 'chat') ? i : '');
      const html = screenHTML(sc.v, B, sc.at, i);
      if (sc.v && (sc.v.type === 'list') && S.key.split(':')[0] === String(sc.at) && stage.firstElementChild) {
        const tmp = document.createElement('div'); tmp.innerHTML = html;
        const rows = stage.querySelectorAll('.li'), nrows = tmp.querySelectorAll('.li');
        rows.forEach((r, k) => { r.className = nrows[k] ? nrows[k].className : r.className; });
      } else if (key !== S.key) {
        stage.innerHTML = html;
        const f = stage.firstElementChild; if (f) { f.classList.add('in'); }
      }
      S.key = key;
      cap.innerHTML = rich(B[i].cap);
      cap.parentNode.classList.toggle('t-red', B[i].tone === 'red'); cap.parentNode.classList.toggle('t-yellow', B[i].tone === 'yellow');
      { const ov = el.querySelector('.st-over'); if (ov) { ov.textContent = B[i].big || ''; ov.classList.remove('in'); if (B[i].big) { void ov.offsetWidth; ov.classList.add('in'); } } }
      cap.parentNode.classList.remove('in'); void cap.offsetWidth; cap.parentNode.classList.add('in');
    }
    function paint(t) {
      prog.style.width = (100 * cl(t / total, 0, 1)).toFixed(1) + '%';
      time.textContent = mmss(t) + ' / ' + mmss(total);
    }
    function stop() { S.playing = false; clearTimeout(S.timer); cancelAnimationFrame(S.raf); pp.textContent = S.t >= total - 1 ? '↺' : '▶'; pp.setAttribute('aria-label', '재생'); el.classList.remove('st-on'); }
    function run() {
      clearTimeout(S.timer); cancelAnimationFrame(S.raf);
      if (S.t >= total - 1) { S.t = 0; }
      S.playing = true; pp.textContent = '❚❚'; pp.setAttribute('aria-label', '멈춤'); el.classList.add('st-on');
      let i = 0; while (i < B.length - 1 && startOf(i + 1) <= S.t) i++;
      if (i !== S.i) show(i);
      /* the clock adds real time × speed each frame, so 2배속 and ±5초 never need a restart */
      let last = performance.now();
      const tick = (now) => {
        if (!S.playing) return;
        if (!el.isConnected) { stop(); return; }
        S.t = Math.min(total, S.t + Math.max(0, now - last) * S.rate); last = now; paint(S.t);
        let j = 0; while (j < B.length - 1 && startOf(j + 1) <= S.t) j++;
        if (j !== S.i) show(j);
        if (S.t >= total) { stop(); paint(total); if (ctx.onStoryEnd) try { ctx.onStoryEnd(el); } catch (e) {} return; }
        S.raf = requestAnimationFrame(tick);
      };
      S.raf = requestAnimationFrame(tick);
    }
    function jump(i) { i = cl(i, 0, B.length - 1); S.t = startOf(i); show(i); paint(S.t); if (S.playing) run(); }
    pp.addEventListener('click', (e) => { e.stopPropagation(); if (S.playing) stop(); else run(); });
    el.querySelector('.st-prev').addEventListener('click', (e) => { e.stopPropagation(); jump(S.i - (S.t - startOf(S.i) > 900 ? 0 : 1)); });
    el.querySelector('.st-next').addEventListener('click', (e) => { e.stopPropagation(); jump(S.i + 1); });
    /* 12/9 owner: no buttons, the usual video gestures.
         tap                         play / pause
         double tap, left half       5초 뒤로      double tap, right half      5초 앞으로
         hold                        pause while held
         hold, right side top/bottom 2배속 while held
       A drag cancels the hold so swiping (원본 PDF, next short) still works. No heart: the comment system is gone. */
    const frame = el.querySelector('.st-frame') || el;
    function badge(cls, text, ms) {
      let b = frame.querySelector('.st-gs.' + cls.split(' ')[0]);
      if (!b) { b = document.createElement('div'); b.className = 'st-gs ' + cls; b.setAttribute('aria-hidden', 'true'); frame.appendChild(b); }
      b.className = 'st-gs ' + cls; b.textContent = text; b.classList.remove('in'); void b.offsetWidth; b.classList.add('in');
      clearTimeout(b._t); if (ms) b._t = setTimeout(() => b.remove(), ms);
      return b;
    }
    function seek(d) {
      S.t = cl(S.t + d, 0, total);
      let i = 0; while (i < B.length - 1 && startOf(i + 1) <= S.t) i++;
      if (i !== S.i) show(i);
      paint(S.t);
      if (S.t >= total - 1) { S.t = total; const was = S.playing; stop(); paint(total); if (was && ctx.onStoryEnd) try { ctx.onStoryEnd(el); } catch (e) {} }
      else if (!S.playing) { pp.textContent = '▶'; }
    }
    const zoneOf = (e) => {
      const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / (r.width || 1), y = (e.clientY - r.top) / (r.height || 1);
      return { right: x >= 0.5, fast: x >= 0.6 && (y <= 0.42 || y >= 0.58) };
    };
    let hold = 0, held = '', wasPlaying = false, tapT = 0, lastUp = 0, lastSide = null, sx = 0, sy = 0, moved = false;
    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, a, input, .tgcmt, .tgch')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return; /* gestures: primary button only */
      sx = e.clientX; sy = e.clientY; moved = false; held = '';
      const z = zoneOf(e);
      clearTimeout(hold);
      hold = setTimeout(() => {
        if (moved) return;
        clearTimeout(tapT); lastUp = 0;
        wasPlaying = S.playing;
        if (z.fast) { held = 'fast'; S.rate = 2; el.classList.add('st-fast'); badge('rate', '2배속 ▶▶', 0); if (!S.playing) run(); }
        else if (S.playing) { held = 'pause'; stop(); el.classList.add('st-held'); }
      }, 380);
    });
    el.addEventListener('pointermove', (e) => { if (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10) { moved = true; clearTimeout(hold); } });
    const release = (e) => {
      clearTimeout(hold);
      if (held === 'fast') { held = ''; S.rate = 1; el.classList.remove('st-fast'); const b = frame.querySelector('.st-gs.rate'); if (b) b.remove(); return; }
      if (held === 'pause') { held = ''; el.classList.remove('st-held'); if (wasPlaying) run(); return; }
      if (moved || !e || e.type !== 'pointerup' || e.target.closest('button, a, input, .tgcmt, .tgch')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const now = Date.now(), right = zoneOf(e).right;
      if (now - lastUp < 320 && lastSide === right) {            /* double tap: 5 seconds back or ahead */
        clearTimeout(tapT); lastUp = now;                         /* a third quick tap seeks again, like a video player */
        seek(right ? 5000 : -5000);
        badge(right ? 'seek r' : 'seek l', right ? '5초 ▶▶' : '◀◀ 5초', 620);
        return;
      }
      lastUp = now; lastSide = right;
      clearTimeout(tapT);
      tapT = setTimeout(() => { lastUp = 0; if (S.playing) stop(); else run(); }, 320);
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    /* a long press on a phone asks for the context menu just when the hold gesture begins: the hold wins */
    let downAt = 0;
    el.addEventListener('pointerdown', () => { downAt = Date.now(); }, true);
    el.addEventListener('contextmenu', (e) => { if (held || (e.pointerType && e.pointerType !== 'mouse') || Date.now() - downAt > 300) { if (!e.target.closest('a, input, textarea')) e.preventDefault(); } });
    show(0); paint(0);
    ctx.story = { run, stop, seek, total, S };
    ctx.play.push(() => { S.t = 0; run(); });
    /* only the short on screen plays */
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((es) => es.forEach((en) => { if (!en.isIntersecting && S.playing) stop(); else if (en.isIntersecting && en.intersectionRatio > 0.6 && !S.playing && el.classList.contains('play') && S.t > 0 && S.t < total - 1) run(); }), { threshold: [0, 0.6] });
      io.observe(el);
    }
  }
  function renderShort(sh, i, ctx0) {
    if (sh && sh.scene) return renderRead(sh, i, ctx0);
    const ctx = Object.assign({ after: [], play: [], anims: [] }, ctx0 || {});
    const el = document.createElement('section');
    el.className = 'short k-' + sh.k + ' pre';
    if (sh.look) {
      const L = sh.look, st = [];
      if (L.bg) st.push('--sh-bg:' + L.bg);
      if (L.title) st.push('--sh-yel:' + L.title);
      if (L.hook) st.push('--sh-ink:' + L.hook);
      if (L.panel) st.push('--sh-panel:' + L.panel);
      if (L.accent) st.push('--lk-accent:' + L.accent);
      if (st.length) el.setAttribute('style', st.join(';'));
      el.classList.add('has-look'); if (L.order === 'words') el.classList.add('lk-words');
    }
    el.dataset.i = i;
    const isQ = sh.k === 'q';
    const titleSrc = isQ ? (sh.quiz.q || (sh.quiz.type === 'ox' ? sh.quiz.q : '') || sh.title) : sh.title;
    const words = plain(titleSrc).split(/\s+/).filter(Boolean);
    const wordGap = Math.min(55, 380 / Math.max(1, words.length));
    const titleHTML = isQ ? rich(titleSrc).replace(/\[\[(.+?)\]\]/g, '___') : words.map((w, k) => `<span class="w" data-a="word" style="--d:${Math.round(k * wordGap)}ms">${esc(w)}</span>`).join(' ');
    const t0 = isQ ? 200 : Math.min(520, Math.round((words.length - 1) * wordGap) + 300);
    ctx.v0 = t0;
    const D = (ms) => `style="--d:${Math.round(ctx.v0 + Math.min(ms, 1500))}ms"`;
    D.t = (ms, dur) => `style="--d:${Math.round(ctx.v0 + Math.min(ms, 1500))}ms;--t:${dur}ms"`;
    let vis = '';
    if (isQ) {
      const qBody = sh.quiz.type === 'mcq' || sh.quiz.type === 'ox' ? sh.quiz : Object.assign({}, sh.quiz, { q: '' });
      vis = quizHTML(Object.assign({}, sh, { quiz: qBody }), D, ctx);
    } else if (sh.v && sh.v.type === 'scene') {
      vis = `<div class="v-scene">${sh.v.svg}</div>`;
    } else if (sh.v && R[sh.v.type]) {
      try { vis = R[sh.v.type](sh.v, D, ctx); } catch (e) { console.warn('[tge] visual failed', sh.v.type, e); vis = R.big({ w: plain(sh.title).slice(0, 14) }, D, ctx); }
    }
    const no = String(i + 1).padStart(2, '0');
    const extras = isQ ? '' : (sh.an ? `<div class="z-ana" data-x="1"><span class="ana-k">비유</span><span class="ana-t">${rich(sh.an.t)}</span>${sh.an.limit ? `<span class="ana-lim"><b>여기까진 달라요</b>${rich(sh.an.limit.replace(/^여기까진 달라요\s*[:·]?\s*/, ''))}</span>` : ''}</div>` : '') +
      (sh.extra ? `<p class="z-extra" data-x="1"><span>자료 밖</span>${rich(sh.extra)}</p>` : '') +
      (sh.keep ? `<div class="z-keep" data-x="1"><span class="kp-k">기억할 것</span><b class="kp-t">${rich(sh.keep)}</b></div>` : '');
    const showLines = !isQ && !sh.beats && (sh.lines.length || extras);
    if (sh.beats && !isQ) { vis = ''; el.classList.add('st-short'); }
    el.innerHTML = `<div class="tge-pile"><div class="card">
      <div class="z-meta"><span class="s-no">${no}</span><span class="s-kind">${isQ && sh.quiz.n ? `기출 ${sh.quiz.n}번 · ` : ''}${KIND_L[sh.k] || ''}</span>${sh.tag ? `<span class="sticker" data-a="rise" style="--d:${t0 + 200}ms"><span class="wob">${esc(sh.tag)}</span></span>` : ''}</div>
      <div class="z-title">${!isQ && sh.hook ? `<p class="s-hook" data-a="rise" style="--d:0ms">${rich(sh.hook)}</p>` : ''}<h2 class="s-title">${titleHTML}</h2></div>
      ${sh.beats && !isQ ? storyHTML(sh) : `<div class="z-body"><div class="z-vis"><div class="vis-in vt-${sh.v ? sh.v.type : isQ ? 'quiz' : 'none'}">${vis}</div></div>`}
      ${showLines ? `<div class="z-lines">${sh.lines.map((l, k) => `<p class="${k ? '' : 'l0'}" data-a="rise">${rich(l)}</p>`).join('')}${extras}</div>` : ''}</div>
      <div class="z-foot">${sh.think && sh.think.length ? '<button type="button" class="chip-btn think-btn">생각 보기</button>' : ''}${sh.src ? `<button type="button" class="chip-btn src-chip">원문 p.${sh.src.p}</button>` : ''}${ctx.example ? '<span class="ex-mark">예시</span>' : ''}<span class="tge-mark">StudyT<i>o</i>k</span></div>
    </div></div>`;
    // scene: choreograph now (delays depend on the title); lines follow the visual
    let visEnd = t0 + 700;
    const svg = el.querySelector('.z-vis .v-scene svg.scene');
    if (svg) {
      const r = choreograph(svg, t0);
      ctx.scene = Object.assign(r, { svg });
      visEnd = r.end;
    } else if (!isQ) {
      el.querySelectorAll('.z-vis [style*="--d"]').forEach((n) => { const m = (n.getAttribute('style') || '').match(/--d:(\d+)/); if (m) visEnd = Math.max(visEnd, +m[1] + 460); });
      visEnd = Math.min(visEnd, t0 + 1700);
    }
    const lStart = Math.min(1750, visEnd - 300);
    el.querySelectorAll('.z-lines p').forEach((p, k) => p.style.setProperty('--d', lStart + k * 140 + 'ms'));
    let linesEnd = lStart + (sh.lines.length ? (sh.lines.length - 1) * 140 + 460 : 0);
    el.querySelectorAll('.z-lines [data-x]').forEach((x) => { x.setAttribute('data-a', 'rise'); x.style.setProperty('--d', linesEnd + 120 + 'ms'); linesEnd += 240; });
    const kp = el.querySelector('.z-keep');
    if (kp) kp.style.setProperty('--kd', linesEnd + 2600 + 'ms'); /* the keep pill pulses once more mid-card (re-anchor) */
    // highlighter sweeps follow the element they live in (#43: then the highlight)
    el.querySelectorAll('mark.hl').forEach((m) => {
      const host = m.closest('[data-a], [style*="--d"]');
      const d = host ? parseInt(((host.getAttribute('style') || '').match(/--d:(\d+)/) || [0, 400])[1], 10) : 400;
      m.style.setProperty('--d', d + 320 + 'ms');
    });
    ctx.entranceEnd = Math.max(visEnd, linesEnd) + 380;
    if (svg) svg.style.setProperty('--ld', ctx.entranceEnd + 300 + 'ms');
    el.querySelectorAll('.scene [data-loop]').forEach((n) => n.style.setProperty('--ld', ctx.entranceEnd + 200 + 'ms'));
    // think + source sheets
    const tb = el.querySelector('.think-btn');
    if (tb) tb.addEventListener('click', () => sheet(el, `<div class="sh-h"><span>AI가 먼저 생각한 것</span></div>${sh.think.map((x, k) => `<div class="sh-row"><span class="k">${k ? '이렇게 보여준 이유' : '이 개념은'}</span><p>${rich(x)}</p></div>`).join('')}${sh.v && sh.v.alt ? `<div class="sh-row"><span class="k">그린 것</span><p>${esc(sh.v.alt)}</p></div>` : ''}<button type="button" class="sh-btn">닫기</button>`)?.querySelector('.sh-btn').addEventListener('click', (e) => e.target.closest('.tge-sheet')._close()));
    const sc = el.querySelector('.src-chip');
    if (sc) sc.addEventListener('click', () => {
      if (ctx.onSource && ctx.onSource(sh.src, sh, el) === true) return; // the app showed the real page
      const s = sheet(el, `<div class="sh-h"><span>원문 p.${sh.src.p}</span></div>${sh.src.q ? `<blockquote class="sh-quote">${esc(sh.src.q)}<cite>자료 ${sh.src.p}쪽</cite></blockquote>` : ''}<button type="button" class="sh-btn">닫기</button>`);
      s && s.querySelector('.sh-btn').addEventListener('click', () => s._close());
    });
    if (sh.beats && !isQ) { storyWire(el, sh, ctx); ctx.entranceEnd = ctx.story.total; }
    el._tg = ctx;
    el._short = sh;
    el.addEventListener('tg:refit', () => fit(el));
    return el;
  }
  function mountShort(el) {
    const ctx = el._tg;
    if (!ctx || el._mounted || !el.isConnected) return;
    el._mounted = true;
    ctx.after.forEach((f) => { try { f(el); } catch (e) { console.warn('[tge] after hook', e); } });
    if (ctx.scene) { try { wrapTexts(ctx.scene.svg); untangleTexts(ctx.scene.svg); fitViewBox(ctx.scene.svg); } catch (e) {} }
    fit(el);
  }

  /* fit: title type scale, then the visual zone. Nothing may clip; no text under 12px. */
  /* 12/10: a scene measured before its web font arrived keeps a size that no longer fits once the font swaps in
     (a big number ran off the frame). Measuring starts the font load, so: if fonts are still loading after a fit,
     fit once more when they are in. */
  function refitOnFonts(el) {
    try {
      const F = document.fonts;
      if (!F || !F.ready || typeof F.ready.then !== 'function' || el._fontFit || F.status !== 'loading') return;
      el._fontFit = 1;
      F.ready.then(() => { el._fontFit = 0; if (el.isConnected) { try { fit(el); } catch (e) {} } });
    } catch (e) {}
  }
  function fit(el) {
    if (el.classList.contains('rd-short')) { fitRead(el); refitOnFonts(el); return; }
    const card = el.querySelector('.card');
    if (!card || !card.offsetHeight) return;
    const sh = el._short || {};
    const isQ = sh.k === 'q';
    const title = el.querySelector('.s-title');
    const sc = parseFloat(getComputedStyle(el).getPropertyValue('--tge-scale')) || 1;
    if (title) {
      const n = plain(title.textContent).length;
      let fs = isQ ? (n <= 24 ? 26 : n <= 44 ? 24 : 22) : n <= 6 ? 44 : n <= 10 ? 40 : n <= 16 ? 36 : 34;
      const min = isQ ? 19 : 28;
      const maxLines = isQ ? 4 : 2;
      fs = Math.round(fs * Math.min(1.08, sc));
      title.style.fontSize = fs + 'px';
      const lh = isQ ? 1.3 : 1.12;
      while (fs > min && (title.scrollHeight > fs * lh * maxLines + 4 || title.scrollWidth > title.clientWidth + 1)) { fs -= 2; title.style.fontSize = fs + 'px'; }
    }
    el.classList.remove('dense');
    const slot = el.querySelector('.z-vis');
    const inner = el.querySelector('.vis-in');
    if (!slot || !inner) return;
    inner.style.transform = ''; inner.style.width = '';
    slot.classList.remove('scroll', 'dense');
    const body = el.querySelector('.z-body');
    const linesEl = el.querySelector('.z-lines');
    const availOf = () => body.clientHeight - (linesEl ? linesEl.offsetHeight + (parseFloat(getComputedStyle(linesEl).marginTop) || 0) : 0);
    const svg = el.querySelector('.z-vis > .vis-in > .v-scene > svg.scene');
    if (svg) {
      const fitSvg = () => {
        svg.style.height = ''; svg.style.width = '';
        const vb = svg.viewBox.baseVal;
        const availH = availOf(), availW = slot.clientWidth;
        const natH = availW * vb.height / vb.width;
        if (natH > availH && availH > 40) { svg.style.height = availH + 'px'; svg.style.width = Math.min(availW, availH * vb.width / vb.height) + 'px'; }
        return minSceneFont(svg);
      };
      let m = fitSvg();
      // planning #54: numbers / labels / legends land at >= 15px on the phone, axis captions (t-cap) at >= 13px
      const bump = () => {
        const rect = { width: svg.clientWidth, height: svg.clientHeight }, vb = svg.viewBox.baseVal; // layout px, not the player's scale
        if (!rect.width || !rect.height || !vb || !vb.width) return false;
        const sc = Math.min(rect.width / vb.width, rect.height / vb.height);
        let changed = false;
        svg.querySelectorAll('text').forEach((t) => {
          if (!t.textContent.trim()) return;
          const floor = t.classList.contains('t-cap') ? 13 : 15;
          const fs = parseFloat(getComputedStyle(t).fontSize) || 16;
          if (fs * sc < floor - 0.05) { t.style.fontSize = Math.min(fs * 1.35, floor / sc).toFixed(2) + 'px'; changed = true; }
        });
        return changed;
      };
      if (bump()) m = fitSvg();
      if (m < 13) { el.classList.add('dense'); slot.classList.add('dense'); m = fitSvg(); }
      if (m < 12) {
        // keep 12px: let the visual zone scroll rather than shrink further (should be rare: the sanitizer sizes fonts)
        const vb = svg.viewBox.baseVal; const need = (12 / m) * svg.getBoundingClientRect().width;
        svg.style.width = Math.min(slot.clientWidth, need) + 'px'; svg.style.height = 'auto';
        slot.classList.add('scroll');
      }
      return;
    }
    const relayout = () => { if (inner.querySelector('.v-formula')) layoutFormula(inner.querySelector('.v-formula')); fitCalcRows(inner); };
    relayout();
    let availH = availOf();
    const availW = slot.clientWidth;
    let natH = inner.offsetHeight;
    if (natH <= availH + 1 || !availH) return;
    el.classList.add('dense'); slot.classList.add('dense'); relayout();
    availH = availOf();
    natH = inner.offsetHeight;
    if (natH <= availH + 1) return;
    const minScale = Math.max(0.74, Math.min(1, 12.5 / smallestFont(inner)));
    let s = availH / natH;
    if (s < minScale - 0.001) { slot.classList.add('scroll'); return; }
    inner.style.width = availW / s + 'px'; relayout();
    natH = inner.offsetHeight;
    s = Math.min(1, availH / natH);
    if (s < minScale - 0.001) { inner.style.width = ''; relayout(); slot.classList.add('scroll'); return; }
    inner.style.transform = `scale(${s.toFixed(4)})`;
  }
  /* calculation rows: shrink each row (22px → 14px) until the whole step, result included, fits; then wrap */
  function fitCalcRows(root) {
    root.querySelectorAll('.v-calc .cc-t').forEach((t) => {
      if (!t.clientWidth) return;
      let fs = 22; t.classList.remove('wrap'); t.style.fontSize = fs + 'px';
      while (t.scrollWidth > t.clientWidth + 1 && fs > 14) { fs -= 1; t.style.fontSize = fs + 'px'; }
      if (t.scrollWidth > t.clientWidth + 1) t.classList.add('wrap');
    });
  }
  function smallestFont(root) {
    let min = 99;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.nodeValue.trim()) continue;
      const e = n.parentElement;
      if (!e || seen.has(e)) continue;
      seen.add(e);
      if (e.closest('[hidden], .hide, sup, sub, .mxa-t, .mxa-b')) continue;
      let fs = parseFloat(getComputedStyle(e).fontSize) || 16;
      const svg = e.closest('svg');
      if (svg && svg.viewBox && svg.viewBox.baseVal && svg.viewBox.baseVal.width) fs *= svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
      if (fs < min) min = fs;
    }
    return min === 99 ? 16 : min;
  }

  /* entrance control: play once; a card you come back to is already complete (#43) */
  function arm(el, replay) {
    if (reduce()) return;
    if (el._played && !replay) return;
    el.classList.remove('play', 'done');
    el.classList.add('pre');
    const ctx = el._tg || {};
    if (ctx.story) ctx.story.stop();
    (ctx.anims || []).forEach((a) => { try { a.cancel(); } catch (e) {} });
    ctx.anims = [];
    (ctx.raf || []).forEach((id) => cancelAnimationFrame(id));
    ctx.raf = [];
    if (ctx.scene) { ctx.scene.movers.forEach((m) => moverAt(m, ctx.scene.svg, 0)); ctx.scene.counts.forEach((c) => { c.el._tgeFrom = c.from; countText(c.el, 0); }); }
  }
  function finalState(el) {
    const ctx = el._tg || {};
    el.classList.remove('pre', 'play');
    el.classList.add('done');
    if (ctx.scene) { ctx.scene.movers.forEach((m) => moverAt(m, ctx.scene.svg, 1)); ctx.scene.counts.forEach((c) => countText(c.el, 1)); }
  }
  function play(el, replay) {
    if (!el._mounted) mountShort(el);
    if (el.classList.contains('play')) return;
    if (reduce() || (el._played && !replay)) { finalState(el); return; }
    el._played = true;
    const ctx = el._tg || {};
    el.classList.remove('pre', 'done');
    void el.offsetWidth;
    el.classList.add('play');
    (ctx.play || []).forEach((f) => { try { f(el); } catch (e) {} });
    if (ctx.scene) {
      const t0 = performance.now();
      const jobs = ctx.scene.movers.map((m) => ({ d: m.d, dur: m.dur, f: (v) => moverAt(m, ctx.scene.svg, easeIO(v)) }))
        .concat(ctx.scene.counts.map((c) => { c.el._tgeFrom = c.from; return { d: c.d, dur: 760, f: (v) => countText(c.el, 1 - Math.pow(1 - v, 3)) }; }));
      jobs.forEach((j) => j.f(0));
      if (jobs.length) {
        ctx.raf = ctx.raf || [];
        const tick = (now) => {
          let live = false;
          jobs.forEach((j) => { const v = cl((now - t0 - j.d) / j.dur, 0, 1); j.f(v); if (v < 1) live = true; });
          if (live && el.classList.contains('play')) ctx.raf.push(requestAnimationFrame(tick));
        };
        ctx.raf.push(requestAnimationFrame(tick));
      }
    }
  }
  function readTime(sh) {
    const txt = [sh.title, ...(sh.lines || [])].join(' ') + (sh.v && sh.v.svg ? sh.v.svg.replace(/<[^>]+>/g, ' ') : '');
    return cl(plain(txt).replace(/\s+/g, '').length * 60, 1500, 4000);
  }

  /* ---------------- feed controller ---------------- */
  /**
   * mount(container, opts) -> controller
   * opts: {theme:'auto'|'light'|'dark', textScale, replay:false, autoAdvance:false, example:false,
   *        safeBottom, safeTop, onIndex(i,n,short), onAnswer(ok,info), onSource(src,short,el)->true if handled,
   *        onEnd(), keys:true, pile:true, wrongNote:true}
   */
  function mount(container, opts) {
    opts = Object.assign({ theme: 'auto', textScale: 1, replay: false, autoAdvance: false, keys: true, pile: true, wrongNote: true }, opts || {});
    const root = document.createElement('div');
    root.className = 'tge';
    const feed = document.createElement('div');
    feed.className = 'tge-feed';
    feed.tabIndex = -1;
    root.appendChild(feed);
    container.appendChild(root);
    const C = { el: root, feed, items: [], slots: [], cur: 0, destroyed: false };
    function applyOpts() {
      if (opts.theme === 'light' || opts.theme === 'dark') root.setAttribute('data-theme', opts.theme); else root.removeAttribute('data-theme');
      root.style.setProperty('--tge-scale', String(cl(+opts.textScale || 1, 0.85, 1.25)));
      if (opts.safeBottom != null) root.style.setProperty('--tge-safe-bottom', (+opts.safeBottom || 0) + 'px');
      if (opts.safeTop != null) root.style.setProperty('--tge-safe-top', (+opts.safeTop || 0) + 'px');
    }
    applyOpts();
    const shortCtx = () => ({ example: opts.example, onAnswer: opts.onAnswer, onSource: opts.onSource, wrongNote: opts.wrongNote, next: () => C.next(), onFill: opts.onFill });
    const all = () => Array.from(feed.querySelectorAll(':scope > .short, :scope > .tge-slot, :scope > .tge-group > .short, :scope > .tge-group > .tge-slot'));
    const shortsEls = () => all().filter((e) => e.classList.contains('short'));
    function renumber() {
      shortsEls().forEach((el, i) => { el.dataset.i = i; const n = el.querySelector('.s-no'); if (n) n.textContent = String(i + 1).padStart(2, '0'); });
    }
    let autoT = 0;
    function onEnter(el) {
      if (C.curEl === el && (el.classList.contains('play') || el.classList.contains('done'))) return;
      C.curEl = el;
      const list = all();
      const idx = list.indexOf(el);
      if (idx >= 0) C.cur = idx;
      if (el.classList.contains('short')) {
        play(el, opts.replay);
        const si = shortsEls().indexOf(el);
        if (opts.onIndex) try { opts.onIndex(si, shortsEls().length, el._short); } catch (e) {}
        clearTimeout(autoT);
        if (opts.autoAdvance && el._short && el._short.k !== 'q') autoT = setTimeout(() => { if (!C.paused) C.next(); }, (el._tg.entranceEnd || 1800) + readTime(el._short));
        if (si === shortsEls().length - 1 && opts.onEnd && !C.slots.some((s) => s && s.status === 'run')) try { opts.onEnd(); } catch (e) {}
        // the swipe hint lives on the first card for 5 s
        const h = el.querySelector('.swipe-hint');
        if (h && !h._t) h._t = setTimeout(() => { h.classList.add('off'); h.parentNode && h.parentNode.classList.remove('hinting'); }, 5000);
      }
    }
    const io = new IntersectionObserver((ents) => {
      ents.forEach((en) => {
        const el = en.target;
        if (en.intersectionRatio >= 0.6) onEnter(el);
        else if (en.intersectionRatio < 0.12 && el.classList.contains('short')) { arm(el, opts.replay); closeSheets(el); if (C.curEl === el) C.curEl = null; }
      });
    }, { root: feed, threshold: [0, 0.12, 0.6, 1] });
    // fallback: settle on scroll end (hosts where IO on a scroll root misbehaves)
    let st = 0, raf = 0;
    feed.addEventListener('scroll', () => {
      clearTimeout(st);
      st = setTimeout(() => { const h = feed.clientHeight; const el = all().find((x) => Math.abs(x.offsetTop - feed.scrollTop) < h * 0.4); if (el) onEnter(el); C.kbusy = false; }, 160);
      if (opts.pile && !reduce()) { cancelAnimationFrame(raf); raf = requestAnimationFrame(pile); }
    }, { passive: true });
    // "카드 더미" transition (#44): the leaving card flies up-left and tilts, the next one grows from underneath
    function pile() {
      const h = feed.clientHeight, top = feed.scrollTop;
      if (!h) return;
      all().forEach((el) => {
        const p = (el.offsetTop - top) / h;
        const pl = el.querySelector(':scope > .tge-pile, :scope > .card');
        if (!pl) return;
        if (p <= -1 || p >= 1 || Math.abs(p) < 0.002) { if (pl.style.transform) { pl.style.transform = ''; el.style.zIndex = ''; } return; }
        if (p < 0) { const a = -p; pl.style.transform = `translate(${(-30 * a).toFixed(2)}%, ${(-10 * a).toFixed(2)}%) rotate(${(-14 * a).toFixed(2)}deg)`; el.style.zIndex = 2; }
        else { const a = p; pl.style.transform = `translateY(${(-a * h + a * h * 0.06).toFixed(1)}px) scale(${(1 - 0.14 * a).toFixed(4)})`; el.style.zIndex = 1; }
      });
    }
    const ro = new ResizeObserver(() => { cancelAnimationFrame(C.rf); C.rf = requestAnimationFrame(() => all().forEach((el) => { if (el._mounted) fit(el); })); });
    ro.observe(feed);
    // keyboard + wheel: one gesture = one card
    const step = (d) => {
      const h = feed.clientHeight;
      const max = Math.max(0, Math.round((feed.scrollHeight - h) / h));
      C.kt = cl((C.kbusy ? C.kt : Math.round(feed.scrollTop / h)) + d, 0, max);
      C.kbusy = true;
      feed.scrollTo({ top: C.kt * h, behavior: reduce() ? 'auto' : 'smooth' });
    };
    const onKey = (e) => {
      if (!opts.keys || C.destroyed || !root.isConnected || !root.offsetParent || e.target.closest('input, textarea, select') || root.querySelector('.tge-sheet')) return;
      if (['ArrowDown', 'PageDown'].includes(e.key)) { e.preventDefault(); step(1); }
      else if (['ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); step(-1); }
    };
    document.addEventListener('keydown', onKey);
    let acc = 0, lockUntil = 0, lockStart = 0;
    feed.addEventListener('wheel', (e) => {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const inner = e.target.closest('.z-vis.scroll, .tge-sheet, .qz-ctx');
      if (inner && inner.scrollHeight > inner.clientHeight + 1) { const canDown = inner.scrollTop + inner.clientHeight < inner.scrollHeight - 1, canUp = inner.scrollTop > 0; if ((e.deltaY > 0 && canDown) || (e.deltaY < 0 && canUp)) return; }
      e.preventDefault();
      const now = Date.now();
      if (now < lockUntil) { if (now - lockStart < 1200) lockUntil = Math.max(lockUntil, now + 140); return; }
      acc += e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? feed.clientHeight : 1);
      if (Math.abs(acc) >= 40) { step(Math.sign(acc)); acc = 0; lockStart = now; lockUntil = now + 450; }
    }, { passive: false });
    feed.addEventListener('pointerdown', () => { C.paused = true; clearTimeout(autoT); });
    feed.addEventListener('pointerup', () => { C.paused = false; });

    function makeShort(sh, i) {
      const el = renderShort(sh, i, shortCtx());
      return el;
    }
    function observe(el) { io.observe(el); }
    function addHint() {
      const first = shortsEls()[0];
      if (first && !first.querySelector('.swipe-hint') && shortsEls().length > 1 && !first._hinted) { first._hinted = true; const f = first.querySelector('.z-foot'); if (f) { const h = document.createElement('span'); h.className = 'swipe-hint'; h.textContent = '↑ 넘기면 다음'; f.appendChild(h); f.classList.add('hinting'); } }
    }
    C.render = (deck) => {
      const v = validate(deck).deck;
      all().forEach((el) => io.unobserve(el));
      feed.innerHTML = '';
      C.slots = [];
      C.deck = v;
      v.shorts.forEach((sh, i) => { const el = makeShort(sh, i); feed.appendChild(el); observe(el); });
      addHint();
      feed.scrollTop = 0;
      return C;
    };
    C.append = (shorts, at) => {
      const v = validate(arr(shorts)).deck.shorts;
      const frag = [];
      v.forEach((sh) => { const el = makeShort(sh, 0); frag.push(el); });
      const host = at && at.nodeType === 1 ? at : null;
      frag.forEach((el) => { if (host) host.parentNode.insertBefore(el, host); else feed.appendChild(el); observe(el); });
      renumber(); addHint();
      return frag;
    };
    /* batch slots: placeholders in plan order that fill as batches arrive (any order) */
    C.slots = [];
    C.setSlots = (n, labels) => {
      for (let i = 0; i < n; i++) {
        const g = document.createElement('div');
        g.className = 'tge-group';
        g.style.display = 'contents';
        const s = slotEl('run', labels && labels[i]);
        g.appendChild(s);
        feed.appendChild(g);
        observe(s);
        C.slots[i] = { g, slot: s, status: 'run' };
      }
      return C;
    };
    function slotEl(state, label, msg, onRetry) {
      const s = document.createElement('section');
      s.className = 'tge-slot';
      s.innerHTML = `<div class="tge-pile"><div class="card">${state === 'run' ? '<div class="sk t1"></div><div class="sk t2"></div><div class="sk t3"></div><div class="sk t4"></div><div class="sk t5"></div>' : ''}<div class="slot-msg">${state === 'run' ? `<b>만드는 중이에요</b><span>${esc(label || '이 묶음의 숏폼을 그리고 있어요')}</span>` : `<b>이 묶음을 만들지 못했어요</b><span>${esc(msg || '잠시 뒤 다시 시도해 주세요')}</span>${onRetry ? '<button type="button" class="slot-btn">다시 만들기</button>' : ''}`}</div></div></div>`;
      if (onRetry) s.querySelector('.slot-btn').addEventListener('click', onRetry);
      return s;
    }
    C.fillSlot = (i, shorts) => {
      const S = C.slots[i];
      if (!S) return C.append(shorts);
      io.unobserve(S.slot);
      const keepTop = feed.scrollTop, before = S.slot.offsetTop < keepTop;
      S.slot.remove();
      S.status = 'ok';
      const v = validate(arr(shorts)).deck.shorts;
      v.forEach((sh) => { const el = makeShort(sh, 0); S.g.appendChild(el); observe(el); });
      renumber(); addHint();
      if (before) feed.scrollTop = keepTop + (v.length - 1) * feed.clientHeight; // don't jump under the viewer
      return C;
    };
    C.failSlot = (i, msg, onRetry) => {
      const S = C.slots[i];
      if (!S) return C;
      io.unobserve(S.slot);
      const s = slotEl('fail', '', msg, onRetry ? () => { const r = slotEl('run'); S.slot.replaceWith(r); S.slot = r; S.status = 'run'; observe(r); onRetry(); } : null);
      S.slot.replaceWith(s); S.slot = s; S.status = 'fail'; observe(s);
      return C;
    };
    C.runSlot = (i, label) => { const S = C.slots[i]; if (!S || S.status === 'run') return C; const r = slotEl('run', label); S.slot.replaceWith(r); S.slot = r; S.status = 'run'; observe(r); return C; };
    C.goTo = (i, instant) => { const el = all()[i]; if (el) feed.scrollTo({ top: el.offsetTop, behavior: instant || reduce() ? 'auto' : 'smooth' }); return C; };
    C.next = () => { step(1); return C; };
    C.prev = () => { step(-1); return C; };
    C.count = () => shortsEls().length;
    C.shorts = () => shortsEls().map((e) => e._short);
    C.setOptions = (o) => { Object.assign(opts, o || {}); applyOpts(); all().forEach((el) => { if (el._mounted) fit(el); }); return C; };
    C.refit = () => { all().forEach((el) => { if (el._mounted) fit(el); }); return C; };
    C.destroy = () => { C.destroyed = true; io.disconnect(); ro.disconnect(); clearTimeout(autoT); document.removeEventListener('keydown', onKey); root.remove(); };
    return C;
  }

  /* ---------------- plan view (design pass shown live) ---------------- */
  function streamField(text, key) { const m = String(text).match(new RegExp('"' + key + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)("?)')); return m ? m[1].replace(/\\n/g, ' ').replace(/\\"/g, '"') : ''; }
  function streamConcepts(text) {
    const out = [];
    const k = String(text).indexOf('"concepts"');
    if (k < 0) return out;
    String(text).slice(k).split(/"name"\s*:/).slice(1).forEach((part) => {
      const m = part.match(/^\s*"((?:[^"\\]|\\.)*)"/);
      if (!m) return;
      const end = part.search(/\}\s*,\s*\{|\}\s*\]/);
      const body = end >= 0 ? part.slice(0, end) : part;
      const f = (key) => { const r = body.match(new RegExp('"' + key + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"')); return r ? r[1].replace(/\\"/g, '"').replace(/\\n/g, ' ') : ''; };
      out.push({ name: m[1].replace(/\\"/g, '"'), what: f('what'), visual: f('visual'), hook: f('hook'), keep: f('keep'), confuse: f('confuse'), trap: f('trap'), weight: +((body.match(/"weight"\s*:\s*(\d)/) || [])[1] || 0), done: end >= 0 });
    });
    return out;
  }
  function planView(el) {
    const box = document.createElement('div');
    box.className = 'tge-plan';
    el.appendChild(box);
    let shown = 0;
    function update(x) {
      let p;
      if (typeof x === 'string') {
        const t = x;
        p = { title: streamField(t, 'title'), material: { what: streamField(t, 'what'), who: streamField(t, 'who'), goal: streamField(t, 'goal') }, design: { world: streamField(t, 'world'), style: streamField(t, 'style'), terms: streamField(t, 'terms'), formulas: streamField(t, 'formulas'), examples: streamField(t, 'examples'), dialogue: streamField(t, 'dialogue'), quiz: streamField(t, 'quizStyle') }, concepts: streamConcepts(t), partial: true };
      } else p = x || {};
      const m = p.material || {}, d = p.design || {};
      const rows = [['세계관', d.world], ['도식', d.style], ['용어·공식', [d.terms, d.formulas].filter(Boolean).join(' / ')], ['예시', d.examples], ['대화형', d.dialogue], ['퀴즈', d.quiz]].filter((r) => r[1]);
      const cs = arr(p.concepts);
      box.innerHTML = `${p.title || m.what ? `<div class="pv-card"><div class="pv-k">이 자료는</div>${p.title ? `<div class="pv-title">${esc(p.title)}</div>` : ''}${m.what ? `<p class="pv-t">${esc(m.what)}</p>` : ''}${m.goal ? `<dl><dt>목표</dt><dd>${esc(m.goal)}</dd>${m.who ? `<dt>누가</dt><dd>${esc(m.who)}</dd>` : ''}</dl>` : ''}</div>` : ''}
        ${rows.length ? `<div class="pv-card"><div class="pv-k">이 자료만을 위한 시각 설계</div>${d.world ? `<span class="pv-world">${esc(clampS(d.world, 40))}</span>` : ''}<dl>${rows.filter((r) => r[0] !== '세계관').map((r) => `<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl></div>` : ''}
        ${cs.length ? `<div class="pv-card"><div class="pv-k">개념 ${cs.length}개 · 개념마다 그릴 것</div><ol>${cs.map((c, i) => `<li style="animation-delay:${i >= shown ? 0 : -1}s"><span class="n">${i + 1}</span><b>${esc(c.name)}</b>${c.what ? `<span class="w">${esc(c.what)}</span>` : ''}${c.visual ? `<span class="h">${esc(c.visual)}</span>` : ''}</li>`).join('')}</ol></div>` : ''}
        ${p.partial ? '<div class="pv-t pv-typing" style="color:var(--t-sub,#6B7684);font-size:13px">AI가 자료를 보고 설계하는 중</div>' : ''}`;
      shown = cs.length;
    }
    return { el: box, update, destroy: () => box.remove() };
  }

  /* ---------------- generation pipeline ---------------- */
  const utf8 = (s) => { try { return new TextEncoder().encode(s).length; } catch (e) { return String(s).length * 3; } };
  function scanObjects(text, at) {
    const out = [];
    let depth = 0, start = -1, inStr = false, escp = false;
    for (let i = at + 1; i < text.length; i++) {
      const c = text[i];
      if (inStr) { if (escp) escp = false; else if (c === '\\') escp = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') { inStr = true; continue; }
      if (c === '{') { if (!depth) start = i; depth++; }
      else if (c === '}') { depth--; if (!depth && start >= 0) { try { out.push(JSON.parse(text.slice(start, i + 1))); } catch (e) {} start = -1; } }
      else if (c === ']' && !depth) break;
    }
    return out;
  }
  function salvageArray(text, key) { if (!text) return []; const k = text.indexOf('"' + key + '"'); if (k < 0) return []; const at = text.indexOf('[', k); return at < 0 ? [] : scanObjects(text, at); }
  /* 12/10 owner: "첫 쇼츠는 진짜 순식간에 만들 수 있어야". A page's answer is read while it is still being written:
     partialJSON(text) → { keys: every top-level pair that is already complete, at: the key whose array is being
     written (or null), items: the finished elements of that array, done: the object was closed }.
     The text is scanned from the start each time (a page's answer is a few KB), so it keeps no state. */
  function partialJSON(text) {
    const s = String(text || ''), n = s.length, out = { keys: {}, at: null, items: [], done: false };
    let i = s.indexOf('{');
    if (i < 0) return out;
    i++;
    const ws = () => { while (i < n && /\s/.test(s[i])) i++; };
    const val = (j) => {   /* end (exclusive) of the complete JSON value that starts at j, or -1 */
      if (j >= n) return -1;
      const c = s[j];
      if (c === '"') { for (let k = j + 1; k < n; k++) { const d = s[k]; if (d === '\\') { k++; continue; } if (d === '"') return k + 1; } return -1; }
      if (c === '{' || c === '[') {
        let depth = 0, inS = false;
        for (let k = j; k < n; k++) {
          const d = s[k];
          if (inS) { if (d === '\\') k++; else if (d === '"') inS = false; continue; }
          if (d === '"') inS = true; else if (d === '{' || d === '[') depth++; else if (d === '}' || d === ']') { depth--; if (!depth) return k + 1; }
        }
        return -1;
      }
      let k = j; while (k < n && !/[,}\]\s]/.test(s[k])) k++;
      return k < n && k > j ? k : -1;   /* a number or a word is complete once something follows it */
    };
    for (let guard = 0; guard < 200; guard++) {
      ws(); if (i >= n) break;
      if (s[i] === '}') { out.done = true; break; }
      if (s[i] === ',') { i++; continue; }
      if (s[i] !== '"') break;
      const ke = val(i); if (ke < 0) break;
      let key; try { key = JSON.parse(s.slice(i, ke)); } catch (e) { break; }
      i = ke; ws(); if (i >= n || s[i] !== ':') break;
      i++; ws(); if (i >= n) break;
      const ve = val(i);
      if (ve < 0) {
        if (s[i] === '[') {
          out.at = key;
          let j = i + 1;
          for (let g2 = 0; g2 < 60; g2++) {
            while (j < n && /[\s,]/.test(s[j])) j++;
            if (j >= n || s[j] === ']') break;
            const ee = val(j); if (ee < 0) break;
            try { out.items.push(JSON.parse(s.slice(j, ee))); } catch (e) { break; }
            j = ee;
          }
        }
        break;
      }
      try { out.keys[key] = JSON.parse(s.slice(i, ve)); } catch (e) { break; }
      i = ve;
    }
    return out;
  }
  function parseJSONLoose(t) {
    t = String(t || '').trim();
    try { return JSON.parse(t); } catch (e) {}
    const f = t.match(/```(?:json)?\s*([\s\S]*?)```/); if (f) { try { return JSON.parse(f[1]); } catch (e) {} }
    const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) {} }
    throw { code: 'invalid_json', text: t };
  }
  /* owner 12/7: every engine call asks for Haiku (cost + no timeouts); modelTier stays in the options as the fallback for hosts that only take a tier */
  const MODEL = 'claude-haiku-5-5';
  const PLAN_SPLIT = 5, PLAN_SPLIT_MODEL = 'claude-sonnet-5-5'; /* owner 12/9: Sonnet 설계자 5명이 쪽을 나눠 동시에 (처음엔 3명) */
  /* owner 12/9 (요금제 1쪽 1크레딧, 4,900원 = 200쪽): 판매용은 가벼운 모드. 자료 한 범위(최대 100쪽)에 설계 1번(Sonnet, Gemini 키가
     있으면 서버가 Gemini로), 숏폼 1편이 약 4쪽을 맡고 제작은 Haiku. ?full=1 이면 예전처럼 쪽마다 1편 + 설계자 5명. */
  const LIGHT = !(typeof location !== 'undefined' && /[?&]full=1\b/.test(location.search || ''));
  const LIGHT_POOL = 16; /* 쪽마다 설계자: 한 번에 16명까지 동시에 */
  /* run fn over items with at most n in flight; results keep item order */
  async function pool(items, n, fn) {
    const out = new Array(items.length); let next = 0;
    async function lane() { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); } }
    await Promise.all(Array.from({ length: Math.max(1, Math.min(n, items.length)) }, lane));
    return out;
  }
  const LIGHT_PER = 4, LIGHT_MODEL = 'claude-haiku-5-5'; /* owner 12/9: "설계도 하이쿠가 다 하자" (default tier, Gemini 안 거침) */
  const PLAN_MODEL = 'claude-opus-5-5'; /* owner 12/9: 설계는 Opus(effort low, 서버가 정함), 제작은 Haiku */
  /* owner 12/4 사용 기록: sample() does not report usage, so every call is metered as an estimate (추정):
     tokens ≈ ASCII/4 + other chars×0.8 (the bundle's own estimator), photos ≈ 1,600 tokens each, thinking not counted.
     Price per 1M tokens: Opus 5.5 $4 in / $20 out (Sonnet 5.5 $2 / $10). o.meter {calls,input,output,images,usd} accumulates. */
  const PRICE = { 'claude-opus-5-5': [4, 20], 'claude-sonnet-5-5': [2, 10], 'claude-haiku-5-5': [0.1, 0.5] };
  const estTok = (s) => { let a = 0, b = 0; s = String(s || ''); for (let i = 0; i < s.length; i++) { if (s.charCodeAt(i) < 128) a++; else b++; } return Math.round(a / 4 + b * 0.8); };
  function meterAdd(m, model, prompt, out, nImg, real) {
    if (!m) return;
    if (real && typeof real.usd === 'number') {
      /* Vercel 서버가 돌려준 실제 사용량 (Anthropic 청구 기준). 추정이 아니다 */
      m.calls = (m.calls || 0) + 1; m.input = (m.input || 0) + (real.input || 0) + (real.cacheRead || 0) + (real.cacheWrite || 0); m.output = (m.output || 0) + (real.output || 0); m.images = (m.images || 0) + (nImg || 0);
      m.usd = Math.round(((m.usd || 0) + real.usd) * 1e6) / 1e6;
      m.model = model; m.real = (m.real || 0) + 1;
      return;
    }
    const pin = typeof prompt === 'string' ? prompt : arr(prompt).map((x) => (x && typeof x.content === 'string' ? x.content : '')).join('\n');
    const inp = estTok(pin) + (nImg || 0) * 1600, outp = estTok(out);
    const pr = PRICE[model] || PRICE[MODEL];
    m.calls = (m.calls || 0) + 1; m.input = (m.input || 0) + inp; m.output = (m.output || 0) + outp; m.images = (m.images || 0) + (nImg || 0);
    m.usd = Math.round(((m.usd || 0) + (inp * pr[0] + outp * pr[1]) / 1e6) * 1e6) / 1e6;
    m.model = model; m.est = true;
  }
  /* 12/9 owner: "아티팩트 오른쪽에 별도의 디버그 창" — every Claude call is announced as a window 'st-ai' event
     (start / end / error, with its tag, time, size and estimated cost) for tg-debug.js. Nothing is sent anywhere. */
  let AI_SEQ = 0;
  function aiEv(d) { try { window.dispatchEvent(new CustomEvent('st-ai', { detail: d })); } catch (e) {} }
  async function askJSON(sample, prompt, o) {
    o = Object.assign({ model: MODEL }, o || {});
    const meter = o.meter; delete o.meter;
    const tag = o.tag || ''; delete o.tag;
    const nImg = arr(o.images).length;
    const id = ++AI_SEQ, t0 = Date.now(), mine = { calls: 0, input: 0, output: 0, images: 0, usd: 0 };
    const add = (mdl, out, rl) => { meterAdd(meter, mdl, prompt, out, nImg, rl); meterAdd(mine, mdl, prompt, out, nImg, rl); };
    aiEv({ id, ev: 'start', tag, model: o.model, tier: o.modelTier || '', inBytes: typeof prompt === 'string' ? utf8(prompt) : 0, imgs: nImg, t: t0 });
    const end = (v, mdl) => aiEv({ id, ev: 'end', tag, model: mdl || o.model, ms: Date.now() - t0, usd: mine.usd, inTok: mine.input, outTok: mine.output, real: !!mine.real, out: v });
    let real = null, realModel = '';
    o.onUsage = (u, mdl) => { real = u; realModel = mdl || ''; };
    try {
      if (typeof sample.json === 'function') {
        let v;
        try { v = await sample.json(prompt, o); }
        catch (e) { if (e && (real || (e.code === 'invalid_json' && e.text))) add(realModel || o.model, e.text || '', real); throw e; }
        add(realModel || o.model, JSON.stringify(v), real);
        end(v, realModel);
        return v;
      }
      const r = await sample(prompt, o);
      add(realModel || (r && r.modelApplied) || o.model, r && r.text, real || (r && r.usage));
      const v = parseJSONLoose(r && r.text);
      end(v, realModel || (r && r.modelApplied));
      return v;
    } catch (e) {
      aiEv({ id, ev: 'error', tag, ms: Date.now() - t0, usd: mine.usd, code: e && (e.code || e.name || ''), message: e && e.message ? String(e.message).slice(0, 200) : '', text: e && e.text ? String(e.text).slice(0, 3000) : '' });
      throw e;
    }
  }
  /* the same call, read while it is written: sample(prompt, {onText}) hands over the whole answer so far each time.
     onPartial(text) is called as it grows. The debug window gets the time to the first letter (ttft) and the speed. */
  async function askStream(sample, prompt, o, onPartial) {
    o = Object.assign({ model: MODEL }, o || {});
    const meter = o.meter; delete o.meter;
    const tag = o.tag || ''; delete o.tag;
    const nImg = arr(o.images).length;
    const id = ++AI_SEQ, t0 = Date.now(), mine = { calls: 0, input: 0, output: 0, images: 0, usd: 0 };
    const add = (mdl, out, rl) => { meterAdd(meter, mdl, prompt, out, nImg, rl); meterAdd(mine, mdl, prompt, out, nImg, rl); };
    aiEv({ id, ev: 'start', tag, model: o.model, tier: o.modelTier || '', inBytes: typeof prompt === 'string' ? utf8(prompt) : 0, imgs: nImg, t: t0, stream: true });
    let real = null, realModel = '', last = '', t1 = 0, lastEv = 0;
    o.onUsage = (u, mdl) => { real = u; realModel = mdl || ''; };
    o.onText = (p) => {
      const t = p && typeof p.text === 'string' ? p.text : '';
      if (t.length <= last.length) return;
      last = t;
      const now = Date.now();
      if (!t1) t1 = now;
      if (now - lastEv > 400) { lastEv = now; aiEv({ id, ev: 'text', tag, ms: now - t0, ttft: t1 - t0, chars: t.length, outTok: estTok(t) }); }
      try { onPartial(t); } catch (e) { /* a reader that throws never breaks the call */ }
    };
    try {
      const r = await sample(prompt, o);
      const text = (r && typeof r.text === 'string' && r.text) || last;
      if (text.length > last.length) { last = text; if (!t1) t1 = Date.now(); try { onPartial(text); } catch (e) {} }
      add(realModel || (r && r.modelApplied) || o.model, text, real || (r && r.usage));
      let v;
      try { v = parseJSONLoose(text); }
      catch (e) { throw { code: 'invalid_json', text, truncated: !!(r && r.truncated) }; }
      const ms = Date.now() - t0;
      aiEv({ id, ev: 'end', tag, model: realModel || (r && r.modelApplied) || o.model, ms, ttft: t1 ? t1 - t0 : ms, usd: mine.usd, inTok: mine.input, outTok: mine.output, real: !!mine.real, out: v, stream: true });
      return v;
    } catch (e) {
      /* what was written before the call broke was paid for, and its finished scenes can still be used */
      if (e && typeof e === 'object') { try { if (!e.text && last) e.text = last; } catch (x) { /* frozen */ } }
      if (!mine.calls && last) add(realModel || o.model, last, real);
      aiEv({ id, ev: 'error', tag, ms: Date.now() - t0, ttft: t1 ? t1 - t0 : 0, usd: mine.usd, code: e && (e.code || e.name || ''), message: e && e.message ? String(e.message).slice(0, 200) : '', text: last ? last.slice(0, 3000) : (e && e.text ? String(e.text).slice(0, 3000) : '') });
      throw e;
    }
  }
  function repeatedLines(pages) {
    const count = {}, orig = {};
    let n = 0;
    pages.forEach((p) => {
      const ls = String(p.text || '').split('\n').map((l) => l.trim()).filter(Boolean);
      if (ls.length < 3) return;
      n++;
      const ends = ls.slice(0, 2).concat(ls.slice(-2));
      new Set(ends.map((l) => l.replace(/\d+/g, '#'))).forEach((k) => { count[k] = (count[k] || 0) + 1; });
      ends.forEach((l) => { const k = l.replace(/\d+/g, '#'); (orig[k] = orig[k] || []).push({ l, n: +p.n || 0 }); });
    });
    /* 12/16 (GPT review): lines that differ only in their numbers ("매출액 100만원" · "매출액 250만원" on the top of three
       exercise pages) are content, not a running header. A line is a header only when it is the same on every page, or its
       number moves with the page number (a footer "공급사슬관리 | 23"). */
    const header = (k) => {
      const xs = orig[k] || [];
      if (new Set(xs.map((x) => x.l)).size <= 1) return true;
      const off = new Set(xs.map((x) => { const d = x.l.match(/\d+/g); return d ? +d[d.length - 1] - x.n : NaN; }));
      return off.size === 1 && !off.has(NaN);
    };
    const rep = new Set();
    if (n >= 3) Object.keys(count).forEach((k) => { if (count[k] >= Math.max(3, n * 0.5) && header(k)) rep.add(k); });
    return rep;
  }
  /* a running header can come glued to the page's own first line ("제2장 재무제표, 세금, 현금흐름부채와 자기자본"): cut the
     repeated part off the front of the first lines instead of keeping the whole line */
  const repRx = (k) => new RegExp('^\\s*' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/#/g, '\\d+') + '\\s*(?:[|·:\\-]\\s*)?');
  function pageText(p, rep) {
    rep = rep || new Set();
    const keys = rep.size ? Array.from(rep).filter((k) => k.replace(/[#\s|]/g, '').length >= 6).sort((x, y) => y.length - x.length) : [];
    let seen = 0;
    return String(p.text || '').split('\n').map((l) => {
      const t = l.trim(); if (!t) return l;
      const nl = t.replace(/\d+/g, '#');
      if (rep.has(nl)) return null;
      if (seen++ < 2) for (const k of keys) if (nl.length > k.length + 1 && nl.startsWith(k)) { const cut = t.replace(repRx(k), ''); if (cut && cut.length < t.length) return cut; }
      return l;
    }).filter((l) => l != null).join('\n').replace(/[ \t]{2,}/g, ' ').trim();
  }
  /* material text for pages under a byte budget; prio pages stay whole */
  function material(pages, budgetBytes, rep, prio, sent) {
    prio = prio || []; sent = sent || [];
    const T = {};
    let total = 0, prioTotal = 0;
    pages.forEach((p) => { T[p.n] = pageText(p, rep); total += utf8(T[p.n]); if (prio.includes(p.n)) prioTotal += utf8(T[p.n]); });
    let rP = 1, rO = 1;
    if (total > budgetBytes) { if (prioTotal && prioTotal < budgetBytes * 0.8) rO = (budgetBytes - prioTotal) / Math.max(1, total - prioTotal); else rP = rO = budgetBytes / total; }
    const cut = [];
    const parts = pages.map((p) => {
      const t = T[p.n];
      const fig = sent.includes(p.n);
      const head = `[p.${p.n}]` + (p.ocr ? (p.fig ? ' (그림 쪽: 사진에서 읽은 내용 포함)' : ' (사진을 옮겨 적은 글)') : '') + (!t && fig ? ` (글자 없음: 첨부한 사진 [p.${p.n} 그림] 참고)` : t && fig ? ` (그림이 많은 쪽: 첨부한 사진 [p.${p.n} 그림]에 글보다 많은 내용이 있다)` : !t ? ' (글자 없음)' : '');
      if (!t) return head;
      const r = prio.includes(p.n) ? rP : rO;
      if (r < 1) { cut.push(p.n); const keep = Math.floor(t.length * r); return head + '\n' + t.slice(0, keep) + ' …(생략)'; }
      return head + '\n' + t;
    });
    return { text: parts.join('\n\n'), cut };
  }
  function chunk(list, size) {
    if (!list.length) return [];
    const n = Math.ceil(list.length / size);
    const per = Math.ceil(list.length / n);
    const out = [];
    for (let i = 0; i < list.length; i += per) out.push(list.slice(i, i + per));
    return out;
  }
  function cleanPlan(raw, pageNums, title) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw { code: 'invalid_json' };
    const s = (v, n) => clampS(v, n);
    const m = raw.material || raw;
    const d = raw.design || {};
    const plan = {
      title: s(raw.title, 30) || s(title, 30) || '학습 자료',
      material: { what: s(m.what, 200), who: s(m.who, 140), form: s(m.form, 40), goal: s(m.goal, 160), order: s(m.order, 160), key: s(m.key, 10) },
      hard: arr(raw.hard).slice(0, 5).map((x) => s(x, 90)).filter(Boolean), fun: arr(raw.fun).slice(0, 4).map((x) => s(x, 90)).filter(Boolean),
      design: { world: s(d.world, 140), style: s(d.style, 200), palette: s(d.palette, 120), terms: s(d.terms, 140), formulas: s(d.formulas, 140), examples: s(d.examples, 140), quotes: s(d.quotes, 140), dialogue: s(d.dialogue, 140), quiz: s(d.quiz || d.quizStyle, 140), motion: s(d.motion, 140), tone: s(d.tone, 120) },
      concepts: [],
    };
    const seen = new Set();
    arr(raw.concepts).forEach((c, i) => {
      if (!c || typeof c !== 'object' || !(c.name || c.title)) return;
      let id = String(c.id || 'c' + (i + 1)).replace(/[^\w-]/g, '').slice(0, 8) || 'c' + (i + 1);
      while (seen.has(id)) id += 'x';
      seen.add(id);
      const pages = arr(c.pages).map((p) => parseInt(p, 10)).filter((p) => pageNums.includes(p));
      const w = parseInt(c.weight, 10);
      plan.concepts.push({ id, name: s(c.name || c.title, 22), full: s(c.full, 60), what: s(c.what, 140), def: s(c.def, 160), keep: s(c.keep, 28), confuse: s(c.confuse, 90), trap: s(c.trap, 60), exam: s(c.exam, 60), hook: s(c.hook, 60), hookType: s(c.hookType, 6), answer: s(c.answer, 80), fun: s(c.fun, 70), analogy: s(c.analogy, 100), limit: s(c.limit, 60), how: s(c.how, 160), visual: s(c.visual, 220), motion: s(c.motion, 120), story: c.story && typeof c.story === 'object' ? { who: s(c.story.who, 20), scene: s(c.story.scene, 70), twist: s(c.story.twist, 60), hook: s(c.story.hook, 40) } : (typeof c.story === 'string' ? { scene: s(c.story, 70) } : undefined), weight: w >= 1 && w <= 3 ? w : 2, pages: pages.slice(0, 6), qs: [...new Set(arr(c.qs).map((q) => parseInt(q, 10)).filter((q) => q > 0 && q < 1000))].slice(0, 60), span: s(c.span, 40), count: Math.max(0, Math.min(99, parseInt(c.count, 10) || 0)) });
    });
    plan.concepts = plan.concepts.slice(0, 60);
    /* 12/9 owner: every page is covered. A page with nothing to learn (표지·목차·빈 쪽) comes back in skip with a reason
       and becomes a one-line "넘어가요" card instead of a concept. */
    const covered = new Set(plan.concepts.flatMap((c) => c.pages));
    plan.skip = arr(raw.skip).map((x) => ({ p: parseInt(x && (x.p || x.page || x), 10), why: s(x && (x.why || x.reason), 24) || '배울 내용이 없는 쪽' }))
      .filter((x) => pageNums.includes(x.p) && !covered.has(x.p));
    if (!plan.concepts.length && !plan.skip.length) throw { code: 'empty_plan' };
    return plan;
  }
  function salvagePlan(text) {
    const concepts = salvageArray(text, 'concepts');
    if (!concepts.length) return null;
    const head = text.slice(0, text.indexOf('"concepts"'));
    const f = (k) => streamField(head, k);
    return { title: f('title'), material: { what: f('what'), who: f('who'), goal: f('goal') }, design: { world: f('world'), style: f('style'), terms: f('terms'), formulas: f('formulas'), examples: f('examples'), dialogue: f('dialogue'), quiz: f('quizStyle') }, concepts };
  }
  function assignPages(plan, pages) {
    const nums = pages.map((p) => p.n);
    const norm = {};
    pages.forEach((p) => { norm[p.n] = normK(p.text || ''); });
    plan.concepts.forEach((c, i) => {
      if (c.pages.length) return;
      const key = normK(c.name);
      const hit = key.length >= 2 ? nums.filter((n) => norm[n].includes(key)) : [];
      if (hit.length) { c.pages = hit.slice(0, 4); return; }
      const prev = plan.concepts.slice(0, i).reverse().find((x) => x.pages.length), next = plan.concepts.slice(i + 1).find((x) => x.pages.length);
      let lo = prev ? Math.max(...prev.pages) : nums[0], hi = next ? Math.min(...next.pages) : nums[nums.length - 1];
      if (hi < lo) [lo, hi] = [hi, lo];
      c.pages = nums.filter((n) => n >= lo && n <= Math.min(hi, lo + 3));
      c.guessed = true;
    });
  }
  function repairShorts(shorts, concepts, plan) {
    const used = new Set(shorts.flatMap((sh) => sh.c));
    let last = null;
    const known = new Set(plan.concepts.map((c) => c.id));
    shorts.forEach((sh) => {
      sh.c = sh.c.filter((c) => known.has(c));
      if (!sh.c.length) {
        if (sh.k === 'q') { if (last) sh.c = last.slice(); }
        else {
          const hay = normK([sh.title, sh.lines.join(' ')].join(' '));
          let c = concepts.find((x) => normK(x.name).length >= 2 && hay.includes(normK(x.name)));
          if (!c) c = concepts.find((x) => !used.has(x.id));
          if (c) { sh.c = [c.id]; used.add(c.id); } else if (last) sh.c = last.slice();
        }
      }
      if (sh.k !== 'q' && sh.c.length) last = sh.c;
      if (sh.think.length < 2) {
        const pc = concepts.find((x) => sh.c.includes(x.id));
        if (pc) sh.think = [sh.think[0] || pc.what + (pc.confuse ? ' · 헷갈림: ' + pc.confuse : ''), sh.think[1] || [pc.how, pc.visual].filter(Boolean).join(' → ')].filter(Boolean).map((x) => clampS(x, 110));
      }
      if (!sh.src && sh.k !== 'q') { const pc = concepts.find((x) => sh.c.includes(x.id)); if (pc && pc.pages.length) sh.src = { p: pc.pages[0], q: '' }; }
    });
  }
  /* the wrap-up the engine builds locally from the plan: cheat sheet(s) + coverage checklist */
  function buildRecap(plan, shorts) {
    const cs = plan.concepts;
    const count = {};
    shorts.forEach((sh) => sh.c.forEach((c) => { if (sh.k !== 'q') count[c] = (count[c] || 0) + 1; }));
    const out = [];
    const per = cs.length > 7 ? Math.ceil(cs.length / Math.ceil(cs.length / 7)) : 7;
    for (let i = 0; i < cs.length; i += per) {
      const part = cs.slice(i, i + per);
      out.push({ k: 'r', c: [], title: cs.length > per ? `한 장 정리 ${i / per + 1}` : '한 장 정리', lines: [], v: { type: 'recap', rows: part.map((c) => ({ n: c.name, k: c.keep || c.what || '', d: c.def || (c.keep ? c.what : ''), p: (c.pages || [])[0] || 0, w: c.weight || 2, trap: c.trap || '' })) }, think: [], tag: '' });
    }
    out.push({ k: 'r', c: [], title: '빠짐없이 봤어요', lines: [], v: { type: 'cover', items: cs.map((c) => ({ id: c.id, l: c.name, d: c.pages.length ? 'p.' + c.pages.join(', ') : '', n: count[c.id] || 0, ok: !!count[c.id] })) }, think: [] });
    return validate(out).deck.shorts;
  }

  /**
   * generate({pages:[{n,text,imageBlob?}], title, sample?, controller?, onPlan(plan,{partial,text}),
   *           onShorts(shorts,{batch,total,recap}), onProgress({phase,label,done,total,batches}), signal,
   *           batchSize=5, pool=2, fresh=false})
   * -> job: thenable (resolves {deck, missing, report}); job.retry(i); job.fill(); job.cancel(); job.state
   */
  function generate(o) {
    o = o || {};
    const P = window.PROMPTS1203;
    const ctl = new AbortController();
    if (o.signal) { if (o.signal.aborted) ctl.abort(); else o.signal.addEventListener('abort', () => ctl.abort(), { once: true }); }
    const job = { state: { phase: 'start', plan: null, batches: [], missing: [], notes: [] }, cancel: () => ctl.abort() };
    const S = job.state;
    const progress = (phase, label, extra) => { S.phase = phase; S.label = label; if (o.onProgress) try { o.onProgress(Object.assign({ phase, label, batches: S.batches.map((b) => ({ i: b.i, status: b.status, n: b.shorts.length, names: b.concepts.map((c) => c.name) })) }, extra || {})); } catch (e) {} };
    const C = o.controller || null;
    let sample = o.sample;
    const promise = (async () => {
      if (!sample && window.claude && window.claude.use) { try { sample = await window.claude.use('sample'); } catch (e) { sample = null; } }
      if (!sample) throw { code: 'unavailable', message: 'Claude에 연결할 수 없어요' };
      if (!P) throw { code: 'no_prompts', message: 'prompts1203.js가 없어요' };
      const pages = arr(o.pages).filter((p) => p && p.n > 0).map((p) => ({ n: p.n | 0, text: String(p.text || ''), imageBlob: p.imageBlob || null, chars: String(p.text || '').replace(/\s/g, '').length })).sort((a, b) => a.n - b.n);
      if (!pages.length) throw { code: 'no_text', message: '읽을 쪽이 없어요' };
      let lim = null;
      try { lim = sample.limits ? await sample.limits() : null; } catch (e) { lim = null; }
      const maxImg = lim && lim.images ? Math.max(1, lim.images.maxCount || 5) : 0;
      const maxBytes = (lim && lim.maxPromptBytes) || 262144;
      // scanned / handwritten pages (no text layer) go as photos; too many → transcribe them first
      let scans = pages.filter((p) => p.chars < 40 && p.imageBlob);
      if (maxImg && scans.length > maxImg) {
        for (let i = 0; i < scans.length; i += maxImg) {
          if (ctl.signal.aborted) throw { code: 'cancelled' };
          const grp = scans.slice(i, i + maxImg);
          progress('ocr', `손글씨·스캔 쪽 읽는 중 ${Math.floor(i / maxImg) + 1}/${Math.ceil(scans.length / maxImg)}`);
          let res;
          try { res = await askJSON(sample, P.transcribe({ pages: grp.map((p) => p.n) }), { signal: ctl.signal, model: MODEL, modelTier: 'default', images: grp.map((p) => p.imageBlob) }); }
          catch (e) { if (e && e.code === 'invalid_json' && e.text) res = { pages: salvageArray(e.text, 'pages') }; else if (e && e.code === 'cancelled') throw e; else res = { pages: [] }; }
          arr(res && res.pages).forEach((it) => { const pg = grp.find((p) => p.n === parseInt(it && it.p, 10)); if (pg && it.text) { pg.text = String(it.text).slice(0, 9000); pg.chars = pg.text.replace(/\s/g, '').length; pg.ocr = true; } });
        }
        scans = scans.filter((p) => !p.ocr);
      }
      const imgPages = maxImg ? scans.slice(0, maxImg) : [];
      const skipped = scans.filter((p) => !imgPages.includes(p)).map((p) => p.n);
      if (!pages.some((p) => p.chars >= 1) && !imgPages.length) throw { code: 'no_text', message: '이 범위에서 읽을 수 있는 글자가 없어요' };
      const rep = repeatedLines(pages);
      S.rep = rep;
      // PASS 1: read & think + bespoke design (complex tier, streamed)
      progress('plan', 'AI가 자료 전체를 읽고, 이 자료만을 위한 시각 자료를 설계하는 중');
      const args = { title: o.title || '', pageFrom: pages[0].n, pageTo: pages[pages.length - 1].n, material: '', imagePages: imgPages.map((p) => p.n), skipped, trimmed: false };
      const fixed = utf8(P.plan(Object.assign({}, args, { trimmed: true })));
      const mat = material(pages, Math.max(30000, maxBytes - fixed - 12000), rep, [], args.imagePages);
      args.material = mat.text; args.trimmed = mat.cut.length > 0;
      if (mat.cut.length) S.notes.push(`p.${mat.cut.join(', ')}는 글이 길어서 끝부분을 줄였어요`);
      if (skipped.length) S.notes.push(`p.${skipped.join(', ')}는 사진을 보내지 못해 다루지 않았어요`);
      S.planPrompt = P.plan(args);
      const planOpts = { signal: ctl.signal, model: PLAN_MODEL, modelTier: o.planTier || 'complex', onText: ({ text }) => { S.planText = text; if (o.onPlan) try { o.onPlan(null, { partial: true, text }); } catch (e) {} } };
      if (o.fresh) planOpts.cache = false;
      if (imgPages.length) planOpts.images = imgPages.map((p) => p.imageBlob);
      let raw;
      try { raw = await askJSON(sample, S.planPrompt, planOpts); }
      catch (e) {
        const part = e && e.code === 'invalid_json' && e.text ? salvagePlan(e.text) : null;
        if (!part) throw e;
        raw = part;
        S.notes.push('설계가 길어서 중간에 끊겼어요. 받은 개념까지만 만들어요');
      }
      const plan = cleanPlan(raw, pages.map((p) => p.n), o.title);
      assignPages(plan, pages);
      plan.notes = S.notes.slice();
      S.plan = plan;
      if (o.onPlan) try { o.onPlan(plan, { partial: false }); } catch (e) {}
      // PASS 2: batches of shorts, written against the design brief
      const groups = chunk(plan.concepts, cl(o.batchSize || 5, 3, 6));
      S.batches = groups.map((cs, i) => ({ i, concepts: cs, status: 'wait', shorts: [], err: null, missing: [] }));
      if (C) C.setSlots(S.batches.length, S.batches.map((b) => b.concepts.map((c) => c.name).join(' · ')));
      progress('batch', '개념마다 맞춤 숏폼을 그리는 중', { done: 0, total: S.batches.length });
      const runBatch = async (bt, fresh) => {
        bt.status = 'run'; bt.err = null;
        if (C) C.runSlot(bt.i, bt.concepts.map((c) => c.name).join(' · '));
        progress('batch', `숏폼 묶음 ${bt.i + 1}/${S.batches.length} 그리는 중`, { done: S.batches.filter((b) => b.status === 'ok').length, total: S.batches.length });
        try {
          const r = await callBatch(bt.concepts, fresh);
          bt.shorts = r.shorts; bt.missing = r.missing; bt.status = 'ok'; bt.report = r.report;
          if (C) C.fillSlot(bt.i, bt.shorts);
          if (o.onShorts) try { o.onShorts(bt.shorts, { batch: bt.i, total: S.batches.length }); } catch (e) {}
        } catch (e) {
          bt.status = 'fail';
          bt.err = e && e.code === 'cancelled' ? '취소했어요' : errText(e);
          if (e && e.code === 'cancelled') { if (C) C.failSlot(bt.i, bt.err, null); throw e; }
          if (C) C.failSlot(bt.i, bt.err, () => job.retry(bt.i));
          if (e && (e.code === 'rate_limited' || PERMANENT.has(e.code))) S.stop = true;
        }
        progress('batch', '개념마다 맞춤 숏폼을 그리는 중', { done: S.batches.filter((b) => b.status === 'ok').length, total: S.batches.length });
      };
      const callBatch = async (concepts, fresh) => {
        const first = plan.concepts.indexOf(concepts[0]);
        const pnums = [...new Set(concepts.flatMap((c) => c.pages))].sort((a, b) => a - b);
        const usePages = (pnums.length ? pages.filter((p) => pnums.includes(p.n)) : pages);
        const bImgs = maxImg ? usePages.filter((p) => p.chars < 40 && p.imageBlob && !p.ocr).slice(0, maxImg) : [];
        const prev = S.batches.flatMap((b) => b.shorts).slice(-3).map((sh) => sh.title);
        const bargs = { plan, concepts, source: '', ocrPages: usePages.filter((p) => p.ocr).map((p) => p.n), imagePages: bImgs.map((p) => p.n), isFirst: first === 0, isLast: plan.concepts.indexOf(concepts[concepts.length - 1]) === plan.concepts.length - 1, prevTitles: prev };
        const fixedB = utf8(P.batch(bargs));
        const m2 = material(usePages, Math.min(110000, Math.max(20000, maxBytes - fixedB - 12000)), rep, concepts.map((c) => c.pages[0]).filter(Boolean), bargs.imagePages);
        bargs.source = m2.text.trim() || '(근거 자료 없음: 설계만 사용)';
        const prompt = P.batch(bargs);
        S.batchPrompt = S.batchPrompt || prompt;
        const bo = { signal: ctl.signal, model: MODEL, modelTier: o.batchTier || 'default' };
        if (fresh || o.fresh) bo.cache = false;
        if (bImgs.length) bo.images = bImgs.map((p) => p.imageBlob);
        let res;
        try { res = await askJSON(sample, prompt, bo); }
        catch (e) { if (e && e.code === 'invalid_json' && e.text) { const got = salvageArray(e.text, 'shorts'); if (got.length) res = { shorts: got, partial: true }; else throw e; } else throw e; }
        const list = Array.isArray(res) ? res : res && Array.isArray(res.shorts) ? res.shorts : [];
        const { deck, report } = validate(list);
        if (!deck.shorts.length) throw { code: 'invalid_json', message: '숏폼을 읽지 못했어요' };
        repairShorts(deck.shorts, concepts, plan);
        if (report.fallback || report.dropped || report.notes.length) console.info('[tge validator]', report);
        const have = new Set(deck.shorts.flatMap((sh) => sh.c));
        return { shorts: deck.shorts, report, missing: concepts.filter((c) => !have.has(c.id)) };
      };
      job._run = runBatch; job._call = callBatch;
      // pool: the first batch alone first, so the feed can open as soon as possible
      let next = 0;
      const worker = async () => { while (next < S.batches.length) { if (ctl.signal.aborted || S.stop) return; const bt = S.batches[next++]; await runBatch(bt); } };
      await runBatch(S.batches[next++]);
      await Promise.all(Array.from({ length: Math.min(o.pool || 2, Math.max(0, S.batches.length - 1)) }, worker));
      S.batches.forEach((b) => { if (b.status === 'wait') { b.status = 'fail'; b.err = '요청을 멈췄어요. 잠시 뒤 다시 시도해 주세요'; if (C) C.failSlot(b.i, b.err, () => job.retry(b.i)); } });
      return finish();
    })();
    function finish() {
      const S2 = job.state;
      const shorts = S2.batches.flatMap((b) => b.shorts);
      S2.missing = S2.plan.concepts.filter((c) => !shorts.some((sh) => sh.c.includes(c.id)));
      const recap = buildRecap(S2.plan, shorts);
      if (C) { if (S2.recapEls) S2.recapEls.forEach((e) => e.remove()); S2.recapEls = C.append(recap); }
      if (o.onShorts) try { o.onShorts(recap, { recap: true }); } catch (e) {}
      S2.deck = { v: 2, engine: VERSION, title: S2.plan.title, plan: S2.plan, shorts: shorts.concat(recap) };
      progress('done', S2.missing.length ? `빠진 개념 ${S2.missing.length}개` : '다 만들었어요', { done: S2.batches.filter((b) => b.status === 'ok').length, total: S2.batches.length });
      return { deck: S2.deck, missing: S2.missing, notes: S2.notes };
    }
    job.retry = async (i) => {
      const bt = S.batches[i];
      if (!bt || bt.status === 'run' || !job._run) return;
      S.stop = false;
      await job._run(bt, true);
      return finish();
    };
    job.fill = async () => {
      if (!S.missing.length || !job._call) return;
      const miss = S.missing.slice();
      progress('batch', `빠진 개념 ${miss.length}개를 만드는 중`);
      const r = await job._call(miss, true);
      const bt = { i: S.batches.length, concepts: miss, status: 'ok', shorts: r.shorts, missing: r.missing };
      S.batches.push(bt);
      if (C) { const at = S.recapEls && S.recapEls[0]; C.append(r.shorts, at); }
      if (o.onShorts) try { o.onShorts(r.shorts, { batch: bt.i, total: S.batches.length, fill: true }); } catch (e) {}
      return finish();
    };
    job.promise = promise;
    job.then = (a, b) => promise.then(a, b);
    job.catch = (b) => promise.catch(b);
    promise.catch(() => {});
    return job;
  }
  const PERMANENT = new Set(['unavailable', 'not_granted', 'unsupported', 'images_unavailable']);
  const ERR = { not_granted: 'Claude 사용을 허락하지 않아서 만들 수 없어요', rate_limited: '요청이 많아요. 잠시 뒤 다시 시도해 주세요', prompt_too_large: '자료가 너무 길어요. 범위를 줄여 주세요', invalid_json: 'AI 답을 읽지 못했어요. 다시 시도해 주세요', cancelled: '취소했어요', unavailable: 'Claude에 연결할 수 없어요', image_rejected: '쪽 사진을 보내지 못했어요', images_unavailable: '이 화면에서는 사진을 보낼 수 없어요', empty_plan: '자료에서 개념을 찾지 못했어요', no_text: '읽을 수 있는 글자가 없어요', session_expired: 'Claude 로그인이 풀렸어요. 다시 로그인한 뒤 눌러 주세요', sampling_disabled: '이 화면에서는 Claude를 쓸 수 없어요', not_declared: '이 화면에서는 Claude를 쓸 수 없어요', capability_disabled: '이 화면에서는 Claude를 쓸 수 없어요', capability_removed: '이 화면에서는 Claude를 쓸 수 없어요' };
  function errText(e) { return (e && ERR[e.code]) || (e && e.message && /[가-힣]/.test(e.message) ? e.message : '만들지 못했어요. 다시 시도해 주세요'); }

  /* ---------------- split passes (for apps that run their own queue) ----------------
   * planPass({pages, title, sample?, signal, onPlan(plan|null, {partial,text}), planTier, fresh})
   *   -> {plan, ctx}   (ctx is opaque; pass it to batchPass)
   * batchPass({ctx, plan, concepts, sample?, signal, batchTier, fresh, prevTitles})
   *   -> {shorts, missing, report}
   * Same prompts, validation, sanitizing and repair as generate(); no controller involved. */
  async function getSample(s) {
    if (s) return s;
    if (window.claude && window.claude.use) { try { s = await window.claude.use('sample'); } catch (e) { s = null; } }
    if (!s) throw { code: 'unavailable', message: 'Claude에 연결할 수 없어요' };
    return s;
  }
  function normPages(list) {
    return arr(list).filter((p) => p && p.n > 0).map((p) => ({ n: p.n | 0, text: String(p.text || ''), imageBlob: p.imageBlob || null, fig: !!(p.fig && p.imageBlob), chars: String(p.text || '').replace(/\s/g, '').length })).sort((a, b) => a.n - b.n);
  }
  function lightCount(nPages) {
    const n = Math.max(1, Math.round(nPages / LIGHT_PER));
    return { per: LIGHT_PER, n, max: Math.min(50, Math.ceil(n * 1.3) + 1) };
  }
  /* contiguous ranges of about equal text, each at least 3 pages; short materials stay whole */
  function splitPages(pages, n) {
    const total = pages.reduce((t, p) => t + Math.max(p.chars, p.imageBlob ? 600 : 0), 0);
    n = Math.max(1, Math.min(n | 0, Math.floor(pages.length / 2), Math.floor(total / 1200)));
    if (n <= 1) return [pages];
    const out = []; let cur = [], acc = 0, goal = total / n;
    pages.forEach((p, i) => {
      cur.push(p); acc += Math.max(p.chars, p.imageBlob ? 600 : 0);
      const left = pages.length - i - 1, need = (n - out.length - 1) * 2;
      if (out.length < n - 1 && cur.length >= 2 && (acc >= goal * (out.length + 1) || left <= need) && left >= need) { out.push(cur); cur = []; }
    });
    if (cur.length) { if (cur.length < 2 && out.length) out[out.length - 1] = out[out.length - 1].concat(cur); else out.push(cur); }
    return out;
  }
  /* join part plans in page order: first part's title·material·design, every part's concepts (ids made unique, a concept
     two neighbours both wrote at their border kept once with both pages) */
  function joinPlans(list, title) {
    const p0 = list[0];
    const plan = { title: p0.title || clampS(title, 30) || '학습 자료', material: p0.material, design: p0.design,
      hard: [...new Set(list.flatMap((x) => x.hard))].slice(0, 5), fun: [...new Set(list.flatMap((x) => x.fun))].slice(0, 4), concepts: [] };
    const byName = {}, seen = new Set();
    list.forEach((x, k) => x.concepts.forEach((c) => {
      const key = normK(c.name);
      const prev = key && byName[key];
      if (prev && prev.k !== k) { prev.c.pages = [...new Set(prev.c.pages.concat(c.pages))].sort((a, b) => a - b).slice(0, 6); prev.c.weight = Math.max(prev.c.weight, c.weight); prev.c.qs = [...new Set(prev.c.qs.concat(c.qs))]; return; }
      let id = 'p' + (k + 1) + String(c.id).slice(0, 5);
      while (seen.has(id)) id += 'x';
      seen.add(id);
      const cc = Object.assign({}, c, { id });
      plan.concepts.push(cc);
      if (key) byName[key] = { c: cc, k };
    }));
    plan.concepts = plan.concepts.slice(0, 200);
    const cov = new Set(plan.concepts.flatMap((c) => c.pages));
    plan.skip = list.flatMap((x) => x.skip || []).filter((x) => !cov.has(x.p));
    return plan;
  }
  async function planPass(o) {
    o = o || {};
    const P = window.PROMPTS1203;
    if (!P) throw { code: 'no_prompts', message: 'prompts1203.js가 없어요' };
    const sample = await getSample(o.sample);
    const pages = normPages(o.pages);
    if (!pages.length) throw { code: 'no_text', message: '읽을 쪽이 없어요' };
    let lim = null;
    try { lim = sample.limits ? await sample.limits() : null; } catch (e) { lim = null; }
    const maxImg = lim && lim.images ? Math.max(1, lim.images.maxCount || 5) : 0;
    const maxBytes = (lim && lim.maxPromptBytes) || 262144;
    const notes = [];
    const meter = { calls: 0, input: 0, output: 0, images: 0, usd: 0 };
    /* pages that go as photos: scans (no text layer) and figure pages (diagram / photo / table drawn as an image, little text).
       Same path as scans: up to maxImg photos ride with the plan; more than that → each page is read into text first
       (figure pages keep their own text and get the photo's labels, tables and captions added). */
    let scans = pages.filter((p) => p.imageBlob && (p.chars < 40 || p.fig));
    /* 12/18 owner ("첫 쇼츠가 왜 2분 넘게?"): with photos allowed, a deck with many figure pages read every one of them here,
       one call after another, before the first short. A figure page already has its own text, and its writer reads the
       picture itself (figText), so only true scans (no text layer) are read up front when they do not all fit. */
    if (maxImg && scans.length > maxImg) scans = scans.filter((p) => p.chars < 40).concat(scans.filter((p) => p.chars >= 40).slice(0, Math.max(0, maxImg - scans.filter((p) => p.chars < 40).length)));
    if (maxImg && scans.length > maxImg) {
      for (let i = 0; i < scans.length; i += maxImg) {
        if (o.signal && o.signal.aborted) throw { code: 'cancelled' };
        const grp = scans.slice(i, i + maxImg);
        if (o.onStatus) try { o.onStatus(`손글씨·스캔 쪽 읽는 중 ${Math.floor(i / maxImg) + 1}/${Math.ceil(scans.length / maxImg)}`); } catch (e) {}
        let res;
        try { res = await askJSON(sample, P.transcribe({ pages: grp.map((p) => p.n), figs: grp.filter((p) => p.fig).map((p) => p.n) }), { signal: o.signal, model: MODEL, modelTier: 'default', images: grp.map((p) => p.imageBlob), meter, tag: '사진 읽기 p.' + grp.map((p) => p.n).join(',') }); }
        catch (e) { if (e && e.code === 'invalid_json' && e.text) res = { pages: salvageArray(e.text, 'pages') }; else if (e && e.code === 'cancelled') throw e; else res = { pages: [] }; }
        arr(res && res.pages).forEach((it) => { const pg = grp.find((p) => p.n === parseInt(it && it.p, 10)); if (pg && it.text) { const got = String(it.text).slice(0, 9000); pg.text = pg.fig && pg.text.trim() ? (pg.text.trim() + '\n[사진에서 읽은 내용]\n' + got).slice(0, 12000) : got; pg.chars = pg.text.replace(/\s/g, '').length; pg.ocr = true; } });
      }
      scans = scans.filter((p) => !p.ocr);
    }
    if (!o.prepPage && !pages.some((p) => p.chars >= 1) && !scans.length) throw { code: 'no_text', message: '이 범위에서 읽을 수 있는 글자가 없어요' };
    const rep = repeatedLines(pages);
    const ctxOut = { sample, pages, rep, maxImg, maxBytes };
    /* one designer reads a range of pages and returns a cleaned plan for it */
    async function designOne(sub, part, model, onText) {
      const subScans = o.prepPage ? sub.filter((p) => p.imageBlob && (p.chars < 40 || p.fig) && !p.ocr) : scans.filter((p) => sub.includes(p)); /* prepPage: each page's photo is made in its own lane */
      const imgPages = maxImg ? subScans.slice(0, maxImg) : [];
      const skipped = subScans.filter((p) => !imgPages.includes(p) && p.chars < 40).map((p) => p.n);
      const args = { title: o.title || '', pageFrom: sub[0].n, pageTo: sub[sub.length - 1].n, material: '', imagePages: imgPages.map((p) => p.n), figPages: imgPages.filter((p) => p.fig).map((p) => p.n), figRead: sub.filter((p) => p.fig && !imgPages.includes(p)).map((p) => p.n), skipped, trimmed: false, part, light: LIGHT ? (sub.length === 1 ? { per: 1, n: 1, max: 2 } : lightCount(sub.length)) : null };
      const fixed = utf8(P.plan(Object.assign({}, args, { trimmed: true })));
      const mat = material(sub, Math.max(30000, maxBytes - fixed - 12000), rep, [], args.imagePages);
      args.material = mat.text; args.trimmed = mat.cut.length > 0;
      const nts = [];
      if (mat.cut.length) nts.push(`p.${mat.cut.join(', ')}는 글이 길어서 끝부분을 줄였어요`);
      if (skipped.length) nts.push(`p.${skipped.join(', ')}는 사진을 보내지 못해 다루지 않았어요`);
      const po = { meter, signal: o.signal, model, modelTier: o.planTier || (LIGHT ? 'default' : 'complex'), onText, tag: '설계 p.' + sub[0].n + (sub.length > 1 ? '–' + sub[sub.length - 1].n : '') };
      if (o.fresh) po.cache = false;
      if (imgPages.length) po.images = imgPages.map((p) => p.imageBlob);
      let raw;
      try { raw = await askJSON(sample, P.plan(args), po); }
      catch (e) {
        const got = e && e.code === 'invalid_json' && e.text ? salvagePlan(e.text) : null;
        if (!got) throw e;
        raw = got;
        nts.push('설계가 길어서 중간에 끊겼어요. 받은 개념까지만 만들어요');
      }
      const pl = cleanPlan(raw, sub.map((p) => p.n), o.title);
      return { plan: pl, notes: nts };
    }
    /* 12/9 owner: "자료 읽기, 개념 찾기가 너무 오래 걸린다. 소넷 에이전트 3명이 동시에". A long material is cut into up to
       PLAN_SPLIT contiguous page ranges of about equal text; each range gets its own designer (PLAN_SPLIT_MODEL) and they run
       at the same time. Each writes only its own range's concepts; the plans are joined in page order. */
    /* 12/9 owner 2차: "하이쿠로 에이전트 쪽마다 붙여 보자" — 쪽 하나에 설계자 한 명 (동시에 LIGHT_POOL명씩 돌려 요청 수 제한을 피한다).
       같은 개념이 이웃 쪽에 이어지면 joinPlans가 이름으로 합쳐 두 쪽을 함께 적는다. */
    const parts = o.split === false || pages.length === 1 ? [pages] : LIGHT && !o.split ? pages.map((p) => [p]) : splitPages(pages, o.split || PLAN_SPLIT);
    let plan;
    if (parts.length === 1) {
      const one = await designOne(pages, null, (typeof window !== 'undefined' && window.TG_TEST && window.TG_TEST.planModel) || (LIGHT ? LIGHT_MODEL : PLAN_MODEL), ({ text }) => { if (o.onPlan) try { o.onPlan(null, { partial: true, text }); } catch (e) {} });
      plan = one.plan; notes.push(...one.notes);
    } else {
      const texts = parts.map(() => '');
      const emit = () => { if (o.onPlan) try { o.onPlan(null, { partial: true, text: texts.join('\n'), parts: texts.length }); } catch (e) {} };
      const all = { from: pages[0].n, to: pages[pages.length - 1].n };
      let doneN = 0, t0p = Date.now();
      const tick = () => { doneN++; if (o.onStatus) try { o.onStatus(`쪽별 설계 ${doneN}/${parts.length} 끝 · ${Math.round((Date.now() - t0p) / 1000)}초`); } catch (e) {} };
      /* 12/9 owner 3차: "pdf 첫 페이지부터 순서대로" — o.prepPage(page) runs in the page's own lane (its figure check), and
         o.onPart hands each page's plan out the moment it is ready, so the first short starts before the last page is designed */
      const got = await pool(parts, LIGHT ? LIGHT_POOL : parts.length, (sub, i) => (o.prepPage ? Promise.all(sub.map((p) => Promise.resolve().then(() => o.prepPage(p)).catch(() => {}))) : Promise.resolve())
        .then(() => { if (o.signal && o.signal.aborted) throw { code: 'cancelled' }; return designOne(sub, { i: i + 1, n: parts.length, from: sub[0].n, to: sub[sub.length - 1].n, allFrom: all.from, allTo: all.to }, LIGHT ? LIGHT_MODEL : PLAN_SPLIT_MODEL, ({ text }) => { texts[i] = text; emit(); }); })
        .catch((e) => { if (e && e.code === 'cancelled') throw e; console.warn('[TGE] 설계 ' + (i + 1) + '번 실패', e); return { plan: null, notes: [`p.${sub[0].n}~${sub[sub.length - 1].n} 설계를 받지 못했어요`], err: e }; })
        .then((g) => {
          tick();
          if (o.onPart) try { if (g.plan) assignPages(g.plan, sub); o.onPart({ i, pages: sub.map((p) => p.n), plan: g.plan, notes: g.notes, err: g.err || null, ctx: ctxOut }); } catch (e) { console.warn('[TGE] onPart', e); }
          return g;
        }));
      const ok = got.filter((g) => g.plan);
      if (!ok.length) throw (got[0] && got[0].err) || { code: 'empty_plan' };
      plan = joinPlans(ok.map((g) => g.plan), o.title);
      got.forEach((g) => notes.push(...g.notes));
      plan.parts = parts.length;
    }
    assignPages(plan, pages);
    { /* a page with no text and no photo is a blank page: skip it without asking anyone */
      const cov = new Set(plan.concepts.flatMap((c) => c.pages).concat((plan.skip || []).map((x) => x.p)));
      plan.skip = (plan.skip || []).concat(pages.filter((p) => !cov.has(p.n) && p.chars < 20 && !p.imageBlob).map((p) => ({ p: p.n, why: '빈 쪽' })));
    }
    plan.notes = notes.slice();
    if (o.onPlan) try { o.onPlan(plan, { partial: false }); } catch (e) {}
    return { plan, usage: meter, ctx: ctxOut };
  }
  async function batchPass(o) {
    o = o || {};
    const P = window.PROMPTS1203;
    if (!P) throw { code: 'no_prompts', message: 'prompts1203.js가 없어요' };
    const plan = o.plan;
    const concepts = arr(o.concepts).filter(Boolean);
    if (!plan || !concepts.length) throw { code: 'empty_plan' };
    const c0 = o.ctx || {};
    const sample = await getSample(c0.sample || o.sample);
    const pages = c0.pages || normPages(o.pages);
    let maxImg = c0.maxImg, maxBytes = c0.maxBytes;
    if (maxBytes == null) {
      let lim = null;
      try { lim = sample.limits ? await sample.limits() : null; } catch (e) { lim = null; }
      maxImg = lim && lim.images ? Math.max(1, lim.images.maxCount || 5) : 0;
      maxBytes = (lim && lim.maxPromptBytes) || 262144;
    }
    const rep = c0.rep || repeatedLines(pages);
    const first = plan.concepts.findIndex((c) => c.id === concepts[0].id);
    const lastC = concepts[concepts.length - 1];
    const pnums = [...new Set(concepts.flatMap((c) => arr(c.pages)))].sort((a, b) => a - b);
    const usePages = pnums.length ? pages.filter((p) => pnums.includes(p.n)) : pages;
    /* photos for this batch: figure pages its concepts cite (even when the plan read them as text: the batch draws from the
       picture itself), then scans; concepts' first pages first, capped by the host's image count */
    const firstP = concepts.map((c) => arr(c.pages)[0]);
    const bImgs = maxImg ? usePages.filter((p) => p.imageBlob && (p.fig || (p.chars < 40 && !p.ocr)))
      .sort((a, b) => (firstP.includes(b.n) - firstP.includes(a.n)) || (b.fig - a.fig) || (a.n - b.n)).slice(0, maxImg).sort((a, b) => a.n - b.n) : [];
    const bargs = { plan, concepts, source: '', ocrPages: usePages.filter((p) => p.ocr && !p.fig).map((p) => p.n), imagePages: bImgs.map((p) => p.n), figPages: bImgs.filter((p) => p.fig).map((p) => p.n), isFirst: first === 0, isLast: plan.concepts.findIndex((c) => c.id === lastC.id) === plan.concepts.length - 1, prevTitles: arr(o.prevTitles).slice(-3) , perPage: LIGHT };
    const fixedB = utf8(P.batch(bargs));
    const m2 = material(usePages.length ? usePages : pages, Math.min(110000, Math.max(20000, maxBytes - fixedB - 12000)), rep, concepts.map((c) => arr(c.pages)[0]).filter(Boolean), bargs.imagePages);
    bargs.source = m2.text.trim() || '(근거 자료 없음: 설계만 사용)';
    const meter = { calls: 0, input: 0, output: 0, images: 0, usd: 0 };
    const bo = { meter, signal: o.signal, model: MODEL, modelTier: o.batchTier || 'default', tag: '작성 p.' + (pnums.length ? pnums[0] + (pnums.length > 1 ? '–' + pnums[pnums.length - 1] : '') : '?') };
    if (o.fresh) bo.cache = false;
    if (bImgs.length) bo.images = bImgs.map((p) => p.imageBlob);
    let res;
    try { res = await askJSON(sample, P.batch(bargs), bo); }
    catch (e) { if (e && e.code === 'invalid_json' && e.text) { const got = salvageArray(e.text, 'shorts'); if (got.length) res = { shorts: got, partial: true }; else throw e; } else throw e; }
    const list0 = Array.isArray(res) ? res : res && Array.isArray(res.shorts) ? res.shorts : [];
    const { deck, report } = validate(list0);
    if (!deck.shorts.length) throw { code: 'invalid_json', message: '숏폼을 읽지 못했어요' };
    repairShorts(deck.shorts, concepts, plan);
    const have = new Set(deck.shorts.flatMap((sh) => sh.c));
    return { shorts: deck.shorts, report, usage: meter, missing: concepts.filter((c) => !have.has(c.id)) };
  }

  /* ---------------- public API ---------------- */
  const API = {
    version: VERSION,
    LIGHT, LIGHT_PER, mount, generate, planPass, batchPass, pagePass, conceptPass, pagePartial, partialJSON, skipPass, readPass, designPass, plotPass, writePass, editPass, cleanCard, cleanDesign, lintDesign, applyPlot, cleanPage, lintStory, applyEdit, lineWide, palOf, PALS, mathBad, repeatedLines, pageText, validate, untangleTexts, planView, streamConcepts, sanitizeSVG, renderShort, mountShort, fit, play, arm, readTime, buildRecap, errText,
    rich, plain, mathHTML, colorToken,
    renderSV(v) { const o = fixSV(v); return o && SVR[o.type] ? SVR[o.type](o, () => '') : ''; },
    get exampleDeck() {
      const ex = window.TGE1203_EXAMPLES;
      if (!ex) return { v: 2, title: '예시', shorts: [] };
      if (!ex._full) { const d = validate(ex.deck).deck; d.shorts = d.shorts.concat(buildRecap(Object.assign({}, ex.plan, { concepts: ex.plan.concepts.map((c) => Object.assign({ pages: [] }, c)) }), d.shorts)); ex._full = d; }
      return ex._full;
    },
    get examplePlan() { return window.TGE1203_EXAMPLES && window.TGE1203_EXAMPLES.plan; },
    PRIMITIVES: Object.keys(R), CHECK_TYPES: [...CHECK_TYPES],
  };
  window.TGE1203 = API;
})();
