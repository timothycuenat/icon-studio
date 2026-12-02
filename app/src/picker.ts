import { getPref, setPref } from "./state";
/** Sélecteur de couleur maison : carré saturation/luminosité, teinte, HEX / RGB / HSL, couleurs récentes. */

type Rgb = { r: number; g: number; b: number };
type Hsv = { h: number; s: number; v: number };

export interface ColorFieldEl extends HTMLButtonElement {
  setColor(value: string): void;
  setDisabled(disabled: boolean): void;
}

const PRESETS = ["#000000", "#ffffff", "#141414", "#2b2b2b", "#808080", "#d0d0d0", "#c0392b", "#e67e22", "#e0a100", "#1e8f4a", "#1abc9c", "#1d5fd0", "#6a3de0", "#d63384"];

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function hexToRgb(hex: string): Rgb {
  let h = hex.replace("#", "").trim();
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = Number.parseInt(h.slice(0, 6), 16) || 0;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  return `#${[r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("")}`;
}

function rgbToHsv({ r, g, b }: Rgb): Hsv {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max ? d / max : 0, v: max };
}

function hsvToRgb({ h, s, v }: Hsv): Rgb {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255;
  };
  return { r: f(5), g: f(3), b: f(1) };
}

function rgbToHsl({ r, g, b }: Rgb): { h: number; s: number; l: number } {
  const { h } = rgbToHsv({ r, g, b });
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { h, s, l };
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255;
  };
  return { r: f(0), g: f(8), b: f(4) };
}

function recent(): string[] {
  return getPref<string[]>("recentColors", []).slice(0, 8);
}

function pushRecent(color: string) {
  setPref("recentColors", [color, ...recent().filter((c) => c !== color)].slice(0, 8));
}

type Mode = "hex" | "rgb" | "hsl";
let mode: Mode = "hex";
let openPop: { node: HTMLElement; close: () => void } | null = null;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

