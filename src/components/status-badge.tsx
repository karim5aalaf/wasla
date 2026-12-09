"use client";

import clsx from "clsx";
import type { TKey } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/client";

const ORDER: Record<string, string> = {
  pending: "bg-amber-100 text-amber-800",
  confirmed: "bg-sky-100 text-sky-800",
  shipped: "bg-violet-100 text-violet-800",
  delivered: "bg-brand-100 text-brand-800",
  cancelled: "bg-zinc-200 text-zinc-700",
};

export function OrderStatusBadge({ status }: { status: string }) {
  const { t } = useT();
  return <span className={clsx("badge", ORDER[status] ?? "bg-zinc-100 text-zinc-700")}>{t(`status.${status}` as TKey)}</span>;
}

export function ModeBadge({ mode }: { mode: "ai" | "human" }) {
  const { t } = useT();
  return mode === "ai" ? (
    <span className="badge bg-brand-50 text-brand-700 ring-1 ring-brand-200">{t("mode.ai")}</span>
  ) : (
    <span className="badge bg-orange-50 text-orange-700 ring-1 ring-orange-200">{t("mode.human")}</span>
  );
}
