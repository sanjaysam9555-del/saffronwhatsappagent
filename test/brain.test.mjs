import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { brainMode, checkBrain, brainResult, brainTurn, brainPrompt, groundedField, goodQuestion, missingNow, primed, leadWords, MAX_ASKS, NUMBER_NOTE } from "../lib/brain.mjs";
import { newState } from "../lib/qualify.mjs";
import { welcomeText } from "../lib/leadfields.mjs";
import { HOLD_QUESTION, PACKAGE_CLARIFY } from "../lib/facts.mjs";

const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const them = (text) => ({ from: "customer", text });
const us = (text) => ({ from: "us", text });
const reading = (o = {}) => ({ route: "reply", read: "they answered", topic: "none", answer: "", fields: {}, corrects: false, number_declined: false, question: "", ...o });
const ig = (fields = {}, extra = {}) => ({ ...newState(fields, "Instagram", "instagram"), ...extra });
const turn = (parsed, args) => brainTurn({ channel: "instagram", name: "Anil Bhalla", callClaude: async () => parsed, ...args });

test("The brain (L128): off by default, switched on per channel", () => {
  assert.equal(brainMode("instagram", {}), "off");
  assert.equal(brainMode("instagram", { BRAIN_MODE: "on" }), "on");
  assert.equal(brainMode("instagram", { BRAIN_MODE: "shadow" }), "shadow");
  assert.equal(brainMode("whatsapp", { BRAIN_MODE: "on" }), "off", "WhatsApp is used only when BRAIN_CHANNELS names it");
  assert.equal(brainMode("whatsapp", { BRAIN_MODE: "on", BRAIN_CHANNELS: "instagram, whatsapp" }), "on");
  assert.equal(brainMode("instagram", { BRAIN_MODE: "banana" }), "off");
});

test("The brain (L128): a detail the lead never said is dropped, one they said is kept", () => {
  const said = "Someone in my family is getting married in Jaipur around 150 guests in February";
  assert.equal(groundedField("location", "Jaipur", said), "Jaipur");
  assert.equal(groundedField("guests", "150", said), "150");
  assert.match(groundedField("date", "February", said), /^February/, "the year is added the usual way (normalizeDate)");
  assert.equal(groundedField("occasion", "Wedding", said), "Wedding");
  assert.equal(groundedField("location", "Udaipur", said), "", "a city they did not name is never saved");
  assert.equal(groundedField("guests", "300", said), "");
  assert.equal(groundedField("occasion", "Engagement", said), "", "married is a wedding, not an engagement");
  assert.equal(groundedField("requirement", "Only Decoration", said), "", "they never said decoration");
  assert.equal(groundedField("requirement", "Only Decoration", said + ". We need only decor"), "Only Decoration");
  assert.equal(groundedField("location", "not sure", said), "");
});

test("The brain (L128): the lead's own words are the only source of a detail, and Claude's answer is checked", () => {
  const said = leadWords([them("hi"), us("Hello! Is this for a wedding?"), them("yes, in Goa")], "about 200 guests");
  assert.ok(/Goa/.test(said) && /200/.test(said) && !/Is this for a wedding/.test(said), "only THEIR lines");
  const b = checkBrain(reading({ answer: "A Goa wedding sounds lovely.", fields: { location: "Goa", guests: "200", date: "March" }, question: "Which date?" }), { said });
  assert.deepEqual(b.fields, { location: "Goa", guests: "200" }, "March was inferred, so it is dropped");
  assert.equal(b.answer, "A Goa wedding sounds lovely.");
  for (const bad of ["It will cost ₹5 lakh.", "Are you sure?", "We are available that day.", "Our team will call you at 5 pm.", "See https://x.com"]) {
    assert.equal(checkBrain(reading({ answer: bad }), { said }).answer, "", `a lead-in that breaks a rule is left out: ${bad}`);
  }
});

test("The brain (L128): prices and inclusions are our published words, never Claude's", () => {
  const b = checkBrain(reading({ topic: "price", answer: "Our fee is 10 lakh for everything." }), { said: "what are your prices" });
  assert.equal(b.answer, "", "Claude's own figure is discarded");
  const r = brainResult(ig(), b, { name: "A", text: "what are your prices", facts: "Our fee is a flat fee, never a percentage of your budget.\n\n• Full Wedding Planning: starts at ₹3.5 lakh" });
  assert.ok(/₹3\.5 lakh/.test(r.reply) && !/10 lakh/.test(r.reply));
  assert.ok(/\?$/.test(r.reply.trim()) && (r.reply.match(/\?/g) || []).length === 1, "then one next question");
});

test("The brain (L128): a question the facts cannot answer becomes the hand-over line, and the team is told", () => {
  for (const parsed of [reading({ topic: "service_question", answer: "HANDOVER", read: "asks if the 12 Dec is free" }), reading({ topic: "service_question", answer: "Yes we are free on 12 Dec." })]) {
    const b = checkBrain(parsed, { said: "is 12 dec free?", text: "is 12 dec free?" });
    assert.equal(b.answer, HOLD_QUESTION);
    assert.ok(b.handover, "the handler logs it for the team");
  }
});

