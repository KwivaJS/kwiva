// Row preparation shared by the insert action: defaults, tenant scope and
// write hooks applied to every row before it reaches the driver.

import type { BoundModel } from "../../model/define-model";
import type { ModelEventMeta } from "../../model/hooks";
import { fireHooks } from "../../model/hooks";
import { filterInput, prepareWrite, stampDefaults } from "../../model/instance";
import { tenantFieldOf } from "../../model/concerns/partition";

/** Apply defaults, tenant scope and write hooks to each row before insert. */
export async function prepareInsertRows(
  bound: BoundModel,
  rows: Array<Record<string, unknown>>,
  tenant: string | undefined,
  identity: string,
  meta: ModelEventMeta
): Promise<Array<Record<string, unknown>>> {
  const tenantField = tenantFieldOf(bound.ir);
  const prepared: Array<Record<string, unknown>> = [];
  for (const row of rows) {
    const data = prepareWrite(bound, filterInput(bound, row));
    stampDefaults(bound, data);
    if (bound.ir.options.timestamps) {
      const now = new Date();
      if (data["createdAt"] === undefined) data["createdAt"] = now;
      data["updatedAt"] = now;
    }
    if (tenant !== undefined && tenantField !== undefined) {
      data[tenantField] = tenant;
    }
    await fireHooks(bound.hooks, "beforeSave", {}, data, identity, meta);
    await fireHooks(bound.hooks, "beforeCreate", {}, data, identity, meta);
    prepared.push(data);
  }
  return prepared;
}
