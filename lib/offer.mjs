// The offer we are advertising right now (Swati, L136): a venue, a place, a package. It lives in the store, not in the code, because the ads change.
// text = the exact words the agent shares with a lead it applies to (the code sends them as they are; Claude never rewrites them).
// when = who it applies to, in plain words, which Claude reads ("asks about a venue or a haveli, saw a venue we shared, or is looking in or around Jaipur").
// Set, shown and cleared by the owner (WhatsApp "agent, ..." or the operator connector). No offer set: nothing is shared and the agent carries on as usual.
import { getStore as rawStore } from "@netlify/blobs";

const KEY = "config:offer";
const defaultStore = () => rawStore({ name: "wa-agent", consistency: "strong" });

// The owner's words, checked: real sentences, no web address of someone else's, not too long. Returns { ok, offer } or { ok: false, why }.
export function checkOffer({ text = "", when = "" } = {}) {
  const t = String(text).replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
  const w = String(when).replace(/\s+/g, " ").trim();
  if (t.length < 20) return { ok: false, why: "the words to share are too short to be an offer" };
  if (t.length > 1400) return { ok: false, why: "the words to share are too long (1,400 letters at most): a lead reads this on a phone" };
  if (w.length < 8) return { ok: false, why: "say who it applies to, for example: asks about a venue or a haveli, or is looking in Jaipur" };
  if (w.length > 300) return { ok: false, why: "who it applies to is too long (300 letters at most)" };
  if ((t.match(/https?:\/\/\S+/gi) || []).some((u) => !/saffroncollective\.in|saffronevents\.in/i.test(u))) return { ok: false, why: "it contains a link that is not ours" };
  return { ok: true, offer: { text: t, when: w } };
}

export async function getOffer(store = defaultStore()) {
  try {
    const o = await store.get(KEY, { type: "json" });
    return o && typeof o.text === "string" && o.text.trim() && typeof o.when === "string" ? { text: o.text, when: o.when, at: o.at || 0 } : null;
  } catch (e) { console.warn("offer unavailable:", e.message); return null; } // unknown: nothing is shared
}
export async function setOffer(input, store = defaultStore(), now = Date.now()) {
  const c = checkOffer(input);
  if (!c.ok) return c;
  await store.setJSON(KEY, { ...c.offer, at: now });
  return { ok: true, offer: { ...c.offer, at: now } };
}
export async function clearOffer(store = defaultStore()) {
  const had = await getOffer(store);
  await store.delete(KEY);
  return { ok: true, had: Boolean(had) };
}
export const offerSummary = (o) => (o ? `Words shared with leads:\n${o.text}\n\nApplies to: ${o.when}` : "No offer is set: the agent shares nothing special and carries on as usual.");
