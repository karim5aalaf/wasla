import { ArrowLeft, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageBody, PageHeader } from "@/components/page-header";
import { Phone } from "@/components/phone";
import { OrderStatusBadge } from "@/components/status-badge";
import { money } from "@/lib/format";
import { formatDateTime, type TKey } from "@/lib/i18n/core";
import { getT } from "@/lib/i18n/server";
import { getSettings } from "@/lib/settings";
import { allowedNext, getOrderWithItems } from "@/lib/store";
import { StatusActions } from "./status-actions";

export async function generateMetadata({ params }: PageProps<"/dashboard/orders/[id]">): Promise<Metadata> {
  const { t } = await getT();
  const order = await getOrderWithItems(Number((await params).id));
  return { title: order ? t("order.title", { n: order.number }) : t("orders.title") };
}

export default async function OrderPage({ params }: PageProps<"/dashboard/orders/[id]">) {
  const { t, locale } = await getT();
  const order = await getOrderWithItems(Number((await params).id));
  if (!order) notFound();
  const store = await getSettings("store");
  const next = allowedNext(order.status);

  return (
    <>
      <PageHeader
        title={t("order.title", { n: order.number })}
        description={t("order.placed", { date: formatDateTime(order.createdAt, locale, store.timezone), source: t(`order.via.${order.source}` as TKey) })}
        actions={
          <>
            <Link href="/dashboard/orders" className="btn-ghost">
              <ArrowLeft className="size-4 rtl:rotate-180" /> {t("order.all")}
            </Link>
            {order.conversationId && (
              <Link href={`/dashboard/inbox?c=${order.conversationId}`} className="btn-secondary">
                <MessageCircle className="size-4" /> {t("order.openChat")}
              </Link>
            )}
          </>
        }
      />
      <PageBody className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <section className="card">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3">
              <h2 className="font-semibold">{t("order.items")}</h2>
              <OrderStatusBadge status={order.status} />
            </div>
            <ul className="divide-y divide-zinc-100">
              {order.items.map((it) => (
                <li key={it.id} className="flex items-center gap-4 px-5 py-3">
                  {it.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={it.imageUrl} alt="" className="size-14 shrink-0 rounded-lg object-cover" />
                  ) : (
                    <div className="size-14 shrink-0 rounded-lg bg-zinc-100" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{it.name}</p>
                    <p className="text-sm text-zinc-500">{[it.size && t("order.size", { s: it.size }), it.color, it.sku].filter(Boolean).join(" · ")}</p>
                  </div>
                  <div className="text-end text-sm">
                    <p className="font-medium tabular-nums">{money(it.unitPrice * it.quantity, order.currency)}</p>
                    <p className="text-zinc-500" dir="ltr">
                      {it.quantity} × {money(it.unitPrice, order.currency)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            <dl className="space-y-1.5 border-t border-zinc-200 px-5 py-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-zinc-500">{t("order.subtotal")}</dt>
                <dd className="tabular-nums">{money(order.subtotal, order.currency)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-zinc-500">{t("order.delivery")}</dt>
                <dd className="tabular-nums">{order.shippingFee === 0 ? t("common.free") : money(order.shippingFee, order.currency)}</dd>
              </div>
              <div className="flex justify-between pt-1.5 text-base font-semibold">
                <dt>{t("order.total")}</dt>
                <dd className="tabular-nums">{money(order.total, order.currency)}</dd>
              </div>
              <div className="flex justify-between text-zinc-500">
                <dt>{t("order.payment")}</dt>
                <dd>{order.paymentMethod === "cash_on_delivery" ? t("order.cod") : order.paymentMethod}</dd>
              </div>
            </dl>
          </section>
          {order.status === "cancelled" && order.cancelReason && (
            <p className="rounded-lg bg-zinc-100 px-4 py-3 text-sm text-zinc-700">
              <strong>{t("order.cancelled")}</strong> <span dir="auto">{order.cancelReason}</span>
            </p>
          )}
        </div>

        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">{t("order.update")}</h2>
            {next.length === 0 ? <p className="text-sm text-zinc-500">{t("order.final", { s: t(`status.${order.status}` as TKey) })}</p> : <StatusActions id={order.id} next={next} />}
          </section>
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">{t("order.details")}</h2>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs text-zinc-500">{t("order.name")}</dt>
                <dd className="font-medium" dir="auto">
                  {order.customerName}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">{t("order.phone")}</dt>
                <dd>
                  <a className="text-brand-700 hover:underline" href={`https://wa.me/${order.phone}`} target="_blank" rel="noreferrer">
                    <Phone phone={order.phone} />
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">{t("order.city")}</dt>
                <dd dir="auto">{order.city}</dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">{t("order.address")}</dt>
                <dd dir="auto">{order.address}</dd>
              </div>
              {order.notes && (
                <div>
                  <dt className="text-xs text-zinc-500">{t("order.notes")}</dt>
                  <dd dir="auto">{order.notes}</dd>
                </div>
              )}
            </dl>
          </section>
        </div>
      </PageBody>
    </>
  );
}
