import "./today.mjs"; // L174: every Claude call is told today's date
// THE ONE RULE: no message goes to a lead unless, in this same run, (1) the real chat was read and (2) Claude was handed that chat.
// (docs/LESSONS.md L35.) This file is the proof, and it is enforced at the only two places a message can leave the system:
// sendSessionMessage / sendTemplateMessage in lib/wati.mjs and sendInstagramText in lib/manychat.mjs. Each calls assertContext() first.
//
//  withChat(fn)         every function that can send (a webhook handler, a scheduled job) runs inside this, so a run has its own record
//  noteRead(id)         the chat of this person was read from Wati / Instagram (getRecentMessages does it for WhatsApp)
//  claudeSaw(history)   Claude was given a chat history and answered (understandChat, routeMessage, contextCheck...). Counts for every chat read so far.
//  claudeWrote(who, history)  THE LOCK (L141): a reply writer says "this text of mine is going out". Called on the success path of every
//                       lead-facing writer in lib/claude.mjs. Handed an empty history for a chat that HAD messages, the writer wrote blind
//                       and the next send in this run is blocked. A later writer that did get the chat clears it. Reading the chat to decide
//                       whether to reply is not the same as writing the reply with it in hand (L140, Aastha).
//  assertContext(to)    called by the two exits. Throws ContextNotRead when the chat was not read, Claude never saw it, or a writer was blind.
//
// Not covered, and said plainly: this proves the chat was read and handed to Claude. It cannot prove Claude judged it well (that is what the tests,
// lib/guard.mjs and your corrections are for). Messages to your own number (alerts, digests, owner replies) are exempt: they are not to a lead.
// CONTEXT_GATE=log only logs a breach; CONTEXT_GATE=off switches the check off (an emergency switch). The default, with nothing set, is to block.
import { AsyncLocalStorage } from "node:async_hooks";

const als = new AsyncLocalStorage();
export class ContextNotRead extends Error {
  constructor(msg, why) { super(msg); this.name = "ContextNotRead"; this.why = why; }
}

export const gateMode = () => {
  const m = String(process.env.CONTEXT_GATE || "enforce").trim().toLowerCase();
  return m === "off" || m === "log" ? m : "enforce";
};

// A phone number becomes digits only; an Instagram id stays as it is.
export const idOf = (x) => { const s = String(x ?? "").trim().replace(/^@/, ""); return /^\+?[\d\s()-]{8,}$/.test(s) ? s.replace(/\D/g, "") : s; };

export function withChat(fn) {
  return als.run({ read: new Set(), understood: new Set(), exempt: new Set(), memo: new Map(), readSize: new Map(), blindWrite: null, blocked: 0, trace: { inbound: null, why: "", sent: 0, rescue: null } }, fn);
}
const ctx = () => als.getStore();

export function noteRead(id, size) {
  const c = ctx();
  if (!c || id === undefined || id === null || String(id) === "") return;
  const i = idOf(id);
  c.read.add(i);
  // How many messages the real chat held, so an empty history can be told apart: honest for a brand-new chat, blind for a chat with a history.
  if (Number.isFinite(size)) c.readSize.set(i, Math.max(size, c.readSize.get(i) ?? 0));
}
const chatHadMessages = (c) => [...c.readSize.values()].some((n) => n > 0);
// A lead-facing writer in lib/claude.mjs, on the success path, right before it returns the text it wrote.
export function claudeWrote(who, history) {
  const c = ctx();
  if (!c) return;
  const given = Array.isArray(history) ? history.length : 0;
  c.blindWrite = given === 0 && chatHadMessages(c) ? String(who || "a reply writer") : null;
}
// Claude was given a chat history (an array, possibly empty for a brand-new chat) and answered. Every chat read so far counts as understood.
export function claudeSaw(history) {
  const c = ctx();
  if (c && Array.isArray(history)) for (const id of c.read) c.understood.add(id);
}
// Test helpers and similar: this recipient needs no read (named in the structural test, so it cannot spread quietly).
export function exemptFromGate(id) { const c = ctx(); if (c) c.exempt.add(idOf(id)); }
// Remembers a result for the length of this run, so a second look at the same message does not cost a second Claude call.
export async function memoized(key, fn) {
  const c = ctx();
  if (!c) return fn();
  if (!c.memo.has(key)) c.memo.set(key, Promise.resolve().then(fn));
  return c.memo.get(key);
}
export const readState = (id) => { const c = ctx(), i = idOf(id); return { inRun: Boolean(c), read: Boolean(c?.read.has(i)), understood: Boolean(c?.understood.has(i)), blindWrite: c?.blindWrite || null }; };

