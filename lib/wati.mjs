import { noteRead, assertContext } from "./readgate.mjs";
import { getContact, noteAgentSend } from "./contacts.mjs";
// Thin Wati client. Endpoints per https://docs.wati.io (v1 session + v2 template).
const base = () => process.env.WATI_BASE_URL?.replace(/\/$/, "");
const headers = () => ({
  Authorization: `Bearer ${process.env.WATI_API_TOKEN}`,
  "Content-Type": "application/json-patch+json",
});
const dry = () => process.env.DRY_RUN !== "false";

async function call(method, path, body) {
  if (dry()) {
    console.log(`[DRY_RUN] ${method} ${path}`, body ? JSON.stringify(body) : "");
    return { dryRun: true };
  }
  const res = await fetch(`${base()}${path}`, {
    method,
    headers: headers(),
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Wati ${res.status} ${path}: ${text.slice(0, 300)}`);
  try { return JSON.parse(text); } catch { return text; }
}

// Free-form reply. Only works inside the 24h window after the contact's last message.
export async function sendSessionMessage(waId, text) {
  assertContext(waId, "WhatsApp message"); // the one rule: the chat was read and Claude was given it (lib/readgate.mjs)
  const res = await call("POST", `/api/v1/sendSessionMessage/${waId}?messageText=${encodeURIComponent(text)}`);
  await noteAgentSend(waId, text, "message"); // L142: ours, in our words, so it is never read back as the lead or as a person
  return res;
}
// What a template says, for our own record: Wati keeps the body, so we keep the name we send it under and the details we filled in
// ("our call-reminder message — call_time: Sat 13 Dec, 3:00 PM"). Enough for the agent to know what it last said to this lead.
export function templateSummary(templateName, parameters, broadcastName = "") {
  const vals = Array.isArray(parameters)
    ? parameters.map((v, i) => [String(i + 1), v])
    : Object.entries(parameters || {});
  const detail = vals
    .filter(([name]) => !/^(first_name|full_name)$/i.test(name))
    .map(([name, value]) => `${name}: ${String(value).replace(/\s+/g, " ").trim()}`)
    .filter((x) => x.length < 120)
    .slice(0, 4)
    .join("; ");
  return `(our ${String(broadcastName || templateName).replace(/[_-]+/g, " ").trim()} message${detail ? ` — ${detail}` : ""})`;
}

// Pre-approved template. Needed to start a conversation outside the 24h window.
// parameters: { first_name: "Priya", event_date: "12 Dec" }. Wati templates use NAMED variables ({{first_name}}), and the
// names must match the template exactly. (An array is also accepted and sent as numbered variables 1, 2, ...)
export async function sendTemplateMessage(waId, templateName, parameters, broadcastName = "wa-agent") {
  assertContext(waId, `WhatsApp template ${templateName}`); // the one rule (lib/readgate.mjs)
  const res = await call("POST", `/api/v2/sendTemplateMessage?whatsappNumber=${waId}`, {
    template_name: templateName,
    broadcast_name: broadcastName,
    ...(process.env.WATI_CHANNEL_NUMBER ? { channel_number: process.env.WATI_CHANNEL_NUMBER.replace(/\D/g, "") } : {}),
    parameters: Array.isArray(parameters)
      ? parameters.map((value, i) => ({ name: String(i + 1), value: String(value) }))
      : Object.entries(parameters).map(([name, value]) => ({ name, value: String(value) })),
  });
  await noteAgentSend(waId, templateSummary(templateName, parameters, broadcastName), "template"); // L142
  return res;
}

// Recent chat, oldest first: [{from: "customer"|"us", text, t}]. "us" is anything sent from your number: the Business App,
// Wati's inbox, or this agent. Returns null if Wati could not be read (callers must not treat that as an empty chat).
// Wati's response: { messages: { items: [{ owner: true|false, text, type, created (ISO), timestamp (seconds) }] } }
// L142 (Vidushi): Wati hands our own templates back with no words and no sender, so they arrive looking like the LEAD sending a blank
// attachment, and what we actually said is nowhere in the chat. Our own record of what we sent repairs both: the message becomes ours,
// in our words. OUR_MATCH_MS is how far apart Wati's clock and ours may be for the same message.
const OUR_MATCH_MS = 150_000;
const BLANK = /^\[[^\]]{0,20}\]$/; // "[media]", "[1]", "[image]": a message Wati gave us with no text of its own
export function repairOwnMessages(msgs = [], sentLog = []) {
  if (!sentLog.length) return msgs;
  // Only a TEMPLATE needs this (Wati returns it with no text). A message we typed comes back with its words, so it is never the answer
  // to a blank line; and one send explains one blank line, the nearest. Before this, Wati's own blank event lines next to our welcome
  // each became a copy of it: the chat showed three welcomes where one was sent, and Claude was shown them too (Abhishek, L149).
  const used = new Set();
  return msgs.map((m) => {
    if (m.from === "us" || !BLANK.test(m.text)) return m;
    let best = -1;
    sentLog.forEach((e, i) => { if (!used.has(i) && e.kind === "template" && Math.abs(e.t - m.t) <= OUR_MATCH_MS && (best === -1 || Math.abs(e.t - m.t) < Math.abs(sentLog[best].t - m.t))) best = i; });
    if (best === -1) return m;
    used.add(best);
    return { ...m, from: "us", text: sentLog[best].text };
  });
}
// L161: Wati's own events come back as lines with no words, labelled with a number or nothing ("[1]", "[2]", "[4]", "[media]"). They are not the
// lead writing: they made chats look as if the lead wrote last, moved the lead's last-message time, and were shown to Claude. Real files keep
// their kind ("[image]", "[audio]", "[document]") and stay. Runs after our own templates have been matched (repairOwnMessages).
export const systemLine = (m) => m?.from !== "us" && /^\[(\d+|media)\]$/.test(String(m?.text || "").trim());
export async function getRecentMessages(waId, pageSize = 10) {
  let msgs = await readMessages(waId, pageSize);
  if (Array.isArray(msgs)) msgs = repairOwnMessages(msgs, (await getContact(waId)).sentLog || []).filter((m) => !systemLine(m));
  if (Array.isArray(msgs)) noteRead(waId, msgs.length); // the chat was read (an empty chat counts: it was read, there was nothing in it); the count tells a new chat from one with a history (L141)
  return msgs;
}
async function readMessages(waId, pageSize) {
  try {
    const res = await fetch(`${base()}/api/v1/getMessages/${waId}?pageSize=${pageSize}`, {
      headers: { Authorization: `Bearer ${process.env.WATI_API_TOKEN}` },
    });
    if (res.status === 404) return []; // Wati has no chat with this number: it was never contacted (not "unreadable")
    if (!res.ok) return null;
    const data = await res.json();
    const items = data?.messages?.items;
    if (!Array.isArray(items)) return null;
    return items
      .map((m) => ({
        from: m.owner ? "us" : "customer",
        text: String(m.text ?? "").slice(0, 1500) || `[${m.type || "media"}]`, // 1,500, not 300: a long first message reached Claude cut off mid-sentence, and Claude told the lead so (Aadya, L147)
        t: Date.parse(m.created) || (Number(m.timestamp) ? Number(m.timestamp) * 1000 : 0),
      }))
      .filter((m) => m.t)
      .sort((a, b) => a.t - b.t);
  } catch { return null; }
}

// One page of Wati contacts: [{waId, name, updated}]
export async function getContactsPage(pageNumber = 1, pageSize = 100) {
  try {
    const res = await fetch(`${base()}/api/v1/getContacts?pageSize=${pageSize}&pageNumber=${pageNumber}`, {
      headers: { Authorization: `Bearer ${process.env.WATI_API_TOKEN}` },
    });
    if (!res.ok) return [];
    const data = await res.json();
    const list = data?.contact_list || data?.contacts || data?.items || [];
    return list.map((c) => ({
      waId: String(c.wAid || c.waId || c.phone || "").replace(/\D/g, ""),
      name: c.fullName || c.firstName || "",
      updated: Date.parse(c.lastUpdated || c.created) || 0,
    })).filter((c) => c.waId);
  } catch { return []; }
}

export function updateContactAttributes(waId, attrs) {
  return call("POST", `/api/v1/updateContactAttributes/${waId}`, {
    customParams: Object.entries(attrs).map(([name, value]) => ({ name, value: String(value) })),
  });
}
