"use client";

import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import type { Product } from "@/db/schema";
import { useT } from "@/lib/i18n/client";
import { deleteProduct, saveProduct, type FormState } from "./actions";

function Field({ label, name, error, hint, children }: { label: string; name: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="label" htmlFor={name}>
        {label}
      </label>
      {children}
      {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}

export function ProductForm({ product, categories, currency }: { product?: Product; categories: string[]; currency: string }) {
  const { t } = useT();
  const [state, action, pending] = useActionState<FormState, FormData>(saveProduct.bind(null, product?.id ?? null), {});
  const [preview, setPreview] = useState<string | null>(product?.imageUrl ?? null);
  const [deleting, startDelete] = useTransition();
  const fe = state.fieldErrors ?? {};

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        <section className="card space-y-4 p-5">
          <Field label={t("product.f.name")} name="name" error={fe.name}>
            <input id="name" name="name" dir="auto" className="input" defaultValue={product?.name} required />
          </Field>
          <Field label={t("product.f.description")} name="description" hint={t("product.f.descriptionHint")} error={fe.description}>
            <textarea id="description" name="description" dir="auto" rows={4} className="input" defaultValue={product?.description} />
          </Field>
          <Field label={t("product.f.details")} name="details" hint={t("product.f.detailsHint")} error={fe.details}>
            <textarea id="details" name="details" dir="auto" rows={5} className="input" defaultValue={product?.details.join("\n")} />
          </Field>
        </section>

        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          <Field label={t("product.f.price", { c: currency })} name="price" error={fe.price}>
            <input id="price" name="price" type="number" step="0.01" min="0" inputMode="decimal" className="input" defaultValue={product?.price} required />
          </Field>
          <Field label={t("product.f.compare")} name="compareAtPrice" hint={t("product.f.compareHint")} error={fe.compareAtPrice}>
            <input id="compareAtPrice" name="compareAtPrice" type="number" step="0.01" min="0" inputMode="decimal" className="input" defaultValue={product?.compareAtPrice ?? ""} />
          </Field>
          <Field label={t("product.f.stock")} name="stock" error={fe.stock}>
            <input id="stock" name="stock" type="number" min="0" step="1" inputMode="numeric" className="input" defaultValue={product?.stock ?? 0} required />
          </Field>
          <Field label={t("product.f.sku")} name="sku" hint={t("product.f.skuHint")} error={fe.sku}>
            <input id="sku" name="sku" dir="ltr" className="input uppercase" defaultValue={product?.sku} />
          </Field>
          <Field label={t("product.f.sizes")} name="sizes" hint={t("product.f.sizesHint")} error={fe.sizes}>
            <input id="sizes" name="sizes" dir="ltr" className="input" defaultValue={product?.sizes.join(", ")} />
          </Field>
          <Field label={t("product.f.colors")} name="colors" hint={t("product.f.colorsHint")} error={fe.colors}>
            <input id="colors" name="colors" dir="auto" className="input" defaultValue={product?.colors.join(", ")} />
          </Field>
          <div className="sm:col-span-2">
            <Field label={t("product.f.material")} name="material" error={fe.material}>
              <input id="material" name="material" dir="auto" className="input" defaultValue={product?.material} />
            </Field>
          </div>
        </section>
      </div>

      <div className="space-y-6">
        <section className="card space-y-4 p-5">
          <h2 className="text-sm font-semibold">{t("product.f.photo")}</h2>
          <label className="flex aspect-square cursor-pointer flex-col items-center justify-center overflow-hidden rounded-lg border-2 border-dashed border-zinc-300 bg-zinc-50 text-sm text-zinc-500 hover:border-brand-400">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="" className="size-full object-cover" />
            ) : (
              <>
                <ImagePlus className="mb-2 size-6" /> {t("product.f.upload")}
              </>
            )}
            <input
              type="file"
              name="image"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setPreview(URL.createObjectURL(f));
              }}
            />
          </label>
          {fe.image && <p className="text-xs text-red-600">{fe.image}</p>}
          <Field label={t("product.f.photoUrl")} name="imageUrl" error={fe.imageUrl}>
            <input id="imageUrl" name="imageUrl" dir="ltr" className="input" placeholder="https://" defaultValue={product?.imageUrl ?? ""} />
          </Field>
        </section>

        <section className="card space-y-4 p-5">
          <Field label={t("product.f.category")} name="category" error={fe.category}>
            <input id="category" name="category" list="categories" dir="auto" className="input" defaultValue={product?.category} required />
            <datalist id="categories">
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field label={t("product.f.type")} name="type" hint={t("product.f.typeHint")} error={fe.type}>
            <input id="type" name="type" dir="auto" className="input" defaultValue={product?.type} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="active" defaultChecked={product?.active ?? true} className="size-4 accent-brand-600" />
            {t("product.f.active")}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="featured" defaultChecked={product?.featured ?? false} className="size-4 accent-brand-600" />
            {t("product.f.featured")}
          </label>
        </section>

        {state.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
        <div className="flex gap-2">
          <button className="btn-primary flex-1" disabled={pending}>
            {pending && <Loader2 className="size-4 animate-spin" />} {t("product.save")}
          </button>
          <Link href="/dashboard/products" className="btn-secondary">
            {t("common.cancel")}
          </Link>
        </div>
        {product && (
          <button
            type="button"
            className="btn-danger w-full"
            disabled={deleting}
            onClick={() => {
              if (confirm(t("product.confirmDelete", { name: product.name }))) startDelete(() => deleteProduct(product.id));
            }}
          >
            {deleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} {t("product.delete")}
          </button>
        )}
      </div>
    </form>
  );
}
