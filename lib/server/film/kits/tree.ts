// Gold exemplar, kit "tree": cases branching from one start over a time axis, each branch counted, then mixed by probability.
// Moved from the old TIME-tree few-shot (umbrella seller) and extended with the decision and a STUDY section.
// Numbers (checked): 25−10=15, 5−10=−5, (15−5)÷2=5; p=0.7 → 10.5−1.5=9; break-even 15r−5(1−r)=0 → r=0.25.
import type { Kit } from "./types";

const brief = `SHORT 1 | 내일 비가 올지 모르는데, 우산을 사 둘까? | pic=tree | arc=worked | lay=full | covers=i1,i2 | src=2-3 | idea=갈래마다 남는 돈을 따로 세고 확률만큼 섞으면, 모르는 내일도 평균(기댓값)으로 따질 수 있다
ITEM i1 | p.2 | kind=example | w=2 | vital | 우산 50개를 10만원에 사 두면 비 올 때 25만원, 맑을 때 5만원어치 팔린다 (반반) | why=갈래마다 판 돈에서 산 값을 빼야 남는 돈이다 | box=0.10,0.20,0.90,0.60
ITEM i2 | p.3 | kind=def | w=1.5 | vital | 기댓값 = 갈래마다 남는 돈 × 그 갈래의 확률을 더한 것 | why=같은 일을 여러 번 하면 한 번 평균이 이 값에 가까워진다 | box=0.10,0.25,0.90,0.50
SYMBOL r=비 올 확률[-]; B=사 두는 값[만원]; R=비 올 때 판 돈[만원]; S=맑을 때 판 돈[만원]
EX i1 | p.2 | B=10; R=25; S=5; r=0.5 | ans: 비=15; 맑음=-5; 기댓값=5 | decision=평균 5만원이 남아 사 둔다 (안 사면 0원)
MIS M-noloss | p.2 | 손해 보는 갈래는 평균에서 뺀다 | 맑은 날의 −5만원도 일어나는 일이라 평균에 그대로 들어가요 | 모든 갈래를 확률만큼 섞기`;

