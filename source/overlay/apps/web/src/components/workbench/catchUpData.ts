import type {
  OrchestrationV2ProjectedTurnItem,
  OrchestrationV2ThreadProjection,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { msg } from "gt-react";
import { m, type MessageResolver } from "../../i18n/messages";

import { readCritic, readResearch, taskKindOf } from "./taskSchemas";

export type CatchUpEntry = {
  id: string;
  kind:
    | "question"
    | "approval"
    | "decision"
    | "plan"
    | "result"
    | "failure"
    | "progress"
    | "files"
    | "request";
  label: string;
  time: number;
  detail: string;
  runId?: string | null;
  source?: OrchestrationV2ProjectedTurnItem;
};

function briefText(text: string) {
  const content = text
    .slice(0, 4000)
    .replace(/```[\s\S]*?(?:```|$)/g, " ")
    .replace(/!?\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^[\s>#*-]+/gm, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (content.length <= 240) return content;
  const excerpt = content.slice(0, 240);
  const sentence = /^.{45,}[.!?。！？][”"’)]?(?=\s|$)/u.exec(excerpt);
  return sentence?.[0] ?? excerpt.replace(/\s+\S*$/, "") + "…";
}

export function catchUp(
  projection: OrchestrationV2ThreadProjection,
  since: number | null,
  resolve: MessageResolver = m,
) {
  const requests = new Map(projection.runtimeRequests.map((request) => [request.id, request]));
  const runs = new Map(projection.runs.map((run) => [run.id, run]));
  const seen = new Set<string>();
  const responses = new Map<string, CatchUpEntry>();
  const prompts = new Map<string, CatchUpEntry>();
  const files = new Map<string, number>();
  const entries: CatchUpEntry[] = [];
  let newest: number | null = null;
  let oldest: number | null = null;
  for (const source of projection.visibleTurnItems) {
    const { item } = source;
    if (source.visibility === "synthetic") continue;
    const id = JSON.stringify([source.sourceThreadId, source.sourceItemId]);
    if (seen.has(id)) continue;
    seen.add(id);
    const time = DateTime.toEpochMillis(item.updatedAt);
    newest = Math.max(newest ?? time, time);
    oldest = Math.min(oldest ?? time, time);
    const base = { id, time, source, runId: item.runId };
    const run = item.runId && runs.get(item.runId);
    const key = item.runId ?? id;
    if (item.type === "user_input_request" || item.type === "approval_request") {
      const request = requests.get(item.requestId);
      if (
        !request ||
        (request.responseCapability.type === "not_resumable" && request.status === "pending")
      )
        continue;
      const question = item.type === "user_input_request";
      const detail = question
        ? item.questions.map((q) => q.question).join("\n")
        : item.reason || item.prompt || resolve(msg`Approval`);
      if (request.status === "pending" && !(question && item.questionAnswer)) {
        entries.push({
          ...base,
          kind: question ? "question" : "approval",
          label: briefText(detail),
          detail,
        });
      } else if (
        !question &&
        request.status === "resolved" &&
        request.decision &&
        request.decision !== "cancel"
      ) {
        const resolved = request.resolvedAt ? DateTime.toEpochMillis(request.resolvedAt) : time;
        newest = Math.max(newest, resolved);
        if (since !== null && resolved <= since) continue;
        const action =
          request.decision === "decline" ? resolve(msg`Declined`) : resolve(msg`Approved`);
        entries.push({
          ...base,
          time: resolved,
          kind: "decision",
          label: action + " · " + briefText(detail),
          detail,
        });
      }
      continue;
    }
    if (since !== null && time <= since) continue;
    switch (item.type) {
      case "user_message":
        if (item.text.trim())
          prompts.set(key, {
            ...base,
            kind: "request",
            label: briefText(item.text),
            detail: item.text,
          });
        break;
      case "assistant_message": {
        if (item.streaming || item.delivery === "async" || !item.text.trim()) break;
        const final = item.phase === "final_answer" || (!item.phase && run?.status === "completed");
        const previous = responses.get(key);
        if (!final && (previous?.kind === "result" || run?.status !== "running")) break;
        if (previous && previous.time > time && previous.kind === (final ? "result" : "progress"))
          break;
        responses.set(key, {
          ...base,
          kind: final ? "result" : "progress",
          label: briefText(item.text) || resolve(msg`View record`),
          detail: item.text,
        });
        break;
      }
      case "proposed_plan":
        entries.push({
          ...base,
          kind: "plan",
          label: briefText(item.markdown) || resolve(msg`Plan`),
          detail: item.markdown,
        });
        break;
      case "file_change":
        if (item.status === "completed") {
          const paths = item.changes?.length
            ? item.changes.map((change) => change.path)
            : [item.fileName];
          for (const path of paths) files.set(path, time);
        }
        break;
      case "error":
        if (run?.status === "failed" || !run) {
          responses.set(key, {
            ...base,
            kind: "failure",
            label: briefText(item.failure.message),
            detail: item.failure.message,
          });
        }
        break;
    }
  }
  for (const run of projection.runs) {
    if (!run.output || run.status === "rolled_back") continue;
    const time = Date.parse(run.output.submittedAt);
    if (!Number.isFinite(time) || (since !== null && time <= since)) continue;
    const kind = taskKindOf(run);
    const research = kind === "research" ? readResearch(run.output.value) : null;
    const critic = kind === "critic" ? readCritic(run.output.value) : null;
    const detail = research?.summary ?? critic?.findings.map((f) => f.title).join("\n");
    if (!detail) continue;
    newest = Math.max(newest ?? time, time);
    responses.set(run.id, {
      id: "output:" + run.id,
      time,
      runId: run.id,
      kind: "result",
      label: briefText(detail),
      detail,
    });
  }
  if (files.size) {
    const paths = [...files.keys()];
    entries.push({
      id: "files",
      kind: "files",
      label:
        paths
          .slice(0, 3)
          .map((p) => p.split(/[\\/]/).at(-1))
          .join(", ") + (paths.length > 3 ? " …" : ""),
      time: Math.max(...files.values()),
      detail: paths.join("\n"),
    });
  }
  for (const [key, prompt] of prompts)
    if (!responses.has(key) && prompt.label) entries.push(prompt);
  entries.push(...responses.values());
  entries.sort((a, b) => b.time - a.time);
  const questions = entries.filter((e) => e.kind === "question" || e.kind === "approval");
  const activity = entries.filter((e) => e.kind !== "question" && e.kind !== "approval");
  return { questions, activity, newest, oldest, fileCount: files.size };
}
