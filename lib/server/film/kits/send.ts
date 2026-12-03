// Gold exemplar, kit "send": who gives what to whom, in which order, and what goes wrong without the rule.
// Moved from the old icons-send few-shot (escrow) and extended with the failure case and a STUDY section.
import type { Kit } from "./types";

const brief = `SHORT 1 | 모르는 사람과 중고거래, 누가 먼저 보낼까? | pic=send | arc=picture | lay=full | covers=i1,i2,i3 | src=2-3 | idea=둘 다 믿는 금고에 돈을 먼저 맡기면, 서로 몰라도 안심하고 거래할 수 있다
ITEM i1 | p.2 | kind=mechanism | w=1.5 | vital | 직거래가 아니면 먼저 보내는 쪽이 떼일 위험을 진다 | why=돈을 먼저 보내면 물건이 안 올 수 있고, 물건을 먼저 보내면 돈이 안 올 수 있다 | box=0.10,0.20,0.90,0.45
ITEM i2 | p.3 | kind=process | w=1 | vital | 에스크로 순서: 구매자 입금 → 판매자 발송 → 구매자 확인 → 금고가 판매자에게 지급 | box=0.10,0.25,0.90,0.70
ITEM i3 | p.3 | kind=caveat | w=0.5 | 물건이 오지 않으면 돈은 구매자에게 돌아간다 | why=구매자가 확인하지 않으면 돈이 풀리지 않는다 | box=0.10,0.72,0.90,0.88
MIS M-early | p.3 | 판매자는 입금 약속만 받아도 보내도 된다 | 금고에 돈이 실제로 들어와야 떼일 위험이 없어요 | 금고 입금을 확인한 뒤 발송`;

