import { FLOOR_GAIN } from "../channel/live.js";
                                                    
import { Listeners } from "../channel/channel.js";

/**
 * One outgoing audio track for the whole call. The room microphone and the simulated
 * housemate can feed it. Speech we play for the person never does.
 */
export class Mixer {
  #ctx                      = null;
  #out                                         = null;
  #mic                                                                   = null;
  #housemate = new Listeners           ();
  #clip        ;
  constructor(housemateClipUrl        ) { this.#clip = housemateClipUrl; }

  /** Call from a click, or the browser keeps audio paused. */
  open()                   {
    if (!this.#ctx) {
      this.#ctx = new AudioContext();
      this.#out = this.#ctx.createMediaStreamDestination();
      // A very soft noise keeps the track flowing and lets the service finish the last spoken line. It is not
      // connected to the loudspeaker, so nobody in the room hears it.
      const floor = this.#ctx.createGain(); floor.gain.value = FLOOR_GAIN; floor.connect(this.#out);
      const noise = this.#ctx.createBuffer(1, this.#ctx.sampleRate * 2, this.#ctx.sampleRate), wave = noise.getChannelData(0);
      for (let i = 0; i < wave.length; i++) wave[i] = Math.random() * 2 - 1;
      const hiss = this.#ctx.createBufferSource(); hiss.buffer = noise; hiss.loop = true; hiss.connect(floor); hiss.start();
    }
    void this.#ctx.resume();
    return this.#out .stream.getAudioTracks()[0];
  }
  onHousemate(cb                        ) { return this.#housemate.add(cb); }

  async startMic() {
    this.open();
    const ctx = this.#ctx;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
    // Everything may have been closed or erased while the browser was asking.
    if (this.#ctx !== ctx) { for (const t of stream.getTracks()) t.stop(); throw new Error("Closed while asking for the microphone"); }
    this.stopMic();
    const node = this.#ctx .createMediaStreamSource(stream);
    node.connect(this.#out );
    this.#mic = { stream, node };
  }
  stopMic() { this.#mic?.node.disconnect(); for (const t of this.#mic?.stream.getTracks() ?? []) t.stop(); this.#mic = null; }

  /** Without the recorded clip the line is silent and only its timing is kept. */
  async playHousemate(text        ) {
    void this.#ctx?.resume(); // an iPhone or iPad stops it while the page is in the background
    const data = await fetch(this.#clip).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    const buffer = data && data.byteLength ? await this.#ctx?.decodeAudioData(data).catch(() => null) : null;
    const durationMs = buffer ? buffer.duration * 1000 : text.split(" ").length * 300;
    this.#housemate.emit({ text, durationMs });
    if (buffer) await this.#play(buffer, true); else await new Promise((r) => setTimeout(r, durationMs));
  }
  async playSpeech(mp3             ) { this.open(); await this.#play(await this.#ctx .decodeAudioData(mp3), false); }

  async #play(buffer             , intoCall         ) {
    const s = this.#ctx .createBufferSource();
    s.buffer = buffer;
    s.connect(this.#ctx .destination);
    if (intoCall) s.connect(this.#out );
    await new Promise      ((ok) => { s.onended = () => ok(); setTimeout(ok, buffer.duration * 1000 + 1500); s.start(); });
  }
  /** Speech in and out is over; the next visit opens a new one. */
  close() { this.stopMic(); void this.#ctx?.close(); this.#ctx = null; this.#out = null; }
}
