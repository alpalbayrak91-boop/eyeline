/**
 * The local gate: decides, on this device, when someone is facing the screen and when they
 * start and stop signing. It only sees points from face and hand models, never pixels.
 *
 * Head direction is not eye tracking.
 */
                                                           
                                                                   
                                                              
                                                            
/** All coordinates are 0..1 of the image. `luma` is mean brightness, 0..1. */
                                                                                                                                                                

                                                                             
                       
                                                      
                                                                                                                                                               
                                                                      
                                          

export const GATE = {
  maxYaw: 25, maxPitch: 20,
  facingOnMs: 400, facingOffMs: 700,
  raiseMs: 250,
  /** A raised hand may pause this long before the first sign. */
  enterMs: 1500,
  handsDownMs: 1200,
  /** Hands resting in view, for example clasped at the chest, also end a turn. */
  stillMs: 2000,
  resumeMs: 1500,
  maxSignMs: 45_000,
  /** With numbered choices open, a hand must keep moving this long before it counts as signing. */
  choiceMoveMs: 700,
  framingMs: 1000,
  /** Hands without a face: a head turned to the side looks the same for a moment, so wait longer. */
  noFaceMs: 3000,
  darkLuma: 0.12, closeFace: 0.5,
  /** The picture was still for this long: what moves next is a new movement. */
  quietMs: 200,
  /** We look back at most this far for the start of the movement. */
  lookBackMs: 1400,
  /** Face widths per second that count as moving. */
  moveSpeed: 0.6,
};

                                                                      

const area = (f      ) => f.box.w * f.box.h;
export const mainFace = (faces        )              => faces.reduce             ((a, b) => (!a || area(b) > area(a) ? b : a), null);

/** With two people in view, the one a person chose: the smaller or larger x of the camera image. */
                                  
const chosenFace = (faces        , side             )              =>
  side && faces.length > 1 ? faces.reduce((a, b) => ((side === "low") === (b.box.x < a.box.x) ? b : a)) : mainFace(faces);

/** Is this hand in the signing space, from above the head to the lower chest? */
export function inSigningSpace(hand       , face      )          {
  const { x, y, w, h } = face.box;
  const top = y - h * 0.9, bottom = y + h + h * 1.7;
  return hand.y >= top && hand.y <= bottom && Math.abs(hand.x - (x + w / 2)) <= w * 3.2;
}

export class Gate {
  #o = GATE;
  #facing = false;
  #changeSince                = null;
  #signing = false;
  #startedAt = 0;
  #manual = false;
  #handsSeen = false;
  #raisedSince                = null;
  #movingSince                = null;
  #emptySince                = null;
  #handsWereDown = false;
  #enteredAt = -Infinity;
  #lastMove = 0;
  #lastRaised = -Infinity;
  #lastStop = -Infinity;
  #prevHands          = [];
  #prevT = 0;
  #stillSince                = null;
  #onset = Infinity;
  #face              = null;
  #framing          = "ok";
  #framingNext          = "ok";
  #framingSince = 0;
  #side              = null;
  #aloneSince                = null;

