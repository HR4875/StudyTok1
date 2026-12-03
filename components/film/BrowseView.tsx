"use client";
// PDF 없이 먼저 보기 (#ex): 바로 볼 수 있는 내장 시리즈. 영상 디자인 A–F 갤러리는 시연 모드(?demo=1)에서만 아래에 보인다.
import { useEffect, useRef, useState } from "react";
import { isDemo } from "@/lib/demo";
import { HOST } from "@/lib/film/host";
import { listSeries, madeKs, totalOf, useFilmStore } from "@/lib/film/store";
import { Icon } from "./icons";
import { Section, SubTop, trackLabel } from "./parts";
import Still from "./Still";

const DESIGNS: { id: string; name: string; what: string }[] = [
  { id: "a", name: "디자인 A", what: "어두운 무대에 빛나는 입체 물체" },
  { id: "b", name: "디자인 B", what: "잉크와 종이, 색 하나" },
  { id: "c", name: "디자인 C", what: "3D 조작형 콘솔과 유리 통" },
  { id: "d", name: "디자인 D", what: "점과 칸, 칸 하나가 단위 하나" },
  { id: "e", name: "디자인 E", what: "아이소메트릭 설명도" },
  { id: "f", name: "디자인 F", what: "포지셔닝 맵, 중간에 입체로" },
];

/** 소리 없이 계속 도는 예시 영상. 화면에 보일 때만 돌고, 재생기가 열려 있으면 멈춘다 */
export function Loop({ id, src, paused }: { id?: string; src?: string; paused: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v || typeof IntersectionObserver === "undefined") return setSeen(true);
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.2 });
    io.observe(v);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (paused || !seen) v.pause();
    else void v.play().catch(() => {});
  }, [paused, seen]);
  return <video ref={ref} className="st" src={src || HOST.designVideos + id + ".mp4"} muted loop playsInline preload="metadata" aria-hidden="true" />;
}

export default function BrowseView({ paused }: { paused: boolean }) {
  useFilmStore();
  const [big, setBig] = useState<string | null>(null);
  const built = listSeries("built");
  const demo = isDemo();
  const d = demo ? DESIGNS.find((x) => x.id === big) : undefined;
  return (
    <div className="browse">
      <SubTop />
      <header className="shead">
        <h1>PDF 없이 먼저 보기</h1>
        <p className="sub">PDF를 올리지 않아도 바로 볼 수 있는 예시 시리즈예요.</p>
      </header>
      <Section title="바로 볼 수 있는 시리즈">
        <div className="cards">
          {/* 1202: 원본 PDF 모션그래픽 예시 (AI 없이 바로) */}
          <a className="scard" href="#m-ex">
            <span className="tab">NEW : 원본 PDF 풀이</span>
            <div>
              <h3>EOQ: 한 번에 몇 개씩 주문할까?</h3>
              <div className="meta">공급사슬관리 9강 p.17~19 · 1분 내외 · 퀴즈 1개</div>
            </div>
            <div className="poster">
              <img src="/pdfm/eoq9-poster.jpg" alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
            </div>
          </a>
          {built.map((s) => {
            const have = madeKs(s);
            return (
              <a key={s.id} className="scard" href={"#s-" + s.id}>
                <span className="tab">{trackLabel(s)}</span>
                <div>
                  <h3>{s.title}</h3>
                  <div className="meta">{`쇼츠 ${totalOf(s)}편 · 볼 수 있음 ${have.length}편`}</div>
                </div>
                <div className="poster">{have.length ? <Still sid={s.id} k={have[0]} /> : null}</div>
              </a>
            );
          })}
        </div>
      </Section>
      {/* 디자인 갤러리는 팀 내부용: 시연 모드(?demo=1)에서만 보인다 (12/1 기획) */}
      {demo ? (
        <Section title="영상 디자인 A–F" hint="누르면 크게 봐요">
          <div className="dgrid">
            {DESIGNS.map((x) => (
              <button key={x.id} type="button" className="dcard" onClick={() => setBig(x.id)}>
                <span className="phone">
                  <span className="in">
                    <Loop id={x.id} paused={paused || !!big} />
                  </span>
                </span>
                <b>{x.name}</b>
                <span>{x.what}</span>
              </button>
            ))}
          </div>
        </Section>
      ) : null}
      {d ? (
        <div className="dview" role="dialog" aria-modal="true" aria-label={d.name}>
          <div className="scrim" onClick={() => setBig(null)} />
          <div className="dbox">
            <div className="phone">
              <span className="in">
                <Loop id={d.id} paused={paused} />
              </span>
            </div>
            <p>
              <b>{d.name}</b> · {d.what}
            </p>
            <button type="button" className="ib dclose" aria-label="닫기" onClick={() => setBig(null)}>
              <Icon name="close" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
