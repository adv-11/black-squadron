import { lazy, Suspense, useState } from "react";
import { useGT, useMessages } from "gt-react";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useThreadVisibleTurnItems } from "../../state/entities";
import { Button } from "../ui/button";
import { Popover, PopoverTrigger, PopoverPopup, PopoverTitle } from "../ui/popover";
import { commandAction } from "./mapData";

const Detail = lazy(() =>
  import("./RecordedDetail").then((module) => ({ default: module.RecordedDetail })),
);

export default function FocusHint({
  threadRef,
  runId,
  simulated,
}: {
  threadRef: ScopedThreadRef;
  runId: string;
  simulated: boolean;
}) {
  const gt = useGT();
  const translate = useMessages();
  const items = useThreadVisibleTurnItems(threadRef);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const seen = new Set<string>();
  for (let i = items.length - 1; i >= Math.max(0, items.length - 128); i--) {
    const source = items[i]!;
    const item = source.item;
    if (
      source.visibility === "synthetic" ||
      item.runId !== runId ||
      item.type !== "command_execution"
    )
      continue;
    const key = JSON.stringify([source.sourceThreadId, item.nodeId, item.input]);
    if (seen.has(key)) continue;
    seen.add(key);
    if (item.status !== "failed" && (item.exitCode == null || item.exitCode === 0)) continue;
    const action = commandAction(item.input, translate);
    const label =
      action.kind === "Test"
        ? gt`Test command failed`
        : action.groupKey === "check"
          ? gt`Check failed`
          : action.groupKey === "build"
            ? gt`Build failed`
            : null;
    if (!label) continue;
    const id = JSON.stringify([source.sourceThreadId, source.sourceItemId]);
    const hidden = dismissed === id;
    const detail = [item.input, item.output].filter(Boolean).join("\n");
    return (
      <div className="flex min-h-9 min-w-0 items-center justify-end gap-1 text-xs">
        {hidden ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setDismissed(null)}
          >{gt`Undo dismissal`}</Button>
        ) : (
          <>
            <span role="status" className="min-w-0 flex-1 truncate text-workbench-focus">
              {simulated && `${gt`Simulated replay`} · `}
              {label}
              {item.exitCode != null && ` · ${gt`Exit code ${{ code: item.exitCode }}`}`}
            </span>
            <Popover
              key={id}
              open={expanded === id}
              onOpenChange={(open) => setExpanded(open ? id : null)}
            >
              <PopoverTrigger
                render={<Button size="sm" variant="ghost" />}
              >{gt`Inspect`}</PopoverTrigger>
              <PopoverPopup align="end" width="md" padding="compact">
                <PopoverTitle>{label}</PopoverTitle>
                <Suspense fallback={<p>{gt`Loading…`}</p>}>
                  {expanded === id && (
                    <Detail
                      environmentId={threadRef.environmentId}
                      part={{ source, detail }}
                      inspect
                    />
                  )}
                </Suspense>
              </PopoverPopup>
            </Popover>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setDismissed(id)}
            >{gt`Dismiss`}</Button>
          </>
        )}
      </div>
    );
  }
  return null;
}
