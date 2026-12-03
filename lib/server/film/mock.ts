// MOCK_AI=1 일 때: AI를 부르지 않고 내장 시리즈(lib/film/library.ts)로 답한다. 키 없이 화면 흐름을 시험하는 용도다.
// 계획과 대본은 실제 제작 과정으로 만들어 둔 것이라, 점검과 재생은 실제와 같은 코드를 탄다.
import { BUILT_SERIES } from "../../film/library";
import { briefOf, checkScript, parsePlan, planToText, usablePlan, type SeriesPlan } from "../../film/plan";
import type { FilmPlanRequest, FilmPlanResult, FilmQuizResult, FilmShortResult } from "../../film/types";
import type { StreamEvent } from "../../schema";

// v2 (FILM_V2) 예시 모드: 아래 mockInventory / mockMap / mockShort2 가 쓴다
import { parseLedger } from "../../film/ledger";
import { splitStudy } from "../../film/script";
import type { FilmInventoryRequest, FilmInventoryResult, FilmMapRequest, FilmMapResult, FilmShort2Result } from "../../film/types";
import { KITS } from "./kits";
import { exemplarFor } from "./prompts2";

type Send = (ev: StreamEvent<unknown>) => void;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const builtPlan = (id: string): SeriesPlan => usablePlan(parsePlan(BUILT_SERIES.find((s) => s.id === id)!.planText));

/** 주제에 맞는 내장 계획을 고른다 (없으면 감가상각) */
const pickSeries = (text: string): string => (/이항|옵션|파생|콜|주가/.test(text) ? "bino" : /신용장|무역|수출|수입/.test(text) ? "lc" : "dep");

export async function mockPlan(req: FilmPlanRequest, send: Send): Promise<FilmPlanResult> {
  const t0 = Date.now();
  const plan = builtPlan(pickSeries(req.topic + " " + req.source.slice(0, 2000)));
  plan.shorts = plan.shorts.slice(0, req.max);
  send({ type: "status", message: "자료를 읽고 교재 순서대로 개념을 나누는 중" });
  await wait(900);
  for (let i = 1; i <= plan.shorts.length; i++) {
    await wait(160);
    send({ type: "found", terms: plan.shorts.slice(0, i).map((s) => s.title) });
  }
  return { planText: planToText(plan), shorts: plan.shorts.length, cut: false, secs: Math.round((Date.now() - t0) / 100) / 10, model: "mock" };
}

