/** Simulation d'un Stream Deck Mini : 6 touches de 80 × 80 px sous leur vitre. */
import { renderButtonPng } from "./export";
import { getPref, setPref } from "./state";
import type { ButtonDoc } from "./types";

const KEY_PX = 80;
const KEYS = 6;
const urls: string[] = [];
let token = 0;

/** null = automatique, "" = touche vide, sinon id de la déclinaison */
function layout(): (string | null)[] {
  const saved = getPref<(string | null)[]>("deck", []);
  return Array.from({ length: KEYS }, (_, i) => (typeof saved[i] === "string" ? saved[i] : null));
}

export function setKey(index: number, value: string | null) {
  const next = layout();
  next[index] = value;
  setPref("deck", next);
}

export function resetKeys() {
  setPref("deck", []);
}

/** @param order déclinaisons dans l'ordre de remplissage automatique */
export async function renderDeck(grid: HTMLElement, order: ButtonDoc[], onKey: (index: number, event: MouseEvent) => void) {
  const mine = ++token;
  const chosen = layout();
  const queue = order.filter((b) => !chosen.includes(b.id));
  const keys = chosen.map((id) => (id === null ? queue.shift() : order.find((b) => b.id === id)));
  const images = await Promise.all(keys.map((b) => (b ? renderButtonPng(b, KEY_PX, true) : null)));
  if (mine !== token) return;
  for (const url of urls.splice(0)) URL.revokeObjectURL(url);
  grid.replaceChildren(
    ...images.map((blob, index) => {
      const key = document.createElement("button");
      key.type = "button";
      key.className = "deck-key";
      const button = keys[index];
      key.title = button ? `${button.name} ${button.variant}`.trim() : "Touche vide";
      key.setAttribute("aria-label", key.title);
      const screen = document.createElement("span");
      screen.className = "deck-screen";
      if (blob) {
        const img = document.createElement("img");
        img.alt = "";
        img.src = URL.createObjectURL(blob);
        urls.push(img.src);
        screen.append(img);
      }
      const glass = document.createElement("span");
      glass.className = "deck-glass";
      key.append(screen, glass);
      key.addEventListener("click", (event) => onKey(index, event));
      return key;
    }),
  );
}
