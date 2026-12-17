// Kwiva-only benchmark driver following the SaltyAom/bun-http-framework-benchmark
// methodology: bombardier as load generator, three core routes, streamed video,
// bundle size, startup, plus Kwiva application-level cases.
//
// This is an analysis artifact. It does not modify production source.
// `BENCH_RUNS=N` repeats the whole suite and reports per-case medians/ranges;
// `BENCH_OUT=name.json` writes a named artifact instead of results.json.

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

const scenarios: Scenario[] = [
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
  { name: "middleware-1", path: "/middleware/1" },
  { name: "middleware-3", path: "/middleware/3" },
  { name: "validation", path: "/validated?name=bun" },
  { name: "headers", path: "/headers", header: "Cookie: theme=dark" },
  { name: "error", path: "/error" },
  { name: "service", path: "/service" },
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

async function bundleSize(): Promise<string> {
  const outdir = `${import.meta.dir}/.build`;
  await rm(outdir, { recursive: true, force: true });
  await mkdir(outdir, { recursive: true });
  try {
    const result = await Bun.build({
      entrypoints: [APP],
      outdir,
      minify: true,
      target: "bun",
      external: ["@kwivajs/*"],
    });
    if (!result.success) return "build failed";
    let total = 0;
    for (const output of result.outputs) {
      total += (await Bun.file(output.path).arrayBuffer()).byteLength;
    }
    return `${(total / 1024).toFixed(1)} KB (entry only; @kwivajs/* external)`;
  } catch (error) {
    return `not measured: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    await rm(outdir, { recursive: true, force: true });
  }
}

interface Suite {
  startupMs: number;
  results: Result[];
}

/** A fresh server per scenario, as in the reference benchmark. */
async function runSuite(run: number): Promise<Suite> {
  let startup = 0;
  const results: Result[] = [];
  for (const scenario of scenarios) {
    const child = Bun.spawn(["bun", APP, String(PORT)], {
      cwd: ROOT,
      stdout: "pipe",
      stderr: "pipe",
    });
    try {
      const readyMs = await waitForServer(15000);
      if (startup === 0) startup = Number(readyMs.toFixed(1));
      process.stdout.write(`run ${run}/${RUNS}: ${scenario.name}...\n`);
      results.push(await runScenario(scenario));
    } finally {
      child.kill();
      await Bun.sleep(250);
    }
  }
  return { startupMs: startup, results };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

const runs: Suite[] = [];
for (let run = 1; run <= RUNS; run++) runs.push(await runSuite(run));

const bundle = await bundleSize();
const versionProcess = Bun.spawn([BOMBARDIER, "--version"], {
  stdout: "pipe",
});
const bombardierVersion = await new Response(versionProcess.stdout).text();

const summary = Object.fromEntries(
  scenarios.map((scenario) => {
    const values = runs.map(
      (run) => run.results.find((r) => r.name === scenario.name)?.rps ?? 0
    );
    return [
      scenario.name,
      {
        medianRps: Number(median(values).toFixed(1)),
        minRps: Math.min(...values),
        maxRps: Math.max(...values),
      },
    ];
  })
);
const report = {
  generatedAt: new Date().toISOString(),
  bun: Bun.version,
  bombardier: bombardierVersion.trim(),
  platform: process.platform,
  arch: process.arch,
  duration: DURATION,
  connections: CONNECTIONS,
  runs: RUNS,
  bundle,
  summary,
  runsData: runs,
  results: runs.at(-1)?.results ?? [],
};
await Bun.write(
  `${import.meta.dir}/${OUT}`,
  JSON.stringify(report, null, 2) + "\n"
);

const lines = [
  "# Kwiva benchmark results (measured with bombardier)",
  "",
  `Generated: ${report.generatedAt}`,
  `Bun: ${report.bun} · bombardier: ${report.bombardier} · Platform: ${report.platform}/${report.arch}`,
  `${DURATION} per case, ${CONNECTIONS} connections unless noted. ${RUNS} run(s). Bundle: ${bundle}.`,
  "",
  "| Case | RPS | Median | Min | Max | Mean ms | P50 | P95 | P99 | 2xx | 4xx | 5xx |",
  "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  ...report.results.map((r) => {
    const s = summary[r.name] ?? { medianRps: 0, minRps: 0, maxRps: 0 };
    return `| ${r.name} | ${r.rps.toLocaleString()} | ${s.medianRps.toLocaleString()} | ${s.minRps.toLocaleString()} | ${s.maxRps.toLocaleString()} | ${r.meanLatencyMs} | ${r.p50} | ${r.p95} | ${r.p99} | ${r.req2xx} | ${r.req4xx} | ${r.req5xx} |`;
  }),
  "",
];
await Bun.write(`${import.meta.dir}/${MD_OUT}`, lines.join("\n"));
process.stdout.write(lines.join("\n"));
