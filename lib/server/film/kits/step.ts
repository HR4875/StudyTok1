// Gold exemplar, kit "step": a price that jumps at thresholds and applies to every unit bought (an all-unit discount).
// Off-domain twin of the all-unit quantity discount: PT sessions at 5 / 4.5 / 4만원 per session.
// Numbers (checked): 18×4.5=81, 20×4=80, 80÷4.5=17.78; 21 sessions all-unit 84, read as incremental 9·5+10·4.5+2·4=98.
// STUDY: 30×1.8÷2=27; 19×4.5=85.5.
import type { Kit } from "./types";

const brief = `SHORT 7 | 18번만 필요한데 20번 끊는 게 더 쌀까? | pic=step | arc=duel | lay=stack2 | covers=i20,i21,i22 | src=14-15 | idea=구간을 넘으면 산 회차 전부가 싸져서, 경계 바로 아래라면 경계까지 올려 사는 게 더 쌀 수 있다
ITEM i20 | p.14 | kind=table | w=1 | vital | PT 1회 값: 1~9회 5만원, 10~19회 4.5만원, 20회 이상 4만원. 바뀐 값은 산 회차 전부에 붙는다 | box=0.10,0.20,0.90,0.55
ITEM i21 | p.15 | kind=example | w=2 | vital | 18회가 필요할 때: 18회 81만원, 20회 80만원 | why=20회부터는 20회 전부가 4만원이 되어 낼 돈이 경계에서 뚝 떨어진다 | box=0.10,0.25,0.90,0.70
ITEM i22 | p.15 | kind=step | w=2 | vital | 후보는 필요한 만큼과 각 경계까지 올려 사는 것뿐, 둘을 계산해 싼 쪽 | why=경계보다 더 사면 늘 더 비싸다 | box=0.10,0.70,0.90,0.90
SYMBOL n=끊는 횟수[회]; c_{i}=구간 i의 1회 값[만원/회]; q_{i}=구간 i가 시작하는 횟수[회]
EX i21 | p.15 | need=18; c_1=4.5; c_2=4; q_2=20 | ans: 18회=81; 20회=80; 같아지는 횟수=17.8 | decision=18회 이상 필요하면 20회를 끊는다
MIS M-partial | p.14 | 싼 값은 경계를 넘은 회차에만 붙는다 | 이 표는 전 단위 할인이라 경계를 넘으면 산 회차 전부에 새 값이 붙어요 | 낼 돈 = 횟수 × 그 구간의 1회 값`;

