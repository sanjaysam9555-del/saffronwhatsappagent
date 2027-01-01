# Lessons from Swati's feedback

Every entry is a real mistake the agent made in a real chat. This is the one place that keeps all of them: what happened, the rule it became, the test that proves it is fixed and the commit that fixed it.

How to add one (do this every time Swati corrects something, before calling it fixed):
1. Add an entry below, copying the shape of the others.
2. `Test:` is a piece of the title of a test in test/ that covers it. `test/lessons.test.mjs` fails if no test has that text in its title, or if the commit does not exist.
3. If the mistake is a type that can be spotted in the message itself, add it to lib/guard.mjs with a test in test/guard.test.mjs and name it in `Guard:`.
4. Put the one-line rule in docs/AGENT_RULES.md (CLAUDE.md is kept short; the pre-commit hook fails a code commit without the test, this entry and the rule line).

Entries are in the order they were learned.

## L01 Short first reply, plain wording
- Date: 2026-10-23
- Chat: first replies on Instagram and WhatsApp
- Went wrong: the first reply was long and wordy.
- Rule: Hello Name, a welcome line, one more line, then one question. Names are used only when the profile name is a person. An unclear first message gets the fixed welcome "How can we help you?" and not a written question.
- Test: the first reply from Claude is short
- Commit: b749ab0

## L02 Vendors get the sign-up link, not the client questions
- Date: 2026-10-23
- Chat: vendors who introduced themselves
- Went wrong: vendors were treated as clients.
- Rule: a vendor gets a greeting and the sign-up link, using the name and business they gave. A vendor who writes again after the link is not asked client questions.
- Test: a vendor who introduces themselves gets a greeting and the sign-up link
- Commit: 4e67482

## L03 Two quick messages must not both be answered
- Date: 2026-10-25
- Chat: Instagram leads who sent two messages together
- Went wrong: both messages were answered and the same question was asked twice.
- Rule: one message at a time per chat (lock), re-read the chat, then decide. A quick follow-up never re-asks the question just asked.
- Test: two quick messages from one chat are handled one at a time
- Commit: 22b8785

## L04 Book the call at once; the email is never a condition
- Date: 2026-10-25
- Chat: leads choosing a call time
- Went wrong: the booking waited for an email the lead did not want to give.
- Rule: a number or an email is enough to book at once. The email is asked for once afterwards and added to the same event.
- Test: a number is enough to book at once
- Commit: 5f5245c

## L05 One calendar event per person
- Date: 2026-10-25
- Chat: Instagram leads who gave an email or number after booking
- Went wrong: a second event was created, or the booking was refused.
- Rule: a booking adopts the event that exists (by name, number or guest). A late email or number goes onto it.
- Test: one event per person
- Commit: f4d2b14

## L06 Incomplete numbers are asked for again, once
- Date: 2026-10-25
- Chat: Meghna (Instagram)
- Went wrong: a number with a digit missing was treated as "not shared".
- Rule: ask once for the full number with the country-code note. A short number sent while another question is open is asked about once and never stored as that answer. A full number sent late is saved and thanked.
- Test: a number with a digit missing is asked for again
- Test: an incomplete or late number is handled wherever the chat is
- Commit: 448a5a4

## L07 A typed message and its phone card are read once
- Date: 2026-10-25
- Chat: Meghna (Instagram)
- Went wrong: "could not read it, please type again" was sent twice although she had typed it.
- Rule: read the message that came before the card and answer once.
- Test: a typed message followed by its phone card is read from before the card
- Commit: e346410

## L08 A correction replaces what we saved
- Date: 2026-10-25
- Chat: Meghna ("please rectify the occasion as wedding")
- Went wrong: the correction was treated as a new answer and the same question was asked again.
- Rule: a correction replaces the saved detail. It reaches the questions, the summary, the lead record, the sheet and the calendar event.
- Test: a correction replaces what we hold
- Test: a correction Claude recognised
- Commit: e346410

## L09 Check a time is still free before confirming it
- Date: 2026-10-25
- Chat: Hritika (3:30 pm was held by another lead)
- Went wrong: "Lovely, that time" was sent for a time that was taken.
- Rule: re-check the time just before confirming. If it was taken, say so and offer new times.
- Test: a time taken while they were choosing is caught
- Commit: 5f5245c

## L10 Offer new times, apologise first when we caused the confusion
- Date: 2026-10-25
- Chat: Hritika, Meghna, Shubham (owner orders)
- Went wrong: nobody told the lead their time was gone, and a confusing message was followed by nothing.
- Rule: the owner can have the agent re-offer times, with the details given, a note, and an apology first. The chat goes back to the agent afterwards.
- Test: ownerCommand: re-offer times to an Instagram lead whose chosen time is gone
- Test: re-offering times can answer the lead's question first
- Commit: ef4e2f2

## L11 Read the whole chat first, and never send the same message twice
- Date: 2026-10-26
- Chat: Meghna ("how can we ensure the agent reads the context first")
- Went wrong: rules answered the latest message alone.
- Rule: the recent chat, what we have saved and the last question asked are read before any rule answers. A repeat means the agent has not understood: a person takes over (reason repeating-itself).
- Test: understand: the chat is laid out clearly
- Test: understand: an identical message to the one we just sent is a repeat
- Guard: same-question
- Commit: 9e918de

## L12 "What is the call for?" has a fixed answer, and a number shared with it is kept
- Date: 2026-10-26
- Chat: Shubham
- Went wrong: the question went to a person and the number she shared was lost.
- Rule: answer what the call is about, keep the number, then ask Meet or phone again.
- Test: call stage: 'what is the purpose of the call' is answered
- Commit: 33cedc7

## L13 Vendors get no photo or reel welcome, and files together get one reply
- Date: 2026-10-26
- Chat: Paras and "Anchor" (WhatsApp)
- Went wrong: photos, reels and links sent together each got a welcome; vendors got replies to every share.
- Rule: take the chat lock, re-read, then decide. Vendors get no media welcome.
- Test: media on its own: no welcome for a vendor
- Guard: welcome-twice
- Commit: e58f78d

## L14 An occasion must be a real event; the owner's details are the truth
- Date: 2026-10-26
- Chat: Meghna ("Apologies" saved as her occasion)
- Went wrong: "Apologies Apologies" was saved as the occasion. The corrected number was kept but the other details were left out, and the sheet and the calendar still showed the old ones.
- Rule: an occasion is an event (wedding, engagement, birthday). An unclear answer is asked about again once, then kept as Others. Details the owner states replace saved ones in the lead record, the sheet and the calendar event.
- Test: an occasion must be an occasion
- Test: owner-stated details replace saved ones
- Test: ownerCommand: correct what is saved about a lead
- Commit: d9b78cc

## L15 Confirmation and reminders must not arrive back to back
- Date: 2026-10-26
- Chat: Meghna (confirmed 6:42, reminded 10:00)
- Went wrong: the WhatsApp confirmation and the day-before reminder arrived hours apart. "This counts as pester."
- Rule: no day-before reminder within 18 hours of the booking or confirmation, and no hour-before reminder within 3 hours.
- Test: call reminders never pester
- Commit: 5171970

## L16 One flower per message, direct answers
- Date: 2026-10-26
- Chat: Shubham ("too many smileys and indirect answers")
- Went wrong: several flowers in one message, and filler thanks before the answer.
- Rule: at most one flower per message. Answer what was asked, plainly.
- Test: one flower per message
- Guard: one flower per message (oneEmoji)
- Commit: 3536d29

## L17 A vendor who already has the link gets no repeated replies
- Date: 2026-10-26
- Chat: Sunita Kashyap, Paras, "Anchor"
- Went wrong: "Thank you, please complete onboarding" and reminders were sent again and again.
- Rule: a vendor who already has the sign-up link and then shares details, a number, photos or reels gets no reply (stay_quiet). At most one operator reply per vendor every 3 hours. A reply that only rephrases our last message is skipped.
- Test: vendors who already have the link
- Guard: link-twice
- Commit: 4e5c86a

## L18 Someone who joined a business we already work with is not a vendor to onboard
- Date: 2026-10-26
- Chat: Ankit D Srivastava, Karma Lake Lands Golf Resort
- Went wrong: he said he had recently joined a property that is already in our vendor list, and got the vendor welcome and the sign-up link.
- Rule: thank-you only, no link. The team is told to update the vendor record (vendor-contact-change).
- Test: someone who joined a business we know gets a thank-you
- Commit: 5fb6a8e

## L19 The answer belongs to the question we last asked
- Date: 2026-10-26
- Chat: Aishvarya (Instagram)
- Went wrong: after a check-in asked for the date, "March 2027" was read as the answer to the old number question and she got the number speech. Then "120-150" guests was read as an incomplete phone number, and "Number of guests" brought the number speech again.
- Rule: a check-in records the question it asked. A count or range is never a phone number. The number speech goes only to someone who avoided the number question.
- Test: Aishvarya: a guest range is not a phone number
- Test: guard (Aishvarya)
- Guard: number-ask-misplaced
- Commit: c680b7a

## L20 Only write to Instagram inside the 24-hour window, and ask once without insisting
- Date: 2026-10-22
- Chat: Instagram leads in general
- Went wrong: messages must not be sent after Meta's window closes, and a lead who does not share something must not be chased.
- Rule: Instagram is written to only within 24 hours of the lead's last message. If a detail is not shared, ask once and move on.
- Test: Instagram flow: number asked first, any country accepted, deferral handled without pushing
- Test: ownerCommand: ambiguous, missing, closed window and unsafe text send nothing
- Commit: ab6462b

## L21 Do not ask what the lead has just answered
- Date: 2026-10-27
- Chat: Tulsi Mittal (Instagram)
- Went wrong: she sent her number (typed, then as a phone card) and answered "Which city or destination?" within about a minute. Our reply to the number asked for the city again, and only the next reply dealt with her answer. The logs show six messages in about 60 seconds, each its own run, 7 to 15 seconds apart, while messages were only grouped when they came within 5 seconds. Each reply was written from what she had sent when its run started.
- Rule: messages within 8 seconds are one burst. Before a reply goes out, if she has sent something newer that already answers the question we are about to ask, that question is left out and her newer message gets the next one.
- Test: Tulsi: a question the lead has already answered
- Commit: 4b50713

## L22 Claude must read the whole chat, not the part Instagram has shown so far
- Date: 2026-10-27
- Chat: Tulsi Mittal (Instagram), found from the logs
- Went wrong: Swati's Meta app reads each Instagram chat for the agent, and it works. But in Tulsi's burst it returned one message, twice, and that short list replaced our own record of the chat, which had more. The agent read a shortened chat. Only first-touch runs logged how much of the chat was read, so it could not be checked for later turns.
- Rule: the chat given to Claude is Instagram's list completed with our own record (nothing twice, newest last). Every read logs how many messages it used (counts only, never the text).
- Test: Tulsi: when Instagram's chat lags behind
- Commit: 6c2af9c

## L23 A CV is not a vendor sign-up
- Date: 2026-10-27
- Chat: +91 82096 93847 (WhatsApp)
- Went wrong: he wrote about working at Saffron (event execution, vendor coordination, client handling, sales), asked about relevant openings and shared his CV. The agent sent "Thank you for your interest in working with Saffron Collective! Please create your vendor profile here" with the vendor sign-up link.
- Rule: someone asking for a job or sharing a CV gets a fixed thank-you with no link and no event questions. The team is told (Needs Team: job-enquiry) and the chat is left alone afterwards. This is checked before the vendor and money rules, by the operator, by the hourly supervisor, and again by the check before sending. Words like "resume", "opening" or "job" alone are not enough ("can we resume tomorrow", "any openings on 12 December", "great job").
- Test: a CV or a job enquiry gets a thank-you
- Test: the operator routes a job seeker to the thank-you
- Test: guard: the vendor sign-up link is never sent to someone sharing a CV
- Guard: link-to-job-seeker
- Commit: c63bcb8

## L24 Words that come with a file are read
- Date: 2026-10-27
- Chat: +91 86881 14882, "Rehman here" (WhatsApp)
- Went wrong: he sent a file named "Resume .pdf" with the words "Rehman here, I work as freelancer" at 11:06 PM. Every file or photo on WhatsApp went to the plain welcome path, which never looked at the words or the file name, so he got "Welcome to Saffron Collective. Thank you for sharing this. How can we help you?". The job-seeker check in L23 only reads text, so it would not have caught this either.
- Rule: a file or photo that comes with words is read like any other message. A file named like a CV is noted as "[sent a resume]" and handled as a job enquiry. Only a file with no words and no CV name gets the plain welcome. Each media event logs its type, caption length and whether a file name arrived (lengths only).
- Test: Abdur: a resume sent as a file with a caption is read
- Commit: 32e4a4c

## L25 A call nobody picked up needs a next step
- Date: 2026-10-27
- Chat: Nikunj (WhatsApp), a booked call where the lead did not pick up
- Went wrong: the call was booked and the details sent, the team rang and got no answer, and then nothing: no one was told, nothing was scheduled, and the chat sat silent. There was no way to see which booked calls had been missed, and the agent never followed up.
- Rule: a call counts as missed only when the team's own message after the call says so ("tried calling", "could not connect"...) or the owner orders "agent, missed call <name>"; when nobody has said, the team is asked once. The agent then writes itself: first a QUESTION ("we could not connect last time, would you like to connect at a different time?", no times, no flower), and only when the lead says yes, new times (the same calendar event is moved, never a second one). No answer: a short follow-up a day later and a last note two days after that, then the lead is marked cold and the team is told once. Never more than three messages, only 9 am to 8 pm IST, inside the 24-hour window as a chat message and otherwise as the approved template (without one, the team gets a line to do it by hand). A "no" gets a polite close. Anything else the lead says is answered in context like any finished chat (Swati: "handle that conversation as you handle other conversations"); only a request to move the call that cannot be moved from here goes to a person. If the lead wrote after the call time, or the team is already talking to them, the agent stays out. Team messages written before our question never block the lead's answer; a person writing after it does.
- Test: missed call (Nikunj): the first message is the question
- Test: missed call: only the team's words or the owner make it a missed call
- Test: missed call: three messages at most, spaced, then cold
- Test: missed call: how the lead's answer is read
- Test: owner order 'missed call'
- Commit: 7719e6b

## L26 A reply is never one block of text
- Date: 2026-10-27
- Chat: Shriya Verma (Instagram), Rishikesh wedding on 19th and 20th Feb
- Went wrong: both replies Claude wrote for her went out as one long paragraph (a greeting, a fact and a question run together), while every fixed message we send is in short paragraphs. They were hard to read on Instagram.
- Rule: every outgoing message is shaped into short paragraphs on both channels: the first sentence alone, the middle together, a closing question alone. A message that already has line breaks (a list of times, a fixed text) is never touched.
- Test: Shriya: a reply written as one block of text
- Commit: 43a3794

## L27 A correction must show in the summary
- Date: 2026-10-27
- Chat: Ajay, ajayrtale (Instagram), Jaipur wedding on 15 Jan 2027
- Went wrong: the summary said "Looking for: Decoration only". He wrote "looking for venue, decor and events". The agent said "Thank you, we have updated it." and showed the summary again, still "Decoration only", because any answer containing "decor" was saved as Only Decoration. It also thanked him twice in one message ("Thank you, we have updated it." and "Thank you Ajay!"). He then wrote "wrong" and was passed to the team with the holding message, with no question about what was wrong.
- Rule: what they are looking for is Planning + Decoration whenever décor comes with anything more (a venue, events, coordination, catering...); "Only Decoration" only when it is just décor. A corrected summary carries one thank-you. A bare "wrong" is asked about once ("Which detail should we correct?") and the next answer is read as the correction.
- Test: Ajay: 'venue, decor and events' is not saved as Only Decoration
- Commit: 6f7901a

## L28 What a price includes is answered from the website
- Date: 2026-10-27
- Chat: Kajal Malkani, ikavi_26 (Instagram)
- Went wrong: after the price list she asked "What does 3 lakh include" and was handed to the team with a holding message; her next message, "What's included in ₹3.5 lakh?", got no reply at all because the chat was already paused. The questions have no price keyword, so they were treated as unknown questions. The website's pricing page says exactly what each tier includes.
- Rule: a question about what is included, covered or delivered (an amount, a tier or just "what do I get") gets the published inclusions from saffroncollective.in/pricing, word for word, fixed in lib/facts.mjs and never written by the AI: the tier she named, or all three with the pricing link. An amount that is not a tier's published start price is never repeated back as something we offer. This works in the questions, after the summary, in finished chats and in the first-contact route, on both channels.
- Test: Kajal: 'what does 3 lakh include' is answered from the pricing page
- Commit: 070ca7c

## L29 A confirmation is not only a message that starts with "yes"
- Date: 2026-10-28
- Chat: Shruti Singh (Instagram), full planning, Patna or closer
- Went wrong: she answered the summary with "This is completely correct." The agent only counted messages that start with words like yes, correct or ok as a confirmation, so this was read as extra information: "Thank you, we have noted this. Our planner will review everything and be in touch shortly." The call was never offered, so there was no time to choose and no booking.
- Rule: a confirmation also includes phrases like "this is completely correct", "all the details are correct" and "that's right" (short, no negation). A "yes, but..." or "all correct except..." is a correction, never a confirmation. A confirmed summary always leads straight to the call offer.
- Test: Shruti: 'This is completely correct' confirms the summary
- Commit: 35e1dda

## L30 Never ask to confirm what the lead has already confirmed
- Date: 2026-10-28
- Chat: Shruti Singh, WhatsApp (after confirming on Instagram)
- Went wrong: she wrote "This is completely correct." in the Instagram chat. The WhatsApp summary that followed still said "Please confirm if this is correct, or reply here with anything you would like to add", asking for the same confirmation a second time.
- Rule: a lead whose Instagram chat is already past the confirmation step gets the confirmed template (lead_confirmed_v1, setting CONFIRMED_TEMPLATE_NAME): "This is what we have noted... If you would like to change anything, just reply here and let us know." Their WhatsApp reply then carries on where the Instagram chat is (the call offer, or a booked call), never back to "please confirm". Until the template is approved and set, the usual template is used.
- Test: Shruti: a lead who already confirmed on Instagram is not asked to confirm again
- Commit: 782ea28

