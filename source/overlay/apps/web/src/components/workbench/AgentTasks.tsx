import { useAtomValue } from "@effect/atom-react";
import type { OrchestrationV2Run, ScopedThreadRef } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { useGT, useMessages } from "gt-react";
import { useState } from "react";
import { cn, newMessageId } from "../../lib/utils";
import { environmentThreadDetails, threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { DEFAULT_INTERACTION_MODE } from "../../types";
import { threadRelationshipStatusLabel } from "../chat/ThreadRelationshipIcon";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import {
  criticPrompt,
  criticSchema,
  readCritic,
  readResearch,
  researchPrompt,
  researchSchema,
  safeHref,
  taskKindOf,
  type CriticResult,
  type ResearchResult,
  type TaskKind,
} from "./taskSchemas";

const when = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 0 });
const ACTIVE = new Set(["queued", "pending", "preparing", "starting", "running", "in_progress"]);

function ResearchView({ result }: { result: ResearchResult }) {
  const gt = useGT();
  const index = new Map(result.sources.map((source, i) => [source.id, i + 1]));
  const ideas = result.ideas.toSorted((a, b) => a.rank - b.rank);
  return (
    <div className="flex flex-col gap-5">
      <p className="leading-relaxed">{result.summary}</p>
      <section className="flex flex-col gap-2">
        <h3 className="font-medium">{gt`Claims`}</h3>
        <ul className="flex flex-col divide-y">
          {result.claims.map((claim) => (
            <li key={claim.text} className="flex flex-col gap-1 py-2">
              <span>{claim.text}</span>
              <span className="flex flex-wrap items-center gap-2 font-mono text-muted-foreground text-xs">
                <Badge
                  variant={
                    claim.status === "verified"
                      ? "success"
                      : claim.status === "contradicted"
                        ? "error"
                        : "outline"
                  }
                >
                  {claim.status === "verified"
                    ? gt`Verified`
                    : claim.status === "contradicted"
                      ? gt`Contradicted`
                      : gt`Unverified`}
                </Badge>
                {gt`Confidence ${{ value: percent.format(claim.confidence) }}`}
                {claim.sourceIds.length > 0 && (
                  <span>{claim.sourceIds.map((id) => `[${index.get(id) ?? id}]`).join(" ")}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="font-medium">{gt`Ranked ideas`}</h3>
        <ol className="flex flex-col gap-3">
          {ideas.map((idea) => (
            <li key={idea.title} className="flex gap-3">
              <span className="font-mono text-muted-foreground">{idea.rank}</span>
              <div className="flex min-w-0 flex-col gap-1">
                <span className="font-medium">{idea.title}</span>
                <span className="text-muted-foreground">{idea.rationale}</span>
                <span className="text-xs">
                  <Badge variant="warning">{gt`Estimate`}</Badge>{" "}
                  {gt`Expected payoff: ${{ payoff: idea.estimatedPayoff }}`}
                </span>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="font-medium">{gt`Sources`}</h3>
        <ol className="flex flex-col gap-1.5">
          {result.sources.map((source, i) => {
            const href = safeHref(source.url);
            return (
              <li key={source.id} className="flex gap-2 text-xs">
                <span className="font-mono text-muted-foreground">[{i + 1}]</span>
                <div className="flex min-w-0 flex-col">
                  {href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="wrap-anywhere text-primary underline-offset-2 hover:underline"
                    >
                      {source.title}
                    </a>
                  ) : (
                    <span className="wrap-anywhere">{source.title}</span>
                  )}
                  <span className="text-muted-foreground">
                    {source.verified ? gt`Read and verified` : gt`Not verified`}
                    {source.note ? ` · ${source.note}` : ""}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}

const severityOrder = { high: 0, medium: 1, low: 2 } as const;

function CriticView({ result }: { result: CriticResult }) {
  const gt = useGT();
  const findings = result.findings.toSorted(
    (a, b) => severityOrder[a.severity] - severityOrder[b.severity],
  );
  return (
    <div className="flex flex-col gap-4">
      <p className="font-mono text-muted-foreground text-xs">
        {result.revision.dirty
          ? gt`Reviewed ${{ commit: result.revision.commit.slice(0, 12) }} with uncommitted changes`
          : gt`Reviewed ${{ commit: result.revision.commit.slice(0, 12) }}`}
        {result.paths.length > 0 && ` · ${result.paths.join(", ")}`}
      </p>
      {findings.length === 0 && (
        <p className="text-muted-foreground">{gt`No findings the evidence supports.`}</p>
      )}
      {findings.map((finding) => (
        <section key={finding.title} className="flex flex-col gap-2 border-t pt-3">
          <h3 className="flex flex-wrap items-center gap-2 font-medium">
            <Badge
              variant={
                finding.severity === "high"
                  ? "error"
                  : finding.severity === "medium"
                    ? "warning"
                    : "outline"
              }
            >
              {finding.severity === "high"
                ? gt`High`
                : finding.severity === "medium"
                  ? gt`Medium`
                  : gt`Low`}
            </Badge>
            {finding.title}
          </h3>
          <ul className="flex flex-col gap-1.5">
            {finding.evidence.map((evidence) => (
              <li key={`${evidence.path}:${evidence.line}`} className="flex flex-col text-xs">
                <span className="font-mono text-muted-foreground">
                  {evidence.path}:{evidence.line}
                </span>
                <q className="wrap-anywhere font-mono">{evidence.quote}</q>
              </li>
            ))}
          </ul>
          {finding.missingBaselines.length > 0 && (
            <p className="text-xs">
              <span className="font-medium">{gt`Missing baselines:`}</span>{" "}
              {finding.missingBaselines.join("; ")}
            </p>
          )}
          <p className="text-xs">
            <span className="font-medium">{gt`Cheapest check:`}</span> {finding.cheapestExperiment}
          </p>
        </section>
      ))}
    </div>
  );
}

function RunResult({ kind, run }: { kind: TaskKind; run: OrchestrationV2Run }) {
  const gt = useGT();
  if (!run.output) return null;
  const research = kind === "research" ? readResearch(run.output.value) : null;
  const critic = kind === "critic" ? readCritic(run.output.value) : null;
  if (research) return <ResearchView result={research} />;
  if (critic) return <CriticView result={critic} />;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-muted-foreground text-xs">{gt`The result did not match the expected shape. Raw result:`}</p>
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap wrap-anywhere font-mono text-xs">
        {JSON.stringify(run.output.value, null, 2)}
      </pre>
    </div>
  );
}

export default function AgentTasks({
  threadRef,
  kind,
  canOperate,
}: {
  threadRef: ScopedThreadRef;
  kind: TaskKind;
  canOperate: boolean;
}) {
  const gt = useGT();
  const translate = useMessages();
  const thread = useAtomValue(environmentThreadDetails.threadAtom(threadRef));
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const interrupt = useOrchestrationCommand(threadEnvironment.interruptTurn, {
    reportFailure: false,
  });
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const projection = thread?.projection;
  if (!projection) {
    return <p className="text-muted-foreground text-sm">{gt`Waiting for thread activity…`}</p>;
  }
  const runs = projection.runs.filter((run) => taskKindOf(run) === kind).toReversed();
  const active = runs.find((run) => ACTIVE.has(run.status));
  const shown = runs.find((run) => run.id === selected) ?? runs[0];
  const subagents = shown ? projection.subagents.filter((agent) => agent.runId === shown.id) : [];
  const research = kind === "research";

  const launch = async () => {
    const value = text.trim();
    if (!value && research) return;
    setPending(true);
    setFailed(false);
    const result = await startTurn({
      environmentId: threadRef.environmentId,
      input: {
        threadId: threadRef.threadId,
        message: {
          messageId: newMessageId(),
          role: "user",
          text: research ? researchPrompt(value) : criticPrompt(value),
          attachments: [],
        },
        runtimeMode: projection.thread.runtimeMode,
        interactionMode: DEFAULT_INTERACTION_MODE,
        outputSchema: research ? researchSchema : criticSchema,
      },
    });
    setPending(false);
    if (AsyncResult.isSuccess(result)) {
      setText("");
      setSelected(null);
    } else setFailed(true);
  };

  return (
    <div className="flex flex-col gap-4 text-sm">
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void launch();
        }}
      >
        <Textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-label={research ? gt`Research question` : gt`What to critique`}
          placeholder={
            research
              ? gt`What should be researched? Name the scope and what a good answer decides.`
              : gt`What should be critiqued? Leave empty to critique the current state of the project.`
          }
          rows={3}
          disabled={!canOperate}
        />
        <div className="flex flex-wrap items-center justify-end gap-3">
          {failed && (
            <span role="status" className="text-destructive text-xs">
              {gt`Could not start the run. Check that the thread's provider is available.`}
            </span>
          )}
          {!canOperate && (
            <span className="text-muted-foreground text-xs">
              {gt`You can read results, but this connection cannot start runs.`}
            </span>
          )}
          <Button
            type="submit"
            size="sm"
            disabled={!canOperate || pending || active !== undefined || (research && !text.trim())}
          >
            {research ? gt`Start research` : gt`Start critique`}
          </Button>
        </div>
      </form>
      {runs.length > 0 && (
        <ul className="flex flex-wrap gap-2 border-y py-2">
          {runs.map((run) => (
            <li key={run.id}>
              <button
                type="button"
                aria-pressed={shown?.id === run.id}
                className={cn(
                  "cursor-pointer rounded-md px-2 py-1 font-mono text-xs hover:text-primary aria-pressed:bg-accent aria-pressed:text-foreground",
                )}
                onClick={() => setSelected(run.id)}
              >
                {gt`Run ${{ ordinal: run.ordinal }} · ${{ status: threadRelationshipStatusLabel(run.status, translate) }}`}
              </button>
            </li>
          ))}
        </ul>
      )}
      {runs.length === 0 && (
        <p className="text-muted-foreground">
          {research
            ? gt`No research in this thread yet. Results stay here when you reopen it.`
            : gt`No critiques in this thread yet. Results stay here when you reopen it.`}
        </p>
      )}
      {shown && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-muted-foreground text-xs">
            <span>
              {shown.output
                ? gt`Result saved ${{ time: when.format(new Date(shown.output.submittedAt)) }}`
                : threadRelationshipStatusLabel(shown.status, translate)}
              {subagents.length > 0 && ` · ${gt`child tasks: ${{ count: subagents.length }}`}`}
            </span>
            {ACTIVE.has(shown.status) && canOperate && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void interrupt({
                    environmentId: threadRef.environmentId,
                    input: { threadId: threadRef.threadId, runId: shown.id },
                  })
                }
              >
                {gt`Stop`}
              </Button>
            )}
          </div>
          {subagents.length > 0 && !shown.output && (
            <ul className="flex flex-col gap-1 text-xs">
              {subagents.map((agent) => (
                <li key={agent.id} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate">{agent.title ?? agent.prompt}</span>
                  <span className="shrink-0 font-mono text-muted-foreground">
                    {threadRelationshipStatusLabel(agent.status, translate)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {shown.output ? (
            <RunResult kind={kind} run={shown} />
          ) : ACTIVE.has(shown.status) ? (
            <p className="text-muted-foreground">
              {gt`Working. Progress also shows in the thread; you can close this and come back.`}
            </p>
          ) : (
            <p className="text-muted-foreground">
              {gt`This run ended without a saved result. Its messages are in the thread.`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
