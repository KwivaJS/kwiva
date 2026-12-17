import { describe, expect, test } from "bun:test";

import { searchAcross, validateSearchConfig } from "../index";
import { searchAcross as implementationSearchAcross } from "./search-across";
import { validateSearchConfig as implementationValidate } from "./search-config";

describe("@kwivajs/data search surface", () => {
  test("exports the search implementations from the package barrel", () => {
    expect(searchAcross).toBe(implementationSearchAcross);
    expect(validateSearchConfig).toBe(implementationValidate);
  });
});
