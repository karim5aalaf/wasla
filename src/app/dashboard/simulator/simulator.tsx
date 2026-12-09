"use client";

import { ArrowLeft, Loader2, MoreVertical, RotateCcw, Send, Settings2, Sparkles, Video } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChatBubble, TypingBubble } from "@/components/chat-bubble";
import type { MessageDTO } from "@/lib/serialize";

const SAMPLES = [
  "السلام عليكم، عندكم فساتين سهرة؟",
  "I need a gift for my dad, a watch under $150",
  "What's your return policy?",
  "عايز أطلب قميص أوكسفورد أبيض مقاس L",
  "Where is my order?",
  "I want to talk to a person",
];

const DEFAULT_IDENTITY = { phone: "201000000001", name: "Test Customer", convId: null as number | null };

/** The test customer is remembered in this browser (the component only renders on the client). */
function loadIdentity() {
  try {
    const s = JSON.parse(localStorage.getItem("wasla-sim") ?? "{}");
    return {
      phone: typeof s.phone === "string" && s.phone ? s.phone : DEFAULT_IDENTITY.phone,
      name: typeof s.name === "string" && s.name ? s.name : DEFAULT_IDENTITY.name,
      convId: typeof s.convId === "number" ? s.convId : null,
    };
  } catch {
    return DEFAULT_IDENTITY;
  }
}

interface Detail {
  conversation: { id: number; mode: "ai" | "human" };
  messages: MessageDTO[];
}

