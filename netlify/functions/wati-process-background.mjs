import { onOurWhatsApp } from "../../lib/facts.mjs";
import { moneyWordsFirst } from "../../lib/decide.mjs";
import { noteBudget, askBudgetAfter, budgetLine, HEAT_COLOR } from "../../lib/budget.mjs";
import { setEventBudget } from "../../lib/calendar.mjs";
// L169: the booked call's event takes the heat's colour (only we see it); the budget itself never goes into the invite. Never blocks anything.
const budgetOnCalendar = async (q) => { try { if (q?.callBooked?.eventId) await setEventBudget({ eventId: q.callBooked.eventId, line: budgetLine(q), colorId: HEAT_COLOR[q.budget?.heat] || "" }); } catch (e) { console.log(`budget not put on the calendar: ${String(e.message).slice(0, 160)}`); } };
import { withChat, noteInbound, noteWhy, runTrace, callerOf } from "../../lib/readgate.mjs";
import { logNoReply } from "../../lib/noreply.mjs";
import { contextCheck } from "../../lib/presend.mjs";
import { decide, ESCALATION_ACK, CLIENT, vendorWelcome, vendorReminder, businessReply, jobReply, jobFollowReply, RESUME_FILE, maybeOptOut } from "../../lib/rules.mjs";
import { operatorOn, routeMessage, ownerCommand, isOwner, COMMAND_PREFIX } from "../../lib/operator.mjs";
import { ownerDeps } from "../../lib/operatordeps.mjs";
import { hardMoney, isPriceQuestion, priceAnswer, isInclusionsQuestion, inclusionsAnswer, isPackageAsk, packageAsked, PACKAGE_CLARIFY, packageReply, HOLD_QUESTION, budgetLakhs, MIN_BUDGET_LAKHS, budgetQuestionKind } from "../../lib/facts.mjs";
import { guidesFor, guideText } from "../../lib/guides.mjs";
import { logNeedsTeam } from "../../lib/needsteam.mjs";
import { findNameCandidate, classify } from "../../lib/match.mjs";
import { countryOf, extractPhone } from "../../lib/phone.mjs";
import { recordQuestion, answerFromPlaybook, logExchange } from "../../lib/playbook.mjs";
import { sendSessionMessage, updateContactAttributes, getRecentMessages } from "../../lib/wati.mjs";
import { readChat, isOwnFixedText, followOpenFor } from "../../lib/team.mjs";
import { testAllows } from "../../lib/testmode.mjs";
import { draftReply, extractFields, fillFromChat, skipAnswered, readSlotReply, readSlotIntent, readCallPref, understandChat, draftOpening, draftAck, draftHold, draftAfter, classifySenderDetail, draftBudgetAnswer, draftClarify, draftFlowAnswer, readCallChange } from "../../lib/claude.mjs";
import { lookupContact } from "../../lib/planning-studio.mjs";
import { allow } from "../../lib/state.mjs";
import { sentByAgent, noteAgentSend } from "../../lib/contacts.mjs";
import { getContact, saveContact, AGENT_ECHO_MS } from "../../lib/contacts.mjs";
import { holdContact, CALL_INVITE } from "../../lib/qualify.mjs";
import { introReply } from "../../lib/rules.mjs";
import { isRepeatOut, isNearRepeat, oneEmoji, flowerOnce, paragraphs, askedUs, continuesQuestion, missingDetails } from "../../lib/understand.mjs";
import { checkOutgoing, questionAlreadyOpen } from "../../lib/guard.mjs";
import { brainMode, brainTurn } from "../../lib/brain.mjs";
import { getOffer } from "../../lib/offer.mjs";
import { leadGate, markSenders } from "../../lib/decide.mjs";
import { UNDECIDED, normalizeRequirement } from "../../lib/qualify.mjs";
import { claimOnce, sendKey } from "../../lib/state.mjs";
import { answeredByChat, readKey } from "../../lib/dupe.mjs";
import { withoutCurrent } from "../../lib/igapi.mjs";
import { newState, advance, pendingQuestion, serviceLine, ORDER, doneContext, applyAfter, CORRECTION } from "../../lib/qualify.mjs";
import { calendarEnabled, offerSlots, bookConsult, moveConsult, addGuest, slotStillFree } from "../../lib/calendar.mjs";
import { recordCall, callRecord, getCall, touchCall, listCalls, callForLead, stateForCall } from "../../lib/calls.mjs";
import { missedReply, closeText } from "../../lib/missed.mjs";
import { startConsult, consultTurn, detailsText, fastTrack, wantsCall, extractEmail, wantsReschedule, wantsCancel, startReschedule, addLateContact, slotText } from "../../lib/consult.mjs";
import { recordMedia, isMediaOnly, REF_THANKS, REF_NOTE, refOpen, greetingText, skipMediaWelcome } from "../../lib/media.mjs";
import { greetName } from "../../lib/leadfields.mjs";
import { nameOnce } from "../../lib/nameonce.mjs";
import { knownType } from "../../lib/known.mjs";
import { rowFields, COL } from "../../lib/leadfields.mjs";
import { findLead, saveLead, live } from "../../lib/sheet.mjs";
import { GREETING } from "../../lib/rules.mjs";
import { incr } from "../../lib/metrics.mjs";
import { acquireLock } from "../../lib/lock.mjs";
import { introAfterBooking } from "../../lib/introvideo.mjs";
import { withPriceImage, sendWhatsAppPriceImage, quietLinks, PRICE_IMAGE_NOTE } from "../../lib/priceimage.mjs";
import { teamChatReason } from "../../lib/callflag.mjs";

const HOUR = 3600_000;
// Wati names these inconsistently (sessionMessageSent, templateMessageSent_v2, ...). Delivery/read/replied status
// events (sentMessageDELIVERED_v2 etc.) are NOT a person speaking, so they are deliberately excluded.
const isSentEvent = (t) => /^(session|template)MessageSent(_v\d+)?$/i.test(String(t || ""));
// L46: a bare ok() ends the run; the reason (or, with none, where it ended) is kept for the no-reply log.
const ok = (b) => { if (b) noteWhy(b); else if (!runTrace().why) noteWhy(`ended at ${callerOf()}`); return new Response(b || "ok", { status: 200 }); }; // always 200 so Wati doesn't retry-storm

// A photo, reel or link on its own. Every one starts its own background run, so they all race: each one takes the chat's lock, reads the chat
// again and only then decides. A vendor (or anyone already welcomed, handed over or answered) gets nothing from this path.
async function mediaRef(waId, name, label) {
  const first = await getContact(waId);
  if (skipMediaWelcome(first)) return;
  // A photo and a message often arrive together; give the text a few seconds to answer first so the lead never gets two hellos.
  if (!first.q) await new Promise((r) => setTimeout(r, 6000));
  const lock = await acquireLock(`wa:${waId}`);
  try {
    const c = await getContact(waId);
    if (skipMediaWelcome(c)) return; // a vendor, a hand-over, or someone already welcomed or answered: a photo needs no hello
    const kn = await knownType(waId);
    if (kn) return;
    const chat = await readChat(waId, c);
    if (chat?.teamSpoke) return;
    const m = recordMedia(c.mediaTimes);
    await saveContact(waId, { mediaTimes: m.times, refShared: true });
    if (m.burst) {
      await saveContact(waId, { ...(c.q ? { q: { ...c.q, stage: "paused" } } : {}), esc: true, escText: `[sent ${label}]`, escAt: Date.now() });
      await updateContactAttributes(waId, { needs_human: "true", needs_human_reason: "media-received" });
      console.log(`ESCALATE ${waId} (media-received): ${label}`);
      await logNeedsTeam({ waId, name: name, reason: "media-received", lastMsg: `[sent several files: ${label}]` });
      return;
    }
    const send = async (msg) => {
      msg = paragraphs(flowerOnce(oneEmoji(msg), await getContact(waId).catch(() => c))); // L185
      if (isRepeatOut(c.lastOutText, c.lastOut, msg)) { console.log(`${waId}: media reply skipped, it would repeat our last message`); return; }
      // Claude reads the chat and our planned thank-you before it goes (the one rule, lib/readgate.mjs).
      const v = await contextCheck({ to: waId, history: await getRecentMessages(waId, 12), planned: msg, purpose: "they sent a photo, reel or link with no words: this is our short thank-you or welcome", state: c.q ? `stage ${c.q.stage}` : "no questions started yet" });
      if (!v.send) { console.log(`${waId}: media reply not sent (${v.why})`); return; }
      await saveContact(waId, { agentSent: Date.now(), lastOut: Date.now(), lastOutText: String(msg).slice(0, 600) });
      return sendSessionMessage(waId, msg);
    };
    if (!c.q) {
      if (await allow(`reply:${waId}:open`, 6 * HOUR)) { await saveContact(waId, { greeted: true }); await send(refOpen(greetName(name))); }
    } else if (["asking", "confirm", "call", "slots", "email"].includes(c.q.stage) && (await allow(`mediaack:${waId}`, 10 * 60_000))) {
      const again = c.q.stage === "asking" ? pendingQuestion(c.q) : "";
      await send(again ? `${REF_THANKS}\n\n${again}` : REF_THANKS);
    }
  } finally { await lock.release(); }
}

