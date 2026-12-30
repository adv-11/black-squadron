import { observeResize } from "~/lib/observeResize";
import { useAtomValue } from "@effect/atom-react";
import { turnItemDetailRevision } from "@t3tools/client-runtime/work-log/item-detail";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useGT, useMessages } from "gt-react";
import { useEffect, useState, type ReactNode } from "react";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { environmentThreadDetails } from "../../state/threads";
import { threadRelationshipStatusLabel } from "../chat/ThreadRelationshipIcon";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { mapRun, partKindLabel, type MapPart } from "./mapData";
import { RecordedDetail } from "./RecordedDetail";
import { ReplayTimeline } from "./ReplayTimeline";
import { WorkbenchStage } from "./WorkbenchStage";

import {
  ChevronLeftIcon,
  ChevronRightIcon,
  RotateCcwIcon,
  PlayIcon,
  LayersIcon,
} from "lucide-react";
import { Checkbox } from "../ui/checkbox";
import { cn } from "../../lib/utils";
import {
  activityTree,
  activityKinds,
  groupActivity,
  isFailed,
  toggleKind,
  type ActivityKind,
} from "./mapView";

const clock = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
});

type Replay = {
  parts: MapPart[];
  index: number;
  advancing: boolean;
};

function useOnScreen(element: Element | null): boolean {
  const [onScreen, setOnScreen] = useState(true);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mirrors IntersectionObserver and page visibility, which render cannot read
  useEffect(() => {
    if (!element) return;
    const doc = element.ownerDocument;
    let intersecting = false;
    const update = () => setOnScreen(intersecting && !doc.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      intersecting = entry?.isIntersecting ?? false;
      update();
    });
    observer.observe(element);
    doc.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      doc.removeEventListener("visibilitychange", update);
    };
  }, [element]);
  return onScreen;
}

