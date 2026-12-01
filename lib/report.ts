"use client";
// "내용이 이상해요" 신고 (12/1 기획, 레드팀 1번: AI가 틀린 내용을 지어냄 대응).
// 이 기기 브라우저에 신고 목록을 남기고, 같은 내용을 서버 로그(/api/report)로 보낸다.
// 보내는 것은 덱·편 제목, 개념 이름, 쪽, 이유, 시각뿐이다. 원문이나 개인 정보는 보내지 않는다.

export const REPORT_REASONS = [
  { v: "wrong", label: "사실이 틀려요" },
  { v: "notInSource", label: "원문에 없어요" },
  { v: "unclear", label: "이해가 안 돼요" },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]["v"];

export interface Report {
  /** 카드(편)를 가리키는 키: 덱 id + 카드 id, 또는 시리즈 id + 편 번호 */
  key: string;
  app: "film" | "classic";
  deck: string;
  term: string;
  pages?: string;
  reason: ReportReason;
  at: number;
  sample?: boolean;
}

const KEY = "studytok.reports.v1";
const listeners = new Set<() => void>();

export function loadReports(): Report[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) || "[]") as unknown;
    return Array.isArray(v) ? (v as Report[]).filter((r) => r && typeof r.key === "string") : [];
  } catch {
    return [];
  }
}

/** 이 카드(편)에 남은 마지막 신고 (없으면 null) */
export function reportOf(key: string): Report | null {
  const all = loadReports().filter((r) => r.key === key);
  return all.length ? all[all.length - 1] : null;
}

export const reasonLabel = (r: ReportReason): string => REPORT_REASONS.find((x) => x.v === r)?.label ?? r;

/** 신고를 남긴다: 브라우저에 저장하고 서버 로그로 보낸다 (보내기가 실패해도 브라우저 기록은 남는다) */
export function sendReport(r: Omit<Report, "at">): Report {
  const rep: Report = { ...r, at: Date.now() };
  const all = loadReports();
  all.push(rep);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(all.slice(-200)));
  } catch {
    /* 저장이 막혔다: 서버 로그만 남는다 */
  }
  listeners.forEach((fn) => fn());
  try {
    void fetch("/api/report", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ app: rep.app, deck: rep.deck, term: rep.term, pages: rep.pages, reason: rep.reason, at: rep.at, sample: !!rep.sample }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* 오프라인 */
  }
  return rep;
}

export function onReports(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
