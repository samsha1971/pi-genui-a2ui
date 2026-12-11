import { build } from "esbuild";
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

const result = await build({
  entryPoints: ["web/card.tsx"],
  outfile: "web/card.js",
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["safari16.2", "chrome111", "firefox111"],
  loader: { ".woff2": "dataurl" },
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
  metafile: true,
});
const size = (await stat("web/card.js")).size;
if (size > 2 * 1024 * 1024) throw new Error(`Card exceeds Pi Web's 2 MiB limit: ${size} bytes`);
console.log(`Built web/card.js (${size} bytes)`);

const packages = new Set();
for (const input of Object.keys(result.metafile.inputs)) {
  const parts = input.replace(/\\/g, "/").split("/");
  const index = parts.lastIndexOf("node_modules");
  if (index < 0) continue;
  const name = parts[index + 1].startsWith("@")
    ? `${parts[index + 1]}/${parts[index + 2]}`
    : parts[index + 1];
  packages.add(name);
}
const notices = [];
for (const name of [...packages].sort()) {
  const dir = join("node_modules", ...name.split("/"));
  const files = await readdir(dir);
  const license = files.find((file) => /^licen[cs]e(?:[-._].*)?$/i.test(file));
  if (!license) throw new Error(`Missing license file for bundled package ${name}`);
  const metadata = JSON.parse(await readFile(join(dir, "package.json"), "utf8"));
  notices.push(`===== ${name}@${metadata.version} =====\n${await readFile(join(dir, license), "utf8")}`);
}
await writeFile("web/THIRD_PARTY_LICENSES.txt", notices.join("\n\n"));
