import "./today.mjs"; // L174: every Claude call is told today's date
// The operator: Claude reads the whole situation and decides what to do. Code only guards.
//  - routeMessage:  a message that is not part of the question flow (first contact, vendors, thanks, small questions).
//  - ownerCommand:  an order from you or your team on WhatsApp ("agent, resend the vendor link to Tanmay").
//  - reviewChat:    the hourly supervisor looking at a chat that nobody answered.
// Claude can only act through the tools below. It cannot write a price, a link of its own, or a promise: every reply it writes is
// checked in code (safeReply) and anything that fails the check goes to your team instead. Set OPERATOR_MODE=off to switch it all off.
import { vendorWelcome } from "./rules.mjs";
import { hardMoney, isPriceQuestion, contactReply, TEAM_CALL_NUMBER } from "./facts.mjs";
import { claudeSaw } from "./readgate.mjs";
import { offerSummary } from "./offer.mjs";

const MODEL = () => process.env.CLAUDE_MODEL || "claude-sonnet-5-5";
export const operatorOn = () => String(process.env.OPERATOR_MODE || "on").trim().toLowerCase() !== "off";

const SITE = "https://saffroncollective.in";
const vendorLink = () => process.env.VENDOR_SIGNUP_URL || "";

// ---------- Claude with tools ----------
export async function callTools({ system, messages, tools, maxTokens = 700, chat, timeoutMs = 0 }) {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  try {
    // This model does not accept a forced tool choice (tool_choice "any" gives a 400), so Claude is told in the prompt to call exactly one tool.
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL(), max_tokens: Math.max(maxTokens, 1000), system, messages, tools, tool_choice: { type: "auto" } }),
      ...(timeoutMs > 0 ? { signal: AbortSignal.timeout(timeoutMs) } : {}), // the pre-send check has a budget (L99); other callers run in background functions and wait as long as they need
    });
    if (!res.ok) { console.error("operator: Claude API", res.status, String(await res.text().catch(() => "")).slice(0, 300)); return null; }
    const body = await res.json();
    claudeSaw(chat); // Claude was handed this chat and answered (lib/readgate.mjs)
    const calls = (body.content || []).filter((b) => b.type === "tool_use").map((b) => ({ name: b.name, input: b.input || {} }));
    // So a blocked message can be explained from the logs: why the reply was empty (L76: Niraj and Paavni's pre-send check came back empty every time).
    if (!calls.length) console.error("operator: Claude gave no tool call; stop_reason=" + body.stop_reason + " blocks=" + (body.content || []).map((b) => b.type).join(",") + " output_tokens=" + (body.usage?.output_tokens ?? "?") + " it said:", String((body.content || []).map((b) => b.text || "").join(" ")).slice(0, 200));
    return calls.length ? calls : null;
  } catch (e) { console.error("operator:", e.message); return null; }
}

// ---------- The guard: what Claude's own words may never contain ----------
const MONEY = /₹|\brs\.?\s?\d|\binr\b|\d[\d,.]*\s?(k|lakhs?|lacs?|crores?)\b|\bdiscounts?\b/i;
const PROMISE = /\b(guarantee[sd]?|we (are|will be) available|you are booked|your booking is|confirmed your|we have blocked|date is (held|reserved))\b/i;
export function safeReply(text, { extraLinks = [] } = {}) {
  const t = String(text ?? "").trim();
  if (!t) return { ok: false, why: "empty" };
  if (t.length > 700) return { ok: false, why: "too long" };
  if (MONEY.test(t)) return { ok: false, why: "money language" };
  if (PROMISE.test(t)) return { ok: false, why: "promise" };
  const allowed = [SITE, vendorLink(), ...extraLinks].filter(Boolean);
  const bad = (t.match(/https?:\/\/[^\s)]+/g) || []).find((u) => !allowed.some((a) => u.startsWith(a)));
  if (bad) return { ok: false, why: "link not ours" };
  return { ok: true, text: t };
}

// ---------- What Claude is told about us ----------
const FACTS = `ABOUT US
Saffron Collective is the client-facing name of Saffron Events, a luxury wedding and event planning firm in Gurugram (Golf Course Extension Road), serving Delhi NCR, pan-India and destination weddings (Jaipur, Udaipur, Goa and more).
Services: full wedding planning, partial planning, wedding day coordination, décor and styling (we have an in-house décor unit), destination weddings. We also keep a network of vendors (photographers, caterers, florists, rental and furniture suppliers and so on) who register on our vendor portal.
Founders walk clients through scope and pricing on a short call. Pricing is never quoted by you; if someone asks for prices use the answer_price_question tool, which sends our fixed wording.
Our team's phone number, which anyone may have: ${TEAM_CALL_NUMBER}. If someone asks for our phone or contact number, or how to reach us, use the share_our_number tool: never say you have passed that request to the team.
Website: ${SITE}`;

