import { getContact, saveContact, listContacts } from "./contacts.mjs";
import { getRecentMessages, sendSessionMessage, getContactsPage } from "./wati.mjs";
import { logExchange } from "./playbook.mjs";
import { getIg, saveIg, listIgContacts } from "./igstate.mjs";
import { matchCalls, waNumber, reofferText, applyOwnerFields } from "./callconfirm.mjs";
import { setEventDetails } from "./calendar.mjs";
import { detailsText } from "./consult.mjs";
import { upsertInstagramLead } from "./sheet.mjs";
import { offerSlots, slotStillFree } from "./calendar.mjs";
import { sendInstagramText } from "./manychat.mjs";
import { addIgHistory } from "./igstate.mjs";
import { callBookedParams } from "./leadfields.mjs";
import { readingFor } from "./guides.mjs";
import { sendTemplateMessage } from "./wati.mjs";
import { incr } from "./metrics.mjs";
import { touchCall, listCalls } from "./calls.mjs";
import { oneEmoji } from "./understand.mjs";
import { contextCheck } from "./presend.mjs";
import { getIgHistory } from "./igstate.mjs";
import { answerLast } from "./answerlast.mjs";
import { allow } from "./state.mjs";
import { getStore } from "@netlify/blobs";
import { getInstagramHistory, igApiOn } from "./igapi.mjs";
import { catchUpPlan, catchUpSend, previewText, catchUpEligible } from "./catchup.mjs";
import { bookFor } from "./ownerbook.mjs";
import { bookConsult } from "./calendar.mjs";
import { recordCall, callRecord } from "./calls.mjs";
import { getOffer, setOffer, clearOffer } from "./offer.mjs";

const last10 = (v) => String(v || "").replace(/\D/g, "").slice(-10);

// Finds WhatsApp contacts by number (any format) or by part of their name, among the chats the agent has seen and Wati's own list.
export async function findContacts(query) {
  const q = String(query || "").trim();
  if (!q) return [];
  const digits = q.replace(/\D/g, "");
  const byId = new Map();
  const add = (waId, name) => { if (waId && !byId.has(waId)) byId.set(waId, { waId, name: name || "" }); else if (name && !byId.get(waId).name) byId.get(waId).name = name; };
  if (digits.length >= 7) {
    const want = digits.slice(-10);
    for (const [id, c] of await listContacts()) if (last10(id) === want || id.endsWith(digits)) add(id, c.name);
    if (!byId.size && digits.length >= 10) add(digits.length === 10 ? `91${digits}` : digits, "");
    return [...byId.values()];
  }
  const needle = q.toLowerCase();
  for (const [id, c] of await listContacts()) if (String(c.name || "").toLowerCase().includes(needle)) add(id, c.name);
  if (!byId.size) for (const c of await getContactsPage(1, 200)) if (String(c.name || "").toLowerCase().includes(needle)) add(c.waId, c.name);
  return [...byId.values()];
}

const reopenTemplate = () => process.env.REOPEN_TEMPLATE_NAME || String(process.env.QUIET_TEMPLATES || "").split(",")[0].trim();
// The approved check-in template reopens a chat whose 24-hour window closed (L50). Used by "agent, answer" and by "agent, catch up" (L72).
export const reopenWith = async (waId, c) => {
      const tpl = reopenTemplate();
      const history = await getRecentMessages(waId, 20);
      const v = await contextCheck({ channel: "WhatsApp", to: waId, history, planned: `Approved check-in template "${tpl}" to reopen a chat whose 24-hour window closed`, purpose: "the owner asked the agent to pick up this chat again, but the free-message window has closed", ordered: true });
      if (!v.send) return { ok: false, why: `I did not send it: ${v.why}` };
      await saveContact(waId, { agentSent: Date.now() }); // so Wati's echo is not mistaken for a person on the team
      await sendTemplateMessage(waId, tpl, { first_name: String(c.name || "there").split(" ")[0] }, "reopen");
      await saveContact(waId, { agentSent: Date.now(), lastOut: Date.now(), followOpen: { at: Date.now(), kind: "reopen" } });
      await logExchange({ channel: "WhatsApp", contact: `+${waId}`, lead: "(order from owner)", agent: `Check-in template ${tpl} sent: their 24-hour window had closed` });
      return { ok: true };
};

// The chat for the catch-up, oldest first, from the real source (Wati, or the Instagram API when it is on, else what we saved).
export async function igRead(channel, id, c = {}) {
  if (channel === "WhatsApp") return getRecentMessages(id, 30);
  const username = c.username || (await getIg(id)).username;
  if (igApiOn() && username) { const r = await getInstagramHistory({ username, n: 20, budgetMs: 6000 }); if (r && r.length) return r; } // 6 seconds in all, then our own record (L99)
  return getIgHistory(id, { n: 20 });
}

