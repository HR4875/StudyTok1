// Lints the gold exemplar bank (lib/server/film/kits/*.ts) against the v2 notation of design-final §1.3, §1.4, §3.2
// and the variety rules of §1.7. It checks the spec's grammar, not the parser, so it runs before the engine supports v2.
//   node scripts/kits-lint.mjs            0 errors → exit 0
//   node scripts/kits-lint.mjs --engine   also runs the engine's checkScript (lib/film/plan.ts, via jiti) and prints what it says
//   node scripts/kits-lint.mjs --strict   with --engine, engine errors count too (use after WP1 lands the v2 parser)
//   KITS_DIR=some/dir node scripts/kits-lint.mjs   lints copies elsewhere (the self-test mutates copies this way)
// Node ≥22.18 imports the .ts kit files directly (types are stripped).
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { compile, evalNum, vars as exprVars } from "../lib/film/expr.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ORDER = ["saw", "curve", "step", "eq", "chart", "tree", "send"];
const args = new Set(process.argv.slice(2));

// ---------- the vocabulary of the spec ----------
const HEADERS = new Set(["TITLE", "HOOK", "CARD", "GOAL", "PICTURE", "CAST", "GRID", "GIVEN", "TERM", "PART", "TIME", "VALUE", "STEP", "END", "OPEN"]);
const SEATED = new Set(["node", "box", "text", "num", "bar", "icon", "table", "plot", "scale", "dots", "eq", "page"]);
const LOOSE = new Set(["arrow", "line", "brace", "calc", "note", "dot", "sign"]);
const TYPES = new Set([...SEATED, ...LOOSE]);
const OPS = new Set(["set", "del", "keep", "clear", "pulse", "send", "focus", "ask", "cam"]);
const PLOT_OPS = new Set(["pline", "pmark", "pfn", "psum", "pflat", "pmin", "ptan", "ptrace", "parea", "psaw", "pstep"]);
const COLORS = new Set(["ink", "blue", "red", "yellow", "pale", "grey", "white", "Q", "S", "H"]);
const FLAGS = new Set(["dash", "both", "flat", "textbook", "ybreak", "faint", "ghost", "wall", "fill", "left", "right", "top", "bottom", "hard"]);
const STUDY = new Set(["QUIZ", "PROB", "PSTEP", "PICK", "PVAR", "EXPLAIN", "MIS"]);
const QUIZ_KINDS = new Set(["mcq", "num", "order", "recall", "sign"]);
const UNIT_KINDS = new Set(["time", "count", "money", "pct", "fraction"]);
const EXPLAIN_KEYS = new Set(["core", "legend", "derive", "table", "example", "why", "trap", "whatif"]);
const PLOT_KITS = new Set(["saw", "curve", "step", "payoff"]);
const ARCS = new Set(["picture", "derive", "worked", "duel", "compare"]);
const LAYS = new Set(["full", "split-eq", "split-table", "stack2"]);
const MAX_SAY = 22, MAX_SAY_EQ = 44, MAX_ASK_Q = 22, MAX_CHOICE = 12, MAX_CAP = 8, MAX_TAG = 7;

// ---------- small helpers ----------
const chars = (s) => Array.from(String(s).replace(/[\s*]/g, "")).length;
const num = (s) => { const m = /-?−?\d[\d,]*(?:\.\d+)?/.exec(String(s)); return m ? parseFloat(m[0].replace(/,/g, "").replace("−", "-")) : NaN; };
const numsIn = (s) => (String(s).match(/\d[\d,]*(?:\.\d+)?/g) || []).map((x) => parseFloat(x.replace(/,/g, "")));
const range = (s) => { const m = /^(-?[\d.]+)\.\.(-?[\d.]+)$/.exec(String(s || "")); return m ? [+m[1], +m[2]] : null; };
const near = (a, b, rel = 0.004, abs = 1e-9) => Math.abs(a - b) <= Math.max(Math.abs(b) * rel, abs);
/** Tokens of a scene line: key=value (quoted or not), "quoted", bare. */
function tokens(rest) {
  const out = [];
  const re = /([A-Za-z_]\w*)=(?:"([^"]*)"|(\S+))|"([^"]*)"|(\S+)/g;
  let m;
  while ((m = re.exec(rest))) {
    if (m[1]) out.push({ k: m[1], s: m[2] ?? m[3], q: m[2] != null });
    else if (m[4] != null) out.push({ s: m[4], q: true });
    else out.push({ s: m[5] });
  }
  return out;
}
const kv = (toks, k) => { const t = toks.find((x) => x.k === k); return t ? t.s : undefined; };
const bare = (toks) => toks.filter((t) => !t.k && !t.q).map((t) => t.s);
const quoted = (toks) => toks.filter((t) => !t.k && t.q).map((t) => t.s);
const fields = (rest) => rest.split("|").map((x) => x.trim()).filter((x) => x !== "");

/** Argmin of f on [a,b]: dense samples, then golden-section around the best sample (the spec's exact pmin, smooth pieces only). */
function argmin(f, a, b) {
  let bx = a, by = Infinity;
  const n = 4000;
  for (let i = 0; i <= n; i++) { const x = a + ((b - a) * i) / n, y = f(x); if (Number.isFinite(y) && y < by) { by = y; bx = x; } }
  let lo = Math.max(a, bx - (b - a) / n), hi = Math.min(b, bx + (b - a) / n);
  const g = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 40; i++) {
    const x1 = hi - g * (hi - lo), x2 = lo + g * (hi - lo);
    if (f(x1) < f(x2)) hi = x2; else lo = x1;
  }
  const x = (lo + hi) / 2, y = f(x);
  return y <= by ? [x, y] : [bx, by];
}

