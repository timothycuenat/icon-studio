import { createButton, displayName, duplicateButton, oppositeButton, oppositeVariantName, readAsset } from "./button";
import { colorsClash } from "./color";
import { downloadBlob, fileSlug, hashText, listExported, renderButtonPng, renderButtonSvg, saveAs, writeExport, zipBlobs } from "./export";
import { renderDeck, resetKeys, setKey } from "./deck";
import { applyFace, fillArt } from "./face";
import { clampCenter, clampScale, place, snapCenter, type Slot } from "./geometry";
import { emptyLibrary, LibraryFormatError, loadLibrary } from "./library";
import {
  addButtons,
  getLibrary,
  getPref,
  setPref,
  getSelected,
  getStorage,
  initState,
  onSaved,
  redo,
  undo,
  removeButtons,
  selectButton,
  silentUpdate,
  updateButton,
  updateGroup,
  type ChangeReason,
} from "./state";
import { extractColors, hasStroke, withStrokeWidth } from "./svg";
import { colorField, type ColorFieldEl } from "./picker";
import { askConfirm } from "./confirm";
import { watchGestures } from "./history";
import { hydrateIcons, icon } from "./icons";
import { setupLucide } from "./lucide";
import { BLANK_SVG, setupEditor } from "./editor";
import type { ButtonDoc } from "./types";

const PRESETS: { name: string; value: string | null }[] = [
  { name: "Noir", value: "#141414" },
  { name: "Gris", value: "#2b2b2b" },
  { name: "Blanc", value: "#f2f2f2" },
  { name: "Rouge", value: "#c0392b" },
  { name: "Vert", value: "#1e8f4a" },
  { name: "Bleu", value: "#1d5fd0" },
  { name: "Ambre", value: "#e0a100" },
  { name: "Violet", value: "#6a3de0" },
  { name: "Transparent", value: null },
];

const SLOTS: { h: Slot; v: Slot; label: string }[] = [
  { h: "start", v: "start", label: "Haut gauche" },
  { h: "center", v: "start", label: "Haut" },
  { h: "end", v: "start", label: "Haut droite" },
  { h: "start", v: "center", label: "Gauche" },
  { h: "center", v: "center", label: "Centre" },
  { h: "end", v: "center", label: "Droite" },
  { h: "start", v: "end", label: "Bas gauche" },
  { h: "center", v: "end", label: "Bas" },
  { h: "end", v: "end", label: "Bas droite" },
];

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const count = byId<HTMLElement>("count");
const list = byId<HTMLElement>("library-list");
const search = byId<HTMLInputElement>("search");
const stageHead = byId<HTMLElement>("stage-head");
const toolbar = byId<HTMLElement>("toolbar");
const viewEdit = byId<HTMLButtonElement>("view-edit");
const viewBoard = byId<HTMLButtonElement>("view-board");
const exportLabel = byId<HTMLElement>("export-label");
const btnLucide = byId<HTMLButtonElement>("btn-lucide");
const stage = byId<HTMLElement>("stage");
const clip = byId<HTMLElement>("stage-clip");
const stageArt = byId<HTMLElement>("stage-art");
const empty = byId<HTMLElement>("stage-empty");
const handle = byId<HTMLButtonElement>("handle");
const frame = byId<HTMLElement>("frame");
const rotator = byId<HTMLButtonElement>("rotator");
const btnNew = byId<HTMLButtonElement>("btn-new");
const ctxMenu = byId<HTMLElement>("ctx-menu");
const pickBar = byId<HTMLElement>("pick-bar");
const pickCount = byId<HTMLElement>("pick-count");
const pickClear = byId<HTMLButtonElement>("pick-clear");
const pickDelete = byId<HTMLButtonElement>("pick-delete");
const safe = byId<HTMLElement>("safe");
const guideV = byId<HTMLElement>("guide-v");
const guideH = byId<HTMLElement>("guide-h");
const variationList = byId<HTMLElement>("variation-list");
const variationActions = byId<HTMLElement>("variation-actions");
const boardGrid = byId<HTMLElement>("board-grid");
const editorView = byId<HTMLElement>("editor-view");
const boardView = byId<HTMLElement>("board-view");
const inspector = byId<HTMLElement>("inspector");
const fileInput = byId<HTMLInputElement>("file-input");
const drop = byId<HTMLElement>("drop");
const toastNode = byId<HTMLElement>("toast");
const statusStorage = byId<HTMLElement>("status-storage");
const statusSave = byId<HTMLElement>("status-save");
const btnImport = byId<HTMLButtonElement>("btn-import");
const btnPaste = byId<HTMLButtonElement>("btn-paste");
const btnExport = byId<HTMLButtonElement>("btn-export");
const btnHelp = byId<HTMLButtonElement>("btn-help");
const helpDialog = byId<HTMLDialogElement>("help-dialog");

let query = "";
let view: "edit" | "board" | "deck" = "edit";
let drag: { kind: "move" | "resize" | "rotate"; dx: number; dy: number } | null = null;
let active = false;
/** ids cochés avec Ctrl + clic dans la banque */
const picked = new Set<string>();
let exportTimer = 0;
let exportRunning = false;
let exportAgain = false;
let toastTimer = 0;

function toast(message: string, undo?: () => void) {
  byId("toast-text").textContent = message;
  const undoButton = byId<HTMLButtonElement>("toast-undo");
  undoButton.hidden = !undo;
  undoButton.onclick = () => {
    toastNode.hidden = true;
    undo?.();
  };
  toastNode.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastNode.hidden = true;
  }, undo ? 8000 : 4600);
}

function typingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
}

