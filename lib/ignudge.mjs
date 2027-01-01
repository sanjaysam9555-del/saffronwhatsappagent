import { alreadyBooked } from "./nudge.mjs";
import { ownerSpokeLast } from "./ownerlast.mjs";

// One gentle nudge on Instagram (L164). Ten Instagram leads stopped at the first question after the ad button, three at the number question
// and four before booking, and nothing ever came back to them: the WhatsApp nudge never sees Instagram ids. Instagram lets us write only within
// 24 hours of the lead's last message, so there is one chance: about 3 hours after our question, while their last message is under 23 hours
// old, between 10:00 and 20:00 IST. Once per lead, never again.
export const IG_NUDGE_CFG = {
  afterMs: 3 * 3600_000,       // our question has waited this long with no answer
  windowMs: 23 * 3600_000,     // their last message must be newer than this (Instagram's window is 24 hours)
  notBefore: () => Date.parse(process.env.IG_NUDGE_NOT_BEFORE || "2026-12-25T00:00:00Z"), // only leads who wrote after it was switched on
};
export const igNudgeOn = () => String(process.env.IG_NUDGE || "on").toLowerCase() !== "off";

// The question we are waiting on is part of the agent's questions (not handed over, not finished, not a call already booked).
const OPEN_STAGES = new Set(["asking", "confirm", "call", "slots", "email", "number"]);

// Why this lead is NOT nudged now, from what we hold about them (the chat itself is read next); "" means read the chat and decide.
export function igNudgeSkip(c = {}, now = Date.now(), hourIST = 12, cfg = IG_NUDGE_CFG) {
  if (hourIST < 10 || hourIST >= 20) return "outside hours";
  if (c.dnc || c.hold || c.esc || c.skip || c.kind === "vendor" || c.jobSeeker || c.humanSpoke || c.mergedInto) return "not the agent's chat";
  if (!c.q || !OPEN_STAGES.has(c.q.stage)) return "no open question";
  if (alreadyBooked(c)) return "call booked";
  if ((c.igNudges || 0) >= 1) return "already nudged";
  if (ownerSpokeLast(c)) return "the owner wrote last";
  if (!c.lastIn || !c.lastOut) return "no exchange yet";
  if (c.igNudgeSkipFor && c.igNudgeSkipFor === c.lastOut) return "looked already";
  if (c.lastIn >= c.lastOut) return "they wrote last";
  if (c.lastIn < cfg.notBefore()) return "wrote before the nudge was on";
  if (now - c.lastOut < cfg.afterMs) return "too soon";
  if (now - c.lastIn >= cfg.windowMs) return "window closing";
  return "";
}

// From the real chat: did they answer, or did someone from the team write (a message from us that our own record does not hold)?
const key = (t) => String(t || "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim().slice(0, 60);
export function igChatSays(real, own = []) {
  if (!Array.isArray(real) || !real.length) return { ok: Boolean(own.length), why: own.length ? "" : "chat not readable" };
  if (real[real.length - 1].from === "customer") return { ok: false, why: "they wrote last" };
  const ours = new Set(own.filter((m) => m.from === "us").map((m) => key(m.text)));
  const team = real.some((m) => m.from === "us" && key(m.text) && !ours.has(key(m.text)) && ![...ours].some((o) => o && (o.startsWith(key(m.text)) || key(m.text).startsWith(o))));
  return team ? { ok: false, why: "the team wrote", team: true } : { ok: true, why: "" };
}
