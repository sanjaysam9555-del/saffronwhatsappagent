import test from "node:test";
import assert from "node:assert/strict";

process.env.VENDOR_SIGNUP_URL = "https://example.test/vendor-signup";
process.env.ANTHROPIC_API_KEY = "test";
process.env.OWNER_NUMBER = "+91 98100 00001";
process.env.TEAM_ALERT_NUMBER = "919310400859";
const op = await import("../lib/operator.mjs");
const { superviseOnce, needsReview } = await import("../lib/supervisor.mjs");

// Make Claude "call" one tool.
const withTool = async (name, input, fn) => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ content: [{ type: "tool_use", name, input }] }) });
  try { return await fn(); } finally { globalThis.fetch = real; }
};

test("safeReply blocks money, promises, strange links, empty and long text", () => {
  assert.equal(op.safeReply("Decor starts at ₹5 lakhs").ok, false);
  assert.equal(op.safeReply("We guarantee the date").ok, false);
  assert.equal(op.safeReply("See https://evil.test/x").ok, false);
  assert.equal(op.safeReply("").ok, false);
  assert.equal(op.safeReply("a".repeat(800)).ok, false);
  assert.equal(op.safeReply("Happy to help! See https://saffroncollective.in/decor").ok, true);
  assert.equal(op.safeReply("Sign up: https://example.test/vendor-signup").ok, true);
});

test("isOwner matches the owner and team numbers in any format", () => {
  assert.ok(op.isOwner("919810000001"));
  assert.ok(op.isOwner("+91 93104 00859"));
  assert.ok(!op.isOwner("919999999999"));
  assert.ok(!op.isOwner(""));
  assert.ok(op.COMMAND_PREFIX.test("Agent, resend the link"));
  assert.ok(!op.COMMAND_PREFIX.test("Hello agent"));
});

test("routeMessage: vendor, reply, handover and failure", async () => {
  const v = await withTool("send_vendor_welcome", { name: "Tanmay 123", business: "Q Luxury Rentals" }, () => op.routeMessage({ channel: "WhatsApp", text: "We rent furniture" }));
  assert.deepEqual(v, { kind: "vendor", name: "Tanmay", business: "Q Luxury Rentals" });
  const r = await withTool("reply", { text: "Thank you! Could you tell me your city?" }, () => op.routeMessage({ channel: "WhatsApp", text: "hi" }));
  assert.equal(r.kind, "reply");
  const bad = await withTool("reply", { text: "Packages start at ₹10 lakhs" }, () => op.routeMessage({ channel: "WhatsApp", text: "price?" }));
  assert.equal(bad.kind, "handover");
  const h = await withTool("hand_to_team", { reason: "complaint", hold_text: "I am sorry about this. Our team will look into it today." }, () => op.routeMessage({ channel: "WhatsApp", text: "bad service" }));
  assert.equal(h.kind, "handover");
  assert.equal(h.reason, "complaint");
  const real = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 401 });
  try { assert.equal(await op.routeMessage({ channel: "WhatsApp", text: "hi" }), null); } finally { globalThis.fetch = real; }
});

const deps = (over = {}) => {
  const sent = [];
  return { sent, find: async () => [{ waId: "919800610063", name: "Tanmay" }], history: async () => [{ from: "customer", text: "hello" }], send: async (w, t) => { sent.push([w, t]); }, setFlags: async () => {}, windowClosed: async () => false, ...over };
};

test("ownerCommand sends the vendor link to the named contact", async () => {
  const d = deps();
  const out = await withTool("send_vendor_link", { to: "Tanmay" }, () => op.ownerCommand({ text: "agent, resend the vendor link to Tanmay", deps: d }));
  assert.equal(d.sent.length, 1);
  assert.match(d.sent[0][1], /^Hello Tanmay!/);
  assert.match(d.sent[0][1], /example\.test\/vendor-signup/);
  assert.match(out, /^Sent to Tanmay/);
});

test("ownerCommand: ambiguous, missing, closed window and unsafe text send nothing", async () => {
  let d = deps({ find: async () => [{ waId: "1", name: "A" }, { waId: "2", name: "B" }] });
  assert.match(await withTool("send_vendor_link", { to: "A" }, () => op.ownerCommand({ text: "agent x", deps: d })), /More than one match/);
  assert.equal(d.sent.length, 0);
  d = deps({ find: async () => [] });
  assert.match(await withTool("send_vendor_link", { to: "Z" }, () => op.ownerCommand({ text: "agent x", deps: d })), /could not find/);
  d = deps({ windowClosed: async () => true });
  assert.match(await withTool("send_vendor_link", { to: "Tanmay" }, () => op.ownerCommand({ text: "agent x", deps: d })), /24-hour/);
  assert.equal(d.sent.length, 0);
  d = deps();
  assert.match(await withTool("send_message", { to: "Tanmay", text: "We will give 20% discount" }, () => op.ownerCommand({ text: "agent x", deps: d })), /safety rule/);
  assert.equal(d.sent.length, 0);
});

test("supervisor picks only unanswered chats inside the window", () => {
  const now = Date.now();
  assert.ok(needsReview({ lastIn: now - 40 * 60_000 }, now));
  assert.ok(!needsReview({ lastIn: now - 5 * 60_000 }, now)); // too fresh
  assert.ok(!needsReview({ lastIn: now - 23 * 3600_000 }, now)); // window closing
  assert.ok(!needsReview({ lastIn: now - 40 * 60_000, lastOut: now - 30 * 60_000 }, now)); // answered
  assert.ok(!needsReview({ lastIn: now - 40 * 60_000, dnc: true }, now));
  assert.ok(!needsReview({ lastIn: now - 40 * 60_000, supervisedAt: now - 40 * 60_000 }, now)); // already reviewed
});

