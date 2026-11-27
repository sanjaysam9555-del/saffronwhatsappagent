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
    await store().setJSON(`c:${waId}`, c);
    return c;
  } catch (e) {
    console.warn("contact store unavailable:", e.message);
    return patch;
  }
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
