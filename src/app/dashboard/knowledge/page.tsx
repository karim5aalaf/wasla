import { asc } from "drizzle-orm";
import type { Metadata } from "next";
import { db, schema } from "@/db";
import { PageBody, PageHeader } from "@/components/page-header";
import { getT } from "@/lib/i18n/server";
import { KnowledgeEditor } from "./editor";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("kb.title") };
}

export default async function KnowledgePage() {
  const { t } = await getT();
  const entries = await db.query.knowledge.findMany({ orderBy: asc(schema.knowledge.id) });
  const chars = entries.filter((e) => e.active).reduce((n, e) => n + e.title.length + e.content.length, 0);
  return (
    <>
      <PageHeader title={t("kb.title")} description={t("kb.description")} />
      <PageBody>
        <KnowledgeEditor entries={entries.map((e) => ({ id: e.id, title: e.title, content: e.content, category: e.category, active: e.active }))} chars={chars} />
      </PageBody>
    </>
  );
}