const STYLE = `HOW YOU WRITE
- Warm, polished, human. Like a senior planner at a luxury firm texting on WhatsApp or Instagram, never like a form or a bot.
- SHORT. At most three short sentences, and at most one question. People get overwhelmed by long messages.
- Reply in the language they wrote in (English, Hindi, Hinglish). At most one emoji (🌼).
- Use their first name only if you are sure it is a person's first name (from the message or profile). Never "Hello Dr".
- Use what they actually told you. Never ask for something they already said. Never repeat what the chat already shows.
- Never state or hint at a price, fee, discount, date availability, or promise anything. Never invent facts, venues, people or links. Never write a link yourself.
- Someone asking for a job, sharing a CV or resume, or asking about openings or careers is not a vendor and not a client: use acknowledge_job_seeker. Never send the sign-up link and never ask about an event.
- Someone who says they have joined or moved to a business (a hotel, resort, venue, property) and offers to stay in touch ("I have recently joined X, feel free to connect for any requirement") is introducing themselves, not offering a service. The business is very likely already in our vendor list. Use acknowledge_introduction: never send the sign-up link, never ask what they offer.
- A vendor who already received our sign-up link and then only shares an introduction, their name, a number, photos, reels, a portfolio or says hello or thanks: use stay_quiet. The link is already in the chat; do not thank them again and do not remind them again. Reply only if they ask a real question, and answer it briefly; if you cannot, hand to the team.
- A business or professional (an event manager, planner, agency, company, brand) who wants to hire, rent or buy something from us for THEIR OWN event or client (furniture or décor on rent, supplies, production), or who offers a collaboration or to promote us, is a business enquiry, not a client and not a vendor: use acknowledge_business_enquiry. Never ask the client questions, never offer call times, never say the Founders will answer on a call.
- Never repeat or rephrase something we already said in this chat.
- Never say "a member of our team will get back to you" unless you truly cannot do better. A vendor who introduces themselves needs the vendor welcome, not a hold message.`;

const toolDef = (name, description, properties = {}, required = []) => ({ name, description, input_schema: { type: "object", properties, required } });
const str = (description) => ({ type: "string", description });

// ---------- 1. Routing one incoming message ----------
const ROUTE_TOOLS = [
  toolDef("start_client_questions", "The writer is a person planning their own wedding or event (or asking about our services as a client). Our standard conversation takes over: it greets them, answers what they asked, and asks one question at a time."),
  toolDef("send_vendor_welcome", "The writer is a business or freelancer offering services, rentals, products, a venue, or sharing a catalogue or portfolio (or an existing vendor asking how to join). Not for someone asking for a job or sharing a CV (that is acknowledge_job_seeker). Not for someone who only says they have joined a business or taken a new role there: that is acknowledge_introduction. Greets them and sends our vendor sign-up link.", {
    name: str("Their first name if they gave it, else empty"), business: str("Their business name as they wrote it, else empty"),
  }),
  toolDef("acknowledge_job_seeker", "The writer is asking for a job, sharing a CV or resume, or asking about openings and careers at Saffron. They are not offering a service and not asking for one. A fixed thank-you is sent and the team is told. Never use send_vendor_welcome for this.", { name: str("Their first name if they gave it, else empty") }),
  toolDef("acknowledge_introduction", "A person from a business (a venue, hotel, resort, property, company) introduces THEMSELVES: they have joined it or taken a new role there, and say to stay in touch or to contact them for any requirement. They are not offering a service for us to onboard and are not asking for anything. The business is usually one we already work with, so no sign-up link is sent: only a short thank-you, and the team is told to update the vendor record. Use this instead of send_vendor_welcome for such a message.", {
    name: str("Their first name if they gave it, else empty"), business: str("The business they joined, as they wrote it, else empty"),
  }),
  toolDef("acknowledge_business_enquiry", "The writer is a business or professional (an event manager, planner, agency, company, brand) who wants to hire, rent or buy something from us for THEIR OWN event or client, for example furniture or decor on rent, supplies or production, or who proposes a collaboration or to promote us. They are not planning their own wedding or event with us (that is start_client_questions) and not offering us a service (that is send_vendor_welcome). Our client questions, call times and pricing are NOT used. A fixed reply thanks them, asks for the details of their event, says the team will get back as soon as possible and gives a number to call, and the team is told.", { name: str("Their first name if they gave it, else empty"), ask: str("ONE short question asking only for the event details they have NOT given yet (what they need and how many, the venue or city, the date), written in their language. Empty if they already gave all of it. Never ask for something they already said.") }),
  toolDef("ask_how_to_help", "We cannot tell yet what they want: they could be a client planning an event or a vendor/business, and their message does not say (for example 'how can I connect', 'need info', 'interested', a reply to an ad with no detail). Sends our fixed welcome that asks how we can help. Use this instead of writing your own question."),
  toolDef("reply", "Send a short written reply yourself: for thanks, a vendor follow-up, or a simple question you can answer from ABOUT US. Never prices, availability, promises or links.", { text: str("The message to send") }, ["text"]),
  toolDef("share_our_number", "They ask for our phone number, our contact number or how to reach us (a client, a vendor, anyone). Sends our team's published number. Use this, never hand_to_team, for that ask."),
  toolDef("answer_price_question", "They asked about price, cost or packages. Sends our fixed pricing wording."),
  toolDef("hand_to_team", "A person on the team must handle this: money or discounts, existing clients, complaints, negotiations, anything you cannot safely answer. Also send a short holding message that fits the situation.", {
    reason: { type: "string", enum: ["money", "existing_client", "complaint", "unclear", "other"] },
    hold_text: str("A short, specific holding message that shows you read what they said"),
  }, ["reason"]),
  toolDef("stay_quiet", "Nothing should be sent (spam, an automated message, a plain acknowledgement that needs no reply).", { why: str("One short reason") }, ["why"]),
];

