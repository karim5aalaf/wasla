"use server";

import { eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { DEMO_MODE } from "@/lib/demo";
import type { T, TKey } from "@/lib/i18n/core";
import { getT } from "@/lib/i18n/server";
import { fromShopify, fromWearso, fromWooCommerce, ImportError, parseCsv, slugSku, type ImportedProduct } from "@/lib/importers";
import { saveImage, UploadError } from "@/lib/uploads";

export interface FormState {
  error?: string;
  fieldErrors?: Record<string, string>;
}

const csvList = (s: string) =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

const productSchema = (t: T) =>
  z.object({
    name: z.string().trim().min(2, t("product.err.short")).max(120),
    sku: z.string().trim().max(40).optional(),
    category: z.string().trim().min(1, t("product.err.required")).max(60),
    type: z.string().trim().max(60).optional(),
    price: z.coerce.number({ message: t("product.err.number") }).min(0, t("product.err.negative")).max(1_000_000),
    compareAtPrice: z.union([z.literal(""), z.coerce.number({ message: t("product.err.number") }).min(0, t("product.err.negative"))]).optional(),
    stock: z.coerce.number({ message: t("product.err.number") }).int(t("product.err.whole")).min(0, t("product.err.negative")).max(1_000_000),
    sizes: z.string().max(300).optional(),
    colors: z.string().max(300).optional(),
    material: z.string().trim().max(200).optional(),
    description: z.string().trim().max(3000).optional(),
    details: z.string().max(3000).optional(),
    imageUrl: z.string().trim().max(500).optional(),
    active: z.string().optional(),
    featured: z.string().optional(),
  });

export async function saveProduct(id: number | null, _prev: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const { t } = await getT();
  const parsed = productSchema(t).safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: t("product.err.fix"), fieldErrors };
  }
  const d = parsed.data;

  let imageUrl = d.imageUrl || null;
  const file = form.get("image");
  if (file instanceof File && file.size > 0) {
    // Hosted demos have no lasting disk for uploads
    if (DEMO_MODE) return { error: t("demo.noUpload"), fieldErrors: { image: t("demo.noUpload") } };
    try {
      imageUrl = await saveImage(file);
    } catch (e) {
      if (e instanceof UploadError) return { error: t(e.message as TKey), fieldErrors: { image: t(e.message as TKey) } };
      throw e;
    }
  }
  if (imageUrl && !/^(https?:\/\/|\/)/.test(imageUrl)) return { error: t("product.err.photoUrl"), fieldErrors: { imageUrl: t("product.err.photoUrl") } };

  const sku = (d.sku || slugSku(d.name)).toUpperCase();
  const clash = await db.query.products.findFirst({ where: eq(schema.products.sku, sku) });
  if (clash && clash.id !== id) return { error: t("product.err.skuUsed", { sku, name: clash.name }), fieldErrors: { sku: t("product.err.skuUsed", { sku, name: clash.name }) } };

  const compare = d.compareAtPrice === "" || d.compareAtPrice === undefined ? null : d.compareAtPrice;
  const values = {
    name: d.name,
    sku,
    category: d.category,
    type: d.type ?? "",
    price: d.price,
    compareAtPrice: compare && compare > d.price ? compare : null,
    stock: d.stock,
    sizes: csvList(d.sizes ?? ""),
    colors: csvList(d.colors ?? ""),
    material: d.material ?? "",
    description: d.description ?? "",
    details: (d.details ?? "")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean),
    imageUrl,
    active: d.active === "on",
    featured: d.featured === "on",
    updatedAt: new Date(),
  };

  if (id) await db.update(schema.products).set(values).where(eq(schema.products.id, id));
  else await db.insert(schema.products).values({ ...values, source: "manual" });
  revalidatePath("/dashboard/products");
  redirect("/dashboard/products?saved=1");
}

export async function deleteProduct(id: number) {
  await requireUser();
  await db.delete(schema.products).where(eq(schema.products.id, id));
  revalidatePath("/dashboard/products");
  redirect("/dashboard/products?deleted=1");
}

export async function setProductActive(id: number, active: boolean) {
  await requireUser();
  await db.update(schema.products).set({ active, updatedAt: new Date() }).where(eq(schema.products.id, id));
  revalidatePath("/dashboard/products");
}

