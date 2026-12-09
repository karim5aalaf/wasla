import clsx from "clsx";
import { asc, sql } from "drizzle-orm";
import { ImageOff, Package, Plus, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { db, schema } from "@/db";
import { PageBody, PageHeader } from "@/components/page-header";
import { money } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { getSettings } from "@/lib/settings";
import { ActiveToggle } from "./active-toggle";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("products.title") };
}

function Thumb({ src }: { src: string | null }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className="size-11 shrink-0 rounded-lg object-cover" loading="lazy" />
  ) : (
    <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-zinc-100">
      <ImageOff className="size-4 text-zinc-400" />
    </div>
  );
}

export default async function ProductsPage({ searchParams }: PageProps<"/dashboard/products">) {
  const { t } = await getT();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const category = typeof sp.category === "string" ? sp.category : "";
  const stock = typeof sp.stock === "string" ? sp.stock : "";
  const [all, store, cats] = await Promise.all([
    db.query.products.findMany({ orderBy: [asc(schema.products.category), asc(schema.products.name)] }),
    getSettings("store"),
    db.select({ category: schema.products.category, n: sql<number>`count(*)` }).from(schema.products).groupBy(schema.products.category),
  ]);
  const products = all.filter(
    (p) =>
      (!q || `${p.name} ${p.sku} ${p.type} ${p.colors.join(" ")}`.toLowerCase().includes(q)) &&
      (!category || p.category === category) &&
      (stock !== "low" || p.stock <= 3) &&
      (stock !== "hidden" || !p.active),
  );
  const low = all.filter((p) => p.stock <= 3 && p.active).length;

  return (
    <>
      <PageHeader
        title={t("products.title")}
        description={t("products.description", { n: all.length })}
        actions={
          <>
            <Link href="/dashboard/products/import" className="btn-secondary">
              <Upload className="size-4" /> {t("products.import")}
            </Link>
            <Link href="/dashboard/products/new" className="btn-primary">
              <Plus className="size-4" /> {t("products.add")}
            </Link>
          </>
        }
      />
      <PageBody>
        {sp.saved && <p className="mb-4 rounded-lg bg-brand-50 px-4 py-2.5 text-sm text-brand-800">{t("products.saved")}</p>}
        {sp.deleted && <p className="mb-4 rounded-lg bg-zinc-100 px-4 py-2.5 text-sm text-zinc-700">{t("products.deleted")}</p>}

        <form className="mb-4 grid gap-2 sm:flex sm:flex-wrap sm:items-center">
          <input name="q" defaultValue={q} placeholder={t("products.search")} className="input sm:w-64" />
          <select name="category" defaultValue={category} className="input sm:w-44">
            <option value="">{t("products.allCategories")}</option>
            {cats.map((c) => (
              <option key={c.category} value={c.category}>
                {c.category} ({Number(c.n)})
              </option>
            ))}
          </select>
          <select name="stock" defaultValue={stock} className="input sm:w-48">
            <option value="">{t("products.anyStock")}</option>
            <option value="low">
              {t("products.lowStock")}
              {low ? ` · ${low}` : ""}
            </option>
            <option value="hidden">{t("products.hidden")}</option>
          </select>
          <div className="flex gap-2">
            <button className="btn-secondary">{t("common.filter")}</button>
            {(q || category || stock) && (
              <Link href="/dashboard/products" className="btn-ghost">
                {t("common.clear")}
              </Link>
            )}
          </div>
        </form>

        {products.length === 0 ? (
          <div className="card flex flex-col items-center gap-3 py-16 text-center">
            <Package className="size-8 text-zinc-300" />
            <p className="text-sm text-zinc-500">{all.length === 0 ? t("products.empty") : t("products.noMatch")}</p>
            {all.length === 0 && (
              <Link href="/dashboard/products/import" className="btn-primary">
                {t("products.importBtn")}
              </Link>
            )}
          </div>
        ) : (
          <div className="card overflow-hidden">
            {/* Phones: compact list */}
            <ul className="divide-y divide-zinc-100 md:hidden">
              {products.map((p) => (
                <li key={p.id} className={clsx("flex items-center gap-3 px-4 py-3", !p.active && "opacity-60")}>
                  <Link href={`/dashboard/products/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <Thumb src={p.imageUrl} />
                    <div className="min-w-0">
                      <p className="truncate font-medium">{p.name}</p>
                      <p className="text-xs text-zinc-500">
                        {money(p.price, store.currency)} · {t("products.col.stock")}{" "}
                        <span className={clsx(p.stock === 0 ? "font-medium text-red-600" : p.stock <= 3 && "font-medium text-amber-600")}>{p.stock}</span>
                      </p>
                    </div>
                  </Link>
                  <ActiveToggle id={p.id} active={p.active} />
                </li>
              ))}
            </ul>
            {/* Larger screens: table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[760px]">
                <thead className="border-b border-zinc-200 bg-zinc-50">
                  <tr>
                    <th className="cell-th">{t("products.col.product")}</th>
                    <th className="cell-th">{t("products.col.category")}</th>
                    <th className="cell-th text-end">{t("products.col.price")}</th>
                    <th className="cell-th text-end">{t("products.col.stock")}</th>
                    <th className="cell-th">{t("products.col.sizes")}</th>
                    <th className="cell-th">{t("products.col.visible")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {products.map((p) => (
                    <tr key={p.id} className={clsx("hover:bg-zinc-50", !p.active && "opacity-60")}>
                      <td className="cell-td">
                        <Link href={`/dashboard/products/${p.id}`} className="flex items-center gap-3">
                          <Thumb src={p.imageUrl} />
                          <div>
                            <p className="font-medium hover:text-brand-700">{p.name}</p>
                            <p className="text-xs text-zinc-500">{p.sku}</p>
                          </div>
                        </Link>
                      </td>
                      <td className="cell-td text-zinc-600">
                        {p.category}
                        {p.type && <span className="block text-xs text-zinc-400">{p.type}</span>}
                      </td>
                      <td className="cell-td text-end tabular-nums">
                        {money(p.price, store.currency)}
                        {p.compareAtPrice && <span className="block text-xs text-zinc-400 line-through">{money(p.compareAtPrice, store.currency)}</span>}
                      </td>
                      <td className="cell-td text-end tabular-nums">
                        <span className={clsx(p.stock === 0 ? "font-medium text-red-600" : p.stock <= 3 && "font-medium text-amber-600")}>{p.stock}</span>
                      </td>
                      <td className="cell-td max-w-40 truncate text-zinc-500" dir="ltr">
                        {p.sizes.join(", ") || "—"}
                      </td>
                      <td className="cell-td">
                        <ActiveToggle id={p.id} active={p.active} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </PageBody>
    </>
  );
}
