import { RegistryContext, useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { CheckIcon } from "lucide-react";
import { useContext, useState } from "react";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { cn } from "../../lib/utils";
import { useProjectPathSearch } from "../../state/queries";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { diagramKindOf, parseScalars, scalarSeries, type Series } from "./diagramData";
import {
  compareSettings,
  completeLogText,
  configSettings,
  isComparisonConfig,
  pairMetric,
  readTrainingLog,
  type TrainingLog,
} from "./trainingComparison";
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
const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const pairTones = ["text-workbench-secondary", "text-workbench-focus"];

function Choice({
  label,
  options,
  value,
  onChange,
  showLabel = false,
}: {
  label: string;
  options: readonly { value: string; label: string; disabled?: boolean }[];
  value: string;
  onChange: (value: string) => void;
  showLabel?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {showLabel && <span className="text-xs text-workbench-secondary">{label}</span>}
      <Select
        value={value}
        items={options}
        onValueChange={(next) => {
          if (next !== null) onChange(next);
        }}
      >
        <SelectTrigger variant="ghost" size="sm" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectPopup alignItemWithTrigger={false}>
          {options.map((item) => (
            <SelectItem key={item.value} value={item.value} disabled={item.disabled}>
              {item.label}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
    </div>
  );
}

function PairPlot({
  name,
  axis,
  pair,
  paths,
}: {
  name: string;
  axis: string;
  pair: ReturnType<typeof pairMetric>;
  paths: readonly [string, string];
}) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const [cursor, setCursor] = useState<number | null>(null);
  const number = new Intl.NumberFormat(locale, { maximumSignificantDigits: 6 });
  const stepNumber = new Intl.NumberFormat(locale, { maximumSignificantDigits: 15 });
  const signed = new Intl.NumberFormat(locale, {
    maximumSignificantDigits: 6,
    signDisplay: "exceptZero",
  });
  const lastIndex = pair.paired.length - 1;
  const selectedIndex = Math.min(cursor ?? lastIndex, lastIndex);
  const selected = pair.paired[selectedIndex];
  const final = pair.paired[lastIndex];
  const lines = [pair.baseline, pair.candidate];
  const minStep = Math.min(pair.baseline[0]?.[0] ?? Infinity, pair.candidate[0]?.[0] ?? Infinity);
  const maxStep = Math.max(
    pair.baseline.at(-1)?.[0] ?? -Infinity,
    pair.candidate.at(-1)?.[0] ?? -Infinity,
  );
  const { minValue, maxValue } = pair;
  const scale = (value: number, min: number, max: number) => {
    if (min === max) return 0.5;
    const range = max - min;
    return Number.isFinite(range)
      ? (value - min) / range
      : (value / 2 - min / 2) / (max / 2 - min / 2);
  };
  const sx = (step: number) => 2 + scale(step, minStep, maxStep) * 96;
  const sy = (value: number) => 90 - scale(value, minValue, maxValue) * 80;
  return (
    <>
      {Number.isFinite(minStep) && pair.comparable && (
        <figure className="min-w-0">
          <figcaption className="flex flex-wrap justify-between gap-x-3 text-xs">
            <span className="min-w-0 font-medium wrap-anywhere">{name}</span>
            <span className="font-mono text-workbench-secondary">
              {gt`${{ min: number.format(minValue) }} to ${{ max: number.format(maxValue) }}`}
            </span>
          </figcaption>
          <div className="relative h-24 border-b border-workbench-rule">
            <svg
              className="h-full w-full"
              viewBox="0 0 1000 100"
              preserveAspectRatio="none"
              role="img"
              aria-label={gt`${{ name }} by recorded ${{ axis }} for the selected runs`}
            >
              {[10, 50, 90].map((height) => (
                <path
                  key={height}
                  d={`M0 ${height}H1000`}
                  className="stroke-workbench-rule"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {selected && (
                <path
                  d={`M${sx(selected[0]) * 10} 0V100`}
                  className="stroke-workbench-secondary"
                  strokeDasharray="2 4"
                  vectorEffect="non-scaling-stroke"
                />
              )}
              {lines.map((line, index) =>
                line.length > 1 ? (
                  <polyline
                    key={paths[index]}
                    points={line.map(([step, value]) => `${sx(step) * 10},${sy(value)}`).join(" ")}
                    className={cn("stroke-current", pairTones[index])}
                    fill="none"
                    strokeDasharray={index === 0 ? "5 4" : undefined}
                    strokeWidth={1.8}
                    vectorEffect="non-scaling-stroke"
                  />
                ) : null,
              )}
            </svg>
            {lines.map((line, index) => {
              const point = selected
                ? ([selected[0], selected[index + 1]!] as const)
                : line.length === 1
                  ? line[0]
                  : undefined;
              return point ? (
                <span
                  key={paths[index]}
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-current",
                    pairTones[index],
                    index === 0 ? "bg-workbench-paper" : "bg-current",
                  )}
                  style={{ left: `${sx(point[0])}%`, top: `${sy(point[1])}%` }}
                />
              ) : null;
            })}
          </div>
          <div className="flex justify-between gap-2 text-xs text-workbench-secondary">
            <span>{stepNumber.format(minStep)}</span>
            <span>{axis}</span>
            <span>{stepNumber.format(maxStep)}</span>
          </div>
        </figure>
      )}
      {selected && final ? (
        <>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs tabular-nums">
            <span className="text-workbench-secondary">
              {gt`Baseline ${{ value: number.format(selected[1]) }}`}
            </span>
            <span className="text-workbench-focus">
              {gt`Candidate ${{ value: number.format(selected[2]) }}`}
            </span>
            <span className="ms-auto font-mono">
              {gt`${{ axis }} ${{ step: stepNumber.format(selected[0]) }}`}
            </span>
          </div>
          {lastIndex > 0 && (
            <input
              type="range"
              className="min-h-7 w-full cursor-pointer accent-workbench-focus focus-visible:outline-2 focus-visible:outline-workbench-focus"
              min={0}
              max={lastIndex}
              value={selectedIndex}
              aria-label={gt`Explore recorded steps shared by both runs`}
              aria-valuetext={gt`${{ axis }} ${{ step: stepNumber.format(selected[0]) }}, baseline ${{ baseline: number.format(selected[1]) }}, candidate ${{ candidate: number.format(selected[2]) }}`}
              onChange={(event) => setCursor(event.target.valueAsNumber)}
            />
          )}
          <p className="border-t border-workbench-rule pt-2 font-medium tabular-nums">
            {gt`${{ delta: signed.format(final[2] - final[1]) }} at the last shared ${{ axis }} (${{ step: stepNumber.format(final[0]) }})`}
            <span className="block text-xs font-normal text-workbench-secondary">
              {gt`Candidate minus baseline`}
            </span>
          </p>
        </>
      ) : (
        <p className="text-xs text-workbench-secondary">
          {pair.comparable
            ? gt`No exact shared samples in the visible segments for this metric.`
            : gt`A paired result requires the same explicit step field in both logs.`}
        </p>
      )}
      {pair.restarted && (
        <p className="text-xs text-workbench-secondary">
          {gt`A step went backward. The comparison uses the latest visible segment of each log.`}
        </p>
      )}
      {pair.truncated && (
        <p className="text-xs text-workbench-secondary">
          {gt`A log was truncated. Later samples may change the last shared result.`}
        </p>
      )}
    </>
  );
}

function ParameterComparison({
  environmentId,
  cwd,
  baseline,
  candidate,
  configs,
}: {
  environmentId: EnvironmentId;
  cwd: string;
  baseline: TrainingLog;
  candidate: TrainingLog;
  configs: readonly [readonly string[], readonly string[]];
}) {
  const gt = useGT();
  const [baselineChoice, setBaselineChoice] = useState("");
  const [candidateChoice, setCandidateChoice] = useState("");
  const configA = configs[0].includes(baselineChoice) ? baselineChoice : "";
  const configB = configs[1].includes(candidateChoice) ? candidateChoice : "";
  const configsRead = useAtomValue(
    filesAtom(targetKey(environmentId, cwd, [...new Set([configA, configB].filter(Boolean))])),
  );
  const fromA = configSettings(configsRead.find((file) => file.path === configA));
  const fromB = configSettings(configsRead.find((file) => file.path === configB));
  const settings = compareSettings(baseline, candidate, fromA, fromB);
  const seed = settings.find((setting) => setting.key === "seed");
  const verifiedSeed = typeof seed?.baseline === "string" && typeof seed.candidate === "string";
  const configured = configA || configB;
  const describeValue = (value: string | null | undefined) =>
    value === null ? gt`Conflicting values` : (value ?? gt`Unknown`);
  const settingName = (key: string) =>
    key === "learning_rate" ? gt`Learning rate` : key === "seed" ? gt`Seed` : key;
  const configOptions = (paths: readonly string[]) => [
    { value: "", label: gt`Use logged values` },
    ...paths.map((path) => ({ value: path, label: fileName(path) })),
  ];
  return (
    <div className="flex flex-col gap-2 border-t border-workbench-rule pt-2 text-xs">
      {verifiedSeed ? (
        seed.baseline === seed.candidate ? (
          <p className="text-workbench-secondary">{gt`The available seed values match. A single pair cannot establish a reliable gain.`}</p>
        ) : (
          <p className="text-workbench-focus">{gt`The available seed values differ. The measured difference may reflect the seed.`}</p>
        )
      ) : (
        <p className="text-workbench-secondary">{gt`Could not verify matching seeds from the loaded sources.`}</p>
      )}
      {settings.length > 0 && (
        <table className="w-full table-fixed border-collapse text-start">
          <thead className="text-workbench-secondary">
            <tr>
              <th scope="col" className="text-start font-normal">{gt`Parameter`}</th>
              <th scope="col" className="text-start font-normal">{gt`Baseline`}</th>
              <th scope="col" className="text-start font-normal">{gt`Candidate`}</th>
            </tr>
          </thead>
          <tbody>
            {settings.map(({ key, baseline, candidate }) => (
              <tr key={key} className="border-t border-workbench-rule align-top">
                <th scope="row" className="py-1.5 pe-2 text-start font-normal wrap-anywhere">
                  {settingName(key)}
                </th>
                <td className="py-1.5 pe-2 font-mono wrap-anywhere">{describeValue(baseline)}</td>
                <td className="py-1.5 font-mono wrap-anywhere">{describeValue(candidate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {(configs[0].length > 0 || configs[1].length > 0) && (
        <details className="text-workbench-secondary">
          <summary className="w-fit cursor-pointer py-1 focus-visible:outline-2 focus-visible:outline-workbench-focus">
            {gt`Compare run config files`}
          </summary>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {configs[0].length > 0 && (
              <Choice
                label={gt`Baseline config`}
                value={configA}
                options={configOptions(configs[0])}
                onChange={setBaselineChoice}
                showLabel
              />
            )}
            {configs[1].length > 0 && (
              <Choice
                label={gt`Candidate config`}
                value={configB}
                options={configOptions(configs[1])}
                onChange={setCandidateChoice}
                showLabel
              />
            )}
          </div>
          {configured && (
            <p className="mt-1">
              {(configA && !fromA) || (configB && !fromB)
                ? gt`Some selected config values are unavailable. The file may still be loading or could not be read in full.`
                : gt`Values come from the logs and the selected config files. Verify each config was used for its run.`}
            </p>
          )}
        </details>
      )}
    </div>
  );
}

function ComparedRuns({
  environmentId,
  cwd,
  baseline,
  candidate,
  paths,
  metrics,
  configs,
}: {
  environmentId: EnvironmentId;
  cwd: string;
  baseline: TrainingLog;
  candidate: TrainingLog;
  paths: readonly [string, string];
  metrics: readonly string[];
  configs: readonly [readonly string[], readonly string[]];
}) {
  const gt = useGT();
  const [metricChoice, setMetricChoice] = useState("");
  const name = metrics.includes(metricChoice) ? metricChoice : metrics[0];
  const pair = name === undefined ? undefined : pairMetric(baseline, candidate, name);
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 @5xl/workbench:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-2">
        {metrics.length > 1 && (
          <div className="self-start">
            <Choice
              label={gt`Metric to compare`}
              value={name ?? ""}
              options={metrics.map((metric) => ({ value: metric, label: metric }))}
              onChange={setMetricChoice}
            />
          </div>
        )}
        {pair && name !== undefined ? (
          <PairPlot
            key={name}
            name={name}
            axis={baseline.stepKey ?? ""}
            pair={pair}
            paths={paths}
          />
        ) : (
          <p className="text-xs text-workbench-secondary">
            {gt`The selected logs have no shared numeric series.`}
          </p>
        )}
      </div>
      <ParameterComparison
        environmentId={environmentId}
        cwd={cwd}
        baseline={baseline}
        candidate={candidate}
        configs={configs}
      />
    </div>
  );
}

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
  const [baselineChoice, setBaselineChoice] = useState("");
  const [candidateChoice, setCandidateChoice] = useState("");
  const [showAll, setShowAll] = useState<boolean | null>(null);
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
  const baselinePath = paths.includes(baselineChoice) ? baselineChoice : paths[0];
  const candidatePath =
    candidateChoice !== baselinePath && paths.includes(candidateChoice)
      ? candidateChoice
      : paths.find((path) => path !== baselinePath);
  const baselineFile = files.find((file) => file.path === baselinePath);
  const candidateFile = files.find((file) => file.path === candidatePath);
  const baseline =
    baselineFile && candidatePath !== undefined ? readTrainingLog(baselineFile) : null;
  const candidate = candidateFile ? readTrainingLog(candidateFile) : null;
  if (cwd === null) {
    return (
      <p className="text-muted-foreground text-sm">
        {gt`This thread has no workspace folder to read runs from.`}
      </p>
    );
  }
  const showOverlay = showAll ?? paths.length < 2;
  const runs: RunData[] = showOverlay
    ? files.map((file) => ({
        path: file.path,
        series:
          file.path === baselinePath && baseline
            ? scalarSeries(baseline.rows)
            : file.path === candidatePath && candidate
              ? scalarSeries(candidate.rows)
              : parseScalars(file.path, completeLogText(file)),
        truncated: file.truncated,
      }))
    : [];
  const metrics = [...new Set(runs.flatMap((run) => run.series.map((entry) => entry.name)))];
  const shared = metrics.filter(
    (name) => runs.filter((run) => run.series.some((entry) => entry.name === name)).length > 1,
  );
  const shown =
    shared.length > 0 ? [...shared, ...metrics.filter((m) => !shared.includes(m))] : metrics;
  const choices = [
    ...new Set([
      ...paths,
      ...search.entries
        .filter((entry) => entry.kind === "file" && diagramKindOf(entry.path) === "curves")
        .map((entry) => entry.path),
    ]),
  ];
  const candidateMetrics = new Set(candidate?.metrics);
  const pairMetrics = baseline?.metrics.filter((name) => candidateMetrics.has(name)) ?? [];
  const siblingConfigs = (path: string) =>
    (listings.get(directoryOf(path)) ?? [])
      .filter((entry) => entry.kind === "file" && isComparisonConfig(entry.path))
      .map((entry) => entry.path);
  const runChoices = (other: string | undefined) =>
    paths.map((path) => ({ value: path, label: path, disabled: path === other }));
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
    <div
      className={cn(
        "grid min-w-0 grid-cols-1 gap-2 text-sm",
        paths.length >= 2 &&
          "@4xl/workbench:grid-cols-[minmax(12rem,22%)_minmax(0,1fr)] @4xl/workbench:gap-x-5 @4xl/workbench:grid-rows-[auto_1fr_auto]",
      )}
    >
      <div className="flex flex-col gap-2">
        <Input
          type="search"
          size="sm"
          value={query}
          placeholder={gt`Find run logs`}
          aria-label={gt`Find run logs`}
          onChange={(event) => setQuery(event.target.value)}
        />
        <ul className="grid max-h-36 grid-cols-1 overflow-auto @md/workbench:grid-cols-2 @4xl/workbench:max-h-52 @4xl/workbench:grid-cols-1">
          {choices.map((path) => {
            const index = paths.indexOf(path);
            return (
              <li key={path}>
                <button
                  type="button"
                  aria-pressed={index >= 0}
                  disabled={index < 0 && paths.length >= MAX_RUNS}
                  className="flex min-h-8 w-full cursor-pointer items-center gap-2 text-start hover:text-workbench-focus focus-visible:outline-2 focus-visible:outline-workbench-focus focus-visible:-outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:font-semibold aria-pressed:bg-workbench-hover"
                  onClick={() => toggle(path)}
                >
                  <CheckIcon
                    aria-hidden="true"
                    className={cn("size-4 shrink-0", index < 0 && "invisible")}
                  />
                  <span className="min-w-0 truncate font-mono text-xs">{path}</span>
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
          <div className="flex flex-wrap items-start justify-between gap-2">
            <span className="font-mono text-muted-foreground text-xs">
              {gt`Loaded ${{ loaded: files.length }} of ${{ total: paths.length }} logs`}
            </span>
            <Button size="sm" variant="outline" onClick={refresh}>
              {gt`Refresh`}
            </Button>
          </div>
          {baselinePath !== undefined && candidatePath !== undefined && (
            <section className="flex min-w-0 flex-col gap-2 border-y border-workbench-rule py-2 @4xl/workbench:col-start-2 @4xl/workbench:row-span-2 @4xl/workbench:row-start-1 @4xl/workbench:border-t-0 @4xl/workbench:pt-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold">{gt`Compare runs`}</h3>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setBaselineChoice(candidatePath);
                    setCandidateChoice(baselinePath);
                  }}
                >
                  {gt`Swap runs`}
                </Button>
              </div>
              {paths.length > 2 ? (
                <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                  <Choice
                    label={gt`Baseline log`}
                    value={baselinePath}
                    options={runChoices(candidatePath)}
                    onChange={setBaselineChoice}
                    showLabel
                  />
                  <Choice
                    label={gt`Candidate log`}
                    value={candidatePath}
                    options={runChoices(baselinePath)}
                    onChange={setCandidateChoice}
                    showLabel
                  />
                </div>
              ) : (
                <dl className="grid gap-2 text-xs sm:grid-cols-2">
                  {([baselinePath, candidatePath] as const).map((path, index) => (
                    <div key={path} className={pairTones[index]}>
                      <dt>{index === 0 ? gt`Baseline` : gt`Candidate`}</dt>
                      <dd className="font-mono wrap-anywhere">{path}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {baseline && candidate ? (
                <ComparedRuns
                  key={JSON.stringify([baselinePath, candidatePath])}
                  environmentId={environmentId}
                  cwd={cwd}
                  baseline={baseline}
                  candidate={candidate}
                  paths={[baselinePath, candidatePath]}
                  metrics={pairMetrics}
                  configs={[siblingConfigs(baselinePath), siblingConfigs(candidatePath)]}
                />
              ) : (
                <p className="text-xs text-workbench-secondary">
                  {gt`Paired results require both logs. One may still be loading or could not be read.`}
                </p>
              )}
            </section>
          )}
          <details
            className="col-span-full min-w-0"
            open={showOverlay}
            onToggle={(event) => {
              if (event.currentTarget.open !== showOverlay) setShowAll(event.currentTarget.open);
            }}
          >
            <summary className="w-fit cursor-pointer py-1 text-xs text-workbench-secondary focus-visible:outline-2 focus-visible:outline-workbench-focus">
              {gt`All metrics and run files`}
            </summary>
            {showOverlay && (
              <>
                <ul className="mt-2 flex flex-col gap-2">
                  {runs.map((run, index) => {
                    const siblings = listings.get(directoryOf(run.path)) ?? [];
                    const names = siblings
                      .filter((entry) => entry.kind === "file")
                      .map((entry) => fileName(entry.path));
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
                  <p className="mt-2 text-muted-foreground">{gt`No numeric series in these logs yet.`}</p>
                ) : (
                  <div className="mt-3 flex flex-col gap-3">
                    {shown.map((name) => (
                      <MetricChart key={name} name={name} runs={runs} />
                    ))}
                  </div>
                )}
              </>
            )}
          </details>
        </>
      )}
    </div>
  );
}
