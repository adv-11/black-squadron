![Black Squadron 1, an unofficial frontend for T3 Code.](media/cover.png)

# Black Squadron 1

**[Download the frontend ZIP](https://github.com/adv-11/black-squadron/releases/latest/download/Black-Squadron.zip)** · [Watch the 43-second film](https://github.com/adv-11/black-squadron/releases/latest/download/Black-Squadron.mp4) · [Get just the theme](https://github.com/adv-11/black-squadron/releases/latest/download/black-squadron.json) · [Checksums](https://github.com/adv-11/black-squadron/releases/latest/download/SHA256SUMS.txt)

See which agent changed a file, which project needs an answer, and whether two training runs are fair to compare. Put the tools you actually use above the chat.

[![A staged checkout prompt makes the jump to a three-agent tree in a simulated project.](media/walkthrough.gif)](https://github.com/adv-11/black-squadron/releases/latest/download/Black-Squadron.mp4)

*The preview plays once. [Open the still image](media/agent-map.png) or download the 1080p film with optional English captions. The film uses a staged composer, the real send effect and app captures with simulated projects. The final training layout puts the seed warning beside the chart on wide screens.*

## Install

Built for **T3 Code Desktop 0.1.16**. You keep your existing desktop app, server and providers. Other versions may use a different protocol.

1. [Download Black-Squadron.zip](https://github.com/adv-11/black-squadron/releases/latest/download/Black-Squadron.zip) and extract it somewhere permanent. Use the release ZIP, as GitHub’s automatic source archive requires a build.
2. In the desktop app, choose **View → Use Custom Frontend…** and select the extracted folder containing `index.html`. On Windows, press **Alt** to reveal the menu if it’s hidden.
3. Review the trust prompt. A custom frontend has access to your session. Only continue if you trust the code. Open a chat and choose **Customize bar → Use Black Squadron theme** for the black and crimson look. Choose **Dark** in Appearance if you use a light system theme.

**To switch back**, choose **View → Restore Bundled Frontend**. Your palette is a separate preference in Settings → Appearance. For an update, extract the new ZIP to a fresh folder and select it from View.

## Make the bar yours

Choose the **sliders** at the right end of the bar. Start with **ML** for experiments, **Paper** for research, or **Build** for a hackathon or a large codebase. Hide and reorder individual tools, choose whether Context opens on desktop, or use **Reset** to start over. The bar is saved on this client and applies across projects.

*Simulated checkout project*

![Customize bar with three starting layouts, visibility, ordering and optional failed checks. Simulated project.](media/controls.png)

| If you need to… | Start here |
| --- | --- |
| Find the next decision | **Inbox → Needs you** filters loaded threads across connected projects. Open a thread to respond in chat. |
| Trace an edit | **Agent map → Replay** steps through recorded actions, logs and diffs. Scrubbing never reruns a command. Exit replay to return to current activity. |
| Check on a failed build | Turn on **Show failed checks near the composer**. Inspect the recorded output or dismiss the hint. It checks the latest run’s most recent 128 visible records. |
| Check the model’s remaining room | **Context** shows reported usage and capacity. When reports exist on both sides of compaction, compare **Before**, **After** and **Latest**. |
| Compare experiments | **Training runs** accepts up to six CSV, TSV or JSONL logs. Pick two and scrub their shared steps. Swap the baseline, compare settings and use **Refresh** to reread the logs. |

*Simulated training logs*

![Simulated reward comparison with different random seeds and learning rates.](media/training.png)

In this simulated example the candidate scores 71 against 59 at the same step. Both the seed and learning rate changed. A 12-point difference alone can’t tell you which change helped.

## The other five tools

**Catch me up** puts unanswered requests first. Expand an outcome to see its record. Choose **Mark as caught up** to start the next brief from there. The brief flags gaps in loaded thread history. With the stock server, the reading position can stay local to this client.

*Simulated checkout project*

![Catch me up shows the outcome and checkout.ts as the changed file in the simulated project.](media/brief.png)

- **Scratchpad** keeps project notes on this device, out of chat. Anyone with access to the app profile may be able to read them. Keep secrets elsewhere.
- **Project skills** searches the selected provider’s skills and suggests matches from the project and thread.
- **Deep research** asks the agent for sources, confidence in each claim and ranked ideas. Check the cited sources yourself.
- **Critic** asks for weaknesses in severity order and a cheap way to test each one.
- **Diagrams** reads supported workflows, package manifests and metric logs. Inspect connections and export SVG.

Research and critique start real provider runs and may use your subscription or credits. Available tools depend on the provider and workspace. Send and Steer share the hyperspace effect. Reduced motion disables it.

## Measurements

**13 focused tests passed** across the composer controls and diagram parser. The production Agent map entry is **14.6 KiB** gzipped. Catch me up is **4.8 KiB**. These sizes exclude shared dependencies.

On a simulated run with 24 agents and 92 tool calls, grouping the activity and building a four-group tree took **0.0311 ms median** and **0.0413 ms p95** per operation across 50 batch averages on an Intel Core Ultra 7 255H. This measures data processing alone. See [the benchmark, build instructions and test limits](VERIFICATION.md).

## Source and credits

This is an independent, unofficial frontend based on [T3 Code](https://github.com/pingdotgg/t3code/tree/684b612c377508e3446a8da772b5d8d5464d6a30). It is unaffiliated with T3 Tools, Lucasfilm and Disney. The spacecraft artwork is drawn in code. [MIT license](LICENSE) · [Upstream trademark policy](https://github.com/pingdotgg/t3code/blob/684b612c377508e3446a8da772b5d8d5464d6a30/TRADEMARK.md)

## What I’d improve next

- **Remember each project’s bar.** Return to the paper with Critic in reach, then switch to a hackathon with Inbox and Agent map ready.
- **Copy a comparison as Markdown.** Include both logs, metric, shared step, parameter differences and seed warning so the result can go straight into a lab notebook.
- **Jump to the exact request.** Open the pending question or approval in chat from Inbox or Catch me up.
