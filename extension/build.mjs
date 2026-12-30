// Builds the extension into dist/, checks it against the Chrome Web Store's rules, and packs it
// into public/gloss-extension.zip: the file to upload to the store, and the site's download
// until the extension is listed there. `--watch` rebuilds on change and skips the zip.
// `--local` builds a copy that talks to the dev server on localhost:3100 instead, into
// dist-local/, named "Gloss (local)" so it can sit beside the real one. `--server=https://...`
// does the same for a Gloss server of your own, into dist-own/.
import { build, context } from "esbuild";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { check } from "./check.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const local = process.argv.includes("--local");
const HOME = "https://www.usegloss.io";
const own = process.argv.find((a) => a.startsWith("--server="))?.slice("--server=".length);
const server = new URL(own ?? (local ? "http://localhost:3100" : HOME)).origin;
const out = process.argv.find((a) => a.startsWith("--out="))?.slice("--out=".length);
const dist = out ?? join(here, server === HOME ? "dist" : local ? "dist-local" : "dist-own");
const zipPath = join(here, "..", "public", "gloss-extension.zip");
const watch = process.argv.includes("--watch");

const options = {
  entryPoints: ["background", "content", "site", "options", "key"].map((n) => join(here, "src", `${n}.ts`)),
  outdir: dist,
  bundle: true,
  format: "iife",
  target: "chrome120",
  // Kept readable: store reviewers read it, and so can anyone curious.
  minify: false,
  legalComments: "inline",
  logLevel: out ? "warning" : "info",
  define: { __GLOSS_SERVER__: JSON.stringify(server) },
};

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(join(here, "static"), dist, { recursive: true });
if (server !== HOME) {
  // Every address of the real site becomes this server's: permissions, the content security policy, links.
  for (const f of ["manifest.json", "options.html"]) writeFileSync(join(dist, f), readFileSync(join(dist, f), "utf8").replaceAll(HOME, server));
  const manifest = JSON.parse(readFileSync(join(dist, "manifest.json"), "utf8"));
  manifest.name = manifest.short_name = `Gloss (${local ? "local" : new URL(server).host})`;
  writeFileSync(join(dist, "manifest.json"), JSON.stringify(manifest, null, 2));
}

if (watch) {
  const ctx = await context(options);
  await ctx.watch();
} else {
  await build(options);
  if (server !== HOME) {
    console.log(`Built ${basename(dist)}, which talks to ${server}`);
    process.exit(0);
  }
  check(dist);
  writeFileSync(zipPath, zip(dist));
  console.log(`Packed ${relative(process.cwd(), zipPath)} (${(statSync(zipPath).size / 1024).toFixed(0)} KB)`);
}

/* A zip of stored files with fixed dates, so the same build always packs to the same bytes. */
function zip(root) {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name !== ".DS_Store") files.push({ name: relative(root, p).split("\\").join("/"), data: readFileSync(p) });
    }
  };
  walk(root);

  const table = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = (b) => {
    let c = 0xffffffff;
    for (const x of b) c = table[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  // 1 January 2026, as MS-DOS writes it.
  const time = 0;
  const date = ((2026 - 1980) << 9) | (1 << 5) | 1;

  const chunks = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, "utf8");
    const crc = crc32(f.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(f.data.length, 18);
    local.writeUInt32LE(f.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, name, f.data);

    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(20, 6);
    head.writeUInt16LE(0x0800, 8);
    head.writeUInt16LE(0, 10);
    head.writeUInt16LE(time, 12);
    head.writeUInt16LE(date, 14);
    head.writeUInt32LE(crc, 16);
    head.writeUInt32LE(f.data.length, 20);
    head.writeUInt32LE(f.data.length, 24);
    head.writeUInt16LE(name.length, 28);
    head.writeUInt32LE(offset, 42);
    central.push(head, name);
    offset += local.length + name.length + f.data.length;
  }
  const size = central.reduce((a, b) => a + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, ...central, end]);
}
