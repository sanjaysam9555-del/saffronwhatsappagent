// L159 (Swati, 25 Dec): the long price and services text ("Here is what each of our planning options includes: ... Full Wedding Planning
// (starts at ...") is replaced by ONE image in our branding (public/media/saffron-planning-options.png: the three options side by side, their
// published prices and a tick for everything each one includes) and one short line with the pricing link. On both channels.
// It works at the very end of each handler's send, so every path that sends the price or services block gets the image.
// The image goes first, then the rest of the message (the short line and the next question). If the image cannot be sent, the original text
// goes out unchanged: a lead is never left without the answer.
// Off switch: PRICE_IMAGE=off in Netlify's environment variables. A new image: replace the file, or point PRICE_IMAGE_URL at another one.
import { assertContext } from "./readgate.mjs";
import { lookupMetaId, igApiOn } from "./igapi.mjs";

export const priceImageUrl = () => process.env.PRICE_IMAGE_URL || "https://saffron-wa-agent-9x4k.netlify.app/media/saffron-planning-options.png";
export const priceImageOn = () => String(process.env.PRICE_IMAGE || "on").toLowerCase() !== "off";
export const PRICE_IMAGE_LINE = "Here is a quick look at our planning options, with what each one includes. The full details are here: saffroncollective.in/pricing 🌼";
// How our record shows the image (so it is never read back as the lead, L142).
export const PRICE_IMAGE_NOTE = "(our planning options image: the three options, their starting fees and what each includes)";
const dry = () => process.env.DRY_RUN !== "false";

