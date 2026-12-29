import type { MapPart } from "./mapData";

export const activityKinds = ["Agent", "Tool", "File", "Test", "Plan", "Result"] as const;
export type ActivityKind = (typeof activityKinds)[number];

export type ActivityGroup = {
  key: string;
  latest: MapPart;
  records: MapPart[];
};

export function groupActivity(parts: readonly MapPart[], exploded = false): ActivityGroup[] {
  const groups = new Map<string, ActivityGroup>();
  for (const part of parts) {
    const key =
      !exploded && part.groupKey && (part.kind === "Tool" || part.kind === "Test")
        ? JSON.stringify([part.parent, part.kind, part.groupKey])
        : part.id;
    const group = groups.get(key);
    if (group) {
      group.records.push(part);
      if (part.time >= group.latest.time) group.latest = part;
    } else groups.set(key, { key, latest: part, records: [part] });
  }
  return [...groups.values()];
}

export function toggleKind(
  active: readonly ActivityKind[],
  kind: ActivityKind,
  combine: boolean,
): ActivityKind[] {
  if (!combine) return [kind];
  return active.includes(kind) ? active.filter((k) => k !== kind) : [...active, kind];
}

export function isFailed(part: MapPart) {
  return part.status === "failed" || part.status === "error";
}

export type Branch = {
  group: ActivityGroup;
  children: Branch[];
  width: number;
  highlighted: boolean;
};

// Include the parent chain even when a page starts in the middle of a delegation.
export function activityTree(
  parts: readonly MapPart[],
  page: readonly ActivityGroup[],
  selected: string,
) {
  const parents = new Map(
    parts.filter((p) => p.kind === "Agent" || p.kind === "Run").map((p) => [p.id, p]),
  );
  const root = parts.find((p) => p.kind === "Run");
  if (!root) return null;
  const nodes = new Map(page.map((group) => [group.latest.id, group]));
  for (const group of page) {
    let parent = parents.get(group.latest.parent ?? "");
    while (parent && parent !== root && !nodes.has(parent.id)) {
      nodes.set(parent.id, { key: parent.id, latest: parent, records: [parent] });
      parent = parents.get(parent.parent ?? "");
    }
  }
  const children = new Map<string, ActivityGroup[]>();
  for (const group of nodes.values()) {
    const owner = group.latest.parent ?? root.id;
    const siblings = children.get(owner);
    if (siblings) siblings.push(group);
    else children.set(owner, [group]);
  }
  function branch(group: ActivityGroup): Branch {
    const nested = (children.get(group.latest.id) ?? []).map(branch);
    return {
      group,
      children: nested,
      width: nested.reduce((sum, node) => sum + node.width, 0) || 1,
      highlighted:
        group.records.some((record) => record.id === selected) ||
        nested.some((node) => node.highlighted),
    };
  }
  return branch({ key: root.id, latest: root, records: [root] });
}
