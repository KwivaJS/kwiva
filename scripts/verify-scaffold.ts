// Release gate: `kwiva new` must produce an app that installs from packed
// tarballs, typechecks, passes its first test, and serves GET / both through
// `kwiva dev` and its own `bootstrap/server.ts`. Run with `bun run verify:scaffold`.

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
const work = mkdtempSync(join(tmpdir(), "kwiva-scaffold-"));

/** Pack every workspace package; map @kwivajs/* to the resulting tarballs. */
async function packOverrides(
  tarballs: string
): Promise<Record<string, string>> {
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
  return overrides;
}

/** Start a long-running command, wait for a 200 from `/`, then stop it. */
async function probeServer(
  cwd: string,
  command: ReadonlyArray<string>,
  port: number,
  label: string
): Promise<void> {
  const child = Bun.spawn([...command], {
    cwd,
    env: {
      ...process.env,
      PORT: String(port),
      BETTER_AUTH_URL: `http://localhost:${String(port)}`,
    },
    stdout: "pipe",
    stderr: "pipe",
  });
  try {
    let response: Response | undefined;
    for (let attempt = 0; attempt < 60; attempt += 1) {
      await Bun.sleep(250);
      if (child.exitCode !== null) break;
      try {
        response = await fetch(`http://localhost:${String(port)}/`);
        if (response.status === 200) break;
      } catch {
        // Server not listening yet.
      }
    }
    if (response?.status !== 200) {
      const output = await new Response(child.stderr).text();
      throw new Error(`${label} did not serve GET /: ${output.slice(-2000)}`);
    }
    const body = await response.text();
    if (!body.includes("Kwiva")) {
      throw new Error(`${label} served an unexpected page`);
    }
  } finally {
    if (process.platform === "win32") {
      // Kill the supervised grandchild server too, or its cwd stays locked.
      Bun.spawnSync(["taskkill", "/PID", String(child.pid), "/T", "/F"]);
    }
    child.kill();
    await child.exited;
  }
}

try {
  // Tarballs must carry declarations matching the source (`bun` exports src,
  // while consumer `tsc` reads dist), so regenerate dist before packing.
  await $`bun run build`.cwd(ROOT);
  const tarballs = join(work, "tarballs");
  const install = join(work, "install");
  mkdirSync(tarballs, { recursive: true });
  mkdirSync(install, { recursive: true });
  const overrides = await packOverrides(tarballs);
  if (overrides["@kwivajs/cli"] === undefined) {
    throw new Error("CLI tarball was not packed");
  }

  writeFileSync(
    join(install, "package.json"),
    JSON.stringify(
      {
        name: "kwiva-scaffold-probe",
        private: true,
        type: "module",
        dependencies: { "@kwivajs/cli": overrides["@kwivajs/cli"] },
        overrides,
      },
      null,
      2
    )
  );
  await $`bun install`.cwd(install);
  const kwiva = join(install, "node_modules", ".bin", "kwiva");
  await $`bun ${kwiva} -h`.cwd(install);
  await $`bun ${kwiva} new demo`.cwd(install);

  const demo = join(install, "demo");
  // Fill the env the scaffold's `.env.example` documents: Better Auth needs a
  // base URL and a 32+ character secret to boot without warnings.
  writeFileSync(
    join(demo, ".env"),
    "BETTER_AUTH_URL=http://localhost:3000\n" +
      "BETTER_AUTH_SECRET=verify-scaffold-development-secret-32-chars\n"
  );
  const manifestPath = join(demo, "package.json");
  const manifest = JSON.parse(await Bun.file(manifestPath).text()) as {
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  };
  for (const bag of [manifest.dependencies, manifest.devDependencies]) {
    for (const name of Object.keys(bag)) {
      const override = overrides[name];
      // Overrides were written for the install dir; the app is one level deeper.
      if (override !== undefined)
        bag[name] = override.replace("../tarballs/", "../../tarballs/");
    }
  }
  const appOverrides: Record<string, string> = {};
  for (const [name, target] of Object.entries(overrides)) {
    appOverrides[name] = target.replace("../tarballs/", "../../tarballs/");
  }
  writeFileSync(
    manifestPath,
    `${JSON.stringify({ ...manifest, overrides: appOverrides }, null, 2)}\n`
  );
  await $`bun install`.cwd(demo);
  await $`bun run typecheck`.cwd(demo);
  await $`bun test`.cwd(demo);

  await probeServer(
    demo,
    [kwiva, "dev", "--port", "39117"],
    39117,
    "kwiva dev"
  );
  await probeServer(
    demo,
    [kwiva, "serve", "--port", "39118"],
    39118,
    "kwiva serve"
  );
  process.stdout.write(
    "\nverify:scaffold: fresh app installs, tests and serves.\n"
  );
} finally {
  // Windows may keep a just-exited child's files locked for a moment.
  await Bun.sleep(500);
  rmSync(work, {
    recursive: true,
    force: true,
    maxRetries: 8,
    retryDelay: 250,
  });
}
