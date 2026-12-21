import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

type Database = PostgresJsDatabase<typeof schema>;
let sqlClient: ReturnType<typeof postgres> | undefined;
let database: Database | undefined;

export function getDb(): Database {
  if (database) return database;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not configured. Copy .env.example to .env.local.");
  sqlClient = postgres(url, {
    max: Number(process.env.DB_POOL_SIZE ?? 5),
    idle_timeout: 20,
    connect_timeout: 10,
    // postgres-js exposes interactive transactions required by SELECT ... FOR UPDATE
    // in preview/place-order. neon-http is request/stateless oriented and cannot
    // provide the same multi-statement transaction semantics for this workflow.
    prepare: false
  });
  database = drizzle({ client: sqlClient, schema });
  return database;
}

export function getSqlClient(): ReturnType<typeof postgres> {
  getDb();
  if (!sqlClient) throw new Error("Database client failed to initialize.");
  return sqlClient;
}