const clip = (s, n = 400) => String(s ?? "").slice(0, n);
const historyText = (history = []) => history.length
  ? history.slice(-12).map((m) => `${m.from === "customer" ? "THEM" : "US"}: ${clip(m.text, 300)}`).join("\n")
  : "(no earlier messages)";
const stateText = (s = {}, history = []) => [
  s.kind ? `We already know this contact as: ${s.kind}.` : "",
  s.stage ? `Conversation stage: ${s.stage}.` : "",
  s.greeted ? "They have already been greeted." : "",
  s.bookedCall ? `This person has a call booked with our Founders: ${s.bookedCall}. A message about not being able to join, attend, make it, or about timing is about THAT call (a client), never a vendor sign-up or a job enquiry.` : "",
  s.knownLead ? `This number is ALREADY A LEAD in our records${s.knownLead.source ? ` (from ${s.knownLead.source})` : ""}: ${Object.entries(s.knownLead).filter(([k, v]) => v && k !== "source").map(([k, v]) => `${k}=${v}`).join(", ") || "details not recorded"}. They are a client: any message about a call, joining, timing, their event or anything else is from a client. Never a vendor sign-up, never a job enquiry. If you are unsure what they want, reply to what they said or hand to the team; do not send the vendor link.` : "",
  s.fields && Object.keys(s.fields).length ? `Details already collected: ${Object.entries(s.fields).filter(([, v]) => v && v !== "Pending").map(([k, v]) => `${k}=${v}`).join(", ")}` : "",
].filter(Boolean).join("\n") || (history.some((m) => m.from !== "customer")
  ? "We wrote to them first (see the chat so far). Their message is most likely the answer to our last message: read the chat before deciding, and never treat them as a stranger."
  : "A contact we have not spoken to before.");

