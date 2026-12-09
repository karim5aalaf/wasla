import { and, desc, eq, gt, gte, isNotNull, lt, ne, sql } from "drizzle-orm";
import { AlarmClock, AlertTriangle, ArrowDownRight, ArrowUpRight, Bot, MessageCircle, ShoppingBag, UserRound, Wallet, Zap } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { db, schema } from "@/db";
import { PageBody, PageHeader } from "@/components/page-header";
import { OrderStatusBadge } from "@/components/status-badge";
import { providerKey } from "@/lib/ai";
import { requireUser } from "@/lib/auth";
import { money } from "@/lib/format";
import { timeAgo, tzOffsetMinutes, type T } from "@/lib/i18n/core";
import { getT } from "@/lib/i18n/server";
import { getSecret, getSettings } from "@/lib/settings";
import { RevenueChart, TopProductsChart } from "./charts";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("overview.title") };
}

const DAY = 86_400_000;

function Delta({ now, before, t }: { now: number; before: number; t: T }) {
  if (before === 0) return now > 0 ? <span className="text-xs text-zinc-500">{t("overview.new")}</span> : null;
  const pct = Math.round(((now - before) / before) * 100);
  const up = pct >= 0;
  return (
    <span className={`inline-flex items-center text-xs font-medium ${up ? "text-brand-700" : "text-red-600"}`}>
      {up ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
      {Math.abs(pct)}% <span className="ms-1 font-normal text-zinc-500">{t("overview.vsPrevious")}</span>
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
  const { t, locale } = await getT();
  // Server component rendered per request: reading the clock here is intended.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const since = new Date(now - 30 * DAY);
  const prevSince = new Date(now - 60 * DAY);
  const [store, ai] = await Promise.all([getSettings("store"), getSettings("ai")]);
  const hasKey = !!(await getSecret(providerKey[ai.provider]));
  // Days are counted in the shop's time zone (a 23:30 Cairo order belongs to that Cairo day)
  const offsetMs = tzOffsetMinutes(store.timezone, now) * 60_000;
  const notCancelled = ne(schema.orders.status, "cancelled");

  const [cur, prev, daily, convs, handoffs, runs, top, recent, pendingOrders, waiting, reminders, recovered] = await Promise.all([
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
        day: sql<string>`date((${schema.orders.createdAt} + ${offsetMs}) / 1000, 'unixepoch')`,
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
    db
      .select({ n: sql<number>`count(*)` })
      .from(schema.messages)
      .where(and(eq(schema.messages.kind, "reminder"), gte(schema.messages.createdAt, since))),
    // Orders placed after a reminder in the same chat: sales the reminders won back
    db
      .select({ n: sql<number>`count(*)`, revenue: sql<number>`coalesce(sum(${schema.orders.total}),0)` })
      .from(schema.orders)
      .innerJoin(schema.conversations, eq(schema.conversations.id, schema.orders.conversationId))
      .where(
        and(
          gte(schema.orders.createdAt, since),
          notCancelled,
          isNotNull(schema.conversations.remindedAt),
          gt(schema.orders.createdAt, schema.conversations.remindedAt),
          // only orders placed within a day of the reminder count as won back by it
          sql`${schema.orders.createdAt} <= ${schema.conversations.remindedAt} + 86400000`,
        ),
      ),
  ]);

  const byDay = new Map(daily.map((d) => [d.day, d]));
  const series = Array.from({ length: 30 }, (_, i) => {
    const day = new Date(now + offsetMs - (29 - i) * DAY).toISOString().slice(0, 10);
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
      <PageHeader title={t("overview.welcome", { name: user.name.split(" ")[0] })} description={t("overview.period", { store: store.name })} />
      <PageBody className="space-y-6">
        {(!hasKey || !ai.enabled) && (
          <div className="card flex flex-wrap items-center gap-3 border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <AlertTriangle className="size-5 shrink-0" />
            <p className="flex-1">
              {ai.enabled ? t("overview.notConnected") : t("overview.aiOff")} {t("overview.addKey")}
            </p>
            <Link href="/dashboard/settings?tab=ai" className="btn-secondary">
              {t("overview.connect")}
            </Link>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <Stat label={t("overview.revenue")} value={money(revenue, store.currency)} icon={Wallet}>
            <Delta now={revenue} before={Number(prev[0].revenue)} t={t} />
          </Stat>
          <Stat label={t("overview.orders")} value={String(orders)} icon={ShoppingBag}>
            <Delta now={orders} before={Number(prev[0].n)} t={t} />
          </Stat>
          <Stat label={t("overview.conversations")} value={String(conversations)} icon={MessageCircle}>
            <span className="text-xs text-zinc-500">{orders && conversations ? t("overview.conversion", { p: Math.round((orders / conversations) * 100) }) : " "}</span>
          </Stat>
          <Stat label={t("overview.replyTime")} value={latency ? `${latency.toFixed(1)}s` : "—"} icon={Zap}>
            <span className={`text-xs ${errors ? "text-red-600" : "text-zinc-500"}`}>
              {t("overview.replies", { n: Number(runs[0].n) })}
              {errors ? ` · ${t("overview.failed", { n: errors })}` : ""}
            </span>
          </Stat>
          <Stat label={t("overview.reminders")} value={t("overview.remindersSent", { n: Number(reminders[0].n) })} icon={AlarmClock}>
            <span className="text-xs text-zinc-500">{t("overview.recovered", { n: Number(recovered[0].n), v: money(Number(recovered[0].revenue), store.currency) })}</span>
          </Stat>
        </div>

        <div className="grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
          <section className="card p-5 xl:col-span-2">
            <div className="mb-4 flex items-baseline justify-between gap-3">
              <h2 className="font-semibold">{t("overview.revenuePerDay")}</h2>
              <span className="text-sm text-zinc-500">{t("overview.avgOrder", { v: orders ? money(revenue / orders, store.currency) : "—" })}</span>
            </div>
            <RevenueChart data={series} currency={store.currency} />
          </section>

          <section className="card p-5">
            <h2 className="font-semibold">{t("overview.whoHandled")}</h2>
            <p className="mt-0.5 text-sm text-zinc-500">{t("overview.whoHandledSub")}</p>
            <p className="mt-5 text-4xl font-semibold tracking-tight tabular-nums">{aiShare}%</p>
            <p className="text-sm text-zinc-600">{t("overview.answeredByAi")}</p>
            {conversations > 0 && (
              <>
                <div className="mt-5 flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`${conversations - handed} / ${handed}`}>
                  <div className="bg-[#058f6b]" style={{ width: `${((conversations - handed) / conversations) * 100}%` }} />
                  {handed > 0 && <div className="bg-[#f59e0b]" style={{ width: `${(handed / conversations) * 100}%` }} />}
                </div>
                <ul className="mt-3 space-y-1.5 text-sm">
                  <li className="flex items-center gap-2">
                    <span className="size-2.5 rounded-sm bg-[#058f6b]" /> <Bot className="size-3.5 text-zinc-400" /> {t("overview.aiOnly")}
                    <span className="ms-auto font-medium tabular-nums">{conversations - handed}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="size-2.5 rounded-sm bg-[#f59e0b]" /> <UserRound className="size-3.5 text-zinc-400" /> {t("overview.handedToTeam")}
                    <span className="ms-auto font-medium tabular-nums">{handed}</span>
                  </li>
                </ul>
              </>
            )}
          </section>
        </div>

        <div className="grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
          <section className="card p-5">
            <h2 className="mb-4 font-semibold">{t("overview.bestSellers")}</h2>
            {top.length ? <TopProductsChart data={top.map((x) => ({ name: x.name, units: Number(x.units) }))} /> : <p className="text-sm text-zinc-500">{t("overview.noSales")}</p>}
          </section>

          <section className="card xl:col-span-2">
            <div className="flex items-center justify-between gap-3 border-b border-zinc-200 px-5 py-3">
              <h2 className="font-semibold">{t("overview.recentOrders")}</h2>
              <Link href="/dashboard/orders" className="text-sm font-medium text-brand-700 hover:underline">
                {Number(pendingOrders[0].n) ? t("overview.waitingConfirm", { n: Number(pendingOrders[0].n) }) : t("overview.allOrders")}
              </Link>
            </div>
            {recent.length === 0 ? (
              <p className="p-5 text-sm text-zinc-500">{t("overview.noOrders")}</p>
            ) : (
              <ul className="divide-y divide-zinc-100">
                {recent.map((o) => (
                  <li key={o.id}>
                    <Link href={`/dashboard/orders/${o.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-zinc-50 sm:gap-4">
                      <span className="w-14 shrink-0 font-medium">#{o.number}</span>
                      <span className="min-w-0 flex-1 truncate text-sm">
                        {o.customerName} <span className="text-zinc-400">· {o.city}</span>
                      </span>
                      <span className="shrink-0 text-sm font-medium tabular-nums">{money(o.total, o.currency)}</span>
                      <OrderStatusBadge status={o.status} />
                      <span className="hidden w-20 text-end text-xs text-zinc-400 sm:block">{timeAgo(o.createdAt, locale, now)}</span>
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
              <h2 className="font-semibold">{t("overview.waitingTeam")}</h2>
            </div>
            <ul className="divide-y divide-zinc-100">
              {waiting.map((w) => (
                <li key={w.id}>
                  <Link href={`/dashboard/inbox?c=${w.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 hover:bg-zinc-50">
                    <span className="w-40 truncate font-medium">{w.name || <span dir="ltr">+{w.phone}</span>}</span>
                    <span dir="auto" className="min-w-0 flex-1 truncate text-sm text-zinc-600">
                      {w.reason}
                    </span>
                    <span className="text-xs text-zinc-400">{timeAgo(w.at, locale, now)}</span>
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
