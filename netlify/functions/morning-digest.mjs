import { google } from "googleapis";
import { sendTemplateMessage } from "../../lib/wati.mjs";
import { readOpen } from "../../lib/needsteam.mjs";

// 09:30 IST daily: one WhatsApp to the team lead with how many stuck Instagram leads need a human.
// Counts rows on the "IG Nudges" tab whose Done column (H) is empty.
export const config = { schedule: "0 4 * * *" };

export function summarise(rows) {
  const open = rows.slice(1).filter((r) => r[0] && !String(r[7] ?? "").trim());
  return { total: open.length, urgent: open.filter((r) => r[1] === "URGENT").length };
}

// OFF since 25 Dec 2026: Swati asked to stop it ("Stop these messages", L158). The counts had grown meaningless (4009 / 1331) because old
// rows are never marked done. To switch it back on, set MORNING_DIGEST=on in Netlify's environment variables and deploy.
export const digestOn = () => String(process.env.MORNING_DIGEST || "").toLowerCase() === "on";

export default async () => {
  if (!digestOn()) return console.log("morning digest is off (MORNING_DIGEST is not \"on\"); nothing sent.");
  const to = (process.env.TEAM_ALERT_NUMBER || "").replace(/\D/g, "");
  if (!to || !process.env.TEAM_DIGEST_TEMPLATE) return console.log("TEAM_ALERT_NUMBER / TEAM_DIGEST_TEMPLATE not set.");

  const auth = new google.auth.GoogleAuth({
    credentials: JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON),
    scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
  });
  const sheets = google.sheets({ version: "v4", auth });
  const { data } = await sheets.spreadsheets.values.get({
    spreadsheetId: process.env.LEADS_SHEET_ID, range: "IG Nudges!A:H",
  });
  const ig = summarise(data.values || []);
  const nt = await readOpen(); // open rows on the "Needs Team" tab
  const total = ig.total + nt.total, urgent = ig.urgent + nt.urgent;
  if (!total) return console.log("Nothing waiting; no digest sent."); // only when something needs you

  await sendTemplateMessage(
    to, process.env.TEAM_DIGEST_TEMPLATE,
    { lead_count: String(total), urgent_count: String(urgent), sheet_link: `https://docs.google.com/spreadsheets/d/${process.env.LEADS_SHEET_ID}` },
    "team-digest",
  );
};
