                                                             
                                                 

/**
 * A video file signs instead of a person: pressing Sign plays the next one, and its end ends the turn.
 * Used by tools/loop. It does not test head direction or the hand gate, because it goes around both.
 */
export class SampleSigner {
  #c            ; #camera        ; #files          ;
  #n = 0; #busy = false;
  constructor(c            , camera        , files          ) { this.#c = c; this.#camera = camera; this.#files = files; }
  onView(v      ) {
    // The avatar looks straight at the camera all the time.
    if (v.facts.camera && !v.facts.facing) queueMicrotask(() => this.#c.setFacing(true));
    if (v.facts.turn !== "signing" || this.#busy) return;
    this.#busy = true;
    void this.#camera.playSample().finally(() => {
      this.#c.stopTurn();
      const next = this.#files[++this.#n];
      // The last picture stays while the end of the sentence is still being read.
      setTimeout(() => { void (next ? this.#camera.startSample(`samples/${next}`).then(() => this.#camera.setStreaming(true)) : Promise.resolve()).finally(() => { this.#busy = false; document.body.dataset.sample = String(this.#n); }); }, 1500);
    });
  }
}
