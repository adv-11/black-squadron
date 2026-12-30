import { projectKey, threadKey } from "@t3tools/client-runtime/state/entities";
import {
  threadFollowsConnection,
  threadRuntimeIsActive,
} from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";
import { ArrowUpRightIcon } from "lucide-react";
import { useState } from "react";
import { useNowMinute } from "../../hooks/useNowMinute";
import { useHiddenThreadKeys, useProjects, useThreadShells } from "../../state/entities";
import { useEnvironments } from "../../state/environments";
import { buildThreadRouteParams } from "../../threadRoutes";
import { threadRelationshipStatusLabel } from "../chat/ThreadRelationshipIcon";
import { Button } from "../ui/button";
import { Input } from "../ui/input";

const clock = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
const pageSize = 12;

export default function Inbox({
  threadRef,
  close,
}: {
  threadRef: ScopedThreadRef;
  close: () => void;
}) {
  const gt = useGT();
  const translate = useMessages();
  const navigate = useNavigate();
  const projects = useProjects();
  const threads = useThreadShells();
  const hidden = useHiddenThreadKeys();
  const { environments } = useEnvironments();
  const now = useNowMinute();
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<"recent" | "attention" | "project">("recent");
  const [limit, setLimit] = useState(pageSize);
  const hosts = new Map(environments.map((e) => [e.environmentId, e]));
  const projectNames = new Map(
    projects.map((p) => [projectKey({ projectId: p.id, environmentId: p.environmentId }), p.title]),
  );
  const activeProject = threads.find(
    (t) => t.environmentId === threadRef.environmentId && t.id === threadRef.threadId,
  )?.projectId;
  const search = query.trim().toLocaleLowerCase();
  const rows = threads
    .flatMap((thread) => {
      if (
        thread.deletedAt ||
        thread.archivedAt ||
        (thread.snoozedUntil && thread.snoozedUntil > `${now}:00.000Z`)
      )
        return [];
      const ref = { environmentId: thread.environmentId, threadId: thread.id };
      const key = threadKey(ref);
      if (hidden.has(key)) return [];
      const host = hosts.get(thread.environmentId);
      if (!host) return [];
      const project = projectNames.get(projectKey(thread)) ?? gt`Project`;
      const disconnected = host.connection.phase !== "connected";
      const attention =
        !disconnected &&
        (thread.hasPendingApprovals ||
          thread.hasPendingUserInput ||
          !!thread.pendingSubagentRequest ||
          !!thread.pendingGuestMessageCount);
      const active = !disconnected && (threadFollowsConnection(thread) || thread.remoteWorking);
      const rank = attention ? 0 : active ? 1 : 2;
      const here =
        thread.projectId === activeProject && thread.environmentId === threadRef.environmentId;
      if ((scope === "attention" && !attention) || (scope === "project" && !here)) return [];
      if (
        search &&
        ![thread.title, project, host.label, thread.branch].some((s) =>
          s?.toLocaleLowerCase().includes(search),
        )
      )
        return [];
      return [{ key, ref, thread, project, host, rank, disconnected, attention }];
    })
    .sort((a, b) => a.rank - b.rank || b.thread.updatedAt.localeCompare(a.thread.updatedAt));
  const filters = [
    ["recent", gt`All projects`],
    ["attention", gt`Needs you`],
    ["project", gt`This project`],
  ] as const;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {filters.map(([id, title]) => (
            <Button
              size="sm"
              key={id}
              variant={scope === id ? "secondary" : "ghost"}
              aria-pressed={scope === id}
              onClick={() => {
                setScope(id);
                setLimit(pageSize);
              }}
            >
              {title}
            </Button>
          ))}
        </div>
        <div className="w-full sm:w-64">
          <Input
            aria-label={gt`Find a project or thread`}
            placeholder={gt`Find a project or thread`}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(pageSize);
            }}
          />
        </div>
      </div>
      <div className="divide-y divide-workbench-rule">
        {rows
          .slice(0, limit)
          .map(({ key, ref, thread, project, host, rank, disconnected, attention }) => {
            const current = key === threadKey(threadRef);
            const status = disconnected
              ? gt`Offline`
              : thread.hasPendingApprovals
                ? gt`Needs approval`
                : attention
                  ? gt`Needs you`
                  : rank === 1
                    ? threadRelationshipStatusLabel(
                        thread.runtime && threadRuntimeIsActive(thread.runtime)
                          ? thread.runtime.status
                          : "running",
                        translate,
                      )
                    : threadRelationshipStatusLabel(thread.latestRun?.status ?? "idle", translate);
            return (
              <button
                key={key}
                type="button"
                aria-current={current ? "page" : undefined}
                className="grid min-h-14 w-full cursor-pointer grid-cols-[1fr_auto] items-center gap-3 rounded-sm px-2 py-2 text-start hover:bg-workbench-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-workbench-focus"
                onClick={() => {
                  if (current) {
                    close();
                    return;
                  }
                  void navigate({
                    to: "/$environmentId/$threadId",
                    params: buildThreadRouteParams(ref),
                  });
                }}
              >
                <span className="min-w-0">
                  <span className="block truncate text-xs text-workbench-secondary">
                    {project}
                    {environments.length > 1 && ` · ${host.label}`}
                    {thread.branch && ` · ${thread.branch}`}
                    {thread.providerInstanceId === "devReplay" && ` · ${gt`Simulated replay`}`}
                  </span>
                  <span className="block truncate text-sm font-medium">{thread.title}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-end text-xs">
                    <span
                      className={
                        attention ? "font-semibold text-workbench-focus" : "text-workbench-ink"
                      }
                    >
                      {status}
                    </span>
                    <time
                      className="hidden text-workbench-secondary sm:block"
                      dateTime={thread.updatedAt}
                    >
                      {clock.format(new Date(thread.updatedAt))}
                    </time>
                  </span>
                  <ArrowUpRightIcon className="size-4" aria-hidden="true" />
                </span>
              </button>
            );
          })}
      </div>
      {rows.length === 0 && (
        <p role="status" className="py-3 text-sm text-workbench-secondary">
          {scope === "attention" && !search ? gt`No pending requests.` : gt`No matching threads.`}
        </p>
      )}
      {rows.length > limit && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setLimit(limit + pageSize)}
        >{gt`Show more`}</Button>
      )}
    </div>
  );
}
