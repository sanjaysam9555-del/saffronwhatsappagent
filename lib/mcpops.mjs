// The operator as a connector Claude can use ("agent" tools without texting from WhatsApp). Speaks MCP over plain JSON-RPC (one POST, one answer).
// L73 began read-only; L75 adds the write tools the owner asked for (send the approved catch-up, send one message, answer a lead, pause or resume the agent).
// Every write goes through the same gate as the WhatsApp orders (the chat is read and handed to Claude first, lib/presend.mjs), is marked as a write so the client asks the owner before each call,
// and is limited to one message per lead every few minutes.
// The tools are thin on purpose: Claude does the thinking in the chat with the owner; the safety checks stay in the code behind the tools.
import { timingSafeEqual } from "node:crypto";
import { replay, markSenders } from "./decide.mjs";
import { isNewLead } from "./firstin.mjs";
import { offerSummary } from "./offer.mjs";

export const PROTOCOL = "2025-03-26";
const obj = (properties = {}, required = []) => ({ type: "object", properties, required });
const str = (description) => ({ type: "string", description });

const READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true };
export const MCP_TOOLS = [
  { name: "list_chats", annotations: READ, description: "List the chats the agent knows on WhatsApp and Instagram, newest first, with who spoke last, the agent's flags (needs a person, team is in the chat, held, opted out) and NEW for a lead who first wrote in the last 24 hours (chats that were already known before first contact was tracked are never marked new). Use first to see what is waiting.", inputSchema: obj({ channel: { type: "string", enum: ["all", "whatsapp", "instagram"] }, waiting_only: { type: "boolean", description: "Only chats where the lead wrote last and nothing has been sent since" }, new_only: { type: "boolean", description: "Only leads who first wrote in the last 24 hours" }, limit: { type: "number", description: "At most this many (default 30, max 60)" } }) },
  { name: "read_chat", annotations: READ, description: "Read one chat in full (the real messages, oldest first) with what the agent has saved about the lead (stage, details, flags). Find the lead by name, @instagram handle or phone number.", inputSchema: obj({ who: str("Name, @handle or phone number"), messages: { type: "number", description: "How many recent messages (default 30, max 60)" } }, ["who"]) },
  { name: "catch_up_start", annotations: READ, description: "Start the catch-up review: the agent re-reads recent chats on both channels, finds the ones it handled badly or never answered, and drafts a corrective message for each. It takes a few minutes. Sends NOTHING. Then call catch_up_result.", inputSchema: obj({ channel: { type: "string", enum: ["all", "whatsapp", "instagram"] } }) },
  { name: "catch_up_result", annotations: READ, description: "The preview from catch_up_start: who would be written to, what went wrong, the exact words, who is for the team. Says if it is still running.", inputSchema: obj() },
  { name: "catch_up_send_status", annotations: READ, description: "What the catch-up send did: who was sent and who was not, or that it is still running. Call a minute or two after catch_up_send.", inputSchema: obj() },
  { name: "catch_up_send", annotations: WRITE, description: "STARTS sending the drafts from the last catch-up preview to those leads (WhatsApp and Instagram); it runs in the background, so call catch_up_send_status afterwards. Call only after the owner has seen the preview and said to send; the owner may name people to leave out. Each chat is read again first; anyone who wrote since the preview, or was already sent, is skipped. The preview expires after 12 hours. Never call it twice for the same preview.", inputSchema: obj({ skip: { type: "array", items: { type: "string" }, description: "Names to leave out, as shown in the preview" } }) },
  { name: "check_instagram", annotations: READ, description: "Checks the Instagram connection without sending anything to anyone: who the connection belongs to, how many chats Meta shows, and whether the connection is allowed to send (Meta is asked to send to a recipient that cannot exist, so nothing can be delivered). Use it to test the Instagram link before relying on it.", inputSchema: obj() },
  { name: "backfill_ids", annotations: WRITE, description: "Gives every saved Instagram lead a permanent identity, so a lead whose ManyChat contact was deleted, or who renamed herself, is still recognised. Sends NOTHING to anyone. With apply false (the default) it only reports what it would do and writes nothing; with apply true it saves the identities. It runs in the background: call backfill_ids_result afterwards.", inputSchema: obj({ apply: { type: "boolean", description: "false (default): report only. true: save the identities." } }) },
  { name: "backfill_ids_result", annotations: READ, description: "What the last backfill_ids found or did: who was matched, who was not found, who is saved twice. Says if it is still running.", inputSchema: obj() },
  { name: "save_number", annotations: WRITE, description: "Saves a phone number for an Instagram lead who gave it in the chat but has none saved (for example a lead who only got the welcome, so the agent holds no questions for her). Also puts her in the sheet. Sends NOTHING. Refused if a number is already saved. With whatsapp true (the lead asked to connect on WhatsApp) the same number may already be saved, and she is marked so the agent starts the WhatsApp chat itself with the approved template (within 10 am to 8 pm, within a few minutes).", inputSchema: obj({ who: str("Name or @handle"), number: str("The phone number as the lead wrote it"), whatsapp: { type: "boolean", description: "true when the lead asked to connect on WhatsApp: the agent then starts the WhatsApp chat with the approved template" } }, ["who", "number"]) },
  { name: "send_message", annotations: WRITE, description: "SENDS one message to one lead now, in the owner's words (or words the owner approved). Refused if it states a price, a promise or a link that is not ours, if their 24-hour window has closed, or if we messaged them in the last few minutes. The chat is read first.", inputSchema: obj({ who: str("Name, @handle or phone number"), text: str("The exact message to send") }, ["who", "text"]) },
  { name: "offer_call_times", annotations: WRITE, description: "SENDS an Instagram lead the next open times for a call with the Founders (taken from the real calendar) and hands the chat back to the agent, so that when the lead picks a number the agent books the call itself and sends the confirmation. Use this, never send_message with a list of times, because typed times are not booked when the lead replies. Refused if the lead already has a booked call, if their 24-hour window has closed, or if we messaged them in the last few minutes. The optional note is one plain sentence said before the times.", inputSchema: obj({ who: str("Name, @handle or phone number"), note: str("One short plain sentence to say before the times, for example: Of course, there is no pressure.") }, ["who"]) },
  { name: "answer_lead", annotations: WRITE, description: "Releases a WhatsApp chat the agent was holding and lets the agent answer the lead's last unanswered message itself (read first, with the published facts). Refused if the last message is ours or a person on the team has written.", inputSchema: obj({ who: str("Name or phone number") }, ["who"]) },
  { name: "show_offer", annotations: READ, description: "Shows the offer the agent is sharing with leads right now (for example the venue the ads are about): the exact words, and who it applies to. Nothing is set when none is shown.", inputSchema: obj() },
  { name: "set_offer", annotations: WRITE, description: "Sets the offer we are advertising now, replacing the previous one, from the next message on. text = the exact words the agent shares with a lead (the owner's facts and figures, nothing added; do not name the place unless the owner wants it). when = who it applies to, in plain words, for example: asks about a venue or a haveli, or is looking in or around Jaipur. Sends nothing to anyone now. Show the owner the words and get a yes before calling.", inputSchema: obj({ text: str("The exact words to share"), when: str("Who it applies to, in plain words") }, ["text", "when"]) },
  { name: "clear_offer", annotations: WRITE, description: "Stops sharing the current offer (the ad is over or changed). The agent carries on as usual. Sends nothing.", inputSchema: obj() },
  { name: "preview_decisions", annotations: READ, description: "INTERNAL CHECK, sends nothing and changes nothing: replays a real chat and shows, at each point where the lead had written, what the agent would send if Claude decided first from the whole chat (its reading, the action it picks, the exact words), next to what was actually sent.", inputSchema: obj({ who: str("Name, @handle, phone number or Instagram id"), turns: { type: "number", description: "How many of the lead's last turns to replay (default 6, max 8)" } }, ["who"]) },
  { name: "pause_agent", annotations: WRITE, description: "Stops the agent answering a lead (a person will handle them). Sends nothing.", inputSchema: obj({ who: str("Name, @handle or phone number") }, ["who"]) },
  { name: "resume_agent", annotations: WRITE, description: "Lets the agent answer a lead again. Sends nothing.", inputSchema: obj({ who: str("Name, @handle or phone number") }, ["who"]) },
  { name: "back_to_questions", annotations: WRITE, description: "Takes back call times we offered (when the owner unsent them) and puts the chat back to collecting the lead's details, keeping what we know. Sends nothing; the agent answers the lead's next message as a detail, not a time.", inputSchema: obj({ who: str("Name, @handle or phone number") }, ["who"]) },
];