test("The brain (L128): anything that is not an ordinary answer goes back to the old path", () => {
  for (const route of ["old_path", "call", "handover", undefined]) assert.equal(checkBrain(reading({ route }), { said: "x" }).route, "old_path");
  assert.equal(checkBrain(null, {}).route, "old_path");
});

test("The brain (L128): the answer comes first, then ONE question, in the Instagram order (the number after the first easy question)", () => {
  const s = ig();
  const b = checkBrain(reading({ answer: "We plan weddings across India, including Jaipur.", fields: { occasion: "Wedding", location: "Jaipur" }, question: "Which date are you thinking of?" }), { said: "wedding in Jaipur, do you work there?" });
  const r = brainResult(s, b, { name: "Anil Bhalla", text: "wedding in Jaipur, do you work there?" });
  assert.ok(r.reply.startsWith(welcomeText("Anil Bhalla")), "the usual welcome on a first message");
  const parts = r.reply.slice(welcomeText("Anil Bhalla").length).trim().split("\n\n");
  assert.equal(parts[0], "We plan weddings across India, including Jaipur.", "what they asked is answered first");
  assert.equal(parts.at(-1), "Which date are you thinking of?");
  assert.equal((r.reply.match(/\?/g) || []).length, 1);
  assert.equal(r.q.asked, "date");
  assert.equal(r.q.fields.location, "Jaipur");
  assert.equal(r.q.numAfter, "date", "Instagram: the number is asked after the first easy question (L58)");
  assert.equal(r.q.stage, "asking");
  // next turn: the date is given, the number comes next, with the country-code note
  const b2 = checkBrain(reading({ fields: { date: "February 2027" }, question: "May I have your mobile number so our Founders can share the details?" }), { said: "wedding in Jaipur February 2027" });
  const r2 = brainResult(r.q, b2, { name: "Anil Bhalla", text: "February 2027" });
  assert.equal(r2.q.asked, "number");
  assert.ok(r2.reply.includes(NUMBER_NOTE));
  assert.ok(!/Welcome to Saffron/.test(r2.reply), "welcomed once");
});

test("The brain (L128): no filler 'Noted, thank you!' and no second question when nothing needs an answer", () => {
  const b = checkBrain(reading({ fields: { guests: "150" }, question: "Roughly how many guests are you expecting?" }), { said: "150" });
  const r = brainResult(ig({ occasion: "Wedding" }, { stage: "asking", asked: "guests", greeted: true }), b, { name: "A", text: "150" });
  assert.ok(!/Noted, thank you/i.test(r.reply));
  assert.ok(r.q.fields.guests === "150" && r.q.asked !== "guests", "the answered detail is never asked again");
  assert.equal((r.reply.match(/\?/g) || []).length, 1);
});

test("The brain (L128): a bad question from Claude is replaced by the fixed one for that detail", () => {
  assert.equal(goodQuestion("Which city?", "location"), true);
  assert.equal(goodQuestion("Which city? And which date?", "location"), false, "one question only");
  assert.equal(goodQuestion("How much is your budget?", "location"), false);
  assert.equal(goodQuestion("Is it 150 people?", "guests"), false, "no figures in a question");
  const s = ig({ occasion: "Wedding", number: "+919999999999" }, { stage: "asking", asked: "date", greeted: true, numAfter: "occasion" });
  const r = brainResult(s, checkBrain(reading({ question: "Tell me a joke about weddings." }), { said: "ok" }), { name: "A", text: "ok" });
  assert.match(r.reply, /What date are you planning your event for/, "the fixed wording is the fallback");
});

test("The brain (L128): a held detail changes only when the lead is correcting it", () => {
  const s = ig({ occasion: "Wedding", location: "Delhi" }, { stage: "asking", asked: "date", greeted: true, numAfter: "occasion" });
  const said = "we are in Delhi. Actually Jaipur";
  const keep = brainResult(s, checkBrain(reading({ fields: { location: "Jaipur" }, corrects: false }), { said }), { name: "A", text: "Actually Jaipur" });
  assert.equal(keep.q.fields.location, "Delhi");
  const fix = brainResult(s, checkBrain(reading({ fields: { location: "Jaipur" }, corrects: true }), { said }), { name: "A", text: "Actually Jaipur" });
  assert.equal(fix.q.fields.location, "Jaipur");
});

test("The brain (L128): ask once, never insist: a detail asked twice and sidestepped is let go", () => {
  let s = ig({ occasion: "Wedding", number: "+919999999999", date: "Feb 2027", location: "Goa", guests: "100" }, { stage: "asking", asked: "requirement", greeted: true, numAfter: "occasion" });
  let r;
  for (let i = 0; i < MAX_ASKS; i++) { r = brainResult(s, checkBrain(reading({ question: "Would you like full planning, decoration only, or both?" }), { said: "hmm" }), { name: "A", text: "hmm" }); s = r.q; assert.equal(r.kind, "ask"); }
  r = brainResult(s, checkBrain(reading({ question: "Would you like full planning, decoration only, or both?" }), { said: "hmm" }), { name: "A", text: "hmm" });
  assert.equal(r.kind, "summary", "after two asks the details we have are summarised");
  assert.ok(r.q.brainSkip.requirement);
});

