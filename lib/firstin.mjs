// When a lead first wrote to us (L77). Set once, only for a chat the agent had never seen before; a chat that already existed
// before this was tracked has no first-contact time (unknown), and is never counted as new.
export const NEW_WINDOW_MS = 24 * 3600_000;
export const firstInFor = (prev = {}, patch = {}) => (!prev.firstIn && !prev.lastIn && !prev.lastOut && patch.lastIn ? patch.lastIn : prev.firstIn);
export const isNewLead = (c = {}, now = Date.now()) => Boolean(c.firstIn) && now - c.firstIn <= NEW_WINDOW_MS;
