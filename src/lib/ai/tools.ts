import "server-only";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { Conversation, Customer, DraftBasket, Product } from "@/db/schema";
import { money } from "../format";
import { changeOrderStatus, createOrder, customerOrders, getProductBySku, OrderError, priceLines, searchProducts, shippingFor } from "../store";
import type { StoreSettings } from "../settings";
import type { ToolSpec } from "./types";

export interface ToolContext {
  conversation: Conversation;
  customer: Customer;
  store: StoreSettings;
  /** Product photos to send before the text reply. */
  photos: { imageUrl: string; caption: string }[];
  handoff: { reason: string } | null;
  createdOrders: number[];
}

const line = z.object({
  sku: z.string().describe("Product SKU exactly as returned by search_products"),
  size: z.string().optional().describe("Chosen size, if the product has sizes"),
  color: z.string().optional().describe("Chosen colour, if the product has several colours"),
  quantity: z.number().int().min(1).max(20),
});

const defs = {
  search_products: {
    description:
      "Search the store catalog. Use English keywords (the catalog is in English) even if the customer writes in Arabic, e.g. 'black evening dress'. Returns up to 6 matching products with SKU, price, sizes, colours and stock.",
    schema: z.object({
      query: z.string().describe("English keywords describing what the customer wants. Empty string to browse best sellers."),
      category: z.string().optional().describe("Exact category name from the catalog overview, to narrow results"),
      max_price: z.number().optional(),
      min_price: z.number().optional(),
      size: z.string().optional(),
      color: z.string().optional(),
    }),
  },
  get_product_details: {
    description: "Full details of one product: description, material, fit details, sizes, colours, stock.",
    schema: z.object({ sku: z.string() }),
  },
  send_product_photos: {
    description:
      "Send photos of up to 4 products to the customer (each with name and price as caption). Use it when you recommend products, so the customer can see them.",
    schema: z.object({ skus: z.array(z.string()).min(1).max(4) }),
  },
  quote_order: {
    description:
      "Check availability and calculate subtotal, delivery fee and total for a basket. Always call this before asking the customer to confirm an order.",
    schema: z.object({ items: z.array(line).min(1).max(10) }),
  },
  create_order: {
    description:
      "Place the order in the store's system. This is the ONLY way an order gets created: writing a confirmation message does not create anything. Call it after (1) quote_order succeeded, (2) you showed the customer the full summary with total, and (3) the customer clearly confirmed. Only give the customer the order number this tool returns.",
    schema: z.object({
      items: z
        .array(line)
        .min(1)
        .max(10)
        .optional()
        .describe("Leave this out to order exactly the basket you last quoted (recommended). Only give items if the basket changed, and then call quote_order first."),
      customer_name: z.string().min(2),
      address: z.string().min(5).describe("Street, building, floor/apartment and landmark"),
      city: z.string().min(2),
      notes: z.string().optional().describe("Delivery notes from the customer, if any"),
    }),
  },
  get_my_orders: {
    description: "The customer's 5 most recent orders with status, items and totals. Use it for 'where is my order' questions.",
    schema: z.object({}),
  },
  cancel_order: {
    description:
      "Cancel one of this customer's orders. Only pending or confirmed orders can be cancelled, and only after the customer clearly asked to cancel that order number.",
    schema: z.object({ order_number: z.number().int(), reason: z.string().optional() }),
  },
  handoff_to_human: {
    description:
      "Transfer the conversation to a human team member. Use it when the customer asks for a person, is upset or complaining, asks for something you cannot do (refund, exchange, custom request, wholesale), or you are unsure. After calling it, tell the customer a team member will reply soon.",
    schema: z.object({ reason: z.string().describe("Short reason for the team, in English") }),
  },
} as const;

type ToolName = keyof typeof defs;

function jsonSchema(s: z.ZodType): Record<string, unknown> {
  const out = z.toJSONSchema(s, { target: "draft-7" }) as Record<string, unknown>;
  delete out.$schema;
  return out;
}

export const toolSpecs: ToolSpec[] = (Object.keys(defs) as ToolName[]).map((name) => ({
  name,
  description: defs[name].description,
  parameters: jsonSchema(defs[name].schema),
}));

function productSummary(p: Product, currency: string) {
  return {
    sku: p.sku,
    name: p.name,
    category: p.category,
    type: p.type,
    price: money(p.price, currency),
    ...(p.compareAtPrice && p.compareAtPrice > p.price ? { was: money(p.compareAtPrice, currency) } : {}),
    sizes: p.sizes,
    colors: p.colors,
    availability: p.stock <= 0 ? "out of stock" : p.stock <= 3 ? `only ${p.stock} left` : "in stock",
    has_photo: !!p.imageUrl,
  };
}

function bad(message: string) {
  return JSON.stringify({ error: message });
}

export function makeExecutor(ctx: ToolContext) {
  const run = executor(ctx);
  return async (name: string, rawInput: Record<string, unknown>): Promise<string> => {
    let out: string;
    try {
      out = await run(name, rawInput);
    } catch (e) {
      console.error(`[wasla] tool ${name}(${JSON.stringify(rawInput).slice(0, 300)}) crashed:`, e);
      throw e;
    }
    // Tool errors are where conversations go wrong: keep them visible in the server log
    if (out.startsWith('{"error"')) console.warn(`[wasla] tool ${name}(${JSON.stringify(rawInput).slice(0, 300)}) -> ${out.slice(0, 300)}`);
    return out;
  };
}

