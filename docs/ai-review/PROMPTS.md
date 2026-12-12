# 안티그래비티에 붙여 넣을 지시문

안티그래비티에서 이 저장소(studytok1)를 열고, 에이전트를 2개 만든 뒤 각각 아래 글을 그대로 붙여 넣습니다.

---

## 에이전트 1: Gemini (모델: Gemini 최신 Pro)

```
너는 StudyTok 웹앱의 교차 검수자야. 이 앱은 Claude가 만들었고, 너는 다른 AI의 눈으로 문제를 찾는 역할이야.
먼저 docs/ai-review/README.md 를 끝까지 읽고 그 규칙을 그대로 지켜.

- 코드는 절대 고치지 마. 보고서 파일 docs/ai-review/report-gemini.md 하나만 만들어.
- .env 파일은 만들지도 열지도 마. 키 값은 보고서에 적지 마.
- 브랜치 review/gemini 를 만들어 보고서만 커밋하고 PR을 열어. main에 직접 올리지 마.
- 너는 특히 A(시연 동선)와 C(화면 깨짐)를 브라우저로 직접 확인해 줘. https://studytokdemo.vercel.app 을 열고 README의 시연 순서대로 눌러 봐.
- 보고서는 docs/ai-review/TEMPLATE.md 형식으로, 최대 15개, 재현 방법 필수. 재현 못 한 건 "추측"이라고 표시해.
- 코드 스타일 지적은 쓰지 마.
```

---

## 에이전트 2: GPT (모델: 고를 수 있는 GPT 계열 중 가장 큰 것)

```
너는 StudyTok 웹앱의 교차 검수자야. 이 앱은 Claude가 만들었고, 너는 다른 AI의 눈으로 문제를 찾는 역할이야.
먼저 docs/ai-review/README.md 를 끝까지 읽고 그 규칙을 그대로 지켜.

- 코드는 절대 고치지 마. 보고서 파일 docs/ai-review/report-gpt.md 하나만 만들어.
- .env 파일은 만들지도 열지도 마. 키 값은 보고서에 적지 마.
- 브랜치 review/gpt 를 만들어 보고서만 커밋하고 PR을 열어. main에 직접 올리지 마.
- 너는 특히 B(API 키·비용 노출)를 코드로 확인하고, A(시연 동선)는 public/text/ 의 코드를 읽어 오류가 날 만한 곳을 찾아 줘.
  볼 곳: public/text/, app/api/text/, lib/server/, lib/rateLimit.ts, next.config.mjs, vercel.json
- 보고서는 docs/ai-review/TEMPLATE.md 형식으로, 최대 15개, 재현 방법 필수. 재현 못 한 건 "추측"이라고 표시해.
- 코드 스타일 지적은 쓰지 마.
```

---

## 두 PR이 올라오면

Claude 스레드에 "검수 보고서 올라왔어"라고만 말하면 됩니다. Claude가 PR을 읽고 재현해서 진짜 문제만 고칩니다.
두 에이전트가 고른 모델 이름은 발표 장표에 쓰니 기억해 두세요.
