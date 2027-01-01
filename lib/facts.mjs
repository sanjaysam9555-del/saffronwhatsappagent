// Fixed facts from saffroncollective.in (the source of truth). The agent only ever repeats these, word for word.
// It never writes a price, a total, a discount or availability itself. ONE exception, given by Swati (L40): a question about the TOTAL cost of a wedding
// ("what's your starting budget, inclusive of all costs") or whether we can do it within a budget is answered by Claude in its own words from BUDGET_FACTS
// below, with every figure checked by checkBudgetText; if Claude cannot be used or says anything else, the fixed text (budgetFallback) is sent.

// Words that ask about our fee. These get the published answer below.
export const PRICE_Q = /\b(prices?|pricing|costs?|charges?|fees?|quotes?|quotation|rates?|packages?|how much|commission|percentage|percent)\b|₹\s?\d|rs\.?\s?\d|कीमत|रेट/gi;

const AMOUNT = /(?:₹|rs\.?\s?)?\s?(\d+(?:\.\d+)?)\s?(lakhs?|lacs?|l|crores?|cr|k|thousand)\b/i;

// Budget the lead volunteers, in lakhs: "budget 60-70k" -> 0.6, "6 lakh" -> 6, "1.5 cr" -> 150. null if none.
export function budgetLakhs(text = "") {
  const m = String(text).match(AMOUNT);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const u = m[2].toLowerCase();
  if (/^(l|lakh|lakhs|lac|lacs)$/.test(u)) return n;
  if (/^(cr|crore|crores)$/.test(u)) return n * 100;
  return n / 100; // k / thousand
}

// Money words a person must answer (payment, discount, contract...). Asking our fee or volunteering a budget is NOT one of these.
// "Budget" alone is a detail they volunteer (noted, never questioned); "advance" is money only as a payment ("book in advance" is not).
const HARD = /\b(payments?|pay|invoice|advance (payment|amount|token)|token amount|discounts?|negotiat\w*|contract|agreement|refund)\b|₹|rs\.?\s?\d|कीमत|रेट|पेमेंट/i;
export function hardMoney(text = "") {
  let t = String(text).replace(PRICE_Q, " ");
  if (budgetLakhs(text) !== null) t = t.replace(AMOUNT, " ").replace(/\bbudget\b/gi, " ").replace(/₹|rs\.?/gi, " ");
  return HARD.test(t);
}
export const isPriceQuestion = (text = "") => { PRICE_Q.lastIndex = 0; return PRICE_Q.test(text); };