// Wati webhook. Subscribe to: Message Received, Session Message Sent, Template Message Sent.
//   https://<site>.netlify.app/.netlify/functions/wati-webhook?key=<WEBHOOK_SECRET>
// Every message that can leave runs inside the one-rule gate (lib/readgate.mjs). A lead's message that ends with no reply is written to the Agent Log with the reason (L46).
export default (req) => withChat(async () => {
  try { const res = await runGated(req); await logNoReply(); return res; }
  catch (e) { await logNoReply(`error: ${e.message}`); throw e; }
});
const runGated = async (req) => {
  const url = new URL(req.url);
  if (url.searchParams.get("key") !== process.env.WEBHOOK_SECRET) return new Response("forbidden", { status: 403 });
  let evt;
  try { evt = await req.json(); } catch { return new Response("bad json", { status: 400 }); }
  if (evt.id && !(await allow(`evt:${evt.eventType}:${evt.id}`, 6 * 3600_000))) return ok("duplicate"); // Wati retries
  if (process.env.DEBUG_EVENTS === "true") {
    // Temporary diagnostics: shows how Wati labels each event (team replies vs customer messages).
    const { text, ...rest } = evt;
    console.log("wati evt:", JSON.stringify({ ...rest, textStart: String(text ?? "").slice(0, 25), textLen: String(text ?? "").length }).slice(0, 1500));
  }
  if (!evt.waId) return ok("ignored");
  if (!isSentEvent(evt.eventType) && evt.eventType !== "message") console.log("wati event ignored:", evt.eventType);
  const waId = String(evt.waId);
  // An order from you or your team ("agent, resend the vendor link to Tanmay"): carried out, and the answer comes back to you.
  if (operatorOn() && evt.eventType === "message" && evt.owner === false && evt.type === "text" && isOwner(waId) && COMMAND_PREFIX.test(String(evt.text || ""))) {
    try {
      const answer = await ownerCommand({ text: String(evt.text), deps: ownerDeps });
      await sendSessionMessage(waId, answer);
    } catch (e) { console.error("owner command failed:", e.message); }
    return ok("owner command");
  }
  if (!testAllows({ waId })) return ok("test mode: ignored");

  // ---- Outbound (our team, the Business App, or the agent) ----
  const isOutbound = isSentEvent(evt.eventType) || (evt.eventType === "message" && evt.owner === true);
  if (isOutbound) {
    const c = await getContact(waId);
    // Shortly after the agent's own send it's the agent echoing; otherwise a person spoke.
    // L142 (Vidushi): a template of ours comes back with no words, so it used to be filed as "a person from the team spoke" — which
    // stands the agent down in that chat. Our own record of what we sent says whose message it is.
    if (Date.now() - (c.agentSent || 0) > AGENT_ECHO_MS && !isOwnFixedText(evt.text) && !sentByAgent(c, evt.text)) { // our own welcome echoing back is never a person (L42)
      await saveContact(waId, { humanSpoke: true, esc: false, lastOut: Date.now() });
    }
    return ok();
  }

  // ---- Inbound media (photos, documents, voice notes). A reel or picture is usually a reference ("we want something like this"),
  // so the agent says thank you and carries on. Only a burst of files (a vendor sending a portfolio) pauses the chat for a person.
  // A file or photo that comes with words (a caption) is read like any other message: the words are what the lead said (Abdur: a resume with
  // "I work as freelancer" got the plain photo welcome). A file named like a CV is noted as "[sent a resume]". Only a file with no words goes to mediaRef.
  // L161: a Wati event with no words and a number for its kind ("1", "2", "4") is Wati's own, not a file from the lead. It is never
  // counted as a photo (several in a row looked like a burst of photos and could hand the lead to the team).
  if (evt.eventType === "message" && evt.owner === false && /^\d+$/.test(String(evt.type ?? "")) && !String(evt.text || "").trim()) { console.log(`wati-event: system event type ${evt.type} ignored`); return ok("system-event"); }
  if (evt.eventType === "message" && evt.owner === false && evt.type === "reaction") { console.log("wati-media: reaction ignored"); return ok("reaction"); } // L140 (Aastha): an emoji reaction to a message is not a message and never gets a reply
  if (evt.eventType === "message" && evt.owner === false && evt.type && evt.type !== "text") {
    const caption = String(evt.text || "").trim();
    const fileHint = String(evt.fileName || evt.filename || evt.mediaFileName || evt.data || "");
    const resume = RESUME_FILE.test(fileHint);
    console.log(`wati-media: type=${evt.type} caption=${caption.length} chars, fileName=${fileHint ? "given" : "none"}, resume=${resume}`); // lengths only
    if (caption || resume) evt = { ...evt, type: "text", text: [caption, resume ? "[sent a resume]" : ""].filter(Boolean).join("\n") };
    else { await mediaRef(waId, evt.senderName || "", evt.type); return ok("media"); }
  }

  // ---- Inbound customer text ----
  const incoming = evt.eventType === "message" && evt.owner === false && evt.type === "text";
  if (!incoming || !evt.text) return ok("ignored");
  const text = String(evt.text);
  const name = evt.senderName || "";
  noteInbound({ channel: "WhatsApp", contact: `+${waId}`, text });
  const who = greetName(name); // first name for greetings, only when the profile name looks like a person
  if (isMediaOnly(text)) { await mediaRef(waId, name, "link"); return ok("link reference"); } // a pasted reel or Pinterest link

  let pendingAsk = ""; // the question we were waiting for, repeated after a taught answer
  // Never say the same thing twice in a row: a repeated message means the agent has not understood, so a person takes over instead.
  let stopping = false;
  const agentSend = async (msg, { repeatOk = false, near = false } = {}) => {
    msg = paragraphs(flowerOnce(oneEmoji(onOurWhatsApp(msg)), await getContact(waId).catch(() => ({})))); // L185 one flower per turn; L176: never point a WhatsApp lead to the number they are already writing to
    if (!stopping) { // the last check: the same types of mistake Swati has already reported (lib/guard.mjs, docs/LESSONS.md)
      const prev0 = await getContact(waId);
      const g = checkOutgoing({ msg, lastIn: text, prev: prev0, repeatOk });
      if (g.action === "skip") { console.log(`${waId}: guard skipped a message (${g.code}): ${g.why}`); await incr("guard_stopped"); return; }
      if (g.action === "handover") {
        stopping = true;
        await incr("guard_stopped");
        console.log(`${waId}: guard stopped a message (${g.code}): ${g.why}; handing over instead`);
        await toHuman("message-blocked", true);
        return;
      }
      msg = g.msg;
    }
    if (!repeatOk && !stopping) {
      const prev = await getContact(waId);
      // A vendor, or a reply that only rephrases what we just said: skip it quietly, no hand-over message on top.
      if ((vendorChat || near) && (isRepeatOut(prev.lastOutText, prev.lastOut, msg) || isNearRepeat(prev.lastOutText, prev.lastOut, msg))) { console.log(`${waId}: skipped a reply that repeats our last message`); await incr("repeats_stopped"); return; }
      if (isRepeatOut(prev.lastOutText, prev.lastOut, msg)) {
        stopping = true;
        await incr("repeats_stopped");
        console.log(`${waId}: would repeat our last message; handing over instead`);
        await toHuman("repeating-itself", true);
        return;
      }
    }
    // Their name once, not in every reply (Himakshi, L160): within 12 hours of the last time, it is left out of the sentence.
    { const nm = nameOnce(msg, who, (await getContact(waId)).nameUsedAt || 0); msg = nm.text; if (nm.used) await saveContact(waId, { nameUsedAt: Date.now() }); }
    // One copy, whatever else is running: the store refuses a second claim on the same words to the same person in the same minute (L147).
    if (!repeatOk && !(await claimOnce(sendKey(waId, msg)))) { console.log(`${waId}: the same message is already going out from another run; not sent twice`); await incr("duplicates_stopped"); return; }
    // The price and services block goes as the planning options image plus one line (L159); our links go without a preview card.
    // The image is recorded as ours (kind template), so its blank line in Wati's chat is never read back as the lead (L142, L149).
    msg = quietLinks(await withPriceImage(msg, { sendImage: async () => { await sendWhatsAppPriceImage(waId); await noteAgentSend(waId, PRICE_IMAGE_NOTE, "template"); }, sendText: (t) => sendSessionMessage(waId, quietLinks(t)), log: (m) => console.log(`${waId}: ${m}`) }));
    await logExchange({ channel: "WhatsApp", contact: `+${waId}`, lead: text, agent: msg });
    await saveContact(waId, { agentSent: Date.now(), lastOut: Date.now(), lastOutText: String(msg).slice(0, 600) });
    return sendSessionMessage(waId, msg);
  };
  const consultDeps = { waId, who, readIntent: async (a) => readSlotIntent({ ...a, history: withoutCurrent((await getRecentMessages(waId, 12)) || [], text) }), readReply: async (a) => readSlotReply({ ...a, history: withoutCurrent((await getRecentMessages(waId, 12)) || [], text) }), offer: (req, tz) => offerSlots(req, Date.now(), tz), move: (a) => moveConsult(a), addGuest: (a) => addGuest({ ...a, name }), stillFree: (a) => slotStillFree({ ...a, name }), book: (a) => bookConsult({ ...a, name, source: "WhatsApp", details: detailsText(a.fields) }) };
  // Remember a booked (or moved) call so the lead is reminded. On WhatsApp their number is the chat itself.
  const keepCall = async (q, booked, id) => {
    try { await recordCall(callRecord({ id: id || `wa-${waId}-${booked.start}`, start: booked.start, label: booked.label, name, number: waId, channel: "WhatsApp", pref: q.callPref, meetLink: q.callBooked?.meetLink })); } catch (e) { console.warn("keepCall:", e.message); }
  };
  let vendorChat = false, leadQ = null; // set once the chat is loaded; used to give every real lead a row, even one who asks a question and goes quiet
  const ROW_REASONS = new Set(["lead-question", "money-or-commitment", "pricing-or-availability-question", "call-time-request"]);
  const toHuman = async (reason, ack = true, hold = "") => {
    noteWhy(`handed to the team: ${reason}`);
    if (reason === "lead-question") { // an answer you have already taught the agent is used before anyone is bothered
      const taught = await answerFromPlaybook(text);
      if (taught) {
        await agentSend(pendingAsk ? `${taught}\n\n${pendingAsk}` : taught); await incr("playbook_answers"); return;
      }
      // A simple question the facts answer is answered by Claude from the real chat, then the open question is asked again: no hand-over (Kishancha, L57).
      const pendQ = pendingAsk || (leadQ?.stage === "call" ? "Would you prefer a Google Meet video call or a phone call?" : "");
      if (leadQ && ["asking", "call"].includes(leadQ.stage) && !vendorChat && pendQ) {
        const fa = await draftFlowAnswer({ text, name: who, history: withoutCurrent((await getRecentMessages(waId, 12)) || [], text), fields: leadQ.fields, pending: pendQ });
        if (fa) { await agentSend(`${fa}\n\n${pendQ}`); await incr("flow_answers"); noteWhy("answered a simple question in the flow"); return; }
      }
      await recordQuestion({ channel: "WhatsApp", text });
    }
    await saveContact(waId, { esc: true, escText: text.slice(0, 160), escAt: Date.now() });
    await updateContactAttributes(waId, { needs_human: "true", needs_human_reason: reason });
    if (ack && (await allow(`ack:${waId}`, 6 * HOUR))) await agentSend(hold || (await draftHold({ text, name: who, history: withoutCurrent((await getRecentMessages(waId, 12)) || [], text) })) || ESCALATION_ACK);
    await incr("escalations");
    console.log(`ESCALATE ${waId} (${reason}): ${text.slice(0, 120)}`);
    await logNeedsTeam({ waId, name, reason, lastMsg: text, reply: ack ? "(holding reply sent)" : "" });
    if (ROW_REASONS.has(reason) && !vendorChat) await saveLead(waId, name, leadQ || { fields: {}, stage: "new" }, { notes: `Asked: ${text.slice(0, 120)}`, country: countryOf(waId).name });
  };
  // The team is told and the chat stays OPEN (L148, Achal): "carrying on in the chat" is not the end of the chat. Their next message is
  // still read and answered by what Claude chooses.
  const softTeam = async (reason) => {
    noteWhy(`the team was told (${reason}); the chat stays open`);
    await incr("soft_handovers");
    console.log(`TEAM-TOLD ${waId} (${reason}): ${text.slice(0, 120)}`);
    await logNeedsTeam({ waId, name, reason, lastMsg: text, reply: "(answered; the agent stays on the chat)" });
  };

  // What the operator (Claude) decided for a message outside the question flow. Returns true when it has been dealt with.
  const HANDOVER_REASON = { money: "money-or-commitment", existing_client: "existing-client", complaint: "complaint", unclear: "who-is-this", other: "unclear" };
  // A CV or a job enquiry: a fixed thank-you, no vendor link, the team is told, and the chat is left alone afterwards.
  const jobSeekerNow = async (who0) => {
    await saveContact(waId, { kind: "vendor", jobSeeker: true, greeted: true });
    if (await allow(`reply:${waId}:job`, 24 * HOUR)) { await agentSend(jobReply({ name: who0 || who })); await incr("job_enquiries"); }
    await logNeedsTeam({ waId, name, reason: "job-enquiry", lastMsg: text, reply: "(thank-you sent, no link)" });
  };
  // A business that wants to hire or rent from us (an event manager needing furniture): one reply, then the team. No client questions or call times (Vaibhav, L108).
  const businessNow = async (b) => {
    await saveContact(waId, { kind: "business", greeted: true, esc: true, escText: text.slice(0, 160), escAt: Date.now() });
    await updateContactAttributes(waId, { needs_human: "true", needs_human_reason: "business-enquiry" });
    if (await allow(`reply:${waId}:business`, 24 * HOUR)) { await agentSend(businessReply({ name: b.name || who, ask: b.ask })); await incr("business_enquiries"); }
    await logNeedsTeam({ waId, name, reason: "business-enquiry", lastMsg: text, reply: "(asked for the event details, gave the number to call; the agent stays out)" });
  };
  let knownLead = null; // L138: this number is already a lead in our sheet (usually from Instagram): never a vendor, and the front desk is told who they are
  let bookedCall = null; // the call this lead has booked, looked up by their number: a vendor reading never overrides it (Siddak, L131)
  const applyRoute = async (act) => {
    if (act.kind === "business") { await businessNow(act); return true; }
    if (act.kind === "job") { await jobSeekerNow(act.name); return true; }
    if (act.kind === "vendor" && !bookedCall && knownLead) { await toHuman("vendor-reading-but-known-lead"); return true; } // L138 (Shagun): a number that is already a lead is a client; a person looks, no vendor link
    if (act.kind === "vendor" && bookedCall) { await toHuman("vendor-reading-but-call-booked"); return true; } // someone with a booked call is a client: never the vendor link (L131)
    if (act.kind === "vendor") { // a vendor gets a greeting and the sign-up link, like any other vendor
      await saveContact(waId, { kind: "vendor" });
      if (await allow(`reply:${waId}:vendor_signup`, 6 * HOUR)) { await agentSend(vendorWelcome({ name: act.name || who, business: act.business })); await incr("vendor_links_sent"); }
      await logNeedsTeam({ waId, name, reason: "looks-like-vendor", lastMsg: text, reply: "(vendor sign-up link sent)" });
      return true;
    }
    if (act.kind === "intro") { // someone new at a business we probably already work with: a thank-you, no link, and the team updates the vendor record
      await saveContact(waId, { kind: "vendor", greeted: true });
      if (await allow(`reply:${waId}:intro`, 6 * HOUR)) { await agentSend(introReply({ name: act.name || who, business: act.business })); await incr("vendor_intros"); }
      await logNeedsTeam({ waId, name, reason: "vendor-contact-change", lastMsg: text, reply: "(thank-you sent, no link)" });
      return true;
    }
    if (act.kind === "open") { // we cannot tell what they want yet: the fixed welcome asks how we can help
      await saveContact(waId, { greeted: true });
      if (await allow(`reply:${waId}:open`, 6 * HOUR)) { await agentSend(greetingText(who)); await incr("open_greetings"); }
      else await toHuman("who-is-this", false); // still unclear after we asked: a person should look
      return true;
    }
    if (act.kind === "reply") {
      await saveContact(waId, { greeted: true });
      if (await allow(`reply:${waId}:operator`, vendorChat ? 3 * HOUR : 20_000)) { await agentSend(act.text, { near: true }); await incr("operator_replies"); }
      return true;
    }
    if (act.kind === "handover") { await toHuman(HANDOVER_REASON[act.reason] || "unclear", true, act.hold); return true; }
    if (act.kind === "quiet") { console.log(`operator stayed quiet for ${waId}: ${act.why}`); return true; }
    return false;
  };

  const lock = await acquireLock(`wa:${waId}`); // one message at a time per chat; a quick follow-up waits for the one before it
  try {
    // L165: their answer to the budget question we asked when the call was booked is recorded first (the sheet's Priority: HOT / WARM / COLD).
    // It changes nothing in what is said: the chat is still read and answered as always.
    if (incoming) { const cb = await getContact(waId); const nb = noteBudget(cb.q, text); if (nb.changed) { await saveContact(waId, { q: nb.q }); await saveLead(waId, name, nb.q, { notes: nb.note }); await budgetOnCalendar(nb.q); console.log(`budget ${waId}: ${nb.q.budget?.heat || "not decided"}`); } }
    const c = await saveContact(waId, { lastIn: evt.replay && Number(evt.replayLastInAt) > 0 ? Number(evt.replayLastInAt) : Date.now(), followups: 0, nudges: 0, name }); // an owner-ordered replay keeps the message's own time, so the 24-hour window is never stretched (L43) // a reply resets quiet follow-ups and nudges
    // READ FIRST, before any rule answers anything: the real chat is read from Wati and handed to Claude, together with what we saved and the last question.
    // Nothing can be sent to this person otherwise (lib/readgate.mjs). If Wati or Claude cannot be reached the send is blocked and the team is told.
    const chat0 = await getRecentMessages(waId, 12);
    // Our reply already follows this message in the chat, and the run before had read it: it was answered with the others (L81).
    if (chat0 && c.readNewest && (c.lastOut || 0) && Date.now() - c.lastOut < 180_000 && answeredByChat({ history: chat0, text, readNewest: c.readNewest })) { console.log(`${waId}: our reply already follows this message and the run before had read it; not answering it again`); await saveContact(waId, { lastIn: c.lastOut - 1 }); return ok("answered with the message before"); }
    if (chat0 && chat0.length) await saveContact(waId, { readNewest: readKey(chat0) });
    const read0 = chat0 ? await understandChat({ text, name: who, history: withoutCurrent(chat0, text), q: c.q, asked: c.q?.asked }) : null; // Claude's reading decides what she is asking, spelling and all (L70)
    pendingAsk = c.q?.stage === "asking" ? pendingQuestion(c.q) : "";
    leadQ = c.q || null;
    const contact = await lookupContact(waId); // null until Planning Studio is wired
    const d = decide(text, { name: contact?.name || name, isVendor: contact?.kind === "vendor" });

    // 1. Opt-out always wins.
    if (d.action === "optout") {
      await saveContact(waId, { dnc: true });
      await updateContactAttributes(waId, { do_not_contact: "true" });
      await incr("opt_outs");
      if (await allow(`optout:${waId}`, 24 * HOUR)) await agentSend(d.text);
      return ok();
    }

    // "Not interested in a video call, phone please": the words of a stop inside a longer message are read like any message, but the team is told.
    if (maybeOptOut(text)) await toHuman("possible-opt-out", false);

    // 1a. Numbers listed on the "Known Contacts" tab (vendor, client, team, ignore) never get the new-client questions.
    const known = await knownType(waId);
    if (known?.type === "team" || known?.type === "ignore") return ok();
    if (known?.type === "vendor" || known?.type === "client") {
      await saveContact(waId, { humanSpoke: true, ...(known.type === "vendor" ? { kind: "vendor" } : {}) });
      await toHuman(`known-${known.type}`, false);
      return ok();
    }

    // 1b. If your team has already spoken in this chat (Business App, Wati inbox), the agent stays out and a person answers.
    // Wati does not send Business-App messages to the webhook, so this reads the stored chat history instead.
    // If the history cannot be read, the agent fails safe and hands over to the team when live.
    const chat = await readChat(waId, c);
    // A lead answering our missed-call question: we wrote to them, so their answer is read here even though the team wrote in this chat earlier
    // ("tried calling you"). Only if a person has written since our question does the person take over. (lib/missed.mjs, docs/LESSONS.md L25)
    const mc = c.missed;
    const missedOpen = Boolean(mc && ["asked", "offered"].includes(mc.state) && chat && !(chat.lastTeamAt > mc.askedAt));
    // Same for our own follow-up (quiet follow-up template, nudge): we wrote to them, so their reply is ours to answer until a person writes again (L44).
    const followOpen = followOpenFor(c, chat);
    if (!missedOpen && !followOpen && (chat?.teamSpoke || (!chat && live()))) {
      await saveContact(waId, { humanSpoke: chat?.teamSpoke ? true : c.humanSpoke, ...(chat ? { lastOut: chat.lastOutAt || c.lastOut } : {}) });
      await toHuman(chat ? teamChatReason(text, c) : "history-unavailable", false); // a call asked for here is flagged urgent (L48); nothing is sent either way
      return ok();
    }
    if (!chat) console.warn("chat history unavailable; continuing because DRY_RUN");
    if (c.jobSeeker) { // thanked already, and writes again: never ignored for good (Vanshita, L53). Claude reads it; an event enquiry makes it a client chat again.
      const act = operatorOn() ? await routeMessage({ channel: "WhatsApp", profileName: name, text, history: withoutCurrent(chat0 || [], text), state: { kind: "vendor", jobSeeker: true, greeted: true } }) : null;
      if (act && (act.kind === "client" || act.kind === "price")) { await saveContact(waId, { jobSeeker: false, kind: "" }); Object.assign(c, { jobSeeker: false, kind: "" }); noteWhy("job seeker wrote about an event: read as a client again"); }
      else {
        if (await allow(`reply:${waId}:jobfollow`, 24 * HOUR)) { await agentSend(jobFollowReply({ name: who })); await incr("job_followups"); }
        if (await allow(`jobteam:${waId}`, 6 * HOUR)) await logNeedsTeam({ waId, name, reason: "job-seeker-wrote-again", lastMsg: text, reply: "(short thank-you sent)" });
        return ok("job seeker: thanked again, the team reads it");
      }
    }
    if (missedOpen && mc.state === "asked") {
      const r = missedReply(text);
      const call = await getCall(mc.callId);
      const follow = (state) => call ? touchCall(call.id, { follow: { ...(call.follow || {}), state } }) : null;
      if (r === "no") {
        await saveContact(waId, { missed: { ...mc, state: "declined" } });
        await follow("declined");
        await agentSend(closeText(who));
        await incr("missed_declined");
        return ok();
      }
      const eventId = call && !/^(wa|ig)-/.test(call.id) ? call.id : "";
      const base = c.q || newState({}, "WhatsApp");
      const q0 = call ? { ...base, stage: "done", callPref: call.pref || base.callPref || "meet", missedCall: { label: call.label }, fields: { ...(base.fields || {}), ...(base.fields?.number ? {} : { number: `+${waId}` }) }, callBooked: { eventId, start: call.start, label: call.label, meetLink: base.callBooked?.meetLink || "", email: base.callBooked?.email || "", pref: call.pref || "meet" } } : null;
      if (r === "yes" && call && eventId && calendarEnabled()) {
        // The same calendar event is moved to the new time (no second event). A day or time they named is used.
        const rs = await startReschedule(q0, text, consultDeps);
        if (rs) {
          await saveContact(waId, { q: rs.q, humanSpoke: false, missed: { ...mc, state: "offered" } });
          await follow("offered");
          await agentSend(rs.reply);
          await incr("missed_replied_yes");
          return ok();
        }
      }
      if (r === "yes" || !q0) {
        // They want another time but the call cannot be moved from here: a person answers.
        await saveContact(waId, { missed: { ...mc, state: "handed" } });
        await follow("handed");
        await toHuman(r === "yes" ? "call-time-request" : "lead-question");
        return ok();
      }
      // Anything else ("who is this?", "I was travelling, what was it about?"): answered like any finished chat, in context (step 3b below).
      // The chat stays with the agent until a person writes. Their later yes or no is still read here.
      if (!c.q || c.q.stage === "done") { Object.assign(c, { q: q0, humanSpoke: false }); await saveContact(waId, { q: q0, humanSpoke: false }); } // a chat still in the questions carries on as normal
    }
    if (followOpen && !missedOpen && (!c.q || ["done", "paused"].includes(c.q.stage))) {
      // Their chat was a person's, then our follow-up: the answer is read in context like any finished chat (3b below). A question only a person can answer still goes to the team.
      const base = c.q || newState({}, "WhatsApp");
      const note = "A person from our team wrote to them earlier; they replied to our follow-up.";
      const q0 = { ...base, stage: "done", fields: { ...(base.fields || {}), ...(base.fields?.number ? {} : { number: `+${waId}` }) }, notes: String(base.notes || "").includes(note) ? base.notes : [base.notes, note].filter(Boolean).join(" / ") };
      Object.assign(c, { q: q0, humanSpoke: false, esc: false });
      await saveContact(waId, { q: q0, humanSpoke: false, esc: false });
    } else if (followOpen && !missedOpen && c.humanSpoke) { Object.assign(c, { humanSpoke: false }); await saveContact(waId, { humanSpoke: false }); }
    if (d.intent === "job_seeker") { await jobSeekerNow(); return ok(); }

    const inFlow = ["asking", "confirm", "call", "slots", "email"].includes(c.q?.stage);
    const isVendor = c.kind === "vendor" || contact?.kind === "vendor";
    bookedCall = !isVendor && calendarEnabled() ? callForLead(await listCalls(), waId, Date.now()) : null;
    knownLead = !isVendor ? await findLead(waId) : null;
    vendorChat = isVendor;
    const canQualify = !c.humanSpoke && !c.esc && !isVendor && c.q?.stage !== "done";

    // 2a. A lead whose call is booked outside this chat (the website, a person) writes about it, for example after a reminder: "can we shift this to tomorrow?".
    // The agent holds no state for such a call, so the booking is looked up by their number; Claude reads whether they want it moved or cancelled; a move
    // offers the real times and moves the same calendar event. Never handed to the team just because the chat has no saved state (Janhavi, L129).
    if (!isVendor && !inFlow && !c.humanSpoke && !c.esc && calendarEnabled() && !c.q?.callBooked?.eventId) {
      const call = bookedCall;
      const q0 = call ? stateForCall(call, c.q || newState({}, "WhatsApp"), waId) : null;
      if (q0) {
        const ch = await readCallChange({ text, history: withoutCurrent((await getRecentMessages(waId, 12)) || [], text), call });
        console.log(`call-change: wa ${waId} call ${call.id} read as ${ch ? ch.change : "unreadable"}`);
        if (ch?.change === "cancel") { await saveContact(waId, { q: q0 }); await toHuman("call-cancel-request"); return ok(); }
        if (ch?.change === "move") {
          const rs = await startReschedule(q0, text, consultDeps);
          if (rs) { await saveContact(waId, { q: rs.q, humanSpoke: false }); await agentSend(rs.reply); await incr("calls_reschedule_offered"); return ok("offered new times for a call booked outside this chat"); }
        }
      }
    }

    // 2. Money is always for a human. (During the question flow only money counts: "date" and "book" are normal words there.)
    // Availability or booking questions are also for a human. A bare "date" is not (new leads say it all the time).
    // EXCEPTION: a brand-new lead whose first message mentions pricing ("would love to explore planning, can we discuss pricing?")
    // still gets a warm, tailored welcome and the questions; the team is flagged to handle the pricing part.
    // Asking our fee is answered from the website (fixed wording); a volunteered budget is noted. Payment, discount, contract
    // and availability questions are still for a person.
    const priceQ = isPriceQuestion(text);
    const totalKind = budgetQuestionKind(text); // "what is the total / starting budget?", "can you do it in 30 lakh?": Claude answers from the budget facts (L40)
    const inclQ = isInclusionsQuestion(text) || read0?.asksInclusions === true; // "what does 3 lakh include?": the published inclusions answer (lib/facts.mjs), not a hand-over
    const packageQ = !inclQ && !hardMoney(text) && !budgetQuestionKind(text) && budgetLakhs(text) === null && packageAsked(text, read0); // "send the package details": ask which package they mean, never guess (Hansika, L74)
    const guides = guidesFor(text).filter((g) => !(inclQ && g.url.endsWith("/wedding-services"))); // a page on the website answers this in detail: share the link
    const moneyish = (hardMoney(text) && !guides.length) || (!inFlow && /\b(available|availability|book|booking)\b/i.test(text));
    // A lead we wrote to first (Instagram lead, a template sent from the sheet) whose state was not saved is not a stranger: their reply answers our message.
    const sheetLead = canQualify && !inFlow && !c.q && c.lastOut ? knownLead : null;
    // The sign-up link goes out on words alone only for an unmistakable offer of services (or when the AI front desk is off). Anything softer ("link", "join",
    // "register": a client asking for the Meet link, someone joining from abroad) is read by the front desk in context, with the chat (L34).
    const vendorByWords = d.intent === "vendor_signup" && !operatorOn(); // never on words alone while the front desk is on: Claude reads the message and the chat and decides (L117)
    const firstTouch = canQualify && !inFlow && !c.q && !sheetLead && !CLIENT.test(text) && !vendorByWords;
    if (moneyWordsFirst({ moneyish, firstTouch, stage: c.q?.stage }) || (moneyish && !firstTouch && (c.humanSpoke || c.esc))) { // L166: Claude reads it first wherever Claude decides
      await toHuman("money-or-commitment");
      return ok();
    }

    // 2b. Someone who says they are already a client (often writing from another number): a person answers.
    if (CLIENT.test(text)) {
      await toHuman("existing-client");
      return ok();
    }

    // 3. Vendor asking for work: sign-up link. Mid-flow, only an unmistakable offer of services ("I am a photographer",
    // "I want to work with you") switches the chat to the vendor link; ordinary answers like "decoration" never do.
    if (vendorByWords && !bookedCall && (!inFlow || d.strong)) {
      await saveContact(waId, { kind: "vendor", ...(c.q ? { q: { ...c.q, stage: "done" } } : {}) });
      if (await allow(`reply:${waId}:vendor_signup`, 6 * HOUR)) {
        await agentSend(d.text);
        await incr("vendor_links_sent");
      } else if (await allow(`reply:${waId}:vendor_reminder`, 3 * HOUR)) {
        await agentSend(vendorReminder()); // they wrote the same thing again: answer them, pointing to the link already sent
        await incr("vendor_reminders");
      }
      return ok();
    }

    // 3b. The chat is finished (call booked, declined, ...). Whatever they send now is answered in context by Claude, like a person would.
    if (!c.humanSpoke && !c.esc && !isVendor && c.q?.stage === "done") {
      { // CLAUDE DECIDES FIRST here too (L147): a booked or finished chat is answered only by what Claude chose from the whole chat
        const g = await leadGate({ channel: "WhatsApp", name: who, text, q: c.q, offer: await getOffer(), history: markSenders((await getRecentMessages(waId, 30)) || [], c.sentLog || []) });
        console.log(`decide: wa ${waId} [done] ${g.kind}${g.chose ? ` (${g.chose})` : ""}${g.why ? ` [${g.why}]` : ""}: ${g.read || ""}${g.notes?.length ? ` | refused: ${g.notes.join("; ")}` : ""}`);
        await incr(`decide_${g.kind}`);
        if (g.kind === "quiet") { await saveContact(waId, { quietFor: Date.now() }); return ok("quiet"); } // L182: the silence was chosen; the supervisor leaves it
        if (g.kind === "team") { if (g.q) await saveContact(waId, { q: g.q }); await (g.soft ? softTeam(g.reason) : toHuman(g.reason, false)); return ok(); }
        if (g.kind === "send") { await saveContact(waId, { q: g.q }); await agentSend(g.text); if (g.team) await (g.soft ? softTeam(g.reason) : toHuman(g.reason, false)); return ok(); }
        if (g.pre) await agentSend(g.pre);
      }
      if (inclQ && (await allow(`guide:${waId}:inclusions`, 6 * HOUR))) { await agentSend(inclusionsAnswer(text)); await incr("inclusions_answered"); return ok(); } // what is included: the website's own answer
      if (packageQ && (await allow(`pkg:${waId}`, 6 * HOUR))) { await agentSend(packageReply(c.q)); await incr("package_clarified"); return ok(); } // which package do they mean (L74)
      if (c.q.callBooked?.eventId && calendarEnabled()) {
        // Claude reads whether they want the call moved or cancelled ("can we shift this to tomorrow?"); the word lists only run when Claude could not read (L129).
        const ch = await readCallChange({ text, history: withoutCurrent((await getRecentMessages(waId, 12)) || [], text), call: c.q.callBooked });
        if (ch ? ch.change === "cancel" : wantsCancel(text)) { await toHuman("call-cancel-request"); return ok(); }
        if (ch ? ch.change === "move" : wantsReschedule(text)) {
          const rs = await startReschedule(c.q, text, consultDeps);
          if (rs) { await saveContact(waId, { q: rs.q }); await agentSend(rs.reply); return ok(); }
        }
      }
      const ph = extractPhone(text), em = extractEmail(text);
      const shared = { number: ph.status === "ok" ? `+${ph.number}` : "", email: em };
      // Their email or number arrives after the call was booked: it goes on the SAME calendar event (never a second one).
      const late = calendarEnabled() ? await addLateContact(c.q, shared, consultDeps) : { q: c.q };
      const out = await draftAfter({ text, name: who, context: doneContext(late.q), shared, greeted: true, history: withoutCurrent((await getRecentMessages(waId, 12)) || [], text) });
      if (out?.quiet) { console.log(`${waId}: nothing to answer (an acknowledgment), stayed quiet`); await incr("acks_quiet"); return ok("quiet"); } // L140 (Aastha)
      if (!out || out.handover !== "none") { if (late.q !== c.q) await saveContact(waId, { q: late.q }); await toHuman(out?.handover === "change" ? "call-time-request" : "lead-question"); return ok(); }
      const nq = applyAfter(late.q, text, { ...shared, fields: out.fields });
      await saveContact(waId, { q: nq });
      await saveLead(waId, name, nq, { notes: nq.notes, country: countryOf(waId).name });
      if (await allow(`doneack:${waId}`, 60_000)) await agentSend(out.reply, { near: true }); // L140: one reply per minute here, and never a rewording of our last message (Aastha got three)
      if (out.news) await logNeedsTeam({ waId, name, reason: "lead-added-details", lastMsg: text });
      return ok();
    }

    // 4. A lead on WhatsApp: ask the four questions, record the answers, confirm.
    if (canQualify || inFlow) {
      // A bare "Hi" from a number we do not know could be a client, a vendor or anyone: ask how we can help first.
      if (firstTouch && GREETING.test(text)) {
        if (await allow(`reply:${waId}:open`, 6 * HOUR)) {
          await saveContact(waId, { greeted: true });
          await agentSend(greetingText(who));
          await incr("open_greetings");
        }
        return ok();
      }
      // First real message: work out who is writing. Only a likely new client gets the questions; vendors and unclear go to a person.
      let openHeld = false; // L137: the front desk could not tell what they want: the brain reads the whole message first, the fixed welcome only if it cannot
      if (firstTouch) {
        // The operator (Claude) reads the message with the chat history and decides. If it cannot, the older sorter below decides.
        const act = operatorOn() ? await routeMessage({ channel: "WhatsApp", profileName: name, text, history: (await getRecentMessages(waId, 12)) || [], state: { bookedCall: bookedCall?.label, knownLead: knownLead ? { ...rowFields(knownLead.row), guests: String(knownLead.row[COL.notes] || "").match(/Guests:\s*([^/\n]+)/i)?.[1]?.trim() || "", source: knownLead.row[COL.source] || "" } : null, greeted: c.greeted } }) : null;
        if (act) {
          if (act.kind === "open" && brainMode("whatsapp") === "on" && !guides.length) openHeld = true;
          else if (await applyRoute(act)) return ok();
        } else {
          const found = await classifySenderDetail({ text, name });
          const sender = found.who;
          if (sender === "vendor") { await applyRoute({ kind: "vendor", name: found.name, business: found.business }); return ok(); }
          if (sender !== "client") { await toHuman("who-is-this"); return ok(); }
        }
      }
      const country = countryOf(waId);
      if (!c.country) await saveContact(waId, { country: country.name });
      let q = c.q;
      let known = null;
      if (!q) {
        known = sheetLead || await findLead(waId); // did they start on Instagram? (same number: certain)
        q = newState(known ? rowFields(known.row) : {}, known ? "Instagram" : "WhatsApp");
        if (sheetLead) { const nxt = ORDER.find((k) => !q.fields[k]); if (nxt) q = { ...q, stage: "asking", asked: nxt, greeted: true }; }
        if (!known) {
          const cand = await findNameCandidate(name); // same name on Instagram: only a hint until the lead confirms
          if (cand) q.cand = cand;
        }
        await incr(known ? "wa_continued_from_ig" : "wa_leads_started");
      }

      if (c.refShared && !q.refNoted) { q = { ...q, refNoted: true, notes: [q.notes, REF_NOTE].filter(Boolean).join(" / ") }; }
      if (c.greeted && !q.greeted) q = { ...q, greeted: true };

      // Answer to "Have you been in touch with us on Instagram before?"
      let dupAnswered = false;
      if (q.dupAsk) {
        const yes = /^\s*(yes|yeah|yep|yup|haan|ha|i did|we did|i have|we have|sure)\b/i.test(text);
        const no = /^\s*(no|nope|nahi|first time|not before)\b/i.test(text);
        q = { ...q, dupAsk: false };
        if (yes && q.cand) {
          for (const k of Object.keys(q.cand.fields || {})) if (q.cand.fields[k] && !q.fields[k]) q.fields[k] = q.cand.fields[k];
          q.source = "Instagram";
          q.notes = [q.notes, `Same person as Instagram row ${q.cand.rowNumber} (confirmed by lead)`].filter(Boolean).join(" / ");
        }
        if (yes || no) { q.dupResolved = true; delete q.cand; dupAnswered = true; }
      }

      // CLAUDE DECIDES FIRST (L147, Aadya): while details are being collected, at the summary, and through the call step, nothing goes
      // out unless Claude, having read the whole chat, chose it. A thank-you is not a choice; "I'm travelling" is a no; "I'm not sure"
      // is an answer; a person from the team writing means silence. The stage's own code below runs only on "proceed".
      let gateWhen = ""; // L170
      let gateAnswer = "", gateSent = false; // a fixed answer Claude chose while details are collected or confirmed: it goes out with the next question (L148)
      // L152 (Priyanka): a lead's first question (after our greeting, before any detail) also reaches Claude. The front desk above has
      // already sent vendors, businesses and plain greetings their own way; only a lead gets here.
      if (["new", "asking", "confirm", "call", "slots"].includes(q.stage) && !dupAnswered) {
        const g = await leadGate({ channel: "WhatsApp", name: who, text, q, offer: await getOffer(), standing: c.humanSpoke ? "a person from our team has been handling this chat" : "",
          history: markSenders((await getRecentMessages(waId, 30)) || [], c.sentLog || []) });
        console.log(`decide: wa ${waId} [${q.stage}] ${g.kind}${g.chose ? ` (${g.chose})` : ""}${g.why ? ` [${g.why}]` : ""}: ${g.read || ""}${g.notes?.length ? ` | refused: ${g.notes.join("; ")}` : ""}`);
        await incr(`decide_${g.kind}`);
        if (g.kind === "quiet") { await saveContact(waId, { quietFor: Date.now() }); return ok("quiet"); } // L182: the silence was chosen; the supervisor leaves it
        if (g.kind === "team") { if (g.q) await saveContact(waId, { q: g.q }); await (g.soft ? softTeam(g.reason) : toHuman(g.reason, false)); return ok(); }
        if (g.kind === "send") { await saveContact(waId, { q: g.q }); await agentSend(g.text); if (g.team) await (g.soft ? softTeam(g.reason) : toHuman(g.reason, false)); return ok(); }
        for (const k of g.undecided || []) if (!q.fields[k]) q = { ...q, fields: { ...q.fields, [k]: UNDECIDED } }; // "I am not sure": their answer, never asked again
        // What Claude read as already answered fills the flow's empty details, so a question is never asked twice (Arpit, "All", L154).
        for (const [k, v] of Object.entries(g.known || {})) if (k !== "email" && !q.fields[k]) q = { ...q, fields: { ...q.fields, [k]: k === "requirement" ? normalizeRequirement(v) : v } };
        if (g.known?.email && !q.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(g.known.email)) q = { ...q, email: g.known.email.trim().toLowerCase() }; // L175 (Ayush): an email instead of a number is a way to reach them; the call invite goes there
        if (g.availability) await softTeam("date-availability"); // they asked whether we are free on their dates: a person checks the calendar; the chat stays open (L156)
        if (g.pre) await agentSend(g.pre); // in the call step their question is answered first; the booking code below then carries out what Claude chose
        gateAnswer = g.answer || ""; gateWhen = g.when || "";
        if (gateAnswer && !["new", "asking"].includes(q.stage)) { await agentSend(gateAnswer); gateSent = true; } // on the summary: answered first, then the stage carries on
        // "Please call me": Claude chose call times before the details were in. The times go out now; the next detail is NOT asked instead (L149).
        if (g.callNow && calendarEnabled()) {
          try {
            const ft = await fastTrack({ ...q, greeted: true, fields: { ...q.fields, number: `+${waId}` } }, { name, svc: "", deps: consultDeps, want: g.when || "" });
            if (ft) {
              const nq = { ...ft.q, callPref: "phone", notes: [ft.q.notes, "Asked for a call before the details were in"].filter(Boolean).join(" / ").slice(0, 400) };
              await saveContact(waId, { q: nq });
              await saveLead(waId, name, nq, { notes: nq.notes, country: countryOf(waId).name });
              if (gateAnswer && !gateSent) await agentSend(gateAnswer);
              await agentSend(ft.reply);
              await incr("calls_requested");
              return ok();
            }
          } catch (e) { console.error("call times at Claude's choice failed:", e.message); }
          await toHuman("call-time-request", true); return ok(); // no times could be read: a person calls them, and no other question is asked
        }
        if (g.callAsk && calendarEnabled()) { // L172/L173: they asked to talk: open times go now, a call on the number they write from; never a handover
          try {
            const ft = await fastTrack({ ...q, greeted: true, callPref: "phone", fields: { ...q.fields, number: q.fields?.number || `+${waId}` } }, { name, svc: "", deps: consultDeps, want: g.when || "" });
            if (ft) {
              const nq = { ...ft.q, callPref: "phone", notes: [ft.q.notes, "Asked to talk before the details were in"].filter(Boolean).join(" / ").slice(0, 400) };
              await saveContact(waId, { q: nq });
              await saveLead(waId, name, nq, { notes: nq.notes, country: countryOf(waId).name });
              if (gateAnswer && !gateSent) await agentSend(gateAnswer);
              await agentSend(ft.reply);
              await incr("calls_requested");
              return ok();
            }
          } catch (e) { console.error("call times for 'a good time to connect' failed:", e.message); }
          await toHuman("call-time-request", true); return ok();
        }
      }
      const asking = q.stage === "new" || q.stage === "asking";
      // The brain (L128), behind BRAIN_MODE and BRAIN_CHANNELS: one Claude call reads the whole chat and writes the reply; the code only checks it. Anything it routes
      // away (a call to book, a complaint) and any failure fall through to the question flow below, unchanged. The number is already known on WhatsApp.
      const bMode = asking && !dupAnswered && !guides.length && !gateAnswer ? brainMode("whatsapp") : "off"; // with an answer Claude chose, the question flow carries it and asks the next detail
      if (bMode !== "off") {
        const bHist = withoutCurrent((await getRecentMessages(waId, 30)) || [], text);
        const bt = await brainTurn({ channel: "whatsapp", name: who, text, history: bHist, q, ph: { status: "none" }, firstTouch, offer: await getOffer() });
        if (bt?.route === "reply" && bMode === "shadow") { console.log(`brain-shadow wa ${waId}: ${JSON.stringify({ read: bt.read, topic: bt.topic, next: bt.next, reply: bt.reply })}`); await incr("brain_shadow"); }
        else if (bt?.route === "reply") {
          const amountB = budgetLakhs(text);
          if (amountB !== null && (await allow(`budget:${waId}`, 24 * HOUR))) {
            bt.q.notes = [bt.q.notes, `Budget mentioned: ${text.slice(0, 80)}`].filter(Boolean).join(" / ");
            if (amountB < MIN_BUDGET_LAKHS) await logNeedsTeam({ waId, name, reason: "budget-under-40L", lastMsg: text });
          }
          await saveContact(waId, { q: bt.q });
          await saveLead(waId, name, bt.q, { confirmed: false, notes: bt.q.notes || undefined, country: country.name });
          if (bt.handover) await logNeedsTeam({ waId, name, reason: "lead-question", lastMsg: bt.handover, reply: "(told a Founder will answer on the call; the questions carry on, the agent stays on the chat)" });
          else if (firstTouch && ["price", "inclusions", "total_budget", "within_budget", "package"].includes(bt.topic) && moneyish) await logNeedsTeam({ waId, name, reason: "pricing-or-availability-question", lastMsg: text, reply: "(the questions carry on; the agent stays on the chat)" });
          const openB = questionAlreadyOpen({ waited: lock.waited, kind: bt.kind, stage: q.stage, asked: q.asked, nextAsked: bt.q.asked, lastOut: c.lastOut });
          if (!openB) await agentSend(bt.reply);
          await incr("brain_replies"); console.log(`brain: wa ${waId} replied (topic ${bt.topic}, next ${bt.next || "-"}, ${bt.kind}): ${String(bt.read || "").slice(0, 120)}`);
          if (["price", "inclusions", "total_budget", "within_budget", "package"].includes(bt.topic)) await incr("price_answers");
          if (bt.kind === "summary") await incr("wa_leads_completed");
          return ok();
        }
        else if (bt?.route === "old_path") console.log(`brain: wa ${waId} left to the question flow (${bt.why})`);
      }
      if (openHeld) { // the brain did not answer: the fixed welcome, as before
        await saveContact(waId, { greeted: true });
        if (await allow(`reply:${waId}:open`, 6 * HOUR)) { await agentSend(greetingText(who)); await incr("open_greetings"); }
        else await toHuman("who-is-this", false);
        return ok();
      }
      // Read first: Claude reads the recent chat, what we hold and the newest message before any rule answers.
      // Short replies in the booking steps ("2", "ok") need no reading.
      let read = null;
      const readable = ["new", "asking", "confirm", "call"].includes(q.stage) || (["slots", "email"].includes(q.stage) && text.trim().split(/\s+/).length > 3);
      if (readable && !GREETING.test(text) && !dupAnswered) {
        const recent = withoutCurrent((await getRecentMessages(waId, 12)) || [], text);
        read = await understandChat({ text, name: who, history: recent, q, asked: q.asked });
      }
      const chat1 = read?.complaint || asking ? withoutCurrent((await getRecentMessages(waId, 12)) || [], text) : []; // one real chat for the complaint check and the question below (L112)
      if (read?.complaint && q.stage !== "new" && !continuesQuestion(text, chat1)) { await toHuman("complaint"); return ok(); }
      const extracted = q.stage === "asking" || q.stage === "new" || (q.stage === "confirm" && (CORRECTION.test(text) || q.fixAsked || read?.intent === "correcting")) ? (!GREETING.test(text) && !dupAnswered ? await extractFields(text, q.asked, read) : {}) : {};
      if (q.stage === "call" && !GREETING.test(text) && !dupAnswered) extracted.callRead = await readCallPref({ text, history: withoutCurrent((await getRecentMessages(waId, 12)) || [], text) }); // which kind of call she meant, read by Claude, not by word lists (Deepshree, L121)
      // Something they already told us earlier in the chat that we do not hold is saved now, so it is never asked again (Poonam, L113).
      if (asking && !dupAnswered && !GREETING.test(text)) { const gap = missingDetails(q.fields, extracted); if (gap.length) { const more = await fillFromChat({ text, history: chat1, missing: gap }); for (const k of gap) if (more[k] && !extracted[k]) extracted[k] = more[k]; } }
      if (read?.intent) extracted.readIntent = read.intent; // what Claude made of the message: only "answering" lets the words be saved as the answer (L88)
      if (read?.intent === "confused") extracted.confused = true; // they did not understand us: said again in simpler words (L37)
      let opener = "";
      if (firstTouch && !GREETING.test(text)) opener = (await draftOpening({ text, name: who, greeted: c.greeted })) || "";
      const priceText = !(asking && !dupAnswered) ? "" : gateAnswer ? gateAnswer : inclQ ? inclusionsAnswer(text) : totalKind ? await draftBudgetAnswer({ text, name: who, history: withoutCurrent((await getRecentMessages(waId, 12)) || [], text), kind: totalKind }) : packageQ ? packageReply(q) : priceQ ? priceAnswer(text) : "";
      let askText = ""; // something they ask that no price rule covers: answered from the facts, otherwise a Founder will, and the team is told (Prachi, L92)
      const asksUs = askedUs(read, text, chat1); // Claude's reading first; a message built as a question is never read as nothing (Chinmai, L98)
      if (asking && !dupAnswered && asksUs && !priceText && !guides.length) {
        askText = (await draftFlowAnswer({ text, name: who, history: chat1, fields: q.fields, pending: "" })) || HOLD_QUESTION;
        if (askText === HOLD_QUESTION) await logNeedsTeam({ waId, name, reason: "lead-question", lastMsg: asksUs, reply: "(told a Founder will answer on the call; the questions carry on, the agent stays on the chat)" });
      }
      const pre = asking && !dupAnswered ? [priceText, guides.length ? guideText(guides) : "", askText].filter(Boolean).join("\n\n") : "";
      if (!gateSent && packageQ && ["confirm", "call"].includes(q.stage) && (await allow(`pkg:${waId}`, 6 * HOUR))) { await agentSend(packageReply(q)); await incr("package_clarified"); return ok(); } // after the summary: ask which package (L74)
      if (!gateSent && (guides.length || inclQ) && ["confirm", "call"].includes(q.stage) && (await allow(`guide:${waId}:${inclQ ? "inclusions" : guides[0].url}`, 6 * HOUR))) {
        await agentSend(inclQ ? inclusionsAnswer(text) : guideText(guides)); await incr(inclQ ? "inclusions_answered" : "guide_links_sent"); return ok(); // after the summary: just the link, state unchanged
      }
      // Booking the Founders' call: they choose a time, then give an email, then the event is created.
      if (["slots", "email"].includes(q.stage) && calendarEnabled()) {
        const cr = await consultTurn(q, slotText(q, text, gateWhen), consultDeps); // L170
        if (cr) {
          if (cr.kind === "escalate") { await saveContact(waId, { q: holdContact(q, { email: extractEmail(text) }) }); await toHuman("lead-question"); return ok(); }
          if (mc?.state === "offered" && cr.q?.stage === "done") { // the new time was chosen (or they dropped it): the missed-call follow-up is finished
            await saveContact(waId, { missed: { ...mc, state: cr.moved ? "booked" : "closed" } });
          }
          const nq = cr.booked ? { ...cr.q, notes: [cr.q.notes, `Call booked: ${cr.booked.label} (${cr.q.callPref === "phone" ? "phone" : "Meet"})`].filter(Boolean).join(" / ") } : cr.q;
          await saveContact(waId, { q: nq });
          await saveLead(waId, name, nq, { notes: nq.notes, country: country.name });
          await agentSend(cr.reply);
          if (cr.booked) {
            await incr("calls_booked"); await keepCall(nq, cr.booked, cr.booked.eventId);
            // The introduction video, once, in this chat, after the booking message (L123). Never blocks the booking.
            if (await introAfterBooking({ q: nq, channel: "whatsapp", id: waId, sendLine: (m) => agentSend(m), isStopping: () => stopping })) { await incr("intro_videos_sent"); await saveContact(waId, { q: { ...nq, introVideoSent: true } }); }
            else if (nq.callBooked && !nq.introVideoSent) await incr("intro_videos_failed");
            { const cur = (await getContact(waId)).q || nq; const bq = await askBudgetAfter({ q: cur, sendLine: (m) => agentSend(m) }); if (bq) await saveContact(waId, { q: bq }); } // L168: the budget question, last, on its own
          }
          if (cr.moved) { await incr("calls_moved"); await keepCall(nq, cr.moved, cr.moved.eventId); }
          if (cr.escalate) await toHuman(cr.escalate, false);
          return ok();
        }
      }
      // They opened by asking to talk: offer times straight away (no questions, no price list), the way a person would.
      if (firstTouch && !dupAnswered && calendarEnabled() && wantsCall(text) && !GREETING.test(text)) {
        try {
          const fields = { ...q.fields, number: `+${waId}` };
          for (const k of ORDER) if (extracted[k]) fields[k] = String(extracted[k]).slice(0, 80);
          const ft = await fastTrack({ ...q, fields }, { name, svc: serviceLine(text), deps: consultDeps });
          if (ft) {
            const nq = { ...ft.q, notes: [ft.q.notes, "Asked for a call in their first message"].filter(Boolean).join(" / ") };
            await saveContact(waId, { q: nq });
            await saveLead(waId, name, nq, { notes: nq.notes, country: country.name });
            await agentSend(ft.reply);
            await incr("calls_requested");
            return ok();
          }
        } catch (e) { console.error("fast-track call offer failed:", e.message); }
      }
      let r = advance(q, dupAnswered ? "" : text, extracted, name, opener, "", pre);
      let ackUsed = "";
      // A personal reaction only where it adds something: their location, an extra detail they added, or a vague/unsure answer.
      // Everywhere else the next question simply follows, so it never feels over-done.
      const worthReacting = q.asked === "location" || r.kind === "addition" || /\b(not sure|don'?t know|maybe|undecided|tbd|haven'?t decided|pata nahi|abhi nahi)\b/i.test(text);
      if (!firstTouch && !dupAnswered && !pre && worthReacting && ["ask", "summary", "addition"].includes(r.kind) && !GREETING.test(text)) {
        const ack = await draftAck({ text, name: who, kind: r.kind, asked: q.asked, fields: r.q.fields });
        if (ack) { ackUsed = ack; r = advance(q, text, extracted, name, opener, ack); }
      }
      // L116: the last check before a question goes out: has the lead already answered it earlier in the chat? If so it is saved and the next question follows.
      if (!dupAnswered) r = await skipAnswered(r, (extra) => advance(q, text, { ...extracted, ...extra }, name, opener, ackUsed, pre), { history: chat1, getHistory: async () => withoutCurrent((await getRecentMessages(waId, 12)) || [], text), text });

      if (r.kind === "clarify") r = { ...r, reply: await draftClarify({ text, name: who, history: withoutCurrent((await getRecentMessages(waId, 12)) || [], text), fields: r.q.fields, stage: r.q.stage, asked: r.q.asked, pending: r.q.stage === "asking" ? pendingQuestion(r.q) : "", fixed: r.reply }) }; // what we noted, what is missing and why, from the real chat (L45)
      if (r.kind === "escalate") { await saveContact(waId, { q: holdContact(q, { email: extractEmail(text) }) }); await toHuman("lead-question"); return ok(); }
      if (r.kind === "call-pref" && r.q?.rightNow) await logNeedsTeam({ waId, name, reason: "call-right-now", lastMsg: text }).catch(() => {}); // the agent carries on with the times; the team is told (L121)
      if (r.kind === "call-pref" && calendarEnabled()) { // offer real times; if that fails the team does it by hand, as before
        try {
          const sc = await startConsult({ ...r.q, fields: { ...r.q.fields, number: `+${waId}` } }, consultDeps);
          if (sc) { r = sc; await incr("calls_requested"); }
        } catch (e) { console.error("offering call times failed:", e.message); }
      }

      // Same name as an Instagram lead plus the same date or city: ask the person, never assume.
      if (r.q.cand && !r.q.dupResolved) {
        const level = classify(name, r.q.fields, r.q.cand);
        if (level === "probable" && !r.q.dupAsked && r.kind === "ask") {
          r = { q: { ...r.q, dupAsk: true, dupAsked: true }, kind: "dup-ask", reply: "Have you been in touch with us on Instagram before?" };
        } else if (r.kind === "summary" && level !== "none") {
          await logNeedsTeam({ waId, name, reason: "possible-duplicate", lastMsg: `Instagram row ${r.q.cand.rowNumber}: ${r.q.cand.name}` });
          r.q.notes = [r.q.notes, `Possible duplicate of Instagram row ${r.q.cand.rowNumber}`].filter(Boolean).join(" / ");
          r.q.dupResolved = true;
        }
      }

      // A budget they mention is noted, never questioned. Under about ₹40 lakh is flagged quietly for your team; the lead is not told.
      const amount = budgetLakhs(text);
      if (amount !== null && (await allow(`budget:${waId}`, 24 * HOUR))) {
        r.q.notes = [r.q.notes, `Budget mentioned: ${text.slice(0, 80)}`].filter(Boolean).join(" / ");
        if (amount < MIN_BUDGET_LAKHS) await logNeedsTeam({ waId, name, reason: "budget-under-40L", lastMsg: text });
      }

      await saveContact(waId, { q: r.q });
      await saveLead(waId, name, r.q, { confirmed: r.kind === "confirmed", notes: r.kind === "addition" || r.q.notes ? r.q.notes : undefined, country: country.name });
      // A quick follow-up that left the same question outstanding (two messages in a row): it is already asked, do not ask twice.
      const alreadyAsked = questionAlreadyOpen({ waited: lock.waited, kind: r.kind, stage: q.stage, asked: q.asked, nextAsked: r.q.asked, lastOut: c.lastOut });
      if (alreadyAsked) console.log(`skipped repeating "${q.asked}" question after a quick follow-up`);
      else await agentSend(r.reply);
      if (pre) await incr("price_answers");
      if (r.kind === "summary") await incr("wa_leads_completed");
      if (r.kind === "confirmed") await incr("wa_leads_confirmed");
      if (r.kind === "confirmed" && r.extra) await logNeedsTeam({ waId, name, reason: "lead-question", lastMsg: r.extra, reply: "(confirmed the summary and asked this; the call was offered, the agent stays on the chat)" });
      if (r.kind === "call-pref") { await incr("calls_requested"); await toHuman("ready-for-call", false); } // the team sends times
      else if (r.kind === "call-text") await toHuman("prefers-text", false);
      else if (r.kind === "addition") await logNeedsTeam({ waId, name, reason: "lead-added-details", lastMsg: text, reply: "(added details after the summary; the call was offered, the agent stays on the chat)" }); // a person reads what they added; the call is offered
      else if (firstTouch && moneyish) await logNeedsTeam({ waId, name, reason: "pricing-or-availability-question", lastMsg: text, reply: "(the questions carry on; the agent stays on the chat)" }); // flag the team only; the flow carries on, and the number we asked for is not ignored (Jatin, L67)
      return ok();
    }

    // 5. Everyone else (vendors writing again, and other messages outside the question flow): the operator reads it in context and
    // decides. Chats already handed to the team are left alone unless it is a vendor. If it cannot decide, the older rules below do.
    if (operatorOn() && (isVendor || (!c.esc && !c.humanSpoke))) {
      const act = await routeMessage({ channel: "WhatsApp", profileName: name, text, history: (await getRecentMessages(waId, 12)) || [], state: { bookedCall: bookedCall?.label, knownLead: knownLead ? { ...rowFields(knownLead.row), guests: String(knownLead.row[COL.notes] || "").match(/Guests:\s*([^/\n]+)/i)?.[1]?.trim() || "", source: knownLead.row[COL.source] || "" } : null, kind: isVendor ? "vendor" : c.kind, stage: c.q?.stage, greeted: c.greeted, fields: c.q?.fields } });
      if (act?.kind === "price") { if (await allow(`reply:${waId}:price`, 6 * HOUR)) await agentSend(inclQ ? inclusionsAnswer(text) : packageQ ? packageReply(q) : totalKind ? await draftBudgetAnswer({ text, name: who, history: (await getRecentMessages(waId, 12)) || [], kind: totalKind }) : priceAnswer(text)); return ok(); }
      // We sent the vendor link, and Claude reads this person as a client planning an event ("Not relevant. Not a vendor"): the flag is cleared and a person apologises (L117).
      if (isVendor && !c.jobSeeker && act?.kind === "client") { await saveContact(waId, { kind: "", greeted: true }); await toHuman("vendor-flag-wrong", false); return ok(); }
      if (act && act.kind !== "client" && (await applyRoute(act))) return ok();
    }
    // Older rules: simple rules, then Claude for light replies, otherwise a human.
    let out = d;
    if (d.action === "escalate" && d.reason === "unclear" && process.env.ANTHROPIC_API_KEY) {
      const history = (await getRecentMessages(waId)) || [];
      const cl = await draftReply({ text, name: contact?.name || name, history });
      if (cl?.reply) out = { action: "reply", intent: `claude_${cl.category}`, text: cl.reply };
      else if (cl?.reason) out = { action: "escalate", reason: cl.reason };
    }
    if (out.action === "reply") {
      if (await allow(`reply:${waId}:${out.intent}`, 6 * HOUR)) await agentSend(out.text);
    } else {
      await toHuman(out.reason || "unclear");
    }
  } catch (e) {
    console.error("webhook error", e);
    await logNeedsTeam({ waId, name, reason: "agent-error", lastMsg: text }).catch(() => {}); // the lead may be waiting: tell the team
  } finally { await lock.release(); }
  return ok();
};