const sdeps = (c, over = {}) => {
  const log = { sent: [], team: [], saved: [] };
  return { log, contacts: async () => [["919800610063", c]], history: async () => [{ from: "customer", text: "I'm Tanmay from Q Luxury Rentals" }], send: async (w, t) => log.sent.push(t), save: async (w, p) => log.saved.push(p), logTeam: async (o) => log.team.push(o.reason), count: async () => {}, allowed: () => true, ...over };
};

test("supervisor sends a vendor link, flags unclear chats, and never answers handed-over chats", async () => {
  const c = { lastIn: Date.now() - 40 * 60_000, name: "Tanmay" };
  let d = sdeps(c);
  let res = await withTool("send_vendor_welcome", { name: "Tanmay", business: "QLR" }, () => superviseOnce(d));
  assert.equal(res.sent, 1);
  assert.match(d.log.sent[0], /vendor-signup/);
  assert.deepEqual(d.log.team, ["supervisor-sent"]);
  d = sdeps(c);
  res = await withTool("flag_for_team", { why: "wants a refund" }, () => superviseOnce(d));
  assert.equal(res.flagged, 1);
  assert.equal(d.log.sent.length, 0);
  d = sdeps({ ...c, esc: true });
  res = await withTool("reply", { text: "Thank you, noted!" }, () => superviseOnce(d));
  assert.equal(d.log.sent.length, 0); // the team has this chat
  assert.equal(res.flagged, 1);
  d = sdeps(c, { history: async () => [{ from: "customer", text: "a" }, { from: "us", text: "b" }] });
  res = await superviseOnce(d);
  assert.equal(res.looked, 0); // someone already answered
});

test("Instagram history: finds the chat by username, labels sides, drops the message being answered, never throws", async () => {
  const { getInstagramHistory, withoutCurrent } = await import("../lib/igapi.mjs");
  process.env.INSTAGRAM_ACCESS_TOKEN = "t";
  const real = globalThis.fetch;
  const msgs = { m3: { id: "m3", message: "Jaipur", from: { id: "555" } }, m2: { id: "m2", message: "Lovely! Which city?", from: { id: "999" } }, m1: { id: "m1", message: "Hi, need decor", from: { id: "555" } } };
  globalThis.fetch = async (url) => {
    const u = String(url);
    const json = (b) => ({ ok: true, json: async () => b });
    if (u.includes("/me/conversations")) return json({ data: [{ id: "c0", participants: { data: [{ id: "999", username: "us" }, { id: "111", username: "someone" }] } }, { id: "c1", participants: { data: [{ id: "999", username: "us" }, { id: "555", username: "Riya_Shah" }] } }] });
    if (u.includes("/c1")) return json({ messages: { data: [{ id: "m3" }, { id: "m2" }, { id: "m1" }] } });
    return json(msgs[u.match(/\/(m\d)\?/)?.[1]]);
  };
  try {
    const h = await getInstagramHistory({ username: "@riya_shah" });
    assert.deepEqual(h.map((m) => m.from), ["customer", "us", "customer"]);
    assert.equal(h[0].text, "Hi, need decor");
    assert.deepEqual(withoutCurrent(h, "Jaipur").map((m) => m.text), ["Hi, need decor", "Lovely! Which city?"]);
    assert.equal(await getInstagramHistory({ username: "nobody" }), null);
    globalThis.fetch = async () => ({ ok: false, status: 400, json: async () => ({ error: { code: 100, message: "bad" } }) });
    assert.equal(await getInstagramHistory({ username: "riya_shah" }), null);
    globalThis.fetch = async () => { throw new Error("down"); };
    assert.equal(await getInstagramHistory({ username: "riya_shah" }), null);
    assert.equal(await getInstagramHistory({}), null);
  } finally { globalThis.fetch = real; delete process.env.INSTAGRAM_ACCESS_TOKEN; }
});

test("callTools lets Claude choose the tool (this model rejects a forced choice)", async () => {
  const real = globalThis.fetch;
  let seen = "";
  globalThis.fetch = async (url, init) => { seen = JSON.parse(init.body).tool_choice.type; return { ok: true, status: 200, json: async () => ({ content: [{ type: "tool_use", name: "stay_quiet", input: { why: "x" } }] }) }; };
  try {
    const r = await op.routeMessage({ channel: "WhatsApp", text: "ok" });
    assert.equal(r.kind, "quiet");
    assert.equal(seen, "auto");
  } finally { globalThis.fetch = real; }
});

