import { normalizeDate } from "./qualify.mjs";
import { budgetCell } from "./budget.mjs";

// The sheet's Priority column (R). L165: HOT, WARM and COLD come from the all-inclusive budget alone, and only for leads whose call is
// booked: "HOT (₹80L)" for ₹70 lakh and above, "WARM (₹55L)" for ₹40-70 lakh, "COLD (₹30L)" under ₹40 lakh, "BOOKED" until they say.
// Before a call is booked a lead is at most "WARM" (three or more details, or a call asked for): never HOT without a budget.
const REAL = (v) => v && !/^(pending|not shared)$/i.test(String(v));
const MONTH = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
// Months from now to the event, or null if the date has no month.
export function monthsAway(date, now = Date.now()) {
  const d = normalizeDate(String(date || ""), now);
  const m = d.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i);
  const y = d.match(/\b(20\d\d)\b/);
  if (!m || !y) return null;
  const n = new Date(now + 5.5 * 3600_000);
  return (Number(y[1]) - n.getUTCFullYear()) * 12 + (MONTH[m[1].toLowerCase()] - n.getUTCMonth());
}
export function leadPriority(q = {}, now = Date.now()) {
  const f = q.fields || {};
  const details = ["occasion", "date", "location", "guests", "requirement"].filter((k) => REAL(f[k]));
  const guests = Number(String(f.guests || "").replace(/[^\d]/g, "")) || 0;
  const away = monthsAway(f.date, now);
  if (q.callBooked) return budgetCell(q);
  void guests; void away;
  if (["meet", "phone"].includes(q.callPref) || ["slots", "email"].includes(q.stage) || details.length >= 3) return "WARM";
  return "";
}
