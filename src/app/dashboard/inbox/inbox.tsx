"use client";

import clsx from "clsx";
import { ArrowLeft, Bot, CheckCircle2, Hand, Loader2, MessageCircle, RotateCcw, Search, Send, Smartphone } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChatBubble } from "@/components/chat-bubble";
import { ModeBadge, OrderStatusBadge } from "@/components/status-badge";
import { money, timeAgo } from "@/lib/format";
import type { MessageDTO } from "@/lib/serialize";

interface ConvRow {
  id: number;
  channel: "whatsapp" | "simulator";
  mode: "ai" | "human";
  status: "open" | "resolved";
  unread: number;
  handoffReason: string | null;
  preview: string;
  lastMessageAt: number;
  customerName: string | null;
  phone: string;
}

interface Detail {
  conversation: {
    id: number;
    channel: "whatsapp" | "simulator";
    mode: "ai" | "human";
    status: "open" | "resolved";
    handoffReason: string | null;
    lastCustomerMessageAt: number | null;
  };
  customer: { id: number; name: string | null; phone: string; city: string | null; address: string | null; notes: string | null; createdAt: number } | null;
  orders: { id: number; number: number; status: string; total: number; currency: string; createdAt: number }[];
  messages: MessageDTO[];
  serverNow: number;
}

const FILTERS = [
  { id: "all", label: "All" },
  { id: "human", label: "Needs team" },
  { id: "unread", label: "Unread" },
  { id: "ai", label: "AI handling" },
  { id: "resolved", label: "Resolved" },
];

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  if (res.status === 401) {
    // Session expired: reloading lets the server send the user to the sign-in page.
    window.location.reload();
    throw new Error("Signed out");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Something went wrong");
  return json as T;
}

