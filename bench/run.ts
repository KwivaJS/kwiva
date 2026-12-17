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

import { mkdir, rm } from "node:fs/promises";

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
const MD_OUT = process.env["BENCH_MD_OUT"] ?? OUT.replace(/\.json$/, ".md");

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
  const [stdout, stderr] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  const exitCode = await child.exited;
  if (exitCode !== 0) {
    throw new Error(
      `bombardier failed for ${scenario.name}: ${stderr || stdout}`
    );
  }
  const parsed = JSON.parse(stdout) as Record<string, unknown>;
  return {
    name: scenario.name,
    rps: Number(field(parsed, ["result", "rps", "mean"]).toFixed(1)),
    meanLatencyMs: Number(
      field(parsed, ["result", "latency", "mean"]).toFixed(3)
    ),
    p50: Number(
      field(parsed, ["result", "latency", "percentiles", "50"]).toFixed(3)
    ),
    p95: Number(
      field(parsed, ["result", "latency", "percentiles", "95"]).toFixed(3)
    ),
    p99: Number(
      field(parsed, ["result", "latency", "percentiles", "99"]).toFixed(3)
    ),
    req2xx: field(parsed, ["result", "req2xx"]),
    req4xx: field(parsed, ["result", "req4xx"]),
    req5xx: field(parsed, ["result", "req5xx"]),
    seconds: Number(field(parsed, ["result", "timeTakenSeconds"]).toFixed(3)),
  };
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
    if (!result.success) return "build failed";
    let total = 0;
    for (const output of result.outputs) {
      total += (await Bun.file(output.path).arrayBuffer()).byteLength;
    }
    return `${(total / 1024).toFixed(1)} KB`;
  } catch (error) {
    return `not measured: ${error instanceof Error ? error.message : String(error)}`;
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
  try {
    const startupMs = Number((await waitForServer(15000)).toFixed(1));
    const memoryBeforeMb = child.pid ? await memoryMb(child.pid) : null;
    const results: Result[] = [];
    for (const scenario of scenarios) {
      process.stdout.write(`run ${run}/${RUNS} ${target.name}: ${scenario.name}...\n`);
      results.push(await runScenario(scenario));
    }
    const memoryAfterMb = child.pid ? await memoryMb(child.pid) : null;
    return { startupMs, memoryBeforeMb, memoryAfterMb, results };
  } finally {
    child.kill();
    await Bun.sleep(250);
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

const runs: Record<string, TargetRun[]> = {};
for (let run = 1; run <= RUNS; run++) {
  for (const target of targets) {
    const scenarios =
      target.appLevel === true && process.env["BENCH_APP_LEVEL"] !== "0"
        ? [...coreScenarios, ...appScenarios]
        : coreScenarios;
    try {
      (runs[target.name] ??= []).push(await runTarget(target, run, scenarios));
    } catch (error) {
      process.stderr.write(
        `${target.name} failed: ${error instanceof Error ? error.message : String(error)}\n`
      );
    }
  }
}

const bundles: Record<string, string> = {};
for (const target of targets) {
  bundles[target.name] = await bundleSize(target.file, target.external ?? []);
}

const versionProcess = Bun.spawn([BOMBARDIER, "--version"], { stdout: "pipe" });
const bombardierVersion = await new Response(versionProcess.stdout).text();

const summary: Record<
  string,
  Record<string, { medianRps: number; minRps: number; maxRps: number }>
> = {};
for (const target of targets) {
  const targetRuns = runs[target.name] ?? [];
  const names = [...new Set(targetRuns.flatMap((r) => r.results.map((x) => x.name)))];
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
await Bun.write(
  `${import.meta.dir}/${OUT}`,
  JSON.stringify(report, null, 2) + "\n"
);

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
await Bun.write(`${import.meta.dir}/${MD_OUT}`, lines.join("\n"));
process.stdout.write(lines.join("\n"));
