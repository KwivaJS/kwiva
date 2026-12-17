// Route tree construction — pure descriptor -> tree conversion.

import { compareRank, compileRoute, isConflict } from "./match";
import type {
  CompiledSegment,
  RouteIndex,
  RouteNode,
  RouteTree,
} from "./types";

/** True when a layout's segments cover the head of a node's segments. */
function layoutCovers(layout: RouteNode, node: RouteNode): boolean {
  if (layout.segments.length > node.segments.length) return false;
  return layout.segments.every((segment, index) => {
    const target = node.segments[index] as CompiledSegment;
    if (segment.kind === "static") {
      // A static layout segment only covers the same static URL segment: a
      // layout at /posts/recent must not wrap /posts/:id.
      return target.kind === "static" && segment.value === target.value;
    }
    // A dynamic/optional layout segment captures any concrete segment; a
    // splat layout segment covers everything from there on.
    return segment.kind === "splat" || target.kind !== "splat";
  });
}

/** Nearest layout covering `node` (deepest wins; id breaks ties). */
function nearestLayout(
  node: RouteNode,
  nodes: readonly RouteNode[]
): RouteNode | undefined {
  let best: RouteNode | undefined;
  for (const candidate of nodes) {
    if (candidate.kind !== "layout" || candidate.id === node.id) continue;
    if (!layoutCovers(candidate, node)) continue;
    if (
      best === undefined ||
      candidate.segments.length > best.segments.length ||
      (candidate.segments.length === best.segments.length &&
        candidate.id.localeCompare(best.id) < 0)
    ) {
      best = candidate;
    }
  }
  return best;
}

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

  // Descriptors that omit `parentId` get the nearest covering layout as
  // their tree parent; an explicit `parentId` (including null) is honored.
  descriptors.forEach((descriptor, index) => {
    if (descriptor.parentId !== undefined) return;
    const node = nodes[index];
    if (node === undefined) return;
    Object.assign(node, { parentId: nearestLayout(node, nodes)?.id ?? null });
  });

  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    if (node === undefined) continue;
    for (let other = index + 1; other < nodes.length; other += 1) {
      const candidate = nodes[other];
      if (candidate === undefined) continue;
      if (isConflict(node, candidate)) {
        throw new Error(
          `duplicate route "${node.path}" (${node.source}) conflicts with "${candidate.path}" (${candidate.source})`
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
    index: buildIndex(nodes),
  };
}

/** First-segment index over the already rank-sorted page nodes. */
function buildIndex(nodes: readonly RouteNode[]): RouteIndex {
  const groups: Record<string, number[]> = {};
  const dynamic: number[] = [];
  nodes.forEach((node, position) => {
    if (node.kind !== "page") return;
    const first = node.segments[0];
    if (first !== undefined && first.kind === "static") {
      (groups[first.value] ??= []).push(position);
    } else {
      dynamic.push(position);
    }
  });
  return { static: groups, dynamic };
}

/** Find a node by id (used by renderer/cache keys). */
export function routeById(tree: RouteTree, id: string): RouteNode | undefined {
  return tree.nodes.find((node) => node.id === id);
}
