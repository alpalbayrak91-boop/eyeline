                                       
import { NUMBER, parseDuration, toNumber } from "./numbers.js";
import { answersQuestion, clean, composeReply, isQuestion, itemsAskedFor, leansOnQuestion, sentence, splitItems } from "./speech.js";
import { bind, candidates,           } from "./that.js";

                    
                                                                                                     
                                                                                                     
                                                                                    
                                                                                  
                                                                                  
                                                                                                                                                                                                                                            
                                                                                                                            
                                                                                
                                                                                  
                                                                                 
                                        
export const ACTION_TYPES               = ["timer.set", "timer.adjust", "timer.cancel", "list.add", "list.remove", "tell", "ask_person", "note.save", "memory.ask", "undo"];
export const MAX_ACTIONS = 3;

/** A question back to the person. `which_line` offers lines; `what` means the sentence was not understood. */
                     
                                                                        
                                                    
                                                                              

                                
                
              
                                                                   
                     
                                   
                    
                                                
                        
 

const VERBS = "add|put|write|buy|get|tell|let|say|ask|set|start|cancel|stop|remove|take|cross|delete|remember|note|undo|make";
/** "I'll be", "he will": the start of a statement about a person. */
const SUBJECT = "(?:i|we|he|she|they)(?:'(?:ll|m|re|s|d|ve)|\\s+(?:will|won't|am|is|are|was|were|can|can't|could|would|have|has|had|need|want))\\b";
const SPLIT = new RegExp(`\\s*(?:[.!;]+|,\\s*(?:and\\s+)?(?:then\\s+)?|\\s+and\\s+(?:then\\s+)?|\\s+then\\s+)\\s*(?=(?:please\\s+)?(?:(?:${VERBS})\\b|${SUBJECT}))`, "i");
/** ASL points; English has to pick a word. A pointed-at thing often comes back as "him" or "them", and nobody puts a person on a list. */
const POINTER = /^(?:that|it|this|those|them|these|him|her)(?: one)?$/i;

                                                        
const act = (action        )         => ({ action });

/** Rules first. Returns `clarify.what` when no rule fits; a language model may be asked then. */
export function interpret(input        , ctx               )                 {
  const text = asCommand(clean(input));
  if (!text) return { actions: [], clarify: null };
  const parts                                            = [];
  for (const piece of text.split(SPLIT).map((s) => s.trim()).filter(Boolean)) {
    const parsed = clause(piece, ctx);
    const prev = parts.at(-1);
    // "tell her to wash up and set the table" is one message, not two commands.
    const words = !!prev?.parsed && "action" in prev.parsed && /^(?:tell|ask_person|note\.save)$/.test(prev.parsed.action.type);
    const partOfMessage = words && /\bto\b/i.test(prev .text) && !/\b(?:list|timer)\b|^(?:tell|ask|undo)\b/i.test(piece);
    // A misread half must not leak into the other half: "Add that and tell E7" adds no "tell E7" to the list.
    if (prev && (partOfMessage || (!parsed && (words || !prev.parsed)))) { prev.text += ` and ${piece}`; prev.parsed = clause(prev.text, ctx); }
    else parts.push({ text: piece, parsed });
  }
  const actions           = [];
  let clarify                 = null;
  for (const p of parts) {
    const r         = p.parsed ?? { clarify: { kind: "what", quote: p.text, prompt: "What should I do with this?" } };
    if ("clarify" in r) { clarify ??= r.clarify; continue; }
    const last = actions.at(-1);
    if (last?.type === "tell" && r.action.type === "tell" && last.args.person === r.action.args.person && verify(r.action, text, ctx.lines)) {
      // "Yes. I will be home at six." is said in one breath.
      const [a, b] = [last.args, r.action.args];
      last.args = { person: a.person, message: `${a.message} ${b.message}`, ...(a.asRead || b.asRead ? { asRead: `${a.asRead ?? a.message} ${b.asRead ?? b.message}` } : {}) };
    } else if (actions.length < MAX_ACTIONS && verify(r.action, text, ctx.lines)) actions.push(r.action);
    else clarify ??= { kind: "what", quote: p.text, prompt: "What should I do with this?" };
  }
  return { actions, clarify };
}

