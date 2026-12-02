const NAMED: Record<string, string> = {
  black: "#000000",
  white: "#ffffff",
  red: "#ff0000",
  green: "#008000",
  blue: "#0000ff",
  yellow: "#ffff00",
  orange: "#ffa500",
  gray: "#808080",
  grey: "#808080",
  silver: "#c0c0c0",
  maroon: "#800000",
  purple: "#800080",
  fuchsia: "#ff00ff",
  lime: "#00ff00",
  olive: "#808000",
  navy: "#000080",
  teal: "#008080",
  aqua: "#00ffff",
  cyan: "#00ffff",
  magenta: "#ff00ff",
};

function channel(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
}

/** #rrggbb, ou "currentcolor". null si la valeur n'est pas une couleur unie. */
export function normalizeColor(input: string): string | null {
  const v = input.trim().toLowerCase().replace(/\s+/g, " ");
  if (!v || v === "none" || v === "transparent" || v.startsWith("url(") || v.startsWith("var(")) return null;
  if (v === "currentcolor") return "currentcolor";
  if (v.startsWith("#")) {
    let hex = v.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      hex = hex
        .slice(0, 3)
        .split("")
        .map((c) => c + c)
        .join("");
    } else if (hex.length === 6 || hex.length === 8) {
      hex = hex.slice(0, 6);
    } else {
      return null;
    }
    return `#${hex}`;
  }
  const rgb = v.match(/^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)/);
  if (rgb && !v.includes("%")) return `#${channel(Number(rgb[1]))}${channel(Number(rgb[2]))}${channel(Number(rgb[3]))}`;
  return NAMED[v] ?? null;
}

export function isNearBlack(color: string): boolean {
  const hex = normalizeColor(color);
  if (!hex || hex === "currentcolor") return false;
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  return r < 48 && g < 48 && b < 48;
}

export function isDark(color: string): boolean {
  const hex = normalizeColor(color);
  if (!hex || hex === "currentcolor") return true;
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.45;
}

export function colorsClash(foreground: string, background: string | null): boolean {
  if (!background) return false;
  return isDark(foreground) === isDark(background);
}