## L31 A missed-call text is not a missed call once the team has spoken to the lead
- Date: 2026-10-28
- Chat: Meghna Sethi, WhatsApp (call booked, then spoke)
- Went wrong: at 9:00 AM the agent wrote "We tried to reach you for our call but could not connect last time", although the call had taken place: the night before the team had sent the Drive link, the wedding-services page ("like we discussed on call") and the portfolio. The agent had counted an earlier "tried calling" text (or the owner's flag) and never noticed that the team wrote to her afterwards.
- Rule: the team's "tried calling" counts only while it is the team's last word on the chat. Any other team message after it (or after the owner's "missed call" order) means they got through: the agent skips the call ("the team has been in touch").
- Test: missed call (Meghna): a 'tried calling' text followed by the team speaking to the lead is not a missed call
- Commit: 9828b66

## L32 Every message we send that asks something must save what we asked
- Date: 2026-10-29
- Chat: Kapil, @kn.follows (Instagram lead), WhatsApp
- Went wrong: at 10:00 AM the "we would like a few more details: event date, location and what you need from us" template went out (greeting him as "Hi @kn.follows"). It saved no conversation state. At 11:38 he answered "Planning in the coming year, dates not finalized" and the agent treated him as a stranger writing for the first time: the AI front desk guessed "money" and handed him to the team with "a member of our team will get back to you", without asking his location or offering a call. A further gap: "dates not finalized" is a real answer, but would have been asked again as a vague date.
- Rule: any template or message that asks the lead something (the summary, the "few more details" message, a check-in) records the question it asked (waStateAfterFinish, waStateAfterSummary), so the reply is read as its answer. A lead we wrote to first (a sheet row and our last message in the chat) is never treated as a stranger, even if the state was not saved (sheetLead). A profile handle ("@name") is not a first name: the greeting says "there". "Not finalized", "not fixed", "not decided" count as a date answer, asked about once at most.
- Test: Kapil: a reply to the 'few more details' message is read as the answer, not handed to the team as a stranger
- Commit: 6aab647

## L33 "Read the chat first" must hold at every door, not only in the question flow
- Date: 2026-10-29
- Chat: Kapil, @kn.follows (same chat as L32)
- Went wrong: the rule "read the whole chat before answering" was built into the question flow (understandChat) but not into the older front-desk router, which a lead reaches when no state is saved. The router was given the chat, but the line telling it what we know said "A contact we have not spoken to before", contradicting the chat. It then chose "hand to team: money" for "dates not finalized", a message with no money in it.
- Rule: wherever the AI decides what to do with a message it is told when we wrote first ("most likely the answer to our last message, never a stranger"). A handover for "money" is accepted only when their words contain money (price, payment, discount, advance, availability); otherwise, in a chat we started, the questions carry on.
- Test: Kapil: the router is told we wrote first, and cannot hand over as 'money' a reply that has no money in it
- Commit: 85c369d

## L34 Audit: no single word decides, and nothing is sent before the chat is read
- Date: 2026-10-29
- Chat: found while auditing after Kapil (L32, L33); no new chat yet, but each of these would have hit a real lead
- Went wrong: the same mistake as Kapil sat in other places. (1) A stop word ("not interested", "don't call") inside a longer message put the lead on the do-not-contact list: "not interested in a video call, phone please" would have ended the chat for good. (2) "already booked" or "paid the" made a lead an existing client: "we already booked the venue" was handed to the team. (3) "budget" or "advance" made a message money: "book in advance" was handed to the team. (4) The words "link", "join" or "register" sent the vendor sign-up link before the front desk read the chat: a client asking for "the Meet link" could get it. (5) The scheduled "summary / a few more details" sender read no chat at all: it could message someone the team was already speaking to, or someone mid-questions with the agent.
- Rule: a stop is short and stands alone (isOptOut); the same words in a longer message are read normally and the team is told (possible-opt-out), no do-not-contact flag. Existing client needs "with you/us" or the advance/final payment to us. Money needs a payment word ("advance payment", not "in advance"; a volunteered budget is noted). The vendor link goes on words alone only for an unmistakable offer of services; anything softer goes to the front desk with the chat. Every scheduled message to a lead reads the chat first and sends nothing if the team has the chat, the lead is mid-questions, the lead wrote last (chatHolds), or the chat cannot be read; the same on Instagram when the chat is with the team.
- Test: audit: one word never decides (opt-out, existing client, money, vendor link, scheduled sends)
- Commit: 901c31c

## L35 The one rule, enforced where messages leave: read the chat, hand it to Claude, then send
- Date: 2026-10-29
- Chat: Swati after Kapil (L32 to L34): "no message goes out without reading the context, no matter where or what the chat is"
- Went wrong: "read the chat first" was a habit built into some paths, not something the system enforced. Each time a new path (a scheduled job, the front desk router, a template send) missed it, a lead got a wrong message. Fixing paths one by one left the next unwritten path open.
- Rule: nothing is sent to a lead unless, in that same run, (1) the real chat was read (getRecentMessages, or Instagram's own history / our record) and (2) Claude was handed that chat and answered (understandChat, routeMessage, draftReply, draftFollowUp, reviewChat or contextCheck). This is enforced at the only two exits, sendSessionMessage/sendTemplateMessage (lib/wati.mjs) and sendInstagramText (lib/manychat.mjs), by assertContext (lib/readgate.mjs): a send without both is blocked, the team is told (agent-error), and the breach is logged ("CONTEXT GATE"). Both inbound handlers read first, before decide(). Every message nobody just asked for (follow-ups, reminders, missed-call notes, call confirmations, owner-ordered sends) first goes through contextCheck (lib/presend.mjs): Claude gets the chat and the planned message and says send or do not send; if the chat cannot be read or Claude cannot answer, nothing is sent. Messages to your own number are exempt. A new send path that skips this fails test/gate.test.mjs. Emergency switch: CONTEXT_GATE=log (log only) or off.
- Limit, stated plainly: this proves the chat was read and handed to Claude. It cannot prove Claude judged it well; that is covered by the guard, the other rules and corrections.
- Test: THE ONE RULE: nothing goes to a lead unless the chat was read and Claude was given it
- Commit: cef7c86

## L36 The missed-call chain re-reads the chat at every step, and after the team shared things it asks one simple question
- Date: 2026-10-29
- Chat: Meghna Sethi, WhatsApp (same chat as L31)
- Went wrong: L31 made the FIRST missed-call message check whether the team had since spoken to the lead. Step 2 ("Just checking in. Would you like us to set up a new time for the call with our Founders?", 9:30 AM) did not: once step 1 had gone, the chain moved on by the clock alone, a day later, even though the team had shared the Drive link and written "like we discussed on call" in the meantime (and had deleted our first note from the chat). The team was talking to her; the agent asked as if nobody had been. This message went out from the code that ran before the one-rule gate was pushed.
- What Swati said it should have been: "Hi Meghna, did you get a chance to look at the things we shared? Please let us know when we can connect next." Simple, for people we have already spoken to and sent details.
- Rule: every step of the chain (2, 3 and going cold) reads the chat first. If the call was missed and the team has since spoken to the lead or shared details (not a "tried calling" text), the agent never asks about "a new time for the call with our Founders". It sends ONE simple follow-up (sharedText), 36 hours after the team's last message, with its own template (CALL_MISSED_SHARED_TEMPLATE; without one the team gets the draft to send by hand). That is the end of the chain: nothing more is sent, then cold. This holds for the first message as well as for steps 2 and 3. A note the team deleted cannot be seen through Wati, so the team's later messages are what show it. If the team spoke and nobody ever said the call was missed, the call happened and nothing is sent.
- Test: missed call (Meghna step 2): after the team shared things, the chain sends one simple follow-up instead of asking for a new call time
- Commit: 9c231db

## L37 "I didn't get you" is not an answer and not an addition: say it again in simpler words
- Date: 2026-10-29
- Chat: Zainab, Instagram (13:38 UTC, 28 Oct)
- Went wrong: Zainab replied to "Would you like help with full planning, decoration only, or both?" with "I didn't get you". Nothing in the flow knew that this means "I did not understand your message". The agent sent the summary with "Looking for: Planning and Decoration", which she had never said (I could not see her saved record, so I cannot say for certain where that value came from). The same message was then handled by a second run (ManyChat delivered it twice, just over 15 seconds apart, so the duplicate check let it through). The second run found the chat at the summary stage and read "I didn't get you" as something she had ADDED to the summary: "Thank you, we have noted this. Our planner will review everything and be in touch shortly", and the team was told "added extra details". She still had not been helped.
- Rule: a message that says the lead did not understand us ("I didn't get you", "what do you mean", "samajh nahi aaya", or Claude's reading says intent "confused") is never an answer, never an addition and never a complaint. Nothing is saved from it. We say the last thing again in plainer words, once (a different wording each time: the question simply, the summary as "Is everything correct?", the call question with what the call is for), and the question stays open. A second confusion in a row goes to a person. A message that is confused AND gives a detail is read as the detail. Also: a message answered a moment ago by the run we waited for is not answered again (lastInKey, 90 seconds), and the duplicate window is 45 seconds instead of 15.
- Test: Zainab: 'I didn't get you' is never an answer or an addition; it is said again in simpler words, once
- Commit: 5417676

## L38 Deploys cost credits: batch them, and never deploy for a change the agent does not use
- Date: 2026-10-29
- Chat: Swati, Netlify usage page: 63 production deploys used 945 of the 1,010 credits spent this period (15 each); 493 credits were left with auto recharge off
- Went wrong: nearly every fix, and every docs-only or tests-only commit, was pushed on its own, and each push is a deploy. Lessons and test commits cost as much as code changes.
- Rule: fixes are collected and pushed together when Swati says "Push". Netlify skips the build when nothing the running agent uses changed (lib, netlify, package files, netlify.toml); tests, docs, CLAUDE.md, README and wati-templates.json never trigger a deploy. If the credits run low, the site may stop working, so the team is told before that happens.
- Test: deploys: netlify.toml skips the build unless something the agent runs on changed
- Commit: 5402b69

## L39 "It's correct, and I'd like to know..." confirms; a number sent after our check-in is never dropped in silence
- Date: 2026-10-29
- Chat: Siddharth, Instagram (summary confirmed, then a number at 2:16 PM IST)
- Went wrong: (1) He answered the summary with "It's correct. I'd like to know the different property options and their costs". A confirmation was only recognised when it was short (10 words) and started with "yes/correct/right"; "It's correct" at the start of a longer reply was not, so the whole message was read as an addition: "Thank you, we have noted this. Our planner will review everything", no call offered, and the agent handed the chat to the team, which always pauses the agent. (2) Later our check-in asked "What is the best WhatsApp number to reach you on?" and he answered with his number at 2:16 PM. The chat was still paused from step 1, so the handler read the chat, kept the number for the team and sent nothing at all (the logs show the chat read, no reply, no error). A person who answers a question we asked was left without a word, and no call was offered.
- Rule: "It's correct", "That's right", "This is all correct" at the start of a reply confirm the summary, even with more after it; what comes after is kept in the notes and told to the team (lead-question) while the agent carries on with the call offer, without pausing. A chat paused only because the agent itself handed over softly (an addition to the summary, escReason "lead-added-details"; nobody on the team has written) is not closed: if we later asked for the number and they send it, the number is kept and call times are offered at once (resumeOnNumber). A real handover (complaint, a question only a person can answer) still stays with the team. Not verified: how the 10:00 AM check-in was sent while the chat was paused (the Instagram nudge job is supposed to skip paused chats).
- Test: Siddharth: 'It's correct. I'd like to know the property options and costs' confirms the summary, the question goes to the team, and the call is offered
- Commit: d9a6301

## L40 "What is your total / starting budget?" is answered in context, from facts Swati gave, never with the fee list alone
- Date: 2026-10-29
- Chat: Rajlakshmi, Instagram ("what's your starting budget for end to end wedding planning, inclusive of all costs involved")
- Went wrong: the question was about the cost of the whole wedding. Only the word "costs" matched, so the agent sent the planning-fee list, which did not answer it, and the lead was left without the context she was asking for.
- Rule: a question about the total cost of a wedding, or whether we can do it within a budget (budgetQuestionKind), is answered by Claude in its own words and in the context of the chat, from BUDGET_FACTS only: the planning fee is flat and starts at 3.5 lakh; the wedding budget is entirely the client's choice (venue, guests, preferences); as an idea only, about 30 lakh for 100 guests up to about 60 lakh for 250 guests; a 3-star venue can cost about 40% less than a 5-star; invite them to share how, when and where they envision it. "Can you do it within X?" gets: we can get it done, it entirely depends on preferences, no figures. The context always comes first; only then the invitation to walk through the process and a couple of venue options, and then the usual next question (the contact number on Instagram). Every figure is checked (checkBudgetText); if Claude is unavailable or says anything else (another number, a discount, a guarantee, a question, a link) the fixed text (budgetFallback) is sent. Budgets under 40 lakh are still flagged quietly to the team and the lead is never told she is under budget. Discounts, negotiation, payments and contracts still go to a person (hardMoney).
- Test: budget: Rajlakshmi's question is a question about the total cost, our fee question is not
- Commit: 842cc59

## L41 The working rules must not depend on being remembered
- Date: 2026-10-30
- Chat: Swati, after a long session ("you keep forgetting the rules")
- Went wrong: the process rules (ask before pushing, batch deploys, a test, a lessons entry and a rule for every correction) sat in a CLAUDE.md of 40+ rules mixed with the agent's own behaviour rules, and slipped in long sessions.
- Rule: process rules are enforced by git hooks (.githooks/, scripts/process-check.mjs): a code commit without a test, a lessons entry and a rule line fails; a push fails unless Swati has said "Push" (PUSH_APPROVED=1); both run the tests. CLAUDE.md stays under 45 lines (process rules and principles); every detailed agent rule lives in docs/AGENT_RULES.md; the skill saffron-fix-workflow carries the checklist.
- Test: process: a change to the agent needs a test, a lessons entry and a rule line in the same commit
- Commit: 4cbabf7

## L42 Our own welcome was mistaken for the team: the lead's first question got no answer
- Date: 2026-11-06
- Chat: Yugdipinder, WhatsApp (5:43 UTC, 6 Nov): "Hey", our welcome, then "Need a decor guy for wedding" and nothing
- Went wrong: the log said ESCALATE (team-already-in-chat) 30 seconds after our own welcome. The agent decides whether a person spoke by looking for messages from our number that it did not send itself, and it knows which it sent from a record kept in the contact store. That store (wa-contacts) was read with the default eventual consistency (Instagram's store and the lock already used strong), so a read seconds after the write can miss the welcome; the welcome then looks typed by the team and the agent stays silent without a word to the lead. Nobody was told the lead was waiting.
- Rule: the fixed welcome and thank-you are recognised by their words as ours (isOwnFixedText) in the chat history and in the outbound echo, whatever the send record says; wa-contacts and the limiter/flag store read with strong consistency. A silent hand-over on a first message is a bug.
- Test: Yugdipinder: our own welcome is never mistaken for the team, even when the send record is missing
- Commit: 36c29db

## L43 A held chat needs a way to be answered, not only released
- Date: 2026-11-06
- Chat: Yugdipinder, WhatsApp (after L42): the fix was live but his unanswered message stayed unanswered; "resume_agent" only clears the hold and sends nothing until he writes again
- Went wrong: there was no owner command to answer a lead whose last message had been held back, so the owner had to wait for the lead to write again or write by hand, while a first-time lead waited.
- Rule: "agent, answer <name>" (answer_lead) releases the chat and puts the lead's last unanswered message (at most the last three) back through the normal WhatsApp handler, so the agent reads the chat first and sends only through the one-rule gate. The message keeps its own time (replayLastInAt), so the 24-hour window is never stretched. It refuses, changing nothing, when the last message in the chat is ours, a person on the team has written there, the window is closed, or it was just released.
- Test: answer command: releases the chat and hands the message back to the normal handler with its own time
- Commit: 3225db1

## L44 A lead who answers our own follow-up must be answered, even in a chat the team has been in
- Date: 2026-11-06
- Chat: Khushi, WhatsApp (+91 81719...): Swati wrote the evening before ("Can we connect to discuss today?"), our quiet follow-up template went at 11:00, she replied "Hi" at 11:01 and nothing came back
- Went wrong: the agent decided the chat belonged to the team (a person had written the day before) and logged team-already-in-chat, even though the agent had itself written to her a minute earlier and invited a reply ("Reply here whenever you are ready"). Only the missed-call chain had an exception for this; the quiet follow-ups and nudges did not. Same family as L36 (Meghna).
- Rule: when the agent sends a quiet follow-up or a nudge it records followOpen. A reply to it, in a chat the team has spoken in, is answered in context like any finished chat (draftAfter), and a question only a person can answer goes to the team. A person writing after our follow-up takes the chat back; after a week it is the team's again.
- Test: Khushi: a reply to our own follow-up in a chat the team has spoken in is answered, not dropped
- Commit: 4bee762

## L45 "Let me know what details you need" is a question to us: answer it from what we sent and what is still missing
- Date: 2026-11-06
- Chat: Devika, WhatsApp (after our "a few more details" template; she wrote "Hi / Let me know what details you need" on Saturday and nothing came back)
- Went wrong: our template listed what we had noted (wedding, date, near Jaipur, "Service Required: Not provided") and asked for "what you need from us". She read it as "tell me what you need" and asked us back. Nothing in the agent knew that this hands the question back: replayed through the flow, her sentence would have been saved as what she is looking for and the next question asked, with no explanation of what we hold, what is missing or why we need it (to arrange the call). The reason the real chat got no reply at all could not be traced: the logs of that day were gone (24-hour retention).
- Rule: handing the question back is "confused" (ASKS_US, and Claude's reading), never an answer; nothing is saved. The reply is written by Claude from OUR last message in the real chat, what we hold and the one thing still missing, and why we need it, in plain words; every reply is checked (no prices or times, one question, about the pending question) with the plain rewording as the fallback; a second time in a row goes to a person.
- Test: Devika: a lead who hands the question back is not giving an answer; nothing is saved from it
- Commit: 1d4c96d

## L46 A message that gets no reply must leave its reason, in a place that outlives the 24-hour logs
- Date: 2026-11-06
- Chat: Yugdipinder, Devika (Sat 31 Oct) and Pardeep Bhatt (Fri 30 Oct, a bare "Hi" with no welcome at all): three silences in a row, and for the last two the cause could not be found because Netlify keeps only 24 hours of logs
- Went wrong: every silent exit (team-already-in-chat, a known contact, a duplicate, an error) only wrote a console line. The Agent Log showed what we said, never what we chose not to say, so each unanswered lead needed a guess.
- Rule: every lead message the agent starts to handle and ends without sending anything to the lead leaves one Agent Log row, "(no reply: <reason> · build <commit>)": the reason is the hand-over reason, the named exit, an error text, or, for a bare exit, the file and line it ended at. Messages to our own team do not count as a reply. Both channels, no new send path.
- Test: no-reply log: a lead's message that ends with nothing sent leaves a reason line
- Commit: 158be98

## L47 Silence must be read back to the owner every day, not found by going looking
- Date: 2026-11-14
- Chat: the "agent isn't creating appointments" check: the logs showed only "team-already-in-chat" lines and no one could say who had been left without a reply
- Went wrong: L46 recorded why a message got no reply, but the rows sat in the Agent Log tab until someone opened it.
- Rule: the daily summary (20:30 IST) reads the Agent Log back and lists, in plain words, each person who wrote in during the day and got no reply, and why (one line per person; a repeated webhook, a test number or a burst answered by its last message are not counted). It sits in the Details of the Daily Summary tab; the WhatsApp template still carries counts only.
- Test: silent chats: the daily summary lists who wrote in and got no reply
- Commit: e0d0989

## L48 A lead who asks for a call in a chat the team is in must not look like an ordinary "team is in this chat" row
- Date: 2026-11-14
- Chat: 13 Nov, several numbers wrote "Can we keep a call on Tuesday?", "Please connect over call today" in chats the team had already written in; each ended as the quiet, non-urgent team-already-in-chat
- Went wrong: the agent rightly stays out of a team-owned chat, but a request for a call was filed exactly like "Okay", so no alert went out.
- Rule: in a chat the team is in, a message that asks for a call (call, meeting, zoom, google meet, schedule, appointment, consultation; no loose single word like "discuss") from someone who is not a vendor or job seeker is handed over as lead-wants-call-in-team-chat: URGENT, so the team alert goes out, and the row says how to book it. Still nothing is sent to the lead.
- Test: team call flag: a lead who asks for a call in a team-owned chat is flagged urgent
- Commit: e0d0989

## L49 The owner can book a call herself for a chat the agent stays out of
- Date: 2026-11-14
- Chat: same check: the only way to get a call booked for a lead in a team-owned chat was to do it all by hand on the calendar and then message the lead
- Went wrong: the agent's booking only ran from its own question flow.
- Rule: "agent, book <name> <day and time>" (book_call) books through the same calendar rules (call hours, buffer, four a day, never in the past, never without a stated day and time), creates the event with a Meet link (or a phone call if she says so), remembers the call so reminders go out, and tells the lead through the gated send only while their 24-hour window is open. A time that is not free books nothing and shows the nearest free times.
- Test: book command: books the stated time, remembers the call for reminders
- Commit: e0d0989

## L50 A closed 24-hour window is reopened with the approved check-in template, not left silent
- Date: 2026-11-14
- Chat: Yugdipinder and Khushi: their windows closed before `agent, answer` could be used, and the command only said "a template message is needed"
- Went wrong: the command stopped at the closed window although an approved check-in template exists (REOPEN_TEMPLATE_NAME, or the first of QUIET_TEMPLATES).
- Rule: `agent, answer <name>` on a chat whose window has closed sends that template (Claude reads the chat first, through the gate), releases the hold, and records followOpen so the lead's reply is answered in context (L44). It does not replay the old message. Never twice within two days; with no template set it refuses as before.
- Test: reopen: a closed 24-hour window is reopened with the approved check-in template
- Commit: e0d0989

## L51 Something broken in the booking path is found by us in the morning, not by a lead
- Date: 2026-11-14
- Chat: the same check: it took reading logs and the calendar to learn that booking itself was fine
- Went wrong: nothing watched the booking path, so a broken calendar, token or setting would only show when a lead was left waiting.
- Rule: every day at 09:00 IST a self-test checks the question flow, the call hours, a live calendar read, Wati, the leads sheet, the Claude key and the settings the agent relies on. It sends nothing to any lead and calls no paid model; when a check fails the team gets an urgent Needs Team row (self-test-failed) and the usual team alert.
- Test: self-test: a failing check is reported by name
- Commit: e0d0989

## L52 "Either, depending on who is available" is an answer, and our own hand-over must not swallow the next answer
- Date: 2026-11-14
- Chat: Anjana (Instagram): asked "Google Meet video call or a phone call?", she wrote "Can we do either depending on who is available?", got "A member of our team will get back to you shortly", then "Phone call sounds good." and got nothing
- Went wrong: the "?" made the answer look like a question for a person (hand-over), and after any hand-over the chat is silent, even when the hand-over was our own failure to read her and her next message answered the question we had asked.
- Rule: "either", "both", "whichever", "no preference", "depending on who is available" at the call question mean either call is fine: the Meet times are offered and the note says so. When the agent's own hand-over (lead-question) left the call question open and she answers it, and no person has written in the chat since (our last message in the real chat is still our hold line), the chat resumes. A new question still goes to a person.
- Test: either call: 'either, depending on who is available' is an answer
- Commit: fbc9b24

## L53 A plain "hi" at the number question is not a refusal
- Date: 2026-11-14
- Chat: mr_and_mrs (Instagram): asked for her mobile number, she wrote "hi", and got "Happy to continue here. A number simply helps our Founders reach you... No spam" and the date question
- Went wrong: any reply that was not a number, not a refusal and not another answer was treated as "no number", so the explanation and the next question were sent to someone who had only said hello.
- Rule: a bare greeting or "ok/yes/sure" at the number question gets one short re-ask ("Hello! Whenever you are ready, may I have your mobile number..."), the number stays open, and nothing is saved as Pending. The second time the questions carry on without the "No spam" line. A real refusal and a real other answer behave as before.
- Test: hi at the number question: a plain hi gets one gentle re-ask
- Commit: fbc9b24

## L54 A job enquiry who writes again is never ignored for good
- Date: 2026-11-14
- Chat: Vanshita (Instagram, ad response): after the job thank-you she sent a second message and got no reply, and nobody was told
- Went wrong: once a chat was marked jobSeeker every later message exited silently (both channels).
- Rule: a message from a job seeker is read by Claude first. If it is really about an event (client or price) the chat becomes a client chat again. Otherwise one short thank-you (once per day) and a Needs Team row (job-seeker-wrote-again, once per six hours) so a person reads it.
- Test: job seeker writes again: a short thank-you and a row for the team
- Commit: fbc9b24

## L55 A reel or photo sent with no words is never lost
- Date: 2026-11-14
- Chat: Aditya (Instagram): a shared reel at 7:58 AM got no reply, and nothing showed that it had arrived
- Went wrong: a message with no text skipped the no-reply log (L46), and a reel sent into a finished chat or one with the team had no reply and no row for the team.
- Rule: a message with no words is logged as "[shared a reel, post or photo]" like any other. In a chat that is new or in any step of the questions, or finished, it gets the short thank-you (and the pending question). In a chat that is with the team it puts a Needs Team row (lead-shared-media) in front of them.
- Test: reel with no words: always counted as a message
- Commit: fbc9b24

## L56 A new lead's first message always gets the welcome
- Date: 2026-11-14
- Chat: Manisha, Aditya and others: leads write in and the chat shows nothing from us, or only a number question they never answer; Swati saw many people not answering our first text
- Went wrong: any path that ended a run without sending (a lost exit, a skipped message, a quiet decision) left a brand-new lead with nothing.
- Rule: when a lead has never been written to by us and the run ends without sending anything and without a deliberate reason (duplicate, hand-over, operator quiet, burst), the standard welcome goes out (once per six hours) and a Needs Team row (first-message-unanswered) says why. Where the first reply asks for the mobile number and nothing else, see the open question to the owner about the order of questions.
- Test: first message safety net: a new lead whose first message ends with nothing sent gets the welcome
- Commit: fbc9b24

## L57 A simple question in the middle of the questions is answered, not handed over
- Date: 2026-11-14
- Chat: Kishancha (Instagram): asked "Which city or destination are you considering?", she replied "Do you host events across North India?" and got "A member of our team will get back to you shortly", with her wedding date and occasion already given
- Went wrong: any reply with a "?" or starting with "do you / can you / what" during the questions was treated as a question for a person. A single character decided, which is what the agent must never do (it is also what turned Anjana's "either?" into a hand-over, L52).
- Rule: in the asking and call steps, a question is first read by Claude from the real chat and answered only from SERVICE_FACTS (lib/facts.mjs: where we are based, where we work, what we do, what the Founders' call is). The answer is followed by the question we were waiting for, and the chat is not handed over. Anything about prices, dates, availability, a person or vendor, or a promise is "HANDOVER": the team takes it as before. Every answer is checked (checkFlowAnswer: no figures, links, times, promises or questions); a failed check, no Claude or any error means the old hand-over.
- Test: a simple question in the middle of the questions is answered from our facts
- Commit: 8200291

## L58 The first message must not open with a request for the mobile number
- Date: 2026-11-14
- Chat: Pooja Singh (Instagram, from the reel): "Someone in my family is getting married" got a warm welcome and then, straight away, "May I have your mobile number..."; Manisha, mr_and_mrs and others did not answer that first message (Swati: a huge drop-off at the first text)
- Went wrong: Instagram asked for the number before any easy question, so people who had only said what they wanted stopped there.
- Rule: on Instagram one easy question comes first (the occasion, or the date when the occasion is already known), then the number, then the rest (orderOf, numAfter in lib/qualify.mjs). The number question explains why in the lead's terms ("so our Founders can share the right details") and no longer says it is required. Chats that began before this change keep the old order. WhatsApp is unchanged (we already have the number there).
- Test: number second on Instagram: one easy question first
- Commit: 4bb8d10

## L59 A year correction keeps the month she already gave
- Date: 2026-11-15
- Chat: Monisha (Instagram): "March 2027", then "2028*" (the year corrected). The agent kept only "2028", asked "Roughly which month are you thinking of?" (she had just said March), and her "March" was then dated by guessing the nearest March (2027, the wrong year)
- Went wrong: a bare year was treated as a whole, too-vague date, so the month she had given was lost and the next month-only answer got a guessed year.
- Rule: a message whose last line is a year on its own ("2028*") keeps the month from the same burst or from the date already held: March 2027 then 2028* is March 2028. A bare year with no month anywhere asks only for the month ("Noted, 2028! Roughly which month are you thinking of?"), and the next answer is joined to that year (datePatch, partialYear in lib/qualify.mjs). A date with no year at all still gets the old gentle question.
- Test: a year correction keeps the month she gave
- Commit: 7634980

## L60 Extra details after the summary still get the call offer
- Date: 2026-11-15
- Chat: Rahul (Instagram): after the summary he wrote "Fooding photography decoration each and every thing" instead of "yes". The agent said "that sounds like a wonderful plan! Our planner will review everything and be in touch shortly." No call or meeting was ever offered, and the chat was handed to the team.
- Went wrong: only a "yes" (or "It's correct, ...") moved the chat to the call question. Anything else after the summary, even a plain extra detail that disputed nothing, was an "addition": noted, "our planner will be in touch", the agent paused (soft hand-over). The lead who adds detail is the warmest one and got the least.
- Rule: an addition that corrects nothing and asks nothing is noted for the team (Needs Team row, agent stays) and the chat moves to the call stage in the same message: our short acknowledgement, then the Google Meet or phone call question. His answer is then read like any call answer. Corrections still redo the summary; questions still go to a person.
- Also Sonal (Instagram): "Destination would also consider / I mean Destination wedding" got the same hand-over, and her next message "That sounds perfect." got no reply at all because the chat was paused by us. Chats paused that way (escReason lead-added-details, summary stage, nobody on the team wrote) now resume on her next message, so the confirmation and the call offer follow (resumeAfterAddition, Instagram only; WhatsApp does not save the reason yet).
- Test: extra details after the summary still get the call offer
- Commit: 1012e96

## L61 The pre-send check is tried twice before an ordered message is blocked
- Date: 2026-11-15
- Chat: Sonal (Instagram): the owner ordered "agent, offer call times to Sonal Parikh, say we have noted destination wedding too" and got "I did not send it: Claude could not check the chat". The same order for Prachi, a minute earlier, went through.
- Went wrong: the check before every send (lib/presend.mjs) makes one call to Claude; if that one call fails (busy, an error) or Claude answers in words instead of choosing send or do-not-send, the message is blocked as "could not check the chat". No log line said which. Cause for Sonal not verified: the Netlify logs held no "operator" error line, so it was most likely an answer in words or a one-off failure.
- Rule: the pre-send check is tried a second time before it fails closed (still no send if both fail). When Claude answers without choosing, the log says what it said ("operator: Claude gave no tool call; it said: ..."). The one rule is unchanged: nothing is sent unless Claude read the real chat.
- Test: an ordered message is not blocked because Claude answered the pre-send check once in words
- Commit: 33ec349

## L62 "Can you share the details here?" gets "which details?", not a hand-over
- Date: 2026-11-15
- Chat: Ash (Instagram): she answered "Wedding ceremony." and, asked for her mobile number, wrote "Can you share the details here?". The agent replied "Thank you for your message. A member of our team will get back to you shortly." and paused the chat.
- Went wrong: any message starting "can you" at a question counts as a question for a person. The simple-question answer (L57) found nothing in the facts to say, so it gave up and the generic holding reply went out. The lead had asked for something vague; the useful move is to ask what she wants.
- Rule: a lead who asks us to send or share "the details" / "info" without saying which (the whole message is only that request) is asked once which details she wants (our services, how we work, or something else). Nothing is paused, the question we were waiting for stays open, and nothing is promised. A second such message goes to a person. A request that names something ("the details of the venue in Goa") is not caught.
- Test: Ash: 'Can you share the details here?' is answered by asking which details she wants
- Commit: af07252

## L63 A date answer with a question mark is an answer
- Date: 2026-11-16
- Chat: Nancy (Instagram): asked "What date are you planning your event for?", she wrote "Around mid december two thousand twenty six?". The agent replied "Thank you for your message. A member of our team will get back to you shortly." and paused the chat.
- Went wrong: any "?" in a reply made it a question for a person, even when the whole message was the answer we had asked for, said tentatively. The year was also written in words.
- Rule: a short reply (one "?" at the end, no question word first, at most 10 words) that gives what we asked for (a date with a month or year, a guest count, or anything the reader extracted) has the "?" dropped and is taken as the answer. A message that starts with a question word, asks "or", or has several "?" is still a question. A year written in words ("two thousand twenty six", "twenty twenty seven") is saved as digits (tentativeAnswer, yearWords in lib/qualify.mjs).
- Test: Nancy: a date given with a question mark
- Commit: e3bf902

## L64 "Planning includes all aspects!?" gets the published inclusions
- Date: 2026-11-17
- Chat: Ananya (Instagram): after the call question she wrote "Planning includes all aspects!?". The agent replied "Thank you for your message. A member of our team will get back to you shortly." and paused the chat; her next message ("Phone call works better for me.") was left waiting.
- Went wrong: the inclusions answer (L40/L57, word for word from the pricing page) only fired for "what does X include". A tier named plus "includes / covers / all aspects / everything" asked with a "?" fell through to a question for a person.
- Rule: a short message with a "?" that names a tier or "planning" and asks whether it includes or covers all aspects, everything, catering, stages, venue or vendors is answered with the published inclusions and the pricing link (isInclusionsQuestion in lib/facts.mjs). Nothing is paused.
- Test: Ananya: 'Planning includes all aspects!?'
- Commit: a232a5b

## L65 A first message that is only a date is kept
- Date: 2026-11-17
- Chat: Rishav (Instagram): his first message was "Nov 2027". The welcome that followed still asked "What date are you planning your event for?", so he had to write it again ("November 2027").
- Went wrong: the date in a first message was left to the reader (Claude) to pick out; when it did not, the question was asked as if nothing had been said.
- Rule: a message of at most four words that is only a date (a month with a year or a day number: "Nov 2027", "15 Dec") is saved as the date at any step of the questions, including the first message, whether or not the reader found it. A "?" or no month means it is not (qualify.mjs, before datePatch).
- Test: Rishav: a first message that is only a date
- Commit: a232a5b

## L66 The same message fired twice is answered once
- Date: 2026-11-17
- Chat: Rishav, Ananya, Pallavi, Priya, charasgan (Instagram), all on 17 Nov. In each, a second message went out with nothing from the lead in between: Rishav got the date question and then the number question; Ananya and Priya got the summary and then "Thank you, we have noted this" with the call question; charasgan got the price answer and then a hold; Pallavi got the times list and then "All set, booked" for a time she never picked.
- Went wrong: ManyChat fires twice for one message. The check for that (L37) only worked when the second run had to wait for the first one's lock. When the second firing came after the first run had finished (the runs in the logs were 11 and 38 seconds apart), the same words were read as a NEW message, and since the chat had moved on they answered the next question: a date answered the number question's step, "Planning" became an addition, a price question became a hand-over, a phone preference chose a time. The cause was read from the logs and the screenshots, not reproduced.
- Rule: the same words within two minutes of a run that already answered them are never read again (lib/dupe.mjs), whether or not the second run waited. The one exception is a real second message with the same words, which Instagram shows after one of our replies. The log says how many seconds after, so the next case can be checked. Instagram only; WhatsApp keeps its own check.
- Test: the same message fired twice is answered once
- Commit: 1312d98

## Mistakes the guard watches for in every message
These are checked in lib/guard.mjs just before any message is sent on either channel: an unfilled value (undefined, null, {{name}}), the number text sent to someone who answered something else, the sign-up link or the welcome sent twice within 24 hours, the vendor link sent to someone sharing a CV, and the same question as our last message with nothing new around it. Blocked messages hand the chat to a person (reason message-blocked) or are skipped quietly.

## L67 A typo in an inclusions question, and a first message that mentions availability must not pause the chat
- Date: 2026-11-18
- Chat: Anjora (Instagram): "What is inclued in the 3.5 lakh" got "Thank you for your message. A member of our team will get back to you shortly." Jatin (Instagram): a long first message with date, guests, place and functions, asking for a quote and "availability for Feb 2027". We answered with the inclusions and asked for his mobile number; he sent +918950211370 and a phone card, and nothing came back.
- Went wrong: (1) The inclusions check looked for "includ…", so "inclued" was an unknown question and went to the team (the L64 fix did not cover typos). (2) The word "availability" in a first message made the agent hand the chat to the team right AFTER it had sent its reply. The pause was saved later than our reply, so when he sent the number we had asked for, the chat counted as paused after a hand-over and the number was only stored, not answered (no call times, no reply). The same shape as Rishav's chat.
- Rule: "inclu…" and "incl" count as the inclusions question. A first message that mentions availability, booking or money flags the team in Needs Team but the questions carry on and the agent stays on the chat (both channels).
- Test: Anjora: a typo in 'what is inclued
- Test: Jatin: a first message that mentions availability
- Commit: 77ee901

## L68 A reply must not ask what a newer message has already answered
- Date: 2026-11-18
- Chat: Abhishek (Instagram), 13:11. He wrote "I am getting married.", then his number as text and as a phone card, and while our first reply was being written, "Wedding 15th Dec 2027 / 100 guests". We replied "Thank you, I have noted your number" and asked the date AGAIN, then asked the city. He answered "Near Delhi" and then "Dec 2027", the date a second time.
- Went wrong: the number message was answered by an older run. His date message was taken by a newer run that was only waiting for the chat lock. The check that leaves out a question the lead has just answered (dropAnswered) only looked at the waiting queue, and the newer run had already emptied it, so the older run saw nothing newer and asked the date.
- Rule: before our reply is sent, every message the lead sent after the one this run is answering is read, whether it is still queued or already taken by a run that waits for the lock; a question those messages answer is left out (Instagram; WhatsApp has no such check yet).
- Test: Abhishek: a run that waited for the chat lock
- Commit: 20594f3

## L69 Two numbers in a row are a number, and a waiting question stops the next flow question
- Date: 2026-11-21
- Chat: Paavni Ratra (Instagram), 18:36. We asked for her mobile number. She sent 8750300030 and 9953630749 (text and phone cards) and then "You can contact on both". We replied "Happy to continue here. A number simply helps our Founders reach you ... No spam" and asked the city, as if she had refused. Later, "We have just started looking / So not sure yet / Can you share details of both Delhi and Rishikesh ?" got "perfectly fine to begin without a location in mind. Roughly how many guests?" AND, from the run for the question, "A member of our team will personally get back to you shortly".
- Went wrong: (1) Messages sent in a burst are joined with a new line, and the phone reader let a number run across the new line, so "8750300030" + "9953630749" became one 20-digit run and read as no number at all. Reproduced: extractPhone gave "none". (2) The older run for "We have just started looking" did not know the newer question was waiting, so it added the next flow question while the other run handed the question to the team.
- Rule: each line is read for a number on its own and the first usable number wins; two numbers side by side count as the first. An older run leaves out its next question when a newer message from the lead asks something (Instagram).
- Test: Paavni: two numbers sent one after the other
- Test: Paavni: a newer question from the lead stops
- Commit: ccd23d4

## L70 Typos of "include" still get the published inclusions
- Date: 2026-11-21
- Chat: Radhika (Instagram), 22:50. After the price list she asked "What does full wedding planning incudes??" and got "Thank you for your message. A member of our team will get back to you shortly." Anjora's "inclued" (L67) was the same kind of miss.
- Went wrong: the inclusions check looked for the exact words "include / includes / included", with one extra spelling added for Anjora. Another typo ("incudes") went to the team. Fixing one spelling at a time never ends.
- Rule: a word that is at most two letters away from include / includes / included / including (and starts "inc", six letters or more) is read as that word before the inclusions check. Words that are their own words (income, incoming, inclusive) are left alone.
- Test: Radhika: 'What does full wedding planning incudes
- Commit: 1895822


## L71 Claude's reading of the chat decides what she is asking, not a list of spellings
- Date: 2026-11-21
- Chat: Radhika and Anjora (Instagram). "incudes" and "inclued" both went to the team. Swati: "If the agent is not able to read even one or two or three letter misspelled, what's the point of having an agent? ... That's why we gave you the Anthropic key, so that you can understand the context."
- Went wrong: L67 and L70 patched spellings with word lists and a letter-distance check. The agent already hands the whole chat to Claude before it answers, but Claude's reading was thrown away and the exact-word check alone decided whether the inclusions were asked.
- Rule: Claude's reading of the chat now says whether the lead is asking what a package or price includes (asks_inclusions: any spelling, Hinglish, broken English). That reading counts as much as the word check; the word check stays only as a fallback if Claude cannot be reached. The answer text still comes only from lib/facts.mjs.
- Test: Swati: Claude's reading of the chat decides the inclusions question
- Commit: 0cf03b7

## L72 The agent can go back and put right the chats it got wrong
- Date: 2026-11-21
- Chat: Paavni, Radhika, Abhishek, Anjora, Jatin. Every fix reached only the NEXT lead; the leads we had already handled badly (answered as if they refused, held with no reply, asked the date twice) stayed that way until someone noticed.
- Went wrong: nothing could re-read a finished chat, judge whether we had erred, and write to the lead. "agent, answer" covers one chat the lead wrote last in; the nudges only chase silence after our own message.
- Rule: "agent, catch up" reads every recent chat on both channels (not a chat a person on the team is in, held, opted out, or a vendor), Claude decides per chat whether we got something wrong or never answered it, and drafts a short corrective message. It first only PREVIEWS to the owner; "agent, catch up send" sends what was previewed, after a fresh read and the one-rule gate, once per chat, and leaves out anyone the owner names. Prices, availability and promises go to the team, never into a draft.
- Test: catch-up: send goes only to what was previewed
- Commit: da4a43e

## L73 The operator is a connector Claude can use, not only a WhatsApp command
- Date: 2026-11-21
- Chat: Swati: "How do we build an operator within Claude, where I tell you and you do whatever needs to be done, instead of me messaging from the WhatsApp?"
- Went wrong: the only way to give the agent an order was a WhatsApp text starting "agent,". Claude in the owner's own chat could not reach Wati, Instagram, the saved chats or the Anthropic key, which live inside the Netlify site.
- Rule: netlify/functions/operator-mcp.mjs speaks MCP so Claude can use it as a custom connector. It is READ-ONLY for now: list the chats, read one, start and read the catch-up preview (the review itself runs in catchup-background.mjs). No tool sends to a lead; sending stays with the owner's order. It needs OPERATOR_MCP_KEY (16+ characters, compared in constant time) and answers 503 without it.
- Test: operator connector: speaks the protocol
- Commit: a43a4aa

## L74 Inclusions come with the website link, repeated call requests get the timeline reply, a package ask is a question
- Date: 2026-11-22
- Chat: catch-up preview. Radhika (asked what full planning includes), Niraj (keeps asking for a call right now), Hansika Bhushan (asked twice for package details before her booked call).
- Went wrong: the draft for Radhika described full planning in its own words instead of the website's published inclusions and link. Niraj's repeated call requests were left to the team although the chat already offered times. Hansika's "package details" got a hold message (and, in an unbooked chat, the full price list) without asking which package she meant.
- Rule: (1) an inclusions answer is the published text, the link that shows how the options differ and what is received, then "Would you like more details? Just let us know" with the call offer. (2) A lead who keeps asking for a call at a time we did not offer is told "our team works to a strict timeline and would love to accommodate your call, please choose one of the time slots offered above" when times were offered. (3) Anyone who asks for the cost, price, amount, charges, a package or just "details" without saying which kind of service (and without naming a tier, giving an amount or asking about payment) is asked: the entire wedding, a décor package or a planning package, and what details they need. Claude's reading of the chat (asks_package) decides first; the word check is the fallback. Swati widened it from "package" to cost, amount, price and details. The catch-up uses Claude only to choose which and to write the apology.
- Test: Swati: a package request without a kind gets the clarifying question
- Commit: c495dcc

## L75 The connector can send, so the owner does not have to text the agent from WhatsApp
- Date: 2026-11-22
- Chat: Swati: "make it read and write so that you can send it from here as well. That was the entire point." The catch-up preview could only be sent by texting "agent, catch up send" from WhatsApp. Her skip name for a lead whose profile name is in small capitals (ʀᴀᴊᴇᴇᴠ) would not have matched "Rajeev", and Hansika's draft used the inclusions reply where the package question was wanted.
- Went wrong: the connector (L73) was read-only, so the owner still had to switch to WhatsApp. Skip names were matched on the exact spelling. The review could pick the inclusions reply for a "package details" ask and ask two questions in one message.
- Rule: the connector has write tools: catch_up_send (only a fresh preview, 12 hours, with skips), send_message (the same safety rules as a WhatsApp order, a closed window refused, one message per lead every five minutes), answer_lead, pause_agent, resume_agent. Each is marked as a write so the client asks the owner before the call, and each send reads the chat and hands it to Claude first. Booking and corrections stay with the WhatsApp orders. Skip names match styled spellings. A package, cost or details ask is the package question, not the inclusions reply; a catch-up message asks at most one question.
- Test: operator connector: write tools send only a fresh previewed plan
- Commit: c258cb9

## L76 The catch-up send ran too long, two replies came back empty, and a retry could have sent twice
- Date: 2026-11-22
- Chat: Swati: "send out replies" to eight previewed leads. catch_up_send answered 504 / Bad Gateway after about 30 seconds; six messages had gone out, Niraj and Paavni Ratra had not. The logs said "Claude gave no tool call; it said: (empty)" eight times for the pre-send check, with no reason.
- Went wrong: the whole send ran inside one web request, which the gateway cuts off at about 30 seconds, so the owner could not tell what had been sent. The pre-send check had one try and no record of why Claude's answer was empty. A retry would have started from the full list again, so the six already sent could have received a second message.
- Rule: (1) catch_up_send starts a background job and answers at once; catch_up_send_status shows the result, and a second send is refused while one runs. (2) The pre-send check asks again once, with a plain instruction to call exactly one tool, and logs stop_reason, the blocks and the tokens whenever the answer is empty. (3) Each lead in a stored preview is marked sentAt when sent and is never sent again from that preview; a lead already caught up is skipped by the real eligibility rule.
- Test: L76: the send runs in the background
- Commit: d780e5f

## L77 The morning brief could not say how many leads were new
- Date: 2026-11-22
- Chat: Swati asked for a daily brief in Claude with "how many leads received". The agent only knew when each chat last had a message, so the brief could show how many chats were active, not how many leads were new.
- Went wrong: nothing was recorded for when a lead first wrote. A count of new leads would have been a guess.
- Rule: every WhatsApp and Instagram chat the agent has never seen before gets firstIn when its first message arrives. list_chats marks NEW for a lead who first wrote in the last 24 hours, can list only those (new_only), and ends with the count. A chat that was already known before this was tracked has no first-contact time and is never counted as new, so the first days after the deploy can undercount.
- Test: L77: a lead who first wrote in the last 24 hours
- Commit: 64279da

## L78 A question the lead had already answered was not left out, so the reply repeated itself and she was handed to the team too early
- Date: 2026-11-22
- Chat: Prakrati Tiwari (Instagram), 14:50. She gave her number, then we asked the date. She sent "From india - planning for the wedding in rishikesh..." and, seconds later, "Next year around same time". The log said the date question was left out of the reply. It was not: the same question went to the repeat check, which stopped it as "repeating itself", and she got the hand-over message ("a member of our team will personally get back to you") with no date, guest count or service on record.
- Went wrong: dropQuestion only removed a last paragraph that ENDED with a question mark. The date question is "What date are you planning your event for? An approximate month is fine too.", with a hint after the question mark, so nothing was removed. The number question has a "Note:" paragraph below it and failed the same way.
- Rule: when a newer message answers the question we were about to ask, the question is left out together with the hint that follows it (a sentence after the question mark in the same paragraph, or a "Note:" paragraph below it). If nothing is left, nothing is sent and the newer message gets the next question.
- Test: Prakrati: a question followed by a hint sentence
- Commit: 1e5968a

## L79 The consult invite said Saffron Events, not Saffron Collective
- Date: 2026-11-22
- Chat: Swati saw "Consult with Saffron Events (hansika bhushan)" on her calendar and the lead's invite. The brand leads see is Saffron Collective.
- Went wrong: the booking code copied the title of the appointment schedule on the owner's calendar, which is named after the company, Saffron Events.
- Rule: invites the agent creates are titled "Consult with Saffron Collective (name)". Finding an existing consult matches on "consult with saffron", so invites booked under the old title are still found, moved and cancelled correctly.
- Test: L79: the consult invite is titled Saffron Collective
- Commit: 0e19f8d

## L80 The same services question was asked three times, and two questions went in one message
- Date: 2026-11-23
- Chat: Ash (WhatsApp +91 72190...), 9:46 to 9:48 AM. She wrote "I am looking for wedding in Rishikesh, Can you share the details?". The welcome asked "entire wedding, a décor package, or a planning package?" and, in the same message, the date. After the guest count we asked "Would you like help with full planning, decoration only, or both?". She asked "What comes in full planning?" and the answer ended "Would you like more details?" and then asked "full planning, decoration only, or both?" again.
- Went wrong: the package question (L74) and the flow's services question were two separate things, so the flow did not know the services had already been asked. The inclusions answer and the next flow question were stuck together, so one message held two questions. The repeat check only compares identical words, and these were different words for one question.
- Rule: a services question we have put once, in any words (the package question, or an answer that ends "Would you like more details?"), is never asked again by the flow; her reply to the package question is read as the answer. An answer that already ends with a question carries no second question, on both channels (advance in lib/qualify.mjs, and lib/guard.mjs drops a services question after "Would you like more details?").
- Test: Ash: the services question is asked once
- Commit: 36ef293

## L81 A second run answered a message the first run had already answered, and handed the lead to the team
- Date: 2026-11-23
- Chat: Meet (Instagram), about 1:57 AM. She wrote "I am getting married", then "Dates 9-11th Jan 2026" and "200 guests". Our welcome asked for the city. A second run, for her later messages, still had the city as the missing detail, tried to ask it again, was stopped by the repeat check ("same-question") and she was handed over with "A member of our team will personally get back to you shortly". She then asked for locations along the river and nobody answered. The same happened in ananyaasingh_ (package question and number question, then a "complaint" hold for "Kindly let me know the cost range") and Shilpa (the number asked twice, then the "No spam" speech for "For a 2 day event").
- Went wrong: ManyChat starts one run per message. The first run read the whole chat, including the messages that arrived a moment later, and answered all of them. The second run did not know that. It read its message as new and either asked the same question again (repeat check, hand-over), sent a hold, or gave the number speech. The two-minute "do not ask twice" skip only applied when the run had waited for the one before.
- Rule: each run saves the lead's newest message as it read it (readNewest). A later run for a message that this covers, with our reply shown after it in the chat, is not answered again (answeredByChat in lib/dupe.mjs, both channels). A message that arrived after the read is still answered, even if our reply is shown after it.
- Test: Meet: a message our reply already follows
- Commit: 119c033

## L82 "Can I choose later?" and "Destination wedding" were handed to the team, and the founders' question went unanswered
- Date: 2026-11-23
- Chat: Rishabh (Instagram), asked "Google Meet video call or a phone call?", wrote "Can I choose later once I know more about the founders?" and got "Thank you for your message. A member of our team will get back to you shortly." A second lead asked the same words the same day. Anmol was asked how many guests and wrote "Destination wedding" (about the place he had already given); the same guests question would have gone out again, the repeat check stopped it and he got the same generic hold.
- Went wrong: nothing in the call step knew that "choose later" is an answer, so the question mark made it a question for a person. An answer about something already known left the next question unchanged, so the identical question hit the repeat check.
- Rule: in the call step, choosing the type of call later is accepted (callPref "either"): we say there is no pressure, the founders' call is about 20 minutes with no obligation (facts file), and times follow. When the lead says something else than what we asked, the next question is the same one with "Noted, thank you!" in front, so it is not the same message again; a second off-topic reply still goes to a person.
- Test: Rishabh and Anmol
- Commit: 5944418

## L83 Times typed into a chat from Claude were not booked when the lead picked one
- Date: 2026-11-23
- Chat: Rishabh (Instagram) asked for a call "within the next week or two" after the chat had been handed to the team. Swati asked for open times to be offered to him. The only way to do that from Claude was send_message with the times typed in, which leaves the chat held and in the call step: his "1" would not have been booked by the agent, and the team would have had to do it by hand.
- Went wrong: the agent already had the right function (the owner's "agent, offer times to ..." order on WhatsApp: real calendar times, the chat moved to the time-choosing step, the hand-over cleared, so the agent books the pick and sends the confirmation) but the connector could not reach it.
- Rule: the connector has offer_call_times for Instagram leads (same function as the owner's WhatsApp order). send_message is never used to send a list of times. It refuses a lead who already has a booked call, a closed 24-hour window and a second message within five minutes.
- Test: L83: offer_call_times sends real calendar times
- Commit: 26ac525

## L84 "WhatsApp text" was not taken as an answer to "Google Meet or phone call?" and the same question came back
- Date: 2026-11-24
- Chat: Dr. AnJani Dave (Instagram, @dr.anj_27), 2:45 PM. She confirmed her details and was asked "Would you prefer a Google Meet video call or a phone call?". She wrote "WhatsApp text" and got "Just to check, would you prefer a Google Meet video call or a phone call?".
- Went wrong: the call step only knew video, phone, either, later and declined. A wish to be messaged instead of called matched none of them, so it counted as a first miss and the question was asked again.
- Rule: in the call step, a short reply that names a way to be messaged (WhatsApp, text, message, chat) and no kind of call is an answer (prefersText): the stage is done, callPref "text", we say the team will message her on WhatsApp, no times are offered, and the team is told to message her (prefers-text). A reply that also names a kind of call ("WhatsApp video call") is still a call answer.
- Test: Dr. Anjani: 'WhatsApp text' to the call question
- Commit: 5cb208f

## L85 "Share the details here only" did not stop the number question, and the package question she had answered came back
- Date: 2026-11-24
- Chat: Neha Lowanshi (Instagram, @lowanshi.neha), about 3:15 PM. She asked for the Rishikesh river-bank wedding cost, answered the package question ("Entire wedding may be in feb"), was asked for her number and wrote "It would be great if you can share the details here only". She was asked the package question again and the number again, and then, after "Entire wedding package", the prices and the number a third time.
- Went wrong: asking for details counts as a package request, and while we answer first the number step was skipped, so her refusal was never recorded and the number stayed the open question. The package request also always got the package question, even after she had answered it.
- Rule: a refusal of the number ("here only", "right here", or any refusal) is recorded as Not shared even when we answer a question in the same turn (HERE_ONLY in lib/qualify.mjs), so the number is never asked again. A later "share the details" gets the published answer for the package she chose, or the fee list if the question was asked and she carried on, never the package question again (packageReply in lib/facts.mjs).
- Test: Neha: 'share the details here only'
- Commit: 1007ad3

## L86 Ruchi: two quick messages produced a repeated date question and a hold, on the code that is still live
- Date: 2026-11-25
- Chat: Ruchi (WhatsApp +91 93129...), 12:36 to 12:38 PM. She asked for the price of a budget destination wedding, answered the package question ("Entire wedding"), then sent "14 th April" and "April" a moment apart. The date question was put twice, and the second quick message got "Which city or destination are you considering?" again, which the repeat check turned into "Thank you for your message. A member of our team will get back to you shortly." She then answered "Uttarakhand" and the questions carried on.
- Went wrong: this is L80 (the package question and the date question in one message), L81 (a second run for a message the first run already answered) and L82 (the repeat check handing over a lead who only sent two messages). All three are committed and not yet deployed; the live agent does not have them.
- Rule: no new rule. L80, L81 and L82 cover it; this chat is kept as a replay test so the three fixes are checked together.
- Test: Ruchi: a lead who answers the package question
- Commit: 36033e9

## L87 "Thu 3rd dec 3:30" was read as "the third time offered" and a call was booked for the wrong day
- Date: 2026-11-26
- Chat: Ashita Singh (Instagram, @ashita0822), about 12:36 PM. We offered three times (the first was Thu, 3 Dec, 3:30 pm, the third Sat, 5 Dec, 11:00 am). She typed the first one out: "Thu 3rd dec 3:30". We booked Sat, 5 Dec, 11:00 am and sent the confirmation. She wrote "I said thursday 3rd dec 3:30pm" and got "A member of our team will get back to you shortly."
- Went wrong: the word "3rd" in her date was read first as "the third option", before anything else was looked at, so the call was booked and confirmed at the wrong time.
- Rule: an ordinal ("3rd", "second") picks an offered time only when the message names no date, weekday, month or clock time (chooseSlot in lib/consult.mjs). With a date or time in it, her own words are read: an offered time that fits is booked, otherwise times around the day she asked for are offered.
- Test: Ashita: 'Thu 3rd dec 3:30'
- Commit: b4e3c78

## L88 "This is my fiancé's number" was saved as her city, and "and jim Corbett" was dropped
- Date: 2026-11-26
- Chat: Rupali Bajpai (Instagram, @_rupali_bajpai), about 7 PM. She gave her number, then wrote "this is my fiancé's number". We asked for the city (for the number message) and, a moment later, saved her remark as the city and asked for guests. She then wrote "Rishikesh" and "and jim Corbett" and got "Thank you for your message. A member of our team will get back to you shortly."
- Went wrong: any text that did not look like another answer was saved word for word as the answer to the last question, so a remark about the number became her location. Her real answers then found the question already closed, "and jim Corbett" added nothing, and the guests question was repeated in the same words, which the repeat check handed to the team.
- Rule: a message of three words or more that talks about the number (number, phone, mobile, WhatsApp, contact, email) is a remark, never the answer to the question we asked; we thank her briefly and the same question stays open (ABOUT_NUMBER in lib/qualify.mjs). "And ...", "also ...", "or ..." with a place after a place adds a second place. The duplicate-reply and hand-over parts are L81 and L82.
- Test: Rupali: 'this is my fiancé
- Commit: 7abcbf1

## L89 Claude read the chat and understood it, then the code saved her words as the city anyway
- Date: 2026-11-26
- Chat: Rupali Bajpai (Instagram, @_rupali_bajpai). Same chat as L88. Claude's reading (understandChat) took "this is my fiancé's number" as a message about the number, and the reply even said so, but advance() then saved the same words word for word as the answer to the open question.
- Went wrong: the fallback in advance() ("no field extracted, so the text is the answer to what we asked") ran whatever Claude had understood. The code overrode the reading. L88 only added a word list (ABOUT_NUMBER), which is the same mistake in smaller form.
- Rule: Claude's reading of the newest message decides. When it says the intent is anything other than "answering" (other, sharing_contact, question, complaint, wants_call, correcting), the words are never saved as the answer to the open question; the question stays open. The raw-text fallback applies only when Claude read it as an answer, or when no reading exists. Both channels pass the intent as extracted.readIntent.
- Test: Claude's reading decides
- Commit: 5652e7f

## L90 When Claude cannot understand a reply, say so instead of silently asking again
- Date: 2026-11-26
- Chat: Rupali Bajpai (Instagram, @_rupali_bajpai), same chat as L88 and L89. After L89 a reply Claude cannot read is no longer saved as the answer, but the same question came back with no sign that we had not understood.
- Went wrong: the lead is left wondering whether her message was read at all.
- Rule: when Claude's reading is "other" (it could not make sense of the message), the reply starts "Sorry, I did not understand that." and the same question is asked once more. Other non-answers (a question, a contact, a call request) keep their own replies.
- Test: Not understood: when Claude cannot make sense
- Commit: fab582f

## L91 "Is there a sooner spot?" got a generic hand-over instead of an answer
- Date: 2026-11-26
- Chat: Aayush Bhargava (Instagram), about 7 PM. He chose a phone call and was offered Fri 4 Dec 12:00 pm, Sat 5 Dec 3:30 pm and Sun 6 Dec 11:30 am. He wrote "if there is a sooner spot that would be great ?". We sent "I understand you're hoping for an earlier spot with us... A member of our team will personally get back to you shortly." He wrote "ok". (Read from her screenshot and the code; the connector was returning Bad Gateway, so the saved state could not be read.)
- Went wrong: any message with a question mark while times were on offer, and no time picked, went straight to a person as "lead-question". A request for an earlier time is an ordinary part of picking a call time, and the reply did not say whether anything earlier existed.
- Rule: "sooner", "earlier", "earliest", "asap" while times are on offer look at the calendar again (consultTurn, sooner in lib/consult.mjs). If an earlier time has opened up it is offered; otherwise we say these are the earliest times we have and ask our team to see what can be arranged (call-time-request).
- Test: Aayush: 'if there is a sooner spot
- Commit: f47fee2

## L92 Two questions from Prachi were never answered: "weddings in Ranakpur?" and "what difference with and without decor?"
- Date: 2026-11-26
- Chat: Prachi Nandwana (Instagram, @prachinandwana), about 3 PM. Her first message asked "Do you guys do or have done weddings in Ranakpur ?". We welcomed her and asked the date. Later she said she needs planning, that decor is 50-50, and asked us to help her understand the difference the package would make with and without decor. Her answer completed the details, so we sent the summary and the call times. Neither question was answered or passed to the team. The call was booked for Thu 3 Dec 4:30 pm.
- Went wrong: a question was only noticed by a "?" or a price/inclusions pattern. The first one was ignored in the first reply; the second had no question mark and came with an answer, and the summary step also dropped any answer written for the message.
- Rule: Claude's reading reports what the lead asks us (asks_us), in any wording, with or without a question mark, also next to an answer. It is answered by Claude from the facts (draftFlowAnswer); if the facts do not cover it, the reply says "That is a good question, and our Founders will answer it properly on the call." and the team is told (lead-question). The answer goes before our next question, and before the summary too.
- Test: Prachi: a question that was asked is answered
- Commit: 6a1679c

## L93 "Next year" and "In October" arrived together; we told him an approximate month works
- Date: 2026-11-26
- Chat: Anmol Gupta (Instagram, @_anmool), about 7:31 PM. We asked the date. He sent "Next year" and, a second later, "In October". The run for "Next year" sent "Noted! Even an approximate month works, for example "November"." (the question was dropped because his newer message had answered it, but the nudge stayed). The next run saved October 2027 and asked for his number.
- Went wrong: a reply whose only job was to nudge for the answer was still sent after a newer message had given that answer, so he was told to give what he had just given.
- Rule: a nudge (date retry, "noted, thank you" repeat, "sorry, I did not understand") is not sent when dropAnswered finds that a newer message already answers the question; that message's run replies. Instagram only (the WhatsApp handler has no such check).
- Test: Anmol: 'Next year' then 'In October'
- Commit: 5b4354b

## L94 Reading an Instagram chat could take 30 seconds and time the connector out
- Date: 2026-11-26
- Chat: Rupali Bajpai, Neha Lowanshi, Meet Gidwani (the owner's read_chat and send_message through the connector). Ten requests between 7:06 and 7:45 PM ended in Bad Gateway (Netlify cut them at 30 seconds). One log line showed the lookup of the chat in Instagram taking about 30 seconds.
- Went wrong: every read asked Meta for the list of the 50 latest conversations, with their participants, to find the one belonging to a username, and that call has no time limit and can take 30 seconds. A reply to a lead is slowed by the same call.
- Rule: the conversation found for a username is remembered (blob store ig-conv), so the list is asked only the first time; a remembered conversation that no longer answers is looked up again once; every Instagram call is given up on after 12 seconds and the caller falls back to our own record.
- Test: Slow Instagram: the conversation of a username is remembered
- Commit: f60b450

## L95 A message sent by hand left the chat switched off, so the lead's reply went unanswered
- Date: 2026-11-26
- Chat: Rupali Bajpai (Instagram, @_rupali_bajpai). Her chat had been handed to a person. The owner's tools sent her the guests question, the next question and the call question by hand. The chat stayed "agent handed to a person", so when she answered "150 pax", "full planning" and "phone call" nobody replied until the owner noticed each time.
- Went wrong: send_message sent the words and said nothing about the agent still being off for that chat.
- Rule: send_message to a chat that is held or handed to a person ends with a NOTE saying the agent is still off and will not answer the reply; the answer then is resume_agent, or offer_call_times for call times (which also sets the booking up), unless the team is writing in the chat. The person using the tool must pass that on to the owner.
- Test: Rupali: a message sent by hand
- Commit: 8a6903d


## L96 "Can we do it little early?" got the generic hand-over, so her next message went unanswered
- Date: 2026-11-27
- Chat: sani samrita (Instagram, @sanisamrita95), about 6:38 PM IST. She chose a phone call and was offered Fri 4 Dec 1:00 pm, Sat 5 Dec 5:30 pm and Sun 6 Dec 11:30 am. She wrote "Can we do it little early?"; the log shows ESCALATE ig (lead-question). The agent sent "Thank you for your message. A member of our team will get back to you shortly." and was off for the chat, so her next message "Tomorrow works better" had no reply.
- Went wrong: the check for a request for a sooner time (L91) knew "sooner", "earlier", "earliest" and "asap" but not "early" ("little early", "a bit early", "do it early"). The question mark then sent it to a person with no answer.
- Rule: "a little early", "a bit early", "do it early", "any early slot" and "early one/slot/time/call" are a request for an earlier time, answered like "sooner" (L91): an earlier time if one has opened up, otherwise "these are the earliest" and the team is asked. "Early" in a question about something else still goes to a person.
- Test: Sani: 'Can we do it little early?'
- Commit: 973f7d4

## L97 "5 dec 5.30pm" was not read as the offered 5:30 pm, so new times were offered
- Date: 2026-11-27
- Chat: Nikhil Sahu (Instagram, @_nikhilsahu__), about 6:40 PM IST. He was offered Fri 4 Dec 1:00 pm, Sat 5 Dec 5:30 pm and Sun 6 Dec 11:30 am (stage slots, number saved). He wrote "5 dec 5.30pm 8987496486". The agent answered "Here are the times available around then" with Sat 5 Dec 12:00 pm, 5:30 pm and 7:00 pm instead of booking the 5:30 pm he had named.
- Went wrong: parseRequest (lib/calendar.mjs) read a clock only as "5:30" or "5pm". "5.30pm" matched as "30pm", which is not a time, yet still counted as a named time (explicit), so no offered time fitted and chooseSlot said "none".
- Rule: a dot between hour and minutes ("5.30pm", "5.30 pm") is a clock time when am or pm follows; a clock that cannot be read is never counted as a named time.
- Test: Nikhil: '5 dec 5.30pm' with his number
- Commit: 1dead4a

## L98 "What all do you guys plan?" was handed to a person with the generic reply
- Date: 2026-11-27
- Chat: Chinmai Rastogi (Instagram, @old_fashioned_gypsy), about 9:05 PM IST. We had asked how many guests. She sent "What all do you guys plan?" and then "80-100". The log shows ESCALATE ig (lead-question) for the first message: the agent sent "Thank you for your message. A member of our team will get back to you shortly." and handed her to a person. The run for "80-100" was skipped because our reply already followed it, so her guest count was never saved.
- Went wrong: the question was answered up front only when Claude's reading set asks_us. When the reading left it empty (read as a plain question or "other", or no reading), advance() saw a question with nothing answering it and handed the chat over (QUESTIONISH, lib/qualify.mjs).
- Rule: askedUs (lib/understand.mjs) takes Claude's asks_us first; when it is empty, a message built as a question (a question mark or a question word first) that Claude did not read as an answer, a call request, a contact, a correction, confused or a complaint is still the question. It is answered from the facts or "our Founders will answer it on the call", the team is told, and the questions carry on (L92). Both channels.
- Test: Chinmai: 'What all do you guys plan?'
- Commit: 9853059

## L99 Every connector read and send took about 27 seconds and ended in Bad Gateway
- Date: 2026-11-27
- Chat: Chinmai Rastogi, Nikhil Sahu and sani samrita (Instagram), 9:30 to 10:15 PM IST. The owner approved three replies and none could be sent: every send and most reads through the connector ended in Bad Gateway. Netlify showed operator-mcp answering in 26 to 30 seconds (the other functions took 1 to 4) and 37 of 90 requests failing. Retries were then refused with "we messaged them in the last five minutes" though nothing had gone out, and the owner's screenshots of the three chats showed nothing sent.
- Went wrong: (1) L94 gave each Meta call a 12-second limit, but one read of a chat makes up to three calls (the conversation, the list of chats again, the messages), so a slow Meta took about 27 seconds for a read and a send then added Claude's check and the ManyChat call on top, past Netlify's 30 seconds. (2) The pre-send check to Claude and the ManyChat send had no time limit at all. (3) The five-minute lock per lead was taken before the send and never given back, so a send that timed out, failed or was refused locked the lead and refused every retry.
- Rule: one read of an Instagram chat has one budget (6 seconds from the connector, 20 elsewhere) shared by all its calls, then our own record is used; the pre-send check has a 14-second budget for both tries and the ManyChat send 8 seconds; the connector answers itself after 24 seconds with "outcome unknown, read the chat first"; the lock per lead is given back unless a message went or it is unknown whether it went.
- Test: Connector timeouts (L99)
- Commit: 6a3445e

## L100 Finding a lead for the connector read every saved Instagram contact one by one
- Date: 2026-11-27
- Chat: the same night as L99 (Chinmai Rastogi, Nikhil Sahu, sani samrita). After the L99 deploy every connector call still ended after 24 to 30 seconds, reads too, so Meta was not the main cause. Netlify showed operator-mcp calls of 26 to 28 seconds almost to the second, whatever was asked.
- Went wrong: every connector tool begins by finding the lead (find in netlify/functions/operator-mcp.mjs), which listed every saved contact: listIgContacts (lib/igstate.mjs) read up to 600 Instagram contacts one after another from the blob store, and the two lists were also read one after the other. With the number of leads now saved that alone took about 27 seconds, and it grows with every new lead.
- Rule: a list of saved contacts is read many at a time (25 at once, lib/pool.mjs), in the same order, and the WhatsApp and Instagram lists are read together.
- Test: Slow lookup (L100)
- Commit: 70e42ac

## L101 A lead whose ManyChat contact was deleted could not be written to
- Date: 2026-11-27
- Chat: Chinmai Rastogi and Nikhil Sahu (Instagram), about 10:35 PM IST. The owner's approved replies to both were refused by ManyChat with "Subscriber is not active". The owner deletes contacts in ManyChat often, because ManyChat changes the plan above 1500 contacts.
- Went wrong: every Instagram message went out only through ManyChat, by the subscriber id saved when the lead first wrote. A contact deleted in ManyChat has no live subscriber, so nothing could reach the lead, though the Instagram chat was still open and inside the 24-hour window.
- Rule: when ManyChat answers that the subscriber is not active or not found, the same message goes through Meta's Instagram API (found by the lead's username, lib/igapi.mjs sendViaInstagramApi), and only for that reason, so no other error can send a message twice; if that fails too, both reasons are shown.
- Test: Deleted ManyChat contact (L101)
- Commit: 071d895

## L102 A lead whose ManyChat contact was deleted became a stranger when she wrote again
- Date: 2026-11-27
- Chat: Chinmai Rastogi and Nikhil Sahu (Instagram). The owner deletes ManyChat contacts often (ManyChat changes the plan above 1500 contacts). When such a lead writes again ManyChat makes a new contact with a new subscriber id.
- Went wrong: the agent keeps everything about a lead by the ManyChat subscriber id: details, stage, hand-over to a person, booked call, the chat so far, the sheet row. A new id meant a new lead: the same questions asked again, a call already booked forgotten, a second sheet row, and the saved chat left behind under an id that no longer works.
- Rule: when a message arrives under an id with no saved chat and an earlier record has the same Instagram username, that record is carried over to the new id (details, stage, hand-over, booked call, history, when she first wrote), the old record is marked as merged and no longer listed, and her sheet row takes the new id (lib/adopt.mjs, at the start of ig-process-background). It never throws and never matches without a username.
- Test: Deleted ManyChat contact (L102)
- Commit: 03d12e8

## L103 A lead was one carry-over away from being answered as a stranger
- Date: 2026-11-27
- Chat: Chinmai Rastogi and Nikhil Sahu (Instagram). After L102 the saved chat was carried to the new ManyChat id by Instagram username alone, and it never threw: if the match missed (a renamed handle, a blob error, a slow lookup) she was simply treated as a new lead.
- Went wrong: the only thing tying a lead to her history was an id ManyChat can delete, backed by a handle she can change. When that failed for any reason the agent answered a known lead as a stranger: the same questions again, a booked call forgotten, a second sheet row. Worse, a failed check looked exactly like "no match".
- Rule: every lead has a permanent key of our own (blob store lead-index) linked to her Instagram-scoped id from ManyChat (it belongs to the person and survives the contact being deleted), to every ManyChat id she has had, and to every handle she has used; resolution order is Instagram id, ManyChat id, handle, then a scan of older records by handle for leads saved before the index. Phone numbers never decide who someone is (a number can be a fiancé's or a parent's), and neither does a handle that is not a real one: ManyChat sometimes passes its unfilled placeholder "{{ig_username}}", which would have tied every such stranger together. A new ManyChat id for a known lead carries her chat from her latest id. A check that fails (not "unknown", a failure) is retried once, and if it still fails the lead is not answered: the team is told (identity-check-failed) and the agent stays quiet (lib/adopt.mjs identifyLead, first thing in ig-process-background).
- Test: Permanent lead identity (L103)
- Commit: 7da2807

## L104 The chats already open had no permanent id, and the Instagram link could only be tested by sending
- Date: 2026-11-27
- Chat: the 60 open Instagram chats (many from before the permanent key existed), and the first replies to Chinmai, Nikhil and Sani, which could not be sent.
- Went wrong: the permanent key (L103) only learned a lead when she next wrote, and only knew ManyChat's id and her handle. A lead who renamed herself, or whose ManyChat contact was already deleted, had nothing to be found by. The look-up of a chat by username only looked at Meta's newest 50 chats, so older leads were "not found". And whether the Instagram connection may send could be learned only by sending to a real lead.
- Rule: the id Meta gives our own app for a person never changes, so it is saved too (lead-index i:meta:), found by asking Meta for the chat under her current handle when a never-seen ManyChat id arrives (lookupMetaId). One backfill pass (lib/idbackfill.mjs, owner tools backfill_ids and backfill_ids_result) pages through every Meta chat, matches saved leads by handle, previews first and writes nothing until told to apply, and reports leads not found, leads without a real handle and the same person saved twice (never merged automatically). check_instagram tests the link without sending: it asks Meta to send to a recipient that cannot exist and reads Meta's answer. None of these send anything to a lead.
- Test: Permanent ids for the chats already open (L104)
- Commit: eba33a1

## L105 Two quick messages arrived as one: the agent asked Yash again what he had already answered
- Date: 2026-11-28
- Chat: Yash Chawla (Instagram), 10:28 PM IST. The agent asked "Google Meet video call or a phone call?"; he wrote "A regular phone call would be easier for me." and, seconds later, "But next week". The agent replied "Just to check, would you prefer a Google Meet video call or a phone call?".
- Went wrong: ManyChat sent the event without the message text, so the agent read it back from ManyChat, which only ever gives the newest thing the lead typed. Both of his messages (two events, seconds apart) were read as "But next week"; the first was never seen. Alone, "But next week" is no answer, so the question was asked again. Replaying the stage confirmed it: "But next week" alone gives exactly that reply, both messages together are taken as a phone call.
- Rule: when the event comes without text, what she wrote since our last message is read from the real Instagram chat, and that is used when it holds what we have and more (burstText, lib/dupe.mjs); a message read twice in one burst is joined once (joinQueued, lib/igstate.mjs). Meta can lag, so a chat that does not hold what we have changes nothing.
- Test: Two messages in a burst (L105)
- Commit: b14ad5b

## L106 A new lead gave her number and asked for WhatsApp, and was asked again how we can help
- Date: 2026-11-28
- Chat: Kasturi Nadar (Instagram), 7:05 PM IST, a reply to an ad. She sent "9769535235" and then "Can we connect on WhatsApp". The agent answered "Hi Kasturi! Welcome to Saffron Collective. How can we help you?" and nothing more; she waited hours.
- Went wrong: the front desk (Claude reading a first message) judged that it could not tell what she wanted and chose the fixed welcome that asks how we can help. But she had told us: her number, and that she wants WhatsApp. The number was not kept, and because a lead who has only been welcomed holds no questions she did not appear in the connector's lists, so the owner could not even find her by name or handle.
- Rule: when the front desk cannot tell what a new lead wants but she has given a readable number and asked to connect on WhatsApp, her number is kept (her record and the sheet) and she is answered: thanked for the number, told yes we can connect on WhatsApp and that the team will message her there, and asked once what she is planning (whatsappAskText, lib/media.mjs, in the "open" case of ig-process-background). The owner's find now also finds a lead who has only been welcomed, and save_number keeps a number she gave in the chat for such a lead. The team is not alerted and the welcome is not changed for other messages (the owner's choice).
- Test: A new lead who gives her number and asks for WhatsApp (L106)
- Commit: 39011a6

## L107 "You can share me here only" was passed over: the question moved on and the number stayed "Pending"
- Date: 2026-11-29
- Chat: Anjali Jaiswal (Instagram). Asked "May I have your mobile number...?", she wrote "You can share me here only". The agent asked "Which city or destination are you considering?" with no acknowledgement.
- Went wrong: the rule for this existed since L85 (a refusal like "here only" is acknowledged with "No problem, we will continue right here." and kept as "Not shared"), but when Claude has read the chat, the message carries a marker (readIntent, added in L88). The number step counted that marker as "she answered something else", so the refusal branch was never reached: no acknowledgement, and the number stayed "Pending" (so it could be asked for again). Replaying her message with the marker reproduced the reply exactly.
- Rule: markers that describe how Claude read a message (readIntent, confused) never count as an answer to another question; a refusal of the number is acknowledged and kept as "Not shared" whether or not Claude has read the chat (aboutOther, lib/qualify.mjs).
- Test: Declining to give a number (L107)
- Commit: 51397b2

## L108 An event manager who only wanted furniture on rent was run through the wedding-client flow
- Date: 2026-11-29
- Chat: Vaibhav Singh Bisht (Instagram). "I am a event manager, I have an event on 6th dec for which I need some furniture on rent, if you could provide me I will help you to promote you." The agent answered "our Founders will answer it on the call", asked city, number and guests, showed a summary, asked Meet or phone, offered call times on 7, 10 and 11 Dec (after his event), and ended with the generic "A member of our team will get back to you shortly" when he objected.
- Went wrong: the front desk read him as a client and started the client questions. He is a business that wants to rent from us for its own event, and none of the client flow (questions, summary, call times) applies to him.
- Rule: a business or professional (event manager, planner, agency, company, brand) who wants to hire, rent or buy from us for its own event or client, or offers a collaboration or to promote us, is a business enquiry: one reply that thanks them, asks only for the event details we do not already have (one safe question, from Claude's reading of the chat), says the team will get back to them as soon as possible and gives the number to call, then the chat is held for the team and the team is alerted (business-enquiry). No client questions, no summary, no call times, no Meet-or-phone question.
- Test: Business enquiry (L108)
- Commit: b722fec

## L109 A lead who asked to connect on WhatsApp was told "our team will message you there", and nothing was ever sent
- Date: 2026-11-29
- Chat: Kasturi Nadar (Instagram). She gave her number and wrote "Can we connect on WhatsApp". We answered on Instagram ("Yes, we can connect on WhatsApp, and our team will message you there") and then nothing went to her on WhatsApp for 14 hours. She saw the Instagram reply and did not answer.
- Went wrong: the reply of L106 only kept her number and answered on Instagram. It started no WhatsApp chat and alerted nobody, so the promise had no sender. The follow-up job that sends the approved WhatsApp templates waits 12 quiet hours, needs the WhatsApp chat to be read first, and for these leads often logs "chat could not be read, nothing sent". The nudge (nudge.mjs) only chases chats in the question flow, and she was saved as "new".
- Rule: a lead who gave her number and asked to connect on WhatsApp (the note "Asked to connect on WhatsApp" on her sheet row) gets the WhatsApp chat started by the agent: within 10 am to 8 pm, within one job run, the approved quiet follow-up template goes to her number. The real chat that was read is her Instagram chat, and Claude is handed it (contextCheck) before anything is sent. Nothing is sent when that chat cannot be read, when Claude says no, when she is already with us on WhatsApp, or when the chat is stopped. Her reply is answered in context (followOpen). The owner can mark such a lead with save_number whatsapp:true.
- Test: WhatsApp first contact (L109)
- Commit: 94bc83f

## L110 Call dates were offered 8 to 12 days ahead: the Founders' calendar was full at four calls a day
- Date: 2026-11-29
- Chat: Vaibhav (and others). Times were offered on 7, 10 and 11 Dec while the leads wanted a call that week, and leads forget when the call is that far away.
- Went wrong: not a mistake in the text. The Founders' calendar had a three-day wedding (30 Nov to 2 Dec), and 3 to 6 Dec each already held four calls, the daily limit copied from the Google appointment schedule. So the first open day was 7 Dec.
- Rule: the agent books up to six calls a day (MAX_PER_DAY in lib/calendar.mjs, raised from four by the owner). The 30-minute buffer stays: the cap, not the buffer, was what filled those days. The Google appointment schedule is the owner's to change.
- Test: Call dates (L110)
- Commit: 3debd7f

## L111 The "save her number for WhatsApp" tool crashed after the deploy: a constant was used but never imported
- Date: 2026-11-29
- Chat: Kasturi (@kastur_nadar). After the L109 deploy, save_number with whatsapp:true answered "WA_ASKED_NOTE is not defined".
- Went wrong: operator-mcp.mjs used WA_ASKED_NOTE without importing it from lib/leadfields.mjs. The import was missing from the committed file and the tests never ran that line, so it only showed on the live connector.
- Rule: a lib constant used in a function file must be imported there; a test now checks every function and lib file for it.
- Test: Every lib constant a function file uses is imported there
- Commit: 80b620a

## L112 "What else do you plan?" got "the Founders will answer on the call", and his next line was read as a complaint
- Date: 2026-11-30
- Chat: Dr. Vaibhav Agrawal (Instagram, wedding 9-10 Feb 2027, about 500 guests). He asked what we do besides decor (venue, caterers, band, photographers) because he had booked some things already.
- Went wrong: our facts did not say what each planning option covers, so Claude handed the question over and the fixed "Founders will answer it properly on the call" went out, with no call booked, and the same planning question again. His next line, "Like venue, caterers, band, photographers.", finished his own question but was read alone as a complaint and got the generic "A member of our team will get back to you shortly". Nothing answered him, and he saw both messages and waited.
- Rule: the services facts say what Full, Partial and Day-of cover, and that a couple who has booked some things can take only what they still need (no prices: they stay with the fixed answers). A short "Like...", "such as..." or "for example..." line that follows the lead's own question is part of that question: it is answered with it and never handed to the team as a complaint, on both channels.
- Test: What else do you do (L112)
- Commit: e05316c

## L113 She had already said her city, and we asked for it again
- Date: 2026-11-30
- Chat: Poonam Singh (Instagram, wedding 22 Feb, Buxar, Bihar). She sent "22feb" and "Buxar Bihar city" together; the agent saved the date, asked for her number, then asked "Which city or destination are you considering?" after she shared it.
- Went wrong: only the date was saved from the two lines sent together, and the plain-code fallback can only find a date, never a bare place name, so the city was lost and asked again. She saw it and stopped replying. (The chat Claude reads also does not show Instagram's phone-number card, so a message that said "I have noted your number" was refused by the check until the number was left out.)
- Rule: before the next question is asked, Claude looks once through the lead's own earlier messages for details still missing and saves what it finds, on both channels. A detail the chat already holds is never asked again.
- Test: Poonam (L113)
- Commit: e503219

## L114 Booked calls on Instagram never got their WhatsApp confirmation
- Date: 2026-12-01
- Chat: Raj Saxena (Instagram, call booked Sat 5 Dec, 12:00 pm). The chat says "We will also share the call details with you on WhatsApp", and nothing came. The logs show the same for every Instagram booking they cover: "WhatsApp call confirmation not sent (the chat could not be read)".
- Went wrong: the confirmation read only the lead's WhatsApp chat. A lead who booked on Instagram and has never written on WhatsApp has no chat there that can be read, so the one-rule check refused every confirmation. The reminders read the same chat, so they are held back too until a WhatsApp chat exists.
- Rule: when there is no readable WhatsApp chat, the Instagram chat where she booked is the real chat that is read and given to Claude before the confirmation template goes (lib/confirmread.mjs). A WhatsApp chat that holds messages is still the one read first; nothing is sent when neither chat can be read.
- Test: Call confirmations (L114)
- Commit: 8602e8a

## L115 She had typed her number, and we asked for it twice more
- Date: 2026-12-01
- Chat: Dr. Shivani (Instagram, wedding Feb 2027, Hyderabad). She sent "SURE" and "7981656459" one after the other. The agent answered "SURE" with "Whenever you are ready, may I have your mobile number...", the number message was set aside ("our reply already follows this message and the run before had read it"), and after "I have shared you" it explained why a number helps and moved on. She finally sent the number again as a contact card.
- Went wrong: the number was looked for only in the one message being answered. The run that answered "SURE" had the number message in the chat it read, but a number is taken only from the newest message, and the next run was dropped as already read, so the number was never saved.
- Rule: when no number is saved and none is in the newest message, the lead's own recent short messages are looked through for one (not someone else's number, not our words), so a number she has already typed is never asked for again.
- Test: Dr. Shivani (L115)
- Commit: 6661415

## L116 The agent asked for things the lead had already told it
- Date: 2026-12-01
- Chat: Dr. Shivani (Instagram). She had typed her number in an earlier message and was asked for it twice more. Swati's point: the agent does not look at the earlier messages before it answers, and a person who had read them would have seen the number.
- Went wrong: each fix looked for one kind of detail in one place (the newest message, then the recent chat for numbers, L113 for event details). Nothing checked the question that was about to be sent against what the lead had already said, so any other detail could still be asked twice.
- Rule: the last step before a question goes out is generic. Claude is given the lead's own earlier messages and the exact question, and says whether it was already answered. If so the answer is saved (it must be short, the right kind of answer, and really in the lead's own words; a number must be hers, not someone else's) and the flow moves to the next question, up to twice. If the check cannot run (no key, timeout, error) the message goes out as before, so it can stop a repeat but never block a message.
- Test: Already answered (L116)
- Commit: 14de7c1

## L117 A client who wrote "vendors" was sent the vendor sign-up link
- Date: 2026-12-01
- Chat: Mansi Singh (WhatsApp, temple wedding, venue locked). Her first message said they wanted someone "who could help us manage the venue, vendors, etc." and the agent answered with "Thank you for your interest in working with Saffron Collective! Please create your vendor profile here". She replied "Not relevant. Not a vendor". The team then apologised and booked a call for tomorrow at 2 pm.
- Went wrong: a fixed word rule decided who she was. The word "vendors" sent the link on its own, and Claude never read the message (the run left no log lines). The chat was then flagged vendor, so her next message would have got the vendor reminder, and she would have stayed out of the client questions. A first attempt at a fix only narrowed the word list, which was wrong: real vendors rarely say "I am a vendor", they just describe what they offer, so a word list cannot tell them apart.
- Rule: nothing sends the vendor link on words while the front desk is on. Claude reads the message and the chat and decides what the person wants (a client planning an event, or a business offering something). The word rules decide only when the front desk is switched off. If we sent the link and Claude then reads the person as a client, the vendor flag is cleared and a person apologises.
- Test: Mansi (L117)
- Commit: db233f2

## L118 She answered the offered times with questions and her own times, and got a fixed "we will get back to you"
- Date: 2026-12-01
- Chat: Subonita (Instagram, wedding in Rishikesh 15-16 Feb 2027, about 80 guests). After the call times were offered she wrote a long reply: is the team available for 15-16 Feb, what is the indicative fee for her trimmed scope, and she would take Thursday evening or Saturday early afternoon, otherwise Option 1 (Sun 6 Dec, 1:30 pm), once those are confirmed. The agent answered "Of course. Our team will get back to you shortly with a time that suits you."
- Went wrong: her reply was matched against the three offered times, found no match, and the "a time we did not offer" path sent its fixed line when no other times were free. Nothing read the message, so both questions, her preferred times and her fallback were ignored, and it sounded as if the team would only come back with a time.
- Rule: a reply to the offered times that is long, or asks about availability or our fee, is read by Claude first (readSlotReply). The reply is put together in code from short pieces that come from her own words: our Founders will check availability for her dates and/or share an indicative fee before we lock in a call, and her preferred times are noted as she wrote them. Nothing is promised and no figure is given. The team is alerted as an availability/fee question with her ask and times in the lead's notes. If Claude cannot read it, or she asks something else, the call-time rules carry on as before. (English only for now.)
- Test: Subonita (L118)
- Commit: 3add02c

## L119 "Anything before Sunday?" was read as choosing Sunday, and a call was booked
- Date: 2026-12-02
- Chat: Aasheesh Sharma (Instagram, in Toronto, "late on a Saturday night"). The times offered were Sun 6 Dec 2:30 pm, Mon 7 Dec 4:30 pm and Thu 10 Dec 12:00 pm. She replied "Okay anything before Sunday in that case?" and the agent booked Sunday 6 Dec 2:30 pm and sent the confirmation.
- Went wrong: the reply was matched against the offered times by words only. "Sunday" matched exactly one offered time, so it was booked. "Anything before" was never read, so she was asking for the opposite and got a call she had not chosen.
- Rule: a reply to the offered times is read by Claude first (readSlotIntent), with her whole message, the times we offered and the chat. Claude says whether she is picking one, wants earlier, wants later or other times, is asking a question, or is declining. A day name is not a pick when she asks for something before, after or other than it. A time is booked only when Claude and the old matching agree, or when the old matching found nothing and Claude read a clear pick. A bare "2" or "the second one" needs no reading. If Claude cannot read it, "before/earlier than <day or date>" (BEFORE_DAY) is still never a choice of that day. Fails open to the old rules.
- Test: Aasheesh (L119)
- Commit: a6471b5

## L120 The WhatsApp confirmation for a booked call was held because the pre-send check came back empty
- Date: 2026-12-02
- Chat: Aasheesh Sharma (Instagram). The agent booked a call and told her "We will also share the call details with you on WhatsApp". The log for that run: "operator: Claude gave no tool call; stop_reason=max_tokens blocks=thinking output_tokens=300", then "WhatsApp call confirmation not sent (Claude could not check the chat)". Nothing reached her WhatsApp and nobody was told except through the needs-team list.
- Went wrong: the pre-send check was given 300 tokens. Claude began with a thinking block that used all 300, so it never reached the send_it / do_not_send tool; the second try had the same limit. The check failed closed, as designed, but only because of the size of the allowance. This is a different cause from L114 (no WhatsApp chat), which was already fixed and worked here: Claude was given her Instagram chat.
- Rule: the pre-send check has 1500 tokens (GATE_TOKENS) so it can think and still call a tool. It still fails closed if Claude gives no answer. Every other Claude call also has at least 1000 tokens (room() in lib/claude.mjs, a floor in callTools and in playbook.mjs): a thinking block counts against the cap, and the small ones fail open, so they would quietly cost the reading of a lead's reply. A test fails if any call goes back under 1000. After a deploy, the next real booking is the live check.
- Test: Aasheesh WhatsApp (L120) (two tests)
- Commit: 13a03c1, 35eeed4

## L121 "Whatsapp call would be fine?" was sent to a person, and "right now" got a fixed "we will get back to you"
- Date: 2026-12-02
- Chat: Deepshree Rana (Instagram, wedding in Rishikesh, 100-120 guests). We asked "Google Meet video call or a phone call?"; she wrote "Whatsapp call would be fine?" and "There's network issue in my area right now". She got "Thank you for your message. A member of our team will get back to you shortly." and then wrote "Can you call me right now or please give me the time around which I will receive the call", which nobody answered for about five hours. Harshit Shukla asked "Or Is it possible right now?" after his call was booked and got the same fixed line.
- Went wrong: the answer to the call question was read from a word list (video, meet, google, phone, "call me"...). "Whatsapp call" matched none, and any question mark in the call step sent the chat to a person. Nothing read what she meant.
- Rule: in the call step Claude reads the reply first (readCallPref): Meet, phone, WhatsApp, either, or not clear, and whether she asks to talk right now. A WhatsApp call is accepted (the Founders can do it): it is booked as a call to her number, the times are offered as "the WhatsApp call", the confirmation says "They will call you on WhatsApp", and the calendar event says so. "Right now" is noted in the lead's notes, the times still go out with "our team will check if a Founder is free today", the team gets a call-right-now alert, and nothing more is promised. If Claude cannot read it, the old rules carry on. English only for now.
- Test: Deepshree (L121)
- Commit: 2beb7f4

## L122 Claude's answer was read from the first block only, so a thinking block first emptied it; the hold message never saw the chat
- Date: 2026-12-02
- Chat: Aasheesh Sharma, Harshit Shukla and Deepshree Rana all got exactly the fixed line "Thank you for your message. A member of our team will get back to you shortly." The code first asks Claude to write a hold that shows it understood, and falls back to that line when the draft is empty. It was empty in all three.
- Went wrong: 19 places read Claude's answer as content[0].text. This model can put a thinking block first (the log showed blocks=thinking), which has no text, so the answer read as empty and the call quietly failed open. The hold draft was also given only the latest message, never the chat.
- Rule: Claude's answer is always the text blocks joined (textOf in lib/claude.mjs); nothing reads content[0] alone, and a test fails if anything does. The hold message is written from the last 8 messages of the chat as well as the newest one, says what they just asked, and never repeats what we already told them; the fixed line is the last resort.
- Test: Deepshree (L122)
- Commit: 2beb7f4

## L123 The introduction video after a booked call (a request, not a mistake)
- Date: 2026-12-02
- Chat: Swati asked that every lead whose call the agent books also gets the Saffron introduction video, in the chat they booked in.
- Went wrong: nothing yet; this entry records the rules so the feature cannot drift. Instagram cannot take video through ManyChat, so it goes through Meta's Instagram API; WhatsApp goes through Wati's sendSessionFile.
- Rule: only after the agent books a call (cr.booked), once per lead (q.introVideoSent), as the line "Here is something about us, as a short introduction to Saffron Collective. Please have a look. 🌼" followed by the video, in the same chat the call was booked in. Instagram bookers still get the WhatsApp confirmation template without the video. Both sends pass assertContext, a failure is logged and counted (intro_videos_failed) and never touches the booking. "Details" and portfolio asks do not get the video for now.
- Test: Intro video (L123)
- Commit: a9f14b3

## L124 "Do you offer customized packages near Rishikesh?" got the package-type question; Rishikesh, his answer to the city question, was ignored
- Date: 2026-12-02
- Chat: Divyansh Mishra (@div_yayayay). We asked "Which city or destination are you considering?"; he wrote "Do you offer customized packages near Rishikesh?". The agent replied "Happy to share the right details. Are you looking for a package for the entire wedding, a décor package, or a planning package?" and never took Rishikesh as the destination or answered his question.
- Went wrong: the word list (isPackageAsk: "packages") fired on its own, even though Claude's reading of the message did not call it a package-details ask. The code was `isPackageAsk(text) || read.asksPackage`, so the word list could override Claude.
- Rule: when Claude read the message, asks_package is Claude's answer alone; the word list is only the net when Claude could not read (packageAsked in lib/facts.mjs). Claude's prompt says "do you offer ... near <place>" is a question for us, not a request for the package list, so it goes down the normal path: the place is saved as the answer to the city question, and the question is answered from the facts or the Founders are told.
- Test: Divyansh (L124)
- Commit: 262a908

## L125 The intro video timed out for an Instagram booking and nothing showed whether the video arrived
- Date: 2026-12-02
- Chat: Laghima Tiwari (@laghima.tiwari), booked at about 9:18 pm IST. The log said "intro video not sent ... The operation was aborted due to timeout". Siddak Kaur booked later with no error logged, but a success was never logged either, so "no error" could not be told from "delivered".
- Went wrong: Meta fetches the 9 MB file from our site before it answers, and 25 seconds was not enough; and successes left no trace.
- Rule: Meta gets 60 seconds to take the video (INSTAGRAM_VIDEO_WAIT_MS); on a timeout the video may still arrive, so it is never sent again; every successful intro video is logged ("intro video sent to ...").
- Test: Intro video (L125)
- Commit: 262a908

## L126 "Where your property situated" never got the explanation that we own no property; "Rishikesh" never got the venue-help line; "Noted, thank you!" sat after a real answer
- Date: 2026-12-03
- Chat: Anil Bhalla (@anil.bhalla.756) opened with "Someone in my family is getting married", the occasion was still asked (twice), and his "Where your property situated" got where the company is based, then "Noted, thank you!", then the same occasion question. Vartika Saxena named Rishikesh; the reply reacted and asked the guest count, and a person had to follow up three hours later to say planning includes finding a venue.
- Went wrong: Claude answered from facts that did not say we own no property or that planning includes the venue search. The location answer carried no venue line at all. The "Noted, thank you!" short thank-you is added whenever the same question is asked again, even when we had just answered their question. The last already-answered check (L116) needed the saved word "Wedding" to appear in the lead's own words, which "getting married" never does.
- Rule: SERVICE_FACTS says we do not own or run a property, venue or resort, and that as part of planning we help look for one. The first location answer carries one fixed line, VENUE_HELP, then the next question (once only). "Noted, thank you!" is never added when we have answered their question. The already-answered check accepts Claude's "Wedding" when the lead's words are about marrying (grounded in what they said, not spelled the same).
- Test: Anil and Vartika (L126)
- Commit: 869b900

## L127 The same call reminder went out three times in one minute
- Date: 2026-12-04
- Chat: siddak kaur (WhatsApp +918171382464). At 10:00-10:01 IST she received "A gentle reminder about your call with the Saffron Collective Founders: Sat, 5 Dec, 4:30 pm IST" three times.
- Went wrong: the Netlify log shows the 15-minute call-reminder job running three times at 04:30:33, 04:30:49 and 04:31:05 UTC, 16 seconds apart; the first two ended with status 499 after about 15 seconds. Each run read chats one after the other (five of them "could not be read") and was still busy when the next started. A reminder was recorded as sent only after the template went, so every run still saw it as due. (The scheduler starting the job again after 15 seconds is read from those timings, not shown by Netlify.)
- Rule: every reminder is claimed before anything else (callrem:<call>:<kind>, 12 hours, lib/remindrun.mjs); a run that finds it claimed leaves it alone; an unreadable chat gives the claim back, a real "no" or a failed send keeps it. Each reminder reads its own chat in its own run record, and five go at once so the job finishes well inside 15 seconds.
- Test: Call reminders (L127)
- Commit: 1af8c3e

## L128 The agent answered from word lists and a script instead of reading the whole chat once and replying to it
- Date: 2026-12-04
- Chat: Swati's standing complaint across Anil, Vartika, Siddak, Divyansh and others: a reply that ignored what the lead had just asked or said, a question asked that they had already answered, "Noted, thank you!" after a real answer, the same question twice. Each was fixed one at a time (L37 to L127) and a new variation appeared next day.
- Went wrong: the question flow is a script (lib/qualify.mjs advance) that runs word lists and fixed lines, with Claude used only as a helper for one narrow job at a time (read, extract, ack, clarify). Word lists and code-added lines can overrule Claude's reading, so the reply is assembled from parts that never saw the whole chat together.
- Rule: behind BRAIN_MODE (off by default; shadow logs only; on sends) and BRAIN_CHANNELS (default instagram; both handlers are wired, WhatsApp asks no number question), ONE Claude call per message gets the whole real chat, what we hold, what is missing and the newest message, and writes the reply: the answer to what they said or asked first, then at most one next question. The code only checks it (lib/brain.mjs): every detail must be found in the lead's own words; prices, inclusions and the budget answer are our published words from lib/facts.mjs, never Claude's; the next question is the next missing detail in our order and Claude's wording is replaced by the fixed one if it breaks a rule; a detail asked twice is let go; a call to book, a complaint, an unclear number or any failure goes to the old flow unchanged. THE ONE RULE (L35) holds: no chat read, no brain call.
- Test: The brain (L128)
- Commit: 1b48bf3

## L129 "Hi can we shift this to tomorrow?" after a call reminder was handed to the team instead of being moved
- Date: 2026-12-04
- Chat: Janhavi (WhatsApp +918805251400). The 3:15 pm reminder said her call was Fri 4 Dec 4:30 pm. At 3:17 she wrote "Hi can we shift this to tomorrow?" and got "A member of our team will personally get back to you shortly"; at 3:36 "Okay" got a second "Our team has your message". Nobody moved the call and 4:30 passed.
- Went wrong: her call was booked outside the chat, so the agent held no saved state for it ("Saved details: none") and the reschedule step (which needs a booked call in the chat's state) never ran. The log shows ESCALATE for the message. Even with state, the reschedule check was a word list that does not contain "shift". The reply to "Okay" is not explained by the logs (no log line; it may be a person in the chat) and is not fixed here.
- Rule: a lead who is not in the questions and has a call record on their number (lib/calls.mjs callForLead, from 3 hours before the call time onward) is checked before anything goes to the team: Claude reads the chat and the booked call and says move, cancel or none (readCallChange); a move offers real times and moves the same calendar event. In a finished chat the same Claude reading decides move or cancel on both channels; the word lists only run when Claude could not read.
- Test: Janhavi (L129)
- Commit: 099eece

## L130 "Entire wedding package" was answered with the package question again
- Date: 2026-12-05
- Chat: Yashika (Instagram). "I am getting married." / "Please share details" got the welcome and the package question (entire wedding, décor, or planning). She answered "Entire wedding package" and got the same package question again (about 4:24 am IST, the first deploy with the brain on). Her answer was saved (requirement) but the reply ignored it.
- Went wrong: the answer was read as another request for package details, so our published package question was attached again. The logs do not say whether the brain or the old flow sent it (the brain logged nothing when it replied), so the fix is on both: it is certain a reply repeated our own question after the lead answered it.
- Rule: a message that answers the package question (we already asked it, or the chat holds the requirement, or the reading gave the requirement) is never treated as asking for package details; our published words are never sent twice in a chat (alreadySaid); the brain now logs every reply it sends ("brain: ig <id> replied ..."), so the logs show which path answered.
- Test: Yashika (L130)
- Commit: 37a7b53

## L131 "Sorry not be able to join" before a booked call got the vendor sign-up link
- Date: 2026-12-05
- Chat: Siddak (WhatsApp +918171382464, call booked for Sat 5 Dec 4:30 pm on Instagram). At 3:53 pm he wrote "Sorry not be able to join" and then "Duw to some urgent work". He got "Thank you for your interest in working with Saffron Collective! Please create your vendor profile here", then "A member of our team will personally get back to you shortly". The call was not moved.
- Went wrong: the front desk (Claude reading the message) was given only the single message and no hint that this person has a call booked, so "join" was read as a vendor sign-up; the chat was then flagged vendor, which also kept the new call-change check (L129) from running on the next message. The logs do not show why the L129 check did not catch the first message (it logged nothing), so that part is not proven; it now logs what Claude read.
- Rule: a lead with a booked call (found by number) is told to the front desk as such ("a message about not being able to join is about that call, never a vendor sign-up"), and a vendor reading or the vendor word rule never sends the link to such a lead: the team is told instead. The call-change reading is logged.
- Test: Siddak (L131)
- Commit: 36e988c


## L132 "We don't require wedding planners" still got the next question
- Date: 2026-12-06
- Chat: Shivani (Instagram, "shivee…", about 4:05 am IST on 6 Dec). She wrote "Oh apologies, I thought this page is of some venue. We don't require wedding planners but thankyou for the information." The reply started well (a warm line about being a planning and decor team, not a venue) and then asked "Would you like help with full planning, decoration only, or both?"
- Went wrong: neither flow had a way to read "no, thank you". The brain always ends with the next missing question (here the fixed requirement question), and the old flow's reading had no "not interested" intent. The chat was not identified in the logs (the brain's success log only exists from L130, not yet deployed), so which flow sent it is not proven; both are fixed.
- Rule: when Claude reads that the lead does not need or want us (wrong page, not interested, goodbye for good), the reply is Claude's warm answer exactly as it would have written it, and nothing added: no question, no published facts, no welcome; the chat is finished (stage done, closed), the follow-up jobs leave it alone, and a later message is answered briefly and kindly without selling. A thank-you, an answer or a question is not a closing.
- Test: Shivani (L132)
- Commit: f1a94ca

## L133 "I want your venue for 200 people on 2nd February" was told we do not own a venue
- Date: 2026-12-07
- Chat: +91 95200… (WhatsApp, 9:02 am). "Hlo", then "I want your venue for 200 peoples on 2nd february". The agent answered "We don't own or run a venue ourselves, but we plan your event at the venue you choose and help you find the right one as part of planning", then asked for the occasion.
- Went wrong: since L126 our published facts said we own no venue so Claude could answer "where is your property". Claude then used the sentence on its own for a plain venue enquiry, which sounds like a refusal. Finding the perfect venue is our job, so someone asking for a venue is a lead to help: welcome, then the kind of venue, the occasion and what is still missing.
- Rule: we never volunteer that we own no venue. The fact now says a venue enquiry is a lead to welcome and help, and the sentence is for a direct question about ownership or where our property is (Anil, L126). The brain prompt has a VENUE ENQUIRIES paragraph (welcome, use the guests and date they gave, ask the kind of venue with the next detail). A reading that says it anyway has the sentence left out (statesNoVenue unless asksOwnership), in the brain and in the old flow's service answer.
- Test: Venue enquiry (L133)
- Commit: fc14c7d

## L134 A Roka "at your café" enquiry was told we are a planning firm "rather than a café" with no food packages
- Date: 2026-12-07
- Chat: Khushi (Instagram khushi._.thakur01, 10:07 am). "I'm planning a Roka ceremony for around 25 people at your café", asking for the estimated cost, food and beverage packages, minimum spend and arrangements for small celebrations. The agent answered "We're a wedding and event planning firm rather than a café, so we don't have food packages or minimum spends of our own", offered help with planning and styling, and asked the city.
- Went wrong: the same fault as L133, wider. Claude refused and corrected the lead in its own words and the checks let it through (no price, no link, no question). As a brand we never say no to a potential client: we welcome the enquiry, learn what they want (date, city, kind of decor or styling, references, guests), and the team decides afterwards whether to take it on.
- Rule: NEVER_REFUSE is given to Claude wherever it answers a lead (the brain and the old flow's service answer): never say we do not do or have something, never correct what they assume about us, never confirm a wrong assumption, welcome and ask. A cost, package or arrangement the facts do not cover is HANDOVER (the Founders answer on the call and the team is told). Code backstop: a reading that refuses (refuses(), unless they asked about ownership or are closing, L132) is replaced by the hold line for a service question or left out. Claude may fold one related detail into the single question and may ask the kind of decor and references.
- Test: Khushi (L134)
- Commit: 8353f9c

## L135 Leads asking about the haveli or a venue got "we do not own a property" instead of the venue we advertise
- Date: 2026-12-07
- Chat: the recent Instagram chats (Silverstone: "where is your haveli", Amisha: "is the property available on 9, 10 or 11 March", Vidhya: "the venue you had shared", Vanya: venue options before a call) and a WhatsApp lead ("I want your venue for 200 peoples"). Swati's own manual replies answered about the property (outskirts of Jaipur, 3 hours from Gurgaon, more than 8 acres, flexibility on catering, 90 rooms, 30L without food, "one of a hidden undiscovered venue, but we don't stop there") while the agent had told the same leads we own no property.
- Went wrong: the agent's facts said we own and run no venue (L126), so it denied the very venue we run advertisements for. Swati: anyone who mentions a haveli, a venue or Jaipur is meant for that one venue; we do not give its name, we share its details and ask them for their details so the Founders can call.
- Rule: VENUE_ANSWER (lib/facts.mjs) holds the only words the agent uses about the venue: a 250-year-old haveli on the outskirts of Jaipur, 52 rooms and 40 luxury tents, more than 8 acres, two days for up to 250 guests up to ₹30 lakh inclusive of taxes without catering, outside catering allowed, then a request for their details. The brain topic "venue" attaches it (Claude's own words are cleared, like the price topics), once per chat, followed by the next missing detail. Nobody is told that we do or do not own the venue: that question is HANDOVER to the Founders. The "we own no property" fact is removed.
- Test: Venue offer (L135, L136)
- Note: the hardcoded venue words of this entry were replaced by a setting in L136.
- Commit: 8fd51b9

## L136 The venue details were written into the code, but the advertisement changes
- Date: 2026-12-07
- Chat: Swati, after L135: "This is a temporary fix and cannot be a permanent fix because we keep changing the advertisement. This is based on the advertisement that we are running so far. We should be able to remove these details and update them for a different venue or a different place."
- Went wrong: L135 put the haveli's words (VENUE_ANSWER) and its rules in lib/facts.mjs and lib/brain.mjs, so every new advertisement would have needed a code change and a deploy (15 credits), and an old venue would have kept being shared after the ad ended.
- Rule: the offer is a setting (lib/offer.mjs, key config:offer): the exact words to share and a plain-language "who it applies to". The owner sets, shows and replaces it, or switches it off, from WhatsApp ("agent, set the offer to …", "agent, show the offer", "agent, offer off") or from the connector (set_offer, show_offer, clear_offer). Both handlers read it for every message and pass it to the brain: Claude is told only who it applies to and picks the topic "offer"; the code sends the owner's words as they are, once per chat. No offer set: nothing special is shared. Words are checked (20 to 1400 letters, only our links). No venue details may live in lib/.
- Test: Offer setting (L136)
- Commit: 4bbd05f

## L137 Janvi asked for the property details and got the plain welcome
- Date: 2026-12-07
- Chat: Instagram, Janvi Marwah (thedelulugirrrl): she shared our venue reel and wrote "Heyy, Please share the property details"; the agent answered "Hi Janvi! Welcome to Saffron Collective. How can we help you?". Logs (05:38 UTC): ManyChat sent no text, the words were recovered by lookup (40 characters), Claude was given 0 earlier messages, and no brain line followed: the front desk (routeMessage) chose "ask how to help" and the fixed welcome went out before the brain ever read the message. (The offer words were also not live yet.)
- Went wrong: for a first message the front desk decides first, and its "open" answer sent the fixed welcome and stopped, so the brain (which knows the offer and the whole chat) never saw a clear enquiry.
- Rule: when the front desk says "open" and the brain is on for that channel, the welcome is held back: the brain reads the message first and answers; the fixed welcome goes only if the brain does not answer (it fails or hands the chat to the old flow). A bare "Hi" still gets the welcome straight away. Both handlers.
- Test: Janvi (L137)
- Commit: 4550e74

## L138 A missed-call apology got the vendor sign-up link (Shagun)
- Date: 2026-12-07
- Chat: WhatsApp, Shagun Dixit (+91 91404 96066): HOT Instagram lead (Rishikesh wedding, 150 guests, planning and decor, a call chosen). After missing the call she wrote "Hey, i got occupied with some emergency, could not inform you or join the call" (with media) and the agent sent "Thank you for your interest in working with Saffron Collective! Please create your vendor profile here". A person then wrote "No worries, can we connect tomorrow?".
- Went wrong: her WhatsApp chat held only media and no call record, so the front desk (routeMessage) saw a stranger and read it as a vendor. It was never told that this number is already a lead in our sheet, with her Instagram details.
- Rule: the front desk is told when the number is already a lead (the sheet row: date, place, occasion, need, guests, source) and that such a person is a client; and in code a vendor reading never sends the vendor link to a number that is already a lead (a person looks instead), as with a booked call (L131).
- Test: Shagun (L138)
- Commit: db8fd9f

## L139 A vendor asked for our contact number and was told it was passed to the team (Ayan)
- Date: 2026-12-12
- Chat: Instagram, Ayan of Brass Art Studio (a vendor, already sent the vendor link): "Kindly share your contact number". The agent answered "I've passed your request for our contact number to the team, and they'll share it with you here shortly." Swati: "Don't you have information on our number?" Logs: ESCALATE ig (unclear).
- Went wrong: the team's published number (TEAM_CALL_NUMBER, already given to business enquiries) was never in what the front desk or the brain were told, so Claude marked the ask "unclear" and wrote its own hold line.
- Rule: our phone number is a published fact. The front desk has the tool share_our_number and the brain the topic "contact"; both send the fixed words with the number from lib/facts.mjs. A request for our number is never handed to the team.
- Test: Ayan (L139)
- Commit: b09a9c3

## L140 A booked client typed "Okay!" and sent two emoji reactions, and the agent sent three "our team will be in touch" messages (Aastha)
- Date: 2026-12-12
- Chat: WhatsApp +91 99900 03850, Aastha Kaushik, a booked client in the payment stage; our team had just written to her about the advance, the cash pickup and themes. At 11:21 pm she answered "Okay!" to the team's message and reacted with two emoji. The agent sent three differently worded "Thank you, Aastha! Our team will be in touch..." messages in the same minute. Swati: "Another fuck up."
- Went wrong: (1) an emoji reaction arrives from Wati as a message with a two-character caption, so it was handled as a real message; (2) the done-stage reply writer (draftAfter) saw only the one message, not the chat, and answers anything, even a bare "Okay!"; (3) three runs started at once, each wrote its own wording, so nothing counted as a repeat.
- Rule: a reaction is never a message and gets no reply. A bare acknowledgment ("Okay", thanks, an emoji, an answer to something our team just said) in a chat where a person is working gets no reply: Claude is given the recent chat and may answer "quiet". The done-stage acknowledgment is sent at most once a minute and never as a rewording of our last message.
- Test: Aastha (L140)
- Commit: 4e8a0ea

## L141 THE LOCK: reading the chat is not the same as writing the reply with it in hand
- Date: 2026-12-12
- Chat: the lesson behind L140 (Aastha). Swati: "If and every time I have asked that Claude needs to read the chat, understand the chat, and then respond, why are these silly mistakes still happening?"
- Went wrong: THE ONE RULE (L35) proved the chat was read and handed to Claude somewhere in the run. It did not prove that the function writing the outgoing message was the one that got it. In Aastha's chat the team-in-chat check read all twelve messages, which satisfied the gate, and then the done-stage writer wrote the reply with nothing but her one word. Every fix until now closed the one hole that was reported; nothing stopped the next writer added without the chat.
- Rule: every reply writer that answers a lead takes the chat and calls claudeWrote(name, history) on the path where its text goes out. Handed an empty history for a chat that had messages, the writer wrote blind, and the next send in that run is blocked and logged (a brand-new chat with nothing in it is honest, not blind; a later writer that did get the chat clears it). Writers that work without the chat on purpose are named in one list in test/gate.test.mjs with the reason, so adding one is a decision rather than an oversight, and the test fails if a new writer has neither.
- Test: THE LOCK (L141), both parts
- Commit: e67fb7b

## L142 Our own call reminder was read as the lead sending a blank attachment, and it locked the agent out of her chat (Vidushi)
- Date: 2026-12-13
- Chat: WhatsApp +91 98186 60322, Vidushi Thapar. She booked a 3:00 pm call through Instagram that morning; our call reminder went out at 1:45 pm; at 1:54 pm she replied, quoting it, "Can we do it 3:30 today?". The agent answered "Thank you for sharing these, Vidushi. I understand you'd like to do it at 3:30 today. A member of our team will personally get back to you shortly." A person answered at 2:00 pm. 3:30 was free. Swati: "If the time was free it should have been rescheduled automatically."
- Went wrong: Wati gives our own templates back with no words and no sender. So (1) in the chat the agent reads, our reminder appeared as THEM "[media]" — the lead sending a blank attachment — and what we had actually said to her was nowhere, which is where "Thank you for sharing these" came from and why "it" had no meaning; and (2) the webhook for our own template filed it as "a person from the team spoke", which stands the agent down in that chat, so the path that finds a lead's call by number and moves it (L129) was never reached. This hit every lead the moment a reminder went out to them. Separately, the reschedule flow only ever offered a list of times: the four hours' notice we ask for a new booking was applied to a call already in the diary, so 3:30 pm the same day could never be offered.
- Rule: every message the agent sends, template or not, is recorded as ours with what it said (lib/contacts.mjs noteAgentSend). The chat handed to Claude shows it as ours in our words, never as the lead; an outgoing message with no words moments after our own template is ours, not a person's. A call already booked may be moved to any free time the lead names — the notice we ask for a new booking does not apply to one already prepared for — and the agent moves it and says it is done rather than offering a list.
- Test: Vidushi (L142), both parts
- Commit: a2ad10d

## L143 The morning after, the agent chased its own three messages — in a client's chat the team was working in (Aastha)
- Date: 2026-12-13
- Chat: WhatsApp +91 99900 03850, Aastha Kaushik, a booked client in the payment stage. At 11:21 pm she replied "Okay!" to Sanjay's message about the transfer and the cash pickup, and the agent sent her three near-identical "is there anything about your event you would like to share" messages (L140). Swati deleted those three from her phone. At 10:01 am the next morning the follow-up job sent a fourth: "Whenever you feel ready, we would love to hear anything about your event that you'd like us to note down for our Founders." At 11:42 am the agent answered her photo before anyone on the team had seen it. Swati: "Figure out what went wrong in the chat."
- Went wrong: deleting a message on a phone does not remove it from Wati's history, so the chat the agent reads still ended with three questions of ours and no answer. The follow-up job read that chat, gave it to Claude, and Claude reasonably followed up on an unanswered question. The question was its own. Three rules were missing: (1) our message sent moments after theirs is an ANSWER to them, not a question they ignored — the job only compared timestamps, and ours was later by fourteen seconds; (2) a chat a person from the team is in is theirs, which the code said only on the fallback branch for when Claude is unavailable, never on the path that actually runs; (3) someone already booked with us is a client, not a quiet lead, and nothing about their event is ours to ask for.
- Rule: before any follow-up is written, the job asks three questions — is a person in this chat, is this someone we have already booked, and did our own last message answer theirs? Any yes and nothing is sent. The quiet follow-up asks the third as well.
- Test: Aastha (L143)
- Commit: baffe31

## L144 It asked her which package she wanted, one message after printing "Looking for: Planning and Decoration" (Apurva)
- Date: 2026-12-14
- Chat: Instagram @apurvakeshri and WhatsApp +91 95994 41375, Apurva Keshri, 2:15-2:30 am. She asked charges for a two-day wedding, gave her date, number, guest count and what she was looking for. The agent sent her the summary of her event, which ends "Looking for: Planning and Decoration", and then answered her "Wat will chrge for 2 days" with "Happy to share the right details. Are you looking for a package for the entire wedding, a décor package, or a planning package?" Swati: "Why did the last message went out?"
- Went wrong: the handlers sent the bare PACKAGE_CLARIFY text at five places. lib/facts.mjs already had packageReply(q), written for exactly this (L74, L80): it answers from the requirement on file and falls back to the question only when nothing is there. None of the five called it. Two more faults in the same chat: three identical WhatsApp call confirmations went out in one minute, from parallel runs that each read the record before any of them wrote waConfirmSent; and the WhatsApp side was never told who she was, so after booking on Instagram her WhatsApp chat began as a stranger's, asked her guest count again ("Sorry, I did not understand that. Roughly how many guests are you expecting?") and offered her a second call for one she had already booked.
- Rule: the package question is only ever asked through packageReply, which answers what they have already told us. A call confirmation is claimed before it is sent, once per lead. When a lead moves to WhatsApp — by booking on Instagram or by our first message — what they told us on Instagram goes with them, and their existing WhatsApp record is never written over.
- Test: Apurva (L144), both parts
- Commit: 72eddbd

## L145 The owner's tools could not see, read or pause the Instagram chat that was live (Shreeya)
- Date: 2026-12-14
- Chat: Instagram @drshreeya.pedia (sid 541333199), 4:05 pm. Swati asked for the agent to be paused in that chat. pause_agent, read_chat and list_chats all answered that there was no such lead, while the agent was replying to her in the same minute. Apurva's chat the day before could not be found either.
- Went wrong: the lookup lists Instagram leads with listIgContacts(600), and the store returns keys in id order, not by when anyone last wrote. Past six hundred Instagram leads, whether a lead can be found depends on where their id sorts alphabetically. The newest leads — the ones a chat screenshot is always about — are the most likely to be missing, and the tools say "I could not find" rather than "the list is capped", so it reads as though the lead does not exist.
- Rule: a lookup for something that is only digits fetches that Instagram record directly and answers from it, before any listing. The capped list stays as the fallback for names and handles.
- Test: Shreeya (L145)
- Commit: 8332ac7

## L146 "There is no need to decide right now" — and then the same question again, in the same message (Shefali)
- Date: 2026-12-16
- Chat: Instagram @shefali.rani. She gave us the occasion, Nov-Dec 2027, Rishikesh, 250-300 guests and her number. Asked "Would you like help with full planning, decoration only, or both?", she said she was new to this and asked the difference; we explained and asked again. She said "I am not sure of it right now". The agent answered "That is perfectly fine, Shefali, there is no need to decide right now. Our Founders can talk you through the options on a short, no-obligation call" — and put the same question underneath it, a third time.
- Went wrong: the flow has a rule for not knowing, and it was wired only to the date. For every other question an "I do not know" left the field empty, so the next turn asked it again; the one thing she had just said she could not do was the only way past it. And the guard from L80 that keeps a second question out of a message was keyed to one exact sentence, "Would you like more details?", so a message that offered the call instead had the question stapled on underneath.
- Rule: not knowing is an answer to any question. It is kept as theirs ("To decide on the call"), the question is never put again, and the flow moves on — here, straight to the call. The guard keys on what the message is doing: a question is never added under our own words offering the call or telling them they need not decide now.
- Test: Shefali (L146)
- Commit: c1f3008

## L147 She said she could not take a call, and was asked for one three more times, then sent time slots (Aadya)
- Date: 2026-12-16
- Chat: WhatsApp +91 96500 82667, Aadya Nath, a two-day wedding at Tijara for about 250 guests. The welcome went out three times. She wrote "I'm travelling won't be able to get on a call but I wanted to get a general idea of your fees and what all you cover"; the fees went out, then the call question again, then again under an answer to "Can I send a detailed message or email in the meanwhile?", then her "Great thank you" was taken as choosing Google Meet and three time slots were sent, while Swati and Sanjay were answering her by hand. The agent had no email address to give. Swati: "How do we put the flow later and Claude's understanding and approval first?"
- Went wrong: Claude read every message correctly. The flow decided what happened next, and the flow only listens through patterns: "won't be able to get on a call" matched none, so the call step stayed open. About forty places in the WhatsApp handler can send without Claude having chosen the message, and Claude's own step was told to stand aside for anything about a call. Every earlier fix widened one pattern.
- Rule: Claude decides first (lib/decide.mjs). It is given the whole chat, says what it read, and picks one or two actions from the menu of approved messages; the code carries out only that, with the fixed words and facts, and refuses a choice that contradicts the reading (a call offered to someone who declined one, times sent without a choice of Meet or phone, a detail asked that was given or left undecided, anything at all while a person from the team is answering). This entry adds the decision step and the owner's replay check (preview_decisions), which sends nothing; the handlers are moved onto it step by step after Swati has seen the replays. The agent now holds our email (TEAM_EMAIL).
- Test: Aadya (L147)
- Commit: a253b47
- Addendum (same day): the first replay came back empty for every turn. The prompt builder threw on the facts list (it is one string, not a list), the error was swallowed as "could not be reached", and the test had only ever run a stand-in for the real call. The real call is now tested through a faked reply; the cap is also raised from the small readers' 1,400. The cap is 4,000 and a decision that does not come back names its reason (http status, cut off at the cap, not JSON, too slow), in the log and in the replay.
- Second addendum (same day): the first full replay read every lead correctly and still failed in eight places, all in the menu and the checks: no action to share the offer, to book a picked time or to move a call; an explanation thrown out whole because one paragraph asked a question; details asked out of order; the fee list sent three times; a reaction "[2]" read as a choice; a booked client taken for a new enquiry when older messages were out of view; and messages cut at 300 characters before Claude saw them. Each has a test in "what the first replay got wrong".
- Third addendum (same day): the second replay left four faults. First replies had no welcome and no next question; the fixed fee answer was chosen by a stray word in the lead's message ("coordination") instead of by what she wants; the replay gave Claude nothing of what our records say, so a client and a lead with a booked call looked new; and a new question in a chat the team is handling got silence with nobody told. The welcome is added to a first reply, fixed answers go by the saved requirement, standing from the records is passed in (including a call booked on the other channel), and leave_to_team sends nothing and alerts the team.
- Live, step one (same day, after Swati had seen three rounds of replays): the call step on WhatsApp and Instagram now asks callStepGate first. While the call question or a list of times is open, a message is answered only by what Claude chose: silence, the team told, an answer in fixed words with the call step closed when the call was declined, or "proceed" for a real choice or pick, which the booking code then carries out. The call question is asked once. DECIDE_FIRST=off restores the old behaviour; if Claude cannot be reached the old flow runs and the log says why. Every decision is logged as "decide: …".
- Every stage (same day, at Swati's word: "Build these as well. We will push together"): the gate is now leadGate and both handlers ask it in two places, before the brain and the flow for the open stages (asking, confirm, call, slots) and at the top of a finished chat (done: booked, declined). Quiet, team and answer-only are Claude's alone; on "proceed" the stage's own code runs and is given what Claude read (a detail left undecided is saved as theirs and never asked). The very first message of a new lead still goes through the front desk, which is already Claude choosing a tool. Separately, one copy of a message: agentSend and send claim the words for that person and minute in the store (claimOnce, onlyIfNew) before sending, so parallel runs cannot send the same welcome three times.


## L148 "Can you text me on WhatsApp instead" got the whole package list, and his next question got silence (Achal)
- Date: 2026-12-18 (the chat ran on 17 Dec, 9:46 to 9:55 pm)
- Chat: Instagram, Achal Sharma, a two-day wedding in Gurgaon in March for 200-250 guests, everything except the venue. His first message asked for our packages, portfolio and services. He gave his number and city, confirmed the summary and was invited to a call. He wrote "Can you tect me on WhatsApp instead". The agent sent the full list of what each planning option includes, with fees, and then "Noted that you would prefer WhatsApp, Achal. Our team will see your request and get back to you." He wrote "Venue we have" and "Can you tell me the budget without the venue price". Nothing was sent.
- Went wrong: four things, the first one the cause of what he saw. (1) The chat was handed to Claude in the wrong order. Instagram returns only the newest dozen messages; our own record held the two oldest (his first enquiry and our welcome), and the merge added whatever Instagram had not returned at the END, as if newest. Claude's reading in the log: "Achal repeats that they want a wedding planner ... They ask for packages, portfolio and the services we offer". It answered the message it was shown. (2) Claude had chosen "what we cover" on four earlier turns, and each time the gate handed the turn to the details flow and dropped the answer, so the question from his first message was still open at the worst moment. (3) The menu had no action for "message me on WhatsApp", although the follow-up job can start that chat from a note on the lead's row. (4) "Carrying on in the chat" went through the hand-over that marks the chat as with the team, and a chat marked that way is never read again: his direct question was not even given to Claude.
- Rule: a message of ours that Instagram did not return keeps its place in the chat (older ones in front). "Message me on WhatsApp" is a yes in fixed words on the number we hold (asked for when we hold none), the row gets the note that starts the WhatsApp chat, and nothing else is sent with it. A fixed answer Claude chose while details are collected or confirmed goes out with the next question, once. Telling the team after "carrying on in the chat" or a move to WhatsApp does not close the chat; only a real hand-over does.
- Test: Achal (L148)
- Commit: c4d3ad5

## L149 "Hey Swati", his studio's name, "Please call me once you free" — and three times, what kind of event are you planning (Abhishek)
- Date: 2026-12-19
- Chat: WhatsApp +91 98149 40095, Abhishek Rajput of Hostculture Studio. He wrote "Hey Swati, good evening." and got the welcome with the occasion question. He wrote "Abhishek Rajput this side, from Hostculture Studio." and was asked "What kind of event are you looking at with us". He wrote "Please call me once you free." and was asked "Could you tell us what the occasion is?".
- Went wrong: (1) Nobody asked who he is. He greeted Swati by name and introduced his own studio: a vendor or someone she knows, not a couple. Claude read each line correctly ("introduced himself ... did not say what he wants") and still chose to ask the next detail, because nothing in its instructions said that such a person is not a lead. (2) On "Please call me" Claude chose call times, and in the details stage "proceed" fell into the question flow, which asked the occasion a third time: a choice the stage cannot carry out was swapped for a different question (the same hole as the dropped answer in L148). (3) The chat as our tools list it shows the welcome three times. One was sent (one run, one send). Wati returns its own blank event lines beside a message, and the repair from L142 turned each blank line near a send into a copy of that send; Claude was shown those lines too ("sent a media file and a '[1]' message").
- Rule: who is writing is worked out first. Someone who writes to one of us by name, introduces their own business or asks a person to call them back is handed to the team with one line saying who will come back to them; they are never asked event details or sent call slots. A question they did not answer is not put again in other words. When Claude chooses call times while details are open, the times go out (or a person calls); the next detail is never asked instead. Only a template explains a blank line in the chat, and only one.
- Test: Abhishek (L149)
- Commit: 0ea8b6a

## L150 A wedding in Rishikesh, "planning package, property etc", and the agent sent the Jaipur haveli and asked for details he had already given (Nihar)
- Date: 2026-12-19
- Chat: Instagram @niharc, Nihar Chawalla. "Hi we are looking to plan our wedding in Rishikesh. Tentatively first week of Dec. Could you share some details". After the welcome: "First I would like to explore the planning package, property etc". The agent sent what each planning option includes, then the venue offer (a 250-year-old haveli, up to ₹30 lakh for two days), which ends "Please share as many details as you can (the occasion, date, number of guests ...)". No next question was asked.
- Went wrong: (1) Claude chose share_offer because "property" is in who the offer applies to. The offer is one venue in Jaipur; he is marrying in Rishikesh and meant a property there. Nothing in the code knew the offer has a place. (2) The offer's own closing line asks for the occasion and date, which he wrote in his first message. (3) A fixed answer alone in the details stage left the chat with no next step: guests were never asked. (4) His date was saved as "First week of Dec 2026": a December date written on 19 December was given this year, which has already passed.
- Rule: the offer goes only to a lead who has not named another place; one planning elsewhere who asks about venues is told that finding and shortlisting the property there is part of Full Wedding Planning. The offer's "please share" line is left out when we hold details already. While details are collected, a fixed answer goes with the next missing question. A day or part of this month that is already past is next year.
- Test: Nihar (L150)
- Commit: c1df8f5

## L151 A lead who wrote an hour ago was missing from the owner's list of Instagram chats (Nihar)
- Date: 2026-12-19
- Chat: Instagram @niharc (Nihar Chawalla), first wrote at 8:07 pm. list_chats did not show him and read_chat could not find "niharc" or "@niharc"; he was found only through the logs, by his subscriber id.
- Went wrong: the list of Instagram leads read the first 600 saved records in the order of their ids, not by when they last wrote. Every lead whose id sorts after the first 600 was invisible to the list, the name search and every owner tool that uses them. L145 only fixed a lookup by the numeric id.
- Rule: every message in or out puts the lead at the top of a small index of recent Instagram chats, and the list reads that index first. The records the cap used to hide are read once, within a time budget, and those active in the last 30 days go into the index.
- Test: Nihar (L151)
- Commit: 8b9c214

## L152 "What services do you offer?" was never answered: once by the old flow, then dropped after Claude chose to answer it (Priyanka)
- Date: 2026-12-22
- Chat: Instagram, Priyanka Bajpai, replying to an ad. "Hi" got our greeting ("How can we help you?"). "What services do you offer?" got "Thank you for reaching out, we're so glad you thought of us. We'd be delighted to share how we can help with your event." and the occasion question. "Wedding" got "A wedding, how lovely!" and the request for her number. Her question was never answered.
- Went wrong: (1) A lead's message counted as a "first message" until her details had started, and first messages went to the old flow, not to Claude's decision (the gap left open in L147): the old flow wrote a warm line and asked the next detail. (2) On "Wedding", Claude read it right ("Earlier she asked what services we offer, and we never answered that") and chose answer + ask_next. While details are collected only FIXED answers were passed on (L148); Claude's own words were dropped, so only the number was asked.
- Rule: every message from a lead reaches Claude's decision, the first one included, once the front desk has ruled out vendors, businesses and a plain greeting. While details are collected, Claude's own answer (checked: no question, no figure, no refusal) goes out with the next question, like a fixed one. A reply to someone who has heard nothing from us starts with the welcome.
- Test: Priyanka (L152)
- Commit: 9975db6

## L153 Marrying "near Mumbai, like Karjat", and the reply never said we plan weddings there (Hinal)
- Date: 2026-12-22
- Chat: Instagram, Hinal Jain, from an ad. "Hey there, I wanna know how can you help us? I am from Mumbai and I am planning to get married in nov 2027 near mumbai like karjat. Can you let me know your quotation". The reply gave our fees, the pricing link and asked for her number.
- Went wrong: nothing was false, but a Gurgaon firm answering a Mumbai bride said nothing about her city, so the first thing she would wonder (do you even work there?) was left open. "How can you help us" got only prices.
- Rule: a lead who names a place outside Delhi NCR is told once, in words Swati approved: "We plan weddings across India, so a wedding in <place> works well for us." It goes with the first answer (after the welcome) and is never repeated in the chat.
- Test: Hinal (L153)
- Commit: 41d3e69

## L154 He answered "All", and the agent asked the same question again (Arpit)
- Date: 2026-12-22
- Chat: Instagram @arpit_jain_2000, Arpit Jain, a wedding in Delhi in Nov 2027. Asked "Are you looking for full wedding planning, decor and styling only, or both?", he wrote "All". The agent replied "Wonderful, we can take care of the full planning and the decor and styling together. Would you like help with full planning, decoration only, or both?"
- Went wrong: Claude's decision read it right ("Arpit answered the requirement question with 'All', meaning full planning and decor. We now have every detail") and chose the summary. The details flow runs after it and keeps its own record of the answers; it did not know that "All" answers that question, left the field empty and asked it again. Claude's reading never reached the flow's record. The brain then wrote the warm line in front of the old question.
- Rule: what Claude's decision read as already answered (occasion, date, place, guests, what they want; never the number) fills any detail the flow has left empty, before the flow picks the next question. "All", "all of it" and "the whole thing" mean planning and décor.
- Test: Arpit (L154)
- Commit: ceab381

## L155 After L151 went live, a lead who wrote that afternoon vanished from the list and from the search by name (Priyanka)
- Date: 2026-12-22
- Chat: Instagram, Priyanka Bajpai (194387485). Found by name at 4:47 pm; after the deploy at about 5 pm, read_chat "Priyanka Bajpai" answered "I could not find" and she was not in list_chats.
- Went wrong: L151 puts the recent-chats index first and still reads 600 records in all. As the index grew, records that used to be inside the first 600 were pushed past the cap. The one-off fill had only looked at records that were past the cap on its first run, and it was marked done; a lead who wrote before the index existed and sat near the end of the first 600 was in neither list.
- Rule: every active chat (a message in or out in the last 30 days) the list reads goes into the index straight away, and the pass over the records past the cap runs again (idx:seeded2), continuing where it stopped, until every one has been looked at.
- Test: Priyanka (L155)
- Commit: 1942bda

## L156 "Your availability for May 18th and 19th 2027" was never answered, and a guest count nearly got "That number looks incomplete" (Ramjee)
- Date: 2026-12-25 (the chat ran at 12:23 am)
- Chat: Instagram, M G Ramjee. "Hi / Would like to know your availability for May 18th and 19th 2027 for wedding at Bulandshahr" got the welcome, the across-India line and "Roughly how many guests are you expecting?". "100-120" got "Thank you, noted ... A member of our team will personally get back to you shortly regarding your dates." and the chat was handed to the team; nobody replied for 11 hours.
- Went wrong: (1) Claude read the question ("They want to know our availability for a wedding in Bulandshahr on 18 and 19 May 2027") but had no answer it could give, so it only asked the next detail. (2) Since L154, Claude's reading fills the flow's empty details before the flow runs, so guests was already "100-120". The flow's rule that digits answering the question we asked are not a phone number only worked while that answer was still empty; "100-120" was taken for a broken number and the flow wrote "That number looks incomplete". The guard stopped it (number-ask-misplaced) and handed the chat over with a holding line. A regression from L154.
- Rule: digits equal to a detail we already hold (or to the answer to the question we asked) are never a broken phone number. A question about our dates gets fixed words: "Thank you for sharing your dates. Our team will check <dates> and confirm our availability." The team is told and the chat stays open; never a yes or a no from the agent.
- Test: Ramjee (L156)
- Commit: 923a5aa

## L157 Greeted as "उप", told twice that we plan weddings across India, and "full wedding planning" summarised as planning and décor (Upasana)
- Date: 2026-12-25
- Chat: Instagram @upsn_, उपासना. "do you also do weddings in Mumbai?" got "Hello उप," then "We plan weddings across India, so a wedding in Mumbai works well for us." and "We plan weddings across India, so Mumbai is something we would love to hear more about." Later "Full wedding planning services." appeared in her summary as "Looking for: Planning and Decoration".
- Went wrong: (1) Every filter that keeps "only letters" ([^\p{L}]) also dropped the Hindi vowel signs, which Unicode counts as marks, not letters: उपासना became उपसन in her greeting and "उप सन" as her saved name. (2) The fixed across-India line (L153) was added in front of Claude's own answer, which said the same thing. (3) normalizeRequirement read the word "full" as planning and décor.
- Rule: a letter filter always keeps marks as well ([^\p{L}\p{M}]), so names in Hindi and other Indian scripts stay whole. When the fixed across-India line goes out, any paragraph of Claude's that also says "across India" is left out. "Full planning" is planning; only "full service", "everything", "all" and planning-plus-décor mean both.
- Test: Upasana (L157)
- Commit: c4650a6

## L158 "Stop these messages": the 9:30 am counts message to the team (Swati)
- Date: 2026-12-25
- Chat: the team's WhatsApp, from the Saffron Collective business number, every morning at 9:31: "Good morning team! Instagram leads needing a follow-up today: 4009 / Urgent: 1331 / Please open the leads sheet ...".
- Went wrong: the morning digest counts every row on the IG Nudges and Needs Team tabs whose Done column is empty; old rows are never marked done, so the numbers only grow and say nothing. The urgent instant alert also fell back to the same message when the detailed team_alert_v1 template is not set.
- Rule: the morning digest is off; it runs only with MORNING_DIGEST=on in Netlify. An urgent alert is sent only with the detailed alert template (who, why, what they wrote), never as the counts message.
- Test: L158: the morning counts message is off
- Commit: e6bd57a

## L159 The price and services answers are one image in our branding, not a long text (Swati)
- Date: 2026-12-25
- Chat: WhatsApp +91 80767 95886 (and every lead who asks about fees or services): the full "Here is what each of our planning options includes" text, three tiers with their points, Décor, Hospitality, the link and the call line, in two long messages. Swati: long messages displease leads; send an infographic with the link instead, on Instagram and WhatsApp, and remove the link preview.
- Went wrong: nothing was false, but the answer was a wall of text, and Instagram added a large preview card under every link.
- Rule: at the end of each handler's send, the fixed price or services block is replaced by the planning options image (public/media/saffron-planning-options.png, built from design/planning-options-image.py with the same facts as lib/facts.mjs) and one line with the link. What came before the block (the welcome) goes first, then the image, then the line and the next question. If the image cannot be sent, the full text goes. Our own links are sent without "https://", so no preview card. Switches: PRICE_IMAGE=off, LINK_PREVIEW=on. When a price or a point in lib/facts.mjs changes, the image is rebuilt from the design file.
- Test: L159: the price and services block goes as the planning options image
- Commit: ae9421d

## L160 Her name opened almost every reply (Himakshi)
- Date: 2026-12-25
- Chat: WhatsApp +91 80767 95886, Himakshi. In twelve minutes: "Of course, Himakshi, there is no rush at all", "Thank you for letting us know, Himakshi", "Thank you Himakshi, that is very helpful", "Thank you Himakshi, that is good to know".
- Went wrong: every reply Claude wrote started with her name, and nothing kept count. Swati: slightly too much. A person uses a name in the first hello and then now and then; in every line it reads like a bot.
- Rule: once a lead's name has gone out, it is left out of our messages for 12 hours (lib/nameonce.mjs, at the end of both handlers' send). The sentence stays, without the name ("Thank you, that is very helpful").
- Test: Himakshi (L160)
- Commit: 510ea25

## L161 Wati's own lines counted as the lead writing (100-chat review)
- Date: 2026-12-25
- Chat: many WhatsApp chats in the review, ending in lines "[1]", "[2]", "[4]" or "[media]" with no words.
- Went wrong: Wati sends some of its own events as messages with a number (or nothing) for their kind. We read them as the lead's messages, so the chat list showed leads as waiting for us when they were not, and the lines went to Claude as if the lead had sent something.
- Rule: a customer line that is only "[digits]" or "[media]" is dropped after our own templates are matched (systemLine in lib/wati.mjs); a no-words event with a number for its kind is ignored by the WhatsApp handler, never counted as a photo. Real files ("[image]", "[audio]", "[document]") stay.
- Test: Wati placeholder lines (L161)
- Commit: 71fef40

## L162 Names taken from business names and other scripts (Next Gadget, عنكيط)
- Date: 2026-12-25
- Chat: Instagram, "Next Gadget" was greeted "Hello Next"; Ankit (shown as "عنكيط") was greeted in Arabic script; "roohhiitt" was greeted "Roohhiitt".
- Went wrong: the greeting took the first word of the profile name whatever it was: a shop's name, a name in a script the lead may not read, or a stylised handle.
- Rule: we greet only by a person's name in Latin or an Indian script; business words and doubled-letter handles get "Hello". On Instagram, a person's name written in another script is replaced by the name at the start of the handle ("ankit_gupta7700" gives Ankit). The saved name is not changed.
- Test: Names from handles (L162)
- Commit: 71fef40

## L163 The venue line carried the whole saved note (Anjali)
- Date: 2026-12-25
- Chat: Anjali, saved location "Goa or Jim Corbett, now also asking about Pune".
- Went wrong: the venue-help line put the saved field in as it was: "the right property in Goa or Jim Corbett, now also asking about Pune, and negotiating with it".
- Rule: the venue line uses the place as a lead would say it, the words before a comma or a note (plainPlace in lib/decide.mjs).
- Test: Anjali (L163)
- Commit: 71fef40

## L164 Instagram leads who went quiet never heard from us again (100-chat review)
- Date: 2026-12-25
- Chat: the 100-chat review: about ten Instagram leads stopped at the first question after the ad button, three at the number question and four before booking.
- Went wrong: the WhatsApp nudge never sees Instagram leads, and Instagram had none of its own. Instagram only lets us write within 24 hours of the lead's last message, so the chance passed in silence.
- Rule: one gentle nudge per Instagram lead (netlify/functions/ig-nudge.mjs, rules in lib/ignudge.mjs): about 3 hours after our open question, while their last message is under 23 hours old, 10:00-20:00 IST, only in the agent's own chats (no team message, no handover, no booked call), only for leads who wrote after it was switched on. The real chat is read first; Claude writes it from the chat or decides there is nothing to chase. Off with IG_NUDGE=off.
- Test: Instagram nudge (L164)
- Commit: 2ea3255

## L165 Hot leads sorted by budget, only once the call is booked (Swati)
- Date: 2026-12-25
- Chat: Swati's request: qualify the leads whose call is locked by their budget, to separate the hot ones.
- Went wrong: the sheet's Priority said HOT for every booked call, and for leads who had only shared details, so it could not show who to call first. No one asked the budget, on purpose, because asking early puts people off.
- Rule: when the call is booked, the confirmation asks once for the total budget for the whole wedding, everything included (venue, catering, decoration, vendors). Their answer sets Priority from the budget alone: HOT at ₹70 lakh and above, WARM at ₹40-70 lakh, COLD under ₹40 lakh, BOOKED until they say. Before a booking a lead is at most WARM. The lead is only thanked; a value the team types in Priority is never overwritten. Off with BUDGET_ASK=off.
- Test: Budget for booked calls (L165)
- Commit: 0cbe558

## L166 "paid" and "pay at a discounted rate" handed a lead to the team before Claude read her (Live Life)
- Date: 2026-12-25
- Chat: Instagram, Live Life: "28th Feb 2028, 130 people, 4 nights accommodation for 10 family members paid, the rest guest will pay at a discounted rate, send me the package and the rate for the accommodation and the inclusion, Indian wedding". She got "Thank you... is clear. Our team will personally get back to you shortly", nothing saved, no next question. She was also greeted "Hello Live".
- Went wrong: the money word check ("pay", "paid", "discount") ran before Claude's decision and handed the chat over on single words, breaking L147 (Claude decides first) and "no single word decides". Replayed with Claude first, it answers the inclusions (the planning options image), says hospitality is quoted separately and asks the city. "Live" was taken from a profile name that is a phrase.
- Rule: in every stage Claude decides (new, asking, confirm, call, slots, done) money words go to Claude first; Claude hands real payment, discount or contract questions to the team itself (moneyWordsFirst in lib/decide.mjs). Phrase words (live, life, love, happy...) are not greeted as names.
- Test: Live Life (L166)
- Commit: a1cbedd

## L167 Instagram showed a big preview card even without https:// (Live Life)
- Date: 2026-12-25
- Chat: Instagram, Live Life: "please see saffroncollective.in/pricing" came with the full website card above the text.
- Went wrong: dropping "https://" (L159) stops the card on WhatsApp only. Instagram turns any web address into a card and has no setting to stop it.
- Rule: on Instagram our own links are left out and the page is named instead ("on our website, under Pricing (link in our bio)"), unless the lead asked for a link (igNoLinks in lib/priceimage.mjs; also in the Instagram nudge). WhatsApp keeps the link without https://. IG_LINKS=on brings links back.
- Test: Live Life link card (L167)
- Commit: aa6ba6f

## L168 The budget question was buried in the booking message; the invite had no budget or colour (Swati, Ritabrata)
- Date: 2026-12-25
- Chat: Instagram, Ritabrata Ghosh: the budget question sat in the middle of the booking confirmation, between the calendar-invite line and the sign-off, and the intro video came after it. He answered "Within 30 lakhs..." by replying to the booking message. The calendar event had no budget, and every call looked the same.
- Went wrong: one long message carried the call details and a separate question; the question belongs at the end, on its own.
- Rule: the booking confirmation has no budget question; after the intro line and video, the question goes alone as the last message, once (askBudgetAfter in lib/budget.mjs). When the budget comes, the call's calendar event gets "Budget (all-inclusive): ₹30L, COLD" above the details and is coloured by heat: HOT red (Tomato), WARM orange (Tangerine), COLD grey (Graphite) (setEventBudget in lib/calendar.mjs).
- Test: Budget after the video (L168)
- Commit: e4ee0fc

## L169 The budget was about to go into the invite the lead sees (Swati)
- Date: 2026-12-25
- Chat: Swati on L168: "will they not see these details in the invite?"
- Went wrong: L168 wrote "Budget (all-inclusive): ₹30L, COLD" into the calendar event's text. A lead who shares an email gets that same event as their invite, so they would have read their own budget and "COLD". It was never deployed.
- Rule: nothing about the budget or the heat goes into the event's text; only the event's colour changes (HOT red, WARM orange, COLD grey), which shows in our calendar alone. The figure stays in the sheet (Priority and Notes).
- Test: Budget stays out of the invite (L169)
- Commit: b5828c9

## L170 "Please call me on Monday at noon" got a city question, then three times, then the team (Naman)
- Date: 2026-12-26
- Chat: Instagram, Naman Gupta: "9953010125" and "Please call me on Monday at noon" in one go. We answered "That is a good question, and our Founders will answer it properly on the call. Which city…?". After "Kanpur and Lucknow" we offered three general times (Monday 12:00 pm only as option 3). "What time works for you? Any other slot for Monday??" was handed to the team.
- Went wrong: Claude read each turn right (he wants a call on Monday at noon) but the code lost it: (1) his number was in the same message, so it did not count as held and the flow asked the next detail; (2) the time he asked for was never passed on, and "noon" was not read as 12:00; (3) in the call-times step any "?" handed the chat over.
- Rule: a number in the message counts at once; the day and time Claude read ("when") goes to the call code: the time asked for is offered first ("Good news, Mon 28 Dec 12:00 pm is available. Reply 1 to book it…") or booked when they answer in the call step; "noon"/"midday" is 12:00; a question about times in the call step gets times, never the team on its "?" alone.
- Test: Naman (L170)
- Commit: 4743507

## L171 A past client got "A gentle reminder... pick up where we left off", twice (Gautam Sondhi)
- Date: 2026-12-28
- Chat: WhatsApp, Gautam Sondhi (+61), a past client whose project is done. Quiet follow-up 1 went on Saturday (Swati deleted it) and quiet follow-up 2 today.
- Went wrong: the quiet follow-up chases any chat where the team has spoken and the other side wrote last more than 2 days ago. Wati holds only a sliver of his chat (the rest lives on the phone's Business App): a welcome, two of his pictures and our UPI payment QR. Claude's check saw "[image]" for the QR and was told only "the lead has been quiet", so it said send.
- Rule: the quiet follow-up is only for a new enquiry that went quiet recently. Never chased: their last message older than 10 days, our last message a file or picture (QR, invoice, proposal), or money, a booking or finished work anywhere in the chat; such a person is marked and never checked again. Claude is told plainly to send only to a clear new lead and not when the chat is unclear (lib/quietrules.mjs). Each send is now logged by number.
- Test: Gautam (L171)
- Commit: c688f8c

## L172 Two nudges in a row, then "a good time to connect" was handed to the team (Dimppy)
- Date: 2026-12-28
- Chat: Instagram, Dimppy Salve: after our date question she got two check-ins back to back ("Congratulations again…" and "Just a gentle note…"). Then "Can you help me with a good time to connect" got "A member of our team will personally get back to you shortly".
- Went wrong: (1) the new Instagram nudge (L164) and the older sheet job (lead-followup, Instagram check-in after 12 hours) each sent one; neither knew of the other. In the review I had said Instagram had no nudge, and missed the older job. (2) Claude read her right and chose to offer the call, but while details were being collected that choice reached the details flow, which handed her question to the team.
- Rule: one Instagram nudge per lead, whichever job sends it (both mark and check igNudges). When Claude chooses to offer the call while details are being collected, the call invite goes out now ("Google Meet or a phone call?") and the call step takes it from there, on both channels.
- Test: Dimppy (L172)
- Commit: 59aa162

## L173 Asked to talk: offer times and book, then get the number (Swati, on Dimppy)
- Date: 2026-12-28
- Chat: Instagram, Dimppy Salve: "Can you help me with a good time to connect". Swati: she should have been offered suitable times and booked; on WhatsApp the number is already there; on Instagram the number is asked for after booking, so the Founders can reach her if the call does not happen.
- Went wrong: L172's first version sent the call invite ("Google Meet or a phone call?"), one more question before any times. And on Instagram a chosen time was not booked until the lead gave an email or number.
- Rule: a lead who asks to talk gets open times at once (Instagram: a Google Meet call; WhatsApp: a call on their number) and the time they pick is booked. On Instagram a Meet call is booked with no number; the confirmation then asks once for the mobile number (not the email as well). A phone call still needs the number first.
- Test: Swati on Dimppy (L173)
- Commit: 214cf96

## L174 "Wishing you a wonderful 2026" on 28 December 2026 (Georgia Weddings, Tbilisi)
- Date: 2026-12-28
- Chat: Instagram, Georgia Weddings | Tbilisi (Kyohei Mikami), a planner partner: "Thank you for welcoming us in 2026… Happy holidays!" We replied "Wishing you a wonderful 2026 🌼", three days before 2027.
- Went wrong: Claude was never told today's date in any call. Its sense of "now" was a guess, so the year it wished for was wrong; the same gap touches "next month", "this weekend" and how far away a wedding is.
- Rule: every call to Claude starts with today's date and time in India, and in December names the coming year (lib/today.mjs, installed for every Claude call).
- Test: Georgia Weddings (L174)
- Commit: 4cdb835

## L175 An email instead of a number ended the chat; "info@our website"; advice handed over instead of a call (Ayush)
- Date: 2026-12-29
- Chat: Instagram, @ayush16pandey: asked for his number, he wrote "Pls share it on my mail id ayush.ayolls@gmail.com". We replied "our team will write to you there… by email at info@our website (link in our bio)" and stopped asking anything. Then "I wish to get expert recommendation on comparison between destination and wedding at my own place… approx budget… with image based examples" was handed to the team with a promise to email him. The team then sent him the booking link by hand.
- Went wrong: (1) Claude read the email as "no call, continue in chat" and closed the details flow; (2) L167's link rule rewrote our own email address info@saffroncollective.in; (3) advice that only the Founders can give on a call went to the team with an email promise.
- Rule: an email given instead of a number is a way to reach them (saved, the invite goes there), and the chat carries on (next detail or the call). continue_in_chat only when they say no to a call. Advice they want from us (comparisons, pros and cons, budgets, ideas, examples) gets the call offer, never a handover or an email promise. Our email address is never touched by the link rule.
- Test: Ayush (L175)
- Commit: c1ce0ef

## L176 Told to "call or message on +91 7814152904" inside the chat with +91 7814152904 (+91 93119 63036)
- Date: 2026-12-30
- Chat: WhatsApp, +91 93119 63036 (a vendor who had been sent the vendor profile link): "Where is your office situated? Could you help me with a location?" We answered "Our office is in Gurugram, on Golf Course Extension Road. Our team can share the exact pin location if you call or message on +91 7814152904".
- Went wrong: Claude was given our team number as a fact with no word that the WhatsApp chat IS that number, so it sent him to the chat he was already in.
- Rule: on WhatsApp our own number is never offered as somewhere else to go: every WhatsApp send turns "message/WhatsApp us on it" into "message us right here" and "call (or message) on it" into "call us on this same number" (onOurWhatsApp in lib/facts.mjs); Claude is told the lead is already writing to that number. Instagram keeps the number.
- Test: Office location (L176)
- Commit: 9bbd36c

## L177 The agent did not know our address (Swati, on +91 93119 63036)
- Date: 2026-12-30
- Chat: WhatsApp, +91 93119 63036: "Where is your office situated? Could you help me with a location?" got only "Gurugram, on Golf Course Extension Road" and an offer of the pin if he called. Swati: "don't you have the address?"
- Went wrong: the agent's facts held only the road. The full address is on every client agreement: 3rd Floor, Landmark Cyber Park, Sector 67, Gurugram, Haryana.
- Rule: asked where we are, the agent sends the full address and a map link as fixed text (share_address in lib/decide.mjs; OFFICE_ADDRESS and OFFICE_MAP in lib/facts.mjs). Never only the road, never "call us for the location".
- Test: Office address (L177)
- Commit: a4f0d11

## L178 "Happy new year ma'am ji" from a vendor got the welcome and "What kind of occasion are you planning?" (Pradip Mishra)
- Date: 2027-01-01
- Chat: WhatsApp, +91 73793 59165 (Pradip Mishra, Safa Turban, a vendor saved on the phone): "Happy new year ma'am ji". We sent "Hello, Welcome to Saffron Collective! 🌼 Happy New Year to you too! … What kind of occasion are you planning…?"
- Went wrong: Claude read it right ("a New Year greeting only, with no enquiry") but the menu had no way to just return a wish, so it asked the first question, and the welcome was added because he was new to the agent. A wish that calls one of us "ma'am ji" comes from someone who knows us.
- Rule: a message that is only a greeting or festive wish gets return_wish: one warm line back, no welcome, no question; the team is told and the chat stays open. (Also: scripted chats now run on their own clock; "next year" had turned into 2028 on 1 January.)
- Test: Pradip Mishra (L178)
- Commit: c750e4e

## L179 Florida was told "we plan weddings across India", "post diwali 2027" was asked again, and the call times were 1 to 5 am for her (Dhrumi)
- Date: 2027-01-01
- Chat: Instagram, Dhrumi Shiroya (+1 647, Canada), wedding in Florida, looking for a wedding outfit stylist. "It is post diwali 2027" got "Noted! Even an approximate month works…". "Florida" got "We plan weddings across India, so a wedding in Florida works well for us." The times offered were Fri 1:30 am, Sat 5:00 am and Sun 1:00 am for her. (She booked a Monday call and gave her email.)
- Went wrong: the across-India line was said for any place outside Delhi NCR; a festival with a year counted as a vague date and was asked once more; open times were picked for India with no regard for her time zone.
- Rule: "across India" only for a place we can tell is in India, otherwise nothing; a festival with its year ("post Diwali 2027") is a date and is kept; a lead abroad is offered times between 9 am and 9 pm in their own time zone (inTheirDay in lib/calendar.mjs, every lookup through offerIn in lib/consult.mjs).
- Test: Dhrumi (L179)
- Commit: f2bb134

## L180 "1st works" got silence, and two nudges went at the same minute (Priyanka)
- Date: 2027-01-01
- Chat: Instagram, @priyanka43 (Mumbai, 500+ guests, Nov/Dec 2027). To our three times she wrote "1st works". The agent sent nothing (Claude: "could mean option 1 or 1 Jan") and the call was never booked; the team then wrote to her. On 1 Jan at 10:01 she got two follow-ups in a row.
- Went wrong: (1) Claude chose an answer with no words, which became silence, in the one step where silence loses the call; (2) the Instagram nudge job ran three times in a minute (Netlify retried it), read a list older than its own sends, and its once-only claim was on the words, which differ every draft.
- Rule: a reply to the times we offered always goes to the call step (it books the number they picked, or asks once); "1st", "2nd", "the first one" after a numbered list picks that number. The Instagram nudge reads the lead fresh and is claimed once per lead per quiet spell (ig-nudge:<id>:<our last message time>), by both jobs that can send it.
- Test: Priyanka (L180)
- Commit: eaf4205

## L181 Two follow-ups chased a lead after the owner's own gracious "no" (Priyanka)
- Date: 2027-01-01
- Chat: Instagram, @priyanka43 (budget about ₹10 lakh for 500+ guests). With Swati, Claude sent her through send_message: "the minimum budget we work with is thirty lakh rupees… we will still be more than happy to help… if you would still like to book a call…". At 10:01 the next morning two automatic follow-ups chased her about the call. Swati: once we have (graciously) declined her, there is no follow-up.
- Went wrong: the follow-up jobs could not tell a message the owner sent from one the agent sent; to them it was a question waiting for an answer.
- Rule: a message the owner sent or approved (send_message) is the last word in that chat. No follow-up job (Instagram nudge, sheet follow-up, WhatsApp nudge, quiet follow-up) writes after it; only the lead writing again opens the chat (ownerSentAt, lib/ownerlast.mjs).
- Test: Priyanka (L181)
- Commit: 0ea00b5

## L182 A 😍 on our New Year status got "How can we help you today?" an hour later (Mahender, caterer)
- Date: 2027-01-01
- Chat: WhatsApp, +91 98736 71624 (Mahender, a caterer we know; chat from October): he reacted to our "Happy New Year 2027" status with 😍. The agent read it and chose silence (decide: stay_quiet). At 15:35 the hourly supervisor saw "he wrote last, no answer for 20 minutes" and sent "Hello Mahender, thank you for reaching out to Saffron Collective 🌼 How can we help you today?".
- Went wrong: the supervisor could not tell a silence the agent chose after reading from a message nobody had seen.
- Rule: when the agent reads a message and chooses silence, that is recorded (quietFor) and the supervisor never answers it; a new message from them is looked at again as usual.
- Test: Mahender (L182)
- Commit: 1d4162b

## L183 "Can you share some inspiration?" got a bare list of call times (Gurpreet)
- Date: 2027-01-01
- Chat: Instagram, @iamuskan_29 (Gurpreet Kaur): "Can you share some inspiration?" and "Probably in the month of September". She got only "Here are a few available slots… 1. Fri… 2. Sat… 3. Sun…". Swati unsent it.
- Went wrong: two of my own changes stacked: L175 told Claude advice means "offer the call", and L173 made an offered call mid-details send times at once (and the times step drops Claude's words). Her question went unanswered, September was not acknowledged, the details (city, guests, requirement, number) were skipped. Swati: we also need to know what kind of inspiration or advice they want, before the details and the call, so the Founders can prepare or decide whether to go ahead.
- Rule: advice, ideas or inspiration with no specifics gets one question first, what exactly (ask_interest, Claude's words, one question only); the answer is kept (known.interest) and shown on the calendar invite ("Wants help with") and the sheet notes; then the details are asked; the call comes once the details are in. Open times go out at once only when the lead asked to talk (Claude read call "wanted").
- Also: an owner tool, back_to_questions, takes back call times the owner unsent and returns the chat to collecting details (nothing is sent).
- Test: Gurpreet (L183)
- Commit: aa24622

## L184 "Please call today" was handed to the team, with a second message promising a call back (+91 96540 07980)
- Date: 2027-01-01
- Chat: WhatsApp, +91 96540 07980 (decoration in Rishikesh, 5-6 March, under 100 guests): after our three times, "Please call today" and "Thanks". We sent "These are the earliest times we have at the moment. If you need something sooner, our team will see what can be arranged…" and then "You're most welcome! We have noted your request for a call today, and our team will get back to you soon…".
- Went wrong: with nothing free sooner, the call step handed the chat to the team (which also sent the hand-over message), so the lead got two messages and a promise, and the times we offered were dropped. Swati: the agent checks the calendar and says sorry, no slot today, but we will gladly book one of the times above; would you like to pick one?
- Rule: when nothing is free on the day or time they ask for (today, sooner, a day with nothing new), one message: sorry, no slot free then, would you like to pick one of the times above. No handover, no promise; the times stay on offer and their pick is booked.
- Test: Call today (L184)
- Commit: 767a56a

## L185 Three messages in a row each ended with a flower (+91 96540 07980)
- Date: 2027-01-01
- Chat: WhatsApp, +91 96540 07980: "These are the earliest times… 🌼", "You're most welcome!… 🌼" and then our "Sorry, we do not have a slot free today… 🌼", back to back with no reply from her in between.
- Went wrong: the one-flower rule counted per message, so every message could carry one. Three in a row looked careless. The third was sent by the owner's tool, which did not check either.
- Rule: one flower per turn. When our last message already carried a flower and the lead has not written since, the next message goes without. Applies to WhatsApp, Instagram and the owner's send_message.
- Test: One flower per turn (L185)
- Commit: 923ec91

## L186 Our own planning options image was read as a team member answering, so Karina's next message got nothing (+34 638 68 28 77)
- Date: 2027-01-01
- Chat: WhatsApp, Karina (London, wedding at Heritage Village, Manesar, 300 guests). We sent the welcome and the planning options image. Two minutes later she asked for a realistic view of costs in Manesar vs Pune. Nothing was sent; the chat was handed to the team.
- Went wrong: the image comes back from Wati as a blank "[image]". Our record of it reads "(our planning options image: …)", which the sender check did not match, so the image was labelled "US (team)". Claude then read the chat as a person from our team answering her and chose leave_to_team.
- Rule: a blank picture or file line within a couple of minutes of something we recorded as ours ("(our …)") is the agent's, never the team's.
- Test: Karina (L186)
- Commit: pending

## L187 Karina's first reply sent the planning options without a word on what she had told us
- Date: 2027-01-01
- Chat: WhatsApp, Karina: a fixed budget she will not exceed, wants someone who can maximise what is achievable within it without compromising on quality, based in London, wants to stay hands-on, needs help sourcing vendors and negotiating rates. We replied with the welcome, "we plan across India" and the options image, nothing about her points.
- Went wrong: the first reply had only fixed blocks. Swati: along with the generic details there must be context to what the lead said, e.g. that managing the budget so the couple gets the best outcome is our expertise.
- Rule: when a lead tells us her situation, worries or goals, Claude writes one or two sentences ("heard") that speak to those points by name, from the facts only, before the fixed details. Held to the same checks as other words (no question, price or promise). A new fact, in Swati's words: making the most of a couple's budget is our expertise.
- Test: Karina (L187)
- Commit: pending
