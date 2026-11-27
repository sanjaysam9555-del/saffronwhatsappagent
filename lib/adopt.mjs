// A permanent identity for every Instagram lead, so she is the same lead whatever ManyChat does (L102, L103).
// The owner deletes ManyChat contacts to stay under the plan's limit. A lead who writes again then arrives with a NEW ManyChat subscriber id, and the agent, which keeps
// everything by that id, treated her as a stranger. Her identity is now our own lead key, linked in an index to every identifier we have seen for her:
//   ig       the Instagram-scoped id ManyChat reports (belongs to the person, survives the contact being deleted)
//   sid      each ManyChat subscriber id she has had
//   username her Instagram handle (every handle she has used is kept, so a renamed account is still found)
// Phone numbers are NOT used to match: a number can be a fiancé's or a parent's (Rupali), so it never decides who someone is.
// When a new id arrives for a known lead, her saved chat is carried over to it (details, stage, hand-over, booked call, history) and her sheet row takes the new id.
// identifyLead never answers "unknown" when it simply failed: it says { ok: false } and the caller must not treat her as a stranger (see the handler).
import { getStore } from "@netlify/blobs";
import { getIg, saveIg, listIgContacts } from "./igstate.mjs";
import { rekeyInstagramLead } from "./sheet.mjs";

const ig_ = () => getStore({ name: "ig-contacts", consistency: "strong" });
const index = () => getStore({ name: "lead-index", consistency: "strong" });
const real = {
  getIg, saveIg, list: () => listIgContacts(),
  history: async (sid) => (await ig_().get(`h:${sid}`, { type: "json" })) || [],
  saveHistory: (sid, h) => ig_().setJSON(`h:${sid}`, h),
  rekey: rekeyInstagramLead,
  idx: { get: async (k) => (await index().get(k, { type: "json" })) ?? null, set: (k, v) => index().setJSON(k, v) },
  now: () => Date.now(),
};
const norm = (u) => String(u || "").replace(/^@/, "").trim().toLowerCase();
// Only a real Instagram handle identifies anyone. ManyChat sometimes passes its own unfilled placeholder ("{{ig_username}}"), which would tie every such stranger together.
const handle = (u) => { const h = norm(u); return /^[a-z0-9._]{1,30}$/.test(h) ? h : ""; };
const digits = (v) => String(v || "").replace(/\D/g, "");
const newKey = (now) => `L${now.toString(36)}${Math.random().toString(36).slice(2, 7)}`;

// { ok: true, key, isNew?, from? } or { ok: false, error }.
export async function identifyLead({ sid, username, igId, metaId } = {}, deps = real) {
  try {
    sid = String(sid || ""); const u = handle(username), ig = digits(igId), meta = digits(metaId); // ig: ManyChat's id for her; meta: the id Meta gives our own app (both are hers, neither changes)
    if (!sid) return { ok: false, error: "no subscriber id" };
    const cur = await deps.getIg(sid);
    const ids = [meta && `i:meta:${meta}`, ig && `i:ig:${ig}`, `i:s:${sid}`, u && `i:u:${u}`].filter(Boolean); // the person first, the handle last
    let key = "";
    for (const k of ids) { key = (await deps.idx.get(k)) || ""; if (key) break; }
    let isNew = false;
    if (!key) {
      key = newKey(deps.now());
      // Leads saved before the index existed: the earlier record with this handle is hers.
      const earlier = !cur?.q && u ? (await deps.list()).filter((c) => String(c.sid) !== sid && !c.mergedInto && handle(c.username) === u && c.q).sort((a, b) => Math.max(b.lastIn || 0, b.lastOut || 0) - Math.max(a.lastIn || 0, a.lastOut || 0))[0] : null;
      const rec = { key, sids: earlier ? [String(earlier.sid)] : [], usernames: [], igId: "", createdAt: deps.now() };
      await link(deps, rec, { sid: earlier ? String(earlier.sid) : "", u: earlier ? handle(earlier.username) : "" });
      isNew = !earlier && !cur?.q;
    }
    const rec = (await deps.idx.get(`k:${key}`)) || { key, sids: [], usernames: [], igId: "", createdAt: deps.now() };
    const last = rec.sids.at(-1);
    let from = "";
    if (last && last !== sid && !cur?.q) { await carryOver(deps, last, sid); from = last; }
    await link(deps, rec, { sid, u, ig, meta });
    if (cur?.leadKey !== key) await deps.saveIg(sid, { leadKey: key });
    return { ok: true, key, ...(isNew ? { isNew } : {}), ...(from ? { from } : {}) };
  } catch (e) { return { ok: false, error: String(e?.message || e).slice(0, 160) }; }
}

// Writes the lead's record and every identifier pointing to it. An identifier that already belongs to another lead is left alone (it is logged).
async function link(deps, rec, { sid = "", u = "", ig = "", meta = "" }) {
  if (sid && !rec.sids.includes(sid)) rec.sids.push(sid);
  if (u && !rec.usernames.includes(u)) rec.usernames.push(u);
  if (ig) rec.igId = ig;
  if (meta) rec.metaId = meta;
  await deps.idx.set(`k:${rec.key}`, rec);
  for (const k of [sid && `i:s:${sid}`, u && `i:u:${u}`, ig && `i:ig:${ig}`, meta && `i:meta:${meta}`].filter(Boolean)) {
    const have = await deps.idx.get(k);
    if (have && have !== rec.key) { console.warn(`lead index: ${k.split(":")[1]} already belongs to another lead; left as it is`); continue; }
    if (!have) await deps.idx.set(k, rec.key);
  }
}

async function carryOver(deps, oldSid, sid) {
  const old = await deps.getIg(oldSid);
  if (!old?.q) return;
  await deps.saveIg(sid, { ...old, adoptedFrom: oldSid, adoptedAt: deps.now() });
  try {
    const [before, now] = await Promise.all([deps.history(oldSid), deps.history(sid)]);
    if (before?.length) await deps.saveHistory(sid, [...before, ...(now || [])].slice(-20));
  } catch (e) { console.warn("adopt: history not carried over:", e.message); }
  await deps.saveIg(oldSid, { mergedInto: sid });
  await deps.rekey(oldSid, sid).catch((e) => console.warn("adopt: sheet row not moved:", e.message));
}
