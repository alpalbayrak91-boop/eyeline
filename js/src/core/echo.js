/** Drops captions of our own speech: high overlap with the last spoken text, inside a short window. */
const words = (s        ) => (s.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []);

export function isOwnEcho(text        , last                                          , now        , windowMs = 3000)          {
  if (!last || now - last.endedAt > windowMs) return false;
  const a = words(text), b = words(last.text);
  if (!a.length || !b.length) return false;
  const pool = [...b];
  let hit = 0;
  for (const w of a) { const i = pool.indexOf(w); if (i >= 0) { hit++; pool.splice(i, 1); } }
  // Dice for a full repeat, containment for a clipped one of three words or more.
  return (2 * hit) / (a.length + b.length) >= 0.7 || (a.length >= 3 && hit / a.length >= 0.9);
}