  constructor(options                       = {}) { this.#o = { ...GATE, ...options }; }

  get facing() { return this.#facing; }
  get signing() { return this.#signing; }
  get framing() { return this.#framing; }
  /** A raised hand moved within the last moment. Numbers only count while this is false. */
  handMoving(t        ) { return t - this.#lastMove < 200; }

  /** A person pressed the button or the space bar. */
  manualStart(t        ) { this.#begin(t); this.#manual = true; this.#handsSeen = false; }
  manualStop(t        ) { this.#signing = false; this.#manual = false; this.#lastStop = t; this.#raisedSince = null; this.#movingSince = null; }
  /** Which of two people is signing. Forgotten once one person has been alone for a while. */
  chooseSide(side      ) { this.#side = side; this.#framingNext = "ok"; this.#framing = "ok"; }
  /** Facing set from outside the camera, so later camera samples start from the same state. */
  setFacing(facing         ) { this.#facing = facing; this.#changeSince = null; }
  /** Forget everything, for example when the camera is turned off. */
  reset() {
    this.#facing = false; this.#changeSince = null; this.#signing = false; this.#manual = false;
    this.#raisedSince = this.#movingSince = null; this.#lastStop = -Infinity; this.#prevHands = []; this.#face = null;
    this.#framing = this.#framingNext = "ok"; this.#side = null; this.#handsWereDown = false; this.#emptySince = null; this.#enteredAt = -Infinity; this.#lastRaised = -Infinity;
  }

  update(s        , ctx             )              {
    const out              = [];
    if (s.moved === false) { this.#stillSince ??= s.t; if (s.t - this.#stillSince >= this.#o.quietMs) this.#onset = Infinity; }
    else if (s.moved) { this.#stillSince = null; this.#onset = Math.min(this.#onset, s.t); }
    if (s.faces.length > 1) this.#aloneSince = null;
    else if (this.#side && s.t - (this.#aloneSince ??= s.t) > 5000) this.#side = null;
    const face = chosenFace(s.faces, this.#side);
    this.#updateFacing(s.t, face, out);
    this.#updateFraming(s, face, out);
    // Hands often cover the face while signing, so the last known face still defines the space.
    if (face) this.#face = face;
    const ref = face ?? (this.#signing ? this.#face : null);
    const raised = ref ? s.hands.map((h) => h.center).filter((p) => inSigningSpace(p, ref)) : [];
    this.#updateMotion(s.t, raised, ref);
    if (this.#signing) this.#maybeStop(s.t, raised.length > 0, out);
    else this.#maybeStart(s.t, raised.length > 0, ctx, out);
    return out;
  }

  #updateFacing(t        , face             , out             ) {
    const now = !!face && Math.abs(face.yaw) <= this.#o.maxYaw && Math.abs(face.pitch) <= this.#o.maxPitch;
    if (now === this.#facing) { this.#changeSince = null; return; }
    this.#changeSince ??= t;
    const wait = now ? this.#o.facingOnMs : this.#o.facingOffMs;
    if (t - this.#changeSince < wait) return;
    this.#facing = now;
    out.push({ type: "facing", facing: now, since: this.#changeSince });
    this.#changeSince = null;
  }

  #updateFraming(s        , face             , out             ) {
    let f          = "ok";
    if (s.luma !== undefined && s.luma < this.#o.darkLuma) f = "dark";
    else if (face && face.box.h > this.#o.closeFace) f = "too_close";
    else if (!face && s.hands.length && !this.#signing) f = "no_face";
    else if (face && !this.#side && s.faces.some((o) => o !== face && area(o) > area(face) * 0.6)) f = "two_people";
    if (f !== this.#framingNext) { this.#framingNext = f; this.#framingSince = s.t; }
    if (f !== this.#framing && s.t - this.#framingSince >= (f === "no_face" ? this.#o.noFaceMs : this.#o.framingMs)) {
      this.#framing = f;
      out.push({ type: "framing", framing: f });
    }
  }

  #updateMotion(t        , raised         , face             ) {
    const dt = t - this.#prevT;
    let moving = false;
    if (face && dt > 0 && dt < 500) {
      for (const p of raised) {
        const near = Math.min(...this.#prevHands.map((q) => Math.hypot(p.x - q.x, p.y - q.y)));
        if (near !== Infinity && near / face.box.w / (dt / 1000) > this.#o.moveSpeed) moving = true;
      }
    }
    // A hand counts as raised when the person was in view first without it. Someone who
    // arrives with folded arms has not raised a hand.
    const emptyFor = raised.length || !face ? 0 : t - (this.#emptySince ??= t);
    if (raised.length === 0 && emptyFor >= 300) this.#handsWereDown = true;
    const entered = raised.length > 0 && this.#handsWereDown;
    if (entered) { this.#enteredAt = t; this.#handsWereDown = false; }
    if (raised.length || !face) this.#emptySince = null;
    if (raised.length) this.#lastRaised = t;
    if (moving || entered) { this.#lastMove = t; this.#movingSince ??= t; }
    else if (t - this.#lastMove > 250) this.#movingSince = null;
    this.#prevHands = raised;
    this.#prevT = t;
  }

  #maybeStart(t        , raised         , ctx             , out             ) {
    if (!ctx.enabled || !raised || !this.#facing || this.#framing === "dark" || this.#framing === "too_close") { this.#raisedSince = null; return; }
    this.#raisedSince ??= t;
    if (t - this.#raisedSince < this.#o.raiseMs) return;
    const moving = this.#movingSince !== null;
    const go = ctx.choiceOpen ? moving && t - this.#movingSince  >= this.#o.choiceMoveMs : moving || t - this.#enteredAt <= this.#o.enterMs;
    if (!go) return;
    const resumed = t - this.#lastStop <= this.#o.resumeMs;
    // A hand that was up for long before it moved started when it moved.
    const seen = Math.max(this.#raisedSince, (this.#movingSince ?? t) - this.#o.raiseMs), since = Math.max(Math.min(seen, this.#onset), t - this.#o.lookBackMs);
    this.#begin(t);
    this.#handsSeen = true;
    out.push({ type: "sign-start", resumed, since });
  }

  #maybeStop(t        , raised         , out             ) {
    if (raised) this.#handsSeen = true;
    let reason                                             = null;
    if (t - this.#startedAt >= this.#o.maxSignMs) reason = "too_long";
    // After a manual start with no hands found yet, only the person ends the turn.
    else if (this.#manual && !this.#handsSeen) return;
    else if (!raised && t - Math.max(this.#lastRaised, this.#startedAt) >= this.#o.handsDownMs) reason = "hands_down";
    else if (raised && t - Math.max(this.#lastMove, this.#startedAt) >= this.#o.stillMs) reason = "still";
    if (!reason) return;
    this.manualStop(t);
    out.push({ type: "sign-stop", reason });
  }

  #begin(t        ) { this.#signing = true; this.#manual = false; this.#startedAt = t; this.#lastMove = t; this.#raisedSince = null; }
}
