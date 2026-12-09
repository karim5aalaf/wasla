"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const BRAND = "#058f6b";
const INK_MUTED = "#71717a";
const GRID = "#f0f0f1";

function fmtMoney(v: number, currency: string) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(v);
}

export function RevenueChart({ data, currency }: { data: { day: string; revenue: number; orders: number }[]; currency: string }) {
  return (
    <div className="h-64" role="img" aria-label="Revenue per day for the last 30 days">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis
            dataKey="day"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: INK_MUTED }}
            interval="preserveStartEnd"
            minTickGap={24}
            tickFormatter={(d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
          />
          <YAxis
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
                <div className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs shadow-md">
                  <p className="font-medium text-zinc-900">{new Date(p.day).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</p>
                  <p className="mt-1 text-zinc-700">
                    <span className="mr-1.5 inline-block size-2 rounded-full" style={{ background: BRAND }} />
                    {fmtMoney(p.revenue, currency)} · {p.orders} order{p.orders === 1 ? "" : "s"}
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

export function TopProductsChart({ data }: { data: { name: string; units: number }[] }) {
  return (
    <div style={{ height: Math.max(160, data.length * 38) }} role="img" aria-label="Best-selling products by units">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 28, left: 0, bottom: 0 }} barCategoryGap={8}>
          <XAxis type="number" hide allowDecimals={false} />
          <YAxis type="category" dataKey="name" width={150} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "#3f3f46" }} />
          <Tooltip
            cursor={{ fill: "#f4f4f5" }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <div className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs shadow-md">
                  <p className="font-medium">{(payload[0].payload as { name: string }).name}</p>
                  <p className="text-zinc-600">{payload[0].value} sold</p>
                </div>
              ) : null
            }
          />
          <Bar dataKey="units" fill={BRAND} radius={[0, 4, 4, 0]} maxBarSize={22} label={{ position: "right", fontSize: 11, fill: "#52525b" }} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
