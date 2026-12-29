import type { EnvironmentId, ProjectEntry } from "@t3tools/contracts";
import { AsyncResult, Atom } from "effect/reactivity";
import { projectEnvironment } from "../../state/projects";

// Every read goes through the owning server's authorized file RPC; nothing here touches disk.
export function readFileAtom(environmentId: EnvironmentId, cwd: string, relativePath: string) {
  return projectEnvironment.readFile({ environmentId, input: { cwd, relativePath } });
}

export function listDirectoryAtom(
  environmentId: EnvironmentId,
  cwd: string,
  directoryPath: string,
) {
  return projectEnvironment.listEntries({
    environmentId,
    input: { cwd, ...(directoryPath ? { directoryPath } : {}) },
  });
}

type Target = { environmentId: EnvironmentId; cwd: string; paths: readonly string[] };

export type LoadedFile = { path: string; contents: string; truncated: boolean };

/** The files that have loaded so far, in the order asked for. */
export const filesAtom = Atom.family((key: string) => {
  const { environmentId, cwd, paths } = JSON.parse(key) as Target;
  return Atom.make((get) =>
    paths.flatMap((path): LoadedFile[] => {
      const result = get(readFileAtom(environmentId, cwd, path));
      return AsyncResult.isSuccess(result)
        ? [{ path, contents: result.value.contents, truncated: result.value.truncated }]
        : [];
    }),
  );
});

/** Entries of each directory, keyed by directory. */
export const listingsAtom = Atom.family((key: string) => {
  const { environmentId, cwd, paths } = JSON.parse(key) as Target;
  return Atom.make((get) => {
    const listings = new Map<string, readonly ProjectEntry[]>();
    for (const directory of paths) {
      const result = get(listDirectoryAtom(environmentId, cwd, directory));
      if (AsyncResult.isSuccess(result)) listings.set(directory, result.value.entries);
    }
    return listings;
  });
});

export const targetKey = (environmentId: EnvironmentId, cwd: string, paths: readonly string[]) =>
  JSON.stringify({ environmentId, cwd, paths });

export const directoryOf = (path: string) => {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? "" : path.slice(0, slash);
};
