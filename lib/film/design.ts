// 시리즈마다 입을 디자인(템플릿)을 고른다. 자료와 계획의 낱말로 고르고, 왜 골랐는지 한 줄로 남긴다 (AI 호출 없음, 비용 0).
// v2 (FILM_V2, design-final §1.9): 시리즈 하나에 스킨 하나. Map이 쓴 LOOK을 그대로 입고(없거나 모르는 스킨이면 paper),
// ACCENT는 arc=duel|worked 편에만 입는다. 낱말 규칙은 v1 경로에만 남는다. 스킨은 색, 글꼴, 선만 바꾸고 화면 짜임은 kit이 정한다.
import { SKINS, validSkin } from "./skins";

export interface DesignPick {
  skin: string;
  /** 왜 이 디자인인지 한 줄 */
  why: string;
  /** auto: 자동 추천 그대로, picked: 만들 때 직접 고름 */
  how: "auto" | "picked";
  /** 자동 추천이 본 낱말 (보여 주기용) */
  hits: string[];
}

/** 디자인마다 어울리는 내용과 그 까닭. 앞에 있을수록 동점일 때 먼저 고른다 */
const RULES: { skin: string; words: string[]; why: string }[] = [
  {
    skin: "paper",
    words: ["가격", "가치", "주가", "옵션", "이자", "할인", "현금흐름", "재무", "회계", "감가상각", "원가", "수익", "비용", "자산", "부채", "그래프", "추이", "모형", "위험", "채권", "환율", "만기", "시간", "나무", "갈라", "막대", "시간축", "해마다", "그래프"],
    why: "숫자가 시간에 따라 바뀌는 내용이라, 그래프와 왼쪽에서 오른쪽으로 자라는 나무가 가장 또렷한 디자인 F(페이퍼)를 골랐어요.",
  },
  {
    skin: "blueprint",
    words: ["절차", "과정", "단계", "흐름", "서류", "신용장", "무역", "선적", "통관", "구조", "설계", "회로", "시스템", "공정", "프로세스", "계약", "아이콘", "건네", "보내", "옮겨", "이동", "누가 누구"],
    why: "여러 주체와 서류가 순서대로 오가는 내용이라, 선과 화살표가 잘 보이는 블루프린트를 골랐어요.",
  },
  {
    skin: "ink",
    words: ["공식", "정리", "증명", "확률", "통계", "분포", "기댓값", "방정식", "함수", "미분", "적분", "행렬", "등식", "수식"],
    why: "식과 기호가 중심인 내용이라, 색을 하나만 써서 핵심만 남기는 디자인 B(잉크)를 골랐어요.",
  },
  {
    skin: "note",
    words: ["법률", "법적", "조항", "판례", "암기", "용어", "개념", "분류", "종류", "특징", "비교", "차이", "요건", "목록", "나눠", "짝지"],
    why: "용어를 나누고 비교하는 내용이라, 필기 노트처럼 정리해 보이는 노트를 골랐어요.",
  },
  {
    skin: "pop",
    words: ["마케팅", "소비자", "브랜드", "광고", "트렌드", "고객", "시장", "전략", "조직", "리더십", "동기"],
    why: "사례와 사람 이야기가 많은 내용이라, 밝고 경쾌한 팝을 골랐어요.",
  },
  {
    skin: "night",
    words: ["코드", "프로그래밍", "알고리즘", "데이터", "네트워크", "보안", "컴퓨터", "우주", "물리"],
    why: "기술 내용이라, 어두운 바탕에 대상이 빛나는 나이트를 골랐어요.",
  },
];

const FALLBACK = "딱 맞는 낱말이 없어서, 기본이자 모션이 가장 많은 디자인 F(페이퍼)를 골랐어요.";

const PAPER_V2 = "시리즈 전체를 기본 디자인 F(페이퍼)로 맞췄어요. 그림 모양은 편마다 따로 골라요.";

