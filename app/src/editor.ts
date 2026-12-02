import { askConfirm } from "./confirm";
import { getPref, setPref } from "./state";

/** Petit éditeur SVG hors ligne : formes, plume, points déplaçables, code source. */

const NS = "http://www.w3.org/2000/svg";
const SHAPES = "path,line,rect,circle,ellipse,polyline,polygon";
const INHERITED = ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "fill-rule"];

type Tool = "select" | "line" | "rect" | "circle" | "pen";
type Cmd = { c: "M" | "L" | "C" | "Q" | "A" | "Z"; v: number[] };
type Pt = { x: number; y: number };
type Handle = Pt & { control?: boolean; set(p: Pt): void };

const round = (n: number) => Math.round(n * 1000) / 1000;
const num = (el: Element, name: string) => Number.parseFloat(el.getAttribute(name) ?? "0") || 0;
const put = (el: Element, values: Record<string, number>) => {
  for (const [k, v] of Object.entries(values)) el.setAttribute(k, String(round(v)));
};

/** Chemin → commandes absolues (H, V, S, T convertis). */
export function parsePath(d: string): Cmd[] {
  let i = 0;
  const skip = () => {
    while (/[\s,]/.test(d[i] ?? "")) i++;
  };
  const next = () => {
    skip();
    const m = /^[-+]?(\d*\.\d+|\d+\.?)([eE][-+]?\d+)?/.exec(d.slice(i));
    if (!m) throw new Error("Chemin illisible.");
    i += m[0].length;
    return Number(m[0]);
  };
  const flag = () => {
    skip();
    return d[i++] === "1" ? 1 : 0;
  };
  const out: Cmd[] = [];
  let x = 0, y = 0, startX = 0, startY = 0;
  let letter = "";
  let lastC: Pt | null = null;
  let lastQ: Pt | null = null;
  for (skip(); i < d.length; skip()) {
    if (/[a-zA-Z]/.test(d[i])) letter = d[i++];
    else if (letter === "M") letter = "L";
    else if (letter === "m") letter = "l";
    const up = letter.toUpperCase();
    const rel = letter !== up;
    const px = () => next() + (rel ? x : 0);
    const py = () => next() + (rel ? y : 0);
    let c2: Pt | null = null;
    let q: Pt | null = null;
    if (up === "Z") {
      out.push({ c: "Z", v: [] });
      x = startX;
      y = startY;
      letter = "";
    } else if (up === "M" || up === "L") {
      const nx = px(), ny = py();
      out.push({ c: up, v: [nx, ny] });
      x = nx;
      y = ny;
      if (up === "M") {
        startX = x;
        startY = y;
      }
    } else if (up === "H" || up === "V") {
      if (up === "H") x = px();
      else y = py();
      out.push({ c: "L", v: [x, y] });
    } else if (up === "C" || up === "S") {
      const a: Pt = up === "C" ? { x: px(), y: py() } : lastC ? { x: 2 * x - lastC.x, y: 2 * y - lastC.y } : { x, y };
      const b = { x: px(), y: py() };
      const nx = px(), ny = py();
      out.push({ c: "C", v: [a.x, a.y, b.x, b.y, nx, ny] });
      c2 = b;
      x = nx;
      y = ny;
    } else if (up === "Q" || up === "T") {
      const a: Pt = up === "Q" ? { x: px(), y: py() } : lastQ ? { x: 2 * x - lastQ.x, y: 2 * y - lastQ.y } : { x, y };
      const nx = px(), ny = py();
      out.push({ c: "Q", v: [a.x, a.y, nx, ny] });
      q = a;
      x = nx;
      y = ny;
    } else if (up === "A") {
      const rx = next(), ry = next(), rot = next(), large = flag(), sweep = flag();
      const nx = px(), ny = py();
      out.push({ c: "A", v: [rx, ry, rot, large, sweep, nx, ny] });
      x = nx;
      y = ny;
    } else {
      throw new Error("Chemin illisible.");
    }
    lastC = c2;
    lastQ = q;
  }
  return out;
}

export function writePath(cmds: Cmd[]): string {
  return cmds.map((k) => `${k.c}${k.v.map(round).join(" ")}`).join(" ");
}

