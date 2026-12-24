                                               

/**
 * Keeps the start of a signed sentence. Two short recordings overlap while the camera is in use, so the
 * sentence that begins at any moment is whole in one of them. A recording nobody asks for is thrown away.
 * They are short (not 15 s) so that a note holds only a few seconds from before it began.
 */
const SPAN_MS = 4000;
/** A recording must be this old to contain the hand going up. */
const LEAD_MS = 600;
const BITS = 1_500_000;
/**
 * Safari writes WebM since 18.4, but some versions turn the picture of a VP8 recording by 90 degrees (WebKit bug 290223).
 * MP4 is its older way, so it comes first there, also in the other browsers of an iPhone or iPad. Not yet tried on a real one.
 */
export const clipTypes = (agent        ) => { const webm = ["video/webm;codecs=vp8", "video/webm"], mp4 = "video/mp4"; return /AppleWebKit\//.test(agent) && !/Chrom(?:e|ium)\//.test(agent) ? [mp4, ...webm] : [...webm, mp4]; };

                                                                      

export class ClipRecorder {
  #stream                          ;
  #slots         = [];
  #held              = null;
  #taken                                 = null;
  #timer = 0;
  #on = false;
  constructor(stream                          ) { this.#stream = stream; }

  /** On while the camera picture is in use (blue frame), off otherwise. */
  enable(on         ) {
    if (on === this.#on) return;
    this.#on = on;
    if (on) { if (!this.#held) this.#rotate(); }
    else { clearInterval(this.#timer); this.#timer = 0; this.#toss(this.#slots); this.#slots = []; }
  }
  begin() {
    if (this.#held) return;
    this.#taken = null;
    const now = Date.now();
    if (!this.#slots.length) this.#open();
    // The youngest one that is old enough; else the oldest there is.
    const pick = [...this.#slots].reverse().find((s) => now - s.at >= LEAD_MS) ?? this.#slots[0];
    if (!pick) return;
    this.#held = pick;
    clearInterval(this.#timer); this.#timer = 0;
    this.#toss(this.#slots.filter((s) => s !== pick));
    this.#slots = [];
  }
  take()                          {
    const s = this.#held;
    if (!s) return this.#taken ?? Promise.resolve(null);
    this.#held = null;
    if (s.rec.state !== "inactive") s.rec.stop();
    this.#taken = s.blob.then((blob) => (blob.size ? { blob, recordedAt: s.at } : null), () => null);
    if (this.#on) this.#rotate();
    return this.#taken;
  }
  drop() { if (this.#held) this.#toss([this.#held]); this.#held = null; this.#taken = null; if (this.#on && !this.#timer) this.#rotate(); }
  stop() { this.enable(false); this.drop(); }

  #rotate() {
    clearInterval(this.#timer);
    this.#open();
    this.#timer = window.setInterval(() => { this.#open(); this.#toss(this.#slots.splice(0, Math.max(0, this.#slots.length - 2))); }, SPAN_MS);
  }
  #open() {
    const stream = this.#stream();
    const mimeType = typeof MediaRecorder === "undefined" ? undefined : clipTypes(navigator.userAgent).find((t) => MediaRecorder.isTypeSupported(t));
    if (!stream || !mimeType) return;
    try {
      const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: BITS });
      const parts         = [];
      const slot       = { rec, at: Date.now(), blob: new Promise((ok) => { rec.onstop = () => ok(new Blob(parts, { type: mimeType.split(";")[0] })); }) };
      rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      rec.onstart = () => { slot.at = Date.now(); };
      // Never with a time slice: the service refused those files because they carry no length.
      rec.start();
      this.#slots.push(slot);
    } catch { /* no recording: notes keep their text only */ }
  }
  #toss(slots        ) { for (const s of slots) if (s.rec.state !== "inactive") s.rec.stop(); }
}
