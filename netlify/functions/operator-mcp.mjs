import { withChat } from "../../lib/readgate.mjs";
import { handleRpc, keyOk } from "../../lib/mcpops.mjs";
import { flowerOnce } from "../../lib/understand.mjs";
import { listContacts, saveContact } from "../../lib/contacts.mjs";
import { listIgContacts, saveIg, getIg } from "../../lib/igstate.mjs";
import { extractPhone } from "../../lib/phone.mjs";
import { newState } from "../../lib/qualify.mjs";
import { upsertInstagramLead } from "../../lib/sheet.mjs";
import { ownerDeps, igRead } from "../../lib/operatordeps.mjs";
import { previewText } from "../../lib/catchup.mjs";
import { safeReply } from "../../lib/operator.mjs";
import { withSendLock } from "../../lib/sendlock.mjs";
import { listInstagramChats, probeInstagramSend, igApiOn } from "../../lib/igapi.mjs";
import { reportText } from "../../lib/idbackfill.mjs";
import { WA_ASKED_NOTE } from "../../lib/leadfields.mjs";
import { getStore } from "@netlify/blobs";

// The operator as a connector (L73). Add in Claude: Settings > Connectors > Add custom connector, address
//   https://<site>.netlify.app/.netlify/functions/operator-mcp?key=<OPERATOR_MCP_KEY>
// OPERATOR_MCP_KEY must be set in Netlify (16+ characters); without it this answers 503.
// Read tools, and (L75) write tools: catch_up_send, send_message, answer_lead, pause_agent, resume_agent. Every send is read first and gated (ownerDeps.send / sendIg / answerLast).
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const last10 = (v) => String(v || "").replace(/\D/g, "").slice(-10);