function executor(ctx: ToolContext) {
  const cur = ctx.store.currency;
  return async (name: string, rawInput: Record<string, unknown>): Promise<string> => {
    if (!(name in defs)) return bad(`Unknown tool ${name}`);
    const parsed = defs[name as ToolName].schema.safeParse(rawInput);
    if (!parsed.success) return bad(`Invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
    const input = parsed.data as Record<string, unknown>;

    try {
      switch (name as ToolName) {
        case "search_products": {
          const i = input as z.infer<typeof defs.search_products.schema>;
          const results = await searchProducts({
            query: i.query,
            category: i.category,
            maxPrice: i.max_price,
            minPrice: i.min_price,
            size: i.size,
            color: i.color,
          });
          if (results.length === 0) return JSON.stringify({ results: [], note: "No matching products. Suggest close alternatives or ask a clarifying question." });
          return JSON.stringify({ results: results.map((p) => productSummary(p, cur)) });
        }
        case "get_product_details": {
          const p = await getProductBySku(String(input.sku));
          if (!p || !p.active) return bad("No product with that SKU.");
          return JSON.stringify({ ...productSummary(p, cur), description: p.description, material: p.material, details: p.details });
        }
        case "send_product_photos": {
          const skus = input.skus as string[];
          const sent: string[] = [];
          for (const sku of skus) {
            const p = await getProductBySku(sku);
            if (!p?.imageUrl || !p.active) continue;
            if (ctx.photos.some((ph) => ph.imageUrl === p.imageUrl)) continue;
            ctx.photos.push({ imageUrl: p.imageUrl, caption: `${p.name} - ${money(p.price, cur)}` });
            sent.push(p.name);
          }
          return JSON.stringify({ sent, note: "Photos will appear before your text reply. Do not repeat image links in your text." });
        }
        case "quote_order": {
          const i = input as z.infer<typeof defs.quote_order.schema>;
          const { lines, subtotal } = await priceLines(i.items);
          const delivery = shippingFor(subtotal, ctx.store);
          // Remember the basket so the next turn knows it is quoted but not ordered yet
          const draft: DraftBasket = {
            items: lines.map((l) => ({ sku: l.product.sku, name: l.product.name, size: l.size, color: l.color, quantity: l.quantity })),
            total: money(subtotal + delivery, cur),
            quotedAt: Date.now(),
          };
          await db.update(schema.conversations).set({ draft }).where(eq(schema.conversations.id, ctx.conversation.id));
          return JSON.stringify({
            ok: true,
            items: lines.map((l) => ({
              sku: l.product.sku,
              name: l.product.name,
              size: l.size,
              color: l.color,
              quantity: l.quantity,
              unit_price: money(l.product.price, cur),
            })),
            subtotal: money(subtotal, cur),
            delivery_fee: delivery === 0 ? "free" : money(delivery, cur),
            total: money(subtotal + delivery, cur),
            payment: ctx.store.paymentMethods,
            delivery_time: ctx.store.deliveryTime,
          });
        }
        case "create_order": {
          const i = input as z.infer<typeof defs.create_order.schema>;
          let items = i.items;
          if (!items) {
            const conv = await db.query.conversations.findFirst({ where: eq(schema.conversations.id, ctx.conversation.id), columns: { draft: true } });
            if (!conv?.draft) return bad("There is no quoted basket. Call quote_order first and show the customer the total.");
            items = conv.draft.items.map((d) => ({ sku: d.sku, size: d.size ?? undefined, color: d.color ?? undefined, quantity: d.quantity }));
          }
          const order = await createOrder({
            customerId: ctx.customer.id,
            conversationId: ctx.conversation.id,
            source: ctx.conversation.channel,
            customerName: i.customer_name,
            phone: ctx.customer.phone,
            address: i.address,
            city: i.city,
            notes: i.notes,
            items,
          });
          ctx.createdOrders.push(order.number);
          await db.update(schema.conversations).set({ draft: null }).where(eq(schema.conversations.id, ctx.conversation.id));
          return JSON.stringify({
            ok: true,
            order_number: order.number,
            status: "pending (the team will confirm it shortly)",
            total: money(order.total, order.currency),
            delivery_time: ctx.store.deliveryTime,
          });
        }
        case "get_my_orders": {
          const orders = await customerOrders(ctx.customer.id);
          if (orders.length === 0) return JSON.stringify({ orders: [], note: "This customer has no orders yet." });
          return JSON.stringify({
            orders: orders.map((o) => ({
              order_number: o.number,
              status: o.status,
              placed: o.createdAt.toISOString().slice(0, 10),
              items: o.items.map((it) => `${it.quantity} × ${it.name}${it.size ? ` (${it.size})` : ""}`),
              total: money(o.total, o.currency),
              ...(o.cancelReason ? { cancel_reason: o.cancelReason } : {}),
            })),
          });
        }
        case "cancel_order": {
          const i = input as z.infer<typeof defs.cancel_order.schema>;
          const order = await db.query.orders.findFirst({
            where: and(eq(schema.orders.number, i.order_number), eq(schema.orders.customerId, ctx.customer.id)),
          });
          if (!order) return bad("This customer has no order with that number.");
          if (!["pending", "confirmed"].includes(order.status))
            return bad(`Order #${order.number} is ${order.status} and can no longer be cancelled here. Offer to hand off to the team.`);
          await changeOrderStatus(order.id, "cancelled", i.reason ? `Customer: ${i.reason}` : "Cancelled by customer on WhatsApp");
          return JSON.stringify({ ok: true, order_number: order.number, status: "cancelled" });
        }
        case "handoff_to_human": {
          ctx.handoff = { reason: String(input.reason || "Customer needs a team member") };
          return JSON.stringify({ ok: true, note: "A team member has been notified. Tell the customer briefly; do not promise a specific time." });
        }
      }
    } catch (e) {
      if (e instanceof OrderError) return bad(e.message);
      throw e;
    }
    return bad("Unhandled tool");
  };
}