const text = (t, isError = false) => ({ content: [{ type: "text", text: String(t) }], ...(isError ? { isError: true } : {}) });
const clip = (s, n = 400) => String(s ?? "").slice(0, n);
const ago = (t, now) => { if (!t) return "never"; const h = Math.round((now - t) / 3600_000); return h < 1 ? "under an hour ago" : h < 48 ? `${h}h ago` : `${Math.round(h / 24)}d ago`; };

export const flagsOf = (c = {}) => [c.dnc && "opted out", (c.hold || c.skip) && "held", c.humanSpoke && "team is in the chat", c.esc && !c.humanSpoke && "agent handed to a person", c.kind === "vendor" && "vendor", c.q?.stage && `stage ${c.q.stage}`].filter(Boolean);

// One lead from a name, handle or number: { f } or { err } (a message ready to give back).
async function resolveOne(who, deps) {
  const found = await deps.find(String(who || ""));
  if (!found.length) return { err: `I could not find "${clip(who, 40)}". Try the phone number with country code, or the @handle.` };
  if (found.length > 1) return { err: `More than one match for "${clip(who, 40)}": ${found.slice(0, 6).map((f) => `${f.name || "no name"} (${f.channel} ${f.channel === "WhatsApp" ? "+" + f.id : f.id})`).join(", ")}. Which one?` };
  return { f: found[0] };
}
const labelOf = (f) => `${f.name || "(no name)"} (${f.channel === "WhatsApp" ? "+" + f.id : f.id})`;

