// Gold exemplar, kit "curve": a cost that depends on one decision variable and has a best point (a U-shaped total).
// Off-domain twin of the EOQ cost curve: when to replace a taxi. TC(n) = 4500/n + 180n (만원/년).
// Numbers (checked): TC(2)=2250+360=2610, TC(4)=1125+720=1845, TC(5)=900+900=1800 (min, √(4500/180)=5), TC(6)=750+1080=1830,
// TC(3)=1500+540=2040, TC(7)=642.9+1260=1902.9. Robustness: 4년 +2.5%, 6년 +1.7%.
import type { Kit } from "./types";

const brief = `SHORT 5 | 택시는 몇 년 타고 바꿔야 쌀까? | pic=curve | arc=worked | lay=full | fig=p.9 | open=p.9 | covers=i11,i12,i13 | src=8-10 | idea=1년 몫 차값은 줄고 정비비는 늘어서, 둘의 합이 가장 낮은 햇수에 바꾼다
ITEM i11 | p.8 | kind=formula | w=2 | vital | 1년 비용 = A/n + b·n | why=차값 A는 탄 햇수 n으로 나뉘고, 오래 탈수록 1년 평균 정비비가 b씩 는다 | box=0.08,0.30,0.92,0.52
ITEM i12 | p.9 | kind=figure | w=1.5 | vital | 햇수-1년 비용 그래프: 차값 몫 곡선↓, 정비비 직선↑, 연료비 수평, 합계 U자 | box=0.05,0.12,0.95,0.92
ITEM i13 | p.10 | kind=mechanism | w=1.5 | vital | 바닥 근처에선 1년쯤 어긋나도 비용이 거의 같다 | why=바닥에선 곡선이 평평해서 | box=0.10,0.20,0.90,0.60
FIG p.9 | kind=curve | axes=햇수 / 1년 비용 | lines=capital:hyperbola;maint:linear;fuel:flat;total:U | min=argmin(total)
SYMBOL n=바꾸기까지 타는 햇수[년]; A=차값[만원]; b=1년 더 탈 때 느는 1년 평균 정비비[만원/년]; F=1년 연료비[만원/년]
FORMULA i11 | TC=A/n+b*n | 1 차값 몫=A/n | 2 정비비=b·n | 3 1년 더 타면 차값 몫은 약 A/n² 줄고 정비비는 b 는다: 둘이 같아지는 n에서 멈춘다 | 4 n=√(A/b)
EX i14 | p.10 | A=4500; b=180; F=6000 | ans: n*=5; 1년 비용=1800; 4년=1845; 6년=1830 | decision=5년 타고 바꾼다 (4~6년이면 2.5% 이내)
MIS M-cross | p.9 | 두 선이 만나는 곳이 언제나 최소다 | 최소는 합의 기울기가 0인 곳이고, A/n + bn 모양에서만 만나는 점과 겹쳐요 | 1년 더 탈 때 줄어드는 몫과 느는 몫을 비교`;

