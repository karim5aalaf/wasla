import { and, desc, eq, gte, isNotNull, lt, ne, sql } from "drizzle-orm";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Bot, MessageCircle, ShoppingBag, UserRound, Wallet, Zap } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { db, schema } from "@/db";
import { PageBody, PageHeader } from "@/components/page-header";
import { OrderStatusBadge } from "@/components/status-badge";
import { providerKey } from "@/lib/ai";
import { requireUser } from "@/lib/auth";
import { money, timeAgo } from "@/lib/format";
import { getSecret, getSettings } from "@/lib/settings";
import { RevenueChart, TopProductsChart } from "./charts";

export const metadata: Metadata = { title: "Overview" };

const DAY = 86_400_000;

function Delta({ now, before }: { now: number; before: number }) {
  if (before === 0) return now > 0 ? <span className="text-xs text-zinc-500">new</span> : null;
  const pct = Math.round(((now - before) / before) * 100);
  const up = pct >= 0;
  return (
    <span className={`inline-flex items-center text-xs font-medium ${up ? "text-brand-700" : "text-red-600"}`}>
      {up ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
      {Math.abs(pct)}% <span className="ml-1 font-normal text-zinc-500">vs previous 30 days</span>
    </span>
  );
}

function Stat({ label, value, icon: Icon, children }: { label: string; value: string; icon: typeof Wallet; children?: React.ReactNode }) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm text-zinc-500">{label}</p>
        <Icon className="size-4 text-zinc-400" />
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
      <div className="mt-1 min-h-4">{children}</div>
    </div>
  );
}

