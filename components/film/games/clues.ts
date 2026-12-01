// 개념 러너의 문제(관문) 만들기 (design-final §4.2 "Content").
// 지도가 오기 전에는 고른 쪽의 글에서 직접 찾는다: 제목 줄과 "X = …" 꼴. 지도가 오면 progress.terms(목록의 ITEM, 지도의 편 이름)를 더 쓴다.
// 틀린 쪽 거품은 바른 답을 살짝 비튼 "헷갈리는 짝"(Q/2 ↔ Q)이거나, 같은 자료의 다른 개념이다. 틀려도 벌은 없다.
import type { SourcePage } from "@/lib/film/plan";

export interface Gate {
  /** 미리 띄우는 말 ("평균 재고 = ?") */
  clue: string;
  /** 바른 거품 */
  right: string;
  /** 헷갈리는 짝. 없으면 바른 거품 하나만 나온다 (줍기만 하면 된다) */
  wrong: string;
  /** 같은 관문을 두 번 연달아 내지 않으려고 */
  key: string;
}

const MAX_SIDE = 16;
const clean = (s: string): string =>
  s
    .replace(/\s+/g, " ")
    .replace(/^\s*[\-–•·*▶▷■□○●◆◇①-⑳]+\s*/, "")
    .replace(/^\s*\d{1,2}[.)]\s+/, "")
    .replace(/[\s,.;:。、]+$/, "")
    .trim();
const fits = (s: string): boolean => s.length >= 1 && s.length <= MAX_SIDE;
const hasWord = (s: string): boolean => /[A-Za-z가-힣]/.test(s);
const onlyNum = (s: string): boolean => /^[\d\s,.%$₩원개+\-×*/()]+$/.test(s);

