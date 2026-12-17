// Pivot write API on manyToMany handles: attach / detach / sync / toggle,
// with the pivot's extra columns typed through `withPivot`; and pivot reads:
// eager loads attach the pivot row under `pivot` on every related instance.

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
  ALL_CONTRACT_FIXTURES,
  Activity,
  Label,
  Project,
} from "../fixtures/relations-contract";
import { setupTestDb, teardownTestDb, truncateAll } from "../helpers";

const TENANT = "00000000-0000-4000-8000-00000000000a";

const idOf = (instance: unknown): string => (instance as { id: string }).id;

type LoadedRow = { id: string; pivot?: Record<string, unknown> };

const labelsOf = (instance: unknown): LoadedRow[] =>
  (instance as { labels: LoadedRow[] }).labels;

describe("relations · pivot writes", () => {
  beforeAll(async () => {
    await setupTestDb([...ALL_CONTRACT_FIXTURES]);
    await sql`ALTER TABLE label_project ADD COLUMN position integer`.execute(
      getDb()
    );
    await sql`CREATE TABLE IF NOT EXISTS labelables (
      labelable_type text NOT NULL,
      labelable_id uuid NOT NULL,
      label_id uuid NOT NULL,
      position integer,
      PRIMARY KEY (labelable_type, labelable_id, label_id)
    )`.execute(getDb());
  });
  beforeEach(truncateAll);
  beforeEach(async () => {
    await sql`TRUNCATE labelables`.execute(getDb());
  });
  afterAll(teardownTestDb);

  async function makeProject() {
    return Project.create({ title: "P", tenantId: TENANT } as never);
  }

  async function makeLabel(name: string) {
    return Label.create({ name, tenantId: TENANT } as never);
  }

  async function pivotRows() {
    return (await getDb()
      .selectFrom("label_project")
      .selectAll()
      .orderBy("label_id")
      .execute()) as Array<Record<string, unknown>>;
  }

  test("attach writes the pair plus the typed pivot payload", async () => {
    const project = await makeProject();
    const label = await makeLabel("a");
    await project.labels.attach(idOf(label), { position: 5 });
    const rows = await pivotRows();
    expect(rows.length).toBe(1);
    expect(rows[0]?.["project_id"]).toBe(idOf(project));
    expect(rows[0]?.["label_id"]).toBe(idOf(label));
    expect(rows[0]?.["position"]).toBe(5);
  });

  test("the inverse manyToMany handle writes the same pivot", async () => {
    const project = await makeProject();
    const label = await makeLabel("inverse");
    await label.projects.attach(idOf(project));
    const rows = await pivotRows();
    expect(rows[0]?.["project_id"]).toBe(idOf(project));
    expect(rows[0]?.["label_id"]).toBe(idOf(label));
  });

  test("attach is idempotent on the pair", async () => {
    const project = await makeProject();
    const label = await makeLabel("a");
    await project.labels.attach(idOf(label));
    await project.labels.attach(idOf(label));
    expect((await pivotRows()).length).toBe(1);
  });

  test("detach removes selected pairs and returns the count", async () => {
    const project = await makeProject();
    const first = await makeLabel("a");
    const second = await makeLabel("b");
    await project.labels.attach([idOf(first), idOf(second)]);
    expect(await project.labels.detach(idOf(first))).toBe(1);
    const rows = await pivotRows();
    expect(rows.length).toBe(1);
    expect(rows[0]?.["label_id"]).toBe(idOf(second));
  });

  test("detach() clears every pair of the parent", async () => {
    const project = await makeProject();
    await project.labels.attach([
      idOf(await makeLabel("a")),
      idOf(await makeLabel("b")),
    ]);
    expect(await project.labels.detach()).toBe(2);
    expect((await pivotRows()).length).toBe(0);
  });

  test("sync attaches, updates and detaches to match the ids", async () => {
    const project = await makeProject();
    const kept = await makeLabel("kept");
    const added = await makeLabel("added");
    await project.labels.attach(idOf(kept), { position: 1 });
    const result = await project.labels.sync([idOf(kept), idOf(added)], {
      position: 9,
    });
    expect(result).toEqual({
      attached: [idOf(added)],
      detached: [],
      updated: [idOf(kept)],
    });
    const rows = await pivotRows();
    expect(rows.map((row) => row["position"])).toEqual([9, 9]);
    const removed = await project.labels.sync([idOf(added)]);
    expect(removed).toEqual({
      attached: [],
      detached: [idOf(kept)],
      updated: [],
    });
    expect((await pivotRows()).length).toBe(1);
  });

  test("toggle flips each pair", async () => {
    const project = await makeProject();
    const label = await makeLabel("a");
    const on = await project.labels.toggle(idOf(label));
    expect(on).toEqual({ attached: [idOf(label)], detached: [] });
    const off = await project.labels.toggle(idOf(label));
    expect(off).toEqual({ attached: [], detached: [idOf(label)] });
    expect((await pivotRows()).length).toBe(0);
  });

  test("pivot writes on an unsaved instance fail clearly", async () => {
    const draft = new Project({ title: "draft" } as never);
    await expect(
      (
        draft as unknown as {
          labels: { attach(id: string): Promise<void> };
        }
      ).labels.attach("00000000-0000-4000-8000-000000000001")
    ).rejects.toThrow(/unsaved/);
  });

  test("eager loading attaches the pivot row to every related instance", async () => {
    const project = await makeProject();
    const first = await makeLabel("first");
    const second = await makeLabel("second");
    await project.labels.attach(idOf(first), { position: 3 });
    await project.labels.attach(idOf(second), { position: 7 });

    const loaded = await Project.with("labels").findOrFail(idOf(project));
    const labels = labelsOf(loaded);
    const positions = new Map(
      labels.map((label) => [label.id, label.pivot?.["position"]])
    );
    expect(positions.get(idOf(first))).toBe(3);
    expect(positions.get(idOf(second))).toBe(7);
    // The whole pivot row is attached, FK columns included.
    for (const label of labels) {
      expect(label.pivot?.["project_id"]).toBe(idOf(project));
      expect(label.pivot?.["label_id"]).toBe(label.id);
    }
  });

  test("a shared target keeps per-parent pivot values as separate objects", async () => {
    const firstProject = await makeProject();
    const secondProject = await makeProject();
    const shared = await makeLabel("shared");
    await firstProject.labels.attach(idOf(shared), { position: 1 });
    await secondProject.labels.attach(idOf(shared), { position: 2 });

    const projects = await Project.whereIn("id", [
      idOf(firstProject),
      idOf(secondProject),
    ])
      .with("labels")
      .get();
    const byProject = new Map(
      projects.map((project) => [idOf(project), labelsOf(project)])
    );
    const firstLabel = byProject.get(idOf(firstProject))?.[0];
    const secondLabel = byProject.get(idOf(secondProject))?.[0];
    expect(firstLabel?.id).toBe(idOf(shared));
    expect(secondLabel?.id).toBe(idOf(shared));
    expect(firstLabel?.pivot?.["position"]).toBe(1);
    expect(secondLabel?.pivot?.["position"]).toBe(2);
    expect(firstLabel).not.toBe(secondLabel);
  });

  test("morphToMany eager loading attaches the pivot row too", async () => {
    const activity = await Activity.create({} as never);
    const label = await makeLabel("morph");
    await getDb()
      .insertInto("labelables")
      .values({
        labelable_type: "Activity",
        labelable_id: idOf(activity),
        label_id: idOf(label),
        position: 4,
      })
      .execute();

    const loaded = await Activity.with("labels").findOrFail(idOf(activity));
    const labels = labelsOf(loaded);
    expect(labels[0]?.id).toBe(idOf(label));
    expect(labels[0]?.pivot?.["position"]).toBe(4);
    expect(labels[0]?.pivot?.["labelable_type"]).toBe("Activity");
    expect(labels[0]?.pivot?.["labelable_id"]).toBe(idOf(activity));
  });
});