function visibleButtons(): ButtonDoc[] {
  const q = query.trim().toLowerCase();
  return getLibrary()
    .buttons.filter((button) => !q || displayName(button).toLowerCase().includes(q))
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

function groupOf(groupId: string): ButtonDoc[] {
  return getLibrary()
    .buttons.filter((button) => button.groupId === groupId)
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
}

/** Groupes visibles, du plus récemment modifié au plus ancien. */
function visibleGroups(): ButtonDoc[][] {
  const seen = new Set<string>();
  const groups: ButtonDoc[][] = [];
  for (const button of visibleButtons()) {
    if (seen.has(button.groupId)) continue;
    seen.add(button.groupId);
    groups.push(groupOf(button.groupId));
  }
  return groups;
}

/** Variante proposée pour l'autre thème, si elle manque dans le groupe. */
function missingOpposite(button: ButtonDoc): string | null {
  const names = new Set(groupOf(button.groupId).map((item) => item.variant.trim().toLowerCase()));
  if (names.has("light") && names.has("dark")) return null;
  const opposite = oppositeVariantName(button.variant) || "Dark";
  return names.has(opposite.toLowerCase()) ? null : opposite;
}

function buildFace(button: ButtonDoc, kind: string): HTMLElement {
  const face = document.createElement("div");
  face.className = `face ${kind}`;
  face.dataset.face = button.id;
  const art = document.createElement("div");
  art.className = "face-art";
  art.dataset.art = button.id;
  face.append(art);
  applyFace(face, button);
  fillArt(art, button);
  return face;
}

function syncFaces(button: ButtonDoc) {
  document.querySelectorAll<HTMLElement>(`[data-face="${CSS.escape(button.id)}"]`).forEach((node) => applyFace(node, button));
}

function syncArt(button: ButtonDoc) {
  document.querySelectorAll<HTMLElement>(`[data-art="${CSS.escape(button.id)}"]`).forEach((node) => fillArt(node, button));
}

function showGuides(vertical: number | null, horizontal: number | null) {
  guideV.hidden = vertical == null;
  guideH.hidden = horizontal == null;
  if (vertical != null) guideV.style.left = `${vertical * 100}%`;
  if (horizontal != null) guideH.style.top = `${horizontal * 100}%`;
}

function marginHidden(button: ButtonDoc): boolean {
  return !getPref("showMargin", true) || !button.snap || button.margin < 0.005;
}

function contrastText(button: ButtonDoc): string {
  if (!button.background) return "";
  if (button.asset.type === "raster") {
    return button.solid && colorsClash(button.solid, button.background) ? "Peu de contraste entre l'icône et le fond." : "";
  }
  const used = extractColors(button.asset.svg).colors.map((color) => button.colorMap[color] ?? (color === "currentcolor" ? "#000000" : color));
  if (used.length > 0 && used.every((color) => colorsClash(color, button.background))) return "Peu de contraste entre l'icône et le fond.";
  return "";
}

function syncReadouts(button: ButtonDoc) {
  const scale = document.getElementById("scale") as HTMLInputElement | null;
  const scaleOut = document.getElementById("scale-out");
  if (scale && document.activeElement !== scale) scale.value = String(Math.round(button.scale * 100));
  if (scaleOut) scaleOut.textContent = `${Math.round(button.scale * 100)} %`;
  const margin = document.getElementById("margin") as HTMLInputElement | null;
  const marginOut = document.getElementById("margin-out");
  if (margin && document.activeElement !== margin) margin.value = String(Math.round(button.margin * 100));
  if (marginOut) marginOut.textContent = `${Math.round(button.margin * 100)} %`;
  const rot = document.getElementById("rotation") as HTMLInputElement | null;
  const rotOut = document.getElementById("rotation-out");
  if (rot && document.activeElement !== rot) rot.value = String(Math.round(button.rotation));
  if (rotOut) rotOut.textContent = `${Math.round(button.rotation)}°`;
  byId("tool-flip-x").classList.toggle("is-on", button.flipX);
  byId("tool-flip-y").classList.toggle("is-on", button.flipY);
  const snap = document.getElementById("snap") as HTMLInputElement | null;
  if (snap) snap.checked = button.snap;
  safe.hidden = marginHidden(button);
  document.querySelectorAll<HTMLButtonElement>("#align button").forEach((btn) => {
    const spot = place(button.scale, button.margin, btn.dataset.h as Slot, btn.dataset.v as Slot);
    btn.classList.toggle("is-on", Math.abs(spot.x - button.x) < 0.02 && Math.abs(spot.y - button.y) < 0.02);
  });
  const bg = document.getElementById("bg-color") as ColorFieldEl | null;
  if (bg && button.background && !bg.classList.contains("is-open")) bg.setColor(button.background);
  document.querySelectorAll<HTMLButtonElement>(".swatch").forEach((swatch) => {
    const key = swatch.dataset.bg ?? "";
    swatch.classList.toggle("is-on", button.background ? key === button.background.toLowerCase() : key === "none");
  });
  const bgState = document.getElementById("bg-state");
  if (bgState) bgState.textContent = button.background ? button.background.toUpperCase() : "Transparent";
  const contrast = document.getElementById("contrast");
  if (contrast) contrast.textContent = contrastText(button);
}

function setActive(on: boolean) {
  active = on && Boolean(getSelected());
  frame.hidden = !active;
}

function hitIcon(button: ButtonDoc, point: { x: number; y: number }): boolean {
  const a = (-button.rotation * Math.PI) / 180;
  const dx = point.x - button.x;
  const dy = point.y - button.y;
  const lx = dx * Math.cos(a) - dy * Math.sin(a);
  const ly = dx * Math.sin(a) + dy * Math.cos(a);
  const half = button.scale / 2 + 0.02;
  return Math.abs(lx) <= half && Math.abs(ly) <= half;
}

function syncStage() {
  const button = getSelected();
  toolbar.hidden = !button;
  const draw = byId<HTMLButtonElement>("tool-draw");
  draw.disabled = button?.asset.type !== "svg";
  draw.title = draw.disabled ? "Une image (PNG, JPEG) ne se dessine pas : l'éditeur est réservé aux SVG." : "";
  if (!button) {
    stage.dataset.face = "";
    stageArt.dataset.art = "";
    stageArt.replaceChildren();
    empty.hidden = false;
    setActive(false);
    safe.hidden = true;
    stage.classList.add("is-clear");
    stage.style.background = "";
    return;
  }
  empty.hidden = true;
  stage.dataset.face = button.id;
  stageArt.dataset.art = button.id;
  applyFace(stage, button);
  fillArt(stageArt, button);
  safe.hidden = marginHidden(button);
}

function renderLibrary() {
  const groups = visibleGroups();
  const selected = getSelected();
  count.textContent = String(new Set(getLibrary().buttons.map((button) => button.groupId)).size);
  list.replaceChildren();
  if (groups.length === 0) {
    const note = document.createElement("p");
    note.className = "hint";
    note.textContent = getLibrary().buttons.length === 0 ? "Aucune icône pour l'instant." : "Aucun résultat.";
    list.append(note);
    return;
  }
  for (const group of groups) {
    const master = group[0];
    const card = document.createElement("div");
    card.className = `lib-group${group.some((b) => b.id === selected?.id) ? " is-open" : ""}`;
    const item = document.createElement("button");
    item.type = "button";
    item.className = `lib-item${master.id === selected?.id ? " is-on" : ""}`;
    const label = document.createElement("span");
    label.className = "lib-name";
    label.dataset.group = master.groupId;
    label.textContent = master.name || "Sans nom";
    const n = group.length;
    const meta = document.createElement("span");
    meta.className = "lib-meta";
    meta.textContent = `${n} déclinaison${n > 1 ? "s" : ""}`;
    const text = document.createElement("span");
    text.className = "lib-text";
    text.append(label, meta);
    item.append(buildFace(master, "mini"), text);
    if (group.every((b) => picked.has(b.id))) card.classList.add("is-picked");
    item.addEventListener("click", (event) => {
      if (event.ctrlKey || event.metaKey) {
        const all = group.every((b) => picked.has(b.id));
        for (const b of group) all ? picked.delete(b.id) : picked.add(b.id);
        renderLibrary();
        return;
      }
      picked.clear();
      selectButton(master.id);
    });
    // toute la carte répond au clic droit, pas seulement la ligne du nom
    card.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      groupMenu(event, group);
    });
    card.append(item);
    const subs = document.createElement("div");
    subs.className = "lib-subs";
    for (const button of group) {
      const sub = document.createElement("button");
      sub.type = "button";
      sub.className = `lib-sub${button.id === selected?.id ? " is-on" : ""}`;
      sub.title = displayName(button);
      const tag = document.createElement("span");
      tag.dataset.variant = button.id;
      tag.textContent = button.variant || "—";
      sub.append(buildFace(button, "tiny"), tag);
      if (picked.has(button.id)) sub.classList.add("is-picked");
      sub.addEventListener("click", (event) => {
        if (event.ctrlKey || event.metaKey) {
          picked.has(button.id) ? picked.delete(button.id) : picked.add(button.id);
          renderLibrary();
          return;
        }
        picked.clear();
        selectButton(button.id);
      });
      sub.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        event.stopPropagation();
        variantMenu(event, button);
      });
      subs.append(sub);
    }
    card.append(subs);
    list.append(card);
  }
  syncPickBar();
}

function syncPickBar() {
  for (const id of [...picked]) if (!getLibrary().buttons.some((b) => b.id === id)) picked.delete(id);
  pickBar.hidden = picked.size === 0;
  pickCount.textContent = `${picked.size} sélectionnée${picked.size > 1 ? "s" : ""}`;
}

type MenuItem = { label: string; danger?: boolean; run: () => void } | "sep";

