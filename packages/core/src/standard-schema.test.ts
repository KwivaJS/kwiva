import { describe, expect, test } from "bun:test";

import { getDotPath, issuesToFields, SchemaError } from "./standard-schema";

describe("standard schema helpers", () => {
  test("getDotPath flattens string and number segments", () => {
    expect(getDotPath({ message: "bad", path: ["user", "tags", 0] })).toBe(
      "user.tags.0"
    );
    expect(getDotPath({ message: "bad" })).toBeNull();
  });

  test("issuesToFields groups messages by dot path", () => {
    const fields = issuesToFields([
      { message: "required", path: ["invoiceId"] },
      { message: "too small", path: ["amount"] },
      { message: "form error" },
    ]);
    expect(fields).toEqual({
      invoiceId: ["required"],
      amount: ["too small"],
      _: ["form error"],
    });
  });

  test("SchemaError carries the original issues", () => {
    const issues = [{ message: "required", path: ["name"] }];
    const error = new SchemaError(issues);
    expect(error.issues).toEqual(issues);
    expect(error.message).toBe("required");
  });
});
