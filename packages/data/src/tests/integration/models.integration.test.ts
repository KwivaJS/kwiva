// Model instance integration tests — create/save/update/delete, dirty
// checking, hooks, scopes, soft deletes, timestamps, tenant scoping,
// mass assignment, and serialization.

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { defineModel } from "../../model/define-model";
import { bindModelName } from "../../model/register";
import { ALL_FIXTURES, Post, User } from "../fixtures/models";
import { setupTestDb, teardownTestDb, truncateAll } from "../helpers";

interface QueryBuilderLike {
  tenant(id: string): QueryBuilderLike;
  create(v: unknown): Promise<unknown>;
  get(): Promise<unknown[]>;
}

describe("model instances", () => {
  beforeAll(async () => {
    await setupTestDb([...ALL_FIXTURES]);
  });
  beforeEach(truncateAll);
  afterAll(teardownTestDb);

  test("new + save() persists and stamps id/timestamps", async () => {
    const post = new Post({ title: "Fresh" });
    expect((post as unknown as { id: unknown }).id).toBeUndefined();
    await post.save();
    const id = (post as unknown as { id: string }).id;
    expect(typeof id).toBe("string");
    expect(
      (post as unknown as { createdAt: unknown }).createdAt
    ).toBeInstanceOf(Date);
    expect((await Post.find(id)) === null).toBe(false);
  });

  test("instance update() + save() persists dirty fields only", async () => {
    const post = await Post.create({ title: "Original" } as never);
    post.title = "Changed";
    expect(post.isDirty()).toBe(true);
    expect(post.isDirty((f) => f.title)).toBe(true);
    expect(post.isClean((f) => f.views)).toBe(true);
    await post.save();
    expect(post.isDirty()).toBe(false);
    expect(post.wasChanged((f) => f.title)).toBe(true);
    // Originals sync on save (Eloquent): getOriginal returns saved values.
    expect(post.getOriginal((f) => f.title)).toBe("Changed");
    expect(
      (
        (await Post.findOrFail(
          (post as unknown as { id: string }).id
        )) as unknown as { title: string }
      ).title
    ).toBe("Changed");
  });

  test("update() shorthand assigns and saves", async () => {
    const post = await Post.create({ title: "A" } as never);
    await post.update({ title: "B" });
    expect(post.title).toBe("B");
  });

  test("delete() soft-deletes when softDelete is on", async () => {
    const post = await Post.create({ title: "Gone" } as never);
    const id = (post as unknown as { id: string }).id;
    expect(await post.delete()).toBe(true);
    expect(await Post.find(id)).toBeNull();
    expect(post.trashed).toBe(true);
    // Default scope hides trashed; withTrashed/onlyTrashed reveal.
    expect(await Post.where((f) => f.title, "Gone").count()).toBe(0);
    expect(
      await Post.withTrashed()
        .where((f) => f.title, "Gone")
        .count()
    ).toBe(1);
    expect(
      await Post.onlyTrashed()
        .where((f) => f.title, "Gone")
        .count()
    ).toBe(1);
    await post.restore();
    expect(await Post.find(id)).not.toBeNull();
    await post.forceDelete();
    expect(
      await Post.withTrashed()
        .where((f) => f.title, "Gone")
        .count()
    ).toBe(0);
  });

  test("hooks fire on create (beforeCreate derivation)", async () => {
    const Slugged = defineModel(
      (f) => ({ id: f.id(), title: f.string(), slug: f.string().optional() }),
      {}
    );
    Slugged.hook("beforeCreate", (_ctx, data) => {
      const row = data as Record<string, unknown>;
      if (row["slug"] == null && typeof row["title"] === "string") {
        row["slug"] = (row["title"] as string)
          .toLowerCase()
          .replace(/\s+/g, "-");
      }
    });
    bindModelName("Slugged", Slugged);
    const { syncSchema } = await import("../helpers");
    await syncSchema();
    const row = await Slugged.create({ title: "Hello World" });
    expect((row as unknown as { slug: string }).slug).toBe("hello-world");
  });

  test("scopes chain (`Post.published().recent()`) ", async () => {
    await Post.create({ title: "Pub", published: true } as never);
    await Post.create({ title: "Draft" } as never);
    expect((await Post.published().get()).length).toBe(1);
    const recent = await Post.published().recent().get();
    expect(recent.length).toBe(1);
  });

  test("tenantField auto-scopes reads and stamps writes", async () => {
    const Project = defineModel(
      (f) => ({ id: f.id(), name: f.string(), tenantId: f.uuid() }),
      { tenantField: "tenantId" }
    );
    bindModelName("Project", Project);
    const { syncSchema } = await import("../helpers");
    await syncSchema();
    const acme = crypto.randomUUID();
    const other = crypto.randomUUID();
    const scoped = Project as unknown as {
      tenant(id: string): QueryBuilderLike;
    };
    await scoped.tenant(acme).create({ name: "A" });
    await scoped.tenant(other).create({ name: "B" });
    expect((await scoped.tenant(acme).get()).length).toBe(1);
    // Cross-tenant reads are invisible.
    expect((await scoped.tenant(crypto.randomUUID()).get()).length).toBe(0);
  });

  test("fillable/guarded enforce mass assignment", async () => {
    const Guarded = defineModel(
      (f) => ({
        id: f.id(),
        title: f.string(),
        admin: f.boolean().default(false),
      }),
      {
        guarded: ["admin"],
      }
    );
    bindModelName("Guarded", Guarded);
    const { syncSchema } = await import("../helpers");
    await syncSchema();
    const row = await Guarded.create({ title: "T", admin: true } as never);
    expect((row as unknown as { admin: boolean }).admin).toBe(false);
  });

  test("toJSON honors hidden/visible/appends", async () => {
    const Secret = defineModel(
      (f) => ({
        id: f.id(),
        title: f.string(),
        password: f.string().optional(),
      }),
      {
        hidden: ["password"],
        appends: ["shouty"],
        computed: { shouty: (row) => `${row["title"]}`.toUpperCase() },
      }
    );
    bindModelName("Secret", Secret);
    const { syncSchema } = await import("../helpers");
    await syncSchema();
    const row = await Secret.create({ title: "hi", password: "x" });
    const json = row.toJSON();
    expect(json["password"]).toBeUndefined();
    expect(json["shouty"]).toBe("HI");
    expect(json["title"]).toBe("hi");
  });

  test("insert() bulk-inserts", async () => {
    await Post.insert([{ title: "One" }, { title: "Two" }] as never);
    expect(await Post.count()).toBe(2);
  });

  test("optimisticLock rejects a stale save and bumps the version", async () => {
    const Versioned = defineModel(
      (f) => ({
        id: f.id(),
        title: f.string(),
        version: f.integer().default(0),
      }),
      { optimisticLock: "version" }
    );
    bindModelName("Versioned", Versioned);
    const { syncSchema } = await import("../helpers");
    await syncSchema();

    const created = await Versioned.create({ title: "v0" });
    expect(created.version).toBe(0);
    const id = created.id;
    const first = await Versioned.findOrFail(id);
    const second = await Versioned.findOrFail(id);

    first.title = "first";
    await first.save();
    expect(first.version).toBe(1);

    second.title = "second";
    await expect(second.save()).rejects.toMatchObject({ code: "CONFLICT" });

    const fresh = await Versioned.findOrFail(id);
    fresh.title = "fresh";
    await fresh.save();
    expect(fresh.version).toBe(2);

    // Deletes are guarded too: a stale instance must not remove the row.
    const staleDelete = await Versioned.findOrFail(id);
    fresh.title = "winner";
    await fresh.save();
    await expect(staleDelete.delete()).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  test("a save with nothing to write skips the after hooks", async () => {
    const Blank = defineModel(
      (f) => ({ id: f.id(), title: f.string(), note: f.string().optional() }),
      {}
    );
    bindModelName("Blank", Blank);
    const { syncSchema } = await import("../helpers");
    await syncSchema();

    const row = await Blank.create({ title: "t", note: "n" });
    const fired: string[] = [];
    Blank.hook("afterUpdate", () => {
      fired.push("afterUpdate");
    });
    Blank.hook("afterSave", () => {
      fired.push("afterSave");
    });

    // Same value: nothing is dirty.
    row.title = "t";
    await row.save();
    // Unset: dirty (`note: undefined`) but nothing reaches SQL.
    row.note = undefined;
    await row.save();

    expect(fired).toEqual([]);
  });

  test("User model creates and lists", async () => {
    await User.create({ name: "Ada", email: "ada@x.dev" });
    expect(await User.count()).toBe(1);
  });
});
