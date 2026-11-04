/** Design tokens shared by the apps. The web mirrors these as CSS variables in styles.css. */

export type Scheme = "light" | "dark";

/** Brights: fixed in both themes, always paired with `onBright` or `onDeep` text. */
export const brights = {
  orange: "#ff6a13",
  yellow: "#ffd23f",
  blue: "#3b5bff",
  pink: "#ff8fcf",
  green: "#2fd683",
  red: "#e5203a",
} as const;

export type Accent = keyof typeof brights;

/** Accents dark enough to need white text. */
const deepAccents: readonly Accent[] = ["blue", "red"];

export const ink = { onBright: "#111111", onDeep: "#ffffff", outline: "#111111" } as const;

export interface Palette {
  bg: string;
  surface: string;
  fg: string;
  muted: string;
  line: string;
  /** Card and input borders: dim in dark mode so outlines don't glare. */
  edge: string;
  shadow: string;
  /** Coach note background. */
  tint: string;
}

export const palettes: Record<Scheme, Palette> = {
  light: {
    bg: "#faf7f0",
    surface: "#ffffff",
    fg: "#111111",
    muted: "rgba(17, 17, 17, 0.6)",
    line: "rgba(17, 17, 17, 0.12)",
    edge: "#111111",
    shadow: "#111111",
    tint: "#fff1c7",
  },
  dark: {
    bg: "#111111",
    surface: "#1b1b1b",
    fg: "#f5f1e8",
    muted: "rgba(245, 241, 232, 0.62)",
    line: "rgba(245, 241, 232, 0.14)",
    edge: "#46423b",
    shadow: "#000000",
    tint: "#2a2416",
  },
};

export const radius = { card: 18, button: 14, sticker: 8 } as const;

/** Text colour that reads on an accent background. */
export function onAccent(accent: Accent): string {
  return deepAccents.includes(accent) ? ink.onDeep : ink.onBright;
}
