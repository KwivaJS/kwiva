// Release gate: the published `@kwivajs/cli` must install from its tarball and
// run under Bun. Workspace deps become version ranges on pack, so all sibling
// tarballs are installed in one probe project via `overrides` — no registry
// copies of @kwivajs/* are needed. Run with `bun run verify:pack`.

import { $ } from "bun";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const PACKAGES = join(ROOT, "packages");
const work = mkdtempSync(join(tmpdir(), "kwiva-pack-"));

try {
  const tarballs = join(work, "tarballs");
  const install = join(work, "install");
  mkdirSync(tarballs, { recursive: true });
  mkdirSync(install, { recursive: true });

  for (const pkg of readdirSync(PACKAGES)) {
    if (!readdirSync(join(PACKAGES, pkg)).includes("package.json")) continue;
    await $`bun pm pack --quiet --ignore-scripts --destination ${tarballs}`.cwd(
      join(PACKAGES, pkg)
    );
  }

  const overrides: Record<string, string> = {};
  for (const file of readdirSync(tarballs)) {
    const match = /^kwivajs-(.+)-([0-9][^-]*)\.tgz$/.exec(file);
    if (match === null) continue;
    overrides[`@kwivajs/${match[1]}`] = `file:../tarballs/${file}`;
  }
  const cli = overrides["@kwivajs/cli"];
  if (cli === undefined) throw new Error("CLI tarball was not packed");

  writeFileSync(
    join(install, "package.json"),
    JSON.stringify(
      {
        name: "kwiva-pack-probe",
        private: true,
        type: "module",
        dependencies: { "@kwivajs/cli": cli },
        overrides,
      },
      null,
      2
    )
  );
  await $`bun install`.cwd(install);
  await $`bun node_modules/.bin/kwiva list`.cwd(install);
  await $`bun node_modules/.bin/kwiva about`.cwd(install);
  process.stdout.write("\nverify:pack: packed CLI installs and runs.\n");
} finally {
  rmSync(work, { recursive: true, force: true });
}
