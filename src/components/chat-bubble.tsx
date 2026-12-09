"use client";

import clsx from "clsx";
import { AlarmClock, AlertCircle, Bot, Check, CheckCheck, Mic, UserRound } from "lucide-react";
import { formatTime, noteText } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/client";
import type { MessageDTO } from "@/lib/serialize";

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
  const { t, locale } = useT();
  if (m.role === "system") {
    return (
      <div className="my-2 flex justify-center">
        <span dir="auto" className="max-w-[85%] rounded-lg bg-white/90 px-3 py-1 text-center text-xs text-zinc-600 shadow-xs">
          {noteText(m.body, t)}
        </span>
      </div>
    );
  }
  const fromCustomer = m.role === "customer";
  const mine = perspective === "store" ? !fromCustomer : fromCustomer;
  const voice = m.kind === "voice";
  return (
    <div className={clsx("my-1 flex", mine ? "justify-end" : "justify-start")}>
      <div
        className={clsx(
          "relative max-w-[85%] rounded-lg px-2.5 pt-1.5 pb-1 text-[14.5px] leading-snug shadow-xs sm:max-w-[78%]",
          mine ? "rounded-se-none bg-wa-out" : "rounded-ss-none bg-white",
        )}
      >
        {perspective === "store" && !fromCustomer && (
          <div className={clsx("mb-0.5 flex items-center gap-1 text-[11px] font-medium", m.role === "ai" ? "text-brand-700" : "text-orange-700")}>
            {m.kind === "reminder" ? <AlarmClock className="size-3" /> : m.role === "ai" ? <Bot className="size-3" /> : <UserRound className="size-3" />}
            {m.kind === "reminder" ? t("chat.reminder") : m.role === "ai" ? t("chat.ai") : t("chat.team")}
          </div>
        )}
        {m.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={m.imageUrl} alt={m.body || t("chat.photo")} className="mb-1 max-h-64 w-60 max-w-full rounded-md object-cover" loading="lazy" />
        )}
        {voice && (
          <div className="mb-1 flex items-center gap-2">
            <Mic className="size-4 shrink-0 text-brand-600" />
            {m.audioUrl ? (
              <audio controls preload="none" src={m.audioUrl} className="h-9 w-56 max-w-full" />
            ) : (
              <span className="text-xs text-zinc-500">{t("chat.voice")}…</span>
            )}
          </div>
        )}
        {(m.body || voice) && (
          <p dir="auto" className={clsx("break-words whitespace-pre-wrap", voice && "text-[13.5px] text-zinc-700 italic")}>
            {voice && !m.body ? (m.audioUrl ? t("chat.voiceUnclear") : "") : <WaText text={m.body} />}
          </p>
        )}
        <div className="mt-0.5 flex items-center justify-end gap-1 text-[10.5px] text-zinc-500">
          <span dir="ltr">{formatTime(m.createdAt, locale)}</span>
          {perspective === "store" && !fromCustomer ? (
            m.status === "failed" ? (
              <AlertCircle className="size-3.5 text-red-500" />
            ) : m.status === "read" ? (
              <CheckCheck className="size-3.5 text-sky-500" />
            ) : m.status === "delivered" ? (
              <CheckCheck className="size-3.5" />
            ) : (
              <Check className="size-3.5" />
            )
          ) : null}
        </div>
        {perspective === "store" && m.status === "failed" && m.error && (
          <p className="mt-1 rounded bg-red-50 px-2 py-1 text-xs text-red-700">{t("chat.notDelivered", { e: m.error })}</p>
        )}
      </div>
    </div>
  );
}

export function TypingBubble() {
  return (
    <div className="my-1 flex justify-start">
      <div className="flex gap-1 rounded-lg rounded-ss-none bg-white px-3 py-3 shadow-xs">
        <span className="typing-dot size-1.5 rounded-full bg-zinc-500" />
        <span className="typing-dot size-1.5 rounded-full bg-zinc-500" />
        <span className="typing-dot size-1.5 rounded-full bg-zinc-500" />
      </div>
    </div>
  );
}
