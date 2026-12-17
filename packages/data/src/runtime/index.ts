// @kwivajs/data — runtime domain: ambient db access, transactions, upsert.
export { getDb, transaction } from "./transaction";
export type { TransactionBackoff, TransactionOptions } from "./transaction";
export { db, upsert } from "./db";
