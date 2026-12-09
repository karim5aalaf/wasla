import "server-only";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";

type DB = LibSQLDatabase<typeof schema> & { $client: Client };

const globalForDb = globalThis as unknown as { __waslaClient?: Client };

function connect(): Client {
  const url = process.env.DATABASE_URL || "file:./data/wasla.db";
  return createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN || undefined });
}

// In development, keep one connection across hot reloads, but always rebuild the
// query layer so it uses the current schema (new columns, tables).
const reuse = process.env.NODE_ENV === "development";
const client = (reuse && globalForDb.__waslaClient) || connect();
if (reuse) globalForDb.__waslaClient = client;

export const db: DB = drizzle(client, { schema });

export { schema };
