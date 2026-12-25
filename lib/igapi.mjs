// Reads the real Instagram conversation through Meta's Instagram API (the app "Saffron Agent"), so Claude sees the whole chat,
// including messages the team typed by hand in Instagram. Reading sends nothing and uses no webhook, so ManyChat is not disturbed. The one send here, sendViaInstagramApi, is only the fallback for a contact deleted in ManyChat (L101).
// Needs INSTAGRAM_ACCESS_TOKEN. Meta only returns the content of the latest 20 messages of a chat. Never throws; null means "could not read it".
import { extractPhone } from "./phone.mjs";
const BASE = "https://graph.instagram.com/v24.0";
const tokenOn = () => Boolean(process.env.INSTAGRAM_ACCESS_TOKEN);
export const igApiOn = tokenOn;

const API_TIMEOUT_MS = 12_000; // Meta's list of conversations has taken 30 seconds; a call that slow is given up on (the caller falls back to our own record) instead of killing the whole request (L94)
// One read of a chat is given a whole budget, not just a limit per call: three slow calls in a row (the conversation, the list of chats again, the messages) added up to
// 27 seconds, so every connector call ended in Bad Gateway while Meta was slow (L99). When the budget is spent the caller falls back to our own record.
export const HISTORY_BUDGET_MS = 20_000;
async function get(path, params = {}, deadline = 0) {
  const left = deadline ? deadline - Date.now() : API_TIMEOUT_MS;
  if (left < 300) return null; // the budget for this read is spent
  const url = new URL(`${BASE}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("access_token", process.env.INSTAGRAM_ACCESS_TOKEN);
  const res = await fetch(url, { signal: AbortSignal.timeout(Math.min(API_TIMEOUT_MS, left)) });
  if (!res.ok) { // Meta's error text never holds the token; it says what is wrong (permission, id, ...)
    const e = (await res.json().catch(() => ({}))).error || {};
    console.error(`instagram api ${path.split("/")[0]}: ${res.status} code=${e.code ?? ""} ${String(e.message ?? "").slice(0, 200)}`);
    return null;
  }
  return res.json();
}

// Oldest first: [{from: "customer"|"us", text}]. Instagram ids differ from app to app (ManyChat's id for a person is not ours), so the
// chat is found by the person's Instagram username in our recent conversations. Meta lists the most recently active chats first, and a
// lead who has just written is at the top.
// Which conversation belongs to a username does not change, so it is remembered: the slow list of 50 chats is then asked for only the first time (L94).
let convCache = {
  async get(u) { try { const { getStore } = await import("@netlify/blobs"); return (await getStore({ name: "ig-conv", consistency: "strong" }).get(u, { type: "json" })) || null; } catch { return null; } },
  async set(u, v) { try { const { getStore } = await import("@netlify/blobs"); await getStore({ name: "ig-conv", consistency: "strong" }).setJSON(u, v); } catch { /* the cache is only a speed-up */ } },
  async del(u) { try { const { getStore } = await import("@netlify/blobs"); await getStore({ name: "ig-conv", consistency: "strong" }).delete(u); } catch { /* ignore */ } },
};
export const useConvCache = (c) => { convCache = c; }; // for tests

export async function getInstagramHistory({ username, n = 12, budgetMs = HISTORY_BUDGET_MS, deadline = 0 } = {}) {
  const want = String(username || "").replace(/^@/, "").trim().toLowerCase();
  if (!tokenOn() || !want) return null;
  deadline = deadline || Date.now() + budgetMs; // one deadline for the whole read, including the second look-up below
  try {
    let convId = "", theirId = "";
    const known = await convCache.get(want);
    if (known?.convId && known?.theirId) { convId = known.convId; theirId = String(known.theirId); }
    if (!convId) {
      const list = await get("me/conversations", { platform: "instagram", fields: "participants", limit: "50" }, deadline);
      for (const c of list?.data || []) {
        const p = (c.participants?.data || []).find((x) => String(x.username || "").toLowerCase() === want);
        if (p) { convId = c.id; theirId = String(p.id); break; }
      }
      if (!convId) { console.log(`ig-history: no conversation with that username among ${(list?.data || []).length} recent chats`); return null; }
      await convCache.set(want, { convId, theirId, at: Date.now() });
    }
    let msgsList = await get(convId, { fields: "messages" }, deadline);
    if (!msgsList && known && deadline - Date.now() > 1500) { await convCache.del(want); return getInstagramHistory({ username: want, n, deadline }); }
    if (!msgsList) return null; // the remembered conversation no longer answers: look it up again, once
    const ids = (msgsList?.messages?.data || []).slice(0, n).map((m) => m.id); // newest first
    const msgs = (await Promise.all(ids.map((id) => get(id, { fields: "id,created_time,from,message" }, deadline).catch(() => null)))).filter((m) => m && m.message);
    msgs.reverse();
    return msgs.map((m) => ({ from: String(m.from?.id) === theirId ? "customer" : "us", text: String(m.message).slice(0, 600) }));
  } catch (e) { console.error("instagram api:", e.message); return null; }
}

// Sends one text to a lead straight through Meta's Instagram API, found by username, without ManyChat (L101). ManyChat cannot reach a lead whose contact was deleted
// there (the owner deletes contacts to stay under the plan's contact limit), but the Instagram conversation is still there and Meta can. Only inside Meta's 24-hour window.
// Throws with Meta's own reason when it cannot (no permission to send, window closed, chat not found). Needs INSTAGRAM_ACCESS_TOKEN.
export async function sendViaInstagramApi({ username, text } = {}) {
  const want = String(username || "").replace(/^@/, "").trim().toLowerCase();
  if (!tokenOn()) throw new Error("INSTAGRAM_ACCESS_TOKEN is not set");
  if (!want) throw new Error("the lead's Instagram username is not known");
  const deadline = Date.now() + 9_000;
  let theirId = "";
  const known = await convCache.get(want);
  if (known?.theirId) theirId = String(known.theirId);
  if (!theirId) {
    const list = await get("me/conversations", { platform: "instagram", fields: "participants", limit: "50" }, deadline);
    for (const c of list?.data || []) {
      const p = (c.participants?.data || []).find((x) => String(x.username || "").toLowerCase() === want);
      if (p) { theirId = String(p.id); await convCache.set(want, { convId: c.id, theirId, at: Date.now() }); break; }
    }
  }
  if (!theirId) throw new Error("that Instagram chat was not found through the Instagram API");
  const url = new URL(`${BASE}/me/messages`);
  url.searchParams.set("access_token", process.env.INSTAGRAM_ACCESS_TOKEN);
  let res;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ recipient: { id: theirId }, message: { text: String(text) } }), signal: AbortSignal.timeout(Math.max(1500, Math.min(8000, deadline - Date.now()))) });
  } catch (e) {
    if (e?.name === "TimeoutError" || e?.name === "AbortError") throw new Error("the Instagram API did not answer in time; the message may or may not have gone, so read the chat before sending again");
    throw e;
  }
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) { const e = j.error || {}; throw new Error(`Instagram API ${res.status} code=${e.code ?? ""} ${String(e.message ?? "").slice(0, 160)}`); } // Meta's error text never holds the token
  return { ok: true, id: j.message_id || "" };
}

// Every Instagram chat the app can see, with the id Meta gives OUR app for the other person (it never changes, whatever her handle or her ManyChat contact does) (L104).
// Pages through the list; "complete" says whether the end was reached inside the budget. Reads only. Never throws.
export async function listInstagramChats({ budgetMs = 150_000, maxPages = 40 } = {}) {
  if (!tokenOn()) return { ok: false, chats: [], complete: false, pages: 0, owner: "", why: "INSTAGRAM_ACCESS_TOKEN is not set" };
  const deadline = Date.now() + budgetMs, chats = [];
  let pages = 0, complete = false, after = "", owner = "";
  try {
    owner = String((await get("me", { fields: "user_id,username" }, deadline))?.username || "").toLowerCase();
    while (pages < maxPages) {
      const params = { platform: "instagram", fields: "participants", limit: "50" };
      if (after) params.after = after;
      const j = await get("me/conversations", params, deadline);
      if (!j) break;
      pages++;
      for (const c of j.data || []) for (const p of c.participants?.data || []) {
        const u = String(p.username || "").toLowerCase();
        if (u && u !== owner) chats.push({ convId: c.id, theirId: String(p.id), username: u });
      }
      if (!j.paging?.next || !j.paging?.cursors?.after) { complete = true; break; }
      after = j.paging.cursors.after;
    }
  } catch (e) { console.error("instagram api chats:", e.message); }
  return { ok: pages > 0, chats, complete, pages, owner };
}

// Our app's id for the person whose chat is under this username (from the remembered chat, or the newest 50 chats). "" when unknown. Never throws.
export async function lookupMetaId(username) {
  const want = String(username || "").replace(/^@/, "").trim().toLowerCase();
  if (!tokenOn() || !want) return "";
  try {
    const known = await convCache.get(want);
    if (known?.theirId) return String(known.theirId);
    const list = await get("me/conversations", { platform: "instagram", fields: "participants", limit: "50" }, Date.now() + 6_000);
    for (const c of list?.data || []) {
      const p = (c.participants?.data || []).find((x) => String(x.username || "").toLowerCase() === want);
      if (p) { await convCache.set(want, { convId: c.id, theirId: String(p.id), at: Date.now() }); return String(p.id); }
    }
  } catch (e) { console.error("instagram api lookup:", e.message); }
  return "";
}

// Can this app send at all? Asks Meta to send to a recipient that cannot exist ("0"), so nothing can ever be delivered: Meta's answer still shows whether the permission is there
// (a missing permission is refused before the recipient is looked at). Returns what Meta said, and our reading of it.
export async function probeInstagramSend() {
  if (!tokenOn()) return { verdict: "no-token", note: "INSTAGRAM_ACCESS_TOKEN is not set" };
  try {
    const url = new URL(`${BASE}/me/messages`);
    url.searchParams.set("access_token", process.env.INSTAGRAM_ACCESS_TOKEN);
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ recipient: { id: "0" }, message: { text: "." } }), signal: AbortSignal.timeout(8000) });
    const j = await res.json().catch(() => ({}));
    const e = j.error || {};
    const code = Number(e.code ?? 0), msg = String(e.message ?? "").slice(0, 160);
    if (res.ok && !j.error) return { verdict: "unclear", code, note: "Meta accepted a message to a recipient that cannot exist; that is unexpected" };
    if ([3, 10, 200, 190, 102].includes(code) || /permission|not authorized|access token/i.test(msg)) return { verdict: "no-permission", code, note: msg };
    if (code === 100 || /no matching user|recipient|not found|invalid/i.test(msg)) return { verdict: "permission-ok", code, note: msg };
    return { verdict: "unclear", code, note: msg || `HTTP ${res.status}` };
  } catch (e) { return { verdict: "unclear", note: String(e.message).slice(0, 120) }; }
}

// Instagram's API can lag a few seconds behind the chat (in a burst it returned a single message), while our own record holds both sides.
// Use both: the API's list first, then whatever of ours it has not shown yet (those are the newest), so Claude never reads a shortened chat.
const key = (m) => String(m?.text || "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim().slice(0, 60);
export function mergeHistory(real, own) {
  const a = Array.isArray(real) ? real : [], b = Array.isArray(own) ? own : [];
  if (!a.length) return [...b];
  if (!b.length) return [...a];
  // Each of our own messages that Instagram did not return keeps its PLACE. Instagram returns only the newest dozen, so in a longer chat
  // the ones it leaves out are the OLDEST. They used to be added at the end as if newest: Achal's first enquiry was handed to Claude as
  // the last thing he said, and "Can you text me on WhatsApp instead" was answered with the package list (L148).
  const seen = new Set(a.map(key));
  const out = [...a];
  let at = -1, anchored = false; // at: where in out the last message that both lists hold sits
  const head = [], tail = [];
  for (const m of b) {
    const k = key(m);
    if (!k) continue;
    if (!seen.has(k)) { (anchored ? tail : head).push(m); continue; } // before the first shared message: older. After one: newest, unless another shared one follows
    const i = out.findIndex((x, j) => j > at && key(x) === k);
    if (i !== -1) at = i;
    if (tail.length) { const n = tail.length; out.splice(at, 0, ...tail.splice(0)); at += n; } // a later shared message followed: these sit before it
    anchored = true;
  }
  if (!anchored) return [...a, ...head]; // the two lists share nothing (Instagram lagging in a burst): ours are the newest, as before
  return [...head, ...out, ...tail];
}

// The message(s) being answered right now are already the last entries of the chat; Claude gets them separately, so drop them here.
export function withoutCurrent(history, text) {
  const h = [...(history || [])], t = String(text || "");
  while (h.length && h[h.length - 1].from === "customer" && t.includes(h[h.length - 1].text.slice(0, 600))) h.pop();
  return h;
}

// Test helper ("agenttest igdebug"): asks Meta a few different ways and reports counts and error codes only (never the token, never message text).
export async function debugInstagramApi(username) {
  if (!tokenOn()) return "INSTAGRAM_ACCESS_TOKEN is not set in Netlify.";
  const want = String(username || "").replace(/^@/, "").toLowerCase();
  const probe = async (label, path, params) => {
    try {
      const url = new URL(`${BASE}/${path}`);
      for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
      url.searchParams.set("access_token", process.env.INSTAGRAM_ACCESS_TOKEN);
      const res = await fetch(url);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return { line: `${label}: error ${res.status} code=${j.error?.code ?? ""} ${String(j.error?.message ?? "").slice(0, 120)}`, j };
      return { line: `${label}: ok`, j };
    } catch (e) { return { line: `${label}: failed ${String(e.message).slice(0, 80)}`, j: {} }; }
  };
  const lines = [];
  const me = await probe("token owner", "me", { fields: "user_id,username,account_type" });
  lines.push(me.line + (me.j.username ? ` (@${me.j.username}, ${me.j.account_type || "?"})` : ""));
  const a = await probe("chats, platform only", "me/conversations", { platform: "instagram" });
  lines.push(`${a.line}${a.j.data ? `, ${a.j.data.length} chats` : ""}`);
  const b = await probe("chats, with participants", "me/conversations", { platform: "instagram", fields: "participants", limit: "50" });
  const inList = (b.j.data || []).some((c) => (c.participants?.data || []).some((p) => String(p.username || "").toLowerCase() === want));
  lines.push(`${b.line}${b.j.data ? `, ${b.j.data.length} chats, this sender's username found: ${inList}` : ""}`);
  const c = await probe("chats, no platform", "me/conversations", {});
  lines.push(`${c.line}${c.j.data ? `, ${c.j.data.length} chats` : ""}`);
  return lines.join("\n");
}

// For a message ManyChat could not give us as text. A typed message that holds a phone number is followed at once by a "Phone number"
// card (no text), so the NEWEST message is the card and the typed words sit just before it. Walk back from the newest message, skip
// cards and photos, and collect what the lead wrote since our last message (never anything older, and never from before the window).
// Returns { text, answered, ids }: answered is true when our own message is the newest (there is nothing from them left to answer).
const parseTime = (t) => { const ms = Date.parse(String(t ?? "").replace(/([+-]\d\d)(\d\d)$/, "$1:$2")); return Number.isFinite(ms) ? ms : 0; };
export async function recoverLatest({ username, withinMs = 3 * 60_000, tries = 3, waitMs = 3000 } = {}) {
  const want = String(username || "").replace(/^@/, "").trim().toLowerCase();
  if (!tokenOn() || !want) return { text: "", answered: false, ids: [] };
  let last = { text: "", answered: false, ids: [] };
  for (let i = 0; i < tries; i++) { // Meta can take a few seconds to show the newest message
    if (i) await new Promise((r) => setTimeout(r, waitMs));
    const r = await latestOnce(want, withinMs);
    last = r;
    if (r.text || r.answered) return r;
    console.log(`ig-recover: try ${i + 1}/${tries} empty (${r.why})`);
  }
  return last;
}
export async function getLatestCustomerText(opts = {}) { return (await recoverLatest(opts)).text; }
async function latestOnce(want, withinMs) {
  const none = (why, extra = {}) => ({ text: "", answered: false, ids: [], why, ...extra });
  try {
    const list = await get("me/conversations", { platform: "instagram", fields: "participants", limit: "50" });
    let convId = "", theirId = "";
    for (const c of list?.data || []) {
      const p = (c.participants?.data || []).find((x) => String(x.username || "").toLowerCase() === want);
      if (p) { convId = c.id; theirId = String(p.id); break; }
    }
    if (!convId) return none("chat not found");
    const ids = ((await get(convId, { fields: "messages" }))?.messages?.data || []).slice(0, 6).map((m) => m.id).filter(Boolean); // newest first
    if (!ids.length) return none("no messages listed");
    const msgs = await Promise.all(ids.map((id) => get(id, { fields: "id,created_time,from,message" }).catch(() => null)));
    if (!msgs[0]) return none("message not readable");
    const texts = [], used = [];
    let answered = false, seen = "";
    for (const m of msgs) {
      if (!m) break;
      const mine = String(m.from?.id) === theirId;
      if (!mine) { answered = !texts.length && !used.length && m === msgs[0]; break; } // our own message: everything before it was answered
      const at = parseTime(m.created_time), age = at ? Math.round((Date.now() - at) / 1000) : -1;
      if (!at || age * 1000 > withinMs) break;
      used.push(m.id);
      const t = String(m.message ?? "").trim();
      if (t) texts.unshift(t); // a card or photo has no text: skipped, the words before it still count
      else seen = `card/photo ${age}s ago`;
    }
    if (!texts.length) return none(answered ? "newest is from us" : `no words from the lead since our last message${seen ? ` (${seen})` : ""}`, { answered });
    return { text: texts.join("\n").slice(0, 600), answered: false, ids: used, why: "" };
  } catch (e) { console.error("instagram api:", e.message); return none("error"); }
}

// Looks through the lead's recent messages in the real chat for a phone number, newest first. Used after a number arrived as an
// unreadable phone card: the chat itself still holds it. Returns "+91..." when found, "" when the chat was read and holds no number,
// and null when the chat could not be read at all (so "no number" is never guessed from a failed lookup).
export async function findNumberInChat({ username } = {}) {
  const history = await getInstagramHistory({ username, n: 20 });
  if (!history) return null;
  for (const m of [...history].reverse()) {
    if (m.from !== "customer") continue;
    const ph = extractPhone(m.text);
    if (ph.status === "ok") return `+${ph.number}`;
  }
  return "";
}
