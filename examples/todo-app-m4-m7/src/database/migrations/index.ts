import { createTodos } from "./0001_create_todos";

/** Ordered migrations (the M8 CLI discovers this folder; today, explicit). */
export const migrations = [createTodos];
