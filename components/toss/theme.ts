"use client";
// 화면 색 설정 (홈 오른쪽 위 톱니): 기기 설정 따르기(기본) · 라이트모드 · 다크모드.
// 고르면 <html data-theme="light|dark"> 로 고정하고, 기기 설정을 따를 때는 속성을 지운다 (components/toss/tokens.css 가 읽는다).
export type Theme = "system" | "light" | "dark";
const KEY = "film.theme";

export function getTheme(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

function apply(t: Theme) {
  if (typeof document === "undefined") return;
  const el = document.documentElement;
  if (t === "system") el.removeAttribute("data-theme");
  else el.setAttribute("data-theme", t);
}

export function setTheme(t: Theme) {
  try {
    if (t === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, t);
  } catch {
    /* 저장이 막혀도 지금 화면에는 적용한다 */
  }
  apply(t);
}

// 앱을 열 때 저장해 둔 설정을 바로 적용한다
if (typeof window !== "undefined") apply(getTheme());
