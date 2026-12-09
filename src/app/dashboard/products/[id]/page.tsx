import { eq, sql } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { PageBody, PageHeader } from "@/components/page-header";
import { getSettings } from "@/lib/settings";
import { ProductForm } from "../product-form";

export const metadata: Metadata = { title: "Edit product" };

export default async function EditProductPage({ params }: PageProps<"/dashboard/products/[id]">) {
  const id = Number((await params).id);
  const product = Number.isFinite(id) ? await db.query.products.findFirst({ where: eq(schema.products.id, id) }) : undefined;
  if (!product) notFound();
  const [cats, store] = await Promise.all([
    db.selectDistinct({ c: schema.products.category }).from(schema.products).orderBy(sql`1`),
    getSettings("store"),
  ]);
  return (
    <>
      <PageHeader title={product.name} description={`SKU ${product.sku}`} />
      <PageBody>
        <ProductForm product={product} categories={cats.map((c) => c.c)} currency={store.currency} />
      </PageBody>
    </>
  );
}
