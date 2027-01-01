// "Read first": before any rule answers a lead, Claude reads the whole recent chat, what we have saved and the question we last asked,
// and says what the lead is doing (answering, correcting, sharing a number, asking for a call, complaining). The rules then act on that.
// This file holds the pure parts (what is sent to Claude, how its answer is checked, the repeat check); the call itself is in claude.mjs.

import { extractPhone, numberFromChat } from "./phone.mjs";

export const FIELD_KEYS = ["date", "location", "occasion", "requirement", "guests"];
export const INTENTS = ["answering", "correcting", "sharing_contact", "wants_call", "question", "confused", "complaint", "not_interested", "other"];

// [{from: "customer"|"us", text}] oldest first -> one line each. The lead's lines and ours are labelled so Claude never mixes them up.
export function transcript(history, n = 12, each = 400) {
  return (history || []).slice(-n).filter((h) => h && String(h.text || "").trim())
    .map((h) => `${h.from === "us" ? "Saffron" : "Lead"}: ${String(h.text).replace(/\s+/g, " ").trim().slice(0, each)}`).join("\n");
}

const NOT_SAVED = /^(pending|not shared|shared in this chat)$/i;
export function savedLines(q) {
  const f = q?.fields || {};
  const lines = Object.entries(f).filter(([, v]) => v && !NOT_SAVED.test(String(v))).map(([k, v]) => `${k}: ${String(v).slice(0, 80)}`);
  if (q?.callBooked?.label) lines.push(`call booked: ${q.callBooked.label}`);
  else if (q?.chosen) lines.push("a call time was chosen but is not booked yet");
  return lines.length ? lines.join("; ") : "(nothing saved yet)";
}

export const READ_SYSTEM =
  "You read a chat between a wedding planner's assistant (Saffron) and a lead, BEFORE anything is answered. " +
  "Read the whole recent chat, what we have already saved, the question we last asked, and the lead's newest message. " +
  "Respond with ONLY JSON: " +
  '{"intent": string, "complaint": boolean, "asks_inclusions": boolean, "asks_package": boolean, "asks_us": string|null, "date": string|null, "location": string|null, "occasion": string|null, "requirement": string|null, "guests": string|null}. ' +
  "intent is one of: answering (they answer what we asked), correcting (they change or fix something they told us before), sharing_contact (they give a phone number or email), " +
  "wants_call (they ask to talk, book a call or see times), question (they ask us something), confused (they did not understand our message and want it explained or repeated, for example \"I didn't get you\", \"what do you mean\"; also when they hand the question back to us: \"let me know what details you need\", \"tell me what you need\"), complaint (they are unhappy with us), not_interested (they tell us they do not need or want our services, say they wrote to the wrong page, or say goodbye for good; a plain thank-you, an answer, or a question is NOT this), other. " +
  "complaint is true when they say we repeat ourselves, did not read or understand THEM, or ignored what they said. Not understanding US is confused, not a complaint. A confused message gives no details. " +
  "asks_inclusions is true when the lead asks what one of our planning options, packages or prices covers or includes (what is in it, what we get for it), in ANY spelling: typos, missing letters, Hinglish, short or broken English " +
  "(\"what does full planning incudes??\", \"what is inclued in 3.5 lakh\", \"kya kya milega\"). Read what they MEAN, not the exact words. false for everything else. " +
  "asks_package is true when the lead asks for our cost, price, amount, charges, package, brochure or \"details\" of our services in GENERAL, without saying which kind of service they mean (the entire wedding, décor, or planning), in any spelling or language " +
  "(\"send me the package details\", \"what is the cost\", \"kya rate hai\", \"please share details\"). false when they name the service (\"price of full planning\", \"decor package\"), when they ask what something includes, when they are giving us their own details, when they ask whether we offer or do something, in a place or in general (\"do you offer customized packages near Rishikesh?\" is a question for us, not a request for the package details), or for anything else. " +
  "asks_us: when the lead asks us anything else, or asks us to explain, tell or help them understand something that is not a price or what a package includes (for example whether we have done weddings in a place, what difference an option makes), " +
  "in ANY wording, even with no question mark and even when it comes together with an answer to our question, write what they ask in a few words of their own. null when they ask nothing. " +
  "The details are what the LEAD said, in the newest message or in their earlier messages, that are not saved yet or that they corrected; the newest statement wins. " +
  "Never take a detail from Saffron's messages. date = the event date or month as they wrote it; location = city, venue or destination; occasion = wedding, reception, engagement and so on; " +
  "requirement = planning, decoration or both (their words, for example planning decor and execution); guests = guest count as written. " +
  "Use null for anything not stated. Never guess. Keep each value under 60 characters, in their words.";

