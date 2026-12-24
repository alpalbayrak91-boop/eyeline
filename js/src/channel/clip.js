                                                        
                                              
import { Listeners,              } from "./channel.js";
                                                              

const FIRST_LOOK_MS = 2000, LOOK_EVERY_MS = 1500;

/**
 * Short clip mode: signing without a live place. Speaks the same events as a live call, so the rest of
 * the app does not change. A clip leaves this browser only after the person has finished signing it.
 * There is no hearing and no interim text here.
 */
export class ClipChannel                    {
           transport = "clip"         ;
  #o                                                                                   ;
  #out = new Listeners             ();
  #n = 0;
  #startedAt = 0;
  #closed = false;
  constructor(o                                                                                   ) { this.#o = o; }

  callId() { return null; }
  onEvent(cb                          ) { return this.#out.add(cb); }
  async open() { this.#emit({ type: "session.admitted", session: { id: "clips", object: "realtime.session", status: "active", created_at: 0, expires_at: null, config: {} } }); }
  async close() { this.#closed = true; }
  send(e             ) {
    if (e.type === "slr.start") { this.#startedAt = this.#o.clock.now(); this.#emit({ type: "slr.started" }); }
    if (e.type === "slr.stop") { this.#emit({ type: "slr.stopped" }); void this.#read(this.#startedAt, this.#o.clock.now()); }
    return e.event_id ?? "";
  }

  async #read(startedAt        , stoppedAt        ) {
    const item_id = `clip_${++this.#n}`;
    try {
      const raw = await this.#o.take();
      if (!raw) return this.#emit({ type: "slr.transcript.done", item_id, text: "", segments: [] });
      const id = await this.#upload({ code: this.#o.code, durationMs: stoppedAt - raw.recordedAt, file: raw.blob });
      if (!id) return;
      await this.#wait(FIRST_LOOK_MS);
      while (!this.#closed) {
        const r = await this.#o.api.clipResult(id);
        if (r.status !== "processing") {
          // Times come back from the start of the file; the app counts from the start of signing.
          const lead = (startedAt - raw.recordedAt) / 1000;
          return this.#emit({ type: "slr.transcript.done", item_id, text: r.status === "completed" ? (r.text ?? "") : "", ...(typeof r.confidence === "number" ? { confidence: r.confidence } : {}), segments: r.segments.map((s) => ({ ...s, start: Math.max(0, s.start - lead), end: Math.max(0, s.end - lead) })) });
        }
        await this.#wait(LOOK_EVERY_MS);
      }
    } catch (e) {
      const { code = "network", message = "", reason } = e                                                               ;
      this.#emit({ type: "error", error: { type: "api_error", code, message, ...(reason ? { reason } : {}) }, fatal: true });
    }
  }
  /** Waits as long as the service asks when it is busy, at most twice. */
  async #upload(o                                    )                         {
    for (let tries = 0; !this.#closed; tries++) {
      try { return (await this.#o.api.sendClip(o)).id; }
      catch (e) {
        const { status, retryMs } = e                                                ;
        if (status !== 429 || tries >= 2) throw e;
        await this.#wait(Math.min(30_000, Math.max(1000, retryMs ?? 5000)));
      }
    }
    return null;
  }
  #wait(ms        ) { return new Promise      ((ok) => { this.#o.clock.after(ms, ok); }); }
  #emit(e                                                         ) { if (!this.#closed) this.#out.emit({ event_id: `clip_evt_${++this.#n}`, client_event_id: null, ...e }               ); }
}