// ---------- one exemplar ----------
function lintKit(name, kit) {
  const issues = [];
  const E = (where, msg) => issues.push({ level: "error", where, msg });
  const W = (where, msg) => issues.push({ level: "warn", where, msg });

  if (kit.kit !== name) E("export", `kit is "${kit.kit}", file is ${name}`);
  if (!ARCS.has(kit.arc)) E("export", `arc "${kit.arc}" is not one of ${[...ARCS].join("|")}`);
  if (!LAYS.has(kit.lay)) E("export", `lay "${kit.lay}" is not one of ${[...LAYS].join("|")}`);
  if (!kit.when || kit.when.length < 20) E("export", "when is missing or too short");

  // ----- the brief: SHORT line and the ledger lines it covers
  const briefLines = String(kit.brief || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const short = briefLines.find((l) => l.startsWith("SHORT "));
  const symbols = new Set(), symFamilies = [], symRaw = new Set(), items = new Set(), misBrief = new Set();
  let shortKv = {};
  if (!short) E("brief", "no SHORT line");
  else {
    if (short.length > 260) W("brief", `SHORT line is ${short.length} characters (the Map writes ≤220)`);
    for (const f of fields(short.slice(6)).slice(2)) { const m = /^([a-z]+)=(.*)$/.exec(f); if (m) shortKv[m[1]] = m[2].trim(); }
    if (shortKv.pic !== name) E("brief", `SHORT pic=${shortKv.pic} but the kit is ${name}`);
    if (shortKv.arc !== kit.arc) E("brief", `SHORT arc=${shortKv.arc} but the export says ${kit.arc}`);
    if (shortKv.lay !== kit.lay) E("brief", `SHORT lay=${shortKv.lay} but the export says ${kit.lay}`);
    for (const k of ["covers", "src", "idea"]) if (!shortKv[k]) E("brief", `SHORT has no ${k}=`);
  }
  for (const l of briefLines) {
    const w = l.split(/\s/)[0];
    if (!["SHORT", "ITEM", "FIG", "SYMBOL", "FORMULA", "SKILL", "EX", "MIS", "ERRATA", "MENTION", "BLANK", "BASE", "SYNTH"].includes(w)) E("brief", `unknown ledger line "${l.slice(0, 40)}"`);
    if (w === "ITEM") {
      const f = fields(l.slice(5));
      items.add(f[0]);
      if (!/^p\.\d+/.test(f[1] || "")) E("brief", `ITEM ${f[0]} has no page`);
      if (!/^kind=(def|list|formula|figure|example|step|mechanism|case|process|table|caveat)$/.test(f[2] || "")) E("brief", `ITEM ${f[0]} kind is not in the vocabulary`);
      if (!/^w=(2|1\.5|1|0\.5)$/.test(f[3] || "")) E("brief", `ITEM ${f[0]} weight must be 2, 1.5, 1 or 0.5`);
      if (f.includes("vital") && !f.some((x) => x.startsWith("box="))) E("brief", `vital ITEM ${f[0]} has no box=`);
    }
    if (w === "SYMBOL") for (const part of l.slice(7).split(";")) { const s = part.split("=")[0].trim(); if (!s) continue; if (/\{i\}/.test(s)) symRaw.add(s), symFamilies.push(new RegExp("^" + s.replace("_{i}", "_\\w+") + "$")); else symbols.add(s); }
    if (w === "MIS") misBrief.add(fields(l.slice(4))[0]);
    if (w === "EX" && !/\|\s*ans:/.test(l)) E("brief", "EX line has no ans:");
    if (w === "EX" && !/decision=/.test(l)) E("brief", "EX line has no decision=");
    if (w === "FIG" && shortKv.fig && !l.startsWith("FIG " + shortKv.fig)) W("brief", `FIG line ${l.slice(4, 10)} is not the short's fig=${shortKv.fig}`);
  }
  for (const c of String(shortKv.covers || "").split(",").filter(Boolean)) if (!items.has(c.trim())) E("brief", `covers=${c} has no ITEM line`);
  const isSym = (s) => symbols.has(s) || symRaw.has(s) || symFamilies.some((re) => re.test(s));

  // ----- split the answer
  const text = String(kit.script || "");
  const parts = text.split(/^=== STUDY\s*$/m);
  if (parts.length !== 2) { E("script", `needs exactly one "=== STUDY" line (found ${parts.length - 1})`); return issues; }
  const [scenesPart, studyPart] = parts;

  // ----- header and scenes
  const has = {}, steps = new Set(), given = new Set();
  const cast = new Map(), grid = new Set();
  const objects = new Map(); // id → { type, value, alive, plot? }
  const plots = new Map(); // id → { xr, yr, lines: Map(id → fn), has kinds }
  const known = new Set([0]); // numbers on screen or given so far
  const opsUsed = new Set();
  let scenes = [], cur = null, asks = 0, endSeen = false, lastStep = 0;
  const addNums = (s) => numsIn(s).forEach((v) => known.add(v));
  const live = (id, where) => { const o = objects.get(id); if (!o) E(where, `"${id}" is used before it is added`); else if (!o.alive) E(where, `"${id}" is used after it was deleted`); return o; };
  const lineFn = (plotId, lineId, where) => {
    const p = plots.get(plotId);
    if (!p) { E(where, `plot "${plotId}" was not added`); return null; }
    const f = p.lines.get(lineId);
    if (!f) E(where, `plot "${plotId}" has no line "${lineId}"`);
    return f || null;
  };
  const colorOk = (toks, where) => { const c = kv(toks, "c"); if (c != null && !COLORS.has(c)) E(where, `colour "${c}" is not one of ${[...COLORS].join(" ")}`); };

  const lines = scenesPart.split("\n");
  for (let ln = 0; ln < lines.length; ln++) {
    const line = lines[ln].trim();
    if (!line) continue;
    const where = `line ${ln + 1}`;
    if (line[0] === "#") {
      const m = /^#(\d+)\s+([^|]*?)\s*(?:\|\s*(.*))?$/.exec(line);
      if (!m) { E(where, `bad scene header "${line}"`); continue; }
      const head = m[2].split(/\s+/).filter(Boolean), say = m[3];
      cur = { n: +m[1], say, step: 0, hard: false, ref: null, ask: null, eq: false, adds: 0, lines: [] };
      for (const w of head) {
        let mm;
        if ((mm = /^s(\d+)$/.exec(w))) cur.step = +mm[1];
        else if (w === "hard") cur.hard = true;
        else if ((mm = /^ref=(p\.\d+(?:-\d+)?)$/.exec(w))) cur.ref = mm[1];
        else E(where, `unknown word "${w}" in the scene header`);
      }
      if (cur.n !== scenes.length + 1) E(where, `scene #${cur.n} is out of order`);
      if (!cur.step) E(where, "scene header has no step (s1, s2, …)");
      else if (!steps.has(cur.step)) E(where, `scene points at step ${cur.step}, which has no STEP line`);
      if (cur.step < lastStep) E(where, `scene goes back from step ${lastStep} to ${cur.step}`);
      lastStep = Math.max(lastStep, cur.step);
      scenes.push(cur);
      continue;
    }
    const sp = line.search(/\s/), word = sp < 0 ? line : line.slice(0, sp), rest = sp < 0 ? "" : line.slice(sp + 1).trim();
    if (word === word.toUpperCase() && /^[A-Z]+$/.test(word)) {
      if (!HEADERS.has(word)) { E(where, `unknown header "${word}"`); continue; }
      if (word !== "STEP" && word !== "END" && cur) E(where, `${word} must come before the first scene`);
      has[word] = (has[word] || 0) + 1;
      if (word === "STEP") { const m = /^(\d+)\s+(.+?)\s*=>\s*(.+)$/.exec(rest); if (!m) E(where, `STEP needs "n question => what the screen shows"`); else { steps.add(+m[1]); if (rest.length > 140) W(where, "STEP line is long"); } }
      if (word === "GIVEN") for (const g of rest.split(";")) { const v = g.split("=")[0].trim(); if (!/^-?[\d.]+$/.test(v)) E(where, `GIVEN "${g.trim()}" does not start with a number`); else { given.add(+v); known.add(+v); } }
      if (word === "CAST") for (const c of rest.split(/\s+/)) { const [id, type] = c.split("="); if (!SEATED.has(type)) E(where, `CAST ${c}: "${type}" is not a type that takes a seat`); cast.set(id, type); }
      if (word === "GRID") for (const id of rest.split(/[\s/]+/)) if (id && id !== "-") { if (grid.has(id)) E(where, `GRID seats "${id}" twice`); grid.add(id); }
      if (word === "HOOK") { const k = fields(rest); if (k.length < 3 || k.length > 4) E(where, "HOOK needs 3 or 4 chunks"); k.filter((x) => chars(x) > MAX_TAG).forEach((x) => W(where, `HOOK chunk "${x}" is longer than 7 characters`)); }
      if (word === "CARD") { const k = fields(rest); if (k.length !== 3) E(where, "CARD needs title | highlight | rest"); else { if (chars(k[0]) > 6) E(where, `CARD title "${k[0]}" is longer than 6 characters`); if (chars(k[1] + k[2]) > 14) E(where, "CARD line is longer than 14 characters"); } }
      if (word === "TIME") { const k = fields(rest); if (k.length < 2 || k.length > 4) E(where, "TIME needs 2 to 4 stages"); }
      if (word === "OPEN") { const m = /^p\.\d+(?:\s+item=\w+)?\s+to=(\w+)$/.exec(rest); if (!m) E(where, `OPEN needs "p.N to=<id>"`); else has.openTo = m[1]; }
      if (word === "END") { endSeen = true; cur = null; }
      continue;
    }
    if (!cur) { E(where, `"${word}" is outside a scene`); continue; }
    cur.lines.push(line);
    const toks = tokens(rest), at = kv(toks, "at");
    colorOk(toks, where);
    if (at != null && !(+at >= 0 && +at <= 6)) E(where, `at=${at} is outside the scene`);
    for (const k of ["cap"]) { const v = kv(toks, k); if (v != null && chars(v) > MAX_CAP) E(where, `cap "${v}" is longer than ${MAX_CAP} characters`); }

    if (TYPES.has(word)) {
      const id = toks[0] && !toks[0].k && !toks[0].q ? toks[0].s : null;
      if (!id || !/^[A-Za-z_]\w*$/.test(id)) { E(where, `${word} needs an id`); continue; }
      if (objects.has(id)) E(where, `id "${id}" is used twice`);
      const o = { type: word, alive: true, value: NaN };
      objects.set(id, o);
      cur.adds++;
      addNums(rest);
      if (SEATED.has(word)) {
        if (!cast.has(id)) E(where, `${word} "${id}" takes a seat but is not in CAST`);
        else if (cast.get(id) !== word) E(where, `"${id}" is ${word} here but ${cast.get(id)} in CAST`);
        if (!grid.has(id)) E(where, `${word} "${id}" has no seat in GRID`);
      }
      const b = bare(toks).slice(1);
      if (["node", "box", "num", "bar"].includes(word) && b.length) o.value = num(b[0]);
      if (word === "bar" && name !== "chart" && shortKv.fig) E(where, "a bar in a short with fig= (only pic=chart may use bars there)");
      if (word === "bar" && !b.length) E(where, "a gold bar is written with its number");
      if (word === "plot") {
        const xr = range(kv(toks, "xr")), yr = range(kv(toks, "yr"));
        if (!xr || !yr) E(where, "plot needs xr=a..b and yr=a..b");
        if (!kv(toks, "xl") || !kv(toks, "yl")) E(where, "plot needs xl= and yl= (lint axes)");
        if (!bare(toks).includes("textbook")) E(where, "a gold plot uses the textbook style");
        plots.set(id, { xr: xr || [0, 1], yr: yr || [0, 1], lines: new Map() });
      }
      if (word === "note") { const q = quoted(toks)[0]; if (q != null && chars(q) > MAX_TAG) E(where, `note "${q}" is longer than ${MAX_TAG} characters`); if (b[0]) live(b[0], where); }
      if (word === "arrow" || word === "line" || word === "brace") { const m = /^(\w+)>(\w+)$/.exec(b[0] || ""); if (!m) E(where, `${word} needs from>to`); else { live(m[1], where); live(m[2], where); } }
      if (word === "sign") { const m = /^(\w+)~(\w+)$/.exec(b[0] || ""); if (!m) E(where, "sign needs a~b"); else { live(m[1], where); live(m[2], where); } }
      if (word === "dot") {
        const m = /^(\w+)\.(\w+)$/.exec(b[0] || ""), px = +kv(toks, "px");
        if (!m) E(where, "dot needs plot.line");
        else { const f = lineFn(m[1], m[2], where); o.ride = [m[1], m[2]]; if (f && Number.isFinite(px)) { o.value = f(px); known.add(Math.round(o.value)); known.add(+o.value.toFixed(1)); } }
      }
      if (word === "eq") {
        cur.eq = true;
        const src = quoted(toks)[0];
        if (!src || !src.includes("=")) E(where, `eq needs "LHS = RHS"`);
        else {
          const [lhs, rhs] = src.split("=").map((x) => x.trim());
          o.lhs = lhs; o.rhs = rhs;
          try { compile(rhs); } catch (e) { E(where, `eq right side does not parse: ${e.message}`); }
          const syms = [lhs.replace(/\^\*$/, ""), ...(() => { try { return exprVars(rhs); } catch { return []; } })()];
          for (const s of syms) if (!isSym(s) && !isSym(s.replace(/\^\*$/, ""))) E(where, `eq symbol "${s}" is not in the brief's SYMBOL line (lint sym)`);
          const link = kv(toks, "link");
          if (link) for (const pair of link.split(",")) { const [s, oid] = pair.split(":"); if (!syms.includes(s)) E(where, `link names "${s}", which is not in the formula`); live(oid, where); }
        }
      }
      if (word === "calc") {
        const body = rest.slice(id.length).trim();
        const [lhs, rhs] = body.split("=");
        if (rhs == null) { E(where, "calc needs ="); continue; }
        const refs = [...lhs.matchAll(/(\d[\d,]*(?:\.\d+)?)@(\w+)/g)];
        for (const r of refs) { const ob = live(r[2], where); if (ob && Number.isFinite(ob.value) && !near(Math.abs(ob.value), parseFloat(r[1].replace(/,/g, "")))) E(where, `${r[0]}: "${r[2]}" shows ${ob.value}`); }
        const expr = lhs.replace(/(\d[\d,]*(?:\.\d+)?)@\w+/g, (_, n) => n.replace(/,/g, "")).replace(/(\d),(\d)/g, "$1$2").replace(/×/g, "*").replace(/÷/g, "/").replace(/[−–]/g, "-");
        const count = (expr.match(/\d+(?:\.\d+)?/g) || []).length;
        if (count > 3) E(where, `calc has ${count} numbers before "=" (at most 3)`);
        for (const n of (expr.match(/\d+(?:\.\d+)?/g) || []).map(Number)) if (!known.has(n) && !refs.some((r) => +r[1].replace(/,/g, "") === n)) E(where, `calc number ${n} has no origin (not in GIVEN, not on screen)`);
        let lv = NaN;
        try { lv = evalNum(expr.trim()); } catch (e) { E(where, `calc left side does not parse: ${e.message}`); }
        const rhsTxt = rhs.trim().replace(/^−/, "-"), rv = num(rhsTxt), dec = ((/\.(\d+)/.exec(rhsTxt) || [])[1] || "").length;
        if (Number.isFinite(lv) && !(Math.abs(lv - rv) <= Math.max(Math.abs(rv) * 0.004, 0.6 * Math.pow(10, -dec)))) E(where, `calc is wrong: ${expr.trim()} = ${lv}, written ${rv}`);
        known.add(Math.abs(rv));
      }
      continue;
    }

    if (PLOT_OPS.has(word)) {
      opsUsed.add(word);
      const b = bare(toks), pid = b[0], p = plots.get(pid);
      if (!p) { E(where, `${word} names plot "${pid}", which was not added`); continue; }
      if (word === "pfn" || word === "psum" || word === "pflat" || word === "psaw" || word === "pstep") cur.adds++;
      const lid = b[1];
      const [x0, x1] = range(kv(toks, "range")) || p.xr;
      const inY = (y) => Number.isFinite(y) && y >= p.yr[0] && y <= p.yr[1];
      if (word === "pfn") {
        const src = quoted(toks)[0];
        let f = null;
        try { const c = compile(src, ["x"]); f = (x) => c.run({ x }); } catch (e) { E(where, `pfn "${src}" does not parse with x only: ${e.message}`); }
        if (f) {
          if (x0 < p.xr[0] || x1 > p.xr[1]) E(where, `pfn range=${x0}..${x1} is outside xr`);
          let ok = 0; const n = 120;
          for (let i = 0; i <= n; i++) if (inY(f(x0 + ((x1 - x0) * i) / n))) ok++;
          if (ok / (n + 1) < 0.6) E(where, `pfn ${lid}: only ${Math.round((100 * ok) / (n + 1))}% of samples inside yr (lint fit needs 60%)`);
          p.lines.set(lid, (x) => (x >= x0 - 1e-9 && x <= x1 + 1e-9 ? f(x) : NaN));
        }
      } else if (word === "psum") {
        const parts = String(b[2] || "").split("+"), fs = parts.map((q) => lineFn(pid, q, where));
        if (parts.length < 2) E(where, "psum needs a+b");
        if (fs.every(Boolean)) { const f = (x) => fs.reduce((a, g) => a + g(x), 0); p.lines.set(lid, f); let ok = 0; for (let i = 0; i <= 120; i++) if (inY(f(p.xr[0] + ((p.xr[1] - p.xr[0]) * i) / 120))) ok++; if (ok < 73) E(where, `psum ${lid}: under 60% of samples inside yr`); }
      } else if (word === "pflat") {
        const v = +b[2];
        if (!Number.isFinite(v)) E(where, "pflat needs a value");
        else if (v > p.yr[1] && !b.includes("ybreak")) E(where, `pflat ${v} is above yr without ybreak`);
        p.lines.set(lid, () => v);
        known.add(v);
      } else if (word === "psaw") {
        const Q = +kv(toks, "Q"), D = +kv(toks, "D"), n = +kv(toks, "n"), P = kv(toks, "P");
        if (![Q, D, n].every(Number.isFinite)) E(where, "psaw needs Q= D= n=");
        else {
          const T = Q / D, peak = P ? Q * (1 - D / +P) : Q;
          if (peak > p.yr[1]) E(where, `psaw peak ${peak} is above yr`);
          if (n * T > p.xr[1] + 1e-9) E(where, `psaw: ${n} teeth of ${T} need x up to ${n * T}, beyond xr`);
          if (kv(toks, "T") != null) E(where, "psaw never takes T= (code computes T=Q/D)");
          p.lines.set(lid, (x) => (x < 0 || x > n * T ? NaN : peak - (peak / T) * (x % T)));
          known.add(Q); known.add(D);
        }
      } else if (word === "pstep") {
        const src = quoted(toks)[0] || "";
        const pieces = src.split(/\s+/).map((s) => /^(-?[\d.]+)\.\.(-?[\d.]*):(-?[\d.]+)$/.exec(s));
        if (!pieces.length || pieces.some((m) => !m)) E(where, `pstep pieces must read "a..b:v a..b:v a..:v"`);
        else {
          let prev = -Infinity;
          for (const m of pieces) { if (+m[1] <= prev) E(where, "pstep breaks must increase"); prev = +m[1]; if (!inY(+m[3])) E(where, `pstep value ${m[3]} is outside yr`); known.add(+m[3]); known.add(+m[1]); }
          p.lines.set(lid, (x) => { let v = NaN; for (const m of pieces) if (x >= +m[1]) v = +m[3]; return v; });
        }
      } else if (word === "pmark") {
        const x = kv(toks, "x"), y = kv(toks, "y");
        if (x == null && y == null && !Number.isFinite(+b[1])) E(where, "pmark needs x= or y=");
        if (x != null && (+x < p.xr[0] || +x > p.xr[1])) E(where, `pmark x=${x} is outside xr (lint fit)`);
        if (y != null && (+y < p.yr[0] || +y > p.yr[1])) E(where, `pmark y=${y} is outside yr (lint fit)`);
        addNums(quoted(toks).join(" ")); if (x != null) known.add(+x); if (y != null) known.add(+y);
      } else if (word === "pmin") {
        const f = lineFn(pid, lid, where);
        if (f) { const [mx, my] = argmin(f, p.xr[0], p.xr[1]); if (!inY(my) || mx <= p.xr[0] || mx >= p.xr[1]) E(where, `pmin (${mx}, ${my}) is not inside the axes (lint fit)`); known.add(Math.round(mx)); known.add(+mx.toFixed(1)); known.add(Math.round(my)); p.min = [mx, my]; }
        addNums(quoted(toks).join(" "));
      } else if (word === "ptan") {
        lineFn(pid, lid, where);
        const x = +kv(toks, "x");
        if (!(x > p.xr[0] && x < p.xr[1])) E(where, "ptan needs x= inside xr");
      } else if (word === "ptrace" || word === "parea") {
        lineFn(pid, lid, where);
        if (word === "parea" && kv(toks, "to") == null) E(where, "parea needs to=");
      } else if (word === "pline") {
        p.lines.set(lid, () => NaN);
      }
      continue;
    }

    if (OPS.has(word)) {
      opsUsed.add(word);
      if (word === "ask") {
        asks++;
        cur.ask = fields(rest);
        if (cur.say) E(where, "an ask scene has no sentence");
        const [q, ...rest2] = cur.ask, choices = rest2.filter((x) => !x.startsWith("why="));
        if (chars(q) > MAX_ASK_Q) E(where, `ask question is longer than ${MAX_ASK_Q} characters`);
        if (choices.length < 2 || choices.length > 3) E(where, "ask needs 2 or 3 choices");
        choices.filter((c) => chars(c) > MAX_CHOICE).forEach((c) => E(where, `ask choice "${c}" is longer than ${MAX_CHOICE} characters`));
        if (!rest2.some((x) => x.startsWith("why="))) E(where, "ask needs why=");
        continue;
      }
      if (word === "cam") continue;
      if (word === "send") { const m = /^(\w+)>(\w+)$/.exec(bare(tokens(rest))[0] || ""); if (!m) E(where, "send needs from>to"); else { live(m[1], where); live(m[2], where); } addNums(rest); continue; }
      if (word === "del" || word === "pulse" || word === "focus" || word === "keep") { for (const id of bare(toks)) { const o = live(id, where); if (o && word === "del") o.alive = false; } continue; }
      if (word === "clear") { objects.forEach((o) => (o.alive = false)); continue; }
      if (word === "set") {
        const id = bare(toks)[0], o = live(id, where);
        if (!o) continue;
        const v = bare(toks)[1];
        if (v != null && /\d/.test(v)) { const nv = num(v); if (!known.has(nv)) E(where, `set ${id} ${v}: ${nv} has no origin (calc it or give it)`); o.value = nv; }
        if (o.type === "dot" && kv(toks, "px") != null) { const f = lineFn(o.ride[0], o.ride[1], where); if (f) { o.value = f(+kv(toks, "px")); known.add(Math.round(o.value)); known.add(+o.value.toFixed(1)); } }
        if (o.type === "plot") { const xr = range(kv(toks, "xr")), yr = range(kv(toks, "yr")); if ((xr || yr) && kv(toks, "note") !== "확대") E(where, `a plot zoom must carry note="확대"`); }
        if (o.type === "eq") {
          const hi = kv(toks, "hi"), sub = kv(toks, "sub"), stepS = kv(toks, "step"), res = kv(toks, "res");
          if (hi != null && !isSym(hi)) E(where, `eq hi=${hi} is not a SYMBOL`);
          if (sub != null) { o.scope = {}; for (const pair of sub.split(",")) { const [s, val] = pair.split("="); if (!isSym(s.trim())) E(where, `sub binds "${s}", which is not a SYMBOL`); o.scope[s.trim()] = +val; known.add(+val); } try { o.cur = evalNum(o.rhs, o.scope); } catch (e) { E(where, `sub leaves the formula unbound: ${e.message}`); } }
          if (stepS != null) {
            if (o.cur == null) E(where, "eq step before sub");
            else { let sv = NaN; try { sv = evalNum(stepS); } catch (e) { E(where, `eq step "${stepS}" does not parse`); } if (Number.isFinite(sv) && !near(sv, o.cur, 0.005)) E(where, `eq step ${stepS} = ${sv}, but the formula gives ${o.cur} (lint num)`); known.add(Math.round(sv)); }
            if (res != null && o.cur != null && !near(+res, o.cur, 0.005)) E(where, `eq res=${res} does not match ${o.cur}`);
          }
        }
        addNums(quoted(toks).join(" "));
        continue;
      }
      continue;
    }
    E(where, `"${word}" is not in the notation`);
  }

  // ----- whole-script checks
  for (const k of ["TITLE", "GOAL", "PICTURE", "CAST", "GRID", "CARD", "END"]) if (!has[k]) E("script", `no ${k} line`);
  if (!has.HOOK) W("script", "no HOOK (optional in v2)");
  if (steps.size < 5) E("script", `${steps.size} STEP lines; the writer now writes 5 to 8`);
  if (!endSeen) E("script", "no END line");
  if (scenes.length < 6 || scenes.length > 10) E("script", `${scenes.length} scenes; a gold short has 6 to 10`);
  if (asks !== 1) E("script", `${asks} ask scenes; exactly 1`);
  for (const id of cast.keys()) if (!objects.has(id)) E("script", `CAST names "${id}" but no scene adds it`);
  for (const id of grid) if (!cast.has(id)) E("script", `GRID seats "${id}", which is not in CAST`);
  if (has.openTo) { const first = scenes[0]; if (!first || !first.lines.some((l) => tokens(l.slice(l.indexOf(" ") + 1))[0]?.s === has.openTo)) E("script", `OPEN to=${has.openTo} is not added in scene 1 (lint open-to)`); if (!shortKv.open) E("script", "OPEN without open= in the SHORT line"); }
  if (shortKv.open && !has.openTo) E("script", "SHORT has open= but the script has no OPEN line");
  for (const s of scenes) {
    const where = `scene #${s.n}`;
    if (s.ask) continue;
    if (!s.say) { E(where, "no sentence"); continue; }
    const lim = s.eq ? MAX_SAY_EQ : MAX_SAY;
    if (chars(s.say) > lim) E(where, `sentence has ${chars(s.say)} characters (at most ${lim})`);
    if ((s.say.match(/\*/g) || []).length !== 2) E(where, "sentence needs exactly one *key word*");
    if (!s.lines.length) E(where, "the picture does not change");
    if (s.adds > 4) E(where, `${s.adds} new things in one scene (at most 4)`);
    if (s.lines.filter((l) => l.startsWith("calc ")).length > 1) E(where, "more than one calc");
    if (s.lines.some((l) => /^(calc|eq|pmin)\b/.test(l)) && !s.ref) W(where, "a scene with calc, eq or pmin has no ref=");
  }
  // numbers in sentences must already be on screen or given (scene-ordered check)
  {
    const seen = new Set([0, ...given]);
    let si = -1;
    for (const l of scenesPart.split("\n").map((x) => x.trim())) {
      if (l.startsWith("#")) { si++; const s = scenes[si]; if (s && s.say) s._seenBefore = new Set(seen); continue; }
      if (si < 0) continue;
      numsIn(l).forEach((v) => seen.add(v));
    }
    for (const s of scenes) {
      if (!s.say) continue;
      const after = new Set([...known]);
      for (const v of numsIn(s.say.replace(/\d+\s*(번째|단계|편|쪽)/g, ""))) {
        const inScene = s.lines.some((l) => numsIn(l).includes(v));
        if (!s._seenBefore.has(v) && !inScene && !after.has(v)) E(`scene #${s.n}`, `the sentence says ${v}, which is not on screen, given or computed`);
      }
    }
  }
  // kit rules
  if (PLOT_KITS.has(name) && !["pfn", "psaw", "pstep"].some((o) => opsUsed.has(o))) E("kit", `pic=${name} needs a pfn, psaw or pstep (lint kit)`);
  if (name === "saw" && !opsUsed.has("psaw")) E("kit", "saw exemplar has no psaw");
  if (name === "saw" && !/pmark\s+\w+\s+y=[\d.]+\s+"[^"]*Q\/2/.test(scenesPart)) E("kit", "saw exemplar must draw the Q/2 average line");
  if (name === "curve" && !opsUsed.has("pmin")) E("kit", "curve exemplar has no pmin");
  if (name === "step" && !opsUsed.has("pstep")) E("kit", "step exemplar has no pstep");
  if (name === "eq" && ![...objects.values()].some((o) => o.type === "eq")) E("kit", "eq exemplar has no eq object");
  if (name === "eq" && !/set\s+\w+\s+sub=/.test(scenesPart)) E("kit", "eq exemplar never substitutes (set … sub=)");
  if (name === "chart" && (![...objects.values()].some((o) => o.type === "bar") || /^bar\b(?!.*\bflat\b)/m.test(scenesPart))) E("kit", "chart exemplar needs bars, all flat");
  if (name === "chart" && plots.size) E("kit", "chart exemplar should not need a plot");
  if (kit.lay === "split-eq" && ![...objects.values()].some((o) => o.type === "eq")) E("kit", "lay=split-eq without an eq");
  if (kit.lay === "split-table" && ![...objects.values()].some((o) => o.type === "table")) E("kit", "lay=split-table without a table");
  if (kit.lay === "stack2" && [...cast.values()].filter((t) => t === "plot").length < 2) E("kit", "lay=stack2 needs two stacked plots");

  // ----- STUDY
  const mis = new Map(), quizzes = [], probs = new Map(), explain = {};
  const studyLines = studyPart.split("\n").map((l) => l.trim()).filter(Boolean);
  for (const l of studyLines) if (l.startsWith("MIS ")) { const f = fields(l.slice(4)); mis.set(f[0], f); if (f.length < 5) E("MIS " + f[0], "needs id | p.N | thought | why wrong | fix"); if (!/^(p\.\d+|-)$/.test(f[1] || "")) E("MIS " + f[0], "second field is the page (p.N)"); }
  const misRef = (id, where) => { if (!mis.has(id)) E(where, `misconception ${id} has no MIS line`); };
  for (const l of studyLines) {
    const w = l.split(/\s/)[0];
    const where = `STUDY ${l.slice(0, 30)}`;
    if (!STUDY.has(w)) { E(where, `"${w}" is not a study line`); continue; }
    if (w === "QUIZ") {
      if (/^QUIZ\s+\d/.test(l)) E(where, "QUIZ in STUDY has no short number");
      const f = fields(l.slice(4)), meta = {}, plain = [];
      for (const x of f) { const m = /^(kind|ans|tol|unit|unitKind|wrong|ref|why|rubric|item|exam)=(.*)$/.exec(x); if (m) meta[m[1]] = m[2]; else plain.push(x); }
      const kind = meta.kind;
      if (!QUIZ_KINDS.has(kind)) { E(where, `kind=${kind} is not one of ${[...QUIZ_KINDS].join("|")}`); continue; }
      if (kind === "sign") W(where, "kind=sign is STRETCH");
      quizzes.push(kind);
      const q = plain[0] || "";
      if (q.length > 120) E(where, "question is longer than 120 characters");
      if (!meta.ref || !/^p\.\d+/.test(meta.ref)) E(where, "QUIZ needs ref=p.N");
      if (kind !== "recall" && !meta.why) E(where, "QUIZ needs why=");
      if (kind === "mcq") {
        const ch = plain.slice(1);
        if (ch.length < 3 || ch.length > 4) E(where, "mcq needs 3 or 4 choices (the first is right)");
        if (/@M-/.test(ch[0] || "")) E(where, "the right choice carries a misconception tag");
        ch.forEach((c) => { const m = /@(M-[\w-]+)/.exec(c); if (m) misRef(m[1], where); if (c.replace(/@M-[\w-]+/, "").trim().length > 40) W(where, `choice "${c}" is longer than 40 characters`); });
        ch.slice(1).forEach((c) => { if (!/@M-/.test(c)) E(where, `wrong choice "${c}" names no misconception: every wrong choice carries its own @M-id`); });
      }
      if (kind === "num") {
        let a = NaN;
        try { a = evalNum(meta.ans || ""); } catch (e) { E(where, `ans does not evaluate: ${e.message}`); }
        const tol = +meta.tol;
        if (!Number.isFinite(a)) E(where, "ans is not finite");
        if (!(tol > 0)) E(where, "num needs tol > 0");
        if (!meta.unit) E(where, "num needs unit=");
        if (meta.unitKind && !UNIT_KINDS.has(meta.unitKind)) E(where, `unitKind=${meta.unitKind} is not in the vocabulary`);
        if (!/%/.test(meta.unit || "") && /몇\s*%/.test(q) && meta.unitKind !== "fraction") W(where, "a % answer should declare unit=% or unitKind=fraction");
        for (const wv of String(meta.wrong || "").split(",").filter(Boolean)) {
          const [v, id] = wv.split(":");
          if (!id) E(where, `wrong=${wv} needs value:M-id`); else misRef(id, where);
          if (Number.isFinite(a) && Math.abs(+v - a) < 2 * tol) E(where, `wrong value ${v} is within 2·tol of the answer ${a}`);
        }
        if (Number.isFinite(a) && meta.why && !numsIn(meta.why).some((v) => Math.abs(v - a) <= tol + 1e-9)) W(where, `why does not show the answer ${a}`);
      }
      if (kind === "recall") { const r = String(meta.rubric || "").split(";").filter(Boolean); if (r.length < 2 || r.length > 4) E(where, "recall needs a rubric of 2 to 4 points"); }
      continue;
    }
    if (w === "PROB") {
      const f = fields(l.slice(5)), id = f[0].split(/\s+/)[0];
      const scope = {};
      for (const pair of String(f[2] || "").split(";").filter(Boolean)) { const [k, v] = pair.split("="); if (!/^[A-Za-z_]\w*$/.test(k) || !Number.isFinite(+v)) E(where, `PROB var "${pair}" must read name=number`); scope[k] = +v; }
      if (!f.some((x) => /^ref=p\.\d+/.test(x))) E(where, "PROB needs ref=p.N");
      probs.set(id, { scope, steps: [], vars: [] });
      continue;
    }
    if (w === "PSTEP" || w === "PICK") {
      const m = /^(PSTEP|PICK)\s+(\w+)\s+(\w+)\s*=\s*([^|]+)\|?(.*)$/.exec(l);
      if (!m) { E(where, `${w} needs "${w} P1 label = expr | …"`); continue; }
      const pr = probs.get(m[2]);
      if (!pr) { E(where, `${w} names ${m[2]}, which has no PROB line`); continue; }
      const f = fields(m[5]), meta = {}, opts = [];
      for (const x of f) { const mm = /^(unit|why|mis|tol)=(.*)$/.exec(x); if (mm) meta[mm[1]] = mm[2]; else opts.push(x); }
      if (meta.mis) misRef(meta.mis, where);
      if (w === "PICK" && opts.length < 2) E(where, "PICK needs 2 or more options");
      if (w === "PSTEP" && !meta.unit) E(where, "PSTEP needs unit=");
      if (w === "PICK" && !meta.why) E(where, "PICK needs why=");
      pr.steps.push({ kind: w, label: m[3], expr: m[4].trim(), n: opts.length });
      continue;
    }
    if (w === "PVAR") { const m = /^PVAR\s+(\w+)\s+(.+)$/.exec(l); const pr = m && probs.get(m[1]); if (!pr) { E(where, "PVAR needs a PROB"); continue; } const v = {}; for (const pair of m[2].split(";")) { const [k, x] = pair.split("="); if (!(k.trim() in pr.scope)) E(where, `PVAR sets ${k}, which is not a PROB var`); v[k.trim()] = +x; } pr.vars.push(v); continue; }
    if (w === "EXPLAIN") {
      const m = /^EXPLAIN\s+(\w+)=(.*)$/.exec(l);
      if (!m || !EXPLAIN_KEYS.has(m[1])) { E(where, `EXPLAIN key must be one of ${[...EXPLAIN_KEYS].join("|")}`); continue; }
      (explain[m[1]] = explain[m[1]] || []).push(m[2].trim());
      if (m[1] === "trap") misRef(m[2].trim(), where);
      if (m[1] === "table") { const rows = m[2].split(";;").map((r) => r.split("|").length); if (new Set(rows).size !== 1) E(where, "EXPLAIN table rows have different column counts"); }
      if (m[1] === "legend") for (const pair of m[2].split(";")) { const s = pair.split(":")[0].trim(); if (!isSym(s)) E(where, `legend symbol "${s}" is not in SYMBOL`); }
      if (m[1] === "whatif") W(where, "whatif is STRETCH");
      continue;
    }
  }
  // problems evaluate in order; picks in range; variants re-evaluated
  for (const [id, pr] of probs) {
    const run = (vars) => {
      const scope = { ...pr.scope, ...vars }, picks = [];
      for (const s of pr.steps) {
        let v = NaN;
        try { v = evalNum(s.expr, scope); } catch (e) { E(`PROB ${id}`, `${s.label} = ${s.expr}: ${e.message}`); return null; }
        if (!Number.isFinite(v)) E(`PROB ${id}`, `${s.label} is not finite`);
        if (s.kind === "PICK") { if (!(Number.isInteger(v) && v >= 0 && v < s.n)) E(`PROB ${id}`, `PICK ${s.label} answers ${v}, outside its ${s.n} options`); picks.push(v); }
        scope[s.label] = v;
      }
      return picks;
    };
    if (!pr.steps.length) E(`PROB ${id}`, "has no steps");
    const base = run({});
    for (const v of pr.vars) { const p2 = run(v); if (base && p2 && p2.join() !== base.join()) W(`PROB ${id}`, `variant ${JSON.stringify(v)} changes a pick outcome (label it 다른 경우 연습)`); }
  }
  // teach, not decorate
  if (!quizzes.length) E("STUDY", "no QUIZ");
  if (!quizzes.includes("recall")) W("STUDY", "no recall question");
  if (!explain.core) E("STUDY", "no EXPLAIN core=");
  if (!explain.why) E("STUDY", "no EXPLAIN why= (every conclusion gets its reason)");
  if (!explain.derive) E("STUDY", "no EXPLAIN derive=");
  if (!explain.trap) E("STUDY", "no EXPLAIN trap=");
  if (name !== "send" && !quizzes.includes("num") && !probs.size) E("STUDY", "no numeric worked practice (num QUIZ or PROB)");
  if (name !== "send" && !explain.example) E("STUDY", "no EXPLAIN example= (worked numbers)");
  if (name === "eq" && (explain.derive || []).length < 2) E("STUDY", "an eq short explains its formula in at least 2 derive lines");
  for (const id of misBrief) if (!mis.has(id)) W("STUDY", `the brief's MIS ${id} has no MIS line in STUDY`);
  return issues;
}