export function readPrompt({ text, name, history, q, asked }) {
  return `Lead's name: ${name || "unknown"}\nSaved so far: ${savedLines(q)}\nWe last asked about: ${asked || "nothing in particular"}\n\nRecent chat (oldest first):\n${transcript(history) || "(none)"}\n\nLead's newest message:\n${String(text || "").slice(0, 800)}`;
}

// Claude's answer, checked: only known intents, only short plain details. Anything else is dropped.
export function normalizeRead(parsed) {
  if (!parsed || typeof parsed !== "object") return null;
  const intent = INTENTS.includes(parsed.intent) ? parsed.intent : "other";
  const fields = {};
  for (const k of FIELD_KEYS) {
    const v = parsed[k];
    if ((typeof v === "string" || typeof v === "number") && String(v).trim() && String(v).length <= 80) fields[k] = String(v).trim();
  }
  return { intent, complaint: parsed.complaint === true || intent === "complaint", asksInclusions: parsed.asks_inclusions === true, asksPackage: parsed.asks_package === true, asksUs: typeof parsed.asks_us === "string" && parsed.asks_us.trim() && parsed.asks_us.length <= 160 ? parsed.asks_us.trim() : "", fields };
}

// The same words as the last thing we sent them? Case, spacing and emoji do not count as a difference.
const norm = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
export const sameMessage = (a, b) => Boolean(norm(a)) && norm(a) === norm(b);
// True when sending `msg` would repeat our last message to this chat within the window (default 6 hours).
export function isRepeatOut(lastText, lastAt, msg, now = Date.now(), windowMs = 6 * 3600_000) {
  return Boolean(lastText) && sameMessage(lastText, msg) && now - (lastAt || 0) < windowMs;
}

