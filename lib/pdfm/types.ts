// 원본 PDF 모션그래픽 (1202_C 방식)의 자료형.
/** 쪽의 단어 상자: [x0, y0, x1, y1, 글자] (쪽 좌표, 위쪽이 0) */
export type Word = [number, number, number, number, string];
export interface PageData {
  /** 쪽 그림 (data URL) */
  img: string;
  w: number;
  h: number;
  words: Word[];
}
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
