import { fmtIST, fmtTz, parseRequest, istDayKey, weekdayIn } from "./calendar.mjs";
import { countryOf, extractPhone } from "./phone.mjs";
import { greetName, welcomeText } from "./leadfields.mjs";
import { detectLang, HI } from "./lang.mjs";

// The booking part of the chat, after the lead has chosen a Google Meet or a phone call:
//   call-pref -> offer three times -> they choose -> ask their email -> book -> confirm.
// Pure logic: the calendar itself is passed in as deps { offer(), book(args) }, so this is easy to test.
// States: q.stage "slots" (times offered, waiting for a choice) and "email" (time chosen, waiting for an email address).

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
export const extractEmail = (t) => (String(t || "").match(EMAIL)?.[0] || "").toLowerCase();

const NONE = /\b(none|neither|not available|can'?t make|cannot make|other times?|another time|different time|something else|else|later date|some other|other days?|another day|different days?|other dates?|more options|more slots|other slots|any other)\b/i;
// "Is that IST?", "which time zone", "my time?": a question we can answer from the list itself.
// "Is there a sooner spot?" asks for an earlier time than the ones we offered. It is not a question for a person with no answer (Aayush, L91; "a little early" too, Sani, L96).
const SOONER = /\b(sooner|earlier|earliest|asap|as soon as (possible|you can)|any earlier|something earlier|(a |little |bit |tad |slightly )+early|(do|have|make|keep|schedule|fix|take) it (a |little |bit )*early|any early|something early|early (one|slot|time|call))\b/i;
const TZ_Q = /\b(ist|indian (standard )?time|india time|time ?zone|timezone|my time|my local|local time|which time|what time zone|gmt|utc|est|pst|gst|uk time|us time)\b/i;
const DECLINE = /^\s*(no|nope|nah|not now|maybe later|later|skip|cancel|not interested)\b/i;
const REFUSE_EMAIL = /\b(don'?t|do not|won'?t|no)\s+(want|have|share)\b|prefer not|no email|not comfortable|rather not/i;

const numberOf = (q) => {
  const n = String(q.fields?.number || "");
  return /^\+?\d{8,15}$/.test(n.replace(/\D/g, "")) && !/pending|not shared/i.test(n) ? `+${n.replace(/\D/g, "")}` : "";
};
// Their own time zone, only for leads outside India (Indian leads already see Indian time).
// L179: every lookup of open times says the lead's time zone, so a lead abroad is offered times in their own daytime.
const offerIn = (q, deps, req) => deps.offer(req, tzOf(q, deps.waId) || "");
const tzOf = (q, waId) => { const c = countryOf(waId || numberOf(q).replace(/\D/g, "")); return c.india ? "" : c.tz; };

export function slotsText(slots, tz, intro, lang = "en") {
  const lines = slots.map((s, i) => {
    const mine = tz ? fmtTz(s, tz) : "";
    return `${i + 1}. ${fmtIST(s)}${mine ? ` (${mine} for you)` : ""}`;
  });
  return `${intro}\n\n${lines.join("\n")}\n\n${lang === "hi" ? HI.slotsFoot : "Reply with the number that suits you, or tell us another day and time. 🌼"}`;
}

// Which of the offered times did they mean? Returns an index, "none" (nothing suits), or null (unclear).
export function chooseSlot(text, slots, now = Date.now()) {
  const t = String(text || "").trim();
  if (!t) return null;
  const ORD = { first: 0, "1st": 0, second: 1, "2nd": 1, third: 2, "3rd": 2 };
  const clockish = /\b(am|pm)\b/i.test(t) || /\d:\d\d/.test(t) || weekdayIn(t) !== undefined;
  // "Thu 3rd dec 3:30" is a date and a time in her own words, not "the third one" (Ashita, L87): an ordinal counts as a pick only when no date or time is named.
  const dated = clockish || /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.test(t) || /\b(today|tomorrow|tmrw|tmr)\b/i.test(t);
  const word = dated ? undefined : t.match(/\b(first|1st|second|2nd|third|3rd)\b/i)?.[1]?.toLowerCase();
  if (word) return ORD[word] < slots.length ? ORD[word] : null;
  const digit = clockish ? null : t.match(/^\D{0,12}([1-9])\D{0,6}$/);
  if (digit) return Number(digit[1]) <= slots.length ? Number(digit[1]) - 1 : null;
  // A day, date or time in their words: does exactly one of the offered times fit?
  const req = parseRequest(t, now);
  if (req) {
    const mins = (s) => { const d = new Date(s + 5.5 * 3600_000); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
    const hits = slots.map((s, i) => i).filter((i) => {
      const s = slots[i];
      if (req.wd !== undefined && new Date(s + 5.5 * 3600_000).getUTCDay() !== req.wd) return false;
      if (req.wd === undefined && req.dayMs !== undefined && istDayKey(s) !== istDayKey(req.dayMs)) return false;
      if (req.explicit && mins(s) !== req.minutes) return false;
      return true;
    });
    if (hits.length === 1) return hits[0];
    if (!hits.length) return "none"; // they named a day or time we did not offer
    return null;
  }
  if (NONE.test(t)) return "none";
  return null;
}

// Offer the first set of times. Returns null if there is nothing to offer (the caller falls back to a person).
export async function startConsult(q, deps) {
  const slots = await offerIn(q, deps);
  if (!slots?.length) return null;
  const tz = tzOf(q, deps.waId);
  const hi = q.lang === "hi";
  const noted = q.rightNow && !hi ? "We have noted that you would like to speak as soon as possible, and our team will check if a Founder is free today.\n\n" : ""; // L121: noted, nothing promised
  const intro = noted + (q.callChannel === "whatsapp" && !hi
    ? "Here are a few times for the WhatsApp call with our Founders (Indian time):"
    : q.callPref === "phone"
    ? (hi ? HI.introPhone : "Wonderful! Here are a few times for the call with our Founders (Indian time):")
    : (hi ? HI.introMeet : "Wonderful! Here are a few times for the Google Meet call with our Founders (Indian time):"));
  return { q: { ...q, stage: "slots", slots, tries: 0 }, kind: "slots-offered", reply: slotsText(slots, tz, intro, q.lang) };
}

// A lead whose very first message asks to talk ("can we connect to discuss...") is offered times straight away: no questions, no price list.
const WANTS_CALL = /\b(call|calls|calling|callback|connect|talk|speak|discuss|discussion|meeting|catch\s?up|schedule|appointment|consultation|zoom|video\s?call|google\s?meet|meet\s(up|you|with|the|your)|baat|baatcheet)\b/i;
export const wantsCall = (t) => WANTS_CALL.test(String(t || ""));

export async function fastTrack(q, { name = "", svc = "", deps, want = "" }) {
  // L170 (Naman, "Please call me on Monday at noon"): the time they asked for comes first, as option 1, when it is free; otherwise the times
  // around that day are offered. A general list is only for a lead who named no day or time. (Booking itself stays in the call step.)
  const now = deps.now ? deps.now() : Date.now();
  const req = want ? parseRequest(want, now) : null;
  if (req && q.greeted) {
    const near = await offerIn(q, deps, req);
    if (near?.length) {
      const exact = req.exactMs && near.find((s) => s === req.exactMs);
      const base = { ...q, stage: "slots", callPref: q.callPref || "phone", slots: near, tries: 0 };
      if (exact) {
        const first = [exact, ...near.filter((s) => s !== exact)].slice(0, 3);
        const intro = q.lang === "hi" ? `${fmtIST(exact)} available hai. Book karne ke liye 1 bhejiye, ya koi aur time chuniye (Indian time):` : `Good news, ${fmtIST(exact)} is available. Reply 1 to book it, or choose another time (Indian time):`;
        return { q: { ...base, slots: first }, kind: "slots-offered", reply: slotsText(first, tzOf(q, deps.waId), intro, q.lang) };
      }
      const onDay = req.dayMs !== undefined && istDayKey(near[0]) === istDayKey(req.dayMs);
      const intro = q.lang === "hi" ? (onDay ? HI.around : HI.noDay) : onDay ? "Here are the times available around then (Indian time):" : "We do not have an opening at that time. The next available times are (Indian time):";
      return { q: base, kind: "slots-offered", reply: slotsText(near, tzOf(q, deps.waId), intro, q.lang) };
    }
  }
  const slots = await offerIn(q, deps);
  if (!slots?.length) return null;
  const hi = q.lang === "hi";
  const standard = q.greeted ? "" : hi ? HI.welcome(greetName(name)) : welcomeText(name);
  const intro = [standard, hi ? "" : svc, hi ? "Yeh kuch available slots hain. Jo aapko suit kare bataiye, hum call schedule kar denge (Indian time):" : "Here are a few available slots. Let me know which one works for you and I will schedule a call (Indian time):"].filter(Boolean).join("\n\n");
  return { q: { ...q, stage: "slots", callPref: "meet", slots, tries: 0 }, kind: "slots-offered", reply: slotsText(slots, tzOf(q, deps.waId), intro, q.lang) };
}

// A bare choice that needs no reading: "2", "option 2", "the second one".
const PLAIN_PICK = /^\s*(?:option\s*)?[1-9]\s*[.)!]?\s*$|^\s*(?:the\s+)?(?:first|second|third|1st|2nd|3rd)(?:\s+(?:one|option|slot))?\s*[.!]?\s*$/i;
// "anything before Sunday", "earlier than the 6th": asks for something earlier than a day, never for that day.
export const BEFORE_DAY = /\b(?:before|prior to|earlier than)\s+(?:this\s+|next\s+)?(?:sun|mon|tue|wed|thu|fri|sat|the\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}(?:st|nd|rd|th)?\s*(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s*\d)/i;
// A reply to the offered times that is more than a choice: long, or asking about availability or our fee.
export const substantialReply = (t) => { const s = String(t || ""); return s.trim().split(/\s+/).length >= 18 || /\b(fees?|pric\w*|cost\w*|charges?|quote|quotation|budget|availab\w*|free (on|for))\b/i.test(s); };
// Put together from checked pieces only (never Claude's own wording): what the Founders will do, and the times she prefers, kept as she wrote them.
export function slotReplyText({ who = "", availability = false, fee = false, when = "", times = "" } = {}) {
  const todo = [availability ? `check availability${when ? ` for ${when}` : ""}` : "", fee ? "share an indicative fee for this scope" : ""].filter(Boolean).join(" and ");
  return [`Thank you${who ? ` ${who}` : ""}, we have noted all of this. \u{1F33C}`, `Our Founders will ${todo} before we lock in a call.`, times ? `We have noted your preference: ${times}.` : ""].filter(Boolean).join("\n\n");
}
const done = (q, extra = {}) => ({ ...q, stage: "done", ...extra });
// L170: in the call-times step, when their words carry no day or time ("What time works for you?") but Claude read one from the chat
// ("Monday at noon", said earlier or in the same burst), that time is added to what the call step answers.
export const slotText = (q, text, when = "") => (q?.stage === "slots" && when && !parseRequest(text, Date.now()) ? `${text}\n${when}` : text);
export const TIME_ASK = /\b(what|which|when|other|another|any|more|free|available|availability)\b[^?]*\b(time|times|slot|slots|day|days|works?|suits?|free|available|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun|tomorrow|today|morning|afternoon|evening)\b/i;

export async function consultTurn(q0, text, deps) {
  const t = String(text || "").trim();
  const q = { ...q0, lang: detectLang(t, q0.lang) };
  const hi = q.lang === "hi";
  const tz = tzOf(q, deps.waId);

  if (q.stage === "slots") {
    if (q.reschedule && DECLINE.test(t)) {
      const { reschedule, ...keep } = q;
      return { q: done(keep), kind: "reschedule-dropped", reply: hi ? `Theek hai, aapki call ${reschedule.from} par hi rahegi. 🌼` : `No problem, your call stays as planned for ${reschedule.from}. 🌼` };
    }
    if (DECLINE.test(t)) return { q: done(q), kind: "call-declined", reply: hi ? "Koi baat nahi.\n\nHamari team aapke liye suitable time arrange karne ke liye sampark karegi. 🌼" : "No problem at all.\n\nOur team will be in touch to arrange a time that suits you. 🌼" };
    let pick = chooseSlot(t, q.slots || [], deps.now ? deps.now() : Date.now());
    // Claude reads what she wants before any time is picked: a day name is not a choice (Aasheesh, L119: "anything before Sunday" was booked for Sunday).
    const intent = !PLAIN_PICK.test(t) && deps.readIntent ? await deps.readIntent({ text: t, slots: q.slots || [] }) : null;
    if (intent) {
      if (intent.kind === "earlier") return sooner(q, t, deps, tz);
      if (intent.kind === "decline") return { q: done(q), kind: "call-declined", reply: hi ? "Koi baat nahi.\n\nHamari team aapke liye suitable time arrange karne ke liye sampark karegi. \u{1F33C}" : "No problem at all.\n\nOur team will be in touch to arrange a time that suits you. \u{1F33C}" };
      if (intent.kind === "pick") pick = typeof pick !== "number" || pick === intent.index ? intent.index : null; // the two readings disagree: nothing is booked
      else if (intent.kind === "other" || intent.kind === "later") pick = "none";
      else if (intent.kind === "question") pick = null;
    } else if (typeof pick === "number" && BEFORE_DAY.test(t)) return sooner(q, t, deps, tz); // Claude could not read it: "before Sunday" is still never a choice of Sunday
    // A longer reply that asks about availability or our fee (and gives her own times) is read by Claude first; a fixed "our team will get back to you" would ignore it (Subonita, L118).
    if ((pick === "none" || pick === null) && !hi && deps.readReply && substantialReply(t)) {
      const r = await deps.readReply({ text: t, slots: q.slots || [] });
      if (r) {
        const note = [r.availability ? `asked availability${r.when ? ` for ${r.when}` : ""}` : "", r.fee ? "asked for a fee range" : "", r.times ? `call preference: ${r.times}` : ""].filter(Boolean).join("; ");
        return { q: done(q, { wantedTime: t.slice(0, 160), notes: [q.notes, note].filter(Boolean).join(" / ").slice(0, 400) }), kind: "call-other-time", escalate: "pricing-or-availability-question", reply: slotReplyText({ who: deps.who, ...r }) };
      }
    }
    if (pick === "none") return alternative(q, t, deps, tz);
    if (pick === null && TZ_Q.test(t) && (/\?/.test(t) || /\bis\b|\bwhich\b|\bwhat\b/i.test(t))) {
      const intro = hi ? HI.tzYes : tz ? "Yes, these are Indian Standard Time (IST). I have added your local time next to each one:" : "Yes, all of these are in Indian Standard Time (IST). Here they are again:";
      return { q, kind: "slots-info", reply: slotsText(q.slots || [], tz, intro, q.lang) };
    }
    if (pick === null && SOONER.test(t) && !parseRequest(t, deps.now ? deps.now() : Date.now())) return sooner(q, t, deps, tz);
    if (pick === null) {
      // L170 (Naman): "What time works for you?" / "Any other slot for Monday??" is about the times: answer with times. The "?" alone hands nothing over.
      if (/\?/.test(t) && TIME_ASK.test(t)) return alternative({ ...q, tries: 0 }, t, deps, tz);
      if (/\?/.test(t)) return { q, kind: "escalate", escalate: "lead-question" };
      const tries = (q.tries || 0) + 1;
      if (tries >= 2) return alternative({ ...q, tries: 0 }, t, deps, tz);
      return { q: { ...q, tries }, kind: "slots-ask", reply: hi ? HI.slotsAsk : "Which one works for you? Please reply with 1, 2 or 3, or tell us another day and time." };
    }
    return choose(q, q.slots[pick], t, tz, deps);
  }

  if (q.stage === "email") {
    // They were asked once (for an email, or for a number when a phone call has none). We never insist: whatever they reply, if we can reach
    // them the call is booked, and the details go to them in the chat and on WhatsApp.
    const email = extractEmail(t) || q.email || "";
    const ph = extractPhone(t);
    const n = { ...q, fields: { ...q.fields }, email };
    if (ph.status === "ok" && !numberOf(q)) n.fields.number = `+${ph.number}`;
    const number = numberOf(n);
    if (q.callPref === "phone") {
      if (number) return book(n, deps, tz);                                  // their number is what matters; an email is a bonus
      if (email) return book({ ...n, needsNumber: true }, deps, tz);         // no number to call: booked anyway, and a person gets the number
    } else {
      if (email || number) return book(n, deps, tz);                         // the invite goes to the email, otherwise the details go to their number
      if (REFUSE_EMAIL.test(t)) return book({ ...n, email: "" }, deps, tz);  // nothing to send to: the Meet link is shown in this chat
    }
    const tries = (q.tries || 0) + 1;
    if (tries >= 2) return { q: done(n, { chosenNote: fmtIST(q.chosen) }), kind: "call-needs-invite", escalate: "call-needs-invite", reply: hi ? "Shukriya!\n\nHamari team aapko jald hi invite bhej degi. 🌼" : "Thank you!\n\nOur team will send you the invite shortly. 🌼" };
    return { q: { ...n, tries }, kind: "email-ask", reply: hi ? HI.emailAsk : (ph.status === "ambiguous" ? "That number looks incomplete. Could you share the full mobile number?\n\nNote: Please include the country code if it is outside India." : contactAsk(n)) };
  }
  return null;
}

// A time was chosen: confirm it and ask for the email (or book straight away if the email came with it).
async function choose(q, chosen, t, tz, deps, lead = "Lovely") {
  if (q.reschedule) return move(q, chosen, deps, tz);
  const next = { ...q, stage: "email", chosen, tries: 0 };
  const mine = tz ? fmtTz(chosen, tz) : "";
  const when = `${fmtIST(chosen)} IST${mine ? ` (${mine} for you)` : ""}`;
  const email = extractEmail(t) || q.email || "";
  // A way to reach them is enough to book at once (the email is asked for afterwards, once). The booking itself checks the time is still free.
  if (canBook({ ...next, email }, deps)) return book({ ...next, email }, deps, tz, { askEmail: !email });
  // Nothing to reach them on yet: before saying "Lovely, that time", check it was not taken meanwhile (two leads can be offered the same time).
  if (deps.stillFree) {
    let free = true;
    try { free = await deps.stillFree({ start: chosen, email, phone: numberOf(q), fields: q.fields }); } catch (e) { console.error("checking the time failed:", e.message); }
    if (!free) return retaken({ ...next, email }, deps, tz);
  }
  if (q.lang === "hi") {
    const extra = numberOf(q) ? "" : q.callPref === "phone" ? " aur call ke liye best number" : " aur apna mobile number (India ke bahar ka ho to country code ke saath)";
    return { q: { ...next, email }, kind: "email-ask", reply: HI.chosen(when, extra) };
  }
  return { q: { ...next, email }, kind: "email-ask", reply: `${lead}, ${when}.\n\n${contactAsk({ ...q, email })}` };
}

// An email (the calendar invite) books a video call, and a phone call needs the number. Without an email we ask once; see the "email" stage.
// A way to reach them is enough to book at once: their number (the details go to them on WhatsApp) or their email (the invite). The email is then
// asked for once, afterwards, and added to the same event. Waiting for it first would leave the call unbooked whenever they do not answer.
// L173 (Swati): on Instagram a Google Meet call is booked at once, number or not (the Meet link goes in the chat); the number is asked for
// right after, in the confirmation, so the Founders can reach them if the call does not happen. A phone call still needs the number first.
const canBook = (q, deps = {}) => Boolean(q.email) || Boolean(numberOf(q)) || (deps.channel === "instagram" && q.callPref !== "phone");
const contactAsk = (q) => {
  const n = numberOf(q);
  if (q.callPref === "phone" && !n) return "Could you share the best number to call you on?\n\nNote: Please include the country code if it is outside India.";
  if (q.callPref === "phone") return "Could you share your email address? It is only to send you the calendar invite.";
  if (n) return "Could you share your email address? It is only to send you the calendar invite.";
  return "Could you share your email address or mobile number? We will send you the call details there.\n\nNote: Please include the country code if it is outside India.";
};

// They ask for something sooner than what we offered: look again; if an earlier time has opened up it is offered, otherwise we say honestly these are the earliest
// and a person is asked to see what can be arranged. Never a generic "we will get back to you" that ignores what they asked.
async function sooner(q, t, deps, tz) {
  const hi = q.lang === "hi";
  let fresh = [];
  try { fresh = (await offerIn(q, deps)) || []; } catch (e) { console.error("looking for earlier times failed:", e.message); }
  if (fresh.length && q.slots?.length && fresh[0] < q.slots[0]) {
    return { q: { ...q, slots: fresh, tries: 0 }, kind: "slots-offered", reply: slotsText(fresh, tz, hi ? HI.more : "Yes, an earlier time has opened up. Here are the earliest options (Indian time):", q.lang) };
  }
  // L184 (+91 96540 07980, "Please call today" / "Thanks"): the calendar was checked and nothing was free sooner, yet the chat was handed to
  // the team ("our team will see what can be arranged") and a second message promised a call back. Swati: say sorry, no slot today, and
  // invite them to pick one of the times offered. The times stay on offer and the agent books their pick; nothing is promised.
  return noSlotSorry(q, t);
}
const noSlotSorry = (q, t, when = "") => {
  const hi = q.lang === "hi";
  const today = /\b(today|aaj|right now|now|tonight|this evening|this afternoon)\b/i.test(t);
  const w = when || (today ? "today" : "any sooner");
  const reply = hi
    ? `Maaf kijiye, ${today ? "aaj" : w === "any sooner" ? "isse pehle" : "us din"} koi slot khaali nahi hai, lekin hum upar diye gaye kisi bhi time par aapki call khushi se book kar denge. Kya aap inmein se koi time chunna chahenge? 🌼`
    : `Sorry, we do not have a slot free ${w}, but we would be more than happy to book your call at one of the times above. Would you like to pick one of them? 🌼`;
  return { q: { ...q, wantedTime: t.slice(0, 160), tries: (q.tries || 0) + 1 }, kind: "slots-info", reply };
};

// They want a time we did not offer: offer times from the day they asked for. Only after a few rounds does a person step in.
async function alternative(q, t, deps, tz) {
  const alt = (q.alt || 0) + 1;
  const hi = q.lang === "hi";
  const toTeamText = hi ? "Zaroor.\n\nHamari team jald hi aapko suitable time ke saath sampark karegi. 🌼" : "Of course.\n\nOur team will get back to you shortly with a time that suits you. 🌼";
  const toTeam = (reply) => ({ q: done(q, { wantedTime: t.slice(0, 160), alt }), kind: "call-other-time", escalate: "call-time-request", reply: hi ? toTeamText : reply });
  if (alt > 3) return toTeam("Of course.\n\nOur team will get back to you shortly with a time that suits you. 🌼");
  let req = parseRequest(t, deps.now ? deps.now() : Date.now());
  let more = false;
  if (!req && q.slots?.length && NONE.test(t)) { req = { dayMs: q.slots.at(-1) + 86_400_000 }; more = true; } // "any other day?": show what comes after what we already offered
  if (!req) return { q: { ...q, alt }, kind: "slots-ask", reply: hi ? HI.whichDay : "Of course. Which day and time would suit you best?" };
  let slots = [];
  try { slots = await offerIn(q, deps, req); } catch (e) { console.error("offering other times failed:", e.message); return toTeam("Of course.\n\nOur team will get back to you shortly with a time that suits you. 🌼"); }
  const exact = req.exactMs && slots.find((s) => s === req.exactMs);
  if (exact) return choose({ ...q, alt }, exact, "", tz, deps, "Good news, that time is available");
  if (!slots.length) return toTeam("Of course.\n\nOur team will get back to you shortly with a time that suits you. 🌼");
  const onDay = req.dayMs !== undefined && istDayKey(slots[0]) === istDayKey(req.dayMs);
  // L184: nothing on the day they asked for, and the next times are the ones already on offer: say sorry and invite a pick, not the same list again.
  const same = q.slots?.length && slots.length === q.slots.length && slots.every((x, i) => x === q.slots[i]);
  if (!onDay && !more && same) return noSlotSorry({ ...q, alt }, t, /\b(today|aaj)\b/i.test(t) ? "today" : "that day");
  const intro = hi
    ? (more ? HI.more : onDay ? HI.around : HI.noDay)
    : more ? "Of course! Here are a few more options (Indian time):" : onDay ? "Here are the times available around then (Indian time):" : req.dayMs !== undefined ? "We do not have an opening on that day. The next available times are (Indian time):" : "Here are the closest times (Indian time):";
  return { q: { ...q, stage: "slots", slots, tries: 0, alt }, kind: "slots-offered", reply: slotsText(slots, tz, intro, q.lang) };
}

// The chosen time was taken while they were choosing: say so and offer other times (a person steps in only if there are none).
async function retaken(q, deps, tz) {
  let slots = [];
  try { slots = await offerIn(q, deps); } catch { /* fall through to a person */ }
  if (!slots.length) return { q: done(q, { chosenNote: fmtIST(q.chosen) }), kind: "call-booking-failed", escalate: "call-booking-failed", reply: q.lang === "hi" ? "Maaf kijiye, wo time abhi abhi book ho gaya.\n\nHamari team jald hi dusra time lekar aapse sampark karegi. 🌼" : "Sorry, that time was just taken.\n\nOur team will get back to you shortly with another time. 🌼" };
  return { q: { ...q, stage: "slots", slots, tries: 0, chosen: undefined }, kind: "slots-offered", reply: slotsText(slots, tz, q.lang === "hi" ? "Maaf kijiye, wo time abhi abhi book ho gaya. Yeh kuch aur times hain (Indian time):" : "Sorry, that time was just taken. Here are a few other times (Indian time):", q.lang) };
}

async function book(q, deps, tz, { askEmail = false } = {}) {
  let res;
  try {
    res = await deps.book({ start: q.chosen, email: q.email, pref: q.callPref || "meet", channel: q.callChannel || "", phone: numberOf(q), fields: q.fields, eventId: q.callBooked?.eventId || "" });
  } catch (e) {
    console.error("calendar booking failed:", e.message);
    return { q: done(q, { chosenNote: fmtIST(q.chosen) }), kind: "call-booking-failed", escalate: "call-booking-failed", error: e.message, reply: q.lang === "hi" ? "Shukriya!\n\nHamari team time confirm karke aapko jald hi invite bhej degi. 🌼" : "Thank you!\n\nOur team will confirm the time and send you the invite shortly. 🌼" };
  }
  if (!res.ok && res.taken) return retaken(q, deps, tz);
  const mine = tz ? fmtTz(q.chosen, tz) : "";
  const when = `${fmtIST(q.chosen)} IST${mine ? ` (${mine} for you)` : ""}`;
  const number = numberOf(q);
  const hi = q.lang === "hi";
  const parts = [hi ? HI.bookedHead(when) : `All set! Your call with our Founders is booked for ${when}.`];
  if (q.callPref === "phone") parts.push(hi ? HI.willCall(number) : number ? `They will call you on ${q.callChannel === "whatsapp" ? "WhatsApp, " : ""}${number}.` : "They will call you at that time.");
  if (q.email) parts.push(hi ? HI.invited(q.email) : `We have sent a calendar invite to ${q.email}.`);
  else if (res.meetLink && q.callPref !== "phone") parts.push(hi ? HI.meetLink(res.meetLink) : `Here is the Google Meet link:\n${res.meetLink}`);
  // No email: the details go to them on WhatsApp (their number is the other way to reach them), when that message is set up.
  if (!q.email && number && q.channel === "instagram" && process.env.CALL_TEMPLATE_NAME && !hi) parts.push(`We will also share the call details with you on WhatsApp (${number}).`);
  // Booked on their number: the calendar invite is offered once, afterwards. Whatever they reply, the call stays booked.
  // L173: booked on Instagram without a number: the number is asked for now (one ask; the email is not asked as well).
  const askNumber = deps.channel === "instagram" && !number;
  if (askNumber) parts.push(hi ? "Kya aap apna mobile number bhi share kar sakte hain, taaki zarurat pade to hamare Founders aapse sampark kar sakein? (India ke bahar ka ho to country code ke saath)" : "Could you also share your mobile number, so our Founders can reach you if anything changes?\n\nNote: Please include the country code if it is outside India.");
  else if (askEmail && !q.email) parts.push(hi ? "Agar aap calendar invite chahte hain, to apna email yahan share kar dijiye." : "If you would like a calendar invite as well, please share your email address here.");
  // L168: the budget question is no longer in the confirmation: it goes on its own, as the last message, after the intro video (askBudgetAfter).
  parts.push(hi ? HI.bookedTail : "We look forward to speaking with you. 🌼");
  return { q: done(q, { callBooked: { start: q.chosen, email: q.email || "", meetLink: res.meetLink || "", label: when, eventId: res.eventId || "", pref: q.callPref || "meet" } }), kind: "call-booked", booked: { start: q.chosen, label: when, eventId: res.eventId || "" }, reply: parts.join("\n\n"), ...(q.needsNumber && !number ? { escalate: "call-needs-number" } : {}) };
}

// A call is already booked and the lead now sends the email (or number) we did not have: add it to the SAME calendar event
// (the guest gets the invite; the number goes in its notes). Never creates a second event. Never throws.
// Returns { q, added } where q.callBooked.email is set once the invite has gone out.
export async function addLateContact(q, { email = "", number = "" } = {}, deps = {}) {
  const cb = q?.callBooked;
  const newEmail = email && email.toLowerCase() !== String(cb?.email || "").toLowerCase() ? email : "";
  if (!cb?.eventId || !deps.addGuest || (!newEmail && !number)) return { q, added: false };
  try {
    const r = await deps.addGuest({ eventId: cb.eventId, start: cb.start, email: newEmail, phone: number || numberOf(q) });
    if (!r?.ok) return { q, added: false, missing: true };
    return { q: newEmail ? { ...q, callBooked: { ...cb, email: newEmail } } : q, added: Boolean(newEmail) };
  } catch (e) {
    console.error("adding the guest to the booked call failed:", e.message);
    return { q, added: false, error: e.message };
  }
}

// What we know about the event, for the calendar invite.
export function detailsText(f = {}) {
  const L = { occasion: "Occasion", date: "Event date", location: "Location", guests: "Guests", requirement: "Looking for", interest: "Wants help with" }; // L183
  return Object.entries(L).filter(([k]) => f[k]).map(([k, label]) => `${label}: ${f[k]}`).join("\n");
}

// ---- Moving a call that is already booked ----
const RESCHEDULE = /\b(re-?schedul\w*|postpone\w*|prepone\w*|change (the |my |our )?(time|slot|timing|day|date)|different (time|slot|day)|another (time|slot|day)|move (the |my |our )?(call|meeting|slot)|can'?t make (it|the call|that)|cannot make (it|the call|that)|unable to (make|attend)|not available (at|for) (that|the)|time badal|dusra time|alag time)\b/i;
export const wantsReschedule = (t) => RESCHEDULE.test(String(t || ""));
const CANCEL = /\b(cancel|cancell?ed|call off|not interested anymore|no longer)\b/i;
export const wantsCancel = (t) => CANCEL.test(String(t || ""));

// A lead with a booked call asks for another time: offer new times (or the day they named) and move the same event.
// A call already in the diary may be moved to any free time: the four hours' notice we ask for a NEW booking does not apply to one
// that is already booked and prepared for. MOVE_FLOOR_MS only keeps us from moving a call to a time that is all but here.
const MOVE_FLOOR_MS = 20 * 60_000;
export async function startReschedule(q, text, deps) {
  if (!q.callBooked?.eventId || !deps.move) return null;
  const now = deps.now ? deps.now() : Date.now();
  const req = parseRequest(text, now);
  // L142 (Vidushi): they named a time. If it is free, move the call and tell them it is done — never a list of other times to choose from.
  if (req?.exactMs && req.exactMs > now + MOVE_FLOOR_MS) {
    const withR = { ...q, reschedule: { eventId: q.callBooked.eventId, from: q.callBooked.label, fromStart: q.callBooked.start } };
    const moved = await move(withR, req.exactMs, deps, tzOf(q, deps.waId));
    if (moved?.kind === "call-moved") return moved;
    if (moved?.kind === "slots-offered") return moved; // the time had just gone: other times are already offered
  }
  let slots = [];
  try { slots = await offerIn(q, deps, req || undefined); } catch (e) { console.error("offering times to move a call failed:", e.message); return null; }
  if (!slots.length) return null;
  const tz = tzOf(q, deps.waId);
  const hi = q.lang === "hi";
  const intro = hi ? "Zaroor! Call ke liye yeh naye times available hain (Indian time):" : "Of course! Here are a few other times for your call (Indian time):";
  return { q: { ...q, stage: "slots", slots, tries: 0, alt: 0, reschedule: { eventId: q.callBooked.eventId, from: q.callBooked.label, fromStart: q.callBooked.start } }, kind: "reschedule-offered", reply: slotsText(slots, tz, intro, q.lang) };
}

async function move(q, chosen, deps, tz) {
  const hi = q.lang === "hi";
  const { reschedule, ...rest } = q;
  const mine = tz ? fmtTz(chosen, tz) : "";
  const when = `${fmtIST(chosen)} IST${mine ? ` (${mine} for you)` : ""}`;
  const handOver = (reply) => ({ q: done(q, { wantedTime: fmtIST(chosen), reschedule: undefined }), kind: "call-other-time", escalate: "call-time-request", reply });
  let res;
  try { res = await deps.move({ eventId: reschedule.eventId, start: chosen }); } catch (e) {
    console.error("moving the call failed:", e.message);
    return handOver(hi ? "Shukriya!\n\nHamari team time badalkar aapko jald hi confirm karegi. 🌼" : "Thank you!\n\nOur team will move the call to that time and confirm it with you shortly. 🌼");
  }
  if (!res.ok) {
    let slots = [];
    try { slots = await offerIn(q, deps); } catch { /* a person */ }
    if (!slots.length) return handOver(hi ? "Maaf kijiye, wo time abhi book ho gaya.\n\nHamari team aapko jald hi naya time batayegi. 🌼" : "Sorry, that time was just taken.\n\nOur team will get back to you shortly with another time. 🌼");
    return { q: { ...q, slots, tries: 0 }, kind: "slots-offered", reply: slotsText(slots, tz, hi ? "Maaf kijiye, wo time abhi book ho gaya. Yeh kuch aur times hain (Indian time):" : "Sorry, that time was just taken. Here are a few other times (Indian time):", q.lang) };
  }
  const booked = { ...(q.callBooked || {}), start: chosen, label: when };
  return {
    q: done(rest, { callBooked: booked, notes: [q.notes, `Call moved to ${when} (was ${reschedule.from})`].filter(Boolean).join(" / ").slice(0, 400) }),
    kind: "call-moved", moved: { start: chosen, label: when, from: reschedule.from, eventId: reschedule.eventId },
    reply: hi ? `Ho gaya! Aapki call ab ${when} par hai. Updated calendar invite aapko jald hi mil jayega. 🌼` : `All done! Your call has been moved to ${when}.\n\nThe updated calendar invite will reach you shortly. We look forward to speaking with you. 🌼`,
  };
}