function openPicker(anchor: HTMLElement, start: string, onInput: (hex: string) => void, onClose: (hex: string) => void) {
  openPop?.close();
  mode = getPref<Mode>("colorMode", "hex");
  let hsv = rgbToHsv(hexToRgb(start));
  let hex = rgbToHex(hexToRgb(start));

  const pop = el("div", "cp-pop");
  pop.setAttribute("role", "dialog");
  const sv = el("div", "cp-sv");
  const svDot = el("span", "cp-sv-dot");
  sv.append(svDot);
  const hue = el("div", "cp-hue");
  const hueDot = el("span", "cp-hue-dot");
  hue.append(hueDot);

  const head = el("div", "cp-head");
  const preview = el("span", "cp-preview");
  const tabs = el("div", "cp-tabs");
  const tabBtns: Record<string, HTMLButtonElement> = {};
  for (const m of ["hex", "rgb", "hsl"] as const) {
    const b = el("button", "cp-tab", m.toUpperCase());
    b.type = "button";
    b.addEventListener("click", () => {
      mode = m;
      setPref("colorMode", m);
      buildInputs();
    });
    tabBtns[m] = b;
    tabs.append(b);
  }
  head.append(preview, tabs);
  if ("EyeDropper" in window) {
    const drop = el("button", "cp-eye", "⌖");
    drop.type = "button";
    drop.title = "Pipette : prendre une couleur à l'écran";
    drop.addEventListener("click", async () => {
      try {
        const Ctor = (window as unknown as { EyeDropper: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper;
        const res = await new Ctor().open();
        setHex(res.sRGBHex, true);
      } catch {
        /* annulé */
      }
    });
    head.append(drop);
  }

  const fields = el("div", "cp-fields");
  const swatches = el("div", "cp-swatches");
  const recentRow = el("div", "cp-swatches");

  function swatchRow(row: HTMLElement, colors: string[], label: string) {
    row.replaceChildren();
    if (colors.length === 0) return;
    const t = el("span", "cp-label", label);
    row.append(t);
    for (const c of colors) {
      const s = el("button", "cp-swatch");
      s.type = "button";
      s.style.background = c;
      s.title = c;
      s.addEventListener("click", () => setHex(c, true));
      row.append(s);
    }
  }
  swatchRow(swatches, PRESETS, "Couleurs");
  swatchRow(recentRow, recent(), "Récentes");

  pop.append(sv, hue, head, fields, swatches, recentRow);

  function numInput(label: string, value: number, max: number, onChange: (n: number) => void): HTMLElement {
    const wrap = el("label", "cp-num");
    const input = el("input");
    input.type = "number";
    input.min = "0";
    input.max = String(max);
    input.value = String(Math.round(value));
    input.addEventListener("input", () => {
      const n = Number(input.value);
      if (Number.isFinite(n)) onChange(clamp(n, 0, max));
    });
    wrap.append(input, el("span", "", label));
    return wrap;
  }

  function buildInputs() {
    for (const [m, b] of Object.entries(tabBtns)) b.classList.toggle("is-on", m === mode);
    fields.replaceChildren();
    const rgb = hexToRgb(hex);
    if (mode === "hex") {
      const wrap = el("label", "cp-hexwrap");
      const input = el("input", "cp-hex");
      input.type = "text";
      input.value = hex.toUpperCase();
      input.spellcheck = false;
      input.maxLength = 7;
      input.addEventListener("input", () => {
        const v = input.value.trim().replace(/^#?/, "#");
        if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) setHex(v, false);
      });
      input.addEventListener("focus", () => input.select());
      wrap.append(input, el("span", "", "HEX"));
      fields.append(wrap);
    } else if (mode === "rgb") {
      const set = (k: "r" | "g" | "b") => (n: number) => {
        const c = hexToRgb(hex);
        c[k] = n;
        setHex(rgbToHex(c), false);
      };
      fields.append(numInput("R", rgb.r, 255, set("r")), numInput("G", rgb.g, 255, set("g")), numInput("B", rgb.b, 255, set("b")));
    } else {
      const hsl = rgbToHsl(rgb);
      const cur = { h: hsl.h, s: hsl.s * 100, l: hsl.l * 100 };
      const set = (k: "h" | "s" | "l") => (n: number) => {
        cur[k] = n;
        setHex(rgbToHex(hslToRgb(cur.h, cur.s / 100, cur.l / 100)), false);
      };
      fields.append(numInput("H", cur.h, 360, set("h")), numInput("S %", cur.s, 100, set("s")), numInput("L %", cur.l, 100, set("l")));
    }
  }

  function paint() {
    sv.style.background = `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.h} 100% 50%))`;
    svDot.style.left = `${hsv.s * 100}%`;
    svDot.style.top = `${(1 - hsv.v) * 100}%`;
    svDot.style.background = hex;
    hueDot.style.left = `${(hsv.h / 360) * 100}%`;
    hueDot.style.background = `hsl(${hsv.h} 100% 50%)`;
    preview.style.background = hex;
  }

  /** rebuild = réécrire les champs (faux pendant qu'on tape dedans) */
  function setHex(value: string, rebuild: boolean) {
    hex = rgbToHex(hexToRgb(value));
    const next = rgbToHsv(hexToRgb(hex));
    // garder la teinte quand la couleur devient grise / noire
    hsv = { h: next.s === 0 || next.v === 0 ? hsv.h : next.h, s: next.v === 0 ? hsv.s : next.s, v: next.v };
    paint();
    if (rebuild) buildInputs();
    onInput(hex);
  }

  function fromHsv(rebuild = true) {
    hex = rgbToHex(hsvToRgb(hsv));
    paint();
    if (rebuild) buildInputs();
    onInput(hex);
  }

  function dragOn(area: HTMLElement, apply: (fx: number, fy: number) => void) {
    area.addEventListener("pointerdown", (event) => {
      area.setPointerCapture(event.pointerId);
      const move = (e: PointerEvent) => {
        const r = area.getBoundingClientRect();
        apply(clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1));
      };
      move(event);
      const up = () => {
        area.removeEventListener("pointermove", move);
        area.removeEventListener("pointerup", up);
      };
      area.addEventListener("pointermove", move);
      area.addEventListener("pointerup", up);
    });
  }
  dragOn(sv, (fx, fy) => {
    hsv = { ...hsv, s: fx, v: 1 - fy };
    fromHsv();
  });
  dragOn(hue, (fx) => {
    hsv = { ...hsv, h: Math.min(359.9, fx * 360) };
    fromHsv();
  });

  document.body.append(pop);
  const a = anchor.getBoundingClientRect();
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  let left = a.left;
  let top = a.bottom + 6;
  if (left + pw > window.innerWidth - 8) left = window.innerWidth - pw - 8;
  if (top + ph > window.innerHeight - 8) top = Math.max(8, a.top - ph - 6);
  pop.style.left = `${Math.max(8, left)}px`;
  pop.style.top = `${top}px`;
  paint();
  buildInputs();

  const outside = (event: PointerEvent) => {
    if (!pop.contains(event.target as Node) && !anchor.contains(event.target as Node)) close();
  };
  const key = (event: KeyboardEvent) => {
    if (event.key === "Escape" || (event.key === "Enter" && pop.contains(event.target as Node))) {
      event.stopPropagation();
      close();
    }
  };
  function close() {
    document.removeEventListener("pointerdown", outside, true);
    document.removeEventListener("keydown", key, true);
    pop.remove();
    if (openPop?.node === pop) openPop = null;
    pushRecent(hex);
    onClose(hex);
  }
  document.addEventListener("pointerdown", outside, true);
  document.addEventListener("keydown", key, true);
  openPop = { node: pop, close };
}

/** Bouton « pastille + code » qui ouvre le sélecteur. */
export function colorField(value: string, onInput: (hex: string) => void, id?: string): ColorFieldEl {
  const button = document.createElement("button") as ColorFieldEl;
  button.type = "button";
  button.className = "cp-field";
  if (id) button.id = id;
  const chip = el("span", "cp-chip");
  const code = el("span", "cp-code");
  button.append(chip, code);
  let current = rgbToHex(hexToRgb(value));
  const show = () => {
    chip.style.background = current;
    code.textContent = current.toUpperCase();
  };
  show();
  button.setColor = (v: string) => {
    current = rgbToHex(hexToRgb(v));
    show();
  };
  button.setDisabled = (d: boolean) => {
    button.disabled = d;
  };
  button.addEventListener("click", () => {
    if (openPop && button.classList.contains("is-open")) {
      openPop.close();
      return;
    }
    button.classList.add("is-open");
    openPicker(
      button,
      current,
      (hex) => {
        current = hex;
        show();
        onInput(hex);
      },
      () => button.classList.remove("is-open"),
    );
  });
  return button;
}