const deps = {
  wa: () => listContacts(),
  ig: () => listIgContacts(),
  find: async (who) => {
    const q = String(who || "").trim().replace(/^@/, "").replace(/^ig:/, "").toLowerCase();
    if (!q) return [];
    const digits = q.replace(/\D/g, "");
    const out = [];
    // L145 (Shreeya): the Instagram list stops at 600 records in key order, not by when they last wrote, so the newest leads
    // fall outside it and the owner cannot read, pause or even see the chat that is live right now. A sid is fetched directly.
    if (/^\d{6,}$/.test(q)) {
      const one = await getIg(q).catch(() => null);
      if (one) return [{ channel: "Instagram", id: q, name: one.name || (one.username ? `@${one.username}` : ""), c: one }];
    }
    const [wa, ig] = await Promise.all([listContacts(), listIgContacts(600, { all: true })]); // both lists at once (L100)
    for (const [id, c] of wa) if ((digits.length >= 7 && last10(id) === digits.slice(-10)) || (digits.length < 7 && String(c.name || "").toLowerCase().includes(q))) out.push({ channel: "WhatsApp", id, name: c.name || "", c });
    for (const c of ig) if (c.sid === q || String(c.username || "").toLowerCase() === q || (digits.length < 7 && String(c.name || "").toLowerCase().includes(q))) out.push({ channel: "Instagram", id: c.sid, name: c.name || (c.username ? `@${c.username}` : ""), c });
    return out;
  },
  read: (channel, id, c) => igRead(channel, id, c),
  startCatchUp: async (scope) => {
    const origin = process.env.URL || process.env.DEPLOY_PRIME_URL || process.env.DEPLOY_URL;
    if (!origin) return { ok: false, why: "the site address is not known here" };
    const st = getStore("wa-agent");
    await st.setJSON("catchup:status", { state: "running", startedAt: Date.now(), scope });
    const res = await fetch(`${origin}/.netlify/functions/catchup-background?key=${encodeURIComponent(process.env.WEBHOOK_SECRET || "")}&scope=${scope}`, { method: "POST" });
    if (!res.ok) { await st.setJSON("catchup:status", { state: "failed", startedAt: Date.now() }); return { ok: false, why: `the review job answered ${res.status}` }; }
    return { ok: true };
  },
  // L104: test the Instagram link and give every saved lead a permanent identity. Neither sends anything to a lead.
  checkInstagram: async () => {
    if (!igApiOn()) return "INSTAGRAM_ACCESS_TOKEN is not set, so Instagram chats cannot be read or sent through Meta.";
    const [seen, probe] = await Promise.all([listInstagramChats({ budgetMs: 15_000, maxPages: 2 }), probeInstagramSend()]);
    const lines = [`Connection: ${seen.ok ? `reads work (account @${seen.owner || "?"}, ${seen.chats.length} chats on the first ${seen.pages} page${seen.pages === 1 ? "" : "s"})` : "could NOT read the list of chats"}.`];
    lines.push(probe.verdict === "permission-ok" ? `Sending: the connection looks allowed to send (Meta only refused the made-up recipient: code ${probe.code}). This is a strong sign, not a proof; the first real message is the proof.`
      : probe.verdict === "no-permission" ? `Sending: NOT allowed. Meta says: ${probe.note} (code ${probe.code}). The Meta app needs the messaging permission before the fallback can work.`
      : `Sending: unclear. Meta said: ${probe.note || "nothing useful"}${probe.code ? ` (code ${probe.code})` : ""}.`);
    lines.push("Nothing was sent to anyone.");
    return lines.join("\n");
  },
  startIdBackfill: async (apply) => {
    const origin = process.env.URL || process.env.DEPLOY_PRIME_URL || process.env.DEPLOY_URL;
    if (!origin) return { ok: false, why: "the site address is not known here" };
    const st = getStore("wa-agent");
    await st.setJSON("idbackfill:status", { state: "running", startedAt: Date.now(), apply });
    const res = await fetch(`${origin}/.netlify/functions/idbackfill-background?key=${encodeURIComponent(process.env.WEBHOOK_SECRET || "")}&apply=${apply ? "1" : "0"}`, { method: "POST" });
    if (!res.ok) { await st.setJSON("idbackfill:status", { state: "failed", startedAt: Date.now(), why: `the job answered ${res.status}` }); return { ok: false, why: `the job answered ${res.status}` }; }
    return { ok: true };
  },
  idBackfillState: async () => {
    const st = getStore("wa-agent");
    const [status, report] = await Promise.all([st.get("idbackfill:status", { type: "json" }).catch(() => null), st.get("idbackfill:report", { type: "json" }).catch(() => null)]);
    return { status, text: report ? reportText(report) : "" };
  },
  // The send runs in a background function (it takes longer than a web request may), and its result is stored for catch_up_send_status.
  sendCatchUp: async (plan, skip) => {
    const origin = process.env.URL || process.env.DEPLOY_PRIME_URL || process.env.DEPLOY_URL;
    if (!origin) return { ok: false, why: "the site address is not known here" };
    const st = getStore("wa-agent");
    await st.setJSON("catchup:send", { state: "running", startedAt: Date.now() });
    const res = await fetch(`${origin}/.netlify/functions/catchup-send-background?key=${encodeURIComponent(process.env.WEBHOOK_SECRET || "")}&skip=${encodeURIComponent(JSON.stringify(skip.slice(0, 30)))}`, { method: "POST" });
    if (!res.ok) { await st.setJSON("catchup:send", { state: "failed", startedAt: Date.now(), text: `The send job answered ${res.status}; nothing was sent.` }); return { ok: false, why: `the send job answered ${res.status}` }; }
    return { ok: true };
  },
  catchUpSendState: () => getStore("wa-agent").get("catchup:send", { type: "json" }).catch(() => null),
  // Times from the real calendar, sent on Instagram, and the chat goes back to the agent so that the lead's pick is booked by it (Rishabh, L83).
  offerTimes: async (f, extra = {}) => {
    const q = f.c?.q || {};
    if (q.callBooked?.eventId) return { ok: false, why: `they already have a booked call (${q.callBooked.label || "time confirmed"})` };
    const m = { sid: f.id, name: f.name, username: f.c?.username, number: q.fields?.number, q };
    return withSendLock(`mcpsend:Instagram:${f.id}`, 5 * 60_000, async () => {
      const r = await ownerDeps.reofferTimes(m, { note: extra.note || "" });
      return { ok: true, note: r?.note || "Done. The times were sent." };
    });
  },
  answerLead: (waId) => ownerDeps.answerLast(waId),
  setPaused: (f, paused) => ownerDeps.setPaused(f, paused),
  backToQuestions: async (f) => {
    const q = f.c?.q;
    if (!q) return { ok: false, why: "the agent holds no questions for this lead" };
    if (q.callBooked) return { ok: false, why: "a call is already booked" };
    const nq = { ...q, stage: "asking", slots: [], chosen: undefined, asked: null, tries: 0 };
    if (f.channel === "WhatsApp") await saveContact(f.id, { q: nq }); else await saveIg(f.id, { q: nq });
    return { ok: true };
  },
  offer: ownerDeps.offer, bookedCalls: ownerDeps.findBookedCalls,
  // L106: the number a lead gave in the chat is kept for her (she may hold no questions yet, as a lead who only got the welcome). Sends nothing.
  saveNumber: async (f, raw, { whatsapp = false } = {}) => {
    const ph = extractPhone(raw);
    if (ph.status !== "ok") return { ok: false, why: "that is not a phone number I can read" };
    const c = f.c || {};
    const have = c.q?.fields?.number;
    const real = have && !/^(pending|shared in this chat|not shared)$/i.test(String(have));
    // Marking her as asking for WhatsApp (L109) may repeat the number we already hold; a different number is never overwritten.
    if (real && !(whatsapp && String(have).replace(/\D/g, "") === ph.number)) return { ok: false, why: `a number is already saved (${have})` };
    const number = `+${ph.number}`;
    let q = c.q ? { ...c.q, fields: { ...c.q.fields, number } } : { ...newState({ number }, "Instagram", "instagram"), greeted: true, notes: "Number saved by the owner" };
    if (whatsapp && !String(q.notes || "").includes(WA_ASKED_NOTE)) q = { ...q, notes: [q.notes, WA_ASKED_NOTE].filter(Boolean).join(" / ").slice(0, 400) };
    await saveIg(f.id, { q, greeted: true });
    await upsertInstagramLead(f.id, f.name || (c.username ? `@${c.username}` : f.id), q, { notes: q.notes, lastMsg: "(number saved by the owner)" });
    return { ok: true, number };
  },
  // One message in the owner's words: the same safety rules as an order from WhatsApp, a closed window refused, and one message per lead every five minutes.
  sendTo: async (f, text) => {
    const v = safeReply(flowerOnce(text, f.c)); // L185: no flower right after one of ours
    if (!v.ok) return { ok: false, why: `it breaks a safety rule (${v.why}). Give me the wording that should go instead.` };
    return withSendLock(`mcpsend:${f.channel}:${f.id}`, 5 * 60_000, async () => {
      if (f.channel === "WhatsApp") {
        if (await ownerDeps.windowClosed(f.id)) return { ok: false, why: "their 24-hour WhatsApp window has closed, so a free message cannot be sent (a template is needed)" };
        await ownerDeps.send(f.id, v.text, { ordered: true });
        await saveContact(f.id, { ownerSentAt: Date.now() }).catch(() => {}); // L181: the owner's message is the last word; no follow-up chases it
        return { ok: true, text: v.text };
      }
      const r = await ownerDeps.sendIg(f.id, v.text, { purpose: "a message the owner ordered from Claude", c: f.c, name: f.name });
      if (r.ok) await saveIg(f.id, { ownerSentAt: Date.now() }).catch(() => {}); // L181
      return r.ok ? { ok: true, text: v.text } : r;
    });
  },
  catchUpState: async () => {
    const st = getStore("wa-agent");
    const [status, plan] = await Promise.all([st.get("catchup:status", { type: "json" }).catch(() => null), ownerDeps.catchUp.load()]);
    return { status, plan, text: plan ? previewText(plan) : "" };
  },
};

export default (req) => withChat(async () => {
  const url = new URL(req.url);
  const bearer = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const want = process.env.OPERATOR_MCP_KEY;
  if (!want) return new Response("not set up", { status: 503 });
  if (!keyOk(url.searchParams.get("key") || bearer, want)) return new Response("forbidden", { status: 403 });
  if (req.method !== "POST") return new Response("POST only", { status: 405, headers: { allow: "POST" } });
  let msg;
  try { msg = await req.json(); } catch { return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400); }
  if (Array.isArray(msg)) { const out = (await Promise.all(msg.map((m) => handleRpc(m, deps)))).filter(Boolean); return out.length ? json(out) : new Response(null, { status: 202 }); }
  const out = await handleRpc(msg, deps);
  return out ? json(out) : new Response(null, { status: 202 });
});
