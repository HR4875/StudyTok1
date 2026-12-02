"use client";
// 화면 색 설정 버튼과 시트 (기기 설정 따르기 · 라이트모드 · 다크모드). "내 시리즈" 탭 오른쪽 위에 둔다 (12/3 사용자 결정, 홈에서 옮김).
import { useState } from "react";
import { Icon } from "@/components/film/icons";
import Sheet from "./Sheet";
import { getTheme, setTheme, type Theme } from "./theme";

const THEMES: { id: Theme; label: string; sub: string }[] = [
  { id: "system", label: "기기 설정 따르기", sub: "휴대폰이 다크모드면 다크모드로" },
  { id: "light", label: "라이트모드", sub: "항상 밝은 화면" },
  { id: "dark", label: "다크모드", sub: "항상 어두운 화면" },
];

/** 화면 색 설정 시트 */
function ThemeSheet({ onClose }: { onClose: () => void }) {
  const [t, setT] = useState<Theme>(getTheme);
  return (
    <Sheet label="화면 색" onClose={onClose} height="70%">
      <h2 className="t4">화면 색</h2>
      <div className="topts tthemes" role="radiogroup" aria-label="화면 색">
        {THEMES.map((x) => (
          <button
            key={x.id}
            type="button"
            role="radio"
            aria-checked={t === x.id}
            className={"opt" + (t === x.id ? " right" : "")}
            onClick={() => {
              setTheme(x.id);
              setT(x.id);
            }}
          >
            <span className="t">
              <b>{x.label}</b>
              <span>{x.sub}</span>
            </span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}


export default function ThemeSetting() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="tib tset" aria-label="화면 색 설정" onClick={() => setOpen(true)}>
        <Icon name="gear" />
      </button>
      {open ? <ThemeSheet onClose={() => setOpen(false)} /> : null}
    </>
  );
}
