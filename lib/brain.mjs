import "./today.mjs"; // L174: every Claude call is told today's date
// The brain (docs/LESSONS.md L128). ONE Claude call per inbound message reads the WHOLE chat and writes the reply: it answers what the lead said or asked first,
// then asks at most one next question. The code does not decide what to say; it only checks what Claude wrote:
//   - facts (prices, inclusions, the budget answer) come from lib/facts.mjs, never from Claude's own words;
//   - every detail Claude says the lead gave must be found in the lead's own words (grounded);
//   - the next question is the next missing detail in our order (the Instagram order of L58), worded by Claude, checked, with a fixed fallback;
//   - anything that is not an ordinary answer (a call to book, a complaint, an unclear number) goes back to the old path, which keeps its own rules.
// Off by default. BRAIN_MODE = off | shadow (runs and logs, sends nothing of its own) | on. BRAIN_CHANNELS = instagram (default), whatsapp or both.
import { contactReply, SERVICE_FACTS, BUDGET_FACTS, checkFlowAnswer, refuses, NEVER_REFUSE, priceAnswer, inclusionsAnswer, PACKAGE_CLARIFY, HOLD_QUESTION } from "./facts.mjs";
import { ORDER, orderOf, pendingQuestion, confirmText, normalizeRequirement, cleanOccasion, normalizeDate, closeResult } from "./qualify.mjs";
import { welcomeText } from "./leadfields.mjs";
import { detectLang } from "./lang.mjs";
import { parseModelJson, textOf, draftBudgetAnswer } from "./claude.mjs";
import { claudeSaw } from "./readgate.mjs";

const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";
export const BRAIN_TOPICS = ["none", "service_question", "price", "inclusions", "total_budget", "within_budget", "package", "offer", "contact"];
export const NUMBER_NOTE = "Note: Please include the country code if it is outside India.";
export const MAX_ASKS = 2; // a detail asked twice and still not given is let go (ask once, never insist: the second ask is only for a message that sidestepped it)
const PLACEHOLDER = /^(|none|null|n\/a|na|unknown|not shared|not provided|pending|not sure|tbd|undecided|-+)$/i;

export function brainMode(channel, env = process.env) {
  const m = String(env.BRAIN_MODE || "off").toLowerCase();
  if (m !== "shadow" && m !== "on") return "off";
  const channels = String(env.BRAIN_CHANNELS || "instagram").toLowerCase().split(/[\s,]+/).filter(Boolean);
  return channels.includes(String(channel || "").toLowerCase()) ? m : "off";
}

const clip = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const lineOf = (m) => `${m.from === "customer" ? "THEM" : "US"}: ${clip(m.text, 500)}`;
// Everything the lead has said in this chat, newest message included: the only place a detail may come from.
export const leadWords = (history = [], text = "") => [...(history || []).filter((m) => m.from === "customer").map((m) => String(m.text || "")), String(text || "")].join("\n");

// The Instagram order (L58): the number comes after the first easy question. A chat with no numAfter yet and no number held gets it now, as the first reply does.
export const primed = (s) => (s.channel === "instagram" && !s.numAfter && !hasValue(s.fields?.number) && (s.stage || "new") === "new" ? { ...s, numAfter: ORDER.find((k) => !hasValue(s.fields?.[k])) || "" } : s);
// Which of the details are still missing, in the order we ask them (the Instagram number comes after the first easy question).
export const missingNow = (s) => orderOf(s).filter((k) => !hasValue(s.fields?.[k]) && !(s.brainSkip || {})[k] && !(k === "requirement" && s.serviceAsked));
const hasValue = (v) => Boolean(v) && !/^(pending|not shared|not provided|shared in this chat)$/i.test(String(v));

const MEANS = {
  occasion: "wedding, engagement, reception, birthday, corporate...",
  date: "the date or approximate month of the event",
  location: "the city or destination",
  guests: "the rough number of guests",
  requirement: "what they want from us: full planning, decoration only, or both",
  number: "their mobile number, so our Founders can share the right details",
};

