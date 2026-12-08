/* =====================================================================
   examples1203.js — canned "model output" for 텍스트 그래픽 엔진1203.
   Eight very different subjects, each with a plan (the bespoke design
   pass) and shorts whose visuals are hand-written SVG scenes in exactly
   the format the prompts ask the model for. They go through the same
   validator + sanitizer as live output. Written from general knowledge.
   Exposes:
     window.TGE1203_EXAMPLES = { packs, deck, plan, mockSample(opts), mockPages(key) }
   The mock is dev-only: the app wires it only with ?mock=1.
   ===================================================================== */
(function () {
  'use strict';
  const svg = (h, body) => `<svg viewBox="0 0 360 ${h}">${body}</svg>`;
  const AH = (cls) => `<defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1L9 5L1 9" class="${cls || 's-muted'}" fill="none"/></marker></defs>`;
  // y = f(x) sampled into a path in screen coordinates
  function curve(f, x0, x1, X, Y, n) {
    n = n || 48;
    let d = '';
    for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; d += (i ? 'L' : 'M') + X(x).toFixed(1) + ' ' + Y(f(x)).toFixed(1); }
    return d;
  }

  /* ---------------- 국어: 김소월 「진달래꽃」 ---------------- */
  const kor = {
    key: 'kor',
    label: '국어 · 현대시',
    plan: {
      title: '김소월 「진달래꽃」 읽기',
      material: { what: '김소월의 시 「진달래꽃」을 표현법과 정서 중심으로 정리한 문학 수업 자료예요.', who: '시험을 앞두고 현대시 표현법을 정리하는 고등학생', form: '작품 해설 노트', goal: '반어가 어디에 쓰였고 왜 더 슬프게 들리는지 설명할 수 있어요.', order: '표현법(반어)을 먼저 보고, 그 반어가 만든 정서의 흐름을 따라가요.' },
      hard: ['반어와 역설을 자주 헷갈려요'], fun: ['이별하면서 꽃을 뿌려 준다는 장면이 영화 같아요'],
      design: { world: '시를 한 장의 원고지처럼 펼치고, 겉말은 파랑 말풍선, 속마음은 노란 상자로 겹쳐 보여주기', style: '원문은 명조체로 그대로, 표현법은 밑줄과 말풍선으로 짚기', terms: '용어는 시 구절 바로 옆에 붙여서', formulas: '', examples: '실제 구절만 예로 써요', quotes: '구절은 줄 바꿈까지 원문 그대로', dialogue: '화자의 겉말과 속마음을 말풍선 둘로', quizStyle: '반어와 역설을 가르는 보기', motion: '정서 흐름은 그래프로 크게, 표현법은 등장만', tone: '조용하고 다정하게' },
      concepts: [
        { id: 'c1', name: '반어', pages: [1], what: '속마음과 반대로 말해서 뜻을 더 강하게 만드는 표현이에요.', confuse: '역설(말 자체가 모순)', hook: '울지 않겠다는데 왜 더 슬플까요?', analogy: '괜찮다고 웃으며 말하는 친구', how: '원문 구절에 밑줄을 긋고, 겉말과 속마음을 말풍선 둘로 나란히 보여줘요.', visual: '원고지 같은 상자에 네 줄, "죽어도 아니 눈물 흘리우리다"에 밑줄이 그어지고 아래에 겉말·속마음 말풍선과 ≠ 배지', motion: '등장만' },
        { id: 'c2', name: '정서의 흐름', pages: [2], what: '연이 지날수록 겉말은 담담한데 속마음의 슬픔은 커져요.', confuse: '', hook: '말투는 그대로인데 마음은 점점 무거워져요.', analogy: '', how: '연을 가로축으로 두 선을 그리면 벌어지는 간격이 곧 반어의 힘이에요.', visual: '1~4연 가로축, 회색 겉말 선은 평평, 파란 속마음 선은 올라가고 노란 점이 따라 올라가 4연에서 멈춤, 빨간 간격 표시', motion: '크게' },
      ],
    },
    shorts: [
      { kind: 'concept', c: ['c1'], title: '반어', lines: ['==반어==는 속마음과 반대로 말하는 표현이에요.', '울지 않겠다고 말해서 더 슬프게 들려요.'], visual: { alt: '시 네 줄에 밑줄이 그어지고, 겉말 "안 울게요"와 속마음 "실은 너무 슬퍼요" 말풍선 사이에 ≠ 표시', svg: svg(276, `
<rect x="16" y="8" width="328" height="150" rx="16" class="surface" data-step="1"/>
<text x="36" y="42" class="t-serif" style="font-size:18px" data-step="1">나 보기가 역겨워</text>
<text x="36" y="72" class="t-serif" style="font-size:18px" data-step="1">가실 때에는</text>
<text x="36" y="102" class="t-serif" style="font-size:18px" data-step="1">죽어도 아니 눈물</text>
<text x="36" y="132" class="t-serif" style="font-size:18px" data-step="1">흘리우리다</text>
<text x="328" y="148" class="t-cap end" data-step="1">김소월, 「진달래꽃」</text>
<path d="M36 110 H172" class="s-accent thick" data-step="2" data-anim="draw"/>
<path d="M36 140 H126" class="s-accent thick" data-step="2" data-anim="draw"/>
<g data-step="3"><path d="M84 190 L94 176 L104 190 Z" class="accent"/><rect x="16" y="190" width="156" height="50" rx="4" class="accent"/><text x="94" y="221" class="t-label mid on-accent">“안 울게요”</text><text x="94" y="264" class="t-cap mid">겉으로 하는 말</text></g>
<g data-step="4"><path d="M256 190 L266 176 L276 190 Z" class="hl"/><rect x="188" y="190" width="156" height="50" rx="4" class="hl"/><text x="266" y="221" class="t-label mid on-hl">실은 너무 슬퍼요</text><text x="266" y="264" class="t-cap mid">속마음</text></g>
<g data-step="5" data-loop="pulse"><circle cx="180" cy="215" r="16" class="bad s-paper thick"/><text x="180" y="221" class="t-label mid on-accent">≠</text></g>`) }, think: { what: '속마음과 반대로 말하는 표현. 말 자체가 모순인 역설과 헷갈려요.', how: '구절에 밑줄을 긋고 겉말·속마음을 나란히 두면 "반대"가 눈에 보여요.' }, source: { page: 1, quote: '죽어도 아니 눈물 흘리우리다' }, tag: '시험 포인트' },
      { kind: 'concept', c: ['c2'], title: '정서의 흐름', lines: ['겉말은 끝까지 담담해요.', '그런데 속마음의 ==슬픔==은 4연으로 갈수록 커져요.', '두 선이 벌어질수록 반어가 강해져요.'], visual: { alt: '1~4연 그래프. 회색 겉말 선은 평평하고 파란 속마음 선은 올라가며, 노란 점이 따라 올라가 4연에서 멈춘다', svg: svg(272, `
<line x1="44" y1="232" x2="344" y2="232" class="s-line" data-step="1"/>
<line x1="44" y1="30" x2="44" y2="232" class="s-line" data-step="1"/>
<text x="52" y="24" class="t-cap" data-step="1">마음의 세기</text>
<text x="86" y="258" class="t-cap mid" data-step="1">1연</text><text x="170" y="258" class="t-cap mid" data-step="1">2연</text><text x="254" y="258" class="t-cap mid" data-step="1">3연</text><text x="330" y="258" class="t-cap mid" data-step="1">4연</text>
<polyline points="86,170 170,168 254,170 330,168" class="s-grey thick" data-step="2" data-anim="draw"/>
<text x="330" y="196" class="t-cap end" data-step="2">겉말: 담담해요</text>
<path id="inner" d="M86 190 L170 160 L254 110 L330 56" class="s-accent thick" data-step="3" data-anim="draw"/>
<text x="318" y="42" class="t-label end accent" data-step="3">속마음: 점점 슬퍼요</text>
<circle cx="330" cy="56" r="8" class="hl s-ink" data-step="3" data-anim="move" data-path="inner" data-dur="1200" data-loop="pulse"/>
<path d="M342 64 V160" class="s-bad" data-step="4" data-anim="draw"/>
<text x="334" y="118" class="t-label end bad" data-step="4">간격</text>`) }, think: { what: '말투(겉)와 마음(속)이 따로 움직이는 흐름이에요.', how: '두 선의 간격으로 보면 "왜 4연이 가장 슬픈지"가 한눈에 보여요.' }, source: { page: 2, quote: '가시는 걸음걸음 놓인 그 꽃을' } },
      { kind: 'quiz', c: ['c1'], title: '확인 문제', quiz: { type: 'mcq', q: '"죽어도 아니 눈물 흘리우리다"에 쓰인 표현법은 무엇일까요?', opts: ['역설', '반어', '직유', '설의'], a: 1, why: '울고 싶은 속마음과 반대로 "안 울겠다"고 말했으니 반어예요.', ex: ['역설은 "찬란한 슬픔"처럼 말 자체가 모순일 때예요.', '속마음과 반대로 말했어요.', '직유는 "~같이, ~처럼"으로 빗대는 거예요.', '설의는 답이 정해진 질문 형식이에요.'], hint: '겉으로 한 말과 속마음의 방향을 비교해 보세요.' } },
    ],
  };

  /* ---------------- 생명과학: 광합성 ---------------- */
  const bio = {
    key: 'bio',
    label: '생명과학 · 광합성',
    plan: {
      title: '광합성의 두 단계',
      material: { what: '광합성의 전체 반응과 명반응·탄소 고정 단계를 설명한 생명과학 개념서예요.', who: '광합성 단원을 처음 배우는 고등학생', form: '개념서', goal: '광합성 원료와 산물, 두 단계가 어디서 무엇을 하는지 말할 수 있어요.', order: '전체 그림(공장)을 먼저 보고, 안쪽의 두 방으로 들어가요.' },
      hard: ['탄소 고정도 빛이 필요하다고 착각해요'], fun: ['우리가 마시는 산소가 잎이 내놓는 부산물이에요'],
      design: { world: '잎은 작은 공장: 원료가 들어가고 제품이 나온다. 엽록체는 두 방짜리 공장', style: '왼쪽에서 원료가 들어오고 오른쪽으로 제품이 나가는 흐름, 공장 벽은 파란 테두리', terms: '용어 옆에 공장 비유 이름을 같이(틸라코이드 = 발전실)', formulas: '전체 반응식은 장면 맨 아래 한 줄로', examples: '', quotes: '', dialogue: '쓰지 않아요', quizStyle: '빛이 필요한 단계를 가르는 OX', motion: '원료·에너지가 화살표를 따라 이동', tone: '' },
      concepts: [
        { id: 'c1', name: '광합성', pages: [1], what: '빛 에너지로 이산화 탄소와 물에서 포도당을 만드는 과정이에요.', confuse: '호흡(포도당을 분해)', hook: '잎은 햇빛을 먹고 설탕을 만들어요.', analogy: '원료를 받아 제품을 만드는 공장', how: '공장 그림으로 원료(왼쪽)와 제품(오른쪽)을 나눠 보여줘요.', visual: '가운데 큰 잎, 왼쪽 위 해에서 빛 화살표, 왼쪽에서 CO₂·물 점이 잎으로 들어가고 오른쪽으로 포도당·산소가 나감, 아래 반응식', motion: '크게' },
        { id: 'c2', name: '명반응과 탄소 고정', pages: [2], what: '명반응이 빛으로 에너지(ATP·NADPH)를 만들고, 탄소 고정이 그 에너지로 포도당을 조립해요.', confuse: '탄소 고정도 빛을 직접 쓴다고 생각', hook: '공장 안에는 방이 두 개 있어요.', analogy: '발전실과 조립실', how: '두 방을 나란히 두고 에너지 배터리가 옮겨 가는 모습을 보여줘요.', visual: '엽록체 건물 안 왼쪽 방(명반응·틸라코이드 원판), 오른쪽 방(캘빈 회로 원), 가운데로 노란 배터리가 이동', motion: '크게' },
      ],
    },
    shorts: [
      { kind: 'concept', c: ['c1'], title: '광합성', lines: ['잎은 ==빛 에너지==로 포도당을 만드는 공장이에요.', '원료는 이산화 탄소와 물, 덤으로 산소가 나와요.'], visual: { alt: '해에서 빛이 잎으로 들어가고, 왼쪽에서 CO₂와 물이, 오른쪽으로 포도당과 산소가 나가는 공장 그림', svg: svg(300, AH() + `
<g data-step="1" data-loop="pulse"><circle cx="50" cy="46" r="20" class="hl"/></g>
<path d="M50 16V8M50 84V76M20 46H12M88 46H80M29 25L23 19M71 67L77 73M29 67L23 73M71 25L77 19" class="s-hl thick" data-step="1"/>
<path d="M112 214 C116 130 190 76 300 70 C296 156 228 222 112 214 Z" class="accent-soft s-accent" data-step="1"/>
<path d="M104 228 L118 208 Q200 150 292 78" class="s-accent thin" data-step="2"/>
<path d="M170 168 L176 136 M206 140 L216 112 M238 116 L250 96 M206 140 L236 150 M238 116 L262 122" class="s-accent thin" data-step="2"/>
<text x="226" y="196" class="t-label mid accent" data-step="2">잎 = 공장</text>
<path d="M76 62 L146 106" class="s-hl thick" marker-end="url(#ah)" data-step="2"/>
<text x="56" y="112" class="t-cap" data-step="2">빛 에너지</text>
<text x="14" y="170" class="t-label" data-step="3">CO₂</text>
<path id="in1" d="M58 166 L126 176" class="s-muted" marker-end="url(#ah)" data-step="3"/>
<circle cx="126" cy="176" r="5" class="accent" data-step="3" data-anim="move" data-path="in1"/>
<text x="14" y="230" class="t-label" data-step="3">물</text>
<path id="in2" d="M40 226 L130 208" class="s-muted" marker-end="url(#ah)" data-step="3"/>
<circle cx="130" cy="208" r="5" class="accent" data-step="3" data-anim="move" data-path="in2"/>
<path d="M282 140 L332 126" class="s-muted" marker-end="url(#ah)" data-step="4"/>
<text x="352" y="114" class="t-label end accent" data-step="4">포도당</text>
<path d="M250 200 L314 232" class="s-muted" marker-end="url(#ah)" data-step="4"/>
<text x="352" y="258" class="t-label end" data-step="4">산소 O₂</text>
<text x="180" y="292" class="t-body mid" data-step="5">6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂</text>`) }, think: { what: '빛 에너지로 무기물(CO₂, 물)에서 포도당을 만드는 동화 작용이에요. 호흡과 반대 방향이에요.', how: '공장 비유로 원료와 제품을 좌우로 나누면 반응식이 그림으로 외워져요.' }, source: { page: 1, quote: '빛에너지를 이용하여 이산화 탄소와 물로 포도당을 합성' } },
      { kind: 'concept', c: ['c2'], title: '두 방의 분업', lines: ['==명반응==은 빛으로 에너지를 충전해요.', '탄소 고정은 그 에너지로 포도당을 조립해요.'], highlights: ['명반응'], visual: { alt: '엽록체 건물 안 두 방. 왼쪽 명반응 방에서 노란 배터리(ATP·NADPH)가 오른쪽 탄소 고정 방으로 옮겨 간다', svg: svg(270, AH() + `
<text x="20" y="22" class="t-cap" data-step="1">엽록체 = 두 방짜리 공장</text>
<rect x="8" y="32" width="344" height="196" rx="36" class="accent-soft s-accent" data-step="1"/>
<g data-step="2"><rect x="24" y="56" width="124" height="156" rx="16" class="surface"/><text x="86" y="84" class="t-label mid">명반응</text><ellipse cx="86" cy="110" rx="34" ry="8" class="accent"/><ellipse cx="86" cy="126" rx="34" ry="8" class="accent"/><ellipse cx="86" cy="142" rx="34" ry="8" class="accent"/><text x="86" y="176" class="t-cap mid">틸라코이드</text><text x="86" y="198" class="t-cap mid">빛으로 충전</text></g>
<g data-step="3"><rect x="212" y="56" width="124" height="156" rx="16" class="surface"/><text x="274" y="84" class="t-label mid">탄소 고정</text><circle cx="274" cy="128" r="24" class="s-accent thick"/><path d="M266 100 L276 104 L268 112" class="s-accent thick"/><text x="274" y="133" class="t-cap mid accent b">캘빈</text><text x="274" y="176" class="t-cap mid">CO₂ → 포도당</text><text x="274" y="198" class="t-cap mid">스트로마</text></g>
<path id="carry" d="M150 120 H208" class="s-muted dash" marker-end="url(#ah)" data-step="4"/>
<text x="180" y="104" class="t-cap mid" data-step="4">ATP</text>
<text x="180" y="146" class="t-cap mid" data-step="4">NADPH</text>
<rect x="196" y="113" width="20" height="14" rx="3" class="hl s-ink thin" data-step="4" data-anim="move" data-path="carry" data-dur="1000"/>
<text x="86" y="254" class="t-body mid" data-step="5">햇빛이 꼭 필요</text>
<text x="274" y="254" class="t-body mid" data-step="5">빛 없이도 진행</text>`) }, think: { what: '명반응(틸라코이드)과 탄소 고정(스트로마)의 분업. 탄소 고정도 빛을 직접 쓴다고 헷갈려요.', how: '두 방과 옮겨 가는 배터리로 보면 "빛은 왼쪽 방에서만"이 기억돼요.' }, source: { page: 2, quote: '명반응에서 생성된 ATP와 NADPH는 탄소 고정 반응에 이용된다' } },
      { kind: 'quiz', c: ['c2'], title: '확인 문제', quiz: { type: 'ox', q: '탄소 고정(캘빈 회로)은 빛 에너지를 직접 흡수해서 일어나요.', a: false, why: '탄소 고정은 명반응이 만든 ATP·NADPH를 써요. 빛은 명반응에서만 직접 쓰여요.', hint: '두 방 중 햇빛 창문이 있던 방이 어디였나요?' } },
    ],
  };

  /* ---------------- 한국사: 임진왜란 ---------------- */
  const hist = {
    key: 'hist',
    label: '한국사 · 임진왜란',
    plan: {
      title: '임진왜란 7년',
      material: { what: '1592년부터 1598년까지 임진왜란의 주요 전투와 흐름을 정리한 한국사 자료예요.', who: '한국사 시험을 준비하는 학생', form: '연표 + 해설', goal: '주요 전투를 순서대로 놓고 수군의 전략을 설명할 수 있어요.', order: '시간 순서로 흐름을 잡고, 대표 전술 하나를 깊게 봐요.' },
      hard: ['한산도·명량·노량의 순서를 헷갈려요'], fun: ['학이 날개를 펴는 모양의 진법'],
      design: { world: '세로로 흐르는 시간 강물 위에 사건이 떠오르는 연표, 전술은 위에서 내려다본 바다', style: '연도는 왼쪽 숫자, 사건은 오른쪽 흰 카드, 중요한 전투는 파란 카드', terms: '', formulas: '', examples: '', quotes: '', dialogue: '쓰지 않아요', quizStyle: '순서 맞추기', motion: '시간을 따라 점이 내려가요', tone: '' },
      concepts: [
        { id: 'c1', name: '전쟁의 흐름', pages: [1], what: '부산 상륙에서 노량 해전까지, 7년의 큰 줄기예요.', confuse: '정유재란(1597)도 임진왜란 안의 재침이에요', hook: '7년 전쟁을 30초에 훑어봐요.', analogy: '', how: '세로 연표에 점이 시간을 따라 내려가면 순서가 몸에 붙어요.', visual: '세로 시간선, 5개 사건 카드가 차례로 뜨고 노란 점이 위에서 아래로 내려가 마지막 사건에 멈춤', motion: '크게' },
        { id: 'c2', name: '학익진', pages: [2], what: '학이 날개를 펴듯 배를 U자로 벌려 적을 감싸 공격하는 진법이에요.', confuse: '', hook: '적이 들어오면 날개가 닫혀요.', analogy: '두 팔로 감싸 안기', how: '위에서 본 바다에 아군이 U자로 펼쳐지고 적이 안으로 들어오는 장면이 진법을 그대로 보여줘요.', visual: '파란 바다, 가운데 아군 3척 → 양 날개 4척이 펼쳐지고, 아래에서 빨간 적선 무리가 U 안으로 들어오고, 사방에서 포격선', motion: '크게' },
      ],
    },
    shorts: [
      { kind: 'concept', c: ['c1'], title: '전쟁의 흐름', lines: ['1592년 부산에서 시작해 ==1598년 노량==에서 끝나요.'], visual: { alt: '세로 연표. 1592.4 부산 상륙, 1592.7 한산도 대첩, 1593.2 행주 대첩, 1597.9 명량 해전, 1598.11 노량 해전이 차례로 뜨고 노란 점이 내려간다', svg: svg(304, `
<path id="tl" d="M92 22 V288" class="s-line thick" data-step="1" data-anim="draw"/>
<g data-step="2"><circle cx="92" cy="48" r="7" class="surface s-accent"/><text x="76" y="53" class="t-num end" style="font-size:15px">1592.4</text><rect x="112" y="29" width="236" height="38" rx="10" class="surface"/><text x="126" y="54" class="t-label">왜군, 부산에 상륙</text></g>
<g data-step="3"><circle cx="92" cy="108" r="7" class="accent"/><text x="76" y="113" class="t-num end" style="font-size:15px">1592.7</text><rect x="112" y="89" width="236" height="38" rx="10" class="accent-soft"/><text x="126" y="114" class="t-label accent">한산도 대첩</text></g>
<g data-step="4"><circle cx="92" cy="168" r="7" class="surface s-accent"/><text x="76" y="173" class="t-num end" style="font-size:15px">1593.2</text><rect x="112" y="149" width="236" height="38" rx="10" class="surface"/><text x="126" y="174" class="t-label">행주 대첩</text></g>
<g data-step="5"><circle cx="92" cy="228" r="7" class="accent"/><text x="76" y="233" class="t-num end" style="font-size:15px">1597.9</text><rect x="112" y="209" width="236" height="38" rx="10" class="accent-soft"/><text x="126" y="234" class="t-label accent">명량 해전</text></g>
<g data-step="6"><circle cx="92" cy="288" r="7" class="surface s-accent"/><text x="76" y="293" class="t-num end" style="font-size:15px">1598.11</text><rect x="112" y="269" width="236" height="38" rx="10" class="surface"/><text x="126" y="294" class="t-label">노량 해전 · 전쟁 끝</text></g>
<circle cx="92" cy="288" r="9" class="hl s-ink" data-step="2" data-anim="move" data-path="tl" data-dur="2000" data-loop="pulse"/>`) }, think: { what: '7년 전쟁의 큰 줄기. 정유재란(1597)이 따로인 전쟁이라고 착각하기 쉬워요.', how: '세로 연표를 점이 따라 내려가면 순서와 간격이 함께 남아요.' }, source: { page: 1, quote: '1592년 4월 왜군이 부산포에 상륙하면서' } },
      { kind: 'concept', c: ['c2'], title: '학익진', lines: ['배를 U자로 벌려 들어온 적을 ==감싸서== 쳐요.', '한산도 대첩에서 쓴 진법이에요.'], visual: { alt: '위에서 본 바다. 파란 아군 배들이 U자로 펼쳐지고 아래에서 빨간 왜군 배들이 가운데로 들어오면 사방에서 포격선이 그어진다', svg: svg(290, `
<text x="180" y="20" class="t-cap mid" data-step="1">위에서 내려다본 바다</text>
<rect x="8" y="28" width="344" height="226" rx="18" class="accent-soft" data-step="1"/>
<g transform="translate(180 50)" data-step="2"><path d="M-13 -5 H13 L8 6 H-8 Z" class="accent"/></g>
<g transform="translate(130 63)" data-step="2"><path d="M-13 -5 H13 L8 6 H-8 Z" class="accent"/></g>
<g transform="translate(230 63)" data-step="2"><path d="M-13 -5 H13 L8 6 H-8 Z" class="accent"/></g>
<text x="180" y="84" class="t-cap mid accent b" data-step="2">조선 수군</text>
<g transform="translate(93 100)" data-step="3"><path d="M-13 -5 H13 L8 6 H-8 Z" class="accent"/></g>
<g transform="translate(267 100)" data-step="3"><path d="M-13 -5 H13 L8 6 H-8 Z" class="accent"/></g>
<g transform="translate(80 150)" data-step="3"><path d="M-13 -5 H13 L8 6 H-8 Z" class="accent"/></g>
<g transform="translate(280 150)" data-step="3"><path d="M-13 -5 H13 L8 6 H-8 Z" class="accent"/></g>
<path id="in" d="M180 246 V150" class="none"/>
<g data-step="4" data-anim="move" data-path="in" data-dur="1100"><g transform="translate(166 156)"><path d="M-11 -4 H11 L7 5 H-7 Z" class="bad"/></g><g transform="translate(194 156)"><path d="M-11 -4 H11 L7 5 H-7 Z" class="bad"/></g><g transform="translate(180 138)"><path d="M-11 -4 H11 L7 5 H-7 Z" class="bad"/></g><text x="180" y="186" class="t-cap mid bad b">왜군</text></g>
<path d="M104 106 L158 146 M134 70 L172 128 M226 70 L188 128 M256 106 L202 146 M94 150 H150 M266 150 H210" class="s-accent thin" data-step="5" data-anim="draw"/>
<text x="180" y="278" class="t-label mid" data-step="6">학이 날개로 감싸듯 포위</text>`) }, think: { what: '배를 학 날개처럼 펼쳐 적을 안으로 끌어들여 포위하는 진법이에요.', how: '위에서 본 바다로 그리면 "왜 U자인지"가 움직임으로 이해돼요.' }, source: { page: 2, quote: '학이 날개를 편 듯한 학익진을 펼쳐' } },
      { kind: 'quiz', c: ['c1'], title: '확인 문제', quiz: { type: 'order', q: '일어난 순서대로 탭하세요', items: ['부산 상륙', '한산도 대첩', '행주 대첩', '명량 해전'], why: '1592.4 → 1592.7 → 1593.2 → 1597.9' } },
    ],
  };

  /* ---------------- 영어: 관계대명사 ---------------- */
  const eng = {
    key: 'eng',
    label: '영어 · 관계대명사',
    plan: {
      title: '관계대명사 who와 which',
      material: { what: '관계대명사 who·which·that의 쓰임을 예문으로 정리한 영어 문법 자료예요.', who: '중학교 영문법을 다지는 학생', form: '문법 정리 + 예문', goal: '앞 명사에 맞춰 who와 which를 고르고 문장 구조를 볼 수 있어요.', order: '문장 속 구조를 먼저 보고, 고르는 규칙을 대화로 정리해요.' },
      hard: ['진짜 동사가 어디인지 못 찾아요'], fun: [''],
      design: { world: '문장을 블록으로 쪼개고, 꾸미는 말이 앞 명사로 화살표를 쏘는 모습', style: '명사는 파란 블록, 꾸미는 절은 노란 블록, 동사는 흰 블록', terms: '문법 용어는 블록 아래 작은 회색 이름표로', formulas: '', examples: '예문은 영어 원문 그대로, 해석은 맨 아래', quotes: '', dialogue: '고르는 규칙은 질문-대답 채팅으로', quizStyle: '빈칸 채우기', motion: '화살표가 꾸밈 방향으로 그려져요', tone: '' },
      concepts: [
        { id: 'c1', name: '관계대명사 who', pages: [1], what: 'who 이하가 앞의 사람 명사를 꾸며 주는 말이에요.', confuse: '의문사 who(누구)', hook: '긴 문장, 진짜 동사는 어디 있을까요?', analogy: '', how: '문장을 블록으로 쪼개고 꾸밈 화살표를 그리면 구조가 보여요.', visual: 'The girl(파랑) / who lives next door(노랑) 블록, 노랑에서 파랑으로 휘는 화살표, 아래 is my friend 블록, 맨 아래 해석', motion: '등장만' },
        { id: 'c2', name: 'who vs which', pages: [2], what: '사람 뒤엔 who, 사물·동물 뒤엔 which를 써요.', confuse: 'that은 둘 다 가능', hook: '사람이면? 사물이면?', analogy: '', how: '질문-대답 채팅으로 규칙을 주고받으면 바로 떠올라요.', visual: '왼쪽 흰 질문 말풍선 두 개, 오른쪽 파란 대답 말풍선 who·which, 아래 that 주의 한 줄', motion: '등장만' },
      ],
    },
    shorts: [
      { kind: 'concept', c: ['c1'], title: '관계대명사 who', lines: ['who 이하가 앞의 ==사람==을 꾸며 줘요.', '그래서 진짜 동사는 뒤에 있는 is예요.'], visual: { alt: 'The girl 블록과 who lives next door 블록, 꾸밈 화살표, is my friend 블록과 한국어 해석', svg: svg(250, AH('s-accent') + `
<g data-step="1"><rect x="12" y="40" width="96" height="44" rx="10" class="accent-soft"/><text x="60" y="68" class="t-label mid accent" style="font-size:18px">The girl</text><text x="60" y="106" class="t-cap mid">주어 (사람)</text></g>
<g data-step="2"><rect x="120" y="40" width="228" height="44" rx="10" class="hl-soft"/><text x="234" y="68" class="t-label mid" style="font-size:18px">who lives next door</text><text x="234" y="106" class="t-cap mid">who + 동사 = 꾸미는 말</text></g>
<path d="M226 36 C210 -10 84 -10 68 34" class="s-accent" marker-end="url(#ah)" data-step="3" data-anim="draw"/>
<text x="148" y="30" class="t-cap mid accent b" data-step="3">꾸며 줘요</text>
<g data-step="4"><rect x="12" y="126" width="148" height="44" rx="10" class="surface s-ink thin"/><text x="86" y="154" class="t-label mid" style="font-size:18px">is my friend.</text><text x="86" y="192" class="t-cap mid">진짜 동사</text></g>
<text x="180" y="236" class="t-body mid" data-step="5"><tspan class="accent b">옆집에 사는</tspan> 그 소녀는 내 친구예요.</text>`) }, think: { what: '사람 명사 뒤에서 그 사람을 설명하는 who 절. 의문사 who(누구)와 헷갈려요.', how: '블록과 꾸밈 화살표로 쪼개면 "주어-꾸밈-동사" 구조가 보여요.' }, source: { page: 1, quote: 'The girl who lives next door is my friend.' } },
      { kind: 'concept', c: ['c2'], title: 'who일까 which일까', lines: ['앞 명사가 사람이면 ==who==, 사물·동물이면 ==which==예요.'], visual: { alt: '채팅 화면: "사람을 꾸밀 땐?" → "who", "사물·동물을 꾸밀 땐?" → "which", 아래 that 주의', svg: svg(312, `
<g data-step="1"><rect x="16" y="14" width="196" height="46" rx="4" class="surface"/><path d="M28 60 L24 72 L44 60 Z" class="surface"/><text x="30" y="43" class="t-body">사람을 꾸밀 땐?</text></g>
<g data-step="2"><rect x="196" y="78" width="148" height="46" rx="4" class="accent"/><path d="M332 124 L338 136 L318 124 Z" class="accent"/><text x="270" y="108" class="t-label mid on-accent" style="font-size:19px">who</text></g>
<g data-step="3"><rect x="16" y="150" width="226" height="46" rx="4" class="surface"/><path d="M28 196 L24 208 L44 196 Z" class="surface"/><text x="30" y="179" class="t-body">사물·동물을 꾸밀 땐?</text></g>
<g data-step="4"><rect x="196" y="214" width="148" height="46" rx="4" class="accent"/><path d="M332 260 L338 272 L318 260 Z" class="accent"/><text x="270" y="244" class="t-label mid on-accent" style="font-size:19px">which</text></g>
<text x="180" y="300" class="t-cap mid" data-step="5">that은 둘 다 돼요 · 콤마(,) 바로 뒤에서는 안 돼요</text>`) }, think: { what: '앞 명사(선행사)에 따라 who/which를 고르는 규칙. that은 둘 다 되지만 콤마 뒤엔 못 써요.', how: '질문-대답 채팅은 머릿속에서 스스로 묻고 답하는 순서와 같아요.' }, source: { page: 2, quote: '선행사가 사물이나 동물이면 which를 쓴다' } },
      { kind: 'quiz', c: ['c2'], title: '빈칸 채우기', quiz: { type: 'blank', t: 'The book [[which]] I bought yesterday is fun.', why: 'book은 사물이라 which(또는 that)를 써요.' } },
    ],
  };

  /* ---------------- 수학: 이차함수와 직선 ---------------- */
  const X = (x) => 40 + (x + 3) * 46, Y = (y) => 257 - y * 26;
  const par = curve((x) => x * x, -2.3, 2.9, X, Y, 52);
  const parMove = curve((x) => x * x, -2.3, 2, X, Y, 40);
  const lin = `M${X(-3).toFixed(1)} ${Y(-1).toFixed(1)} L${X(3.4).toFixed(1)} ${Y(5.4).toFixed(1)}`;
  const ticks = [-2, -1, 1, 2, 3].map((t) => `<line x1="${X(t)}" y1="252" x2="${X(t)}" y2="262" class="s-grey thin"/><text x="${X(t)}" y="280" class="t-cap mid">${t}</text>`).join('') + [2, 4, 6, 8].map((t) => `<line x1="173" y1="${Y(t)}" x2="183" y2="${Y(t)}" class="s-grey thin"/><text x="168" y="${Y(t) + 5}" class="t-cap end">${t}</text>`).join('');
  const qX = (x) => 30 + (x + 3) * 48, qY = (y) => 150 - y * 15;
  const math = {
    key: 'math',
    label: '수학 · 이차함수',
    plan: {
      title: '이차함수와 직선의 위치 관계',
      material: { what: '이차함수의 그래프와 직선이 만나는 점을 방정식의 해와 판별식으로 다루는 수학 교재 단원이에요.', who: '고1 수학을 공부하는 학생', form: '개념서', goal: '교점을 방정식으로 구하고 판별식으로 만나는 점의 개수를 알 수 있어요.', order: '그래프로 교점을 눈으로 본 다음, 판별식으로 개수를 판단해요.' },
      hard: ['교점의 x좌표가 곧 방정식의 해라는 연결'], fun: ['점이 곡선을 굴러가 만나는 곳에서 멈춰요'],
      design: { world: '좌표평면 위를 굴러가는 노란 점이 "답"을 찾아가는 탐험', style: '곡선은 파랑, 직선은 진한 회색, 답이 되는 점은 노란 점과 고리', terms: '', formulas: '식은 그래프 옆 작은 상자에, 계산 과정은 설명 줄로', examples: '', quotes: '', dialogue: '쓰지 않아요', quizStyle: '그래프를 보고 계산하는 객관식', motion: '그래프 그리기 → 점 이동 → 교점 강조', tone: '' },
      concepts: [
        { id: 'c1', name: '교점과 방정식', pages: [1], what: '두 그래프가 만나는 점의 x좌표는 두 식을 같게 놓은 방정식의 해예요.', confuse: '교점의 y좌표를 해로 착각', hook: '두 그래프가 만나는 곳에 답이 있어요.', analogy: '두 사람이 같은 시각 같은 곳에 있는 순간', how: '그래프를 그리고 점을 굴려서 교점에 멈추게 하면 "같다 = 만난다"가 보여요.', visual: 'y=x² 포물선과 y=x+2 직선이 그려지고, 노란 점이 포물선을 따라 굴러가 (2,4)에서 멈춤, 두 교점에 고리와 좌표', motion: '크게' },
        { id: 'c2', name: '판별식', pages: [2], what: 'D=b²−4ac의 부호로 만나는 점의 개수를 알 수 있어요.', confuse: 'D=0을 안 만난다고 착각', hook: '그래프를 안 그려도 개수를 알 수 있어요.', analogy: '', how: '세 경우를 나란히 놓고 만나는 점만 톡 띄우면 비교가 쉬워요.', visual: '세 칸에 포물선과 x축: D>0 두 점, D=0 한 점(접함), D<0 없음, 만나는 점이 톡 튀어나옴', motion: '등장만' },
      ],
    },
    shorts: [
      { kind: 'concept', c: ['c1'], title: '교점 = 방정식의 해', lines: ['$x^{2}=x+2$를 풀면 $x=-1,\\ 2$예요.', '그래프가 만나는 ==x좌표==와 똑같아요.'], visual: { alt: 'y=x² 포물선과 y=x+2 직선이 그려지고 노란 점이 포물선을 따라 굴러가 (2, 4)에서 멈춘다. 두 교점에 고리', svg: svg(292, `
<line x1="30" y1="257" x2="346" y2="257" class="s-ink thin" data-step="1"/>
<line x1="178" y1="290" x2="178" y2="16" class="s-ink thin" data-step="1"/>
<g data-step="1">${ticks}</g>
<path d="${par}" class="s-accent thick" data-step="2" data-anim="draw"/>
<line x1="60" y1="26" x2="80" y2="26" class="s-accent thick" data-step="2"/><text x="86" y="31" class="t-label accent t-math" data-step="2">y = x²</text>
<path d="${lin}" class="s-ink" data-step="3" data-anim="draw"/>
<line x1="60" y1="52" x2="80" y2="52" class="s-ink" data-step="3"/><text x="86" y="57" class="t-label t-math" data-step="3">y = x + 2</text>
<path id="pm" d="${parMove}" class="none"/>
<circle cx="${X(2)}" cy="${Y(4)}" r="8" class="hl s-ink" data-step="4" data-anim="move" data-path="pm" data-dur="1300"/>
<path d="M${X(-1)} ${Y(1)} V257 M${X(2)} ${Y(4)} V257" class="s-accent thin dash" data-step="5"/>
<circle cx="${X(-1)}" cy="${Y(1)}" r="12" class="s-accent" data-step="5" data-loop="ring"/>
<circle cx="${X(2)}" cy="${Y(4)}" r="12" class="s-accent" data-step="5" data-loop="ring"/>
<g data-step="5"><path d="M94 206 L122 224" class="s-grey thin"/><rect x="36" y="186" width="60" height="26" rx="8" class="paper"/><text x="66" y="204" class="t-label mid">(−1, 1)</text></g>
<g data-step="5"><path d="M282 172 L276 162" class="s-grey thin"/><rect x="278" y="170" width="56" height="26" rx="8" class="paper"/><text x="306" y="188" class="t-label mid">(2, 4)</text></g>`) }, think: { what: '두 그래프의 교점의 x좌표 = 두 식을 같게 놓은 방정식의 해. y좌표를 해로 착각하기 쉬워요.', how: '점이 곡선을 굴러가 교점에서 멈추면 "식이 같아지는 곳"이 눈에 보여요.' }, source: { page: 1, quote: '두 그래프의 교점의 x좌표는 방정식의 실근과 같다' }, tag: '시험 포인트' },
      { kind: 'concept', c: ['c2'], title: '판별식', lines: ['$D=b^{2}-4ac$의 ==부호==만 보면 돼요.', '양수면 두 점, 0이면 한 점, 음수면 안 만나요.'], visual: { alt: '세 칸에 포물선과 x축. D>0은 두 점에서, D=0은 한 점에서 만나고, D<0은 만나지 않는다', svg: svg(236, `
<g data-step="1"><rect x="6" y="10" width="112" height="166" rx="14" class="surface"/><line x1="16" y1="120" x2="108" y2="120" class="s-grey"/><path d="M22 40 Q62 240 102 40" class="s-accent thick"/></g>
<g data-step="2"><rect x="124" y="10" width="112" height="166" rx="14" class="surface"/><line x1="134" y1="120" x2="226" y2="120" class="s-grey"/><path d="M140 40 Q180 200 220 40" class="s-accent thick"/></g>
<g data-step="3"><rect x="242" y="10" width="112" height="166" rx="14" class="surface"/><line x1="252" y1="120" x2="344" y2="120" class="s-grey"/><path d="M258 40 Q298 160 338 40" class="s-accent thick"/></g>
<circle cx="44" cy="120" r="6" class="hl s-ink" data-step="4" data-loop="pulse"/><circle cx="80" cy="120" r="6" class="hl s-ink" data-step="4" data-loop="pulse"/>
<circle cx="180" cy="120" r="6" class="hl s-ink" data-step="4" data-loop="pulse"/>
<text x="62" y="204" class="t-label mid" data-step="5">D &gt; 0</text><text x="62" y="226" class="t-cap mid" data-step="5">두 점</text>
<text x="180" y="204" class="t-label mid" data-step="5">D = 0</text><text x="180" y="226" class="t-cap mid" data-step="5">한 점 (접해요)</text>
<text x="298" y="204" class="t-label mid" data-step="5">D &lt; 0</text><text x="298" y="226" class="t-cap mid" data-step="5">안 만나요</text>`) }, think: { what: 'D=b²−4ac의 부호로 실근(교점)의 개수를 판단해요. D=0을 "안 만난다"로 착각해요.', how: '세 경우를 나란히 놓으면 차이가 비교로 남아요.' }, source: { page: 2, quote: 'D>0이면 서로 다른 두 점에서 만난다' } },
      { kind: 'quiz', c: ['c1'], title: '확인 문제', quiz: { type: 'mcq', q: 'y=x²과 y=x+2의 두 교점의 x좌표를 더하면?', opts: ['1', '2', '−1', '3'], a: 0, why: '$x^{2}-x-2=0$의 두 근은 −1과 2라서 합은 1이에요.', ex: ['−1 + 2 = 1이에요.', 'y좌표를 쓰면 안 돼요.', '부호를 반대로 읽었어요.', '두 근의 곱(−2)과도 달라요.'], hint: '교점의 x좌표는 x² = x + 2의 해예요.' }, visual: { alt: '포물선과 직선이 두 점에서 만나는 작은 그래프', svg: svg(170, `<line x1="20" y1="150" x2="340" y2="150" class="s-grey thin"/><line x1="174" y1="164" x2="174" y2="8" class="s-grey thin"/><path d="${curve((x) => x * x, -2.4, 2.9, qX, qY, 40)}" class="s-accent thick"/><path d="M${qX(-3)} ${qY(-1)} L${qX(3.4)} ${qY(5.4)}" class="s-ink"/><circle cx="${qX(-1)}" cy="${qY(1)}" r="6" class="hl s-ink" data-loop="pulse"/><circle cx="${qX(2)}" cy="${qY(4)}" r="6" class="hl s-ink" data-loop="pulse"/>`) } },
    ],
  };

  /* ---------------- 법·경영: 계약의 성립 ---------------- */
  const law = {
    key: 'law',
    label: '법 · 계약의 성립',
    plan: {
      title: '계약은 언제 성립할까',
      material: { what: '민법의 계약 성립(청약과 승낙, 청약의 유인)을 생활 사례로 설명한 법학 입문 자료예요.', who: '법학 교양 수업을 듣는 대학생', form: '강의 슬라이드', goal: '어떤 말이 청약인지 청약의 유인인지 가르고, 계약이 언제 성립하는지 말할 수 있어요.', order: '청약과 청약의 유인을 먼저 가르고, 청약+승낙으로 계약을 완성해요.' },
      hard: ['광고는 대부분 청약의 유인이라는 점'], fun: ['알바 공고에 지원해도 아직 계약이 아니에요'],
      design: { world: '생활 속 말과 광고 카드를 두 상자(청약 / 청약의 유인)에 분류하는 분류함', style: '기준 질문은 검은 상자, 청약은 파란 상자, 청약의 유인은 흰 상자', terms: '법률 용어는 상자 이름으로, 풀이는 상자 안 작은 글씨', formulas: '청약 + 승낙 = 계약', examples: '중고 거래·알바 공고·자판기 같은 생활 사례', quotes: '조문은 설명 줄에 짧게', dialogue: '청약과 승낙은 갑·을의 대화로', quizStyle: '생활 사례 OX', motion: '사례 카드가 상자로 날아 들어가요', tone: '' },
      concepts: [
        { id: 'c1', name: '청약과 청약의 유인', pages: [1], what: '상대가 "좋아요"만 하면 바로 계약이 되는 제안이 청약, 제안해 달라는 신호가 청약의 유인이에요.', confuse: '광고 = 청약이라고 생각', hook: '알바 공고에 지원하면 계약일까요?', analogy: '', how: '기준 질문 하나로 사례 카드를 두 상자에 나눠 담으면 구별 기준이 손에 잡혀요.', visual: '맨 위 검은 기준 질문, 아래 파란 "청약" 상자와 흰 "청약의 유인" 상자, 사례 카드 3장이 차례로 날아가 담김', motion: '크게' },
        { id: 'c2', name: '계약의 성립', pages: [2], what: '청약과 승낙의 내용이 맞아떨어지면 계약이 성립해요.', confuse: '', hook: '"팔게요" + "살게요" = ?', analogy: '', how: '갑과 을의 대화에 청약·승낙 이름표를 붙이고 마지막에 도장을 찍어요.', visual: '갑 흰 말풍선(청약 딱지), 을 파란 말풍선(승낙 딱지), 아래 "계약 성립" 도장이 찍히고 고리가 퍼짐', motion: '등장만' },
      ],
    },
    shorts: [
      { kind: 'concept', c: ['c1'], title: '청약 vs 청약의 유인', lines: ['상대가 "좋아요"만 하면 계약이 되는 제안이 ==청약==이에요.', '광고·공고는 "제안해 주세요"라는 신호예요.'], visual: { alt: '기준 질문 아래 청약 상자와 청약의 유인 상자. 중고 노트북 제안과 자판기 진열은 청약으로, 알바 구인 광고는 청약의 유인으로 날아가 담긴다', svg: svg(318, `
<g data-step="1"><rect x="16" y="10" width="328" height="46" rx="4" class="ink"/><text x="180" y="39" class="t-label mid on-ink">상대가 “좋아요”만 하면 바로 계약?</text></g>
<g data-step="2"><rect x="16" y="176" width="156" height="136" rx="16" class="accent-soft s-accent"/><text x="94" y="204" class="t-title mid accent">청약</text><text x="94" y="226" class="t-cap mid">예 → 바로 계약</text></g>
<g data-step="2"><rect x="188" y="176" width="156" height="136" rx="16" class="surface s-grey"/><text x="266" y="204" class="t-title mid">청약의 유인</text><text x="266" y="226" class="t-cap mid">제안해 달라는 신호</text></g>
<path id="pa" d="M180 70 Q120 130 94 252" class="none"/><path id="pb" d="M180 70 Q240 130 266 252" class="none"/><path id="pc" d="M180 70 Q130 170 94 286" class="none"/>
<g data-step="3" data-anim="move" data-path="pa" data-dur="900"><rect x="26" y="238" width="136" height="28" rx="8" class="surface"/><text x="94" y="257" class="t-body mid">중고 노트북 제안</text></g>
<g data-step="4" data-anim="move" data-path="pb" data-dur="900"><rect x="198" y="238" width="136" height="28" rx="8" class="paper"/><text x="266" y="257" class="t-body mid">알바 구인 광고</text></g>
<g data-step="5" data-anim="move" data-path="pc" data-dur="900"><rect x="26" y="272" width="136" height="28" rx="8" class="surface"/><text x="94" y="291" class="t-body mid">자판기 진열</text></g>
<text x="180" y="112" class="t-cap mid" data-step="3">내용이 구체적·확정적인가?</text>`) }, think: { what: '청약은 승낙만 있으면 계약이 되는 확정적 제안. 광고를 청약으로 착각하기 쉬워요.', how: '기준 질문 하나로 카드를 분류하면 "구체적·확정적"이라는 기준이 남아요.' }, source: { page: 1, quote: '청약은 그에 대응하는 승낙만 있으면 곧 계약이 성립하는 구체적·확정적 의사표시' } },
      { kind: 'concept', c: ['c2'], title: '계약의 성립', lines: ['==청약==과 ==승낙==의 내용이 맞으면 계약이 돼요.', '도장이 없어도 말로 성립할 수 있어요.'], visual: { alt: '갑의 "노트북 50만 원에 팔게요"(청약)와 을의 "좋아요, 그 값에 살게요"(승낙) 말풍선 아래 계약 성립 도장', svg: svg(290, `
<g data-step="1"><circle cx="30" cy="40" r="18" class="ink"/><text x="30" y="46" class="t-label mid on-ink">갑</text><rect x="56" y="18" width="232" height="46" rx="4" class="surface"/><path d="M56 34 L46 40 L56 46 Z" class="surface"/><text x="70" y="47" class="t-body">노트북 50만 원에 팔게요</text><rect x="252" y="4" width="52" height="26" rx="4" class="hl"/><text x="278" y="23" class="t-body mid on-hl b">청약</text></g>
<g data-step="2"><circle cx="330" cy="124" r="18" class="accent"/><text x="330" y="130" class="t-label mid on-accent">을</text><rect x="76" y="102" width="228" height="46" rx="4" class="accent"/><path d="M304 118 L314 124 L304 130 Z" class="accent"/><text x="90" y="131" class="t-body on-accent">좋아요, 그 값에 살게요</text><rect x="82" y="88" width="52" height="26" rx="4" class="hl"/><text x="108" y="107" class="t-body mid on-hl b">승낙</text></g>
<circle cx="180" cy="226" r="44" class="s-accent" data-step="3" data-loop="ring"/>
<g data-step="3"><circle cx="180" cy="226" r="44" class="accent-soft s-accent thick"/><text x="180" y="222" class="t-title mid accent">계약</text><text x="180" y="248" class="t-label mid accent">성립</text></g>`) }, think: { what: '청약과 승낙이라는 두 의사표시가 일치할 때 계약이 성립해요.', how: '대화에 이름표를 붙이면 어느 말이 청약이고 승낙인지 바로 구별돼요.' }, source: { page: 2, quote: '계약은 청약과 승낙의 합치로 성립한다' } },
      { kind: 'quiz', c: ['c1'], title: '확인 문제', quiz: { type: 'ox', q: '알바 구인 광고를 보고 지원하면, 지원한 순간 근로 계약이 성립해요.', a: false, why: '구인 광고는 청약의 유인이에요. 지원이 청약이고, 회사가 뽑아야(승낙) 계약이 돼요.', hint: '광고는 어느 상자에 들어갔나요?' } },
    ],
  };

  /* ---------------- 영단어: 어근 bene ---------------- */
  const voca = {
    key: 'voca',
    label: '영단어 · 어근',
    plan: {
      title: '어근으로 외우는 영단어',
      material: { what: '어근 bene(좋은)와 mal(나쁜)로 묶은 수능 영단어 목록이에요.', who: '수능 영단어를 외우는 고3', form: '단어 목록', goal: '어근을 보고 처음 보는 단어의 뜻을 짐작할 수 있어요.', order: '어근 나무로 묶어 보고, 빠르게 훑고, 짝 맞추기로 확인해요.' },
      hard: ['benevolent와 beneficial의 뜻을 섞어요'], fun: ['mal이 붙으면 다 나빠져요'],
      design: { world: '어근이 뿌리, 단어가 가지인 단어 나무', style: '어근은 파란 뿌리 상자, 단어 카드에서 어근 부분은 파랑으로', terms: '단어는 영어 굵게, 쪼갠 조각은 회색, 뜻은 파랑', formulas: '', examples: '', quotes: '', dialogue: '쓰지 않아요', quizStyle: '짝 맞추기로 빠르게', motion: '나무 가지가 그려지며 카드가 차례로', tone: '' },
      concepts: [
        { id: 'c1', name: '어근 bene', pages: [1], what: 'bene는 "좋은"이라는 뜻의 어근이에요.', confuse: 'mal(나쁜)', hook: '단어 셋을 한 번에 외워요.', analogy: '', how: '어근 나무로 묶으면 뜻이 서로를 붙잡아 줘요.', visual: '위 파란 bene 상자에서 세 가지가 그려지고 benefit·benevolent·benefactor 카드가 차례로 뜸, 아래 반대 어근 mal 한 줄', motion: '등장만', span: 'benefit~benefactor' },
        { id: 'c2', name: '빠르게 훑기', pages: [1, 2], what: '나머지 단어를 가리고 뜻을 떠올려요.', confuse: '', hook: '가리고, 떠올리고, 탭!', analogy: '', how: '6개 이상 단어는 목록이 더 빨라서 기본 단어장 도구를 써요.', visual: '단어장 목록(뜻 가림)', motion: '등장만', span: 'beneficial~malice' },
      ],
    },
    shorts: [
      { kind: 'concept', c: ['c1'], title: '어근 bene = 좋은', lines: ['bene가 보이면 일단 ==좋은== 뜻이에요.'], visual: { alt: 'bene 뿌리 상자에서 세 가지가 뻗어 benefit(이익), benevolent(자비로운), benefactor(후원자) 카드가 뜬다', svg: svg(296, `
<g data-step="1"><rect x="116" y="10" width="128" height="58" rx="12" class="accent"/><text x="180" y="40" class="t-title mid on-accent">bene</text><text x="180" y="60" class="t-cap mid on-accent">= 좋은</text></g>
<path d="M180 68 C180 96 64 96 64 122 M180 68 V122 M180 68 C180 96 296 96 296 122" class="s-accent" data-step="2" data-anim="draw"/>
<g data-step="3"><rect x="10" y="124" width="108" height="126" rx="12" class="surface"/><text x="64" y="154" class="t-label mid" style="font-size:17px">benefit</text><text x="64" y="180" class="t-cap mid"><tspan class="accent b">bene</tspan> + fit</text><text x="64" y="208" class="t-cap mid">좋게 만든 것</text><text x="64" y="234" class="t-label mid accent">이익</text></g>
<g data-step="4"><rect x="126" y="124" width="108" height="126" rx="12" class="surface"/><text x="180" y="154" class="t-label mid" style="font-size:16px">benevolent</text><text x="180" y="180" class="t-cap mid"><tspan class="accent b">bene</tspan> + vol</text><text x="180" y="208" class="t-cap mid">좋게 바라는</text><text x="180" y="234" class="t-label mid accent">자비로운</text></g>
<g data-step="5"><rect x="242" y="124" width="108" height="126" rx="12" class="surface"/><text x="296" y="154" class="t-label mid" style="font-size:16px">benefactor</text><text x="296" y="180" class="t-cap mid"><tspan class="accent b">bene</tspan> + fact</text><text x="296" y="208" class="t-cap mid">좋은 일 하는 이</text><text x="296" y="234" class="t-label mid accent">후원자</text></g>
<text x="180" y="282" class="t-cap mid" data-step="6">반대 어근 <tspan class="bad b">mal</tspan>(나쁜) → malfunction 고장</text>`) }, think: { what: 'bene(좋은)를 공유하는 단어 묶음. 반대 어근 mal과 짝으로 기억하면 좋아요.', how: '뿌리 하나에 가지 셋이면 하나만 떠올라도 나머지가 따라와요.' }, source: { page: 1, quote: 'bene (= good, well)' } },
      { kind: 'concept', c: ['c2'], title: '빠르게 훑기', lines: [], visual: { type: 'vocab', items: [{ w: 'beneficial', m: '이로운, 유익한', h: 'bene' }, { w: 'benediction', m: '축복', h: 'bene + dict(말)' }, { w: 'malfunction', m: '고장, 오작동', h: 'mal' }, { w: 'malnutrition', m: '영양실조', h: 'mal' }, { w: 'malicious', m: '악의적인', h: 'mal' }, { w: 'malice', m: '악의', h: 'mal' }] }, think: { what: '같은 어근을 공유하는 나머지 단어들이에요.', how: '6개가 넘는 단어는 그림보다 가림 목록이 더 빨라요.' }, source: { page: 2, quote: 'mal (= bad, badly)' } },
      { kind: 'quiz', c: ['c1', 'c2'], title: '짝 맞추기', quiz: { type: 'match', q: '단어와 뜻을 이어 보세요', pairs: [['benefit', '이익'], ['benevolent', '자비로운'], ['benefactor', '후원자'], ['malfunction', '고장']] } },
    ],
  };

  /* ---------------- 경영: 손익분기점 ---------------- */
  const BX = (q) => 40 + q * 0.3, BY = (v) => 250 - v * 0.11;
  const econ = {
    key: 'econ',
    label: '경영 · 손익분기점',
    plan: {
      title: '손익분기점(BEP)',
      material: { what: '고정비·변동비와 손익분기점 계산을 다룬 회계원리 강의 자료예요.', who: '회계원리를 듣는 경영학과 1학년', form: '강의 슬라이드', goal: '손익분기점 판매량을 계산하고 그래프에서 손실·이익 구간을 읽을 수 있어요.', order: '그래프로 직관을 먼저 잡고 공식으로 넘어가요.' },
      hard: ['변동비와 고정비 구분'], fun: ['카페가 커피 몇 잔부터 돈을 버는지'],
      design: { world: '판매량을 따라 걸어가다 손실의 강을 건너 이익의 땅에 닿는 그래프 여행', style: '매출은 파란 선, 비용은 진한 선, 손실 구간은 빨간 옅은 면, 이익 구간은 파란 옅은 면', terms: '', formulas: 'BEP = 고정비 ÷ (가격 − 단위 변동비)는 설명 줄에', examples: '카페 사례 숫자', quotes: '', dialogue: '쓰지 않아요', quizStyle: '숫자를 넣어 계산하는 객관식', motion: '선이 그려지고 점이 교차점으로 이동, 숫자가 올라감', tone: '' },
      concepts: [{ id: 'c1', name: '손익분기점', pages: [1], what: '매출과 총비용이 같아져서 이익이 0이 되는 판매량이에요.', confuse: '이익이 최대인 점', hook: '몇 개부터 남는 장사일까요?', analogy: '손실의 강을 건너는 다리', how: '두 직선이 만나는 점까지 점이 걸어가면 "같아지는 곳"이 보여요.', visual: '매출선과 비용선이 그려지고 손실·이익 면이 칠해짐, 노란 점이 매출선을 따라 교차점까지 이동, 아래 500개 숫자가 올라감', motion: '크게' }],
    },
    shorts: [
      { kind: 'concept', c: ['c1'], title: '손익분기점', lines: ['매출과 총비용이 같아지는 판매량이에요.', '$500\\div(2-1)=500$, 즉 ==500개==부터 이익이에요.'], visual: { alt: '매출선과 비용선. 왼쪽은 손실 면, 오른쪽은 이익 면. 노란 점이 매출선을 따라 교차점까지 가고 아래 숫자가 500개까지 올라간다', svg: svg(292, `
<line x1="40" y1="250" x2="344" y2="250" class="s-ink thin" data-step="1"/><line x1="40" y1="250" x2="40" y2="20" class="s-ink thin" data-step="1"/>
<text x="46" y="20" class="t-cap" data-step="1">금액(만 원)</text><text x="344" y="272" class="t-cap end" data-step="1">판매량</text>
<path d="M40 195 H340" class="s-grey dash" data-step="2"/><text x="338" y="188" class="t-cap end" data-step="2">고정비 500</text>
<path d="M${BX(0)} ${BY(500)} L${BX(1000)} ${BY(1500)}" class="s-ink thick" data-step="2" data-anim="draw"/>
<text x="344" y="126" class="t-label end" data-step="2">총비용</text>
<path id="rv" d="M${BX(0)} ${BY(0)} L${BX(1000)} ${BY(2000)}" class="s-accent thick" data-step="3" data-anim="draw"/>
<text x="300" y="44" class="t-label end accent" data-step="3">매출</text>
<path d="M40 195 L190 140 L40 250 Z" class="bad-soft" data-step="4" data-anim="fade"/>
<path d="M190 140 L340 30 L340 85 Z" class="accent-soft" data-step="4" data-anim="fade"/>
<text x="46" y="214" class="t-label bad" data-step="4">손실</text>
<text x="334" y="80" class="t-label end accent" data-step="4">이익</text>
<circle cx="190" cy="140" r="8" class="hl s-ink" data-step="4" data-anim="move" data-path="rv0" data-dur="1100"/>
<path id="rv0" d="M40 250 L190 140" class="none"/>
<path d="M190 148 V250" class="s-accent thin dash" data-step="5"/>
<circle cx="190" cy="140" r="12" class="s-accent" data-step="5" data-loop="ring"/>
<text x="190" y="276" class="t-num mid accent" style="font-size:18px" data-step="5" data-anim="count">500개</text>`) }, think: { what: '이익이 0이 되는 판매량(매출 = 총비용). "이익이 가장 큰 점"과 헷갈려요.', how: '선 두 개가 만나는 곳까지 점이 걸어가면 계산 결과가 그림으로 확인돼요.' }, source: { page: 1, quote: '손익분기점 판매량 = 고정비 ÷ 단위당 공헌이익' } },
      { kind: 'quiz', c: ['c1'], title: '확인 문제', quiz: { type: 'mcq', q: '고정비 300만 원, 한 잔 4천 원, 한 잔 변동비 1천 원인 카페의 손익분기점은?', opts: ['750잔', '1,000잔', '1,500잔', '3,000잔'], a: 1, why: '300만 ÷ (4천 − 1천) = 1,000잔이에요.', ex: ['가격 4천 원으로만 나눴어요.', '고정비 ÷ 한 잔당 남는 돈(3천 원)이에요.', '가격 2천 원으로 계산한 값이에요.', '변동비 1천 원으로만 나눴어요.'], hint: '한 잔 팔 때 고정비를 갚는 데 쓰이는 돈은 얼마일까요?' } },
    ],
  };

  const PACKS = { kor, bio, hist, eng, math, law, voca, econ };
  /* red team: per-concept keep line (이것만 기억), core weight, trap and the hook's answer for the example packs */
  const KEEP = {
    kor: { c1: ['겉말과 속마음이 반대', 3, '반어를 역설과 같은 것으로 보기', '반어: 속마음과 반대로 말해서 슬픔이 더 커져요'], c2: ['말은 담담, 슬픔은 점점 커짐', 2, '', ''] },
    bio: { c1: ['빛 에너지 → 포도당', 3, '', ''], c2: ['명반응: 틸라코이드 · 탄소 고정: 스트로마', 3, '두 반응이 같은 장소에서 일어난다고 보기', ''] },
    hist: { c1: ['1592 임진왜란 → 1597 정유재란', 2, '', ''], c2: ['학익진: 학이 날개 펴듯 둘러싸기', 3, '', ''] },
    eng: { c1: ['사람 + 설명 → who', 2, '', ''], c2: ['사람은 who, 사물은 which', 3, '사물 뒤에 who를 쓰기', ''] },
    math: { c1: ['교점의 x = 방정식의 해', 2, '', ''], c2: ['D = b² − 4ac 부호로 교점 수', 3, 'D = 0이면 교점이 없다고 보기', ''] },
    law: { c1: ['청약은 계약을 맺자는 확정적 의사표시', 3, '광고(청약의 유인)도 청약이라고 보기', ''], c2: ['청약 + 승낙 = 계약 성립', 3, '', ''] },
    voca: { c1: ['bene = 좋은', 2, '', ''], c2: ['어근으로 뜻 짐작', 1, '', ''] },
    econ: { c1: ['매출 = 총비용인 판매량', 3, '이익이 가장 큰 점으로 보기', ''] },
  };
  Object.keys(KEEP).forEach((k) => { const pk = PACKS[k]; if (!pk) return; pk.plan.concepts.forEach((c) => { const x = KEEP[k][c.id]; if (!x) return; c.keep = x[0]; c.weight = x[1]; if (x[2]) c.trap = x[2]; if (x[3]) c.answer = x[3]; }); });

  /* ---------------- example deck: one feed across all subjects ---------------- */
  const order = ['kor', 'bio', 'math', 'eng', 'hist', 'law', 'econ', 'voca'];
  const deckShorts = [];
  const planC = [];
  order.forEach((k) => {
    const p = PACKS[k];
    const idMap = {};
    p.plan.concepts.forEach((c) => { const id = k + '-' + c.id; idMap[c.id] = id; planC.push(Object.assign({}, c, { id, name: c.name })); });
    p.shorts.forEach((s) => deckShorts.push(Object.assign({}, s, { c: (s.c || []).map((x) => idMap[x] || x) })));
  });
  const plan = { title: '텍스트 그래픽 엔진1203 예시', material: { what: '과목이 다른 여덟 자료를 엔진이 각각 다르게 설계한 결과를 한 피드로 모았어요.', goal: '같은 엔진이 과목마다 다른 그림을 그리는지 확인해요.' }, design: { world: '자료마다 다름 (각 자료의 설계를 따름)' }, concepts: planC };

  /* ---------------- mock sample() (dev only, ?mock=1) ---------------- */
  function mockPages(key) {
    const p = PACKS[key] || kor;
    const pages = [];
    const n = Math.max(...p.plan.concepts.flatMap((c) => c.pages));
    for (let i = 1; i <= n; i++) pages.push({ n: i, text: `[MOCK:${p.key}] ${p.plan.title} p.${i}\n` + p.plan.concepts.filter((c) => c.pages.includes(i)).map((c) => c.name + ': ' + c.what).join('\n') + '\n' + p.shorts.filter((s) => s.source && s.source.page === i).map((s) => s.source.quote).join('\n') });
    return pages;
  }
  function mockSample(opts) {
    opts = opts || {};
    const delay = (ms, signal) => new Promise((res, rej) => { const t = setTimeout(res, ms); if (signal) signal.addEventListener('abort', () => { clearTimeout(t); rej({ code: 'cancelled' }); }, { once: true }); });
    const failed = new Set();
    async function stream(text, o, think) {
      o = o || {};
      if (o.signal && o.signal.aborted) throw { code: 'cancelled' };
      await delay(think, o.signal);
      const step = Math.max(60, Math.ceil(text.length / 18));
      let out = '';
      for (let i = 0; i < text.length; i += step) {
        const delta = text.slice(i, i + step);
        out += delta;
        if (o.onText) try { o.onText({ text: out, delta }); } catch (e) {}
        await delay(opts.fast ? 5 : 70, o.signal);
      }
      return out;
    }
    function answer(prompt) {
      const key = (String(prompt).match(/\[MOCK:(\w+)\]/) || [])[1] || 'kor';
      const p = PACKS[key] || kor;
      if (/\[\[TGE1203:PLAN\]\]/.test(prompt)) return { kind: 'plan', json: p.plan };
      if (/\[\[TGE1203:OCR\]\]/.test(prompt)) return { kind: 'ocr', json: { pages: [] } };
      const ids = ((String(prompt).match(/\[\[TGE1203:BATCH ids=([^\]]+)\]\]/) || [])[1] || '').split(',');
      const shorts = p.shorts.filter((s) => s.c.some((c) => ids.includes(c)));
      return { kind: 'batch', ids, json: { shorts } };
    }
    const sample = async (input, o) => {
      const prompt = typeof input === 'string' ? input : input.map((m) => m.content).join('\n');
      const a = answer(prompt);
      if (a.kind === 'batch' && opts.failIds && a.ids.some((id) => opts.failIds.includes(id)) && !failed.has(a.ids.join())) { failed.add(a.ids.join()); await delay(600, o && o.signal); throw { code: 'rate_limited', message: 'mock rate limit' }; }
      const text = await stream(JSON.stringify(a.json), o, a.kind === 'plan' ? (opts.fast ? 50 : 900) : (opts.fast ? 30 : 700));
      return { text, truncated: false };
    };
    sample.json = async (input, o) => JSON.parse((await sample(input, o)).text);
    sample.limits = async () => ({ maxPromptBytes: 262144, images: { maxCount: 5, maxBytes: 20000000, mediaTypes: ['image/png', 'image/jpeg'] }, modelTiers: ['quick', 'default', 'complex'] });
    sample.mock = true;
    return sample;
  }

  window.TGE1203_EXAMPLES = { packs: PACKS, deck: { v: 2, title: plan.title, plan, shorts: deckShorts }, plan, mockSample, mockPages };
})();
