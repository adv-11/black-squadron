import { RegistryContext, useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { useContext, useState } from "react";
import { cn } from "../../lib/utils";
import { useProjectPathSearch } from "../../state/queries";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { diagramKindOf, parseScalars, type Series } from "./diagramData";
import {
  directoryOf,
  filesAtom,
  listDirectoryAtom,
  listingsAtom,
  readFileAtom,
  targetKey,
} from "./workspaceFiles";

const MAX_RUNS = 6;
const runTone = [
  "text-primary",
  "text-success-foreground",
  "text-warning-foreground",
  "text-info-foreground",
  "text-destructive",
  "text-muted-foreground",
];
const runDash = [undefined, "6 3", "2 3", "8 3 2 3", "4 4", "1 3"];
const CONFIG = /\.(ya?ml|json|toml|cfg|ini)$/i;
const CHECKPOINT = /\.(pt|pth|ckpt|safetensors|bin|h5|keras|npz)$/i;

type RunData = { path: string; series: Series[]; truncated: boolean };

function MetricChart({ name, runs }: { name: string; runs: RunData[] }) {
  const gt = useGT();
  const number = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 4 });
  const lines = runs.flatMap((run, index) => {
    const entry = run.series.find((series) => series.name === name);
    return entry ? [{ index, entry }] : [];
  });
  const points = lines.flatMap(({ entry }) => entry.points);
  const steps = points.map(([step]) => step);
  const values = points.map(([, value]) => value);
  const minStep = Math.min(...steps);
  const maxStep = Math.max(...steps);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const [minValue, maxValue] = high > low ? [low, high] : [low - 1, high + 1];
  const sx = (step: number) => ((step - minStep) / Math.max(1e-9, maxStep - minStep)) * 1000;
  const sy = (value: number) => 100 - ((value - minValue) / (maxValue - minValue)) * 100;
  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
        <span className="font-medium">{name}</span>
        <span className="font-mono text-muted-foreground">
          {gt`${{ min: number.format(minValue) }} to ${{ max: number.format(maxValue) }} · steps ${{ from: number.format(minStep) }} to ${{ to: number.format(maxStep) }}`}
        </span>
      </figcaption>
      <svg
        viewBox="0 0 1000 100"
        preserveAspectRatio="none"
        className="h-24 w-full border-b border-s"
        role="img"
        aria-label={gt`${{ name }} on a shared step axis (runs: ${{ count: lines.length }})`}
      >
        {lines.map(({ index, entry }) => {
          let start = 0;
          const segments: { start: number; points: Series["points"] }[] = [];
          for (const cut of [...entry.restarts, entry.points.length]) {
            if (cut > start) segments.push({ start, points: entry.points.slice(start, cut) });
            start = cut;
          }
          return (
            <g key={runs[index]!.path} className={runTone[index % runTone.length]}>
              {segments.map((segment) => (
                <polyline
                  key={segment.start}
                  points={segment.points.map(([s, v]) => `${sx(s)},${sy(v)}`).join(" ")}
                  fill="none"
                  className="stroke-current"
                  strokeWidth={1.6}
                  strokeDasharray={runDash[index % runDash.length]}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

export default function TrainingRuns({
  environmentId,
  cwd,
}: {
  environmentId: EnvironmentId;
  cwd: string | null;
}) {
  const gt = useGT();
  const registry = useContext(RegistryContext);
  const [query, setQuery] = useState("");
  const [paths, setPaths] = useState<string[]>([]);
  const search = useProjectPathSearch(
    { environmentId, cwd, query: cwd === null ? null : query.trim() || "metrics" },
    40,
  );
  const key = targetKey(environmentId, cwd ?? "", cwd === null ? [] : paths);
  const files = useAtomValue(filesAtom(key));
  const directories = [...new Set(paths.map(directoryOf))];
  const listings = useAtomValue(
    listingsAtom(targetKey(environmentId, cwd ?? "", cwd === null ? [] : directories)),
  );
  if (cwd === null) {
    return (
      <p className="text-muted-foreground text-sm">
        {gt`This thread has no workspace folder to read runs from.`}
      </p>
    );
  }
  const runs: RunData[] = files.map((file) => ({
    path: file.path,
    series: parseScalars(file.path, file.contents),
    truncated: file.truncated,
  }));
  const metrics = [...new Set(runs.flatMap((run) => run.series.map((entry) => entry.name)))];
  const shared = metrics.filter(
    (name) => runs.filter((run) => run.series.some((entry) => entry.name === name)).length > 1,
  );
  const shown =
    shared.length > 0 ? [...shared, ...metrics.filter((m) => !shared.includes(m))] : metrics;
  const choices = search.entries.filter(
    (entry) => entry.kind === "file" && diagramKindOf(entry.path) === "curves",
  );
  const toggle = (path: string) =>
    setPaths((current) =>
      current.includes(path)
        ? current.filter((entry) => entry !== path)
        : current.length >= MAX_RUNS
          ? current
          : [...current, path],
    );
  const refresh = () => {
    for (const path of paths) registry.refresh(readFileAtom(environmentId, cwd, path));
    for (const directory of directories) {
      registry.refresh(listDirectoryAtom(environmentId, cwd, directory));
    }
  };

  return (
    <div className="flex flex-col gap-4 text-sm">
      <div className="flex flex-col gap-2">
        <Input
          type="search"
          size="sm"
          value={query}
          placeholder={gt`Find scalar logs (.csv, .tsv, .jsonl) to compare`}
          aria-label={gt`Find run logs`}
          onChange={(event) => setQuery(event.target.value)}
        />
        <ul className="flex max-h-36 flex-col overflow-auto">
          {choices.map((entry) => {
            const index = paths.indexOf(entry.path);
            return (
              <li key={entry.path}>
                <button
                  type="button"
                  aria-pressed={index >= 0}
                  disabled={index < 0 && paths.length >= MAX_RUNS}
                  className="flex min-h-8 w-full cursor-pointer items-center gap-2 text-start hover:text-primary disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:text-primary"
                  onClick={() => toggle(entry.path)}
                >
                  <svg
                    width={18}
                    height={8}
                    aria-hidden="true"
                    className={cn(index >= 0 ? runTone[index % runTone.length] : "text-border")}
                  >
                    <line
                      x1={0}
                      x2={18}
                      y1={4}
                      y2={4}
                      className="stroke-current"
                      strokeWidth={2}
                      strokeDasharray={index >= 0 ? runDash[index % runDash.length] : undefined}
                    />
                  </svg>
                  <span className="min-w-0 truncate font-mono text-xs">{entry.path}</span>
                </button>
              </li>
            );
          })}
          {choices.length === 0 && !search.isPending && (
            <li className="text-muted-foreground text-xs">
              {search.error ?? gt`No scalar logs match. Try a run folder name.`}
            </li>
          )}
        </ul>
      </div>
      {paths.length === 0 ? (
        <p className="text-muted-foreground">
          {gt`Pick up to six logs. Metrics with the same name are drawn together on one step axis.`}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-muted-foreground text-xs">
              {gt`Loaded ${{ loaded: files.length }} of ${{ total: paths.length }} logs`}
            </span>
            <Button size="sm" variant="outline" onClick={refresh}>
              {gt`Refresh`}
            </Button>
          </div>
          <ul className="flex flex-col gap-2">
            {runs.map((run, index) => {
              const siblings = listings.get(directoryOf(run.path)) ?? [];
              const names = siblings
                .filter((entry) => entry.kind === "file")
                .map((entry) => entry.path.slice(entry.path.lastIndexOf("/") + 1));
              const configs = names.filter((name) => CONFIG.test(name));
              const checkpoints = names.filter((name) => CHECKPOINT.test(name));
              const restarts = run.series.reduce(
                (most, entry) => Math.max(most, entry.restarts.length),
                0,
              );
              return (
                <li key={run.path} className="flex flex-col gap-0.5 border-t pt-2 text-xs">
                  <span className="flex items-center gap-2">
                    <svg
                      width={18}
                      height={8}
                      aria-hidden="true"
                      className={runTone[index % runTone.length]}
                    >
                      <line
                        x1={0}
                        x2={18}
                        y1={4}
                        y2={4}
                        className="stroke-current"
                        strokeWidth={2}
                        strokeDasharray={runDash[index % runDash.length]}
                      />
                    </svg>
                    <span className="min-w-0 truncate font-mono">{run.path}</span>
                  </span>
                  <span className="text-muted-foreground">
                    {gt`metrics: ${{ metrics: run.series.length }} · restarts: ${{ restarts }} · configs: ${{ configs: configs.length }} · checkpoints: ${{ checkpoints: checkpoints.length }}`}
                    {run.truncated && <> · {gt`only the start of this log loaded`}</>}
                  </span>
                  {configs.length > 0 && (
                    <span className="truncate font-mono text-muted-foreground">
                      {configs.join(", ")}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {shown.length === 0 ? (
            <p className="text-muted-foreground">{gt`No numeric series in these logs yet.`}</p>
          ) : (
            <div className="flex flex-col gap-3">
              {shown.map((name) => (
                <MetricChart key={name} name={name} runs={runs} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