const BRAIN_BASE = (offerNote) => `You are a warm, polished planner at Saffron Collective (luxury wedding and event planning, Gurugram) writing back to a lead on Instagram or WhatsApp. You get the REAL chat (oldest first), what we already hold about the lead, which details are still missing, and the lead's newest message.

Read the WHOLE chat first, then the newest message. Understand what the person means before you write. Then write the reply the way a thoughtful person would:
1. Answer or acknowledge what THEY just said or asked, first, in your own words, in 1 to 3 short sentences. If they asked a question, answer THAT question. If nothing needs an answer, keep it to one short warm line or leave it empty. Never add filler such as "Noted, thank you!" after you have answered a question.
2. Then ask at most ONE next question: the first detail in "Still missing" that their newest message does not already give, in your own words. Never ask for something they have already told us anywhere in the chat. If they ignored our last question you may ask it once more, gently and in different words; after that, move on.
3. Pick the "topic" of their message so the code can attach our published facts: price (they ask our fee or package prices), inclusions (what a package includes), total_budget (the total cost of a wedding), within_budget (can it be done within a budget), package (they ask for "package details" without saying which, and we have not yet asked which; if their message ANSWERS a question we asked, such as "Entire wedding package" after we asked which package, the topic is none), service_question (a simple question our FACTS answer in full), none (they gave details, said hello or thanked us), offer (see THE CURRENT OFFER, only when one is described below). When topic is price, inclusions, total_budget, within_budget, package or offer, leave "answer" empty: the code adds our published words.
4. For service_question use ONLY these FACTS. If they do not fully answer it (a price, a date, availability, a discount, a specific venue or vendor, a promise, a complaint, anything you are not sure of) set "answer" to exactly HANDOVER.
${SERVICE_FACTS}

"fields": only details the lead has STATED themselves, in their own words, anywhere in the chat, in the form they gave them. Never infer or guess. Use "" for anything not stated. Set "corrects" true only if they are changing a detail we already hold.
${NEVER_REFUSE}
If they ask for a cost, package, minimum spend or special arrangement that the FACTS and the code's published words do not cover (a café, food, a small gathering, anything unusual), set "answer" to exactly HANDOVER: our Founders answer it on the call. Do not say we do not offer it.
In your question you may fold ONE related missing detail into the same single sentence when it flows ("What date are you planning it for, and in which city?"), and instead of the full-planning-or-decor wording you may ask what kind of decor or styling they have in mind and whether they have any references ("What kind of decor are you looking for, and do you have any references?").
${offerNote}
"route": "reply" for an ordinary message. Use "old_path" if they ask to talk, book or reschedule a call, if they are upset or complaining, if they say stop, if they write about a job or about being a vendor, or if you cannot tell what they want. The code then handles it.
"topic": "contact" when they ask for OUR phone number, contact number or how to reach us (leave "answer" empty: the code gives our published number; never say we will pass the request to the team).
"number_declined": true only if they said they do not want to share their number here.
"closing": true only if their newest message tells us they do not need or want our services, are not interested, wrote to the wrong page, or say goodbye for good. A thank-you, an answer to our question or a question is NOT closing. When closing is true, "answer" is the same warm reply you would write anyway (1 to 3 short sentences that acknowledge or answer what they said), with no question and nothing to sell, and "question" is empty.

RULES for what you write: no greeting and no sign-off (a welcome is added by the code when we have not yet said hello); at most one emoji and usually none; no links; no prices, amounts, dates, times or promises of your own; never promise a callback time; never say we are available or booked; reply in their language (English, Hindi or Hinglish). The question must be a single sentence ending in one question mark.

Output ONLY this JSON:
{"route":"reply|old_path","read":"one sentence: what the lead said or wants","topic":"none|service_question|price|inclusions|total_budget|within_budget|package|offer|contact","answer":"","fields":{"occasion":"","date":"","location":"","guests":"","requirement":""},"corrects":false,"number_declined":false,"closing":false,"question":""}`;

// The offer we are advertising now (lib/offer.mjs, set by the owner, never in the code). Only when one is set does Claude get the "offer" topic.
export const offerNote = (offer) => offer?.text ? `THE CURRENT OFFER: we are advertising something right now. Set the topic to "offer" when the lead ${offer.when}. Leave "answer" empty: the code adds our published words about it and asks them for their details. Never name it, never describe it in your own words, never say who owns it, never deny that we have it. If they ask who owns it or whether it is ours, set "answer" to exactly HANDOVER. Then ask the next missing detail as usual.` : "";
export const brainSystem = (offer = null) => BRAIN_BASE(offerNote(offer));
export const BRAIN_SYSTEM = brainSystem(null);

