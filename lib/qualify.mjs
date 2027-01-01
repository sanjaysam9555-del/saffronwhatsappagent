import { GREETING } from "./rules.mjs";
import { greetName, welcomeText } from "./leadfields.mjs";
import { detectLang, HI } from "./lang.mjs";

// WhatsApp question flow for people who message you directly (e.g. from an Instagram ad).
// The number is already known on WhatsApp, so we only ask these, in this order:
// (No contact-number question: on WhatsApp we already have it. No budget question: it puts people off.)
export const ORDER = ["occasion", "date", "location", "guests", "requirement"];
const QUESTION = {
  occasion: "Is this for a wedding, a reception, or another occasion?",
  date: "What date are you planning your event for? An approximate month is fine too.",
  location: "Which city or destination are you considering?",
  guests: "Roughly how many guests are you expecting?",
  requirement: "Would you like help with full planning, decoration only, or both?",
};
const LABEL = { number: "Mobile", occasion: "Occasion", date: "Event date", location: "Location", guests: "Guests", requirement: "Looking for" };

// On Instagram we do not have the number yet. One easy question comes first, then the number (L58); see orderOf.
QUESTION.number = "May I have your mobile number, so our Founders can share the right details for the quote/design?\n\nNote: Please include the country code if it is outside India.";

// What the lead first asked for, picked from their own words, so the opening answers them ("We would love to help you with the decor.").
const WANTS_DECOR = /\b(d[eé]cor(s|ation|ations|ator|ators)?|styling|mandap|florals?|flowers?|theme)\b/i;
const WANTS_PLAN = /\b(plan(ning|ner|ners)?|organi[sz](e|ing|er)|coordinat(ion|or|ors|ing)|full[\s-]service|manage|management)\b/i;
export function serviceLine(text = "") {
  const d = WANTS_DECOR.test(text), p = WANTS_PLAN.test(text);
  if (d && p) return "We would love to help you with the planning and decor.";
  if (d) return "We would love to help you with the decor.";
  if (p) return "We would love to help you with the planning.";
  return "";
}
// ---- Tidy values: what they typed becomes something clean in the sheet and in the summary we show them. ----
// The sheet's own wording: "Planning", "Only Decoration", "Planning + Decoration". Anything we do not recognise ("still deciding") is kept as typed.
export function normalizeRequirement(text = "") {
  const r = String(text).trim();
  if (!r || /^(pending|not shared)$/i.test(r)) return r;
  // "Full wedding planning" is planning: décor is its own service (Upasana, L157). "Full service", "everything" and "all" are both.
  if (/both|plan.*d[eé]cor|d[eé]cor.*plan|everything|full[\s-](service|package)|end[\s-]to[\s-]end|^(all|all of (it|them|these|the above)|the whole thing)[.!]*$/i.test(r) || (/\bfull\b/i.test(r) && !/plan/i.test(r))) return "Planning + Decoration"; // "All" (Arpit, L154)
  // Décor together with anything beyond décor (a venue, the events themselves, coordination, catering...) is more than "only decoration" (Ajay: "venue, decor and events").
  const beyondDecor = /(\band\s+events?|&\s*events?)\b|\b(venues?|events?\s+(management|planning|coordination|organi[sz]\w*)|coordinat\w*|management|catering|entertainment|logistics|hospitality|execution|photograph\w*|artists?)\b/i;
  if (/d[eé]cor/i.test(r)) return beyondDecor.test(r) ? "Planning + Decoration" : "Only Decoration";
  if (/plan/i.test(r) || /\b(venues?|event\s+(management|planning|coordination)|coordinat\w*)\b/i.test(r)) return "Planning";
  return r;
}
// What counts as an occasion. "Apologies" is not one: an answer that is not an event is never saved as the occasion.
const OCCASION_WORDS = /\b(wedding|marriage|shaadi|shadi|vivah|engagement|roka|sagai|ring ceremony|reception|sangeet|mehendi|mehndi|haldi|cocktail|birthday|anniversary|baby shower|bridal shower|bachelorette|corporate|conference|launch|festival|diwali|puja|pooja|party|ceremony|function|event|get[- ]together|reunion|godh bharai|naming|mundan|housewarming|griha pravesh|farewell|pre[- ]wedding)\b/i;
const NOT_AN_OCCASION = /\b(apolog\w*|sorry|thank\w*|ok|okay|yes|yeah|yep|no|nope|hi|hello|hey|sure|fine|noted|please|pls|rectify|correct\w*|confirm\w*|done|great|nice|same|already|told|said|number|call|details?)\b/i;
export function cleanOccasion(v) {
  const t = String(v ?? "").replace(/\s+/g, " ").trim();
  if (!t || t.length > 60) return "";
  if (/^others?$/i.test(t)) return "Others";
  const m = t.match(OCCASION_WORDS);
  if (m) {
    const w = m[1].toLowerCase();
    if (/engagement|roka|sagai|ring ceremony/.test(w)) return "Engagement";
    if (w === "reception") return "Reception";
    if (/wedding|marriage|shaadi|shadi|vivah/.test(w) && !/pre[- ]wedding/i.test(t)) return "Wedding";
    return t.split(" ").length <= 4 ? t.charAt(0).toUpperCase() + t.slice(1) : w.charAt(0).toUpperCase() + w.slice(1);
  }
  if (NOT_AN_OCCASION.test(t)) return "";
  return t.split(" ").length <= 3 ? t.charAt(0).toUpperCase() + t.slice(1) : "";
}
export const OCCASION_HINT = "Could you tell us what the occasion is? For example a wedding, engagement, reception, birthday or a corporate event.";
const SERVICE_SHOWN = { "Planning + Decoration": "Planning and Decoration", "Only Decoration": "Decoration only", Planning: "Planning" };
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_RE = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i;
const istParts = (now) => { const d = new Date(now + 5.5 * 3600_000); return { y: d.getUTCFullYear(), m: d.getUTCMonth() }; };
// "november next year" -> "November 2027"; "12-13 feb" -> "12-13 Feb 2027"; a date with its own year, or no month, is left as typed.
export function normalizeDate(text = "", now = Date.now()) {
  let d = String(text).replace(/\s+/g, " ").trim();
  if (!d) return d;
  const month = d.match(MONTH_RE);
  if (!month || /\b20\d\d\b/.test(d)) return d.replace(/^./, (c) => c.toUpperCase());
  const { y, m } = istParts(now);
  const nextYear = /\bnext\s+year\b|\bcoming\s+year\b/i.test(d), thisYear = /\bthis\s+year\b/i.test(d);
  const mi = MONTHS.indexOf(month[1].slice(0, 3).toLowerCase());
  // This month counts as gone when the part they named is already past: "first week of Dec" written on 19 Dec is next December (Nihar, L150).
  const day = new Date(now + 5.5 * 3600_000).getUTCDate(), dn = Number(d.match(/\b(\d{1,2})(?:st|nd|rd|th)?\b/)?.[1] || 0);
  const gone = mi === m && (dn ? dn < day : /\b(first|1st|early|beginning|start)\b/i.test(d) ? day > 7 : /\b(second|2nd|mid|middle)\b/i.test(d) ? day > 20 : false);
  const year = nextYear ? y + 1 : thisYear ? y : mi < m || gone ? y + 1 : y;
  d = d.replace(/,?\s*\b(next|this|coming)\s+year\b/i, "").replace(/\s+/g, " ").trim();
  return `${d} ${year}`.replace(/^./, (c) => c.toUpperCase());
}
// A date we cannot use yet ("next year", "winter", "after Diwali", "2027"): asked about once, gently. "Not sure" is accepted as it is.
// What we keep when they tell us they have not decided: their answer, in a form the summary can show and nothing re-asks.
export const UNDECIDED = "To decide on the call";
const UNSURE = /not sure|don'?t know|undecided|tbd|still deciding|haven'?t decided|flexible|yet to|abhi nahi|pata nahi|not (yet )?(final\w*|fixed|decided|confirmed|locked)|(final\w*|fixed|decided|confirmed) yet|not finali[sz]ed/i;
export function isVagueDate(text = "") {
  const d = String(text);
  if (!d.trim() || UNSURE.test(d) || MONTH_RE.test(d) || /\b\d{1,2}[\/.-]\d{1,2}\b/.test(d)) return false;
  // L179 (Dhrumi, "It is post diwali 2027"): a festival with its year is a time we know (Diwali falls in October or November); it is kept,
  // never asked for again as "even an approximate month works".
  if (/\b(diwali|deepavali|holi|navratri|dussehra|durga puja|karva chauth|lohri|baisakhi|christmas|new year|eid|onam|pongal)\b/i.test(d) && /\b20\d\d\b/.test(d)) return false;
  return /next year|this year|coming year|winter|summer|monsoon|season|soon|diwali|holi|after|before|first half|second half|early|late|quarter|\b20\d\d\b|year/i.test(d);
}
// "March 2027" and then "2028*": the month stays and only the year changes. A bare year asks for the month once, and the next answer ("March") is joined to it.
// Never a month with the wrong year, and never a month asked for again when it was already given (Monisha, L59).
const YEAR_ONLY = /^\W*(20\d\d)\W*$/;
const capWord = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
export function datePatch(text = "", prevDate = "", partialYear = "") {
  const lines = String(text).split(/\n+/).map((x) => x.trim()).filter(Boolean);
  const last = lines.at(-1) || "";
  const year = last.match(YEAR_ONLY);
  if (year) {
    const mon = lines.slice(0, -1).join(" ").match(MONTH_RE) || String(prevDate || "").match(MONTH_RE);
    if (mon) return `${capWord(mon[1])} ${year[1]}`;
  }
  if (partialYear && lines.length === 1 && last.split(/\s+/).length <= 3 && !/\b20\d\d\b/.test(last)) {
    const mon = last.match(MONTH_RE);
    if (mon) return `${capWord(mon[1])} ${partialYear}`;
  }
  return "";
}
const DATE_RETRY = "Noted! Even an approximate month works, for example \"November\". Roughly which month are you thinking of?";
export const showService = (v, lang = "en") => (lang === "hi" && HI.service[v]) || SERVICE_SHOWN[v] || v;

