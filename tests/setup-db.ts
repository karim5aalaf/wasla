import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";

/** Point the app at a fresh SQLite file before any app module is imported. */
export function setupTestDatabase(name: string) {
  const dir = path.resolve("data", "test");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name}.db`);
  for (const f of [file, `${file}-wal`, `${file}-shm`]) rmSync(f, { force: true });
  process.env.DATABASE_URL = `file:${file.replace(/\\/g, "/")}`;
  process.env.APP_SECRET = "test-secret-test-secret-test-secret-1234";
  process.env.UPLOAD_DIR = path.join(dir, "uploads");
}

export async function migrateAndSeed() {
  const { migrate } = await import("drizzle-orm/libsql/migrator");
  const { db, schema } = await import("@/db");
  await migrate(db, { migrationsFolder: "./drizzle" });
  await db.insert(schema.products).values([
    {
      sku: "W-DRESS",
      name: "Satin Wrap Dress",
      category: "Women",
      type: "Dresses",
      price: 89,
      sizes: ["S", "M", "L"],
      colors: ["Black", "Emerald"],
      stock: 2,
      description: "Evening dress in satin",
      imageUrl: "/demo/products/satin-wrap-dress.jpg",
    },
    { sku: "A-BELT", name: "Leather Belt", category: "Accessories", type: "Belts", price: 39, sizes: ["90", "95"], colors: ["Black"], stock: 10 },
    { sku: "T-WATCH", name: "Noir Chronograph", category: "Watches", type: "Watches", price: 149, sizes: [], colors: [], stock: 0 },
  ]);
  return { db, schema };
}
