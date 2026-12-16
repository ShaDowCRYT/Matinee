import type { Database } from "./client.js";

export type TransactionClient = Parameters<Parameters<Database["transaction"]>[0]>[0];

export async function runInTransaction<T>(
  db: Database,
  work: (tx: TransactionClient) => Promise<T>,
): Promise<T> {
  return db.transaction((tx) => work(tx));
}
