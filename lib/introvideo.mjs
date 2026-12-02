// The Saffron introduction video, sent once, right after the agent has booked a Founders' call (L123).
// The line comes first as a normal message (it goes through the same guards as every other message), then the video in the SAME chat the call was booked in:
// WhatsApp video through Wati, Instagram video through Meta's Instagram API (ManyChat cannot send video on Instagram).
// The video file lives in public/media and is served by the site itself. Failing to send it never touches the booking: callers catch and log.
import { assertContext } from "./readgate.mjs";
import { lookupMetaId, igApiOn } from "./igapi.mjs";

export const INTRO_LINE = "Here is something about us, as a short introduction to Saffron Collective. Please have a look. 🌼";
export const INTRO_CAPTION = "Saffron Collective";
export const introUrl = () => process.env.INTRO_VIDEO_URL || "https://saffron-wa-agent-9x4k.netlify.app/media/saffron-intro.mp4";
// Meta fetches the 9 MB file from our site before it answers; 25 seconds was not enough (Laghima, L125). The run is a background function, so waiting is safe.
export const INSTAGRAM_VIDEO_WAIT_MS = 60_000;
const dry = () => process.env.DRY_RUN !== "false";

// Wati: upload the file to the open WhatsApp session (the caption goes in the query string, the file is the multipart field "file"; Wati's own help article).
// Only inside the 24-hour window, which a lead who has just booked is in.
export async function sendWhatsAppVideo(waId, caption = INTRO_CAPTION) {
  assertContext(waId, "WhatsApp intro video"); // the one rule (lib/readgate.mjs)
  if (dry()) { console.log(`[DRY_RUN] WhatsApp intro video -> ${waId}`); return { dryRun: true }; }
  const file = await fetch(introUrl(), { signal: AbortSignal.timeout(20_000) });
  if (!file.ok) throw new Error(`the intro video could not be fetched (${file.status})`);
  const form = new FormData();
  form.append("file", new Blob([await file.arrayBuffer()], { type: "video/mp4" }), "Saffron-Collective-introduction.mp4");
  const res = await fetch(`${process.env.WATI_BASE_URL?.replace(/\/$/, "")}/api/v1/sendSessionFile/${waId}?caption=${encodeURIComponent(caption)}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WATI_API_TOKEN}` }, // no Content-Type: fetch sets the multipart boundary itself
    body: form,
    signal: AbortSignal.timeout(25_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Wati ${res.status} sendSessionFile: ${text.slice(0, 200)}`);
  return { ok: true };
}

// Instagram: Meta's own API, by the lead's username (the same chat lookup the text fallback uses). Only inside Meta's 24-hour window.
export async function sendInstagramVideo({ sid, username }) {
  assertContext(sid, "Instagram intro video"); // the one rule
  if (dry()) { console.log(`[DRY_RUN] Instagram intro video -> ${sid}`); return { dryRun: true }; }
  if (!igApiOn()) throw new Error("INSTAGRAM_ACCESS_TOKEN is not set");
  const theirId = await lookupMetaId(username);
  if (!theirId) throw new Error("that Instagram chat was not found through the Instagram API");
  const url = new URL("https://graph.instagram.com/v24.0/me/messages");
  url.searchParams.set("access_token", process.env.INSTAGRAM_ACCESS_TOKEN);
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ recipient: { id: theirId }, message: { attachment: { type: "video", payload: { url: introUrl() } } } }),
    signal: AbortSignal.timeout(INSTAGRAM_VIDEO_WAIT_MS),
  }).catch((e) => {
    if (e?.name === "TimeoutError" || e?.name === "AbortError") throw new Error("Meta did not answer in time while fetching the video; it may still arrive, so it is not sent again");
    throw e;
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) { const e = j.error || {}; throw new Error(`Instagram API ${res.status} code=${e.code ?? ""} ${String(e.message ?? "").slice(0, 160)}`); } // Meta's error text never holds the token
  return { ok: true, id: j.message_id || "" };
}

// Once per lead, only after the agent booked the call. `sendLine` is the handler's own guarded send. Returns true when the video went.
// Never throws: the booking is already done and must stay done.
export async function introAfterBooking({ q, channel, id, username = "", sendLine, isStopping = () => false, log = console.log }) {
  try {
    if (!q?.callBooked || q.introVideoSent) return false;
    await sendLine(INTRO_LINE);
    if (isStopping()) return false; // the line was held back (a guard stopped the chat): no video on its own
    if (channel === "instagram") await sendInstagramVideo({ sid: id, username });
    else await sendWhatsAppVideo(id);
    log(`intro video sent to ${channel} ${String(id).slice(0, 3)}…`); // a success is logged too, so "no error" is never mistaken for "delivered" (L125)
    return true;
  } catch (e) {
    log(`intro video not sent to ${channel} ${String(id).slice(0, 3)}…: ${String(e.message).slice(0, 200)}`);
    return false;
  }
}
