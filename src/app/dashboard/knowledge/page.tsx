import { asc } from "drizzle-orm";
import type { Metadata } from "next";
import { db, schema } from "@/db";
import { PageBody, PageHeader } from "@/components/page-header";
import { KnowledgeEditor } from "./editor";

export const metadata: Metadata = { title: "Knowledge" };

export default async function KnowledgePage() {
  const entries = await db.query.knowledge.findMany({ orderBy: asc(schema.knowledge.id) });
  const chars = entries.filter((e) => e.active).reduce((n, e) => n + e.title.length + e.content.length, 0);
  return (
    <>
      <PageHeader
        title="Knowledge"
        description="Policies and answers the assistant uses. It never makes up policies: if something isn't written here, it hands the chat to your team."
      />
      <PageBody>
        <KnowledgeEditor
          entries={entries.map((e) => ({ id: e.id, title: e.title, content: e.content, category: e.category, active: e.active }))}
          chars={chars}
        />
      </PageBody>
    </>
  );
}
