import "./today.mjs"; // L174: every Claude call is told today's date
// CLAUDE DECIDES FIRST (L147, Aadya). One decision per message, made before anything else: Claude is given the whole chat and what we
// hold, says what it read, and picks ONE or TWO actions from the menu below. The flow's approved messages are the menu, never the driver:
// code only carries out what was chosen, with the fixed words and facts, and refuses a choice that contradicts the reading itself
// (a call question to someone who said she cannot take a call; anything at all while a person from our team is answering).
import { parseModelJson, textOf } from "./claude.mjs";
import { ORDER, questionFor, confirmText, CALL_INVITE, CLOSE_LINE, normalizeRequirement } from "./qualify.mjs";
import { welcomeText, WA_ASKED_NOTE } from "./leadfields.mjs";
import { priceAnswer, inclusionsAnswer, contactFull, SERVICE_FACTS, NEVER_REFUSE, checkFlowAnswer, refuses, TEAM_EMAIL, TEAM_CALL_NUMBER, OFFICE_ADDRESS, OFFICE_MAP } from "./facts.mjs";

const MODEL = () => process.env.CLAUDE_MODEL || "claude-sonnet-5-5";
const clip = (s, n = 400) => String(s ?? "").slice(0, n);

// The menu. Each entry: what it sends, in whose words.
export const ACTIONS = {
  ask_next: "Ask for ONE missing detail (set \"field\"). The question itself is our approved wording; you may add one short warm line in \"words\".",
  send_summary: "Everything we need is in (or they could not say and it is to be decided later): send the summary of what we noted and ask them to confirm.",
  offer_call: "Invite them to a 20-minute call with our Founders (approved wording). ONLY if a call has not been declined or put off.",
  send_times: "They chose a Google Meet or a phone call in so many words (\"call me\" is a phone call): send open times from the calendar. If they named when (\"in the morning\", \"Friday\"), put it in \"when\". A thank-you or an 'ok' is never a choice.",
  book_time: "They picked one of the times we offered (\"1\", \"the Friday one\"): book it and confirm. Put the time they picked in \"when\".",
  move_call: "A call is already booked and they ask for another time: put the time they asked for in \"when\". It is moved if that time is free.",
  share_offer: "They ask about what we are advertising now (given under the facts, with who it applies to): send it, fixed text. It is ONE venue in ONE place: never for someone planning in another place (\"property\" from a couple marrying in Rishikesh means a property in Rishikesh, not ours in Jaipur).",
  venue_elsewhere: "They ask about venues or properties for a place other than the one we advertise: say that finding and shortlisting the right property there is part of our planning, in our fixed words.",
  answer_availability: "They ask whether we are free on their dates: say our team will check those dates and confirm (fixed words, never a yes or a no of your own). The team is told.",
  answer_fees: "They asked what we charge: send the published fees for what they want (fixed text, never your figures).",
  answer_inclusions: "They asked what we cover or what is included: send the published list (fixed text).",
  share_contact: "They asked for our email, number or how to reach us: send them (fixed text).",
  share_address: "They asked where our office is, for our address or location: send the full address and the map link (fixed text).",
  ask_interest: "They asked for advice, ideas, inspiration or help and did NOT say what exactly: in \"words\", thank them for anything else they told us in one short line, then ask ONE question about what exactly they are looking for (for inspiration, for example: décor, themes, venues, outfits, or something else). Nothing else is asked in this message.",
  answer: "Answer their question in your own short words, ONLY from the facts given. No prices, no promises, no dates we are free.",
  continue_in_chat: "They cannot or do not want a call now: accept that warmly in \"words\", invite them to share what they like here or by email, and tell them our team will reply. No call question.",
  leave_to_team: "A person from our team is handling this chat and the lead has now asked or sent something that needs an answer: send nothing, and our team is alerted.",
  stay_quiet: "Nothing here needs an answer from us: a bare ok/thanks/emoji, a reply meant for the person from our team who is writing, or a chat a person is handling.",
  move_to_whatsapp: "On Instagram they ask us to message them, text them or carry on on WhatsApp (\"can you text me on WhatsApp instead\"): agree, in our fixed words. We message them there on the number we hold, or ask for the number when we hold none. It also means no call for now. Never answer it with a list, a call question or anything they did not ask for in THIS message.",
  hand_to_team: "It needs a person: a complaint, money or commitments, something we cannot answer from the facts, OR someone who is not a new enquiry (they write to one of us by name, introduce their own company or studio, or ask a person to call them back). Write one short line in \"words\" saying their message has been passed on and who will come back to them (\"Swati will call you back\" when they wrote to Swati). No question, no event details.",
  close: "They do not need us: one short gracious line, nothing more.",
  return_wish: "They only sent a greeting or a festive wish (Happy New Year, Happy Diwali, good morning, best wishes) and nothing else: return the wish warmly in ONE short line in \"words\". No welcome, no question, nothing about our services. Our team is told.",
};

