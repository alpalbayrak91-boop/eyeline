const UNITS                         = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, ninety: 90,
};
const W = Object.keys(UNITS).join("|");
/** Matches 5, 2.5, twenty, twenty-five. */
export const NUMBER = `(?:\\d+(?:\\.\\d+)?|(?:${W})(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?)`;

export function toNumber(s        )                {
  const t = s.trim().toLowerCase();
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  const parts = t.split(/[- ]/);
  if (!parts.length || parts.some((p) => !(p in UNITS))) return null;
  if (parts.length === 1) return UNITS[parts[0]];
  return parts.length === 2 && UNITS[parts[0]] >= 20 && UNITS[parts[1]] < 10 && UNITS[parts[1]] > 0 ? UNITS[parts[0]] + UNITS[parts[1]] : null;
}

const UNIT_MS                         = { h: 3_600_000, m: 60_000, s: 1000 };
const UNIT = "(hours?|hrs?|minutes?|mins?|seconds?|secs?)";

/** Total length of every duration in the text, or null. "an hour and a half" is 90 minutes. */
export function parseDuration(text        )                {
  let t = ` ${text.toLowerCase().replace(/ more (?=minute|hour|second)/g, " ")} `;
  let total = 0, found = false;
  const add = (ms        ) => { total += ms; found = true; return " "; };
  t = t.replace(new RegExp(`\\b(${NUMBER}|an?) (hours?|minutes?) and a half\\b`, "g"), (_, n        , u        ) => add((/^an?$/.test(n) ? 1.5 : (toNumber(n) ?? 0) + 0.5) * UNIT_MS[u[0]]));
  t = t.replace(new RegExp(`\\b(${NUMBER}) and a half (hours?|minutes?)\\b`, "g"), (_, n        , u        ) => add(((toNumber(n) ?? 0) + 0.5) * UNIT_MS[u[0]]));
  t = t.replace(/\bhalf an? (hour|minute)\b/g, (_, u        ) => add(0.5 * UNIT_MS[u[0]]));
  t = t.replace(/\b(?:a )?quarter (?:of an )?hour\b/g, () => add(900_000));
  t = t.replace(new RegExp(`\\b(${NUMBER}|an?)[- ]?${UNIT}\\b`, "g"), (m, n        , u        ) => {
    const v = /^an?$/.test(n) ? 1 : toNumber(n);
    return v === null ? m : add(v * UNIT_MS[u[0]]);
  });
  return found && total > 0 ? Math.round(total) : null;
}
