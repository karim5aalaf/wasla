"use client";

import clsx from "clsx";
import { useOptimistic, useTransition } from "react";
import { useT } from "@/lib/i18n/client";
import { setProductActive } from "./actions";

export function ActiveToggle({ id, active }: { id: number; active: boolean }) {
  const { t } = useT();
  const [optimistic, setOptimistic] = useOptimistic(active);
  const [, start] = useTransition();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={optimistic}
      aria-label={optimistic ? t("products.hide") : t("products.show")}
      title={optimistic ? t("products.hide") : t("products.show")}
      onClick={() =>
        start(async () => {
          setOptimistic(!optimistic);
          await setProductActive(id, !optimistic);
        })
      }
      className={clsx("relative h-5 w-9 shrink-0 rounded-full transition-colors", optimistic ? "bg-brand-500" : "bg-zinc-300")}
    >
      <span className={clsx("absolute top-0.5 size-4 rounded-full bg-white shadow transition-all", optimistic ? "start-4.5" : "start-0.5")} />
    </button>
  );
}