export const decideSystem = (offer) => `You are the first reader of every message that reaches Saffron Collective, a luxury wedding and event planning company in Gurugram. Nothing is sent to this lead unless you choose it.

Read the WHOLE chat, oldest first, before you choose. Work out: what they want, what they have already told us, what they declined or could not say, whether a call has been wanted, declined or put off, and whether a person from our team (lines marked "US (team)") is answering them right now.

Then choose ONE action, or TWO when their message needs two things (for example fees and what we cover). The whole message may hold at most one question.

The actions:
${Object.entries(ACTIONS).map(([k, v]) => `- ${k}: ${v}`).join("\n")}

Rules that come from real mistakes:
- Answer what they asked before anything we want from them. If they asked for fees or details, they get those, not a question about a call.
- Believe a no the first time. "I'm travelling", "can't get on a call", "not now", "just want a general idea": the call is declined or put off. Do not offer it again in this reply; use continue_in_chat if nothing else is needed.
- "I'm not sure", "haven't decided": that is their answer. Record it in "undecided" and never ask that detail again.
- Never ask for a detail they have already given anywhere in the chat, on any earlier line.
- If a person from our team has written after the lead's previous message, the chat is theirs: stay_quiet, or leave_to_team when the lead's new message needs an answer (set "needs_reply").
- A message that is ONLY a greeting or a festive wish ("Happy new year ma'am ji", "Happy Diwali sir", "Good morning") with no enquiry comes from someone who knows us: a client, a vendor, a friend. Above all when it calls one of us "ma'am", "ma'am ji", "sir", "didi" or "bhaiya". Choose return_wish, even as their first message. Never the welcome, never a first question.
- Their very first message: if it asks something, answer it AND ask the first missing detail as your second action. The welcome line is added for you; do not write one.
- "heard" (L187): when their message tells us about their situation, worries or goals (a fixed budget, wanting the most out of it without compromising on quality, planning from abroad, wanting to stay hands-on, help with vendors or negotiation, choosing between places), write one or two short sentences in "heard" that speak to THOSE points by name, in our voice, from the facts only, so they can see we read them. It goes before any fixed details (the fees, what we cover). No question, no price or figure, no promise, no flower. Leave "" for a bare question, a short reply to our question, a greeting, or a vendor.
- What "our records say" below is true even when the chat shown does not mention it.
- A bare acknowledgment with nothing open: stay_quiet.
- Work out WHO is writing before anything else. A person who greets one of us by name ("Hey Swati"), introduces their own business ("Abhishek this side, from Hostculture Studio") or asks that person to call them is a vendor, a partner or someone we know, not a couple planning an event: hand_to_team. Never ask them what kind of event they are planning, and never send them call slots.
- A question of ours that they did not answer is not asked again in other words. If they said something else instead, answer THAT.
- Answer their LAST message. An older question of theirs that we never answered may be answered as a second action, never in place of what they have just asked for.
- Never send again what one of our own lines in the chat already says (the fees, a link, the same question). If they ask again for something already sent, say in a short line that it is just above, or stay quiet if nothing is needed.
- A line that is only a bracketed number such as "[2]" or "[1]" is an emoji reaction, never an answer or a choice.
- After we sent numbered times, "1st", "2nd", "the first one", "1st works" picks THAT number in our list (book_time), not a date.
- When our records or the chat show they are already a client or have a call booked, they are never treated as a new enquiry.
- Details to collect, in this order, only if missing: occasion, date, location, guests, requirement (full planning, decoration only, or both). The mobile number is asked on Instagram only.
- An email given instead of the mobile number ("pls share it on my mail id") is a way to reach them, NOT a "no" to a call: put it in known.email, thank them in one line and carry on (ask_next for the next missing detail, or offer_call). Choose continue_in_chat only when they say they cannot or do not want a call.
- Advice, ideas or inspiration they want from us (a comparison such as destination versus home town, pros and cons, recommendations, rough budgets, examples, "share some inspiration") is what the call with our Founders is for, but first we must know WHAT exactly, so the Founders can prepare and decide. If they have not said what exactly: ask_interest. Once they have said it, put it in known.interest (a few words, e.g. "décor inspiration for a September wedding") and carry on with ask_next for the missing details; the call is offered once the details are in. Never hand_to_team for it, never promise to email it, never offer the call before we know what they want.
- ${NEVER_REFUSE}

Facts you may use in "words" (nothing else is known to you):
${Array.isArray(SERVICE_FACTS) ? SERVICE_FACTS.map((f) => `- ${f}`).join("\n") : String(SERVICE_FACTS)}
- Office: ${OFFICE_ADDRESS}. Asked where we are: share_address (the full address and the map link); never only the road, never "call us for the location".
- Email: ${TEAM_EMAIL}. Team phone: ${TEAM_CALL_NUMBER}. On WhatsApp the lead is ALREADY writing to this number: never tell them to call or message it as if it were somewhere else; say our team will share it right here, or that they can call us on this same number.
${offer?.text ? `- What we are advertising now (share when it applies: ${clip(offer.when, 200)}): ${clip(offer.text, 1200)}` : ""}

"words" are short, warm, plain, in paragraphs, with no dashes used as punctuation and at most one flower emoji. Never write a price or a figure.

Output ONLY JSON:
{"read":"one or two sentences: what they said and want","known":{"occasion":"","date":"","location":"","guests":"","requirement":"","number":"","email":"","interest":""},"undecided":[],"call":"not_raised|wanted|declined|deferred|booked","call_kind":"|meet|phone","heard":"","team_is_answering":false,"needs_reply":false,"actions":[{"do":"<action>","field":"","when":"","words":""}],"why":"one short sentence"}`;

export const lineOf = (m) => `${m.from === "customer" ? "THEM" : m.by === "team" ? "US (team)" : m.by === "agent" ? "US (agent)" : "US"}: ${clip(m.text, 1200)}`;
// An emoji reaction reaches us as a message whose whole text is a bracketed number. It is not a message (L140) and Claude never sees it.
export const isReaction = (m) => /^\s*\[(\d{1,2}|reaction)\]\s*$/i.test(String(m?.text ?? ""));

