"use client";

import clsx from "clsx";
import { CheckCircle2, Download, FileSpreadsheet, Globe, Loader2, ShoppingBag, Store } from "lucide-react";
import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { commitImport, previewImport, type ImportState } from "../actions";

const SOURCES = [
  { id: "csv", label: "CSV / Excel", icon: FileSpreadsheet, hint: "Upload a .csv file (save Excel sheets as CSV UTF-8)." },
  { id: "shopify", label: "Shopify", icon: ShoppingBag, hint: "Your store address, e.g. mystore.com or mystore.myshopify.com" },
  { id: "woocommerce", label: "WooCommerce", icon: Globe, hint: "Your WordPress store address, e.g. mystore.com" },
  { id: "wearso", label: "WEARSO", icon: Store, hint: "Address of a WEARSO store, e.g. http://localhost:3000" },
] as const;

const TEMPLATE =
  "sku,name,category,type,price,compare_at_price,stock,sizes,colors,material,description,details,image_url\n" +
  'TS-001,Essential Cotton Tee,Men,T-Shirts,22,,80,"S, M, L, XL",Black,100% cotton,"Heavyweight everyday tee.","Regular fit|Crew neck",https://example.com/tee.jpg\n';

export function Importer({ demo }: { demo: boolean }) {
  const [source, setSource] = useState<(typeof SOURCES)[number]["id"]>("csv");
  const [url, setUrl] = useState("");
  const [state, action, pending] = useActionState<ImportState, FormData>(previewImport, {});
  const [result, setResult] = useState<ImportState | null>(null);
  const [committing, start] = useTransition();
  const current = SOURCES.find((s) => s.id === source)!;

  if (result?.done)
    return (
      <div className="card mx-auto max-w-lg p-8 text-center">
        <CheckCircle2 className="mx-auto size-10 text-brand-600" />
        <h2 className="mt-3 text-lg font-semibold">Import complete</h2>
        <p className="mt-1 text-sm text-zinc-600">
          {result.done.created} new products, {result.done.updated} updated. The assistant can sell them right away.
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <Link href="/dashboard/products" className="btn-primary">See products</Link>
          <button className="btn-secondary" onClick={() => window.location.reload()}>Import more</button>
        </div>
      </div>
    );

  return (
    <div className="space-y-6">
      <form action={action} className="card space-y-5 p-5">
        <input type="hidden" name="source" value={source} />
        <div className="grid gap-2 sm:grid-cols-4">
          {SOURCES.map((s) => (
            <button
              type="button"
              key={s.id}
              onClick={() => setSource(s.id)}
              className={clsx(
                "flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium",
                source === s.id ? "border-brand-500 bg-brand-50 text-brand-800 ring-1 ring-brand-500" : "border-zinc-200 hover:bg-zinc-50",
              )}
            >
              <s.icon className="size-4" /> {s.label}
            </button>
          ))}
        </div>

        {source === "csv" ? (
          <div>
            <label className="label" htmlFor="file">CSV file</label>
            <input id="file" name="file" type="file" accept=".csv,text/csv" className="input file:mr-3 file:rounded-md file:border-0 file:bg-zinc-100 file:px-3 file:py-1 file:text-sm" />
            <p className="hint">
              {current.hint} Columns: sku, name, category, type, price, compare_at_price, stock, sizes, colors, material, description, details, image_url.{" "}
              <a className="font-medium text-brand-700 underline" href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE)}`} download="wasla-products-template.csv">
                <Download className="inline size-3" /> Download template
              </a>
            </p>
          </div>
        ) : (
          <div>
            <label className="label" htmlFor="url">Store address</label>
            <input id="url" name="url" className="input" placeholder="https://" disabled={demo} value={url} onChange={(e) => setUrl(e.target.value)} />
            <p className="hint">{demo ? "Disabled in the public demo." : current.hint}</p>
          </div>
        )}

        {state.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
        <button className="btn-primary" disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" />} Preview products
        </button>
      </form>

      {state.preview && (
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-5 py-3">
            <div>
              <h2 className="font-semibold">{state.preview.length} products found</h2>
              <p className="text-sm text-zinc-500">
                {state.preview.filter((p) => !p.exists).length} new · {state.preview.filter((p) => p.exists).length} will be updated
              </p>
            </div>
            <button
              className="btn-primary"
              disabled={committing}
              onClick={() => start(async () => setResult(await commitImport(state.payload!)))}
            >
              {committing && <Loader2 className="size-4 animate-spin" />} Import {state.preview.length} products
            </button>
          </div>
          {state.warnings && state.warnings.length > 0 && (
            <div className="border-b border-amber-200 bg-amber-50 px-5 py-2 text-sm text-amber-800">
              <p className="font-medium">Some rows were skipped:</p>
              <ul className="list-disc pl-5">
                {state.warnings.slice(0, 8).map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          {result?.error && <p className="bg-red-50 px-5 py-2 text-sm text-red-700">{result.error}</p>}
          <div className="max-h-[480px] overflow-y-auto">
            <table className="w-full">
              <tbody className="divide-y divide-zinc-100">
                {state.preview.slice(0, 300).map((p) => (
                  <tr key={p.sku}>
                    <td className="cell-td w-14">
                      {p.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.imageUrl} alt="" className="size-10 rounded object-cover" loading="lazy" />
                      ) : (
                        <div className="size-10 rounded bg-zinc-100" />
                      )}
                    </td>
                    <td className="cell-td">
                      <p className="font-medium">{p.name}</p>
                      <p className="text-xs text-zinc-500">{p.sku}</p>
                    </td>
                    <td className="cell-td text-zinc-600">{p.category}</td>
                    <td className="cell-td text-right tabular-nums">{p.price}</td>
                    <td className="cell-td text-right tabular-nums">{p.stock}</td>
                    <td className="cell-td">
                      <span className={clsx("badge", p.exists ? "bg-sky-50 text-sky-700" : "bg-brand-50 text-brand-700")}>{p.exists ? "update" : "new"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