/* ---------------- Import ---------------- */

export interface ImportState {
  error?: string;
  preview?: { sku: string; name: string; category: string; price: number; stock: number; imageUrl: string | null; exists: boolean }[];
  payload?: string;
  warnings?: string[];
  done?: { created: number; updated: number };
}

export async function previewImport(_prev: ImportState, form: FormData): Promise<ImportState> {
  await requireUser();
  const { t } = await getT();
  const source = String(form.get("source"));
  let products: ImportedProduct[] = [];
  const warnings: string[] = [];
  try {
    if (source === "csv") {
      const file = form.get("file");
      if (!(file instanceof File) || file.size === 0) return { error: t("import.err.chooseFile") };
      if (file.size > 5 * 1024 * 1024) return { error: t("import.err.tooLarge") };
      const r = parseCsv(await file.text());
      products = r.products;
      warnings.push(...r.errors);
    } else {
      if (DEMO_MODE) return { error: t("import.err.demo") };
      const url = String(form.get("url") ?? "").trim();
      if (!url) return { error: t("import.err.address") };
      products = source === "shopify" ? await fromShopify(url) : source === "woocommerce" ? await fromWooCommerce(url) : await fromWearso(url);
    }
  } catch (e) {
    if (e instanceof ImportError) return { error: e.message };
    throw e;
  }
  if (products.length === 0) return { error: t("import.err.none"), warnings };
  if (products.length > 2000) return { error: t("import.err.tooMany") };

  // Deduplicate by SKU inside the file
  const bySku = new Map(products.map((p) => [p.sku.toUpperCase(), { ...p, sku: p.sku.toUpperCase() }]));
  products = [...bySku.values()];
  const existing = await db.query.products.findMany({ where: inArray(schema.products.sku, products.map((p) => p.sku)) });
  const known = new Set(existing.map((p) => p.sku));
  return {
    preview: products.map((p) => ({ sku: p.sku, name: p.name, category: p.category ?? "", price: p.price, stock: p.stock ?? 0, imageUrl: p.imageUrl ?? null, exists: known.has(p.sku) })),
    payload: JSON.stringify(products),
    warnings,
  };
}

export async function commitImport(payload: string): Promise<ImportState> {
  await requireUser();
  const { t } = await getT();
  let products: ImportedProduct[];
  try {
    products = JSON.parse(payload);
    if (!Array.isArray(products)) throw new Error();
  } catch {
    return { error: t("import.err.lost") };
  }
  let created = 0;
  let updated = 0;
  for (const p of products.slice(0, 2000)) {
    const strs = (v: unknown) => (Array.isArray(v) ? v.map(String).slice(0, 50) : []);
    const sources = ["manual", "csv", "shopify", "woocommerce", "wearso", "demo"] as const;
    const clean = {
      sku: String(p.sku).toUpperCase().slice(0, 40),
      name: String(p.name).slice(0, 120),
      category: String(p.category ?? "General").slice(0, 60),
      type: String(p.type ?? "").slice(0, 60),
      description: String(p.description ?? "").slice(0, 3000),
      price: Math.max(0, Number(p.price) || 0),
      compareAtPrice: Number(p.compareAtPrice) > 0 ? Number(p.compareAtPrice) : null,
      sizes: strs(p.sizes),
      colors: strs(p.colors),
      material: String(p.material ?? "").slice(0, 200),
      details: strs(p.details),
      stock: Math.max(0, Math.floor(Number(p.stock) || 0)),
      imageUrl: typeof p.imageUrl === "string" && /^(https?:\/\/|\/)/.test(p.imageUrl) ? p.imageUrl.slice(0, 500) : null,
      source: sources.includes(p.source as (typeof sources)[number]) ? (p.source as (typeof sources)[number]) : "csv",
    };
    if (!clean.sku || !clean.name) continue;
    const existing = await db.query.products.findFirst({ where: eq(schema.products.sku, clean.sku) });
    if (existing) {
      await db.update(schema.products).set({ ...clean, active: existing.active, updatedAt: new Date() }).where(eq(schema.products.id, existing.id));
      updated++;
    } else {
      await db.insert(schema.products).values(clean);
      created++;
    }
  }
  revalidatePath("/dashboard/products");
  return { done: { created, updated } };
}