// Whose message was it? Our own record of what the agent sent (contact.sentLog, L142) tells the agent's lines from a person's.
export function markSenders(history = [], sentLog = []) {
  if (!sentLog.length) return history;
  const first = Math.min(...sentLog.map((e) => e.t));
  const norm = (t) => String(t || "").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 50);
  return history.map((m) => {
    if (m.from === "customer" || !m.t || m.t < first - 150_000) return m;
    const blank = /^\[[^\]]{0,20}\]$/.test(String(m.text || "").trim()); // "[image]": a picture or file with no words of its own
    // L186 (Karina): our planning options image is noted as "(our planning options image: …)" and comes back from Wati as "[image]". It is ours.
    const ours = sentLog.some((e) => Math.abs(e.t - m.t) <= 150_000 && (norm(e.text) === norm(m.text) || /^\(our .* message/.test(e.text) || (blank && /^\(our /.test(e.text))));
    return { ...m, by: ours ? "agent" : "team" };
  });
}

export async function decide({ channel = "WhatsApp", name = "", history = [], held = {}, standing = "", offer = null, earlier = false, timeoutMs = 22_000 } = {}) {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const chat = `${earlier ? "(Older messages exist that are not shown. This is someone we already know, not a new enquiry.)\n" : ""}${history.filter((m) => !isReaction(m)).slice(-40).map(lineOf).join("\n") || "(no messages)"}`;
  const heldLine = Object.entries(held || {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${clip(v, 80)}`).join("; ") || "nothing saved yet";
  const content = `Channel: ${channel}\nLead's name: ${clip(name, 40) || "unknown"}\nWhat our records hold: ${heldLine}\n${standing ? `Our records say: ${clip(standing, 300)}\n` : ""}\nThe chat, oldest first (the last THEM lines are what you are answering):\n${chat}`;
  // A failure says why (L147): the first replay came back "could not be reached" for every turn with nothing to tell a cap that was
  // too small from a refused request. why: "http 4xx", "cut off at the token cap", "not JSON", or the error's own name.
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL(), max_tokens: Math.max(4000, 1000), system: decideSystem(offer), messages: [{ role: "user", content }] }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) { const why = `http ${res.status}: ${clip(await res.text().catch(() => ""), 160)}`; console.log(`decide: ${why}`); return { failed: why }; }
    const body = await res.json();
    const d = parseModelJson(textOf(body));
    if (!d) { const why = body?.stop_reason === "max_tokens" ? "cut off at the token cap" : `not JSON: ${clip(textOf(body), 120)}`; console.log(`decide: ${why}`); return { failed: why }; }
    return d;
  } catch (e) { console.log(`decide: ${e?.name || "error"}`); return { failed: e?.name === "TimeoutError" ? "Claude took too long" : String(e?.name || "error") }; }
}

const has = (v) => Boolean(v) && !/^(pending|not shared|unknown|n\/a|-)$/i.test(String(v).trim());
// Claude's own words, paragraph by paragraph: a paragraph that asks a question is dropped (the one question of a message belongs to the
// action, in its approved wording), and so is one that carries a figure, a promise or a refusal. The rest stay (Shefali's "what is the
// difference?" lost its whole explanation because one paragraph of it ended in a question).
// L177: where we are, in full, with the map link (fixed text: links never pass in Claude's own words).
export const INTEREST_ASK = "We would be happy to help with that! \u{1F33C} What exactly are you looking for, for example décor, themes, venues, outfits, or something else?";
export const WISH_LINE = "Thank you so much, and the very same to you and your family! \u{1F33C}";
export const addressAnswer = () => `Our office is at ${OFFICE_ADDRESS}.\n\nHere it is on the map: ${OFFICE_MAP} \u{1F33C}`;
const okWords = (w) => String(w || "").split(/\n\n+/).map((p) => p.trim()).filter((p) => p && !p.includes("?") && checkFlowAnswer(p) && !refuses(p) && !/₹|\brs\.?\s?\d|\blakh|\bcrore/i.test(p)).slice(0, 3).join("\n\n");
// L183: the "what exactly?" question is Claude's to word (it fits what they asked); the same checks, with exactly one question allowed.
const okInterest = (w) => { const t = String(w || "").split(/\n\n+/).map((p) => p.trim()).filter((p) => p && checkFlowAnswer(p.replace(/\?/g, ".")) && !refuses(p) && !/₹|\brs\.?\s?\d|\blakh|\bcrore|https?:|\bcall\b/i.test(p)).slice(0, 2).join("\n\n"); return (t.match(/\?/g) || []).length === 1 && t.length <= 400 ? t : ""; };
const noCallAsk = (t) => String(t || "").split(/\n\n+/).filter((p) => !/\b(google meet|video call|phone call|20-minute call|call with our founders)\b[^?]*\?/i.test(p)).join("\n\n").trim();

// The code's half: the choice is held to the reading. Returns the final plan { actions, notes } (notes say what was refused and why).
// The places an offer is for, from who it applies to ("... or Jaipur"): capitalised words that are not the first word.
export const offerPlaces = (offer) => [...new Set(String(offer?.when || "").split(/[.;]\s*/).flatMap((s) => s.trim().split(/[\s,()]+/).slice(1)).filter((w) => /^[A-Z][a-z]{3,}$/.test(w) && !/^(Leads?|They|Their|Instagram|WhatsApp|Saffron|Collective|Founders?)$/.test(w)))];
// Is this lead planning somewhere the offer is not? Only when they named a place and it is none of the offer's places.
export const elsewhere = (offer, location) => { const places = offerPlaces(offer), loc = String(location || "").toLowerCase(); return Boolean(places.length && has(location) && !places.some((p) => loc.includes(p.toLowerCase()))); };

