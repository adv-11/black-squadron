import {
  turnItemDetailRevision,
  turnItemNeedsDetailFetch,
  turnItemOutputText,
} from "@t3tools/client-runtime/work-log/item-detail";
import type { EnvironmentId } from "@t3tools/contracts";
import { T } from "gt-react";
import { useTurnItemDetail } from "../../state/queries";
import type { MapPart } from "./mapData";

export function RecordedDetail({
  part,
  environmentId,
  inspect,
}: {
  part: Pick<MapPart, "source" | "detail">;
  environmentId: EnvironmentId;
  inspect: boolean;
}) {
  const source = part.source;
  const needsBody = source && turnItemNeedsDetailFetch(source.item);
  const detail = useTurnItemDetail(
    inspect && needsBody
      ? {
          environmentId,
          threadId: source.sourceThreadId,
          itemId: source.sourceItemId,
          revision: turnItemDetailRevision(source.item),
        }
      : null,
  );
  const item = detail.data?.item;
  let text = part.detail;
  if (item?.type === "file_change") text = item.diffStr || text;
  else if (item?.type === "command_execution")
    text = [item.input, item.output].filter(Boolean).join("\n");
  else if (item) text = turnItemOutputText(item) || text;
  return (
    <>
      <pre className="max-h-[28vh] overflow-auto whitespace-pre-wrap wrap-anywhere font-mono text-xs leading-relaxed max-md:max-h-[16vh]">
        {text || <T>No additional detail in the loaded record.</T>}
      </pre>
      {inspect && needsBody && detail.isPending && (
        <small role="status">
          <T>Loading full record…</T>
        </small>
      )}
      {inspect && needsBody && detail.error && (
        <small role="status">
          <T>Full record unavailable.</T>
        </small>
      )}
    </>
  );
}
