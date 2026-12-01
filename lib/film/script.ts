// The scene notation ("대본 표기"): a compact text form of a scene script.
// The model writes this instead of JSON, which costs about half the output tokens for the same film.
// parseScript() turns it into the Script the engine plays, toText() writes a Script back, applyPatch() merges a repair.
import type { Script, Beat, Action, Plan, Issue, Props, Quiz, Problem, ProbStep, Explain, Mis } from "./core";
import { COLS, ROWS, hangOf, dotsDims, approxW } from "./core";
import { dict } from "./ease";
import { compile, tryEval } from "./expr";
import { ICONS } from "./icons";

/** The unit an object's number carries, the number itself, and the words written on the object (a label may name another number with its own unit). */
export interface UnitOf { pre?: string; suf?: string; v?: number; texts?: string[] }
export interface Ctx { grid?: Record<string, [number, number]>; units?: Record<string, UnitOf>; time?: boolean }
export interface Parsed { script: Script; issues: Issue[]; labels: string[]; dels: string[]; has: Record<string, boolean>; grid: Record<string, [number, number]>; units: Record<string, UnitOf> }
/** How much room a thing needs above and below the line of its row. A circle with a caption is the default; tall things (a balance, a dot grid, a table, a plot) hang down from the row, a bar stands up on it. */
export type Reach = Record<string, { up: number; down: number }>;
const UP = 105, DOWN = 145, TOP = 535;
const BAR_TOP = 300;
/** Pixels per unit of value for the bars of one short. */
const barUnit = (values: number[]) => { const top = Math.max(0, ...values.map((v) => Math.abs(v) || 0)); return top > 0 ? BAR_TOP / top : 1; };
/** A place written as "x,y" before the value (the parser reads a bare "880,1430" as a position; toText writes one for a thing it has seated) is not the value. */
/** "1,000" is a thousand written with its comma, not the place x 1, y 0: a place that would sit off the left edge or up in the sentence is read as a number */
const groupedNum = (s: string): boolean => { const m = /^(\d{1,3}),(\d{3})$/.exec(s.trim()); return !!m && (+m[1] < 36 || +m[2] < 300); };
const noPos = (rest: string) => rest.replace(/^\s*(-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?)(?=\s|$)/, (all, xy, at: number, whole: string) => (groupedNum(xy) || (/^\d{1,3},\d{3}$/.test(xy) && !/\d/.test(whole.slice(at + all.length).replace(/"[^"]*"|[A-Za-z_]\w*=\S*/g, ""))) ? all : ""));
/** The largest value each bar ever takes (the line that adds it and every "set" after). */
export function barValues(text: string): Record<string, number> {
  const out: Record<string, number> = dict();
  for (const raw of String(text || "").split("\n")) {
    const m = /^\s*(bar|set)\s+([A-Za-z_]\w*)\b(.*)$/.exec(raw);
    if (!m || (m[1] === "set" && out[m[2]] == null)) continue;
    const v = /^\s*[^\d\s"=-]*(-?\d[\d,]*(?:\.\d+)?)/.exec(noPos(m[3]));
    out[m[2]] = Math.max(out[m[2]] || 0, v ? Math.abs(parseFloat(v[1].replace(/,/g, ""))) : 0);
  }
  return out;
}
/** Read every line once to learn which ids are tall, before any seat is given out. */
export function reachOf(text: string): Reach {
  const out: Reach = dict(), bars: Record<string, { v: number; scale: number }> = dict();
  for (const raw of String(text || "").split("\n")) {
    const m = /^\s*(scale|dots|plot|table|bar|set|page)\s+([A-Za-z_]\w*)\b(.*)$/.exec(raw);
    if (!m) continue;
    const type = m[1], id = m[2], rest = m[3], num = (key: string) => { const q = new RegExp("\\b" + key + "\\s*=\\s*(-?\\d+(?:\\.\\d+)?)").exec(rest); return q ? parseFloat(q[1]) : NaN; };
    if (type === "scale") out[id] = { up: UP, down: 325 };
    else if (type === "page") { const w = num("w") || 900; out[id] = { up: UP, down: Math.min(1000, w / 1.414) + 15 }; }
    else if (type === "dots") { const h = dotsDims({ n: num("n") || 100 }).h; out[id] = { up: UP, down: h + 11 }; }
    else if (type === "plot") { const h = num("h") || 560; out[id] = { up: 155, down: h + 15 }; }
    else if (type === "table") { const q = /rows\s*=\s*"([^"]*)"/.exec(rest), n = q ? q[1].split("/").length : 2, head = /cols\s*=/.test(rest) ? 1 : 0, rh = num("rowH") || 112; out[id] = { up: UP, down: rh * (n + head) - 55 }; }
    else if (type === "bar" || (type === "set" && bars[id])) {
      const v = /^\s*[^\d\s"=-]*(-?\d[\d,]*(?:\.\d+)?)/.exec(noPos(rest)), b = bars[id] || (bars[id] = { v: 0, scale: 1 });
      if (v) b.v = Math.max(b.v, Math.abs(parseFloat(v[1].replace(/,/g, ""))));
      out[id] = { up: UP, down: DOWN };
    }
  }
  // bars share one measure: the tallest bar of the short stands BAR_TOP high and the others in proportion
  const unit = barUnit(Object.keys(bars).map((k) => bars[k].v));
  Object.keys(bars).forEach((k) => { out[k] = { up: Math.max(UP, bars[k].v * unit + 95), down: DOWN }; });
  // a tag above or below a thing that fills its row needs room of its own: the row grows by one tag
  const done = new Set<string>();
  for (const raw of String(text || "").split("\n")) {
    const m = /^\s*note\s+[A-Za-z_]\w*\s+@?([A-Za-z_]\w*)\b(.*)$/.exec(raw);
    if (!m || !out[m[1]] || bars[m[1]]) continue;
    const side = /\btop\b/.test(m[2].replace(/"[^"]*"/g, "")) ? "up" : "down";
    if (done.has(m[1] + side)) continue;
    done.add(m[1] + side); out[m[1]][side] += 95;
  }
  return out;
}
/**
 * Room a circle needs above and below its centre (r up, r plus its caption down; a caption set later counts too),
 * so that two of them one row apart in the same column of a time axis do not touch. Used by the row reading under TIME only: films drawn
 * before it keep their seats.
 */
export function circleReach(text: string, reach: Reach): Reach {
  const out: Reach = dict(), rad: Record<string, number> = dict(), cap = new Set<string>();
  Object.keys(reach).forEach((k) => { out[k] = { ...reach[k] }; });
  for (const raw of String(text || "").split("\n")) {
    const m = /^\s*(node|set)\s+([A-Za-z_]\w*)\b(.*)$/.exec(raw);
    if (!m || (m[1] === "set" && rad[m[2]] == null)) continue;
    const r = /(?:^|\s)r=(\d+(?:\.\d+)?)/.exec(m[3].replace(/"[^"]*"/g, ""));
    if (m[1] === "node") rad[m[2]] = r ? +r[1] : 80;
    if (/(?:^|\s)cap=/.test(m[3])) cap.add(m[2]);
  }
  Object.keys(rad).forEach((id) => {
    const o = out[id] || (out[id] = { up: UP, down: DOWN });
    o.up = Math.max(o.up, rad[id] + 6); o.down = Math.max(o.down, rad[id] + (cap.has(id) ? 66 : 0) + 10);
  });
  return out;
}
const PLACED_T = ["node", "box", "icon", "num", "bar", "text", "table", "plot", "scale", "dots", "eq", "page"];
/** Read every line once to learn in which scenes each placed thing is on screen (first scene, last scene), before any seat is given out. */
export function lifeOf(text: string): Record<string, { a: number; b: number; ord: number }> {
  const out: Record<string, { a: number; b: number; ord: number }> = dict();
  let n = 0, ord = 0;
  for (const raw of String(text || "").split("\n")) {
    const line = raw.trim();
    if (line[0] === "#") { n++; continue; }
    const m = n ? /^([a-z]+)\s*(.*)$/.exec(line) : null;
    if (!m) continue;
    const op = m[1], rest = m[2];
    if (PLACED_T.includes(op)) { const id = /^([A-Za-z_]\w*)/.exec(rest); if (id) { if (out[id[1]]) out[id[1]].b = Infinity; else out[id[1]] = { a: n, b: Infinity, ord: ord++ }; } }
    else if (op === "del") rest.split(/[\s,]+/).forEach((id) => { if (out[id] && out[id].b === Infinity) out[id].b = n; });
    else if (op === "clear" || op === "keep") {
      const ids = rest.replace(/\bkeep\s*=\s*/, " keep ").split(/[\s,]+/).filter(Boolean), named = ids.filter((x) => x !== "keep" && x !== "except");
      if (op === "clear" && named.length === ids.length && named.length) named.forEach((id) => { if (out[id] && out[id].b === Infinity) out[id].b = n; });
      else Object.keys(out).forEach((id) => { if (!named.includes(id) && out[id].b === Infinity) out[id].b = n; });
    }
  }
  return out;
}
/** "GRID s / u d / fu fd / k": the seats of the picture, row by row from the top. One thing in a row sits in the middle, two sit left and right, three across; "-" leaves a seat empty. A row with a tall thing takes the room it needs and the rows under it move down. */
export function gridSeats(line: string, reach: Reach = dict()): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = dict();
  let y = 0, prevDown = 0, r = 0;
  for (const row of String(line || "").split("/")) {
    const ids = row.trim().split(/[\s,]+/).filter(Boolean), cols = ids.length === 1 ? ["M"] : ids.length === 2 ? ["L", "R"] : ["A", "B", "C"];
    if (r >= 6) break;
    if (r > 0 && prevDown > DOWN && ids.length > 0 && ids.every((id) => id === "-")) continue; // an empty row left under a tall thing: the tall row already took that room
    const up = Math.max(UP, ...ids.map((id) => (reach[id] ? reach[id].up : UP))), down = Math.max(DOWN, ...ids.map((id) => (reach[id] ? reach[id].down : DOWN)));
    y = r === 0 ? TOP + up : y + prevDown + up;
    ids.slice(0, 3).forEach((id, k) => { if (/^[A-Za-z_]\w*$/.test(id)) out[id] = [COLS[cols[k]], y]; });
    prevDown = down; r++;
  }
  return out;
}
/** "TIME 오늘 | 3개월 뒤" with "GRID s / u d": the groups of GRID are stages in time order, seated as columns from left to right over a time axis.
 *  The ids of a group stack from the top; a group with fewer seats than the tallest one is centred beside it, so a tree opens from the middle
 *  (s sits halfway between u and d). "-" leaves a seat empty. Rows take the room their tallest thing needs, as in gridSeats. */
export const TIME_XS: Record<number, number[]> = { 1: [540], 2: [290, 790], 3: [200, 540, 880], 4: [165, 415, 665, 915] };
export function timeSeats(line: string, reach: Reach = dict()): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = dict();
  const groups = String(line || "").split("/").map((g) => g.trim().split(/[\s,]+/).filter(Boolean).slice(0, 4)).slice(0, 4), xs = TIME_XS[groups.length] || TIME_XS[4];
  const R = Math.max(1, ...groups.map((g) => g.length));
  const at: { id: string; c: number; f: number }[] = [];
  groups.forEach((g, c) => g.forEach((id, j) => at.push({ id, c, f: (R - g.length) / 2 + j })));
  const up = (id: string) => (reach[id] ? reach[id].up : UP), down = (id: string) => (reach[id] ? reach[id].down : DOWN);
  // a thing halfway between two rows needs room in both
  const ys: number[] = [];
  let prevDown = 0;
  for (let r = 0; r < R; r++) {
    const here = at.filter((a) => a.id !== "-" && Math.abs(a.f - r) <= 0.5);
    const u = Math.max(UP, ...here.map((a) => up(a.id)));
    ys.push(r === 0 ? TOP + u : ys[r - 1] + prevDown + u);
    prevDown = Math.max(DOWN, ...here.map((a) => down(a.id)));
  }
  const yAt = (f: number) => { const a = Math.floor(f), b = Math.min(R - 1, Math.ceil(f)); return ys[a] + (ys[b] - ys[a]) * (f - a); };
  at.forEach((a) => { if (/^[A-Za-z_]\w*$/.test(a.id)) out[a.id] = [xs[a.c], Math.round(yAt(a.f))]; });
  return out;
}
/** The same picture when GRID has more groups than TIME has stages: then a group cannot be a stage, so each group is a row from the top
 *  and its k-th seat stands in the k-th stage ("-" leaves a seat empty). A model that writes straight through often lays a time picture out this way. */
export function timeRowSeats(line: string, stages: number, reach: Reach = dict()): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = dict(), xs = TIME_XS[stages] || TIME_XS[4];
  let y = 0, prevDown = 0, r = 0;
  for (const row of String(line || "").split("/")) {
    const all = row.trim().split(/[\s,]+/).filter(Boolean), ids = all.slice(0, all.length > xs.length ? 3 : xs.length), real = ids.filter((id) => id !== "-");
    if (!ids.length) continue;
    if (r >= 6) break;
    if (r > 0 && prevDown > DOWN && !real.length) continue; // an empty row left under a tall thing: the tall row already took that room
    const up = Math.max(UP, ...real.map((id) => (reach[id] ? reach[id].up : UP))), down = Math.max(DOWN, ...real.map((id) => (reach[id] ? reach[id].down : DOWN)));
    y = r === 0 ? TOP + up : y + prevDown + up;
    // a row with more seats than stages holds no stage (results side by side above the axis): it spreads across the screen as a plain row does
    const across = ids.length > xs.length ? ["A", "B", "C"].map((c) => COLS[c]) : null;
    ids.forEach((id, k) => { if (/^[A-Za-z_]\w*$/.test(id)) out[id] = [across ? across[k] : xs[k], y]; });
    prevDown = down; r++;
  }
  return out;
}
/** The pairs an arrow or line of the script joins ("arrow a s>u"), read once before any seat is given out. */
export function linksOf(text: string): [string, string][] {
  const out: [string, string][] = [];
  for (const raw of String(text || "").split("\n")) {
    const m = /^\s*(?:arrow|line)\s+[A-Za-z_]\w*\s+@?([A-Za-z_]\w*)-*>@?([A-Za-z_]\w*)(?:\s|$)/.exec(raw);
    if (m) out.push([m[1], m[2]]);
  }
  return out;
}
/** The stage a thing names in its own words: a caption or a pillar's name that holds exactly one stage label ("1일에 산 노트" over TIME 1일 | 10일 | 월말).
 *  Read from the line that adds the thing; a caption that names two stages says nothing. */
export function stageHints(text: string, stages: string[]): Record<string, number> {
  const out: Record<string, number> = dict(), done = new Set<string>(), flat = (s: string) => s.replace(/\s/g, "");
  const labels = stages.map(flat), order = labels.map((_, k) => k).sort((a, b) => labels[b].length - labels[a].length); // the longest first: "11년 뒤" is not "1년 뒤"
  for (const raw of String(text || "").split("\n")) {
    const m = /^\s*(node|box|icon|num|text|bar)\s+([A-Za-z_]\w*)\b(.*)$/.exec(raw);
    if (!m || done.has(m[2])) continue;
    done.add(m[2]);
    let words = flat((m[3].match(/"[^"]*"|“[^”]*”/g) || []).join(" "));
    const found: number[] = [];
    for (const k of order) if (labels[k] && words.includes(labels[k])) { found.push(k); words = words.split(labels[k]).join(" "); }
    if (found.length === 1) out[m[2]] = found[0];
  }
  return out;
}
/**
 * How a GRID line is meant over a time axis. The notation writes rows, each with one seat per stage from left to right; films written before
 * that (bino-1) give one group per stage, stacked from the top; and a tree is often written path by path ("s / u gu / d gd"). The script's
 * own arrows tell: they run from one stage to the next. Of the readings that seat every id, the one with the most arrows going exactly one
 * stage to the right wins, then the one that leaves fewer stages empty; on a tie the rows of the notation win, then the groups.
 * "depth" (a tree read along its arrows) is a candidate only when every id of GRID is joined by an arrow, the depths fill the stages exactly,
 * and no reading of the line as written already sends every arrow forward in time. Before the arrows are asked, the things' own words are:
 * see stageHints.
 * Returns the reading and the GRID line to seat it with (column form for timeSeats; rows keep their own line for timeRowSeats).
 */
export function timeReading(line: string, stages: number, links: [string, string][], bars: Set<string> = new Set(), hints: Record<string, number> = dict()): { kind: "stage" | "rows" | "depth"; line: string } | null {
  const parts = String(line || "").split("/").map((g) => g.trim().split(/[\s,]+/).filter(Boolean)).filter((g) => g.length);
  const ids = parts.flat().filter((id) => /^[A-Za-z_]\w*$/.test(id)), inGrid = new Set(ids);
  const cand: { kind: "stage" | "rows" | "depth"; col: Record<string, number>; line: string }[] = [];
  const colOf = (groups: string[][]) => { const c: Record<string, number> = dict(); groups.forEach((g, k) => g.forEach((id) => { if (inGrid.has(id) && c[id] == null) c[id] = k; })); return c; };
  // a row longer than the stages is read across the screen (see timeRowSeats), but never a row of pillars: those stand on their stage
  if (parts.every((g) => g.length <= stages || (g.length <= 3 && !g.some((id) => bars.has(id))))) {
    const c: Record<string, number> = dict();
    parts.forEach((g) => { if (g.length <= stages) g.forEach((id, k) => { if (inGrid.has(id) && c[id] == null) c[id] = k; }); });
    cand.push({ kind: "rows", col: c, line });
  }
  if (parts.length === stages) cand.push({ kind: "stage", col: colOf(parts), line });
  const tree = links.filter(([a, b]) => inGrid.has(a) && inGrid.has(b) && a !== b);
  const joined = new Set(tree.flat());
  // a reading that seats every id and sends every arrow on in time is what was written ("one thing pays out at two times" skips a stage): the depths are not asked then
  const forward = cand.some((c) => ids.every((id) => c.col[id] != null) && tree.every(([a, b]) => c.col[b] > c.col[a]));
  if (!forward && tree.length && ids.every((id) => joined.has(id))) {
    // depth along the arrows: a root has no arrow coming in; a thing is one deeper than the deepest thing pointing at it
    const depth: Record<string, number> = dict();
    let ok = true;
    const walk = (id: string, seen: Set<string>): number => {
      if (depth[id] != null) return depth[id];
      if (seen.has(id)) { ok = false; return 0; }
      seen.add(id);
      const ins = tree.filter(([, b]) => b === id).map(([a]) => walk(a, seen) + 1);
      seen.delete(id);
      return (depth[id] = ins.length ? Math.max(...ins) : 0);
    };
    ids.forEach((id) => walk(id, new Set()));
    const deep = Math.max(...ids.map((id) => depth[id]));
    if (ok && deep + 1 === stages) {
      const groups: string[][] = Array.from({ length: stages }, () => []);
      ids.forEach((id) => { if (!groups[depth[id]].includes(id)) groups[depth[id]].push(id); });
      if (groups.every((g) => g.length && g.length <= 3)) cand.push({ kind: "depth", col: colOf(groups), line: groups.map((g) => g.join(" ")).join(" / ") });
    }
  }
  if (!cand.length) return null;
  // the things' own words come before the arrows: when one reading contradicts no caption that names a stage and every other reading contradicts two or more, that reading is meant
  const told = Object.keys(hints).filter((id) => inGrid.has(id)), against = (c: { col: Record<string, number> }) => told.filter((id) => c.col[id] != null && c.col[id] !== hints[id]).length;
  const clean = cand.filter((c) => against(c) === 0);
  if (told.length && clean.length === 1 && cand.every((c) => c === clean[0] || against(c) >= 2)) return { kind: clean[0].kind, line: clean[0].line };
  const score = (c: { col: Record<string, number> }) => [tree.filter(([a, b]) => c.col[b] - c.col[a] === 1).length, new Set(Object.keys(c.col).map((k) => c.col[k])).size];
  let best = cand[0], bs = score(best);
  for (const c of cand.slice(1)) { const s = score(c); if (s[0] > bs[0] || (s[0] === bs[0] && s[1] > bs[1])) { best = c; bs = s; } }
  return { kind: best.kind, line: best.line };
}
/** How far under its row line a thing reaches with its caption: the line of the time axis goes 40 under the lowest of these.
 *  A bar with no name under it stands on its row line, so the axis goes right there and the bar stands on the axis. */
const footOf = (type: string, reachDown: number, named: boolean) => (type === "bar" ? (named ? 84 : -40) : type === "node" || type === "icon" || type === "box" || type === "num" || type === "text" ? Math.min(reachDown, DOWN) : reachDown);

const ICON_ALIAS: Record<string, string> = dict({ stock: "trendup", share: "trendup", shares: "trendup", graph: "chart", option: "ticket", call: "ticket", put: "ticket", coupon: "ticket", voucher: "ticket", bond: "receipt", loan: "handshake", cash: "money", bill: "money", bills: "money", safe: "vault", deposit: "piggy", savings: "piggy", exporter: "factory", importer: "store", seller: "person", buyer: "person", customer: "person", user: "person", man: "person", woman: "person", worker: "person", investor: "person", team: "people", group: "people", crowd: "people", company: "office", firm: "office", corp: "office", court: "gavel", law: "gavel", judge: "gavel", insurance: "shield", insurer: "umbrella", port: "anchor", vessel: "ship", boat: "ship", cargo: "container", goods: "box", package: "box", parcel: "box", product: "box", letter: "mail", email: "mail", document: "doc", paper: "doc", file: "doc", invoice: "receipt", time: "clock", date: "calendar", home: "house", shop: "store", market: "store", world: "globe", earth: "globe", location: "pin", question: "q", warning: "warn", alert: "warn", ok: "check", no: "x", cross: "x", light: "idea", bulb: "idea", lightbulb: "idea", calculator: "calc", school: "cap", graduation: "cap", pen: "pencil", computer: "laptop", pc: "laptop", mobile: "phone", smartphone: "phone", message: "chat", speech: "chat", thumbsup: "like", thumbsdown: "dislike", happy: "smile", unhappy: "sad", food: "burger", drink: "coffee", clothes: "shirt", fruit: "apple", water: "drop", rain: "cloud", temperature: "thermo", hospital: "medical", doctor: "medical", medicine: "pill", test: "flask", lab: "flask", science: "atom", cpu: "chip", database: "db", server: "db", setting: "gear", settings: "gear", tool: "wrench", tools: "wrench", layers: "stack", energy: "bolt", power: "plug", sport: "ball", photo: "camera", gold: "medal", prize: "trophy", win: "trophy", present: "gift", random: "dice", chance: "dice", probability: "dice", balance: "scale", weight: "scale", security: "lock", protect: "shield", risk: "warn", profit: "trendup", loss: "trenddown", rise: "up", fall: "down", increase: "up", decrease: "down", tax: "percent", rate: "percent", interest: "percent", discount: "tag", price: "tag", sale: "tag", shopping: "cart", delivery: "truck", transport: "truck", flight: "plane", airplane: "plane", rail: "train", bicycle: "bike", launch: "rocket", goal: "target", aim: "target", award: "medal", love: "heart", hot: "fire", fast: "bolt", identity: "id", passport: "id", license: "cert", certificate: "cert", seal: "stamp", approve: "stamp", signature: "sign", agreement: "handshake", deal: "handshake", trade: "handshake", exchange: "handshake", deadline: "hourglass", wait: "hourglass", stopwatch: "timer", apartment: "building", tower: "building", town: "city", country: "flag", nation: "flag", government: "building", customs: "building", account: "wallet", pay: "card", payment: "card", credit: "card", atm: "bank", piggybank: "piggy", treasure: "vault", krw: "won", usd: "dollar", currency: "coins", weather: "cloud", ice: "snow", cold: "snow", gene: "dna", cell: "atom", molecule: "atom", chemistry: "flask", ai: "robot", bot: "robot", mind: "brain", think: "brain", view: "eye", look: "eye", find: "search", magnifier: "search", newspaper: "news", announce: "megaphone", ad: "megaphone", song: "music", sound: "music", charge: "battery", block: "cube", piece: "puzzle", attract: "magnet", study: "book", textbook: "book", read: "book", write: "pencil", exam: "pencil", learner: "student", teacher: "person", professor: "person" });
interface Tok { s: string; q: boolean; k?: string }
const POS = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/;
const NUM = /^-?\d+(?:\.\d+)?$/;
/** a grid slot: column letter (A B C for three across, L R for two, M for one) and row 1 to 5 */
const SLOT = /^([ABCLRM])([1-5])$/;
const slotXY = (s: string): [number, number] | null => { const m = SLOT.exec(s); return m ? [COLS[m[1]], ROWS[+m[2] - 1]] : null; };
const slotName = (x: unknown, y: unknown): string | null => { const r = ROWS.indexOf(Number(y)); if (r < 0) return null; const c = ["M", "L", "R", "A", "C"].find((k) => COLS[k] === Number(x)); return c ? c + (r + 1) : null; };
const VAL = /^([^\d\s"=<>@-]*)(-?\d[\d,]*(?:\.\d+)?)([^\d\s"=<>@]*)$/;
const KV = /^([A-Za-z_][A-Za-z0-9_]*)=(.+)$/;
const ASCII = /^[\x00-\x7f]*$/;
const COLORS = new Set(["ink", "blue", "yellow", "pale", "grey", "gray", "green", "red", "white"]);
const SIDES = new Set(["left", "right", "top", "bottom"]);
const TONES = new Set(["solid", "soft"]);
const OPEN = '"“', CLOSE = '"”';
const ALIAS: Record<string, string> = dict({ c: "color", v: "value", col: "color", colour: "color", text: "str", caption: "cap" });
const TEXTKEYS = new Set(["cap", "sub", "badge", "str", "why", "next", "xl", "yl", "suf", "pre", "q", "left", "right"]);

function tokens(line: string): Tok[] {
  const out: Tok[] = [], n = line.length;
  let i = 0;
  const endQ = (from: number) => { let j = from + 1; while (j < n && !CLOSE.includes(line[j])) j++; return j; };
  while (i < n) {
    while (i < n && /\s/.test(line[i])) i++;
    if (i >= n) break;
    if (OPEN.includes(line[i])) { const j = endQ(i); out.push({ s: line.slice(i + 1, j), q: true }); i = j + 1; continue; }
    let j = i;
    while (j < n && !/\s/.test(line[j]) && !OPEN.includes(line[j])) j++;
    const word = line.slice(i, j);
    if (j < n && OPEN.includes(line[j]) && /^[A-Za-z_][A-Za-z0-9_]*=$/.test(word)) { const e = endQ(j); out.push({ s: line.slice(j + 1, e), q: true, k: word.slice(0, -1) }); i = e + 1; continue; }
    const m = KV.exec(word);
    if (m) out.push({ s: m[2], q: false, k: m[1] }); else out.push({ s: word, q: false });
    i = j;
  }
  // an unquoted text value that has spaces: key=지금 주가  ->  key="지금 주가"
  for (let a = 0; a < out.length; a++) {
    const t = out[a];
    if (t.k && !t.q && TEXTKEYS.has(ALIAS[t.k] || t.k)) {
      while (a + 1 < out.length && !out[a + 1].k && !out[a + 1].q && !POS.test(out[a + 1].s) && !ASCII.test(out[a + 1].s)) { t.s += " " + out[a + 1].s; out.splice(a + 1, 1); }
    }
  }
  // key=value pairs land on a plain object of properties, where this one key would replace the object's prototype
  return out.filter((t) => t.k !== "__proto__");
}

const num = (s: string) => parseFloat(s.replace(/,/g, ""));
const list = (s: string) => s.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);
function kvValue(k: string, t: Tok): unknown {
  const s = t.s;
  if (k === "keep" || k === "between") return list(s);
  if (k === "xr" || k === "yr") return s.split(/\.\.|,|~/).map(num);
  if (k === "xt" || k === "yt") return list(s).map(num);
  if (k === "cols") return s.split("|").map((x) => x.trim());
  if (k === "rows") return s.split(/\s*(?:\/|;)\s*/).filter(Boolean).map((r) => r.split("|").map((x) => x.trim()));
  if (k === "hi") return s.split(/[;\s]+/).filter(Boolean).map((p) => p.split(/[,.]/).map(num));
  if (!t.q && NUM.test(s)) return parseFloat(s);
  if (!t.q && (s === "true" || s === "false")) return s === "true";
  return s;
}
function setValue(p: Props, s: string): boolean {
  const m = VAL.exec(s);
  if (!m) return false;
  p.value = num(m[2]);
  // a value that brings its own minus drops the plus it replaces ("set g -10,000원" on "+10,000원" is not "+-10,000원"); what the value
  // it replaces showed before its number is settled where that value is known (see "the sign of the value a set replaces")
  if (m[1] || (p.value as number) < 0) p.pre = m[1];
  if (m[3]) p.suf = m[3];
  const d = (m[2].split(".")[1] || "").length;
  if (d > 4) p.dec = d;
  return true;
}
function link(p: Props, s: string): boolean {
  const k = s.indexOf(">");
  if (k <= 0 || k === s.length - 1) return false;
  const a = s.slice(0, k).replace(/-+$/, ""), b = s.slice(k + 1), pa = POS.exec(a), pb = POS.exec(b);
  if (pa && pb) { p.x = +pa[1]; p.y = +pa[2]; p.x2 = +pb[1]; p.y2 = +pb[2]; } else { p.from = a; p.to = b; }
  return true;
}
const CALC_OP: Record<string, string> = dict({ "*": "×", x: "×", X: "×", "×": "×", "/": "÷", "÷": "÷" });
const sameNum = (a: number, b: number) => Math.abs(a - b) <= 0.005 * Math.max(1, Math.abs(b));
/** Units a label may write right after a number, longest first. Only these are read, so a word that merely follows a number is never taken for a unit. */
const UNIT_WORDS = ["퍼센트", "만원", "억원", "천원", "조원", "달러", "센트", "유로", "위안", "개월", "주일", "시간", "분기", "배럴", "리터", "원", "엔", "%p", "%", "년", "월", "일", "분", "초", "주", "개", "벌", "명", "대", "권", "장", "톤", "배", "번", "회", "건", "칸", "점", "쪽", "편", "살", "세", "kg", "km", "cm", "mm", "ml", "g", "m", "L"];
const MONEY_SIGNS = ["$", "₩", "€", "£", "¥"];
/** The unit written beside the number v in one of an object's texts ("주식 0.25주" gives 주 for 0.25). */
function unitIn(texts: string[] | undefined, v: number): { pre?: string; suf?: string } | undefined {
  for (const raw of texts || []) {
    const s = String(raw).replace(/(\d),(?=\d{3})/g, "$1"), re = /\d+(?:\.\d+)?/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(s))) {
      if (!sameNum(parseFloat(m[0]), Math.abs(v))) continue;
      const rest = s.slice(m.index + m[0].length), suf = UNIT_WORDS.find((u) => rest.startsWith(u) && rest[u.length] !== "의");
      const before = m.index > 0 ? s[m.index - 1] : "", pre = MONEY_SIGNS.includes(before) ? before : undefined;
      if (suf || pre) return { pre, suf };
    }
  }
  return undefined;
}
function calcTerms(toks: Tok[]): unknown[] {
  const out: unknown[] = [];
  for (const t of toks) {
    if (t.q) { out.push({ s: t.s }); continue; }
    let s = t.s;
    while (s.startsWith("(")) { out.push("("); s = s.slice(1); }
    let tail = 0;
    while (s.endsWith(")")) { tail++; s = s.slice(0, -1); }
    if (s) {
      const m = /^([^\d@-]*)(-?[\d,]*\.?\d+)([^@]*)(?:@(.+))?$/.exec(s);
      if (m && (s.length > 1 || /\d/.test(s))) {
        const term: Props = { v: num(m[2]) };
        if (m[1]) term.pre = m[1];
        if (m[3]) term.suf = m[3];
        if (m[4]) term.from = m[4];
        const d = (m[2].split(".")[1] || "").length;
        if (d > 4) term.dec = d;
        out.push(term);
      } else if (s.includes("@")) { const [a, b] = s.split("@"); out.push({ s: a, from: b }); }
      else out.push(s);
    }
    while (tail-- > 0) out.push(")");
  }
  return out;
}
/** where the right answer goes among n choices: fixed by the question text, so the order is stable and not always first */
export function answerSlot(q: string, n: number): number {
  let h = 7;
  for (const ch of String(q)) h = (h * 31 + (ch.codePointAt(0) || 0)) % 100003;
  return n > 0 ? h % n : 0;
}
function choiceLine(rest0: string): { q: string; choices: string[]; answer: number; why?: string } {
  const rest = String(rest0).replace(/\|?\s*\b(before|after)\s*=\s*\d+/gi, " ").replace(/([^|\s])\s+(why\s*=)/i, "$1 | $2");
  const parts = rest.split("|").map((x) => x.trim()).filter((x) => x !== "");
  let why: string | undefined, ans = -1;
  const body: string[] = [];
  for (const p of parts) {
    const m = /^(why|ans|answer)\s*[=:]\s*(.*)$/i.exec(p);
    if (m) { if (m[1].toLowerCase() === "why") why = m[2].replace(/^["“]|["”]$/g, ""); else ans = parseInt(m[2], 10) - 1; } else body.push(p.replace(/^["“]|["”]$/g, ""));
  }
  const q = body.shift() || "";
  let choices = body, right = 0;
  const star = choices.findIndex((c) => /\(정답\)|✓$/.test(c));
  if (star >= 0) { right = star; choices = choices.map((c) => c.replace(/\s*(\(정답\)|✓)$/, "")); } else if (ans >= 0 && ans < choices.length) right = ans;
  // the first choice is the right one in the notation; move it to a slot fixed by the question
  const correct = choices[right], others = choices.filter((_, i) => i !== right), slot = answerSlot(q, choices.length);
  const ordered = others.slice();
  ordered.splice(Math.min(slot, ordered.length), 0, correct);
  return { q, choices: correct == null ? [] : ordered, answer: Math.min(slot, others.length), why };
}

/** 같은 범위 새 문제의 답: "QUIZ 편번호 | 질문 | 정답 | 오답 | … | why=이유" 줄들 → 편 번호가 붙은 문제 (모양이 틀린 줄은 뺀다) */
export function quizLines(text: string): { k: number; q: string; choices: string[]; answer: number; why?: string }[] {
  const out: { k: number; q: string; choices: string[]; answer: number; why?: string }[] = [];
  for (const line of String(text).split("\n")) {
    const m = /^\s*QUIZ\s+(\d+)\s*(?:편)?\s*\|(.*)$/.exec(line);
    if (!m) continue;
    const c = choiceLine(m[2]);
    if (c.q && c.choices.length >= 2 && c.choices.length <= 5) out.push({ k: Number(m[1]), ...c });
  }
  return out;
}

const PLOT_OPS = new Set(["pfn", "psum", "pflat", "pmin", "ptan", "ptrace", "parea", "psaw", "pstep"]);
const TYPES = new Set(["node", "box", "text", "num", "bar", "icon", "arrow", "line", "brace", "calc", "note", "plot", "dot", "table", "sign", "scale", "dots", "eq", "page"]);
const OPS = new Set(["set", "del", "keep", "clear", "pulse", "send", "focus", "ask", "cam", "pline", "pmark", ...PLOT_OPS]);

/** The time axis of a TIME picture: a line under the lowest thing of the whole short, from left of the first column to right of the last,
 *  with a stage label under each column; with VALUE a line up the left end to above the highest thing. The parser adds it as the first action of scene 1. */
function axisAction(stages: string[], vname: string | undefined, rows: Map<string, { y: number; type: string; named: boolean }>, reach: Reach): Action {
  const xs = TIME_XS[stages.length] || TIME_XS[4], gap = xs.length > 1 ? xs[1] - xs[0] : 300;
  let low = 0, high = Infinity;
  rows.forEach((r, id) => { low = Math.max(low, r.y + footOf(r.type, reach[id] ? reach[id].down : DOWN, r.named)); high = Math.min(high, r.y - (reach[id] ? reach[id].up : UP)); });
  if (!rows.size) { low = TOP + UP + DOWN; high = TOP; }
  const a: Action = { id: "_axis", type: "axis", auto: true, x: Math.max(52, xs[0] - Math.min(115, gap * 0.45)), y: Math.round(low + 40), x2: Math.min(1000, xs[xs.length - 1] + Math.min(115, gap * 0.45)), labels: stages.slice(), xs: xs.slice() };
  if (vname) { a.vname = vname; a.y2 = Math.round(high - 40); }
  // a label wider than its column is typed smaller; the drawing measures the real text, this only keeps the estimate honest
  a.size = Math.min(40, ...stages.map((l) => Math.floor((40 * (gap - 24)) / Math.max(1, approxW(l, 40)))));
  return a;
}

// ---------- plot ops (v2, design-final §1.3) ----------
// pfn psum pflat pmin ptan ptrace parea psaw pstep are lowered here into the objects the engine already draws: lines of a plot with
// code-sampled points (pline), marks (pmark) and a riding dot. So lineY, dotPos, the ref lint and describe keep working, and the model
// only names functions: every number on the curve is computed by lib/film/expr.ts.
/** Fixed symbol colours, series-wide (the SYMBOL ledger's colours): c=Q purple, c=S ordering orange, c=H holding blue. */
export const SYMBOL_COLORS: Record<string, string> = dict({ Q: "#7B4FD6", S: "#F08A24", H: "#2F6FDB", total: "ink", material: "grey" });
const symCol = (c: string) => SYMBOL_COLORS[c] || (c === "gray" ? "grey" : c);
interface PlotFn { fx: string; f: (x: number) => number; range: [number, number] | null }
interface PlotSt { lines: Props[]; marks: Props[]; xr: [number, number]; yr: [number, number]; fns: Record<string, PlotFn>; breaks: number[] }
const SAMPLES = 120;
/** "0..4999", "10000..", "..5": a range of x; an open end is null */
function rangeOf(s: unknown): [number | null, number | null] | null {
  const m = /^\s*(-?[\d.,]+(?:e[+-]?\d+)?)?\s*\.\.\s*(-?[\d.,]+(?:e[+-]?\d+)?)?\s*$/i.exec(String(s ?? ""));
  return m ? [m[1] != null ? num(m[1]) : null, m[2] != null ? num(m[2]) : null] : null;
}
const pair = (v: unknown, d: [number, number]): [number, number] => (Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === "number" && isFinite(x)) ? [v[0], v[1]] : d);
/** Where a function line is drawn: its range= cut to the x range of the plot. */
function domainOf(st: PlotSt, r: [number, number] | null): [number, number] {
  const a = Math.max(st.xr[0], r ? r[0] : -Infinity), b = Math.min(st.xr[1], r ? r[1] : Infinity);
  return b > a ? [a, b] : [st.xr[0], st.xr[1]];
}
/** 120 samples of f over [a, b]. Values outside the y range are drawn clipped: the curve leaves the frame where it really crosses the edge
 *  (found by bisection) and runs on just outside it. inside: the share of samples that are finite and inside the y range (lint "fit"). */
export function sampleFn(f: (x: number) => number, a: number, b: number, yr: [number, number], n = SAMPLES): { pts: number[][]; inside: number } {
  const span = Math.abs(yr[1] - yr[0]) || 1, lo = Math.min(yr[0], yr[1]), hi = Math.max(yr[0], yr[1]);
  const val = (x: number) => { try { const y = f(x); return Number.isFinite(y) ? y : NaN; } catch { return NaN; } };
  const out = (y: number) => y < lo || y > hi;
  const clampY = (y: number) => (y > hi ? hi + span * 0.04 : y < lo ? lo - span * 0.04 : y);
  const raw: number[][] = [];
  let inside = 0;
  for (let k = 0; k < n; k++) { const x = a + ((b - a) * k) / (n - 1), y = val(x); if (!Number.isNaN(y)) { raw.push([x, y]); if (!out(y)) inside++; } }
  const pts: number[][] = [];
  raw.forEach(([x, y], k) => {
    if (k > 0) {
      const [px, py] = raw[k - 1];
      if (out(py) !== out(y)) { // the curve crosses an edge between two samples: put the crossing in, exactly
        const edge = out(py) ? (py > hi ? hi : lo) : y > hi ? hi : lo;
        let u = px, v = x;
        for (let j = 0; j < 40; j++) { const mid = (u + v) / 2, my = val(mid); if (Number.isNaN(my)) break; if (out(my) === out(py)) u = mid; else v = mid; }
        const xm = (u + v) / 2;
        pts.push([+xm.toPrecision(10), edge]);
      }
    }
    pts.push([+x.toPrecision(10), +clampY(y).toPrecision(10)]);
  });
  return { pts, inside: n ? inside / n : 0 };
}
/** The exact lowest point of one or more function lines (design-final §1.3 pmin): every range end and every step break (closed side) is a
 *  candidate, and inside each smooth piece a coarse scan is refined by 40 golden-section steps. */
export function argminOf(fns: PlotFn[], xr: [number, number], breaks: number[]): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null;
  const take = (f: (x: number) => number, x: number) => { let y = NaN; try { y = f(x); } catch { y = NaN; } if (Number.isFinite(y) && (!best || y < best.y - 1e-12)) best = { x, y }; };
  const G = (Math.sqrt(5) - 1) / 2;
  for (const fn of fns) {
    const a = Math.max(xr[0], fn.range ? fn.range[0] : -Infinity), b = Math.min(xr[1], fn.range ? fn.range[1] : Infinity);
    if (!(b >= a)) continue;
    const cuts = [a, ...breaks.filter((x) => x > a && x < b), b].sort((p, q) => p - q);
    for (let k = 0; k < cuts.length; k++) take(fn.f, cuts[k]);
    for (let k = 0; k + 1 < cuts.length; k++) {
      // inside a piece the closed side of the next break is not reached: stop just short of it
      const u0 = cuts[k], v0 = k + 2 < cuts.length || breaks.includes(cuts[k + 1]) ? cuts[k + 1] - (cuts[k + 1] - cuts[k]) * 1e-9 : cuts[k + 1];
      const N = 64, xs = Array.from({ length: N + 1 }, (_, j) => u0 + ((v0 - u0) * j) / N), ys = xs.map((x) => { try { const y = fn.f(x); return Number.isFinite(y) ? y : Infinity; } catch { return Infinity; } });
      let j = 0;
      ys.forEach((y, i) => { if (y < ys[j]) j = i; });
      let u = xs[Math.max(0, j - 1)], v = xs[Math.min(N, j + 1)];
      let c = v - G * (v - u), d = u + G * (v - u);
      const fv = (x: number) => { try { const y = fn.f(x); return Number.isFinite(y) ? y : Infinity; } catch { return Infinity; } };
      let fc = fv(c), fd = fv(d);
      for (let it = 0; it < 40; it++) { if (fc < fd) { v = d; d = c; fd = fc; c = v - G * (v - u); fc = fv(c); } else { u = c; c = d; fc = fd; d = u + G * (v - u); fd = fv(d); } }
      take(fn.f, (u + v) / 2);
    }
  }
  return best;
}
const lineFn = (pts: number[][]) => (x: number) => lineY(pts, x);
function lineY(pts: number[][], x: number): number {
  if (!pts.length) return NaN;
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0); }
  return pts[pts.length - 1][1];
}
/** The pieces of a step line: "0..4999:3.00 5000..9999:2.96 10000..:2.92". */
function stepPieces(s: string): { a: number | null; b: number | null; y: number }[] {
  const out: { a: number | null; b: number | null; y: number }[] = [];
  const re = /(-?[\d.,]+)?\s*\.\.\s*(-?[\d.,]+)?\s*:\s*(-?[\d.,]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out.push({ a: m[1] != null ? num(m[1]) : null, b: m[2] != null ? num(m[2]) : null, y: num(m[3]) });
  return out;
}
/** Settings every plot op shares: c= (Q, S, H resolve through the symbol colours), w=, and the flags dash faint ybreak ghost. */
function lineOpts(toks: Tok[], L: Props, skipKeys: string[] = []): string[] {
  const quoted: string[] = [];
  for (const t of toks) {
    if (t.k) { const k = ALIAS[t.k] || t.k; if (skipKeys.includes(k)) continue; L[k] = k === "color" ? symCol(t.s) : kvValue(k, t); continue; }
    if (t.q) { quoted.push(t.s); continue; }
    if (["dash", "faint", "ybreak", "ghost"].includes(t.s)) { L[t.s] = true; continue; }
    if (COLORS.has(t.s) || SYMBOL_COLORS[t.s]) L.color = symCol(t.s);
  }
  return quoted;
}
/** Lower one plot op. Returns the line or mark it makes (and for ptrace a dot), or an error for the writer. */
function lowerPlotOp(op: string, toks: Tok[], st: PlotSt, plot: string, src: string): { line?: Props; extra?: Props[]; mark?: Props; dot?: Action; err?: string } {
  const bare = (t?: Tok) => !!t && !t.q && !t.k;
  const id = bare(toks[1]) ? toks[1].s : "";
  if (!id || !(op === "pmin" ? /^[A-Za-z_]\w*(,[A-Za-z_]\w*)*$/ : /^[A-Za-z_]\w*$/).test(id)) return { err: `${op} needs a line id after the plot id ("${op} ${plot} tc …").` };
  const rest = toks.slice(2), kv = (k: string) => rest.find((t) => t.k === k);
  const fnOf = (fx: string, r: [number, number] | null): PlotFn | string => {
    try { const c = compile(fx, ["x"]); return { fx, f: (x: number) => c.run({ x }), range: r }; } catch (e) { return e instanceof Error ? e.message : String(e); }
  };
  const fromRange = (t?: Tok): [number, number] | null => { const r = t ? rangeOf(t.s) : null; return r ? [r[0] ?? -Infinity, r[1] ?? Infinity] : null; };
  const sampled = (fn: PlotFn, L: Props) => { const [a, b] = domainOf(st, fn.range), s = sampleFn(fn.f, a, b, st.yr); L.pts = s.pts; L.inside = +s.inside.toFixed(3); L.clip = true; L.fx = fn.fx; if (fn.range) L.range = [fn.range[0], fn.range[1]]; st.fns[id] = fn; };
  if (op === "pfn" || op === "psum") {
    const L: Props = { id, pts: [], gen: op, src };
    const q = lineOpts(rest, L, ["range"]);
    let fx = "", r = fromRange(kv("range"));
    if (op === "pfn") { fx = q.shift() || (rest.find((t) => bare(t) && !COLORS.has(t.s) && !SYMBOL_COLORS[t.s] && !["dash", "faint", "ybreak", "ghost"].includes(t.s)) || { s: "" }).s; }
    else {
      const sum = rest.find((t) => bare(t) && /[A-Za-z_]/.test(t.s) && !COLORS.has(t.s) && !SYMBOL_COLORS[t.s] && !["dash", "faint", "ybreak", "ghost"].includes(t.s));
      const body = sum ? sum.s : q.length > 1 ? q.shift() || "" : "";
      const used: PlotFn[] = [];
      fx = body.replace(/[A-Za-z_]\w*/g, (w) => { const f = st.fns[w]; if (!f) return w; used.push(f); return "(" + f.fx + ")"; });
      if (!used.length) return { err: `psum "${id}" names no line of plot "${plot}": write the ids of earlier pfn lines joined by + ("psum ${plot} ${id} oc+hc").` };
      used.forEach((f) => { if (f.range) r = r ? [Math.max(r[0], f.range[0]), Math.min(r[1], f.range[1])] : [f.range[0], f.range[1]]; });
    }
    if (q.length) L.str = q[0];
    if (!fx) return { err: `${op} "${id}" needs its function in quotes ("pfn ${plot} ${id} \\"12000*4000/x\\"").` };
    // a constant above or below the axes (a material cost of 6,000,000 on a 0..250,000 plot) is a flat line over a ≈ break, as pflat … ybreak draws it
    if (op === "pfn" && !r && CONST_RE.test(fx) && (num(fx) < Math.min(st.yr[0], st.yr[1]) || num(fx) > Math.max(st.yr[0], st.yr[1]))) {
      const y = num(fx), F: Props = { id, gen: "pflat", src, color: L.color || "grey", dash: true, ybreak: true, flat: y, fx: String(y), pts: [[st.xr[0], y], [st.xr[1], y]] };
      for (const k of ["w", "faint", "str"]) if (L[k] != null) F[k] = L[k];
      st.fns[id] = { fx: String(y), f: () => y, range: null };
      return { line: F };
    }
    const fn = fnOf(fx, r);
    if (typeof fn === "string") return { err: `${op} "${id}": ${fn}. Write the function of x with + - * / ^ sqrt ln exp min max if().` };
    sampled(fn, L);
    return { line: L };
  }
  if (op === "pflat") {
    const L: Props = { id, gen: op, src, color: "grey", dash: true };
    const v = rest.find((t) => bare(t) && /^-?[\d,.]+(e[+-]?\d+)?$/i.test(t.s)), q = lineOpts(rest.filter((t) => t !== v), L);
    if (!v) return { err: `pflat "${id}" needs its value ("pflat ${plot} ${id} 6000000 \\"자재비\\"").` };
    const y = num(v.s);
    L.flat = y; L.fx = String(y); L.pts = [[st.xr[0], y], [st.xr[1], y]];
    if (q.length) L.str = q[0];
    st.fns[id] = { fx: String(y), f: () => y, range: null };
    return { line: L };
  }
  if (op === "pstep") {
    const L: Props = { id, gen: op, src };
    const q = lineOpts(rest, L), spec = q.shift() || "", ps = stepPieces(spec);
    if (q.length) L.str = q[0];
    if (!ps.length) return { err: `pstep "${id}" needs its pieces in quotes ("pstep ${plot} ${id} \\"0..4999:3.00 5000..:2.96\\"").` };
    const pts: number[][] = [], steps: number[][] = [];
    ps.forEach((p, k) => {
      const a = p.a ?? st.xr[0], nx = ps[k + 1] ? ps[k + 1].a ?? (p.b != null ? p.b : st.xr[1]) : p.b ?? st.xr[1];
      pts.push([a, p.y], [nx, p.y]);
      if (ps[k + 1]) steps.push([nx, p.y, ps[k + 1].y]);
    });
    L.pts = pts; L.steps = steps;
    const breaks = ps.slice(1).map((p) => p.a).filter((x): x is number => x != null);
    breaks.forEach((b) => { if (!st.breaks.includes(b)) st.breaks.push(b); });
    // as a function: the closed side of every break is the piece that starts there
    let fx = String(ps[ps.length - 1].y);
    for (let k = ps.length - 2; k >= 0; k--) fx = `if(x<${ps[k + 1].a ?? Infinity},${ps[k].y},${fx})`;
    L.fx = fx;
    st.fns[id] = { fx, f: (x: number) => { for (let k = ps.length - 1; k >= 0; k--) if (ps[k].a == null || x >= (ps[k].a as number)) return ps[k].y; return ps[0].y; }, range: null };
    return { line: L };
  }
  if (op === "psaw") {
    const L: Props = { id, gen: op, src };
    const q = lineOpts(rest, L, ["Q", "D", "P", "n"]), g = (k: string) => { const t = kv(k); return t ? num(t.s) : NaN; };
    const Q = g("Q"), D = g("D"), P = g("P"), n = Math.max(1, Math.min(12, Math.round(g("n") || 3)));
    if (!(Q > 0) || !(D > 0)) return { err: `psaw "${id}" needs Q= and D= (the order size and the demand rate): "psaw ${plot} ${id} Q=1000 D=100 n=3".` };
    if (P === P && !(P > D)) return { err: `psaw "${id}": the production rate P (${P}) must be larger than the demand rate D (${D}).` };
    const T = Q / D, epq = P === P, peak = epq ? Q * (1 - D / P) : Q, tp = epq ? Q / P : 0, pts: number[][] = [];
    for (let k = 0; k < n; k++) {
      const t0 = k * T;
      if (epq) { if (!k) pts.push([0, 0]); pts.push([t0 + tp, peak], [t0 + T, 0]); }
      else pts.push([t0, Q], [t0 + T, 0]); // the refill is the vertical from the end of the last tooth
    }
    L.pts = pts.map(([x, y]) => [+x.toPrecision(10), +y.toPrecision(10)]);
    L.saw = { Q, D, P: epq ? P : undefined, peak: +peak.toPrecision(10), T: +T.toPrecision(10), tp: epq ? +tp.toPrecision(10) : undefined };
    if (q.length) L.str = q[0];
    st.fns[id] = { fx: "", f: lineFn(L.pts), range: [0, n * T] };
    const extra: Props[] = [];
    if (L.ghost) { // the EOQ tooth behind an EPQ one: the same cycle, filled at once
      const gp: number[][] = [];
      for (let k = 0; k < n; k++) { const t0 = k * T; gp.push([t0, Q], [t0 + T, 0]); }
      extra.push({ id: id + "_ghost", gen: "ghost", pts: gp, color: "grey", dash: true, faint: true });
      delete L.ghost;
    }
    return { line: L, extra };
  }
  const base = bare(toks[1]) ? st.lines.find((l) => String(l.id) === toks[1].s) : undefined;
  if (op === "pmin") {
    const ids = id.split(","), quoted = rest.filter((t) => t.q && !t.k).map((t) => t.s);
    const more = rest.filter((t) => bare(t) && st.fns[t.s]).map((t) => t.s);
    const fns = ids.concat(more).map((k) => st.fns[k]).filter(Boolean);
    if (!fns.length) return { err: `pmin names "${id}", which is no function line of plot "${plot}". Add it with pfn, psum or pstep first.` };
    const r = argminOf(fns, st.xr, st.breaks);
    if (!r) return { err: `pmin "${id}": the line has no finite value inside the plot.` };
    const M: Props = { min: true, line: ids[0], x: +r.x.toPrecision(10), y: +r.y.toPrecision(10), src };
    if (quoted.length) M.str = quoted[0];
    for (const t of rest) if (t.k) M[ALIAS[t.k] || t.k] = t.k === "c" || t.k === "color" ? symCol(t.s) : kvValue(t.k, t);
    return { mark: M };
  }
  if (op === "ptan") {
    const fn = st.fns[id];
    if (!fn) return { err: `ptan names "${id}", which is no function line of plot "${plot}".` };
    const xt = kv("x"), x = xt ? num(xt.s) : NaN;
    if (!isFinite(x)) return { err: `ptan "${id}" needs the point: x=980.` };
    const span = st.xr[1] - st.xr[0], h = span * 1e-4, y = fn.f(x), k = (fn.f(x + h) - fn.f(x - h)) / (2 * h);
    if (!isFinite(y) || !isFinite(k)) return { err: `ptan "${id}": the line has no slope at x=${x}.` };
    const half = span * 0.16, a = Math.max(st.xr[0], x - half), b = Math.min(st.xr[1], x + half);
    const L: Props = { id: id + "_tan", gen: op, src, pts: [[+a.toPrecision(10), +(y + k * (a - x)).toPrecision(10)], [+b.toPrecision(10), +(y + k * (b - x)).toPrecision(10)]], color: "ink", w: 1, slope: +k.toPrecision(6), tx: x };
    lineOpts(rest.filter((t) => t.k !== "x"), L);
    return { line: L };
  }
  if (op === "ptrace") {
    if (!base) return { err: `ptrace names "${id}", which is no line of plot "${plot}".` };
    const fn = st.fns[id], r = fromRange(kv("x")), [a, b] = r ? [Math.max(st.xr[0], r[0]), Math.min(st.xr[1], r[1])] : fn ? domainOf(st, fn.range) : [st.xr[0], st.xr[1]];
    const dt = kv("dur"), dur = dt ? Math.max(0.4, Math.min(6, num(dt.s))) : 2.4;
    const did = (kv("id") && kv("id")!.s) || id + "_tr";
    const D: Action = { id: did, type: "dot", plot, line: id, px: +a.toPrecision(10), px2: +b.toPrecision(10), trace: dur, guide: false, src };
    const c = kv("c") || kv("color");
    if (c) D.color = symCol(c.s);
    return { dot: D };
  }
  if (op === "parea") {
    if (!base) return { err: `parea names "${id}", which is no line of plot "${plot}".` };
    const to = kv("to"), r = fromRange(kv("x")), [a, b] = r ? [Math.max(st.xr[0], r[0]), Math.min(st.xr[1], r[1])] : [st.xr[0], st.xr[1]];
    const src0: number[][] = base.pts || [], pts: number[][] = [[a, lineY(src0, a)]];
    src0.forEach((p) => { if (p[0] > a && p[0] < b) pts.push([p[0], p[1]]); });
    pts.push([b, lineY(src0, b)]);
    const L: Props = { id: id + "_area", gen: op, src, pts, fill: to ? num(to.s) : Math.max(st.yr[0], 0), color: base.color || "pale" };
    lineOpts(rest.filter((t) => t.k !== "to" && t.k !== "x"), L);
    return { line: L };
  }
  return { err: `unknown plot op ${op}` };
}

// ---------- the study section (v2, design-final §3.2): QUIZ / PROB / PSTEP / PICK / PVAR / EXPLAIN / MIS after "=== STUDY" ----------
const QKEY = /^(kind|ans|tol|unit|unitKind|wrong|ref|item|why|rubric|exam)\s*=\s*([\s\S]*)$/;
const unq = (s: string) => s.trim().replace(/^["“]|["”]$/g, "");
const KINDS = new Set(["mcq", "num", "order", "recall", "sign"]);
const UNIT_KINDS = new Set(["time", "count", "money", "pct", "fraction"]);
/** One study QUIZ line (without the word QUIZ): "| kind=num | 질문 | ans=… | tol=1 | unit=개 | wrong=876:M-no2 | ref=p.17 | why=…".
 *  A leading short number ("3 |") is allowed and dropped. mcq: the first choice is right; "@M-id" after a choice names its misconception. */
export function studyQuiz(rest0: string): Quiz | null {
  const parts = String(rest0).replace(/([^|\s])\s+(why\s*=)/i, "$1 | $2").split("|").map((x) => x.trim()).filter((x) => x !== "");
  if (parts.length && /^\d+\s*(?:편)?$/.test(parts[0])) parts.shift();
  const kv: Record<string, string> = dict(), body: string[] = [];
  for (const p of parts) { const m = QKEY.exec(p); if (m) kv[m[1]] = unq(m[2]); else body.push(unq(p)); }
  const kind = (KINDS.has(kv.kind) ? kv.kind : "mcq") as NonNullable<Quiz["kind"]>, q = body.shift() || "";
  if (!q) return null;
  const quiz: Quiz = { q, choices: [], answer: 0, kind };
  if (kv.why) quiz.why = kv.why;
  if (kv.ref) quiz.ref = kv.ref;
  if (kv.item) quiz.item = kv.item;
  if (kv.exam && /^(1|true|yes)$/i.test(kv.exam)) quiz.exam = true;
  if (kind === "mcq" || kind === "sign") {
    const ch = body.map((c) => { const m = /^(.*?)\s*@(M[-\w]*)\s*$/.exec(c); return m ? { s: unq(m[1]), mis: m[2] } : { s: c, mis: null as string | null }; });
    if (ch.length < 2 || ch.length > 5) return null;
    const right = ch[0], others = ch.slice(1), slot = Math.min(answerSlot(q, ch.length), others.length), ordered = others.slice();
    ordered.splice(slot, 0, right);
    quiz.choices = ordered.map((c) => c.s); quiz.answer = slot;
    if (ordered.some((c) => c.mis)) quiz.mis = ordered.map((c) => c.mis);
  } else if (kind === "order") {
    if (body.length < 2) return null;
    quiz.choices = body; quiz.answer = 0;
  } else if (kind === "num") {
    if (!kv.ans) return null;
    quiz.ans = kv.ans;
    if (kv.tol != null && isFinite(num(kv.tol))) quiz.tol = Math.abs(num(kv.tol));
    if (kv.unit) quiz.unit = kv.unit;
    if (kv.unitKind && UNIT_KINDS.has(kv.unitKind)) quiz.unitKind = kv.unitKind as Quiz["unitKind"];
    if (kv.wrong) quiz.wrong = kv.wrong.split(/[,;]\s*(?=[^:]+:)/).map((w) => { const k = w.lastIndexOf(":"); const v = tryEval(w.slice(0, k).replace(/,/g, "")); return k > 0 && v != null ? { v, mis: w.slice(k + 1).trim() } : null; }).filter((w): w is { v: number; mis: string } => !!w);
  } else if (kind === "recall") {
    const rb = (kv.rubric || "").split(/\s*[;；]\s*/).filter(Boolean);
    if (!rb.length) return null;
    quiz.rubric = rb;
  }
  return quiz;
}
/** Quizzes of a study section ("QUIZ | …" lines). */
export function studyQuizLines(text: string): Quiz[] {
  const out: Quiz[] = [];
  for (const line of String(text || "").split("\n")) { const m = /^\s*QUIZ\b\s*(.*)$/.exec(line); if (!m) continue; const q = studyQuiz(m[1]); if (q) out.push(q); }
  return out;
}
const VARS_PART = /^\s*[A-Za-z_]\w*\s*=\s*-?[\d.,]+(?:e[+-]?\d+)?\s*(?:;\s*[A-Za-z_]\w*\s*=\s*-?[\d.,]+(?:e[+-]?\d+)?\s*)*;?\s*$/i;
const bindings = (s: string): Record<string, number> => { const out: Record<string, number> = dict(); s.split(";").forEach((b) => { const k = b.indexOf("="); if (k > 0) { const v = num(b.slice(k + 1)); if (isFinite(v)) out[b.slice(0, k).trim()] = v; } }); return out; };
/** Exam problems of a study section: PROB, PSTEP, PICK and PVAR lines, for short k. */
export function probLines(text: string, k = 0): Problem[] {
  const out: Problem[] = [], byId = new Map<string, Problem>();
  const kvs = (parts: string[]) => { const kv: Record<string, string> = dict(), rest: string[] = []; parts.forEach((p) => { const m = /^(why|mis|unit|tol|ref)\s*=\s*([\s\S]*)$/.exec(p.trim()); if (m) kv[m[1]] = unq(m[2]); else if (p.trim()) rest.push(unq(p)); }); return { kv, rest }; };
  for (const raw of String(text || "").split("\n")) {
    const line = raw.trim();
    let m: RegExpExecArray | null;
    if ((m = /^PROB\s+([A-Za-z]\w*)\s*\|(.*)$/.exec(line))) {
      const parts = m[2].split("|"), { kv, rest } = kvs(parts), vp = rest.findIndex((p) => VARS_PART.test(p));
      const vars = vp >= 0 ? bindings(rest.splice(vp, 1)[0]) : dict<number>();
      const p: Problem = { id: m[1], k, text: rest[0] || "", vars, steps: [], variants: [] };
      if (kv.ref) p.ref = kv.ref;
      out.push(p); byId.set(p.id, p);
    } else if ((m = /^PSTEP\s+([A-Za-z]\w*)\s+([A-Za-z_]\w*)\s*=\s*([^|]*)(?:\|(.*))?$/.exec(line))) {
      const p = byId.get(m[1]);
      if (!p) continue;
      const { kv } = kvs((m[4] || "").split("|")), s: ProbStep = { kind: "num", label: m[2], expr: m[3].trim() };
      if (kv.unit) s.unit = kv.unit;
      if (kv.tol != null && isFinite(num(kv.tol))) s.tol = Math.abs(num(kv.tol));
      if (kv.why) s.why = kv.why;
      if (kv.mis) s.mis = kv.mis;
      p.steps.push(s);
    } else if ((m = /^PICK\s+([A-Za-z]\w*)\s+([A-Za-z_]\w*)\s*=\s*([^|]*)\|(.*)$/.exec(line))) {
      const p = byId.get(m[1]);
      if (!p) continue;
      const { kv, rest } = kvs(m[4].split("|")), s: ProbStep = { kind: "pick", label: m[2], options: rest, answerExpr: m[3].trim() };
      if (kv.why) s.why = kv.why;
      if (kv.mis) s.mis = kv.mis;
      p.steps.push(s);
    } else if ((m = /^PVAR\s+([A-Za-z]\w*)\s+(.*)$/.exec(line))) {
      const p = byId.get(m[1]);
      if (p) { const b = bindings(m[2]); if (Object.keys(b).length) p.variants.push(b); }
    }
  }
  return out;
}
/** The "쉽게 풀어보기" sheet of a study section (EXPLAIN key=value lines); undefined when there is none. */
export function explainLines(text: string): Explain | undefined {
  let ex: Explain | undefined;
  const get = () => ex || (ex = { core: "", legend: [], derive: [], why: [], traps: [] });
  for (const raw of String(text || "").split("\n")) {
    const m = /^\s*EXPLAIN\s+([a-zA-Z]+)\s*=\s*(.*)$/.exec(raw);
    if (!m) continue;
    const key = m[1].toLowerCase(), v = unq(m[2]), e = get();
    if (key === "core") e.core = v;
    else if (key === "legend") e.legend = e.legend.concat(v.split(/\s*;\s*/).filter(Boolean).map((g) => { const k = g.indexOf(":"), name = k < 0 ? "" : g.slice(k + 1).trim(), u = /^(.*?)\s*\[([^\]]*)\]\s*$/.exec(name); return { sym: (k < 0 ? g : g.slice(0, k)).trim(), name: u ? u[1] : name, ...(u ? { unit: u[2] } : {}) }; }));
    else if (key === "derive") e.derive.push(v);
    else if (key === "table") { const rows = v.split(/\s*;;\s*/).map((r) => r.split("|").map((c) => c.trim())).filter((r) => r.length > 1); if (rows.length) e.table = { head: rows[0], rows: rows.slice(1) }; }
    else if (key === "example") e.example = v;
    else if (key === "why") e.why.push(v);
    else if (key === "trap") e.traps.push(v);
    else if (key === "whatif") e.whatIf = v.split(/\s*;\s*/).map((g) => { const a = g.indexOf(":"), b = g.lastIndexOf(":"), r = rangeOf(g.slice(b + 1)); return a > 0 && b > a && r && r[0] != null && r[1] != null ? { sym: g.slice(0, a).trim(), expr: g.slice(a + 1, b).trim(), range: [r[0], r[1]] as [number, number] } : null; }).filter((x): x is { sym: string; expr: string; range: [number, number] } => !!x);
  }
  return ex;
}
/** Misconceptions: "MIS M-half | p.4 | 주기재고는 Q다 | 왜 틀렸나 | 바른 생각 | counter=…". */
export function misLines(text: string): Mis[] {
  const out: Mis[] = [];
  for (const raw of String(text || "").split("\n")) {
    const m = /^\s*MIS\s+(M[-\w]*)\s*\|(.*)$/.exec(raw);
    if (!m) continue;
    const parts = m[2].split("|").map((x) => unq(x)).filter(Boolean), kv: Record<string, string> = dict(), body: string[] = [];
    parts.forEach((p) => { const q = /^(counter|ref)\s*=\s*(.*)$/.exec(p); if (q) kv[q[1]] = q[2]; else body.push(p); });
    if (body.length && /^p\.\s*\d/.test(body[0])) kv.ref = kv.ref || body.shift()!;
    if (body.length < 3) continue;
    const x: Mis = { id: m[1], text: body[0], whyWrong: body[1], fix: body[2] };
    if (kv.ref) x.ref = kv.ref;
    if (kv.counter) x.counter = kv.counter;
    out.push(x);
  }
  return out;
}
/** Split a writer's answer at "=== STUDY": the scenes, then the study section. */
export function splitStudy(text: string): { scenes: string; study: string } {
  const s = String(text || ""), m = /^[ \t]*===\s*STUDY\b.*$/m.exec(s);
  return m ? { scenes: s.slice(0, m.index), study: s.slice(m.index + m[0].length).replace(/^\n/, "") } : { scenes: s, study: "" };
}
/** Everything of a study section, for short k. */
export function parseStudy(text: string, k = 0): { quiz: Quiz[]; probs: Problem[]; explain?: Explain; mis: Mis[] } {
  return { quiz: studyQuizLines(text), probs: probLines(text, k), explain: explainLines(text), mis: misLines(text) };
}

