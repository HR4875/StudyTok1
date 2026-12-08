"use client";
// 한눈에 그림 (12/8): AI는 그림 종류와 짧은 글자만 고르고, 그림·선·아이콘·움직임은 앱이 코드로 그린다 (비용 0).
// 무대 1080×1920 기준 가로 1000 안. 색은 파랑 #0A5FC4 · 검정 #191F28 · 빨강 #E5484D · 회색만 (교과서식 2D).
import type { CSSProperties, ReactNode } from "react";
import { ICONS, pickIcon } from "@/lib/pdfm/icons";
import type { Viz } from "@/lib/pdfm/side";

const BLUE = "#0A5FC4";
const RED = "#E5484D";
const INK = "#191F28";
const GRAY = "#8B95A1";

/** 순서대로 드러나기: j번째 조각의 지연 */
export const dl = (j: number): CSSProperties => ({ animationDelay: 0.25 + j * 0.5 + "s" });

export function Icon({ name, size = 40, color, style }: { name?: string; size?: number; color?: string; style?: CSSProperties }) {
  const body = name ? ICONS[name] : undefined;
  if (!body) return null;
  return (
    <svg
      className="dgi"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color || "currentColor"}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      // 재생기는 .film 안에 있어 svg 표시 속성이 all: revert로 지워진다: 인라인 스타일로 다시 준다
      style={{ fill: "none", stroke: color || "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...style }}
      dangerouslySetInnerHTML={{ __html: body }}
    />
  );
}
const iconFor = (i: string | undefined, text: string) => i || pickIcon(text);

/** 그림 위 글자 (HTML, 자리만 SVG 좌표로) */
function Lab({ x, y, w, children, j, cls, align = "center" }: { x: number; y: number; w: number; children: ReactNode; j: number; cls?: string; align?: "center" | "left" | "right" }) {
  const left = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
  return (
    <div className={"dglab svin " + (cls || "")} style={{ left, top: y, width: w, textAlign: align, ...dl(j) }}>
      {children}
    </div>
  );
}

function Cycle({ steps }: { steps: string[] }) {
  const n = steps.length;
  const W = 1000;
  const H = n <= 4 ? 640 : 720;
  const cx = W / 2;
  const cy = H / 2;
  const R = H / 2 - 110;
  const pts = steps.map((_, j) => {
    const a = -Math.PI / 2 + (j * 2 * Math.PI) / n;
    return [cx + R * 1.25 * Math.cos(a), cy + R * Math.sin(a)];
  });
  const arcs = steps.map((_, j) => {
    const a0 = -Math.PI / 2 + ((j + 0.22) * 2 * Math.PI) / n;
    const a1 = -Math.PI / 2 + ((j + 0.78) * 2 * Math.PI) / n;
    const p0 = [cx + R * 1.25 * Math.cos(a0), cy + R * Math.sin(a0)];
    const p1 = [cx + R * 1.25 * Math.cos(a1), cy + R * Math.sin(a1)];
    return `M${p0[0]},${p0[1]} A${R * 1.25},${R} 0 0 1 ${p1[0]},${p1[1]}`;
  });
  return (
    <div className="dg" style={{ height: H }}>
      <svg width={W} height={H} className="dgsvg">
        <defs>
          <marker id="dgah" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill={BLUE} />
          </marker>
        </defs>
        {arcs.map((d, j) => (
          <path key={j} d={d} className="dgdraw" pathLength={1} fill="none" stroke={BLUE} strokeWidth={6} markerEnd="url(#dgah)" style={dl(j + 0.6)} />
        ))}
        <circle cx={cx} cy={cy} r={46} fill="#EAF2FC" className="svin" style={dl(0)} />
      </svg>
      <div className="dgmid svin" style={{ left: cx - 40, top: cy - 40, ...dl(0) }}>
        <Icon name="refresh-cw" size={80} color={BLUE} />
      </div>
      {steps.map((st, j) => (
        <Lab key={j} x={pts[j][0]} y={pts[j][1] - 60} w={300} j={j} cls="dgnode">
          <span className="dgnum">{j + 1}</span>
          <Icon name={iconFor(undefined, st)} size={40} color={BLUE} />
          <b>{st}</b>
        </Lab>
      ))}
    </div>
  );
}

function Tree({ root, kids }: { root: string; kids: { t: string; sub: string[] }[] }) {
  const W = 1000;
  const n = kids.length;
  const col = W / n;
  const subMax = Math.max(0, ...kids.map((k) => k.sub.length));
  const H = 330 + subMax * 64;
  return (
    <div className="dg" style={{ height: H }}>
      <svg width={W} height={H} className="dgsvg">
        {kids.map((_, j) => {
          const x = col * j + col / 2;
          return <path key={j} d={`M${W / 2},120 C${W / 2},170 ${x},150 ${x},205`} className="dgdraw" pathLength={1} fill="none" stroke={GRAY} strokeWidth={4} style={dl(0.6 + j * 0.3)} />;
        })}
      </svg>
      <Lab x={W / 2} y={16} w={560} j={0} cls="dgroot">
        <Icon name={iconFor(undefined, root)} size={48} color="#fff" />
        <b>{root}</b>
      </Lab>
      {kids.map((k, j) => (
        <div key={j} className="dgcol" style={{ left: col * j + 8, width: col - 16, top: 210 }}>
          <div className="dgkid svin" style={dl(1 + j * 0.6)}>
            <Icon name={iconFor(undefined, k.t)} size={36} color={BLUE} />
            <b>{k.t}</b>
          </div>
          {k.sub.map((s, q) => (
            <div key={q} className="dgleaf svin" style={dl(1.4 + j * 0.6 + q * 0.25)}>
              {s}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function Matrix({ v }: { v: Extract<Viz, { k: "matrix" }> }) {
  return (
    <div className="dgmx">
      <div className="dgmxy">
        {v.yl ? <span className="dgaxis svin" style={dl(0)}>{v.yl} ↑</span> : null}
      </div>
      <div className="dgmxgrid">
        <span className="dgmxh svin" style={dl(0)} />
        <span className="dgmxh svin" style={dl(0)}>{v.x[0]}</span>
        <span className="dgmxh svin" style={dl(0)}>{v.x[1]}</span>
        {[0, 1].map((r) => (
          <FragmentRow key={r} y={v.y[r]} a={v.cells[r * 2]} b={v.cells[r * 2 + 1]} j={1 + r * 2} hot={r === 0} />
        ))}
      </div>
      {v.xl ? <p className="dgaxis x svin" style={dl(5)}>{v.xl} →</p> : null}
    </div>
  );
}
function FragmentRow({ y, a, b, j, hot }: { y: string; a: string; b: string; j: number; hot: boolean }) {
  return (
    <>
      <span className="dgmxv svin" style={dl(j)}>{y}</span>
      <span className={"dgmxc svin" + (hot ? " a" : "")} style={dl(j)}>{a}</span>
      <span className={"dgmxc svin" + (hot ? "" : " b")} style={dl(j + 1)}>{b}</span>
    </>
  );
}

function Venn({ v }: { v: Extract<Viz, { k: "venn" }> }) {
  const W = 1000;
  const H = 600;
  return (
    <div className="dg" style={{ height: H }}>
      <svg width={W} height={H} className="dgsvg">
        <circle cx={380} cy={350} r={230} fill={BLUE} fillOpacity={0.12} stroke={BLUE} strokeWidth={5} className="dgdraw" pathLength={1} style={dl(0)} />
        <circle cx={620} cy={350} r={230} fill={RED} fillOpacity={0.1} stroke={RED} strokeWidth={5} className="dgdraw" pathLength={1} style={dl(1)} />
      </svg>
      <Lab x={270} y={0} w={440} j={0} cls="dgvt a">{v.ta}</Lab>
      <Lab x={730} y={0} w={440} j={1} cls="dgvt b">{v.tb}</Lab>
      {v.a ? <Lab x={260} y={300} w={190} j={2} cls="dgvx">{v.a}</Lab> : null}
      <Lab x={500} y={300} w={200} j={3} cls="dgvx mid">{v.ab}</Lab>
      {v.b ? <Lab x={740} y={300} w={190} j={4} cls="dgvx">{v.b}</Lab> : null}
    </div>
  );
}

function Scale({ v }: { v: Extract<Viz, { k: "scale" }> }) {
  const W = 1000;
  const H = 600;
  const deg = v.tilt === "<" ? 8 : v.tilt === ">" ? -8 : 0;
  const pan = (x: number, side: { t: string; pts: string[] }, j: number, c: string) => (
    <div className="dgpanw" style={{ left: x - 190, top: 175, ["--dy" as string]: ((x - 500) * Math.tan((deg * Math.PI) / 180)).toFixed(1) + "px", ...dl(2.5) } as CSSProperties}>
      <div className="dgpan svin" style={dl(j)}>
        <b style={{ color: c }}>{side.t}</b>
        {side.pts.map((p, q) => (
          <span key={q} className="svin" style={dl(j + 0.4 + q * 0.3)}>
            {p}
          </span>
        ))}
      </div>
    </div>
  );
  return (
    <div className="dg" style={{ height: H, marginTop: 40 }}>
      <svg width={W} height={H} className="dgsvg">
        <path d={`M500,560 L500,120`} stroke={INK} strokeWidth={8} className="dgdraw" pathLength={1} style={dl(0)} />
        <path d={`M400,560 L600,560`} stroke={INK} strokeWidth={8} strokeLinecap="round" className="dgdraw" pathLength={1} style={dl(0)} />
        <circle cx={500} cy={112} r={16} fill={INK} className="svin" style={dl(0.3)} />
        <g className="dgbeam" style={{ ["--deg" as string]: deg + "deg", transformOrigin: "500px 120px", ...dl(2.5) } as CSSProperties}>
          <path d="M140,120 L860,120" stroke={INK} strokeWidth={10} strokeLinecap="round" />
          <path d="M210,120 L150,170 M210,120 L270,170 M790,120 L730,170 M790,120 L850,170" stroke={GRAY} strokeWidth={3} />
        </g>
      </svg>
      {pan(210, v.a, 0.6, BLUE)}
      {pan(790, v.b, 1.4, RED)}
      <div className="dgtilt svin" style={{ left: 440, top: 0, ...dl(3) }}>
        {v.tilt === "=" ? "=" : v.tilt}
      </div>
    </div>
  );
}

function Pyramid({ levels }: { levels: string[] }) {
  const W = 1000;
  const n = levels.length;
  const lh = 110;
  const H = n * lh + 20;
  return (
    <div className="dg" style={{ height: H }}>
      <svg width={W} height={H} className="dgsvg">
        {levels.map((_, j) => {
          const t = j / n;
          const b = (j + 1) / n;
          const y0 = j * lh + 10;
          const y1 = y0 + lh - 8;
          const w0 = 120 + 760 * t;
          const w1 = 120 + 760 * b;
          const op = 1 - j * (0.6 / n);
          return <path key={j} d={`M${500 - w0 / 2},${y0} L${500 + w0 / 2},${y0} L${500 + w1 / 2},${y1} L${500 - w1 / 2},${y1} Z`} fill={BLUE} fillOpacity={op} className="svin" style={dl(j)} />;
        })}
      </svg>
      {levels.map((l, j) => (
        <Lab key={j} x={500} y={j * lh + 10 + (lh - 8) / 2 - 24} w={620} j={j} cls={"dgpy" + (j < n / 2 ? " in" : "")}>
          {l}
        </Lab>
      ))}
    </div>
  );
}

function IconCards({ items }: { items: { i?: string; t: string; d: string }[] }) {
  const two = items.length === 4 || items.length >= 5;
  return (
    <div className={"dgcards" + (two ? " two" : "")}>
      {items.map((x, j) => (
        <div key={j} className="dgcard svin" style={dl(j)}>
          <span className="dgcardi">
            <Icon name={iconFor(x.i, x.t + " " + x.d) || "sparkles"} size={52} color={BLUE} />
          </span>
          <b>{x.t}</b>
          {x.d ? <span>{x.d}</span> : null}
        </div>
      ))}
    </div>
  );
}

function Curve({ v }: { v: Extract<Viz, { k: "curve" }> }) {
  const W = 1000;
  const H = 600;
  const X0 = 130;
  const Y0 = 500;
  const X1 = 930;
  const Y1 = 70;
  const L = (a: number, b: number) => [X0 + (X1 - X0) * a, Y0 - (Y0 - Y1) * b];
  const pathOf = (pts: number[][]) => "M" + pts.map((p) => L(p[0], p[1]).join(",")).join(" L");
  const smooth = (f: (t: number) => number) => pathOf(Array.from({ length: 41 }, (_, i) => [0.04 + (i / 40) * 0.92, f(i / 40)]));
  const shapes: Record<string, string[]> = {
    up: [smooth((t) => 0.1 + 0.75 * t)],
    down: [smooth((t) => 0.85 - 0.75 * t)],
    u: [smooth((t) => 0.15 + 2.6 * (t - 0.5) ** 2)],
    n: [smooth((t) => 0.8 - 2.6 * (t - 0.5) ** 2)],
    s: [smooth((t) => 0.1 + 0.75 / (1 + Math.exp(-12 * (t - 0.5))))],
    cross: [smooth((t) => 0.1 + 0.75 * t), smooth((t) => 0.85 - 0.75 * t)],
  };
  const ps = shapes[v.shape] || shapes.up;
  const end = (k: number) => {
    const t = k === 0 ? (v.shape === "down" ? 0.85 - 0.75 : v.shape === "u" ? 0.15 + 0.65 : v.shape === "n" ? 0.15 : 0.85) : 0.1;
    return L(0.96, t);
  };
  return (
    <div className="dg" style={{ height: H }}>
      <svg width={W} height={H} className="dgsvg">
        <defs>
          <marker id="dgax" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" fill={INK} />
          </marker>
        </defs>
        <path d={`M${X0},${Y0} L${X1 + 20},${Y0}`} stroke={INK} strokeWidth={4} markerEnd="url(#dgax)" className="dgdraw" pathLength={1} style={dl(0)} />
        <path d={`M${X0},${Y0} L${X0},${Y1 - 20}`} stroke={INK} strokeWidth={4} markerEnd="url(#dgax)" className="dgdraw" pathLength={1} style={dl(0)} />
        {ps.map((d, j) => (
          <path key={j} d={d} fill="none" stroke={j ? RED : BLUE} strokeWidth={8} strokeLinecap="round" className="dgdraw slow" pathLength={1} style={dl(1 + j * 1.2)} />
        ))}
      </svg>
      <Lab x={X1} y={Y0 + 14} w={360} j={0.5} align="right" cls="dgax">{v.x} →</Lab>
      <Lab x={X0 - 110} y={Y1 - 64} w={420} j={0.5} align="left" cls="dgax">↑ {v.y}</Lab>
      {v.a ? (
        <Lab x={end(0)[0] - 10} y={end(0)[1] - 66} w={300} j={2.2} align="right" cls="dgcl a">
          {v.a}
        </Lab>
      ) : null}
      {v.b && ps.length > 1 ? (
        <Lab x={end(1)[0] - 10} y={end(1)[1] + 14} w={300} j={3.4} align="right" cls="dgcl b">
          {v.b}
        </Lab>
      ) : null}
      {v.note ? (
        <Lab x={W / 2} y={H - 46} w={800} j={4} cls="dgnote">
          {v.note}
        </Lab>
      ) : null}
    </div>
  );
}

function Timeline({ items }: { items: { t: string; d: string }[] }) {
  return (
    <div className="dgtl">
      <i className="dgtlline dgdrawv" style={dl(0)} />
      {items.map((x, j) => (
        <div key={j} className="dgtlrow svin" style={dl(j + 0.3)}>
          <span className="dgtldot" />
          <b>{x.t}</b>
          {x.d ? <span>{x.d}</span> : null}
        </div>
      ))}
    </div>
  );
}

function Flow({ steps }: { steps: string[] }) {
  return (
    <div className="dgflow">
      {steps.map((st, j) => (
        <div key={j} className="dgstep svin" style={dl(j)}>
          <span className="dgnum">{j + 1}</span>
          <Icon name={pickIcon(st)} size={40} color={BLUE} />
          <b>{st}</b>
          {j < steps.length - 1 ? <i className="dgdown" style={dl(j + 0.5)} /> : null}
        </div>
      ))}
    </div>
  );
}

/** 표·맞대결·막대·식·비유는 SideView가 그리던 것 + 아이콘. 새 그림은 여기서 */
export function Diagram({ v, math, rich }: { v: Viz; math: (t: string, k: string | number) => ReactNode; rich: (t: string) => ReactNode }) {
  switch (v.k) {
    case "cycle":
      return <Cycle steps={v.steps} />;
    case "tree":
      return <Tree root={v.root} kids={v.kids} />;
    case "matrix":
      return <Matrix v={v} />;
    case "venn":
      return <Venn v={v} />;
    case "scale":
      return <Scale v={v} />;
    case "pyramid":
      return <Pyramid levels={v.levels} />;
    case "icons":
      return <IconCards items={v.items} />;
    case "curve":
      return <Curve v={v} />;
    case "timeline":
      return <Timeline items={v.items} />;
    case "flow":
      return <Flow steps={v.steps} />;
    case "table":
      return (
        <div className="svz">
          <table className={"svtab" + (v.head.length >= 5 ? " c5" : v.head.length === 4 ? " c4" : "")}>
            <thead>
              <tr className="svin" style={dl(0)}>
                {v.head.map((h, j) => (
                  <th key={j}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {v.rows.map((r, j) => (
                <tr key={j} className="svin" style={{ animationDelay: 0.25 + (j + 1) * Math.min(0.5, 3 / v.rows.length) + "s" }}>
                  {r.map((c, q) => (q === 0 ? <th key={q}>{c}</th> : <td key={q}>{c}</td>))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "vs":
      return (
        <div className="svz svvs">
          {[v.a, v.b].map((x, j) => (
            <div key={j} className={"svin svside " + (j ? "b" : "a")} style={dl(j * (1 + v.a.pts.length))}>
              <Icon name={pickIcon(x.t + " " + x.pts.join(" ")) || (j ? "circle-x" : "circle-check")} size={56} color={j ? RED : BLUE} />
              <b>{x.t}</b>
              <ul>
                {x.pts.map((t, q) => (
                  <li key={q} className="svin" style={dl(j * (1 + v.a.pts.length) + q + 1)}>
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <span className="svvsmark">VS</span>
        </div>
      );
    case "bars": {
      const max = Math.max(...v.items.map((x) => Math.abs(x.v))) || 1;
      return (
        <div className="svz svbars">
          {v.items.map((x, j) => (
            <div key={j} className="svbar">
              <span className="svbl">{x.l}</span>
              <span className="svbt">
                <i style={{ width: (Math.abs(x.v) / max) * 100 + "%", ...dl(j) }} />
              </span>
              <b className="svin" style={dl(j + 0.5)}>
                {x.v.toLocaleString("ko-KR")}
                {v.unit || ""}
              </b>
            </div>
          ))}
        </div>
      );
    }
    case "formula":
      return (
        <div className="svz svform">
          <p className="svin svexpr" style={dl(0)}>
            {math(v.expr, 0)}
          </p>
          {v.parts.map((x, j) => (
            <div key={j} className="svin svpart" style={dl(j + 1)}>
              <b>{math(x.sym, 0)}</b>
              <span>{x.mean}</span>
            </div>
          ))}
        </div>
      );
    case "analogy": {
      const ic = v.i || pickIcon(v.text);
      return (
        <div className="svz svana">
          <span className="svin svicon" style={dl(0)}>
            <Icon name={ic || "lightbulb"} size={120} color={BLUE} />
          </span>
          <p className="svin" style={dl(1)}>
            {rich(v.text)}
          </p>
        </div>
      );
    }
  }
}
