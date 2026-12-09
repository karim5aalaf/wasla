import "server-only";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";

type DB = LibSQLDatabase<typeof schema> & { $client: Client };

const globalForDb = globalThis as unknown as { __waslaDb?: DB };

function create(): DB {
  const url = process.env.DATABASE_URL || "file:./data/wasla.db";
  const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN || undefined });
  return drizzle(client, { schema });
}

// Reuse one connection across hot reloads in development
const reuse = process.env.NODE_ENV === "development";
export const db: DB = (reuse && globalForDb.__waslaDb) || create();
if (reuse) globalForDb.__waslaDb = db;

export { schema };