export function brainPrompt({ name = "", channel = "instagram", history = [], text = "", s = {}, missing = [], firstTouch = false }) {
  const held = ["number", ...ORDER].filter((k) => hasValue(s.fields?.[k])).map((k) => `${k}: ${clip(s.fields[k], 80)}`).join("; ") || "nothing yet";
  const list = [...(history || [])];
  const last = list.at(-1);
  if (last && last.from === "customer" && clip(last.text, 500) === clip(text, 500)) list.pop(); // the newest message is shown once, below
  const chat = list.slice(-30).map(lineOf).join("\n") || "(no earlier messages)";
  const pend = s.asked ? pendingQuestion(s) : "";
  return `Channel: ${channel}\nLead's name: ${clip(name, 40) || "unknown"}\n${firstTouch ? "This is their first message to us.\n" : ""}What we already hold: ${held}\nStill missing, in the order to ask: ${missing.length ? missing.map((k) => `${k} (${MEANS[k]})`).join("; ") : "nothing: we have everything"}\nThe last question we asked and are waiting on: ${pend ? clip(pend, 200) : "none"}\n\nThe chat so far (oldest first):\n${chat}\n\nTHEIR NEWEST MESSAGE:\n${clip(text, 800)}`;
}

async function askClaude(system, content, { timeoutMs = 25_000 } = {}) {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, max_tokens: Math.max(1400, 1000), system, messages: [{ role: "user", content }] }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) return null;
  return parseModelJson(textOf(await res.json()));
}

// ---- The checks. Each returns the value to use, or "" / null when Claude's version is not good enough. ----
const FIELD_WORDS = {
  occasion: /wedding|marriage|engag|ring|reception|sangeet|mehndi|mehendi|haldi|birthday|anniversary|occasion|event|celebrat|function|party|shaadi|corporate/i,
  date: /date|month|when|day|time/i,
  location: /city|place|location|destination|venue|where|town/i,
  guests: /guest|people|attend|pax|count|number|crowd/i,
  requirement: /planning|decor|decoration|both|help|looking|need|services?/i,
  number: /number|mobile|phone|contact|whatsapp|call/i,
};
const MONTH = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i;
const tokens = (v) => String(v).toLowerCase().split(/[^a-z0-9ऀ-ॿ]+/).filter((w) => w.length >= 3);

// Is this value something the lead really said? A detail Claude only inferred is dropped.
const OCC_PROOF = { Wedding: /wedding|marri(?:age|ed|es|ing)|marry|shaadi|shadi|vivah|biyah/, Engagement: /engagement|roka|sagai|ring/, Reception: /reception/ };
const DATEISH = /\d|\b(next|this|coming|following|early|late|end|mid|year|month|season|diwali|winter|summer|monsoon)\b/i;
export function groundedField(key, value, said) {
  const v = clip(value, 80);
  if (PLACEHOLDER.test(v)) return "";
  const corpus = String(said || "").toLowerCase();
  const overlap = (x) => tokens(x).concat(String(x).match(/\d+/g) || []).some((w) => corpus.includes(String(w).toLowerCase()));
  if (key === "occasion") { const o = cleanOccasion(v); return o && (OCC_PROOF[o] ? OCC_PROOF[o].test(corpus) : overlap(o) || overlap(v)) ? o : ""; }
  if (key === "date") return (DATEISH.test(v) || MONTH.test(v)) && overlap(v) ? normalizeDate(v).slice(0, 80) : "";
  if (key === "guests") { const n = v.match(/\d+/g); return n && n.some((d) => corpus.includes(d)) ? v : ""; }
  if (key === "requirement") {
    const r = normalizeRequirement(v);
    const decor = /d[eé]cor|styling|mandap|flower|floral|theme/.test(corpus), plan = /plan|coordinat|venue|manage|organi[sz]/.test(corpus), both = /both|everything|full|end[\s-]?to[\s-]?end/.test(corpus);
    if (r === "Only Decoration") return decor ? r : "";
    if (r === "Planning + Decoration") return both || (decor && plan) ? r : "";
    if (r === "Planning") return plan || both ? r : "";
    return overlap(r) ? r : "";
  }
  if (key === "location") return overlap(v) ? v : "";
  return "";
}

