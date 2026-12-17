// QUERY helpers (PAR-058): Accept-Query advertisement and Content-Type
// assertion (400 missing / 422 malformed / 415 unsupported).

import { describe, expect, test } from "bun:test";

import { appendAcceptQuery, requireQueryContentType } from "./query";

function queryRequest(contentType?: string): Request {
  return new Request("http://localhost/search", {
    method: "QUERY",
    ...(contentType === undefined
      ? {}
      : { headers: { "content-type": contentType } }),
  });
}

function thrownResponse(run: () => unknown): Response {
  try {
    run();
  } catch (thrown) {
    if (thrown instanceof Response) return thrown;
    throw thrown;
  }
  throw new Error("expected the helper to throw a Response");
}

describe("appendAcceptQuery", () => {
  test("appends to an existing Accept-Query list", () => {
    const headers = new Headers({ "accept-query": "application/json" });
    appendAcceptQuery(headers, [
      "application/sql",
      "application/x-www-form-urlencoded",
    ]);
    expect(headers.get("accept-query")).toBe(
      "application/json, application/sql, application/x-www-form-urlencoded"
    );
  });

  test("normalizes and de-duplicates media types", () => {
    const headers = new Headers();
    appendAcceptQuery(headers, "Application/JSON");
    appendAcceptQuery(headers, ["application/json", " application/sql "]);
    expect(headers.get("accept-query")).toBe(
      "application/json, application/sql"
    );
  });

  test("keeps the header absent for an empty list", () => {
    const headers = new Headers();
    appendAcceptQuery(headers, []);
    expect(headers.has("accept-query")).toBe(false);
  });

  test("returns the same Headers for chaining", () => {
    const headers = new Headers();
    expect(appendAcceptQuery(headers, "application/json")).toBe(headers);
  });
});

describe("requireQueryContentType", () => {
  test("returns the matched base media type (parameters ignored)", () => {
    expect(
      requireQueryContentType(queryRequest("application/json; charset=utf-8"), [
        "application/sql",
        "application/json",
      ])
    ).toBe("application/json");
  });

  test("400 when Content-Type is missing", () => {
    const res = thrownResponse(() =>
      requireQueryContentType(queryRequest(), ["application/json"])
    );
    expect(res.status).toBe(400);
    expect(res.headers.get("accept-query")).toBe("application/json");
  });

  test("422 when Content-Type is malformed", () => {
    const res = thrownResponse(() =>
      requireQueryContentType(queryRequest("not a media type"), [
        "application/json",
      ])
    );
    expect(res.status).toBe(422);
  });

  test("415 when the media type is not accepted", () => {
    const res = thrownResponse(() =>
      requireQueryContentType(queryRequest("text/plain"), [
        "application/sql",
        "application/json",
      ])
    );
    expect(res.status).toBe(415);
    expect(res.headers.get("accept-query")).toBe(
      "application/sql, application/json"
    );
  });
});
