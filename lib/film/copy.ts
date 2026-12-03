// design-final §8.4: the copy dictionary for the grey-ramp UI (/toss and ?ui=toss screens only).
// Rules: 해요체, positive phrasing, numbers first and bold, CTAs end in "~하기" / "다음" / "확인", the secondary is "닫기", never "취소".
// Strings that carry a number come as parts ({ b } is the bold number) so the screen can set the number in bold.

export interface Rich {
  /** text before the bold part */
  a?: string;
  /** the bold part (a number, usually) */
  b?: string;
  /** text after the bold part */
  c?: string;
}

const won = (n: number) => Math.max(0, n).toLocaleString("ko-KR");
/** Round a price to a friendly figure: under 1,000 to the nearest 100, otherwise to the nearest 100 too ("약 1,000원"). */
export const roundWon = (krw: number): number => Math.max(100, Math.round(krw / 100) * 100);

export const COPY = {
  // Home
  homeHeroA: "오늘 복습할 문제",
  homeHeroDone: "틀린 문제는 복습할 날에 여기로 모여요",
  homeHeroSub: (steps: string) => `${steps} 간격으로 다시 풀면 오래 기억해요`,
  homeReview: "복습하기",
  homeResume: "이어보기",
  homeMine: "내 시리즈",
  homeMake: "새 자료로 만들기",
  homeExample: "예시 먼저 보기",
  homeFirstTitle: "PDF 한 권을 숏폼으로 공부해요",
  tabs: { home: "홈", make: "만들기", review: "복습", mine: "내 시리즈" },

  // Make
  makeTitle: "어떤 자료로 공부할까요?",
  makeDrop: "PDF나 강의자료를 올려 주세요",
  makeDropHint: "PDF · 워드 · 사진(PNG, JPG)",
  /** 저작권 고지 (기획팀장 12/3 확정): 업로드 화면에 회색 한 줄 */
  makeOwnUse: "본인 학습용으로만 써 주세요. 올린 파일은 서버에 저장하지 않고, 공유 기능도 없어요.",
  makeDropOver: "여기에 놓아 주세요",
  makeReading: "자료를 읽고 있어요",
  makePages: (pages: number, shorts: number): Rich[] => [
    { b: `${pages}쪽`, c: " 자료예요 · 숏폼 " },
    { b: `약 ${shorts}개`, c: "로 나눌게요" },
  ],
  makeCost: (pages: number, krw: number) => `${pages}쪽에 약 ${won(roundWon(krw))}원이에요`,
  makeReadyHint: "개념 순서대로 짧게 나눠 드려요",
  makeTopic: "PDF 없이 주제만 적기",
  makeTopicLabel: "주제",
  makeTopicPh: "예: 경제적 주문량(EOQ)",
  makeCta: "숏폼 만들기",
  makeRetry: "다시 시도하기",
  makeClose: "닫기",
  makePrivacy: "파일은 이 기기에서 열고, 뽑은 글자만 보내요",

  // Waiting
  waitRead: "자료를 읽고 있어요",
  waitFound: (n: number): Rich => ({ b: `${n}개 개념`, c: "을 찾았어요" }),
  waitMap: "숏폼을 나누고 있어요",
  waitAlmost: "첫 번째 숏폼이 거의 다 됐어요",
  waitReady: (n: number): Rich => ({ a: "숏폼 ", b: `${n}개`, c: "를 볼 수 있어요" }),
  waitDone: "다 만들었어요",
  waitGame: "기다리는 동안 한 판 해볼까요?",
  waitSteps: ["자료 읽기", "개념 찾기", "숏폼 나누기", "첫 숏폼 만들기", "나머지 숏폼 만들기"],
  waitToastFirst: "첫 숏폼 준비됐어요",
  waitToastGo: "보기",
  waitSeries: "시리즈 보기",
  waitDisabled: "첫 숏폼이 준비되면 바로 볼 수 있어요",
  waitRest: (n: number) => `나머지 ${n}개 이어서 만들기`,
  waitStop: "그만 만들기",

  // Quiz
  quizAsk: "방금 본 내용, 맞혀볼까요?",
  quizReview: "복습 문제예요",
  quizWrongAgain: "다시 풀어볼까요?",
  quizMore: "새 문제예요",
  quizOpen: "문제 풀기",
  quizSkip: "넘기면 건너뛰어요",
  quizRight: "정답이에요",
  quizStreak: (n: number) => `${n}문제 연속 정답이에요`,
  quizNote: "오답노트에 담았어요",
  quizNoteOut: "오답노트에서 뺐어요",
  quizTomorrow: "내일 다시 나와요",
  quizWhy: "왜 틀렸을까요?",
  quizNext: "다음",

  // Finish
  finTitle: "시리즈를 끝까지 봤어요",
  finEffort: (pages: number) => (pages >= 20 ? `${pages}쪽짜리 어려운 단원이었는데, 수고했어요` : pages > 1 ? `${pages}쪽을 다 봤어요, 수고했어요` : "끝까지 보느라 수고했어요"),
  finScore: "맞힌 문제",
  finRetry: (n: number) => `틀린 ${n}문제 다시 풀기`,
  finDue: (n: number): Rich => ({ a: "다시 볼 문제 ", b: `${n}개` }),
  finTimeline: "이렇게 다시 나와요",
  finDay: (d: number) => (d === 1 ? "내일" : `${d}일 뒤`),
  finNext: "다음 시리즈 보기",
  finMake: "새 자료로 만들기",
  finAgain: "처음부터 다시 보기",
  finRange: (from: number) => `${from}쪽부터 이어서 만들기`,
  finRangeGo: (from: number) => `${from}쪽부터 보기`,
  close: "닫기",
  confirm: "확인",
};

