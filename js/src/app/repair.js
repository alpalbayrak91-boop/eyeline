                                                 
import { verify } from "../core/intents.js";
                                             
import { parseDuration, toNumber } from "../core/numbers.js";
import { itemsAskedFor, sentence, splitItems } from "../core/speech.js";

/** The same action with only its wrong part replaced by new words, or null when they don't fit it. */
export function rebuild(a        , words        , original        , lines        )                {
  const items = () => splitItems(words.replace(/^(?:add|put|remove)\s+/i, ""));
  const time = () => { const bare = toNumber(words.replace(/[.!?\s]+$/, "")); return parseDuration(words) ?? (bare ? bare * 60_000 : null); };
  const next = (()                => {
    switch (a.type) {
      case "list.add": return items().length ? { ...a, args: { items: items() } } : null;
      case "list.remove": return items().length ? { ...a, args: { item: items()[0] } } : null;
      case "timer.set": { const ms = time(); return ms ? { ...a, args: { ...a.args, durationMs: ms } } : null; }
      case "timer.adjust": { const ms = time(); return ms ? { ...a, args: { ...a.args, deltaMs: Math.sign(a.args.deltaMs) * ms } } : null; }
      case "note.save": return sentence(words) ? { ...a, args: { text: sentence(words) }, refs: [] } : null;
      default: return null;
    }
  })();
  // The label of a timer may come from the first sentence, the new part only from the new words.
  const known = next?.type === "timer.set" || next?.type === "timer.adjust" ? `${original} ${words} 1 minute` : words;
  return next && verify(next, known, lines) ? next : null;
}

/** Up to three things this home already talks about, as numbered answers to "what should go on the list?". */
export function suggestItems(wrong          , list          , lines        )           {
  const asked = [...lines].reverse().filter((l) => l.kind === "said").flatMap((l) => itemsAskedFor(l.text));
  const not = new Set([...wrong, ...list].map((x) => x.toLowerCase()));
  return [...new Map(asked.map((x) => [x.toLowerCase(), x])).values()].filter((x) => !not.has(x.toLowerCase())).slice(0, 3);
}
