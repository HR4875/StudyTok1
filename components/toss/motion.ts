// design-final §8.3 motion tokens for the grey-ramp UI, retuned with the measured TDS values (research/toss/toss-tokens.md):
// press-down is the "rapid" spring (k1000/c55, ~100 ms), release the "quick" spring (k800/c55, ~180 ms); success icons pop with {300,15}.
// CSS reads the same numbers as custom properties from tokens.css; these constants are for the few things done from script.
import { tossOn } from "./ui";

/** springSheet / springPop: a critically-damped-ish spring sampled as a CSS linear() curve (§8.3) */
export const SPRING = "linear(0, 0.009, 0.035 2.1%, 0.141 4.4%, 0.723 12.9%, 0.938 16.7%, 1.017 20.9%, 1.033 24.8%, 1.014 33.8%, 0.999 44.3%, 1)";
export const EASE = {
  standard: "cubic-bezier(.4,0,.2,1)",
  enter: "cubic-bezier(.22,1,.36,1)",
  /** TDS "expo" */
  expo: "cubic-bezier(.16,1,.3,1)",
} as const;
export const DUR = {
  press: 100,
  release: 180,
  sheet: 420,
  pop: 360,
  enter: 280,
  back: 220,
  stagger: 40,
  staggerItem: 320,
  staggerMax: 8,
  roll: 500,
  rollStagger: 40,
  keypad: 120,
  confirmCircle: 300,
  confirmTick: 240,
  toastHold: 2000,
  toastOut: 160,
  confetti: 1400,
  confettiN: 36,
  shake: 320,
  highlightDelay: 400,
  reducedFade: 120,
} as const;

export function reducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** §8.3 haptic: 10 ms right, 20 ms wrong, [8,40,8] finish. Silently does nothing where vibrate is missing or blocked. */
export function haptic(kind: "ok" | "no" | "finish"): void {
  try {
    const nav = navigator as Navigator & { vibrate?: (p: number | number[]) => boolean };
    nav.vibrate?.(kind === "ok" ? 10 : kind === "no" ? 20 : [8, 40, 8]);
  } catch {
    /* no haptics */
  }
}

/** Things that get the press feedback. List rows and big cards press to .98 (CSS), everything else to .96. */
const PRESSABLE = ".btn, .opt, .trow, .tchip, .chipbtn, .tpill a, .nkeys button, .hcard, .way, .textbtn, .tcta";

let installed = false;
/**
 * One delegated pointerdown handler on the document, acting only inside .toss (it replaces fx.ts's bounce there):
 * pointerdown adds .is-pressed (scale + 6% overlay over 100 ms), release removes it and CSS springs it back.
 */
export function installTossMotion(): void {
  if (installed || typeof document === "undefined") return;
  installed = true;
  let cur: HTMLElement | null = null;
  const up = () => {
    if (cur) cur.classList.remove("is-pressed");
    cur = null;
  };
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button > 0) return;
      const el = (e.target as Element | null)?.closest?.(PRESSABLE) as HTMLElement | null;
      if (!el || !el.closest(".toss") || el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true") return;
      up();
      cur = el;
      el.classList.add("is-pressed");
    },
    { passive: true },
  );
  document.addEventListener("pointerup", up, { passive: true });
  document.addEventListener("pointercancel", up, { passive: true });
  // a scroll that starts on a row is not a press
  document.addEventListener("scroll", up, { passive: true, capture: true });
}

const host = (from?: Element | null): HTMLElement | null =>
  ((from && from.closest(".toss .film")) || document.querySelector(".toss .film")) as HTMLElement | null;

/** §8.3 confetti: series finish (and 7-day streak) only. 36 pieces over 1,400 ms. Nothing under reduced motion. */
export function confetti(from?: Element | null): void {
  if (typeof document === "undefined" || reducedMotion()) return;
  const root = host(from);
  if (!root) return;
  const box = document.createElement("div");
  box.className = "tconfetti";
  box.setAttribute("aria-hidden", "true");
  const colors = ["#3182F6", "#64A8FF", "#C9E2FF", "#F04452", "#FFC342", "#03B26C"];
  for (let i = 0; i < DUR.confettiN; i++) {
    const p = document.createElement("i");
    const x = Math.random() * 100;
    p.style.left = `${x}%`;
    p.style.background = colors[i % colors.length];
    p.style.setProperty("--dx", `${(Math.random() - 0.5) * 160}px`);
    p.style.setProperty("--dy", `${55 + Math.random() * 45}vh`);
    p.style.setProperty("--r", `${(Math.random() - 0.5) * 900}deg`);
    p.style.animationDelay = `${Math.round(Math.random() * 180)}ms`;
    if (i % 3 === 0) p.style.borderRadius = "999px";
    box.appendChild(p);
  }
  root.appendChild(box);
  window.setTimeout(() => box.remove(), DUR.confetti + 300);
}

/** §8.3 confirm: the transfer-confirm feel for a right numeric answer. A full-screen check circle draws in, ticks, then "정답이에요". */
export function confirmCheck(text = "정답이에요", from?: Element | null): void {
  if (typeof document === "undefined") return;
  const root = host(from);
  if (!root) return;
  root.querySelector(".tconfirm")?.remove();
  const el = document.createElement("div");
  el.className = "tconfirm";
  el.setAttribute("role", "status");
  el.innerHTML =
    '<svg viewBox="0 0 96 96" aria-hidden="true"><circle class="c" cx="48" cy="48" r="40"/><path class="t" d="M30 49 l12 12 l24 -26"/></svg><b></b>';
  (el.querySelector("b") as HTMLElement).textContent = text;
  const close = () => {
    el.classList.add("out");
    window.setTimeout(() => el.remove(), DUR.toastOut);
  };
  el.addEventListener("click", close);
  root.appendChild(el);
  window.setTimeout(close, reducedMotion() ? 900 : 1300);
}

/**
 * §8.3 wrong shake: translateX 0,-6,6,-4,4,0 over 320 ms. Runs on the Web Animations API, not a class: the rows are React
 * elements whose className is rewritten on the same render that marks them wrong, which would strip a class at once.
 */
export function shake(el: Element | null | undefined): void {
  if (!el || reducedMotion()) return;
  const h = el as HTMLElement;
  if (typeof h.animate !== "function") return;
  h.getAnimations?.().forEach((a) => {
    if ((a as Animation & { id?: string }).id === "tshake") a.cancel();
  });
  const a = h.animate(
    [{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "translateX(-4px)" }, { transform: "translateX(4px)" }, { transform: "translateX(0)" }],
    { duration: DUR.shake, easing: "linear" },
  );
  a.id = "tshake";
}

/**
 * The one call the shared exam screens make after grading (EndSheet, ProblemCard). Does nothing outside the grey-ramp UI,
 * so the default screens are unchanged: haptics, the confirm check for a right numeric answer, a shake for a wrong one.
 */
export function tossAnswer(ok: boolean, kind: "mcq" | "num" | "recall" | "step", el?: Element | null): void {
  if (!tossOn()) return;
  haptic(ok ? "ok" : "no");
  if (ok && (kind === "num" || kind === "step")) confirmCheck("정답이에요", el);
  if (!ok) shake(el);
}
