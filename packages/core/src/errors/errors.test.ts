import { describe, expect, test } from "bun:test";

import {
  KwivaError,
  NotFoundError,
  ForbiddenError,
  ConflictError,
  ValidationError,
  error,
  codeForStatus,
  normalizeError,
  statusForCode,
} from "../index";

describe("KwivaError taxonomy", () => {
  test("carries a stable code", () => {
    const err = new KwivaError("NOT_FOUND", "missing");
    expect(err.code).toBe("NOT_FOUND");
    expect(err.message).toBe("missing");
    expect(err.name).toBe("KwivaError");
  });

  test("convenience classes fix their code", () => {
    expect(new NotFoundError().code).toBe("NOT_FOUND");
    expect(new ForbiddenError().code).toBe("FORBIDDEN");
    expect(new ConflictError().code).toBe("CONFLICT");
    expect(new ValidationError().code).toBe("VALIDATION");
  });

  test("carries requestId, fields, and cause", () => {
    const cause = new Error("root");
    const err = new KwivaError("INTERNAL", "boom", {
      requestId: "r-1",
      fields: { field: "x" },
      cause,
    });
    expect(err.requestId).toBe("r-1");
    expect(err.fields).toEqual({ field: "x" });
    expect(err.cause).toBe(cause);
  });

  test("is an Error instance", () => {
    expect(new KwivaError("BAD_REQUEST", "bad") instanceof Error).toBe(true);
  });

  test("error() helper builds a KwivaError", () => {
    const err = error("VALIDATION", "bad input");
    expect(err).toBeInstanceOf(KwivaError);
    expect(err.code).toBe("VALIDATION");
  });
});

describe("canonical error contract", () => {
  test("maps codes and statuses in both directions", () => {
    expect(statusForCode("FORBIDDEN")).toBe(403);
    expect(statusForCode("UNKNOWN")).toBe(500);
    expect(codeForStatus(404)).toBe("NOT_FOUND");
    expect(codeForStatus(599)).toBe("INTERNAL");
    expect(codeForStatus(500)).toBe("INTERNAL");
    expect(codeForStatus(503)).toBe("STORAGE_UNAVAILABLE");
  });

  test("normalizes thrown and serialized errors", () => {
    expect(
      normalizeError(new KwivaError("NOT_FOUND", "missing"))
    ).toMatchObject({ code: "NOT_FOUND", message: "missing", status: 404 });
    expect(
      normalizeError({
        error: { code: "VALIDATION", message: "bad", fields: { a: ["x"] } },
      })
    ).toMatchObject({ code: "VALIDATION", status: 422 });
    expect(normalizeError(undefined, 400)).toMatchObject({
      code: "INTERNAL",
      status: 400,
    });
  });
});