test("Instagram: a message ManyChat could not read is recovered from Meta only when fresh, from the lead and the newest", async () => {
  const { getLatestCustomerText } = await import("../lib/igapi.mjs");
  process.env.INSTAGRAM_ACCESS_TOKEN = "t";
  const real = globalThis.fetch;
  const setup = (msg) => { globalThis.fetch = async (url) => {
    const u = String(url), json = (b) => ({ ok: true, json: async () => b });
    if (u.includes("/me/conversations")) return json({ data: [{ id: "c1", participants: { data: [{ id: "999", username: "us" }, { id: "555", username: "riya_shah" }] } }] });
    if (u.includes("/c1")) return json({ messages: { data: [{ id: "m9" }, { id: "m8" }] } });
    if (u.includes("/m9")) return json(msg);
    return json({ id: "m8", message: "Hello", from: { id: "999" }, created_time: iso(Date.now() - 120_000) }); // our earlier message
  }; };
  const iso = (ms) => new Date(ms).toISOString().replace("Z", "+0000"); // Meta's time format
  try {
    setup({ id: "m9", message: "9555879555", from: { id: "555" }, created_time: iso(Date.now() - 20_000) });
    assert.equal(await getLatestCustomerText({ username: "riya_shah", tries: 1 }), "9555879555");
    setup({ id: "m9", message: "9555879555", from: { id: "555" }, created_time: iso(Date.now() - 20 * 60_000) });
    assert.equal(await getLatestCustomerText({ username: "riya_shah", tries: 1 }), ""); // too old
    setup({ id: "m9", message: "Thanks!", from: { id: "999" }, created_time: iso(Date.now() - 5_000) });
    assert.equal(await getLatestCustomerText({ username: "riya_shah", tries: 1 }), ""); // our own message
    setup({ id: "m9", from: { id: "555" }, created_time: iso(Date.now() - 5_000) });
    assert.equal(await getLatestCustomerText({ username: "riya_shah", tries: 1 }), ""); // a photo: no text, never reuse an older one
    assert.equal(await getLatestCustomerText({}), "");
  } finally { globalThis.fetch = real; delete process.env.INSTAGRAM_ACCESS_TOKEN; }
});

test("a number that arrives as an unreadable phone card is accepted and the chat moves on", async () => {
  const { newState, advance, numberInChat } = await import("../lib/qualify.mjs");
  let q = newState({}, "Instagram", "instagram");
  q = advance(q, "Hi I need wedding planning", {}, "Riya").q; // first turn: one easy question
  q = advance(q, "wedding", { occasion: "Wedding" }, "Riya").q; // then the number (L58)
  assert.equal(q.asked, "number");
  const r = numberInChat(q, "Riya");
  assert.equal(r.q.fields.number, "Shared in this chat");
  assert.equal(r.q.numCard, true);
  assert.match(r.reply, /noted your number/);
  assert.ok(!/mobile number/.test(r.reply)); // does not ask for it again
  assert.notEqual(r.q.asked, "number");
});

test("a number that arrived as a phone card is found in the real chat", async () => {
  const { findNumberInChat } = await import("../lib/igapi.mjs");
  process.env.INSTAGRAM_ACCESS_TOKEN = "t";
  const real = globalThis.fetch;
  const msgs = { m3: { id: "m3", message: "9555879555", from: { id: "555" } }, m2: { id: "m2", message: "May I have your mobile number?", from: { id: "999" } }, m1: { id: "m1", message: "Hi, need decor", from: { id: "555" } } };
  globalThis.fetch = async (url) => {
    const u = String(url), json = (b) => ({ ok: true, json: async () => b });
    if (u.includes("/me/conversations")) return json({ data: [{ id: "c1", participants: { data: [{ id: "999", username: "us" }, { id: "555", username: "riya_shah" }] } }] });
    if (u.includes("/c1")) return json({ messages: { data: [{ id: "m3" }, { id: "m2" }, { id: "m1" }] } });
    return json(msgs[u.match(/\/(m\d)\?/)?.[1]]);
  };
  try {
    assert.equal(await findNumberInChat({ username: "riya_shah" }), "+919555879555");
    assert.equal(await findNumberInChat({ username: "nobody" }), null); // chat not found: unknown, not "no number"
    globalThis.fetch = async () => ({ ok: false, status: 400, json: async () => ({}) });
    assert.equal(await findNumberInChat({ username: "riya_shah" }), null); // could not read: unknown
    msgs.m3.message = "no number here"; // the chat is readable and holds no number
    globalThis.fetch = async (url) => {
      const u = String(url), json = (b) => ({ ok: true, json: async () => b });
      if (u.includes("/me/conversations")) return json({ data: [{ id: "c1", participants: { data: [{ id: "999", username: "us" }, { id: "555", username: "riya_shah" }] } }] });
      if (u.includes("/c1")) return json({ messages: { data: [{ id: "m3" }, { id: "m2" }, { id: "m1" }] } });
      return json(msgs[u.match(/\/(m\d)\?/)?.[1]]);
    };
    assert.equal(await findNumberInChat({ username: "riya_shah" }), ""); // read, nothing found
  } finally { globalThis.fetch = real; delete process.env.INSTAGRAM_ACCESS_TOKEN; }
});

test("a number marked Pending from a card gets the one gentle ask in the summary", async () => {
  const { newState, advance } = await import("../lib/qualify.mjs");
  let q = newState({}, "Instagram", "instagram");
  q = advance(q, "Hi I need decor", {}, "Riya").q;
  q = { ...q, numCard: true, fields: { ...q.fields, number: "Pending" } };
  let last;
  for (const [k, v] of [["requirement", "Decor"], ["date", "March 2027"], ["venue", "Jaipur"], ["guests", "300"]]) {
    last = advance(q, v, { [k]: v }, "Riya"); q = last.q;
  }
  for (let i = 0; i < 6 && last.kind !== "summary"; i++) { last = advance(q, "ok", {}, "Riya"); q = last.q; }
  assert.equal(last.kind, "summary");
  assert.match(last.reply, /share your mobile number here/);
});

