"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { OrderStatus } from "@/db/schema";
import { updateOrderStatus } from "../actions";

const LABEL: Record<OrderStatus, string> = {
  pending: "Pending",
  confirmed: "Confirm order",
  shipped: "Mark as shipped",
  delivered: "Mark as delivered",
  cancelled: "Cancel order",
};

export function StatusActions({ id, next }: { id: number; next: OrderStatus[] }) {
  const router = useRouter();
  const [notify, setNotify] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [result, setResult] = useState<{ ok: boolean; message: string; warning?: boolean } | null>(null);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<OrderStatus | null>(null);

  const run = (status: OrderStatus) => {
    setBusy(status);
    start(async () => {
      const r = await updateOrderStatus({ id, status, notify, reason: status === "cancelled" ? reason : undefined });
      setResult(r);
      setBusy(null);
      if (r.ok) {
        setCancelling(false);
        router.refresh();
      }
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2">
        {next
          .filter((s) => s !== "cancelled")
          .map((s) => (
            <button key={s} className="btn-primary w-full" disabled={pending} onClick={() => run(s)}>
              {busy === s && <Loader2 className="size-4 animate-spin" />} {LABEL[s]}
            </button>
          ))}
        {next.includes("cancelled") && !cancelling && (
          <button className="btn-danger w-full" disabled={pending} onClick={() => setCancelling(true)}>
            Cancel order
          </button>
        )}
      </div>
      {cancelling && (
        <div className="space-y-2 rounded-lg border border-red-200 bg-red-50/50 p-3">
          <label className="label" htmlFor="reason">Reason (sent to the customer)</label>
          <input id="reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Out of stock" />
          <p className="hint">Stock for the items goes back to the catalog.</p>
          <div className="flex gap-2">
            <button className="btn-danger flex-1" disabled={pending} onClick={() => run("cancelled")}>
              {busy === "cancelled" && <Loader2 className="size-4 animate-spin" />} Confirm cancel
            </button>
            <button className="btn-ghost" onClick={() => setCancelling(false)}>
              Keep
            </button>
          </div>
        </div>
      )}
      <label className="flex items-center gap-2 text-sm text-zinc-700">
        <input type="checkbox" className="size-4 accent-brand-600" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        Message the customer about the change
      </label>
      {result && (
        <p
          className={`rounded-lg px-3 py-2 text-sm ${
            !result.ok ? "bg-red-50 text-red-700" : result.warning ? "bg-amber-50 text-amber-800" : "bg-brand-50 text-brand-800"
          }`}
        >
          {result.message}
        </p>
      )}
    </div>
  );
}
