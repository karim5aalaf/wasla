/**
 * Runs once when the server starts. On long-running servers (VPS, Railway, Render, `npm start`)
 * this checks for unfinished-basket reminders every 5 minutes. Serverless hosts use
 * /api/cron/reminders instead; set REMINDER_TIMER=off there.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.REMINDER_TIMER === "off") return;
  const g = globalThis as unknown as { __waslaReminderTimer?: boolean };
  if (g.__waslaReminderTimer) return;
  g.__waslaReminderTimer = true;

  const tick = async () => {
    try {
      const { sendDueReminders } = await import("./lib/reminders");
      const sent = await sendDueReminders();
      if (sent) console.log(`[wasla] sent ${sent} basket reminder(s)`);
    } catch (e) {
      console.error("[wasla] reminder check failed", e);
    }
  };
  setTimeout(tick, 30_000);
  setInterval(tick, 5 * 60_000).unref?.();
}
