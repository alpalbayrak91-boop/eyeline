/**
 * Recorded sessions: one visit written down as events, and played back through the same controller and
 * screens. Nothing is sent anywhere during playback. A tape holds no camera picture, no sound, and not where
 * anyone looked: during playback the turning away and back is scripted around the housemate's line.
 */
                                                     
                                                                       
import { ReplayChannel,                                      } from "../channel/replay.js";
                                              
import { EMPTY } from "../core/household.js";
                                                        
import { SENTENCES } from "../config/sentences.js";
import { PREROLL_FRAMES } from "../channel/live.js";
import { VIDEO } from "../../supabase/functions/_shared/assumptions.js";
import { rulesInterpreter } from "./interpreter.js";
                                                    

                                                                                                      
                                                                                 

/** Methods a person reaches through buttons and keys. Only these are written down and played back. */
const CALLS = ["startTurn", "stopTurn", "toggleTurn", "choose", "pick", "submitTyped", "openTyping", "changeThat", "undoLast", "toggleCaptions", "captionsOff", "extendCaptions", "addListItem", "removeListItem", "addTimer", "cancelTimer", "openHeld", "setHoldAway", "eraseLog", "playLine", "startTour", "leaveNote", "hearDana", "fix"]         ;
                                   

/** Same ids every time, so that a tape can point at lines and cards. */
export const countedIds = () => { let n = 0; return () => `t${++n}`; };

export class TapeRecorder {
  #clock       ;
  #t0                = null;
  #events                 = [];
  #source                    ;
  constructor(clock       , source                    ) { this.#clock = clock; this.#source = source; }

  input = (event             ) => { if (this.#t0 !== null) this.#events.push({ at_ms: this.#clock.now() - this.#t0, dir: "person", event }); };
  #add(dir                     , event                           ) { if (this.#t0 !== null) this.#events.push({ at_ms: this.#clock.now() - this.#t0, dir, event }); }

  /** Listens in on the first call only: a tape is one session. */
  channel(ch         )          {
    if (this.#t0 !== null) return ch;
    const open = ch.open.bind(ch), send = ch.send.bind(ch);
    ch.onEvent((e) => this.#add("server", e));
    ch.open = () => { this.#t0 = this.#clock.now(); return open(); };
    ch.send = (e) => { const id = send(e); this.#add("client", { ...e, event_id: id }); return id; };
    return ch;
  }
  /** The controller as the screen should use it: every press is also written down. */
  controls(c            )             {
    return new Proxy(c, { get: (target, key) => {
      const v = Reflect.get(target, key, target);
      if (typeof v !== "function") return v;
      return (...args           ) => { if (CALLS.includes(key        )) this.input({ type: "call", name: key          , args }); return v.apply(target, args); };
    } });
  }
  text(made        )         {
    const head           = { at_ms: 0, dir: "head", source: this.#source, made, ms: this.#t0 === null ? 0 : this.#clock.now() - this.#t0 };
    return [head, ...this.#events].map((e) => JSON.stringify(e)).join("\n") + "\n";
  }
}

export function parseTape(jsonl        )       {
  const [head, ...events] = jsonl.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
  if (head?.dir !== "head") throw new Error("Not a recorded session");
  return { head, events };
}

/** When the player turns the simulated head: toward the screen, away just before the housemate speaks, back after her line. */
export function scriptedLooks(events                )                                       {
  const at = (find                     , from = 0) => events.find((e) => e.at_ms >= from && find(e.event))?.at_ms;
  const start = at((e) => e.type === "session.admitted");
  if (start === undefined) return [];
  const looks = [{ at_ms: start + 700, facing: true }];
  const chosen = at((e) => (e.type === "call" && ((e.name === "setHoldAway" && e.args[0] === true) || (e.name === "pick" && e.args[0] === "hold_on"))) || (e.type === "call" && e.name === "choose" && e.args[0] === 1));
  const speaks = chosen === undefined ? undefined : at((e) => e.type === "asr.unmute", chosen);
  const said = speaks === undefined ? undefined : at((e) => e.type === "asr.transcript.done", speaks);
  if (speaks === undefined || said === undefined) return looks;
  const next = at((e) => e.type === "call", said) ?? Infinity;
  return [...looks, { at_ms: Math.max(start + 800, speaks - 600), facing: false }, { at_ms: Math.max(said + 300, Math.min(said + 2350, next - 300)), facing: true }];
}

/** What a controller needs to live through a tape again: no camera, no microphone, no server, no storage. */
export function tapeDeps(tape      , clock       , self                  , onEnd            , noteVideo                             = async () => null)       {
  let speechEnd = () => {}, danaEnd = () => {}, began = 0, lastRead = "";
  const clips = new Map              ();
  const play = (i             ) => {
    const c = self();
    if (i.type === "speech_end") speechEnd();
    else if (i.type === "housemate_end") danaEnd();
    else if (CALLS.includes(i.name        )) void (c[i.name        ]                                )(...i.args);
  };
  const nothing = async () => {};
  return {
    clock, newId: countedIds(), interpret: rulesInterpreter,
    api: { session: async () => ({ transport: "replay", leaseId: "", leaseSeconds: 0 }), beat: async () => ({ remainingSeconds: 0 }), end: nothing, say: async () => new ArrayBuffer(0) },
    store: { load: async () => ({ lines: [], household: EMPTY }), putLine: nothing, putHousehold: nothing, putHoldAway: nothing, putClip: async (c) => { clips.set(c.id, c); }, getClip: async (id) => clips.get(id) ?? null, deleteClip: async (id) => { clips.delete(id); }, eraseLog: nothing, erase: nothing },
    openChannel: () => {
      clock.after(tape.head.ms, onEnd);
      for (const l of scriptedLooks(tape.events)) clock.after(l.at_ms, () => self().setFacing(l.facing));
      const ch = new ReplayChannel(tape.events, clock, play);
      ch.onEvent((e) => { if (e.type === "slr.transcript.done") lastRead = e.text; });
      return ch;
    },
    media: {
      startCamera: nothing, stopCamera() {}, setStreaming() {}, setRecording() {}, startMic: nothing, stopMic() {}, stop() {},
      playSpeech: () => new Promise((ok) => { speechEnd = ok; }), playHousemate: () => new Promise((ok) => { danaEnd = ok; }),
      clipBegin() { began = clock.now(); }, clipDrop() {},
      // Only the note has a video. It starts where recognition's time 0 is.
      clipTake: async () => { const blob = lastRead === SENTENCES.note.sign ? await noteVideo() : null; return blob && { blob, recordedAt: began - (PREROLL_FRAMES / VIDEO.fps) * 1000 }; },
    },
  };
}
