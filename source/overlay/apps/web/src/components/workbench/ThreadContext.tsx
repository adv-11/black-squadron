import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import { useGT } from "gt-react";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { formatContextWindowTokens } from "../../lib/contextWindow";

export default function ThreadContext({
  snapshot,
  isCompacting,
  simulated,
}: {
  snapshot: ContextWindowSnapshot | null;
  isCompacting: boolean;
  simulated: boolean;
}) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const percent = snapshot?.usedPercentage ?? null;
  const tokens = (n: number) => formatContextWindowTokens(n, locale);
  const threshold = snapshot?.autoCompactThreshold;
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pb-1 text-sm tabular-nums">
      {simulated && <span className="text-workbench-failure">{gt`Simulated replay`}</span>}
      {snapshot === null ? (
        <p className="text-workbench-secondary">{gt`The provider hasn’t reported context usage yet.`}</p>
      ) : (
        <>
          <div className="min-w-0 flex-[1_1_18rem]">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span>
                {snapshot.maxTokens == null
                  ? gt`${{ used: tokens(snapshot.usedTokens) }} tokens used`
                  : gt`${{ used: tokens(snapshot.usedTokens) }} of ${{ capacity: tokens(snapshot.maxTokens) }} tokens`}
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
              </svg>
            )}
          </div>
          <div className="text-workbench-secondary">
            {snapshot.remainingTokens !== null ? (
              <p>{gt`${{ tokens: tokens(snapshot.remainingTokens) }} tokens left`}</p>
            ) : (
              <p>{gt`Capacity unknown`}</p>
            )}
            {!isCompacting && snapshot.compactsAutomatically && threshold != null && (
              <p className="text-xs">{gt`Auto-compact at ${{ tokens: tokens(threshold) }} tokens`}</p>
            )}
          </div>
        </>
      )}
      {isCompacting && <span role="status">{gt`Compacting context…`}</span>}
    </div>
  );
}
