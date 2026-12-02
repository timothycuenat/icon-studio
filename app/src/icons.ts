/** Icônes de l'interface (Lucide, intégrées au build : aucune connexion nécessaire). */
import settings from "lucide-static/icons/settings.svg?raw";
import alignCenter from "lucide-static/icons/locate-fixed.svg?raw";
import board from "lucide-static/icons/layout-grid.svg?raw";
import clipboard from "lucide-static/icons/clipboard-paste.svg?raw";
import copy from "lucide-static/icons/copy.svg?raw";
import deck from "lucide-static/icons/monitor-smartphone.svg?raw";
import download from "lucide-static/icons/download.svg?raw";
import draw from "lucide-static/icons/pencil-ruler.svg?raw";
import pointer from "lucide-static/icons/mouse-pointer-2.svg?raw";
import line from "lucide-static/icons/slash.svg?raw";
import square from "lucide-static/icons/square.svg?raw";
import circle from "lucide-static/icons/circle.svg?raw";
import pen from "lucide-static/icons/pen-tool.svg?raw";
import edit from "lucide-static/icons/pencil.svg?raw";
import flipH from "lucide-static/icons/flip-vertical-2.svg?raw";
import flipV from "lucide-static/icons/flip-horizontal-2.svg?raw";
import help from "lucide-static/icons/circle-help.svg?raw";
import library from "lucide-static/icons/shapes.svg?raw";
import plus from "lucide-static/icons/plus.svg?raw";
import reset from "lucide-static/icons/undo-2.svg?raw";
import rotateLeft from "lucide-static/icons/rotate-ccw.svg?raw";
import rotateRight from "lucide-static/icons/rotate-cw.svg?raw";
import save from "lucide-static/icons/save.svg?raw";
import search from "lucide-static/icons/search.svg?raw";
import trash from "lucide-static/icons/trash-2.svg?raw";
import upload from "lucide-static/icons/upload.svg?raw";

const ICONS = {
  alignCenter, board, clipboard, copy, edit, flipH, flipV, help, library, plus, download, draw, pointer, line, square, circle, pen, deck,
  reset, rotateLeft, rotateRight, save, search, settings, trash, upload,
};

export type IconName = keyof typeof ICONS;

export function icon(name: IconName): SVGElement {
  const wrap = document.createElement("div");
  wrap.innerHTML = ICONS[name].replace(/<!--[\s\S]*?-->/g, "").trim();
  const svg = wrap.firstElementChild as SVGElement;
  svg.setAttribute("class", "ic");
  svg.setAttribute("aria-hidden", "true");
  return svg;
}

/** Place l'icône devant le contenu de chaque élément [data-icon]. */
export function hydrateIcons(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>("[data-icon]").forEach((node) => {
    node.prepend(icon(node.dataset.icon as IconName));
    node.removeAttribute("data-icon");
  });
}
