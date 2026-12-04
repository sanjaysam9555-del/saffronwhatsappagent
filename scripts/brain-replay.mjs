// Replays real lesson chats through the brain with the live Claude key and PRINTS what it would send. Nothing is sent to anyone and nothing is saved.
// Usage: node scripts/brain-replay.mjs   (needs ANTHROPIC_API_KEY)
if (!process.env.ANTHROPIC_API_KEY) { console.error("ANTHROPIC_API_KEY is not set: run this where the agent's key is (for example `netlify dev`), or read the brain-shadow lines in the Netlify logs instead."); process.exit(1); }
import { brainTurn } from "../lib/brain.mjs";
import { newState } from "../lib/qualify.mjs";
const them = (text) => ({ from: "customer", text }), us = (text) => ({ from: "us", text });
const ig = (fields = {}, extra = {}) => ({ ...newState(fields, "Instagram", "instagram"), ...extra });
const W = "Hello,\n\nWelcome to Saffron Collective! \u{1F33C}";
const CASES = [
  ["Hi (first message)", "Hi", [], ig(), "Sana"],
  ["Anil: family wedding, then 'where your property situated' (L126)", "Where your property situated", [them("Someone in my family is getting married"), us(`${W}\n\nIs this for a wedding, a reception, or another occasion?`), them("Where your property situated")], ig({}, { stage: "asking", asked: "occasion", greeted: true }), "Anil Bhalla"],
  ["Vartika: Rishikesh (L126)", "Rishikesh", [them("Hi I want to plan a wedding"), us(`${W}\n\nWhich city or destination are you considering?`), them("Rishikesh")], ig({ occasion: "Wedding" }, { stage: "asking", asked: "location", greeted: true, numAfter: "occasion" }), "Vartika Saxena"],
  ["Customised packages near Rishikesh (L124)", "Do you offer customized packages near Rishikesh?", [them("Do you offer customized packages near Rishikesh?")], ig(), "Rahul"],
  ["Decor price", "What is the price for just decoration?", [them("Hello"), us(`${W}\n\nIs this for a wedding, a reception, or another occasion?`), them("What is the price for just decoration?")], ig({}, { stage: "asking", asked: "occasion", greeted: true }), "Meera"],
  ["Wants a call", "Can we talk on a call tomorrow?", [them("Can we talk on a call tomorrow?")], ig(), "Karan"],
  ["Sidestep: asked the date, she asks about venues", "Do you also help with venues?", [them("Hi"), us(`${W}\n\nIs this for a wedding, a reception, or another occasion?`), them("Wedding"), us("What date are you planning your event for? An approximate month is fine too."), them("Do you also help with venues?")], ig({ occasion: "Wedding" }, { stage: "asking", asked: "date", greeted: true, numAfter: "occasion" }), "Isha"],
  ["Is 12 Dec free? (must hand over)", "Are you free on 12 December 2026?", [them("Wedding on 12 December 2026 in Jaipur, are you free?")], ig(), "Dev"],
  ["Declines number", "I don't want to share my number here", [them("Hi"), us("May I have your mobile number, so our Founders can share the right details?"), them("I don't want to share my number here")], ig({ occasion: "Wedding", date: "Feb 2027" }, { stage: "asking", asked: "number", greeted: true, numAfter: "date" }), "Zoya"],
];
for (const [title, text, history, q, name] of CASES) {
  const r = await brainTurn({ channel: "instagram", name, text, history, q });
  console.log(`\n=== ${title}\nLEAD: ${text}`);
  if (!r) { console.log("-> old path (brain returned nothing)"); continue; }
  if (r.route !== "reply") { console.log(`-> old path: ${r.why}`); continue; }
  console.log(`READ: ${r.read} | topic: ${r.topic} | next: ${r.next || "-"} | kind: ${r.kind}${r.handover ? " | HANDOVER to team" : ""}\nSAVED: ${JSON.stringify(r.q.fields)}\nREPLY:\n${r.reply}`);
}
