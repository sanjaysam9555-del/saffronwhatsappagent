import { contextCheck } from "../../lib/presend.mjs";
import { getRecentMessages } from "../../lib/wati.mjs";
import { withChat } from "../../lib/readgate.mjs";
import { listCalls, recordCall, removeCall, dueReminders, reminderParams } from "../../lib/calls.mjs";
import { runReminders } from "../../lib/remindrun.mjs";
import { KEEP_CALL_MS } from "../../lib/missed.mjs";
import { sendTemplateMessage } from "../../lib/wati.mjs";
import { testAllows } from "../../lib/testmode.mjs";
import { incr } from "../../lib/metrics.mjs";
import { live } from "../../lib/sheet.mjs";
import { logNeedsTeam } from "../../lib/needsteam.mjs";

// Every 15 minutes: a WhatsApp reminder the day before (10:00-13:00 IST) and about an hour before each booked call.
// Needs the approved template named in CALL_REMINDER_TEMPLATE; without it nothing is sent. Nothing is sent unless the agent is live.
export const config = { schedule: "*/15 * * * *" };

export default () => withChat(() => runGated()); // every message that can leave runs inside the one-rule gate (lib/readgate.mjs)
const runGated = async () => {
  const tpl = (process.env.CALL_REMINDER_TEMPLATE || "").trim();
  if (!live()) return console.log("Not live: no call reminders.");
  if (!tpl) return console.log("CALL_REMINDER_TEMPLATE not set: no call reminders.");
  const now = Date.now();
  const calls = await listCalls();
  for (const c of calls) if (c.start && now - c.start > KEEP_CALL_MS) await removeCall(c.id); // tidy up old ones (kept 8 days so a missed call can be followed up)
  const due = dueReminders(calls, now).filter(({ call }) => testAllows({ waId: call.waId }));
  // Each reminder is claimed before anything else and reads its own chat; a few go at once (lib/remindrun.mjs, L127): the job used to outlast the
  // scheduler's 15 seconds, was started again twice, and every run sent the same reminder because "sent" was only written after the message went.
  const t = await runReminders({
    due, now,
    deps: {
      inChat: (fn) => withChat(fn),
      // Claude reads the whole chat before a reminder goes: the call may have been cancelled, moved or already talked about (the one rule, lib/readgate.mjs).
      check: async (call, kind) => contextCheck({ channel: "WhatsApp", to: call.waId, history: await getRecentMessages(call.waId, 20), planned: `Approved reminder template for the call on ${call.label} (${kind})`, purpose: "reminder for a booked Founders' call" }),
      send: (call) => sendTemplateMessage(call.waId, tpl, reminderParams(call), "call-reminder"),
      record: recordCall,
      count: (kind) => incr(`call_reminders_${kind}`),
      fail: (call) => logNeedsTeam({ waId: call.waId, name: call.name, channel: call.channel, reason: "reminder-failed", lastMsg: `Call ${call.label}` }),
      log: (m) => console.log(m),
    },
  });
  const sent = t.sent;
  console.log(`Call reminders sent: ${sent}` + (t.claimed ? `, ${t.claimed} already taken by another run` : "") + ".");
};