// deps: { wa(): [[id, c]], ig(): [{sid, ...c}], find(who): [{channel,id,name,c}], read(channel,id,c): msgs|null, startCatchUp(scope), catchUpState(): {status, plan}, now() }
export async function callTool(name, args = {}, deps) {
  const now = deps.now ? deps.now() : Date.now();
  if (name === "list_chats") {
    const scope = ["whatsapp", "instagram"].includes(args.channel) ? args.channel : "all";
    const rows = [];
    if (scope !== "instagram") for (const [id, c] of await deps.wa()) rows.push({ channel: "WhatsApp", id: `+${id}`, name: c.name || "", c });
    if (scope !== "whatsapp") for (const c of await deps.ig()) rows.push({ channel: "Instagram", id: c.username ? `@${c.username}` : `ig:${c.sid}`, name: c.name || "", c });
    const waiting = (c) => (c.lastIn || 0) > (c.lastOut || 0);
    const list = rows.filter((r) => r.c.lastIn).filter((r) => !args.waiting_only || waiting(r.c)).filter((r) => !args.new_only || isNewLead(r.c, now)).sort((a, b) => b.c.lastIn - a.c.lastIn).slice(0, Math.min(Number(args.limit) || 30, 60));
    if (!list.length) return text("No chats match.");
    return text(list.map((r) => `${r.name || "(no name)"} | ${r.channel} ${r.id} | lead wrote ${ago(r.c.lastIn, now)}, we wrote ${ago(r.c.lastOut, now)} | ${waiting(r.c) ? "WAITING for us" : "we spoke last"}${isNewLead(r.c, now) ? " | NEW, first wrote " + ago(r.c.firstIn, now) : ""}${flagsOf(r.c).length ? " | " + flagsOf(r.c).join(", ") : ""}`).join("\n") + `\n\nNew leads in the last 24 hours among these: ${list.filter((r) => isNewLead(r.c, now)).length}. Chats the agent already knew before first contact was tracked are not counted as new.`);
  }
  if (name === "read_chat") {
    const one = await resolveOne(args.who, deps);
    if (one.err) return text(one.err, true);
    const f = one.f;
    const msgs = await deps.read(f.channel, f.id, f.c);
    if (!Array.isArray(msgs) || !msgs.length) return text(`I could not read the chat with ${f.name || f.id} just now.`, true);
    const n = Math.min(Number(args.messages) || 30, 60);
    const body = msgs.slice(-n).map((m) => `${m.from === "customer" ? "THEM" : "US"}${m.t ? " [" + new Date(m.t).toISOString().slice(0, 16).replace("T", " ") + " UTC]" : ""}: ${clip(m.text, 600)}`).join("\n");
    const fields = Object.entries(f.c.q?.fields || {}).filter(([, v]) => v && v !== "Pending").map(([k, v]) => `${k}=${clip(v, 60)}`).join(", ");
    return text(`${f.name || "(no name)"} | ${f.channel} ${f.channel === "WhatsApp" ? "+" + f.id : f.id}\nLead last wrote ${ago(f.c.lastIn, now)}; we last wrote ${ago(f.c.lastOut, now)}.\nFlags: ${flagsOf(f.c).join(", ") || "none"}\nSaved details: ${fields || "none"}\n\n${body}`);
  }
  if (name === "check_instagram") {
    if (!deps.checkInstagram) return text("The Instagram check is not available here.", true);
    return text(await deps.checkInstagram());
  }
  if (name === "backfill_ids") {
    const apply = args.apply === true;
    const r = await deps.startIdBackfill(apply);
    return text(r.ok ? `Started${apply ? " (saving the identities)" : " as a preview (nothing is saved)"}. It sends nothing to anyone. Call backfill_ids_result in a minute or two.` : `Could not start: ${r.why}`, !r.ok);
  }
  if (name === "backfill_ids_result") {
    const s = await deps.idBackfillState();
    if (s.status?.state === "running" && Date.now() - s.status.startedAt < 20 * 60_000) return text("Still running. Ask again in a minute or two.");
    if (s.status?.state === "failed") return text(`The backfill failed: ${s.status.why || "unknown reason"}. Nothing was sent.`, true);
    return text(s.text || "No backfill has been run yet. Call backfill_ids first.");
  }
  if (name === "catch_up_start") {
    const scope = ["whatsapp", "instagram"].includes(args.channel) ? args.channel : "all";
    const r = await deps.startCatchUp(scope);
    return text(r.ok ? "Started. The agent is re-reading the chats; this takes a few minutes. Nothing is sent. Call catch_up_result in a few minutes." : `Could not start: ${r.why}`, !r.ok);
  }
  if (name === "catch_up_result") {
    const s = await deps.catchUpState();
    if (s.status?.state === "running" && Date.now() - s.status.startedAt < 20 * 60_000) return text("Still running. Ask again in a minute or two.");
    if (!s.plan) return text("There is no preview yet. Call catch_up_start first.");
    return text(`Preview made ${ago(s.plan.at, now)}.\n\n${s.text}\n\n(Nothing has been sent. To send these, the owner says so and you call catch_up_send, naming anyone to skip.)`);
  }
  // ---- The write tools. Each is a thin call into the same checked paths the WhatsApp orders use (lib/operatordeps.mjs); the client asks the owner before each call.
  if (name === "catch_up_send") {
    const plan = await deps.catchUpState().then((x) => x.plan);
    if (!plan?.items?.some((i) => i.kind === "send")) return text("There is no preview with messages to send. Call catch_up_start, then catch_up_result, and show the owner the drafts first.", true);
    if (Date.now() - plan.at > 12 * 3600_000) return text("The preview is more than 12 hours old, so nothing was sent. Run catch_up_start again.", true);
    const running = (await deps.catchUpSendState())?.state === "running" && Date.now() - (await deps.catchUpSendState()).startedAt < 15 * 60_000;
    if (running) return text("A send is already running. Call catch_up_send_status for what it has done.", true);
    const r = await deps.sendCatchUp(plan, Array.isArray(args.skip) ? args.skip.map(String) : []);
    return text(r.ok ? "Started. It runs in the background and each chat is read first. Call catch_up_send_status in a minute or two." : `Could not start: ${r.why}`, !r.ok);
  }
  if (name === "catch_up_send_status") {
    const st = await deps.catchUpSendState();
    if (!st) return text("No send has been started.");
    if (st.state === "running") return text(Date.now() - st.startedAt < 15 * 60_000 ? "Still running. Ask again in a minute." : "It started more than 15 minutes ago and has not reported back. Check the chats before running it again; anyone already sent is skipped.");
    return text(st.text || `The send ${st.state}.`, st.state === "failed");
  }
  if (name === "send_message") {
    const one = await resolveOne(args.who, deps);
    if (one.err) return text(one.err, true);
    const r = await deps.sendTo(one.f, String(args.text || ""));
    // A chat the agent handed to a person stays silent after our message: their reply gets no answer (Rupali, L95). Say so, every time.
    const off = r.ok && (one.f.c?.esc || one.f.c?.hold || one.f.c?.skip) && !one.f.c?.humanSpoke;
    const warn = off ? "\n\nNOTE: the agent is still OFF for this chat (" + flagsOf(one.f.c).filter((x) => /held|handed/.test(x)).join(", ") + "), so it will not answer their reply. Tell the owner, and call resume_agent (or offer_call_times if this is about call times) unless the team is taking the chat." : "";
    return text(r.ok ? `Sent to ${labelOf(one.f)}:\n\n${r.text}${warn}` : `Not sent to ${labelOf(one.f)}: ${r.why}`, !r.ok);
  }
  if (name === "offer_call_times") {
    const one = await resolveOne(args.who, deps);
    if (one.err) return text(one.err, true);
    if (one.f.channel !== "Instagram") return text("offer_call_times is for Instagram chats. On WhatsApp the agent offers times itself while it asks its questions.", true);
    if (!deps.offerTimes) return text("Offering times is not available here.", true);
    const r = await deps.offerTimes(one.f, { note: clip(args.note, 300) });
    return text(r.ok ? r.note : `Not sent to ${labelOf(one.f)}: ${r.why}`, !r.ok);
  }
  if (name === "answer_lead") {
    const one = await resolveOne(args.who, deps);
    if (one.err) return text(one.err, true);
    if (one.f.channel !== "WhatsApp") return text("answer_lead works for WhatsApp chats. For an Instagram chat, use send_message with the words, or catch_up_start.", true);
    const r = await deps.answerLead(one.f.id);
    return text(r.ok ? `${labelOf(one.f)} is released and the agent is answering their message now (it reads the chat first).${r.reopened ? " Their window had closed, so the approved check-in message went instead." : ""}` : `Not done for ${labelOf(one.f)}: ${r.why}`, !r.ok);
  }
  if (name === "save_number") {
    const one = await resolveOne(args.who, deps);
    if (one.err) return text(one.err, true);
    if (one.f.channel !== "Instagram") return text("save_number is for Instagram chats. A WhatsApp chat already has the number.", true);
    if (!deps.saveNumber) return text("Saving a number is not available here.", true);
    const r = await deps.saveNumber(one.f, String(args.number || ""), { whatsapp: args.whatsapp === true });
    return text(r.ok ? `Saved ${r.number} for ${labelOf(one.f)}.${args.whatsapp === true ? " She is marked as asking for WhatsApp: the agent will start that chat itself shortly (10 am to 8 pm)." : ""} Nothing was sent now.` : `Not saved for ${labelOf(one.f)}: ${r.why}`, !r.ok);
  }
  if (name === "show_offer" || name === "set_offer" || name === "clear_offer") {
    if (!deps.offer) return text("The offer setting is not available here.", true);
    if (name === "show_offer") return text(offerSummary(await deps.offer.get()));
    if (name === "clear_offer") { const r = await deps.offer.clear(); return text(r.had ? "The agent has stopped sharing the offer and carries on as usual." : "There was no offer set."); }
    const r = await deps.offer.set({ text: args.text, when: args.when });
    return text(r.ok ? `Saved. From the next message the agent shares exactly this with leads it applies to:\n\n${r.offer.text}\n\nApplies to: ${r.offer.when}` : `Not saved: ${r.why}.`, !r.ok);
  }
  if (name === "preview_decisions") {
    const one = await resolveOne(args.who, deps);
    if (one.err) return text(one.err, true);
    const f = one.f;
    const msgs = await deps.read(f.channel, f.id, f.c);
    if (!Array.isArray(msgs) || !msgs.length) return text(`I could not read the chat with ${f.name || f.id} just now.`, true);
    // What our records say about them, as standing only (never their answers, which the replay must find in the chat itself).
    const cb = f.c.q?.callBooked;
    // A call booked on the other channel is in the agent's call records, not on this contact (Vidushi booked on Instagram and wrote on WhatsApp).
    const onFile = !cb?.label && f.channel === "WhatsApp" && deps.bookedCalls ? (await deps.bookedCalls(f.id).catch(() => []))[0] : null;
    const standing = [f.c.client && "an existing client", cb?.label && `a call with our Founders is booked for ${cb.label}`, onFile?.label && `a call with our Founders was booked for ${onFile.label}`, f.c.humanSpoke && "a person from our team has been handling this chat", f.c.kind === "vendor" && "a vendor, not a lead"].filter(Boolean).join("; ");
    const rows = await replay({ channel: f.channel, name: f.name || "", standing, history: markSenders(msgs.slice(-60), f.c.sentLog || []), offer: deps.offer ? await deps.offer.get().catch(() => null) : null, turns: Number(args.turns) || 6, earlier: Boolean(f.c.lastOut && msgs[0]?.t && f.c.lastIn && (f.c.agentSends?.[0] || f.c.lastOut) < msgs[0].t) || msgs.length >= 50 });
    const show = rows.map((r, i) => [`TURN ${i + 1}`, `THEM: ${r.them.join(" | ")}`, `WAS SENT: ${r.was.length ? r.was.join(" || ") : "(nothing)"}`,
      r.failed ? `NOW: no decision came back for this turn (${r.failed}).` : `CLAUDE READ: ${r.read} (call: ${r.call})\nCHOSE: ${r.plan.join(" + ")}${r.notes?.length ? `\nCODE REFUSED: ${r.notes.join("; ")}` : ""}${r.handover ? "\nAND: the team is told" : ""}\nWOULD SEND:\n${r.text}`].join("\n")).join("\n\n----------\n\n");
    return text(`${labelOf(f)} — replay only, nothing sent.\n\n${show}`);
  }
  // L183 (Gurpreet): the owner unsent the times we offered; the chat goes back to the questions so her next reply is read as a detail.
  if (name === "back_to_questions") {
    const one = await resolveOne(args.who, deps);
    if (one.err) return text(one.err, true);
    if (!deps.backToQuestions) return text("Not available here.", true);
    const r = await deps.backToQuestions(one.f);
    return text(r.ok ? `${labelOf(one.f)} is back to the questions (no times on offer). Nothing was sent.` : `Not changed: ${r.why}`, !r.ok);
  }
  if (name === "pause_agent" || name === "resume_agent") {
    const one = await resolveOne(args.who, deps);
    if (one.err) return text(one.err, true);
    await deps.setPaused(one.f, name === "pause_agent");
    return text(name === "pause_agent" ? `The agent will stay out of the chat with ${labelOf(one.f)}.` : `The agent will answer ${labelOf(one.f)} again.`);
  }
  return text(`Unknown tool ${name}`, true);
}

