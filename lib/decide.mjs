// CLAUDE DECIDES FIRST (L147, Aadya). One decision per message, made before anything else: Claude is given the whole chat and what we
// hold, says what it read, and picks ONE or TWO actions from the menu below. The flow's approved messages are the menu, never the driver:
// code only carries out what was chosen, with the fixed words and facts, and refuses a choice that contradicts the reading itself
// (a call question to someone who said she cannot take a call; anything at all while a person from our team is answering).
import { parseModelJson, textOf } from "./claude.mjs";
import { ORDER, questionFor, confirmText, CALL_INVITE, CLOSE_LINE, normalizeRequirement } from "./qualify.mjs";
import { priceAnswer, inclusionsAnswer, contactFull, SERVICE_FACTS, NEVER_REFUSE, checkFlowAnswer, refuses, TEAM_EMAIL, TEAM_CALL_NUMBER } from "./facts.mjs";

const MODEL = () => process.env.CLAUDE_MODEL || "claude-sonnet-5-5";
const clip = (s, n = 400) => String(s ?? "").slice(0, n);

// The menu. Each entry: what it sends, in whose words.
export const ACTIONS = {
  ask_next: "Ask for ONE missing detail (set \"field\"). The question itself is our approved wording; you may add one short warm line in \"words\".",
  send_summary: "Everything we need is in (or they could not say and it is to be decided later): send the summary of what we noted and ask them to confirm.",
  offer_call: "Invite them to a 20-minute call with our Founders (approved wording). ONLY if a call has not been declined or put off.",
  send_times: "They chose a Google Meet or a phone call in so many words: send the open times from the calendar. A thank-you or an 'ok' is never a choice.",
  answer_fees: "They asked what we charge: send the published fees for what they want (fixed text, never your figures).",
  answer_inclusions: "They asked what we cover or what is included: send the published list (fixed text).",
  share_contact: "They asked for our email, number or how to reach us: send them (fixed text).",
  answer: "Answer their question in your own short words, ONLY from the facts given. No prices, no promises, no dates we are free.",
  continue_in_chat: "They cannot or do not want a call now: accept that warmly in \"words\", invite them to share what they like here or by email, and tell them our team will reply. No call question.",
  stay_quiet: "Nothing here needs an answer from us: a bare ok/thanks/emoji, a reply meant for the person from our team who is writing, or a chat a person is handling.",
  hand_to_team: "It needs a person (a complaint, money or commitments, something we cannot answer from the facts). Optional one short holding line in \"words\".",
  close: "They do not need us: one short gracious line, nothing more.",
};

export const decideSystem = (offer) => `You are the first reader of every message that reaches Saffron Collective, a luxury wedding and event planning company in Gurugram. Nothing is sent to this lead unless you choose it.

Read the WHOLE chat, oldest first, before you choose. Work out: what they want, what they have already told us, what they declined or could not say, whether a call has been wanted, declined or put off, and whether a person from our team (lines marked "US (team)") is answering them right now.

Then choose ONE action, or TWO when their message needs two things (for example fees and what we cover). The whole message may hold at most one question.

The actions:
${Object.entries(ACTIONS).map(([k, v]) => `- ${k}: ${v}`).join("\n")}

Rules that come from real mistakes:
- Answer what they asked before anything we want from them. If they asked for fees or details, they get those, not a question about a call.
- Believe a no the first time. "I'm travelling", "can't get on a call", "not now", "just want a general idea": the call is declined or put off. Do not offer it again in this reply; use continue_in_chat if nothing else is needed.
- "I'm not sure", "haven't decided": that is their answer. Record it in "undecided" and never ask that detail again.
- Never ask for a detail they have already given anywhere in the chat, on any earlier line.
- If a person from our team has written after the lead's previous message, the chat is theirs: stay_quiet.
- A bare acknowledgment with nothing open: stay_quiet.
- Details to collect, in this order, only if missing: occasion, date, location, guests, requirement (full planning, decoration only, or both). The mobile number is asked on Instagram only.
- ${NEVER_REFUSE}

Facts you may use in "words" (nothing else is known to you):
${Array.isArray(SERVICE_FACTS) ? SERVICE_FACTS.map((f) => `- ${f}`).join("\n") : String(SERVICE_FACTS)}
- Email: ${TEAM_EMAIL}. Team phone: ${TEAM_CALL_NUMBER}.
${offer?.text ? `- What we are advertising now (share when it applies: ${clip(offer.when, 200)}): ${clip(offer.text, 1200)}` : ""}

"words" are short, warm, plain, in paragraphs, with no dashes used as punctuation and at most one flower emoji. Never write a price or a figure.

Output ONLY JSON:
{"read":"one or two sentences: what they said and want","known":{"occasion":"","date":"","location":"","guests":"","requirement":"","number":""},"undecided":[],"call":"not_raised|wanted|declined|deferred|booked","call_kind":"|meet|phone","team_is_answering":false,"actions":[{"do":"<action>","field":"","words":""}],"why":"one short sentence"}`;

