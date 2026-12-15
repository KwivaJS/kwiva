// In-memory Backend used only by the test harness. It is not a selectable
// application backend: production workflow state lives in Postgres.

import type { OwBackend, OwJsonValue } from "./adapter";
type Param<K extends keyof OwBackend> = Parameters<OwBackend[K]>[0];
type Return<K extends keyof OwBackend> = Awaited<ReturnType<OwBackend[K]>>;
type Run = Return<"createWorkflowRun">;
type Step = Return<"createStepAttempt">;
type Schedule = Return<"upsertWorkflowSchedule">;
type Counts = Return<"countWorkflowRuns">;
type Pagination = Param<"listWorkflowRuns">;
const NAMESPACE = "default";
function page<T>(
  items: readonly T[],
  params: Pagination
): { data: T[]; pagination: { next: null; prev: null } } {
  const limit = params.limit ?? items.length;
  return {
    data: items.slice(0, limit),
    pagination: { next: null, prev: null },
  };
}
class MemoryBackend implements OwBackend {
  private readonly runs = new Map<string, Run>();
  private readonly steps = new Map<string, Step>();
  private readonly schedules = new Map<string, Schedule>();
  private readonly deliveries = new Map<string, OwJsonValue | null>();
  async upsertWorkflowSchedule(
    params: Param<"upsertWorkflowSchedule">
  ): Promise<Schedule> {
    const existing = [...this.schedules.values()].find(
      (item) => item.id === params.id
    );
    const schedule: Schedule = {
      id: params.id,
      workflowName: params.workflowName,
      input: params.input,
      cron: params.cron,
      timezone: params.timezone,
      namespaceId: NAMESPACE,
      nextRunAt: existing?.nextRunAt ?? null,
      createdAt: existing?.createdAt ?? new Date(),
      updatedAt: new Date(),
    };
    this.schedules.set(params.id, schedule);
    return schedule;
  }
  async getWorkflowSchedule(
    params: Param<"getWorkflowSchedule">
  ): Promise<Schedule | null> {
    return this.schedules.get(params.workflowScheduleId) ?? null;
  }
  async listWorkflowSchedules(
    params: Param<"listWorkflowSchedules">
  ): Promise<Return<"listWorkflowSchedules">> {
    return page([...this.schedules.values()], params);
  }
  async pauseWorkflowSchedule(
    params: Param<"pauseWorkflowSchedule">
  ): Promise<Schedule> {
    const schedule = this.schedules.get(params.workflowScheduleId);
    if (schedule === undefined) throw new Error("schedule not found");
    const updated = {
      ...schedule,
      nextRunAt: params.paused ? null : new Date(Date.now() + 60_000),
      updatedAt: new Date(),
    };
    this.schedules.set(params.workflowScheduleId, updated);
    return updated;
  }
  async deleteWorkflowSchedule(
    params: Param<"deleteWorkflowSchedule">
  ): Promise<void> {
    this.schedules.delete(params.workflowScheduleId);
  }
  async enqueueScheduledRuns(
    _params: Param<"enqueueScheduledRuns">
  ): Promise<number> {
    return 0;
  }
  async createWorkflowRun(params: Param<"createWorkflowRun">): Promise<Run> {
    const now = new Date();
    // Harness fidelity: the Postgres backend dedupes by idempotency key for
    // 24h; the memory backend must do the same or idempotency tests lie.
    if (params.idempotencyKey !== null && params.idempotencyKey !== undefined) {
      const existing = [...this.runs.values()].find(
        (candidate) =>
          candidate.workflowName === params.workflowName &&
          candidate.idempotencyKey === params.idempotencyKey &&
          now.getTime() - candidate.createdAt.getTime() < 24 * 60 * 60 * 1000
      );
      if (existing !== undefined) return existing;
    }
    const run: Run = {
      workflowScheduleId: null,
      namespaceId: NAMESPACE,
      id: crypto.randomUUID(),
      workflowName: params.workflowName,
      version: params.version,
      status: "pending",
      idempotencyKey: params.idempotencyKey,
      config: params.config,
      context: params.context,
      input: params.input,
      output: null,
      error: null,
      attempts: 0,
      parentStepAttemptNamespaceId: params.parentStepAttemptNamespaceId,
      parentStepAttemptId: params.parentStepAttemptId,
      workerId: null,
      availableAt: params.availableAt ?? now,
      deadlineAt: params.deadlineAt,
      startedAt: null,
      finishedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.runs.set(run.id, run);
    return run;
  }
  async rerunWorkflowRun(params: Param<"rerunWorkflowRun">): Promise<Run> {
    const source = this.runs.get(params.workflowRunId);
    if (source === undefined) throw new Error("workflow run not found");
    void params.fromStep;
    return this.createWorkflowRun({
      workflowName: source.workflowName,
      version: source.version,
      idempotencyKey: null,
      config: source.config,
      context: params.context,
      input: source.input,
      parentStepAttemptNamespaceId: null,
      parentStepAttemptId: null,
      availableAt: new Date(),
      deadlineAt: source.deadlineAt,
    });
  }
  async getWorkflowRun(params: Param<"getWorkflowRun">): Promise<Run | null> {
    return this.runs.get(params.workflowRunId) ?? null;
  }
  async listWorkflowRuns(
    params: Param<"listWorkflowRuns">
  ): Promise<Return<"listWorkflowRuns">> {
    const all = [...this.runs.values()].filter(
      (run) =>
        (params.status === undefined || run.status === params.status) &&
        (params.workflowName === undefined ||
          run.workflowName === params.workflowName)
    );
    return page(all, params);
  }
  async countWorkflowRuns(): Promise<Counts> {
    const counts: Counts = {
      pending: 0,
      running: 0,
      completed: 0,
      failed: 0,
      canceled: 0,
    };
    for (const run of this.runs.values()) {
      if (run.status in counts) counts[run.status as keyof Counts] += 1;
    }
    return counts;
  }
  async claimWorkflowRun(
    params: Param<"claimWorkflowRun">
  ): Promise<Run | null> {
    const now = new Date();
    const run = [...this.runs.values()].find(
      (candidate) =>
        (candidate.status === "pending" ||
          (candidate.status === "running" && candidate.workerId === null)) &&
        candidate.availableAt !== null &&
        candidate.availableAt <= now
    );
    if (run === undefined) return null;
    const claimed: Run = {
      ...run,
      // Match the Postgres claim: every claim counts as an attempt so the
      // workflow retry policy can terminate a failing run.
      attempts: run.attempts + 1,
      status: "running",
      workerId: params.workerId,
      startedAt: run.startedAt ?? now,
      availableAt: new Date(Date.now() + params.leaseDurationMs),
      updatedAt: now,
    };
    this.runs.set(run.id, claimed);
    return claimed;
  }
  async extendWorkflowRunLease(
    params: Param<"extendWorkflowRunLease">
  ): Promise<Run> {
    return this.updateRun(params.workflowRunId, (run) => ({
      ...run,
      availableAt: new Date(Date.now() + params.leaseDurationMs),
    }));
  }
  async sleepWorkflowRun(params: Param<"sleepWorkflowRun">): Promise<Run> {
    return this.updateRun(params.workflowRunId, (run) => ({
      ...run,
      status: "running",
      workerId: null,
      availableAt: params.availableAt,
    }));
  }
  async completeWorkflowRun(
    params: Param<"completeWorkflowRun">
  ): Promise<Run> {
    return this.updateRun(params.workflowRunId, (run) => ({
      ...run,
      status: "completed",
      output: params.output,
      workerId: null,
      finishedAt: new Date(),
    }));
  }
  async failWorkflowRun(params: Param<"failWorkflowRun">): Promise<Run> {
    const run = this.runs.get(params.workflowRunId);
    if (run === undefined) throw new Error("workflow run not found");
    const attempts = params.attempts ?? run.attempts + 1;
    const maximum = params.retryPolicy.maximumAttempts;
    const retry = maximum === 0 || attempts < maximum;
    return this.updateRun(run.id, (current) => ({
      ...current,
      status: retry ? "pending" : "failed",
      attempts,
      error: params.error,
      workerId: null,
      availableAt: retry ? new Date(Date.now() + 1000) : null,
      finishedAt: retry ? null : new Date(),
    }));
  }
  async rescheduleWorkflowRunAfterFailedStepAttempt(
    params: Param<"rescheduleWorkflowRunAfterFailedStepAttempt">
  ): Promise<Run> {
    return this.updateRun(params.workflowRunId, (run) => ({
      ...run,
      status: "running",
      error: params.error,
      workerId: null,
      availableAt: params.availableAt,
    }));
  }
  async cancelWorkflowRun(params: Param<"cancelWorkflowRun">): Promise<Run> {
    return this.updateRun(params.workflowRunId, (run) => ({
      ...run,
      status: "canceled",
      workerId: null,
      finishedAt: new Date(),
    }));
  }
  async createStepAttempt(params: Param<"createStepAttempt">): Promise<Step> {
    const now = new Date();
    const step: Step = {
      namespaceId: NAMESPACE,
      id: crypto.randomUUID(),
      workflowRunId: params.workflowRunId,
      stepName: params.stepName,
      stepIndex: params.stepIndex ?? null,
      kind: params.kind,
      status: "running",
      config: params.config,
      context: params.context,
      output: null,
      error: null,
      childWorkflowRunNamespaceId: null,
      childWorkflowRunId: null,
      startedAt: now,
      finishedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.steps.set(step.id, step);
    return step;
  }
  async getStepAttempt(params: Param<"getStepAttempt">): Promise<Step | null> {
    return this.steps.get(params.stepAttemptId) ?? null;
  }
  async listStepAttempts(
    params: Param<"listStepAttempts">
  ): Promise<Return<"listStepAttempts">> {
    const all = [...this.steps.values()].filter(
      (step) => step.workflowRunId === params.workflowRunId
    );
    return page(all, params);
  }
  async completeStepAttempt(
    params: Param<"completeStepAttempt">
  ): Promise<Step> {
    return this.updateStep(params.stepAttemptId, (step) => ({
      ...step,
      status: "completed",
      output: params.output,
      finishedAt: new Date(),
    }));
  }
  async failStepAttempt(params: Param<"failStepAttempt">): Promise<Step> {
    return this.updateStep(params.stepAttemptId, (step) => ({
      ...step,
      status: "failed",
      error: params.error,
      finishedAt: new Date(),
    }));
  }
  async setStepAttemptChildWorkflowRun(
    params: Param<"setStepAttemptChildWorkflowRun">
  ): Promise<Step> {
    return this.updateStep(params.stepAttemptId, (step) => ({
      ...step,
      childWorkflowRunNamespaceId: params.childWorkflowRunNamespaceId,
      childWorkflowRunId: params.childWorkflowRunId,
    }));
  }
  async sendSignal(params: Param<"sendSignal">): Promise<Return<"sendSignal">> {
    const waiting = [...this.steps.values()].filter((step) => {
      const context = step.context;
      return (
        step.status === "running" &&
        context !== null &&
        context.kind === "signal-wait" &&
        context.signal === params.signal
      );
    });
    for (const step of waiting) {
      this.deliveries.set(step.id, params.data ?? null);
      this.updateRun(step.workflowRunId, (run) => ({
        ...run,
        workerId: null,
        availableAt: new Date(),
      }));
    }
    return {
      workflowRunIds: [...new Set(waiting.map((s) => s.workflowRunId))],
    };
  }
  async getSignalDelivery(
    params: Param<"getSignalDelivery">
  ): Promise<OwJsonValue | undefined> {
    const data = this.deliveries.get(params.stepAttemptId);
    this.deliveries.delete(params.stepAttemptId);
    return data ?? undefined;
  }
  async stop(): Promise<void> {
    // No resources to release.
  }
  private updateRun(id: string, change: (run: Run) => Run): Run {
    const run = this.runs.get(id);
    if (run === undefined) throw new Error("workflow run not found");
    const updated = { ...change(run), updatedAt: new Date() };
    this.runs.set(id, updated);
    return updated;
  }
  private updateStep(id: string, change: (step: Step) => Step): Step {
    const step = this.steps.get(id);
    if (step === undefined) throw new Error("step attempt not found");
    const updated = { ...change(step), updatedAt: new Date() };
    this.steps.set(id, updated);
    return updated;
  }
}
/** Fresh in-memory backend for an isolated test runtime. */
export function createMemoryBackend(): OwBackend {
  return new MemoryBackend();
}
