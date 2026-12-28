// L174 (Georgia Weddings, 28 Dec 2026): Claude wished a vendor "a wonderful 2026" three days before 2027. Claude was never told today's date,
// so every reply and reading that depends on it ("next month", "this weekend", the new year, how far away a wedding is) was a guess.
// Every call to Claude now starts its instructions with today's date and time in India. Installed once, for every Claude call in the agent.
export function todayLine(now = Date.now()) {
  const d = new Date(now);
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).format(d);
  const y = Number(new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone: "Asia/Kolkata" }).format(d));
  const m = Number(new Intl.DateTimeFormat("en-GB", { month: "numeric", timeZone: "Asia/Kolkata" }).format(d));
  const ny = m === 12 ? ` The new year coming up is ${y + 1}: a new-year wish says ${y + 1}, never ${y}.` : "";
  return `Today is ${day}, ${time} India time.${ny}`;
}
export function withToday(body, now = Date.now()) {
  const line = todayLine(now);
  if (typeof body.system === "string") return { ...body, system: `${line}\n\n${body.system}` };
  if (Array.isArray(body.system)) return { ...body, system: [{ type: "text", text: line }, ...body.system] };
  return { ...body, system: line };
}
const URL_RE = /^https:\/\/api\.anthropic\.com\/v1\/messages/;
if (!globalThis.__saffronToday) {
  globalThis.__saffronToday = true;
  const orig = globalThis.fetch;
  globalThis.fetch = (url, init = {}) => {
    try {
      if (URL_RE.test(String(url)) && typeof init.body === "string") {
        const body = JSON.parse(init.body);
        init = { ...init, body: JSON.stringify(withToday(body)) };
      }
    } catch { /* a body we cannot read is sent as it was */ }
    return orig(url, init);
  };
}
