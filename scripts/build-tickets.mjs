import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { compile } from "svelte/compiler";

await build({
  entryPoints: ["src/tickets/entry.js"],
  outfile: "public/assets/tickets.js",
  bundle: true,
  minify: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  conditions: ["browser", "production", "svelte"],
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "svelte",
      setup(build) {
        build.onLoad({ filter: /\.svelte$/ }, async ({ path }) => {
          const out = compile(await readFile(path, "utf8"), {
            filename: path,
            generate: "client",
            dev: false,
          });
          if (out.warnings.length)
            throw new Error(out.warnings.map((w) => w.message).join("\n"));
          return { contents: out.js.code, loader: "js" };
        });
      },
    },
  ],
});
