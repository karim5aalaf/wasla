import { and, eq, gt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { DEMO_MODE } from "@/lib/demo";
import { Sidebar } from "./sidebar";

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const user = await requireUser();
  const [[inbox], [pending]] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)` })
      .from(schema.conversations)
      .where(and(gt(schema.conversations.unread, 0), eq(schema.conversations.status, "open"))),
    db.select({ n: sql<number>`count(*)` }).from(schema.orders).where(eq(schema.orders.status, "pending")),
  ]);

  return (
    <div className="flex min-h-screen flex-1 flex-col overflow-x-clip lg:flex-row">
      <Sidebar user={user} counts={{ inbox: Number(inbox.n), orders: Number(pending.n) }} demo={DEMO_MODE} />
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
