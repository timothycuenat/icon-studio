import { isDark, normalizeColor } from "./color";
import { rasterToPng } from "./image";
import { extractColors } from "./svg";
import type { Asset, ButtonDoc } from "./types";

const MAX_RASTER = 1024;
const MAX_BYTES = 15 * 1024 * 1024;

export async function readAsset(file: File): Promise<Asset> {
  if (file.size > MAX_BYTES) throw new Error(`${file.name} est trop lourd (15 Mo max).`);
  const name = file.name || "image";
  const isSvg = /svg/i.test(file.type) || name.toLowerCase().endsWith(".svg");
  if (isSvg) {
    const svg = (await file.text()).trim();
    if (!svg.includes("<svg")) throw new Error(`${name} ne contient pas de SVG.`);
    extractColors(svg);
    return { type: "svg", name, svg };
  }
  if (file.type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(name)) {
    const raster = await rasterToPng(file, MAX_RASTER);
    return { type: "raster", name, ...raster };
  }
  throw new Error(`Format non pris en charge : ${name}`);
}

export function createButton(asset: Asset): { button: ButtonDoc; recolored: boolean } {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const button: ButtonDoc = {
    id,
    groupId: id,
    name: prettyName(asset.name),
    variant: "",
    createdAt: now,
    updatedAt: now,
    background: null,
    scale: 0.62,
    x: 0.5,
    y: 0.5,
    snap: true,
    rotation: 0,
    flipX: false,
    flipY: false,
    strokeWidth: null,
    margin: 0.08,
    solid: null,
    colorMap: {},
    asset,
  };
  button.variant = iconIsDark(button) ? "Light" : "Dark";
  return { button, recolored: false };
}

export function duplicateButton(source: ButtonDoc, siblingCount: number): ButtonDoc {
  const copy = structuredClone(source);
  const now = new Date().toISOString();
  copy.id = crypto.randomUUID();
  delete copy.exportSig;
  copy.variant = `${source.variant.replace(/(\s\d+)+$/, "") || "Variante"} ${siblingCount + 1}`;
  copy.createdAt = now;
  copy.updatedAt = now;
  return copy;
}

/** Couleurs affichées actuellement par l'icône. */
export function shownColors(button: ButtonDoc): string[] {
  if (button.asset.type === "raster") return button.solid ? [button.solid] : [];
  return extractColors(button.asset.svg).colors.map((c) => button.colorMap[c] ?? (c === "currentcolor" ? "#000000" : c));
}

/** true si l'icône est foncée (donc faite pour un thème clair). */
export function iconIsDark(button: ButtonDoc): boolean {
  const colors = shownColors(button);
  if (colors.length === 0) return true;
  return colors.filter((c) => isDark(c)).length >= colors.length / 2;
}

export function oppositeVariantName(variant: string): string {
  const v = variant.trim().toLowerCase();
  if (v === "light") return "Dark";
  if (v === "dark") return "Light";
  return "";
}

function invertHex(color: string): string {
  const hex = normalizeColor(color);
  if (!hex || hex === "currentcolor") return "#ffffff";
  const n = 0xffffff ^ Number.parseInt(hex.slice(1), 16);
  return `#${n.toString(16).padStart(6, "0")}`;
}

/** Déclinaison aux couleurs opposées pour l'autre thème (Light ↔ Dark). */
export function oppositeButton(source: ButtonDoc): ButtonDoc {
  const copy = structuredClone(source);
  const now = new Date().toISOString();
  copy.id = crypto.randomUUID();
  delete copy.exportSig;
  copy.createdAt = now;
  copy.updatedAt = now;
  const darkIcon = iconIsDark(source);
  copy.variant = oppositeVariantName(source.variant) || (darkIcon ? "Dark" : "Light");
  if (source.asset.type === "svg") {
    const map: Record<string, string> = {};
    for (const c of extractColors(source.asset.svg).colors) {
      map[c] = invertHex(source.colorMap[c] ?? (c === "currentcolor" ? "#000000" : c));
    }
    copy.colorMap = map;
  } else {
    copy.solid = source.solid ? invertHex(source.solid) : darkIcon ? "#ffffff" : "#000000";
  }
  if (source.background) copy.background = invertHex(source.background);
  return copy;
}

export function displayName(button: ButtonDoc): string {
  const base = button.name || "Sans nom";
  return button.variant ? `${base} ${button.variant}` : base;
}

function prettyName(filename: string): string {
  const base = filename.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  return base || "Bouton";
}
