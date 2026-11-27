// One message per lead every few minutes from the owner's connector, without punishing a send that did not happen (L99).
// The lock is taken before the send (so two quick calls cannot both send) and given back when the send was refused, failed or threw:
// a call that ended in a timeout used to leave the lead locked for five minutes, so every retry was refused with "messaged in the last five minutes".
import { getStore as rawStore } from "@netlify/blobs";
import { allow as realAllow } from "./state.mjs";

const realRelease = async (key) => { try { await rawStore({ name: "wa-agent", consistency: "strong" }).delete(key); } catch (e) { console.warn("lock not released:", e.message); } };

// fn returns { ok, ... }. Resolves to what fn returned, or { ok: false, why } when the lead was written to a moment ago or fn threw.
export async function withSendLock(key, ttlMs, fn, { allow = realAllow, release = realRelease } = {}) {
  if (!(await allow(key, ttlMs))) return { ok: false, why: "we messaged them in the last five minutes" };
  let r;
  try { r = await fn(); }
  catch (e) {
    const why = String(e?.message || e).slice(0, 160);
    if (!/may or may not have gone/.test(why)) await release(key); // a send whose outcome is unknown keeps the lock: repeating it could send twice
    return { ok: false, why };
  }
  if (!r?.ok) await release(key);
  return r;
}
