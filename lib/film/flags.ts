// Feature switch for the 1201B upgrade (design-final §7): every v2 path is behind FILM_V2.
// On:  NEXT_PUBLIC_FILM_V2=1 at build time, or in the browser ?v=2 in the address (remembered in localStorage "film.v2"),
//      or localStorage "film.v2" === "1".  ?v=1 turns the remembered switch off again.
// Safe to import on the server (no window there: only the env counts) and in the browser.

const KEY = "film.v2";

/** The build-time switch. Next inlines NEXT_PUBLIC_* only when written out literally like this. */
const ENV_V2 = process.env.NEXT_PUBLIC_FILM_V2 === "1";

/** Read the switch now. In the browser this also remembers ?v=2 (and forgets it on ?v=1). */
export function filmV2(): boolean {
  if (ENV_V2) return true;
  if (typeof window === "undefined") return false;
  let url: string | null = null;
  try {
    url = new URLSearchParams(window.location.search).get("v");
  } catch {
    url = null;
  }
  try {
    if (url === "2") window.localStorage.setItem(KEY, "1");
    else if (url === "1") window.localStorage.removeItem(KEY);
  } catch {
    // storage blocked (private window): the address still counts for this page
  }
  if (url === "2") return true;
  if (url === "1") return false;
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

/** The switch as read when this module loaded. On the server it is the env only.
 *  A client component that renders differently with v2 should read filmV2() in an effect (or after mount),
 *  because the server render cannot see ?v=2 or localStorage and React would report a hydration mismatch. */
export const FILM_V2: boolean = filmV2();

/** Server routes: v2 is on only through the env (a request cannot switch it). */
export const FILM_V2_SERVER: boolean = ENV_V2;
