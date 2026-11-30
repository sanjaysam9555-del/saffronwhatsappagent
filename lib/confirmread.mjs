// The chat Claude is handed before a call confirmation goes to WhatsApp (L114).
// A lead who booked a call on Instagram and has never written on WhatsApp has no WhatsApp chat to read: Wati answers with nothing, or with something unreadable,
// and every confirmation was refused as "the chat could not be read". The chat that was really read in that case is the Instagram chat where she booked.
// A WhatsApp chat that holds messages is always preferred; nothing is sent when neither chat could be read.
export function confirmHistory({ wa, ig } = {}) {
  if (Array.isArray(wa) && wa.length) return wa;
  if (Array.isArray(ig) && ig.length) return ig;
  return null;
}
