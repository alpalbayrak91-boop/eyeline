import { PLAYBACK_LEAD_SEC } from "../../supabase/functions/_shared/assumptions.js";
                                       
import { isQuestion } from "./speech.js";

/**
 * Ask the house: finds the line that was said or signed. It only ever points at a line,
 * it never writes an answer. When nothing fits well enough it says so.
 */
                                                                                                           
                                                                                                                                 
export const MAX_ENTRIES = 8;

/** Said lines, saved notes and messages that were spoken. Commands and questions to the house are not memories. */
export const entries = (lines        )          =>
  lines.filter((l) => l.kind === "said" || l.use).map((l) => ({ id: l.id, kind: l.kind, text: l.keep ?? l.text, speaker: l.speaker, at: l.at }));

/** Everyday words for the same household thing. The first word stands for the group. */
const SAME = [
  "spare extra backup second", "dinner supper", "trash garbage rubbish bin", "couch sofa", "fridge refrigerator", "wifi internet wireless", "password passcode",
  "medicine medication pill tablet", "package parcel delivery", "mother mom mum mama", "father dad papa", "child kid", "car vehicle", "phone cell cellphone mobile", "cupboard cabinet",
  "doctor physician", "dentist teeth", "appointment meeting", "store shop supermarket", "bathroom restroom toilet", "bike bicycle", "tv television", "glasses eyeglasses spectacles", "photo picture",
  "gift present", "vacation holiday trip", "movie film", "jacket coat", "scissors shears", "laundry washing", "plumber plumbing", "leash lead", "purse handbag", "wallet billfold", "cheap inexpensive",
  "arrive arriving arrived come came coming visit visiting", "leave leaving left go going went", "buy bought purchase", "fix fixed repair repaired", "eat ate eaten feed fed", "clean cleaned cleaning", "start starting begin", "finish finished end ending", "pay paid", "move moved", "break broke broken", "repairman handyman", "call called ring", "grandmother grandma", "grandfather grandpa", "cookie biscuit", "candle candles", "flashlight torch", "umbrella umbrellas", "charger cable",
];
const CONCEPT = new Map(SAME.flatMap((g) => { const w = g.split(" "); return w.map((x) => [stem(x), stem(w[0])]         ); }));
const STOP = new Set(("a an the this that these those it its is are was were be been am do does did doing done has have had having can could will would should shall may might must "
  + "i me my mine we us our you your he him his she her hers they them their someone anyone somebody anybody everyone who whom what which when where why how there here "
  + "to of in on at by for from with about into onto off out up down over under and or but so if than then as not no yes please just also too again now still any some all more most much many "
  + "s t re ve ll d m say said tell told mention mentioned sign signed ask asked know knew remember forget note house put keep kept find found see saw look looking get got need want let make made thing things something anything "
  + "time day today o'clock last located location stay did").split(" "));

/** Common verbs say little about which line is meant, so an unmatched one costs less. */
const LIGHT = new Set("arrive leave happen start finish use using work working open close go bring send take taking move turn eat clean buy fix pay plan planned happening supposed".split(" ").map(stem));

