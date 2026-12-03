// Coverage report for a v2 run (design-final §6.2, WP4): the ledger (inventory), the Map (plan) and, when given, the written shorts.
// It runs checkInventory, checkSeries (R1–R5) and checkCoverage (C1–C8) and, with an expected-values fixture, the fixture diff.
//
// Run:
//   node scripts/coverage.mjs                       self-test: the hand-made 9강 plan passes, the broken one fails on C1/C3/C8,
//                                                   v1 plans (the built library) parse and brief exactly as at the merge-base with main
//   node scripts/coverage.mjs run.json [expected.json] [--name x]
//        run.json = { inventoryText | ledgerText, planText, shorts?: {k: raw} | raw[], pages?, figures?, blank?, chunks?: [{pages, bytes, images}],
//                     usage?: { <stage>: { usd, secs, cacheRead } }, firstShortSecs? }
// Writes /tmp/claude-0/cov-<name>.md and exits 1 on any error-level failure.
import { createJiti } from "jiti";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FIX = path.join(ROOT, "scripts/fixtures");
const OUT_DIR = "/tmp/claude-0";
const jiti = createJiti(import.meta.url);
const P = await jiti.import(path.join(ROOT, "lib/film/plan.ts"));
const LG = await jiti.import(path.join(ROOT, "lib/film/ledger.ts"));
const X = await jiti.import(path.join(ROOT, "lib/film/expr.ts"));

const NUM_RE = /[−-]?\d[\d,]*(?:\.\d+)?/g;
const numsIn = (s) => (String(s || "").match(NUM_RE) || []).map((x) => parseFloat(x.replace(/,/g, "").replace("−", "-"))).filter(Number.isFinite);
const pct = (a, b) => (b ? `${Math.round((1000 * a) / b) / 10}%` : "-");
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

