/** The household's timers and list. Pure functions: every change returns what undoes it. */
                                                                                        
                                                                       
                                                                
                                                                                                                                                                    

export const EMPTY            = { timers: [], list: [] };
const same = (a        , b        ) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function formatDuration(ms        )         {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  const part = (n        , w        ) => (n ? `${n} ${w}${n === 1 ? "" : "s"}` : "");
  return [part(h, "hour"), part(m, "minute"), part(s, "second")].filter(Boolean).join(" ") || "0 seconds";
}
/** 4:05 or 1:02:09 */
export function clockText(ms        )         {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  return (h ? `${h}:${String(m).padStart(2, "0")}` : `${m}`) + `:${String(s).padStart(2, "0")}`;
}

export function setTimer(h           , id        , durationMs        , label        , now        )         {
  const t        = { id, label, durationMs, endsAt: now + durationMs };
  return {
    next: { ...h, timers: [...h.timers, t] },
    undo: (x) => ({ ...x, timers: x.timers.filter((q) => q.id !== id) }),
    summary: `Timer set: ${formatDuration(durationMs)}${label ? `, ${label}` : ""}`,
  };
}

/** Finds the timer a person means: by label, else the one ending first. */
export const pickTimer = (h           , label = "")               =>
  (label ? h.timers.find((t) => same(t.label, label)) : undefined) ?? [...h.timers].sort((a, b) => a.endsAt - b.endsAt)[0] ?? null;

export function adjustTimer(h           , deltaMs        , label = "")                {
  const t = pickTimer(h, label);
  if (!t) return null;
  const shift = (x           , d        ) => ({ ...x, timers: x.timers.map((q) => (q.id === t.id ? { ...q, endsAt: q.endsAt + d, durationMs: q.durationMs + d } : q)) });
  return {
    next: shift(h, deltaMs), undo: (x) => shift(x, -deltaMs),
    summary: `Timer ${deltaMs < 0 ? "shortened" : "extended"} by ${formatDuration(Math.abs(deltaMs))}`,
  };
}

export function cancelTimer(h           , label = "")                {
  const t = pickTimer(h, label);
  return t && {
    next: { ...h, timers: h.timers.filter((q) => q.id !== t.id) },
    undo: (x) => (x.timers.some((q) => q.id === t.id) ? x : { ...x, timers: [...x.timers, t] }),
    summary: `Timer canceled${t.label ? `: ${t.label}` : ""}`,
  };
}

export function addItems(h           , items                                , now        )         {
  const fresh = items.filter((i) => !h.list.some((x) => same(x.text, i.text)));
  const ids = new Set(fresh.map((i) => i.id));
  const names = items.map((i) => i.text).join(", ");
  return {
    next: { ...h, list: [...h.list, ...fresh.map((i) => ({ ...i, addedAt: now }))] },
    undo: (x) => ({ ...x, list: x.list.filter((q) => !ids.has(q.id)) }),
    summary: fresh.length ? `Added to the list: ${names}` : `Already on the list: ${names}`,
    noop: !fresh.length,
  };
}

export function removeItem(h           , text        )                {
  const i = h.list.findIndex((x) => same(x.text, text));
  if (i < 0) return null;
  const item = h.list[i];
  return {
    next: { ...h, list: h.list.filter((q) => q.id !== item.id) },
    undo: (x) => (x.list.some((q) => q.id === item.id) ? x : { ...x, list: [...x.list.slice(0, i), item, ...x.list.slice(i)] }),
    summary: `Removed from the list: ${item.text}`,
  };
}
/** Timers that are over by `now`. */
export const dueTimers = (h           , now        ) => h.timers.filter((t) => t.endsAt <= now);