export const lineOf = (m) => `${m.from === "customer" ? "THEM" : m.by === "team" ? "US (team)" : m.by === "agent" ? "US (agent)" : "US"}: ${clip(m.text, 500)}`;

// Whose message was it? Our own record of what the agent sent (contact.sentLog, L142) tells the agent's lines from a person's.
export function markSenders(history = [], sentLog = []) {
  if (!sentLog.length) return history;
  const first = Math.min(...sentLog.map((e) => e.t));
  const norm = (t) => String(t || "").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 50);
  return history.map((m) => {
    if (m.from === "customer" || !m.t || m.t < first - 150_000) return m;
    const ours = sentLog.some((e) => Math.abs(e.t - m.t) <= 150_000 && (norm(e.text) === norm(m.text) || /^\(our .* message/.test(e.text)));
    return { ...m, by: ours ? "agent" : "team" };
  });
}

export async function decide({ channel = "WhatsApp", name = "", history = [], held = {}, offer = null, timeoutMs = 22_000 } = {}) {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const chat = history.slice(-40).map(lineOf).join("\n") || "(no messages)";
  const heldLine = Object.entries(held || {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${clip(v, 80)}`).join("; ") || "nothing saved yet";
  const content = `Channel: ${channel}\nLead's name: ${clip(name, 40) || "unknown"}\nWhat our records hold: ${heldLine}\n\nThe chat, oldest first (the last THEM lines are what you are answering):\n${chat}`;
  // A failure says why (L147): the first replay came back "could not be reached" for every turn with nothing to tell a cap that was
  // too small from a refused request. why: "http 4xx", "cut off at the token cap", "not JSON", or the error's own name.
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL(), max_tokens: Math.max(4000, 1000), system: decideSystem(offer), messages: [{ role: "user", content }] }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) { const why = `http ${res.status}: ${clip(await res.text().catch(() => ""), 160)}`; console.log(`decide: ${why}`); return { failed: why }; }
    const body = await res.json();
    const d = parseModelJson(textOf(body));
    if (!d) { const why = body?.stop_reason === "max_tokens" ? "cut off at the token cap" : `not JSON: ${clip(textOf(body), 120)}`; console.log(`decide: ${why}`); return { failed: why }; }
    return d;
  } catch (e) { console.log(`decide: ${e?.name || "error"}`); return { failed: e?.name === "TimeoutError" ? "Claude took too long" : String(e?.name || "error") }; }
}

const has = (v) => Boolean(v) && !/^(pending|not shared|unknown|n\/a|-)$/i.test(String(v).trim());
const okWords = (w) => { const t = String(w || "").trim(); return t && checkFlowAnswer(t) && !refuses(t) && !/₹|\brs\.?\s?\d|\blakh|\bcrore/i.test(t) ? t : ""; };
const noCallAsk = (t) => String(t || "").split(/\n\n+/).filter((p) => !/\b(google meet|video call|phone call|20-minute call|call with our founders)\b[^?]*\?/i.test(p)).join("\n\n").trim();

// The code's half: the choice is held to the reading. Returns the final plan { actions, notes } (notes say what was refused and why).
export function settle(d = {}, { channel = "WhatsApp" } = {}) {
  const notes = [];
  let actions = (Array.isArray(d.actions) ? d.actions : []).filter((a) => a && ACTIONS[a.do]).slice(0, 2);
  if (!actions.length) return { actions: [{ do: "hand_to_team", words: "" }], notes: ["no usable choice came back: a person looks"] };
  if (d.team_is_answering && actions.some((a) => a.do !== "stay_quiet")) { notes.push("a person from the team is answering: nothing is sent"); return { actions: [{ do: "stay_quiet" }], notes }; }
  const callOff = d.call === "declined" || d.call === "deferred";
  if (callOff && actions.some((a) => a.do === "offer_call" || a.do === "send_times")) {
    notes.push("they said they cannot take a call: the call is not offered");
    actions = actions.filter((a) => a.do !== "offer_call" && a.do !== "send_times");
    if (!actions.length) actions = [{ do: "continue_in_chat", words: "" }];
  }
  if (actions.some((a) => a.do === "send_times") && !/^(meet|phone)$/.test(String(d.call_kind || ""))) {
    notes.push("they have not chosen a video or a phone call: times are not sent"); actions = actions.map((a) => (a.do === "send_times" ? { do: "offer_call", words: a.words } : a));
  }
  const known = d.known || {}, undecided = new Set(d.undecided || []);
  const missing = [...ORDER, ...(channel === "Instagram" ? ["number"] : [])].filter((k) => !has(known[k]) && !undecided.has(k));
  actions = actions.map((a) => {
    if (a.do !== "ask_next") return a;
    if (missing.includes(a.field)) return a;
    notes.push(`"${a.field || "?"}" is already answered or was left undecided: it is not asked`);
    return missing.length ? { ...a, field: missing[0] } : { do: callOff ? "continue_in_chat" : "send_summary", words: a.words };
  });
  const askers = new Set(["ask_next", "send_summary", "offer_call", "send_times"]);
  if (actions.filter((a) => askers.has(a.do)).length > 1) { notes.push("one question to a message"); let seen = false; actions = actions.filter((a) => !askers.has(a.do) || (!seen && (seen = true))); }
  return { actions, notes, missing };
}

