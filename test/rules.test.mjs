import test from "node:test";
import assert from "node:assert/strict";
import { decide, MONEY, vendorStrong, CLIENT, isOptOut, maybeOptOut } from "../lib/rules.mjs";
import { normalizePhone, countryOf, theirTime, extractPhone } from "../lib/phone.mjs";
import { guidesFor, guideText, GUIDES } from "../lib/guides.mjs";
import { isMediaOnly, recordMedia } from "../lib/media.mjs";
import { cleanName, chunk } from "../netlify/functions/ig-process-background.mjs";
import { priceAnswer, isPriceQuestion, hardMoney, budgetLakhs } from "../lib/facts.mjs";
import { sameName, sameDate, sameCity, classify } from "../lib/match.mjs";
import { isUrgent, describe, openCounts, HEADERS } from "../lib/needsteam.mjs";
import { assess, missingFields, suggestNudge, igNudgeText, summaryLine, rowFields, confirmParams, waStateAfterFinish, chatHolds } from "../lib/leadfields.mjs";
import { newState, advance, serviceLine, doneContext, applyAfter } from "../lib/qualify.mjs";
import { checkReply, parseModelJson } from "../lib/claude.mjs";
import { stage, CFG } from "../netlify/functions/lead-followup.mjs";
import { isEligible } from "../netlify/functions/quiet-followup.mjs";
import { summarise } from "../netlify/functions/morning-digest.mjs";
import { buildSummary } from "../netlify/functions/daily-summary.mjs";
import { analyse, isOwnFixedText } from "../lib/team.mjs";
import { testAllows, testMode } from "../lib/testmode.mjs";

process.env.VENDOR_SIGNUP_URL = "https://saffron.planningstudio.in/vendor-onboarding";
const H = 3600_000, M = 60_000, DAY = 24 * H;

// ---------- WhatsApp rules ----------
test("vendor asking for work gets the sign-up link", () => {
  const d = decide("How do I register as a vendor with you?");
  assert.equal(d.action, "reply");
  assert.match(d.text, /vendor-onboarding/);
});

test("money always goes to a human; a bare 'date' is normal conversation", () => {
  assert.ok(MONEY.test("what is your commission"));
  assert.ok(MONEY.test("price kya rahega"));
  assert.ok(!MONEY.test("the date is 12 December"));
  assert.equal(decide("I want to join, what rate will you pay?").action, "escalate");
});

test("opt-out wins over everything", () => {
  assert.equal(decide("please stop messaging me").action, "optout");
  assert.equal(decide("not interested, what is the price").action, "optout");
});

// ---------- phone + lead fields ----------
test("phone normalisation on real-world messy cells", () => {
  assert.equal(normalizePhone("8377856860"), "918377856860");
  assert.equal(normalizePhone("8287469294, please whatsapp me with details."), "918287469294");
  assert.equal(normalizePhone("Oh i live in Canada but thats my number \\+15483337252"), "15483337252");
  assert.equal(normalizePhone("971558814056"), null);
  assert.equal(normalizePhone("31 Jan"), null);
  assert.equal(normalizePhone("9772036159 (WhatsApp Only) Dr Rajat"), "919772036159");
});

test("a lead is complete only when all five answers are there; 'still deciding' counts as an answer", () => {
  //            name     mobile        location  date             occasion   requirement
  const full = ["Rahul", "9923459988", "Jaipur", "9 March", "Wedding", "Planning + Decoration"];
  assert.equal(assess(full).complete, true);
  assert.equal(assess(["A", "9923459988", "None", "Still deciding", "Wedding", "Planning"]).complete, true);
  const dateOnly = ["Siddharth", "", "", "26 Nov", "", ""];
  assert.deepEqual(missingFields(dateOnly).map((f) => f.key), ["location", "number", "occasion", "requirement"]);
  assert.equal(assess(dateOnly).complete, false);
});

test("leads who typed a question instead of a number are flagged for a human", () => {
  const room = assess(["Deipali", "How many rooms are there in the resort", "", "End of march", "Wedding", ""]);
  assert.ok(room.question);
  assert.equal(room.complete, false);
  const price = assess(["Suraj", "yaha hi ap bata dijiye price kya rahega", "jaipur", "yes", "Wedding + Reception", "Planning + Decoration"]);
  assert.equal(price.priority, "URGENT");
  assert.match(suggestNudge(["Suraj"], price), /ANSWER THEIR QUESTION/);
  assert.equal(assess(["Dnesh", "May 23 2027", "", "", "", ""]).question, null);
  assert.equal(assess(["A", "31 Jan", "", "", "", ""]).question, null);
  assert.equal(assess(["mahek", "8287469294, please whatsapp me with details.", "", "Nov", "Wedding", ""]).question, null);
});

test("Instagram nudge asks only the next missing question, in ManyChat's order", () => {
  const row = ["Priya", "", "", "26 Nov", "", ""];
  assert.match(igNudgeText(row, assess(row)), /^Hi Priya! Just checking in 🌼 Which city or destination/);
  const row2 = ["Priya", "", "Jaipur", "26 Nov", "", ""];
  assert.match(igNudgeText(row2, assess(row2)), /WhatsApp number/);
});

test("summary line has no line breaks (template safe)", () => {
  const s = summaryLine(rowFields(["R", "99", "Jaipur", "9 March", "Wedding", "Planning + Decoration"]));
  assert.equal(s, "Occasion: Wedding | Date: 9 March | Location: Jaipur | Looking for: Planning + Decoration");
  assert.ok(!s.includes("\n"));
});

// ---------- WhatsApp question flow ----------
test("direct WhatsApp lead: five questions (no number, no budget), summary, confirmation, then the Founders' call", () => {
  let r = advance(newState(), "hi", {}, "Priya Shah");
  assert.equal(r.kind, "ask");
  assert.match(r.reply, /wedding, a reception/);
  assert.doesNotMatch(r.reply, /number|budget/i);
  r = advance(r.q, "wedding", {});
  assert.match(r.reply, /What date/);
  r = advance(r.q, "12 December", {});
  assert.match(r.reply, /Which city/);
  r = advance(r.q, "Jaipur", {});
  assert.match(r.reply, /guests/);
  r = advance(r.q, "around 200", {});
  assert.match(r.reply, /full planning, decoration only, or both/);
  r = advance(r.q, "both", {}, "Priya Shah");
  assert.equal(r.kind, "summary");
  assert.match(r.reply, /Event date: 12 December/);
  assert.match(r.reply, /Guests: around 200/);
  assert.match(r.reply, /confirm if this is correct, or reply with anything you would like to add/);
  let c = advance(r.q, "yes correct");
  assert.equal(c.kind, "confirmed");
  assert.equal(c.q.stage, "call");
  assert.match(c.reply, /quick 20-minute call with our Founders/);
  assert.match(c.reply, /Google Meet video call or a phone call/);
  const v = advance(c.q, "video is fine");
  assert.equal(v.kind, "call-pref"); assert.equal(v.q.callPref, "meet"); assert.equal(v.q.stage, "done");
  const ph = advance(c.q, "phone please");
  assert.equal(ph.q.callPref, "phone"); assert.match(ph.reply, /call you on this number/);
  assert.equal(advance(c.q, "not now").kind, "call-declined");
  const u1 = advance(c.q, "hmm ok");
  assert.equal(u1.kind, "call-ask");
  assert.equal(advance(u1.q, "ok").q.callPref, "either");
});

test("asking our fee gets the website answer, then the questions carry on; nothing is invented", () => {
  const first = advance(newState(), "how much do you charge?", {}, "Riya", "Welcome Riya", "", priceAnswer("how much do you charge?"));
  assert.match(first.reply, /flat fee, never a percentage/);
  assert.match(first.reply, /₹3\.5 lakh/);
  assert.doesNotMatch(first.reply, /https?:\/\//, "a first reply carries no links");
  assert.match(first.reply, /mobile number|\?\s*$/, "and asks one question");
  assert.equal(first.kind, "ask");
  const mid = advance({ ...first.q }, "what is the price?", {}, "Riya", "", "", priceAnswer("what is the price?"));
  assert.equal(mid.kind, "ask");
  assert.ok(!mid.q.fields[first.q.asked], "a price question is not an answer to the question");
  assert.equal(priceAnswer("decor price?").includes("₹"), false);
  assert.match(priceAnswer("do you do partial planning, cost?"), /₹2 lakh/);
  assert.equal(isPriceQuestion("what is your fee"), true);
  assert.equal(hardMoney("what is the price?"), false);
  assert.equal(hardMoney("my budget is 6 lakh"), false);
  assert.equal(hardMoney("can I get a discount"), true);
  assert.equal(hardMoney("how do I pay the advance"), true);
  assert.equal(budgetLakhs("budget 60-70k"), 0.7);
  assert.equal(budgetLakhs("around 50 lakh"), 50);
  assert.equal(budgetLakhs("1.5 cr"), 150);
});

test("numbers from any country get a country and their local time; Indian numbers are unaffected", () => {
  assert.equal(countryOf("447911123456").name, "UK");
  assert.equal(countryOf("61412345678").name, "Australia");
  assert.equal(countryOf("353871234567").name, "Ireland");
  assert.equal(countryOf("15483337252").name, "US/Canada");
  assert.equal(countryOf("919876543210").india, true);
  assert.match(theirTime("61412345678", new Date("2026-10-22T10:00:00Z")), /Thu/);
});

test("same person on Instagram and WhatsApp: number is certain, name needs date or city, name alone is only a hint", () => {
  assert.equal(sameName("Priya Sharma", "priya  sharma"), true);
  assert.equal(sameName("Priya", "Priya Sharma"), false); // one name part is never enough
  assert.equal(sameName("Priya Sharma", "Priya Verma"), false);
  assert.equal(sameDate("14 Feb 2027", "February 2027"), true);
  assert.equal(sameDate("14 Feb", "15 Feb"), false);
  assert.equal(sameCity("Jaipur", "jaipur, rajasthan"), true);
  const cand = { name: "Priya Sharma", fields: { date: "14 Feb 2027", location: "Jaipur" } };
  assert.equal(classify("Priya Sharma", { date: "February 2027" }, cand), "probable");
  assert.equal(classify("Priya Sharma", { location: "Goa", date: "March" }, cand), "weak");
  assert.equal(classify("Priya Verma", { date: "February 2027" }, cand), "none");
});

test("Needs Team: plain-words reasons, urgent ones flagged, open rows counted", () => {
  assert.equal(isUrgent("ready-for-call"), true);
  assert.equal(isUrgent("looks-like-vendor"), false);
  assert.match(describe("money-or-commitment")[0], /payment/);
  const rows = [HEADERS, ["22 Oct", "WhatsApp", "A", "+91", "", "x", "URGENT", "", "", ""], ["22 Oct", "WhatsApp", "B", "+91", "", "x", "NORMAL", "", "", "Done"], ["22 Oct", "WhatsApp", "C", "+91", "", "x", "NORMAL", "", "", ""]];
  assert.deepEqual(openCounts(rows), { total: 2, urgent: 1 });
});

test("a lead who asks a question mid-flow goes to a human; additions after the summary are recorded", () => {
  let r = advance(newState(), "hello", {});
  assert.equal(advance(r.q, "Can you tell me the location of this venue?", {}).kind, "escalate");
  const filled = newState({ date: "1 Jan", location: "Goa", occasion: "Wedding", guests: "100", requirement: "Both" });
  r = advance(filled, "hi", {});
  assert.equal(r.kind, "summary");
  const add = advance(r.q, "also please add a sangeet on 2 Jan");
  assert.equal(add.kind, "addition");
  assert.match(add.q.notes, /sangeet/);
});

test("extraction fills several answers at once and skips the questions already answered", () => {
  let r = advance(newState(), "hi", {});
  r = advance(r.q, "Jaipur wedding in February", { date: "February", location: "Jaipur", occasion: "wedding" });
  assert.equal(r.kind, "ask");
  assert.match(r.reply, /guests/);
});

test("an Instagram lead continuing on WhatsApp is asked only what's missing", () => {
  const known = newState({ date: "26 Nov", location: "Jaipur" }, "Instagram");
  const r = advance(known, "hi", {});
  assert.match(r.reply, /wedding, a reception/);
  assert.equal(r.q.source, "Instagram");
});

// ---------- timings you confirmed ----------
test("lead stages: 12h quiet, instant send within 30 min, Instagram step-in inside Meta's window, 3-day cold", () => {
  const complete = { complete: true, waId: "919999999999", missing: [], question: null };
  const hasNumber = { complete: false, waId: "919999999999", missing: [{ key: "date" }], question: null };
  const noNumber = { complete: false, waId: null, missing: [{ key: "number" }], question: null };
  const asked = { ...hasNumber, question: "price kya rahega" };
  const mc = { hasMc: true, igNudged: false };

  assert.equal(CFG.instant, 30 * M);
  assert.equal(stage(complete, 10 * M, false), "SEND_SUMMARY");   // just finished at 1 AM: send now
  assert.equal(stage(complete, 2 * H, false), "WAIT");            // older: wait for 10:00
  assert.equal(stage(complete, 2 * H, true), "SEND_SUMMARY");

  assert.equal(stage(hasNumber, 11 * H, true), "WAIT");           // under 12h: ManyChat's turn
  assert.equal(stage(hasNumber, 13 * H, true), "SEND_FINISH");    // has number: move to WhatsApp
  assert.equal(stage(hasNumber, 13 * H, false), "WAIT");          // not outside 10-20
  assert.equal(stage(asked, 13 * H, true), "NUDGE_LIST");         // a person answers questions

  assert.equal(stage(noNumber, 11 * H, true, mc), "WAIT");
  assert.equal(stage(noNumber, 13 * H, true, mc), "SEND_IG");     // Instagram step-in, inside 24h
  assert.equal(stage(noNumber, 13 * H, false, mc), "WAIT");       // wait for 10:00...
  assert.equal(stage(noNumber, 21 * H, false, mc), "SEND_IG");    // ...unless the 24h window is about to close
  assert.equal(stage(noNumber, 14 * H, true, { hasMc: true, igNudged: true }), "WAIT");
  assert.equal(stage(noNumber, 13 * H, true, { hasMc: false }), "NUDGE_LIST"); // no ManyChat id: team
  assert.equal(stage(noNumber, 24 * H, true, { hasMc: true, igNudged: true }), "NUDGE_LIST"); // window over: team by hand
  assert.equal(stage(noNumber, 3 * DAY, true, mc), "COLD");
});

test("quiet follow-up: every 2 days, 3 times, never when held, skipped, vendor, opted out, or waiting on the team", () => {
  const now = Date.now();
  const base = { humanSpoke: true, lastOut: now - 3 * DAY, lastIn: now - 4 * DAY, followups: 0 };
  assert.equal(isEligible(base, now), true);
  assert.equal(isEligible({ ...base, lastOut: now - 1 * DAY }, now), false);
  assert.equal(isEligible({ ...base, followups: 3 }, now), false);
  for (const flag of ["dnc", "esc", "hold", "skip"]) assert.equal(isEligible({ ...base, [flag]: true }, now), false, flag);
  assert.equal(isEligible({ ...base, kind: "vendor" }, now), false);
  assert.equal(isEligible({ ...base, lastIn: now - 1 * DAY }, now), false);
  assert.equal(isEligible({ ...base, humanSpoke: false }, now), false);
});

// ---------- team digest, owner summary, Claude guard ----------
test("morning digest counts only open rows", () => {
  const rows = [["Name", "Priority"], ["A", "URGENT", "", "", "", 5, "t", ""], ["B", "NORMAL", "", "", "", 6, "t", ""], ["C", "URGENT", "", "", "", 7, "t", "done"]];
  assert.deepEqual(summarise(rows), { total: 2, urgent: 1 });
});

test("daily summary text covers each part of the agent's work", () => {
  const t = buildSummary({ new_leads: 7, summaries_sent: 3, ig_nudges_sent: 2, wa_finish_sent: 1, wa_leads_started: 4,
    wa_leads_completed: 2, vendor_links_sent: 5, quiet_followups_sent: 6, escalations: 3 }, { awaiting: 2, nudges: 4, urgent: 1 });
  for (const s of ["New leads from Instagram sheet: 7", "2 sent", "Vendor sign-up links sent: 5", "Quiet follow-ups sent: 6", "WAITING ON YOU: 2 chats need a reply, 4 Instagram nudges"]) {
    assert.ok(t.includes(s), s);
  }
});

test("Claude output guard blocks money, bad categories and foreign links", () => {
  assert.equal(checkReply("greeting", "Hello! How can we help?").ok, true);
  assert.equal(checkReply("escalate", "x").ok, false);
  assert.equal(checkReply("ack", "Our package starts at ₹5 lakh").ok, false);
  assert.equal(checkReply("general_info", "We do weddings, 50k per plate").ok, false);
  assert.equal(checkReply("signup_help", "Join: https://evil.example/x").ok, false);
  assert.equal(checkReply("signup_help", "Join: https://saffron.planningstudio.in/vendor-onboarding").ok, true);
  assert.deepEqual(parseModelJson('Sure {"category":"thanks","reply":"Welcome!"}'), { category: "thanks", reply: "Welcome!" });
  assert.equal(parseModelJson("no json"), null);
});

// ---------- team detection from Wati's stored chat (Business-App messages never reach the webhook) ----------
test("a message typed in the Business App means the team has spoken; the agent's own sends do not", () => {
  const T = Date.parse("2026-10-21T11:08:00Z");
  const chat = [
    { from: "customer", text: "Hi, Planning a wedding", t: T },
    { from: "us", text: "Hi, thanks for reaching out.", t: T + 2 * M },
    { from: "customer", text: "Hi", t: T + 8 * M },
  ];
  const a = analyse(chat, []);
  assert.equal(a.teamSpoke, true);
  assert.equal(a.lastTeamAt, T + 2 * M);
  assert.equal(a.lastCustomerAt, T + 8 * M);
  // the same reply, but the agent recorded sending at that moment
  const b = analyse(chat, [T + 2 * M + 4000]);
  assert.equal(b.teamSpoke, false);
  assert.equal(b.lastOutAt, T + 2 * M);
  // an agent send long ago does not hide a later team message
  assert.equal(analyse(chat, [T - 3 * H]).teamSpoke, true);
  assert.equal(analyse([], []).teamSpoke, false);
});

test("confirmation template gets one clean value per line, never empty", () => {
  const f = rowFields(["Rahul Sharma", "9923459988", "Jaipur", "9 March", "Wedding", "Planning +\nDecoration"]);
  assert.deepEqual(confirmParams("Rahul Sharma", f), { first_name: "Rahul", full_name: "Rahul Sharma", event: "Wedding", event_date: "9 March", location: "Jaipur", service: "Planning + Decoration" });
  assert.deepEqual(confirmParams("", { date: "", location: "", occasion: "", requirement: "" }), { first_name: "there", full_name: "Not provided", event: "Not provided", event_date: "Not provided", location: "Not provided", service: "Not provided" });
});

test("test mode only lets your own test numbers and ManyChat ids through", () => {
  delete process.env.TEST_ONLY_NUMBERS; delete process.env.TEST_ONLY_MC_IDS;
  assert.equal(testMode(), false);
  assert.equal(testAllows({ waId: "919811111111" }), true);
  process.env.TEST_ONLY_NUMBERS = "+91 98765 43210, 9555879555";
  process.env.TEST_ONLY_MC_IDS = "12345";
  assert.equal(testMode(), true);
  assert.equal(testAllows({ waId: "919876543210" }), true);
  assert.equal(testAllows({ waId: "919555879555" }), true);
  assert.equal(testAllows({ waId: "919811111111" }), false);
  assert.equal(testAllows({ waId: null, mcId: "12345" }), true);
  assert.equal(testAllows({ waId: null, mcId: "999" }), false);
  delete process.env.TEST_ONLY_NUMBERS; delete process.env.TEST_ONLY_MC_IDS;
});

test("vendors are told apart from clients: a role word alone is not enough", () => {
  for (const v of ["I am a photographer, how do I work with you?", "We are a wedding decorator team", "Looking for work as a makeup artist",
    "I'm a DJ, can I collaborate with you", "please add me to your vendor list"]) assert.equal(vendorStrong(v), true, v);
  for (const c of ["We need a photographer and decorator for our wedding", "Looking for a wedding photographer in Jaipur",
    "Planning + Decoration", "Only Decoration", "we are planning a wedding in March"]) assert.equal(vendorStrong(c), false, c);
  assert.equal(decide("I am a photographer, how do I work with you?").intent, "vendor_signup");
  assert.equal(decide("Looking for a wedding photographer").action, "escalate");
});

test("existing-client phrases go to a person", () => {
  for (const t of ["I have already booked with you", "this is regarding my wedding with you", "I paid the advance last week", "who is my planner?"]) assert.ok(CLIENT.test(t), t);
  for (const t of ["Hi, planning a wedding in Jaipur", "Need a planner for December"]) assert.ok(!CLIENT.test(t), t);
});

// ---- lead audit classification
import { classifyLead } from "../lib/audit.mjs";
{
  const DAYMS = 24 * 3600_000, now = Date.now();
  const done = { waId: "919999999999", complete: true, missing: [] };
  const part = { waId: "919999999999", complete: false, missing: [{ label: "event date" }] };
  const T = (cond, msg) => { if (!cond) { console.error("FAIL audit:", msg); process.exitCode = 1; } };
  T(classifyLead({ waId: "", missing: [], question: null }, null, null).status === "No valid number", "no number");
  T(classifyLead(done, [], null).action === "SEND_SUMMARY", "never contacted complete");
  T(classifyLead(part, [], null).action === "SEND_FINISH", "never contacted partial");
  T(classifyLead(done, [{ from: "customer", text: "stop", t: now }], { teamSpoke: false, lastOutAt: 0, lastCustomerAt: now }).action === "SKIP", "opt-out");
  T(classifyLead(done, [{ from: "customer", text: "hi", t: now }], { teamSpoke: true, lastOutAt: now - DAYMS, lastCustomerAt: now }).action === "TEAM", "lead wrote last");
  T(classifyLead(done, [{ from: "us", text: "x", t: now - 5 * DAYMS }], { teamSpoke: true, lastOutAt: now - 5 * DAYMS, lastCustomerAt: 0 }, 0, now).action === "QUIET_FOLLOWUP", "quiet");
  T(classifyLead(done, [{ from: "us", text: "x", t: now - DAYMS }], { teamSpoke: true, lastOutAt: now - DAYMS, lastCustomerAt: 0 }, 0, now).action === "WAIT", "recent");
  T(classifyLead(done, [{ from: "us", text: "x", t: now - 9 * DAYMS }], { teamSpoke: true, lastOutAt: now - 9 * DAYMS, lastCustomerAt: 0 }, 3, now).action === "WAIT", "used up");
}

// ---- tailored first reply
import { advance as adv2, newState as ns2 } from "../lib/qualify.mjs";
{
  const r = adv2(ns2(), "Hi! I'm getting married next year, can we discuss pricing?", {}, "Manya Bhutani", "Congratulations Manya, welcome to Saffron Collective 🌼 Our planner will walk you through everything.");
  if (!r.reply.startsWith("Congratulations Manya") || !/wedding, a reception/i.test(r.reply) || r.kind !== "ask") { console.error("FAIL opener", r.reply); process.exitCode = 1; }
  const r2 = adv2(ns2(), "hello", {}, "Manya");
  if (!/Welcome to Saffron Collective/.test(r2.reply)) { console.error("FAIL default opener"); process.exitCode = 1; }
}

// ---- tailored reactions during the questions
import { advance as adv3, newState as ns3 } from "../lib/qualify.mjs";
{
  let q = adv3(ns3(), "hello", {}, "Manya").q;
  const r = adv3(q, "Wedding in December 2027", { occasion: "Wedding", date: "December 2027" }, "Manya", "", "A December wedding, how lovely!");
  if (!r.reply.startsWith("A December wedding, how lovely!\n\nWhich city")) { console.error("FAIL ack ask", r.reply); process.exitCode = 1; }
  const f = { date: "Dec 2027", location: "Udaipur", occasion: "Wedding", guests: "150", requirement: "Both" };
  const s = adv3({ ...q, stage: "asking", asked: "requirement", fields: { ...f, requirement: undefined } }, "Both", { requirement: "Both" }, "Manya", "", "Planning and decoration together, perfect.");
  if (!s.reply.startsWith("Planning and decoration together, perfect. Here is what we have noted")) { console.error("FAIL ack summary", s.reply); process.exitCode = 1; }
  const c = adv3({ ...q, stage: "confirm", fields: f }, "yes", {}, "Manya", "", "Wonderful.");
  if (!c.reply.startsWith("Thank you for confirming!\n\nTo help you better")) { console.error("FAIL ack confirm", c.reply); process.exitCode = 1; }
}

test("Instagram flow: number asked first, any country accepted, deferral handled without pushing", () => {
  assert.deepEqual(extractPhone("my number is +44 7911 123456"), { status: "ok", number: "447911123456" });
  assert.deepEqual(extractPhone("+61 412 345 678"), { status: "ok", number: "61412345678" });
  assert.deepEqual(extractPhone("0091 98765 43210"), { status: "ok", number: "919876543210" });
  assert.deepEqual(extractPhone("98765 43210"), { status: "ok", number: "919876543210" });
  assert.equal(extractPhone("4155550123").status, "ambiguous"); // US-style, no country code
  assert.equal(extractPhone("12 Feb 2027").status, "none");
  assert.equal(extractPhone("around 150 guests").status, "none");

  let r = advance(newState({}, "Instagram", "instagram"), "hi, need wedding planning", {}, "Riya Shah", "Hello Riya!");
  assert.equal(r.kind, "ask");
  assert.match(r.reply, /wedding, a reception/); // one easy question first (L58)
  assert.doesNotMatch(r.reply, /mobile number/);
  r = advance(r.q, "wedding", { occasion: "Wedding" }, "Riya"); // then the number
  assert.equal(r.q.asked, "number");
  assert.match(r.reply, /mobile number/);
  assert.match(r.reply, /country code/);
  // gives a number: moves on to the date
  const given = advance(r.q, "+447911123456", { number: "+447911123456" }, "Riya");
  assert.equal(given.q.fields.number, "+447911123456");
  assert.match(given.reply, /What date/);
  // incomplete number: asked once for the country code
  const amb = advance(r.q, "4155550123", { numberAmbiguous: true }, "Riya");
  assert.match(amb.reply, /country code/);
  assert.equal(amb.q.asked, "number");
  // first deferral: reassured once, then the next question; never stuck
  const d1 = advance(r.q, "I will share it later", {}, "Riya");
  assert.equal(d1.q.fields.number, "Pending");
  assert.match(d1.reply, /Happy to continue here/);
  assert.match(d1.reply, /What date/);
  // refusal is respected
  const no = advance(r.q, "I don't want to share my number", {}, "Riya");
  assert.equal(no.q.fields.number, "Not shared");
  assert.match(no.reply, /continue right here/);
  // a number shared later is still picked up
  const late = advance(d1.q, "ok its +61412345678", { number: "+61412345678" }, "Riya");
  assert.equal(late.q.fields.number, "+61412345678");
  // free text is never stored as a number, and a pending number is not shown in the summary
  let s = { q: d1.q };
  for (const [t, ex] of [["wedding", { occasion: "Wedding" }], ["Feb 2027", { date: "Feb 2027" }], ["Jaipur", { location: "Jaipur" }], ["150", { guests: "150" }], ["both", { requirement: "both" }]]) s = advance(s.q, t, ex, "Riya");
  assert.equal(s.kind, "summary");
  assert.doesNotMatch(s.reply, /Mobile: Pending/);
  assert.match(s.reply, /share your mobile number here/); // one last gentle ask
  assert.equal(advance({ ...s.q, stage: "confirm" }, "yes").q.stage, "call");
});

test("Instagram helpers: odd profile names are dropped, long replies split on paragraphs", () => {
  assert.equal(cleanName("Priya Sharma"), "Priya Sharma");
  assert.equal(cleanName("🌸✨"), "");
  assert.equal(cleanName("user12345"), "");
  const long = Array.from({ length: 8 }, (_, i) => `Paragraph ${i} ` + "x".repeat(200)).join("\n\n");
  const parts = chunk(long);
  assert.ok(parts.length > 1 && parts.every((p) => p.length <= 900));
  assert.equal(parts.join("\n\n"), long);
});

test("a shared reel or photo is a reference, not a stop; only a burst of files pauses the chat", () => {
  for (const t of ["https://www.instagram.com/reel/Cxyz123/", "[attachment]", "[image]", "https://pin.it/abc"]) assert.equal(isMediaOnly(t), true, t);
  for (const t of ["we want this decor https://www.instagram.com/reel/abc/", "hello", "wedding in feb"]) assert.equal(isMediaOnly(t), false, t);
  let r = recordMedia([], 1_000_000);
  assert.equal(r.burst, false);
  r = recordMedia(r.times, 1_000_000 + 60_000);
  assert.equal(r.burst, false);
  r = recordMedia(r.times, 1_000_000 + 120_000);
  assert.equal(r.burst, true); // third file in 10 minutes
  assert.equal(recordMedia([1_000_000], 1_000_000 + 20 * 60_000).burst, false); // old ones age out
});

test("questions a website page answers get the page link; the AI never writes a link", () => {
  const url = (t) => guidesFor(t).map((g) => g.url.replace("https://saffroncollective.in", ""));
  assert.deepEqual(url("how much does a wedding cost in Delhi?"), ["/delhi-ncr-wedding-cost-guide"]);
  assert.deepEqual(url("when should we start booking vendors?"), ["/wedding-planning-timeline-guide"]);
  assert.deepEqual(url("what does a wedding planner actually do"), ["/what-does-a-wedding-planner-do-guide"]);
  assert.deepEqual(url("what should I ask the venue before booking"), ["/wedding-venue-questions-guide"]);
  assert.deepEqual(url("why do planner fees vary so much"), ["/wedding-hospitality-cost-guide"]);
  assert.deepEqual(url("is destination wedding cheaper than home city"), ["/destination-vs-home-city-wedding-cost-guide"]);
  assert.deepEqual(url("what is included in your package?"), ["/wedding-services"]);
  assert.deepEqual(url("can you share your portfolio"), ["/portfolio"]);
  assert.deepEqual(url("do you do decor?"), ["/services/wedding-decoration"]);
  assert.deepEqual(url("we are a Jaipur wedding in February, 200 guests"), []);
  assert.deepEqual(url("hi I need your services"), []);
  assert.match(guideText(guidesFor("how does it work")), /explained in detail here:\n\nOur Planning Process\nhttps:\/\/saffroncollective\.in\/planning-process/);
  for (const g of GUIDES) assert.match(g.url, /^https:\/\/saffroncollective\.in\/[a-z0-9\/-]+$/);
  assert.match(priceAnswer("how much do you charge"), /saffroncollective\.in\/pricing/);
});

test("mainRow builds an 18-column row and the sheet module has no undefined helpers", async () => {
  const { mainRow } = await import("../lib/sheet.mjs");
  const r = mainRow({ name: "A", mobile: "+919876543210", location: "Jaipur", date: "12 Feb 2027", occasion: "Wedding", requirement: "Planning", source: "Instagram", notes: "n", lastMsg: "hi", mcId: "123", priority: "HOT" });
  assert.equal(r.length, 18);
  assert.deepEqual([r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[10], r[15], r[16], r[17]], ["A", "+919876543210", "Jaipur", "12 Feb 2027", "Wedding", "Planning", "Instagram", "n", "hi", "123", "HOT"]);
});

test("a lead who was already greeted is not welcomed a second time", () => {
  const q = { ...newState({}, "Instagram", "instagram"), greeted: true };
  const r = advance(q, "I am planning a wedding", {}, "Swati", "", "", "");
  assert.doesNotMatch(r.reply, /Hello|Welcome to Saffron/);
  assert.match(r.reply, /wedding, a reception/);
  const r2 = advance(newState({}, "Instagram", "instagram"), "I am planning a wedding", {}, "Swati", "", "", "");
  assert.match(r2.reply, /Hello Swati,/);
});

// ---- Founders' call booking ----
const NOW = Date.parse("2026-10-22T12:00:00Z"); // Thu 22 Oct, 5:30 pm IST
const IST = (iso) => Date.parse(`${iso}+05:30`);

test("call slots follow the schedule: hours, 4h notice, buffer, 6 a day", async () => {
  const { freeSlots, fmtIST, pickOffers } = await import("../lib/calendar.mjs");
  const free = freeSlots({ now: NOW });
  assert.equal(fmtIST(free[0]), "Fri, 23 Oct, 11:30 am"); // nothing left on Thursday (4h notice, hours end 7:30 pm)
  assert.ok(free.every((s) => { const d = new Date(s + 5.5 * 3600_000); const m = d.getUTCHours() * 60 + d.getUTCMinutes(); return m % 30 === 0 && m >= 660; }));
  // a busy event 11:30-12:00 blocks that slot and the 30-minute buffer after it
  const busy = [{ start: IST("2026-10-23T11:30:00"), end: IST("2026-10-23T12:00:00") }];
  assert.equal(fmtIST(freeSlots({ now: NOW, busy })[0]), "Fri, 23 Oct, 12:30 pm");
  // six consultations already on Friday: Friday is skipped (four no longer is, L110)
  assert.equal(fmtIST(freeSlots({ now: NOW, perDay: { "2026-10-23": 6 } })[0]), "Sat, 24 Oct, 11:00 am");
  assert.equal(fmtIST(freeSlots({ now: NOW, perDay: { "2026-10-23": 4 } })[0]), "Fri, 23 Oct, 11:30 am");
  // Sunday has an evening window
  assert.ok(free.some((s) => fmtIST(s) === "Sun, 25 Oct, 7:30 pm"));
  const offers = pickOffers(free);
  assert.equal(offers.length, 3);
  assert.equal(new Set(offers.map((s) => fmtIST(s).slice(0, 8))).size, 3); // three different days
});

test("choosing a time: number, ordinal, day or clock time; unknown times go to the team", async () => {
  const { chooseSlot } = await import("../lib/consult.mjs");
  const slots = [IST("2026-10-23T12:00:00"), IST("2026-10-24T16:30:00"), IST("2026-10-26T12:30:00")];
  assert.equal(chooseSlot("2", slots), 1);
  assert.equal(chooseSlot("option 3", slots), 2);
  assert.equal(chooseSlot("the first one please", slots), 0);
  assert.equal(chooseSlot("Saturday 4:30 pm", slots), 1);
  assert.equal(chooseSlot("monday", slots), 2);
  assert.equal(chooseSlot("12:30 pm", slots), 2);
  assert.equal(chooseSlot("2 pm", slots), "none"); // a time we did not offer, not option 2
  assert.equal(chooseSlot("none of these work", slots), "none");
  assert.equal(chooseSlot("Thursday 5pm", slots), "none");
  assert.equal(chooseSlot("hmm let me think", slots), null);
});

test("call booking chat: offer, choose, email, book, confirm", async () => {
  const { startConsult, consultTurn } = await import("../lib/consult.mjs");
  const slots = [IST("2026-10-23T12:00:00"), IST("2026-10-24T16:30:00"), IST("2026-10-26T12:30:00")];
  const booked = [];
  const deps = { offer: async () => slots, book: async (a) => { booked.push(a); return { ok: true, meetLink: "https://meet.google.com/abc", start: a.start }; } };
  const base = { ...newState({}, "Instagram", "instagram"), stage: "done", callPref: "meet", fields: { number: "+919876543210", occasion: "Wedding" } };
  const s = await startConsult(base, deps);
  assert.equal(s.q.stage, "slots");
  assert.match(s.reply, /1\. Fri, 23 Oct, 12:00 pm/);
  assert.match(s.reply, /3\. Mon, 26 Oct, 12:30 pm/);
  assert.doesNotMatch(s.reply, /for you/); // Indian number: no second time zone
  const c = await consultTurn(s.q, "2", deps); // their number is known: booked at once, the email is asked for once afterwards
  assert.equal(c.kind, "call-booked");
  assert.equal(c.q.stage, "done");
  assert.equal(booked.length, 1);
  assert.equal(booked[0].email, "");
  assert.equal(booked[0].start, slots[1]);
  assert.match(c.reply, /All set!.*Sat, 24 Oct, 4:30 pm IST/s);
  assert.match(c.reply, /If you would like a calendar invite as well, please share your email address here\./);
  const none = await consultTurn({ ...s.q, fields: { occasion: "Wedding" } }, "2", deps); // nothing to reach them on: email or number first
  assert.equal(none.q.stage, "email");
  assert.match(none.reply, /Sat, 24 Oct, 4:30 pm IST/);
  assert.match(none.reply, /email address or mobile number/);
  assert.match(none.reply, /\n\nNote: Please include the country code if it is outside India\.$/);
  const e = await consultTurn(none.q, "sure, it is riya.k@example.com", deps);
  assert.equal(e.kind, "call-booked");
  assert.equal(booked.length, 2);
  assert.equal(booked[1].email, "riya.k@example.com");
  assert.match(e.reply, /All set!.*Sat, 24 Oct, 4:30 pm IST/s);
  assert.match(e.reply, /riya\.k@example\.com/);
  assert.doesNotMatch(e.reply, /would like a calendar invite/); // the email is not asked for when it was just given
  assert.equal(e.q.stage, "done");
});

test("call booking chat: abroad shows their time; taken slot re-offers; errors and odd replies go to the team", async () => {
  const { startConsult, consultTurn } = await import("../lib/consult.mjs");
  const slots = [IST("2026-10-23T12:00:00"), IST("2026-10-24T16:30:00"), IST("2026-10-26T12:30:00")];
  const uk = { ...newState({}, "Instagram", "instagram"), stage: "done", callPref: "phone", fields: { number: "+447911123456" } };
  const ok1 = { offer: async () => slots, book: async () => ({ ok: true, meetLink: "x", start: 0 }) };
  const s = await startConsult(uk, ok1);
  assert.match(s.reply, /\(Fri \d{1,2}:\d\d [ap]m for you\)/);
  // someone took the slot meanwhile: told at once, and other times are offered
  const taken = { offer: async () => slots, book: async () => ({ ok: false, taken: true }) };
  const t = await consultTurn(s.q, "1", taken);
  assert.equal(t.q.stage, "slots");
  assert.match(t.reply, /just taken/);
  // calendar error: hand to the team
  const boom = { offer: async () => slots, book: async () => { throw new Error("unauthorized_client"); } };
  const f = await consultTurn(s.q, "1", boom);
  assert.equal(f.escalate, "call-booking-failed");
  // they hold a number but no email: booked at once, the email asked for once afterwards (never insisted on)
  const n1 = await consultTurn(s.q, "1", ok1);
  assert.equal(n1.kind, "call-booked");
  assert.match(n1.reply, /would like a calendar invite/);
  // a video call with nothing to reach them on: asked, asked again once, then a person sends the invite
  const meet = { ...uk, callPref: "meet", fields: {} };
  const m1 = await consultTurn((await startConsult(meet, ok1)).q, "1", ok1);
  assert.equal(m1.kind, "email-ask");
  const m2 = await consultTurn(m1.q, "hmm", ok1);
  assert.equal(m2.kind, "email-ask");
  assert.equal((await consultTurn(m2.q, "later", ok1)).escalate, "call-needs-invite");
  // refuses to share an email and has no number: booked anyway, link shown in the chat
  const r = await consultTurn(m1.q, "I don't want to share my email", ok1);
  assert.equal(r.kind, "call-booked");
  assert.match(r.reply, /Google Meet link/);
  // a phone-call lead with no number is asked for one
  const noNum = { ...uk, fields: {} };
  assert.match((await consultTurn((await startConsult(noNum, ok1)).q, "1", ok1)).reply, /number to call you on/);
});

test("a lead who wants another day is offered times from that day, not sent to the team", async () => {
  const { consultTurn } = await import("../lib/consult.mjs");
  const { freeSlots, pickFor, pickOffers, fmtIST, parseRequest, weekdayIn } = await import("../lib/calendar.mjs");
  assert.equal(weekdayIn("my wedding is in May"), undefined); // "wedding" is not Wednesday
  assert.equal(weekdayIn("how about Thursday"), 4);
  const r = parseRequest("28th Oct at 5pm", NOW);
  assert.equal(r.exactMs, IST("2026-10-28T17:00:00"));
  assert.equal(parseRequest("tomorrow evening", NOW).dayMs, IST("2026-10-23T00:00:00"));
  assert.equal(parseRequest("hmm not sure", NOW), null);

  const perDay = { "2026-10-27": 6 }; // Tuesday 27 Oct is full (six calls, L110)
  const deps = {
    now: () => NOW,
    offer: async (req) => (req ? pickFor(freeSlots({ now: NOW, perDay, from: req.dayMs }), req) : pickOffers(freeSlots({ now: NOW, perDay }))),
    book: async (a) => ({ ok: true, meetLink: "https://meet.google.com/x", start: a.start }),
  };
  const first = [IST("2026-10-23T12:00:00"), IST("2026-10-24T16:30:00"), IST("2026-10-26T12:30:00")];
  const q = { ...newState({}, "Instagram", "instagram"), stage: "slots", slots: first, callPref: "meet", fields: { number: "+919876543210" } };

  // an exact time that is free: confirmed straight away, then the email
  const ex = await consultTurn({ ...q, fields: {} }, "can we do Wednesday 6pm?", deps);
  assert.equal(ex.q.stage, "email");
  assert.equal(ex.q.chosen, IST("2026-10-28T18:00:00"));
  assert.match(ex.reply, /Wed, 28 Oct, 6:00 pm IST/);
  // a part of a day: three times that day, closest to the part of the day
  const ev = await consultTurn(q, "Wednesday evening would be better", deps);
  assert.equal(ev.kind, "slots-offered");
  assert.equal(ev.q.slots.length, 3);
  assert.ok(ev.q.slots.every((s) => fmtIST(s).startsWith("Wed, 28 Oct")));
  // choosing one of them continues as usual
  assert.equal((await consultTurn(ev.q, "2", deps)).q.stage, "done"); // their number is known: booked at once
  // a day that is full: says so and offers the next available days
  const full = await consultTurn(q, "next Tuesday please", deps);
  assert.match(full.reply, /do not have an opening on that day/);
  assert.ok(full.q.slots.every((s) => !fmtIST(s).startsWith("Tue, 27 Oct")));
  // no day named ("none of these work"): shows the next options, after those already offered
  const more = await consultTurn(q, "none of these work", deps);
  assert.equal(more.kind, "slots-offered");
  assert.match(more.reply, /few more options/);
  assert.ok(more.q.slots.every((s) => s > first.at(-1)));
  // nothing usable and nothing to continue from: asks for a day and time
  const ask = await consultTurn({ ...q, slots: [] }, "hmm none", deps);
  assert.equal(ask.kind, "slots-ask");
  assert.match(ask.reply, /Which day and time/);
  // only after several rounds does a person step in
  let cur = q;
  for (let i = 0; i < 3; i++) cur = (await consultTurn(cur, "none of these", deps)).q;
  assert.equal((await consultTurn(cur, "none of these", deps)).escalate, "call-time-request");
});

test("the opening answers what the lead asked for, and the number ask explains why", () => {
  const q = newState({}, "Instagram", "instagram");
  const r = advance(q, "Hi can you help with decor for my wedding?", {}, "Sanjay Jain");
  assert.equal(r.kind, "ask");
  assert.equal(r.reply,
    "Hello Sanjay,\n\nWelcome to Saffron Collective! 🌼\n\nWe would love to help you with the decor.\n\n" +
    "Is this for a wedding, a reception, or another occasion?");
});

test("serviceLine reads decor, planning, both, or nothing", () => {
  assert.equal(serviceLine("looking for wedding decoration in Jaipur"), "We would love to help you with the decor.");
  assert.equal(serviceLine("need a wedding planner"), "We would love to help you with the planning.");
  assert.equal(serviceLine("full planning and decor please"), "We would love to help you with the planning and decor.");
  assert.equal(serviceLine("Hi"), "");
  assert.equal(serviceLine("what are your charges?"), "");
});

test("a greeted lead who also says what they want gets the line without a second welcome", () => {
  const q = { ...newState({}, "Instagram", "instagram"), greeted: true };
  const r = advance(q, "can you help with decor?", {}, "S Jay");
  assert.ok(r.reply.startsWith("We would love to help you with the decor."));
  assert.ok(!/Welcome to Saffron/.test(r.reply));
});

test("a first message asking to talk is offered times straight away, with no questions and no price list", async () => {
  const { wantsCall, fastTrack, consultTurn } = await import("../lib/consult.mjs");
  assert.ok(wantsCall("Hi! I'm getting married next year and would love to explore wedding planning services. Can we connect to discuss the details and pricing?"));
  assert.ok(wantsCall("can you call me tomorrow"));
  assert.ok(!wantsCall("what are your charges for decor?"));
  assert.ok(!wantsCall("Hi can you help with decor for my wedding?"));
  const slots = [IST("2026-10-23T12:00:00"), IST("2026-10-24T16:30:00"), IST("2026-10-26T12:30:00")];
  const booked = [];
  const deps = { offer: async () => slots, book: async (a) => { booked.push(a); return { ok: true, meetLink: "https://meet.google.com/abc", start: a.start }; } };
  const q0 = newState({}, "Instagram", "instagram");
  const ft = await fastTrack(q0, { name: "Manya Bhutani", svc: serviceLine("wedding planning services"), deps });
  assert.equal(ft.q.stage, "slots");
  assert.ok(ft.reply.startsWith("Hello Manya,\n\nWelcome to Saffron Collective! 🌼\n\nWe would love to help you with the planning.\n\nHere are a few available slots."));
  assert.match(ft.reply, /1\. Fri, 23 Oct, 12:00 pm/);
  assert.doesNotMatch(ft.reply, /₹|flat fee|quick questions|mobile number/);
  // they pick a time; we ask for the email AND the mobile number we never asked for
  const c = await consultTurn(ft.q, "2", deps);
  assert.match(c.reply, /email address or mobile number/);
  const e = await consultTurn(c.q, "riya@example.com and 9876543210", deps);
  assert.equal(e.kind, "call-booked");
  assert.equal(booked[0].phone, "+919876543210");
  // nothing to offer: the caller falls back to the normal questions
  assert.equal(await fastTrack(q0, { name: "A", deps: { offer: async () => [] } }), null);
  // already greeted: no second welcome
  const g = await fastTrack({ ...q0, greeted: true }, { name: "A", svc: "", deps });
  assert.ok(g.reply.startsWith("Here are a few available slots."));
});

test("after the chat is finished, what they share is saved and Claude answers in context", async () => {
  const q = { ...newState({ occasion: "Wedding" }, "Instagram", "instagram"), stage: "done", callPref: "meet",
    callBooked: { start: 1, email: "a@b.co", label: "Mon, 26 Oct, 3:30 pm IST" }, notes: "Call booked: Mon, 26 Oct, 3:30 pm IST (Meet)" };
  const ctx = doneContext(q);
  assert.match(ctx, /booked for Mon, 26 Oct, 3:30 pm IST/);
  assert.match(ctx, /Occasion: Wedding/);
  const n = applyAfter(q, "my number is 9555879555", { number: "+919555879555" });
  assert.equal(n.fields.number, "+919555879555");
  const wa = applyAfter({ ...q, channel: "whatsapp", fields: { number: "+911111111111" } }, "call this number", { number: "+919555879555" });
  assert.equal(wa.fields.number, "+911111111111"); // WhatsApp keeps the number they wrote from
  assert.match(wa.notes, /Another number: \+919555879555/);
  const d = applyAfter(q, "we moved it to March, Udaipur", { fields: { date: "March", location: "Udaipur" } });
  assert.equal(d.fields.date, "March");
  assert.match(d.notes, /Event date updated: March/);

  const { draftAfter } = await import("../lib/claude.mjs");
  const realFetch = globalThis.fetch, key = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "test";
  const say = (obj) => { globalThis.fetch = async () => ({ ok: true, json: async () => ({ content: [{ text: JSON.stringify(obj) }] }) }); };
  try {
    say({ handover: "none", reply: "Thank you for sharing your number. We have updated it in our records and will use it to reach you if needed. 🌼", fields: {}, news: false });
    const ok = await draftAfter({ text: "9555879555", name: "S", context: ctx, shared: { number: "+919555879555" } });
    assert.equal(ok.handover, "none"); assert.match(ok.reply, /updated it in our records/);
    say({ handover: "none", reply: "Our fee starts at ₹3.5 lakh.", fields: {}, news: false });
    assert.equal(await draftAfter({ text: "fees?", context: ctx }), null); // money is never written by Claude
    say({ handover: "change", reply: "", fields: {}, news: false });
    assert.equal((await draftAfter({ text: "can we move the call?", context: ctx })).handover, "change");
    say({ handover: "none", reply: "Lovely, we have added this for our Founders. 🌼", fields: { date: "March", location: "Udaipur", guests: null }, news: false });
    const up = await draftAfter({ text: "we moved it to March in Udaipur", context: ctx });
    assert.deepEqual(up.fields, { date: "March", location: "Udaipur" }); assert.equal(up.news, true);
    globalThis.fetch = async () => ({ ok: false });
    assert.equal(await draftAfter({ text: "hi", context: ctx }), null); // cannot do it safely: the caller hands over
  } finally { globalThis.fetch = realFetch; if (key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = key; }
});

test("the improvement loop: taught answers are matched by Claude but written only by you", async () => {
  const { answerFromPlaybook, normalize, recordQuestion, logExchange } = await import("../lib/playbook.mjs");
  assert.equal(normalize("Do you do   DESTINATION weddings?!"), "do you do destination weddings");
  const pairs = [{ q: "Do you plan destination weddings abroad?", a: "Yes, we plan destination weddings in India and abroad. 🌼" }, { q: "Do you provide photographers?", a: "We work with trusted photographers and can recommend a few." }];
  const realFetch = globalThis.fetch, key = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "test";
  const say = (obj) => { globalThis.fetch = async () => ({ ok: true, json: async () => ({ content: [{ text: JSON.stringify(obj) }] }) }); };
  try {
    say({ match: 0 });
    assert.equal(await answerFromPlaybook("can you do a wedding in Bali?", pairs), pairs[0].a); // your words, word for word
    say({ match: null });
    assert.equal(await answerFromPlaybook("what is the weather in Udaipur?", pairs), null);
    say({ match: 7 });
    assert.equal(await answerFromPlaybook("anything", pairs), null); // out of range: ignored
    assert.equal(await answerFromPlaybook("anything", []), null); // nothing taught yet
    globalThis.fetch = async () => ({ ok: false });
    assert.equal(await answerFromPlaybook("anything", pairs), null);
    // not live: the sheet is never touched and nothing throws
    await recordQuestion({ channel: "Instagram", text: "do you do mehendi artists?" });
    await logExchange({ channel: "Instagram", contact: "@x", lead: "hi", agent: "hello" });
  } finally { globalThis.fetch = realFetch; if (key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = key; }
});

test("one line that answers several questions is read in full, and nothing already said is asked again", async () => {
  const { localFields } = await import("../lib/claude.mjs");
  const { newState, advance } = await import("../lib/qualify.mjs");
  assert.deepEqual(localFields("Wedding in november next year", "occasion"), { date: "november next year", occasion: "Wedding" });
  assert.deepEqual(localFields("Wedding\nIn november next year", "occasion"), { date: "november next year", occasion: "Wedding" });
  assert.deepEqual(localFields("may i know the price", "date"), {});
  assert.equal(localFields("12-13 Feb 2027, 200 guests", "date").date, "12-13 Feb 2027");
  assert.equal(localFields("around 150", "guests").guests, "150");
  // Claude's reading unavailable: the plain-code reading still stops the date being asked again
  const q = { ...newState({ number: "Not shared" }, "Instagram", "instagram"), stage: "asking", asked: "occasion", greeted: true };
  const r = advance(q, "Wedding in november next year", localFields("Wedding in november next year", "occasion"));
  assert.equal(r.q.fields.occasion, "Wedding"); assert.match(r.q.fields.date, /^November 20\d\d$/);
  assert.match(r.reply, /city or destination/); assert.doesNotMatch(r.reply, /What date/);
  // a date given where the occasion was asked is not stored as the occasion
  const r2 = advance(q, "In March", { date: "March" });
  assert.match(r2.q.fields.date, /^March 20\d\d$/); assert.equal(r2.q.fields.occasion, undefined);
  assert.match(r2.reply, /wedding, a reception/);
});

test("the lead's message can be read from ManyChat when the request carries only the subscriber id", async () => {
  const { getInstagramLastText } = await import("../lib/manychat.mjs");
  const realFetch = globalThis.fetch, dry = process.env.DRY_RUN, tok = process.env.MANYCHAT_API_TOKEN;
  try {
    process.env.DRY_RUN = "true";
    assert.equal(await getInstagramLastText("123"), ""); // not live: nothing is called
    process.env.DRY_RUN = "false"; process.env.MANYCHAT_API_TOKEN = "t";
    let url = "";
    globalThis.fetch = async (u) => { url = u; return { ok: true, json: async () => ({ status: "success", data: { last_input_text: "Wedding\nIn november next year " } }) }; };
    assert.equal(await getInstagramLastText("123"), "Wedding\nIn november next year");
    assert.match(url, /subscriber\/getInfo\?subscriber_id=123/);
    globalThis.fetch = async () => ({ ok: false, status: 400, json: async () => ({}) });
    assert.equal(await getInstagramLastText("123"), "");
    globalThis.fetch = async () => { throw new Error("down"); };
    assert.equal(await getInstagramLastText("123"), "");
  } finally {
    globalThis.fetch = realFetch;
    if (dry === undefined) delete process.env.DRY_RUN; else process.env.DRY_RUN = dry;
    if (tok === undefined) delete process.env.MANYCHAT_API_TOKEN; else process.env.MANYCHAT_API_TOKEN = tok;
  }
});

test("the WhatsApp call confirmation: details, call time, and one page to read picked from what they need", async () => {
  const { callBookedParams, serviceWords } = await import("../lib/leadfields.mjs");
  const { readingFor } = await import("../lib/guides.mjs");
  assert.equal(serviceWords("Both"), "Planning and Decoration");
  assert.equal(serviceWords("Only Decoration"), "Decoration");
  assert.equal(serviceWords("Planning"), "Planning");
  assert.equal(serviceWords("Pending"), "");
  assert.match(readingFor({ requirement: "Both" }).url, /\/planning-process$/);
  assert.match(readingFor({ requirement: "Planning" }).url, /\/planning-process$/);
  assert.match(readingFor({ requirement: "Only Decoration" }).url, /\/services\/wedding-decoration$/);
  assert.match(readingFor({}).url, /\/planning-process$/);
  const p = callBookedParams("Priya Shah", { occasion: "Wedding", date: "November next year", location: "Chandigarh or Jaipur", guests: "150-200", requirement: "Both" }, "Mon, 26 Oct, 4:30 pm IST", readingFor({ requirement: "Both" }));
  assert.equal(p.first_name, "Priya"); assert.equal(p.service, "Planning and Decoration"); assert.equal(p.call_time, "Mon, 26 Oct, 4:30 pm IST");
  for (const v of Object.values(p)) assert.doesNotMatch(v, /\n/); // template variables cannot hold line breaks
  assert.equal(callBookedParams("", {}, "x", null).guests, "Not provided"); // blanks never reach the template empty
});

test("the booking confirmation says Founders once", async () => {
  const { consultTurn } = await import("../lib/consult.mjs");
  const slot = Date.UTC(2026, 9, 26, 11, 0);
  const deps = { offer: async () => [slot], book: async () => ({ ok: true, meetLink: "" }), now: () => slot - 86400000 };
  const q = { stage: "email", chosen: slot, callPref: "phone", fields: { number: "+919899287314" }, tries: 0 };
  const r = await consultTurn(q, "me@example.com", deps);
  assert.equal(r.kind, "call-booked");
  assert.equal((r.reply.match(/Founders/g) || []).length, 1);
  assert.match(r.reply, /They will call you on \+919899287314/);
});

test("follow-ups: whoever asked last (agent or your team), once in the chat; agent chats also get one template the next day", async () => {
  const { nudgeKind } = await import("../lib/nudge.mjs");
  const { nudgeAsk } = await import("../lib/qualify.mjs");
  const { draftNudge, draftFollowUp } = await import("../lib/claude.mjs");
  const H = 3600_000, now = Date.parse("2026-10-24T05:30:00Z"); // 11:00 IST
  const base = { q: { stage: "asking", asked: "location", fields: {} }, lastIn: now - 5 * H, lastOut: now - 5 * H + 1000 };
  assert.equal(nudgeKind(base, now, 11), "SESSION");
  assert.equal(nudgeKind({ ...base, lastOut: now - 1 * H, lastIn: now - 1 * H - 1000 }, now, 11), null); // too soon after our question
  assert.equal(nudgeKind(base, now, 7), null); // outside sending hours
  assert.equal(nudgeKind(base, now, 21), null);
  assert.equal(nudgeKind({ ...base, lastIn: now - 6 * H, lastOut: now - 7 * H }, now, 11), null); // the lead spoke last
  for (const flag of [{ dnc: true }, { hold: true }, { skip: true }, { kind: "vendor" }]) assert.equal(nudgeKind({ ...base, ...flag }, now, 11), null);
  assert.equal(nudgeKind({ ...base, esc: true }, now, 11), null); // waiting for your team to answer them
  assert.equal(nudgeKind({ ...base, q: { stage: "done" } }, now, 11), null); // booked or finished, no team chat
  assert.equal(nudgeKind({ ...base, q: { stage: "paused" } }, now, 11), null);
  assert.equal(nudgeKind({ ...base, q: undefined }, now, 11), null);
  assert.equal(nudgeKind({ ...base, lastIn: now - 25 * H, lastOut: now - 25 * H + 1 }, now, 11), null); // the 24h window is closed: no free-form message
  assert.equal(nudgeKind({ ...base, lastIn: Date.parse("2026-10-22T10:00:00Z"), lastOut: Date.parse("2026-10-22T10:00:01Z") }, Date.parse("2026-10-22T14:00:00Z"), 11), null); // from before this existed
  // chats your team has been in: they are followed up too, a little later, once; the quiet follow-ups carry on after that
  const team = { humanSpoke: true, lastIn: now - 8 * H, lastOut: now - 7 * H };
  assert.equal(nudgeKind(team, now, 11), "SESSION");
  assert.equal(nudgeKind({ ...team, lastOut: now - 4 * H }, now, 11), null); // team chats wait 6 hours
  assert.equal(nudgeKind({ ...team, esc: true }, now, 11), "SESSION"); // the team has answered since they were handed over
  assert.equal(nudgeKind({ ...team, nudges: 1, nudgedAt: now - 20 * H, lastIn: now - 26 * H }, now, 11), null); // no template for team chats
  // the second nudge in agent chats: a template, the day after, once
  const sent = { ...base, nudges: 1, nudgedAt: now - 20 * H, lastIn: now - 26 * H, lastOut: now - 20 * H };
  assert.equal(nudgeKind(sent, now, 11), "TEMPLATE");
  assert.equal(nudgeKind({ ...sent, nudgedAt: now - 5 * H }, now, 11), null);
  assert.equal(nudgeKind({ ...sent, lastIn: now - 6 * 24 * H }, now, 11), null); // too old
  assert.equal(nudgeKind({ ...sent, nudges: 2 }, now, 11), null); // then it stops
  assert.equal(nudgeKind({ ...sent, lastIn: now - 10 * H }, now, 11), null); // window still open: no template yet
  assert.match(nudgeAsk({ stage: "asking", asked: "location" }), /city or destination/);
  assert.match(nudgeAsk({ stage: "confirm" }), /yes/);
  assert.equal(nudgeAsk({ stage: "done" }), "");
  const realFetch = globalThis.fetch, key = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "test";
  const say = (obj) => { globalThis.fetch = async () => ({ ok: true, json: async () => ({ content: [{ text: typeof obj === "string" ? obj : JSON.stringify(obj) }] }) }); };
  const chat = [{ from: "us", text: "Could you share the guest count and the preferred venue?" }];
  try {
    // written from the real chat; Claude decides whether we are waiting on them
    say({ waiting: true, reply: "Whenever you are ready, we would love to hear your rough guest count and venue thoughts. 🌼" });
    assert.deepEqual(await draftFollowUp({ name: "Priya", history: chat }), { send: true, reply: "Whenever you are ready, we would love to hear your rough guest count and venue thoughts. 🌼" });
    say({ waiting: false, reply: "" });
    assert.deepEqual(await draftFollowUp({ name: "Priya", history: chat }), { send: false });
    for (const bad of ["Are you free tomorrow? Or today?", "We can offer a discount if you reply today", "Our package is ₹5 lakh", "See https://example.com", "Line one\nLine two", "x".repeat(400)]) {
      say({ waiting: true, reply: bad }); assert.equal(await draftFollowUp({ name: "x", history: chat }), null);
    }
    say("not json"); assert.equal(await draftFollowUp({ name: "x", history: chat }), null);
    assert.equal(await draftFollowUp({ name: "x", history: [] }), null); // nothing to read
    globalThis.fetch = async () => ({ ok: false }); assert.equal(await draftFollowUp({ name: "x", history: chat }), null);
    // the plain fallback line for agent chats
    say("Your November wedding in Jaipur sounds lovely, we would love to continue whenever you are ready. 🌼");
    assert.match(await draftNudge({ name: "Priya", fields: { date: "November" } }), /Jaipur/);
    say("Are you still interested?"); assert.equal(await draftNudge({ name: "x" }), null);
  } finally { globalThis.fetch = realFetch; if (key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = key; }
});

test("summaries are tidy: service wording, a year on the date, one gentle question for a vague date", async () => {
  const { normalizeRequirement, normalizeDate, isVagueDate, showService, newState, advance } = await import("../lib/qualify.mjs");
  assert.equal(normalizeRequirement("Both"), "Planning + Decoration");
  assert.equal(normalizeRequirement("only decor"), "Only Decoration");
  assert.equal(normalizeRequirement("planning"), "Planning");
  assert.equal(normalizeRequirement("still deciding"), "still deciding");
  assert.equal(showService("Planning + Decoration"), "Planning and Decoration");
  const oct22 = Date.parse("2026-10-22T08:00:00Z");
  assert.equal(normalizeDate("november next year", oct22), "November 2027");
  assert.equal(normalizeDate("12-13 feb", oct22), "12-13 feb 2027".replace("feb", "feb"));
  assert.equal(normalizeDate("December", oct22), "December 2026");
  assert.equal(normalizeDate("March", oct22), "March 2027");
  assert.equal(normalizeDate("12 Feb 2027", oct22), "12 Feb 2027");
  assert.equal(isVagueDate("next year"), true);
  assert.equal(isVagueDate("winter"), true);
  assert.equal(isVagueDate("November next year"), false);
  assert.equal(isVagueDate("not sure yet"), false);
  assert.equal(isVagueDate("12 Feb 2027"), false);
  // vague date: asked once more, then accepted
  const q = { ...newState({ number: "Not shared" }, "Instagram", "instagram"), stage: "asking", asked: "date", greeted: true, fields: { occasion: "Wedding" } };
  const a = advance(q, "next year", { date: "next year" });
  assert.equal(a.q.asked, "date"); assert.match(a.reply, /approximate month/);
  const b = advance(a.q, "winter", { date: "winter" });
  assert.equal(b.q.fields.date, "Winter");
  assert.doesNotMatch(b.reply, /approximate month/);
});

test("slot stage: 'is it IST?' is answered, 'any other day' shows more, a named day is really searched", async () => {
  const { startConsult, consultTurn } = await import("../lib/consult.mjs");
  const base = Date.parse("2026-10-22T05:00:00Z");
  const day = (n, h) => Date.parse(`2026-10-${n}T00:00:00+05:30`) + h * 3600_000;
  const asked = [];
  const deps = { now: () => base, offer: async (req) => { asked.push(req); return req?.dayMs ? [day(28, 11.5), day(28, 16), day(28, 18)] : [day(23, 12), day(24, 12), day(25, 12)]; }, book: async () => ({ ok: true, meetLink: "x" }) };
  const s = await startConsult({ stage: "asking", fields: {}, callPref: "meet" }, deps);
  const tzr = await consultTurn(s.q, "Is it IST?", deps);
  assert.equal(tzr.kind, "slots-info"); assert.match(tzr.reply, /Indian Standard Time/); assert.equal(tzr.q.stage, "slots"); assert.equal(tzr.escalate, undefined);
  const w = await consultTurn(s.q, "anything on Wednesday?", deps);
  assert.equal(w.kind, "slots-offered"); assert.ok(asked.some((r) => r?.dayMs), "the requested day is passed to the calendar");
  assert.doesNotMatch(w.reply, /fully booked/);
  const o = await consultTurn(s.q, "any other day?", deps);
  assert.equal(o.kind, "slots-offered"); assert.match(o.reply, /few more options/);
});

test("Hindi / Hinglish leads get the fixed questions in their language, and it sticks", async () => {
  const { detectLang } = await import("../lib/lang.mjs");
  const { newState, advance, nudgeAsk } = await import("../lib/qualify.mjs");
  assert.equal(detectLang("Hume shaadi ki planning chahiye"), "hi");
  assert.equal(detectLang("मुझे डेकोर चाहिए"), "hi");
  assert.equal(detectLang("Hi, we are planning a wedding in Udaipur"), "en");
  assert.equal(detectLang("Delhi", "hi"), "hi");               // a short answer never flips it back
  assert.equal(detectLang("Yes we would like to plan the wedding in Goa", "hi"), "en"); // a whole English sentence does
  const q = newState({}, "WhatsApp", "whatsapp");
  const a = advance(q, "Mujhe shaadi ki planning chahiye, aap batao kya karna hoga", { requirement: "Planning" }, "Riya");
  assert.equal(a.q.lang, "hi");
  assert.match(a.reply, /Namaste Riya/);
  assert.match(a.reply, /sawaal/);
  assert.match(a.reply, /shaadi ke liye hai, reception/);
  const b = advance(a.q, "Shaadi", { occasion: "Wedding" }, "Riya");
  assert.equal(b.q.lang, "hi");
  assert.match(b.reply, /Aap apna event kis date/);
  assert.match(nudgeAsk(b.q), /Aap apna event kis date/);
  // the summary is in Hinglish too
  const f = { ...b.q, stage: "asking", asked: "requirement", fields: { occasion: "Wedding", date: "March 2027", location: "Udaipur", guests: "200" } };
  const c = advance(f, "dono", { requirement: "Both" }, "Riya");
  assert.equal(c.kind, "summary");
  assert.match(c.reply, /Humne yeh details note ki hain/);
  assert.match(c.reply, /Aapko chahiye: Planning aur Decoration/);
  // English leads are untouched
  const e = advance(newState({}, "WhatsApp", "whatsapp"), "Hello, planning a wedding", {}, "Riya");
  assert.equal(e.q.lang, "en"); assert.match(e.reply, /Welcome to Saffron Collective/);
});

test("Hindi call times and booking confirmation", async () => {
  const { startConsult, consultTurn } = await import("../lib/consult.mjs");
  const base = Date.parse("2026-10-22T05:00:00Z");
  const day = (n, h) => Date.parse(`2026-10-${n}T00:00:00+05:30`) + h * 3600_000;
  const deps = { now: () => base, offer: async () => [day(23, 12), day(24, 12), day(25, 12)], book: async () => ({ ok: true, meetLink: "https://meet.google.com/x" }) };
  const s = await startConsult({ stage: "asking", fields: { number: "+919876543210" }, callPref: "meet", lang: "hi" }, deps);
  assert.match(s.reply, /Bahut badhiya/); assert.match(s.reply, /Jo time suit kare/);
  const tz = await consultTurn(s.q, "kya ye IST hai?", deps);
  assert.equal(tz.kind, "slots-info"); assert.match(tz.reply, /Indian Standard Time/);
  const c = await consultTurn({ ...s.q, fields: {} }, "2", deps); // nothing to reach them on yet: the email is asked first
  assert.match(c.reply, /email address/); assert.match(c.reply, /Bahut badhiya/);
  const b = await consultTurn(c.q, "riya@example.com", deps);
  assert.equal(b.kind, "call-booked"); assert.match(b.reply, /Sab set hai/); assert.match(b.reply, /calendar invite/);
  const n = await consultTurn(s.q, "2", deps); // their number is known: booked at once, the email asked for afterwards
  assert.equal(n.kind, "call-booked"); assert.match(n.reply, /Sab set hai/); assert.match(n.reply, /calendar invite chahte hain/);
});

test("hot-lead flag", async () => {
  const { leadPriority, monthsAway } = await import("../lib/priority.mjs");
  const now = Date.parse("2026-10-22T08:00:00Z");
  assert.equal(monthsAway("November next year", now), 13);
  assert.equal(monthsAway("March 2027", now), 5);
  assert.equal(monthsAway("sometime", now), null);
  const full = { occasion: "Wedding", date: "March 2027", location: "Udaipur", guests: "200", requirement: "Planning + Decoration" };
  // L165: before a call is booked a lead is at most WARM; HOT / WARM / COLD come from the budget of a booked lead alone.
  assert.equal(leadPriority({ fields: full }, now), "WARM");
  assert.equal(leadPriority({ fields: { ...full, guests: "350" } }, now), "WARM");
  assert.equal(leadPriority({ fields: { occasion: "Wedding" } }, now), "");
  assert.equal(leadPriority({ fields: { occasion: "Wedding", location: "Goa", date: "Dec 2026" } }, now), "WARM");
  assert.equal(leadPriority({ stage: "slots", fields: {} }, now), "WARM");
  assert.equal(leadPriority({ fields: full, callBooked: { start: 1 } }, now), "BOOKED");
  assert.equal(leadPriority({ fields: full, callBooked: { start: 1 }, budget: { lakhs: 80, heat: "HOT" } }, now), "HOT (₹80L)");
});

test("call reminders: the day before in the morning, and about an hour before", async () => {
  const { dueReminders, reminderParams, callRecord } = await import("../lib/calls.mjs");
  const IST = (s) => Date.parse(`${s}+05:30`);
  const call = (over = {}) => ({ id: "c1", waId: "919876543210", name: "Riya Kapoor", label: "Fri, 23 Oct, 4:30 pm IST", join: "Google Meet link: https://meet.google.com/abc", start: IST("2026-10-23T16:30:00"), bookedAt: IST("2026-10-20T12:00:00"), sent: {}, ...over });
  assert.deepEqual(dueReminders([call()], IST("2026-10-22T10:30:00")).map((d) => d.kind), ["day"]);   // day before, 10:30
  assert.deepEqual(dueReminders([call()], IST("2026-10-22T08:00:00")), []);                           // too early
  assert.deepEqual(dueReminders([call()], IST("2026-10-22T14:00:00")), []);                           // window missed: no late "tomorrow" reminder
  assert.deepEqual(dueReminders([call({ sent: { day: 1 } })], IST("2026-10-22T10:30:00")), []);      // already sent
  assert.deepEqual(dueReminders([call()], IST("2026-10-23T15:30:00")).map((d) => d.kind), ["hour"]); // an hour before
  assert.deepEqual(dueReminders([call()], IST("2026-10-23T14:00:00")), []);                           // too early for the hour reminder
  assert.deepEqual(dueReminders([call()], IST("2026-10-23T17:00:00")), []);                           // already started
  assert.deepEqual(dueReminders([call({ waId: "" })], IST("2026-10-23T15:30:00")), []);               // nobody to remind
  assert.deepEqual(dueReminders([call({ bookedAt: IST("2026-10-22T09:00:00") })], IST("2026-10-22T10:30:00")), []); // booked an hour ago: no reminder straight after booking
  assert.deepEqual(reminderParams(call()), { first_name: "Riya", call_time: "Fri, 23 Oct, 4:30 pm IST", join_info: "Google Meet link: https://meet.google.com/abc" });
  const r = callRecord({ id: "e1", start: 1, label: "x", name: "Riya", number: "+91 98765 43210", pref: "phone", meetLink: "https://meet.google.com/abc" });
  assert.equal(r.waId, "919876543210"); assert.match(r.join, /call you on this number/);
  assert.equal(callRecord({ id: "e2", start: 1, label: "x", number: "Not shared" }).waId, "");
});

test("a lead with a booked call can move it, keep it, or ask to cancel", async () => {
  const { consultTurn, startReschedule, wantsReschedule, wantsCancel } = await import("../lib/consult.mjs");
  assert.equal(wantsReschedule("Can we reschedule the call?"), true);
  assert.equal(wantsReschedule("Sorry, I can't make it at that time"), true);
  assert.equal(wantsReschedule("Thank you, see you then"), false);
  assert.equal(wantsCancel("Please cancel the call"), true);
  const base = Date.parse("2026-10-22T05:00:00Z");
  const day = (n, h) => Date.parse(`2026-10-${n}T00:00:00+05:30`) + h * 3600_000;
  const moves = [];
  const deps = { now: () => base, offer: async () => [day(26, 12), day(27, 12), day(28, 12)], move: async (a) => { moves.push(a); return { ok: true, start: a.start }; }, book: async () => { throw new Error("must not create a second event"); } };
  const booked = { stage: "done", fields: { number: "+919876543210" }, callPref: "meet", callBooked: { start: day(23, 16.5), label: "Fri, 23 Oct, 4:30 pm IST", eventId: "ev1", meetLink: "m" }, notes: "" };
  assert.equal(await startReschedule({ ...booked, callBooked: { ...booked.callBooked, eventId: "" } }, "reschedule", deps), null); // an older booking has no event id: a person handles it
  const rs = await startReschedule(booked, "can we reschedule?", deps);
  assert.equal(rs.kind, "reschedule-offered"); assert.equal(rs.q.stage, "slots"); assert.match(rs.reply, /other times for your call/);
  const mv = await consultTurn(rs.q, "2", deps);
  assert.equal(mv.kind, "call-moved"); assert.equal(moves[0].eventId, "ev1"); assert.equal(moves[0].start, day(27, 12));
  assert.match(mv.reply, /moved to Tue, 27 Oct, 12:00 pm IST/);
  assert.equal(mv.q.stage, "done"); assert.equal(mv.q.callBooked.eventId, "ev1"); assert.equal(mv.q.callBooked.start, day(27, 12)); assert.equal(mv.q.reschedule, undefined);
  assert.match(mv.q.notes, /Call moved to/);
  // changed their mind: the booking stays
  const keep = await consultTurn(rs.q, "no, keep it as it is", deps);
  assert.equal(keep.kind, "reschedule-dropped"); assert.match(keep.reply, /stays as planned for Fri, 23 Oct/); assert.equal(keep.q.callBooked.eventId, "ev1");
  // the new time was just taken: other times are offered, nothing is moved
  const taken = await consultTurn(rs.q, "1", { ...deps, move: async () => ({ ok: false, taken: true }) });
  assert.equal(taken.kind, "slots-offered"); assert.match(taken.reply, /just taken/);
  // the calendar fails: a person finishes it
  const boom = await consultTurn(rs.q, "1", { ...deps, move: async () => { throw new Error("calendar down"); } });
  assert.equal(boom.escalate, "call-time-request");
});

test("team alert says who, why and what they wrote, on one line each", async () => {
  const { alertParams, describe, isUrgent } = await import("../lib/needsteam.mjs");
  const p = alertParams({ name: "Riya", channel: "Instagram", why: "Asked a question during the questions", lastMsg: "Do you do\nUdaipur  weddings?", sheetLink: "https://docs.google.com/spreadsheets/d/x" });
  assert.deepEqual(p, { lead: "Riya (Instagram)", reason: "Asked a question during the questions", message: "Do you do Udaipur weddings?", sheet_link: "https://docs.google.com/spreadsheets/d/x" });
  assert.equal(alertParams({ channel: "WhatsApp", waId: "919876543210" }).lead, "+919876543210 (WhatsApp)");
  assert.equal(alertParams({}).message, "-");
  assert.equal(isUrgent("agent-error"), true); assert.equal(isUrgent("call-cancel-request"), true); assert.equal(isUrgent("reminder-failed"), false);
  assert.ok(describe("agent-error")[0].length > 10);
});

test("replay: every scripted chat in test/scenarios behaves as written", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const { replay, check } = await import("../lib/replay.mjs");
  const dir = new URL("./scenarios/", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
  assert.ok(files.length >= 4);
  for (const f of files) {
    const sc = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
    const problems = check(sc, await replay(sc));
    assert.deepEqual(problems, [], `${f}: ${problems.join("\n")}`);
  }
});

test("weekly review: numbers, unhappy chats, and only approved suggestions are used", async () => {
  const { sumMetrics, weeklyNumbers, weeklyParams, unhappyChats, parseStamp, weekLabel } = await import("../lib/weekly.mjs");
  const { usableAnswers } = await import("../lib/playbook.mjs");
  const now = Date.parse("2026-10-26T04:00:00Z");
  const t = sumMetrics([{ new_leads: 3, calls_booked: 1, escalations: 2 }, { new_leads: 2, ig_escalations: 1, calls_booked: 1, ig_leads_completed: 2 }]);
  const w = weeklyNumbers(t, { waiting: 2, suggested: 3 });
  assert.deepEqual([w.leads, w.booked, w.handed, w.completed], [5, 2, 3, 2]);
  const p = weeklyParams("19 Oct to 25 Oct", w, "https://x");
  assert.equal(p.to_approve, "5"); assert.ok(Object.values(p).every((v) => v && !/\n/.test(v)));
  assert.equal(weekLabel(now), "19 Oct to 25 Oct");
  assert.ok(Math.abs(parseStamp("22 Oct, 14:03", now) - Date.parse("2026-10-22T14:03:00+05:30")) < 1000);
  const rows = [
    ["22 Oct, 14:03", "Instagram", "@a", "I already told you the date", "What date?"],
    ["22 Oct, 14:05", "Instagram", "@b", "Wedding in Goa", "Thanks"],
    ["01 Jun, 10:00", "Instagram", "@c", "I just said that", "..."],
    ["23 Oct, 09:00", "WhatsApp", "+91", "are you a bot?", "..."],
  ];
  assert.deepEqual(unhappyChats(rows, now).map((u) => u.contact), ["@a", "+91"]);
  // a suggestion is used only after the owner types Y; her own answer always wins
  const vals = [["h"], ["t", "IG", "Do you do Goa?", "", 1, "Waiting", "Yes, we do destination weddings.", ""], ["t", "IG", "Do you do Jaipur?", "", 1, "Waiting", "Yes, Jaipur too.", "Y"], ["t", "IG", "Q3?", "Mine", 1, "Waiting", "Sugg", "Y"], ["t", "IG", "Q4?", "", 1, "Ignore", "S", "Y"]];
  assert.deepEqual(usableAnswers(vals), [{ q: "Do you do Jaipur?", a: "Yes, Jaipur too." }, { q: "Q3?", a: "Mine" }]);
});

test("greetName uses a first name only when the profile name looks like a person", async () => {
  const { greetName } = await import("../lib/leadfields.mjs");
  assert.equal(greetName("Riya Sharma"), "Riya");
  assert.equal(greetName("priya"), "Priya");
  assert.equal(greetName("ANANYA K"), "Ananya");
  assert.equal(greetName("✨ Neha ✨"), "Neha");
  for (const bad of ["", "S", "S Jay", "Planning Studio India", "dreamweddings.events", "rahul_1987", "@riya", "Sharma Photography", "xyzcompanyhandle", "Royal Decor Pvt Ltd"]) assert.equal(greetName(bad), "", bad);
});

test("the opening says plain Hello when the profile name is a business", () => {
  const q = newState({}, "Instagram", "instagram");
  const r = advance(q, "Hi can you help with decor for my wedding?", {}, "Royal Decor Studio");
  assert.ok(r.reply.startsWith("Hello,\n\nWelcome to Saffron Collective!"));
});

test("ManyChat requests with line breaks or quotes in the message are still read", async () => {
  const { parseManychatEvent } = await import("../lib/manychat.mjs");
  const clean = parseManychatEvent('{"subscriber_id":"1","name":"Riya","ig_username":"riya","text":"hello"}');
  assert.equal(clean.text, "hello");
  const broken = parseManychatEvent('{\n "subscriber_id": "123",\n "name": "Riya Sharma",\n "ig_username": "riya",\n "text": "Hi\nWedding in Jaipur\n\"Dec\" 2027"\n}');
  assert.equal(broken.subscriber_id, "123");
  assert.equal(broken.name, "Riya Sharma");
  assert.equal(broken.text, 'Hi\nWedding in Jaipur\n"Dec" 2027');
  const full = parseManychatEvent(JSON.stringify({ id: "9", first_name: "A", name: "Asha Rao", ig_username: "asha", last_input_text: "line1\nline2" }));
  assert.equal(full.subscriber_id, "9");
  assert.equal(full.text, "line1\nline2");
  assert.equal(parseManychatEvent("nonsense"), null);
});

test("full contact data with a line break in last_input_text is still read", async () => {
  const { parseManychatEvent } = await import("../lib/manychat.mjs");
  const raw = '{"key":"user:1","id":"1549599050","page_id":"9","first_name":"Swati","name":"Swati Sharma","last_input_text":"Maybe\nJaipur","optin_phone":false,"phone":null,"ig_username":"swati","custom_fields":{"city":"x"}}';
  assert.throws(() => JSON.parse(raw));
  const e = parseManychatEvent(raw);
  assert.equal(e.subscriber_id, "1549599050");
  assert.equal(e.text, "Maybe\nJaipur");
  assert.equal(e.name, "Swati Sharma");
  assert.equal(e.ig_username, "swati");
});

test("a title in the profile name is skipped when greeting", async () => {
  const { greetName } = await import("../lib/leadfields.mjs");
  assert.equal(greetName("Dr. Shivani Bhardwaj"), "Shivani");
  assert.equal(greetName("Dr Rahul"), "Rahul");
  assert.equal(greetName("Mrs. Anita Rao"), "Anita");
  assert.equal(greetName("Dr."), "");
});

test("a first message asking about decor price gets a short reply: one answer, one question, no links", () => {
  const msg = "Hi, I'd like to enquire about your charges for engagement décor at a property. Could you please share your pricing details?";
  const r = advance(newState({}, "Instagram", "instagram"), msg, {}, "Dr. Shivani Bhardwaj", "", "", priceAnswer(msg) + "\n\n" + guideText(guidesFor(msg)));
  assert.ok(r.reply.startsWith("Hello Shivani,"));
  assert.doesNotMatch(r.reply, /https?:\/\//);
  assert.doesNotMatch(r.reply, /few quick questions|This is required/);
  assert.match(r.reply, /Founders will walk you through it on a quick call/);
  assert.match(r.reply, /wedding, a reception/);
  assert.ok(r.reply.length < 460, `reply is ${r.reply.length} characters`);
});

test("a vendor who introduces themselves gets a greeting and the sign-up link, using the name and business they gave", async () => {
  process.env.VENDOR_SIGNUP_URL = "https://example.test/vendor-signup";
  process.env.ANTHROPIC_API_KEY = "test";
  const { vendorWelcome } = await import("../lib/rules.mjs");
  const { classifySenderDetail } = await import("../lib/claude.mjs");
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ content: [{ text: '{"who":"vendor","name":"Tanmay","business":"Q Luxury Rentals (QLR)"}' }] }) });
  try {
    const found = await classifySenderDetail({ text: "I'm Tanmay from Q Luxury Rentals (QLR). We specialise in premium furniture rentals. Sharing our catalogue.", name: "" });
    assert.equal(found.who, "vendor");
    assert.equal(found.name, "Tanmay");
    const msg = vendorWelcome(found);
    assert.match(msg, /^Hello Tanmay!/);
    assert.match(msg, /Thank you for introducing Q Luxury Rentals QLR to us/);
    assert.match(msg, /https:\/\/example\.test\/vendor-signup/);
    assert.ok(!/team will get back to you/.test(msg));
    assert.match(vendorWelcome({}), /^Thank you for your interest in working with Saffron Collective!/);
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ content: [{ text: '{"who":"client","name":"Asha","business":"X"}' }] }) });
    assert.deepEqual(await classifySenderDetail({ text: "need decor", name: "" }), { who: "client", name: "", business: "" });
  } finally { globalThis.fetch = realFetch; delete process.env.ANTHROPIC_API_KEY; }
});

test("the vendor message has the exact line breaks: link on its own line, closing sentences on separate lines", async () => {
  process.env.VENDOR_SIGNUP_URL = "https://saffron.planningstudio.in/vendor-onboarding";
  const { decide, vendorWelcome, vendorReminder } = await import("../lib/rules.mjs");
  const want = "Thank you for your interest in working with Saffron Collective! 🌼\n\nPlease create your vendor profile here:\nhttps://saffron.planningstudio.in/vendor-onboarding\n\nIt takes a few minutes.\nOnce you are registered, our team will review your profile and be in touch.";
  assert.equal(decide("I'm a photographer and videographer. Would love to work with you.").text, want);
  assert.equal(vendorWelcome({}), want);
  assert.ok(vendorWelcome({ name: "Pulkit" }).startsWith("Hello Pulkit!\n\n" + want));
  const r = vendorReminder();
  assert.match(r, /complete your onboarding using the vendor profile link shared above/);
  assert.ok(!/https?:\/\//.test(r)); // the reminder points up the chat, it does not paste the link again
});

test("the first reply from Claude is short: greeting, welcome plus one line, one more line, then the number question with its Note", async () => {
  process.env.ANTHROPIC_API_KEY = "test";
  const { draftOpening } = await import("../lib/claude.mjs");
  const { advance, newState } = await import("../lib/qualify.mjs");
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ content: [{ text: "Congratulations on the upcoming wedding in your family, what wonderful news.\n\nWe'd be delighted to help bring the celebrations to life." }] }) });
  try {
    const opener = await draftOpening({ text: "Someone in my family is getting married", name: "Puja Jais", greeted: false });
    assert.equal(opener, "Hello Puja,\n\nWelcome to Saffron Collective! 🌼\nCongratulations on the upcoming wedding in your family, what wonderful news.\n\nWe'd be delighted to help bring the celebrations to life.");
    const r = advance(newState({}, "Instagram", "instagram"), "Someone in my family is getting married", { occasion: "Wedding" }, "Puja Jais", opener);
    assert.equal(r.reply, opener + "\n\nWhat date are you planning your event for? An approximate month is fine too."); // the occasion is known, so the date is the one easy question before the number (L58)
    assert.ok(r.reply.length < 340, `first reply is ${r.reply.length} characters`);
    // a long or malformed draft is thrown away and the plain short welcome is used instead
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ content: [{ text: "x ".repeat(100) }] }) });
    assert.equal(await draftOpening({ text: "hi there", name: "Puja", greeted: false }), null);
    // already welcomed: just the two lines
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ content: [{ text: "How lovely.\n\nWe'd be delighted to help." }] }) });
    assert.equal(await draftOpening({ text: "wedding", name: "Puja", greeted: true }), "How lovely.\n\nWe'd be delighted to help.");
  } finally { globalThis.fetch = realFetch; delete process.env.ANTHROPIC_API_KEY; }
});

test("a number is enough to book at once; the email is asked for once afterwards, never insisted on", async () => {
  const { consultTurn } = await import("../lib/consult.mjs");
  const slots = [IST("2026-10-23T12:00:00"), IST("2026-10-24T16:30:00"), IST("2026-10-26T12:30:00")];
  const booked = [];
  const deps = { offer: async () => slots, book: async (a) => { booked.push(a); return { ok: true, meetLink: "https://meet.google.com/abc", eventId: "ev1", start: a.start }; } };
  const st = (callPref, fields) => ({ ...newState({}, "Instagram", "instagram"), stage: "slots", slots, callPref, fields });
  // 1. Phone call, number known: booked at once with no attendee, told they will be called, and the email asked for once
  const phone = await consultTurn(st("phone", { number: "+919876543210" }), "1", deps);
  assert.equal(phone.kind, "call-booked");
  assert.equal(booked.at(-1).email, "");
  assert.equal(phone.escalate, undefined);
  assert.match(phone.reply, /They will call you on \+919876543210/);
  assert.match(phone.reply, /If you would like a calendar invite as well, please share your email address here\./);
  assert.doesNotMatch(phone.reply, /Meet link/);
  assert.equal(phone.q.callBooked.eventId, "ev1");
  // 2. Video call, number known, no email: booked at once; the Meet link is shared in the chat, and WhatsApp when the confirmation is set up
  process.env.CALL_TEMPLATE_NAME = "call_booked";
  try {
    const meet = await consultTurn(st("meet", { number: "+919876543210" }), "2", deps);
    assert.equal(meet.kind, "call-booked");
    assert.match(meet.reply, /Google Meet link:\nhttps:\/\/meet\.google\.com\/abc/);
    assert.match(meet.reply, /share the call details with you on WhatsApp \(\+919876543210\)/);
  } finally { delete process.env.CALL_TEMPLATE_NAME; }
  // 3. Nothing to reach them on: asked once for an email or number, then an email books a video call with the invite
  const pick = await consultTurn(st("meet", { number: "Pending" }), "3", deps);
  assert.equal(pick.kind, "email-ask");
  assert.match(pick.reply, /email address or mobile number/);
  const mail = await consultTurn(pick.q, "my email is a.b@example.com", deps);
  assert.equal(mail.kind, "call-booked");
  assert.equal(booked.at(-1).email, "a.b@example.com");
  assert.match(mail.reply, /calendar invite to a\.b@example\.com/);
  // ...and a number instead of an email is enough too
  assert.equal((await consultTurn(pick.q, "+91 98111 22233", deps)).kind, "call-booked");
  // 4. A phone call with no number: the number is asked for; an email alone books it but a person is told to get the number
  const need = await consultTurn(st("phone", { number: "Pending" }), "1", deps);
  assert.match(need.reply, /best number to call you on/);
  const got = await consultTurn(need.q, "9811122233", deps);
  assert.equal(got.kind, "call-booked");
  assert.match(got.reply, /They will call you on \+919811122233/);
  const emailOnly = await consultTurn(need.q, "a.b@example.com", deps);
  assert.equal(emailOnly.kind, "call-booked");
  assert.equal(emailOnly.escalate, "call-needs-number");
});

test("a time taken while they were choosing is caught before 'Lovely, that time' (Hritika: 3:30 pm already held by another lead)", async () => {
  const { consultTurn } = await import("../lib/consult.mjs");
  const slots = [IST("2026-10-26T15:30:00"), IST("2026-10-27T15:30:00"), IST("2026-10-28T12:00:00")];
  const later = [IST("2026-10-27T15:30:00"), IST("2026-10-28T12:00:00"), IST("2026-10-29T12:00:00")];
  const asked = [];
  const deps = {
    offer: async () => later,
    stillFree: async (a) => { asked.push(a.start); return a.start !== slots[0]; },
    book: async () => ({ ok: true, meetLink: "x", eventId: "e", start: 0 }),
  };
  const none = { ...newState({}, "Instagram", "instagram"), stage: "slots", slots, callPref: "phone", fields: {} }; // no number or email yet: the check runs before asking
  const r = await consultTurn(none, "1", deps);
  assert.equal(r.kind, "slots-offered");
  assert.match(r.reply, /just taken/);
  assert.equal(r.q.stage, "slots");
  assert.deepEqual(asked, [slots[0]]);
  const ok = await consultTurn(none, "2", deps);              // a time that is still free carries on as usual
  assert.equal(ok.q.stage, "email");
  assert.match(ok.reply, /Lovely, Tue, 27 Oct, 3:30 pm IST/);
  const err = await consultTurn(none, "2", { ...deps, stillFree: async () => { throw new Error("calendar down"); } }); // a failed check never blocks the chat
  assert.equal(err.q.stage, "email");
});

test("one event per person: an existing event is recognised, and an email or number is added to it", async () => {
  const { isTheirEvent, mergeDescription } = await import("../lib/calendar.mjs");
  const { addLateContact, consultTurn } = await import("../lib/consult.mjs");
  const ev = { id: "evt1", status: "confirmed", summary: "Consult with Saffron Events (Darshika)", description: "<b>Booked by</b>\nDarshika\nMobile / WhatsApp: +919569963560\n\nOccasion: Wedding", attendees: [] };
  assert.equal(isTheirEvent(ev, { name: "Darshika" }), true);
  assert.equal(isTheirEvent(ev, { name: "Darshika Sharma" }), true);          // same first name, same time slot
  assert.equal(isTheirEvent(ev, { name: "Priya", phone: "+919569963560" }), true); // found by the number in its notes
  assert.equal(isTheirEvent(ev, { name: "Priya", phone: "+919800000000" }), false);
  assert.equal(isTheirEvent({ ...ev, status: "cancelled" }, { name: "Darshika" }), false);
  assert.equal(isTheirEvent({ ...ev, summary: "Lunch (Darshika)" }, { name: "Darshika" }), false);
  // notes: add what is missing, once, right under the name
  const d1 = mergeDescription(ev.description, { email: "d@example.com", phone: "+919569963560" });
  assert.match(d1, /Darshika\nd@example\.com\nMobile/);
  assert.equal((d1.match(/9569963560/g) || []).length, 1);
  assert.equal(mergeDescription(d1, { email: "d@example.com" }), d1);
  assert.doesNotMatch(mergeDescription("<b>Booked by</b>\nAsha\nMobile: check the leads sheet (not yet confirmed)", { phone: "+919811111111" }), /check the leads sheet/);

  // the email arrives after the call is booked: same event, guest added, no new booking
  const calls = [];
  const deps = { addGuest: async (a) => { calls.push(a); return { ok: true, added: Boolean(a.email) }; }, book: async () => { throw new Error("must not book again"); } };
  const q = { stage: "done", fields: { number: "+919569963560" }, callBooked: { eventId: "evt1", start: 123, label: "Mon, 26 Oct, 1:00 pm IST", email: "" } };
  const r = await addLateContact(q, { email: "d@example.com" }, deps);
  assert.equal(r.added, true);
  assert.equal(r.q.callBooked.email, "d@example.com");
  assert.deepEqual(calls[0], { eventId: "evt1", start: 123, email: "d@example.com", phone: "+919569963560" });
  assert.match(doneContext(r.q), /calendar invite went to d@example\.com/);
  // the same email again, or nothing new: the calendar is not touched
  calls.length = 0;
  assert.equal((await addLateContact(r.q, { email: "D@example.com" }, deps)).added, false);
  assert.equal((await addLateContact(q, {}, deps)).added, false);
  assert.equal(calls.length, 0);
  // no booked call, or the event is gone: nothing is created, nothing breaks
  assert.equal((await addLateContact({ stage: "done" }, { email: "d@example.com" }, deps)).added, false);
  assert.equal((await addLateContact(q, { email: "x@y.co" }, { addGuest: async () => ({ ok: false, missing: true }) })).added, false);
  assert.equal((await addLateContact(q, { email: "x@y.co" }, { addGuest: async () => { throw new Error("boom"); } })).added, false);

  // a chat still waiting for the email (the call was added by hand): the booking step is handed the event, so it adopts it
  const slots = [Date.UTC(2026, 9, 26, 7, 30)];
  const seen = [];
  const bdeps = { offer: async () => slots, book: async (a) => { seen.push(a); return { ok: true, meetLink: "https://meet.google.com/x", start: a.start, eventId: "evt1", adopted: true }; } };
  const pending = { stage: "email", callPref: "phone", chosen: slots[0], fields: { number: "+919569963560" }, callBooked: { eventId: "evt1" } };
  const b = await consultTurn(pending, "darshika@example.com", bdeps);
  assert.equal(b.kind, "call-booked");
  assert.equal(seen.length, 1);
  assert.equal(seen[0].eventId, "evt1");
  assert.equal(seen[0].email, "darshika@example.com");
  assert.equal(b.booked.eventId, "evt1");
});

test("a number with a digit missing is asked for again, not treated as not shared", async () => {
  const { extractPhone } = await import("../lib/phone.mjs");
  assert.equal(extractPhone("986251968").status, "ambiguous");        // 9 digits: one short of an Indian mobile
  assert.equal(extractPhone("98625 1968").status, "ambiguous");
  assert.equal(extractPhone("9862519681").status, "ok");
  assert.equal(extractPhone("250").status, "none");                    // a guest count is not a number
  assert.equal(extractPhone("wedding in 2027").status, "none");
  assert.equal(extractPhone("15022027 is the date").status, "none");   // digits inside a sentence are left alone
  const s0 = { ...newState({}, "Instagram", "instagram"), stage: "asking", asked: "number", greeted: true, channel: "instagram" };
  const r = advance(s0, "986251968", { numberAmbiguous: true }, "Meghna");
  assert.equal(r.kind, "ask");
  assert.match(r.reply, /^That number looks incomplete\. Could you share the full mobile number\?\n\nNote: Please include the country code if it is outside India\.$/);
  assert.equal(r.q.fields.number || "", "");
  const r2 = advance(r.q, "9862519681", { number: "+919862519681" }, "Meghna");   // the full number is taken
  assert.equal(r2.q.fields.number, "+919862519681");
});

test("an incomplete or late number is handled wherever the chat is (Meghna: number given short, then the chat moved on)", async () => {
  const mid = { ...newState({}, "Instagram", "instagram"), stage: "asking", asked: "occasion", greeted: true, channel: "instagram", fields: { number: "Pending" } };
  // she sends the short number while we are asking something else: the full number is asked for, once
  const a = advance(mid, "986251968", { numberAmbiguous: true }, "Meghna");
  assert.match(a.reply, /^That number looks incomplete\. Could you share the full mobile number\?/);
  assert.equal(a.q.asked, "number");
  assert.equal(a.q.fields.number, undefined);
  assert.equal(a.q.fields.occasion, undefined);                                    // the digits were not taken as the occasion
  // the full number arrives: saved, thanked, and the question we were on is asked again
  const b = advance(a.q, "9862519681", { number: "+919862519681" }, "Meghna");
  assert.equal(b.q.fields.number, "+919862519681");
  assert.match(b.reply, /^Thank you, I have noted your number\./);
  assert.match(b.reply, /wedding/i);
  // a full number sent late, with no incomplete one before it, is also saved and thanked, never stored as the answer
  const c = advance(mid, "9862519681", { number: "+919862519681" }, "Meghna");
  assert.equal(c.q.fields.number, "+919862519681");
  assert.equal(c.q.fields.occasion, undefined);
  assert.match(c.reply, /noted your number/);
  // only asked once: a second short number does not start a loop
  const d = advance({ ...a.q, asked: "occasion", fields: { number: "Pending" } }, "98625196", { numberAmbiguous: true }, "Meghna");
  assert.doesNotMatch(d.reply, /looks incomplete/);
  assert.equal(d.q.fields.occasion, undefined);
});

test("a typed message followed by its phone card is read from before the card, once (Meghna's repeated 'please type it again')", async () => {
  process.env.INSTAGRAM_ACCESS_TOKEN = "test-token";
  const { recoverLatest } = await import("../lib/igapi.mjs");
  const now = Date.now();
  const iso = (agoS) => new Date(now - agoS * 1000).toISOString().replace("Z", "+0000");
  const THEM = "111", US = "222";
  const make = (chat) => async (url) => {
    const u = new URL(String(url));
    const path = u.pathname.replace(/^\/v24\.0\//, "");
    const ok = (j) => ({ ok: true, json: async () => j });
    if (path === "me/conversations") return ok({ data: [{ id: "conv1", participants: { data: [{ id: THEM, username: "meghnaasethi" }, { id: US, username: "saffron" }] } }] });
    if (path === "conv1") return ok({ messages: { data: chat.map((m) => ({ id: m.id })) } });
    const m = chat.find((x) => x.id === path);
    return ok(m ? { id: m.id, created_time: iso(m.ago), from: { id: m.from }, message: m.text } : {});
  };
  const real = globalThis.fetch;
  try {
    // newest first: the card (no text), then the typed message, then our last question
    globalThis.fetch = make([
      { id: "m3", from: THEM, ago: 10, text: "" },
      { id: "m2", from: THEM, ago: 11, text: "Please rectify the occasion as wedding and we are looking for planning decor and execution. My number is 9868251968." },
      { id: "m1", from: US, ago: 60, text: "Is this for a wedding, a reception, or another occasion?" },
    ]);
    const a = await recoverLatest({ username: "@meghnaasethi", tries: 1 });
    assert.match(a.text, /^Please rectify the occasion as wedding/);
    assert.equal(a.answered, false);
    assert.equal(a.ids[0], "m3");
    // after we have answered, the card on its own is "nothing new": no "could not read it" message
    globalThis.fetch = make([
      { id: "m4", from: US, ago: 3, text: "Thank you, I have noted your number." },
      { id: "m3", from: THEM, ago: 10, text: "" },
      { id: "m2", from: THEM, ago: 11, text: "Please rectify the occasion as wedding" },
    ]);
    const b = await recoverLatest({ username: "meghnaasethi", tries: 1 });
    assert.equal(b.text, "");
    assert.equal(b.answered, true);
    // a lone photo or card with nothing typed before it is still unread (the old behaviour)
    globalThis.fetch = make([
      { id: "m3", from: THEM, ago: 10, text: "" },
      { id: "m1", from: US, ago: 60, text: "Hello" },
    ]);
    const c = await recoverLatest({ username: "meghnaasethi", tries: 1 });
    assert.equal(c.text, "");
    assert.equal(c.answered, false);
    // older words (before our last message) are never reused
    globalThis.fetch = make([
      { id: "m3", from: THEM, ago: 10, text: "" },
      { id: "m1", from: US, ago: 30, text: "Which city?" },
      { id: "m0", from: THEM, ago: 40, text: "Jaipur" },
    ]);
    assert.equal((await recoverLatest({ username: "meghnaasethi", tries: 1 })).text, "");
  } finally { globalThis.fetch = real; delete process.env.INSTAGRAM_ACCESS_TOKEN; }
});

test("a correction replaces what we hold, in the questions and in the summary (Meghna: 'please rectify the occasion as wedding')", async () => {
  const { CORRECTION } = await import("../lib/qualify.mjs");
  assert.ok(CORRECTION.test("Please rectify the occasion as wedding"));
  assert.ok(CORRECTION.test("actually it is Jaipur, not Udaipur"));
  assert.ok(!CORRECTION.test("we want a wedding in Jaipur"));
  const held = { ...newState({}, "Instagram", "instagram"), stage: "asking", asked: "date", greeted: true, channel: "instagram", fields: { number: "Pending", occasion: "reception", requirement: "decoration" } };
  const a = advance(held, "Please rectify the occasion as wedding and we are looking for planning decor and execution. My number is 9868251968.", { occasion: "wedding", requirement: "planning and decoration", number: "+919868251968" }, "Meghna");
  assert.equal(a.q.fields.occasion, "Wedding"); // tidied to the sheet's wording
  assert.match(a.q.fields.requirement, /planning/i);
  assert.equal(a.q.fields.number, "+919868251968");
  assert.match(a.q.notes, /Corrected by lead: occasion/);
  // without correction words an existing answer is not overwritten by a stray extraction
  const b = advance(held, "we love red and gold", { occasion: "wedding" }, "Meghna");
  assert.equal(b.q.fields.occasion, "reception");
  // in the summary: the detail is replaced and the summary shown again, not just noted
  const full = { ...held, stage: "confirm", asked: null, fields: { number: "+919868251968", occasion: "reception", date: "March", location: "Jaipur", guests: "150", requirement: "decoration" } };
  const c = advance(full, "Please rectify the occasion as wedding", { occasion: "wedding" }, "Meghna");
  assert.equal(c.kind, "corrected");
  assert.equal(c.q.stage, "confirm");
  assert.equal(c.q.fields.occasion, "Wedding");
  assert.match(c.reply, /^Thank you, we have updated it\./);
  assert.match(c.reply, /wedding/i);
  // a plain addition in the summary still just goes to the notes
  const d = advance(full, "also we want a live band", {}, "Meghna");
  assert.equal(d.kind, "addition");
});

// ---------- Read first: the whole chat is read before anything answers ----------
test("understand: the chat is laid out clearly, and Claude's reading is checked", async () => {
  const u = await import("../lib/understand.mjs");
  const t = u.transcript([{ from: "us", text: "Is this for a wedding?" }, { from: "customer", text: "Yes,   a wedding" }, { from: "customer", text: "  " }]);
  assert.equal(t, "Saffron: Is this for a wedding?\nLead: Yes, a wedding");
  assert.equal(u.savedLines({ fields: { occasion: "Engagement", number: "Pending" } }), "occasion: Engagement");
  assert.match(u.savedLines({ fields: {}, callBooked: { label: "Mon 3:30 pm" } }), /call booked: Mon 3:30 pm/);
  const r = u.normalizeRead({ intent: "correcting", complaint: false, occasion: "Wedding", requirement: "planning decor and execution", date: null, guests: "x".repeat(200), location: "" });
  assert.equal(r.intent, "correcting");
  assert.deepEqual(r.fields, { occasion: "Wedding", requirement: "planning decor and execution" });
  assert.equal(u.normalizeRead({ intent: "made-up" }).intent, "other");
  assert.equal(u.normalizeRead({ intent: "complaint" }).complaint, true);
  assert.equal(u.normalizeRead("nonsense"), null);
});

test("understand: an identical message to the one we just sent is a repeat", async () => {
  const { isRepeatOut, sameMessage } = await import("../lib/understand.mjs");
  const q = "Thank you! If you were typing an answer, I could not read it. Could you please type it once more? 🌼";
  const now = Date.now();
  assert.ok(sameMessage(q, q.replace("Thank you!", "thank you")));
  assert.ok(isRepeatOut(q, now - 5 * M, q, now));
  assert.ok(!isRepeatOut(q, now - 7 * H, q, now)); // long ago: not a repeat
  assert.ok(!isRepeatOut(q, now - M, "Which city is the wedding in?", now));
  assert.ok(!isRepeatOut("", 0, q, now)); // nothing sent yet
});

test("understandChat: Meghna's chat is read as a correction with her details (mocked Claude)", async () => {
  const { understandChat, extractFields } = await import("../lib/claude.mjs");
  const real = globalThis.fetch, key = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "test";
  let sent;
  globalThis.fetch = async (url, init) => {
    sent = JSON.parse(init.body);
    return { ok: true, json: async () => ({ content: [{ text: '{"intent":"correcting","complaint":false,"date":null,"location":null,"occasion":"Wedding","requirement":"planning decor and execution","guests":null}' }] }) };
  };
  try {
    const read = await understandChat({
      text: "Please rectify the occasion as wedding and we are looking for planning decor and execution. My number is 9868251968.",
      name: "Meghna", asked: "occasion",
      history: [{ from: "us", text: "Is this for a wedding, a reception, or another occasion?" }, { from: "customer", text: "Engagement" }],
      q: { fields: { occasion: "Engagement" } },
    });
    // Claude was shown the chat, what we hold, what we asked and the newest message
    const shown = sent.messages[0].content;
    assert.match(shown, /Saffron: Is this for a wedding/);
    assert.match(shown, /Lead: Engagement/);
    assert.match(shown, /Saved so far: occasion: Engagement/);
    assert.match(shown, /We last asked about: occasion/);
    assert.match(shown, /newest message:\nPlease rectify/);
    assert.equal(read.intent, "correcting");
    const ex = await extractFields("Please rectify the occasion as wedding", "occasion", read);
    assert.equal(ex.occasion, "Wedding");
    assert.equal(ex.correcting, true);
    assert.equal(sent.messages.length, 1); // one call: the reading replaces the single-message extraction
    // a failing Claude never breaks the chat
    globalThis.fetch = async () => ({ ok: false, status: 500 });
    assert.equal(await understandChat({ text: "hello there friend", name: "x", history: [], q: {} }), null);
  } finally { globalThis.fetch = real; if (key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = key; }
});

test("a correction Claude recognised (no 'rectify' or 'change' in the words) still replaces the saved detail", () => {
  let q = { ...newState({ number: "+919868251968", date: "Nov 2027", location: "Jaipur", occasion: "Engagement", requirement: "Planning" }, "Instagram", "instagram"), stage: "confirm", channel: "instagram" };
  const plain = advance(q, "It is a wedding, not an engagement", {}, "Meghna");
  assert.notEqual(plain.kind, "corrected"); // nothing extracted, nothing changed
  const r = advance(q, "It is a wedding", { occasion: "Wedding", correcting: true }, "Meghna");
  assert.equal(r.kind, "corrected");
  assert.equal(r.q.fields.occasion, "Wedding");
  assert.match(r.reply, /updated it/);
  assert.match(r.reply, /Wedding/);
});

// ---------- Shubham: asked what the call is for, shared his number, and was sent to a person ----------
test("call stage: 'what is the purpose of the call' is answered, the number is kept, and the call question is asked again", async () => {
  const { CALL_PURPOSE, holdContact } = await import("../lib/qualify.mjs");
  for (const yes of ["What's the purpose of the call?", "why a call?", "What is the call about?", "what will we discuss", "What is the reason for this call"]) assert.ok(CALL_PURPOSE.test(yes), yes);
  for (const no of ["What time is the call?", "Can you call me at 5?", "what is your price", "why is it so expensive", "Google Meet please"]) assert.ok(!CALL_PURPOSE.test(no), no);
  const q = { ...newState({ number: "Pending", date: "Dec 2026", location: "Lucknow", occasion: "Wedding", requirement: "Planning" }, "Instagram", "instagram"), stage: "call", channel: "instagram" };
  const r = advance(q, "What's the purpose of the call?\n7905512772", { number: "+917905512772" }, "Shubham");
  assert.equal(r.kind, "call-ask");
  assert.match(r.reply, /20-minute conversation with our Founders/);
  assert.match(r.reply, /Google Meet video call or a phone call\?$/);
  assert.equal(r.q.stage, "call"); // still waiting for Meet or phone
  assert.equal(r.q.fields.number, "+917905512772");
  assert.equal(r.q.callTries || 0, 0); // asking what it is for does not use up a try
  // an unrelated question still goes to a person, but the number is no longer lost
  const esc = advance(q, "Do you also do destination weddings in Goa?", {}, "Shubham");
  assert.equal(esc.kind, "escalate");
  assert.equal(holdContact(q, { number: "+917905512772", email: "s@x.com" }).fields.number, "+917905512772");
  assert.equal(holdContact(q, { number: "+917905512772", email: "s@x.com" }).email, "s@x.com");
  const keep = holdContact({ ...q, fields: { ...q.fields, number: "+919811111111" } }, { number: "+917905512772" });
  assert.equal(keep.fields.number, "+919811111111"); // a number already held is never replaced
});

test("re-offering times can answer the lead's question first", async () => {
  const { reofferText } = await import("../lib/callconfirm.mjs");
  const t = reofferText([Date.UTC(2026, 9, 27, 5, 30)], "917905512772", false, false, "It is a quick 20-minute chat with our Founders about your event.");
  assert.match(t, /^It is a quick 20-minute chat with our Founders about your event\.\n\nHere are a few times for the call \(Indian time\):/);
  assert.match(t, /1\. Tue, 27 Oct/);
});

// ---------- Paras and the anchor: several files and a "Hi" sent together each got their own welcome ----------
test("media on its own: no welcome for a vendor, someone already welcomed, or a chat with a person", async () => {
  const { skipMediaWelcome } = await import("../lib/media.mjs");
  const now = Date.now();
  assert.equal(skipMediaWelcome({}, now), false); // a brand-new lead who sends a photo first still gets one welcome
  assert.equal(skipMediaWelcome({ kind: "vendor" }, now), true); // Paras, after the registration link
  assert.equal(skipMediaWelcome({ greeted: true }, now), true); // the anchor: "Hi" was answered, the poster needs no second hello
  assert.equal(skipMediaWelcome({ lastOut: now - 5 * M }, now), true); // we replied a moment ago
  assert.equal(skipMediaWelcome({ lastOut: now - 3 * H }, now), false); // long ago: a fresh welcome is fine
  assert.equal(skipMediaWelcome({ esc: true }, now), true);
  assert.equal(skipMediaWelcome({ humanSpoke: true }, now), true);
  assert.equal(skipMediaWelcome({ q: { stage: "done" } }, now), true);
  assert.equal(skipMediaWelcome({ q: { stage: "asking" }, greeted: true }, now), false); // mid-questions the "thanks, carry on" reply still applies
});

// ---------- Meghna's call: occasion saved as "Apologies Apologies", her correction never applied ----------
test("an occasion must be an occasion: 'Apologies' is asked about again, then kept as Others", async () => {
  const { cleanOccasion, OCCASION_HINT } = await import("../lib/qualify.mjs");
  for (const [v, want] of [["Apologies\nApologies", ""], ["ok", ""], ["Hello", ""], ["Wedding", "Wedding"], ["my sister's wedding", "Wedding"], ["birthday party", "Birthday party"], ["Sangeet", "Sangeet"], ["roka ceremony", "Engagement"], ["Others", "Others"]]) assert.equal(cleanOccasion(v), want, v);
  const q = { ...newState({ number: "+919868251968" }, "Instagram", "instagram"), stage: "asking", asked: "occasion", greeted: true, channel: "instagram" };
  const a = advance(q, "Apologies\nApologies", {}, "Meghna");
  assert.equal(a.q.fields.occasion, undefined); // nothing saved
  assert.equal(a.reply, OCCASION_HINT); // asked again, in different words
  const b = advance(a.q, "Apologies", {}, "Meghna");
  assert.equal(b.q.fields.occasion, "Others"); // a second miss does not trap them
  assert.match(b.q.notes, /Occasion unclear/);
  const c = advance(a.q, "It is a wedding", { occasion: "wedding" }, "Meghna");
  assert.equal(c.q.fields.occasion, "Wedding");
  // an extraction that is not an occasion never reaches the saved details
  const d = advance(q, "sorry about that", { occasion: "Apologies" }, "Meghna");
  assert.equal(d.q.fields.occasion, undefined);
});

test("owner-stated details replace saved ones; the calendar event's details are rewritten in place", async () => {
  const { applyOwnerFields } = await import("../lib/callconfirm.mjs");
  const { replaceDetails } = await import("../lib/calendar.mjs");
  const saved = { number: "+919868251968", occasion: "Apologies\nApologies", requirement: "Only Decoration", date: "8th to 10th March 2027", location: "Hotel Samrat and Birla Mandir Delhi" };
  const r = applyOwnerFields(saved, { occasion: "wedding", requirement: "planning decor and execution", number: "9811111111" });
  assert.equal(r.fields.occasion, "Wedding");
  assert.equal(r.fields.requirement, "Planning + Decoration");
  assert.equal(r.fields.number, "+919868251968"); // a saved number is kept unless the owner asks to replace it
  assert.deepEqual(r.changed.sort(), ["occasion", "requirement"]);
  assert.equal(applyOwnerFields(saved, { number: "9811111111" }, { replaceNumber: true }).fields.number, "+919811111111");
  assert.deepEqual(applyOwnerFields(r.fields, { occasion: "Wedding" }).changed, []); // nothing to change
  const desc = "<b>Booked by</b>\nMeghna Sethi\n\n+919868251968\n\n<b>Prefers a phone call:</b> please call on the number above.\n<b>Booked by our assistant on Instagram</b>\nOccasion: Apologies\nApologies\nEvent date: 8th to 10th March 2027\nLooking for: Only Decoration";
  const out = replaceDetails(desc, "Occasion: Wedding\nEvent date: 8th to 10th March 2027\nLooking for: Planning + Decoration");
  assert.match(out, /^<b>Booked by<\/b>\nMeghna Sethi\n\n\+919868251968/);
  assert.match(out, /on Instagram<\/b>\nOccasion: Wedding\n/);
  assert.doesNotMatch(out, /Apologies|Only Decoration/);
});

test("call reminders never pester: spaced from the booking or the confirmation (Meghna: confirmed 6:42, reminded 10:00)", async () => {
  const { dueReminders } = await import("../lib/calls.mjs");
  const IST = (s) => Date.parse(`${s}+05:30`);
  const meghna = (over = {}) => ({ id: "m1", waId: "919868251968", name: "Meghna", label: "Tue, 27 Oct, 3:30 pm IST", join: "x", start: IST("2026-10-27T15:30:00"), bookedAt: IST("2026-10-26T06:42:00"), sent: {}, ...over });
  assert.deepEqual(dueReminders([meghna()], IST("2026-10-26T10:00:00")), []); // booked 3 hours ago: no "gentle reminder" for tomorrow
  assert.deepEqual(dueReminders([meghna()], IST("2026-10-27T14:20:00")).map((d) => d.kind), ["hour"]); // the one reminder, just before the call
  assert.deepEqual(dueReminders([meghna({ confirmedAt: IST("2026-10-27T13:00:00") })], IST("2026-10-27T14:20:00")), []); // confirmation an hour ago: wait
  assert.deepEqual(dueReminders([meghna({ confirmedAt: IST("2026-10-26T22:00:00") })], IST("2026-10-27T14:20:00")).map((d) => d.kind), ["hour"]);
  // booked well ahead: the day-before reminder still goes out
  const early = meghna({ bookedAt: IST("2026-10-24T09:00:00") });
  assert.deepEqual(dueReminders([early], IST("2026-10-26T10:30:00")).map((d) => d.kind), ["day"]);
  // the hour reminder does not follow a day reminder sent a couple of hours earlier either
  assert.deepEqual(dueReminders([meghna({ bookedAt: IST("2026-10-24T09:00:00"), sent: { day: IST("2026-10-27T13:00:00") } })], IST("2026-10-27T14:20:00")), []);
});

test("one flower per message, and the call-purpose answer is direct (Shubham: too many smileys, indirect answers)", async () => {
  const { oneEmoji } = await import("../lib/understand.mjs");
  const { CALL_PURPOSE_TEXT } = await import("../lib/qualify.mjs");
  const { reofferText } = await import("../lib/callconfirm.mjs");
  assert.equal(oneEmoji("Thank you! \u{1F33C} Here are some times:\n\n1. Mon\n\nReply with a number. \u{1F33C}"), "Thank you! Here are some times:\n\n1. Mon\n\nReply with a number. \u{1F33C}");
  assert.equal(oneEmoji("Hello \u{1F33C}"), "Hello \u{1F33C}"); // one stays
  assert.equal(oneEmoji("No emoji here."), "No emoji here.");
  const text = reofferText([Date.UTC(2026, 9, 27, 5, 30)], "917905512772", false, false, CALL_PURPOSE_TEXT);
  assert.equal((oneEmoji(text).match(/\u{1F33C}/gu) || []).length, 1); // the footer's flower only
  assert.doesNotMatch(CALL_PURPOSE_TEXT, /Of course|right details/);
  assert.match(CALL_PURPOSE_TEXT, /^The call is a 20-minute conversation with our Founders\./);
});

test("Aishvarya: a guest range is not a phone number, a check-in question is the one answered, and 'Number of guests' gets no number speech", async () => {
  const { orderOf } = await import("../lib/qualify.mjs");
  // asked how many guests; she answers "120-150": saved as guests, never "That number looks incomplete"
  const g = { ...newState({}, "Instagram", "instagram"), stage: "asking", asked: "guests", greeted: true, channel: "instagram", fields: { number: "Pending", occasion: "Wedding", date: "March 2027", location: "Pune" } };
  const r = advance(g, "120-150", { numberAmbiguous: true }, "Aishvarya");
  assert.ok(!/incomplete/i.test(r.reply || ""));
  assert.equal(r.q.fields.guests, "120-150");
  assert.ok(!r.q.numFixAsked);
  // a real short number while asking something else is still caught (Meghna)
  const m = advance({ ...g, asked: "requirement", fields: { ...g.fields, guests: "120" } }, "986251968", { numberAmbiguous: true }, "Meghna");
  assert.match(m.reply, /^That number looks incomplete/);
  // the number question is pending but she answers the date the check-in asked: no number speech, number asked once only, date saved
  const n = { ...newState({}, "Instagram", "instagram"), stage: "asking", asked: "number", greeted: true, channel: "instagram", fields: {} };
  const d = advance(n, "March 2027", { date: "March 2027" }, "Aishvarya");
  assert.ok(!/A number simply helps/i.test(d.reply || ""));
  assert.equal(d.q.fields.date, "March 2027");
  assert.equal(d.q.fields.number, "Pending");
  // "Number of guests" while the number is the question: about guests, not a refusal; no speech
  const c = advance(n, "Number of guests", {}, "Aishvarya");
  assert.ok(!/A number simply helps/i.test(c.reply || ""));
  // a real refusal still gets the explanation
  const f = advance(n, "I prefer not to share my number", {}, "Aishvarya");
  assert.ok(f.q.fields.number);
  assert.ok(orderOf(n).includes("date"));
});

test("Shriya: a reply written as one block of text is split into short paragraphs", async () => {
  const { paragraphs } = await import("../lib/understand.mjs");
  const one = "Lovely to hear from you, Shriya! We do design décor for destination events across India, and our founders confirm dates and scope on a short call. Could you tell me a little about the event, like whether it's a wedding and roughly how many guests? 🌼";
  assert.equal(paragraphs(one), "Lovely to hear from you, Shriya!\n\nWe do design décor for destination events across India, and our founders confirm dates and scope on a short call.\n\nCould you tell me a little about the event, like whether it's a wedding and roughly how many guests? 🌼");
  const two = "Thank you, Shriya, that's very helpful: a wedding in Rishikesh on 19th and 20th Feb with around 100-150 staying guests and 100 walk-ins. Absolutely, our founders can speak with you on a call. What time works best for you today or tomorrow? 🌼";
  assert.equal(paragraphs(two).split("\n\n").length, 3);
  assert.ok(paragraphs(two).endsWith("What time works best for you today or tomorrow? 🌼"));
  // two sentences: one each. No question at the end: the opening alone, the rest together.
  assert.equal(paragraphs("Thank you for sharing the details with us, we have noted everything. Our team will be in touch with you very soon.").split("\n\n").length, 2);
  assert.equal(paragraphs("Wonderful, thank you for sharing all of this with us today. We have noted it. Our Founders will read it before the call.").split("\n\n").length, 2);
  // already broken up, short, or a list of times: left exactly as it is
  const listed = "Here are a few times (Indian time):\n\n1. Mon, 26 Oct, 3:30 pm\n2. Tue, 27 Oct, 11:00 am";
  assert.equal(paragraphs(listed), listed);
  assert.equal(paragraphs("Short one. Ok?"), "Short one. Ok?");
  assert.equal(paragraphs("Hi!\n\nAlready in paragraphs. Nothing changes here at all, however long this goes on and on."), "Hi!\n\nAlready in paragraphs. Nothing changes here at all, however long this goes on and on.");
  assert.equal(paragraphs("A single long sentence without any full stop in the middle of it that just keeps going for a good while"), "A single long sentence without any full stop in the middle of it that just keeps going for a good while");
});

test("Ajay: 'venue, decor and events' is not saved as Only Decoration, and 'wrong' is asked about, not handed over", async () => {
  const { normalizeRequirement, advance, newState } = await import("../lib/qualify.mjs");
  assert.equal(normalizeRequirement("venue, decor and events"), "Planning + Decoration");
  assert.equal(normalizeRequirement("decor and catering"), "Planning + Decoration");
  assert.equal(normalizeRequirement("Décor & events"), "Planning + Decoration");
  assert.equal(normalizeRequirement("decoration"), "Only Decoration");
  assert.equal(normalizeRequirement("only decor for the sangeet"), "Only Decoration");
  assert.equal(normalizeRequirement("venue"), "Planning");
  assert.equal(normalizeRequirement("planning"), "Planning");
  const q = { ...newState({ number: "+919561613569", occasion: "Wedding", date: "15 Jan 2027", location: "Jaipur", guests: "200", requirement: "Only Decoration" }, "Instagram", "instagram"), stage: "confirm" };
  // he corrects what he is looking for: the summary now shows it, with one thank-you
  const a = advance(q, "looking for venue, decor and events", { requirement: "venue, decor and events", correcting: true }, "Ajay");
  assert.equal(a.kind, "corrected");
  assert.match(a.reply, /Looking for: Planning and Decoration/);
  assert.doesNotMatch(a.reply, /Decoration only/);
  assert.equal((a.reply.match(/Thank you/g) || []).length, 1, "one thank-you, not two");
  // he just says "wrong": we ask which detail, once, and his next answer is read as the correction
  const w = advance(q, "wrong", {}, "Ajay");
  assert.equal(w.kind, "fix-ask");
  assert.match(w.reply, /Which detail should we correct\?/);
  const fix = advance(w.q, "I need only planning", { requirement: "planning" }, "Ajay");
  assert.equal(fix.kind, "corrected");
  assert.match(fix.reply, /Looking for: Planning/);
  assert.equal(fix.q.fixAsked, undefined);
  // never asked twice in a row
  const again = advance(w.q, "wrong", {}, "Ajay");
  assert.notEqual(again.kind, "fix-ask");
  for (const bare of ["incorrect", "Not correct", "that's wrong", "no, wrong", "galat"]) assert.equal(advance(q, bare, {}, "Ajay").kind, "fix-ask", bare);
  // a longer message that says what is wrong is a correction, not a question back
  assert.equal(advance(q, "wrong, the date is 20 Jan 2027", { date: "20 Jan 2027" }, "Ajay").kind, "corrected");
});

test("Kajal: 'what does 3 lakh include' is answered from the pricing page, not handed to a person", async () => {
  const { isInclusionsQuestion, inclusionsAnswer, isPriceQuestion } = await import("../lib/facts.mjs");
  const { advance, newState } = await import("../lib/qualify.mjs");
  for (const q of ["What does 3 lakh include", "What's included in ₹3.5 lakh?", "what is included in the full planning", "What are the deliverables?", "inclusions?", "What do I get for this?", "What does the partial planning cover", "What does décor include?"])
    assert.equal(isInclusionsQuestion(q), true, q);
  for (const q of ["Are you available on 19 Feb?", "What's the price range?", "What does the venue include?", "Hello", "How many guests can you handle?"])
    assert.equal(isInclusionsQuestion(q), false, q);
  // the tier she asked about, or all three when no tier is named; always the published wording, never a made-up price
  const full = inclusionsAnswer("What's included in ₹3.5 lakh?");
  assert.match(full, /^Full Wedding Planning \(starts at ₹3\.5 lakh, flat fee\)/);
  assert.match(full, /Budget architecture from day one/);
  assert.match(full, /Venue sourcing, shortlisting and contract negotiation/);
  assert.doesNotMatch(full, /Partial Planning \(starts/);
  assert.match(full, /saffroncollective\.in\/pricing/);
  const all = inclusionsAnswer("What does 3 lakh include");
  assert.match(all, /Full Wedding Planning[\s\S]*Partial Planning[\s\S]*Wedding Day Coordination/);
  assert.doesNotMatch(all, /3 lakh/, "an amount that is not a tier's start price is never repeated as something we offer");
  assert.match(inclusionsAnswer("what does partial planning include"), /^Partial Planning \(starts at ₹2 lakh/);
  assert.match(inclusionsAnswer("what does day of coordination cover"), /on-ground team of 4/);
  assert.match(inclusionsAnswer("What does décor include?"), /3D venue renderings/);
  for (const text of [full, all]) assert.doesNotMatch(text, /undefined|\{\{/);
  // in the questions, the answer goes in front of the next question and nobody is paged
  const q = { ...newState({}, "Instagram", "instagram"), stage: "asking", asked: "guests", fields: { occasion: "Wedding" } };
  const r = advance(q, "What does 3 lakh include", {}, "Kajal", "", "", inclusionsAnswer("What does 3 lakh include"));
  assert.notEqual(r.kind, "escalate");
});

test("Shruti: 'This is completely correct' confirms the summary and the call is offered", async () => {
  const { isConfirmation, advance, newState } = await import("../lib/qualify.mjs");
  for (const yes of ["This is completely correct", "This is completely correct.", "All the details are correct", "that's right", "Everything is correct, thank you", "Yes", "correct", "looks good", "all good", "perfect", "Haan sahi hai", "yes, that is correct"])
    assert.equal(isConfirmation(yes), true, yes);
  for (const no of ["This is not correct", "wrong", "Yes but the date is wrong", "everything is fine but add 200 guests", "I want good decor", "It is a wedding", "The date is actually 20 Jan", "all correct except the city", "Please rectify the occasion as wedding"])
    assert.equal(isConfirmation(no), false, no);
  const q = { ...newState({ number: "+16473279649", occasion: "Wedding", date: "Nov - dec 2027", location: "Patna", guests: "150", requirement: "Planning + Decoration" }, "Instagram", "instagram"), stage: "confirm" };
  const r = advance(q, "This is completely correct.", { correcting: false }, "Shruti");
  assert.equal(r.kind, "confirmed");
  assert.equal(r.q.stage, "call");
  assert.match(r.reply, /^Thank you for confirming!/);
  assert.match(r.reply, /call/i, "the call is offered straight after the confirmation");
  // a correction hidden inside a longer yes is still a correction
  assert.notEqual(advance(q, "Yes but the date is wrong", { date: "Dec 2027", correcting: true }, "Shruti").kind, "confirmed");
});

test("Shruti: a lead who already confirmed on Instagram is not asked to confirm again on WhatsApp", async () => {
  const { alreadyConfirmed, summaryChoice, waStateAfterSummary } = await import("../lib/leadfields.mjs");
  const { advance, newState } = await import("../lib/qualify.mjs");
  assert.equal(alreadyConfirmed({ stage: "confirm" }), false);
  assert.equal(alreadyConfirmed({ stage: "asking" }), false);
  for (const stage of ["call", "slots", "email", "done"]) assert.equal(alreadyConfirmed({ stage }), true, stage);
  assert.equal(alreadyConfirmed({ stage: "confirm", confirmed: true }), true);
  assert.equal(alreadyConfirmed(null), false);
  const env = { LEAD_TEMPLATE_NAME: "lead_followup_v1", CONFIRMED_TEMPLATE_NAME: "lead_confirmed_v1" };
  assert.deepEqual(summaryChoice({ stage: "call", confirmed: true }, env), { template: "lead_confirmed_v1", confirmed: true });
  assert.deepEqual(summaryChoice({ stage: "confirm" }, env), { template: "lead_followup_v1", confirmed: false });
  assert.deepEqual(summaryChoice(null, env), { template: "lead_followup_v1", confirmed: false });
  // until the new template is set, the usual one is used (never the word undefined)
  assert.deepEqual(summaryChoice({ stage: "call" }, { LEAD_TEMPLATE_NAME: "lead_followup_v1" }), { template: "lead_followup_v1", confirmed: false });
  // the WhatsApp chat carries on where Instagram is: calls are offered, a booked call is not asked about again
  const f = { occasion: "Wedding", date: "Nov - dec 2027" };
  assert.equal(waStateAfterSummary(newState, f, null, false).stage, "confirm");
  assert.equal(waStateAfterSummary(newState, f, { stage: "call", confirmed: true, callPref: "meet" }, true).stage, "call");
  const booked = waStateAfterSummary(newState, f, { stage: "done", callBooked: { eventId: "e1", label: "Mon" } }, true);
  assert.equal(booked.stage, "done");
  assert.equal(booked.callBooked.eventId, "e1");
  // confirming in the Instagram chat is remembered
  const q = { ...newState({ occasion: "Wedding", date: "Nov 2027", location: "Patna", guests: "150", requirement: "Planning + Decoration" }, "Instagram", "instagram"), stage: "confirm" };
  assert.equal(advance(q, "This is completely correct.", {}, "Shruti").q.confirmed, true);
  // the template itself says "this is what we have", not "please confirm"
  const { readFileSync } = await import("node:fs");
  const t = JSON.parse(readFileSync(new URL("../wati-templates.json", import.meta.url), "utf8")).find((x) => x.ElementName === "lead_confirmed_v1");
  assert.ok(t, "lead_confirmed_v1 is listed in wati-templates.json");
  assert.match(t.Body, /This is what we have noted/);
  assert.match(t.Body, /If you would like to change anything, just reply here and let us know/);
  assert.doesNotMatch(t.Body, /confirm if this is correct/i);
  assert.deepEqual(t.TemplateParamMapping.map((p) => p.ParamName), ["first_name", "full_name", "event", "event_date", "location", "service"]);
});

test("Kapil: a reply to the 'few more details' message is read as the answer, not handed to the team as a stranger", () => {
  // the template went out with only the occasion known; nothing used to be saved, so his reply looked like a first message and was handed over
  const f = { occasion: "Getting married" };
  const missing = [{ key: "date", label: "event date" }, { key: "location", label: "location" }, { key: "number", label: "WhatsApp number" }, { key: "requirement", label: "what you need from us" }];
  const st = waStateAfterFinish(newState, f, missing);
  assert.equal(st.stage, "asking");
  assert.equal(st.asked, "date");
  assert.equal(st.greeted, true);
  assert.equal(st.fields.occasion, "Getting married");
  // "Planning in the coming year / Dates not finalized": the date and the service are kept, no second ask for a month, and the next question is the location
  const r = advance(st, "Hi,\nPlanning in the coming year\nDates not finalized", { date: "Not finalized, coming year", requirement: "Planning" }, "Kapil");
  assert.equal(r.kind, "ask");
  assert.match(r.reply, /city or destination/i, "the location is asked next");
  assert.doesNotMatch(r.reply, /Roughly which month/i, "'not finalized' is an answer, not a vague date to ask again");
  assert.ok(r.q.fields.date && r.q.fields.requirement, "both answers are saved");
  // only the number missing: still a state that reads the reply
  assert.equal(waStateAfterFinish(newState, f, [{ key: "number", label: "WhatsApp number" }]).asked, null);
  // an Instagram handle is not a first name
  assert.equal(confirmParams("@kn.follows", f).first_name, "there");
  assert.equal(confirmParams("Kapil Nair", f).first_name, "Kapil");
});

test("audit: one word never decides (opt-out, existing client, money, vendor link, scheduled sends)", () => {
  // opt-out: a real stop is short and alone; the same words inside a longer message are read, never put on the do-not-contact list
  for (const t of ["Stop", "not interested", "please don't call me", "unsubscribe", "Remove me"]) assert.ok(isOptOut(t), t);
  for (const t of ["Not interested in a video call, phone call please", "Please don't call me today, call Friday", "I am not interested in decor, only planning", "we are not interested in a package with catering but want the venue help"]) {
    assert.ok(!isOptOut(t), t);
    assert.ok(maybeOptOut(t), `${t} is flagged to the team`);
    assert.notEqual(decide(t).action, "optout", t);
  }
  // existing client: "already booked the venue" is a lead talking about their wedding
  for (const t of ["We already booked the venue and need decor", "we have already paid the venue, need a planner", "already signed the photographer"]) assert.ok(!CLIENT.test(t), t);
  for (const t of ["I have already booked with you", "we already paid you the advance", "I am already a client", "I paid the advance last week"]) assert.ok(CLIENT.test(t), t);
  // money: a budget they volunteer and "in advance" are not a payment question
  for (const t of ["our budget is flexible", "we want to book 6 months in advance", "budget is not decided yet"]) assert.equal(hardMoney(t), false, t);
  for (const t of ["what is the advance payment?", "can I get a discount", "can we pay in instalments", "send the invoice", "any discounts?"]) assert.equal(hardMoney(t), true, t);
  // the vendor link on words alone: only an unmistakable offer of services is "strong"; "link", "join" and "register" are not
  for (const t of ["please send the Meet link for tomorrow's call", "my cousin will join the call from Dubai", "can we register for the planning session"]) assert.ok(decide(t).strong !== true, t);
  assert.ok(decide("We are a decor vendor, want to work with you").strong);
  // scheduled sends: the chat is read first
  const now = Date.now(), chat = (o) => ({ teamSpoke: false, lastTeamAt: 0, lastCustomerAt: 0, lastOutAt: 0, ...o });
  assert.equal(chatHolds({}, chat({})), "");
  assert.equal(chatHolds({ q: { stage: "asking" } }, chat({})), "in-questions");
  assert.equal(chatHolds({ humanSpoke: true }, chat({})), "with-team");
  assert.equal(chatHolds({}, chat({ teamSpoke: true, lastTeamAt: now - 3600_000 }), now), "team-recent", "the team spoke an hour ago (we spoke on a call)");
  assert.equal(chatHolds({}, chat({ teamSpoke: true, lastTeamAt: now - 30 * 3600_000 }), now), "");
  assert.equal(chatHolds({}, chat({ lastCustomerAt: now - 1000, lastOutAt: now - 9000 }), now), "lead-wrote-last");
  assert.equal(chatHolds({ dnc: true }, chat({})), "opted-out");
  assert.equal(chatHolds({ kind: "vendor" }, chat({})), "vendor");
});

test("Zainab: 'I didn't get you' is never an answer or an addition; it is said again in simpler words, once", async () => {
  const { CONFUSED } = await import("../lib/qualify.mjs");
  for (const yes of ["I didn't get you", "I didn’t get you", "i did not understand", "What do you mean?", "sorry?", "samajh nahi aaya", "Pardon", "I am confused", "can't understand this"]) assert.match(yes, CONFUSED, yes);
  for (const no of ["both", "Wedding in January 2027", "I get it, thanks", "yes", "Planning and decoration"]) assert.doesNotMatch(no, CONFUSED, no);
  // walk to the last question (requirement), as in the chat
  let r = advance(newState(), "hi", {}, "Zainab");
  r = advance(r.q, "wedding", {}); r = advance(r.q, "January 2027", {}); r = advance(r.q, "Bangalore", {}); r = advance(r.q, "300", {});
  assert.equal(r.q.asked, "requirement");
  // she did not understand the last question: nothing is saved from it, the question stays, and it comes back in plainer words
  const c1 = advance(r.q, "I didn't get you", {}, "Zainab");
  assert.equal(c1.kind, "clarify");
  assert.equal(c1.q.asked, "requirement");
  assert.ok(!c1.q.fields.requirement, "\"I didn't get you\" is not a requirement");
  assert.match(c1.reply, /^Sorry for the confusion!/);
  assert.match(c1.reply, /whole event.*decoration only.*both/s);
  assert.notEqual(c1.reply, "Would you like help with full planning, decoration only, or both?", "never the same words again");
  // her next message answers it normally
  const ok = advance(c1.q, "both", { requirement: "both" }, "Zainab");
  assert.equal(ok.q.fields.requirement, "Planning + Decoration");
  assert.equal(ok.q.confusedTries, undefined, "the count is reset by a real answer");
  // twice in a row: a person reads it
  assert.equal(advance(c1.q, "still don't get it", {}, "Zainab").kind, "escalate");
  // after the summary: not "Thank you, we have noted this", and not a person; the summary is asked about again in plain words
  const conf = ok.q.stage === "confirm" ? ok : null; // her "both" completed the last question, so the summary is already out
  assert.ok(conf, "the summary stage was reached");
  const c2 = advance(conf.q, "I didn't get you", {}, "Zainab");
  assert.equal(c2.kind, "clarify");
  assert.doesNotMatch(c2.reply, /noted this|planner will review/i);
  assert.match(c2.reply, /Is everything correct\?/);
  assert.ok(!/didn.t get you/i.test(c2.q.notes || ""), "not saved as an addition");
  assert.equal(c2.q.stage, "confirm");
  // a confused message that also carries a detail is read as the detail
  assert.notEqual(advance(r.q, "I didn't get you, planning and decor both", { requirement: "planning and decor" }, "Zainab").kind, "clarify");
  // the reading step can flag it too (a wording the pattern does not know)
  assert.equal(advance(conf.q, "could you put that differently", { confused: true }, "Zainab").kind, "clarify");
  // the structure: both handlers pass Claude's reading on, one message is never answered by two runs, and the reading knows the intent
  const { readFileSync } = await import("node:fs");
  const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  assert.match(src("netlify/functions/ig-process-background.mjs"), /read\?\.intent === "confused"\) extracted\.confused = true/);
  assert.match(src("netlify/functions/wati-process-background.mjs"), /read\?\.intent === "confused"\) extracted\.confused = true/);
  assert.match(src("netlify/functions/ig-process-background.mjs"), /not answering it twice/);
  assert.match(src("lib/understand.mjs"), /"confused"/);
});

test("Siddharth: 'It's correct. I'd like to know the property options and costs' confirms the summary, the question goes to the team, and the call is offered", async () => {
  const { isConfirmation, confirmExtra, resumeOnNumber } = await import("../lib/qualify.mjs");
  const msg = "It's correct. I'd like to know the different property options and their costs";
  assert.equal(isConfirmation(msg), true, "it confirms, whatever else it says");
  assert.equal(confirmExtra(msg), "I'd like to know the different property options and their costs");
  for (const yes of ["It's correct", "That's right", "This is all correct", "It’s absolutely correct, thanks", "All the details are correct", "yes"]) assert.equal(isConfirmation(yes), true, yes);
  for (const no of ["It's not correct", "It's correct but the date is wrong", "That's wrong", "it is not right, the city is Delhi"]) assert.equal(isConfirmation(no), false, no);
  assert.equal(confirmExtra("yes"), "");
  // through the flow: the call is offered, the question is kept and flagged for the team, no pause
  let r = advance(newState(), "hi", {}, "Siddharth");
  r = advance(r.q, "wedding", {}); r = advance(r.q, "December 2027", {}); r = advance(r.q, "Mumbai or Delhi", {}); r = advance(r.q, "175", {}); r = advance(r.q, "both", { requirement: "both" });
  assert.equal(r.q.stage, "confirm");
  const c = advance(r.q, msg, {}, "Siddharth");
  assert.equal(c.kind, "confirmed");
  assert.equal(c.extra, "I'd like to know the different property options and their costs");
  assert.match(c.reply, /Thank you for confirming!/);
  assert.match(c.reply, /Google Meet video call or a phone call/);
  assert.match(c.q.notes, /Asked when confirming/);
  assert.equal(c.q.stage, "call");
  // the number he sends after our check-in is the answer to our question, even though the chat was paused softly
  const paused = { esc: true, escAt: 1000, escReason: "lead-added-details", q: { stage: "confirm" }, lastOut: 2000, lastOutText: "Hi Siddharth! Just checking in. What is the best WhatsApp number to reach you on?" };
  assert.equal(resumeOnNumber(paused, { shared: true }), true);
  assert.equal(resumeOnNumber({ ...paused, escReason: undefined }, { shared: true }), true, "a chat paused before the reason was saved, at the summary");
  assert.equal(resumeOnNumber(paused, { shared: false }), false, "no number or email in the message");
  assert.equal(resumeOnNumber({ ...paused, escReason: "complaint" }, { shared: true }), false, "a real handover stays with the team");
  assert.equal(resumeOnNumber({ ...paused, lastOut: 500 }, { shared: true }), false, "we did not write after the handover");
  assert.equal(resumeOnNumber({ ...paused, lastOutText: "Thank you, we have noted this." }, { shared: true }), false, "we asked nothing about a number");
  assert.equal(resumeOnNumber({ ...paused, q: { stage: "confirm", callBooked: { eventId: "e1" } } }, { shared: true }), false, "already booked");
  const { readFileSync } = await import("node:fs");
  const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  assert.match(src("netlify/functions/ig-process-background.mjs"), /escReason: reason/);
  assert.match(src("netlify/functions/ig-process-background.mjs"), /resumeOnNumber\(c, \{ shared:/);
  assert.match(src("netlify/functions/ig-process-background.mjs"), /r\.kind === "confirmed" && r\.extra/);
  assert.match(src("netlify/functions/wati-process-background.mjs"), /r\.kind === "confirmed" && r\.extra/);
});

// ---------- Yugdipinder (WhatsApp, 6 Nov): "Hey", our welcome, "Need a decor guy for wedding" got no answer (L42) ----------
test("Yugdipinder: our own welcome is never mistaken for the team, even when the send record is missing", () => {
  const T = Date.parse("2026-11-06T05:43:04Z");
  const welcome = "Hi Yugdipinder!\n\nWelcome to Saffron Collective. \u{1F33C}\n\nHow can we help you?";
  const chat = [
    { from: "customer", text: "Hey", t: T },
    { from: "us", text: welcome, t: T + 9000 },
    { from: "customer", text: "Need a decor guy for wedding", t: T + 39000 },
  ];
  assert.equal(analyse(chat, []).teamSpoke, false, "no send record at all: the words of the welcome are enough");
  assert.equal(analyse(chat, [T + 9500]).teamSpoke, false);
  assert.equal(analyse(chat, []).lastAgentAt, T + 9000);
  for (const t of [welcome, "Hi!\n\nWelcome to Saffron Collective. \u{1F33C}\n\nThank you for sharing this. How can we help you?", "Hello Riya! This is Saffron Collective. How can we help you today?"]) assert.ok(isOwnFixedText(t), t);
  // a person on the team is still a person, even with a similar greeting
  const person = [{ from: "customer", text: "Hey", t: T }, { from: "us", text: "Hi Yug, Swati here from Saffron. Tell me what you need.", t: T + 60000 }];
  assert.equal(analyse(person, []).teamSpoke, true);
  assert.equal(isOwnFixedText("Welcome to Saffron Collective, call me on 98xxxxxx"), false);
});

test("Yugdipinder: the stores that decide who spoke are strongly consistent and the echo of our welcome is ignored", async () => {
  const { readFileSync } = await import("node:fs");
  for (const f of ["lib/contacts.mjs", "lib/state.mjs"]) assert.match(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), /consistency: "strong"/, f);
  const h = readFileSync(new URL("../netlify/functions/wati-process-background.mjs", import.meta.url), "utf8");
  assert.match(h, /AGENT_ECHO_MS && !isOwnFixedText\(evt\.text\)/);
});

// ---------- Khushi (WhatsApp, 6 Nov): our quiet follow-up at 11:00, her "Hi" at 11:01, no reply (L44) ----------
test("Khushi: a reply to our own follow-up in a chat the team has spoken in is answered, not dropped", async () => {
  const { followOpenFor } = await import("../lib/team.mjs");
  const { readFileSync } = await import("node:fs");
  const evening = Date.parse("2026-11-05T12:14:00Z"); // 5:44 PM IST: Swati wrote to her
  const followAt = Date.parse("2026-11-06T05:30:30Z"); // 11:00 AM IST: our quiet follow-up template
  const now = followAt + 60_000;
  const chat = { teamSpoke: true, lastTeamAt: evening, lastAgentAt: followAt, lastCustomerAt: now };
  assert.equal(followOpenFor({ followOpen: { at: followAt, kind: "quiet" } }, chat, now), true, "her reply to our follow-up is ours to answer");
  assert.equal(followOpenFor({}, chat, now), false, "no follow-up from us: the team's chat stays with the team");
  assert.equal(followOpenFor({ followOpen: { at: followAt } }, { ...chat, lastTeamAt: followAt + 30_000 }, now), false, "a person wrote after our follow-up: the person has it");
  assert.equal(followOpenFor({ followOpen: { at: followAt } }, null, now), false, "the chat could not be read");
  assert.equal(followOpenFor({ followOpen: { at: followAt } }, chat, followAt + 8 * 24 * 3600_000), false, "a week later it is the team's again");
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  assert.match(read("netlify/functions/quiet-followup.mjs"), /followOpen: \{ at: Date\.now\(\), kind: "quiet" \}/);
  assert.match(read("netlify/functions/lead-nudge.mjs"), /followOpen: \{ at: Date\.now\(\), kind: "nudge" \}/);
  const h = read("netlify/functions/wati-process-background.mjs");
  assert.match(h, /!missedOpen && !followOpen && \(chat\?\.teamSpoke/);
  assert.match(h, /followOpen && !missedOpen && \(!c\.q \|\| \["done", "paused"\]\.includes\(c\.q\.stage\)\)/);
});

test("L79: the consult invite is titled Saffron Collective, and events with the old title are still recognised", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../lib/calendar.mjs", import.meta.url), "utf8");
  assert.match(src, /summary: `Consult with Saffron Collective \(\$\{who\}\)`/); // the client-facing name; Saffron Events is the company name behind it
  assert.doesNotMatch(src, /summary: `Consult with Saffron Events/);
  const { isTheirEvent } = await import("../lib/calendar.mjs");
  const mk = (summary) => ({ id: "e", status: "confirmed", summary, description: "", attendees: [] });
  assert.equal(isTheirEvent(mk("Consult with Saffron Collective (Darshika)"), { name: "Darshika" }), true);
  assert.equal(isTheirEvent(mk("Consult with Saffron Events (Darshika)"), { name: "Darshika" }), true); // invites booked before the change
});

test("Ash: the services question is asked once; the answer to 'what comes in full planning' carries no second question", async () => {
  const { advance, newState } = await import("../lib/qualify.mjs");
  const { PACKAGE_CLARIFY, inclusionsAnswer } = await import("../lib/facts.mjs");
  const { checkOutgoing } = await import("../lib/guard.mjs");
  const SERVICES = /full planning, decoration only, or both/;
  // 1. First message "can you share the details?": welcome + the package question, and nothing else asked on top of it.
  const q0 = newState({}, "WhatsApp", "whatsapp");
  const r1 = advance(q0, "Hi I am looking for wedding in Rishikesh, Can you share the details?", { occasion: "Wedding", location: "Rishikesh" }, "Ash", "", "", PACKAGE_CLARIFY);
  assert.match(r1.reply, /entire wedding, a décor package, or a planning package/);
  assert.doesNotMatch(r1.reply, /What date are you planning/, "one question per message");
  assert.equal(r1.q.asked, "requirement", "their answer to the package question is read as the answer");
  // 2. They answer the date instead; then the guests. The services question is not asked again in other words.
  const r2 = advance(r1.q, "April", { date: "April" }, "Ash");
  assert.match(r2.reply, /How many guests|guests are you expecting/);
  const r3 = advance(r2.q, "40-50", { guests: "40-50" }, "Ash");
  assert.doesNotMatch(r3.reply, SERVICES, "never asked a second time");
  assert.equal(r3.kind, "summary");
  // 3. Inside the questions, the inclusions answer is the only question in the message.
  const mid = { ...newState({ occasion: "Wedding", location: "Rishikesh", date: "April 2027" }, "WhatsApp", "whatsapp"), stage: "asking", asked: "guests", greeted: true };
  const r4 = advance(mid, "What comes in full planning?", {}, "Ash", "", "", inclusionsAnswer("What comes in full planning?"));
  assert.doesNotMatch(r4.reply, SERVICES);
  assert.equal((r4.reply.match(/\?/g) || []).length, 1, "one question mark in the whole message");
  assert.equal(r4.q.asked, null, "a bare 'yes' to 'more details?' is not saved as the guest count");
  // 4. The guard drops a services question added after "Would you like more details?".
  const both = `${inclusionsAnswer("full planning")}\n\nWould you like help with full planning, decoration only, or both?`;
  const g = checkOutgoing({ msg: both });
  assert.equal(g.action, "send");
  assert.doesNotMatch(g.msg, SERVICES);
  assert.match(g.msg, /Would you like more details\?/);
});

test("Meet: a message our reply already follows, which the run before had read, is not answered again", async () => {
  const { answeredByChat, readKey } = await import("../lib/dupe.mjs");
  const { readFileSync } = await import("node:fs");
  // The chat as Instagram shows it when the second run starts: three messages from Meet, then our welcome (the run before read all three).
  const chat = [
    { from: "customer", text: "I am getting married." }, { from: "customer", text: "Dates 9-11th Jan 2026" }, { from: "customer", text: "200 guests" },
    { from: "us", text: "Hello Meet,\n\nWelcome to Saffron Collective! Which city or destination are you considering?" },
  ];
  const earlier = readKey(chat); // what the first run read as the newest message
  assert.equal(earlier, "200 guests");
  assert.equal(answeredByChat({ history: chat, text: "Dates 9-11th Jan 2026\n200 guests", readNewest: earlier }), true, "answered with the others: nothing more is sent");
  // a message that arrived AFTER the first run read the chat is not covered, even though our reply is shown after it
  const late = [{ from: "customer", text: "Hi" }, { from: "customer", text: "Kindly let me know the cost range" }, { from: "us", text: "Welcome" }];
  assert.equal(answeredByChat({ history: late, text: "Kindly let me know the cost range", readNewest: "Hi" }), false);
  // a new message after our reply is always read; the same words again after our reply too
  assert.equal(answeredByChat({ history: [...chat, { from: "customer", text: "200 guests" }], text: "200 guests", readNewest: earlier }), false);
  assert.equal(answeredByChat({ history: chat, text: "200 guests", readNewest: "" }), false, "nothing known about what the run before read: read as new");
  for (const f of ["ig-process-background", "wati-process-background"]) assert.match(readFileSync(new URL(`../netlify/functions/${f}.mjs`, import.meta.url), "utf8"), /answeredByChat\(\{/, `${f} uses it`);
});

test("Rishabh and Anmol: choosing the call type later is an answer, and an off-topic reply gets a short thank-you before the same question", async () => {
  const { advance, newState, DEFER_CALL } = await import("../lib/qualify.mjs");
  const { checkOutgoing } = await import("../lib/guard.mjs");
  // Rishabh: "Can I choose later once I know more about the founders?" to "Google Meet video call or a phone call?"
  const call = { ...newState({ occasion: "Wedding", date: "Nov 2027", location: "Delhi", guests: "150", requirement: "Planning" }, "Instagram", "instagram"), stage: "call" };
  for (const said of ["Can I choose later once I know more about the founders?", "I will decide later", "let you know later", "once I know more I will pick"]) assert.ok(DEFER_CALL.test(said), said);
  for (const no of ["Google Meet please", "What is the call for?", "phone call"]) assert.ok(!DEFER_CALL.test(no), no);
  const r = advance(call, "Can I choose later once I know more about the founders?", {}, "Rishabh");
  assert.equal(r.kind, "call-pref");
  assert.equal(r.q.stage, "done");
  assert.match(r.reply, /no pressure/);
  assert.match(r.reply, /20 minutes/, "the founders' call, from the facts");
  assert.doesNotMatch(r.reply, /member of our team will get back/, "not the generic hold");
  // Anmol: he answered "guests?" with "Destination wedding". The same question is not sent in the same words (the repeat check would hand him over).
  const asked = "Delhi NCR, lovely! That gives us a great starting point for your November 2027 wedding. \u{1F33C}\n\nRoughly how many guests are you expecting?";
  const q = { ...newState({ occasion: "Wedding", date: "November 2027", location: "Delhi NCR area", number: "+919958001049" }, "Instagram", "instagram"), stage: "asking", asked: "guests", greeted: true, numAfter: "date" };
  const a = advance(q, "Destination wedding", { occasion: "Wedding" }, "Anmol");
  assert.equal(a.kind, "ask");
  assert.match(a.reply, /^Noted, thank you!\n\nRoughly how many guests/);
  assert.equal(checkOutgoing({ msg: a.reply, lastIn: "Destination wedding", prev: { lastOut: Date.now() - 30_000, lastOutText: asked } }).action, "send", "it is not a repeat any more");
  // an answer to the question is still just the next question, with no extra words
  assert.doesNotMatch(advance(q, "120", { guests: "120" }, "Anmol").reply, /^Noted, thank you/);
});

test("Dr. Anjani: 'WhatsApp text' to the call question is an answer: no call is offered and the question is not asked again", async () => {
  const { advance, newState, prefersText } = await import("../lib/qualify.mjs");
  const { REASONS } = await import("../lib/needsteam.mjs");
  const call = { ...newState({ occasion: "Wedding", date: "March 2027", location: "Rishikesh", guests: "200", requirement: "Planning + Decoration", number: "+917016077735" }, "Instagram", "instagram"), stage: "call", confirmed: true };
  for (const said of ["WhatsApp text", "whatsapp", "Just text me", "message me on WhatsApp", "chat only please", "no call, text is fine", "WhatsApp message"]) assert.ok(prefersText(said), said);
  for (const no of ["WhatsApp video call", "Google Meet", "phone call", "text me on my mobile", "What is the call for?", "video call on WhatsApp please", "Ok"]) assert.ok(!prefersText(no), no);
  const r = advance(call, "WhatsApp text", {}, "Anjani");
  assert.equal(r.kind, "call-text", "an answer, not 'Just to check' again");
  assert.equal(r.q.stage, "done");
  assert.equal(r.q.callPref, "text");
  assert.doesNotMatch(r.reply, /Google Meet|phone call|available times/, "no call, no times");
  assert.match(r.reply, /message you on WhatsApp/);
  assert.ok(REASONS["prefers-text"], "the team is told to message her");
  // the old behaviour: a real call answer is unchanged
  assert.equal(advance(call, "Google Meet please", {}, "Anjani").kind, "call-pref");
});

test("Neha: 'share the details here only' refuses the number for good, and the package question she answered is not asked again", async () => {
  const { advance, newState, HERE_ONLY } = await import("../lib/qualify.mjs");
  const { packageReply, PACKAGE_CLARIFY } = await import("../lib/facts.mjs");
  for (const said of ["It would be great if you can share the details here only", "here only please", "right here is fine", "Can we do this on Instagram only", "no need for a call"]) assert.ok(HERE_ONLY.test(said), said);
  for (const no of ["Rishikesh", "200 guests", "Here is my number 9876543210", "Entire wedding package"]) assert.ok(!HERE_ONLY.test(no), no);
  // she answered the package question ("Entire wedding may be in feb"), then was asked for her number
  const q = { ...newState({ occasion: "Wedding", location: "Rishikesh river bank", date: "February 2027", requirement: "Entire wedding" }, "Instagram", "instagram"), stage: "asking", asked: "number", greeted: true, serviceAsked: true, numAfter: "date" };
  delete q.fields.number;
  const pre = packageReply(q);
  assert.doesNotMatch(pre, /Are you looking for a package/, "the package question is not asked again");
  assert.match(pre, /flat fee/, "she gets the published answer for the entire wedding");
  const r = advance(q, "It would be great if you can share the details here only", {}, "Neha", "", "", pre);
  assert.equal(r.q.fields.number, "Not shared", "a refusal is recorded even when we answer first");
  assert.doesNotMatch(r.reply, /mobile number/, "the number is not asked again");
  assert.match(r.reply, /guests/, "the flow carries on with the next question");
  // the next message ("Entire wedding package") does not bring the number question back either
  const r2 = advance(r.q, "Entire wedding package", {}, "Neha", "", "", packageReply(r.q));
  assert.doesNotMatch(r2.reply, /mobile number/);
  // packageReply: asked before but not answered still never repeats the question; never asked, it is asked
  assert.doesNotMatch(packageReply({ serviceAsked: true, fields: {} }), /Are you looking for a package/);
  assert.equal(packageReply({ fields: {} }), PACKAGE_CLARIFY);
});

test("Ruchi: a lead who answers the package question and sends two quick date messages gets each question once and is never handed over", async () => {
  const { advance, newState } = await import("../lib/qualify.mjs");
  const { checkOutgoing } = await import("../lib/guard.mjs");
  let q = { ...newState({ occasion: "Wedding" }, "WhatsApp", "whatsapp"), stage: "asking", asked: "requirement", greeted: true, serviceAsked: true };
  const turn = (text, ex) => { const r = advance(q, text, ex, "Ruchi"); q = r.q; return r; };
  const a = turn("Entire wedding", { requirement: "Entire wedding" });
  assert.match(a.reply, /^What date are you planning/, "the date question was not already put with the package question");
  const b = turn("14 th April", { date: "14 th April" });
  assert.match(b.reply, /^Which city or destination/);
  const c = turn("April", { date: "April" });
  assert.match(c.reply, /^Noted, thank you!\n\nWhich city or destination/, "the second quick message gets a short thank-you, not the same words again");
  assert.equal(checkOutgoing({ msg: c.reply, lastIn: "April", prev: { lastOut: Date.now() - 20_000, lastOutText: b.reply } }).action, "send", "so it is not read as a repeat and the lead is not handed to the team");
});

test("Ashita: 'Thu 3rd dec 3:30' is a time of her own, not the third offered time", async () => {
  const { chooseSlot } = await import("../lib/consult.mjs");
  const ist = (m, d, h, mi) => Date.UTC(2026, m, d, h, mi) - 5.5 * 3600_000;
  const slots = [ist(11, 3, 15, 30), ist(11, 4, 16, 30), ist(11, 5, 11, 0)]; // the three times she was offered
  const now = Date.UTC(2026, 10, 26, 7, 0);
  // she typed the first offered time out in full: that is the first time, not the third
  for (const said of ["Thu 3rd dec 3:30", "I said thursday 3rd dec 3:30pm", "3rd december 3:30 pm", "Thursday the 3rd at 3:30"]) assert.equal(chooseSlot(said, slots, now), 0, said);
  // a day and time we did not offer is still her own time
  assert.equal(chooseSlot("Wed 2nd dec 5pm", slots, now), "none");
  // an ordinal with no date or time is still a pick, and a date that fits an offered time still picks it
  assert.equal(chooseSlot("the 3rd one", slots, now), 2);
  assert.equal(chooseSlot("3rd", slots, now), 2);
  assert.equal(chooseSlot("second please", slots, now), 1);
  assert.equal(chooseSlot("Fri 4th dec 4:30 pm", slots, now), 1);
});

test("Nikhil: '5 dec 5.30pm' with his number picks the offered Sat 5 Dec 5:30 pm instead of offering new times", async () => {
  const { chooseSlot } = await import("../lib/consult.mjs");
  const { parseRequest } = await import("../lib/calendar.mjs");
  const ist = (m, d, h, mi) => Date.UTC(2026, m, d, h, mi) - 5.5 * 3600_000;
  const slots = [ist(11, 4, 13, 0), ist(11, 5, 17, 30), ist(11, 6, 11, 30)]; // Fri 4 Dec 1:00, Sat 5 Dec 5:30, Sun 6 Dec 11:30
  const now = Date.UTC(2026, 10, 27, 13, 10);
  for (const said of ["5 dec 5.30pm 8987496486", "5 dec 5.30pm", "5 dec 5.30 pm", "Sat 5 dec 5.30pm", "5 dec 5:30pm 8987496486"]) assert.equal(chooseSlot(said, slots, now), 1, said);
  assert.equal(parseRequest("5 dec 5.30pm", now).minutes, 17 * 60 + 30);
  // another time with a dot is still read as her own time, and an unreadable clock never counts as a named time
  assert.equal(chooseSlot("5 dec 7.15pm", slots, now), "none");
  assert.equal(parseRequest("call me at 30pm", now)?.explicit ?? false, false);
});

test("Chinmai: 'What all do you guys plan?' is a question we answer, even when Claude's reading did not flag it, not the generic hand-over", async () => {
  const { askedUs } = await import("../lib/understand.mjs");
  const { advance, newState } = await import("../lib/qualify.mjs");
  const { HOLD_QUESTION } = await import("../lib/facts.mjs");
  const text = "What all do you guys plan?";
  // Claude's own reading comes first
  assert.equal(askedUs({ intent: "question", asksUs: "what services we plan" }, text), "what services we plan");
  // the reading missed it (read as a plain question, as "other", or no reading at all): a message built as a question is still one
  assert.equal(askedUs({ intent: "question", asksUs: "" }, text), text);
  assert.equal(askedUs({ intent: "other", asksUs: "" }, text), text);
  assert.equal(askedUs(null, text), text);
  assert.equal(askedUs({ intent: "question", asksUs: "" }, "tell me what you plan"), "", "no question mark and no question word: only Claude's reading counts");
  // an answer, a call request, a contact or a correction is never turned into a question
  for (const intent of ["answering", "wants_call", "sharing_contact", "correcting", "confused", "complaint"]) assert.equal(askedUs({ intent, asksUs: "" }, "How about March?"), "", intent);
  assert.equal(askedUs({ intent: "answering", asksUs: "" }, "80-100"), "");
  // with that question answered up front, the chat is not handed over and the next question is still asked
  const o = { ...newState({ occasion: "Wedding", date: "March 2027" }, "Instagram", "instagram"), stage: "asking", asked: "guests", greeted: true, numAfter: "date" };
  o.fields.number = "+919315596663"; o.fields.location = "Within 4 hours from east Delhi";
  const withoutAnswer = advance(o, text, { readIntent: "question" }, "Chinmai");
  assert.equal(withoutAnswer.kind, "escalate", "that is what happened to her: nothing answered the question");
  const r = advance(o, text, { readIntent: "question" }, "Chinmai", "", "", HOLD_QUESTION);
  assert.notEqual(r.kind, "escalate");
  assert.match(r.reply, /Founders will answer/i);
  assert.match(r.reply, /guests/i);
  // both channels use it
  const { readFileSync } = await import("node:fs");
  for (const f of ["../netlify/functions/ig-process-background.mjs", "../netlify/functions/wati-process-background.mjs"]) assert.match(readFileSync(new URL(f, import.meta.url), "utf8"), /askedUs\(read, text, chat1\)/, f);
});

test("Rupali: 'this is my fiancé's number' is not her city, and 'and jim Corbett' adds a second place instead of being dropped", async () => {
  const { advance, newState } = await import("../lib/qualify.mjs");
  let q = { ...newState({ occasion: "Wedding", date: "November 2027" }, "Instagram", "instagram"), stage: "asking", asked: "location", greeted: true, numAfter: "date" };
  q.fields.number = "+918588049867";
  const turn = (t, ex = {}) => { const r = advance(q, t, ex, "Rupali"); q = r.q; return r; };
  const a = turn("this is my fiancé’s number");
  assert.equal(q.fields.location, undefined, "a remark about the number is not a place");
  assert.equal(q.asked, "location", "the city question stays open");
  assert.match(a.reply, /^Noted, thank you!\n\nWhich city or destination/, "and it is not the same words as a second ago");
  turn("Rishikesh", { location: "Rishikesh" });
  assert.equal(q.fields.location, "Rishikesh");
  const c = turn("and jim Corbett", { location: "Jim Corbett" });
  assert.equal(q.fields.location, "Rishikesh, Jim Corbett");
  assert.match(c.reply, /^Noted, thank you!\n\nRoughly how many guests/, "short thank-you, not the guests question again in the same words");
  // a real place that happens to sit after a number word is still saved
  const d = { ...newState({ occasion: "Wedding", date: "May 2027" }, "Instagram", "instagram"), stage: "asking", asked: "location", greeted: true, numAfter: "date" };
  assert.equal(advance(d, "Udaipur", {}, "X").q.fields.location, "Udaipur");
});

test("Claude's reading decides: a message Claude did not read as an answer is never saved word for word as the answer", async () => {
  const { advance, newState } = await import("../lib/qualify.mjs");
  const open = () => { const o = { ...newState({ occasion: "Wedding", date: "November 2027" }, "Instagram", "instagram"), stage: "asking", asked: "location", greeted: true, numAfter: "date" }; o.fields.number = "+918588049867"; return o; };
  // words no pattern knows about, read by Claude as something other than an answer: kept out of the answer
  for (const intent of ["other", "sharing_contact", "question", "complaint", "wants_call", "correcting"]) {
    const r = advance(open(), "she picked this one for her family", { readIntent: intent }, "Rupali");
    assert.equal(r.q.fields.location, undefined, `intent ${intent} must not become the city`);
    assert.equal(r.q.asked, "location", `the city question stays open after ${intent}`);
  }
  // Claude read it as an answer: saved, as before
  assert.equal(advance(open(), "Udaipur", { readIntent: "answering" }, "X").q.fields.location, "Udaipur");
  // no reading available (older path): behaves as before
  assert.equal(advance(open(), "Udaipur", {}, "X").q.fields.location, "Udaipur");
});

test("Not understood: when Claude cannot make sense of the reply, we apologise, say so, and ask the same question again", async () => {
  const { advance, newState } = await import("../lib/qualify.mjs");
  const o = { ...newState({ occasion: "Wedding", date: "November 2027" }, "Instagram", "instagram"), stage: "asking", asked: "location", greeted: true, numAfter: "date" };
  o.fields.number = "+918588049867";
  const r = advance(o, "hmm that thing we discussed", { readIntent: "other" }, "Rupali");
  assert.match(r.reply, /^Sorry, I did not understand that\.\n\nWhich city or destination/);
  assert.equal(r.q.asked, "location");
  assert.equal(r.q.fields.location, undefined);
});

test("Aayush: 'if there is a sooner spot that would be great ?' looks for an earlier time and otherwise says these are the earliest", async () => {
  const { startConsult, consultTurn } = await import("../lib/consult.mjs");
  const slots = [IST("2026-12-04T12:00:00"), IST("2026-12-05T15:30:00"), IST("2026-12-06T11:30:00")];
  const base = { ...newState({}, "Instagram", "instagram"), stage: "done", callPref: "phone", fields: { number: "+919876543210", occasion: "Wedding" } };
  const same = { offer: async () => slots };
  const s = await startConsult(base, same);
  const a = await consultTurn(s.q, "if there is a sooner spot that would be great ?", same);
  assert.notEqual(a.escalate, "lead-question", "not the generic hand-over");
  assert.equal(a.escalate, undefined, "L184: no handover; sorry, and pick one of the times above");
  assert.match(a.reply, /Sorry, we do not have a slot free/);
  assert.doesNotMatch(a.reply, /personally get back/);
  // an earlier time has opened up since: it is offered, the chat stays open for a pick
  const earlier = { offer: async () => [IST("2026-12-02T12:00:00"), ...slots.slice(0, 2)] };
  const b = await consultTurn(s.q, "anything sooner?", earlier);
  assert.equal(b.kind, "slots-offered");
  assert.equal(b.q.stage, "slots");
  assert.match(b.reply, /1\. Wed, 2 Dec, 12:00 pm/);
  // a real question about something else still goes to a person
  const c = await consultTurn(s.q, "will the founders be on the call?", same);
  assert.equal(c.escalate, "lead-question");
});

test("Sani: 'Can we do it little early?' asks for an earlier time, so she is not handed to a person with the generic reply", async () => {
  const { startConsult, consultTurn } = await import("../lib/consult.mjs");
  const slots = [IST("2026-12-04T13:00:00"), IST("2026-12-05T17:30:00"), IST("2026-12-06T11:30:00")];
  const base = { ...newState({}, "Instagram", "instagram"), stage: "done", callPref: "phone", fields: { number: "+917606955868", occasion: "Wedding" } };
  const same = { offer: async () => slots };
  const s = await startConsult(base, same);
  for (const said of ["Can we do it little early?", "can we do it a bit early", "Could we make it early please?", "any early slot?"]) {
    const a = await consultTurn(s.q, said, same);
    assert.notEqual(a.escalate, "lead-question", `"${said}" is a request for an earlier time`);
    assert.equal(a.escalate, undefined, said); // L184
    assert.match(a.reply, /Sorry, we do not have a slot free/, said);
  }
  // an earlier time has opened up: it is offered and the chat stays open for a pick
  const earlier = { offer: async () => [IST("2026-11-28T17:00:00"), ...slots.slice(0, 2)] };
  const b = await consultTurn(s.q, "Can we do it little early?", earlier);
  assert.equal(b.kind, "slots-offered");
  assert.equal(b.q.stage, "slots");
  // "early" in a question about something else is still a question for a person
  const c = await consultTurn(s.q, "will the founders be early on the call?", same);
  assert.equal(c.escalate, "lead-question");
});

test("Prachi: a question that was asked is answered or said to be for the Founders, in the first message and when the last answer completes the details", async () => {
  const { advance, newState } = await import("../lib/qualify.mjs");
  const { normalizeRead, READ_SYSTEM } = await import("../lib/understand.mjs");
  const { HOLD_QUESTION } = await import("../lib/facts.mjs");
  assert.match(READ_SYSTEM, /asks_us/);
  assert.equal(normalizeRead({ intent: "answering", asks_us: "difference with and without decor" }).asksUs, "difference with and without decor");
  assert.equal(normalizeRead({ intent: "answering" }).asksUs, "");
  // first message: her question gets a line before the date question
  const first = advance(newState({}, "Instagram", "instagram"), "Hey! Do you guys do or have done weddings in Ranakpur ?", { location: "Ranakpur", occasion: "Wedding" }, "Prachi", "", "", HOLD_QUESTION);
  assert.match(first.reply, /That is a good question, and our Founders will answer it properly on the call\./);
  assert.match(first.reply, /What date are you planning/);
  assert.ok(first.reply.indexOf("good question") < first.reply.indexOf("What date"), "answer first, then our question");
  // her last answer completes the details: the answer to her question is not dropped from the summary
  const q = { ...newState({ occasion: "Wedding", date: "November 2027", location: "Ranakpur", guests: "180" }, "Instagram", "instagram"), stage: "asking", asked: "requirement", greeted: true };
  q.fields.number = "+919930047717";
  const last = advance(q, "we need planning, and help me understand the difference with and without decor", { requirement: "Planning + Decoration", readIntent: "answering" }, "Prachi", "", "", HOLD_QUESTION);
  assert.equal(last.kind, "summary");
  assert.match(last.reply, /^That is a good question/);
  assert.match(last.reply, /Here is what we have noted/);
});

test("Anmol: 'Next year' then 'In October' sent together: the nudge for a month is not sent when the next message already gave it", async () => {
  const { advance, newState } = await import("../lib/qualify.mjs");
  const { dropQuestion } = await import("../lib/guard.mjs");
  const { readFileSync } = await import("node:fs");
  const q = { ...newState({ occasion: "Wedding" }, "Instagram", "instagram"), stage: "asking", asked: "date", greeted: true };
  const a = advance(q, "Next year", { occasion: "Wedding", date: "Next year" }, "Anmol");
  assert.match(a.reply, /Even an approximate month works/);
  assert.equal(a.nudge, true, "this reply only nudges for the date");
  assert.notEqual(dropQuestion(a.reply), a.reply, "the newer message answers the date, so the question is dropped from it");
  // a reply with real content is not a nudge
  const b = advance({ ...q, asked: "location" }, "Udaipur", { location: "Udaipur" }, "Anmol");
  assert.notEqual(b.nudge, true);
  // the Instagram handler skips a nudge whose question was dropped
  const src = readFileSync(new URL("../netlify/functions/ig-process-background.mjs", import.meta.url), "utf8");
  assert.match(src, /nudge && kept !== msg/);
  assert.match(src, /send\(r\.reply, \{ nudge: r\.nudge \}\)/);
});

test("Slow Instagram: the conversation of a username is remembered so the slow list of chats is asked once, and a hanging call is given up on", async () => {
  const { getInstagramHistory, useConvCache } = await import("../lib/igapi.mjs");
  const calls = [];
  const realFetch = globalThis.fetch, realTok = process.env.INSTAGRAM_ACCESS_TOKEN;
  process.env.INSTAGRAM_ACCESS_TOKEN = "test-token";
  const mem = new Map();
  useConvCache({ get: async (u) => mem.get(u) || null, set: async (u, v) => { mem.set(u, v); }, del: async (u) => { mem.delete(u); } });
  const json = (o) => ({ ok: true, json: async () => o });
  globalThis.fetch = async (url, opts) => {
    const u = new URL(url); const path = u.pathname.replace(/^\/v24\.0\//, "");
    calls.push({ path, signal: Boolean(opts?.signal) });
    if (path === "me/conversations") return json({ data: [{ id: "conv1", participants: { data: [{ id: "99", username: "someone" }, { id: "7", username: "Rupali_Bajpai" }] } }] });
    if (path === "conv1") return json({ messages: { data: [{ id: "m2" }, { id: "m1" }] } });
    if (path === "m1") return json({ id: "m1", from: { id: "7" }, message: "hello" });
    if (path === "m2") return json({ id: "m2", from: { id: "1" }, message: "hi Rupali" });
    return { ok: false, status: 404, json: async () => ({}) };
  };
  try {
    const a = await getInstagramHistory({ username: "@_Rupali_Bajpai" });
    assert.equal(a, null, "an unknown username finds nothing");
    const b = await getInstagramHistory({ username: "rupali_bajpai" });
    assert.deepEqual(b.map((m) => `${m.from}:${m.text}`), ["customer:hello", "us:hi Rupali"]);
    const listCalls = () => calls.filter((c) => c.path === "me/conversations").length;
    assert.equal(listCalls(), 2);
    await getInstagramHistory({ username: "rupali_bajpai" });
    assert.equal(listCalls(), 2, "the second read goes straight to the conversation");
    assert.ok(calls.every((c) => c.signal), "every Instagram call has a time limit");
  } finally { globalThis.fetch = realFetch; if (realTok === undefined) delete process.env.INSTAGRAM_ACCESS_TOKEN; else process.env.INSTAGRAM_ACCESS_TOKEN = realTok; }
});

test("Connector timeouts (L99): one chat read has one budget, a send that fails does not lock the lead, and the connector answers before Netlify cuts it off", async () => {
  const { getInstagramHistory, useConvCache } = await import("../lib/igapi.mjs");
  const { withSendLock } = await import("../lib/sendlock.mjs");
  const { handleRpc } = await import("../lib/mcpops.mjs");
  const realFetch = globalThis.fetch, realTok = process.env.INSTAGRAM_ACCESS_TOKEN;
  process.env.INSTAGRAM_ACCESS_TOKEN = "test-token";
  const keepAlive = setInterval(() => {}, 100); // AbortSignal.timeout does not keep the process alive on its own
  try {
  // 1. Meta hangs on every call: the read gives up after its whole budget (not twice the per-call limit) and says "could not read" (null) so the caller uses our own record.
  const mem = new Map([["slowlead", { convId: "conv9", theirId: "9" }]]);
  useConvCache({ get: async (u) => mem.get(u) || null, set: async (u, v) => { mem.set(u, v); }, del: async (u) => { mem.delete(u); } });
  let fetches = 0;
  globalThis.fetch = (url, opts) => new Promise((_, reject) => { fetches++; opts?.signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "TimeoutError" }))); });
  try {
    const t0 = Date.now();
    const r = await getInstagramHistory({ username: "slowlead", budgetMs: 1200 });
    const took = Date.now() - t0;
    assert.equal(r, null);
    assert.ok(took < 2500, `the read ended within its budget, not after several limits (took ${took} ms)`);
    assert.ok(fetches <= 2, "a remembered conversation that hangs is not looked up again once the budget is spent");
  } finally { globalThis.fetch = realFetch; if (realTok === undefined) delete process.env.INSTAGRAM_ACCESS_TOKEN; else process.env.INSTAGRAM_ACCESS_TOKEN = realTok; }
  // 2. A send that was refused, failed or threw gives the lock back; one that went keeps it; an unknown outcome keeps it too.
  const held = new Set();
  const lock = { allow: async (k) => (held.has(k) ? false : (held.add(k), true)), release: async (k) => { held.delete(k); } };
  assert.equal((await withSendLock("k1", 1, async () => ({ ok: false, why: "Claude said not to send" }), lock)).ok, false);
  assert.equal(held.has("k1"), false, "a refused send leaves the lead free for the retry");
  assert.equal((await withSendLock("k1", 1, async () => { throw new Error("socket hang up"); }, lock)).ok, false);
  assert.equal(held.has("k1"), false, "a send that threw leaves the lead free for the retry");
  assert.equal((await withSendLock("k1", 1, async () => ({ ok: true }), lock)).ok, true);
  assert.match((await withSendLock("k1", 1, async () => ({ ok: true }), lock)).why, /last five minutes/, "after a real send, a second send is refused");
  await withSendLock("k2", 1, async () => { throw new Error("ManyChat did not answer in time; the message may or may not have gone, so read the chat before sending again"); }, lock);
  assert.equal(held.has("k2"), true, "when it is unknown whether the message went, the lock stays so it cannot go twice");
  // 3. The connector answers itself before Netlify's 30 seconds, and says plainly what is unknown.
  const slow = await handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "send_message", arguments: { who: "x", text: "hi" } } }, { budgetMs: 80, find: () => new Promise(() => {}) });
  assert.equal(slow.result.isError, true);
  assert.match(slow.result.content[0].text, /outcome is unknown: read the chat/);
  const slowRead = await handleRpc({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "read_chat", arguments: { who: "x" } } }, { budgetMs: 80, find: () => new Promise(() => {}) });
  assert.match(slowRead.result.content[0].text, /Nothing was changed/);
  } finally { clearInterval(keepAlive); }
});

test("Connector timeouts (L99): the pre-send check and the ManyChat send have time limits", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  assert.match(read("lib/presend.mjs"), /GATE_BUDGET_MS/); assert.match(read("lib/presend.mjs"), /timeoutMs: Math\.max\(1000, budgetMs/);
  assert.match(read("lib/operator.mjs"), /AbortSignal\.timeout\(timeoutMs\)/);
  assert.match(read("lib/manychat.mjs"), /AbortSignal\.timeout\(8000\)/);
  assert.match(read("lib/operatordeps.mjs"), /budgetMs: 6000/);
});

test("Slow lookup (L100): every saved contact is not read one after another, so finding a lead for the connector takes seconds, not half a minute", async () => {
  const { listIgContacts } = await import("../lib/igstate.mjs");
  const { listContacts } = await import("../lib/contacts.mjs");
  const keys = Array.from({ length: 150 }, (_, i) => `c:${1000 + i}`);
  const st = {
    list: async () => ({ blobs: keys.map((key) => ({ key })) }),
    get: async (key) => { await new Promise((r) => setTimeout(r, 20)); const n = Number(key.slice(2)); return n % 10 === 0 ? { name: `no questions ${n}` } : { q: { stage: "slots" }, name: `Lead ${n}`, lastIn: n }; },
  };
  const t0 = Date.now();
  const ig = await listIgContacts(600, { st });
  const took = Date.now() - t0;
  assert.equal(ig.length, 135, "contacts with no questions state are still left out");
  assert.deepEqual(ig.slice(0, 3).map((c) => c.sid), ["1001", "1002", "1003"], "the order is kept");
  assert.ok(took < 1200, `150 reads of 20 ms each ran together, not one by one (took ${took} ms; one by one is 3000 ms)`);
  const t1 = Date.now();
  const wa = await listContacts({ st });
  assert.equal(wa.length, 150); assert.equal(wa[0][0], "1000");
  assert.ok(Date.now() - t1 < 1200, "the WhatsApp contacts are read together too");
  const { readFileSync } = await import("node:fs");
  assert.match(readFileSync(new URL("../netlify/functions/operator-mcp.mjs", import.meta.url), "utf8"), /Promise\.all\(\[listContacts\(\), listIgContacts\(600, \{ all: true \}\)\]\)/);
});

test("Deleted ManyChat contact (L101): a lead ManyChat no longer has is still written to through the Instagram API, and only for that reason", async () => {
  const { sendInstagramText } = await import("../lib/manychat.mjs");
  const { useConvCache } = await import("../lib/igapi.mjs");
  const { withChat, exemptFromGate } = await import("../lib/readgate.mjs");
  const real = { fetch: globalThis.fetch, dry: process.env.DRY_RUN, mc: process.env.MANYCHAT_API_TOKEN, ig: process.env.INSTAGRAM_ACCESS_TOKEN };
  process.env.DRY_RUN = "false"; process.env.MANYCHAT_API_TOKEN = "mc"; process.env.INSTAGRAM_ACCESS_TOKEN = "ig";
  const mem = new Map();
  useConvCache({ get: async (u) => mem.get(u) || null, set: async (u, v) => { mem.set(u, v); }, del: async (u) => { mem.delete(u); } });
  const calls = [];
  let manychat = { ok: false, status: 400, body: { status: "error", message: "Validation error", details: { messages: [{ message: "Subscriber is not active" }] } } };
  globalThis.fetch = async (url, opts = {}) => {
    const u = new URL(url); calls.push(`${opts.method || "GET"} ${u.hostname}${u.pathname}`);
    if (u.hostname === "api.manychat.com") return { ok: manychat.ok, status: manychat.status, json: async () => manychat.body };
    if (u.pathname.endsWith("/me/conversations")) return { ok: true, json: async () => ({ data: [{ id: "c1", participants: { data: [{ id: "55", username: "someone" }, { id: "777", username: "Old_Fashioned_Gypsy" }] } }] }) };
    if (u.pathname.endsWith("/me/messages")) { calls.push("BODY " + opts.body); return { ok: true, json: async () => ({ message_id: "m1" }) }; }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  try {
    await withChat(async () => {
      exemptFromGate("123");
      const r = await sendInstagramText("123", "Hello there", { username: "old_fashioned_gypsy" });
      assert.equal(r.via, "instagram-api", "the contact was deleted in ManyChat: Meta's API sends it");
      const sent = calls.find((c) => c.startsWith("BODY "));
      assert.deepEqual(JSON.parse(sent.slice(5)), { recipient: { id: "777" }, message: { text: "Hello there" } });
      // Any other ManyChat error is not a reason to send a second way: nothing could go twice.
      calls.length = 0; manychat = { ok: false, status: 500, body: { status: "error", message: "Internal error" } };
      await assert.rejects(() => sendInstagramText("123", "Hello there", { username: "old_fashioned_gypsy" }), /ManyChat 500/);
      assert.ok(!calls.some((c) => c.includes("/me/messages")), "no second send after another kind of error");
      // When Meta cannot send either, the owner is told both reasons.
      manychat = { ok: false, status: 400, body: { status: "error", details: { messages: [{ message: "Subscriber is not active" }] } } };
      const fetch1 = globalThis.fetch;
      globalThis.fetch = async (url, opts) => { const u = new URL(url); return u.pathname.endsWith("/me/messages") ? { ok: false, status: 400, json: async () => ({ error: { code: 10, message: "Application does not have permission for this action" } }) } : fetch1(url, opts); };
      await assert.rejects(() => sendInstagramText("123", "Hello there", { username: "old_fashioned_gypsy" }), /Subscriber is not active[\s\S]*Instagram API 400 code=10/);
    });
  } finally {
    globalThis.fetch = real.fetch;
    for (const [k, v] of [["DRY_RUN", real.dry], ["MANYCHAT_API_TOKEN", real.mc], ["INSTAGRAM_ACCESS_TOKEN", real.ig]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    useConvCache({ get: async () => null, set: async () => {}, del: async () => {} });
  }
});

const leadDeps = (contacts, histories = {}) => {
  const log = { rekey: [] }, idx = new Map();
  return {
    log, idx, contacts, histories,
    getIg: async (sid) => contacts[sid] || {},
    saveIg: async (sid, patch) => { contacts[sid] = { ...(contacts[sid] || {}), ...patch }; return contacts[sid]; },
    list: async () => Object.entries(contacts).filter(([, c]) => c.q && !c.mergedInto).map(([sid, c]) => ({ sid, ...c })),
    history: async (sid) => histories[sid] || [],
    saveHistory: async (sid, h) => { histories[sid] = h; },
    rekey: async (a, b) => { log.rekey.push([a, b]); },
    idx: { get: async (k) => idx.get(k) ?? null, set: async (k, v) => { idx.set(k, v); } },
    now: () => 1_000_000,
  };
};

test("Deleted ManyChat contact (L102): a lead who writes again under a new ManyChat id keeps her chat, her details and her booked call", async () => {
  const { identifyLead } = await import("../lib/adopt.mjs");
  const { listIgContacts } = await import("../lib/igstate.mjs");
  const old = { username: "Old_Fashioned_Gypsy", name: "Chinmai", q: { stage: "asking", asked: "guests", fields: { date: "March 2027", number: "+919315596663" }, callBooked: { eventId: "ev1" } }, esc: true, lastIn: 100, firstIn: 50 };
  const contacts = { "111": old, "999": {} };
  const histories = { "111": [{ from: "customer", text: "March", t: 1 }, { from: "us", text: "Which city?", t: 2 }], "999": [{ from: "customer", text: "Hi again", t: 3 }] };
  const deps = leadDeps(contacts, histories);
  const r = await identifyLead({ sid: "999", username: "@old_fashioned_gypsy" }, deps); // a chat saved before the index existed is found by her handle
  assert.equal(r.ok, true);
  assert.equal(r.from, "111");
  assert.equal(contacts["999"].q.stage, "asking", "the stage carries over, so the questions are not asked again");
  assert.equal(contacts["999"].q.fields.date, "March 2027");
  assert.equal(contacts["999"].q.callBooked.eventId, "ev1", "a booked call is not forgotten");
  assert.equal(contacts["999"].esc, true, "a chat handed to a person stays handed over");
  assert.equal(contacts["999"].firstIn, 50, "when she first wrote is kept");
  assert.deepEqual(histories["999"].map((m) => m.text), ["March", "Which city?", "Hi again"], "the old chat comes first, the new message last");
  assert.equal(contacts["111"].mergedInto, "999", "the old record is marked, not deleted");
  assert.deepEqual(deps.log.rekey, [["111", "999"]], "her sheet row takes the new id, so there is one row");
  // Not a stranger's: another username, or an id that already has a chat, adopts nothing.
  assert.equal((await identifyLead({ sid: "555", username: "someone_else" }, leadDeps({ "111": { ...old }, "555": {} }))).from, undefined);
  assert.equal((await identifyLead({ sid: "999", username: "old_fashioned_gypsy" }, leadDeps({ "111": old, "999": { q: { stage: "asking" } } }))).from, undefined);
  assert.equal((await identifyLead({ sid: "999", username: "" }, leadDeps({ "111": old, "999": {} }))).from, undefined, "no username, nothing to match on");
  // A carried-over record is not listed twice.
  const st = { list: async () => ({ blobs: [{ key: "c:111" }, { key: "c:999" }] }), get: async (k) => (k === "c:111" ? { q: { stage: "asking" }, mergedInto: "999", username: "x" } : { q: { stage: "asking" }, username: "x" }) };
  assert.deepEqual((await listIgContacts(600, { st })).map((c) => c.sid), ["999"]);
});

test("Permanent lead identity (L103): her Instagram id, not her ManyChat id or handle, says who she is, and a failed check is never taken for a stranger", async () => {
  const { identifyLead } = await import("../lib/adopt.mjs");
  const q = { stage: "asking", fields: { date: "Dec 2026" }, callBooked: { eventId: "ev9" } };
  const contacts = { "111": { username: "first_handle", q, lastIn: 10 } };
  const deps = leadDeps(contacts, { "111": [{ from: "customer", text: "hello", t: 1 }] });
  // First time we see her with an Instagram id: the index learns it, nothing moves.
  const a = await identifyLead({ sid: "111", username: "first_handle", igId: "777" }, deps);
  assert.equal(a.ok, true); assert.equal(a.from, undefined);
  assert.equal(contacts["111"].leadKey, a.key, "the permanent key is saved on her record");
  // Contact deleted, handle renamed, new ManyChat id: the Instagram id still finds her.
  contacts["222"] = {};
  const b = await identifyLead({ sid: "222", username: "renamed_handle", igId: "777" }, deps);
  assert.equal(b.key, a.key, "same person, same key");
  assert.equal(b.from, "111");
  assert.equal(contacts["222"].q.callBooked.eventId, "ev9", "details and booked call follow her");
  // It happens again: the chain is followed from her latest id, not the first.
  contacts["333"] = {};
  const c = await identifyLead({ sid: "333", username: "renamed_handle", igId: "" }, deps); // even if ManyChat gave no Instagram id, the handle still finds her
  assert.equal(c.key, a.key); assert.equal(c.from, "222");
  assert.deepEqual(deps.log.rekey, [["111", "222"], ["222", "333"]]);
  // Asked again for the id she already has: nothing is carried twice.
  const d = await identifyLead({ sid: "333", username: "renamed_handle", igId: "777" }, deps);
  assert.equal(d.ok, true); assert.equal(d.from, undefined);
  assert.equal(deps.log.rekey.length, 2);
  // A different person who happens to share nothing is a new lead.
  contacts["444"] = {};
  const e = await identifyLead({ sid: "444", username: "someone_else", igId: "888" }, deps);
  assert.notEqual(e.key, a.key); assert.equal(e.from, undefined); assert.equal(e.isNew, true);
  // ManyChat's own unfilled placeholder is not a handle: strangers who share it are not one lead.
  const ph = leadDeps({ "10": { username: "{{ig_username}}", q: { stage: "asking" }, lastIn: 5 }, "11": {} });
  const p1 = await identifyLead({ sid: "10", username: "{{ig_username}}", igId: "" }, ph);
  const p2 = await identifyLead({ sid: "11", username: "{{ig_username}}", igId: "" }, ph);
  assert.notEqual(p1.key, p2.key); assert.equal(p2.from, undefined, "two strangers with no real handle are never merged");
  // A failed check says so. It is not "unknown".
  const broken = { ...leadDeps({}), getIg: async () => { throw new Error("blob store unavailable"); } };
  const f = await identifyLead({ sid: "555", username: "x", igId: "1" }, broken);
  assert.equal(f.ok, false); assert.match(f.error, /unavailable/);
  assert.equal((await identifyLead({ sid: "", username: "x" }, deps)).ok, false);
  // The handler: on a failed check twice it hands to the team and sends nothing, and it checks before anything is queued or answered.
  const src = (await import("node:fs")).readFileSync(new URL("../netlify/functions/ig-process-background.mjs", import.meta.url), "utf8");
  const at = (re) => src.search(re);
  assert.ok(at(/identifyLead\(\{ sid, username, igId, metaId \}\)/) > 0, "the handler identifies the lead");
  assert.ok(at(/identity-check-failed/) > at(/identifyLead\(/), "a failed check is logged for the team");
  assert.match(src, /identity-check-failed[\s\S]{0,400}return ok\("handed to the team/, "and the agent stays quiet");
  assert.ok(at(/identifyLead\(/) < at(/queueMessage\(sid/), "the check comes before the message is queued or answered");
});

test("Permanent ids for the chats already open (L104): the backfill reads every Meta chat, matches by handle, previews without writing, and a renamed lead is then found by Meta's id", async () => {
  const { listInstagramChats, lookupMetaId, probeInstagramSend, useConvCache } = await import("../lib/igapi.mjs");
  const { backfillIds, reportText } = await import("../lib/idbackfill.mjs");
  const { identifyLead } = await import("../lib/adopt.mjs");
  const real = { fetch: globalThis.fetch, ig: process.env.INSTAGRAM_ACCESS_TOKEN };
  process.env.INSTAGRAM_ACCESS_TOKEN = "test-token";
  useConvCache({ get: async () => null, set: async () => {}, del: async () => {} });
  const calls = [];
  const chat = (n, u) => ({ id: `c${n}`, participants: { data: [{ id: "9000", username: "saffron_owner" }, { id: String(n), username: u }] } });
  const pages = { "": { data: [chat(101, "Anita_Wed")], paging: { cursors: { after: "P2" }, next: "x" } }, P2: { data: [chat(102, "second_one"), chat(103, "renamed_new")], paging: { cursors: { after: "P3" } } } };
  globalThis.fetch = async (url, opts = {}) => {
    const u = new URL(String(url)); calls.push(`${opts.method || "GET"} ${u.pathname}`);
    if (u.pathname.endsWith("/me/messages")) return new Response(JSON.stringify({ error: { code: 100, message: "No matching user found" } }), { status: 400 });
    if (u.pathname.endsWith("/me/conversations")) return new Response(JSON.stringify(pages[u.searchParams.get("after") || ""]), { status: 200 });
    if (u.pathname.endsWith("/me")) return new Response(JSON.stringify({ user_id: "9000", username: "saffron_owner" }), { status: 200 });
    return new Response("{}", { status: 404 });
  };
  try {
    // Paging: the second page is read too, and the owner is not listed as a lead.
    const seen = await listInstagramChats({ budgetMs: 5000 });
    assert.equal(seen.complete, true); assert.equal(seen.pages, 2);
    assert.deepEqual(seen.chats.map((c) => [c.username, c.theirId]), [["anita_wed", "101"], ["second_one", "102"], ["renamed_new", "103"]]);
    assert.equal(await lookupMetaId("@Renamed_New"), "", "the newest 50 chats only: a chat on page two is not found by the quick look-up");
    assert.equal(await lookupMetaId("anita_wed"), "101");
    // A made-up recipient: the answer shows the permission is there; nothing can be delivered.
    assert.equal((await probeInstagramSend()).verdict, "permission-ok");
    const noPerm = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify({ error: { code: 10, message: "(#10) This endpoint requires the 'instagram_business_manage_messages' permission" } }), { status: 403 });
    assert.equal((await probeInstagramSend()).verdict, "no-permission");
    globalThis.fetch = noPerm;
    // The backfill: a preview writes nothing; applying saves a key and Meta's id for every lead that can be matched.
    const leads = [
      { sid: "1", name: "Anita", username: "Anita_Wed", q: { stage: "asking" }, lastIn: 10 },
      { sid: "2", name: "Second", username: "second_one", q: { stage: "asking" }, lastIn: 20 },
      { sid: "3", name: "Ghost", username: "not_in_meta", q: { stage: "asking" }, lastIn: 30 },
      { sid: "4", name: "", username: "{{ig_username}}", q: { stage: "asking" }, lastIn: 40 },
      { sid: "5", name: "Anita again", username: "anita_wed", q: { stage: "asking" }, lastIn: 50 },
    ];
    const idx = new Map(), saved = {};
    const store = (now) => ({ getIg: async (sid) => saved[sid] || leads.find((l) => l.sid === sid) || {}, saveIg: async (sid, p) => { saved[sid] = { ...(saved[sid] || {}), ...p }; }, list: async () => [], history: async () => [], saveHistory: async () => {}, rekey: async () => {}, idx: { get: async (k) => idx.get(k) ?? null, set: async (k, v) => { idx.set(k, v); } }, now: () => now });
    const mkDeps = () => ({ chats: () => listInstagramChats({ budgetMs: 5000 }), leads: async () => leads.map((l) => ({ ...l })), info: async () => ({ text: "", igId: "" }), now: () => 1, identify: (a) => identifyLead(a, store(5)) });
    const prev = await backfillIds({ apply: false }, mkDeps());
    assert.equal(idx.size, 0, "a preview writes nothing");
    assert.equal(prev.matched, 3, "both saved chats of the same person match"); assert.deepEqual(prev.notFound, ["Ghost"]); assert.equal(prev.noHandle.length, 1);
    assert.equal(prev.duplicates.length, 1, "the same person saved twice is reported, not merged");
    assert.match(reportText(prev), /PREVIEW \(nothing was written\)/);
    const done = await backfillIds({ apply: true }, mkDeps());
    assert.equal(done.linked, 5); assert.equal(done.failed.length, 0);
    assert.ok(idx.has("i:meta:101") && idx.has("i:meta:102"), "Meta's id is saved for the matched leads");
    // She renames herself and her ManyChat contact is gone: the handle and the ManyChat id are new, Meta's id is the same.
    const again = await identifyLead({ sid: "77", username: "brand_new_handle", igId: "", metaId: "101" }, store(6));
    assert.equal(again.ok, true); assert.equal(again.from, "5", "found by Meta's id although the handle is new, and her chat comes from her latest id");
  } finally {
    globalThis.fetch = real.fetch;
    if (real.ig === undefined) delete process.env.INSTAGRAM_ACCESS_TOKEN; else process.env.INSTAGRAM_ACCESS_TOKEN = real.ig;
    useConvCache({ get: async () => null, set: async () => {}, del: async () => {} });
  }
  // The handler asks Meta who a new id is before it decides she is new.
  const src = (await import("node:fs")).readFileSync(new URL("../netlify/functions/ig-process-background.mjs", import.meta.url), "utf8");
  assert.match(src, /lookupMetaId\(username\)[\s\S]{0,300}identifyLead\(\{ sid, username, igId, metaId \}\)/);
});

test("Two messages in a burst (L105): when ManyChat gives only the newest, the earlier one is read from the real chat, so a question she already answered is not asked again", async () => {
  const { burstText } = await import("../lib/dupe.mjs");
  const { joinQueued } = await import("../lib/igstate.mjs");
  const { advance } = await import("../lib/qualify.mjs");
  const call = () => ({ stage: "call", asked: null, source: "Instagram", notes: "", channel: "instagram", confirmed: true, fields: { number: "+919773987503" } });
  // Yash: "A regular phone call would be easier for me." then "But next week". Alone, the second is a non-answer and the agent asked again.
  assert.equal(advance(call(), "But next week", {}, "Yash", "", "", "").kind, "call-ask", "what the agent saw before: only the newest message");
  const both = burstText("But next week", "A regular phone call would be easier for me.\nBut next week");
  assert.equal(both, "A regular phone call would be easier for me.\nBut next week", "the chat holds both, so both are answered");
  assert.equal(advance(call(), both, {}, "Yash", "", "", "").kind, "call-pref");
  assert.equal(advance(call(), both, {}, "Yash", "", "", "").q.callPref, "phone", "a phone call is taken as answered");
  // Meta can lag a few seconds: a chat that does not hold what we have, or nothing, changes nothing.
  assert.equal(burstText("But next week", "Something else entirely"), "But next week");
  assert.equal(burstText("But next week", ""), "But next week");
  assert.equal(burstText("", "Hello there"), "Hello there");
  assert.equal(burstText("But next week", "But next week"), "But next week");
  // The same message read twice (once alone, once with the one after it) is said once.
  assert.equal(joinQueued([{ text: "But next week" }, { text: "A regular phone call would be easier for me.\nBut next week" }]), "A regular phone call would be easier for me.\nBut next week");
  assert.equal(joinQueued([{ text: "Hi" }, { text: "I am getting married" }]), "Hi\nI am getting married", "different messages are all kept, in order");
  // The handler uses it, only when the webhook came without text and the real chat can be read.
  const src = (await import("node:fs")).readFileSync(new URL("../netlify/functions/ig-process-background.mjs", import.meta.url), "utf8");
  assert.match(src, /sentLen === 0 && evtText\.trim\(\) && igApiOn\(\) && username[\s\S]{0,200}recoverLatest\([\s\S]{0,200}burstText\(evtText, r\.text\)/);
});

test("A new lead who gives her number and asks for WhatsApp (L106): her number is kept and her request is answered, not a welcome that asks again how we can help", async () => {
  const { whatsappAskText, greetingText } = await import("../lib/media.mjs");
  const { prefersText, newState, advance } = await import("../lib/qualify.mjs");
  const { extractPhone } = await import("../lib/phone.mjs");
  const { checkOutgoing } = await import("../lib/guard.mjs");
  const { listIgContacts } = await import("../lib/igstate.mjs");
  const { callTool } = await import("../lib/mcpops.mjs");
  // Kasturi: "9769535235" then "Can we connect on WhatsApp" (both reach the agent as one burst).
  const text = "9769535235\nCan we connect on WhatsApp";
  assert.equal(extractPhone(text).status, "ok"); assert.equal(prefersText(text), true);
  const reply = whatsappAskText("Kasturi");
  assert.match(reply, /^Thank you, Kasturi, we have your number\./); assert.match(reply, /connect on WhatsApp[\s\S]*team will message you there/); assert.match(reply, /what you are planning/);
  assert.doesNotMatch(reply, /How can we help you\?/, "not the welcome that asks again");
  assert.equal(reply.match(/\u{1F33C}/gu).length, 1, "at most one flower");
  assert.equal(whatsappAskText(""), reply.replace("Thank you, Kasturi,", "Thank you,"));
  assert.notEqual(checkOutgoing({ msg: reply, lastIn: text }).ok, false, "the guard lets it through");
  // Her number is the saved number, and her next answer carries on with the questions without welcoming her again.
  const q = { ...newState({ number: `+${extractPhone(text).number}` }, "Instagram", "instagram"), greeted: true };
  assert.equal(q.fields.number, "+919769535235");
  const next = advance(q, "Wedding in March, about 200 guests in Delhi", { occasion: "Wedding", guests: "200", location: "Delhi", date: "March" }, "Kasturi", "", "", "");
  assert.equal(next.kind, "ask"); assert.doesNotMatch(next.reply, /Welcome to Saffron/);
  // The handler does it only in the "cannot tell what they want" case, for a valid number plus a request for WhatsApp.
  const src = (await import("node:fs")).readFileSync(new URL("../netlify/functions/ig-process-background.mjs", import.meta.url), "utf8");
  assert.match(src, /act\?\.kind === "open"[\s\S]{0,700}given\.status === "ok" && prefersText\(text\)[\s\S]{0,700}whatsappAskText\(who\)/);
  // A lead who only got the welcome holds no questions: the owner can still find her, and save the number she gave.
  const st = { list: async () => ({ blobs: [{ key: "c:1" }, { key: "c:2" }] }), get: async (k) => (k === "c:1" ? { username: "kastur_nadar", greeted: true } : { username: "x", q: { stage: "asking" } }) };
  assert.deepEqual((await listIgContacts(600, { st })).map((c) => c.sid), ["2"], "the list of questions-holders is unchanged");
  assert.deepEqual((await listIgContacts(600, { st, all: true })).map((c) => c.sid), ["1", "2"]);
  const saved = [];
  const deps = { find: async () => [{ channel: "Instagram", id: "1", name: "Kasturi Nadar", c: { username: "kastur_nadar" } }], saveNumber: async (f, n) => { saved.push([f.id, n]); return { ok: true, number: "+919769535235" }; } };
  const r = await callTool("save_number", { who: "@kastur_nadar", number: "9769535235" }, deps);
  assert.match(r.content[0].text, /Saved \+919769535235 for Kasturi Nadar/); assert.deepEqual(saved, [["1", "9769535235"]]);
  assert.equal((await callTool("save_number", { who: "x", number: "1" }, { find: async () => [{ channel: "WhatsApp", id: "9", name: "A", c: {} }] })).isError, true, "Instagram chats only");
});

test("Declining to give a number (L107): when Claude has read the message, \"share me here only\" is still taken as a refusal and acknowledged, not passed over", async () => {
  const { advance, newState } = await import("../lib/qualify.mjs");
  const mk = () => ({ ...newState({ occasion: "Wedding", date: "April end" }, "Instagram", "instagram"), stage: "asking", asked: "number", greeted: true });
  // Anjali: asked "May I have your mobile number...?", she wrote "You can share me here only". Claude's reading adds readIntent to what the handler passes in.
  for (const ex of [{}, { readIntent: "answering" }, { readIntent: "other" }, { readIntent: "confused", confused: true }]) {
    const r = advance(mk(), "You can share me here only", ex, "Anjali", "", "", "");
    assert.match(r.reply, /^No problem, we will continue right here\./, `acknowledged (reading: ${JSON.stringify(ex)})`);
    assert.match(r.reply, /Which city or destination/, "and the questions carry on");
    assert.equal(r.q.fields.number, "Not shared", "a refusal is kept as one, so the number is not asked for again");
  }
  assert.equal(advance(mk(), "I don't want to share my number", { readIntent: "answering" }, "Anjali", "", "", "").q.fields.number, "Not shared");
  // An answer to something else still carries on and asks the number once more, as before.
  assert.equal(advance(mk(), "Delhi", { readIntent: "answering", location: "Delhi" }, "Anjali", "", "", "").q.fields.number, "Pending");
  assert.equal(advance(mk(), "about 200 guests", { readIntent: "answering", guests: "200" }, "Anjali", "", "", "").q.fields.number, "Pending");
});

test("Business enquiry (L108): an event manager who wants to rent furniture from us is not run through the client flow, gets one reply and the team is told", async () => {
  process.env.ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || "test";
  const op = await import("../lib/operator.mjs");
  const { businessReply } = await import("../lib/rules.mjs");
  const { TEAM_CALL_NUMBER } = await import("../lib/facts.mjs");
  const withTool = async (name, input, fn) => {
    const real = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ content: [{ type: "tool_use", name, input }] }) });
    try { return await fn(); } finally { globalThis.fetch = real; }
  };
  const route = (input) => withTool("acknowledge_business_enquiry", input, () => op.routeMessage({ channel: "Instagram", profileName: "Vaibhav Singh Bisht", text: "Hi this is vaibhav singh and I am a event manager i have an event on 6th dec for which I need some furniture on rent if you could provide me I will help you to promote you" }));
  // Claude names the tool; the question it adds is kept only when it is one safe question.
  assert.deepEqual(await route({ name: "Vaibhav", ask: "Could you tell us which furniture you need, in what quantity, and the venue?" }), { kind: "business", name: "Vaibhav", ask: "Could you tell us which furniture you need, in what quantity, and the venue?" });
  assert.equal((await route({ name: "Vaibhav", ask: "Our rentals start at ₹5 lakh, what do you need?" })).ask, "", "no price in the question");
  assert.equal((await route({ name: "Vaibhav", ask: "What do you need? Which venue?" })).ask, "", "one question only");
  assert.equal((await route({ name: "Vaibhav" })).ask, "", "nothing to ask when they gave it all");
  // The reply: thanks, the one question, the team will reply as soon as possible, a number to call. No Meet or phone question, no call times, no Founders' call.
  const r = businessReply({ name: "Vaibhav", ask: "Could you tell us which furniture you need, in what quantity, and the venue?" });
  assert.match(r, /^Hello Vaibhav, thank you for reaching out to Saffron Collective\. /);
  assert.match(r, /which furniture you need/);
  assert.match(r, /Our team will get back to you as soon as possible\. If you need anything, you can call us directly on /);
  assert.match(TEAM_CALL_NUMBER, /^\+?[\d ]{10,16}$/, "a real number to call is set");
  assert.ok(r.includes(TEAM_CALL_NUMBER));
  assert.doesNotMatch(r, /Meet|phone call|Founders|slot|Which city/i);
  assert.equal((r.match(/\u{1F33C}/gu) || []).length, 1, "one flower");
  assert.doesNotMatch(businessReply({}), /undefined|null|\{\{/);
  // The router offers the tool and tells Claude when to use it; both handlers act on it: one reply, the chat held for the team, the team alerted.
  const fs = await import("node:fs");
  const opSrc = fs.readFileSync(new URL("../lib/operator.mjs", import.meta.url), "utf8");
  assert.match(opSrc, /toolDef\("acknowledge_business_enquiry"/);
  assert.match(opSrc, /use acknowledge_business_enquiry\. Never ask the client questions, never offer call times/);
  for (const [f, hold] of [["ig-process-background", /esc: true[\s\S]{0,120}escReason: "business-enquiry"/], ["wati-process-background", /esc: true[\s\S]{0,120}needs_human_reason: "business-enquiry"|needs_human_reason: "business-enquiry"/]]) {
    const src = fs.readFileSync(new URL(`../netlify/functions/${f}.mjs`, import.meta.url), "utf8");
    assert.match(src, /businessNow = async/, f);
    assert.match(src, hold, f);
    assert.match(src, /businessReply\(\{ name: b\.name \|\| who, ask: b\.ask \}\)/, f);
    assert.match(src, /reason: "business-enquiry"/, f);
  }
  assert.match(fs.readFileSync(new URL("../netlify/functions/ig-process-background.mjs", import.meta.url), "utf8"), /act\?\.kind === "business"\) \{ await businessNow\(act\)/);
  assert.match(fs.readFileSync(new URL("../netlify/functions/wati-process-background.mjs", import.meta.url), "utf8"), /act\.kind === "business"\) \{ await businessNow\(act\)/);
});

test("WhatsApp first contact (L109): a lead who gave her number and asked to connect on WhatsApp gets the WhatsApp chat started by the agent, with the Instagram chat as the chat that was read", async () => {
  const { assess, WA_ASKED_NOTE } = await import("../lib/leadfields.mjs");
  const { stage, CFG } = await import("../netlify/functions/lead-followup.mjs");
  const { firstWhatsApp } = await import("../lib/wafirst.mjs");
  const row = (notes, extra = {}) => { const r = []; r[0] = "Kasturi Nadar"; r[1] = "+919769535235"; r[10] = notes; r[16] = "601933160"; Object.assign(r, extra); return r; };
  // The job: a lead who asked for WhatsApp is not left waiting 12 quiet hours, and nothing goes at night.
  const asked = assess(row(WA_ASKED_NOTE));
  assert.equal(asked.waAsked, true);
  assert.equal(stage(asked, 60_000, true), "SEND_WA_FIRST", "within sending hours, at once");
  assert.equal(stage(asked, 60_000, false), "WAIT", "not at night");
  assert.equal(stage(asked, 20 * 3600_000, true), "SEND_WA_FIRST");
  // Anyone else is unchanged.
  const plain = assess(row("Number saved by the owner"));
  assert.equal(plain.waAsked, false);
  assert.equal(stage(plain, 60_000, true), "WAIT");
  assert.notEqual(stage(assess(row("")), 60_000, true), "SEND_WA_FIRST");
  assert.equal(assess([ "X", "", "", "", "", "", "", "", "", "", WA_ASKED_NOTE ]).waAsked, false, "no number, no WhatsApp message");
  // firstWhatsApp: reads her Instagram chat, Claude checks it, the approved quiet template goes, and her reply is ours to answer.
  const calls = [];
  const mk = (over = {}) => ({
    template: () => "quiet_followup_1",
    getIg: async () => ({ username: "kastur_nadar" }),
    getContact: async () => null,
    getInstagramHistory: async () => [{ from: "customer", text: "Can we connect on WhatsApp", t: 1 }, { from: "us", text: "Thank you, Kasturi, we have your number.", t: 2 }],
    getIgHistory: async () => [],
    mergeHistory: (real, own) => [...(real || []), ...(own || [])],
    contextCheck: async (a) => { calls.push(["check", a.channel, a.to, a.history.length]); return { send: true, why: "ok" }; },
    saveContact: async (id, p) => { calls.push(["save", id, Object.keys(p).sort().join(",")]); },
    sendTemplate: async (id, t, params, why) => { calls.push(["send", id, t, params.first_name, why]); },
    now: () => 1000,
    ...over,
  });
  const r = await firstWhatsApp({ waId: "919769535235", name: "Kasturi Nadar", mcId: "601933160" }, mk());
  assert.equal(r.sent, true);
  assert.deepEqual(calls.find((c) => c[0] === "check"), ["check", "WhatsApp", "919769535235", 2], "Claude was handed the Instagram chat");
  assert.deepEqual(calls.find((c) => c[0] === "send"), ["send", "919769535235", "quiet_followup_1", "Kasturi", "whatsapp-first"]);
  assert.ok(calls.some((c) => c[0] === "save" && /followOpen/.test(c[2])), "her reply is read in context");
  assert.ok(calls.findIndex((c) => c[0] === "check") < calls.findIndex((c) => c[0] === "send"), "the check comes before the send");
  // Nothing is sent when: no template, the Instagram chat cannot be read, Claude says no, she is already with us, or the chat is stopped.
  const none = async (over) => { calls.length = 0; const x = await firstWhatsApp({ waId: "919769535235", name: "K", mcId: "1" }, mk(over)); assert.equal(x.sent, false); assert.ok(!calls.some((c) => c[0] === "send")); return x.why; };
  assert.match(await none({ template: () => "" }), /no quiet follow-up template/);
  assert.match(await none({ getInstagramHistory: async () => null }), /could not be read/);
  assert.match(await none({ contextCheck: async () => ({ send: false, why: "she already got a call" }) }), /Claude said not to send/);
  assert.match(await none({ getContact: async () => ({ lastIn: 5 }) }), /already on WhatsApp/);
  assert.match(await none({ getContact: async () => ({ humanSpoke: true }) }), /already on WhatsApp/);
  assert.match(await none({ getIg: async () => ({ username: "k", esc: true }) }), /stopped or with the team/);
  // The job runs it inside the one-rule gate; the owner can mark a lead who asked for WhatsApp (save_number whatsapp:true), which keeps her number and never overwrites a different one.
  const fs = await import("node:fs");
  const job = fs.readFileSync(new URL("../netlify/functions/lead-followup.mjs", import.meta.url), "utf8");
  assert.match(job, /action === "SEND_WA_FIRST"[\s\S]{0,400}firstWhatsApp\(/);
  assert.match(job, /export default \(\) => withChat\(/);
  const mcp = fs.readFileSync(new URL("../netlify/functions/operator-mcp.mjs", import.meta.url), "utf8");
  assert.match(mcp, /whatsapp && String\(have\)\.replace\(\/\\D\/g, ""\) === ph\.number/);
  assert.match(mcp, /if \(whatsapp && !String\(q\.notes \|\| ""\)\.includes\(WA_ASKED_NOTE\)\)/);
  const ig = fs.readFileSync(new URL("../netlify/functions/ig-process-background.mjs", import.meta.url), "utf8");
  assert.ok(ig.includes(`notes: "${WA_ASKED_NOTE}"`), "the WhatsApp request from the chat writes the same note the job looks for");
  const { callTool } = await import("../lib/mcpops.mjs");
  const seen = [];
  const out = await callTool("save_number", { who: "@kastur_nadar", number: "9769535235", whatsapp: true }, { find: async () => [{ channel: "Instagram", id: "1", name: "Kasturi Nadar", c: { username: "kastur_nadar" } }], saveNumber: async (f, n, o) => { seen.push([n, o.whatsapp]); return { ok: true, number: "+919769535235" }; } });
  assert.deepEqual(seen, [["9769535235", true]]);
  assert.match(out.content[0].text, /marked as asking for WhatsApp/);
});

test("Call dates (L110): six calls a day, so a week that is full at four still has times, and a day with six is skipped", async () => {
  const { freeSlots, pickOffers, fmtIST, MAX_PER_DAY } = await import("../lib/calendar.mjs");
  assert.equal(MAX_PER_DAY, 6);
  // 29 Nov: the Founders' wedding runs Mon 30 Nov to Wed 2 Dec, and 3 to 6 Dec each hold four calls (a full week at the old limit of four).
  const now = IST("2026-11-29T13:30:00");
  const busy = [{ start: IST("2026-11-30T09:00:00"), end: IST("2026-12-02T22:00:00") }, { start: IST("2026-11-29T10:30:00"), end: IST("2026-11-29T17:30:00") }];
  const four = { "2026-12-03": 4, "2026-12-04": 4, "2026-12-05": 4, "2026-12-06": 4 };
  const free = freeSlots({ now, busy, perDay: four });
  const days = new Set(free.map((s) => fmtIST(s).split(",").slice(0, 2).join(",")));
  for (const d of ["Thu, 3 Dec", "Fri, 4 Dec", "Sat, 5 Dec", "Sun, 6 Dec"]) assert.ok(days.has(d), `${d} still has times`);
  assert.ok(pickOffers(free).some((s) => /^(Thu, 3 Dec|Fri, 4 Dec)/.test(fmtIST(s))), "the dates offered come back from 7-10 Dec to this week");
  // A day that has six is full.
  const six = freeSlots({ now, busy, perDay: { ...four, "2026-12-03": 6 } });
  assert.ok(!six.some((s) => fmtIST(s).startsWith("Thu, 3 Dec")));
});

test("Every lib constant a function file uses is imported there (L111: WA_ASKED_NOTE was used in operator-mcp but never imported)", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const consts = new Set();
  for (const f of readdirSync(new URL("../lib/", import.meta.url)).filter((x) => x.endsWith(".mjs"))) {
    for (const m of readFileSync(new URL(`../lib/${f}`, import.meta.url), "utf8").matchAll(/^export const ([A-Z][A-Z0-9_]{3,}) =/gm)) consts.add(m[1]);
  }
  const bad = [];
  for (const dir of ["../netlify/functions/", "../lib/"]) {
    for (const f of readdirSync(new URL(dir, import.meta.url)).filter((x) => x.endsWith(".mjs"))) {
      const full = readFileSync(new URL(`${dir}${f}`, import.meta.url), "utf8");
      // code only: no comments, no quoted text, no process.env.NAME
      const code = full.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/process\.env\.[A-Z0-9_]+/g, "").replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""');
      const src = full;
      for (const c of consts) {
        if (!new RegExp(`\\b${c}\\b`).test(code)) continue;
        const defined = new RegExp(`(const|let|var|function)\\s+${c}\\b`).test(src) || new RegExp(`import[^;]*\\b${c}\\b[^;]*from`, "s").test(src);
        if (!defined) bad.push(`${dir}${f}: ${c}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test("What else do you do (L112): the services are answerable from the facts, and 'Like venue, caterers...' finishes the lead's question instead of being a complaint", async () => {
  const { SERVICE_FACTS, checkFlowAnswer, HOLD_QUESTION } = await import("../lib/facts.mjs");
  const { continuesQuestion, askedUs } = await import("../lib/understand.mjs");
  // the facts Claude answers from now say what each option covers, for a couple who has booked some things already
  assert.match(SERVICE_FACTS, /Partial Planning[^.]*vendor shortlisting[^.]*caterers, band and photographers/);
  assert.match(SERVICE_FACTS, /Full Wedding Planning[^.]*venue sourcing/);
  assert.match(SERVICE_FACTS, /already arranged some things/);
  assert.doesNotMatch(SERVICE_FACTS, /₹|lakh/); // still no figures: prices stay with the fixed answers
  // a services answer in the words of the facts passes the check, so the hold line is not used for it
  assert.ok(checkFlowAnswer("Beyond decor we plan weddings fully or in parts. Partial Planning covers vendor shortlisting and vetting across categories such as caterers, band and photographers, and we can work around what you have already arranged."));
  assert.notEqual(HOLD_QUESTION, "");
  // the two messages as they arrived
  const history = [
    { from: "customer", text: "Can you explain me what other things you do/plan other than decor. Because few things we have booked already" },
    { from: "us", text: "That is a good question, and our Founders will answer it properly on the call." },
    { from: "customer", text: "Like venue, caterers, band, photographers." },
  ];
  const q1 = history[0].text;
  assert.equal(continuesQuestion("Like venue, caterers, band, photographers.", history), q1.slice(0, 160));
  assert.equal(askedUs({ intent: "complaint", complaint: true }, "Like venue, caterers, band, photographers.", history), q1.slice(0, 160));
  // a real complaint that happens to start with "like" is still a complaint; a fragment after a statement is not a question
  assert.equal(continuesQuestion("Like I said, you did not read my message", history), "");
  assert.equal(continuesQuestion("Like venue, caterers", [{ from: "customer", text: "My wedding is in February." }]), "");
  assert.equal(continuesQuestion("Around 500", history), "");
  // both handlers use it before handing a complaint to the team
  const { readFileSync } = await import("node:fs");
  for (const f of ["ig-process-background", "wati-process-background"]) {
    assert.match(readFileSync(new URL(`../netlify/functions/${f}.mjs`, import.meta.url), "utf8"), /read\?\.complaint && q\.stage !== "new" && !continuesQuestion\(text, chat1\)/);
  }
});

test("Poonam (L113): a detail the lead told us earlier is saved from the chat, so it is never asked again", async () => {
  const { chatFillPrompt, checkChatFill, missingDetails, CHATFILL_SYSTEM } = await import("../lib/understand.mjs");
  const { advance, newState } = await import("../lib/qualify.mjs");
  // what we held after "22feb" and "Buxar Bihar city" arrived together: the city was lost
  const q = { ...newState({ occasion: "Wedding", date: "22feb", number: "+917071580513" }, "Instagram", "instagram"), stage: "asking", asked: "location", greeted: true };
  assert.deepEqual(missingDetails(q.fields, {}), ["location", "requirement", "guests"]);
  assert.deepEqual(missingDetails(q.fields, { location: "Buxar Bihar" }), ["requirement", "guests"]);
  // Claude sees only the lead's own lines, and only the missing keys are taken from its answer
  const history = [{ from: "customer", text: "I am getting married." }, { from: "us", text: "Which city or destination are you considering? (our own words are never shown)" }, { from: "customer", text: "Buxar Bihar city" }];
  const prompt = chatFillPrompt({ text: "070715 80513", history, missing: ["location", "guests"] });
  assert.match(prompt, /THEM: Buxar Bihar city/);
  assert.doesNotMatch(prompt, /Which city or destination/);
  assert.match(CHATFILL_SYSTEM, /Never guess/);
  assert.deepEqual(checkChatFill({ location: "Buxar Bihar", guests: null, date: "9 March" }, ["location", "guests"]), { location: "Buxar Bihar" }); // date was not asked for; null is dropped
  assert.deepEqual(checkChatFill({ location: "not stated" }, ["location"]), {});
  assert.deepEqual(checkChatFill({ location: "x".repeat(70) }, ["location"]), {});
  // with the city saved, the next question is the guest count, not the city again
  const r = advance(q, "070715 80513", { location: "Buxar Bihar", number: "+917071580513" }, "Poonam");
  assert.equal(r.q.fields.location, "Buxar Bihar");
  assert.doesNotMatch(r.reply, /city or destination/i);
  assert.match(r.reply, /guests/i);
  // both channels look in the chat before asking again
  const { readFileSync } = await import("node:fs");
  for (const f of ["ig-process-background", "wati-process-background"]) {
    const src = readFileSync(new URL(`../netlify/functions/${f}.mjs`, import.meta.url), "utf8");
    assert.match(src, /fillFromChat\(\{ text, history: chat1, missing: gap \}\)/, f);
  }
});

test("Call confirmations (L114): a lead who booked on Instagram and has no WhatsApp chat is confirmed using her Instagram chat, not refused as 'could not be read'", async () => {
  const { confirmHistory } = await import("../lib/confirmread.mjs");
  const { contextCheck } = await import("../lib/presend.mjs");
  const ig = [{ from: "customer", text: "Saturday noon sounds great." }, { from: "us", text: "All set! Your call with our Founders is booked." }];
  const wa = [{ from: "us", text: "Earlier WhatsApp message" }];
  // the case from the logs: nothing readable on WhatsApp (null), or no chat at all ([]): the Instagram chat is the chat that was read
  assert.deepEqual(confirmHistory({ wa: null, ig }), ig);
  assert.deepEqual(confirmHistory({ wa: [], ig }), ig);
  // a WhatsApp chat that holds messages is always the one Claude reads
  assert.deepEqual(confirmHistory({ wa, ig }), wa);
  // neither readable: nothing is sent (the one rule still holds)
  assert.equal(confirmHistory({ wa: null, ig: null }), null);
  assert.equal(confirmHistory({ wa: [], ig: [] }), null);
  assert.equal((await contextCheck({ channel: "WhatsApp", to: "919557574457", history: confirmHistory({ wa: null, ig: null }), planned: "x" })).send, false);
  // the Instagram handler builds the history this way before the confirmation goes
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../netlify/functions/ig-process-background.mjs", import.meta.url), "utf8");
  assert.match(src, /confirmHistory\(\{ wa, ig: Array\.isArray\(wa\) && wa\.length \? null : await chatHistory\(""\) \}\)/);
  assert.doesNotMatch(src, /history: await getRecentMessages\(waId, 20\), planned: `Approved call-confirmation/);
});

test("Dr. Shivani (L115): a number typed earlier in the chat is taken, so she is not asked for it again after she has given it", async () => {
  const { numberFromChat, extractPhone } = await import("../lib/phone.mjs");
  const { advance, newState } = await import("../lib/qualify.mjs");
  // the chat as it was: "SURE" then the number, answered once ("whenever you are ready...") and then "I have shared you"
  const chat = [
    { from: "customer", text: "Next yr Feb" },
    { from: "us", text: "May I have your mobile number, so our Founders can share the right details for the quote/design?" },
    { from: "customer", text: "SURE" },
    { from: "customer", text: "7981656459" },
    { from: "us", text: "Thank you! Whenever you are ready, may I have your mobile number so our Founders can confirm a few details?" },
  ];
  assert.equal(extractPhone("I have shared you").status, "none"); // her newest message alone holds no number
  assert.deepEqual(numberFromChat(chat, "I have shared you"), { status: "ok", number: "917981656459" });
  assert.deepEqual(numberFromChat(chat.slice(0, 3), "SURE"), { status: "none" }); // not typed yet
  // someone else's number, or a long message, is not hers
  assert.equal(numberFromChat([{ from: "customer", text: "my sister's number is 9811122233" }], "ok").status, "none");
  assert.equal(numberFromChat([{ from: "customer", text: "call my sister on 9811122233" }], "ok").status, "none");
  assert.equal(numberFromChat([{ from: "customer", text: "I would like to plan a wedding in Udaipur for about 300 guests, you can ring 9811122233 after seven" }], "ok").status, "none");
  assert.equal(numberFromChat([{ from: "us", text: "Please call 9811122233" }], "ok").status, "none"); // our own words are never taken
  // with the number saved the next question is the city, not the number again
  const q = { ...newState({ occasion: "Wedding", date: "Next yr Feb 2027" }, "Instagram", "instagram"), stage: "asking", asked: "number", greeted: true };
  const r = advance(q, "I have shared you", { number: "+917981656459" }, "Shivani");
  assert.equal(r.q.fields.number, "+917981656459");
  assert.doesNotMatch(r.reply, /mobile number/i);
  assert.match(r.reply, /city or destination/i);
  // the Instagram handler takes the number from the chat before it answers
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../netlify/functions/ig-process-background.mjs", import.meta.url), "utf8");
  assert.match(src, /ph0\.status === "none" && asking && !haveNumber \? numberFromChat\(chat1, text\) : ph0/);
});

test("Already answered (L116): before a question goes out, the chat is checked and an answer the lead already gave is saved, not asked again", async () => {
  const { checkAnswered, askedPrompt } = await import("../lib/understand.mjs");
  const { skipAnswered } = await import("../lib/claude.mjs");
  const { advance, newState } = await import("../lib/qualify.mjs");
  const chat = [
    { from: "customer", text: "Hi, wedding in Hyderabad next Feb, around 200 guests" },
    { from: "us", text: "Lovely! May I have your mobile number?" },
    { from: "customer", text: "7981656459" },
  ];
  // what Claude is shown: the lead's lines and the exact question, never our own words
  const prompt = askedPrompt({ asked: "location", question: "Which city or destination?", history: chat, text: "ok" });
  assert.match(prompt, /Which city or destination\?/);
  assert.match(prompt, /THEM: Hi, wedding in Hyderabad/);
  assert.doesNotMatch(prompt, /May I have your mobile number/);
  // its answer is kept only when it is plain and really comes from the lead's own lines
  assert.equal(checkAnswered({ answered: true, value: "Hyderabad" }, "location", chat, "ok"), "Hyderabad");
  assert.equal(checkAnswered({ answered: true, value: "Mumbai" }, "location", chat, "ok"), ""); // invented
  assert.equal(checkAnswered({ answered: false, value: "Hyderabad" }, "location", chat, "ok"), "");
  assert.equal(checkAnswered({ answered: true, value: "x".repeat(90) }, "location", chat, "ok"), "");
  assert.equal(checkAnswered({ answered: true, value: "7981656459" }, "number", chat, "ok"), "+917981656459");
  assert.equal(checkAnswered({ answered: true, value: "9811122233" }, "number", chat, "ok"), ""); // not typed by the lead
  assert.equal(checkAnswered({ answered: true, value: "9811122233" }, "number", [{ from: "customer", text: "my sister's number is 9811122233" }], "ok"), ""); // someone else's
  assert.equal(checkAnswered({ answered: true, value: "Hyderabad" }, "guests", chat, "ok"), ""); // a city is never saved as a guest count
  assert.equal(checkAnswered({ answered: true, value: "around 200" }, "guests", chat, "ok"), "around 200");
  assert.equal(checkAnswered({ answered: true, value: "next Feb" }, "date", chat, "ok"), "next Feb");
  assert.equal(checkAnswered({ answered: true, value: "both" }, "requirement", [{ from: "customer", text: "planning and decor" }], "ok"), "both");

  const realFetch = globalThis.fetch, key = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "test";
  let calls = 0;
  const say = (obj) => { globalThis.fetch = async () => { calls++; return { ok: true, json: async () => ({ content: [{ text: JSON.stringify(obj) }] }) }; }; };
  try {
    const base = () => ({ ...newState({ occasion: "Wedding", date: "Next Feb 2027" }, "WhatsApp", "whatsapp"), stage: "asking", asked: "location", greeted: true });
    const redo = (extra) => advance(base(), "I have shared you", { readIntent: "other", ...extra }, "Shivani"); // a message that does not answer the question we asked
    const first = redo({});
    assert.equal(first.kind, "ask");
    assert.equal(first.q.asked, "location");
    // already answered: the city is saved and the guests question follows
    say({ answered: true, value: "Hyderabad" });
    const r = await skipAnswered(first, redo, { history: chat, text: "ok" });
    assert.equal(r.q.fields.location, "Hyderabad");
    assert.notEqual(r.q.asked, "location");
    assert.doesNotMatch(r.reply, /city or destination/i);
    // two answers in the chat: both are saved and the flow moves past both, nothing is dropped
    globalThis.fetch = async (_u, o) => { const asked = /What it asks for: the guest count/.test(JSON.parse(o.body).messages[0].content) ? "around 200" : "Hyderabad"; return { ok: true, json: async () => ({ content: [{ text: JSON.stringify({ answered: true, value: asked }) }] }) }; };
    const two = await skipAnswered(first, redo, { history: chat, text: "ok" });
    assert.equal(two.q.fields.location, "Hyderabad");
    assert.equal(two.q.fields.guests, "around 200");
    // not answered: the question goes out as before
    say({ answered: false, value: null });
    assert.equal((await skipAnswered(first, redo, { history: chat, text: "ok" })).q.asked, "location");
    // it fails open: no key, a bad reply or a network error all leave the message as it was
    delete process.env.ANTHROPIC_API_KEY;
    assert.equal((await skipAnswered(first, redo, { history: chat, text: "ok" })).q.asked, "location");
    process.env.ANTHROPIC_API_KEY = "test";
    globalThis.fetch = async () => ({ ok: false });
    assert.equal((await skipAnswered(first, redo, { history: chat, text: "ok" })).q.asked, "location");
    globalThis.fetch = async () => { throw new Error("network"); };
    assert.equal((await skipAnswered(first, redo, { history: chat, text: "ok" })).q.asked, "location");
    // nothing earlier from the lead to look in: no call is made at all
    say({ answered: true, value: "Hyderabad" });
    calls = 0;
    assert.equal((await skipAnswered(first, redo, { history: [{ from: "us", text: "Hello" }], text: "ok" })).q.asked, "location");
    assert.equal(calls, 0);
    // only a question can be skipped, never a summary or a confirmation
    const done = { kind: "summary", q: { ...first.q, asked: null }, reply: "x" };
    assert.equal(await skipAnswered(done, redo, { history: chat, text: "ok" }), done);
  } finally { globalThis.fetch = realFetch; if (key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = key; }

  // both handlers run the check on the reply just before it is sent
  const { readFileSync } = await import("node:fs");
  for (const f of ["ig-process-background.mjs", "wati-process-background.mjs"]) {
    const src = readFileSync(new URL(`../netlify/functions/${f}`, import.meta.url), "utf8");
    assert.match(src, /r = await skipAnswered\(r, \(extra\) => advance\(q, text, \{ \.\.\.extracted, \.\.\.extra \}/, f);
    assert.ok(src.indexOf("r = await skipAnswered") < Math.max(src.lastIndexOf("send(r.reply"), src.lastIndexOf("agentSend(r.reply")), `${f}: the check runs before the reply is sent`);
  }
});

test("Mansi (L117): a first message is never sent the vendor link on words, Claude reads it (a client who writes \"vendors\", a vendor who never says it)", async () => {
  const { readFileSync } = await import("node:fs");
  for (const f of ["ig-process-background.mjs", "wati-process-background.mjs"]) {
    const src = readFileSync(new URL(`../netlify/functions/${f}`, import.meta.url), "utf8");
    // the word rules decide only when the front desk is switched off
    assert.match(src, /const vendorByWords = d\.intent === "vendor_signup" && !operatorOn\(\);/, f);
    assert.doesNotMatch(src, /vendorByWords = [^\n]*d\.strong/, f);
    // we sent the link, Claude reads a client: the flag is cleared and a person apologises
    assert.match(src, /act\??\.kind === "client"[^\n]*(saveContact|saveIg)\([^\n]*kind: ""/, f);
    assert.match(src, /vendor-flag-wrong/, f);
  }
  assert.match(readFileSync(new URL("../netlify/functions/ig-process-background.mjs", import.meta.url), "utf8"), /d\.intent === "vendor_signup" && !operatorOn\(\)\) \{ await remind/);
  const { describe } = await import("../lib/needsteam.mjs");
  assert.match(describe("vendor-flag-wrong")[0], /apologise/i);

  // what Claude is given: her whole message, the chat and the choice between a client and a business offering services
  const { routeMessage } = await import("../lib/operator.mjs");
  const realFetch = globalThis.fetch, key = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "test";
  let body;
  const say = (name, input = {}) => { globalThis.fetch = async (_u, o) => { body = JSON.parse(o.body); return { ok: true, json: async () => ({ content: [{ type: "tool_use", name, input }] }) }; }; };
  try {
    const mansi = "Hi came across your Instagram page. Wanted to check for more details. We have a temple wedding. Venue is locked and are exploring options with someone who could help us manage the venue, vendors, etc.";
    say("start_client_questions");
    assert.deepEqual(await routeMessage({ channel: "WhatsApp", profileName: "Mansi Singh", text: mansi, history: [] }), { kind: "client" });
    assert.match(body.messages[0].content, /temple wedding/);
    assert.match(body.messages[0].content, /manage the venue, vendors/);
    const names = body.tools.map((t) => t.name);
    assert.ok(names.includes("start_client_questions") && names.includes("send_vendor_welcome"));
    // a vendor who never uses the word is still a vendor when Claude reads an offering
    say("send_vendor_welcome", { name: "Rohit", business: "Royal Tents" });
    const v = await routeMessage({ channel: "WhatsApp", text: "Hello, we supply tents, mandaps and floral decor for weddings. Portfolio attached.", history: [] });
    assert.equal(v.kind, "vendor");
    assert.match(body.tools.find((t) => t.name === "send_vendor_welcome").description, /offering services|freelancer/i);
    // Claude cannot decide: no link goes out on words, the other Claude reader and then a person decide
    globalThis.fetch = async () => ({ ok: false, status: 500, text: async () => "" });
    assert.equal(await routeMessage({ channel: "WhatsApp", text: mansi, history: [] }), null);
  } finally { globalThis.fetch = realFetch; if (key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = key; }
});

test("Subonita (L118): a long reply to the offered call times is read first; availability and fee asks and her own times are kept, not answered with a fixed line", async () => {
  const { consultTurn, slotReplyText, substantialReply } = await import("../lib/consult.mjs");
  const { checkSlotRead, slotReadPrompt } = await import("../lib/understand.mjs");
  const { readSlotReply } = await import("../lib/claude.mjs");
  const reply = "Thanks so much for the quick response! Before we lock in a call slot, could you please quickly confirm two things?\n\n1. Is your team available in Rishikesh for 15th and 16th February 2027?\n2. Given our streamlined scope (on-ground coordination/execution across both days, decor design & execution, and core/activity vendor sourcing - since venue, hospitality/RSVP, invites, and hair/makeup are already sorted, could you share a rough indicative range for your planning/coordination fee?\n\nOnce confirmed, do you have any availability this Thursday evening (3 Dec) or Saturday early afternoon (5 Dec)? If not, Option 1 on Sunday, 6 Dec at 1:30 pm works on our end and we'd love to lock that in once the above are confirmed!\n\nBest,\nSubonita";
  const ist = (d, h, m = 0) => Date.UTC(2026, 11, d, h, m) - 5.5 * 3600_000;
  const slots = [ist(6, 13, 30), ist(7, 15, 30), ist(10, 12)];
  const now = () => Date.UTC(2026, 11, 1, 14, 30);
  const base = () => ({ stage: "slots", slots, lang: "en", fields: { occasion: "Wedding", date: "15-16 Feb 2027", location: "Rishikesh", guests: "80", requirement: "Both" }, notes: "" });
  const claudeSays = { asksAvailability: true, asksFee: true, asksOther: false, when: "15th and 16th February 2027 in Rishikesh", times: "Thursday evening (3 Dec) or Saturday early afternoon (5 Dec), else Option 1 on Sunday, 6 Dec at 1:30 pm" };
  let asked = 0;
  const deps = (say) => ({ who: "Subonita", now, readReply: async () => { asked++; return say === null ? null : checkSlotRead(say, reply); }, offer: async () => [], book: async () => { throw new Error("must not book"); } });

  assert.equal(substantialReply(reply), true);
  assert.equal(substantialReply("2"), false);
  assert.equal(substantialReply("Is that IST?"), false);
  // her reply: what the Founders will do, and her times kept in her words; nothing promised and no figure
  const r = await consultTurn(base(), reply, deps(claudeSays));
  assert.equal(r.kind, "call-other-time");
  assert.equal(r.escalate, "pricing-or-availability-question"); // the team is told, urgent
  assert.equal(r.q.stage, "done");
  assert.match(r.reply, /^Thank you Subonita, we have noted all of this\./);
  assert.match(r.reply, /Our Founders will check availability for 15th and 16th February 2027 in Rishikesh and share an indicative fee for this scope before we lock in a call\./);
  assert.match(r.reply, /We have noted your preference: Thursday evening \(3 Dec\) or Saturday early afternoon \(5 Dec\), else Option 1 on Sunday, 6 Dec at 1:30 pm\./);
  assert.doesNotMatch(r.reply, /Of course|get back to you shortly with a time/);
  assert.doesNotMatch(r.reply, /₹|\blakhs?\b|\bwe are available\b|\bbooked\b/i);
  assert.equal((r.reply.match(/\u{1F33C}/gu) || []).length, 1);
  assert.match(r.q.notes, /asked availability for 15th and 16th February 2027 in Rishikesh; asked for a fee range; call preference: Thursday evening/);
  assert.match(r.q.wantedTime, /^Thanks so much/);

  // fee only, and availability only
  assert.match(slotReplyText({ who: "Anu", fee: true }), /Our Founders will share an indicative fee for this scope before we lock in a call\./);
  assert.match(slotReplyText({ availability: true, when: "12 Feb" }), /^Thank you, we have noted[\s\S]*check availability for 12 Feb before/);

  // Claude cannot read it, or it asks something else: the call-time rules carry on exactly as before
  asked = 0;
  const off = await consultTurn(base(), reply, deps(null));
  assert.equal(asked, 1);
  assert.notEqual(off.kind, "call-other-time-read");
  assert.doesNotMatch(off.reply || "", /noted all of this/);
  const other = await consultTurn(base(), reply, deps({ ...claudeSays, asksOther: true }));
  assert.doesNotMatch(other.reply || "", /noted all of this/);
  // a clean pick, a time-zone question and a short question never go through this
  asked = 0;
  await consultTurn(base(), "2", deps(claudeSays)).catch(() => {});
  await consultTurn(base(), "Is that IST?", deps(claudeSays)).catch(() => {});
  await consultTurn(base(), "Is there a sooner spot?", deps(claudeSays)).catch(() => {});
  assert.equal(asked, 0);

  // only pieces from her own words are kept
  assert.equal(checkSlotRead({ ...claudeSays, when: "20 March in Goa" }, reply).when, "");
  assert.equal(checkSlotRead({ asksAvailability: false, asksFee: false, asksOther: false }, reply), null);
  assert.equal(checkSlotRead({ ...claudeSays, times: "x ".repeat(90) }, reply).times, "");

  // what Claude is given: her whole reply, the times we offered and the chat
  const realFetch = globalThis.fetch, key = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "test";
  let sent;
  globalThis.fetch = async (_u, o) => { sent = JSON.parse(o.body); return { ok: true, json: async () => ({ content: [{ text: JSON.stringify(claudeSays) }] }) }; };
  try {
    const got = await readSlotReply({ text: reply, history: [{ from: "us", text: "Here are a few available slots" }], slots });
    assert.equal(got.fee, true);
    assert.match(sent.messages[0].content, /indicative range for your planning\/coordination fee/);
    assert.match(sent.messages[0].content, /Option 1: 2026-12-06 13:30 IST/);
    globalThis.fetch = async () => ({ ok: false });
    assert.equal(await readSlotReply({ text: reply, history: [], slots }), null);
  } finally { globalThis.fetch = realFetch; if (key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = key; }

  const { readFileSync } = await import("node:fs");
  for (const f of ["ig-process-background.mjs", "wati-process-background.mjs"]) {
    const src = readFileSync(new URL(`../netlify/functions/${f}`, import.meta.url), "utf8");
    assert.match(src, /const consultDeps = \{[^\n]*who, [^\n]*readReply: async \(a\) => readSlotReply\(/, f);
  }
});

test("Aasheesh (L119): a day name in the reply to the offered times is not a choice; Claude reads what she wants first, and nothing is booked on a guess", async () => {
  const { consultTurn, BEFORE_DAY } = await import("../lib/consult.mjs");
  const { chooseSlot } = await import("../lib/consult.mjs");
  const { checkSlotIntent, slotIntentPrompt } = await import("../lib/understand.mjs");
  const { readSlotIntent } = await import("../lib/claude.mjs");
  const ist = (d, h, m = 0) => Date.UTC(2026, 11, d, h, m) - 5.5 * 3600_000;
  const slots = [ist(6, 14, 30), ist(7, 16, 30), ist(10, 12)];
  const now = () => Date.UTC(2026, 11, 2, 5, 30);
  const said = "Okay anything before Sunday in that case?";
  const base = () => ({ stage: "slots", slots, lang: "en", callPref: "meet", fields: { number: "+16478939348", occasion: "Wedding" }, notes: "" });
  // the mistake: this was read as a choice of the Sunday time, and a call was booked
  assert.equal(chooseSlot(said, slots, now()), 0);
  let booked = 0, intents = 0;
  const deps = (intent) => ({ who: "Aasheesh", now, offer: async () => [], stillFree: async () => true, book: async () => { booked++; throw new Error("must not book"); },
    ...(intent === undefined ? {} : { readIntent: async () => { intents++; return intent; } }) });

  // Claude reads it: she wants something earlier. Nothing is booked, nothing is sent for Sunday.
  const r = await consultTurn(base(), said, deps(checkSlotIntent({ intent: "earlier", option: null }, 3)));
  assert.equal(booked, 0);
  assert.equal(r.kind, "slots-info"); // L184: sorry, pick one of the times above; no handover
  assert.equal(r.escalate, undefined);
  assert.match(r.reply, /Sorry, we do not have a slot free/);
  assert.doesNotMatch(r.reply, /All set|meet\.google/i);
  assert.equal(r.q.stage, "slots", "L184: the times stay on offer");
  // Claude could not read it: "before Sunday" is still never a choice of Sunday
  for (const t of [said, "Anything before Sunday please", "can we do earlier than the 6th", "any slot before 6 Dec?"]) {
    assert.equal(BEFORE_DAY.test(t), true, t);
    const x = await consultTurn(base(), t, deps(null));
    assert.ok(["call-other-time", "slots-info"].includes(x.kind), t); // L184: an earlier time with nothing free is "sorry, pick one above"
    assert.doesNotMatch(x.reply, /All set|booked/i, t);
  }
  assert.equal(booked, 0);
  // a clear choice still works, with Claude's reading or without it
  assert.equal(BEFORE_DAY.test("Monday works for me"), false);
  assert.equal(BEFORE_DAY.test("Sun 6 Dec 2:30 pm please"), false);
  assert.equal(BEFORE_DAY.test("any time before 5pm on Monday is good"), false);
  // Claude says she picked option 2; the two readings agree (or the old one found nothing): that time is the one asked for
  const pickDeps = { ...deps(checkSlotIntent({ intent: "pick", option: 2 }, 3)), book: async () => ({ ok: true }) };
  const p = await consultTurn(base(), "Monday works for me", pickDeps);
  assert.notEqual(p.kind, "call-other-time");
  assert.equal(p.q.chosen, slots[1]);
  // the two readings disagree: nothing is chosen
  const dis = await consultTurn(base(), "Sunday works", deps(checkSlotIntent({ intent: "pick", option: 2 }, 3)));
  assert.equal(dis.q.chosen, undefined);
  assert.equal(booked, 0);
  // a bare "2" needs no reading
  intents = 0;
  await consultTurn(base(), "2", { ...pickDeps }).catch(() => {});
  await consultTurn(base(), "the second one", { ...pickDeps }).catch(() => {});
  assert.equal(intents, 0);
  // she names another day: the times around it are looked for
  let offered = 0;
  const o = await consultTurn(base(), "none of these work, how about next week", { ...deps(checkSlotIntent({ intent: "other" }, 3)), offer: async () => { offered++; return []; } });
  assert.ok(offered >= 1);
  assert.equal(o.kind, "call-other-time");

  // Claude's answer is kept only when it is clear and valid
  assert.deepEqual(checkSlotIntent({ intent: "earlier" }, 3), { kind: "earlier" });
  assert.deepEqual(checkSlotIntent({ intent: "pick", option: 3 }, 3), { kind: "pick", index: 2 });
  assert.equal(checkSlotIntent({ intent: "pick", option: 9 }, 3), null);
  assert.equal(checkSlotIntent({ intent: "unclear" }, 3), null);
  assert.equal(checkSlotIntent({ intent: "book it now" }, 3), null);

  // what Claude is given: her words, the times we offered, the chat
  const realFetch = globalThis.fetch, key = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "test";
  let sent;
  globalThis.fetch = async (_u, o) => { sent = JSON.parse(o.body); return { ok: true, json: async () => ({ content: [{ text: '{"intent":"earlier","option":null}' }] }) }; };
  try {
    const got = await readSlotIntent({ text: said, history: [{ from: "us", text: "Reply with the number that suits you" }], slots });
    assert.deepEqual(got, { kind: "earlier" });
    assert.match(sent.messages[0].content, /anything before Sunday in that case/);
    assert.match(sent.messages[0].content, /Option 1: Sun, 06 Dec 2026 14:30 IST/);
    assert.match(sent.system, /A day name alone is NOT a pick/);
    globalThis.fetch = async () => ({ ok: false });
    assert.equal(await readSlotIntent({ text: said, history: [], slots }), null);
  } finally { globalThis.fetch = realFetch; if (key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = key; }

  const { readFileSync } = await import("node:fs");
  for (const f of ["ig-process-background.mjs", "wati-process-background.mjs"]) {
    const src = readFileSync(new URL(`../netlify/functions/${f}`, import.meta.url), "utf8");
    assert.match(src, /const consultDeps = \{[^\n]*readIntent: async \(a\) => readSlotIntent\(/, f);
  }
});

test("Aasheesh WhatsApp (L120): the pre-send check has room to think and still answer, so a booked call's WhatsApp confirmation is not held for an empty answer", async () => {
  const { contextCheck, GATE_TOKENS } = await import("../lib/presend.mjs");
  assert.ok(GATE_TOKENS >= 1000);
  const keep = { key: process.env.ANTHROPIC_API_KEY, fetch: globalThis.fetch, err: console.error };
  console.error = () => {};
  try {
    process.env.ANTHROPIC_API_KEY = "test";
    const chat = [{ from: "customer", text: "Let's do Google meet" }, { from: "agent", text: "Here are a few times" }];
    // the model thinks first: a small allowance is used up by the thinking block, as in the real log (stop_reason=max_tokens blocks=thinking output_tokens=300)
    const thinkFirst = (need) => async (_u, o) => {
      const max = JSON.parse(o.body).max_tokens;
      return max < need
        ? { ok: true, json: async () => ({ stop_reason: "max_tokens", usage: { output_tokens: max }, content: [{ type: "thinking", thinking: "..." }] }) }
        : { ok: true, json: async () => ({ stop_reason: "tool_use", usage: { output_tokens: need }, content: [{ type: "thinking", thinking: "..." }, { type: "tool_use", name: "send_it", input: { why: "fits" } }] }) };
    };
    globalThis.fetch = thinkFirst(600);
    const r = await contextCheck({ channel: "WhatsApp", to: "16478939348", history: chat, planned: "Approved call-confirmation template" });
    assert.equal(r.send, true);
    // still closed when Claude never answers
    globalThis.fetch = thinkFirst(1e9);
    assert.equal((await contextCheck({ channel: "WhatsApp", to: "16478939348", history: chat, planned: "x" })).send, false);
  } finally { process.env.ANTHROPIC_API_KEY = keep.key; if (keep.key === undefined) delete process.env.ANTHROPIC_API_KEY; globalThis.fetch = keep.fetch; console.error = keep.err; }
});

test("Aasheesh WhatsApp (L120): no Claude call is given a cap under 1000 tokens, because thinking uses the cap and the answer never comes", async () => {
  const { readFileSync, readdirSync } = await import("node:fs");
  const files = [...readdirSync(new URL("../lib/", import.meta.url)).map((f) => `lib/${f}`), ...readdirSync(new URL("../netlify/functions/", import.meta.url)).map((f) => `netlify/functions/${f}`)].filter((f) => f.endsWith(".mjs"));
  let seen = 0;
  for (const f of files) {
    for (const m of readFileSync(new URL(`../${f}`, import.meta.url), "utf8").matchAll(/\bmax_tokens:\s*([^\n]+?)(?:,\s*(?:system|messages|tools|tool_choice)\b|,?\s*$)/gm)) {
      seen++;
      assert.match(m[1], /room\(|Math\.max\([^)]*1000\)|maxTokens\b/, `${f}: max_tokens: ${m[1]}`);
    }
  }
  assert.ok(seen >= 15, `found ${seen} calls`);
  // and a real call: the slot-intent read used to ask for 60
  const { readSlotIntent } = await import("../lib/claude.mjs");
  const real = globalThis.fetch, key = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "test";
  let cap = 0;
  globalThis.fetch = async (_u, o) => { cap = JSON.parse(o.body).max_tokens; return { ok: true, json: async () => ({ content: [{ text: '{"intent":"earlier","option":null}' }] }) }; };
  try { await readSlotIntent({ text: "anything before Sunday", history: [], slots: [Date.now()] }); assert.ok(cap >= 1000, `cap ${cap}`); }
  finally { globalThis.fetch = real; if (key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = key; }
});

test("Deepshree (L121): 'Whatsapp call would be fine?' is read as a WhatsApp call, not sent to a person; 'right now' is noted, the times still go out and the team is told", async () => {
  const { advance } = await import("../lib/qualify.mjs");
  const { startConsult, consultTurn } = await import("../lib/consult.mjs");
  const { checkCallRead, callReadPrompt } = await import("../lib/understand.mjs");
  const { readCallPref } = await import("../lib/claude.mjs");
  const said = "Whatsapp call would be fine?";
  const base = () => ({ stage: "call", confirmed: true, lang: "en", fields: { number: "+919560820959", occasion: "Wedding", location: "rishikesh" }, notes: "" });
  // the mistake: the word list found no video or phone word, and the question mark sent it to a person
  assert.equal(advance(base(), said, {}, "Deepshree").kind, "escalate");
  // Claude reads it
  const r = advance(base(), said, { callRead: checkCallRead({ pref: "whatsapp", right_now: false }) }, "Deepshree");
  assert.equal(r.kind, "call-pref");
  assert.equal(r.q.callPref, "phone");
  assert.equal(r.q.callChannel, "whatsapp");
  assert.match(r.q.notes, /WhatsApp call/);
  assert.match(r.reply, /WhatsApp call works for us/);
  assert.doesNotMatch(r.reply, /get back to you shortly/);
  // "right now" is noted, never promised
  const rn = advance(base(), "Sure! Can you call me right now or tell me the time?", { callRead: checkCallRead({ pref: "phone", right_now: true }) }, "Deepshree");
  assert.equal(rn.kind, "call-pref");
  assert.equal(rn.q.rightNow, true);
  assert.match(rn.q.notes, /right now/);
  // the times are offered in her words: a WhatsApp call, and the ask noted
  const slots = [Date.UTC(2026, 11, 3, 8, 30), Date.UTC(2026, 11, 4, 10)];
  const offered = await startConsult(rn.q, { offer: async () => slots, waId: "919560820959" });
  assert.match(offered.reply, /soon as possible, and our team will check if a Founder is free today/);
  assert.doesNotMatch(offered.reply, /will be available|is free now|you are booked/i);
  const wa = await startConsult(r.q, { offer: async () => slots, waId: "919560820959" });
  assert.match(wa.reply, /times for the WhatsApp call with our Founders/);
  // booking: the confirmation and the calendar both say WhatsApp
  let got;
  const booked = await consultTurn({ ...wa.q, email: "x@y.in" }, "1", { who: "Deepshree", now: () => Date.UTC(2026, 11, 2, 5, 30), offer: async () => [], stillFree: async () => true, book: async (a) => { got = a; return { ok: true, meetLink: "", eventId: "e1" }; } });
  assert.equal(got.channel, "whatsapp");
  assert.match(booked.reply, /They will call you on WhatsApp, /);
  assert.match((await import("node:fs")).readFileSync(new URL("../lib/calendar.mjs", import.meta.url), "utf8"), /Prefers a WhatsApp call/);

  // Claude's answer is kept only when it is a clear kind of call
  assert.deepEqual(checkCallRead({ pref: "whatsapp", right_now: true }), { pref: "whatsapp", rightNow: true });
  assert.equal(checkCallRead({ pref: "other", right_now: false }), null);
  assert.equal(checkCallRead({ pref: "teleport" }), null);
  assert.equal(checkCallRead(null), null);
  // what Claude is given: her reply and the chat; and it fails open
  const real = globalThis.fetch, key = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "test";
  let sent;
  globalThis.fetch = async (_u, o) => { sent = JSON.parse(o.body); return { ok: true, json: async () => ({ content: [{ text: '{"pref":"whatsapp","right_now":false}' }] }) }; };
  try {
    assert.deepEqual(await readCallPref({ text: said, history: [{ from: "us", text: "Would you prefer a Google Meet video call or a phone call?" }] }), { pref: "whatsapp", rightNow: false });
    assert.match(sent.messages[0].content, /Whatsapp call would be fine/);
    assert.match(sent.messages[0].content, /Google Meet video call or a phone call/);
    assert.ok(sent.max_tokens >= 1000);
    globalThis.fetch = async () => ({ ok: false });
    assert.equal(await readCallPref({ text: said, history: [] }), null);
  } finally { globalThis.fetch = real; if (key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = key; }
  assert.match(callReadPrompt({ text: said, history: [] }), /Their reply/);

  const { readFileSync } = await import("node:fs");
  for (const f of ["ig-process-background.mjs", "wati-process-background.mjs"]) {
    const src = readFileSync(new URL(`../netlify/functions/${f}`, import.meta.url), "utf8");
    assert.match(src, /extracted\.callRead = await readCallPref\(/, f);
    assert.match(src, /reason: "call-right-now"/, f);
    assert.match(src, /draftHold\(\{ text, name: who, history: /, f);
  }
});

test("Deepshree (L122): Claude's answer is the text blocks, so a thinking block first cannot empty it; the hold message is written from the whole chat", async () => {
  const { textOf, draftHold, readSlotIntent } = await import("../lib/claude.mjs");
  assert.equal(textOf({ content: [{ type: "thinking", thinking: "hmm" }, { type: "text", text: '{"a":1}' }] }), '{"a":1}');
  assert.equal(textOf({ content: [{ type: "thinking", thinking: "hmm" }] }), "");
  assert.equal(textOf(null), "");
  const real = globalThis.fetch, key = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "test";
  let sent;
  const thinkingFirst = (text) => async (_u, o) => { sent = JSON.parse(o.body); return { ok: true, json: async () => ({ content: [{ type: "thinking", thinking: "..." }, { type: "text", text }] }) }; };
  try {
    globalThis.fetch = thinkingFirst("Thank you, Deepshree. We have noted that you would like to speak with us right away.\n\nA member of our team will personally get back to you shortly. 🌼");
    const h = await draftHold({ text: "Can you call me right now?", name: "Deepshree", history: [{ from: "customer", text: "Whatsapp call would be fine?" }, { from: "us", text: "Thank you for your message." }] });
    assert.match(h, /right away/);
    assert.match(sent.messages[0].content, /THEM: Whatsapp call would be fine\?/);
    assert.match(sent.messages[0].content, /Their newest message: Can you call me right now/);
    globalThis.fetch = thinkingFirst('{"intent":"earlier","option":null}');
    assert.deepEqual(await readSlotIntent({ text: "anything before Sunday", history: [], slots: [Date.now()] }), { kind: "earlier" });
  } finally { globalThis.fetch = real; if (key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = key; }
  // no call reads only the first block any more
  const { readFileSync, readdirSync } = await import("node:fs");
  for (const f of readdirSync(new URL("../lib/", import.meta.url)).filter((x) => x.endsWith(".mjs"))) {
    assert.doesNotMatch(readFileSync(new URL(`../lib/${f}`, import.meta.url), "utf8"), /content\?\.\[0\]\?\.text/, f);
  }
});

test("Intro video (L123): after the agent books a call, the lead gets the introduction line and the video once, in the chat they booked in; a failure never touches the booking", async () => {
  const { introAfterBooking, sendWhatsAppVideo, sendInstagramVideo, INTRO_LINE, introUrl } = await import("../lib/introvideo.mjs");
  const { withChat, noteRead, claudeSaw } = await import("../lib/readgate.mjs");
  const { checkOutgoing } = await import("../lib/guard.mjs");
  // the line itself: passes the guards, at most one flower, no price or promise
  assert.equal(checkOutgoing({ msg: INTRO_LINE, lastIn: "Friday 4 pm works", prev: {}, repeatOk: true }).action, "send");
  assert.ok((INTRO_LINE.match(/\p{Extended_Pictographic}/gu) || []).length <= 1);
  assert.doesNotMatch(INTRO_LINE, /₹|rs\.?\s?\d|lakh|free|guarantee/i);
  // sent once, after a booking, and only the line + the video go
  const booked = { callBooked: { label: "Fri 4 pm" } };
  const run = async (q, extra = {}) => { const log = []; const ok = await introAfterBooking({ q, channel: "whatsapp", id: "919999999999", sendLine: async (m) => log.push(["line", m]), log: () => log.push(["note"]), ...extra }); return { ok, log }; };
  const real = globalThis.fetch, env = { ...process.env };
  try {
    process.env.DRY_RUN = "true";
    await withChat(async () => {
      noteRead("919999999999"); claudeSaw([]);
      let r = await run(booked);
      assert.equal(r.ok, true);
      assert.deepEqual(r.log, [["line", INTRO_LINE], ["note"]]); // the line, then the success note (L125)
      r = await run({ ...booked, introVideoSent: true }); // never twice
      assert.equal(r.ok, false); assert.equal(r.log.length, 0);
      r = await run({}); // no booked call: nothing
      assert.equal(r.ok, false); assert.equal(r.log.length, 0);
      r = await run(booked, { isStopping: () => true }); // the line was held back: no video on its own
      assert.equal(r.ok, false);
      r = await run(booked, { sendLine: async () => { throw new Error("boom"); } }); // a failure is swallowed
      assert.equal(r.ok, false);
    });
    // outside a run (the one rule) nothing goes
    assert.equal(await introAfterBooking({ q: booked, channel: "whatsapp", id: "919999999999", sendLine: async () => {}, log: () => {} }), false);
    // WhatsApp: the file is uploaded to the open session, caption in the query, file as multipart, no JSON content type
    process.env.DRY_RUN = "false"; process.env.WATI_BASE_URL = "https://wati.test/123"; process.env.WATI_API_TOKEN = "tok";
    const calls = [];
    globalThis.fetch = async (u, o = {}) => { calls.push({ u: String(u), o }); return String(u).includes("/media/") ? { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer } : { ok: true, text: async () => "{}" }; };
    await withChat(async () => { noteRead("919999999999"); claudeSaw([]); await sendWhatsAppVideo("919999999999"); });
    assert.equal(calls[0].u, introUrl());
    assert.match(calls[1].u, /\/api\/v1\/sendSessionFile\/919999999999\?caption=/);
    assert.ok(calls[1].o.body instanceof FormData && calls[1].o.body.get("file"));
    assert.equal(calls[1].o.headers["Content-Type"], undefined);
    await assert.rejects(sendWhatsAppVideo("919999999999"), (e) => e.name === "ContextNotRead");
    // Instagram: Meta's API, a video attachment by URL (ManyChat cannot send video on Instagram)
    process.env.INSTAGRAM_ACCESS_TOKEN = "igtok";
    const { useConvCache } = await import("../lib/igapi.mjs");
    useConvCache({ get: async () => ({ convId: "c1", theirId: "777" }), set: async () => {}, del: async () => {} });
    calls.length = 0;
    globalThis.fetch = async (u, o = {}) => { calls.push({ u: String(u), o }); return { ok: true, json: async () => ({ message_id: "m1" }) }; };
    await withChat(async () => { noteRead("sid1"); claudeSaw([]); await sendInstagramVideo({ sid: "sid1", username: "lead" }); });
    const b = JSON.parse(calls[0].o.body);
    assert.equal(b.recipient.id, "777");
    assert.equal(b.message.attachment.type, "video");
    assert.equal(b.message.attachment.payload.url, introUrl());
    await assert.rejects(sendInstagramVideo({ sid: "sid1", username: "lead" }), (e) => e.name === "ContextNotRead");
  } finally { globalThis.fetch = real; for (const k of Object.keys(process.env)) if (!(k in env)) delete process.env[k]; Object.assign(process.env, env); }
  // wiring: both handlers send it only inside the booked branch, the file is small enough for WhatsApp (16 MB) and is what the site serves
  const { readFileSync, statSync } = await import("node:fs");
  for (const f of ["ig-process-background", "wati-process-background"]) {
    const src = readFileSync(new URL(`../netlify/functions/${f}.mjs`, import.meta.url), "utf8");
    assert.equal((src.match(/introAfterBooking\(/g) || []).length, 1, f);
    assert.match(src, /if \(cr\.booked\) \{[\s\S]{0,900}introAfterBooking\(/, f);
  }
  assert.ok(statSync(new URL("../public/media/saffron-intro.mp4", import.meta.url)).size < 16 * 1024 * 1024);
  assert.match(readFileSync(new URL("../netlify.toml", import.meta.url), "utf8"), /publish = "public"/);
});

test("Divyansh (L124): Claude's reading decides whether it is a 'package details' ask; 'customized packages near Rishikesh' is a question for us, not a request for the package list", async () => {
  const { packageAsked, isPackageAsk, PACKAGE_CLARIFY } = await import("../lib/facts.mjs");
  const text = "Do you offer customized packages near Rishikesh?";
  assert.equal(isPackageAsk(text), true); // the word list alone would have asked "entire wedding, décor or planning?"
  assert.equal(packageAsked(text, { asksPackage: false }), false); // Claude read it as a question about us: the list does not override it
  assert.equal(packageAsked("send me the package details", { asksPackage: true }), true);
  assert.equal(packageAsked("send me the package details", null), true); // Claude could not read: the word list is the net
  assert.equal(packageAsked("Mostly july 2027", null), false);
  const { readFileSync } = await import("node:fs");
  for (const f of ["ig-process-background", "wati-process-background"]) {
    const src = readFileSync(new URL(`../netlify/functions/${f}.mjs`, import.meta.url), "utf8");
    assert.match(src, /const packageQ = .*packageAsked\(text, read0\)/, f);
    assert.doesNotMatch(src, /isPackageAsk\(text\)\s*\|\|/, f);
  }
  assert.match(readFileSync(new URL("../lib/understand.mjs", import.meta.url), "utf8"), /customized packages near Rishikesh/);
  assert.ok(PACKAGE_CLARIFY);
});

test("Intro video (L125): Meta gets 60 seconds to fetch the video, a timeout says it may still arrive, and a success is logged", async () => {
  const iv = await import("../lib/introvideo.mjs");
  assert.ok(iv.INSTAGRAM_VIDEO_WAIT_MS >= 60_000);
  const { withChat, noteRead, claudeSaw } = await import("../lib/readgate.mjs");
  const log = [], env = { ...process.env };
  try {
    process.env.DRY_RUN = "true";
    await withChat(async () => { noteRead("919999999999"); claudeSaw([]); await iv.introAfterBooking({ q: { callBooked: { label: "x" } }, channel: "whatsapp", id: "919999999999", sendLine: async () => {}, log: (m) => log.push(m) }); });
  } finally { for (const k of Object.keys(process.env)) if (!(k in env)) delete process.env[k]; Object.assign(process.env, env); }
  assert.ok(log.some((m) => /intro video sent to whatsapp/.test(m)));
  const { readFileSync } = await import("node:fs");
  assert.match(readFileSync(new URL("../lib/introvideo.mjs", import.meta.url), "utf8"), /it may still arrive, so it is not sent again/);
});

test("Anil and Vartika (L126): the venue is explained (we own no property, planning includes finding one), 'Noted, thank you!' is never added after we answered, and 'getting married' counts as the wedding", async () => {
  const { SERVICE_FACTS } = await import("../lib/facts.mjs");
  const { newState, advance, VENUE_HELP } = await import("../lib/qualify.mjs");
  const { checkAnswered } = await import("../lib/understand.mjs");
  // what Claude answers from now says we own no property and help find a venue
  assert.match(SERVICE_FACTS, /Never say that we do not have a venue or who owns one/); // L135/L136: a venue is never denied, ownership goes to the Founders
  assert.match(SERVICE_FACTS, /venue sourcing, shortlisting and contract negotiation/);
  // Anil: he asked where our property is; the answer stands alone, no "Noted, thank you!", then the question
  const a = newState(); a.stage = "asking"; a.asked = "occasion"; a.greeted = true;
  const ra = advance(a, "Where your property situated", { readIntent: "question" }, "Anil", "", "", "We are planners and do not own a property of our own.");
  assert.doesNotMatch(ra.reply, /Noted, thank you/);
  assert.match(ra.reply, /do not own a property/);
  // "Someone in my family is getting married" is the wedding: the last check accepts Claude's answer
  assert.equal(checkAnswered({ answered: true, value: "Wedding" }, "occasion", [{ from: "customer", text: "Someone in my family is getting married" }], "Where your property situated"), "Wedding");
  assert.equal(checkAnswered({ answered: true, value: "Wedding" }, "occasion", [{ from: "customer", text: "I want a cake" }], "ok"), ""); // still grounded in their words
  // Vartika: she names a destination; the reply reacts, says planning includes the venue search, then asks the next question; once only
  const s = newState(); s.stage = "asking"; s.asked = "location"; s.fields = { occasion: "Wedding", date: "Feb 2027", number: "+919999999999" };
  const r = advance(s, "Rishikesh", { location: "Rishikesh", readIntent: "answering" }, "Vartika", "", "Rishikesh, such a serene and beautiful choice for a wedding! 🌼", "");
  assert.equal(r.reply, `Rishikesh, such a serene and beautiful choice for a wedding! 🌼\n\n${VENUE_HELP}\n\nRoughly how many guests are you expecting?`);
  const r2 = advance(r.q, "around 200", { guests: "around 200", readIntent: "answering" }, "Vartika", "", "", "");
  assert.doesNotMatch(r2.reply, new RegExp(VENUE_HELP));
});

test("Call reminders (L127): three overlapping runs send each reminder once (Siddak got the same reminder three times at 10:00)", async () => {
  const { runReminders, processReminder } = await import("../lib/remindrun.mjs");
  const { withSendLock } = await import("../lib/sendlock.mjs");
  const { readFileSync } = await import("node:fs");
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const mk = () => {
    const claims = new Map(), sends = [], recorded = [];
    const allow = async (key, ttl) => { const last = claims.get(key); if (last && Date.now() - last < ttl) return false; claims.set(key, Date.now()); return true; };
    const release = async (key) => { claims.delete(key); };
    const deps = (over = {}) => ({
      lock: (key, ttl, fn) => withSendLock(key, ttl, fn, { allow, release }),
      check: async () => { await wait(20); return { send: true, why: "" }; }, // the Claude read takes time: that is when the second run arrives
      send: async (call) => { await wait(5); sends.push(call.waId); },
      record: async (rec) => { recorded.push(rec); },
      count: async () => {}, fail: async () => {}, ...over,
    });
    return { claims, sends, recorded, deps };
  };
  const siddak = { id: "c1", waId: "918171382464", name: "siddak", label: "Sat, 5 Dec, 4:30 pm IST", join: "x", sent: {} };
  const laghima = { id: "c2", waId: "917291820863", name: "Laghima", label: "Sat, 5 Dec, 11:00 am IST", join: "x", sent: {} };
  const due = [{ call: siddak, kind: "day" }, { call: laghima, kind: "day" }];

  // the scheduler started the job three times, 16 seconds apart, while the first was still reading chats
  const a = mk();
  const tallies = await Promise.all([0, 1, 2].map(() => runReminders({ due, now: 1, deps: a.deps() })));
  assert.deepEqual(a.sends.sort(), ["917291820863", "918171382464"]); // one each, not three
  assert.equal(tallies.reduce((n, t) => n + t.sent, 0), 2);
  assert.equal(tallies.reduce((n, t) => n + t.claimed, 0), 4); // the other two runs found both reminders already taken

  // an unreadable chat gives the claim back, so the next run still tries
  const b = mk();
  assert.equal(await processReminder({ call: siddak, kind: "day", now: 1, deps: b.deps({ check: async () => ({ send: false, why: "the chat could not be read" }) }) }), "retry");
  assert.equal(await processReminder({ call: siddak, kind: "day", now: 1, deps: b.deps() }), "sent");
  assert.deepEqual(b.sends, ["918171382464"]);

  // a real "no" is final, and a failed send is never repeated by the next run
  const c = mk();
  assert.equal(await processReminder({ call: siddak, kind: "day", now: 1, deps: c.deps({ check: async () => ({ send: false, why: "the call was moved" }) }) }), "no");
  assert.equal(c.recorded[0].sent.day, -1);
  assert.equal(await processReminder({ call: siddak, kind: "day", now: 1, deps: c.deps() }), "claimed");
  const d = mk();
  assert.equal(await processReminder({ call: laghima, kind: "day", now: 1, deps: d.deps({ send: async () => { throw new Error("Wati 500"); } }) }), "failed");
  assert.equal(await processReminder({ call: laghima, kind: "day", now: 1, deps: d.deps() }), "claimed");
  assert.deepEqual(d.sends, []);

  // each reminder reads its own chat, and the job sends only through the claim-first runner
  const fn = readFileSync(new URL("../netlify/functions/call-reminder.mjs", import.meta.url), "utf8");
  assert.match(fn, /runReminders\(/);
  assert.match(fn, /inChat: \(fn\) => withChat\(fn\)/);
  assert.equal((fn.match(/sendTemplateMessage\(/g) || []).length, 1); // the one send sits inside the runner's deps, behind the claim
});

test("Janhavi (L129): a call booked outside the chat is found by her number, and 'can we shift this to tomorrow?' is read by Claude, not a word list", async () => {
  const { callForLead, stateForCall } = await import("../lib/calls.mjs");
  const { startReschedule, wantsReschedule } = await import("../lib/consult.mjs");
  const { readCallChange } = await import("../lib/claude.mjs");
  const { checkCallChange } = await import("../lib/understand.mjs");
  const now = Date.parse("2026-12-04T11:14:00Z"); // 4:44 pm IST, 14 minutes after her call began
  const call = { id: "ev9", start: Date.parse("2026-12-04T11:00:00Z"), label: "Fri, 4 Dec, 4:30 pm", waId: "918805251400", pref: "phone", sent: {} };
  const calls = [call, { ...call, id: "ev8", waId: "919999999999" }, { ...call, id: "ev7", cancelled: true }, { ...call, id: "ev6", start: now - 5 * 3600_000 }, { ...call, id: "ev5", start: now + 86400_000 }];
  assert.equal(callForLead(calls, "918805251400", now).id, "ev9", "her own call, the earliest, still counted 14 minutes after it began");
  assert.equal(callForLead(calls, "+91 88052 51400", now).id, "ev9", "a number typed with spaces or +");
  assert.equal(callForLead(calls, "910000000000", now), null);
  assert.equal(callForLead([{ ...call, start: now - 4 * 3600_000 }], "918805251400", now), null, "a call that ended hours ago is not 'this call'");
  assert.equal(stateForCall({ ...call, id: "wa-1" }, {}, "918805251400"), null, "no calendar event, so nothing to move: a person handles it");
  const q0 = stateForCall(call, {}, "918805251400");
  assert.equal(q0.stage, "done"); assert.equal(q0.callBooked.eventId, "ev9"); assert.equal(q0.fields.number, "+918805251400");
  // the old word list does not know "shift": that is why Claude reads it
  assert.equal(wantsReschedule("Hi can we shift this to tomorrow?"), false);
  const day = (n, h) => Date.parse(`2026-12-${n}T00:00:00+05:30`) + h * 3600_000;
  const rs = await startReschedule(q0, "Hi can we shift this to tomorrow?", { now: () => now, waId: "918805251400", offer: async () => [day(5, 12), day(5, 15)], move: async () => ({ ok: true }) });
  assert.equal(rs.kind, "reschedule-offered", "she is offered real times for the same event, not 'a member of our team will get back'");
  assert.equal(rs.q.reschedule.eventId, "ev9");
  // Claude's reading
  assert.deepEqual(checkCallChange({ change: "move" }), { change: "move" });
  assert.equal(checkCallChange({ change: "banana" }), null);
  const real = globalThis.fetch, key = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "test";
  let sent = null;
  globalThis.fetch = async (_u, o) => { sent = JSON.parse(o.body); return { ok: true, json: async () => ({ content: [{ text: '{"change":"move"}' }] }) }; };
  try {
    const r = await readCallChange({ text: "Hi can we shift this to tomorrow?", history: [{ from: "us", text: "A gentle reminder about your call" }], call });
    assert.deepEqual(r, { change: "move" });
    assert.match(sent.messages[0].content, /A gentle reminder about your call/, "Claude is given the real chat");
    assert.match(sent.messages[0].content, /Fri, 4 Dec, 4:30 pm/);
    assert.ok(sent.max_tokens >= 1000);
    delete process.env.ANTHROPIC_API_KEY;
    assert.equal(await readCallChange({ text: "shift it", history: [], call }), null, "no key: null, the word list carries on");
  } finally { globalThis.fetch = real; if (key) process.env.ANTHROPIC_API_KEY = key; else delete process.env.ANTHROPIC_API_KEY; }
  // both handlers: Claude reads first, the word list is only the fallback, and a booking outside the chat is looked up by number
  const { readFileSync } = await import("node:fs");
  const wa = readFileSync(new URL("../netlify/functions/wati-process-background.mjs", import.meta.url), "utf8");
  const ig = readFileSync(new URL("../netlify/functions/ig-process-background.mjs", import.meta.url), "utf8");
  assert.match(wa, /callForLead\(await listCalls\(\), waId/);
  assert.ok(wa.indexOf("callForLead(await listCalls()") < wa.indexOf("// 2. Money is always for a human"), "looked up before anything hands the message to the team");
  for (const h of [wa, ig]) assert.match(h, /ch \? ch\.change === "move" : wantsReschedule\(text\)/);
});

test("Siddak (L131): 'Sorry not be able to join' from a lead with a booked call is never answered with the vendor sign-up link", async () => {
  const { routeMessage } = await import("../lib/operator.mjs");
  const real = globalThis.fetch, key = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "test";
  let body = "";
  globalThis.fetch = async (_u, o) => { body = String(o.body); return { ok: false, status: 500, json: async () => ({}), text: async () => "" }; };
  try {
    await routeMessage({ channel: "WhatsApp", profileName: "Sid", text: "Sorry not be able to join", history: [{ from: "customer", text: "[media]" }], state: { bookedCall: "Sat, 5 Dec, 4:30 pm" } });
    assert.match(body, /call booked with our Founders: Sat, 5 Dec, 4:30 pm/, "the front desk is told the lead has a call booked");
    assert.match(body, /never a vendor sign-up/);
    body = "";
    await routeMessage({ channel: "WhatsApp", profileName: "Sid", text: "Sorry not be able to join", history: [], state: {} });
    assert.ok(!/call booked with our Founders/.test(body), "nothing about a call for a lead who has none");
  } finally { globalThis.fetch = real; if (key) process.env.ANTHROPIC_API_KEY = key; else delete process.env.ANTHROPIC_API_KEY; }
  const { readFileSync } = await import("node:fs");
  const wa = readFileSync(new URL("../netlify/functions/wati-process-background.mjs", import.meta.url), "utf8");
  assert.match(wa, /act\.kind === "vendor" && bookedCall\) \{ await toHuman\("vendor-reading-but-call-booked"\)/, "a vendor reading never sends the link to someone with a booked call");
  assert.match(wa, /vendorByWords && !bookedCall/, "nor does the word rule");
  assert.equal((wa.match(/bookedCall: bookedCall\?\.label/g) || []).length, 2, "both front-desk reads are told about the call");
  assert.match(wa, /call-change: wa \$\{waId\} call \$\{call\.id\} read as/, "the reading is logged, so the logs show what Claude read");
});

test("Aastha (L140): an 'Okay!' or an emoji reaction in a chat the team is in gets no reply, and a burst gets one at most", async () => {
  const { draftAfter } = await import("../lib/claude.mjs");
  const fs = await import("node:fs");
  const realFetch = globalThis.fetch, key = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "test";
  let seen = "";
  const say = (obj) => { globalThis.fetch = async (_u, init) => { seen = String(init?.body || ""); return { ok: true, json: async () => ({ content: [{ text: JSON.stringify(obj) }] }) }; }; };
  try {
    // Claude says the message needs nothing: draftAfter returns quiet, with no reply to send
    say({ handover: "none", quiet: true, reply: "", fields: {}, news: false });
    const history = [{ from: "agent", text: "Your advance is received, the cash pickup is tomorrow." }, { from: "customer", text: "Okay!" }];
    const out = await draftAfter({ text: "Okay!", name: "Aastha", context: "booked client", history });
    assert.equal(out.quiet, true); assert.equal(out.reply, "");
    assert.match(seen, /cash pickup is tomorrow/, "Claude is given the recent chat, including what our team said");
    assert.match(seen, /STAY SILENT/, "the prompt tells Claude a bare acknowledgment needs no answer");
    // a real question still gets its answer
    say({ handover: "none", quiet: false, reply: "Of course, we will confirm the theme tomorrow. 🌼", fields: {}, news: false });
    const real = await draftAfter({ text: "Can we change the theme?", name: "Aastha", context: "booked client", history });
    assert.ok(!real.quiet && real.reply);
  } finally { globalThis.fetch = realFetch; if (key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = key; }
  // the handlers: reactions are ignored outright, a quiet reading sends nothing, and the done-stage reply is rate limited and never a near repeat
  const wa = fs.readFileSync(new URL("../netlify/functions/wati-process-background.mjs", import.meta.url), "utf8");
  const ig = fs.readFileSync(new URL("../netlify/functions/ig-process-background.mjs", import.meta.url), "utf8");
  assert.match(wa, /evt\.type === "reaction"\) \{[^}]*return ok\("reaction"\)/, "WhatsApp: an emoji reaction is not a message");
  assert.match(wa, /if \(out\?\.quiet\)[^\n]*return ok\("quiet"\)/);
  assert.match(wa, /allow\(`doneack:\$\{waId\}`, 60_000\)\) await agentSend\(out\.reply, \{ near: true \}\)/);
  assert.match(ig, /if \(out\?\.quiet\)/);
  assert.match(ig, /allow\(`igdoneack:\$\{sid\}`, 60_000\)\) await send\(out\.reply, \{ near: true \}\)/);
  assert.match(wa, /draftAfter\(\{[^}]*history:/); assert.match(ig, /draftAfter\(\{[^}]*history:/);
});

test("Vidushi (L142): our own template is ours in the chat, not a blank attachment from the lead", async () => {
  const { repairOwnMessages, templateSummary } = await import("../lib/wati.mjs");
  const { sentByAgent } = await import("../lib/contacts.mjs");
  const t = Date.parse("2026-12-13T08:15:00Z");
  const summary = templateSummary("call_reminder_v1", { first_name: "Vidushi", call_time: "Sun, 13 Dec, 3:00 pm IST", join_info: "Our Founders will call you on this number." }, "call-reminder");
  assert.match(summary, /our call reminder message/);
  assert.match(summary, /call_time: Sun, 13 Dec, 3:00 pm IST/);
  assert.ok(!/first_name/.test(summary), "their own name is not a detail worth repeating back");
  // Wati gives the template back with no words and no sender: without our record it reads as the LEAD sending an attachment
  const raw = [
    { from: "customer", text: "[media]", t },                       // really our reminder
    { from: "customer", text: "Can we do it 3:30 today?", t: t + 540_000 },
  ];
  assert.deepEqual(repairOwnMessages(raw, []), raw, "with nothing recorded, the chat is left exactly as Wati gave it");
  const fixed = repairOwnMessages(raw, [{ t: t + 1200, text: summary, kind: "template" }]);
  assert.equal(fixed[0].from, "us");
  assert.match(fixed[0].text, /call_time: Sun, 13 Dec, 3:00 pm IST/, "what we last said to her is in the chat Claude reads");
  assert.equal(fixed[1].from, "customer"); assert.equal(fixed[1].text, "Can we do it 3:30 today?");
  // a real blank from the lead, with nothing of ours near it, stays hers
  assert.equal(repairOwnMessages([{ from: "customer", text: "[media]", t: t + 7 * 3600_000 }], [{ t, text: summary, kind: "template" }])[0].from, "customer");
  // and the same record tells the webhook that the echo of our template is not a person speaking
  const c = { sentLog: [{ t: Date.now() - 5_000, text: summary, kind: "template" }] };
  assert.equal(sentByAgent(c, ""), true, "no words, moments after our template: ours");
  assert.equal(sentByAgent(c, summary), true);
  assert.equal(sentByAgent(c, "Yes sure, we will call you"), false, "a person's own message is a person's");
  assert.equal(sentByAgent({ sentLog: [{ t: Date.now() - 20 * 60_000, text: summary, kind: "template" }] }, ""), false, "long after, we cannot claim it");
  const wa = (await import("node:fs")).readFileSync(new URL("../netlify/functions/wati-process-background.mjs", import.meta.url), "utf8");
  assert.match(wa, /!sentByAgent\(c, evt\.text\)/, "the outbound branch asks whether the message was ours before calling it a person");
});

test("Vidushi (L142): a time they name that is free moves the call, instead of offering a list", async () => {
  const { startReschedule } = await import("../lib/consult.mjs");
  const now = Date.parse("2026-12-13T08:24:00Z");           // 1:54 pm IST
  const at = (h) => Date.parse("2026-12-13T00:00:00+05:30") + h * 3600_000;
  const booked = { stage: "done", lang: "en", fields: { number: "+919818660322" }, callPref: "phone", callBooked: { start: at(15), label: "Sun, 13 Dec, 3:00 pm IST", eventId: "ev-vidushi" }, notes: "" };
  const moves = [];
  // offer() keeps four hours' notice, so 3:30 pm today is not in it: moving a call already booked must not depend on that list
  const deps = { now: () => now, waId: "919818660322", offer: async () => [at(18), at(19)], move: async (a) => { moves.push(a); return { ok: true, start: a.start }; } };
  const r = await startReschedule(booked, "Can we do it 3:30 today?", deps);
  assert.equal(r.kind, "call-moved");
  assert.equal(moves.length, 1); assert.equal(moves[0].eventId, "ev-vidushi"); assert.equal(moves[0].start, at(15.5));
  assert.match(r.reply, /moved to Sun, 13 Dec, 3:30 pm IST/);
  assert.ok(!/here are|other times/i.test(r.reply), "no list of times: it is done");
  assert.equal(r.q.stage, "done"); assert.equal(r.q.callBooked.start, at(15.5));
  // the time has gone: other times are offered rather than a hand-over
  const taken = { now: () => now, waId: "919818660322", offer: async () => [at(18), at(19)], move: async () => ({ ok: false, taken: true }) };
  const t2 = await startReschedule(booked, "Can we do it 3:30 today?", taken);
  assert.equal(t2.kind, "slots-offered"); assert.match(t2.reply, /just taken/);
  // a time minutes away is not moved to on our own: the usual offer of times stands
  const soon = await startReschedule(booked, "can we do it at 2pm today?", { ...deps, move: async () => { throw new Error("must not move a call that is all but here"); } });
  assert.equal(soon.kind, "reschedule-offered");
  // and with no time named at all, nothing is moved
  moves.length = 0;
  const plain = await startReschedule(booked, "can we reschedule?", deps);
  assert.equal(plain.kind, "reschedule-offered"); assert.equal(moves.length, 0);
});

test("Aastha (L143): the agent does not chase a client, a chat your team is in, or its own reply", async () => {
  const { nothingToChase, theirChat, alreadyBooked } = await import("../lib/nudge.mjs");
  const { readFileSync } = await import("node:fs");
  // Her chat, as it stood at 10 am: "Okay!" at 11:21:30 pm, then our three replies seconds later
  const her = Date.parse("2026-12-12T17:51:30Z"), ours = Date.parse("2026-12-12T17:51:44Z");
  assert.equal(nothingToChase({ lastCustomerAt: her, lastOutAt: ours }), true, "our answer to her is not a question she ignored");
  // a real unanswered question of ours, hours after they last wrote, is still worth a follow-up
  assert.equal(nothingToChase({ lastCustomerAt: her, lastOutAt: her + 4 * 3600_000 }), false);
  assert.equal(nothingToChase({ lastOutAt: ours }), false, "a chat they never wrote in is not covered by this rule");
  // the team was in her chat (Sanjay's payment messages), and she is booked with us
  assert.equal(theirChat({}, { teamSpoke: true }), true);
  assert.equal(theirChat({ humanSpoke: true }, { teamSpoke: false }), true);
  assert.equal(theirChat({}, { teamSpoke: false }), false, "the agent's own chats are still its own");
  assert.equal(alreadyBooked({ q: { callBooked: { eventId: "ev1" } } }), true);
  assert.equal(alreadyBooked({ client: true }), true);
  assert.equal(alreadyBooked({ q: { stage: "done", fields: {} } }), false, "a lead who finished the questions is still a lead");
  // and the follow-up job asks all three before anyone writes a word
  const job = readFileSync(new URL("../netlify/functions/lead-nudge.mjs", import.meta.url), "utf8");
  for (const rule of ["theirChat(c, chat)", "alreadyBooked(c)", "nothingToChase(chat)"]) assert.ok(job.includes(`if (${rule})`), `the nudge job must check ${rule}`);
  const guards = job.indexOf("nothingToChase(chat)"), writes = job.indexOf("draftFollowUp(");
  assert.ok(guards > 0 && guards < writes, "the three checks come before Claude is asked to write anything");
  assert.ok(readFileSync(new URL("../netlify/functions/quiet-followup.mjs", import.meta.url), "utf8").includes("nothingToChase(chat)"), "the quiet follow-up asks the same");
});

test("Apurva (L144): what they already told us is answered, never asked back", async () => {
  const { packageReply, PACKAGE_CLARIFY } = await import("../lib/facts.mjs");
  const { readFileSync } = await import("node:fs");
  // Her record at the moment she asked "Wat will chrge for 2 days": we had just printed "Looking for: Planning and Decoration"
  const hers = { stage: "confirm", fields: { occasion: "Wedding", date: "March 13 & 14 2027", location: "Dehradun and Manesar", guests: "50-60", requirement: "Planning + Decoration" } };
  const answer = packageReply(hers);
  assert.notEqual(answer, PACKAGE_CLARIFY, "we do not ask which package when she has told us");
  assert.match(answer, /D[eé]cor|planning/i);
  // nothing on file: the question is still the right thing to send
  assert.equal(packageReply({ stage: "new", fields: {} }), PACKAGE_CLARIFY);
  assert.equal(packageReply({ stage: "asking", fields: { requirement: "pending" } }), PACKAGE_CLARIFY, "a placeholder is not an answer");
  // and no handler sends the bare question any more: every one of them goes through packageReply
  for (const f of ["wati-process-background", "ig-process-background"]) {
    const src = readFileSync(new URL(`../netlify/functions/${f}.mjs`, import.meta.url), "utf8");
    const bare = [...src.matchAll(/(?:agentSend|send)\(PACKAGE_CLARIFY\)|\?\s*PACKAGE_CLARIFY\s*:/g)];
    assert.equal(bare.length, 0, `${f} still sends the bare package question somewhere`);
    assert.ok(src.includes("packageReply("), `${f} asks what we already know first`);
  }
  // one call confirmation per lead, whatever runs at the same time (three reached her in one minute)
  const ig = readFileSync(new URL("../netlify/functions/ig-process-background.mjs", import.meta.url), "utf8");
  const lock = ig.indexOf("waconfirm:${waId}"), sendIt = ig.indexOf('"call-confirmation")');
  assert.ok(lock > 0 && lock < sendIt, "the confirmation is claimed before it is sent");
  assert.match(ig, /saveContact\(waId, \{ name: name \|\| undefined, q: \{ \.\.\.q, waConfirmSent: true \} \}\)/, "WhatsApp is told who she is");
});

test("Apurva (L144): moving to WhatsApp carries over what she said on Instagram", async () => {
  const { firstWhatsApp } = await import("../lib/wafirst.mjs");
  const saved = [];
  const igFields = { occasion: "Wedding", date: "March 13 & 14 2027", guests: "50-60", requirement: "Planning + Decoration" };
  const deps = {
    template: () => "quiet_1", getIg: async () => ({ username: "apurvakeshri", q: { stage: "confirm", fields: igFields } }),
    getContact: async () => ({}), getInstagramHistory: async () => [{ from: "customer", text: "Wat will chrge for 2 days" }],
    getIgHistory: async () => [], mergeHistory: (a) => a || [], contextCheck: async () => ({ send: true }),
    sendTemplate: async () => {}, saveContact: async (id, patch) => { saved.push(patch); return patch; }, now: () => 1_700_000_000_000,
  };
  const r = await firstWhatsApp({ waId: "919599441375", name: "Apurva Keshri", mcId: "313934484" }, deps);
  assert.equal(r.sent, true);
  const carried = saved.find((p) => p.q);
  assert.ok(carried, "her answers come with her");
  assert.deepEqual(carried.q.fields, igFields);
  assert.equal(carried.q.stage, "new");
  // someone already talking to us on WhatsApp keeps the record they have
  saved.length = 0;
  await firstWhatsApp({ waId: "919599441375", name: "Apurva", mcId: "313934484" }, { ...deps, getContact: async () => ({ q: { stage: "asking", fields: { guests: "200" } } }) });
  assert.ok(!saved.some((p) => p.q), "we never write over the WhatsApp record she already has");
});

test("Shefali (L146): not knowing is an answer, and the question we excused them from does not come back", async () => {
  const { advance, UNDECIDED } = await import("../lib/qualify.mjs");
  const { checkOutgoing } = await import("../lib/guard.mjs");
  // Her chat: everything in but what she is looking for, and she has just been asked it twice
  const hers = { stage: "asking", asked: "requirement", lang: "en", channel: "instagram", greeted: true, serviceAsked: false,
    fields: { occasion: "Wedding", date: "Nov-Dec 2027", location: "Rishikesh", guests: "250-300", number: "+917717787499" } };
  const r = advance(hers, "I am not sure of it right now", {}, "Shefali", "", "That is perfectly fine, Shefali, there is no need to decide right now.");
  assert.equal(r.q.fields.requirement, UNDECIDED, "what she said is kept as her answer");
  assert.ok(!/full planning, decoration only, or both/i.test(r.reply), "the question she just declined is not asked a third time");
  assert.notEqual(r.q.asked, "requirement");
  assert.notEqual(r.kind, "ask", "with nothing left to ask, the flow moves on instead of asking");
  // a real answer is still read as one, and an unsure reply to a question we have not asked changes nothing
  const real = advance(hers, "both please", { requirement: "both" }, "Shefali");
  assert.equal(real.q.fields.requirement, "Planning + Decoration");
  const done = advance({ ...hers, stage: "confirm", asked: null }, "not sure", {}, "Shefali");
  assert.ok(!done.q.fields.requirement, "nothing is invented for a question that was never put");
  // and the guard keeps a question out of a message that has just excused them from it
  const both = "That is perfectly fine, Shefali, there is no need to decide right now. Our Founders can talk you through the options on a short, no-obligation call.\n\nWould you like help with full planning, decoration only, or both?";
  const out = checkOutgoing({ msg: both, prev: {}, lastIn: "I am not sure of it right now", now: Date.now() });
  const kept = String(out?.msg ?? "");
  assert.ok(/no need to decide/.test(kept) && !/full planning, decoration only, or both/i.test(kept), "the excuse stays, the question goes");
});

test("Aadya (L147): Claude decides first, and the code holds the choice to the reading", async () => {
  const { settle, render, replay, markSenders } = await import("../lib/decide.mjs");
  const { TEAM_EMAIL, contactFull } = await import("../lib/facts.mjs");
  assert.equal(TEAM_EMAIL, "info@saffroncollective.in"); assert.match(contactFull(), /info@saffroncollective\.in/);
  const known = { occasion: "Wedding", date: "Early December 2027", location: "Tijara", guests: "Around 250", requirement: "Planning" };
  // "I'm travelling won't be able to get on a call but I wanted a general idea of your fees and what all you cover"
  const travelling = { read: "She cannot take a call and wants fees and what we cover.", known, call: "declined", actions: [{ do: "answer_inclusions" }, { do: "offer_call", words: "" }] };
  const p1 = settle(travelling);
  assert.deepEqual(p1.actions.map((a) => a.do), ["answer_inclusions"], "the call is not offered to someone who said she cannot take one");
  assert.ok(p1.notes.some((n) => /cannot take a call/.test(n)));
  // "Great thank you" is not a choice of Google Meet: no times
  const p2 = settle({ known, call: "wanted", call_kind: "", actions: [{ do: "send_times" }] });
  assert.deepEqual(p2.actions.map((a) => a.do), ["offer_call"]);
  // a person from the team is answering: nothing goes out, whatever was chosen
  const p3 = settle({ known, team_is_answering: true, actions: [{ do: "offer_call" }] });
  assert.equal(render({ known }, p3).send, false);
  // a detail they left undecided is never asked; with nothing else missing the summary goes instead (Shefali, L146)
  const shefali = { known: { ...known, requirement: "" }, undecided: ["requirement"], call: "not_raised", actions: [{ do: "ask_next", field: "requirement", words: "That is perfectly fine." }] };
  const p4 = settle(shefali);
  assert.deepEqual(p4.actions.map((a) => a.do), ["send_summary"]);
  const out4 = render(shefali, p4, { name: "Shefali" });
  assert.ok(!/full planning, decoration only, or both/i.test(out4.text)); assert.match(out4.text, /To decide on the call/);
  // one question to a message, and her email question gets the email
  assert.equal(settle({ known: {}, actions: [{ do: "ask_next", field: "date" }, { do: "offer_call" }] }).actions.length, 1);
  assert.match(render({ known }, { actions: [{ do: "share_contact" }] }).text, /info@saffroncollective\.in/);
  // words that carry a call question are dropped for someone who declined the call; figures never pass
  const cont = render({ known, call: "declined" }, { actions: [{ do: "continue_in_chat", words: "Of course, please share here.\n\nWould you prefer a Google Meet video call or a phone call?" }] });
  assert.ok(!/Google Meet/.test(cont.text) && /share here/.test(cont.text));
  assert.equal(render({ known }, { actions: [{ do: "answer", words: "It starts at ₹3 lakh." }] }).send, false);
  // the replay: a burst is one turn, the team's lines are marked, and nothing is sent by it
  const t0 = Date.parse("2026-12-16T14:51:00Z");
  const hist = markSenders([
    { from: "customer", text: "Can I send a detailed message or email?", t: t0 },
    { from: "us", text: "Sure", t: t0 + 5_000 }, { from: "us", text: "Of course, please share here.", t: t0 + 9_000 },
    { from: "customer", text: "As we haven't finalised many things", t: t0 + 20_000 }, { from: "customer", text: "Great thank you", t: t0 + 25_000 },
  ], [{ t: t0 + 9_500, text: "Of course, please share here." }]);
  assert.equal(hist[1].by, "team"); assert.equal(hist[2].by, "agent");
  const rows = await replay({ channel: "WhatsApp", name: "Aadya", history: hist, decideFn: async ({ history }) => ({ read: `saw ${history.length}`, known, call: "declined", team_is_answering: history.length > 2, actions: [{ do: "offer_call" }] }) });
  assert.equal(rows.length, 2, "two turns: the burst of two messages is answered once");
  assert.equal(rows[1].them.length, 2); assert.equal(rows[1].text, "(nothing is sent)");
});

test("Aadya (L147): a decision that does not come back says why, and has room to be written", async () => {
  const { decide, replay } = await import("../lib/decide.mjs");
  const realFetch = globalThis.fetch, key = process.env.ANTHROPIC_API_KEY; process.env.ANTHROPIC_API_KEY = "test";
  let cap = 0;
  try {
    globalThis.fetch = async (_u, init) => { cap = JSON.parse(init.body).max_tokens; return { ok: true, json: async () => ({ stop_reason: "max_tokens", content: [{ type: "text", text: '{"read":"She cannot take a call' }] }) }; };
    const cut = await decide({ history: [{ from: "customer", text: "hi" }] });
    assert.equal(cut.failed, "cut off at the token cap"); assert.ok(cap >= 4000, "the reading, the details and the words need room");
    globalThis.fetch = async () => ({ ok: false, status: 429, text: async () => "slow down" });
    assert.match((await decide({ history: [] })).failed, /^http 429/);
    const rows = await replay({ history: [{ from: "customer", text: "hi" }] });
    assert.match(rows[0].failed, /http 429/, "the replay shows the reason instead of a blank");
  } finally { globalThis.fetch = realFetch; if (key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = key; }
});

test("Aadya (L147): what the first replay got wrong — the offer, the order, repeats, reactions, a picked time, a cut-off message", async () => {
  const { settle, render, replay, isReaction, ACTIONS } = await import("../lib/decide.mjs");
  const { readFileSync } = await import("node:fs");
  for (const a of ["share_offer", "book_time", "move_call"]) assert.ok(ACTIONS[a], `${a} is on the menu`);
  const offer = { text: "It is a full heritage venue: a 250-year-old haveli with 52 rooms and 40 luxury tents.", when: "Leads who ask about the venue" };
  // Shefali's first message asked about the venue: the offer goes out, then one question, in order
  const d1 = { known: {}, call: "not_raised", actions: [{ do: "share_offer" }, { do: "ask_next", field: "guests" }] };
  const p1 = settle(d1, { channel: "Instagram" });
  assert.equal(p1.actions[1].field, "occasion", "details are asked in order, not the one Claude happened to pick");
  assert.match(render(d1, p1, { offer }).text, /250-year-old haveli[\s\S]*\?/);
  // her "what is the difference?": the explanation stays, only the paragraph that asked a second question goes
  const d2 = { known: { occasion: "Wedding", date: "Nov-Dec 2027", location: "Rishikesh", guests: "250-300" }, actions: [{ do: "ask_next", field: "requirement", words: "With full planning our team looks after your wedding from day one. Decor and styling is the creative side.\n\nWhich feels closer to what you need?" }] };
  const t2 = render(d2, settle(d2)).text;
  assert.match(t2, /With full planning our team looks after/); assert.equal((t2.match(/\?/g) || []).length, 1);
  // fees and what we cover together: once, not two long blocks; and nothing already said in the chat is said again
  const d3 = { known: { requirement: "Planning" }, call: "declined", actions: [{ do: "answer_fees" }, { do: "answer_inclusions" }] };
  assert.deepEqual(settle(d3).actions.map((a) => a.do), ["answer_inclusions"]);
  const fees = render({ known: {} }, { actions: [{ do: "answer_fees" }] }, { text: "charges" }).text;
  const again = render({ known: {} }, { actions: [{ do: "answer_fees" }] }, { text: "charges", said: fees.split(/\n\n+/) });
  assert.equal(again.send, false); assert.equal(again.repeated, 1);
  // "1" picks a time we offered; "can we do it 3:30 today?" moves a booked call; "call me in the morning" keeps the morning
  assert.match(render({ known: {} }, { actions: [{ do: "book_time", when: "Mon, 14 Dec, 3:30 pm" }] }).text, /books "Mon, 14 Dec, 3:30 pm"/);
  assert.match(render({ known: {} }, { actions: [{ do: "move_call", when: "3:30 today" }] }).text, /moves the call to "3:30 today"/);
  assert.match(render({ known: {} }, settle({ known: {}, call: "wanted", call_kind: "phone", actions: [{ do: "send_times", when: "morning" }] })).text, /open times for "morning"/);
  // an emoji reaction is not a turn and is never shown to Claude
  assert.ok(isReaction({ text: "[2]" }) && !isReaction({ text: "2" }) && !isReaction({ text: "[media]" }));
  const seen = [];
  const rows = await replay({ history: [{ from: "customer", text: "Chrges" }, { from: "us", text: "fees…" }, { from: "customer", text: "[2]" }], decideFn: async ({ history }) => { seen.push(history.map((m) => m.text)); return { known: {}, actions: [{ do: "stay_quiet" }] }; } });
  assert.equal(rows.length, 1, "the reaction is not a turn to answer"); assert.ok(!seen.flat().includes("[2]"));
  // and a long message reaches Claude whole
  assert.match(readFileSync(new URL("../lib/wati.mjs", import.meta.url), "utf8"), /String\(m\.text \?\? ""\)\.slice\(0, 1500\)/);
});

test("Aadya (L147): last round — a welcome on the first reply, the fee answer by what they want, records, and the team told", async () => {
  const { settle, render, replay, ACTIONS } = await import("../lib/decide.mjs");
  assert.ok(ACTIONS.leave_to_team);
  // the first reply opens with the welcome, once; later replies do not
  const d = { known: { occasion: "Wedding" }, actions: [{ do: "answer_inclusions" }, { do: "ask_next", field: "date" }] };
  const first = render(d, settle(d), { name: "Aadya", first: true }).text;
  assert.match(first, /^Hello Aadya,\n\nWelcome to Saffron Collective!/); assert.match(first, /Full Wedding Planning/);
  assert.ok(!/^Hello/.test(render(d, settle(d), { name: "Aadya" }).text));
  // "planning and coordination" in her message no longer picks the day-coordination package
  const all = render({ known: {} }, { actions: [{ do: "answer_inclusions" }] }, { text: "overall planning and coordination" }).text;
  assert.match(all, /Full Wedding Planning[\s\S]*Partial Planning[\s\S]*Wedding Day Coordination/);
  // a new question in a chat our team is handling: nothing is sent, and the team is told
  const p = settle({ known: {}, team_is_answering: true, needs_reply: true, actions: [{ do: "answer", words: "Here are the next steps." }] });
  assert.deepEqual(p.actions.map((a) => a.do), ["leave_to_team"]);
  const out = render({}, p); assert.equal(out.send, false); assert.equal(out.handover, true);
  assert.deepEqual(settle({ known: {}, team_is_answering: true, actions: [{ do: "offer_call" }] }).actions.map((a) => a.do), ["stay_quiet"]);
  // what our records say reaches Claude, and someone on record is not welcomed as new
  let got = null;
  const rows = await replay({ name: "Aastha", standing: "a person from our team has been handling this chat", history: [{ from: "customer", text: "Like this combination!" }], decideFn: async (a) => { got = a; return { known: {}, actions: [{ do: "answer", words: "Thank you for sharing these." }] }; } });
  assert.match(got.standing, /handling this chat/); assert.ok(!/Welcome to Saffron/.test(rows[0].text));
});

test("Aadya (L147): live in the call step — nothing goes out unless Claude chose it", async () => {
  const { callStepGate } = await import("../lib/decide.mjs");
  const { readFileSync } = await import("node:fs");
  const fields = { occasion: "Wedding", date: "Early December 2027", location: "Tijara", guests: "Around 250", requirement: "Planning" };
  const q = { stage: "call", lang: "en", fields, notes: "" };
  const gate = (d, over = {}) => callStepGate({ name: "Aadya", text: "x", history: [{ from: "us", text: "Would you prefer a Google Meet video call or a phone call?" }, { from: "customer", text: "x" }], q, decideFn: async () => ({ known: fields, ...d }), ...over });
  // "I'm travelling won't be able to get on a call but I wanted … your fees and what all you cover"
  const a = await gate({ read: "cannot call, wants fees", call: "declined", actions: [{ do: "answer_inclusions" }, { do: "offer_call" }] });
  assert.equal(a.kind, "send"); assert.match(a.text, /Full Wedding Planning/); assert.ok(!/Google Meet/.test(a.text));
  assert.equal(a.q.stage, "done", "the call step is closed: the question cannot come round again"); assert.equal(a.q.callDeclined, true); assert.equal(a.team, true);
  // "Okay thank you" / "Great thank you": nothing, and never a list of times
  assert.equal((await gate({ call: "declined", actions: [{ do: "stay_quiet" }] })).kind, "quiet");
  assert.equal((await gate({ call: "wanted", call_kind: "", actions: [{ do: "send_times" }] })).kind, "quiet", "times without a choice of Meet or phone become the call question, which was already asked once");
  // a real choice moves forward, and the booking code carries it out
  assert.equal((await gate({ call: "wanted", call_kind: "phone", actions: [{ do: "send_times", when: "morning" }] })).kind, "proceed");
  assert.equal((await gate({ call: "wanted", actions: [{ do: "book_time", when: "1" }] }, { q: { ...q, stage: "slots" } })).kind, "proceed");
  // a question in the call step is answered, and the call question is not put again under it
  const ans = await gate({ call: "not_raised", actions: [{ do: "share_contact" }, { do: "offer_call" }] });
  assert.equal(ans.kind, "send"); assert.match(ans.text, /info@saffroncollective\.in/); assert.equal(ans.q.stage, "call");
  // a person from the team is answering: silence, or the team is told when there is something to answer
  assert.equal((await gate({ team_is_answering: true, actions: [{ do: "offer_call" }] })).kind, "quiet");
  assert.equal((await gate({ team_is_answering: true, needs_reply: true, actions: [{ do: "answer", words: "x" }] })).kind, "team");
  // Claude cannot be reached, or the switch is off: the old flow runs and says why
  assert.match((await gate({}, { decideFn: async () => ({ failed: "http 429" }) })).why, /429/);
  process.env.DECIDE_FIRST = "off";
  try { assert.equal((await gate({ actions: [{ do: "stay_quiet" }] })).kind, "proceed"); } finally { delete process.env.DECIDE_FIRST; }
  // both handlers ask the gate before their own call-step code
  for (const f of ["wati-process-background", "ig-process-background"]) {
    const src = readFileSync(new URL(`../netlify/functions/${f}.mjs`, import.meta.url), "utf8");
    const gateAt = src.indexOf("await leadGate("), flowAt = src.indexOf("const cr = await consultTurn(q, slotText(q, text, gateWhen), consultDeps)");
    assert.ok(gateAt > 0 && gateAt < flowAt, `${f}: the gate comes before the booking code`);
  }
});

test("Aadya (L147): Claude decides first at every stage — details, summary, call, and after booking", async () => {
  const { leadGate } = await import("../lib/decide.mjs");
  const { claimOnce, sendKey } = await import("../lib/state.mjs");
  const { readFileSync } = await import("node:fs");
  const fields = { occasion: "Wedding", date: "Nov-Dec 2027", location: "Rishikesh", guests: "250-300" };
  const run = (stage, d, extra = {}) => leadGate({ name: "Shefali", text: "x", history: [{ from: "customer", text: "x" }], q: { stage, lang: "en", fields, notes: "", ...extra }, decideFn: async (a) => { run.saw = a.standing; return { known: fields, ...d }; } });
  // DETAILS: "I am not sure of it right now" — the flow carries on, told that this detail is theirs to decide later
  const a = await run("asking", { undecided: ["requirement"], actions: [{ do: "send_summary" }] }, { asked: "requirement" });
  assert.equal(a.kind, "proceed"); assert.deepEqual(a.undecided, ["requirement"]); assert.equal(a.pre, "", "while details are collected the stage's own code answers and asks in one message");
  assert.match(run.saw, /last asked for: requirement/);
  // a bare "ok" while we wait for a detail: nothing; a person from the team answering: nothing
  assert.equal((await run("asking", { actions: [{ do: "stay_quiet" }] })).kind, "quiet");
  assert.equal((await run("asking", { team_is_answering: true, actions: [{ do: "ask_next", field: "requirement" }] })).kind, "quiet");
  // SUMMARY: they confirm, Claude invites them to the call, the flow sends the invitation; they say they cannot call, the step closes
  assert.equal((await run("confirm", { call: "not_raised", actions: [{ do: "offer_call" }] })).kind, "proceed");
  const no = await run("confirm", { call: "declined", actions: [{ do: "continue_in_chat", words: "That is absolutely fine, please share whatever you like here." }] });
  assert.equal(no.kind, "send"); assert.equal(no.q.stage, "done"); assert.equal(no.team, true);
  // AFTER BOOKING: "Okay!" gets nothing; "Chrges" gets the fees and the chat stays as it is; "can we do 3:30 today?" goes to the code that moves calls
  const booked = { callBooked: { label: "Mon, 14 Dec, 3:30 pm", eventId: "ev1" } };
  assert.equal((await run("done", { call: "booked", actions: [{ do: "stay_quiet" }] }, booked)).kind, "quiet");
  assert.match(run.saw, /a call with our Founders is booked for Mon, 14 Dec, 3:30 pm/);
  const fees = await run("done", { call: "booked", actions: [{ do: "answer_fees" }] }, booked);
  assert.equal(fees.kind, "send"); assert.match(fees.text, /flat fee/); assert.equal(fees.q.stage, "done");
  assert.equal((await run("done", { call: "booked", actions: [{ do: "move_call", when: "3:30 today" }] }, booked)).kind, "proceed");
  // ONE COPY: the same words to the same person in the same minute are one message; a different minute or person is another
  const t = Date.parse("2026-12-16T14:43:10Z");
  assert.equal(sendKey("919650082667", "Hello Aadya,\n\nWelcome!", t), sendKey("919650082667", "hello aadya,  welcome!", t + 30_000));
  assert.notEqual(sendKey("919650082667", "Hello", t), sendKey("919650082667", "Hello", t + 61_000));
  assert.notEqual(sendKey("919650082667", "Hello", t), sendKey("919990003850", "Hello", t));
  assert.equal(typeof (await claimOnce(`test:${t}`)), "boolean");
  for (const f of ["wati-process-background", "ig-process-background"]) {
    const src = readFileSync(new URL(`../netlify/functions/${f}.mjs`, import.meta.url), "utf8");
    assert.equal((src.match(/await leadGate\(/g) || []).length, 2, `${f}: one gate for the open stages, one for a finished chat`);
    assert.match(src, /claimOnce\(sendKey\(/, `${f}: a message is claimed before it is sent`);
    assert.ok(src.indexOf("await leadGate(") < src.indexOf("brainTurn("), `${f}: the gate comes before the brain and the flow`);
  }
});

// L148 (Achal, Instagram): "Can you text me on WhatsApp instead" was answered with the whole package list, and his next question with silence.
test("Achal (L148): the chat reaches Claude in its real order, WhatsApp is a yes, a chosen answer is not dropped, and the chat stays open", async () => {
  const { mergeHistory } = await import("../lib/igapi.mjs");
  const { leadGate, settle, render, whatsappMove, ACTIONS, decideSystem } = await import("../lib/decide.mjs");
  const { WA_ASKED_NOTE } = await import("../lib/leadfields.mjs");
  const { readFileSync } = await import("node:fs");
  const T = (text) => ({ from: "customer", text }), U = (text) => ({ from: "us", text });
  // 1. THE ORDER. Our record holds the whole chat; Instagram returned only the newest part. The older messages keep their place at the front.
  const own = [T("Hi! I'm looking for a wedding planner. Could you share your packages and services?"), U("Hello Achal, Welcome to Saffron Collective!"), T("Every thing expect venue"), U("Could you share your mobile number"), T("9149201505"), U("Which city"), T("Gurgaon"), U("Here is what we have noted"), T("Yes"), U("Would you prefer a Google Meet video call or a phone call?")];
  const merged = mergeHistory(own.slice(2), own);
  assert.equal(merged.length, 10);
  assert.match(merged[0].text, /looking for a wedding planner/, "his first enquiry is the FIRST line Claude reads");
  assert.match(merged.at(-1).text, /Google Meet/, "and the last line is the last thing that was said");
  // Instagram lagging behind (it has not yet shown our newest messages): those still go at the end, as before
  assert.match(mergeHistory(own.slice(0, 6), own).at(-1).text, /Google Meet/);
  assert.deepEqual(mergeHistory([T("x")], [T("y")]).map((m) => m.text), ["x", "y"]);
  // a message the team typed by hand (only Instagram has it) stays where Instagram put it
  const withTeam = mergeHistory([...own.slice(2, 5), U("typed by the team"), ...own.slice(6)], own);
  assert.ok(withTeam.findIndex((m) => m.text === "typed by the team") < withTeam.findIndex((m) => m.text === "Gurgaon"));

  // 2. WHATSAPP IS A YES, in fixed words, on the number we hold; the row gets the note that starts the WhatsApp chat; the chat is not closed
  assert.ok(ACTIONS.move_to_whatsapp); assert.match(decideSystem(null), /Answer their LAST message/);
  const fields = { occasion: "Wedding", date: "March 2027", location: "Gurgaon", guests: "200-250", requirement: "Planning", number: "+919149201505" };
  const gate = (stage, d, extra = {}, channel = "Instagram") => leadGate({ channel, name: "Achal", text: "Can you tect me on WhatsApp instead", history: [T("Can you tect me on WhatsApp instead")], q: { stage, lang: "en", fields, notes: "", ...extra }, decideFn: async () => ({ known: fields, ...d }) });
  const wa = await gate("call", { call: "declined", actions: [{ do: "move_to_whatsapp" }] });
  assert.equal(wa.kind, "send");
  assert.equal(wa.text, "Of course, Achal. We will message you on WhatsApp on +91 91492 01505. \u{1F33C}");
  assert.doesNotMatch(wa.text, /lakh|Full Wedding Planning|Google Meet/);
  assert.equal(wa.q.stage, "done"); assert.match(wa.q.notes, new RegExp(WA_ASKED_NOTE));
  assert.equal(wa.team, true); assert.equal(wa.soft, true, "the team is told and the chat stays open");
  assert.equal(wa.reason, "asked-for-whatsapp");
  // no number held: it is asked for, once, and that is what we wait for
  const noNum = await leadGate({ channel: "Instagram", name: "Achal", text: "text me on whatsapp", history: [T("text me on whatsapp")], q: { stage: "asking", fields: { occasion: "Wedding" }, notes: "" }, decideFn: async () => ({ known: { occasion: "Wedding" }, actions: [{ do: "move_to_whatsapp" }, { do: "ask_next", field: "date" }] }) });
  assert.equal(noNum.text, "Of course, Achal. Could you share your WhatsApp number, so we can message you there?");
  assert.equal(noNum.q.stage, "asking"); assert.equal(noNum.q.asked, "number");
  assert.equal((noNum.text.match(/\?/g) || []).length, 1, "one question to a message");
  // on WhatsApp itself the action means nothing: it becomes carrying on in the chat
  assert.deepEqual(settle({ actions: [{ do: "move_to_whatsapp" }] }, { channel: "WhatsApp" }).actions.map((a) => a.do), ["continue_in_chat"]);
  assert.match(whatsappMove("", "9149201505"), /\+91 91492 01505/);

  // 3. A CHOSEN ANSWER IS NOT DROPPED while details are collected: it is handed to the stage's code to go out with the next question
  const ans = await gate("asking", { actions: [{ do: "answer_inclusions" }, { do: "ask_next", field: "number" }] }, { fields: { occasion: "Wedding" } });
  assert.equal(ans.kind, "proceed"); assert.equal(ans.pre, ""); assert.match(ans.answer, /Full Wedding Planning/);
  // already in the chat: not handed over a second time
  const again = await leadGate({ channel: "Instagram", name: "Achal", text: "Yes", history: [U(render({}, { actions: [{ do: "answer_inclusions" }] }, {}).text), T("Yes")], q: { stage: "confirm", fields, notes: "" }, decideFn: async () => ({ known: fields, actions: [{ do: "answer_inclusions" }, { do: "offer_call" }] }) });
  assert.equal(again.kind, "proceed"); assert.equal(again.answer, "");
  // Claude's own checked words are carried too since L152 (Priyanka's "What services do you offer?" was dropped); in the call step the answer still goes first
  assert.equal((await gate("asking", { actions: [{ do: "answer", words: "We work across India." }, { do: "ask_next", field: "date" }] }, { fields: { occasion: "Wedding" } })).answer, "We work across India.");
  const inCall = await gate("call", { call: "wanted", call_kind: "meet", actions: [{ do: "answer_fees" }, { do: "send_times" }] });
  assert.match(inCall.pre, /flat fee/); assert.equal(inCall.answer, "");

  // 4. "CARRYING ON IN THE CHAT" DOES NOT CLOSE THE CHAT: the team is told softly; a real hand-over still closes it
  const cont = await gate("call", { call: "declined", actions: [{ do: "continue_in_chat", words: "That is absolutely fine." }] });
  assert.equal(cont.soft, true); assert.equal(cont.q.stage, "done");
  const hard = await gate("done", { call: "declined", actions: [{ do: "hand_to_team", words: "Our team will look into this for you." }] }, { callDeclined: true });
  assert.equal(hard.team, true); assert.equal(hard.soft, false, "a complaint or money matter is still handed over");
  // his next question in the finished chat is answered, not met with silence
  const next = await gate("done", { call: "declined", actions: [{ do: "answer", words: "Our planning fees are just above, and none of them includes a venue." }] }, { callDeclined: true });
  assert.equal(next.kind, "send"); assert.match(next.text, /none of them includes a venue/);
  // both handlers: a soft hand-over never goes through toHuman (which closes the chat), and the chosen answer reaches the flow
  for (const f of ["ig-process-background.mjs", "wati-process-background.mjs"]) {
    const src = readFileSync(new URL(`../netlify/functions/${f}`, import.meta.url), "utf8");
    assert.ok(/const softTeam = async/.test(src), `${f}: softTeam`);
    assert.equal((src.match(/g\.soft \? softTeam\(/g) || []).length, 4, `${f}: every gate hand-over checks soft`);
    assert.doesNotMatch(src.slice(src.indexOf("const softTeam = async"), src.indexOf("const softTeam = async") + 700), /esc: true/, `${f}: softTeam does not close the chat`);
    assert.match(src, /gateAnswer = g\.answer/); assert.match(src, /gateAnswer \? /);
  }
});

// L149 (Abhishek, WhatsApp): "Hey Swati", then his studio's name, then "Please call me once you free" — asked three times what event he is planning.
test("Abhishek (L149): who is writing comes first, a chosen call is never swapped for the next question, and one send is one line", async () => {
  const { leadGate, decideSystem, ACTIONS } = await import("../lib/decide.mjs");
  const { repairOwnMessages } = await import("../lib/wati.mjs");
  const { readFileSync } = await import("node:fs");
  const T = (text) => ({ from: "customer", text });
  // 1. Claude is told to work out who is writing, and that an unanswered question is not put again in other words
  const sys = decideSystem(null);
  assert.match(sys, /Work out WHO is writing/); assert.match(sys, /Hostculture Studio/);
  assert.match(sys, /never send them call slots/); assert.match(sys, /not asked again in other words/);
  assert.match(ACTIONS.hand_to_team, /not a new enquiry/);
  // someone we know asking for a call back: one line, the team is told, and the chat is with the team (no more questions from the agent)
  const q = { stage: "asking", asked: "occasion", lang: "en", fields: {}, notes: "" };
  const him = await leadGate({ name: "Abhishek", text: "Please call me once you free.", history: [T("Hey Swati, good evening."), T("Abhishek Rajput this side, from Hostculture Studio."), T("Please call me once you free.")], q,
    decideFn: async () => ({ known: {}, call: "not_raised", actions: [{ do: "hand_to_team", words: "Thank you, Abhishek. We have passed your message to Swati, and she will call you back." }] }) });
  assert.equal(him.kind, "send"); assert.equal(him.team, true); assert.equal(him.soft, false);
  assert.equal(him.text, "Thank you, Abhishek. We have passed your message to Swati, and she will call you back.");
  assert.doesNotMatch(him.text, /\?|occasion|event/);
  // 2. A real lead who says "please call me" while details are still open: Claude's choice of call times reaches the handler as callNow
  const lead = await leadGate({ name: "Riya", text: "Please call me", history: [T("Please call me")], q, decideFn: async () => ({ known: {}, call: "wanted", call_kind: "phone", actions: [{ do: "send_times" }] }) });
  assert.equal(lead.kind, "proceed"); assert.equal(lead.callNow, true);
  assert.equal((await leadGate({ name: "Riya", text: "Wedding", history: [T("Wedding")], q, decideFn: async () => ({ known: { occasion: "Wedding" }, actions: [{ do: "ask_next", field: "date" }] }) })).callNow, false);
  assert.equal((await leadGate({ name: "Riya", text: "phone", history: [T("phone")], q: { ...q, stage: "call" }, decideFn: async () => ({ known: {}, call: "wanted", call_kind: "phone", actions: [{ do: "send_times" }] }) })).callNow, false, "in the call step the booking code already does this");
  for (const f of ["ig-process-background.mjs", "wati-process-background.mjs"]) {
    const src = readFileSync(new URL(`../netlify/functions/${f}`, import.meta.url), "utf8");
    const at = src.indexOf("if (g.callNow");
    assert.ok(at > 0, `${f}: callNow is carried out`);
    const block = src.slice(at, at + 1400);
    assert.match(block, /fastTrack\(/); assert.match(block, /toHuman\("call-time-request", true\); return ok\(\)/, `${f}: with no times, a person calls; the next detail is never asked instead`);
  }
  // 3. One send is one line. Wati's own blank event lines next to a message we typed are not copies of it; a template still explains ONE blank line
  const t0 = 1_797_683_690_000;
  const chat = [{ from: "customer", text: "Hey Swati, good evening.", t: t0 }, { from: "us", text: "Hello Abhishek, Welcome", t: t0 + 2000 }, { from: "customer", text: "[media]", t: t0 + 3000 }, { from: "customer", text: "[1]", t: t0 + 4000 }];
  const typed = repairOwnMessages(chat, [{ t: t0 + 2000, text: "Hello Abhishek, Welcome" }, { t: t0 + 2100, text: "Hello Abhishek, Welcome", kind: "message" }]);
  assert.equal(typed.filter((m) => m.from === "us").length, 1, "the welcome is in the chat once");
  const tpl = repairOwnMessages([{ from: "customer", text: "[media]", t: t0 }, { from: "customer", text: "[media]", t: t0 + 5000 }], [{ t: t0 + 100, text: "(our call reminder message)", kind: "template" }]);
  assert.deepEqual(tpl.map((m) => m.from), ["us", "customer"], "one template, one line");
});

// L150 (Nihar, Instagram): a wedding in Rishikesh, "planning package, property etc" — sent the Jaipur haveli and asked for details he had given.
test("Nihar (L150): the offer stays in its place, it never re-asks what he gave, the next detail is asked, and a past month is next year", async () => {
  const { leadGate, offerPlaces, elsewhere, offerFor, venueElsewhere, decideSystem } = await import("../lib/decide.mjs");
  const { normalizeDate } = await import("../lib/qualify.mjs");
  const T = (text) => ({ from: "customer", text });
  const offer = { when: "Leads who ask about the property, a venue, a haveli or Jaipur, or reply to a venue post or reel we shared.", text: "It is a full heritage venue: a 250-year-old haveli with 52 rooms and 40 luxury tents. The rental for two days, for up to 250 guests, goes up to \u20B930 lakh inclusive of taxes, without catering. You are free to bring your own caterer. Please share as many details as you can (the occasion, date, number of guests and what you have in mind) so that we can set up a call with our Founders." };
  assert.deepEqual(offerPlaces(offer), ["Jaipur"]);
  assert.equal(elsewhere(offer, "Rishikesh"), true); assert.equal(elsewhere(offer, "Jaipur, Rajasthan"), false); assert.equal(elsewhere(offer, ""), false);
  assert.equal(elsewhere({ when: "asks about a venue or a haveli" }, "Rishikesh"), false, "an offer with no place is not held back");
  assert.match(decideSystem(offer), /ONE venue in ONE place/);
  const fields = { occasion: "Wedding", date: "First week of Dec 2027", location: "Rishikesh" };
  const q = { stage: "asking", lang: "en", fields, notes: "" };
  const history = [T("Hi we are looking to plan our wedding in Rishikesh. Tentatively first week of Dec. Could you share some details"), { from: "us", text: "Hello Nihar, Welcome to Saffron Collective!" }, T("First I would like to explore the planning package, property etc")];
  const g = await leadGate({ channel: "Instagram", name: "Nihar", text: history.at(-1).text, history, q, offer, decideFn: async () => ({ known: fields, actions: [{ do: "answer_inclusions" }, { do: "share_offer" }] }) });
  assert.equal(g.kind, "proceed", "the next detail is asked, so the stage's code carries the answer with it");
  assert.match(g.chose, /answer_inclusions \+ venue_elsewhere \+ ask_next/);
  assert.match(g.answer, /Full Wedding Planning \(starts at/);
  assert.match(g.answer, /Finding and shortlisting the right property in Rishikesh, and negotiating with it, is part of our Full Wedding Planning\./);
  assert.doesNotMatch(g.answer, /haveli|30 lakh|Please share/);
  assert.ok(g.notes.some((n) => /the offer is for Jaipur; they are planning in Rishikesh/.test(n)));
  const j = await leadGate({ channel: "Instagram", name: "Riya", text: "tell me about the property", history: [T("tell me about the property")], q: { stage: "asking", fields: { occasion: "Wedding" }, notes: "" }, offer, decideFn: async () => ({ known: { occasion: "Wedding" }, actions: [{ do: "share_offer" }] }) });
  assert.match(j.answer, /250-year-old haveli/); assert.doesNotMatch(j.answer, /Please share/);
  assert.equal(offerFor(offer.text, {}), offer.text, "with nothing known, the offer goes as it was set");
  assert.equal(venueElsewhere(""), "Finding and shortlisting the right property, and negotiating with it, is part of our Full Wedding Planning.");
  const now = Date.parse("2026-12-19T15:00:00Z");
  assert.equal(normalizeDate("first week of Dec", now), "First week of Dec 2027");
  assert.equal(normalizeDate("12 Dec", now), "12 Dec 2027");
  assert.equal(normalizeDate("28 Dec", now), "28 Dec 2026");
  assert.equal(normalizeDate("end of Dec", now), "End of Dec 2026");
  assert.equal(normalizeDate("March", now), "March 2027");
});

// L151 (Nihar): the Instagram list read the first 600 records by id, so a lead who wrote an hour ago but whose id sorts late was missing.
test("Nihar (L151): the newest Instagram chats are always in the list, whatever their id, and the hidden ones are found once", async () => {
  const { listIgContacts, noteRecent, recentSids } = await import("../lib/igstate.mjs");
  const mem = new Map();
  const now = Date.now();
  for (let i = 0; i < 700; i++) mem.set(`c:1${String(i).padStart(8, "0")}`, { q: { stage: "asking" }, name: `Old ${i}`, lastIn: now - 90 * 86_400_000 });
  mem.set("c:258863870", { q: { stage: "asking" }, name: "Nihar Chawalla", lastIn: now - 3_600_000 });
  const st = { list: async ({ prefix }) => ({ blobs: [...mem.keys()].filter((k) => k.startsWith(prefix)).sort().map((key) => ({ key })) }), get: async (k) => mem.get(k) ?? null, setJSON: async (k, v) => { mem.set(k, v); } };
  assert.ok([...mem.keys()].filter((k) => k.startsWith("c:")).sort().indexOf("c:258863870") >= 600);
  const first = await listIgContacts(600, { st });
  assert.ok(first.some((c) => c.name === "Nihar Chawalla"), "Nihar is listed");
  assert.deepEqual(await recentSids(st), ["258863870"]);
  assert.ok(mem.get("idx:seeded2")?.done, "the one-off fill finished and is not run again");
  const second = await listIgContacts(600, { st });
  assert.equal(second[0].sid, "258863870");
  mem.set("c:999999999", { q: { stage: "asking" }, name: "Newest", lastIn: now });
  await noteRecent("999999999", now, st);
  assert.deepEqual((await recentSids(st)).slice(0, 2), ["999999999", "258863870"]);
  assert.equal((await listIgContacts(600, { st }))[0].name, "Newest");
  const src = (await import("node:fs")).readFileSync(new URL("../lib/igstate.mjs", import.meta.url), "utf8");
  assert.match(src, /if \(patch\.lastIn \|\| patch\.lastOut\) await noteRecent\(sid/);
});

// L152 (Priyanka, Instagram ad): "What services do you offer?" got a warm line and the occasion question; on "Wedding", Claude chose to
// answer it at last and the answer was dropped.
test("Priyanka (L152): a lead's first question reaches Claude, and Claude's own answer is never dropped while details are collected", async () => {
  const { leadGate } = await import("../lib/decide.mjs");
  const { readFileSync } = await import("node:fs");
  const T = (text) => ({ from: "customer", text }), U = (text) => ({ from: "us", text });
  const services = "We plan weddings from the first call to the last dance: full planning, partial planning, wedding day coordination, and décor and styling.";
  // 1. Her first real question, right after our greeting (stage "new"): Claude answers it, and the occasion is asked with it, in one message
  const first = await leadGate({ channel: "Instagram", name: "Priyanka", text: "What services do you offer?", history: [T("Hi"), U("Hi Priyanka! Welcome to Saffron Collective. How can we help you?"), T("What services do you offer?")], q: { stage: "new", greeted: true, fields: {}, notes: "" },
    decideFn: async () => ({ known: {}, actions: [{ do: "answer", words: services }, { do: "ask_next", field: "occasion" }] }) });
  assert.equal(first.kind, "proceed");
  assert.equal(first.answer, services, "the answer goes to the flow, which asks the occasion with it");
  assert.doesNotMatch(first.answer, /Welcome/, "she was already greeted: no second welcome");
  // 2. "Wedding": Claude sees the question was never answered and answers it now; that answer is carried, not dropped
  const second = await leadGate({ channel: "Instagram", name: "Priyanka", text: "Wedding", history: [T("Hi"), U("Hi Priyanka!"), T("What services do you offer?"), U("Is this for a wedding, a reception, or another occasion?"), T("Wedding")], q: { stage: "asking", asked: "occasion", fields: { occasion: "Wedding" }, notes: "" },
    decideFn: async () => ({ known: { occasion: "Wedding" }, actions: [{ do: "answer", words: services }, { do: "ask_next", field: "number" }] }) });
  assert.equal(second.answer, services);
  // Claude's words still pass the checks: a question or a figure in them is not sent
  const checked = await leadGate({ channel: "Instagram", name: "P", text: "x", history: [T("x")], q: { stage: "asking", fields: { occasion: "Wedding" }, notes: "" },
    decideFn: async () => ({ known: { occasion: "Wedding" }, actions: [{ do: "answer", words: "Our planning starts at 2 lakh. Shall we talk?" }, { do: "ask_next", field: "date" }] }) });
  assert.doesNotMatch(checked.answer, /lakh|\?/);
  // 3. A brand-new lead who has heard nothing from us and gets a reply from Claude directly: the welcome comes first
  const all = { occasion: "Wedding", date: "March 2027", location: "Gurgaon", guests: "200", requirement: "Planning", number: "+919999999999" };
  const fresh = await leadGate({ channel: "Instagram", name: "Priyanka", text: "What services do you offer?", history: [T("What services do you offer?")], q: { stage: "new", fields: all, notes: "" },
    decideFn: async () => ({ known: all, actions: [{ do: "answer", words: services }] }) });
  assert.equal(fresh.kind, "send"); assert.match(fresh.text, /^Hello Priyanka/); assert.match(fresh.text, /from the first call to the last dance/);
  // 4. Both handlers: the decision step also runs for a new lead and on a first message
  for (const f of ["ig-process-background.mjs", "wati-process-background.mjs"]) {
    const src = readFileSync(new URL(`../netlify/functions/${f}`, import.meta.url), "utf8");
    assert.match(src, /\["new", "asking", "confirm", "call", "slots"\]\.includes\(q\.stage\)/, `${f}: a new lead reaches Claude`);
    const at = src.indexOf('["new", "asking", "confirm", "call", "slots"].includes(q.stage)');
    assert.doesNotMatch(src.slice(at, at + 120), /!firstTouch/, `${f}: a first message is not kept from Claude`);
    assert.match(src, /gateAnswer && !\["new", "asking"\]\.includes\(q\.stage\)/, `${f}: for a new lead the answer goes with the next question`);
  }
});

// L153 (Hinal, Instagram): marrying "near Mumbai, like Karjat" and asking how we can help; the reply never said we plan weddings there.
test("Hinal (L153): a lead marrying outside Delhi NCR is told once, in fixed words, that we plan weddings there", async () => {
  const { leadGate, acrossIndia } = await import("../lib/decide.mjs");
  const T = (text) => ({ from: "customer", text });
  assert.equal(acrossIndia("near Mumbai, like Karjat"), "We plan weddings across India, so a wedding in Karjat works well for us.");
  assert.equal(acrossIndia("Karjat (near Mumbai)"), "We plan weddings across India, so a wedding in Karjat works well for us.");
  assert.equal(acrossIndia("Rishikesh"), "We plan weddings across India, so a wedding in Rishikesh works well for us.");
  for (const home of ["Gurgaon", "Gurugram", "Delhi NCR", "Noida", ""]) assert.equal(acrossIndia(home), "", `${home || "no place"}: nothing is added`);
  const known = { occasion: "Wedding", date: "Nov 2027", location: "near Mumbai, like Karjat" };
  const ask = "Hey there, I wanna know how can you help us? I am from Mumbai and I am planning to get married in nov 2027 near mumbai like karjat. Can you let me know your quotation";
  // her first message: the line goes with the answer and the next question
  const g = await leadGate({ channel: "Instagram", name: "Hinal", text: ask, history: [T(ask)], q: { stage: "new", fields: {}, notes: "" }, decideFn: async () => ({ known, actions: [{ do: "answer_inclusions" }] }) });
  assert.equal(g.kind, "proceed");
  assert.match(g.answer, /^We plan weddings across India, so a wedding in Karjat works well for us\.\n\nHere is what each of our planning options includes/);
  // said once: a chat that already has it does not get it again
  const again = await leadGate({ channel: "Instagram", name: "Hinal", text: "Okay", history: [T(ask), { from: "us", text: "We plan weddings across India, so a wedding in Karjat works well for us." }, T("Okay")], q: { stage: "asking", fields: known, notes: "" }, decideFn: async () => ({ known, actions: [{ do: "answer_fees" }] }) });
  assert.doesNotMatch(again.answer, /across India/);
  // a reply Claude sends directly: after the welcome, before the answer
  const all = { ...known, guests: "200", requirement: "Planning", number: "+919999999999" };
  const s = await leadGate({ channel: "Instagram", name: "Hinal", text: ask, history: [T(ask)], q: { stage: "new", fields: all, notes: "" }, decideFn: async () => ({ known: all, actions: [{ do: "answer", words: "Our Founders plan every wedding with you from the first call." }] }) });
  assert.equal(s.kind, "send");
  assert.match(s.text, /^Hello Hinal,\n\nWelcome to Saffron Collective! \u{1F33C}\n\nWe plan weddings across India, so a wedding in Karjat works well for us\.\n\nOur Founders plan every wedding/u);
  // a lead in Gurgaon gets nothing extra
  const home = await leadGate({ channel: "Instagram", name: "Riya", text: "fees?", history: [T("fees?")], q: { stage: "asking", fields: { location: "Gurgaon" }, notes: "" }, decideFn: async () => ({ known: { occasion: "Wedding", location: "Gurgaon" }, actions: [{ do: "answer_fees" }] }) });
  assert.doesNotMatch(home.answer, /across India/);
});

// L154 (Arpit, Instagram): asked "full wedding planning, decor and styling only, or both?", he wrote "All"; the agent asked the same thing again.
test("Arpit (L154): what Claude read as answered fills the flow, so 'All' brings the summary, not the same question again", async () => {
  const { leadGate } = await import("../lib/decide.mjs");
  const { advance, normalizeRequirement, UNDECIDED } = await import("../lib/qualify.mjs");
  const { readFileSync } = await import("node:fs");
  const T = (text) => ({ from: "customer", text }), U = (text) => ({ from: "us", text });
  assert.equal(normalizeRequirement("All"), "Planning + Decoration");
  assert.equal(normalizeRequirement("all of it"), "Planning + Decoration");
  assert.equal(normalizeRequirement("Full planning and decor"), "Planning + Decoration");
  const fields = { occasion: "Wedding", date: "Nov 2027", number: "+919910510304", location: "Delhi", guests: UNDECIDED };
  const history = [T("I am getting married."), U("What date are you planning your event for?"), T("Nov 2027"), U("Could you share your mobile number"), T("9910510304"), U("Which city"), T("Delhi"), U("Roughly how many guests are you expecting?"), T("Different on different functions"), U("Are you looking for full wedding planning, decor and styling only, or both?"), T("All")];
  const q = { stage: "asking", asked: "requirement", lang: "en", fields, notes: "" };
  const g = await leadGate({ channel: "Instagram", name: "Arpit", text: "All", history, q,
    decideFn: async () => ({ read: "Arpit answered the requirement question with 'All', meaning full planning and decor.", known: { ...fields, requirement: "Full planning and decor" }, actions: [{ do: "send_summary" }] }) });
  assert.equal(g.kind, "proceed");
  assert.equal(g.known.requirement, "Full planning and decor");
  assert.equal(g.known.number, undefined, "the number is never taken from Claude's reading");
  // what the handler does with it, then the flow
  let q2 = q;
  for (const [k, v] of Object.entries(g.known || {})) if (!q2.fields[k]) q2 = { ...q2, fields: { ...q2.fields, [k]: k === "requirement" ? normalizeRequirement(v) : v } };
  assert.equal(q2.fields.requirement, "Planning + Decoration");
  const r = advance(q2, "All", {}, "Arpit");
  assert.equal(r.q.stage, "confirm", "every detail is in: the summary comes next");
  assert.doesNotMatch(r.reply || "", /full planning, decoration only, or both/i, "the same question is not asked again");
  // even without Claude, the flow itself now takes "All" as the answer to that question
  const alone = advance({ ...q, fields: { ...fields } }, "All", {}, "Arpit");
  assert.equal(alone.q.fields.requirement, "Planning + Decoration");
  for (const f of ["ig-process-background.mjs", "wati-process-background.mjs"]) {
    const src = readFileSync(new URL(`../netlify/functions/${f}`, import.meta.url), "utf8");
    assert.match(src, /for \(const \[k, v\] of Object\.entries\(g\.known \|\| \{\}\)\) if \(k !== "email" && !q\.fields\[k\]\)/, `${f}: Claude's reading fills the empty details`);
  }
});

// L155 (Priyanka): after L151 went live, a lead who wrote before it disappeared from the list and from the search by name.
test("Priyanka (L155): a growing recent-chats index never pushes an active lead out of the list", async () => {
  const { listIgContacts, recentSids } = await import("../lib/igstate.mjs");
  const mem = new Map(), now = Date.now();
  for (let i = 0; i < 700; i++) mem.set(`c:1${String(i).padStart(8, "0")}`, { q: { stage: "asking" }, name: `Old ${i}`, lastIn: now - 90 * 86_400_000 });
  // Priyanka: active today, wrote before the index existed, inside the first 600 by key, so the first fill never looked at her
  mem.set("c:100000550x", { q: { stage: "asking" }, name: "Priyanka Bajpai", lastIn: now - 5 * 3_600_000 });
  const st = { list: async ({ prefix }) => ({ blobs: [...mem.keys()].filter((k) => k.startsWith(prefix)).sort().map((key) => ({ key })) }), get: async (k) => mem.get(k) ?? null, setJSON: async (k, v) => { mem.set(k, v); } };
  // the state production was in: the old one-off fill done, and 200 newer leads in the index with ids that sort after hers
  mem.set("idx:seeded", { at: now });
  const index = [];
  for (let i = 0; i < 200; i++) { mem.set(`c:9${String(i).padStart(8, "0")}`, { q: { stage: "asking" }, name: `New ${i}`, lastIn: now - i * 60_000 }); index.push({ sid: `9${String(i).padStart(8, "0")}`, t: now - i * 60_000 }); }
  mem.set("idx:recent", index);
  const sorted = [...mem.keys()].filter((k) => k.startsWith("c:")).sort();
  assert.ok(sorted.indexOf("c:100000550x") < 600 && 200 + sorted.indexOf("c:100000550x") >= 600, "with the index first, her record sits past the cap");
  const first = await listIgContacts(600, { st });
  assert.ok(first.some((c) => c.name === "Priyanka Bajpai"), "she is found again");
  assert.ok((await recentSids(st)).includes("100000550x"), "and she is in the index now");
  const second = await listIgContacts(600, { st });
  assert.ok(second.some((c) => c.name === "Priyanka Bajpai"), "and stays in the list");
  assert.ok(second.findIndex((c) => c.name === "Priyanka Bajpai") < 600);
});

// L156 (Ramjee, Instagram): "your availability for May 18th and 19th 2027 ... at Bulandshahr" was never answered, and after "100-120" the
// agent tried to send "That number looks incomplete" (the guard stopped it and handed the chat over with a holding line).
test("Ramjee (L156): a guest range already saved is not a broken phone number, and a question about our dates gets an answer", async () => {
  const { newState, advance } = await import("../lib/qualify.mjs");
  const { leadGate, availabilityAnswer } = await import("../lib/decide.mjs");
  const { readFileSync } = await import("node:fs");
  const first = "Hi\nWould like to know your availability for May 18th and 19th 2027 for wedding at Bulandshahr";
  let q = advance(newState(), first, { occasion: "wedding", date: "18 and 19 May 2027", location: "Bulandshahr" }, "").q;
  assert.equal(q.asked, "guests");
  // what the handler does since L154: Claude's reading fills guests before the flow runs; the number reader calls "100-120" an incomplete number
  q = { ...q, fields: { ...q.fields, guests: "100-120" } };
  const r = advance(q, "100-120", { numberAmbiguous: true }, "");
  assert.doesNotMatch(r.reply, /looks incomplete/, "a guest count is never answered as a broken phone number");
  assert.notEqual(r.q.asked, "number");
  assert.equal(r.q.fields.guests, "100-120");
  // a real incomplete number is still caught
  const q3 = advance(newState(), "Wedding in March 2027 in Delhi", { occasion: "Wedding", date: "March 2027", location: "Delhi" }, "").q;
  assert.match(advance({ ...q3, fields: { ...q3.fields, guests: "200" } }, "98765 4321", { numberAmbiguous: true }, "").reply, /looks incomplete/);
  // the dates question: fixed words with her dates, the team is told, and the next detail is still asked
  assert.equal(availabilityAnswer("18 and 19 May 2027"), "Thank you for sharing your dates. Our team will check 18 and 19 May 2027 and confirm our availability.");
  const g = await leadGate({ channel: "Instagram", name: "", text: first, history: [{ from: "customer", text: first }], q: { stage: "new", fields: {}, notes: "" },
    decideFn: async () => ({ known: { occasion: "Wedding", date: "18 and 19 May 2027", location: "Bulandshahr" }, actions: [{ do: "answer_availability" }, { do: "ask_next", field: "guests" }] }) });
  assert.equal(g.kind, "proceed"); assert.equal(g.availability, true);
  assert.match(g.answer, /Our team will check 18 and 19 May 2027 and confirm our availability\./);
  assert.doesNotMatch(g.answer, /\byes\b|we are (free|available)/i, "never a yes or a no of our own");
  for (const f of ["ig-process-background.mjs", "wati-process-background.mjs"]) {
    const src = readFileSync(new URL(`../netlify/functions/${f}`, import.meta.url), "utf8");
    assert.match(src, /if \(g\.availability\) await softTeam\("date-availability"/, `${f}: the team is told and the chat stays open`);
  }
});

// L157 (Upasana, Instagram): greeted as "उप", the across-India line went out twice, and "Full wedding planning services" became planning and décor.
test("Upasana (L157): a Hindi name keeps its vowel signs, the across-India line goes once, and full planning is planning", async () => {
  const { greetName, firstName } = await import("../lib/leadfields.mjs");
  const { tidyName } = await import("../lib/operator.mjs");
  const { normalizeRequirement } = await import("../lib/qualify.mjs");
  const { leadGate } = await import("../lib/decide.mjs");
  const { readFileSync } = await import("node:fs");
  assert.equal(greetName("उपासना 🧿"), "उपासना");
  assert.equal(firstName("उपासना"), "उपासना");
  assert.equal(tidyName("उपासना शर्मा"), "उपासना");
  assert.equal(greetName("Priyanka Bajpai"), "Priyanka", "Latin names as before");
  // nowhere in the code is a letter-only filter missing the vowel signs
  for (const f of ["lib/leadfields.mjs", "lib/operator.mjs", "lib/catchup.mjs", "lib/missed.mjs", "lib/claude.mjs", "netlify/functions/ig-process-background.mjs"]) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /\[\^\\p\{L\}(?!\\p\{M\})/, `${f}: [^\\p{L}...] without \\p{M} drops Hindi vowel signs`);
  }
  assert.equal(normalizeRequirement("Full wedding planning services."), "Planning");
  assert.equal(normalizeRequirement("Full planning"), "Planning");
  assert.equal(normalizeRequirement("full service"), "Planning + Decoration");
  assert.equal(normalizeRequirement("Full planning and decor"), "Planning + Decoration");
  // Claude says it in its own words and the fixed line is added: only the fixed line goes
  const T = (text) => ({ from: "customer", text });
  const g = await leadGate({ channel: "Instagram", name: "उपासना", text: "do you also do weddings in Mumbai?", history: [T("do you also do weddings in Mumbai?")], q: { stage: "new", fields: {}, notes: "" },
    decideFn: async () => ({ known: { location: "Mumbai" }, actions: [{ do: "answer", words: "We plan weddings across India, so Mumbai is something we would love to hear more about." }, { do: "ask_next", field: "date" }] }) });
  assert.equal((g.answer.match(/across India/g) || []).length, 1, "the line goes once");
  assert.match(g.answer, /^We plan weddings across India, so a wedding in Mumbai works well for us\.$/);
});

// L158 (Swati, 25 Dec): "Stop these messages" — the 9:30 am "Instagram leads needing a follow-up today: 4009 / Urgent: 1331" message.
test("L158: the morning counts message is off unless switched on, and no alert falls back to it", async () => {
  const { readFileSync } = await import("node:fs");
  const prev = process.env.MORNING_DIGEST;
  delete process.env.MORNING_DIGEST;
  const { digestOn } = await import("../netlify/functions/morning-digest.mjs");
  assert.equal(digestOn(), false, "off by default");
  process.env.MORNING_DIGEST = "on"; assert.equal(digestOn(), true, "MORNING_DIGEST=on switches it back on");
  if (prev === undefined) delete process.env.MORNING_DIGEST; else process.env.MORNING_DIGEST = prev;
  const src = readFileSync(new URL("../netlify/functions/morning-digest.mjs", import.meta.url), "utf8");
  assert.match(src, /if \(!digestOn\(\)\) return/, "the job returns before sending anything");
  const nt = readFileSync(new URL("../lib/needsteam.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(nt, /rich \|\| process\.env\.TEAM_DIGEST_TEMPLATE/, "the urgent alert never falls back to the counts message");
  assert.doesNotMatch(nt, /lead_count:/);
});

// L159 (Swati, 25 Dec): instead of the long price and services text, one image in our branding plus one line with the link; links without a preview.
test("L159: the price and services block goes as the planning options image and one line, in order, with the full text if the image fails", async () => {
  const { priceImageFor, withPriceImage, quietLinks, PRICE_IMAGE_LINE } = await import("../lib/priceimage.mjs");
  const { inclusionsAnswer, priceAnswer } = await import("../lib/facts.mjs");
  const { readFileSync, statSync } = await import("node:fs");
  // the services answer alone: the whole message becomes the image and one line
  const inc = priceImageFor(inclusionsAnswer(""));
  assert.equal(inc.before, ""); assert.equal(inc.after, PRICE_IMAGE_LINE);
  // the fees inside a welcome and a next question: welcome first, then the image, then the line and the question; one flower in all
  const msg = `Hello Hinal,\n\nWelcome to Saffron Collective! \u{1F33C}\n\n${priceAnswer("")}\n\nCould you share your mobile number so our Founders can send you the right details?`;
  const sent = [];
  const rest = await withPriceImage(msg, { sendText: async (t) => sent.push(["text", t]), sendImage: async () => sent.push(["image"]), log: () => {} });
  sent.push(["text", rest]);
  assert.deepEqual(sent.map((s) => s[0]), ["text", "image", "text"]);
  assert.match(sent[0][1], /^Hello Hinal,\n\nWelcome to Saffron Collective!/);
  assert.match(sent[2][1], /^Here is a quick look at our planning options, with what each one includes\. The full details are here: saffroncollective\.in\/pricing\n\nCould you share your mobile number/);
  assert.doesNotMatch(sent[2][1], /lakh|\u{1F33C}/u, "no prices in the text, and no second flower");
  // the image fails: the full answer goes, so the lead is never left without it
  const failed = await withPriceImage(inclusionsAnswer(""), { sendText: async () => {}, sendImage: async () => { throw new Error("Wati 500"); }, log: () => {} });
  assert.match(failed, /Full Wedding Planning \(starts at/);
  // nothing to swap: the message goes as it is
  assert.equal(priceImageFor("Roughly how many guests are you expecting?"), null);
  assert.equal(priceImageFor("Décor & Styling is quoted based on your venue, scale and design, so it is custom for each event."), null);
  // the off switch
  process.env.PRICE_IMAGE = "off"; assert.equal(priceImageFor(inclusionsAnswer("")), null); delete process.env.PRICE_IMAGE;
  // our links without a preview card; other links untouched; LINK_PREVIEW=on brings previews back
  assert.equal(quietLinks("See https://saffroncollective.in/pricing or https://example.com"), "See saffroncollective.in/pricing or https://example.com");
  process.env.LINK_PREVIEW = "on"; assert.match(quietLinks("https://saffroncollective.in/pricing"), /^https:/); delete process.env.LINK_PREVIEW;
  // the image is served by the site, small enough for WhatsApp (5 MB) and Instagram
  const st = statSync(new URL("../public/media/saffron-planning-options.png", import.meta.url));
  assert.ok(st.size > 50_000 && st.size < 5_000_000);
  // both handlers run it at the very end of their send, and record the image as ours
  const ig = readFileSync(new URL("../netlify/functions/ig-process-background.mjs", import.meta.url), "utf8");
  const wa = readFileSync(new URL("../netlify/functions/wati-process-background.mjs", import.meta.url), "utf8");
  assert.match(ig, /msg = quietLinks\(await withPriceImage\(msg, \{ sendImage: async \(\) => \{ await sendInstagramPriceImage/);
  assert.match(wa, /msg = quietLinks\(await withPriceImage\(msg, \{ sendImage: async \(\) => \{ await sendWhatsAppPriceImage\(waId\); await noteAgentSend\(waId, PRICE_IMAGE_NOTE, "template"\)/);
  assert.match(wa, /import \{ sentByAgent, noteAgentSend \} from "\.\.\/\.\.\/lib\/contacts\.mjs"/);
});

// L160 (Himakshi, WhatsApp): her name opened almost every reply.
test("Himakshi (L160): a lead's name goes out once, then is left out of the sentence for 12 hours", async () => {
  const { nameOnce, dropName, NAME_GAP_MS } = await import("../lib/nameonce.mjs");
  const { readFileSync } = await import("node:fs");
  const N = "Himakshi", t0 = 1_798_200_000_000;
  // her four replies in a row, as they were written
  const replies = ["Of course, Himakshi, there is no rush at all. Take all the time you need.", "Thank you for letting us know, Himakshi.\n\nIt is really helpful to know you are in South West Delhi.", "Thank you Himakshi, that is very helpful.\n\nWe have noted Dwarka as your priority.", "Thank you Himakshi, that is good to know."];
  let last = 0; const out = [];
  replies.forEach((r, i) => { const n = nameOnce(r, N, last, t0 + i * 60_000); out.push(n.text); if (n.used) last = t0 + i * 60_000; });
  assert.equal(out.filter((t) => t.includes(N)).length, 1, "her name once in four replies");
  assert.equal(out[1], "Thank you for letting us know.\n\nIt is really helpful to know you are in South West Delhi.");
  assert.equal(out[2], "Thank you, that is very helpful.\n\nWe have noted Dwarka as your priority.");
  assert.equal(out[3], "Thank you, that is good to know.");
  // after 12 hours it may come back once
  assert.equal(nameOnce("Thank you Himakshi, that is good to know.", N, t0, t0 + NAME_GAP_MS + 1).used, true);
  // other words are never touched, nor a longer word that starts with the name
  assert.equal(dropName("Himakshi, we have noted your dates.", N), "We have noted your dates.");
  assert.equal(dropName("We noted Himakshiya.", N), "We noted Himakshiya.");
  assert.equal(nameOnce("Roughly how many guests are you expecting?", N, t0, t0 + 1).text, "Roughly how many guests are you expecting?");
  // Hindi names too (L157)
  assert.equal(dropName("धन्यवाद उपासना, noted.", "उपासना"), "धन्यवाद, noted.");
  for (const f of ["ig-process-background.mjs", "wati-process-background.mjs"]) {
    const src = readFileSync(new URL(`../netlify/functions/${f}`, import.meta.url), "utf8");
    assert.match(src, /const nm = nameOnce\(msg, who, /, `${f}: the name rule runs before every send`);
  }
});

test("Wati placeholder lines (L161): [1], [4] and [media] are not the lead writing; real files stay", async () => {
  const { systemLine } = await import("../lib/wati.mjs");
  for (const t of ["[1]", "[2]", "[4]", "[media]", " [3] "]) assert.equal(systemLine({ from: "customer", text: t }), true, t);
  for (const t of ["[image]", "[audio]", "[document]", "[sticker]", "Hi", "18 May"]) assert.equal(systemLine({ from: "customer", text: t }), false, t);
  assert.equal(systemLine({ from: "us", text: "[1]" }), false, "our own lines are matched by repairOwnMessages, never dropped here");
});

test("Names from handles (L162): no 'Next' for Next Gadget, Ankit for عنكيط, no stylised handles", async () => {
  const { greetName, nameForChat, nameFromHandle } = await import("../lib/leadfields.mjs");
  const g = (n, h) => greetName(nameForChat(n, h));
  assert.equal(g("Next Gadget", "_next.gadget_"), "");
  assert.equal(g("The Leo Luxury Club", "theleo.pune"), "");
  assert.equal(g("roohhiitt", "_devil.09__"), "");
  assert.equal(g("عنكيط", "ankit_gupta7700"), "Ankit");
  assert.equal(g("Meghna", "_meghna04"), "Meghna");
  assert.equal(g("Dr. Vanshika Goel", "x"), "Vanshika");
  assert.equal(greetName("उपासना"), "उपासना", "an Indian script is greeted as written");
  assert.equal(greetName("عنكيط"), "", "Arabic script is not used to greet");
  assert.equal(nameFromHandle("the__real__taniya_"), "Taniya");
  assert.equal(nameFromHandle("weddingdecor_hub"), "");
});

test("Anjali (L163): the venue line names the place, never the note saved beside it", async () => {
  const { venueElsewhere } = await import("../lib/decide.mjs");
  const s = venueElsewhere("Goa or Jim Corbett, now also asking about Pune");
  assert.match(s, /property in Goa or Jim Corbett, and negotiating/);
  assert.doesNotMatch(s, /now also|asking about/);
  assert.match(venueElsewhere("Rishikesh"), /property in Rishikesh, and/);
});

test("Instagram nudge (L164): one gentle nudge 3h after our question, inside the 24h window, never in a team chat", async () => {
  const { igNudgeSkip, igChatSays } = await import("../lib/ignudge.mjs");
  const now = Date.parse("2026-12-26T08:00:00Z"), H = 3600_000;
  const lead = { q: { stage: "asking", fields: {} }, lastIn: now - 5 * H, lastOut: now - 4 * H };
  assert.equal(igNudgeSkip(lead, now, 13), "");
  assert.equal(igNudgeSkip({ ...lead, lastOut: now - 2 * H, lastIn: now - 2.5 * H }, now, 13), "too soon");
  assert.equal(igNudgeSkip({ ...lead, lastIn: now - 23.5 * H }, now, 13), "window closing");
  assert.equal(igNudgeSkip({ ...lead, lastIn: now - H }, now, 13), "they wrote last");
  assert.equal(igNudgeSkip({ ...lead, igNudges: 1 }, now, 13), "already nudged");
  assert.equal(igNudgeSkip({ ...lead, humanSpoke: true }, now, 13), "not the agent's chat");
  assert.equal(igNudgeSkip({ ...lead, q: { stage: "done", fields: {} } }, now, 13), "no open question");
  assert.equal(igNudgeSkip({ ...lead, q: { stage: "call", callBooked: true, fields: {} } }, now, 13), "call booked");
  assert.equal(igNudgeSkip(lead, now, 21), "outside hours");
  assert.equal(igNudgeSkip({ ...lead, igNudgeSkipFor: lead.lastOut }, now, 13), "looked already");
  const own = [{ from: "customer", text: "Hi" }, { from: "us", text: "Lovely! When is the wedding?" }];
  assert.equal(igChatSays([{ from: "customer", text: "Hi" }, { from: "us", text: "Lovely! When is the wedding?" }], own).ok, true);
  assert.equal(igChatSays([...own, { from: "customer", text: "May 2027" }], own).why, "they wrote last");
  assert.equal(igChatSays([...own, { from: "us", text: "Hi, this is Swati from the team, calling you now" }], own).team, true);
});

test("Budget for booked calls (L165): asked once at booking, all-inclusive; 70L+ HOT, 40-70L WARM, under 40L COLD", async () => {
  const { budgetFromReply, heatFor, noteBudget, budgetCell } = await import("../lib/budget.mjs");
  const { consultTurn } = await import("../lib/consult.mjs");
  const slot = Date.UTC(2026, 11, 28, 11, 0);
  const deps = { offer: async () => [slot], book: async () => ({ ok: true, meetLink: "" }), now: () => slot - 86400000 };
  const r = await consultTurn({ stage: "email", chosen: slot, callPref: "phone", fields: { number: "+919899287314" }, tries: 0 }, "me@example.com", deps);
  assert.equal(r.kind, "call-booked");
  assert.doesNotMatch(r.reply, /budget/i, "L168: not inside the booking confirmation");
  for (const [t, n] of [["around 80 lakhs", 80], ["50-60L", 55], ["1.5 cr", 150], ["₹ 35,00,000", 35], ["1 to 1.5 crore", 125], ["40 lac", 40]]) assert.equal(budgetFromReply(t), n, t);
  assert.equal(budgetFromReply("not decided yet"), null);
  assert.deepEqual([heatFor(70), heatFor(69.9), heatFor(40), heatFor(39)], ["HOT", "WARM", "WARM", "COLD"]);
  const q = { callBooked: { start: slot }, budgetAsked: 1, fields: {} };
  const a = noteBudget(q, "We are thinking 1 crore all in");
  assert.equal(a.changed, true); assert.equal(budgetCell(a.q), "HOT (₹1 Cr)");
  assert.equal(budgetCell(noteBudget(q, "about 30L").q), "COLD (₹30L)");
  assert.equal(noteBudget(q, "Sure, see you then").changed, false, "a message that is not about money records nothing");
  assert.equal(noteBudget({ ...q, budgetAsked: 0 }, "80 lakh").changed, false, "only after we asked");
  assert.equal(noteBudget({ ...q, callBooked: null }, "80 lakh").changed, false, "only for booked calls");
});

test("Live Life (L166): money words go to Claude first in every stage Claude decides; 'Live Life' is not a name", async () => {
  const { moneyWordsFirst } = await import("../lib/decide.mjs");
  const { hardMoney } = await import("../lib/facts.mjs");
  const { greetName } = await import("../lib/leadfields.mjs");
  const text = "28th Feb 2028\n130 people\n4 nights accommodation for 10 family members paid\nN the rest guest will pay at a discounted rate\nSend me the package and the rate for the accommodation and the inclusion\nIndian wedding";
  assert.equal(hardMoney(text), true, "the words alone look like money");
  for (const stage of ["new", "asking", "confirm", "call", "slots", "done"]) assert.equal(moneyWordsFirst({ moneyish: true, firstTouch: false, stage }), false, stage);
  assert.equal(moneyWordsFirst({ moneyish: true, firstTouch: false, stage: undefined }), true, "a chat Claude does not decide keeps the word check");
  assert.equal(greetName("Live Life"), "");
  assert.equal(greetName("Meghna Lal"), "Meghna");
});

test("Live Life link card (L167): no web address on Instagram unless the lead asked for a link", async () => {
  const { igNoLinks, quietLinks } = await import("../lib/priceimage.mjs");
  const msg = "Here is a quick look at our planning options, with what each one includes. The full details are here: saffroncollective.in/pricing 🌼";
  const out = igNoLinks(msg, "Send me the package and the inclusion");
  assert.doesNotMatch(out, /saffroncollective\.in|https?:/);
  assert.match(out, /on our website, under Pricing \(link in our bio\)/);
  assert.doesNotMatch(igNoLinks("See https://saffroncollective.in/wedding-services", ""), /saffroncollective\.in/);
  assert.match(igNoLinks(msg, "can you send me the link?"), /saffroncollective\.in\/pricing/, "asked for a link: they get it");
  assert.match(quietLinks("https://saffroncollective.in/pricing"), /^saffroncollective\.in\/pricing$/, "WhatsApp keeps the link, without https");
});

test("Budget after the video (L168): its own last message, once; the calendar invite shows it and is coloured by it", async () => {
  const { askBudgetAfter, budgetLine, HEAT_COLOR, noteBudget } = await import("../lib/budget.mjs");
  const { withBudgetLine } = await import("../lib/calendar.mjs");
  const sent = [];
  const q = { callBooked: { start: 1, eventId: "e1" }, fields: {} };
  const asked = await askBudgetAfter({ q, sendLine: async (m) => sent.push(m) });
  assert.equal(sent.length, 1); assert.match(sent[0], /^One last thing, .*total budget .*everything included, from venue and catering to decoration and vendors\?$/);
  assert.ok(asked.budgetAsked);
  assert.equal(await askBudgetAfter({ q: asked, sendLine: async (m) => sent.push(m) }), null, "never a second time");
  assert.equal(await askBudgetAfter({ q: { fields: {} }, sendLine: async (m) => sent.push(m) }), null, "only for a booked call");
  assert.equal(sent.length, 1);
  const rb = noteBudget(asked, "Within 30 lakhs as an overall spend from both bride and groom side").q; // Ritabrata
  assert.equal(budgetLine(rb), "Budget (all-inclusive): ₹30L, COLD");
  assert.deepEqual([HEAT_COLOR.HOT, HEAT_COLOR.WARM, HEAT_COLOR.COLD], ["11", "6", "8"]);
  const desc = "Booked by\nRitabrata Ghosh\n\n+919022709388\n\nPrefers: Google Meet video call\nOccasion: Wedding\nLocation: Kolkata";
  void desc; void withBudgetLine;
});

test("Budget stays out of the invite (L169): only the event colour changes", async () => {
  const fs = await import("node:fs");
  const src = fs.readFileSync(new URL("../lib/calendar.mjs", import.meta.url), "utf8");
  const fn = src.slice(src.indexOf("export async function setEventBudget"), src.indexOf("export async function setEventDetails"));
  assert.match(fn, /requestBody: \{ colorId \}/);
  assert.doesNotMatch(fn, /description/, "the lead receives the invite: the budget never goes into its text");
});

test("Naman (L170): 'Monday at noon' is booked from his words; 'What time works for you?' gets times, not the team", async () => {
  const { parseRequest } = await import("../lib/calendar.mjs");
  const { consultTurn, fastTrack, slotText } = await import("../lib/consult.mjs");
  const now = Date.parse("2026-12-26T08:22:00Z");
  const mon12 = Date.parse("2026-12-28T06:30:00Z"); // Mon 28 Dec, 12:00 pm IST
  assert.equal(parseRequest("Please call me on Monday at noon", now).exactMs, mon12);
  const deps = { now: () => now, offer: async (req) => (req ? [Date.parse("2026-12-28T05:30:00Z"), mon12, Date.parse("2026-12-28T09:00:00Z")] : [Date.parse("2026-12-26T13:00:00Z"), Date.parse("2026-12-27T12:00:00Z"), mon12]), book: async () => ({ ok: true, meetLink: "", eventId: "e" }) };
  const q = { stage: "asking", greeted: true, fields: { occasion: "wedding", date: "2-3 May 2027", number: "+919953010125" } };
  const ft = await fastTrack(q, { name: "Naman", deps, want: "Monday at noon" });
  assert.match(ft.reply, /^Good news, Mon, 28 Dec, 12:00 pm .*is available\. Reply 1 to book it/);
  assert.equal(ft.q.slots[0], mon12, "the time he asked for is option 1");
  const offered = { stage: "slots", slots: [Date.parse("2026-12-26T13:00:00Z"), Date.parse("2026-12-27T12:00:00Z"), mon12], callPref: "phone", fields: q.fields, tries: 0 };
  const r = await consultTurn(offered, slotText(offered, "What time works for you ?", "Monday at noon"), deps);
  assert.equal(r.kind, "call-booked", "the time he asked for, free, is booked");
  const r2 = await consultTurn(offered, "What time works for you ?", deps);
  assert.notEqual(r2.kind, "escalate", "a question about the times is answered, never handed over on the '?' alone");
  assert.equal((await consultTurn(offered, "Do you also do mehendi decor?", deps)).kind, "escalate", "other questions still go to the team");
});

test("Gautam (L171): the quiet follow-up never goes to a past client, an old chat, or a chat ending in a picture", async () => {
  const { quietSkip, QUIET_PURPOSE } = await import("../lib/quietrules.mjs");
  const { isEligible } = await import("../netlify/functions/quiet-followup.mjs");
  const now = Date.parse("2026-12-28T05:31:00Z");
  const d = (s) => Date.parse(s);
  const gautam = [
    { from: "customer", text: "Calling", t: d("2026-12-10T15:32:00Z") },
    { from: "us", text: "Hi Gautam!\n\nWelcome to Saffron Collective. 🌼\n\nHow can we help you?", t: d("2026-12-10T15:32:00Z") },
    { from: "customer", text: "[image]", t: d("2026-12-10T15:35:00Z") },
    { from: "customer", text: "[image]", t: d("2026-12-10T15:36:00Z") },
    { from: "us", text: "[image]", t: d("2026-12-11T06:49:00Z") },
  ];
  assert.ok(isEligible({ humanSpoke: true, lastOut: d("2026-12-11T06:49:00Z"), lastIn: d("2026-12-10T15:36:00Z") }, now), "the old rule alone let him through");
  assert.match(quietSkip(gautam, now), /over 10 days old/);
  const recent = gautam.map((m) => ({ ...m, t: m.t + 16 * 86400000 }));
  assert.match(quietSkip(recent, now), /picture we cannot read/);
  assert.match(quietSkip([{ from: "customer", text: "Hi, need a quote", t: now - 3 * 86400000 }, { from: "us", text: "Here is our UPI for the advance", t: now - 2.5 * 86400000 }], now), /a client/);
  assert.equal(quietSkip([{ from: "customer", text: "Do you plan weddings in Jaipur?", t: now - 3 * 86400000 }, { from: "us", text: "Yes, we do! When is the wedding?", t: now - 2.5 * 86400000 }], now), "", "a new enquiry that went quiet is still followed up");
  assert.match(QUIET_PURPOSE, /Do NOT send to a past or current client/);
});

test("Dimppy (L172): 'a good time to connect' gets the call invite, not the team; one Instagram nudge per lead across both jobs", async () => {
  const { leadGate } = await import("../lib/decide.mjs");
  const fs = await import("node:fs");
  const d = { read: "Dimppy asks for help finding a good time to connect.", known: {}, call: "wanted", call_kind: "", actions: [{ do: "offer_call" }] };
  const g = await leadGate({ channel: "Instagram", name: "Dimppy", text: "Can you help me with a good time to connect", history: [{ from: "customer", text: "I am getting married." }, { from: "customer", text: "Can you help me with a good time to connect" }], q: { stage: "asking", lang: "en", fields: { occasion: "wedding" }, notes: "" }, decideFn: async () => d });
  assert.equal(g.kind, "proceed"); assert.equal(g.callAsk, true);
  for (const f of ["ig-process-background", "wati-process-background"]) {
    const src = fs.readFileSync(new URL(`../netlify/functions/${f}.mjs`, import.meta.url), "utf8");
    assert.match(src, /if \(g\.callAsk && calendarEnabled\(\)\) \{[\s\S]{0,400}fastTrack\(/, `${f}: L173: open times go out at once`);
  }
  const lf = fs.readFileSync(new URL("../netlify/functions/lead-followup.mjs", import.meta.url), "utf8");
  assert.match(lf, /st\.igNudges \|\| 0\) >= 1/, "the sheet job skips a lead already nudged");
  assert.match(lf, /saveIg\(mcId, \{ igNudges: 1/, "and marks its own nudge for ig-nudge to see");
  const { igNudgeSkip } = await import("../lib/ignudge.mjs");
  assert.equal(igNudgeSkip({ igNudges: 1, q: { stage: "asking" }, lastIn: 1, lastOut: 2 }, 10 ** 13, 12), "already nudged");
});

test("Swati on Dimppy (L173): Instagram books the Meet call without a number, then asks for the number", async () => {
  const { consultTurn } = await import("../lib/consult.mjs");
  const now = Date.parse("2026-12-28T07:00:00Z");
  const slot = Date.parse("2026-12-29T06:30:00Z");
  const booked = [];
  const deps = { channel: "instagram", now: () => now, offer: async () => [slot], book: async (a) => { booked.push(a); return { ok: true, meetLink: "https://meet.google.com/abc-defg-hij", eventId: "e" }; } };
  const r = await consultTurn({ stage: "slots", slots: [slot], callPref: "meet", fields: { occasion: "wedding" }, tries: 0 }, "1", deps);
  assert.equal(r.kind, "call-booked"); assert.equal(booked.length, 1, "booked at once, no number needed for a Meet call");
  assert.match(r.reply, /Google Meet link/); assert.match(r.reply, /Could you also share your mobile number/);
  assert.doesNotMatch(r.reply, /email address/, "one ask, not two");
  const wa = await consultTurn({ stage: "slots", slots: [slot], callPref: "phone", fields: { number: "+919999999999" }, tries: 0 }, "1", { ...deps, channel: undefined });
  assert.doesNotMatch(wa.reply, /mobile number/, "WhatsApp: the number is already there");
  const phone = await consultTurn({ stage: "slots", slots: [slot], callPref: "phone", fields: {}, tries: 0 }, "1", deps);
  assert.notEqual(phone.kind, "call-booked", "a phone call still needs the number first");
});

test("Georgia Weddings (L174): every call to Claude is told today's date; in December the new year is the next one", async () => {
  const { todayLine, withToday } = await import("../lib/today.mjs");
  const line = todayLine(Date.parse("2026-12-28T09:29:00Z"));
  assert.match(line, /^Today is Monday, 28 December 2026, 2:59 pm India time\. The new year coming up is 2027/);
  assert.match(withToday({ system: "You write for Saffron." }, Date.parse("2026-12-28T09:29:00Z")).system, /^Today is .*\n\nYou write for Saffron\.$/);
  assert.match(withToday({ system: [{ type: "text", text: "x" }] }).system[0].text, /^Today is /);
  let sent = null; const real = globalThis.fetch;
  globalThis.fetch = async (u, i) => { sent = JSON.parse(i.body); return { ok: true, json: async () => ({}) }; };
  try { delete globalThis.__saffronToday; await import(`../lib/today.mjs?again=${Date.now()}`); await globalThis.fetch("https://api.anthropic.com/v1/messages", { method: "POST", body: JSON.stringify({ system: "hi", messages: [] }) }); }
  finally { globalThis.fetch = real; }
  assert.match(sent.system, /^Today is /, "the date is added on the way out, for every Claude call");
  const fs = await import("node:fs");
  for (const f of ["claude", "brain", "decide", "operator", "playbook", "readgate"]) assert.match(fs.readFileSync(new URL(`../lib/${f}.mjs`, import.meta.url), "utf8"), /^import "\.\/today\.mjs";/, f);
});

test("Ayush (L175): an email instead of a number keeps the chat going; advice goes to the call; our email address stays whole", async () => {
  const { igNoLinks } = await import("../lib/priceimage.mjs");
  const { leadGate, decideSystem } = await import("../lib/decide.mjs");
  const out = igNoLinks("You are also welcome to write to us at info@saffroncollective.in whenever you like 🌼", "Pls share it on my mail id");
  assert.match(out, /info@saffroncollective\.in/, "never 'info@our website'");
  assert.doesNotMatch(out, /our website/);
  assert.match(igNoLinks("see saffroncollective.in/pricing", ""), /our website, under Pricing/, "links are still left out");
  const sys = decideSystem(null);
  assert.match(sys, /email given instead of the mobile number .* NOT a "no" to a call/);
  assert.match(sys, /Advice, ideas or inspiration they want from us .* Never hand_to_team for it, never promise to email it/); // L183 asks what exactly first
  const g = await leadGate({ channel: "Instagram", text: "Pls share it on my mail id\nayush.ayolls@gmail.com", history: [{ from: "customer", text: "Pls share it on my mail id\nayush.ayolls@gmail.com" }], q: { stage: "asking", lang: "en", fields: { occasion: "wedding", date: "end of 2027" }, notes: "" },
    decideFn: async () => ({ read: "They gave an email instead of a number.", known: { email: "ayush.ayolls@gmail.com" }, call: "not_raised", actions: [{ do: "ask_next", field: "location" }] }) });
  assert.equal(g.known.email, "ayush.ayolls@gmail.com");
  const fs = await import("node:fs");
  for (const f of ["ig-process-background", "wati-process-background"]) assert.match(fs.readFileSync(new URL(`../netlify/functions/${f}.mjs`, import.meta.url), "utf8"), /if \(g\.known\?\.email && !q\.email/, f);
});

test("Office location (L176): on WhatsApp our own number is never offered as somewhere else to go", async () => {
  const { onOurWhatsApp } = await import("../lib/facts.mjs");
  const sent = "Our office is in Gurugram, on Golf Course Extension Road.\n\nOur team can share the exact pin location if you call or message on +91 7814152904 🌼";
  const out = onOurWhatsApp(sent);
  assert.doesNotMatch(out, /7814152904/);
  assert.match(out, /if you call us on this same number/);
  assert.match(onOurWhatsApp("WhatsApp us on 7814152904"), /message us right here/);
  assert.match(onOurWhatsApp("Please message us at +91-7814152904."), /message us right here/);
  const fs = await import("node:fs");
  assert.match(fs.readFileSync(new URL("../netlify/functions/wati-process-background.mjs", import.meta.url), "utf8"), /msg = paragraphs\(flowerOnce\(oneEmoji\(onOurWhatsApp\(msg\)\)/, "every WhatsApp send passes through it");
  const { decideSystem } = await import("../lib/decide.mjs");
  assert.match(decideSystem(null), /On WhatsApp the lead is ALREADY writing to this number/);
});

test("Office address (L177): the agent knows our full address and map link and gives them when asked", async () => {
  const { OFFICE_ADDRESS, OFFICE_MAP } = await import("../lib/facts.mjs");
  const { decideSystem } = await import("../lib/decide.mjs");
  assert.equal(OFFICE_ADDRESS, "3rd Floor, Landmark Cyber Park, Sector 67, Gurugram, Haryana");
  assert.match(decideSystem(null), /Office: 3rd Floor, Landmark Cyber Park, Sector 67, Gurugram, Haryana\. Asked where we are: share_address/);
  const { render, addressAnswer } = await import("../lib/decide.mjs");
  const out = render({ known: {} }, { actions: [{ do: "share_address" }] }, { text: "Where is your office situated? Could you help me with a location?" });
  assert.equal(out.text.trim(), addressAnswer());
  assert.match(out.text, /^Our office is at 3rd Floor, Landmark Cyber Park, Sector 67, Gurugram, Haryana\.\n\nHere it is on the map: https:\/\/maps\.google\.com/);
  assert.match(decideSystem(null), /never only the road, never "call us for the location"/);
  assert.match(OFFICE_MAP, /^https:\/\/maps\.google\.com\/\?q=Landmark\+Cyber\+Park\+Sector\+67\+Gurugram$/);
});

test("Pradip Mishra (L178): 'Happy new year ma'am ji' gets the wish back, no welcome, no question; the team is told", async () => {
  const { leadGate, decideSystem, WISH_LINE } = await import("../lib/decide.mjs");
  const hist = [{ from: "customer", text: "Happy new year ma'am ji" }];
  const g = await leadGate({ channel: "WhatsApp", name: "mishrapradip672", text: hist[0].text, history: hist, q: { stage: "new", fields: {}, notes: "" },
    decideFn: async () => ({ read: "A New Year greeting only.", known: {}, call: "not_raised", actions: [{ do: "return_wish", words: "Thank you so much, and a very happy New Year to you too! 🌼" }] }) });
  assert.equal(g.kind, "send");
  assert.equal(g.text, "Thank you so much, and a very happy New Year to you too! 🌼");
  assert.doesNotMatch(g.text, /Welcome to Saffron|occasion|\?/);
  assert.equal(g.team, true); assert.equal(g.soft, true); assert.equal(g.reason, "personal-wish");
  const bare = await leadGate({ channel: "WhatsApp", name: "", text: "Happy Diwali sir", history: [{ from: "customer", text: "Happy Diwali sir" }], q: { stage: "new", fields: {}, notes: "" },
    decideFn: async () => ({ read: "A wish.", known: {}, call: "not_raised", actions: [{ do: "return_wish" }] }) });
  assert.equal(bare.text, WISH_LINE);
  assert.match(decideSystem(null), /ONLY a greeting or a festive wish .* Choose return_wish, even as their first message/);
});

test("Dhrumi (L179): no 'across India' for Florida; 'post diwali 2027' is kept; times offered in her own daytime", async () => {
  const { acrossIndia } = await import("../lib/decide.mjs");
  const { isVagueDate } = await import("../lib/qualify.mjs");
  const { inTheirDay } = await import("../lib/calendar.mjs");
  assert.equal(acrossIndia("Florida"), ""); assert.equal(acrossIndia("Dubai"), "");
  assert.match(acrossIndia("Kanpur and Lucknow"), /across India/);
  assert.equal(isVagueDate("It is post diwali 2027"), false);
  assert.equal(isVagueDate("next year"), true, "a bare 'next year' still asks for the month once");
  const ist = (d, h, m = 0) => Date.UTC(2027, 0, d, h - 5, m - 30); // IST clock time to UTC
  const offered = [ist(1, 12), ist(2, 15, 30), ist(3, 11, 30), ist(2, 20, 30), ist(3, 21)]; // the three she got, plus two IST evening times
  const mine = inTheirDay(offered, "America/Toronto");
  assert.deepEqual(mine, [ist(2, 20, 30), ist(3, 21)], "only times between 9 am and 9 pm in Toronto");
  assert.deepEqual(inTheirDay(offered, ""), offered, "a lead in India: unchanged");
  assert.deepEqual(inTheirDay([ist(1, 12)], "America/Toronto"), [ist(1, 12)], "no time in her day: the usual times, never none");
  const fs = await import("node:fs");
  assert.equal((fs.readFileSync(new URL("../lib/consult.mjs", import.meta.url), "utf8").match(/deps\.offer\(/g) || []).length, 1, "every lookup goes through offerIn, which passes the time zone");
});

test("Priyanka (L180): a reply to our times is never left unanswered; the Instagram nudge is claimed once per quiet spell", async () => {
  const { leadGate, decideSystem } = await import("../lib/decide.mjs");
  const g = await leadGate({ channel: "Instagram", name: "Priyanka", text: "1st works", history: [{ from: "us", text: "1. Thu, 31 Dec, 6:30 pm\n2. Fri, 1 Jan, 3:30 pm\n3. Sat, 2 Jan, 11:00 am" }, { from: "customer", text: "1st works" }],
    q: { stage: "slots", fields: { number: "+917738290509" }, slots: [1, 2, 3], notes: "" },
    decideFn: async () => ({ read: "'1st works' could be option 1 or 1 Jan.", known: {}, call: "wanted", actions: [{ do: "answer" }] }) });
  assert.equal(g.kind, "proceed", "the call step reads it instead of silence");
  assert.match(decideSystem(null), /"1st works" picks THAT number in our list \(book_time\), not a date/);
  const fs = await import("node:fs");
  const nudge = fs.readFileSync(new URL("../netlify/functions/ig-nudge.mjs", import.meta.url), "utf8");
  assert.match(nudge, /claimOnce\(`ig-nudge:\$\{sid\}:\$\{c\.lastOut \|\| 0\}`\)/);
  assert.match(nudge, /await getIg\(sid\)/, "the record is read fresh, not from the list");
  assert.match(fs.readFileSync(new URL("../netlify/functions/lead-followup.mjs", import.meta.url), "utf8"), /claimOnce\(`ig-nudge:\$\{mcId\}:\$\{st\?\.lastOut \|\| 0\}`\)/, "the sheet job claims the same");
});

test("Priyanka (L181): after a message the owner sent, no follow-up job chases the lead", async () => {
  const { ownerSpokeLast } = await import("../lib/ownerlast.mjs");
  const { igNudgeSkip } = await import("../lib/ignudge.mjs");
  const { nudgeKind } = await import("../lib/nudge.mjs");
  const { isEligible } = await import("../netlify/functions/quiet-followup.mjs");
  const H = 3600_000, now = Date.parse("2027-01-01T04:31:00Z");
  const base = { q: { stage: "slots", fields: {} }, lastIn: now - 20 * H, lastOut: now - 12 * H, ownerSentAt: now - 12 * H };
  assert.equal(ownerSpokeLast(base), true);
  assert.equal(igNudgeSkip(base, now, 10), "the owner wrote last");
  assert.equal(nudgeKind({ ...base, humanSpoke: true }, now, 12), null);
  assert.equal(isEligible({ ...base, humanSpoke: true, lastOut: now - 3 * 24 * H, ownerSentAt: now - 3 * 24 * H, lastIn: now - 4 * 24 * H }, now), false);
  assert.equal(ownerSpokeLast({ ...base, lastIn: now - H }), false, "once the lead writes again, the chat is open again");
  const fs = await import("node:fs");
  const mcp = fs.readFileSync(new URL("../netlify/functions/operator-mcp.mjs", import.meta.url), "utf8");
  assert.match(mcp, /saveContact\(f\.id, \{ ownerSentAt: Date\.now\(\) \}\)/); assert.match(mcp, /saveIg\(f\.id, \{ ownerSentAt: Date\.now\(\) \}\)/);
  assert.match(fs.readFileSync(new URL("../netlify/functions/lead-followup.mjs", import.meta.url), "utf8"), /ownerSpokeLast\(st\)/);
});

test("Mahender (L182): a silence the agent chose (😍 on our status) is never undone by the supervisor", async () => {
  const { needsReview } = await import("../lib/supervisor.mjs");
  const now = Date.parse("2027-01-01T10:05:00Z"), lastIn = Date.parse("2027-01-01T08:50:46Z");
  assert.equal(needsReview({ lastIn }, now), true, "the old rule picked him");
  assert.equal(needsReview({ lastIn, quietFor: lastIn + 11_000 }, now), false);
  assert.equal(needsReview({ lastIn: lastIn + 3600_000, quietFor: lastIn + 11_000 }, now + 3600_000), true, "a new message from him is looked at again");
  const fs = await import("node:fs");
  assert.equal((fs.readFileSync(new URL("../netlify/functions/wati-process-background.mjs", import.meta.url), "utf8").match(/quietFor: Date\.now\(\)/g) || []).length, 2, "both quiet paths record it");
});

test("Gurpreet (L183): 'share some inspiration' gets 'what exactly?' first, then the details; no call times before", async () => {
  const { leadGate, decideSystem, settle } = await import("../lib/decide.mjs");
  const { detailsText } = await import("../lib/consult.mjs");
  const hist = [{ from: "customer", text: "I am getting married." }, { from: "customer", text: "Can you share some inspiration?" }, { from: "customer", text: "Probably in the month of September" }];
  const q = { stage: "asking", fields: { occasion: "wedding" }, notes: "" };
  const g = await leadGate({ channel: "Instagram", name: "Gurpreet", text: "Can you share some inspiration?\nProbably in the month of September", history: hist, q,
    decideFn: async () => ({ read: "September wedding; asks for inspiration.", known: { occasion: "wedding", date: "September" }, call: "not_raised", actions: [{ do: "ask_interest", words: "September, lovely! 🌼 We would be happy to share inspiration. What kind are you looking for, décor, themes, venues, outfits, or something else?" }, { do: "ask_next", field: "location" }] }) });
  assert.equal(g.kind, "send");
  assert.match(g.text, /What kind are you looking for/);
  assert.doesNotMatch(g.text, /city|Reply with the number/, "one question: what exactly, nothing else");
  assert.notEqual(g.callAsk, true);
  const advice = await leadGate({ channel: "Instagram", name: "Gurpreet", text: "Can you share some inspiration?", history: hist, q,
    decideFn: async () => ({ read: "asks for inspiration.", known: { occasion: "wedding" }, call: "not_raised", actions: [{ do: "offer_call" }] }) });
  assert.notEqual(advice.callAsk, true, "advice alone never jumps to call times");
  const next = await leadGate({ channel: "Instagram", name: "Gurpreet", text: "Decor and themes", history: [...hist, { from: "us", text: "What kind are you looking for?" }, { from: "customer", text: "Decor and themes" }], q: { ...q, fields: { occasion: "wedding", date: "September" } },
    decideFn: async () => ({ read: "She wants décor and theme inspiration.", known: { occasion: "wedding", date: "September", interest: "décor and theme inspiration" }, call: "not_raised", actions: [{ do: "ask_next", field: "location" }] }) });
  assert.equal(next.known.interest, "décor and theme inspiration");
  assert.match(detailsText({ occasion: "Wedding", interest: "décor and theme inspiration" }), /Wants help with: décor and theme inspiration/);
  assert.match(decideSystem(null), /first we must know WHAT exactly.* ask_interest.* never offer the call before we know what they want/);
  void settle;
});

test("Gurpreet (L183): the owner can take back offered times and put the chat back to the questions", async () => {
  const { handleRpc } = await import("../lib/mcpops.mjs");
  let saved = null;
  const f = { channel: "Instagram", id: "207366238", name: "Gurpreet Kaur", c: { q: { stage: "slots", slots: [1, 2, 3], fields: { occasion: "wedding", date: "September" } } } };
  const deps = { find: async () => [f], backToQuestions: async (x) => { saved = { ...x.c.q, stage: "asking", slots: [] }; return { ok: true }; } };
  const r = await handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "back_to_questions", arguments: { who: "@iamuskan_29" } } }, deps);
  const out = JSON.stringify(r);
  assert.match(out, /back to the questions/);
  assert.equal(saved?.stage, "asking"); assert.deepEqual(saved?.slots, []);
  assert.equal(saved?.fields?.date, "September", "what we know is kept");
});

test("Call today (L184): no free slot today gets 'sorry, pick one above', never a handover or a call-back promise", async () => {
  const { consultTurn } = await import("../lib/consult.mjs");
  const now = Date.parse("2027-01-01T10:54:00Z");
  const slots = [Date.parse("2027-01-03T06:30:00Z"), Date.parse("2027-01-04T10:00:00Z"), Date.parse("2027-01-05T10:00:00Z")];
  const deps = { now: () => now, offer: async () => slots, book: async () => ({ ok: true }) };
  const r = await consultTurn({ stage: "slots", slots, callPref: "phone", fields: { number: "+919654007980" }, tries: 0 }, "Please call today\nThanks", deps);
  assert.notEqual(r.kind, "escalate"); assert.equal(r.escalate, undefined, "the team is not handed this");
  assert.match(r.reply, /^Sorry, we do not have a slot free today, but we would be more than happy to book your call at one of the times above\. Would you like to pick one of them\?/);
  assert.doesNotMatch(r.reply, /team will/);
  assert.equal(r.q.stage, "slots"); assert.deepEqual(r.q.slots, slots, "the times stay on offer");
  const booked = await consultTurn(r.q, "2", deps);
  assert.equal(booked.kind, "call-booked", "their pick is booked");
});

test("One flower per turn (L185): three back-to-back messages never each end in a flower", async () => {
  const { flowerOnce } = await import("../lib/understand.mjs");
  const now = Date.now();
  const prev = { lastIn: now - 60_000, lastOut: now - 30_000, lastOutText: "You're most welcome! Our team will get back to you soon. 🌼" };
  const next = "Sorry, we do not have a slot free today, but we would be more than happy to book your call at one of the times above. Would you like to pick one of them? 🌼";
  const out = flowerOnce(next, prev);
  assert.doesNotMatch(out, /\u{1F33C}/u);
  assert.match(out, /Would you like to pick one of them\?$/);
  // the lead wrote since our flowered message: this reply may carry one again
  assert.match(flowerOnce(next, { ...prev, lastIn: now }), /\u{1F33C}$/u);
  // our last message had no flower: keep it
  assert.match(flowerOnce(next, { ...prev, lastOutText: "These are the earliest times we have." }), /\u{1F33C}$/u);
  // a flower in the middle of paragraphs leaves clean text
  assert.equal(flowerOnce("Lovely! 🌼\n\nWhat is the date?", prev), "Lovely!\n\nWhat is the date?");
  // every send path uses it: WhatsApp, Instagram and the owner's send_message
  const fs = await import("node:fs");
  for (const f of ["netlify/functions/wati-process-background.mjs", "netlify/functions/ig-process-background.mjs", "netlify/functions/operator-mcp.mjs"])
    assert.match(fs.readFileSync(f, "utf8"), /flowerOnce\(/, f);
});

test("Karina (L186): our planning options image, back from Wati as [image], is ours, not a team member answering", async () => {
  const { markSenders } = await import("../lib/decide.mjs");
  const t = 1_800_000_000_000;
  const sentLog = [{ t, text: "Hello Karina, Welcome to Saffron Collective!", kind: "message" }, { t: t + 2000, text: "(our planning options image: the three options, their starting fees and what each includes)", kind: "template" }];
  const h = markSenders([
    { from: "customer", text: "Hi there! Happy New Year! I'm planning my wedding…", t: t - 5000 },
    { from: "us", text: "Hello Karina, Welcome to Saffron Collective!", t: t + 500 },
    { from: "us", text: "[image]", t: t + 3000 },
    { from: "us", text: "Sure, let me check with Swati and revert", t: t + 60 * 60_000 },
  ], sentLog);
  assert.equal(h[2].by, "agent", "the image is the agent's");
  assert.equal(h[3].by, "team", "a real message typed later is still the team's");
});

test("Karina (L187): a lead who tells us her situation hears back about those points before the fixed details", async () => {
  const { render } = await import("../lib/decide.mjs");
  const d = { known: {}, call: "not_raised", heard: "Making the most of a fixed budget without compromising on quality is exactly where our expertise lies, and planning from London with us is simple while you stay as hands-on as you like." };
  const out = render(d, { actions: [{ do: "answer_inclusions" }] }, { name: "Karina", first: true });
  const paras = out.text.split(/\n\n+/);
  assert.match(paras.slice(0, 2).join(" "), /Welcome to Saffron Collective/);
  assert.match(out.text, /fixed budget without compromising on quality/);
  assert.ok(out.text.indexOf("fixed budget") < out.text.indexOf("Full Wedding Planning"), "her points come before what we cover");
  // held to the same checks as any words: a price or a question in it is dropped
  assert.doesNotMatch(render({ ...d, heard: "We can do it for ₹5 lakh." }, { actions: [{ do: "answer_inclusions" }] }, { name: "Karina", first: true }).text, /₹5 lakh/);
  assert.doesNotMatch(render({ ...d, heard: "Shall we talk?" }, { actions: [{ do: "answer_inclusions" }] }, { name: "Karina", first: true }).text, /Shall we talk/);
  // never with a wish back, never alone
  assert.doesNotMatch(render(d, { actions: [{ do: "return_wish" }] }, { first: true }).text, /fixed budget/);
  assert.equal(render(d, { actions: [{ do: "stay_quiet" }] }, {}).send, false);
  const { decideSystem } = await import("../lib/decide.mjs");
  assert.match(decideSystem(null), /"heard"/);
});