test("when we cannot tell what they want, the fixed welcome asks how we can help", async () => {
  const { greetingText, refOpen } = await import("../lib/media.mjs");
  const act = await withTool("ask_how_to_help", {}, () => op.routeMessage({ channel: "Instagram", profileName: "Kritika Suri", text: "Hey how can I connect", history: [], state: {} }));
  assert.deepEqual(act, { kind: "open" });
  assert.equal(greetingText("Kritika"), "Hi Kritika!\n\nWelcome to Saffron Collective. 🌼\n\nHow can we help you?");
  assert.equal(greetingText(""), "Hi!\n\nWelcome to Saffron Collective. 🌼\n\nHow can we help you?");
  assert.match(refOpen("Kritika"), /^Hi Kritika!\n\nWelcome to Saffron Collective\. 🌼\n\n/);
});

test("two quick messages from one chat are handled one at a time, and the second knows it had to wait", async () => {
  const { acquireLock } = await import("../lib/lock.mjs");
  const mem = new Map();
  const store = { get: async (k) => mem.get(k), setJSON: async (k, v) => { mem.set(k, v); }, delete: async (k) => { mem.delete(k); } };
  const fast = { store, settleMs: 5, pollMs: 10, waitMs: 2000 };
  const order = [];
  const run = async (name, ms) => {
    const l = await acquireLock("ig:1", fast);
    order.push(`${name}:start:${l.waited ? "waited" : "first"}`);
    await new Promise((r) => setTimeout(r, ms));
    order.push(`${name}:end`);
    await l.release();
  };
  const a = run("A", 120);
  await new Promise((r) => setTimeout(r, 30));
  const b = run("B", 10);
  await Promise.all([a, b]);
  assert.deepEqual(order, ["A:start:first", "A:end", "B:start:waited", "B:end"]); // B never starts while A is working
  assert.equal(mem.size, 0); // the lock is released
  // a different chat is never held up
  const l1 = await acquireLock("ig:1", fast); const l2 = await acquireLock("ig:2", fast);
  assert.equal(l1.waited, false); assert.equal(l2.waited, false);
  await l1.release(); await l2.release();
  // a lock left behind by a crashed run expires
  mem.set("lock:ig:3", { token: "old", t: Date.now() - 200_000 });
  assert.equal((await acquireLock("ig:3", fast)).waited, false);
  // if the store is broken the message is still handled
  const broken = { get: async () => { throw new Error("down"); } };
  assert.equal((await acquireLock("ig:4", { store: broken })).waited, false);
});

test("ownerCommand: send the call confirmation to an Instagram lead, once, to the right number", async () => {
  const { matchCalls, waNumber } = await import("../lib/callconfirm.mjs");
  const start = Date.UTC(2026, 9, 26, 7, 30); // Mon 26 Oct 13:00 IST
  const now = Date.UTC(2026, 9, 25, 13, 0);
  const contacts = [
    { sid: "1", name: "Darshika", username: "darshika.2514", q: { chosen: start, callPref: "phone", fields: { number: "+919569963560" } } },
    { sid: "2", name: "Riya", q: { callBooked: { start, label: "Mon, 26 Oct, 1:00 pm IST" }, waConfirmSent: true, fields: { number: "Shared in this chat" } } },
    { sid: "3", name: "Nobody", q: null },
  ];
  assert.equal(waNumber("9569963560"), "919569963560");
  assert.equal(waNumber("Pending"), "");
  const m = matchCalls(contacts, "darshika", now);
  assert.equal(m.length, 1);
  assert.equal(m[0].number, "919569963560");
  assert.match(m[0].label, /Mon, 26 Oct, 1:00 pm IST/);
  assert.equal(matchCalls(contacts, "@darshika.2514", now).length, 1);
  assert.equal(matchCalls(contacts, "+91 95699 63560", now).length, 1);

  const sentTo = [];
  const d = deps({ findCalls: async (q) => matchCalls(contacts, q, now), sendCallConfirmation: async (x) => { sentTo.push(x); } });
  const ok = await withTool("send_call_confirmation", { to: "Darshika" }, () => op.ownerCommand({ text: "agent, send the call confirmation to Darshika", deps: d }));
  assert.match(ok, /^Done\..*Mon, 26 Oct, 1:00 pm IST.*\+919569963560/);
  assert.equal(sentTo.length, 1);
  // already sent: not repeated unless asked; no number on record: asks; number given in the order is used
  assert.match(await withTool("send_call_confirmation", { to: "Riya", number: "9811111111" }, () => op.ownerCommand({ text: "agent x", deps: d })), /already sent/);
  assert.equal(sentTo.length, 1);
  assert.match(await withTool("send_call_confirmation", { to: "Riya" }, () => op.ownerCommand({ text: "agent x", deps: d })), /already sent/);
  const again = await withTool("send_call_confirmation", { to: "Riya", number: "9811111111", again: true }, () => op.ownerCommand({ text: "agent x", deps: d }));
  assert.match(again, /\+919811111111/);
  assert.equal(sentTo.at(-1).number, "919811111111");
  const noNum = deps({ findCalls: async () => [{ name: "Riya", label: "Mon", number: "", sent: false }], sendCallConfirmation: async () => { throw new Error("must not send"); } });
  assert.match(await withTool("send_call_confirmation", { to: "Riya" }, () => op.ownerCommand({ text: "agent x", deps: noNum })), /do not have a WhatsApp number/);
  // not found, past call, failure
  assert.match(await withTool("send_call_confirmation", { to: "Zed" }, () => op.ownerCommand({ text: "agent x", deps: d })), /could not find a call/);
  const past = deps({ findCalls: async () => [{ name: "Old", label: "x", number: "919800000000", past: true }], sendCallConfirmation: async () => { throw new Error("must not send"); } });
  assert.match(await withTool("send_call_confirmation", { to: "Old" }, () => op.ownerCommand({ text: "agent x", deps: past })), /already passed/);
  const bad = deps({ findCalls: async () => [{ name: "Fail", label: "x", number: "919800000000" }], sendCallConfirmation: async () => { throw new Error("template not approved"); } });
  assert.match(await withTool("send_call_confirmation", { to: "Fail" }, () => op.ownerCommand({ text: "agent x", deps: bad })), /did not go through: template not approved/);
});

