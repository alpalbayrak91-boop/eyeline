                                              
import { Listeners,              } from "./channel.js";
                                                              
                                                   

/** One line of a recording: server or client event, ms since the call opened. */
                                                                                                            
/** A recorded session also holds what the person did. */
                                                                                 
export const parseRecording = (jsonl        )                  => jsonl.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)                 );

/** Plays a recorded call back at its own pace. Whatever the page sends is ignored. */
export class ReplayChannel                    {
           transport = "replay"         ;
  #events                                 ;
  #onPerson                          ;
  #clock       ;
  #out = new Listeners             ();
  #offs                 = [];
  constructor(events                                 , clock       , onPerson                           = () => {}) { this.#events = events; this.#clock = clock; this.#onPerson = onPerson; }
  async open() {
    for (const e of this.#events) {
      if (e.dir === "server") this.#offs.push(this.#clock.after(e.at_ms, () => this.#out.emit(e.event               )));
      else if (e.dir === "person") this.#offs.push(this.#clock.after(e.at_ms, () => this.#onPerson(e.event)));
    }
  }
  send(event             ) { return event.event_id ?? ""; }
  onEvent(cb                          ) { return this.#out.add(cb); }
  async close() { for (const off of this.#offs) off(); this.#offs = []; }
  callId() { return null; }
}