function stem(w        )         {
  if (w.length > 4 && /ies$/.test(w)) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && /(?:ss|x|ch|sh)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && /[^s]s$/.test(w)) return w.slice(0, -1);
  return w;
}
export const terms = (text        )           =>
  (text.toLowerCase().replace(/[’']s\b/g, "").match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => !STOP.has(w)).map(stem).map((w) => CONCEPT.get(w) ?? w);

/** The same word but for one letter that is missing, added or different. Short words and numbers never count. */
export function oneOff(a        , b        )          {
  if (a === b || Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1 || /\d/.test(a + b)) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  let j = 0; while (j < Math.min(a.length, b.length) - i && a.at(-1 - j) === b.at(-1 - j)) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}

const PLACE = /\b(?:in|on|under|behind|inside|beside|above|below|near|next to|at the|by the|upstairs|downstairs|outside|with)\b/i;
const TIME = /\b(?:\d{1,2}(?::\d\d)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon|midnight|morning|afternoon|evening|tonight|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i;

export const RECALL = { minCover: 0.55, closeCall: 0.12, k1: 1.2, b: 0.4 };

                                                                                      

/** BM25 over a handful of lines, with small bonuses when a line holds the kind of answer the question wants. */
export function rank(query        , all         )           {
  const docs = all.map((e) => ({ e, t: terms(e.text) }));
  const avg = docs.reduce((n, d) => n + d.t.length, 0) / (docs.length || 1) || 1;
  const q = [...new Set(terms(query))].filter((w) => !all.some((e) => e.speaker && stem(e.speaker.toLowerCase()) === w));
  const idf = (w        ) => { const n = docs.filter((d) => d.t.includes(w)).length; return Math.log(1 + (docs.length - n + 0.5) / (n + 0.5)); };
  // For "how much of the question is covered", rare words count more, but only a little: a home has few lines.
  const weight = (w        ) => (LIGHT.has(w) ? 0.4 : 1) * (1 + 0.25 * Math.min(2, idf(w)));
  const total = q.reduce((n, w) => n + weight(w), 0);
  return docs.map(({ e, t }) => {
    const exact = q.filter((w) => t.includes(w));
    // One letter read wrongly ("Pare key" for "spare key") counts, but only next to a word that fits exactly.
    const near = exact.some((w) => !LIGHT.has(w)) ? q.filter((w) => !exact.includes(w) && t.some((x) => oneOff(w, x) && !docs.some((d) => d.e !== e && d.t.includes(w)))) : [];
    const hits = [...exact, ...near];
    let score = hits.reduce((n, w) => { const f = t.filter((x) => x === w).length; return n + (0.4 + idf(w)) * (f * (RECALL.k1 + 1)) / (f + RECALL.k1 * (1 - RECALL.b + (RECALL.b * t.length) / avg)); }, 0);
    if (hits.length) {
      if (/^\W*where\b/i.test(query) && PLACE.test(e.text)) score *= 1.25;
      if (/\b(?:when|what time)\b/i.test(query) && TIME.test(e.text)) score *= 1.25;
      // A question someone asked rarely answers a question, unless that is what is being asked for.
      if (isQuestion(e.text) && !/\bask(?:ed)?\b/i.test(query)) score *= 0.6;
    }
    return { entry: e, score, cover: total ? hits.reduce((n, w) => n + weight(w), 0) / total : 0, hits };
  }).sort((a, b) => b.score - a.score || b.entry.at - a.entry.at);
}

/** What a language model may choose from: the best matches, then the newest lines. */
export function shortlist(query        , all         )          {
  const best = rank(query, all).filter((s) => s.hits.length).map((s) => s.entry);
  const rest = all.filter((e) => !best.includes(e)).sort((a, b) => b.at - a.at);
  return [...best, ...rest].slice(0, MAX_ENTRIES);
}

/** The rule path. Works without any language model. */
export function recall(query        , all         )         {
  const pool = onlyBy(query, all);
  if (!terms(query).filter((w) => !pool.some((e) => e.speaker?.toLowerCase() === w)).length) {
    // "What did she say?" has nothing to search for; it means the newest line.
    const last = /\b(?:say|said|sign|signed|tell|told|ask|asked)\b/i.test(query) ? [...pool].sort((a, b) => b.at - a.at)[0] : undefined;
    return last ? { result: "found", id: last.id } : { result: "none", near: [] };
  }
  const ranked = rank(query, pool);
  const good = ranked.filter((s) => s.cover >= RECALL.minCover);
  // Not an answer. The page says that nobody said it, and may show these as the closest lines.
  if (!good.length) return { result: "none", near: ranked.filter((s) => s.hits.some((w) => !LIGHT.has(w))).slice(0, 2).map((s) => s.entry.id) };
  const [first, second] = good;
  if (second && first.score - second.score <= RECALL.closeCall * first.score && second.hits.length === first.hits.length) {
    // The same thing noted twice: the newer line is the one that counts.
    if (subject(first.entry.text) === subject(second.entry.text)) return { result: "found", id: (first.entry.at >= second.entry.at ? first : second).entry.id };
    return { result: "clarify", ids: [first.entry.id, second.entry.id] };
  }
  return { result: "found", id: first.entry.id };
}

/** "What did Dana say" looks at speech only, "what did I sign" at signing only. */
function onlyBy(query        , all         )          {
  if (/\bdid i\b.*\b(?:say|sign|tell|note)\b|\bi (?:said|signed|told|noted)\b/i.test(query)) return all.filter((e) => e.kind === "signed");
  const named = all.filter((e) => e.speaker && new RegExp(`\\b${e.speaker.replace(/[^\p{L} '-]/gu, "")}\\b`, "iu").test(query));
  if (named.length && /\b(?:say|said|tell|told|ask|asked|mention|mentioned|want|need)\b/i.test(query)) return named;
  return /\bdid (?:she|he|they)\b.*\b(?:say|ask|tell|mention)\b/i.test(query) ? all.filter((e) => e.kind === "said") : all;
}
const subject = (text        ) => terms(text.split(/\b(?:is|are|was|were|will|goes?|comes?)\b/i)[0]).sort().join(" ");

/**
 * Second in the signer's own video where the answer begins. In a long note this is the segment
 * that fits the question best, not the start of the note.
 */
export function playFrom(line      , query = "")         {
  const zero = line.offsetSec ?? 0;
  const segs = line.segments;
  if (!segs.length) return Math.max(0, zero);
  const q = [...new Set(terms(query))];
  const fit = segs.map((s) => { const t = terms(s.text); return q.filter((w) => t.includes(w)).length; });
  const best = Math.max(...fit) > 0 ? fit.indexOf(Math.max(...fit)) : 0;
  return Math.max(0, zero + segs[best].start - PLAYBACK_LEAD_SEC);
}

/** The recording runs from `recordedAt`; recognition's time 0 is `prerollSec` before `slr.started`. */
export const clipOffset = (startedAt        , recordedAt        , prerollSec        ) => (startedAt - recordedAt) / 1000 - prerollSec;
