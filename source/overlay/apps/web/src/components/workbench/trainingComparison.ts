import { fromYaml } from "@t3tools/shared/schemaYaml";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import {
  isScalarStepKey,
  sampleSeries,
  scalarNumber,
  scalarRows,
  scalarStepKey,
  type Series,
} from "./diagramData";
import type { LoadedFile } from "./workspaceFiles";

const parameterAliases = new Map([
  ["seed", "seed"],
  ["random_seed", "seed"],
  ["rng_seed", "seed"],
  ["lr", "learning_rate"],
  ["learning_rate", "learning_rate"],
  ["batch_size", "batch_size"],
  ["optimizer", "optimizer"],
  ["weight_decay", "weight_decay"],
  ["gamma", "gamma"],
]);

type Settings = Map<string, string | null>;
type Row = Record<string, unknown>;
export type TrainingLog = ReturnType<typeof readTrainingLog>;
type Point = Series["points"][number];

const settingKey = (key: string) => parameterAliases.get(key.toLowerCase().replaceAll("-", "_"));

function collectSettings(values: Iterable<[string, unknown]>): Settings {
  const settings: Settings = new Map();
  for (const [rawKey, rawValue] of values) {
    const key = settingKey(rawKey);
    if (!key) continue;
    if (typeof rawValue !== "string" && typeof rawValue !== "number") continue;
    const value = String(scalarNumber(rawValue) ?? rawValue).trim();
    if (!value || value.length > 80) continue;
    if (key === "seed" && !Number.isSafeInteger(scalarNumber(rawValue))) continue;
    settings.set(key, !settings.has(key) || settings.get(key) === value ? value : null);
  }
  return settings;
}

function* rowFields(rows: readonly Row[]): Generator<[string, unknown]> {
  for (const row of rows) yield* Object.entries(row);
}

export function completeLogText(file: LoadedFile) {
  // A prefix can end in the middle of a numeric CSV cell that would otherwise look valid.
  return file.truncated
    ? file.contents.slice(0, file.contents.lastIndexOf("\n") + 1)
    : file.contents;
}

export function readTrainingLog(file: LoadedFile) {
  const rows = scalarRows(file.path, completeLogText(file));
  const keys = new Set<string>();
  const numeric = new Set<string>();
  for (const row of rows) {
    for (const [key, value] of Object.entries(row)) {
      keys.add(key);
      if (!numeric.has(key) && scalarNumber(value) !== undefined) numeric.add(key);
    }
  }
  return {
    rows,
    stepKey: scalarStepKey([...keys]),
    metrics: [...numeric].filter((key) => !isScalarStepKey(key) && settingKey(key) !== "seed"),
    settings: collectSettings(rowFields(rows)),
    truncated: file.truncated,
  };
}

function latestMetric(log: TrainingLog, name: string) {
  let restarts = 0;
  let previous = -Infinity;
  const points: Point[] = [];
  for (const [index, row] of log.rows.entries()) {
    const step = log.stepKey === null ? index : scalarNumber(row[log.stepKey]);
    if (step === undefined) continue;
    if (step < previous) {
      restarts++;
      points.length = 0;
    }
    previous = step;
    const value = scalarNumber(row[name]);
    if (value === undefined) continue;
    if (points.at(-1)?.[0] === step) points.pop();
    points.push([step, value]);
  }
  return { points, restarts };
}

export function pairMetric(baseline: TrainingLog, candidate: TrainingLog, name: string) {
  const a = latestMetric(baseline, name);
  const b = latestMetric(candidate, name);
  const comparable = baseline.stepKey !== null && baseline.stepKey === candidate.stepKey;
  const paired: [step: number, baseline: number, candidate: number][] = [];
  if (comparable) {
    let i = 0;
    let j = 0;
    while (i < a.points.length && j < b.points.length) {
      const [aStep, aValue] = a.points[i]!;
      const [bStep, bValue] = b.points[j]!;
      if (aStep === bStep) paired.push([aStep, aValue, bValue]);
      if (aStep <= bStep) i++;
      if (bStep <= aStep) j++;
    }
  }
  let minValue = Infinity;
  let maxValue = -Infinity;
  for (const points of [a.points, b.points]) {
    for (const [, value] of points) {
      minValue = Math.min(minValue, value);
      maxValue = Math.max(maxValue, value);
    }
  }
  return {
    comparable,
    paired,
    baseline: sampleSeries({ name, points: a.points, restarts: [] }).points,
    candidate: sampleSeries({ name, points: b.points, restarts: [] }).points,
    minValue,
    maxValue,
    restarted: a.restarts > 0 || b.restarts > 0,
    truncated: baseline.truncated || candidate.truncated,
  };
}

const decodeYaml = Schema.decodeUnknownOption(fromYaml(Schema.Unknown));
export const isComparisonConfig = (path: string) => /\.(json|ya?ml)$/i.test(path);

function readJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function* settingFields(
  value: unknown,
  seen = new WeakSet<object>(),
  depth = 0,
): Generator<[string, unknown]> {
  if (
    depth >= 8 ||
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    seen.has(value)
  ) {
    return;
  }
  seen.add(value);
  for (const [key, child] of Object.entries(value)) {
    yield [key, child];
    yield* settingFields(child, seen, depth + 1);
  }
}

export function configSettings(file: LoadedFile | undefined) {
  if (!file || file.truncated) return undefined;
  const value = /\.json$/i.test(file.path)
    ? readJson(file.contents)
    : Option.getOrNull(decodeYaml(file.contents));
  const settings = collectSettings(settingFields(value));
  return settings.size > 0 ? settings : undefined;
}

export function compareSettings(
  baseline: TrainingLog,
  candidate: TrainingLog,
  baselineConfig: Settings | undefined,
  candidateConfig: Settings | undefined,
) {
  const settings = [baseline.settings, candidate.settings, baselineConfig, candidateConfig];
  const read = (key: string, logged: Settings, config: Settings | undefined) => {
    const logValue = logged.get(key);
    const configValue = config?.get(key);
    if (logValue !== undefined && configValue !== undefined && logValue !== configValue)
      return null;
    return logValue === undefined ? configValue : logValue;
  };
  return [...new Set(settings.flatMap((source) => (source ? [...source.keys()] : [])))].map(
    (key) => ({
      key,
      baseline: read(key, baseline.settings, baselineConfig),
      candidate: read(key, candidate.settings, candidateConfig),
    }),
  );
}
