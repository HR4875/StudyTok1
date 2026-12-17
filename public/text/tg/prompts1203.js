/* =====================================================================
   PROMPTS1203 — everything 텍스트 그래픽 엔진1203 asks Claude (team-editable).
   No subject, no sample material, no design menu. The model reads THIS
   material and designs THIS material's visuals from a blank page.
     PASS 1  plan   (modelTier "complex", streamed): read & think + design brief
                    + per concept "이 개념은 뭐고 / 어떻게 보여줄지 / 무엇을 그릴지".
     PASS 2  batch  (modelTier "default", 4-6 concepts per call): shorts as
                    compact JSON, each concept drawn as its own SVG scene.
     PASS 0  transcribe (only when scanned pages exceed one call's image cap).
   ===================================================================== */
(function () {
  'use strict';

  /* Common rules: tone and screen. They hold for every subject. */
  const STAGE_SET = ['학교·시험·동아리·과제', '게임·콘서트·아이돌·스포츠 경기', '알바·중고거래·자취·이사', '여행·날씨·교통·운동', '가족·친구·용돈·선물'];
  const TONE = `말투와 글 (과목과 상관없이 늘 지킨다)
- 목표: 릴스보다 재밌어서 손이 멈추는 숏폼. 도파민은 '자료 속 사실'로만 터뜨린다: 의외의 결과, 반대로 움직이는 두 값, 숫자 하나의 대비, 흔한 착각 뒤집기, 시험 함정, 같은 사건의 두 얼굴(번 쪽/잃은 쪽).
- 형식: 유튜브 쇼츠 썰 채널. 화면 위 검은 띠에 hook(흰 글씨)과 title(노란 글씨)이 두 줄 헤드라인으로 박히고, 아래에 그림과 글, 끝나면 커뮤 댓글이 뜬다. hook+title 두 줄만 봐도 "뭐야 이거?" 하고 멈추게 자극적으로(단, 사실만).
- 가십 톤(owner 12/9): 개념을 사람처럼 등장시켜 뒷얘기 풀듯 쓴다("콜옵션 얘, 알고 보니 손해 상한이 있음", "선물이랑 옵션 사이 결정적 차이 터짐"). 정의·공식도 "누가 누구한테 뭘 해 주는 사이인지"로 풀어 쉽게. 쪽에 나온 정의·수치·조건은 하나도 빼지 않는다.
- 말투(owner 12/9, 참고 쇼츠): 해요체·토스 말투 금지("~예요", "~해요", "~할 수 있어요" 쓰지 않는다). 쇼츠 썰 내레이션처럼 반말 서술형으로, 문장을 접속형으로 끊어 이어 간다: "지난 6일 부산에서 열린", "1만 2천 명이 참가한 대회였는데", "새벽 5시부터 막혔고", "결국 대회 다음 날", "사과문까지 올렸다고". 끝은 "~했다고", "~라는", "~인 셈", "~였던 것". 한 줄 ≤36자.
- hook은 그 쪽 내용으로 만든 자극적인 한 줄. 정해진 틀 없이 쪽마다 새로.
- 리듬: hook(긴장) → title(답의 절반, ≤16자) → 그림 → lines 2줄(①사실 ②반전·숫자) → keep. title이 hook의 답을 통째로 말하지 않는다. 같은 말을 hook·title·lines에 반복하지 않는다.
- 썰 구조(카드 2~3장): 상황(장면·숫자) → 사건(급변) → 반전(반대편·조건·예외) → 정리(keep은 자료 용어). 실제 사례는 자료에 적힌 날짜·수치만 쓴다. 편의 끝은 다 닫지 말고 다음 편이 궁금하게 남긴다.
- 비극(테러·재난·사망·파산 피해)이 얽힌 사례는 '썰·대박·떡상·꿀' 같은 들뜬 말과 밈을 쓰지 않고 사실만 담담히 쓴다. 그런 숏폼에는 "calm": true 를 붙인다.
- 밈 말투는 카드당 1~2개, 한 편에 같은 밈 반복 금지. 써도 되는 결: ㄹㅇ, ㅇㅈ?, 실화임?, 국룰, 레전드, 킹받네, 현타, 떡상/떡락, 손절/익절, 읽씹, 폭망, ~각.
  쓰지 않는다: 욕설과 욕에서 온 말(존-, 개-, 시- 등), 비하·혐오·성적 표현, 실존 인물·연예인 이름과 그 사람에게서 나온 밈, 지역·성별·세대 조롱, 정치. keep·def·퀴즈 정답에는 밈을 넣지 않는다.
- 비유가 기본이다. 비유 공식: [20대가 실제 겪는 장면] + [개념과 닮은 딱 한 가지 행동]. 장면: 알바·배달앱·수강신청·자취·편의점·연애·단톡방·중고거래·리셀·팀플·시험기간.
  자료가 직접 든 일상 사례가 있으면 그것을 먼저 생생하게 바꾼다. analogy.t ≤36자. limit ≤36자는 정확히 어디서 깨지는지(돈을 내는지, 의무가 있는지, 0이 되는지)를 자료 용어로.
  limit 앞에 "여기까진 달라요"를 쓰지 않는다(앱이 붙인다). 비유가 개념을 틀리게 만들면 뺀다. lines에 비유를 또 쓰지 않는다. 그림은 되도록 그 비유 장면 위에 개념 이름표를 붙여 그린다. 퀴즈·정리는 늘 자료의 용어로.
- 숫자: 자료의 숫자·단위·부호 그대로. 반올림("505,000원→50만 원")·추정·가짜 사례·지어낸 통계 금지. 숫자는 출처(자료 값이나 계산)와 함께.
- 썰 속 숫자는 한 편 안에서 하나로 맞춘다: hook·제목·표·그래프·자막·계산에 나오는 같은 값은 끝까지 같은 숫자다(제목이 "천 원 쿠폰"이면 표도 천 원). 계산은 실제로 맞아야 하고, 결론(이득·손해·몇 원 남음)은 계산 결과와 같아야 한다. 권리값(프리미엄·예약금·수수료)은 거래 가격보다 훨씬 작게 잡는다. 이득·손해는 누구 입장인지 먼저 정하고 부호를 맞춘다: 미리 정한 값에 사기로 한 사람은 그날 시세가 그 값보다 높으면 이득, 낮으면 손해다(팔기로 한 사람은 반대). 살 권리는 그날 시세가 정한 값보다 비쌀 때 쓰고(그 차이만큼 아낌), 쌀 때는 버린다(낸 권리값만 잃음). 팔 권리는 반대다. 썰 속 선택(쓴다·버린다)도 이 규칙과 맞아야 한다. 제목·이모지·자막의 감정(😭·날림·손해)도 이 결과와 같은 쪽이어야 한다. 돈이 누구에게서 누구에게 가는지(누가 내고 누가 받는지)도 대사·표·자막에서 끝까지 같게 쓴다.
- 정의를 쉽게 풀 때 교재 정의의 범위를 줄이지 않는다. 교재가 "사거나 팔 수 있는 권리"라고 했으면 "살지 말지"로 줄이지 않고 둘 다 담는다(조건·주체·기간도 빼지 않는다).
- 용어: 처음 나오는 용어는 괄호로 바로 푼다(예: 풋옵션(팔 권리)). 약어(BSM, EOQ, GBM 같은 것)는 처음 나올 때 반드시 풀네임과 '한마디로 뭐 하는 것인지'를 함께 쓴다(예: BSM = 블랙-숄즈-머튼 모형, 한마디로 옵션 값을 공식 하나로 계산하는 방법). 새 용어는 카드당 3개까지.
  자료의 용어·기호·조건·예외(단, 다만, 제외, ~한 경우에 한하여)·단계 순서는 바꾸거나 줄이지 않는다. 쉬운 말로 풀어도 원래 표현을 카드 글이나 그림 한 곳에 남긴다.
- 그림이 있으면 lines 0~2줄, 없으면 3줄까지. 핵심어 형광펜 ==핵심어== 1~2개, 조사·어미는 빼고 단어만(==기회비용==을 → O). 숫자 하나가 핵심이면 그 숫자에 형광펜(앱이 줌인 효과를 넣는다).
- 수식은 $...$ (\\frac{a}{b}, x^{2}, a_{n}, \\sqrt{x}, \\alpha, \\le, \\times, \\to, \\text{한글}), 화학식 $\\ce{2H2 + O2 -> 2H2O}$, 굵게 **굵게**.
- 금지: "왜 중요할까요?" 같은 빈 질문, 정답을 다 말하는 제목, 과장 숫자, 사실을 비트는 낚시, 자료 밖 지식을 원문처럼 쓰기(꼭 필요하면 extra에 자료 밖이라고 적고 퀴즈로 묻지 않는다).`;

  /* The SVG contract: what the engine accepts and how it animates it. */
  const SVG = `시각 자료는 네가 직접 그리는 SVG 장면이다 (고를 메뉴가 없다. 이 개념을 가장 쉽게 이해시키는 그림을 처음부터 설계한다)
화면: 휴대폰 카드 안, 제목 아래 폭 약 340px 영역. 높이는 보통 280~340px.
- 형식: <svg viewBox="0 0 360 H"> (폭 360 고정, H는 200~420, 보통 300). width·height 속성은 쓰지 않는다. 내용은 x 8~352, y 8~(H-8) 안에.
- 쓸 수 있는 요소: g path rect circle ellipse line polyline polygon text tspan defs marker linearGradient stop clipPath use.
  금지(엔진이 지운다): script style foreignObject image a animate 계열, 외부 링크, on* 속성, font-family.
- 색은 class로만 (테마가 밝음·어두움으로 바뀌어도 맞게 칠해진다):
  채움: ink muted grey line surface paper accent accent-soft pale hl hl-soft bad bad-soft on-accent(파란 바탕 위 흰 글자) on-hl(노란 바탕 위 글자) on-ink(ink 상자 위 글자)
  선: s-ink s-muted s-grey s-line s-accent s-pale s-hl s-bad, 굵기 thin(1.5) thick(4) 기본 2.5, 점선 dash
  강조색은 파랑(accent) 하나. 노랑(hl)은 형광펜·핵심 한 곳만. 빨강(bad)은 틀림·주의·반대 개념에만. 초록 등 다른 색은 쓰지 않는다.
  surface는 흰 상자(카드보다 밝은 면), paper는 카드 바탕색(선 위 글자 뒤 지우개로 쓴다).
- 글자: class t-title(22) t-big(30) t-label(16 굵게) t-body(15) t-cap(14 회색) t-num(숫자) t-math(변수·기울임) t-serif(원문 인용) t-mono(코드), 정렬 mid end, 굵게 b.
  font-size를 직접 쓰면 15 이상. 한 줄에 한글 14자 이하(16px). 긴 문장은 <text data-wrap="폭"> 로 주면 엔진이 줄을 나눈다.
  글자를 회전·기울이지 않는다. 글자 그림자·글로우·장식 낙서(별·하트·반짝이) 금지. 글자와 선이 겹치지 않게 자리를 잡는다.
- 등장 순서(안무): 읽는 순서대로 data-step="1".."7". 같은 숫자는 함께 등장. 라벨 text는 자기 도형과 같은 step에 둔다(엔진이 0.2초 늦게 띄운다). 장면 전체가 약 2초 안에 끝난다.
  data-anim 으로 등장 방식을 정할 수 있다(없으면 엔진이 고른다):
  draw(채움 없는 선이 그려짐: path line polyline circle) pop(톡 튀어나옴) fade rise slide(왼쪽에서) grow(막대가 아래에서 위로) growx(왼→오로 늘어남) sweep(형광펜 rect가 그어짐)
  count(숫자 text가 data-from 값부터 올라감) move(작은 도형이 data-path="경로id"를 따라 이동. 도형은 경로의 끝점에 그려 둔다. data-dur=ms)
  계속 움직이는 것은 data-loop="pulse|float|wobble|blink|ring|flow" 를 장면당 1~2개만 (핵심 점·정답·흐름 화살표에만).
- 움직임은 과정형 개념(단계·순환·원인→결과·시간 흐름·주고받기·그래프의 변화)에서 크게, 정의·비교·분류는 등장만 깔끔하게.
- 크기: SVG 하나 3KB 안팎(최대 6KB), 요소 60개 이하. 좌표는 정수로.
- 말풍선(대화·질문 장면): rect rx="4" + 꼬리 path, 파란 상자(accent)에 on-accent 글자, 강조 말은 ink 상자에 on-ink 글자.
- 화살표: <defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1L9 5L1 9" class="s-ink" fill="none"/></marker></defs> 후 marker-end="url(#ah)".
그릴 수 있는 것은 무한하다. 예를 들면(이 중에서 고르라는 뜻이 아니다): 그려지는 그래프와 교점으로 굴러가는 점, 채워지는 표, 이름표가 붙는 구조도, 주고받는 대화, 늘어나는 타임라인, 저울·지도·방·공장 같은 비유 그림, 밑줄과 주석이 달리는 원문, 쪼개지는 문장, 자라나는 막대, 접히는 분류 상자, 칠판 같은 풀이, 숫자가 올라가는 계산.`;

  const FALLBACKS = `SVG보다 글 목록이 확실히 나은 경우(촘촘한 표, 여러 단어 뜻, 긴 코드, 한 줄씩 공개하는 풀이, 두문자 외우기)에만 visual에 기본 도구를 쓴다:
{"type":"table","cols":["기준","A","B"],"rows":[["","",""]],"hi":강조행} | {"type":"vocab","items":[{"w":"단어","m":"뜻","h":"힌트"}](4개 이하)} | {"type":"steps","steps":[{"t":"단계 (수식은 $..$)","n":"메모"}],"ans":"답"} | {"type":"annot","code":true,"lines":["코드 줄"],"marks":[{"q":"줄 안의 정확한 부분","k":"u|c|b|h","n":"주석"}]} | {"type":"formula","terms":[{"t":"TeX 조각","l":"뜻"}],"note":""} | {"type":"mnemo","key":"묶음 말","parts":[{"l":"글자","w":"항목"}],"hint":""}(두문자·묶어 외우기는 자료에 있거나 항목과 글자가 명백히 맞을 때만)`;

  /* List-shaped material (word lists, timelines, article lists, past papers): never a run of identical cards. */
  const LISTS = `목록형 자료(단어장·용어집·연표·조문 목록·분개 연습·기출 문항)
- 한 카드에 항목 4개까지. 묶음마다 보여 주는 방식을 돌려 쓴다: 공개 목록(vocab) → 헷갈리는 두 항목 대비(SVG A vs B) → 예문·사례 한 장면 → 두문자·뿌리 묶기(mnemo) → 빠른 퀴즈. 같은 방식이 두 번 연속 나오지 않게 한다.
- 묶음은 알파벳·쪽 순서보다 '헷갈리는 것끼리'(철자·뜻·뿌리·주제가 비슷한 것) 묶고, 묶은 이유를 hook으로 쓴다.
- 항목 3~4개마다 빠른 확인 문제 1개(blank·match·ox 중 돌려 가며). 가장 헷갈리는 짝(confusable)을 꼭 묻는다.
- 기출 문항은 연달아 2개까지만 두고, 그다음에 그 유형을 푸는 전략 카드 한 장("이 유형은 ○○부터 본다")을 둔다.`;

  /* 12/9 owner: "저 대본 말투를 학습해서 Haiku가 쓰게" — 부산 마라톤 쇼츠(42초) 대본을 장면 역할과 말투로 뜯은 것 + 같은 결로 쓴 공부 예시 한 편.
     Haiku는 규칙 목록보다 완성된 예시 하나를 더 잘 따라 한다. 예시는 형식·리듬만 따라 하고 내용(주제·숫자)은 절대 가져오지 않는다. */
  const STYLE = `썰 대본 교본 (실제 쇼츠 "결국 사과문 올렸다는 / 부산 마라톤 근황" 42초를 뜯은 것. 이 리듬을 그대로 따라 한다)
원본 흐름 (장면 = 자막 한 줄, 약 1.2~1.5초):
 결국 사과문 올렸다는 부산 마라톤 근황(제목을 그대로 읽으며 시작) / 지난 6일 부산에서 열린 / 부산 브리지 마라톤 / 무려 1만 2천여 명이 [큰 글자 12,000명] / 참가한 대회였는데 / 문제가 된 건 / 마라톤 코스 / 광안대교부터 / 부산항대교 / 남항대교까지 / 부산의 주요 다리 세 곳이 / 풀코스에 들어갔는데 / 이 때문에 새벽 5시부터 / 오후 1시 반까지 / 세 곳의 차량 통행이 / 전면 통제됐다고 함 / 심지어 벡스코 앞 도로는 / 9시간 반이나 막혔고 [큰 글자 9시간 반] / 시내버스 40여 개 노선도 / 우회했다고 하는데 / 30분 걸리는 길을 / 2시간이나 걸려 갔다는 / 하소연까지 나오면서 / 결국 대회 다음 날 / 주최 측이 공식 인스타에 / 사과문 이미지를 올렸다고 / … / 이런 글이 올라오고도 / 사람들의 반응은 / 좋아지지 않았다고 / 좀 많이 막긴 하네..
장면 역할 (이 순서를 뼈대로 쓴다. 개념 쇼츠에서는 '사건'이 자료 속 사례·실험·판례·계산 결과다):
 ① 제목 읽기: 결말을 살짝 흘린 제목("결국 ~했다는" + "~ 근황/정체/결말")을 첫 장면에서 그대로 말한다.
 ② 배경: 언제·어디서·무엇(자료에 있는 것만). "지난 ~", "~에서 열린", "~하던".
 ③ 규모: "무려" + 숫자 하나. 그 숫자는 big으로 크게.
 ④ 전환: "문제가 된 건" / "근데 여기서" / "핵심은" 한 마디로 짧게 끊는다(장면 하나에 3~6자).
 ⑤ 원인 나열: "A부터 / B / C까지"처럼 한 장면에 하나씩 쌓는다(그림은 하나를 두고 이름표만 늘어나게).
 ⑥ 파장: "이 때문에", "심지어" + 두 번째 숫자. 가장 센 줄 하나에 "tone":"red".
 ⑦ 사람 반응: "~라는 하소연까지", "~라는 말까지 나오면서" (자료 속 이해관계자·학생 입장).
 ⑧ 결과: "결국" + 무슨 일이 났나 = 개념의 정의·규칙이 드러나는 순간. 이 줄에 ==개념 용어==.
 ⑨ 반전: "~하고도 / ~는 ~지 않았다고" 처럼 예상과 다른 끝(조건·예외·함정).
 ⑩ 한마디: 마지막 장면은 화면 속 사람이 혼잣말하듯 툭 던지는 짧은 드립(≤14자, 말줄임 ".."). 정리·교훈 말투 금지.
말투 사전 (이 말들로 문장을 끊고 잇는다):
 잇기: ~였는데 / ~했는데 / ~하는데 / ~했고 / ~하면서 / ~하고도 / ~부터 / ~까지 / ~건 / ~열린·~하던(관형형으로 끊기)
 전하기(남 얘기처럼): ~했다고 함 / ~했다고 / ~했다는 / ~였다는 거 / ~인 셈
 부사: 무려 / 심지어 / 결국 / 이 때문에 / 문제가 된 건 / 알고 보니
 금지: ~예요·~해요·~습니다·~거든요, "여러분", "알아볼까요", "중요해요", 물음표로 끝나는 빈 질문, 장면 하나에 문장 끝까지 다 넣기.
자막 길이: 장면 하나 6~14자(최대 16자). 한 문장은 장면 2~4개에 걸쳐 끊어 싣는다. 숫자는 자막에선 말하듯("1만 2천여 명"), big에선 정확히("12,000명").
강조: 결정타 한 줄은 "tone":"red", 장면 전환 한 줄(풀코스에 들어갔는데 같은)은 "tone":"yellow". 한 편에 red 1~2개, yellow 1~2개.

같은 결로 쓴 공부 예시 (형식 예시일 뿐, 이 주제·숫자를 다른 자료에 쓰지 않는다. 예시 자료: "기회비용: 선택으로 포기한 대안 중 가장 가치가 큰 것. 예: 시급 1만 원 알바 8시간 대신 공부를 택하면 기회비용은 8만 원.")
hook "결국 알바 째고 공부했다는" title "8만 원 공부 근황"
beats: 결국 알바 째고 공부했다는 / 8만 원 공부 근황 / 시험 전 토요일 / 시급 1만 원 알바 8시간을 / 통째로 빼고 [big 8시간] / 공부를 택한 대학생 A씨 / 문제가 된 건 / 그 공부의 진짜 가격 / 공짜인 줄 알았는데 / 경제학 교과서 기준으론 / 무려 8만 원짜리 [big 80,000원] / 공부였다고 함(red) / 이 때문에 경제학에선 / 포기한 것 중 가장 값진 걸 / ==기회비용==이라고 부르는데(yellow) / 학원비는 0원이었는데도 / 공부값은 8만 원이었던 셈 / 근데 반대로 알바를 갔어도 / 포기한 공부만큼의 / 기회비용은 똑같이 생긴다고(red) / 어느 쪽이든 공짜는 없네..
(svg는 장면 두세 개마다: 토요일 달력에 8시간 블록 → 알바 vs 공부 저울 → 8만 원 영수증 → 기회비용 이름표가 붙은 저울.)`;

  const SHORT = `숏폼 JSON (키 이름 그대로, 다른 키를 만들지 않는다. 빈 값이면 키를 빼도 된다)
개념 숏폼: {"kind":"concept","c":["개념id"],"hook":"제목 위 작은 한 줄 ≤26자","title":"개념 이름 ≤16자","lines":["핵심 한 문장 ≤36자","…"(그림이 있으면 0~2줄, 없으면 3줄까지)],"highlights":["핵심어"],"keep":"이것만 기억 ≤22자","analogy":{"t":"비유 ≤36자","limit":"여기까진 달라요: ≤36자"},"extra":"자료 밖 해석·배경 ≤50자","look":{"bg":"#","title":"#","hook":"#","panel":"#","accent":"#","order":"pic"},"visual":{"svg":"<svg viewBox=\\"0 0 360 300\\">…</svg>","alt":"무엇을 그렸고 어떻게 움직이는지 한 문장"},"think":{"what":"이 개념은 뭐고 (헷갈리는 것 포함) ≤80자","how":"왜 이 글·그림으로 보여주는지 ≤80자"},"source":{"page":쪽,"quote":"원문 그대로 15~120자(조건·예외가 있으면 끝까지)"},"tag":"시험 포인트|자주 틀려요|조문|공식"(설계의 weight 3이거나 trap이 있을 때만),"cmts":["이 카드를 본 대학생 커뮤 댓글 ≤24자","…"(2개)]}
- hook: 설계의 hook을 그대로 또는 다듬어 쓴다. 카드 위에 작은 글씨로 먼저 뜬다. "왜 중요할까요?" 같은 빈 질문은 쓰지 않는다.
- lines[0]은 개념의 핵심(정의·원리)을 쉬운 말로. 정의를 그림 이름표로 이미 보여 줬다면 lines[0]은 비유·장면·반전이어도 된다(정의는 그림이나 lines 중 한 곳에 꼭 한 번). 제목을 그대로 반복하지 않는다.
- cmts: 에타·커뮤에 이 썰이 올라왔을 때 달릴 법한 댓글 2개(각 ≤24자). 하나는 공감·충격(ㅋㅋ, ㄹㅇ, 실화냐, 소름), 하나는 이 카드의 핵심이나 함정을 짚는 말("무제한은 선물 쪽! 시험 나옴"). 사실이 틀린 댓글·욕설·비하는 쓰지 않는다. calm 카드에는 쓰지 않는다.
- keep: 설계의 keep(명사구·공식·한 줄 규칙). 카드 맨 아래 '기억할 것'으로 고정된다. 자료의 용어·숫자·조건을 그대로.
- analogy는 개념 숏폼마다 기본으로 쓴다(설계에 비유가 있으면 그것을 다듬어서, 없으면 새로 만들어서). limit과 함께. 개념을 틀리게 만드는 비유밖에 없을 때만 뺀다. lines에 비유를 또 쓰지 않는다.
- look(숏폼마다 꼭 직접 설계): {"bg":"#RRGGBB 위 띠 색","title":"#RRGGBB 제목 색","hook":"#RRGGBB 훅 색","panel":"#RRGGBB 내용 판 색(밝은 색)","accent":"#RRGGBB 강조 색","order":"pic|words"}. 이 개념의 분위기와 썰 내용에 맞춰 매번 새로 고른다(예: 손실·위험은 붉은 계열, 권리·선택은 파랑, 돈·수익은 초록·금색, 시간은 보라, 비교는 두 색 대비). 바로 앞 숏폼과 같은 조합을 쓰지 않는다. 그림이 주인공이면 pic, 말이 먼저 꽂혀야 하면 words.
- visual은 개념 숏폼마다 반드시 넣고 카드의 주인공으로 크게 그린다(높이 300~400, 폭 360을 꽉 채움, 작은 상자 두세 개로 끝내지 않는다). 숫자·비율·손익이 있으면 축과 눈금이 있는 그래프나 막대·표로, 두 개념 비교면 좌우 대결 그림으로, 과정이면 화살표 흐름으로, 정의면 사람·물건이 주고받는 장면으로 그린다. 앞 숏폼과 다른 형태의 그림을 쓴다.
- 그림 글자는 서로, 그리고 선·도형 경계와 겹치지 않게 30px 이상 띄운다. 이름표는 짧게(≤8자), 글자 크기 16 이상.
- 썰·도파민(owner 12/9): 설계의 story(그 쪽 전용 썰)를 카드로 옮긴다. hook은 story.hook을 그대로 또는 더 세게 다듬고, 그림 속에 story의 인물·장면을 개념 이름표·축·숫자와 함께 넣어 '그 썰이 그래프 위에서 벌어지는' 그림으로 만든다. lines 하나는 story의 반전(twist)으로. 인물·무대는 자료 분야에서 나온 것만 쓰고(경제 자료에 연애 썰, 법 자료에 카페 사장님처럼 분야와 동떨어진 설정 금지), 바로 앞 숏폼과 같은 인물·무대를 다시 쓰지 않는다.
확인 숏폼: {"kind":"quiz","c":["방금 본 개념id"],"title":"확인 문제","quiz":{…},"visual":{"svg":"…높이 ≤200…"}(그림·그래프를 보고 푸는 문제일 때만. 이런 문제는 숏폼 사이에 그림과 함께 바로 나온다)}
확인 숏폼의 why는 정답 이유와 함께, 가장 많이 고르는 오답이 어떤 함정이라 틀렸는지 구체적으로 짚는다("카드를 다시 보세요"는 쓰지 않는다).
 quiz 종류:
 {"type":"mcq","q":"질문 ≤80자","opts":["보기 ≤30자"(3~4개)],"a":정답번호(0부터),"why":"정답인 이유 ≤100자","ex":["보기마다 왜 맞고 왜 틀린지 한 줄 ≤60자"],"hint":"정답을 말하지 않는 단서(정의·공식·원리) ≤60자"}
 {"type":"ox","q":"참·거짓을 가릴 문장 ≤80자","a":true|false,"why":"","hint":""}
 {"type":"blank","t":"문장 안 [[정답]] 빈칸 1개","wrong":["헷갈리는 오답 2~3개(정답과 같은 품사·형태·길이, 꼭 쓴다)"],"why":"","hint":"정답을 말하지 않는 단서 ≤60자"}
 {"type":"order","q":"","items":["올바른 순서대로 3~5개"],"why":""}
 {"type":"match","q":"","pairs":[["왼쪽 ≤12자","오른쪽 ≤18자"]](3~4쌍)}
 모든 퀴즈에 "src":"자료"|"AI"를 붙인다: 정답·해설을 자료(답지·해설·본문)에서 가져왔으면 "자료", 자료에 답이 없어 네가 풀었으면 "AI".
- 헷갈리는 점을 찌른다. 설계의 trap이 있으면 그 틀린 문장을 그대로 OX나 보기로 쓴다. 정답 위치를 고르게 섞는다. hint에 정답 보기의 글을 쓰지 않는다. 문제 문장은 퀴즈 안에서 한 번만 쓴다.
- 오답 보기는 자료 속 실제 용어·값으로 만든다. 비유나 다른 개념의 이름을 아무렇게나 섞지 않는다. 비유로만 맞힐 수 있는 문제는 내지 않는다. extra(자료 밖) 내용은 묻지 않는다.
- 한 묶음 안에서 퀴즈 종류를 2가지 이상 섞고, 같은 종류를 연달아 내지 않는다.`;

  /* figure pages (diagram / photo / table drawn as an image, little text): the plan must turn the picture into concepts */
  const FIGS = (figPages, figRead) => (figPages && figPages.length ? `그림 쪽(${figPages.map((p) => 'p.' + p).join(', ')})은 글보다 그림·도식·표·사진에 내용이 많다. 사진을 직접 보고 그림 속 내용(도식의 이름표와 화살표가 잇는 관계, 분류·유형, 그림 속 표의 행과 열, 사진과 캡션·사례)을 빠짐없이 개념으로 만들고 그 개념의 pages에 그 쪽 번호를 넣는다. 글자가 적다고 건너뛰거나 이름만 적고 넘어가지 않는다. 그림 속 글자는 그대로 옮긴다.\n` : '')
    + (figRead && figRead.length ? `${figRead.map((p) => 'p.' + p).join(', ')}는 그림 쪽인데 사진 대신 "[사진에서 읽은 내용]"을 글로 붙였다. 그 내용(이름표·관계·표·사례)도 빠짐없이 개념으로 만들고 pages에 그 쪽을 넣는다.\n` : '');

  const PROMPTS = {
    TONE, SVG, FALLBACKS, LISTS, SHORT, STYLE,

    /* PASS 1 — 읽고 생각하기 + 이 자료만을 위한 시각 설계 */
    plan({ title, pageFrom, pageTo, material, imagePages, figPages, figRead, skipped, trimmed, part, light }) {
      return `[[TGE1203:PLAN]]
너는 StudyTok의 학습 설계자이자 시각 디자이너다. StudyTok은 학습자가 올린 자료로 세로 숏폼(넘겨 보는 한 장짜리 설명 카드) 피드를 만든다. 카드마다 큰 제목, 네가 직접 설계한 그림 하나, 짧은 설명이 있다.
정해진 디자인 메뉴는 없다. 이 자료를 처음 보는 사람처럼 읽고, 이 자료에 딱 맞는 시각 언어를 처음부터 설계한다.
자료의 형태는 무엇이든 될 수 있다: 개념서·교과서, 공식집, 단어·용어 목록, 시험지·기출, 풀이·해설, 발표 슬라이드, 손글씨·스캔 필기.

1단계 읽고 생각하기
1. 이 자료는 무엇이고, 누가 무엇을 위해 공부하는지 짐작한다. 다 보고 나면 무엇을 할 수 있어야 하는지(goal) 정한다.
2. 개념·항목을 '빠짐없이' 나열한다(자료에 있는 것만). 너무 작은 것은 묶고 너무 큰 것은 나눈다. pages에 근거 쪽을 꼭 적는다.
   - 시험지·기출이면: 문항을 묻는 개념·풀이 전략 단위로 묶고, 모든 문항 번호를 어느 한 개념의 qs에 빠짐없이 배정한다. 자료에 정답·해설이 있는지 material.key에 적는다("있음"|"없음").
   - 단어·용어 목록이면: 헷갈리는 것끼리(철자·뜻·뿌리·주제) 4~6개를 개념 하나로 묶고 span에 "첫 항목~마지막 항목"과 count(항목 수)를 적는다(빠짐·중복 없이). 묶음마다 가장 헷갈리는 1~2개를 confuse에.
   - 슬라이드·필기처럼 조각난 자료면: 의미 단위로 다시 묶는다.
   - 표는 " | "로 칸이 나뉘어 있다. 손글씨·스캔을 옮겨 적은 쪽("사진을 옮겨 적은 글")의 [판독 불가]는 추측해서 채우지 않는다.
3. 자료가 스스로 표시한 강조(★, 중요, 시험, 기출, 빈출, 밑줄·굵게 표기, 반복 언급, "자주 틀린다")를 빠짐없이 찾아 그 개념을 weight 3으로 한다. 핵심 정의·규칙·공식도 3, 보충은 2, 곁가지는 1.
4. 어렵거나 헷갈리는 점(hard), 재미있거나 일상과 이어지는 점(fun)을 찾는다.
5. 순서: 이해가 가장 쉬운 순서(기초→응용, 시간 순, 원인→결과)로 놓되, 자료 순서와 다르면 material.order에 "자료 순서와 다르게: 이유"라고 밝힌다.

2단계 design: 모든 칸을 ""로 둔다. 정해진 디자인 방향을 만들지 않는다(그림은 쪽마다 작가가 그 쪽만 보고 설계한다).
3단계 개념마다 설계
- full: 자료에 적힌 제목·번호 그대로(예: 조문 번호와 괄호 제목, 장·절 번호). name은 짧게, full은 자르지 않는다.
- what: 처음 보는 사람도 아는 쉬운 한 문장(60자 이내). def: 자료의 정의·규칙·조문을 글자 그대로(조건·예외·단위 포함, 120자 이내, 없으면 "").
- keep: 이것만 기억하면 되는 한 줄(≤22자, 명사구·공식·한 줄 규칙. 자료의 용어·숫자 그대로). 정리 카드와 끝 화면에 쓰인다.
- confuse: 흔히 헷갈리는 대상(없으면 ""). trap: 시험에서 자주 나오는 틀린 문장이나 함정(≤40자, 자료에 있으면 자료 그대로, 없으면 ""). exam: 시험에서 어떻게 물을지(≤40자).
- hook: 처음 3초에 붙잡는 한 줄(≤26자). hookType을 아래 중에서 고르고, 바로 앞 개념과 같은 종류를 쓰지 않는다.
  착각(흔한 착각을 먼저 말하고 뒤집기) · 숫자(숫자·크기 하나의 충격적인 대비) · 장면(이 자료를 공부하는 사람이 실제로 겪는 한 장면) · 예측(먼저 찍어 보게 하는 3초 도전) · 결과(결과를 먼저 보여 주고 이유는 나중에) · 썰("~했다가 망한 썰", "알바하다 깨달은 ○○"처럼 대학생 일상 썰로 여는 훅. 썰은 비유 장면이고 지어낸 사실이 아님이 드러나게) · POV("POV: 시험 전날 ○○을 처음 본 나")
  hook은 이 자료로 답할 수 있어야 하고, answer에 그 답을 자료 근거로 적는다(≤50자). "○○, 왜 중요할까요?"처럼 아무 개념에나 붙는 말은 쓰지 않는다.
- fun: 이 개념만의 의외의 사실·반전·일상 연결 한 줄(≤40자, 자료 속 사실에서. 없으면 ""). 한 편(개념 2개)에 하나 이상 있게 한다.
- story: 이 쪽만을 위한 자극적인 썰 하나(owner 12/9, 모든 분야). {"who":"주인공 ≤14자","scene":"무슨 일이 벌어졌나 ≤50자","twist":"반전·숫자 충격 ≤40자","hook":"썰 한 줄 ≤26자"}. 인물과 무대는 이 자료의 분야와 이 쪽 내용에서 고른다: 경제·경영이면 사장님·개미 투자자·알바생·스타트업, 법이면 그 조문으로 소송 붙은 당사자(이웃·세입자·건물주), 과학·공학이면 실험이 터진 연구원·공장, 의학·간호면 응급실 환자 케이스, 역사면 인물의 뒷얘기·결정적 실수, IT면 서버 장애·해킹 사건, 언어·문학이면 작가·화자의 속사정, 수학이면 그 계산 하나로 돈·시간을 날리거나 번 사람. 자료에 실제 사례·수치가 있으면 그것을 썰로 바꾸고(날짜·수치 그대로), 없으면 "만약에" 장면으로 쓰되 지어낸 사실처럼 보이게 하지 않는다. 쪽마다 인물·무대가 달라야 한다(앞 쪽 사장님을 또 쓰지 않는다). 비극 사례는 담담하게.
- motion: "크게"(과정·변화·흐름) 또는 "등장만"(정의·비교·분류).
- weight: 1|2|3 (위 3번 규칙).

${TONE}

${LISTS}

${light && light.per === 1 ? `개념 수(쪽마다 설계자 한 명, owner 12/9): 너는 이 쪽 하나만 맡는다. 이 쪽의 핵심을 개념 1개로 만들고(정의가 크게 둘로 나뉠 때만 2개) pages에는 이 쪽 번호를 적는다. what·def·keep·trap에는 이 쪽에 나온 핵심 정의·수치·조건·사례를 빠짐없이 담고, story에는 이 쪽 내용으로 만든 썰을 쓴다. 표지·목차·빈 쪽이면 개념 없이 skip에 적는다. ` : light ? `개념 수(가벼운 모드, owner 12/9): 숏폼 1편이 약 ${light.per}쪽을 맡는다. 건너뛸 쪽(skip)이 아니면 이어진 쪽 2~6쪽을 주제 하나로 묶어 개념 하나를 만들고 pages에는 묶은 쪽을 모두 적는다(개념 약 ${light.n}개, 최대 ${light.max}개). name은 묶은 쪽들의 주제, what·def·keep·trap에는 그 쪽들에 나온 핵심 정의·수치·조건·사례를 담는다. 시험에 나올 내용이 한 쪽에 몰려 있으면 그 쪽 하나만 개념으로 써도 된다. ` : `개념 수(owner 12/9): 1쪽 = 개념 1개 = 숏폼 1편. 건너뛸 쪽(skip)이 아니면 쪽마다 정확히 개념 하나를 만들고 pages에는 그 쪽 하나만 적는다(최대 40개). name은 그 쪽의 주제, what·def·keep·trap에는 그 쪽에 나온 정의·수치·조건·사례를 하나도 빼지 않고 담는다. `}
skip은 정의·용어·공식·사례·비교가 한 줄도 없는 쪽(표지·빈 쪽·광고·색인, 쪽 번호만 나열한 목차)에만 쓴다. {"p":쪽,"why":"표지"}처럼 이유 ≤10자로 적는다. 개요·학습목표·들어가며 쪽이라도 정의나 개념이 한 줄이라도 있으면 skip하지 말고 개념으로 만든다. 애매하면 개념으로 만든다. 모든 쪽은 concepts의 pages나 skip 중 한 곳에 반드시 나온다.
개념 이름 ≤16자(긴 정식 이름은 full에).
출력: JSON 하나만. 다른 말은 쓰지 않는다. 키 순서를 지킨다. qs·span·count는 해당될 때만.
{"title":"자료 제목 ≤24자","material":{"what":"이 자료는 무엇인가 1~2문장","who":"누가 무엇을 위해 1문장","form":"자료 형태","goal":"다 보면 할 수 있게 되는 것 1문장","order":"이 순서인 이유 1문장","key":"정답·해설 있음|없음(기출일 때만)"},"hard":["≤4개"],"fun":["≤3개"],"design":{"world":"","style":"","terms":"","formulas":"","examples":"","quotes":"","dialogue":"","quizStyle":"","motion":"","tone":"이 자료에 맞는 말투 한 줄"},"concepts":[{"id":"c1","name":"","full":"","pages":[1],"weight":2,"hook":"","hookType":"착각|숫자|장면|예측|결과|썰|POV","answer":"","what":"","def":"","keep":"","confuse":"","trap":"","exam":"","fun":"","analogy":"","limit":"","how":"","visual":"","motion":"크게|등장만","story":{"who":"","scene":"","twist":"","hook":""},"qs":[문항번호],"span":"첫~끝","count":0}],"skip":[{"p":1,"why":"목차"}]}

자료: ${title || '제목 없음'} (${pageFrom}~${pageTo}쪽)
${part ? `분담: 이 자료(전체 ${part.allFrom}~${part.allTo}쪽)를 설계자 ${part.n}명이 쪽 순서대로 나눠 동시에 설계한다. 너는 ${part.i}번째로 ${part.from}~${part.to}쪽만 맡는다. 아래 글은 맡은 쪽만이다. 맡은 쪽의 개념만 빠짐없이 쓰고(맡은 쪽마다 하나도 놓치지 않게, 최대 ${Math.min(40, (part.to - part.from + 1) * 4)}개), 앞뒤 쪽에서 시작하거나 이어지는 개념은 맡은 쪽에 실제로 나온 내용만 쓴다. title·material·design은 맡은 쪽으로 짐작한 자료 전체 기준으로 쓴다.\n` : ''}${imagePages && imagePages.length ? `첨부한 사진 ${imagePages.length}장은 이 자료의 쪽 사진이다. 첨부 순서대로 ${imagePages.map((p) => '[p.' + p + ' 그림]').join(', ')}. 손글씨·스캔이면 직접 읽어서 내용에 넣는다.\n` : ''}${FIGS(figPages, figRead)}${skipped && skipped.length ? `${skipped.map((p) => 'p.' + p).join(', ')}는 글자도 사진도 없다. 지어내지 말고 다루지 않는다.\n` : ''}${trimmed ? '자료가 길어서 일부 쪽은 끝이 "…(생략)"으로 잘렸다. hard에 한 줄로 적는다.\n' : ''}
<자료>
${material}
</자료>`;
    },

    /* PASS 0 — scanned pages → text, only when they exceed one call's image cap */
    transcribe({ pages, figs }) {
      return `[[TGE1203:OCR]]
첨부한 사진은 학습 자료의 ${pages.map((p) => 'p.' + p).join(', ')}쪽이다(첨부 순서대로 ${pages.map((p) => '[p.' + p + ' 그림]').join(', ')}). 손글씨·스캔일 수 있다.
각 쪽의 글·수식·표를 보이는 그대로 옮겨 적는다. 수식은 $...$, 표는 한 행씩 " | "로 구분, 그림은 [그림: 무엇을 그렸고 이름표가 무엇인지] 한 줄. 읽을 수 없는 부분은 [판독 불가]. 내용을 보태거나 고치지 않는다.
${figs && figs.length ? `${figs.map((p) => 'p.' + p).join(', ')}는 그림·도식·사진이 내용의 대부분인 쪽이다. 그림을 한 줄로 줄이지 말고 [그림: 제목] 다음 줄부터 이름표를 하나씩, 화살표·선이 잇는 관계는 "가 → 나", 그림 속 표는 행마다 " | ", 사진은 [사진: 무엇이 보이는지]와 캡션·사례 설명을 글자 그대로 적는다.\n` : ''}
출력: JSON 하나만. {"pages":[{"p":쪽번호,"text":"옮겨 적은 글"}]}`;
    },

    /* PASS 2 — 숏폼 묶음: 4-6 concepts per call, drawn against the design brief */
    batch({ plan, concepts, source, imagePages, figPages, isFirst, isLast, prevTitles, ocrPages, perPage }) {
      const brief = { title: plan.title, material: plan.material, fun: plan.fun, all: plan.concepts.map((c) => c.id + ' ' + c.name).join(' / ') };
      const hasQs = concepts.some((c) => c.qs && c.qs.length);
      const isList = concepts.some((c) => c.span);
      /* quiz density follows the material: weight-3 concepts with a trap always get one; list items get ~1 per 3-4 */
      const listItems = concepts.reduce((a, c) => a + (c.span ? Math.max(4, +c.count || 6) : 0), 0);
      const traps = concepts.filter((c) => (+c.weight || 2) >= 3 && c.trap).length;
      const quizN = Math.max(1, Math.round(concepts.filter((c) => !c.span).length / 2.5), traps, Math.round(listItems / 3.5));
      const key = plan.material && plan.material.key;
      return `[[TGE1203:BATCH ids=${concepts.map((c) => c.id).join(',')}]]
너는 쇼츠 썰 채널 작가다. 아래 개념마다(= 자료 한 쪽 또는 이어진 몇 쪽마다) 30~40초짜리 세로 쇼츠 한 편을 만든다. 정해진 양식·디자인 틀은 없다. 그 쪽을 읽고 그 쪽만을 위해 처음부터 설계한다.

할 일은 두 가지뿐이다.
1. 썰 준비: 그 쪽에서 읽은 개념을 쉽고 재밌고 자극적인 썰로 풀어 설명한다. 듣는 사람이 "뭐야 이거?" 하고 끝까지 보게. 주인공·사건·반전은 자료의 분야와 그 쪽 내용에서 나온다(설계의 story가 있으면 그것을 살린다). 그 쪽의 정의·조건·수치·사례는 하나도 빼거나 틀리지 않는다. 자료에 없는 사실을 지어내지 않는다(가정 장면은 "만약"으로).
2. 화면 준비: 썰을 장면(beats) 14~20개로 잘게 나눈다. 진짜 쇼츠처럼 2초마다 컷이 바뀐다. 한 문장이 길면 장면 두세 개에 이어서 나눠 싣는다("지난 6일 부산에서 열린" → "부산 브리지 마라톤" → "참가한 대회였는데"). 장면마다
   - cap: 그림 아래쪽에 겹쳐 뜨는 자막 한 줄(≤16자, 말하듯). 핵심어 하나는 ==핵심어==.
   - svg: 그 위 '그림' 칸(정사각형, 화면 폭 꽉 참)에 들어갈 시각 자료를 네가 직접 그린 SVG 하나(viewBox="0 0 360 360"). 그 장면의 말을 가장 잘 보여 주는 것이면 무엇이든: 자료 속 문장이나 표를 캡처한 듯한 화면, 지도·흐름, 차트·그래프, 표, 인물·물건 장면, 반응 캐릭터(이모지 얼굴). 아래 50px은 자막이 겹치니 중요한 것을 두지 않는다. 글자는 크게(18 이상), 적게. 장면이 바뀌면 그림도 바뀐다(같은 그림을 두 장면 넘게 두지 않는다). 앞 그림을 그대로 둘 장면은 svg를 생략한다.
   - big: 그 장면에서 꽂히는 숫자·한 단어가 있으면 그림 위에 크게 띄울 글자(≤8자, 예: "12,000명", "9시간 반"). 없으면 생략.
   - 첫 장면은 "뭐야?" 하게 만드는 사건·원문 한 줄로 열고, 마지막 장면은 반전이나 반응(어이없음·소름·현타)으로 닫는다.
- hook: 화면 맨 위 노란 줄(≤13자), title: 그 아래 흰 줄(≤13자). 두 줄이 이어져 한 문장 제목이 되게("결국 사과문 올렸다는" + "부산 마라톤 근황"처럼). 영상 내내 고정이다.
- keep: 이것만 기억할 한 줄(≤22자, 자료 용어 그대로). lines: 이 쪽 핵심 요약 2줄(각 ≤36자, 화면에는 안 나오고 정리용).
- 말투: 해요체·토스 말투 금지("~예요", "~해요", "~할 수 있어요", "~거든요" 쓰지 않는다). 쇼츠 썰 내레이션처럼 반말 서술형, 자막을 접속형으로 끊어 이어 간다. 예: "지난 6일 부산에서 열린" → "부산 브리지 마라톤" → "1만 2천 명이 참가한 대회였는데" → "이 때문에 새벽 5시부터" → "세 곳의 차량 통행이" → "9시간 반이나 막혔고" → "결국 대회 다음 날" → "사과문까지 올렸다고". 끝맺음은 "~했다고", "~였던 것", "~인 셈". 밈·이모지 남발 금지.
- 비극(재난·사망·파산 피해) 사례는 들뜬 말 없이 담담하게.

${STYLE}
${ocrPages && ocrPages.length ? `- p.${ocrPages.join(', p.')}은 손글씨·스캔을 옮겨 적은 글이다. [판독 불가] 자리는 채우지 않는다.\n` : ''}
숏폼 JSON: {"kind":"concept","c":["개념id"],"hook":"","title":"","keep":"","lines":["",""],"beats":[{"cap":"","svg":"<svg viewBox=\\"0 0 360 360\\" xmlns=\\"http://www.w3.org/2000/svg\\">…</svg>"},{"cap":"","big":"12,000명"},{"cap":"","tone":"red"},…]}
${perPage ? `쪽마다 숏폼 하나(owner 12/9, 100쪽에 100편): 개념마다 pages에 적힌 쪽 하나에 숏폼 하나씩, 쪽 순서대로 만든다. 숏폼마다 "source":{"page":쪽번호}를 넣고 그 쪽에 나온 내용으로 썰을 짠다(앞 편과 인물·사건이 겹치지 않게). 장면은 14~20개(위 교본처럼 한 문장을 잘게 끊는다), svg는 장면 두세 개마다 하나면 된다(나머지 장면은 cap·big·tone만). 정의·사례가 한 줄도 없는 쪽(표지·목차·빈 쪽)은 건너뛴다.` : '개념 하나에 숏폼 하나.'} 확인 문제는 만들지 않는다.

출력: JSON 하나만. {"shorts":[숏폼, …]} 다른 말은 쓰지 않는다. SVG는 JSON 문자열 안에 넣으므로 큰따옴표는 \\" 로, 줄바꿈 없이 한 줄로 쓴다.

<설계>
${JSON.stringify(brief)}
</설계>

<이번에 만들 개념>
${JSON.stringify(concepts.map((c) => ({ id: c.id, name: c.name, full: c.full || undefined, pages: c.pages, weight: c.weight || undefined, hook: c.hook, hookType: c.hookType || undefined, answer: c.answer || undefined, what: c.what, def: c.def || undefined, keep: c.keep || undefined, confuse: c.confuse, trap: c.trap || undefined, exam: c.exam || undefined, fun: c.fun || undefined, analogy: c.analogy, limit: c.limit || undefined, how: c.how, visual: c.visual, motion: c.motion, story: c.story || undefined, qs: c.qs && c.qs.length ? c.qs : undefined, span: c.span || undefined, count: c.count || undefined })))}
</이번에 만들 개념>

<근거 자료>
${source}
</근거 자료>`;
    },

    /* 12/9 owner: 읽는 썰 쇼츠. One page = one call: the page's own writer decides skip / story / pictures / quiz.
       "쉽고 재밌고 자극적인 썰, 초등학생도 이해하게, 일상에서 공감되게, 쪽마다 새로 설계."
       The model never draws: it picks picture parts and fills in their data (the engine draws them). */
    PAGE_STAGES: ['자취방 월세날', '편의점 야간 알바', '동네 치킨집', '학교 앞 떡볶이집', '붕어빵 노점', '중고거래 앱', '세뱃돈과 용돈', '게임 아이템 장사', 'PC방 사장님', '동아리 총무',
      '배달 알바', '영상 채널 운영', '콘서트 티켓팅', '단톡방 정산', '카페 알바와 사장님', '친구한테 빌려준 돈', '학교 매점', '엄마 가계부', '조별 과제', '헬스장 3개월권',
      '카드 수집', '인형뽑기방', '반장 선거', '놀이공원 줄', '휴대폰 요금제', '여행 경비 정산', '축구부 주전 경쟁', '라면 끓이기', '플리마켓 좌판', '택배 상하차',
      '웹툰 연재', '동네 문구점', '분식집 키오스크', '스터디카페 정기권', '버스킹 공연', '냉장고 속 반찬', '운동회 계주', '지하철 환승', '게임 레벨업', '배달비 나눠 내기'],
    PAGE_NAMES: ['민수', '지우', '하준', '서연', '도윤', '유나', '준호', '수아', '태민', '다은', '현우', '채원', '사장님', '막내 알바생', '동네 형', '옆집 누나'],
    /* descriptions, not fill-in templates: a quoted template comes back word for word */
    PAGE_HOOKS: ['썰의 마지막에 벌어진 일을 먼저 말한다(과정은 숨긴다)',
      '썰 속 숫자 두 개를 나란히 붙여 말이 안 되게 만든다',
      '주인공이 처음에 믿은 말을 그대로 적고 물음표를 붙인다',
      '주인공에게 걸린 것을 숫자와 함께 먼저 말한다',
      '반전 장면에서 드러나는 사실을 반쯤만 말한다',
      '첫 장면의 사건을 방금 일어난 일처럼 급하게 전한다',
      '주인공이 한 변명이나 장담을 한마디로 옮긴다',
      '주인공이 남의 말을 안 듣고 저지른 행동을 말한다'],
    /* 12/18 owner: "맨날 2초에 채팅 형식 이렇게 획일화되면 안된다고". The opening picture rotates page by page and is never chat */
    PAGE_OPENS: [['receipt', 'timeline'], ['big', 'vs'], ['gauge', 'list'], ['timeline', 'bars'], ['vs', 'receipt'], ['flow', 'big'], ['bars', 'gauge'], ['list', 'scale'], ['scale', 'flow'], ['line', 'receipt'], ['cast', 'timeline'], ['stack', 'vs']],
    /* no bets and no contests: the judges found every one of them contrived (12/9, 4 of 18) */
    PAGE_PLOTS: ['들통: 숨기던 것이 숫자 때문에 들킨다', '착각: 이득인 줄 알았는데 따져 보니 손해였다', '역전: 망한 줄 알았는데 따져 보니 살았다',
      '속을 뻔: 그럴듯한 말에 넘어가기 직전에 눈치챈다', '다툼: 같은 숫자를 두고 둘의 말이 엇갈린다', '실수: 작은 실수 하나로 일이 커진다', '소문: 다들 믿던 말이 사실은 달랐다',
      '갈림길: 둘 중 하나를 골라야 한다', '추적: 사라진 돈이나 물건의 행방을 쫓는다', '흥정: 값을 깎거나 조건을 따진다',
      '비법: 한 사람만 알던 요령이 밝혀진다', '강행: 말렸는데 밀어붙였다가 일이 난다'],
    PAGE_VOICES: ['3인칭 썰(주인공을 이름으로 부른다. "○○가 ~했음")', '1인칭 썰(주인공이 곧 나. "내가 ~했음")', '목격담(나는 옆에서 본 친구. "내 친구 ○○가 ~했음")'],
    PAGE_FEATS: [['timeline', 'gauge'], ['flow', 'scale'], ['line', 'table'], ['cast', 'receipt'], ['donut', 'list'], ['tree', 'bars'], ['scale', 'timeline'], ['table', 'flow'], ['gauge', 'cast'], ['receipt', 'line']],
    PAGE_CLOSES: ['도장(stamp)을 쾅 찍어 닫는다', '교재 문장(quote)으로 닫는다', '결정적인 숫자 하나(big)로 닫는다', '주인공의 표정(emoji)과 마지막 한마디로 닫는다', '처음과 끝을 맞붙여(vs) 달라진 점으로 닫는다'],
    /* a story that needs a shop gets a different one on every page (left alone, every other page opened a 떡볶이집) */
    PAGE_SHOPS: ['붕어빵 노점', '동네 문구점', '코인 세탁방', '꽃집', '반찬 가게', '중고 서점', 'PC방', '인형뽑기방', '스터디카페', '푸드트럭', '손세차장', '과일 가게', '동네 빵집', '즉석 사진관',
      '자전거 수리점', '동네 헬스장', '보드게임 카페', '만화 카페', '무인 아이스크림 가게', '수제 쿠키 주문 가게', '키링 만드는 공방', '동네 미용실', '중고 옷 가게'],
    /* how it ends: without this nearly every hero "almost lost it and kept it" */
    PAGE_ENDS: ['걸린 것을 아슬아슬하게 지킨다', '걸린 것을 결국 잃고, 왜 잃었는지 뒤늦게 안다', '걸린 것의 일부만 건진다(잃은 만큼을 숫자로 보인다)', '손해인 줄 알았는데 따져 보니 이득이다', '이미 벌어진 손해를 개념으로 되짚어 다음 판을 바꾼다'],
    /* 12/9 tail check: only "would this page's writer skip it?", with the rule of step 0 of page() word for word plus
       one line on blank answer sheets (asked on its own, Haiku took a heading on an empty sheet for a problem 1 time
       in 4; the page's writer never did). The answer decides the ORDER pages are written in (engine skipPass, bridge
       probeTail): a page at the end that has something to learn waits for its turn, so its writer gets the words and
       formulas of the pages before it. What is shown always comes from page(). When that rule changes, change it here too. */
    pageSkip({ n, title, text, hasImage, cut }) {
      return `[[TGE1203:SKIP p=${n}]]
교재 한 쪽을 보고, 이 쪽에 배울 내용이 적혀 있는지만 가린다. 내용을 풀거나 설명하지 않는다.
배울 내용이 없는 쪽이면 {"skip":"이유"}를 출력한다(이유 ≤8자). 건너뛰는 쪽: 표지, 목차, 강의 일정·주차 계획, 부·장 제목만 있는 쪽, 참고문헌, 제목만 있고 풀이 칸이 빈 쪽, 빈 쪽. 그림·도식·그래프·표가 있는 쪽은 글자가 제목 한 줄뿐이어도 건너뛰지 않는다: 그림 속 이름표와 화살표가 배울 내용이다(12/17 owner: 도식 한 장짜리 쪽이 시험에 나왔다).
정의·공식·숫자·사례·문제 중 하나라도 있으면 건너뛰지 않는다. 그때는 {"skip":""}를 출력한다.
제목과 항목 이름만 있고 그 아래가 비어 있는 쪽(풀 자료도 풀이도 없는 답안 칸)은 '문제'가 아니라 '풀이 칸이 빈 쪽'이다. 건너뛴다.
JSON 한 개만 출력한다. 다른 말은 쓰지 않는다.

<이번 쪽>
자료: ${title || '학습 자료'} · p.${n}
${hasImage ? '첨부한 사진이 이 쪽이다. 글자 대신 사진 속 표·그림·도식을 직접 본다. 사진에 배울 내용이 없으면(표지·빈 풀이 칸) skip. 사진에 그림·도식·그래프·표가 있으면 skip하지 않는다.\n' : ''}쪽 내용${cut ? '(앞부분만)' : ''}:
"""
${text}
"""
</이번 쪽>`;
    },
    /* 12/10 owner: "pdf 1쪽에서 개념이 여러개 추출되었을 경우 그 개념수에 맞게 빠지는 개념 없이 쇼츠를 만들어줘. 매우 중요해."
       One short call per few pages, before the series is laid out: the concepts each page holds, one short each.
       The page's writer then gets one concept (page({focus})); the first concept of a page also takes whatever on the
       page belongs to none of the listed concepts, so nothing on the page is left out. */
    /* 12/17 (Astra review): the shorts of one page are written at once and cannot see each other; all three became coupons */
    focusBlock(f) {
      const all = (f.all || []).map((x) => '「' + x + '」').join(', ');
      return `<이 편이 맡은 개념>
이 쪽에는 쇼츠를 한 편씩 따로 받는 개념이 ${(f.all || []).length}개 있다: ${all}. 이 편은 그 가운데 ${f.i + 1}번째, 「${f.name}」 한 편이다.
- name은 「${f.name}」이다. facts·quiz·썰·장면은 이 개념에 관한 것만 담는다. 다른 개념은 저마다 다른 편이 맡으니 이 편에서 풀지 않는다(이 개념을 설명하는 데 꼭 필요하면 이름만 짧게 짚는다).
- 이 쪽의 내용 가운데 이 개념에 속하는 것(정의, 조건, 공식, 예, 숫자, 풀이)은 하나도 빼지 않는다.${f.i === 0 ? '\n- 이 편은 이 쪽의 첫 편이라, 위 목록의 어느 개념에도 속하지 않는 이 쪽의 내용도 함께 맡는다.' : ''}
- 이 쪽은 건너뛰거나 목차로 치지 않는다. 썰로 만든다.
- quiz는 「${f.name}」 자체를 묻는다. 같은 쪽의 다른 개념이나 쪽 전체를 아우르는 비교(예: 두 제도의 차이)는 그 개념을 맡은 편이 묻는다.${f.i > 0 && (f.all || [])[0] ? ` 「${f.all[0]}」의 뜻이나, 그것이 다른 제도와 어떻게 다른지는 첫 편이 이미 묻는다: 이 편은 그 문제를 내지 않고, 「${f.name}」에서만 나올 수 있는 문제(그 개념의 조건·이유·결과·계산)를 낸다.` : ''}${(f.all || []).length > 1 ? `\n- 같은 쪽의 다른 편들도 지금 함께 쓰이고 있어 서로를 못 본다. 편들이 모두 쿠폰·할인·음식 같은 한 가지 이야기가 되지 않도록, 교재가 일상 예를 여럿 들었으면 편마다 다른 예를 쓴다: 이 편은 교재에 나온 순서로 ${f.i + 1}번째 예를 무대로 삼는다(예가 그보다 적으면 다른 편이 쓰지 않을 예를 고른다). 교재에 일상 예가 없으면 이 편의 무대는 「${STAGE_SET[f.i % STAGE_SET.length]}」 가운데 이 개념에 가장 잘 맞는 것으로 고른다.` : ''}
</이 편이 맡은 개념>
`;
    },
    pageConcepts({ title, pages }) {
      const body = pages.map((p) => `<쪽 p=${p.n}>\n${p.text}\n</쪽>`).join('\n');
      return `[[TGE1203:CONCEPTS p=${pages.map((p) => p.n).join(',')}]]
교재 몇 쪽을 받아, 쪽마다 시험에 나올 개념을 쇼츠 한 편씩으로 나눈다. 내용을 설명하지 않고 개념 이름만 적는다.
- 쇼츠 한 편 = 개념 하나: 뜻이 따로 있는 용어, 원리·법칙, 공식, 제도, 절차, 따로 풀어 보이는 예제·문제 하나.
- 한 개념의 조건·예·단위·하위 항목·장단점은 그 개념의 편에 들어가므로 따로 세지 않는다. 짝을 이뤄 견주는 두 말(직렬과 병렬, 수요와 공급)은 쪽이 둘을 각각 정의하면 두 편, 둘의 차이만 다루면 한 편이다.
- 쪽에 정의·공식·사례·문제가 하나라도 있으면 그 쪽의 개념은 최소 1개다. 표지·목차·강의 일정·빈 쪽·참고문헌은 [].
- 이름마다 그 이름을 설명하는 줄(뜻, 공식, 예, 숫자 풀이, 문제)이 그 쪽에 있을 때만 센다. 제목이나 번호 목록에 이름만 적힌 것은 세지 않는다. 그래서 이름만 줄지어 있는 쪽은 이름이 몇 개든 []이다: 목차, 오늘 배울 내용, 학습목표, 강의 일정, 단원 제목, Contents, Agenda, Outline, Objectives. 예: "Agenda / 1. Inflation / 2. Interest rate / 3. Exchange rate" → [].
- 수업 안내뿐인 쪽도 숫자가 있어도 []이다: 성적 배점, 교수·강의실·연락처, 과제 제출일, Q&A, 감사합니다, Syllabus, Grading, References, Thank you.
- 한 개념과 그 개념의 정의·공식·계산식은 한 편이다. 우리말 이름과 영어 이름, 줄임말도 한 편이다. 예: "한계비용(MC)"과 "MC 공식" → ["한계비용(MC)"]. 뜻이 서로 다른 용어는 합치지 않는다.
- 쪽 하나에 많아야 12개. 12개를 넘을 때만 가까운 것끼리 묶는다. 빠뜨리는 개념이 없게 쪽을 끝까지 읽는다.
- 같은 내용을 두 번 세지 않는다. 한 쪽의 두 개념이 결국 같은 말을 하면(예: '파생상품 분류'와 '옵션은 권리를 주는 유일한 계약') 하나로 합친다.
- 이름은 쪽에 적힌 교재 용어 그대로(≤12자), 쪽에 나온 차례대로.
출력: {"p쪽번호":["개념","개념"], ...} 받은 쪽마다 한 줄씩. JSON 한 개만 출력한다.

자료: ${title || '학습 자료'}
${body}`;
    },
    pageBrief(n, seed) {
      /* each list walks with its own stride (coprime with its length), so two pages in a row never share a stage,
         a name, a headline style, an incident, a voice, an opening picture or an ending */
      n = n | 0; seed = Math.abs(seed | 0);
      const at = (L, step, off) => L[Math.abs(n * step + seed + off) % L.length];
      return { stage: [at(this.PAGE_STAGES, 7, 0), at(this.PAGE_STAGES, 7, 13), at(this.PAGE_STAGES, 7, 27)], who: at(this.PAGE_NAMES, 5, 1), hookStyle: at(this.PAGE_HOOKS, 3, 0), open: at(this.PAGE_OPENS, 7, 0),
        plots: [at(this.PAGE_PLOTS, 5, 2), at(this.PAGE_PLOTS, 5, 9)], voice: at(this.PAGE_VOICES, 1, 0), feat: at(this.PAGE_FEATS, 3, 4), close: at(this.PAGE_CLOSES, 2, 1),
        shop: at(this.PAGE_SHOPS, 7, 5), ends: [at(this.PAGE_ENDS, 2, 1), at(this.PAGE_ENDS, 2, 3)] };
    },
    /* ====== 12/10 한 번 호출 v3: 쓰는 대로 화면에 뜨는 순서 (핵심 → 사건 → 첫 장면 → 가르칠 것 → 장면 설계 → 장면) ======
       owner 12/10: "첫 쇼츠는 진짜 순식간에 만들 수 있어야하는거 아냐?" · "한쪽씩 빠르게, 1페이지부터 순서대로".
       The answer is read while it is written (engine pagePass + onPart): the app opens the story as soon as its first
       scene ("open") is finished and fills the rest in as it comes. So what the app needs for the story's first screen
       comes first and is kept short: the concept's name, how many scenes there will be (len: the feed lays out that
       many pages), the quiz (the app lays out the quiz page when the story is handed over), the incident (plot) and the
       headline. Then the first scene. The plan of the other scenes (cuts) is written after it, while the reader is
       already reading. A scene's new terms come with the scene ("w").
       Round 9 (12/10): what the page teaches (facts) moved to the front, before the story is chosen. A story picked
       first kept only the facts it happened to need, and judges found the rest missing or read out as a list; with
       the facts in hand the story is chosen to carry all of them. Price: the first scene comes about a second later.
       Order now: name, easy, facts, len, quiz, ideas, pick, odd, plot, hook, title, open, words, cuts, scenes, keep.
       owner 12/9: "너가 다양하게 미리 준비하는건 최악이야. 매번 설계하게 해야한다니까?" The lists of stages, names, plots
       and endings the engine used to hand out are gone: the page's own plot and cuts decide them.
       The rules are the five-step chain's (rounds 1–4), in one call. One example, of the page's kind, in the same order.
       owner 12/10: "표지는 생략, 목차는 간단하게 정리". A cover is a skip; a contents page (or a lecture schedule) is
       answered with {"toc":[…],"title","lines"} and becomes one calm list card without a quiz (engine briefPage). */
    /* 12/10 round 8, owner: "썰 선정이 제일 중요해" · "획일화되는거 피해야돼". One exemplar per kind of page made every
       story of a numeric PDF the same kind of story (most pages of the owner's PDF got the cookie shop). Now the page's
       kind names a short pool: the exemplar that fits the kind first, then exemplars with other kinds of stories, taken
       in turn by page number. An exemplar that teaches the very concept of the page is never shown (the writer would
       copy it: the break-even test of 12/10 was won by the exemplar, not by the writer). */
    pageShot(n, text) {
      const S = this.SHOTS, by = (id) => S.find((x) => x.id === id), t = String(text || '');
      const codey = /(^|\n)\s*(def |for .* in |while .*:|print\(|#include|public |function |let |const |return |import )/.test(t);
      const asks = /(?:구하|계산하|작성하|풀|답하|산출하)(?:시오|라\b|여라|세요|어라)|얼마(?:인가|일까|인지|입니까)|연습\s*문제|예제\s*\d|문제\s*\d/.test(t);
      const nums = (t.match(/\d[\d,]*(?:\.\d+)?/g) || []).filter((x) => x.replace(/\D/g, '').length >= 2).length;
      const past = (t.match(/1[0-9]{3}년|세기|조선|고려|왕이|임금|전쟁|조약|혁명|반포|창제/g) || []).length;
      const rule = /제\s?\d+\s?조|요건|효력|청약|승낙|취소할|무효|판례|조항|규정한다/.test(t);
      const formula = t.split('\n').some((l) => l.indexOf('=') >= 0 && /[+−×÷\/*]/.test(l));
      /* a page about the rules of a language: the exemplar whose incident turns on a sentence read the wrong way */
      const lang = new Set(t.match(/문법|가정법|시제|동사|주어(?![진지])|목적어|관계대명사|품사|높임법|맞춤법|띄어쓰기|if절|주절|to부정사|분사구문|수동태|형용사|명사절|부사절|접속사|전치사/g) || []).size >= 2 || (t.match(/[A-Z][A-Za-z']*(?:,? [A-Za-z']+){4,}[.?!]/g) || []).length >= 2;   /* whole sentences in English, not a term in brackets */
      n = Math.abs(n | 0);
      const pool = codey ? ['while', 'while', 'saltwater'] : lang ? ['offer', 'offer', 'median'] : asks ? ['saltwater', 'saltwater', 'bep'] : past >= 2 ? ['daedong', 'daedong', 'median'] : rule ? ['offer', 'daedong', 'offer'] : nums >= 8 && !formula ? ['bep', 'market', 'median'] : formula ? ['density', 'bep', 'saltwater'] : ['market', 'median', 'density', 'offer'];
      const body = t.replace(/\s/g, '');
      const same = (x) => { const c = x.card || {}, nm = String(c.name || '').replace(/\s/g, ''); return (nm.length >= 2 && body.indexOf(nm) >= 0) || (c.must || []).filter((m) => m.k && m.k.replace(/\s/g, '').length >= 3 && body.indexOf(m.k.replace(/\s/g, '')) >= 0).length >= 2; };
      for (let i = 0; i < pool.length; i++) { const x = by(pool[(n + i) % pool.length]); if (x && !same(x)) return x; }
      const rest = S.filter((x) => !same(x));
      return rest.length ? rest[n % rest.length] : S[0];
    },
    /* 12/10 round 8b: one exemplar pulled every story into its shape (a mishap from a wrong sum, whatever the page).
       A second exemplar's opening (candidates, pick, telling, headline, first scene) of a different shape and a different
       teller shows that the shape is free. PROMPTS1203.SHOT2 = false turns it off. */
    pageShot2(n, text, first) {
      const S = this.SHOTS, body = String(text || '').replace(/\s/g, '');
      const same = (x) => { const c = x.card || {}, nm = String(c.name || '').replace(/\s/g, ''); return (nm.length >= 2 && body.indexOf(nm) >= 0) || (c.must || []).filter((m) => m.k && m.k.replace(/\s/g, '').length >= 3 && body.indexOf(m.k.replace(/\s/g, '')) >= 0).length >= 2; };
      const order = ['offer', 'bep', 'density', 'median', 'daedong', 'market'];
      n = Math.abs(n | 0);
      for (let i = 0; i < order.length; i++) {
        const x = S.find((y) => y.id === order[(n + i) % order.length]);
        if (x && first && x.id !== first.id && x.open !== first.open && x.out.form !== first.out.form && !same(x)) return x;
      }
      return null;
    },
    shotHead(x) {
      const J = JSON.stringify, c = x.card, o = x.out, s = (o.scenes || [])[0] || {};
      const key = (t) => String(t || '').replace(/[\s=]/g, '');
      const flat = (v, out) => { if (typeof v === 'string') out.push(v); else if (Array.isArray(v)) v.forEach((y) => flat(y, out)); else if (v && typeof v === 'object') Object.keys(v).forEach((k) => { if (k !== 'type') flat(v[k], out); }); return out; };
      const hay = key(flat(s.v, []).concat(s.lines || []).join(' '));
      const w = (c.words || []).filter((t) => { const k = key(String(t).split('=')[0]); return k && hay.indexOf(k) >= 0; }).sort((a, b) => key(String(b).split('=')[0]).length - key(String(a).split('=')[0]).length).slice(0, 3);
      const sc = { v: s.v, lines: s.lines };
      if (w.length) sc.w = w;
      return J({ name: c.name, easy: o.easy, ideas: o.ideas, pick: o.pick, odd: o.odd, plot: o.tell || o.plan, hook: o.hook, title: o.title }).slice(0, -1) + ',\n"open":' + J(sc) + ', …}';
    },
    /* an exemplar in the order a page answer is written in. facts = the card's musts and solution steps; the m/c numbers of
       its cuts become f numbers; each scene carries the terms that first appear in it */
    shotPage(x) {
      const J = JSON.stringify, c = x.card, o = x.out, must = c.must || [], calc = c.calc || [];
      const facts = must.map((m) => (m.k && m.t.indexOf(m.k) < 0 ? m.k + ': ' : '') + m.t).concat(calc);
      const cuts = (o.cuts || []).map((s) => String(s).replace(/\bm(\d+)/g, 'f$1').replace(/\bc(\d+)/g, (a, d) => 'f' + (must.length + (d | 0))));
      const flat = (v, out) => { if (typeof v === 'string') out.push(v); else if (Array.isArray(v)) v.forEach((y) => flat(y, out)); else if (v && typeof v === 'object') Object.keys(v).forEach((k) => { if (k !== 'type') flat(v[k], out); }); return out; };
      const key = (s) => String(s || '').replace(/[\s=]/g, '');
      const words = (c.words || []).map((w) => ({ w, k: key(String(w).split('=')[0]), used: false })).filter((w) => w.k).sort((a, b) => b.k.length - a.k.length);
      /* 12/10 round 7: the first scene carries its own terms (it is on screen before anything else is written); every
         other term of the page is listed once, right after the facts ("words"), and the app puts each where it first appears */
      const scenes = (o.scenes || []).map((s, i) => {
        const hay = key(flat(s.v, []).concat(s.lines || []).join(' ')), here = [];
        if (!i) words.forEach((w) => { if (!w.used && hay.indexOf(w.k) >= 0 && here.length < 3) { w.used = true; here.push(w.w); } });
        const sc = { v: s.v, lines: s.lines };
        if (s.after) sc.after = true;
        if (here.length) sc.w = here;
        return J(sc);
      });
      const rest = (c.words || []).filter((w) => !words.some((x) => x.used && x.w === w));
      /* 12/10 round 8: the line under every scene ("name = easy") is written right after the name, so it is there with the
         first scene; the three candidate stories and the pick come before the plot */
      /* 12/10 round 9: what the page teaches (facts) is written before the story is chosen, so the story is picked to carry all of it */
      const head = { name: c.name, easy: o.easy, facts, len: scenes.length, quiz: o.quiz, ideas: o.ideas, pick: o.pick, odd: o.odd, plot: this.PLOT_STYLE === 'slots' ? o.plan : o.tell || o.plan, hook: o.hook, title: o.title };
      return J(head).slice(0, -1) + ',\n"open":' + scenes[0] + ',\n"words":' + J(rest) + ',"cuts":' + J(cuts.slice(1)) + ',"scenes":[\n' + scenes.slice(1).join(',\n') + '],\n"keep":' + J(o.keep) + '}';
    },
    page({ n, title, text, hasImage, near, prior, learned, formulas, fix, given, focus, open }) {
      const opens = Array.isArray(open) && open.length ? open : ['receipt', 'timeline'];
      const P = this.PART_LINES, shot = this.pageShot(n, text), shot2 = this.SHOT2 === false ? null : this.pageShot2(n, text, shot);
      const parts = Object.keys(P).map((k) => P[k]).join('\n');
      const J = JSON.stringify;
      const gv = given && Array.isArray(given.scenes) && given.scenes.length ? given : null;
      const gk = gv ? gv.scenes.length : 0;
      const needEasy = !!gv && !(gv.head && gv.head.easy);   /* a story begun before round 8: its first answer had no easy yet */
      /* 12/10 round 7: the incident is first told straight through (a slot form let each slot be filled on its own: a customer
         who left got her pen anyway, "나" turned into "민수"). PLOT_STYLE 'slots' keeps the old form for comparison.
         12/10 round 8: the telling no longer has the one fixed order of a mishap (owner: "획일화된 규칙 보다는 가능한 자유롭게"). */
      const plotLine = this.PLOT_STYLE === 'slots'
        ? '- plot: "누가·어디서: … / 건 것: … / 착각: … / 꼬임: … / 풀림: … / 결말: … / 숫자: …" (≤300자). 한 사람에게 벌어지는 한 사건이고, 앞의 여섯 칸이 한 줄기로 이어진다. 한 번 벌어진 일은 뒤에서 말없이 뒤집히지 않는다(가 버린 사람은 돌아왔다는 말이 있어야 다시 나오고, 써 버린 돈과 망가진 물건은 그대로다). 주인공을 \'나\'로 부를지 이름으로 부를지 여기서 정한 대로 끝까지 간다. 숫자 칸에는 사건에 나오는 숫자를 전부, 무엇이 얼마인지 적는다(교재의 숫자는 그대로. 숫자가 없는 사건이면 "없음"). 장면에는 여기 적은 숫자와 그것으로 계산한 값만 나온다.'
        : '- plot: 고른 썰을 처음부터 끝까지 이어서 털어놓은 글(썰 말투로 5~7문장, ≤400자. 문장으로 이어 쓰고 " / "로 끊어 적지 않는다)에 " / 숫자: …"를 붙인 것. 누가 어디서 무슨 일을 겪었고, 일이 어떻게 커졌고, 이 쪽의 개념이 그 까닭을 어떻게 밝혔고(또는 판을 어떻게 뒤집었고), 그래서 걸린 것이 결국 어떻게 됐는지가 차례대로 들어간다. 한 사건이고, 문장마다 바로 앞 문장에서 벌어진 일을 받아서 이어진다. 한 번 벌어진 일은 뒤에서 말없이 뒤집히지 않는다(가 버린 사람은 돌아왔다는 문장이 있어야 다시 나오고, 써 버린 돈과 망가진 물건은 그대로다). 주인공을 \'나\'로 부를지 이름으로 부를지 여기서 정한 대로 끝까지 간다. 장면은 이 글을 차례대로 잘라 쓴 것이라, 여기 없는 사람·돈·사건은 장면에도 없다. 숫자 칸에는 썰에 나오는 숫자를 전부, 무엇이 얼마인지 적는다(교재의 숫자는 그대로. 숫자가 없는 썰이면 "없음"). 장면에는 여기 적은 숫자와 그것으로 계산한 값만 나온다.';
      return `[[TGE1203:PAGE p=${n}]]
${focus ? this.focusBlock(focus) : ''}너는 조회수 터지는 썰 쇼츠 채널의 작가다. 교재 한 쪽을 받아, 릴스를 넘기던 학생이 멈춰서 끝까지 보게 되는 '공부 썰' 한 편으로 바꾼다. 다 보고 나면 초등학교 6학년도 그 쪽을 이해한다. 과목은 무엇이든 될 수 있다.
독자는 이 과목을 처음 보는 학생이고, 이 쪽으로 시험을 본다. 화면은 세로 쇼츠다. 맨 위에 두 줄 제목(hook, title)이 썰 내내 떠 있고, 가운데에 그림 하나, 그 아래에 썰 자막 몇 줄, 맨 아래에 '개념 = 쉬운 말'(name = easy) 한 줄이 붙어 있다. 장면은 영상처럼 저절로 이어지고, 자막은 쇼츠 자막처럼 한 구절씩 차례로 뜨며 목소리가 읽어 준다. 그래서 자막 한 줄은 소리 내어 읽었을 때 입에 붙는 짧은 말이다.
네 답은 쓰는 대로 독자 화면에 뜬다. 그래서 '출력'의 키 순서를 꼭 지킨다: 이 쪽에서 가르칠 것을 먼저 다 잡고(name, easy, facts, len, quiz), 그것을 다 실을 수 있는 썰을 고르고(ideas, pick, odd, plot, hook, title), 첫 장면을 바로 쓴다(open). 그다음 어려운 말의 풀이를 적고(words), 남은 장면을 설계해서(cuts) 쓴다(scenes, keep). 첫 장면은 쓰자마자 독자에게 보여서 고칠 수 없다. 그래서 plot에서 썰의 앞뒤를 다 맞춰 놓고, 뒤 장면은 plot과 첫 장면에 어긋나지 않게 잇는다.

0. 건너뛸 쪽과 목차 쪽
- 배울 내용이 없는 쪽이면 {"skip":"이유"}만 출력한다(이유 ≤8자). 건너뛰는 쪽: 표지, 부·장 제목만 있는 쪽, 참고문헌, 제목만 있고 풀이 칸이 빈 쪽, 빈 쪽. 그림·도식·그래프·표가 있는 쪽은 글자가 제목 한 줄뿐이어도 건너뛰지 않는다: 그림 속 이름표와 화살표가 배울 내용이다(12/17 owner: 도식 한 장짜리 쪽이 시험에 나왔다).
- 목차나 강의 일정(주차 계획)뿐인 쪽이면 썰도 퀴즈도 만들지 않고 {"toc":["큰 주제","큰 주제"],"title":"","lines":["",""]}만 출력한다. toc는 이 자료가 다루는 큰 주제를 실린 차례대로 3~6개로 간추린 것이다(각 ≤16자. 번호·쪽수·주차는 빼고, 항목이 많으면 이어진 것끼리 묶고, 시험·휴강 같은 일정은 뺀다). title은 그 목록의 제목(≤12자), lines는 이 자료가 무엇을 배우는 자료인지 썰 말투로 2줄(한 줄 6~15자)이다.
- 정의·공식·숫자·사례·문제 중 하나라도 있으면 건너뛰지도 목차로 치지도 않고 썰로 만든다(목차의 번호·쪽수·주차는 숫자로 치지 않는다).

1. 가르칠 것 (name, easy, facts, len, quiz): 썰을 고르기 전에 이 쪽을 끝까지 읽어 낸다
- name: 이 쪽의 개념 이름(이 쪽에 적힌 교재 용어 그대로, ≤12자. 이 쪽에 없는 이름을 '앞에서 배운 말'에서 빌려 오지 않는다).
- easy: 화면 맨 아래에 'name = easy'로 썰 내내 붙어 있는 한 줄이다. 그 개념이 무엇인지 초등학생 말로 줄인다(≤20자, '…하는 것', '…인 값'처럼 이름 뒤에 '='로 이어 읽히는 꼴). 뜻은 교재 그대로이고, 어려운 말을 다른 어려운 말로 풀지 않는다.
- facts: 이 쪽에서 시험에 나올 만한 것 전부(3~8개, 풀이 단계가 많은 문제만 10개까지, 각 ≤44자). 정의, 조건, 공식(교재 용어로 한 줄), 구분, 원인과 결과, 핵심 숫자, 표·도식의 칸 이름. 교재 용어와 표·도식·그림 속 이름표(축 끝, 구역, 네 구석의 이름 등)는 「용어」처럼 낫표로 감싸 적는다(12/17: 그림 속 이름이 시험에 나온다). 쪽에 있는 것만 적고, 쪽에 있는 것은 빼지 않는다. 교재의 표현·숫자·단위 그대로 적는다.
  계산이 있는 쪽(예제)과 쪽의 숫자로 풀어야 하는 쪽(문제·자료)은 풀이도 한 줄에 한 단계씩, 구하는 것과 식과 값을 등호로 이어(꼴: "넓이 = 3 m × 4 m = 12 m²") 끝까지 적고 직접 검산한다. 구하라는 것은 다 구한다. 이 쪽에 공식이 없으면 '앞에서 배운 공식'을 쓰고, 확실하지 않은 단계는 적지 않는다. 쪽에 주어지지 않은 값은 0으로 치거나 지어내지 않는다: 주어진 값과 공식으로 거꾸로 구할 수 있으면 구하고(전체가 두 몫의 합이면 한 몫 = 전체 − 다른 몫), 구할 수 없으면 그 단계를 뺀다. 다 구한 값끼리 서로 맞는지도 본다(몫을 더하면 전체가 되는지). 맞지 않으면 교재가 아니라 내 셈이 틀린 것이니 맞을 때까지 고친다.
- len: 이 썰의 장면 수(숫자). facts가 서넛이면 5~6, 대여섯이면 6~7, 일곱을 넘거나 풀이 단계가 많으면 8이고, 내용이 아주 적은 쪽은 4다. 첫 장면(open) 하나와 scenes의 장면을 더한 수이고, 정한 수대로 쓴다.
- quiz: facts 가운데 핵심 관계·공식·계산을 교재 용어로 묻는 4지선다 1개. 보기는 하나에 30자 안쪽으로 짧게 쓴다. 문제만 읽어도 풀 수 있게 필요한 숫자·조건을 문제에 다 적는다. opts의 첫 번째가 정답이고(앱이 섞는다) 오답 3개는 그럴듯하게, why는 한 문장. 용어 이름만 맞히게 하거나 썰 속 지어낸 숫자로 묻지 않는다.

2. 썰 고르기 (ideas, pick, odd, plot, hook, title): 가장 중요한 단계다. 재미는 여기서 정해진다. 정해 둔 무대·줄거리는 없고, 이 쪽만을 위한 썰을 새로 고른다
- ideas: facts를 다 적은 눈으로, 이 쪽의 개념이 실제로 작동해서 누군가 웃거나 울게 되는 순간을 셋 떠올려 한 줄씩 적는다(각 ≤36자, 누가 무엇을 하다 어떻게 됐는지). 셋 다 이 개념이 결과를 가르는 일이다(개념과 상관없는 사고는 후보가 아니다). 대신 무대와 나오는 사람은 셋이 서로 다르다: 같은 개념이 집에서, 가게에서, 학교에서, 길에서, 온라인에서 저마다 어떤 일로 나타나는지 찾는다. pick은 그 가운데 아래 물음에 가장 잘 맞는 것의 번호(1~3)다.
  · 개념에 당하는 일인가: 가장 좋은 썰은 주인공이 이 개념을 몰라도 벌어지는 일이다. 일이 먼저 터지고(안 멈춘다, 남아돈다, 모자란다, 돈이 나간다, 쫓겨난다), 알고 보니 이 쪽의 개념 때문이었다. 공식이나 용어를 잘못 외워서 생기는 일은 시험 얘기와 다를 게 없어서 고르지 않는다. 개념을 빼면 썰이 성립하지 않는다(다른 개념을 넣어도 굴러가면 버린다).
  · facts가 그 일 안에서 다 쓰이는가: 일이 터지고, 커지고, 따지고, 풀리는 고비마다 facts가 하나씩 필요해지는 썰이다. facts 한두 개로만 굴러가고 나머지는 옆에서 따로 읊어야 하는 썰은 고르지 않는다.
  · 진짜 있을 법한가: 친구가 "나 어제 이런 일 있었음" 하고 말해도 믿을 일이다. 나오는 사람은 저마다 제 잇속대로 움직인다(가게 주인은 자기 가게 사정을 알고, 친구는 제 몫을 챙기고, 부모는 부모처럼 말한다). 썰을 굴리려고 그 자리에서 아무도 안 할 말·행동을 시키지 않는다.
  · 내 얘기 같은가: 독자 또래가 이번 달에 겪었거나 옆에서 본 일이고, 돈·물건·시간·자리·약속처럼 손에 잡히는 것이 걸려 있다. 회사·투자·제도 같은 어른의 일은 그 꼴 그대로 또래의 살림으로 줄인다(회사의 재산 → 내 방에 있는 것들과 통장). 또래가 실제로 하지 않는 거래(친구끼리 주식·보험·대출 계약을 맺는 일)를 그대로 시키지 않고, 꼴이 같은 또래의 거래로 바꾼다(예약금을 걸고 나중에 그 값에 살 권리를 잡아 두는 일, 미리 돈을 내고 받는 선주문, 빌려주고 덤을 얹어 받는 돈). 다만 쪽이 특정한 때·회사·사건을 다루면 다른 무대로 옮겨 심지 않고 아래 '쪽의 성격에 맞춘다'를 따른다.
  · 한 줄로 말했을 때 다음이 궁금한가: 말이 안 되는 숫자, 뒤집힌 결과, 억울한 사정처럼 제목이 될 한 방이 있다.
  · 숫자가 있는 쪽이면 교재의 숫자를 그대로 쓸 수 있는가.
- odd: 고른 썰을 친구한테 말한다고 치고, 듣는 사람이 '에이, 누가 그래' 할 대목을 하나 찾아 어떻게 고칠지 적는다(≤50자, 꼴: '…면 억지 → …'). 그 자리에서 아무도 안 할 말·행동, 또래가 만질 수 없는 큰돈, 까닭 없이 맞아떨어지는 우연, 그 사람이 알 수 없는 사실 가운데 가장 약한 고리 하나다. 없다고 넘기지 않고 꼭 하나 찾는다. plot은 고친 대로 쓴다.
- 썰의 꼴은 정해져 있지 않다. 그 순간에 맞는 꼴을 쪽마다 새로 잡는다: 내가 겪은 썰일 수도, 전해 들은 근황일 수도, 둘이 서로 맞다고 우기는 썰, 따지러 갔다가 되레 당하는 썰, 억울하게 당하다 뒤집는 썰, 궁금해서 직접 해 본 썰, 잘나가다 한 방에 꺾이는 썰일 수도 있다. 썰을 굴리는 힘도 착각 하나가 아니다(욕심, 억울함, 궁금증, 자존심, 귀찮음). '이미 나온 편'과는 무대도 꼴도 겹치지 않게 한다.
- 쓰지 않는 틀: 시험·숙제·발표에서 이 내용을 틀리거나 맞히는 일, 내기, 상과 벌, 누가 설명해 주는 것을 듣기만 하는 일, 꿈·상상, 먹을 것을 걸거나 한턱내는 결말. 어떤 개념을 넣어도 굴러가서 개념과 썰이 따로 논다. 교재의 숫자·자료가 틀렸다거나 서로 안 맞는다는 것도 반전으로 삼지 않는다(안 맞아 보이면 내 셈을 다시 한다).
${plotLine}
  · 주인공은 이 개념이 정하는 결과를 제 몫으로 받는 사람이다. 교재에서 그 값이 누구의 것인지(주인, 돈을 댄 사람, 빌려준 사람, 사는 사람, 일한 사람), 그 규칙이 누구를 묶는지를 읽고, 그 자리에 선 독자 또래나 독자가 잘 아는 처지의 사람을 세운다. 그 값을 엉뚱한 사람의 몫으로 돌리지 않는다(돈을 댄 사람에게 갈 돈으로 알바비를 주지 않는다). 한 곳에서 이어진 한 때에 벌어지고, 나오는 사람은 주인공과 상대 한 사람까지다. 다만 교재가 가르는 두 쪽(빌려준 쪽과 돈을 댄 쪽, 사는 쪽과 파는 쪽)은 서로 다른 두 사람으로 세운다.
  · 누가 잘못 믿어서 벌어지는 썰이면, 그 믿음은 이 과목을 배운 적 없는 사람이 살면서 저절로 갖게 되는 생각이다(겉보기로 어림한 것, 한쪽만 본 것, 늘 그래 왔으니 이번에도 그럴 거라는 것). 공식을 거꾸로 외웠거나 용어를 헷갈린 것처럼 배운 사람만 할 수 있는 착각, 아무도 안 믿을 말은 안 된다. 그 믿음에서 나오는 행동도 그 처지의 사람이 실제로 할 법한 일이다(그럴 거라고 장담한다, 그만큼만 준비한다, 따지러 간다). 표기·철자·단위 같은 형식 실수는 썰이 되지 않는다. 예제·문제는 풀이에서 가장 흔히 빠뜨리거나 거꾸로 하는 단계가 썰이 된다.
  · 결말은 개념을 적용한 결과로 걸린 것이 결국 어떻게 됐는지다(받았다, 잃었다, 지켰다, 돌려줬다). 열어 두지 않고, 우연으로 끝내지 않고, 앞에서 벌어진 일과 어긋나지 않는다. 결말에서 오가는 돈·물건은 앞에서 실제로 있던 것이다(낸 적 없는 돈은 돌려받지 못하고, 못 준다던 것은 사정이 바뀌어야 준다).
  · 숫자가 있는 쪽은 교재의 숫자를 그대로 쓸 수 있는 썰이다. 지어 넣는 숫자(돈, 개수, 날짜)는 꼭 필요한 만큼만(표 하나를 채울 때가 아니면 3개까지), 작고 쉽게 잡고 직접 검산한다. 표·식에 들어가는 숫자는 썰이 끝날 때까지 그대로다. 돈을 써 버려서 그 숫자와 따로 노는 두 번째 장부가 생기게 하지 않는다(써 버리기 전에 바로잡는 썰이 안전하다). 실제 회사·통계·법·역사·과학 사실은 지어내지 않는다.
  · 머릿속에서 썰을 처음부터 끝까지 실제로 벌어지는 일로 그려 본 다음에 적는다. 주인공이 지금 무엇을 가졌고 무엇을 아는지를 따라가며, 앞뒤가 어긋나는 곳과 실제로는 될 수 없는 일을 없앤다.
  쪽의 성격에 맞춘다
  · 실제 있었던 일을 다루는 쪽(역사, 판례, 기업·실험의 실제 사례): 무대를 오늘로 옮기지 않는다. 썰은 그때 그 자리에서 벌어진다. 주인공은 그 일을 몸으로 겪는 평범한 한 사람이고(그 마을 농민 집 막내, 그 관청의 말단, 그 가게 점원, 그 재판의 당사자), 지어낸 사람이라 이름 대신 처지로 부른다. 쪽에 적힌 배경의 불편이 그 사람에게 닥치는 데서 시작해, 쪽의 차례(배경 → 한 일 → 반대·어려움 → 결과)를 그 사람의 살림으로 따라간다. 위에서 벌어진 일(새 법, 반대, 결과)도 고비마다 그 사람에게 무엇이 달라졌는지로 닿게 한다(그 집이 낼 몫이 얼마가 됐는지, 그 사람이 얼마나 기다려야 했는지). 말투는 오늘의 썰 말투 그대로이고, 썰을 푸는 목소리가 곁말로 오늘의 것에 빗댄다('요즘 말로 …', 한 편에 두세 번). 그때의 사실(연도·제도·숫자·실존 인물이 한 일)은 쪽 그대로만 말한다. 실존 인물에게 하지 않은 말·행동을 시키지 않고, 지어 넣는 숫자는 쪽의 규칙을 그 사람에게 적용한 값뿐이다(1결당 12두면 반 결인 집은 6두). ideas의 세 후보는 그 일을 서로 다른 자리에서 겪는 세 사람이다.
  · 회사·기관·통계·실험의 숫자를 다루는 쪽(실제 회사든, 교재가 연습용으로 세운 회사든): 그 이름·숫자·단위를 그대로 쓴다. 다른 가게로 옮겨 심거나 단위를 바꾸지 않는다. 주인공은 그 숫자에 제 몫이 걸린 작은 사람이다(그 회사 주식을 몇 주 산 또래, 그 회사에 돈을 빌려준 사람, 그 가게 알바생, 그 통계를 믿고 계획을 짠 학생). 계산 단계 하나하나가 그 몫이 늘거나 줄어드는 사건이 된다(번 돈에서 무엇이 먼저 빠져나가는지를 하나씩 알게 된다). 회사 전체의 돈을 주인공 한 사람의 돈처럼 쓰지 않는다. ideas의 세 후보는 그 숫자에 저마다 다른 몫이 걸린 세 사람이다.
  · 예제·문제·숫자로 계산해 보이는 사례: 문제의 상황이 생활에서 그대로 벌어질 수 있으면 그 상황이 썰이다(회사의 숫자로 셈하는 문제는 바로 위 항목대로 그 회사에 제 몫이 걸린 사람의 썰이다). 걸린 것은 그 계산값으로 정해지는 몫·돈 그 자체다(다른 빚·내기를 따로 지어 붙이지 않는다). 문제의 답은 썰에서 눈에 보이는 일로 벌어진다. 답이 먼저 터지고(통장에 찍힌다, 저울이나 계기에 뜬다, 상대가 적어 둔 것을 내민다, 해 보니 그만큼만 된다) 풀이가 그 숫자가 왜 나왔는지를 밝히는 썰이 가장 좋다. 어림으로 믿은 값대로 일을 벌였다가 눈앞의 결과가 달라서 따져 보게 되는 썰도 된다. '하려던 순간에 공식이 떠올라서'처럼 머릿속에서 저절로 바로잡히는 썰은 쓰지 않는다. 결말은 바른 풀이의 값대로 걸린 것이 어떻게 됐는지다. 문제의 값은 그 크기에 맞는 실제 물건·돈으로 옮기고(2 kg이면 정말 그만한 무게의 물건), 문제의 조건(단위가 붙은 값, '마찰이 없는' 같은 가정)은 사람이 입으로 말하지 않고 썰을 푸는 목소리가 곁말로 붙인다. 교재의 항목을 뜻이 다른 것으로 바꿔 부르지 않는다(늘어난 양을 갚을 빚이라고 하지 않는다).
  · 말과 글의 규칙을 다루는 쪽(문법, 표현, 표기, 번역): 그 규칙이 뜻을 가르는 순간이 썰이다. 같은 문장을 한 사람은 이 뜻으로, 다른 사람은 저 뜻으로 알아들어 일이 꼬인다. 그 문장은 배우는 그 말로, 교재에 나온 꼴 그대로 나온다. 그 말로 된 문장을 실제로 받게 되는 자리여야 한다(외국인 친구의 메시지, 해외 사이트의 안내문, 게임·앱의 알림, 노래 가사. 한국 친구끼리 까닭 없이 그 말로 문자를 보내지 않는다). 첫 장면(open)에서 주인공이 그 문장을 받고(그림에 원문 그대로), 잘못 알아들어서 약속·자리·물건을 놓칠 뻔한다. 돈 계산을 따로 지어 넣지 않는다. 규칙의 나머지 조건(형태, 예외)도 같은 사람이 보낸 다음 문장에서 하나씩 나온다.
  · 용어가 여럿 나오는 쪽(종류, 구분, 항목을 갈래지은 쪽): 한 썰이 흘러가는 차례대로 용어가 하나씩 필요해지게 짠다. 주인공이 가진 것·겪는 일이 그 갈래마다 하나씩 걸리게 하고, 갈래를 줄줄이 읊기만 하는 장면은 만들지 않는다.
- hook(≤15자)과 title(≤12자): 두 줄이 이어져 쇼츠 제목 하나가 되고, 썰이 끝날 때까지 화면 맨 위에 떠 있다. 두 줄이 같은 말을 되풀이하지 않는다(한 줄이 벌어진 일이면 다른 줄은 걸린 것이나 뒤집힌 결과다). 지나가다 이 두 줄만 보고도 누구에게 무슨 일이 났는지 그려져서 멈추게 되는 제목이다. 이 썰의 가장 센 한 방(말이 안 되는 숫자, 뒤집힌 결과, 걸린 것)을 넣되 답은 다 말하지 않는다. hook 끝에 이모지 1개를 붙여도 된다. 결말과 어긋나지 않고, 이 쪽에 없는 내용으로 낚지 않는다.

3. 낱말 풀이와 장면 설계 (words, cuts): 첫 장면을 쓴 다음에 적는다
- words: 이 과목을 처음 보는 학생이 모를 말을 전부 \"용어 = 쉬운 말\"로 적는다(4~10개. 쉬운 말은 초등학생 말로 ≤16자이고 그 용어의 실제 뜻이다). facts에 나온 교재 용어, 표·식의 칸 이름, 약어(무엇의 줄임인지 풀어서)가 다 들어가고, 짝을 이루는 용어(큰 쪽과 작은 쪽, 사는 쪽과 파는 쪽)는 둘 다 적는다. 쉽게 풀다가 다른 용어의 뜻으로 바꾸지 않는다. 일상 낱말은 적지 않는다. 앱이 그 말이 처음 나오는 장면 아래에 작은 낱말 풀이로 띄운다.
- cuts: 둘째 장면부터 마지막 장면까지의 설계(len − 1줄). 장면마다 한 줄 "역할 · 부품 · f번호 · 그 장면에서 벌어지는 일"(f1이 facts의 첫째다. 가르치는 것이 없는 장면은 번호 칸을 뺀다).
  · 장면마다 plot의 일이 하나씩 벌어진다. 누군가 무엇을 하고(내민다, 열어 본다, 세어 본다, 재 본다, 따진다, 받아친다, 찾아낸다), 가르치는 내용은 그 일로 드러난 것으로 나온다: 세어 보니 그 값이었다, 상대가 내민 종이에 그 조건이 적혀 있었다, 해 보니 그렇게 됐다. '벌어지는 일' 칸에는 설명할 내용이 아니라 누가 무엇을 해서 무엇이 드러나는지를 적는다. 풀이만 이어지는 장면이 둘 연달아 나오면 썰이 죽는다. 그렇다고 장면을 채우려고 plot에 없는 사건을 새로 지어내지는 않는다: 썰에 자리가 없는 facts는 이미 벌어진 일에 견주어 한두 줄로 알려 준다.
  · 썰 장면: 벌어진 일을 벌어진 차례대로 싣는다. 일이 커지는 장면이 까닭(답)보다 먼저 나온다.
  · 알고 보니 장면: 왜 그렇게 됐는지를 까 보인다. 썰 속의 물건·숫자에 교재의 용어와 공식을 하나씩 붙여 가며 밝힌다. 썰에 바로 나오지 않는 facts(반대 경우, 다른 종류, 예외, 배경 사실)도 여기서 썰 속의 것과 견주어 알려 준다: 이 일이 그 가운데 어느 쪽인지를 밝히는 식이다(우리 줄은 한 줄이라 직렬, 옆 반처럼 나란히 서면 병렬). 교재 문장을 썰과 상관없이 끼워 넣지 않고, 그것을 보여 주려고 무대를 옮기거나 새 사람·새 사건을 만들지 않는다.
  · 쉬운 풀이 장면(한 편에 한 번, 앞쪽에): 썰 초반, 둘째나 셋째 장면에서 '개념 = 쉽고 재밌는 한마디'를 장면 하나를 통째로 써서 보여 준다(꼴: 포지셔닝 맵 = 우리 브랜드가 손님 머릿속 어디쯤 있는지 찍은 지도). 사건이 터진 바로 뒤, 그 말이 썰에서 처음 필요해지는 자리다. 부품은 term이고 w는 name, easy는 초등학생 말로 줄인 뜻, like에는 누구나 아는 것에 빗댄 웃긴 한마디를 적는다. 글은 사전 말투가 아니라 썰을 푸는 목소리 그대로다(그 말이 썰 속에서 무엇을 가리키는지). 이 장면까지만 봐도 그 개념이 무엇인지 감이 와야 한다. 이름만 들어도 아는 쉬운 개념이면 like 없이 짧게 넣는다.
  · 마지막 장면: 걸린 것이 결국 어떻게 됐는지. 요약이 아니라 결말이다.
  · facts의 모든 번호가 어느 장면엔가 들어간다(한 장면에 1~2개, 표나 가지치기로 견줄 때만 3개). 풀이 단계는 하나도 빠짐없이 실린다(한 장면에 1~3단계). 값만 나오고 그 값이 어떻게 나왔는지 없는 장면은 없다.
  · 핵심 그림을 먼저 정한다. 이 썰의 주인공은 그림이다. 이 쪽의 개념이 어떤 꼴의 관계인지 보고, 그 관계가 한눈에 보이는 그림 하나를 골라 cuts의 한 장면에 싣는다. 한 값이 다른 값을 따라 변하면(비례·반비례, 시간이 갈수록, 절반씩) line이고, 점은 교재의 식·규칙에 숫자를 넣어 직접 계산한 3~6개다. 두 값이 만나거나 갈리는 관계(본전이 되는 점, 따라잡는 때, 남고 모자람이 바뀌는 값)는 선 두 개를 같은 가로 눈금에서 계산해 line 하나에 그린다. 처음 값에서 더하고 빼서 결과가 나오면 receipt, 전체가 몫으로 나뉘거나 양쪽 합이 같으면 stack·donut, 두세 값의 크기를 견주면 bars, 비율 하나면 gauge다. 수량이 아니라 차례·갈래·관계가 내용이면 timeline·flow·tree·table·range·parse·cast 가운데 그 꼴에 맞는 것이다.
  · 나머지 부품은 그 장면의 숫자·관계·순서를 그림만 봐도 알 수 있게 하는 것으로 고른다. 같은 부품은 한 번만 쓴다(eq·code만 두 번까지. 첫 장면에 쓴 부품도 센다). 수량(크기·비율·변화·계산)을 다루는 쪽은 그래프(bars, line, donut, stack, gauge)를 하나 이상 꼭 넣되, 그래프는 개념이 가르는 수량을 보여 줄 때만 그린다(교재의 숫자, 교재의 식으로 계산한 값, 썰에서 개념을 적용해 나온 값). 썰을 굴리려고 지어 넣은 곁가지 돈(물건값과 가진 돈)만 견주는 그래프는 그리지 않고, 수량을 다루지 않는 쪽(역사, 법, 말과 글의 규칙)에는 그래프를 억지로 넣지 않는다. 그런 쪽은 관계가 한눈에 보이는 부품을 둘 이상 쓴다. 쪽에 작은 표나 구간·종류 목록이 있으면 table·range·tree로 통째로 한 번 보여 준다. 코드가 있는 쪽은 code를, 문장·조문을 뜯어보는 쪽은 parse를 쓴다.
  · 앞 장면에서 한 일·가진 것·아는 것과 뒤 장면이 어긋나지 않는다. 앞에 없던 돈·사람·물건이 뒤에서 갑자기 나오지 않는다.

4. 장면 쓰기 (open과 scenes)
- open은 쇼츠의 첫 3초다. 인사도 배경 설명도 없이, 제목에서 바로 이어지는 일 한가운데서 시작한다. 누구에게 무슨 일이 터졌고 무엇이 걸렸는지가 숫자와 함께 보이고, 마지막 줄에서 다음 장면이 궁금해진다. 부품은 이 쪽에서는 ${opens.join(' 또는 ')} 가운데 이 순간을 가장 잘 보여 주는 것으로 고른다. 첫 장면에 chat(대화)은 절대 쓰지 않는다: 쇼츠마다 첫 화면이 달라야 한다. 예시의 첫 장면 부품도 따라 하지 않는다.
- scenes는 cuts와 같은 개수·순서·부품으로 쓴다. 설계에 없는 사람·돈·사건을 새로 만들지 않는다.
- 누군가에게 실제로 벌어진 일처럼 쓴다. 썰을 푸는 목소리는 처음부터 끝까지 하나다(내가 겪은 썰이면 '나', 전해 들은 썰이면 끝까지 같은 이름. chat의 "me"는 주인공의 말에만 붙인다). 까닭을 밝히는 장면도 그 목소리 그대로, 썰 속의 물건·숫자를 들고 말한다. 인물도 썰 속 물건도 없이 내용만 설명하는 장면은 실패다.
- 틀린 믿음은 주인공의 생각으로만 나오고 사실처럼 말하지 않는다.
- facts는 하나도 빠뜨리지 않는다. 교재 용어는 글이나 그림에 글자 그대로 한 번은 나오고, 쉬운 말로 먼저 보여 준 다음에 이름을 붙인다(한 장면에 새 용어는 2개까지). 쉽게 바꾸다 뜻을 바꾸지 않고, 교재가 구분하는 두 말을 한 낱말로 뭉개지 않고, 비슷하지만 다른 것에 교재 용어를 붙이지 않는다(일정 기간 흐른 양을 지금 남은 양이라고 하지 않는다).
- w: 첫 장면(open)에 나오는 교재 용어마다 "용어 = 쉬운 말"을 open에 적는다(쓰자마자 화면에 뜨는 장면이라 words보다 먼저 필요하다). 뒤 장면은 words에 적은 풀이가 뜨므로 w를 쓰지 않고, words에 없는 어려운 말을 새로 쓰게 된 장면에만 w를 붙인다. ==로 감싼 말이 교재 용어면 words나 그 장면의 w에 꼭 있다.
- 공식과 규칙은 왜 그런지를 한 줄로 반드시 말하고, 공식의 항마다 그것이 무엇인지 쉬운 말을 붙인다. 계산값이 처음 나올 때는 그 값이 나온 식이 숫자와 함께 글이나 그림에 나온다. 식에 들어가는 값은 그 식보다 먼저 썰에 나와 있다(누가 쟀다, 말했다, 어디에 적혀 있다). 처음 보는 값이 식 안에서 불쑥 나오지 않는다. 예제·문제는 풀이를 처음부터 끝까지 푼다: 썰에 틀린 셈이 나오면 식으로 먼저 보여 주고(eq에 "bad":true), 어디서 틀렸는지 짚은 뒤 바르게 푼다(한 장면에 한 단계, 단계마다 왜 그렇게 하는지 한 줄). 풀이의 값은 그 값이 나온 식과 함께 실린다. 답이 썰에서 먼저 터진 경우(계기에 찍힌 숫자, 통장에 남은 돈)에는 그 값이 앞 장면에 먼저 나와도 되고, 풀이 장면이 그 값이 왜 나왔는지를 식으로 밝힌다.
- 숫자에는 단위를 붙인다. 한 장면에 새로 나오는 숫자는 3개까지다(숫자가 많은 자료는 table·receipt로 한 번 보여 주고 글에서는 필요한 숫자만 짚는다). 모든 계산은 직접 검산하고, 썰 속 숫자와 사정은 처음부터 끝까지 앞뒤가 맞는다. 그림 속 숫자·이름은 그 장면의 글과 같다. 썰 속의 예(코드, 문장, 식)는 교재에 나온 꼴 그대로 쓴다.
- 장면마다 독자가 새로 알게 되는 것이 하나씩 있다. 마지막 장면은 걸린 것이 결국 어떻게 됐는지로 닫는다. 마지막 '#' 줄은 이 쪽의 개념을 12자 안으로 말한 것이다(요령·다짐이 아니다).
- 실제 재난·사망 같은 비극이 나오면 들뜬 말 없이 담담하게 쓴다.
- 다 쓴 뒤 keep(시험 전에 볼 한 줄, ≤40자, 교재 용어·공식 그대로)을 적는다.
글 쓰는 법: 쇼츠 내레이션이다. 썰을 빠르게 읽어 주는 목소리가 자막 한 줄에 한 호흡씩 던진다고 생각하고 쓴다
- 말투는 썰 푸는 반말이고 끝말을 섞는다(…했음, …인 거임, …라고 함, …했다는 것, …였던 것, …인 셈, …거든). 같은 끝말이 세 줄 연달아 나오지 않게 하고, 문장을 줄마다 끊지 말고 다음 줄로 넘긴다(…했는데, …더니, …길래, …라서). "~요", "~니다", "~해 보자", "알아볼까?", "정리하면" 같은 선생님 말투는 쓰지 않는다.
- 줄거리만 적으면 요약이지 썰이 아니다. 썰에는 푸는 사람의 반응이 섞인다(어이없음, 억울함, 민망함, 통쾌함). 장면마다 한 줄은 그 순간의 반응이나 속마음이고, 벌어진 일은 눈에 보이게 적는다(연락이 왔다고 하지 말고 뭐라고 왔는지, 놀랐다고 하지 말고 그래서 어떻게 했는지). 같은 일도 이렇게 다르다. 요약: '버스를 놓쳤음 / 다음 차는 20분 뒤 / 그래서 지각함'. 썰: '정류장까지 미친 듯이 뛰었는데 / 버스가 내 코앞에서 문을 닫음 / 기사님이랑 눈까지 마주쳤거든 / 근데 그냥 출발하심 / (다음 차는 무려 20분 뒤)'.
- 글은 썰이고 교재는 그림에 있다. 교재의 정의·공식 문장은 그림(term, eq, quote, table, parse)에 싣고, 글은 그것이 썰 속에서 무슨 뜻인지를 주인공의 물건과 숫자로 말한다. 용어로만 된 공식이나 교재 문장을 자막 한 줄로 옮겨 적지 않는다(숫자를 넣은 짧은 셈 한 줄은 된다).
- 숫자 앞에는 그 숫자가 큰지 작은지 알려 주는 말을 붙인다(무려, 고작, 단, 딱, 자그마치). 사람이 한 말은 그 사람 말버릇대로 따옴표에 넣고, 교재 용어는 등장인물의 입이 아니라 썰을 푸는 목소리가 붙인다.
- lines: 한 장면에 3~6줄. 한 줄은 6~15자(띄어쓰기 포함 최대 18자, 식 한 줄은 끊지 않고 조금 길어도 된다). 줄마다 새로 벌어지는 일이나 새로 알게 되는 것이 하나 들어 있고, 앞줄을 되풀이하는 줄은 없다. 숫자가 넷 이상 들어가는 긴 식은 그림(eq·receipt·table)에 싣고 글에는 그 결과만 적는다.
- 줄 맨 앞 표시: "!" 결정타(빨강, 12자 이내, 장면에 최대 1줄, 한 편에 3번까지) · "~" 전환(노랑: 근데, 문제는, 알고 보니) · "#" 꼭 기억할 한 줄(크게, 12자 이내, 한 편에 1~2번) · 줄 전체를 (괄호)로 감싸면 작은 혼잣말·드립.
- 핵심어는 ==핵심어==로 감싼다(장면에 1개, 조사는 빼고 단어만).
- 가운데 장면은 마지막 줄을 궁금한 데서 끊어 다음 장면으로 넘기게 하고, 맨 마지막 장면은 교훈이 아니라 담담한 한마디나 드립으로 닫는다.
- 드립과 밈(ㄹㅇ, 실화냐, ㅋㅋ)은 한 편에 1~2번. 욕설·비하·실존 인물 금지.
- $ \\ ^ 같은 수식 기호를 쓰지 않는다. 곱하기 ×, 나누기 ÷, 빼기 −. 돈과 단위는 교재 표기 그대로(썰의 무대에 맞춰 바꾼 단위는 그 단위로 통일한다).
- 이 지시문과 부품 설명, 예시에 나오는 문구·숫자·무대를 가져다 쓰지 않는다. 이 쪽만의 말로 새로 쓴다.
그림
- 장면마다 그림 부품 v 하나. 그림은 꾸밈이 아니라 정보다. 그 장면의 숫자·관계·순서가 그림만 봐도 보이고, 그림마다 새로 보이는 것이 하나 있다. 바로 앞 장면의 그림과 같은 숫자만 다시 보여 주지 않는다.
- 글에서 두 숫자를 견주거나 값이 변했다고 말하는 장면은 그 숫자를 그래프로 그린다(글로만 견주지 않는다). 그래프에는 그 장면의 답이 적힌다: bars의 gap에 두 값의 차이나 배수를, line의 mark나 cross에 만나는 점·꺾이는 점을, donut의 center에 전체를 적는다. 그래프에 넣는 숫자는 교재의 숫자, 교재의 식으로 계산한 값, 썰에서 이미 나온 숫자다. 그래프를 그리려고 새 숫자를 지어내지 않는다.
- eq에는 그 장면의 숫자를 넣고 항 아래 이름표에 그것이 무엇인지 적는다. bars·scale·donut·stack의 숫자에는 단위를 붙인다. receipt·table에 0인 줄이나 뜻 없는 합계 줄을 넣지 않는다. flow·timeline은 실제로 벌어진 차례 그대로다. scale·bars는 크기가 다른 숫자가 있을 때만, gauge는 숫자로 된 비율이 있을 때만, tree는 종류가 둘 이상 갈릴 때만, cast는 둘 사이에 오가는 것(돈·물건·약속)이 그 장면의 내용일 때만 쓴다. 기분·체면은 그림으로 재지 않는다.
- "after":true 를 붙이면 글이 먼저 뜨고 그림이 마지막에 터진다(답이 그림에 있는 장면에). 마지막 장면의 그림에는 결과를 담는다(전과 후, 결과 표, 교재 문장, 마지막 대화).

부품 목록 (글자 수를 넘기지 않는다)
${parts}

출력: JSON 하나만. 설명·코드블록 없이. 키는 이 순서 그대로 쓴다.
{"name":"","easy":"","facts":["",""],"len":6,"quiz":{"q":"","opts":["정답","오답","오답","오답"],"why":""},"ideas":["","",""],"pick":1,"odd":"","plot":"","hook":"","title":"","open":{"v":{"type":"${opens.join('|')}"},"lines":["",""],"w":["용어 = 쉬운 말"]},"words":["용어 = 쉬운 말"],"cuts":["역할 · 부품 · f1 · 누가 무엇을 해서 무엇이 드러나는지"],"scenes":[{"v":{"type":"…"},"lines":["",""]},{"v":{"type":"…"},"lines":[""],"after":true}],"keep":""}

<예시>
다른 과목의 예시다. 쪽의 내용이 어떻게 썰이 되고, 설계의 한 줄이 어떻게 한 장면이 되는지, 말맛과 형식만 본다. 무대·인물·사건·문구는 가져다 쓰지 않고, 썰의 꼴도 이 쪽에 맞는 것으로 새로 잡는다.
예시 쪽 내용: ${J(shot.page)}
${this.shotPage(shot)}
${shot2 ? (this.SHOT2 === 'full' ? `또 다른 과목의 예시다. 위 예시와 썰의 꼴이 다르다. 이 쪽의 썰은 이 둘과도 다른, 이 쪽에 맞는 꼴이다.\n예시 쪽 내용: ${J(shot2.page)}\n${this.shotPage(shot2)}\n` : `또 다른 과목의 예시 앞부분이다(썰 고르기와 첫 장면까지만 보이고 facts·len·quiz는 줄였다). 위 예시와 썰의 꼴이 다르다. 이 쪽의 썰은 이 둘과도 다른, 이 쪽에 맞는 꼴이다.\n예시 쪽 내용: ${J(shot2.page)}\n${this.shotHead(shot2)}\n`) : ''}</예시>

<이번 쪽>
자료: ${title || '(제목 없음)'} · p.${n}${near && near.prev ? ` · 앞 쪽은 "${near.prev}"` : ''}${near && near.next ? ` · 다음 쪽은 "${near.next}"` : ''}
(앞 쪽에서 나온 말이라도 이 쪽에 나오면 다시 쉽게 푼다. 다음 쪽 내용은 미리 설명하지 않는다.)
${learned && learned.length ? `앞에서 배운 말: ${learned.join(' · ')} (이 쪽에 다시 나오면 같은 뜻으로 쓰고, 이 쪽 계산에 이름이 필요하면 이 이름을 쓴다)\n` : ''}${formulas && formulas.length ? `앞에서 배운 공식: ${formulas.join(' · ')} (이 쪽 계산에 필요하면 이 공식을 그대로 쓴다)\n` : ''}${prior && prior.length ? `이미 나온 편: ${prior.join(' | ')} (이 편들과 무대·썰의 꼴·걸린 것이 겹치지 않게 짜고, 제목을 같은 낱말로 시작하거나 끝내지 않는다. quiz도 괄호 속 이미 나온 문제와 같은 것을 묻지 않는다)\n` : ''}${hasImage ? (String(text || '').replace(/\s/g, '').length < 40 ? '첨부한 사진이 이 쪽이다. 글자 대신 사진 속 표·그림·도식을 직접 읽고, 거기 적힌 이름표(칸 이름)와 숫자를 facts에 적어 썰에 그대로 쓴다. 사진에 배울 내용이 없으면(표지·빈 풀이 칸) skip. 사진에 그림·도식·그래프·표가 있으면 skip하지 않는다.\n' : '첨부한 사진이 이 쪽이다. 글보다 그림·표에 내용이 많다. 사진 속 표·도식의 이름표(칸 이름)와 숫자를 직접 읽어 facts에 적고, 썰 속 물건·돈·사람에 하나씩 짝지어 그대로 쓴다. 독자는 사진을 보지 못한다: 사진 속 위치(가운데 화살표, 왼쪽 칸)로 가리키지 말고, 그 관계를 그림 부품으로 다시 그려 보여 준다.\n') : ''}${fix ? (/^용어 빠짐/.test(fix) ? `앞서 쓴 답에서 ${fix}. 이 용어들은 시험에 나온다: 하나씩 facts에 넣고, 썰의 장면 글이나 그림에 글자 그대로 한 번씩 나오게 다시 쓴다(모자라면 장면을 하나 늘린다).\n` : `앞서 쓴 답에서 계산이 맞지 않았다: ${fix}. 숫자를 처음부터 다시 검산해서 쓴다.\n`) : ''}쪽 내용:
"""
${text || '(글자 없음)'}
"""
${gv ? `<이미 나간 부분>
이 쪽의 썰은 앞부분이 이미 독자 화면에 나갔다. 아래에 적힌 것과 장면 ${gk}개는 글자 하나 바꿀 수 없다.
${J(gv.head || {})}
이미 나간 장면(1~${gk}번, 1번이 open이다):
${gv.scenes.map((s) => J(s)).join(',\n')}
이어서 쓴다: ${gk + 1}번째 장면부터 마지막 장면까지만 쓴다${gv.slots ? `(이 썰은 모두 ${gv.slots}장면이다)` : ''}. 같은 주인공·사건·말투·숫자를 그대로 잇고, 이미 쓴 부품은 다시 쓰지 않고(eq·code만 두 번까지), 위에 그래프(bars, line, donut, stack, gauge)가 아직 없고 숫자가 있는 쪽이면 남은 장면에 그래프를 하나 이상 넣고, 이미 푼 낱말은 다시 적지 않는다. 위에 facts·words·cuts 가운데 없는 것이 있으면 먼저 적고 쓴다. 마지막 장면은 걸린 것이 어떻게 됐는지로 닫는다.
이번 출력은 {"facts":[…],"words":[…],"cuts":[…],"scenes":[${gk + 1}번째 장면부터 …],${needEasy ? '"easy":"",' : ''}"keep":""} 하나다(위에 이미 있는 facts·words·cuts는 다시 적지 않는다). name, ${needEasy ? '' : 'easy, '}len, quiz, ideas, pick, plot, hook, title, open은 적지 않는다.
</이미 나간 부분>
` : ''}</이번 쪽>`;
    },
    /* ====== 12/10 round 9: 검수 한 번 ======
       A second, small call that reads the finished story against the page and rewrites only the scenes that trip a reader:
       things that do not add up from scene to scene, wrong sums and terms, a term thrown without its easy words, a picture
       that disagrees with its lines. Round 8's judges named the first of these in 5 of 12 stories. held = how many of the
       story's first scenes the reader already has (they stay as they are). */
    review({ n, text, story, held }) {
      const J = JSON.stringify, s = story || {};
      const sc = (Array.isArray(s.scenes) ? s.scenes : []).filter((x) => x && typeof x === 'object');
      const rows = sc.map((x, i) => (i + 1) + ' ' + J({ v: x.v, lines: x.lines, w: Array.isArray(x.w) && x.w.length ? x.w : undefined }));
      const words = (Array.isArray(s.words) ? s.words : []).join(' · ');
      return `[[TGE1203:REVIEW p=${n}]]
너는 공부 썰 쇼츠의 검수자다. 교재 한 쪽과, 그 쪽으로 쓴 썰(장면 묶음)을 받는다. 독자가 걸려 넘어질 곳을 찾아서 그 장면만 다시 쓴다. 잘된 장면은 건드리지 않고, 고칠 곳이 없으면 없다고 답한다.

찾는 것 (심각한 차례)
1. 앞뒤가 안 맞는 곳. 줄거리와 장면을 처음부터 따라가며 누가 무엇을 가졌고 무엇을 했고 무엇을 아는지 센다. 낸 적 없는 돈이 돌아온다, 못 준다던 것을 까닭 없이 준다, 한 번 왔다던 연락이 다른 내용으로 또 나온다, 같은 사람이 다른 사람이 된다, 첫 장면에 걸린 것이 결말에 없다, 걸린 것이 왜 그렇게 끝났는지 까닭이 없다, 같은 숫자가 장면마다 다르다, 식에 쓰인 숫자·조건이 그 앞까지 썰에 나온 적이 없다(어디서 온 값인지 그 장면이나 앞 장면에 한 줄로 먼저 말한다), 무엇을 가리키는지 알 수 없는 줄이 있다.
2. 틀린 것. 식, 합계, 막대, 글 속 계산을 전부 직접 다시 계산한다. 교재와 다른 정의·숫자, 엉뚱한 것에 붙인 교재 용어, 맞는 값에 붙은 "bad":true, 주인공의 틀린 생각인데 사실처럼 적힌 줄(틀린 생각은 '…인 줄 알았음'처럼 생각으로 적는다).
3. 풀이 없이 던진 말. 교재 용어가 처음 나오는 장면에 쉬운 말이 없고 아래 '낱말 풀이'에도 없다.
4. 그림과 글이 다르다. 그림 속 숫자·이름이 글과 다르거나, 그림이 강조한 칸이 글이 말하는 칸과 다르다.
5. 썰이 끊긴 장면. 교재 문장만 읊고 썰 속 사람·물건이 없는 장면은 썰 속 물건을 들고 말하게 고친다. 교재 쪽의 핵심(정의, 공식, 구분)인데 썰에 한 번도 안 나온 것이 있으면 가장 잘 맞는 장면에 한 줄로 넣는다.

고치는 법
- 고칠 장면만 통째로 다시 쓴다(많아야 4장면). 줄거리, 주인공, 걸린 것, 숫자는 바꾸지 않는다. 어긋난 장면을 줄거리와 다른 장면에 맞춘다.${held ? `\n- ${held}번째 장면까지는 독자가 이미 봤다. 그 장면은 고치지 않고 뒤 장면을 거기에 맞춘다.` : ''}
- lines: 원래 썰의 말투 그대로다(썰 푸는 반말, 한 장면 3~6줄, 한 줄 6~15자·최대 18자). 줄 맨 앞 "!"는 결정타(장면에 한 줄), "~"는 전환, "#"은 꼭 기억할 한 줄, 줄 전체를 (괄호)로 감싸면 곁말이다. ==핵심어==는 장면에 하나.
- v: 그림은 그대로 두거나, 같은 type의 같은 꼴에서 값만 고친다. 그림을 안 고치는 장면에는 v를 적지 않는다.
- w: 그 장면에서 새로 풀어 줄 말이 있으면 ["용어 = 쉬운 말"](쉬운 말 ≤16자).
- 취향으로 고치지 않는다. 위 다섯 가지에 걸리는 것만 고친다.

출력: JSON 하나만. 설명·코드블록 없이.
고칠 곳이 없으면 {"ok":true}
있으면 {"fix":[{"i":장면 번호,"why":"무엇이 문제였나(≤30자)","lines":["",""]}]} (그림을 고친 장면에는 "v":{…}를, 풀이를 더한 장면에는 "w":[…]를 더한다)

<교재 쪽>
"""
${text}
"""
</교재 쪽>

<썰>
제목: ${s.hook || ''} / ${s.title || ''}
개념 줄(모든 장면 맨 아래에 붙어 있다): ${s.name || ''} = ${s.easy || ''}
줄거리: ${s.plot || ''}
낱말 풀이(그 말이 처음 나오는 장면 아래에 뜬다): ${words}
장면
${rows.join('\n')}
</썰>`;
    },
    /* ====== 12/10 쪽마다 4단계: ① 해부 → ② 설계 → ③ 집필 → ④ 검수·수정 (전부 Haiku, 쪽당 10원 안) ======
       owner 12/10: "위 채팅에서 내가 말한 것들 다시 검토해서 반영하도록 엔진 하이쿠 에이전트 기법 설계해줘" ·
       "모든 개념 및 과목들에 맞아야 해. 특정 과목에만 잘 맞게 설계하면 안돼" · "10점 만점에 9점 받을 때까지".
       What the owner said over the whole chat, and where it lives now:
         "도파민, 재미가 제일 중요해" · "자극적인 썰, 비유가 핵심"           → ② an event in which the concept itself happens; the hero acts on the usual mistake (card.trap) and pays for it
         "놓치는 내용 없게 해" · "왜 기초자산의 정의는 뺀거야?"               → ① must (nothing dropped), ② every must in a scene, the engine checks both
         "각 공식이 뭘 의미하는지, 왜 저런 공식을 썼는지 부분부분마다"         → ① why for every item, ③ says it in the scene
         "유동자산이 뭔데?"                                                  → ① words, shown as footnotes where a term first appears
         "너가 다양하게 미리 준비하는건 최악이야. 매번 설계하게 해야한다니까?" → ② is a design call of its own for every page: three candidate events, one picked with its reason,
                                                                              then the scenes. The engine holds no list of stages, plots or endings.
         "특정 과목에만 잘 맞게 설계하면 안돼"                                → no money/shop rules, examples from eight subjects, parts for code/sentences/ranges
         "문제를 잘 풀 수 있고 기말고사에서 높은 점수"                         → ① calc (checked solution), ③ one step a scene with its why, quiz solvable on its own
       Why ② is its own call: asked to design and write in one answer, Haiku took the frame that fits any concept (an exam
       with a prize, a bet) and filled the middle with term lists. Why ④: one writer cannot see its own holes. */
    PLOT_STYLE: 'tell',
    PART_LINES: {
      big: 'big {"type":"big","n":"36.5도","t":"정상 체온"} 숫자 하나의 충격. n은 단위까지 붙인 진짜 숫자(≤8자, 말은 안 된다), t ≤14자, 나쁜 숫자면 "bad":true',
      chat: 'chat {"type":"chat","msgs":[{"who":"엄마","t":"학원비 벌써 다 썼니?"},{"who":"나","t":"그게... 사정이 있어","me":true}]} 대화로 사건을 보여 준다. 2~4개, t ≤22자, 주인공 말에 "me":true. who는 누구인지 보이는 말로',
      vs: 'vs {"type":"vs","a":{"e":"🐢","t":"거북이","d":"느려도 꾸준함"},"b":{"e":"🐇","t":"토끼","d":"빠른데 낮잠"},"win":"a"} 둘을 맞붙인다. t ≤8자, d ≤14자, win은 생략 가능',
      bars: 'bars {"type":"bars","title":"같은 운동화, 다른 값","items":[{"l":"정가","n":15,"t":"15만 원"},{"l":"되팔 때","n":60,"t":"60만 원"}],"hi":1,"gap":"4배"} 막대그래프: 크기 비교. 2~5개, l ≤7자, n은 숫자, t는 단위 붙인 값(≤8자), hi는 강조할 막대(0부터). gap은 견주는 두 값의 차이나 배수(≤8자, 직접 검산. 없으면 생략)',
      line: 'line {"type":"line","title":"한 주 구독자 수","pts":[100,200,300,400,800],"labels":["1주","2주","3주","4주","5주"],"u":"명","end":"2배"} 꺾은선그래프: 한 값이 다른 값을 따라 어떻게 변하나(오르내림, 비례·반비례, 절반씩). 점 3~8개, pts는 숫자, u는 그 단위(≤4자, 점이 6개 이하면 점마다 값이 찍힌다), 떨어지는 그래프면 "bad":true. 축 이름은 "x":"시간","y":"거리"(≤6자), 한 점을 짚으려면 "mark":{"i":2,"t":"꺾이는 점"}(i는 0부터). 두 값이 만나거나 갈리는 관계는 선 두 개로 그린다: "pts2":[…](pts와 같은 가로 눈금에서 계산한 같은 개수의 값),"names":["선1 이름","선2 이름"],"cross":"만나는 점의 이름"(≤10자),"zones":["만나기 전 구역","만난 뒤 구역"](각 ≤6자, 나쁜 쪽 앞에 !를 붙인다: ["!모자람","남음"])',
      donut: 'donut {"type":"donut","items":[{"l":"잠","n":8,"t":"8시간"},{"l":"학교","n":7,"t":"7시간"},{"l":"나머지","n":9,"t":"9시간"}],"center":"24시간"} 원그래프: 전체에서 차지하는 몫. 2~4개, n은 숫자, t는 단위 붙인 값(≤8자), center는 전체(≤6자)',
      stack: 'stack {"type":"stack","cols":[{"t":"한 달 용돈","items":[{"l":"저축","n":2,"t":"2만"},{"l":"쓴 돈","n":8,"t":"8만"}]}]} 쌓은 기둥: 전체가 무엇으로 이루어졌나. 기둥 1~2개(두 기둥이면 키를 견준다. 양쪽 합이 같다는 관계는 키가 같은 두 기둥으로 보여 준다), 기둥마다 2~4칸, l ≤8자, n은 숫자',
      eq: 'eq {"type":"eq","parts":[{"t":"간 거리","s":"이동 거리"},"÷",{"t":"걸린 시간","s":"시간"},"=",{"t":"빠르기","s":"속력"}]} 공식·계산. 항마다 t(크게 보임, ≤10자)와 s(그 아래 작은 이름표, ≤13자)를 짝지어, 한쪽은 교재 용어나 단위 붙인 숫자, 다른 쪽은 그것이 무엇인지 쉬운 말로 적는다. "100" 같은 항에도 s를 붙인다. 항은 2~5개. 주인공이 착각대로 한 틀린 셈을 보여 줄 때는 "bad":true(틀린 셈이라는 표시와 빨간 줄이 그어진다)',
      flow: 'flow {"type":"flow","steps":[{"e":"🌱","t":"씨앗","d":"물과 햇빛"},{"e":"🌿","t":"새싹"},{"e":"🌻","t":"꽃"}]} 순서·단계·원인과 결과. 2~5개, t ≤10자, d ≤14자. 끝에서 처음으로 되돌아가는 순환이면 "loop":true',
      list: 'list {"type":"list","title":"환불받는 조건","items":["영수증이 있을 것","7일이 안 지났을 것"],"mark":"check"} 조건·체크. 2~5개, 각 ≤18자, mark는 check|x|num',
      table: 'table {"type":"table","cols":["거리","요금"],"rows":[["10km까지","1,400원"],["50km까지","2,000원"]],"hi":1} 작은 표. 열 2~4개, 행 2~5개, 칸 ≤10자(열이 4개면 ≤8자)',
      receipt: 'receipt {"type":"receipt","title":"분식집 하루 장부","rows":[["판 돈","50만"],["재료 값","−20만"]],"total":["남은 돈","30만"]} 계단 그래프로 그려지는 장부: 처음 값에서 더하고 빼서 결과가 나오는 계산(줄마다 막대가 앞 줄이 끝난 자리에서 이어진다). 줄 2~5개, 첫 줄은 처음 값, 더하는 값은 +, 빼는 값은 −를 붙이고 total은 줄들의 합(직접 검산)',
      scale: 'scale {"type":"scale","a":{"t":"찬성","n":"12명"},"b":{"t":"반대","n":"9명"},"heavy":"a"} 저울. t ≤6자, n ≤7자, heavy는 a|b|even',
      range: 'range {"type":"range","title":"물의 상태","segs":[{"l":"얼음","to":"0℃"},{"l":"물","to":"100℃"},{"l":"수증기"}],"at":1} 구간·문턱(등급 컷, 세율 구간, 온도 구간). 2~5칸, l은 그 구간의 이름·값(≤8자), to는 그 구간이 끝나는 경계(≤8자, 마지막 칸은 생략), at은 강조할 칸(0부터)',
      quote: 'quote {"type":"quote","t":"교재 문장을 글자 그대로 (≤70자)"} 교재 원문 한 줄. 뜻이 완결된 문장일 때만 쓴다',
      parse: 'parse {"type":"parse","t":"나는 어제 학교에 갔다","marks":[{"w":"어제","s":"때를 알려 줌"},{"w":"갔다","s":"지난 일을 나타냄"}]} 문장·조문·정의 한 줄을 뜯어본다. t는 그 문장(≤60자), marks 1~3개: w는 문장 속 토막(글자 그대로), s는 이름표(≤12자)',
      code: 'code {"type":"code","lines":["total = 0","for n in [1, 2, 3]:","    total = total + n"],"hi":2,"out":"6"} 코드 2~6줄(한 줄 ≤30자, 들여쓰기 그대로). hi는 강조할 줄(0부터), out은 실행 결과(≤20자, 없으면 생략)',
      term: 'term {"type":"term","w":"이자","easy":"돈을 빌린 값으로 더 얹어 주는 돈","like":"친구 충전기 빌려 쓰고 사 주는 음료수"} 쉬운 풀이 장면에만 쓴다(한 편에 한 번). w는 풀 말(≤12자), easy는 초등학생 말로 푼 뜻(≤22자), like는 누구나 아는 것에 빗댄 한마디(≤22자). 교재에 영어 이름이 있으면 "en"(≤24자)',
      cast: 'cast {"type":"cast","items":[{"e":"👑","t":"왕","d":"명령하는 쪽"},{"e":"🛡️","t":"신하","d":"따르는 쪽"}],"links":["세금 바침"]} 인물·대상의 관계. 2~3개, t ≤6자, d ≤8자, links는 사이마다 하나(≤8자)',
      gauge: 'gauge {"type":"gauge","v":82,"t":"82%","l":"배터리 잔량","bad":false} 위험도·비율 계기판. v는 0~100',
      timeline: 'timeline {"type":"timeline","ev":[{"t":"월요일","l":"주문 버튼 누름"},{"t":"목요일","l":"택배 도착"}]} 시간 순서. 2~5개, t ≤6자, l ≤14자',
      quad: 'quad {"type":"quad","x":{"t":"만족도","lo":"매우 불만족","hi":"매우 만족"},"y":{"t":"충성도","lo":"낮음","hi":"높음"},"corners":{"tl":"인질","tr":"사도","bl":"테러리스트","br":"용병"},"curves":[{"l":"지역전화","bend":0.05},{"l":"병원","bend":0.3},{"l":"자동차","bend":0.85}],"areas":[{"l":"비경쟁 영역","at":"tl"},{"l":"심한 경쟁","at":"br"}],"me":{"x":0.8,"y":0.3,"l":"나"}} 두 축 위의 지도(사분면·포지셔닝 맵·두 변수 그래프). 교재 그림에 가로축·세로축이 있으면 표 대신 반드시 이것으로 그림을 다시 그린다. 모서리 이름(≤6자)은 교재 그림 그대로, curves의 bend는 0(왼쪽 위로 붙음)~1(오른쪽 아래로 붙음), me는 썰 속 인물의 자리(0~1)',
      tree: 'tree {"type":"tree","root":"동물","kids":[{"e":"🐕","t":"포유류","d":"새끼를 낳음"},{"e":"🐍","t":"파충류","d":"알을 낳음"}]} 분류·종류. 2~5개, t ≤8자, d ≤12자'
    },
    READ_SKIP: `배울 내용이 없는 쪽이면 {"skip":"이유"}만 출력한다(이유 ≤8자). 건너뛰는 쪽: 표지, 목차, 강의 일정·주차 계획, 부·장 제목만 있는 쪽, 참고문헌, 제목만 있고 풀이 칸이 빈 쪽, 빈 쪽. 그림·도식·그래프·표가 있는 쪽은 글자가 제목 한 줄뿐이어도 건너뛰지 않는다: 그림 속 이름표와 화살표가 배울 내용이다(12/17 owner: 도식 한 장짜리 쪽이 시험에 나왔다).
정의·공식·숫자·사례·문제 중 하나라도 있으면 건너뛰지 않는다. 제목과 항목 이름만 있고 그 아래가 비어 있는 쪽(풀 자료도 풀이도 없는 답안 칸)은 '문제'가 아니라 '풀이 칸이 빈 쪽'이다. 건너뛴다.`,
    /* the designer's menu: what each part is for. The writer then gets the full line (PART_LINES) of the parts the design picked.
       No "term" card here: a dictionary card makes a lecture scene, and the engine already puts a footnote where a term first appears. */
    PART_MENU: 'big 말이 안 되는 숫자 하나 · quad 두 축 지도(사분면·포지셔닝, 교재 그림에 축이 있으면 이것) · chat 대화 · vs 둘을 맞붙임 · bars 크기 비교 · line 변화, 두 선이 만나는 점 · donut 전체 속의 몫 · stack 전체가 무엇으로 이루어졌나(기둥 둘이면 전과 후) · eq 공식과 그 계산 · flow 순서, 원인과 결과, 되풀이 · list 조건·체크 · table 경우 나누기, 결과 표 · receipt 더하고 빼는 계산서 · scale 저울(어느 쪽이 큰가) · range 구간·문턱 · quote 교재 문장 그대로 · parse 문장·조문 뜯어보기 · code 코드와 실행 결과 · cast 인물·대상의 관계 · gauge 비율·위험도 · timeline 시간 순서 · tree 분류·종류',
    SHOTS: [
    { id: 'density', kind: '공식', open: 'vs',
      page: '밀도(density): 물질의 질량을 부피로 나눈 값. 밀도 = 질량 ÷ 부피 (단위 g/cm³). 물의 밀도는 1 g/cm³이며, 물보다 밀도가 작은 물체는 물에 뜨고 큰 물체는 가라앉는다. 예) 질량 9,000 g, 부피 10,000 cm³인 수박의 밀도는 0.9 g/cm³.',
      card: { kind: '공식', name: '밀도', core: '물에 뜨느냐는 얼마나 무거우냐가 아니라 같은 부피에 질량이 얼마나 들었느냐(밀도)로 정해진다',
        must: [
          { k: '밀도', t: '밀도 = 질량 ÷ 부피 (단위 g/cm³)', easy: '부피 1 cm³에 든 질량, 빽빽한 정도', why: '크기가 다른 물체도 같은 부피로 맞춰 견주려고 나눈다' },
          { k: '물의 밀도', t: '물의 밀도는 1 g/cm³', easy: '뜨고 가라앉는 기준선은 1', why: '물에 넣으니까 물이 기준이 된다' },
          { k: '', t: '물보다 밀도가 작은 물체는 물에 뜨고 큰 물체는 가라앉는다', easy: '물보다 덜 빽빽하면 뜨고 더 빽빽하면 가라앉는다', why: '더 빽빽한 쪽이 아래로 내려간다' },
          { k: '0.9', t: '질량 9,000 g, 부피 10,000 cm³인 수박의 밀도는 0.9 g/cm³', easy: '수박은 물보다 조금 덜 빽빽하다', why: '' }],
        words: ['밀도 = 같은 부피에 든 질량(빽빽한 정도)', '질량 = 물질의 양(g으로 잰다)', '부피 = 차지하는 공간의 크기'],
        calc: ['수박의 밀도 = 9,000 ÷ 10,000 = 0.9 g/cm³'],
        trap: '무거우면 가라앉는다고 믿는다(사실은 질량이 아니라 밀도가 정한다)',
        shape: '둘을 나눈 값이 기준보다 작으냐 크냐로 결과가 갈린다' },
      out: { ideas: ['수박이 뜨냐 가라앉냐로 형이랑 우기다 계곡물에 넣어 본 나', '같은 크기 병인데 꿀만 유독 묵직해서 놀란 마트 알바생', '힘 빼면 뜬다는 말을 안 믿다 수영장 물만 먹은 동생'], pick: 1, why: "무거운 수박은 뜨고 가벼운 조약돌은 가라앉아 '무거우면 가라앉는다'는 믿음이 눈앞에서 깨지고, 잃을 수박이 썰 안에 있다. 교재 숫자(9,000 g, 10,000 cm³)를 그 수박에 그대로 쓸 수 있다. 수영장은 질량과 부피를 숫자로 잴 수 없어 버림",
        odd: '9kg 수박을 까닭 없이 물에 던지면 억지 → 식히려고 계곡물에 담가 두려던 것으로',
        form: '형이랑 우기다 직접 해 본 썰',
        plan: '누가·어디서: 여름 계곡에 놀러 간 나와 형 / 건 것: 2만 원짜리 수박 / 착각: 9kg이나 되니 돌처럼 가라앉는다 / 꼬임: 수박은 떠내려가고 50 g쯤 되는 조약돌은 가라앉음 / 풀림: 건진 수박의 부피를 넘친 물로 재서(10 L = 10,000 cm³) 질량을 나누니 밀도가 0.9 g/cm³로 물(1)보다 작아서 뜬 것 / 결말: 수박을 그물에 넣어 바위에 묶어서 담가 둠 / 숫자: 수박 2만 원·질량 9,000 g·부피 10,000 cm³·밀도 0.9, 조약돌 약 50 g·밀도 약 2.5, 물의 밀도 1',
        tell: '형이랑 계곡에 놀러 가서 무려 2만 원짜리 수박을 식히려고 물에 담그려는데, 형이 그거 떠내려간다고 말림. 9kg이나 되는 게 뜰 리가 없다고 코웃음 치고 그냥 내려놨더니 수박은 둥둥 떠서 하류로 흘러가고, 형이 옆에서 던진 고작 50 g쯤 되는 조약돌만 꼬르륵 가라앉았음. 쫓아가는데 형이 뜨고 가라앉는 건 무게가 아니라 얼마나 빽빽하냐(밀도)가 정한다고 소리침. 바위에 걸린 수박을 건져서 물을 꽉 채운 아이스박스에 눌러 담가 보니 물이 딱 10 L, 그러니까 10,000 cm³ 넘쳤고, 가게에서 잰 9,000 g을 그 부피로 나누니 0.9 g/cm³로 물(1)보다 작았음. 형이 찾아보니 돌은 2.5쯤이라 가라앉을 수밖에 없었던 것. 수박은 이번엔 그물에 넣어 바위에 꽁꽁 묶어서 담가 둠. / 숫자: 수박 2만 원·질량 9,000 g·부피 10,000 cm³(넘친 물 10 L)·밀도 0.9 g/cm³, 조약돌 약 50 g·밀도 약 2.5 g/cm³, 물의 밀도 1 g/cm³',
        lesson: '뜨고 가라앉는 건 무게가 아니라 밀도가 정한다',
        map: ['밀도 = 질량 ÷ 부피 → 수박과 조약돌이 얼마나 빽빽한지 견주는 값', '물의 밀도 1 g/cm³ → 뜨고 가라앉는 기준선', '작으면 뜨고 크면 가라앉음 → 떠내려간 수박과 바닥의 조약돌', '수박 0.9 g/cm³ → 9,000 g ÷ 10,000 cm³'],
        cuts: ['사건 · vs · 형이 떠내려간다고 말리는데도 9kg 수박을 계곡물에 내려놓자 수박이 떠내려감', '꼬임 · scale · 180배쯤 무거운 수박은 뜨고 형이 던진 조약돌은 가라앉는 걸 보고 쫓아감', '쉬운 풀이 · term · m1 · 쫓아가는데 형이 무게가 아니라 빽빽한 정도(밀도 = 질량 ÷ 부피)라고 소리침', '재 보기 · flow · 건진 수박을 물 꽉 채운 아이스박스에 눌러 담가 넘친 물 10 L로 부피를 잼', '계산 · eq · m4,c1 · 가게에서 잰 질량 9,000 g을 방금 잰 부피로 나눠 보니 0.9 g/cm³', '풀림 · bars · m2,m3 · 물의 밀도 1과 견주니 수박은 뜨고, 형이 찾아본 돌(2.5쯤)은 가라앉을 수밖에', '결말 · quote · m3 · 수박을 그물에 넣어 바위에 묶어서 담가 둠'],
        easy: '같은 부피에 든 질량(빽빽한 정도)', hook: '9kg 수박이 도망감 🍉', title: '계곡 추격전의 전말', keep: '밀도 = 질량 ÷ 부피, 물(1 g/cm³)보다 작으면 뜬다',
        scenes: [
          { v: { type: 'vs', a: { e: '🧑', t: '형', d: '그거 떠내려간다' }, b: { e: '😤', t: '나', d: '9kg인데 뜨겠냐' } }, lines: ['형이랑 계곡에 놀러 간 날', '무려 2만 원짜리 수박을', '식히려고 물에 담그려는데', '형이 떠내려간다고 말림', '코웃음 치고 그냥 내려놨는데', '!3초 뒤 수박이 출발함'] },
          { v: { type: 'scale', a: { t: '수박', n: '9,000 g' }, b: { t: '조약돌', n: '약 50 g' }, heavy: 'a' }, lines: ['수박은 둥둥 떠서 하류로 가는데', '옆에서 형이 던진 조약돌은', '고작 50 g쯤인데 바로 꼬르륵', '수박이 180배쯤 무거운데?', '(슬리퍼 신고 추격 시작)', '~범인은 무게가 아니었음'] },
          { v: { type: 'term', w: '밀도', en: 'density', easy: '같은 부피에 든 질량, 빽빽한 정도', like: '같은 가방에 책을 꽉 채운 정도' }, lines: ['쫓아가는데 형이 뒤에서 소리침', "'무게 말고 빽빽한 정도라고!'", '크기가 다른 것끼리 견주려면', '같은 부피로 맞춰 봐야 해서', '질량을 부피로 나누는 건데', '이 값의 이름이 ==밀도=='] },
          { v: { type: 'flow', steps: [{ e: '🧊', t: '물 꽉 채움', d: '아이스박스에' }, { e: '🍉', t: '수박을 꾹', d: '끝까지 눌러 담금' }, { e: '🪣', t: '넘친 물 10 L', d: '= 10,000 cm³' }] }, lines: ['바위에 걸린 수박을 겨우 건졌는데', '형이 부피를 재 보자는 거임', '물 꽉 채운 아이스박스에', '수박을 꾹 눌러 담갔더니', '넘친 물이 딱 10 L', '(넘친 만큼이 수박의 부피)'] },
          { v: { type: 'eq', parts: [{ t: '9,000 g', s: '수박의 질량' }, '÷', { t: '10,000 cm³', s: '수박의 부피' }, '=', { t: '0.9 g/cm³', s: '수박의 밀도' }] }, lines: ['이제 나눠 볼 수 있게 됨', '질량은 가게 저울로 9,000 g', '부피는 넘친 10,000 cm³', '질량을 부피로 나누면', '!밀도 0.9 g/cm³', '(1 cm³에 고작 0.9 g꼴)'] },
          { v: { type: 'bars', title: '밀도 견주기(g/cm³)', items: [{ l: '수박', n: 0.9, t: '0.9' }, { l: '물', n: 1, t: '1' }, { l: '조약돌', n: 2.5, t: '약 2.5' }], hi: 0 }, lines: ['물에 넣었으니 물이 기준인데', '==물의 밀도==는 1 g/cm³', '수박은 0.9라 1보다 작아서 뜸', '형이 찾아보니 돌은 2.5쯤', '!1보다 크면 가라앉음'] },
          { v: { type: 'quote', t: '물보다 밀도가 작은 물체는 물에 뜨고 큰 물체는 가라앉는다' }, lines: ['수박은 이번엔 그물에 넣어서', '바위에 꽁꽁 묶어 담가 둠', '#뜨고 말고는 밀도', '(형은 과학 시간에 안 잤던 것)'] }],
        quiz: { q: '질량 600 g, 부피 500 cm³인 물체의 밀도는 얼마이고, 물(밀도 1 g/cm³)에 넣으면 어떻게 되는가?', opts: ['1.2 g/cm³, 가라앉는다', '1.2 g/cm³, 물에 뜬다', '0.83 g/cm³, 물에 뜬다', '0.83 g/cm³, 가라앉는다'], why: '600 ÷ 500 = 1.2이고 물의 밀도 1 g/cm³보다 크므로 가라앉는다.' } } },
    
    { id: 'daedong', kind: '사례', open: 'chat',
      page: '대동법(大同法): 집집마다 특산물로 내던 공납을 토지 1결당 쌀 12두로 통일하여 내게 한 제도.\n[배경] 공납은 그 지방에서 나지 않는 물품이 배정되기도 하였다. 방납의 폐단: 방납인이 공물을 대신 내 주고 농민에게 몇 배의 값을 받아 냄.\n[실시] 1608년(광해군) 경기도에서 처음 실시 → 1708년(숙종) 평안도·함경도를 제외한 전국으로 확대. 토지를 기준으로 걷어 땅이 많은 양반 지주의 부담이 늘었으므로 지주들의 반대가 컸다.\n[결과] 농민 부담 감소, 관청에 물품을 대는 공인 등장, 상품 화폐 경제 발달.',
      card: { kind: '사례', name: '대동법', core: '특산물로 내던 세금을 땅 넓이에 따라 쌀로 내게 바꿔 농민의 짐을 덜어 준 제도',
        must: [
          { k: '공납', t: '집집마다 특산물로 내던 세금. 그 지방에서 나지 않는 물품이 배정되기도 하였다', easy: '집마다 특산물을 바치던 세금, 없는 물건도 내라 함', why: '' },
          { k: '방납', t: '방납의 폐단: 방납인이 공물을 대신 내 주고 농민에게 몇 배의 값을 받아 냄', easy: '세금을 대신 내 주고 몇 배로 받아 감', why: '없는 물건을 구할 길이 없는 농민은 맡길 수밖에 없어서' },
          { k: '대동법', t: '공납을 토지 1결당 쌀 12두로 통일하여 내게 한 제도', easy: '특산물 대신 땅 넓이만큼 쌀로 내는 법', why: '대신 내 주며 몇 배씩 받아 가는 일을 막으려고' },
          { k: '1608년', t: '1608년(광해군) 경기도에서 처음 실시, 1708년(숙종) 평안도·함경도를 제외한 전국으로 확대', easy: '경기도에서 시작해 전국까지 100년', why: '땅 많은 지주들이 반대해서 오래 걸렸다' },
          { k: '지주', t: '토지를 기준으로 걷어 땅이 많은 양반 지주의 부담이 늘어 반대가 컸다', easy: '땅이 많을수록 세금을 많이 내게 됨', why: '걷는 기준이 집에서 땅으로 바뀌어서' },
          { k: '공인', t: '결과: 농민 부담 감소, 관청에 물품을 대는 공인 등장, 상품 화폐 경제 발달', easy: '관청에 물건을 대는 상인이 생기고 시장이 커짐', why: '나라가 걷은 쌀로 필요한 물건을 사야 해서' }],
        words: ['공납 = 특산물로 내던 세금', '방납 = 대신 내 주고 몇 배 받는 일', '방납인 = 세금을 대신 내 주던 사람', '대동법 = 특산물 대신 쌀로 내는 법', '1결 = 땅 넓이를 세는 단위', '12두 = 쌀 12말(두는 말과 같은 단위)', '지주 = 땅 주인', '공인 = 관청에 물건을 대는 상인', '상품 화폐 경제 = 물건을 돈으로 사고파는 살림'],
        calc: [],
        trap: '집집마다 똑같이 걷으면 공평하다고 믿는다(사실은 가진 만큼 걷어야 짐이 준다)',
        shape: '걷는 기준을 바꾸자 덜 내는 쪽과 더 내는 쪽이 뒤바뀐다' },
      out: { ideas: ['바다 없는 산골에서 전복을 바치라는 말을 들은 막내네', '대신 내 주고 몇 배씩 받다 하루아침에 일감 끊긴 방납인', '땅 50결 가졌다가 세금이 확 뛰어 들고일어난 양반 지주'], pick: 1, why: '없는 특산물(배경) → 방납 → 대동법 → 지주의 반대 → 결과가 막내네 곳간 하나를 따라 쪽의 차례 그대로 이어지고, 농민의 짐이 줄었다는 결과가 이 집의 일로 보인다. 방납인이나 지주의 눈으로는 쪽의 배경인 농민의 불편이 안 보임',
        odd: '산골 집 막내가 법 이름과 연도를 줄줄 알면 억지 → 썰 푸는 목소리가 곁에서 짚어 줌',
        form: '그때 그 자리에서 겪은 조선판 썰',
        plan: '누가·어디서: 조선 경기도 산골 농민 집 막내네 / 건 것: 한 해 먹을 곳간의 쌀 / 꼬임: 바다도 없는 마을에 공납으로 전복이 나오고, 대신 내 준다는 방납인이 쌀을 몇 배로 부름 / 풀림: 1608년 대동법으로 특산물 대신 토지 1결당 쌀 12두. 논이 반 결인 막내네는 6두 / 고비: 50결 지주는 600두를 내게 돼 반대, 전국까지 100년 / 결말: 막내네 곳간은 지켜지고, 나라가 걷은 쌀로 물건을 사면서 공인이 생김 / 숫자: 1결당 쌀 12두, 막내네 논 반 결·6두, 지주 50결·600두(100배), 1608년, 1708년(100년)',
        tell: '조선 경기도 산골 농민 집 막내네 얘긴데, 집집마다 특산물로 내는 세금인 공납이 하필 바다도 없는 마을에 전복으로 나왔다고 함. 구할 길이 없어서 대신 내 주겠다는 방납인한테 맡겼더니 값으로 쌀을 몇 배나 불러서 곳간이 텅 비게 생김. 그러다 1608년 광해군 때 경기도부터 대동법이 실시돼서 특산물 대신 토지 1결당 쌀 12두만 내면 되게 바뀜. 논이 반 결인 막내네는 6두면 끝이라 전복도 방납인도 필요 없어짐. 근데 땅이 50결인 양반 지주는 600두를 내게 생겨서 반대가 엄청났고, 그래서 평안도·함경도를 뺀 전국으로 퍼지는 데 1708년 숙종 때까지 100년이 걸림. 나라는 걷은 쌀로 물건을 사야 해서 그걸 대는 공인이 생기고 상품 화폐 경제가 발달했고, 막내네 곳간은 무사했다고 함. / 숫자: 1결당 쌀 12두, 막내네 논 반 결·6두, 지주 50결·600두(100배), 1608년, 1708년(100년)',
        lesson: '특산물 대신 땅 넓이대로 쌀로 걷어 농민의 짐을 덜었다',
        map: ['공납 → 바다 없는 산골 막내네에 나온 전복', '방납의 폐단 → 대신 내 주고 쌀을 몇 배로 부른 방납인', '대동법(1결당 쌀 12두) → 논이 반 결인 막내네는 6두', '1608년 경기도 → 1708년 전국 → 지주들의 반대로 걸린 100년', '지주의 반대 → 50결이라 600두를 내게 된 양반 지주', '공인·상품 화폐 경제 → 나라가 걷은 쌀로 물건을 사면서 생긴 상인과 시장'],
        cuts: ['사건 · chat · m1 · 고을 관리가 바다도 없는 산골 막내네에 공납으로 전복을 내라고 함', '꼬임 · cast · m2 · 대신 내 주겠다고 나선 방납인이 쌀을 몇 배로 불러 곳간이 비게 생김', '풀림 · vs · m3,m4 · 1608년 경기도부터 법이 바뀌어 특산물 대신 토지 1결당 쌀 12두를 내게 됨(대동법)', '계산 · eq · m3 · 막내네가 제 논 반 결로 셈해 보니 낼 쌀이 6두뿐임', '반대 · bars · m5 · 땅이 50결인 양반 지주는 600두를 내게 돼 들고일어남', '고비 · timeline · m4 · 그 반대 때문에 경기도에서 전국까지 100년이 걸림', '결말 · flow · m6 · 나라가 걷은 쌀로 물건을 사면서 공인이 생기고, 막내네 곳간은 지켜짐'],
        easy: '특산물 대신 땅 넓이만큼 쌀로 냄', hook: '산골에 전복을 내라고? 😱', title: '조선 막내네 세금 썰', keep: '대동법: 공납을 토지 1결당 쌀 12두로, 1608년 경기도부터',
        scenes: [
          { v: { type: 'chat', msgs: [{ who: '고을 관리', t: '올해 공납은 전복 한 꾸러미' }, { who: '막내', t: '우리 마을엔 바다가 없는데요', me: true }, { who: '고을 관리', t: '그건 알아서 구해 오고' }] }, lines: ['조선 경기도 산골 막내네 썰인데', '집집마다 특산물로 내는 세금', '==공납==이 하필 전복으로 나옴', '!마을엔 바다가 없음', '(요즘 말로 품절템 구해 오기)'] },
          { v: { type: 'cast', items: [{ e: '👦', t: '막내네', d: '전복이 없음' }, { e: '😏', t: '방납인', d: '대신 내 줌' }, { e: '🏛️', t: '관청', d: '전복을 받음' }], links: ['쌀 몇 배', '전복'] }, lines: ['그때 슬쩍 나타난 사람이 있었음', "'전복은 내가 대신 내 주지'", '~대신 쌀을 몇 배로 내라 함', '없는 물건이라 맡길 수밖에', '곳간이 텅 비게 생긴 거임', '이 장사가 바로 ==방납=='] },
          { v: { type: 'vs', a: { e: '🐚', t: '공납', d: '집집마다 특산물' }, b: { e: '🌾', t: '대동법', d: '토지 1결당 쌀 12두' }, win: 'b' }, lines: ['그러다 1608년 광해군 때', '경기도부터 법이 싹 바뀜', '특산물 대신 쌀로 내는 법인데', '땅 넓이만큼만 걷겠다는 것', '토지 1결당 쌀 12두로 통일', '이 법의 이름이 ==대동법=='] },
          { v: { type: 'eq', parts: [{ t: '반 결', s: '막내네 논' }, '×', { t: '12두', s: '1결당 낼 쌀' }, '=', { t: '쌀 6두', s: '막내네가 낼 몫' }] }, lines: ['막내네 논은 고작 반 결이라', '1결에 12두면 그 절반', '!낼 쌀은 딱 6두', '전복도 방납인도 필요 없어짐', '(아버지가 그날 처음 웃음)'] },
          { v: { type: 'bars', title: '대동법으로 낼 쌀', items: [{ l: '막내네 반 결', n: 6, t: '6두' }, { l: '지주 50결', n: 600, t: '600두' }], hi: 1, gap: '100배' }, lines: ['근데 펄쩍 뛴 사람들이 있었음', '땅이 많은 양반 ==지주==들인데', '(전엔 집마다 내던 세금이라)', '50결이면 50 × 12 = 600두', '무려 막내네의 100배', '~그래서 반대가 엄청났다고 함'] },
          { v: { type: 'timeline', ev: [{ t: '1608년', l: '광해군, 경기도 실시' }, { t: '1708년', l: '숙종, 전국 확대' }] }, lines: ['그 반대가 얼마나 셌냐면', '경기도에서만 먼저 시작해서', '평안도·함경도 뺀 전국까지', '!무려 100년이 걸림', '(막내가 할아버지 되고도 남음)'] },
          { v: { type: 'flow', steps: [{ e: '🌾', t: '쌀로 걷음', d: '나라 창고에 쌀' }, { e: '🧺', t: '공인 등장', d: '쌀 받고 물품을 댐' }, { e: '🪙', t: '시장이 커짐', d: '상품 화폐 경제' }] }, lines: ['농민의 짐은 이렇게 줄었고', '나라는 걷은 쌀로 물건을 삼', '그 물건을 대는 상인이 ==공인==', '덕분에 상품 화폐 경제도 발달', '#특산물 대신 땅만큼 쌀', '(막내네 곳간은 무사했다고 함)'] }],
        quiz: { q: '대동법 실시에 양반 지주들이 크게 반대한 까닭으로 알맞은 것은?', opts: ['토지를 기준으로 걷어 땅이 많을수록 부담이 늘어서', '특산물을 전보다 더 많이 내야 해서', '공인이 사라져 물건을 구할 수 없어서', '쌀 대신 화폐로만 내야 해서'], why: '대동법은 토지 1결당 쌀 12두를 걷었기 때문에 땅이 많은 지주의 부담이 커졌다.' } } },
    
    { id: 'while', kind: '개념', open: 'big',
      page: 'while 반복문: 조건식이 참인 동안 블록 안의 문장을 반복 실행한다. 반복할 때마다 조건식을 다시 검사하며, 조건식이 거짓이 되면 반복을 끝낸다. 블록 안에서 조건식에 쓰인 변수의 값을 바꿔 주지 않으면 조건이 계속 참이어서 반복이 끝나지 않는데, 이를 무한 루프(infinite loop)라 한다.\ncount = 3\nwhile count > 0:\n    print(count)\n    count = count - 1\n위 코드는 3, 2, 1을 차례로 출력하고 끝난다.',
      card: { kind: '개념', name: 'while 반복문', core: '조건이 참인 동안 계속 반복하므로, 조건을 거짓으로 만들어 줄 한 줄이 없으면 영원히 돈다',
        must: [
          { k: 'while', t: '조건식이 참인 동안 블록 안의 문장을 반복 실행한다', easy: '조건이 맞는 동안 들여 쓴 줄을 계속 되풀이', why: '같은 일을 여러 번 시키려고' },
          { k: '조건식', t: '반복할 때마다 조건식을 다시 검사하며, 거짓이 되면 반복을 끝낸다', easy: "돌 때마다 '계속할까?'를 다시 따져 봄", why: '언제 멈출지 알아야 해서' },
          { k: '무한 루프', t: '조건식에 쓰인 변수의 값을 바꿔 주지 않으면 조건이 계속 참이어서 반복이 끝나지 않는다', easy: '멈출 때가 영영 안 와서 끝없이 도는 것', why: '변수가 그대로면 답도 늘 참이라서' },
          { k: 'count = count - 1', t: 'count = 3 / while count > 0: / print(count) / count = count - 1 은 3, 2, 1을 출력하고 끝난다', easy: '돌 때마다 1씩 줄여서 0이 되면 멈춤', why: '이 줄이 조건을 거짓으로 만들어 준다' }],
        words: ["while = '~인 동안 반복'이라는 명령", '조건식 = 참인지 거짓인지 따지는 식', '변수 = 값을 담아 두는 상자', '무한 루프 = 끝나지 않는 반복', '출력 = 화면에 보여 주기'],
        calc: ['count 3 → 3 출력 → count 2 → 2 출력 → count 1 → 1 출력 → count 0 → 조건 거짓, 끝'],
        trap: 'while이 알아서 몇 번만 돌고 멈출 거라 믿는다(사실은 변수를 바꾸는 줄이 없으면 안 멈춘다)',
        shape: '조건이 참인 동안 되풀이하고, 안에서 조건을 바꿔 줘야 끝난다' },
      out: { ideas: ['직접 만든 알람 앱이 안 꺼져 새벽 내내 울린 나', '단톡방 카운트다운 봇이 같은 숫자를 끝없이 올리는 사고', '게임 매크로가 멈추지 않아 아이템을 다 팔아 버린 친구'], pick: 2, why: '끝없이 올라오는 숫자가 무한 루프 그 자체이고 단톡방에서 쫓겨날 내 자리가 걸린다. 교재 코드(3, 2, 1 출력)를 봇 코드로 그대로 쓸 수 있다. 알람은 조건식을 보여 주기 어려움',
        odd: '봇이 왜 단톡방에 있는지 없으면 억지 → 동아리 행사 카운트다운용으로 내가 만든 것으로',
        form: '코드 한 줄 빼먹어 사고 친 썰',
        plan: "누가·어디서: 동아리 단톡방에 카운트다운 봇을 만든 나 / 건 것: 동아리 단톡방에서의 내 자리(강퇴) / 착각: while이 3, 2, 1 하고 알아서 멈춘다 / 꼬임: 교재 코드를 한 줄 빼먹고 쳐서 봇이 '3'만 끝없이 올리고, 결국 봇이랑 같이 강퇴당함 / 풀림: 조건식에 쓴 변수 count를 안 바꿔 조건이 늘 참(무한 루프). count = count - 1을 넣으니 3, 2, 1 하고 멈춤 / 결말: 고친 봇을 돌린 영상과 사과를 보내 다시 초대받음 / 숫자: count는 3에서 시작, 3분 만에 쌓인 '3'이 1,482개",
        tell: "동아리 단톡방에 3, 2, 1을 올리고 끝나는 카운트다운 봇을 내가 만들어 넣음. while은 3, 2, 1 하고 알아서 멈추는 줄 알고 교재 코드를 대충 따라 쳤는데, 봇이 '3'만 끝없이 올려서 3분 만에 1,482개가 쌓였고 결국 봇이랑 같이 강퇴당함. 내가 친 세 줄을 교재랑 대 보니 조건식에 쓴 count를 바꾸는 줄이 없어서 조건이 늘 참이었음(무한 루프). 교재에 있던 count = count - 1 한 줄을 넣고 혼자 돌려 보니 3, 2, 1 하고 멈춤. 선배한테 그 영상이랑 사과를 3번 보냈더니 다시 초대해 줌. / 숫자: count는 3에서 시작, 3분 만에 쌓인 '3'이 1,482개",
        lesson: '조건을 거짓으로 만들 줄이 없으면 while은 안 멈춘다',
        map: ['while(조건식이 참인 동안 반복) → 봇이 숫자를 계속 올림', '조건식을 매번 다시 검사 → 올릴 때마다 count > 0 인지 확인', "무한 루프 → 끝없이 올라온 '3'", 'count = count - 1 → 내가 빼먹은 한 줄'],
        cuts: ["사건 · big · 내가 만든 봇이 단톡방에 '3'만 1,482번 올려 강퇴 위기", '원인 · code · m1 · 내가 친 세 줄을 다시 봄: while은 조건이 참인 동안 들여 쓴 줄을 반복', '정체 · flow · m2,m3 · 조건을 매번 검사해도 count가 그대로라 늘 참(무한 루프)', '풀림 · code · m4 · 결국 강퇴당하고 교재를 펴 보니 count = count - 1 한 줄을 빼먹은 걸 찾음', '확인 · table · m4,m2,c1 · 고친 봇을 한 바퀴씩 따라가니 3, 2, 1 하고 멈춤', '결말 · chat · 고친 봇을 돌린 영상과 사과를 보내 다시 초대받음'],
        easy: '조건이 참인 동안 되풀이하는 명령', hook: '단톡방에 1,482번 도배함 😱', title: '코드 한 줄 빼먹은 죄', keep: 'while: 조건식이 참인 동안 반복, 변수를 안 바꾸면 무한 루프',
        scenes: [
          { v: { type: 'big', n: '1,482개', t: "3분 만에 쌓인 '3'", bad: true }, lines: ['동아리 단톡방에 내가 만든', '카운트다운 봇을 넣었는데', '3, 2, 1 하고 끝나야 할 애가', "'3'만 미친 듯이 올리는 중", '(단톡방 알림이 안 멈춤)', '!이러다 강퇴당함'] },
          { v: { type: 'code', lines: ['count = 3', 'while count > 0:', '    print(count)'], hi: 1, out: '3 3 3 3 3 …' }, lines: ['급하게 내 코드를 다시 봤는데', '교재 보고 따라 친 세 줄임', 'count라는 상자에 3을 담고', '==while==은 조건이 참인 동안', '들여 쓴 줄을 계속 되풀이함', '조건은 count > 0 이었고'] },
          { v: { type: 'flow', steps: [{ e: '❓', t: '조건식 검사', d: 'count > 0 인가' }, { e: '✅', t: '참이면 실행', d: '3을 올림' }, { e: '🔁', t: '다시 검사', d: 'count는 그대로 3' }], loop: true }, lines: ['컴퓨터는 한 바퀴 돌 때마다', '==조건식==을 다시 따져 보는데', 'count는 처음 넣은 3 그대로라', '3 > 0 은 언제 물어도 참', '그러니 영원히 3만 올리는 거임', '!이게 바로 무한 루프'] },
          { v: { type: 'code', lines: ['count = 3', 'while count > 0:', '    print(count)', '    count = count - 1'], hi: 3, out: '3 2 1' }, lines: ['~결국 강퇴당하고 교재를 펴 봄', '네 줄인데 한 줄을 빼먹었던 것', 'count = count - 1', '돌 때마다 count를 1씩 줄여서', '조건식에 쓴 ==변수==를 바꿔 줘야', '언젠가 거짓이 돼서 멈추거든'] },
          { v: { type: 'table', cols: ['count', 'count > 0', '하는 일'], rows: [['3', '참', '3 출력'], ['2', '참', '2 출력'], ['1', '참', '1 출력'], ['0', '거짓', '반복 끝']], hi: 3 }, lines: ['한 줄 넣고 따라가 봤더니', '3 올리고 count는 2', '2 올리고 count는 1', '1 올리고 count는 0이 되는데', '!0 > 0 은 거짓이라 끝'] },
          { v: { type: 'chat', msgs: [{ who: '나', t: '죄송합니다 x 3 (3번에서 멈춤)', me: true }, { who: '선배', t: 'ㅋㅋ 봇 고쳤네. 다시 들어와' }] }, lines: ['고친 봇을 혼자 돌려 봤더니', '3, 2, 1 하고 얌전히 멈춤', '선배한테 영상 찍어 보내고', '사과도 딱 3번 보냄', '#안 바꾸면 무한 루프', '(이번엔 3번에서 멈췄음)'] }],
        quiz: { q: "count = 2 다음에 'while count > 0:' 블록 안에 print(count)만 있고 count를 바꾸는 줄이 없다. 실행 결과는?", opts: ['2가 끝없이 출력된다(무한 루프)', '2, 1을 출력하고 끝난다', '아무것도 출력되지 않는다', '2를 한 번만 출력하고 끝난다'], why: 'count가 계속 2라서 조건식 count > 0이 늘 참이므로 반복이 끝나지 않는다.' } } },
    
    { id: 'offer', kind: '규칙', open: 'chat',
      page: '계약의 성립: 계약은 청약과 승낙이라는 서로 대립하는 의사표시의 합치로 성립한다.\n청약: 상대방이 승낙하면 곧바로 계약을 성립시키겠다는 확정적 의사표시.\n청약의 유인: 상대방이 청약을 해 오도록 꾀는 행위로, 그 자체는 청약이 아니다(예: 구인 광고, 상품 광고).\n승낙: 청약에 응하여 계약을 성립시키겠다는 의사표시. 승낙은 청약의 내용과 일치해야 하며, 조건을 붙이거나 내용을 바꾸어 승낙하면 청약을 거절하고 새로 청약한 것으로 본다(민법 제534조).',
      card: { kind: '규칙', name: '계약의 성립', core: "'이 조건에 하자'(청약)와 '그 조건 그대로 좋다'(승낙)가 딱 맞아야 계약이 생긴다",
        must: [
          { k: '청약', t: '상대방이 승낙하면 곧바로 계약을 성립시키겠다는 확정적 의사표시', easy: "'이 조건이면 계약하겠다'는 확실한 제안", why: '' },
          { k: '승낙', t: '청약에 응하여 계약을 성립시키겠다는 의사표시. 청약의 내용과 일치해야 한다', easy: "'그 조건 그대로 좋다'는 대답", why: '서로 생각한 내용이 같아야 약속이 되니까' },
          { k: '합치', t: '계약은 청약과 승낙이라는 의사표시의 합치로 성립한다', easy: '제안과 대답이 딱 맞으면 계약이 생김', why: '' },
          { k: '청약의 유인', t: '상대방이 청약을 해 오도록 꾀는 행위로 청약이 아니다(예: 구인 광고, 상품 광고)', easy: "'제안해 주세요' 하고 부르는 광고", why: '광고를 본 모두와 계약이 돼 버리면 곤란해서' },
          { k: '새로 청약', t: '조건을 붙이거나 내용을 바꾸어 승낙하면 청약을 거절하고 새로 청약한 것으로 본다(민법 제534조)', easy: '조건을 바꿔 답하면 거절이자 새 제안', why: '바뀐 조건에는 상대가 아직 동의한 적이 없어서' }],
        words: ['의사표시 = 내 뜻을 상대에게 알리는 말', '청약 = 계약하자는 확실한 제안', '승낙 = 제안을 그대로 받아들이는 대답', '청약의 유인 = 제안해 달라고 부르는 광고', '합치 = 딱 맞아떨어짐'],
        calc: [],
        trap: "상대가 '팔게요'라고만 하면 조건이 달라도 계약이 된 줄 안다(사실은 내용이 같아야 승낙이다)",
        shape: '한쪽의 제안과 다른 쪽의 대답이 내용까지 같아야 성립한다' },
      out: { ideas: ['값 올려 놓고 입금하라는 판매자에게 시달린 민지', '편의점 1+1 광고를 보고 계산대에서 다툰 손님', '친구와 말로만 한 자전거 교환 약속이 깨진 나'], pick: 1, why: '판매 글(청약의 유인), 살게요(청약), 값을 바꾼 답(새 청약), 하지 않은 답장(승낙)까지 must가 채팅 한 줄씩과 짝지어지고, 낼 뻔한 3만 5천 원이 걸려 있다. 억울하게 몰리다 규칙 한 줄로 뒤집는다. 자전거 약속엔 값을 바꾼 답이 없음',
        odd: "판매자가 다짜고짜 신고한다면 억지 → 민지가 먼저 '살게요' 한 걸 붙잡고 우기는 것으로",
        form: '억울하게 몰리다 한 줄로 뒤집은 썰',
        plan: '누가·어디서: 중고거래 앱에서 최애 포토카드를 사려던 민지 / 건 것: 낼 뻔한 3만 5천 원 / 꼬임: 판매자가 값을 올려 답해 놓고 다음 날 계약이 성립됐다며 입금을 독촉함 / 풀림: 값을 바꾼 답은 승낙이 아니라 거절이자 새 청약. 민지가 그 새 청약에 승낙한 적이 없어 계약은 없었음 / 결말: 답장 한 줄에 판매자가 3만 원으로 물러서고, 이번엔 민지가 승낙해 그 값에 삼 / 숫자: 민지가 부른 값 3만 원, 판매자가 바꾼 값 3만 5천 원',
        tell: "민지가 중고거래 앱에서 '최애 포카 3만 원' 글을 보고 3만에 사겠다고 채팅을 보냈다고 함. 근데 판매자가 3만 5천이면 팔겠다고 해서, 비싸진 민지는 답을 안 하고 잠. 다음 날 보니 판매자가 계약이 성립됐으니 3만 5천 원을 입금하라고, 안 하면 신고한다고 보내 놓은 거임. 쫄아서 입금하려던 민지가 혹시나 하고 찾아봤더니, 계약은 청약과 승낙이 값까지 똑같이 맞아야 생기는 것이었음. 판매자는 값을 바꿔 답했으니 승낙이 아니라 거절이자 새 청약이었고, 민지는 거기에 승낙한 적이 없으니 계약은 처음부터 없었던 것. 민지가 '그 값엔 승낙한 적 없는데요' 한 줄을 보내자 판매자가 그럼 3만에 가져가라고 물러섰고, 이번엔 민지가 그대로 승낙해서 포카를 3만 원에 삼. / 숫자: 민지가 부른 값 3만 원, 판매자가 바꾼 값 3만 5천 원",
        lesson: '청약과 내용이 같은 승낙이 만나야 계약이 생긴다',
        map: ["청약 → 민지의 '3만에 살게요'", "승낙 → 민지가 끝내 하지 않은 '네, 그 값에 살게요'", '합치 → 값까지 같아야 성립', "청약의 유인 → '포카 3만 원' 판매 글", "조건을 바꾼 승낙 = 거절 + 새 청약 → 판매자의 '3만 5천이면 팔게요'"],
        cuts: ['사건 · chat · 자고 일어나니 판매자가 계약이 성립됐다며 3만 5천 원을 입금하라고, 안 하면 신고한다고 보내 놓음', '어젯밤 · timeline · 민지는 3만에 사겠다고 했고 판매자는 3만 5천이면 판다고 답했고 민지는 답을 안 했음', '규칙 · eq · m1,m2 · 입금하려다 찾아보니 계약은 청약과 승낙, 두 말이 딱 맞아야 생김', '뜯어보기 · table · m4,m1 · 채팅을 한 줄씩 대 보니 판매 글은 청약의 유인, 민지의 말이 청약', '반전 · parse · m5 · 값을 바꾼 판매자의 답은 승낙이 아니라 거절이자 새 청약', '풀림 · flow · m2,m3 · 민지는 그 새 청약에 승낙한 적이 없어 합치가 없었고 계약도 처음부터 없었음', "결말 · vs · m3 · '그 값엔 승낙한 적 없는데요' 한 줄에 판매자가 3만 원으로 물러서고, 민지가 승낙해 그 값에 삼"],
        easy: '제안과 대답이 딱 맞아 계약이 생김', hook: '입금 안 하면 신고한대 😨', title: '답장 한 줄로 끝냄', keep: '계약 = 청약 + 승낙의 합치, 조건을 바꾼 승낙은 거절 + 새 청약',
        scenes: [
          { v: { type: 'chat', msgs: [{ who: '판매자', t: '계약 성립이니 3만 5천 원 입금하세요' }, { who: '민지', t: '네?? 제가 산다고 했나요', me: true }, { who: '판매자', t: '살게요 하셨잖아요. 안 내면 신고함' }] }, lines: ['민지가 자고 일어났더니', '중고거래 판매자한테서', '이런 채팅이 와 있었다고 함', '(자다 깬 눈이 번쩍 뜨임)', '!안 내면 신고한다는 것'] },
          { v: { type: 'timeline', ev: [{ t: '밤 10시', l: "'포카 3만 원' 글" }, { t: '10시 5분', l: "민지 '3만에 살게요'" }, { t: '10시 반', l: "'3만 5천이면 팔게요'" }, { t: '그 뒤', l: '민지는 답 없이 잠' }] }, lines: ['어젯밤 일은 이게 전부였음', "'최애 포카 단돈 3만 원' 글에", '민지가 바로 사겠다고 했는데', '답은 3만 5천 원이면 판다는 것', '비싸져서 민지는 답을 안 했고', '~근데 이게 계약이라니'] },
          { v: { type: 'eq', parts: [{ t: '이 값에 하자', s: '청약' }, '+', { t: '그 값 그대로', s: '승낙' }, '=', { t: '계약 성립', s: '두 말이 딱 맞음' }] }, lines: ['쫄아서 입금하려던 민지가', '혹시나 하고 찾아봤는데', '계약은 두 말이 딱 맞아야 생김', "'이 조건에 하자'가 ==청약==", "'그 조건 그대로 좋아'가 승낙", '서로 뜻이 같아야 약속이니까'] },
          { v: { type: 'table', cols: ['누가 한 말', '법으로 보면'], rows: [['판매 글 3만 원', '청약의 유인'], ["민지 '살게요'", '청약'], ['판매자의 답', '?']], hi: 2 }, lines: ['그래서 채팅을 한 줄씩 대 봄', '판매 글은 상품 광고 같은 거라', "'사겠다고 말 걸어 줘'란 뜻", '이건 ==청약의 유인==일 뿐이고', "진짜 청약은 민지의 '살게요'", '~그럼 판매자의 답은 뭐냐면'] },
          { v: { type: 'parse', t: '3만 5천이면 팔게요', marks: [{ w: '3만 5천이면', s: '값을 바꿈' }, { w: '팔게요', s: '승낙처럼 보임' }] }, lines: ["'팔게요'가 붙어 있긴 한데", '값이 3만에서 3만 5천으로 바뀜', '조건을 바꾼 답은 승낙이 아니라', '청약을 거절하고', '새로 청약한 걸로 본다는 것', '(민법 제534조에 적혀 있음)'] },
          { v: { type: 'flow', steps: [{ e: '📦', t: '새 청약', d: '판매자의 바뀐 제안' }, { e: '🙋', t: '민지의 승낙', d: '한 적 없음' }, { e: '🤝', t: '계약 성립', d: '그래서 없음' }] }, lines: ['그러니까 공은 민지한테 넘어온 것', "민지가 '네, 그 값에 살게요' 해야", '승낙이 돼서 두 말이 딱 맞는데', '(이게 의사표시의 ==합치==)', '민지는 아무 답도 안 했잖음', '!계약은 처음부터 없었음'] },
          { v: { type: 'vs', a: { e: '😤', t: '우긴 값', d: '3만 5천 원 입금' }, b: { e: '🤝', t: '맞은 값', d: '3만 원에 계약' }, win: 'b' }, lines: ['민지가 보낸 답장은 딱 한 줄', "'그 값엔 승낙한 적 없는데요'", "~판매자: '그럼 3만에 가져가요'", "이번엔 민지가 '네' 하고 승낙", '#내용이 같아야 계약', '(포카는 3만 원에 무사히 도착)'] }],
        quiz: { q: "A가 '10만 원에 사겠다'고 청약하자 B가 '12만 원이면 팔겠다'고 답했다. 이에 대한 설명으로 옳은 것은?", opts: ['B의 답은 청약의 거절이자 새로운 청약이다', '10만 원에 계약이 성립한다', '12만 원에 계약이 성립한다', 'B의 답은 청약의 유인이다'], why: '내용을 바꾸어 승낙하면 청약을 거절하고 새로 청약한 것으로 본다(민법 제534조).' } } },
    
    { id: 'median', kind: '개념', open: 'scale',
      page: '대푯값: 자료 전체의 특징을 대표하는 값.\n평균(mean): 자료의 값을 모두 더하여 자료의 개수로 나눈 값.\n중앙값(median): 자료를 크기순으로 늘어놓았을 때 한가운데에 있는 값(자료가 짝수 개이면 가운데 두 값의 평균).\n평균은 극단적으로 크거나 작은 값(극단값)의 영향을 크게 받지만 중앙값은 거의 받지 않는다. 따라서 극단값이 있는 자료에서는 중앙값이 대푯값으로 더 적절하다.\n예) 5명의 한 달 용돈이 3, 4, 5, 6, 82(만 원)일 때 평균은 20만 원, 중앙값은 5만 원이다.',
      card: { kind: '개념', name: '평균과 중앙값', core: '튀는 값이 하나 있으면 평균은 확 끌려가므로 한가운데 값(중앙값)이 더 믿을 만하다',
        must: [
          { k: '대푯값', t: '자료 전체의 특징을 대표하는 값', easy: '여러 숫자를 한마디로 말해 주는 값', why: '' },
          { k: '평균', t: '자료의 값을 모두 더하여 자료의 개수로 나눈 값', easy: '다 더해서 개수로 나눈 값', why: '똑같이 나눠 가지면 얼마씩인지 보려고' },
          { k: '중앙값', t: '자료를 크기순으로 늘어놓았을 때 한가운데에 있는 값(짝수 개이면 가운데 두 값의 평균)', easy: '줄 세웠을 때 한가운데 값', why: '' },
          { k: '극단값', t: '평균은 극단값의 영향을 크게 받지만 중앙값은 거의 받지 않는다', easy: '혼자 튀는 값에 평균만 끌려감', why: '평균은 모든 값을 더하지만 중앙값은 순서만 보니까' },
          { k: '', t: '극단값이 있는 자료에서는 중앙값이 대푯값으로 더 적절하다', easy: '튀는 값이 있으면 중앙값을 쓴다', why: '' },
          { k: '20만', t: '용돈 3, 4, 5, 6, 82(만 원)의 평균은 20만 원, 중앙값은 5만 원', easy: '', why: '' }],
        words: ['대푯값 = 여러 숫자를 한마디로 말해 주는 값', '평균 = 다 더해 개수로 나눈 값', '중앙값 = 크기순 한가운데 값', '극단값 = 혼자 크게 튀는 값'],
        calc: ['평균 = (3 + 4 + 5 + 6 + 82) ÷ 5 = 100 ÷ 5 = 20', '중앙값 = 3, 4, 5, 6, 82의 한가운데 = 5'],
        trap: "평균이 곧 '보통 수준'이라고 믿는다(사실은 튀는 값 하나가 평균을 끌어올린다)",
        shape: '튀는 값 하나가 전체를 대표하는 숫자를 끌고 간다' },
      out: { ideas: ['길드 평균 레벨만 믿고 들어갔다가 혼자 초보였던 나', "알바 공고의 '평균 시급 2만 원'에 속을 뻔한 형", "'모둠 평균 용돈이 20만 원'이라며 엄마와 협상하는 나"], pick: 3, why: '혼자 82만 원 받는 친구(극단값)가 평균을 끌어올린 것이 협상 자리에서 그대로 들통나고 용돈 인상이 걸려 있다. 교재 숫자(3, 4, 5, 6, 82)를 모둠 용돈으로 그대로 쓸 수 있다',
        odd: '내가 친구들 용돈을 다 알면 억지 → 엄마가 다섯 명 것을 적어 오라고 시켜서 알게 됨',
        form: '숫자로 우기다 들통난 썰',
        plan: '누가·어디서: 용돈 5만 원 받는 나와 엄마 / 건 것: 용돈 인상 / 착각: 모둠 평균이 20만 원이니 다들 그만큼 받는다 / 꼬임: 엄마가 다섯 명 것을 다 적어 오라고 함 / 풀림: 82만 원 받는 한 명(극단값)이 평균을 끌어올린 것. 한가운데 값(중앙값)은 5만 원 / 결말: 인상 실패 / 숫자: 다섯 명 용돈 3만·4만·5만·6만·82만 원, 합 100만, 평균 20만, 중앙값 5만',
        tell: "용돈 5만 원 받는 내가 '우리 모둠 다섯 명 평균이 한 달 20만 원'이라며 엄마한테 인상을 요구함. 평균이 20만이니 다들 그만큼 받는 줄 알았음. 엄마가 다섯 명 것을 다 적어 오라 해서 적어 보니 넷은 3만~6만 원이고 준호 혼자 82만 원이었음. 82만 하나(극단값)가 평균만 끌어올린 거였고, 줄 세워 한가운데 값(중앙값)을 보니 5만 원, 딱 내 용돈이었음. 엄마의 판정은 중앙값 5만 원. 용돈 인상은 물 건너감. / 숫자: 다섯 명 용돈 3만·4만·5만·6만·82만 원, 합 100만, 평균 20만, 중앙값 5만",
        lesson: '튀는 값이 있으면 평균보다 중앙값이 믿을 만하다',
        map: ['대푯값 → 모둠 용돈을 한마디로 말하는 숫자', '평균 → 내가 들이민 20만 원', '중앙값 → 엄마가 짚은 한가운데 5만 원', '극단값 → 혼자 82만 원 받는 준호', '극단값이 있으면 중앙값이 적절 → 엄마의 판정', '3, 4, 5, 6, 82 → 모둠 다섯 명의 용돈'],
        cuts: ['사건 · scale · 내가 모둠 평균 용돈 20만 원을 들이밀며 인상을 요구', '꼬임 · bars · m6 · 엄마 말대로 다섯 명 것을 다 적어 보니 한 명만 82만', '계산 · eq · m2,c1 · 내 평균 20만이 어떻게 나왔는지 셈해 보임', '반격 · list · m3,c2 · 엄마가 줄 세워 한가운데 값 5만을 짚음(중앙값)', '정체 · vs · m4 · 82만 하나(극단값)가 평균만 끌어올린 것이 들통남', '판정 · tree · m1,m5 · 대푯값 둘 중 이럴 땐 중앙값이라는 엄마의 판정', '결말 · chat · 인상 실패'],
        easy: '다 더해 나눈 값과 한가운데 값', hook: '용돈 협상하다 들통남 😳', title: '평균 20만 원의 비밀', keep: '극단값이 있으면 평균보다 중앙값이 대푯값으로 적절하다',
        scenes: [
          { v: { type: 'scale', a: { t: '내 용돈', n: '5만 원' }, b: { t: '모둠 평균', n: '20만 원' }, heavy: 'b' }, lines: ['한 달 용돈 고작 5만 원인 내가', '인상 협상에서 필살기를 꺼냄', "'우리 모둠 다섯 명 평균이", "한 달에 무려 20만 원이래'", "~엄마: '다섯 명 거 다 적어 와'"] },
          { v: { type: 'bars', title: '모둠 다섯 명의 한 달 용돈', items: [{ l: '수아', n: 3, t: '3만' }, { l: '도윤', n: 4, t: '4만' }, { l: '나', n: 5, t: '5만' }, { l: '채원', n: 6, t: '6만' }, { l: '준호', n: 82, t: '82만' }], hi: 4 }, lines: ['그래서 진짜로 적어 봤는데', '나까지 넷은 3만~6만 원이고', '!준호 혼자 82만 원', '(얘네 집이 건물주였음)'] },
          { v: { type: 'eq', parts: [{ t: '100만', s: '다 더한 값' }, '÷', { t: '5명', s: '자료의 개수' }, '=', { t: '20만', s: '평균' }] }, lines: ['==평균==은 전부 다 더해서', '사람 수로 나눈 값이라', '3 + 4 + 5 + 6 + 82 = 100', '100 ÷ 5 = 20만 원이 맞긴 함', '이렇게 한 숫자로 줄인 게 대푯값', '~근데 20만 받는 애는 없잖음'] },
          { v: { type: 'list', title: '크기순으로 줄 세우기', items: ['3만', '4만', '==5만== ← 한가운데', '6만', '82만'], mark: 'num' }, lines: ['엄마는 딴 방법을 꺼냈는데', '크기순으로 줄을 쫙 세워 놓고', '한가운데 값만 보는 거임', '이게 ==중앙값==이고 여기선 5만', '(짝수 개면 가운데 둘의 평균)'] },
          { v: { type: 'vs', a: { e: '🎈', t: '평균 20만', d: '82만에 끌려감' }, b: { e: '⚓', t: '중앙값 5만', d: '거의 안 움직임' }, win: 'b' }, lines: ['혼자 튀는 값이 ==극단값==인데', '평균은 여기에 확 끌려가고', '중앙값은 거의 안 움직임', '평균은 값을 전부 더하지만', '중앙값은 순서만 보거든'] },
          { v: { type: 'tree', root: '대푯값', kids: [{ e: '➗', t: '평균', d: '다 더해 나눔' }, { e: '🎯', t: '중앙값', d: '한가운데 값' }] }, lines: ['평균도 중앙값도 ==대푯값==이라', '여럿을 한마디로 말해 주는 값', '~근데 극단값이 있으면 다름', '평균이 엉뚱한 데로 끌려가니까', '중앙값이 더 적절하다는 것'] },
          { v: { type: 'chat', msgs: [{ who: '엄마', t: '가운데가 5만 원이네? 너랑 같네' }, { who: '나', t: '...평균은 20만 원인데요', me: true }] }, lines: ['엄마의 판정은 중앙값 5만 원', '하필 내 용돈이 딱 가운데였음', '!용돈 인상은 물 건너감', '#튀는 값엔 중앙값', '(준호야 너는 죄가 없다)'] }],
        quiz: { q: '자료 1, 2, 3, 4, 90의 평균과 중앙값을 구하고, 더 적절한 대푯값을 고르면?', opts: ['평균 20, 중앙값 3, 중앙값이 더 적절하다', '평균 20, 중앙값 3, 평균이 더 적절하다', '평균 3, 중앙값 20, 중앙값이 더 적절하다', '평균 25, 중앙값 3, 평균이 더 적절하다'], why: '(1 + 2 + 3 + 4 + 90) ÷ 5 = 20이고 한가운데 값은 3이다. 극단값 90이 있으므로 중앙값이 더 적절하다.' } } },
    
    { id: 'saltwater', kind: '문제', open: 'quote',
      page: '[확인 문제 3] 농도가 10%인 소금물 200 g에 물 50 g을 더 넣었다. 이 소금물의 농도는 몇 %인가?\n(소금물의 농도(%) = 소금의 양 ÷ 소금물의 양 × 100)',
      card: { kind: '문제', name: '소금물의 농도', core: '물을 더 넣어도 소금의 양은 그대로이고 소금물 전체만 늘어나서 농도가 내려간다',
        must: [
          { k: '농도', t: '소금물의 농도(%) = 소금의 양 ÷ 소금물의 양 × 100', easy: '소금물 가운데 소금이 차지하는 몫', why: '전체 중 소금의 몫을 보려고 전체로 나누고, %로 나타내려고 100을 곱한다' },
          { k: '20 g', t: '농도 10%인 소금물 200 g 속 소금의 양 = 200 × 0.1 = 20 g', easy: '200 g 중 10%만 소금', why: '10%는 양이 아니라 비율이라서 먼저 g으로 바꾼다' },
          { k: '250 g', t: '물 50 g을 넣은 뒤 소금물의 양 = 200 + 50 = 250 g', easy: '물만 늘고 소금은 그대로', why: '넣은 것은 물뿐이라서' },
          { k: '8%', t: '새 농도 = 20 ÷ 250 × 100 = 8%', easy: '물을 타서 10%에서 8%로 묽어짐', why: '' }],
        words: ['농도 = 소금이 차지하는 비율(진하기)', '소금물의 양 = 소금과 물을 합친 양'],
        calc: ['소금의 양 = 200 × 0.1 = 20 g', '소금물의 양 = 200 + 50 = 250 g', '농도 = 20 ÷ 250 × 100 = 8%'],
        trap: '10%를 소금 10 g으로 착각한다(사실은 200 g의 10%인 20 g이다)',
        shape: '전체가 늘어나도 그 안의 한 부분은 그대로라서 비율이 내려간다' },
      out: { ideas: ['엄마 피클 소금물에 물을 쏟고 모른 척한 나', '라면 물을 너무 많이 넣어 국물이 싱거워진 나', '어항 소금물을 맞추다 물을 더 부어 버린 동생'], pick: 1, why: '문제의 상황(10% 소금물 200 g에 물 50 g)이 부엌에서 그대로 벌어지고, 문제의 답(8%)이 염도계에 찍혀 내가 들통난다. 풀이는 그 8%가 왜 나왔는지를 밝힌다. 라면은 교재 숫자를 그대로 쓸 수 없어 버림',
        odd: '집에서 농도를 숫자로 볼 길이 없으면 억지 → 엄마가 피클 담글 때 쓰는 염도계에 찍힘',
        form: '모른 척하다 숫자로 들통난 썰',
        plan: '누가·어디서: 엄마가 피클 담그려고 맞춰 둔 소금물 옆의 나 / 건 것: 엄마의 피클과 내 등짝 / 꼬임: 물 50 g을 쏟고 모른 척했는데 돌아온 엄마의 염도계에 8%가 찍힘 / 풀림: 소금은 200 × 0.1 = 20 g 그대로이고 소금물만 250 g이라 20 ÷ 250 × 100 = 8% / 결말: 자수하고 소금을 조금 더 넣어 피클을 살림 / 숫자: 소금물 200 g·농도 10%·소금 20 g·물 180 g, 쏟은 물 50 g, 새 소금물 250 g·농도 8%',
        tell: '엄마가 피클 담근다고 소금물을 10%로 딱 200 g 맞춰 놓고 나간 사이에 내가 거기다 물 50 g을 쏟음. 티도 안 나길래 모른 척했는데, 돌아온 엄마가 염도계를 꽂더니 8%가 찍혔다며 물 탔냐고 물음. 고작 50 g에 어떻게 알았나 싶어 따져 보니, 10% 소금물 200 g엔 소금이 200 × 0.1 = 20 g 들어 있었음. 쏟은 건 물뿐이라 소금은 그대로 20 g인데 소금물만 250 g이 돼서 20 ÷ 250 × 100 = 8%가 된 거였음. 결국 자수했고, 엄마가 소금을 조금 더 넣어서 피클은 살림. / 숫자: 소금물 200 g·농도 10%·소금 20 g·물 180 g, 쏟은 물 50 g, 새 소금물 250 g·농도 8%',
        lesson: '물을 타도 소금은 그대로라 농도만 내려간다',
        map: ['농도 공식 → 소금 ÷ 소금물 × 100', '소금의 양 20 g → 물을 쏟아도 그대로인 소금', '소금물의 양 250 g → 쏟은 물 50 g을 더한 전체', '8% → 염도계에 찍혀 나를 들통나게 한 숫자'],
        cuts: ['사건 · quote · 엄마가 맞춰 둔 소금물에 물 50 g을 쏟고 모른 척함(교재 문제와 똑같은 일)', '들통 · big · 돌아온 엄마가 염도계를 꽂자 8%가 찍혀 물 탄 걸 들킴', '1단계 · donut · m2,c1 · 억울해서 따져 보니 200 g의 10%라 소금은 20 g', '2단계 · stack · m3,c2 · 쏟은 건 물뿐이라 소금물만 250 g으로 늚', '3단계 · eq · m1,m4,c3 · 농도 공식에 넣으니 정확히 8%', '결말 · chat · m4 · 자수하고 소금을 조금 더 넣어 피클을 살림'],
        easy: '소금물 가운데 소금이 차지하는 비율', hook: '물 50 g 쏟고 모른 척함 😇', title: '염도계는 다 알았다', keep: '농도(%) = 소금의 양 ÷ 소금물의 양 × 100, 물만 늘면 묽어짐',
        scenes: [
          { v: { type: 'quote', t: '농도가 10%인 소금물 200 g에 물 50 g을 더 넣었다. 이 소금물의 농도는 몇 %인가?' }, lines: ['엄마가 피클 담근다고', '소금물을 10%로 딱 200 g', '맞춰 놓고 나간 사이에', '내가 거기다 물 50 g을 쏟음', '(교재 문제가 우리 집 부엌에)', '~티도 안 나길래 모른 척함'] },
          { v: { type: 'big', n: '8%', t: '염도계에 찍힌 숫자' }, lines: ['근데 엄마가 돌아오자마자', '소금물에 염도계를 꽂았는데', '10%여야 할 게 8%가 찍힘', "엄마: '너 여기 물 탔지'", '!어떻게 알았지'] },
          { v: { type: 'donut', items: [{ l: '소금', n: 20 }, { l: '물', n: 180 }], center: '200 g' }, lines: ['억울해서 직접 따져 봤는데', '10%는 10 g이 아니라 비율이라', '200 g의 10%가 소금인 거임', '200 × 0.1 = ==20 g==', '(나머지 180 g이 물)'] },
          { v: { type: 'stack', title: '물 50 g을 쏟으면', cols: [{ t: '쏟기 전', items: [{ l: '소금', n: 20, t: '20 g' }, { l: '물', n: 180, t: '180 g' }] }, { t: '쏟은 후', items: [{ l: '소금', n: 20, t: '20 g' }, { l: '물', n: 230, t: '230 g' }] }] }, lines: ['내가 쏟은 건 물뿐이라', '소금은 그대로 20 g인데', '물만 180 g에서 230 g이 됨', '그래서 소금물 전체가', '200 + 50 = ==250 g=='] },
          { v: { type: 'eq', parts: [{ t: '20 g', s: '소금의 양' }, '÷', { t: '250 g', s: '소금물의 양' }, '×', { t: '100', s: '%로 바꾸기' }, '=', { t: '8%', s: '농도' }] }, lines: ['==농도==는 소금물 가운데', '소금이 차지하는 몫이라서', '소금을 전체로 나누고', '100을 곱해 %로 바꾸는 건데', '20 ÷ 250 × 100', '!정확히 8%가 나옴'] },
          { v: { type: 'chat', msgs: [{ who: '나', t: '엄마... 사실 물 50 g 쏟았어', me: true }, { who: '엄마', t: '그럴 줄 알았다. 소금 더 넣자' }] }, lines: ['염도계는 거짓말을 안 했던 것', '물이 늘면 소금이 그대로여도', '농도는 내려갈 수밖에 없거든', '결국 자수하고 소금을 더 넣음', '#물을 타도 소금은 그대로', '(등짝은 한 대로 끝남)'] }],
        quiz: { q: '농도가 20%인 소금물 100 g에 물 100 g을 더 넣으면 농도는 몇 %가 되는가?', opts: ['10%', '20%', '5%', '15%'], why: '소금은 100 × 0.2 = 20 g 그대로이고 소금물은 200 g이 되므로 20 ÷ 200 × 100 = 10%.' } } },
    
    { id: 'market', kind: '개념', open: 'gauge',
      page: '수요 법칙: 가격이 오르면 수요량이 줄고, 가격이 내리면 수요량이 늘어난다.\n공급 법칙: 가격이 오르면 공급량이 늘고, 가격이 내리면 공급량이 줄어든다.\n균형 가격: 수요량과 공급량이 일치하는 가격.\n가격이 균형 가격보다 높으면 초과 공급(팔리지 않고 남음)이 생겨 가격이 내려가고, 균형 가격보다 낮으면 초과 수요(모자람)가 생겨 가격이 올라간다.',
      card: { kind: '개념', name: '균형 가격', core: '값이 오르면 사려는 양은 줄고 팔려는 양은 늘어서, 둘이 딱 맞는 값으로 가격이 모인다',
        must: [
          { k: '수요량', t: '수요 법칙: 가격이 오르면 수요량이 줄고, 가격이 내리면 수요량이 늘어난다', easy: '비싸면 덜 사고 싸면 더 산다', why: '같은 돈으로 살 수 있는 게 줄어드니까' },
          { k: '공급량', t: '공급 법칙: 가격이 오르면 공급량이 늘고, 가격이 내리면 공급량이 줄어든다', easy: '비싸게 팔리면 더 만들고 싸면 덜 만든다', why: '비쌀수록 파는 쪽에 남는 게 많아서' },
          { k: '균형 가격', t: '수요량과 공급량이 일치하는 가격', easy: '사려는 양과 팔려는 양이 딱 맞는 값', why: '' },
          { k: '초과 공급', t: '가격이 균형 가격보다 높으면 초과 공급(남음)이 생겨 가격이 내려간다', easy: '비싸서 남으면 값을 내리게 됨', why: '남은 걸 팔려면 값을 내릴 수밖에 없어서' },
          { k: '초과 수요', t: '가격이 균형 가격보다 낮으면 초과 수요(모자람)가 생겨 가격이 올라간다', easy: '싸서 모자라면 값이 오르게 됨', why: '줄을 서서라도 사려 하니 올려도 팔려서' }],
        words: ['수요량 = 그 값에 사려는 양', '공급량 = 그 값에 팔려는 양', '균형 가격 = 사려는 양과 팔려는 양이 같아지는 값', '초과 공급 = 팔 것이 남아도는 상태', '초과 수요 = 살 사람이 더 많아 모자란 상태'],
        calc: [],
        trap: '값을 내리면 많이 팔리니 무조건 이득이라고 믿는다(사실은 모자라서 손님을 놓친다)',
        shape: '하나가 오르면 한쪽은 줄고 다른 쪽은 늘어, 둘이 만나는 한 점이 생긴다' },
      out: { ideas: ['축제 슬러시 값을 두 번이나 잘못 매긴 우리 동아리', '콘서트 표가 순식간에 매진되고 웃돈이 붙는 걸 본 나', '급식 인기 메뉴만 늘 모자란 까닭이 궁금한 나'], pick: 1, why: '비싸서 남는 일(초과 공급)과 싸서 모자란 일(초과 수요)을 사흘 동안 직접 겪고, 두 선이 만나는 균형 가격까지 숫자로 보여 줄 수 있다. 콘서트 표는 모자란 쪽만 보임',
        odd: '첫날부터 50잔을 만든 까닭이 없으면 억지 → 5천 원이면 대박이라고 믿고 신나서',
        form: '가격을 두 번 잘못 매긴 썰',
        plan: '누가·어디서: 사흘짜리 학교 축제에서 슬러시 부스를 연 우리 동아리 / 건 것: 부스 장사의 성패 / 착각: 비싸게 받으면 많이 벌고, 싸게 팔면 무조건 이득 / 꼬임: 첫날 5천 원엔 50잔 중 48잔이 남고(초과 공급), 둘째 날 천 원엔 10잔만 만들어 70명이 못 삼(초과 수요) / 풀림: 값이 오르면 수요량은 줄고 공급량은 늘어 3천 원에서 30잔으로 딱 만남(균형 가격) / 결말: 셋째 날 3천 원에 30잔 완판 / 숫자: 5천 원에 만든 50잔·팔린 2잔·남은 48잔, 천 원에 사려는 80잔·만든 10잔·모자란 70잔, 3천 원에 30잔',
        tell: '사흘짜리 학교 축제에 우리 동아리가 슬러시 부스를 엶. 비싸게 받으면 많이 번다고 믿고 첫날 5천 원에 50잔을 만들었는데 2잔만 팔리고 48잔이 남음(초과 공급). 그래서 둘째 날은 천 원으로 내렸는데, 싸게 팔면 버는 게 없다며 10잔만 만들었더니 80명이 몰려 70명이 그냥 돌아감(초과 수요). 그날 밤 값마다 사려는 양과 팔려는 양을 적어 보니 값이 오르면 수요량은 줄고 공급량은 늘어서 3천 원에서 30잔으로 딱 만남(균형 가격). 셋째 날은 3천 원에 30잔을 만들어 다 팖. / 숫자: 5천 원에 만든 50잔·팔린 2잔·남은 48잔, 천 원에 사려는 80잔·만든 10잔·모자란 70잔, 3천 원에 30잔',
        lesson: '수요량과 공급량이 딱 맞는 값이 균형 가격이다',
        map: ['수요 법칙 → 5천 원엔 2잔, 천 원엔 80잔을 사려 함', '공급 법칙 → 5천 원이면 50잔, 천 원이면 10잔만 만들고 싶음', '균형 가격 → 30잔이 딱 맞은 3천 원', '초과 공급 → 첫날 남은 48잔', '초과 수요 → 둘째 날 못 사고 돌아간 70명'],
        cuts: ['사건 · gauge · 첫날 5천 원에 팔았더니 50잔 중 48잔이 남음', '원인 · scale · m1,m4 · 비싸니 2잔만 사려 해서 남은 것(초과 공급)', '둘째 날 · chat · m2 · 천 원으로 내리자 버는 게 없다며 10잔만 만들기로 함', '꼬임 · bars · m1,m5 · 80명이 몰려 70명이 못 사고 돌아감(초과 수요)', '풀림 · line · m1,m2,m3 · 값마다 두 양을 적어 보니 3천 원에서 30잔으로 만남', '결말 · table · m3 · 셋째 날 3천 원에 30잔 완판'],
        easy: '사려는 양과 팔려는 양이 같아지는 값', hook: '50잔 만들고 2잔 팔림 🥶', title: '두 번 틀린 가격표', keep: '균형 가격: 수요량 = 공급량, 높으면 초과 공급, 낮으면 초과 수요',
        scenes: [
          { v: { type: 'gauge', v: 96, t: '48잔', l: '50잔 중 남은 양', bad: true }, lines: ['축제 첫날 우리 슬러시 부스', "'한 잔 5천 원이면 대박'이라며", '신나서 50잔을 만들어 놨는데', '!팔린 건 단 2잔'] },
          { v: { type: 'scale', a: { t: '만든 양', n: '50잔' }, b: { t: '사려는 양', n: '2잔' }, heavy: 'a' }, lines: ['비싸면 살 사람이 확 줄거든', '그 값에 사려는 양이 ==수요량==', '5천 원엔 그게 고작 2잔이라', '48잔이 고스란히 남았음', '이렇게 남는 게 초과 공급인데', '~남으면 값을 내릴 수밖에 없음'] },
          { v: { type: 'chat', msgs: [{ who: '부장', t: '오늘은 천 원! 대신 10잔만 만들어' }, { who: '나', t: '왜 10잔만요?', me: true }, { who: '부장', t: '천 원엔 팔아도 버는 게 없잖아' }] }, lines: ['그래서 둘째 날은 천 원으로 내림', '근데 부장이 10잔만 만들자고 함', '싸게 팔면 버는 게 없다는 것', '그 값에 팔려는 양이 ==공급량==', '값이 내리면 공급량도 줄어듦'] },
          { v: { type: 'bars', title: '천 원일 때', items: [{ l: '수요량', n: 80, t: '80잔' }, { l: '공급량', n: 10, t: '10잔' }], hi: 0, gap: '70잔 모자람' }, lines: ['싸니까 무려 80명이 줄을 섰는데', '슬러시는 달랑 10잔뿐이라', '!70명이 그냥 돌아감', '이렇게 모자란 게 ==초과 수요==', '웃돈 주고라도 사려 하니까', '~모자라면 값이 올라감'] },
          { v: { type: 'line', title: '값마다 사려는 양·팔려는 양', pts: [80, 55, 30, 12, 2], pts2: [10, 20, 30, 40, 50], names: ['수요량', '공급량'], labels: ['1천', '2천', '3천', '4천', '5천'], x: '가격', y: '잔 수', cross: '균형 가격', zones: ['초과 수요', '초과 공급'] }, lines: ['그날 밤 값마다 싹 적어 봤는데', '값이 오를수록 수요량은 줄고', '공급량은 늘어나는 거임', '(수요 법칙과 공급 법칙)', '두 선이 3천 원에서 딱 만남', '이 값이 ==균형 가격=='] },
          { v: { type: 'table', cols: ['값', '수요량', '공급량', '결과'], rows: [['5천 원', '2잔', '50잔', '48잔 남음'], ['1천 원', '80잔', '10잔', '70잔 모자람'], ['3천 원', '30잔', '30잔', '딱 맞음']], hi: 2 }, lines: ['셋째 날은 3천 원에', '딱 30잔만 만들었더니', '30잔이 싹 다 팔림', '남지도 모자라지도 않은 것', '#값은 균형 가격으로', '(부장이 사흘 만에 웃었음)'] }],
        quiz: { q: '어떤 상품의 가격이 균형 가격보다 높을 때 나타나는 현상으로 옳은 것은?', opts: ['초과 공급이 생겨 가격이 내려간다', '초과 수요가 생겨 가격이 올라간다', '초과 공급이 생겨 가격이 올라간다', '수요량과 공급량이 일치한다'], why: '균형 가격보다 비싸면 수요량은 줄고 공급량은 늘어 물건이 남으므로(초과 공급) 가격이 내려간다.' } } },
    
    { id: 'bep', kind: '자료', open: 'chat',
      page: '[자료] ㈜한빛제과의 쿠키 한 상자: 판매가격 5,000원, 단위당 변동비 2,000원, 월 고정비 300만 원.\n단위당 공헌이익 = 판매가격 − 단위당 변동비\n손익분기점 판매량 = 고정비 ÷ 단위당 공헌이익\n손익분기점(BEP)에서는 이익이 0이다.',
      card: { kind: '자료', name: '손익분기점', core: '한 개 팔아 남는 돈으로 매달 나가는 돈을 다 메우는 판매량이 손익분기점이고, 그걸 넘어야 이익이다',
        must: [
          { k: '단위당 변동비', t: '㈜한빛제과 쿠키 한 상자: 판매가격 5,000원, 단위당 변동비 2,000원', easy: '한 상자 팔 때마다 드는 돈(재료비 등)', why: '' },
          { k: '고정비', t: '월 고정비 300만 원', easy: '하나도 안 팔려도 매달 나가는 돈', why: '' },
          { k: '공헌이익', t: '단위당 공헌이익 = 판매가격 − 단위당 변동비 = 5,000 − 2,000 = 3,000원', easy: '한 상자 팔 때마다 남는 돈', why: '이 돈이 모여 고정비를 메우기 때문에 따로 본다' },
          { k: '손익분기점', t: '손익분기점 판매량 = 고정비 ÷ 단위당 공헌이익 = 300만 ÷ 3,000 = 1,000상자', easy: '본전이 되는 판매량', why: '상자당 남는 돈으로 고정비를 몇 상자에 메우는지 세려고 나눈다' },
          { k: 'BEP', t: '손익분기점(BEP)에서는 이익이 0이다', easy: '딱 본전, 그보다 더 팔아야 이익', why: '' }],
        words: ['단위당 변동비 = 한 상자마다 드는 돈', '고정비 = 안 팔려도 매달 나가는 돈', '공헌이익 = 한 상자 팔아 남는 돈', '손익분기점 = 본전이 되는 지점', 'BEP = 손익분기점의 영어 약자'],
        calc: ['단위당 공헌이익 = 5,000 − 2,000 = 3,000원', '손익분기점 판매량 = 3,000,000 ÷ 3,000 = 1,000상자'],
        trap: '한 개 팔아 남는 돈에 판 개수를 곱한 것을 이익이라고 믿는다(사실은 고정비를 먼저 메워야 한다)',
        shape: '하나당 남는 것을 쌓아 정해진 큰 짐을 다 메운 뒤부터가 진짜 남는 것' },
      out: { ideas: ['500상자 팔렸으니 시급 올려 달라고 따진 한빛제과 알바생', '줄 서서 사 먹는 한빛제과가 문 닫는다는 소문에 놀란 단골', '한빛제과를 물려받고 첫 달 통장을 열어 본 사장님 딸'], pick: 1, why: "'상자당 남는 돈 × 판 상자'를 이익으로 아는 건 가게 사정을 모르는 알바생이 정말로 하는 계산이고, 내 시급이 걸려 있다. 고정비는 사장님만 아는 숫자라 장부를 펴는 순간 판이 뒤집힌다. 교재 숫자의 주인(한빛제과)도 바꾸지 않는다. 단골은 장부를 볼 수 없어 버림",
        odd: '알바생이 가게 고정비를 알면 억지 → 사장님이 장부를 펴 보여 줘서 처음 알게 됨',
        form: '따지러 갔다가 되레 조용해진 썰',
        plan: '누가·어디서: 한빛제과에서 알바하는 나와 사장님 / 건 것: 내 시급 인상 / 착각: 한 상자에 3,000원 남으니 500상자 팔면 150만 원을 번 것 / 꼬임: 사장님이 편 장부에 매달 나가는 고정비 300만 원이 있음 / 풀림: 300만 ÷ 3,000 = 1,000상자가 손익분기점. 500상자면 150만 − 300만 = 150만 원 적자 / 결말: 시급 얘기를 접고, 1,000상자 넘는 달에 올려 받기로 함 / 숫자: 판매가격 5,000원·변동비 2,000원·공헌이익 3,000원, 판 양 500상자, 고정비 300만 원, 손익분기점 1,000상자, 150만 원 적자',
        tell: '내가 알바하는 한빛제과가 이번 달 쿠키를 무려 500상자나 팖. 한 상자에 3,000원씩 남는다길래 곱해 보니 150만 원이라, 이만큼 벌면서 시급은 왜 그대로냐고 사장님한테 따지러 감. 근데 사장님이 말없이 장부를 펴는데, 하나도 안 팔려도 매달 나가는 고정비가 300만 원이었음. 상자당 남는 3,000원으로 그 300만 원부터 메워야 하니 300만 ÷ 3,000 = 1,000상자를 팔아야 겨우 본전(손익분기점)인 거임. 500상자면 150만 − 300만, 150만 원 적자였던 것. 나는 시급 얘기를 조용히 접었고, 사장님은 1,000상자 넘기는 달에 올려 주기로 함. / 숫자: 판매가격 5,000원·단위당 변동비 2,000원·공헌이익 3,000원, 이번 달 판매량 500상자, 고정비 300만 원, 손익분기점 1,000상자, 500상자일 때 150만 원 적자',
        lesson: '고정비를 다 메우는 판매량을 넘어야 이익이다',
        map: ['판매가격 5,000원·단위당 변동비 2,000원 → 쿠키 한 상자 값과 재료비', '고정비 300만 원 → 사장님 장부에만 적혀 있던 매달 나가는 돈', "공헌이익 3,000원 → 내가 곱한 '한 상자에 남는 돈'", '손익분기점 1,000상자 → 본전이 되는 판매량', 'BEP에서 이익 0 → 500상자는 그 절반이라 적자'],
        cuts: ['사건 · chat · 쿠키가 500상자나 팔렸으니 시급을 올려 달라고 사장님한테 따지러 감', '내 계산 · receipt · m1,m3,c1 · 한 상자에 3,000원이 남으니 500상자면 150만 원을 벌었다고 셈함', '반전 · bars · m2 · 사장님이 편 장부에 매달 나가는 고정비 300만 원이 적혀 있음', '쉬운 풀이 · term · m5 · 본전이 되는 판매량(손익분기점)이 뭔지 알아들음', '계산 · eq · m4,c2 · 고정비를 상자당 남는 돈으로 나누니 1,000상자', '그래프 · line · m5 · 판 돈과 나간 돈 두 선이 1,000상자에서 만나고 500상자는 적자 구역', '결말 · vs · 150만 원 이익이 아니라 적자였고, 시급은 1,000상자 넘는 달에 올려 받기로 함'],
        easy: '본전이 되는 판매량', hook: '쿠키 500상자 팔았는데 😨', title: '장부 보고 입 닫음', keep: '손익분기점 판매량 = 고정비 ÷ (판매가격 − 단위당 변동비)',
        scenes: [
          { v: { type: 'chat', msgs: [{ who: '나', t: '사장님, 시급 좀 올려 주세요', me: true }, { who: '사장님', t: '...너 장부 한번 볼래?' }] }, lines: ['내가 알바하는 한빛제과', '이번 달에 쿠키를', '무려 500상자나 팔았음', '(포장하다 손목 나가는 줄)', '그래서 당당하게 따지러 감', '~근데 사장님 표정이 이상함'] },
          { v: { type: 'receipt', title: '쿠키 한 상자', rows: [['판매가격', '5,000원'], ['단위당 변동비', '−2,000원']], total: ['공헌이익', '3,000원'] }, lines: ['내 계산은 이랬음', '한 상자 값이 5,000원인데', '재료비처럼 팔 때마다 드는', '==단위당 변동비==가 2,000원', '남는 3,000원이 공헌이익', '500상자면 150만 원 아님?'] },
          { v: { type: 'bars', title: '이번 달 한빛제과', items: [{ l: '공헌이익 합계', n: 150, t: '150만 원' }, { l: '고정비', n: 300, t: '300만 원' }], hi: 1, gap: '150만 모자람' }, lines: ['사장님이 말없이 장부를 폄', '월세에 오븐 할부까지', '하나도 안 팔려도 나가는 돈', '이게 ==고정비==인데', '!매달 무려 300만 원', '내가 센 150만으론 절반'] },
          { v: { type: 'term', w: '손익분기점', en: 'BEP', easy: '번 돈과 쓴 돈이 딱 같아지는 판매량', like: '뷔페에서 낸 돈만큼 딱 먹은 순간' }, lines: ["사장님: '아직 본전도 안 됐어'", '상자당 남는 3,000원으로', '고정비부터 다 메워야 본전', '그 지점이 ==손익분기점==', '(BEP, 여기선 이익이 딱 0원)', '~그럼 몇 상자면 본전임?'] },
          { v: { type: 'eq', parts: [{ t: '300만 원', s: '고정비' }, '÷', { t: '3,000원', s: '단위당 공헌이익' }, '=', { t: '1,000상자', s: '손익분기점 판매량' }] }, lines: ['메워야 할 돈이 300만 원', '한 상자에 3,000원씩 메우니까', '몇 상자가 필요한지 세려고', '고정비를 공헌이익으로 나눔', '!자그마치 1,000상자', '(우리가 판 건 500상자...)'] },
          { v: { type: 'line', title: '상자 수에 따른 돈', pts: [0, 250, 500, 750], pts2: [300, 400, 500, 600], names: ['판 돈', '나간 돈'], labels: ['0', '500', '1,000', '1,500'], x: '상자 수', y: '만 원', u: '만', cross: '손익분기점', zones: ['!적자', '이익'] }, lines: ['판 돈과 나간 돈을 그려 봄', '판 돈은 상자당 5,000원씩 늘고', '나간 돈은 300만에서 시작해', '상자당 2,000원씩 늘어남', '둘이 1,000상자에서 만나는데', '~500상자는 아직 적자 구역'] },
          { v: { type: 'vs', a: { e: '🤑', t: '내 계산', d: '150만 원 남는 줄' }, b: { e: '📉', t: '장부', d: '150만 원 적자' }, win: 'b' }, lines: ['500상자면 150만 − 300만', '!150만 원 적자였던 것', '시급 얘기는 조용히 접음', "'1,000상자 넘기면 올려 줄게'", '#본전 넘어야 이익', '(다음 달부터 전단지 돌림)'] }],
        quiz: { q: '판매가격 10,000원, 단위당 변동비 6,000원, 고정비 200만 원일 때 손익분기점 판매량은?', opts: ['500개', '200개', '334개', '2,000개'], why: '단위당 공헌이익은 10,000 − 6,000 = 4,000원이고, 2,000,000 ÷ 4,000 = 500개다.' } } }
    ],
    /* an example's card as the designer sees it (the terms and what the page says; the easy words are the writer's business) */
    shotCard(c) {
      return JSON.stringify({ kind: c.kind, name: c.name, core: c.core, must: c.must.map((m) => (m.k ? m.k + ': ' : '') + m.t), calc: c.calc, trap: c.trap, shape: c.shape });
    },
    /* ② what the designer answers */
    shotDesign(o) {
      const d = {};
      ['ideas', 'pick', 'why', 'form', 'plan', 'lesson', 'map', 'cuts', 'hook', 'title'].forEach((k) => { d[k] = o[k]; });
      return JSON.stringify(d);
    },
    /* ③ what the writer is handed (the design without its candidates) and what the writer answers, one scene a line */
    shotBrief(o) {
      return JSON.stringify({ form: o.form, plan: o.plan, lesson: o.lesson, map: o.map, cuts: o.cuts });
    },
    shotStory(o) {
      const J = JSON.stringify, head = {};
      ['easy', 'hook', 'title', 'keep'].forEach((k) => { head[k] = o[k]; });
      return J(head).slice(0, -1) + ',"scenes":[\n' + o.scenes.map((s) => J(s)).join(',\n') + '],\n"quiz":' + J(o.quiz) + '}';
    },
    /* two examples for the writer: one of the page's own kind and one of another kind with a different first picture.
       Which two is counted from the page number, so neighbouring pages see different pairs. They show the format and how a
       card's must becomes a story; they are never the design of the page (the prompt says so, and the examples are from
       eight different subjects so that no subject's habits are learned). */
    shotsFor(n, kind, text) {
      const S = this.SHOTS, by = (id) => S.find((x) => x.id === id);
      const PREF = { '공식': ['density', 'bep', 'median', 'market'], '개념': ['market', 'median', 'density', 'while'], '예제': ['saltwater', 'median', 'bep'], '문제': ['saltwater', 'bep', 'median'],
        '자료': ['bep', 'saltwater', 'median'], '사례': ['daedong', 'offer'], '규칙': ['offer', 'daedong', 'market'] };
      n = Math.abs(n | 0);
      const pref = (PREF[kind] || PREF['개념']).slice();
      const codey = /(^|\n)\s*(def |for .* in |while .*:|print\(|#include|public |function |let |const |return |import )/.test(String(text || ''));
      const first = by(codey ? 'while' : pref[n % pref.length]) || S[0];
      const rest = S.filter((x) => x.id !== first.id && x.kind !== first.kind && x.open !== first.open);
      const second = rest[(n * 3 + 1) % rest.length] || S.find((x) => x.id !== first.id);
      return [first, second];
    },
    /* four examples for the designer: the page's own kind first, then three of other kinds (counted from the page number) */
    designShotsFor(n, kind, text) {
      const S = this.SHOTS, first = this.shotsFor(n, kind, text)[0];
      const rest = S.filter((x) => x.id !== first.id), out = [first], kinds = {};
      kinds[first.kind] = 1;
      n = Math.abs(n | 0);
      for (let i = 0; i < rest.length && out.length < 4; i++) { const x = rest[(n * 3 + i) % rest.length]; if (!kinds[x.kind]) { kinds[x.kind] = 1; out.push(x); } }
      for (let i = 0; i < rest.length && out.length < 4; i++) { const x = rest[(n * 3 + i) % rest.length]; if (out.indexOf(x) < 0) out.push(x); }
      return out;
    },
    pageRead({ n, title, text, hasImage, formulas }) {
      const S = this.SHOTS, ex = [S.find((x) => x.id === 'saltwater'), S.find((x) => x.id === 'offer')].filter(Boolean);
      return `[[TGE1203:READ p=${n}]]
너는 교재 한 쪽을 썰 작가에게 넘기기 전에 해부하는 편집자다. 이 쪽이 가르치는 것을 하나도 빠뜨리지 않고, 틀리지 않게, 쉬운 말로 뽑아 '해부 카드'를 만든다. 썰은 쓰지 않는다. 과목은 무엇이든 될 수 있다.

0. 먼저 건너뛸 쪽인지 본다
${this.READ_SKIP}

1. 카드에 적는 것
- kind: 이 쪽의 성격 하나. 개념(뜻·원리) | 공식 | 예제(풀이가 있는 문제. 교재가 연습용으로 지어낸 회사·사람의 숫자로 셈해 보이는 쪽도 예제다) | 문제(풀이가 없는 문제) | 자료(실제 회사·기관·통계·실험의 표·숫자·도식) | 사례(실제 있었던 일: 역사 속 사건·제도·인물, 판례, 기업이나 실험의 실제 사례. 연도와 실존 인물이 나오는 역사 내용은 사례다) | 규칙(조건·절차·분류)
- name: 이 쪽의 개념 이름(교재 용어 그대로, ≤12자)
- core: 이 쪽이 결국 하려는 말 한 문장(≤60자). 초등학교 6학년이 알아듣는 말로 쓰되 뜻은 교재 그대로.
- must: 이 쪽에서 시험에 나올 만한 것 전부(3~9개). 정의, 조건, 공식, 구분, 원인과 결과, 핵심 숫자, 표·도식의 칸. 쪽에 있는 것만 적고, 쪽에 있는 것은 빼지 않는다. 항목마다
  k: 그 항목의 교재 용어나 핵심 숫자(화면에 글자 그대로 나와야 할 낱말, ≤12자. 마땅한 낱말이 없으면 "")
  t: 교재가 말한 내용(교재의 표현·숫자·기호 그대로, ≤60자). 공식은 교재 용어로 한 줄.
  easy: 그 내용을 초등학교 6학년 말로 푼 것(≤30자). 비유가 아니라 실제 뜻.
  why: 왜 그런지, 왜 그렇게 하는지 한마디(≤40자). 공식이면 왜 더하고 빼고 나누는지. 쪽에 이유가 없으면 누구나 수긍할 이유를 적고, 자신이 없으면 ""로 둔다.
- words: 이 쪽에 나오는 교재 용어마다 "용어 = 쉬운 말"(쉬운 말 ≤16자, 그 용어의 실제 뜻). 영어 약자도 넣는다. must의 t에 쓰인 말 가운데 이 과목을 처음 보는 학생이 모를 말은 기초 낱말이라도 넣는다. 일상 낱말은 넣지 않는다. 2~12개.
- calc: 쪽에 계산이 있거나(예제), 쪽의 숫자로 풀어야 하면(문제·자료) 풀이를 한 줄에 한 단계씩 "무엇 = 식 = 값"으로 끝까지 적는다(계산 단계만 적고, 쪽의 자료를 다시 옮겨 적지 않는다). 숫자는 쪽에 있는 것만 쓰고 한 줄씩 직접 검산한다. 문제가 구하라고 한 것은 끝까지 다 구한다. 풀이에 필요한 공식이 이 쪽에 없으면 <앞에서 배운 공식>에서 찾아 쓰고, 거기에도 없으면 그 과목 교과서의 표준 공식을 쓴다(확실히 아는 것만. 확실하지 않은 단계는 적지 않는다). 계산이 없는 쪽은 [].
- trap: 처음 배우는 사람이 이 내용에서 가장 흔히 하는 착각 하나(≤45자). "…라고 믿는다(사실은 …)" 꼴로. 이 쪽의 결론(core)을 거꾸로 알거나 절반만 아는 착각이고, 그렇게 믿는 사람이 생활에서 실제로 틀린 행동을 해서 손해를 보게 되는 착각이다(더 많이 넣는다, 먼저 판다, 안 갚아도 된다고 여긴다, 확인 없이 믿고 맡긴다). 사람들이 정말로 그렇게 여기는 것을 적는다. 결론의 말만 뒤집어 아무도 믿지 않을 문장(불을 줄이면 물이 더 빨리 끓는다)을 만들지 않는다. 보통은 결론의 한쪽을 모르고 지나치는 것이다(불 세기만 보고 물의 양은 상관없다고 여긴다). 용어 하나를 다른 용어로 헷갈리는 것, 곁가지 항목이나 연도 하나에 관한 착각, 표기·철자·부호·단위 같은 형식 실수는 trap이 아니다(그런 주의 사항은 must에 넣는다). 예제·문제는 그 풀이에서 가장 흔히 빠뜨리거나 거꾸로 하는 단계를 적는다.
- shape: 이 개념의 뼈대를 과목 낱말 없이 한 줄로(≤40자). 무엇과 무엇이 어떤 관계인지. 예: "전체는 두 부분의 합이다", "조건 둘이 다 맞아야 성립한다", "먼저 일어난 일이 다음 일을 부른다", "하나를 늘리면 다른 하나가 준다", "문턱을 넘은 부분에만 더 센 규칙이 붙는다", "겉으로 보이는 값과 실제 값이 다르다".

2. 지킬 것
- 교재에 없는 사실·숫자를 보태지 않는다. 교재의 숫자·단위·부호를 바꾸지 않는다.
- easy와 words는 쉬워야 하지만 뜻이 달라지면 안 된다. 비슷한 다른 개념의 뜻을 적지 않는다.
- 표가 있으면 줄 이름과 숫자를 must나 calc에 옮긴다(작은 표는 전부, 큰 표는 계산에 쓰이는 줄과 합계).
- 곱하기 ×, 나누기 ÷, 빼기 −를 쓴다. $ \\ ^ 같은 수식 기호는 쓰지 않는다.

출력: JSON 하나만. 설명·코드블록 없이.
{"kind":"","name":"","core":"","must":[{"k":"","t":"","easy":"","why":""}],"words":["용어 = 쉬운 말"],"calc":[],"trap":"","shape":""}

<예시>
형식만 보여 주는 예시 두 개다.
${ex.map((x, i) => `예시 ${i + 1} 쪽 내용: ${JSON.stringify(x.page)}\n${JSON.stringify(x.card)}`).join('\n')}
</예시>

<이번 쪽>
자료: ${title || '(제목 없음)'} · p.${n}
${formulas && formulas.length ? `<앞에서 배운 공식> ${formulas.join(' · ')} </앞에서 배운 공식>\n` : ''}${hasImage ? (String(text || '').replace(/\s/g, '').length < 40 ? '첨부한 사진이 이 쪽이다. 글자 대신 사진 속 표·그림·도식을 직접 읽고, 거기 적힌 이름표(칸 이름)와 숫자를 must에 옮긴다. 사진에 배울 내용이 없으면(표지·빈 풀이 칸) skip. 사진에 그림·도식·그래프·표가 있으면 skip하지 않는다.\n' : '첨부한 사진이 이 쪽이다. 글보다 그림·표에 내용이 많다. 사진 속 표·도식의 이름표(칸 이름)와 숫자를 직접 읽어 must와 calc에 옮긴다.\n') : ''}쪽 내용:
"""
${text || '(글자 없음)'}
"""
</이번 쪽>`;
    },
    /* ② 설계. owner: "매번 설계하게 해야한다니까? 맞춤형으로?" The designer has no list of stages or plots to pick from: it finds,
       for this page's concept, an event in which the concept itself happens, and lays out the scenes. Three candidates first,
       because the first idea a small model has is the frame that fits any concept (an exam with a prize, a bet). */
    pageDesign({ n, title, text, card, near, prior, fix, prev }) {
      const shots = this.designShotsFor(n, card && card.kind, text);
      return `[[TGE1203:DESIGN p=${n}]]
너는 조회수가 터지는 '공부 썰 쇼츠'의 기획자다. 교재 한 쪽의 해부 카드를 받아 이 쪽만을 위한 썰의 설계도를 짠다. 글은 작가가 쓴다. 너는 무슨 사건으로, 어떤 장면 순서로, 어떤 그림으로 보여 줄지를 정한다. 과목은 무엇이든 될 수 있다.
독자는 이 과목을 처음 보는 중·고·대학생이다. 릴스 대신 볼 만큼 재밌어야 하고, 다 보고 나면 이 쪽으로 시험을 볼 수 있어야 한다. 화면은 장면(카드)을 위아래로 넘겨 읽는 방식이고, 장면마다 그림 하나와 짧은 글 몇 줄이 뜬다.

해부 카드 읽는 법: core는 이 쪽의 결론. must는 빠뜨리면 안 되는 것(위에서부터 m1, m2 …). calc는 검산을 마친 풀이. trap은 처음 배우는 사람이 흔히 하는 착각. shape는 이 개념의 뼈대다.

1. 사건 후보 3개를 낸다 (ideas)
이 쪽의 개념이 독자의 생활에서 실제로 벌어지는 사건을, 서로 다른 무대에서 3개 떠올린다. 후보마다 한 줄(≤45자): 누구에게 무슨 일이 벌어지는지.
찾는 법: shape와 같은 꼴로 굴러가는 일을 생활에서 찾는다. trap의 착각을 믿는 사람이라면 그 자리에서 실제로 할 법한 행동을 정한다. 그 행동이 곧바로 망가뜨리는 것이 '건 것'이다. trap이 셈이나 방향을 거꾸로 하는 실수라면(곱할 것을 나눔, 늘 것을 줄 것으로 앎) 사람이 생활에서 실제로 그렇게 여기는 믿음으로 옮겨 잡는다(물이 많아도 똑같이 끓을 줄 안다, 넣을수록 좋은 줄 안다). 또래 누구도 믿지 않을 말(불을 줄이면 더 빨리 끓는다)을 주인공이 믿게 하지 않는다. 무대는 독자가 매일 겪는 곳에서 먼저 찾는다(집, 학교, 학원, 편의점, 동아리, 알바, 중고 거래, 단톡방, 게임).
좋은 사건의 조건
- 개념을 빼면 사건이 성립하지 않는다. 다른 개념을 넣어도 그대로 굴러가는 사건이면 틀린 것이다.
- 착각은 이 개념의 뜻에 관한 것이다. 주인공은 개념을 거꾸로 알거나 절반만 알아서 틀린 행동을 한다. 표기·철자·부호·단위를 틀리는 형식 실수나 개념과 상관없는 사정(돈이 모자람, 늦음, 깜빡함)으로 꼬이는 사건은 틀린 것이다. 그런 주의 사항은 '알고 보니' 장면에서 알려 준다.
- 주인공이 착각(trap)대로 행동했다가 일이 꼬이고, 이 쪽의 개념이 그 까닭을 밝히면서 풀린다.
- 단순하다. 한 곳에서, 이어진 한 때에 벌어지는 일 하나다. 나오는 사람은 주인공과 상대 한 사람까지다. 다만 교재가 가르는 두 쪽이 있으면(빌려준 쪽과 돈을 댄 쪽, 사는 쪽과 파는 쪽) 그 두 쪽은 서로 다른 사람으로 세운다. 한 사람에게 두 쪽을 다 맡기지 않는다.
- 주인공은 독자 또래이거나 독자가 잘 아는 처지의 사람이다(학생, 알바생, 손님, 동네 가게 주인, 무엇을 처음 해 보는 사람). 독자가 겪어 본 적 없는 직장 안의 일(보고서, 결재, 회의)은 사건으로 잡지 않는다.
- 건 것은 사건 안에 있고 손에 잡힌다. 착각대로 한 행동이 곧바로 망가뜨리는 돈·물건·시간·자리·약속이다. 체면이나 기분만 걸린 사건은 약하다(체면은 덤으로만 얹는다). 밖에서 따로 붙인 상·벌·기한이 아니다.
- 실제로 그렇게 벌어질 수 있다. 차례대로 머릿속에 그려 봐서 말이 안 되는 데가 없다.
- 크다·작다, 앞·뒤, 먼저·나중을 견주는 것이 핵심인 사건은 누구나 바로 견줄 수 있는 숫자로 짠다(번호표, 금액, 무게, 시각). 가나다순·알파벳순처럼 머릿속으로 따져야 하는 차례는 쓰지 않는다.
- must의 대부분이 사건 속의 물건·순간·숫자와 짝지어진다. 짝이 없는 must(반대 경우, 다른 종류, 예외, 배경 사실)를 넣으려고 사람이나 사건을 늘리지 않는다(4번의 '알고 보니' 장면에서 알려 준다).
- 숫자가 있는 쪽은 교재의 숫자를 그대로 쓸 수 있는 사건이다.
- 친구에게 먼저 말을 꺼내고 싶어지는 일이다: 손해 봤다, 들통났다, 속을 뻔했다, 뒤집었다, 억울했다, 창피했다.
쓰지 않는 틀: 시험·수행평가·숙제·발표에서 이 내용을 틀리거나 맞히는 사건, 내기, 맞히면 상을 받고 틀리면 벌을 받는 사건, 누가 설명해 주는 것을 듣는 사건, 꿈·상상. 어떤 개념을 넣어도 굴러가서 개념과 사건이 따로 논다.
쪽의 성격(kind)에 맞춘다
- 실제 있었던 일을 다루는 쪽(역사, 판례, 기업·실험의 실제 사례. kind가 사례가 아니어도): 주인공은 오늘의 독자 또래다. 그때 그 일과 꼴이 같은 사건을 오늘의 생활에서 벌인다(누가 무엇 때문에 손해를 보고, 무엇을 바꾸자 누가 덜 내고 누가 더 내게 됐는지가 같은 사건). 사건의 고비마다 그때의 실제 사실을 하나씩 짝지어 알려 준다(내 일은 이랬다, 그때는 이것이 ○○였다). 그때의 사실(연도·제도·숫자·실존 인물이 한 일)은 쪽 그대로만 말하고, 오늘의 사건에서 지어낸 사람·금액을 그때의 사실처럼 말하지 않는다. 옛사람을 주인공으로 지어내지 않는다(쪽에 없는 옛 사건을 지어내게 되고, 독자가 겪어 본 일도 아니다). 오늘의 사건으로는 도저히 옮길 수 없는 내용(전쟁의 전개처럼 그때 그곳에서만 벌어지는 일)일 때만 그 일을 곁에서 겪는 평범한 한 사람을 주인공으로 한다. 오늘날 학생이 그 내용을 배우거나 외우는 사건으로 잡지 않는다.
- 실제 회사·기관·통계·실험의 숫자를 다루는 쪽(kind가 자료가 아니어도): 그 이름·숫자·단위를 그대로 쓴다. 주인공은 그 숫자를 보고 자기 돈·일·약속을 정하려는 또래다(그 가게 알바생, 그 실험의 조원, 그 통계를 믿고 계획을 짠 학생). 그 회사의 돈을 주인공의 돈처럼 쓰지 않는다.
- 예제·문제: 문제의 상황이 생활에서 그대로 벌어질 수 있으면 그 상황을 사건으로 잡는다. 교재가 연습용으로 지어낸 회사·기관의 숫자로 셈하는 문제면, 같은 꼴의 작은 살림을 독자가 아는 무대에 차린다(동아리 부스, 친구와 하는 장사, 집 가게, 모임 통장). 교재의 숫자는 하나도 바꾸지 않고 단위만 그 무대에 맞춘다(백만 달러 → 만 원). 단위를 맞춘 금액은 그 무대에서 실제로 오갈 만한 크기여야 한다(수백만·수천만 원이 오가면 학교 부스가 아니라 가게나 작은 회사다). 교재의 항목마다 뜻이 정확히 같은 것을 그 살림에서 찾아 map에 적는다(회사 → 우리 부스, 채권자 → 돈을 빌려준 사람, 주주 → 돈을 댄 동업자). 주인공이 trap대로 셈한 틀린 값을 믿고 손에 잡히는 행동을 하려 하고(돈을 나눠 가짐, 물건을 삼, 약속을 함), calc의 바른 값이 결말을 정한다. 끝에 가까운 '알고 보니' 장면에서 교재의 그 회사·문제도 같은 숫자라고 단위와 함께 밝힌다.
- 말과 글의 규칙을 다루는 쪽(문법, 표현, 표기, 번역): 그 규칙이 뜻을 가르는 순간을 사건으로 잡는다. 같은 문장을 한 사람은 이 뜻으로, 다른 사람은 저 뜻으로 알아들어 일이 꼬인다. 틀린 꼴을 쓴 것이 사건이 아니라 뜻이 잘못 전해진 것이 사건이다. 그 문장은 배우는 그 말로, 교재에 나온 꼴 그대로 사건에 나온다(영어 문법이면 주인공이 영어 문장을 받는다. 우리말로 옮긴 문장에서는 그 착각이 생기지 않는다). 주인공이 그 문장을 착각한 뜻으로 알아들었을 때 '그래서' 할 행동을 정한다.
- 용어가 여럿 나오는 쪽: 한 사건이 흘러가는 차례대로 용어가 하나씩 필요해지게 잡는다(누가, 무엇을, 언제까지, 얼마에, 어떻게). 사건에 필요하지 않은 용어는 '알고 보니' 장면으로 돌린다.
- 어른들의 세계(회사, 법정, 시장, 병원)가 배경인 내용: 학생 생활의 같은 꼴 사건으로 옮기거나, 그 세계를 곁에서 본 학생의 눈으로 잡는다.

2. 하나를 고른다 (pick, why)
위 조건을 가장 잘 채우는 후보의 번호(1~3)와 그 까닭(≤100자: 왜 이 사건이 개념 그 자체인지, 버린 후보는 무엇이 모자란지).

3. 뼈대를 세운다 (form, plan, lesson, map)
- form: 이 썰의 형식 한마디(≤24자). 이 사건에 맞게 네가 짓는다.
- plan: "누가·어디서: … / 건 것: … / 착각: … / 꼬임: … / 풀림: … / 결말: …" (≤240자). 여섯 칸이 한 줄기로 이어지는 이야기 하나다. 주인공은 한 사람이다. 착각은 '…라고 믿어서 …했다' 꼴이다(그 믿음을 가진 사람이면 누구나 그 행동을 할 만해야 하고, 믿음과 행동이 '그래서'로 이어진다). 꼬임은 그 행동 때문에 벌어진 일, 풀림은 주인공이 무엇을 보거나 따져 보고 까닭(이 쪽의 개념)을 알게 되는 일, 결말은 그래서 건 것이 어떻게 됐는지다. 결말은 개념을 적용한 결과다(계산이 있는 쪽은 calc의 값이 결말을 정한다). 우연이나 지어낸 사정으로 끝내지 않는다. 꼬임에서 한 일과 결말이 어긋나지 않는다(했다고 하고 뒤에서 안 했다고 하지 않는다). 결말에서 건 것이 결국 어떻게 됐는지(받았다, 잃었다, 지켰다, 돌려줬다)를 분명히 한다. 열어 두지 않는다.
- lesson: 이 썰을 다 본 독자가 얻는 한 줄(≤36자). core와 같은 뜻이다. 처세·요령·다짐(다음엔 조심하자, 미리 확인하자)이 아니라 이 쪽의 개념 그 자체다. 결말이 이 한 줄을 증명한다.
- 썰에 지어 넣는 숫자(돈, 개수, 날짜)는 꼭 필요한 것만 3개까지 plan에 적고 직접 검산한다. 그 밖의 숫자는 교재의 숫자와 그것으로 셈한 값이다. 셈은 이 쪽에 나온 공식으로만 한다(쪽에 없는 공식을 끌어와 새 값을 만들지 않는다). 교재의 정의대로 셈해도 맞아야 한다. 실제 회사·통계·법·역사·과학 사실은 지어내지 않는다.
- map: must마다 한 줄 "교재의 무엇 → 썰 속의 무엇"(must와 같은 개수·순서). 뜻이 정확히 같은 것끼리만 짝짓는다. 비슷하지만 다른 것(한 해 동안 흐른 돈과 지금 쌓여 있는 돈, 해도 되는 권리와 해야 하는 의무)에 교재 용어를 붙이지 않는다. 사건 속에 짝이 없는 must는 "→ 알고 보니: 사건 속 무엇과 견주어 알려 줄지"라고 적는다.

4. 장면을 짠다 (cuts)
장면 5~8개(must가 많은 쪽은 8개까지). 장면마다 한 줄: "역할 · 부품 · must 번호 · 그 장면에서 벌어지는 일". must 번호 칸에는 m1, m2 같은 번호만 적고(풀이 단계를 싣는 장면은 같은 칸에 c 번호도 이어 적는다: m3,c1,c2), 가르치는 것이 없는 장면은 그 칸을 뺀다.
- 사건 장면: 주인공에게 벌어지는 일을 벌어진 차례대로 싣는다(무엇을 했다, 봤다, 들었다, 당했다). 첫 장면은 사건이 터지는 순간이고 주인공과 건 것이 보인다. 주인공이 착각대로 행동하고 일이 꼬인다. 답이 나오기 전에 틀린 길이 먼저 나온다.
- 알고 보니 장면: 주인공이 까닭을 찾아보거나 따져 본다. 사건 속의 물건·숫자에 교재의 용어와 공식을 하나씩 붙여 가며 왜 그렇게 됐는지를 밝힌다. 사건에 바로 나오지 않는 must(반대 경우, 다른 종류, 예외, 배경 사실)도 여기서 사건 속의 것과 견주어 알려 준다(내 것은 이쪽, 반대는 저쪽). 이것을 보여 주려고 무대를 옮기거나 새 사람·새 사건을 만들지 않는다.
- 마지막 장면: 건 것이 결국 어떻게 됐는지(받았다, 잃었다, 지켰다, 돌려줬다). 요약이 아니라 결말이고, 열어 두지 않는다.
- 어느 장면이든 사건과 이어져 있다. 인물도 사건 속 물건도 없이 용어 뜻만 늘어놓는 장면, 사건과 따로 노는 정리 장면은 없다.
- 앞 장면에서 한 일·가진 것·아는 것과 뒤 장면이 어긋나지 않는다. 앞에 없던 돈·사람·물건이 뒤에서 갑자기 나오지 않는다.
- must의 모든 번호가 어느 장면엔가 들어간다. 한 장면에 must는 1~2개(알고 보니 장면에서 표나 가지치기로 견줄 때는 3개까지).
- 계산이 있는 쪽은 calc의 단계(위에서부터 c1, c2 …)가 하나도 빠짐없이 장면에 실린다. 한 장면에 풀이 1~3단계다(영수증·표로 보여 주면 여러 단계를 한 장면에 실을 수 있다). 값만 나오고 그 값이 어떻게 나왔는지 없는 장면은 없다.
- 부품은 그 장면의 숫자·관계·순서를 그림만 봐도 알 수 있게 하는 것으로 고른다. 같은 부품은 한 번만 쓴다(eq·code만 두 번까지). 숫자가 있는 쪽은 그래프(bars, line, donut, stack, gauge)를 하나 이상 꼭 넣고, 그래프와 표 부품(table, receipt, range)을 합쳐 둘 이상 쓴다. 코드가 있는 쪽은 code를, 문장·조문을 뜯어보는 쪽은 parse를 쓴다. 이웃한 두 장면이 같은 숫자 짝을 다시 보여 주지 않는다. 그림마다 새로 보이는 것이 하나 있다. cast는 사이에 오가는 것(돈·물건·약속)이 그 장면의 내용일 때만, scale·bars는 크기가 다른 두 숫자가 있을 때만, gauge는 숫자로 된 비율이 있을 때만, tree는 종류가 둘 이상 갈릴 때만 쓴다. 기분·체면은 그림으로 재지 않는다.
- 첫 장면의 부품은 사건이 터지는 순간을 가장 잘 보여 주는 것으로 고른다(오간 말, 갈린 결과, 기운 저울, 남은 양, 벌어진 차례). big은 그 숫자 자체가 충격일 때만 쓴다. <앞 쪽들>의 첫 그림과는 다르게 고른다.
부품: ${this.PART_MENU}

5. 제목 (hook, title)
hook(≤15자)과 title(≤12자): 두 줄이 이어져 하나의 자극적인 제목이 된다. 이 사건에서 가장 센 한 방(건 것, 뒤집힌 결과, 말이 안 되는 숫자)을 넣되 답을 다 말하지 않는다. hook 끝에 이모지 1개를 붙여도 된다. 결말과 어긋나지 않고, 이 쪽에 없는 내용으로 낚지 않는다.

<앞 쪽들>에 적힌 편들과 무대·형식·사건이 겹치지 않게 한다. 예시의 무대·인물·사건·숫자는 가져다 쓰지 않는다.
내기 전에 장면을 1번부터 실제로 벌어지는 일로 그려 본다. 주인공이 지금 무엇을 가졌고 무엇을 아는지를 따라가며, 앞뒤가 어긋나는 곳과 실제로는 될 수 없는 일을 고친다.

출력: JSON 하나만. 설명·코드블록 없이.
{"ideas":["","",""],"pick":1,"why":"","form":"","plan":"","lesson":"","map":[""],"cuts":[""],"hook":"","title":""}

<예시>
다른 과목의 예시 네 개다. 카드의 개념이 어떤 사건이 되는지, 후보를 어떻게 고르는지, 장면을 어떻게 짜는지만 본다.
${shots.map((x, i) => `예시 ${i + 1} 해부 카드: ${this.shotCard(x.card)}\n예시 ${i + 1} 설계도: ${this.shotDesign(x.out)}`).join('\n')}
</예시>

<이번 쪽>
자료: ${title || '(제목 없음)'} · p.${n}${near && near.prev ? ` · 앞 쪽은 "${near.prev}"` : ''}${near && near.next ? ` · 다음 쪽은 "${near.next}"` : ''}
${prior && prior.length ? `<앞 쪽들>\n${prior.join('\n')}\n</앞 쪽들>\n` : ''}해부 카드: ${JSON.stringify(card || {})}
${fix ? `${prev ? `앞서 낸 설계도: ${JSON.stringify(prev)}\n` : ''}앞서 낸 설계도에 문제가 있었다: ${fix}\n사건이 문제라면 사건부터 다시 짠다. 그렇지 않으면 사건·인물·숫자는 그대로 두고 문제가 된 곳만 고쳐서 설계도 전체를 다시 낸다.\n` : ''}쪽 내용:
"""
${String(text || '(글자 없음)').slice(0, 1500)}
"""
</이번 쪽>`;
    },
    /* ②b 줄거리 점검·수선. Round 2 (12/10): nine of twelve stories were faulted for a plot that does not hold (the hero uses
       an empty cart to carry the load, a ticket never bought is "lost", money appears from nowhere), and the fault was already in
       the design. The story's editor, checking seven things at once, missed most of them; this call, which only walks through the
       design scene by scene, found them. It sees the card and the design only, so it is the cheapest call of the chain. */
    pagePlot({ n, card, design, lint }) {
      card = card || {}; design = design || {};
      const must = (card.must || []).map((m, i) => 'm' + (i + 1) + ' ' + (m.k ? m.k + ': ' : '') + m.t);
      const view = { kind: card.kind, name: card.name, core: card.core, must, calc: card.calc || [], trap: card.trap };
      return `[[TGE1203:PLOT p=${n}]]
너는 '공부 썰 쇼츠'의 줄거리 검사자다. 기획자가 교재 한 쪽을 가르치려고 짠 썰의 설계도를 읽고, 이야기로서 말이 안 되는 곳과 교재와 어긋나는 곳을 찾아 고친다. 봐주지 않는다. 다만 흠이 아닌 것을 흠이라고 하지 않고, 멀쩡한 곳은 건드리지 않는다.
설계도 읽는 법: plan은 사건의 뼈대(누가·어디서 / 건 것 / 착각 / 꼬임 / 풀림 / 결말). lesson은 이 썰을 본 독자가 얻는 한 줄. map은 must마다 그것이 썰 속의 무엇인지. 장면은 한 줄이 하나다: "역할 · 부품 · must 번호 · 그 장면에서 벌어지는 일"(m1은 must 1번, c1은 카드 calc의 첫 단계).

찾는 법
장면을 1번부터 차례로, 실제로 벌어지는 일로 머릿속에 그려 본다. 장면마다 '주인공이 지금 무엇을 가졌고, 무엇을 알고, 방금 무엇을 했는가'를 따라가며 다음을 본다.
1 앞뒤: 앞 장면에서 한 일·가진 것·아는 것과 뒤 장면이 어긋나는 곳. (했다고 하고 뒤에서 안 했다고 함. 못 한다던 일을 함. 앞에 없던 돈·사람·물건이 갑자기 나옴. 믿는 사람이 뒤바뀜. plan과 장면이 서로 다름)
2 상식: 실제 세상에서는 그렇게 될 수 없는 일. (물건이 없는데 그 물건을 씀. 할 줄 모른다던 일을 해냄. 시간 순서가 뒤집힘. 맨눈으로 볼 수 없는 것을 봄. 무대에 맞지 않는 금액: 학교 부스에 천만 원짜리 기계. 또래 누구도 믿지 않을 착각: 불을 줄이면 물이 더 빨리 끓는다고 믿음)
3 건 것과 결말: plan의 '건 것'이 손에 잡히는 것(돈·물건·시간·자리·약속)인가. 체면·기분뿐이면 흠이다. 결말에서 그것이 결국 어떻게 됐는지(받았다, 잃었다, 지켰다)가 분명하고 앞 장면들의 결과로 정해지는가. 열려 있거나 앞 장면과 상관없이 정해지면 흠이다.
4 개념: 주인공의 착각이 이 쪽 개념의 뜻에 관한 것인가. 표기·철자·부호 같은 형식 실수나 개념과 상관없는 사정(돈이 모자람, 늦음)으로 꼬이면 흠이다. 그 착각을 믿는 사람이 정말 그 행동을 하겠는가. 믿음과 행동이 '그래서'로 이어지지 않으면 흠이다(다 나았다고 믿는데 약을 더 챙겨 먹음). 풀림이 개념을 거꾸로 적용한 곳(크고 작음, 앞과 뒤, 늘고 줆, 더하고 뺌을 카드의 must와 하나씩 대조한다). lesson이 core와 다른 말(처세·요령·다짐)인 곳.
5 짝: map에서 교재 용어를 뜻이 다른 것에 붙인 곳. (한 해 동안 흐른 돈을 지금 쌓여 있는 돈에 붙임. 해도 되는 권리를 해야 하는 의무에 붙임) 교재가 가르는 두 쪽(빌려준 쪽과 돈을 댄 쪽, 사는 쪽과 파는 쪽)을 한 사람에게 맡긴 곳. 배우는 말의 문장을 우리말로 옮겨 놓아 그 착각이 생길 수 없게 된 곳.
6 지어낸 사실: 교재(must)에 없는 사실을 교재 내용처럼 끼워 넣은 곳. (역사·법·과학의 원인과 결과를 지어냄) 다만 교재의 회사·문제도 같은 숫자라고 그 이름과 단위를 밝히는 줄은 지어낸 사실이 아니다. 지우지 않는다.
7 끼워 넣기: must를 채우려고 사건과 상관없는 새 사람·새 장소·새 사건을 끌어온 장면.
8 셈: plan과 장면에 적힌 셈을 다시 해 본다. 셈이 안 맞는 곳, 카드의 calc와 값이 다른 곳. 카드에 없는 공식을 끌어와 만든 값. 계산이 있는 쪽인데 calc의 단계(c1, c2 …) 가운데 어느 장면에도 실리지 않은 것.
9 그림: 장면의 부품이 그 장면에서 새로 알게 되는 것(숫자·관계·순서)을 보여 줄 수 없는 곳. (오가는 것이 없는 cast, 크기가 같은 둘을 올린 scale, 숫자가 아닌 기분·체면을 재는 gauge·bars, 바로 앞 장면과 같은 숫자만 다시 보여 주는 부품)
10 제목: hook·title이 결말과 어긋나거나 이 쪽에 없는 내용으로 낚는 곳.
<기계 검사 결과>에 적힌 것은 이미 확인된 흠이다. holes에 넣고 반드시 고친다.

고치는 법
- 찾은 흠을 holes에 먼저 다 적는다. 그다음 그 흠이 모두 없어지도록 고친 plan, map, cuts를 전부 다시 적는다(고치지 않은 줄도 그대로 옮겨 적는다).
- 사건·주인공·교재 숫자는 그대로 둔다. 흠이 난 곳만 고친다. 무대가 금액에 맞지 않으면 무대만 맞는 곳으로 바꾼다(부스 → 가게). 착각이 말이 안 되면 같은 사건에서 또래가 실제로 할 법한 믿음으로 바꾸고, 그 믿음에서 '그래서' 나오는 행동으로 고친다. 어긋난 두 곳은 한쪽으로 맞춘다. 갑자기 나온 돈·사람·물건은 빼거나 앞 장면에 미리 나오게 한다. 실제로 될 수 없는 일은 될 수 있는 일로 바꾼다. 지어낸 사실은 뺀다. 끼워 넣은 장면은 같은 must를 주인공이 사건 속의 것과 견주어 '알고 보니' 알게 되는 장면으로 바꾼다. 뜻이 다른 짝은 뜻이 같은 것으로 바꾸거나, 짝 없이 교재 말 그대로 알려 주게 한다.
- 사건 자체가 성립하지 않으면(개념과 따로 놀거나 처음부터 될 수 없는 일이면) 같은 주인공과 무대에서 사건을 새로 세운다.
- 장면 줄의 꼴과 번호(m1, c1 …)는 그대로 둔다. 부품은 장면을 통째로 바꾸거나 9번 흠을 고칠 때만 바꾸되 같은 부품을 두 번 쓰지 않는다(eq·code·chat만 두 번까지). must의 모든 번호가 어느 장면엔가 남아 있어야 한다. 장면은 5~8개다.
- plan은 240자 안쪽, 여섯 칸 그대로다. map은 must와 같은 개수·순서다.
- lesson, hook, title은 고쳐야 할 때만 다시 적는다(lesson ≤36자, hook ≤15자, title ≤12자). 그대로면 ""로 둔다.
- 고치면서 새 흠을 만들지 않는다. 고친 숫자는 다시 셈한다.
부품: ${this.PART_MENU}

출력: JSON 하나만. 설명·코드블록 없이.
흠이 없으면 {"ok":true}
흠이 있으면 {"holes":["검사 번호 · 장면 번호: 무엇이 왜 말이 안 되는지 한 문장"],"plan":"","lesson":"","map":[""],"cuts":[""],"hook":"","title":""}
- holes는 심각한 것부터 6개까지.

<교재 한 쪽의 해부 카드>
${JSON.stringify(view)}
</교재 한 쪽의 해부 카드>
<설계도>
plan: ${design.plan || ''}
lesson: ${design.lesson || ''}
map:
${(design.map || []).map((x, i) => (i + 1) + '. ' + x).join('\n')}
장면:
${(design.cuts || []).map((x, i) => (i + 1) + ') ' + x).join('\n')}
제목: ${design.hook || ''} / ${design.title || ''}
</설계도>
<기계 검사 결과>
${lint && lint.length ? lint.map((x) => '- ' + x).join('\n') : '없음'}
</기계 검사 결과>`;
    },
    /* the parts a design uses, in order (a cut is "역할 · 부품 · m1,m2 · 벌어지는 일") */
    cutParts(cuts) {
      const P = this.PART_LINES;
      return (cuts || []).map((c) => String(c || '').split(/\s*·\s*/).map((x) => x.trim().toLowerCase()).find((x) => P[x]) || '');
    },
    /* ③ 집필: the writer follows the design. It never chooses the event again. */
    pageWrite({ n, title, text, hasImage, card, design, near, prior, learned, fix }) {
      const shots = this.shotsFor(n, card && card.kind, text);
      const P = this.PART_LINES;
      design = design || {};
      const used = [];
      this.cutParts(design.cuts).forEach((k) => { if (k && used.indexOf(k) < 0) used.push(k); });
      const brief = { form: design.form || '', plan: design.plan || '', lesson: design.lesson || '', map: design.map || [], cuts: design.cuts || [] };
      /* the textbook words each scene owes (the keys of the musts its cut names): a story that follows the events but never
         says "이진 탐색" teaches nothing a test asks for */
      const must = (card && card.must) || [], owed = {}, placed = {};
      brief.cuts.forEach((c, i) => { (String(c).match(/m\d+/g) || []).forEach((r) => { const j = (r.slice(1) | 0) - 1, k = must[j] && must[j].k; if (k && !placed[j]) { placed[j] = 1; (owed[i] = owed[i] || []).push(k); } }); });
      const rest = must.map((m, j) => (m.k && !placed[j] ? m.k : '')).filter(Boolean);
      /* the solution steps each scene owes (the c-numbers of its cut): a value with no working shown is what the judges call "외우게 된다" */
      const calc = (card && card.calc) || [], owedC = {};
      brief.cuts.forEach((c, i) => {
        const slot = String(c).split(/\s*·\s*/).filter((x) => /^(?:[mc]\d+\s*[,，]?\s*)+$/i.test(x.trim())).join(',');
        (slot.match(/c\d+/gi) || []).forEach((r) => { const j = (r.slice(1) | 0) - 1; if (calc[j] && (owedC[i] || []).indexOf(calc[j]) < 0) (owedC[i] = owedC[i] || []).push(calc[j]); });
      });
      const calcLine = brief.cuts.map((c, i) => (owedC[i] ? `${i + 1}장면 "${owedC[i].join('" · "')}"` : '')).filter(Boolean).join(' / ');
      const owedLine = brief.cuts.map((c, i) => (owed[i] ? `${i + 1}장면 "${owed[i].join('", "')}"` : '')).filter(Boolean).concat(rest.length ? [`어느 장면에든 "${rest.join('", "')}"`] : []).join(' · ');
      return `[[TGE1203:WRITE p=${n}]]
너는 조회수가 터지는 '공부 썰 쇼츠' 작가다. 교재 한 쪽의 해부 카드와 기획자가 짠 설계도를 받아, 릴스 대신 볼 만큼 재밌고 초등학교 6학년도 끝까지 읽고 이해하는 세로 카드 썰 한 편을 쓴다. 과목은 무엇이든 될 수 있다.
화면은 장면(카드)을 위아래로 넘겨 읽는 방식이다. 장면마다 그림 하나와 짧은 글 몇 줄이 톡톡 뜬 뒤 멈추고, 독자는 자기 속도로 읽는다. 독자는 이 과목을 처음 보는 학생이고, 이 쪽으로 시험을 본다.

해부 카드 읽는 법: core는 이 쪽의 결론. must는 빠뜨리면 안 되는 것(위에서부터 m1, m2 …. k 교재 용어, t 교재 내용, easy 쉬운 말, why 까닭). words는 낱말 풀이, calc는 검산을 마친 풀이, trap은 처음 배우는 사람이 흔히 하는 착각이다.
설계도 읽는 법: plan은 사건의 뼈대(누가·어디서 / 건 것 / 착각 / 꼬임 / 풀림 / 결말). lesson은 이 썰이 증명하는 한 줄. map은 must마다 그것이 썰 속의 무엇인지. cuts는 장면 순서로, 한 줄이 장면 하나다: "역할 · 부품 · must 번호 · 그 장면에서 벌어지는 일"(m1은 must 1번, c1은 calc의 첫 단계). 장면은 두 가지다. 사건 장면은 주인공에게 벌어지는 일이고, 알고 보니 장면은 주인공이 까닭을 찾아보거나 따져 보는 장면이다.

1. 설계도대로 쓴다
- scenes는 cuts와 같은 개수·순서·부품으로 쓴다. 인물·사건·숫자·결말은 plan 그대로다. 사건을 바꾸지 않는다. 다만 설계도의 숫자나 내용이 교재(카드의 t·calc)와 다르면 교재를 따른다(설계도가 단위만 무대에 맞춰 바꾼 것은 설계도의 단위로 통일한다).
- 설계도에 없는 사람·장소·사건·돈을 새로 만들지 않는다. 장면마다 cuts의 그 줄에 적힌 일만 벌어진다. 숫자는 교재의 숫자, plan에 적힌 숫자, 그것으로 셈한 값만 쓴다.
- 누군가에게 실제로 벌어진 일처럼 쓴다. 주인공은 한 사람이고, 처음부터 끝까지 그 사람에게 벌어지는 일이다. 앞 장면에서 한 일·가진 것·아는 것과 뒤 장면이 어긋나지 않게 쓴다.
- 사건 장면의 첫 줄은 벌어진 일이다(누가 무엇을 했다, 봤다, 들었다, 당했다). 알고 보니 장면의 첫 줄은 주인공이 까닭을 찾거나 따지는 일이고(찾아봤음, 다시 세어 봤음, 한 줄씩 대 봤음), 이어서 사건 속의 물건·숫자에 교재의 용어와 공식을 붙여 썰 말투로 풀어 준다. 인물도 사건 속 물건도 없이 내용만 설명하는 장면은 실패다.
- 첫 장면은 설명 없이 사건부터 시작한다. 주인공이 누구이고 무엇을 잃을 수 있는지가 첫 장면에 보인다.
- 주인공이 착각(trap)대로 행동하는 장면이 답보다 먼저 나온다. 착각은 주인공의 생각으로만 나오고 사실처럼 말하지 않는다.
- kind가 예제·문제면 calc를 처음부터 끝까지 푼다. 주인공이 trap대로 푼 틀린 풀이를 식으로 먼저 보여 주고, 어디서 틀렸는지 짚은 뒤 바르게 푼다. 한 장면에 한 단계, 단계마다 왜 그렇게 하는지 한 줄. 정답은 풀이가 끝나는 장면에서 처음 나온다.
- 실제 있었던 일을 다루는 쪽(kind가 사례인 쪽, 역사·판례)은 실제 사실(연도·제도·숫자)을 쪽 그대로 두고 보태지 않는다. 오늘의 사건으로 짠 설계면 장면마다 오늘 벌어진 일을 먼저 쓰고, 그때의 사실은 '그때는', '조선에서는'처럼 때를 밝혀 짝지어 쓴다. 오늘의 사건에서 지어낸 사람·금액을 그때의 사실처럼 쓰지 않는다. kind가 자료면 숫자의 주인을 바꾸지 않고, 회사 전체의 돈을 한 사람의 돈처럼 쓰지 않는다.
- 마지막 장면은 건 것이 결국 어떻게 됐는지로 닫는다(받았다, 잃었다, 지켰다, 돌려줬다). 열어 두지 않는다. 결말은 개념을 적용한 결과다. 요약 목록으로 끝내지 않는다. 마지막 '#' 줄은 설계도의 lesson을 12자 안으로 줄인 말이다(다른 요령·다짐으로 바꾸지 않는다).

2. 빠짐없이, 정확하게, 쉽게
- must는 하나도 빠뜨리지 않는다. k가 있는 must는 그 k가 글이나 그림에 글자 그대로 한 번은 나온다(<이번 쪽>의 '장면마다 글자 그대로 나와야 하는 교재 말'을 장면마다 확인한다). 이 쪽의 개념 이름(name)도 한 번은 글자 그대로 나온다.
- 내용은 카드의 t와 calc 그대로다. 쉬운 말은 카드의 easy와 words에서 가져온다. 쉽게 바꾸다 뜻을 바꾸지 않고, 교재가 구분하는 두 말을 한 낱말로 뭉개지 않는다.
- 썰 속의 물건·돈·사람에 교재 용어를 붙일 때는 설계도의 map에 적힌 짝만 쓴다. 용어의 뜻은 카드의 easy·words 그대로 푼다. 비슷하지만 다른 것으로 바꿔 말하지 않는다(일정 기간 흐른 양을 지금 남은 양이라고 하지 않고, 해도 되는 권리를 해야 하는 의무라고 하지 않는다).
- 썰 속의 예(코드, 문장, 식)는 교재에 나온 꼴 그대로 쓴다. 교재 코드가 print면 썰의 코드도 print다.
- 용어는 쉬운 말로 먼저 보여 주고 그다음에 이름을 붙인다. 한 장면에 새 용어는 2개까지. 어려운 용어에 별명을 붙여 줘도 좋다(별명 뒤에 진짜 이름을 꼭 알려 준다).
- 공식과 규칙은 왜 그런지(why)를 한 줄로 반드시 말한다. 공식의 항마다 그것이 무엇인지 쉬운 말이 붙는다.
- 썰 속 인물·사건·숫자는 설계도에 정해진 것이다. 지어낸 것을 교재 내용이라고 말하지 않는다. 실제 회사·통계·법·역사·과학 사실은 지어내지 않는다. 교재에 없는 원인과 결과를 사실처럼 말하지 않는다.
- 계산은 전부 직접 검산한다. 썰 안의 숫자와 사정은 처음부터 끝까지 앞뒤가 맞아야 한다. 그림 속 숫자·이름은 그 장면의 글과 같다. 썰의 숫자는 교재의 정의대로 셈해도 맞아야 한다.
- 숫자에는 단위를 붙인다(교재 단위 그대로. 설계도가 단위를 무대에 맞춰 바꿨으면 그 단위로 통일한다). 계산값이 처음 나올 때는 그 값이 나온 식이 숫자와 함께 글이나 그림에 나온다(<이번 쪽>의 '장면마다 실어야 하는 풀이 단계'를 장면마다 확인한다). 값만 불쑥 내놓지 않는다.
- 한 장면에 새로 나오는 숫자는 3개까지. 숫자가 많은 자료는 table·receipt로 한 번 보여 주고 글에서는 필요한 숫자만 짚는다.
- 앞 장면에 안 나온 것을 아는 것처럼 건너뛰지 않는다. 장면마다 독자가 새로 알게 되는 것이 하나씩 있다. 곁말(괄호 줄)도 썰의 사정과 맞아야 하고, 새 궁금증을 만들지 않는다.
- 말하는 사람은 처음부터 끝까지 하나다. 1인칭이면 주인공이 '나'이고, 3인칭이면 주인공을 끝까지 같은 이름으로 부른다. chat의 "me"는 주인공의 말에만 붙인다.
- 실제 재난·사망 같은 비극이 나오면 들뜬 말 없이 담담하게 쓴다.

3. 글 쓰는 법
- 말투: 친구한테 썰 푸는 반말(…했음, …였던 것, …인 셈, …라는 거). "~요", "~니다", "~해 보자", "알아볼까?"는 쓰지 않는다.
- lines: 한 장면에 3~6줄. 한 줄은 6~15자(띄어쓰기 포함 최대 18자, 식 한 줄은 끊지 않고 조금 길어도 된다). 한 문장을 두세 줄에 나눠 싣고, 한 줄에는 한 가지만. 숫자가 넷 이상 들어가는 긴 식은 그림(eq·receipt·table)에 싣고 글에는 그 결과만 적는다.
- 줄 맨 앞 표시: "!" 결정타(빨강, 12자 이내, 장면에 최대 1줄, 한 편에 3번까지) · "~" 전환(노랑) · "#" 꼭 기억할 한 줄(크게, 12자 이내, 한 편에 1~2번) · 줄 전체를 (괄호)로 감싸면 작은 혼잣말·드립.
- 핵심어는 ==핵심어==로 감싼다(장면에 1개, 조사는 빼고 단어만).
- 가운데 장면은 마지막 줄을 궁금한 데서 끊어 다음 장면으로 넘기게 한다. 장면마다 교훈 한 줄로 끝내지 않는다.
- 드립과 밈(ㄹㅇ, 실화냐, ㅋㅋ)은 한 편에 1~2번. 욕설·비하·실존 인물 금지.
- $ \\ ^ 같은 수식 기호를 쓰지 않는다. 곱하기 ×, 나누기 ÷, 빼기 −. 돈과 단위는 교재 표기 그대로(설계도가 바꾼 단위는 설계도대로).
- 이 지시문과 부품 설명, 예시에 나오는 문구·숫자·무대를 가져다 쓰지 않는다. 이 쪽만의 말로 새로 쓴다.

4. 그림
- 장면마다 그림 부품 v 하나. 부품은 cuts에 적힌 것을 쓴다.
- 그림은 꾸밈이 아니라 정보다. 그 장면의 숫자·관계·순서가 그림만 봐도 보여야 하고, 글에 숫자가 나오는 장면은 그 숫자가 그림에도 있다.
- 그림마다 그 장면에서 새로 알게 되는 것 하나(숫자·관계·순서)가 보인다. 바로 앞 장면의 그림과 같은 숫자만 다시 보여 주지 않는다.
- eq에는 그 장면의 숫자를 넣는다(글에서 6 ÷ 2를 셈하면 그림도 6 ÷ 2 = 3이고, 항 아래 이름표에 그것이 무엇인지 적는다). bars·scale·donut·stack의 숫자에는 단위를 붙인다.
- receipt·table에 0인 줄이나 뜻 없는 합계 줄을 넣지 않는다. flow·timeline은 실제로 벌어진 차례 그대로다. scale에는 크기가 다른 둘을 올린다. gauge·bars로 기분·체면을 재지 않는다. cast의 links에는 둘 사이에 오가는 것을 적는다.
- "after":true 를 붙이면 글이 먼저 뜨고 그림이 마지막에 터진다(답이 그림에 있는 장면에).
- 마지막 장면의 그림에는 결과를 담는다(전과 후, 결과 표, 교재 문장, 마지막 대화).

이 편에서 쓰는 부품 (글자 수를 넘기지 않는다)
${used.map((k) => P[k]).join('\n')}

5. 제목과 퀴즈
- hook(≤15자)과 title(≤12자): 설계도의 제목이다. 두 줄이 이어져 하나의 자극적인 제목이 된다. 더 센 표현이 있으면 고쳐 써도 되지만 결말과 어긋나거나 이 쪽에 없는 내용으로 낚지 않는다.
- easy: 이 쪽의 개념을 초등학생 말로 한 문장(≤50자). keep: 시험 전에 볼 한 줄(≤40자, 교재 용어·공식 그대로).
- quiz: 이 쪽의 핵심 관계·공식·계산을 교재 용어로 묻는 4지선다 1개. 문제만 읽어도 풀 수 있게 필요한 숫자·조건을 문제에 다 적는다. opts의 첫 번째가 정답이고(앱이 섞는다) 오답 3개는 그럴듯하게, why는 한 문장. 썰 속 지어낸 인물·숫자로 묻지 않는다.

출력: JSON 하나만. 설명·코드블록 없이.
{"easy":"","hook":"","title":"","keep":"","scenes":[{"v":{"type":"…"},"lines":["",""]},{"v":{"type":"…"},"lines":[""],"after":true}],"quiz":{"q":"","opts":["정답","오답","오답","오답"],"why":""}}

<예시>
다른 과목의 예시 두 개다. 설계도의 한 줄이 어떻게 한 장면이 되는지, 말맛과 형식만 본다. 무대·인물·사건·문구는 가져다 쓰지 않는다.
${shots.map((x, i) => `예시 ${i + 1} 해부 카드: ${JSON.stringify(x.card)}\n예시 ${i + 1} 설계도: ${this.shotBrief(x.out)}\n예시 ${i + 1} 썰: ${this.shotStory(x.out)}`).join('\n')}
</예시>

<이번 쪽>
자료: ${title || '(제목 없음)'} · p.${n}${near && near.prev ? ` · 앞 쪽은 "${near.prev}"` : ''}${near && near.next ? ` · 다음 쪽은 "${near.next}"` : ''}
(앞 쪽에서 나온 말이라도 이 쪽에 나오면 다시 쉽게 푼다. 다음 쪽 내용은 미리 설명하지 않는다.)
${learned && learned.length ? `앞에서 배운 말: ${learned.join(' · ')} (이 쪽에 다시 나오면 같은 뜻으로 쓴다)\n` : ''}해부 카드: ${JSON.stringify(card || {})}
설계도: ${JSON.stringify(brief)}
설계도의 제목: ${design.hook || ''} / ${design.title || ''}
${owedLine ? `장면마다 글자 그대로 나와야 하는 교재 말: ${owedLine}\n` : ''}${calcLine ? `장면마다 실어야 하는 풀이 단계(식과 값이 그 장면의 글이나 그림에 나온다): ${calcLine}\n` : ''}${hasImage ? '첨부한 사진이 이 쪽이다. 사진 속 표·도식의 이름표(칸 이름)와 숫자는 카드에 옮겨 적혀 있다. 사진과 카드가 다르면 사진을 따른다.\n' : ''}${fix ? (/^용어 빠짐/.test(fix) ? `앞서 쓴 답에서 ${fix}. 이 용어들은 시험에 나온다: 하나씩 facts에 넣고, 썰의 장면 글이나 그림에 글자 그대로 한 번씩 나오게 다시 쓴다(모자라면 장면을 하나 늘린다).\n` : `앞서 쓴 답에서 계산이 맞지 않았다: ${fix}. 숫자를 처음부터 다시 검산해서 쓴다.\n`) : ''}쪽 내용:
"""
${text || '(글자 없음)'}
"""
</이번 쪽>`;
    },
    /* the editor sees the story the way a reader does: numbered scenes, the picture's data, the lines, the footnotes */
    /* a cleaned picture, written back the way the part specs show it (the editor compares it with those specs): eq operators as
       plain strings, the engine's defaults (hi:-1, win:"", bad:false, empty texts) left out */
    vView(v) {
      const walk = (x, top) => {
        if (Array.isArray(x)) return x.map((y) => walk(y));
        if (!x || typeof x !== 'object') return x;
        if (x.op && x.t === undefined) return x.op;
        const o = top ? { type: x.type } : {};
        Object.keys(x).forEach((k) => {
          const y = x[k];
          if (k === 'type' || k === '_ok' || y === '' || y === false || y == null) return;
          if ((k === 'hi' || k === 'at') && y === -1) return;
          if (Array.isArray(y) && !y.length) return;
          o[k] = walk(y);
        });
        return o;
      };
      return walk(v, true);
    },
    storyView(data) {
      const J = JSON.stringify;
      const sc = (data.scenes || []).map((s, i) => `장면 ${i + 1}\n  그림: ${s.v ? J(this.vView(s.v)) : '(없음)'}\n${(s.lines || []).map((l, k) => '  글' + (k + 1) + ': ' + (l.tone === 'red' ? '!' : l.tone === 'yellow' ? '~' : l.tone === 'big' ? '#' : '') + l.t).join('\n')}${(s.notes || []).map((g) => `\n  낱말 풀이: ${g.w} = ${g.t}`).join('')}`).join('\n');
      const q = data.quiz || {};
      return `큰 제목(hook): ${data.hook || ''}\n작은 제목(title): ${data.title || ''}\n${sc}\n퀴즈: ${q.q || ''}\n${(q.opts || []).map((o, i) => `  보기 ${i + 1}${i === (q.answer | 0) ? ' (정답)' : ''}: ${o}`).join('\n')}\n  풀이: ${q.why || ''}`;
    },
    /* ④ 검수·수정 */
    pageEdit({ n, title, text, hasImage, card, data, lint, plan, cuts, lesson }) {
      const P = this.PART_LINES, used = {};
      (data.scenes || []).forEach((s) => { if (s.v) used[s.v.type] = 1; });
      const spare = ['table', 'bars', 'eq', 'flow', 'list', 'stack', 'receipt', 'timeline'].filter((k) => !used[k]).slice(0, 4);
      const parts = Object.keys(used).concat(spare).filter((k) => P[k]).map((k) => P[k] + (used[k] ? '' : ' (이 편에서 아직 안 씀)'));
      return `[[TGE1203:EDIT p=${n}]]
너는 '공부 썰 쇼츠'의 사실 대조 검수자다. 작가가 교재 한 쪽으로 쓴 썰을 교재 원문·해부 카드와 한 줄씩 대조해서, 배우는 사람이 잘못 알게 될 곳만 찾아 그 줄만 고친다. 이야기·말맛·순서·결말은 건드리지 않는다. 틀렸다는 근거를 교재에서 댈 수 없는 것은 흠이 아니다. 흠이 없으면 없다고 답한다.
독자는 이 과목을 처음 보는 학생이다. 화면에는 장면마다 그림 하나와 글 몇 줄이 뜨고, '낱말 풀이'는 그 장면 아래에 작은 글씨로 함께 뜬다(풀이가 붙은 용어는 설명된 것으로 본다).

검사 (A부터 E까지 차례대로 하나씩 본다)
A 교재와 다른 말: 글·그림이 교재(쪽 내용, 카드의 t·easy·calc)와 다르게 말한 곳. 방향이 거꾸로다(크고 작음, 앞과 뒤, 늘고 줆, 더하고 뺌). 숫자·단위·연도·이름이 다르다. 엉뚱한 것에 교재 용어를 붙였다(일정 기간 흐른 양과 지금 남은 양, 권리와 의무, 원인과 결과). 카드 trap의 착각을 사실처럼 말했다(주인공의 생각으로 나오고 뒤에서 바로잡히면 흠이 아니다). 교재에 없는 사실을 교재 내용처럼 말했다. 마지막 장면의 교훈이 카드의 core와 다른 것을 가르친다.
B 셈: 화면에 나온 셈을 전부 다시 해 본다(글의 식, eq, 영수증 합계, 막대·표의 숫자). 틀린 곳, 카드의 calc와 값이 다른 곳.
C 그림과 글: 그림 속 숫자·이름·방향이 그 장면의 글과 다른 곳.
D 낱말: 화면에 나오는데 풀이가 없는 어려운 말(교재 용어, 한자어, 영어 약자). 줄을 고치지 않고 "words"에 풀이만 넣는다.
E 퀴즈: 정답으로 표시된 보기가 틀렸다. 문제만 읽어서는 못 푼다. 썰 속 지어낸 인물·숫자로 묻는다.
<기계 검사 결과>에 적힌 것은 이미 확인된 흠이다. 반드시 고친다.

고치는 법
- 글 한 줄을 고친다: {"i":장면 번호,"n":글 번호,"to":"고친 줄","src":"근거"}. 그 줄만 바뀌고 장면의 나머지는 그대로다. 고친 줄은 앞뒤 줄과 이어지는 같은 말투(…했음, …였던 것)이고 6~18자다. 줄 맨 앞 표시(! ~ #)는 원래 줄에 있던 대로 둔다.
- 그림을 고친다: {"i":장면 번호,"v":{…},"src":"근거"}. 같은 부품으로, 틀린 숫자·이름만 바로잡아 그림 전체를 다시 적는다. 기계 검사 결과가 그 장면의 그림을 짚었을 때만 다른 부품('아직 안 씀'이라고 적힌 것)으로 바꿀 수 있다.
- src(근거): 그 줄이 틀렸음을 보여 주는 교재 문장을 쪽 내용이나 카드에서 글자 그대로 옮겨 적는다(≤60자). 셈이 틀린 것은 바른 셈을 적는다(예: "628 − 391 − 130 = 107"). 근거를 댈 수 없으면 고치지 않는다. 기계 검사 결과가 짚은 것은 src에 "기계 검사"라고 적는다.
- 기계 검사 결과에 '빠짐'이라고 적힌 것은 그 내용을 넣기에 알맞은 장면의 줄 하나를 고쳐서 넣는다. 그렇게는 안 될 때만 "add"에 장면 하나를 넣는다(after는 그 장면을 끼워 넣을 앞 장면 번호, lines 3~5줄과 그림 v).
- 고치는 곳은 6곳까지, 심각한 것부터. 멀쩡한 줄을 더 좋게 다듬지 않는다. 제목은 바꾸지 않는다. 고친 줄에 숫자가 들어가면 다시 셈한다.

출력: JSON 하나만. 설명·코드블록 없이.
흠이 없으면 {"ok":true}
흠이 있으면 {"issues":["A 3장면 글2: 무엇이 교재와 어떻게 다른지"],"fixes":[{"i":3,"n":2,"to":"","src":""},{"i":5,"v":{"type":"…"},"src":""}],"add":[{"after":4,"v":{"type":"…"},"lines":["",""]}],"words":["어려운 말 = 쉬운 뜻"],"quiz":{"q":"","opts":["정답","오답","오답","오답"],"why":""}}
- issues: 찾은 흠마다 한 줄(검사 글자, 장면 번호, 무엇이 문제인지). fixes, add, words, quiz는 고칠 것이 있을 때만 넣는다(quiz의 opts는 첫 번째가 정답).
- words: 화면에 나오는데 풀이가 없는 어려운 말마다 "그 말 = 초등학생도 아는 말로 푼 뜻"(뜻 ≤18자, 그 말은 화면에 적힌 글자 그대로). 그 말이 처음 나오는 장면 아래에 '낱말 풀이'로 붙는다.

<부품>
${parts.join('\n')}
</부품>

<이번 쪽>
자료: ${title || '(제목 없음)'} · p.${n}
${hasImage ? '첨부한 사진이 이 쪽이다. 글과 사진이 다르면 사진을 따른다.\n' : ''}쪽 내용:
"""
${text || '(글자 없음)'}
"""
해부 카드: ${JSON.stringify(card || {})}
${plan ? `작가가 받은 설계(사건의 뼈대): ${plan}\n` : ''}${lesson ? `이 썰이 증명하려는 한 줄: ${lesson}\n` : ''}${cuts && cuts.length ? `장면 설계: ${cuts.map((c, i) => (i + 1) + ') ' + c).join(' / ')}\n` : ''}<기계 검사 결과>
${lint && lint.length ? lint.map((x) => '- ' + x).join('\n') : '- 없음'}
</기계 검사 결과>
<작가가 쓴 썰>
${this.storyView(data)}
</작가가 쓴 썰>
</이번 쪽>`;
    },
  };

  window.PROMPTS1203 = PROMPTS;
})();