// "Please rectify the occasion as wedding", "actually it is Jaipur", "change the date to March": words that mean a detail we hold is to be replaced.
// A correction is spotted by its words, or by Claude having read the chat and seen them change something (extracted.correcting).
const BARE_WRONG = /^\s*(wrong|incorrect|not (correct|right)|(that|this|it)(\u2019|\u0027)?s\s+(wrong|incorrect|not (correct|right))|(no|nope)[,.!\s]+(wrong|incorrect|(that|this|it)(\u2019|\u0027)?s\s+(wrong|incorrect))|galat|ye galat hai|yeh galat hai)\W*$/i;
export const isFix = (t, extracted = {}) => CORRECTION.test(String(t || "")) || extracted.correcting === true;
export const CORRECTION = /\b(rectif\w*|correct(ed|ion|ions|ing)?|chang(e|ed|ing)|updat(e|ed|ing)|actually|instead|wrong|mistake|mistaken|replace\w*|not\s+(a\s+)?\w+\s*,?\s*but)\b/i;
const qText = (lang, k) => (lang === "hi" && HI.q[k]) || QUESTION[k];
export const questionFor = (k, lang = "en") => qText(lang, k) || ""; // the approved wording of one question, for the decision step (lib/decide.mjs)
const INCOMPLETE_NUMBER = "That number looks incomplete. Could you share the full mobile number?\n\nNote: Please include the country code if it is outside India.";
export const pendingQuestion = (q) => (q?.asked && qText(q.lang, q.asked)) || "";
// Instagram: one easy question first (the occasion, or the date when the occasion is already known), then the mobile number, then the rest (L58).
// A chat that began before this order was set (no numAfter) keeps the number first.
export const orderOf = (s) => {
  if (s.channel !== "instagram") return ORDER;
  const i = ORDER.indexOf(s.numAfter);
  return i < 0 ? ["number", ...ORDER] : [...ORDER.slice(0, i + 1), "number", ...ORDER.slice(i + 1)];
};
const PENDING = /^(pending|not shared)$/i;
// A reply that is a count or a range ("120-150", "100 to 120", "150+"): never a mobile number, whichever question was asked.
export const SHORT_DIGITS = /^\s*\d{1,4}\s*(?:[-\u2013\u2014]|to)\s*\d{1,4}\s*\+?\s*$|^\s*\d{1,4}\s*\+\s*$/i;
// Words that show a reply is about another detail ("Number of guests"), not about the mobile number.
export const ABOUT_NUMBER = /\b(number|phone|mobile|whats\s?app|contact|e-?mail)\b/i;
export const OTHER_TOPIC = /\b(guests?|people|pax|persons?|date|month|budget|city|venue|location|decor|decoration|planning)\b/i;
export const REFUSE = /\b(don'?t want|do not want|won'?t|will not|not comfortable|prefer not|rather not|would not like|wouldn'?t like|not willing|no number|privacy|not sharing|can'?t share)\b/i;
// "Share the details here only", "right here is fine": she does not want to give a number and wants the answers in this chat. Read as a refusal of the number even when the same
// message also asks for details, which we answer first (Neha, L85).
export const HERE_ONLY = /\b(here|this\s+chat|this\s+dm|(?:on|over|in)\s+(?:the\s+)?(?:insta(?:gram)?|dm|chat|messages?))\b[^.?!]{0,12}\b(only|itself|is\s+fine|works|will\s+do|please|pls)\b|\bonly\s+here\b|\bright\s+here\b|\bno\s+(?:calls?|need\s+(?:for|of)\s+(?:a\s+)?(?:calls?|number))\b/i;
export const CALL_INVITE =
  "To help you better and share the right details for your event, we suggest a quick 20-minute call with our Founders. 🌼\n\nWould you prefer a Google Meet video call or a phone call?";
const DECLINE = /^\s*(no|nope|nah|not now|later|maybe later|not interested|skip)\b/i;

