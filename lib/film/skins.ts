// A skin is a design that the same scene script can wear: colours, corner shape, background and sound.
// Scripts name colours by role ("blue" is the skin's main colour, "yellow" its highlighter), so one script plays in every skin.

export interface Skin {
  id: string; name: string; dark: boolean;
  bg: string; card: string; ink: string; sub: string; grey: string; line: string;
  primary: string; soft: string; accent: string; good: string; bad: string; white: string;
  font: string; radius: number; stroke: number; deco: "none" | "dots" | "grid" | "glow";
  /** How a plain bar is drawn: "pillar" (Design F's 3D pillars, the default) or "flat" (2D bars). See barsFor. */
  bars: "flat" | "pillar";
  audio: { bpm: number; root: number; mode: "major" | "minor" | "dorian" | "lydian"; lead: string; drums: "full" | "soft" | "none" };
}

const FONT = "'Wanted Sans Variable', 'Wanted Sans', Pretendard, -apple-system, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
/** The grey-ramp skin sets everything, numbers too, in Pretendard (design-final §8.1). */
const FONT_PRETENDARD = "'Pretendard Variable', Pretendard, -apple-system, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";

// No inherited keys: a skin id comes from saved settings or from a script, and "constructor" must not find a member of Object.
export const SKINS: Record<string, Skin> = Object.assign(Object.create(null) as Record<string, Skin>, {
  // Design F: warm paper, near-black ink, one blue, a yellow marker
  paper: {
    id: "paper", name: "페이퍼", dark: false, bg: "#F4F3EF", card: "#FFFFFF", ink: "#232325", sub: "#55555B", grey: "#B9B8B2", line: "#DEDCD5",
    primary: "#0A5FC2", soft: "#C9E2FF", accent: "#FFD43B", good: "#1286F0", bad: "#F2241B", white: "#FFFFFF", // only the seven colours of Design F: "good" is its bright blue, "bad" its red
    font: FONT, radius: 28, stroke: 8, deco: "none", bars: "pillar", audio: { bpm: 100, root: 62, mode: "major", lead: "mallet", drums: "soft" },
  },
  // Design B: ink and paper, one colour (green, meaning "what counts"); no marker yellow, no red, cool light paper
  ink: {
    id: "ink", name: "잉크", dark: false, bg: "#EEF0F3", card: "#FFFFFF", ink: "#111318", sub: "#4A4F5A", grey: "#B8BDC6", line: "#DADDE3",
    primary: "#1DB86F", soft: "#D3F3E2", accent: "#BDEFD4", good: "#1DB86F", bad: "#111318", white: "#FFFFFF",
    font: FONT, radius: 14, stroke: 7, deco: "none", bars: "pillar", audio: { bpm: 120, root: 62, mode: "major", lead: "sine", drums: "soft" },
  },
  // Design D: white paper with a dot grid
  note: {
    id: "note", name: "노트", dark: false, bg: "#FFFFFF", card: "#F5F7FA", ink: "#16171A", sub: "#5A5F69", grey: "#C3C7CF", line: "#E4E7EC",
    primary: "#3D5AFE", soft: "#DDE3FF", accent: "#FFE14D", good: "#12A46B", bad: "#F0443F", white: "#FFFFFF",
    font: FONT, radius: 18, stroke: 7, deco: "dots", bars: "pillar", audio: { bpm: 104, root: 60, mode: "lydian", lead: "bell", drums: "soft" },
  },
  // Design C: a dark stage with lit objects
  night: {
    id: "night", name: "나이트", dark: true, bg: "#0F1117", card: "#1B1F2A", ink: "#F3F4F6", sub: "#A7ADBA", grey: "#596072", line: "#2B303D",
    primary: "#5EA2FF", soft: "#1D3156", accent: "#FFD43B", good: "#3DD68C", bad: "#FF6B6B", white: "#FFFFFF",
    font: FONT, radius: 30, stroke: 8, deco: "glow", bars: "pillar", audio: { bpm: 96, root: 57, mode: "dorian", lead: "pluck", drums: "soft" },
  },
  // Design R: a blueprint drawn with a white pen
  blueprint: {
    id: "blueprint", name: "블루프린트", dark: true, bg: "#123F92", card: "#1A4DA8", ink: "#F5F9FF", sub: "#B9D0F5", grey: "#6F93D6", line: "#2A5BB8",
    primary: "#9FD3FF", soft: "#1F58BE", accent: "#FFD43B", good: "#7CF0B5", bad: "#FF8E8E", white: "#FFFFFF",
    font: FONT, radius: 10, stroke: 7, deco: "grid", bars: "pillar", audio: { bpm: 98, root: 64, mode: "lydian", lead: "sine", drums: "none" },
  },
  // Design A: speech bubbles and cards, bright and loud
  pop: {
    id: "pop", name: "팝", dark: false, bg: "#FFF6EC", card: "#FFFFFF", ink: "#1E1B22", sub: "#5B5560", grey: "#C9C0C4", line: "#EADFD6",
    primary: "#E3256B", soft: "#FFD3E2", accent: "#FFD43B", good: "#0FA36B", bad: "#E5484D", white: "#FFFFFF",
    font: FONT, radius: 40, stroke: 9, deco: "none", bars: "pillar", audio: { bpm: 112, root: 65, mode: "major", lead: "pluck", drums: "full" },
  },
  // v2 (design-final §1.9, §8.2): white, the grey ramp (50 #F9FAFB … 900 #191F28), one blue #0A5FC4 (the app's answer blue), red only for a loss, Pretendard, flat bars.
  // Forced under data-ui=toss; hidden from the pickers (not in SKIN_LIST), so v1 screens offer the same six designs as before.
  toss: {
    id: "toss", name: "그레이", dark: false, bg: "#FFFFFF", card: "#F2F4F6", ink: "#191F28", sub: "#4E5968", grey: "#B0B8C1", line: "#E5E8EB",
    primary: "#0A5FC4", soft: "#E8F3FF", accent: "#C9E2FF", good: "#0A5FC4", bad: "#F04452", white: "#FFFFFF",
    font: FONT_PRETENDARD, radius: 8, stroke: 6, deco: "none", bars: "flat", audio: { bpm: 104, root: 62, mode: "major", lead: "sine", drums: "soft" },
  },
});

/** Skins that exist (a script or the toss route may name them) but are not offered in the design pickers. */
const HIDDEN = new Set(["toss"]);

/** design-final §8.1: under data-ui=toss every short wears the grey-ramp skin. Set by FilmApp; "" (the default) forces nothing. */
let forced = "";
export const forceSkin = (id: string): void => {
  forced = id && SKINS[id] ? id : "";
};
export const forcedSkin = (): string => forced;

export const skinOf = (id?: string): Skin => SKINS[String(id || "paper")] || SKINS.paper;
export const SKIN_LIST = Object.values(SKINS).filter((s) => !HIDDEN.has(s.id)).map((s) => ({ id: s.id, name: s.name }));
/** A skin id that exists, or undefined (LOOK/ACCENT come from the model, so they are checked before use). */
export const validSkin = (id?: string | null): string | undefined => {
  const k = String(id ?? "").trim().toLowerCase();
  return k && SKINS[k] ? k : undefined;
};
/**
 * How to draw plain bars in one short (design-final §1.6): flat for a FILM_V2 generated short (a script with pic=),
 * otherwise the skin's own way, which is "pillar" for every skin but the grey-ramp one. Built library series pass v2Short false.
 */
export const barsFor = (skin: string | undefined, v2Short: boolean): "flat" | "pillar" => (v2Short ? "flat" : skinOf(skin).bars);
