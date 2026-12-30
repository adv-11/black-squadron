import {
  commandDisplayText,
  commandProgramName,
} from "@t3tools/client-runtime/work-log/command-label";
import {
  orchestrationV2RunWorkStartedAt,
  type OrchestrationV2ThreadProjection,
} from "@t3tools/contracts";
import type { OrchestrationV2ExecutionNode } from "@t3tools/contracts";
import type { OrchestrationV2ProjectedTurnItem } from "@t3tools/contracts";
import { fileBasename } from "@t3tools/shared/path";
import { resolveT3McpToolId } from "@t3tools/shared/t3McpToolPresentation";
import { resolveT3McpToolPresentation } from "@t3tools/shared/t3McpToolPresentationCopy";
import { dynamicToolTitle, formatReadToolLabel } from "@t3tools/shared/toolActivityCopy";
import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import { msg } from "gt-react";
import { m, type MessageResolver } from "../../i18n/messages";

export type MapPart = {
  id: string;
  parent: string | null;
  label: string;
  kind: "Run" | "Agent" | "Plan" | "Tool" | "File" | "Test" | "Result";
  status: string;
  /** Epoch milliseconds. */
  time: number;
  detail: string;
  groupKey?: string;
  groupLabel?: string;
  summary?: string;
  source?: OrchestrationV2ProjectedTurnItem;
};

export function partKindLabel(kind: string, resolve: MessageResolver = m): string {
  switch (kind) {
    case "Run":
      return resolve(msg({ context: "noun, one recorded run of the agent" })`Run`);
    case "Agent":
      return resolve(msg`Agent`);
    case "Plan":
      return resolve(msg({ context: "noun, an agent's plan" })`Plan`);
    case "Tool":
      return resolve(msg`Tool`);
    case "File":
      return resolve(msg`File`);
    case "Test":
      return resolve(msg`Test`);
    case "Result":
      return resolve(msg`Result`);
    default:
      return kind;
  }
}

// Only commands that are unambiguously a test runner invocation become Test parts.
const TEST_COMMAND =
  /^(?:(?:npx|pnpm exec|bunx)\s+)?(?:vitest|jest|pytest|mocha|python(?:3)? -m (?:pytest|unittest)|uv run pytest|go test|cargo test|playwright test)(?:[\s;|&]|$)/iu;

