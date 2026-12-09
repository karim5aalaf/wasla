import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Order, OrderStatus, Product } from "@/db/schema";
import { round2 } from "./format";
import { getSettings, type StoreSettings } from "./settings";

/* ---------------- Products ---------------- */

export interface ProductFilters {
  query?: string;
  category?: string;
  maxPrice?: number;
  minPrice?: number;
  size?: string;
  color?: string;
  inStockOnly?: boolean;
  limit?: number;
}

const STOP = new Set(["a", "an", "the", "for", "with", "and", "or", "of", "in", "to", "me", "i", "want", "need", "some", "any"]);

/** Simple English singular: watches→watch, dresses→dress, shoes→shoe, jeans stays jeans. */
export function stem(word: string): string {
  if (word.length <= 3 || word.endsWith("ss") || word === "jeans") return word;
  if (/(ch|sh|x|ss|z)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith("s")) return word.slice(0, -1);
  return word;
}

export function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[''`]s\b/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map(stem);
}

function wordsOf(...parts: string[]): Set<string> {
  return new Set(tokens(parts.join(" ")));
}

/** Whole-word match, or a prefix of 4+ letters ("leath" → "leather"). Never "men" inside "women". */
function hit(words: Set<string>, t: string): boolean {
  if (words.has(t)) return true;
  if (t.length < 4) return false;
  for (const w of words) if (w.startsWith(t)) return true;
  return false;
}

export async function searchProducts(f: ProductFilters): Promise<Product[]> {
  const all = await db.query.products.findMany({ where: eq(schema.products.active, true) });
  const q = tokens(f.query ?? "");
  const scored = all
    .filter((p) => (f.category ? p.category.toLowerCase() === f.category.toLowerCase() : true))
    .filter((p) => (f.maxPrice != null ? p.price <= f.maxPrice : true))
    .filter((p) => (f.minPrice != null ? p.price >= f.minPrice : true))
    .filter((p) => (f.inStockOnly ? p.stock > 0 : true))
    .filter((p) =>
      f.size ? p.sizes.length === 0 || p.sizes.some((s) => s.toLowerCase() === f.size!.toLowerCase()) : true,
    )
    .filter((p) =>
      f.color ? p.colors.some((c) => c.toLowerCase().includes(f.color!.toLowerCase())) : true,
    )
    .map((p) => {
      if (q.length === 0) return { p, score: p.featured ? 2 : 1 };
      const name = wordsOf(p.name);
      const kind = wordsOf(p.type, p.category);
      const rest = wordsOf(p.description, p.material, p.colors.join(" "), p.sku, p.details.join(" "));
      let score = 0;
      for (const t of q) {
        if (hit(name, t)) score += 3;
        else if (hit(kind, t)) score += 2;
        else if (hit(rest, t)) score += 1;
      }
      return { p, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || Number(b.p.featured) - Number(a.p.featured));
  return scored.slice(0, f.limit ?? 6).map((x) => x.p);
}

export async function getProductBySku(sku: string) {
  return db.query.products.findFirst({ where: eq(schema.products.sku, sku) });
}

export async function listCategories(): Promise<{ category: string; types: string[]; count: number }[]> {
  const rows = await db
    .select({ category: schema.products.category, type: schema.products.type, n: sql<number>`count(*)` })
    .from(schema.products)
    .where(eq(schema.products.active, true))
    .groupBy(schema.products.category, schema.products.type);
  const map = new Map<string, { category: string; types: string[]; count: number }>();
  for (const r of rows) {
    const entry = map.get(r.category) ?? { category: r.category, types: [], count: 0 };
    if (r.type) entry.types.push(r.type);
    entry.count += Number(r.n);
    map.set(r.category, entry);
  }
  return [...map.values()];
}

/* ---------------- Customers & conversations ---------------- */

export async function getOrCreateConversation(phone: string, channel: "whatsapp" | "simulator", name?: string) {
  let customer = await db.query.customers.findFirst({ where: eq(schema.customers.phone, phone) });
  if (!customer) {
    [customer] = await db
      .insert(schema.customers)
      .values({ phone, name: name || null })
      .onConflictDoNothing()
      .returning();
    customer ??= await db.query.customers.findFirst({ where: eq(schema.customers.phone, phone) });
  } else if (name && !customer.name) {
    await db.update(schema.customers).set({ name, updatedAt: new Date() }).where(eq(schema.customers.id, customer.id));
    customer = { ...customer, name };
  }
  if (!customer) throw new Error("Could not create customer");

  let conversation = await db.query.conversations.findFirst({
    where: and(eq(schema.conversations.customerId, customer.id), eq(schema.conversations.channel, channel)),
  });
  if (!conversation) {
    [conversation] = await db
      .insert(schema.conversations)
      .values({ customerId: customer.id, channel })
      .onConflictDoNothing()
      .returning();
    conversation ??= await db.query.conversations.findFirst({
      where: and(eq(schema.conversations.customerId, customer.id), eq(schema.conversations.channel, channel)),
    });
  }
  if (!conversation) throw new Error("Could not create conversation");
  return { customer, conversation };
}

/* ---------------- Orders ---------------- */

export interface OrderLineInput {
  sku: string;
  size?: string | null;
  color?: string | null;
  quantity: number;
}

export interface NewOrderInput {
  customerId: number;
  conversationId: number | null;
  source: "whatsapp" | "simulator" | "manual";
  customerName: string;
  phone: string;
  address: string;
  city: string;
  notes?: string | null;
  items: OrderLineInput[];
}

export class OrderError extends Error {}

export function shippingFor(subtotal: number, store: StoreSettings): number {
  if (store.freeShippingOver != null && subtotal >= store.freeShippingOver) return 0;
  return store.shippingFee;
}

/** Validate lines against the catalog and price them. Throws OrderError with a customer-safe message. */
export async function priceLines(items: OrderLineInput[]) {
  if (items.length === 0) throw new OrderError("The order has no items.");
  const lines = [];
  for (const item of items) {
    const qty = Math.floor(item.quantity);
    if (!Number.isFinite(qty) || qty < 1 || qty > 20) throw new OrderError(`Invalid quantity for ${item.sku}.`);
    const p = await getProductBySku(item.sku);
    if (!p || !p.active) throw new OrderError(`Product ${item.sku} is not available.`);
    let size: string | null = item.size?.trim() || null;
    if (p.sizes.length > 0) {
      const match = p.sizes.find((s) => s.toLowerCase() === (size ?? "").toLowerCase());
      if (!match) throw new OrderError(`${p.name} needs a size. Available sizes: ${p.sizes.join(", ")}.`);
      size = match;
    } else size = null;
    let color: string | null = item.color?.trim() || null;
    if (p.colors.length === 1) color = p.colors[0];
    else if (p.colors.length > 1) {
      const match = p.colors.find((c) => c.toLowerCase() === (color ?? "").toLowerCase());
      if (!match) throw new OrderError(`${p.name} needs a colour. Available colours: ${p.colors.join(", ")}.`);
      color = match;
    }
    lines.push({ product: p, size, color, quantity: qty });
  }
  // Stock check per product (several lines may use the same product)
  const need = new Map<number, number>();
  for (const l of lines) need.set(l.product.id, (need.get(l.product.id) ?? 0) + l.quantity);
  for (const l of lines) {
    if (need.get(l.product.id)! > l.product.stock)
      throw new OrderError(
        l.product.stock === 0
          ? `${l.product.name} is out of stock.`
          : `Only ${l.product.stock} of ${l.product.name} left in stock.`,
      );
  }
  const subtotal = round2(lines.reduce((s, l) => s + l.product.price * l.quantity, 0));
  return { lines, subtotal };
}

export async function createOrder(input: NewOrderInput) {
  const store = await getSettings("store");
  for (const [field, label] of [
    ["customerName", "name"],
    ["address", "address"],
    ["city", "city"],
    ["phone", "phone number"],
  ] as const) {
    if (!String(input[field] ?? "").trim()) throw new OrderError(`The customer's ${label} is missing.`);
  }
  const { lines, subtotal } = await priceLines(input.items);
  const shippingFee = shippingFor(subtotal, store);
  const total = round2(subtotal + shippingFee);

  return db.transaction(async (tx) => {
    const [{ maxNo }] = await tx.select({ maxNo: sql<number | null>`max(${schema.orders.number})` }).from(schema.orders);
    const number = (maxNo ?? 1000) + 1;
    // Reserve stock atomically; fails if someone else bought the last piece meanwhile.
    for (const l of lines) {
      const res = await tx
        .update(schema.products)
        .set({ stock: sql`${schema.products.stock} - ${l.quantity}`, updatedAt: new Date() })
        .where(and(eq(schema.products.id, l.product.id), sql`${schema.products.stock} >= ${l.quantity}`))
        .returning({ id: schema.products.id });
      if (res.length === 0) throw new OrderError(`${l.product.name} just sold out.`);
    }
    const [order] = await tx
      .insert(schema.orders)
      .values({
        number,
        customerId: input.customerId,
        conversationId: input.conversationId,
        customerName: input.customerName.trim(),
        phone: input.phone.trim(),
        address: input.address.trim(),
        city: input.city.trim(),
        notes: input.notes?.trim() || null,
        subtotal,
        shippingFee,
        total,
        currency: store.currency,
        source: input.source,
      })
      .returning();
    await tx.insert(schema.orderItems).values(
      lines.map((l) => ({
        orderId: order.id,
        productId: l.product.id,
        name: l.product.name,
        sku: l.product.sku,
        size: l.size,
        color: l.color,
        quantity: l.quantity,
        unitPrice: l.product.price,
        imageUrl: l.product.imageUrl,
      })),
    );
    // Remember delivery details for next time
    await tx
      .update(schema.customers)
      .set({ name: order.customerName, address: order.address, city: order.city, updatedAt: new Date() })
      .where(eq(schema.customers.id, input.customerId));
    return { ...order, items: lines };
  });
}

