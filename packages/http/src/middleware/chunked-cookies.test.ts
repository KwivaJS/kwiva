import { describe, expect, test } from "bun:test";

import {
  deleteChunkedCookie,
  getChunkedCookie,
  setChunkedCookie,
  type CookieRecord,
} from "./chunked-cookies";

const LONG = "kwiva-chunked-cookie-value-".repeat(12);

function collect(): { headers: string[]; sink: (header: string) => void } {
  const headers: string[] = [];
  return {
    headers,
    sink: (header) => {
      headers.push(header);
    },
  };
}

describe("chunked cookies", () => {
  test("stores a small value in one cookie and reads it back", () => {
    const cookies: CookieRecord = {};
    const { headers, sink } = collect();
    setChunkedCookie(cookies, sink, "session", "abc");
    expect(headers).toHaveLength(1);
    expect(headers[0]).toStartWith("session=");
    expect(cookies["session"]).toBe("abc");
    expect(getChunkedCookie(cookies, "session")).toBe("abc");
  });

  test("chunks a large value and reassembles it", () => {
    const cookies: CookieRecord = {};
    const { headers } = collect();
    setChunkedCookie(cookies, headers, "session", LONG, { maxSize: 16 });
    const marker = cookies["session"] ?? "";
    expect(marker).toMatch(/^kwiva-chunked:\d+$/);
    const count = Number(marker.split(":")[1]);
    expect(count).toBeGreaterThan(1);
    expect(cookies["session.0"]).toBeDefined();
    expect(cookies[`session.${count - 1}`]).toBeDefined();
    expect(cookies[`session.${count}`]).toBeUndefined();
    expect(getChunkedCookie(cookies, "session")).toBe(LONG);
  });

  test("round-trips unicode values", () => {
    const cookies: CookieRecord = {};
    const { headers } = collect();
    const value = "héllo € 𝄞 世界";
    setChunkedCookie(cookies, headers, "u", value, { maxSize: 5 });
    expect(getChunkedCookie(cookies, "u")).toBe(value);
  });

  test("expires stale chunks before writing a smaller value", () => {
    const cookies: CookieRecord = {
      session: "kwiva-chunked:3",
      "session.0": "a",
      "session.1": "b",
      "session.2": "c",
    };
    const { headers } = collect();
    setChunkedCookie(cookies, headers, "session", "fresh");
    const expired = headers.filter((header) => header.startsWith("session."));
    expect(expired).toHaveLength(3);
    expect(expired.every((header) => header.includes("Max-Age=0"))).toBe(true);
    expect(cookies["session.0"]).toBeUndefined();
    expect(cookies["session.1"]).toBeUndefined();
    expect(cookies["session.2"]).toBeUndefined();
    expect(getChunkedCookie(cookies, "session")).toBe("fresh");
  });

  test("shrinking the chunk count clears the surplus chunks", () => {
    const cookies: CookieRecord = {};
    const { headers } = collect();
    setChunkedCookie(cookies, headers, "s", LONG, { maxSize: 8 });
    const before = Object.keys(cookies).length;
    expect(before).toBeGreaterThan(2);
    headers.length = 0;
    setChunkedCookie(cookies, headers, "s", LONG.slice(0, 10), {
      maxSize: 4096,
    });
    expect(
      Object.keys(cookies).filter((key) => key.startsWith("s."))
    ).toHaveLength(0);
    expect(headers.filter((header) => header.startsWith("s."))).toHaveLength(
      before - 1
    );
    expect(getChunkedCookie(cookies, "s")).toBe(LONG.slice(0, 10));
  });

  test("deletes the marker cookie and every chunk", () => {
    const cookies: CookieRecord = {};
    const { headers } = collect();
    setChunkedCookie(cookies, headers, "s", LONG, { maxSize: 8 });
    headers.length = 0;
    deleteChunkedCookie(cookies, headers, "s");
    expect(cookies["s"]).toBeUndefined();
    expect(getChunkedCookie(cookies, "s")).toBeUndefined();
    expect(headers.some((header) => header.startsWith("s="))).toBe(true);
    expect(headers.some((header) => header.startsWith("s.0="))).toBe(true);
    expect(headers.every((header) => header.includes("Max-Age=0"))).toBe(true);
  });

  test("writes the configured attributes on every cookie", () => {
    const cookies: CookieRecord = {};
    const { headers } = collect();
    setChunkedCookie(cookies, headers, "token", "v", {
      path: "/app",
      domain: "example.com",
      httpOnly: true,
      secure: true,
      sameSite: "Strict",
      maxAge: 60,
    });
    const header = headers[0] ?? "";
    expect(header).toContain("Path=/app");
    expect(header).toContain("Domain=example.com");
    expect(header).toContain("Max-Age=60");
    expect(header).toContain("SameSite=Strict");
    expect(header).toContain("Secure");
    expect(header).toContain("HttpOnly");
  });

  test("returns plain cookies unchanged and missing ones as undefined", () => {
    expect(getChunkedCookie({ other: "plain" }, "other")).toBe("plain");
    expect(getChunkedCookie({}, "other")).toBeUndefined();
  });

  test("returns undefined when a chunk is missing", () => {
    const cookies: CookieRecord = {
      s: "kwiva-chunked:2",
      "s.0": "abc",
    };
    expect(getChunkedCookie(cookies, "s")).toBeUndefined();
  });

  test("rejects impossible markers instead of looping", () => {
    const cookies: CookieRecord = { s: "kwiva-chunked:99", "s.0": "abc" };
    expect(getChunkedCookie(cookies, "s")).toBeUndefined();
  });

  test("validates the name and maxSize", () => {
    const cookies: CookieRecord = {};
    const { headers } = collect();
    expect(() => setChunkedCookie(cookies, headers, "", "v")).toThrow(
      TypeError
    );
    expect(() =>
      setChunkedCookie(cookies, headers, "s", "v", { maxSize: 0 })
    ).toThrow(RangeError);
  });
});