// ---------- the bank ----------
const kits = [];
for (const name of ORDER) {
  const file = path.join(process.env.KITS_DIR ? path.resolve(process.env.KITS_DIR) : path.join(ROOT, "lib/server/film/kits"), name + ".ts");
  const mod = await import(pathToFileURL(file).href);
  const kit = mod[name];
  if (!kit) { console.error(`✗ ${name}.ts does not export "${name}"`); process.exitCode = 1; continue; }
  kits.push({ name, kit });
}

let errors = 0, warns = 0;
for (const { name, kit } of kits) {
  const issues = lintKit(name, kit);
  const e = issues.filter((i) => i.level === "error"), w = issues.filter((i) => i.level === "warn");
  errors += e.length; warns += w.length;
  console.log(`${e.length ? "✗" : "✓"} ${name.padEnd(6)} arc=${kit.arc} lay=${kit.lay}  ${e.length} error(s), ${w.length} warning(s)`);
  for (const i of issues) console.log(`    ${i.level === "error" ? "ERROR" : "warn "} ${i.where}: ${i.msg}`);
}

// variety over the bank, in prompt order (§1.7)
{
  const V = (msg) => { errors++; console.log(`✗ variety: ${msg}`); };
  const pics = kits.map((k) => k.kit.kit), arcs = kits.map((k) => k.kit.arc), lays = kits.map((k) => k.kit.lay);
  if (new Set(pics).size !== pics.length) V("two exemplars share a kit");
  for (let i = 2; i < pics.length; i++) if (pics[i] === pics[i - 1] && pics[i] === pics[i - 2]) V(`R1: pic ${pics[i]} three times in a row`);
  if (new Set(pics).size < 3 && new Set(arcs).size < 4) V("R2: fewer than 3 kits and fewer than 4 arcs");
  for (let i = 2; i < arcs.length; i++) if (arcs[i] === arcs[i - 1] && arcs[i] === arcs[i - 2]) V(`R4: arc ${arcs[i]} three times in a row`);
  for (let i = 2; i < lays.length; i++) if (lays[i] === lays[i - 1] && lays[i] === lays[i - 2]) V(`R5: lay ${lays[i]} three times in a row`);
  const need = ["saw", "curve", "step", "eq", "chart", "tree", "send"].filter((k) => !pics.includes(k));
  if (need.length) V(`missing exemplars: ${need.join(", ")}`);
  console.log(`variety: kits ${new Set(pics).size}, arcs ${new Set(arcs).size} (${arcs.join(" ")}), lays ${lays.join(" ")}`);
}