// "Can you send the package details?" with no tier named and no fee asked (Hansika, L74): we do not guess which package. We ask what they are looking for, so the right details go out.
// Anyone who names a tier (full, partial, day-of, décor) or asks the fee gets the published answer instead.
const TIER_NAMED = /\b(full|partial|day[- ]of|coordination|planning|planner|d[eé]cor\w*|styling|entire|whole)\b/i;
// What the owner listed (Swati, L74): cost, amount, price, package, details... Fallback only: Claude's reading of the chat (asks_package) decides first.
const GENERIC_ASK = /\b(packages?|prices?|pricing|costs?|amounts?|charges?|fees?|rates?|quotes?|quotation|how much|brochure|catalogue)\b|\b(share|send|give|need|want|tell|provide|know)\b.{0,25}\b(details|info|information)\b|\b(details|info)\b.{0,20}\b(please|pls|plz)\b/i;
const NOT_GENERIC = /\b(i|we)(?:'ll| will| shall| can| am| are)?\s+(?:share|send|give|provide)\b|\b(my|our|your|contact|phone|number|address|venue|account|bank|payment)\b.{0,12}\b(details|info)\b/i;
export const isPackageAsk = (text = "") => GENERIC_ASK.test(text) && !TIER_NAMED.test(text) && !NOT_GENERIC.test(text) && !AMOUNT.test(text) && !hardMoney(text) && !budgetQuestionKind(text);
// Claude's reading decides when there is one; the word list is only the net for when Claude could not read (Divyansh, L124: "customized packages near Rishikesh" is a question for us, not a request for the package details).
export const packageAsked = (text = "", read = null) => (read && typeof read.asksPackage === "boolean" ? read.asksPackage : isPackageAsk(text));
export const PACKAGE_CLARIFY = "Happy to share the right details. Are you looking for a package for the entire wedding, a décor package, or a planning package? Let us know what details you need, and we will send you the right ones.";
// The package question is put once (L74, L80). Once they have answered it ("Entire wedding"), or we have asked it and they carried on, a later "share the details" gets the published answer for what they chose, never the question again (Neha, L85).
export const packageReply = (q) => { const r = String(q?.fields?.requirement || ""); return r && !/^(pending|not shared|shared in this chat)$/i.test(r) ? priceAnswer(r) : q?.serviceAsked ? priceAnswer("") : PACKAGE_CLARIFY; };

const PRICING_LINK = "See what each tier includes: https://saffroncollective.in/pricing";
const DECOR = /\b(d[eé]cor\w*|styling|flowers?|floral|mandap)\b/i;
const FULL_ONLY = /\b(full|end[- ]to[- ]end|complete|planning|planner)\b/i;
const DAYOF = /\b(day[- ]of|day coordination|coordination|coordinator)\b/i;
const PARTIAL = /\bpartial\b/i;

// The published answer. Fixed wording; only the choice of which lines to show depends on what they asked.
export function priceAnswer(text = "") {
  const closing = `Our Founders will walk you through the exact scope on a quick call.\n\n${PRICING_LINK}`;
  if (DECOR.test(text) && !FULL_ONLY.test(text)) {
    return `Décor & Styling is quoted based on your venue, scale and design, so it is custom for each event. Our Founders will walk you through it on a quick call.\n\nSee what is included: https://saffroncollective.in/services/wedding-decoration`;
  }
  if (PARTIAL.test(text)) return `Our Partial Planning starts at ₹2 lakh, as a flat fee.\n\n${closing}`;
  if (DAYOF.test(text) && !FULL_ONLY.test(text.replace(DAYOF, ""))) return `Our Wedding Day Coordination starts at ₹1 lakh, as a flat fee.\n\n${closing}`;
  return (
    "Our fee is a flat fee, never a percentage of your budget.\n\n" +
    "• Full Wedding Planning: starts at ₹3.5 lakh\n" +
    "• Partial Planning: starts at ₹2 lakh\n" +
    "• Wedding Day Coordination: starts at ₹1 lakh\n" +
    "• Décor & Styling: custom, based on your requirement\n\n" +
    closing
  );
}

// "What does 3 lakh include?" / "What's included in ₹3.5 lakh?" / "what are the deliverables": answered from the website's pricing page, word for word
// (https://saffroncollective.in/pricing). Never written by the AI. An amount is never promised to buy anything: only a tier's own published start price is repeated.
const INCL_GENERIC = /\b(inclusions?|deliverables?|what(?:'s|\u2019s|\s+is|\s+are)\s+(?:all\s+)?(?:included|covered)|what\s+(?:do|will|would)\s+(?:i|we)\s+get|what\s+(?:all\s+)?(?:do|does)\s+(?:it|you|your\s+\w+)\s+(?:include|cover))\b|kya\s+(?:kya\s+)?(?:milta|included|include\s+hai)/i;
const INCL_SPECIFIC = /\bwhat\b.{0,40}\b(inclu\w*|incl|cover\w*)\b/i; // inclu\w* also takes the typo \"inclued\" (Anjora, L67)
const TIERS = /\b(full|partial|day[- ]of|coordination|planning|planner|package|tier|plan|d[eé]cor\w*|styling)\b/i;
// "Planning includes all aspects!?" (Ananya): a tier named, "includes / covers / all aspects / everything", asked with a "?": the same published answer.
const INCL_CHECK = /\b(includes?|included|inclusive|covers?|covered)\b.{0,30}\b(all|everything|every|aspects?|stages?|decor\w*|catering|venue|vendors?)\b|\b(all|everything)\b.{0,15}\b(included|covered|aspects?)\b|\ball\s+aspects?\b/i;
// Typos of "include" that people really type ("inclued", "incudes", "includs", "inclides") read as the word, so the question is still understood (Anjora, Radhika, L70).
const INCLUDE_WORDS = ["include", "includes", "included", "including"];
const editDistance = (a, b) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
};
export const fixIncludeTypos = (text = "") => String(text).replace(/[A-Za-z]{5,9}/g, (w) => {
  const l = w.toLowerCase();
  if (INCLUDE_WORDS.includes(l) || !l.startsWith("inc")) return w;
  const best = INCLUDE_WORDS.map((x) => [editDistance(l, x), x]).sort((a, b) => a[0] - b[0])[0];
  return best[0] <= 2 && l.length >= 6 ? best[1] : w; // "income", "incoming", "inclusive" are too far from the word, or their own words
});
export const isInclusionsQuestion = (text = "") => {
  const t = fixIncludeTypos(text);
  return INCL_GENERIC.test(t) || (INCL_SPECIFIC.test(t) && (AMOUNT.test(t) || TIERS.test(t))) || (/\?/.test(t) && INCL_CHECK.test(t) && TIERS.test(t) && t.split(/\s+/).length <= 14);
};

const INCL = {
  full: "Full Wedding Planning (starts at ₹3.5 lakh, flat fee) covers all 7 stages, from the first call to the last dance:\n• Budget architecture from day one\n• A single point of contact for the full timeline\n• Venue sourcing, shortlisting and contract negotiation\n• Design direction across every function\n• Everything in Partial Planning and Wedding Day Coordination",
  partial: "Partial Planning (starts at ₹2 lakh, flat fee), from the venue hunt to the wedding day:\n• Vendor shortlisting and vetting across every category\n• Contract negotiation before signing\n• Budget tracking from the point of engagement\n• Everything in Wedding Day Coordination",
  dayof: "Wedding Day Coordination (starts at ₹1 lakh, flat fee):\n• Final vendor confirmations across every function\n• A day-of run sheet and master timeline\n• An on-ground team of 4 from setup through teardown\n• A contract sanity-check before final payments go out",
  decor: "Décor & Styling (custom, based on your requirement):\n• Concept design with mood-boards and 3D venue renderings\n• Floral artistry (installations, mandaps, table-scapes, bouquets)\n• Custom set design, lighting and bespoke fabrication\n• An on-site styling team for last-mile detailing across every function",
};
export function inclusionsAnswer(text = "") {
  const t = String(text);
  const amount = budgetLakhs(t);
  let pick = "";
  if (/\bpartial\b/i.test(t)) pick = "partial";
  else if (/\b(day[- ]of|day coordination|coordination|coordinator)\b/i.test(t) && !/\b(full|end[- ]to[- ]end)\b/i.test(t)) pick = "dayof";
  else if (DECOR.test(t) && !FULL_ONLY.test(t)) pick = "decor";
  else if (/\b(full|end[- ]to[- ]end|complete)\b/i.test(t) || amount === 3.5) pick = "full";
  const closing = "Hospitality is quoted separately from our planning fee.\n\nSee the full details here, including how each planning option differs and what you receive: https://saffroncollective.in/pricing\n\nWould you like more details? Just let us know, our Founders would be happy to walk you through the exact scope on a quick call.";
  if (pick) return `${INCL[pick]}\n\n${closing}`;
  return `Here is what each of our planning options includes:\n\n${INCL.full}\n\n${INCL.partial}\n\n${INCL.dayof}\n\nDécor & Styling is custom for each event and can be added to any of these.\n\n${closing}`;
}

// The site says a typical wedding with us starts around ₹40 lakh total spend. The agent never says this to a lead;
// it only tells the team when a lead mentions less, so a person decides.
export const MIN_BUDGET_LAKHS = 40;

// ---- The total wedding budget (Swati, L40). Context for Claude, not a script. ----
export const BUDGET_FACTS = [
  "Our planning fee is a flat fee, never a percentage of the budget. Full Wedding Planning starts at 3.5 lakh rupees.",
  "The wedding budget itself is entirely the client's choice. It depends on the venue, the number of guests and their preferences, from the venue to the guest count.",
  "As an idea only: a whole wedding can range from about 30 lakh rupees for 100 guests to about 60 lakh rupees for 250 guests.",
  "The prices go up and down with the choice of venue: for example a 3-star venue can cost around 40% less than a 5-star, and so on.",
  "Invite them to share how, when and where they envision their wedding, and say we will take care of everything that comes with it.",
  "If they ask whether we can do it within a budget, for a particular style, or something similar: say we can certainly get it done and it entirely depends on their preferences. No figures.",
].join("\n");

// ---- Simple questions asked in the middle of the questions (Kishancha, L57). Context for Claude, not a script. ----
export const SERVICE_FACTS = [
  "Saffron Collective is a luxury wedding and event planning company based in Gurugram (Delhi NCR).",
  "We plan weddings and events across Delhi NCR and across India, including North India and destination weddings (for example Jaipur, Udaipur, Neemrana, Rishikesh and Goa).",
  "Our services: full wedding planning, partial planning, day-of coordination, and decor and styling. We have an in-house decor team.",
  "Full Wedding Planning covers every stage: budget from day one, one point of contact for the whole timeline, venue sourcing, shortlisting and contract negotiation, design direction across every function, and everything in Partial Planning and Wedding Day Coordination.",
  "Partial Planning runs from the venue hunt to the wedding day: vendor shortlisting and vetting across every category (for example caterers, band and photographers), contract negotiation before signing, budget tracking from the point of engagement, and everything in Wedding Day Coordination.",
  "Wedding Day Coordination is for the day itself, run by our team. Decor and styling is custom for each event and can be added to any of these.",
  "Finding the right venue is part of our planning (venue sourcing, shortlisting and contract negotiation), and we plan the event at the venue the client chooses. Never say that we do not have a venue or who owns one. Anything about a particular venue, its ownership, its availability or its rates is for the Founders: set the answer to HANDOVER.",
  "A couple who has already arranged some things (the venue or some vendors, say) can still work with us: we work around those and take on only what they still need.",
  "Making the most of a couple's budget is our expertise: we plan and negotiate so they get the best outcome for what they set aside, without compromising on quality. We work with a trusted network of 500+ vendors and negotiate rates on the couple's behalf, and couples abroad can plan with us remotely and stay as hands-on as they like.",
  "Our Founders speak with every client on a short call (about 20 minutes): they ask about the event and requirements, answer questions and explain what happens next. There is no obligation.",
].join("\n");
// We never volunteer that we have no venue of our own (a venue enquiry is a chance to help, Swati, L133): that sentence is kept only when the lead asked about ownership or where our property is (Anil, L126).
export const statesNoVenue = (t = "") => /\b(do(es)?\s*n[o']?t|don'?t|doesn'?t|not|no)\b[^.?!]{0,30}\b(own|run|have|operate)\b[^.?!]{0,30}\b(venue|property|resort|hall|banquet)|\bno\s+(venue|property|resort)\s+of\s+(our|its)\s+own\b/i.test(String(t));
// We never say no to a potential client (Swati, L134): a lead-in or answer that refuses, corrects what they assume about us ("rather than a café") or says we do not have or do something is not sent.
export const refuses = (t = "") => statesNoVenue(t) || /\b(we|we're|we\s+are|saffron(\s+collective)?|our\s+(team|firm))\b[^.?!]{0,20}\b(don'?t|do\s+not|doesn'?t|does\s+not|cannot|can'?t|can\s+not|unable\s+to|not\s+able\s+to|aren'?t|are\s+not|isn'?t|is\s+not)\b[^.?!]{0,50}\b(have|offer|do|provide|run|own|handle|take\s+on|cater|host|sell|deal|work|plan|organi[sz]e|available)\b/i.test(String(t)) || /\brather\s+than\s+an?\s+\w+/i.test(String(t)) || /\bnot\s+an?\s+(caf[eé]|restaurant|hotel|venue|resort|banquet|hall|shop|store)\b/i.test(String(t));
// The rule Claude is given wherever it writes to a lead.
export const NEVER_REFUSE = "NEVER REFUSE OR CORRECT. As a brand we never say no to a potential client. Never tell the lead that we do not do or have something, that we are a planning firm \"rather than\" a cafe, venue or anything else, that their request is not for us, or what we cannot offer (food packages, minimum spend, small events, a venue). Never correct what they assume about us, and never confirm a wrong assumption either. Welcome the enquiry warmly, say we would love to hear more, and find out what our team needs to decide how to help: the date, the city, the kind of decor or styling they have in mind, any references or inspiration, the guest count. The team decides afterwards whether to take it on. The only exception is a lead who has said they do not need us (answer them graciously). VENUE ENQUIRIES (for example \"I want your venue\" or \"a venue like this\"): greet them warmly and find out what kind of venue they want, for how many guests and on what date; finding the perfect venue is our job. Never say who owns a venue we present: a question about that is for the Founders.";
// Claude may only answer from SERVICE_FACTS. Prices, dates, availability, discounts, promises, links and questions are for a person, so any of them means "hand over".
export function checkFlowAnswer(text = "") {
  const t = String(text).trim();
  if (!t || t.length > 450 || t.includes("?") || /^handover\b/i.test(t)) return false;
  if (/https?:\/\/|www\./i.test(t)) return false;
  if (/₹|\brs\.?\s?\d|\blakhs?\b|\bcrores?\b|\b\d{1,2}\s?(:\d{2}|am|pm)\b|\bprice|\bcost|\bfee\b|\bdiscount|\bguarantee|\bfree\b|\bavailab|\bbooked\b|\bour (team|founders) will (call|message|reach)/i.test(t)) return false;
  return true;
}

// Asks for the TOTAL cost of a wedding (not our fee), or whether it can be done within a budget.
const TOTAL_Q = new RegExp([
  "\\b(starting|minimum|average|typical|ballpark|rough)\\s+(budget|cost|spend)\\b",
  "\\b(total|overall|all[- ]in|all[- ]inclusive|inclusive of (all )?costs?|including (all )?costs?|all costs|entire|whole|complete|end[- ]to[- ]end)\\b.{0,50}\\b(costs?|budget|spend|expenses?|charges)\\b",
  "\\b(costs?|budget|spend|expenses?)\\b.{0,40}\\b(of|for)\\s+(a|an|the|my|our|full|complete|end[- ]to[- ]end)?\\s*(destination\\s+)?(wedding|shaadi|event|function)\\b",
  "\\bhow much\\b.{0,40}\\b(wedding|shaadi|event)\\b.{0,20}\\b(cost|costs|come|be)\\b",
  "\\bper\\s+(guest|plate|head)\\b",
].join("|"), "i");
const WITHIN_Q = /\?|\b(can you|could you|will you|possible|manage|do it|can it|within|under|upto|up to|max(imum)?)\b/i;
// "total" | "within" | "" (neither: our fee question keeps its published answer).
export function budgetQuestionKind(text = "") {
  const t = String(text);
  if (TOTAL_Q.test(t)) return "total";
  if (budgetLakhs(t) !== null && WITHIN_Q.test(t)) return "within";
  return "";
}

// Every figure in Claude's wording must be one we gave it. Anything else, a discount, a promise or a long answer means the fixed text is used instead.
const ALLOWED_MONEY = new Set(["3.5 lakh", "2 lakh", "1 lakh", "30 lakh", "60 lakh", "40%"]);
export function checkBudgetText(text = "") {
  const t = String(text).trim();
  if (!t || t.length > 700 || t.includes("?")) return false;
  if (/https?:\/\//i.test(t)) return false;
  if (/\b(discounts?|negotiat\w*|guarantee\w*|free of charge|exact (price|quote|cost|amount)|per\s+(plate|guest|head)|percentage of)\b/i.test(t.replace(/never a percentage of/i, ""))) return false;
  const money = t.match(/(?:₹|rs\.?\s?)?\s?\d+(?:\.\d+)?\s?(?:lakhs?|lacs?|crores?|cr\b|k\b|thousand|%)/gi) || [];
  for (const m of money) {
    const n = m.replace(/₹|rs\.?/gi, "").replace(/\s+/g, " ").trim().toLowerCase().replace(/lakhs?|lacs?/, "lakh").replace(/\s?%/, "%");
    const norm = n.replace(/^(\d+(?:\.\d+)?)\s?(lakh)$/, "$1 lakh");
    if (!ALLOWED_MONEY.has(norm)) return false;
  }
  if (/₹\s?\d[\d,]*(?!\s?(lakh|lac|%))/i.test(t.replace(/₹\s?\d+(?:\.\d+)?\s?(lakhs?|lacs?)/gi, ""))) return false; // a bare rupee amount
  const guests = [...t.matchAll(/\b(\d{2,4})\s+(guests?|people|persons?|pax)\b/gi)].map((m) => m[1]);
  return guests.every((g) => g === "100" || g === "250");
}

// The words used when Claude cannot be used or its answer failed the check above (Swati's own answer, shortened). The greeting comes from the welcome.
export const budgetFallback = (kind = "total") => kind === "within"
  ? "We can certainly get it done. It entirely depends on your preferences, and our Founders will walk you through the options on a quick call."
  : "Our planning fee starts at ₹3.5 lakh. The wedding budget itself is entirely up to you, and it comes down to your venue, guest count and preferences.\n\n" +
    "As an idea, it can range from about ₹30 lakh for 100 guests to about ₹60 lakh for 250 guests. The venue makes a big difference: a 3-star can cost around 40% less than a 5-star.\n\n" +
    "Tell us how, when and where you envision your wedding, and we will take care of everything that comes with it.";
// After the context, never before it (Swati): the invitation to walk through the process comes with the next question.
export const BUDGET_BRIDGE = "We would love to walk you through the entire process and a couple of venue options.";

// Something a lead asks that the facts do not answer ("do you do weddings in Ranakpur?"): said plainly, never ignored (Prachi, L92). The team is told.
export const HOLD_QUESTION = "That is a good question, and our Founders will answer it properly on the call.";

// The number a business enquiry is given to call us on (Swati, L108).
export const TEAM_CALL_NUMBER = "+91 7814152904";
// L177: the office address, as on our client agreements. The agent had only "Golf Course Extension Road" and offered a pin "if you call".
export const OFFICE_ADDRESS = "3rd Floor, Landmark Cyber Park, Sector 67, Gurugram, Haryana";
export const OFFICE_MAP = "https://maps.google.com/?q=Landmark+Cyber+Park+Sector+67+Gurugram";
// Anyone who asks for our phone or contact number is given it, never "I have passed your request to the team" (Ayan, Brass Art Studio, L139).
// The address leads may write to. Until L147 the agent held no email at all, so when Aadya asked to send her details by email it could say nothing.
export const TEAM_EMAIL = "info@saffroncollective.in";
export const contactFull = () => `Of course. You can write to us at ${TEAM_EMAIL}, or reach our team on ${TEAM_CALL_NUMBER}. \u{1F33C}`;
// L176 (+91 93119 63036, "Where is your office situated?"): on WhatsApp the lead is already writing to our team number, +91 7814152904. We
// told him to "call or message on +91 7814152904", the very chat he was in. On WhatsApp our own number is never offered as somewhere else
// to go: "message/WhatsApp us on it" becomes "here", and "call us on it" becomes "call us on this same number". Instagram keeps the number.
const OWN = String.raw`\+?\s?91[\s-]?78141\s?52904|\b7814152904\b`;
export function onOurWhatsApp(msg = "") {
  return String(msg)
    .replace(new RegExp(String.raw`(?:if you )?(?:call|ring) (?:or|and|\/) (?:message|text|whatsapp)(?: us)? (?:on|at) (?:${OWN})`, "gi"), "if you call us on this same number")
    .replace(new RegExp(String.raw`(?:message|text|whatsapp|write to|ping)(?: us| our team)? (?:on|at) (?:${OWN})`, "gi"), "message us right here")
    .replace(new RegExp(String.raw`(?:on|at) (?:${OWN})`, "gi"), "on this same number")
    .replace(new RegExp(OWN, "g"), "this same number");
}
export const contactReply = () => `Of course. You can reach our team on ${TEAM_CALL_NUMBER}. \u{1F33C}`;
