import { withChat, noteRead } from "../../lib/readgate.mjs";
import { listIgContacts, getIgHistory, addIgHistory, saveIg, getIg } from "../../lib/igstate.mjs";
import { getInstagramHistory, mergeHistory, igApiOn } from "../../lib/igapi.mjs";
import { sendInstagramText } from "../../lib/manychat.mjs";
import { draftFollowUp, draftNudge } from "../../lib/claude.mjs";
import { nudgeAsk } from "../../lib/qualify.mjs";
import { greetName } from "../../lib/leadfields.mjs";
import { checkOutgoing } from "../../lib/guard.mjs";
import { nameOnce } from "../../lib/nameonce.mjs";
import { quietLinks, igNoLinks } from "../../lib/priceimage.mjs";
import { claimOnce, sendKey } from "../../lib/state.mjs";
import { live } from "../../lib/sheet.mjs";
import { logExchange } from "../../lib/playbook.mjs";
import { incr } from "../../lib/metrics.mjs";
import { igNudgeOn, igNudgeSkip, igChatSays } from "../../lib/ignudge.mjs";

// Every 30 minutes. One gentle nudge per quiet Instagram lead, inside Instagram's 24-hour window (lib/ignudge.mjs, L164).
// Off with IG_NUDGE=off. Nothing goes out unless the agent is live and the real chat was read and given to Claude in this run.
export const config = { schedule: "*/30 * * * *" };
const istHour = () => Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date()));

export default () => withChat(() => run());
const run = async () => {
  if (!igNudgeOn()) return console.log("Instagram nudge is off.");
  if (!live()) return console.log("Not live: no Instagram nudges.");
  const h = istHour(), now = Date.now();
  if (igNudgeSkip({}, now, h) === "outside hours") return console.log(`Outside sending hours (IST ${h}:00).`);
  const max = Number(process.env.MAX_PER_RUN || 10);
  let sent = 0, looked = 0;
  for (const listed of await listIgContacts(600)) {
    if (sent >= max || looked >= 40) break;
    const sid = listed.sid;
    if (igNudgeSkip(listed, now, h)) continue;
    // L180 (Priyanka): the job ran three times in a minute (Netlify retried it) and the list it reads can be older than a nudge just sent,
    // so two leads got a second nudge. The lead's record is read fresh, and one nudge per quiet spell is claimed by who and when, never by
    // the words (each draft is worded differently, so a claim on the words let a second one through).
    const c = { ...listed, ...(await getIg(sid)), sid };
    if (igNudgeSkip(c, now, h)) continue;
    if (!(await claimOnce(`ig-nudge:${sid}:${c.lastOut || 0}`))) continue;
    looked++;
    try {
      const real = igApiOn() && c.username ? await getInstagramHistory({ username: c.username }) : null;
      const own = await getIgHistory(sid, { n: 20 });
      const says = igChatSays(real, own);
      if (says.team) await saveIg(sid, { humanSpoke: true });
      if (!says.ok) { await saveIg(sid, { igNudgeSkipFor: c.lastOut, igNudgeSkip: says.why }); continue; } // looked at this exact last message once; not again
      const history = mergeHistory(real, own);
      noteRead(sid, history.length);
      const first = greetName(c.name);
      let msg = "";
      const f = await draftFollowUp({ name: first, history, fields: c.q?.fields || {} });
      if (f && !f.send) { await saveIg(sid, { igNudgeSkipFor: c.lastOut, igNudgeSkip: "nothing to chase" }); continue; }
      if (f?.send) msg = f.reply;
      else {
        const line = (await draftNudge({ name: first, fields: c.q?.fields || {} })) || "Just checking in. We would love to continue whenever you are ready. 🌼";
        msg = [line, nudgeAsk(c.q)].filter(Boolean).join("\n\n");
      }
      const g = checkOutgoing({ msg, lastIn: "", prev: { lastOutText: c.lastOutText || "", lastOut: c.lastOut || 0 } });
      if (g.action !== "send") { console.log(`ig-nudge ${sid}: not sent (${g.code})`); await saveIg(sid, { igNudgeSkipFor: c.lastOut, igNudgeSkip: g.code }); continue; }
      msg = g.msg;
      const nm = nameOnce(msg, first, c.nameUsedAt || 0); msg = igNoLinks(quietLinks(nm.text));
      if (!(await claimOnce(sendKey(sid, msg)))) continue;
      await saveIg(sid, { igNudges: 1, nudgedAt: Date.now() }); // before the send: a retry never nudges twice
      await sendInstagramText(sid, msg, { username: c.username || "" });
      await addIgHistory(sid, "us", msg);
      await saveIg(sid, { lastOut: Date.now(), lastOutText: msg.slice(0, 600), ...(nm.used ? { nameUsedAt: Date.now() } : {}) });
      await logExchange({ channel: "Instagram", contact: c.username ? `@${c.username}` : sid, lead: "(no reply yet)", agent: msg });
      await incr("ig_nudges_sent"); sent++;
    } catch (e) { console.error(`ig-nudge ${sid}:`, e.message); }
  }
  console.log(`Instagram nudges sent: ${sent} (looked at ${looked}).`);
};