function showMenu(event: MouseEvent, items: MenuItem[]) {
  ctxMenu.replaceChildren();
  for (const item of items) {
    if (item === "sep") {
      ctxMenu.append(Object.assign(document.createElement("hr"), {}));
      continue;
    }
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "menuitem");
    b.textContent = item.label;
    if (item.danger) b.classList.add("danger");
    b.addEventListener("click", () => {
      hideMenu();
      item.run();
    });
    ctxMenu.append(b);
  }
  ctxMenu.hidden = false;
  const w = ctxMenu.offsetWidth, h = ctxMenu.offsetHeight;
  ctxMenu.style.left = `${Math.min(event.clientX, window.innerWidth - w - 8)}px`;
  ctxMenu.style.top = `${Math.min(event.clientY, window.innerHeight - h - 8)}px`;
  ctxMenu.querySelector("button")?.focus();
}

function hideMenu() {
  ctxMenu.hidden = true;
}

function pickedItems(): MenuItem[] {
  if (picked.size === 0) return [];
  return ["sep", { label: `Supprimer la sélection (${picked.size})`, danger: true, run: () => deleteIds([...picked]) }];
}

function groupMenu(event: MouseEvent, group: ButtonDoc[]) {
  const master = group[0];
  showMenu(event, [
    { label: "Ouvrir", run: () => selectButton(master.id) },
    { label: picked.has(master.id) ? "Retirer de la sélection" : "Ajouter à la sélection", run: () => {
      const all = group.every((b) => picked.has(b.id));
      for (const b of group) all ? picked.delete(b.id) : picked.add(b.id);
      renderLibrary();
    } },
    "sep",
    { label: `Supprimer l'icône « ${master.name || "Sans nom"} » (${group.length})`, danger: true, run: () => deleteIds(group.map((b) => b.id)) },
    ...pickedItems(),
  ]);
}

function variantMenu(event: MouseEvent, button: ButtonDoc) {
  const group = groupOf(button.groupId);
  const items: MenuItem[] = [
    { label: "Ouvrir", run: () => selectButton(button.id) },
    { label: "Dupliquer", run: () => {
      selectButton(button.id);
      duplicateSelected();
    } },
    "sep",
    { label: `Supprimer « ${displayName(button)} »`, danger: true, run: () => deleteIds([button.id]) },
  ];
  if (group.length > 1) {
    items.push({ label: `Supprimer toute l'icône (${group.length})`, danger: true, run: () => deleteIds(group.map((b) => b.id)) });
  }
  showMenu(event, [...items, ...pickedItems()]);
}

async function deleteIds(ids: string[]) {
  const buttons = getLibrary().buttons.filter((b) => ids.includes(b.id));
  if (buttons.length === 0) return;
  const what = buttons.length === 1 ? `« ${displayName(buttons[0])} »` : `${buttons.length} déclinaisons`;
  const where = getStorage() === "folder" ? " Les PNG seront aussi retirés de output/." : "";
  if (buttons.length > 1) {
    const ok = await askConfirm({ title: `Supprimer ${what} ?`, message: where.trim(), confirm: "Supprimer" });
    if (!ok) return;
  }
  for (const id of ids) picked.delete(id);
  const removed = structuredClone(buttons);
  removeButtons(ids);
  toast(`${what} supprimé${buttons.length > 1 ? "es" : ""}.`, () => addButtons(removed));
}

/** Liste verticale : vignette, nom modifiable, corbeille. */
function renderVariations() {
  const selected = getSelected();
  byId("identity").hidden = !selected;
  variationList.replaceChildren();
  variationActions.replaceChildren();
  if (!selected) return;
  for (const button of groupOf(selected.groupId)) {
    const on = button.id === selected.id;
    const row = document.createElement("div");
    row.className = `var-row${on ? " is-on" : ""}`;

    const rename = document.createElement("input");
    rename.type = "text";
    rename.className = "var-rename";
    rename.value = button.variant;
    rename.placeholder = "Nom…";
    rename.dataset.id = button.id;
    rename.readOnly = !on;
    rename.setAttribute("list", "variant-names");
    rename.setAttribute("aria-label", "Nom de la déclinaison");
    rename.addEventListener("input", () => {
      updateButton(button.id, (target) => (target.variant = rename.value.trim()), "meta");
    });
    rename.addEventListener("keydown", (event) => {
      if (event.key === "Enter") rename.blur();
    });
    rename.addEventListener("change", () => window.setTimeout(() => {
      if (!variationList.contains(document.activeElement)) renderVariations();
    }, 150));

    const del = document.createElement("button");
    del.type = "button";
    del.className = "var-del";
    del.title = `Supprimer « ${displayName(button)} » (Suppr)`;
    del.setAttribute("aria-label", del.title);
    del.append(icon("trash"));
    del.addEventListener("click", (event) => {
      event.stopPropagation();
      deleteIds([button.id]);
    });

    row.append(buildFace(button, "var"), rename, del);
    row.addEventListener("click", () => {
      if (button.id !== getSelected()?.id) selectButton(button.id);
    });
    row.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      variantMenu(event, button);
    });
    variationList.append(row);
  }
  variationList.querySelector(".is-on")?.scrollIntoView({ block: "nearest" });

  const action = (label: string, run: (event: MouseEvent) => void, title: string) => {
    const b = document.createElement("button");
    b.type = "button";
    b.title = title;
    b.append(icon("plus"), label);
    b.addEventListener("click", run);
    variationActions.append(b);
  };
  const opposite = missingOpposite(selected);
  if (opposite) action(`Créer ${opposite}`, createOpposite, "Mêmes réglages, couleurs opposées");
  action("Ajouter", addVariantMenu, "Ajouter une déclinaison");
}

function createOpposite() {
  const button = getSelected();
  if (!button) return;
  const copy = oppositeButton(button);
  if (!button.variant) {
    updateButton(button.id, (item) => {
      item.variant = oppositeVariantName(copy.variant);
    }, "meta");
  }
  addButtons([copy]);
}

/** Filtre de la planche : nom de déclinaison en minuscules, null = toutes. */
let boardFilter: string | null = null;

function renderBoardFilters(buttons: ButtonDoc[]) {
  const names = new Map<string, { label: string; count: number }>();
  for (const button of buttons) {
    const key = button.variant.trim().toLowerCase();
    const entry = names.get(key) ?? { label: button.variant.trim() || "Sans nom", count: 0 };
    entry.count += 1;
    names.set(key, entry);
  }
  if (boardFilter !== null && !names.has(boardFilter)) boardFilter = null;
  const chip = (key: string | null, label: string, count: number) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = key === boardFilter ? "is-on" : "";
    b.setAttribute("aria-pressed", String(key === boardFilter));
    b.textContent = `${label} (${count})`;
    b.addEventListener("click", () => {
      boardFilter = key;
      renderBoard();
    });
    return b;
  };
  // Light et Dark d'abord, puis les autres par ordre alphabétique
  const rank = (key: string) => (key === "light" ? 0 : key === "dark" ? 1 : 2);
  const sorted = [...names].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
  byId("board-filters").replaceChildren(
    chip(null, "Toutes", buttons.length),
    ...sorted.map(([key, entry]) => chip(key, entry.label, entry.count)),
  );
}

function renderBoard() {
  const all = visibleButtons();
  renderBoardFilters(all);
  const buttons = boardFilter === null ? all : all.filter((b) => b.variant.trim().toLowerCase() === boardFilter);
  const selected = getSelected();
  boardGrid.replaceChildren();
  if (buttons.length === 0) {
    const note = document.createElement("p");
    note.className = "hint";
    note.textContent = "La planche est vide.";
    boardGrid.append(note);
    return;
  }
  for (const button of buttons) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = `board-item${button.id === selected?.id ? " is-on" : ""}`;
    const label = document.createElement("span");
    label.className = "board-name";
    label.dataset.label = button.id;
    label.textContent = displayName(button);
    item.append(buildFace(button, "big"), label);
    item.addEventListener("click", () => selectButton(button.id));
    item.addEventListener("dblclick", () => setView("edit"));
    boardGrid.append(item);
  }
}