const script = `TITLE 내일 비가 올지 모르는데, 우산을 사 둘까?
HOOK 비 올까? | 우산 50개 | 사 둘까 | 말까?
CARD 기댓값 | 확률만큼 섞은 | 평균 남는 돈
GOAL 갈래마다 남는 돈을 따로 세고 확률만큼 섞으면, 모르는 내일도 평균으로 따져 사 둘지 정할 수 있다.
PICTURE 오늘·내일·남는 돈 시간축 위, 오늘 산 10만원이 비와 맑음 두 갈래로 오른쪽으로 갈라지고, 갈래 끝에 남는 돈이 붙고, 오늘 칸에 평균이 채워진다.
TIME 오늘 | 내일 | 남는 돈
CAST buy=node rain=node sun=node gr=node gs=node ev=node
GRID - rain gr / buy - - / ev sun gs
GIVEN 50=사 두는 우산(개); 10=우산 50개 값(만원); 25=비 오면 판 돈(만원); 5=맑으면 판 돈(만원); 2=반반으로 섞는 갈래 수; 0=안 살 때 남는 돈(만원)
TERM 기댓값=갈래마다 남는 돈을 확률만큼 섞은 평균
PART 1/3 next=비 올 확률이 70%라면?
STEP 1 우산을 사 두면 얼마가 들어? => 오늘 우산 50개를 10만원에 산다
STEP 2 내일은 얼마나 팔려? => 비 오면 25만원어치, 맑으면 5만원어치만 팔린다
STEP 3 비 오면 얼마 남아? => 25−10=15만원 남는다
STEP 4 그런데 맑으면? => 5−10=−5, 5만원 손해다
STEP 5 어느 쪽이 될지 모르면? => 반반이면 두 갈래의 평균 (15−5)÷2=5만원
STEP 6 그래서 살까? => 안 사면 0원이니 평균 5만원이 남는 쪽, 사 둔다
STEP 7 이 평균의 이름은? => 기댓값
#1 s1 | 오늘 우산 50개를 *10만원*에 사요
node buy 10만원 r=96 cap="우산 50개 값"
#2 s2 | 내일 비가 오면 *25만원*어치 팔려요
node rain 25만원 r=96 c=blue cap="판 돈"
arrow a1 buy>rain "비"
#3 s2 | 맑으면 *5만원*어치만 팔려요
node sun 5만원 r=96 c=pale cap="판 돈"
arrow a2 buy>sun "맑음"
#4 s3 hard ref=p.2 | 비 오면 *15만원*이 남아요
calc c1 25@rain − 10@buy = 15만원
node gr 15만원 c=blue at=3
arrow a3 rain>gr at=3
#5 s4 hard
ask 맑으면 남는 돈은? | 5만원 손해 | 5만원 남음 | 0원 | why=판 돈이 산 값보다 적어요
#6 s4 ref=p.2 | 맑으면 5만원 *손해*예요
calc c2 5@sun − 10@buy = −5만원
node gs −5만원 c=red at=3
arrow a4 sun>gs at=3
#7 s5 hard | 내일 비 올지는 *반반*이에요
node ev "?" c=yellow cap="평균 남는 돈"
focus gr gs ev
#8 s5 hard ref=p.3 | 반반이면 평균 *5만원* 남아요
calc c3 (15@gr − 5@gs) ÷ 2 = 5만원
set ev 5만원 c=blue at=3
#9 s6 | 안 사면 0원, 그래서 *사 둬요*
note n1 ev left "안 사면 0원"
pulse ev
#10 s7 | 이 평균을 *기댓값*이라 불러요
del n1
set ev cap="기댓값"
focus ev gr gs
END 내일을 몰라도 갈래마다 남는 돈을 세고 확률만큼 섞으면, 사 둘지 정할 수 있어요.
=== STUDY
QUIZ | kind=num | 같은 우산 장사에서 비 올 확률이 70%라면 평균 남는 돈은 몇 만원인가요? | ans=0.7*15+0.3*(-5) | tol=0.05 | unit=만원 | wrong=5:M-half50,10.5:M-noloss | ref=p.3 | why=0.7×15 + 0.3×(−5) = 10.5 − 1.5 = 9만원이에요
QUIZ | kind=num | 비 올 확률이 몇 %보다 높으면 우산을 사 두는 게 나을까요? | ans=5/(15+5)*100 | tol=0.5 | unit=% | wrong=50:M-half50 | ref=p.3 | why=15r − 5(1 − r) = 0을 풀면 r = 0.25, 즉 25%예요. 반반이라 보고 50%라 하면 확률을 쓰지 않은 거예요
QUIZ | kind=mcq | 기댓값 5만원의 뜻은? | 여러 번 하면 한 번에 평균 5만원 남는다 | 내일 꼭 5만원이 남는다 @M-sure | 5만원을 잃을 확률이다 @M-prob | ref=p.3 | why=내일은 15만원이 남거나 5만원을 잃어요. 5만원은 여러 날의 평균이에요
QUIZ | kind=recall | 기댓값으로 살지 말지 정하는 순서를 써 보세요 | rubric=갈래마다 남는 돈을 따로 계산한다;갈래의 확률을 곱해 더한다;안 살 때(0원)와 비교해 큰 쪽을 고른다 | ref=p.3
PROB P1 | 비 올 확률이 r일 때 우산을 살까? (기말형) | B=10;R=25;S=5;r=0.5 | ref=p.2-3
PSTEP P1 g_r = R - B | unit=만원 | why=비 오는 갈래: 판 돈에서 산 값을 빼요
PSTEP P1 g_s = S - B | unit=만원 | why=맑은 갈래도 똑같이 빼요. 음수면 손해예요 | mis=M-noloss
PSTEP P1 EV = r*g_r + (1-r)*g_s | unit=만원 | why=갈래마다 남는 돈에 그 갈래의 확률을 곱해 더해요 | mis=M-half50
PICK P1 buy = if(EV>0,0,1) | 사 둔다 | 사지 않는다 | why=안 사면 0원이라 평균이 0보다 크면 사 둬요
PVAR P1 r=0.3
EXPLAIN core=갈래마다 남는 돈을 따로 세고, 확률만큼 섞은 평균(기댓값)으로 고르면 모르는 내일도 따질 수 있어요
EXPLAIN legend=r:비 올 확률[-];B:사 두는 값[만원];R:비 올 때 판 돈[만원];S:맑을 때 판 돈[만원]
EXPLAIN derive=기댓값 = 비 올 확률 × 비 올 때 남는 돈 + 맑을 확률 × 맑을 때 남는 돈
EXPLAIN derive=반반이면 0.5 × 15 + 0.5 × (−5) = 5만원
EXPLAIN derive=본전이 되는 확률: 15r − 5(1 − r) = 0, 그래서 r = 0.25
EXPLAIN table=비 올 확률|10%|25%|50%|70% ;; 평균 남는 돈(만원)|-3|0|5|9
EXPLAIN example=비 올 확률 70%: 0.7 × 15 + 0.3 × (−5) = 10.5 − 1.5 = 9만원
EXPLAIN why=같은 장사를 여러 날 하면 비 온 날 15만원, 맑은 날 −5만원이 섞여서 하루 평균이 기댓값에 가까워져요
EXPLAIN trap=M-noloss
MIS M-noloss | p.2 | 손해 보는 갈래는 평균에서 뺀다 | 맑은 날의 −5만원도 일어나는 일이라 평균에 그대로 들어가요 | 모든 갈래를 확률만큼 섞기 | counter=70%일 때 손해 갈래를 빼면 10.5만원이지만 실제 평균은 9만원이에요
MIS M-half50 | p.3 | 모르는 일은 늘 반반이다 | 확률이 주어지면 그 확률로 섞어야 해요 | 갈래마다 주어진 확률을 곱해요
MIS M-prob | p.3 | 기댓값 5만원은 5만원을 잃을 확률이다 | 기댓값은 금액(만원)이고 확률은 0과 1 사이의 비율이에요 | 기댓값 = 갈래마다 확률 × 금액을 더한 평균 금액
MIS M-sure | p.3 | 기댓값만큼 꼭 남는다 | 한 번 하면 15만원이나 −5만원 중 하나가 나와요 | 기댓값은 여러 번 했을 때의 평균`;

export const tree: Kit = {
  kit: "tree",
  when: "cases or periods branching from one start (scenarios, decisions, binomial steps): a tree of circles, over TIME when it runs in time",
  arc: "worked",
  lay: "full",
  brief,
  script,
};
