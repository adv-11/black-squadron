# Black Squadron 1.0.0

## What ships

The ZIP contains the compiled web client, third-party license data, the MIT license and an install guide. Extract it to a permanent folder before selecting it in the desktop app. It uses the existing server. No provider credentials, conversation database, example project or server executable are included.

The source is a [patch](source/changes.patch) and [new files](source/overlay) against [upstream revision 684b612](https://github.com/pingdotgg/t3code/commit/684b612c377508e3446a8da772b5d8d5464d6a30). The patch also contains the optional server and contract changes for a shared reading position. Installing the ZIP leaves that server code untouched.

## Verify a download

Download [SHA256SUMS.txt](https://github.com/adv-11/black-squadron/releases/latest/download/SHA256SUMS.txt) from the same release as the ZIP. In PowerShell run `Get-FileHash .\Black-Squadron.zip -Algorithm SHA256`. On macOS or Linux use `shasum -a 256 Black-Squadron.zip`. Compare the full hash with the ZIP entry before trusting the folder.

## Build from source

Use a clean clone, Git, Node.js 26 and the Vite+ CLI (`vp`) on your PATH. Packaging uses Windows tar or the `zip` command on macOS and Linux. A full upstream workspace install needs network access and several gigabytes of disk space. Review the scripts and patch before running them.

```sh
git clone https://github.com/adv-11/black-squadron.git
cd black-squadron
git checkout v1.0.0
node scripts/build.mjs
```

The script fetches the pinned revision into `upstream/`, checks and applies the patch, copies the new files, installs the locked dependencies, builds the frontend and writes `out/Black-Squadron.zip`. It refuses to overwrite a previous checkout or package. The release was built in the development checkout. The patch was checked against the pinned revision and the overlay compared with the working files. The fresh-clone installation script was not tested end to end on other platforms. Archive timestamps and build environments can change the output hash.

## Checks

| Check | Result |
| --- | --- |
| Production web build on Windows | Passed, 8,139 modules transformed |
| Focused formatting | 31 files passed |
| Focused lint and type checks | 28 files passed |
| Web translation catalogs | All 11 passed `gt generate --check` |
| Composer controls and diagram parsing | 12 tests passed using installed Chrome for browser cases |
| Archive extraction | All files compared byte for byte with the staged package |

The broader `vp run check:changed` run was incomplete. It reported dependency and tooling errors in the mobile, desktop and marketing workspaces, unused exports, and a missing Playwright Chromium executable. Formatting and web catalog failures were corrected and rechecked separately. The complete workspace check has no passing result. Live paid research runs, native mobile clients and compatibility with other desktop versions remain unverified.

## Agent map benchmark

Run `node scripts/benchmark.mjs` from the root with Node.js 26. It imports the same grouping and tree functions used in the app and needs no dependency install.

The **simulated** workload has a parent run, 24 agents and 92 repeated tool calls. Each iteration groups all activities by agent and action, builds the final four-group page with its ancestors, and marks the selected branch. After 1,000 warm-up calls, the script times 50 batches of 200 operations. It reports the median and nearest-rank 95th percentile of the batch means in milliseconds per operation.

| Environment | Median | p95 |
| --- | ---: | ---: |
| Windows, Intel Core Ultra 7 255H, Node.js 26.14.0 | 0.0208 ms | 0.0331 ms |

These figures measure in-memory processing only. They exclude React rendering, graphics, network latency and model time. They do not establish a frame rate or a speedup over the upstream app.

## JavaScript size

Production feature chunks measured individually with Node’s `gzipSync`. The totals a browser downloads also depend on shared modules, assets and cache state.

| Entry | Gzip bytes |
| --- | ---: |
| Agent map | 18,162 |
| Diagrams | 10,120 |
| Deep research and Critic, shared | 5,736 |
| Catch me up | 4,973 |
| Training runs | 4,305 |
| Project skills | 2,511 |
| Scratchpad | 2,215 |
| Context window | 1,320 |
| Task schemas | 1,280 |
| Record detail | 1,060 |
