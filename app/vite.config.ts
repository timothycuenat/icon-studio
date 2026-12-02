import fs from "node:fs";
import path from "node:path";
import type { Connect, Plugin } from "vite";
import { defineConfig } from "vite";

const libraryFile = path.resolve("banque/library.json");
const exportDir = path.resolve("../output");
const SEGMENT = /^[a-z0-9][a-z0-9-]*$/;
const FILE = /^[a-z0-9][a-z0-9-]*\.png$/;

function listPngs(): string[] {
  if (!fs.existsSync(exportDir)) return [];
  const out: string[] = [];
  for (const dir of fs.readdirSync(exportDir)) {
    const full = path.join(exportDir, dir);
    if (!SEGMENT.test(dir) || !fs.statSync(full).isDirectory()) continue;
    try {
      for (const file of fs.readdirSync(full)) if (FILE.test(file)) out.push(`${dir}/${file}`);
    } catch {
      /* dossier verrouillé : ignoré */
    }
  }
  return out;
}

function readBody(req: Connect.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function libraryApi(): Plugin {
  const handle: Connect.NextHandleFunction = (req, res, next) => {
    const url = req.url?.split("?")[0];
    if (url === "/api/export" && req.method === "GET") {
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ files: listPngs() }));
      return;
    }
    if (url === "/api/export" && req.method === "POST") {
      void readBody(req).then((raw) => {
        try {
          const parsed = JSON.parse(raw) as { keep: string[]; files: { path: string; data: string }[] };
          const keep = new Set(parsed.keep);
          for (const file of parsed.files) {
            const parts = file.path.split("/");
            if (parts.length !== 2 || !SEGMENT.test(parts[0]) || !FILE.test(parts[1])) throw new Error("path");
            fs.mkdirSync(path.join(exportDir, parts[0]), { recursive: true });
            fs.writeFileSync(path.join(exportDir, parts[0], parts[1]), Buffer.from(file.data, "base64"));
          }
          for (const rel of listPngs()) {
            if (!keep.has(rel)) fs.rmSync(path.join(exportDir, rel), { force: true });
          }
          for (const dir of fs.existsSync(exportDir) ? fs.readdirSync(exportDir) : []) {
            const full = path.join(exportDir, dir);
            try {
              if (fs.statSync(full).isDirectory() && fs.readdirSync(full).length === 0) fs.rmdirSync(full);
            } catch {
              /* dossier verrouillé : ignoré */
            }
          }
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(JSON.stringify({ ok: true, folder: exportDir }));
        } catch {
          res.statusCode = 400;
          res.end('{"ok":false}');
        }
      });
      return;
    }
    if (url !== "/api/library") {
      next();
      return;
    }
    if (req.method === "GET") {
      const body = fs.existsSync(libraryFile)
        ? fs.readFileSync(libraryFile)
        : Buffer.from('{"version":1,"buttons":[]}\n');
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(body);
      return;
    }
    if (req.method === "PUT") {
      void readBody(req).then((raw) => {
        try {
          const parsed = JSON.parse(raw) as { version?: number; buttons?: unknown };
          if (parsed.version !== 1 || !Array.isArray(parsed.buttons)) throw new Error("format");
          fs.mkdirSync(path.dirname(libraryFile), { recursive: true });
          if (fs.existsSync(libraryFile)) fs.copyFileSync(libraryFile, `${libraryFile}.bak`);
          fs.writeFileSync(libraryFile, raw);
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end('{"ok":true}');
        } catch {
          res.statusCode = 400;
          res.end('{"ok":false}');
        }
      });
      return;
    }
    res.statusCode = 405;
    res.end();
  };

  return {
    name: "library-api",
    configureServer(server) {
      server.middlewares.use(handle);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handle);
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [libraryApi()],
  server: {
    port: 5173,
    strictPort: false,
    watch: { ignored: ["**/banque/**"] },
  },
});