// A reply written as one block of text is split into short paragraphs, like every other message we send (Shriya: "No line breaks").
// First sentence alone, the middle together, a closing question alone. Messages that already have line breaks (lists of times, fixed texts) are left as they are.
export function paragraphs(msg) {
  const t = String(msg ?? "").trim();
  if (!t || /\n/.test(t) || t.length < 80) return String(msg ?? "");
  const s = t.split(/(?<=[.!?])\s+(?=[A-Z"\u201C\u2018'\u0900-\u097F])/u);
  if (s.length < 2) return t;
  const closing = /\?\s*(\u{1F33C}\s*)?$/u.test(s[s.length - 1]);
  if (s.length === 2) return s.join("\n\n");
  if (!closing) return [s[0], s.slice(1).join(" ")].join("\n\n");
  return [s[0], s.slice(1, -1).join(" "), s[s.length - 1]].join("\n\n");
}

// At most one flower per message: when a message carries several (an opening one and a closing one), only the last stays.
export function oneEmoji(msg) {
  const s = String(msg ?? "");
  const flowers = [...s.matchAll(/\u{1F33C}/gu)];
  if (flowers.length < 2) return s;
  const keep = flowers[flowers.length - 1].index;
  let out = "";
  for (let i = 0; i < s.length;) {
    const cp = s.codePointAt(i), ch = String.fromCodePoint(cp);
    if (cp === 0x1F33C && i !== keep) { i += ch.length; if (s[i] === " ") i++; continue; }
    out += ch; i += ch.length;
  }
  return out.replace(/[ \t]+([.!?,])/g, "$1").replace(/[ \t]{2,}/g, " ");
}

// L185: one flower per turn, not per message. When our last message already carried a flower and the lead has not written since, this one
// goes without (three back-to-back messages each ending in 🌼 looked careless, +91 96540 07980).
export function flowerOnce(msg, prev = {}) {
  const s = String(msg ?? "");
  if (!/\u{1F33C}/u.test(s)) return s;
  const last = String(prev?.lastOutText || "");
  if (!/\u{1F33C}/u.test(last) || (prev?.lastOut || 0) < (prev?.lastIn || 0)) return s;
  return s.replace(/[ \t]*\u{1F33C}[ \t]*/gu, " ").replace(/[ \t]+\n/g, "\n").replace(/[ \t]{2,}/g, " ").trim();
}

// Two replies that say nearly the same thing in different words ("Thank you, please complete your onboarding..." twice) are a repeat too.
const words = (t) => new Set(norm(t).split(" ").filter((w) => w.length > 2));
export function nearSame(a, b, threshold = 0.5) {
  const x = words(a), y = words(b);
  if (!x.size || !y.size) return false;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / Math.min(x.size, y.size) >= threshold;
}
export function isNearRepeat(lastText, lastAt, msg, now = Date.now(), windowMs = 3 * 3600_000) {
  return Boolean(lastText) && now - (lastAt || 0) < windowMs && nearSame(lastText, msg);
}

// What the lead asks us. Claude's reading (asks_us) decides first. When the reading missed it (a plain question such as "What all do you guys plan?" read as "question" or "other",
// or no reading at all), a message that is built as a question is still a question to answer or to hand to a Founder on the call, never the generic hand-over (Chinmai, L98).
// A message Claude read as an answer, a request for a call, a contact or a correction is not treated as a question here.
export const LOOKS_LIKE_QUESTION = /\?|^\s*(how|what|why|which|where|when|can you|could you|do you|kya|kitna|kitne|kaise|kyun|kaun)\b/i;
// A short fragment that finishes the lead's own question ("Like venue, caterers, band, photographers." right after "what other things do you plan other than decor?")
// is part of that question: it is answered with it, never read as a complaint or as nothing (Dr. Vaibhav, L112). Returns that question, or "".
const CONTINUATION = /^\s*(like|such as|for example|for eg|e\.?g\.?|i mean|jaise|matlab)\b/i;
const GRIPE = /\b(not|never|again|repeat\w*|ignor\w*|didn'?t|don'?t|read|listen\w*|understand|told you|already said|nahi)\b/i;
export function continuesQuestion(text, history = []) {
  const t = String(text || "").trim();
  if (!t || t.split(/\s+/).length > 12 || !CONTINUATION.test(t) || GRIPE.test(t)) return "";
  const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const theirs = (history || []).filter((m) => m?.from === "customer" && norm(m.text) !== norm(t));
  const prev = String(theirs[theirs.length - 1]?.text || "").trim();
  return prev && LOOKS_LIKE_QUESTION.test(prev) ? prev.slice(0, 160) : "";
}
export function askedUs(read, text, history = []) {
  if (read?.asksUs) return read.asksUs;
  const cont = continuesQuestion(text, history);
  if (cont) return cont;
  const t = String(text || "").trim();
  if (!t || !LOOKS_LIKE_QUESTION.test(t)) return "";
  if (["answering", "confused", "wants_call", "sharing_contact", "correcting", "complaint"].includes(read?.intent)) return "";
  return t.slice(0, 160);
}

// A detail the lead already told us in an earlier message that we do not hold ("Buxar Bihar city" sent together with "22feb", then asked for the city again, Poonam, L113).
// Claude is shown only the lead's own lines and the details still missing; its answer is kept only for those details, short and plain.
export const CHATFILL_SYSTEM =
  "You read what a LEAD wrote to a wedding planner. Below are the lead's own messages (oldest first) and the details we have not saved yet. " +
  "For each missing detail, give what the LEAD said about it in any of their messages, in their words, or null if they never said it. Never guess, never take anything from Saffron's messages. " +
  'Respond with ONLY JSON using exactly the missing keys, for example {"location": string|null}. ' +
  "date = the event date or month; location = city, venue or destination; occasion = wedding, reception, engagement and so on; requirement = planning, decoration or both; guests = guest count. Each value under 60 characters.";
export function chatFillPrompt({ text, history = [], missing = [] }) {
  const theirs = (history || []).filter((m) => m?.from === "customer").slice(-10).map((m) => `THEM: ${String(m.text || "").slice(0, 300)}`);
  if (String(text || "").trim()) theirs.push(`THEM: ${String(text).slice(0, 300)}`);
  return `Missing details: ${missing.join(", ")}\n\nThe lead's messages (oldest first):\n${theirs.join("\n") || "(none)"}`;
}
// Only the asked-for keys, only short plain strings; a "not stated" answer is dropped.
export function checkChatFill(parsed, missing = []) {
  const out = {};
  if (!parsed || typeof parsed !== "object") return out;
  for (const k of missing) {
    const v = parsed[k];
    if ((typeof v === "string" || typeof v === "number") && String(v).trim() && String(v).length <= 60 && !/^(null|none|n\/a|not stated|unknown)$/i.test(String(v).trim())) out[k] = String(v).trim();
  }
  return out;
}
// The details still missing, and whether the chat holds enough lead lines to look in (at least one earlier message besides the newest).
export function missingDetails(fields = {}, extracted = {}) {
  return FIELD_KEYS.filter((k) => !fields[k] && !extracted[k]);
}

// L116, the generic pre-send check. Before a question goes to a lead, Claude is given the lead's own earlier messages and the exact question about to be asked,
// and says whether the lead has already answered it. If so the answer is saved and the next question follows; nothing is asked twice.
// Claude only ever sees the lead's own lines for the answer (never Saffron's), and its answer is kept only when it is short and really comes from those lines.
export const ASKED_FIELD_HELP = {
  number: "the lead's own mobile or WhatsApp number (not someone else's number, such as a fiance's or a sister's)",
  occasion: "the occasion: wedding, reception, engagement, sangeet and so on",
  date: "the event date or month",
  location: "the city, venue or destination",
  guests: "the guest count",
  requirement: "what they need from us: planning, decoration or both",
};
export const ASKED_SYSTEM =
  "You check a message a wedding planner is about to send to a LEAD. Below are the lead's own earlier messages (oldest first) and the exact question about to be asked. " +
  "Decide whether the LEAD has ALREADY answered that question in any of their own messages. Take the answer only from the lead's words, never from anything Saffron wrote, and never guess. " +
  'Respond with ONLY JSON: {"answered": true|false, "value": string|null}. When answered is true, value is the answer in the lead\'s own words, under 60 characters. When in doubt, answered is false.';
export function askedPrompt({ asked, question, history = [], text = "" }) {
  const theirs = (history || []).filter((m) => m?.from === "customer").slice(-10).map((m) => `THEM: ${String(m.text || "").slice(0, 300)}`);
  if (String(text || "").trim()) theirs.push(`THEM: ${String(text).slice(0, 300)}`);
  return `Question about to be asked: "${String(question || "").replace(/\s+/g, " ").trim().slice(0, 300)}"\nWhat it asks for: ${ASKED_FIELD_HELP[asked] || asked}\n\nThe lead's messages (oldest first):\n${theirs.join("\n") || "(none)"}`;
}
// Keeps Claude's answer only when it is plain and traceable to what the lead wrote. Returns the value to save, or "" (then the question is asked as before).
export function checkAnswered(parsed, asked, history = [], text = "") {
  if (!parsed || typeof parsed !== "object" || parsed.answered !== true) return "";
  const v = String(parsed.value ?? "").trim();
  if (!v || v.length > 60 || /^(null|none|n\/a|not stated|unknown)$/i.test(v)) return "";
  const lines = [...(history || []).filter((m) => m?.from === "customer").map((m) => String(m.text || "")), String(text || "")];
  const mine = lines.join("\n").toLowerCase();
  if (asked === "number") {
    const p = extractPhone(v);
    if (p.status !== "ok") return "";
    const line = lines.find((l) => l.replace(/\D/g, "").includes(p.number.slice(-10)));
    if (!line) return ""; // the digits must really be in something the lead typed
    if (numberFromChat([{ from: "customer", text: line }], "").status !== "ok") return ""; // not someone else's number, not a long paragraph
    return `+${p.number}`;
  }
  if (asked === "requirement") return /plan|decor|décor|both|everything|full|partial|coordinat|styling|design/i.test(v) ? v : "";
  const MONTH = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;
  const kindOk = { // the value must be the right kind of answer, so a city is never saved as a guest count
    guests: /\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand|couple)\b/i,
    date: new RegExp(`\\d|${MONTH.source}|\\b(next|this|year|yr|week|month|season)\\b`, "i"),
    occasion: /wedding|shaadi|shadi|reception|engagement|sangeet|mehendi|mehndi|haldi|anniversary|birthday|party|corporate|roka|tilak|cocktail|baby|ceremony|event/i,
  }[asked];
  if (kindOk && !kindOk.test(v)) return "";
  if (asked === "occasion" && /^wedding$/i.test(v) && /marri|wedd|shaadi|shadi|vivah|biyah|byah/i.test(mine)) return v; // "someone in my family is getting married" is the wedding; the value only has to be grounded in what they said, not spelled the same (Anil, L126)
  const words = v.toLowerCase().split(/[^a-z0-9ऀ-ॿ]+/).filter((w) => /\d/.test(w) ? w.length >= 2 : w.length >= 3);
  return words.length && words.some((w) => mine.includes(w)) ? v : "";
}

// L118: a lead who was offered call times answers with questions and her own preferred times ("is your team available for 15-16 Feb, what is your fee, Thursday evening
// or Saturday afternoon, else option 1"). Claude reads the whole reply and says what it holds; the reply itself is put together in code from short checked pieces,
// so no price or promise can come from Claude's wording (lib/consult.mjs slotReplyText).
export const SLOTREAD_SYSTEM =
  "A lead was offered call times by a wedding planner and replied with something longer than a choice of time. Read their whole message and say what it holds. " +
  'Respond with ONLY JSON: {"asksAvailability": boolean, "asksFee": boolean, "asksOther": boolean, "when": string|null, "times": string|null}. ' +
  "asksAvailability = they ask whether our team is free or available for their event dates. asksFee = they ask for our fee, price, cost or a fee structure. " +
  "asksOther = they ask anything else that we would have to answer (scope, services, a person, a venue, anything not about availability, our fee or the call time). " +
  "when = the event dates and place they ask about, in their words, under 60 characters, else null. " +
  "times = the call days and times they prefer, including any fallback, in their words, under 140 characters, else null. Never guess; use only their words.";
export function slotReadPrompt({ text, history = [], slots = [] }) {
  const chat = (history || []).slice(-8).map((m) => `${m.from === "customer" ? "THEM" : "US"}: ${String(m.text || "").slice(0, 250)}`).join("\n") || "(no earlier messages)";
  const offered = (slots || []).map((s, i) => `Option ${i + 1}: ${new Date(s + 5.5 * 3600_000).toISOString().slice(0, 16).replace("T", " ")} IST`).join("; ") || "(none)";
  return `Times we offered: ${offered}\n\nChat so far (oldest first):\n${chat}\n\nTheir reply:\n${String(text).slice(0, 1500)}`;
}
// Keeps only short pieces that really come from the lead's own words. Returns null when the reply does not hold an availability or fee ask, or holds another question.
export function checkSlotRead(parsed, text = "") {
  if (!parsed || typeof parsed !== "object" || parsed.asksOther === true) return null;
  const availability = parsed.asksAvailability === true, fee = parsed.asksFee === true;
  if (!availability && !fee) return null;
  const mine = String(text).toLowerCase();
  const own = (v, max) => {
    const s = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
    if (!s || s.length > max || /^(null|none|n\/a|unknown)$/i.test(s) || /https?:\/\//.test(s)) return "";
    const words = s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 || /\d/.test(w));
    return words.length && words.filter((w) => mine.includes(w)).length / words.length >= 0.7 ? s : "";
  };
  return { availability, fee, when: own(parsed.when, 60), times: own(parsed.times, 140) };
}

// L119: before any time is chosen from a reply to the offered call times, Claude reads what the lead wants. A day name in their message is not a choice
// ("Okay anything before Sunday in that case?" asked for something EARLIER than Sunday and was booked for Sunday).
export const SLOTINTENT_SYSTEM =
  "A lead was offered a few call times by a wedding planner and has replied. Read the whole reply in the light of the chat and say what the lead wants. " +
  'Respond with ONLY JSON: {"intent": "pick"|"earlier"|"later"|"other"|"question"|"decline"|"unclear", "option": number|null}. ' +
  'pick = they clearly choose ONE of the offered times (by its number, day or time); option is its number. A day name alone is NOT a pick when they ask for something before, after or other than it. ' +
  'earlier = they want a time earlier than the offered ones ("anything before Sunday?", "sooner?"). later = they want a time later than the offered ones. ' +
  "other = they name a different day or time, or say none of the offered times suits. question = they ask something we must answer before they can choose. " +
  "decline = they do not want the call. unclear = you cannot tell. When in doubt, unclear. Never guess a pick.";
export function slotIntentPrompt({ text, history = [], slots = [] }) {
  const chat = (history || []).slice(-8).map((m) => `${m.from === "customer" ? "THEM" : "US"}: ${String(m.text || "").slice(0, 250)}`).join("\n") || "(no earlier messages)";
  const offered = (slots || []).map((s, i) => `Option ${i + 1}: ${new Date(s + 5.5 * 3600_000).toUTCString().slice(0, 22)} IST`).join("\n") || "(none)";
  return `Times we offered:\n${offered}\n\nChat so far (oldest first):\n${chat}\n\nTheir reply:\n${String(text).slice(0, 600)}`;
}
const SLOT_INTENTS = ["pick", "earlier", "later", "other", "question", "decline", "unclear"];
// {kind, index} (index is 0-based and only for a pick), or null when it is not a clear, valid answer (the call-time rules then carry on).
export function checkSlotIntent(parsed, slotCount = 0) {
  if (!parsed || typeof parsed !== "object" || !SLOT_INTENTS.includes(parsed.intent) || parsed.intent === "unclear") return null;
  if (parsed.intent !== "pick") return { kind: parsed.intent };
  const n = Number(parsed.option);
  return Number.isInteger(n) && n >= 1 && n <= slotCount ? { kind: "pick", index: n - 1 } : null;
}

// ---------- L121: the answer to "Google Meet or a phone call?" ----------
// Deepshree answered "Whatsapp call would be fine?" and the word list found neither a video nor a phone word, and the question mark sent it to a person.
export const CALLREAD_SYSTEM = "A lead was asked whether they would prefer a Google Meet video call or a phone call with our Founders (about 20 minutes). Read their reply, and the chat if it helps, the way a person would. " +
  "Respond with ONLY JSON: {\"pref\": \"meet\"|\"phone\"|\"whatsapp\"|\"either\"|\"other\", \"right_now\": true|false}. " +
  "meet = a video call or Google Meet. phone = an ordinary phone call. whatsapp = a call on WhatsApp (voice or video). either = any kind is fine. " +
  "other = they decline, want messages only, want to decide later, ask something else, or it is not clear. " +
  "right_now = they ask to talk right now, today, immediately or as soon as possible. Never guess: when unsure use other and false.";
export function callReadPrompt({ text, history = [] }) {
  const chat = (history || []).slice(-8).map((m) => `${m.from === "customer" ? "THEM" : "US"}: ${String(m.text || "").slice(0, 250)}`).join("\n") || "(no earlier messages)";
  return `Chat so far (oldest first):\n${chat}\n\nTheir reply:\n${String(text).slice(0, 600)}`;
}
const CALL_PREFS = ["meet", "phone", "whatsapp", "either"];
// {pref, rightNow} for a clear kind of call, or null (the plain rules then carry on, as before).
export function checkCallRead(parsed) {
  if (!parsed || typeof parsed !== "object" || !CALL_PREFS.includes(parsed.pref)) return null;
  return { pref: parsed.pref, rightNow: parsed.right_now === true };
}

// A lead who has a call booked with the Founders writes about it. Claude reads the chat and says whether they want the call moved, cancelled or neither (L129).
export const CALLCHANGE_SYSTEM = "A lead has a call booked with our Founders (shown below). Read their newest message, and the chat, the way a person would. " +
  "Respond with ONLY JSON: {\"change\": \"move\"|\"cancel\"|\"none\"}. " +
  "move = they want this call at another time or day, in any words (shift it, push it, not today, tomorrow instead, can we do it later, I am busy then, a different time works better). " +
  "cancel = they do not want the call at all. none = anything else: thanks, ok, a question, details about their event, a reply to something else. Never guess: when unsure use none.";
export function callChangePrompt({ text, history = [], call = {} }) {
  const chat = (history || []).slice(-10).map((m) => `${m.from === "customer" ? "THEM" : "US"}: ${String(m.text || "").slice(0, 300)}`).join("\n") || "(no earlier messages)";
  return `Their booked call: ${call.label || "time not known"}\n\nChat so far (oldest first):\n${chat}\n\nTheir newest message:\n${String(text).slice(0, 600)}`;
}
export function checkCallChange(parsed) {
  return parsed && typeof parsed === "object" && ["move", "cancel", "none"].includes(parsed.change) ? { change: parsed.change } : null;
}

