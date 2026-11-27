// One pass over every Instagram lead we already know (L104): gives each a permanent key and the ids that never change (the id Meta gives our app, ManyChat's id for her while that contact still exists),
// so a lead whose ManyChat contact was deleted, or who renamed herself, is still recognised. It sends nothing. Without apply it only reports what it would do and writes nothing.
import { listInstagramChats } from "./igapi.mjs";
import { identifyLead } from "./adopt.mjs";
import { listIgContacts } from "./igstate.mjs";
import { getInstagramInfo } from "./manychat.mjs";
import { mapLimit } from "./pool.mjs";

const real = { chats: () => listInstagramChats(), leads: () => listIgContacts(), info: (sid) => getInstagramInfo(sid), identify: (a) => identifyLead(a), now: () => Date.now() };
const handleOf = (u) => { const h = String(u || "").replace(/^@/, "").trim().toLowerCase(); return /^[a-z0-9._]{1,30}$/.test(h) ? h : ""; };
const last = (c) => Math.max(c.lastIn || 0, c.lastOut || 0);
const label = (c) => c.name || (c.username ? `@${c.username}` : c.sid);

export async function backfillIds({ apply = false } = {}, deps = real) {
  const [leads0, seen] = await Promise.all([deps.leads(), deps.chats()]);
  const leads = leads0.filter((c) => c.q).sort((a, b) => last(a) - last(b)); // oldest first, so the newest id of a lead is the one that stays last
  const byHandle = new Map((seen.chats || []).map((c) => [c.username, c.theirId]));
  const report = { apply, at: deps.now(), leads: leads.length, chatsSeen: (seen.chats || []).length, pages: seen.pages || 0, listComplete: Boolean(seen.complete), ok: Boolean(seen.ok), why: seen.why || "", withHandle: 0, matched: 0, noHandle: [], notFound: [], duplicates: [], linked: 0, failed: [] };
  if (!seen.ok) { report.why = report.why || "Meta's list of chats could not be read"; return report; }
  const groups = new Map();
  for (const c of leads) {
    const h = handleOf(c.username);
    if (!h) { report.noHandle.push(label(c)); continue; }
    report.withHandle++;
    (groups.get(h) || groups.set(h, []).get(h)).push(c);
    if (byHandle.has(h)) report.matched++; else report.notFound.push(label(c));
  }
  for (const [h, g] of groups) if (g.length > 1) report.duplicates.push(`@${h}: ${g.length} saved chats (ids ${g.map((c) => c.sid).join(", ")})`);
  report.noHandle = report.noHandle.slice(0, 30); report.notFound = report.notFound.slice(0, 40);
  if (!apply) return report;
  const infos = await mapLimit(leads, 4, async (c) => ({ sid: c.sid, igId: (await deps.info(c.sid).catch(() => ({ igId: "" }))).igId || "" })); // only a contact still in ManyChat can answer
  const igOf = new Map(infos.map((i) => [i.sid, i.igId]));
  for (const c of leads) { // one at a time, oldest first: the order decides which id is her latest
    const h = handleOf(c.username);
    const r = await deps.identify({ sid: c.sid, username: h ? c.username : "", igId: igOf.get(c.sid) || "", metaId: (h && byHandle.get(h)) || "" });
    if (r.ok) report.linked++; else report.failed.push(`${label(c)}: ${r.error}`);
  }
  return report;
}

export function reportText(r) {
  if (!r) return "No backfill has been run yet.";
  const lines = [`${r.apply ? "Backfill DONE" : "Backfill PREVIEW (nothing was written)"}.`];
  if (!r.ok) return `${lines[0]} It could not run: ${r.why}`;
  lines.push(`${r.leads} saved Instagram leads. Meta showed ${r.chatsSeen} chats over ${r.pages} pages${r.listComplete ? "" : " (the list was NOT read to the end, so some leads may show as not found)"}.`);
  lines.push(`${r.matched} of ${r.withHandle} leads with a real handle were matched to a Meta chat, so they get the permanent id.`);
  if (r.notFound.length) lines.push(`Not found in Meta's chats: ${r.notFound.join(", ")}.`);
  if (r.noHandle.length) lines.push(`No usable handle (cannot be matched by handle or Meta id, only by ManyChat id): ${r.noHandle.join(", ")}.`);
  if (r.duplicates.length) lines.push(`Same person saved more than once (not merged, for a person to look at): ${r.duplicates.join("; ")}.`);
  if (r.apply) lines.push(`${r.linked} leads now have a permanent key.${r.failed.length ? ` Failed: ${r.failed.slice(0, 10).join("; ")}.` : ""}`);
  return lines.join("\n");
}
