/** Catalogues d'icônes hors ligne : les données sont dans le build, chargées à la première ouverture. */

import { getPref, setPref } from "./state";

type Node = [string, Record<string, string>];
type Entry = { name: string; body: string; words: string };
type Catalog = Record<string, [string, string]>;
type Style = { id: string; label: string; stroke?: boolean; load: () => Promise<Entry[]> };
type Provider = { id: string; label: string; box: number; styles: Style[] };

/** Quelques mots français courants → mots-clés (les catalogues sont en anglais). */
const FR: Record<string, string> = {
  maison: "home|house", accueil: "home|house", micro: "mic", camera: "camera", caméra: "camera", son: "volume", volume: "volume",
  lecture: "play", pause: "pause", stop: "stop", suivant: "next", précédent: "previous", enregistrer: "save",
  lumière: "light", lampe: "lamp", soleil: "sun", lune: "moon", écran: "monitor", ecran: "monitor", réglages: "settings",
  reglages: "settings", paramètres: "settings", dossier: "folder", fichier: "file", poubelle: "trash", supprimer: "trash",
  recherche: "search", flèche: "arrow", fleche: "arrow", haut: "up", bas: "down", gauche: "left", droite: "right",
  coeur: "heart", cœur: "heart", étoile: "star", etoile: "star", cloche: "bell", alerte: "alert", message: "message",
  courrier: "mail", téléphone: "phone", telephone: "phone", utilisateur: "user", musique: "music", image: "image",
  vidéo: "video", video: "video", cadenas: "lock", clé: "key", horloge: "clock", minuteur: "timer", casque: "headphones",
  "haut-parleur": "speaker", imprimante: "printer", partage: "share", télécharger: "download", wifi: "wifi",
};

function json(load: () => Promise<{ default: unknown }>): () => Promise<Entry[]> {
  return () =>
    load().then((m) =>
      Object.entries(m.default as Catalog).map(([name, [body, words]]) => ({ name, body, words: `${name} ${words}` })),
    );
}