const POWERSHELL_COMMAND =
  /^(?:powershell|pwsh)(?:\.exe)?(?:\s+-(?:NoProfile|NoLogo|NonInteractive))*\s+-(?:Command|c)\s+(?=[^"'\s])/iu;

// Skip simple setup statements while keeping separators inside quoted paths and PATH values.
const SHELL_SETUP =
  /^(?:\$env:\w+\s*=|(?:cd|(?:set|push|pop)-location)(?=\s|;))(?:"(?:[^"`]|`.)*"|'(?:[^']|'')*'(?!')|[^"';\r\n&|])*(?:;|&&|\r?\n)\s*/iu;
const SHELL_WORD = /^(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([^\s"';&|<>]+))(?=[\s;&|<>]|$)/u;
const PACKAGE_TASK =
  /^(?:vp|npm|pnpm|yarn|bun)\s+(?:(?:run|run-script)\s+)?([\w:-]+)(?=[\s;&|]|$)/u;
const GIT_SUBCOMMAND =
  /^(?:(?:-C|-c)\s+(?:"[^"]*"|'[^']*'|[^\s"';&|]+)\s+|--no-pager\s+)*([a-z][a-z-]*)(?=[\s;&|]|$)/u;

type CommandAction = Pick<MapPart, "label" | "groupKey" | "groupLabel" | "kind">;

function shellWord(text: string): string | undefined {
  const match = SHELL_WORD.exec(text);
  return match?.[1] ?? match?.[2] ?? match?.[3];
}

export function commandAction(input: string, resolve: MessageResolver): CommandAction {
  let command = commandDisplayText(input).replace(POWERSHELL_COMMAND, "").trim();
  for (let setup = SHELL_SETUP.exec(command); setup; setup = SHELL_SETUP.exec(command)) {
    command = command.slice(setup[0].length);
  }
  command = command.replace(/^&\s*/u, "");
  const head = SHELL_WORD.exec(command);
  const executable = head?.[1] ?? head?.[2] ?? head?.[3];
  const program = executable
    ? fileBasename(executable)
        .toLowerCase()
        .replace(/\.(?:cmd|exe|bat)$/u, "")
    : "";
  const args = head ? command.slice(head[0].length).trimStart() : "";
  const invocation = `${program} ${args}`;

  const task = PACKAGE_TASK.exec(invocation)?.[1];
  if (
    task === "test" ||
    task?.startsWith("test:") ||
    TEST_COMMAND.test(invocation) ||
    (program === "node" && /^--test(?:\s|$)/u.test(args))
  ) {
    return { label: resolve(msg`Run tests`), groupKey: "test", kind: "Test" };
  }
  if (
    /^(?:latexmk|pdflatex|xelatex|lualatex|tectonic)(?:\s|$)/u.test(invocation) ||
    task === "build" ||
    task?.startsWith("build:") ||
    /^(?:cargo|go) build\b/u.test(invocation)
  ) {
    return { label: resolve(msg`Run build`), groupKey: "build", kind: "Tool" };
  }
  if (
    (task && /^(?:check|lint|typecheck|fmt|format)(?:[:-]|$)/u.test(task)) ||
    /^(?:tsc|eslint|oxlint|prettier|ruff|mypy|pyright)(?:\s|$)/u.test(invocation)
  ) {
    return { label: resolve(msg`Run checks`), groupKey: "check", kind: "Tool" };
  }
  if (program === "git") {
    const subcommand = GIT_SUBCOMMAND.exec(args)?.[1];
    const action = subcommand ? `git ${subcommand}` : "git";
    return { label: resolve(msg`Run ${{ action }}`), groupKey: action, kind: "Tool" };
  }
  if (program === "get-content" || program === "cat" || program === "head" || program === "tail") {
    const path = shellWord(args.replace(/^(?:-LiteralPath|-Path|--)\s+/iu, ""));
    const target = path && !/^[-$]/u.test(path) ? fileBasename(path) : "";
    return {
      label: formatReadToolLabel(target, 0, resolve),
      groupKey: "read",
      groupLabel: formatReadToolLabel("", 0, resolve),
      kind: "Tool",
    };
  }
  if (program === "rg" || program === "grep" || program === "select-string") {
    const label = /^--files(?=[\s;&|]|$)/u.test(args)
      ? resolve(msg`Find files`)
      : resolve(msg`Search code`);
    return { label, groupKey: "search", kind: "Tool" };
  }
  if (program === "node") {
    const script = shellWord(args);
    const action = script && !/^[-$]/u.test(script) ? fileBasename(script) : "Node.js";
    return {
      label: resolve(msg`Run ${{ action }}`),
      groupKey: "node",
      groupLabel: resolve(msg`Run ${{ action: "Node.js" }}`),
      kind: "Tool",
    };
  }
  const parsedProgram = commandProgramName(input);
  const label =
    parsedProgram && /^[\w.-]+$/u.test(parsedProgram)
      ? resolve(msg`Run ${{ action: parsedProgram }}`)
      : resolve(msg`Command`);
  return { label, groupKey: "shell", groupLabel: resolve(msg`Command`), kind: "Tool" };
}

function humanizeToolName(name: string): string {
  const tool = name.split(/__|[./:]/u).at(-1) ?? name;
  const words = tool
    .replace(/([a-z\d])([A-Z])/gu, "$1 $2")
    .replace(/[_-]+/gu, " ")
    .trim();
  return words.charAt(0).toUpperCase() + words.slice(1).toLowerCase();
}

const MAX_LABEL = 120;

function firstLine(text: string, fallback: string): string {
  const line =
    text
      .split("\n")
      .find((entry) => entry.trim().length > 0)
      ?.trim() ?? "";
  if (line.length === 0) return fallback;
  return line.length > MAX_LABEL ? `${line.slice(0, MAX_LABEL - 1)}…` : line;
}

function safeJson(value: unknown): string {
  if (value === undefined) return "";
  try {
    return JSON.stringify(value, null, 2) ?? "";
  } catch {
    return "";
  }
}

/**
 * Maps one run of a thread projection into flat, ID-linked parts for the work map.
 * Hidden reasoning and unsupported item kinds are skipped; parents are resolved through
 * the execution-node tree, falling back to the run.
 */
export function mapRun(
  projection: OrchestrationV2ThreadProjection,
  runId: string,
  resolve: MessageResolver = m,
): MapPart[] {
  const run = projection.runs.find((entry) => entry.id === runId);
  if (!run) return [];

  const runPartId = `run:${run.id}`;
  const runTime = orchestrationV2RunWorkStartedAt(run);
  const parts: MapPart[] = [];
  const request = projection.turnItems.find(
    (item) => item.runId === runId && item.type === "user_message",
  );

  parts.push({
    id: runPartId,
    parent: null,
    label: resolve(msg`Run ${{ ordinal: run.ordinal }}`),
    kind: "Run",
    status: run.status,
    time: DateTime.toEpochMillis(runTime),
    detail: run.output ? safeJson(run.output.value) : "",
    ...(request?.type === "user_message" ? { summary: request.text } : {}),
  });

  const result = run.output?.value;
  const summary =
    result &&
    typeof result === "object" &&
    "summary" in result &&
    typeof result.summary === "string"
      ? result.summary
      : undefined;
  if (run.output) {
    const submitted = Option.getOrElse(
      Option.map(DateTime.make(run.output.submittedAt), DateTime.toEpochMillis),
      () => DateTime.toEpochMillis(run.completedAt ?? runTime),
    );
    parts.push({
      id: `output:${run.id}`,
      parent: runPartId,
      label: resolve(msg`Run output`),
      kind: "Result",
      status: run.status,
      time: submitted,
      detail: safeJson(run.output.value),
      ...(summary ? { summary } : {}),
    });
  }

  type NodeId = OrchestrationV2ExecutionNode["id"];
  const nodeById = new Map(projection.nodes.map((node) => [node.id, node]));
  const subagentNodeIds = new Set(
    projection.subagents.filter((agent) => agent.runId === run.id).map((agent) => agent.id),
  );

  // Walks up the execution-node tree to the nearest subagent that owns this node.
  const resolveParent = (nodeId: NodeId | null): string => {
    const seen = new Set<NodeId>();
    let current = nodeId;
    while (current && !seen.has(current)) {
      seen.add(current);
      if (subagentNodeIds.has(current)) return `agent:${current}`;
      current = nodeById.get(current)?.parentNodeId ?? null;
    }
    return runPartId;
  };

  for (const subagent of projection.subagents) {
    if (subagent.runId !== run.id) continue;
    parts.push({
      id: `agent:${subagent.id}`,
      parent: resolveParent(subagent.parentNodeId),
      label:
        subagent.title?.replace(/^\/root\//, "").replaceAll("_", " ") ??
        firstLine(subagent.prompt, resolve(msg`Subagent`)),
      kind: "Agent",
      status: subagent.status,
      time: DateTime.toEpochMillis(subagent.updatedAt),
      detail: subagent.result ?? subagent.progress ?? subagent.prompt,
    });
  }

  const sources = new Map(
    projection.visibleTurnItems
      .filter((row) => row.visibility !== "synthetic")
      .map((row) => [row.item.id, row]),
  );
  const items = new Map([...sources].map(([id, row]) => [id, row.item]));
  for (const item of projection.turnItems) items.set(item.id, item);
  for (const item of items.values()) {
    if (item.runId !== run.id) continue;
    const id = `item:${item.id}`;
    const parent = resolveParent(item.nodeId);
    const time = DateTime.toEpochMillis(item.updatedAt);
    const source = sources.get(item.id);
    const base = { id, parent, status: item.status, time, ...(source ? { source } : {}) };

    switch (item.type) {
      case "command_execution": {
        const exit = item.exitCode === undefined ? null : `exit ${item.exitCode}`;
        const detail = [item.input, exit, item.output].filter(Boolean).join("\n");
        const action = commandAction(item.input, resolve);
        parts.push({
          ...base,
          ...action,
          label: firstLine(action.label, action.label),
          detail,
        });
        break;
      }
      case "file_change": {
        const changes = item.changes
          ?.map((change) => `${change.operation} ${change.path}`)
          .join("\n");
        parts.push({
          ...base,
          label: item.fileName,
          kind: "File",
          detail: item.diffStr ?? changes ?? "",
        });
        break;
      }
      case "proposed_plan":
        parts.push({
          ...base,
          label: firstLine(item.markdown, partKindLabel("Plan", resolve)),
          kind: "Plan",
          detail: item.markdown,
        });
        break;
      case "todo_list":
        parts.push({
          ...base,
          label: item.explanation ?? resolve(msg`Todo list`),
          kind: "Plan",
          detail: item.steps.map((step) => `[${step.status}] ${step.text}`).join("\n"),
        });
        break;
      case "dynamic_tool": {
        const name = item.toolName;
        const isSubmitOutput = name?.endsWith("t3_submit_output");
        const fallback = resolve(msg`Tool call`);
        const label = isSubmitOutput
          ? resolve(msg`Run output`)
          : (resolveT3McpToolPresentation(name, item.input, resolve)?.displayName ??
            dynamicToolTitle(name, item.input, item.title, resolve) ??
            (name ? humanizeToolName(name) : item.title));
        const groupKey = resolveT3McpToolId(name) ?? name;
        parts.push({
          ...base,
          ...(isSubmitOutput && summary ? { summary } : {}),
          ...(groupKey ? { groupKey } : {}),
          label: label ? firstLine(label, fallback) : fallback,
          kind: "Tool",
          detail: [safeJson(item.input), safeJson(item.output)].filter(Boolean).join("\n"),
        });
        break;
      }
      case "web_search":
        parts.push({
          ...base,
          label: resolve(msg`Web search`),
          summary: [...new Set(item.patterns ?? [])].join(", "),
          kind: "Tool",
          groupKey: "web search",
          detail: item.patterns?.join("\n") ?? "",
        });
        break;
      case "file_search":
        parts.push({
          ...base,
          label: resolve(msg`File search`),
          summary: item.pattern ?? "",
          kind: "Tool",
          groupKey: "file search",
          detail: item.pattern ?? "",
        });
        break;
      case "assistant_message":
        if (item.text.trim().length === 0) break;
        parts.push({
          ...base,
          label: firstLine(item.text, resolve(msg`Message`)),
          kind: "Result",
          detail: item.text,
        });
        break;
      case "error":
        parts.push({
          ...base,
          label: firstLine(item.failure.message, resolve(msg`Error`)),
          kind: "Result",
          detail: item.failure.message,
        });
        break;
      default:
        // reasoning is hidden; approvals, input requests, checkpoints, notices and
        // user messages are not drawn as map parts.
        break;
    }
  }

  return parts;
}
