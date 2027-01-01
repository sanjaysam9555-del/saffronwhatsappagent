import { moneyWordsFirst } from "../../lib/decide.mjs";
import { noteBudget, askBudgetAfter, budgetLine, HEAT_COLOR } from "../../lib/budget.mjs";
import { setEventBudget } from "../../lib/calendar.mjs";
// L169: the booked call's event takes the heat's colour (only we see it); the budget itself never goes into the invite. Never blocks anything.
const budgetOnCalendar = async (q) => { try { if (q?.callBooked?.eventId) await setEventBudget({ eventId: q.callBooked.eventId, line: budgetLine(q), colorId: HEAT_COLOR[q.budget?.heat] || "" }); } catch (e) { console.log(`budget not put on the calendar: ${String(e.message).slice(0, 160)}`); } };
import { withChat, noteRead, exemptFromGate, noteInbound, noteWhy, runTrace, callerOf, setRescue, runRescue } from "../../lib/readgate.mjs";
import { logNoReply } from "../../lib/noreply.mjs";
import { confirmHistory } from "../../lib/confirmread.mjs";
import { contextCheck } from "../../lib/presend.mjs";
import { getRecentMessages } from "../../lib/wati.mjs";
import { decide, ESCALATION_ACK, CLIENT, GREETING, OPTOUT, vendorWelcome, vendorReminder, businessReply, jobReply, jobFollowReply, isOptOut, maybeOptOut } from "../../lib/rules.mjs";
import { hardMoney, isPriceQuestion, priceAnswer, isInclusionsQuestion, inclusionsAnswer, isPackageAsk, packageAsked, PACKAGE_CLARIFY, packageReply, HOLD_QUESTION, budgetLakhs, MIN_BUDGET_LAKHS, budgetQuestionKind } from "../../lib/facts.mjs";
import { guidesFor, guideText, readingFor } from "../../lib/guides.mjs";
import { numberFromChat, extractPhone } from "../../lib/phone.mjs";
import { brainMode, brainTurn } from "../../lib/brain.mjs";
import { getOffer } from "../../lib/offer.mjs";
import { leadGate } from "../../lib/decide.mjs";
import { UNDECIDED, normalizeRequirement, CALL_INVITE } from "../../lib/qualify.mjs";
import { claimOnce, sendKey } from "../../lib/state.mjs";
import { sendTemplateMessage } from "../../lib/wati.mjs";
import { callBookedParams } from "../../lib/leadfields.mjs";
import { recordQuestion, answerFromPlaybook, logExchange } from "../../lib/playbook.mjs";
import { holdContact, resumeOnNumber, resumeOnCallAnswer, resumeAfterAddition } from "../../lib/qualify.mjs";
import { extractFields, fillFromChat, skipAnswered, readSlotReply, readSlotIntent, readCallPref, understandChat, draftOpening, draftAck, draftHold, draftAfter, classifySenderDetail, draftBudgetAnswer, draftClarify, draftFlowAnswer, readCallChange } from "../../lib/claude.mjs";
import { newState, advance, prefersText, numberInChat, pendingQuestion, serviceLine, ORDER, doneContext, applyAfter, CORRECTION } from "../../lib/qualify.mjs";
import { calendarEnabled, offerSlots, bookConsult, moveConsult, addGuest, slotStillFree } from "../../lib/calendar.mjs";
import { recordCall, callRecord, touchCall } from "../../lib/calls.mjs";
import { startConsult, consultTurn, detailsText, fastTrack, wantsCall, extractEmail, wantsReschedule, wantsCancel, startReschedule, addLateContact, slotText } from "../../lib/consult.mjs";
import { isMediaOnly, recordMedia, REF_THANKS, REF_UNSURE, REF_NOTE, refOpen, greetingText, whatsappAskText } from "../../lib/media.mjs";
import { greetName, nameForChat } from "../../lib/leadfields.mjs";
import { nameOnce } from "../../lib/nameonce.mjs";
import { identifyLead } from "../../lib/adopt.mjs";
import { sendInstagramText, getInstagramLastText, getInstagramInfo, parseManychatEvent } from "../../lib/manychat.mjs";
import { isRepeatRun, DUP_WINDOW_MS, hasWaitingQuestion, answeredByChat, readKey, burstText } from "../../lib/dupe.mjs";
import { saveContact } from "../../lib/contacts.mjs";
import { getIg, saveIg, queueMessage, claimQueue, queuedTexts, newerLeadTexts, resetIg, addIgHistory, getIgHistory } from "../../lib/igstate.mjs";
import { upsertInstagramLead } from "../../lib/sheet.mjs";
import { logNeedsTeam } from "../../lib/needsteam.mjs";
import { testAllows } from "../../lib/testmode.mjs";
import { allow } from "../../lib/state.mjs";
import { incr } from "../../lib/metrics.mjs";
import { acquireLock } from "../../lib/lock.mjs";
import { introAfterBooking } from "../../lib/introvideo.mjs";
import { withPriceImage, sendInstagramPriceImage, quietLinks, igNoLinks, PRICE_IMAGE_NOTE } from "../../lib/priceimage.mjs";
import { operatorOn, routeMessage } from "../../lib/operator.mjs";
import { introReply } from "../../lib/rules.mjs";
import { isRepeatOut, isNearRepeat, oneEmoji, flowerOnce, paragraphs, FIELD_KEYS, askedUs, continuesQuestion, missingDetails } from "../../lib/understand.mjs";
import { checkOutgoing, dropQuestion, questionAlreadyOpen } from "../../lib/guard.mjs";
import { igApiOn, lookupMetaId, getInstagramHistory, getLatestCustomerText, recoverLatest, findNumberInChat, withoutCurrent, debugInstagramApi, mergeHistory } from "../../lib/igapi.mjs";

