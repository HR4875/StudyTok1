// IP당 하루 AI 호출 횟수 제한 (메모리 기반, 최선 노력).
// 서버 인스턴스마다 따로 세므로 완벽하지 않다. 정확한 제한이 필요해지면 DB(예: Supabase)로 옮긴다.
// 학교 와이파이처럼 여러 명이 IP 하나를 같이 쓰는 경우가 많아 넉넉하게 잡는다. (카드 1장 = 1회)
const buckets = new Map<string, { day: string; count: number }>();

/** spare(0~1): 하루 한도의 마지막 이만큼은 쓰지 않고 남긴다 (사람이 누르지 않은 요청이 직접 누른 요청의 몫을 쓰지 않게) */
export function checkRateLimit(ip: string, weight = 1, spare = 0): { ok: boolean; remaining: number; limit: number } {
  const limit = Number(process.env.DAILY_LIMIT ?? 150);
  const day = new Date().toISOString().slice(0, 10);
  let b = buckets.get(ip);
  if (!b || b.day !== day) {
    b = { day, count: 0 };
    buckets.set(ip, b);
    if (buckets.size > 5000) buckets.clear();
  }
  if (b.count + weight > limit - Math.ceil(limit * spare)) return { ok: false, remaining: Math.max(0, limit - b.count), limit };
  b.count += weight;
  return { ok: true, remaining: limit - b.count, limit };
}

/** v2 모션 쇼츠 호출의 무게 (design-final §5.2): 목록 한 묶음 0.25, 지도 2 (생각을 켠 긴 한 번), 한 편 1, 그 편의 수리 0.5 */
export const FILM_WEIGHTS = { inventory: 0.25, map: 2, short: 1, patch: 0.5 } as const;

/** 이미 끝난 호출의 몫을 나중에 센다 (막지 않는다). 예: 한 편을 쓰고 나서 수리를 한 번 더 했을 때 */
export function chargeRateLimit(ip: string, weight: number): void {
  const day = new Date().toISOString().slice(0, 10);
  const b = buckets.get(ip);
  if (b && b.day === day) b.count += weight;
}
