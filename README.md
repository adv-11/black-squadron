![Black Squadron – See who did what. An unofficial frontend for T3 Code.](media/cover.png)

# Black Squadron

**[Download the frontend ZIP](https://github.com/adv-11/black-squadron/releases/latest/download/Black-Squadron.zip)** · [Watch the 22-second demo](https://github.com/adv-11/black-squadron/releases/latest/download/Black-Squadron.mp4) · [Get just the theme](https://github.com/adv-11/black-squadron/releases/latest/download/black-squadron.json) · [Checksums](https://github.com/adv-11/black-squadron/releases/latest/download/SHA256SUMS.txt)

Three agents worked on a checkout bug while you were away. Which one found the cause? What changed? Did the tests pass? Follow the branches of the **Agent map** and open **Catch me up** to see what happened.

[![Screen recording of a simulated checkout bug. Three branches trace the cause, fix the checkout handler and test retries. The user filters to tests, then reads the brief.](media/walkthrough.gif)](https://github.com/adv-11/black-squadron/releases/latest/download/Black-Squadron.mp4)

*Recorded in the app with a simulated checkout project. The preview plays once. [Open the still image](media/agent-map.png) or click the preview for the captioned 1080p recording.*

## Install

Built for **T3 Code Desktop 0.1.16**. You keep your existing desktop app, server and providers. Other versions may use a different protocol.

1. [Download Black-Squadron.zip](https://github.com/adv-11/black-squadron/releases/latest/download/Black-Squadron.zip) and extract it somewhere permanent. Use the release ZIP, as GitHub’s automatic source archive requires a build.
2. In the desktop app, choose **View → Use Custom Frontend…** and select the extracted folder containing `index.html`. On Windows, press **Alt** to reveal the menu if it’s hidden.
3. Review the trust prompt. A custom frontend has access to your session. Only continue if you trust the code. Open a chat and choose **Customize bar → Use Black Squadron theme** for the black and crimson look. Choose **Dark** in Appearance if you use a light system theme.

**To switch back**, choose **View → Restore Bundled Frontend**. Your palette is a separate preference in Settings → Appearance. For an update, extract the new ZIP to a fresh folder and select it from View.

## What happened while I was away?

**Catch me up** puts unanswered requests first. Expand an outcome to check its record. Choose **Mark as caught up** to start the next brief from there. The brief uses loaded thread history and flags gaps. With the stock server, the reading position can stay local to this client.

![Catch me up shows the outcome and checkout.ts as the one changed file in the simulated project.](media/brief.png)

**Agent map** puts the run at the root and delegated work on branches. Select **Agents** for the handoffs, **Tests** for the checks, or combine filters. Open a record to inspect the log or diff when available. **Take it apart** separates grouped calls. Drag to orbit, or replay recent events at your own pace.

## Make the bar yours

![Customize bar with visibility, ordering, context-on-open and theme controls above a simulated agent tree.](media/controls.png)

Use the sliders at the right edge to hide panels, reorder them, or stop Context opening on desktop. **Reset** restores the default layout. Send and Steer share a short hyperspace effect. Queue keeps a distinct icon. Reduced motion turns off the flight effect.

| When you want to… | Open |
| --- | --- |
| Check how much room the model has left | **Context** shows token usage and remaining capacity when the provider reports them. |
| Keep an idea out of the conversation | **Scratchpad** saves notes locally by project. Anyone with access to that app profile may be able to read them. Keep secrets elsewhere. |
| Find a skill for the current task | **Project skills** searches the selected provider’s skills and suggests matches from the project and thread. |
| Investigate a question | **Deep research** asks your agent for sources, claim confidence and ranked ideas. Check the cited sources yourself. |
| Challenge an approach | **Critic** asks for weaknesses in severity order and a cheap way to test each one. |
| Explain the system | **Diagrams** reads supported workflows, package manifests and metrics logs. Inspect connections and export SVG. |
| Compare model runs | **Training runs** plots numeric series from up to six CSV, TSV or JSONL logs. Refresh to read updated files. |

Research and critique start real provider runs and may use your subscription or credits. Tool access, delegation and structured results depend on the provider. If there’s no structured result, check the thread.

## Measurements

**12 focused tests passed** across the composer controls and diagram parser. The production Agent map entry is **17.7 KiB** gzipped. Catch me up is **4.9 KiB**. These sizes exclude shared dependencies.

On a simulated run with 24 agents and 92 tool calls, grouping the activity and building a four-group tree took **0.0208 ms median** and **0.0331 ms p95** per operation across 50 batch averages on an Intel Core Ultra 7 255H. This measures data processing alone. See [the benchmark, build instructions and test limits](VERIFICATION.md).

## Source and credits

This is an independent, unofficial frontend based on [T3 Code](https://github.com/pingdotgg/t3code/tree/684b612c377508e3446a8da772b5d8d5464d6a30). It is unaffiliated with T3 Tools, Lucasfilm and Disney. The spacecraft artwork is drawn in code. [MIT license](LICENSE) · [Upstream trademark policy](https://github.com/pingdotgg/t3code/blob/684b612c377508e3446a8da772b5d8d5464d6a30/TRADEMARK.md)

## What I’d improve next

- **Navigate the tree from the keyboard.** Move between agents with the arrow keys and press Enter to inspect one. Keep camera controls separate.
- **Answer from the brief.** Jump directly from a pending approval or question to the exact request in chat.
- **Keep your place.** When a filter changes, preserve the camera and selected agent whenever that agent is still visible.
