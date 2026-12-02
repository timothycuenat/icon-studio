import { renderSvg } from "./svg";
import { tintDataUrl } from "./image";
import type { ButtonDoc } from "./types";
import { iconIsDark } from "./button";

let tokenSeq = 0;

export function applyFace(el: HTMLElement, button: ButtonDoc) {
  el.style.setProperty("--x", String(button.x));
  el.style.setProperty("--y", String(button.y));
  el.style.setProperty("--scale", String(button.scale));
  el.style.setProperty("--margin", String(button.margin));
  el.style.setProperty("--rot", `${button.rotation}deg`);
  el.style.setProperty("--fx", button.flipX ? "-1" : "1");
  el.style.setProperty("--fy", button.flipY ? "-1" : "1");
  // aperçu d'un fond transparent : icône foncée sur clair, icône claire sur sombre
  const dark = iconIsDark(button);
  el.classList.toggle("on-light", dark);
  el.classList.toggle("on-dark", !dark);
  if (button.background) {
    el.style.background = button.background;
    el.classList.remove("is-clear");
  } else {
    el.style.background = "";
    el.classList.add("is-clear");
  }
}

export function fillArt(el: HTMLElement, button: ButtonDoc) {
  const token = String(++tokenSeq);
  el.dataset.token = token;
  el.replaceChildren();
  if (button.asset.type === "svg") {
    const wrap = document.createElement("div");
    wrap.innerHTML = renderSvg(button.asset.svg, button.colorMap, button.strokeWidth);
    const node = wrap.firstElementChild;
    if (node) el.append(node);
    return;
  }
  const img = document.createElement("img");
  img.alt = "";
  img.draggable = false;
  el.append(img);
  if (!button.solid) {
    img.src = button.asset.dataUrl;
    return;
  }
  const solid = button.solid;
  void tintDataUrl(button.asset.dataUrl, solid).then((url) => {
    if (el.dataset.token === token) img.src = url;
  });
}
