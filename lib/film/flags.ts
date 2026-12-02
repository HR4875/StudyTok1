// Feature switch for the 1201B upgrade (design-final §7): every v2 path is behind FILM_V2.
// On:  env FILM_V2=1 (next.config.mjs passes it to the browser as NEXT_PUBLIC_FILM_V2; NEXT_PUBLIC_FILM_V2=1 also works),
//      or in the browser ?v=2 in the address (remembered in localStorage "film.v" = "2"; the older key "film.v2" = "1" still counts).
//      ?v=1 turns the remembered switch off again.
// Off for everyone: env FILM_V2=0. Then ?v=2 does nothing and the v2 routes (/api/film/inventory, /map, /short2) answer 404.
// Without FILM_V2 set at all the routes stay open, because ?v=2 must work on a deployment where the env is not set (§0).
// Safe to import on the server (no window there: only the env counts) and in the browser.

const KEY = "film.v";
const OLD_KEY = "film.v2";

/** The build-time switch. Next inlines NEXT_PUBLIC_* only when written out literally like this. */
const PUBLIC_ENV = process.env.NEXT_PUBLIC_FILM_V2;
/** The server env (not inlined into the browser bundle; undefined there). */
const SERVER_ENV = typeof process !== "undefined" && process.env ? process.env.FILM_V2 : undefined;
const ENV_V2 = PUBLIC_ENV === "1" || SERVER_ENV === "1";
/** FILM_V2=0: v2 is off for everyone, ?v=2 included */
const ENV_OFF = PUBLIC_ENV === "0" || SERVER_ENV === "0";

/** Read the switch now. In the browser this also remembers ?v=2 (and forgets it on ?v=1). */
export function filmV2(): boolean {
  if (ENV_OFF) return false;
  if (ENV_V2) return true;
  if (typeof window === "undefined") return false;
  let url: string | null = null;
  try {
    url = new URLSearchParams(window.location.search).get("v");
  } catch {
    url = null;
  }
  try {
    if (url === "2") window.localStorage.setItem(KEY, "2");
    else if (url === "1") {
      window.localStorage.removeItem(KEY);
      window.localStorage.removeItem(OLD_KEY);
    }
  } catch {
    // storage blocked (private window): the address still counts for this page
  }
  if (url === "2") return true;
  if (url === "1") return false;
  try {
    return window.localStorage.getItem(KEY) === "2" || window.localStorage.getItem(OLD_KEY) === "1";
  } catch {
    return false;
  }
}

/** The switch as read when this module loaded. On the server it is the env only.
 *  A client component that renders differently with v2 should read filmV2() in an effect (or after mount),
 *  because the server render cannot see ?v=2 or localStorage and React would report a hydration mismatch. */
export const FILM_V2: boolean = filmV2();

/** Server routes: v2 is on for every request only through the env (a request cannot switch it). */
export const FILM_V2_SERVER: boolean = ENV_V2 && !ENV_OFF;

/** Server routes: FILM_V2=0 closes the v2 routes (the kill switch). Read per request so a test can set the env. */
export const v2RoutesOff = (): boolean => process.env.FILM_V2 === "0" || process.env.NEXT_PUBLIC_FILM_V2 === "0";

// 원본 PDF 모션그래픽 (1202_C): PDF 쪽 그림을 띄우고 공식을 잘라 들어 올려 푸는 방식으로 편을 만든다 (lib/film/pdfm.ts).
// 기본으로 켜져 있다. 끄기: env NEXT_PUBLIC_FILM_PDFM=0, 또는 주소에 ?pdfm=0 (이 기기에 기억한다, ?pdfm=1 로 다시 켠다).
const PDFM_KEY = "film.pdfm";
const PDFM_ENV = process.env.NEXT_PUBLIC_FILM_PDFM;
export function filmPdfm(): boolean {
  if (PDFM_ENV === "0") return false;
  if (PDFM_ENV === "1") return true;
  if (typeof window === "undefined") return false;
  let url: string | null = null;
  try {
    url = new URLSearchParams(window.location.search).get("pdfm");
  } catch {
    url = null;
  }
  try {
    if (url === "1") window.localStorage.setItem(PDFM_KEY, "1");
    else if (url === "0") window.localStorage.setItem(PDFM_KEY, "0");
  } catch {
    // 저장이 막힌 창: 주소만 센다
  }
  if (url === "1") return true;
  if (url === "0") return false;
  // 1202 결정: PDF는 원본 PDF 모션그래픽이 기본이다. ?pdfm=0 을 기억한 기기만 예전 방식(v2)으로 만든다
  try {
    return window.localStorage.getItem(PDFM_KEY) !== "0";
  } catch {
    return true;
  }
}
