// 원본 PDF 모션그래픽 (1202_C 방식)의 자료형.
/** 쪽의 단어 상자: [x0, y0, x1, y1, 글자] (쪽 좌표, 위쪽이 0) */
export type Word = [number, number, number, number, string];
export interface PageData {
  /** 쪽 그림 (data URL) */
  img: string;
  w: number;
  h: number;
  words: Word[];
  /** 곁글(날개 주석·사이드바·머리말·꼬리말) 단어 번호. ids() 범위는 이 번호를 건너뛴다 (없으면 없음) */
  side?: number[];
  /** 개념 지도 (앱이 정해진 규칙으로 찾음, AI 아님): 학생이 놓치면 안 되는 굵은 용어·식·표·그림·예제·학습목표·제목·곁글 상자 */
  concepts?: Concept[];
}
export type ConceptKind = "term" | "equation" | "table" | "figure" | "example" | "goal" | "heading" | "box" | "point";
/** 개념 지도 한 항목: 쪽 안에서 c1, c2… (읽는 차례), label은 쪽에 보이는 글자 (30자 이하), ids는 단어 번호.
 *  point = 굵은 글씨지만 용어가 아닌 구절(4어절 넘음·용언으로 끝남): 체크리스트·★·AI 입력에서 뺀다 */
export interface Concept {
  id: string;
  kind: ConceptKind;
  label: string;
  ids: number[];
  /** ★ 필수 (read.ts starOf: 번호 붙은 식·그림·표·예제·학습목표, 제목에 나오는 용어). 예전 영상에는 없음 */
  star?: boolean;
  /** 같은 쪽 본문에서 같은 글자(띄어쓰기·끝 조사 무시)가 또 나온 자리들. 용어는 그중 하나만 다뤄도 된다 */
  alt?: number[][];
  /** 퀴즈 소재 블록 (CASE·사례·생각해 봅시다·확인 학습) */
  quizSeed?: boolean;
}
/** 체크리스트·커버율 분모에 올리는 개념인가: 제목(구조)·point(구절)·학습목표(intro가 덮고 장면을 만들지 않는다)는 뺀다 */
export const listed = (c: Concept) => c.kind !== "heading" && c.kind !== "point" && c.kind !== "goal";
/** 쪽 하나의 커버 증거: all = 칠하기·들어 올리기로 닿은 번호, fly = 들어 올린 번호(있을 때만), wide = 150단어 넘는 칠하기 한 번으로만 닿은 번호(반만 친다) */
export interface Cov {
  all: Set<number>;
  fly?: Set<number>;
  wide?: Set<number>;
}
/** player build()의 coverageBy 한 쪽: fly·hl은 번호 목록 또는 구간(번호 목록의 목록). wide는 넓은 칠하기로만 닿은 번호 (없으면 hl 구간에서 센다) */
export type CovBy = { fly?: (number | number[])[]; hl?: (number | number[])[]; wide?: number[] };
/** 150단어 넘는 칠하기 한 번은 반만 친다 */
export const WIDE_HL = 150;
/** build()의 coverage·coverageBy → 쪽마다 Cov (coverageBy가 없으면 all만) */
export function covOf(coverage: Record<string, number[]> | undefined, by?: Record<string, CovBy> | null): Record<string, Cov> {
  const out: Record<string, Cov> = {};
  const flat = (a: (number | number[])[] | undefined) => (a || []).flat().filter((x): x is number => typeof x === "number");
  for (const p of new Set([...Object.keys(coverage || {}), ...Object.keys(by || {})])) {
    const b = by?.[p];
    const all = new Set<number>([...(coverage?.[p] || []), ...flat(b?.fly), ...flat(b?.hl)]);
    const c: Cov = { all };
    if (b && Array.isArray(b.fly)) c.fly = new Set(flat(b.fly));
    if (b) {
      // 넓은 칠하기로만 닿은 번호: wide를 주면 그것, hl이 구간 목록이면 150단어 넘는 구간에만 든 번호 (들어 올렸거나 좁은 칠하기에도 든 번호는 뺀다)
      let wide: number[] = b.wide || [];
      if (!b.wide && Array.isArray(b.hl) && b.hl.some(Array.isArray)) {
        const spans = b.hl.map((x) => (Array.isArray(x) ? x : [x]));
        const narrow = new Set([...flat(b.fly), ...spans.filter((s) => s.length <= WIDE_HL).flat()]);
        wide = spans.filter((s) => s.length > WIDE_HL).flat().filter((i) => !narrow.has(i));
      }
      if (wide.length) c.wide = new Set(wide);
    }
    out[p] = c;
  }
  return out;
}
/** 개념을 다뤘나 (끝 화면 체크리스트·재요청 판단·cov.py가 같은 규칙):
 *  용어 = 본래 자리나 alt 중 한 곳의 번호 전부 · 식 = 번호 절반 이상을 들어 올림(fly를 모르면 닿음) ·
 *  표·그림·예제 = 절반 이상 닿음(넓은 칠하기로만 닿은 번호는 0.5) · 그 밖(상자) = 절반 이상 닿음. 제목·point·목표는 늘 false */
