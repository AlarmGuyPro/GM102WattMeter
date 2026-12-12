// Builds the UI. The panel source in src/ is shared:
//   standalone  -> ../src/GM102.App/wwwroot/app.js (React bundled in)
//   (later) zeus -> dist/gm102.js (React left external; Zeus provides it)
import { build } from "esbuild";

await build({
  entryPoints: ["src/standalone.tsx"],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  jsx: "automatic",
  outfile: "../src/GM102.App/wwwroot/app.js",
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
  legalComments: "linked",
  // Fonts are bundled so the app works offline; esbuild writes them beside app.js and app.css.
  loader: { ".woff2": "file", ".woff": "file" },
  assetNames: "fonts/[name]-[hash]",
  logLevel: "info",
});
