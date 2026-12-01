// 시연 모드 (12/1 기획): 주소에 ?demo=1 을 붙여 들어오면 이 탭에서 시연용 날짜 이동이 보인다.
// 일반 사용자 화면에는 '가상 날짜'·'하루 뒤로' 같은 시연용 조작을 숨기고, 날짜 이동도 적용하지 않는다.
// ?demo=0 으로 끈다. 해시(#…) 이동에도 유지되도록 sessionStorage에 기억한다.
const KEY = "studytok.demo";

export function isDemo(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const q = new URLSearchParams(window.location.search).get("demo");
    if (q === "1") {
      sessionStorage.setItem(KEY, "1");
      return true;
    }
    if (q === "0") {
      sessionStorage.removeItem(KEY);
      return false;
    }
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

/** 시연 모드 날짜 이동 문구: "시연: 3일 뒤로 이동한 상태" */
export const demoDaysLabel = (days: number) => (days ? `시연: ${days}일 뒤로 이동한 상태` : "시연: 오늘 날짜");