function clause(raw        , ctx               )                {
  const quote = raw.replace(/[.!,\s]+$/, "");
  const t = quote.replace(/^(?:please|okay|ok|hey|also|and|now|yes)[, ]+/i, "").replace(/[, ]+please$/i, "");
  let m                        ;

  if (/^(?:undo(?: (?:that|it))?|take (?:that|it) back)$/i.test(t)) return act({ type: "undo", args: {}, refs: [], quote });

  const timer = timerClause(t, quote);
  if (timer) return timer;

  // List
  if ((m = /^(?:add|put|write)(?: down)?\s+(.+)$/i.exec(t)) || (m = /^(?:buy|get|we need|i need|we're out of|we are out of)\s+(.+)$/i.exec(t))) {
    const what = m[1].replace(/\s+(?:to|on|onto|in)\s+(?:the|my|our)\s+(?:(?:shopping|grocery)\s+)?list$/i, "");
    if (POINTER.test(what)) {
      return withLine("list", quote, ctx, (line) => {
        const items = itemsAskedFor(line.text);
        return items.length ? act({ type: "list.add", args: { items }, refs: [line.id], quote }) : { clarify: { kind: "what", quote, prompt: "What should go on the list?" } };
      });
    }
    const items = splitItems(what);
    // "that he said he would be late" is not something to buy.
    if (items.some((i) => new RegExp(`\\b${SUBJECT}|\\b(?:said|told)\\b`, "i").test(i))) return null;
    if (items.length && !/^to\b/i.test(what)) return act({ type: "list.add", args: { items }, refs: [], quote });
  }
  if ((m = /^(?:remove|delete|cross off|cross out|take(?: off)?|we got|i got)\s+(.+?)(?:\s+(?:from|off)(?: of)?\s+(?:the|my|our)\s+(?:(?:shopping|grocery)\s+)?list)?(?:\s+off)?$/i.exec(t))) {
    const item = splitItems(m[1])[0];
    if (item) return act({ type: "list.remove", args: { item }, refs: [], quote });
  }

  // Messages to people in the room
  const names = ["her", "him", "them", "everyone", "everybody", ...(ctx.people ?? [])].map((n) => n.replace(/[^\p{L} '-]/gu, "")).join("|");
  if ((m = new RegExp(`^ask\\s+(${names})\\s+(.+)$`, "i").exec(t))) {
    // "Ask her if she wants tea" is a question to her. "Ask her if he wants tea" may be about someone else.
    const other = { her: "he", him: "she" }[m[1].toLowerCase()], about = /^(?:if|whether)\s+(he|she)\b/i.exec(m[2])?.[1].toLowerCase();
    return act({ type: "ask_person", args: { person: person(m[1], ctx, null), message: directQuestion(m[2]), ...(about && about === other ? { asRead: directQuestion(m[2], about) } : {}) }, refs: [], quote });
  }
  if ((m = new RegExp(`^(?:tell|let)\\s+(${names})\\s+(?:know\\s+)?(?:that\\s+)?(.+)$`, "i").exec(t)) || (m = /^(say)[,:]?\s+(?:that\s+)?["']?(.+?)[.!]?["']?$/i.exec(t))) {
    const body = secondPerson(m[2]);
    const who = m[1];
    // "Seven" or "yes" needs the question it answers. Everything else says enough: the person named who and what, so nothing is asked back.
    // The same when no recent question fits: then the words are said as they are.
    if (body.split(" ").length <= 3 && leansOnQuestion(body) && candidates(ctx.lines, ctx.now).some((l) => answersQuestion(body, l.text))) {
      return withLine("reply", quote, ctx, (line) => act({ type: "tell", args: { person: person(who, ctx, line), message: composeReply(body, line.text) }, refs: [line.id], quote }), body);
    }
    return tell(who, body, m[2], ctx, quote);
  }

  // Memory
  if (/^(?:remember|note|save|keep) (?:that|this|it)$/i.test(t)) return withLine("note", quote, ctx, (line) => act({ type: "note.save", args: { text: line.text }, refs: [line.id], quote }));
  if ((m = /^(?:remember|note|leave a note|make a note)(?: that| this)?[:, ]+(.+)$/i.exec(t))) return act({ type: "note.save", args: { text: sentence(m[1]) }, refs: [], quote });
  // "Remember" often comes back as "remind me".
  if ((m = /^remind me\s+(?:that\s+|to\s+)?(.+)$/i.exec(t))) return act({ type: "note.save", args: { text: sentence(m[1]) }, refs: [], quote });
  if (/^(?:where|what|when|who|which|did|has|have|does|do|is|are|was|were|how (?:much|many|long)|show me|find)\b/i.test(t)) return act({ type: "memory.ask", args: { query: sentence(t.replace(/\?+$/, ""), "?") }, refs: [], quote });
  // A statement right after somebody's question, with their line still on the screen, is an answer to them. It still waits for an approval.
  if (openQuestion(ctx) && new RegExp(`^(?:${SUBJECT}|(?:yes|no|okay|ok|sure|maybe|not yet)$)`, "i").test(t)) return tell("her", t, t, ctx, quote);
  return null;
}

/** Signed commands carry no tense, and some come back as a report: "I added that and said he would be late", "I'll add that he said he'll be late". */
function asCommand(s        )         {
  s = s.replace(/^i(?:'ll| will) (?=(?:add|tell|ask)\b)/i, "").replace(/\b(add(?:ed)? (?:that|it|this))(?: and)? (?:he|she|they|i) (?:said|told (?:him|her|them))(?: that)?\b/i, "$1 and say");
  if (!/^i(?: have|'ve)? (?:added|told|said|asked)\b/i.test(s)) return s;
  const now                         = { added: "add", told: "tell", said: "say", asked: "ask" };
  return s.replace(/(^|[,.]?\s+and )i(?: have|'ve)? (added|told|said|asked)\b|([,.]?\s+and )(added|told|said|asked)\b/gi, (_, a, v1, b, v2) => `${a ?? b}${now[(v1 ?? v2).toLowerCase()]}`)
    .replace(/\b(i|he|she|we|they)(?: would|'d) be\b/gi, "$1 will be");
}

/** A question to "you" that was just said and is still on the screen. */
const openQuestion = (ctx               ) => ctx.lines.some((l) => l.kind === "said" && !!ctx.openIds?.includes(l.id) && isQuestion(l.text));
/**
 * ASL points at people; "I", "he", "she" and "you" come back mixed up. In an answer to "What time will you be home?" the one
 * who is late is most likely the person who signs, but it can be somebody else. So a changed person always comes with the
 * sentence as it was read, and the card asks which of the two to say.
 */
const WHO = /^(?:i|you|he|she)\b/i;
function tell(who        , body        , read        , ctx               , quote        )         {
  const about = ctx.lines.some((l) => l.kind === "said" && !!ctx.openIds?.includes(l.id) && /\byou\b/i.test(l.text) && isQuestion(l.text));
  const mine = about ? body.replace(/^(?:he|she|you)(?='ll\b|'d\b| (?:will|won't|can|can't|could|would|was|had|might|may)\b)/i, "I").replace(/^(?:(?:he|she)(?:'s| is)|you(?:'re| are))(?= )/i, "I'm") : body;
  const changed = WHO.exec(read)?.[0].toLowerCase() !== WHO.exec(mine)?.[0].toLowerCase();
  return act({ type: "tell", args: { person: person(who, ctx, null), message: sentence(mine), ...(changed ? { asRead: sentence(read.replace(/["']$/, "")) } : {}) }, refs: [], quote });
}

function timerClause(t        , quote        )                {
  const about = /\btimer\b/i.test(t);
  const ms = parseDuration(t);
  if (/^(?:cancel|stop|delete|remove|turn off)\b/i.test(t) && about) {
    const label = /^(?:cancel|stop|delete|remove|turn off)\s+(?:the|my)?\s*(.*?)\s*timer$/i.exec(t)?.[1] ?? "";
    return act({ type: "timer.cancel", args: { label }, refs: [], quote });
  }
  if (!ms) return null;
  const label = /\btimer for (?:the |my )?([a-z][a-z ]*?)(?: for\b| to\b|$)/i.exec(t)?.[1] ?? /\bfor (?:the |my )([a-z][a-z ]*)$/i.exec(t)?.[1] ?? "";
  const tidy = /^(?:an?|half|quarter|minutes?|hours?|seconds?)\b/i.test(label) || toNumber(label.split(" ")[0]) !== null ? "" : label.trim();
  if (new RegExp(`^(?:add|give(?: me| it)?)\\s+(?:another\\s+)?(?:${NUMBER}|an?|half)\\b.*\\b(?:minute|hour|second)s?(?: more)?(?: (?:to|on) (?:the|my) (?:[a-z]+ )?timer)?$`, "i").test(t) || /^(?:.*\b)?more (?:minutes|hours|seconds)$/i.test(t) || /^\S+ more (?:minute|hour|second)s?$/i.test(t)) {
    return act({ type: "timer.adjust", args: { deltaMs: ms, label: "" }, refs: [], quote });
  }
  if (/^(?:take|subtract|remove)\b.*\boff\b.*\btimer\b/i.test(t)) return act({ type: "timer.adjust", args: { deltaMs: -ms, label: "" }, refs: [], quote });
  if (about || /^(?:set|start|remind me in|time)\b/i.test(t)) return act({ type: "timer.set", args: { durationMs: ms, label: tidy }, refs: [], quote });
  return null;
}

function withLine(need      , quote        , ctx               , then                        , answer = "")         {
  const chosen = ctx.chosenLineId ? ctx.lines.find((l) => l.id === ctx.chosenLineId) : undefined;
  if (chosen) return then(chosen);
  const b = bind(ctx.lines, ctx.now, need, ctx.openIds, answer);
  if (b.status === "bound") return then(b.line);
  if (b.status === "ask") return { clarify: { kind: "which_line", need, quote, options: b.options.map((l) => l.id) } };
  return { clarify: { kind: "what", quote, prompt: need === "list" ? "What should go on the list?" : need === "note" ? "What should I keep?" : "What should I say?" } };
}

function person(word        , ctx               , line             )                {
  const known = (ctx.people ?? []).find((p) => p.toLowerCase() === word.toLowerCase());
  if (known) return known;
  if (!/^(?:her|him|say|them)$/i.test(word)) return null;
  if (line) return line.speaker;
  return [...ctx.lines].reverse().find((l) => l.kind === "said" && l.speaker)?.speaker ?? null;
}

const secondPerson = (s        ) => s.replace(/^(?:she|he)(?='s | is )/i, "you").replace(/^you's /i, "you're ").replace(/^you is /i, "you are ").replace(/^(?:she|he)(?= (?:can|could|should|will|would|must)\b)/i, "you").replace(/^to /i, "please ");

/** "if she wants tea" to "Do you want tea?", or about somebody else: "Does she want tea?" Only simple shapes; the person sees and can change the text. */
function directQuestion(s        , who = "you")         {
  const you = who === "you";
  const t = s.replace(/[?.!]+$/, "");
  let m = /^(?:if|whether)\s+(?:she|he|they)\s+(wants?|needs?|likes?|has|have)\s+(.+)$/i.exec(t);
  if (m) return sentence(`${you ? "Do" : "Does"} ${who} ${m[1].toLowerCase() === "has" ? "have" : m[1].replace(/s$/i, "")} ${m[2]}`, "?");
  m = /^(?:if|whether)\s+(?:she|he|they)(?:'s| is|'re| are)\s+(.+)$/i.exec(t);
  if (m) return sentence(`${you ? "Are" : "Is"} ${who} ${m[1]}`, "?");
  m = /^(?:if|whether)\s+(?:she|he|they)\s+(can|could|will|would)\s+(.+)$/i.exec(t);
  if (m) return sentence(`${m[1]} ${who} ${m[2]}`, "?");
  m = /^(what time|when|where|what)\s+(.+?)\s+(is|are)$/i.exec(t);
  if (m) return sentence(`${m[1]} ${m[3]} ${m[2]}`, "?");
  if ((m = /^to\s+(.+)$/i.exec(t))) return sentence(`Can you ${m[1]}`, "?");
  if ((m = /^for\s+(.+)$/i.exec(t))) return sentence(`Can I have ${m[1]}`, "?");
  return sentence(t.replace(/^(?:if|whether)\s+/i, ""), "?");
}

const GLUE = new Set("a an the is are at to do does you your you're i i'm i'll i'd can could will would please in on it and of for have be not no yes was were my me".split(" "));
const tokens = (s        ) => (s.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []);
const canon = (w        ) => { const n = toNumber(w); return n === null ? w.replace(/s$/, "") : `#${n}`; };

/**
 * The last check, for rules and for any language model: an action may only use words
 * that were signed or that stand in a line it names. Anything else is dropped.
 */
export function verify(action        , utterance        , lines        )          {
  if (!ACTION_TYPES.includes(action.type)) return false;
  const refs = action.refs.map((id) => lines.find((l) => l.id === id));
  if (refs.some((l) => !l)) return false;
  const known = new Set([utterance, ...refs.map((l) => l .text)].flatMap(tokens).map(canon));
  const grounded = (s        ) => tokens(s).every((w) => GLUE.has(w) || known.has(canon(w)));
  switch (action.type) {
    case "timer.set": return action.args.durationMs > 0 && action.args.durationMs <= 86_400_000 && parseDuration(utterance) !== null && grounded(action.args.label);
    case "timer.adjust": return action.args.deltaMs !== 0 && parseDuration(utterance) !== null;
    case "timer.cancel": return grounded(action.args.label);
    case "list.add": return action.args.items.length > 0 && action.args.items.every((i) => i.trim() !== "" && grounded(i));
    case "list.remove": return action.args.item.trim() !== "" && grounded(action.args.item);
    case "tell": case "ask_person": {
      const p = action.args.person;
      return action.args.message.trim() !== "" && grounded(action.args.message) && grounded(action.args.asRead ?? "") && (p === null || grounded(p) || lines.some((l) => l.speaker === p));
    }
    case "note.save": return grounded(action.args.text);
    case "memory.ask": return grounded(action.args.query);
    case "undo": return true;
  }
}
