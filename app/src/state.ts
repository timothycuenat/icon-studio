import { checkpoint, stepBack, stepForward, type Snapshot } from "./history";
import { saveLibrary } from "./library";
import type { ButtonDoc, LibraryFile } from "./types";

export type ChangeReason = "structure" | "geometry" | "paint" | "meta";
export type StorageMode = "folder" | "browser";

type Listener = (reason: ChangeReason) => void;

let library: LibraryFile = { version: 1, buttons: [] };
let selectedId: string | null = null;
let storage: StorageMode = "browser";
let listener: Listener = () => {};
let statusListener: (text: string) => void = () => {};
let timer = 0;
let chain: Promise<void> = Promise.resolve();
let savedListener: () => void = () => {};

export function initState(next: LibraryFile, mode: StorageMode, onChange: Listener, onStatus: (text: string) => void) {
  library = next;
  storage = mode;
  listener = onChange;
  statusListener = onStatus;
  selectedId = [...next.buttons].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0]?.id ?? null;
  listener("structure");
}

export function getLibrary(): LibraryFile {
  return library;
}

export function getStorage(): StorageMode {
  return storage;
}

export function getSelected(): ButtonDoc | null {
  return library.buttons.find((button) => button.id === selectedId) ?? null;
}

export function selectButton(id: string) {
  if (!library.buttons.some((button) => button.id === id)) return;
  selectedId = id;
  listener("structure");
}

export function updateButton(id: string, mutate: (button: ButtonDoc) => void, reason: ChangeReason) {
  const button = library.buttons.find((item) => item.id === id);
  if (!button) return;
  remember();
  mutate(button);
  button.updatedAt = new Date().toISOString();
  if (reason === "geometry" && getPref("linkVariants", false)) shareGeometry(button);
  listener(reason);
  scheduleSave();
}

/** Déclinaisons liées : le placement de l'une vaut pour toutes. */
function shareGeometry(source: ButtonDoc) {
  const { scale, x, y, rotation, flipX, flipY, margin, snap, updatedAt } = source;
  for (const button of library.buttons) {
    if (button.groupId !== source.groupId || button === source) continue;
    Object.assign(button, { scale, x, y, rotation, flipX, flipY, margin, snap, updatedAt });
  }
}

export function updateGroup(groupId: string, mutate: (button: ButtonDoc) => void, reason: ChangeReason) {
  remember();
  const now = new Date().toISOString();
  for (const button of library.buttons) {
    if (button.groupId !== groupId) continue;
    mutate(button);
    button.updatedAt = now;
  }
  listener(reason);
  scheduleSave();
}

/** Change des champs techniques (empreinte d'export) sans toucher la date ni redessiner. */
export function silentUpdate(id: string, mutate: (button: ButtonDoc) => void) {
  const button = library.buttons.find((item) => item.id === id);
  if (!button) return;
  mutate(button);
  scheduleSave(true);
}

export function onSaved(fn: () => void) {
  savedListener = fn;
}

export function getPref<T>(key: string, fallback: T): T {
  const value = library.prefs?.[key];
  return value === undefined ? fallback : (value as T);
}

export function setPref(key: string, value: unknown) {
  library.prefs = { ...library.prefs, [key]: value };
  scheduleSave(true);
}

export function addButtons(buttons: ButtonDoc[]) {
  if (buttons.length === 0) return;
  remember();
  for (const button of [...buttons].reverse()) library.buttons.unshift(button);
  selectedId = buttons[0].id;
  listener("structure");
  scheduleSave();
}

export function removeButtons(ids: string[]) {
  const set = new Set(ids);
  if (set.size === 0) return;
  remember();
  const before = library.buttons;
  library.buttons = before.filter((button) => !set.has(button.id));
  if (selectedId && set.has(selectedId)) {
    const removed = before.find((button) => button.id === selectedId);
    selectedId =
      library.buttons.find((button) => button.groupId === removed?.groupId)?.id ??
      [...library.buttons].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0]?.id ??
      null;
  }
  listener("structure");
  scheduleSave();
}

export function removeButton(id: string) {
  const index = library.buttons.findIndex((button) => button.id === id);
  if (index < 0) return;
  remember();
  const removed = library.buttons[index];
  library.buttons.splice(index, 1);
  if (selectedId === id) {
    const sibling = library.buttons.find((button) => button.groupId === removed.groupId);
    selectedId = sibling?.id ?? library.buttons[Math.min(index, library.buttons.length - 1)]?.id ?? null;
  }
  listener("structure");
  scheduleSave();
}

let loud = false;

function scheduleSave(quiet = false) {
  window.clearTimeout(timer);
  if (!quiet) loud = true;
  if (!quiet) statusListener("Modifié…");
  timer = window.setTimeout(() => {
    const snapshot = structuredClone(library);
    const mode = storage;
    chain = chain
      .then(() => saveLibrary(snapshot, mode))
      .then(() => {
        if (!loud) return;
        loud = false;
        savedListener();
      })
      .catch(() => statusListener("Échec de l'enregistrement"));
  }, 300);
}

function current(): Snapshot {
  return { buttons: library.buttons, selectedId };
}

function remember() {
  checkpoint(current());
}

function restore(target: Snapshot) {
  const now = new Map(library.buttons.map((b) => [b.id, b]));
  for (const button of target.buttons) {
    const live = now.get(button.id);
    // le PNG sur disque suit l'état actuel : sans correspondance, il faut le réécrire
    if (live && live.updatedAt === button.updatedAt) button.exportSig = live.exportSig;
    else delete button.exportSig;
  }
  library.buttons = target.buttons;
  selectedId = target.buttons.some((b) => b.id === target.selectedId) ? target.selectedId : (target.buttons[0]?.id ?? null);
  listener("structure");
  scheduleSave();
}

export function undo(): boolean {
  const target = stepBack(current());
  if (target) restore(target);
  return !!target;
}

export function redo(): boolean {
  const target = stepForward(current());
  if (target) restore(target);
  return !!target;
}