/**
 * Wrong-answer line (§8.4): three strings rotate, keyed by streak and misCount.
 * "괜찮아요, 여기서 많이 틀려요" when this misconception is counted more often than the series mean;
 * "거의 다 왔어요" after a streak of right answers; otherwise "아쉬워요".
 */
export function wrongLine(answer: string, opts: { streak?: number; misHigh?: boolean; turn?: number } = {}): Rich {
  if (opts.misHigh) return { a: "괜찮아요, 여기서 많이 틀려요" };
  if ((opts.streak ?? 0) >= 2 || (opts.turn ?? 0) % 3 === 2) return { a: "거의 다 왔어요. 정답은 ", b: answer, c: copula(answer) };
  return { a: "아쉬워요. 정답은 ", b: answer, c: copula(answer) };
}

// does the word, as read aloud, end in a final consonant (받침)? Digits and circled numerals are read in Sino-Korean
// (일 이 삼 사 오 육 칠 팔 구 영), so ① → "일" (받침) but ② → "이" (none). Latin letters and symbols count as no 받침.
const DIGIT_BATCHIM = [true, true, false, true, false, false, true, true, true, false]; // 영 일 이 삼 사 오 육 칠 팔 구
function endsInBatchim(word: string): boolean {
  const w = word.replace(/[\s.,!?)\]}"'’”]+$/u, "");
  const ch = w.slice(-1);
  if (!ch) return false;
  const c = ch.charCodeAt(0);
  if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 !== 0;
  if (c >= 0x2460 && c <= 0x2473) {
    const n = c - 0x2460 + 1; // ①..⑳
    return n % 10 === 0 ? true : DIGIT_BATCHIM[n % 10];
  }
  if (/[0-9]/.test(ch)) return DIGIT_BATCHIM[Number(ch)];
  return false;
}
/** "예요" after a vowel, "이에요" after a final consonant: "②예요", "①이에요", "6년이에요". */
export const copula = (word: string): string => (endsInBatchim(word) ? "이에요" : "예요");

/** Circled numerals for an option index (0 → ①). */
export const circled = (i: number): string => (i >= 0 && i < 20 ? String.fromCharCode(0x2460 + i) : String(i + 1));