test("ownerCommand: re-offer times to an Instagram lead whose chosen time is gone", async () => {
  const { reofferText } = await import("../lib/callconfirm.mjs");
  const slots = [Date.UTC(2026, 9, 26, 5, 30), Date.UTC(2026, 9, 26, 6, 30), Date.UTC(2026, 9, 27, 5, 30)];
  const t = reofferText(slots, "919800000000", true);
  assert.match(t, /^Sorry, that time was just taken\. Here are a few other times \(Indian time\):/);
  assert.match(t, /1\. .*\n2\. .*\n3\. /);
  assert.doesNotMatch(reofferText(slots, "919800000000", false), /just taken/);
  assert.match(reofferText(slots, "919800000000", false), /^Thank you for sharing your details\. Here are a few times/);
  const sorry = reofferText(slots, "919800000000", false, true);
  assert.match(sorry, /^Sorry for the confusion in our last message, and thank you for sharing your details\. Here are a few times for a call/);
  assert.doesNotMatch(sorry.split("\n")[0], /🌼/); // no flower in the opening line
  assert.match(sorry, /1\. .*\n2\. .*\n3\. /);

  const sent = [];
  const contacts = [
    { sid: "1", name: "Hritika Singh", username: "singhhritika_247", number: "919800000000", q: { stage: "email", chosen: slots[0] } },
    { sid: "2", name: "Booked", q: { stage: "done", callBooked: { eventId: "e1", label: "Mon" } } },
    { sid: "3", name: "Chatting", q: { stage: "asking" } },
  ];
  const find = async (q) => contacts.filter((c) => c.name.toLowerCase().includes(String(q).toLowerCase()) || c.username === String(q).replace(/^@/, ""));
  const d = deps({ findCalls: find, reofferTimes: async (m) => { sent.push(m.sid); return { note: "Done. Hritika Singh was told that time is taken and received 3 new times on Instagram." }; } });
  const ok = await withTool("reoffer_call_times", { to: "Hritika" }, () => op.ownerCommand({ text: "agent, tell Hritika that time is taken", deps: d }));
  assert.match(ok, /^Done\..*taken/);
  assert.deepEqual(sent, ["1"]);
  assert.match(await withTool("reoffer_call_times", { to: "Booked" }, () => op.ownerCommand({ text: "agent x", deps: d })), /already has a booked call/);
  // a lead still mid-questions whose details the owner can see in the chat: times go out, with the number the owner gives
  const given = [];
  const d2 = deps({ findCalls: find, reofferTimes: async (m, x) => { given.push(x); return { note: "Done." }; } });
  assert.match(await withTool("reoffer_call_times", { to: "Chatting", number: "9868251968", occasion: "Wedding", apologise: true }, () => op.ownerCommand({ text: "agent x", deps: d2 })), /^Done/);
  assert.deepEqual(given[0], { number: "9868251968", occasion: "Wedding", requirement: undefined, apologise: true, note: "" });
  assert.match(await withTool("reoffer_call_times", { to: "Zed" }, () => op.ownerCommand({ text: "agent x", deps: d })), /could not find/);
  assert.deepEqual(sent, ["1"]);
  const bad = deps({ findCalls: find, reofferTimes: async () => { throw new Error("outside the 24 hour window"); } });
  assert.match(await withTool("reoffer_call_times", { to: "Hritika" }, () => op.ownerCommand({ text: "agent x", deps: bad })), /did not go through: outside the 24 hour window/);
});

test("ownerCommand: correct what is saved about a lead (Meghna)", async () => {
  const seen = [];
  const lead = { sid: "9", name: "Meghna Sethi", username: "meghnaasethi", number: "919868251968", q: { callBooked: { eventId: "e1" }, fields: { occasion: "Apologies" } } };
  const d = deps({ findCalls: async (q) => (/meghna/i.test(q) ? [lead] : []), correctLead: async (m, g) => { seen.push(g); return { note: "Done. Changed occasion, requirement for Meghna Sethi in the lead's record, the sheet, the calendar event." }; } });
  const ok = await withTool("correct_lead_details", { to: "Meghna", occasion: "Wedding", requirement: "Planning, decor and execution" }, () => op.ownerCommand({ text: "agent, correct Meghna's details", deps: d }));
  assert.match(ok, /^Done\..*calendar event/);
  assert.deepEqual(seen[0], { occasion: "Wedding", requirement: "Planning, decor and execution" });
  assert.match(await withTool("correct_lead_details", { to: "Meghna" }, () => op.ownerCommand({ text: "agent x", deps: d })), /Tell me what to change/);
  assert.match(await withTool("correct_lead_details", { to: "Zed", occasion: "Wedding" }, () => op.ownerCommand({ text: "agent x", deps: d })), /could not find/);
  assert.equal(seen.length, 1);
});