function RunMap({
  parts,
  threadRef,
  live,
  controls,
  onReplayChange,
}: {
  parts: MapPart[];
  threadRef: ScopedThreadRef;
  live: boolean;
  controls: ReactNode;
  onReplayChange: (replaying: boolean) => void;
}) {
  const gt = useGT();
  const translate = useMessages();
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const onScreen = useOnScreen(container);
  const [exploded, setExploded] = useState(false);
  const [reset, setReset] = useState(0);
  const [combine, setCombine] = useState(false);
  const [onlyFailed, setOnlyFailed] = useState(false);
  const [filter, setFilter] = useState<ActivityKind[] | null>(null);
  const [pageAnchor, setPageAnchor] = useState<string | null>(null);
  const [inspected, setInspected] = useState<string | null>(null);
  const [replay, setReplay] = useState<Replay | null>(null);
  const [showRecord, setShowRecord] = useState(false);
  const [narrow, setNarrow] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the chat pane can be resized independently of the viewport
  useEffect(() => {
    if (!container) return;
    return observeResize(container, ([size]) => {
      if (size) setNarrow(size.contentRect.width < 840);
    });
  }, [container]);
  const mapParts = replay?.parts ?? parts;
  const activity = mapParts.filter((p) => p.kind !== "Run");
  const counts = new Map(
    activityKinds.map((kind) => [kind, activity.filter((p) => p.kind === kind).length]),
  );
  const kinds = activityKinds.filter((kind) => counts.get(kind));
  const defaultFilter: ActivityKind[] = counts.get("Agent") ? ["Agent"] : [];
  const active = (filter ?? defaultFilter).filter((kind) => counts.get(kind));
  const all = active.length === 0;
  const failures = activity.filter(isFailed);
  const showFailures = onlyFailed && failures.length > 0;
  const matches = showFailures
    ? failures
    : activity.filter((part) => all || active.some((kind) => part.kind === kind));
  const byTime = matches.toSorted((a, b) => a.time - b.time);
  const playing = replay?.advancing === true && !reduced;
  const hierarchy = !showFailures && (all || active.includes("Agent"));
  const groups = replay
    ? []
    : groupActivity(
        !all && active.length === 1 && active[0] === "Agent" ? matches : byTime,
        exploded,
      );
  const selected = replay
    ? byTime[replay.index]
    : ((hierarchy ? parts : matches).find((p) => p.id === inspected) ??
      byTime.at(-1) ??
      (hierarchy ? parts[0] : undefined));
  const pageId = pageAnchor ?? selected?.id;
  const groupIndex = groups.findIndex((g) => g.records.some((p) => p.id === pageId));
  const perPage = hierarchy ? (narrow ? 2 : 4) : narrow ? 4 : 6;
  const page = Math.max(0, Math.floor(groupIndex / perPage));
  const pages = Math.ceil(groups.length / perPage);
  const visible = groups.slice(page * perPage, (page + 1) * perPage);
  const tree = !replay && hierarchy && selected ? activityTree(parts, visible, selected.id) : null;
  const group =
    selected &&
    (groups.find((g) => g.records.includes(selected)) ?? {
      key: selected.id,
      latest: selected,
      records: [selected],
    });
  const previousFailure = group?.records.findLast(isFailed);
  const labels: Record<ActivityKind, string> = {
    Agent: gt`Agents`,
    Tool: gt`Tools`,
    File: gt`Files`,
    Plan: gt`Plans`,
    Test: gt`Tests`,
    Result: gt`Results`,
  };
  const tagStyle =
    "inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md border border-workbench-rule px-3 text-sm font-medium hover:bg-workbench-hover focus-visible:outline-2 focus-visible:outline-workbench-focus aria-pressed:border-workbench-focus aria-pressed:bg-workbench-selected aria-pressed:text-workbench-focus";
  function choose(id: string | null) {
    if (id !== null) setFilter(active);
    setPageAnchor(null);
    setInspected(id);
    setShowRecord(false);
  }
  function changeFilter(next: ActivityKind[]) {
    setOnlyFailed(false);
    setFilter(next);
    choose(null);
    seek(0);
    setReset((n) => n + 1);
  }
  function seek(index: number) {
    setReplay((current) => current && { ...current, index, advancing: false });
  }
  function toggleReplay() {
    if (replay) {
      setReplay(null);
      choose(null);
    } else {
      setFilter(active);
      setReplay({
        parts,
        index: Math.max(
          0,
          byTime.findIndex((step) => step.id === inspected),
        ),
        advancing: false,
      });
    }
    onReplayChange(!replay);
  }
  const lastIndex = byTime.length - 1;
  const replayIndex = replay?.index;
  const view = container?.ownerDocument.defaultView;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- advances the captured records while the replay remains visible
  useEffect(() => {
    if (!onScreen || !playing || !view || replayIndex === undefined || replayIndex >= lastIndex)
      return;
    const timer = view.setTimeout(() => {
      setReplay((current) => {
        if (!current?.advancing || current.index !== replayIndex) return current;
        const index = replayIndex + 1;
        return { ...current, index, advancing: index < lastIndex };
      });
    }, 2600);
    return () => view.clearTimeout(timer);
  }, [replayIndex, onScreen, playing, lastIndex, view]);
  const parent =
    selected?.parent && mapParts.find((p) => p.id === selected.parent && p.kind === "Agent");
  return (
    <div ref={setContainer} className="min-w-0 space-y-1 text-sm @2xl/workbench:space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label={gt`Filter activity`}
        >
          <button
            type="button"
            className={tagStyle}
            aria-pressed={!showFailures && all}
            onClick={() => changeFilter([])}
          >
            {gt`All`}
            <span className="font-mono text-xs">{activity.length}</span>
          </button>
          {kinds.map((kind) => (
            <button
              key={kind}
              type="button"
              className={tagStyle}
              aria-pressed={!showFailures && !all && active.includes(kind)}
              onClick={() =>
                changeFilter(toggleKind(all || showFailures ? [] : active, kind, combine))
              }
            >
              {labels[kind]}
              <span className="font-mono text-xs">{counts.get(kind)}</span>
            </button>
          ))}
          {failures.length > 0 && (
            <button
              type="button"
              className={tagStyle}
              aria-pressed={showFailures}
              onClick={() => {
                changeFilter([]);
                setOnlyFailed(!showFailures);
              }}
            >
              {threadRelationshipStatusLabel("failed", translate)}
              <span className="font-mono text-xs">{failures.length}</span>
            </button>
          )}
        </div>
        <div className="flex grow flex-wrap items-center justify-between gap-x-2 gap-y-1">
          {kinds.length > 1 && (
            <label className="ms-1 inline-flex min-h-9 cursor-pointer items-center gap-2 text-xs text-workbench-secondary">
              <Checkbox
                checked={combine}
                onCheckedChange={(value) => {
                  setCombine(value);
                  if (!value && active.length > 1) changeFilter(active.slice(0, 1));
                }}
              />
              {gt`Combine filters`}
            </label>
          )}
          <div className="ms-auto">{controls}</div>
        </div>
      </div>
      {!selected || !group ? (
        <p className="py-4 text-workbench-secondary">{gt`No recorded activity in this run yet.`}</p>
      ) : (
        <div className="grid min-w-0 gap-0 @2xl/workbench:gap-3 border-t border-workbench-rule pt-2 @2xl/workbench:grid-cols-[minmax(0,1.85fr)_minmax(14rem,1fr)]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1 @max-lg/workbench:[&_svg]:hidden">
              {byTime.length > 0 && (
                <Button size="sm" variant="outline" onClick={toggleReplay}>
                  {!replay && <PlayIcon aria-hidden="true" />}
                  {replay ? (live ? gt`Return to live` : gt`Exit replay`) : gt`Replay`}
                </Button>
              )}
              {!replay && (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-pressed={exploded}
                    onClick={() => setExploded(!exploded)}
                  >
                    <LayersIcon aria-hidden="true" />
                    {exploded ? gt`Reassemble` : gt`Take it apart`}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setReset((n) => n + 1)}>
                    <RotateCcwIcon aria-hidden="true" />
                    {gt`Reset view`}
                  </Button>
                </>
              )}
            </div>
            {replay ? (
              <ReplayTimeline
                steps={byTime}
                index={replay.index}
                selected={selected}
                playing={playing}
                onSeek={seek}
                onTogglePlayback={
                  reduced || lastIndex < 1
                    ? undefined
                    : () => {
                        setReplay(
                          (current) =>
                            current && {
                              ...current,
                              index: current.index === lastIndex ? 0 : current.index,
                              advancing: !current.advancing,
                            },
                        );
                      }
                }
              />
            ) : (
              <>
                <WorkbenchStage
                  key={reset}
                  groups={visible}
                  tree={tree}
                  selected={selected}
                  playing={false}
                  active={onScreen}
                  reduced={reduced}
                  exploded={exploded}
                  narrow={narrow}
                  onSelect={(id) => {
                    choose(id);
                    if (tree && !visible.some((g) => g.records.some((record) => record.id === id)))
                      setPageAnchor(visible[0]?.latest.id ?? null);
                  }}
                />
                <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 border-t border-workbench-rule text-xs text-workbench-secondary">
                  <span>{gt`${{ visible: visible.reduce((total, g) => total + g.records.length, 0) }} of ${{ total: activity.length }} activities`}</span>
                  {pages > 1 ? (
                    <div className="flex items-center gap-2">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={gt`Previous page`}
                        disabled={page === 0}
                        onClick={() => choose(groups[(page - 1) * perPage]!.latest.id)}
                      >
                        <ChevronLeftIcon />
                      </Button>
                      <span className="tabular-nums">
                        {page + 1} / {pages}
                      </span>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={gt`Next page`}
                        disabled={page + 1 === pages}
                        onClick={() => choose(groups[(page + 1) * perPage]!.latest.id)}
                      >
                        <ChevronRightIcon />
                      </Button>
                    </div>
                  ) : (
                    <span>{gt`Drag to orbit`}</span>
                  )}
                </div>
              </>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-2 border-workbench-rule py-2 @2xl/workbench:border-s @2xl/workbench:ps-4">
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-workbench-secondary">
              <span>{partKindLabel(selected.kind, translate)}</span>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5",
                  selected.status === "failed" && "text-workbench-failure",
                )}
              >
                {threadRelationshipStatusLabel(selected.status, translate)}
              </span>
              {Number.isFinite(selected.time) && (
                <time className="ms-auto tabular-nums">{clock.format(selected.time)}</time>
              )}
            </div>
            <h3 className="text-base leading-snug font-semibold wrap-anywhere">{selected.label}</h3>
            {parent && !replay && (
              <button
                type="button"
                className="cursor-pointer text-start text-xs text-workbench-focus wrap-anywhere hover:underline"
                onClick={() => {
                  changeFilter(["Agent"]);
                  setInspected(parent.id);
                }}
              >
                {partKindLabel("Agent", translate)} · {parent.label}
              </button>
            )}
            {previousFailure && previousFailure.id !== selected.id && (
              <button
                type="button"
                className="inline-flex cursor-pointer items-center gap-2 self-start text-sm text-workbench-failure hover:underline"
                onClick={() => choose(previousFailure.id)}
              >
                {threadRelationshipStatusLabel("failed", translate)} ·{" "}
                {clock.format(previousFailure.time)}
                <ChevronRightIcon className="size-3.5" aria-hidden="true" />
              </button>
            )}
            {group.records.length > 1 && (
              <Select
                value={selected.id}
                onValueChange={(value) => {
                  if (value) choose(value);
                }}
              >
                <SelectTrigger size="sm" className="w-full" aria-label={gt`Inspect call`}>
                  <SelectValue>{gt`Call ${{ index: group.records.indexOf(selected) + 1 }} of ${{ count: group.records.length }}`}</SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {group.records.toReversed().map((p, i) => (
                    <SelectItem key={p.id} value={p.id}>
                      <span className="font-mono text-xs">
                        {group.records.length - i} · {clock.format(p.time)}
                      </span>
                      <span className="max-w-[min(36vw,13rem)] truncate">
                        {p.summary ?? p.label}
                      </span>
                      {threadRelationshipStatusLabel(p.status, translate)}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            )}
            {(selected.summary || (!replay && selected.kind === "Agent" && selected.detail)) && (
              <p className="line-clamp-4 text-sm leading-relaxed wrap-anywhere text-workbench-secondary">
                {(selected.summary ?? selected.detail).replace(/\*\*([^*\n]+)\*\*/gu, "$1")}
              </p>
            )}
            {replay ? (
              <div className="min-w-0 border-t border-workbench-rule pt-2">
                <RecordedDetail
                  key={selected.id}
                  part={selected}
                  environmentId={threadRef.environmentId}
                  inspect={
                    !!selected.source && turnItemDetailRevision(selected.source.item) !== "live"
                  }
                />
              </div>
            ) : (
              (selected.detail || selected.source) && (
                <div className="min-w-0">
                  <button
                    type="button"
                    className="inline-flex min-h-8 cursor-pointer items-center gap-1 text-workbench-focus underline-offset-4 hover:underline"
                    aria-expanded={showRecord}
                    onClick={() => {
                      choose(selected.id);
                      setShowRecord(!showRecord);
                    }}
                  >
                    <ChevronRightIcon
                      className={cn("size-3.5", showRecord && "rotate-90")}
                      aria-hidden="true"
                    />
                    {gt`View record`}
                  </button>
                  {showRecord && (
                    <RecordedDetail
                      part={selected}
                      environmentId={threadRef.environmentId}
                      inspect
                    />
                  )}
                </div>
              )
            )}
            {live && !replay && inspected && (
              <Button
                variant="outline"
                size="sm"
                className="self-start"
                onClick={() => choose(null)}
              >{gt`Follow activity`}</Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AgentMap({
  threadRef,
  runId,
  onRunChange,
}: {
  threadRef: ScopedThreadRef;
  runId: string | null;
  onRunChange: (id: string | null) => void;
}) {
  const gt = useGT();
  const translate = useMessages();
  const thread = useAtomValue(environmentThreadDetails.threadAtom(threadRef));
  const [replayedRunId, setReplayedRunId] = useState<string | null>(null);
  const projection = thread?.projection;
  const runs = projection?.runs ?? [];
  const run = runs.find((entry) => entry.id === (replayedRunId ?? runId)) ?? runs.at(-1);
  if (!projection) {
    return <p className="text-muted-foreground text-sm">{gt`Waiting for thread activity…`}</p>;
  }
  if (!run) {
    return (
      <p className="text-muted-foreground text-sm">
        {gt`The map will appear when this thread has a recorded run.`}
      </p>
    );
  }
  const live = ["preparing", "queued", "starting", "running", "waiting"].includes(run.status);
  const runLabel = (entry: (typeof runs)[number]) =>
    gt`Run ${{ ordinal: entry.ordinal }} · ${{ status: threadRelationshipStatusLabel(entry.status, translate) }}`;
  function selectRun(id: string | null) {
    setReplayedRunId(null);
    onRunChange(id === runs.at(-1)?.id ? null : id);
  }
  return (
    <RunMap
      key={run.id}
      live={live}
      parts={mapRun(projection, run.id, translate)}
      threadRef={threadRef}
      onReplayChange={(replaying) => setReplayedRunId(replaying ? run.id : null)}
      controls={
        <div className="flex flex-wrap items-center gap-2">
          {run.providerInstanceId === "devReplay" && (
            <Badge variant="warning">{gt`Simulated replay`}</Badge>
          )}
          {run.id !== runs.at(-1)?.id && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => selectRun(null)}
            >{gt`Latest run`}</Button>
          )}
          <Select value={run.id} onValueChange={selectRun}>
            <SelectTrigger aria-label={gt`Recorded run`} size="sm" className="w-auto">
              <SelectValue>{runLabel(run)}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {runs.toReversed().map((entry) => (
                <SelectItem key={entry.id} value={entry.id}>
                  {runLabel(entry)}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
      }
    />
  );
}
