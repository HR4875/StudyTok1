"use client";
// design-final §8.5 Home: a floating 4-tab pill bar (홈 / 만들기 / 복습 / 내 시리즈). Fixed above the safe area, white on a soft shadow.
// 홈·만들기·내 시리즈·예시와 오늘 복습에서 보이고, 쇼츠(재생 피드)에서만 숨긴다 (12/3). over = 재생기 층 위에 띄울 때.
import { Icon, type IconName } from "@/components/film/icons";
import { COPY } from "@/lib/film/copy";
import { dueReviews, spacedOn, useStudy } from "@/lib/film/study";

export type TossTab = "home" | "make" | "review" | "mine";

const TABS: { id: TossTab; href: string; icon: IconName }[] = [
  { id: "home", href: "#home", icon: "home" },
  { id: "make", href: "#make", icon: "up" },
  { id: "review", href: "#r-today", icon: "check" },
  { id: "mine", href: "#mine", icon: "list" },
];

export default function TossTabs({ on, over }: { on: TossTab | null; over?: boolean }) {
  useStudy();
  // the 복습 tab carries a dot while reviews are due today
  const due = spacedOn() ? dueReviews().length : 0;
  return (
    <nav className={"tpill" + (over ? " over" : "")} aria-label="화면">
      {TABS.map((t) => (
        <a key={t.id} href={t.href} aria-current={on === t.id ? "page" : undefined}>
          <span className="ti">
            <Icon name={t.icon} />
            {t.id === "review" && due ? <i className="tdot" aria-hidden="true" /> : null}
          </span>
          <span>{COPY.tabs[t.id]}</span>
        </a>
      ))}
    </nav>
  );
}
