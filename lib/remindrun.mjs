// The call reminders (netlify/functions/call-reminder.mjs), kept apart from Netlify so the test can run three of them at once (L127).
// Siddak got the same "gentle reminder" three times at 10:00 IST: the 15-minute job was still busy after 15 seconds, the scheduler started it again twice,
// and every run saw the reminder as "not sent yet" because the record of it is written only after the message goes. So each reminder is CLAIMED before
// anything else happens, and a run that finds it claimed leaves it alone. Each reminder also reads its own chat (its own run record), and a few go at once
// so the whole job stays well inside the scheduler's 15 seconds.
import { withSendLock } from "./sendlock.mjs";

export const CLAIM_TTL_MS = 12 * 3600_000;
export const CONCURRENCY = 5;
export const claimKey = (call, kind) => `callrem:${call.id}:${kind}`;

// One reminder. Returns "sent", "no" (Claude said not to; final), "retry" (the chat could not be read; the next run tries again),
// "claimed" (another run has it) or "failed" (the send failed; recorded so it is not repeated every 15 minutes).
export async function processReminder({ call, kind, now, deps }) {
  const { lock = withSendLock, check, send, record, fail, count, log = () => {} } = deps;
  let outcome = "claimed";
  await lock(claimKey(call, kind), CLAIM_TTL_MS, async () => {
    try {
      const v = await check(call, kind);
      if (!v.send) {
        log(`call-reminder: ${call.id} ${kind}: Claude said not to send (${v.why})`);
        if (/could not|cannot/i.test(v.why)) { outcome = "retry"; return { ok: false }; } // an unreadable chat is tried again next run: give the claim back
        await record({ ...call, sent: { ...(call.sent || {}), [kind]: -1 } }); // a real "no" is final
        outcome = "no";
        return { ok: true };
      }
      await send(call);
      await record({ ...call, sent: { ...(call.sent || {}), [kind]: now } });
      await count(kind);
      outcome = "sent";
      return { ok: true };
    } catch (e) {
      log(`call reminder ${call.id}: ${e.message}`);
      await record({ ...call, sent: { ...(call.sent || {}), [kind]: -1 } }).catch(() => {}); // do not retry every 15 minutes
      await fail(call, e).catch(() => {});
      outcome = "failed";
      return { ok: true }; // keep the claim: a send of unknown outcome must not be repeated
    }
  });
  return outcome; // still "claimed" when the lock was refused
}

// All due reminders, a few at a time, each one inside its own chat run (inChat) so what Claude read for one lead never counts for another.
export async function runReminders({ due, now, deps, concurrency = CONCURRENCY }) {
  const inChat = deps.inChat || ((fn) => fn());
  const tally = { sent: 0, no: 0, retry: 0, claimed: 0, failed: 0 };
  for (let i = 0; i < due.length; i += concurrency) {
    const batch = due.slice(i, i + concurrency);
    const outs = await Promise.all(batch.map(({ call, kind }) => inChat(() => processReminder({ call, kind, now, deps }))));
    for (const o of outs) tally[o] = (tally[o] || 0) + 1;
  }
  return tally;
}
