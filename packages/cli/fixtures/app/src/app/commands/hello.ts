import { defineCommand } from "@kwivajs/cli";

export const HelloCommand = defineCommand({
  signature: "hello {name=world} {--loud : Shout}",
  description: "Say hello",
  handle: (ctx) => {
    process.env["KWIVA_TEST_COMMAND"] = JSON.stringify({
      name: ctx.args["name"],
      loud: ctx.options["loud"],
    });
  },
});

export const notACommand = { note: "plain exports are ignored" };
