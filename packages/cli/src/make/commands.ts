// Artisan-style make:* generators as first-class commands (ADR-0133).

import { defineCommand, KwivaError, type CommandContext } from "@kwivajs/core";

import { MAKE_KINDS, type MakeKind } from "./registry";
import { applyMake, type MakeOptions } from "./run";

const COMPANION_FLAGS =
  "{--m|migration} {--f|factory} {--s|seeder} {--c|controller} {--p|policy} {--all}";
const BASE_FLAGS = "{--force} {--dry-run} {--check} {--test} {--module=}";

function makeSignature(kind: string, extra = ""): string {
  return `make:${kind} {name?} ${BASE_FLAGS}${extra.length > 0 ? ` ${extra}` : ""}`.trim();
}

function optionsOf(ctx: CommandContext): MakeOptions {
  const module = ctx.options["module"];
  return {
    ...(typeof module === "string" && module.length > 0 ? { module } : {}),
    force: ctx.options["force"] === true,
    dryRun: ctx.options["dry-run"] === true || ctx.options["check"] === true,
    test: ctx.options["test"] === true,
    all: ctx.options["all"] === true,
    migration: ctx.options["migration"] === true,
    factory: ctx.options["factory"] === true,
    seeder: ctx.options["seeder"] === true,
    controller: ctx.options["controller"] === true,
    policy: ctx.options["policy"] === true,
    ask: (question) => ctx.input.ask(question),
  };
}

function nameOf(ctx: CommandContext): string | undefined {
  const name = ctx.args["name"];
  return typeof name === "string" && name.trim().length > 0 ? name : undefined;
}

function commandFor(kind: MakeKind) {
  const model = kind === "model";
  return defineCommand({
    signature: makeSignature(kind, model ? COMPANION_FLAGS : ""),
    description: `Scaffold a ${kind}`,
    handle: async (ctx) => {
      const code = await applyMake(
        process.cwd(),
        `make:${kind}`,
        nameOf(ctx),
        optionsOf(ctx),
        ctx.io
      );
      if (code !== 0)
        throw new KwivaError("BAD_REQUEST", `kwiva make:${kind} failed`);
    },
  });
}

export const makeCommands = [
  ...MAKE_KINDS.map(commandFor),
  defineCommand({
    signature:
      "make:module {name?} {--force} {--dry-run} {--check} {--test} {--all}",
    description: "Scaffold a feature module tree",
    handle: async (ctx) => {
      const code = await applyMake(
        process.cwd(),
        "make:module",
        nameOf(ctx),
        optionsOf(ctx),
        ctx.io
      );
      if (code !== 0) {
        throw new KwivaError("BAD_REQUEST", "kwiva make:module failed");
      }
    },
  }),
  defineCommand({
    signature: makeSignature("crud", COMPANION_FLAGS),
    description: "Scaffold a model with all companion artifacts",
    handle: async (ctx) => {
      const code = await applyMake(
        process.cwd(),
        "make:crud",
        nameOf(ctx),
        { ...optionsOf(ctx), all: true },
        ctx.io
      );
      if (code !== 0)
        throw new KwivaError("BAD_REQUEST", "kwiva make:crud failed");
    },
  }),
];