test("The brain (L128): complete details give the summary, with the answer to their question kept in front of it", () => {
  const s = ig({ occasion: "Wedding", number: "+919999999999", date: "Feb 2027", location: "Goa" }, { stage: "asking", asked: "guests", greeted: true, numAfter: "occasion" });
  const b = checkBrain(reading({ answer: "Goa is a lovely choice.", fields: { guests: "120" }, question: "" }), { said: "about 120 people" });
  const r = brainResult(s, { ...b, fields: { ...b.fields, requirement: "Planning" } }, { name: "Anil", text: "about 120 people" });
  assert.equal(r.kind, "summary");
  assert.equal(r.q.stage, "confirm");
  assert.match(r.reply, /^Goa is a lovely choice\./);
  assert.match(r.reply, /Please confirm if this is correct/);
});

test("The brain (L128): the package question is the question; no second one is added", () => {
  const b = checkBrain(reading({ topic: "package" }), { said: "send package details" });
  const r = brainResult(ig({}, { stage: "asking", asked: "occasion", greeted: true }), b, { name: "A", text: "send package details", facts: PACKAGE_CLARIFY });
  assert.equal((r.reply.match(/\?/g) || []).length, 1);
  assert.equal(r.q.asked, "requirement");
  assert.ok(r.q.serviceAsked);
});

test("The brain (L128): a number the handler parsed is saved; a refusal is saved as not shared; an incomplete number goes to the old path", async () => {
  const s = ig({ occasion: "Wedding" }, { stage: "asking", asked: "number", greeted: true, numAfter: "occasion" });
  const hist = [them("hi"), us("May I have your mobile number?"), them("9876543210")];
  const a = await turn(reading({}), { text: "9876543210", history: hist, q: s, ph: { status: "ok", number: "919876543210" } });
  assert.equal(a.q.fields.number, "+919876543210");
  const d = await turn(reading({ number_declined: true }), { text: "I don't want to share it here", history: hist, q: s, ph: { status: "none" } });
  assert.equal(d.q.fields.number, "not shared");
  let called = false;
  const n = await brainTurn({ channel: "instagram", text: "98765432", history: hist, q: s, ph: { status: "ambiguous" }, callClaude: async () => { called = true; return reading(); } });
  assert.equal(n, null);
  assert.equal(called, false, "no Claude call for a number the old path re-asks about");
});

test("The brain (L128): THE ONE RULE: no chat read, no call to Claude, nothing sent by the brain", async () => {
  let called = 0;
  const fake = async () => { called++; return reading(); };
  assert.equal(await brainTurn({ channel: "instagram", text: "hi", history: null, q: ig(), callClaude: fake }), null);
  assert.equal(await brainTurn({ channel: "instagram", text: "hi", history: undefined, q: ig(), callClaude: fake }), null);
  assert.equal(called, 0);
  assert.equal(await brainTurn({ channel: "instagram", text: "hi", history: [], q: ig(), callClaude: async () => { throw new Error("busy"); } }), null, "a Claude failure falls back to the old path, never throws");
  assert.equal(await brainTurn({ channel: "instagram", text: "hi", history: [], q: ig(), callClaude: async () => null }).then((r) => r?.route), "old_path");
});

test("The brain (L128): the prompt hands Claude the whole chat, what we hold, what is missing and the newest message once", () => {
  const p = brainPrompt({ name: "Anil Bhalla", history: [them("Someone in my family is getting married"), us("Hello! Is this for a wedding, a reception, or another occasion?"), them("Where your property situated")], text: "Where your property situated", s: ig({}, { stage: "asking", asked: "occasion" }), missing: missingNow(primed(ig())), firstTouch: false });
  assert.match(p, /THEM: Someone in my family is getting married/);
  assert.match(p, /US: Hello! Is this for a wedding/);
  assert.equal((p.match(/Where your property situated/g) || []).length, 1, "the newest message is shown once, not twice");
  assert.match(p, /Still missing, in the order to ask: occasion/);
  assert.match(p, /The last question we asked and are waiting on: Is this for a wedding/);
});

