import { sessionConfig } from "../../supabase/functions/_shared/assumptions.js";
                                              
import { sentences } from "../core/speech.js";
import { Listeners,              } from "./channel.js";
                                                                       
import { IN_ORDER, MOCK_UTTERANCES,               } from "./script.js";

/** Speech played into the outgoing audio track by the page itself (the simulated housemate). */
                                                               

                              
               
                      
                                                           
 

/** Rough timings. The final delay follows the published glance median of 1.91 s; it is not a measurement. */
const T = { created: 60, waiting: 120, admitted: 900, ack: 40, delta: 333, final: 1900, slowFinal: 7000 };

/**
 * Stands in for one Sign-Speak WebRTC call at the event level. It answers client events with
 * the event sequences in the published AsyncAPI contract; tests validate each one against it.
 * It never looks at the camera: the text comes from a script.
 */
export class MockChannel                    {
           transport = "mock"         ;
  #o             ;
  #out = new Listeners             ();
  #seq = 0;
  #timers = new Set            ();
  #state                                         = "new";
  #id = "";
  #turn                                                                                                                    = null;
  #next                = null;
  #expected                = null;
  #cursor = 0;
  #turns = 0;
  #muted = false;
  #audioStart = 0;
  #seconds = 0;
  #offSim                      = null;