function renderInspector() {
  inspector.replaceChildren();
  stageHead.replaceChildren();
  const button = getSelected();
  if (!button) {
    const note = document.createElement("p");
    note.className = "hint";
    note.textContent = "Importe une icône pour régler le fond, la taille, l'alignement et les couleurs.";
    inspector.append(note);
    return;
  }

  const nameField = document.createElement("label");
  nameField.className = "field";
  nameField.classList.add("name-field");
  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.value = button.name;
  nameInput.addEventListener("input", () => {
    updateGroup(button.groupId, (item) => {
      item.name = nameInput.value;
    }, "meta");
  });
  nameInput.placeholder = "Nom de l'icône";
  nameInput.title = "Renommer l'icône (toutes les déclinaisons)";
  nameInput.setAttribute("aria-label", "Nom de l'icône");
  nameField.append(nameInput);


  const bgTitle = document.createElement("h3");
  bgTitle.textContent = "Fond";
  const bgState = document.createElement("span");
  bgState.id = "bg-state";
  bgState.className = "bg-state";
  bgTitle.append(bgState);
  const swatches = document.createElement("div");
  swatches.className = "swatches";
  for (const preset of [...PRESETS].sort((a, b) => Number(a.value !== null) - Number(b.value !== null))) {
    const swatch = document.createElement("button");
    swatch.type = "button";
    swatch.className = `swatch${preset.value == null ? " clear" : ""}`;
    swatch.title = preset.name;
    swatch.dataset.bg = preset.value?.toLowerCase() ?? "none";
    if (preset.value) swatch.style.background = preset.value;
    swatch.addEventListener("click", () => {
      updateButton(button.id, (item) => {
        item.background = preset.value;
      }, "paint");
    });
    swatches.append(swatch);
  }
  const bgRow = document.createElement("div");
  bgRow.className = "row";
  const bgInput = colorField(button.background ?? "#141414", (hex) => {
    updateButton(button.id, (item) => {
      item.background = hex;
    }, "paint");
  }, "bg-color");
  const bgLabel = document.createElement("span");
  bgLabel.className = "muted";
  bgLabel.textContent = "Couleur perso";
  bgRow.append(bgInput, bgLabel);

  const sizeTitle = document.createElement("h3");
  sizeTitle.textContent = "Taille de l'icône";
  const scaleRow = slider("scale", "scale-out", 12, 400, Math.round(button.scale * 100), (value) => {
    const scale = clampScale(value / 100);
    updateButton(button.id, (item) => {
      const next = clampCenter(item.x, item.y, scale);
      item.scale = scale;
      if (scale <= 1) rememberDefault({ scale });
      item.x = next.x;
      item.y = next.y;
    }, "geometry");
  });

  const rotTitle = document.createElement("h3");
  rotTitle.textContent = "Rotation";
  const rotRow = slider("rotation", "rotation-out", -180, 180, Math.round(button.rotation), (value) => {
    updateButton(button.id, (item) => {
      item.rotation = value;
    }, "geometry");
  }, "°");
  const marginTitle = document.createElement("h3");
  marginTitle.textContent = "Marge";
  const marginRow = slider("margin", "margin-out", 0, 20, Math.round(button.margin * 100), (value) => {
    updateButton(button.id, (item) => {
      item.margin = value / 100;
      rememberDefault({ margin: item.margin });
      const next = clampCenter(item.x, item.y, item.scale);
      item.x = next.x;
      item.y = next.y;
    }, "geometry");
  });

  const snapLabel = document.createElement("label");
  snapLabel.className = "check";
  const snapInput = document.createElement("input");
  snapInput.id = "snap";
  snapInput.type = "checkbox";
  snapInput.checked = button.snap;
  snapInput.addEventListener("change", () => {
    updateButton(button.id, (item) => {
      item.snap = snapInput.checked;
      rememberDefault({ snap: item.snap });
    }, "geometry");
  });
  snapLabel.append(snapInput, document.createTextNode("Magnétisme"));

  const alignTitle = document.createElement("h3");
  alignTitle.textContent = "Alignement";
  const align = document.createElement("div");
  align.id = "align";
  align.className = "align-grid";
  for (const slot of SLOTS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.h = slot.h;
    btn.dataset.v = slot.v;
    btn.title = slot.label;
    btn.setAttribute("aria-label", slot.label);
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.left = slot.h === "start" ? "7px" : slot.h === "center" ? "14px" : "21px";
    dot.style.top = slot.v === "start" ? "7px" : slot.v === "center" ? "14px" : "21px";
    btn.append(dot);
    btn.addEventListener("click", () => {
      const spot = place(getSelected()?.scale ?? button.scale, getSelected()?.margin ?? button.margin, slot.h, slot.v);
      updateButton(button.id, (item) => {
        item.x = spot.x;
        item.y = spot.y;
      }, "geometry");
    });
    align.append(btn);
  }

  const colorTitle = document.createElement("h3");
  colorTitle.textContent = "Couleur";
  const colors = document.createElement("div");
  colors.id = "colors";
  const contrast = document.createElement("p");
  contrast.id = "contrast";
  contrast.className = "hint warn";

  if (button.asset.type === "svg") {
    const info = extractColors(button.asset.svg);
    const actions = document.createElement("div");
    actions.className = "row";
    actions.append(
      colorAction("Blanc", "#ffffff"),
      colorAction("Noir", "#000000"),
      colorAction("D'origine", null),
    );
    colors.append(actions);
    for (const color of info.colors) {
      const row = document.createElement("div");
      row.className = "color-row";
      const current = button.colorMap[color] ?? (color === "currentcolor" ? "#000000" : color);
      const label = document.createElement("span");
      label.className = "muted";
      label.textContent = color === "currentcolor" ? "Couleur de l'icône" : `Origine ${color}`;
      const input = colorField(current, (hex) => {
        updateButton(button.id, (item) => {
          item.colorMap = { ...item.colorMap, [color]: hex };
        }, "paint");
        const reset = document.getElementById("colors-reset") as HTMLButtonElement | null;
        if (reset) reset.disabled = false;
      });
      input.dataset.key = color;
      row.append(input, label);
      colors.append(row);
    }
  } else {
    const row = document.createElement("label");
    row.className = "check";
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = Boolean(button.solid);
    let solid = button.solid ?? "#ffffff";
    const input = colorField(solid, (hex) => {
      solid = hex;
      if (!check.checked) return;
      updateButton(button.id, (item) => {
        item.solid = hex;
      }, "paint");
    });
    input.setDisabled(!button.solid);
    check.addEventListener("change", () => {
      input.setDisabled(!check.checked);
      updateButton(button.id, (item) => {
        item.solid = check.checked ? solid : null;
      }, "paint");
    });
    row.append(check, document.createTextNode("Aplatir en une couleur"));
    colors.append(row, input);
  }

  const section = (...nodes: Node[]) => {
    const box = document.createElement("section");
    box.className = "section";
    box.append(...nodes);
    return box;
  };
  stageHead.append(nameField);
  const strokeCard: HTMLElement[] = [];
  {
    const usable = button.asset.type === "svg" && hasStroke(button.asset.svg);
    const source = button.asset.type === "svg" ? button.asset.svg : "";
    const heading = document.createElement("h3");
    heading.textContent = "Épaisseur du trait";
    const original = Number(/stroke-width\s*[=:]\s*["']?([\d.]+)/.exec(source)?.[1] ?? 1);
    const range = document.createElement("input");
    range.type = "range";
    range.min = "0.25";
    range.max = String(Math.max(4, original * 2));
    range.step = "0.05";
    range.value = String(button.strokeWidth ?? original);
    const out = document.createElement("output");
    out.textContent = range.value;
    // même épaisseur pour toutes les déclinaisons (Light, Dark…)
    const apply = (value: number | null) => {
      out.textContent = String(value ?? original);
      updateGroup(button.groupId, (item) => (item.strokeWidth = value), "paint");
      setPref("strokeWidth", value);
    };
    const halves: [number[], number] = [[0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4], 0.11];
    range.addEventListener("input", () => {
      range.value = String(magnet(Number(range.value), halves));
      apply(Number(range.value));
    });
    range.addEventListener("dblclick", () => {
      range.value = String(original);
      apply(null);
    });
    range.disabled = !usable;
    range.title = usable ? "Double-clic : épaisseur d'origine" : "Cette icône n'est pas faite de traits.";
    if (!usable) out.textContent = "—";
    const row = document.createElement("div");
    row.className = "slider-row";
    row.append(ticks(range, [halves[0].filter((v) => v <= Number(range.max)), 0]), out);
    const card = section(heading, row);
    card.classList.toggle("is-off", !usable);
    strokeCard.push(card);
  }
  colors.classList.add("color-zone");
  inspector.append(
    ...strokeCard,
    section(colorTitle, colors, contrast),
    section(bgTitle, swatches, bgRow),
    section(sizeTitle, scaleRow, rotTitle, rotRow),
    section(alignTitle, align, marginTitle, marginRow, snapLabel),
  );
  hydrateIcons(inspector);
  const reset = document.getElementById("colors-reset") as HTMLButtonElement | null;
  if (reset) reset.disabled = Object.keys(button.colorMap).length === 0;
  syncReadouts(button);
}

function colorAction(label: string, value: string | null): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  if (value == null) button.id = "colors-reset";
  button.addEventListener("click", () => setSvgColors(value));
  return button;
}

function setSvgColors(value: string | null) {
  const button = getSelected();
  if (!button || button.asset.type !== "svg") return;
  const colors = extractColors(button.asset.svg).colors;
  updateButton(button.id, (item) => {
    if (value == null) item.colorMap = {};
    else {
      const map: Record<string, string> = {};
      for (const color of colors) map[color] = value;
      item.colorMap = map;
    }
  }, "paint");
  document.querySelectorAll<ColorFieldEl>("#colors .cp-field").forEach((field) => {
    const key = field.dataset.key ?? "";
    if (!key) return;
    field.setColor(value ?? (key === "currentcolor" ? "#000000" : key));
  });
  const reset = document.getElementById("colors-reset") as HTMLButtonElement | null;
  if (reset) reset.disabled = value == null;
}

/** Points d'accroche des curseurs : [valeurs, distance d'attraction]. */
const MAGNETS: Record<string, [number[], number]> = {
  scale: [[62, 100, 150, 200, 300, 400], 4],
  margin: [[0, 5, 8, 10, 15, 20], 0.6],
  rotation: [[-180, -135, -90, -45, 0, 45, 90, 135, 180], 7],
};

function magnet(value: number, spec?: [number[], number]): number {
  if (!spec || getSelected()?.snap === false) return value;
  return spec[0].find((target) => Math.abs(target - value) <= spec[1]) ?? value;
}

/** Curseur avec des repères visibles aux points d'accroche. */
function ticks(input: HTMLInputElement, spec?: [number[], number]): HTMLElement {
  const wrap = document.createElement("span");
  wrap.className = "ticked";
  wrap.append(input);
  const min = Number(input.min), max = Number(input.max);
  for (const target of spec?.[0] ?? []) {
    const mark = document.createElement("i");
    mark.style.setProperty("--at", String((target - min) / (max - min)));
    wrap.append(mark);
  }
  return wrap;
}

function slider(id: string, outId: string, min: number, max: number, value: number, onInput: (value: number) => void, unit = " %"): HTMLElement {
  const row = document.createElement("div");
  row.className = "slider-row";
  const input = document.createElement("input");
  input.id = id;
  input.type = "range";
  input.min = String(min);
  input.max = String(max);
  input.value = String(value);
  const output = document.createElement("output");
  output.id = outId;
  output.textContent = `${value}${unit}`;
  input.addEventListener("input", () => {
    const value = magnet(Number(input.value), MAGNETS[id]);
    input.value = String(value);
    onInput(value);
  });
  row.append(ticks(input, MAGNETS[id]), output);
  return row;
}

/** Sélection d'abord (avec ses déclinaisons), puis le reste de la banque. */
function refreshDeck() {
  const selected = getSelected();
  const first = selected ? groupOf(selected.groupId) : [];
  const rest = visibleGroups().flat().filter((b) => b.groupId !== selected?.groupId);
  void renderDeck(byId("deck-grid"), [...first, ...rest], (index, event) => {
    const choose = (value: string | null) => () => {
      setKey(index, value);
      refreshDeck();
    };
    showMenu(event, [
      { label: "Automatique", run: choose(null) },
      { label: "Touche vide", run: choose("") },
      "sep",
      ...getLibrary().buttons.map((b) => ({ label: displayName(b), run: choose(b.id) })),
    ]);
  });
}

const VARIANT_IDEAS = ["Light", "Dark", "On", "Off", "Actif", "Survol", "Désactivé"];

type Defaults = { scale?: number; margin?: number; snap?: boolean };

function rememberDefault(patch: Defaults) {
  setPref("defaults", { ...getPref<Defaults>("defaults", {}), ...patch });
}

/** Ajoute des icônes neuves, avec leur version Light/Dark si le réglage le demande. */
function addIcons(created: ButtonDoc[]) {
  const auto = getPref("autoOpposite", false);
  // une photo (PNG, JPEG) inversée deviendrait un aplat : SVG seulement
  addButtons(created.flatMap((b) => (auto && b.asset.type === "svg" ? [b, oppositeButton(b)] : [b])));
}

/** Une nouvelle icône reprend les derniers réglages choisis. */
function withDefaults(button: ButtonDoc): ButtonDoc {
  const saved = getPref<Defaults>("defaults", {});
  button.scale = saved.scale ?? button.scale;
  button.margin = saved.margin ?? button.margin;
  button.snap = saved.snap ?? button.snap;
  const stroke = getPref<number | null>("strokeWidth", null);
  if (stroke != null && button.asset.type === "svg" && hasStroke(button.asset.svg)) button.strokeWidth = stroke;
  return button;
}

function addVariant(name: string) {
  const button = getSelected();
  if (!button) return;
  const copy = duplicateButton(button, 0);
  copy.variant = name || "Nouvelle";
  addButtons([copy]);
  if (!name) {
    const input = variationList.querySelector<HTMLInputElement>(`.var-rename[data-id="${CSS.escape(copy.id)}"]`);
    input?.focus();
    input?.select();
  }
}

function addVariantMenu(event: MouseEvent) {
  const button = getSelected();
  if (!button) return;
  const used = new Set(groupOf(button.groupId).map((b) => b.variant.toLowerCase()));
  const opposite = missingOpposite(button);
  showMenu(event, [
    // le nom libre d'abord ; la nouvelle déclinaison copie celle qui est ouverte
    { label: "Nom personnalisé…", run: () => addVariant("") },
    "sep",
    ...VARIANT_IDEAS.filter((name) => !used.has(name.toLowerCase())).map((name) => ({
      label: name === opposite ? `${name} (couleurs opposées)` : name,
      run: () => (name === opposite ? createOpposite() : addVariant(name)),
    })),
  ]);
}

function exportCard(button: ButtonDoc): HTMLElement {
  const wrap = document.createElement("div");
  const heading = document.createElement("h3");
  heading.textContent = "Exporter à la main";
  const size = document.createElement("select");
  size.title = "Taille du PNG";
  for (const px of [72, 80, 96, 144, 288, 512]) size.add(new Option(`${px} px`, String(px)));
  size.value = String(getPref("exportSize", 288));
  size.addEventListener("change", () => setPref("exportSize", Number(size.value)));
  const base = [button.name, button.variant].filter(Boolean).map(fileSlug).join("-");
  const action = (label: string, ext: string, make: () => Promise<Blob>) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.addEventListener("click", () => {
      const current = getSelected();
      const name = current ? [current.name, current.variant].filter(Boolean).map(fileSlug).join("-") : base;
      saveAs(`${name}.${ext}`, make)
        .then((done) => done && toast(`${label} exporté.`))
        .catch(() => toast("Export impossible."));
    });
    return b;
  };
  const row = document.createElement("div");
  row.className = "row export-row";
  row.append(
    size,
    action("PNG", "png", () => renderButtonPng(getSelected() ?? button, Number(size.value), true)),
    action("SVG", "svg", () => renderButtonSvg(getSelected() ?? button)),
  );
  wrap.append(heading, row);
  return wrap;
}

