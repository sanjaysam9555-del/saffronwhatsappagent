import { withChat } from "../../lib/readgate.mjs";
import { ownerDeps } from "../../lib/operatordeps.mjs";
import { getStore } from "@netlify/blobs";

// Sends the approved catch-up preview (L72, L76), in the background because each message is read and checked by Claude first and eight of them take longer than a
// web request may (the first send timed out). Started by the operator connector's catch_up_send; the result is stored for catch_up_send_status.
// The plan, the skip list and the key come from the connector; anyone already sent (sentAt on the plan, catchUpAt on the lead) is skipped.
export default (req) => withChat(async () => {
  const url = new URL(req.url);
  if (url.searchParams.get("key") !== process.env.WEBHOOK_SECRET) return new Response("forbidden", { status: 403 });
  let skip = [];
  try { skip = JSON.parse(url.searchParams.get("skip") || "[]"); } catch { skip = []; }
  if (!Array.isArray(skip)) skip = [];
  const st = getStore("wa-agent");
  const startedAt = Date.now();
  try {
    const plan = await ownerDeps.catchUp.load();
    if (!plan?.items?.some((i) => i.kind === "send")) { await st.setJSON("catchup:send", { state: "failed", startedAt, text: "There was no preview to send." }); return new Response("ok"); }
    const text = await ownerDeps.catchUp.send(plan, skip.map(String).slice(0, 30));
    await st.setJSON("catchup:send", { state: "done", startedAt, doneAt: Date.now(), text });
  } catch (e) {
    console.error("catch-up send failed:", e.message);
    await st.setJSON("catchup:send", { state: "failed", startedAt, text: `It stopped with an error: ${String(e.message).slice(0, 160)}. Check each chat before running it again; anyone already sent is skipped.` });
  }
  return new Response("ok");
});
