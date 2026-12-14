// The first WhatsApp message to an Instagram lead who gave her number and asked to connect on WhatsApp (Kasturi, L109).
// WhatsApp's 24-hour window is not open for her, so it is the approved quiet follow-up template ("Would you like to continue our conversation
// about your event?"). THE ONE RULE holds: the real chat that was read is her Instagram chat, and Claude is handed it (contextCheck) before the
// template goes. Nothing is sent when that chat cannot be read, when Claude says no, or when she is already with us on WhatsApp or stopped.
// Everything it touches is passed in (deps), so it is easy to test.
export const FIRST_PLANNED = 'Approved quiet follow-up template ("Just following up from Saffron Collective. Would you like to continue our conversation about your event? Reply here whenever you are ready"), sent on WhatsApp because she asked on Instagram to connect there';
export const FIRST_PURPOSE = "the lead gave her number on Instagram and asked to connect on WhatsApp; the Instagram chat is the real chat, and this template starts the WhatsApp chat (the 24-hour window is not open)";

export async function firstWhatsApp({ waId, name = "", mcId = "" }, d) {
  const template = d.template();
  if (!template) return { sent: false, why: "no quiet follow-up template is set (QUIET_TEMPLATES)" };
  const st = mcId ? await d.getIg(mcId).catch(() => null) : null;
  if (st && (st.dnc || st.esc || st.kind === "vendor" || st.q?.stage === "paused")) return { sent: false, why: "the Instagram chat is stopped or with the team" };
  const c = (await d.getContact(waId).catch(() => null)) || {};
  if (c.dnc || c.hold || c.skip || c.esc || c.humanSpoke || c.kind === "vendor" || c.lastIn || c.followOpen) return { sent: false, why: "she is already on WhatsApp with us" };
  const real = st?.username ? await d.getInstagramHistory({ username: st.username }).catch(() => null) : null;
  const own = mcId ? await d.getIgHistory(mcId).catch(() => []) : [];
  const history = d.mergeHistory(real, own);
  if (!history?.length) return { sent: false, why: "the Instagram chat could not be read" };
  const v = await d.contextCheck({ channel: "WhatsApp", to: waId, history, planned: FIRST_PLANNED, purpose: FIRST_PURPOSE });
  if (!v.send) return { sent: false, why: `Claude said not to send (${v.why})` };
  const first = String(name || "there").split(" ")[0] || "there";
  const now = d.now ? d.now() : Date.now();
  await d.saveContact(waId, { agentSent: now }); // so the Sent event is not mistaken for a person
  await d.sendTemplate(waId, template, { first_name: first }, "whatsapp-first");
  // L144 (Apurva): she answered our questions on Instagram. WhatsApp starts from what she already told us, never from nothing,
  // or she is asked her date, her guests and what she is looking for all over again on the second channel.
  const known = st?.q?.fields && Object.keys(st.q.fields).length ? { ...st.q.fields } : null;
  const carry = known && !c.q ? { q: { stage: "new", asked: null, fields: known } } : {};
  await d.saveContact(waId, { name: name || undefined, lastOut: now, agentSent: now, followOpen: { at: now, kind: "quiet" }, ...carry }); // her reply is ours to answer in context (L44)
  return { sent: true };
}
