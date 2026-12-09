import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/page-header";
import { DEMO_MODE } from "@/lib/demo";
import { Importer } from "./importer";

export const metadata: Metadata = { title: "Import products" };

export default function ImportPage() {
  return (
    <>
      <PageHeader title="Import products" description="Bring your catalog in from a spreadsheet or an online store. Products with the same SKU are updated." />
      <PageBody>
        <Importer demo={DEMO_MODE} />
      </PageBody>
    </>
  );
}
