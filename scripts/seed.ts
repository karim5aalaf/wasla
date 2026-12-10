/**
 * Fills the database with the demo store (see src/lib/demo-store.ts).
 *
 *   npm run db:seed            only fills an empty database
 *   npm run db:seed -- --reset wipes everything first
 */
import { loadDemoStore } from "../src/lib/demo-store";
import { scriptDb } from "./db";

const { db, client } = scriptDb();

loadDemoStore(db, { reset: process.argv.includes("--reset"), log: (line) => console.log(line) })
  .then(() => client.close())
  .catch((e) => {
    console.error(e);
    client.close();
    process.exit(1);
  });
