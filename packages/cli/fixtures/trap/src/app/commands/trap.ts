import { defineCommand } from "@kwiva/cli";

export const TrapCommand = defineCommand({
  signature: "trap",
  description: "Register a signal handler during a run",
  handle: (ctx) => {
    ctx.trap([15], () => {});
  },
});