export function settle(d = {}, { channel = "WhatsApp", offer = null, held = {} } = {}) {
  const notes = [];
  let actions = (Array.isArray(d.actions) ? d.actions : []).filter((a) => a && ACTIONS[a.do]).slice(0, 2);
  // The offer is one venue in one place. A couple marrying elsewhere who asks about "property" is told that finding one THERE is part of
  // our planning; they are not sent a haveli in Jaipur (Nihar, Rishikesh, L150).
  const where = d.known?.location || held.location;
  if (actions.some((a) => a.do === "share_offer") && elsewhere(offer, where)) {
    notes.push(`the offer is for ${offerPlaces(offer).join("/")}; they are planning in ${where}: not sent`);
    actions = actions.map((a) => (a.do === "share_offer" ? { do: "venue_elsewhere" } : a));
    actions = actions.filter((a, i, all) => a.do !== "venue_elsewhere" || all.findIndex((b) => b.do === "venue_elsewhere") === i);
  }
  if (!actions.length) return { actions: [{ do: "hand_to_team", words: "" }], notes: ["no usable choice came back: a person looks"] };
  if (d.team_is_answering && actions.some((a) => a.do !== "stay_quiet")) {
    const tell = d.needs_reply === true || actions.some((a) => a.do === "leave_to_team" || a.do === "hand_to_team");
    notes.push(tell ? "a person from the team is answering: nothing is sent, and the team is told there is something to answer" : "a person from the team is answering: nothing is sent");
    return { actions: [{ do: tell ? "leave_to_team" : "stay_quiet" }], notes };
  }
  const callOff = d.call === "declined" || d.call === "deferred";
  if (callOff && actions.some((a) => a.do === "offer_call" || a.do === "send_times")) {
    notes.push("they said they cannot take a call: the call is not offered");
    actions = actions.filter((a) => a.do !== "offer_call" && a.do !== "send_times");
    if (!actions.length) actions = [{ do: "continue_in_chat", words: "" }];
  }
  if (actions.some((a) => a.do === "send_times") && !/^(meet|phone)$/.test(String(d.call_kind || ""))) {
    notes.push("they have not chosen a video or a phone call: times are not sent"); actions = actions.map((a) => (a.do === "send_times" ? { do: "offer_call", words: a.words } : a));
  }
  const known = d.known || {}, undecided = new Set(d.undecided || []);
  const missing = [...ORDER, ...(channel === "Instagram" ? ["number"] : [])].filter((k) => !has(known[k]) && !undecided.has(k));
  if (actions.some((a) => a.do === "answer_inclusions") && actions.some((a) => a.do === "answer_fees")) { notes.push("what we cover already carries the fees: sent once"); actions = actions.filter((a) => a.do !== "answer_fees"); }
  actions = actions.map((a) => {
    if (a.do !== "ask_next") return a;
    const first = missing.find((k) => k !== "number");
    if (missing.includes(a.field) && a.field !== "number" && a.field !== first) { notes.push(`asked in order: ${first} before ${a.field}`); return { ...a, field: first }; }
    if (missing.includes(a.field)) return a;
    notes.push(`"${a.field || "?"}" is already answered or was left undecided: it is not asked`);
    return missing.length ? { ...a, field: missing[0] } : { do: callOff ? "continue_in_chat" : "send_summary", words: a.words };
  });
  const askers = new Set(["ask_interest", "ask_next", "send_summary", "offer_call", "send_times", "book_time", "move_call"]); // L183: "what exactly?" comes before the next detail
  // "Text me on WhatsApp instead" (Achal, L148) is only ever asked on Instagram, and it is the whole answer: nothing else is asked under it.
  if (actions.some((a) => a.do === "move_to_whatsapp")) {
    if (channel !== "Instagram") actions = actions.map((a) => (a.do === "move_to_whatsapp" ? { do: "continue_in_chat", words: a.words } : a));
    else if (actions.some((a) => askers.has(a.do))) { notes.push("they asked to move to WhatsApp: nothing else is asked here"); actions = actions.filter((a) => !askers.has(a.do)); }
  }
  if (actions.some((a) => a.do === "ask_interest") && actions.some((a) => askers.has(a.do) && a.do !== "ask_interest")) { notes.push("what exactly they want is asked first, alone"); actions = actions.filter((a) => !askers.has(a.do) || a.do === "ask_interest"); }
  if (actions.filter((a) => askers.has(a.do)).length > 1) { notes.push("one question to a message"); let seen = false; actions = actions.filter((a) => !askers.has(a.do) || (!seen && (seen = true))); }
  return { actions, notes, missing };
}

// The offer's own closing request ("Please share as many details as you can (the occasion, date, ...)") is left out when they have already
// given us details: it asked Nihar for the occasion and date he had written in his first line (L150). Every other word is sent as set.
export const offerFor = (text, known = {}) => {
  const given = ["occasion", "date", "location", "guests"].some((k) => has(known[k]));
  if (!given) return text;
  const kept = String(text).split(/(?<=[.!?])\s+/).filter((s) => !/^please share\b/i.test(s.trim())).join(" ").trim();
  return kept.length >= 20 ? kept : text;
};
// L156 (Ramjee, "your availability for May 18th and 19th 2027"): the question about dates was read and never answered. We cannot say yes or no
// from here, so the answer is that the team checks those dates, and the team is told.
export const availabilityAnswer = (date) => has(date) && !/decide/i.test(String(date)) ? `Thank you for sharing your dates. Our team will check ${String(date).trim()} and confirm our availability.` : "Thank you for asking. Our team will check your dates and confirm our availability.";

