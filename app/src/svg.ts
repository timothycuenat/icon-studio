import { normalizeColor } from "./color";

const PAINT_ATTRS = ["fill", "stroke", "stop-color", "color"] as const;

export type ColorInfo = {
  colors: string[];
  /** aucune couleur explicite : le noir par défaut du SVG */
  implicitBlack: boolean;
};

export function extractColors(svgText: string): ColorInfo {
  const svg = parseSvg(svgText);
  const found = new Set<string>();
  let explicit = false;
  const take = (raw: string | null) => {
    if (!raw) return;
    const color = normalizeColor(raw);
    if (!color) return;
    explicit = true;
    found.add(color);
  };
  visit(svg, (el) => {
    for (const attr of PAINT_ATTRS) take(el.getAttribute(attr));
    collectStyle(el.getAttribute("style"), take);
  });
  for (const style of svg.querySelectorAll("style")) collectStyle(style.textContent, take);
  if (!explicit) return { colors: ["#000000"], implicitBlack: true };
  return { colors: [...found], implicitBlack: false };
}

/** true si le dessin est fait de traits (épaisseur réglable). */
export function hasStroke(svgText: string): boolean {
  return /stroke\s*(=\s*["'](?!none)|:\s*(?!none)[^;"']+)/i.test(svgText);
}

export function renderSvg(svgText: string, colorMap: Record<string, string>, strokeWidth: number | null = null): string {
  const svg = parseSvg(svgText);
  sanitize(svg);
  ensureViewBox(svg);
  if (strokeWidth != null) {
    visit(svg, (el) => {
      el.removeAttribute("stroke-width");
      (el as SVGElement).style?.removeProperty("stroke-width");
    });
    svg.setAttribute("stroke-width", String(strokeWidth));
  }
  let explicit = false;
  const mapped = (raw: string): string | null => {
    const color = normalizeColor(raw);
    if (!color) return null;
    explicit = true;
    return colorMap[color] ?? null;
  };
  visit(svg, (el) => {
    for (const attr of PAINT_ATTRS) {
      const value = el.getAttribute(attr);
      if (!value) continue;
      const next = mapped(value);
      if (next) el.setAttribute(attr, next);
    }
    const style = el.getAttribute("style");
    if (style) {
      const next = rewriteStyle(style, mapped);
      if (next !== style) el.setAttribute("style", next);
    }
  });
  for (const style of svg.querySelectorAll("style")) {
    const text = style.textContent ?? "";
    const next = rewriteStyle(text, mapped);
    if (next !== text) style.textContent = next;
  }
  if (!explicit && colorMap["#000000"]) {
    svg.setAttribute("fill", colorMap["#000000"]);
    svg.style.color = colorMap["#000000"];
  }
  if (colorMap.currentcolor) svg.style.color = colorMap.currentcolor;
  if (!svg.getAttribute("xmlns")) svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", "100%");
  return new XMLSerializer().serializeToString(svg);
}

export function svgAtSize(rendered: string, px: number): string {
  const svg = parseSvg(rendered);
  svg.setAttribute("width", String(px));
  svg.setAttribute("height", String(px));
  return new XMLSerializer().serializeToString(svg);
}

function parseSvg(svgText: string): SVGSVGElement {
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const root = doc.documentElement;
  if (doc.querySelector("parsererror") || root.localName !== "svg") {
    throw new Error("Ce fichier SVG n'est pas lisible.");
  }
  return root as unknown as SVGSVGElement;
}

function visit(root: Element, fn: (el: Element) => void) {
  fn(root);
  for (const child of root.children) visit(child, fn);
}

function sanitize(svg: Element) {
  for (const node of [...svg.querySelectorAll("script, foreignObject, iframe, object, embed")]) node.remove();
  for (const node of [svg, ...svg.querySelectorAll("*")]) {
    for (const attr of [...node.attributes]) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on")) node.removeAttribute(attr.name);
      if ((name === "href" || name.endsWith(":href")) && attr.value.trim().toLowerCase().startsWith("javascript:")) {
        node.removeAttribute(attr.name);
      }
    }
  }
}

function ensureViewBox(svg: SVGSVGElement) {
  if (!svg.getAttribute("viewBox")) {
    const w = Number.parseFloat(svg.getAttribute("width") || "");
    const h = Number.parseFloat(svg.getAttribute("height") || "");
    svg.setAttribute("viewBox", w > 0 && h > 0 ? `0 0 ${w} ${h}` : "0 0 24 24");
  }
  if (!svg.getAttribute("preserveAspectRatio")) svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
}

function collectStyle(style: string | null, take: (raw: string) => void) {
  if (!style) return;
  const re = /(?:fill|stroke|stop-color|color)\s*:\s*([^;!}{]+)/gi;
  for (const match of style.matchAll(re)) take(match[1] ?? "");
}

function rewriteStyle(style: string, mapped: (raw: string) => string | null): string {
  return style.replace(/(fill|stroke|stop-color|color)\s*:\s*([^;!}{]+)/gi, (full, prop: string, value: string) => {
    const next = mapped(value);
    return next ? `${prop}: ${next}` : full;
  });
}

/** Inscrit l'épaisseur dans le SVG sans toucher à ses autres attributs. */
export function withStrokeWidth(svgText: string, strokeWidth: number): string {
  const svg = parseSvg(svgText);
  visit(svg, (el) => el.removeAttribute("stroke-width"));
  svg.setAttribute("stroke-width", String(strokeWidth));
  return new XMLSerializer().serializeToString(svg);
}
