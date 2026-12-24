                                                      
                                                                                   

/** Creates an element. Text always goes in as text, never as HTML. */
export function h                                       (tag   , props        = {}, ...children                     )                           {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "on") for (const [name, fn] of Object.entries(v          )) el.addEventListener(name, fn                 );
    else if (v === false || v === null || v === undefined) continue;
    else if (k === "value") (el                               ).value = String(v);
    else el.setAttribute(k === "className" ? "class" : k, v === true ? "" : String(v));
  }
  el.append(...children.flat().filter((c)                     => c !== null && c !== undefined && c !== false));
  return el;
}

const PATHS = {
  camera_off: "M3 3l18 18M4 7h2m5-2h3l2 2h4v11M17 18H4V7",
  spin: "M12 3a9 9 0 1 1-9 9",
  away: "M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM4 20L20 4",
  eye: "M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
  hand: "M8 12V5.5a1.5 1.5 0 0 1 3 0V11m0-6.500a1.500 1.500 0 0 1 3 0V11m0-5a1.500 1.500 0 0 1 3 0v8a7 7 0 0 1-7 7c-3 0-4.500-1.500-6-4l-2-3.500a1.500 1.500 0 0 1 2.500-1.500L8 14.500",
  dots: "M5 12h.01M12 12h.01M19 12h.01",
  question: "M9 9a3 3 0 1 1 4.500 2.600c-1 .6-1.500 1.200-1.500 2.400M12 17.500h.01",
  check: "M4 12.500l5 5L20 6.500",
  bubble: "M4 5h16v11H11l-5 4v-4H4z",
  speaker: "M4 9.500v5h3.500L12 19V5L7.500 9.500zM16 9a4 4 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11",
  lock: "M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3",
  camera: "M4 7h4l2-2h4l2 2h4v11H4zM12 9.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  play: "M8 5l11 7-11 7z",
  next: "M4 12h15M13 6l6 6-6 6",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3.5 2",
  cloud: "M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9.500a4.300 4.300 0 0 1-.5 8.500z",
  trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  alert: "M12 4v10M12 19h.01",
}         ;
                                          
export function icon(name          , className = "icon")                {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("class", className); svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", PATHS[name]);
  svg.append(p);
  return svg;
}
export const setText = (el         , text        ) => { if (el.textContent !== text) el.textContent = text; };

/**
 * Rebuilds a region only when what it shows has changed, and keeps keyboard focus on the same control. With another
 * `unit` it shows something new: a button of the same name there means something else, so the keyboard starts at the heading.
 */
export class Region {
  #el             ;
  #key = "";
  #unit = "";
  constructor(el             ) { this.#el = el; }
  render(key        , make               , unit = "")          {
    if (key === this.#key) return false;
    const fresh = unit !== this.#unit;
    this.#key = key; this.#unit = unit;
    const had = this.#el.contains(document.activeElement), held = had ? document.activeElement?.getAttribute("data-key") : null;
    this.#el.replaceChildren(...make().filter((c)                     => !!c));
    if (!had) return true;
    const same = held && !fresh ? this.#el.querySelector             (`[data-key="${CSS.escape(held)}"]`) : null, title = this.#el.querySelector             ("h2");
    if (same) same.focus();
    // The pressed control is gone: go on from the heading of what replaced it.
    else if (title) { title.tabIndex = -1; title.focus(); }
    return true;
  }
}
