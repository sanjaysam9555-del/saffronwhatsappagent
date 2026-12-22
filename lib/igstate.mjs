import { getStore } from "@netlify/blobs";
import { firstInFor } from "./firstin.mjs";
import { mapLimit } from "./pool.mjs";

// Per-Instagram-lead memory, keyed by the ManyChat subscriber id. Kept apart from the WhatsApp contacts store so the
// WhatsApp follow-up jobs never see Instagram ids.
const store = () => getStore({ name: "ig-contacts", consistency: "strong" });

export async function getIg(sid) {
  try { return (await store().get(`c:${sid}`, { type: "json" })) || {}; } catch { return {}; }
}
export async function saveIg(sid, patch) {
  try {
    const prev = await getIg(sid);
    const c = { ...prev, ...patch };
    const fi = firstInFor(prev, patch); if (fi) c.firstIn = fi; // when they first wrote (L77)
    await store().setJSON(`c:${sid}`, c);
    if (patch.lastIn || patch.lastOut) await noteRecent(sid, Math.max(patch.lastIn || 0, patch.lastOut || 0));
    return c;
  } catch (e) { console.warn("ig store unavailable:", e.message); return patch; }
}

// L151 (Nihar): the list of Instagram leads read the first 600 records in the order of their ids, not by when they last wrote, so a
// lead whose id sorts late never appeared in the owner's list. Every message in or out now puts the lead at the top of a small index of
// recent chats, and the list reads that index first.
const RECENT_KEY = "idx:recent", RECENT_MAX = 500;
const recentMemo = new Map(); // one run saves a lead several times: the index is written once a minute per lead
export async function noteRecent(sid, t = Date.now(), st = store()) {
  try {
    if (!sid || t - (recentMemo.get(sid) || 0) < 60_000) return;
    recentMemo.set(sid, t);
    const cur = (await st.get(RECENT_KEY, { type: "json" })) || [];
    const next = [{ sid: String(sid), t }, ...cur.filter((e) => e && e.sid !== String(sid))].sort((x, y) => y.t - x.t).slice(0, RECENT_MAX);
    await st.setJSON(RECENT_KEY, next);
  } catch (e) { console.warn("recent index unavailable:", e.message); }
}
export async function recentSids(st = store()) {
  try { return ((await st.get(RECENT_KEY, { type: "json" })) || []).filter((e) => e && e.sid).map((e) => String(e.sid)); } catch { return []; }
}

// For testing only ("agenttest reset"): forget everything about one subscriber so a test can start again.
// It also clears the "already sent this" limits (greeting, hold message, guide links...), so the test gets a fresh first reply.
export async function resetIg(sid) {
  try {
    await store().setJSON(`c:${sid}`, {}); await store().setJSON(`q:${sid}`, []); await store().setJSON(`h:${sid}`, []);
    try {
      const limits = getStore("wa-agent");
      for (const prefix of ["igreply", "igack", "igguide", "igmediaack", "igbudget", "igevt"]) {
        const { blobs } = await limits.list({ prefix: `${prefix}:${sid}` });
        for (const b of blobs || []) await limits.delete(b.key);
      }
    } catch (e) { console.warn("reset: could not clear limits:", e.message); }
    return true;
  } catch { return false; }
}

// Messages arrive one request each, often in bursts ("hi" / "I need your services" / "wedding"). Each is queued; after a short
// pause only the LAST one to arrive replies, to everything queued so far, so a burst gets one answer and the state never races.
export async function queueMessage(sid, text) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    const key = `q:${sid}`;
    const cur = (await store().get(key, { type: "json" })) || [];
    cur.push({ id, text, t: Date.now() });
    await store().setJSON(key, cur.slice(-10));
    return id;
  } catch (e) { console.warn("ig queue unavailable:", e.message); return null; } // caller answers the message directly
}
// What the lead has sent that nobody has answered yet (newer than the message being answered now).
export async function queuedTexts(sid) {
  try { return ((await store().get(`q:${sid}`, { type: "json" })) || []).map((m) => m.text).filter(Boolean); } catch { return []; }
}
// Returns the queued texts joined, if `id` is still the newest message; otherwise null (a later message will answer).
// The messages of one burst, as one text. One that a later one already contains is left out, so a message read twice (once alone, once with the one after it) is not said twice (L105).
export function joinQueued(list) {
  const flat = (t) => String(t || "").toLowerCase().replace(/\s+/g, " ").trim();
  return list.filter((m, i) => !list.slice(i + 1).some((n) => flat(n.text).includes(flat(m.text)))).map((m) => m.text).join("\n");
}
export async function claimQueue(sid, id) {
  try {
    const key = `q:${sid}`;
    const cur = (await store().get(key, { type: "json" })) || [];
    if (!cur.length || cur.at(-1).id !== id) return null;
    await store().setJSON(key, []);
    return joinQueued(cur);
  } catch { return null; }
}

