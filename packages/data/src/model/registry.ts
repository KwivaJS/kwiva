// Model registry for relation-target suggestions (Kysely-style).
//
// Empty by default. Apps (or generated `.kwiva` types) augment it:
//
//   declare module "@kwivajs/data" {
//     interface ModelRegistry {
//       user: typeof User;
//       ticket: typeof Ticket;
//     }
//   }
//
// Relation targets then complete registered names while still accepting any
// string for models outside the registry (`string & {}` keeps the union wide).

/** App-augmentable map of model name -> model type. */
export interface ModelRegistry {}

/** A model name registered by the app. */
export type RegisteredModelName = Extract<keyof ModelRegistry, string>;

/**
 * A relation target: registered model names are suggested first, arbitrary
 * strings remain valid for unregistered models.
 */
export type ModelTarget = RegisteredModelName | (string & {});
