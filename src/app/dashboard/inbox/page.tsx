import type { Metadata } from "next";
import { getT } from "@/lib/i18n/server";
import { Inbox } from "./inbox";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("inbox.title") };
}

export default async function InboxPage({ searchParams }: PageProps<"/dashboard/inbox">) {
  const { c } = await searchParams;
  return <Inbox initialId={c ? Number(c) : null} />;
}