// "It's correct." / "That's right" / "This is all correct" at the start of a longer reply also confirms (Siddharth: "It's correct. I'd like to know the property options and their costs").
const AFFIRM_LEAD = /^\s*(?:(?:it|that|this)(?:[\u2019']s|\s+is)\s+|all\s+(?:the\s+)?(?:details\s+)?(?:are\s+)?)(?:all\s+|completely\s+|absolutely\s+|totally\s+|perfectly\s+|quite\s+)?(?:correct|right|fine|good|perfect|accurate|sahi|theek)\b[\s.,!]*/i;
const AFFIRM = /^\s*(yes|yep|yeah|yup|correct|right|confirmed?|ok(ay)?|sure|sahi( hai)?|theek( hai)?|haan|ha|done|all good|looks good|perfect)\b/i;
// A confirmation of the summary. It is not only a message that STARTS with "yes": "This is completely correct", "All the details are correct", "That's right" confirm too
// (Shruti: "This is completely correct." was read as extra information, so no call was offered). Anything that corrects, negates or adds ("yes but...") is not one.
const CONFIRM_PHRASE = /\b(this|that|it|all|everything|details?|summary|information|info)\b.{0,30}\b(correct|right|accurate|perfect|good|fine|sahi|theek|thik)\b/i;
const NEGATES = /\b(not|isn[\u2019']?t|aren[\u2019']?t|wasn[\u2019']?t|no|nope|wrong|incorrect|galat|nahi|nahin|but|except|however|instead|actually|change|rectify|replace|update|missing|add|also)\b/i;
const CORRECTS = /\b(but|except|however|wrong|incorrect|galat|instead|actually)\b/i;
// What a confirming message says on top of the confirmation ("I'd like to know the property options and their costs"): a question for the team, never lost.
export const confirmExtra = (t) => {
  const x = String(t || "").trim();
  const m = x.match(AFFIRM_LEAD) || x.match(/^\s*(?:yes|yep|yeah|yup|correct|right|ok(?:ay)?|sure|sahi(?: hai)?|theek(?: hai)?|haan|ha|all good|looks good|perfect)\b[\s.,!\-]*/i);
  const rest = m ? x.slice(m[0].length).trim() : "";
  return rest.split(/\s+/).filter(Boolean).length >= 4 ? rest.slice(0, 300) : "";
};
export const isConfirmation = (t) => {
  const x = String(t || "").trim();
  if (AFFIRM_LEAD.test(x)) return !CORRECTS.test(x) && !/\b(not|isn[\u2019']?t|wasn[\u2019']?t|no)\b/i.test(x.slice(0, 40));
  if (AFFIRM.test(x)) return !CORRECTS.test(x);
  return x.split(/\s+/).length <= 10 && CONFIRM_PHRASE.test(x) && !NEGATES.test(x);
};
// A lead asking us something is waiting for a person, not for the next question.
// "What is the call for?" has a fixed answer, so it never needs a person.
export const CALL_PURPOSE = /\b(purpose|reason|agenda)\b[^.?!]{0,30}\b(call|meeting|talk|discussion)\b|\bwhy\b[^.?!]{0,30}\b(call|talk|speak)\b|\bwhat\b[^.?!]{0,25}\b(call|meeting)\b[^.?!]{0,15}\b(for|about)\b|\bwhat\b[^.?!]{0,30}\b(discuss|talk about|cover)\w*/i;
export const CALL_PURPOSE_TEXT = "The call is a 20-minute conversation with our Founders. They will ask about your event and requirements, answer your questions, and explain how we can help and what happens next. There is no obligation.";
// Keeps a number or email the lead shared in the same message as a question that goes to a person, so it is never lost.
export function holdContact(q, { number = "", email = "" } = {}) {
  const s = { ...q, fields: { ...(q?.fields || {}) } };
  if (number && (!s.fields.number || /^(pending|not shared|shared in this chat)$/i.test(String(s.fields.number)))) s.fields.number = String(number).slice(0, 20);
  if (email && !s.email) s.email = email;
  return s;
}
// Either kind of call is fine ("either", "both", "whichever", "no preference", "depending on who is available"). No single word decides: a lead who also
// says they cannot do a call at all is not covered (DECLINE is read first).
export const DEFER_CALL = /\b(choose|decide|pick|let\s+you\s+know|tell\s+you|confirm|select)\b[^.?!]{0,30}\blater\b|\blater\b[^.?!]{0,30}\b(choose|decide|pick|select)\b|\b(once|after|when)\s+i\s+(know|learn|understand|hear)\b/i;
export const EITHER_CALL = /\b(either(?:\s+(?:is|works?|one))?|both|whichever|any\s?one|no\s+preference|doesn'?t\s+matter|does\s+not\s+matter|depend(?:s|ing)?\s+on\s+(?:who|when|what|which)[^.?!]{0,30}(?:available|free|convenient|suits?))\b/i;
// She would rather be messaged than called ("WhatsApp text", "just message me", "text me on WhatsApp", "chat only"). That is an answer to "Google Meet or phone?":
// no call is offered and no times are sent; the team messages her (Dr. Anjani, L84). A message that also names a kind of call ("WhatsApp video call") is a call answer.
export const TEXT_CHANNEL = /\b(whats\s?app|text(?:s|ing)?|messag\w*|msg|chat(?:ting)?|dm|insta(?:gram)?)\b/i;
const CALL_KIND = /\b(calls?|calling|phone|mobile|video|meet|voice|audio|zoom|google|online)\b/i;
const NO_CALL = /\b(no|not|don'?t|do\s+not|without|rather\s+than|instead\s+of)\b[^.?!]{0,15}\b(calls?|calling|phone|video|meet)\b|\b(only|just)\s+(text|messag\w*|chat|whats\s?app)/i;
export const prefersText = (t) => { const x = String(t || ""); return x.split(/\s+/).filter(Boolean).length <= 12 && TEXT_CHANNEL.test(x) && (!CALL_KIND.test(x) || NO_CALL.test(x)); };
const BARE_ACK = /^\s*(ok(?:ay)?|yes|yeah|yep|sure|hmm+|k)\W*$/i;
const QUESTIONISH = /\?|^\s*(how|what|why|which|where|when|can you|could you|do you|kya|kitna|kitne|kaise|kyun|kaun)\b/i;

export const newState = (fields = {}, source = "WhatsApp", channel = "whatsapp") => ({
  stage: "new", asked: null, source, notes: "", channel,
  fields: Object.fromEntries(["number", ...ORDER].filter((k) => fields[k]).map((k) => [k, fields[k]])),
});

export const confirmText = (name, fields, ack = "", lang = "en") => {
  const hi = lang === "hi";
  const lines = ["number", ...ORDER].filter((k) => fields[k] && !PENDING.test(fields[k])).map((k) => `• ${hi ? HI.label[k] : LABEL[k]}: ${k === "requirement" ? showService(fields[k], lang) : fields[k]}`).join("\n");
  if (hi) return `${ack ? ack + " Humne yeh details note ki hain:" : HI.confirmHead(greetName(name))}\n\n${lines}\n\n${HI.confirmTail}`;
  return `${ack || `Thank you${greetName(name) ? " " + greetName(name) : ""}!`} Here is what we have noted:\n\n${lines}\n\nPlease confirm if this is correct, or reply with anything you would like to add.\n\nOur planner will then reach out with the next steps.`;
};

// "I didn't get you", "what do you mean?", "samajh nahi aaya": the lead did not understand what we wrote. That is never an answer to our question and never
// "something added to the summary": we say it again in simpler words (Zainab, L37).
export const CONFUSED = /\b(i\s+)?(did\s?n[o']?t|didn[\u2019']t|did\s+not|do\s?n[o']?t|don[\u2019']t|do\s+not|could\s?n[o']?t|couldn[\u2019']t|can[\u2019']?t|cannot|not\s+able\s+to)\s+(really\s+|quite\s+|properly\s+)?(get|got|understand|follow|catch)\s*(you|that|this|it|what|your|the)?\b|\bwhat\s+do\s+you\s+mean\b|\bwhat\s+does\s+(that|this|it)\s+mean\b|\bnot\s+(very\s+)?clear\b|\bunclear\b|\bi\s*(am|[\u2019']m)\s+confused\b|\bconfus(ed|ing)\b|\bpardon\b|\bcome\s+again\b|\bsay\s+(that\s+)?again\b|\bsamajh\s+(nahi|nahin)\b|\bkya\s+matlab\b|\bmatlab\s+kya\b|^\W*(huh|sorry\??|what\??|hmm+\??)\W*$/i;
// "Let me know what details you need", "tell me what you need", "aap batao kya chahiye": the lead hands the question back to us. It is not an answer to what we asked
// and nothing is saved from it: we say what we noted, what is still missing and why (Devika, L45).
// The lead asks US to send details without saying which ("Can you share the details here?", Ash): we ask which details she wants, once, instead of a hand-over.
export const ASKS_DETAILS = /^\W*(?:(?:hi|hello|hey)\W+)?(?:(?:can|could|would|will)\s+(?:you|u)\s+(?:please\s+|pls\s+|kindly\s+)?|please\s+|pls\s+|kindly\s+)?(?:share|send|give|tell|provide|text)\s+(?:me\s+|us\s+)?(?:the\s+|your\s+|all\s+(?:the\s+)?|more\s+)?(?:details?|info|information)(?:\s+(?:here|over\s+here|in\s+(?:the\s+)?(?:chat|dm)|on\s+(?:insta|instagram|dm|chat)|please|pls))*\W*$|^\W*(?:what\s+are\s+)?(?:the\s+)?details\s*(?:here|please|pls)?\W*$/i;
export const ASKS_US = /\b(let\s+me\s+know|tell\s+me|please\s+tell|kindly\s+(tell|share)|you\s+tell|aap\s+(hi\s+)?(batao|bataiye|bataye|bolo|boliye))\b.{0,25}\b(what|which|kya|kaun\s+si)\b.{0,25}\b(details?|info|information|need|require\w*|want|chahiye|zarurat)\b|\bwhat\s+(all\s+)?(details?|info|information)\s+(do\s+)?(you|u)\s+(need|want|require)\b|\bwhat\s+(do\s+)?(you|u)\s+(need|want|require)\s+(from\s+(me|us))?\b|\bkya\s+(details?|jaankari|info)\s+(chahiye|chahie|chaiye)\b/i;
const CLEAR = {
  occasion: "We would like to know what you are planning, for example a wedding, an engagement or a birthday.",
  date: "We just need the date of your event. An approximate month is fine too, for example \"February\".",
  location: "Which city or place are you thinking of for the event?",
  guests: "Roughly how many guests will be there? An approximate number is fine.",
  requirement: "We can plan the whole event for you, take care of the decoration only, or do both. Which would you like?",
  number: "We would like your mobile number so our Founders can call you with the details. You are welcome to skip it.",
};
const CLEAR_CONFIRM = "Above are the details we have noted from you. Is everything correct?\n\nJust reply \"yes\" to confirm, or tell us what to change.";
const CLEAR_CALL = `${CALL_PURPOSE_TEXT}\n\nWould you prefer a Google Meet video call or a phone call?`;

// One conversation turn. Pure: returns the new state, a reply, and what happened.
// extracted: optional {date, location, occasion, requirement} pulled out of the message by Claude.
// opener: tailored welcome for the first reply. ack: tailored one-line reaction for every later reply. Both optional; plain defaults otherwise.
// pre: a fixed, published answer (e.g. our starting fees) placed before the next question when they asked about price.
// "Around mid december two thousand twenty six?" / "Delhi?" / "around 200?": a tentative answer to the question we asked, not a question for a person (Nancy, L63).
// A trailing "?" on a short reply that gives what we asked for is dropped; a message that starts with a question word, or has more than one "?", is still a question.
const INTERROG = /^\W*(how|what|why|which|where|when|who|is|are|am|does|do|did|will|would|should|shall|can|could|may|any|kya|kitna|kitne|kaise|kyun|kaun|kab)\b/i;
const UNITS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
// "two thousand twenty six" and "twenty twenty six" become 2026.
export function yearWords(text = "") {
  return String(text).replace(/\b(?:two\s+thousand(?:\s+and)?|twenty)[\s-]+(twenty|thirty)(?:[\s-]+(one|two|three|four|five|six|seven|eight|nine))?\b/gi, (_m, tens, unit) => `20${tens.toLowerCase() === "twenty" ? 2 : 3}${unit ? UNITS[unit.toLowerCase()] : 0}`)
    .replace(/\btwo\s+thousand(?:\s+and)?\s+(one|two|three|four|five|six|seven|eight|nine)\b/gi, (_m, unit) => `200${UNITS[unit.toLowerCase()]}`);
}
function tentativeAnswer(raw, q, extracted) {
  if (q.stage !== "asking" || !q.asked || q.asked === "number" || !/\?\s*$/.test(raw) || (raw.match(/\?/g) || []).length !== 1 || INTERROG.test(raw) || raw.split(/\s+/).length > 10) return false;
  const gave = Object.keys(extracted || {}).some((k) => !["numberAmbiguous", "confused", "correcting", "number"].includes(k) && extracted[k]);
  const shaped = q.asked === "date" ? MONTH_RE.test(raw) || /\b20\d\d\b/.test(yearWords(raw)) : q.asked === "guests" ? /\d/.test(raw) : false;
  return gave || shaped;
}

// A lead who tells us they do not need us (wrong page, not interested, goodbye) gets a short warm close and NO question; the chat is finished (Shivani, L132).
export const CLOSE_LINE = "No problem at all, thank you for writing in. \u{1F33C}";
export function closeResult(q, { text = "", answer = "" } = {}) {
  const s = { ...q, fields: { ...(q.fields || {}) } };
  s.lang = detectLang(text, s.lang);
  s.stage = "done"; s.asked = null; s.closed = true; s.greeted = true;
  s.notes = [s.notes, `Said they do not need our services: ${String(text).replace(/\s+/g, " ").trim().slice(0, 100)}`].filter(Boolean).join(" / ").slice(0, 400);
  return { q: s, kind: "closed", reply: String(answer || "").trim() || (s.lang === "hi" ? HI.closed : CLOSE_LINE), next: "" };
}

const PACKAGE_ASKS = /Are you looking for a package for the entire wedding/i;
const PRE_ASKS = /Are you looking for a package for the entire wedding|Would you like more details\?/i;
// Said once, with the first location answer: a destination or city means they will need a venue, and we do not own one (Vartika, Anil, L126).
export const VENUE_HELP = "As part of planning, we also help you look for the right venue.";
export function advance(q, text, extracted = {}, name = "", opener = "", ack = "", pre = "") {
  const raw = String(text).trim();
  const t = tentativeAnswer(raw, q, extracted) ? yearWords(raw.replace(/\?+\s*$/, "").trim()) : q.asked === "date" ? yearWords(raw) : raw;
  const s = { ...q, fields: { ...q.fields } };
  const prevDate = s.fields.date; // what we held before this message
  const hadLocation = Boolean(q.fields.location); // the venue-help line goes out once, with the first location answer (Vartika, L126)
  s.lang = detectLang(t, s.lang);
  const hi = s.lang === "hi";

  // Claude read that they do not need us: a short close, never the next question (Shivani, L132).
  if (extracted.readIntent === "not_interested" && ["new", "asking"].includes(s.stage)) return closeResult(s, { text: raw });

  // The lead did not understand us: say it again in simpler words, once. A second time in a row goes to a person. Nothing is saved from it.
  const gaveDetail = Object.keys(extracted).some((k) => !["numberAmbiguous", "confused", "correcting"].includes(k) && extracted[k]);
  const confused = ["asking", "confirm", "call"].includes(s.stage) && !gaveDetail && t.split(/\s+/).length <= 14 && (CONFUSED.test(t) || ASKS_US.test(t) || extracted.confused === true);
  if (confused) {
    s.confusedTries = (s.confusedTries || 0) + 1;
    if (s.confusedTries >= 2) return { q: s, kind: "escalate" };
    const sorry = hi ? "Maaf kijiye!" : "Sorry for the confusion!";
    const what = s.stage === "confirm" ? (hi ? "Upar di gayi details sahi hain?\n\nBas \"haan\" likhiye, ya jo badalna ho bataiye." : CLEAR_CONFIRM)
      : s.stage === "call" ? (hi ? HI.callAsk : CLEAR_CALL)
      : (hi ? qText("hi", s.asked) : CLEAR[s.asked] || qText(s.lang, s.asked));
    return { q: s, kind: "clarify", reply: `${sorry}\n\n${what}` };
  }
  delete s.confusedTries;

  // They do not know the answer to the question we asked ("I am not sure of it right now"). That IS an answer: it is kept as theirs,
  // the question is never put to them again, and the flow moves on — usually straight to the call, where the Founders talk it through.
  // Until now only a vague DATE was understood this way; every other question came round again, so the one thing they had just said
  // they could not do was the only way past it (Shefali, L146).
  if (s.stage === "asking" && s.asked && s.asked !== "number" && !s.fields[s.asked] && !gaveDetail && UNSURE.test(t) && t.split(/\s+/).length <= 14) {
    s.fields[s.asked] = UNDECIDED;
    s.asked = null;
  }

  // "Can you share the details here?": which details? Asked once; a second such message goes to a person as before (Ash, L62).
  if (["asking", "confirm", "call"].includes(s.stage) && !s.detailsAsked && !gaveDetail && ASKS_DETAILS.test(t)) {
    s.detailsAsked = true;
    s.notes = [s.notes, "Asked us to share details here (we asked which details)"].filter(Boolean).join(" / ").slice(0, 400);
    return { q: s, kind: "details-ask", reply: hi ? "Zaroor!\n\nAap kaun si details jaanna chahte hain: hamari services, hum kaise kaam karte hain, ya kuch aur?" : "Happy to share!\n\nWhich details would you like to know: our services, how we work, or something else?" };
  }

  if (s.stage === "confirm") {
    if (isConfirmation(t)) {
      s.stage = "call";
      s.confirmed = true; // the WhatsApp summary must not ask them to confirm again
      // They confirmed AND asked something ("It's correct. I'd like to know the property options and costs"): the call is offered as usual, the question is kept
      // and goes to the team (the handler tells them), and the agent stays on the chat.
      const extra = confirmExtra(t);
      if (extra) { s.askedWithConfirm = extra; s.notes = [s.notes, `Asked when confirming: ${extra}`].filter(Boolean).join(" / ").slice(0, 400); }
      return { q: s, kind: "confirmed", extra, reply: hi ? `${HI.confirmed}\n\n${HI.callInvite}` : `Thank you for confirming!\n\n${extra ? "We have noted your question too, and our Founders will go through it with you.\n\n" : ""}${CALL_INVITE}` };
    }
    // They correct a detail in the summary ("please rectify the occasion as wedding"): the detail is replaced and the summary shown again.
    const pick = (k) => (k === "occasion" ? cleanOccasion(extracted[k]) : extracted[k]);
    const changed = isFix(t, extracted) || s.fixAsked ? ORDER.filter((k) => pick(k) && String(pick(k)).slice(0, 80) !== s.fields[k]) : [];
    if (changed.length) {
      for (const k of changed) s.fields[k] = String(pick(k)).slice(0, 80);
      if (s.fields.requirement) s.fields.requirement = normalizeRequirement(s.fields.requirement);
      if (s.fields.date) s.fields.date = normalizeDate(s.fields.date);
      s.notes = [s.notes, `Corrected by lead: ${changed.join(", ")}`].filter(Boolean).join(" / ").slice(0, 400);
      delete s.fixAsked;
      // One thank-you only (it used to say "Thank you, we have updated it." and then "Thank you Ajay!" again).
      return { q: s, kind: "corrected", reply: hi ? `${HI.addition}\n\n${confirmText(name, s.fields, "", s.lang)}` : confirmText(name, s.fields, "Thank you, we have updated it.", s.lang) };
    }
    // Just "wrong" with no detail (Ajay): ask once which detail to change, rather than handing a lead who is correcting us to a person.
    if (BARE_WRONG.test(t) && !s.fixAsked) {
      s.fixAsked = true;
      return { q: s, kind: "fix-ask", reply: hi ? "Maaf kijiye!\n\nKaunsi detail badalni hai?" : "Sorry about that!\n\nWhich detail should we correct?" };
    }
    // They answered the summary with more detail instead of "yes" (Rahul: "Fooding photography decoration each and every thing"). They did not dispute anything,
    // so it is noted for the team and the call is offered as after a confirmation; it used to end with "our planner will be in touch" and no call was ever offered (L60).
    s.notes = [s.notes, t.slice(0, 300)].filter(Boolean).join(" / ");
    s.stage = "call";
    s.confirmed = true;
    return { q: s, kind: "addition", reply: hi ? `Shukriya, humne yeh note kar liya hai.\n\n${HI.callInvite}` : `${ack || "Thank you, we have noted this."}\n\n${CALL_INVITE}` };
  }

  if (s.stage === "call") {
    // L121: Claude read which kind of call she meant, so a question mark or an unlisted word ("Whatsapp call would be fine?") is not sent to a person.
    // A WhatsApp call is a call to her number on WhatsApp; "right now" is noted and the team is told, nothing is promised.
    const cr = extracted.callRead;
    if (cr && s.lang !== "hi") {
      s.stage = "done";
      s.callPref = cr.pref === "meet" || cr.pref === "either" ? "meet" : "phone";
      if (cr.pref === "whatsapp") { s.callChannel = "whatsapp"; s.notes = [s.notes, "Prefers a WhatsApp call"].filter(Boolean).join(" / ").slice(0, 400); }
      if (cr.pref === "either") s.notes = [s.notes, "Said either a video call or a phone call is fine"].filter(Boolean).join(" / ").slice(0, 400);
      if (cr.rightNow) { s.rightNow = true; s.notes = [s.notes, "Asked to speak right now"].filter(Boolean).join(" / ").slice(0, 400); }
      return {
        q: s, kind: "call-pref",
        reply: cr.pref === "whatsapp" ? "Wonderful!\n\nA WhatsApp call works for us. We will share a few available times with you shortly. \u{1F33C}"
          : cr.pref === "either" ? "Either works for us!\n\nWe will share a few available times with you shortly. \u{1F33C}"
          : cr.pref === "meet" ? "Wonderful!\n\nWe will share a few available times with you shortly, along with the Google Meet link. \u{1F33C}"
          : "Wonderful!\n\nWe will share a few available times with you shortly, and our Founders will call you on this number. If you would prefer a different number, just reply with it. \u{1F33C}",
      };
    }
    if (DECLINE.test(t) && !EITHER_CALL.test(t)) {
      s.stage = "done";
      return { q: s, kind: "call-declined", reply: hi ? HI.declined : "No problem at all.\n\nOur planner will be in touch with the next steps. 🌼" };
    }
    if (prefersText(t)) {
      s.stage = "done";
      s.callPref = "text";
      s.notes = [s.notes, "Prefers WhatsApp or text messages, not a call"].filter(Boolean).join(" / ").slice(0, 400);
      return { q: s, kind: "call-text", reply: hi ? "Zaroor!\n\nHamari team aapko WhatsApp par message karegi. \u{1F33C}" : "Of course!\n\nOur team will message you on WhatsApp with the details. If you would like a short call with our Founders later, just let us know. \u{1F33C}" };
    }
    // "Can we do either depending on who is available?" is an answer, not a question for a person: either works, so the times are offered (Anjana, L52).
    if (EITHER_CALL.test(t)) {
      s.stage = "done";
      s.callPref = "meet";
      s.notes = [s.notes, "Said either a video call or a phone call is fine"].filter(Boolean).join(" / ").slice(0, 400);
      return { q: s, kind: "call-pref", reply: "Either works for us!\n\nWe will share a few available times with you shortly. \u{1F33C}" };
    }
    const pref = /\b(video|meet|google|online|zoom)\b/i.test(t) ? "meet" : /\b(phone|voice|call me|normal call|regular call|mobile|audio)\b/i.test(t) ? "phone" : null;
    if (pref) {
      s.stage = "done";
      s.callPref = pref;
      return {
        q: s, kind: "call-pref",
        reply: pref === "meet"
          ? "Wonderful!\n\nWe will share a few available times with you shortly, along with the Google Meet link. 🌼"
          : "Wonderful!\n\nWe will share a few available times with you shortly, and our Founders will call you on this number. If you would prefer a different number, just reply with it. 🌼",
      };
    }
    // "Can I choose later once I know more about the founders?" is an answer: the type of call is chosen later, with the times (Rishabh, L82).
    if (DEFER_CALL.test(t) && !CALL_PURPOSE.test(t)) {
      s.stage = "done";
      s.callPref = "either";
      s.notes = [s.notes, "Wants to choose the type of call later"].filter(Boolean).join(" / ").slice(0, 400);
      return { q: s, kind: "call-pref", reply: "Of course, there is no pressure.\n\nOur Founders speak with every client on a short call of about 20 minutes, with no obligation, and answer any questions you have.\n\nWe will share a few available times with you shortly, and you can choose the type of call then. \u{1F33C}" };
    }
    if (CALL_PURPOSE.test(t)) {
      if (extracted.number && (!s.fields.number || PENDING.test(s.fields.number))) s.fields.number = String(extracted.number).slice(0, 20);
      return { q: s, kind: "call-ask", reply: `${CALL_PURPOSE_TEXT}\n\n${hi ? HI.callAsk : "Would you prefer a Google Meet video call or a phone call?"}` };
    }
    if (QUESTIONISH.test(t)) return { q: s, kind: "escalate" };
    s.callTries = (s.callTries || 0) + 1;
    if (s.callTries >= 2) {
      s.stage = "done";
      s.callPref = "either";
      return { q: s, kind: "call-pref", reply: "Thank you!\n\nOur team will be in touch to arrange a time that suits you. 🌼" };
    }
    return { q: s, kind: "call-ask", reply: hi ? HI.callAsk : "Just to check, would you prefer a Google Meet video call or a phone call?" };
  }

  const firstTurn = s.stage === "new";
  if (!firstTurn && !pre && QUESTIONISH.test(t)) return { q: s, kind: "escalate" };

  const order = orderOf(s);
  // Digits that answer another question ("120-150" to "how many guests?") are not a phone number that lost a digit.
  // Also when that answer is already saved from Claude's reading of the same message (L154): "100-120" was then taken for a broken phone
  // number and the agent nearly sent "That number looks incomplete" to a lead who had just given her guest count (Ramjee, L156).
  const digitsOf = (v) => String(v || "").replace(/\D/g, "");
  const sameAnswer = s.asked && s.fields[s.asked] && digitsOf(t) && digitsOf(s.fields[s.asked]).includes(digitsOf(t));
  if (extracted.numberAmbiguous && SHORT_DIGITS.test(t) && ((s.asked && s.asked !== "number" && !s.fields[s.asked]) || sameAnswer || ORDER.some((k) => s.fields[k] && digitsOf(s.fields[k]) === digitsOf(t)))) delete extracted.numberAmbiguous;
  // A number shared late (after "later") still counts, wherever in the chat it arrives.
  let lateNumber = false;
  if (extracted.number && (!s.fields.number || PENDING.test(s.fields.number))) { lateNumber = !firstTurn && (s.asked !== "number" || Boolean(s.numFixAsked)); s.fields.number = String(extracted.number).slice(0, 20); }
  // An incomplete number (a digit missing) while we still need it: ask for the full number again, once, wherever the chat is.
  // The next reply is then read as the number; after that the questions carry on where they were.
  if (!firstTurn && !pre && extracted.numberAmbiguous && s.asked !== "number" && !s.numFixAsked && (!s.fields.number || s.fields.number === "Pending")) {
    s.numFixAsked = true; s.asked = "number"; s.numTries = 1; delete s.fields.number;
    return { q: s, kind: "ask", reply: INCOMPLETE_NUMBER };
  }
  // A correction ("please rectify the occasion as wedding") replaces what we hold; otherwise only empty answers are filled.
  const fix = !firstTurn && isFix(t, extracted);
  const fixed = [];
  for (const k of order) {
    const val = k === "occasion" ? cleanOccasion(extracted[k]) : extracted[k];
    if (k !== "number" && val && (!s.fields[k] || (fix && s.fields[k] !== String(val).slice(0, 80)))) {
      if (s.fields[k]) fixed.push(k);
      s.fields[k] = String(val).slice(0, 80);
    }
  }
  // "and Jim Corbett" after "Rishikesh" adds a second place instead of being dropped (Rupali, L88).
  if (!firstTurn && !fix && extracted.location && s.fields.location && /^\s*(and|also|plus|or)\b/i.test(t) && !s.fields.location.toLowerCase().includes(String(extracted.location).toLowerCase())) s.fields.location = `${s.fields.location}, ${extracted.location}`.slice(0, 80);
  if (fixed.length) s.notes = [s.notes, `Corrected by lead: ${fixed.join(", ")}`].filter(Boolean).join(" / ").slice(0, 400);

  // The mobile number: never taken from free text. Not given yet -> explain once, then move on without pushing.
  let numberNote = "";
  // A plain "hi" or "ok" is not an answer to "may I have your number?" and not a refusal: it is answered like a person would, and the number is asked
  // again once, gently. No "No spam" speech and no jump to the next question (mr_and_mrs, L52).
  if (!firstTurn && s.asked === "number" && !s.fields.number && !pre && !s.greetNumberAsked && (GREETING.test(t) || BARE_ACK.test(t))) {
    s.greetNumberAsked = true;
    return { q: s, kind: "ask", reply: s.lang === "hi" ? qText("hi", "number") : `${GREETING.test(t) ? "Hello!" : "Thank you!"}\n\nWhenever you are ready, may I have your mobile number so our Founders can confirm a few details?\n\nNote: Please include the country code if it is outside India. \u{1F33C}` };
  }
  if (!firstTurn && s.asked === "number" && !s.fields.number && pre && (REFUSE.test(t) || HERE_ONLY.test(t))) s.fields.number = "Not shared"; // answered first, never asked again
  if (!firstTurn && s.asked === "number" && !s.fields.number && !pre) {
    s.numTries = (s.numTries || 0) + 1;
    if (extracted.numberAmbiguous && s.numTries < 2) {
      return { q: s, kind: "ask", reply: INCOMPLETE_NUMBER };
    }
    const aboutOther = Object.keys(extracted).some((k) => k !== "number" && k !== "numberAmbiguous" && k !== "readIntent" && k !== "confused" && extracted[k]) || // readIntent and confused say how Claude read the message, not what she answered (Anjali, L107)
       (OTHER_TOPIC.test(t) && !REFUSE.test(t) && !HERE_ONLY.test(t));
    if (aboutOther) {
      s.fields.number = "Pending"; // they answered something else: carry on with that, ask for the number once only, no explanation
    } else if (REFUSE.test(t) || HERE_ONLY.test(t)) {
      s.fields.number = "Not shared";
      numberNote = "No problem, we will continue right here.";
    } else {
      s.fields.number = "Pending";
      if (!GREETING.test(t) && !BARE_ACK.test(t)) numberNote = "Happy to continue here.\n\nA number simply helps our Founders reach you with exact details. No spam, just one call. You can share it whenever you like. 🌼";
    }
  }
  // Without extraction, a reply to a question we asked is taken as the answer to that question.
  // (Not when they clearly answered something else instead, e.g. a date in reply to "wedding or reception?": the date is kept and the question is asked again.)
  let remark = false;
  // Claude read the chat first (understandChat): when it says the message does not answer what we asked, the words are never saved as the answer (Rupali, L88).
  const notAnAnswer = Boolean(extracted.readIntent) && extracted.readIntent !== "answering";
  const gaveOther = Object.keys(extracted).some((k) => k !== "number" && k !== "numberAmbiguous" && k !== "readIntent" && extracted[k]);
  if (!firstTurn && t && !pre && s.asked && s.asked !== "number" && !s.fields[s.asked] && !GREETING.test(t) && !gaveOther && !extracted.number && !extracted.numberAmbiguous) {
    if (s.asked === "occasion") { // only a real occasion is saved; anything else ("Apologies", "ok") is asked about again, once, then kept as "Others"
      const occ = cleanOccasion(t);
      if (occ) s.fields.occasion = occ;
      else { s.occTries = (s.occTries || 0) + 1; if (s.occTries >= 2) { s.fields.occasion = "Others"; s.notes = [s.notes, `Occasion unclear: "${t.slice(0, 60)}"`].filter(Boolean).join(" / ").slice(0, 400); } }
    } else if (notAnAnswer || (ABOUT_NUMBER.test(t) && t.split(/\s+/).length >= 3)) remark = true; // "this is my fiancé's number" is about the number, not the answer to the question we asked (Rupali, L88)
    else s.fields[s.asked] = t.slice(0, 80);
  }
  if (lateNumber && !numberNote) numberNote = "Thank you, I have noted your number. 🌼";

  // A message that is only a date ("Nov 2027", "15 Dec") is kept as the date even when the reader missed it, in the first message too (Rishav, L65).
  if (!s.fields.date && (s.stage === "asking" || s.stage === "new") && t.split(/\s+/).length <= 4 && MONTH_RE.test(t) && (/\b20\d\d\b/.test(t) || /\b\d{1,2}(st|nd|rd|th)?\b/.test(t)) && !/\?/.test(t)) {
    s.fields.date = normalizeDate(t).slice(0, 80);
  }
  // A year given on its own, or a month that completes a year we asked about, is joined to what they said before (L59).
  if (s.stage === "asking" || s.stage === "new") {
    const patched = datePatch(t, prevDate, s.partialYear);
    const lastLine = String(t).split(/\n+/).filter(Boolean).at(-1) || "";
    if (patched && (s.asked === "date" || s.partialYear || /\*/.test(lastLine) || isFix(t, extracted))) { s.fields.date = patched; delete s.partialYear; }
  }
  // Tidy what they gave. A date that is too vague to use is asked about once more, gently; the second answer is accepted as it is.
  let retryDate = false;
  if (s.fields.requirement) s.fields.requirement = normalizeRequirement(s.fields.requirement);
  if (s.fields.date) {
    if (!s.dateTried && isVagueDate(s.fields.date)) { s.dateTried = true; const y = String(s.fields.date).match(YEAR_ONLY); if (y) s.partialYear = y[1]; delete s.fields.date; retryDate = true; }
    else s.fields.date = normalizeDate(s.fields.date);
  }

  if (s.channel === "instagram" && !s.numAfter && !s.fields.number && firstTurn) s.numAfter = ORDER.find((k) => !s.fields[k]) || ""; // the one detail asked before the number
  // Our own answer already ends with a question (the package question, or "Would you like more details?"): no second question is put on the same message, and the
  // services question is never asked again in the flow, whichever words it came in (Ash, L80). Their reply to the package question is still taken as the answer.
  const preAsks = Boolean(pre) && !retryDate && PRE_ASKS.test(pre);
  if (preAsks) s.serviceAsked = true;
  const next = retryDate ? "date" : orderOf(s).find((k) => !s.fields[k] && !(k === "requirement" && s.serviceAsked));
  if (next || preAsks) {
    s.stage = "asking";
    s.asked = preAsks ? (PACKAGE_ASKS.test(pre) ? "requirement" : null) : next;
    // A first reply stays short: no links and no extra explanation, just the answer and one question. Links come later, with the summary.
    const brief = firstTurn && pre ? pre.split("\n\n").filter((p) => p.trim() && !/https?:\/\/|explained in detail here/i.test(p)).join("\n\n") : pre;
    const answer = brief ? `${brief}\n\n` : "";
    // Already welcomed a moment ago ("Hi" -> "How can we help you today?"): do not welcome them a second time.
    // If they said what they want (decor, planning), the opening answers it in fixed words. Otherwise the written opener, otherwise the standard one.
    const svc = firstTurn && !brief ? serviceLine(t) : "";
    const standard = s.greeted ? "" : hi ? HI.welcome(greetName(name)) : welcomeText(name);
    const welcome = svc ? [standard, svc].filter(Boolean).join("\n\n") : brief ? standard : opener || standard; // when we are already answering a question, the plain welcome is enough
    const gotLocation = !hadLocation && Boolean(s.fields.location) && !/^(pending|not shared|not provided|shared in this chat)$/i.test(String(s.fields.location)) && !s.venueHelpTold && !hi && !preAsks;
    if (gotLocation) s.venueHelpTold = true;
    const venueLine = gotLocation ? `${VENUE_HELP}\n\n` : "";
    const lead = firstTurn
      ? `${welcome ? welcome + "\n\n" : ""}${answer}${venueLine}${hi ? HI.intro + "\n\n" : ""}`
      : `${ack ? ack + "\n\n" : ""}${numberNote ? numberNote + "\n\n" : ""}${answer}${venueLine}`; // later questions stand on their own; a short reaction only when one was written
    if (preAsks) return { q: s, kind: "ask", reply: lead.trim() };
    const sameAgain = !firstTurn && !ack && !numberNote && !retryDate && q.stage === "asking" && next === q.asked && (gaveOther || remark) && !pre && !(next === "occasion" && s.occTries === 1); // "Noted, thank you!" is never added after we answered their question: there was nothing to note (Anil, L126)
    // Claude read the chat and could not make sense of the reply: say so, apologise, and ask again (Swati, L90). Other kinds of non-answer keep the short thank-you.
    const misread = !firstTurn && !ack && !numberNote && !retryDate && q.stage === "asking" && next === q.asked && notAnAnswer && extracted.readIntent === "other" && !gaveOther && !pre;
    return { q: s, nudge: Boolean(retryDate || misread || sameAgain), kind: "ask", reply: lead + (misread ? (hi ? "Maaf kijiye, mujhe yeh samajh nahi aaya.\n\n" : "Sorry, I did not understand that.\n\n") : sameAgain ? (hi ? "Shukriya, humne note kar liya.\n\n" : "Noted, thank you!\n\n") : "") + (retryDate ? (hi ? HI.dateRetry : s.partialYear ? `Noted, ${s.partialYear}! Roughly which month are you thinking of?` : DATE_RETRY) : next === "occasion" && s.occTries === 1 ? OCCASION_HINT : qText(s.lang, next)) };
  }
  s.stage = "confirm";
  s.asked = null;
  let reply = confirmText(name, s.fields, ack, s.lang);
  if (pre) reply = `${pre}\n\n${reply}`; // an answer to what they asked is never dropped because their last answer completed the details (Prachi, L92)
  // If the number is still missing, one last gentle ask, and never again.
  if (s.channel === "instagram" && PENDING.test(s.fields.number || "") && s.fields.number === "Pending" && !s.numLastAsk) {
    s.numLastAsk = true;
    if (!hi) reply = reply.replace("Our planner will then reach out with the next steps.", "If you are comfortable, you can also share your mobile number here.\n\nNote: Please include the country code if it is outside India.\n\nOur planner will then reach out with the next steps.");
  }
  return { q: s, kind: "summary", reply };
}

// ---- After the conversation is finished (call booked, declined, ...): the lead's later messages are answered by Claude, in context. ----
// What the assistant is told about where the chat stands.
export function doneContext(q) {
  const f = q.fields || {};
  const known = Object.entries(f).filter(([, v]) => v && !PENDING.test(v)).map(([k, v]) => `${LABEL[k] || k}: ${v}`).join("; ") || "nothing yet";
  const call = q.callBooked
    ? `A call with our Founders is booked for ${q.callBooked.label || "the time already confirmed"}${q.callBooked.email ? `; the calendar invite went to ${q.callBooked.email}` : ""}.`
    : q.closed ? "They told us they do not need our services. Reply briefly and kindly; do not sell, do not ask for details, do not offer a call unless they ask."
    : q.callPref === "declined" || q.stage === "done" ? "No call is booked yet; our team will be in touch." : "";
  const missed = q.missedCall ? ` We could not connect on the call${q.missedCall.label ? ` booked for ${q.missedCall.label}` : ""}; we wrote to ask whether they would like to connect at a different time.` : "";
  return `${call}${missed} Details we hold: ${known}.${q.notes ? ` Notes: ${q.notes}` : ""}`;
}

// Pure: save what the lead just told us. Contact details and event details go into the record; the words go into the notes.
export function applyAfter(q, text, { number = "", email = "", fields = {} } = {}) {
  const s = { ...q, fields: { ...q.fields } };
  const bits = [];
  if (number) { if (s.channel === "instagram") s.fields.number = number; else bits.push(`Another number: ${number}`); }
  if (email) bits.push(`Email: ${email}`);
  for (const k of ORDER) if (fields[k]) { s.fields[k] = String(fields[k]).slice(0, 80); bits.push(`${LABEL[k]} updated: ${s.fields[k]}`); }
  if (!number && !email && !Object.keys(fields).length) bits.push(`Message: ${String(text || "").trim().slice(0, 160)}`);
  s.notes = [s.notes, ...bits].filter(Boolean).join(" / ").slice(0, 400);
  return s;
}

// The one line that restates what we are waiting for, added to a nudge. Fixed wording; the AI never writes the question.
export function nudgeAsk(q) {
  const hi = q?.lang === "hi";
  switch (q?.stage) {
    case "asking": return qText(q.lang, q.asked) || "";
    case "confirm": return hi ? HI.nudgeConfirm : "Just reply \"yes\" if the details we noted are correct, or tell us what you would like to change.";
    case "call": return hi ? HI.callAsk : "Would you prefer a Google Meet video call or a phone call?";
    case "slots": return hi ? HI.nudgeSlots : "Please reply with the number of the time that suits you, or tell us another day and time.";
    case "email": return hi ? HI.nudgeEmail : "Could you share your email address or mobile number, so we can confirm your call?";
    default: return "";
  }
}

// When they answered our number question but Instagram showed it as a "Phone number" card and no text came through: take it as given
// (it is in the chat for the team to read), thank them and carry on, so the chat never gets stuck asking the same thing again.
export function numberInChat(q, name = "") {
  const s = { ...q, numCard: true, fields: { ...q.fields, number: "Shared in this chat" } }; // numCard: to be checked against the real chat
  return advance(s, "", {}, name, "", "Thank you, I have noted your number. 🌼");
}

// A chat paused only because the AGENT handed over softly (an addition to the summary, no person has written) is not closed to the lead: when we ask them for their
// number afterwards (the check-in) and they send it, it is the answer to our question, never dropped in silence, and the call times are offered (Siddharth, L39).
// Our own hand-over (a question the agent could not read) must not swallow the lead's answer to the call question that was still open
// ("Phone call sounds good."): the chat resumes so the times are offered (Anjana, L52). Never when a person wrote in the chat since.
export const teamSpokeSince = (history = [], lastOutText = "") => {
  const flat = (x) => String(x || "").replace(/\s+/g, " ").trim().slice(0, 40);
  const lastUs = [...(history || [])].reverse().find((m) => m.from === "us");
  const mine = flat(lastOutText);
  if (!mine) return true; // cannot tell: treated as a person having written
  return Boolean(lastUs) && flat(lastUs.text) !== mine;
};
const CALL_ANSWER = /\b(video|meet|google|online|zoom|phone|voice|call me|normal call|regular call|mobile|audio)\b/i;
export function resumeOnCallAnswer(c = {}, text = "", history = []) {
  if (!c.esc || !c.q || c.q.stage !== "call" || c.q.callBooked?.eventId || c.dnc || c.kind === "vendor" || c.jobSeeker || c.humanSpoke) return false;
  if (c.escReason !== "lead-question") return false;
  if (teamSpokeSince(history, c.lastOutText)) return false;
  const t = String(text || "");
  return EITHER_CALL.test(t) || (CALL_ANSWER.test(t) && !/\?/.test(t));
}
export const SOFT_HANDOVERS = new Set(["lead-added-details"]);
// A chat the agent itself paused because the lead added details after the summary (the old behaviour, L60) is not closed to them: their next message ("That sounds perfect.")
// resumes it, so the summary reply and the call offer follow. Never once a person wrote in the chat, or the call is booked (Sonal).
export function resumeAfterAddition(c = {}, history = []) {
  if (!c.esc || c.escReason !== "lead-added-details" || c.q?.stage !== "confirm" || c.q?.callBooked?.eventId || c.dnc || c.kind === "vendor" || c.jobSeeker || c.humanSpoke) return false;
  return !teamSpokeSince(history, c.lastOutText);
}
export function resumeOnNumber(c = {}, { shared = false } = {}) {
  if (!shared || !c.esc || !c.q || c.q.callBooked?.eventId || c.dnc || c.kind === "vendor" || c.jobSeeker) return false;
  const soft = c.escReason ? SOFT_HANDOVERS.has(c.escReason) : c.q.stage === "confirm"; // chats paused before escReason was saved: a summary nobody answered
  const weAsked = /\b(number|whatsapp|contact)\b/i.test(String(c.lastOutText || "")) && /\?/.test(String(c.lastOutText || ""));
  return soft && weAsked && Number(c.lastOut || 0) > Number(c.escAt || 0);
}
