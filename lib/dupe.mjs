// The same message handled twice (ManyChat can fire twice, from a few seconds to about 40 seconds apart). The second run must never read the same words as a
// NEW message: the chat has moved on, so it would answer the NEXT question with them (L37, L66).
// `before` is the chat's state as the run before left it; `real` is Instagram's own list of the chat (oldest first), or null when it cannot be read.
export const DUP_WINDOW_MS = 120_000;
export function isRepeatRun({ before = {}, text = "", now = Date.now(), real = null } = {}) {
  const key = String(text).trim().slice(0, 120);
  if (!key || before.lastInKey !== key) return false;
  if (now - (before.lastIn || 0) >= DUP_WINDOW_MS) return false;
  if (!((before.lastOut || 0) > (before.lastIn || 0))) return false; // we have not answered it yet: a run still in flight is held by the lock
  // A real second message with the same words ("Yes", "Ok") arrives after our reply: Instagram shows the lead's message as the newest one, after one of ours.
  if (Array.isArray(real) && real.length && real.at(-1).from === "customer" && real.some((m) => m.from === "us")) return false;
  return true;
}

// A newer message from the lead that asks something ("Can you share details of both Delhi and Rishikesh ?") is answered by its own run (a taught answer, a facts answer or a
// hold). The older run, still writing its reply, must not add the NEXT flow question on top, or she gets "how many guests?" and "the team will get back to you" together (Paavni, L69).
export const hasWaitingQuestion = (texts = []) => texts.some((t) => /\?/.test(String(t || "")));


// A message our own reply already follows in the chat, and that the run before had READ, is not answered again (Meet, Ananya, Shilpa, L81).
// ManyChat and Wati start one run per message; the first run reads the whole chat, including a message that arrived a second later, and answers both.
// `readNewest` is the lead's newest message as the run before read it. A message that arrived after that read is not covered, even when our reply is shown after it.
export const readKey = (history = []) => {
  const m = [...(Array.isArray(history) ? history : [])].reverse().find((x) => x.from === "customer");
  return m ? String(m.text || "").trim().slice(0, 120) : "";
};
export function answeredByChat({ history = [], text = "", readNewest = "" } = {}) {
  const h = Array.isArray(history) ? history : [];
  const key = String(readNewest || "").trim();
  if (!key || key.startsWith("[") || !String(text).includes(key)) return false;
  let i = h.length - 1;
  while (i >= 0 && h[i].from !== "customer") i--;
  return i >= 0 && i < h.length - 1 && String(h[i].text || "").trim().slice(0, 120) === key;
}

// When ManyChat sends no text with the event, the message is read back from ManyChat, which only ever gives the NEWEST thing the lead typed. Two messages sent a few seconds apart
// ("A regular phone call would be easier for me." and "But next week") then both arrived as the second one, and the first was never seen (Yash, L105). The real Instagram chat
// holds everything she wrote since our last message: when that contains the text we have and more, it is the text to answer. Otherwise (Meta can lag a few seconds) we keep what we have.
const flat = (t) => String(t || "").toLowerCase().replace(/\s+/g, " ").trim();
export function burstText(have, fromChat) {
  const a = flat(have), b = flat(fromChat);
  if (!b) return have;
  if (!a) return fromChat;
  return b.length > a.length && b.includes(a) ? fromChat : have;
}
