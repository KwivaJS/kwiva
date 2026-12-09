// Shared builder context for the migration op factories.
//
// `makeSchema` owns the queues; each op group fills them without knowing the
// transaction/connection details beyond `db` and the probed `engine`.

import type { AnyDb } from "../runner";
import type { EngineInfo } from "../capability";
import type { QueueEntry } from "../phases";
import type { Schema } from "./sql";

export interface OpBuildContext {
  readonly schema: Schema;
  readonly db: AnyDb;
  readonly engine?: EngineInfo;
  readonly queue: QueueEntry[];
  readonly postCommit: QueueEntry[];
}