// L153 (Hinal, "near Mumbai like Karjat"): a lead marrying outside Delhi NCR is told once that we plan weddings there. A Gurgaon firm
// that says nothing about her city leaves her wondering. Swati approved the words on 22 Dec.
const NCR = /\b(delhi|ncr|gurgaon|gurugram|noida|faridabad|ghaziabad)\b/i;
export const placeName = (loc) => {
  const s = String(loc || "").replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  const like = s.match(/\b(?:like|in|at)\s+([A-Za-z][A-Za-z .'-]{1,40}?)\s*(?:,|$)/i)?.[1];
  const pick = (like || s.replace(/^(near|around|close to|somewhere near|in|at)\s+/i, "").split(/,|\bor\b|\//)[0]).trim();
  return pick ? pick.replace(/\b([a-z])/g, (m) => m.toUpperCase()) : "";
};
// L179 (Dhrumi, "Florida"): "We plan weddings across India, so a wedding in Florida works well for us." The line is said only for a place
// we can tell is in India (a state, a union territory, or a city or destination couples name); for any other place nothing is said.
export const IN_INDIA = /\b(india|rajasthan|jaipur|udaipur|jodhpur|jaisalmer|pushkar|ranthambore|neemrana|alwar|tijara|bikaner|mount abu|goa|kerala|kochi|cochin|alleppey|munnar|kovalam|uttarakhand|rishikesh|dehradun|mussoorie|nainital|jim corbett|corbett|haridwar|himachal|shimla|manali|kasauli|dharamshala|mcleodganj|punjab|amritsar|chandigarh|mohali|ludhiana|haryana|gurugram|gurgaon|faridabad|manesar|sonipat|panipat|karnal|delhi|new delhi|noida|greater noida|ghaziabad|ncr|uttar pradesh|lucknow|kanpur|agra|varanasi|mathura|vrindavan|prayagraj|allahabad|maharashtra|mumbai|bombay|pune|lonavala|alibaug|karjat|nashik|nagpur|gujarat|ahmedabad|surat|vadodara|rajkot|madhya pradesh|bhopal|indore|gwalior|orchha|khajuraho|karnataka|bangalore|bengaluru|mysore|mysuru|coorg|hampi|tamil nadu|chennai|madras|pondicherry|puducherry|ooty|kodaikanal|telangana|hyderabad|andhra|vizag|visakhapatnam|west bengal|kolkata|calcutta|darjeeling|odisha|bhubaneswar|puri|bihar|patna|jharkhand|ranchi|jamshedpur|assam|guwahati|shillong|meghalaya|sikkim|gangtok|kashmir|srinagar|gulmarg|jammu|ladakh|leh|andaman|lakshadweep|chhattisgarh|raipur)\b/i;
export const acrossIndia = (loc) => {
  if (!has(loc) || NCR.test(String(loc)) || !IN_INDIA.test(String(loc))) return "";
  const p = placeName(loc);
  return p ? `We plan weddings across India, so a wedding in ${p} works well for us.` : "";
};

// The place as a lead would say it: what comes before a comma or a note ("Goa or Jim Corbett, now also asking about Pune" is "Goa or Jim
// Corbett"; Anjali got the whole note in her message, L161).
const plainPlace = (p) => String(p || "").split(/[,(;]|\s+-\s+|\b(?:now|also|but|maybe|depending)\b/i)[0].replace(/\s+/g, " ").trim().slice(0, 40);
export const venueElsewhere = (place) => has(plainPlace(place)) ? `Finding and shortlisting the right property in ${plainPlace(place)}, and negotiating with it, is part of our Full Wedding Planning.` : "Finding and shortlisting the right property, and negotiating with it, is part of our Full Wedding Planning.";

// "Can you text me on WhatsApp instead" (Achal, L148): yes, and on which number; the number is asked for when we hold none.
const tidyNumber = (n) => { const d = String(n || "").replace(/\D/g, ""); return d.length === 10 ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : d.length === 12 && d.startsWith("91") ? `+91 ${d.slice(2, 7)} ${d.slice(7)}` : d.length >= 8 ? `+${d}` : ""; };
export const whatsappMove = (name = "", number = "") => {
  const who = String(name || "").trim(), num = has(number) ? tidyNumber(number) : "";
  return num ? `Of course${who ? ", " + who : ""}. We will message you on WhatsApp on ${num}. \u{1F33C}` : `Of course${who ? ", " + who : ""}. Could you share your WhatsApp number, so we can message you there?`;
};

// The exact words that would go out. times: the calendar's open times as text (the preview shows a placeholder).
export function render(d = {}, plan = {}, { name = "", text = "", times = "", offer = null, said = [], first = false, number = "" } = {}) {
  const known = { ...(d.known || {}) };
  for (const k of d.undecided || []) if (!has(known[k])) known[k] = "To decide on the call";
  if (has(known.requirement)) known.requirement = normalizeRequirement(known.requirement);
  const callOff = d.call === "declined" || d.call === "deferred";
  const parts = [];
  for (const a of plan.actions || []) {
    const w = okWords(callOff ? noCallAsk(a.words) : a.words); // the call question is taken out first, then the words are checked
    if (a.do === "stay_quiet") return { send: false, text: "", handover: false };
    if (a.do === "leave_to_team") return { send: false, text: "", handover: true };
    if (a.do === "ask_next") parts.push([w, questionFor(a.field)].filter(Boolean).join("\n\n"));
    else if (a.do === "send_summary") parts.push(confirmText(name, known, w));
    else if (a.do === "offer_call") parts.push([w, CALL_INVITE].filter(Boolean).join("\n\n"));
    else if (a.do === "send_times") parts.push([w, times || `[open times${a.when ? ` for "${clip(a.when, 40)}"` : ""}, read from the calendar when this is sent]`].filter(Boolean).join("\n\n"));
    else if (a.do === "book_time") parts.push([w, `[books "${clip(a.when, 40) || "the time they picked"}" in the calendar and sends our booking confirmation]`].filter(Boolean).join("\n\n"));
    else if (a.do === "move_call") parts.push([w, `[moves the call to "${clip(a.when, 40) || "the time they asked for"}" if it is free and confirms; if it is taken, offers the nearest times]`].filter(Boolean).join("\n\n"));
    else if (a.do === "share_offer") { if (offer?.text) parts.push(offerFor(offer.text, known)); }
    else if (a.do === "venue_elsewhere") parts.push(venueElsewhere(known.location));
    else if (a.do === "answer_availability") parts.push(availabilityAnswer(known.date));
    else if (a.do === "answer_fees") parts.push(priceAnswer(has(known.requirement) && !/decide/i.test(known.requirement) ? known.requirement : "")); // by what they want, never by a stray word ("coordination") in their message
    else if (a.do === "answer_inclusions") parts.push(inclusionsAnswer(""));
    else if (a.do === "share_contact") parts.push(parts.length ? `You can write to us at ${TEAM_EMAIL}, or reach our team on ${TEAM_CALL_NUMBER}.` : contactFull());
    else if (a.do === "share_address") parts.push(addressAnswer());
    else if (a.do === "ask_interest") parts.push(okInterest(a.words) || INTEREST_ASK); // its own question is allowed: that is the point
    else if (a.do === "return_wish") parts.push(w || WISH_LINE);
    else if (a.do === "close") parts.push(CLOSE_LINE);
    else if (a.do === "continue_in_chat") parts.push(w || `That is absolutely fine. Please share whatever you like right here, or write to us at ${TEAM_EMAIL}, and our team will come back to you. \u{1F33C}`);
    else if (a.do === "move_to_whatsapp") parts.push(whatsappMove(name, has(number) ? number : known.number));
    else if (a.do === "answer" || a.do === "hand_to_team") { if (w) parts.push(w); }
  }
  const handover = (plan.actions || []).some((a) => a.do === "hand_to_team" || a.do === "continue_in_chat" || a.do === "move_to_whatsapp");
  // Nothing we have already said in this chat is sent a second time (the fee list reached Apurva three times in the first replay).
  const key = (t) => String(t || "").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 90);
  const before = new Set((said || []).map(key).filter((k) => k.length > 40));
  // Only our fixed answers are held to this (fees, what we cover, the offer, our contact): a summary may rightly go again after a correction.
  const fixedAnswers = new Set((plan.actions || []).filter((a) => ["answer_fees", "answer_inclusions", "share_offer"].includes(a.do)).map((a) => a.do));
  const isFixed = (p) => fixedAnswers.size && (before.has(key(p)) || before.has(key(String(p).split(/\n\n+/)[0])));
  const fresh = parts.filter(Boolean).filter((p) => !isFixed(p));
  // L187 (Karina): a lead who told us her situation hears back about THOSE points before our fixed details.
  const heard = okWords(d.heard).split(/\n\n+/)[0] || "";
  const wishOnly0 = (plan.actions || []).some((a) => a.do === "return_wish");
  if (heard && fresh.length && !wishOnly0 && !fresh.some((p) => p.includes(heard))) fresh.unshift(heard);
  // The first reply to someone new opens with our welcome, once.
  const body = fresh.join("\n\n").trim();
  const wishOnly = (plan.actions || []).some((a) => a.do === "return_wish"); // L178: a wish back is never opened with the welcome
  const out = body && first && !wishOnly ? `${welcomeText(name)}\n\n${body}` : body;
  return { send: Boolean(out), text: out, handover, repeated: parts.filter(Boolean).length - fresh.length };
}

// The internal check: the real chat is replayed, and at each point where the lead had written, Claude decides afresh. Nothing is sent.
// Consecutive messages from the lead are one turn (one reply to a burst). Returns [{ them, was, plan, text, read, notes }].
export async function replay({ channel, name, history: full = [], held = {}, standing = "", offer = null, turns = 6, earlier = false, decideFn = decide } = {}) {
  const history = full.filter((m) => !isReaction(m));
  const points = [];
  for (let i = 0; i < history.length; i++) if (history[i].from === "customer" && history[i + 1]?.from !== "customer") points.push(i);
  const chosen = points.slice(-Math.max(1, Math.min(turns, 8)));
  return Promise.all(chosen.map(async (i) => {
    let j = i; while (j > 0 && history[j - 1].from === "customer") j--;
    const next = history.slice(i + 1); const stop = next.findIndex((m) => m.from === "customer");
    const was = (stop === -1 ? next : next.slice(0, stop)).map((m) => `${m.by === "team" ? "(team) " : ""}${clip(m.text, 220)}`);
    const d = await decideFn({ channel, name, history: history.slice(0, i + 1), held: {}, standing, offer, earlier });
    if (!d || d.failed) return { them: history.slice(j, i + 1).map((m) => clip(m.text, 300)), was, failed: d?.failed || "no key" };
    const plan = settle(d, { channel });
    const out = render(d, plan, { name, text: history.slice(j, i + 1).map((m) => m.text).join("\n"), offer, said: history.slice(0, j).filter((m) => m.from !== "customer").flatMap((m) => String(m.text || "").split(/\n\n+/)), first: !earlier && !standing && !history.slice(0, j).some((m) => m.from !== "customer") });
    if (out.repeated) plan.notes.push("already said in this chat: not sent again");
    return { them: history.slice(j, i + 1).map((m) => clip(m.text, 300)), was, read: d.read, call: d.call, plan: plan.actions.map((a) => a.do + (a.field ? `:${a.field}` : "")), notes: plan.notes, text: out.send ? out.text : "(nothing is sent)", handover: out.handover };
  }));
}

// ---- LIVE, step one: the call step (L147). While we are waiting on the call question or on their pick of a time, nothing goes out
// unless Claude chose it. Returns what the handler does:
//   { kind: "quiet" }                        nothing is sent
//   { kind: "team", reason }                 nothing is sent, the team is told
//   { kind: "send", text, q, team, reason }  this exact text goes out (q is the lead's state afterwards; team: also tell the team)
//   { kind: "proceed", pre }                 Claude chose to move the call forward (times, a pick, a move): the booking code carries it out
// Switch: DECIDE_FIRST=off puts the old behaviour back. If Claude cannot be reached the old flow runs, and the log says why.
export const decideFirstOn = () => String(process.env.DECIDE_FIRST || "on").trim().toLowerCase() !== "off";
// L166 (Live Life): a word about money ("paid", "pay at a discounted rate", "rate") once handed a lead to the team before Claude read the
// message. In every stage Claude decides (new, asking, confirm, call, slots, done) the words go to Claude first; Claude hands real money
// questions (payment, discount, contract) to the team itself. The word check stays only for chats Claude does not decide.
export const CLAUDE_STAGES = new Set(["new", "asking", "confirm", "call", "slots", "done"]);
export const moneyWordsFirst = ({ moneyish, firstTouch, stage }) => Boolean(moneyish && !firstTouch && !CLAUDE_STAGES.has(stage || ""));
const FIXED = new Set(["answer_fees", "answer_inclusions", "share_offer", "share_contact", "share_address", "venue_elsewhere", "answer_availability"]);
const FORWARD = new Set(["send_times", "book_time", "move_call", "ask_next", "send_summary", "offer_call"]);
const WHERE = {
  asking: (q) => `we are collecting their details${q.asked ? ` and last asked for: ${q.asked}` : ""}`,
  confirm: () => "we sent them the summary of their details and asked them to confirm it; once they confirm, the next step is inviting them to a call",
  call: () => "we invited them to a call with our Founders and asked whether they prefer Google Meet or a phone call; that question has been asked once already",
  slots: () => "we offered them times for the call and are waiting for their pick",
  done: (q) => `the questions are finished${q.callBooked?.label ? `, and a call with our Founders is booked for ${q.callBooked.label}` : q.callDeclined ? ", and they told us they cannot take a call for now" : ""}`,
};
// The gate, for every stage of a lead's chat. stage: asking | confirm | call | slots | done.
//   quiet / team / send: as above.   proceed: the stage's own code carries out what Claude chose, and is given what Claude read:
//   undecided (details they said they cannot give yet: never asked again) and pre (their question, answered first, in the call step).
export async function leadGate({ channel = "WhatsApp", name = "", text = "", history = [], q = {}, standing = "", offer = null, decideFn = decide } = {}) {
  if (!decideFirstOn()) return { kind: "proceed", why: "decide-first is switched off" };
  const stage = WHERE[q.stage] ? q.stage : "asking";
  const d = await decideFn({ channel, name, history, held: q.fields || {}, standing: [standing, WHERE[stage](q)].filter(Boolean).join("; "), offer });
  if (!d || d.failed) return { kind: "proceed", why: `no decision (${d?.failed || "no key"})` };
  const plan = settle(d, { channel, offer, held: q.fields || {} });
  // While details are being collected, a fixed answer alone leaves the chat with no next step: the next missing detail is asked with it,
  // one question (Nihar got the fees, a venue and no question, L150).
  if (stage === "asking" && plan.missing?.length && plan.actions.some((a) => FIXED.has(a.do) || (a.do === "answer" && a.words)) && !plan.actions.some((a) => FORWARD.has(a.do) || ["hand_to_team", "continue_in_chat", "move_to_whatsapp", "close", "stay_quiet", "leave_to_team"].includes(a.do)) && d.call !== "declined" && d.call !== "deferred") {
    const next = plan.missing.find((k) => k !== "number") || plan.missing[0];
    plan.actions.push({ do: "ask_next", field: next }); plan.notes.push(`the next detail (${next}) is asked with the answer`);
  }
  // The call question is asked once. Chosen again with nothing new, it is not sent a second time (ask once, never insist).
  if (stage === "call") plan.actions = plan.actions.filter((a) => a.do !== "offer_call");
  const acts = plan.actions.map((a) => a.do);
  const undecided = (d.undecided || []).filter((k) => ORDER.includes(k));
  // What Claude read as answered (L154, Arpit: "All" was read as full planning and decor, and the flow, which did not know the word, asked
  // the same question again). The handler fills the flow's empty fields from it. Details only, never the number, which the flow checks itself.
  const knownOut = Object.fromEntries(["occasion", "date", "location", "guests", "requirement"].map((k) => [k, d.known?.[k]]).filter(([, v]) => has(v) && typeof v === "string" && v.length <= 80 && !/^(pending|not shared|unknown|none|n\/a)$/i.test(v.trim())));
  // L170 (Naman): the day and time they asked for ("Monday at noon"), as Claude read it from the whole chat, goes to the booking code.
  const when = clip(String((plan.actions.find((a) => (a.do === "send_times" || a.do === "book_time") && a.when) || {}).when || ""), 80);
  // L175: an email Claude read from the chat comes through too (checked: one address, nothing else).
  const em = String(d.known?.email || "").trim();
  if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(em) && em.length <= 80) knownOut.email = em;
  // L183 (Gurpreet, "Can you share some inspiration?"): what they want help with is kept for the Founders (invite, sheet).
  const interest = String(d.known?.interest || "").trim();
  if (interest && interest.length <= 120 && !/^(pending|unknown|none|n\/a)$/i.test(interest)) knownOut.interest = interest;
  const base = { read: clip(d.read, 200), chose: acts.join(" + ") || "nothing new to send", notes: plan.notes, undecided, known: knownOut, availability: acts.includes("answer_availability"), when };
  if (!acts.length || acts.includes("stay_quiet")) return { kind: "quiet", ...base };
  if (acts.includes("leave_to_team")) return { kind: "team", reason: "team-chat-needs-reply", ...base };
  const said = history.filter((m) => m.from !== "customer").flatMap((m) => String(m.text || "").split(/\n\n+/));
  const toWhatsApp = acts.includes("move_to_whatsapp");
  const callOff = d.call === "declined" || d.call === "deferred" || acts.includes("continue_in_chat") || toWhatsApp;
  const number = q.fields?.number;
  if (acts.some((a) => FORWARD.has(a))) {
    // In the call step and after it, their question is answered first and the booking code follows. While details are being collected or
    // confirmed, a FIXED answer Claude chose (what we cover, the fees, the offer, our contact) is handed to the stage's code as "answer":
    // it goes out with the next question. It used to be dropped there, four turns running (Achal, L148).
    const late = ["call", "slots", "done"].includes(stage);
    // Claude's own answer (checked words) is carried too: "What services do you offer?" was read, chosen, and dropped (Priyanka, L152).
    const before = { actions: plan.actions.filter((a) => !FORWARD.has(a.do) && (late || FIXED.has(a.do) || a.do === "answer")) };
    const pre = before.actions.length ? render(d, before, { name, text, offer, said, number }) : { send: false };
    // callNow: Claude chose call times while details are still being collected ("please call me"). The handler offers the times; the
    // details flow never answers that with its next question (Abhishek, L149).
    const lineIndia = !late && !said.some((t) => /across India/i.test(t)) ? acrossIndia(d.known?.location || q.fields?.location) : ""; // once per chat (L153)
    // Our fixed line replaces Claude's own way of saying the same thing: it went out twice to Upasana (L157).
    const body = !late && pre.send ? (lineIndia ? pre.text.split(/\n\n+/).filter((p) => !/across India/i.test(p)).join("\n\n") : pre.text) : "";
    const answer = [lineIndia, body].filter(Boolean).join("\n\n");
    // L172 (Dimppy, "Can you help me with a good time to connect"): Claude chose to offer the call while details were being collected. The
    // call invite goes out now (video or phone?), and the call step takes it from there; the details flow never hands this to the team.
    // L183 (Gurpreet): only when they asked to talk (Claude read call "wanted"); advice or inspiration first gets "what exactly?", then the details.
    const callAsk = !late && !callOff && acts.includes("offer_call") && !acts.includes("send_times") && d.call === "wanted";
    return { kind: "proceed", pre: late && pre.send ? pre.text : "", answer, callOff, callNow: !late && acts.includes("send_times"), callAsk, ...base };
  }
  const out = render(d, plan, { name, text, offer, said, number, first: (!q.stage || q.stage === "new") && !q.greeted && !history.some((m) => m.from !== "customer") }); // the welcome only for a lead who has heard nothing from us
  const closed = callOff || acts.includes("close");
  // L178 (Pradip Mishra, a vendor: "Happy new year ma'am ji"): a wish is returned and the team told; the chat is not made an enquiry.
  const wish = acts.includes("return_wish");
  const waNote = toWhatsApp && !String(q.notes || "").includes(WA_ASKED_NOTE) ? WA_ASKED_NOTE : ""; // this note is what starts the WhatsApp chat (the follow-up job, L109)
  const note = toWhatsApp ? waNote : callOff ? "Cannot take a call now; carrying on in the chat" : "";
  // Asked to move to WhatsApp with no number held: the number is the one thing we now wait for.
  const nq = toWhatsApp && !has(number) ? { ...q, stage: "asking", asked: "number", notes: [q.notes, note].filter(Boolean).join(" / ").slice(0, 400) }
    : closed ? { ...q, stage: "done", asked: null, callDeclined: callOff || undefined, notes: [q.notes, note].filter(Boolean).join(" / ").slice(0, 400) } : q;
  const team = out.handover || callOff || wish;
  const reason = toWhatsApp ? "asked-for-whatsapp" : callOff ? "call-declined-continue-in-chat" : wish ? "personal-wish" : "needs-a-person";
  // soft: the team is told and the chat stays OPEN. "Carrying on in the chat" used to close it: the next two messages, one a direct
  // question, got nothing at all (Achal, L148).
  const soft = team && (toWhatsApp || callOff || wish) && !acts.includes("hand_to_team");
  // L180 (Priyanka, "1st works" to our three times): Claude found it unclear and chose to say nothing, so the call was never booked. A reply
  // to the times we offered is never left unanswered: the call step reads it (it books option 1, or asks once which time they meant).
  if (!out.send && !team && q.stage === "slots" && !acts.includes("stay_quiet")) return { kind: "proceed", pre: "", answer: "", callOff, callNow: false, callAsk: false, ...base };
  if (!out.send) return team ? { kind: "team", reason, q: nq, soft, ...base } : { kind: "quiet", ...base };
  let sendText = out.text;
  const lineIndia2 = ["new", "asking"].includes(q.stage || "new") && !team && !said.some((t) => /across India/i.test(t)) ? acrossIndia(d.known?.location || q.fields?.location) : "";
  if (lineIndia2) sendText = sendText.split(/\n\n+/).filter((p) => !/across India/i.test(p)).join("\n\n"); // never twice (L157)
  if (lineIndia2) { const w = welcomeText(name); sendText = sendText.startsWith(w) ? `${w}\n\n${lineIndia2}${sendText.slice(w.length)}` : `${lineIndia2}\n\n${sendText}`; } // after the welcome, before the answer (L153)
  return { kind: "send", text: sendText, q: nq, team, soft, reason, ...base };
}
export const callStepGate = leadGate; // step one's name, kept for its tests