/** Check one run. Returns { errors: [{code,msg}], md, codes: Set } */
function report(name, run, expected) {
  const ledgerText = run.inventoryText ?? run.ledgerText ?? "";
  const L = LG.parseLedger(ledgerText);
  const plan = P.parsePlan(run.planText || "", ledgerText);
  const shorts = Array.isArray(run.shorts) ? Object.fromEntries(run.shorts.map((t, i) => [i + 1, t])) : run.shorts || undefined;
  const pages = run.pages || expected?.pages || 0;
  const figures = run.figures || expected?.figure || [];
  const blank = run.blank || expected?.blank || [];
  const errors = [];
  const md = [`# Coverage report: ${name}`, "", `ledger ${ledgerText.length.toLocaleString()} chars · plan ${String(run.planText || "").length.toLocaleString()} chars · ${plan.shorts.length} shorts${shorts ? ` · ${Object.keys(shorts).length} written` : ""}`, ""];

  // ----- inventory
  const inv = LG.checkInventory(L, { pages: pages || 1, figures, blank });
  md.push("## Inventory (checkInventory)", "", inv.issues.length ? inv.issues.map((i) => `- **${i.level}** ${i.code}: ${i.msg}`).join("\n") : "- ok", "");
  inv.issues.filter((i) => i.level === "error").forEach((i) => errors.push({ code: "inv-" + i.code, msg: i.msg }));

  // ----- series R1–R5
  const ser = P.checkSeries(plan);
  md.push("## Series (R1–R5)", "", ser.length ? ser.map((i) => `- **${i.level}** ${i.code}${i.short ? ` (#${i.short})` : ""}: ${i.msg}`).join("\n") : "- ok", "");
  ser.filter((i) => i.level === "error").forEach((i) => errors.push({ code: i.code, msg: i.msg }));

  // ----- coverage C1–C8
  const cov = P.checkCoverage(plan, L, { pages, figures, blank, synthPairs: expected?.synth, shorts, textBoxes: run.textBoxes });
  md.push("## Coverage (C1–C8)", "", `**${P.coverageLine(cov)}**`, "");
  md.push(cov.issues.length ? cov.issues.map((i) => `- **${i.level}** ${i.code}${i.short ? ` (#${i.short})` : ""}: ${i.msg}`).join("\n") : "- ok", "");
  if (cov.skipped.length) md.push("", `Not run: ${cov.skipped.join("; ")}`);
  md.push("", `Vital ${cov.stats.vitalCovered}/${cov.stats.vital} in shorts + ${cov.stats.vitalAppendix} in APPENDIX · all ITEMs ${cov.stats.itemsCovered}/${cov.stats.items} (${pct(cov.stats.itemsCovered, cov.stats.items)})`, "");
  if (cov.uncovered.length) md.push("Uncovered: " + cov.uncovered.map((x) => `${x.id} (p.${x.page})`).join(", "), "");
  cov.issues.filter((i) => i.level === "error").forEach((i) => errors.push({ code: i.code, msg: i.msg }));
  const itemsOk = cov.stats.items ? (cov.stats.itemsCovered + cov.appendix.length) / cov.stats.items : 1;
  if (itemsOk < 0.95) errors.push({ code: "items95", msg: `only ${pct(cov.stats.itemsCovered + cov.appendix.length, cov.stats.items)} of all ITEMs are in a short or APPENDIX (≥95% needed)` });

  // ----- page table
  const byPage = new Map();
  for (const it of L.items) for (const n of it.pages) byPage.set(n, [...(byPage.get(n) || []), it]);
  const shortOf = (n) => plan.shorts.filter((s) => P.pagesIn(s.src).has(n) || (s.covers || []).some((c) => (byPage.get(n) || []).some((x) => x.id === c))).map((s) => s.n);
  md.push("## Pages", "", "| p | kind | ITEMs | vital | shorts | fig= | errata |", "|---|---|---|---|---|---|---|");
  const maxP = Math.max(pages, ...[...byPage.keys()]);
  for (let n = 1; n <= maxP; n++) {
    const its = byPage.get(n) || [];
    const kind = L.blanks.includes(n) ? "blank" : L.figs.some((g) => g.page === n) ? "figure" : L.mentions.some((m) => m.page === n) && !its.length ? "mention" : "text";
    const fig = plan.shorts.filter((s) => P.pageNo(s.fig) === n).map((s) => `#${s.n} ${s.pic}`).join(", ");
    md.push(`| ${n} | ${kind} | ${its.map((x) => x.id).join(" ")} | ${its.filter((x) => x.vital).length} | ${shortOf(n).join(",")} | ${fig} | ${L.errata.some((e) => e.page === n) ? "yes" : ""} |`);
  }
  md.push("");

  // ----- kit and arc histogram
  const hist = (key) => { const m = new Map(); for (const s of plan.shorts) m.set(s[key] || "-", (m.get(s[key] || "-") || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · "); };
  md.push("## Variety", "", `- pic: ${hist("pic")}`, `- arc: ${hist("arc")}`, `- lay: ${hist("lay")}`, `- base: ${hist("base")}`, "");

  // ----- fixture diff
  if (expected) {
    const diff = [];
    const fail = (code, msg) => { diff.push(`- **FAIL** ${code}: ${msg}`); errors.push({ code: "fx-" + code, msg }); };
    const pass = (code, msg) => diff.push(`- ok ${code}: ${msg}`);
    const maxLedger = Math.max(0, ...L.items.flatMap((x) => x.pages), ...L.blanks, ...L.figs.map((g) => g.page), ...L.mentions.map((m) => m.page));
    maxLedger === expected.pages ? pass("pages", `${maxLedger}`) : fail("pages", `ledger reaches p.${maxLedger}, expected ${expected.pages}`);
    sameSet(L.blanks, expected.blank) ? pass("blank", L.blanks.join(",")) : fail("blank", `ledger BLANK ${L.blanks.join(",") || "-"}, expected ${expected.blank.join(",")}`);
    const figs = [...new Set(L.figs.map((g) => g.page))];
    sameSet(figs, expected.figure) ? pass("figure", figs.join(",")) : fail("figure", `FIG pages ${figs.join(",") || "-"}, expected ${expected.figure.join(",")}`);
    const vital = L.items.filter((x) => x.vital).length;
    vital >= expected.vitalMin ? pass("vitalMin", `${vital} ≥ ${expected.vitalMin}`) : fail("vitalMin", `${vital} vital ITEMs, expected ≥ ${expected.vitalMin}`);
    const errata = new Set(L.errata.map((e) => e.page));
    const noErr = expected.errata.filter((n) => !errata.has(n));
    noErr.length ? fail("errata", `no ERRATA for p.${noErr.join(", p.")}`) : pass("errata", expected.errata.join(","));
    const noMention = expected.mentionOnly.filter((n) => !L.mentions.some((m) => m.page === n));
    noMention.length ? fail("mentionOnly", `no MENTION on p.${noMention.join(", p.")}`) : pass("mentionOnly", expected.mentionOnly.join(","));
    for (const [pg, kits] of Object.entries(expected.kits || {})) {
      const s = plan.shorts.find((x) => P.pageNo(x.fig) === +pg);
      if (!s) fail("kits", `no short redraws p.${pg} (expected ${kits.join("/")})`);
      else if (!kits.includes(s.pic)) fail("kits", `p.${pg} is redrawn by #${s.n} with pic=${s.pic}, expected ${kits.join("/")}`);
      else pass("kits", `p.${pg} → #${s.n} ${s.pic}`);
    }
    const misIds = new Set(L.mis.map((m) => m.id));
    const noMis = (expected.mis || []).filter((m) => !misIds.has(m));
    noMis.length ? fail("mis", `missing MIS ${noMis.join(", ")}`) : pass("mis", `${(expected.mis || []).length} ids`);
    // numbers: recomputed with expr.ts, then found in the ledger (and in the written shorts when given)
    const inLedger = numsIn(ledgerText + "\n" + (run.planText || ""));
    const inShorts = shorts ? numsIn(Object.values(shorts).join("\n")) : null;
    let numsOk = 0;
    const missShorts = [];
    for (const n of expected.numbers || []) {
      let v = NaN;
      try { v = X.evalNum(n.expr, n.x ? { x: X.evalNum(n.x) } : {}); } catch (e) { fail("numbers", `${n.v} ${n.label}: ${e.message}`); continue; }
      if (!(Math.abs(v - n.v) <= n.tol)) { fail("numbers", `${n.v} ${n.label}: expr.ts gives ${v}`); continue; }
      if (!inLedger.some((h) => Math.abs(h - n.v) <= n.tol)) { fail("numbers", `${n.v} ${n.label} is not in the ledger or plan`); continue; }
      if (inShorts && !inShorts.some((h) => Math.abs(h - n.v) <= n.tol)) missShorts.push(`${n.v} ${n.label}`);
      numsOk++;
    }
    pass("numbers", `${numsOk}/${(expected.numbers || []).length} recomputed with expr.ts and found in the ledger`);
    if (inShorts) missShorts.length ? fail("numbers-shorts", `not in any written short: ${missShorts.join(", ")}`) : pass("numbers-shorts", "all in the written shorts");
    if (shorts) {
      for (const s of plan.shorts.filter((x) => x.fig && shorts[x.n])) if (/^\s*bar\s/m.test(String(shorts[s.n])) && s.pic !== "chart") fail("bar", `#${s.n} (fig=${s.fig}) draws bars`);
    } else diff.push("- not run: probs, bar-in-FIG (no written shorts)");
    md.push("## Fixture diff", "", ...diff, "");
  }

  // ----- chunk sizes and cost
  if (run.chunks && run.chunks.length) {
    md.push("## Chunks", "", "| # | pages | bytes | images |", "|---|---|---|---|");
    run.chunks.forEach((c, i) => {
      md.push(`| ${i + 1} | ${(c.pages || []).join(",")} | ${(c.bytes || 0).toLocaleString()} | ${c.images || 0} |`);
      if ((c.bytes || 0) > 1.4e6 * 1.1 || (c.images || 0) > 12) errors.push({ code: "chunk", msg: `chunk ${i + 1} is ${c.bytes} bytes / ${c.images} images (limit 1.4 MB / 12)` });
    });
    md.push("");
  }
  if (run.usage) {
    let usd = 0;
    md.push("## Cost", "", "| stage | usd | secs | cache read |", "|---|---|---|---|");
    for (const [k, u] of Object.entries(run.usage)) { usd += u.usd || 0; md.push(`| ${k} | ${(u.usd || 0).toFixed(4)} | ${u.secs ?? "-"} | ${u.cacheRead ?? "-"} |`); }
    const cap = 0.024 * (pages || 1);
    md.push("", `Total $${usd.toFixed(3)} (cap $${cap.toFixed(2)})`, "");
    if (usd > cap) errors.push({ code: "usd", msg: `run cost $${usd.toFixed(3)} > $${cap.toFixed(2)}` });
  }
  if (run.firstShortSecs != null && run.firstShortSecs > 120) errors.push({ code: "short1", msg: `short 1 took ${run.firstShortSecs}s (≤120 s)` });

  md.push("## Result", "", errors.length ? errors.map((e) => `- **${e.code}** ${e.msg}`).join("\n") : "- PASS", "");
  return { errors, codes: new Set(errors.map((e) => e.code)), md: md.join("\n"), cov };
}

function write(name, md) {
  try {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const f = path.join(OUT_DIR, `cov-${name}.md`);
    fs.writeFileSync(f, md);
    return f;
  } catch (e) {
    return `(not written: ${e.message})`;
  }
}

// ---------- v1 plans parse, print and brief exactly as at the merge-base with main ----------
async function v1Identity() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cov-head-"));
  // the baseline is where this branch left main (COV_BASE overrides), never HEAD itself: HEAD would compare the new code with itself
  let BASE = process.env.COV_BASE || "";
  for (const ref of ["origin/main", "main"]) {
    if (BASE) break;
    try { BASE = execFileSync("git", ["merge-base", "HEAD", ref], { cwd: ROOT, stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { /* next */ }
  }
  try {
    if (!BASE) throw new Error("no merge-base with origin/main or main (set COV_BASE)");
    for (const f of execFileSync("git", ["ls-tree", "--name-only", BASE, "lib/film/"], { cwd: ROOT }).toString().split("\n").filter((x) => x.endsWith(".ts")).map((x) => path.basename(x, ".ts"))) fs.writeFileSync(path.join(dir, f + ".ts"), execFileSync("git", ["show", `${BASE}:lib/film/${f}.ts`], { cwd: ROOT, maxBuffer: 1 << 26 }));
  } catch (e) {
    return { ok: false, msg: `could not read the baseline: ${e.message}` };
  }
  const H = await jiti.import(path.join(dir, "plan.ts"));
  const LIB = await jiti.import(path.join(ROOT, "lib/film/library.ts"));
  let n = 0;
  const bad = [];
  for (const s of LIB.BUILT_SERIES) {
    const t = s.planText;
    const a = H.parsePlan(t), b = P.parsePlan(t);
    n++;
    if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${s.id}: parsePlan differs`);
    if (H.planToText(a) !== P.planToText(b)) bad.push(`${s.id}: planToText differs`);
    const ua = H.usablePlan(a), ub = P.usablePlan(b);
    if (JSON.stringify(ua) !== JSON.stringify(ub)) bad.push(`${s.id}: usablePlan differs`);
    for (let k = 1; k <= ua.shorts.length; k++) if (JSON.stringify(H.briefOf(ua, k, "src")) !== JSON.stringify(P.briefOf(ub, k, "src"))) bad.push(`${s.id}: briefOf(${k}) differs`);
    if (P.checkSeries(b).length || P.checkCoverage(b).issues.length) bad.push(`${s.id}: v2 checks report on a v1 plan`);
  }
  fs.rmSync(dir, { recursive: true, force: true });
  return { ok: !bad.length, msg: bad.length ? bad.join("; ") : `${n} library plans identical to the main baseline (parse, print, usable, brief)` };
}

// ---------- main ----------
const args = process.argv.slice(2);
const nameAt = args.indexOf("--name");
const name0 = nameAt >= 0 ? args.splice(nameAt, 2)[1] : null;

if (args.length) {
  const run = JSON.parse(fs.readFileSync(args[0], "utf8"));
  const expected = args[1] ? JSON.parse(fs.readFileSync(args[1], "utf8")) : null;
  const name = name0 || path.basename(args[0]).replace(/\.json$/, "");
  const r = report(name, run, expected);
  console.log(`${r.errors.length ? "FAIL" : "PASS"} ${name}: ${P.coverageLine(r.cov)} → ${write(name, r.md)}`);
  r.errors.forEach((e) => console.log(`  ${e.code}: ${e.msg}`));
  process.exit(r.errors.length ? 1 : 0);
}

// self-test
let fails = 0;
const ok = (cond, what) => { console.log(`  ${cond ? "ok  " : "FAIL"} ${what}`); if (!cond) fails++; };
const read = (f) => fs.readFileSync(path.join(FIX, f), "utf8");
const expected = JSON.parse(read("9gang-expected.json"));
const ledgerText = read("9gang-ledger.txt");

console.log("9강 hand-made plan");
const good = report("9gang", { inventoryText: ledgerText, planText: read("9gang-plan.txt") }, expected);
console.log(`  ${P.coverageLine(good.cov)} → ${write("9gang", good.md)}`);
ok(good.errors.length === 0, `passes${good.errors.length ? ": " + good.errors.map((e) => `${e.code} ${e.msg}`).join(" | ") : ""}`);
ok(good.cov.stats.vitalCovered + good.cov.stats.vitalAppendix === good.cov.stats.vital, "100% of vital ITEMs");

console.log("9강 broken plan");
const broken = report("9gang-broken", { inventoryText: ledgerText, planText: read("9gang-plan-broken.txt") }, expected);
console.log(`  ${P.coverageLine(broken.cov)} → ${write("9gang-broken", broken.md)}`);
for (const c of ["C1", "C3", "C8"]) ok(broken.codes.has(c), `fails on ${c}`);
ok(broken.codes.has("R3"), "fails on R3 (bars on a figure short)");

console.log("ledger and plan parsing");
const L = LG.parseLedger(ledgerText);
ok(L.notes.length === 0, `ledger reads without notes${L.notes.length ? ": " + L.notes.map((x) => x.msg).join("; ") : ""}`);
ok(LG.checkInventory(L, { pages: 47, figures: [3, 16, 31, 40], blank: [26] }).ok, "checkInventory passes the 9강 ledger");
const holes = LG.checkInventory(LG.parseLedger(ledgerText.replace(/^FIG p\.31.*$/m, "").replace(/^ITEM i5 .*$/m, "")), { pages: 47, figures: [3, 16, 31, 40] });
ok(!holes.ok && holes.rerun.includes(31) && holes.rerun.includes(5) && holes.rerun.includes(26) === false, `checkInventory flags a missing FIG and an empty page (rerun ${holes.rerun.join(",")})`);
ok(sameSet(LG.parseLedger(LG.ledgerToText(L)).items.map((x) => x.id), L.items.map((x) => x.id)), "ledgerToText round-trips the ITEMs");
const plan = P.parsePlan(read("9gang-plan.txt"), ledgerText);
ok(P.isV2Plan(plan) && plan.look?.skin === "paper" && plan.accent === "chalk" && plan.bases?.length === 2 && plan.synth?.length === 3 && plan.terms?.length === 2 && plan.examStyle?.num === 0.5 && plan.appendix?.[0].items[0] === "i50", "v2 header lines (LOOK ACCENT BASE SYNTH TERM EXAMSTYLE APPENDIX)");
const s4 = plan.shorts[3];
ok(s4.pic === "curve" && s4.arc === "picture" && s4.lay === "full" && s4.base === "b1" && s4.fig === "p.16" && s4.open === "p.16" && s4.covers.length === 8 && s4.src === "13-16", "SHORT v2 fields (pic arc lay base fig open covers src)");
ok(P.usablePlan(plan).shorts.length === 16, "usablePlan keeps v2 shorts (no STEP lines)");
const again = P.parsePlan(P.planToText(plan), ledgerText);
ok(JSON.stringify(again) === JSON.stringify(plan), "planToText round-trips a v2 plan");
const b4 = P.briefOf(plan, 4, "[p.16]\n그림");
ok(/plot b1 xr=0\.\.2500/.test(b4.user) && /psum b1 tc oc\+hc/.test(b4.user) && b4.base?.startsWith("BASE b1") && /ITEM i18/.test(b4.user) && /FIG p\.16/.test(b4.user), "briefOf v2 carries the lowered BASE and the covered ITEM/FIG lines");
ok(b4.v2?.pic === "curve" && b4.v2?.fig === "p.16" && b4.v2?.symbols?.includes("D") && b4.v2?.formulas?.["Q^*"] === "sqrt(2*D*S/(h*C))" && b4.v2?.defs?.H === "h*C" && b4.v2?.mis?.length === 15, "briefOf v2 carries the lint context");
ok(/전 단위 vs 한계 할인/.test(P.briefOf(plan, 16).user), "briefOf v2 carries the SYNTH a short owns");
const noLedger = P.parsePlan(read("9gang-plan.txt"));
ok(!noLedger.ledger && !P.briefOf(noLedger, 4).v2 && P.checkCoverage(noLedger).skipped.length === 1, "without a ledger: v1 brief path, coverage skipped");

console.log("dry-run fixes (tolerant parsing, BASE forms, stricter study lint)");
{
  const S = await jiti.import(path.join(ROOT, "lib/film/script.ts"));
  const T = LG.parseLedger("- **ITEM** i1 ｜ p.3 ｜ kind=def ｜ w=5 ｜ vital ｜ 뜻 ｜ box=0,0,1,1\n2. SYMBOL h=보유비율[/년] unsure; D=수요[개/기간]\nBLANK p.1 | 표지\nBLANK p.2 (목차)\nEX: i1 | p.3 | a=1 | ans: b=2");
  ok(T.items[0]?.id === "i1" && T.items[0].w === 1.5 && T.blanks.join() === "1,2" && T.notes.length === 0, "ledger: bullets, bold, numbering, fullwidth bars, BLANK with a note, w from kind, EX without decision=");
  const h = T.symbols.find((x) => x.sym === "h");
  ok(h && h.unit === "/년" && h.unsure === true && h.name === "보유비율", "ledger: \"unsure\" after the unit marks the symbol and keeps the unit");
  const M = LG.mergeLedgers(["SYMBOL D=수요[개/기간]", "SYMBOL D=연간 수요[개/년]"]);
  ok(M.symbols[0].unit === "개/년", "mergeLedgers keeps the more specific unit");
  const pl = P.parsePlan(P.cleanPlan("```\n1. SERIES s\n- **SHORT** 1 ｜ t ｜ pic=curve ｜ covers=i1\n```"));
  ok(pl.series === "s" && pl.shorts[0]?.pic === "curve" && pl.shorts[0].covers?.[0] === "i1", "plan: fences, numbering, bullets, bold, fullwidth bars");
  const bl = 'BASE b2 plot xr=0..20000 yr=340000..380000 xl="Q" yl="C" fns=t0:"1e6/x+3*x"@0..4999;t1:"1e6/x+2*x"@5000..;mc:flat 6000000';
  const low = S.lowerBase(bl);
  ok(low[1] === 'pfn b2 t0 "1e6/x+3*x" range=0..4999 c=ink' && low[2] === 'pfn b2 t1 "1e6/x+2*x" range=5000.. c=ink' && low[3] === "pflat b2 mc 6000000 c=grey ybreak", "BASE pieces (@a..b) and flat lines lower to range= and pflat … ybreak");
  const step = P.checkSeries(P.parsePlan('SERIES s\nBASE b2 plot xr=0..20000 yr=0..9 xl="Q" yl="C" fns=t0:"x";t1:"x"\nSHORT 1 | t | pic=step | arc=worked | lay=full | base=b2 | covers=i1'));
  ok(step.some((i) => i.level === "error" && i.code === "base"), "checkSeries: a step BASE without ranges is an error");
  const bl1 = 'BASE b1 plot xr=0..2500 yr=0..250000 xl="Q" yl="C" fns=oc:"48e6/x";mc:"6000000"';
  const sc = (lines) => S.parseScript("TITLE x\n#1 | s\n" + lines.join("\n")).script;
  ok(S.lintBase(sc(["plot b1 xr=0..2500 yr=0..250000 xl=\"Q\" yl=\"C\" textbook", 'pfn b1 oc "48e6/x" c=S', 'pfn b1 mc "6000000" c=grey']), bl1).length === 0, "a constant pfn above the axes is drawn as pflat … ybreak and keeps the BASE");
  ok(S.lintBase(sc(["plot b1 xr=0..2500 yr=0..250000 xl=\"Q\" yl=\"C\" textbook", 'pfn b1 oc "48e6/x" c=S']), bl1).some((i) => /missing/.test(i.msg)), "lintBase: a dropped BASE line is an error");
}

console.log("C4–C7 on written shorts");
const shortText = `TITLE x\n#1 | s\nplot b1 xr=0..2500 yr=0..250000\neq e "Q^* = sqrt(2*D*S/(H*Z))"\n=== STUDY\nEXPLAIN why=주문비는 횟수×1회비용\nQUIZ | kind=mcq | q | a | b\n`;
const withShorts = P.checkCoverage(plan, L, { pages: 47, shorts: { 4: shortText, 5: shortText, 6: shortText } });
const codes = new Set(withShorts.issues.map((i) => i.code));
ok(codes.has("C7") && withShorts.issues.some((i) => i.code === "C7" && /Z/.test(i.msg) && !/\bQ\^\*|\bD\b/.test(i.msg.split("기호")[1])), "C7 flags an eq symbol that is not in SYMBOL");
ok(codes.has("C5") && codes.has("C6") && codes.has("C4"), "C4 why, C5 numbers, C6 skills report on thin shorts");

console.log("teaching checks (1201B dry runs: 인적자원관리, 파생상품)");
{
  const C = await jiti.import(path.join(ROOT, "lib/film/core.ts"));
  const S2 = await jiti.import(path.join(ROOT, "lib/film/script.ts"));
  const items = [{ id: "i21a", kind: "def", vital: true, text: "Hold-up problem: 한쪽이 투자한 뒤 다른 쪽이 계약을 다시 협상하려는 유혹을 받으면, 재협상 위험 때문에 투자가 이뤄지지 않을 수 있다" }];
  const raw = (say, ans, study) => `TITLE x\nGOAL 둘은 교육을 아예 안 한다\n#1 | ${say}\nnode a "회사"\n#2 | 그래서 *나눠* 내요\nnode b "직원"\n=== STUDY\n${study}\nQUIZ | kind=recall | 왜? | rubric=a;b | ref=p.21\nMIS M-a | p.21 | 한쪽이 다 내면 된다 | 상대가 관계를 깬다 | 나눠 낸다\n`;
  const q1 = "QUIZ | kind=mcq | Hold-up이란? | 재협상 위험 때문에 투자가 안 될 수 있다 | 한쪽이 다 낸다 @M-a | 계약서가 없다 | ref=p.21 | why=…";
  const issues = (say, study) => C.lintTeach(S2.parseScript(raw(say, "", study)).script, { study: true, items });
  const bad = issues("먼저 낸 쪽이 *발목* 잡혀요", q1), codes2 = new Set(bad.map((i) => i.code + ":" + i.level));
  ok(codes2.has("define:error"), "a vital definition shown only as a metaphor is an error");
  ok(codes2.has("mis-tag:error"), "an mcq wrong choice without @M-id is an error in a writer short");
  ok(codes2.has("hedge:warn"), "아예 where the material says \"수 있다\" is a warning");
  const good2 = issues("투자 뒤 상대가 *계약을 다시 협상*하려 할 수 있어요 (재협상 위험)", q1.replace("계약서가 없다 |", "계약서가 없다 @M-a |"));
  ok(!good2.some((i) => (i.code === "define" || i.code === "mis-tag") && i.level === "error"), "the defining clause on screen and every wrong choice tagged pass");
  ok(good2.some((i) => i.code === "mis-tag" && /share/.test(i.msg)) && good2.some((i) => i.code === "mis-fit"), "two choices on one MIS, and a MIS line that never names its choice, are warnings");
  ok(C.unknownEqSymbols("Payoff = max(S_T - K, 0) + tv", ["S_T", "K"]).join() === "Payoff,tv", "one eq symbol rule: word symbols (Payoff, tv) must be in SYMBOL");
  ok(C.fmtV(-1e-12, 0) === "0" && C.fmtV(-0.00001, 2) === "0.00" && C.fmtV(-3, 0) === "-3", "−0 reads 0 in labels");
  const fit = C.lint(S2.parseScript('TITLE x\nGIVEN 220=K; 15.75=c\n#1 | s\nplot p xr=200..260 yr=0..50 xl="S" yl="C" textbook\npfn p mk "((x-220)+sqrt((x-220)^2+362.25))/2" c=blue "시장가격"\n#2 | t\npfn p sk "((x-220)+sqrt((x-220)^2+400))/2" c=blue "개형"\n').script, { v2: { study: true, pic: "curve" } });
  ok(fit.filter((i) => i.code === "fn-num").length === 1 && /362\.25/.test(fit.find((i) => i.code === "fn-num").msg), "a fitted constant in pfn is flagged; a curve labelled 개형 is not");
}

console.log("v1 identity");
const v1 = await v1Identity();
ok(v1.ok, v1.msg);

console.log(fails ? `\n${fails} check(s) failed` : "\nall coverage checks passed");
process.exit(fails ? 1 : 0);
