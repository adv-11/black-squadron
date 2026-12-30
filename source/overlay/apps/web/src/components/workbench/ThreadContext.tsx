import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { useState } from "react";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { formatContextWindowTokens } from "../../lib/contextWindow";
import { useQuietThreadProjection } from "../../state/entities";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { contextHistory, type ContextReading } from "./contextHistory";

type Sample = "before" | "after" | "latest";

const samples: ReadonlyArray<Sample> = ["before", "after", "latest"];

export default function ThreadContext({
  threadRef,
  snapshot,
  isCompacting,
  simulated,
}: {
  threadRef: ScopedThreadRef;
  snapshot: ContextWindowSnapshot | null;
  isCompacting: boolean;
  simulated: boolean;
}) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const projection = useQuietThreadProjection(threadRef)?.projection ?? null;
  const history = contextHistory(projection);
  const [choice, setChoice] = useState<{ key: string; sample: Sample } | null>(null);
  const available = history === null ? [] : samples.filter((sample) => history[sample] !== null);
  const selectionKey = JSON.stringify([threadRef.environmentId, threadRef.threadId, history?.key]);
  const selected =
    choice !== null && choice.key === selectionKey && available.includes(choice.sample)
      ? choice.sample
      : (available.at(-1) ?? null);
  const compare = history !== null && selected !== null && available.length > 1;
  const current =
    snapshot !== null && history?.unconfirmedAfterAt.includes(Date.parse(snapshot.updatedAt))
      ? null
      : snapshot;
  const reading: ContextReading | ContextWindowSnapshot | null = compare
    ? history[selected!]
    : (current ?? history?.latest ?? null);
  const capacity = reading?.maxTokens != null && reading.maxTokens > 0 ? reading.maxTokens : null;
  const percent =
    reading !== null && capacity !== null
      ? Math.min(100, (reading.usedTokens / capacity) * 100)
      : null;
  const tokens = (n: number) => formatContextWindowTokens(n, locale);
  const threshold =
    current?.compactsAutomatically === false && !compare ? null : reading?.autoCompactThreshold;
  const thresholdMark =
    threshold != null && capacity !== null && threshold < capacity
      ? (threshold / capacity) * 400
      : null;
  const sampleLabels = {
    before: gt({ context: "context usage before compaction" })`Before`,
    after: gt({ context: "context usage after compaction" })`After`,
    latest: gt({ context: "most recent context usage report" })`Latest`,
  };
  return (
    <div className="space-y-3 pb-1 text-sm tabular-nums">
      {(compare || simulated || isCompacting) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {compare && (
            <ToggleGroup
              aria-label={gt`Context snapshots`}
              value={[selected]}
              onValueChange={(values) => {
                const next = available.find((sample) => sample === values[0]);
                if (next !== undefined) setChoice({ key: selectionKey, sample: next });
              }}
            >
              {available.map((sample) => (
                <Toggle key={sample} value={sample}>
                  {sampleLabels[sample]}
                </Toggle>
              ))}
            </ToggleGroup>
          )}
          {simulated && <span className="text-workbench-failure">{gt`Simulated replay`}</span>}
          {isCompacting && <span role="status">{gt`Compacting context…`}</span>}
        </div>
      )}
      {reading === null ? (
        <p className="text-workbench-secondary">{gt`The provider hasn’t reported context usage yet.`}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <div className="min-w-0 flex-[1_1_18rem]">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span
                aria-label={gt`${{ used: reading.usedTokens.toLocaleString(locale) }} tokens used`}
              >
                {capacity === null
                  ? gt`${{ used: tokens(reading.usedTokens) }} tokens used`
                  : gt`${{ used: tokens(reading.usedTokens) }} of ${{ capacity: tokens(capacity) }} tokens`}
              </span>
              {percent !== null && (
                <strong className="font-mono font-medium">{gt`${{ percent: Math.round(percent) }}% used`}</strong>
              )}
            </div>
            {percent !== null && (
              <svg
                viewBox="0 0 400 10"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="mt-2 h-2.5 w-full"
              >
                {Array.from({ length: 40 }, (_, i) => (
                  <g key={i}>
                    <rect x={i * 10} width="8.5" height="10" className="fill-workbench-rule" />
                    <rect
                      x={i * 10}
                      width={8.5 * Math.min(1, Math.max(0, percent * 0.4 - i))}
                      height="10"
                      className="fill-workbench-focus"
                    />
                  </g>
                ))}
                {thresholdMark !== null && (
                  <line
                    x1={thresholdMark}
                    x2={thresholdMark}
                    y1="0"
                    y2="10"
                    vectorEffect="non-scaling-stroke"
                    strokeWidth="2"
                    className="stroke-foreground"
                  />
                )}
              </svg>
            )}
          </div>
          <div className="text-workbench-secondary">
            {capacity !== null ? (
              <p>{gt`${{ tokens: tokens(Math.max(0, capacity - reading.usedTokens)) }} tokens left in window`}</p>
            ) : (
              <p>{gt`Capacity unknown`}</p>
            )}
            {threshold != null && (!isCompacting || compare) && (
              <p
                className="text-xs"
                aria-label={gt`Auto-compact at ${{ tokens: threshold.toLocaleString(locale) }} tokens`}
              >
                {reading.usedTokens >= threshold
                  ? gt`Auto-compact threshold reached`
                  : gt`${{ tokens: tokens(threshold - reading.usedTokens) }} tokens until auto-compaction`}
              </p>
            )}
          </div>
        </div>
      )}
      {compare && (
        <div className="space-y-2 border-t border-workbench-rule pt-2 text-workbench-secondary">
          {selected === "before" && history.beforeIsPriorReport && (
            <p>{gt`Last provider report before compaction.`}</p>
          )}
          {selected === "after" &&
            history.before !== null &&
            history.after !== null &&
            !history.beforeIsPriorReport &&
            history.before.usedTokens > history.after.usedTokens && (
              <p>{gt`Compaction freed ${{ tokens: (history.before.usedTokens - history.after.usedTokens).toLocaleString(locale) }} tokens.`}</p>
            )}
          {selected === "latest" &&
            history.after !== null &&
            history.latest !== null &&
            history.latest.usedTokens > history.after.usedTokens && (
              <p>{gt`Usage grew by ${{ tokens: (history.latest.usedTokens - history.after.usedTokens).toLocaleString(locale) }} tokens since compaction.`}</p>
            )}
          <details>
            <summary className="w-fit cursor-pointer rounded-sm py-1 text-workbench-focus focus-visible:outline-2 focus-visible:outline-workbench-focus">
              {gt`What was kept?`}
            </summary>
            <p>{gt`Token reports don’t show what the provider retained. Reattach critical instructions or files from the conversation before continuing.`}</p>
          </details>
        </div>
      )}
    </div>
  );
}
