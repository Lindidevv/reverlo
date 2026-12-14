import { cp } from "node:fs/promises";
import { build } from "esbuild";

await cp("web/public/scene", "site/scene", { recursive: true });

await build({
  entryPoints: ["site-src/hero.js", "site-src/sky.js"],
  bundle: true,
  format: "esm",
  minify: true,
  target: "es2022",
  outdir: "site/js",
});
