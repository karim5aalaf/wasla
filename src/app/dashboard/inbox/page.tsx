import type { Metadata } from "next";
import { Inbox } from "./inbox";

export const metadata: Metadata = { title: "Inbox" };

export default async function InboxPage({ searchParams }: PageProps<"/dashboard/inbox">) {
  const { c } = await searchParams;
  return <Inbox initialId={c ? Number(c) : null} />;
}