// A rolling record of each Instagram chat (what they wrote and what we sent), so Claude can read the conversation so far.
// ManyChat does not give us the old messages, so this starts from the first message the agent sees. Kept apart from the
// lead's state so saving a state change can never overwrite it. Messages the team types by hand in Instagram are not seen.
export const HISTORY_KEEP = 20;
export async function addIgHistory(sid, from, text) {
  const t = String(text ?? "").trim().slice(0, 600);
  if (!sid || !t) return;
  try {
    const cur = (await store().get(`h:${sid}`, { type: "json" })) || [];
    const at = Date.now();
    cur.push({ from, text: t, t: at });
    await store().setJSON(`h:${sid}`, cur.slice(-HISTORY_KEEP));
    return at;
  } catch (e) { console.warn("ig history unavailable:", e.message); }
}
// What the lead sent AFTER the message a run is answering, even when the run that took it has already claimed it from the queue and is only waiting for the
// chat lock (Abhishek, L68): the older run must not ask a question these newer messages already answer.
export const leadTextsAfter = (history = [], afterT = 0) => (afterT ? history.filter((m) => m.from === "customer" && m.t > afterT && m.text).map((m) => m.text) : []);
export async function newerLeadTexts(sid, afterT) {
  try { return leadTextsAfter((await store().get(`h:${sid}`, { type: "json" })) || [], afterT); } catch { return []; }
}
// Oldest first, shaped like the WhatsApp history ({from: "customer"|"us", text}). `skipNewest` leaves out the message being answered now.
export async function getIgHistory(sid, { n = 12, skipNewest = "" } = {}) {
  try {
    let cur = (await store().get(`h:${sid}`, { type: "json" })) || [];
    const last = cur[cur.length - 1];
    if (skipNewest && last && last.from === "customer" && last.text === String(skipNewest).trim().slice(0, 600)) cur = cur.slice(0, -1);
    return cur.slice(-n).map((m) => ({ from: m.from, text: m.text }));
  } catch { return []; }
}

// Every Instagram lead we hold, for the owner's orders ("send the call confirmation to Darshika"). Small stores only; capped.
export async function listIgContacts(max = 600, { st, all = false } = {}) { // all: also leads who have only been welcomed (no questions yet), so the owner can find them (L106)
  try {
    const s = st || store();
    const { blobs } = await s.list({ prefix: "c:" });
    const keys = (blobs || []).map((b) => b.key);
    // The newest chats first (L151), then the rest in key order, up to the cap.
    const recent = (await recentSids(s)).map((sid) => `c:${sid}`);
    const have = new Set(keys);
    const ordered = [...new Set([...recent.filter((k) => have.has(k)), ...keys])];
    const read = async (key) => {
      const c = await s.get(key, { type: "json" }).catch(() => null);
      return c && (all || c.q) && !c.mergedInto ? { sid: key.slice(2), ...c } : null; // a record carried over to the lead's new ManyChat id (L102) is not listed twice
    };
    // Many at once, not one after another: 600 reads in a row took about 27 seconds and every connector call timed out (L100).
    const rows = (await mapLimit(ordered.slice(0, max), 25, read)).filter(Boolean);
    const active = (c) => c && Math.max(c.lastIn || 0, c.lastOut || 0) > Date.now() - 30 * 86_400_000;
    const inIndex = new Set(recent);
    // Every active chat the list can see but the index does not know yet goes into the index NOW. The index pushes other records past the
    // cap as it grows, and a lead who wrote before the index existed was pushed out and lost (Priyanka, L155).
    const found = rows.filter((c) => active(c) && !inIndex.has(`c:${c.sid}`));
    // Records past the cap: read once, within a time budget (picking up where the last list stopped), and every active one is indexed.
    const hidden = ordered.slice(max);
    const mark = (await s.get("idx:seeded2", { type: "json" }).catch(() => null)) || {};
    if (hidden.length && !mark.done) {
      const stop = Date.now() + 8_000;
      let i = Math.min(mark.at || 0, hidden.length);
      for (; i < hidden.length && Date.now() < stop; i += 40) {
        for (const c of await mapLimit(hidden.slice(i, i + 40), 40, read)) if (active(c) && !inIndex.has(`c:${c.sid}`)) { found.push(c); rows.push(c); }
      }
      await s.setJSON("idx:seeded2", i >= hidden.length ? { done: Date.now() } : { at: i }).catch(() => {});
    }
    if (found.length) {
      const cur = (await s.get(RECENT_KEY, { type: "json" }).catch(() => null)) || [];
      const add = found.map((c) => ({ sid: c.sid, t: Math.max(c.lastIn || 0, c.lastOut || 0) }));
      await s.setJSON(RECENT_KEY, [...cur, ...add.filter((e) => !cur.some((x) => x.sid === e.sid))].sort((x, y) => y.t - x.t).slice(0, RECENT_MAX)).catch(() => {});
    }
    return rows;
  } catch { return []; }
}
