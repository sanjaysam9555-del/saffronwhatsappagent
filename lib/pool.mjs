// Runs fn over items with at most `limit` in flight, keeping the order of the results (L100).
// Reading every saved contact one after another (600 network calls in a row) took about 27 seconds and made every connector call fail.
export async function mapLimit(items, limit, fn) {
  const list = [...items], out = new Array(list.length);
  let next = 0;
  const worker = async () => { for (;;) { const i = next++; if (i >= list.length) return; out[i] = await fn(list[i], i); } };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, list.length)) }, worker));
  return out;
}
