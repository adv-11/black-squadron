import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const dest = join(root, "out/Black-Squadron");
const zip = join(root, "out/Black-Squadron.zip");
const dist = resolve(process.argv[2] ?? "upstream", "apps/web/dist");
if (existsSync(dest) || existsSync(zip)) throw Error("Move the previous build out of out/ first.");
const html = readFileSync(join(dist, "index.html"), "utf8");
if (!html.includes("Black Squadron") || html.includes("@vite/client")) throw Error("Expected a Black Squadron production build.");
mkdirSync(dest, { recursive:true });
for (const name of ["index.html", "epub-preview.html", "assets", "squadron.svg", "manifest.webmanifest", "third-party-licenses.json"]) {
  cpSync(join(dist, name), join(dest, name), {recursive:true, filter: name=>!name.endsWith(".map")});
}
for (const file of Object.values(JSON.parse(readFileSync(join(dist, ".vite/manifest.json"), "utf8")))) {
  if (existsSync(join(dest, file.file))) continue;
  // Upstream's dropUnreferencedAssetsPlugin runs after the worker manifest is collected.
  if (file.isWorkerEntry && !existsSync(join(dist, file.file))) {
    const referenced = readdirSync(dest, { recursive: true }).some(name =>
      /\.(?:m?js|css|html|json|webmanifest)$/.test(name) &&
      readFileSync(join(dest, name)).includes(basename(file.file)));
    if (!referenced) {
      console.log("Unreferenced worker omitted by Vite:", file.file);
      continue;
    }
  }
  throw Error("Missing asset "+file.file);
}
cpSync(join(root, "LICENSE"), join(dest, "LICENSE.txt"));
writeFileSync(join(dest, "INSTALL.txt"), [
  "Black Squadron 1 (v1.1.0) | Unofficial custom frontend for T3 Code Desktop 0.1.16",
  "Independent project. No affiliation with T3 Tools, Lucasfilm or Disney.",
  "",
  "1. Extract this entire folder to a permanent location.",
  "2. In the desktop app choose View > Use Custom Frontend and select the folder with index.html.",
  "3. Review the trust prompt. Custom frontends can access your session. Only use a build you trust.",
  "4. Open a chat and use the sliders at the right end of the bar to pick ML, Paper or Build and apply the theme.",
  "",
  "Undo with View > Restore Bundled Frontend. Pick a different theme in Appearance if desired.",
  "Source, checksums and help: https://github.com/adv-11/black-squadron"
].join("\n"));
const names = readdirSync(dest);
if (process.platform === "win32") execFileSync("tar.exe", ["-a", "-cf", zip, ...names], { cwd:dest });
else execFileSync("zip", ["-qr", zip, ...names], { cwd:dest });
console.log(zip);