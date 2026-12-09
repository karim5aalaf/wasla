import "server-only";
import Papa from "papaparse";
import type { NewProduct } from "@/db/schema";

export type ImportedProduct = Omit<NewProduct, "id" | "createdAt" | "updatedAt">;

export class ImportError extends Error {}

const list = (v: unknown) =>
  String(v ?? "")
    .split(/[|,;]/)
    .map((s) => s.trim())
    .filter(Boolean);

/** "1,250.50", "$25", "25 EGP" → number; text without digits → NaN */
const num = (v: unknown) => {
  const s = String(v ?? "").replace(/[^\d.]/g, "");
  if (!/\d/.test(s)) return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};

const stripHtml = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|div|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

export function slugSku(name: string, prefix = "P") {
  const base = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24);
  return `${prefix}-${base || Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

/* ---------- CSV ---------- */

export const CSV_COLUMNS = ["sku", "name", "category", "type", "price", "compare_at_price", "stock", "sizes", "colors", "material", "description", "details", "image_url"];

export function parseCsv(text: string): { products: ImportedProduct[]; errors: string[] } {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim().toLowerCase().replace(/\s+/g, "_"),
  });
  const errors: string[] = parsed.errors.slice(0, 5).map((e) => `Row ${(e.row ?? 0) + 2}: ${e.message}`);
  const products: ImportedProduct[] = [];
  parsed.data.forEach((r, i) => {
    const row = i + 2;
    const name = r.name?.trim();
    const price = num(r.price);
    if (!name) return errors.push(`Row ${row}: name is missing`);
    if (!Number.isFinite(price) || price < 0) return errors.push(`Row ${row}: price "${r.price ?? ""}" is not a number`);
    const compare = num(r.compare_at_price);
    const stock = num(r.stock);
    products.push({
      sku: r.sku?.trim() || slugSku(name),
      name,
      category: r.category?.trim() || "General",
      type: r.type?.trim() || "",
      price,
      compareAtPrice: Number.isFinite(compare) && compare > 0 ? compare : null,
      stock: Number.isFinite(stock) ? Math.floor(stock) : 0,
      sizes: list(r.sizes),
      colors: list(r.colors),
      material: r.material?.trim() || "",
      description: r.description?.trim() || "",
      details: String(r.details ?? "")
        .split(/\n|\|/)
        .map((s) => s.trim())
        .filter(Boolean),
      imageUrl: r.image_url?.trim() || null,
      source: "csv",
    });
  });
  return { products, errors };
}

/* ---------- Online stores ---------- */

function storeUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new ImportError("That doesn't look like a web address.");
  }
  if (!["http:", "https:"].includes(url.protocol)) throw new ImportError("Use an http(s) address.");
  return url;
}

async function getJson(url: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "Wasla-Importer/1.0" }, signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new ImportError(`Could not reach ${new URL(url).host}.`);
  }
  if (!res.ok) throw new ImportError(`${new URL(url).host} answered with error ${res.status}.`);
  try {
    return await res.json();
  } catch {
    throw new ImportError("The store did not return product data.");
  }
}

interface ShopifyProduct {
  id: number;
  title: string;
  handle: string;
  body_html?: string;
  product_type?: string;
  vendor?: string;
  tags?: string[] | string;
  options?: { name: string; values: string[] }[];
  variants?: { sku?: string; price: string; compare_at_price?: string | null; available?: boolean }[];
  images?: { src: string }[];
}

/** Public Shopify storefront JSON (works for most Shopify stores). */
export async function fromShopify(raw: string): Promise<ImportedProduct[]> {
  const base = storeUrl(raw);
  const out: ImportedProduct[] = [];
  for (let page = 1; page <= 10; page++) {
    const data = (await getJson(`${base.origin}/products.json?limit=250&page=${page}`)) as { products?: ShopifyProduct[] };
    if (!Array.isArray(data.products)) throw new ImportError("This doesn't look like a Shopify store (no /products.json).");
    for (const p of data.products) {
      const v = p.variants ?? [];
      const opt = (re: RegExp) => p.options?.find((o) => re.test(o.name))?.values ?? [];
      const price = Math.min(...v.map((x) => Number(x.price)).filter(Number.isFinite));
      const compare = Math.max(0, ...v.map((x) => Number(x.compare_at_price)).filter(Number.isFinite));
      out.push({
        sku: v.find((x) => x.sku)?.sku || `SH-${p.handle}`.slice(0, 40),
        name: p.title,
        category: p.product_type || p.vendor || "General",
        type: p.product_type || "",
        description: stripHtml(p.body_html ?? "").slice(0, 2000),
        price: Number.isFinite(price) ? price : 0,
        compareAtPrice: compare > price ? compare : null,
        sizes: opt(/size|مقاس/i),
        colors: opt(/colou?r|لون/i),
        material: "",
        details: [],
        // Shopify's public feed shows availability, not quantities
        stock: v.some((x) => x.available !== false) ? 10 : 0,
        imageUrl: p.images?.[0]?.src ?? null,
        source: "shopify",
      });
    }
    if (data.products.length < 250) break;
  }
  return out;
}

interface WooProduct {
  id: number;
  name: string;
  sku?: string;
  description?: string;
  short_description?: string;
  prices?: { price: string; regular_price: string; currency_minor_unit: number };
  categories?: { name: string }[];
  attributes?: { name: string; terms?: { name: string }[] }[];
  is_in_stock?: boolean;
  images?: { src: string }[];
}

/** WooCommerce public Store API. */
export async function fromWooCommerce(raw: string): Promise<ImportedProduct[]> {
  const base = storeUrl(raw);
  const out: ImportedProduct[] = [];
  for (let page = 1; page <= 10; page++) {
    const data = await getJson(`${base.origin}/wp-json/wc/store/v1/products?per_page=100&page=${page}`);
    if (!Array.isArray(data)) throw new ImportError("This doesn't look like a WooCommerce store (no Store API).");
    for (const p of data as WooProduct[]) {
      const minor = p.prices?.currency_minor_unit ?? 2;
      const price = Number(p.prices?.price ?? 0) / 10 ** minor;
      const regular = Number(p.prices?.regular_price ?? 0) / 10 ** minor;
      const attr = (re: RegExp) => p.attributes?.find((a) => re.test(a.name))?.terms?.map((t) => t.name) ?? [];
      out.push({
        sku: p.sku || `WC-${p.id}`,
        name: stripHtml(p.name),
        category: p.categories?.[0]?.name ? stripHtml(p.categories[0].name) : "General",
        type: p.categories?.[1]?.name ? stripHtml(p.categories[1].name) : "",
        description: stripHtml(p.short_description || p.description || "").slice(0, 2000),
        price,
        compareAtPrice: regular > price ? regular : null,
        sizes: attr(/size|مقاس/i),
        colors: attr(/colou?r|لون/i),
        material: "",
        details: [],
        stock: p.is_in_stock === false ? 0 : 10,
        imageUrl: p.images?.[0]?.src ?? null,
        source: "woocommerce",
      });
    }
    if ((data as unknown[]).length < 100) break;
  }
  return out;
}

interface WearsoProduct {
  id: string;
  sku: string;
  name: string;
  category: string;
  type: string;
  priceUSD: number;
  compareAtUSD: number | null;
  sizes: string[];
  stock: number;
  color?: string;
  material?: string;
  description?: string;
  details?: string[];
  images?: string[];
  active?: boolean;
}

/** WEARSO store API (the companion e-commerce project). */
export async function fromWearso(raw: string): Promise<ImportedProduct[]> {
  const base = storeUrl(raw);
  const data = await getJson(`${base.origin}/api/products`);
  const items = (Array.isArray(data) ? data : (data as { products?: unknown[] }).products) as WearsoProduct[] | undefined;
  if (!Array.isArray(items)) throw new ImportError("This doesn't look like a WEARSO store.");
  return items
    .filter((p) => p.active !== false)
    .map((p) => ({
      sku: p.sku || `WS-${p.id}`,
      name: p.name,
      category: p.category ? p.category[0].toUpperCase() + p.category.slice(1) : "General",
      type: p.type ?? "",
      description: p.description ?? "",
      price: Number(p.priceUSD) || 0,
      compareAtPrice: p.compareAtUSD ?? null,
      sizes: p.sizes ?? [],
      colors: p.color ? [p.color] : [],
      material: p.material ?? "",
      details: p.details ?? [],
      stock: Number(p.stock) || 0,
      imageUrl: p.images?.[0] ? new URL(p.images[0], base.origin).toString() : null,
      source: "wearso" as const,
    }));
}