// What an order from the owner can do, with the real Wati and contact store behind it.
export const ownerDeps = {
  find: findContacts,
  // Instagram leads with a call booked or a time chosen, matched by name, @handle or number.
  findCalls: async (query) => matchCalls(await listIgContacts(), query),
  // Booked calls the agent remembers (any channel), for "agent, missed call <name>".
  findBookedCalls: async (query) => {
    const text = String(query || "").trim();
    if (!text) return [];
    const digits = text.replace(/\D/g, "");
    const needle = text.replace(/^@/, "").toLowerCase();
    const now = Date.now();
    return (await listCalls())
      .filter((c) => c.start && c.start < now + 3600_000 && (digits.length >= 7 ? last10(c.waId) === digits.slice(-10) : String(c.name || "").toLowerCase().includes(needle)))
      .sort((a, b) => b.start - a.start);
  },
  flagMissed: async (call) => { await touchCall(call.id, { missedFlag: Date.now() }); },
  // Offers a fresh list of times to an Instagram lead who chose a time that is gone (or never chose), and puts the chat back to choosing.
  reofferTimes: async (m, extra = {}) => {
    const cur0 = (await getIg(m.sid)).q || m.q;
    // What the owner states replaces what is saved (the lead's detail was missed or misread); a saved number is only filled in, never replaced.
    const { fields } = applyOwnerFields(cur0.fields || {}, extra);
    const hasNumber = Boolean(waNumber(fields.number));
    const cur = { ...cur0, fields, callPref: cur0.callPref && !["declined", "either"].includes(cur0.callPref) ? cur0.callPref : hasNumber ? "phone" : "meet" };
    m = { ...m, number: waNumber(fields.number) || m.number };
    const slots = await offerSlots();
    if (!slots.length) throw new Error("the calendar has no free times to offer right now");
    let taken = false;
    if (cur.chosen) { try { taken = !(await slotStillFree({ start: cur.chosen, name: m.name || m.username, phone: m.number })); } catch { taken = false; } }
    const text = oneEmoji(reofferText(slots, m.number, taken, Boolean(extra.apologise), extra.note));
    const vi = await contextCheck({ channel: "Instagram", to: m.sid, history: await getIgHistory(m.sid).catch(() => null), planned: text, purpose: "the owner ordered new call times to be sent to this lead", ordered: true }); // the one rule: Claude reads the chat first
    if (!vi.send) throw new Error(`I did not send it: ${vi.why}`);
    await sendInstagramText(m.sid, text, { username: m.username }); // Instagram only lets us write within 24 hours of their last message; if that has passed this throws and nothing is changed
    await addIgHistory(m.sid, "us", text);
    await saveIg(m.sid, { q: { ...cur, stage: "slots", slots, tries: 0, chosen: undefined }, esc: false, escAt: undefined, lastOut: Date.now(), lastOutText: text.slice(0, 600) }); // the chat goes back to the agent: a hand-over earlier no longer keeps it quiet
    await logExchange({ channel: "Instagram", contact: m.username ? `@${m.username}` : m.name, lead: "(order from owner)", agent: text });
    return { note: `Done. ${m.name || "They"} ${taken ? "was told that time is taken and " : ""}received ${slots.length} new times on Instagram. When they pick one, the call is booked and the WhatsApp confirmation goes out.` };
  },
  // The owner corrects what is saved about a lead: the lead's details, the sheet row, and the calendar event if a call is booked.
  correctLead: async (m, given) => {
    const cur = (await getIg(m.sid)).q || m.q;
    const { fields, changed } = applyOwnerFields(cur.fields || {}, given, { replaceNumber: true });
    if (!changed.length) return { note: `Nothing to change: ${m.name || "the lead"} already has those details.` };
    const q = { ...cur, fields, notes: [cur.notes, `Corrected by owner: ${changed.join(", ")}`].filter(Boolean).join(" / ").slice(0, 400) };
    await saveIg(m.sid, { q });
    let where = ["the lead's record"];
    try { await upsertInstagramLead(m.sid, m.name || m.username, q, { notes: q.notes, lastMsg: "(corrected by owner)" }); where.push("the sheet"); } catch (e) { console.warn("sheet:", e.message); }
    if (q.callBooked?.eventId) { try { await setEventDetails({ eventId: q.callBooked.eventId, details: detailsText(fields) }); where.push("the calendar event"); } catch (e) { console.warn("calendar:", e.message); } }
    return { note: `Done. Changed ${changed.join(", ")} for ${m.name || "the lead"} in ${where.join(", ")}.${q.callBooked && !q.waConfirmSent ? "" : q.callBooked ? " The WhatsApp confirmation that went out earlier still shows the old details: say \"send the call confirmation to " + (m.name || "them") + " again\" to send a corrected one." : ""}` };
  },
  // The approved WhatsApp template with their details and call time. `m.number` may have been given by the owner.
  sendCallConfirmation: async (m) => {
    const tpl = process.env.CALL_TEMPLATE_NAME;
    if (!tpl) throw new Error("CALL_TEMPLATE_NAME is not set in Netlify");
    const number = waNumber(m.number);
    if (!number) throw new Error("there is no valid WhatsApp number for this lead");
    const cur = (await getIg(m.sid)).q || m.q;
    const fields = { ...(cur.fields || {}) };
    if (!waNumber(fields.number)) fields.number = `+${number}`;
    const vc = await contextCheck({ channel: "WhatsApp", to: number, history: await getRecentMessages(number, 20), planned: `Approved call-confirmation template for the call on ${m.label} with their details`, purpose: "the owner ordered the WhatsApp call confirmation", ordered: true }); // the one rule
    if (!vc.send) throw new Error(`I did not send it: ${vc.why}`);
    await sendTemplateMessage(number, tpl, callBookedParams(m.name, fields, m.label, readingFor(fields)), "call-confirmation");
    await saveIg(m.sid, { q: { ...cur, fields, waConfirmSent: true } });
    if (cur.callBooked?.eventId) await touchCall(cur.callBooked.eventId, { confirmedAt: Date.now() });
    await incr("call_confirmations_sent");
    await logExchange({ channel: "Instagram", contact: m.username ? `@${m.username}` : m.name, lead: "(order from owner)", agent: `WhatsApp call confirmation sent to +${number}` });
  },
  history: (waId) => getRecentMessages(waId, 12),
  setFlags: (waId, patch) => saveContact(waId, patch),
  // "agent, answer <name>": the lead's last unanswered message goes back through the normal handler (read first, one-rule gate). lib/answerlast.mjs, L43
  answerLast: (waId) => answerLast(waId, {
    getContact, readMsgs: (id) => getRecentMessages(id, 30), setFlags: (id, patch) => saveContact(id, patch), allow,
    // The approved check-in template (REOPEN_TEMPLATE_NAME, else the first of QUIET_TEMPLATES) reopens a chat whose 24-hour window closed. L50
    reopen: reopenTemplate() ? reopenWith : undefined,
    post: async (evt) => {
      const origin = process.env.URL || process.env.DEPLOY_PRIME_URL || process.env.DEPLOY_URL;
      if (!origin) throw new Error("the site address is not known here");
      const res = await fetch(`${origin}/.netlify/functions/wati-process-background?key=${encodeURIComponent(process.env.WEBHOOK_SECRET || "")}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(evt) });
      if (!res.ok) throw new Error(`the handler answered ${res.status}`);
    },
  }),
  // "agent, book <name> <day time>": the same calendar rules as the agent's own booking; the lead is told only through the gate. lib/ownerbook.mjs, L49
  bookFor: async (who, input) => {
    const c = await getContact(who.waId);
    return bookFor(input, {
      waId: who.waId, name: who.name || c.name || "",
      stillFree: (a) => slotStillFree(a), offer: (req) => offerSlots(req),
      book: (a) => bookConsult({ ...a, source: "WhatsApp (booked by the team)", details: "" }),
      keep: async (call) => { await recordCall(callRecord(call)); },
      windowClosed: () => ownerDeps.windowClosed(who.waId),
      send: (text) => ownerDeps.send(who.waId, text),
      mark: async (patch) => { if (c.q) await saveContact(who.waId, { q: { ...c.q, ...patch } }); },
    });
  },
  windowClosed: async (waId) => { const c = await getContact(waId); return Boolean(c.lastIn) && Date.now() - c.lastIn > 23 * 3600_000; },
  send: async (waId, text, { ordered = true } = {}) => {
    const v = await contextCheck({ channel: "WhatsApp", to: waId, history: await getRecentMessages(waId, 20), planned: text, purpose: ordered ? "a message the owner ordered" : "the supervisor's reply to a chat nobody answered", ordered }); // the one rule: Claude reads the chat first
    if (!v.send) throw new Error(`I did not send it: ${v.why}`);
    await saveContact(waId, { agentSent: Date.now(), lastOut: Date.now() }); // so Wati's echo is not mistaken for a person on the team
    await sendSessionMessage(waId, text);
    await logExchange({ channel: "WhatsApp", contact: `+${waId}`, lead: "(order from owner)", agent: text });
  },
  // One Instagram message, read first and gated like every other send (L75). Instagram only lets us write within 24 hours of their last message.
  sendIg: async (sid, text, { purpose = "a message the owner ordered", c, name = "" } = {}) => {
    const cur = c || (await getIg(sid));
    if (!cur.lastIn || Date.now() - cur.lastIn > 23 * 3600_000) return { ok: false, why: "Instagram's 24-hour window has closed; your team must reach them" };
    const history = await igRead("Instagram", sid, cur);
    const v = await contextCheck({ channel: "Instagram", to: sid, history, planned: text, purpose, ordered: true });
    if (!v.send) return { ok: false, why: `Claude said not to send: ${v.why}` };
    await sendInstagramText(sid, text, { username: cur.username });
    await addIgHistory(sid, "us", text);
    await saveIg(sid, { lastOut: Date.now(), lastOutText: text.slice(0, 600) });
    await logExchange({ channel: "Instagram", contact: cur.username ? `@${cur.username}` : name, lead: "(sent by the owner)", agent: text });
    return { ok: true };
  },
  // L136: the offer we are advertising now (the venue the ads are about). Words and who it applies to are set by the owner, never in the code.
  offer: { get: () => getOffer(), set: (i) => setOffer(i), clear: () => clearOffer() },
  // Pause or resume the agent on one lead, either channel (L75).
  setPaused: async (f, paused) => { if (f.channel === "WhatsApp") await saveContact(f.id, paused ? { esc: true } : { esc: false, humanSpoke: false }); else await saveIg(f.id, paused ? { esc: true } : { esc: false, escAt: undefined }); },
  // "agent, catch up" / "agent, catch up send" (lib/catchup.mjs, L72). The preview is stored; the send re-reads every chat and goes through the gate again.
  catchUp: {
    plan: async (scope) => {
      const plan = await catchUpPlan({
        wa: async () => (await listContacts()).map(([id, c]) => ({ id, name: c.name || "", c })),
        ig: async () => (await listIgContacts()).map((c) => ({ id: c.sid, name: c.name || (c.username ? `@${c.username}` : ""), c })),
        read: (channel, id, c) => igRead(channel, id, c),
      }, { scope });
      plan.at = Date.now();
      await getStore("wa-agent").setJSON("catchup:plan", plan).catch((e) => console.warn("catch-up plan not saved:", e.message));
      return { plan, text: previewText(plan) };
    },
    load: async () => (await getStore("wa-agent").get("catchup:plan", { type: "json" }).catch(() => null)),
    send: async (plan, skip) => {
      const text = await catchUpSend(plan, {
        send: async (it) => {
          const wa = it.channel === "WhatsApp";
          const c = wa ? await getContact(it.id) : (await getIg(it.id));
          const now = Date.now();
          if ((c.lastIn || 0) > plan.at) return { ok: false, why: "they have written since the preview; the agent answers that message itself" };
          if (it.sentAt) return { ok: false, why: "already sent from this preview" };
          const e = catchUpEligible(c, now); // a lead already caught up since their last message is skipped (L76)
          if (!e.ok) return { ok: false, why: e.why };
          if (wa) {
            if (!e.open) { if (!(await allow(`reopen:${it.id}`, 48 * 3600_000))) return { ok: false, why: "a check-in was already sent in the last two days" }; return reopenTemplate() ? reopenWith(it.id, { name: it.name }) : { ok: false, why: "their window is closed and no check-in template is set" }; }
            await ownerDeps.send(it.id, it.text, { ordered: true });
            return { ok: true };
          }
          if (!e.open) return { ok: false, why: "Instagram's 24-hour window has closed; your team must reach them" };
          return ownerDeps.sendIg(it.id, it.text, { purpose: "the owner approved a catch-up message to put right something the agent got wrong or left unanswered", c, name: it.name });
        },
        mark: async (it) => {
          if (it.channel === "WhatsApp") await saveContact(it.id, { catchUpAt: Date.now() }); else await saveIg(it.id, { catchUpAt: Date.now() });
          it.sentAt = Date.now(); // written to the stored preview at once, so a send that is cut short can be run again without repeating anyone (L76)
          await getStore("wa-agent").setJSON("catchup:plan", plan).catch(() => {});
          await incr("catch_up_sent");
        },
      }, { skip });
      await getStore("wa-agent").delete("catchup:plan").catch(() => {});
      return text;
    },
  },
};
