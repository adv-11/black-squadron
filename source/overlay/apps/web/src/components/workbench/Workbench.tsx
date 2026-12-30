import * as Schema from "effect/Schema";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useTheme } from "../../hooks/useTheme";
import { getThemeDefinition, installCustomTheme, parseThemeFile } from "../../themePalette";
import squadronTheme from "../../blackSquadronTheme.json";
import { Popover, PopoverTrigger, PopoverPopup, PopoverTitle } from "../ui/popover";
import { Checkbox } from "../ui/checkbox";
import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import type { ProjectId, ProviderInstanceId, ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";
import {
  ActivityIcon,
  ArrowUpRightIcon,
  BoxIcon,
  ChevronUpIcon,
  HistoryIcon,
  InboxIcon,
  LibraryIcon,
  MicroscopeIcon,
  NotebookPenIcon,
  OrbitIcon,
  SlidersHorizontalIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  ScaleIcon,
  WorkflowIcon,
} from "lucide-react";
import { lazy, Suspense, useId, useRef, useState } from "react";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";

const Inbox = lazy(() => import("./Inbox"));
const ThreadContext = lazy(() => import("./ThreadContext"));
const AgentMap = lazy(() => import("./AgentMap"));
const CatchUp = lazy(() => import("./CatchUp"));
const Diagrams = lazy(() => import("./Diagrams"));
const AgentTasks = lazy(() => import("./AgentTasks"));
const TrainingRuns = lazy(() => import("./TrainingRuns"));
const ProjectSkills = lazy(() => import("./ProjectSkills"));
const Scratchpad = lazy(() => import("./Scratchpad"));

const viewIcons = {
  inbox: InboxIcon,
  context: OrbitIcon,
  "catch-up": HistoryIcon,
  map: BoxIcon,
  notes: NotebookPenIcon,
  skills: LibraryIcon,
  research: MicroscopeIcon,
  critic: ScaleIcon,
  diagrams: WorkflowIcon,
  training: ActivityIcon,
};
type View = keyof typeof viewIcons;
const views = Object.keys(viewIcons) as View[];

const preferences = Schema.Struct({
  order: Schema.Array(Schema.Literals(views)),
  hidden: Schema.Array(Schema.Literals(views)),
  expand: Schema.Boolean,
});
const defaults: typeof preferences.Type = { order: views, hidden: [], expand: true };

export function Workbench({
  contextWindow,
  isCompacting,
  threadRef,
  projectCwd,
  projectId,
  projectName,
  threadTitle,
  providerInstanceId,
  canOperate,
  hasThread,
}: {
  contextWindow: ContextWindowSnapshot | null;
  isCompacting: boolean;
  threadRef: ScopedThreadRef;
  projectCwd: string | null;
  projectId: ProjectId | null;
  projectName: string | undefined;
  threadTitle: string;
  providerInstanceId: ProviderInstanceId | null;
  canOperate: boolean;
  hasThread: boolean;
}) {
  const gt = useGT();
  const headingId = useId();
  const panelId = useId();
  const wide = useMediaQuery("lg");
  const [chosen, setChosen] = useState<View | null | undefined>(undefined);
  const [runId, setRunId] = useState<string | null>(null);
  const [focus, setFocus] = useLocalStorage("black-squadron:focus:v1", false, Schema.Boolean);
  const [prefs, save] = useLocalStorage("black-squadron:bar:v1", defaults, preferences);
  const { theme, setTheme } = useTheme();
  const [themeError, setThemeError] = useState(false);
  const ordered = [...new Set([...prefs.order, ...views])];
  const view =
    chosen === undefined
      ? wide && hasThread && prefs.expand && !prefs.hidden.includes("context")
        ? "context"
        : null
      : chosen;
  const visible = ordered.filter(
    (item) =>
      (hasThread || item === "inbox" || item === "notes" || item === "skills") &&
      (!prefs.hidden.includes(item) || item === view),
  );
  function move(index: number, delta: number) {
    const order = ordered.toSpliced(index, 1);
    order.splice(index + delta, 0, ordered[index]!);
    save({ ...prefs, order });
  }
  function applyTheme() {
    try {
      const palette =
        getThemeDefinition(squadronTheme.id) ?? installCustomTheme(parseThemeFile(squadronTheme));
      setThemeError(!setTheme(palette.id));
    } catch {
      setThemeError(true);
    }
  }
  const activeButton = useRef<HTMLButtonElement>(null);
  function collapse() {
    activeButton.current?.focus();
    setChosen(null);
  }
  const titles: Record<View, string> = {
    inbox: gt`Inbox`,
    context: gt`Context`,
    "catch-up": gt`Catch me up`,
    map: gt`Agent map`,
    notes: gt`Scratchpad`,
    skills: gt`Project skills`,
    research: gt`Deep research`,
    critic: gt`Critic`,
    diagrams: gt`Diagrams`,
    training: gt`Training runs`,
  };
  const noteScope = JSON.stringify([
    threadRef.environmentId,
    projectId ? "project" : "thread",
    projectId ?? threadRef.threadId,
  ]);
  const body = (current: View) => {
    switch (current) {
      case "inbox":
        return <Inbox threadRef={threadRef} close={collapse} />;
      case "context":
        return (
          <ThreadContext
            threadRef={threadRef}
            snapshot={contextWindow}
            isCompacting={isCompacting}
            simulated={providerInstanceId === "devReplay"}
          />
        );
      case "catch-up":
        return (
          <CatchUp
            threadRef={threadRef}
            canOperate={canOperate}
            openMap={(id) => {
              setRunId(id);
              setChosen("map");
            }}
          />
        );
      case "map":
        return <AgentMap threadRef={threadRef} runId={runId} onRunChange={setRunId} />;
      case "notes":
        return <Scratchpad key={noteScope} scope={noteScope} label={projectName ?? threadTitle} />;
      case "skills":
        return providerInstanceId ? (
          <ProjectSkills
            key={providerInstanceId}
            environmentId={threadRef.environmentId}
            instanceId={providerInstanceId}
            cwd={projectCwd}
            projectName={projectName}
            threadTitle={threadTitle}
          />
        ) : (
          <p className="text-sm text-muted-foreground">{gt`Select a provider to see its skills.`}</p>
        );
      case "research":
      case "critic":
        return (
          <AgentTasks key={current} threadRef={threadRef} kind={current} canOperate={canOperate} />
        );
      case "diagrams":
        return (
          <Diagrams key={projectCwd} environmentId={threadRef.environmentId} cwd={projectCwd} />
        );
      case "training":
        return (
          <TrainingRuns key={projectCwd} environmentId={threadRef.environmentId} cwd={projectCwd} />
        );
    }
  };

  return (
    <div className="@container/workbench shrink-0 border-y border-workbench-rule bg-workbench-paper text-workbench-ink">
      <nav
        aria-label={gt`Workbench`}
        className="mx-auto flex max-w-[100rem] items-stretch gap-x-1 px-1.5 sm:px-(--workspace-gutter-start)"
      >
        <div
          className={cn(
            "grid flex-1 min-w-0 @4xl/workbench:flex",
            visible.length <= 3 || visible.length === 6
              ? "grid-cols-3"
              : visible.length === 4 || visible.length === 7 || visible.length === 8
                ? "grid-cols-4"
                : "grid-cols-4 @sm/workbench:grid-cols-5",
          )}
        >
          {visible.map((item) => {
            const Icon = viewIcons[item];
            return (
              <button
                type="button"
                key={item}
                ref={view === item ? activeButton : undefined}
                aria-pressed={view === item}
                aria-controls={view === item ? panelId : undefined}
                onClick={() => setChosen(view === item ? null : item)}
                className={cn(
                  "inline-flex min-h-10 min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 border-b-2 border-transparent py-1 text-center @md/workbench:px-1 text-2xs leading-tight font-medium outline-none motion-safe:transition-colors hover:bg-workbench-hover focus-visible:ring-2 focus-visible:ring-workbench-focus focus-visible:ring-inset @3xl/workbench:text-xs @6xl/workbench:flex-row @6xl/workbench:gap-1.5",
                  view === item &&
                    "border-workbench-beam bg-workbench-selected/30 text-workbench-focus",
                )}
              >
                <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                <span className="min-w-0 wrap-anywhere">
                  {titles[item]}
                  {item === "context" &&
                    contextWindow?.usedPercentage != null &&
                    providerInstanceId !== "devReplay" &&
                    providerInstanceId !== "pi" && (
                      <span className="ms-1 font-mono text-xs tabular-nums">
                        {Math.round(contextWindow.usedPercentage)}%
                      </span>
                    )}
                </span>
              </button>
            );
          })}
        </div>
        <Popover>
          <PopoverTrigger
            aria-label={gt`Customize bar`}
            render={<Button size="icon-lg" variant="ghost" className="self-center" />}
          >
            <SlidersHorizontalIcon aria-hidden="true" className="size-4" />
          </PopoverTrigger>
          <PopoverPopup align="end" width="md" padding="compact">
            <div className="flex items-center justify-between py-1">
              <PopoverTitle>{gt`Customize bar`}</PopoverTitle>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  save(defaults);
                  setFocus(false);
                  setChosen(null);
                }}
              >{gt`Reset`}</Button>
            </div>
            <div className="flex flex-wrap gap-1 pb-2">
              {(
                [
                  [gt`ML`, ["training", "context", "map", "notes", "inbox", "diagrams"]],
                  [gt`Paper`, ["research", "critic", "notes", "catch-up", "inbox", "context"]],
                  [
                    gt`Build`,
                    ["inbox", "map", "catch-up", "diagrams", "skills", "context", "notes"],
                  ],
                ] as const
              ).map(([name, items]) => (
                <Button
                  size="sm"
                  key={name}
                  variant="outline"
                  onClick={() => {
                    const order: View[] = [...items];
                    save({
                      ...prefs,
                      order: [...order, ...views.filter((v) => !order.includes(v))],
                      hidden: views.filter((v) => !order.includes(v)),
                    });
                    setChosen(null);
                  }}
                >
                  {name}
                </Button>
              ))}
            </div>
            {ordered.map((item, index) => {
              const Icon = viewIcons[item];
              return (
                <div key={item} className="flex items-center gap-1">
                  <label className="flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm">
                    <Checkbox
                      checked={!prefs.hidden.includes(item)}
                      onCheckedChange={(show) => {
                        save({
                          ...prefs,
                          hidden: show
                            ? prefs.hidden.filter((v) => v !== item)
                            : [...prefs.hidden, item],
                        });
                        if (!show && view === item) setChosen(null);
                      }}
                    />
                    <Icon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    {titles[item]}
                  </label>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={gt`Move ${{ name: titles[item] }} up`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUpIcon />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={gt`Move ${{ name: titles[item] }} down`}
                    disabled={index === ordered.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDownIcon />
                  </Button>
                </div>
              );
            })}
            <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-2 border-t text-sm">
              <Checkbox
                checked={prefs.expand}
                disabled={prefs.hidden.includes("context")}
                onCheckedChange={(expand) => save({ ...prefs, expand })}
              />
              {gt`Open context on desktop`}
            </label>
            <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
              <Checkbox checked={focus} onCheckedChange={setFocus} />
              {gt`Show failed checks near the composer`}
            </label>
            <Button
              variant="outline"
              size="sm"
              disabled={theme === squadronTheme.id}
              onClick={applyTheme}
            >{gt`Use Black Squadron theme`}</Button>
            {themeError && (
              <p
                role="alert"
                className="text-sm text-destructive"
              >{gt`Couldn’t apply the theme.`}</p>
            )}
          </PopoverPopup>
        </Popover>
      </nav>
      {view !== null && (
        <section
          key={view}
          id={panelId}
          aria-labelledby={headingId}
          className={cn(
            "overflow-y-auto border-t border-workbench-rule scrollbar-gutter-both",
            view === "map" || view === "diagrams" || view === "training"
              ? "max-h-[min(62dvh,39rem)]"
              : "max-h-[min(51dvh,34rem)]",
          )}
        >
          <div className="mx-auto max-w-[100rem] px-3 py-3 sm:px-(--workspace-gutter-start)">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 id={headingId} className="text-base leading-tight font-semibold tracking-tight">
                {view === "context" ? gt`Context window` : titles[view]}
              </h2>
              <div className="flex items-center gap-1">
                {view === "context" && (
                  <Button variant="ghost" size="sm" onClick={() => setChosen("map")}>
                    {titles.map}
                    <ArrowUpRightIcon aria-hidden="true" />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={gt`Collapse Workbench`}
                  onClick={collapse}
                >
                  <ChevronUpIcon aria-hidden="true" />
                </Button>
              </div>
            </div>
            <Suspense fallback={<p className="text-sm text-muted-foreground">{gt`Loading…`}</p>}>
              {body(view)}
            </Suspense>
          </div>
        </section>
      )}
    </div>
  );
}
