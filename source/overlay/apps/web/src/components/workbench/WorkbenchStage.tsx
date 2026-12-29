import { useGT, useMessages } from "gt-react";
import { useEffect, useRef, useState } from "react";
import { Quaternion } from "three/src/math/Quaternion.js";
import { Vector3 } from "three/src/math/Vector3.js";
import { cn } from "~/lib/utils";
import { partKindLabel } from "./mapData";

import { threadRelationshipStatusLabel } from "../chat/ThreadRelationshipIcon";
import type { MapPart } from "./mapData";
import { isFailed, type ActivityGroup, type Branch } from "./mapView";

const up = new Vector3(0, 1, 0);
const across = new Vector3(1, 0, 0);
const home = { yaw: 0.46, pitch: 0.82 };
const idleReturnMs = 9000;
type Vertex = [number, number, number];

function Module({
  angle,
  kind,
  current,
  exploded,
}: {
  angle: typeof home;
  kind: MapPart["kind"];
  current: boolean;
  exploded: boolean;
}) {
  const flagship = kind === "Run";
  const fighter = kind === "Agent";
  const rotation = new Quaternion()
    .setFromAxisAngle(across, angle.pitch - (flagship ? 0.27 : fighter ? 0.78 : 0))
    .multiply(
      new Quaternion().setFromAxisAngle(up, angle.yaw + (flagship ? 0.53 : fighter ? -0.28 : 0)),
    );
  const project = ([x, y, z]: Vertex) => new Vector3(x, y, z).applyQuaternion(rotation);
  const poly = (vertices: Vertex[], face = false) => {
    const points = vertices.map(project);
    return {
      points: points.map((p) => p.x + "," + p.y).join(" "),
      depth: points.reduce((sum, p) => sum + p.z, 0) / points.length,
      face,
    };
  };
  const solid = (outline: [number, number][], y: number, height: number) => {
    const deck = outline.map<Vertex>(([x, z]) => [x, y, z]);
    const base = outline.map<Vertex>(([x, z]) => [x, y + height, z]);
    return [
      poly(deck, true),
      ...deck.map((v, i) => {
        const j = (i + 1) % deck.length;
        return poly([v, deck[j]!, base[j]!, base[i]!]);
      }),
    ];
  };
  const offset = exploded ? 8 : 0;
  const box = (x: number, z: number, width: number, length: number, y: number, height: number) =>
    solid(
      [
        [x - width, z - length],
        [x + width, z - length],
        [x + width, z + length],
        [x - width, z + length],
      ],
      y,
      height,
    );
  const wing = (side: number) => {
    const panel = (x: number, y: number, z: number): Vertex => [side * (x + offset), y, z];
    const rib = (x: number, y: number) => [panel(x, y, -13), panel(x, y, 16)] as const;
    const edge = [rib(15, -23), rib(28, -10), rib(28, 10), rib(15, 23)];
    return [
      ...box(side * 17, 0, 9, 4, -4, 8),
      ...edge.slice(1).map(([a, b], i) => poly([edge[i]![0], edge[i]![1], b, a], true)),
      ...[-1, 1].map((direction) =>
        poly([
          panel(15, direction * 23, -13),
          panel(28, direction * 10, -13),
          panel(24, direction * 9, -13),
          panel(13, direction * 19, -13),
        ]),
      ),
      poly([panel(28, 10, -13), panel(28, -10, -13), panel(24, -9, -13), panel(24, 9, -13)]),
    ];
  };
  const ring = (r: number, z: number) =>
    Array.from({ length: 8 }, (_, i): Vertex => {
      const a = ((i + 0.5) * Math.PI) / 4;
      return [r * Math.cos(a), r * Math.sin(a), z];
    });
  const cockpit = ring(10, -11);
  const hull = ring(14, 0);
  const tower = -15 - offset;
  function line(a: Vertex, b: Vertex) {
    const start = project(a),
      end = project(b);
    return { x1: start.x, y1: start.y, x2: end.x, y2: end.y };
  }
  const surfaces = flagship
    ? [
        ...solid(
          [
            [0, -49],
            [-26, 32],
            [-19, 32],
            [-16, 27],
            [16, 27],
            [19, 32],
            [26, 32],
          ],
          3,
          5,
        ),
        ...[-1, 1].map((side) =>
          poly(
            [
              [0, 3, -49],
              [side * 26, 3, 32],
              [0, -6, 26],
            ],
            true,
          ),
        ),
        ...solid(
          [
            [0, -27],
            [-12, 23],
            [12, 23],
          ],
          -6 - offset / 2,
          5,
        ),
        ...box(0, 13, 9, 10, -10 - offset / 2, 4),
        ...box(0, 17, 4, 5, tower, 6),
        ...box(0, 17, 13, 4, tower - 4, 4),
        ...[-1, 1].flatMap((side) => box(side * 9, 17, 1.7, 2, tower - 7, 3)),
      ]
    : fighter
      ? [
          ...wing(-1),
          ...wing(1),
          ...hull.map((v, i) => {
            const j = (i + 1) % 8;
            return poly([v, hull[j]!, cockpit[j]!, cockpit[i]!], true);
          }),
          poly(cockpit),
          poly(ring(5, -12), true),
        ]
      : [
          ...solid(
            [
              [-23, -12],
              [-18, -17],
              [18, -17],
              [23, -12],
              [23, 12],
              [18, 17],
              [-18, 17],
              [-23, 12],
            ],
            5 + offset,
            4,
          ),
          ...solid(
            [
              [-19, -13],
              [19, -13],
              [19, 13],
              [-19, 13],
            ],
            -2,
            5,
          ),
          ...solid(
            [
              [-15, -10],
              [15, -10],
              [15, 10],
              [-15, 10],
            ],
            -7 - offset,
            3,
          ),
        ];
  const anchor = project([0, -7 - offset, 0]);
  return (
    <svg
      aria-hidden="true"
      viewBox={flagship ? "-59 -40 118 80" : "-49 -35 98 70"}
      className="h-full w-full overflow-visible"
      fill="none"
      stroke="currentColor"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {current && (
        <path
          className="stroke-workbench-beam"
          strokeWidth="1.6"
          d={
            flagship
              ? "M-46 -34H-56V-24 M46 -34H56V-24 M-46 34H-56V24 M46 34H56V24"
              : "M-34 -29H-43V-20 M34 -29H43V-20 M-34 29H-43V20 M34 29H43V20"
          }
        />
      )}
      {surfaces
        .map((surface, id) => ({ ...surface, id }))
        .toSorted((a, b) => b.depth - a.depth)
        .map((surface) => (
          <polygon
            key={surface.id}
            points={surface.points}
            className={
              surface.face
                ? current
                  ? "fill-workbench-selected"
                  : "fill-workbench-hover"
                : "fill-workbench-paper"
            }
            strokeWidth={surface.face ? 1.1 : 0.75}
          />
        ))}
      {fighter ? (
        ring(5, -12).map((v, i) => {
          const a = project(v),
            b = project(cockpit[i]!);
          return (
            <line key={v[0] + "," + v[1]} x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={0.75} />
          );
        })
      ) : flagship ? (
        <g>
          <line
            {...line([-10, tower - 2, 12], [10, tower - 2, 12])}
            className="stroke-workbench-beam"
            strokeWidth={1.6}
          />
          {[-1, 1].map((side) => {
            const dome = project([side * 9, tower - 7, 17]);
            return (
              <circle
                key={side}
                cx={dome.x}
                cy={dome.y}
                r="2.15"
                className="fill-workbench-paper"
                strokeWidth={0.9}
              />
            );
          })}
          <line
            {...line([0, 5.5, -49], [26, 5.5, 32])}
            strokeWidth={0.65}
            strokeDasharray="5 2 1 2"
          />
          {[-0.5, 0, 0.5].map((t) => (
            <line
              key={t}
              {...line([6 + t * 3, -2, 1 + t * 9], [14 + t * 3, 1, 8 + t * 9])}
              strokeWidth={0.7}
              opacity={0.75}
            />
          ))}
        </g>
      ) : (
        <g transform={`translate(${anchor.x} ${anchor.y}) scale(1.65)`}>
          <KindGlyph kind={kind} />
        </g>
      )}
    </svg>
  );
}

