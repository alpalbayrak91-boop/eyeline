                                                 
import { TOUR } from "../app/controller.js";
                                                         
import { TRIED } from "../config/about.js";
import { h, icon, setText } from "./dom.js";

                                              
const CHAPTERS = [TOUR.wait, TOUR.answer, `${TOUR.note}. A fridge note, in your own language`];

/** One moment of the recorded session. `id` says which one; its words may still change while it lasts. */
                                                               
                                                                                                                                                    
                                                                                                              

/** Moments with more to read than the recording gives time for stay this much longer, in ms. The page says so. */
export const LINGER                                  = { both: 5500, approve: 3500, say: 2500, "read-answer": 1500, "read-note": 1500, "read-ask": 1500 };
/** "Next step" runs through these: they are over before anyone can read them. */
export const PASSING                      = new Set(["connect", "amber"]);
/** Someone signs here. "Next step" lets it play and stops after it. */
export const SIGNING                      = new Set(["sign-answer", "sign-note", "sign-ask"]);

const GUESS = "First guesses come while they sign, and they can be wrong. The screen waits for the full sentence.";
/** What is going on in the recorded session, in words for someone who does not sign: the part, and one or two sentences. `before`: the moment on the screen now. */
export function story(v      , before         )       {
  const g = v.guide, c = v.card, turn = v.facts.turn, away = !v.facts.facing, will = c?.kind === "act" ? c.will : [];
  const signs = turn === "starting" || turn === "signing", reads = turn === "reading" || v.facts.thinking, confirm = will.some((w) => w.status === "confirm");
  const at = (n           ) => (id        , now        )       => ({ id, part: CHAPTERS[n], now });
  const wait = at(0), answer = at(1), extra = at(2), guess = (first        ) => (v.partial ? GUESS : first);
  if (g === "answered" || (g === "answer" && turn !== "none")) {
    if (signs) return answer("sign-answer", guess("They answer Dana in ASL."));
    if (reads) return answer("read-answer", GUESS);
    if (v.facts.speaking) return answer("say", "The screen says it out loud. That is the answer Dana hears.");
    if (!confirm) return answer("said", "Dana has an answer, and the milk is on the list.");
    // A wrong word is not hidden: checking the words is what this step is for.
    const him = c?.kind === "act" && /\bhim\b/i.test(c.readText);
    return answer("approve", him ? "It read \"him\", but Dana is a woman. What will be said is still right, so they approve it. Nothing is said before that." : "The screen shows what it read and what it will say. Nothing is said before they approve it.");
  }
  if (g === "note" || g === "noted" || g === "ask" || c?.kind === "playback") {
    const n = g === "note" ? "note" : "ask";
    if (signs) return extra(`sign-${n}`, guess(n === "note" ? "They sign where the spare key is." : "They ask where the key is."));
    // Between the last word and the card that shows it, the card of the step is still there for an instant.
    if (reads || (g === "note" && before === "read-note" && !confirm)) return extra(`read-${n}`, GUESS);
    if (c?.kind === "playback") return extra("video", "The answer is the signer's own video, with the words next to it.");
    if (confirm) return extra("approve-note", "They check the words before the note is saved.");
    if (g === "note") return extra("note", "The main part is over. A note can be signed instead of written.");
    if (g === "noted") return extra("noted", "The note and its video stay on this device.");
    return extra("ask", "Later, anyone at home can ask. Here the same person asks, to show how the note comes back.");
  }
  if (v.facts.conn !== "ready") return wait("connect", "The screen is connecting.");
  if (g === "answer" && !away) return wait("back", "They look back. Dana's words are still there.");
  if (g === "answer") return v.heldIds.length > 1 && v.heard?.lineId ? wait("both", "The edge is amber: both lines wait. Dana sees on the screen that they were not read yet.") : wait("amber", "The edge of the screen turns amber: something was said, and it waits.");
  if ((g === "turn_away" || g === "playing") && away) return wait("away", "They look away, and Dana speaks behind them.");
  if (g === "turn_away" || g === "playing") return wait("turn", "Next they look away. Dana, who speaks, is behind them. Dana's voice is simulated.");
  return wait("choice", "A person who signs is at the screen. They decide if words said behind them should wait.");
}

