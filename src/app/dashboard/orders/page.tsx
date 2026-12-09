import clsx from "clsx";
import { and, desc, eq, like, or, sql, type SQL } from "drizzle-orm";
import { Download, ShoppingBag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { db, schema } from "@/db";
import { orderStatuses } from "@/db/schema";
import { PageBody, PageHeader } from "@/components/page-header";
import { OrderStatusBadge } from "@/components/status-badge";
import { money } from "@/lib/format";

export const metadata: Metadata = { title: "Orders" };

const PAGE = 25;

export default async function OrdersPage({ searchParams }: PageProps<"/dashboard/orders">) {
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

  const [rows, [{ total }], counts] = await Promise.all([
    db.query.orders.findMany({ where: filter, orderBy: desc(schema.orders.createdAt), limit: PAGE, offset: (page - 1) * PAGE }),
    db.select({ total: sql<number>`count(*)` }).from(schema.orders).where(filter),
    db.select({ status: schema.orders.status, n: sql<number>`count(*)` }).from(schema.orders).groupBy(schema.orders.status),
  ]);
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
        title="Orders"
        description="Orders placed by the assistant on WhatsApp and in test chats."
        actions={
          <a href={`/api/orders/export${qs({})}`} className="btn-secondary">
            <Download className="size-4" /> Export CSV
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
                  "rounded-full px-3 py-1.5 text-sm font-medium capitalize",
                  status === s ? "bg-zinc-900 text-white" : "bg-white text-zinc-600 ring-1 ring-zinc-200 hover:bg-zinc-50",
                )}
              >
                {s} <span className="ml-1 opacity-60">{s === "all" ? all : countBy.get(s as never) ?? 0}</span>
              </Link>
            ))}
          </div>
          <form className="flex gap-2">
            {status !== "all" && <input type="hidden" name="status" value={status} />}
            <input name="q" defaultValue={q} className="input w-64" placeholder="Order #, name, phone or city" />
            <button className="btn-secondary">Search</button>
          </form>
        </div>

        <div className="card overflow-hidden">
          {rows.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-16 text-center text-zinc-500">
              <ShoppingBag className="size-8 text-zinc-300" />
              <p className="text-sm">{q || status !== "all" ? "No orders match." : "No orders yet. They appear here as soon as the assistant takes one."}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px]">
                <thead className="border-b border-zinc-200 bg-zinc-50">
                  <tr>
                    <th className="cell-th">Order</th>
                    <th className="cell-th">Customer</th>
                    <th className="cell-th">City</th>
                    <th className="cell-th">Items</th>
                    <th className="cell-th text-right">Total</th>
                    <th className="cell-th">Status</th>
                    <th className="cell-th">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {rows.map((o) => (
                    <tr key={o.id} className="relative hover:bg-zinc-50">
                      <td className="cell-td font-medium">
                        <Link href={`/dashboard/orders/${o.id}`} className="after:absolute after:inset-0">
                          #{o.number}
                        </Link>
                        {o.source === "simulator" && <span className="badge ml-2 bg-zinc-100 text-zinc-500">test</span>}
                      </td>
                      <td className="cell-td">
                        <div className="font-medium">{o.customerName}</div>
                        <div className="text-xs text-zinc-500">+{o.phone}</div>
                      </td>
                      <td className="cell-td text-zinc-600">{o.city}</td>
                      <td className="cell-td text-zinc-600">{itemsBy.get(o.id) ?? 0}</td>
                      <td className="cell-td text-right font-medium tabular-nums">{money(o.total, o.currency)}</td>
                      <td className="cell-td">
                        <OrderStatusBadge status={o.status} />
                      </td>
                      <td className="cell-td text-zinc-500">
                        {o.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}{" "}
                        {o.createdAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {pages > 1 && (
          <div className="mt-4 flex items-center justify-between text-sm text-zinc-600">
            <span>
              Page {page} of {pages}
            </span>
            <div className="flex gap-2">
              {page > 1 && <Link className="btn-secondary" href={`/dashboard/orders${qs({ page: page - 1 })}`}>Previous</Link>}
              {page < pages && <Link className="btn-secondary" href={`/dashboard/orders${qs({ page: page + 1 })}`}>Next</Link>}
            </div>
          </div>
        )}
      </PageBody>
    </>
  );
}
