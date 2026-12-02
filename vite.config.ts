import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { createReadStream, readFileSync } from "node:fs";
import { componentTagger } from "lovable-tagger";

const ocrAssets: Record<string, string> = {
  "worker.min.js": "node_modules/tesseract.js/dist/worker.min.js",
  "tesseract-core-lstm.wasm.js": "node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js",
  "tesseract-core-simd-lstm.wasm.js": "node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
  "tesseract-core-relaxedsimd-lstm.wasm.js": "node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js",
  "por.traineddata.gz": "node_modules/@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz",
};

function ocrLocal() {
  return {
    name: "ocr-local",
    configureServer(server: import("vite").ViteDevServer) {
      server.middlewares.use("/ocr", (req, res, next) => {
        const arquivo = ocrAssets[(req.url ?? "").split("?")[0].replace(/^\//, "")];
        if (!arquivo) return next();
        res.setHeader("Content-Type", arquivo.endsWith(".js") ? "application/javascript" : "application/octet-stream");
        createReadStream(path.resolve(arquivo)).pipe(res);
      });
    },
    generateBundle(this: import("rollup").PluginContext) {
      for (const [nome, arquivo] of Object.entries(ocrAssets))
        this.emitFile({ type: "asset", fileName: `ocr/${nome}`, source: readFileSync(path.resolve(arquivo)) });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  define: { __SITE_BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  base: mode === "production" ? "/planilhas-de-conferencia/" : "/",
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), ocrLocal(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: [
      {
        find: /^@\/lib\/transformSpreadsheet$/,
        replacement: path.resolve(__dirname, "./src/lib/transformSpreadsheetSafe.ts"),
      },
      {
        find: "@",
        replacement: path.resolve(__dirname, "./src"),
      },
    ],
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
}));
