import { getStore } from "@netlify/blobs";
import { firstInFor } from "./firstin.mjs";
import { mapLimit } from "./pool.mjs";

// Per-contact memory, keyed by WhatsApp id (digits with country code).
// Fields: lastIn, lastOut (ms), agentSent (ms), humanSpoke, esc (needs human), followups, dnc, name
// Strong consistency: who spoke last is decided seconds after it is written (L42). An eventual read can miss the agent's own send.
const store = () => getStore({ name: "wa-contacts", consistency: "strong" });

export async function getContact(waId) {
  try { return (await store().get(`c:${waId}`, { type: "json" })) || {}; } catch { return {}; }
}

export async function saveContact(waId, patch) {
  try {
    const prev = await getContact(waId);
    const c = { ...prev, ...patch };
    const fi = firstInFor(prev, patch); if (fi) c.firstIn = fi; // when they first wrote (L77)
    // Keep every time the agent itself sent something, so its messages in Wati's chat history are never mistaken for the team's.
    if (patch.agentSent) c.agentSends = [...(prev.agentSends || []), patch.agentSent].slice(-60);
    // L142 (Vidushi): and WHAT it sent. Wati gives our own templates back with no words and no sender, so without this the agent
    // reads its own reminder as the lead sending a blank attachment, and the chat it hands Claude is missing what we last said.
    if (patch.agentSent && patch.lastOutText) {
      c.sentLog = [...(prev.sentLog || []), { t: patch.agentSent, text: String(patch.lastOutText).slice(0, 300), ...(patch.sentKind ? { kind: patch.sentKind } : {}) }].slice(-20);
      delete c.sentKind;
    }
    await store().setJSON(`c:${waId}`, c);
    return c;
  } catch (e) {
    console.warn("contact store unavailable:", e.message);
    return patch;
  }
}

// Our own send, recorded as it goes out (lib/wati.mjs calls this for every message and template). text: what we sent, in words.
export async function noteAgentSend(waId, text, kind = "message") {
  const now = Date.now();
  return saveContact(waId, { agentSent: now, lastOut: now, lastOutText: String(text || "").slice(0, 600), sentKind: kind });
}
const normText = (t) => String(t || "").replace(/\s+/g, " ").trim().toLowerCase();
// Was this outgoing message ours (the agent's) rather than a person's? By its words, or — for a template, which comes back
// with no words at all — by our own template send a moment earlier. A person's message always has words of its own.
export function sentByAgent(contact = {}, text = "", now = Date.now()) {
  const log = contact.sentLog || [];
  const t = normText(text);
  if (t) return log.some((e) => normText(e.text).slice(0, 60) === t.slice(0, 60) || normText(e.text).startsWith(t.slice(0, 60)));
  return log.some((e) => e.kind === "template" && now - e.t < 3 * 60_000); // no words: ours only if we sent a template in the last three minutes
}

export async function listContacts({ st } = {}) {
  try {
    const s = st || store();
    const { blobs } = await s.list({ prefix: "c:" });
    return await mapLimit(blobs, 25, async (b) => [b.key.slice(2), (await s.get(b.key, { type: "json" }).catch(() => null)) || {}]);
  } catch { return []; }
}

// Outbound events within this window after the agent's own send are treated as ours, not a human's.
export const AGENT_ECHO_MS = 90_000;
