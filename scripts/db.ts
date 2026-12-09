import "dotenv/config";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { mkdirSync } from "node:fs";
import * as schema from "../src/db/schema";

export function scriptDb() {
  const url = process.env.DATABASE_URL || "file:./data/wasla.db";
  if (url.startsWith("file:")) mkdirSync("data", { recursive: true });
  const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN || undefined });
  return { db: drizzle(client, { schema }), client };
}
