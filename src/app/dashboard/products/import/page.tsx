import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/page-header";
import { DEMO_MODE } from "@/lib/demo";
import { getT } from "@/lib/i18n/server";
import { Importer } from "./importer";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("import.title") };
}

export default async function ImportPage() {
  const { t } = await getT();
  return (
    <>
      <PageHeader title={t("import.title")} description={t("import.description")} />
      <PageBody>
        <Importer demo={DEMO_MODE} />
      </PageBody>
    </>
  );
}
