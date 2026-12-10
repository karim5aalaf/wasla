/**
 * The demo store: the WEARSO catalog, store policies, a login and 30 days of example
 * conversations and orders so the dashboard has something to show.
 * Used by `npm run setup` / `npm run db:seed` and by the public demo's daily reset.
 */
import bcrypt from "bcryptjs";
import { sql } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import catalogJson from "../../scripts/data/demo-catalog.json";
import * as s from "../db/schema";

type CatalogItem = Omit<s.NewProduct, "id" | "createdAt" | "updatedAt">;
const catalog = catalogJson as CatalogItem[];

const DAY = 24 * 3600 * 1000;

/** Loads the demo store. With `reset`, wipes everything first. Returns false when the database already had data. */
export async function loadDemoStore(
  db: LibSQLDatabase<typeof s>,
  opts: { reset?: boolean; log?: (line: string) => void } = {},
): Promise<boolean> {
  const log = opts.log ?? (() => {});
  // Same "random" example data every time
  let seed = 42;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];

  if (opts.reset) {
    for (const t of ["order_items", "orders", "ai_runs", "messages", "conversations", "customers", "knowledge", "products", "settings", "users"])
      await db.run(sql.raw(`DELETE FROM ${t}`));
    await db.run(sql.raw(`DELETE FROM sqlite_sequence`)).catch(() => {});
    log("• Database wiped");
  }

  const existing = await db.select({ n: sql<number>`count(*)` }).from(s.users);
  if (Number(existing[0].n) > 0) {
    log("Database already has data. Use `npm run db:seed -- --reset` to start over.");
    return false;
  }

  /* ---- Team ---- */
  // A public demo signs in with the login shown on the sign-in page, so it must be the owner account.
  const demo = process.env.DEMO_MODE === "true";
  const ownerEmail = (demo ? process.env.DEMO_EMAIL : process.env.ADMIN_EMAIL || process.env.DEMO_EMAIL) || "demo@wasla.app";
  const ownerPassword = (demo ? process.env.DEMO_PASSWORD : process.env.ADMIN_PASSWORD || process.env.DEMO_PASSWORD) || "demo1234";
  await db.insert(s.users).values([
    { name: "Mariam Fawzy", email: ownerEmail.toLowerCase(), passwordHash: await bcrypt.hash(ownerPassword, 12), role: "owner" },
    { name: "Nour (Support)", email: "nour@wasla.app", passwordHash: await bcrypt.hash("support1234", 12), role: "agent" },
  ]);
  log(`• Owner login: ${ownerEmail} / ${demo || ownerPassword === "demo1234" ? ownerPassword : "(your ADMIN_PASSWORD)"}`);

  /* ---- Settings ---- */
  await db.insert(s.settings).values([
    {
      key: "store",
      value: JSON.stringify({
        name: "WEARSO",
        description:
          "WEARSO sells men's and women's clothing, watches and accessories: quality basics and statement pieces at fair prices. Based in Cairo, delivering all over Egypt.",
        currency: "USD",
        shippingFee: 3,
        freeShippingOver: 100,
        deliveryTime: "2-4 business days (Cairo and Giza: 1-2 days)",
        shipsTo: "All governorates in Egypt",
        paymentMethods: "Cash on delivery (card on delivery available in Cairo and Giza)",
        contactPhone: "",
        website: "",
        timezone: "Africa/Cairo",
      }),
    },
    {
      key: "ai",
      value: JSON.stringify({
        enabled: true,
        provider: process.env.ANTHROPIC_API_KEY ? "claude" : process.env.GEMINI_API_KEY ? "gemini" : process.env.OPENAI_API_KEY ? "openai" : "claude",
        assistantName: "Salma",
        tone: "friendly",
        language: "auto",
        greeting: "Hi! I'm Salma from WEARSO 👋 Looking for something special today?",
        instructions: "If a customer is between two sizes, suggest the bigger size for jackets and the usual size for everything else.",
        handoffOnRequest: true,
        historyMessages: 30,
      }),
    },
  ]);

  /* ---- Catalog ---- */
  const products = await db
    .insert(s.products)
    .values(catalog.map((p) => ({ ...p, source: "demo" as const })))
    .returning();
  log(`• ${products.length} products`);

  /* ---- Knowledge base ---- */
  await db.insert(s.knowledge).values([
    {
      title: "Returns & exchanges",
      category: "policy",
      content:
        "Customers can return or exchange unworn items with tags within 14 days of delivery. Exchanges for another size are free; for returns the delivery fee is not refunded. Underwear, earrings and items marked 'final sale' cannot be returned. Return and exchange requests are handled by the team (hand off the conversation).",
    },
    {
      title: "Delivery",
      category: "policy",
      content:
        "Cairo and Giza: 1-2 business days. Other governorates: 2-4 business days. The courier calls before arriving. Customers can open the package and check the items before paying. No delivery on Fridays.",
    },
    {
      title: "Payment",
      category: "policy",
      content: "Cash on delivery everywhere. Card on delivery is available in Cairo and Giza. We don't take online card payments yet.",
    },
    {
      title: "Sizes",
      category: "faq",
      content:
        "Men's tops: S-XXL. Men's trousers by waist in inches (30-38). Women's clothing: XS-XL. Belts by length in cm (85-105): choose 10 cm more than the trouser waist in cm. Most items fit true to size; knitwear is slightly relaxed.",
    },
    {
      title: "Warranty on watches",
      category: "policy",
      content: "All watches have a 2-year warranty against manufacturing defects (not water damage on non-water-resistant models, broken glass or straps).",
    },
    {
      title: "Gift wrapping",
      category: "faq",
      content: "Free gift wrapping with a handwritten card on request. The customer should mention it in the order notes.",
    },
    {
      title: "Store hours & showroom",
      category: "info",
      content: "Online orders 24/7. The team answers WhatsApp from 10:00 to 22:00 Cairo time, Saturday to Thursday. There is no physical showroom yet.",
    },
  ]);
  log("• Store policies");

  /* ---- Example history: customers, chats, orders over 30 days ---- */
  const names = [
    ["Mona Adel", "Alexandria", "15 Fouad St, apt 4, near Raml station"],
    ["Ahmed Samir", "Cairo", "22 Abbas El Akkad, Nasr City, floor 3"],
    ["Sara Khaled", "Giza", "8 Mosadak St, Dokki, apt 12"],
    ["Omar Hassan", "Cairo", "5 Road 9, Maadi, villa 2"],
    ["Yasmin Tarek", "Mansoura", "40 Gomhoria St, floor 2"],
    ["Karim Fathy", "Cairo", "17 Mirghany St, Heliopolis, apt 6"],
    ["Nada Mostafa", "Tanta", "3 El Bahr St, floor 5"],
    ["Hossam Ali", "Giza", "12 Sheikh Zayed, District 4, building 7"],
    ["Laila Ibrahim", "Cairo", "90 Tahrir St, Dokki, apt 3"],
    ["Youssef Nabil", "Alexandria", "28 Syria St, Roushdy, floor 8"],
    ["Rana Magdy", "Ismailia", "11 Salah Salem St"],
    ["Tamer Ezz", "Cairo", "4 Makram Ebeid, Nasr City, apt 10"],
    ["Hana Sherif", "Giza", "2 Gamet El Dowal, Mohandessin, floor 4"],
    ["Mahmoud Reda", "Zagazig", "19 Talaat Harb St"],
    ["Dina Wael", "Cairo", "6 Street 233, Degla Maadi"],
    ["Ali Gamal", "Port Said", "33 Gomhoria St, floor 1"],
    ["Farida Amr", "Cairo", "14 El Merghany, Heliopolis"],
    ["Khaled Mansour", "Alexandria", "7 Abou Qir St, Sporting"],
  ];
  const now = Date.now();
  let orderNo = 1000;
  const statuses: s.OrderStatus[] = ["delivered", "delivered", "delivered", "delivered", "shipped", "confirmed", "cancelled"];

  // Chats spread over the last 30 days, oldest first, so order numbers follow the dates
  const starts = names.map(() => now - Math.floor(rand() * 29 * DAY) - DAY).sort((a, b) => a - b);
  for (let i = 0; i < names.length; i++) {
    const [name, city, address] = names[i];
    const phone = `2010${String(10000000 + i * 7919).slice(0, 8)}`;
    const firstSeen = starts[i];
    // The newest three chats carry the still-open orders
    const recent = i >= names.length - 3;
    const [customer] = await db
      .insert(s.customers)
      .values({ phone, name, city, address, createdAt: new Date(firstSeen), updatedAt: new Date(firstSeen) })
      .returning();
    const [conv] = await db
      .insert(s.conversations)
      .values({ customerId: customer.id, channel: "whatsapp", createdAt: new Date(firstSeen) })
      .returning();

    const p1 = pick(products);
    const size = p1.sizes.length ? pick(p1.sizes) : null;
    const arabic = i % 2 === 0;
    const t = (min: number) => new Date(firstSeen + min * 60_000);
    const script: { role: s.MessageRole; body: string; at: Date; imageUrl?: string }[] = arabic
      ? [
          { role: "customer", body: `السلام عليكم، عندكم ${p1.type.toLowerCase()}؟`, at: t(0) },
          { role: "ai", body: `${p1.name} - $${p1.price}`, imageUrl: p1.imageUrl ?? undefined, at: t(0.3) },
          { role: "ai", body: `وعليكم السلام 👋 أيوه عندنا! ده من أكتر الحاجات اللي بتتطلب: *${p1.name}* بـ $${p1.price}.${size ? `\nمتاح مقاسات ${p1.sizes.join(" / ")}. تحب أي مقاس؟` : "\nتحب أحجزهولك؟"}`, at: t(0.4) },
          { role: "customer", body: size ? `${size} لو سمحت` : "تمام", at: t(2) },
          { role: "ai", body: `تمام! محتاجة منك الاسم بالكامل والعنوان بالتفصيل والمدينة 🙏`, at: t(2.3) },
          { role: "customer", body: `${name} - ${address} - ${city}`, at: t(5) },
          { role: "ai", body: `ملخص الطلب:\n• ${p1.name}${size ? ` (${size})` : ""} - $${p1.price}\n• التوصيل: ${p1.price >= 100 ? "مجاني" : "$3"}\n*الإجمالي: $${p1.price + (p1.price >= 100 ? 0 : 3)}* - الدفع عند الاستلام\nأأكد الطلب؟`, at: t(5.3) },
          { role: "customer", body: "أكد", at: t(6) },
        ]
      : [
          { role: "customer", body: `Hi, do you have a ${p1.type.toLowerCase().replace(/s$/, "")}${size ? ` in size ${size}` : ""}?`, at: t(0) },
          { role: "ai", body: `${p1.name} - $${p1.price}`, imageUrl: p1.imageUrl ?? undefined, at: t(0.3) },
          { role: "ai", body: `Hi! 👋 Yes — the *${p1.name}* is $${p1.price}${size ? ` and ${size} is in stock` : ""}. Would you like to order it?`, at: t(0.4) },
          { role: "customer", body: "Yes please", at: t(2) },
          { role: "ai", body: "Great! Please send your full name, city and full address (street, building, floor).", at: t(2.2) },
          { role: "customer", body: `${name}, ${address}, ${city}`, at: t(4) },
          { role: "ai", body: `Order summary:\n• ${p1.name}${size ? ` (${size})` : ""} - $${p1.price}\n• Delivery: ${p1.price >= 100 ? "free" : "$3"}\n*Total: $${p1.price + (p1.price >= 100 ? 0 : 3)}*, cash on delivery.\nShall I confirm it?`, at: t(4.3) },
          { role: "customer", body: "Confirm", at: t(5) },
        ];

    const willOrder = ![3, 9, 13].includes(i);
    if (willOrder) {
      orderNo++;
      const status = recent ? (["confirmed", "pending", "pending"] as const)[i - (names.length - 3)] : pick(statuses);
      const shippingFee = p1.price >= 100 ? 0 : 3;
      const at = t(6.5);
      const [order] = await db
        .insert(s.orders)
        .values({
          number: orderNo,
          customerId: customer.id,
          conversationId: conv.id,
          status,
          customerName: name,
          phone,
          address,
          city,
          subtotal: p1.price,
          shippingFee,
          total: p1.price + shippingFee,
          currency: "USD",
          source: "whatsapp",
          cancelReason: status === "cancelled" ? "Customer changed their mind" : null,
          createdAt: at,
          updatedAt: at,
        })
        .returning();
      await db.insert(s.orderItems).values({
        orderId: order.id,
        productId: p1.id,
        name: p1.name,
        sku: p1.sku,
        size,
        color: p1.colors[0] ?? null,
        quantity: 1,
        unitPrice: p1.price,
        imageUrl: p1.imageUrl,
      });
      script.push({
        role: "ai",
        body: arabic
          ? `تم ✅ رقم طلبك *#${orderNo}*. الفريق هيأكده خلال شوية والتوصيل خلال 2-4 أيام عمل. شكرًا لاختيارك WEARSO 🤍`
          : `Done ✅ Your order number is *#${orderNo}*. The team will confirm it shortly; delivery takes 2-4 business days. Thank you for choosing WEARSO!`,
        at: t(6.6),
      });
      script.push({ role: "system", body: `🛒 New order #${orderNo} placed by the assistant.`, at: t(6.7) });
    } else {
      script.splice(3);
      script.push({ role: "customer", body: arabic ? "عايزة أكلم حد من فضلك، عندي مشكلة في طلب قديم" : "Can I talk to a person? I have a problem with an old order", at: t(3) });
      script.push({ role: "ai", body: arabic ? "أكيد، حولتك لحد من الفريق وهيرد عليك في أقرب وقت 🙏" : "Of course, I've passed you to a team member who will reply shortly 🙏", at: t(3.2) });
      script.push({ role: "system", body: "🙋 Handed to the team: Customer reports a problem with a previous order", at: t(3.3) });
    }

    await db.insert(s.messages).values(
      script.map((m) => ({
        conversationId: conv.id,
        role: m.role,
        body: m.body,
        imageUrl: m.imageUrl ?? null,
        status: m.role === "customer" ? ("received" as const) : ("read" as const),
        createdAt: m.at,
      })),
    );
    const last = script.at(-1)!;
    const lastCustomer = [...script].reverse().find((m) => m.role === "customer")!;
    const handoff = !willOrder;
    await db
      .update(s.conversations)
      .set({
        mode: handoff ? "human" : "ai",
        handoffReason: handoff ? "Customer reports a problem with a previous order" : null,
        unread: handoff || (recent && i > names.length - 3) ? 1 : 0,
        status: i < 9 && !handoff ? "resolved" : "open",
        lastMessageAt: last.at,
        lastCustomerMessageAt: lastCustomer.at,
        lastMessagePreview: [...script].reverse().find((m) => m.role !== "system")!.body.slice(0, 120),
      })
      .where(sql`${s.conversations.id} = ${conv.id}`);

    // AI usage log for analytics
    const aiMsgs = script.filter((m) => m.role === "ai");
    await db.insert(s.aiRuns).values(
      aiMsgs.map((m, k) => ({
        conversationId: conv.id,
        provider: "claude",
        model: "claude-opus-5-5",
        inputTokens: 5200 + Math.floor(rand() * 2500),
        outputTokens: 120 + Math.floor(rand() * 220),
        toolCalls: k === 0 ? ["search_products", "send_product_photos"] : [],
        latencyMs: 2200 + Math.floor(rand() * 3500),
        createdAt: m.at,
      })),
    );
  }
  log(`• ${names.length} example conversations, ${orderNo - 1000} orders`);
  return true;
}