function applyView() {
  editorView.hidden = view !== "edit";
  boardView.hidden = view !== "board";
  viewEdit.classList.toggle("is-on", view === "edit");
  viewBoard.classList.toggle("is-on", view === "board");
  byId("view-deck").classList.toggle("is-on", view === "deck");
  byId("deck-view").hidden = view !== "deck";
  if (view === "deck") refreshDeck();
}

function setView(next: "edit" | "board" | "deck") {
  view = next;
  setPref("view", next);
  applyView();
  if (view === "board") renderBoard();
}

function renderAll() {
  renderLibrary();
  renderVariations();
  renderBoard();
  renderInspector();
  syncStage();
  syncExportButton();
  applyView();
}

function onChange(reason: ChangeReason) {
  const button = getSelected();
  if (reason === "geometry" && button) {
    for (const item of groupOf(button.groupId)) syncFaces(item);
    syncReadouts(button);
    return;
  }
  if (reason === "paint" && button) {
    for (const item of groupOf(button.groupId)) {
      syncFaces(item);
      syncArt(item);
    }
    syncReadouts(button);
    return;
  }
  if (reason === "meta" && button) {
    for (const item of groupOf(button.groupId)) {
      document.querySelectorAll<HTMLElement>(`[data-label="${CSS.escape(item.id)}"]`).forEach((node) => {
        node.textContent = displayName(item);
      });
      const field = variationList.querySelector<HTMLInputElement>(`.var-rename[data-id="${CSS.escape(item.id)}"]`);
      if (field && field !== document.activeElement) field.value = item.variant;
      document.querySelectorAll<HTMLElement>(`[data-variant="${CSS.escape(item.id)}"]`).forEach((node) => {
        node.textContent = item.variant || "—";
      });
    }
    document.querySelectorAll<HTMLElement>(`[data-group="${CSS.escape(button.groupId)}"]`).forEach((node) => {
      node.textContent = button.name || "Sans nom";
    });
    return;
  }
  renderAll();
}

