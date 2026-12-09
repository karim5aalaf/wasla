import { desc, eq, like, or, sql } from "drizzle-orm";
import { Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { db, schema } from "@/db";
import { PageBody, PageHeader } from "@/components/page-header";
import { Phone } from "@/components/phone";
import { money } from "@/lib/format";
import { formatDate, timeAgo } from "@/lib/i18n/core";
import { getT } from "@/lib/i18n/server";
import { getSettings } from "@/lib/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("customers.title") };
}

export default async function CustomersPage({ searchParams }: PageProps<"/dashboard/customers">) {
  const { t, locale } = await getT();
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
      <PageHeader title={t("customers.title")} description={t("customers.description")} />
      <PageBody>
        <form className="mb-4 flex gap-2">
          <input name="q" defaultValue={q} className="input w-full sm:w-72" placeholder={t("customers.search")} />
          <button className="btn-secondary">{t("common.search")}</button>
        </form>
        <div className="card overflow-hidden">
          {rows.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-16 text-sm text-zinc-500">
              <Users className="size-8 text-zinc-300" /> {q ? t("customers.noMatch") : t("customers.none")}
            </div>
          ) : (
            <>
              <ul className="divide-y divide-zinc-100 md:hidden">
                {rows.map((c) => {
                  const conv = latestConv.get(c.id);
                  const body = (
                    <>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{c.name || "—"}</p>
                        <p className="text-xs text-zinc-500">
                          <Phone phone={c.phone} />
                          {c.city ? ` · ${c.city}` : ""}
                        </p>
                      </div>
                      <div className="text-end">
                        <p className="text-sm font-semibold tabular-nums">{money(Number(c.spent), store.currency)}</p>
                        <p className="text-xs text-zinc-500">
                          {t("customers.col.orders")}: {Number(c.orders)}
                        </p>
                      </div>
                    </>
                  );
                  return (
                    <li key={c.id}>
                      {conv ? (
                        <Link href={`/dashboard/inbox?c=${conv}`} className="flex items-center gap-3 px-4 py-3 active:bg-zinc-50">
                          {body}
                        </Link>
                      ) : (
                        <div className="flex items-center gap-3 px-4 py-3">{body}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[720px]">
                  <thead className="border-b border-zinc-200 bg-zinc-50">
                    <tr>
                      <th className="cell-th">{t("customers.col.customer")}</th>
                      <th className="cell-th">{t("customers.col.city")}</th>
                      <th className="cell-th text-end">{t("customers.col.orders")}</th>
                      <th className="cell-th text-end">{t("customers.col.spent")}</th>
                      <th className="cell-th">{t("customers.col.lastOrder")}</th>
                      <th className="cell-th">{t("customers.col.first")}</th>
                      <th className="cell-th"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {rows.map((c) => (
                      <tr key={c.id} className="hover:bg-zinc-50">
                        <td className="cell-td">
                          <p className="font-medium">{c.name || "—"}</p>
                          <p className="text-xs text-zinc-500">
                            <Phone phone={c.phone} />
                          </p>
                        </td>
                        <td className="cell-td text-zinc-600">{c.city || "—"}</td>
                        <td className="cell-td text-end tabular-nums">{Number(c.orders)}</td>
                        <td className="cell-td text-end font-medium tabular-nums">{money(Number(c.spent), store.currency)}</td>
                        <td className="cell-td text-zinc-500">{c.lastOrder ? timeAgo(Number(c.lastOrder), locale) : "—"}</td>
                        <td className="cell-td text-zinc-500">{formatDate(c.createdAt, locale, { day: "numeric", month: "short", year: "numeric" }, store.timezone)}</td>
                        <td className="cell-td text-end">
                          {latestConv.has(c.id) && (
                            <Link href={`/dashboard/inbox?c=${latestConv.get(c.id)}`} className="btn-ghost btn-sm">
                              {t("customers.openChat")}
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </PageBody>
    </>
  );
}
