import { ADMIT_SLOW_MS, FINAL_TIMEOUT_MS, SAY_MAX_CHARS, UNMUTE_TAIL_MS, VIDEO } from "../../supabase/functions/_shared/assumptions.js";
                                                                   
import { ChannelError } from "../channel/channel.js";
                                                          
import { ARRIVED_BELOW, LEAD_MS, MOST_BEHIND_MS, PREROLL_FRAMES, UNSURE_BELOW } from "../channel/live.js";
import { DANA } from "../channel/script.js";
import { SENTENCES } from "../config/sentences.js";
import { Attention, ATTENTION_DEFAULTS, wordCount } from "../core/attention.js";
                                              
import { isOwnEcho } from "../core/echo.js";
import { countFingers, FingerHold } from "../core/fingers.js";
import { Gate, GATE,                           } from "../core/gate.js";
import * as H from "../core/household.js";
                                                                 
                                             
import { limitNotice, notLonger } from "./limits.js";
import { clipOffset, entries, playFrom, recall, shortlist,             } from "../core/memory.js";
import { canStartTurn, FRAME_WORDS, frameStatus, INITIAL, mayRecord, mayStream, reduce, TIMER_WORDS,                                          } from "../core/machine.js";
import { sentence, statement } from "../core/speech.js";
import { rebuild, suggestItems } from "./repair.js";
import { candidates, questionFor } from "../core/that.js";
import { FRAMING_TEXT, isAsking,                                                               } from "./cards.js";
import { ApiFailure,                                                                                                                     } from "./ports.js";

export const TIMES = {
  tick: 200, doneMs: 2000, captionsMs: 180_000, beatMs: 10_000, guideWaitMs: 8000,
  unmuteTail: UNMUTE_TAIL_MS, finalTimeout: FINAL_TIMEOUT_MS, admitSlow: ADMIT_SLOW_MS, housemateWindow: 6000,
  /** One clip has to be uploaded and read before its text comes back. */
  clipTimeout: 120_000, guideQuietMs: 4000, busyMs: 10_000, idleMs: 60_000, lineMs: 8000, heardMs: 4000, hiddenMs: 15_000,
  /** Final words that take longer than this after the hands went down count as slow. */
  slowFinalMs: 3000,
}         ;

                       
                                                                                                           
                                                           
                            
                                                                                           
                                     
                                                               
                         
                                         
                     
                                                               
                      
                                                                   
                          
                                                                                               
                           
                       
 

                       
                            
                                              
                      
                     
               
                     
                    
                
                                                                                                                  
                    
                                                                       
                    
                   
                         
                                                                                                                                                   
                                                                                              
                                                         
                       
                  
                                                   
                               
                                  
                                                    
                                                                       
                                                        
                                                                                                                   
                   
                                                         
                
              
 

/**
 * The guided visit: a line waits, its answer is said out loud, and then, as an extra, a note. Every step has a card
 * with a way on, whatever was read.
 */
                                                                                                                    
/** A reading that waits for "That is right", with its recording. Nothing is saved until then. */
                                                                                            
                                                                                   
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     

const NO_ANSWER = "Sign-Speak did not answer in time", NO_ANSWER_WHY = "That is the service or the network, not your signing. Try once more, type, or watch the recorded session.";
const LOST = "Some of your picture did not arrive";
const IN_LINE = "All live places are in use";
const SIGN_AGAIN         = { id: "sign_again", label: "Sign it again", first: true };
const AGAIN_1         = { ...SIGN_AGAIN, n: 1 };
const END_GUIDE         = { id: "end_guide", label: "End the tour" };
const SKIP         = { id: "close", label: "Skip" };
const TYPE_IT         = { id: "type", label: "Type it" };
const CLOSE         = { id: "close", label: "Close" };
const CANCEL         = { id: "cancel", label: "Cancel" };
const LEAVE_NOTE         = { id: "leave_note", label: "Leave a note" };
/** Said above the card of a step: which of the two things it belongs to, or that it is an extra. */
export const TOUR = { wait: "1 of 2. What is said while you look away can wait for you", answer: "2 of 2. You answer in ASL, the screen says it out loud", note: "One more thing" }         ;
const LOADING = "One moment";
const CLIPS         = { id: "clip_mode", label: "Use short clips instead" };
const OWN_KEY         = { id: "own_key", label: "Use my own Sign-Speak key" };

