// useForm error mapping: a normalized client error maps as-is; wire-shaped
// values normalize once; non-validation failures stay undefined (and throw).

import { describe, expect, test } from "bun:test";

import { formErrorsFrom } from "./hooks/use-form";
import { ClientRequestError } from "./route-codec";

describe("formErrorsFrom", () => {
  test("an already-normalized client error maps without re-normalizing", () => {
    const failure = new ClientRequestError("VALIDATION", "Invalid post", 422, {
      fields: { title: ["must not be blank"], tags: "invalid" },
    });
    expect(formErrorsFrom(failure)).toEqual({
      title: ["must not be blank"],
      tags: ["invalid"],
    });
  });

  test("a wire-shaped error is normalized once", () => {
    expect(
      formErrorsFrom({
        error: {
          code: "VALIDATION",
          message: "Invalid post",
          fields: { title: ["too short"] },
        },
        status: 422,
      })
    ).toEqual({ title: ["too short"] });
  });

  test("non-validation failures map to undefined", () => {
    expect(formErrorsFrom(new Error("boom"))).toBeUndefined();
    expect(
      formErrorsFrom(new ClientRequestError("INTERNAL", "boom", 500))
    ).toBeUndefined();
  });
});
