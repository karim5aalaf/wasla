import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { providerKey } from "@/lib/ai";
import { getSecret, getSettings } from "@/lib/settings";
import { SimulatorLoader as Simulator } from "./simulator-loader";

export const metadata: Metadata = { title: "Try the assistant" };

export default async function SimulatorPage() {
  const [ai, store] = await Promise.all([getSettings("ai"), getSettings("store")]);
  const hasKey = !!(await getSecret(providerKey[ai.provider]));
  return (
    <>
      <PageHeader
        title="Try the assistant"
        description="Chat with your AI assistant exactly as a customer would on WhatsApp. Orders placed here are real orders in your dashboard (marked as test chats)."
      />
      <Simulator storeName={store.name} assistantName={ai.assistantName} ready={hasKey && ai.enabled} enabled={ai.enabled} provider={ai.provider} />
    </>
  );
}
