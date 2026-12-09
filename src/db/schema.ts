import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const now = sql`(unixepoch() * 1000)`;
const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(now),
};

/* ---------- Team ---------- */
export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ["owner", "agent"] }).notNull().default("agent"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  lastLoginAt: integer("last_login_at", { mode: "timestamp_ms" }),
  ...timestamps,
});

/* ---------- Settings (key -> JSON) ---------- */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(now),
});

/* ---------- Catalog ---------- */
export const products = sqliteTable(
  "products",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sku: text("sku").notNull().unique(),
    name: text("name").notNull(),
    category: text("category").notNull().default(""),
    type: text("type").notNull().default(""),
    description: text("description").notNull().default(""),
    price: real("price").notNull(),
    compareAtPrice: real("compare_at_price"),
    sizes: text("sizes", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    colors: text("colors", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    material: text("material").notNull().default(""),
    details: text("details", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    stock: integer("stock").notNull().default(0),
    imageUrl: text("image_url"),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    featured: integer("featured", { mode: "boolean" }).notNull().default(false),
    source: text("source", { enum: ["manual", "csv", "shopify", "woocommerce", "wearso", "demo"] })
      .notNull()
      .default("manual"),
    ...timestamps,
  },
  (t) => [index("products_category_idx").on(t.category)],
);

/* ---------- Knowledge base (policies, FAQ) ---------- */
export const knowledge = sqliteTable("knowledge", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  content: text("content").notNull(),
  category: text("category", { enum: ["policy", "faq", "info"] }).notNull().default("faq"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  ...timestamps,
});

/* ---------- Customers & conversations ---------- */
export const customers = sqliteTable("customers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  phone: text("phone").notNull().unique(),
  name: text("name"),
  address: text("address"),
  city: text("city"),
  notes: text("notes"),
  ...timestamps,
});

export const conversations = sqliteTable(
  "conversations",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    channel: text("channel", { enum: ["whatsapp", "simulator"] }).notNull(),
    status: text("status", { enum: ["open", "resolved"] }).notNull().default("open"),
    mode: text("mode", { enum: ["ai", "human"] }).notNull().default("ai"),
    handoffReason: text("handoff_reason"),
    unread: integer("unread").notNull().default(0),
    lastMessageAt: integer("last_message_at", { mode: "timestamp_ms" }).notNull().default(now),
    lastCustomerMessageAt: integer("last_customer_message_at", { mode: "timestamp_ms" }),
    lastMessagePreview: text("last_message_preview").notNull().default(""),
    /** Basket the assistant last quoted and that is not ordered yet (JSON). */
    draft: text("draft", { mode: "json" }).$type<DraftBasket | null>(),
    /** When the assistant passed the chat to the team (drives owner alerts). */
    handoffAt: integer("handoff_at", { mode: "timestamp_ms" }),
    /** When the unfinished-basket reminder was sent for the current draft. */
    remindedAt: integer("reminded_at", { mode: "timestamp_ms" }),
    ...timestamps,
  },
  (t) => [
    index("conversations_last_idx").on(t.lastMessageAt),
    uniqueIndex("conversations_customer_channel_idx").on(t.customerId, t.channel),
  ],
);

export type MessageRole = "customer" | "ai" | "agent" | "system";

export interface DraftBasket {
  items: { sku: string; name: string; size: string | null; color: string | null; quantity: number }[];
  total: string;
  quotedAt: number;
}

export const messages = sqliteTable(
  "messages",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    conversationId: integer("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["customer", "ai", "agent", "system"] }).notNull(),
    body: text("body").notNull().default(""),
    imageUrl: text("image_url"),
    /** Voice note recording (customer messages); body holds the transcript. */
    audioUrl: text("audio_url"),
    kind: text("kind", { enum: ["text", "voice", "reminder"] }).notNull().default("text"),
    waMessageId: text("wa_message_id"),
    status: text("status", { enum: ["received", "sent", "delivered", "read", "failed"] })
      .notNull()
      .default("sent"),
    error: text("error"),
    senderUserId: integer("sender_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [
    index("messages_conversation_idx").on(t.conversationId, t.id),
    uniqueIndex("messages_wa_id_idx").on(t.waMessageId),
  ],
);

/* ---------- Orders ---------- */
export const orderStatuses = ["pending", "confirmed", "shipped", "delivered", "cancelled"] as const;
export type OrderStatus = (typeof orderStatuses)[number];

export const orders = sqliteTable(
  "orders",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    number: integer("number").notNull().unique(),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    conversationId: integer("conversation_id").references(() => conversations.id, {
      onDelete: "set null",
    }),
    status: text("status", { enum: orderStatuses }).notNull().default("pending"),
    customerName: text("customer_name").notNull(),
    phone: text("phone").notNull(),
    address: text("address").notNull(),
    city: text("city").notNull(),
    notes: text("notes"),
    subtotal: real("subtotal").notNull(),
    shippingFee: real("shipping_fee").notNull(),
    total: real("total").notNull(),
    currency: text("currency").notNull(),
    paymentMethod: text("payment_method").notNull().default("cash_on_delivery"),
    source: text("source", { enum: ["whatsapp", "simulator", "manual"] }).notNull(),
    cancelReason: text("cancel_reason"),
    ...timestamps,
  },
  (t) => [index("orders_status_idx").on(t.status), index("orders_created_idx").on(t.createdAt)],
);

export const orderItems = sqliteTable("order_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  productId: integer("product_id").references(() => products.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  sku: text("sku").notNull(),
  size: text("size"),
  color: text("color"),
  quantity: integer("quantity").notNull(),
  unitPrice: real("unit_price").notNull(),
  imageUrl: text("image_url"),
});

/* ---------- AI usage log ---------- */
export const aiRuns = sqliteTable(
  "ai_runs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    conversationId: integer("conversation_id").references(() => conversations.id, {
      onDelete: "cascade",
    }),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    toolCalls: text("tool_calls", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    latencyMs: integer("latency_ms").notNull().default(0),
    error: text("error"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [index("ai_runs_created_idx").on(t.createdAt)],
);

export type User = typeof users.$inferSelect;
export type Product = typeof products.$inferSelect;
export type NewProduct = typeof products.$inferInsert;
export type Customer = typeof customers.$inferSelect;
export type Conversation = typeof conversations.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;
export type KnowledgeEntry = typeof knowledge.$inferSelect;
