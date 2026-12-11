import { readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { build } from "esbuild";
import { compile } from "svelte/compiler";

const result = await build({
  entryPoints: ["src/tickets/entry.js"],
  outdir: "public/assets",
  entryNames: "tickets-[hash]",
  metafile: true,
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

const bundle = Object.entries(result.metafile.outputs).find(([, meta]) => meta.entryPoint === "src/tickets/entry.js");
if (!bundle) throw new Error("Missing ticket entry bundle");
await writeFile("components/ticket-bundle.json", JSON.stringify(basename(bundle[0])) + "\n");