export const doneOf = (c: Concept, cv: Set<number> | Cov): boolean => {
  const v: Cov = cv instanceof Set ? { all: cv } : cv;
  if (!c.ids.length || !listed(c)) return false;
  const half = (s: Set<number>) => c.ids.filter((i) => s.has(i)).length * 2 >= c.ids.length;
  if (c.kind === "term") return [c.ids, ...(c.alt || [])].some((a) => a.length > 0 && a.every((i) => v.all.has(i)));
  if (c.kind === "equation") return half(v.fly || v.all);
  if (c.kind === "table" || c.kind === "figure" || c.kind === "example") {
    const n = c.ids.reduce((m, i) => m + (v.fly?.has(i) ? 1 : v.all.has(i) ? (v.wide?.has(i) ? 0.5 : 1) : 0), 0);
    return n * 2 >= c.ids.length;
  }
  return half(v.all);
};
export type Pages = Record<string, PageData>;
/** 절 번호: 제목 개념 글에 든 2단계 번호(4.1). 4.1.2 같은 3단계는 그 위 절(4.1)에 든다 */
const SEC = /(?:^|\s)(\d{1,2}\.\d{1,2})(?![.\d])/;
/** 쪽·단어 번호 → 절 이름 ("4.1"). 그 쪽 앞쪽 제목이 없으면 앞 쪽의 마지막 절을 잇는다. 첫 절 앞은 "0", 자료에 절 번호가 하나도 없으면 쪽("p3") */
export function secMap(pages: Pages): (p: string | number, k: number) => string {
  const ks = Object.keys(pages).sort((a, b) => +a - +b);
  const H: Record<string, [number, string][]> = {};
  for (const p of ks)
    H[p] = (pages[p].concepts || [])
      .filter((c) => c && c.kind === "heading" && c.ids && c.ids.length)
      .flatMap((c): [number, string][] => {
        const m = SEC.exec(c.label);
        return m ? [[c.ids[0], m[1]]] : [];
      })
      .sort((a, b) => a[0] - b[0]);
  const any = ks.some((p) => H[p].length);
  return (p, k) => {
    if (!any) return "p" + p;
    const i = ks.indexOf(String(p));
    for (let j = i; j >= 0; j--) {
      const c = j === i ? H[ks[j]].filter((x) => x[0] <= k) : H[ks[j]];
      if (c.length) return c[c.length - 1][1];
    }
    return "0";
  };
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Scene = { type: string; [k: string]: any };
export interface PdfmScript {
  title: string;
  scenes: Scene[];
}
/** 디버그 창에만 보이는 만들기 기록 (사용자 화면에는 비용·시간을 보이지 않는다) */
export interface MakeStats {
  file: string;
  pages: number[];
  pickNote: string;
  firstScreenS: number;
  scriptS: number | null;
  buildMs: number;
  inTok: number;
  outTok: number;
  cacheRead: number;
  /** 캐시 쓰기 토큰 (자료 블록, 첫 호출) */
  cacheWrite?: number;
  /** 재요청(패치) 비용: 미리 어림한 상한과 실제 */
  retry?: { estUsd: number; usd: number; outMax: number } | null;
  usd: number;
  model: string;
  videoS: number;
  log: string[];
  mock: boolean;
}
export interface Video {
  id: string;
  title: string;
  file: string;
  pages: Pages;
  script: PdfmScript;
  created: number;
  stats?: MakeStats;
  /** 마지막으로 본 결과: 퀴즈 맞힌 수 / 낸 수 */
  quiz?: { right: number; total: number };
  done?: boolean;
}
/** 토큰 어림 (보수적): 한글 음절·그 밖 비ASCII 1토큰, 단어 번호 [n] 3토큰, 나머지 ASCII 3자 1토큰, ×1.15 여유. 비용 상한 계산에만 쓴다 */
export function estTok(s: string): number {
  const ids = (s.match(/\[\d+\]/g) || []).length;
  const z = s.replace(/\[\d+\]/g, "");
  const wide = (z.match(/[^\x00-\x7f]/g) || []).length;
  const asc = (z.match(/[\x21-\x7e]/g) || []).length;
  return Math.ceil((ids * 3 + wide + asc / 3) * 1.15);
}
/** 영상 하나(첫 대본 + 패치 재요청)의 비용 상한 (USD) */
export const MAX_USD = 0.05;
/** 첫 호출 출력 하한: 대본이 900~1,300토큰이라 이보다 적게 남으면 $0.05 안에 대본을 못 받는다 (TOO_BIG) */
export const OUT_MIN = 900;
/** 자료를 캐시할 만큼 출력 여유가 남는 기준 (대본 900~1,300토큰 + 여유) */
export const CACHE_MIN_OUT = 1800;
type Price = { inputPerM: number; outputPerM: number; cacheWritePerM: number; cacheReadPerM: number };
/** 첫 호출 계획 (서버 route와 기기가 같은 식): 자료 토큰 mat, 지시문 토큰 sys, warm = 지시문 캐시가 따뜻함.
 *  자료 캐시 여부 · 출력 여유(room) · 출력 상한(최대 2500) · 최악 비용. ok = 출력 여유가 OUT_MIN 이상 */
export function firstPlan(mat: number, sys: number, pr: Price, warm: boolean) {
  const W = pr.cacheWritePerM / 1e6, I = pr.inputPerM / 1e6, O = pr.outputPerM / 1e6, R = pr.cacheReadPerM / 1e6;
  const sysUsd = sys * (warm ? R : W);
  const inC = sysUsd + mat * W + 30 * I, inP = sysUsd + (mat + 30) * I;
  const cap = (x: number) => Math.floor((MAX_USD - x - 0.0005) / O);
  const cache = cap(inC) >= CACHE_MIN_OUT;
  const inUsd = cache ? inC : inP, room = cap(inUsd), maxTokens = Math.min(2500, room);
  return { cache, mat, sys, room, maxTokens, estUsd: inUsd + Math.max(0, maxTokens) * O, ok: room >= OUT_MIN };
}
