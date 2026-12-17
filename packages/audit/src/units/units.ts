// Additive units for boot: the single audit table plus its retention job.
// Panel merges these into its internal units; a framework boot seam can mount
// them independently once the `audit` config section is wired.

import { defineJob } from "@kwivajs/jobs";

import { pruneAudit } from "../runtime";
import { auditModel } from "../store";

export interface AuditUnits {
  models: object[];
  jobs: object[];
}

let pruneJob: object | undefined;

/** The queued retention job (stable identity, created once). */
export function auditPruneJob(): object {
  pruneJob ??= defineJob({
    name: "audit.prune",
    handler: async () => {
      await pruneAudit();
    },
  });
  return pruneJob;
}

/** Models and jobs the audit feature contributes to an app. */
export function auditUnits(): AuditUnits {
  return { models: [auditModel()], jobs: [auditPruneJob()] };
}
