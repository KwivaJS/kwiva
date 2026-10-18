// M3→M6 regressions at the HTTP edge: contracts, owner scoping, ambient
// authorization, and the export batch — all under real auth (session cookie).

import { afterEach, describe, expect, test } from "bun:test";

import {
  authed,
  bootWithUser,
  login,
  sessionCookieOf,
  teardown,
} from "./harness";

interface TodoRow {
  id: string;
  title: string;
  done: boolean;
  ownerId: string;
}

const json = (body: unknown, init: RequestInit = {}): RequestInit => ({
  ...init,
  headers: { "content-type": "application/json", ...init.headers },
  body: JSON.stringify(body),
});

afterEach(async () => {
  await teardown();
});

describe("todos HTTP API", () => {
  test("CRUD round-trips with filters and summary", async () => {
    const { booted, session } = await bootWithUser();

    const createdRes = await booted.server.handle(
      new Request(
        "http://localhost/todos",
        authed(json({ title: "Write tests" }, { method: "POST" }), session)
      )
    );
    expect(createdRes.status).toBe(201);
    const created = (await createdRes.json()) as TodoRow;
    expect(created).toMatchObject({
      title: "Write tests",
      done: false,
      ownerId: session.user.id,
    });

    const listRes = await booted.server.handle(
      new Request("http://localhost/todos", authed({}, session))
    );
    expect(listRes.status).toBe(200);
    expect(((await listRes.json()) as TodoRow[]).map((row) => row.id)).toEqual([
      created.id,
    ]);

    const openRes = await booted.server.handle(
      new Request("http://localhost/todos?filter=open", authed({}, session))
    );
    expect(((await openRes.json()) as TodoRow[]).length).toBe(1);
    const doneEmptyRes = await booted.server.handle(
      new Request("http://localhost/todos?filter=done", authed({}, session))
    );
    expect(((await doneEmptyRes.json()) as TodoRow[]).length).toBe(0);

    const patchRes = await booted.server.handle(
      new Request(
        `http://localhost/todos/${created.id}`,
        authed(json({ done: true }, { method: "PATCH" }), session)
      )
    );
    expect(patchRes.status).toBe(200);
    expect(((await patchRes.json()) as TodoRow).done).toBe(true);

    const doneRes = await booted.server.handle(
      new Request("http://localhost/todos?filter=done", authed({}, session))
    );
    expect(((await doneRes.json()) as TodoRow[]).length).toBe(1);

    const summaryRes = await booted.server.handle(
      new Request("http://localhost/todos/summary", authed({}, session))
    );
    expect(summaryRes.status).toBe(200);
    expect(await summaryRes.json()).toEqual({ total: 1, open: 0, done: 1 });

    // Reads of one todo are owned by the `/todos/:id` page; JSON clients get
    // its envelope instead of a document.
    const showRes = await booted.server.handle(
      new Request(
        `http://localhost/todos/${created.id}`,
        authed({ headers: { accept: "application/json" } }, session)
      )
    );
    expect(showRes.status).toBe(200);
    const envelope = (await showRes.json()) as {
      component: string;
      props: { todo: TodoRow };
    };
    expect(envelope.component).toBe("/todos/:id");
    expect(envelope.props.todo.id).toBe(created.id);

    const deleteRes = await booted.server.handle(
      new Request(
        `http://localhost/todos/${created.id}`,
        authed({ method: "DELETE" }, session)
      )
    );
    expect(deleteRes.status).toBe(204);
    await deleteRes.arrayBuffer().catch(() => undefined);

    const goneRes = await booted.server.handle(
      new Request(`http://localhost/todos/${created.id}`, authed({}, session))
    );
    expect(goneRes.status).toBe(404);
  });

  test("rejects anonymous access and invalid payloads", async () => {
    const { booted, session } = await bootWithUser();

    const anonymous = await booted.server.handle(
      new Request(
        "http://localhost/todos",
        json({ title: "x" }, { method: "POST" })
      )
    );
    expect(anonymous.status).toBe(401);
    await anonymous.arrayBuffer().catch(() => undefined);

    const missingTitle = await booted.server.handle(
      new Request(
        "http://localhost/todos",
        authed(json({}, { method: "POST" }), session)
      )
    );
    expect(missingTitle.status).toBe(422);

    const tooLong = await booted.server.handle(
      new Request(
        "http://localhost/todos",
        authed(json({ title: "x".repeat(201) }, { method: "POST" }), session)
      )
    );
    expect(tooLong.status).toBe(422);

    const badFilter = await booted.server.handle(
      new Request("http://localhost/todos?filter=maybe", authed({}, session))
    );
    expect(badFilter.status).toBe(422);
  });

  test("owner scoping denies cross-user reads and writes", async () => {
    const { booted, session } = await bootWithUser("owner@example.com");
    const intruder = await login(booted, "intruder@example.com");

    const createdRes = await booted.server.handle(
      new Request(
        "http://localhost/todos",
        authed(json({ title: "Private" }, { method: "POST" }), session)
      )
    );
    const created = (await createdRes.json()) as TodoRow;

    const intruderListRes = await booted.server.handle(
      new Request("http://localhost/todos", authed({}, intruder))
    );
    expect(await intruderListRes.json()).toEqual([]);

    // Single reads live on the page, which conceals another owner's row as a
    // 404 (the write routes below are API routes and answer 403).
    const showRes = await booted.server.handle(
      new Request(`http://localhost/todos/${created.id}`, authed({}, intruder))
    );
    expect(showRes.status).toBe(404);
    await showRes.arrayBuffer().catch(() => undefined);

    const patchRes = await booted.server.handle(
      new Request(
        `http://localhost/todos/${created.id}`,
        authed(json({ done: true }, { method: "PATCH" }), intruder)
      )
    );
    expect(patchRes.status).toBe(403);
    await patchRes.arrayBuffer().catch(() => undefined);

    const deleteRes = await booted.server.handle(
      new Request(
        `http://localhost/todos/${created.id}`,
        authed({ method: "DELETE" }, intruder)
      )
    );
    expect(deleteRes.status).toBe(403);
    await deleteRes.arrayBuffer().catch(() => undefined);
  });

  test("export runs the batch job for the authenticated owner", async () => {
    const { booted, session } = await bootWithUser();
    await booted.server.handle(
      new Request(
        "http://localhost/todos",
        authed(json({ title: "One" }, { method: "POST" }), session)
      )
    );

    const exportRes = await booted.server.handle(
      new Request(
        "http://localhost/todos/export",
        authed({ method: "POST" }, session)
      )
    );
    expect(exportRes.status).toBe(200);
    expect(await exportRes.json()).toEqual({ dispatched: 1 });
  });

  test("session cookie is issued on login and cleared on logout", async () => {
    const { booted, session } = await bootWithUser("cookie@example.com");

    const meRes = await booted.server.handle(
      new Request("http://localhost/session", authed({}, session))
    );
    expect(meRes.status).toBe(200);
    const me = (await meRes.json()) as { user: { id: string } | null };
    expect(me.user?.id).toBe(session.user.id);

    const logoutRes = await booted.server.handle(
      new Request(
        "http://localhost/auth/logout",
        authed({ method: "POST" }, session)
      )
    );
    expect(logoutRes.status).toBe(200);
    const cleared = sessionCookieOf(logoutRes);
    expect(cleared).not.toBe("");
    await logoutRes.arrayBuffer().catch(() => undefined);

    const afterRes = await booted.server.handle(
      new Request("http://localhost/todos", authed({}, session))
    );
    expect(afterRes.status).toBe(401);
    await afterRes.arrayBuffer().catch(() => undefined);
  });
});
