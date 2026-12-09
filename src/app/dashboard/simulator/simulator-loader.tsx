"use client";

import { Loader2 } from "lucide-react";
import dynamic from "next/dynamic";

// The simulator remembers the test customer in localStorage, so it renders in the browser only.
export const SimulatorLoader = dynamic(() => import("./simulator").then((m) => m.Simulator), {
  ssr: false,
  loading: () => (
    <div className="flex flex-1 items-center justify-center py-24 text-zinc-400">
      <Loader2 className="size-6 animate-spin" />
    </div>
  ),
});