// Returns one of: {kind:"client"} {kind:"open"} {kind:"vendor",name,business} {kind:"reply",text} {kind:"price"} {kind:"handover",reason,hold} {kind:"quiet"} or null (could not decide: use the old rules).
export async function routeMessage({ channel, profileName = "", text, history = [], state = {} }) {
  const calls = await callTools({
    system: `You are the operator at the front desk of Saffron Collective. A message has come in on ${channel}. Decide what to do with it by calling exactly one tool.\n\n${FACTS}\n\n${STYLE}`,
    messages: [{ role: "user", content: `Profile name: ${profileName || "unknown"}\n\nWhat we know:\n${stateText(state, history)}\n\nChat so far:\n${historyText(history)}\n\nTHEIR NEW MESSAGE:\n${clip(text, 1500)}` }],
    tools: ROUTE_TOOLS,
    chat: history,
  });
  const c = calls?.[0];
  if (!c) return null;
  const i = c.input;
  switch (c.name) {
    case "start_client_questions": return { kind: "client" };
    case "ask_how_to_help": return { kind: "open" };
    case "acknowledge_business_enquiry": { const a = clip(i.ask, 240).trim(); const v = a ? safeReply(a) : { ok: false }; return { kind: "business", name: tidyName(i.name), ask: v.ok && (v.text.match(/\?/g) || []).length <= 1 && !/https?:\/\//.test(v.text) ? v.text : "" }; }
    case "acknowledge_job_seeker": return { kind: "job", name: tidyName(i.name) };
    case "acknowledge_introduction": return { kind: "intro", name: tidyName(i.name), business: tidyBusiness(i.business) };
    case "send_vendor_welcome": return { kind: "vendor", name: tidyName(i.name), business: tidyBusiness(i.business) };
    case "share_our_number": return { kind: "reply", text: contactReply() };
    case "answer_price_question": return { kind: "price" };
    case "stay_quiet": return { kind: "quiet", why: clip(i.why, 100) };
    case "reply": {
      const v = safeReply(i.text);
      return v.ok ? { kind: "reply", text: v.text } : { kind: "handover", reason: "unclear", hold: "", rejected: v.why };
    }
    case "hand_to_team": {
      // "Money" needs money in their words (a price, payment, discount, availability). A lead answering our own question ("dates not finalized") is not one:
      // our questions carry on instead of a hand-over (Kapil, L33).
      if (i.reason === "money" && history.some((m) => m.from !== "customer") && !(hardMoney(text) || isPriceQuestion(text) || /\b(available|availability|book|booking)\b/i.test(text))) return { kind: "client" };
      const v = i.hold_text ? safeReply(i.hold_text) : { ok: false };
      return { kind: "handover", reason: i.reason || "unclear", hold: v.ok ? v.text : "" };
    }
    default: return null;
  }
}
export const tidyName = (v) => String(v ?? "").replace(/[^\p{L}\p{M}'’-]/gu, " ").trim().split(/\s+/)[0].slice(0, 20);
export const tidyBusiness = (v) => String(v ?? "").replace(/[^\p{L}\p{M}\p{N} .&'’()-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 40);

// ---------- 2. Orders from you and your team ----------
export const COMMAND_PREFIX = /^\s*(agent|claude)\b\s*[,:\-–]?\s*/i;
export const isOwner = (waId) => {
  const digits = (v) => String(v || "").replace(/\D/g, "");
  const list = [process.env.OWNER_NUMBER, process.env.TEAM_ALERT_NUMBER, ...(process.env.OPERATOR_NUMBERS || "").split(",")].map(digits).filter(Boolean);
  const w = digits(waId);
  return Boolean(w) && list.some((n) => n === w || (n.length >= 10 && w.length >= 10 && n.slice(-10) === w.slice(-10)));
};

const OWNER_TOOLS = [
  toolDef("send_vendor_link", "Send the vendor welcome and sign-up link to a contact.", { to: str("Their WhatsApp number (digits) or their name as the owner said it") }, ["to"]),
  toolDef("send_message", "Send a WhatsApp message to a contact, written by you from the owner's instruction and the chat so far. Warm and short, in the style described.", { to: str("Number or name"), text: str("The message to send") }, ["to", "text"]),
  toolDef("send_call_confirmation", "Send the approved WhatsApp call-confirmation message (their details and the call time) to a lead from Instagram whose call is booked or whose time was chosen. Use when the owner asks to confirm the call or send the call details on WhatsApp.", { to: str("Their name, Instagram handle or number"), number: str("Their WhatsApp number, only if the owner gave one in the order"), again: { type: "boolean", description: "true only if the owner asked to send it again" } }, ["to"]),
  toolDef("reoffer_call_times", "Message an Instagram lead whose call is not booked yet with a list of available times, so they can pick one (use when the owner asks to offer them call times, or to tell them the time they chose is taken). If the lead has already shared their details, this is the last step. The owner may also give a number or details the lead shared that were not saved.", { to: str("Their name, Instagram handle or number"), number: str("Their phone number, only if the owner gives one and none is saved"), occasion: str("Occasion, only if the owner states it, e.g. Wedding"), requirement: str("What they need, only if the owner states it, e.g. Planning, decor and execution"), note: str("One or two plain sentences to say before the times, only if the owner wants something said, for example the direct answer to the lead's question. Answer first, in simple words, no filler or compliments, no emoji, first person plural (we, our), no new promises"), apologise: { type: "boolean", description: "True when the owner asks to apologise for an earlier message or confusion before offering the times" } }, ["to"]),
  toolDef("correct_lead_details", "Correct what is saved about an Instagram lead (occasion, what they need, date, location, guests, number) when the owner says the saved details are wrong. Changes the lead's record, the sheet row and the booked call's calendar event.", { to: str("Their name, Instagram handle or number"), occasion: str("Correct occasion, e.g. Wedding"), requirement: str("What they need, e.g. Planning, decor and execution"), date: str("Event date as the owner states it"), location: str("City or venue"), guests: str("Guest count"), number: str("Phone number") }, ["to"]),
  toolDef("missed_call", "Tell the agent a booked Founders' call was MISSED (the lead did not pick up or join), so the agent follows up with them itself: first a question, then new times if they say yes. Use when the owner says a call was missed, not picked up or they could not connect.", { to: str("Their name or number") }, ["to"]),
  toolDef("show_chat", "Show the owner the recent chat with a contact and what the agent has done there.", { to: str("Number or name") }, ["to"]),
  toolDef("pause_agent", "Stop the agent answering a contact (a person will handle them).", { to: str("Number or name") }, ["to"]),
  toolDef("resume_agent", "Let the agent answer a contact again.", { to: str("Number or name") }, ["to"]),
  toolDef("answer_lead", "Release a chat the agent was holding back from and let the agent answer the lead's last unanswered message, written by the agent itself from the chat, as if it had just arrived. Use when the owner says answer, reply to, pick up or respond to a lead's message (not when the owner gives the exact words to send: that is send_message).", { to: str("Number or name") }, ["to"]),
  toolDef("book_call", "Book a Founders' call on the calendar for a WhatsApp lead, at a day and time the owner gives, and tell the lead. Use when the owner says book, schedule or fix a call for someone (for example: book Poorvi Tuesday 4 pm). Never invent the time: it must be in the order.", { to: str("Number or name"), when: str("The day and time exactly as the owner said it, e.g. Tuesday 4 pm or 16 Nov at 5:30 pm"), email: str("Their email, only if the owner gave it"), phone_call: { type: "boolean", description: "True only if the owner said it is a phone call, not a video call" }, no_message: { type: "boolean", description: "True only if the owner said not to message the lead" } }, ["to", "when"]),
  toolDef("catch_up", "Go back through recent chats (WhatsApp and Instagram) that the agent may have handled badly or never really answered, read each whole chat, and put things right. action \"preview\" reads the chats and shows the owner who and exactly what would be sent, sending nothing. action \"send\" sends what the last preview showed (only after the owner says to send). Use when the owner says catch up, follow up on the corrected chats, reach out to the pending conversations, or fix the chats we got wrong.", { action: { type: "string", enum: ["preview", "send"], description: "preview unless the owner clearly says send" }, scope: { type: "string", enum: ["all", "whatsapp", "instagram"], description: "all unless the owner names one channel" }, skip: { type: "array", items: { type: "string" }, description: "names the owner wants left out (for send)" } }, ["action"]),
  toolDef("set_offer", "Set the offer we are advertising right now (for example the venue the ads are about) so the agent shares it with the leads it applies to. text = the exact words to share with those leads, as the owner gave them (keep their facts and figures exactly; do not add or invent anything; no name of the place unless the owner wants it); when = who it applies to, in plain words (for example: asks about a venue or a haveli, saw a venue we shared, or is looking in or around Jaipur). Use when the owner says to set, change, replace or update the offer, the ad details or the venue details. Replaces the previous offer.", { text: str("The exact words to share with a lead"), when: str("Who it applies to, in plain words") }, ["text", "when"]),
  toolDef("show_offer", "Show the owner the offer the agent is sharing right now and who it applies to.", {}, []),
  toolDef("clear_offer", "Stop sharing the current offer (the ad is over or changed). The agent carries on as usual. Use when the owner says to remove, stop, switch off or clear the offer, the ad details or the venue details.", {}, []),
  toolDef("tell_owner", "Just answer the owner in text: a question, a clarification you need, or when you cannot do what was asked.", { text: str("Your message to the owner") }, ["text"]),
];

// deps: { find(query) -> [{waId,name}], history(waId) -> msgs, send(waId,text), setFlags(waId,patch), now() }
export async function ownerCommand({ text, deps }) {
  const cmd = String(text).replace(COMMAND_PREFIX, "").trim();
  if (!cmd) return "Tell me what to do, for example: agent, resend the vendor link to Tanmay.";
  const calls = await callTools({
    system: `You are the operator of Saffron Collective's WhatsApp agent. The owner or a team member is giving you an order by message. Do exactly what they ask using one tool; if the order is unclear or the contact cannot be identified, use tell_owner and ask one short question. You can message WhatsApp contacts, and for leads who came from Instagram you can send the WhatsApp call confirmation.\n\n${FACTS}\n\n${STYLE}`,
    messages: [{ role: "user", content: `ORDER: ${clip(cmd, 1200)}` }],
    tools: OWNER_TOOLS,
    maxTokens: 900,
  });
  const c = calls?.[0];
  if (!c) return "I could not work out what to do just now. Please say it again, or check that the Claude key is working.";
  const i = c.input;
  if (c.name === "tell_owner") return clip(i.text, 900);

  if (c.name === "catch_up") {
    if (!deps.catchUp) return "I cannot do that from here.";
    if (i.action === "send") {
      const plan = await deps.catchUp.load();
      if (!plan?.items?.length || Date.now() - plan.at > 12 * 3600_000) return "There is no fresh preview to send. Say \"agent, catch up\" first and I will show you what I would write.";
      return deps.catchUp.send(plan, Array.isArray(i.skip) ? i.skip : []);
    }
    return (await deps.catchUp.plan(["whatsapp", "instagram"].includes(i.scope) ? i.scope : "all")).text;
  }

  if (c.name === "set_offer" || c.name === "show_offer" || c.name === "clear_offer") {
    if (!deps.offer) return "I cannot do that from here.";
    if (c.name === "show_offer") return offerSummary(await deps.offer.get());
    if (c.name === "clear_offer") { const r = await deps.offer.clear(); return r.had ? "Done. The agent has stopped sharing the offer and carries on as usual." : "There was no offer set."; }
    const r = await deps.offer.set({ text: i.text, when: i.when });
    return r.ok ? `Done. From the next message, the agent shares exactly this with leads it applies to:\n\n${r.offer.text}\n\nApplies to: ${r.offer.when}` : `I did not save it: ${r.why}.`;
  }
  if (c.name === "missed_call") return missedCall(i, deps);
  if (c.name === "send_call_confirmation") return callConfirmation(i, deps);
  if (c.name === "reoffer_call_times") return reofferTimes(i, deps);
  if (c.name === "correct_lead_details") return correctDetails(i, deps);

  const found = await deps.find(String(i.to || ""));
  if (!found.length) return `I could not find "${clip(i.to, 40)}" in the chats I know. Send me their number with the country code.`;
  if (found.length > 1) return `More than one match for "${clip(i.to, 40)}": ${found.slice(0, 4).map((f) => `${f.name || "no name"} (+${f.waId})`).join(", ")}. Which one?`;
  const who = found[0], label = `${who.name || "contact"} (+${who.waId})`;

  if (c.name === "answer_lead") {
    if (!deps.answerLast) return "I cannot do that from here.";
    const r = await deps.answerLast(who.waId);
    if (r.ok && r.reopened) return `Done. ${label}'s 24-hour window had closed, so I sent the approved check-in message. When they reply, the agent answers in the context of the chat ("${clip(r.text, 100)}" is still waiting).`;
    return r.ok ? `Done. ${label} is released and the agent is answering their message now ("${clip(r.text, 100)}"). It reads the chat first, as always.` : `I did not answer ${label}: ${r.why}`;
  }
  if (c.name === "book_call") {
    if (!deps.bookFor) return "I cannot book calls from here.";
    const r = await deps.bookFor(who, { when: clip(i.when, 80), email: clip(i.email, 80), phone: Boolean(i.phone_call), tell: !i.no_message });
    return r.ok ? `Done. The call with ${label} is booked for ${r.label}${r.meetLink ? " with a Meet link" : ""}; ${r.told}.` : `I did not book it for ${label}: ${r.why}`;
  }
  if (c.name === "pause_agent") { await deps.setFlags(who.waId, { esc: true }); return `Done. The agent will stay out of the chat with ${label}.`; }
  if (c.name === "resume_agent") { await deps.setFlags(who.waId, { esc: false, humanSpoke: false }); return `Done. The agent will answer ${label} again.`; }
  if (c.name === "show_chat") {
    const msgs = (await deps.history(who.waId)) || [];
    if (!msgs.length) return `I could not read the chat with ${label}.`;
    return `Chat with ${label}:\n\n${msgs.slice(-8).map((m) => `${m.from === "customer" ? "Them" : "Us"}: ${clip(m.text, 200)}`).join("\n")}`;
  }
  let message = "";
  if (c.name === "send_vendor_link") {
    if (!vendorLink()) return "The vendor sign-up link is not set in Netlify (VENDOR_SIGNUP_URL), so I cannot send it.";
    message = vendorWelcome({ name: tidyName(who.name) });
  } else if (c.name === "send_message") {
    const v = safeReply(i.text, { extraLinks: [] });
    if (!v.ok) return `I did not send it, because the message I wrote broke a safety rule (${v.why}). Tell me the exact wording and I will send that.`;
    message = v.text;
  } else return "I could not do that.";
  if (deps.windowClosed && (await deps.windowClosed(who.waId))) return `Their 24-hour WhatsApp window with ${label} has closed, so a free message cannot be sent. A template message is needed.`;
  try { await deps.send(who.waId, message); } catch (e) { return `The message to ${label} did not go through: ${clip(e.message, 120)}`; }
  return `Sent to ${label}:\n\n${message}`;
}

// "Send the call confirmation to Darshika": the approved template goes to the number we hold (or the one the owner gave), once.
async function callConfirmation(i, deps) {
  if (!deps.findCalls || !deps.sendCallConfirmation) return "I cannot send call confirmations from here.";
  const found = await deps.findCalls(String(i.to || ""));
  if (!found.length) return `I could not find a call for "${clip(i.to, 40)}" among the Instagram chats I know. Send me their name as it shows on Instagram, or their number.`;
  if (found.length > 1) return `More than one match for "${clip(i.to, 40)}": ${found.slice(0, 4).map((f) => `${f.name || f.username || "no name"}${f.number ? ` (+${f.number})` : ""}`).join(", ")}. Which one?`;
  const m = { ...found[0] };
  const label = m.name || (m.username ? `@${m.username}` : "this lead");
  if (!m.label) return `${label} has not chosen a call time yet, so there is nothing to confirm.`;
  if (m.past) return `The call time for ${label} (${m.label}) has already passed, so I did not send it.`;
  const given = String(i.number || "").replace(/\D/g, "");
  if (given) m.number = given.length === 10 ? `91${given}` : given;
  if (m.sent && !i.again) return `The call confirmation was already sent to ${label}. Say "send it again" if you want it repeated.`;
  if (!m.number) return `I do not have a WhatsApp number for ${label}. Send it with the country code and I will send the confirmation.`;
  try { await deps.sendCallConfirmation(m); } catch (e) { return `The call confirmation to ${label} did not go through: ${clip(e.message, 140)}`; }
  return `Done. The call confirmation for ${m.label} went to ${label} on WhatsApp (+${m.number}).`;
}

// "Nikunj did not pick up": the booked call is marked missed and the follow-up job (netlify/functions/missed-calls.mjs) writes to them. Nothing is sent from here.
async function missedCall(i, deps) {
  if (!deps.findBookedCalls || !deps.flagMissed) return "I cannot mark missed calls from here.";
  const found = await deps.findBookedCalls(String(i.to || ""));
  if (!found.length) return `I could not find a booked call for "${clip(i.to, 40)}". Calls are remembered for 8 days after they are booked. Send me their name as it was booked, or their number.`;
  if (found.length > 1) return `More than one call matches "${clip(i.to, 40)}": ${found.slice(0, 4).map((f) => `${f.name || "no name"} (${f.label}${f.waId ? `, +${f.waId}` : ""})`).join(", ")}. Which one?`;
  const call = found[0];
  const label = call.name || "this lead";
  if (!call.waId) return `I have no WhatsApp number for ${label}, so I cannot message them. Send me the number with the country code.`;
  if (call.start > Date.now()) return `The call with ${label} (${call.label}) has not happened yet.`;
  if (call.follow?.step) return `I am already following up with ${label} about this call (message ${call.follow.step} of 3 went out).`;
  try { await deps.flagMissed(call); } catch (e) { return `I could not mark it: ${clip(e.message, 140)}`; }
  return `Done. The call with ${label} (${call.label}) is marked missed. I will ask them if they would like a different time (9 am to 8 pm IST), and share new times once they say yes.`;
}

// "Tell Hritika her time is taken and offer new ones": the lead's chat goes back to choosing a time, and the new list is sent to her on Instagram.
async function reofferTimes(i, deps) {
  if (!deps.findCalls || !deps.reofferTimes) return "I cannot offer new times from here.";
  const found = await deps.findCalls(String(i.to || ""));
  if (!found.length) return `I could not find "${clip(i.to, 40)}" among the Instagram chats I know. Send me their name as it shows on Instagram, or their number.`;
  if (found.length > 1) return `More than one match for "${clip(i.to, 40)}": ${found.slice(0, 4).map((f) => `${f.name || f.username || "no name"}${f.number ? ` (+${f.number})` : ""}`).join(", ")}. Which one?`;
  const m = found[0];
  const label = m.name || (m.username ? `@${m.username}` : "this lead");
  if (m.q?.callBooked?.eventId) return `${label} already has a booked call (${m.q.callBooked.label || "time confirmed"}). To move it, ask them or tell me the new time.`;
  try {
    const r = await deps.reofferTimes(m, { number: i.number, occasion: i.occasion, requirement: i.requirement, apologise: Boolean(i.apologise), note: i.note ? clip(i.note, 400) : "" });
    return r?.note || `Done. I sent ${label} a fresh list of times on Instagram.`;
  } catch (e) { return `The message to ${label} did not go through: ${clip(e.message, 160)}`; }
}

// "Meghna's occasion is Wedding and she needs planning, decor and execution": fixes what is saved about her everywhere.
async function correctDetails(i, deps) {
  if (!deps.findCalls || !deps.correctLead) return "I cannot correct lead details from here.";
  const given = Object.fromEntries(["occasion", "requirement", "date", "location", "guests", "number"].filter((k) => i[k]).map((k) => [k, clip(i[k], 80)]));
  if (!Object.keys(given).length) return "Tell me what to change, for example: the occasion is Wedding.";
  const found = await deps.findCalls(String(i.to || ""));
  if (!found.length) return `I could not find "${clip(i.to, 40)}" among the Instagram chats I know. Send me their name as it shows on Instagram, or their number.`;
  if (found.length > 1) return `More than one match for "${clip(i.to, 40)}": ${found.slice(0, 4).map((f) => `${f.name || f.username || "no name"}${f.number ? ` (+${f.number})` : ""}`).join(", ")}. Which one?`;
  try { return (await deps.correctLead(found[0], given))?.note || "Done."; } catch (e) { return `The correction did not go through: ${clip(e.message, 160)}`; }
}

// ---------- The vendor welcome lives in rules.mjs ----------
export { vendorWelcome, FACTS, STYLE, toolDef, str, clip, historyText, stateText };

// ---------- 3. The hourly supervisor looks at one unanswered chat ----------
const REVIEW_TOOLS = [
  toolDef("acknowledge_job_seeker", "They are asking for a job or sharing a CV. Sends a fixed thank-you with no link. Use this, never send_vendor_welcome, for a job seeker.", { name: str("First name if known") }),
  toolDef("send_vendor_welcome", "They are a vendor and never got the sign-up link. Sends the welcome with the link.", { name: str("First name if known"), business: str("Business name if known") }),
  toolDef("reply", "Send a short reply that answers their last message in context (never prices, availability, promises or links).", { text: str("The message to send") }, ["text"]),
  toolDef("flag_for_team", "A person needs to look at this chat.", { why: str("One short reason for the team") }, ["why"]),
  toolDef("nothing_needed", "The chat is fine: it was answered, or needs no answer.", { why: str("One short reason") }, ["why"]),
];
// Returns {kind: "vendor"|"reply"|"flag"|"fine", ...} or null.
export async function reviewChat({ channel = "WhatsApp", profileName = "", history = [], state = {} }) {
  const calls = await callTools({
    system: `You are the supervisor of Saffron Collective's front desk. Look at this chat, where the latest message from the person has not been answered. Decide the best next step and call exactly one tool. Fix it yourself only when it is clearly safe and obviously right; otherwise flag it for the team.\n\n${FACTS}\n\n${STYLE}`,
    messages: [{ role: "user", content: `Channel: ${channel}\nProfile name: ${profileName || "unknown"}\n\nWhat we know:\n${stateText(state, history)}\n\nChat so far (oldest first):\n${historyText(history)}` }],
    tools: REVIEW_TOOLS,
    chat: history,
  });
  const c = calls?.[0];
  if (!c) return null;
  const i = c.input;
  if (c.name === "send_vendor_welcome") return { kind: "vendor", name: tidyName(i.name), business: tidyBusiness(i.business) };
  if (c.name === "acknowledge_job_seeker") return { kind: "job", name: tidyName(i.name) };
  if (c.name === "reply") { const v = safeReply(i.text); return v.ok ? { kind: "reply", text: v.text } : { kind: "flag", why: `Draft reply was blocked (${v.why})` }; }
  if (c.name === "flag_for_team") return { kind: "flag", why: clip(i.why, 160) };
  return { kind: "fine", why: clip(i.why, 100) };
}