// A lead-in answer (no prices, promises, links or questions: the same bar as every answer Claude writes in the flow).
export const goodLeadIn = (t) => { const x = clip(t, 600); return x ? x.length <= 400 && checkFlowAnswer(x) : true; };
// The one next question: a single sentence about the detail we are asking, no figures, no links.
export function goodQuestion(t, key) {
  const x = String(t ?? "").replace(/\s+/g, " ").trim();
  if (!x || x.length < 8 || x.length > 220 || (x.match(/\?/g) || []).length !== 1 || !x.endsWith("?")) return false;
  if (/https?:\/\/|www\.|₹|\blakhs?\b|\bprice|\bcost|\bfee\b/i.test(x) || /\d/.test(x)) return false;
  return FIELD_WORDS[key] ? FIELD_WORDS[key].test(x) : true;
}

// What Claude read, checked. Returns { route, topic, answer, handover, fields, corrects, declined, question } or { route: "old_path", why }.
export function checkBrain(parsed, { said = "", text = "" } = {}) {
  if (!parsed || typeof parsed !== "object") return { route: "old_path", why: "no reading" };
  if (parsed.route !== "reply") return { route: "old_path", why: `route ${String(parsed.route || "?").slice(0, 20)}` };
  const topic = BRAIN_TOPICS.includes(parsed.topic) ? parsed.topic : "none";
  const fields = {};
  for (const k of ORDER) { const g = groundedField(k, parsed.fields?.[k], said); if (g) fields[k] = g; }
  let answer = String(parsed.answer ?? "").trim().replace(/\n{3,}/g, "\n\n");
  let handover = "";
  if (/^handover\b/i.test(answer) || (topic === "service_question" && !checkFlowAnswer(answer))) { handover = clip(parsed.read || text, 200); answer = HOLD_QUESTION; }
  else if (["price", "inclusions", "total_budget", "within_budget", "package", "offer", "contact"].includes(topic)) answer = ""; // facts replace Claude's words
  else if (!goodLeadIn(answer)) answer = ""; // a lead-in that breaks a rule is left out, not sent
  if (refuses(answer) && parsed.closing !== true) { // (a lead who says they do not need us is simply answered graciously, L132) // never volunteered, never a refusal: the enquiry gets help (L133, L134)
    if (topic === "service_question") { handover = clip(parsed.read || text, 200); answer = HOLD_QUESTION; } // the Founders answer it, and the team is told
    else answer = "";
  }
  return { route: "reply", topic, answer, handover, fields, corrects: parsed.corrects === true, declined: parsed.number_declined === true, closing: parsed.closing === true, question: String(parsed.question ?? "").trim(), read: clip(parsed.read, 200) };
}

// Did we already say this, in this chat? (first 80 letters, ignoring punctuation and case.) Our published words are never sent twice: ask once, never repeat (L130).
const norm = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export function alreadySaid(history, text) {
  const key = norm(text).slice(0, 80);
  return key.length >= 20 && (history || []).some((m) => m.from !== "customer" && norm(m.text).includes(key));
}

// The published words for a topic (never Claude's), or "" when the topic has none.
export async function factsFor(topic, { text, name, history, offer = null }) {
  switch (topic) {
    case "price": return priceAnswer(text);
    case "inclusions": return inclusionsAnswer(text);
    case "package": return PACKAGE_CLARIFY;
    case "offer": return offer?.text || "";
    case "contact": return contactReply();
    case "total_budget": return draftBudgetAnswer({ text, name, history, kind: "total" });
    case "within_budget": return draftBudgetAnswer({ text, name, history, kind: "within" });
    default: return "";
  }
}

