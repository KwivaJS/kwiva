// useCan — React tests (JSX-free; .test.ts files stay outside the engine seal).

import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import {
  AbilitiesProvider,
  getAmbientAbilities,
  setAmbientAbilities,
  useCan,
} from "./use-can";

try {
  await GlobalRegistrator.register();
} catch {
  // Sibling test files share the bun:test module registry — happy-dom may
  // already be registered (same guard as use-session.test.ts).
}
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function Probe({
  ability,
  onResult,
}: {
  ability: string;
  onResult: (value: boolean) => void;
}): null {
  onResult(useCan(ability));
  return null;
}

async function renderAbility(
  ability: string,
  abilities?: Record<string, boolean>
): Promise<boolean> {
  let seen = false;
  const root: Root = createRoot(document.createElement("div"));
  const probe = createElement(Probe, {
    ability,
    onResult: (value: boolean) => {
      seen = value;
    },
  });
  const tree =
    abilities === undefined
      ? probe
      : createElement(AbilitiesProvider, { abilities, children: probe });
  await act(async () => {
    root.render(tree);
  });
  root.unmount();
  return seen;
}

describe("useCan", () => {
  test("unseeded abilities read as false", async () => {
    setAmbientAbilities({});
    expect(await renderAbility("posts.publish")).toBe(false);
  });

  test("reads the ambient map", async () => {
    setAmbientAbilities({ "posts.publish": true });
    try {
      expect(await renderAbility("posts.publish")).toBe(true);
      expect(await renderAbility("posts.delete")).toBe(false);
    } finally {
      setAmbientAbilities({});
    }
  });

  test("context beats ambient; explicit prop beats context", async () => {
    setAmbientAbilities({ "posts.publish": false });
    try {
      expect(
        await renderAbility("posts.publish", { "posts.publish": true })
      ).toBe(true);
    } finally {
      setAmbientAbilities({});
    }
  });

  test("ambient map round-trips", () => {
    setAmbientAbilities({ a: true });
    expect(getAmbientAbilities()).toEqual({ a: true });
    setAmbientAbilities({});
    expect(getAmbientAbilities()).toEqual({});
  });
});
