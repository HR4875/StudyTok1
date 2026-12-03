"use client";
// 개념 러너 (design-final §4.2): 기다리는 동안 하는 두 줄 달리기. 캔버스 하나, 60fps, 의존성 없음, 소리 없음.
// 탭(스페이스) = 점프, 위아래로 밀기(↑↓) = 줄 바꾸기. 책 더미는 뛰어넘고, 개념 관문은 줄을 골라 지난다.
// 관문은 벌이 없다: 맞으면 +3, 틀리면 바른 답을 1초 보여 줄 뿐. 그림은 모두 이 파일에서 직접 그린다 (쪽 종이 캐릭터).
import { memo, useEffect, useRef } from "react";
import type { Gate, GateDeck } from "./clues";

export type RunnerEvent =
  | { type: "clue"; gate: Gate }
  | { type: "gate"; gate: Gate; ok: boolean }
  | { type: "hit"; lives: number }
  | { type: "over"; score: number }
  | { type: "finish"; score: number }
  | { type: "coins"; coins: number };

export interface RunnerProps {
  /** 달리는 중인지 (준비 세기, 쉬기, 숨김, 끝남이면 false) */
  running: boolean;
  /** 움직임 줄이기 설정이면 0.7 */
  pace: number;
  /** 부딪힐 때 화면 흔들기 */
  shake: boolean;
  /** 결승선을 내보낸다 (만들기가 끝났다) */
  finish: boolean;
  /** 뒤 배경에 흐르는 내 자료 쪽 그림 (미리 줄여 둔 캔버스) */
  thumbs: readonly HTMLCanvasElement[];
  deck: GateDeck;
  onEvent: (e: RunnerEvent) => void;
}

// ── 고정 값 (§4.2) ──
const H = 260;
const PX = 64; // 달리는 쪽이의 x
const LANE_Y = [236, 150] as const; // 0 아래 줄, 1 위 줄 (발 닿는 높이)
const APEX = 120;
const AIR = 0.6;
const GRAV = (2 * APEX) / (AIR / 2) ** 2;
const JUMP_V = GRAV * (AIR / 2);
const SPEED0 = 320;
const SPEED_STEP = 1.04;
const SPEED_CAP = 1.5;
const SLOW = 0.6;
const GATE_EVERY = 7;
const CLUE_SECS = 1.8;
const LIVES = 3;
const BODY_W = 26;
const BODY_H = 32;
const FONT = '700 15px "Pretendard Variable", Pretendard, -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
const FONT_SMALL = '800 13px "Pretendard Variable", Pretendard, -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';

const C = {
  sky: "#064489",
  far: "rgba(255,255,255,0.08)",
  rail: "rgba(255,255,255,0.35)",
  ground: "#FFFFFF",
  paper: "#FFFFFF",
  ink: "#232325",
  ocean: "#0A5FC2",
  pale: "#C9E2FF",
  sun: "#FFD43B",
  red: "#F2241B",
} as const;
const BOOKS = ["#FFD43B", "#F2241B", "#C9E2FF", "#FFFFFF", "#1286F0"] as const;

interface Obstacle {
  x: number;
  lane: 0 | 1;
  w: number;
  books: { h: number; w: number; dx: number; c: string }[];
  h: number;
}
interface Bubbles {
  x: number;
  gate: Gate;
  rightLane: 0 | 1;
  wRight: number;
  wWrong: number;
  done: "" | "ok" | "no";
  fade: number;
}
interface Thumb {
  x: number;
  y: number;
  i: number;
}

const rand = (a: number, b: number): number => a + Math.random() * (b - a);

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function makeObstacle(x: number, lane: 0 | 1): Obstacle {
  const n = Math.random() < 0.45 ? 3 : 2;
  const books: Obstacle["books"] = [];
  let h = 0;
  let w = 0;
  for (let i = 0; i < n; i++) {
    const bh = Math.round(rand(9, 14));
    const bw = Math.round(rand(24, 34));
    books.push({ h: bh, w: bw, dx: Math.round(rand(-3, 3)), c: BOOKS[Math.floor(Math.random() * BOOKS.length)] });
    h += bh;
    w = Math.max(w, bw);
  }
  return { x, lane, w, books, h };
}