function duplicateSelected() {
  const button = getSelected();
  if (!button) return;
  const siblings = getLibrary().buttons.filter((item) => item.groupId === button.groupId).length;
  addButtons([duplicateButton(button, siblings)]);
}

function deleteSelected() {
  if (picked.size > 0) {
    deleteIds([...picked]);
    return;
  }
  const button = getSelected();
  if (button) deleteIds([button.id]);
}

async function importFiles(files: File[]) {
  const created: ButtonDoc[] = [];
  for (const file of files) {
    try {
      const asset = await readAsset(file);
      const made = createButton(asset);
      created.push(withDefaults(made.button));
    } catch (err) {
      toast(err instanceof Error ? err.message : "Import impossible.");
    }
  }
  if (created.length === 0) return;
  addIcons(created);
  if (view === "board") view = "edit";
  const todo = missingOpposite(created[0]);
  toast(created.length > 1 ? `${created.length} icônes ajoutées.` : todo ? `Nomme l'icône, puis « Créer ${todo} ».` : "Nomme l'icône : Light et Dark sont prêtes.");
}

async function importClipboard() {
  const files: File[] = [];
  try {
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const type = item.types.find((entry) => entry.startsWith("image/"));
      if (!type) continue;
      const blob = await item.getType(type);
      const ext = type === "image/svg+xml" ? "svg" : (type.split("/")[1] ?? "png");
      files.push(new File([blob], `presse-papiers.${ext}`, { type }));
    }
  } catch {
    /* le collage clavier reste disponible */
  }
  if (files.length === 0) {
    try {
      const text = await navigator.clipboard.readText();
      if (text.includes("<svg")) files.push(new File([text], "presse-papiers.svg", { type: "image/svg+xml" }));
    } catch {
      toast("Colle avec Ctrl+V : le navigateur bloque la lecture directe du presse-papiers.");
      return;
    }
  }
  if (files.length === 0) {
    toast("Rien à coller. Copie une image ou le code SVG.");
    return;
  }
  await importFiles(files);
}

function filesFromList(listLike: FileList | DataTransferItemList | null): File[] {
  if (!listLike) return [];
  const files: File[] = [];
  for (const item of listLike) {
    if (item instanceof File) files.push(item);
  }
  return files;
}

function pointOf(event: MouseEvent): { x: number; y: number; px: number } {
  const rect = stage.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / rect.width,
    y: (event.clientY - rect.top) / rect.height,
    px: rect.width,
  };
}

function normAngle(deg: number): number {
  let a = ((deg + 180) % 360 + 360) % 360 - 180;
  if (a === -180) a = 180;
  return Math.round(a * 10) / 10;
}

/** Chemin de chaque bouton dans export/ : un dossier par icône, un fichier par déclinaison. */
function exportPaths(): Map<string, string> {
  const groups = new Map<string, ButtonDoc[]>();
  const all = [...getLibrary().buttons].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  for (const button of all) {
    const list = groups.get(button.groupId) ?? [];
    list.push(button);
    groups.set(button.groupId, list);
  }
  const usedFolders = new Set<string>();
  const out = new Map<string, string>();
  for (const group of groups.values()) {
    const slug = fileSlug(group[0].name);
    let folder = slug;
    let n = 2;
    while (usedFolders.has(folder)) folder = `${slug}-${n++}`;
    usedFolders.add(folder);
    const usedFiles = new Set<string>();
    for (const button of group) {
      const base = button.variant ? `${folder}-${fileSlug(button.variant)}` : folder;
      let file = base;
      let k = 2;
      while (usedFiles.has(file)) file = `${base}-${k++}`;
      usedFiles.add(file);
      out.set(button.id, `${folder}/${file}.png`);
    }
  }
  return out;
}

function exportSig(button: ButtonDoc, path: string): string {
  const asset = button.asset.type === "svg" ? button.asset.svg : button.asset.dataUrl;
  return hashText(
    JSON.stringify([...(button.strokeWidth == null ? [] : [button.strokeWidth]), path, EXPORT_SIZE, button.background, button.scale, button.x, button.y, button.rotation, button.flipX, button.flipY, button.solid, button.colorMap, hashText(asset)]),
  );
}

const EXPORT_SIZE = 288;

function pendingCount(): number {
  const paths = exportPaths();
  return getLibrary().buttons.filter((b) => b.exportSig !== exportSig(b, paths.get(b.id) ?? "")).length;
}

function syncExportButton() {
  if (exportRunning) return;
  const folder = getStorage() === "folder";
  const pending = getLibrary().buttons.length === 0 ? 0 : pendingCount();
  btnExport.disabled = !folder && getLibrary().buttons.length === 0;
  btnExport.classList.toggle("is-dirty", folder && pending > 0);
  btnExport.classList.toggle("is-clean", folder && pending === 0 && getLibrary().buttons.length > 0);
  exportLabel.textContent = !folder ? "Télécharger (zip)" : pending > 0 ? `Enregistrer (${pending})` : "Enregistré ✓";
}

function scheduleExport() {
  window.clearTimeout(exportTimer);
  if (getStorage() !== "folder" || !getPref("autoSave", true)) return;
  exportTimer = window.setTimeout(() => void runExport(false), 1200);
}

