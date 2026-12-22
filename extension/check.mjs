// What the Chrome Web Store turns a package down for, checked before it is packed.
// The rules: https://developer.chrome.com/docs/webstore/program-policies/policies
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** Asking for more than this needs a new justification in store/listing.md, and a slower review. */
const PERMISSIONS = ["activeTab", "contextMenus", "scripting", "storage"];
const HOSTS = ["https://www.usegloss.io/*"];

export function check(dist) {
  const wrong = [];
  const need = (ok, what) => ok || wrong.push(what);
  const read = (f) => readFileSync(join(dist, f), "utf8");
  const m = JSON.parse(read("manifest.json"));

  need(m.manifest_version === 3, "The manifest must be version 3.");
  need(m.name.length <= 75, `The name is ${m.name.length} characters; the store takes 75.`);
  need(m.description.length <= 132, `The description is ${m.description.length} characters; the store takes 132.`);
  need(/^\d+(\.\d+){0,3}$/.test(m.version), `"${m.version}" is not a version the store takes.`);
  need(!("key" in m) && !("update_url" in m), "The store sets key and update_url itself.");
  need(JSON.stringify([...m.permissions].sort()) === JSON.stringify(PERMISSIONS), `Permissions changed: ${m.permissions}.`);
  need(JSON.stringify(m.host_permissions) === JSON.stringify(HOSTS), `Host permissions changed: ${m.host_permissions}.`);
  need(!m.optional_permissions && !m.optional_host_permissions, "Optional permissions need a justification too.");
  need(m.content_scripts.every((c) => c.matches.every((x) => HOSTS.includes(x))), "Content scripts may only run on the Gloss site by themselves.");

  const named = [m.background.service_worker, m.options_ui.page, "key.html", "cannot-read.html", "content.js", ...Object.values(m.icons), ...Object.values(m.action.default_icon), ...m.content_scripts.flatMap((c) => c.js)];
  for (const f of named) need(existsSync(join(dist, f)), `${f} is named but missing.`);
  for (const [size, f] of Object.entries(m.icons)) {
    const png = readFileSync(join(dist, f));
    need(png.readUInt32BE(16) === Number(size) && png.readUInt32BE(20) === Number(size), `${f} is not ${size}x${size}.`);
  }

  const files = readdirSync(dist, { recursive: true }).map(String).filter((f) => statSync(join(dist, f)).isFile());
  for (const f of files) {
    need(/\.(js|html|json|woff2|png)$/.test(f), `${f} has no business in the package.`);
    if (!/\.(js|html|json)$/.test(f)) continue;
    const text = read(f);
    need(!/\beval\s*\(|new Function\s*\(|importScripts\s*\(/.test(text), `${f} runs code from text.`);
    need(!/<script[^>]+src=["']?(https?:)?\/\//i.test(text), `${f} loads a script from the web.`);
    need(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(text) || f.endsWith(".js"), `${f} has a script written into it.`);
    need(!/localhost|127\.0\.0\.1/.test(text), `${f} names a local server.`);
    need(!/tgp_v1_[\w-]{12,}/.test(text), `${f} holds what looks like a Together key.`);
  }
  if (wrong.length) {
    console.error(`Not fit for the Chrome Web Store:\n${wrong.map((w) => `  - ${w}`).join("\n")}`);
    process.exit(1);
  }
  console.log(`Gloss ${m.version} passes the store checks (${files.length} files)`);
}
