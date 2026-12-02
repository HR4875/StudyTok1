"use client";
// "예시 모드예요" 안내: 화면마다 띠로 반복하지 않고, 처음 한 번만 잠깐 보여 준다 (디자인팀장 12/2 피드백 10).
import { useEffect, useState } from "react";

const KEY = "film.mockban";
let shownThisLoad = false;

export default function MockBan() {
  const [show, setShow] = useState(() => {
    if (shownThisLoad) return false;
    try {
      if (sessionStorage.getItem(KEY)) return false;
    } catch {
      /* 저장이 막혀도 이 페이지에서 한 번만 */
    }
    return true;
  });
  useEffect(() => {
    if (!show) return;
    shownThisLoad = true;
    try {
      sessionStorage.setItem(KEY, "1");
    } catch {
      /* 위와 같다 */
    }
    const t = window.setTimeout(() => setShow(false), 4000);
    return () => window.clearTimeout(t);
  }, [show]);
  return show ? (
    <p className="mockban" role="status">
      예시 모드예요 · AI를 부르지 않고 준비된 대본을 보여 드려요
    </p>
  ) : null;
}