async function runExport(manual: boolean) {
  if (getStorage() !== "folder") {
    if (!manual || getLibrary().buttons.length === 0) return;
    const paths = exportPaths();
    const entries: { name: string; blob: Blob }[] = [];
    for (const button of getLibrary().buttons) {
      entries.push({ name: paths.get(button.id) ?? `${button.id}.png`, blob: await renderButtonPng(button, EXPORT_SIZE, true) });
    }
    downloadBlob(await zipBlobs(entries), "icon-studio.zip");
    return;
  }
  if (exportRunning) {
    exportAgain = true;
    return;
  }
  window.clearTimeout(exportTimer);
  exportRunning = true;
  exportLabel.textContent = "Enregistrement…";
  try {
    const existing = await listExported();
    if (!existing) throw new Error("Le serveur de l'outil est fermé ou ancien : ferme la fenêtre de le lanceur DEMARRER Icon Studio, relance-le, puis recharge la page.");
    const paths = exportPaths();
    const entries: { name: string; blob: Blob }[] = [];
    const done: { id: string; sig: string }[] = [];
    for (const button of getLibrary().buttons) {
      const path = paths.get(button.id) ?? "";
      const sig = exportSig(button, path);
      if (button.exportSig === sig && existing.has(path)) continue;
      entries.push({ name: path, blob: await renderButtonPng(button, EXPORT_SIZE, true) });
      done.push({ id: button.id, sig });
    }
    const keep = [...paths.values()];
    const stale = [...existing].some((p) => !keep.includes(p));
    if (entries.length > 0 || stale) {
      const where = await writeExport(keep, entries);
      for (const item of done) silentUpdate(item.id, (b) => (b.exportSig = item.sig));
      statusSave.textContent = entries.length ? `${entries.length} PNG mis à jour dans ${where}` : `Anciens PNG retirés de ${where}`;
      if (manual) toast(entries.length ? `${entries.length} PNG enregistré${entries.length > 1 ? "s" : ""} dans ${where}` : "Export nettoyé.");
    } else if (manual) {
      toast("Tout est déjà à jour.");
    }
  } catch (err) {
    toast(err instanceof Error ? err.message : "Export impossible.");
  } finally {
    exportRunning = false;
    syncExportButton();
    if (exportAgain) {
      exportAgain = false;
      scheduleExport();
    }
  }
}

function editSelected(mutate: (button: ButtonDoc) => void) {
  const button = getSelected();
  if (button) updateButton(button.id, mutate, "geometry");
}

function flip(axis: "flipX" | "flipY") {
  editSelected((b) => (b[axis] = !b[axis]));
}