// ---------- BASE: one figure the shorts of a series share (design-final §1.3a) ----------
/** One line of a BASE: a function of x (pfn, optionally only over range=), a sum of earlier ids (psum), or a constant (pflat). */
export interface BaseFn { id: string; fx: string; sum?: boolean; range?: string; flat?: number }
export interface BaseFig { id: string; xr: [number, number]; yr: [number, number]; xl?: string; yl?: string; fns: BaseFn[] }
const CONST_RE = /^\s*-?[\d,]*\.?\d+(?:e[+-]?\d+)?\s*$/i;
/** One "id:body" of fns=: "oc:\"48e6/x\"", "t0:\"…\"@0..4999" (or range=0..4999, [0..4999]), "mc:flat 6000000" (or a quoted constant), "tc:oc+hc". */
function baseFn(g: string): BaseFn | null {
  const k = g.indexOf(":");
  if (k <= 0) return null;
  const id = g.slice(0, k).trim();
  let body = g.slice(k + 1).trim();
  if (!/^[A-Za-z_]\w*$/.test(id) || !body) return null;
  // the range of a piece: @a..b, range=a..b or [a..b] after the expression
  let range: string | undefined;
  body = body.replace(/\s*(?:@|\brange\s*=)\s*\[?\s*(-?[\d.,e+]*\s*\.\.\s*-?[\d.,e+]*)\s*\]?\s*$|\s*\[\s*(-?[\d.,e+]*\s*\.\.\s*-?[\d.,e+]*)\s*\]\s*$/i, (_m, a, b) => { range = String(a ?? b).replace(/\s+/g, ""); return ""; }).trim();
  const flat = /^flat\s*[:=]?\s*["“]?(-?[\d,.]+(?:e[+-]?\d+)?)["”]?$/i.exec(body);
  if (flat) return { id, fx: String(num(flat[1])), flat: num(flat[1]) };
  const q = /^["“](.*)["”]$/.exec(body);
  if (q && CONST_RE.test(q[1])) return { id, fx: String(num(q[1])), flat: num(q[1]) };
  return { id, fx: q ? q[1] : body, ...(q ? {} : { sum: true }), ...(range && q ? { range } : {}) };
}
/** "BASE b1 plot xr=0..2500 yr=0..250000 xl="…" yl="…" fns=oc:"48e6/x";hc:"50*x";mc:flat 6000000;tc:oc+hc" (a piece: t1:"…"@5000..9999) */
export function parseBase(line: string): BaseFig | null {
  const m = /^\s*BASE\s+([A-Za-z_]\w*)\s+plot\b(.*)$/.exec(String(line || ""));
  if (!m) return null;
  const rest = m[2], r = (k: string) => { const q = new RegExp("\\b" + k + "\\s*=\\s*(-?[\\d.,e+]+)\\s*\\.\\.\\s*(-?[\\d.,e+]+)").exec(rest); return q ? ([num(q[1]), num(q[2])] as [number, number]) : null; };
  const txt = (k: string) => { const q = new RegExp("\\b" + k + "\\s*=\\s*(?:\"([^\"]*)\"|“([^”]*)”|(\\S+))").exec(rest); return q ? q[1] ?? q[2] ?? q[3] : undefined; };
  const xr = r("xr"), yr = r("yr"), f = /\bfns\s*=\s*(.*)$/.exec(rest);
  if (!xr || !yr) return null;
  const fns = (f ? f[1] : "").split(";").map(baseFn).filter((x): x is BaseFn => !!x);
  return { id: m[1], xr, yr, xl: txt("xl"), yl: txt("yl"), fns };
}
/** The colour a BASE line takes from its id: o…/s… orange (the cost that falls), h… blue (the cost that grows), t… ink (a total), m… grey (a constant), anything else purple. MAP_PROMPT says so. */
const baseColor = (id: string) => (/^(o|s)/i.test(id) ? "S" : /^h/i.test(id) ? "H" : /^t/i.test(id) ? "ink" : /^m/i.test(id) ? "grey" : "Q");
/** The script lines a BASE stands for: the plot and its lines, ready to be prepended to a writer's brief. */
export function lowerBase(line: string): string[] {
  const b = parseBase(line);
  if (!b) return [];
  const out = [`plot ${b.id} xr=${b.xr[0]}..${b.xr[1]} yr=${b.yr[0]}..${b.yr[1]}${b.xl ? ` xl="${b.xl}"` : ""}${b.yl ? ` yl="${b.yl}"` : ""} textbook`];
  const lo = Math.min(b.yr[0], b.yr[1]), hi = Math.max(b.yr[0], b.yr[1]);
  b.fns.forEach((f) => {
    if (f.flat != null) out.push(`pflat ${b.id} ${f.id} ${f.flat} c=${/^[oshtm]/i.test(f.id) ? baseColor(f.id) : "grey"}${f.flat < lo || f.flat > hi ? " ybreak" : ""}`);
    else if (f.sum) out.push(`psum ${b.id} ${f.id} ${f.fx} c=${baseColor(f.id)}${/^t/i.test(f.id) ? " w=3" : ""}`);
    else out.push(`pfn ${b.id} ${f.id} "${f.fx}"${f.range ? ` range=${f.range}` : ""} c=${baseColor(f.id)}`);
  });
  return out;
}
/** Lint "base": a short with base= keeps the BASE ids, xr, yr, colours, ranges and line kinds, and draws every BASE line; a zoom must say so (set … note="확대"). */
export function lintBase(script: Script, line: string): Issue[] {
  const b = parseBase(line), out: Issue[] = [];
  if (!b) return out;
  const want = parseScript(lowerBase(line).map((l, k) => (k === 0 ? "#1 | base\n" : "") + l).join("\n")).script, wantLines = new Map<string, Props>();
  (want.beats[0].do || []).forEach((a) => (Array.isArray(a.lines) ? a.lines : []).forEach((L: Props) => wantLines.set(String(L.id), L)));
  let added = false;
  const have = new Map<string, Props>();
  (script.beats || []).forEach((bt, i) => (bt.do || []).forEach((a) => {
    if (!a || String(a.id) !== b.id) return;
    const n = i + 1;
    if (a.type === "plot") {
      added = true;
      if (JSON.stringify(a.xr) !== JSON.stringify(b.xr) || JSON.stringify(a.yr) !== JSON.stringify(b.yr)) out.push({ level: "error", beat: n, code: "base", msg: `plot "${b.id}" is the series' BASE figure: keep xr=${b.xr.join("..")} yr=${b.yr.join("..")} (zoom later with set ${b.id} xr=… yr=… note="확대").` });
    } else if (a.op === "set" && (a.xr != null || a.yr != null) && a.note !== "확대") out.push({ level: "error", beat: n, code: "base", msg: `set ${b.id} changes the axes of the BASE figure without the zoom mark: add note="확대".` });
    (Array.isArray(a.lines) ? a.lines : []).forEach((L: Props) => { if (!have.has(String(L.id))) have.set(String(L.id), L); });
  }));
  if (!added) { out.push({ level: "error", beat: 0, code: "base", msg: `This short continues the BASE figure "${b.id}" but never adds "plot ${b.id}". Start from the BASE lines given in the brief.` }); return out; }
  const lowered = lowerBase(line);
  wantLines.forEach((L, id) => {
    const h = have.get(id), src = lowered.find((x) => new RegExp(`^\\S+ ${b.id} ${id}\\b`).test(x)) || id;
    if (!h) { out.push({ level: "error", beat: 0, code: "base", msg: `Line "${id}" of the BASE figure is missing: draw every BASE line exactly as given (${src}).` }); return; }
    if ((L.gen || "") !== (h.gen || "")) out.push({ level: "error", beat: 0, code: "base", msg: `Line "${id}" of the BASE figure is drawn with ${L.gen}, not ${h.gen}: write it exactly as given (${src}).` });
    else if (L.fx != null && h.fx != null && String(L.fx).replace(/\s/g, "") !== String(h.fx).replace(/\s/g, "")) out.push({ level: "error", beat: 0, code: "base", msg: `Line "${id}" of the BASE figure must keep its function "${L.fx}".` });
    if (JSON.stringify(L.range || null) !== JSON.stringify(h.range || null)) out.push({ level: "error", beat: 0, code: "base", msg: `Line "${id}" of the BASE figure keeps its range${L.range ? ` range=${L.range.join("..").replace("Infinity", "")}` : " (the whole x axis)"}.` });
    if ((L.color || "") !== (h.color || "")) out.push({ level: "error", beat: 0, code: "base", msg: `Line "${id}" of the BASE figure keeps its colour c=${L.color}.` });
  });
  return out;
}

