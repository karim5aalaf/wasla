import { beforeAll, describe, expect, it } from "vitest";
import { migrateAndSeed, setupTestDatabase } from "./setup-db";

setupTestDatabase("tools");

let mod: {
  db: Awaited<ReturnType<typeof migrateAndSeed>>["db"];
  schema: Awaited<ReturnType<typeof migrateAndSeed>>["schema"];
  store: typeof import("@/lib/store");
  tools: typeof import("@/lib/ai/tools");
  settings: typeof import("@/lib/settings");
};

beforeAll(async () => {
  const { db, schema } = await migrateAndSeed();
  mod = { db, schema, store: await import("@/lib/store"), tools: await import("@/lib/ai/tools"), settings: await import("@/lib/settings") };
});

async function context() {
  const { conversation, customer } = await mod.store.getOrCreateConversation("201000000099", "simulator", "Mona");
  const ctx = { conversation, customer, store: await mod.settings.getSettings("store"), photos: [], handoff: null, createdOrders: [] };
  return { ctx, run: mod.tools.makeExecutor(ctx) };
}

describe("product search", () => {
  it("finds by keywords, size and price", async () => {
    const r = await mod.store.searchProducts({ query: "black evening dress", size: "M", maxPrice: 100 });
    expect(r.map((p) => p.sku)).toEqual(["W-DRESS"]);
  });
  it("matches plurals and whole words only", async () => {
    expect(mod.store.stem("watches")).toBe("watch");
    expect(mod.store.stem("dresses")).toBe("dress");
    expect(mod.store.stem("accessories")).toBe("accessory");
    expect((await mod.store.searchProducts({ query: "watches" })).map((p) => p.sku)).toEqual(["T-WATCH"]);
    expect((await mod.store.searchProducts({ query: "dresses" })).map((p) => p.sku)).toEqual(["W-DRESS"]);
    // "men" must not match "Women"
    expect(await mod.store.searchProducts({ query: "men" })).toHaveLength(0);
  });

  it("respects filters", async () => {
    expect(await mod.store.searchProducts({ query: "dress", maxPrice: 50 })).toHaveLength(0);
    expect(await mod.store.searchProducts({ query: "chronograph", inStockOnly: true })).toHaveLength(0);
  });
});