// One JSON-RPC message in, the answer (or null for a notification) out.
export async function handleRpc(msg, deps) {
  const id = msg?.id;
  const reply = (result) => ({ jsonrpc: "2.0", id, result });
  const fail = (code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return fail(-32600, "Invalid request");
  if (id === undefined || String(msg.method).startsWith("notifications/")) return null;
  switch (msg.method) {
    case "initialize": return reply({ protocolVersion: PROTOCOL, capabilities: { tools: {} }, serverInfo: { name: "saffron-operator", version: "1.0.0" }, instructions: "Saffron Collective's lead agent. Read first (list_chats, read_chat, catch_up_start/result). Sending tools (catch_up_send, send_message, answer_lead) reach real leads: use them only when the owner has said to, after showing the exact words. Never send on your own initiative." });
    case "ping": return reply({});
    case "tools/list": return reply({ tools: MCP_TOOLS });
    case "tools/call": {
      const t = MCP_TOOLS.find((x) => x.name === msg.params?.name);
      if (!t) return fail(-32602, "Unknown tool");
      // A backstop (L99): Netlify cuts a request at 30 seconds and the client only sees Bad Gateway. Answer plainly before that. A send that is still running is
      // not stopped, so the answer says the outcome is unknown and to read the chat before sending again.
      const budget = deps.budgetMs ?? 24_000;
      let timer;
      const late = new Promise((resolve) => { timer = setTimeout(() => resolve(reply(text(`That took longer than ${Math.round(budget / 1000)} seconds, so I stopped waiting. ${t.annotations?.readOnlyHint ? "Nothing was changed. Try again." : "The outcome is unknown: read the chat with read_chat before trying again, so nothing goes twice."}`, true))), budget); });
      try { return await Promise.race([callTool(t.name, msg.params?.arguments || {}, deps).then(reply), late]); }
      catch (e) { return reply(text(`That did not work: ${clip(e.message, 200)}`, true)); }
      finally { clearTimeout(timer); }
    }
    default: return fail(-32601, "Method not found");
  }
}

// The key arrives in the address (?key=) because Claude's connector form takes only an address, or as a Bearer token. Compared in constant time.
export function keyOk(given, want) {
  const a = Buffer.from(String(given || "")), b = Buffer.from(String(want || ""));
  return b.length >= 16 && a.length === b.length && timingSafeEqual(a, b);
}
