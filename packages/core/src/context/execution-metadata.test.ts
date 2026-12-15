import { describe, expect, test } from "bun:test";

import { runWithAuth } from "./auth-als";
import {
  captureExecutionMetadata,
  currentExecutionMetadata,
  runWithExecutionMetadata,
  traceIdFromTraceparent,
} from "./execution-metadata";
import { runWithRequest } from "./request-als";
import { runWithTenant } from "./tenant-als";

const TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736";

function requestWith(headers: Record<string, string>): Request {
  return new Request("http://localhost/", { headers });
}

describe("captureExecutionMetadata", () => {
  test("is empty outside every scope", () => {
    expect(captureExecutionMetadata()).toEqual({});
  });

  test("captures tenant, user actor, request and trace ids", () => {
    const request = requestWith({
      "x-request-id": "req-1",
      "x-correlation-id": "corr-1",
      traceparent: `00-${TRACE_ID}-00f067aa0ba902b7-01`,
    });
    const metadata = runWithTenant({ tenantId: "acme" }, () =>
      runWithAuth({ user: { id: "user-1" } }, () =>
        runWithRequest(request, () => captureExecutionMetadata())
      )
    );
    expect(metadata).toEqual({
      tenantId: "acme",
      actor: { id: "user-1", type: "user" },
      correlationId: "corr-1",
      traceId: TRACE_ID,
      requestId: "req-1",
    });
  });

  test("falls back to the request id for correlation", () => {
    const metadata = runWithRequest(
      requestWith({ "x-request-id": "req-2" }),
      () => captureExecutionMetadata()
    );
    expect(metadata.correlationId).toBe("req-2");
    expect(metadata.traceId).toBeUndefined();
  });

  test("overrides win field by field", () => {
    const metadata = runWithTenant({ tenantId: "acme" }, () =>
      captureExecutionMetadata({
        tenantId: "other",
        actor: { id: "worker", type: "service" },
        causationId: "event-9",
      })
    );
    expect(metadata).toEqual({
      tenantId: "other",
      actor: { id: "worker", type: "service" },
      causationId: "event-9",
    });
  });
});

describe("traceIdFromTraceparent", () => {
  test("parses a valid traceparent", () => {
    expect(traceIdFromTraceparent(`00-${TRACE_ID}-00f067aa0ba902b7-01`)).toBe(
      TRACE_ID
    );
  });

  test("rejects malformed or missing values", () => {
    expect(traceIdFromTraceparent(undefined)).toBeUndefined();
    expect(traceIdFromTraceparent("garbage")).toBeUndefined();
    expect(
      traceIdFromTraceparent("00-short-00f067aa0ba902b7-01")
    ).toBeUndefined();
  });
});

describe("runWithExecutionMetadata", () => {
  test("scopes metadata and restores the outer value", () => {
    expect(currentExecutionMetadata()).toBeUndefined();
    runWithExecutionMetadata({ tenantId: "outer" }, () => {
      expect(currentExecutionMetadata()?.tenantId).toBe("outer");
      runWithExecutionMetadata({ tenantId: "inner" }, () => {
        expect(currentExecutionMetadata()?.tenantId).toBe("inner");
      });
      expect(currentExecutionMetadata()?.tenantId).toBe("outer");
    });
    expect(currentExecutionMetadata()).toBeUndefined();
  });
});