// The paragraphs of the fixed price and services answers (lib/facts.mjs priceAnswer, inclusionsAnswer).
const BLOCK = /^(Here is what each of our planning options includes|Full Wedding Planning \(starts|Partial Planning \(starts|Wedding Day Coordination \(starts|D[ée]cor & Styling is custom for each event and can be added|Hospitality is quoted separately from our planning fee|See the full details here|See what each tier includes|Our fee is a flat fee|• Full Wedding Planning: starts|• Partial Planning: starts|• Wedding Day Coordination: starts|• D[ée]cor & Styling: custom|Would you like more details\? Just let us know, our Founders|Our Founders will walk you through the exact scope on a quick call)/;
const TIERS = /^(Full Wedding Planning \(starts|• Full Wedding Planning: starts)/m;

// The message split around the block: what comes before it (sent first, as a message), then the image, then the short line in the block's place
// and what came after. null when there is no block (or the image is switched off). `long` is what goes instead if the image fails.
export function priceImageFor(msg) {
  if (!priceImageOn()) return null;
  const paras = String(msg || "").split(/\n{2,}/);
  const hit = paras.map((p) => BLOCK.test(p.trim()));
  if (hit.filter(Boolean).length < 2 || !paras.some((p, i) => hit[i] && TIERS.test(p.trim()))) return null;
  const first = hit.indexOf(true);
  const before = paras.slice(0, first).join("\n\n");
  const after = paras.slice(first).filter((p, i) => !hit[first + i]);
  const flower = paras.some((p, i) => !hit[i] && p.includes("🌼"));
  const line = flower ? PRICE_IMAGE_LINE.replace(/\s*🌼/, "") : PRICE_IMAGE_LINE; // at most one flower in a message (counting the welcome)
  return { before, after: [line, ...after].join("\n\n"), long: paras.slice(first).join("\n\n"), text: [before, line, ...after].filter(Boolean).join("\n\n") };
}

// Our own website links are sent without "https://", so Instagram and WhatsApp show the link without a big preview card (Swati, 25 Dec).
// They stay tappable. LINK_PREVIEW=on brings the previews back.
export const quietLinks = (msg) => String(process.env.LINK_PREVIEW || "").toLowerCase() === "on" ? String(msg) : String(msg).replace(/https?:\/\/(?:www\.)?(saffroncollective\.in[^\s]*)/gi, "$1");

// L167 (Live Life): Instagram shows a big preview card for ANY web address, with or without "https://", and there is no setting to stop it.
// So on Instagram our own links are left out and the page is named instead ("our website, under Pricing (link in our bio)"), unless the lead
// asked for a link: then they get it, card and all. WhatsApp keeps the link (no card there without "https://"). Off with IG_LINKS=on.
const ASKED_LINK = /\b(links?|website|site|url|web ?page|send (me )?(the )?details)\b/i;
const pageName = (path = "") => { const seg = String(path).replace(/[?#].*$/, "").split("/").filter(Boolean).pop() || ""; return seg ? seg.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : ""; };
export function igNoLinks(msg, leadText = "") {
  if (String(process.env.IG_LINKS || "").toLowerCase() === "on" || ASKED_LINK.test(String(leadText))) return String(msg);
  return String(msg)
    .replace(/(?<![@\w.])(?:https?:\/\/)?(?:www\.)?saffroncollective\.in(\/[^\s)]*)?/gi, (_, path) => { const p = pageName(path); return `our website${p ? `, under ${p}` : ""} (link in our bio)`; }) // L175 (Ayush): never part of an email address (info@saffroncollective.in)
    .replace(/\b(here|at|see|visit):\s+our website/gi, "$1 on our website").replace(/\bhere on our website/gi, "on our website");
}

async function imageBytes() {
  const file = await fetch(priceImageUrl(), { signal: AbortSignal.timeout(15_000) });
  if (!file.ok) throw new Error(`the planning options image could not be fetched (${file.status})`);
  return { bytes: await file.arrayBuffer(), type: file.headers.get("content-type") || "image/png" };
}

// WhatsApp: the file goes into the open session (Wati sendSessionFile, as for the intro video). No caption: the short line follows it.
export async function sendWhatsAppPriceImage(waId) {
  assertContext(waId, "WhatsApp planning options image"); // the one rule (lib/readgate.mjs)
  if (dry()) { console.log(`[DRY_RUN] WhatsApp planning options image -> ${waId}`); return { dryRun: true }; }
  const { bytes, type } = await imageBytes();
  const form = new FormData();
  form.append("file", new Blob([bytes], { type }), "Saffron-Collective-planning-options.png");
  const res = await fetch(`${process.env.WATI_BASE_URL?.replace(/\/$/, "")}/api/v1/sendSessionFile/${waId}?caption=`, {
    method: "POST", headers: { Authorization: `Bearer ${process.env.WATI_API_TOKEN}` }, body: form, signal: AbortSignal.timeout(25_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Wati ${res.status} sendSessionFile: ${text.slice(0, 200)}`);
  return { ok: true };
}

// Instagram: Meta's own API with an image attachment (ManyChat's text send cannot carry it), by the lead's username.
export async function sendInstagramPriceImage({ sid, username }) {
  assertContext(sid, "Instagram planning options image"); // the one rule
  if (dry()) { console.log(`[DRY_RUN] Instagram planning options image -> ${sid}`); return { dryRun: true }; }
  if (!igApiOn()) throw new Error("INSTAGRAM_ACCESS_TOKEN is not set");
  const theirId = await lookupMetaId(username);
  if (!theirId) throw new Error("that Instagram chat was not found through the Instagram API");
  const url = new URL("https://graph.instagram.com/v24.0/me/messages");
  url.searchParams.set("access_token", process.env.INSTAGRAM_ACCESS_TOKEN);
  const res = await fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ recipient: { id: theirId }, message: { attachment: { type: "image", payload: { url: priceImageUrl() } } } }),
    signal: AbortSignal.timeout(30_000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) { const e = j.error || {}; throw new Error(`Instagram API ${res.status} code=${e.code ?? ""} ${String(e.message ?? "").slice(0, 160)}`); } // Meta's error text never holds the token
  return { ok: true, id: j.message_id || "" };
}

// The step both handlers run just before a message leaves. `sendText` sends a message now (used for what comes before the block, such as the
// welcome). Returns the text still to send: the short line and the rest when the image went, the full block and the rest when it did not.
// Never throws.
export async function withPriceImage(msg, { sendImage, sendText, log = console.log }) {
  const swap = priceImageFor(msg);
  if (!swap) return msg;
  if (swap.before) await sendText(swap.before);
  try { await sendImage(); log("planning options image sent; the long price text was replaced by one line"); return swap.after; }
  catch (e) { log(`planning options image not sent (${String(e.message).slice(0, 160)}); the full text goes instead`); return swap.long; }
}
