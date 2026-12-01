"use client";
// 요금제 계획 (12/1 토스 원칙): 아직 결제는 없고, 출시 때 쓰려는 값을 보여 준다.
// 이름과 가격을 한 줄에 놓아 세 요금제가 한 화면에 다 보이게, 추천은 파란 테두리와 작은 글자 한 줄로.
import { Back } from "./parts";

function Plan({ best, name, won, per, items }: { best?: boolean; name: string; won: string; per?: string; items: string }) {
  return (
    <div className={"pplan" + (best ? " best" : "")}>
      {best ? <span className="rec">시험 기간에 추천</span> : null}
      <div className="pr">
        <b>{name}</b>
        <span className="won">
          {won}
          {per ? <small>{per}</small> : null}
        </span>
      </div>
      <span className="it">{items}</span>
    </div>
  );
}

export default function PriceView() {
  return (
    <>
      <header className="top">
        <Back href="#home">
          <span className="sr">홈</span>
        </Back>
      </header>
      <div className="phead">
        <h1>요금제</h1>
        <p>아직 결제는 안 돼요. 출시할 때 쓸 가격이에요.</p>
      </div>
      <div className="pplans">
        <Plan name="무료" won="0원" items="공개 시리즈 모두 보기 · 내 자료로 3편까지" />
        <Plan best name="시험 패스" won="4,900원" per=" / 7일" items="한 과목 시험 범위 통째로 · 40편까지 · 문제 포함" />
        <Plan name="월 구독" won="9,900원" per=" / 월" items="매달 100편까지 · 과목 수 제한 없음" />
      </div>
      <p className="fine pfine">한 편 만드는 데 드는 AI 비용은 약 55원이에요.</p>
    </>
  );
}
