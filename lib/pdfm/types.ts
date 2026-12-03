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
export type ConceptKind = "term" | "equation" | "table" | "figure" | "example" | "goal" | "heading" | "box";
/** 개념 지도 한 항목: 쪽 안에서 c1, c2… (읽는 차례), label은 쪽에 보이는 글자 (30자 이하), ids는 단어 번호 */
export interface Concept {
  id: string;
  kind: ConceptKind;
  label: string;
  ids: number[];
  /** ★ 필수 (read.ts starOf: 번호 붙은 식·그림·표·예제·학습목표, 제목에 나오는 용어). 예전 영상에는 없음 */
  star?: boolean;
}
/** 개념을 다뤘나: 용어는 단어 번호 전부, 나머지는 절반 이상이 영상에서 쓴 번호에 닿으면 (끝 화면 체크리스트·재요청 판단이 같이 쓴다) */
export const doneOf = (c: Concept, cov: Set<number>): boolean => {
  const n = c.ids.filter((i) => cov.has(i)).length;
  return c.ids.length > 0 && (c.kind === "term" ? n === c.ids.length : n * 2 >= c.ids.length);
};
export type Pages = Record<string, PageData>;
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