function listPoints(el: Element): Pt[] {
  const n = (el.getAttribute("points") ?? "").trim().split(/[\s,]+/).map(Number);
  const out: Pt[] = [];
  for (let i = 0; i + 1 < n.length; i += 2) out.push({ x: n[i], y: n[i + 1] });
  return out;
}
const setPoints = (el: Element, pts: Pt[]) => el.setAttribute("points", pts.map((p) => `${round(p.x)},${round(p.y)}`).join(" "));

function handles(el: Element): Handle[] {
  switch (el.localName) {
    case "line":
      return ["1", "2"].map((k) => ({ x: num(el, `x${k}`), y: num(el, `y${k}`), set: (p) => put(el, { [`x${k}`]: p.x, [`y${k}`]: p.y }) }));
    case "rect": {
      const x = num(el, "x"), y = num(el, "y"), r = x + num(el, "width"), b = y + num(el, "height");
      const box = (a: Pt, c: Pt) => put(el, { x: Math.min(a.x, c.x), y: Math.min(a.y, c.y), width: Math.abs(c.x - a.x), height: Math.abs(c.y - a.y) });
      return [
        { x, y, set: (p) => box(p, { x: r, y: b }) },
        { x: r, y: b, set: (p) => box({ x, y }, p) },
      ];
    }
    case "circle": {
      const cx = num(el, "cx"), cy = num(el, "cy");
      return [
        { x: cx, y: cy, set: (p) => put(el, { cx: p.x, cy: p.y }) },
        { x: cx + num(el, "r"), y: cy, control: true, set: (p) => put(el, { r: Math.hypot(p.x - cx, p.y - cy) }) },
      ];
    }
    case "ellipse": {
      const cx = num(el, "cx"), cy = num(el, "cy");
      return [
        { x: cx, y: cy, set: (p) => put(el, { cx: p.x, cy: p.y }) },
        { x: cx + num(el, "rx"), y: cy, control: true, set: (p) => put(el, { rx: Math.abs(p.x - cx) }) },
        { x: cx, y: cy + num(el, "ry"), control: true, set: (p) => put(el, { ry: Math.abs(p.y - cy) }) },
      ];
    }
    case "polyline":
    case "polygon": {
      const pts = listPoints(el);
      return pts.map((q, i) => ({ ...q, set: (p: Pt) => setPoints(el, pts.map((o, j) => (j === i ? p : o))) }));
    }
    default: {
      let cmds: Cmd[];
      try {
        cmds = parsePath(el.getAttribute("d") ?? "");
      } catch {
        return [];
      }
      const out: Handle[] = [];
      for (const k of cmds) {
        const first = k.c === "A" ? 5 : 0;
        for (let i = first; i + 1 < k.v.length; i += 2) {
          out.push({
            x: k.v[i],
            y: k.v[i + 1],
            control: i + 2 < k.v.length,
            set: (p) => {
              k.v[i] = p.x;
              k.v[i + 1] = p.y;
              el.setAttribute("d", writePath(cmds));
            },
          });
        }
      }
      return out;
    }
  }
}

function move(el: Element, dx: number, dy: number) {
  switch (el.localName) {
    case "line":
      put(el, { x1: num(el, "x1") + dx, y1: num(el, "y1") + dy, x2: num(el, "x2") + dx, y2: num(el, "y2") + dy });
      break;
    case "rect":
      put(el, { x: num(el, "x") + dx, y: num(el, "y") + dy });
      break;
    case "circle":
    case "ellipse":
      put(el, { cx: num(el, "cx") + dx, cy: num(el, "cy") + dy });
      break;
    case "polyline":
    case "polygon":
      setPoints(el, listPoints(el).map((p) => ({ x: p.x + dx, y: p.y + dy })));
      break;
    default: {
      const cmds = parsePath(el.getAttribute("d") ?? "");
      for (const k of cmds) {
        for (let i = k.c === "A" ? 5 : 0; i + 1 < k.v.length; i += 2) {
          k.v[i] += dx;
          k.v[i + 1] += dy;
        }
      }
      el.setAttribute("d", writePath(cmds));
    }
  }
}