// Builds the state and the message from the checked reading. Pure: no network. `facts` is the published text for the topic.
// number: the mobile number the handler already read from the chat (a real parse, not Claude's), or "".
export function brainResult(q, b, { name = "", text = "", facts = "", number = "" } = {}) {
  const s = { ...q, fields: { ...(q.fields || {}) }, brainAsks: { ...(q.brainAsks || {}) }, brainSkip: { ...(q.brainSkip || {}) } };
  const firstTurn = (q.stage || "new") === "new";
  s.lang = detectLang(text, s.lang);
  for (const k of ORDER) { // Claude's new details: a held one changes only when the lead is correcting it
    if (b.fields[k] && (!hasValue(s.fields[k]) || b.corrects)) s.fields[k] = b.fields[k];
  }
  if (number && !hasValue(s.fields.number)) s.fields.number = String(number).slice(0, 20);
  if (b.declined && !hasValue(s.fields.number)) s.fields.number = "not shared";
  if (b.closing) return closeResult(s, { text, answer: b.answer }); // they do not need us: Claude's warm line, no question, the chat is finished (Shivani, L132)
  for (const k of [...ORDER, "number"]) if (hasValue(s.fields[k])) delete s.brainAsks[k];
  if (s.channel === "instagram" && !s.numAfter && !s.fields.number && firstTurn) s.numAfter = ORDER.find((k) => !hasValue(s.fields[k])) || "";
  const welcome = firstTurn && !q.greeted ? welcomeText(name) : "";
  const lead = [welcome, b.answer, facts].filter(Boolean).join("\n\n");
  s.greeted = true;
  if (b.topic === "package") s.serviceAsked = true;
  // Our published words already end with a question (the package question, "Would you like more details?"): no second question goes on the same message.
  if (facts && /\?/.test(facts)) { s.stage = "asking"; s.asked = b.topic === "package" ? "requirement" : null; return { q: s, kind: "ask", reply: lead, next: s.asked || "" }; }
  let next = missingNow(s)[0] || "";
  while (next && (s.brainAsks[next] || 0) >= MAX_ASKS) { s.brainSkip[next] = true; next = missingNow(s)[0] || ""; } // asked twice and not given: let it go
  if (!next) { s.stage = "confirm"; s.asked = null; return { q: s, kind: "summary", reply: [lead, confirmText(name, s.fields, "", s.lang)].filter(Boolean).join("\n\n"), next: "" }; }
  s.stage = "asking"; s.asked = next;
  s.brainAsks[next] = (s.brainAsks[next] || 0) + 1;
  let line = goodQuestion(b.question, next) ? b.question.replace(/\s+/g, " ").trim() : "";
  if (line && next === "number") line += `\n\n${NUMBER_NOTE}`;
  if (!line) line = pendingQuestion(s); // the fixed wording, which already carries the number note
  return { q: s, kind: "ask", reply: [lead, line].filter(Boolean).join("\n\n"), next };
}

// The whole turn. Returns null when the old path should answer (brain off, no key, Claude failed or routed away, a number we cannot trust yet).
// Never throws. deps.read is the real chat for this message, already read in this run (the handler's chatHistory).
export async function brainTurn({ channel, name = "", text, history, q, ph = null, firstTouch = false, offer = null, callClaude = askClaude }) {
  try {
    if (!Array.isArray(history) || !String(text || "").trim()) return null;
    if (ph?.status === "ambiguous") return null; // an incomplete number is handled by the old path's careful reask
    const s = primed({ ...(q || {}), fields: q?.fields || {} });
    const missing = missingNow(s);
    const parsed = await callClaude(brainSystem(offer), brainPrompt({ name, channel, history, text, s, missing, firstTouch }));
    claudeSaw(history); // Claude was handed the real chat (THE ONE RULE, L35)
    const b = checkBrain(parsed, { said: leadWords(history, text), text });
    if (b.route !== "reply") return { route: "old_path", why: b.why };
    // "Entire wedding package" ANSWERS the package question we already asked: it is never read as asking for package details again (Yashika, L130).
    const answered = Boolean(q?.serviceAsked) || hasValue(q?.fields?.requirement) || Boolean(b.fields.requirement);
    const topic = b.closing || (b.topic === "package" && answered) ? "none" : b.topic;
    let facts = b.closing ? "" : await factsFor(topic, { text, name, history, offer }); // nothing is sold to someone who just said no
    if (facts && alreadySaid(history, facts)) facts = ""; // our published words are never sent twice in a chat
    const number = ph?.status === "ok" ? `+${ph.number}` : "";
    const r = brainResult(q || { stage: "new", fields: {} }, { ...b, topic }, { name, text, facts, number });
    return { route: "reply", ...r, topic, handover: b.handover, read: b.read };
  } catch (e) { console.error("brain:", e.message); return null; }
}
