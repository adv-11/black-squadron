// Build the add-on in a separate checkout of the exact compatible upstream revision.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const work = resolve(root, "upstream");
const upstream = "684b612c377508e3446a8da772b5d8d5464d6a30";
if (existsSync(work)) throw Error("Choose a fresh copy of Black Squadron. The upstream directory already exists.");
mkdirSync(work);
const run = (exe, ...args) => execFileSync(exe, args, { cwd: work, stdio: "inherit" });
run("git", "init", "-q");
run("git", "config", "core.autocrlf", "false");
run("git", "fetch", "--depth=1", "https://github.com/pingdotgg/t3code.git", upstream);
run("git", "checkout", "--detach", "FETCH_HEAD");
run("git", "apply", "--check", resolve(root, "source/changes.patch"));
run("git", "apply", resolve(root, "source/changes.patch"));
cpSync(resolve(root, "source/overlay"), work, { recursive: true });
const win = process.platform === "win32";
if (win) run("cmd.exe", "/d", "/c", "vp i --frozen-lockfile");
else run("vp", "i", "--frozen-lockfile");
const env = { ...process.env, T3CODE_WEB_SOURCEMAP: "0" };
delete env.VITE_HTTP_URL;
delete env.VITE_WS_URL;
execFileSync(win ? "cmd.exe" : "vp", win ? ["/d", "/c", "vp build"] : ["build"], {
  cwd: resolve(work, "apps/web"), env, stdio: "inherit"
});
run(process.execPath, resolve(root, "scripts/pack.mjs"), work);
