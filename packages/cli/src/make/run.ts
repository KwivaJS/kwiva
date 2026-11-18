// `kwiva make:<construct> <Name>` — CLI surface for the generators.

import { writeConstruct } from "./generator";
import { MAKE_KINDS, isMakeKind } from "./registry";

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

/** Run one `make:*` invocation (argv after the command word). */
export async function runMake(
  root: string,
  command: string,
  argv: ReadonlyArray<string>
): Promise<void> {
  const kind = command.slice("make:".length);
  if (!isMakeKind(kind)) {
    const available = MAKE_KINDS.map((name) => `make:${name}`).join(", ");
    fail(`kwiva ${command}: unknown generator\n\nAvailable: ${available}`);
  }
  const name = argv[0];
  if (name === undefined) {
    fail(`kwiva ${command}: a name is required (e.g. kwiva ${command} Posts)`);
  }
  try {
    const path = writeConstruct(root, kind, name);
    process.stdout.write(`created ${path}\n`);
  } catch (error) {
    fail(
      `kwiva ${command}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}
