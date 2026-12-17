// `kwiva make:lang` and `kwiva lang:list` (W1b i18n).
//
// Catalogs are plain folders under `src/lang/<locale>/<namespace>.ts`; they are
// loaded by `@kwivajs/i18n` at boot, not discovered as app units.

import { defineCommand, type CommandDefinition } from "@kwivajs/core";
import { bunExists, bunJoinPath, bunWriteText } from "@kwivajs/core/bun-native";

const root = (): string => process.cwd();
const LANG_ROOT = "src/lang";

/** Loose BCP 47 shape: `en`, `pt-BR`, `zh_Hant`. */
const LOCALE = /^[a-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})*$/;

/** Write a starter catalog; refuses to overwrite unless `force`. */
export async function makeLangCommand(
  appRoot: string,
  locale: string,
  force = false
): Promise<string> {
  const normalized = locale.trim();
  if (!LOCALE.test(normalized)) {
    throw new TypeError(
      `locale must be a BCP 47 tag like "en" or "pt-BR" (got "${locale}")`
    );
  }
  const relative = `${LANG_ROOT}/${normalized}/messages.ts`;
  const path = bunJoinPath(appRoot, relative);
  if ((await bunExists(path)) && !force) {
    throw new TypeError(`${relative} already exists (use --force)`);
  }
  await bunWriteText(
    path,
    `// ${normalized} message catalog.\nexport default {\n  welcome: "Welcome",\n};\n`
  );
  return relative;
}

/** Locales that have a catalog folder, sorted. */
export async function langListCommand(appRoot: string): Promise<string[]> {
  const dir = bunJoinPath(appRoot, LANG_ROOT);
  try {
    const locales = new Set<string>();
    for await (const entry of new Bun.Glob("*/*.ts").scan({ cwd: dir })) {
      locales.add(entry.replace(/\\/g, "/").split("/")[0]!);
    }
    return [...locales].sort();
  } catch {
    return [];
  }
}

export const langCommands: ReadonlyArray<CommandDefinition> = [
  defineCommand({
    signature: "make:lang {locale} {--force}",
    description: "Create a message catalog for a locale",
    handle: async (ctx) => {
      const written = await makeLangCommand(
        root(),
        String(ctx.args["locale"]),
        ctx.options["force"] === true
      );
      ctx.io.success(`created ${written}`);
    },
  }),
  defineCommand({
    signature: "lang:list {--json}",
    description: "List locales with message catalogs",
    handle: async (ctx) => {
      const locales = await langListCommand(root());
      if (ctx.options["json"] === true) ctx.io.line(JSON.stringify(locales));
      else for (const locale of locales) ctx.io.line(locale);
    },
  }),
];
