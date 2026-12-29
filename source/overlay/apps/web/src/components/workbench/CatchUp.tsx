import { useAtomValue } from "@effect/atom-react";
import type { ScopedThreadRef } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";
import { AsyncResult } from "effect/reactivity";
import { useGT, useMessages } from "gt-react";
import { useState } from "react";
import { readLocalStorageValue, setLocalStorageItem } from "../../hooks/useLocalStorage";
import { ChevronDownIcon, BoxIcon } from "lucide-react";
import { useThreadHistory } from "../../state/entities";
import { environmentThreadDetails, threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { threadRelationshipStatusLabel } from "../chat/ThreadRelationshipIcon";
import { Button } from "../ui/button";
import { catchUp, type CatchUpEntry } from "./catchUpData";
import { RecordedDetail } from "./RecordedDetail";

const when = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export default function CatchUpView({
  threadRef,
  canOperate,
  openMap,
}: {
  threadRef: ScopedThreadRef;
  canOperate: boolean;
  openMap: (id: string) => void;
}) {
  const gt = useGT();
  const translate = useMessages();
  const thread = useAtomValue(environmentThreadDetails.threadAtom(threadRef));
  const history = useThreadHistory(threadRef);
  const acknowledge = useAtomCommand(threadEnvironment.acknowledgeCatchUp, {
    reportFailure: false,
  });
  const [opened, setOpened] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const cursorKey = `t3code:workbench:catch-up:${JSON.stringify([
    threadRef.environmentId,
    threadRef.threadId,
  ])}`;
  const [localCursor, setLocalCursor] = useState(() =>
    readLocalStorageValue(cursorKey, null, Schema.NullOr(Schema.Finite)),
  );
  const projection = thread?.projection;
  if (!projection) {
    return <p className="text-muted-foreground text-sm">{gt`Waiting for thread activity…`}</p>;
  }
  const cursor = projection.thread.caughtUpAt;
  const serverCursor = cursor == null ? null : DateTime.toEpochMillis(cursor);
  const usesLocalCursor =
    localCursor !== null && (serverCursor === null || localCursor > serverCursor);
  const since = usesLocalCursor ? localCursor : serverCursor;
  const { questions, activity, newest, oldest, fileCount } = catchUp(projection, since, translate);
  const partial = history.hasMoreHistory && oldest !== null && (since === null || oldest > since);

  const markCaughtUp = async () => {
    if (newest === null) return;
    setPending(true);
    setFailed(false);
    const result = await acknowledge({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, caughtUpAt: new Date(newest).toISOString() },
    });
    setPending(false);
    if (AsyncResult.isSuccess(result)) return;
    try {
      const previous = readLocalStorageValue(cursorKey, null, Schema.NullOr(Schema.Finite));
      const stored = Math.max(previous ?? newest, newest);
      setLocalStorageItem(cursorKey, stored, Schema.Finite);
      setLocalCursor(stored);
    } catch {
      setFailed(true);
    }
  };

  const labels: Record<CatchUpEntry["kind"], string> = {
    question: gt`Needs your answer`,
    approval: gt`Needs approval`,
    decision: gt`Decision`,
    result: gt`Outcome`,
    progress: gt`In progress`,
    failure: gt`Run failed`,
    plan: gt`Proposed plan`,
    files: gt`Files changed · ${{ count: fileCount }}`,
    request: gt`Request`,
  };
  const current = projection.runs.at(-1);
  const live =
    current && ["preparing", "queued", "starting", "running", "waiting"].includes(current.status);
  const lead = questions[0] ?? activity[0];
  const rest = questions.length ? activity : activity.slice(1);
  function update(entry: CatchUpEntry) {
    const attention = entry.kind === "question" || entry.kind === "approval";
    return (
      <details key={entry.id} open={opened === entry.id} className="group/entry min-w-0">
        <summary
          onClick={(event) => {
            event.preventDefault();
            setOpened(opened === entry.id ? null : entry.id);
          }}
          className="flex min-h-11 cursor-pointer list-none items-start gap-2 rounded-sm py-1.5 focus-visible:outline-2 focus-visible:outline-workbench-focus"
        >
          <svg
            className={
              attention || entry.kind === "failure"
                ? "mt-0.5 size-4 shrink-0 text-workbench-failure"
                : "mt-0.5 size-4 shrink-0 text-workbench-focus"
            }
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            {attention ? (
              <path d="M8 1 15 8 8 15 1 8Z M8 5v4m0 1v1" />
            ) : entry.kind === "result" ? (
              <path d="M2 8l4 4 8-9" />
            ) : (
              <circle cx="8" cy="8" r="4" fill={entry === lead ? "currentColor" : "none"} />
            )}
          </svg>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline gap-x-3 text-xs text-workbench-secondary">
              <span className="font-medium text-workbench-ink">{labels[entry.kind]}</span>
              <time dateTime={new Date(entry.time).toISOString()}>{when.format(entry.time)}</time>
            </span>
            <span
              className={
                entry === lead
                  ? "mt-1 block max-w-[66ch] text-base leading-relaxed wrap-anywhere"
                  : "mt-0.5 max-w-[75ch] text-sm leading-relaxed wrap-anywhere line-clamp-2 group-open/entry:line-clamp-none"
              }
            >
              {entry.label}
            </span>
          </span>
          <ChevronDownIcon
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-workbench-secondary group-open/entry:rotate-180"
          />
        </summary>
        {opened === entry.id && (
          <div className="ms-6 border-s border-workbench-rule ps-3 py-2">
            <RecordedDetail part={entry} environmentId={threadRef.environmentId} inspect />
            {entry.runId && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  const id = entry.runId;
                  if (id) openMap(id);
                }}
              >
                <BoxIcon aria-hidden="true" />
                {gt`Agent map`}
              </Button>
            )}
          </div>
        )}
      </details>
    );
  }
  return (
    <div className="min-w-0 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-workbench-rule pb-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-workbench-secondary">
          {live && (
            <Button size="sm" variant="outline" onClick={() => openMap(current.id)}>
              <BoxIcon aria-hidden="true" />
              {gt`Run ${{ ordinal: current.ordinal }} · ${{ status: threadRelationshipStatusLabel(current.status, translate) }}`}
            </Button>
          )}
          <span>
            {since === null ? gt`Recent activity` : gt`Since ${{ time: when.format(since) }}`}
          </span>
          {usesLocalCursor && <span>{gt`Saved locally`}</span>}
        </div>
        {activity.length > 0 && (
          <Button
            size="sm"
            variant="outline"
            disabled={!canOperate || pending || newest === null}
            onClick={markCaughtUp}
          >{gt`Mark as caught up`}</Button>
        )}
      </div>
      {failed && (
        <p role="status" className="text-workbench-failure">{gt`Could not save. Try again.`}</p>
      )}
      {lead ? (
        <div
          className={
            rest.length ? "grid gap-x-6 pt-2 @3xl/workbench:grid-cols-[1.25fr_1fr]" : "pt-2"
          }
        >
          <div className="min-w-0">{questions.length ? questions.map(update) : update(lead)}</div>
          {rest.length > 0 && (
            <div className="min-w-0 divide-y divide-workbench-rule border-workbench-rule @3xl/workbench:border-s @3xl/workbench:ps-5">
              {rest.slice(0, expanded ? rest.length : 2).map(update)}
              {rest.length > 2 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setExpanded(!expanded)}
                  aria-expanded={expanded}
                >
                  {expanded
                    ? gt`Show less`
                    : gt`Show ${{ count: rest.length - 2 }} earlier updates`}
                </Button>
              )}
            </div>
          )}
        </div>
      ) : (
        <p role="status" className="py-4">
          {live
            ? gt`Work is underway. No new summary yet.`
            : since === null
              ? gt`Nothing recorded in this thread yet.`
              : gt`You are caught up.`}
        </p>
      )}
      {partial && oldest !== null && (
        <p className="mt-2 text-xs text-workbench-secondary">{gt`Showing loaded activity from ${{ time: when.format(oldest) }}.`}</p>
      )}
    </div>
  );
}
