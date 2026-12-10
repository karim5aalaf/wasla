import { beforeAll, describe, expect, it, vi } from "vitest";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import { setupTestDatabase } from "./setup-db";

// A public demo with small limits, so the tests can reach them
setupTestDatabase("demo");
process.env.DEMO_MODE = "true";
process.env.DEMO_MESSAGES_PER_DAY = "6";
process.env.DEMO_VISITOR_MESSAGES_PER_HOUR = "3";

// Each test says which visitor (IP address) is asking
let visitor = "198.51.100.1";
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": `${visitor}, 10.0.0.1` }),
  cookies: async () => ({ get: () => undefined }),
}));

let m: {
  db: typeof import("@/db").db;
  schema: typeof import("@/db").schema;
  limits: typeof import("@/lib/demo-limits");
  demoStore: typeof import("@/lib/demo-store");
};

beforeAll(async () => {
  const { migrate } = await import("drizzle-orm/libsql/migrator");
  const { db, schema } = await import("@/db");
  await migrate(db, { migrationsFolder: "./drizzle" });
  m = { db, schema, limits: await import("@/lib/demo-limits"), demoStore: await import("@/lib/demo-store") };
});

async function count(table: SQLiteTable) {
  const { sql } = await import("drizzle-orm");
  const [row] = await m.db.select({ n: sql<number>`count(*)` }).from(table);
  return Number(row.n);
}

describe("public demo store", () => {
  it("loads the demo store, with the demo login as the owner", async () => {
    expect(await m.demoStore.loadDemoStore(m.db)).toBe(true);
    expect(await count(m.schema.products)).toBe(41);
    expect(await count(m.schema.conversations)).toBe(18);
    expect(await count(m.schema.orders)).toBe(15);
    const owner = await m.db.query.users.findFirst({ where: (u, { eq }) => eq(u.role, "owner") });
    expect(owner?.email).toBe("demo@wasla.app");
    // Without reset it never overwrites a store that already has data
    expect(await m.demoStore.loadDemoStore(m.db)).toBe(false);
  });

  it("the daily reset removes what visitors changed and gives the same store back", async () => {
    const { eq } = await import("drizzle-orm");
    await m.db.delete(m.schema.knowledge);
    await m.db.update(m.schema.products).set({ name: "Changed by a visitor" });
    const firstOrder = (await m.db.query.orders.findFirst({ orderBy: (o, { asc }) => asc(o.id) }))!;

    expect(await m.demoStore.loadDemoStore(m.db, { reset: true })).toBe(true);
    expect(await count(m.schema.products)).toBe(41);
    expect(await count(m.schema.knowledge)).toBe(7);
    expect(await m.db.query.products.findFirst({ where: eq(m.schema.products.name, "Changed by a visitor") })).toBeUndefined();
    const again = (await m.db.query.orders.findFirst({ orderBy: (o, { asc }) => asc(o.id) }))!;
    expect([again.number, again.customerName, again.total]).toEqual([firstOrder.number, firstOrder.customerName, firstOrder.total]);
  });
});

describe("public demo AI limits", () => {
  async function customerMessage() {
    const { getOrCreateConversation } = await import("@/lib/store");
    const { recordIncoming } = await import("@/lib/messaging");
    const { conversation } = await getOrCreateConversation(`2019${Math.floor(Math.random() * 1e8)}`, "simulator", "Visitor");
    await recordIncoming(conversation.id, "Hi");
  }

  it("lets each visitor send a few messages per hour, then explains the limit", async () => {
    visitor = "198.51.100.7";
    for (let i = 0; i < 3; i++) expect(await m.limits.demoAiLimit()).toBeNull();
    expect(await m.limits.demoAiLimit()).toMatch(/demo limit of 3 messages per hour/);
    // Someone else is not affected
    visitor = "198.51.100.8";
    expect(await m.limits.demoAiLimit()).toBeNull();
  });

  it("stops everyone once the day's total is reached, to protect the shared AI key", async () => {
    visitor = "198.51.100.9";
    const before = await m.limits.messagesLast24h();
    for (let i = before; i < 6; i++) await customerMessage();
    expect(await m.limits.messagesLast24h()).toBeGreaterThanOrEqual(6);
    expect(await m.limits.demoAiLimit()).toMatch(/limit for today/);
  });
});
