"use client";

import clsx from "clsx";
import { CheckCircle2, Download, FileSpreadsheet, Globe, Loader2, ShoppingBag, Store } from "lucide-react";
import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { useT } from "@/lib/i18n/client";
import { commitImport, previewImport, type ImportState } from "../actions";

const SOURCES = [
  { id: "csv", icon: FileSpreadsheet },
  { id: "shopify", icon: ShoppingBag },
  { id: "woocommerce", icon: Globe },
  { id: "wearso", icon: Store },
] as const;

const TEMPLATE =
  "sku,name,category,type,price,compare_at_price,stock,sizes,colors,material,description,details,image_url\n" +
  'TS-001,Essential Cotton Tee,Men,T-Shirts,22,,80,"S, M, L, XL",Black,100% cotton,"Heavyweight everyday tee.","Regular fit|Crew neck",https://example.com/tee.jpg\n';

export function Importer({ demo }: { demo: boolean }) {
  const { t } = useT();
  const [source, setSource] = useState<(typeof SOURCES)[number]["id"]>("csv");
  const [url, setUrl] = useState("");
  const [state, action, pending] = useActionState<ImportState, FormData>(previewImport, {});
  const [result, setResult] = useState<ImportState | null>(null);
  const [committing, start] = useTransition();

  if (result?.done)
    return (
      <div className="card mx-auto max-w-lg p-8 text-center">
        <CheckCircle2 className="mx-auto size-10 text-brand-600" />
        <h2 className="mt-3 text-lg font-semibold">{t("import.done")}</h2>
        <p className="mt-1 text-sm text-zinc-600">{t("import.doneBody", { a: result.done.created, b: result.done.updated })}</p>
        <div className="mt-5 flex justify-center gap-2">
          <Link href="/dashboard/products" className="btn-primary">
            {t("import.see")}
          </Link>
          <button className="btn-secondary" onClick={() => window.location.reload()}>
            {t("import.more")}
          </button>
        </div>
      </div>
    );

  return (
    <div className="space-y-6">
      <form action={action} className="card space-y-5 p-5">
        <input type="hidden" name="source" value={source} />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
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
              <s.icon className="size-4" /> {t(`import.src.${s.id}`)}
            </button>
          ))}
        </div>

        {source === "csv" ? (
          <div>
            <label className="label" htmlFor="file">
              {t("import.csvFile")}
            </label>
            <input id="file" name="file" type="file" accept=".csv,text/csv" className="input file:me-3 file:rounded-md file:border-0 file:bg-zinc-100 file:px-3 file:py-1 file:text-sm" />
            <p className="hint">
              {t("import.hint.csv")} {t("import.columns")}{" "}
              <a className="font-medium text-brand-700 underline" href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE)}`} download="wasla-products-template.csv">
                <Download className="inline size-3" /> {t("import.template")}
              </a>
            </p>
          </div>
        ) : (
          <div>
            <label className="label" htmlFor="url">
              {t("import.address")}
            </label>
            <input id="url" name="url" dir="ltr" className="input" placeholder="https://" disabled={demo} value={url} onChange={(e) => setUrl(e.target.value)} />
            <p className="hint">{demo ? t("import.err.demo") : t(`import.hint.${source}`)}</p>
          </div>
        )}

        {state.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
        <button className="btn-primary" disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" />} {t("import.preview")}
        </button>
      </form>

      {state.preview && (
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-5 py-3">
            <div>
              <h2 className="font-semibold">{t("import.found", { n: state.preview.length })}</h2>
              <p className="text-sm text-zinc-500">{t("import.split", { a: state.preview.filter((p) => !p.exists).length, b: state.preview.filter((p) => p.exists).length })}</p>
            </div>
            <button className="btn-primary" disabled={committing} onClick={() => start(async () => setResult(await commitImport(state.payload!)))}>
              {committing && <Loader2 className="size-4 animate-spin" />} {t("import.go", { n: state.preview.length })}
            </button>
          </div>
          {state.warnings && state.warnings.length > 0 && (
            <div className="border-b border-amber-200 bg-amber-50 px-5 py-2 text-sm text-amber-800">
              <p className="font-medium">{t("import.skipped")}</p>
              <ul className="list-disc ps-5" dir="ltr">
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
                    <td className="cell-td hidden text-zinc-600 sm:table-cell">{p.category}</td>
                    <td className="cell-td text-end tabular-nums">{p.price}</td>
                    <td className="cell-td hidden text-end tabular-nums sm:table-cell">{p.stock}</td>
                    <td className="cell-td">
                      <span className={clsx("badge", p.exists ? "bg-sky-50 text-sky-700" : "bg-brand-50 text-brand-700")}>{p.exists ? t("import.update") : t("import.new")}</span>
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
