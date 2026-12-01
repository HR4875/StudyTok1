// Gold exemplar, kit "eq": a formula reached by reasoning first, then named, substituted step by step, and used again.
// Off-domain: the break-even quantity of a café. Q_BE = F/(p − v).
// Numbers (checked): 5000−2000=3000, 6000000/3000=2000; p=6000 → 4000, 6000000/4000=1500; 1200잔 at p only: loss 2,400,000.
// STUDY: 4500000/3000=1500 (wrong 1125 = ÷4000, 4500 = ÷1000); (6000000+1500000)/3000=2500.
import type { Kit } from "./types";

const brief = `SHORT 3 | 커피를 몇 잔 팔아야 본전일까? | pic=eq | arc=derive | lay=split-eq | open=p.6 | covers=i8,i9,i10 | src=5-6 | idea=한 잔이 남기는 돈(판매가−재료비)으로 고정비를 나누면 본전까지 팔아야 할 잔 수가 나온다
ITEM i8 | p.5 | kind=def | w=1.5 | vital | 공헌이익 = 판매가 − 변동비 | why=한 잔을 팔면 그 잔의 재료비를 빼고 남은 돈만 고정비를 메울 수 있다 | box=0.10,0.20,0.90,0.45
ITEM i9 | p.6 | kind=formula | w=2 | vital | Q_BE = F/(p − v) | why=고정비를 한 잔이 남기는 돈으로 나누면 고정비를 다 메우는 잔 수 | box=0.15,0.25,0.85,0.45
ITEM i10 | p.6 | kind=example | w=2 | vital | F=6,000,000원, p=5,000원, v=2,000원 → 2,000잔 | why=한 잔이 3,000원을 남겨서 | box=0.10,0.55,0.90,0.85
SYMBOL Q_BE=손익분기 판매량[잔/월]; F=고정비[원/월]; p=판매가[원/잔]; v=변동비[원/잔]
FORMULA i9 | Q_BE=F/(p-v) | 1 한 잔이 남기는 돈=p−v | 2 Q잔 팔면 이익=(p−v)·Q−F | 3 이익이 0이 되는 Q를 풀면 F/(p−v)
EX i10 | p.6 | F=6000000; p=5000; v=2000 | ans: 공헌이익=3000; Q_BE=2000 | decision=한 달 2,000잔보다 많이 팔아야 이익이 남는다
MIS M-price | p.6 | 고정비를 판매가로 나눈다 | 판 돈 중 재료비는 그 잔에 다시 나가서 고정비를 메우지 못해요 | 고정비 ÷ (판매가 − 변동비)`;