function loadLucide(): Promise<Entry[]> {
  return Promise.all([import("lucide-static/icon-nodes.json"), import("lucide-static/tags.json")]).then(([n, t]) => {
    const nodes = n.default as unknown as Record<string, Node[]>;
    const tags = t.default as unknown as Record<string, string[]>;
    return Object.keys(nodes).map((name) => ({
      name,
      body: nodes[name]
        .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(" ")}/>`)
        .join(""),
      words: `${name} ${(tags[name] ?? []).join(" ")}`.toLowerCase(),
    }));
  });
}

const PROVIDERS: Provider[] = [
  { id: "lucide", label: "Lucide", box: 24, styles: [{ id: "outline", label: "Contour", stroke: true, load: loadLucide }] },
  {
    id: "tabler",
    label: "Tabler",
    box: 24,
    styles: [
      { id: "outline", label: "Contour", stroke: true, load: json(() => import("./catalog/tabler-outline.json")) },
      { id: "filled", label: "Plein", load: json(() => import("./catalog/tabler-filled.json")) },
    ],
  },
  { id: "mdi", label: "Material", box: 24, styles: [{ id: "filled", label: "Standard", load: json(() => import("./catalog/mdi.json")) }] },
  {
    id: "phosphor",
    label: "Phosphor",
    box: 256,
    styles: [
      { id: "regular", label: "Normal", load: json(() => import("./catalog/phosphor-regular.json")) },
      { id: "thin", label: "Très fin", load: json(() => import("./catalog/phosphor-thin.json")) },
      { id: "light", label: "Fin", load: json(() => import("./catalog/phosphor-light.json")) },
      { id: "bold", label: "Gras", load: json(() => import("./catalog/phosphor-bold.json")) },
      { id: "fill", label: "Plein", load: json(() => import("./catalog/phosphor-fill.json")) },
      { id: "duotone", label: "Deux tons", load: json(() => import("./catalog/phosphor-duotone.json")) },
    ],
  },
];

const cache = new Map<string, Promise<Entry[]>>();

function toSvg(body: string, box: number, stroke: boolean): string {
  const paint = stroke
    ? 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'
    : 'fill="currentColor"';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 ${box} ${box}" ${paint}>${body}</svg>`;
}

function find(all: Entry[], query: string): Entry[] {
  const raw = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (raw.length === 0) return all;
  // chaque mot vaut tel quel ou traduit
  const terms = raw.map((t) => [t, ...(FR[t] ?? t).split("|")]);
  // nom exact, puis début de nom, puis nom, puis mots-clés
  const score = (e: Entry) => {
    const words = terms[0];
    if (words.includes(e.name)) return 0;
    if (words.some((w) => e.name.startsWith(w))) return 1;
    return words.some((w) => e.name.includes(w)) ? 2 : 3;
  };
  return all.filter((e) => terms.every((t) => t.some((w) => e.words.includes(w)))).sort((a, b) => score(a) - score(b));
}

const PAGE = 240;

export function setupLucide(onPick: (name: string, svg: string, strokeWidth: number | null) => void) {
  const stroke = document.getElementById("lucide-stroke") as HTMLInputElement;
  const strokeOut = document.getElementById("lucide-stroke-out") as HTMLElement;
  const dialog = document.getElementById("lucide-dialog") as HTMLDialogElement;
  const input = document.getElementById("lucide-search") as HTMLInputElement;
  const grid = document.getElementById("lucide-grid") as HTMLElement;
  const info = document.getElementById("lucide-info") as HTMLElement;
  const tabs = document.getElementById("catalog-tabs") as HTMLElement;
  const styleSelect = document.getElementById("catalog-style") as HTMLSelectElement;
  let limit = PAGE;
  let ticket = 0;
  let provider = PROVIDERS[0];
  let style = provider.styles[0];

  async function render() {
    const mine = ++ticket;
    const source = provider;
    const chosen = style;
    const key = `${source.id}-${chosen.id}`;
    let loading = cache.get(key);
    if (!loading) {
      loading = chosen.load();
      cache.set(key, loading);
      info.textContent = "Chargement…";
      grid.replaceChildren();
    }
    const found = find(await loading, input.value);
    if (mine !== ticket) return; // une demande plus récente est partie
    grid.replaceChildren();
    for (const entry of found.slice(0, limit)) {
      const svg = toSvg(entry.body, source.box, !!chosen.stroke);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "lu-item";
      button.title = entry.name;
      button.innerHTML = svg;
      const label = document.createElement("span");
      label.textContent = entry.name;
      button.append(label);
      button.addEventListener("click", (event) => {
        onPick(entry.name, svg, chosen.stroke ? Number(stroke.value) : null);
        if (!event.shiftKey) dialog.close();
        else info.textContent = `« ${entry.name} » ajoutée.`;
      });
      grid.append(button);
    }
    if (found.length > limit) {
      const more = document.createElement("button");
      more.type = "button";
      more.className = "lu-more";
      more.textContent = `Afficher plus (${found.length - limit} restantes)`;
      more.addEventListener("click", () => {
        limit += PAGE;
        void render();
      });
      grid.append(more);
    }
    info.textContent = `${found.length} icône${found.length > 1 ? "s" : ""} · Maj + clic pour en ajouter plusieurs`;
  }

  const refresh = () => {
    limit = PAGE;
    grid.scrollTop = 0;
    void render().catch(() => {
      cache.delete(`${provider.id}-${style.id}`);
      info.textContent = "Catalogue illisible.";
    });
  };

  function choose(providerId: string, styleId: string) {
    provider = PROVIDERS.find((p) => p.id === providerId) ?? PROVIDERS[0];
    style = provider.styles.find((s) => s.id === styleId) ?? provider.styles[0];
    for (const tab of tabs.children) tab.classList.toggle("is-on", (tab as HTMLElement).dataset.id === provider.id);
    styleSelect.replaceChildren(...provider.styles.map((s) => new Option(s.label, s.id, false, s === style)));
    styleSelect.disabled = provider.styles.length < 2;
    stroke.disabled = !style.stroke; // grisé plutôt que masqué : rien ne bouge
    setPref("catalog", { provider: provider.id, style: style.id });
    refresh();
  }

  for (const item of PROVIDERS) {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.dataset.id = item.id;
    tab.textContent = item.label;
    tab.addEventListener("click", () => choose(item.id, ""));
    tabs.append(tab);
  }
  styleSelect.addEventListener("change", () => choose(provider.id, styleSelect.value));
  stroke.addEventListener("input", () => {
    strokeOut.textContent = stroke.value;
    grid.style.setProperty("--lu-stroke", stroke.value);
    setPref("strokeWidth", Number(stroke.value));
  });
  input.addEventListener("input", refresh);
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    grid.querySelector<HTMLButtonElement>(".lu-item")?.click();
  });

  return () => {
    stroke.value = String(getPref<number | null>("strokeWidth", null) ?? 2);
    strokeOut.textContent = stroke.value;
    grid.style.setProperty("--lu-stroke", stroke.value);
    const saved = getPref("catalog", { provider: "lucide", style: "outline" });
    dialog.showModal();
    input.select();
    choose(saved.provider, saved.style);
  };
}
