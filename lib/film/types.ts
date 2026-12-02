// 모션 쇼츠 API가 주고받는 것. 서버 라우트와 브라우저가 같이 쓴다.

/** POST /api/film/plan */
export interface FilmPlanRequest {
  /** 주제 한 줄. 자료가 있으면 비워도 된다 */
  topic: string;
  /** 자료의 글. 쪽마다 [p.N] 표시를 붙인 것 (lib/film/plan.ts 의 withMarks) */
  source: string;
  /** 이번에 계획할 최대 편 수 */
  max: number;
  /** 사진으로 올린 자료 (교재·필기 사진, 그림 파일). 이 기기에서 줄인 JPEG */
  images?: FilmImage[];
}

export interface FilmImage {
  type: "image/jpeg" | "image/png" | "image/webp";
  /** base64 (data: 머리 없이) */
  data: string;
}

export interface FilmPlanResult {
  /** 계획 표기 (parsePlan으로 읽는다). 덜 채워진 편은 빠져 있다 */
  planText: string;
  shorts: number;
  /** 모델의 답이 중간에 끊겨 일부 편이 빠졌다 */
  cut: boolean;
  /** 서버에서 걸린 시간(초) */
  secs: number;
  model: string;
}

/** POST /api/film/short */
export interface FilmShortRequest {
  /** /api/film/plan 이 돌려준 계획 표기 그대로 */
  planText: string;
  /** 몇 편인지 (1부터) */
  k: number;
}

export interface FilmShortResult {
  /** 대본 표기 (자동 점검을 거친 최종본) */
  raw: string;
  scenes: number;
  /** 재생 길이(초) */
  dur: number;
  /** 남은 자동 점검 오류 수. 0이 정상이다 */
  errs: number;
  /** 모델을 부른 횟수: 1 또는 2 */
  calls: number;
  /** 자동 점검 뒤 한 번 고친 방법: 걸린 장면만(patch), 전체(rewrite), 고치지 않음("") */
  fix: "" | "patch" | "rewrite";
  secs: number;
  model: string;
}

/** 같은 범위로 새 문제 더 만들기: 계획과, 이미 낸 문제(겹치지 않게), 문제를 낼 편 */
export interface FilmQuizRequest {
  planText: string;
  /** 이미 낸 문제의 질문 글 */
  have: string[];
  /** 문제를 낼 편 번호 (이미 만든 편) */
  ks: number[];
  n: number;
}

export interface FilmQuizResult {
  /** "QUIZ 편번호 | 질문 | 정답 | 오답 | 오답 | why=이유" 줄들 */
  lines: string;
  n: number;
  secs: number;
  model: string;
}

// ── v2 (FILM_V2): 자료 목록(inventory) → 짧은 지도(map) → 편마다 대본+공부 (design-final §2.2, §2.3, §5.2) ──

/** 쪽 분류 (lib/pdf.ts 의 pageKinds) */
export type PageKind = "blank" | "figure" | "formula" | "text";

/** 자료 목록에 보내는 한 쪽 */
export interface FilmInvPage {
  /** 쪽 번호 (1부터) */
  n: number;
  kind: PageKind;
  /** [p.N] 표시를 붙인 글. 글자가 깨진 쪽은 비우고 그림으로 보낸다 */
  text?: string;
}

/** 쪽 번호가 붙은 사진 (그림 쪽, 글자가 깨진 수식 쪽) */
export interface FilmPageImage extends FilmImage {
  p: number;
}

/** POST /api/film/inventory: 약 10쪽 단위 한 묶음. 묶음들은 동시에 보낸다 */
export interface FilmInventoryRequest {
  topic: string;
  /** 이 묶음의 쪽들 */
  pages: FilmInvPage[];
  /** 그림 쪽과 깨진 수식 쪽의 사진 (FILM_LIMITS.images 장까지) */
  images?: FilmPageImage[];
  /** 앞 2쪽의 글 (맥락용, 목록에는 넣지 않는다) */
  context?: string;
}

