// The required 9강 (재고·로트 크기) misconception bank (design-final §3.5, fixture `mis`): 15 ids, each with what the student
// thinks, why it is wrong in the material's own numbers, the right idea (a formula where there is one, drawn with eqSvg), the
// source page and a concrete counterexample. Every number here was recomputed (scripts/grade-test.mjs checks the ones it can).
// A script's own MIS lines win over this bank (misOf); the bank fills in when a 9강 short names an id without its MIS line.
import type { Mis } from "./core";

export const MIS9: readonly Mis[] = [
  {
    id: "M-half", ref: "p.4",
    text: "주기재고는 주문량 Q 그대로다",
    whyWrong: "재고는 Q에서 0까지 일정하게 줄어들어요. 직선으로 줄어드는 양의 평균은 가운데 값이라 Q가 아니라 Q/2예요.",
    fix: "주기재고 = Q/2",
    counter: "Q* = 980개면 주기 처음엔 980개, 끝엔 0개라 평균은 490개예요.",
  },
  {
    id: "M-HQ", ref: "p.15",
    text: "연간 보관비는 H × Q다",
    whyWrong: "보관비는 창고에 평균으로 머무는 재고에 붙어요. 평균 재고는 Q/2라서 H × Q로 계산하면 보관비가 두 배가 돼요.",
    fix: "보관비 = (Q/2)*H",
    counter: "Q = 980, H = $100이면 보관비는 490 × 100 = $49,000이지 $98,000이 아니에요.",
  },
  {
    id: "M-no2", ref: "p.17",
    text: "EOQ = √(DS/H)",
    whyWrong: "보관비가 Q가 아니라 평균 재고 Q/2에 붙어서, 주문비와 보관비를 맞추면 √ 안에 2가 생겨요. 2를 빼면 답이 √2 ≈ 1.41배만큼 작아져요.",
    fix: "Q^* = sqrt(2*D*S/H)",
    counter: "D = 24,000, S = $2,000, H = 0.25 × $250 = $62.5이면 √(DS/H) = 876개지만 EOQ는 1,239개예요.",
  },
  {
    id: "M-monthD", ref: "p.18",
    text: "월 수요를 그대로 D에 넣어도 된다",
    whyWrong: "H는 1년 동안 한 개를 보관하는 비용이에요. D도 같은 기간(1년)으로 맞춰야 해요. 월 수요를 넣으면 D가 12분의 1이 돼서 Q*가 √12 ≈ 3.5배 작아져요.",
    fix: "D = 월 수요 × 12 (H와 같은 1년 기준)",
    counter: "p.18은 월 1,000대라서 D = 12,000이에요. 1,000을 넣으면 √(2·1,000·4,000/100) = 283대가 나오지만 답은 980대예요.",
  },
  {
    id: "M-hH", ref: "p.17",
    text: "보관비율 h를 그대로 H 자리에 넣는다",
    whyWrong: "h는 단가에 대한 비율(연 20%)이고 H = hC가 한 개의 1년 보관비(원)예요. 비율을 넣으면 분모가 C배만큼 작아져서 Q*가 터무니없이 커져요.",
    fix: "Q^* = sqrt(2*D*S/(h*C))",
    counter: "D = 24,000, S = $2,000, h = 0.25, C = $250에서 h만 넣으면 19,596개, hC = $62.5를 넣으면 1,239개예요.",
  },
  {
    id: "M-linear", ref: "p.21",
    text: "수요가 k배면 Q*도 k배다",
    whyWrong: "D는 √ 안에 있어요. 수요가 k배면 Q*는 √k배, 주문 횟수도 √k배이고 흐름 시간은 √k분의 1이 돼요.",
    fix: "Q^* = sqrt(2*D*S/H)",
    counter: "D가 12,000 → 48,000(4배)이면 Q*는 980 → 1,960개(2배)예요. 3,920개가 아니에요.",
  },
  {
    id: "M-Sk", ref: "p.24",
    text: "Q*를 k분의 1로 줄이려면 S도 k분의 1로 줄이면 된다",
    whyWrong: "Q*는 √S에 비례해요. Q*를 k분의 1로 줄이려면 S를 k²분의 1로 줄여야 해요.",
    fix: "S = h*C*Q^2/(2*D)",
    counter: "Q*를 980 → 245(4분의 1)로 줄이려면 S는 $4,000 → $250(16분의 1)이어야 해요. $1,000(4분의 1)이면 Q*는 490개까지만 줄어요.",
  },
  {
    id: "M-maxK", ref: "p.27",
    text: "용량 K가 있으면 EOQ와 K 중 큰 쪽을 고른다",
    whyWrong: "K는 한 번에 실을 수 있는 최대(트럭 용량)라서 Q ≤ K예요. 총비용이 U자라서 EOQ가 K보다 크면 K가 가장 가까운 가능한 점이에요. p.27의 \"최소 K, Q > K\"는 슬라이드 오류예요.",
    fix: "Q^* = min(EOQ, K)",
    counter: "EOQ = 980, K = 800이면 980개는 실을 수 없어요. 800개로 주문해도 비용은 $100,000로 $97,980보다 2%만 늘어요.",
  },
  {
    id: "M-case3", ref: "p.33",
    text: "전 단위 할인에서 Q_i가 구간 위로 넘어가면 그 구간 끝으로 맞춘다",
    whyWrong: "전 단위 할인에서는 같은 수량을 위 구간의 더 싼 단가로 살 수 있어요. 그래서 Q_i ≥ q_(i+1)인 구간은 볼 필요가 없어요(무시). 끝으로 맞추는 건 한계 할인의 규칙이에요.",
    fix: "Q_i ≥ q_(i+1)이면 구간 i는 무시",
    counter: "병 예제에서 Q_0 = 6,324 > 5,000이에요. 4,999개를 $3.00에 사면 $363,900인데, 5,000개를 $2.96에 사면 $359,080으로 더 싸요.",
  },
  {
    id: "M-marg3", ref: "p.43",
    text: "한계 할인에서도 Q_i가 구간 위로 넘어가면 그 구간을 무시한다",
    whyWrong: "한계 할인에서는 경계 위의 단위만 싸져요. 구간 i의 비용식은 q_(i+1)까지만 맞고, 그 구간의 가장 좋은 점은 위 끝이에요. 무시하면 후보 하나를 빠뜨려요.",
    fix: "Q_i > q_(i+1)이면 Q*_i = q_(i+1)",
    counter: "병 예제(한계)에서 Q_1 = 11,028 > 10,000이라 Q*_1 = 10,000개, TC_1 = $361,780을 후보로 비교해야 해요.",
  },
  {
    id: "M-noDC", ref: "p.34",
    text: "할인 구간을 비교할 때 주문비와 보관비만 더한다",
    whyWrong: "구간마다 단가 C_i가 달라서 1년 자재비 DC_i도 달라져요. 할인이 이득인 이유가 바로 이 항이라, 빼면 비싼 구간을 고르게 돼요.",
    fix: "TC_i = D/Q_i*S + Q_i/2*h*C_i + D*C_i",
    counter: "자재비를 빼면 6,367개($3,769)가 10,000개($4,120)보다 싸 보여요. 자재비를 넣으면 $358,969 대 $354,520으로 10,000개가 이겨요.",
  },
  {
    id: "M-V2", ref: "p.45",
    text: "V_2는 10,000 × $2.96 = $29,600이다",
    whyWrong: "한계 할인에서는 처음 5,000개는 $3.00, 그 다음 5,000개만 $2.96이에요. 전부에 $2.96을 곱하는 건 전 단위 할인식 생각이에요.",
    fix: "V_2 = 3*5000 + 2.96*5000",
    counter: "V_2 = 3 × 5,000 + 2.96 × 5,000 = $29,800이에요. $29,600과 $200 차이가 나요.",
  },
  {
    id: "M-QiC", ref: "p.42",
    text: "한계 할인에서 Q_i가 커지는 건 단가 C_i가 싸져서다",
    whyWrong: "단가 효과는 아주 작아요. Q_i를 키우는 건 √ 안의 실질 고정비 S + V_i − q_iC_i예요. 이 값이 100 → 300 → 700으로 커져요.",
    fix: "Q_i = sqrt(2*D*(S + V_i - q_i*C_i)/(h*C_i))",
    counter: "단가만 $3.00 → $2.92로 바뀌면 Q는 1.4%(6,324 → 6,410)만 커져요. 16,961개까지 커지는 건 실질 고정비가 7배라서예요.",
  },
  {
    id: "M-cross", ref: "p.16",
    text: "주문비 선과 보관비 선이 만나는 곳이 언제나 최소다",
    whyWrong: "최소는 총비용의 기울기가 0인 곳이에요. EOQ 모형(a/Q + bQ 꼴)에서만 그 점이 두 선이 만나는 점과 겹쳐요. 할인 구간처럼 최적점이 경계에 걸리면 두 비용은 같지 않아요.",
    fix: "한 개 더 주문할 때 느는 보관비 = 줄어드는 주문비인 곳에서 멈춤",
    counter: "전 단위 최적 10,000개에서 주문비 $1,200, 보관비 $2,920. 같지 않아요.",
  },
  {
    id: "M-nPeriod", ref: "p.17",
    text: "n*는 주문 주기(며칠마다)다",
    whyWrong: "슬라이드 이름이 \"최적 주문 주기\"지만 n* = D/Q*는 1년에 몇 번 주문하는지(횟수)예요. 주기는 그 역수 Q*/D예요.",
    fix: "주기 = 1/n^* = Q^*/D",
    counter: "n* = 12,000/980 = 12.24회/년이고, 주기는 980/12,000년 ≈ 29.8일이에요.",
  },
];

export const MIS9_IDS: readonly string[] = MIS9.map((m) => m.id);

/** A misconception by id: the script's own MIS lines first, then the 9강 bank. */
export function misOf(id: string | null | undefined, own?: readonly Mis[]): Mis | null {
  if (!id) return null;
  return (own || []).find((m) => m.id === id) || MIS9.find((m) => m.id === id) || null;
}