// Answers Instagram DMs that ManyChat forwards (see ig-webhook). Same rules as WhatsApp, plus the mobile number is asked
// first (we do not have it yet). Replies go back through ManyChat's API, inside Meta's 24h window after their message.
const HOUR = 3600_000;
const DEBOUNCE_MS = 8000; // messages typed this close together are answered as one
const ok = (b) => { if (b) noteWhy(b); else if (!runTrace().why) noteWhy(`ended at ${callerOf()}`); return new Response(b || "ok", { status: 200 }); }; // L46: the reason is kept for the no-reply log
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ManyChat gives the Instagram profile name, which is often an emoji or a handle. Use it only if it looks like a name.
export const cleanName = (n = "") => {
  if (/\d|_/.test(String(n))) return ""; // "user12345", "riya_2025": a handle, not a name
  const s = String(n).normalize("NFKC").replace(/[^\p{L}\p{M}\s.'-]/gu, " ").replace(/\s+/g, " ").trim();
  return (s.match(/\p{L}/gu) || []).length >= 2 && !/\d/.test(s) ? s.slice(0, 40) : "";
};
// Instagram allows about 1000 characters per message; split on paragraph breaks.
export function chunk(text, max = 900) {
  const out = []; let cur = "";
  for (const p of String(text).split("\n\n")) {
    if (cur && (cur + "\n\n" + p).length > max) { out.push(cur); cur = p; } else cur = cur ? cur + "\n\n" + p : p;
  }
  if (cur) out.push(cur);
  return out;
}

// Every message that can leave runs inside the one-rule gate (lib/readgate.mjs). A lead's message that ends with no reply is written to the Agent Log with the reason (L46).
export default (req) => withChat(async () => {
  try { const res = await runGated(req); await runRescue(); await logNoReply(); return res; }
  catch (e) { await runRescue(); await logNoReply(`error: ${e.message}`); throw e; }
});
const runGated = async (req) => {
  const url = new URL(req.url);
  if (url.searchParams.get("key") !== process.env.WEBHOOK_SECRET) return new Response("forbidden", { status: 403 });
  const rawBody = await req.text().catch(() => "");
  const evt = parseManychatEvent(rawBody);
  if (!evt) { console.error(`ig-in: could not read the request (${rawBody.length} chars)`); return new Response("bad json", { status: 400 }); }
  const sid = String(evt.subscriber_id || "").trim();
  const username = String(evt.ig_username || "").replace(/^@/, "");
  const profileName = cleanName(evt.name);
  const name = nameForChat(profileName, username); // L161: a name we can greet by; from the handle when the profile name is not one
  const who = greetName(name); // first name for greetings, only when the profile name looks like a person
  // "agenttest" is the keyword that routes test messages in ManyChat; it is never part of what a lead means.
  // The text normally comes in the request. If it is missing (the body may carry only the subscriber id), read it from ManyChat.
  let evtText = String(evt.text ?? "");
  const sentLen = evtText.trim().length;
  // ManyChat may not have stored the message yet (a phone number can take a moment), so look a few times before giving up.
  for (let i = 0; i < 3 && !evtText.trim() && sid; i++) { if (i) await sleep(1500); evtText = await getInstagramLastText(sid); }
  // Still nothing (Instagram shows a typed phone number as a card, and ManyChat gives no text for it): read the newest message from Instagram itself.
  let recovered = 0;
  // A typed message with a number in it is followed at once by a text-less "Phone number" card, so what they wrote is read from just before the card.
  let alreadyAnswered = false, recoveredId = "";
  if (!evtText.trim() && igApiOn() && username) { const r = await recoverLatest({ username }); evtText = r.text; recovered = evtText.trim().length; alreadyAnswered = !r.text && r.answered; recoveredId = r.ids?.[0] || ""; }
  console.log(`ig-in: recoveredFromInstagram=${recovered} chars`);
  // L105: ManyChat sent no text, so what we have is only the newest thing she typed. Everything she wrote since our last message is in the real chat: use that when it holds ours and more.
  if (sentLen === 0 && evtText.trim() && igApiOn() && username) { const r = await recoverLatest({ username, withinMs: 15 * 60_000, tries: 1 }); const merged = burstText(evtText, r.text); if (merged !== evtText) console.log("ig-in: read the earlier message(s) of this burst from the real chat"); evtText = merged; }
  console.log(`ig-in: fields=${Object.keys(evt).join(",")} textFromManyChat=${sentLen} chars, afterApiLookup=${String(evtText).trim().length} chars`); // lengths only, never the message itself
  const stripped = String(evtText).replace(/^\s*agenttest\b[\s:,.-]*/i, "").trim();
  const blankText = !String(evtText).trim(); // nothing readable arrived: a photo, or a typed message that did not come through
  const rawText = stripped || (/^\s*agenttest\b/i.test(evtText) ? "Hi" : "") || "[attachment]";
  if (!sid || !testAllows({ mcId: sid })) return ok("ignored");
  // Who is this? Every lead has a permanent key linked to her Instagram id, her handles and every ManyChat id she has had (L102, L103). If this cannot be worked out
  // (not "unknown", but a failure), she is never answered as a stranger: the team is told and the agent stays quiet on this message.
  {
    const { igId } = await getInstagramInfo(sid); // her Instagram id: belongs to the person, so it survives the ManyChat contact being deleted
    const metaId = (await getIg(sid)).leadKey ? "" : await lookupMetaId(username); // an id we have not met yet: ask Meta who she is (our own id for her never changes, even if she renames herself)
    let lead = await identifyLead({ sid, username, igId, metaId });
    if (!lead.ok) { await sleep(1200); lead = await identifyLead({ sid, username, igId, metaId }); }
    if (!lead.ok) {
      console.error(`ig ${sid}: could not check whether this lead is already known (${lead.error})`);
      await logNeedsTeam({ channel: "Instagram", contact: username ? `@${username}` : `ig:${sid}`, name: name || username || sid, reason: "identity-check-failed", lastMsg: `${String(evtText).slice(0, 100)} (the agent could not check whether we already know this lead, so it did not answer)` }).catch(() => {});
      return ok("handed to the team: could not check whether this lead is already known");
    }
    if (lead.from) console.log(`ig ${sid}: a lead we already know under a new ManyChat id; her chat was carried over from ${lead.from}`);
  }
  if (/^\s*agenttest\s+reset\b/i.test(evtText)) { // test helper: start over
    await resetIg(sid);
    exemptFromGate(sid); await sendInstagramText(sid, "Test reset done. Send \"agenttest\" followed by your message to start again.");
    return ok("reset");
  }
  if (/^\s*agenttest\s+igdebug\b/i.test(evtText)) { // test helper: what does Meta's Instagram API say?
    exemptFromGate(sid); await sendInstagramText(sid, await debugInstagramApi(username));
    return ok("igdebug");
  }
  if (blankText && alreadyAnswered) return ok("nothing new from them: our message is the newest"); // e.g. the phone card that came with a message we already answered
  if (recoveredId && !(await allow(`igmid:${sid}:${recoveredId}`, 24 * HOUR))) return ok("that message was already answered"); // the message and its card each start a run
  if (!(await allow(`igevt:${sid}:${rawText.slice(0, 40)}`, recoveredId ? 60_000 : 45_000))) return ok("duplicate"); // ManyChat can fire twice

  // Burst handling: only the last message of a burst answers, to all of them.
  const msgId = await queueMessage(sid, rawText);
  let text = rawText;
  if (msgId) {
    await sleep(DEBOUNCE_MS);
    text = await claimQueue(sid, msgId);
    if (!text) return ok("later message will answer");
  }

  const ownAt = blankText ? Date.now() : ((await addIgHistory(sid, "customer", text)) || Date.now()); // the chat so far, for Claude; ownAt marks which messages are newer than this run
  const label = username ? `@${username}` : `ig:${sid}`;
  noteInbound({ channel: "Instagram", contact: label, text: blankText ? "[shared a reel, post or photo]" : text }); // a reel with no words is still a message that needs an answer (L53)
  let pendingAsk = ""; // the question we were waiting for, repeated after a taught answer
  let vendorChat = false, leadQ = null; // set once the chat is loaded; used to give every real lead a row, even one who asks a question and goes quiet
  const ROW_REASONS = new Set(["lead-question", "money-or-commitment", "pricing-or-availability-question", "call-time-request"]);
  const HANDOVER_REASON_IG = { money: "money-or-commitment", existing_client: "existing-client", complaint: "complaint", unclear: "who-is-this", other: "unclear" };
  // Never say the same thing twice in a row: a repeated message means the agent has not understood, so a person takes over instead.
  let stopping = false;
  // Our reply is written from what the lead had sent when we started. If she has since sent something that already answers the question
  // we are about to ask (Tulsi: her city, while we were noting her number), that question is left out and her newer message gets the next one.
  const dropAnswered = async (msg) => {
    try {
      const queued = [...new Set([...(await queuedTexts(sid)), ...(await newerLeadTexts(sid, ownAt))])]; // newer messages may already be claimed by a run that waits for the lock (Abhishek, L68)
      if (!queued.length) return msg;
      if (hasWaitingQuestion(queued)) { console.log(`ig ${sid}: a newer question from the lead is waiting; our next question is left out of this reply`); await incr("answered_questions_dropped"); return dropQuestion(msg); }
      const cur = await getIg(sid), asked = cur.q?.asked;
      if (!asked || !FIELD_KEYS.includes(asked) || cur.q?.stage !== "asking") return msg;
      const read = await understandChat({ text: queued.join("\n"), name: who, history: await getIgHistory(sid), q: cur.q, asked });
      if (!read?.fields?.[asked]) return msg;
      console.log(`ig ${sid}: a newer message already answers "${asked}"; the question is left out of this reply`);
      await incr("answered_questions_dropped");
      return dropQuestion(msg);
    } catch (e) { console.warn("dropAnswered:", e.message); return msg; }
  };
  const send = async (msg, { repeatOk = false, near = false, nudge = false } = {}) => {
    msg = paragraphs(flowerOnce(oneEmoji(msg), await getIg(sid).catch(() => ({})))); // L185 one flower per turn
    if (!repeatOk && !stopping) {
      const kept = await dropAnswered(msg);
      // A reply that only nudges for the answer ("even an approximate month works", "noted, thank you") is not sent when a newer message already gave that answer: that message's run answers (Anmol, L93).
      if (nudge && kept !== msg) { console.log(`ig ${sid}: a newer message already answers it; the nudge is not sent`); await incr("nudges_skipped"); return; }
      msg = kept;
    }
    if (!stopping) { // the last check: the same types of mistake Swati has already reported (lib/guard.mjs, docs/LESSONS.md)
      const prev0 = await getIg(sid);
      const g = checkOutgoing({ msg, lastIn: text, prev: prev0, repeatOk });
      if (g.action === "skip") { console.log(`ig ${sid}: guard skipped a message (${g.code}): ${g.why}`); await incr("guard_stopped"); return; }
      if (g.action === "handover") {
        stopping = true;
        await incr("guard_stopped");
        console.log(`ig ${sid}: guard stopped a message (${g.code}): ${g.why}; handing over instead`);
        await toHuman("message-blocked", true);
        return;
      }
      msg = g.msg;
    }
    if (!repeatOk && !stopping) {
      const prev = await getIg(sid);
      // A vendor, or a reply that only rephrases what we just said: skip it quietly, no hand-over message on top.
      if ((vendorChat || near) && (isRepeatOut(prev.lastOutText, prev.lastOut, msg) || isNearRepeat(prev.lastOutText, prev.lastOut, msg))) { console.log(`ig ${sid}: skipped a reply that repeats our last message`); await incr("repeats_stopped"); return; }
      if (isRepeatOut(prev.lastOutText, prev.lastOut, msg)) {
        stopping = true;
        await incr("repeats_stopped");
        console.log(`ig ${sid}: would repeat our last message; handing over instead`);
        await toHuman("repeating-itself", true);
        return;
      }
    }
    // Their name once, not in every reply (Himakshi, L160): within 12 hours of the last time, it is left out of the sentence.
    { const nm = nameOnce(msg, who, (await getIg(sid)).nameUsedAt || 0); msg = nm.text; if (nm.used) await saveIg(sid, { nameUsedAt: Date.now() }); }
    if (!repeatOk && !(await claimOnce(sendKey(sid, msg)))) { console.log(`ig ${sid}: the same message is already going out from another run; not sent twice`); await incr("duplicates_stopped"); return; } // L147
    // The price and services block goes as the planning options image plus one line (L159); our links go without a preview card.
    msg = quietLinks(await withPriceImage(msg, { sendImage: async () => { await sendInstagramPriceImage({ sid, username }); await addIgHistory(sid, "us", PRICE_IMAGE_NOTE); }, sendText: async (t) => { t = igNoLinks(quietLinks(t), text); await addIgHistory(sid, "us", t); for (const part of chunk(t)) { await sendInstagramText(sid, part, { username }); await sleep(400); } }, log: (m) => console.log(`ig ${sid}: ${m}`) }));
    msg = igNoLinks(msg, text); // L167: no web address on Instagram unless they asked for a link (Instagram always shows a preview card)
    await logExchange({ channel: "Instagram", contact: label, lead: text, agent: msg });
    await addIgHistory(sid, "us", msg);
    for (const part of chunk(msg)) { await sendInstagramText(sid, part, { username }); await sleep(400); }
    await saveIg(sid, { lastOut: Date.now(), lastOutText: String(msg).slice(0, 600) });
  };
  // The recent chat, as Instagram holds it (it includes what the team typed by hand); our own record when Instagram cannot be read.
  const chatHistory = async (current) => {
    let real = null;
    let rawNow = null;
    if (igApiOn() && username) { const r = await getInstagramHistory({ username }); rawNow = r; real = r && r.length ? withoutCurrent(r, current) : null; }
    if (rawNow && rawNow.length) await saveIg(sid, { readNewest: readKey(rawNow) });
    const own = await getIgHistory(sid, { skipNewest: current });
    const h = mergeHistory(real, own);
    console.log(`ig-read: chat given to Claude = ${h.length} messages (Instagram ${real ? real.length : 0}, our record ${own.length})`); // counts only, never the text
    return h;
  };
  const toHuman = async (reason, ack = true, hold = "") => {
    noteWhy(`handed to the team: ${reason}`);
    if (reason === "lead-question") { // an answer you have already taught the agent is used before anyone is bothered
      const taught = await answerFromPlaybook(text);
      if (taught) { await send(pendingAsk ? `${taught}\n\n${pendingAsk}` : taught); await incr("playbook_answers"); return; }
      // A simple question the facts answer ("Do you host events across North India?") is answered by Claude from the real chat, and the question we were waiting for is asked again: the chat is not handed over (Kishancha, L57).
      const pendQ = pendingAsk || (leadQ?.stage === "call" ? "Would you prefer a Google Meet video call or a phone call?" : "");
      if (leadQ && ["asking", "call"].includes(leadQ.stage) && !vendorChat && pendQ) {
        const fa = await draftFlowAnswer({ text, name: who, history: await chatHistory(text), fields: leadQ.fields, pending: pendQ });
        if (fa) { await send(`${fa}\n\n${pendQ}`); await incr("flow_answers"); noteWhy("answered a simple question in the flow"); return; }
      }
      await recordQuestion({ channel: "Instagram", text });
    }
    await saveIg(sid, { esc: true, escAt: Date.now(), escReason: reason });
    if (ack && (await allow(`igack:${sid}`, 6 * HOUR))) await send(hold || (await draftHold({ text, name: who, history: await chatHistory(text) })) || ESCALATION_ACK);
    await incr("ig_escalations");
    console.log(`ESCALATE ig ${sid} (${reason}): ${text.slice(0, 120)}`);
    await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason, lastMsg: text, reply: ack ? "(holding reply sent)" : "" });
    if (ROW_REASONS.has(reason) && !vendorChat) await upsertInstagramLead(sid, name || label, leadQ || { fields: {}, stage: "new" }, { notes: `Asked: ${text.slice(0, 120)}`, lastMsg: text.slice(0, 200) });
  };
  // The team is told and the chat stays OPEN (L148, Achal): "carrying on in the chat" and "we will message you on WhatsApp" are not the
  // end of the chat. Their next message is still read and answered; the lead's row carries the note that starts the WhatsApp chat.
  const softTeam = async (reason, q2) => {
    noteWhy(`the team was told (${reason}); the chat stays open`);
    await incr("soft_handovers");
    console.log(`TEAM-TOLD ig ${sid} (${reason}): ${text.slice(0, 120)}`);
    await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason, lastMsg: text, reply: "(answered; the agent stays on the chat)" });
    if (q2 && !vendorChat) await upsertInstagramLead(sid, name || label, q2, { notes: q2.notes, lastMsg: text.slice(0, 200) });
  };

  // Once a call is booked and we hold their number: a WhatsApp with what they told us, the call time and one page to read.
  // Needs the approved template named in CALL_TEMPLATE_NAME; without it nothing is sent. Sent once per lead. Never throws.
  const confirmOnWhatsApp = async (q) => {
    try {
      const tpl = process.env.CALL_TEMPLATE_NAME;
      const num = String(q?.fields?.number || "");
      const waId = /pending|not shared/i.test(num) ? "" : num.replace(/\D/g, "");
      if (!tpl || !q?.callBooked || q.waConfirmSent || waId.length < 8 || waId.length > 15) return q;
      // The one rule: their WhatsApp chat is read and Claude sees it with the planned confirmation before it goes.
      // No WhatsApp chat yet (she booked on Instagram and never wrote there): the Instagram chat is the real chat that is read and given to Claude (L114).
      const wa = await getRecentMessages(waId, 20).catch(() => null);
      const history = confirmHistory({ wa, ig: Array.isArray(wa) && wa.length ? null : await chatHistory("") });
      const vw = await contextCheck({ channel: "WhatsApp", to: waId, history, planned: `Approved call-confirmation template for the call on ${q.callBooked.label} with their details`, purpose: "the Instagram lead booked a call and gave their number; the confirmation goes to their WhatsApp (if they have no WhatsApp chat with us yet, the chat shown is their Instagram chat, where they booked)" });
      if (!vw.send) { console.log(`ig ${sid}: WhatsApp call confirmation not sent (${vw.why})`); await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "call-confirmation-failed", lastMsg: `Not sent: ${vw.why}` }).catch(() => {}); return q; }
      // L144 (Apurva): three identical confirmations went out in one minute, from runs that each read the record before any of them wrote to it.
      if (!(await allow(`waconfirm:${waId}`, 24 * HOUR))) { console.log(`ig ${sid}: the WhatsApp call confirmation has already gone out`); return { ...q, waConfirmSent: true }; }
      await sendTemplateMessage(waId, tpl, callBookedParams(name, q.fields, q.callBooked.label, readingFor(q.fields)), "call-confirmation");
      await incr("call_confirmations_sent");
      if (q.callBooked.eventId) await touchCall(q.callBooked.eventId, { confirmedAt: Date.now() });
      // L144 (Apurva): and WhatsApp is told who she is. Without this her WhatsApp chat starts as a stranger's and asks her
      // date, guests and requirement again, and offers her a second call for one she has already booked.
      await saveContact(waId, { name: name || undefined, q: { ...q, waConfirmSent: true } }).catch(() => {});
      await logExchange({ channel: "Instagram", contact: label, lead: "(call booked)", agent: `WhatsApp confirmation sent to +${waId}` });
      return { ...q, waConfirmSent: true };
    } catch (e) {
      console.error("call confirmation on WhatsApp failed:", e.message);
      await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "call-confirmation-failed", lastMsg: text }).catch(() => {});
      return q;
    }
  };

  const consultDeps = { channel: "instagram", who, readIntent: async (a) => readSlotIntent({ ...a, history: await chatHistory(text) }), readReply: async (a) => readSlotReply({ ...a, history: await chatHistory(text) }), offer: (req, tz) => offerSlots(req, Date.now(), tz), move: (a) => moveConsult(a), addGuest: (a) => addGuest({ ...a, name: name || label }), stillFree: (a) => slotStillFree({ ...a, name: name || label }), book: (a) => bookConsult({ ...a, name: name || label, source: "Instagram", details: detailsText(a.fields) }) };
  // Remember a booked (or moved) call so the lead is reminded on WhatsApp. Needs their number; without one there is nobody to remind.
  const keepCall = async (q, booked, id) => {
    try { await recordCall(callRecord({ id: id || `ig-${sid}-${booked.start}`, start: booked.start, label: booked.label, name, number: q.fields?.number, channel: "Instagram", pref: q.callPref, meetLink: q.callBooked?.meetLink })); } catch (e) { console.warn("keepCall:", e.message); }
  };

  // The number is "Shared in this chat" when Instagram showed it as a phone card we could not read. The real chat still holds it: read it
  // from there and put it in the lead's details. If the chat was read and holds no number, it was not actually shared: the number is
  // marked "Pending", so the one gentle ask towards the end of the chat applies. If the chat could not be read, nothing is assumed.
  // Only ever replaces that placeholder (or "Pending" from a card), never a number someone gave properly.
  const PLACEHOLDER = "Shared in this chat";
  const fillNumberFromChat = async (tries = 4, waitMs = 8000) => {
    if (!igApiOn() || !username) return false;
    let readable = false;
    for (let i = 0; i < tries; i++) {
      if (i) await sleep(waitMs);
      const num = await findNumberInChat({ username });
      if (num === null) continue; // could not read the chat this time
      readable = true;
      if (!num) continue; // read, no number yet (it can take a moment to appear)
      const cur = await getIg(sid);
      if (!cur.q?.numCard || ![PLACEHOLDER, "Pending"].includes(cur.q.fields?.number)) return false;
      const q2 = { ...cur.q, numCard: false, fields: { ...cur.q.fields, number: num } };
      await saveIg(sid, { q: q2 });
      await upsertInstagramLead(sid, name || label, q2, { notes: q2.notes, lastMsg: "(number read from the Instagram chat)" });
      await incr("ig_numbers_recovered");
      console.log("ig-number: read from the Instagram chat");
      return true;
    }
    if (readable) { // the chat holds no number: it was not shared after all, so it is asked for once, towards the end
      const cur = await getIg(sid);
      if (cur.q?.numCard && cur.q.fields?.number === PLACEHOLDER) {
        await saveIg(sid, { q: { ...cur.q, fields: { ...cur.q.fields, number: "Pending" } } });
        await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "unreadable-message", lastMsg: "(a phone card was sent, but no number is in the chat: it will be asked for again towards the end)" });
      }
      console.log("ig-number: no number in the chat");
    } else console.log("ig-number: chat could not be read");
    return false;
  };

  // A CV or a job enquiry: a fixed thank-you, no vendor link, the team is told, and the chat is left alone afterwards.
  const jobSeekerNow = async (who0) => {
    await saveIg(sid, { kind: "vendor", jobSeeker: true, greeted: true });
    if (await allow(`igreply:${sid}:job`, 24 * HOUR)) { await send(jobReply({ name: who0 || who })); await incr("job_enquiries"); }
    await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "job-enquiry", lastMsg: text, reply: "(thank-you sent, no link)" });
  };
  // A job enquiry writes again. The chat is not closed for good (Vanshita, L53): Claude reads the message; if it is really about an event, the chat becomes
  // a client chat again. Otherwise one short thank-you and a row for the team. Returns true when the chat carries on as a client chat.
  const jobFollowUp = async (history) => {
    const act = operatorOn() ? await routeMessage({ channel: "Instagram", profileName: name || username, text, history, state: { kind: "vendor", jobSeeker: true, greeted: true } }) : null;
    if (act && (act.kind === "client" || act.kind === "price")) { await saveIg(sid, { jobSeeker: false, kind: "" }); noteWhy("job seeker wrote about an event: read as a client again"); return true; }
    if (await allow(`igreply:${sid}:jobfollow`, 24 * HOUR)) { await send(jobFollowReply({ name: who })); await incr("job_followups"); }
    if (await allow(`igjobteam:${sid}`, 6 * HOUR)) await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "job-seeker-wrote-again", lastMsg: text, reply: "(short thank-you sent)" });
    return false;
  };
  const lock = await acquireLock(`ig:${sid}`); // one message at a time per chat; a quick follow-up waits for the one before it
  try {
    // The same message handled a moment ago by the run we just waited for (ManyChat fires twice, a little more than 15 seconds apart): already answered, so
    // it must not be read again as a NEW message, which is how "I didn't get you" became a second "Thank you, we have noted this" (Zainab, L37).
    const before = await getIg(sid), sameKey = String(text).trim().slice(0, 120);
    // Not only when this run had to wait for the one before: the second firing can come after the first has finished (Rishav, Ananya, Pallavi, L66).
    if (before.lastInKey === sameKey && Date.now() - (before.lastIn || 0) < DUP_WINDOW_MS && (before.lastOut || 0) > (before.lastIn || 0)) {
      const real = igApiOn() && username ? await getInstagramHistory({ username }) : null;
      if (isRepeatRun({ before, text, real })) {
        console.log(`ig ${sid}: the same message was answered ${Math.round((Date.now() - (before.lastIn || 0)) / 1000)}s ago (lock waited=${Boolean(lock.waited)}); not answering it twice`);
        return ok("answered by the run before");
      }
      console.log(`ig ${sid}: the same words again ${Math.round((Date.now() - (before.lastIn || 0)) / 1000)}s after the last run, but a new message from them follows our reply: read as new`);
    }
    // Our reply already follows this message in Instagram's own chat, and the run before had read it: it was answered with the others (L81).
    if (before.readNewest && (before.lastOut || 0) && Date.now() - before.lastOut < 180_000 && igApiOn() && username) {
      const raw = await getInstagramHistory({ username });
      if (answeredByChat({ history: raw, text, readNewest: before.readNewest })) { console.log(`ig ${sid}: our reply already follows this message and the run before had read it; not answering it again`); return ok("answered with the message before"); }
    }
    let c = await saveIg(sid, { lastIn: Date.now(), lastInKey: sameKey, name: name || undefined, username: username || undefined });
    // L165: their answer to the budget question asked at booking is recorded first; it changes nothing in what is said.
    { const nb = noteBudget(c.q, text); if (nb.changed) { c = await saveIg(sid, { q: nb.q }); await upsertInstagramLead(sid, name, nb.q, { notes: nb.note }); await budgetOnCalendar(nb.q); console.log(`budget ig ${sid}: ${nb.q.budget?.heat || "not decided"}`); } }
    // READ FIRST, before any rule answers anything: the chat (Instagram's own when it can be read, else our record) is handed to Claude with what we saved
    // and the last question. Nothing can be sent to this person otherwise (lib/readgate.mjs).
    const chat0 = await chatHistory(text);
    noteRead(sid, Array.isArray(chat0) ? chat0.length : undefined);
    const read0 = await understandChat({ text, name: who, history: chat0, q: c.q, asked: c.q?.asked }); // Claude's reading decides what she is asking, spelling and all (L70)
    if (c.q?.numCard && [PLACEHOLDER, "Pending"].includes(c.q.fields?.number) && (await fillNumberFromChat(1))) c = await getIg(sid); // still unread from an earlier turn: check the chat once more
    pendingAsk = c.q?.stage === "asking" ? pendingQuestion(c.q) : "";
    leadQ = c.q || null;
    // A brand-new lead's first message must never end with nothing sent: if the run below ends without a reply and without a deliberate reason, the welcome goes (L54).
    if (!c.lastOut && !c.greeted && !c.q && !c.esc && !c.dnc && !c.kind && !c.jobSeeker && !c.humanSpoke) {
      setRescue(async (why) => {
        if (!(await allow(`igreply:${sid}:open`, 6 * HOUR))) return;
        await saveIg(sid, { greeted: true });
        const msg = greetingText(who);
        await sendInstagramText(sid, msg, { username });
        await addIgHistory(sid, "us", msg);
        await saveIg(sid, { lastOut: Date.now(), lastOutText: msg.slice(0, 600) });
        await logExchange({ channel: "Instagram", contact: label, lead: text, agent: msg });
        await incr("first_message_rescues");
        await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "first-message-unanswered", lastMsg: `${text.slice(0, 100)} (${why})`, reply: "(welcome sent)" });
      });
    }
    const d = decide(text, { name });

    if (isOptOut(text)) {
      await saveIg(sid, { dnc: true });
      await send("Understood, we won't message you again. Thank you for your time.");
      return ok();
    }
    if (c.dnc) return ok();
    if (maybeOptOut(text)) await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "possible-opt-out", lastMsg: text }); // the words of a stop inside a longer message: read like any message, the team is told
    if (c.jobSeeker) { if (!(await jobFollowUp(chat0))) return ok("job seeker: thanked again, the team reads it"); c = await getIg(sid); }
    if (d.intent === "job_seeker") { await jobSeekerNow(); return ok(); }

      // Photos, reels and links. Shared on their own they are references ("we want something like this"): say thank you and carry on.
    // Several in a row (a portfolio) pause the chat for a person. A file sent together with a message is just noted.
    const lines = text.split("\n");
    const mediaCount = lines.filter((l) => isMediaOnly(l)).length;
    const message = lines.filter((l) => !isMediaOnly(l)).join("\n").trim();
    if (mediaCount) {
      let times = c.mediaTimes || [], burst = false;
      for (let i = 0; i < mediaCount; i++) ({ times, burst } = recordMedia(times));
      c = await saveIg(sid, { mediaTimes: times, refShared: true });
      if (burst && !c.esc) {
        await saveIg(sid, { esc: true, ...(c.q ? { q: { ...c.q, stage: "paused" } } : {}) });
        await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "media-received", lastMsg: "[sent several files or links]" });
        return ok("media burst");
      }
    }
    // Paused only because the agent handed over softly, and WE then asked for their number: the number is the answer to our question. Keep it and offer times.
    if (c.esc && c.q && calendarEnabled() && !mediaCount) {
      const p1 = extractPhone(text), e1 = extractEmail(text);
      if (resumeOnNumber(c, { shared: p1.status === "ok" || Boolean(e1) })) {
        const held = holdContact(c.q, { number: p1.status === "ok" ? `+${p1.number}` : "", email: e1 });
        try {
          const ft = await fastTrack({ ...held, stage: "call" }, { name: name || label, svc: "", deps: consultDeps });
          if (ft) {
            const nq = { ...ft.q, confirmed: true, notes: [ft.q.notes, "Shared their number after our check-in; call times offered"].filter(Boolean).join(" / ").slice(0, 400) };
            await saveIg(sid, { esc: false, q: nq });
            await upsertInstagramLead(sid, name || label, nq, { notes: nq.notes, lastMsg: text.slice(0, 200) });
            await send(ft.reply);
            await incr("calls_requested");
            console.log(`ig ${sid}: number shared after our check-in while paused: times offered`);
            return ok();
          }
        } catch (e) { console.error("offering times after the number failed:", e.message); }
        await saveIg(sid, { q: held }); // could not offer times: the number is kept and the chat stays with the team (below)
      }
    }
    // Our own hand-over (a call question we could not read) is not the end of the chat: their answer to the call question that was still open resumes it (L52).
    if (c.esc && c.q?.stage === "call" && calendarEnabled() && !mediaCount && resumeOnCallAnswer(c, text, chat0)) {
      c = await saveIg(sid, { esc: false });
      console.log(`ig ${sid}: answered the open call question after our hand-over; the chat resumes`);
    }
    // Paused by our own soft hand-over after "extra details" (the old behaviour): their next message resumes the chat and the call is offered (Sonal, L60).
    if (c.esc && c.q?.stage === "confirm" && !mediaCount && resumeAfterAddition(c, chat0)) {
      c = await saveIg(sid, { esc: false });
      console.log(`ig ${sid}: wrote again after a soft hand-over on the summary and nobody replied; the chat resumes`);
    }
    // A reel, post or photo sent into a chat that is with the team is never lost: the team gets a row (L53).
    if (mediaCount && !message && (c.esc || c.q?.stage === "paused") && c.kind !== "vendor" && (await allow(`igmediateam:${sid}`, HOUR))) await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "lead-shared-media", lastMsg: "[shared a reel, post or photo]" });
    if (c.esc || c.q?.stage === "paused" || (c.kind === "vendor" && mediaCount && !message)) {
      // Quiet after a hand-over, but a number or email they send is still kept for the team.
      const p0 = extractPhone(text), e0 = extractEmail(text);
      if (c.q && c.kind !== "vendor" && (p0.status === "ok" || e0)) await saveIg(sid, { q: holdContact(c.q, { number: p0.status === "ok" ? `+${p0.number}` : "", email: e0 }) });
      return ok("with team");
    } // after a hand-over the agent stays quiet (and a vendor's portfolio files need no reply)
    if (mediaCount && !message && blankText && c.q?.stage === "asking" && c.q.asked === "number" && !c.q.fields?.number) {
      // They were asked for their number and Instagram sent it as a phone card with no readable text: do not ask again, carry on.
      const r = numberInChat(c.q, who);
      await saveIg(sid, { q: r.q });
      await upsertInstagramLead(sid, name || label, r.q, { notes: r.q.notes, lastMsg: "(number sent as an Instagram phone card)" });
      await send(r.reply);
      await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "unreadable-message", lastMsg: "(probably their number, sent as a phone card: please read it in the Instagram chat)" });
      await incr("ig_number_cards");
      await fillNumberFromChat(); // the lead is already answered; now read the real number from the Instagram chat and fill it in
      return ok("number card");
    }
    if (mediaCount && !message) {
      if (!c.q) { if (await allow(`igreply:${sid}:open`, 6 * HOUR)) { await saveIg(sid, { greeted: true }); await send(refOpen(who)); } }
      else if (["new", "asking", "confirm", "call", "slots", "email", "done"].includes(c.q.stage) && (await allow(`igmediaack:${sid}`, blankText ? 90_000 : 10 * 60_000))) {
        const again = c.q.stage === "asking" ? pendingQuestion(c.q) : "";
        const thanks = blankText ? REF_UNSURE : REF_THANKS; // blank text: it may have been their answer, so ask again instead of just thanking
        await send(again ? `${thanks}\n\n${again}` : thanks);
      }
      if (blankText && c.q && (await allow(`igblankteam:${sid}`, HOUR))) await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "unreadable-message", lastMsg: "(a message with no readable text)" });
      return ok("media reference");
    }
    if (mediaCount) text = message; // answer the words; the file is noted below

    const inFlow = ["asking", "confirm", "call", "slots", "email"].includes(c.q?.stage);
    const isVendor = c.kind === "vendor";
    vendorChat = isVendor;
    const canQualify = !isVendor && c.q?.stage !== "done";
    const priceQ = isPriceQuestion(text);
    const totalKind = budgetQuestionKind(text); // "what is the total / starting budget?", "can you do it in 30 lakh?": Claude answers from the budget facts (L40)
    const inclQ = isInclusionsQuestion(text) || read0?.asksInclusions === true; // "what does 3 lakh include?": the published inclusions answer (lib/facts.mjs), not a hand-over
    const packageQ = !inclQ && !hardMoney(text) && !budgetQuestionKind(text) && budgetLakhs(text) === null && packageAsked(text, read0); // "send the package details": ask which package they mean, never guess (Hansika, L74)
    const guides = guidesFor(text).filter((g) => !(inclQ && g.url.endsWith("/wedding-services"))); // a page on the website answers this in detail: share the link
    const moneyish = (hardMoney(text) && !guides.length) || (!inFlow && /\b(available|availability|book|booking)\b/i.test(text));
    // Sign-up link on words alone only for an unmistakable offer of services (see the WhatsApp handler, L34).
    const vendorByWords = d.intent === "vendor_signup" && !operatorOn(); // never on words alone while the front desk is on: Claude reads the message and the chat and decides (L117)
    const firstTouch = canQualify && !inFlow && !c.q && !CLIENT.test(text) && !vendorByWords;

    // A vendor who already has the link writes again: read it in context and answer. Never ignore them.
    if (isVendor) {
      const remind = async () => { if (await allow(`igreply:${sid}:vendor_reminder`, 3 * HOUR)) { await send(vendorReminder()); await incr("ig_vendor_reminders"); } };
      if (d.intent === "vendor_signup" && !operatorOn()) { await remind(); return ok(); } // the same pitch again: point them to the link above (Claude reads it when the front desk is on, L117)
      let vh = null;
      if (operatorOn() && igApiOn()) { const real = await getInstagramHistory({ username }); vh = real && real.length ? withoutCurrent(real, text) : null; }
      if (!vh) vh = await getIgHistory(sid, { skipNewest: text });
      const act = operatorOn() ? await routeMessage({ channel: "Instagram", profileName: name || username, text, history: vh, state: { kind: "vendor", greeted: true } }) : null;
      if (act?.kind === "reply") { if (await allow(`igreply:${sid}:vendor_op`, 3 * HOUR)) { await send(act.text, { near: true }); await incr("operator_replies"); } }
      else if (act?.kind === "client" && !c.jobSeeker) { await saveIg(sid, { kind: "", greeted: true }); await toHuman("vendor-flag-wrong", false); } // we sent the link and Claude reads a client: the flag is cleared and a person apologises (L117)
      else if (act?.kind === "handover") await toHuman(HANDOVER_REASON_IG[act.reason] || "unclear", true, act.hold);
      else if (act?.kind === "quiet") console.log(`operator stayed quiet for ig vendor ${sid}: ${act.why}`);
      else await remind();
      return ok();
    }

    if (moneyWordsFirst({ moneyish, firstTouch, stage: c.q?.stage })) { await toHuman("money-or-commitment"); return ok(); } // L166: Claude reads it first wherever Claude decides
    if (CLIENT.test(text)) { await toHuman("existing-client"); return ok(); }

    if (vendorByWords && (!inFlow || d.strong)) {
      await saveIg(sid, { kind: "vendor", ...(c.q ? { q: { ...c.q, stage: "done" } } : {}) });
      if (await allow(`igreply:${sid}:vendor`, 6 * HOUR)) { await send(d.text); await incr("ig_vendor_links_sent"); }
      else if (await allow(`igreply:${sid}:vendor_reminder`, 3 * HOUR)) { await send(vendorReminder()); await incr("ig_vendor_reminders"); } // sent twice in a row: answer, do not ignore
      return ok();
    }

    // The chat is finished (call booked, declined, ...). Whatever they send now is answered in context by Claude, like a person would.
    if (!isVendor && c.q?.stage === "done") {
      { // CLAUDE DECIDES FIRST here too (L147)
        const g = await leadGate({ channel: "Instagram", name: who, text, q: c.q, offer: await getOffer(), history: [...(await chatHistory(text)), { from: "customer", text }] });
        console.log(`decide: ig ${sid} [done] ${g.kind}${g.chose ? ` (${g.chose})` : ""}${g.why ? ` [${g.why}]` : ""}: ${g.read || ""}${g.notes?.length ? ` | refused: ${g.notes.join("; ")}` : ""}`);
        await incr(`decide_${g.kind}`);
        if (g.kind === "quiet") return ok();
        if (g.kind === "team") { if (g.q) await saveIg(sid, { q: g.q }); await (g.soft ? softTeam(g.reason, g.q) : toHuman(g.reason, false)); return ok(); }
        if (g.kind === "send") { await saveIg(sid, { q: g.q }); await send(g.text); if (g.team) await (g.soft ? softTeam(g.reason, g.q) : toHuman(g.reason, false)); return ok(); }
        if (g.pre) await send(g.pre);
      }
      if (inclQ && (await allow(`igguide:${sid}:inclusions`, 6 * HOUR))) { await send(inclusionsAnswer(text)); await incr("inclusions_answered"); return ok(); } // what is included: the website's own answer
      if (packageQ && (await allow(`igpkg:${sid}`, 6 * HOUR))) { await send(packageReply(c.q)); await incr("package_clarified"); return ok(); } // which package do they mean (L74)
      if (c.q.callBooked?.eventId && calendarEnabled()) {
        const ch = await readCallChange({ text, history: await chatHistory(text), call: c.q.callBooked }); // Claude reads move / cancel; the word lists only run when it could not (L129)
        if (ch ? ch.change === "cancel" : wantsCancel(text)) { await toHuman("call-cancel-request"); return ok(); }
        if (ch ? ch.change === "move" : wantsReschedule(text)) {
          const rs = await startReschedule(c.q, text, consultDeps);
          if (rs) { await saveIg(sid, { q: rs.q }); await send(rs.reply); return ok(); }
        }
      }
      const ph = extractPhone(text), em = extractEmail(text);
      const shared = { number: ph.status === "ok" ? `+${ph.number}` : "", email: em };
      // Their email or number arrives after the call was booked: it goes on the SAME calendar event (never a second one).
      const late = calendarEnabled() ? await addLateContact(c.q, shared, consultDeps) : { q: c.q };
      const out = await draftAfter({ text, name: who, context: doneContext(late.q), shared, greeted: true, history: await getIgHistory(sid, { skipNewest: text }).catch(() => []) });
      if (out?.quiet) { console.log(`ig ${sid}: nothing to answer (an acknowledgment), stayed quiet`); await incr("acks_quiet"); return ok(); } // L140
      if (!out || out.handover !== "none") { if (late.q !== c.q) await saveIg(sid, { q: late.q }); await toHuman(out?.handover === "change" ? "call-time-request" : "lead-question"); return ok(); }
      const nq = applyAfter(late.q, text, { ...shared, fields: out.fields });
      await saveIg(sid, { q: nq });
      await upsertInstagramLead(sid, name || label, nq, { notes: nq.notes, lastMsg: text.slice(0, 200) });
      if (await allow(`igdoneack:${sid}`, 60_000)) await send(out.reply, { near: true }); // L140: one reply per minute here, never a rewording of our last message
      if (out.news) await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "lead-added-details", lastMsg: text });
      if (shared.number || shared.email) { const sent = await confirmOnWhatsApp(nq); if (sent.waConfirmSent) await saveIg(sid, { q: sent }); } // their number arrived after the booking
      return ok();
    }
    if (!canQualify && !inFlow) return ok("not a client chat");

    // A bare "Hi": ask how we can help before the questions (could be anyone).
    if (firstTouch && GREETING.test(text)) {
      if (await allow(`igreply:${sid}:open`, 6 * HOUR)) {
        await saveIg(sid, { greeted: true });
        await send(greetingText(who));
        await incr("ig_open_greetings");
      }
      return ok();
    }
    let openHeld = false; // L137: the front desk could not tell what they want: the brain reads the whole message first, the fixed welcome only if it cannot
    if (firstTouch) {
      // The operator (Claude) reads the message and decides; if it cannot, the older sorter decides.
      const vendorWelcomeNow = async (v) => {
        await saveIg(sid, { kind: "vendor" });
        if (await allow(`igreply:${sid}:vendor_signup`, 6 * HOUR)) { await send(vendorWelcome({ name: v.name || who, business: v.business })); await incr("vendor_links_sent"); }
        await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "looks-like-vendor", lastMsg: text });
      };
      // A business that wants to hire or rent from us (an event manager needing furniture): one reply, then the team. No client questions or call times (Vaibhav, L108).
      const businessNow = async (b) => {
        await saveIg(sid, { kind: "business", greeted: true, esc: true, escAt: Date.now(), escReason: "business-enquiry" });
        if (await allow(`igreply:${sid}:business`, 24 * HOUR)) { await send(businessReply({ name: b.name || who, ask: b.ask })); await incr("business_enquiries"); }
        await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "business-enquiry", lastMsg: text, reply: "(asked for the event details, gave the number to call; the agent stays out)" });
      };
      const HANDOVER_REASON = HANDOVER_REASON_IG;
      // The real chat from Instagram when it can be read (it includes what the team typed by hand); otherwise our own rolling record.
      let real = null;
      if (operatorOn() && igApiOn()) {
        const r = await getInstagramHistory({ username });
        real = r && r.length ? withoutCurrent(r, text) : null;
        console.log(`ig-history: usernameKnown=${Boolean(username)} fromInstagram=${r ? r.length : "none"}`);
      }
      const history = mergeHistory(real, await getIgHistory(sid, { skipNewest: text }));
      const act = operatorOn() ? await routeMessage({ channel: "Instagram", profileName: name || username, text, history, state: { greeted: c.greeted } }) : null;
      if (act?.kind === "vendor") { await vendorWelcomeNow(act); return ok(); }
      if (act?.kind === "business") { await businessNow(act); return ok(); }
      if (act?.kind === "job") { await jobSeekerNow(act.name); return ok(); }
      if (act?.kind === "intro") { // someone new at a business we probably already work with: a thank-you, no link, and the team updates the vendor record
        await saveIg(sid, { kind: "vendor", greeted: true });
        if (await allow(`igreply:${sid}:intro`, 6 * HOUR)) { await send(introReply({ name: act.name || who, business: act.business })); await incr("vendor_intros"); }
        await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "vendor-contact-change", lastMsg: text, reply: "(thank-you sent, no link)" });
        return ok();
      }
      if (act?.kind === "open") { // we cannot tell what they want yet: the fixed welcome asks, and their answer decides what happens next
        // L106: but a new lead who gave her number and asked to connect on WhatsApp has told us what she wants: keep the number and answer that, do not ask again how we can help.
        const given = extractPhone(text);
        if (given.status === "ok" && prefersText(text)) {
          const nq = { ...newState({ number: `+${given.number}` }, "Instagram", "instagram"), greeted: true, notes: "Asked to connect on WhatsApp" };
          await saveIg(sid, { greeted: true, q: nq });
          await upsertInstagramLead(sid, name || label, nq, { notes: nq.notes, lastMsg: text.slice(0, 200) });
          if (await allow(`igreply:${sid}:open`, 6 * HOUR)) { await send(whatsappAskText(who)); await incr("ig_whatsapp_asks"); }
          return ok();
        }
        if (brainMode("instagram") === "on" && !guides.length) { openHeld = true; } // L137 (Janvi): "Please share the property details" got the fixed welcome without Claude reading it
        else {
          await saveIg(sid, { greeted: true });
          if (await allow(`igreply:${sid}:open`, 6 * HOUR)) { await send(greetingText(who)); await incr("ig_open_greetings"); }
          else await toHuman("who-is-this", false); // still unclear after we asked: a person should look
          return ok();
        }
      }
      if (act?.kind === "reply") { await saveIg(sid, { greeted: true }); if (await allow(`igreply:${sid}:operator`, 20_000)) { await send(act.text, { near: true }); await incr("operator_replies"); } return ok(); }
      if (act?.kind === "handover") { await toHuman(HANDOVER_REASON[act.reason] || "unclear", true, act.hold); return ok(); }
      if (act?.kind === "quiet") { console.log(`operator stayed quiet for ig ${sid}: ${act.why}`); return ok(`operator stayed quiet: ${String(act.why || "").slice(0, 80)}`); }
      if (!act) {
        const found = await classifySenderDetail({ text, name });
        if (found.who === "vendor") { await vendorWelcomeNow(found); return ok(); }
        if (found.who !== "client") { await toHuman("who-is-this"); return ok(); }
      }
      // act.kind "client" or "price" falls through to the question flow, which answers prices itself
    }

    let q = c.q || newState({}, "Instagram", "instagram");
    if (c.greeted && !q.greeted) q = { ...q, greeted: true };
    if (c.refShared && !q.refNoted) q = { ...q, refNoted: true, notes: [q.notes, REF_NOTE].filter(Boolean).join(" / ") };
    // CLAUDE DECIDES FIRST (L147, Aadya): the same gate as on WhatsApp, for the details, the summary and the call step.
    let gateWhen = ""; // L170: the day and time they asked for, as Claude read it
    let gateAnswer = "", gateSent = false; // a fixed answer Claude chose while details are collected or confirmed: it goes out with the next question (L148)
    // L152 (Priyanka): a lead's first question (after our greeting, before any detail) also reaches Claude. The front desk above has
    // already sent vendors, businesses and plain greetings their own way; only a lead gets here.
    if (["new", "asking", "confirm", "call", "slots"].includes(q.stage)) {
      const g = await leadGate({ channel: "Instagram", name: who, text, q, offer: await getOffer(), history: [...(await chatHistory(text)), { from: "customer", text }] });
      console.log(`decide: ig ${sid} [${q.stage}] ${g.kind}${g.chose ? ` (${g.chose})` : ""}${g.why ? ` [${g.why}]` : ""}: ${g.read || ""}${g.notes?.length ? ` | refused: ${g.notes.join("; ")}` : ""}`);
      await incr(`decide_${g.kind}`);
      if (g.kind === "quiet") return ok();
      if (g.kind === "team") { if (g.q) await saveIg(sid, { q: g.q }); await (g.soft ? softTeam(g.reason, g.q) : toHuman(g.reason, false)); return ok(); }
      if (g.kind === "send") { await saveIg(sid, { q: g.q }); await send(g.text); if (g.team) await (g.soft ? softTeam(g.reason, g.q) : toHuman(g.reason, false)); return ok(); }
      for (const k of g.undecided || []) if (!q.fields[k]) q = { ...q, fields: { ...q.fields, [k]: UNDECIDED } };
      // What Claude read as already answered fills the flow's empty details, so a question is never asked twice (Arpit, "All", L154).
      for (const [k, v] of Object.entries(g.known || {})) if (k !== "email" && !q.fields[k]) q = { ...q, fields: { ...q.fields, [k]: k === "requirement" ? normalizeRequirement(v) : v } };
      if (g.known?.email && !q.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(g.known.email)) q = { ...q, email: g.known.email.trim().toLowerCase() }; // L175 (Ayush): an email instead of a number is a way to reach them; the call invite goes there
      if (g.availability) await softTeam("date-availability", null); // they asked whether we are free on their dates: a person checks the calendar; the chat stays open (L156)
      if (g.pre) await send(g.pre);
      gateAnswer = g.answer || ""; gateWhen = g.when || "";
      if (gateAnswer && !["new", "asking"].includes(q.stage)) { await send(gateAnswer); gateSent = true; } // on the summary: answered first, then the stage carries on
      // "Please call me": Claude chose call times before the details were in. With their number held, the times go out now; the next
      // detail is NOT asked instead (L149). With no number yet, the flow below asks for it, which is what a call needs.
      const phNow = extractPhone(text); // L170 (Naman): the number in this very message ("9953010125" + "call me Monday at noon") counts
      if (phNow.status === "ok" && !(q.fields?.number && !/pending|not shared|shared in this chat/i.test(String(q.fields.number)))) q = { ...q, fields: { ...q.fields, number: `+${phNow.number}` } };
      const numHeld = q.fields?.number && !/pending|not shared|shared in this chat/i.test(String(q.fields.number));
      if (g.callNow && numHeld && calendarEnabled()) {
        try {
          const ft = await fastTrack({ ...q, greeted: true }, { name: name || label, svc: "", deps: consultDeps, want: g.when || "" });
          if (ft) {
            const nq = { ...ft.q, callPref: "phone", notes: [ft.q.notes, "Asked for a call before the details were in"].filter(Boolean).join(" / ").slice(0, 400) };
            await saveIg(sid, { q: nq });
            await upsertInstagramLead(sid, name || label, nq, { notes: nq.notes, lastMsg: text.slice(0, 200) });
            if (gateAnswer && !gateSent) await send(gateAnswer);
            await send(ft.reply);
            await incr("calls_requested");
            return ok();
          }
        } catch (e) { console.error("call times at Claude's choice failed:", e.message); }
        await toHuman("call-time-request", true); return ok();
      }
      if (g.callAsk && calendarEnabled()) { // L172/L173: they asked to talk: open times go now (a Google Meet call), never a handover; the number comes after booking
        try {
          const ft = await fastTrack({ ...q, greeted: true, callPref: q.callPref || "meet" }, { name: name || label, svc: "", deps: consultDeps, want: g.when || "" });
          if (ft) {
            const nq = { ...ft.q, callPref: ft.q.callPref || "meet", notes: [ft.q.notes, "Asked to talk before the details were in"].filter(Boolean).join(" / ").slice(0, 400) };
            await saveIg(sid, { q: nq });
            await upsertInstagramLead(sid, name || label, nq, { notes: nq.notes, lastMsg: text.slice(0, 200) });
            if (gateAnswer && !gateSent) await send(gateAnswer);
            await send(ft.reply);
            await incr("calls_requested");
            return ok();
          }
        } catch (e) { console.error("call times for 'a good time to connect' failed:", e.message); }
        await toHuman("call-time-request", true); return ok();
      }
    }
    const asking = q.stage === "new" || q.stage === "asking";
    const ph0 = extractPhone(text);
    // The brain (L128), behind BRAIN_MODE: one Claude call reads the whole chat and writes the reply; the code only checks it. Anything it routes away
    // (a call to book, a complaint, an unclear number) and any failure fall through to the question flow below, unchanged.
    const bMode = asking && !guides.length && !gateAnswer ? brainMode("instagram") : "off"; // with an answer Claude chose, the question flow carries it and asks the next detail
    if (bMode !== "off") {
      const bHist = await chatHistory(text);
      const bHave = q.fields?.number && !/pending|not shared|shared in this chat/i.test(String(q.fields.number));
      const bPh = ph0.status === "none" && !bHave ? numberFromChat(bHist, text) : ph0;
      const bt = await brainTurn({ channel: "instagram", name: who, text, history: bHist, q, ph: bPh, firstTouch, offer: await getOffer() });
      if (bt?.route === "reply" && bMode === "shadow") { console.log(`brain-shadow ig ${sid}: ${JSON.stringify({ read: bt.read, topic: bt.topic, next: bt.next, reply: bt.reply })}`); await incr("brain_shadow"); }
      else if (bt?.route === "reply") {
        const amountB = budgetLakhs(text);
        if (amountB !== null && (await allow(`igbudget:${sid}`, 24 * HOUR))) {
          bt.q.notes = [bt.q.notes, `Budget mentioned: ${text.slice(0, 80)}`].filter(Boolean).join(" / ");
          if (amountB < MIN_BUDGET_LAKHS) await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "budget-under-40L", lastMsg: text });
        }
        await saveIg(sid, { q: bt.q });
        await upsertInstagramLead(sid, name || label, bt.q, { notes: bt.q.notes, lastMsg: text.slice(0, 200), done: bt.kind === "closed" });
        if (bt.handover) await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "lead-question", lastMsg: bt.handover, reply: "(told a Founder will answer on the call; the questions carry on, the agent stays on the chat)" });
        const openB = questionAlreadyOpen({ waited: lock.waited, kind: bt.kind, stage: q.stage, asked: q.asked, nextAsked: bt.q.asked, lastOut: c.lastOut });
        if (!openB) await send(bt.reply);
        await incr("brain_replies"); console.log(`brain: ig ${sid} replied (topic ${bt.topic}, next ${bt.next || "-"}, ${bt.kind}): ${String(bt.read || "").slice(0, 120)}`);
        if (["price", "inclusions", "total_budget", "within_budget", "package"].includes(bt.topic)) await incr("price_answers");
        if (bt.kind === "summary") await incr("ig_leads_completed");
        return ok();
      }
      else if (bt?.route === "old_path") console.log(`brain: ig ${sid} left to the question flow (${bt.why})`);
    }
    if (openHeld) { // the brain did not answer: the fixed welcome, as before
      await saveIg(sid, { greeted: true });
      if (await allow(`igreply:${sid}:open`, 6 * HOUR)) { await send(greetingText(who)); await incr("ig_open_greetings"); }
      else await toHuman("who-is-this", false);
      return ok();
    }
    // Read first: Claude reads the recent chat, what we hold and the newest message before any rule answers.
    // Short replies in the booking steps ("2", "ok") need no reading.
    let read = null;
    const readable = ["new", "asking", "confirm", "call"].includes(q.stage) || (["slots", "email"].includes(q.stage) && text.trim().split(/\s+/).length > 3);
    if (readable && !GREETING.test(text)) read = await understandChat({ text, name: who, history: await chatHistory(text), q, asked: q.asked });
    const chat1 = read?.complaint || asking ? await chatHistory(text) : []; // the same real chat for the complaint check and the question below (L112)
    if (read?.complaint && q.stage !== "new" && !continuesQuestion(text, chat1)) { await toHuman("complaint"); return ok(); }
    // A number they already typed in an earlier message of this chat, not yet saved, is taken now: never asked for again (Dr. Shivani, L115).
    const haveNumber = q.fields?.number && !/pending|not shared|shared in this chat/i.test(String(q.fields.number));
    const ph = ph0.status === "none" && asking && !haveNumber ? numberFromChat(chat1, text) : ph0;
    const extracted = (asking || (q.stage === "confirm" && (CORRECTION.test(text) || q.fixAsked || read?.intent === "correcting"))) && !GREETING.test(text) ? await extractFields(text, q.asked === "number" ? null : q.asked, read) : {};
    delete extracted.number;
    if (q.stage === "call" && !GREETING.test(text)) extracted.callRead = await readCallPref({ text, history: await chatHistory(text) }); // which kind of call she meant, read by Claude, not by word lists (Deepshree, L121)
    // Something they already told us earlier in the chat that we do not hold is saved now, so it is never asked again (Poonam, L113).
    if (asking && !GREETING.test(text)) { const gap = missingDetails(q.fields, extracted); if (gap.length) { const more = await fillFromChat({ text, history: chat1, missing: gap }); for (const k of gap) if (more[k] && !extracted[k]) extracted[k] = more[k]; } }
    if (ph.status === "ok") extracted.number = `+${ph.number}`;
    if (ph.status === "ambiguous") extracted.numberAmbiguous = true;
    if (read?.intent) extracted.readIntent = read.intent; // what Claude made of the message: only "answering" lets the words be saved as the answer (L88)
    if (read?.intent === "confused") extracted.confused = true; // they did not understand us: said again in simpler words (L37)
    let opener = "";
    if (firstTouch && !GREETING.test(text)) opener = (await draftOpening({ text, name: who, greeted: c.greeted })) || "";
    const priceText = gateAnswer ? (gateSent ? "" : gateAnswer) : inclQ ? inclusionsAnswer(text) : totalKind ? await draftBudgetAnswer({ text, name: who, history: await chatHistory(text), kind: totalKind }) : packageQ ? packageReply(q) : priceQ ? priceAnswer(text) : "";
    // Something they ask that no price rule covers ("do you do weddings in Ranakpur?", "help me understand the difference..."): Claude answers from the facts, otherwise we say a Founder will, and the team is told (Prachi, L92).
    let askText = "";
    const asksUs = askedUs(read, text, chat1); // Claude's reading first; a message built as a question is never read as nothing (Chinmai, L98)
    if (asking && asksUs && !priceText && !guides.length) {
      askText = (await draftFlowAnswer({ text, name: who, history: chat1, fields: q.fields, pending: "" })) || HOLD_QUESTION;
      if (askText === HOLD_QUESTION) await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "lead-question", lastMsg: asksUs, reply: "(told a Founder will answer on the call; the questions carry on, the agent stays on the chat)" });
    }
    const pre = asking ? [priceText, guides.length ? guideText(guides) : "", askText].filter(Boolean).join("\n\n") : "";
    if (!gateSent && packageQ && ["confirm", "call"].includes(q.stage) && (await allow(`igpkg:${sid}`, 6 * HOUR))) { await send(packageReply(q)); await incr("package_clarified"); return ok(); } // after the summary: ask which package, state unchanged (L74)
    if (!gateSent && (guides.length || inclQ) && ["confirm", "call"].includes(q.stage) && (await allow(`igguide:${sid}:${inclQ ? "inclusions" : guides[0].url}`, 6 * HOUR))) {
      await send(inclQ ? inclusionsAnswer(text) : guideText(guides)); await incr(inclQ ? "inclusions_answered" : "guide_links_sent"); return ok(); // after the summary: just the link, state unchanged
    }
    // Booking the Founders' call: they choose a time, then give an email, then the event is created.
    if (["slots", "email"].includes(q.stage) && calendarEnabled()) {
      const cr = await consultTurn(q, slotText(q, text, gateWhen), consultDeps); // L170: the time Claude read from the whole chat is part of what is answered
      if (cr) {
        if (cr.kind === "escalate") { await saveIg(sid, { q: holdContact(q, { number: ph.status === "ok" ? `+${ph.number}` : "", email: extractEmail(text) }) }); await toHuman("lead-question"); return ok(); }
        const nq = cr.booked ? { ...cr.q, notes: [cr.q.notes, `Call booked: ${cr.booked.label} (${cr.q.callPref === "phone" ? "phone" : "Meet"})`].filter(Boolean).join(" / ") } : cr.q;
        await saveIg(sid, { q: nq });
        await upsertInstagramLead(sid, name || label, nq, { notes: nq.notes, lastMsg: text.slice(0, 200), done: true });
        await send(cr.reply, { repeatOk: cr.kind === "slots-info" });
        if (cr.booked) {
          await incr("calls_booked");
          await keepCall(nq, cr.booked, cr.booked.eventId);
          const sent = await confirmOnWhatsApp(nq);
          if (sent.waConfirmSent) await saveIg(sid, { q: sent });
          // The introduction video, once, in this chat, after the booking message (L123). Never blocks the booking.
          const base = sent.waConfirmSent ? sent : nq;
          if (await introAfterBooking({ q: base, channel: "instagram", id: sid, username, sendLine: (m) => send(m, { repeatOk: true }), isStopping: () => stopping })) { await incr("intro_videos_sent"); await saveIg(sid, { q: { ...base, introVideoSent: true } }); }
          else if (base.callBooked && !base.introVideoSent) await incr("intro_videos_failed");
          { const cur = (await getIg(sid)).q || base; const bq = await askBudgetAfter({ q: cur, sendLine: (m) => send(m, { repeatOk: true }) }); if (bq) await saveIg(sid, { q: bq }); } // L168: the budget question, last, on its own
        }
        if (cr.moved) { await incr("calls_moved"); await keepCall(nq, cr.moved, cr.moved.eventId); }
        if (cr.escalate) await toHuman(cr.escalate, false);
        return ok();
      }
    }
    // They opened by asking to talk: offer times straight away (no questions, no price list), the way a person would.
    if (firstTouch && calendarEnabled() && wantsCall(text) && !GREETING.test(text)) {
      try {
        const fields = { ...q.fields };
        for (const k of ["number", ...ORDER]) if (extracted[k]) fields[k] = String(extracted[k]).slice(0, 80);
        const ft = await fastTrack({ ...q, fields }, { name: name || label, svc: serviceLine(text), deps: consultDeps });
        if (ft) {
          const nq = { ...ft.q, notes: [ft.q.notes, "Asked for a call in their first message"].filter(Boolean).join(" / ") };
          await saveIg(sid, { q: nq });
          await upsertInstagramLead(sid, name || label, nq, { notes: nq.notes, lastMsg: text.slice(0, 200) });
          await send(ft.reply);
          await incr("calls_requested");
          return ok();
        }
      } catch (e) { console.error("fast-track call offer failed:", e.message); }
    }
    let r = advance(q, text, extracted, name, opener, "", pre);
    let ackUsed = "";
    const worthReacting = q.asked === "location" || r.kind === "addition" || /\b(not sure|don'?t know|maybe|undecided|tbd|haven'?t decided)\b/i.test(text);
    if (!firstTouch && !pre && worthReacting && ["ask", "summary", "addition"].includes(r.kind) && !GREETING.test(text)) {
      const ack = await draftAck({ text, name: who, kind: r.kind, asked: q.asked, fields: r.q.fields });
      if (ack) { ackUsed = ack; r = advance(q, text, extracted, name, opener, ack); }
    }
    { // L116: the last check before a question goes out: has the lead already answered it earlier in the chat? If so it is saved and the next question follows.
      r = await skipAnswered(r, (extra) => advance(q, text, { ...extracted, ...extra }, name, opener, ackUsed, pre), { history: chat1, getHistory: () => chatHistory(text), text });
    }
    if (r.kind === "clarify") r = { ...r, reply: await draftClarify({ text, name: who, history: await chatHistory(text), fields: r.q.fields, stage: r.q.stage, asked: r.q.asked, pending: r.q.stage === "asking" ? pendingQuestion(r.q) : "", fixed: r.reply }) }; // what we noted, what is missing and why, from the real chat (L45)
    if (r.kind === "escalate") { await saveIg(sid, { q: holdContact(q, { number: ph.status === "ok" ? `+${ph.number}` : "", email: extractEmail(text) }) }); await toHuman("lead-question"); return ok(); }
    if (r.kind === "call-pref" && r.q?.rightNow) await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "call-right-now", lastMsg: text }).catch(() => {}); // the agent carries on with the times; the team is told (L121)
    if (r.kind === "call-pref" && calendarEnabled()) { // offer real times; if that fails the team does it by hand, as before
      try {
        const sc = await startConsult(r.q, consultDeps);
        if (sc) { r = sc; await incr("calls_requested"); }
      } catch (e) { console.error("offering call times failed:", e.message); }
    }

    const amount = budgetLakhs(text);
    if (amount !== null && (await allow(`igbudget:${sid}`, 24 * HOUR))) {
      r.q.notes = [r.q.notes, `Budget mentioned: ${text.slice(0, 80)}`].filter(Boolean).join(" / ");
      if (amount < MIN_BUDGET_LAKHS) await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "budget-under-40L", lastMsg: text });
    }

    await saveIg(sid, { q: r.q });
    { // every real lead gets a row, even one who has not answered a question yet
      await upsertInstagramLead(sid, name || label, r.q, {
        notes: r.q.notes, lastMsg: text.slice(0, 200),
        done: ["confirmed", "addition", "call-pref", "call-declined", "call-text", "closed"].includes(r.kind), // stops the 5-minute follow-up job from also messaging them
      });
    }
    // A quick follow-up that left the same question outstanding (the lead sent two messages in a row): it is already asked, do not ask twice.
    const alreadyAsked = questionAlreadyOpen({ waited: lock.waited, kind: r.kind, stage: q.stage, asked: q.asked, nextAsked: r.q.asked, lastOut: c.lastOut });
    if (alreadyAsked) console.log(`ig: skipped repeating "${q.asked}" question after a quick follow-up`);
    else await send(r.reply, { nudge: r.nudge });
    if (pre) await incr("price_answers");
    if (r.kind === "summary") await incr("ig_leads_completed");
    if (r.kind === "confirmed") await incr("ig_leads_confirmed");
    if (r.kind === "confirmed" && r.extra) await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "lead-question", lastMsg: r.extra, reply: "(confirmed the summary and asked this; the call was offered, the agent stays on the chat)" });
    if (r.kind === "call-pref") { await incr("calls_requested"); await toHuman("ready-for-call", false); }
    else if (r.kind === "call-text") await toHuman("prefers-text", false);
    else if (r.kind === "addition") await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "lead-added-details", lastMsg: text, reply: "(added details after the summary; the call was offered, the agent stays on the chat)" });
    else if (firstTouch && moneyish) await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "pricing-or-availability-question", lastMsg: text, reply: "(the questions carry on; the agent stays on the chat)" }); // flag the team only: pausing here made the agent ignore the number we had just asked for (Jatin, L67)
  } catch (e) {
    console.error("ig webhook error", e);
    await logNeedsTeam({ channel: "Instagram", contact: label, name: name || label, reason: "send-failed", lastMsg: text }).catch(() => {});
  } finally { await lock.release(); }
  return ok();
};
