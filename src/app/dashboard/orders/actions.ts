"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { orderStatuses } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { addSystemNote } from "@/lib/messaging";
import { notifyOrderStatus } from "@/lib/notifications";
import { changeOrderStatus, OrderError } from "@/lib/store";

const input = z.object({
  id: z.number().int(),
  status: z.enum(orderStatuses),
  reason: z.string().max(300).optional(),
  notify: z.boolean(),
});

export async function updateOrderStatus(raw: z.infer<typeof input>): Promise<{ ok: boolean; message: string; warning?: boolean }> {
  const user = await requireUser();
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, message: "Invalid request." };
  const { id, status, reason, notify } = parsed.data;
  try {
    const order = await changeOrderStatus(id, status, reason);
    if (order.conversationId) await addSystemNote(order.conversationId, `${user.name} marked order #${order.number} as ${status}.`);
    let message = `Order #${order.number} is now ${status}.`;
    let warning = false;
    if (notify) {
      const r = await notifyOrderStatus(order);
      if (r.sent) message += " The customer was notified.";
      else if (r.reason) {
        message += ` Customer not notified: ${r.reason}`;
        warning = true;
      }
    }
    revalidatePath("/dashboard", "layout");
    return { ok: true, message, warning };
  } catch (e) {
    if (e instanceof OrderError) return { ok: false, message: e.message };
    throw e;
  }
}
