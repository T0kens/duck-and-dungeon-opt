import { defineConfig } from "vite";
import { resolve } from "node:path";
import { readFile } from "node:fs/promises";

export default defineConfig({
  plugins: [{
    name: "local-extension-manifest",
    configureServer(server) {
      const allowedOrigins = new Set([
        "https://www.owlbear.rodeo",
        "https://owlbear.rodeo"
      ]);
      server.middlewares.use(async (req, res, next) => {
        const origin = req.headers.origin;
        if (origin && allowedOrigins.has(origin)) {
          res.setHeader("Access-Control-Allow-Origin", origin);
          res.setHeader("Vary", "Origin");
          res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
          res.setHeader("Access-Control-Allow-Headers", "*");
          if (req.headers["access-control-request-private-network"] === "true") {
            res.setHeader("Access-Control-Allow-Private-Network", "true");
          }
          if (req.method === "OPTIONS") {
            res.statusCode = 204;
            res.end();
            return;
          }
        }
        if (req.url?.split("?")[0] !== "/manifest.json") return next();
        try {
          const manifest = JSON.parse(await readFile(resolve(process.cwd(), "public/manifest.json"), "utf8"));
          const host = req.headers.host || "localhost:5173";
          manifest.background_url = `http://${host}/index.html?v=${manifest.version}`;
          if (manifest.action) {
            manifest.action.icon = `http://${host}/icons/duck-and-dungeon.svg?v=2`;
            manifest.action.popover = `http://${host}/initiative.html?v=${manifest.version}`;
          }
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          if (!origin) {
            res.setHeader("Access-Control-Allow-Origin", "https://www.owlbear.rodeo");
          }
          res.end(JSON.stringify(manifest));
        } catch (error) {
          next(error as Error);
        }
      });
    }
  }],
  // Relative asset paths support both localhost development and GitHub Pages project URLs.
  base: "./",
  publicDir: "public",
  server: {
    cors: { origin: ["https://www.owlbear.rodeo", "https://owlbear.rodeo"] },
    host: "0.0.0.0",
    port: 5174,
    strictPort: true
  },
  build: {
    rollupOptions: {
      input: {
        background: resolve(process.cwd(), "index.html"),
        conditions: resolve(process.cwd(), "conditions.html"),
        overlay: resolve(process.cwd(), "overlay.html"),
        initiative: resolve(process.cwd(), "initiative.html"),
        initiativeRemove: resolve(process.cwd(), "initiative-remove.html"),
        combatStats: resolve(process.cwd(), "combat-stats.html")
      }
    }
  }
});
