"use client";
// 아이폰은 무음 스위치가 켜져 있으면 웹 오디오(AudioContext)를 꺼 버린다.
// 소리 없는 <audio>가 "재생 중"인 동안에는 페이지 전체가 '미디어 재생'으로 취급되어 무음 모드에서도 소리가 난다.
// 그래서 한 번 틀고 끝내지 않고, 소리를 켜 둔 동안 계속 반복 재생해 둔다. (사파리 17+는 audioSession도 같이 바꾼다)
// 반드시 사용자가 누른 동작 안에서 처음 부른다.

let el: HTMLAudioElement | null = null;

function silentWav(): string {
  const n = 8000; // 8kHz, 1초
  const b = new Uint8Array(44 + n);
  const v = new DataView(b.buffer);
  const w = (o: number, t: string) => {
    for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i);
  };
  w(0, "RIFF");
  v.setUint32(4, 36 + n, true);
  w(8, "WAVE");
  w(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true);
  v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  w(36, "data");
  v.setUint32(40, n, true);
  b.fill(128, 44);
  return URL.createObjectURL(new Blob([b], { type: "audio/wav" }));
}

/** 소리를 켤 때 (누른 동작 안에서) */
export function holdPlayback(): void {
  try {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = "playback";
  } catch {}
  try {
    if (!el) {
      el = document.createElement("audio");
      el.setAttribute("playsinline", "");
      el.setAttribute("webkit-playsinline", "");
      el.setAttribute("x-webkit-airplay", "deny");
      el.loop = true;
      el.preload = "auto";
      el.src = silentWav();
    }
    if (el.paused) el.play().catch(() => {});
  } catch {}
}

/** 소리를 끌 때: 잠금 화면에 재생 표시가 남지 않게 멈춘다 */
export function releasePlayback(): void {
  try {
    el?.pause();
  } catch {}
}