// The exact words that would go out. times: the calendar's open times as text (the preview shows a placeholder).
export function render(d = {}, plan = {}, { name = "", text = "", times = "" } = {}) {
  const known = { ...(d.known || {}) };
  for (const k of d.undecided || []) if (!has(known[k])) known[k] = "To decide on the call";
  if (has(known.requirement)) known.requirement = normalizeRequirement(known.requirement);
  const callOff = d.call === "declined" || d.call === "deferred";
  const parts = [];
  for (const a of plan.actions || []) {
    const w = okWords(callOff ? noCallAsk(a.words) : a.words); // the call question is taken out first, then the words are checked
    if (a.do === "stay_quiet") return { send: false, text: "", handover: false };
    if (a.do === "ask_next") parts.push([w, questionFor(a.field)].filter(Boolean).join("\n\n"));
    else if (a.do === "send_summary") parts.push(confirmText(name, known, w));
    else if (a.do === "offer_call") parts.push([w, CALL_INVITE].filter(Boolean).join("\n\n"));
    else if (a.do === "send_times") parts.push([w, times || "[the next three open times, read from the calendar when this is sent]"].filter(Boolean).join("\n\n"));
    else if (a.do === "answer_fees") parts.push(priceAnswer(has(known.requirement) && !/decide/i.test(known.requirement) ? known.requirement : text));
    else if (a.do === "answer_inclusions") parts.push(inclusionsAnswer(text));
    else if (a.do === "share_contact") parts.push(contactFull());
    else if (a.do === "close") parts.push(CLOSE_LINE);
    else if (a.do === "continue_in_chat") parts.push(w || `That is absolutely fine. Please share whatever you like right here, or write to us at ${TEAM_EMAIL}, and our team will come back to you. \u{1F33C}`);
    else if (a.do === "answer" || a.do === "hand_to_team") { if (w) parts.push(w); }
  }
  const handover = (plan.actions || []).some((a) => a.do === "hand_to_team" || a.do === "continue_in_chat");
  const out = parts.filter(Boolean).join("\n\n").trim();
  return { send: Boolean(out), text: out, handover };
}

// The internal check: the real chat is replayed, and at each point where the lead had written, Claude decides afresh. Nothing is sent.
// Consecutive messages from the lead are one turn (one reply to a burst). Returns [{ them, was, plan, text, read, notes }].
export async function replay({ channel, name, history = [], held = {}, offer = null, turns = 6, decideFn = decide } = {}) {
  const points = [];
  for (let i = 0; i < history.length; i++) if (history[i].from === "customer" && history[i + 1]?.from !== "customer") points.push(i);
  const chosen = points.slice(-Math.max(1, Math.min(turns, 8)));
  return Promise.all(chosen.map(async (i) => {
    let j = i; while (j > 0 && history[j - 1].from === "customer") j--;
    const next = history.slice(i + 1); const stop = next.findIndex((m) => m.from === "customer");
    const was = (stop === -1 ? next : next.slice(0, stop)).map((m) => `${m.by === "team" ? "(team) " : ""}${clip(m.text, 220)}`);
    const d = await decideFn({ channel, name, history: history.slice(0, i + 1), held: {}, offer });
    if (!d || d.failed) return { them: history.slice(j, i + 1).map((m) => clip(m.text, 300)), was, failed: d?.failed || "no key" };
    const plan = settle(d, { channel });
    const out = render(d, plan, { name, text: history.slice(j, i + 1).map((m) => m.text).join("\n") });
    return { them: history.slice(j, i + 1).map((m) => clip(m.text, 300)), was, read: d.read, call: d.call, plan: plan.actions.map((a) => a.do + (a.field ? `:${a.field}` : "")), notes: plan.notes, text: out.send ? out.text : "(nothing is sent)", handover: out.handover };
  }));
}