export function Simulator({
  storeName,
  assistantName,
  ready,
  enabled,
  provider,
}: {
  storeName: string;
  assistantName: string;
  ready: boolean;
  enabled: boolean;
  provider: string;
}) {
  const [identity, setIdentity] = useState<{ phone: string; name: string; convId: number | null }>(() => loadIdentity());
  const { phone, name, convId } = identity;
  // Messages are stored together with the chat they belong to, so switching chats never shows stale messages.
  const [chat, setChat] = useState<{ convId: number | null; mode: "ai" | "human"; messages: MessageDTO[] }>({ convId: null, mode: "ai", messages: [] });
  const messages = chat.convId === convId ? chat.messages : [];
  const mode = chat.convId === convId ? chat.mode : "ai";
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState(0);
  const [now, setNow] = useState(0);
  const lastId = useRef<{ convId: number | null; id: number }>({ convId: null, id: 0 });
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    localStorage.setItem("wasla-sim", JSON.stringify(identity));
  }, [identity]);

  const poll = useCallback(async () => {
    if (!convId) return;
    if (lastId.current.convId !== convId) lastId.current = { convId, id: 0 };
    const after = lastId.current.id;
    const res = await fetch(`/api/conversations/${convId}${after ? `?after=${after}` : ""}`);
    if (res.status === 404) {
      setIdentity((s) => ({ ...s, convId: null }));
      return;
    }
    if (!res.ok) return;
    const d: Detail = await res.json();
    if (d.messages.length) lastId.current.id = Math.max(after, ...d.messages.map((m) => m.id));
    setChat((prev) => {
      const base = prev.convId === convId && after ? prev.messages : [];
      const known = new Set(base.map((m) => m.id));
      return { convId, mode: d.conversation.mode, messages: [...base, ...d.messages.filter((m) => !known.has(m.id))] };
    });
  }, [convId]);

  useEffect(() => {
    const first = setTimeout(poll, 0);
    const t = setInterval(poll, 1500);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [poll]);

  // Show "typing…" while the last message is from the customer and the AI is handling the chat
  const last = [...messages].reverse().find((m) => m.role !== "system");
  const awaiting = mode === "ai" && ready && last?.role === "customer";
  useEffect(() => {
    if (!awaiting) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [awaiting]);
  const slow = awaiting && sentAt > 0 && now - sentAt > 45_000;

  useEffect(() => {
    const box = bottom.current?.parentElement;
    if (box) box.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
  }, [messages.length, awaiting]);

  const send = async (body: string) => {
    if (!body.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/simulator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, name, text: body }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not send");
      setText("");
      setSentAt(Date.now());
      setNow(Date.now());
      if (json.conversationId !== convId) setIdentity((s) => ({ ...s, convId: json.conversationId }));
      else await poll();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send");
    } finally {
      setSending(false);
    }
  };

  const reset = async () => {
    if (!confirm("Start a new test chat? The messages are deleted; any orders stay in your dashboard.")) return;
    await fetch(`/api/simulator?phone=${encodeURIComponent(phone)}`, { method: "DELETE" });
    lastId.current = { convId, id: 0 };
    setChat({ convId, mode: "ai", messages: [] });
    await poll();
  };

  return (
    <main className="grid flex-1 gap-8 px-4 py-6 sm:px-8 lg:grid-cols-[minmax(0,420px)_1fr]">
      {/* Phone */}
      <div className="mx-auto w-full max-w-[420px]">
        <div className="overflow-hidden rounded-[2.2rem] border-[10px] border-zinc-900 bg-zinc-900 shadow-2xl">
          <div className="flex items-center gap-3 bg-[#008069] px-3 py-2.5 text-white">
            <ArrowLeft className="size-5 opacity-90" />
            <div className="flex size-9 items-center justify-center rounded-full bg-white/20 text-sm font-semibold">{storeName.slice(0, 1)}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] leading-tight font-medium">{storeName}</p>
              <p className="text-xs text-white/80">{awaiting ? "typing…" : "online"}</p>
            </div>
            <Video className="size-5 opacity-90" />
            <MoreVertical className="size-5 opacity-90" />
          </div>
          <div className="wa-pattern h-[560px] overflow-y-auto px-3 py-3">
            <div className="mx-auto mb-3 w-fit max-w-[90%] rounded-lg bg-[#fff5c4] px-3 py-1.5 text-center text-[11.5px] text-zinc-700">
              🔒 Test chat. Messages go to your AI assistant, {assistantName}.
            </div>
            {messages
              .filter((m) => m.role !== "system")
              .map((m) => (
                <ChatBubble key={m.id} m={m} perspective="customer" />
              ))}
            {awaiting && <TypingBubble />}
            {slow && <p className="my-2 text-center text-xs text-zinc-600">Still thinking… the AI provider is slow right now.</p>}
            <div ref={bottom} />
          </div>
          <form
            className="flex items-end gap-2 bg-[#f0f2f5] px-2 py-2"
            onSubmit={(e) => {
              e.preventDefault();
              send(text);
            }}
          >
            <textarea
              dir="auto"
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(text);
                }
              }}
              placeholder="Message"
              className="max-h-28 min-h-[40px] flex-1 resize-none rounded-full border-0 bg-white px-4 py-2.5 text-[15px] focus:ring-0 focus:outline-none"
            />
            <button
              disabled={!text.trim() || sending}
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#008069] text-white disabled:opacity-60"
              aria-label="Send"
            >
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            </button>
          </form>
        </div>
        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      </div>

      {/* Side panel */}
      <div className="space-y-5">
        {!ready && (
          <div className="card border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">{enabled ? "The assistant needs an API key" : "The assistant is switched off"}</p>
            <p className="mt-1">
              {enabled
                ? `Add your ${provider === "claude" ? "Claude" : provider === "openai" ? "OpenAI" : "Gemini"} API key in Settings → AI, then come back. Until then, customers get a polite "a team member will reply" message and the chat goes to your inbox.`
                : "Turn it on in Settings → AI. While it's off, every chat waits for your team in the inbox."}
            </p>
            <Link href="/dashboard/settings?tab=ai" className="btn-secondary mt-3">
              <Settings2 className="size-4" /> Open AI settings
            </Link>
          </div>
        )}

        {mode === "human" && (
          <div className="card border-orange-200 bg-orange-50 p-4 text-sm text-orange-900">
            This chat was handed to your team, so the AI won&apos;t answer.{" "}
            {convId && (
              <Link className="font-medium underline" href={`/dashboard/inbox?c=${convId}`}>
                Reply from the inbox
              </Link>
            )}{" "}
            or start a new test chat.
          </div>
        )}

        <div className="card p-5">
          <h2 className="flex items-center gap-2 font-semibold">
            <Sparkles className="size-4 text-brand-600" /> Try these
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {SAMPLES.map((s) => (
              <button key={s} dir="auto" onClick={() => send(s)} disabled={sending} className="rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-sm hover:border-brand-300 hover:bg-brand-50">
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <h2 className="font-semibold">Test customer</h2>
          <p className="mt-1 text-sm text-zinc-500">Change the number to test as a new customer. Each number has its own chat and order history.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="sim-name">Name</label>
              <input id="sim-name" className="input" value={name} onChange={(e) => setIdentity((s) => ({ ...s, name: e.target.value }))} />
            </div>
            <div>
              <label className="label" htmlFor="sim-phone">WhatsApp number</label>
              <input
                id="sim-phone"
                className="input"
                value={phone}
                onChange={(e) => {
                  const digits = e.target.value.replace(/[^\d]/g, "");
                  setIdentity((s) => ({ ...s, phone: digits, convId: null }));
                }}
              />
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn-secondary" onClick={reset}>
              <RotateCcw className="size-4" /> New test chat
            </button>
            {convId && (
              <Link className="btn-ghost" href={`/dashboard/inbox?c=${convId}`}>
                See it in the inbox
              </Link>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
