"use client";

import clsx from "clsx";
import { BookOpen, LayoutDashboard, LogOut, Menu, MessageCircle, Package, Settings, ShoppingBag, Smartphone, Users, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Logo } from "@/components/logo";
import type { TKey } from "@/lib/i18n/core";
import { LanguageSwitch, useT } from "@/lib/i18n/client";
import { logout } from "../login/actions";
import { AlertsControl, AlertToasts, useAlerts } from "./alerts";

const NAV: { href: string; label: TKey; icon: typeof LayoutDashboard; count?: "inbox" | "orders" }[] = [
  { href: "/dashboard", label: "nav.overview", icon: LayoutDashboard },
  { href: "/dashboard/inbox", label: "nav.inbox", icon: MessageCircle, count: "inbox" },
  { href: "/dashboard/orders", label: "nav.orders", icon: ShoppingBag, count: "orders" },
  { href: "/dashboard/products", label: "nav.products", icon: Package },
  { href: "/dashboard/customers", label: "nav.customers", icon: Users },
  { href: "/dashboard/knowledge", label: "nav.knowledge", icon: BookOpen },
  { href: "/dashboard/simulator", label: "nav.simulator", icon: Smartphone },
  { href: "/dashboard/settings", label: "nav.settings", icon: Settings },
];

export function Sidebar({
  user,
  counts: initialCounts,
  demo,
}: {
  user: { name: string; email: string; role: "owner" | "agent" };
  counts: { inbox: number; orders: number };
  demo: boolean;
}) {
  const { t } = useT();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const alerts = useAlerts(initialCounts);

  const nav = (
    <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3">
      {NAV.map((item) => {
        const active = item.href === "/dashboard" ? pathname === item.href : pathname.startsWith(item.href);
        const n = item.count ? alerts.counts[item.count] : 0;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setOpen(false)}
            className={clsx(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              active ? "bg-brand-50 text-brand-800" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900",
            )}
          >
            <item.icon className={clsx("size-4.5", active ? "text-brand-600" : "text-zinc-400")} />
            <span className="flex-1">{t(item.label)}</span>
            {n > 0 && <span className="rounded-full bg-brand-600 px-1.5 py-0.5 text-[11px] leading-none font-semibold text-white">{n}</span>}
          </Link>
        );
      })}
    </nav>
  );

  const footer = (
    <div className="space-y-2 border-t border-zinc-200 p-3">
      {demo && <p className="rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">{t("nav.demo")}</p>}
      <div className="flex items-center gap-1">
        <div className="flex-1">
          <AlertsControl alerts={alerts} />
        </div>
        <LanguageSwitch className="shrink-0 text-xs" />
      </div>
      <div className="flex items-center gap-3 rounded-lg px-2 py-1.5">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-xs font-semibold text-white">{user.name.slice(0, 1).toUpperCase()}</div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{user.name}</p>
          <p className="truncate text-xs text-zinc-500">{t(user.role === "owner" ? "role.owner" : "role.agent")}</p>
        </div>
        <form action={logout}>
          <button className="btn-ghost p-2" title={t("common.signOut")} aria-label={t("common.signOut")}>
            <LogOut className="size-4 rtl:rotate-180" />
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile top bar */}
      <div className="fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between border-b border-zinc-200 bg-white px-4 lg:hidden">
        <Link href="/dashboard">
          <Logo />
        </Link>
        <button className="btn-ghost relative p-2" onClick={() => setOpen(true)} aria-label={t("nav.openMenu")}>
          <Menu className="size-5" />
          {alerts.counts.inbox + alerts.counts.orders > 0 && <span className="absolute end-1.5 top-1.5 size-2 rounded-full bg-brand-500" />}
        </button>
      </div>
      <div className="h-14 shrink-0 lg:hidden" />

      {open && <div className="fixed inset-0 z-40 bg-black/30 lg:hidden" onClick={() => setOpen(false)} />}
      <aside
        className={clsx(
          "fixed inset-y-0 start-0 z-50 flex w-64 flex-col border-e border-zinc-200 bg-white transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0",
          // Closed on phones: moved off-screen and hidden, so it can't widen the page or be tabbed into
          open ? "translate-x-0" : "-translate-x-full max-lg:invisible rtl:translate-x-full lg:rtl:translate-x-0",
        )}
      >
        <div className="flex h-16 shrink-0 items-center justify-between px-5">
          <Link href="/dashboard">
            <Logo />
          </Link>
          <button className="btn-ghost p-1.5 lg:hidden" onClick={() => setOpen(false)} aria-label={t("nav.closeMenu")}>
            <X className="size-5" />
          </button>
        </div>
        {nav}
        {footer}
      </aside>
      <AlertToasts alerts={alerts} />
    </>
  );
}
