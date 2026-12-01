// Gold exemplar, kit "saw": stock that is delivered in lots and used up at a steady rate (cycle inventory).
// A 2D textbook sawtooth, the Q/2 average line with its reason, holding cost on the average, and a smaller lot for contrast.
// Numbers (checked): Q=300, D=200/월 → T=1.5달, Q/2=150, 150×4=600만원; Q=100 → 50, 50×4=200만원.
// Units: the plot runs in months, so psaw's D=200 is the rate per month (the engine's D is "per x unit"); the SYMBOL/legend D is yearly (2,400),
// and the EOQ question and the PROB use the yearly D; the one monthly question names its rate in words ("한 달에 200자루"). The GIVEN line says so (M-monthD).
// STUDY: EOQ √(2·2400·75/4)=√90000=300; Q/(2D)=300/400=0.75달; TC(300)=8·75+150·4=1200, TC(100)=24·75+50·4=2000, TC(600)=4·75+300·4=1500.
import type { Kit } from "./types";

const brief = `SHORT 2 | 창고엔 평균 몇 자루가 있을까? | pic=saw | arc=picture | lay=full | fig=p.3 | covers=i3,i4,i5 | src=3-4 | idea=곧게 줄어드는 재고의 평균은 한 번 주문량의 절반이고, 보관비는 그 평균에 붙는다
ITEM i3 | p.3 | kind=figure | w=1.5 | vital | 재고 그림: 300자루에서 곧게 0까지 내려갔다가 수직으로 다시 300자루, 톱니 세 개, 아래는 옅게 칠함 | box=0.08,0.18,0.92,0.86
ITEM i4 | p.4 | kind=formula | w=2 | vital | 주기재고 = Q/2 | why=수요가 일정해 재고가 Q에서 0까지 곧게 줄어서, 평균은 처음과 끝의 한가운데 | box=0.10,0.25,0.90,0.45
ITEM i5 | p.4 | kind=formula | w=2 | vital | 1년 보관비 = (Q/2)·H | why=창고 자리와 보험료는 그날그날 있는 재고에 붙어서, 1년으로 보면 평균 재고에 붙는다 | box=0.10,0.50,0.90,0.70
FIG p.3 | kind=saw | axes=시간 / 재고 | lines=inventory:saw | min=-
SYMBOL Q=한 번 주문량[자루/회]; D=수요[자루/년]; S=1회 주문비[만원/회]; H=1자루 1년 보관비[만원/자루·년]
FORMULA i4 | Q/2 | 1 재고는 Q에서 0까지 곧게 준다 | 2 곧은 선의 평균은 두 끝의 한가운데 | 3 그래서 Q/2
EX i6 | p.5 | Q=300; D=2400; H=4 | ans: 주기재고=150; 보관비=600; 머무는 시간=0.75달 | decision=창고에 평균 150자루 자리를 잡는다
MIS M-half | p.4 | 주기재고는 한 번 주문량 Q다 | 재고가 Q인 순간은 들어온 직후뿐이고 곧게 0까지 줄어요 | 주기재고 = Q/2`;