test("vendors who already have the link: the agent is told to stay quiet, and rephrased repeats are skipped (Sunita, the anchor)", async () => {
  const { nearSame, isNearRepeat } = await import("../lib/understand.mjs");
  const first = "Thank you, Sunita! Please complete your onboarding using the link shared above, and our team will review your profile once you are registered.";
  const second = "Thank you, Sunita! Once you complete your profile through the link shared above, our team will have your details and will reach out if there is a fit for an upcoming event.";
  assert.ok(nearSame(first, second)); // the same message in other words
  assert.ok(!nearSame(first, "Which city is the wedding in?"));
  assert.ok(!nearSame("Which city or destination are you considering?", "Roughly how many guests are you expecting?")); // two different questions
  const now = Date.now();
  assert.ok(isNearRepeat(first, now - 10 * 60_000, second, now));
  assert.ok(!isNearRepeat(first, now - 5 * 3600_000, second, now)); // hours later is not a repeat
  // Claude is told: a vendor who has the link and only shares details gets nothing
  const real = globalThis.fetch, key = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "test";
  let system = "";
  globalThis.fetch = async (url, init) => { system = JSON.parse(init.body).system; return { ok: true, json: async () => ({ content: [{ type: "tool_use", name: "stay_quiet", input: { why: "vendor already has the link" } }] }) }; };
  try {
    const act = await op.routeMessage({ channel: "Instagram", profileName: "Sunita Kashyap", text: "My number is 7982175947. Here is my portfolio.", history: [{ from: "us", text: "Please create your vendor profile here: https://saffron.planningstudio.in/vendor-onboarding" }], state: { kind: "vendor", greeted: true } });
    assert.equal(act.kind, "quiet");
    assert.match(system, /only shares an introduction, their name, a number, photos, reels, a portfolio or says hello or thanks: use stay_quiet/);
    assert.doesNotMatch(system, /thank them and tell them to complete their onboarding/);
  } finally { globalThis.fetch = real; if (key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = key; }
});

test("someone who joined a business we know gets a thank-you, not the sign-up link", async () => {
  const a = await withTool("acknowledge_introduction", { name: "Ankit D Srivastava 123", business: "Karma Lake Lands Golf Resort Gurgaon" }, () => op.routeMessage({ channel: "WhatsApp", text: "I have recently joined Karma Lake Lands Golf Resort Gurgaon, Feel free to connect with me for any requirement" }));
  assert.equal(a.kind, "intro");
  assert.equal(a.business, "Karma Lake Lands Golf Resort Gurgaon");
  assert.ok(!/\d/.test(a.name));
  const { introReply } = await import("../lib/rules.mjs");
  const msg = introReply({ name: "Ankit", business: a.business });
  assert.match(msg, /^Hello Ankit!/);
  assert.match(msg, /congratulations on joining Karma Lake Lands Golf Resort Gurgaon/);
  assert.ok(!/https?:|sign.?up|🌼/i.test(msg));
  assert.ok(!/https?:/.test(introReply({})));
  assert.match(introReply({}), /^Thank you for the introduction\./);
});

test("Tulsi: when Instagram's chat lags behind, our own record fills in what it has not shown yet", async () => {
  const { mergeHistory } = await import("../lib/igapi.mjs");
  const real = [{ from: "customer", text: "Hi, I need decor for my wedding" }];                       // Instagram showed one message
  const own = [
    { from: "customer", text: "Hi, I need decor for my wedding" },
    { from: "us", text: "We would love to help you with the decor. May I have your mobile number?" },
    { from: "customer", text: "+971 505265567" },
  ];
  const h = mergeHistory(real, own);
  assert.equal(h.length, 3);
  assert.equal(h[0].text, real[0].text);
  assert.equal(h[2].text, "+971 505265567");
  assert.deepEqual(mergeHistory(null, own), own);
  assert.deepEqual(mergeHistory(real, []), real);
  assert.deepEqual(mergeHistory(null, null), []);
  assert.equal(mergeHistory(own, own).length, 3); // nothing is listed twice
  const { readFileSync } = await import("node:fs");
  const ig = readFileSync(new URL("../netlify/functions/ig-process-background.mjs", import.meta.url), "utf8");
  assert.match(ig, /mergeHistory\(real, own\)/);
  assert.match(ig, /ig-read: chat given to Claude/);
});

test("a CV or a job enquiry gets a thank-you, never the vendor link (the chat with +91 82096 93847)", async () => {
  const { decide, jobReply, jobSeeker } = await import("../lib/rules.mjs");
  const cv = "Hello, I am writing to express my interest in working with Saffron Collective. I have experience in event execution, vendor coordination, client handling, and sales.\n\nI would appreciate the opportunity to connect and discuss any relevant openings.\n\nI'm sharing my cv below please have a look I am looking forward to connect with you\n\nThank you.";
  const d = decide(cv, { name: "Rahul" });
  assert.equal(d.intent, "job_seeker");
  assert.ok(!/https?:|vendor profile|sign.?up/i.test(d.text));
  assert.match(jobReply({ name: "Rahul" }), /^Hello Rahul!\n\nThank you for your interest in working with Saffron Collective/);
  assert.ok(!/https?:|🌼/.test(jobReply({ name: "Rahul" })));
  assert.match(jobReply(), /^Thank you for your interest/);
  // a CV that mentions pay is still a job enquiry, not a money question for a person
  assert.equal(decide("Sharing my resume attached. Expected salary 40k, please pay attention to my experience", {}).intent, "job_seeker");
  for (const yes of ["Please find my CV", "Any job openings at your company?", "I am looking for a job in event planning", "Applying for the position of coordinator", "Do you have an internship programme?"]) assert.ok(jobSeeker(yes), yes);
  // clients and vendors are not mistaken for job seekers
  for (const no of ["can we resume tomorrow", "any openings on 12 December?", "We need a photographer for our wedding", "I am a photographer looking for work, portfolio attached", "Is the venue vacancy still there", "great job on the decor", "Please share the vendor sign up link"]) assert.ok(!jobSeeker(no), no);
  assert.equal(decide("I am a photographer looking for work, portfolio attached", {}).intent, "vendor_signup");
});

test("the operator routes a job seeker to the thank-you, and the supervisor never sends them the link", async () => {
  const r = await withTool("acknowledge_job_seeker", { name: "Rahul 99" }, () => op.routeMessage({ channel: "WhatsApp", text: "Sharing my profile, keen to join your team" }));
  assert.deepEqual(r, { kind: "job", name: "Rahul" });
  const c = { lastIn: Date.now() - 40 * 60_000, name: "Rahul" };
  const d = sdeps(c);
  const res = await withTool("acknowledge_job_seeker", { name: "Rahul" }, () => superviseOnce(d));
  assert.equal(res.sent, 1);
  assert.ok(!/vendor-signup|https?:/.test(d.log.sent[0]));
  assert.match(d.log.sent[0], /Thank you for your interest in working with Saffron Collective/);
  assert.deepEqual(d.log.team, ["job-enquiry"]);
  const { readFileSync } = await import("node:fs");
  for (const f of ["netlify/functions/ig-process-background.mjs", "netlify/functions/wati-process-background.mjs"]) {
    const s = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
    assert.match(s, /d\.intent === "job_seeker"/, f);
    assert.match(s, /c\.jobSeeker/, f);
    assert.match(s, /reason: "job-enquiry"/, f);
  }
});

test("Abdur: a resume sent as a file with a caption is read, and gets the job thank-you, not the photo welcome", async () => {
  const { decide, RESUME_FILE, jobSeeker } = await import("../lib/rules.mjs");
  // the file named like a CV, with his caption
  const text = ["👋 Rehman here\nI work as freelancer", "[sent a resume]"].join("\n");
  assert.equal(decide(text, { name: "Abdur" }).intent, "job_seeker");
  assert.equal(decide("[sent a resume]", {}).intent, "job_seeker");   // no caption at all
  assert.ok(jobSeeker("Hi\n[sent a resume]"));
  for (const f of ["Resume .pdf", "Rahul_CV_2026.pdf", "my-resume.docx", "CV.pdf", "Curriculum Vitae.pdf"]) assert.ok(RESUME_FILE.test(f), f);
  for (const f of ["invoice.pdf", "decor-moodboard.pdf", "recvd.pdf", "scrum.pdf", ""]) assert.ok(!RESUME_FILE.test(f), f);
  // a caption on a photo or file is what the lead said; only a file with no words at all gets the plain welcome
  const { readFileSync } = await import("node:fs");
  const s = readFileSync(new URL("../netlify/functions/wati-process-background.mjs", import.meta.url), "utf8");
  assert.match(s, /if \(caption \|\| resume\) evt = \{ \.\.\.evt, type: "text"/);
  assert.match(s, /else \{ await mediaRef\(waId, evt\.senderName/);
  assert.match(s, /wati-media: type=/);
});

test("owner order 'missed call': marks the booked call missed; nothing is sent from here", async () => {
  const flagged = [];
  const past = Date.now() - 5 * 3600_000;
  const calls = [
    { id: "e1", name: "Nikunj Shah", waId: "919800000001", start: past, label: "Mon, 26 Oct, 3:30 pm" },
    { id: "e2", name: "Nikunj Verma", waId: "919800000002", start: past, label: "Mon, 26 Oct, 4:00 pm" },
    { id: "e3", name: "NoNumber", waId: "", start: past, label: "Mon" },
    { id: "e4", name: "Future", waId: "919800000004", start: Date.now() + 5 * 3600_000, label: "Tomorrow" },
    { id: "e5", name: "Already", waId: "919800000005", start: past, label: "Mon", follow: { step: 2, at: past, state: "asked" } },
  ];
  const find = async (q) => calls.filter((c) => c.name.toLowerCase().includes(String(q).toLowerCase()));
  const d = deps({ findBookedCalls: find, flagMissed: async (c) => { flagged.push(c.id); } });
  assert.match(await withTool("missed_call", { to: "Nikunj Shah" }, () => op.ownerCommand({ text: "agent, Nikunj did not pick up", deps: d })), /^Done\..*marked missed.*different time/);
  assert.deepEqual(flagged, ["e1"]);
  assert.deepEqual(d.sent, [], "the owner order itself sends nothing to the lead");
  assert.match(await withTool("missed_call", { to: "Nikunj" }, () => op.ownerCommand({ text: "agent x", deps: d })), /More than one call matches/);
  assert.match(await withTool("missed_call", { to: "NoNumber" }, () => op.ownerCommand({ text: "agent x", deps: d })), /no WhatsApp number/);
  assert.match(await withTool("missed_call", { to: "Future" }, () => op.ownerCommand({ text: "agent x", deps: d })), /has not happened yet/);
  assert.match(await withTool("missed_call", { to: "Already" }, () => op.ownerCommand({ text: "agent x", deps: d })), /already following up/);
  assert.match(await withTool("missed_call", { to: "Zed" }, () => op.ownerCommand({ text: "agent x", deps: d })), /could not find a booked call/);
  assert.deepEqual(flagged, ["e1"], "only the one clear match was marked");
});

test("Kapil: the router is told we wrote first, and cannot hand over as 'money' a reply that has no money in it", async () => {
  const history = [{ from: "us", text: "We would like a few more details: event date, location and what you need from us. Could you please reply here with them?", t: 1 }];
  let prompt = "";
  const real = globalThis.fetch;
  globalThis.fetch = async (_u, o) => { prompt = JSON.parse(o.body).messages[0].content; return { ok: true, json: async () => ({ content: [{ type: "tool_use", name: "hand_to_team", input: { reason: "money", hold_text: "A member of our team will get back to you." } }] }) }; };
  try {
    const r = await op.routeMessage({ channel: "WhatsApp", text: "Hi,\nPlanning in the coming year\nDates not finalized", history });
    assert.deepEqual(r, { kind: "client" }, "the questions carry on, nobody is handed over");
    assert.match(prompt, /We wrote to them first/);
    assert.doesNotMatch(prompt, /have not spoken to before/);
    // real money words still go to a person
    const m = await op.routeMessage({ channel: "WhatsApp", text: "Can you give a discount on the advance payment?", history });
    assert.equal(m.kind, "handover");
    assert.equal(m.reason, "money");
    // with no earlier chat the AI's decision stands
    const n = await op.routeMessage({ channel: "WhatsApp", text: "Dates not finalized", history: [] });
    assert.equal(n.kind, "handover");
  } finally { globalThis.fetch = real; }
});

test("ownerCommand (L136): the owner sets, shows and clears the offer from WhatsApp; nothing is sent to anyone", async () => {
  let held = null;
  const d = { ...deps(), offer: { get: async () => held, set: async (i) => (held = { text: i.text, when: i.when }, { ok: true, offer: held }), clear: async () => { const had = Boolean(held); held = null; return { ok: true, had }; } } };
  const set = await withTool("set_offer", { text: "A heritage haveli with 52 rooms, shared in full on a call.", when: "asks about a venue or a haveli" }, () => op.ownerCommand({ text: "agent, set the offer to: a heritage haveli with 52 rooms", deps: d }));
  assert.match(set, /^Done\. From the next message/); assert.match(set, /heritage haveli/);
  assert.equal(d.sent.length, 0, "nothing goes to a lead");
  assert.match(await withTool("show_offer", {}, () => op.ownerCommand({ text: "agent, show the offer", deps: d })), /Applies to: asks about a venue/);
  assert.match(await withTool("clear_offer", {}, () => op.ownerCommand({ text: "agent, offer off", deps: d })), /stopped sharing/);
  assert.match(await withTool("show_offer", {}, () => op.ownerCommand({ text: "agent, show the offer", deps: d })), /No offer is set/);
});

test("Shagun (L138): a number that is already a lead is a client; the front desk is told who they are and a vendor reading never sends the vendor link", async () => {
  const { stateText } = await import("../lib/operator.mjs");
  const { readFileSync } = await import("node:fs");
  const text = stateText({ knownLead: { date: "24 Nov 2027", location: "Rishikesh", occasion: "Haldi, Sangeet and Wedding", requirement: "Planning + Decoration", guests: "150", source: "Instagram" } }, []);
  assert.match(text, /ALREADY A LEAD in our records \(from Instagram\)/);
  assert.match(text, /location=Rishikesh/);
  assert.match(text, /any message about a call, joining, timing, their event.*is from a client\. Never a vendor sign-up/);
  assert.ok(!/ALREADY A LEAD/.test(stateText({}, [])), "an unknown contact is not described as a lead");
  const wa = readFileSync(new URL("../netlify/functions/wati-process-background.mjs", import.meta.url), "utf8");
  assert.match(wa, /act\.kind === "vendor" && !bookedCall && knownLead\) \{ await toHuman\("vendor-reading-but-known-lead"\)/, "a known lead never gets the vendor link, a person looks");
  assert.ok((wa.match(/knownLead: knownLead \?/g) || []).length >= 2, "both front-desk calls are told the lead's details");
});

test("Ayan (L139): someone who asks for our phone number is given it, never 'I passed your request to the team'", async () => {
  const { TEAM_CALL_NUMBER, contactReply } = await import("../lib/facts.mjs");
  const { readFileSync } = await import("node:fs");
  // front desk: the tool exists, is told the number, and sends fixed words with the number (no money/promise check can drop it)
  const r = await withTool("share_our_number", {}, () => op.routeMessage({ channel: "Instagram", profileName: "Ayan", text: "Kindly share your contact number", history: [{ from: "agent", text: "Please create your vendor profile here" }] }));
  assert.equal(r.kind, "reply");
  assert.ok(r.text.includes(TEAM_CALL_NUMBER), "the published team number is in the reply");
  assert.ok(!/passed|team will/i.test(r.text));
  assert.equal(r.text, contactReply());
  const opSrc = readFileSync(new URL("../lib/operator.mjs", import.meta.url), "utf8");
  assert.match(opSrc, /If someone asks for our phone or contact number, or how to reach us, use the share_our_number tool: never say you have passed that request to the team/, "the front desk is told about the number");
  // brain: a lead asking for our number gets it as a published fact, Claude's own words are dropped
  const { checkBrain, factsFor, BRAIN_TOPICS } = await import("../lib/brain.mjs");
  assert.ok(BRAIN_TOPICS.includes("contact"));
  const b = checkBrain({ route: "reply", topic: "contact", answer: "I have passed this to the team.", read: "asks for our number" }, { said: "share your number", text: "share your number" });
  assert.equal(b.answer, "", "Claude's own words are replaced by the published number");
  assert.equal(await factsFor("contact", { text: "share your number", name: "", history: [] }), contactReply());
});
