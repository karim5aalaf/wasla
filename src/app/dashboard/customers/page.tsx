import { desc, eq, like, or, sql } from "drizzle-orm";
import { Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { db, schema } from "@/db";
import { PageBody, PageHeader } from "@/components/page-header";
import { money, timeAgo } from "@/lib/format";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage({ searchParams }: PageProps<"/dashboard/customers">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const store = await getSettings("store");

  const spent = sql<number>`coalesce(sum(case when ${schema.orders.status} != 'cancelled' then ${schema.orders.total} end), 0)`;
  const rows = await db
    .select({
      id: schema.customers.id,
      name: schema.customers.name,
      phone: schema.customers.phone,
      city: schema.customers.city,
      createdAt: schema.customers.createdAt,
      orders: sql<number>`count(${schema.orders.id})`,
      spent,
      lastOrder: sql<number | null>`max(${schema.orders.createdAt})`,
    })
    .from(schema.customers)
    .leftJoin(schema.orders, eq(schema.orders.customerId, schema.customers.id))
    .where(q ? or(like(schema.customers.name, `%${q}%`), like(schema.customers.phone, `%${q}%`), like(schema.customers.city, `%${q}%`)) : undefined)
    .groupBy(schema.customers.id)
    .orderBy(desc(spent), desc(schema.customers.createdAt))
    .limit(300);

  const convs = await db.query.conversations.findMany({ columns: { id: true, customerId: true, lastMessageAt: true } });
  const latestConv = new Map<number, number>();
  for (const c of convs.sort((a, b) => a.lastMessageAt.getTime() - b.lastMessageAt.getTime())) latestConv.set(c.customerId, c.id);

  return (
    <>
      <PageHeader title="Customers" description="Everyone who has chatted with your store, with their orders and spending." />
      <PageBody>
        <form className="mb-4 flex gap-2">
          <input name="q" defaultValue={q} className="input w-72" placeholder="Search name, number or city" />
          <button className="btn-secondary">Search</button>
        </form>
        <div className="card overflow-x-auto">
          {rows.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-16 text-sm text-zinc-500">
              <Users className="size-8 text-zinc-300" /> No customers {q ? "match" : "yet"}.
            </div>
          ) : (
            <table className="w-full min-w-[720px]">
              <thead className="border-b border-zinc-200 bg-zinc-50">
                <tr>
                  <th className="cell-th">Customer</th>
                  <th className="cell-th">City</th>
                  <th className="cell-th text-right">Orders</th>
                  <th className="cell-th text-right">Spent</th>
                  <th className="cell-th">Last order</th>
                  <th className="cell-th">First contact</th>
                  <th className="cell-th"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {rows.map((c) => (
                  <tr key={c.id} className="hover:bg-zinc-50">
                    <td className="cell-td">
                      <p className="font-medium">{c.name || "—"}</p>
                      <p className="text-xs text-zinc-500">+{c.phone}</p>
                    </td>
                    <td className="cell-td text-zinc-600">{c.city || "—"}</td>
                    <td className="cell-td text-right tabular-nums">{Number(c.orders)}</td>
                    <td className="cell-td text-right font-medium tabular-nums">{money(Number(c.spent), store.currency)}</td>
                    <td className="cell-td text-zinc-500">{c.lastOrder ? timeAgo(Number(c.lastOrder)) : "—"}</td>
                    <td className="cell-td text-zinc-500">{c.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</td>
                    <td className="cell-td text-right">
                      {latestConv.has(c.id) && (
                        <Link href={`/dashboard/inbox?c=${latestConv.get(c.id)}`} className="btn-ghost btn-sm">
                          Open chat
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </PageBody>
    </>
  );
}
