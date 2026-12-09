import clsx from "clsx";
import { AlertCircle, Bot, Check, CheckCheck, UserRound } from "lucide-react";
import type { MessageDTO } from "@/lib/serialize";

function time(ms: number) {
  return new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

/** Renders WhatsApp-style *bold* and _italic_ safely (no HTML injection). */
export function WaText({ text }: { text: string }) {
  const parts = text.split(/(\*[^*\n]+\*|_[^_\n]+_)/g);
  return (
    <>
      {parts.map((p, i) =>
        /^\*[^*]+\*$/.test(p) ? (
          <strong key={i}>{p.slice(1, -1)}</strong>
        ) : /^_[^_]+_$/.test(p) ? (
          <em key={i}>{p.slice(1, -1)}</em>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

export function ChatBubble({ m, perspective }: { m: MessageDTO; perspective: "store" | "customer" }) {
  if (m.role === "system") {
    return (
      <div className="my-2 flex justify-center">
        <span className="max-w-[85%] rounded-lg bg-white/90 px-3 py-1 text-center text-xs text-zinc-600 shadow-xs">{m.body}</span>
      </div>
    );
  }
  const fromCustomer = m.role === "customer";
  const mine = perspective === "store" ? !fromCustomer : fromCustomer;
  return (
    <div className={clsx("my-1 flex", mine ? "justify-end" : "justify-start")}>
      <div
        className={clsx(
          "relative max-w-[78%] rounded-lg px-2.5 pt-1.5 pb-1 text-[14.5px] leading-snug shadow-xs",
          mine ? "rounded-tr-none bg-wa-out" : "rounded-tl-none bg-white",
        )}
      >
        {perspective === "store" && !fromCustomer && (
          <div className={clsx("mb-0.5 flex items-center gap-1 text-[11px] font-medium", m.role === "ai" ? "text-brand-700" : "text-orange-700")}>
            {m.role === "ai" ? <Bot className="size-3" /> : <UserRound className="size-3" />}
            {m.role === "ai" ? "AI assistant" : "Team"}
          </div>
        )}
        {m.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={m.imageUrl} alt={m.body || "Product photo"} className="mb-1 max-h-64 w-60 rounded-md object-cover" loading="lazy" />
        )}
        {m.body && (
          <p dir="auto" className="break-words whitespace-pre-wrap">
            <WaText text={m.body} />
          </p>
        )}
        <div className="mt-0.5 flex items-center justify-end gap-1 text-[10.5px] text-zinc-500">
          {time(m.createdAt)}
          {perspective === "store" && !fromCustomer && m.status === "failed" ? (
            <AlertCircle className="size-3.5 text-red-500" />
          ) : perspective === "store" && !fromCustomer ? (
            m.status === "read" ? (
              <CheckCheck className="size-3.5 text-sky-500" />
            ) : m.status === "delivered" ? (
              <CheckCheck className="size-3.5" />
            ) : (
              <Check className="size-3.5" />
            )
          ) : null}
        </div>
        {perspective === "store" && m.status === "failed" && m.error && (
          <p className="mt-1 rounded bg-red-50 px-2 py-1 text-xs text-red-700">Not delivered: {m.error}</p>
        )}
      </div>
    </div>
  );
}

export function TypingBubble() {
  return (
    <div className="my-1 flex justify-start">
      <div className="flex gap-1 rounded-lg rounded-tl-none bg-white px-3 py-3 shadow-xs">
        <span className="typing-dot size-1.5 rounded-full bg-zinc-500" />
        <span className="typing-dot size-1.5 rounded-full bg-zinc-500" />
        <span className="typing-dot size-1.5 rounded-full bg-zinc-500" />
      </div>
    </div>
  );
}
