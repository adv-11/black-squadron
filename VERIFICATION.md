# Black Squadron 1 · v1.1.0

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
git checkout v1.1.0
node scripts/build.mjs
```

The script fetches the pinned revision into `upstream/`, checks and applies the patch, copies the new files, installs the locked dependencies, builds the frontend and writes `out/Black-Squadron.zip`. It refuses to overwrite a previous checkout or package. The release was built in the development checkout. The patch was checked against the pinned revision and the overlay compared with the working files. The fresh-clone installation script was not tested end to end on other platforms. Archive timestamps and build environments can change the output hash.

## Checks

| Check | Result |
| --- | --- |
| Production web build on Windows | Passed, 8,219 modules transformed |
| Focused formatting | 36 files passed |
| Focused lint and type checks | 33 files passed |
| Web translation catalogs | All 11 passed `gt generate --check` |
| Composer controls and diagram parsing | 13 tests passed using installed Chrome for browser cases |
| Archive extraction | All files compared byte for byte with the staged package |

The broader `vp run check:changed` run was incomplete. It reported dependency and tooling errors in the mobile, desktop and marketing workspaces, unused exports, and a missing Playwright Chromium executable. The web catalogs were corrected and rechecked separately. The React Compiler check passed across 32 files. The complete workspace check has no passing result. Live paid research runs, native mobile clients and compatibility with other desktop versions remain unverified.

## Visual checks

The isolated development client used the Replay provider and simulated in-memory project, thread and log data. The UI was inspected at 1440, 720 and 390 CSS pixels in both palette modes. These are responsive web checks. The ZIP does not replace native mobile apps. The film uses staged input and the real send effect, then app captures with editorial framing. Its final training comparison predates a layout refinement in the ZIP.

## Agent map benchmark

Run `node scripts/benchmark.mjs` from the root with Node.js 26. It imports the same grouping and tree functions used in the app and needs no dependency install.

The **simulated** workload has a parent run, 24 agents and 92 repeated tool calls. Each iteration groups all activities by agent and action, builds the final four-group page with its ancestors, and marks the selected branch. After 1,000 warm-up calls, the script times 50 batches of 200 operations. It reports the median and nearest-rank 95th percentile of the batch means in milliseconds per operation.

| Environment | Median | p95 |
| --- | ---: | ---: |
| Windows, Intel Core Ultra 7 255H, Node.js 26.14.0 | 0.0311 ms | 0.0413 ms |

These figures measure in-memory processing only. They exclude React rendering, graphics, network latency and model time. They do not establish a frame rate or a speedup over the upstream app.

## JavaScript size

Production feature chunks measured individually with Node’s `gzipSync`. The totals a browser downloads also depend on shared modules, assets and cache state.

| Entry | Gzip bytes |
| --- | ---: |
| Training runs, including the shared YAML parser | 40,145 |
| Agent map | 14,960 |
| Diagrams | 10,123 |
| Deep research and Critic, shared | 5,736 |
| Catch me up | 4,963 |
| Map data shared with failed checks | 4,689 |
| Context window | 3,243 |
| Inbox | 3,097 |
| Workspace file reader and shared helpers | 2,983 |
| Project skills | 2,514 |
| Scratchpad | 2,209 |
| Failed checks near the composer | 1,692 |
| Task schemas | 1,280 |
| Record detail | 1,067 |

Training runs is loaded on demand. It uses the repository’s existing YAML reader for config comparison. The timeline ships inside Agent map.