test("The brain (L128): replay of Anil (L126): he asked where our property is; the answer comes first and the occasion is asked ONCE, with no 'Noted, thank you!'", async () => {
  const hist = [them("Someone in my family is getting married"), us("Hello Anil,\n\nWelcome to Saffron Collective! \u{1F33C}\n\nIs this for a wedding, a reception, or another occasion?"), them("Where your property situated")];
  const q = ig({}, { stage: "asking", asked: "occasion", greeted: true });
  const r = await turn(reading({ topic: "service_question", answer: "We do not own a property or venue ourselves; we plan the wedding at the venue you choose, and as part of planning we help you find the right one.", fields: { occasion: "Wedding" }, question: "Which date are you planning your event for?" }), { text: "Where your property situated", history: hist, q, ph: { status: "none" } });
  assert.equal(r.route, "reply");
  assert.match(r.reply, /^That is a good question, and our Founders will answer it properly on the call/, "L135: who owns a venue is for the Founders; we never say we own none");
  assert.ok(r.handover, "and the team is told");
  assert.ok(!/Noted, thank you/i.test(r.reply));
  assert.equal(r.q.fields.occasion, "Wedding", "'getting married' is saved as the occasion once, so it is never asked again");
  assert.equal((r.reply.match(/\?/g) || []).length, 1);
});

test("The brain (L128): the Instagram handler uses it only behind BRAIN_MODE, and everything it routes away falls through to the old flow", () => {
  const h = src("netlify/functions/ig-process-background.mjs");
  assert.match(h, /import \{ brainMode, brainTurn \} from "\.\.\/\.\.\/lib\/brain\.mjs"/);
  assert.match(h, /brainMode\("instagram"\)/);
  assert.match(h, /bt\?\.route === "reply"/);
  assert.ok(h.indexOf("brainTurn({") < h.lastIndexOf("understandChat({ text, name: who"), "the brain runs before the old reading");
  assert.match(h, /left to the question flow/);
  const b = src("lib/brain.mjs");
  assert.match(b, /claudeSaw\(history\)/, "Claude was given the real chat (L35)");
});

test("The brain (L128): WhatsApp uses it too: no number question (we have it), the same checks, and the old flow behind it", () => {
  assert.equal(brainMode("whatsapp", { BRAIN_MODE: "on", BRAIN_CHANNELS: "instagram,whatsapp" }), "on");
  const wa = newState({}, "WhatsApp", "whatsapp");
  assert.deepEqual(missingNow(primed(wa)), ["occasion", "date", "location", "guests", "requirement"], "WhatsApp never asks for the number");
  const b = checkBrain(reading({ answer: "Udaipur is a beautiful choice.", fields: { occasion: "Wedding", location: "Udaipur", guests: "200", date: "Feb 2027", requirement: "Planning" }, question: "" }), { said: "wedding in Udaipur, 200 guests, Feb 2027, need full planning" });
  const r = brainResult(wa, b, { name: "Dev", text: "wedding in Udaipur, 200 guests, Feb 2027, need full planning" });
  assert.equal(r.kind, "summary", "everything given in one message goes straight to the summary");
  assert.ok(!/Mobile/.test(r.reply), "no mobile line on WhatsApp");
  assert.equal(r.q.stage, "confirm");
  const h = src("netlify/functions/wati-process-background.mjs");
  assert.match(h, /import \{ brainMode, brainTurn \} from "\.\.\/\.\.\/lib\/brain\.mjs"/);
  assert.match(h, /brainMode\("whatsapp"\)/);
  assert.ok(h.indexOf("brainTurn({") < h.indexOf("read = await understandChat({ text, name: who"), "the brain runs before the old reading");
  assert.match(h, /left to the question flow/);
});

test("Yashika (L130): 'Entire wedding package' answers the package question; it is never answered with the package question again", async () => {
  const { PACKAGE_CLARIFY } = await import("../lib/facts.mjs");
  const hist = [them("I am getting married."), them("Please share details"), us(`Hello Yashika,\n\nWelcome to Saffron Collective! \u{1F33C}\n\n${PACKAGE_CLARIFY}`), them("Entire wedding package")];
  const q = ig({ occasion: "Wedding" }, { stage: "asking", asked: "requirement", greeted: true, serviceAsked: true, numAfter: "date" });
  // even if Claude misreads her answer as another request for package details, the question we already asked is not sent again
  const r = await turn(reading({ topic: "package", fields: { requirement: "Entire wedding package" }, question: "What date are you planning your event for?" }), { name: "Yashika", text: "Entire wedding package", history: hist, q, ph: { status: "none" } });
  assert.equal(r.route, "reply");
  assert.ok(!r.reply.includes("Happy to share the right details"), "the package question is not repeated");
  assert.ok(!/Are you looking for a package/.test(r.reply));
  assert.ok(/\?$/.test(r.reply.trim()) && (r.reply.match(/\?/g) || []).length === 1, "she gets the next question instead");
  assert.match(r.q.fields.requirement, /Planning|Entire|wedding/i, "her answer is saved");
  assert.notEqual(r.q.asked, "requirement");
  // and the same published words are never sent twice, whatever the topic
  const { alreadySaid } = await import("../lib/brain.mjs");
  assert.equal(alreadySaid(hist, PACKAGE_CLARIFY), true);
  assert.equal(alreadySaid(hist, "Our fee is a flat fee, never a percentage of your budget."), false);
  const r2 = await turn(reading({ topic: "package" }), { name: "Yashika", text: "package details please", history: hist, q: ig({}, { stage: "asking", asked: "occasion", greeted: true }), ph: { status: "none" } });
  assert.ok(!r2.reply.includes("Happy to share the right details"), "even asked again, the same words are not repeated");
});