const script = `TITLE 커피를 몇 잔 팔아야 본전일까?
HOOK 한 달에 | 몇 잔 팔아야 | 본전일까?
CARD 손익분기점 | 고정비 ÷ | 한 잔이 남긴 돈
GOAL 한 잔이 남기는 돈(판매가−재료비)으로 고정비를 나누면, 본전까지 팔아야 할 잔 수가 나온다.
PICTURE 위에는 고정비·판매가·재료비 동그라미, 가운데 한 잔이 남기는 돈, 아래에는 손익분기 식이 나타나 숫자가 들어가고 답으로 바뀐다.
OPEN p.6 to=f
CAST f=node pr=node vc=node cm=node e=eq
GRID f pr vc / cm / e
GIVEN 6000000=한 달 고정비(원); 5000=한 잔 판매가(원); 2000=한 잔 재료비(원); 6000=올려 보는 판매가(원)
TERM 손익분기점=이익도 손해도 없는 판매량; 공헌이익=한 잔이 고정비를 메우는 데 보태는 돈
PART 3/6 next=목표 이익까지는 몇 잔?
STEP 1 카페를 열면 매달 무조건 나가는 돈은? => 고정비 6,000,000원
STEP 2 한 잔 팔면 얼마가 남아? => 5,000원에 팔고 재료비 2,000원이 나가 5000−2000=3,000원이 남는다
STEP 3 그래서 몇 잔 팔아야 본전? => 남는 3,000원씩 모아 고정비를 채운다: 고정비 ÷ 한 잔이 남긴 돈
STEP 4 식의 분모는 뭐야? => 판매가가 아니라 한 잔이 남긴 돈 p−v
STEP 5 숫자를 넣으면? => 6,000,000÷3,000=2,000잔
STEP 6 값을 올리면? => 6,000원이면 6000−2000=4,000원이 남아 본전은 1,500잔
STEP 7 이 잔 수의 이름은? => 손익분기점
#1 s1 ref=p.5 | 카페 한 달 고정비는 *6,000,000원*
node f 6,000,000원 cap="한 달 고정비"
#2 s2 ref=p.5 | 한 잔 5,000원, 재료비는 *2,000원*
node pr 5,000원 cap="판매가"
node vc 2,000원 c=grey cap="재료비"
#3 s2 hard ref=p.5 | 한 잔을 팔면 *3,000원*이 남아요
calc c1 5000@pr − 2000@vc = 3,000원
node cm 3,000원 c=blue cap="한 잔이 남김" at=3
#4 s3 hard
ask 몇 잔 팔아야 본전일까요? | 2,000잔 | 1,200잔 | 3,000잔 | why=남는 3,000원씩 모아 고정비를 채워야 해요
#5 s3 hard ref=p.6 | 3,000원씩 모아 *고정비*를 채워요
eq e "Q_BE = F/(p - v)" link="F:f,p:pr,v:vc"
focus f cm e
#6 s4 ref=p.6 | 분모는 판매가가 아니라 *남긴 돈*이에요
set e hi=v
focus e cm vc
#7 s5 hard ref=p.6 | 숫자를 넣으면 *2,000잔*이에요
set e sub="F=6000000,p=5000,v=2000"
set e step="6000000/3000" why="괄호부터" at=2
set e step="2000" res=2000 at=4
#8 s6 hard ref=p.6 | 값을 6,000원으로 올리면 *4,000원* 남아요
set pr 6,000원
calc c2 6000@pr − 2000@vc = 4,000원
set cm 4,000원 at=3
#9 s6 hard ref=p.6 | 본전은 *1,500잔*으로 줄어요
set e sub="F=6000000,p=6000,v=2000"
set e step="6000000/4000" at=1.5
set e step="1500" res=1500 at=3
#10 s7 | 이 잔 수가 *손익분기점*이에요
note n1 e right "손익분기점"
pulse e
END 고정비를 한 잔이 남기는 돈으로 나누면 본전 잔 수가 나오고, 그보다 많이 팔면 한 잔마다 그만큼 이익이에요.
=== STUDY
QUIZ | kind=num | 고정비 4,500,000원, 판매가 4,000원, 재료비 1,000원이면 손익분기 판매량은 몇 잔인가요? | ans=4500000/(4000-1000) | tol=1 | unit=잔 | wrong=1125:M-price,4500:M-var | ref=p.6 | why=한 잔이 3,000원을 남겨서 4,500,000 ÷ 3,000 = 1,500잔이에요. 판매가로 나누면 1,125잔, 재료비로 나누면 4,500잔이 나와 틀려요
QUIZ | kind=mcq | 재료비 v가 오르면 손익분기점은? | 늘어요 | 줄어요 @M-sign | 그대로예요 @M-fixed | ref=p.6 | why=한 잔이 남기는 p − v가 줄어서 고정비를 채우려면 더 많이 팔아야 해요
QUIZ | kind=recall | 손익분기 식에서 판매가가 아니라 p − v로 나누는 이유를 써 보세요 | rubric=판 돈 중 재료비 v는 그 잔에 다시 나간다;남는 p − v만 고정비를 메운다;그래서 고정비 ÷ (p − v)잔을 팔아야 본전 | ref=p.6
PROB P1 | 목표 이익까지 몇 잔? (기말형) | F=6000000;p=5000;v=2000;T=1500000 | ref=p.6
PSTEP P1 cm = p - v | unit=원 | why=한 잔이 고정비와 이익에 보태는 돈이에요
PSTEP P1 Q_BE = F/cm | unit=잔 | why=고정비만 채우는 잔 수예요 | mis=M-price
PSTEP P1 Q_T = (F + T)/cm | unit=잔 | why=목표 이익도 고정비처럼 한 잔이 남긴 돈으로 채워야 해요
PVAR P1 F=4500000;T=900000
EXPLAIN core=고정비를 한 잔이 남기는 돈(판매가 − 재료비)으로 나누면, 본전까지 팔아야 할 잔 수예요
EXPLAIN legend=Q_BE:손익분기 판매량[잔/월];F:고정비[원/월];p:판매가[원/잔];v:변동비[원/잔]
EXPLAIN derive=Q잔을 팔면 이익 = (p − v)·Q − F
EXPLAIN derive=이익이 0이 되는 Q: (p − v)·Q = F, 그래서 Q_BE = F/(p − v)
EXPLAIN derive=6,000,000 ÷ (5,000 − 2,000) = 6,000,000 ÷ 3,000 = 2,000잔
EXPLAIN table=판매량(잔)|1000|2000|3000 ;; 이익(원)|-3000000|0|3000000
EXPLAIN example=값을 6,000원으로 올리면 한 잔이 4,000원을 남겨서 6,000,000 ÷ 4,000 = 1,500잔이면 본전이에요
EXPLAIN why=판 돈 5,000원 중 2,000원은 그 잔의 재료비로 다시 나가서, 고정비를 메우는 건 남는 3,000원뿐이에요
EXPLAIN trap=M-price
MIS M-price | p.6 | 고정비를 판매가로 나눈다 | 판 돈 중 재료비는 그 잔에 다시 나가서 고정비를 메우지 못해요 | 고정비 ÷ (판매가 − 변동비) | counter=6,000,000 ÷ 5,000 = 1,200잔만 팔면 재료비 2,400,000원이 비어 그만큼 손해예요
MIS M-var | p.6 | 고정비를 재료비로 나눈다 | 재료비는 나가는 돈이지 고정비를 메우는 돈이 아니에요 | 나누는 건 한 잔이 남기는 p − v
MIS M-fixed | p.6 | 재료비는 고정비가 아니라서 손익분기점은 그대로예요 | 재료비 v는 한 잔이 남기는 p − v를 바꿔서 그대로일 수 없어요 | v가 오르면 p − v가 줄고 Q_BE는 늘어요
MIS M-sign | p.6 | 재료비가 오르면 손익분기점이 내려간다 | 재료비가 오르면 한 잔이 남기는 돈이 줄어요 | v가 오르면 p − v가 줄고 Q_BE는 늘어요`;

export const eq: Kit = {
  kit: "eq",
  when: "a formula, a derivation or a substitution (may share the stage with a plot): reason first, then the eq object",
  arc: "derive",
  lay: "split-eq",
  brief,
  script,
};