export interface FilmInventoryResult {
  /** ITEM / FIG / SYMBOL / FORMULA / SKILL / EX / MIS / ERRATA / MENTION / BLANK 줄들 (lib/film/ledger.ts 의 parseLedger로 읽는다) */
  ledgerText: string;
  /** 이 묶음에서 다룬 쪽 번호 */
  pages: number[];
  cut: boolean;
  secs: number;
  model: string;
}

/** POST /api/film/map: 모든 묶음이 끝난 뒤 한 번. 원문 대신 시리즈 블록(목록)을 보낸다 */
export interface FilmMapRequest {
  topic: string;
  /** 시리즈 블록: SYMBOL + FIG + FORMULA + SKILL + MIS + ERRATA + ITEM 목록 (planText와 섞지 않는다) */
  ledgerText: string;
  /** 자료의 쪽 수 */
  pages: number;
}

export interface FilmMapResult {
  /** v2 계획 표기: LOOK / ACCENT / BASE / SHORT / SYNTH / TERM / EXAMSTYLE / APPENDIX 줄 (parsePlan v2로 읽는다) */
  planText: string;
  shorts: number;
  cut: boolean;
  secs: number;
  model: string;
}

/** POST /api/film/short2: 한 편의 장면과, "=== STUDY" 아래 공부 줄(QUIZ / PROB / EXPLAIN)을 한 번에 쓴다 */
export interface FilmShort2Request {
  /** /api/film/map 이 돌려준 계획 표기 */
  planText: string;
  /** /api/film/map 에 보낸 시리즈 블록 그대로 (캐시되는 부분) */
  ledgerText: string;
  /** 몇 편인지 (1부터) */
  k: number;
  /** 이 편의 src 쪽 글 (깨지지 않은 쪽만, [p.N] 표시 포함) */
  src?: string;
  /** 이 편의 fig= 쪽 사진 */
  images?: FilmPageImage[];
}

export interface FilmShort2Result extends FilmShortResult {
  /** "=== STUDY" 아래 줄들. 없으면 빈 글 */
  study: string;
}

/** GET /api/film/health: 예시 모드(mock)인지, 어떤 모델인지, v2가 켜졌는지 */
export interface FilmHealth {
  mock: boolean;
  model: string;
  v2: boolean;
}

export const FILM_LIMITS = {
  /** 같은 범위 새 문제: 한 번에 내는 수, 보내는 이미 낸 문제 수의 상한 */
  quizN: 6,
  quizHave: 80,
  /** 한 번에 계획하는 편 수: 기본값과 상한 */
  planDefault: 6,
  planMax: 14,
  topicChars: 200,
  /** 기획 모델에 보내는 자료 글자 수 상한 ([p.N] 표시 포함) */
  sourceChars: 36000,
  /** 한 번에 올릴 수 있는 사진 수와 한 장의 크기(base64 글자 수) */
  images: 12,
  imageChars: 1_600_000,
  /** v1 사진 만들기(/api/film/plan)는 그대로: 6장, 한 장 900k (12장이면 요청이 4.2MB를 넘는다) */
  v1Images: 6,
  v1ImageChars: 900_000,
  /** v2 대본 한 편에 붙이는 쪽 사진: 그림 쪽(fig/open) 먼저, 남은 자리에 src의 수식 쪽 */
  writerImages: 4,
  /** 30k는 16편 계획을 잘라 버려서 80k로 올렸다 */
  planChars: 80_000,
  /** v2 시리즈 블록 (ledgerText) 글자 수 상한 */
  ledgerChars: 60_000,
  /** 대본은 장면 6개 이상이어야 한 편으로 친다 */
  minScenes: 6,
};

// ── 원본 PDF 모션그래픽 (1202_C): 쪽 고르기는 코드, 편마다 Sonnet 한 번 (lib/film/pdfm.ts) ──

/** POST /api/film/pdfm/series: 한 편의 쪽들과 단어 목록 */
export interface FilmPdfmRequest {
  /** 쪽마다 번호 붙은 단어 목록 (lib/film/pdfm.ts 의 pdfmInput) */
  input: string;
  /** 쪽 번호들 (기록용) */
  pages: number[];
}

export interface FilmPdfmResult {
  /** 대본 JSON 글 (parsePdfm으로 읽는다) */
  text: string;
  secs: number;
  model: string;
}
