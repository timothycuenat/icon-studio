import type { ButtonDoc, LibraryFile } from "./types";

const STORAGE_KEY = "companion-icons-library";

export class LibraryFormatError extends Error {
  storage: "folder" | "browser";

  constructor(storage: "folder" | "browser") {
    super("Le fichier de la banque est illisible.");
    this.name = "LibraryFormatError";
    this.storage = storage;
  }
}

export function emptyLibrary(): LibraryFile {
  return { version: 1, buttons: [] };
}

export function parseLibrary(data: unknown): LibraryFile {
  if (!data || typeof data !== "object") throw new LibraryFormatError("browser");
  const rec = data as { version?: unknown; buttons?: unknown; prefs?: unknown };
  if (rec.version !== 1 || !Array.isArray(rec.buttons)) throw new LibraryFormatError("browser");
  const buttons = rec.buttons.map((item) => normalizeButton(item));
  const prefs = rec.prefs && typeof rec.prefs === "object" ? (rec.prefs as Record<string, unknown>) : {};
  return { version: 1, buttons, prefs };
}

export async function loadLibrary(): Promise<{ library: LibraryFile; storage: "folder" | "browser" }> {
  let response: Response;
  try {
    response = await fetch("/api/library", { cache: "no-store" });
  } catch {
    return loadLocal();
  }
  if (!response.ok) return loadLocal();
  try {
    return { library: parseLibrary(await response.json()), storage: "folder" };
  } catch {
    throw new LibraryFormatError("folder");
  }
}

function loadLocal(): { library: LibraryFile; storage: "browser" } {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return { library: emptyLibrary(), storage: "browser" };
  try {
    return { library: parseLibrary(JSON.parse(raw) as unknown), storage: "browser" };
  } catch {
    throw new LibraryFormatError("browser");
  }
}

export async function saveLibrary(library: LibraryFile, storage: "folder" | "browser"): Promise<void> {
  const body = JSON.stringify(library, null, 2);
  if (storage === "browser") {
    localStorage.setItem(STORAGE_KEY, body);
    return;
  }
  const res = await fetch("/api/library", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body,
  });
  if (!res.ok) throw new Error("Enregistrement impossible.");
}

function normalizeButton(value: unknown): ButtonDoc {
  if (!value || typeof value !== "object") throw new LibraryFormatError("browser");
  const button = value as Partial<ButtonDoc>;
  if (typeof button.id !== "string" || typeof button.groupId !== "string") throw new LibraryFormatError("browser");
  if (!button.asset || (button.asset.type !== "svg" && button.asset.type !== "raster")) throw new LibraryFormatError("browser");
  if (typeof button.scale !== "number" || typeof button.x !== "number" || typeof button.y !== "number") {
    throw new LibraryFormatError("browser");
  }
  button.name = typeof button.name === "string" && button.name.trim() ? button.name : "Bouton";
  if (typeof button.variant !== "string") {
    const match = button.name.replace(/ · \d+$/, "").match(/^(.*?)[\s_-]*(light|dark|clair|sombre)$/i);
    if (match && match[1].trim()) {
      button.name = match[1].trim();
      const word = match[2].toLowerCase();
      button.variant = word === "light" || word === "clair" ? "Light" : "Dark";
    } else {
      button.variant = "";
    }
  }
  button.background = typeof button.background === "string" ? button.background : null;
  button.snap = button.snap !== false;
  button.rotation = typeof button.rotation === "number" ? button.rotation : 0;
  button.flipX = button.flipX === true;
  button.flipY = button.flipY === true;
  button.strokeWidth = typeof button.strokeWidth === "number" ? button.strokeWidth : null;
  button.margin = typeof button.margin === "number" ? button.margin : 0.08;
  button.solid = typeof button.solid === "string" ? button.solid : null;
  button.colorMap = button.colorMap && typeof button.colorMap === "object" ? button.colorMap : {};
  button.createdAt = typeof button.createdAt === "string" ? button.createdAt : new Date().toISOString();
  button.updatedAt = typeof button.updatedAt === "string" ? button.updatedAt : button.createdAt;
  return button as ButtonDoc;
}
