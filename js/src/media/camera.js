import { cutFor, sameCut } from "../core/frame.js";
                                           
import { VIDEO } from "../../supabase/functions/_shared/assumptions.js";

const surface = () => { const c = document.createElement("canvas"); c.width = VIDEO.width; c.height = VIDEO.height; return c; };
const paint = (c                   ) => c.getContext("2d", { alpha: false }) ;
/** A little more than the longest time the outgoing picture may run behind. */
const KEPT_FRAMES = 56;
/** The picture of an allowed camera starts within this time, or the page says that it did not. */
const PLAY_MS = 10_000;
/** Manual 1.6x center-top crop when a distant signer wants to force zoom. */
const MANUAL_ZOOM_CUT      = { x: 0.1875, y: 0.125, w: 0.625, h: 0.625 };

/**
 * One outgoing video track for the whole call: a canvas. Camera pixels are drawn into it only
 * while `setStreaming(true)`; at every other moment the canvas is black. Less than two seconds of pictures are kept
 * in this page's memory, so that a sentence can go out from the moment the hand came up, not from when we noticed.
 */
export class Camera {
           video = document.createElement("video");
           canvas = document.createElement("canvas");
  #g                          ;
  #track                          = null;
  #stream                     = null;
  #on = false;
  #asked = 0;
  #cut             = null;
  #manualZoom = false;
  #steady = false;
  #blink = false;
  #timer = 0;
  #behind = 0;
  /** The last moments, only during a live call. Never saved. */
  #kept                                                                                  = null;
  #next = 0;
  /** The cut picture for the signer's own recording. It never leaves this device through the call. */
  #own                                                                                         = null;

  constructor() {
    this.canvas.width = VIDEO.width; this.canvas.height = VIDEO.height;
    this.#g = this.canvas.getContext("2d", { alpha: false }) ;
    this.video.muted = true; this.video.playsInline = true;
    this.#black();
  }
  get active() { return !!this.#stream; }
  /** Created once and never replaced. */
  track()                   {
    if (!this.#track) {
      this.#track = this.canvas.captureStream(VIDEO.fps).getVideoTracks()[0];
      this.#timer = window.setInterval(() => this.#draw(), 1000 / VIDEO.fps);
    }
    return this.#track;
  }
  async start() {
    this.stop();
    const mine = ++this.#asked;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: VIDEO.width }, height: { ideal: VIDEO.height }, frameRate: { ideal: VIDEO.fps }, facingMode: "user" } });
    // Switched off or erased while the browser was asking.
    if (mine !== this.#asked) { for (const t of stream.getTracks()) t.stop(); throw new Error("Closed while asking for the camera"); }
    this.#stream = stream;
    this.video.srcObject = stream;
    // A browser that never answers here would leave the page waiting without a word.
    let timer = 0;
    try { await Promise.race([this.video.play(), new Promise((_, no) => { timer = window.setTimeout(() => no(new Error("The camera picture did not start")), PLAY_MS); })]); }
    catch (e) { if (mine === this.#asked) this.stop(); throw e; }
    finally { clearTimeout(timer); }
  }
  /** The camera's own stream, for the signer's recording. */
  stream() { return this.#stream; }
  /** What the recorder should record: the cut picture when there is one, so that a small signer is large in short clips and notes too. */
  recorded() {
    if (!this.#activeCut() || !this.#track) return this.#stream;
    if (!this.#own) { const canvas = surface(); this.#own = { canvas, g: paint(canvas), stream: canvas.captureStream(VIDEO.fps) }; this.#frame(this.#own.g); }
    return this.#own.stream;
  }
  /** On during a live call: only then can a picture have to go out later than it was taken. */
  keep(on         ) { this.#kept = on ? this.#kept ?? [] : null; this.#next = 0; }
  /** Where the signer's face is. The picture never moves in the middle of a sentence. */
  follow(face            ) { if (this.#steady || !face) return; const next = cutFor(face); if (!sameCut(this.#cut, next)) this.#cut = next; }
  steady(on         ) { this.#steady = on; }
  get manualZoom() { return this.#manualZoom; }
  setManualZoom(on         ) { this.#manualZoom = on; }
  #activeCut()             { return this.#manualZoom ? MANUAL_ZOOM_CUT : this.#cut; }
  /** A video file in place of the camera, held on its first picture until `playSample`. */
  async startSample(url        ) {
    this.stop();
    const v = this.video;
    v.src = url; v.loop = false; v.preload = "auto";
    await new Promise      ((ok, no) => { v.onloadeddata = () => ok(); v.onerror = () => no(new Error("The sample video can't be played")); v.load(); });
    this.#stream = (v                                               ).captureStream();
  }
  /** Plays the sample from its start and resolves at its end. */
  async playSample() {
    const v = this.video;
    v.currentTime = 0;
    const end = new Promise      ((ok) => { v.onended = () => ok(); });
    await v.play();
    await end;
  }
  stop() { this.#asked++; this.setStreaming(false); for (const t of this.#stream?.getTracks() ?? []) t.stop(); this.#stream = null; this.#cut = null; if (this.#kept) this.#kept = []; this.video.srcObject = null; if (this.video.src) { this.video.removeAttribute("src"); this.video.load(); } }
  end() { this.stop(); clearInterval(this.#timer); this.#track?.stop(); this.#track = null; this.#kept = null; for (const t of this.#own?.stream.getTracks() ?? []) t.stop(); this.#own = null; }
  setStreaming(on         , behindMs = 0) { this.#on = on; this.#behind = behindMs; if (!on) this.#black(); }

  #black() { this.#g.fillStyle = "#000"; this.#g.fillRect(0, 0, VIDEO.width, VIDEO.height); }
  /** Black, with a corner that changes by one step: a picture that never changes would not be sent at all. */
  #dark() { this.#black(); if ((this.#blink = !this.#blink)) { this.#g.fillStyle = "#010101"; this.#g.fillRect(0, 0, 2, 2); } }
  #draw() {
    const v = this.video, live = !!this.#stream && v.readyState >= 2 && !!v.videoWidth, now = performance.now();
    if (live && this.#kept) {
      const i = this.#next++ % KEPT_FRAMES, canvas = this.#kept[i]?.canvas ?? surface(), slot = (this.#kept[i] ??= { canvas, g: paint(canvas), at: 0 });
      slot.at = now; this.#frame(slot.g);
    }
    if (live && this.#own && this.#activeCut()) this.#frame(this.#own.g);
    if (!this.#on || !live) return this.#dark();
    if (!this.#behind) return this.#frame(this.#g);
    const then = now - this.#behind, old = this.#kept?.reduce                                                  ((a, b) => (b.at <= then && (!a || b.at > a.at) ? b : a), null);
    if (old) this.#g.drawImage(old.canvas, 0, 0); else this.#dark();
  }
  /** The whole picture, or the part around a signer who is far away. Never cut to fill: that could cut off hands. */
  #frame(g                          ) {
    const v = this.video, c = this.#activeCut() ?? { x: 0, y: 0, w: 1, h: 1 }, sw = v.videoWidth * c.w, sh = v.videoHeight * c.h;
    if (v.readyState < 2 || !sw) return;
    const k = Math.min(VIDEO.width / sw, VIDEO.height / sh), w = sw * k, h = sh * k;
    g.fillStyle = "#000"; g.fillRect(0, 0, VIDEO.width, VIDEO.height);
    g.drawImage(v, v.videoWidth * c.x, v.videoHeight * c.y, sw, sh, (VIDEO.width - w) / 2, (VIDEO.height - h) / 2, w, h);
  }
}
