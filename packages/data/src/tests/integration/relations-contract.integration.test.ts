// Relations contract: pivot plans apply target scopes, per-relation eager
// constraints, and nested eager loading under morphTo.

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { sql } from "../../dialect/kysely";
import { getDb } from "../../runtime";
import {
  Activity,
  ALL_CONTRACT_FIXTURES,
  Label,
  Note,
  Project,
  Task,
  Workspace,
} from "../fixtures/relations-contract";
import { setupTestDb, teardownTestDb, truncateAll } from "../helpers";

const TENANT_A = "00000000-0000-4000-8000-00000000000a";
const TENANT_B = "00000000-0000-4000-8000-00000000000b";

const idOf = (instance: unknown): string => (instance as { id: string }).id;
const list = <T>(value: unknown): T[] => value as T[];

describe("relations · contract", () => {
  beforeAll(async () => {
    await setupTestDb([...ALL_CONTRACT_FIXTURES]);
    await sql`CREATE TABLE IF NOT EXISTS labelables (
      labelable_type text NOT NULL,
      labelable_id uuid NOT NULL,
      label_id uuid NOT NULL,
      PRIMARY KEY (labelable_type, labelable_id, label_id)
    )`.execute(getDb());
  });
  beforeEach(async () => {
    await truncateAll();
    await sql`TRUNCATE TABLE labelables`.execute(getDb());
  });
  afterAll(teardownTestDb);

  async function seedProject(): Promise<string> {
    const project = await Project.create({
      title: "P",
      tenantId: TENANT_A,
    } as never);
    const projectId = idOf(project);
    const trashed = await Task.create({
      title: "trashed",
      tenantId: TENANT_A,
      projectId,
    } as never);
    await Task.create({
      title: "alive",
      tenantId: TENANT_A,
      projectId,
    } as never);
    await Task.create({
      title: "foreign",
      tenantId: TENANT_B,
      projectId,
    } as never);
    await trashed.delete();
    return projectId;
  }

  async function makeLabel(
    name: string,
    tenantId: string,
    trashed = false
  ): Promise<string> {
    const label = await Label.create({ name, tenantId } as never);
    if (trashed) await label.delete();
    return idOf(label);
  }

  async function link(projectId: string, labelIds: string[]): Promise<void> {
    await getDb()
      .insertInto("label_project")
      .values(labelIds.map((label_id) => ({ project_id: projectId, label_id })))
      .execute();
  }

  async function linkMorph(
    activityId: string,
    labelIds: string[]
  ): Promise<void> {
    await getDb()
      .insertInto("labelables")
      .values(
        labelIds.map((label_id) => ({
          labelable_type: "Activity",
          labelable_id: activityId,
          label_id,
        }))
      )
      .execute();
  }

  test("direct relation: eager load, has and withCount agree", async () => {
    const projectId = await seedProject();
    const loaded = await Project.tenant(TENANT_A)
      .with("tasks")
      .where("id", projectId)
      .firstOrFail();
    const titles = list<{ title: string }>(
      (loaded as unknown as { tasks: unknown }).tasks
    ).map((task) => task.title);
    expect(titles).toEqual(["alive"]);
    const counted = await Project.tenant(TENANT_A)
      .withCount("tasks")
      .where("id", projectId)
      .firstOrFail();
    expect((counted as unknown as { tasksCount: number }).tasksCount).toBe(1);
    expect(
      await Project.tenant(TENANT_A).where("id", projectId).has("tasks").count()
    ).toBe(1);
  });

  test("pivot relation: eager load, has and withCount agree", async () => {
    const project = await Project.create({
      title: "P",
      tenantId: TENANT_A,
    } as never);
    const projectId = idOf(project);
    const keepId = await makeLabel("keep", TENANT_A);
    const trashedId = await makeLabel("trashed", TENANT_A, true);
    const foreignId = await makeLabel("foreign", TENANT_B);
    await link(projectId, [keepId, trashedId, foreignId]);

    const loaded = await Project.tenant(TENANT_A)
      .with("labels")
      .where("id", projectId)
      .firstOrFail();
    const names = list<{ name: string }>(
      (loaded as unknown as { labels: unknown }).labels
    ).map((label) => label.name);
    expect(names).toEqual(["keep"]);
    const counted = await Project.tenant(TENANT_A)
      .withCount("labels")
      .where("id", projectId)
      .firstOrFail();
    expect((counted as unknown as { labelsCount: number }).labelsCount).toBe(1);
    expect(
      await Project.tenant(TENANT_A)
        .where("id", projectId)
        .has("labels")
        .count()
    ).toBe(1);
  });

  test("pivot has() ignores pivots whose target is trashed or foreign", async () => {
    const project = await Project.create({
      title: "OnlyBad",
      tenantId: TENANT_A,
    } as never);
    const projectId = idOf(project);
    const trashedId = await makeLabel("trashed", TENANT_A, true);
    const foreignId = await makeLabel("foreign", TENANT_B);
    await link(projectId, [trashedId, foreignId]);
    expect(
      await Project.tenant(TENANT_A)
        .where("id", projectId)
        .has("labels")
        .count()
    ).toBe(0);
    const counted = await Project.tenant(TENANT_A)
      .withCount("labels")
      .where("id", projectId)
      .firstOrFail();
    expect((counted as unknown as { labelsCount: number }).labelsCount).toBe(0);
    const loaded = await Project.tenant(TENANT_A)
      .with("labels")
      .where("id", projectId)
      .firstOrFail();
    expect(list((loaded as unknown as { labels: unknown }).labels)).toEqual([]);
  });

  test("whereHas filters a pivot relation's target", async () => {
    const project = await Project.create({
      title: "P",
      tenantId: TENANT_A,
    } as never);
    const projectId = idOf(project);
    await link(projectId, [
      await makeLabel("keep", TENANT_A),
      await makeLabel("other", TENANT_A),
    ]);
    const found = await Project.tenant(TENANT_A)
      .whereHas("labels", (q) => q.where("name", "keep"))
      .get();
    expect(found.length).toBe(1);
  });

  test("morphToMany plan applies target tenant + soft-delete", async () => {
    const activity = await Activity.create({} as never);
    const activityId = idOf(activity);
    await linkMorph(activityId, [
      await makeLabel("keep", TENANT_A),
      await makeLabel("gone", TENANT_A, true),
      await makeLabel("foreign", TENANT_B),
    ]);
    const loaded = await Activity.tenant(TENANT_A)
      .with("labels")
      .where("id", activityId)
      .firstOrFail();
    const names = list<{ name: string }>(
      (loaded as unknown as { labels: unknown }).labels
    ).map((label) => label.name);
    expect(names).toEqual(["keep"]);
    const counted = await Activity.tenant(TENANT_A)
      .withCount("labels")
      .where("id", activityId)
      .firstOrFail();
    expect((counted as unknown as { labelsCount: number }).labelsCount).toBe(1);
    expect(
      await Activity.tenant(TENANT_A)
        .where("id", activityId)
        .has("labels")
        .count()
    ).toBe(1);
  });

  test("per-relation eager constraints filter the loaded set", async () => {
    const projectId = await seedProject();
    const loaded = await Project.tenant(TENANT_A)
      .with("tasks", (q) => q.where("title", "alive"))
      .where("id", projectId)
      .firstOrFail();
    const titles = list<{ title: string }>(
      (loaded as unknown as { tasks: unknown }).tasks
    ).map((task) => task.title);
    expect(titles).toEqual(["alive"]);
  });

  test("per-relation constraints can re-include trashed rows", async () => {
    const projectId = await seedProject();
    const loaded = await Project.tenant(TENANT_A)
      .with("tasks", (q) => q.withTrashed())
      .where("id", projectId)
      .firstOrFail();
    const titles = list<{ title: string }>(
      (loaded as unknown as { tasks: unknown }).tasks
    )
      .map((task) => task.title)
      .sort();
    expect(titles).toEqual(["alive", "trashed"]);
  });

  test("per-relation constraints apply to pivot targets", async () => {
    const project = await Project.create({
      title: "P",
      tenantId: TENANT_A,
    } as never);
    const projectId = idOf(project);
    await link(projectId, [
      await makeLabel("keep", TENANT_A),
      await makeLabel("other", TENANT_A),
    ]);
    const loaded = await Project.tenant(TENANT_A)
      .with("labels", (q) => q.where("name", "keep"))
      .where("id", projectId)
      .firstOrFail();
    const names = list<{ name: string }>(
      (loaded as unknown as { labels: unknown }).labels
    ).map((label) => label.name);
    expect(names).toEqual(["keep"]);
  });

  test("nested eager constraints apply at their depth", async () => {
    const workspace = await Workspace.create({
      name: "W",
      tenantId: TENANT_A,
    } as never);
    const workspaceId = idOf(workspace);
    const project = await Project.create({
      title: "P",
      tenantId: TENANT_A,
      workspaceId,
    } as never);
    const projectId = idOf(project);
    await Task.create({
      title: "keep",
      tenantId: TENANT_A,
      projectId,
    } as never);
    await Task.create({
      title: "drop",
      tenantId: TENANT_A,
      projectId,
    } as never);
    const loaded = await Workspace.tenant(TENANT_A)
      .with("projects.tasks", (q) => q.where("title", "keep"))
      .where("id", workspaceId)
      .firstOrFail();
    const projects = list<{ tasks: Array<{ title: string }> }>(
      (loaded as unknown as { projects: unknown }).projects
    );
    expect(projects.length).toBe(1);
    expect(projects[0]?.tasks.map((task) => task.title)).toEqual(["keep"]);
  });

  test("nested eager loading under morphTo loads for every type", async () => {
    const project = await Project.create({
      title: "P",
      tenantId: TENANT_A,
    } as never);
    const label = await Label.create({
      name: "L",
      tenantId: TENANT_A,
    } as never);
    await Note.create({
      body: "on project",
      projectId: idOf(project),
    } as never);
    await Note.create({ body: "on label", labelId: idOf(label) } as never);
    const onProject = await Activity.create({
      subjectId: idOf(project),
      subjectType: "Project",
    } as never);
    const onLabel = await Activity.create({
      subjectId: idOf(label),
      subjectType: "Label",
    } as never);
    const activities = await Activity.with("subject.notes").get();
    const byId = new Map(activities.map((row) => [idOf(row), row]));
    const projectSubject = (
      byId.get(idOf(onProject)) as unknown as {
        subject: { notes: Array<{ body: string }> };
      }
    ).subject;
    const labelSubject = (
      byId.get(idOf(onLabel)) as unknown as {
        subject: { notes: Array<{ body: string }> };
      }
    ).subject;
    expect(projectSubject.notes.map((note) => note.body)).toEqual([
      "on project",
    ]);
    expect(labelSubject.notes.map((note) => note.body)).toEqual(["on label"]);
  });

  test("constraints on morphTo throw a clear documented error", () => {
    expect(() => Activity.with("subject", (q) => q.where("id", "x"))).toThrow(
      /morphTo/
    );
  });
});
