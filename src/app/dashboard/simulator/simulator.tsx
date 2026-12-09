"use client";

import { ArrowLeft, Loader2, Mic, MoreVertical, RotateCcw, Send, Settings2, Sparkles, Trash2, Video } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChatBubble, TypingBubble } from "@/components/chat-bubble";
import { useT } from "@/lib/i18n/client";
import type { MessageDTO } from "@/lib/serialize";
import { toWav } from "@/lib/wav";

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

const PROVIDER_NAME: Record<string, string> = { claude: "Claude", openai: "OpenAI", gemini: "Gemini" };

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
  const { t } = useT();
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
  const bottom = useRef<HTMLDivElement>(null);

  // Voice recording
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const [recording, setRecording] = useState<{ startedAt: number } | null>(null);
  const [recSeconds, setRecSeconds] = useState(0);

  useEffect(() => {
    localStorage.setItem("wasla-sim", JSON.stringify(identity));
  }, [identity]);

  // Leaving the page while recording: switch the microphone off
  useEffect(
    () => () => {
      const rec = recorder.current;
      if (rec) {
        rec.onstop = null;
        if (rec.state !== "inactive") rec.stop();
        rec.stream.getTracks().forEach((tr) => tr.stop());
      }
    },
    [],
  );

  /** Fetch the whole chat; cheap enough for a test chat and picks up voice-note transcripts. */
  const poll = useCallback(async () => {
    if (!convId) return;
    const res = await fetch(`/api/conversations/${convId}`);
    if (res.status === 404) {
      setIdentity((s) => ({ ...s, convId: null }));
      return;
    }
    if (!res.ok) return;
    const d: Detail = await res.json();
    setChat({ convId, mode: d.conversation.mode, messages: d.messages });
  }, [convId]);

  useEffect(() => {
    const first = setTimeout(poll, 0);
    const timer = setInterval(poll, 1500);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [poll]);

  // Show "typing…" while the last message is from the customer and the AI is handling the chat
  const last = [...messages].reverse().find((m) => m.role !== "system");
  const awaiting = mode === "ai" && ready && last?.role === "customer";
  useEffect(() => {
    if (!awaiting && !recording) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (recording) setRecSeconds(Math.floor((Date.now() - recording.startedAt) / 1000));
    }, 500);
    return () => clearInterval(timer);
  }, [awaiting, recording]);
  const slow = awaiting && sentAt > 0 && now - sentAt > 45_000;

  useEffect(() => {
    const box = bottom.current?.parentElement;
    if (box) box.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
  }, [messages.length, awaiting]);

  const afterSend = async (conversationId: number) => {
    setSentAt(Date.now());
    setNow(Date.now());
    if (conversationId !== convId) setIdentity((s) => ({ ...s, convId: conversationId }));
    else await poll();
  };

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
      if (!res.ok) throw new Error(json.error || t("sim.couldNotSend"));
      setText("");
      await afterSend(json.conversationId);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("sim.couldNotSend"));
    } finally {
      setSending(false);
    }
  };

  const startRecording = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return setError(t("sim.micUnsupported"));
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunks.current = [];
      rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      rec.start();
      recorder.current = rec;
      setRecSeconds(0);
      setRecording({ startedAt: Date.now() });
    } catch {
      setError(t("sim.micDenied"));
    }
  };

  const stopRecording = (sendIt: boolean) =>
    new Promise<void>((resolve) => {
      const rec = recorder.current;
      if (!rec) return resolve();
      rec.onstop = async () => {
        rec.stream.getTracks().forEach((tr) => tr.stop());
        recorder.current = null;
        const duration = recording ? Date.now() - recording.startedAt : 0;
        setRecording(null);
        if (!sendIt) return resolve();
        if (duration < 800) {
          setError(t("sim.voiceTooShort"));
          return resolve();
        }
        setSending(true);
        try {
          const wav = await toWav(new Blob(chunks.current, { type: rec.mimeType }));
          const form = new FormData();
          form.set("audio", wav, "voice.wav");
          form.set("phone", phone);
          form.set("name", name);
          const res = await fetch("/api/simulator/voice", { method: "POST", body: form });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || t("sim.couldNotSend"));
          await afterSend(json.conversationId);
        } catch (e) {
          setError(e instanceof Error ? e.message : t("sim.couldNotSend"));
        } finally {
          setSending(false);
          resolve();
        }
      };
      rec.stop();
    });

  const reset = async () => {
    if (!confirm(t("sim.confirmNew"))) return;
    await fetch(`/api/simulator?phone=${encodeURIComponent(phone)}`, { method: "DELETE" });
    setChat({ convId, mode: "ai", messages: [] });
    await poll();
  };

  return (
    <main className="grid flex-1 gap-8 px-4 py-6 sm:px-8 lg:grid-cols-[minmax(0,420px)_1fr]">
      {/* Phone */}
      <div className="mx-auto w-full max-w-[420px]">
        <div className="overflow-hidden rounded-[2.2rem] border-[10px] border-zinc-900 bg-zinc-900 shadow-2xl">
          <div className="flex items-center gap-3 bg-[#008069] px-3 py-2.5 text-white">
            <ArrowLeft className="size-5 opacity-90 rtl:rotate-180" />
            <div className="flex size-9 items-center justify-center rounded-full bg-white/20 text-sm font-semibold">{storeName.slice(0, 1)}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] leading-tight font-medium">{storeName}</p>
              <p className="text-xs text-white/80">{awaiting ? t("sim.typing") : t("sim.online")}</p>
            </div>
            <Video className="size-5 opacity-90" />
            <MoreVertical className="size-5 opacity-90" />
          </div>
          <div className="wa-pattern h-[min(560px,65dvh)] overflow-y-auto px-3 py-3">
            <div className="mx-auto mb-3 w-fit max-w-[90%] rounded-lg bg-[#fff5c4] px-3 py-1.5 text-center text-[11.5px] text-zinc-700">{t("sim.banner", { name: assistantName })}</div>
            {messages
              .filter((m) => m.role !== "system")
              .map((m) => (
                <ChatBubble key={m.id} m={m} perspective="customer" />
              ))}
            {awaiting && <TypingBubble />}
            {slow && <p className="my-2 text-center text-xs text-zinc-600">{t("sim.slow")}</p>}
            <div ref={bottom} />
          </div>
          {recording ? (
            <div className="flex items-center gap-2 bg-[#f0f2f5] px-2 py-2">
              <button type="button" onClick={() => stopRecording(false)} className="flex size-10 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-200" aria-label={t("sim.cancelRecording")}>
                <Trash2 className="size-5" />
              </button>
              <div className="flex flex-1 items-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm text-zinc-700">
                <span className="size-2.5 animate-pulse rounded-full bg-red-500" />
                <span dir="ltr" className="tabular-nums">
                  {Math.floor(recSeconds / 60)}:{String(recSeconds % 60).padStart(2, "0")}
                </span>
                <span className="truncate text-xs text-zinc-500">{t("sim.recording")}</span>
              </div>
              <button type="button" onClick={() => stopRecording(true)} className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#008069] text-white" aria-label={t("inbox.send")}>
                <Send className="size-4 rtl:-scale-x-100" />
              </button>
            </div>
          ) : (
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
                placeholder={t("sim.placeholder")}
                className="max-h-28 min-h-[40px] flex-1 resize-none rounded-full border-0 bg-white px-4 py-2.5 text-[15px] focus:ring-0 focus:outline-none"
              />
              {text.trim() ? (
                <button disabled={sending} className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#008069] text-white disabled:opacity-60" aria-label={t("inbox.send")}>
                  {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4 rtl:-scale-x-100" />}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={sending}
                  onClick={startRecording}
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#008069] text-white disabled:opacity-60"
                  aria-label={t("sim.record")}
                  title={t("sim.record")}
                >
                  {sending ? <Loader2 className="size-4 animate-spin" /> : <Mic className="size-5" />}
                </button>
              )}
            </form>
          )}
        </div>
        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      </div>

      {/* Side panel */}
      <div className="space-y-5">
        {!ready && (
          <div className="card border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">{enabled ? t("sim.needsKey") : t("sim.off")}</p>
            <p className="mt-1">{enabled ? t("sim.needsKeyBody", { provider: PROVIDER_NAME[provider] ?? provider }) : t("sim.offBody")}</p>
            <Link href="/dashboard/settings?tab=ai" className="btn-secondary mt-3">
              <Settings2 className="size-4" /> {t("sim.openAiSettings")}
            </Link>
          </div>
        )}

        {mode === "human" && (
          <div className="card border-orange-200 bg-orange-50 p-4 text-sm text-orange-900">
            {t("sim.handed")}{" "}
            {convId && (
              <Link className="font-medium underline" href={`/dashboard/inbox?c=${convId}`}>
                {t("sim.replyFromInbox")}
              </Link>
            )}{" "}
            {t("sim.orNew")}
          </div>
        )}

        <div className="card p-5">
          <h2 className="flex items-center gap-2 font-semibold">
            <Sparkles className="size-4 text-brand-600" /> {t("sim.tryThese")}
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {SAMPLES.map((s) => (
              <button key={s} dir="auto" onClick={() => send(s)} disabled={sending} className="rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-sm hover:border-brand-300 hover:bg-brand-50">
                {s}
              </button>
            ))}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-brand-300 px-3 py-1.5 text-sm text-brand-800">
              <Mic className="size-3.5" /> {t("sim.record")}
            </span>
          </div>
        </div>

        <div className="card p-5">
          <h2 className="font-semibold">{t("sim.customer")}</h2>
          <p className="mt-1 text-sm text-zinc-500">{t("sim.customerSub")}</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="sim-name">
                {t("sim.name")}
              </label>
              <input id="sim-name" dir="auto" className="input" value={name} onChange={(e) => setIdentity((s) => ({ ...s, name: e.target.value }))} />
            </div>
            <div>
              <label className="label" htmlFor="sim-phone">
                {t("sim.number")}
              </label>
              <input
                id="sim-phone"
                dir="ltr"
                inputMode="numeric"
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
              <RotateCcw className="size-4" /> {t("sim.newChat")}
            </button>
            {convId && (
              <Link className="btn-ghost" href={`/dashboard/inbox?c=${convId}`}>
                {t("sim.seeInbox")}
              </Link>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
