// Gold exemplar, kit "chart": three categorical amounts compared with flat bars, then re-ranked when a hidden cost is added.
// Rewritten from the old TIME-bars few-shot as flat categorical bars (design-final §1.8): no time axis, no pillars.
// Numbers (checked): A 90+30=120, B 100+10=110, C 95+20=115 (만원, 100개). A=B at 9000q+300000=10000q+100000 → q=200.
import type { Kit } from "./types";

const brief = `SHORT 4 | 단가가 가장 싼 곳에서 사면 가장 쌀까? | pic=chart | arc=compare | lay=split-table | covers=i12,i13 | src=9 | idea=주문마다 붙는 운송비까지 더한 총비용으로 비교하면 단가가 비싼 곳이 더 쌀 수 있다
ITEM i12 | p.9 | kind=table | w=1 | vital | 텀블러 100개 견적: A 물건값 90만원·운송비 30만원 / B 100만원·10만원 / C 95만원·20만원 | box=0.08,0.22,0.92,0.60
ITEM i13 | p.9 | kind=mechanism | w=1.5 | vital | 총비용 = 물건값 + 운송비로 고른다 | why=운송비는 주문 한 번에 한 번 붙는 금액이라 단가 차이를 뒤집을 수 있다 | box=0.08,0.65,0.92,0.85
SYMBOL q=주문 수량[개]; c=개당 값[원/개]; f=주문 1번의 운송비[원/회]
EX i14 | p.9 | q=100 | ans: A=120; B=110; C=115 (만원) | decision=B에서 산다
MIS M-unitonly | p.9 | 단가가 가장 싼 곳이 늘 가장 싸다 | 주문마다 붙는 운송비가 단가 차이를 뒤집을 수 있어요 | 총비용 = 물건값 + 운송비로 비교`;

