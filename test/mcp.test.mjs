import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleRpc, callTool, keyOk, MCP_TOOLS, flagsOf } from "../lib/mcpops.mjs";

const now = Date.parse("2026-11-21T18:00:00Z"), H = 3600_000;
const deps = {
  now: () => now,
  wa: async () => [["919999000001", { name: "Asha", lastIn: now - H, lastOut: now - 5 * H }], ["919999000002", { name: "Bela", lastIn: now - 9 * H, lastOut: now - 2 * H, humanSpoke: true }]],
  ig: async () => [{ sid: "77", username: "radhika", name: "Radhika", lastIn: now - 2 * H, lastOut: now - 3 * H, esc: true, q: { stage: "asking", fields: { location: "Delhi", date: "Pending" } } }],
  find: async (who) => (/rad/i.test(who) ? [{ channel: "Instagram", id: "77", name: "Radhika", c: { lastIn: now - 2 * H, lastOut: now - 3 * H, q: { fields: { location: "Delhi" } } } }] : /a/i.test(who) ? [{ channel: "WhatsApp", id: "1", name: "Asha", c: {} }, { channel: "WhatsApp", id: "2", name: "Bela", c: {} }] : []),
  read: async () => [{ from: "us", text: "May I have your number?" }, { from: "customer", text: "What does full planning incudes??" }],
  startCatchUp: async () => ({ ok: true }),
  catchUpState: async () => ({ status: null, plan: null, text: "" }),
};

test("operator connector: speaks the protocol; reads are read-only and every send or change is marked as a write", async () => {
  const init = await handleRpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }, deps);
  assert.equal(init.result.serverInfo.name, "saffron-operator");
  assert.ok(init.result.capabilities.tools);
  assert.equal(await handleRpc({ jsonrpc: "2.0", method: "notifications/initialized" }, deps), null);
  const list = await handleRpc({ jsonrpc: "2.0", id: 2, method: "tools/list" }, deps);
  assert.deepEqual(list.result.tools.map((t) => t.name), ["list_chats", "read_chat", "catch_up_start", "catch_up_result", "catch_up_send_status", "catch_up_send", "check_instagram", "backfill_ids", "backfill_ids_result", "save_number", "send_message", "offer_call_times", "answer_lead", "show_offer", "set_offer", "clear_offer", "preview_decisions", "pause_agent", "resume_agent", "back_to_questions"]);
  // reads are marked read-only; every tool that can reach a lead or change the agent is marked as a write, so the client asks the owner before each call (L75)
  for (const t of MCP_TOOLS) assert.equal(t.annotations.readOnlyHint, ["list_chats", "read_chat", "catch_up_start", "catch_up_result", "catch_up_send_status", "check_instagram", "backfill_ids_result", "show_offer", "preview_decisions"].includes(t.name), t.name);
  assert.ok(!MCP_TOOLS.some((t) => /book|correct/i.test(t.name))); // booking and corrections stay with the WhatsApp orders for now
  assert.equal((await handleRpc({ jsonrpc: "2.0", id: 3, method: "nope" }, deps)).error.code, -32601);
  assert.equal((await handleRpc({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "delete_everything" } }, deps)).error.code, -32602);
});

test("operator connector: list_chats shows who is waiting, newest first, with the agent's flags", async () => {
  const all = (await callTool("list_chats", {}, deps)).content[0].text.split("\n");
  assert.match(all[0], /Asha .*WAITING for us/);
  assert.match(all[1], /Radhika .*Instagram @radhika.*WAITING.*agent handed to a person.*stage asking/);
  assert.match(all[2], /Bela .*we spoke last.*team is in the chat/);
  const waiting = (await callTool("list_chats", { waiting_only: true, channel: "whatsapp" }, deps)).content[0].text;
  assert.match(waiting, /Asha/); assert.doesNotMatch(waiting, /Bela|Radhika/);
  assert.deepEqual(flagsOf({ dnc: true }), ["opted out"]);
});

