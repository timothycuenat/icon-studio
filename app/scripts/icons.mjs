// Prépare les catalogues hors ligne (src/catalog/*.json) à partir des paquets npm.
// Format : { nom: [contenu du <svg>, mots-clés] }
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

const root = new URL("..", import.meta.url);
const read = (path) => readFileSync(new URL(`node_modules/${path}`, root), "utf8");
const files = (path) => readdirSync(new URL(`node_modules/${path}`, root)).filter((f) => f.endsWith(".svg"));
const inner = (svg) =>
  svg
    .slice(svg.indexOf(">", svg.indexOf("<svg")) + 1, svg.lastIndexOf("</svg>"))
    // cadre invisible des icônes Tabler
    .replace(/<path stroke="none" d="M0 0h24v24H0z" fill="none"\s*\/>/g, "")
    .replace(/>\s+</g, "><")
    .trim();

mkdirSync(new URL("src/catalog/", root), { recursive: true });
function write(id, dir, words, suffix = "") {
  const out = {};
  for (const file of files(dir)) {
    const name = file.slice(0, -4 - suffix.length);
    out[name] = [inner(read(`${dir}/${file}`)), words(name)];
  }
  writeFileSync(new URL(`src/catalog/${id}.json`, root), JSON.stringify(out));
  console.log(id, Object.keys(out).length);
}

const tabler = JSON.parse(read("@tabler/icons/icons.json"));
const tablerWords = (n) => [...(tabler[n]?.tags ?? []), tabler[n]?.category ?? ""].join(" ").toLowerCase();
write("tabler-outline", "@tabler/icons/icons/outline", tablerWords);
write("tabler-filled", "@tabler/icons/icons/filled", tablerWords);

const mdi = new Map(
  JSON.parse(read("@mdi/svg/meta.json")).map((i) => [i.name, [...i.aliases, ...i.tags].join(" ").toLowerCase()]),
);
write("mdi", "@mdi/svg/svg", (n) => mdi.get(n) ?? "");

const { icons } = await import("@phosphor-icons/core");
const phosphor = new Map(icons.map((i) => [i.name, [...i.tags, ...i.categories].join(" ").toLowerCase()]));
for (const style of ["regular", "thin", "light", "bold", "fill", "duotone"]) {
  write(`phosphor-${style}`, `@phosphor-icons/core/assets/${style}`, (n) => phosphor.get(n) ?? "", style === "regular" ? "" : `-${style}`);
}
