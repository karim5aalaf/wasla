"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { orderStatuses } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import type { TKey } from "@/lib/i18n/core";
import { getT } from "@/lib/i18n/server";
import { addSystemNote } from "@/lib/messaging";
import { note } from "@/lib/notes";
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
  const { t } = await getT();
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, message: t("common.somethingWrong") };
  const { id, status, reason, notify } = parsed.data;
  try {
    const order = await changeOrderStatus(id, status, reason);
    if (order.conversationId) await addSystemNote(order.conversationId, note("note.orderStatus", { name: user.name, n: order.number, s: status }));
    let message = t("order.nowStatus", { n: order.number, s: t(`status.${status}` as TKey) });
    let warning = false;
    if (notify) {
      const r = await notifyOrderStatus(order);
      if (r.sent) message += ` ${t("order.notified")}`;
      else if (r.reason) {
        message += ` ${t("order.notNotified", { r: r.reason })}`;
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
