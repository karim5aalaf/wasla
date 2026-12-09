import { migrate } from "drizzle-orm/libsql/migrator";
import { scriptDb } from "./db";

async function main() {
  const { db, client } = scriptDb();
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("✓ Database is up to date");
  client.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