test("Shivani (L132): a lead who says they do not need us gets one warm line and NO question; the chat is finished", async () => {
  const { advance, closeResult, CLOSE_LINE, doneContext } = await import("../lib/qualify.mjs");
  const { normalizeRead, INTENTS, READ_SYSTEM } = await import("../lib/understand.mjs");
  const said = "Oh apologies, I thought this page is of some venue. We don't require wedding planners but thankyou for the information.";
  const hist = [them("Hi, do you have a venue?"), us(`Hello,\n\nWelcome to Saffron Collective! \u{1F33C}\n\nWe are a planning and decor team rather than a venue.`), them(said)];
  const q = ig({ occasion: "Wedding" }, { stage: "asking", asked: "requirement", greeted: true });
  // Claude reads it as closing; even if it still writes a question, none goes out
  const parsed = reading({ closing: true, answer: "No worries at all, thank you for letting us know.\n\nWe are a planning and decor team, so we are not a venue.", question: "Would you like help with full planning, decoration only, or both?" });
  assert.equal(checkBrain(parsed, { said: leadWords(hist, said), text: said }).closing, true);
  const r = await turn(parsed, { name: "Shivani", text: said, history: hist, q, ph: { status: "none" } });
  assert.equal(r.route, "reply");
  assert.equal(r.kind, "closed");
  assert.ok(!/\?/.test(r.reply), "no question after a decline");
  assert.ok(!/full planning|decoration only/i.test(r.reply), "the requirement question is not asked");
  assert.match(r.reply, /No worries at all/, "Claude's warm reply is kept");
  assert.match(r.reply, /not a venue/, "all of it, not shortened");
  assert.equal(r.q.stage, "done");
  assert.equal(r.q.closed, true);
  assert.equal(r.q.asked, null);
  // a first message that is already a decline gets no welcome and no question either
  const first = await turn(parsed, { name: "Shivani", text: said, history: [them(said)], q: ig({}), ph: { status: "none" }, firstTouch: true });
  assert.equal(first.kind, "closed");
  assert.ok(!/Welcome to Saffron|\?/.test(first.reply));
  // Claude's line broke a rule or was empty: the fixed warm close, still no question
  const bare = await turn(reading({ closing: true, answer: "" }), { name: "Shivani", text: said, history: hist, q, ph: { status: "none" } });
  assert.equal(bare.reply, CLOSE_LINE);
  // published facts are never attached to a decline
  const price = await turn(reading({ closing: true, topic: "price", answer: "Understood, thank you." }), { name: "Shivani", text: said, history: hist, q, ph: { status: "none" } });
  assert.ok(!/starting|lakh|flat fee/i.test(price.reply) && !/\?/.test(price.reply));
  // a plain thank-you or an answer is NOT a closing: the next question still goes out
  const thanks = await turn(reading({ answer: "Happy to help.", question: "Which city are you considering?" }), { name: "Shivani", text: "thanks, that helps", history: hist, q: ig({ occasion: "Wedding" }, { stage: "asking", asked: "location", greeted: true }), ph: { status: "none" } });
  assert.equal(thanks.kind, "ask");
  assert.match(thanks.reply, /\?/);
  // the old question flow: Claude's reading "not_interested" ends the chat with the same short close
  assert.ok(INTENTS.includes("not_interested") && /not_interested/.test(READ_SYSTEM));
  assert.equal(normalizeRead({ intent: "not_interested" }).intent, "not_interested");
  const old = advance(q, said, { readIntent: "not_interested" }, "Shivani");
  assert.equal(old.kind, "closed");
  assert.ok(!/\?/.test(old.reply));
  assert.equal(old.q.stage, "done");
  const still = advance(q, "full planning please", { readIntent: "answering", requirement: "Planning" }, "Shivani");
  assert.notEqual(still.kind, "closed", "an ordinary answer carries on");
  assert.equal(closeResult(q, { text: "Hamein zarurat nahi hai, shukriya" }).reply.includes("Koi baat nahi"), true, "Hindi leads get the Hindi close");
  // later messages are answered in context and told not to sell
  assert.match(doneContext(old.q), /do not need our services/);
  // the handlers and the follow-up job leave a closed chat alone
  assert.match(src("netlify/functions/ig-process-background.mjs"), /done: bt\.kind === "closed"/);
  assert.match(src("netlify/functions/ig-process-background.mjs"), /"call-text", "closed"\]/);
  assert.match(src("netlify/functions/lead-followup.mjs"), /st\.q\?\.closed/);
  assert.match(BRAIN_SYSTEM_TEXT(), /"closing": true only if/);
});
const BRAIN_SYSTEM_TEXT = () => src("lib/brain.mjs");

