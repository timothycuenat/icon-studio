import { zipSync } from "fflate";
import { contain, loadImage, tintDataUrl } from "./image";
import { renderSvg, svgAtSize } from "./svg";
import type { ButtonDoc } from "./types";

export async function renderButtonPng(button: ButtonDoc, size: number, includeBackground: boolean): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponible.");
  if (includeBackground && button.background) {
    ctx.fillStyle = button.background;
    ctx.fillRect(0, 0, size, size);
  }
  const box = button.scale * size;
  const img = await iconImage(button);
  const fitted = contain(box, img.naturalWidth, img.naturalHeight);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.translate(button.x * size, button.y * size);
  ctx.rotate((button.rotation * Math.PI) / 180);
  ctx.scale(button.flipX ? -1 : 1, button.flipY ? -1 : 1);
  ctx.drawImage(img, -fitted.dw / 2, -fitted.dh / 2, fitted.dw, fitted.dh);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Export PNG impossible.");
  return blob;
}

export async function zipBlobs(entries: { name: string; blob: Blob }[]): Promise<Blob> {
  const files: Record<string, Uint8Array> = {};
  for (const entry of entries) files[entry.name] = new Uint8Array(await entry.blob.arrayBuffer());
  const zipped = zipSync(files, { level: 6 });
  return new Blob([new Uint8Array(zipped)], { type: "application/zip" });
}

export function downloadBlob(blob: Blob, filename: string) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function fileSlug(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "bouton";
}

async function iconImage(button: ButtonDoc): Promise<HTMLImageElement> {
  if (button.asset.type === "svg") {
    const rendered = svgAtSize(renderSvg(button.asset.svg, button.colorMap, button.strokeWidth), 2048);
    const url = URL.createObjectURL(new Blob([rendered], { type: "image/svg+xml;charset=utf-8" }));
    try {
      return await loadImage(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const src = button.solid ? await tintDataUrl(button.asset.dataUrl, button.solid) : button.asset.dataUrl;
  return loadImage(src);
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Liste des PNG présents dans output/. null si pas de dossier (mode navigateur). */
export async function listExported(): Promise<Set<string> | null> {
  try {
    const res = await fetch("/api/export", { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as { files?: string[] };
    return new Set(data.files ?? []);
  } catch {
    return null;
  }
}

/** Écrit les PNG modifiés et supprime ceux qui ne sont plus dans keep. */
export async function writeExport(keep: string[], entries: { name: string; blob: Blob }[]): Promise<string> {
  const files = [];
  for (const entry of entries) files.push({ path: entry.name, data: await blobToBase64(entry.blob) });
  const res = await fetch("/api/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ keep, files }),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 200);
    throw new Error(`Écriture dans output impossible : ${detail}`);
  }
  const data = (await res.json()) as { folder?: string };
  return data.folder ?? "output";
}

export function hashText(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

const esc = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** Le même rendu que le PNG, en vectoriel (une image matricielle reste intégrée telle quelle). */
export async function renderButtonSvg(button: ButtonDoc): Promise<Blob> {
  const size = 288;
  const box = button.scale * size;
  const place = `x="${-box / 2}" y="${-box / 2}" width="${box}" height="${box}"`;
  let art: string;
  if (button.asset.type === "svg") {
    const doc = new DOMParser().parseFromString(renderSvg(button.asset.svg, button.colorMap, button.strokeWidth), "image/svg+xml");
    const root = doc.documentElement;
    root.setAttribute("x", String(-box / 2));
    root.setAttribute("y", String(-box / 2));
    root.setAttribute("width", String(box));
    root.setAttribute("height", String(box));
    if (!root.getAttribute("color") && !root.style.color) root.setAttribute("color", "#000000");
    art = new XMLSerializer().serializeToString(root);
  } else {
    const src = button.solid ? await tintDataUrl(button.asset.dataUrl, button.solid) : button.asset.dataUrl;
    art = `<image href="${esc(src)}" ${place}/>`;
  }
  const background = button.background ? `<rect width="${size}" height="${size}" fill="${esc(button.background)}"/>` : "";
  const transform = `translate(${button.x * size} ${button.y * size}) rotate(${button.rotation}) scale(${button.flipX ? -1 : 1} ${button.flipY ? -1 : 1})`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${background}<g transform="${transform}">${art}</g></svg>`;
  return new Blob([svg], { type: "image/svg+xml" });
}

/** Demande où enregistrer ; sinon téléchargement classique. false si annulé. */
export async function saveAs(filename: string, make: () => Promise<Blob>): Promise<boolean> {
  type Handle = { createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }> };
  const picker = (window as unknown as { showSaveFilePicker?: (o: object) => Promise<Handle> }).showSaveFilePicker;
  if (!picker) {
    downloadBlob(await make(), filename);
    return true;
  }
  let handle: Handle;
  try {
    handle = await picker({ suggestedName: filename });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") return false;
    downloadBlob(await make(), filename);
    return true;
  }
  const out = await handle.createWritable();
  await out.write(await make());
  await out.close();
  return true;
}
