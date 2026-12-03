// 원본 PDF 모션그래픽 (12/2 연구 → 1202_C): PDF 쪽 그림을 그대로 띄우고, 공식·숫자를 그 그림에서 잘라 들어 올려 쉬운 말로 푼다.
// AI(Sonnet)는 편마다 한 번, 짧은 대본 JSON만 쓴다. 쪽 고르기, 시간, 위치, 색, 계산은 모두 코드가 한다 (건당 약 $0.004).
// 이 파일은 순수 함수만 둔다 (서버 라우트와 브라우저가 같이 쓴다).
import type { PageText } from "@/lib/pdf";

/** 한 단어와 자리: [x0, y0, x1, y1, 글자]. 쪽 너비를 1000으로 둔 단위 (위쪽이 0) */
export type Word = [number, number, number, number, string];

/** 재생기에 넘기는 한 쪽: 그림 주소와 크기(너비 1000 기준), 단어들 */
export interface PdfmPage {
  img: string;
  w: number;
  h: number;
  words: Word[];
}

/** Sonnet이 쓴 대본. 장면 종류는 lib/film/pdfm.ts 의 PDFM_SYSTEM 이 정한다 (재생기가 하나씩 검사하고, 틀린 장면은 뺀다) */
export interface PdfmScript {
  title?: string;
  scenes?: Record<string, unknown>[];
}

/** 저장해 두는 한 편: 어느 쪽으로 만들었는지와 대본. v=2: 새 엔진(lib/pdfm)으로 쓴 편 (lib/film/pdfm2.ts, 없으면 예전 장면 틀 stage.ts) */
export interface PdfmShort {
  pages: number[];
  script: PdfmScript;
  v?: number;
}

/** 쪽마다 가장 많이 보내는 단어 수 (입력 토큰 상한) */
export const PDFM_WORDS = 400;
/** 한 편에 쓰는 쪽 수의 상한, 한 번에 만드는 편 수의 상한 */
export const PDFM_PAGES = 2;
export const PDFM_SHORTS = 6;
/** 자료 쪽 수에 맞춘 편 수: 8쪽에 한 편꼴, 1~6편 (편당 약 $0.004라 6편이어도 $0.03 아래) */
export const pdfmShortsFor = (pages: number): number => Math.min(PDFM_SHORTS, Math.max(1, Math.ceil(pages / 8)));

/** Sonnet 5.5 요금 (100만 토큰당 달러): 입력, 캐시 쓰기, 캐시 읽기, 출력 */
export const PDFM_PRICE = { in: 2, cw: 2.5, cr: 0.1, out: 10 };