// THE TRACE (L46): what a run was asked and what it did, so a message that got no reply still leaves a reason that outlives the 24-hour Netlify logs.
//  noteInbound({channel, contact, text})  a lead's message this run is answering
//  noteWhy(why)                           the latest reason this run stopped or handed over (a later reason replaces an earlier one)
//  runTrace()                             { inbound, why, sent }; sent counts messages that really went to a lead (the internal ones do not count)
export function noteInbound(info) { const c = ctx(); if (c) c.trace.inbound = info; }
export function noteWhy(why) { const c = ctx(); if (c && why) c.trace.why = String(why).slice(0, 200); }
// A new lead's first message must never end with nothing sent (L54). The handler registers how to say hello; the wrapper uses it only when the run
// ended without sending and without a deliberate reason.
export const DELIBERATE_QUIET = /^(ignored|duplicate|reset|igdebug|later message will answer|answered by the run before|that message was already answered|nothing new from them|handed to the team|media burst|operator stayed quiet|not a client chat|job seeker|with team)/i;
export function setRescue(fn) { const c = ctx(); if (c) c.trace.rescue = fn; }
export async function runRescue() {
  const c = ctx(), t = c?.trace;
  if (!t?.rescue || t.sent > 0 || DELIBERATE_QUIET.test(t.why || "")) return false;
  const why = t.why || "no reason recorded";
  try { await t.rescue(why); noteWhy(`first message had no reply (${why}); welcome sent as a safety net`); return true; }
  catch (e) { console.warn("rescue failed:", e.message); return false; }
}
export const runTrace = () => ctx()?.trace || { inbound: null, why: "", sent: 0 };
// Where a bare ok() was called from: file and line, so "ended without a reason" still says where it ended.
export function callerOf(skip = 3) {
  const line = String(new Error().stack || "").split("\n")[skip] || "";
  const m = line.match(/([\w.-]+\.mjs):(\d+)/);
  return m ? `${m[1]}:${m[2]}` : "";
}

// Messages to your own team or owner (alerts, digests, replies to an order) are not messages to a lead.
export function isInternal(id) {
  const i = idOf(id);
  const own = [process.env.OWNER_NUMBER, process.env.TEAM_ALERT_NUMBER, ...String(process.env.OPERATOR_NUMBERS || "").split(",")].map(idOf).filter(Boolean);
  return own.includes(i);
}

// What the two exits call. Returns { ok: true } or throws (or, in log mode, logs and returns { ok: false, why }).
export function assertContext(to, what = "message") {
  const r = checkContext(to, what);
  const c = ctx();
  if (r.ok && c && !isInternal(idOf(to))) c.trace.sent++; // counted only when the exit lets it through
  return r;
}
function checkContext(to, what) {
  const mode = gateMode();
  if (mode === "off") return { ok: true };
  const i = idOf(to);
  if (isInternal(i)) return { ok: true };
  const c = ctx();
  let why = "";
  if (!c) why = "no-run-context";                        // a send path that was not wrapped in withChat
  else if (c.exempt.has(i)) return { ok: true };
  else if (!c.read.has(i)) why = "chat-not-read";        // the real chat was never read in this run
  else if (!c.understood.has(i)) why = "claude-not-given-the-chat";
  else if (c.blindWrite) why = `writer-not-given-the-chat (${c.blindWrite})`; // L141: the chat was read, but the reply was written without it
  if (!why) return { ok: true };
  if (c) c.blocked++;
  const line = `CONTEXT GATE (${mode}): ${what} to ${i.slice(0, 3)}…${i.slice(-3)} ${mode === "enforce" ? "blocked" : "would be blocked"}: ${why}`;
  console.error(line);
  if (mode === "enforce") throw new ContextNotRead(line, why);
  return { ok: false, why };
}
