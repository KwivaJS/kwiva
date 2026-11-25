// Route tree construction — pure descriptor -> tree conversion.

import { compareRank, compileRoute, isConflict } from "./match";
import type { RouteNode, RouteTree } from "./types";

/** Descriptor accepted by `buildTree` (codegen emits this shape). */
export interface RouteDescriptor {
  readonly id: string;
  readonly kind: RouteNode["kind"];
  readonly path: string;
  readonly mode: RouteNode["mode"];
  readonly parentId?: string | null;
  readonly source: string;
}

/** Build a sorted, validated tree from generated descriptors. */
export function buildTree(descriptors: readonly RouteDescriptor[]): RouteTree {
  const nodes: RouteNode[] = descriptors.map((descriptor) => {
    const compiled = compileRoute(descriptor.path);
    return {
      id: descriptor.id,
      kind: descriptor.kind,
      path: descriptor.path,
      segments: compiled.segments,
      rank: compiled.rank,
      params: compiled.params,
      mode: descriptor.mode,
      parentId: descriptor.parentId ?? null,
      children: [],
      source: descriptor.source,
    };
  });

  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    if (node === undefined) continue;
    for (let other = index + 1; other < nodes.length; other += 1) {
      const candidate = nodes[other];
      if (candidate === undefined) continue;
      if (isConflict(node, candidate)) {
        throw new Error(
          `duplicate route "${node.path}" (${node.source} vs ${candidate.source})`
        );
      }
    }
  }

  const children = new Map<string, string[]>(
    nodes.map((node) => [node.id, []])
  );
  for (const node of nodes) {
    if (node.parentId === null) continue;
    children.get(node.parentId)?.push(node.id);
  }
  for (const node of nodes) {
    const list = children.get(node.id);
    if (list !== undefined && list.length > 0) {
      Object.assign(node, { children: list });
    }
  }

  // Layouts are prefix nodes; pages are ranked. Splats naturally fall last.
  nodes.sort((a, b) => {
    if (a.kind !== b.kind) {
      if (a.kind === "page") return -1;
      if (b.kind === "page") return 1;
    }
    return compareRank(a.rank, b.rank);
  });

  return {
    nodes,
    pageIds: nodes
      .filter((node) => node.kind === "page")
      .map((node) => node.id),
  };
}

/** Find a node by id (used by renderer/cache keys). */
export function routeById(tree: RouteTree, id: string): RouteNode | undefined {
  return tree.nodes.find((node) => node.id === id);
}