export function Inbox({ initialId }: { initialId: number | null }) {
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [list, setList] = useState<ConvRow[] | null>(null);
  const [activeId, setActiveId] = useState<number | null>(initialId);

  const loadList = useCallback(async () => {
    const params = new URLSearchParams({ filter, ...(q ? { q } : {}) });
    try {
      const data = await api<{ conversations: ConvRow[] }>(`/api/conversations?${params}`);
      setList(data.conversations);
    } catch {
      /* keep previous list */
    }
  }, [filter, q]);

  useEffect(() => {
    const t0 = setTimeout(loadList, q ? 250 : 0);
    const t = setInterval(loadList, 4000);
    return () => {
      clearTimeout(t0);
      clearInterval(t);
    };
  }, [loadList, q]);

  const open = (id: number | null) => {
    setActiveId(id);
    const url = id ? `/dashboard/inbox?c=${id}` : "/dashboard/inbox";
    window.history.replaceState(null, "", url);
  };

  return (
    <div className="flex h-[calc(100vh-3.5rem)] min-h-0 lg:h-screen">
      {/* Conversation list */}
      <section className={clsx("flex w-full flex-col border-r border-zinc-200 bg-white md:w-80 xl:w-96", activeId && "hidden md:flex")}>
        <div className="border-b border-zinc-200 p-3">
          <h1 className="mb-3 px-1 text-lg font-semibold">Inbox</h1>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" />
            <input className="input pl-9" placeholder="Search name or number" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="mt-3 flex flex-wrap gap-1">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={clsx(
                  "rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap",
                  filter === f.id ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200",
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <ul className="flex-1 overflow-y-auto">
          {list === null && (
            <li className="flex justify-center p-8 text-zinc-400">
              <Loader2 className="size-5 animate-spin" />
            </li>
          )}
          {list?.length === 0 && <li className="p-8 text-center text-sm text-zinc-500">No conversations here.</li>}
          {list?.map((c) => (
            <li key={c.id}>
              <button
                onClick={() => open(c.id)}
                className={clsx(
                  "flex w-full gap-3 border-b border-zinc-100 px-4 py-3 text-left hover:bg-zinc-50",
                  activeId === c.id && "bg-brand-50/60 hover:bg-brand-50/60",
                )}
              >
                <div className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-sm font-semibold text-zinc-600">
                  {(c.customerName || "?").slice(0, 1).toUpperCase()}
                  {c.channel === "simulator" && (
                    <Smartphone className="absolute -right-1 -bottom-1 size-4 rounded-full bg-white p-0.5 text-zinc-500" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={clsx("truncate text-sm", c.unread ? "font-semibold" : "font-medium")}>{c.customerName || `+${c.phone}`}</span>
                    <span className="ml-auto shrink-0 text-[11px] text-zinc-400">{timeAgo(c.lastMessageAt)}</span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2">
                    <p dir="auto" className={clsx("flex-1 truncate text-xs", c.unread ? "text-zinc-800" : "text-zinc-500")}>
                      {c.preview.replace(/[*_~]/g, "") || "—"}
                    </p>
                    {c.unread > 0 && (
                      <span className="rounded-full bg-brand-500 px-1.5 text-[11px] leading-[18px] font-semibold text-white">{c.unread}</span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5">
                    <ModeBadge mode={c.mode} />
                    {c.status === "resolved" && <span className="badge bg-zinc-100 text-zinc-500">Resolved</span>}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {activeId ? (
        <Conversation key={activeId} id={activeId} onBack={() => open(null)} onChanged={loadList} />
      ) : (
        <div className="hidden flex-1 flex-col items-center justify-center gap-3 bg-zinc-50 text-zinc-500 md:flex">
          <MessageCircle className="size-10 text-zinc-300" />
          <p className="text-sm">Choose a conversation to read it.</p>
        </div>
      )}
    </div>
  );
}

function Conversation({ id, onBack, onChanged }: { id: number; onBack: () => void; onChanged: () => void }) {
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<string | null>(null);
  const lastId = useRef(0);
  const bottom = useRef<HTMLDivElement>(null);

  const load = useCallback(
    async (full = false) => {
      try {
        const d = await api<Detail>(`/api/conversations/${id}${!full && lastId.current ? `?after=${lastId.current}` : ""}`);
        setData((prev) => {
          if (!prev || full) return d;
          const known = new Set(prev.messages.map((m) => m.id));
          return { ...d, messages: [...prev.messages, ...d.messages.filter((m) => !known.has(m.id))] };
        });
        if (d.messages.length) lastId.current = Math.max(lastId.current, ...d.messages.map((m) => m.id));
        setNotes((n) => (n === null ? d.customer?.notes ?? "" : n));
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not load");
      }
    },
    [id],
  );

  useEffect(() => {
    lastId.current = 0;
    load(true).then(() => api(`/api/conversations/${id}`, { method: "PATCH", body: JSON.stringify({ markRead: true }) }).then(onChanged).catch(() => {}));
    const t = setInterval(() => load(), 2500);
    return () => clearInterval(t);
  }, [id, load, onChanged]);

  const count = data?.messages.length ?? 0;
  useEffect(() => {
    const box = bottom.current?.parentElement;
    if (box) box.scrollTo({ top: box.scrollHeight, behavior: count > 0 ? "smooth" : "auto" });
  }, [count]);

  const patch = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      await api(`/api/conversations/${id}`, { method: "PATCH", body: JSON.stringify(body) });
      await load();
      onChanged();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      await api(`/api/conversations/${id}/messages`, { method: "POST", body: JSON.stringify({ text }) });
      setText("");
      await load();
      onChanged();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not send");
    } finally {
      setSending(false);
    }
  };

  if (!data)
    return (
      <div className="flex flex-1 items-center justify-center text-zinc-400">
        {error ? <p className="text-sm text-red-600">{error}</p> : <Loader2 className="size-6 animate-spin" />}
      </div>
    );

  const { conversation: conv, customer, orders, messages } = data;
  const windowOpen = conv.channel !== "whatsapp" || (conv.lastCustomerMessageAt && data.serverNow - conv.lastCustomerMessageAt < 24 * 3600 * 1000);

  return (
    <div className="flex min-w-0 flex-1">
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
          <button className="btn-ghost -ml-2 p-2 md:hidden" onClick={onBack} aria-label="Back">
            <ArrowLeft className="size-5" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{customer?.name || `+${customer?.phone}`}</p>
            <p className="truncate text-xs text-zinc-500">
              +{customer?.phone} · {conv.channel === "simulator" ? "Test chat (simulator)" : "WhatsApp"}
            </p>
          </div>
          {conv.mode === "ai" ? (
            <button className="btn-secondary" disabled={busy} onClick={() => patch({ mode: "human" })}>
              <Hand className="size-4" /> Take over
            </button>
          ) : (
            <button className="btn-secondary" disabled={busy} onClick={() => patch({ mode: "ai" })}>
              <Bot className="size-4" /> Hand back to AI
            </button>
          )}
          {conv.status === "open" ? (
            <button className="btn-ghost hidden sm:inline-flex" disabled={busy} onClick={() => patch({ status: "resolved" })}>
              <CheckCircle2 className="size-4" /> Resolve
            </button>
          ) : (
            <button className="btn-ghost hidden sm:inline-flex" disabled={busy} onClick={() => patch({ status: "open" })}>
              <RotateCcw className="size-4" /> Reopen
            </button>
          )}
        </header>

        {conv.mode === "human" && (
          <div className="border-b border-orange-200 bg-orange-50 px-4 py-2 text-sm text-orange-800">
            <strong>Your team is handling this chat.</strong> The AI stays quiet{conv.handoffReason ? ` · Reason: ${conv.handoffReason}` : ""}.
          </div>
        )}

        <div className="wa-pattern flex-1 overflow-y-auto px-3 py-4 sm:px-8">
          {messages.map((m) => (
            <ChatBubble key={m.id} m={m} perspective="store" />
          ))}
          <div ref={bottom} />
        </div>

        <form onSubmit={send} className="border-t border-zinc-200 bg-white p-3">
          {!windowOpen && (
            <p className="mb-2 rounded-md bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
              More than 24 hours since this customer&apos;s last message. WhatsApp only allows approved template messages now, so a normal reply
              won&apos;t be delivered.
            </p>
          )}
          <div className="flex items-end gap-2">
            <textarea
              dir="auto"
              rows={1}
              className="input max-h-40 min-h-[42px] resize-none"
              placeholder={conv.mode === "ai" ? "Type a reply (this takes the chat over from the AI)" : "Type a reply"}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(e);
                }
              }}
            />
            <button className="btn-primary h-[42px]" disabled={!text.trim() || sending} aria-label="Send">
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            </button>
          </div>
        </form>
      </section>

      {/* Customer panel */}
      <aside className="hidden w-72 shrink-0 overflow-y-auto border-l border-zinc-200 bg-white p-5 xl:block">
        <div className="flex flex-col items-center text-center">
          <div className="flex size-14 items-center justify-center rounded-full bg-zinc-200 text-lg font-semibold text-zinc-600">
            {(customer?.name || "?").slice(0, 1).toUpperCase()}
          </div>
          <p className="mt-2 font-semibold">{customer?.name || "Unknown name"}</p>
          <p className="text-sm text-zinc-500">+{customer?.phone}</p>
          <div className="mt-2">
            <ModeBadge mode={conv.mode} />
          </div>
        </div>
        <dl className="mt-5 space-y-3 text-sm">
          <div>
            <dt className="text-xs text-zinc-500">City</dt>
            <dd>{customer?.city || "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-zinc-500">Address</dt>
            <dd dir="auto">{customer?.address || "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-zinc-500">Customer since</dt>
            <dd>{customer ? new Date(customer.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—"}</dd>
          </div>
        </dl>

        <div className="mt-5">
          <label className="label text-xs" htmlFor="notes">Private notes</label>
          <textarea
            id="notes"
            className="input text-sm"
            rows={3}
            placeholder="Only your team sees this"
            value={notes ?? ""}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={() => notes !== (customer?.notes ?? "") && patch({ notes: notes ?? "" })}
          />
        </div>

        <div className="mt-5">
          <h3 className="mb-2 text-xs font-medium text-zinc-500">Orders</h3>
          {orders.length === 0 ? (
            <p className="text-sm text-zinc-400">No orders yet.</p>
          ) : (
            <ul className="space-y-2">
              {orders.map((o) => (
                <li key={o.id}>
                  <Link href={`/dashboard/orders/${o.id}`} className="flex items-center justify-between rounded-lg border border-zinc-200 px-3 py-2 text-sm hover:bg-zinc-50">
                    <span className="font-medium">#{o.number}</span>
                    <span className="text-zinc-500">{money(o.total, o.currency)}</span>
                    <OrderStatusBadge status={o.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
