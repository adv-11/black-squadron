export type GraphNode = { id: string; label: string; detail: string };
export type Graph = { nodes: GraphNode[]; edges: [from: string, to: string][] };
export type Series = { name: string; points: [step: number, value: number][]; restarts: number[] };
export type DiagramKind = "pipeline" | "architecture" | "curves";

export function diagramKindOf(path: string): DiagramKind | null {
  const lower = path.toLowerCase().replaceAll("\\", "/");
  if (/(^|\/)\.github\/workflows\/[^/]+\.ya?ml$/.test(lower)) return "pipeline";
  if (lower === "package.json" || lower.endsWith("/package.json")) return "architecture";
  if (/\.(csv|tsv|jsonl|ndjson)$/.test(lower)) return "curves";
  return null;
}

const indentOf = (line: string) => line.length - line.trimStart().length;
const unquote = (value: string) => value.trim().replace(/^["']|["']$/g, "");
const yamlValue = (line: string) =>
  (/^(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^"'])*?(?=\s+#|$)/.exec(line)?.[0] ?? line).trim();
const jobKey = /^[A-Za-z_][A-Za-z0-9_-]*$/;

function workflowNeeds(value: string, lines: string[], at: number, indent: number) {
  if (value && !value.startsWith("[")) return [unquote(value)];
  const items = [value];
  let flow = value.startsWith("[");
  for (let i = at + 1; i < lines.length; i++) {
    if (flow && items.at(-1)?.endsWith("]")) break;
    const line = yamlValue(lines[i]!.trimStart());
    if (!line || line.startsWith("#")) continue;
    const blockItem = /^-\s+(.+)$/.exec(line);
    if (indentOf(lines[i]!) <= indent && !(indentOf(lines[i]!) === indent && blockItem)) break;
    if (!flow && items.length === 1) flow = line.startsWith("[");
    if (!flow && !blockItem) break;
    items.push(blockItem ? blockItem[1]! : line);
  }
  if (flow && !items.at(-1)?.endsWith("]")) return [];
  return items
    .join(flow ? " " : ",")
    .replace(/^\s*\[|\]$/g, "")
    .split(",")
    .map(unquote);
}

/**
 * Reads the jobs of a GitHub Actions workflow and the `needs` between them. It understands the
 * usual block job mappings, including block and flow lists for `needs`.
 */
export function parseWorkflow(text: string): Graph {
  const lines = text.split(/\r?\n/);
  const jobsAt = lines.findIndex((line) => /^jobs:\s*(#.*)?$/.test(line));
  if (jobsAt < 0) return { nodes: [], edges: [] };
  const nodes: GraphNode[] = [];
  const edges: Graph["edges"] = [];
  let jobIndent = -1;
  let job: GraphNode | null = null;
  let fieldIndent = -1;
  for (let i = jobsAt + 1; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const indent = indentOf(line);
    if (indent === 0) break;
    if (jobIndent < 0) jobIndent = indent;
    const key = /^\s*("[^"]+"|'[^']+'|[A-Za-z0-9_.-]+):\s*(.*)$/.exec(line);
    if (indent === jobIndent) {
      fieldIndent = -1;
      const id = key ? unquote(key[1]!) : "";
      job = jobKey.test(id) ? { id, label: id, detail: "" } : null;
      if (job) nodes.push(job);
      continue;
    }
    if (!job || indent < jobIndent) continue;
    if (fieldIndent < 0) fieldIndent = indent;
    if (indent === fieldIndent) {
      if (!key) continue;
      const name = unquote(key[1]!);
      const value = yamlValue(key[2] ?? "");
      if (name === "name" && value) job.label = unquote(value);
      if (name === "runs-on" && value) job.detail = unquote(value);
      if (name === "needs")
        for (const need of workflowNeeds(value, lines, i, indent)) {
          if (jobKey.test(need)) edges.push([need, job.id]);
        }
    }
  }
  const ids = new Set(nodes.map((node) => node.id));
  return {
    nodes,
    edges: uniqueEdges(edges.filter(([from, to]) => from !== to && ids.has(from) && ids.has(to))),
  };
}

const uniqueEdges = (edges: Graph["edges"]): Graph["edges"] => [
  ...new Map(edges.map((edge) => [JSON.stringify(edge), edge])).values(),
];

function localDependencyPath(manifest: string, relative: string) {
  const parts = manifest.replaceAll("\\", "/").split("/").slice(0, -1);
  for (const part of relative.replaceAll("\\", "/").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(part);
  }
  return [...parts, "package.json"].join("/");
}

/** Use declarations that explicitly target a workspace or a local package. */
export function parsePackages(files: readonly { path: string; contents: string }[]): Graph {
  const packages: { name: string; path: string; deps: [string, unknown][] }[] = [];
  for (const file of files) {
    try {
      const json = JSON.parse(file.contents) as Record<string, unknown>;
      if (typeof json?.name !== "string" || !json.name) continue;
      const deps = [
        "dependencies",
        "devDependencies",
        "peerDependencies",
        "optionalDependencies",
      ].flatMap((field) => {
        const value = json[field];
        return value && typeof value === "object" ? Object.entries(value) : [];
      });
      packages.push({ name: json.name, path: file.path, deps });
    } catch {
      // A package.json that does not parse is skipped, as the package manager would refuse it.
    }
  }
  const byName = new Map<string, (typeof packages)[number][]>();
  for (const entry of packages) byName.set(entry.name, [...(byName.get(entry.name) ?? []), entry]);
  const byPath = new Map(packages.map((entry) => [entry.path.replaceAll("\\", "/"), entry]));
  const graph: Graph = {
    nodes: packages.map((entry) => ({ id: entry.path, label: entry.name, detail: entry.path })),
    edges: uniqueEdges(
      packages.flatMap((entry) =>
        entry.deps.flatMap(([name, version]): Graph["edges"] => {
          if (typeof version !== "string") return [];
          const protocol = /^(workspace|file|link):(.+)$/.exec(version);
          if (!protocol) return [];
          const spec = protocol[2]!;
          if (protocol[1] !== "workspace" || /^\.{1,2}(?:[/\\]|$)/.test(spec)) {
            if (/^(?:[/\\]|[A-Za-z]:)/.test(spec)) return [];
            const path = localDependencyPath(entry.path, spec);
            const target = path === null ? undefined : byPath.get(path);
            return target && target !== entry ? [[target.path, entry.path]] : [];
          }
          const separator = spec.lastIndexOf("@");
          const targets = byName.get(separator > 0 ? spec.slice(0, separator) : name);
          const target = targets?.length === 1 ? targets[0] : undefined;
          return target && target !== entry ? [[target.path, entry.path]] : [];
        }),
      ),
    ),
  };
  if (packages.length === 1) {
    const entry = packages[0]!;
    for (const [name, version] of new Map(entry.deps)) {
      if (typeof version !== "string") continue;
      const id = "dependency:" + name;
      graph.nodes.push({ id, label: name, detail: version });
      graph.edges.push([id, entry.path]);
    }
  }
  return graph;
}

const STEP_KEYS = ["step", "global_step", "iteration", "iter", "epoch", "timestep", "_step"];
const MAX_SERIES = 8;
const MAX_POINTS = 1500;

export function scalarStepKey(keys: readonly string[]) {
  return STEP_KEYS.find((key) => keys.includes(key)) ?? null;
}

export const isScalarStepKey = (key: string) => STEP_KEYS.includes(key);

export function scalarNumber(raw: unknown): number | undefined {
  if (typeof raw !== "number" && (typeof raw !== "string" || raw.trim() === "")) {
    return undefined;
  }
  const number = Number(raw);
  return Number.isFinite(number) ? number : undefined;
}

export function scalarSeries(rows: Record<string, unknown>[]): Series[] {
  const keys = new Set<string>();
  for (const row of rows) for (const key of Object.keys(row)) keys.add(key);
  const stepKey = scalarStepKey([...keys]);
  const series: Series[] = [];
  for (const name of keys) {
    if (isScalarStepKey(name)) continue;
    const points: Series["points"] = [];
    const restarts: number[] = [];
    let previous = -Infinity;
    rows.forEach((row, index) => {
      const value = scalarNumber(row[name]);
      const step = stepKey === null ? index : scalarNumber(row[stepKey]);
      if (value === undefined || step === undefined) return;
      if (step <= previous) restarts.push(points.length);
      previous = step;
      points.push([step, value]);
    });
    if (points.length > 1) series.push(sampleSeries({ name, points, restarts }));
    if (series.length === MAX_SERIES) break;
  }
  return series;
}

function delimitedRows(text: string, separator: string): string[][] {
  const rows: string[][] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (char === '"' && (quoted || cell === "")) {
      if (quoted && text[index + 1] === '"') {
        cell += char;
        index++;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && (char === separator || char === "\n")) {
      cells.push(cell);
      cell = "";
      if (char === "\n") {
        if (cells.length > 1 || cells[0]?.trim()) rows.push(cells);
        cells = [];
      }
    } else if (quoted || char !== "\r" || text[index + 1] !== "\n") {
      cell += char;
    }
  }
  if (!quoted && (cell || cells.length)) rows.push([...cells, cell]);
  return rows;
}

export function scalarRows(path: string, text: string) {
  if (/\.(jsonl|ndjson)$/i.test(path)) {
    return text.split(/\r?\n/).flatMap((line) => {
      if (!line.trim()) return [];
      try {
        const value = JSON.parse(line) as unknown;
        return value && typeof value === "object" && !Array.isArray(value)
          ? [value as Record<string, unknown>]
          : [];
      } catch {
        return [];
      }
    });
  }
  const separator = /\.tsv$/i.test(path) ? "\t" : ",";
  const [header, ...body] = delimitedRows(text.trimStart(), separator);
  if (!header) return [];
  const columns = header.map(unquote);
  return body.map((cells) => {
    return Object.fromEntries(columns.map((column, i) => [column, unquote(cells[i] ?? "")]));
  });
}

export function sampleSeries({ name, points, restarts }: Series): Series {
  if (points.length <= MAX_POINTS) return { name, points, restarts };
  const stride = Math.ceil((points.length - 1) / (MAX_POINTS - 1));
  return {
    name,
    points: points.filter((_, index) => index % stride === 0 || index === points.length - 1),
    restarts: [...new Set(restarts.map((index) => Math.ceil(index / stride)))],
  };
}

/** Reads scalar logs: CSV or TSV with a header row, or one JSON object per line. */
export function parseScalars(path: string, text: string): Series[] {
  return scalarSeries(scalarRows(path, text));
}

export type Placed = { x: number; y: number };
export const NODE_W = 150;
export const NODE_H = 36;

export function graphOverview(graph: Graph, focus: string | null) {
  const incoming = new Map<string, string[]>();
  const outgoing = new Map<string, string[]>();
  for (const [from, to] of graph.edges) {
    if (!incoming.has(to)) incoming.set(to, []);
    if (!outgoing.has(from)) outgoing.set(from, []);
    incoming.get(to)!.push(from);
    outgoing.get(from)!.push(to);
  }
  const connections = (id: string) =>
    (incoming.get(id)?.length ?? 0) + (outgoing.get(id)?.length ?? 0);
  const connected = graph.nodes.filter((node) => connections(node.id) > 0);
  const anchor =
    focus ??
    connected.reduce<string | null>(
      (best, node) => (best === null || connections(node.id) > connections(best) ? node.id : best),
      null,
    );
  const byConnections = (ids: readonly string[]) =>
    ids.toSorted((a, b) => connections(b) - connections(a));
  const before =
    anchor === null ? [] : byConnections(incoming.get(anchor) ?? []).filter((id) => id !== anchor);
  const after =
    anchor === null ? [] : byConnections(outgoing.get(anchor) ?? []).filter((id) => id !== anchor);
  const left = before.slice(0, 3);
  const right = after.filter((id) => !left.includes(id)).slice(0, 3);
  const columns = anchor === null ? [] : [left, [anchor], right].filter((ids) => ids.length > 0);
  const visible = new Set(columns.flat());
  return {
    anchor,
    columns,
    before,
    after,
    connected: connected.length,
    edges: graph.edges.filter(([from, to]) => visible.has(from) && visible.has(to)),
  };
}

/** Layers nodes left to right by their longest chain of dependencies. Cycles stop at the first repeat. */
export function layoutGraph(graph: Graph): Map<string, Placed> {
  const incoming = new Map(graph.nodes.map((node) => [node.id, [] as string[]]));
  for (const [from, to] of graph.edges) incoming.get(to)?.push(from);
  const depth = new Map<string, number>();
  const visit = (id: string, trail: Set<string>): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    if (trail.has(id)) return 0;
    trail.add(id);
    const value = Math.max(-1, ...(incoming.get(id) ?? []).map((from) => visit(from, trail))) + 1;
    trail.delete(id);
    depth.set(id, value);
    return value;
  };
  const columns = new Map<number, string[]>();
  for (const node of graph.nodes) {
    const layer = visit(node.id, new Set());
    columns.set(layer, [...(columns.get(layer) ?? []), node.id]);
  }
  const placed = new Map<string, Placed>();
  const tallest = Math.max(0, ...[...columns.values()].map((ids) => ids.length));
  for (const [layer, ids] of columns) {
    const offset = ((tallest - ids.length) * (NODE_H + 22)) / 2;
    ids.forEach((id, row) =>
      placed.set(id, { x: layer * (NODE_W + 50), y: offset + row * (NODE_H + 22) }),
    );
  }
  return placed;
}