export function parseScript(text: string, ctx: Ctx = {}): Parsed {
  const issues: Issue[] = [], script: Script = { beats: [] }, plan: Plan = {}, labels: string[] = [], dels: string[] = [], has: Record<string, boolean> = dict();
  const err = (beat: number, msg: string) => issues.push({ level: "error", beat, code: "syntax", msg });
  const steps: Record<number, Props> = {}, quiz: Quiz[] = [];
  const plots: Record<string, PlotSt> = dict(), eqIds = new Set<string>();
  const units: Record<string, UnitOf> = dict(ctx.units); // the unit each object's number carries, so a term that flies out of it keeps it
  const grid: Record<string, [number, number]> = dict(ctx.grid);
  const unseated: string[] = [], seenIds = new Set<string>(), live = new Map<string, number>(); // live: the row of each placed thing now on screen
  let hintsMemo: Record<string, number> | null = null, linksMemo: [string, string][] | null = null; // the stage each thing names in its own caption (see stageHints) and the script's arrows, read once when a thing has no seat
  // the bars written without a name: over TIME they stand on the axis (the stage label names them)
  const axisBar: Record<string, boolean> = dict();
  for (const l of String(text || "").split("\n")) { const m = /^\s*bar\s+([A-Za-z_]\w*)\b(.*)$/.exec(l); if (m) axisBar[m[1]] = !/(^|\s)["“]/.test(m[2]); }
  let reachT: Reach | null = null; // circleReach, made when a thing under TIME needs a seat
  const reach = reachOf(String(text || "")), life = lifeOf(String(text || "")), barV = barValues(String(text || "")), barPx = barUnit(Object.keys(barV).map((k) => barV[k]));
  let beat: Beat | null = null, n = 0;
  const parts = splitStudy(String(text || "").replace(/\r/g, "")), raw = parts.scenes.split("\n");
  const warnH = (msg: string, code = "syntax") => issues.push({ level: "warn", beat: 0, code, msg });
  const errT = (msg: string) => issues.push({ level: "error", beat: 0, code: "time", msg });
  const cut = (rest: string) => rest.split("|").map((x) => x.trim().replace(/^["“]|["”]$/g, "")).filter(Boolean);
  const chars = (x: string) => Array.from(x.replace(/\s/g, "")).length;
  // TIME changes how GRID is read, and it may come after GRID, so it is read first
  const timeRaw = raw.find((l) => /^\s*TIME\s/.test(l));
  let stages: string[] | null = null, timeOn = false; // stages: valid labels; timeOn: GRID is read as stages and the axis is drawn
  if (timeRaw) {
    const ls = cut(timeRaw.trim().slice(4));
    if (ls.length < 2 || ls.length > 4) errT(`TIME has ${ls.length} stage label${ls.length === 1 ? "" : "s"}; write 2 to 4, separated by "|" ("TIME 오늘 | 3개월 뒤").`);
    else { stages = ls; script.time = ls; const long = ls.filter((x) => chars(x) > 8); if (long.length) errT(`The stage label${long.length > 1 ? "s" : ""} ${long.map((x) => `"${x}"`).join(", ")} of TIME ${long.length > 1 ? "are" : "is"} too long to sit under ${long.length > 1 ? "their columns" : "its column"}; 8 characters at most.`); }
  }
  const placedRow = new Map<string, { y: number; type: string; named: boolean }>(); // the row line of every placed thing, for the axis under them all
  for (let ln = 0; ln < raw.length; ln++) {
    let line = raw[ln].trim();
    if (!line || line === "---" || line.startsWith("```") || line.startsWith("//")) continue;
    // ----- scene header
    if (line[0] === "#") {
      const bar = line.indexOf("|"), head = (bar >= 0 ? line.slice(0, bar) : line).slice(1).trim().split(/\s+/), say = bar >= 0 ? line.slice(bar + 1).trim() : "";
      const label = (head.shift() || "").replace(/[.:)]$/, "");
      if (head.some((w) => /^(DEL|DELETE|삭제)$/i.test(w))) { dels.push(label); beat = null; continue; }
      beat = { do: [] };
      for (const w of head) {
        let m: RegExpExecArray | null;
        if ((m = /^s(?:tep)?=?(\d+)$/i.exec(w))) beat.step = +m[1];
        else if (/^hard!?$/i.test(w)) beat.hard = true;
        else if ((m = /^dur=(\d+(?:\.\d+)?)$/i.exec(w))) beat.dur = +m[1];
        else if ((m = /^ref=(\S+)$/i.exec(w))) beat.ref = m[1];
      }
      if (say) beat.say = say.replace(/^["“]|["”]$/g, "");
      script.beats.push(beat);
      labels.push(label);
      n = script.beats.length;
      continue;
    }
    let sp = line.search(/\s/), word = sp < 0 ? line : line.slice(0, sp), rest = sp < 0 ? "" : line.slice(sp + 1).trim();
    // the name of a picture used as if it were a type ("ship s1 ..."): it is an icon of that name
    if (beat && sp > 0 && !TYPES.has(word) && !OPS.has(word) && (ICONS[word] || ICON_ALIAS[word]) && /^[A-Za-z_]\w*(\s|$)/.test(rest)) { const k = rest.search(/\s/); rest = (k < 0 ? rest : rest.slice(0, k)) + " " + word + (k < 0 ? "" : rest.slice(k)); word = "icon"; }
    const W = word.toUpperCase().replace(/:$/, "");
    // ----- header and footer lines
    if (!beat || ["END", "QUIZ", "TITLE", "GOAL", "ROUTE", "PICTURE", "GRID", "NEEDS", "GIVEN", "STEP", "TERM", "TRAP", "PART", "VIEWER", "HOOK", "CARD", "TIME", "VALUE", "OPEN"].includes(W) && word === word.toUpperCase()) {
      if (W === "TITLE") { script.title = rest; has.title = true; continue; }
      if (W === "VIEWER") { plan.viewer = rest; continue; }
      if (W === "GOAL") { plan.goal = rest; has.goal = true; continue; }
      if (W === "ROUTE") { plan.route = rest; has.route = true; continue; }
      if (W === "NEEDS") { plan.needs = rest; has.needs = true; continue; }
      if (W === "PICTURE") { plan.picture = rest; has.picture = true; continue; }
      if (W === "GRID") {
        plan.grid = rest; has.grid = true;
        // with TIME the rows of GRID hold one seat per stage; older films give one group per stage. timeReading says which reading the arrows agree with.
        const how = stages ? timeReading(rest, stages.length, linksOf(String(text || "")), new Set(Object.keys(axisBar)), stageHints(String(text || ""), stages)) : null;
        if (stages && !how) errT(`TIME names ${stages.length} stages but a row of GRID with pillars (or with more than three seats) has more seats than that. With TIME every row of GRID (the part between "/") holds one seat per stage from left to right, "-" for an empty one: at most ${stages.length} seats in a row of pillars.`);
        if (how && how.kind === "depth") warnH(`GRID was read along its arrows as a tree growing to the right: ${how.line}.`, "time");
        timeOn = !!how;
        Object.assign(grid, how ? (how.kind === "rows" ? timeRowSeats(rest, stages!.length, circleReach(String(text || ""), reach)) : timeSeats(how.line, reach)) : gridSeats(rest, reach));
        continue;
      }
      if (W === "TIME") { has.time = true; continue; } // read before the scenes
      if (W === "VALUE") { has.value = true; const v = rest.replace(/^["“]|["”]$/g, "").trim(); if (!timeRaw) warnH(`VALUE names the vertical axis of a TIME picture; without a TIME line it was left out.`, "time"); else if (chars(v) > 6) errT(`VALUE "${v}" is too long to stand beside the top of the vertical axis; 6 characters at most.`); else if (v) script.vname = v; continue; }
      if (W === "HOOK") { has.hook = true; const k = cut(rest); if (k.length < 3 || k.length > 4) warnH(`HOOK has ${k.length} chunk${k.length === 1 ? "" : "s"}; it needs 3 or 4 separated by "|", so it was left out and the title opens the short.`, "hook"); else { script.hook = k; const long = k.filter((x) => chars(x) > 7); if (long.length) warnH(`HOOK chunk${long.length > 1 ? "s" : ""} ${long.map((x) => `"${x}"`).join(", ")} ${long.length > 1 ? "are" : "is"} longer than 7 characters and will be drawn small.`, "hook"); } continue; }
      if (W === "CARD") { has.card = true; const k = cut(rest).slice(0, 3); if (k.length) { script.card = k; if (chars(k[0]) > 8) warnH(`The big title of CARD ("${k[0]}") is longer than 8 characters and will be drawn small.`, "card"); } continue; }
      if (W === "GIVEN") {
        plan.given = (plan.given || []).concat(rest.split(/\s*[;|]\s*/).filter(Boolean).map((g) => { const k = g.indexOf("="), v = (k < 0 ? g : g.slice(0, k)).trim(); return { v: NUM.test(v) ? parseFloat(v) : v, is: k < 0 ? "" : g.slice(k + 1).trim() }; }));
        has.given = true;
        continue;
      }
      if (W === "STEP") {
        const m = /^(\d+)[.:)]?\s*(.*)$/.exec(rest);
        if (m) { const [q, idea] = m[2].split(/\s*=>\s*/); steps[+m[1]] = { q: (q || "").trim(), idea: (idea || "").trim() }; has.step = true; } else err(0, `Line ${ln + 1}: STEP needs a number: "STEP 3 question => idea".`);
        continue;
      }
      if (W === "TERM") {
        plan.terms = (plan.terms || []).concat(rest.split(/\s*[;|]\s*/).filter(Boolean).map((g) => { const k = g.indexOf("="); return { t: (k < 0 ? g : g.slice(0, k)).trim(), plain: k < 0 ? "" : g.slice(k + 1).trim() }; }));
        has.term = true;
        continue;
      }
      if (W === "TRAP") { plan.trap = rest; has.trap = true; continue; }
      if (W === "OPEN") { // v2: the short opens from source page p, zooming to the crop of item and landing on object to
        const o: Props = dict();
        tokens(rest).forEach((t) => { if (t.k) o[t.k] = t.s; else if (!t.q && /^p?\.?\d+$/.test(t.s) && o.p == null) o.p = t.s; });
        const p = parseInt(String(o.p ?? "").replace(/^p\.?/, ""), 10);
        if (p > 0) { script.open = { p }; if (o.item) script.open.item = String(o.item); if (o.to) script.open.to = String(o.to); const bx = String(o.box || "").split(",").map(Number); if (bx.length === 4 && bx.every((v) => isFinite(v))) script.open.box = bx; }
        else warnH(`OPEN needs the page: "OPEN p=16 to=c1".`, "open");
        has.open = true;
        continue;
      }
      if (W === "PART") {
        const m = /^(\d+)\s*\/\s*(\d+)\s*(.*)$/.exec(rest);
        if (m) plan.part = { n: +m[1], of: +m[2], next: m[3].replace(/^[|\s]*(next\s*[=:])?\s*/i, "").replace(/^["“]|["”]$/g, "") };
        has.part = true;
        continue;
      }
      if (W === "END") { script.takeaway = rest; has.end = true; beat = null; continue; }
      if (W === "QUIZ") { const c = choiceLine(rest); if (c.choices.length >= 2) quiz.push(c); else err(0, `Line ${ln + 1}: QUIZ needs a question and at least two choices separated by "|".`); has.quiz = true; beat = null; continue; }
      if (!beat) { if (script.beats.length || /^[a-z]/.test(word)) err(0, `Line ${ln + 1}: "${word}" is outside a scene. Start a scene with "#n | sentence".`); continue; }
    }
    // ----- lines inside a scene
    if (!ASCII.test(word)) { issues.push({ level: "warn", beat: n, code: "syntax", msg: `Line ${ln + 1}: skipped a line that is not notation ("${line.slice(0, 30)}").` }); continue; }
    const acts = beat.do as Action[], op = word.toLowerCase(), toks = tokens(rest);
    const bare = (t: Tok) => !t.q && !t.k;
    if (op === "focus") { beat.focus = (beat.focus || []).concat(toks.filter(bare).flatMap((t) => list(t.s))); continue; }
    if (op === "ask") { const c = choiceLine(rest); beat.ask = c; if (c.choices.length < 2) err(n, `Line ${ln + 1}: ask needs a question and 2 or 3 choices separated by "|".`); continue; }
    if (op === "cam") { const c: Props = {}; for (const t of toks) { const m = POS.exec(t.s); if (t.k) c[t.k] = kvValue(t.k, t); else if (m) { c.x = +m[1]; c.y = +m[2]; } } beat.cam = c; continue; }
    if (op === "del" || op === "pulse") { const at = toks.find((t) => t.k === "at"); toks.filter(bare).flatMap((t) => list(t.s)).forEach((id) => { acts.push(Object.assign({ op, id }, at ? { at: parseFloat(at.s) } : {})); if (op === "del") live.delete(id); }); continue; }
    if (op === "keep" || op === "clear") { // the time axis is the floor of the picture: wiping the things on it leaves it
      const kv = toks.find((t) => t.k === "keep"), ids = toks.filter(bare).flatMap((t) => list(t.s)).filter((x) => x !== "keep" && x !== "except");
      if (op === "clear" && !kv && ids.length && !/\b(keep|except)\b/.test(rest)) ids.forEach((id) => { acts.push({ op: "del", id }); live.delete(id); });
      else { const keepIds = (kv ? list(kv.s) : ids).concat(timeOn || ctx.time ? ["_axis"] : []); acts.push({ op: "clear", keep: keepIds }); Array.from(live.keys()).forEach((k) => { if (!keepIds.includes(k)) live.delete(k); }); }
      continue;
    }
    if (op === "send") {
      const a: Action = { op: "send" };
      for (const t of toks) { if (t.k) a[ALIAS[t.k] || t.k] = kvValue(ALIAS[t.k] || t.k, t); else if (t.q) a.str = t.s; else if (!link(a, t.s)) { if (COLORS.has(t.s)) a.color = t.s; else if (ASCII.test(t.s) && a.icon == null) a.icon = t.s; else a.str = a.str ? a.str + " " + t.s : t.s; } }
      // a token named by the id of an icon on screen ("send sell>inv cpn" after "icon cpn ticket") travels as that icon's picture
      if (typeof a.icon === "string" && !ICONS[a.icon]) { const ic = ICON_ALIAS[a.icon.toLowerCase()] || (/^[A-Za-z_]\w*$/.test(a.icon) ? (new RegExp("^\\s*icon\\s+" + a.icon + "\\s+([A-Za-z_]\\w*)", "m").exec(String(text || "")) || [])[1] : ""); if (ic) a.icon = ICON_ALIAS[ic.toLowerCase()] || ic.toLowerCase(); }
      if (a.from == null || a.to == null) err(n, `Line ${ln + 1}: send needs "from>to".`);
      acts.push(a);
      continue;
    }
    if (PLOT_OPS.has(op)) {
      const plot = toks[0] && bare(toks[0]) ? toks[0].s : "", st = plots[plot];
      if (!st) { err(n, `Line ${ln + 1}: ${op} names plot "${plot}" which was not added.`); continue; }
      const at = toks.find((t) => t.k === "at"), r = lowerPlotOp(op, toks.filter((t) => t.k !== "at"), st, plot, line);
      if (r.err) { err(n, `Line ${ln + 1}: ${r.err}`); continue; }
      const when = at ? { at: parseFloat(at.s) } : {};
      if (r.line) {
        [r.line].concat(r.extra || []).forEach((L) => { const k = st.lines.findIndex((x) => x.id === L.id); if (k >= 0) st.lines[k] = L; else st.lines.push(L); });
        acts.push(Object.assign({ op: "set", id: plot, lines: st.lines.map((x) => Object.assign({}, x)), src: line }, when));
      } else if (r.mark) {
        st.marks.push(r.mark);
        acts.push(Object.assign({ op: "set", id: plot, marks: st.marks.map((x) => Object.assign({}, x)), src: line }, when));
      } else if (r.dot) acts.push(Object.assign(r.dot, when));
      continue;
    }
    if (op === "pline" || op === "pmark") {
      const plot = toks[0] && bare(toks[0]) ? toks[0].s : "", st = plots[plot];
      if (!st) { err(n, `Line ${ln + 1}: ${op} names plot "${plot}" which was not added.`); continue; }
      const at = toks.find((t) => t.k === "at");
      if (op === "pline") {
        const L: Props = { id: toks[1] && bare(toks[1]) ? toks[1].s : "l" + st.lines.length, pts: [] };
        for (const t of toks.slice(2)) { const m = POS.exec(t.s); if (t.k) L[ALIAS[t.k] || t.k] = kvValue(ALIAS[t.k] || t.k, t); else if (t.q) L.str = t.s; else if (m) L.pts.push([+m[1], +m[2]]); else if (COLORS.has(t.s)) L.color = t.s; else if (t.s === "dash") L.dash = true; }
        const k = st.lines.findIndex((x) => x.id === L.id);
        if (k >= 0) st.lines[k] = L; else st.lines.push(L);
        acts.push(Object.assign({ op: "set", id: plot, lines: st.lines.map((x) => Object.assign({}, x)), src: line }, at ? { at: parseFloat(at.s) } : {}));
      } else {
        const M: Props = {};
        for (const t of toks.slice(1)) { if (t.k) M[t.k] = t.k === "c" || t.k === "color" ? symCol(t.s) : kvValue(t.k, t); else if (t.q) M.str = t.s; else if (NUM.test(t.s) && M.x == null) M.x = parseFloat(t.s); else if (t.s === "dash" || t.s === "wall") M[t.s] = true; else M.str = M.str ? M.str + " " + t.s : t.s; }
        st.marks.push(M);
        acts.push(Object.assign({ op: "set", id: plot, marks: st.marks.map((x) => Object.assign({}, x)), src: line }, at ? { at: parseFloat(at.s) } : {}));
      }
      continue;
    }
    const isSet = op === "set", isAdd = TYPES.has(op);
    if (!isSet && !isAdd) { err(n, `Line ${ln + 1}: unknown word "${word}". A scene line starts with an object type (node, box, icon, calc ...) or set, del, keep, clear, pulse, send, focus, ask.`); continue; }
    const id = toks.length && bare(toks[0]) ? toks.shift()!.s : "";
    if (!id || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(id)) { err(n, `Line ${ln + 1}: "${word}" needs an id (letters and digits) right after it.`); continue; }
    const a: Action = isSet ? { op: "set", id } : { id, type: op };
    const type = isSet ? "" : op, strs: string[] = [], loose: string[] = [];
    if (type === "calc") {
      const k = toks.findIndex((t, i) => i > 0 && !!t.k), body = k < 0 ? toks : toks.slice(0, k), tail = k < 0 ? [] : toks.slice(k);
      // a place is followed by the first term, a number by an operator: "45,500 − 5,500 = 40,000원" starts with forty-five thousand five hundred
      const opNext = body.length > 1 && !body[1].q && /^[+\-−–×*÷/=≈]$/.test(body[1].s);
      const p0 = body.length && !body[0].q && !groupedNum(body[0].s) && !opNext ? POS.exec(body[0].s) : null;
      if (p0) { a.x = +p0[1]; a.y = +p0[2]; body.shift(); }
      else if (body.length && !body[0].q && slotXY(body[0].s)) body.shift(); // a calculation finds its own place
      a.terms = calcTerms(body);
      for (const t of tail) if (t.k) a[ALIAS[t.k] || t.k] = kvValue(ALIAS[t.k] || t.k, t);
      // units: a number that flies out of an object keeps that object's unit when it is that object's number. A different number
      // (0.25 out of a bar that shows 1원 and is named "주식 0.25주") takes the unit written beside it on the object, or none: a unit is never guessed.
      // "suf=" names the unit of the result.
      const ts = a.terms as unknown[], eq = ts.findIndex((x) => x === "=" || x === "≈");
      ts.forEach((x, k) => {
        if (!x || typeof x !== "object") return;
        const tm = x as Props;
        // the unit travels with the number, the sign does not: a number is drawn and counted as it is written, so "15@gr − 5@gs" out of a circle
        // that shows −5만원 reads 15만원 − 5만원, and a term written with its own minus ("−5@gs") keeps that minus and still takes the unit
        const signed = typeof tm.pre === "string" && /^[−–+-]$/.test(tm.pre.trim()) && tm.suf == null;
        if (typeof tm.v !== "number" || ((tm.pre != null || tm.suf != null) && !signed)) return;
        const u = tm.from != null ? units[String(tm.from)] : undefined;
        const own = !u ? undefined : (u.pre || u.suf) && (u.v == null || sameNum(u.v, tm.v)) ? u : unitIn(u.texts, tm.v);
        if (own && (own.pre || own.suf)) { const pre = String(own.pre || "").replace(/^\s*[−–+-]\s*/, ""); if (pre) tm.pre = (signed ? tm.pre : "") + pre; if (own.suf) tm.suf = own.suf; }
        else if (!signed && !u && ((eq >= 0 && k > eq) || tm.from == null)) { if (a.pre != null) tm.pre = a.pre; if (a.suf != null) tm.suf = a.suf; }
      });
      delete a.pre; delete a.suf;
      // a sum or a difference is of like things: when the units that are written all agree, the bare numbers carry the same unit
      const numsT = ts.filter((x) => !!x && typeof x === "object" && typeof (x as Props).v === "number") as Props[];
      if (numsT.length > 1 && !ts.some((x) => typeof x === "string" && ["×", "÷"].includes(CALC_OP[x] || ""))) {
        // the sign of one number is not a unit: "1000 − 10000 = −9000원" gives the bare numbers 원, not "−"
        const unsign = (x: unknown) => String(x || "").replace(/[−–+-]/g, ""), written = numsT.filter((t) => t.pre != null || t.suf != null), key = (t: Props) => `${unsign(t.pre)}|${t.suf || ""}`;
        if (written.length && written.every((t) => key(t) === key(written[0]))) numsT.forEach((t) => { if (t.pre == null && t.suf == null) { if (unsign(written[0].pre)) t.pre = unsign(written[0].pre); if (written[0].suf) t.suf = written[0].suf; } });
      }
      const res = eq >= 0 ? (ts.slice(eq + 1).find((x) => x && typeof x === "object") as Props | undefined) : undefined;
      if (res) units[id] = { pre: res.pre, suf: res.suf, v: typeof res.v === "number" ? res.v : undefined };
      acts.push(a);
      continue;
    }
    let gotPos = false;
    // a pillar always has an amount: when its line holds one number only, that number is the amount, even if it could be a place ("bar b 45,500")
    const digits = type === "bar" || (isSet && barV[id] != null) ? toks.filter((t) => !t.k && !t.q && /\d/.test(t.s) && !slotXY(t.s)) : [];
    const amount = digits.length === 1 && /^\d{1,3},\d{3}$/.test(digits[0].s) ? digits[0] : null;
    for (const t of toks) {
      if (t.k) { const k = ALIAS[t.k] || t.k; a[k] = k === "hi" && (type === "eq" || eqIds.has(id)) ? t.s : k === "color" && (type === "eq" || eqIds.has(id)) ? symCol(t.s) : kvValue(k, t); continue; }
      if (t.q) { strs.push(t.s); continue; }
      if (type === "page" && a.p == null && /^p?\.?\d+$/.test(t.s)) { a.p = parseInt(t.s.replace(/^p\.?/, ""), 10); continue; }
      const s = t.s, m = groupedNum(s) || t === amount ? null : POS.exec(s);
      if (m && !gotPos) { a.x = +m[1]; a.y = +m[2]; gotPos = true; continue; }
      const sl = gotPos ? null : slotXY(s);
      if (sl) { a.x = sl[0]; a.y = sl[1]; gotPos = true; continue; }
      if ((["arrow", "line", "brace"].includes(type) || type === "") && s.includes(">") && link(a, s)) continue;
      if (type === "sign" && /[>~|]/.test(s) && !POS.test(s)) { a.between = s.split(/[>~|]/).filter(Boolean); continue; }
      if (type === "dot" && /^[A-Za-z_]\w*\.[A-Za-z_]\w*$/.test(s)) { [a.plot, a.line] = s.split("."); continue; }
      // the thing a tag hangs on comes first. A thing may be named like a side ("left" for what is left): then that word is the thing, and the side follows it
      if (type === "note" && a.to == null && (!SIDES.has(s) || !!life[s]) && /^@?[A-Za-z_]\w*$/.test(s)) { a.to = s.replace(/^@/, ""); continue; }
      if (COLORS.has(s)) { a.color = s === "gray" ? "grey" : s; continue; }
      if (SIDES.has(s) && (type === "note" || type === "brace" || isSet)) { a.side = s; continue; }
      if (TONES.has(s)) { a.tone = s; continue; }
      if (s === "dash" || s === "both" || s === "hard") { a[s] = true; continue; }
      if ((s === "textbook" && (type === "plot" || isSet)) || (s === "flat" && (type === "bar" || isSet)) || (s === "crop" && (type === "page" || isSet))) { a[s] = true; continue; }
      if (type === "icon" && a.name == null && ASCII.test(s)) { const nm = s.toLowerCase(); a.name = ICON_ALIAS[nm] || nm; continue; }
      if ((isSet || ["node", "box", "num", "bar", "text"].includes(type)) && a.value == null && setValue(a, s)) continue;
      loose.push(s);
    }
    if (!strs.length && loose.length && loose.some((x) => !ASCII.test(x) || !/[A-Za-z]/.test(x))) { strs.push(loose.join(" ")); loose.length = 0; }
    if (loose.length) err(n, `Line ${ln + 1}: could not read "${loose.join(" ")}" in "${line.slice(0, 60)}". Put text in double quotes and write other settings as key=value.`);
    if (strs.length) {
      if (type === "scale") { a.left = a.left ?? strs[0]; if (strs[1] != null) a.right = a.right ?? strs[1]; }
      else if (type === "dots") a.cap = a.cap ?? strs[0];
      else if (type === "icon" || type === "num") a.cap = a.cap ?? strs[0];
      else { a.str = strs[0]; if (strs[1] != null) a[type === "box" ? "sub" : "cap"] = strs[1]; }
    }
    if (type === "plot") plots[id] = { lines: [], marks: [], xr: pair(a.xr, [0, 1]), yr: pair(a.yr, [0, 1]), fns: dict(), breaks: [] };
    else if (isSet && plots[id]) { if (a.xr) plots[id].xr = pair(a.xr, plots[id].xr); if (a.yr) plots[id].yr = pair(a.yr, plots[id].yr); }
    if (type === "eq") eqIds.add(id);
    if ((timeOn || ctx.time) && (type === "arrow" || type === "line") && a.from != null) a.across = true; // see lineEnds
    // four stages leave 250 px between columns: a big circle (r=96, copied from the examples) leaves no room for the label of the arrow between two
    if ((timeOn || ctx.time) && (stages || []).length >= 4 && Number(a.r) > 80 && (type === "node" || (isSet && units[id] && !barV[id]))) a.r = 80;
    if (type === "bar") a.scale = barPx; else if (isSet && barV[id] != null) delete a.scale; // the engine sets the measure of the bars
    {
      const words = [a.str, a.cap, a.sub, a.badge, a.left, a.right].filter((x): x is string => typeof x === "string" && x !== ""), was = units[id];
      // the sign of the value a set replaces: a new value with no sign drops an old minus ("set g 0원" on "−1,000원" is "0원", not "−0원"),
      // and a negative one keeps the money sign that stood there ("set b -50" on "$100")
      if (isSet && a.value != null && was) {
        const old = String(was.pre || "");
        if (a.pre == null && /^[−–-]$/.test(old.trim())) a.pre = "";
        else if (a.pre === "" && (a.value as number) < 0 && /[^\s−–+-]/.test(old)) a.pre = old.replace(/[−–+-]/g, "").trim();
      }
      if (a.value != null) units[id] = { pre: a.pre, suf: a.suf, v: typeof a.value === "number" ? a.value : undefined, texts: words.concat((was && was.texts) || []) };
      else if (words.length) units[id] = Object.assign({}, was, { texts: words.concat((was && was.texts) || []) });
    }
    // Under a time axis a thing without a seat joins the column of what its scene last worked with (else of the newest thing on screen): every seat
    // there is a column of a stage, and the rows of two groups can be half a row apart, so the "free row" of the plain picture below would land on a neighbour.
    // It takes the nearest place under that thing that stays free for as long as it is on screen, else the nearest above, else the foot of the column.
    if (!isSet && !gotPos && !grid[id] && PLACED_T.includes(type) && timeOn) {
      const me = life[id] || { a: n, b: Infinity, ord: 0 };
      const rT = reachT || (reachT = circleReach(String(text || ""), reach)), upOf = (k: string) => Math.max(UP, rT[k] ? rT[k].up : UP), downOf = (k: string) => Math.max(DOWN, rT[k] ? rT[k].down : DOWN);
      const worked = acts.flatMap((x) => [x.id, x.from, x.to]).filter((k): k is string => typeof k === "string" && !!grid[k]);
      let near = worked.length ? worked[worked.length - 1] : Array.from(live.keys()).filter((k) => grid[k]).pop();
      const xs = TIME_XS[(stages || []).length] || TIME_XS[4];
      // Its own words and its own number come before "whatever came last": a caption that names a stage puts the thing in that stage, and a pillar is
      // numbered with the pillar or the stage it belongs to ("c1" beside "e1", "c5" at "5년차"). A pillar then goes by the pillar of its column.
      const hintsT = hintsMemo || (hintsMemo = stageHints(String(text || ""), stages || []));
      let xOwn: number | null = hintsT[id] != null && xs[hintsT[id]] != null ? xs[hintsT[id]] : null;
      const tail = (k: string) => (/(\d+)$/.exec(k) || [])[1];
      if (xOwn == null && type === "bar" && tail(id) != null) {
        const sib = Array.from(new Set(Object.keys(grid).filter((k) => k !== id && axisBar[k] != null && tail(k) === tail(id)).map((k) => grid[k][0])));
        const lab = (stages || []).map((l, j) => (new RegExp(`(^|\\D)${tail(id)}(\\D|$)`).test(String(l)) ? j : -1)).filter((j) => j >= 0);
        if (sib.length === 1) xOwn = sib[0]; else if (!sib.length && lab.length === 1) xOwn = xs[lab[0]] ?? null;
      }
      if (xOwn != null && type === "bar") { const own = Object.keys(grid).filter((k) => grid[k][0] === xOwn && axisBar[k] != null).sort((p, q) => grid[p][1] - grid[q][1]).pop(); if (own) near = own; }
      // An arrow runs on in time: what a seated thing points at stands one stage later (what points at it, one stage earlier), level with it when that place is free.
      if (xOwn == null) {
        const links = linksMemo || (linksMemo = linksOf(String(text || ""))), at = (k: string) => xs.indexOf(grid[k][0]), cols = new Map<number, string>();
        links.forEach(([p, q]) => { if (q === id && grid[p] && at(p) >= 0 && at(p) + 1 < xs.length) cols.set(xs[at(p) + 1], p); if (p === id && grid[q] && at(q) > 0) cols.set(xs[at(q) - 1], q); });
        if (cols.size === 1) { xOwn = Array.from(cols.keys())[0]; near = cols.get(xOwn); }
      }
      const x0 = xOwn != null ? xOwn : near ? grid[near][0] : xs[0], yNear = near ? grid[near][1] : 0;
      // pillars with no name in the bottom row stand on the axis: nothing may sit under them, or the axis drops away and they float.
      // Then a thing that finds no place above them in its column takes the nearest column that has one.
      const ys0 = Object.keys(grid).map((k) => grid[k][1]), feet = Object.keys(grid).filter((k) => axisBar[k] && grid[k][1] === Math.max(...ys0));
      const floor = type !== "bar" && feet.length ? grid[feet[0]][1] : Infinity;
      const placeIn = (x: number): number | null => {
        const inCol = Object.keys(grid).filter((k) => grid[k][0] === x && life[k] && life[k].a <= me.b && me.a <= life[k].b);
        const free = (y: number) => inCol.every((k) => y + downOf(id) <= grid[k][1] - upOf(k) || y - upOf(id) >= grid[k][1] + downOf(k));
        const cand = Array.from(new Set(ys0.concat(inCol.map((k) => grid[k][1] + downOf(k) + upOf(id))))).filter((y) => y >= TOP + upOf(id) && y < floor && free(y));
        // a free height level with the thing worked with (its own row, in another column) is a place under it too
        const under = cand.filter((y) => y >= yNear).sort((p, q) => p - q), over = cand.filter((y) => y < yNear).sort((p, q) => q - p);
        return under.length ? under[0] : over.length ? over[0] : floor < Infinity ? null : Math.max(TOP, ...inCol.map((k) => grid[k][1] + downOf(k))) + upOf(id);
      };
      let seat: [number, number] | null = null;
      for (const x of [x0].concat(xs.filter((v) => v !== x0).sort((p, q) => Math.abs(p - x0) - Math.abs(q - x0)))) { const y = placeIn(x); if (y != null) { seat = [x, y]; break; } }
      grid[id] = seat || [x0, Math.max(TOP, ...Object.keys(grid).filter((k) => grid[k][0] === x0).map((k) => grid[k][1] + downOf(k))) + upOf(id)];
      unseated.push(id);
    }
    // not in the GRID line and no place given: the engine seats it. The whole short is known, so nothing lands on a seat that is taken later,
    // and the picture keeps reading from the top down in the order things appear.
    if (!isSet && !gotPos && !grid[id] && PLACED_T.includes(type)) {
      const isTall = (k: string) => !!reach[k] && (reach[k].down > DOWN || reach[k].up > UP);
      const me = life[id] || { a: n, b: Infinity, ord: 0 };
      // the things without a seat that this scene adds sit together in one row
      const mates = isTall(id) ? [id] : [id].concat(Object.keys(life).filter((k) => k !== id && !grid[k] && life[k].a === me.a && !isTall(k)).sort((p, q) => life[p].ord - life[q].ord)).slice(0, 3);
      const span = { a: me.a, b: Math.max(...mates.map((k) => (life[k] ? life[k].b : Infinity))) };
      const rows = new Map<number, string[]>();
      Object.keys(grid).forEach((k) => { rows.set(grid[k][1], (rows.get(grid[k][1]) || []).concat(k)); });
      const ys = Array.from(rows.keys()).sort((p, q) => p - q), nowYs = Array.from(live.values()), lowNow = nowYs.length ? Math.max(...nowYs) : 0;
      const busy = (y: number) => (rows.get(y) || []).filter((k) => life[k] && life[k].a <= span.b && span.a <= life[k].b);
      const plain = (y: number) => (rows.get(y) || []).every((k) => !isTall(k));
      const cols = mates.length === 1 ? ["M"] : mates.length === 2 ? ["L", "R"] : ["A", "B", "C"];
      let done = false;
      if (!isTall(id)) {
        // 1. a row nobody uses while these things are on screen. The row just under what is on screen now comes first.
        const free = ys.filter((y) => !busy(y).length && plain(y)), under = free.filter((y) => y > lowNow), over = free.filter((y) => y < lowNow);
        const y = under.length ? under[0] : over.length ? over[over.length - 1] : null;
        if (y != null) { mates.forEach((k, j) => { grid[k] = [COLS[cols[j]], y]; }); done = true; }
        // 2. one thing alone: a free side of a row that is in use now, the lowest such row first (the newest part of a picture is at its bottom)
        if (!done && mates.length === 1) for (const y2 of ys.filter((v) => nowYs.includes(v)).reverse()) {
          if (!plain(y2)) continue; // a tall thing fills its row
          const xs = busy(y2).map((k) => grid[k][0]), x = [COLS.C, COLS.A].find((c) => xs.every((v) => Math.abs(v - c) >= 340));
          if (x != null) { grid[id] = [x, y2]; done = true; break; }
        }
      }
      if (!done) { // 3. a new row right under the rows that have been used so far; the rows still waiting for their things move down to make room
        const seenYs = ys.filter((y) => (rows.get(y) || []).some((k) => seenIds.has(k))), base = seenYs.length ? seenYs[seenYs.length - 1] : null;
        const up = Math.max(UP, ...mates.map((k) => (reach[k] ? reach[k].up : UP))), down = Math.max(DOWN, ...mates.map((k) => (reach[k] ? reach[k].down : DOWN)));
        const baseDown = base == null ? 0 : Math.max(DOWN, ...(rows.get(base) || []).map((k) => (reach[k] ? reach[k].down : DOWN)));
        const y = base == null ? TOP + up : base + baseDown + up;
        ys.filter((v) => base == null || v > base).forEach((v) => (rows.get(v) || []).forEach((k) => { grid[k] = [grid[k][0], grid[k][1] + up + down]; }));
        mates.forEach((k, j) => { grid[k] = [COLS[cols[j]], y]; });
      }
      mates.forEach((k) => unseated.push(k));
    }
    // a seat from the GRID line, when the line itself gives no place
    if (!isSet && !gotPos && grid[id] && !["arrow", "line", "brace", "note", "sign", "dot"].includes(type)) { a.x = grid[id][0]; a.y = grid[id][1]; gotPos = true; a._seat = true; }
    // tall things hang down from their row instead of straddling it
    if (!isSet && gotPos && typeof a.y === "number" && PLACED_T.includes(type)) { seenIds.add(id); live.set(id, a.y as number); }
    const hung = !isSet && gotPos && (a._seat || ROWS.includes(a.y as number)) ? hangOf(type, a) : null;
    if (hung != null) a.y = (a.y as number) - 80 + hung;
    // the row line it stands on; a tall thing given as a position (a script written back by toText) was hung from its row, so the line is found again
    if (!isSet && typeof a.y === "number" && PLACED_T.includes(type)) { const h = hangOf(type, a); placedRow.set(id, { y: hung != null || h == null ? (a.y as number) - (hung != null ? hung - 80 : 0) : (a.y as number) + 80 - h, type, named: a.str != null && a.str !== "" }); }
    delete a._seat;
    acts.push(a);
  }
  if (unseated.length) issues.push({ level: "warn", beat: 0, code: "seat", msg: `No seat in GRID for: ${unseated.join(", ")}. They were given free seats of the picture.` });
  if (timeOn && stages && script.beats.length) script.beats[0].do = [axisAction(stages, script.vname, placedRow, reach) as Action].concat((script.beats[0].do || []) as Action[]);
  const ks = Object.keys(steps).map(Number).sort((x, y) => x - y);
  if (ks.length) plan.steps = ks.map((k) => steps[k]);
  if (Object.keys(plan).length) script.plan = plan;
  if (parts.study) { // v2: the study section after "=== STUDY"
    const st = parseStudy(parts.study);
    quiz.push(...st.quiz);
    if (st.probs.length) script.probs = st.probs;
    if (st.explain) script.explain = st.explain;
    if (st.mis.length) script.mis = st.mis;
    has.study = true;
    parts.study.split("\n").forEach((l, k) => { const w = (/^\s*([A-Z]+)\b/.exec(l) || [])[1]; if (l.trim() && !["QUIZ", "PROB", "PSTEP", "PICK", "PVAR", "EXPLAIN", "MIS"].includes(w || "")) issues.push({ level: "warn", beat: 0, code: "study", msg: `Study line ${k + 1} was not read ("${l.trim().slice(0, 40)}"): the study section holds QUIZ, PROB, PSTEP, PICK, PVAR, EXPLAIN and MIS lines.` }); });
    const qn = (parts.study.match(/^\s*QUIZ\b/gm) || []).length;
    if (qn > st.quiz.length) issues.push({ level: "error", beat: 0, code: "study", msg: `${qn - st.quiz.length} QUIZ line(s) of the study section could not be read: mcq needs a question and 2–5 choices, num needs ans=, recall needs rubric=.` });
  }
  if (quiz.length) script.quiz = quiz;
  if (script.beats.length && !script.takeaway && !has.end) { const last = script.beats[script.beats.length - 1]; if (last.say) script.takeaway = last.say.replace(/\*/g, ""); }
  return { script, issues, labels, dels, has, grid, units };
}