export const PDFM_SYSTEM = `너는 StudyTok의 모션그래픽 대본 작가다. 대학 강의 PDF 몇 쪽의 단어 목록을 받는다. 쪽마다 "## p쪽번호"로 나뉘고, 각 단어 앞에 [번호]가 있다. 화면에는 그 PDF 쪽 그림이 그대로 나오고, 네가 고른 번호의 단어·공식이 그림에서 잘려 들어 올려진다.
목표: 이 쪽들의 가장 어려운 공식이 "무슨 뜻이고 왜 그렇게 생겼는지" 중학생도 쏙 이해하게 만드는 1분 내외(70초 이하) 대본. JSON 하나로만 답한다. 시간, 위치, 색, 애니메이션은 코드가 정하니 쓰지 않는다.

말투: 존댓말. 어려운 말 대신 일상 비유를 쓴다. 재밌고 짧게 (예: "자주 시키면 배달비가, 왕창 사면 창고비가 늘어요").

장면 종류 (이 순서를 기본으로, 자료에 맞지 않는 건 뺀다):
- {"type":"intro","p":쪽,"focus":[번호],"hook":"45자 이내 훅"}  오늘 정복할 공식이 있는 곳
- {"type":"vars","p":쪽,"items":[{"sym":"D","symIds":[번호],"valIds":[번호],"name":"쉬운 말 12자 이내"}],"say":"..."}  공식 재료와 교재 속 값 (값이 없으면 valIds 생략, 최대 5개)
- {"type":"tradeoff","x":"Q","range":[최소,최대],"lines":[{"label":"쉬운 이름 + 식","expr":"..."},{"label":"...","expr":"..."}],"say":"..."}  서로 반대로 움직이는 두 양이 있을 때만. 합이 최소인 곳은 코드가 찾는다
- {"type":"derive","lines":["2~4줄"],"from":{"p":쪽,"ids":[번호]},"say":"..."}  공식이 나오는 과정
- {"type":"explain","p":쪽,"ids":[식 한 줄 전체 번호],"parts":[{"ids":[번호],"say":"이 조각이 뜻하는 것, 왜 이렇게 계산하는지 50자 이내"}],"expr":"계산식(선택)","as":"결과 변수(선택)","say":"..."}  교재 식 한 줄을 조각조각 뜻풀이. parts는 2~3개, 왼쪽부터. 숫자가 있으면 expr로 결과를 보여 준다
- {"type":"quiz","q":"...","choices":["3개"],"answer":정답 순번(0부터),"why":"...","hint":{"p":쪽,"ids":[번호]}}  hint는 퀴즈를 푸는 데 필요한 공식 자리

규칙:
- 번호는 목록에 있는 것만. "12-16"처럼 범위도 된다.
- expr에는 변수 이름, 숫자, + - * / ^ ( ), sqrt()만. 변수는 vars의 sym이나 앞 explain의 as.
- 숫자는 교재에서만 가져온다. 지어내지 않는다.
- say는 40자 이내. explain은 한 편에 2개까지. 퀴즈는 마지막에 하나. 영상은 코드가 75초에서 자른다.
- 공식이 없는 쪽이면 핵심 용어를 intro·explain으로 풀고 quiz로 끝낸다.
- 최상위는 {"title":"20자 이내 개념 이름","scenes":[...]}.`;

/** 글 조각(0..1 상자) → 단어들 (너비 1000 단위). 가로 글만, 조각 안의 단어 자리는 글자 수에 비례해 나눈다 */
export function wordsOf(texts: PageText[], aspect: number): Word[] {
  const H = 1000 * aspect;
  const out: Word[] = [];
  for (const t of texts || []) {
    const s = String(t.s || "");
    if (!s.trim() || !t.b) continue;
    const [x0, y0, x1, y1] = t.b;
    const L = s.length;
    let pos = 0;
    for (const part of s.split(/(\s+)/)) {
      if (!part) continue;
      const a = x0 + ((x1 - x0) * pos) / L;
      pos += part.length;
      if (/^\s+$/.test(part)) continue;
      const b = x0 + ((x1 - x0) * pos) / L;
      out.push([r1(a * 1000), r1(y0 * H), r1(b * 1000), r1(y1 * H), part]);
      if (out.length >= PDFM_WORDS) return out;
    }
  }
  return out;
}
const r1 = (v: number) => Math.round(v * 10) / 10;

