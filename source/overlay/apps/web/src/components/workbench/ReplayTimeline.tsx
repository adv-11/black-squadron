import { useGT } from "gt-react";
import { ChevronLeftIcon, ChevronRightIcon, PauseIcon, PlayIcon } from "lucide-react";
import { useRef } from "react";
import { Button } from "../ui/button";
import type { MapPart } from "./mapData";

export function ReplayTimeline({
  steps,
  index,
  selected,
  playing,
  onSeek,
  onTogglePlayback,
}: {
  steps: readonly MapPart[];
  index: number;
  selected: MapPart;
  playing: boolean;
  onSeek: (index: number) => void;
  onTogglePlayback: (() => void) | undefined;
}) {
  const gt = useGT();
  const slider = useRef<HTMLInputElement>(null);
  const lastIndex = steps.length - 1;
  const start = Math.max(0, Math.min(index - 1, steps.length - 3));
  const nearby = steps.slice(start, start + 3);
  const position = gt`Step ${{ step: index + 1 }} of ${{ total: steps.length }}`;
  const readout = gt`${{ position }} · ${{ label: selected.label }}`;

  return (
    <div className="space-y-2 pt-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs text-workbench-secondary">
        <span>{gt`Read-only replay`}</span>
        <span className="tabular-nums">{position}</span>
        <span className="sr-only" aria-live={playing ? "off" : "polite"}>
          {readout}
        </span>
      </div>
      <div role="group" aria-label={gt`Recorded steps`} className="grid grid-cols-3 gap-1">
        {nearby.map((step, offset) => (
          <Button
            key={step.id}
            variant={start + offset === index ? "outline" : "ghost"}
            size="sm"
            className="min-w-0"
            aria-current={start + offset === index ? "step" : undefined}
            title={step.label}
            onClick={() => onSeek(start + offset)}
            onKeyDown={(event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
              event.preventDefault();
              const direction = event.key === "ArrowRight" ? 1 : -1;
              onSeek(Math.min(lastIndex, Math.max(0, start + offset + direction)));
              slider.current?.focus({ preventScroll: true });
            }}
          >
            <span className="font-mono tabular-nums">{start + offset + 1}</span>
            <span className="truncate">{step.label}</span>
          </Button>
        ))}
      </div>
      {lastIndex > 0 && (
        <div className="flex min-w-0 items-center gap-2">
          {onTogglePlayback && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={playing ? gt`Pause replay` : gt`Play replay`}
              onClick={onTogglePlayback}
            >
              {playing ? <PauseIcon aria-hidden="true" /> : <PlayIcon aria-hidden="true" />}
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            aria-label={gt`Previous step`}
            disabled={index === 0}
            onClick={() => onSeek(index - 1)}
          >
            <ChevronLeftIcon aria-hidden="true" className="rtl:rotate-180" />
          </Button>
          <input
            ref={slider}
            type="range"
            min={0}
            max={lastIndex}
            value={index}
            aria-label={gt`Replay position`}
            aria-valuetext={readout}
            className="h-8 min-w-0 flex-1 cursor-pointer accent-workbench-focus focus-visible:outline-2 focus-visible:outline-workbench-focus"
            onChange={(event) => onSeek(event.currentTarget.valueAsNumber)}
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label={gt`Next step`}
            disabled={index === lastIndex}
            onClick={() => onSeek(index + 1)}
          >
            <ChevronRightIcon aria-hidden="true" className="rtl:rotate-180" />
          </Button>
        </div>
      )}
    </div>
  );
}