  constructor(options             ) { this.#o = options; }

  callId() { return this.#id || null; }
  onEvent(cb                          ) { return this.#out.add(cb); }
  /** Chooses what the simulated recognizer reads next. */
  setNext(text        ) { this.#next = text; }
  /** What it reads while nobody chose anything, for the step the guided visit is at. */
  setExpected(text               ) { this.#expected = text; }

  async open() {
    const s = this.#o.scenario ?? "default";
    this.#id = this.#uid("call");
    this.#offSim = this.#o.onSimSpeech?.((x) => this.#hear(x)) ?? null;
    this.#later(T.created, () => { this.#state = "waiting"; this.#emit("session.created", { session: this.#session("waiting") }); });
    this.#later(T.waiting, () => this.#emit("session.waiting", { queue_position: s === "queue" ? 2 : 1 }));
    if (s === "never_admitted") return;
    if (s === "waiting_timeout") { this.#later(3000, () => this.#fatal("rate_limit_error", "waiting_timeout", "No session slot freed up in time.", "waiting_timeout")); return; }
    if (s === "queue") this.#later(2500, () => this.#emit("session.waiting", { queue_position: 1 }));
    this.#later(s === "queue" ? 5000 : T.admitted, () => {
      this.#state = "active";
      this.#audioStart = this.#o.clock.now();
      this.#emit("session.admitted", { session: this.#session("active") });
    });
  }

  send(event             )         {
    const id = event.event_id ?? this.#uid("c");
    if (this.#state === "ended") return id;
    if (this.#state !== "active") {
      this.#later(T.ack, () => this.#error(id, "invalid_request_error", "session_waiting", "The session is still in the waiting room. Wait for `session.admitted`."));
      return id;
    }
    this.#later(T.ack, () => this.#handle(event, id));
    return id;
  }

  async close() {
    if (this.#state === "ended") return;
    // A DELETE on the call URL is a server-side end, so `session.ended` is delivered.
    if (this.#state !== "new") this.#emit("session.ended", { reason: "hung_up" });
    this.#stop();
  }

  #handle(e             , id        ) {
    switch (e.type) {
      case "slr.start": return this.#startTurn(id);
      case "slr.stop": return this.#stopTurn(id);
      case "asr.mute": this.#muted = true; return this.#emit("asr.muted", {}, id);
      case "asr.unmute": this.#muted = false; return this.#emit("asr.unmuted", {}, id);
      default: {
        const type = (e                    ).type;
        if (type === "session.update") return this.#error(id, "invalid_request_error", "session_update_not_allowed", "The session config is fixed when the client secret is minted.");
        return this.#error(id, "invalid_request_error", "invalid_event", `Unknown event type: ${type}`, "type");
      }
    }
  }

  #startTurn(id        ) {
    const s = this.#o.scenario;
    this.#turns++;
    if (s === "quota") return this.#fatal("rate_limit_error", "quota_exceeded", "Your input-seconds quota is used up.", "quota_exceeded", id);
    if (s === "credits") return this.#fatal("invalid_request_error", "insufficient_credits", "The account has no credits left.", "quota_exceeded", id);
    if (s === "worker_error" && this.#turns === 1) { this.#emit("slr.started", {}, id); this.#later(800, () => this.#fatal("api_error", "internal_error", "The real-time worker failed.", "worker_error")); return; }
    if (this.#turn) this.#turn.stopDeltas();
    const text = this.#next ?? this.#expected ?? MOCK_UTTERANCES[this.#cursor++ % IN_ORDER].text;
    this.#next = null;
    const turn = { item: this.#uid("item"), text, confidence: MOCK_UTTERANCES.find((u) => u.text === text)?.confidence ?? 0.97, startedAt: this.#o.clock.now(), seg: this.#uid("seg"), stopDeltas: () => {} };
    this.#turn = turn;
    this.#emit("slr.started", {}, id);
    const words = text.split(" ").filter(Boolean);
    let n = 0;
    let off = () => {};
    const tick = () => {
      n = Math.min(words.length, n + 1);
      if (words.length) {
        const part = words.slice(0, n).join(" ");
        this.#emit("slr.transcript.delta", { item_id: turn.item, model: "iris.5.glimpse", text: part, segments: [this.#segment(turn.seg, 0, this.#elapsed(turn.startedAt), part)] });
      }
      if (n < words.length) off = this.#later(T.delta, tick);
    };
    off = this.#later(T.delta * 2, tick);
    turn.stopDeltas = () => off();
  }

  #stopTurn(id        ) {
    this.#emit("slr.stopped", {}, id);
    const turn = this.#turn;
    if (!turn) return;
    this.#turn = null;
    turn.stopDeltas();
    const length = this.#elapsed(turn.startedAt);
    if (this.#o.scenario === "no_final") return;
    this.#later(this.#o.scenario === "slow_final" ? T.slowFinal : T.final, () => {
      const parts = sentences(turn.text);
      const step = length / Math.max(1, parts.length);
      const segments = parts.map((p, i) => this.#segment(i ? this.#uid("seg") : turn.seg, i * step, (i + 1) * step, p));
      this.#emit("slr.transcript.done", { item_id: turn.item, model: "iris.5.glance", text: turn.text, segments, confidence: turn.text ? turn.confidence : null });
      this.#bill(length);
    });
  }

  #hear({ text, durationMs }           ) {
    if (this.#state !== "active" || this.#muted) return;
    const item = this.#uid("item"), seg = this.#uid("seg"), start = this.#elapsed(this.#audioStart), end = start + durationMs / 1000;
    const words = text.split(" ");
    const steps = Math.max(1, Math.floor(durationMs / 600));
    for (let i = 1; i <= steps; i++) {
      const part = words.slice(0, Math.ceil((words.length * i) / (steps + 1))).join(" ");
      this.#later((durationMs * i) / (steps + 1), () => { if (!this.#muted) this.#emit("asr.transcript.delta", { item_id: item, text: part, segments: [this.#segment(seg, start, start + ((end - start) * i) / (steps + 1), part)] }); });
    }
    this.#later(durationMs + 500, () => {
      this.#emit("asr.transcript.done", { item_id: item, text, segments: [this.#segment(seg, start, end, text)] });
    });
  }

  #bill(sec        ) { this.#seconds = Math.round((this.#seconds + sec) * 1000) / 1000; this.#emit("usage.update", { usage: { input_seconds: this.#seconds } }); }
  #error(client               , type        , code        , message        , param                = null, fatal = false) {
    this.#emit("error", { error: { type, code, message, param }, fatal }, client);
  }
  #fatal(type        , code        , message        , reason        , client                = null) {
    this.#error(client, type, code, message, null, true);
    this.#emit("session.ended", { reason });
    this.#stop();
  }
  #stop() { this.#state = "ended"; for (const off of this.#timers) off(); this.#timers.clear(); this.#offSim?.(); }

  #session(status                      ) {
    return { id: this.#id, object: "realtime.session", status, created_at: Math.floor(this.#o.clock.now() / 1000), expires_at: null, config: sessionConfig() };
  }
  #segment(id        , start        , end        , text        )          { const r = (n        ) => Math.round(n * 1000) / 1000; return { id, start: r(start), end: r(end), text }; }
  #elapsed(from        ) { return Math.round(this.#o.clock.now() - from) / 1000; }
  #uid(prefix        ) { return `${prefix}_mock${(++this.#seq).toString(36).padStart(4, "0")}`; }
  #emit(type                     , body        , client                = null) {
    if (this.#state === "ended") return;
    this.#out.emit({ type, event_id: this.#uid("evt"), client_event_id: client, ...body }               );
  }
  #later(ms        , fn            ) {
    const off = this.#o.clock.after(ms, () => { this.#timers.delete(off); fn(); });
    this.#timers.add(off);
    return () => { off(); this.#timers.delete(off); };
  }
}
