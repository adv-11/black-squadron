import { lazy, Suspense } from "react";
import type { ScopedThreadRef } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { useLocalStorage } from "../../hooks/useLocalStorage";
const FocusHint = lazy(() => import("./FocusHint"));
export function FocusSlot(props: {
  threadRef: ScopedThreadRef;
  runId: string;
  simulated: boolean;
}) {
  const [enabled] = useLocalStorage("black-squadron:focus:v1", false, Schema.Boolean);
  return enabled ? (
    <Suspense fallback={null}>
      <FocusHint {...props} />
    </Suspense>
  ) : null;
}