export async function getOrderWithItems(id: number) {
  const order = await db.query.orders.findFirst({ where: eq(schema.orders.id, id) });
  if (!order) return null;
  const items = await db.query.orderItems.findMany({ where: eq(schema.orderItems.orderId, id) });
  return { ...order, items };
}

export async function customerOrders(customerId: number, limit = 5) {
  const list = await db.query.orders.findMany({
    where: eq(schema.orders.customerId, customerId),
    orderBy: desc(schema.orders.createdAt),
    limit,
  });
  return Promise.all(
    list.map(async (o) => ({ ...o, items: await db.query.orderItems.findMany({ where: eq(schema.orderItems.orderId, o.id) }) })),
  );
}

const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

export function allowedNext(status: OrderStatus): OrderStatus[] {
  return TRANSITIONS[status];
}

/** Change status; restores stock on cancellation. Returns the updated order. */
export async function changeOrderStatus(id: number, next: OrderStatus, cancelReason?: string): Promise<Order> {
  const order = await db.query.orders.findFirst({ where: eq(schema.orders.id, id) });
  if (!order) throw new OrderError("Order not found.");
  if (!TRANSITIONS[order.status].includes(next))
    throw new OrderError(`An order that is ${order.status} cannot be marked ${next}.`);
  return db.transaction(async (tx) => {
    if (next === "cancelled") {
      const items = await tx.query.orderItems.findMany({ where: eq(schema.orderItems.orderId, id) });
      for (const it of items) {
        if (it.productId)
          await tx
            .update(schema.products)
            .set({ stock: sql`${schema.products.stock} + ${it.quantity}`, updatedAt: new Date() })
            .where(eq(schema.products.id, it.productId));
      }
    }
    const [updated] = await tx
      .update(schema.orders)
      .set({ status: next, cancelReason: next === "cancelled" ? cancelReason?.trim() || null : null, updatedAt: new Date() })
      .where(eq(schema.orders.id, id))
      .returning();
    return updated;
  });
}