const script = `TITLE 단가가 가장 싼 곳에서 사면 가장 쌀까?
HOOK 단가 최저 | A에서 | 사면 | 이득일까?
CARD 총비용 | 물건값에 | 운송비까지
GOAL 주문마다 붙는 운송비까지 더한 총비용으로 비교하면, 단가가 비싼 곳이 더 쌀 수 있다.
PICTURE 위에 세 공급처의 납작한 막대가 물건값으로 서고, 아래 표에 운송비가 한 줄씩 나타난 뒤, 막대가 총비용으로 자라 순위가 바뀐다.
CAST a=bar b=bar c=bar t=table
GRID a b c / t
GIVEN 100=사려는 텀블러(개); 90=A의 물건값(만원); 100=B의 물건값(만원); 95=C의 물건값(만원); 30=A의 운송비(만원); 10=B의 운송비(만원); 20=C의 운송비(만원)
TERM 총비용=물건값에 운송비처럼 따라 붙는 돈까지 다 더한 값
PART 4/7 next=몇 개부터 A가 다시 쌀까?
STEP 1 텀블러 100개를 어디서 살까? => A 90만원, B 100만원, C 95만원 물건값 막대
STEP 2 그럼 A가 답일까? => 물건값만 보면 A가 가장 싸다
STEP 3 그런데 다른 돈은? => 주문마다 운송비가 A 30만원, B 10만원, C 20만원 붙는다
STEP 4 다 더하면? => A 90+30=120, B 100+10=110, C 95+20=115만원
STEP 5 왜 뒤집혀? => 운송비 차이가 물건값 차이보다 커서 단가가 비싼 B가 가장 싸다
STEP 6 그래서 무엇으로 비교해? => 물건값 + 운송비, 총비용
#1 s1 ref=p.9 | 텀블러 100개, *세 곳*에서 값을 받았어요
bar a 90만원 "A" c=blue flat
bar b 100만원 "B" c=blue flat
bar c 95만원 "C" c=blue flat
#2 s2 ref=p.9 | 물건값만 보면 *A*가 가장 싸요
note n1 a top "최저가"
pulse a
#3 s3 ref=p.9 | 그런데 *운송비*가 주문마다 붙어요
del n1
table t w=900 cols="곳|물건값|운송비" rows="A|90만원|30만원 / B|100만원|10만원 / C|95만원|20만원" show=1
#4 s3 ref=p.9 | B는 운송비가 *10만원*뿐이에요
set t show=3 hi="1,2"
#5 s4 hard
ask 다 더하면 어디가 가장 쌀까요? | B | A | C | why=운송비 차이가 물건값 차이보다 커요
#6 s4 hard ref=p.9 | A는 90 + 30, *120만원*이에요
calc c1 90@a + 30 = 120만원
set a 120만원 at=3
#7 s4 ref=p.9 | B는 100 + 10, *110만원*이에요
calc c2 100@b + 10 = 110만원
set b 110만원 at=3
#8 s4 ref=p.9 | C는 95 + 20, *115만원*이에요
calc c3 95@c + 20 = 115만원
set c 115만원 at=3
#9 s5 hard | 운송비 차이가 단가 차이보다 *커요*
set a c=pale
set c c=pale
set t hi="0,2"
#10 s6 | 다 더한 *총비용*으로 골라요
note n2 b top "총비용 최저"
pulse b
END 단가만 보지 말고 운송비까지 더한 총비용으로 비교하면, 단가가 비싼 곳이 더 쌀 수 있어요.
=== STUDY
QUIZ | kind=mcq | 100개를 살 때 B가 A보다 싼 이유는? | 운송비 차이가 물건값 차이보다 커서 | B의 단가가 더 싸서 @M-unitonly | 운송비가 개수만큼 늘어서 @M-shipvar | ref=p.9 | why=물건값은 A가 10만원 싸지만 운송비는 B가 20만원 싸요
QUIZ | kind=num | A는 개당 9,000원에 운송비 30만원, B는 개당 10,000원에 운송비 10만원이에요. 몇 개를 살 때 두 곳의 총비용이 같아질까요? | ans=(300000-100000)/(10000-9000) | tol=1 | unit=개 | wrong=0.02:M-unit | ref=p.9 | why=운송비 차이 200,000원을 개당 값 차이 1,000원으로 나누면 200개예요. 만원(20)과 원(1,000)을 섞으면 0.02개가 나와요
QUIZ | kind=recall | 공급처를 단가만으로 고르면 안 되는 이유를 써 보세요 | rubric=주문마다 붙는 운송비 같은 돈이 있다;총비용 = 물건값 + 운송비로 비교한다;주문 수량이 바뀌면 순위가 바뀔 수 있다 | ref=p.9
EXPLAIN core=단가가 싸도 주문마다 붙는 운송비가 크면 비싸질 수 있어요. 물건값과 운송비를 더한 총비용으로 비교해요
EXPLAIN legend=q:주문 수량[개];c:개당 값[원/개];f:주문 1번의 운송비[원/회]
EXPLAIN derive=총비용 = 개당 값 × 수량 + 운송비 (c·q + f)
EXPLAIN derive=A와 B가 같아지는 수량: 9,000q + 300,000 = 10,000q + 100,000, 그래서 q = 200개
EXPLAIN derive=200개보다 적게 사면 운송비가 싼 B, 많이 사면 단가가 싼 A가 유리해요
EXPLAIN table=수량(개)|100|200|300 ;; A(만원)|120|210|300 ;; B(만원)|110|210|310
EXPLAIN example=100개: A 90 + 30 = 120만원, B 100 + 10 = 110만원, C 95 + 20 = 115만원이라 B에서 사요
EXPLAIN why=운송비는 주문 한 번에 한 번 붙어서, 100개로 나눠 보면 A는 개당 3,000원, B는 개당 1,000원이 더 붙어요
EXPLAIN trap=M-unitonly
MIS M-unitonly | p.9 | 단가가 가장 싼 곳이 늘 가장 싸다 | 주문마다 붙는 운송비가 단가 차이를 뒤집을 수 있어요 | 총비용 = 물건값 + 운송비로 비교 | counter=100개면 단가가 가장 싼 A가 120만원으로 가장 비싸요
MIS M-shipvar | p.9 | 운송비도 개수만큼 늘어난다 | 이 견적의 운송비는 주문 한 번에 한 번 붙는 금액이에요 | 운송비는 수량과 상관없는 고정 금액
MIS M-unit | p.9 | 만원과 원을 섞어 계산한다 | 운송비는 만원, 개당 값은 원이라 단위를 맞춰야 해요 | 모두 원으로 바꾼 뒤 계산`;

export const chart: Kit = {
  kit: "chart",
  when: "six or fewer categorical amounts compared side by side (not over time): flat bars",
  arc: "compare",
  lay: "split-table",
  brief,
  script,
};
