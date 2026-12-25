// L165: the all-inclusive wedding budget, asked once, only of leads whose call is booked, to sort them for the team.
// HOT = ₹70 lakh and above, WARM = ₹40-70 lakh, COLD = under ₹40 lakh. The budget alone decides; the date does not.
// The lead is never told what we think of the figure: they get a thank-you, nothing more (we never say no to a potential client).
export const BUDGET_ASK = "One last thing, to help us prepare for your call: what total budget would you like to keep the wedding within, everything included, from venue and catering to decoration and vendors?";
export const BUDGET_ASK_HI = "Ek aakhri sawaal, taaki hum call ke liye taiyaar rahein: venue, catering, decoration aur vendors milaakar, aap poori shaadi kis total budget mein karna chahenge?";
export const budgetAskOn = () => String(process.env.BUDGET_ASK || "on").toLowerCase() !== "off";

const UNIT = { l: 1, lac: 1, lacs: 1, lakh: 1, lakhs: 1, lakh_: 1, cr: 100, crore: 100, crores: 100, k: 0.01, thousand: 0.01 };
const NUM = String.raw`(\d+(?:\.\d+)?)`;
const U = String.raw`(lakhs?|lacs?|l|crores?|cr|k|thousand)`;
// The amount in lakh from a reply, or null. A range ("50-60 lakh", "1 to 1.5 cr") counts as its middle. Plain rupees ("80,00,000") work too.
export function budgetFromReply(text = "") {
  const t = String(text).toLowerCase().replace(/(\d),(?=\d)/g, "$1").replace(/₹|rs\.?|inr/g, " ");
  const range = t.match(new RegExp(String.raw`${NUM}\s*${U}?\s*(?:-|–|to|se)\s*${NUM}\s*${U}\b`, "i"));
  if (range) {
    const hiU = UNIT[range[4]] ?? UNIT[range[4].replace(/s$/, "")];
    const loU = range[2] ? UNIT[range[2]] ?? UNIT[range[2].replace(/s$/, "")] : hiU;
    return Math.round(((parseFloat(range[1]) * loU + parseFloat(range[3]) * hiU) / 2) * 10) / 10;
  }
  const one = t.match(new RegExp(String.raw`${NUM}\s*${U}\b`, "i"));
  if (one) return parseFloat(one[1]) * (UNIT[one[2]] ?? UNIT[one[2].replace(/s$/, "")]);
  const rupees = t.match(/\b(\d{6,9})\b/); // never a 10-digit phone number
  if (rupees) return Number(rupees[1]) / 100000;
  return null;
}
export const UNSURE = /\b(not (sure|decided|fixed|yet)|undecided|no idea|flexible|depends|don'?t know|dont know|will (discuss|tell|share) (on|in|during) the call|on the call|abhi (decide )?nahi|pata nahi)\b/i;

export const heatFor = (lakhs) => (lakhs == null ? "" : lakhs >= 70 ? "HOT" : lakhs >= 40 ? "WARM" : "COLD");
export const lakhsLabel = (n) => (n >= 100 ? `₹${Math.round(n) / 100} Cr` : `₹${Math.round(n * 10) / 10}L`);

// Their message after we asked: the figure, "not sure", or neither (then nothing is recorded and we never ask again).
// Returns the updated q, and changed=false when there was nothing to record.
export function noteBudget(q = {}, text = "", now = Date.now()) {
  if (!q?.budgetAsked || q.budget || !q.callBooked) return { q, changed: false };
  const n = budgetFromReply(text);
  if (n !== null && n > 0) {
    const budget = { lakhs: n, heat: heatFor(n), said: String(text).slice(0, 120), at: now };
    return { q: { ...q, budget }, changed: true, note: `Budget (all-inclusive): ${lakhsLabel(n)} → ${budget.heat}` };
  }
  if (UNSURE.test(String(text))) return { q: { ...q, budget: { lakhs: null, heat: "", said: String(text).slice(0, 120), at: now } }, changed: true, note: "Budget: not decided yet" };
  return { q, changed: false };
}
// L168 (Swati, Ritabrata): the question goes on its own, as the LAST message after the booking confirmation and the intro video, not inside
// the confirmation. Once per lead. Returns the q to save (with budgetAsked), or null when nothing was sent.
export async function askBudgetAfter({ q, sendLine, log = console.log }) {
  if (!budgetAskOn() || !q?.callBooked || q.budget || q.budgetAsked) return null;
  try { await sendLine(q.lang === "hi" ? BUDGET_ASK_HI : BUDGET_ASK); return { ...q, budgetAsked: Date.now() }; }
  catch (e) { log(`budget question not sent: ${String(e.message).slice(0, 160)}`); return null; }
}

// L168: the calendar invite shows the budget, and the event is coloured by it (Google Calendar colours): HOT Tomato (red), WARM Tangerine
// (orange), COLD Graphite (grey). Until they say, the event keeps the calendar's own colour.
export const HEAT_COLOR = { HOT: "11", WARM: "6", COLD: "8" };
export const budgetLine = (q = {}) => (q.budget?.lakhs ? `Budget (all-inclusive): ${lakhsLabel(q.budget.lakhs)}, ${q.budget.heat}` : q.budget ? "Budget: not decided yet" : "");

// What goes in the sheet's Priority column for a lead whose call is booked.
export const budgetCell = (q = {}) => (q.budget?.lakhs ? `${q.budget.heat} (${lakhsLabel(q.budget.lakhs)})` : "BOOKED");
