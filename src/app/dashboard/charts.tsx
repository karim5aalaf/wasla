"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatDate } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/client";

const BRAND = "#058f6b";
const INK_MUTED = "#71717a";
const GRID = "#f0f0f1";

function fmtMoney(v: number, currency: string) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(v);
}

export function RevenueChart({ data, currency }: { data: { day: string; revenue: number; orders: number }[]; currency: string }) {
  const { t, locale } = useT();
  const rtl = locale === "ar";
  return (
    <div className="h-64" role="img" aria-label={t("overview.revenuePerDay")} dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis
            dataKey="day"
            reversed={rtl}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: INK_MUTED }}
            interval="preserveStartEnd"
            minTickGap={24}
            tickFormatter={(d: string) => formatDate(d, locale, undefined, "UTC")}
          />
          <YAxis
            orientation={rtl ? "right" : "left"}
            width={52}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: INK_MUTED }}
            tickFormatter={(v: number) => fmtMoney(v, currency)}
            allowDecimals={false}
          />
          <Tooltip
            cursor={{ fill: "#f4f4f5" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as { day: string; revenue: number; orders: number };
              return (
                <div dir={rtl ? "rtl" : "ltr"} className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs shadow-md">
                  <p className="font-medium text-zinc-900">{formatDate(p.day, locale, { weekday: "short", day: "numeric", month: "short" }, "UTC")}</p>
                  <p className="mt-1 text-zinc-700">
                    <span className="me-1.5 inline-block size-2 rounded-full" style={{ background: BRAND }} />
                    {fmtMoney(p.revenue, currency)} · {p.orders === 1 ? t("overview.chartOrder") : t("overview.chartOrders", { n: p.orders })}
                  </p>
                </div>
              );
            }}
          />
          <Bar dataKey="revenue" fill={BRAND} radius={[4, 4, 0, 0]} maxBarSize={18} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Ranked list with bars: readable on phones and in both reading directions. */
export function TopProductsChart({ data }: { data: { name: string; units: number }[] }) {
  const { t } = useT();
  const max = Math.max(1, ...data.map((d) => d.units));
  return (
    <ol className="space-y-3" aria-label={t("overview.bestSellers")}>
      {data.map((d) => (
        <li key={d.name} title={t("overview.sold", { n: d.units })}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate text-zinc-700">{d.name}</span>
            <span className="shrink-0 font-medium tabular-nums">{d.units}</span>
          </div>
          <div className="h-2 rounded-full bg-zinc-100">
            <div className="h-2 rounded-full" style={{ width: `${(d.units / max) * 100}%`, background: BRAND }} />
          </div>
        </li>
      ))}
    </ol>
  );
}