function KindGlyph({ kind }: { kind: string }) {
  if (kind === "Test") return <path d="M-1.5 -3.5h3 M-1 -3v2L-3 3h6L1 -1v-2 M-2 1h4" />;
  if (kind === "Tool") return <path d="m-4 -2 2.5 2 -2.5 2 M0 2 h3" />;
  if (kind === "Run") return <path d="m-2 -3 5 3 -5 3 z" />;
  if (kind === "File" || kind === "Plan") return <path d="M-2.5 -3.5h3l2 2v5h-5z M.5 -3.5v2h2" />;
  return <path d="M-3 -2h6 M-3 0h6 M-3 2h4" />;
}

export function WorkbenchStage({
  groups,
  tree,
  exploded,
  narrow,
  selected,
  playing,
  active,
  reduced,
  onSelect,
}: {
  groups: readonly ActivityGroup[];
  tree: Branch | null;
  exploded: boolean;
  narrow: boolean;
  selected: MapPart;
  playing: boolean;
  active: boolean;
  reduced: boolean;
  onSelect: (id: string) => void;
}) {
  const gt = useGT();
  const translate = useMessages();
  const drag = useRef<{ x: number; y: number; id: number; moved: boolean } | null>(null);
  const camera = useRef({ ...home });
  const [angle, setAngle] = useState(home);
  const [manualUntil, setManualUntil] = useState(0);
  const index = groups.findIndex((group) => group.records.includes(selected));
  const moved = useRef(false);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tweens the camera back on requestAnimationFrame after the user's idle window
  useEffect(() => {
    if (!active || reduced || !Number.isFinite(manualUntil)) return;
    let frame = 0;
    const start = performance.now();
    const from = camera.current;
    const target = {
      ...home,
      yaw: home.yaw + (playing && index >= 0 ? 0.18 * Math.sin(index) : 0),
    };
    const delay = Math.max(0, manualUntil - start);
    const tick = (now: number) => {
      const fraction = Math.min(1, (now - start - delay) / 850);
      const eased = 1 - (1 - Math.max(0, fraction)) ** 3;
      camera.current = {
        yaw: from.yaw + (target.yaw - from.yaw) * eased,
        pitch: from.pitch + (target.pitch - from.pitch) * eased,
      };
      setAngle(camera.current);
      if (fraction < 1) frame = requestAnimationFrame(tick);
    };
    const timer = window.setTimeout(() => {
      if (from.yaw !== target.yaw || from.pitch !== target.pitch) {
        frame = requestAnimationFrame(tick);
      }
    }, delay);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [index, playing, active, reduced, manualUntil]);

  const orbit = (dx: number, dy: number) => {
    camera.current = {
      yaw: camera.current.yaw + dx,
      pitch: Math.max(0.28, Math.min(1.1, camera.current.pitch + dy)),
    };
    setAngle(camera.current);
  };
  const release = () => {
    drag.current = null;
    setManualUntil(performance.now() + idleReturnMs);
  };

  const columns = groups.length <= 2 ? groups.length : narrow || groups.length === 4 ? 2 : 3;
  const oneRow = groups.length <= columns;
  function renderPart(group: ActivityGroup) {
    const current = group.records.includes(selected);
    const part = current ? selected : group.latest;
    const running = part.status === "running" || part.status === "waiting";
    const status = threadRelationshipStatusLabel(part.status, translate);
    const failedCount = group.records.filter(isFailed).length;
    const kind = partKindLabel(part.kind, translate);
    return (
      <button
        type="button"
        data-part={part.id}
        key={group.key}
        aria-pressed={current}
        onClick={(e) => {
          if (!e.detail || !moved.current) onSelect(part.id);
        }}
        className={cn(
          "flex min-w-0 cursor-pointer flex-col items-center justify-center rounded-md px-1 py-1 hover:bg-workbench-hover focus-visible:outline-2 focus-visible:outline-workbench-focus active:cursor-grabbing",
          tree && "mx-auto w-full max-w-64",
          current || running
            ? "text-workbench-focus"
            : isFailed(part)
              ? "text-workbench-failure"
              : "text-workbench-ink",
        )}
      >
        <span
          className={cn(
            "block w-full",
            tree
              ? part.kind === "Run"
                ? "h-[4.5rem] @2xl/workbench:h-[5.75rem]"
                : "h-14 @2xl/workbench:h-[4.25rem]"
              : oneRow
                ? "h-[clamp(4rem,10dvh,6rem)] @2xl/workbench:h-[clamp(5rem,15dvh,9rem)]"
                : "h-[clamp(3.5rem,8dvh,5rem)]",
          )}
        >
          <Module angle={angle} kind={part.kind} current={current} exploded={exploded} />
        </span>
        {part.kind === "Run" ? (
          <span className="text-sm font-medium">
            {part.label}{" "}
            <span className="text-xs font-normal text-workbench-secondary">· {status}</span>
          </span>
        ) : (
          <>
            <span className="line-clamp-2 max-w-full text-sm leading-tight font-medium wrap-anywhere">
              {group.records.length > 1
                ? (group.latest.groupLabel ?? group.latest.label)
                : part.label}
            </span>
            <span className="mt-0.5 text-xs leading-snug text-workbench-secondary">
              {kind} ·
              {group.records.length > 1 && (
                <span className="font-mono">×{group.records.length} · </span>
              )}{" "}
              {status}
              {group.records.length > 1 && failedCount > 0 && (
                <span className="text-workbench-failure">
                  {" "}
                  · {threadRelationshipStatusLabel("failed", translate)} {failedCount}
                </span>
              )}
            </span>
          </>
        )}
      </button>
    );
  }
  function renderBranch(branch: Branch): React.ReactNode {
    return (
      <>
        {renderPart(branch.group)}
        {branch.children.length > 0 && (
          <ul className="relative flex pt-3 before:absolute before:start-1/2 before:top-0 before:h-3 before:border-s before:border-workbench-secondary/60">
            {branch.children.map((child, i) => (
              <li
                className="relative min-w-0 basis-0 pt-3"
                key={child.group.key}
                style={{ flexGrow: child.width }}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute top-0 border-t border-workbench-secondary/60",
                    i === 0 ? "start-1/2" : "start-0",
                    i === branch.children.length - 1 ? "end-1/2" : "end-0",
                  )}
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute start-1/2 top-0 h-3 border-s",
                    child.highlighted ? "border-workbench-focus" : "border-workbench-secondary/60",
                  )}
                />
                {renderBranch(child)}
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }
  return (
    <div
      className={cn(
        !tree && "grid",
        "cursor-grab touch-pan-y touch-pinch-zoom select-none items-stretch gap-x-2 py-1 text-workbench-ink focus-visible:outline-2 focus-visible:outline-workbench-focus active:cursor-grabbing",
      )}
      style={tree ? undefined : { gridTemplateColumns: `repeat(${columns},minmax(0,1fr))` }}
      role="group"
      aria-label={gt`Three-dimensional run map. Drag or use arrow keys to rotate.`}
      tabIndex={0}
      onPointerDown={(e) => {
        if (drag.current || e.button !== 0) return;
        moved.current = false;
        drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false };
        (e.target instanceof Element
          ? (e.target.closest("button") ?? e.currentTarget)
          : e.currentTarget
        ).setPointerCapture(e.pointerId);
        setManualUntil(Infinity);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || e.pointerId !== d.id) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (
          !d.moved &&
          (Math.hypot(dx, dy) < 4 || (e.pointerType === "touch" && Math.abs(dy) > Math.abs(dx)))
        )
          return;
        d.moved = true;
        moved.current = true;
        d.x = e.clientX;
        d.y = e.clientY;
        orbit(dx * 0.008, dy * 0.008);
      }}
      onPointerUp={(e) => {
        if (drag.current?.id !== e.pointerId) return;
        release();
      }}
      onLostPointerCapture={() => {
        if (drag.current) release();
      }}
      onPointerCancel={release}
      onKeyDown={(e) => {
        const step = 0.12;
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home"].includes(e.key)) return;
        e.preventDefault();
        if (e.key === "Home") {
          camera.current = home;
          setAngle(home);
        } else {
          orbit(
            e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0,
            e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0,
          );
        }
        setManualUntil(performance.now() + idleReturnMs);
      }}
    >
      {tree ? renderBranch(tree) : groups.map(renderPart)}
    </div>
  );
}
