import clsx from "clsx";
import { and, desc, eq, like, or, sql, type SQL } from "drizzle-orm";
import { Download, ShoppingBag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { db, schema } from "@/db";
import { orderStatuses } from "@/db/schema";
import { PageBody, PageHeader } from "@/components/page-header";
import { Phone } from "@/components/phone";
import { OrderStatusBadge } from "@/components/status-badge";
import { money } from "@/lib/format";
import { formatDate, formatTime, type TKey } from "@/lib/i18n/core";
import { getT } from "@/lib/i18n/server";
import { getSettings } from "@/lib/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("orders.title") };
}

const PAGE = 25;

export default async function OrdersPage({ searchParams }: PageProps<"/dashboard/orders">) {
  const { t, locale } = await getT();
  const sp = await searchParams;
  const status = typeof sp.status === "string" && (orderStatuses as readonly string[]).includes(sp.status) ? sp.status : "all";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const page = Math.max(1, Number(sp.page) || 1);

  const where: SQL[] = [];
  if (status !== "all") where.push(eq(schema.orders.status, status as (typeof orderStatuses)[number]));
  if (q) {
    const n = Number(q.replace("#", ""));
    where.push(
      or(
        like(schema.orders.customerName, `%${q}%`),
        like(schema.orders.phone, `%${q}%`),
        like(schema.orders.city, `%${q}%`),
        ...(Number.isFinite(n) && n > 0 ? [eq(schema.orders.number, n)] : []),
      )!,
    );
  }
  const filter = where.length ? and(...where) : undefined;

  const [rows, [{ total }], counts, store] = await Promise.all([
    db.query.orders.findMany({ where: filter, orderBy: desc(schema.orders.createdAt), limit: PAGE, offset: (page - 1) * PAGE }),
    db.select({ total: sql<number>`count(*)` }).from(schema.orders).where(filter),
    db.select({ status: schema.orders.status, n: sql<number>`count(*)` }).from(schema.orders).groupBy(schema.orders.status),
    getSettings("store"),
  ]);
  const zone = store.timezone;
  const itemCounts = rows.length
    ? await db
        .select({ orderId: schema.orderItems.orderId, n: sql<number>`sum(${schema.orderItems.quantity})` })
        .from(schema.orderItems)
        .where(sql`${schema.orderItems.orderId} in (${sql.join(rows.map((r) => sql`${r.id}`), sql`, `)})`)
        .groupBy(schema.orderItems.orderId)
    : [];
  const itemsBy = new Map(itemCounts.map((c) => [c.orderId, Number(c.n)]));
  const countBy = new Map(counts.map((c) => [c.status, Number(c.n)]));
  const all = counts.reduce((s, c) => s + Number(c.n), 0);
  const pages = Math.max(1, Math.ceil(Number(total) / PAGE));
  const qs = (o: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const merged = { status: status === "all" ? undefined : status, q: q || undefined, ...o };
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "") p.set(k, String(v));
    const s = p.toString();
    return s ? `?${s}` : "";
  };

  return (
    <>
      <PageHeader
        title={t("orders.title")}
        description={t("orders.description")}
        actions={
          <a href={`/api/orders/export${qs({})}`} className="btn-secondary">
            <Download className="size-4" /> {t("orders.export")}
          </a>
        }
      />
      <PageBody>
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {["all", ...orderStatuses].map((s) => (
              <Link
                key={s}
                href={`/dashboard/orders${qs({ status: s === "all" ? undefined : s, page: undefined })}`}
                className={clsx(
                  "rounded-full px-3 py-1.5 text-sm font-medium",
                  status === s ? "bg-zinc-900 text-white" : "bg-white text-zinc-600 ring-1 ring-zinc-200 hover:bg-zinc-50",
                )}
              >
                {s === "all" ? t("common.all") : t(`status.${s}` as TKey)} <span className="ms-1 opacity-60">{s === "all" ? all : (countBy.get(s as never) ?? 0)}</span>
              </Link>
            ))}
          </div>
          <form className="flex gap-2">
            {status !== "all" && <input type="hidden" name="status" value={status} />}
            <input name="q" defaultValue={q} className="input w-full sm:w-64" placeholder={t("orders.search")} />
            <button className="btn-secondary">{t("common.search")}</button>
          </form>
        </div>

        <div className="card overflow-hidden">
          {rows.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-16 text-center text-zinc-500">
              <ShoppingBag className="size-8 text-zinc-300" />
              <p className="text-sm">{q || status !== "all" ? t("orders.noMatch") : t("orders.empty")}</p>
            </div>
          ) : (
            <>
              {/* Phones: cards */}
              <ul className="divide-y divide-zinc-100 md:hidden">
                {rows.map((o) => (
                  <li key={o.id}>
                    <Link href={`/dashboard/orders/${o.id}`} className="flex items-center gap-3 px-4 py-3 active:bg-zinc-50">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">
                          #{o.number} <span className="font-normal text-zinc-500">· {o.customerName}</span>
                        </p>
                        <p className="text-xs text-zinc-500">
                          {o.city} · {t("orders.col.items")}: {itemsBy.get(o.id) ?? 0} · {formatDate(o.createdAt, locale, undefined, zone)}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className="text-sm font-semibold tabular-nums">{money(o.total, o.currency)}</span>
                        <OrderStatusBadge status={o.status} />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
              {/* Larger screens: table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[720px]">
                  <thead className="border-b border-zinc-200 bg-zinc-50">
                    <tr>
                      <th className="cell-th">{t("orders.col.order")}</th>
                      <th className="cell-th">{t("orders.col.customer")}</th>
                      <th className="cell-th">{t("orders.col.city")}</th>
                      <th className="cell-th">{t("orders.col.items")}</th>
                      <th className="cell-th text-end">{t("orders.col.total")}</th>
                      <th className="cell-th">{t("orders.col.status")}</th>
                      <th className="cell-th">{t("orders.col.date")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {rows.map((o) => (
                      <tr key={o.id} className="relative hover:bg-zinc-50">
                        <td className="cell-td font-medium">
                          <Link href={`/dashboard/orders/${o.id}`} className="after:absolute after:inset-0">
                            #{o.number}
                          </Link>
                          {o.source === "simulator" && <span className="badge ms-2 bg-zinc-100 text-zinc-500">{t("orders.test")}</span>}
                        </td>
                        <td className="cell-td">
                          <div className="font-medium">{o.customerName}</div>
                          <div className="text-xs text-zinc-500">
                            <Phone phone={o.phone} />
                          </div>
                        </td>
                        <td className="cell-td text-zinc-600">{o.city}</td>
                        <td className="cell-td text-zinc-600">{itemsBy.get(o.id) ?? 0}</td>
                        <td className="cell-td text-end font-medium tabular-nums">{money(o.total, o.currency)}</td>
                        <td className="cell-td">
                          <OrderStatusBadge status={o.status} />
                        </td>
                        <td className="cell-td text-zinc-500">
                          {formatDate(o.createdAt, locale, undefined, zone)} <span dir="ltr">{formatTime(o.createdAt, locale, zone)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {pages > 1 && (
          <div className="mt-4 flex items-center justify-between text-sm text-zinc-600">
            <span>{t("common.pageOf", { p: page, n: pages })}</span>
            <div className="flex gap-2">
              {page > 1 && (
                <Link className="btn-secondary" href={`/dashboard/orders${qs({ page: page - 1 })}`}>
                  {t("common.previous")}
                </Link>
              )}
              {page < pages && (
                <Link className="btn-secondary" href={`/dashboard/orders${qs({ page: page + 1 })}`}>
                  {t("common.next")}
                </Link>
              )}
            </div>
          </div>
        )}
      </PageBody>
    </>
  );
}
