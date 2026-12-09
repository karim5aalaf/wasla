import { sql } from "drizzle-orm";
import type { Metadata } from "next";
import { db, schema } from "@/db";
import { PageBody, PageHeader } from "@/components/page-header";
import { getT } from "@/lib/i18n/server";
import { getSettings } from "@/lib/settings";
import { ProductForm } from "../product-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("product.addTitle") };
}

export default async function NewProductPage() {
  const { t } = await getT();
  const [cats, store] = await Promise.all([db.selectDistinct({ c: schema.products.category }).from(schema.products).orderBy(sql`1`), getSettings("store")]);
  return (
    <>
      <PageHeader title={t("product.addTitle")} />
      <PageBody>
        <ProductForm categories={cats.map((c) => c.c)} currency={store.currency} />
      </PageBody>
    </>
  );
}