/** Waits for an answer event, or for a second. */
class Acks {
  #waiting = new Map                        ();
  wait(type        , clock       ) { return new Promise      ((ok) => { this.#waiting.set(type, [...(this.#waiting.get(type) ?? []), ok]); clock.after(1000, ok); }); }
  done(type        ) { const all = this.#waiting.get(type) ?? []; this.#waiting.delete(type); for (const ok of all) ok(); }
}

export class Controller {
  #d      ;
  #facts = INITIAL;
  #phase                = "consent";
  #card              = null;
  #lines         = [];
  #household = H.EMPTY;
  #attention = new Attention();
  #gate = new Gate();
  #hold = new FingerHold();
  #holdView               = null;
  #listeners = new Set                   ();
  #channel                 = null;
  #offChannel             = () => {};
  #grant                      = null;
  #leaseEndsAt = 0;
  #inputSeconds = 0;
  #queue                = null;
  #turn              = null;
  #partial = "";
  #misses = 0;
  #undo                                                           = [];
  #batch                                                                                                                                                                         = null;
  /** The recording of the newest signed sentence. Only a note keeps it; otherwise it goes with the next sentence. */
  #fresh               = null;
  #fixing                                                                  = null;
  #heardNow                                                                = null;
  #fingers = false;
  /** We gave the live place back because nobody used it. The next thing anyone does asks for one again. */
  #released = false;
  /** The hand and face models gave a first answer. */
  #sampled = false;
  #lastActive = 0;
  #captionsEnd = 0;
  #housemateUntil = 0;
  #housematePlaying = false;
  #asrOn = false;
  #speakingText = "";
  #lastSpeech                                           = null;
  #shownHeld = "";
  #dueSeen = new Set        ();
  #guide            = "off";
  #quietSince = 0;
  #answerTo = "";
  #holdAway = false;
  #doubt               = null;
  /** Goes up when things are erased. Work that began before may not write afterwards. */
  #epoch = 0;
  /** Sentences in a row whose words came late or not at all. */
  #slowTurns = 0;
  #busyTries = 0;
  #retried = false;
  #session = 0;
  #seq = 0;
  #sessionOptions                                       = {};
  #cancelDone = () => {};
  #cancelTick = () => {};

  constructor(deps      ) { this.#d = deps; }

  // ---- outside world ----

  subscribe(cb                   ) { this.#listeners.add(cb); cb(this.view()); return () => { this.#listeners.delete(cb); }; }

  view()       {
    const now = this.#d.clock.now();
    const status = frameStatus(this.#facts);
    const held = this.#attention.held();
    let word = FRAME_WORDS[status];
    if (status === "speaking") word = `Speaking: "${this.#speakingText}"`;
    if (status === "waiting_line" && !this.#facts.held) word = TIMER_WORDS;
    if (status === "off" && this.#facts.camera) word = "Paused";
    if (status === "watching" && this.#slow) word = "Ready. Press Sign, then go ahead";
    if (status === "away" && !this.#sampled) word = "Loading. Press Sign to start now";
    if (status === "reading" && this.#facts.turn === "reading" && this.#grant?.transport === "clip") word = "Reading your clip. This is slower";
    else if (status === "reading" && this.#turn && !this.#turn.active && this.#turn.stoppedAt && now - this.#turn.stoppedAt > TIMES.slowFinalMs) word = "Reading. Sign-Speak is slow right now";
    if (status === "connecting" && this.#queue) word = `Connecting. You are number ${this.#queue}`;
    return {
      phase: this.#phase, transport: this.#grant?.transport ?? null, status, statusWord: word, facts: this.#facts, streaming: mayStream(this.#facts),
      card: this.#card, lines: this.#lines, heldIds: held.map((l) => l.id), holdAway: this.#holdAway, guide: this.#guide, household: this.#household,
      captions: { on: this.#captionsEnd > 0, remainingMs: Math.max(0, this.#captionsEnd - now), dana: this.#housematePlaying && this.#asrOn && !this.#captionsEnd ? { remainingMs: this.#housemateUntil === Infinity ? null : Math.max(0, this.#housemateUntil - now) } : null },
      serviceSlow: this.#slowTurns >= 2,
      partial: this.#partial, hold: this.#holdView, queuePosition: this.#queue,
      leaseRemainingMs: this.#leaseEndsAt ? Math.max(0, this.#leaseEndsAt - now) : null,
      undoable: this.#undo.map(({ id, lineId }) => ({ id, lineId })), now,
      heard: this.#heardNow && this.#heardNow.until > now ? { text: this.#heardNow.text, lineId: this.#heardNow.lineId } : null, fingers: this.#fingers, full: this.#full,
    };
  }

  /** For server calls made on this session's behalf. */
  get leaseId()                { return this.#grant?.leaseId || null; }

  /** A signed note's own video, or the newest sentence's. */
  async clip(id        )                       {
    if (this.#fresh?.lineId === id) return (await this.#fresh.clip)?.blob ?? null;
    return (await this.#d.store.getClip(id).catch(() => null))?.blob ?? null;
  }

  /** After consent. `camera: false` starts without a camera; typing always works. */
  async start(o                                                                        ) {
    if (this.#phase === "home") return;
    this.#phase = "home";
    this.#sessionOptions = { code: o.code, scenario: o.scenario };
    const saved = await this.#d.store.load().catch(() => null);
    if (saved) { this.#lines = saved.lines; this.#household = saved.household; this.#holdAway = !!saved.holdAway; }
    this.#tick();
    if (o.camera) await this.#cameraOn();
    // Someone who comes back to a home with lines in it goes straight there; the tour is in the menu.
    if (o.guide && !this.#lines.length) this.#guide = "hold";
    await this.connect();
  }

  async connect() {
    if (this.#channel) await this.#hangUp();
    const mine = ++this.#session;
    this.#released = false;
    this.#set({ type: "connect" });
    this.#touch();
    if (this.#card?.options.some((o) => o.id === "reconnect")) this.#show(null);
    try {
      const grant = await this.#place(mine);
      if (!grant) return;
      if (mine !== this.#session) { void this.#d.api.end(grant.leaseId).catch(() => {}); return; }
      this.#grant = grant;
      this.#leaseEndsAt = grant.leaseId ? this.#d.clock.now() + grant.leaseSeconds * 1000 : 0;
      this.#inputSeconds = 0;
      const ch = this.#d.openChannel(grant);
      this.#channel = ch;
      this.#offChannel = ch.onEvent((e) => { if (mine === this.#session) this.#onEvent(e); });
      this.#d.clock.after(TIMES.admitSlow, () => {
        if (mine === this.#session && this.#facts.conn === "connecting" && !this.#card) this.#notice("Still connecting", "You can wait, sign in short clips, or type.", "plain", [...this.#clipOption(), TYPE_IT, CLOSE]);
      });
      if (grant.leaseId) this.#beatLater(mine);
      await ch.open();
    } catch (e) {
      if (mine === this.#session) { const known = e instanceof ApiFailure || e instanceof ChannelError; this.#failed(known ? e.code : "network", known ? e.retryMs : null, known ? e.status : 0, e instanceof ApiFailure ? e.reason : null); }
    }
    this.#changed();
  }

  /** Both live places taken: stand in our own line and ask again until one is free. */
  async #place(mine        )                               {
    for (let ticket = this.#ticket; ; ) {
      try {
        const grant = await this.#d.api.session({ ...this.#sessionOptions, wait: true, ticket });
        this.#queue = null; this.#ticket = undefined;
        if (this.#card?.kind === "notice" && this.#card.title === IN_LINE) this.#show(null);
        return grant;
      } catch (e) {
        if (!(e instanceof ApiFailure) || !e.line || mine !== this.#session) throw e;
        // Nobody stands and waits: with a camera, signing goes on in short clips, and "Try to go live" stays on the screen.
        if (this.#d.openClips && this.#facts.camera) { this.#ticket = e.line.ticket; await this.useClips(true); return null; }
        const { position, waitMs } = e.line, first = !ticket, minutes = Math.max(1, Math.ceil(waitMs / 60_000));
        ticket = e.line.ticket; this.#queue = position;
        const body = `You are number ${position}. A place opens in ${minutes} ${minutes === 1 ? "minute" : "minutes"} at the latest. I connect by myself.`;
        if (first && !isAsking(this.#card)) this.#notice(IN_LINE, body, "plain", [...this.#clipOption(), TYPE_IT, ...this.#watchOption(), CLOSE]);
        else if (this.#card?.kind === "notice" && this.#card.title === IN_LINE) this.#card = { ...this.#card, body };
        this.#changed();
        await new Promise      ((ok) => { this.#d.clock.after(TIMES.lineMs, ok); });
        if (mine !== this.#session) return null;
      }
    }
  }

  /** Short clips: no live place, so no captions and no interim text. Slower. */
  async useClips(full = false) {
    if (!this.#d.openClips) return;
    this.#full = full;
    await this.#hangUp();
    const mine = this.#session;
    this.#set({ type: "connect" });
    this.#show(null);
    this.#grant = { transport: "clip", leaseId: "", leaseSeconds: 0 };
    const ch = (this.#channel = this.#d.openClips());
    this.#offChannel = ch.onEvent((e) => { if (mine === this.#session) this.#onEvent(e); });
    await ch.open();
    this.#changed();
  }
  /** Short clips because both live places were taken, not because someone chose them. */
  #full = false;
  /** Our place in the line, kept while short clips are used. */
  #ticket                    ;
  #watchOption()           { return this.#d.watch ? [{ id: "recorded", label: "Watch a recorded session" }] : []; }
  #clipOption()           { return this.#d.openClips && this.#facts.camera ? [CLIPS] : []; }

  /** One camera frame's worth of points, from the on-device models. */
  onSample(s        , aspect = 4 / 3) {
    if (!this.#facts.camera) return;
    this.#sees();
    const asking = isAsking(this.#card);
    const enabled = canStartTurn(this.#facts) && !(this.#card?.kind === "type");
    if (this.#released && s.hands.length && this.#facts.facing) void this.connect();
    for (const e of this.#gate.update(s, { choiceOpen: asking, enabled })) {
      if (e.type === "facing") this.#onFacing(e.facing, e.since);
      else if (e.type === "sign-start") this.startTurn(true, "utterance", e.since);
      else if (e.type === "sign-stop") this.stopTurn(true);
      else this.#onFraming(e.framing);
    }
    let hold               = null;
    if (this.#fingers && asking && this.#facts.facing && this.#facts.turn === "none") {
      const counts = s.hands.map((h) => (h.landmarks ? countFingers(h.landmarks, aspect) : null)).filter((c) => c !== null);
      const n = counts.length === 1 && !this.#gate.handMoving(s.t) && this.#card .options.some((o) => o.n === counts[0]) ? counts[0] : null;
      const r = this.#hold.update(n, s.t);
      if (r.value) hold = { value: r.value, progress: r.progress };
      if (r.chosen) { this.#input({ type: "call", name: "choose", args: [r.chosen] }); this.choose(r.chosen); }
    } else this.#hold.reset();
    if (JSON.stringify(hold) !== JSON.stringify(this.#holdView)) { this.#holdView = hold; this.#changed(); }
  }

  /** The first picture was looked at. A step that needs the direction of the face waits for this. */
  #sees() {
    if (this.#sampled) return;
    this.#sampled = true;
    if (this.#guide === "turn_away" && this.#card?.kind === "notice" && this.#card.title === LOADING) { this.#show(null); this.#guideCard(); }
  }

  /** This device is too slow to notice raised hands in time: the page asks for the button instead. */
  setSlow(on         ) { this.#slow = on; this.#changed(); }
  #slow = false;

  /** Facing without a camera model: the mock panel and tests. */
  setFacing(facing         , lateMs = 0) { this.#sees(); if (this.#facts.camera && facing !== this.#facts.facing) { this.#gate.setFacing(facing); this.#onFacing(facing, this.#d.clock.now() - lateMs); } }

  /** The person's own choice. Off, a line said behind them goes by like any caption. */
  setHoldAway(on         ) {
    this.#touch();
    this.#holdAway = on;
    if (!on) this.#attention.clear();
    this.#write(() => this.#d.store.putHoldAway(on));
    if (!on && this.#card?.kind === "held" && this.#card.away) this.#show(null);
    this.#syncHeld(); this.#changed();
  }

  setFingers(on         ) { this.#fingers = on; this.#hold.reset(); this.#holdView = null; this.#changed(); }

  /** Button or space bar. */
  toggleTurn() { if (this.#facts.turn === "starting" || this.#facts.turn === "signing") this.stopTurn(); else this.startTurn(); }

  startTurn(fromGate = false, purpose                  = "utterance", since         ) {
    // The hands came up again before the last pictures were out: the same sentence simply goes on.
    if (this.#turn?.ending) { this.#turn.ending(); this.#turn.ending = null; if (!fromGate) this.#gate.manualStart(this.#d.clock.now()); return; }
    if (this.#guide === "note" && purpose === "utterance" && !isAsking(this.#card)) purpose = "note"; // the step asks for a note
    if (!canStartTurn(this.#facts) || !this.#channel) {
      if (!fromGate && this.#facts.conn === "ready" && !this.#facts.camera) this.#notice("The camera is off", "Turn it on to sign, or type instead.", "plain", [{ id: "camera_on", label: "Turn camera on" }, TYPE_IT]);
      return;
    }
    const now = this.#d.clock.now();
    this.#touch(); if (fromGate) this.#input({ type: "call", name: "startTurn", args: [] });
    if (!fromGate) this.#gate.manualStart(now);
    // A start while the last part is still being read continues the same sentence.
    if (this.#turn) {
      const t = this.#turn;
      t.active = true; t.cancelTimeout();
      // Except after typing: that sentence is over, and this one is new.
      if (t.replaced) Object.assign(t, { replaced: false, purpose, texts: [], segments: [], confidence: null, skip: t.awaiting });
    }
    else this.#turn = { purpose, confidence: null, signedMs: 0, partAt: now, countedFrom: this.#inputSeconds, behind: 0, shown: 0, ending: null, slrAt: 0, shifts: [], texts: [], awaiting: 0, active: true, stoppedAt: 0, startedAt: now, segments: [], openIds: this.#card?.kind === "held" ? this.#card.lineIds : [], cancelTimeout: () => {} };
    this.#doubt = null;
    const dark = !mayStream(this.#facts), resumed = this.#facts.turn === "reading";
    if (dark && since !== undefined && this.#grant?.transport === "webrtc") this.#turn.behind = Math.min(MOST_BEHIND_MS, Math.max(0, now - since) + LEAD_MS);
    this.#set({ type: "turn_start" });
    if (!resumed || this.#grant?.transport === "clip") this.#d.media.clipBegin();
    const t = this.#turn , ch = this.#channel;
    t.partAt = now; if (!t.slrAt) t.shown = t.behind;
    ch.send({ type: "slr.start", preroll_frames: PREROLL_FRAMES });
    this.#changed();
  }

  stopTurn(fromGate = false) {
    const t = this.#turn;
    if (!t?.active || t.ending || !this.#channel) return;
    // The outgoing picture still runs behind: let the last signs out first. After hands went down most of that time is over.
    const late = Math.max(0, t.behind - (fromGate ? GATE.handsDownMs - 100 : 0));
    if (!fromGate) this.#gate.manualStop(this.#d.clock.now());
    if (late) t.ending = this.#d.clock.after(late, () => { t.ending = null; if (this.#turn === t) this.#endPart(t, fromGate); });
    else this.#endPart(t, fromGate);
    this.#changed();
  }
  #endPart(t      , fromGate         ) {
    if (!this.#channel) return;
    const now = this.#d.clock.now();
    this.#touch(); if (fromGate) this.#input({ type: "call", name: "stopTurn", args: [] });
    t.active = false; t.awaiting++; t.stoppedAt = now; t.signedMs += now - t.partAt;
    this.#channel.send({ type: "slr.stop" });
    this.#set({ type: "turn_stop" });
    t.cancelTimeout = this.#d.clock.after(this.#grant?.transport === "clip" ? TIMES.clipTimeout : TIMES.finalTimeout, () => { if (this.#turn === t && !t.active) { t.unanswered = t.awaiting > 0; t.awaiting = 0; this.#finishTurn(t); } });
    this.#changed();
  }

  /** Typed text takes the same path as signed text. */
  async submitTyped(text        ) {
    const card = this.#card;
    const t = text.trim();
    if (!t) return;
    this.#touch();
    if (this.#guide === "answer") this.#guide = "answered";
    // Typed while a signed sentence is still signed or read: the typed words count. The turn stays until its answer is in, so that the answer is not taken for the next one.
    if (this.#turn) { this.stopTurn(); this.#turn.replaced = true; }
    // Typed in place of a reading that was wrong: the words are corrected, the signer's video stays with them.
    const d = card?.kind === "type" && !this.#fixing ? this.#doubt : null;
    await this.#take(card?.kind === "type" ? card.purpose : "utterance", t, d?.turn ?? null, d ?? undefined);
  }

  /** Words arrived, signed or typed. `turn` is null for typed words, which have no video. */
  async #take(purpose         , text        , turn             , doubt        ) {
    const checked = !turn || !!doubt;
    this.#doubt = null;
    if (purpose === "message") return this.#newMessage(text);
    if (purpose === "part") return this.#fixPart(text, checked);
    const line = this.#addLine({ kind: "signed", text, speaker: null, ...(turn ? { segments: turn.segments, at: turn.startedAt } : {}) });
    this.#fresh = null;
    if (turn) this.#record(line, turn, doubt?.raw);
    if (purpose === "note") {
      const words = statement(text.replace(/^(?:please )?(?:remember|note)(?: that)?[:, ]+/i, ""));
      this.#batch = { text, line, openIds: [], undoIds: [], checked };
      return this.#carryOut(line, { actions: [{ type: "note.save", args: { text: sentence(words) }, refs: [], quote: text }], clarify: null });
    }
    await this.#understand(line, turn?.openIds ?? [], undefined, checked);
  }

  /** Ends this sentence's recording and works out where in it the signing is. */
  #record(line      , t      , taken = this.#d.media.clipTake()) {
    const fresh        = { lineId: line.id, ref: null, clip: taken.then((raw) => {
      if (!raw) return null;
      const preroll = this.#grant?.transport === "clip" ? 0 : PREROLL_FRAMES / VIDEO.fps;
      const offsetSec = clipOffset((t.slrAt || t.startedAt) - t.shown, raw.recordedAt, preroll), endSec = (t.stoppedAt - raw.recordedAt) / 1000 + 0.5;
      this.#patchLine(line.id, { offsetSec, endSec });
      fresh.ref = { id: line.id, from: playFrom({ ...line, offsetSec }), to: endSec };
      if (this.#card?.kind === "act" && this.#card.lineId === line.id) { this.#card = { ...this.#card, clip: fresh.ref }; this.#changed(); }
      return { id: line.id, blob: raw.blob, at: line.at };
    }).catch(() => null) };
    this.#fresh = fresh;
  }
  #pendingPerson                = null;
  /** Replaces the words of a message. It still needs an approval. */
  #newMessage(t        ) {
    const line = this.#batch?.line ?? this.#addLine({ kind: "signed", text: t, speaker: null });
    this.#showAct(line, [this.#messageWill({ type: "tell", args: { person: this.#pendingPerson, message: sentence(t, /\?$/.test(t) ? "?" : ".") }, refs: [], quote: t })]);
  }

  /** 1, 2 or 3: fingers, number keys. */
  choose(n        ) { const o = this.#card?.options.find((x) => x.n === n); if (o) this.pick(o.id); }

  /** Any button on the open card. */
  pick(id        ) {
    const card = this.#card;
    if (!card || !card.options.some((o) => o.id === id)) return;
    this.#hold.reset();
    this.#touch();
    if (this.#released && id !== "reconnect" && id !== "housemate") void this.connect();
    const [verb, arg] = id.split(/:(.*)/s);
    switch (verb) {
      case "close": case "cancel":
        if (card.kind === "act") this.#settle(card, "not_said");
        if (card.kind === "type" && card.purpose === "message" && this.#batch) this.#patchLine(this.#batch.line.id, { note: this.#lines.find((l) => l.id === this.#batch .line.id)?.note ?? "Not said" });
        if (card.kind === "held") for (const l of card.lineIds) this.#attention.dismiss(l);
        // Nothing was changed after all: back to the card the part belongs to.
        if (this.#fixing && card.kind === "type" && card.purpose === "part") { this.#show(this.#fixing.card); this.#fixing = null; break; }
        this.#skipStep(card); this.#doubt = null;
        this.#show(null); this.#syncHeld(); this.#guideCard(); break;
      case "end_guide": this.#guide = "off"; this.#show(null); this.#syncHeld(); break;
      case "hold_on": this.setHoldAway(true); this.#guide = "turn_away"; this.#show(null); this.#guideCard(); break;
      case "hold_no": this.#guide = "turn_away"; this.#show(null); this.#guideCard(); break;
      case "use_it": { const d = this.#doubt; if (d) { this.#misses = 0; this.#show(null); void this.#take(d.purpose, d.text, d.turn, d); } break; }
      case "save_note": if (card.kind === "act") void this.#keepPending(card); break;
      case "leave_note": this.leaveNote(); break;
      case "keep_note": { const b = this.#batch; if (b) b.checked = true; if (b) void this.#carryOut(b.line, { actions: [{ type: "note.save", args: { text: sentence(b.text) }, refs: [], quote: b.text }], clarify: null }); break; }
      case "look_up": { const b = this.#batch; if (b) void this.#answer(b.text, b.line); break; }
      case "recall": { const l = this.#lines.find((x) => x.id === arg); if (l) this.#showPlayback(l, this.#asked); break; }
      case "not_this": if (card.kind === "playback") this.#offerOthers(card.query, card.lineId); break;
      case "delete_note": if (card.kind === "playback") { this.#dropNote(card.lineId); this.#show(null); } break;
      case "ask_aloud": { const b = this.#batch; if (b) this.#showAct(b.line, [this.#messageWill({ type: "ask_person", args: { person: null, message: sentence(b.text, "?") }, refs: [], quote: b.text })]); break; }
      case "part": void this.#fixPart(arg, true); break;
      case "recorded": this.#d.watch?.(); break;
      case "own_key": this.#d.useKey?.(); break;
      case "clip_mode": void this.useClips(); break;
      case "side": this.#gate.chooseSide(arg === "low" ? "low" : "high"); this.#show(null); this.#syncHeld(); break;
      case "show_all": if (card.kind === "held") this.#show({ ...card, showAll: true, options: card.options.filter((o) => o.id !== id) }); break;
      case "say": {
        if (card.kind !== "act") break;
        const w = card.will.find((x) => x.status === "confirm"), text = arg !== undefined ? w?.either?.[Number(arg)] : undefined;
        const line = this.#lines.find((l) => l.id === card.lineId);
        // Two sentences were offered: the press says which one, and approves exactly that text.
        if (text && w && line) this.#showAct(line, card.will.map((x) => (x === w ? { ...w, either: undefined, message: text } : x)), card.that?.lineId);
        void this.#speakPending(this.#card ); break;
      }
      case "say_text": { const b = this.#batch; this.#misses = 0; if (b) { const w = this.#messageWill({ type: "tell", args: { person: null, message: sentence(b.text) }, refs: [], quote: b.text }); this.#showAct(b.line, [w]); void this.#speakPending(this.#card ); } break; }
      case "change": {
        const w = card.kind === "act" ? card.will.find((x) => x.status === "confirm") : undefined;
        if (!w) break;
        if (w.note) { this.fix(w.id); break; }
        this.#pendingPerson = w.person ?? null;
        this.#show({ kind: "type", id: this.#id(), title: "Change the message, or sign it again", value: w.message ?? w.either?.[1] ?? "", purpose: "message", options: [SIGN_AGAIN, CANCEL] });
        break;
      }
      case "correct": this.#pendingPerson = (card.kind === "act" && card.will.find((w) => w.status === "said")?.person) || null; this.#show({ kind: "type", id: this.#id(), title: "Say a correction", value: "", purpose: "message", options: [SIGN_AGAIN, CANCEL] }); break;
      case "line": void this.#rebind(arg); break;
      case "sign_again": { const purpose = card.kind === "type" ? card.purpose : (this.#doubt?.purpose ?? "utterance"); this.#doubt = null; this.#show(null); this.startTurn(false, purpose); break; }
      case "type": this.openTyping(this.#doubt?.purpose, this.#doubt?.text); break;
      case "camera_on": this.#show(null); void this.setCamera(true); break;
      case "captions_yes": this.#show(null); void this.#captionsOn(); break;
      case "erase_yes": void this.eraseAll(); break;
      case "reconnect": this.#show(null); this.#retried = false; void this.connect(); break;
      case "housemate": void this.#playHousemate(true); break;
      case "timer_ok": this.#setHousehold({ ...this.#household, timers: this.#household.timers.filter((t) => !this.#dueSeen.has(t.id)) }); this.#set({ type: "timer_due", on: false }); this.#show(null); break;
    }
    this.#changed();
  }

  openTyping(purpose          = "utterance", /** Words that were read and only need a correction. */ value = "") { this.#show({ kind: "type", id: this.#id(), title: value ? "Correct what I read" : "Type it", value, purpose, options: [CANCEL] }); this.#changed(); }

  /** The guided visit from its start, at any time. */
  startTour() { this.#touch(); this.#guide = "hold"; this.#show(null); this.#guideCard(); this.#changed(); }

  /** The next words, signed or typed, become a note as they are. */
  leaveNote() {
    if (canStartTurn(this.#facts) && this.#channel) { this.#show(null); this.startTurn(false, "note"); }
    else this.#show({ kind: "type", id: this.#id(), title: "Type your note", value: "", purpose: "note", options: [CANCEL] });
    this.#changed();
  }

  /** "Hear Dana" at any time, always marked as simulated. */
  hearDana() { if (this.#released || this.#facts.conn === "ready" && this.#grant?.transport !== "clip") { this.#touch(); void this.#playHousemate(true); } }

  /** Tapping the "that" chip. */
  changeThat() {
    if (this.#card?.kind !== "act" || !this.#card.that) return;
    this.#askWhichLine(candidates(this.#lines, this.#d.clock.now()).slice(0, 3).map((l) => l.id), this.#card.readText);
    this.#changed();
  }

  undoLast(id         ) {
    const i = id ? this.#undo.findIndex((u) => u.id === id) : this.#undo.length - 1;
    if (i < 0) return false;
    const [u] = this.#undo.splice(i, 1);
    u.run();
    if (this.#card?.kind === "act") this.#show({ ...this.#card, will: this.#card.will.map((w) => (w.undoId === u.id ? { ...w, status: "undone", undoId: undefined } : w)) });
    const line = this.#lines.find((l) => l.id === u.lineId);
    if (line) this.#patchLine(line.id, { note: "Undone" });
    this.#changed();
    return true;
  }

  /** One action was wrong, the rest was right: ask again for that part only. */
  fix(willId        ) {
    const card = this.#card, w = card?.kind === "act" ? card.will.find((x) => x.id === willId) : undefined;
    if (card?.kind !== "act" || !w?.action || !w.fixable) return;
    this.#touch();
    const title = { "list.add": "What should go on the list?", "list.remove": "What should come off the list?", "timer.set": "How long?", "timer.adjust": "How much time?", "note.save": "What should the note say?" }[w.action.type              ] ?? "What should it be?";
    const options = w.action.type === "list.add" ? suggestItems(w.action.args.items, this.#household.list.map((i) => i.text), this.#lines).map((text, i)         => ({ id: `part:${text}`, label: text, n: (i + 1)              })) : [];
    // Opening the field replaces the card, which would close the sentence; keep it for afterwards.
    this.#show({ kind: "type", id: this.#id(), title, quote: "Only this part changes.", value: w.note ?? "", purpose: "part", options: [...options, SIGN_AGAIN, CANCEL] });
    this.#fixing = { card, willId };
    this.#changed();
  }
  async #fixPart(text        , checked         ) {
    const f = this.#fixing;
    const w = f?.card.will.find((x) => x.id === f.willId), line = this.#lines.find((l) => l.id === f?.card.lineId);
    if (!f || !w?.action || !line) return;
    const next = rebuild(w.action, text, line.text, this.#lines);
    if (!next) return this.#unread({ kind: "type", id: this.#id(), title: "I didn't get that part. Type it", value: text, purpose: "part", options: [CANCEL] });
    this.#fixing = null; this.#misses = 0;
    if (w.undoId) this.undoLast(w.undoId);
    this.#batch = { text: line.text, line, openIds: [], undoIds: f.card.will.flatMap((x) => (x.undoId && x !== w ? [x.undoId] : [])), checked };
    const done = await this.#do(next, line);
    this.#showAct(line, f.card.will.map((x) => (x === w ? done : x)), f.card.that?.lineId);
  }

  async setCamera(on         ) { if (on) await this.#cameraOn(); else this.#cameraOff(); this.#changed(); }

  /** Opens the consent question, or turns captions off straight away. */
  toggleCaptions() {
    this.#touch();
    if (this.#grant?.transport === "clip") return this.#notice("Captions need a live place", "Short clips read signing only.", "plain", [{ id: "reconnect", label: "Try to go live" }, CLOSE]);
    if (this.#captionsEnd) return this.captionsOff();
    this.#show({ kind: "choice", id: this.#id(), title: "Everyone in the room will be transcribed.", body: `Their speech goes to Sign-Speak, which may keep it and train its AI with it. Turn this on only if everyone here has agreed.`, options: [{ id: "captions_yes", label: "Everyone has agreed. Turn on", n: 1 }, { id: "close", label: "Not now", n: 2 }] });
    this.#changed();
  }
  captionsOff() { this.#captionsEnd = 0; this.#d.media.stopMic(); this.#syncAsr(); this.#changed(); }
  extendCaptions() { this.#touch(); if (this.#captionsEnd) { this.#captionsEnd = this.#d.clock.now() + TIMES.captionsMs; this.#changed(); } }

  /** Four more minutes when nobody is waiting. The server decides. */
  async keepGoing() {
    this.#touch();
    const g = this.#grant, before = this.#leaseEndsAt;
    if (!g?.leaseId) return;
    const r = await this.#d.api.beat({ leaseId: g.leaseId, callId: this.#channel?.callId() ?? null, inputSeconds: this.#inputSeconds, extend: true }).catch(() => null);
    if (g !== this.#grant) return;
    if (r) this.#leaseEndsAt = this.#d.clock.now() + r.remainingSeconds * 1000;
    if (this.#leaseEndsAt < before + 5000 && !isAsking(this.#card)) this.#notice("This turn can't be longer right now", notLonger(r?.notExtended ?? null, this.#d.clock.now()), "plain", [CLOSE]);
    this.#changed();
  }

  addListItem(text        ) { this.#apply(H.addItems(this.#household, [{ id: this.#id(), text: text.trim() }], this.#d.clock.now()), null); this.#changed(); }
  removeListItem(text        ) { const c = H.removeItem(this.#household, text); if (c) this.#apply(c, null); this.#changed(); }
  addTimer(ms        ) { this.#apply(H.setTimer(this.#household, this.#id(), ms, "", this.#d.clock.now()), null); this.#changed(); }
  cancelTimer(id        ) { this.#setHousehold({ ...this.#household, timers: this.#household.timers.filter((t) => t.id !== id) }); this.#changed(); }

  openHeld() { const ids = this.#attention.held().map((l) => l.id); if (ids.length) { this.#showHeld(ids); this.#changed(); } }

  askErase() {
    this.#show({ kind: "choice", id: this.#id(), title: "Erase all notes, videos and captions from this browser?", body: "Data already sent to Sign-Speak is not erased by this.", options: [{ id: "erase_yes", label: "Erase all", n: 1 }, { id: "close", label: "Keep everything", n: 2 }] });
    this.#changed();
  }

  /** One press, no question: the log, the notes and their videos are gone. List, timers and the call stay. */
  async eraseLog() {
    this.#touch(); this.#epoch++;
    this.#lines = []; this.#undo = []; this.#batch = null; this.#fresh = null; this.#fixing = null; this.#doubt = null; this.#heardNow = null; this.#asked = ""; this.#shownHeld = "";
    this.#attention.clear(); this.#d.media.clipDrop();
    this.#set({ type: "thinking", on: false });
    // The card may still show erased words.
    this.#card = null;
    this.#notice("The house log is erased", "The lines, the notes and their videos are gone from this browser.", "plain", [this.#closeOption()]);
    this.#syncHeld();
    await this.#writes;
    await this.#d.store.eraseLog().catch(() => {});
    this.#changed();
  }

  async eraseAll() { await this.#toConsent(true); }
  /** Back to the consent page. What is saved on this device stays. */
  async backToConsent() { await this.#toConsent(false); }
  async #toConsent(erase         ) {
    this.#epoch++; this.#sessionOptions = {}; this.#ticket = undefined;
    await this.#hangUp();
    this.#d.media.stop();
    this.#cancelTick(); this.#cancelDone();
    this.#facts = INITIAL; this.#card = null; this.#lines = []; this.#household = H.EMPTY; this.#undo = []; this.#batch = null;
    this.#attention = new Attention(); this.#gate.reset(); this.#captionsEnd = 0; this.#lastSpeech = null; this.#guide = "off"; this.#dueSeen.clear(); this.#shownHeld = ""; this.#misses = 0; this.#retried = false;
    this.#fresh = null; this.#fixing = null; this.#doubt = null; this.#heardNow = null; this.#asked = ""; this.#holdAway = false; this.#busyTries = 0; this.#released = false;
    await this.#writes;
    if (erase) await this.#d.store.erase();
    this.#phase = "consent";
    this.#changed();
  }

  /** The page is going away. */
  async leave() { this.#epoch++; await this.#hangUp(); this.#d.media.stop(); }

  // ---- channel events ----

  #onEvent(e             ) {
    switch (e.type) {
      case "session.waiting": this.#queue = e.queue_position ?? null; break;
      case "session.admitted":
        this.#queue = null; this.#retried = false; this.#busyTries = 0;
        this.#set({ type: "admitted" });
        this.#asrOn = true; // the service starts unmuted
        this.#syncAsr();
        if (this.#card?.kind === "notice" && this.#card.title === "Still connecting") this.#show(null);
        this.#guideCard();
        break;
      case "slr.started": {
        this.#set({ type: "slr_started" });
        const t = this.#turn, now = this.#d.clock.now();
        // Each part counts its segments from its own start; put them all on the first part's clock.
        if (t) { t.slrAt ||= now; t.shifts.push((now - t.slrAt) / 1000); }
        break;
      }
      case "slr.transcript.delta": if (this.#turn) this.#partial = [...this.#turn.texts, e.text].join(" "); break;
      case "slr.transcript.done": {
        const t = this.#turn;
        if (!t || !t.awaiting) break; // late answer to a turn we already gave up on
        t.awaiting--; t.finalMs = this.#d.clock.now() - t.stoppedAt;
        if (t.skip) { t.skip--; t.shifts.shift(); break; }
        if (e.text.trim()) { t.texts.push(e.text.trim()); if (typeof e.confidence === "number") t.confidence = Math.min(t.confidence ?? 1, e.confidence); }
        const shift = t.shifts.shift() ?? 0;
        t.segments.push(...e.segments.map((s) => ({ ...s, start: s.start + shift, end: s.end + shift })));
        // Wait out the pause in which signing may resume, so half a sentence is never acted on.
        const rest = Math.max(0, t.stoppedAt + GATE.resumeMs - this.#d.clock.now());
        this.#d.clock.after(rest, () => { if (this.#turn === t && !t.active && !t.awaiting) this.#finishTurn(t); });
        break;
      }
      case "asr.unmuted": this.#acks.done("asr.unmuted"); break;
      case "asr.transcript.delta": if (this.#asrOn && e.text.trim()) { this.#touch(); this.#heardNow = { text: e.text.trim(), lineId: null, until: this.#d.clock.now() + TIMES.heardMs }; } break;
      case "asr.transcript.done": this.#heard(e.text, e.segments); break;
      case "usage.update": this.#inputSeconds = e.usage.input_seconds; break;
      case "error":
        if (e.fatal) this.#failed(e.error.code, (e.error                               ).retry_after_ms ?? null, 0, (e.error                       ).reason ?? null);
        else if (this.#facts.turn === "starting") { this.#turn = null; this.#set({ type: "turn_stop" }); this.#set({ type: "turn_result" }); this.#gate.manualStop(this.#d.clock.now()); }
        break;
      case "session.ended": if (this.#facts.conn !== "trouble" && this.#facts.conn !== "idle") this.#failed(e.reason); break;
    }
    this.#changed();
  }

  /** `status`: what Sign-Speak or our server answered. 0 when nothing answered at all; only then is it the connection. */
  #failed(code        , retryMs                = null, status = 0, reason                = null) {
    const clips = this.#grant?.transport === "clip";
    void this.#hangUp();
    if (code === "bad_code" && this.#d.codeRefused) return this.#d.codeRefused();
    this.#set({ type: "lost" });
    const watch = this.#watchOption();
    const again         = { id: "reconnect", label: "Reconnect" };
    const limit = limitNotice(reason, { clips, invited: !!this.#d.invited?.(), now: this.#d.clock.now() });
    if (limit) return this.#notice(limit.title, `${limit.body} Your timers, list and notes still work, and you can type.`, "problem", [...(limit.clips ? this.#clipOption() : []), ...(limit.again ? [again] : []), ...(this.#d.useKey ? [OWN_KEY] : []), TYPE_IT, ...watch]);
    if (/^(?:quota_exceeded|insufficient_credits|account_suspended)$/.test(code)) return this.#notice("Live time is used up", "Your timers, list and notes still work. You can type.", "problem", [TYPE_IT, ...watch]);
    const own = !!this.#d.ownKey?.(), answer = /^[a-z_]{3,40}$/.test(code) && code !== "http" ? ` (${status}, ${code})` : ` (${status})`;
    if (/^(?:rate_limited|too_many_requests|store_busy)$/.test(code) || (status === 429 && !/^(?:slots_full|too_many_waiting)$/.test(code))) {
      const wait = Math.min(60_000, Math.max(2000, retryMs ?? TIMES.busyMs * 2 ** this.#busyTries)), alone = !clips && this.#busyTries++ < 3, mine = this.#session;
      if (alone) this.#d.clock.after(wait, () => { if (mine === this.#session && this.#facts.conn === "trouble") void this.connect(); });
      const next = alone ? `I try again by myself in ${Math.ceil(wait / 1000)} seconds. You can type now.` : "Try again in a minute, or type.";
      return this.#notice(own ? "This key is at its limit right now" : "Sign-Speak is busy", own ? `Sign-Speak allows only so many requests and live sessions at once${answer}. Another open tab may hold one. ${next}` : next, "problem", [...(clips ? [] : this.#clipOption()), again, TYPE_IT, ...watch]);
    }
    if (clips) return this.#notice(code === "clip_not_ready" ? "Short clips aren't available right now" : "I couldn't read that clip", "Try to go live, or type.", "problem", [again, TYPE_IT]);
    if (code === "slots_full" || code === "too_many_waiting" || code === "waiting_timeout" || code === "overloaded") return this.#notice("Sign-Speak is busy", "Other people are using the live places. Sign in short clips, try again in a minute, or type.", "problem", [...this.#clipOption(), again, TYPE_IT, ...watch]);
    if (code === "bad_key") return this.#notice("Sign-Speak did not accept the key", "Press Forget key at the top and enter it again. You can still type.", "problem", [TYPE_IT, ...watch]);
    if (status === 403 && code !== "bad_code") return this.#notice(own ? "This key may not use live signing" : "The live session was refused", own ? `Sign-Speak knows the key but does not allow this${answer}. It has to be a secret key, with access to IRIS 5. Press Forget key at the top to try another one.` : `This is on our side, not yours${answer}. You can still type.`, "problem", [TYPE_IT, ...watch]);
    if (code === "bad_code") return this.#notice("This link needs a valid code", "You can still type to try timers, the list and notes.", "problem", [TYPE_IT, ...watch]);
    if (code === "lease_over") return this.#notice("This live turn is over", "Everything you saved is still here.", "problem", [again, TYPE_IT]);
    // Somebody answered, so it is not the visitor's connection.
    if (status >= 400 && status < 500) return this.#notice(own ? "Sign-Speak did not accept our request" : "The live session could not start", `This is a mistake on our side, not your connection${own ? " and not your key" : ""}${answer}. You can still type.`, "problem", [again, TYPE_IT, ...watch]);
    if (!this.#retried) { this.#retried = true; this.#d.clock.after(1000, () => { if (this.#facts.conn === "trouble") void this.connect(); }); }
    if (status >= 500) return this.#notice(own ? "Sign-Speak has a problem right now" : "The service has a problem right now", `It answered with an error${answer}. It is not your connection${own ? " and not your key" : ""}. Try again in a minute, or type.`, "problem", [...this.#clipOption(), again, TYPE_IT, ...watch]);
    this.#notice("I lost the connection", "Everything you saved is still here.", "problem", [again, TYPE_IT]);
  }

  async #hangUp() {
    this.#session++;
    const ch = this.#channel, grant = this.#grant;
    this.#offChannel(); this.#channel = null; this.#grant = null; this.#leaseEndsAt = 0; this.#queue = null; this.#asrOn = false;
    this.#turn?.cancelTimeout(); this.#turn = null; this.#partial = "";
    this.#heardNow = null; this.#d.media.clipDrop();
    this.#gate.manualStop(this.#d.clock.now());
    if (this.#captionsEnd) { this.#captionsEnd = 0; this.#d.media.stopMic(); }
    this.#set({ type: "closed" });
    // Both at once: a page that is closing has no time for one after the other.
    await Promise.all([ch?.close().catch(() => {}), grant?.leaseId ? this.#d.api.end(grant.leaseId).catch(() => {}) : null]);
  }

  #beatLater(mine        ) {
    this.#d.clock.after(TIMES.beatMs, async () => {
      if (mine !== this.#session || !this.#grant) return;
      try {
        const r = await this.#d.api.beat({ leaseId: this.#grant.leaseId, callId: this.#channel?.callId() ?? null, inputSeconds: this.#inputSeconds });
        if (mine === this.#session) this.#leaseEndsAt = this.#d.clock.now() + r.remainingSeconds * 1000;
      } catch (e) { if (mine === this.#session && e instanceof ApiFailure && e.code === "lease_over") { this.#failed("lease_over"); this.#changed(); return; } }
      this.#beatLater(mine);
    });
  }

  // ---- signing ----

  #finishTurn(t      ) {
    t.cancelTimeout();
    this.#turn = null; this.#partial = "";
    this.#set({ type: "turn_result" });
    if (t.replaced) { this.#d.media.clipDrop(); this.#syncHeld(); return this.#changed(); }
    const text = t.texts.join(" "), counted = this.#inputSeconds - t.countedFrom;
    // The service counts the pictures it got. Far fewer than were signed: some were lost, and the words can't be trusted.
    const lost = this.#grant?.transport !== "clip" && t.signedMs > 1500 && counted > 0 && (counted * 1000) / t.signedMs < ARRIVED_BELOW;
    if (this.#grant?.transport === "webrtc" || this.#grant?.transport === "mock") this.#slowTurns = t.unanswered || (t.finalMs ?? 0) > TIMES.slowFinalMs ? Math.min(3, this.#slowTurns + 1) : 0;
    // Whatever was read, the visit goes on after this sentence.
    if (this.#guide === "answer") this.#guide = "answered";
    if (!text && lost && t.purpose === "utterance") { this.#d.media.clipDrop(); this.#misses++; return this.#notice(LOST, "Sign it again, or type it.", "plain", [SIGN_AGAIN, TYPE_IT, this.#closeOption()]); }
    if (!text && t.unanswered && t.purpose === "utterance" && this.#misses < 1) { this.#d.media.clipDrop(); this.#misses++; return this.#notice(NO_ANSWER, NO_ANSWER_WHY, "problem", [SIGN_AGAIN, TYPE_IT, ...this.#watchOption(), this.#closeOption()]); }
    if (!text) {
      const none = t.unanswered ? NO_ANSWER : "I didn't catch that";
      this.#d.media.clipDrop();
      const typing = (title        )       => ({ kind: "type", id: this.#id(), title, value: "", purpose: t.purpose, options: [CANCEL] });
      // For a part, a note or a message, "again" must stay about that part, so the field is open from the start.
      this.#unread(typing(`${none}. Type it here`), t.purpose === "utterance" ? null : { ...typing(none), options: [SIGN_AGAIN, CANCEL] }        );
      return this.#changed();
    }
    if (t.purpose === "message" || t.purpose === "part") this.#d.media.clipDrop();
    else if (lost || (t.confidence !== null && t.confidence < UNSURE_BELOW)) return this.#unsure({ purpose: t.purpose, text, turn: t, raw: this.#d.media.clipTake() }, lost);
    void this.#take(t.purpose, text, t);
  }

  /** The service itself was not sure. Nothing is done or saved until the person answers. */
  #unsure(d       , lost = false) {
    const right         = { id: "use_it", label: "That is right" };
    if (++this.#misses >= 2) this.#show({ kind: "type", id: this.#id(), title: "Correct what I read, or type it", quote: `I read: "${d.text}"`, value: d.text, purpose: d.purpose, options: [{ ...right, n: 1 }, CANCEL] });
    else this.#show({ kind: "choice", id: this.#id(), title: lost ? LOST : "I'm not sure I read this right", quote: d.text, options: [AGAIN_1, { ...right, n: 2 }, TYPE_IT, this.#closeOption()] });
    this.#doubt = d;
    this.#changed();
  }
  #closeOption()         { return this.#guide === "off" ? CLOSE : { ...CLOSE, label: "Go on" }; }

  /** The first time: sign it again or type. The second time in a row: the field is open and "again" is not offered. */
  #unread(second      , first              = null) {
    if (++this.#misses >= 2) this.#show(second);
    else if (first) this.#show(first);
    else if (second.kind === "type" && second.purpose === "part") this.#show({ ...second, options: [SIGN_AGAIN, CANCEL] });
    else this.#notice("I didn't catch that", "Sign it again, or type it.", "plain", [SIGN_AGAIN, TYPE_IT, this.#closeOption()]);
    this.#changed();
  }

  /** A signed sentence is on its way whose words will be used. */
  #signing() { return this.#facts.turn !== "none" && !this.#turn?.replaced; }

  async #understand(line      , openIds          , chosenLineId         , checked = false) {
    this.#batch = { text: line.text, line, openIds, undoIds: [], checked };
    const batch = this.#batch;
    this.#set({ type: "thinking", on: true }); this.#changed();
    const r = await this.#d.interpret(line.text, { lines: this.#lines.filter((l) => l.id !== line.id), now: this.#d.clock.now(), openIds, people: [DANA.name], chosenLineId });
    if (this.#batch !== batch) return;
    this.#set({ type: "thinking", on: false });
    // A new sentence is on its way: this one is only logged.
    if (this.#signing()) return;
    await this.#carryOut(line, r);
  }

  async #carryOut(line      , r                ) {
    const batch = this.#batch;
    if (r.clarify?.kind === "which_line") { this.#askWhichLine(r.clarify.options, line.text); return this.#changed(); }
    if (!r.actions.length) { this.#askWhat(line, r); return this.#changed(); }
    this.#misses = 0;
    const [only] = r.actions;
    if (r.actions.length === 1 && only.type === "memory.ask" && !r.clarify) return this.#answer(only.args.query, line);
    const will         = [];
    for (const a of r.actions) will.push(await this.#do(a, line));
    if (r.clarify) will.push({ id: this.#id(), label: `I didn't get: "${r.clarify.quote}"`, status: "unclear" });
    if (this.#batch !== batch) return;
    this.#showAct(line, will, r.actions.flatMap((a) => a.refs)[0]);
  }

  async #do(a        , line      )                {
    const id = this.#id(), now = this.#d.clock.now();
    const about = a.refs[0] ? { about: a.refs[0] } : {};
    const change = (c                 , none        )       => (c ? { id, label: c.summary, status: "done", undoId: c.noop ? undefined : this.#apply(c, line.id), action: a, fixable: a.type !== "timer.cancel", ...about } : { id, label: none, status: "failed", action: a, fixable: a.type === "list.remove" });
    switch (a.type) {
      case "timer.set": return change(H.setTimer(this.#household, this.#id(), a.args.durationMs, a.args.label, now), "");
      case "timer.adjust": return change(H.adjustTimer(this.#household, a.args.deltaMs, a.args.label), "No timer is running");
      case "timer.cancel": return change(H.cancelTimer(this.#household, a.args.label), "No timer is running");
      case "list.add": return change(H.addItems(this.#household, a.args.items.map((text) => ({ id: this.#id(), text })), now), "");
      case "list.remove": return change(H.removeItem(this.#household, a.args.item), `"${a.args.item}" is not on the list`);
      case "tell": case "ask_person": { const q = a.refs[0] ?? questionFor(a.args.message, this.#lines, now)?.id; return { ...this.#messageWill(a), ...(q ? { about: q } : {}) }; }
      case "undo": return { id, label: this.undoLast() ? "Took back the last change" : "Nothing to undo", status: "done", action: a };
      case "note.save":
        // A wrong note is found out days later, when undo no longer helps. Words that were only read ask first.
        if (!this.#batch?.checked) return { id, label: "Save this note:", status: "confirm", note: a.args.text, action: a, fixable: true };
        return { id, label: line.text.toLowerCase().includes(a.args.text.replace(/\W+$/, "").toLowerCase()) ? "Note saved" : `Note saved: "${a.args.text}"`, status: "done", undoId: await this.#saveNote(line, a.args.text, a.refs.length > 0), action: a, fixable: true };
      case "memory.ask": {
        const home = this.#houseAnswer(a.args.query);
        const r = home ? null : this.#find(a.args.query, line.id), found = r?.result === "found" && this.#lines.find((l) => l.id === r.id);
        return { id, label: home?.body ?? (found ? `"${found.keep ?? found.text}"` : "I can't find that in the house log."), status: home || found ? "done" : "failed", action: a };
      }
    }
  }

  // ---- notes and memory ----

  /** The person approved the note on the card. */
  async #keepPending(card                                ) {
    const w = card.will.find((x) => x.status === "confirm"), line = this.#lines.find((l) => l.id === card.lineId);
    if (!w?.note || !line) return;
    const epoch = this.#epoch, undoId = await this.#saveNote(line, w.note, (w.action?.refs.length ?? 0) > 0);
    if (epoch !== this.#epoch || (this.#card !== card && this.#card?.id !== card.id)) return;
    this.#showAct(line, card.will.map((x)       => (x === w ? { ...x, status: "done", label: "Note saved", undoId } : x)), card.that?.lineId);
  }
  async #saveNote(line      , text        , pointsAtSpeech         )                  {
    const epoch = this.#epoch;
    if (this.#guide === "answered" || this.#guide === "note") this.#guide = "noted";
    this.#patchLine(line.id, { use: "note", keep: text });
    // "Remember that" keeps someone else's words; a video of the word "that" would answer nothing.
    const clip = pointsAtSpeech || this.#fresh?.lineId !== line.id ? null : await this.#fresh.clip;
    if (clip && epoch === this.#epoch) { this.#patchLine(line.id, { clipId: clip.id }); this.#write(() => this.#d.store.putClip(clip)); }
    return this.#remember(() => this.#dropNote(line.id), line.id);
  }
  /** Forgets the note and deletes its video. The log keeps the line. */
  #dropNote(id        ) { this.#patchLine(id, { use: undefined, keep: undefined, clipId: undefined, note: "Note deleted" }); this.#write(() => this.#d.store.deleteClip(id)); }

  /** The signer's own video of a note, straight from its row in the log. */
  playLine(lineId        ) { const l = this.#lines.find((x) => x.id === lineId); if (l?.clipId) { this.#touch(); this.#showPlayback(l, ""); } }

  #asked = "";
  #find(query        , askedBy        )         {
    return recall(query, entries(this.#lines.filter((l) => l.id !== askedBy)));
  }

  /** Ask the house. Plays the person's own signing, shows a spoken line, or says that there is nothing. */
  async #answer(query        , line      ) {
    this.#asked = query; this.#misses = 0;
    this.#batch ??= { text: line.text, line, openIds: [], undoIds: [], checked: false };
    if (/\bwhat (?:did|have) i miss(?:ed)?\b|\bwhat i missed\b/i.test(query)) {
      const ids = this.#attention.held().map((l) => l.id);
      if (ids.length) this.#showHeld(ids); else this.#notice("Nothing is waiting for you", this.#holdAway ? "Everything that was said is in the house log." : "Holding what is said while you look away is off. Everything that was said is in the house log.", "plain", [CLOSE]);
      return this.#changed();
    }
    const home = this.#houseAnswer(query);
    if (home) return this.#notice(home.title, home.body, "plain", [CLOSE]);
    if (this.#signing()) return;
    const r = this.#find(query, line.id);
    const found = r.result === "found" ? this.#lines.find((l) => l.id === r.id) : undefined;
    if (found) this.#showPlayback(found, query);
    else if (r.result === "clarify") this.#show({ kind: "choice", id: this.#id(), title: "Which one do you mean?", quote: line.text, options: [...this.#lineOptions(r.ids), SIGN_AGAIN, TYPE_IT, CLOSE] });
    else this.#showNothing(query, r.result === "none" ? r.near : []);
    this.#changed();
  }
  /** Timers and the list are not memories; they are simply shown. */
  #houseAnswer(query        )                                         {
    if (/\b(?:on|from) (?:the|my|our) (?:(?:shopping|grocery) )?list\b|\b(?:the|my|our) (?:(?:shopping|grocery) )?list\W*$/i.test(query)) return { title: "On the list", body: this.#household.list.map((i) => i.text).join(", ") || "The list is empty." };
    if (!/\btimers?\b|\btime (?:is )?left\b/i.test(query)) return null;
    const now = this.#d.clock.now();
    return { title: "Timers", body: this.#household.timers.map((t) => `${t.label ? `${t.label}: ` : ""}${H.clockText(t.endsAt - now)} left`).join(", ") || "No timer is running." };
  }
  #lineOptions(ids          )           {
    return ids.slice(0, 3).flatMap((id) => { const l = this.#lines.find((x) => x.id === id); return l ? [l] : []; }).map((l, i)         => ({ id: `recall:${l.id}`, label: `"${l.keep ?? l.text}"`, n: (i + 1)              }));
  }
  #showNothing(query        , near          ) {
    // Asking a person is often the real next step when the house knows nothing.
    const aloud           = query.length <= SAY_MAX_CHARS && this.leaseId ? [{ id: "ask_aloud", label: "Ask it out loud" }] : [];
    // A question that was read wrongly finds nothing. The newest notes are still one press away.
    const newest = near.length ? [] : this.#lines.filter((l) => l.use === "note").slice(-2).reverse().map((l) => l.id);
    // The question or the note may have been read wrongly. The likeliest video is shown at once, and says what it is.
    const ids = [...near, ...newest], best = this.#lines.find((l) => l.id === ids.find((id) => this.#lines.some((x) => x.id === id && x.clipId)));
    const empty = !entries(this.#lines.filter((l) => l.id !== this.#batch?.line.id)).length;
    this.#show({ kind: "nothing", id: this.#id(), query, ...(newest.length ? { newest: true } : {}), ...(empty ? { empty } : {}), ...(best ? { lineId: best.id, clip: { id: best.clipId , from: playFrom(best, query), to: best.endSec } } : {}), options: [...(best ? this.#lineOptions([best.id, ...ids.filter((id) => id !== best.id)]).map((o, i) => (i ? o : { ...o, label: "Yes, this one" })) : this.#lineOptions(ids)), SIGN_AGAIN, LEAVE_NOTE, ...aloud, TYPE_IT, this.#closeOption()] });
  }
  #showPlayback(l      , query        ) {
    const own = l.clipId ? { id: l.clipId, from: playFrom(l, query), to: l.endSec } : undefined;
    const last = this.#guide === "ask" && !!query;
    if (last) this.#guide = "off";
    this.#show({ kind: "playback", id: this.#id(), lineId: l.id, query, clip: own, ...(last && own && this.#grant?.transport === "webrtc" ? { footnote: "Recorded during this visit, on this device." } : {}),
      options: [...(query ? [{ id: "not_this", label: "Not this one" }] : []), ...(l.use === "note" ? [{ id: "delete_note", label: "Delete this note" }] : []), CLOSE] });
    this.#changed();
  }
  #offerOthers(query        , not        ) {
    const others = shortlist(query, entries(this.#lines).filter((e) => e.id !== not && e.id !== this.#batch?.line.id)).slice(0, 3).map((e) => e.id);
    if (others.length) this.#show({ kind: "choice", id: this.#id(), title: "Is it one of these?", quote: query, options: [...this.#lineOptions(others), LEAVE_NOTE, TYPE_IT, CLOSE] });
    else this.#showNothing(query, []);
  }

  #messageWill(a                                                  )       {
    const message = a.args.message.slice(0, SAY_MAX_CHARS), read = a.args.asRead?.slice(0, SAY_MAX_CHARS);
    const verb = a.type === "tell" ? "Say" : "Ask";
    return { id: this.#id(), label: a.args.person ? `${verb}${a.type === "tell" ? " to" : ""} ${a.args.person}:` : `${verb} out loud:`, status: "confirm", ...(read && read !== message ? { either: [message, read]                     } : { message }), person: a.args.person, action: a };
  }

  #showAct(line      , will        , ref         ) {
    const pending = will.find((w) => w.status === "confirm");
    const said = will.some((w) => w.status === "said");
    const options           = pending?.either
      // Two answers of the same weight. Neither is the blue button.
      ? [...pending.either.map((text, i)         => ({ id: `say:${i}`, label: `Say "${text}"`, n: (i + 1)          })), { id: "change", label: "Change", n: 3 }, CANCEL]
      : pending ? [pending.note ? { id: "save_note", label: "Save it", n: 1, first: true } : { id: "say", label: "Say it", n: 1, first: true }, { id: "change", label: "Change", n: 2 }, { id: "cancel", label: "Cancel", n: 3 }]
      : will.every((w) => w.status === "done" || w.status === "said") ? [{ ...this.#closeOption(), first: true }, ...(said ? [{ id: "correct", label: "Say a correction" }] : []), { ...SIGN_AGAIN, first: undefined }] // all went well: the way on comes first
      : [...(said ? [{ id: "correct", label: "Say a correction" }] : []), SIGN_AGAIN, this.#closeOption()];
    this.#show({ kind: "act", id: this.#id(), readText: line.text, lineId: line.id, clip: this.#fresh?.lineId === line.id ? (this.#fresh.ref ?? undefined) : undefined, will, options, ...(ref ? { that: { lineId: ref, canChange: candidates(this.#lines, this.#d.clock.now()).length > 1 } } : {}) });
    this.#noteLine(line.id, will);
    // What was spoken can be asked for later, in the words that were spoken.
    const spoken = will.filter((w) => w.status === "said").map((w) => w.message).join(" ");
    if (spoken && this.#lines.find((l) => l.id === line.id)?.use !== "note") this.#patchLine(line.id, { use: "message", keep: spoken });
    if (!pending) { if (will.some((w) => w.status === "done" || w.status === "said")) this.#flashDone(); }
    this.#changed();
  }

  #noteLine(id        , will        ) {
    const words = { said: "Said", not_said: "Not said", confirm: "", undone: "Undone" }                          ;
    const note = will.filter((w) => w.status !== "confirm" && w.status !== "unclear").map((w) => (w.message ? `${words[w.status]}: "${w.message}"` : w.either && w.status === "not_said" ? words.not_said : w.note && w.status === "not_said" ? "Note not saved" : w.label)).join(". ");
    if (note) this.#patchLine(id, { note });
  }

  #askWhichLine(ids          , quote        ) {
    const opts = ids.map((id, i)         => ({ id: `line:${id}`, label: `"${this.#lines.find((l) => l.id === id)?.text ?? ""}"`, n: (i + 1)              }));
    this.#show({ kind: "choice", id: this.#id(), title: "Which one do you mean?", quote, options: [...opts, SIGN_AGAIN, TYPE_IT, this.#closeOption()] });
  }

  /** Nothing fits: three things that can be done with any sentence, as numbers. */
  #askWhat(line      , r                ) {
    const prompt = r.clarify?.kind === "what" ? r.clarify.prompt : "What should I do with this?";
    // Often the sentence was read wrongly, so signing it again comes first. The second time it is no longer offered.
    const again = this.#misses < 1, n = (i        ) => (again ? (i < 2 ? i + 2 : undefined) : i + 1)               ;
    const any           = [{ id: "say_text", label: "Say it out loud", n: n(0) }, { id: "keep_note", label: "Save it as a note", n: n(1) }, { id: "look_up", label: "Look for it in the house log", n: n(2) }];
    const options = prompt === "What should I do with this?" && line.text.length <= SAY_MAX_CHARS ? any : [];
    if (++this.#misses >= 2) this.#show({ kind: "type", id: this.#id(), title: "I still don't get it. Choose, or type it", quote: `I read: "${line.text}"`, value: "", purpose: "utterance", options: [...options, CANCEL] });
    else this.#show({ kind: "choice", id: this.#id(), title: prompt, quote: line.text, options: [AGAIN_1, ...options, TYPE_IT, this.#closeOption()] });
  }

  /** The person picked another line: take back what this sentence did, then read it again with that line. */
  async #rebind(lineId        ) {
    const b = this.#batch;
    if (!b) return;
    for (const id of b.undoIds) this.undoLast(id);
    await this.#understand(b.line, b.openIds, lineId, b.checked);
  }

  // ---- speaking ----

  async #speakPending(card      ) {
    if (card.kind !== "act" || this.#facts.speaking) return;
    const w = card.will.find((x) => x.status === "confirm");
    if (!w?.message) return;
    const text = w.message, mine = this.#session;
    this.#speakingText = text;
    this.#set({ type: "ask", open: false });
    this.#set({ type: "speaking", on: true });
    this.#syncAsr();
    this.#changed();
    let failed                = null;
    try {
      if (!this.#grant) throw new ApiFailure(0, "offline", "No live session");
      // The approval belongs to this one press and this one text.
      const audio = await this.#d.api.say({ leaseId: this.#grant.leaseId, approvalId: this.#id(), text });
      await this.#d.media.playSpeech(audio);
      this.#lastSpeech = { text, endedAt: this.#d.clock.now() };
    } catch (e) { failed = e instanceof ApiFailure ? e.code : "playback"; }
    this.#input({ type: "speech_end" });
    if (this.#phase !== "home") return;
    this.#touch();
    this.#set({ type: "speaking", on: false });
    this.#speakingText = "";
    if (mine === this.#session) this.#d.clock.after(TIMES.unmuteTail, () => { this.#syncAsr(); });
    if (failed) this.#notice(/^(?:rate_limited|too_many_requests|overloaded)$/.test(failed) ? "The voice is busy" : "I couldn't say it out loud", `You can show this instead: "${text}"`, "problem", [TYPE_IT, CLOSE]);
    else {
      const next = card.will.map((x)       => (x === w ? { ...x, status: "said" } : x));
      this.#showAct(this.#lines.find((l) => l.id === card.lineId) ?? { id: card.lineId, kind: "signed", text: card.readText, speaker: null, at: 0, segments: [] }, next, card.that?.lineId);
    }
    this.#changed();
  }

  #settle(card                                , status            ) {
    if (!card.will.some((w) => w.status === "confirm")) return;
    this.#noteLine(card.lineId, card.will.map((w) => (w.status === "confirm" ? { ...w, status } : w)));
  }

  // ---- hearing ----

  /** asr runs only while captions are on or the simulated housemate speaks, and never over our own speech. */
  #syncAsr() {
    if (this.#facts.conn !== "ready" || !this.#channel) return;
    const now = this.#d.clock.now();
    const tail = !!this.#lastSpeech && now - this.#lastSpeech.endedAt < TIMES.unmuteTail;
    const want = (this.#captionsEnd > 0 || this.#housematePlaying) && !this.#facts.speaking && !tail;
    if (want === this.#asrOn) return;
    this.#asrOn = want;
    this.#channel.send({ type: want ? "asr.unmute" : "asr.mute" });
  }

  #heard(text        , segments                  ) {
    const now = this.#d.clock.now();
    const t = text.trim();
    if (!t || isOwnEcho(t, this.#lastSpeech, now)) { this.#heardNow = null; return; }
    this.#touch();
    // The API does not say who spoke. Only the simulated housemate is known by name.
    const speaker = !this.#captionsEnd && now <= this.#housemateUntil ? DANA.name : null;
    const line = this.#addLine({ kind: "said", text: t, speaker, segments });
    this.#heardNow = { text: t, lineId: line.id, until: now + Math.max(TIMES.heardMs, 1.5 * wordCount(t) * ATTENTION_DEFAULTS.msPerWord) };
    if (this.#facts.camera && this.#holdAway) this.#attention.add(line.id, t, now);
    this.#syncHeld();
    if (this.#guide === "playing") {
      this.#guide = "answer"; this.#answerTo = line.id;
      if (this.#facts.facing || !this.#facts.camera || !this.#holdAway) this.#showHeld([line.id], false);
    }
  }

  async #captionsOn() {
    const mine = this.#session, epoch = this.#epoch, gone = () => mine !== this.#session || epoch !== this.#epoch;
    try { await this.#d.media.startMic(); if (gone()) return this.#d.media.stopMic(); } catch { if (gone()) return; this.#notice("I can't use the microphone", "Captions need it. Check the browser's permission for this page.", "problem", [CLOSE]); return this.#changed(); }
    this.#captionsEnd = this.#d.clock.now() + TIMES.captionsMs;
    this.#syncAsr();
    this.#changed();
  }

  /** Resolves when the service confirms, or after a second. */
  #acks = new Acks();

  async #playHousemate(force = false) {
    if (this.#released) { void this.connect(); await this.#until(() => this.#facts.conn !== "connecting"); }
    if (this.#housematePlaying || this.#facts.conn !== "ready") return;
    if (this.#guide === "turn_away") this.#guide = "playing";
    if (force || this.#card?.kind === "notice") this.#show(null);
    this.#housematePlaying = true;
    this.#housemateUntil = Infinity;
    const listening = this.#acks.wait("asr.unmuted", this.#d.clock);
    this.#syncAsr();
    this.#changed();
    await listening;
    await this.#d.media.playHousemate(DANA.line).catch(() => {});
    this.#input({ type: "housemate_end" }); this.#touch();
    this.#housemateUntil = this.#d.clock.now() + TIMES.housemateWindow;
    // Leave recognition open long enough for the last words to arrive.
    this.#d.clock.after(TIMES.housemateWindow, () => { 
      this.#housematePlaying = false; this.#syncAsr();
      // Her line never came back as text. Say so, and offer a way on.
      if (this.#guide === "playing" && this.#facts.conn === "ready") { this.#guide = "turn_away"; this.#notice("I didn't hear Dana", "Her line did not come back as text.", "guide", [{ id: "housemate", label: "Play it again" }, { id: "close", label: "Go on" }, END_GUIDE]); }
    });
  }

  // ---- attention ----

  #onFacing(facing         , since        ) {
    const now = this.#d.clock.now();
    this.#touch(); // someone is there
    this.#set({ type: "facing", facing });
    this.#attention.setFacing(facing, now, Math.min(since, now));
    this.#syncHeld();
    if (!facing && this.#guide === "turn_away" && this.#holdAway && this.#facts.conn === "ready") this.#d.clock.after(600, () => { if (this.#guide === "turn_away" && !this.#facts.facing) void this.#playHousemate(); });
    this.#changed();
  }

  /** Reading time counts only for lines that are on the screen: those on the card and the newest in the log. */
  #syncVisible() {
    const c = this.#card, onCard = c?.kind === "held" ? (c.showAll ? c.lineIds : c.lineIds.slice(-3)) : [];
    this.#attention.setVisible([...onCard, ...this.#lines.slice(-3).map((l) => l.id)], this.#d.clock.now());
  }
  #syncHeld() {
    this.#syncVisible();
    const ids = this.#attention.held().map((l) => l.id);
    this.#set({ type: "held", any: ids.length > 0 });
    // Open the card when the person looks back, once per set of lines, and never over a question.
    if (this.#facts.facing && ids.length && this.#facts.turn === "none" && !this.#facts.speaking && !isAsking(this.#card) && this.#card?.kind !== "type") {
      const k = ids.join();
      if (k !== this.#shownHeld && !(this.#card?.kind === "held" && ids.every((i) => this.#card .kind === "held" && (this.#card                         ).lineIds.includes(i)))) this.#showHeld(ids);
    }
    // While someone looks away the frame alone shows it; the card waits for them.
    if ((this.#facts.facing || !this.#facts.camera) && this.#facts.timerDue && !isAsking(this.#card) && this.#card?.kind !== "type" && this.#facts.turn === "none") this.#showTimerDue();
  }

  #showHeld(ids          , away = true) {
    this.#shownHeld = ids.join();
    this.#show({ kind: "held", id: this.#id(), lineIds: ids, showAll: false, away, ...(this.#guide === "answer" ? { kicker: TOUR.answer, hint: `Answer in ASL. For example: ${SENTENCES.answer.sign}` } : {}), options: [...(ids.length > 3 ? [{ id: "show_all", label: "Show all" }] : []), this.#closeOption()] });
  }

  #onFraming(f         ) {
    if (f === "ok") { if (this.#card?.kind === "framing") this.#show(null); }
    else if (!isAsking(this.#card) && this.#card?.kind !== "type") this.#show({ kind: "framing", id: this.#id(), framing: f, options: [...(f === "two_people" ? [{ id: "side:high", label: "The person on the left" }, { id: "side:low", label: "The person on the right" }] : []), CLOSE] });
    this.#changed();
  }

  // ---- camera ----

  #cameraAsk = 0;
  async #cameraOn() {
    if (this.#facts.camera) return;
    const asked = ++this.#cameraAsk, epoch = this.#epoch, gone = () => asked !== this.#cameraAsk || epoch !== this.#epoch;
    try {
      await this.#d.media.startCamera();
      // Erased, left or switched off while the browser was asking.
      if (gone()) { if (asked === this.#cameraAsk) this.#d.media.stopCamera(); return; }
      this.#set({ type: "camera", on: true });
    } catch {
      if (gone()) return;
      this.#show({ kind: "notice", id: this.#id(), title: "I can't use the camera", body: "You can also type.", tone: "problem", steps: ["Press the camera or lock sign next to the page address. On an iPhone or iPad: the page menu there, then Website Settings", "Choose Allow for the camera", "Come back and try again"], options: [{ id: "camera_on", label: "Try the camera again" }, TYPE_IT, ...this.#watchOption()] });
    }
  }
  #cameraOff() {
    this.#cameraAsk++;
    // In short clip mode "stop" would send the clip. Switching the camera off means: don't.
    if (this.#turn?.active && this.#grant?.transport !== "clip") this.#channel?.send({ type: "slr.stop" });
    this.#turn?.cancelTimeout(); this.#turn = null; this.#partial = ""; this.#d.media.clipDrop();
    this.#set({ type: "camera", on: false });
    this.#d.media.stopCamera();
    this.#gate.reset(); this.#hold.reset(); this.#holdView = null;
    this.#attention.setFacing(false, this.#d.clock.now());
    // Without a camera nobody knows who looked away, so nothing waits.
    this.#attention.dismissAll();
    this.#syncHeld();
  }

  // ---- guide, timers ----

  /** Shows the card of the step the visit is at. Called whenever the stage is free, so that no step can end in silence. */
  #guideCard() {
    if (this.#guide === "off" || this.#card || this.#facts.conn !== "ready" || this.#facts.turn !== "none" || this.#facts.speaking || this.#facts.thinking) return;
    const camera = this.#facts.camera, clips = this.#grant?.transport === "clip";
    if (this.#guide === "hold" && (!camera || this.#holdAway)) this.#guide = "turn_away";
    if (clips && /^(?:hold|turn_away|playing|answer)$/.test(this.#guide)) this.#guide = "answered"; // short clips hear nothing
    if (this.#guide === "answer" && !this.#lines.some((l) => l.id === this.#answerTo)) this.#guide = "answered"; // erased meanwhile
    if (this.#guide === "answered") this.#guide = "note";
    if (this.#guide === "noted") this.#guide = "ask";
    const ways = [SKIP, END_GUIDE], hear         = { id: "housemate", label: "Hear Dana", first: true };
    switch (this.#guide) {
      case "hold": this.#show({ kind: "choice", id: this.#id(), kicker: TOUR.wait, title: "Hold what is said while I look away?", body: "It is off now: words said behind you go by like any caption. Turned on, they wait until you look back. The direction of your face stays on this device and is not stored.", options: [{ id: "hold_on", label: "Turn it on", n: 1 }, { id: "hold_no", label: "Leave it off", n: 2 }, END_GUIDE] }); return this.#changed();
      case "turn_away":
        if (!camera || !this.#holdAway) return this.#notice("Dana is about to say something", "She is a simulated housemate. Press the button to hear her.", "guide", [hear, ...ways], TOUR.wait);
        if (!this.#sampled) return this.#notice(LOADING, "Your camera is on. This page is still loading what it needs to see where you look.", "guide", [hear, ...ways], TOUR.wait);
        this.#notice("Turn away from the screen for a few seconds", "Dana, a simulated housemate, is about to say something behind you. Look back when the edge of the screen turns amber.", "guide", ways, TOUR.wait);
        this.#d.clock.after(TIMES.guideWaitMs, () => {
          if (this.#guide === "turn_away" && this.#card?.kind === "notice" && this.#card.tone === "guide" && !this.#card.options.some((o) => o.id === hear.id)) { this.#card = { ...this.#card, options: [hear, ...this.#card.options] }; this.#changed(); }
        });
        return;
      case "answer": this.#showHeld([this.#answerTo], false); return this.#changed();
      case "note": return this.#notice("A fridge note, in your own language", `Sign it once, and whoever asks later sees your own video. For example: ${SENTENCES.note.sign}`, "guide", [{ ...LEAVE_NOTE, first: true }, ...ways], TOUR.note);
      case "ask": return this.#notice("Now ask for it, in your own words", `The answer is your own video. For example: ${SENTENCES.ask.sign}`, "guide", [TYPE_IT, ...ways], TOUR.note);
    }
  }
  /** Closing the card of a step goes on to the next one. */
  #skipStep(card      ) {
    const next                                        = { hold: "turn_away", turn_away: "answered", note: "off", ask: "off" };
    if (this.#guide === "answer" && card.kind === "held") this.#guide = "answered";
    else if (card.kind === "notice" && card.tone === "guide") this.#guide = next[this.#guide] ?? this.#guide;
  }

  /** The tab went out of sight, or came back. Out of sight for a while, the live place is of no use here. */
  setHidden(hidden         ) {
    this.#hiddenSince = hidden ? (this.#hiddenSince ?? this.#d.clock.now()) : null;
    if (!hidden && this.#released) void this.connect();
  }
  #hiddenSince                = null;

  /** Looks again every moment, for at most 20 seconds. */
  async #until(done               ) { for (let i = 0; i < 100 && !done(); i++) await new Promise      ((ok) => { this.#d.clock.after(200, ok); }); }

  /** Nobody signed, spoke or touched anything for a minute: give the live place back. */
  #letGo(now        ) {
    const t = this.#grant?.transport;
    if (!this.#grant?.leaseId || t === "replay" || this.#facts.conn !== "ready" || this.#captionsEnd || this.#facts.turn !== "none" || this.#facts.speaking || this.#housematePlaying || (now - this.#lastActive < TIMES.idleMs && (this.#hiddenSince === null || now - this.#hiddenSince < TIMES.hiddenMs))) return;
    void this.#hangUp();
    this.#released = true;
    // Someone may still be reading what is on the screen. The next press or raised hand connects again.
    if (!this.#card && this.#guide === "off") this.#notice("The live connection is paused", "Nothing happened for a minute, so I ended the call. Everything you saved is here.", "plain", [{ id: "reconnect", label: "Continue" }, TYPE_IT]);
  }

  #tick() {
    this.#cancelTick = this.#d.clock.after(TIMES.tick, () => {
      const now = this.#d.clock.now();
      this.#attention.tick(now);
      this.#syncHeld();
      if (this.#captionsEnd && now >= this.#captionsEnd) this.captionsOff();
      this.#letGo(now);
      // A visit never stops at an empty screen: after a few quiet seconds the open step shows itself again.
      const quiet = this.#guide !== "off" && this.#guide !== "playing" && !this.#card && !((this.#heardNow?.until ?? 0) > now) && this.#facts.turn === "none" && !(this.#guide === "answer" && !this.#facts.facing && this.#facts.held);
      if (!quiet) this.#quietSince = now; else if (now - this.#quietSince >= TIMES.guideQuietMs) this.#guideCard();
      const due = H.dueTimers(this.#household, now).filter((t) => !this.#dueSeen.has(t.id));
      if (due.length) {
        for (const t of due) this.#dueSeen.add(t.id);
        this.#set({ type: "timer_due", on: true });
        this.#syncHeld();
      }
      this.#changed();
      this.#tick();
    });
  }
  #showTimerDue() {
    const names = H.dueTimers(this.#household, this.#d.clock.now()).map((t) => t.label || H.formatDuration(t.durationMs));
    if (names.length) this.#show({ kind: "choice", id: this.#id(), title: "Timer finished", body: names.join(", "), options: [{ id: "timer_ok", label: "OK", n: 1 }] });
  }

  // ---- small parts ----

  /** Someone did something. */
  #touch() { this.#lastActive = this.#d.clock.now(); }
  #input(i             ) { this.#d.onInput?.(i); }

  #set(i       ) {
    const before = mayStream(this.#facts);
    this.#facts = reduce(this.#facts, i);
    const after = mayStream(this.#facts);
    if (before !== after) this.#d.media.setStreaming(after, after ? (this.#turn?.behind ?? 0) : 0);
    const keep = mayRecord(this.#facts);
    if (keep !== this.#keeping) { this.#keeping = keep; this.#d.media.setRecording(keep); }
  }
  #keeping = false;
  #show(card             ) {
    // A message that was never approved is never spoken; the log says so.
    if (this.#card?.kind === "act" && card?.id !== this.#card.id && card?.kind !== "type" && !(card?.kind === "act" && card.lineId === this.#card.lineId)) this.#settle(this.#card, "not_said");
    this.#card = card;
    this.#hold.reset(); this.#holdView = null;
    this.#set({ type: "ask", open: isAsking(card) });
  }
  #notice(title        , body        , tone                               , options          , kicker         ) { this.#show({ kind: "notice", id: this.#id(), title, body, tone, options, ...(kicker ? { kicker } : {}) }); this.#changed(); }
  #flashDone() { this.#cancelDone(); this.#set({ type: "done", on: true }); this.#cancelDone = this.#d.clock.after(TIMES.doneMs, () => { this.#set({ type: "done", on: false }); this.#changed(); }); }

  #apply(c          , lineId               )         { this.#setHousehold(c.next); return this.#remember(() => this.#setHousehold(c.undo(this.#household)), lineId); }
  #remember(run            , lineId               )         {
    const id = this.#id();
    this.#undo.push({ id, lineId, run });
    if (this.#undo.length > 50) this.#undo.shift();
    if (lineId && this.#batch?.line.id === lineId) this.#batch.undoIds.push(id);
    return id;
  }
  #setHousehold(h             ) { this.#household = h; this.#write(() => this.#d.store.putHousehold(h)); }
  #addLine(l                                                         )       {
    const line       = { id: this.#id(), at: this.#d.clock.now(), segments: [], ...l };
    this.#lines = [...this.#lines, line];
    this.#write(() => this.#d.store.putLine(line));
    return line;
  }
  #patchLine(id        , patch               ) {
    this.#lines = this.#lines.map((l) => (l.id === id ? { ...l, ...patch } : l));
    const line = this.#lines.find((l) => l.id === id);
    if (line) this.#write(() => this.#d.store.putLine(line));
  }
  #writes                   = Promise.resolve();
  /** Writes are ordered so that erasing can wait for the last one, and one that is still waiting then is dropped. */
  #write(fn                     ) { const epoch = this.#epoch; this.#writes = this.#writes.then(() => (epoch === this.#epoch ? fn() : undefined)).catch(() => {}); }
  #id() { return this.#d.newId?.() ?? `x${(++this.#seq).toString(36)}_${crypto.randomUUID().slice(0, 8)}`; }
  #changed() { if (this.#listeners.size) { const v = this.view(); for (const cb of [...this.#listeners]) cb(v); } }
}
export { FRAMING_TEXT };
