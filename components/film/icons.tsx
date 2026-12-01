// 모션 쇼츠 화면의 아이콘 (24×24, 색은 글자색을 따른다). 크기는 CSS에서 정한다.
import type { ReactNode } from "react";

const stroke = (w: number) => ({ fill: "none", stroke: "currentColor", strokeWidth: w, strokeLinecap: "round" as const, strokeLinejoin: "round" as const });

const ICONS = {
  back: <path d="M15 5l-7 7 7 7" {...stroke(2.4)} />,
  play: <path d="M7 4.6v14.8a1 1 0 0 0 1.52.85l12.1-7.4a1 1 0 0 0 0-1.7L8.52 3.75A1 1 0 0 0 7 4.6z" fill="currentColor" />,
  pause: (
    <>
      <rect x="6" y="4.5" width="4.6" height="15" rx="1.3" fill="currentColor" />
      <rect x="13.4" y="4.5" width="4.6" height="15" rx="1.3" fill="currentColor" />
    </>
  ),
  sound: (
    <>
      <path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4z" fill="currentColor" />
      <path d="M15.5 8.6a5 5 0 0 1 0 6.8M18 6a8.6 8.6 0 0 1 0 12" {...stroke(2)} />
    </>
  ),
  mute: (
    <>
      <path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4z" fill="currentColor" />
      <path d="M16 9.5l5 5M21 9.5l-5 5" {...stroke(2)} />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" {...stroke(2.8)} />,
  close: <path d="M6 6l12 12M18 6L6 18" {...stroke(2.6)} />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3.4" {...stroke(2.4)} />
      <path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M5.5 18.5l2.1-2.1M16.4 7.6l2.1-2.1" {...stroke(2.4)} />
    </>
  ),
  up: <path d="M12 16V5m0 0L7.5 9.5M12 5l4.5 4.5M5 19h14" {...stroke(2.2)} />,
  down: <path d="M6 9.5l6 6 6-6" {...stroke(2.2)} />,
  more: (
    <>
      <circle cx="5" cy="12" r="1.9" fill="currentColor" />
      <circle cx="12" cy="12" r="1.9" fill="currentColor" />
      <circle cx="19" cy="12" r="1.9" fill="currentColor" />
    </>
  ),
  chev: <path d="M9.5 5.5l6.5 6.5-6.5 6.5" {...stroke(2.2)} />,
  home: <path d="M12 3.2 3 10.3V21h6.2v-6h5.6v6H21V10.3z" fill="currentColor" />,
  list: <path d="M4 5h16v3H4zm0 5.5h16v3H4zM4 16h10v3H4z" fill="currentColor" />,
  text: <path d="M5 7h14M5 12h9" {...stroke(2.2)} />,
  note: (
    <>
      <rect x="6" y="3.5" width="12" height="17" rx="2.2" {...stroke(2)} />
      <path d="M9 9h6M9 13h6" {...stroke(2)} />
    </>
  ),
  prev: (
    <>
      <path d="M18 5.2v13.6a.8.8 0 0 1-1.25.66L7 12.66a.8.8 0 0 1 0-1.32l9.75-6.8A.8.8 0 0 1 18 5.2z" fill="currentColor" />
      <rect x="4" y="5" width="2.6" height="14" rx="1.1" fill="currentColor" />
    </>
  ),
  next: (
    <>
      <path d="M6 5.2v13.6a.8.8 0 0 0 1.25.66L17 12.66a.8.8 0 0 0 0-1.32l-9.75-6.8A.8.8 0 0 0 6 5.2z" fill="currentColor" />
      <rect x="17.4" y="5" width="2.6" height="14" rx="1.1" fill="currentColor" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}