test("operator connector: read_chat finds by name or handle, asks which one when two match, and shows saved details without the Pending ones", async () => {
  const r = (await callTool("read_chat", { who: "@radhika" }, deps)).content[0].text;
  assert.match(r, /THEM: What does full planning incudes/);
  assert.match(r, /location=Delhi/); assert.doesNotMatch(r, /date=Pending/);
  const two = await callTool("read_chat", { who: "a" }, deps);
  assert.equal(two.isError, true); assert.match(two.content[0].text, /Which one\?/);
  assert.equal((await callTool("read_chat", { who: "zzz" }, deps)).isError, true);
});

test("operator connector: the key is required, compared in constant time, and the function refuses without it; catch-up job sends nothing", () => {
  assert.equal(keyOk("a".repeat(20), "a".repeat(20)), true);
  assert.equal(keyOk("a".repeat(20), "b".repeat(20)), false);
  assert.equal(keyOk("short", "short"), false); // a key under 16 characters is never accepted
  assert.equal(keyOk("", ""), false);
  const fn = readFileSync(new URL("../netlify/functions/operator-mcp.mjs", import.meta.url), "utf8");
  assert.match(fn, /if \(!want\) return new Response\("not set up", \{ status: 503/);
  assert.match(fn, /keyOk\(url\.searchParams\.get\("key"\) \|\| bearer, want\)/);
  const job = readFileSync(new URL("../netlify/functions/catchup-background.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(job, /sendSessionMessage|sendInstagramText|catchUp\.send|ownerDeps\.send/);
  assert.match(job, /WEBHOOK_SECRET/);
});

test("operator connector: write tools send only a fresh previewed plan, refuse unsafe or duplicate messages, and never act on an unclear name", async () => {
  const sent = [], paused = [];
  const w = {
    ...deps,
    catchUpState: async () => ({ status: null, plan: w.plan, text: "" }),
    sendCatchUp: async (plan, skip) => { sent.push(["plan", skip]); return { ok: true }; },
    catchUpSendState: async () => w.sendState || null,
    sendTo: async (f, t) => (/lakh/.test(t) ? { ok: false, why: "it breaks a safety rule (money language)" } : (sent.push([f.name, t]), { ok: true, text: t })),
    offerTimes: async (f, x) => (f.name === "Radhika" ? (sent.push(["times", f.name, x.note]), { ok: true, note: "Done. Radhika received 3 new times on Instagram." }) : { ok: false, why: "they already have a booked call" }),
    answerLead: async (id) => (id === "1" ? { ok: true } : { ok: false, why: "a person on the team has written in this chat" }),
    setPaused: async (f, p) => paused.push([f.name, p]),
  };
  w.plan = null;
  assert.equal((await callTool("catch_up_send", {}, w)).isError, true); // no preview: nothing sent
  w.plan = { at: now - 13 * H, items: [{ kind: "send" }] };
  assert.match((await callTool("catch_up_send", {}, { ...w, now: () => now })).content[0].text, /older than 12 hours|more than 12 hours/);
  w.plan = { at: Date.now() - H, items: [{ kind: "send" }, { kind: "send" }, { kind: "team" }] };
  assert.match((await callTool("catch_up_send", { skip: ["Hansika"] }, w)).content[0].text, /^Started\./); // it runs in the background; the result comes from catch_up_send_status
  assert.deepEqual(sent.at(-1), ["plan", ["Hansika"]]);
  w.sendState = { state: "running", startedAt: Date.now() };
  const again = await callTool("catch_up_send", {}, w); // never twice while one is running
  assert.equal(again.isError, true); assert.match(again.content[0].text, /already running/);
  assert.match((await callTool("catch_up_send_status", {}, w)).content[0].text, /Still running/);
  w.sendState = { state: "done", startedAt: 1, text: "Sent to 6: ..." };
  assert.equal((await callTool("catch_up_send_status", {}, w)).content[0].text, "Sent to 6: ...");
  assert.match((await callTool("send_message", { who: "@radhika", text: "Hello Radhika" }, w)).content[0].text, /^Sent to Radhika/);
  const bad = await callTool("send_message", { who: "@radhika", text: "It is 3 lakh" }, w);
  assert.equal(bad.isError, true); assert.match(bad.content[0].text, /safety rule/);
  const amb = await callTool("send_message", { who: "a", text: "Hi" }, w); // two chats match: nothing is sent
  assert.equal(amb.isError, true); assert.match(amb.content[0].text, /Which one\?/);
  assert.equal(sent.filter((x) => x[0] === "Asha" || x[0] === "Bela").length, 0);
  assert.equal((await callTool("answer_lead", { who: "@radhika" }, w)).isError, true); // Instagram: not offered
  await callTool("pause_agent", { who: "@radhika" }, w); await callTool("resume_agent", { who: "@radhika" }, w);
  assert.deepEqual(paused, [["Radhika", true], ["Radhika", false]]);
});

test("operator connector: every send goes through the read-first gate, and skip names find styled spellings", async () => {
  const { plainName, catchUpSend } = await import("../lib/catchup.mjs");
  assert.equal(plainName("ʀᴀᴊᴇᴇᴠ ʀᴀɪᴄʜᴀɴᴅ"), "rajeev raichand");
  const done = [];
  await catchUpSend({ items: [{ kind: "send", channel: "Instagram", id: "1", name: "ʀᴀᴊᴇᴇᴠ ʀᴀɪᴄʜᴀɴᴅ", text: "x" }, { kind: "send", channel: "Instagram", id: "2", name: "Meera", text: "y" }] }, { send: async (it) => (done.push(it.name), { ok: true }), mark: async () => {} }, { skip: ["Rajeev"] });
  assert.deepEqual(done, ["Meera"]);
  const { readFileSync } = await import("node:fs");
  const fn = readFileSync(new URL("../netlify/functions/operator-mcp.mjs", import.meta.url), "utf8");
  const od = readFileSync(new URL("../lib/operatordeps.mjs", import.meta.url), "utf8");
  assert.match(fn, /safeReply\((flowerOnce\()?text(, f\.c\))?\)/); // L185 assert.match(fn, /withSendLock\(`mcpsend:/); assert.match(fn, /ownerDeps\.windowClosed/);
  assert.match(od, /sendIg: async[\s\S]*contextCheck\([\s\S]*sendInstagramText\(sid, text[,)]/); // the chat is read and Claude agrees before the Instagram send
  const cu = readFileSync(new URL("../lib/catchup.mjs", import.meta.url), "utf8");
  assert.match(cu, /at most ONE question/); assert.match(cu, /is NOT this: that is send_package_question/);
});

test("L76: the send runs in the background, an empty pre-send answer is retried with a plain instruction and logged with its reason, and nobody is sent twice", async () => {
  const { readFileSync } = await import("node:fs");
  const job = readFileSync(new URL("../netlify/functions/catchup-send-background.mjs", import.meta.url), "utf8");
  assert.match(job, /WEBHOOK_SECRET/); assert.match(job, /ownerDeps\.catchUp\.send\(plan, skip/);
  const od = readFileSync(new URL("../lib/operatordeps.mjs", import.meta.url), "utf8");
  assert.match(od, /if \(it\.sentAt\) return \{ ok: false, why: "already sent from this preview" \}/);
  assert.match(od, /const e = catchUpEligible\(c, now\)/); assert.doesNotMatch(od, /catchUpAt: 0/); // a lead already caught up is skipped
  assert.match(od, /it\.sentAt = Date\.now\(\)/);
  // the pre-send check: the first empty answer is followed by a second try that says to call one tool
  const { contextCheck } = await import("../lib/presend.mjs");
  const bodies = [];
  process.env.ANTHROPIC_API_KEY = "test";
  const errors = [];
  const realErr = console.error; console.error = (...a) => errors.push(a.join(" "));
  globalThis.fetch = async (_u, init) => { bodies.push(JSON.parse(init.body)); const nudged = /call exactly one tool, send_it or do_not_send/.test(init.body); return { ok: true, json: async () => (nudged ? { content: [{ type: "tool_use", name: "send_it", input: { why: "fits" } }] } : { content: [], stop_reason: "end_turn", usage: { output_tokens: 0 } }) }; };
  const r = await contextCheck({ channel: "Instagram", to: "1", history: [{ from: "customer", text: "Hi" }], planned: "Hello", ordered: true });
  console.error = realErr;
  assert.equal(r.send, true);
  assert.equal(bodies.length, 2);
  assert.ok(!/call exactly one tool, send_it/.test(JSON.stringify(bodies[0]))); assert.ok(/call exactly one tool, send_it/.test(JSON.stringify(bodies[1])));
  assert.ok(errors.some((e) => /stop_reason=end_turn blocks= output_tokens=0/.test(e)), errors.join("|")); // why the reply was empty is in the log
  delete process.env.ANTHROPIC_API_KEY;
});

test("L77: a lead who first wrote in the last 24 hours is marked NEW on both channels; chats known before tracking are never new", async () => {
  const { firstInFor, isNewLead } = await import("../lib/firstin.mjs");
  const t = Date.parse("2026-11-22T10:00:00Z");
  assert.equal(firstInFor({}, { lastIn: t }), t); // a chat the agent has never seen: first contact is now
  assert.equal(firstInFor({ lastIn: t - 5 * H }, { lastIn: t }), undefined); // a chat that already existed: unknown, not new
  assert.equal(firstInFor({ firstIn: t - 3 * H, lastIn: t - H }, { lastIn: t }), t - 3 * H); // set once, never moved
  assert.equal(isNewLead({ firstIn: t - 23 * H }, t), true); assert.equal(isNewLead({ firstIn: t - 25 * H }, t), false); assert.equal(isNewLead({}, t), false);
  const d = { ...deps, now: () => t,
    wa: async () => [["1", { name: "Old", lastIn: t - H, lastOut: t - 2 * H }], ["2", { name: "Fresh", lastIn: t - H, firstIn: t - 3 * H }]],
    ig: async () => [{ sid: "9", username: "newig", name: "NewIg", lastIn: t - 2 * H, firstIn: t - 2 * H }] };
  const all = (await callTool("list_chats", {}, d)).content[0].text;
  assert.match(all, /Fresh .*NEW, first wrote 3h ago/); assert.match(all, /NewIg .*NEW, first wrote 2h ago/); assert.doesNotMatch(all, /Old .*NEW/);
  assert.match(all, /New leads in the last 24 hours among these: 2/);
  const only = (await callTool("list_chats", { new_only: true }, d)).content[0].text;
  assert.match(only, /Fresh/); assert.match(only, /NewIg/); assert.doesNotMatch(only, /Old \|/);
  const { readFileSync } = await import("node:fs");
  assert.match(readFileSync(new URL("../lib/contacts.mjs", import.meta.url), "utf8"), /firstInFor\(prev, patch\)/); // WhatsApp store
  assert.match(readFileSync(new URL("../lib/igstate.mjs", import.meta.url), "utf8"), /firstInFor\(prev, patch\)/); // Instagram store
});

test("L83: offer_call_times sends real calendar times to an Instagram lead and hands the chat back to the agent, so the pick is booked", async () => {
  const sent = [];
  const w = { ...deps, offerTimes: async (f, x) => { sent.push([f.name, x.note]); return { ok: true, note: `Done. ${f.name} received 3 new times on Instagram.` }; } };
  const ok = await callTool("offer_call_times", { who: "@radhika", note: "Of course, there is no pressure." }, w);
  assert.match(ok.content[0].text, /^Done\. Radhika received 3 new times/);
  assert.deepEqual(sent, [["Radhika", "Of course, there is no pressure."]]);
  const wa = await callTool("offer_call_times", { who: "Asha" }, w); // a WhatsApp chat: the agent offers times itself there
  assert.equal(wa.isError, true);
  assert.equal((await callTool("offer_call_times", { who: "a" }, w)).isError, true, "an unclear name sends nothing");
  const refused = await callTool("offer_call_times", { who: "@radhika" }, { ...deps, offerTimes: async () => ({ ok: false, why: "they already have a booked call" }) });
  assert.equal(refused.isError, true); assert.match(refused.content[0].text, /^Not sent to Radhika/);
  assert.match((await callTool("offer_call_times", { who: "@radhika" }, deps)).content[0].text, /not available/i);
  // the real thing: the same function the owner uses on WhatsApp ("agent, offer times to ..."), which moves the chat to the time-choosing step and clears the hand-over
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../lib/operatordeps.mjs", import.meta.url), "utf8");
  assert.match(src, /stage: "slots", slots, tries: 0, chosen: undefined \}, esc: false/);
  assert.match(readFileSync(new URL("../netlify/functions/operator-mcp.mjs", import.meta.url), "utf8"), /ownerDeps\.reofferTimes\(m, \{ note/);
});

test("Rupali: a message sent by hand to a chat the agent handed over says the agent is still off", async () => {
  const mk = (c) => ({ ...deps, find: async () => [{ channel: "Instagram", id: "9", name: "Rupali", c }], sendTo: async (f, t) => ({ ok: true, text: t }) });
  const off = (await callTool("send_message", { who: "@rupali", text: "Hello" }, mk({ esc: true }))).content[0].text;
  assert.match(off, /^Sent to Rupali/);
  assert.match(off, /NOTE: the agent is still OFF for this chat \(agent handed to a person\)/);
  assert.match(off, /resume_agent/);
  const held = (await callTool("send_message", { who: "@rupali", text: "Hello" }, mk({ hold: true }))).content[0].text;
  assert.match(held, /NOTE: the agent is still OFF/);
  // an ordinary chat, or one the team is writing in, gets no note
  assert.doesNotMatch((await callTool("send_message", { who: "@rupali", text: "Hello" }, mk({}))).content[0].text, /NOTE/);
  assert.doesNotMatch((await callTool("send_message", { who: "@rupali", text: "Hello" }, mk({ esc: true, humanSpoke: true }))).content[0].text, /NOTE/);
});

test("operator connector: the offer can be shown, set and cleared (L136); setting it sends nothing and is marked as a write", async () => {
  let held = null;
  const d = { ...deps, offer: { get: async () => held, set: async (i) => (i.text.length < 20 ? { ok: false, why: "too short" } : (held = { text: i.text, when: i.when }, { ok: true, offer: held })), clear: async () => { const had = Boolean(held); held = null; return { ok: true, had }; } } };
  assert.match((await callTool("show_offer", {}, d)).content[0].text, /No offer is set/);
  const set = await callTool("set_offer", { text: "A heritage haveli with rooms and tents, shared in full on a call with our Founders.", when: "asks about a venue or a haveli" }, d);
  assert.ok(!set.isError); assert.match(set.content[0].text, /Applies to: asks about a venue or a haveli/);
  assert.match((await callTool("show_offer", {}, d)).content[0].text, /heritage haveli/);
  assert.equal((await callTool("set_offer", { text: "short", when: "asks about venues" }, d)).isError, true);
  assert.match((await callTool("clear_offer", {}, d)).content[0].text, /stopped sharing/);
  assert.match((await callTool("clear_offer", {}, d)).content[0].text, /no offer/i);
  assert.equal(MCP_TOOLS.find((t) => t.name === "set_offer").annotations.readOnlyHint, false);
  assert.equal(MCP_TOOLS.find((t) => t.name === "clear_offer").annotations.readOnlyHint, false);
});

test("Shreeya (L145): an Instagram lead is found by id even when the capped list has dropped them", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../netlify/functions/operator-mcp.mjs", import.meta.url), "utf8");
  // The list is capped at 600 records in key order, so the newest leads fall outside it: a sid is fetched on its own first.
  const direct = src.indexOf("await getIg(q)"), listed = src.indexOf("listIgContacts(600");
  assert.ok(direct > 0, "the lookup must fetch an Instagram lead by sid");
  assert.ok(direct < listed, "and it must do so before falling back to the capped list");
  assert.match(src, /import \{ listIgContacts, saveIg, getIg \}/);
  assert.match(src, /\/\^\\d\{6,\}\$\/\.test\(q\)/, "only an id is looked up this way, never a name");
});
