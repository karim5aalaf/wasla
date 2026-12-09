import { ArrowLeft, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageBody, PageHeader } from "@/components/page-header";
import { OrderStatusBadge } from "@/components/status-badge";
import { money } from "@/lib/format";
import { allowedNext, getOrderWithItems } from "@/lib/store";
import { StatusActions } from "./status-actions";

export const metadata: Metadata = { title: "Order" };

export default async function OrderPage({ params }: PageProps<"/dashboard/orders/[id]">) {
  const order = await getOrderWithItems(Number((await params).id));
  if (!order) notFound();
  const next = allowedNext(order.status);

  return (
    <>
      <PageHeader
        title={`Order #${order.number}`}
        description={
          <>
            Placed {order.createdAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} via{" "}
            {order.source === "simulator" ? "a test chat" : order.source === "whatsapp" ? "WhatsApp" : "the dashboard"}
          </>
        }
        actions={
          <>
            <Link href="/dashboard/orders" className="btn-ghost">
              <ArrowLeft className="size-4" /> All orders
            </Link>
            {order.conversationId && (
              <Link href={`/dashboard/inbox?c=${order.conversationId}`} className="btn-secondary">
                <MessageCircle className="size-4" /> Open chat
              </Link>
            )}
          </>
        }
      />
      <PageBody className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <section className="card">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3">
              <h2 className="font-semibold">Items</h2>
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
                    <p className="text-sm text-zinc-500">
                      {[it.size && `Size ${it.size}`, it.color, it.sku].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <div className="text-right text-sm">
                    <p className="font-medium tabular-nums">{money(it.unitPrice * it.quantity, order.currency)}</p>
                    <p className="text-zinc-500">
                      {it.quantity} × {money(it.unitPrice, order.currency)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            <dl className="space-y-1.5 border-t border-zinc-200 px-5 py-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-zinc-500">Subtotal</dt>
                <dd className="tabular-nums">{money(order.subtotal, order.currency)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-zinc-500">Delivery</dt>
                <dd className="tabular-nums">{order.shippingFee === 0 ? "Free" : money(order.shippingFee, order.currency)}</dd>
              </div>
              <div className="flex justify-between pt-1.5 text-base font-semibold">
                <dt>Total</dt>
                <dd className="tabular-nums">{money(order.total, order.currency)}</dd>
              </div>
              <div className="flex justify-between text-zinc-500">
                <dt>Payment</dt>
                <dd>{order.paymentMethod === "cash_on_delivery" ? "Cash on delivery" : order.paymentMethod}</dd>
              </div>
            </dl>
          </section>
          {order.status === "cancelled" && order.cancelReason && (
            <p className="rounded-lg bg-zinc-100 px-4 py-3 text-sm text-zinc-700">
              <strong>Cancelled:</strong> {order.cancelReason}
            </p>
          )}
        </div>

        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Update status</h2>
            {next.length === 0 ? (
              <p className="text-sm text-zinc-500">This order is {order.status}. No further changes.</p>
            ) : (
              <StatusActions id={order.id} next={next} />
            )}
          </section>
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Delivery details</h2>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs text-zinc-500">Name</dt>
                <dd className="font-medium">{order.customerName}</dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">Phone</dt>
                <dd>
                  <a className="text-brand-700 hover:underline" href={`https://wa.me/${order.phone}`} target="_blank" rel="noreferrer">
                    +{order.phone}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">City</dt>
                <dd>{order.city}</dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">Address</dt>
                <dd dir="auto">{order.address}</dd>
              </div>
              {order.notes && (
                <div>
                  <dt className="text-xs text-zinc-500">Notes</dt>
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