function RunnerImpl(props: RunnerProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef(props);
  live.current = props;
  // 바깥(키보드 처리 등)에서 부르는 조작
  const ctl = useRef<{ jump: () => void; lane: (d: 1 | -1) => void; draw: () => void } | null>(null);

  useEffect(() => {
    const cv = canvas.current;
    const maybe = cv?.getContext("2d", { alpha: false });
    if (!cv || !maybe) return;
    const ctx: CanvasRenderingContext2D = maybe;
    let W = 360;
    let dpr = 1;

    // ── 세계 상태 ──
    let t = 0; // 달린 시간 (쉬는 동안은 멈춘다)
    let dist = 0;
    let lane: 0 | 1 = 0;
    let laneY: number = LANE_Y[0];
    let jumpH = 0;
    let vy = 0;
    let lives = LIVES;
    let coins = 0;
    let hurtUntil = -1;
    let shakeUntil = -1;
    let nextObs = 1.6;
    let nextClue = 4;
    let clueUntil = -1;
    let pending: Gate | null = null;
    let blockObsUntil = -1;
    let bubbles: Bubbles | null = null;
    let finishX = -1;
    let ended = false;
    const obs: Obstacle[] = [];
    const thumbs: Thumb[] = [];
    let thumbCursor = 0;

    const resize = () => {
      const r = cv.getBoundingClientRect();
      W = Math.max(240, Math.round(r.width || 360));
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      draw();
    };

    const speedNow = (): number => {
      const ramp = Math.min(SPEED_CAP, SPEED_STEP ** Math.floor(t / 10));
      const slow = clueUntil > t || (bubbles && !bubbles.done) ? SLOW : 1;
      return SPEED0 * ramp * live.current.pace * slow;
    };

    const score = (): number => coins * 10 + Math.floor(dist / 100);

    const jump = () => {
      if (ended || !live.current.running) return;
      if (jumpH <= 0.5 && vy <= 0) vy = JUMP_V;
    };
    const switchLane = (d: 1 | -1) => {
      if (ended || !live.current.running) return;
      const nl = Math.max(0, Math.min(1, lane + d)) as 0 | 1;
      if (nl === lane) return;
      // 몸은 step()에서 새 줄 높이로 미끄러진다 (점프 중이어도 된다)
      lane = nl;
    };

    // ── 그리기 ──
    function drawPlayer(x: number, foot: number, runPhase: number, air: boolean, blink: boolean) {
      if (blink) ctx.globalAlpha = 0.35;
      const top = foot - BODY_H - 6;
      // 다리
      ctx.strokeStyle = C.paper;
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      if (air) {
        ctx.moveTo(x + 8, foot - 7);
        ctx.lineTo(x + 5, foot - 2);
        ctx.moveTo(x + 18, foot - 7);
        ctx.lineTo(x + 21, foot - 3);
      } else {
        const a = Math.sin(runPhase) * 4;
        ctx.moveTo(x + 9, foot - 7);
        ctx.lineTo(x + 9 + a, foot);
        ctx.moveTo(x + 17, foot - 7);
        ctx.lineTo(x + 17 - a, foot);
      }
      ctx.stroke();
      // 몸: 접힌 귀퉁이가 있는 쪽 종이
      ctx.fillStyle = C.paper;
      ctx.beginPath();
      ctx.moveTo(x, top + 4);
      ctx.arcTo(x, top, x + 4, top, 4);
      ctx.lineTo(x + BODY_W - 8, top);
      ctx.lineTo(x + BODY_W, top + 8);
      ctx.lineTo(x + BODY_W, top + BODY_H - 4);
      ctx.arcTo(x + BODY_W, top + BODY_H, x + BODY_W - 4, top + BODY_H, 4);
      ctx.lineTo(x + 4, top + BODY_H);
      ctx.arcTo(x, top + BODY_H, x, top + BODY_H - 4, 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = C.pale;
      ctx.beginPath();
      ctx.moveTo(x + BODY_W - 8, top);
      ctx.lineTo(x + BODY_W - 8, top + 8);
      ctx.lineTo(x + BODY_W, top + 8);
      ctx.closePath();
      ctx.fill();
      // 글 줄과 눈
      ctx.fillStyle = C.ocean;
      ctx.fillRect(x + 5, top + 17, 16, 2.5);
      ctx.fillRect(x + 5, top + 22, 12, 2.5);
      ctx.fillRect(x + 5, top + 27, 14, 2.5);
      ctx.fillStyle = C.ink;
      ctx.beginPath();
      ctx.arc(x + 15, top + 9, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    function drawObstacle(o: Obstacle) {
      let y = LANE_Y[o.lane];
      for (const b of o.books) {
        y -= b.h;
        ctx.fillStyle = b.c;
        roundRect(ctx, o.x + b.dx, y, b.w, b.h - 1, 3);
        ctx.fill();
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.fillRect(o.x + b.dx + 4, y + 2, 3, b.h - 5);
      }
    }

    function pill(x: number, y: number, w: number, text: string, state: "" | "ok" | "no" | "pick") {
      const h = 32;
      ctx.fillStyle = state === "ok" ? C.sun : C.paper;
      roundRect(ctx, x - w / 2, y - h, w, h, 16);
      ctx.fill();
      if (state !== "no") {
        ctx.strokeStyle = C.sun;
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.fillStyle = state === "ok" ? C.ink : C.ocean;
      ctx.font = FONT;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, x, y - h / 2 + 1);
    }

    function draw() {
      const p = live.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (p.shake && shakeUntil > t) ctx.translate(rand(-3, 3), rand(-2, 2));
      ctx.fillStyle = C.sky;
      ctx.fillRect(-4, -4, W + 8, H + 8);

      // 먼 배경: 내 자료 쪽 그림 (없으면 빈 종이 모양)
      for (const th of thumbs) {
        const img = p.thumbs[th.i];
        if (img) {
          ctx.globalAlpha = 0.22;
          ctx.drawImage(img, th.x, th.y, img.width / dpr, img.height / dpr);
          ctx.globalAlpha = 1;
        } else {
          ctx.fillStyle = C.far;
          roundRect(ctx, th.x, th.y, 54, 72, 6);
          ctx.fill();
        }
      }

      // 줄 (위 줄은 점선 선반, 아래 줄은 땅)
      ctx.strokeStyle = C.rail;
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 10]);
      ctx.lineDashOffset = dist % 20;
      ctx.beginPath();
      ctx.moveTo(0, LANE_Y[1] + 1);
      ctx.lineTo(W, LANE_Y[1] + 1);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = C.ground;
      ctx.fillRect(0, LANE_Y[0], W, 3);
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      for (let gx = -(dist % 46); gx < W; gx += 46) ctx.fillRect(gx, LANE_Y[0] + 10, 14, 2);

      for (const o of obs) drawObstacle(o);

      if (bubbles) {
        const b = bubbles;
        ctx.globalAlpha = b.done ? Math.max(0, b.fade) : 1;
        const wrongLane = b.rightLane === 0 ? 1 : 0;
        const pick = !b.gate.wrong;
        pill(b.x, LANE_Y[b.rightLane] - 4, b.wRight, b.gate.right, b.done === "ok" ? "ok" : pick ? "pick" : "");
        if (!pick && b.done !== "ok") pill(b.x, LANE_Y[wrongLane] - 4, b.wWrong, b.gate.wrong, b.done === "no" ? "no" : "");
        ctx.globalAlpha = 1;
      }

      if (finishX >= 0) {
        ctx.fillStyle = C.paper;
        ctx.fillRect(finishX, LANE_Y[1] - 60, 4, LANE_Y[0] - LANE_Y[1] + 60);
        for (let i = 0; i < 4; i++)
          for (let j = 0; j < 3; j++) {
            ctx.fillStyle = (i + j) % 2 ? C.ink : C.paper;
            ctx.fillRect(finishX + 4 + i * 8, LANE_Y[1] - 60 + j * 8, 8, 8);
          }
      }

      const foot = laneY - jumpH;
      drawPlayer(PX - BODY_W / 2, foot, dist / 14, jumpH > 1, hurtUntil > t && Math.floor(t * 10) % 2 === 0);

      // 점수와 목숨
      ctx.font = FONT_SMALL;
      ctx.textAlign = "right";
      ctx.textBaseline = "top";
      ctx.fillStyle = C.paper;
      ctx.fillText(`점수 ${score()}`, W - 12, 10);
      for (let i = 0; i < LIVES; i++) {
        ctx.fillStyle = i < lives ? C.red : "rgba(255,255,255,0.25)";
        ctx.beginPath();
        ctx.arc(16 + i * 16, 17, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // ── 한 걸음 ──
    function step(dt: number) {
      const p = live.current;
      t += dt;
      const v = speedNow();
      const dx = v * dt;
      dist += dx;

      // 몸: 줄 높이로 미끄러지고, 점프는 중력대로
      laneY += (LANE_Y[lane] - laneY) * Math.min(1, dt * 14);
      if (Math.abs(LANE_Y[lane] - laneY) < 0.5) laneY = LANE_Y[lane];
      if (jumpH > 0 || vy > 0) {
        jumpH += vy * dt;
        vy -= GRAV * dt;
        if (jumpH <= 0) {
          jumpH = 0;
          vy = 0;
        }
      }

      // 배경 쪽 그림
      for (const th of thumbs) th.x -= dx * 0.18;
      while (thumbs.length && thumbs[0].x < -120) thumbs.shift();
      const lastX = thumbs.length ? thumbs[thumbs.length - 1].x : -999;
      if (lastX < W - 70) {
        const n = Math.max(1, p.thumbs.length);
        thumbs.push({ x: Math.max(W + 10, lastX + rand(90, 150)), y: rand(28, 70), i: thumbCursor++ % n });
      }

      // 책 더미
      for (const o of obs) o.x -= dx;
      while (obs.length && obs[0].x < -60) obs.shift();
      const quiet = finishX >= 0 || clueUntil > t || t < blockObsUntil;
      if (t >= nextObs) {
        if (!quiet) obs.push(makeObstacle(W + 20, Math.random() < 0.7 ? lane : (lane === 0 ? 1 : 0)));
        nextObs = t + rand(1.1, 2.2);
      }

      // 관문: 문제를 먼저 띄우고(느려진다), 그 뒤 거품 두 개가 위아래 줄로 온다
      if (!pending && !bubbles && finishX < 0 && t >= nextClue) {
        const g = p.deck.next();
        if (g) {
          pending = g;
          clueUntil = t + CLUE_SECS;
          p.onEvent({ type: "clue", gate: g });
        } else nextClue = t + 2;
      }
      if (pending && t >= clueUntil) {
        ctx.font = FONT;
        const g = pending;
        const width = (s: string) => Math.min(W * 0.7, ctx.measureText(s).width + 28);
        // 거품 앞뒤로는 책 더미가 없다: 앞 1.0초(문제가 떠 있는 동안), 뒤 0.5초
        for (let i = obs.length - 1; i >= 0; i--) if (obs[i].x > W - v * 1.0) obs.splice(i, 1);
        bubbles = { x: W + 40, gate: g, rightLane: Math.random() < 0.5 ? 0 : 1, wRight: width(g.right), wWrong: g.wrong ? width(g.wrong) : 0, done: "", fade: 1 };
        blockObsUntil = t + 0.5;
        pending = null;
      }
      if (bubbles) {
        const b = bubbles;
        b.x -= dx;
        if (!b.done && b.x <= PX) {
          const ok = lane === b.rightLane;
          b.done = ok ? "ok" : "no";
          if (ok) {
            coins += b.gate.wrong ? 3 : 1;
            p.onEvent({ type: "coins", coins });
          }
          p.onEvent({ type: "gate", gate: b.gate, ok });
          nextClue = t + GATE_EVERY - CLUE_SECS;
        }
        if (b.done) b.fade -= dt * 2.5;
        if (b.x < -120 || (b.done && b.fade <= 0)) bubbles = null;
      }

      // 결승선 (만들기가 끝나면)
      if (p.finish && finishX < 0 && !bubbles && !pending) finishX = W + 40;
      if (finishX >= 0) {
        finishX -= dx;
        if (finishX <= PX) {
          ended = true;
          p.onEvent({ type: "finish", score: score() });
        }
      }

      // 부딪힘: 같은 줄, 발이 책보다 낮고, 겹칠 때 (조금 너그럽게)
      if (hurtUntil <= t) {
        const feet = jumpH;
        for (const o of obs) {
          if (o.lane !== lane || Math.abs(laneY - LANE_Y[lane]) > 12) continue;
          const left = PX - BODY_W / 2 + 4;
          const right = PX + BODY_W / 2 - 4;
          if (right > o.x + 3 && left < o.x + o.w - 3 && feet < o.h - 4) {
            lives -= 1;
            hurtUntil = t + 1.2;
            shakeUntil = t + 0.25;
            p.onEvent({ type: "hit", lives });
            if (lives <= 0) {
              ended = true;
              p.onEvent({ type: "over", score: score() });
            }
            break;
          }
        }
      }
    }

    // ── 고리: 달릴 때만 돈다 ──
    let raf = 0;
    let last = 0;
    const frame = (now: number) => {
      raf = 0;
      if (!live.current.running || ended) {
        draw();
        return;
      }
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      if (dt > 0) step(dt);
      draw();
      if (!ended) raf = requestAnimationFrame(frame);
    };
    const kick = () => {
      if (!raf) {
        last = 0;
        raf = requestAnimationFrame(frame);
      }
    };

    ctl.current = { jump, lane: switchLane, draw: kick };
    resize();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(cv);
    kick();
    return () => {
      if (raf) cancelAnimationFrame(raf);
      ro?.disconnect();
      ctl.current = null;
    };
  }, []);

  // 달리기 시작/멈춤이 바뀌면 고리를 다시 돌린다
  useEffect(() => {
    ctl.current?.draw();
  }, [props.running, props.finish, props.thumbs]);

  // 키보드: 스페이스 = 점프, ↑↓ = 줄 바꾸기 (글 칸이나 단추에 있을 때는 건드리지 않는다)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!live.current.running || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && el !== document.body && el !== canvas.current && /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(el.tagName)) return;
      if (e.key === " " || e.code === "Space") ctl.current?.jump();
      else if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") ctl.current?.lane(1);
      else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") ctl.current?.lane(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // 손가락: 짧게 누르면 점프, 위아래로 24px 넘게 밀면 줄 바꾸기
  const touch = useRef<{ id: number; x: number; y: number; used: boolean } | null>(null);
  return (
    <canvas
      ref={canvas}
      className="runner-cv"
      tabIndex={0}
      aria-label="개념 러너 게임. 탭이나 스페이스로 점프, 위아래로 밀거나 화살표로 줄을 바꿔요"
      onPointerDown={(e) => {
        touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY, used: false };
      }}
      onPointerMove={(e) => {
        const s = touch.current;
        if (!s || s.id !== e.pointerId || s.used) return;
        const dy = e.clientY - s.y;
        if (Math.abs(dy) > 24 && Math.abs(dy) > Math.abs(e.clientX - s.x)) {
          s.used = true;
          ctl.current?.lane(dy < 0 ? 1 : -1);
        }
      }}
      onPointerUp={(e) => {
        const s = touch.current;
        touch.current = null;
        if (s && s.id === e.pointerId && !s.used) ctl.current?.jump();
      }}
      onPointerCancel={() => {
        touch.current = null;
      }}
    />
  );
}

export const Runner = memo(RunnerImpl);
export default Runner;
