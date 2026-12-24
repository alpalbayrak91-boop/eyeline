/** Small, visible rules about household sentences. No model involved. */
import { NUMBER } from "./numbers.js";

/** "7:00 p. m." has two full stops that end nothing; it becomes "7:00 PM". */
export const clean = (s        ) => s.replace(/\b(\d{1,2}(?::\d{2})?)\s*([ap])\.?\s?m\b\.?/gi, (_, t        , h        ) => `${t} ${h.toUpperCase()}M`).replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();
export const sentences = (s        ) => (clean(s).match(/[^.?!]+[.?!]*/g) ?? []).map((x) => x.trim()).filter(Boolean);
export const sentence = (s        , end = ".") => {
  const t = clean(s).replace(/[.?!,\s]+$/, "");
  return t ? t[0].toUpperCase() + t.slice(1) + end : "";
};

const QUESTION = /^(?:(?:and|so|hey|oh|okay|ok|also|but|um|uh)[, ]+)*(?:what|when|where|who|why|how|which|do|does|did|are|is|am|can|could|will|would|should|have|has|any)\b/i;
export const isQuestion = (text        ) => sentences(text).some((s) => s.endsWith("?") || QUESTION.test(s));

const LEAD = "(?:please |just |also |can you |could you |would you |will you |can we |don't forget to |remember to )*";
const LIST_TAIL = /\s+(?:to|on|onto|in|from|off)\s+(?:the|my|our)\s+(?:(?:shopping|grocery)\s+)?list$/i;
const TAIL = /\s+(?:please|too|as well|today|tonight|tomorrow|later|when you can|on (?:your|the) way home|at the store|from the store|for (?:dinner|lunch|breakfast)|if you can)$/i;

/** "some milk and a dozen eggs" to ["milk", "a dozen eggs"]. Returns [] for things that cannot be list items. */
export function splitItems(raw        )           {
  let t = clean(raw).replace(/[.?!,;:]+$/, "").replace(/,?\s+(?:since|because|so (?:that|we|i)|before|when|while)\b.*$/i, "");
  for (let prev = ""; prev !== t; ) { prev = t; t = t.replace(LIST_TAIL, "").replace(TAIL, ""); }
  return t.split(/\s*,\s*(?:and\s+)?|\s+and\s+/i)
    .map((s) => s.trim().replace(/^(?:some|more|the|a bit of|a few)\s+/i, "").replace(/^an?\s+(?!dozen|couple|pack|bag|box|bottle)/i, ""))
    .filter((s) => s && s.split(" ").length <= 5 && !/^(?:that|it|this|those|them|these|one|something|anything|you|me|him|her)$/i.test(s));
}

