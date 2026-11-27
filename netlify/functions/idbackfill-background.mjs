import { getStore } from "@netlify/blobs";
import { backfillIds } from "../../lib/idbackfill.mjs";

// L104: gives every saved Instagram lead a permanent identity (see lib/idbackfill.mjs). Sends nothing to anyone. Started by the operator connector (backfill_ids);
// without apply=1 it only reports and writes nothing. The report is kept for backfill_ids_result.
export default async (req) => {
  const url = new URL(req.url);
  if (url.searchParams.get("key") !== process.env.WEBHOOK_SECRET) return new Response("forbidden", { status: 403 });
  const apply = url.searchParams.get("apply") === "1";
  const st = getStore("wa-agent");
  const startedAt = Date.now();
  try {
    const report = await backfillIds({ apply });
    await st.setJSON("idbackfill:report", report);
    await st.setJSON("idbackfill:status", { state: "done", startedAt, doneAt: Date.now(), apply });
  } catch (e) {
    console.error("id backfill failed:", e.message);
    await st.setJSON("idbackfill:status", { state: "failed", startedAt, apply, why: String(e.message).slice(0, 200) });
  }
  return new Response("ok");
};