function parse(text: string): Element {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = doc.documentElement;
  if (doc.querySelector("parsererror") || root.localName !== "svg") throw new Error("SVG illisible.");
  for (const node of [...root.querySelectorAll("script, foreignObject, iframe, object, embed")]) node.remove();
  for (const node of [root, ...root.querySelectorAll("*")]) {
    for (const a of [...node.attributes]) {
      if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) node.removeAttribute(a.name);
    }
  }
  return root;
}

function viewBox(root: Element): number[] {
  const v = (root.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  if (v.length === 4 && v[2] > 0 && v[3] > 0) return v;
  return [0, 0, num(root, "width") || 24, num(root, "height") || 24];
}

export const BLANK_SVG = `<svg xmlns="${NS}" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></svg>`;

export function setupEditor() {
  const byId = <T extends Element>(id: string) => document.getElementById(id) as unknown as T;
  const dialog = byId<HTMLDialogElement>("svg-dialog");
  const canvas = byId<SVGSVGElement>("svg-canvas");
  const code = byId<HTMLTextAreaElement>("svg-code");
  const snapSelect = byId<HTMLSelectElement>("svg-snap");
  const status = byId<HTMLElement>("svg-status");

  let root: Element = parse(BLANK_SVG);
  let tool: Tool = "select";
  let selected = -1;
  let history: string[] = [];
  let pen: Element | null = null;
  let save: (svg: string) => void = () => {};
  let initial = "";
  const width = byId<HTMLInputElement>("svg-width");
  const widthOut = byId<HTMLElement>("svg-width-out");
  const widthLabel = byId<HTMLElement>("svg-width-label");

  const serialize = () => new XMLSerializer().serializeToString(root);
  const editable = () => [...root.querySelectorAll(SHAPES)].filter((el) => !el.closest("[transform], defs, clipPath, mask"));
  const current = () => editable()[selected];
  const remember = () => {
    history.push(serialize());
    if (history.length > 100) history.shift();
  };

  function point(event: PointerEvent, snap = true): Pt {
    const m = canvas.getScreenCTM();
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(m!.inverse());
    const step = snap ? Number(snapSelect.value) : 0;
    return step ? { x: Math.round(p.x / step) * step, y: Math.round(p.y / step) * step } : { x: p.x, y: p.y };
  }

  const make = (tag: string, attrs: Record<string, string | number>) => {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  };

  function draw(syncCode = true) {
    const [vx, vy, vw, vh] = viewBox(root);
    const unit = Math.max(vw, vh) / 24;
    canvas.setAttribute("viewBox", `${vx} ${vy} ${vw} ${vh}`);
    canvas.replaceChildren();
    const grid = make("g", { class: "svg-grid" });
    for (let i = 0; i <= 24; i++) {
      const x = vx + (vw * i) / 24, y = vy + (vh * i) / 24;
      const cls = i === 12 ? "mid" : i === 1 || i === 23 ? "safe-line" : "";
      grid.append(make("line", { x1: x, y1: vy, x2: x, y2: vy + vh, class: cls }), make("line", { x1: vx, y1: y, x2: vx + vw, y2: y, class: cls }));
    }
    const art = make("g", {});
    for (const name of INHERITED) {
      const value = root.getAttribute(name);
      if (value) art.setAttribute(name, value);
    }
    for (const child of root.children) art.append(document.importNode(child, true));
    const hits = make("g", {});
    editable().forEach((el, i) => {
      const hit = document.importNode(el, true) as SVGElement;
      hit.removeAttribute("class");
      hit.removeAttribute("style");
      hit.setAttribute("class", i === selected ? "svg-hit is-on" : "svg-hit");
      hit.setAttribute("stroke-width", String(unit * 1.4));
      hit.dataset.i = String(i);
      hits.append(hit);
    });
    const dots = make("g", {});
    const el = current();
    if (el) {
      handles(el).forEach((h, i) => {
        const dot = make("circle", { cx: h.x, cy: h.y, r: unit * (h.control ? 0.28 : 0.38), class: h.control ? "svg-dot control" : "svg-dot" }) as SVGElement;
        dot.dataset.h = String(i);
        dots.append(dot);
      });
    }
    canvas.append(grid, art, hits, dots);
    if (syncCode) code.value = serialize();
    byId<HTMLButtonElement>("svg-delete").disabled = !el;
    byId<HTMLButtonElement>("svg-duplicate").disabled = !el;
    byId<HTMLButtonElement>("svg-undo").disabled = history.length === 0;
    const value = Number.parseFloat(el?.getAttribute("stroke-width") ?? root.getAttribute("stroke-width") ?? "1") || 1;
    width.max = String(round(Math.max(4, (viewBox(root)[2] / 24) * 4)));
    if (document.activeElement !== width) width.value = String(value);
    widthOut.textContent = String(round(value));
    widthLabel.textContent = el ? "Épaisseur de la forme sélectionnée" : "Épaisseur de tout le dessin";
    const radius = byId<HTMLInputElement>("svg-radius");
    radius.disabled = el?.localName !== "rect";
    radius.value = el?.localName === "rect" ? String(num(el, "rx")) : "";
  }

  function setTool(next: Tool) {
    finishPen();
    tool = next;
    dialog.querySelectorAll<HTMLElement>("[data-tool]").forEach((b) => b.classList.toggle("is-on", b.dataset.tool === next));
    status.textContent =
      next === "select" ? "Clique une forme, puis glisse-la ou déplace ses points."
        : next === "pen" ? "Clique point par point. Entrée ou double-clic pour terminer, clic sur le départ pour fermer."
          : "Glisse sur la grille pour dessiner.";
  }

  function finishPen() {
    if (!pen) return;
    if (parsePath(pen.getAttribute("d") ?? "").length < 2) pen.remove();
    pen = null;
    draw();
  }

  function add(tag: string, attrs: Record<string, number | string>): Element {
    const el = root.ownerDocument.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    // icône en aplat (sans contour global) : donner un contour à la nouvelle forme
    if (!root.getAttribute("stroke")) {
      el.setAttribute("fill", "none");
      el.setAttribute("stroke", "currentColor");
      el.setAttribute("stroke-width", String(round(viewBox(root)[2] / 12)));
    }
    root.append(el);
    selected = editable().indexOf(el);
    return el;
  }

  function drag(event: PointerEvent, onMove: (e: PointerEvent) => void, onUp?: () => void) {
    canvas.setPointerCapture(event.pointerId);
    const up = () => {
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", up);
      onUp?.();
    };
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", up);
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    const target = event.target as SVGElement;
    const start = point(event);

    if (tool === "pen") {
      if (!pen) {
        remember();
        pen = add("path", { d: writePath([{ c: "M", v: [start.x, start.y] }]) });
      } else {
        const cmds = parsePath(pen.getAttribute("d") ?? "");
        const first = cmds[0].v;
        if (cmds.length > 2 && Math.hypot(start.x - first[0], start.y - first[1]) < 0.01) {
          pen.setAttribute("d", writePath([...cmds, { c: "Z", v: [] }]));
          finishPen();
          return;
        }
        const last = cmds[cmds.length - 1].v;
        if (last[0] !== start.x || last[1] !== start.y) pen.setAttribute("d", writePath([...cmds, { c: "L", v: [start.x, start.y] }]));
      }
      draw();
      return;
    }

    if (tool !== "select") {
      remember();
      const el =
        tool === "line" ? add("line", { x1: start.x, y1: start.y, x2: start.x, y2: start.y })
          : tool === "rect" ? add("rect", { x: start.x, y: start.y, width: 0, height: 0 })
            : add("circle", { cx: start.x, cy: start.y, r: 0 });
      let moved = false;
      drag(
        event,
        (e) => {
          const p = point(e);
          moved = p.x !== start.x || p.y !== start.y;
          if (tool === "line") put(el, { x2: p.x, y2: p.y });
          else if (tool === "rect") put(el, { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), width: Math.abs(p.x - start.x), height: Math.abs(p.y - start.y) });
          else put(el, { r: Math.hypot(p.x - start.x, p.y - start.y) });
          draw();
        },
        () => {
          if (!moved) {
            el.remove();
            history.pop();
            selected = -1;
          }
          draw();
        },
      );
      return;
    }

    if (target.dataset.h !== undefined) {
      const el = current();
      const index = Number(target.dataset.h);
      remember();
      drag(event, (e) => {
        handles(el)[index].set(point(e));
        draw();
      });
      return;
    }
    selected = target.dataset.i !== undefined ? Number(target.dataset.i) : -1;
    draw();
    const el = current();
    if (!el) return;
    let from = start;
    let saved = false;
    drag(event, (e) => {
      const p = point(e);
      if (p.x === from.x && p.y === from.y) return;
      if (!saved) remember();
      saved = true;
      try {
        move(el, p.x - from.x, p.y - from.y);
      } catch {
        status.textContent = "Cette forme ne se modifie que dans le code.";
      }
      from = p;
      draw();
    });
  });
  canvas.addEventListener("dblclick", finishPen);

  function remove() {
    const el = current();
    if (!el) return;
    remember();
    el.remove();
    selected = -1;
    draw();
  }

  function undo() {
    pen = null;
    const last = history.pop();
    if (!last) return;
    root = parse(last);
    selected = -1;
    draw();
  }

  dialog.querySelectorAll<HTMLElement>("[data-tool]").forEach((b) => b.addEventListener("click", () => setTool(b.dataset.tool as Tool)));
  byId<HTMLButtonElement>("svg-delete").addEventListener("click", remove);
  byId<HTMLButtonElement>("svg-undo").addEventListener("click", undo);
  byId<HTMLButtonElement>("svg-duplicate").addEventListener("click", () => {
    const el = current();
    if (!el) return;
    remember();
    const copy = el.cloneNode(true) as Element;
    el.after(copy);
    selected = editable().indexOf(copy);
    try {
      move(copy, 1, 1);
    } catch {
      /* copie sur place */
    }
    draw();
  });
  byId<HTMLInputElement>("svg-radius").addEventListener("change", (event) => {
    const el = current();
    if (el?.localName !== "rect") return;
    remember();
    put(el, { rx: Math.max(0, Number((event.target as HTMLInputElement).value) || 0) });
    draw();
  });
  let widthEditing = false;
  width.addEventListener("input", () => {
    if (!widthEditing) remember();
    widthEditing = true;
    let value = Number(width.value);
    // aimanté sur les valeurs rondes (0,5 – 1 – 1,5 – 2…)
    if (Math.abs(value - Math.round(value * 2) / 2) <= 0.11) value = Math.round(value * 2) / 2;
    width.value = String(value);
    const el = current();
    if (el) el.setAttribute("stroke-width", String(value));
    else {
      for (const node of root.querySelectorAll("[stroke-width]")) node.removeAttribute("stroke-width");
      root.setAttribute("stroke-width", String(value));
    }
    draw();
  });
  width.addEventListener("change", () => (widthEditing = false));
  snapSelect.addEventListener("change", () => setPref("editorSnap", snapSelect.value));
  code.addEventListener("focus", remember);
  code.addEventListener("input", () => {
    try {
      root = parse(code.value);
      selected = -1;
      pen = null;
      draw(false);
      status.textContent = "Code appliqué.";
    } catch {
      status.textContent = "Code SVG incomplet ou invalide.";
    }
  });

  const dirty = () => serialize() !== initial;
  const close = async () => {
    if (dirty() && !(await askConfirm({ title: "Fermer sans enregistrer ?", message: "Les modifications du dessin seront perdues.", confirm: "Fermer sans enregistrer" }))) return;
    dialog.close();
  };
  byId<HTMLButtonElement>("svg-cancel").addEventListener("click", () => void close());
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    if (pen) finishPen();
    else void close();
  });
  byId<HTMLButtonElement>("svg-save").addEventListener("click", () => {
    finishPen();
    if (editable().length === 0 && root.children.length === 0) {
      status.textContent = "Le dessin est vide.";
      return;
    }
    save(serialize());
    dialog.close();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.target === code || (event.target as HTMLElement).tagName === "INPUT") return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      undo();
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      remove();
    } else if (event.key === "Enter" && pen) {
      event.preventDefault();
      finishPen();
    }
  });

  return (svg: string, onSave: (svg: string) => void) => {
    root = parse(svg);
    if (!root.getAttribute("viewBox")) root.setAttribute("viewBox", viewBox(root).join(" "));
    initial = serialize();
    history = [];
    selected = -1;
    pen = null;
    save = onSave;
    snapSelect.value = getPref("editorSnap", "0.5");
    dialog.showModal();
    setTool("select");
    draw();
  };
}
