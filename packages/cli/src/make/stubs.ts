// Stub customization (`stub:publish` / `stub:list`, ADR-0133 generator parity).

import { bunExists, bunJoinPath, bunWriteText } from "@kwivajs/core/bun-native";

import { MAKE_KINDS, type MakeKind } from "./registry";
import { STUB_SOURCES } from "./stub-sources";

const PLACEHOLDER = (kind: MakeKind): string =>
  `// kwiva ${kind} stub — {{className}} in {{fileBase}}\n${STUB_SOURCES[kind]}`;

function stubPath(root: string, kind: MakeKind): string {
  return bunJoinPath(root, "stubs", `${kind}.stub`);
}

export interface PublishStubsOptions {
  readonly force?: boolean;
  readonly dryRun?: boolean;
}

/** Publish the built-in stubs into the app so they can be edited. */
export async function publishStubs(
  root: string,
  only?: MakeKind,
  options: PublishStubsOptions = {}
): Promise<string[]> {
  const kinds = only === undefined ? MAKE_KINDS : [only];
  const written: string[] = [];
  for (const kind of kinds) {
    const path = stubPath(root, kind);
    if (!(await bunExists(path)) || options.force === true) {
      if (options.dryRun !== true) await bunWriteText(path, PLACEHOLDER(kind));
    }
    written.push(`stubs/${kind}.stub`);
  }
  return written;
}

/** Report which app overrides exist against the built-in set. */
export async function listStubs(
  root: string
): Promise<{ available: string[]; installed: string[] }> {
  const installed: string[] = [];
  for (const kind of MAKE_KINDS) {
    if (await bunExists(stubPath(root, kind))) installed.push(kind);
  }
  return { available: [...MAKE_KINDS], installed };
}
