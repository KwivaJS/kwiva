import { defineCommand } from "@kwiva/cli";

export const HelloCommand = defineCommand({
  name: "hello",
  description: "Say hello",
  options: {
    name: { type: "option", description: "Who to greet", default: "world" },
    loud: { type: "flag", description: "Shout" },
  },
  handler: (options) => {
    process.env["KWIVA_TEST_COMMAND"] = JSON.stringify(options);
  },
});

export const notACommand = { note: "plain exports are ignored" };