/** 자료, 주제, 계획 글에서 디자인을 고른다. v2에서는 낱말로 고르지 않고 paper를 돌려준다 (LOOK은 lookOf로 읽는다) */
export function recommendDesign(text: string, opts?: { v2?: boolean }): DesignPick {
  if (opts?.v2) return { skin: "paper", why: PAPER_V2, how: "auto", hits: [] };
  const t = text.slice(0, 20000);
  let best: { skin: string; why: string; hits: string[]; score: number } | null = null;
  for (const r of RULES) {
    const hits: string[] = [];
    let score = 0;
    for (const w of r.words) {
      const n = t.split(w).length - 1;
      if (n) {
        hits.push(w);
        score += Math.min(n, 4);
      }
    }
    if (score && (!best || score > best.score)) best = { skin: r.skin, why: r.why, hits, score };
  }
  if (!best) return { skin: "paper", why: FALLBACK, how: "auto", hits: [] };
  return { skin: best.skin, why: best.why, how: "auto", hits: best.hits.slice(0, 6) };
}

/** 편마다 그리는 그림의 모양으로 디자인을 고른다: 그림이 같으면 같은 디자인, 그림이 다르면 그 그림이 가장 또렷한 디자인 */
const PICTURES: { skin: string; words: string[]; why: string }[] = [
  { skin: "ink", words: ["저울", "접시", "같은 값", "기울"], why: "두 묶음의 값을 저울에 다는 그림이라, 색을 하나만 써서 양쪽 비교가 또렷한 디자인 B(잉크)를 골랐어요." },
  { skin: "blueprint", words: ["아이콘", "오간다", "오가", "건네", "보낸", "옮겨", "구매자", "판매자", "은행", "항구", "배가"], why: "누가 누구에게 무엇을 건네는 그림이라, 선과 화살표가 잘 보이는 블루프린트를 골랐어요." },
  { skin: "paper", words: ["시간축", "갈래", "갈라", "나무", "기둥", "해마다", "달마다", "오늘", "만기"], why: "시간에 따라 갈라지거나 쌓이는 그래프 그림이라, 디자인 F(페이퍼)를 골랐어요." },
  { skin: "note", words: ["점", "칸", "개 중", "명 중", "표", "목록", "분류"], why: "몇 개 중 몇 개인지 세거나 나누는 그림이라, 필기 노트처럼 정리되는 노트를 골랐어요." },
  { skin: "pop", words: ["막대", "나란히", "크기", "키 재기"], why: "크기를 나란히 견주는 막대 그림이라, 밝고 대비가 큰 팝을 골랐어요." },
  { skin: "night", words: ["곡선", "그래프", "좌표", "흐름도", "데이터"], why: "선과 점이 이어지는 그림이라, 어두운 바탕에서 선이 빛나는 나이트를 골랐어요." },
];

/** v2 계획의 시리즈 칸 (plan.ts Plan의 look/accent와 같은 모양) */
export interface SeriesLook {
  look?: { skin: string; why: string };
  accent?: string;
}

/** 시리즈의 디자인: Map이 쓴 LOOK. 없거나 모르는 스킨이면 paper */
export function lookOf(plan: SeriesLook | null | undefined): DesignPick {
  const skin = validSkin(plan?.look?.skin);
  if (!skin) return { skin: "paper", why: PAPER_V2, how: "auto", hits: [] };
  const why = (plan?.look?.why || "").trim().slice(0, 140);
  return { skin, why: why ? `${SKINS[skin].name}: ${why}` : `계획이 시리즈 전체에 ${SKINS[skin].name}을(를) 골랐어요.`, how: "auto", hits: [] };
}

/** ACCENT를 입는 걸음(arc): 맞대기와 풀이 */
const ACCENT_ARCS = new Set(["duel", "worked"]);