test("Venue enquiry (L133): 'I want your venue for 200 people on 2nd February' is welcomed and helped; we never volunteer that we own no venue", async () => {
  const { statesNoVenue, SERVICE_FACTS } = await import("../lib/facts.mjs");
  const said = "I want your venue for 200 peoples on 2nd february";
  const hist = [them("Hlo"), them(said)];
  const q = { ...newState({}, "WhatsApp", "whatsapp"), stage: "new" };
  // what went out: Claude volunteered the refusal (this reading used to pass every check)
  const bad = reading({ topic: "service_question", answer: "We don't own or run a venue ourselves, but we plan your event at the venue you choose and help you find the right one as part of planning.", fields: { guests: "200", date: "2nd february" }, question: "What is the occasion you're planning, a wedding, engagement, reception or something else?" });
  assert.equal(statesNoVenue(bad.answer), true);
  const r = await brainTurn({ channel: "whatsapp", name: "", text: said, history: hist, q, ph: { status: "none" }, callClaude: async () => bad });
  assert.equal(r.route, "reply");
  assert.ok(!/\b(don'?t|do not|does not)\b.{0,30}\bown\b/i.test(r.reply), "the refusal is never sent");
  assert.match(r.reply, /\?\s*$/, "the next question still goes out");
  // what Claude should write: a welcome, help with the venue, the kind of venue and the occasion in one question; guests and date are not asked again
  const good = reading({ topic: "none", answer: "We would love to help you find the right venue for 200 guests on 2nd February.", fields: { guests: "200", date: "2nd february" }, question: "What kind of venue are you looking for, and what is the occasion?" });
  const g = await brainTurn({ channel: "whatsapp", name: "", text: said, history: hist, q, ph: { status: "none" }, callClaude: async () => good });
  assert.match(g.reply, /find the right venue/);
  assert.match(g.reply, /What kind of venue are you looking for, and what is the occasion\?$/);
  assert.ok(!/guests\?|date\?/i.test(g.reply.split("\n\n").pop()), "what they already gave is not asked again");
  assert.equal(g.q.fields.guests, "200");
  assert.match(g.q.fields.date, /February/i);
  // a direct question about ownership goes to the Founders, never "we own none" (Anil, L126, replaced by L135)
  const anil = await brainTurn({ channel: "instagram", name: "Anil", text: "Where your property situated", history: [them("Where your property situated")], q: ig({}, { stage: "asking", asked: "occasion", greeted: true }), ph: { status: "none" }, callClaude: async () => reading({ topic: "service_question", answer: "We do not own a property or venue ourselves; we plan the wedding at the venue you choose, and as part of planning we help you find the right one.", question: "Is this for a wedding, a reception, or another occasion?" }) });
  assert.match(anil.reply, /^That is a good question, and our Founders will answer it properly on the call/, "L135: held for the Founders, never 'we own none'");
  // the facts and the prompt both say it
  assert.match(SERVICE_FACTS, /Never say that we do not have a venue or who owns one/);
  assert.match(src("lib/facts.mjs"), /VENUE ENQUIRIES.*what kind of venue they want, for how many guests and on what date/);
  assert.match(src("lib/claude.mjs"), /checkFlowAnswer\(out\) && !refuses\(out\)/, "the old flow's answer is held to the same rule");
});

test("Khushi (L134): a Roka 'at your cafe' enquiry is never told what we are not or do not have; she is asked for the date, city, kind of decor and references", async () => {
  const { refuses, NEVER_REFUSE } = await import("../lib/facts.mjs");
  const said = "Hi, I'm planning a Roka ceremony for around 25 people at your café. Could you please share the estimated cost for a gathering of 25 guests, including any food/beverage packages or minimum spend requirements? Also, please let me know if you have any special arrangements or packages available for small celebrations.";
  const hist = [them(said)];
  const bad = "We're a wedding and event planning firm rather than a café, so we don't have food packages or minimum spends of our own.";
  assert.equal(refuses(bad), true);
  assert.equal(refuses("We don't own or run a venue ourselves."), true);
  assert.equal(refuses("Congratulations on the Roka! We would love to help you plan and style it."), false);
  assert.equal(refuses("Our planning fee is a flat fee, never a percentage of your budget."), false);
  // what went out: Claude refused in its own words (this reading used to pass every check)
  const r = await turn(reading({ topic: "service_question", answer: bad, fields: { occasion: "Roka", guests: "25" }, question: "Which city is the celebration in?" }), { name: "Khushi", text: said, history: hist, q: ig({}), ph: { status: "none" }, firstTouch: true });
  assert.equal(r.route, "reply");
  assert.ok(!/rather than|don'?t have|do not have/i.test(r.reply), "no refusal and no correction");
  assert.match(r.reply, /Founders will answer it properly on the call/, "the cost question is held for the Founders instead");
  assert.ok(r.handover, "and the team is told");
  assert.match(r.reply, /What date are you planning/, "and the next detail is still asked");
  // the same refusal under another topic is simply left out
  const r2 = await turn(reading({ topic: "none", answer: bad, question: "Which date are you planning it for, and in which city?" }), { name: "Khushi", text: said, history: hist, q: ig({}), ph: { status: "none" }, firstTouch: true });
  assert.ok(!/rather than|don'?t have/i.test(r2.reply));
  // what Claude should write: warm, then the date and city in one question; later the kind of decor and references
  const good = await turn(reading({ answer: "Congratulations on the Roka! We would love to help you plan and style it.", fields: { occasion: "Roka", guests: "25" }, question: "What date are you planning it for, and in which city?" }), { name: "Khushi", text: said, history: hist, q: ig({}), ph: { status: "none" }, firstTouch: true });
  assert.match(good.reply, /love to help you plan and style it/);
  assert.match(good.reply, /What date are you planning it for, and in which city\?$/);
  const deco = await turn(reading({ answer: "Lovely.", question: "What kind of decor are you looking for, and do you have any references?" }), { name: "Khushi", text: "Feb 2027 in Delhi", history: [...hist, us("..."), them("Feb 2027 in Delhi")], q: ig({ occasion: "Roka", date: "Feb 2027", location: "Delhi", guests: "25" }, { stage: "asking", asked: "requirement", greeted: true, numAfter: "date", brainAsks: {} }), ph: { status: "none" } });
  assert.ok(/What kind of decor are you looking for, and do you have any references\?/.test(deco.reply) || /\?/.test(deco.reply));
  // Shivani (L132) stays as she liked it: a lead who is closing is answered graciously, even with "not a venue" in it
  const closing = await turn(reading({ closing: true, answer: "No worries at all. We are a planning and decor team rather than a venue." }), { name: "Shivani", text: "We don't require wedding planners, thank you", history: [them("We don't require wedding planners, thank you")], q: ig({}), ph: { status: "none" } });
  assert.match(closing.reply, /rather than a venue/);
  // the rule is in the brain prompt and the old flow's service answer
  assert.match(NEVER_REFUSE, /never say no to a potential client/);
  assert.match(src("lib/brain.mjs"), /\$\{NEVER_REFUSE\}/);
  assert.match(src("lib/claude.mjs"), /NEVER_REFUSE \+/);
});

const OFFER = { text: "This is a heritage property: a 250-year-old haveli with 52 rooms and 40 luxury tents.\n\nThe rental for two days, for up to 250 guests, goes up to ₹30 lakh inclusive of taxes, without catering. You are free to bring your own caterer.\n\nPlease share as many details as you can, and we will set up a call with our Founders.", when: "asks about a venue, a haveli or the venue we shared, or is looking in or around Jaipur" };

test("Venue offer (L135, L136): leads it applies to get the owner's published words, never the venue's name, and are asked for their details; nothing is in the code", async () => {
  // L136: the words come from the owner's setting, not from the code
  for (const f of ["lib/facts.mjs", "lib/brain.mjs", "lib/qualify.mjs", "lib/claude.mjs"]) assert.ok(!/52 rooms|haveli|₹30 lakh inclusive|250-year/i.test(src(f)), `${f} holds no venue details`);
  const venue = (o = {}) => reading({ topic: "offer", answer: "We do not own a venue ourselves, but this is the Silverstone haveli.", ...o });
  const said = "I want your venue for 200 peoples on 2nd february";
  const q = { ...newState({}, "WhatsApp", "whatsapp"), stage: "new" };
  const r = await brainTurn({ channel: "whatsapp", name: "", text: said, history: [them("Hlo"), them(said)], q, ph: { status: "none" }, offer: OFFER, callClaude: async () => venue({ fields: { guests: "200", date: "2nd february" }, question: "What is the occasion?" }) });
  assert.equal(r.route, "reply");
  assert.ok(r.reply.includes(OFFER.text), "the owner's published words go out as they are");
  assert.ok(!/Silverstone|we do not own/i.test(r.reply), "Claude's own words on an offer topic are never used: no name, no 'we do not own'");
  assert.match(r.reply, /\?\s*$|occasion|Occasion/, "then the next missing detail is asked");
  assert.equal(r.q.fields.guests, "200");
  for (const t of ["Where is your haveli", "I was looking at the venue you had shared"]) {
    const x = await turn(venue({ question: "Which city are you considering?" }), { name: "Lead", text: t, history: [them(t)], q: ig({}, { stage: "asking", asked: "location", greeted: true }), ph: { status: "none" }, offer: OFFER });
    assert.ok(x.reply.includes("52 rooms and 40 luxury tents"), t);
    assert.ok(!/we do not own|don'?t own/i.test(x.reply));
  }
  // the same words are never sent twice in a chat
  const again = await turn(venue({ question: "Which city are you considering?" }), { name: "Lead", text: "and is it available?", history: [them("venue?"), us(OFFER.text), them("and is it available?")], q: ig({ occasion: "Wedding" }, { stage: "asking", asked: "date", greeted: true }), ph: { status: "none" }, offer: OFFER });
  assert.ok(!again.reply.includes("52 rooms"));
  // who owns it is for the Founders; we never say we own none
  const own = await turn(reading({ topic: "service_question", answer: "We do not own the haveli, it belongs to a partner.", read: "asks who owns the venue" }), { name: "Lead", text: "Do you own the venue?", history: [them("Do you own the venue?")], q: ig({}, { stage: "asking", asked: "occasion", greeted: true }), ph: { status: "none" }, offer: OFFER });
  assert.match(own.reply, /Founders will answer it properly on the call/);
  assert.ok(own.handover);
});

test("Offer setting (L136): with no offer set nothing special is shared and Claude is not told of one; the owner's 'when' reaches Claude; set, show and clear work without a deploy", async () => {
  const { brainSystem, offerNote } = await import("../lib/brain.mjs");
  const { checkOffer, getOffer, setOffer, clearOffer, offerSummary } = await import("../lib/offer.mjs");
  // no offer: the prompt carries no offer text, and a stray "offer" topic adds nothing
  assert.equal(offerNote(null), "");
  assert.ok(!/we are advertising something right now/.test(brainSystem(null)));
  const said = "Do you have a venue in Jaipur?";
  const none = await turn(reading({ topic: "offer", answer: "Yes we do.", question: "What is the occasion?" }), { name: "Lead", text: said, history: [them(said)], q: ig({}, { stage: "asking", asked: "occasion", greeted: true }), ph: { status: "none" }, offer: null });
  assert.ok(!/Yes we do|52 rooms/.test(none.reply), "no offer set: Claude's own words are never used and nothing is shared");
  // an offer set: Claude is told who it applies to, never what to say
  const sys = brainSystem(OFFER);
  assert.ok(sys.includes(OFFER.when), "the owner's description of who it applies to reaches Claude");
  assert.ok(!sys.includes("52 rooms"), "the words themselves are added by the code, not by Claude");
  assert.match(sys, /Never name it, never describe it in your own words/);
  // the store: set, show, replace, clear (a fake store, no network)
  const mem = new Map();
  const store = { get: async (k) => mem.get(k) ?? null, setJSON: async (k, v) => void mem.set(k, v), delete: async (k) => void mem.delete(k) };
  assert.equal(await getOffer(store), null);
  assert.match(offerSummary(await getOffer(store)), /No offer is set/);
  const set = await setOffer({ text: OFFER.text, when: OFFER.when }, store, 1000);
  assert.equal(set.ok, true);
  assert.equal((await getOffer(store)).text, OFFER.text);
  assert.match(offerSummary(await getOffer(store)), /Applies to: asks about a venue/);
  await setOffer({ text: "A new advertisement: a beach resort in Goa, rooms and a lawn for up to 150 guests, shared in full on a call.", when: "asks about Goa or a beach venue" }, store, 2000);
  assert.match((await getOffer(store)).text, /beach resort in Goa/);
  assert.ok(!/haveli/.test((await getOffer(store)).text), "replaced, not added to");
  assert.deepEqual(await clearOffer(store), { ok: true, had: true });
  assert.equal(await getOffer(store), null);
  assert.deepEqual(await clearOffer(store), { ok: true, had: false });
  // checks: too short, no 'when', a link that is not ours
  assert.equal(checkOffer({ text: "short", when: "asks about venues" }).ok, false);
  assert.equal(checkOffer({ text: OFFER.text, when: "" }).ok, false);
  assert.equal(checkOffer({ text: OFFER.text + " See https://evil.test/x", when: OFFER.when }).ok, false);
  assert.equal(checkOffer({ text: OFFER.text + " See https://saffroncollective.in/venues", when: OFFER.when }).ok, true);
  // both handlers read the setting for every message, and nothing is cached in code
  assert.match(src("netlify/functions/ig-process-background.mjs"), /offer: await getOffer\(\)/);
  assert.match(src("netlify/functions/wati-process-background.mjs"), /offer: await getOffer\(\)/);
});

test("Janvi (L137): 'Please share the property details' after our venue reel is read by Claude, not met with the fixed welcome; the welcome is only the fallback", async () => {
  const said = "Heyy, \nPlease share the property details";
  const q = { ...newState({}, "Instagram", "instagram"), stage: "new" };
  // what Claude should write with the venue offer on: the owner's words, then the next detail; never the plain "How can we help you?"
  const r = await brainTurn({ channel: "instagram", name: "Janvi Marwah", text: said, history: [], q, ph: { status: "none" }, firstTouch: true, offer: OFFER, callClaude: async () => reading({ topic: "offer", answer: "", question: "What is the occasion you are planning?" }) });
  assert.equal(r.route, "reply");
  assert.ok(r.reply.includes(OFFER.text), "the property details she asked for go out");
  assert.ok(!/How can we help you\?/.test(r.reply));
  // both handlers: when the front desk says "open" and the brain is on, the brain reads first; the fixed welcome is held back and sent only if the brain does not answer
  for (const f of ["netlify/functions/ig-process-background.mjs", "netlify/functions/wati-process-background.mjs"]) {
    const t = src(f);
    assert.match(t, /let openHeld = false/, f);
    assert.match(t, /openHeld = true/, f);
    assert.ok(t.indexOf("if (openHeld)") > t.indexOf("brainTurn("), `${f}: the held welcome comes after the brain's turn`);
  }
});
