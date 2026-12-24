                                       
import { answersQuestion, itemsAskedFor } from "./speech.js";

/** What the person points at with "that", "it" or a short answer. */
                                             
                                                                                                                

export const THAT = { windowMs: 180_000, maxLines: 6, clearGapMs: 45_000 };

/** Spoken lines that "that" could mean, newest first. */
export function candidates(lines        , now        )         {
  const said = lines.filter((l) => l.kind === "said" && now - l.at <= THAT.windowMs).sort((a, b) => b.at - a.at);
  // The same words said twice are one thing to point at: keep the newest.
  return said.filter((l, i) => said.findIndex((x) => x.text === l.text) === i).slice(0, THAT.maxLines);
}

/** Binds only when one line clearly fits. Otherwise the person chooses. */
export function bind(lines        , now        , need      , openIds           = [], answer = "")          {
  const all = candidates(lines, now);
  if (!all.length) return { status: "none" };
  const fits = (l      ) => (need === "note" ? true : need === "list" ? itemsAskedFor(l.text).length > 0 : answersQuestion(answer, l.text));
  const fitting = all.filter(fits);
  const open = fitting.filter((l) => openIds.includes(l.id));
  const pool = open.length ? open : fitting;
  if (pool.length === 1) return { status: "bound", line: pool[0] };
  if (pool.length > 1) {
    return pool[0].at - pool[1].at >= THAT.clearGapMs ? { status: "bound", line: pool[0] } : { status: "ask", options: pool.slice(0, 3) };
  }
  // Nothing obviously fits: never guess.
  return { status: "ask", options: all.slice(0, 3) };
}
