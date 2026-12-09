import { sql } from "drizzle-orm";
import type { Metadata } from "next";
import { db, schema } from "@/db";
import { PageBody, PageHeader } from "@/components/page-header";
import { getSettings } from "@/lib/settings";
import { ProductForm } from "../product-form";

export const metadata: Metadata = { title: "Add product" };

export default async function NewProductPage() {
  const [cats, store] = await Promise.all([
    db.selectDistinct({ c: schema.products.category }).from(schema.products).orderBy(sql`1`),
    getSettings("store"),
  ]);
  return (
    <>
      <PageHeader title="Add product" />
      <PageBody>
        <ProductForm categories={cats.map((c) => c.c)} currency={store.currency} />
      </PageBody>
    </>
  );
}
