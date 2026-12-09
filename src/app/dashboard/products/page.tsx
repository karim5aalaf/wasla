import clsx from "clsx";
import { asc, sql } from "drizzle-orm";
import { ImageOff, Package, Plus, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { db, schema } from "@/db";
import { PageBody, PageHeader } from "@/components/page-header";
import { money } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { ActiveToggle } from "./active-toggle";

export const metadata: Metadata = { title: "Products" };

export default async function ProductsPage({ searchParams }: PageProps<"/dashboard/products">) {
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
        title="Products"
        description={`${all.length} products · the assistant only recommends active products that are in stock.`}
        actions={
          <>
            <Link href="/dashboard/products/import" className="btn-secondary">
              <Upload className="size-4" /> Import
            </Link>
            <Link href="/dashboard/products/new" className="btn-primary">
              <Plus className="size-4" /> Add product
            </Link>
          </>
        }
      />
      <PageBody>
        {sp.saved && <p className="mb-4 rounded-lg bg-brand-50 px-4 py-2.5 text-sm text-brand-800">Product saved.</p>}
        {sp.deleted && <p className="mb-4 rounded-lg bg-zinc-100 px-4 py-2.5 text-sm text-zinc-700">Product deleted.</p>}

        <form className="mb-4 flex flex-wrap items-center gap-2">
          <input name="q" defaultValue={q} placeholder="Search name, SKU, colour" className="input w-64" />
          <select name="category" defaultValue={category} className="input w-44">
            <option value="">All categories</option>
            {cats.map((c) => (
              <option key={c.category} value={c.category}>
                {c.category} ({Number(c.n)})
              </option>
            ))}
          </select>
          <select name="stock" defaultValue={stock} className="input w-44">
            <option value="">Any stock</option>
            <option value="low">Low stock (≤ 3){low ? ` · ${low}` : ""}</option>
            <option value="hidden">Hidden products</option>
          </select>
          <button className="btn-secondary">Filter</button>
          {(q || category || stock) && (
            <Link href="/dashboard/products" className="btn-ghost">
              Clear
            </Link>
          )}
        </form>

        {products.length === 0 ? (
          <div className="card flex flex-col items-center gap-3 py-16 text-center">
            <Package className="size-8 text-zinc-300" />
            <p className="text-sm text-zinc-500">{all.length === 0 ? "No products yet. Add one or import your catalog." : "No products match."}</p>
            {all.length === 0 && (
              <Link href="/dashboard/products/import" className="btn-primary">
                Import products
              </Link>
            )}
          </div>
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead className="border-b border-zinc-200 bg-zinc-50">
                <tr>
                  <th className="cell-th">Product</th>
                  <th className="cell-th">Category</th>
                  <th className="cell-th text-right">Price</th>
                  <th className="cell-th text-right">Stock</th>
                  <th className="cell-th">Sizes</th>
                  <th className="cell-th">Visible to AI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {products.map((p) => (
                  <tr key={p.id} className={clsx("hover:bg-zinc-50", !p.active && "opacity-60")}>
                    <td className="cell-td">
                      <Link href={`/dashboard/products/${p.id}`} className="flex items-center gap-3">
                        {p.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.imageUrl} alt="" className="size-11 shrink-0 rounded-lg object-cover" loading="lazy" />
                        ) : (
                          <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-zinc-100">
                            <ImageOff className="size-4 text-zinc-400" />
                          </div>
                        )}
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
                    <td className="cell-td text-right tabular-nums">
                      {money(p.price, store.currency)}
                      {p.compareAtPrice && <span className="block text-xs text-zinc-400 line-through">{money(p.compareAtPrice, store.currency)}</span>}
                    </td>
                    <td className="cell-td text-right tabular-nums">
                      <span className={clsx(p.stock === 0 ? "font-medium text-red-600" : p.stock <= 3 && "font-medium text-amber-600")}>{p.stock}</span>
                    </td>
                    <td className="cell-td max-w-40 truncate text-zinc-500">{p.sizes.join(", ") || "—"}</td>
                    <td className="cell-td">
                      <ActiveToggle id={p.id} active={p.active} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </PageBody>
    </>
  );
}