const script = `TITLE 창고엔 평균 몇 자루가 있을까?
HOOK 300자루 | 들여오면 | 평균은 | 몇 자루?
CARD 주기재고 | 평균 재고는 | 주문량의 절반
GOAL 재고는 한 번 주문량에서 0까지 곧게 줄어서, 창고엔 평균 그 절반(Q/2)이 있고 보관비도 그 절반에 붙는다.
PICTURE 시간-재고 교과서 그래프에 300자루 톱니가 되풀이되고, 평균 Q/2 선과 보관비가 붙은 뒤, 100자루씩 들이는 낮은 톱니가 겹쳐진다.
CAST p=plot q=node avg=node h=node hc=node
GRID p / q avg / h hc
GIVEN 300=한 번에 들이는 생두(자루); 200=한 달에 쓰는 생두(자루, 1년 수요 D=2,400의 12분의 1); 2400=1년에 쓰는 생두 D(자루); 4=1자루를 1년 보관하는 돈(만원); 100=새로 따져 보는 한 번 주문량(자루)
TERM 주기재고=한 번에 몰아 들여서 생기는 평균 재고, Q/2
PART 2/8 next=주문을 줄이면 무엇이 늘어날까?
STEP 1 300자루를 한 번에 들이면 창고는 어떻게 변해? => 300자루에서 시작해 매달 200자루씩 곧게 줄어 1.5달 뒤 0이 된다
STEP 2 다 떨어지면? => 그날 다시 300자루가 와서 톱니가 되풀이된다
STEP 3 그래서 창고엔 평균 몇 자루? => 곧게 줄어드니 평균은 300과 0의 한가운데, 300÷2=150자루
STEP 4 평균 재고가 왜 중요해? => 보관비는 그날그날 있는 재고에 붙어서 1년으로 보면 평균 150자루에 붙는다: 150×4=600만원
STEP 5 그럼 조금씩 자주 들이면? => 100자루씩이면 톱니가 낮아져 평균 100÷2=50자루
STEP 6 보관비는? => 50×4=200만원으로 줄지만 주문은 그만큼 잦아진다
STEP 7 이 평균의 이름은? => 주기재고 = Q/2
#1 s1 ref=p.3 | 생두를 한 번에 *300자루* 들여요
plot p xr=0..4.5 yr=0..400 xt=0,1.5,3,4.5 yt=0,150,300 xl="시간(달)" yl="창고 생두(자루)" textbook
node q 300자루 c=Q cap="한 번 주문량"
#2 s1 ref=p.3 | 매달 *200자루*씩 곧게 줄어요
psaw p inv Q=300 D=200 n=1 c=Q "재고"
#3 s2 ref=p.3 | 바닥나는 날 300자루가 *또* 와요
psaw p inv Q=300 D=200 n=3 c=Q "재고"
parea p inv to=0 c=pale
#4 s3 hard
ask 창고엔 평균 몇 자루 있을까요? | 150자루 | 300자루 | 200자루 | why=곧게 줄면 평균은 처음과 끝의 한가운데예요
#5 s3 hard ref=p.4 | 곧게 줄어서 평균은 *한가운데*예요
calc c1 300@q ÷ 2 = 150자루
pmark p y=150 "평균 Q/2" dash at=3
node avg 150자루 c=Q cap="평균 재고" at=3
#6 s4 hard ref=p.4 | 보관비는 *평균 150자루*에 붙어요
node h 4만원 cap="1자루 1년"
calc c2 150@avg × 4@h = 600만원
node hc 600만원 c=H cap="1년 보관비" at=3
#7 s5 | 100자루씩 *자주* 들이면 어떨까요?
set q 100자루
psaw p inv Q=300 D=200 n=3 c=grey "300자루씩"
psaw p small Q=100 D=200 n=9 c=Q "100자루씩"
#8 s5 hard ref=p.4 | 평균 재고가 *50자루*로 줄어요
calc c3 100@q ÷ 2 = 50자루
pmark p y=50 "새 평균" dash at=3
set avg 50자루 at=3
#9 s6 hard ref=p.4 | 보관비도 *200만원*으로 줄어요
calc c4 50@avg × 4@h = 200만원
set hc 200만원 at=3
note n1 q right "주문 잦음" at=3
#10 s7 | 이 평균 재고가 *주기재고* Q/2예요
del n1
set avg cap="주기재고"
pulse avg
focus p avg
END 한 번에 Q씩 들이면 창고엔 평균 Q/2가 있어서, 주문량을 줄이면 평균 재고와 보관비가 같이 줄어요.
=== STUDY
QUIZ | kind=mcq | 300자루씩 들일 때 주기재고가 150자루인 이유는? | 곧게 줄어 평균이 절반이라서 | 들일 때마다 300자루가 쌓여서 @M-half | 일부러 반을 남겨 둬서 @M-safety | ref=p.4 | why=300에서 0까지 일정하게 줄어서 평균은 한가운데인 150자루예요
QUIZ | kind=num | 한 달에 200자루를 쓰고 300자루씩 들이면, 한 자루가 창고에 머무는 평균 시간은 몇 달인가요? | ans=300/(2*200) | tol=0.05 | unit=월 | unitKind=time | wrong=1.5:M-half | ref=p.4 | why=첫 자루는 바로 나가고 마지막 자루는 1.5달 뒤에 나가서 평균은 그 절반인 0.75달이에요
QUIZ | kind=num | 1년 수요 2,400자루, 1회 주문비 75만원, 1자루 1년 보관비 4만원일 때 EOQ는 몇 자루인가요? | ans=sqrt(2*2400*75/4) | tol=1 | unit=자루 | wrong=212:M-no2,87:M-monthD | ref=p.6 | why=√(2×2,400×75÷4) = √90,000 = 300자루예요. 한 달 수요 200을 넣으면 87자루가 나와 틀려요
QUIZ | kind=recall | 한 번 주문량을 줄이면 무엇이 줄고 무엇이 느는지 두 문장으로 써 보세요 | rubric=평균 재고 Q/2가 줄어 보관비가 준다;1년 주문 횟수 D/Q가 늘어 주문비가 는다;그래서 두 비용의 합이 가장 작은 Q를 찾는다 | ref=p.6
PROB P1 | 1년 비용 비교: 300자루씩 vs 100자루씩 (기말형) | D=2400;S=75;H=4;Q_a=300;Q_b=100 | ref=p.5-6
PSTEP P1 n_a = D/Q_a | unit=회 | why=1년 수요를 한 번 주문량으로 나누면 1년 주문 횟수예요
PSTEP P1 TC_a = n_a*S + Q_a/2*H | unit=만원 | why=주문비는 횟수×1회 비용, 보관비는 평균 재고 Q/2×H예요 | mis=M-half
PSTEP P1 TC_b = D/Q_b*S + Q_b/2*H | unit=만원 | why=같은 방법으로 100자루씩일 때를 계산해요
PICK P1 best = argmin(TC_a,TC_b) | 300자루씩 | 100자루씩 | why=1,200만원이 2,000만원보다 싸요. 자주 들이면 보관비는 400만원 줄지만 주문비가 1,200만원 늘어요
PVAR P1 D=3000;S=60
EXPLAIN core=재고가 한 번 주문량 Q에서 0까지 곧게 줄면, 평균은 그 한가운데인 Q/2예요
EXPLAIN legend=Q:한 번 주문량[자루/회];D:1년 수요[자루/년];S:1회 주문비[만원/회];H:1자루 1년 보관비[만원/자루·년]
EXPLAIN derive=톱니 하나는 높이 Q, 밑변 T인 삼각형이에요. 넓이 ½·Q·T를 T로 나누면 평균 높이 Q/2
EXPLAIN derive=보관비는 평균 재고에 붙어요: 1년 보관비 = Q/2 × H
EXPLAIN derive=주문비는 횟수 × 1회 비용이에요: D/Q × S. Q를 줄이면 보관비는 줄고 주문비는 늘어요
EXPLAIN table=Q(자루)|100|300|600 ;; 주문비(만원)|1800|600|300 ;; 보관비(만원)|200|600|1200 ;; 합계(만원)|2000|1200|1500
EXPLAIN example=D=2,400, S=75만원, H=4만원이면 EOQ = √(2×2,400×75÷4) = √90,000 = 300자루. 주기재고 150자루, 1년에 8번 주문해요
EXPLAIN why=먼저 들어온 자루는 바로 나가고 마지막 자루는 1.5달 뒤에 나가서, 평균 머무는 시간은 그 절반인 0.75달(Q/2D)이에요
EXPLAIN trap=M-half
EXPLAIN trap=M-no2
MIS M-half | p.4 | 주기재고는 한 번 주문량 Q다 | 재고가 Q인 순간은 들어온 직후뿐이고 곧게 0까지 줄어요 | 주기재고 = Q/2 | counter=300자루씩이면 들인 지 0.75달째엔 150자루뿐이에요
MIS M-safety | p.4 | 평균 재고는 일부러 남겨 둔 여유분이다 | 이 모형엔 여유분이 없고, 0이 되는 날 새 자루가 와요 | 평균 재고는 몰아서 주문해서 생긴다
MIS M-no2 | p.6 | EOQ = √(DS/H) | 보관비가 Q가 아니라 평균 재고 Q/2에 붙어서 2가 생겨요 | EOQ = √(2DS/H) | counter=√(2,400×75÷4) = 212자루는 2를 빠뜨린 값이에요
MIS M-monthD | p.6 | 한 달 수요를 그대로 넣는다 | H가 1년 단위라 D도 1년 수요여야 해요 | 단위를 1년으로 맞춘 뒤 대입`;

export const saw: Kit = {
  kit: "saw",
  when: "stock that arrives in lots and is used up steadily (inventory level, a balance drawn down): never bars",
  arc: "picture",
  lay: "full",
  brief,
  script,
};
