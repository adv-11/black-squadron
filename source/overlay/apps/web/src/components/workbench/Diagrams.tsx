import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import { AsyncResult, Atom } from "effect/reactivity";
import { useGT } from "gt-react";
import { useId, useRef, useState } from "react";
import { cn } from "../../lib/utils";
import { useProjectPathSearch } from "../../state/queries";
import { useEnvironmentQuery } from "../../state/query";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import {
  diagramKindOf,
  graphOverview,
  layoutGraph,
  NODE_H,
  NODE_W,
  parsePackages,
  parseScalars,
  parseWorkflow,
  type Graph,
  type Placed,
  type Series,
} from "./diagramData";
import { readFileAtom, targetKey, type LoadedFile } from "./workspaceFiles";

const MAX_PACKAGES = 28;
const MAX_DEFAULT_WORKFLOWS = 5;
const seriesTone = [
  "text-primary",
  "text-success-foreground",
  "text-warning-foreground",
  "text-info-foreground",
  "text-destructive",
  "text-muted-foreground",
];
const seriesDash = [undefined, "6 3", "2 3", "8 3 2 3"];

/** FNV-1a: a short, stable name for the exact contents a diagram was drawn from. */
function revisionOf(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function downloadSvg(markup: string) {
  const url = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "diagram.svg";
  link.click();
  URL.revokeObjectURL(url);
}

const OVERVIEW_NODE_W = 132;

function graphEdge(a: Placed, b: Placed, nodeWidth: number) {
  const forward = a.x < b.x;
  const sameColumn = Math.abs(a.x - b.x) < nodeWidth;
  const x1 = a.x + (forward || sameColumn ? nodeWidth : 0);
  const x2 = b.x + (!forward || sameColumn ? nodeWidth : 0);
  const y1 = a.y + NODE_H / 2;
  const y2 = b.y + NODE_H / 2;
  const bend = Math.max(14, Math.abs(x2 - x1) / 2);
  const dx = forward || sameColumn ? bend : -bend;
  return `M${x1} ${y1} C${x1 + dx} ${y1} ${x2 + (sameColumn ? dx : -dx)} ${y2} ${x2} ${y2}`;
}

function GraphView({
  graph,
  title,
  packageGraph,
  initialFocus,
}: {
  graph: Graph;
  title: string;
  packageGraph: boolean;
  initialFocus: string | null;
}) {
  const gt = useGT();
  const arrowId = useId();
  const labelClip = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; pointer: number; x: number; y: number; moved: boolean } | null>(
    null,
  );
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [offsets, setOffsets] = useState<Record<string, Placed>>({});
  const [selected, setSelected] = useState(initialFocus);
  const [editing, setEditing] = useState(false);
  const overview = graphOverview(graph, selected);
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const label = (id: string) => labels[id] ?? nodes.get(id)?.label ?? id;
  const active = overview.anchor === null ? undefined : nodes.get(overview.anchor);
  const columns = overview.columns;
  const width = columns.length * (OVERVIEW_NODE_W + 28) + 12;
  const height = Math.max(1, ...columns.map((ids) => ids.length)) * 45 + 8;
  const base = new Map(
    columns.flatMap((ids, column) =>
      ids.map(
        (id, row) =>
          [
            id,
            {
              x: 8 + column * (OVERVIEW_NODE_W + 28),
              y: (height - (ids.length - 1) * 45 - NODE_H) / 2 + row * 45,
            },
          ] as const,
      ),
    ),
  );
  const at = (id: string, offset = offsets[id]) => {
    const point = base.get(id)!;
    return {
      x: Math.min(width - OVERVIEW_NODE_W - 8, Math.max(4, point.x + (offset?.x ?? 0))),
      y: Math.min(height - NODE_H - 4, Math.max(4, point.y + (offset?.y ?? 0))),
    };
  };
  const nudge = (id: string, dx: number, dy: number) => {
    const start = base.get(id)!;
    setOffsets((current) => {
      const point = at(id, current[id] ?? { x: 0, y: 0 });
      return {
        ...current,
        [id]: {
          x: Math.min(width - OVERVIEW_NODE_W - 8, Math.max(4, point.x + dx)) - start.x,
          y: Math.min(height - NODE_H - 4, Math.max(4, point.y + dy)) - start.y,
        },
      };
    });
  };
  const select = (id: string | null) => {
    setSelected(id);
    setEditing(false);
  };
  const emptyMessage = packageGraph
    ? gt`No explicit local dependencies were found among these packages.`
    : gt`No job dependencies were found in this workflow.`;
  const isolated = graph.nodes.length - overview.connected;
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="me-auto text-xs text-workbench-secondary">
          {gt`Nodes: ${{ count: graph.nodes.length }} · Links: ${{ links: graph.edges.length }}`}
          {isolated > 0 && gt` · Unconnected: ${{ count: isolated }}`}
        </span>
        {selected !== initialFocus && (
          <Button
            size="xs"
            variant="ghost"
            onClick={() => select(initialFocus)}
          >{gt`Overview`}</Button>
        )}
        <Select
          items={graph.nodes.map((node) => ({ value: node.id, label: label(node.id) }))}
          value={overview.anchor}
          onValueChange={select}
        >
          <div className="min-w-0 max-w-full basis-44">
            <SelectTrigger size="compact" aria-label={gt`Find a node`}>
              <SelectValue placeholder={gt`Find a node`} />
            </SelectTrigger>
          </div>
          <SelectPopup alignItemWithTrigger={false}>
            {graph.nodes.map((node) => (
              <SelectItem key={node.id} value={node.id}>
                <span className="block max-w-56 truncate">{label(node.id)}</span>
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
        <Button
          size="xs"
          variant="outline"
          onClick={() => exportGraph(svgRef.current, graph, title, labels, offsets)}
        >
          {gt`Export SVG`}
        </Button>
      </div>
      <div className="grid min-w-0 gap-2 @2xl/workbench:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        {columns.length > 0 ? (
          <div className="flex min-w-0 justify-center rounded-md border border-workbench-rule bg-workbench-paper px-1">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${width} ${height}`}
              width={width}
              height={height}
              className="h-auto max-w-full self-center touch-none font-sans text-workbench-ink"
              role="group"
              aria-label={gt`Dependency diagram. Select a node to see its connections.`}
              onPointerMove={(event) => {
                const d = drag.current;
                if (!d || event.pointerId !== d.pointer) return;
                const dx = event.clientX - d.x;
                const dy = event.clientY - d.y;
                if (!d.moved && Math.hypot(dx, dy) < 4) return;
                const scale = event.currentTarget.getBoundingClientRect().width / width;
                if (scale > 0) nudge(d.id, dx / scale, dy / scale);
                d.x = event.clientX;
                d.y = event.clientY;
                d.moved = true;
              }}
              onPointerUp={(event) => {
                const d = drag.current;
                if (d?.pointer !== event.pointerId) return;
                if (!d.moved) select(d.id);
                drag.current = null;
              }}
              onLostPointerCapture={() => {
                drag.current = null;
              }}
            >
              <defs>
                <clipPath id={labelClip}>
                  <rect x={5} width={OVERVIEW_NODE_W - 10} height={NODE_H} />
                </clipPath>
                <marker
                  id={arrowId}
                  viewBox="0 0 8 8"
                  refX="8"
                  refY="4"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto"
                >
                  <path d="M0 0 L8 4 L0 8 z" className="fill-workbench-secondary" />
                </marker>
              </defs>
              {overview.edges.map(([from, to]) => (
                <path
                  key={JSON.stringify([from, to])}
                  d={graphEdge(at(from), at(to), OVERVIEW_NODE_W)}
                  fill="none"
                  className="stroke-workbench-secondary"
                  strokeWidth={1.4}
                  markerEnd={`url(#${arrowId})`}
                />
              ))}
              {columns.flat().map((id) => {
                const point = at(id);
                const full = label(id);
                const short = packageGraph ? full.replace(/^@[^/]+\//, "") : full;
                return (
                  <g
                    key={id}
                    transform={`translate(${point.x} ${point.y})`}
                    tabIndex={0}
                    role="button"
                    aria-label={full}
                    aria-pressed={id === overview.anchor}
                    className="group cursor-grab outline-none active:cursor-grabbing"
                    onPointerDown={(event) => {
                      if (event.button !== 0 || drag.current) return;
                      drag.current = {
                        id,
                        pointer: event.pointerId,
                        x: event.clientX,
                        y: event.clientY,
                        moved: false,
                      };
                      event.currentTarget.setPointerCapture(event.pointerId);
                    }}
                    onKeyDown={(event) => {
                      const moves: Record<string, [number, number]> = {
                        ArrowLeft: [-8, 0],
                        ArrowRight: [8, 0],
                        ArrowUp: [0, -8],
                        ArrowDown: [0, 8],
                      };
                      const move = moves[event.key];
                      if (move) {
                        event.preventDefault();
                        nudge(id, ...move);
                      } else if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        select(id);
                      }
                    }}
                  >
                    <title>{full}</title>
                    <rect
                      width={OVERVIEW_NODE_W}
                      height={NODE_H}
                      rx={5}
                      strokeWidth={1.5}
                      className={cn(
                        "group-hover:stroke-workbench-focus group-focus-visible:stroke-workbench-focus",
                        id === overview.anchor
                          ? "fill-workbench-selected stroke-workbench-focus"
                          : "fill-workbench-paper stroke-workbench-rule",
                      )}
                    />
                    <text
                      x={OVERVIEW_NODE_W / 2}
                      y={NODE_H / 2}
                      clipPath={`url(#${labelClip})`}
                      dominantBaseline="central"
                      textAnchor="middle"
                      className="pointer-events-none fill-current text-sm font-medium"
                    >
                      {short.length > 15 ? `${short.slice(0, 14)}…` : short}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        ) : (
          <p className="text-sm text-workbench-secondary">{emptyMessage}</p>
        )}
        {active && (
          <div className="min-w-0 rounded-md border border-workbench-rule px-2 py-1.5">
            <div className="flex flex-wrap items-center gap-1">
              <h3 className="me-auto min-w-0 text-sm font-medium [overflow-wrap:anywhere]">
                {label(active.id)}
              </h3>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => setEditing(!editing)}
              >{gt`Rename`}</Button>
            </div>
            {active.detail && (
              <p className="font-mono text-xs text-workbench-secondary [overflow-wrap:anywhere]">
                {active.detail}
              </p>
            )}
            {editing ? (
              <form
                key={active.id}
                className="mt-2 flex flex-wrap gap-1"
                onSubmit={(event) => {
                  event.preventDefault();
                  const value = new FormData(event.currentTarget).get("label");
                  if (typeof value === "string" && value.trim()) {
                    setLabels((current) => ({ ...current, [active.id]: value.trim() }));
                  }
                  setEditing(false);
                }}
              >
                <Input
                  name="label"
                  size="sm"
                  aria-label={gt`Node label`}
                  defaultValue={label(active.id)}
                  autoFocus
                />
                <Button size="xs" type="submit">{gt`Save`}</Button>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => setEditing(false)}
                >{gt`Cancel`}</Button>
              </form>
            ) : (
              <details className="mt-1 min-w-0">
                <summary className="cursor-pointer text-xs text-workbench-secondary">
                  {gt`Connections (${{ count: overview.before.length + overview.after.length }})`}
                </summary>
                {overview.before.length === 0 && overview.after.length === 0 && (
                  <p className="text-xs text-workbench-secondary">{gt`No connections in the loaded source.`}</p>
                )}
                {[
                  { items: overview.before, heading: gt`Depends on` },
                  { items: overview.after, heading: gt`Required by` },
                ].map(
                  ({ items, heading }) =>
                    items.length > 0 && (
                      <div key={heading} className="mt-1">
                        <h4 className="text-xs text-workbench-secondary">{heading}</h4>
                        <ul className="flex flex-wrap gap-x-2">
                          {items.map((id) => (
                            <li key={id} className="min-w-0">
                              <button
                                type="button"
                                className="cursor-pointer text-start text-xs text-workbench-focus underline underline-offset-2 [overflow-wrap:anywhere]"
                                onClick={() => select(id)}
                              >
                                {label(id)}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ),
                )}
              </details>
            )}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-workbench-secondary">
        {columns.length > 0 &&
          (selected === null ? (
            <span>{gt`Showing ${{ shown: columns.flat().length }} of ${{ total: graph.nodes.length }} nodes. Select a node to explore connections.`}</span>
          ) : (
            <span>{gt`Drag a node or use the arrow keys to move it.`}</span>
          ))}
        {(Object.keys(offsets).length > 0 || Object.keys(labels).length > 0) && (
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              setLabels({});
              setOffsets({});
            }}
          >{gt`Reset edits`}</Button>
        )}
      </div>
    </div>
  );
}

const exportPalette = ["#2563eb", "#059669", "#d97706", "#0891b2", "#dc2626", "#6b7280"];
const escapeXml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function exportGraph(
  svg: SVGSVGElement | null,
  graph: Graph,
  title: string,
  labels: Record<string, string>,
  offsets: Record<string, Placed>,
) {
  const label = (id: string) => labels[id] ?? graph.nodes.find((node) => node.id === id)!.label;
  const nodeWidth = Math.min(
    300,
    Math.max(NODE_W, ...graph.nodes.map(({ id }) => label(id).length * 8 + 20)),
  );
  const points = new Map(
    [...layoutGraph(graph)].map(([id, point]) => [
      id,
      {
        x: (point.x / (NODE_W + 50)) * (nodeWidth + 50) + (offsets[id]?.x ?? 0),
        y: point.y + (offsets[id]?.y ?? 0),
      },
    ]),
  );
  const placed = [...points.values()];
  const left = Math.min(0, ...placed.map((point) => point.x)) - 24;
  const top = Math.min(0, ...placed.map((point) => point.y)) - 16;
  const width = Math.max(...placed.map((point) => point.x + nodeWidth)) - left + 24;
  const height = Math.max(...placed.map((point) => point.y + NODE_H)) - top + 16;
  const marker = svg?.querySelector("marker path");
  const paper = svg?.parentElement ? getComputedStyle(svg.parentElement).backgroundColor : "#fff";
  const ink = svg ? getComputedStyle(svg).color : "#171717";
  const rule = marker ? getComputedStyle(marker).fill : "#525252";
  const edgeMarkup = graph.edges.map(
    ([from, to]) =>
      `<path d="${graphEdge(points.get(from)!, points.get(to)!, nodeWidth)}" fill="none" stroke="${rule}" marker-end="url(#arrow)"/>`,
  );
  const clipWidth = nodeWidth - 14;
  const nodeMarkup = graph.nodes.map(({ id, detail }) => {
    const { x, y } = points.get(id)!;
    const name = label(id);
    return [
      `<g transform="translate(${x} ${y})"><title>${escapeXml(detail ? `${name} · ${detail}` : name)}</title>`,
      `<rect width="${nodeWidth}" height="${NODE_H}" rx="5" fill="${paper}" stroke="${rule}"/>`,
      `<text x="8" y="${NODE_H / 2 + 5}" fill="${ink}" clip-path="url(#label)">${escapeXml(name)}</text></g>`,
    ].join("");
  });
  downloadSvg(
    [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${left} ${top} ${width} ${height}" font-family="system-ui, sans-serif" font-size="14">`,
      `<title>${escapeXml(title)}</title><defs><marker id="arrow" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L8 4 L0 8 z" fill="${rule}"/></marker><clipPath id="label"><rect width="${clipWidth}" height="${NODE_H}"/></clipPath></defs>`,
      `<rect x="${left}" y="${top}" width="${width}" height="${height}" fill="${paper}"/>`,
      ...edgeMarkup,
      ...nodeMarkup,
      "</svg>",
    ].join(""),
  );
}

function stepRange(series: Series[]) {
  const steps = series.flatMap((entry) => entry.points.map(([step]) => step));
  return { min: Math.min(...steps), max: Math.max(...steps) };
}

function valueRange(entry: Series) {
  const values = entry.points.map(([, value]) => value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  return max > min ? { min, max } : { min: min - 1, max: max + 1 };
}

function segmentsOf(entry: Series) {
  const segments: { start: number; points: Series["points"] }[] = [];
  let start = 0;
  for (const cut of [...entry.restarts, entry.points.length]) {
    if (cut > start) segments.push({ start, points: entry.points.slice(start, cut) });
    start = cut;
  }
  return segments;
}

/** Builds the chart from its data with escaped text, so the file carries nothing from the page. */
function curvesSvg(series: Series[], title: string): string {
  const number = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 4 });
  const steps = stepRange(series);
  const width = 800;
  const panel = 120;
  const sx = (step: number) =>
    60 + ((step - steps.min) / Math.max(1e-9, steps.max - steps.min)) * (width - 80);
  const body = series.map((entry, index) => {
    const top = 30 + index * panel;
    const range = valueRange(entry);
    const sy = (value: number) => top + 80 - ((value - range.min) / (range.max - range.min)) * 80;
    const color = exportPalette[index % exportPalette.length];
    const lines = segmentsOf(entry)
      .map((segment) => {
        const points = segment.points
          .map(([s, v]) => `${sx(s).toFixed(1)},${sy(v).toFixed(1)}`)
          .join(" ");
        return `<polyline fill="none" stroke="${color}" stroke-width="1.5" points="${points}"/>`;
      })
      .join("");
    const restarts = entry.restarts
      .map((at) => entry.points[at]?.[0])
      .filter((step): step is number => step !== undefined)
      .map(
        (step) =>
          `<line x1="${sx(step)}" x2="${sx(step)}" y1="${top}" y2="${top + 80}" stroke="${color}" stroke-dasharray="2 4" opacity="0.6"/>`,
      )
      .join("");
    return [
      `<text x="60" y="${top - 8}" font-size="12" fill="#111">${escapeXml(entry.name)}</text>`,
      `<text x="52" y="${top + 4}" font-size="10" fill="#666" text-anchor="end">${escapeXml(number.format(range.max))}</text>`,
      `<text x="52" y="${top + 82}" font-size="10" fill="#666" text-anchor="end">${escapeXml(number.format(range.min))}</text>`,
      `<path d="M60 ${top}V${top + 80}H${width - 20}" fill="none" stroke="#ccc"/>`,
      restarts,
      lines,
    ].join("");
  });
  const height = 30 + series.length * panel + 10;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="system-ui, sans-serif">`,
    `<title>${escapeXml(title)}</title><rect width="100%" height="100%" fill="#fff"/>`,
    body.join(""),
    `<text x="60" y="${height - 2}" font-size="10" fill="#666">${escapeXml(number.format(steps.min))}</text>`,
    `<text x="${width - 20}" y="${height - 2}" font-size="10" fill="#666" text-anchor="end">${escapeXml(number.format(steps.max))}</text>`,
    `</svg>`,
  ].join("");
}

function CurvesView({ series }: { series: Series[] }) {
  const gt = useGT();
  const number = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 4 });
  const steps = stepRange(series);
  const sx = (step: number) => ((step - steps.min) / Math.max(1e-9, steps.max - steps.min)) * 1000;
  return (
    <div className="flex flex-col gap-3">
      {series.map((entry, index) => {
        const range = valueRange(entry);
        const sy = (value: number) => 100 - ((value - range.min) / (range.max - range.min)) * 100;
        const tone = seriesTone[index % seriesTone.length];
        const dash = seriesDash[Math.floor(index / seriesTone.length) % seriesDash.length];
        return (
          <figure key={entry.name} className="flex flex-col gap-1">
            <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
              <span className="flex min-w-0 items-center gap-1.5 font-medium [overflow-wrap:anywhere]">
                <svg width={22} height={8} aria-hidden="true" className={cn("shrink-0", tone)}>
                  <line
                    x1={0}
                    x2={22}
                    y1={4}
                    y2={4}
                    className="stroke-current"
                    strokeWidth={2}
                    strokeDasharray={dash}
                  />
                </svg>
                <span>{entry.name}</span>
              </span>
              <span className="font-mono text-muted-foreground">
                {gt`${{ min: number.format(range.min) }} to ${{ max: number.format(range.max) }} · points: ${{ count: entry.points.length }}`}
                {entry.restarts.length > 0 && gt` · restarts: ${{ count: entry.restarts.length }}`}
              </span>
            </figcaption>
            <svg
              viewBox="0 0 1000 100"
              preserveAspectRatio="none"
              className={cn("h-20 w-full border-b border-s", tone)}
              role="img"
              aria-label={gt`${{ name: entry.name }} over steps`}
            >
              {entry.restarts.map((at) => {
                const step = entry.points[at]?.[0];
                return step === undefined ? null : (
                  <line
                    key={`restart-${at}`}
                    x1={sx(step)}
                    x2={sx(step)}
                    y1={0}
                    y2={100}
                    className="stroke-current"
                    strokeDasharray="2 4"
                    vectorEffect="non-scaling-stroke"
                    opacity={0.5}
                  />
                );
              })}
              {segmentsOf(entry).map((segment) => (
                <polyline
                  key={segment.start}
                  points={segment.points
                    .map(([step, value]) => `${sx(step)},${sy(value)}`)
                    .join(" ")}
                  fill="none"
                  className="stroke-current"
                  strokeWidth={1.6}
                  strokeDasharray={dash}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>
          </figure>
        );
      })}
      <div className="flex justify-between font-mono text-muted-foreground text-xs">
        <span>{number.format(steps.min)}</span>
        <span>{gt`step`}</span>
        <span>{number.format(steps.max)}</span>
      </div>
    </div>
  );
}

const diagramFiles = Atom.family((key: string) => {
  const target = JSON.parse(key) as { environmentId: EnvironmentId; cwd: string; paths: string[] };
  return Atom.make((get) => {
    const files: LoadedFile[] = [];
    let pending = false;
    for (const path of target.paths) {
      const result = get(readFileAtom(target.environmentId, target.cwd, path));
      if (AsyncResult.isSuccess(result)) files.push({ path, ...result.value });
      else if (result._tag === "Initial") pending = true;
    }
    return { files, pending };
  });
});

function GraphSource({
  graph,
  path,
  files,
  incomplete,
  packageGraph = false,
  initialFocus = null,
}: {
  graph: Graph;
  path: string;
  files: LoadedFile[];
  incomplete: boolean;
  packageGraph?: boolean;
  initialFocus?: string | null;
}) {
  const gt = useGT();
  const revision = revisionOf(JSON.stringify(files.map((entry) => [entry.path, entry.contents])));
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-workbench-secondary">
        <span className="min-w-0 wrap-anywhere font-mono text-workbench-ink">{path}</span>
        {packageGraph && <span>{gt`Manifests read: ${{ count: files.length }}`}</span>}
        <span>{gt`Revision ${{ revision }}`}</span>
        {incomplete && (
          <span className="text-workbench-failure">{gt`Some source files were omitted or could only be read in part.`}</span>
        )}
      </div>
      {graph.nodes.length > 0 ? (
        <GraphView
          key={revision}
          graph={graph}
          title={`${path} @ ${revision}`}
          packageGraph={packageGraph}
          initialFocus={initialFocus}
        />
      ) : (
        <p className="text-sm text-workbench-secondary">
          {packageGraph
            ? gt`No readable named packages were found.`
            : gt`No readable jobs were found in this workflow.`}
        </p>
      )}
    </div>
  );
}

function FileDiagram({
  environmentId,
  cwd,
  path,
}: {
  environmentId: EnvironmentId;
  cwd: string;
  path: string;
}) {
  const gt = useGT();
  const file = useEnvironmentQuery(readFileAtom(environmentId, cwd, path));
  if (file.error) return <p className="text-sm text-workbench-failure">{file.error}</p>;
  if (!file.data)
    return <p className="text-sm text-workbench-secondary">{gt`Reading the file…`}</p>;
  if (diagramKindOf(path) === "pipeline") {
    return (
      <GraphSource
        graph={parseWorkflow(file.data.contents)}
        path={path}
        files={[{ path, ...file.data }]}
        incomplete={file.data.truncated}
      />
    );
  }
  const series = parseScalars(path, file.data.contents);
  const revision = revisionOf(file.data.contents);
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-workbench-secondary">
        <span className="me-auto min-w-0 wrap-anywhere font-mono text-workbench-ink">{path}</span>
        {file.data.truncated && (
          <span className="text-workbench-failure">{gt`Only part of this log could be read.`}</span>
        )}
        {series.length > 0 && (
          <Button
            size="xs"
            variant="outline"
            onClick={() => downloadSvg(curvesSvg(series, `${path} @ ${revision}`))}
          >
            {gt`Export SVG`}
          </Button>
        )}
      </div>
      {series.length > 0 ? (
        <CurvesView series={series} />
      ) : (
        <p className="text-sm text-workbench-secondary">{gt`No numeric columns found in this log.`}</p>
      )}
    </div>
  );
}

function PackageDiagram({
  environmentId,
  cwd,
  path,
}: {
  environmentId: EnvironmentId;
  cwd: string;
  path: string | null;
}) {
  const gt = useGT();
  const search = useProjectPathSearch(
    { environmentId, cwd, query: "package.json", kind: "file" },
    120,
  );
  const candidates = search.entries
    .filter(
      (entry) =>
        entry.kind === "file" && !entry.ignored && diagramKindOf(entry.path) === "architecture",
    )
    .map((entry) => entry.path)
    .filter((entry) => !/(^|[/\\])node_modules[/\\]/.test(entry) && entry !== path)
    .toSorted((a, b) => a.split(/[/\\]/).length - b.split(/[/\\]/).length || a.localeCompare(b));
  const paths =
    path === null
      ? candidates.slice(0, MAX_PACKAGES)
      : [path, ...candidates.slice(0, MAX_PACKAGES - 1)];
  const { files, pending } = useAtomValue(diagramFiles(targetKey(environmentId, cwd, paths)));
  if (search.isPending || pending)
    return <p className="text-sm text-workbench-secondary">{gt`Reading package manifests…`}</p>;
  if (search.error) return <p className="text-sm text-workbench-failure">{search.error}</p>;
  const graph = parsePackages(files);
  return (
    <GraphSource
      graph={graph}
      path={path ?? gt`Workspace packages`}
      files={files}
      incomplete={
        search.truncated ||
        paths.length < candidates.length + (path === null ? 0 : 1) ||
        files.length < paths.length ||
        files.some((file) => file.truncated)
      }
      packageGraph
      initialFocus={graph.nodes.some((node) => node.id === path) ? path : null}
    />
  );
}

function workflowPriority(path: string) {
  const name = path.replaceAll("\\", "/").split("/").at(-1) ?? "";
  if (/^(ci|build|test|checks?)(?:\.ya?ml)$/i.test(name)) return 0;
  return /^(ci|build|test|checks?)[_.-]/i.test(name) ? 1 : 2;
}

function AutomaticDiagram({ environmentId, cwd }: { environmentId: EnvironmentId; cwd: string }) {
  const gt = useGT();
  const search = useProjectPathSearch(
    { environmentId, cwd, query: ".github/workflows", kind: "file" },
    80,
  );
  const paths = search.entries
    .filter(
      (entry) =>
        entry.kind === "file" && !entry.ignored && diagramKindOf(entry.path) === "pipeline",
    )
    .map((entry) => entry.path)
    .toSorted((a, b) => workflowPriority(a) - workflowPriority(b) || a.localeCompare(b))
    .slice(0, MAX_DEFAULT_WORKFLOWS);
  const first = useAtomValue(diagramFiles(targetKey(environmentId, cwd, paths.slice(0, 1))));
  const firstFile = first.files[0];
  const firstGraph = firstFile ? parseWorkflow(firstFile.contents) : null;
  const hasPrimary = firstGraph !== null && firstGraph.edges.length > 0;
  const alternatives = useAtomValue(
    diagramFiles(targetKey(environmentId, cwd, first.pending || hasPrimary ? [] : paths.slice(1))),
  );
  if (search.isPending || first.pending || alternatives.pending) {
    return <p className="text-sm text-workbench-secondary">{gt`Finding a connected diagram…`}</p>;
  }
  if (search.error) return <p className="text-sm text-workbench-failure">{search.error}</p>;
  const choice =
    firstFile && hasPrimary
      ? { file: firstFile, graph: firstGraph }
      : alternatives.files
          .map((file) => ({ file, graph: parseWorkflow(file.contents) }))
          .filter(({ graph }) => graph.edges.length > 0)
          .toSorted((a, b) => b.graph.edges.length - a.graph.edges.length)[0];
  return choice ? (
    <GraphSource
      graph={choice.graph}
      path={choice.file.path}
      files={[choice.file]}
      incomplete={choice.file.truncated}
    />
  ) : (
    <PackageDiagram environmentId={environmentId} cwd={cwd} path={null} />
  );
}

function SourcePicker({
  environmentId,
  cwd,
  onPick,
}: {
  environmentId: EnvironmentId;
  cwd: string;
  onPick: (path: string) => void;
}) {
  const gt = useGT();
  const [query, setQuery] = useState("");
  const term = query.trim() || ".github/workflows";
  const search = useProjectPathSearch({ environmentId, cwd, query: term, kind: "file" }, 40);
  const choices =
    search.searchedQuery === term
      ? search.entries.filter(
          (entry) => entry.kind === "file" && diagramKindOf(entry.path) !== null,
        )
      : [];
  return (
    <div className="min-w-0 space-y-1">
      <Input
        type="search"
        size="sm"
        value={query}
        placeholder={gt`Find a workflow, package.json, or metrics log`}
        aria-label={gt`Find a source file`}
        autoFocus
        onChange={(event) => setQuery(event.target.value)}
      />
      {choices.length > 0 ? (
        <ul className="max-h-28 overflow-y-auto">
          {choices.map((entry) => (
            <li key={entry.path}>
              <button
                type="button"
                className="block min-h-7 w-full cursor-pointer wrap-anywhere text-start font-mono text-xs hover:text-workbench-focus focus-visible:text-workbench-focus"
                onClick={() => onPick(entry.path)}
              >
                {entry.path}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-workbench-secondary">
          {search.error ?? (search.isPending ? gt`Searching…` : gt`No supported files match.`)}
        </p>
      )}
    </div>
  );
}

export default function Diagrams({
  environmentId,
  cwd,
}: {
  environmentId: EnvironmentId;
  cwd: string | null;
}) {
  const gt = useGT();
  const [source, setSource] = useState<{ kind: "packages" | "file"; path: string | null } | null>(
    null,
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  if (cwd === null) {
    return (
      <p className="text-sm text-workbench-secondary">{gt`This thread has no workspace folder to draw from.`}</p>
    );
  }
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center gap-1">
        <Button
          size="xs"
          variant="outline"
          aria-expanded={pickerOpen}
          onClick={() => setPickerOpen(!pickerOpen)}
        >
          {pickerOpen ? gt`Close file search` : gt`Choose file`}
        </Button>
        <Button
          size="xs"
          variant="ghost"
          aria-pressed={source?.kind === "packages" && source.path === null}
          onClick={() => {
            setSource({ kind: "packages", path: null });
            setPickerOpen(false);
          }}
        >
          {gt`Workspace packages`}
        </Button>
        {source !== null && (
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              setSource(null);
              setPickerOpen(false);
            }}
          >{gt`Use automatic source`}</Button>
        )}
      </div>
      {pickerOpen && (
        <SourcePicker
          environmentId={environmentId}
          cwd={cwd}
          onPick={(path) => {
            setSource({ kind: diagramKindOf(path) === "architecture" ? "packages" : "file", path });
            setPickerOpen(false);
          }}
        />
      )}
      {source === null ? (
        <AutomaticDiagram environmentId={environmentId} cwd={cwd} />
      ) : source.kind === "file" && source.path !== null ? (
        <FileDiagram key={source.path} environmentId={environmentId} cwd={cwd} path={source.path} />
      ) : (
        <PackageDiagram
          key={source.path}
          environmentId={environmentId}
          cwd={cwd}
          path={source.path}
        />
      )}
    </div>
  );
}