/** v2 한 편의 디자인: 시리즈 LOOK, 단 arc가 duel/worked이고 ACCENT가 있으면 ACCENT */
export function lookForShort(plan: SeriesLook | null | undefined, arc?: string): DesignPick {
  const base = lookOf(plan);
  const accent = validSkin(plan?.accent);
  const a = String(arc || "").trim().toLowerCase();
  if (!accent || accent === base.skin || !ACCENT_ARCS.has(a)) return base;
  const what = a === "duel" ? "두 경우를 맞대는" : "문제를 푸는";
  return { skin: accent, why: `${what} 편이라, 시리즈 디자인 대신 ${SKINS[accent].name}을(를) 입어 눈을 바꿔 줘요.`, how: "auto", hits: [] };
}

/** v2 계획이 쓴 편인가 (SHORT 줄에 pic/arc/lay 칸이 있다) */
const isV2Short = (s: { pic?: string; arc?: string; lay?: string }): boolean => !!(s.pic || s.arc || s.lay);

/**
 * 한 편(개념)에 맞는 디자인.
 * v2(시리즈 칸을 넘겼거나 편이 pic/arc/lay를 가진 v2 편): 시리즈 LOOK, duel/worked 편은 ACCENT (lookForShort). 낱말 규칙을 쓰지 않는다.
 * v1: 그 편의 그림(route)을 먼저 보고, 모르는 그림이면 그 편의 낱말로 고른다 (예전과 같다).
 */
export function designForShort(
  s: { title: string; idea: string; route: string; steps: { q: string; idea: string }[]; pic?: string; arc?: string; lay?: string },
  series?: SeriesLook | null,
): DesignPick {
  if (series || isV2Short(s)) return lookForShort(series, s.arc);
  const pic = s.route || "";
  let best: { skin: string; why: string; hits: string[]; score: number; at: number } | null = null;
  PICTURES.forEach((r, at) => {
    const hits = r.words.filter((w) => pic.includes(w));
    // 그림 이름이 route 앞쪽에 나올수록 그 편의 주된 그림이다
    const first = Math.min(...hits.map((w) => pic.indexOf(w)), 1e9);
    const score = hits.length * 10 - first / 50;
    if (hits.length && (!best || score > best.score)) best = { skin: r.skin, why: r.why, hits, score, at };
  });
  if (best) {
    const b = best as { skin: string; why: string; hits: string[] };
    return { skin: b.skin, why: b.why, how: "auto", hits: b.hits.slice(0, 4) };
  }
  return recommendDesign([s.title, s.idea, s.route, ...s.steps.map((x) => x.q + " " + x.idea)].join("\n"));
}

/** 사람이 직접 고른 디자인 */
export function pickedDesign(skin: string, auto: DesignPick): DesignPick {
  const name = SKINS[skin]?.name ?? skin;
  if (skin === auto.skin) return { ...auto, how: "picked" };
  return { skin, why: `만들 때 ${name}을(를) 직접 골랐어요. 자동 추천은 ${SKINS[auto.skin]?.name ?? auto.skin}이었어요.`, how: "picked", hits: auto.hits };
}

/** 내장 시리즈가 입는 디자인과 그 까닭 */
export const BUILT_DESIGN: Record<string, DesignPick> = {
  bino: { skin: "paper", why: "주가가 시간에 따라 갈라지는 나무와 값 그래프가 핵심이라 디자인 F(페이퍼)를 골랐어요.", how: "auto", hits: ["주가", "옵션", "만기", "가치"] },
  lc: { skin: "paper", why: "서류가 순서대로 오가는 내용이지만, 팀 기본 디자인을 맞추려고 디자인 F(페이퍼)로 두었어요.", how: "auto", hits: ["신용장", "서류", "선적"] },
  dep: { skin: "paper", why: "장부 금액이 해마다 줄어드는 그래프가 핵심이라 디자인 F(페이퍼)를 골랐어요.", how: "auto", hits: ["감가상각", "원가", "자산"] },
  ex: { skin: "paper", why: "맛보기 묶음은 기본 디자인 F(페이퍼)로 보여 줘요.", how: "auto", hits: [] },
};
