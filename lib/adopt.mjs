// A lead whose ManyChat contact was deleted (the owner deletes contacts to stay under the plan's limit) and who writes again gets a NEW ManyChat id. The agent keeps
// everything by that id, so she would be a stranger again: asked the same questions, her call forgotten (L102). The Instagram username does not change, so when a new id
// arrives with no saved chat and an earlier record has the same username, that record (details, stage, hand-over, booked call, history) is carried over to the new id.
import { getStore } from "@netlify/blobs";
import { getIg, saveIg, listIgContacts } from "./igstate.mjs";
import { rekeyInstagramLead } from "./sheet.mjs";

const hist = () => getStore({ name: "ig-contacts", consistency: "strong" });
const real = {
  getIg, saveIg, list: () => listIgContacts(),
  history: async (sid) => (await hist().get(`h:${sid}`, { type: "json" })) || [],
  saveHistory: (sid, h) => hist().setJSON(`h:${sid}`, h),
  rekey: rekeyInstagramLead,
};

// Returns { from } when a chat was carried over, otherwise null. Never throws: a failure here must not stop the lead being answered.
export async function adoptEarlierChat(sid, username, deps = real) {
  try {
    const u = String(username || "").replace(/^@/, "").trim().toLowerCase();
    if (!sid || !u) return null;
    const cur = await deps.getIg(sid);
    if (cur?.q || cur?.adoptedFrom) return null; // this id already has a chat
    const earlier = (await deps.list()).filter((c) => String(c.sid) !== String(sid) && !c.mergedInto && String(c.username || "").toLowerCase() === u && c.q);
    if (!earlier.length) return null;
    const old = earlier.sort((a, b) => Math.max(b.lastIn || 0, b.lastOut || 0) - Math.max(a.lastIn || 0, a.lastOut || 0))[0];
    const { sid: oldSid, ...rest } = old;
    await deps.saveIg(sid, { ...rest, username: rest.username || u, adoptedFrom: oldSid, adoptedAt: Date.now() });
    try {
      const [before, now] = await Promise.all([deps.history(oldSid), deps.history(sid)]);
      if (before?.length) await deps.saveHistory(sid, [...before, ...(now || [])].slice(-20));
    } catch (e) { console.warn("adopt: history not carried over:", e.message); }
    await deps.saveIg(oldSid, { mergedInto: sid });
    await deps.rekey(oldSid, sid).catch((e) => console.warn("adopt: sheet row not moved:", e.message));
    return { from: oldSid };
  } catch (e) { console.warn("adopt:", e.message); return null; }
}
