import { keptProviderTurns } from "@t3tools/client-runtime/state/context-window";
import type { ThreadStructure } from "@t3tools/client-runtime/state/models";
import type { OrchestrationV2ProviderTurnTokenUsage } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

export type ContextReading = {
  readonly usedTokens: number;
  readonly maxTokens: number | null;
  readonly autoCompactThreshold: number | null;
};

function reading(
  usedTokens: number,
  usage?: OrchestrationV2ProviderTurnTokenUsage,
): ContextReading {
  return {
    usedTokens,
    maxTokens: usage?.maxTokens ?? null,
    autoCompactThreshold: usage?.autoCompactThreshold ?? null,
  };
}

export function contextHistory(projection: ThreadStructure | null) {
  if (projection === null) return null;
  const { thread, providerThreads, visibleTurnItems, attempts } = projection;
  const provider = providerThreads.find(
    (candidate) =>
      candidate.id === thread.activeProviderThreadId &&
      candidate.providerInstanceId === thread.modelSelection.instanceId,
  );
  if (provider === undefined) return null;

  const row = visibleTurnItems.findLast(
    ({ visibility, item }) =>
      visibility === "local" &&
      item.type === "compaction" &&
      item.providerThreadId === provider.id &&
      item.status === "completed",
  );
  const compact = row?.item;
  if (compact?.type !== "compaction") return null;

  const attemptsById = new Map(attempts.map((attempt) => [attempt.id, attempt]));
  const turns = keptProviderTurns(projection).filter(
    (turn) => turn.providerThreadId === provider.id,
  );
  const nativeId = provider.nativeThreadRef?.nativeId;
  const compactTurn = turns.find((turn) => turn.id === compact.providerTurnId);
  const nativeTurnId = (turn: (typeof turns)[number]) =>
    turn.nativeThreadRef?.nativeId ??
    (turn.runAttemptId === null ? undefined : attemptsById.get(turn.runAttemptId)?.nativeThreadId);
  const compactNativeId = compactTurn === undefined ? undefined : nativeTurnId(compactTurn);
  if (nativeId !== undefined && compactNativeId !== undefined && compactNativeId !== nativeId) {
    return null;
  }

  const startedAt = DateTime.toEpochMillis(
    compact.startedAt ?? compact.completedAt ?? compact.updatedAt,
  );
  const completedAt = DateTime.toEpochMillis(compact.completedAt ?? compact.updatedAt);
  // Pi can use estimatedTokensAfter as the compacting turn's final usage report too.
  const estimatedAfter = provider.driver === "pi" ? compact.afterTokenCount : undefined;
  let prior: OrchestrationV2ProviderTurnTokenUsage | undefined;
  let priorAt = -Infinity;
  let latest: OrchestrationV2ProviderTurnTokenUsage | undefined;
  let latestAt = -Infinity;
  let atCompletion: OrchestrationV2ProviderTurnTokenUsage | undefined;
  for (const turn of turns) {
    const usage = turn.tokenUsage;
    if (usage === undefined || turn.promptDropped === true) continue;
    const sampleNativeId = nativeTurnId(turn);
    if (nativeId !== undefined && sampleNativeId !== undefined && sampleNativeId !== nativeId) {
      continue;
    }
    const at = Date.parse(usage.updatedAt);
    if (at < startedAt && at >= priorAt) {
      prior = usage;
      priorAt = at;
    }
    if (estimatedAfter !== undefined && turn.id === compact.providerTurnId) continue;
    if (at > completedAt && at >= latestAt) {
      latest = usage;
      latestAt = at;
    }
    if (at === completedAt && turn.id === compact.providerTurnId) atCompletion = usage;
  }

  const before =
    compact.beforeTokenCount !== undefined
      ? reading(compact.beforeTokenCount, atCompletion)
      : prior !== undefined
        ? reading(prior.usedTokens, prior)
        : null;
  const afterCount =
    (provider.driver === "pi" ? undefined : compact.afterTokenCount) ?? atCompletion?.usedTokens;
  return {
    key: JSON.stringify([compact.id, nativeId]),
    before,
    beforeIsPriorReport: compact.beforeTokenCount === undefined,
    after: afterCount === undefined ? null : reading(afterCount, atCompletion),
    latest: latest === undefined ? null : reading(latest.usedTokens, latest),
    unconfirmedAfterAt:
      estimatedAfter === undefined
        ? []
        : [completedAt, Date.parse(compactTurn?.tokenUsage?.updatedAt ?? "")],
  };
}