const script = `TITLE 택시는 몇 년 타고 바꿔야 쌀까?
HOOK 새 택시 | 몇 년 타고 | 바꿔야 | 쌀까?
CARD 교체 주기 | 두 비용의 합이 | 가장 낮은 해
GOAL 1년 몫 차값은 줄고 정비비는 늘어서, 둘의 합이 가장 낮은 5년에 바꾸는 게 가장 싸다.
PICTURE 햇수-1년 비용 교과서 그래프에 차값 몫 곡선과 정비비 직선이 그려지고, 둘을 더한 U자 위를 점이 내려가 바닥 5년을 찾는다. 연료비는 축을 끊고 위에 평평하게.
OPEN p.9 to=p
CAST car=node p=plot
GRID car / p
GIVEN 4500=새 택시 값(만원); 180=1년 더 탈 때마다 느는 1년 평균 정비비(만원); 2=먼저 따져 보는 햇수(년); 6000=1년 연료비(만원)
TERM 교체 주기=차를 바꾸기까지 타는 햇수
PART 5/9 next=차값이 오르면 교체 주기는?
STEP 1 새 택시를 몇 년 타고 바꿔야 할까? => 4,500만원짜리 택시와 햇수-1년 비용 그래프
STEP 2 오래 타면 뭐가 좋아? => 차값이 여러 해로 나뉘어 1년 몫이 준다: 2년이면 4500÷2=2250만원
STEP 3 그런데 오래 타면? => 늙은 차는 정비비가 늘어 1년 평균 정비비가 햇수마다 180만원씩 오른다
STEP 4 그래서 둘을 합치면? => 줄어드는 곡선과 느는 직선의 합은 U자
STEP 5 왜 처음엔 내려가? => 2년에서 1년 더 타면 차값 몫은 750만원 줄고 정비비는 180만원만 는다
STEP 6 바닥은 어디? => 5년, 1년 1,800만원
STEP 7 꼭 5년이어야 해? => 바닥이 평평해서 6년도 1,830만원으로 거의 같다
STEP 8 연료비는? => 몇 년을 타든 6,000만원이라 바닥의 자리를 못 바꾼다
#1 s1 ref=p.8 | 4,500만원 택시, *몇 년* 타고 바꿀까요?
node car 4500만원 cap="새 택시 값"
plot p xr=0..10 yr=0..3000 xt=0,2,4,5,6,8,10 yt=0,900,1800,2700 xl="바꾸기까지 탄 햇수(년)" yl="1년 비용(만원)" textbook
#2 s2 ref=p.8 | 오래 탈수록 1년 몫 차값은 *줄어요*
pfn p cap "4500/x" c=S "차값 몫"
#3 s2 hard ref=p.8 | 2년만 타면 1년에 *2,250만원*씩이에요
calc c1 4500@car ÷ 2 = 2250만원
dot d p.cap px=2 label=y suf=만원 at=3
#4 s3 ref=p.8 | 대신 늙은 차는 *정비비*가 늘어요
del d
pfn p mt "180*x" c=H "정비비"
#5 s4 hard
ask 1년 비용이 가장 적은 때는? | 중간 어딘가 | 1년 만에 | 오래 탈수록 | why=하나는 줄고 하나는 늘어서 합은 중간에서 낮아요
#6 s4 hard ref=p.9 | 둘을 더하면 *U자*가 돼요
psum p tc cap+mt c=ink w=3 "합계"
ptrace p tc dur=2.4
#7 s5 hard ref=p.9 | 1년 더 타면 차값 몫이 *더 많이* 줄어요
dot e p.tc px=2 label=y suf=만원
ptan p tc x=2
#8 s6 hard ref=p.10 | 5년이 바닥, 1년 *1,800만원*이에요
set e px=5
pmin p tc "5년"
#9 s7 ref=p.10 | 바닥은 *평평*해서 1년 늦어도 비슷해요
set e px=6
#10 s8 ref=p.9 | 연료비는 몇 년이든 같아 *답을 안 바꿔요*
pflat p fu 6000 "연료비 6,000만원" ybreak
END 1년 몫 차값은 줄고 정비비는 늘어서, 둘의 합이 가장 낮은 5년에 바꾸는 게 가장 싸요.
=== STUDY
QUIZ | kind=num | 차값 3,600만원, 1년 더 탈 때마다 1년 평균 정비비가 100만원씩 늘면 몇 년 타고 바꿔야 가장 쌀까요? | ans=sqrt(3600/100) | tol=0.5 | unit=년 | unitKind=time | wrong=36:M-nosqrt | ref=p.10 | why=1년 비용 3,600/n + 100n은 √(3,600÷100) = 6년에서 가장 낮아요. √를 빼먹으면 36년이 나와요
QUIZ | kind=mcq | 합계의 바닥을 찾는 바른 생각은? | 1년 더 탈 때 줄어드는 몫과 느는 몫이 같아지는 곳 | 두 선이 만나는 곳은 언제나 바닥 @M-cross | 가장 짧게 탈수록 싸다 @M-short | ref=p.9 | why=줄어드는 몫이 더 크면 더 타고, 느는 몫이 더 크면 멈춰요. 만나는 점과 겹치는 건 이 모양일 때뿐이에요
QUIZ | kind=recall | 5년이 바닥인데 4년이나 6년에 바꿔도 괜찮은 이유를 써 보세요 | rubric=바닥 근처에선 곡선이 평평하다;4년 1,845만원, 6년 1,830만원으로 2.5%와 1.7%만 더 든다;그래서 편한 햇수를 골라도 손해가 작다 | ref=p.10
PROB P1 | 택시 교체 주기 (기말형) | A=4500;b=180 | ref=p.8-10
PSTEP P1 n_s = sqrt(A/b) | unit=년 | why=1년 더 탈 때 줄어드는 차값 몫 A/n²과 느는 정비비 b가 같아지는 햇수예요 | mis=M-nosqrt
PSTEP P1 TC_s = A/n_s + b*n_s | unit=만원 | why=바닥에서의 1년 비용이에요
PSTEP P1 TC_4 = A/4 + b*4 | unit=만원 | why=1년 일찍 바꾸면 드는 1년 비용이에요
PSTEP P1 gap = (TC_4 - TC_s)/TC_s*100 | unit=% | tol=0.05 | why=바닥이 평평해서 1년 어긋나도 몇 %뿐이에요
PVAR P1 A=3600;b=100
EXPLAIN core=1년 몫 차값은 줄고 정비비는 늘어서, 1년 더 탈 때 아끼는 돈과 더 드는 돈이 같아지는 햇수가 가장 싸요
EXPLAIN legend=n:바꾸기까지 타는 햇수[년];A:차값[만원];b:1년 더 탈 때 느는 1년 평균 정비비[만원/년];F:1년 연료비[만원/년]
EXPLAIN derive=1년 비용 = 차값 몫 A/n + 정비비 b·n (+ 연료비 F는 n과 상관없이 같아요)
EXPLAIN derive=n년에서 1년 더 타면 차값 몫은 약 A/n² 줄고 정비비는 b 늘어요. 2년이면 750만원 줄고 180만원 늘어 더 타는 게 이득
EXPLAIN derive=A/n² = b가 되는 곳에서 멈추면 n = √(A/b) = √(4,500÷180) = √25 = 5년
EXPLAIN derive=다른 길: A/n + bn ≥ 2√(Ab) = 2√(4,500×180) = 1,800이고, 등호는 A/n = bn일 때예요
EXPLAIN table=햇수|2|3|4|5|6|7 ;; 1년 비용(만원)|2610|2040|1845|1800|1830|1903
EXPLAIN example=A=4,500, b=180: 5년이면 900 + 900 = 1,800만원. 4년이면 1,125 + 720 = 1,845만원으로 2.5% 더 들어요
EXPLAIN why=바닥에선 곡선의 기울기가 0이라, 조금 옮겨도 비용이 거의 그대로예요
EXPLAIN why=두 비용이 바닥에서 900만원씩 같은 건 A/n + bn 모양이라서예요. 정비비에 고정 금액이 붙으면 만나는 점은 움직여도 바닥은 그대로 5년이에요
EXPLAIN trap=M-cross
MIS M-cross | p.9 | 두 선이 만나는 곳이 언제나 최소다 | 최소는 합의 기울기가 0인 곳이고, A/n + bn 모양에서만 만나는 점과 겹쳐요 | 1년 더 탈 때 줄어드는 몫과 느는 몫을 비교해요 | counter=정비비가 100 + 180n이면 두 선은 약 4.7년에서 만나지만 바닥은 여전히 5년이에요
MIS M-nosqrt | p.10 | 바닥은 A ÷ b 년이다 | A/n² = b를 풀면 n² = A/b라서 제곱근을 씌워야 해요 | n = √(A/b)
MIS M-short | p.8 | 차는 짧게 탈수록 싸다 | 짧게 타면 차값이 몇 해에만 나뉘어 1년 몫이 커요 | 차값 몫과 정비비의 합으로 비교`;

export const curve: Kit = {
  kit: "curve",
  when: "a cost or value that depends on one decision variable, with a best point (a U-shaped total, a trade-off): curve + pmin",
  arc: "worked",
  lay: "full",
  brief,
  script,
};
