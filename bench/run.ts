// Multi-target benchmark driver following the SaltyAom/bun-http-framework-benchmark
// methodology: bombardier (--fasthttp) as load generator, the three core routes,
// streamed video, bundle size, startup and RSS, plus Kwiva application-level cases.
//
// Targets: kwiva (minimal), kwiva-full (service + @kwivajs packages), and the
// Bun-runtime baselines bun, elysia, hono when their dependencies resolve.
//
// This is an analysis artifact. It does not modify production source.
// `BENCH_RUNS=N` repeats the whole suite and reports per-case medians/ranges;
// `BENCH_OUT=name.json` writes a named artifact instead of results.json;
// `BENCH_TARGETS=kwiva,bun` limits the targets.
//
// The run is crash-observable: `progress.json` next to the results file is
// rewritten after every case, and each target's server stderr is kept under
// `server-logs/`, so a container that dies mid-suite still leaves evidence.

import { mkdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

const ROOT = `${import.meta.dir}/..`;
const APP = `${import.meta.dir}/app.ts`;
const PORT = Number(process.env["BENCH_PORT"] ?? 34123);
const BASE = `http://127.0.0.1:${PORT}`;
const BOMBARDIER = process.env["BOMBARDIER"] ?? "bombardier";
const DURATION = process.env["BENCH_DURATION"] ?? "3s";
const CONNECTIONS = process.env["BENCH_CONNECTIONS"] ?? "64";
const VIDEO_CONNECTIONS = Number(process.env["BENCH_VIDEO_CONNECTIONS"] ?? "8");
const VIDEO_DURATION = process.env["BENCH_VIDEO_DURATION"] ?? "2s";
const RUNS = Math.max(1, Number(process.env["BENCH_RUNS"] ?? "1"));
const OUT = process.env["BENCH_OUT"] ?? "results.json";
const OUT_PATH = resolve(import.meta.dir, OUT);
const OUT_DIR = dirname(OUT_PATH);
const MD_OUT = process.env["BENCH_MD_OUT"] ?? OUT.replace(/\.json$/, ".md");
const MD_PATH = resolve(import.meta.dir, MD_OUT);
const PROGRESS_PATH = join(OUT_DIR, "progress.json");
const LOG_DIR = join(OUT_DIR, "server-logs");

/** Extra wall-clock allowance before a bombardier process is killed. */
const WATCHDOG_GRACE_MS = 30_000;

interface Scenario {
  name: string;
  path: string;
  method?: string;
  body?: string;
  connections?: number;
  duration?: string;
  timeout?: string;
  header?: string;
}

const coreScenarios: Scenario[] = [
  { name: "ping", path: "/" },
  { name: "query", path: "/id/1?name=bun" },
  {
    name: "body",
    path: "/json",
    method: "POST",
    body: JSON.stringify({ hello: "world" }),
    header: "Content-Type: application/json",
  },
  {
    name: "video",
    path: "/video",
    connections: VIDEO_CONNECTIONS,
    duration: VIDEO_DURATION,
    timeout: "10s",
  },
];

const appScenarios: Scenario[] = [
  { name: "middleware-1", path: "/middleware/1" },
  { name: "middleware-3", path: "/middleware/3" },
  { name: "validation", path: "/validated?name=bun" },
  { name: "headers", path: "/headers", header: "Cookie: theme=dark" },
  { name: "error", path: "/error" },
  { name: "service", path: "/service" },
];

interface Target {
  name: string;
  file: string;
  env?: Record<string, string>;
  appLevel?: boolean;
  external?: string[];
  /** Dependency that must resolve before the target can run. */
  module?: string;
}

const allTargets: Target[] = [
  {
    name: "kwiva",
    file: APP,
    appLevel: true,
    external: ["@kwivajs/*", "files-sdk", "files-sdk/*"],
  },
  {
    name: "kwiva-full",
    file: APP,
    env: { BENCH_PROFILE: "full" },
    appLevel: true,
    external: ["@kwivajs/*", "files-sdk", "files-sdk/*"],
  },
  { name: "bun", file: `${import.meta.dir}/targets/bun.ts` },
  { name: "elysia", file: `${import.meta.dir}/targets/elysia.ts`, module: "elysia" },
  { name: "hono", file: `${import.meta.dir}/targets/hono.ts`, module: "hono" },
];

interface Result {
  name: string;
  rps: number;
  meanLatencyMs: number;
  p50: number;
  p95: number;
  p99: number;
  req2xx: number;
  req4xx: number;
  req5xx: number;
  seconds: number;
}

interface TargetProgress {
  status: "running" | "done" | "failed";
  startupMs?: number;
  memoryBeforeMb?: number | null;
  memoryAfterMb?: number | null;
  error?: string;
}

const progress = {
  startedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  phase: "starting",
  current: null as string | null,
  targets: {} as Record<string, TargetProgress>,
  cases: {} as Record<string, { rps?: number; error?: string }>,
};

async function saveProgress(): Promise<void> {
  progress.updatedAt = new Date().toISOString();
  await Bun.write(PROGRESS_PATH, JSON.stringify(progress, null, 2) + "\n");
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Milliseconds for bombardier duration strings ("3s", "500ms", "1m"). */
function parseDuration(value: string): number {
  const match = /^(\d+(?:\.\d+)?)(ms|s|m)$/.exec(value);
  if (match === null) return 30_000;
  const amount = Number(match[1]);
  switch (match[2]) {
    case "ms":
      return amount;
    case "m":
      return amount * 60_000;
    default:
      return amount * 1000;
  }
}

function field(object: Record<string, unknown>, path: string[]): number {
  let current: unknown = object;
  for (const key of path) {
    if (typeof current !== "object" || current === null) return 0;
    current = (current as Record<string, unknown>)[key];
  }
  return typeof current === "number" ? current : 0;
}

async function runScenario(scenario: Scenario): Promise<Result> {
  const args = [
    "--fasthttp",
    "-c",
    String(scenario.connections ?? CONNECTIONS),
    "-d",
    scenario.duration ?? DURATION,
    "-t",
    scenario.timeout ?? "2s",
    "-l",
    "-o",
    "json",
    "-p",
    "r",
    "-m",
    scenario.method ?? "GET",
  ];
  if (scenario.body !== undefined) args.push("-b", scenario.body);
  if (scenario.header !== undefined) args.push("-H", scenario.header);
  args.push(`${BASE}${scenario.path}`);

  const child = Bun.spawn([BOMBARDIER, ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const deadline = parseDuration(scenario.duration ?? DURATION) + WATCHDOG_GRACE_MS;
  let killed = false;
  const watchdog = setTimeout(() => {
    killed = true;
    child.kill("SIGKILL");
  }, deadline);
  try {
    const [stdout, stderr] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    const exitCode = await child.exited;
    if (killed) throw new Error(`bombardier exceeded ${deadline}ms and was killed`);
    if (exitCode !== 0) {
      throw new Error(`bombardier exited ${exitCode}: ${stderr || stdout}`);
    }
    const parsed = JSON.parse(stdout) as Record<string, unknown>;
    // bombardier reports latency in microseconds; the report is in ms.
    const toMs = (value: number) => Number((value / 1000).toFixed(3));
    return {
      name: scenario.name,
      rps: Number(field(parsed, ["result", "rps", "mean"]).toFixed(1)),
      meanLatencyMs: toMs(field(parsed, ["result", "latency", "mean"])),
      p50: toMs(field(parsed, ["result", "latency", "percentiles", "50"])),
      p95: toMs(field(parsed, ["result", "latency", "percentiles", "95"])),
      p99: toMs(field(parsed, ["result", "latency", "percentiles", "99"])),
      req2xx: field(parsed, ["result", "req2xx"]),
      req4xx: field(parsed, ["result", "req4xx"]),
      req5xx: field(parsed, ["result", "req5xx"]),
      seconds: Number(field(parsed, ["result", "timeTakenSeconds"]).toFixed(3)),
    };
  } finally {
    clearTimeout(watchdog);
  }
}

async function waitForServer(deadlineMs: number): Promise<number> {
  const start = performance.now();
  while (performance.now() - start < deadlineMs) {
    try {
      const response = await fetch(BASE);
      if (response.ok) return performance.now() - start;
    } catch {
      // not ready
    }
    await Bun.sleep(25);
  }
  throw new Error("server did not become ready");
}

/** Server RSS in MB, read from procfs (null off Linux or on failure). */
async function memoryMb(pid: number): Promise<number | null> {
  try {
    const status = await Bun.file(`/proc/${pid}/status`).text();
    const match = /VmRSS:\s+(\d+) kB/.exec(status);
    return match ? Number((Number(match[1]) / 1024).toFixed(1)) : null;
  } catch {
    return null;
  }
}

async function bundleSize(entry: string, external: string[]): Promise<string> {
  const outdir = `${import.meta.dir}/.build`;
  await rm(outdir, { recursive: true, force: true });
  await mkdir(outdir, { recursive: true });
  try {
    const result = await Bun.build({
      entrypoints: [entry],
      outdir,
      minify: true,
      target: "bun",
      external,
    });
    if (!result.success) {
      return `build failed: ${result.logs[0]?.message ?? "unknown error"}`;
    }
    let total = 0;
    for (const output of result.outputs) {
      total += (await Bun.file(output.path).arrayBuffer()).byteLength;
    }
    return `${(total / 1024).toFixed(1)} KB`;
  } catch (error) {
    return `not measured: ${describe(error)}`;
  } finally {
    await rm(outdir, { recursive: true, force: true });
  }
}

interface TargetRun {
  startupMs: number;
  memoryBeforeMb: number | null;
  memoryAfterMb: number | null;
  results: Result[];
}

/** Kill the server, keep its stderr, and wait for the port to be released. */
async function stopServer(
  child: ReturnType<typeof Bun.spawn>,
  logPath: string,
  stderrText: Promise<string>
): Promise<void> {
  if (child.exitCode === null) child.kill();
  const exited = await Promise.race([
    child.exited.then(() => true),
    Bun.sleep(2000).then(() => false),
  ]);
  if (!exited && child.exitCode === null) {
    child.kill("SIGKILL");
    await child.exited;
  }
  const stderr = await stderrText;
  if (stderr.trim() !== "") await Bun.write(logPath, stderr);
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      await fetch(BASE);
    } catch {
      break;
    }
    await Bun.sleep(50);
  }
  await Bun.sleep(100);
}

/** One server per target per run, as in the reference benchmark. */
async function runTarget(
  target: Target,
  run: number,
  scenarios: Scenario[]
): Promise<TargetRun> {
  const child = Bun.spawn(["bun", target.file, String(PORT)], {
    cwd: ROOT,
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, ...target.env },
  });
  const stdoutText = new Response(child.stdout).text();
  const stderrText = new Response(child.stderr).text();
  try {
    const startupMs = Number((await waitForServer(15000)).toFixed(1));
    const memoryBeforeMb = child.pid ? await memoryMb(child.pid) : null;
    const results: Result[] = [];
    for (const scenario of scenarios) {
      const key = `${target.name}/${scenario.name}`;
      progress.current = key;
      await saveProgress();
      process.stdout.write(`run ${run}/${RUNS} ${key}...\n`);
      try {
        const result = await runScenario(scenario);
        results.push(result);
        progress.cases[key] = { rps: result.rps };
      } catch (error) {
        const message = describe(error);
        progress.cases[key] = { error: message };
        process.stderr.write(`${key} failed: ${message}\n`);
      }
      await saveProgress();
    }
    const memoryAfterMb = child.pid ? await memoryMb(child.pid) : null;
    return { startupMs, memoryBeforeMb, memoryAfterMb, results };
  } finally {
    await stopServer(child, join(LOG_DIR, `${target.name}-run${run}.log`), stderrText);
    await stdoutText;
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

const requested = (process.env["BENCH_TARGETS"] ?? "")
  .split(",")
  .map((name) => name.trim())
  .filter(Boolean);

const targets: Target[] = [];
for (const target of allTargets) {
  if (requested.length > 0 && !requested.includes(target.name)) continue;
  if (target.module !== undefined) {
    try {
      await import(target.module);
    } catch {
      process.stderr.write(
        `skipping ${target.name}: ${target.module} is not installed\n`
      );
      continue;
    }
  }
  targets.push(target);
}

await mkdir(LOG_DIR, { recursive: true });
await saveProgress();

const runs: Record<string, TargetRun[]> = {};
for (let run = 1; run <= RUNS; run++) {
  for (const target of targets) {
    const scenarios =
      target.appLevel === true && process.env["BENCH_APP_LEVEL"] !== "0"
        ? [...coreScenarios, ...appScenarios]
        : coreScenarios;
    progress.targets[target.name] = { status: "running" };
    try {
      (runs[target.name] ??= []).push(await runTarget(target, run, scenarios));
      const last = runs[target.name]?.at(-1);
      progress.targets[target.name] = {
        status: "done",
        startupMs: last?.startupMs,
        memoryBeforeMb: last?.memoryBeforeMb,
        memoryAfterMb: last?.memoryAfterMb,
      };
    } catch (error) {
      const message = describe(error);
      progress.targets[target.name] = { status: "failed", error: message };
      process.stderr.write(`${target.name} failed: ${message}\n`);
    }
    await saveProgress();
  }
}

progress.phase = "reporting";
progress.current = null;
await saveProgress();

const bundles: Record<string, string> = {};
for (const target of targets) {
  bundles[target.name] = await bundleSize(target.file, target.external ?? []);
}

const versionProcess = Bun.spawn([BOMBARDIER, "--version"], {
  stdout: "pipe",
  stderr: "pipe",
});
const bombardierVersion = `${
  await new Response(versionProcess.stdout).text()
}${await new Response(versionProcess.stderr).text()}`;

const summary: Record<
  string,
  Record<string, { medianRps: number; minRps: number; maxRps: number }>
> = {};
for (const target of targets) {
  const targetRuns = runs[target.name] ?? [];
  const names = [
    ...new Set(targetRuns.flatMap((r) => r.results.map((x) => x.name))),
  ];
  summary[target.name] = Object.fromEntries(
    names.map((name) => {
      const values = targetRuns.map(
        (r) => r.results.find((x) => x.name === name)?.rps ?? 0
      );
      return [
        name,
        {
          medianRps: Number(median(values).toFixed(1)),
          minRps: Math.min(...values),
          maxRps: Math.max(...values),
        },
      ];
    })
  );
}

const report = {
  generatedAt: new Date().toISOString(),
  bun: Bun.version,
  bombardier: bombardierVersion.trim(),
  platform: process.platform,
  arch: process.arch,
  duration: DURATION,
  connections: CONNECTIONS,
  video: { connections: VIDEO_CONNECTIONS, duration: VIDEO_DURATION },
  runs: RUNS,
  targets: Object.fromEntries(
    targets.map((target) => [
      target.name,
      { bundle: bundles[target.name], runs: runs[target.name] ?? [] },
    ])
  ),
  summary,
};
await Bun.write(OUT_PATH, JSON.stringify(report, null, 2) + "\n");

const number = (value: number) => value.toLocaleString();
const coreNames = coreScenarios.map((scenario) => scenario.name);
const row = (target: Target): string => {
  const last = (runs[target.name] ?? []).at(-1);
  const cells = summary[target.name] ?? {};
  const average =
    coreNames.reduce((total, name) => total + (cells[name]?.medianRps ?? 0), 0) /
    coreNames.length;
  const memory =
    last?.memoryBeforeMb == null || last.memoryAfterMb == null
      ? "n/a"
      : `${last.memoryBeforeMb} / ${last.memoryAfterMb} MB`;
  return `| ${target.name} | ${number(Number(average.toFixed(1)))} | ${coreNames
    .map((name) => number(cells[name]?.medianRps ?? 0))
    .join(" | ")} | ${bundles[target.name]} | ${last?.startupMs ?? 0} ms | ${memory} |`;
};

const appNames = appScenarios.map((scenario) => scenario.name);
const appRows = targets
  .filter((target) => target.appLevel === true)
  .flatMap((target) =>
    ((runs[target.name] ?? []).at(-1)?.results ?? [])
      .filter((result) => appNames.includes(result.name))
      .map(
        (result) =>
          `| ${target.name} | ${result.name} | ${number(result.rps)} | ${result.meanLatencyMs} | ${result.p50} | ${result.p95} | ${result.p99} |`
      )
  );

const lines = [
  "# Kwiva benchmark results (measured with bombardier)",
  "",
  `Generated: ${report.generatedAt}`,
  `Bun: ${report.bun} · bombardier: ${report.bombardier} · Platform: ${report.platform}/${report.arch}`,
  `${DURATION} per case, ${CONNECTIONS} connections unless noted (video: ${VIDEO_CONNECTIONS} connections, ${VIDEO_DURATION}). ${RUNS} run(s).`,
  "",
  "| Target | Average | Ping | Query | Body | Video | Bundle | Startup | Memory before/after |",
  "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  ...targets.map(row),
  "",
];
if (appRows.length > 0) {
  lines.push(
    "## Kwiva application-level cases",
    "",
    "| Target | Case | RPS | Mean ms | P50 | P95 | P99 |",
    "| --- | --- | ---: | ---: | ---: | ---: | ---: |",
    ...appRows,
    ""
  );
}
await Bun.write(MD_PATH, lines.join("\n"));
process.stdout.write(lines.join("\n"));

progress.phase = "done";
await saveProgress();
