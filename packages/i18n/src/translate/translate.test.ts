import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { initI18n, resetI18n, runWithLocale } from "../runtime";
import {
  choice,
  hasTranslation,
  trans,
  translate,
  translator,
  __,
} from "./translate";

const catalogs = {
  en: {
    "messages.welcome": "Hello :name",
    "messages.apples": { one: "One apple", other: ":count apples" },
    "messages.only.en": "English only",
  },
  ru: {
    "messages.welcome": "Privet :name",
    "messages.apples": {
      one: ":count yabloko",
      few: ":count yabloka",
      many: ":count yablok",
      other: ":count yabloka",
    },
  },
};

beforeEach(async () => {
  await initI18n(
    { default: "en", supported: ["en", "ru"], fallback: "en" },
    { catalogs }
  );
});

afterEach(() => resetI18n());

describe("translation", () => {
  test("interpolates :name placeholders", () => {
    expect(__("messages.welcome", { name: "Ada" })).toBe("Hello Ada");
    expect(trans("messages.welcome", { name: "Ada" })).toBe("Hello Ada");
  });

  test("leaves unknown placeholders untouched", () => {
    expect(__("messages.welcome")).toBe("Hello :name");
  });

  test("selects English plural categories", () => {
    expect(__("messages.apples", { count: 1 })).toBe("One apple");
    expect(__("messages.apples", { count: 3 })).toBe("3 apples");
    expect(choice("messages.apples", 1)).toBe("One apple");
  });

  test("selects Russian plural categories", () => {
    expect(runWithLocale("ru", () => __("messages.apples", { count: 1 }))).toBe(
      "1 yabloko"
    );
    expect(runWithLocale("ru", () => __("messages.apples", { count: 3 }))).toBe(
      "3 yabloka"
    );
    expect(runWithLocale("ru", () => __("messages.apples", { count: 5 }))).toBe(
      "5 yablok"
    );
  });

  test("walks requested → fallback → default", async () => {
    expect(translate("messages.only.en", {}, "ru")).toBe("English only");
    await initI18n(
      { default: "en", supported: ["en", "ru"], fallback: "ru" },
      { catalogs }
    );
    expect(translate("messages.welcome", { name: "Ada" }, "de")).toBe(
      "Privet Ada"
    );
  });

  test("returns the key and reports once when missing", async () => {
    const missing: string[] = [];
    await initI18n(
      { default: "en" },
      { catalogs, onMissing: (event) => missing.push(event.key) }
    );
    expect(__("nope.key")).toBe("nope.key");
    expect(__("nope.key")).toBe("nope.key");
    expect(missing).toEqual(["nope.key"]);
  });

  test("hasTranslation checks an exact locale or the active chain", () => {
    expect(hasTranslation("messages.only.en", "en")).toBe(true);
    expect(hasTranslation("messages.only.en", "ru")).toBe(false);
    expect(runWithLocale("ru", () => hasTranslation("messages.only.en"))).toBe(
      true
    );
  });

  test("canonicalizes explicit locale tags", () => {
    expect(translate("messages.welcome", { name: "Ada" }, "RU")).toBe(
      "Privet Ada"
    );
    expect(hasTranslation("messages.welcome", "RU")).toBe(true);
  });

  test("translator binds a locale", () => {
    const bound = translator("ru");
    expect(bound("messages.welcome", { name: "Ada" })).toBe("Privet Ada");
    expect(
      runWithLocale("ru", () =>
        translator()("messages.welcome", { name: "Ada" })
      )
    ).toBe("Privet Ada");
  });
});
