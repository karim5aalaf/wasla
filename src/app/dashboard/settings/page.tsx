import { asc } from "drizzle-orm";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { db, schema } from "@/db";
import { PageBody, PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { DEMO_MODE } from "@/lib/demo";
import { getT } from "@/lib/i18n/server";
import { getSettings, secretStatus } from "@/lib/settings";
import { SettingsTabs } from "./tabs";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("settings.title") };
}

export default async function SettingsPage({ searchParams }: PageProps<"/dashboard/settings">) {
  const me = await requireUser();
  const { t } = await getT();
  const { tab } = await searchParams;
  const [store, ai, whatsapp, secrets, users] = await Promise.all([
    getSettings("store"),
    getSettings("ai"),
    getSettings("whatsapp"),
    secretStatus(),
    db.query.users.findMany({ orderBy: asc(schema.users.id) }),
  ]);
  const h = await headers();
  const origin = process.env.PUBLIC_URL?.replace(/\/$/, "") || `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;

  return (
    <>
      <PageHeader title={t("settings.title")} description={t("settings.description")} />
      <PageBody>
        <SettingsTabs
          initialTab={typeof tab === "string" ? tab : "store"}
          me={me}
          demo={DEMO_MODE}
          store={store}
          ai={ai}
          whatsapp={whatsapp}
          secrets={secrets}
          webhookUrl={`${origin}/api/webhook/whatsapp`}
          publicUrlSet={!!process.env.PUBLIC_URL}
          users={users.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, active: u.active, lastLoginAt: u.lastLoginAt?.getTime() ?? null }))}
        />
      </PageBody>
    </>
  );
}