// ---------- writing a Script back as notation ----------
const qt = (s: unknown) => '"' + String(s ?? "").replace(/"/g, "'") + '"';
const KEYORDER = ["w", "h", "r", "size", "scale", "frac", "dec", "tone", "side", "name", "badge", "cap", "sub", "curve", "show", "px", "label", "rowH", "xl", "yl", "at", "opacity", "align"];
function valTok(p: Props): string | null { return p.value == null ? null : (p.pre || "") + String(p.value) + (p.suf || ""); }
function actLine(a: Action): string[] {
  const op = a.op || (a.type ? "add" : "set");
  if (typeof a.src === "string" && a.src) return [a.src]; // a plot op is written back as it was written: the parser lowers it again
  if (op === "del" || op === "pulse") return [`${op} ${a.id}${a.at != null ? " at=" + a.at : ""}`];
  if (op === "clear") { const k = Array.isArray(a.keep) ? a.keep.filter((x: unknown) => x !== "_axis") : []; return [k.length ? `keep ${k.join(" ")}` : "clear"]; } // the TIME line brings the axis back
  if (op === "send") return [`send ${a.from}>${a.to}${a.icon ? " " + a.icon : ""}${a.str != null ? " " + qt(a.str) : ""}${a.color ? " c=" + a.color : ""}${a.at != null ? " at=" + a.at : ""}`];
  const p: Props = Object.assign({}, a), type = op === "add" ? String(a.type) : "";
  const out: string[] = [op === "add" ? `${type} ${a.id}` : `set ${a.id}`];
  const used = new Set(["op", "id", "type"]);
  const use = (...k: string[]) => k.forEach((x) => used.add(x));
  if (type === "calc") {
    use("x", "y", "terms", "_autoY");
    for (const t of Array.isArray(p.terms) ? p.terms : []) {
      if (typeof t === "number") out.push(String(t));
      else if (typeof t === "string") out.push(t);
      else if (t && typeof t === "object") { const tt = t as Props; out.push(tt.v != null && typeof tt.v === "number" ? `${tt.pre || ""}${tt.v}${tt.suf || ""}${tt.from ? "@" + tt.from : ""}` : tt.from ? `${tt.s ?? tt.str ?? tt.v}@${tt.from}` : qt(tt.s ?? tt.str ?? tt.v)); }
    }
  } else {
    if (["arrow", "line", "brace"].includes(type) && p.from != null && p.to != null) { out.push(`${p.from}>${p.to}`); use("from", "to"); }
    else if (["arrow", "line", "brace"].includes(type) && p.x2 != null) { out.push(`${p.x},${p.y}>${p.x2},${p.y2}`); use("x", "y", "x2", "y2"); }
    if (type === "sign" && Array.isArray(p.between)) { out.push(p.between.join("~")); use("between"); }
    if (type === "dot" && p.plot != null) { out.push(`${p.plot}.${p.line ?? ""}`); use("plot", "line"); }
    if (type === "note" && p.to != null) { out.push(String(p.to)); use("to"); }
    if (p.x != null && p.y != null && !used.has("x")) { out.push(slotName(p.x, p.y) || `${p.x},${p.y}`); use("x", "y"); }
    if (type === "icon" && p.name != null) { out.push(String(p.name)); use("name"); }
    const v = valTok(p);
    if (v != null && (op === "set" || ["node", "box", "num", "bar", "text"].includes(type))) { out.push(v); use("value", "pre", "suf"); }
    if (p.side != null && (type === "note" || type === "brace")) { out.push(String(p.side)); use("side"); }
    if (type === "scale") { out.push(qt(p.left ?? ""), qt(p.right ?? "")); use("left", "right"); }
    if (p.str != null && type !== "icon" && type !== "num") { out.push(qt(p.str)); use("str"); }
    if (p.color != null) { out.push("c=" + p.color); use("color"); }
    if (p.dash === true) { out.push("dash"); use("dash"); }
    if (p.both === true) { out.push("both"); use("both"); }
  }
  const rest = Object.keys(p).filter((k) => !used.has(k) && p[k] != null).sort((x, y) => (KEYORDER.indexOf(x) + 99) % 99 - (KEYORDER.indexOf(y) + 99) % 99);
  const lines: string[] = [];
  for (const k of rest) {
    const v = p[k];
    if (k === "lines" && Array.isArray(v)) { v.forEach((L: Props) => lines.push(`pline ${a.id} ${L.id} ${(L.pts || []).map((q: number[]) => q.join(",")).join(" ")}${L.color ? " c=" + L.color : ""}${L.dash ? " dash" : ""}${L.str != null ? " " + qt(L.str) : ""}`)); continue; }
    if (k === "marks" && Array.isArray(v)) { v.forEach((M: Props) => lines.push(`pmark ${a.id} ${M.x}${M.str != null ? " " + qt(M.str) : ""}`)); continue; }
    if (k === "xr" || k === "yr") out.push(`${k}=${v[0]}..${v[1]}`);
    else if (k === "xt" || k === "yt" || k === "keep") out.push(`${k}=${v.join(",")}`);
    else if (k === "cols") out.push(`cols=${qt(v.join("|"))}`);
    else if (k === "rows") out.push(`rows=${qt(v.map((r: unknown[]) => r.join("|")).join(" / "))}`);
    else if (k === "hi") out.push(Array.isArray(v) ? `hi=${qt(v.map((r: number[]) => r.join(",")).join(" "))}` : `hi=${qt(v)}`);
    else if (typeof v === "number" || typeof v === "boolean") out.push(`${k}=${v}`);
    else if (typeof v === "string") out.push(/^[\x21-\x7e]+$/.test(v) && !/[="]/.test(v) && k !== "step" ? `${k}=${v}` : `${k}=${qt(v)}`); // an eq step stays text: "979.8" is what is shown
  }
  return [out.join(" "), ...lines];
}
const choiceText = (c: { q?: string; choices: string[]; answer: number; why?: string }) => [c.q || "", c.choices[c.answer], ...c.choices.filter((_, i) => i !== c.answer)].join(" | ") + (c.why ? " | why=" + c.why : "");

export function toText(script: Script, opt: { plan?: boolean } = {}): string {
  const L: string[] = [], p = script.plan || {};
  if (script.title) L.push("TITLE " + script.title);
  if (script.hook && script.hook.length) L.push("HOOK " + script.hook.join(" | "));
  if (script.card && script.card.length) L.push("CARD " + script.card.join(" | "));
  if (opt.plan === false && script.time && p.grid) L.push("GRID " + p.grid); // a TIME picture is read from its GRID
  if (script.time && script.time.length) L.push("TIME " + script.time.join(" | "));
  if (script.time && script.vname) L.push("VALUE " + script.vname);
  if (script.open) L.push(`OPEN p=${script.open.p}${script.open.item ? " item=" + script.open.item : ""}${script.open.to ? " to=" + script.open.to : ""}${Array.isArray(script.open.box) ? " box=" + script.open.box.join(",") : ""}`);
  if (opt.plan !== false) {
    if (p.goal) L.push("GOAL " + p.goal);
    if (p.route) L.push("ROUTE " + p.route);
    if (p.picture) L.push("PICTURE " + p.picture);
    if (p.grid) L.push("GRID " + p.grid);
    if (p.needs) L.push("NEEDS " + p.needs);
    if (p.given && p.given.length) L.push("GIVEN " + p.given.map((g) => `${g.v}=${g.is || ""}`).join("; "));
    (p.steps || []).forEach((s, i) => L.push(`STEP ${i + 1} ${s.q || ""} => ${s.idea || ""}`));
    if (p.terms && p.terms.length) L.push("TERM " + p.terms.map((t) => `${t.t}=${t.plain || ""}`).join("; "));
    if (p.trap) L.push("TRAP " + p.trap);
    if (p.part && (p.part.of || 1) > 1) L.push(`PART ${p.part.n}/${p.part.of}${p.part.next ? " next=" + p.part.next : ""}`);
  }
  (script.beats || []).forEach((b, i) => {
    L.push(`#${i + 1}${b.step != null ? " s" + b.step : ""}${b.hard ? " hard" : ""}${b.ref ? " ref=" + b.ref : ""}${b.say ? " | " + b.say : ""}`);
    (b.do || []).forEach((a) => { if (!(a && a.type === "axis" && a.auto)) L.push(...actLine(a)); }); // the parser adds the axis again from TIME
    if (b.cam) L.push(`cam ${b.cam.x ?? 540},${b.cam.y ?? 960}${b.cam.zoom != null ? " zoom=" + b.cam.zoom : ""}`);
    if (b.focus && b.focus.length) L.push("focus " + b.focus.join(" "));
    if (b.ask) L.push("ask " + choiceText(b.ask));
  });
  if (script.takeaway) L.push("END " + script.takeaway);
  const v2q = (q: Quiz) => q.kind != null || q.ref != null || q.mis != null || q.item != null;
  (script.quiz || []).forEach((q) => { if (!v2q(q)) L.push("QUIZ " + choiceText(q)); });
  const study = studyText(script);
  if (study.length) L.push("=== STUDY", ...study);
  return L.join("\n");
}
/** The study section of a script written back as notation (v2 quizzes, problems, the explain sheet, misconceptions). */
export function studyText(script: Script): string[] {
  const L: string[] = [], tail = (q: Quiz) => [q.ref ? "ref=" + q.ref : "", q.item ? "item=" + q.item : "", q.exam ? "exam=1" : "", q.why ? "why=" + q.why : ""].filter(Boolean);
  (script.quiz || []).forEach((q) => {
    if (!(q.kind != null || q.ref != null || q.mis != null || q.item != null)) return;
    const kind = q.kind || "mcq", head = ["QUIZ", `kind=${kind}`, q.q];
    if (kind === "mcq" || kind === "sign") { const ord = [q.answer, ...q.choices.map((_, k) => k).filter((k) => k !== q.answer)]; head.push(...ord.map((k) => q.choices[k] + (q.mis && q.mis[k] ? " @" + q.mis[k] : ""))); }
    else if (kind === "order") head.push(...q.choices);
    else if (kind === "num") head.push(...[q.ans ? "ans=" + q.ans : "", q.tol != null ? "tol=" + q.tol : "", q.unit ? "unit=" + q.unit : "", q.unitKind ? "unitKind=" + q.unitKind : "", q.wrong && q.wrong.length ? "wrong=" + q.wrong.map((w) => `${w.v}:${w.mis}`).join(",") : ""].filter(Boolean));
    else if (kind === "recall") head.push("rubric=" + (q.rubric || []).join(";"));
    L.push(head.concat(tail(q)).join(" | ").replace(/^QUIZ \| /, "QUIZ | "));
  });
  (script.probs || []).forEach((p) => {
    L.push(`PROB ${p.id} | ${p.text} | ${Object.keys(p.vars).map((k) => `${k}=${p.vars[k]}`).join(";")}${p.ref ? " | ref=" + p.ref : ""}`);
    p.steps.forEach((s) => {
      const extra = [s.kind === "num" && s.unit ? "unit=" + s.unit : "", s.kind === "num" && s.tol != null ? "tol=" + s.tol : "", s.why ? "why=" + s.why : "", s.mis ? "mis=" + s.mis : ""].filter(Boolean);
      if (s.kind === "num") L.push(`PSTEP ${p.id} ${s.label} = ${s.expr}${extra.length ? " | " + extra.join(" | ") : ""}`);
      else L.push(`PICK ${p.id} ${s.label} = ${s.answerExpr} | ${s.options.join(" | ")}${extra.length ? " | " + extra.join(" | ") : ""}`);
    });
    p.variants.forEach((v) => L.push(`PVAR ${p.id} ${Object.keys(v).map((k) => `${k}=${v[k]}`).join(";")}`));
  });
  const e = script.explain;
  if (e) {
    if (e.core) L.push("EXPLAIN core=" + e.core);
    if (e.legend.length) L.push("EXPLAIN legend=" + e.legend.map((g) => `${g.sym}:${g.name}${g.unit ? `[${g.unit}]` : ""}`).join(";"));
    e.derive.forEach((d) => L.push("EXPLAIN derive=" + d));
    if (e.table) L.push("EXPLAIN table=" + [e.table.head, ...e.table.rows].map((r) => r.join("|")).join(" ;; "));
    if (e.example) L.push("EXPLAIN example=" + e.example);
    e.why.forEach((w) => L.push("EXPLAIN why=" + w));
    e.traps.forEach((t) => L.push("EXPLAIN trap=" + t));
    if (e.whatIf && e.whatIf.length) L.push("EXPLAIN whatif=" + e.whatIf.map((w) => `${w.sym}:${w.expr}:${w.range[0]}..${w.range[1]}`).join(" ; "));
  }
  (script.mis || []).forEach((m) => L.push(`MIS ${m.id} |${m.ref ? " " + m.ref + " |" : ""} ${m.text} | ${m.whyWrong} | ${m.fix}${m.counter ? " | counter=" + m.counter : ""}`));
  return L;
}

/** Merge a repair: scenes with the same number replace the old ones, "#5a" goes in after scene 5, "#7 DEL" removes scene 7. */
export function applyPatch(base: Script, patchText: string): { script: Script; issues: Issue[]; changed: string[] } {
  const b0 = parseScript(toText(base)); // the seats and units the unchanged scenes already use
  const p = parseScript(patchText, { grid: b0.grid, units: b0.units, time: !!base.time }), out: Script = Object.assign({}, base, { plan: Object.assign({}, base.plan || {}) }), changed: string[] = [];
  const byLabel = new Map<string, Beat>();
  p.labels.forEach((l, i) => byLabel.set(l.toLowerCase(), p.script.beats[i]));
  const dels = new Set(p.dels.map((x) => x.toLowerCase())), beats: Beat[] = [];
  const extras = (k: number) => [...byLabel.keys()].filter((l) => new RegExp(`^${k}[a-z]$`).test(l) || new RegExp(`^${k}\\.\\d+$`).test(l)).sort().forEach((l) => { beats.push(byLabel.get(l)!); changed.push("+" + l); });
  extras(0);
  (base.beats || []).forEach((b, i) => {
    const k = String(i + 1);
    if (dels.has(k)) changed.push("-" + k);
    else if (byLabel.has(k)) { beats.push(byLabel.get(k)!); changed.push("~" + k); }
    else beats.push(b);
    extras(i + 1);
  });
  out.beats = beats;
  const pp = p.script.plan || {}, plan = out.plan as Plan;
  if (p.has.hook) { if (p.script.hook) out.hook = p.script.hook; else delete out.hook; }
  if (p.has.card && p.script.card) out.card = p.script.card;
  if (p.has.time) { if (p.script.time) out.time = p.script.time; else delete out.time; }
  if (p.has.value) { if (p.script.vname) out.vname = p.script.vname; else delete out.vname; }
  if (p.has.title && p.script.title) out.title = p.script.title;
  if (p.has.goal) plan.goal = pp.goal;
  if (p.has.route) plan.route = pp.route;
  if (p.has.needs) plan.needs = pp.needs;
  if (p.has.picture) plan.picture = pp.picture;
  if (p.has.grid) plan.grid = pp.grid;
  if (p.has.given) { const seen = new Set((pp.given || []).map((g) => String(g.v))); plan.given = (pp.given || []).concat((plan.given || []).filter((g) => !seen.has(String(g.v)))); }
  if (p.has.step) plan.steps = pp.steps;
  if (p.has.term) plan.terms = pp.terms;
  if (p.has.trap) plan.trap = pp.trap;
  if (p.has.end && p.script.takeaway) out.takeaway = p.script.takeaway;
  if (p.has.quiz && p.script.quiz) out.quiz = p.script.quiz;
  if (p.has.open) { if (p.script.open) out.open = p.script.open; else delete out.open; }
  if (p.has.study) { // a patch that brings a study section replaces the whole section
    const v1 = (out.quiz || []).filter((q) => !(q.kind != null || q.ref != null || q.mis != null || q.item != null)), v2 = (p.script.quiz || []).filter((q) => q.kind != null || q.ref != null || q.mis != null || q.item != null);
    if (v1.length || v2.length) out.quiz = v1.concat(v2); else delete out.quiz;
    if (p.script.probs) out.probs = p.script.probs; else delete out.probs;
    if (p.script.explain) out.explain = p.script.explain; else delete out.explain;
    if (p.script.mis) out.mis = p.script.mis; else delete out.mis;
  }
  // the time axis lies under the whole picture and opens scene 1: measure it again on the merged scenes and put it back in its place
  const isAxis = (a: Action) => !!a && a.type === "axis" && !!a.auto;
  out.beats = out.beats.map((b) => ((b.do || []).some(isAxis) ? Object.assign({}, b, { do: (b.do || []).filter((a) => !isAxis(a)) }) : b));
  if (out.time && out.beats.length) {
    const again = parseScript(toText(out)).script.beats[0], ax = again && (again.do || []).find(isAxis);
    if (ax) out.beats[0] = Object.assign({}, out.beats[0], { do: [ax].concat(out.beats[0].do || []) });
  }
  return { script: out, issues: p.issues, changed };
}
