// L181 (Priyanka): the owner had us send her a gracious "our minimum is ₹30 lakh, but we are happy to guide you" message. Next morning two
// automatic follow-ups chased her about the call. A message the owner sent or approved (send_message) is the last word in that chat: no
// follow-up job writes after it. Only the lead writing again opens the chat to the agent and the jobs.
export const ownerSpokeLast = (c = {}) => Boolean(c.ownerSentAt) && c.ownerSentAt >= (c.lastIn || 0);
