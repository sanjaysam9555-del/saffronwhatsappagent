// L160 (Himakshi, 25 Dec): her name opened almost every reply ("Of course, Himakshi", "Thank you for letting us know, Himakshi", "Thank you
// Himakshi, that is very helpful", "Thank you Himakshi, that is good to know"). A person uses a name in the first hello and then now and then.
// Once her name has gone out, it is left out of our messages for the next NAME_GAP_MS; the sentence stays as it was, without the name.
export const NAME_GAP_MS = 12 * 3600_000;
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const hasName = (msg, first) => Boolean(first) && new RegExp(`(^|[^\\p{L}\\p{M}])${esc(first)}(?![\\p{L}\\p{M}])`, "u").test(String(msg));

export function dropName(msg, first) {
  if (!first) return String(msg);
  const n = esc(first), B = "(?![\\p{L}\\p{M}])";
  let s = String(msg)
    .replace(new RegExp(`,\\s*${n}${B}\\s*([,.!?])`, "gu"), "$1") // "Of course, Himakshi, there" / "let us know, Himakshi."
    .replace(new RegExp(`\\s+${n}${B}\\s*,`, "gu"), ",") // "Thank you Himakshi, that is"
    .replace(new RegExp(`\\s+${n}${B}\\s*([.!?])`, "gu"), "$1") // "Thank you Himakshi!"
    .replace(new RegExp(`(^|\\n)${n}${B}\\s*,\\s*(\\p{L})`, "gu"), (m, a, c) => a + c.toUpperCase()) // "Himakshi, we have noted"
    .replace(new RegExp(`,\\s*${n}${B}\\s*$`, "gmu"), ""); // a name at the very end of a line
  return s.replace(/,\s*([.!?])/g, "$1").replace(/,\s*,/g, ",");
}

// What to send now, and whether it carries the name (the caller then remembers when).
export function nameOnce(msg, first, lastUsed = 0, now = Date.now()) {
  if (!hasName(msg, first)) return { text: String(msg), used: false };
  if (lastUsed && now - lastUsed < NAME_GAP_MS) return { text: dropName(msg, first), used: false };
  return { text: String(msg), used: true };
}
