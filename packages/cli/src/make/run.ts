// `kwiva make:<construct> <Name>` — CLI surface for the generators.

import { bunExists, bunJoinPath, type CommandIO } from "@kwiva/core";

import { createOutput } from "../io/output";
import { planConstruct, writeConstruct, type WriteOptions } from "./generator";
import { isMakeKind, MAKE_KINDS, type MakeKind } from "./registry";

export interface MakeOptions extends WriteOptions {
  /** Prompt for the name when it is omitted. */
  readonly ask?: (question: string) => Promise<string>;
  /** Generate a matching test file. */
  readonly test?: boolean;
  /** Generate all companion artifacts for a model. */
  readonly all?: boolean;
  readonly migration?: boolean;
  readonly factory?: boolean;
  readonly seeder?: boolean;
  readonly controller?: boolean;
  readonly policy?: boolean;
}

type MutableOptions = { -readonly [K in keyof MakeOptions]?: MakeOptions[K] };

const COMPANIONS = {
  migration: "migration",
  factory: "factory",
  seeder: "seeder",
  controller: "controller",
  policy: "policy",
} as const;

function flags(argv: ReadonlyArray<string>): {
  name?: string;
  options: MutableOptions;
} {
  const options: MutableOptions = {};
  let name: string | undefined;
  for (const arg of argv) {
    if (arg === "--force") options.force = true;
    else if (arg === "--dry-run" || arg === "--check") options.dryRun = true;
    else if (arg === "--test") options.test = true;
    else if (arg === "--all") options.all = true;
    else if (arg === "-m" || arg === "--migration") options.migration = true;
    else if (arg === "-f" || arg === "--factory") options.factory = true;
    else if (arg === "-s" || arg === "--seeder") options.seeder = true;
    else if (arg === "-c" || arg === "--controller") options.controller = true;
    else if (arg === "-p" || arg === "--policy") options.policy = true;
    else if (!arg.startsWith("-") && name === undefined) name = arg;
  }
  return { name, options };
}

function companions(kind: MakeKind, options: MakeOptions): MakeKind[] {
  if (kind !== "model") return [];
  if (options.all === true) return Object.values(COMPANIONS);
  return Object.entries(COMPANIONS)
    .filter(([key]) => options[key as keyof typeof COMPANIONS] === true)
    .map(([, value]) => value);
}

async function writeOne(
  root: string,
  kind: MakeKind,
  name: string,
  options: MakeOptions,
  io: CommandIO
): Promise<string> {
  const result = await writeConstruct(root, kind, name, options);
  if (result.created) io.success(`created ${result.relativePath}`);
  else io.info(`would create ${result.relativePath}`);
  return result.relativePath;
}

async function writeTest(
  root: string,
  name: string,
  kind: MakeKind,
  options: MakeOptions,
  io: CommandIO
): Promise<void> {
  const stem = name.split(/[\/\\]/).pop() ?? name;
  const relative = `test/${stem}.test.ts`;
  if (options.dryRun === true) {
    io.info(`would create ${relative}`);
    return;
  }
  const testPath = bunJoinPath(root, "test", `${stem}.test.ts`);
  if (options.force !== true && (await bunExists(testPath))) {
    io.info(`${relative} already exists`);
    return;
  }
  // A real smoke assertion: importing the generated module fails on a syntax
  // or missing-dependency error, and a defined unit proves the factory ran.
  const generated = planConstruct(kind, name)
    .relativePath.replace(/\\/g, "/")
    .replace(/\.(ts|tsx)$/, "");
  const source = [
    'import { expect, test } from "bun:test";',
    `import * as generated from "../${generated}";`,
    "",
    `test("${stem} is scaffolded", () => {`,
    "  const units = Object.values(generated).filter(",
    '    (value) => typeof value === "object" || typeof value === "function"',
    "  );",
    "  expect(units.length).toBeGreaterThan(0);",
    "});",
    "",
  ].join("\n");
  await Bun.write(testPath, source);
  io.success(`created ${relative}`);
}

/** Run one `make:*` invocation. */
export async function applyMake(
  root: string,
  command: string,
  nameInput: string | undefined,
  options: MakeOptions = {},
  io: CommandIO = createOutput()
): Promise<number> {
  const kind = command.slice("make:".length);
  const crud = kind === "crud";
  if (!crud && !isMakeKind(kind)) {
    io.error(
      `kwiva ${command}: unknown generator\n\nAvailable: ${MAKE_KINDS.map((n) => `make:${n}`).join(", ")}`
    );
    return 1;
  }
  let name = nameInput;
  try {
    if (
      (name === undefined || name.trim().length === 0) &&
      options.ask !== undefined
    ) {
      name = await options.ask(`Name for ${command}?`);
    }
    if (name === undefined || name.trim().length === 0) {
      io.error(
        `kwiva ${command}: a name is required (e.g. kwiva ${command} Posts)`
      );
      return 1;
    }
    const baseKind: MakeKind = crud ? "model" : (kind as MakeKind);
    await writeOne(root, baseKind, name, options, io);
    if (crud || options.all === true || baseKind === "model") {
      const companionOptions = crud ? { ...options, all: true } : options;
      for (const companion of companions(baseKind, companionOptions)) {
        await writeOne(root, companion, name, companionOptions, io);
      }
    }
    if (options.test === true || crud)
      await writeTest(root, name, baseKind, options, io);
    return 0;
  } catch (error) {
    io.error(
      `kwiva ${command}: ${error instanceof Error ? error.message : String(error)}`
    );
    return 1;
  }
}

/** Backward-compatible argv wrapper around `applyMake`. */
export async function runMake(
  root: string,
  command: string,
  argv: ReadonlyArray<string>,
  injected: MakeOptions = {},
  io: CommandIO = createOutput()
): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) {
    io.line(
      `Usage: kwiva ${command} <Name> [--force] [--dry-run] [--test]\n\n` +
        `Generates a ${command.slice(5) === "crud" ? "full CRUD set" : command.slice(5)} construct. Names may be nested (Admin/User).`
    );
    return 0;
  }
  const parsed = flags(argv);
  const name = parsed.name;
  const options: MakeOptions = { ...parsed.options, ...injected };
  return applyMake(root, command, name, options, io);
}
