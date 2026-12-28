// L171 (Gautam Sondhi): the quiet follow-up ("A gentle reminder from Saffron Collective... pick up where we left off") went to a past client,
// twice. Wati holds only a sliver of his chat (the rest is on the phone's Business App): a welcome, two of his images and our UPI payment QR.
// Read as a lead who went quiet, it was chased. A follow-up is for a new enquiry that went quiet recently, nothing else. Any of these and
// the chat is never chased by this job (the person is marked, so the check is not repeated every day):
export const STALE_DAYS = 10;
const DAY = 24 * 3600_000;
// money, a booking or finished work in the chat: a client, past or present
export const CLIENT_SIGNS = /\b(upi|qr|scan (&|and) pay|g ?pay|phonepe|paytm|neft|imps|rtgs|bank (details|transfer|account)|paid|payment|advance|invoice|receipt|balance (due|amount)|final bill|contract|agreement|booked|confirmed the booking|thank you for (everything|the lovely|making)|feedback|review)\b/i;
const MEDIA_ONLY = /^\[(image|document|video|audio|sticker|media|file|\d+)\]$/i;
const QUIET_NOTE = /our quiet ?follow ?up/i;

export function quietSkip(msgs = [], now = Date.now()) {
  const real = msgs.filter((m) => !QUIET_NOTE.test(String(m.text || "")));
  const theirs = real.filter((m) => m.from === "customer");
  const lastTheirs = theirs.at(-1);
  if (!lastTheirs) return "they never wrote";
  const at = Number(lastTheirs.t) || Date.parse(lastTheirs.at || lastTheirs.time || "") || 0;
  if (at && now - at > STALE_DAYS * DAY) return `their last message is over ${STALE_DAYS} days old`;
  const ours = real.filter((m) => m.from === "us");
  const lastOurs = ours.at(-1);
  if (lastOurs && MEDIA_ONLY.test(String(lastOurs.text || "").trim())) return "our last message was a file or picture we cannot read (a QR, an invoice, a proposal)";
  if (real.some((m) => CLIENT_SIGNS.test(String(m.text || "")))) return "money, a booking or finished work in the chat: a client, not a lead";
  return "";
}
// What Claude is told the message is for: strict, so an unclear chat is not chased.
export const QUIET_PURPOSE = "a gentle check-in to a NEW enquiry who asked about our services in the last few days and then went quiet. Send ONLY if the chat clearly shows a new lead still deciding. Do NOT send to a past or current client, anyone who has paid or been sent a payment QR or invoice, a vendor, a friend, someone whose work is done, or when the chat is too short or unclear to tell (pictures we cannot see count as unclear).";
