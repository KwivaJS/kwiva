// M4 regressions: SSR documents (root + scoped layouts), the JSON envelope
// for soft navigation, page-level auth injection, and `notFound()`.

import { afterEach, describe, expect, test } from "bun:test";

import { authed, boot, bootWithUser, login, teardown } from "./harness";

const html = (init: RequestInit = {}): RequestInit => ({
  ...init,
  headers: { accept: "text/html", ...init.headers },
});

const envelope = (init: RequestInit = {}): RequestInit => ({
  ...init,
  headers: { accept: "application/json", ...init.headers },
});

const jsonBody = (body: unknown, init: RequestInit = {}): RequestInit => ({
  ...init,
  headers: { "content-type": "application/json", ...init.headers },
  body: JSON.stringify(body),
});

afterEach(async () => {
  await teardown();
});

describe("pages", () => {
  test("anonymous home renders the root layout and the sign-in link", async () => {
    const { server } = await boot();
    const res = await server.handle(new Request("http://localhost/", html()));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    const body = await res.text();
    expect(body).toContain('id="root"');
    expect(body).toContain("Kwiva Todos");
    expect(body).toContain("Sign in");
    expect(body).toContain("/__kwiva/client.js");
    expect(body).toContain("__KWIVA__");
  });

  test("authenticated home renders counts and todo links", async () => {
    const { booted, session } = await bootWithUser();
    const created = await booted.server.handle(
      new Request(
        "http://localhost/todos",
        authed(jsonBody({ title: "Rendered" }, { method: "POST" }), session)
      )
    );
    const todo = (await created.json()) as { id: string };

    const res = await booted.server.handle(
      new Request("http://localhost/", authed(html(), session))
    );
    const body = await res.text();
    // React's SSR inserts `<!-- -->` between interpolated text nodes.
    expect(body).toMatch(/1(<!-- -->\s*)?open/);
    expect(body).toContain(`/todos/${todo.id}`);
    expect(body).toContain("Rendered");
    expect(body).not.toContain("Sign in to see your board");
  });

  test("JSON clients get the envelope instead of a document", async () => {
    const { booted, session } = await bootWithUser();
    await booted.server.handle(
      new Request(
        "http://localhost/todos",
        authed(jsonBody({ title: "Envelope" }, { method: "POST" }), session)
      )
    );

    const res = await booted.server.handle(
      new Request("http://localhost/", authed(envelope(), session))
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    const payload = (await res.json()) as {
      component: string;
      url: string;
      props: {
        authed: boolean;
        todos: Array<{ title: string }>;
        counts: { total: number; open: number; done: number };
      };
    };
    expect(payload.component).toBe("/");
    expect(payload.url).toBe("/");
    expect(payload.props.authed).toBe(true);
    expect(payload.props.counts).toEqual({ total: 1, open: 1, done: 0 });
    expect(payload.props.todos.map((todo) => todo.title)).toEqual(["Envelope"]);
  });

  test("the login page renders a form and redirects signed-in visitors", async () => {
    const { booted, session } = await bootWithUser("visitor@example.com");

    const anonymous = await booted.server.handle(
      new Request("http://localhost/login", html())
    );
    expect(anonymous.status).toBe(200);
    const body = await anonymous.text();
    expect(body).toContain('name="email"');
    expect(body).toContain('name="password"');

    const signedIn = await booted.server.handle(
      new Request("http://localhost/login", authed(html(), session))
    );
    expect(signedIn.status).toBe(302);
    expect(signedIn.headers.get("location")).toBe("/");
    await signedIn.arrayBuffer().catch(() => undefined);
  });

  test("the account page requires auth and renders the scoped layout", async () => {
    const { booted, session } = await bootWithUser("account@example.com");

    const anonymous = await booted.server.handle(
      new Request("http://localhost/account", html())
    );
    expect(anonymous.status).toBe(302);
    expect(anonymous.headers.get("location")).toBe("/login");
    await anonymous.arrayBuffer().catch(() => undefined);

    const res = await booted.server.handle(
      new Request("http://localhost/account", authed(html(), session))
    );
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("Account");
    expect(body).toContain(session.user.email);
    expect(body).toContain('data-authenticated="true"');
  });

  test("todo detail is policy-scoped and unknown routes 404", async () => {
    const { booted, session } = await bootWithUser("owner@example.com");
    const intruder = await login(booted, "nosy@example.com");

    const created = await booted.server.handle(
      new Request(
        "http://localhost/todos",
        authed(jsonBody({ title: "Owner only" }, { method: "POST" }), session)
      )
    );
    const todo = (await created.json()) as { id: string };

    const mine = await booted.server.handle(
      new Request(`http://localhost/todos/${todo.id}`, authed(html(), session))
    );
    expect(mine.status).toBe(200);
    const body = await mine.text();
    expect(body).toContain("Owner only");
    expect(body).toContain("Open");

    const theirs = await booted.server.handle(
      new Request(`http://localhost/todos/${todo.id}`, authed(html(), intruder))
    );
    expect(theirs.status).toBe(404);
    await theirs.arrayBuffer().catch(() => undefined);

    const missing = await booted.server.handle(
      new Request(
        "http://localhost/todos/0192f0a0-0000-7000-8000-000000000000",
        authed(html(), session)
      )
    );
    expect(missing.status).toBe(404);
    await missing.arrayBuffer().catch(() => undefined);

    const noPage = await booted.server.handle(
      new Request("http://localhost/nope", html())
    );
    expect(noPage.status).toBe(404);
    await noPage.arrayBuffer().catch(() => undefined);
  });
});