/** 공식이 몰린 정도: 한 글자 기호, 수식 기호, 숫자 */
export function formulaScore(words: { 4: string }[]): number {
  let s = 0;
  for (const w of words) {
    const t = w[4];
    if (/^[A-Za-z][*′']?$/.test(t) || /[=√×÷∑∫^´æçèöø]/.test(t)) s += 1;
    else if (/^\$?\d[\d,.]*%?$/.test(t)) s += 0.5;
  }
  return Math.round(s);
}

/**
 * 만들 편들: 공식 점수가 높은 연속 1~3쪽 묶음을 겹치지 않게 고른다 (쪽 순서대로 돌려준다).
 * 쪽 범위는 사람에게 묻지 않는다 (12/2 결정). 공식 쪽이 하나도 없으면 글이 가장 많은 쪽부터.
 */
export function pickWindows(scores: Map<number, number>, chars: Map<number, number>, max = PDFM_SHORTS): number[][] {
  const ns = [...scores.keys()].sort((a, b) => a - b);
  const taken = new Set<number>();
  const out: number[][] = [];
  const MIN = 6;
  while (out.length < max) {
    let best: number[] | null = null;
    let bs = 0;
    for (const n of ns)
      for (let L = 1; L <= PDFM_PAGES; L++) {
        const r = Array.from({ length: L }, (_, i) => n + i);
        if (r.some((p) => !scores.has(p) || taken.has(p) || (scores.get(p) || 0) < MIN)) continue;
        const v = r.reduce((m, p) => m + (scores.get(p) || 0), 0) / (1 + 0.35 * (L - 1));
        if (v > bs) {
          bs = v;
          best = r;
        }
      }
    if (!best) break;
    best.forEach((p) => taken.add(p));
    // 바로 앞쪽(정의가 있는 쪽)도 맥락으로 붙인다: 묶음이 3쪽보다 짧고 그 쪽이 비어 있으면
    if (best.length < PDFM_PAGES && best[0] > 1 && scores.has(best[0] - 1) && !taken.has(best[0] - 1)) {
      best.unshift(best[0] - 1);
      taken.add(best[0]);
    }
    out.push(best);
  }
  if (!out.length) {
    const top = [...chars.entries()].sort((a, b) => b[1] - a[1]).slice(0, Math.min(max, 3)).map(([n]) => [n]);
    out.push(...top);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/** Sonnet에게 보내는 자료: 쪽마다 번호 붙은 단어 */
export const pdfmInput = (pages: { n: number; words: Word[] }[]): string => pages.map((p) => `## p${p.n}\n` + p.words.map((w, i) => `[${i}]${w[4]}`).join(" ")).join("\n");

/** 답에서 대본 JSON을 꺼낸다 (코드 펜스나 앞뒤 말이 붙어도) */
export function parsePdfm(text: string): PdfmScript {
  const raw = String(text || "");
  const a = raw.indexOf("{"),
    b = raw.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("대본 JSON을 찾지 못했어요");
  const v = JSON.parse(raw.slice(a, b + 1)) as PdfmScript;
  if (!v || typeof v !== "object" || !Array.isArray(v.scenes) || !v.scenes.length) throw new Error("대본에 장면이 없어요");
  return v;
}

/** 토큰 어림 (영문·숫자 4자당 1, 한글 1자당 1: 넉넉하게) */
export const estTokens = (s: string): number => {
  let a = 0,
    k = 0;
  for (const c of s) if (c.charCodeAt(0) < 128) a++;
  else k++;
  return Math.ceil(a / 4 + k);
};
/** 한 편의 어림 비용(달러): 지시문은 캐시에서 읽고, 자료와 답은 새로 */
export const pdfmUsd = (input: string, output: string, cold = false): number =>
  (estTokens(PDFM_SYSTEM) * (cold ? PDFM_PRICE.cw : PDFM_PRICE.cr) + estTokens(input) * PDFM_PRICE.in + estTokens(output) * PDFM_PRICE.out) / 1e6;

const clean = (s: unknown, n = 120) => String(s ?? "").replace(/[|\n\r]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

/**
 * 앱의 대본 표기로 된 껍데기: 목록·제목·퀴즈 카드·복습이 이 편을 다른 편처럼 다루게 한다 (그림은 PDF 재생기가 그린다).
 * 장면마다 한 줄 (say), 대본의 퀴즈는 QUIZ 줄로.
 */
export function pdfmShell(sc: PdfmScript, pages: number[]): string {
  const title = clean(sc.title, 40) || `p.${pages.join(", ")} 공식`;
  const lines = [`TITLE ${title}`];
  let n = 0;
  for (const s of sc.scenes || []) {
    const say = clean((s as { say?: unknown; hook?: unknown; q?: unknown }).say ?? (s as { hook?: unknown }).hook ?? (s as { q?: unknown }).q, 60) || title;
    n++;
    lines.push(`#${n} s${n} | ${say}`);
  }
  const q = (sc.scenes || []).find((s) => s && (s as { type?: unknown }).type === "quiz") as { q?: unknown; choices?: unknown; answer?: unknown; why?: unknown } | undefined;
  if (q && Array.isArray(q.choices) && q.choices.length >= 2) {
    const ch = (q.choices as unknown[]).map((c) => clean(c, 30));
    const ans = Math.max(0, Math.min(ch.length - 1, Number(q.answer) || 0));
    const order = [ch[ans], ...ch.filter((_, i) => i !== ans)];
    lines.push(`QUIZ ${clean(q.q, 80)} | ${order.join(" | ")}${q.why ? ` | why=${clean(q.why, 80)}` : ""}`);
  }
  return lines.join("\n") + "\n";
}
