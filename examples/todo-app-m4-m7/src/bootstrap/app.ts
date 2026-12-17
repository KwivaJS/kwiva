import { defineApp } from "@kwivajs/core";

// The app definition (`defineApp`, ADR-0013/0014). Units in the default
// folders are discovered from disk; this record carries only additive,
// out-of-tree registrations (none in this example).
export const app = defineApp({ name: "todo-app-m4-m7" });
