import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { providerKey } from "@/lib/ai";
import { getT } from "@/lib/i18n/server";
import { getSecret, getSettings } from "@/lib/settings";
import { SimulatorLoader as Simulator } from "./simulator-loader";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("sim.title") };
}

export default async function SimulatorPage() {
  const { t } = await getT();
  const [ai, store] = await Promise.all([getSettings("ai"), getSettings("store")]);
  const hasKey = !!(await getSecret(providerKey[ai.provider]));
  return (
    <>
      <PageHeader title={t("sim.title")} description={t("sim.description")} />
      <Simulator storeName={store.name} assistantName={ai.assistantName} ready={hasKey && ai.enabled} enabled={ai.enabled} provider={ai.provider} />
    </>
  );
}