describe("AI tools", () => {
  it("rejects invalid tool input instead of crashing", async () => {
    const { run } = await context();
    const out = JSON.parse(await run("quote_order", { items: [] }));
    expect(out.error).toMatch(/Invalid input/);
  });

  it("quotes a basket with delivery fee", async () => {
    const { run } = await context();
    const out = JSON.parse(await run("quote_order", { items: [{ sku: "W-DRESS", size: "m", color: "black", quantity: 1 }] }));
    expect(out.ok).toBe(true);
    expect(out.subtotal).toBe("$89");
    expect(out.delivery_fee).toBe("$3");
    expect(out.total).toBe("$92");
  });

  it("asks for a size when missing and refuses unavailable stock", async () => {
    const { run } = await context();
    expect(JSON.parse(await run("quote_order", { items: [{ sku: "W-DRESS", quantity: 1, color: "Black" }] })).error).toMatch(/needs a size/);
    expect(JSON.parse(await run("quote_order", { items: [{ sku: "W-DRESS", size: "M", color: "Black", quantity: 5 }] })).error).toMatch(/Only 2/);
    expect(JSON.parse(await run("quote_order", { items: [{ sku: "T-WATCH", quantity: 1 }] })).error).toMatch(/out of stock/);
  });

  it("creates an order, reserves stock and remembers the address; cancelling restores stock", async () => {
    const { ctx, run } = await context();
    const out = JSON.parse(
      await run("create_order", {
        items: [{ sku: "W-DRESS", size: "M", color: "Emerald", quantity: 1 }],
        customer_name: "Mona Adel",
        address: "15 Fouad St, apt 4",
        city: "Alexandria",
      }),
    );
    expect(out.ok).toBe(true);
    expect(out.order_number).toBe(1001);
    expect(ctx.createdOrders).toEqual([1001]);

    const { eq } = await import("drizzle-orm");
    const dress = await mod.db.query.products.findFirst({ where: eq(mod.schema.products.sku, "W-DRESS") });
    expect(dress!.stock).toBe(1);
    const customer = await mod.db.query.customers.findFirst({ where: eq(mod.schema.customers.id, ctx.customer.id) });
    expect(customer!.city).toBe("Alexandria");

    const orders = JSON.parse(await run("get_my_orders", {}));
    expect(orders.orders[0].order_number).toBe(1001);
    expect(orders.orders[0].status).toBe("pending");

    const cancel = JSON.parse(await run("cancel_order", { order_number: 1001, reason: "changed my mind" }));
    expect(cancel.ok).toBe(true);
    const after = await mod.db.query.products.findFirst({ where: eq(mod.schema.products.sku, "W-DRESS") });
    expect(after!.stock).toBe(2);
    expect(JSON.parse(await run("cancel_order", { order_number: 1001 })).error).toMatch(/cancelled/);
  });

  it("orders exactly the quoted basket when the AI leaves out the items", async () => {
    const { ctx, run } = await context();
    expect(JSON.parse(await run("create_order", { customer_name: "Mona", address: "15 Fouad St", city: "Alexandria" })).error).toBeDefined();
    await run("quote_order", { items: [{ sku: "A-BELT", size: "95", quantity: 2 }] });
    const out = JSON.parse(await run("create_order", { customer_name: "Mona Adel", address: "15 Fouad St", city: "Alexandria" }));
    expect(out.ok).toBe(true);
    const items = await mod.db.query.orderItems.findMany({ where: (t, { eq }) => eq(t.orderId, out.order_number - 1000) });
    expect(items.map((i) => [i.sku, i.size, i.quantity])).toEqual([["A-BELT", "95", 2]]);
    // the basket is cleared once ordered
    const { eq } = await import("drizzle-orm");
    const conv = await mod.db.query.conversations.findFirst({ where: eq(mod.schema.conversations.id, ctx.conversation.id) });
    expect(conv!.draft).toBeNull();
  });

  it("can't cancel someone else's order", async () => {
    const { run } = await context();
    const other = await mod.store.getOrCreateConversation("201000000055", "simulator", "Other");
    const order = await mod.store.createOrder({
      customerId: other.customer.id,
      conversationId: other.conversation.id,
      source: "simulator",
      customerName: "Other",
      phone: "201000000055",
      address: "1 Some St",
      city: "Cairo",
      items: [{ sku: "A-BELT", size: "90", quantity: 1 }],
    });
    expect(JSON.parse(await run("cancel_order", { order_number: order.number })).error).toMatch(/no order/);
  });

  it("queues product photos without duplicates and flags handoff", async () => {
    const { ctx, run } = await context();
    await run("send_product_photos", { skus: ["W-DRESS", "W-DRESS", "A-BELT"] });
    expect(ctx.photos).toHaveLength(1); // belt has no photo
    await run("handoff_to_human", { reason: "Wants a refund" });
    expect(ctx.handoff).toEqual({ reason: "Wants a refund" });
  });

  it("order status rules", async () => {
    const o = await mod.db.query.orders.findFirst();
    await expect(mod.store.changeOrderStatus(o!.id, "delivered")).rejects.toThrow(/cannot be marked/);
  });
});

describe("tool schemas", () => {
  it("are plain JSON schema objects every provider accepts", () => {
    for (const t of mod.tools.toolSpecs) {
      expect(t.parameters.type).toBe("object");
      expect(t.parameters).not.toHaveProperty("$schema");
      expect(t.name).toMatch(/^[a-z_]+$/);
    }
  });
});