function bindTools() {
  const on = (id: string, fn: () => void) => byId(id).addEventListener("click", fn);
  on("tool-rot-left", () => editSelected((b) => (b.rotation = normAngle(b.rotation - 90))));
  on("tool-rot-right", () => editSelected((b) => (b.rotation = normAngle(b.rotation + 90))));
  on("tool-flip-x", () => flip("flipX"));
  on("tool-flip-y", () => flip("flipY"));
  on("tool-center", () => editSelected((b) => {
    b.x = 0.5;
    b.y = 0.5;
  }));
  on("tool-reset", () => editSelected((b) => {
    Object.assign(b, { x: 0.5, y: 0.5, scale: 0.62, rotation: 0, flipX: false, flipY: false });
  }));
  const openEditor = setupEditor();
  on("tool-draw", () => {
    const button = getSelected();
    if (!button || button.asset.type !== "svg") return;
    const shown = button.strokeWidth == null ? button.asset.svg : withStrokeWidth(button.asset.svg, button.strokeWidth);
    openEditor(shown, (svg) => {
      // le dessin est commun à toutes les déclinaisons
      updateGroup(button.groupId, (item) => {
        if (item.asset.type === "svg") item.asset = { ...item.asset, svg };
        item.strokeWidth = null;
      }, "structure");
    });
  });
  const drawNew = () =>
    openEditor(BLANK_SVG, (svg) => {
      const made = createButton({ type: "svg", name: "dessin.svg", svg });
      made.button.name = "Mon dessin";
      withDefaults(made.button);
      made.button.strokeWidth = null;
      view = "edit";
      addIcons([made.button]);
    });
  const exportDialog = byId<HTMLDialogElement>("export-dialog");
  on("btn-export-manual", () => {
    const button = getSelected();
    if (!button) return toast("Aucune icône à exporter.");
    const heading = document.createElement("p");
    heading.className = "hint";
    heading.textContent = displayName(button);
    byId("export-body").replaceChildren(exportCard(button), heading);
    exportDialog.showModal();
  });
  const openLucide = setupLucide((name, svg, strokeWidth) => {
    const made = createButton({ type: "svg", name: `${name}.svg`, svg });
    made.button.name = name;
    withDefaults(made.button);
    made.button.strokeWidth = strokeWidth === 2 ? null : strokeWidth;
    view = "edit";
    addIcons([made.button]);
  });
  btnLucide.addEventListener("click", openLucide);
  btnNew.addEventListener("click", (event) => {
    showMenu(event, [
      { label: "Depuis un catalogue d'icônes", run: openLucide },
      { label: "Dessiner une icône", run: drawNew },
      { label: "Importer un fichier…", run: () => fileInput.click() },
      { label: "Coller", run: () => void importClipboard() },
    ]);
  });
  window.addEventListener("keydown", (event) => {
    if (typingTarget(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
    if (document.querySelector("dialog[open]")) return;
    const key = event.key.toLowerCase();
    if (key === "l") {
      event.preventDefault();
      openLucide();
    } else if (key === "h") flip("flipX");
    else if (key === "v") flip("flipY");
  });
}

function bind() {
  hydrateIcons();
  bindTools();
  btnImport.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    const files = filesFromList(fileInput.files);
    fileInput.value = "";
    void importFiles(files);
  });
  btnPaste.addEventListener("click", () => void importClipboard());
  byId("view-deck").addEventListener("click", () => setView("deck"));
  byId("deck-reset").addEventListener("click", () => {
    resetKeys();
    refreshDeck();
  });
  byId<HTMLInputElement>("deck-glass").addEventListener("change", (event) => {
    const on = (event.target as HTMLInputElement).checked;
    byId("deck-view").classList.toggle("no-glass", !on);
    setPref("deckGlass", on);
  });
  viewEdit.addEventListener("click", () => setView("edit"));
  viewBoard.addEventListener("click", () => setView("board"));
  btnExport.addEventListener("click", () => void runExport(true));
  pickClear.addEventListener("click", () => {
    picked.clear();
    renderLibrary();
  });
  pickDelete.addEventListener("click", () => deleteIds([...picked]));
  document.addEventListener("pointerdown", (event) => {
    if (!ctxMenu.hidden && !ctxMenu.contains(event.target as Node)) hideMenu();
  });
  window.addEventListener("blur", hideMenu);
  window.addEventListener("resize", hideMenu);
  empty.addEventListener("click", () => fileInput.click());
  btnHelp.addEventListener("click", () => helpDialog.showModal());
  bindSettings();
  search.addEventListener("input", () => {
    query = search.value;
    renderLibrary();
    renderBoard();
  });
  window.addEventListener("paste", (event) => {
    if (typingTarget(event.target)) return;
    const data = event.clipboardData;
    if (!data) return;
    const files: File[] = [];
    for (const item of data.items) {
      if (item.kind !== "file") continue;
      const file = item.getAsFile();
      if (file) files.push(file);
    }
    const text = data.getData("text/plain");
    if (files.length === 0 && text.includes("<svg")) files.push(new File([text], "presse-papiers.svg", { type: "image/svg+xml" }));
    if (files.length === 0) return;
    event.preventDefault();
    void importFiles(files);
  });

  let dragDepth = 0;
  window.addEventListener("dragenter", (event) => {
    if (![...(event.dataTransfer?.types ?? [])].includes("Files")) return;
    event.preventDefault();
    dragDepth += 1;
    drop.hidden = false;
  });
  window.addEventListener("dragover", (event) => {
    if (![...(event.dataTransfer?.types ?? [])].includes("Files")) return;
    event.preventDefault();
  });
  window.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) drop.hidden = true;
  });
  window.addEventListener("drop", (event) => {
    dragDepth = 0;
    drop.hidden = true;
    const files = filesFromList(event.dataTransfer?.files ?? null);
    if (files.length === 0) return;
    event.preventDefault();
    void importFiles(files);
  });

  watchGestures();
  window.addEventListener("keydown", (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    // un champ de texte garde son propre annuler, et l'éditeur de dessin le sien
    const field = event.target;
    if (field instanceof HTMLTextAreaElement || (field instanceof HTMLInputElement && (field.type === "text" || field.type === "search") && !field.readOnly)) return;
    if (document.querySelector("dialog[open]")) return;
    event.preventDefault();
    const forward = key === "y" || event.shiftKey;
    hideMenu();
    const done = forward ? redo() : undo();
    toast(done ? (forward ? "Rétabli." : "Annulé.") : forward ? "Rien à rétablir." : "Rien à annuler.");
  });
  window.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      void runExport(true);
      return;
    }
    const button = getSelected();
    if (!button || typingTarget(event.target) || document.querySelector("dialog[open]")) return;
    if (event.key === "Escape") {
      hideMenu();
      if (picked.size) {
        picked.clear();
        renderLibrary();
      }
      setActive(false);
      return;
    }
    if (event.key === "Delete") {
      event.preventDefault();
      deleteSelected();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "d") {
      event.preventDefault();
      if (missingOpposite(button)) createOpposite();
      else duplicateSelected();
      return;
    }
    const dirs: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const dir = dirs[event.key];
    if (!dir) return;
    event.preventDefault();
    const step = (event.shiftKey ? 8 : 1) / 288;
    const next = clampCenter(button.x + dir[0] * step, button.y + dir[1] * step, button.scale);
    updateButton(button.id, (item) => {
      item.x = next.x;
      item.y = next.y;
    }, "geometry");
    showGuides(null, null);
  });

  clip.addEventListener("pointermove", (event) => {
    const button = getSelected();
    clip.classList.toggle("is-hover", Boolean(button && !drag && hitIcon(button, pointOf(event))));
  });
  // molette sur l'icône sélectionnée : zoom autour du pointeur
  clip.addEventListener(
    "wheel",
    (event) => {
      const button = getSelected();
      if (!button || !active) return;
      event.preventDefault();
      const point = pointOf(event);
      const scale = clampScale(button.scale * Math.exp(-event.deltaY * 0.0012));
      const ratio = scale / button.scale;
      const next = clampCenter(point.x + (button.x - point.x) * ratio, point.y + (button.y - point.y) * ratio, scale);
      updateButton(button.id, (item) => {
        item.scale = scale;
        item.x = next.x;
        item.y = next.y;
      }, "geometry");
    },
    { passive: false },
  );
  clip.addEventListener("pointerdown", (event) => {
    const button = getSelected();
    if (!button || event.button !== 0) return;
    const point = pointOf(event);
    if (!hitIcon(button, point)) {
      setActive(false);
      return;
    }
    setActive(true);
    drag = { kind: "move", dx: button.x - point.x, dy: button.y - point.y };
    clip.setPointerCapture(event.pointerId);
  });
  handle.addEventListener("pointerdown", (event) => {
    if (!getSelected() || event.button !== 0) return;
    event.stopPropagation();
    drag = { kind: "resize", dx: 0, dy: 0 };
    handle.setPointerCapture(event.pointerId);
  });
  rotator.addEventListener("pointerdown", (event) => {
    if (!getSelected() || event.button !== 0) return;
    event.stopPropagation();
    drag = { kind: "rotate", dx: 0, dy: 0 };
    rotator.setPointerCapture(event.pointerId);
  });
  document.addEventListener("pointerdown", (event) => {
    const target = event.target as Node;
    if (stage.contains(target) || inspector.contains(target) || toolbar.contains(target)) return;
    setActive(false);
  });
  window.addEventListener("pointermove", (event) => {
    if (!drag) return;
    const button = getSelected();
    if (!button) return;
    const point = pointOf(event);
    if (drag.kind === "move") {
      let x = point.x + drag.dx;
      let y = point.y + drag.dy;
      let vertical: number | null = null;
      let horizontal: number | null = null;
      if (button.snap) {
        const snapped = snapCenter(x, y, button.scale, button.margin, point.px);
        x = snapped.x;
        y = snapped.y;
        vertical = snapped.verticalLine;
        horizontal = snapped.horizontalLine;
      }
      const next = clampCenter(x, y, button.scale);
      showGuides(vertical, horizontal);
      updateButton(button.id, (item) => {
        item.x = next.x;
        item.y = next.y;
      }, "geometry");
      return;
    }
    if (drag.kind === "rotate") {
      let angle = (Math.atan2(point.y - button.y, point.x - button.x) * 180) / Math.PI + 90;
      if (event.shiftKey) angle = Math.round(angle / 15) * 15;
      else {
        const near = Math.round(angle / 45) * 45;
        angle = Math.abs(angle - near) < 4 ? near : Math.round(angle);
      }
      const value = normAngle(angle);
      updateButton(button.id, (item) => {
        item.rotation = value;
      }, "geometry");
      return;
    }
    const scale = clampScale(Math.hypot(point.x - button.x, point.y - button.y) * Math.SQRT2);
    const next = clampCenter(button.x, button.y, scale);
    updateButton(button.id, (item) => {
      item.scale = scale;
      item.x = next.x;
      item.y = next.y;
    }, "geometry");
  });
  window.addEventListener("pointerup", () => {
    if (!drag) return;
    drag = null;
    showGuides(null, null);
  });
}

const SETTINGS = { autoOpposite: false, linkVariants: false, autoSave: true, showMargin: true };

function bindSettings() {
  const dialog = byId<HTMLDialogElement>("settings-dialog");
  const boxes = [...dialog.querySelectorAll<HTMLInputElement>("input[data-pref]")];
  byId("btn-settings").addEventListener("click", () => {
    for (const box of boxes) {
      const key = box.dataset.pref as keyof typeof SETTINGS;
      box.checked = getPref(key, SETTINGS[key]);
    }
    dialog.showModal();
  });
  for (const box of boxes) {
    box.addEventListener("change", () => {
      setPref(box.dataset.pref ?? "", box.checked);
      const button = getSelected();
      if (button) safe.hidden = marginHidden(button);
      if (box.dataset.pref === "autoSave") scheduleExport();
    });
  }
}

async function boot() {
  bind();
  try {
    const loaded = await loadLibrary();
    statusStorage.textContent =
      loaded.storage === "folder"
        ? "Banque enregistrée dans app/banque/."
        : "Banque gardée dans ce navigateur. Ouvre l'outil avec le lanceur DEMARRER Icon Studio pour l'enregistrer sur la clé.";
    onSaved(() => {
      statusSave.textContent = "Banque enregistrée";
      syncExportButton();
      scheduleExport();
    });
    initState(loaded.library, loaded.storage, onChange, (text) => {
      statusSave.textContent = text;
    });
    statusSave.textContent = "Prêt";
    byId<HTMLInputElement>("deck-glass").checked = getPref("deckGlass", true);
    byId("deck-view").classList.toggle("no-glass", !getPref("deckGlass", true));
    view = getPref<typeof view>("view", "edit");
    applyView();
    if (view === "board") renderBoard();
    scheduleExport();
  } catch (err) {
    const storage = err instanceof LibraryFormatError ? err.storage : "browser";
    statusStorage.textContent =
      storage === "folder"
        ? "Banque illisible. Elle sera copiée en .bak au prochain enregistrement."
        : "Banque du navigateur illisible. Elle sera remplacée au prochain enregistrement.";
    initState(emptyLibrary(), storage, onChange, (text) => {
      statusSave.textContent = text;
    });
    toast(err instanceof Error ? err.message : "Banque illisible.");
  }
}

void boot();