export default async function OverviewPage() {
  const user = await requireUser();
  // Server component rendered per request: reading the clock here is intended.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const since = new Date(now - 30 * DAY);
  const prevSince = new Date(now - 60 * DAY);
  const [store, ai] = await Promise.all([getSettings("store"), getSettings("ai")]);
  const hasKey = !!(await getSecret(providerKey[ai.provider]));
  const notCancelled = ne(schema.orders.status, "cancelled");

  const [cur, prev, daily, convs, handoffs, runs, top, recent, pendingOrders, waiting] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)`, revenue: sql<number>`coalesce(sum(${schema.orders.total}),0)` })
      .from(schema.orders)
      .where(and(gte(schema.orders.createdAt, since), notCancelled)),
    db
      .select({ n: sql<number>`count(*)`, revenue: sql<number>`coalesce(sum(${schema.orders.total}),0)` })
      .from(schema.orders)
      .where(and(gte(schema.orders.createdAt, prevSince), lt(schema.orders.createdAt, since), notCancelled)),
    db
      .select({
        day: sql<string>`date(${schema.orders.createdAt} / 1000, 'unixepoch')`,
        revenue: sql<number>`sum(${schema.orders.total})`,
        orders: sql<number>`count(*)`,
      })
      .from(schema.orders)
      .where(and(gte(schema.orders.createdAt, since), notCancelled))
      .groupBy(sql`1`),
    db.select({ n: sql<number>`count(*)` }).from(schema.conversations).where(gte(schema.conversations.createdAt, since)),
    db
      .select({ n: sql<number>`count(*)` })
      .from(schema.conversations)
      .where(and(gte(schema.conversations.createdAt, since), isNotNull(schema.conversations.handoffReason))),
    db
      .select({
        n: sql<number>`count(*)`,
        latency: sql<number>`coalesce(avg(${schema.aiRuns.latencyMs}),0)`,
        errors: sql<number>`sum(case when ${schema.aiRuns.error} is not null then 1 else 0 end)`,
      })
      .from(schema.aiRuns)
      .where(gte(schema.aiRuns.createdAt, since)),
    db
      .select({ name: schema.orderItems.name, units: sql<number>`sum(${schema.orderItems.quantity})` })
      .from(schema.orderItems)
      .innerJoin(schema.orders, eq(schema.orders.id, schema.orderItems.orderId))
      .where(and(gte(schema.orders.createdAt, since), notCancelled))
      .groupBy(schema.orderItems.name)
      .orderBy(desc(sql`2`))
      .limit(6),
    db.query.orders.findMany({ orderBy: desc(schema.orders.createdAt), limit: 6 }),
    db.select({ n: sql<number>`count(*)` }).from(schema.orders).where(eq(schema.orders.status, "pending")),
    db
      .select({ id: schema.conversations.id, name: schema.customers.name, phone: schema.customers.phone, reason: schema.conversations.handoffReason, at: schema.conversations.lastMessageAt })
      .from(schema.conversations)
      .innerJoin(schema.customers, eq(schema.customers.id, schema.conversations.customerId))
      .where(and(eq(schema.conversations.mode, "human"), eq(schema.conversations.status, "open")))
      .orderBy(desc(schema.conversations.lastMessageAt))
      .limit(5),
  ]);

  const byDay = new Map(daily.map((d) => [d.day, d]));
  const series = Array.from({ length: 30 }, (_, i) => {
    const day = new Date(now - (29 - i) * DAY).toISOString().slice(0, 10);
    const d = byDay.get(day);
    return { day, revenue: Number(d?.revenue ?? 0), orders: Number(d?.orders ?? 0) };
  });

  const orders = Number(cur[0].n);
  const revenue = Number(cur[0].revenue);
  const conversations = Number(convs[0].n);
  const handed = Number(handoffs[0].n);
  const aiShare = conversations ? Math.round(((conversations - handed) / conversations) * 100) : 0;
  const latency = Number(runs[0].latency) / 1000;
  const errors = Number(runs[0].errors);

  return (
    <>
      <PageHeader title={`Welcome back, ${user.name.split(" ")[0]}`} description={`${store.name} · last 30 days`} />
      <PageBody className="space-y-6">
        {(!hasKey || !ai.enabled) && (
          <div className="card flex flex-wrap items-center gap-3 border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <AlertTriangle className="size-5 shrink-0" />
            <p className="flex-1">
              {ai.enabled ? "Your AI assistant isn't connected yet, so customers are told a team member will reply." : "The AI assistant is switched off."}{" "}
              Add your API key to start selling automatically.
            </p>
            <Link href="/dashboard/settings?tab=ai" className="btn-secondary">Connect the AI</Link>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Revenue" value={money(revenue, store.currency)} icon={Wallet}>
            <Delta now={revenue} before={Number(prev[0].revenue)} />
          </Stat>
          <Stat label="Orders" value={String(orders)} icon={ShoppingBag}>
            <Delta now={orders} before={Number(prev[0].n)} />
          </Stat>
          <Stat label="Conversations" value={String(conversations)} icon={MessageCircle}>
            <span className="text-xs text-zinc-500">{orders && conversations ? `${Math.round((orders / conversations) * 100)}% turned into orders` : " "}</span>
          </Stat>
          <Stat label="Avg. AI reply time" value={latency ? `${latency.toFixed(1)}s` : "—"} icon={Zap}>
            <span className={`text-xs ${errors ? "text-red-600" : "text-zinc-500"}`}>
              {Number(runs[0].n)} replies{errors ? ` · ${errors} failed` : ""}
            </span>
          </Stat>
        </div>

        <div className="grid gap-6 xl:grid-cols-3">
          <section className="card p-5 xl:col-span-2">
            <div className="mb-4 flex items-baseline justify-between">
              <h2 className="font-semibold">Revenue per day</h2>
              <span className="text-sm text-zinc-500">avg. order {orders ? money(revenue / orders, store.currency) : "—"}</span>
            </div>
            <RevenueChart data={series} currency={store.currency} />
          </section>

          <section className="card p-5">
            <h2 className="font-semibold">Who handled the chats</h2>
            <p className="mt-0.5 text-sm text-zinc-500">Conversations started in the last 30 days</p>
            <p className="mt-5 text-4xl font-semibold tracking-tight tabular-nums">{aiShare}%</p>
            <p className="text-sm text-zinc-600">answered fully by the AI</p>
            {conversations > 0 && (
              <>
                <div className="mt-5 flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`${conversations - handed} by AI, ${handed} by team`}>
                  <div className="bg-[#058f6b]" style={{ width: `${((conversations - handed) / conversations) * 100}%` }} />
                  {handed > 0 && <div className="bg-[#f59e0b]" style={{ width: `${(handed / conversations) * 100}%` }} />}
                </div>
                <ul className="mt-3 space-y-1.5 text-sm">
                  <li className="flex items-center gap-2">
                    <span className="size-2.5 rounded-sm bg-[#058f6b]" /> <Bot className="size-3.5 text-zinc-400" /> AI only
                    <span className="ml-auto font-medium tabular-nums">{conversations - handed}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="size-2.5 rounded-sm bg-[#f59e0b]" /> <UserRound className="size-3.5 text-zinc-400" /> Handed to team
                    <span className="ml-auto font-medium tabular-nums">{handed}</span>
                  </li>
                </ul>
              </>
            )}
          </section>
        </div>

        <div className="grid gap-6 xl:grid-cols-3">
          <section className="card p-5">
            <h2 className="mb-4 font-semibold">Best sellers</h2>
            {top.length ? (
              <TopProductsChart data={top.map((t) => ({ name: t.name, units: Number(t.units) }))} />
            ) : (
              <p className="text-sm text-zinc-500">No sales yet.</p>
            )}
          </section>

          <section className="card xl:col-span-2">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3">
              <h2 className="font-semibold">Recent orders</h2>
              <Link href="/dashboard/orders" className="text-sm font-medium text-brand-700 hover:underline">
                {Number(pendingOrders[0].n) ? `${pendingOrders[0].n} waiting for confirmation →` : "All orders →"}
              </Link>
            </div>
            {recent.length === 0 ? (
              <p className="p-5 text-sm text-zinc-500">No orders yet.</p>
            ) : (
              <ul className="divide-y divide-zinc-100">
                {recent.map((o) => (
                  <li key={o.id}>
                    <Link href={`/dashboard/orders/${o.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-zinc-50">
                      <span className="w-14 font-medium">#{o.number}</span>
                      <span className="min-w-0 flex-1 truncate text-sm">
                        {o.customerName} <span className="text-zinc-400">· {o.city}</span>
                      </span>
                      <span className="text-sm font-medium tabular-nums">{money(o.total, o.currency)}</span>
                      <OrderStatusBadge status={o.status} />
                      <span className="hidden w-16 text-right text-xs text-zinc-400 sm:block">{timeAgo(o.createdAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {waiting.length > 0 && (
          <section className="card">
            <div className="border-b border-zinc-200 px-5 py-3">
              <h2 className="font-semibold">Chats waiting for your team</h2>
            </div>
            <ul className="divide-y divide-zinc-100">
              {waiting.map((w) => (
                <li key={w.id}>
                  <Link href={`/dashboard/inbox?c=${w.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-zinc-50">
                    <span className="w-40 truncate font-medium">{w.name || `+${w.phone}`}</span>
                    <span className="min-w-0 flex-1 truncate text-sm text-zinc-600">{w.reason}</span>
                    <span className="text-xs text-zinc-400">{timeAgo(w.at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </PageBody>
    </>
  );
}
