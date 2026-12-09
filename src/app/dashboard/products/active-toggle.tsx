"use client";

import clsx from "clsx";
import { useOptimistic, useTransition } from "react";
import { setProductActive } from "./actions";

export function ActiveToggle({ id, active }: { id: number; active: boolean }) {
  const [optimistic, setOptimistic] = useOptimistic(active);
  const [, start] = useTransition();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={optimistic}
      aria-label={optimistic ? "Hide from the assistant" : "Show to the assistant"}
      onClick={() =>
        start(async () => {
          setOptimistic(!optimistic);
          await setProductActive(id, !optimistic);
        })
      }
      className={clsx("relative h-5 w-9 rounded-full transition-colors", optimistic ? "bg-brand-500" : "bg-zinc-300")}
    >
      <span className={clsx("absolute top-0.5 size-4 rounded-full bg-white shadow transition-all", optimistic ? "left-4.5" : "left-0.5")} />
    </button>
  );
}
