/** Annuler / rétablir : des instantanés de la banque, un par geste. */
import type { ButtonDoc } from "./types";

export type Snapshot = { buttons: ButtonDoc[]; selectedId: string | null };

const LIMIT = 100;
const past: Snapshot[] = [];
let future: Snapshot[] = [];
let fresh = true;
let held = false;
let last = 0;

// les contenus (asset) ne sont jamais modifiés sur place : inutile de les recopier
const copy = (s: Snapshot): Snapshot => ({
  selectedId: s.selectedId,
  buttons: s.buttons.map((b) => ({ ...b, colorMap: { ...b.colorMap } })),
});

/** Le prochain changement ouvre une nouvelle étape. */
export function breakStep() {
  fresh = true;
}

/** À appeler avant de modifier. Un glissement ou une saisie continue ne font qu'une étape. */
export function checkpoint(current: Snapshot) {
  const now = Date.now();
  if (fresh || (!held && now - last > 800)) {
    past.push(copy(current));
    if (past.length > LIMIT) past.shift();
    future = [];
    fresh = false;
  }
  last = now;
}

export function stepBack(current: Snapshot): Snapshot | null {
  const target = past.pop();
  if (!target) return null;
  future.push(copy(current));
  fresh = true;
  return target;
}

export function stepForward(current: Snapshot): Snapshot | null {
  const target = future.pop();
  if (!target) return null;
  past.push(copy(current));
  fresh = true;
  return target;
}

export function watchGestures() {
  window.addEventListener("pointerdown", () => {
    held = true;
    fresh = true;
  }, true);
  const release = () => (held = false);
  window.addEventListener("pointerup", release, true);
  window.addEventListener("pointercancel", release, true);
  window.addEventListener("blur", release);
  window.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.key === "Delete") fresh = true;
  }, true);
}