const script = `TITLE 18번만 필요한데 20번 끊는 게 더 쌀까?
HOOK PT 18번 | 필요한데 | 20번이 | 더 싸다?
CARD 전 단위 할인 | 경계를 넘으면 | 전부 싸져요
GOAL 구간을 넘으면 산 회차 전부가 싸지므로, 경계 바로 아래라면 경계까지 올려 사는 게 더 쌀 수 있다.
PICTURE 위에는 횟수-1회 값 계단, 아래에는 같은 가로축의 횟수-낼 돈 그래프가 쌓이고, 아래 그래프는 경계에서 뚝 떨어지는 계단 톱날이 된다.
CAST pr=plot pay=plot
GRID pr / pay
GIVEN 5=1~9회의 1회 값(만원); 4.5=10~19회의 1회 값(만원); 4=20회 이상의 1회 값(만원); 10=둘째 구간이 시작하는 횟수(회); 20=셋째 구간이 시작하는 횟수(회); 18=내게 필요한 횟수(회)
TERM 전 단위 할인=정해진 수량을 넘으면 산 것 전부에 싼 값이 붙는 할인
PART 7/12 next=경계 위만 싸지는 할인이라면?
STEP 1 PT 값은 어떻게 정해져? => 1~9회 5만원, 10~19회 4.5만원, 20회 이상 4만원인 계단
STEP 2 20회를 넘으면 뭐가 싸져? => 21번째부터가 아니라 산 회차 전부가 4만원이 된다
STEP 3 18회가 필요하면 얼마? => 18×4.5=81만원
STEP 4 20회를 끊으면? => 20×4=80만원, 2회를 더 받고도 1만원 싸다
STEP 5 왜 더 사는데 싸져? => 경계를 넘는 순간 모든 회차 값이 내려가 낼 돈 그래프가 뚝 떨어진다
STEP 6 몇 회부터 그래? => 80만원으로 4.5만원짜리는 80÷4.5=17.8회: 18회 이상 필요하면 20회를 끊는다
STEP 7 이 할인의 이름은? => 전 단위 할인
#1 s1 ref=p.14 | 많이 끊을수록 *1회 값*이 싸져요
plot pr xr=0..30 yr=0..6 xt=0,10,20,30 yt=0,4,4.5,5 xl="끊는 횟수(회)" yl="1회 값(만원)" textbook
pstep pr c "0..9:5 10..19:4.5 20..:4" c=ink "1회 값"
#2 s2 ref=p.14 | 20회부터는 *산 회차 전부*가 4만원
pmark pr x=20 "20회" dash
#3 s3 | 나는 PT가 *18회* 필요해요
plot pay xr=0..30 yr=0..130 xt=0,10,18,20,30 yt=0,40,80,120 xl="끊는 횟수(회)" yl="낼 돈(만원)" textbook
pmark pay x=18 "필요 18회" dash
#4 s3 hard ref=p.15 | 18회면 18 × 4.5, *81만원*이에요
calc c1 18 × 4.5 = 81만원
pfn pay mid "4.5*x" range=10..20 c=blue "4.5만원씩"
dot a pay.mid px=18 label=y suf=만원 at=3
#5 s4 hard
ask 20회면 18회보다 낼 돈이? | 더 적어요 | 더 많아요 | 똑같아요 | why=20회부터는 모든 회차가 4만원이 돼요
#6 s4 hard ref=p.15 | 20회는 20 × 4, *80만원*뿐이에요
calc c2 20 × 4 = 80만원
pfn pay top "4*x" range=20..30 c=blue "4만원씩"
dot b pay.top px=20 label=y suf=만원 at=3
#7 s5 hard ref=p.15 | 새 값이 *20회 전부*에 붙어 뚝 떨어져요
pfn pay low "5*x" range=0..10 c=blue "5만원씩"
pulse b
#8 s6 hard ref=p.15 | 80만원이면 4.5만원짜리 *17.8회*
calc c3 80@b ÷ 4.5 = 17.8회
pmark pay y=80 "80만원" dash at=3
#9 s6 | 18회부터는 *20회*가 이득이에요
set a c=grey
pulse b
focus pay
#10 s7 | 전부 싸지는 이 할인이 *전 단위 할인*
note n1 pr right "전 단위"
focus pr pay
END 경계를 넘으면 산 회차 전부가 싸져서, 경계 바로 아래라면 경계까지 올려 사는 게 더 쌀 수 있어요.
=== STUDY
QUIZ | kind=mcq | 같은 표에서 21회를 끊으면 낼 돈은? | 84만원 | 98만원 @M-partial | 94.5만원 @M-bracket | ref=p.14 | why=21회는 셋째 구간이라 21회 전부가 4만원: 21×4 = 84만원이에요
QUIZ | kind=num | 1회 값이 1~29회 2만원, 30회 이상 1.8만원(전 단위)일 때, 필요한 만큼 사는 값과 30회로 올려 사는 값이 같아지는 횟수는? | ans=30*1.8/2 | tol=0.5 | unit=회 | wrong=30:M-thresh | ref=p.15 | why=30회의 값 54만원을 2만원으로 나누면 27회예요. 그보다 많이 필요하면 30회가 싸요
QUIZ | kind=recall | 경계 바로 아래에서 경계까지 올려 사는 게 쌀 수 있는 이유를 써 보세요 | rubric=경계를 넘으면 산 회차 전부의 값이 내려간다;그래서 낼 돈이 경계에서 뚝 떨어진다;필요한 만큼 산 값과 경계까지 산 값을 둘 다 계산해 비교한다 | ref=p.15
PROB P1 | 전 단위 할인: 필요한 횟수가 need일 때 몇 회를 끊을까? (기말형) | c_1=4.5;c_2=4;q_2=20;need=18 | ref=p.14-15
PSTEP P1 T_1 = need*c_1 | unit=만원 | why=18회는 둘째 구간이라 모든 회차가 4.5만원이에요
PICK P1 in_1 = if(need<q_2,0,1) | 둘째 구간 (10~19회) | 셋째 구간 (20회 이상) | why=18회는 10~19회라 지금은 한 회에 4.5만원이에요
PICK P1 up_2 = if(need<q_2,1,0) | 이미 셋째 구간 | 셋째 구간 아래: 20회로 올려 볼 수 있음 | why=18 < 20이라 20회까지 올려야 4만원을 받아요 | mis=M-thresh
PSTEP P1 T_2 = q_2*c_2 | unit=만원 | why=경계까지 올려 사면 20회 전부가 4만원이에요 | mis=M-partial
PICK P1 best = argmin(T_1,T_2) | 필요한 만큼 | 20회로 올려서 | why=80만원이 81만원보다 싸요
PVAR P1 need=19
EXPLAIN core=값이 바뀌는 경계를 넘으면 산 회차 전부가 싸져서, 경계 바로 아래라면 경계까지 올려 사는 게 더 쌀 수 있어요
EXPLAIN legend=n:끊는 횟수[회];c_{i}:구간 i의 1회 값[만원/회];q_{i}:구간 i가 시작하는 횟수[회]
EXPLAIN derive=낼 돈 = 횟수 × 그 횟수가 속한 구간의 1회 값. 구간이 바뀌면 모든 회차의 값이 바뀌어 그래프가 아래로 뚝 떨어져요
EXPLAIN derive=경계까지 올려 산 값 q_2·c_2 = 20×4 = 80과 필요한 만큼 산 값 n·c_1이 같아지는 n = 80 ÷ 4.5 = 17.8회
EXPLAIN derive=그래서 후보는 '필요한 만큼'과 '위 구간의 경계까지 올려서'뿐이에요. 경계보다 더 사면 늘 더 비싸요
EXPLAIN table=필요 횟수|15|17|18|19 ;; 필요한 만큼(만원)|67.5|76.5|81|85.5 ;; 20회로(만원)|80|80|80|80 ;; 고를 것|그만큼|그만큼|20회|20회
EXPLAIN example=18회가 필요하면 18×4.5 = 81만원, 20×4 = 80만원. 2회를 더 받고도 1만원 싸요
EXPLAIN why=4만원은 21번째부터가 아니라 1번째 회차부터 붙어요. 18회에서 0.5만원씩 아끼는 9만원이 2회를 더 사는 8만원보다 커요
EXPLAIN trap=M-partial
EXPLAIN trap=M-thresh
MIS M-partial | p.14 | 싼 값은 경계를 넘은 회차에만 붙는다 | 이 표는 전 단위 할인이라 경계를 넘으면 산 회차 전부에 새 값이 붙어요 | 낼 돈 = 횟수 × 그 구간의 1회 값 | counter=21회는 9×5 + 10×4.5 + 2×4 = 98만원이 아니라 21×4 = 84만원이에요
MIS M-bracket | p.14 | 21회에는 둘째 구간의 1회 값이 붙는다 | 20회부터가 셋째 구간이라 21×4.5 = 94.5만원이 아니라 21×4 = 84만원이에요 | 횟수가 어느 구간에 드는지 경계부터 확인
MIS M-thresh | p.15 | 경계 아래면 무조건 필요한 만큼만 산다 | 올려 산 값이 더 쌀 수 있어 두 값을 직접 계산해야 해요 | 필요한 만큼과 경계까지 올려서, 둘 다 계산해 비교 | counter=18회가 필요할 때 20회가 1만원 싸요`;

export const step: Kit = {
  kit: "step",
  when: "a price or rate that jumps at thresholds (quantity discounts, tax brackets, tariffs): pstep, and the total as pieces with range=",
  arc: "duel",
  lay: "stack2",
  brief,
  script,
};