/** 바른 답을 살짝 비튼 헷갈리는 짝 (학생이 흔히 틀리는 꼴). 못 만들면 "" */
export function twinOf(rhs: string, salt = 0): string {
  const tries: ((s: string) => string)[] = [
    (s) => s.replace(/\s*\/\s*2(?![\d.])/, ""), // Q/2 → Q
    (s) => s.replace(/(^|[(√])\s*2\s*[·*×]?\s*(?=[A-Za-z가-힣(])/, "$1"), // √(2DS/H) → √(DS/H)
    (s) => s.replace(/^√\s*\((.+)\)$/, "$1").replace(/^sqrt\((.+)\)$/i, "$1"), // √(x) → x
    (s) => {
      const m = /^([^/()+\-]+?)\s*\/\s*([^/()+\-]+)$/.exec(s);
      return m ? `${m[2].trim()}/${m[1].trim()}` : s; // a/b → b/a
    },
    (s) => (s.includes("+") ? s.replace("+", "−") : s.includes("−") ? s.replace("−", "+") : s.replace(/(\S)\s*-\s*(\S)/, "$1 + $2")),
    (s) => (s.includes("×") ? s.replace("×", "÷") : s.replace(/(\S)\s*\*\s*(\S)/, "$1/$2")),
  ];
  const n = tries.length;
  for (let i = 0; i < n; i++) {
    const out = clean(tries[(i + salt) % n](rhs).replace(/\(([A-Za-z가-힣0-9*]{1,3})\)/g, "$1"));
    if (out && out !== rhs && out.replace(/\s/g, "") !== rhs.replace(/\s/g, "") && fits(out)) return out;
  }
  return "";
}

interface Pair {
  lhs: string;
  rhs: string;
}

/** 글 줄에서 "X = …" 꼴을 찾는다 */
export function formulaPairs(text: string): Pair[] {
  const out: Pair[] = [];
  for (const raw of text.split(/\n|(?<=[.。])\s+/)) {
    const line = raw.trim();
    const m = /^(.{1,24}?)\s*[=＝]\s*([^=＝]{1,40})$/.exec(line);
    if (!m) continue;
    const lhs = clean(m[1]);
    const rhs = clean(m[2]);
    if (!fits(lhs) || !fits(rhs) || !hasWord(lhs) || lhs === rhs) continue;
    // 예제의 숫자 답(= 980개)은 좋은 관문이 아니다: 식이나 말로 된 것만
    if (onlyNum(rhs)) continue;
    out.push({ lhs, rhs });
  }
  return out;
}

/** "용어: 설명", "용어란 …이다" 꼴에서 설명을 찾는다 (용어는 progress.terms에서) */
export function defOf(term: string, text: string): string {
  const esc = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`${esc}\\s*(?:[:：]|이란|란|은|는)\\s+([^\\n:：]{4,60})`);
  const m = re.exec(text);
  if (!m) return "";
  let d = m[1].split(/(?<=다)[.\s]|[.。]/)[0].trim();
  if (d.includes(term)) return "";
  if (d.length > 22) d = d.slice(0, 21).trimEnd() + "…";
  return d.length >= 4 ? d : "";
}

/** 제목 줄 (짧고, 끝에 마침표가 없고, 문장 같지 않은 줄) */
export function headingsOf(pages: SourcePage[]): string[] {
  const out: string[] = [];
  for (const p of pages) {
    const first = p.text.split("\n").map(clean).find((l) => l.length >= 2);
    if (first && fits(first) && hasWord(first) && !/[.?!다요]$/.test(first) && !onlyNum(first)) out.push(first);
  }
  return out;
}

const uniq = <T>(xs: T[], key: (x: T) => string): T[] => {
  const seen = new Set<string>();
  return xs.filter((x) => {
    const k = key(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

/** 비슷한 개념을 헷갈리는 짝으로 고른다: 글자를 많이 같이 쓰는 다른 개념 */
function nearest(term: string, pool: string[]): string {
  let best = "";
  let score = -1;
  const chars = new Set(term);
  for (const t of pool) {
    if (t === term || t.includes(term) || term.includes(t)) continue;
    let s = 0;
    for (const c of t) if (chars.has(c) && c !== " ") s++;
    s -= Math.abs(t.length - term.length) * 0.3;
    if (s > score) {
      score = s;
      best = t;
    }
  }
  return best;
}

/**
 * 관문 모음. pages는 고른 쪽의 글(없으면 빈 배열), terms는 progress.terms.
 * 식 관문을 먼저, 그 다음 설명→용어 관문, 마지막으로 줍기만 하는 개념 거품.
 */
export function buildGates(pages: SourcePage[], terms: string[]): Gate[] {
  const text = pages.map((p) => p.text).join("\n");
  const formulas = uniq(formulaPairs(text), (p) => p.lhs).slice(0, 40);
  const gates: Gate[] = [];
  formulas.forEach((f) => {
    let wrong = twinOf(f.rhs);
    if (!wrong) {
      const other = formulas.find((g) => g.lhs !== f.lhs && g.rhs !== f.rhs);
      wrong = other ? other.rhs : "";
    }
    gates.push({ clue: `${f.lhs} = ?`, right: f.rhs, wrong, key: "f:" + f.lhs });
  });
  const names = uniq(
    [...terms, ...headingsOf(pages)].map(clean).filter((t) => fits(t) && hasWord(t)),
    (t) => t,
  );
  for (const t of names) {
    const d = text ? defOf(t, text) : "";
    if (!d) continue;
    const wrong = nearest(t, names);
    gates.push({ clue: `이런 뜻의 개념은? “${d}”`, right: t, wrong, key: "d:" + t });
  }
  const used = new Set(gates.map((g) => g.right));
  for (const t of names) if (!used.has(t)) gates.push({ clue: `찾은 개념 “${t}” 주워요`, right: t, wrong: "", key: "t:" + t });
  return gates;
}

/** 돌아가며 하나씩 꺼낸다: 식·설명 관문이 있으면 그것 위주로, 같은 것은 모두 한 번씩 낸 뒤에 다시 */
export class GateDeck {
  private gates: Gate[] = [];
  private used = new Set<string>();
  private last = "";

  set(gates: Gate[]): void {
    this.gates = gates;
  }

  get size(): number {
    return this.gates.length;
  }

  next(): Gate | null {
    if (!this.gates.length) return null;
    const real = this.gates.filter((g) => g.wrong);
    // 진짜 문제가 있으면 4번 중 3번은 문제, 1번은 줍기
    const pickReal = real.length > 0 && (Math.random() < 0.75 || real.length === this.gates.length);
    const from = pickReal ? real : this.gates.filter((g) => !g.wrong);
    const pool = from.length ? from : this.gates;
    let fresh = pool.filter((g) => !this.used.has(g.key) && g.key !== this.last);
    if (!fresh.length) {
      for (const g of pool) this.used.delete(g.key);
      fresh = pool.filter((g) => g.key !== this.last);
      if (!fresh.length) fresh = pool;
    }
    const g = fresh[Math.floor(Math.random() * fresh.length)];
    this.used.add(g.key);
    this.last = g.key;
    return g;
  }
}