const ASKS = [
  new RegExp(`^${LEAD}(?:add|put|write)\\s+(.+?)(?:${LIST_TAIL.source.replace("$", "")})\\b.*$`, "i"),
  new RegExp(`^${LEAD}(?:buy|get|grab|pick up|order)\\s+(.+)$`, "i"),
  /^(?:we|i)(?:'re| are|'m| am)?\s+(?:all\s+)?(?:out of|low on|running low on|running out of)\s+(.+)$/i,
  /^(?:we|i)\s+(?:need|ran out of|have no|don't have any)\s+(.+)$/i,
  /^(?:there's|there is|there are)\s+no\s+(?:more\s+)?(.+?)(?:\s+left)?$/i,
];

/** Things a spoken line asks to put on the list. */
export function itemsAskedFor(text        )           {
  for (const s of sentences(text)) {
    const t = s.replace(/[.?!]+$/, "").replace(/^(?:(?:and|so|hey|oh|okay|ok|also|but)[, ]+)+/i, "");
    for (const re of ASKS) {
      const m = re.exec(t);
      const items = m ? splitItems(m[1]) : [];
      // "We need to talk" is not a shopping item.
      if (items.length && !/^to\b/i.test(items[0])) return items;
    }
  }
  return [];
}

const TIME = new RegExp(`^(?:at |around |about )?((?:half past |quarter (?:past|to) )?${NUMBER}(?::\\d{2})?(?: ?(?:thirty|fifteen|forty-five))?(?: ?(?:am|pm|a\\.m\\.|p\\.m\\.|o'clock))?|noon|midnight)$`, "i");
export const asTime = (s        ) => TIME.exec(clean(s).replace(/[.?!]+$/, ""))?.[1] ?? null;

const PLACE = /^(?:in|on|at|under|behind|by|next to|inside|near|over|upstairs|downstairs|outside)\b/i;

const YES_NO = /^(?:yes|no|sure|okay|ok|not (?:yet|now)|maybe|later)\b/i;
/** "Seven", "yes" and "on the desk" need the question they answer. "Dinner is ready" and "pizza" are said as they are. */
export function leansOnQuestion(answer        )          {
  const a = clean(answer).replace(/[.!]+$/, "");
  return asTime(a) !== null || YES_NO.test(a) || PLACE.test(a);
}

/** Could this short answer belong to this line? "seven" fits "what time is dinner", not "can you add milk". */
export function answersQuestion(answer        , text        )          {
  const qs = sentences(text).filter((s) => isQuestion(s)).map((s) => s.replace(/^(?:(?:and|so|hey|oh|okay|ok|also|but)[, ]+)+/i, ""));
  const a = clean(answer).replace(/[.!]+$/, "");
  if (asTime(a)) return qs.some((q) => /^(?:what time|when|how (?:many|long|much))\b/i.test(q));
  if (YES_NO.test(a)) return qs.some((q) => !/^(?:what|when|where|who|why|how|which)\b/i.test(q));
  if (PLACE.test(a)) return qs.some((q) => /^where\b/i.test(q));
  return qs.length > 0;
}

/**
 * Turns a short answer into a sentence someone in the next room can follow,
 * using only words from the answer and the question: "seven" to "Dinner is at seven."
 */
export function composeReply(answer        , question               )         {
  const a = clean(answer).replace(/[.!]+$/, "");
  for (const q of question ? sentences(question) : []) {
    const t = q.replace(/[?.!]+$/, "").replace(/^(?:(?:and|so|hey|oh|okay|ok|also|but)[, ]+)+/i, "");
    const time = asTime(a);
    const will = /^(?:what time|when)\s+will\s+(you|we)\s+(.+)$/i.exec(t);
    if (time && will) return sentence(`${/^we$/i.test(will[1]) ? "we" : "I"} will ${will[2]} at ${time}`);
    const when = /^(?:what time|when)\s+(?:is|are|will)\s+(.+?)(?:\s+be)?$/i.exec(t);
    if (time && when) return sentence(`${when[1]} is at ${time}`.replace(/^(\S*s) is at/i, (m, w        ) => (/^(?:guests|kids|friends)$/i.test(w) ? `${w} are at` : m)));
    const do_ = /^(?:what time|when)\s+(?:do|does|are)\s+(we|you)\s+(.+)$/i.exec(t);
    if (time && do_) return sentence(`At ${time}`);
    const where = /^where(?:'s| is| are)\s+(.+)$/i.exec(t);
    if (where && PLACE.test(a)) {
      const x = where[1].replace(/^my\b/i, "your");
      return sentence(`${x} ${/^where are/i.test(t) ? "are" : "is"} ${a}`);
    }
  }
  return sentence(a);
}

/** Someone who leaves a note is not asking. "Is there a spare key in the bowl?" is the same signing read with other eyebrows. */
export function statement(s        )         {
  const m = /^is there (.+?)\?$/i.exec(s.trim());
  if (m) return `There is ${m[1]}`;
  const p = /^(is|are) ((?:the|my|your|our|his|her) .+?) ((?:in|on|under|at|behind|inside|beside|next to|by) .+?)\?$/i.exec(s.trim());
  return p ? `${p[2]} ${p[1].toLowerCase()} ${p[3]}` : s;
}