export async function mockShort(plan: SeriesPlan, k: number, send: Send): Promise<FilmShortResult> {
  const t0 = Date.now();
  // 같은 시리즈의 같은 편이 내장돼 있으면 그것을, 아니면 내장된 편을 돌려 가며 쓴다 (예시 모드라 내용이 제목과 다를 수 있다)
  const home = BUILT_SERIES.find((s) => parsePlan(s.planText).series === plan.series) ?? BUILT_SERIES[BUILT_SERIES.length - 1];
  const ks = Object.keys(home.shorts).map(Number).sort((a, b) => a - b);
  const pick = home.shorts[k] ?? home.shorts[ks[(k - 1) % ks.length]];
  send({ type: "status", message: "계획한 순서대로 대본을 쓰기 시작하는 중" });
  await wait(500);
  const scenes = (pick.raw.match(/^#\d+/gm) || []).length;
  for (let n = 1; n <= scenes; n += 3) {
    await wait(120);
    send({ type: "status", message: `장면 ${n}개째 쓰는 중` });
  }
  const c = checkScript(pick.raw, home.shorts[k] ? briefOf(plan, k) : null);
  return { raw: c.raw, scenes: c.scenes, dur: Math.round(c.dur * 10) / 10, errs: c.errs.length, calls: 1, fix: "", secs: Math.round((Date.now() - t0) / 100) / 10, model: "mock" };
}

/** 예시 모드의 새 문제: 내장 대본들의 확인 문제 가운데 아직 안 낸 것을 편 번호를 돌려 가며 붙인다 (내용이 시리즈와 다를 수 있다) */
export async function mockQuiz(have: string[], ks: number[], n: number, send: Send): Promise<FilmQuizResult> {
  const t0 = Date.now();
  send({ type: "status", message: "같은 범위에서 새 문제를 고르는 중" });
  await wait(700);
  const seen = new Set(have);
  const pool = BUILT_SERIES.flatMap((s) => Object.values(s.shorts).flatMap((x) => x.raw.split("\n").filter((l) => /^QUIZ\s/.test(l))));
  const pick = pool.filter((l) => !seen.has(l.replace(/^QUIZ\s+/, "").split("|")[0].trim())).slice(0, n);
  const lines = pick.map((l, i) => l.replace(/^QUIZ\s+/, `QUIZ ${ks[i % ks.length]} | `)).join("\n");
  return { lines, n: pick.length, secs: Math.round((Date.now() - t0) / 100) / 10, model: "mock" };
}

// ── v2 (FILM_V2) 예시 모드: 키 없이 inventory → map → short2 흐름을 시험한다. 같은 입력이면 늘 같은 답이다. ──

const secs = (t0: number) => Math.round((Date.now() - t0) / 100) / 10;
/** 목록 칸에 넣을 수 있게: "|"와 줄바꿈을 빼고 줄인다 */
const field = (s: string, max: number) => s.replace(/\[p\.\d+\]/g, " ").replace(/[|\n\r\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/** 예시 모드의 목록: 쪽마다 ITEM 하나 (빈 쪽은 BLANK, 그림 쪽은 FIG도). 쪽 글의 첫머리를 그대로 쓴다. */
export async function mockInventory(req: FilmInventoryRequest, send: Send): Promise<FilmInventoryResult> {
  const t0 = Date.now();
  send({ type: "status", message: `${req.pages[0].n}쪽부터 목록을 만드는 중 (예시 모드)` });
  await wait(400);
  const out: string[] = [];
  for (const p of req.pages) {
    if (p.kind === "blank") {
      out.push(`BLANK p.${p.n}`);
      continue;
    }
    const kind = p.kind === "figure" ? "figure" : p.kind === "formula" ? "formula" : "def";
    const w = kind === "formula" ? 2 : 1.5;
    const what = field(p.text || "", 80) || `p.${p.n}의 ${kind === "figure" ? "그림" : "식"} (예시 모드)`;
    out.push(`ITEM i${p.n}a | p.${p.n} | kind=${kind} | w=${w} | vital | ${what} | box=0.05,0.10,0.95,0.90`);
    if (p.kind === "figure") out.push(`FIG p.${p.n} | kind=other | axes=- / - | lines=- | min=-`);
  }
  await wait(300);
  return { ledgerText: out.join("\n") + "\n", pages: req.pages.map((p) => p.n), cut: false, secs: secs(t0), model: "mock" };
}

const MOCK_ARCS = ["picture", "derive", "worked", "duel", "compare"];
const MOCK_LAYS = ["full", "split-eq", "full", "split-table"];
const MOCK_OTHER = ["chart", "tree", "send"];

/** 예시 모드의 지도: 핵심 ITEM을 쪽 순서대로 무게 5씩 묶어 편을 만든다 (그림 쪽은 curve, 식은 eq, 나머지는 돌려 가며). */
export async function mockMap(req: FilmMapRequest, send: Send): Promise<FilmMapResult> {
  const t0 = Date.now();
  const L = parseLedger(req.ledgerText);
  const vital = L.items.filter((it) => it.vital).sort((a, b) => a.page - b.page);
  const total = vital.reduce((a, it) => a + (it.w || 1), 0);
  const n = Math.min(20, Math.max(1, Math.min(vital.length, Math.ceil(total / 5))));
  const groups: (typeof vital)[] = Array.from({ length: n }, () => []);
  vital.forEach((it, i) => groups[Math.min(n - 1, Math.floor((i * n) / vital.length))].push(it));
  send({ type: "status", message: "목록을 보고 편을 나누는 중 (예시 모드)" });
  const lines = [`SERIES ${field(req.topic, 40) || "자료"} 한눈에 보기 (예시 모드)`, "AFTER 자료의 핵심 개념 말하기 / 예시 문제 풀기", "LOOK paper | 교재 그래프 위주"];
  const titles: string[] = [];
  let other = 0;
  groups.forEach((g, i) => {
    if (!g.length) return;
    const fig = g.find((it) => it.kind === "figure");
    const pic = fig ? "curve" : g.some((it) => it.kind === "formula") ? "eq" : MOCK_OTHER[other++ % MOCK_OTHER.length];
    const pages = g.map((it) => it.page);
    const src = pages[0] === pages[pages.length - 1] ? `${pages[0]}` : `${pages[0]}-${pages[pages.length - 1]}`;
    const title = `${field(g[0].text, 18) || `${pages[0]}쪽`}은 무엇일까?`;
    const head = [`SHORT ${titles.length + 1}`, title, `pic=${pic}`, `arc=${MOCK_ARCS[i % MOCK_ARCS.length]}`, `lay=${pic === "eq" ? "split-eq" : MOCK_LAYS[i % MOCK_LAYS.length]}`];
    if (fig) head.push(`fig=p.${fig.page}`);
    head.push(`covers=${g.map((it) => it.id).join(",")}`, `src=${src}`, `idea=${field(g[0].text, 60) || title}`);
    lines.push(head.join(" | "));
    titles.push(title);
  });
  lines.push("EXAMSTYLE num=0.5 case=0.2 order=0.1 mcq=0.2");
  await wait(600);
  for (let i = 1; i <= titles.length; i++) {
    await wait(120);
    send({ type: "found", terms: titles.slice(0, i) });
  }
  const plan = usablePlan(parsePlan(lines.join("\n")));
  return { planText: planToText(plan), shorts: plan.shorts.length, cut: false, secs: secs(t0), model: "mock" };
}

/** 예시 모드의 한 편: 그 편의 pic에 맞는 예시 대본(kits)을 그대로 돌려준다 (내용이 자료와 다르다). */
export async function mockShort2(plan: SeriesPlan, k: number, send: Send): Promise<FilmShort2Result> {
  const t0 = Date.now();
  const want = exemplarFor(plan.shorts[k - 1]?.pic);
  const kit = KITS.find((x) => x.kit === want) ?? KITS[(k - 1) % KITS.length];
  send({ type: "status", message: "계획한 그림으로 대본을 쓰기 시작하는 중 (예시 모드)" });
  await wait(500);
  const parts = splitStudy(kit.script);
  const scenes = (parts.scenes.match(/^#\d+/gm) || []).length;
  for (let i = 1; i <= scenes; i += 3) {
    await wait(120);
    send({ type: "status", message: `장면 ${i}개째 쓰는 중` });
  }
  const c = checkScript(kit.script, null);
  return {
    raw: parts.scenes.trimEnd() + "\n",
    study: parts.study.trim() ? parts.study.trim() + "\n" : "",
    scenes: c.scenes,
    dur: Math.round(c.dur * 10) / 10,
    errs: c.errs.length,
    calls: 1,
    fix: "",
    secs: secs(t0),
    model: "mock",
  };
}
