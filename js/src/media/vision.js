                                              
                                                               

const INTERVAL = 66;
/** Slower than this and hand movement can't be followed; the page suggests the button. */
const SLOW_MS = 300;

/** Sends small camera frames to a worker on this device, about 15 a second, and passes on points only. */
export class Vision {
  #video                  ;
  #cb                                     ;
  #onSlow                         ;
  #worker                = null;
  #ready                       = null;
  #timer = 0;
  #running = false;
  #busySince = 0;
  #average = 0;
  #slow = false;

  constructor(video                  , cb                                     , onSlow                          = () => {}) { this.#video = video; this.#cb = cb; this.#onSlow = onSlow; }

  /** Loads the models ahead of time. Needs no camera and looks at nothing. */
  prepare() { return (this.#ready ??= this.#load().catch((e) => { this.#worker?.terminate(); this.#worker = null; this.#ready = null; throw e; })); }
  /** Rejects when the models can't load; the page then works by button. */
  async start() {
    this.#running = true;
    await this.prepare();
    if (this.#running) this.#next(0);
  }
  stop() { this.#running = false; clearTimeout(this.#timer); }

  #load() {
    const script = new URL("js/src/media/vision-worker.js", document.baseURI).href;
    // A blob worker keeps this page's content rules, so the model library can't call out to other servers.
    const url = URL.createObjectURL(new Blob([
      `const early = []; const keep = (e) => early.push(e.data); addEventListener("message", keep);
       import(${JSON.stringify(script)}).then(() => { removeEventListener("message", keep); for (const data of early) dispatchEvent(new MessageEvent("message", { data })); }, (e) => postMessage({ type: "failed", message: String(e) }));`,
    ], { type: "text/javascript" }));
    const w = (this.#worker = new Worker(url));
    return new Promise      ((ok, no) => {
      w.onmessage = ({ data }                          ) => {
        if (data.type === "ready") ok();
        else if (data.type === "failed") no(new Error(data.message));
        else this.#sample(data.sample);
      };
      w.onerror = (e) => no(new Error(e.message || "The worker did not start"));
      w.postMessage({ type: "init", base: new URL("vendor/", document.baseURI).href }                   );
    });
  }

  #next(wait        ) { clearTimeout(this.#timer); this.#timer = window.setTimeout(() => void this.#frame(), wait); }
  async #frame() {
    const v = this.#video;
    if (!this.#running) return;
    if (document.hidden || v.readyState < 2 || !v.videoWidth) { this.#cb({ t: Date.now(), faces: [], hands: [] }, 4 / 3); return this.#next(200); }
    this.#busySince = performance.now();
    try {
      const w = Math.min(480, v.videoWidth);
      const image = await createImageBitmap(v, { resizeWidth: w, resizeHeight: Math.round((w * v.videoHeight) / v.videoWidth) });
      this.#worker?.postMessage({ type: "frame", image, t: Date.now() }                   , [image]);
    } catch { this.#next(200); }
  }
  #sample(s        ) {
    if (!this.#running) return;
    const took = performance.now() - this.#busySince;
    this.#average = this.#average ? this.#average * 0.9 + took * 0.1 : took;
    const slow = this.#average > SLOW_MS;
    if (slow !== this.#slow) { this.#slow = slow; this.#onSlow(slow); }
    this.#cb(s, this.#video.videoWidth / this.#video.videoHeight || 4 / 3);
    this.#next(Math.max(0, INTERVAL - took));
  }
}
