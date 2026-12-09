"use client";

import clsx from "clsx";
import { Bell, BellOff, MessageCircle, ShoppingBag, UserRound, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { AlertItem } from "../api/alerts/route";
import { useT } from "@/lib/i18n/client";

type Pref = "on" | "muted" | "off";

/* Alert preference lives in localStorage; this tiny store lets React read it without hydration mismatches. */
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  window.addEventListener("storage", fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", fn);
  };
}
function notify() {
  listeners.forEach((fn) => fn());
}
function readPref(): Pref {
  const v = localStorage.getItem("wasla-alerts");
  return v === "on" || v === "muted" ? v : "off";
}
function readPermission(): NotificationPermission | "unsupported" {
  return "Notification" in window ? Notification.permission : "unsupported";
}

/** Short two-note chime made with Web Audio (no sound file). */
function chime(ctx: AudioContext) {
  const t = ctx.currentTime;
  for (const [i, f] of [880, 1320].entries()) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t + i * 0.16);
    g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.16 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.16 + 0.28);
    o.connect(g).connect(ctx.destination);
    o.start(t + i * 0.16);
    o.stop(t + i * 0.16 + 0.3);
  }
}

export function useAlerts(initialCounts: { inbox: number; orders: number }) {
  const { t } = useT();
  const [counts, setCounts] = useState(initialCounts);
  const [toasts, setToasts] = useState<AlertItem[]>([]);
  const pref = useSyncExternalStore(subscribe, readPref, () => "off" as Pref);
  const permission = useSyncExternalStore(subscribe, readPermission, () => "unsupported" as const);
  const since = useRef(0);
  const unseen = useRef(0);
  const audio = useRef<AudioContext | null>(null);
  const baseTitle = useRef("");
  const seen = useRef(new Set<string>());

  const text = useCallback(
    (a: AlertItem) =>
      a.type === "order" ? t("alerts.newOrder", { n: a.number ?? "" }) : a.type === "handoff" ? t("alerts.handoff", { who: a.who }) : t("alerts.message", { who: a.who }),
    [t],
  );

  // Poll for new activity
  useEffect(() => {
    let stop = false;
    const poll = async () => {
      try {
        const res = await fetch(`/api/alerts${since.current ? `?since=${since.current}` : ""}`);
        if (!res.ok) return;
        const data: { now: number; items: AlertItem[]; counts: { inbox: number; orders: number } } = await res.json();
        if (stop) return;
        const first = since.current === 0;
        since.current = data.now;
        setCounts(data.counts);
        if (first) return;
        const fresh = data.items.filter((i) => !seen.current.has(i.key));
        if (!fresh.length) return;
        fresh.forEach((i) => seen.current.add(i.key));
        setToasts((prev) => [...fresh, ...prev].slice(0, 4));
        if (pref === "on" && audio.current) chime(audio.current);
        if (pref !== "off" && permission === "granted" && document.hidden)
          for (const a of fresh) {
            try {
              const n = new Notification(text(a), { body: a.detail, tag: a.key, icon: "/icon.svg" });
              n.onclick = () => {
                window.focus();
                window.location.assign(new URL(a.href, window.location.origin).toString());
              };
            } catch {
              // Android Chrome only allows notifications through a service worker; the sound,
              // the cards and the tab title still tell the owner.
            }
          }
        if (document.hidden) {
          unseen.current += fresh.length;
          if (!baseTitle.current) baseTitle.current = document.title;
          document.title = `${t("alerts.title", { n: unseen.current })} · ${baseTitle.current}`;
        }
      } catch {
        /* offline for a moment */
      }
    };
    poll();
    const timer = setInterval(poll, 5000);
    const onVisible = () => {
      if (!document.hidden && baseTitle.current) {
        document.title = baseTitle.current;
        baseTitle.current = "";
        unseen.current = 0;
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [pref, permission, t, text]);

  // Auto-hide cards after 15 seconds
  useEffect(() => {
    if (!toasts.length) return;
    const timer = setTimeout(() => setToasts((p) => p.slice(0, -1)), 15_000);
    return () => clearTimeout(timer);
  }, [toasts]);

  const save = (p: Pref) => {
    localStorage.setItem("wasla-alerts", p);
    notify();
  };

  /** Must run from a click: browsers only allow sound and notifications after a user gesture. */
  const turnOn = async () => {
    audio.current ??= new AudioContext();
    await audio.current.resume();
    chime(audio.current);
    if ("Notification" in window && Notification.permission === "default") await Notification.requestPermission();
    save("on");
  };

  const toggleSound = async () => {
    if (pref === "on") return save("muted");
    await turnOn();
  };

  // After a reload the audio context must be unlocked again by any click
  useEffect(() => {
    if (pref !== "on") return;
    const unlock = () => {
      audio.current ??= new AudioContext();
      audio.current.resume();
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, [pref]);

  return { counts, toasts, setToasts, pref, permission, turnOn, toggleSound, text };
}

export function AlertsControl({ alerts }: { alerts: ReturnType<typeof useAlerts> }) {
  const { t } = useT();
  if (alerts.pref === "off")
    return (
      <button onClick={alerts.turnOn} className="btn-secondary w-full justify-start text-xs" title={t("alerts.explain")}>
        <Bell className="size-4 text-brand-600" /> {t("alerts.turnOn")}
      </button>
    );
  return (
    <div className="space-y-1.5">
      <button onClick={alerts.toggleSound} className="btn-ghost w-full justify-start px-2 py-1.5 text-xs" title={alerts.pref === "on" ? t("alerts.mute") : t("alerts.unmute")}>
        {alerts.pref === "on" ? <Bell className="size-4 text-brand-600" /> : <BellOff className="size-4 text-zinc-400" />}
        {alerts.pref === "on" ? t("alerts.on") : t("alerts.muted")}
      </button>
      {alerts.permission === "denied" && <p className="px-2 text-[11px] leading-snug text-amber-700">{t("alerts.blocked")}</p>}
    </div>
  );
}

const ICON = { order: ShoppingBag, handoff: UserRound, message: MessageCircle };

export function AlertToasts({ alerts }: { alerts: ReturnType<typeof useAlerts> }) {
  const { t } = useT();
  if (!alerts.toasts.length) return null;
  return (
    <div className="pointer-events-none fixed end-4 bottom-4 z-[60] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2" aria-live="polite">
      {alerts.toasts.map((a) => {
        const Icon = ICON[a.type];
        return (
          <div key={a.key} className="pointer-events-auto card flex gap-3 p-3 shadow-lg ring-1 ring-black/5">
            <div className={clsx("flex size-9 shrink-0 items-center justify-center rounded-full", a.type === "order" ? "bg-brand-50 text-brand-700" : "bg-orange-50 text-orange-700")}>
              <Icon className="size-4.5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{alerts.text(a)}</p>
              {a.detail && (
                <p dir="auto" className="truncate text-xs text-zinc-500">
                  {a.detail}
                </p>
              )}
              <Link href={a.href} onClick={() => alerts.setToasts((p) => p.filter((x) => x.key !== a.key))} className="mt-1 inline-block text-xs font-semibold text-brand-700 hover:underline">
                {t("alerts.open")}
              </Link>
            </div>
            <button onClick={() => alerts.setToasts((p) => p.filter((x) => x.key !== a.key))} className="self-start rounded p-1 text-zinc-400 hover:bg-zinc-100" aria-label={t("alerts.dismiss")}>
              <X className="size-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