const script = `TITLE 모르는 사람과 중고거래, 누가 먼저 보낼까?
HOOK 모르는 | 사람과 거래 | 누가 먼저 | 보낼까?
CARD 에스크로 | 돈을 맡아 주는 | 중간 금고
GOAL 둘 다 믿는 금고에 돈을 먼저 맡기면, 서로 몰라도 안심하고 거래할 수 있다.
PICTURE 왼쪽에 구매자, 오른쪽에 판매자, 가운데 아래에 금고가 서 있고, 돈과 물건이 셋 사이를 차례로 오간다.
CAST buyer=icon seller=icon safe=icon
GRID buyer - seller / - / safe
GIVEN 5=물건값(만원)
TERM 에스크로=돈을 대신 맡아 두었다가 거래가 끝나면 넘겨 주는 중간 금고
PART 1/2 next=수수료는 누가 낼까?
STEP 1 모르는 사람과 거래하면 뭐가 문제야? => 둘 다 먼저 보내기가 불안하다: 돈을 먼저 보내면 물건이 안 올 수 있고, 물건을 먼저 보내면 돈이 안 올 수 있다
STEP 2 그래서 어떻게 해? => 둘 다 믿는 금고를 가운데 세운다
STEP 3 돈은 어디로 가? => 구매자가 5만원을 판매자가 아니라 금고에 맡긴다
STEP 4 판매자는 언제 보내? => 금고에 돈이 들어온 걸 보고 물건을 보낸다
STEP 5 돈은 언제 판매자에게 가? => 구매자가 받고 확인을 누르면 금고가 판매자에게 준다
STEP 6 물건이 안 오면? => 확인이 없으니 돈은 구매자에게 돌아간다
STEP 7 이 금고의 이름은? => 에스크로
#1 s1 | 모르는 사람과 *중고거래*를 해요
icon buyer person cap="구매자"
icon seller person cap="판매자"
#2 s1 hard | 누가 먼저 보내죠? 둘 다 *불안해요*
note n1 buyer bottom "돈 먼저?"
note n2 seller bottom "물건 먼저?"
sign q buyer~seller "?"
#3 s2 | 그래서 둘 다 믿는 *금고*를 세워요
del n1 n2 q
icon safe vault cap="안전결제 금고"
#4 s3 | 구매자가 *5만원*을 금고에 맡겨요
send buyer>safe money "5만원"
note m safe right "5만원 보관"
#5 s4 hard
ask 판매자는 언제 물건을 보낼까요? | 금고에 돈이 들어온 뒤 | 구매자가 확인한 뒤 | 약속하자마자 | why=돈이 금고에 있으면 떼일 일이 없어요
#6 s4 | 돈이 들어온 걸 보고 *물건*을 보내요
send seller>buyer box "물건"
pulse safe
#7 s5 hard | 구매자가 받고 *확인*을 눌러요
note ok buyer bottom "받았어요"
#8 s5 | 그러면 금고가 판매자에게 *돈*을 줘요
send safe>seller money "5만원"
del m
#9 s6 hard | 물건이 안 왔다면 돈은 *되돌아가요*
del ok
arrow back safe>buyer dash "환불" c=red
#10 s7 | 이런 중간 금고가 *에스크로*예요
del back
note name safe right "에스크로"
pulse safe
END 믿을 수 있는 금고에 돈을 먼저 맡기면, 서로 몰라도 안심하고 거래할 수 있어요.
=== STUDY
QUIZ | kind=mcq | 에스크로 거래에서 판매자가 물건을 보내는 동안 구매자가 낸 돈은 어디에 있나요? | 중간 금고 | 판매자 통장 @M-direct | 구매자 지갑 @M-wallet | ref=p.3 | why=구매자가 확인하기 전까지는 금고가 맡아 둬요
QUIZ | kind=mcq | 판매자가 물건을 보내도 되는 때는? | 금고에 돈이 들어온 것을 본 뒤 | 구매자가 입금을 약속했을 때 @M-early | 구매자가 확인을 누른 뒤 @M-order | ref=p.3 | why=돈이 금고에 있어야 떼일 위험이 없고, 확인은 물건이 도착한 뒤에야 할 수 있어요
QUIZ | kind=recall | 에스크로가 두 사람의 불안을 어떻게 없애는지 순서대로 써 보세요 | rubric=구매자는 판매자가 아니라 금고에 돈을 맡긴다;판매자는 입금을 확인하고 물건을 보낸다;구매자가 확인하면 금고가 판매자에게 지급한다;물건이 안 오면 돈이 구매자에게 돌아간다 | ref=p.3
EXPLAIN core=돈을 판매자가 아니라 둘 다 믿는 금고에 먼저 맡기면, 누가 먼저 보내든 떼일 일이 없어요
EXPLAIN derive=1 구매자 → 금고: 물건값 5만원 입금
EXPLAIN derive=2 판매자 → 구매자: 입금을 확인하고 물건 발송
EXPLAIN derive=3 구매자: 받고 확인 → 4 금고 → 판매자: 5만원 지급
EXPLAIN table=단계|돈이 있는 곳|물건이 있는 곳 ;; 입금 뒤|금고|판매자 ;; 발송 뒤|금고|구매자 ;; 확인 뒤|판매자|구매자
EXPLAIN example=5만원짜리 물건이 끝내 오지 않으면 구매자는 확인을 누르지 않고, 금고에 있던 5만원은 구매자에게 돌아가요
EXPLAIN why=직거래가 아니면 먼저 보내는 쪽이 위험을 져요. 금고가 돈을 쥐고 있으면 구매자는 돈을, 판매자는 대금을 떼이지 않아요
EXPLAIN trap=M-early
MIS M-early | p.3 | 판매자는 입금 약속만 받아도 보내도 된다 | 금고에 돈이 실제로 들어와야 떼일 위험이 없어요 | 금고 입금을 확인한 뒤 발송
MIS M-wallet | p.3 | 구매자의 돈은 확인 전까지 구매자 지갑에 남아 있다 | 그러면 판매자는 돈이 있는지 모른 채 물건을 보내야 해요 | 구매자는 먼저 금고에 돈을 맡긴다
MIS M-direct | p.3 | 구매자의 돈은 바로 판매자에게 간다 | 그러면 물건이 안 와도 돈을 돌려받기 어려워요 | 확인 전까지 돈은 금고에 있다
MIS M-order | p.3 | 구매자가 확인한 뒤에 판매자가 보낸다 | 확인은 물건을 받은 뒤에야 누를 수 있어서 순서가 거꾸로예요 | 입금 → 발송 → 확인 → 지급`;

export const send: Kit = {
  kit: "send",
  when: "who gives what to whom, in one moment or in a fixed order (payments, documents, goods, rights): icons with tokens travelling",
  arc: "picture",
  lay: "full",
  brief,
  script,
};
