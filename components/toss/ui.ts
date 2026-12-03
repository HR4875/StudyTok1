// design-final §8.1 switch: the grey-ramp UI is on under the /toss route (FilmApp ui="toss") or with ?ui=toss in the address,
// which this device remembers (localStorage "film.ui"; ?ui=base forgets it). Storage can throw (private window), so every access is guarded.
// The flag is module state set by FilmApp before its children render, so any screen can read it with tossOn().
import { forceSkin } from "@/lib/film/skins";

const KEY = "film.ui";
let on = false;

/** Is the grey-ramp UI on for this page? (false until FilmApp decides, and always false on the server) */
export const tossOn = (): boolean => on;

export function setTossUI(v: boolean): void {
  on = v;
  // §8.1: under data-ui=toss the "toss" film skin is forced for every short and still
  forceSkin(v ? "toss" : "");
}

/** ?ui=toss in the address, or remembered from an earlier visit */
export function tossFromUrl(): boolean {
  if (typeof window === "undefined") return false;
  let q: string | null = null;
  try {
    q = new URLSearchParams(window.location.search).get("ui");
  } catch {
    q = null;
  }
  try {
    if (q === "toss") window.localStorage.setItem(KEY, "toss");
    else if (q === "base" || q === "default") window.localStorage.removeItem(KEY);
  } catch {
    // storage blocked: the address still counts for this page
  }
  if (q === "toss") return true;
  if (q === "base" || q === "default") return false;
  try {
    return window.localStorage.getItem(KEY) === "toss";
  } catch {
    return false;
  }
}
