import { eq, sql } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { PageBody, PageHeader } from "@/components/page-header";
import { getT } from "@/lib/i18n/server";
import { getSettings } from "@/lib/settings";
import { ProductForm } from "../product-form";

async function load(idParam: string) {
  const id = Number(idParam);
  return Number.isFinite(id) ? db.query.products.findFirst({ where: eq(schema.products.id, id) }) : undefined;
}

export async function generateMetadata({ params }: PageProps<"/dashboard/products/[id]">): Promise<Metadata> {
  const product = await load((await params).id);
  return { title: product?.name ?? "Product" };
}

export default async function EditProductPage({ params }: PageProps<"/dashboard/products/[id]">) {
  const { t } = await getT();
  const product = await load((await params).id);
  if (!product) notFound();
  const [cats, store] = await Promise.all([db.selectDistinct({ c: schema.products.category }).from(schema.products).orderBy(sql`1`), getSettings("store")]);
  return (
    <>
      <PageHeader title={product.name} description={t("product.sku", { sku: product.sku })} />
      <PageBody>
        <ProductForm product={product} categories={cats.map((c) => c.c)} currency={store.currency} />
      </PageBody>
    </>
  );
}