// optional: what the engine says today (WP1's parser); informative unless --strict
if (args.has("--engine")) {
  try {
    const { createJiti } = await import("jiti");
    const jiti = createJiti(import.meta.url);
    const plan = await jiti.import(path.join(ROOT, "lib/film/plan.ts"));
    for (const { name, kit } of kits) {
      const scenes = kit.script.split(/^=== STUDY\s*$/m)[0];
      const c = plan.checkScript(scenes, null);
      const errs = (c.issues || []).filter((i) => i.level === "error");
      console.log(`engine ${name}: ${errs.length} error(s)`);
      for (const i of c.issues || []) console.log(`    ${i.level} #${i.beat} ${i.code}: ${i.msg}`);
      if (args.has("--strict")) errors += errs.length;
      // the study section as a writer short's is checked (every wrong choice tagged, its MIS line fits it, slips worked out with the question's numbers)
      const full = plan.checkScript(kit.script, null), study = (full.issues || []).filter((i) => /^(mis|quiz|define|hedge|tol|prob|teach|recall|path|study|exam|unit|errata)/.test(i.code));
      for (const i of study) { console.log(`    study ${i.level} ${i.code}: ${i.msg}`); if (i.level === "error") { if (args.has("--strict")) errors++; } else warns++; }
    }
  } catch (e) {
    console.log(`engine check skipped: ${e.message}`);
    if (args.has("--strict")) errors++;
  }
}

console.log(`kits-lint: ${kits.length} exemplars, ${errors} error(s), ${warns} warning(s)`);
if (errors) process.exitCode = 1;