/** The recorded session: a picture of the person at the screen, always there, and what they are doing. */
export class AtTheScreen {
           el             ;
  #clips                                 ;
  #rest                  ;
  #away = h("p", { className: "looks-away", hidden: true }, icon("away"), h("span", {}, "Looking away"));
  #part = h("p", { className: "small" });
  #now = h("p", { className: "now" });
  #on               = null;
  #signing = false;
  #paused = false;
  #text = "";
  /** The moment on the screen. */
  beat         = "connect";
  #hint = 0;
  #label         ;

  constructor(o                                                                                                                              ) {
    const clip = (src        ) => { const v = h("video", { src, playsinline: true, preload: "auto", hidden: true, "aria-hidden": "true", tabindex: "-1" }); v.muted = true; v.addEventListener("ended", () => this.#show(null)); return v; };
    this.#clips = { answer: clip(o.clips.answer), note: clip(o.clips.note), ask: clip(o.clips.ask) };
    this.#rest = h("img", { src: o.rest, alt: o.label ? "A computer-made signer, in the place of the person at the screen" : "The person at the screen" });
    this.#label = !!o.label;
    const figure = h("figure", {}, h("figcaption", { className: "on-frame" }, o.label?.short ?? "At the screen"), h("div", { className: "picture" }, this.#rest, Object.values(this.#clips), this.#away));
    this.el = h("section", { id: "at-the-screen", "aria-label": "What is happening" }, figure, h("div", { className: "story" }, this.#part, this.#now), h("div", { className: "row" }, o.buttons));
  }
  #show(scene              ) {
    this.#on = scene;
    // The signing is the heart of it: large while it lasts.
    this.el.classList.toggle("signs", !!scene);
    for (const [k, v] of Object.entries(this.#clips)) { v.hidden = k !== scene; if (k !== scene) v.pause(); }
  }
  update(v      ) {
    const signing = v.facts.turn === "starting" || v.facts.turn === "signing";
    if (signing && !this.#signing) { const s        = v.guide === "note" ? "note" : v.guide === "ask" ? "ask" : "answer"; this.#show(s); this.#clips[s].currentTime = 0; void this.#clips[s].play().catch(() => {}); }
    this.#signing = signing;
    // The words are read: their card needs the room, even if the end of the clip still runs.
    if (this.#on && !signing && v.facts.turn !== "reading") this.#show(null);
    const away = !v.facts.facing && /^(?:turn_away|playing|answer)$/.test(v.guide) && v.facts.turn === "none";
    this.#away.hidden = !away; this.#rest.hidden = away;
    const { id, part, now } = story(v, this.beat);
    this.beat = id;
    setText(this.#part, part); this.#tell(now);
  }
  #tell(now        ) { this.#text = now; if (!this.#hint) setText(this.#now, now); }
  /** Someone pressed a button of the product, which is only a picture here. */
  hint() {
    clearTimeout(this.#hint);
    setText(this.#now, "This is a recording. Use the buttons down here.");
    this.#hint = window.setTimeout(() => { this.#hint = 0; setText(this.#now, this.#text); }, 4000);
  }
  /** After the last moment. */
  finish() {
    this.#show(null); this.#away.hidden = true; this.#rest.hidden = false;
    this.el.classList.add("over");
    setText(this.#part, `${this.#label ? "The person signing was computer-made. " : ""}${TRIED}`);
    this.#tell("That was Eyeline: words wait for you, and your signed answer is said out loud. To try it live, go back to the start.");
  }
  /** The reader stopped the recording: the picture stops too. */
  pause(on         ) { if (on === this.#paused) return; this.#paused = on; const v = this.#on && this.#clips[this.#on]; if (v) { if (on) v.pause(); else if (!v.ended) void v.play().catch(() => {}); } }
}
