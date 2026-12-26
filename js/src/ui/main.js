import { Controller,           } from "../app/controller.js";
                                                           
import { countedIds, parseTape, TapeRecorder, tapeDeps } from "../app/tape.js";
import { rulesInterpreter } from "../app/interpreter.js";
                                                                   
import { ClipChannel } from "../channel/clip.js";
import { MockChannel } from "../channel/mock.js";
import { asScenario } from "../channel/script.js";
import { WebRtcChannel } from "../channel/webrtc.js";
import { ManualClock, systemClock } from "../core/clock.js";
import { HttpApi } from "../media/api.js";
import { DirectApi } from "../media/direct.js";
import { Camera } from "../media/camera.js";
import { Mixer } from "../media/mixer.js";
import { ClipRecorder } from "../media/recorder.js";
import { BrowserStore } from "../media/store.js";
import { Vision } from "../media/vision.js";
import { RECORDED_SIGNER, STAND_IN } from "../config/recorded.js";
import { SENTENCES } from "../config/sentences.js";
import { accessCode, forgetAccessCode, openAccessCode, setAccessCode } from "./access-code.js";
import { AtTheScreen, LINGER, PASSING, SIGNING,             } from "./at-the-screen.js";
import { band } from "./bands.js";
import { consentCard, entryPage, storedBadge,          } from "./consent.js";
import { h, setText } from "./dom.js";
import { HomeScreen } from "./home.js";
import { mockBand } from "./mock-band.js";
import { SampleSigner } from "./sample.js";
import { FAULTS, forgetInvitation, isInvited, openInvitation, REFUSED, takeInvitation, withSpareCode } from "./invitation.js";

const root = document.getElementById("app") ;
const server = new HttpApi(document.querySelector                 ('meta[name="eyeline-api"]') .content);
/** Set while a visitor uses their own Sign-Speak key. Then nothing at all goes to our server. */
let own                   = null;
const api = () => own ?? server;
const camera = new Camera();
const mixer = new Mixer("audio/dana.mp3");
const recorder = new ClipRecorder(() => camera.recorded());
/**
 * The part of the address after # is never sent to a server by the browser.
 * k=code, invite=id.word (a community's link), scenario=name (simulation only), sample=a.mp4,b.mp4 (synthetic signer), tape=1 (offer to save this visit as a recording).
 */
const params = new URLSearchParams(location.hash.slice(1));
openAccessCode(params.get("k"));
const invitation = takeInvitation(params);
/** The code leaves the address bar at once, so that a shared screen or a video does not show it. A reload of this tab still knows it. */
if (params.has("k") || invitation) { params.delete("k"); history.replaceState(null, "", `${location.pathname}${location.search}${String(params) ? `#${decodeURIComponent(String(params))}` : ""}`); }
else if (history.state) history.replaceState(null, ""); // an earlier version of this page kept the code there
const samples = (params.get("sample") ?? "").split(",").filter((s) => /^[\w-]+\.(?:mp4|webm)$/.test(s));
const taping = params.get("tape") === "1";

let health                                                 = null;
let channel                 = null;
let look                               = "camera";
let screen                    = null;
let tape                      = null;

const vision = new Vision(camera.video, (s, aspect) => {
  // With two people in the picture nobody is cut out.
  camera.follow(s.faces.length === 1 ? s.faces[0].box : s.faces.length ? { x: 0, y: 0, w: 1, h: 1 } : null);
  screen?.note(slow ? "This device is slow. Press Sign or Space." : ["Raise your hands to sign", "I see one hand"][s.hands.length] ?? "Both hands in view");
  if (look === "camera") controller.onSample(s, aspect); },
  (on) => { slow = on; controller.setSlow(on); });
let slow = false;

/** The simulation promises that no picture leaves this device, so it sends an empty stand-in for the clip. */
const clipApi          = {
  sendClip: (o) => own ? api().sendClip(o) : withSpareCode((code) => server.sendClip({ ...o, code, ...(health?.mode === "live" ? {} : { file: new Blob([new Uint8Array(16)], { type: o.file.type }) }) })),
  clipResult: (id) => api().clipResult(id),
};

const deps       = {
  clock: systemClock, store: new BrowserStore(),
  api: { session: (o) => own ? own.session() : withSpareCode((code) => server.session({ ...o, code: code || undefined })), beat: (o) => api().beat(o), end: (id) => api().end(id), say: (o) => api().say(o) },
  interpret: rulesInterpreter, newId: taping ? countedIds() : undefined,
  openChannel(grant              ) {
    camera.keep(grant.transport === "webrtc");
    const mine = own ;
    if (grant.transport === "webrtc") channel = new WebRtcChannel({ ...(grant.clientSecret ? { clientSecret: grant.clientSecret, iceServers: grant.iceServers } : { door: { call: (offer) => server.call(grant.leaseId, offer), ice: (f) => server.ice(grant.leaseId, f) } }), ...(own ? { hangUp: (id        ) => mine.hangUp(id) } : {}), media: { audio: mixer.open(), video: camera.track() } });
    else channel = new MockChannel({ clock: systemClock, scenario: asScenario(grant.transport === "mock" ? grant.scenario : ""), onSimSpeech: (cb) => mixer.onHousemate(cb) });
    return tape ? tape.channel(channel) : channel;
  },
  openClips: () => new ClipChannel({ clock: systemClock, api: clipApi, take: () => recorder.take(), code: accessCode() }),
  onInput: (i) => tape?.input(i),
  watch: () => void watch(), ownKey: () => !!own, codeRefused: () => void codeRefused(), useKey: () => void useKey(), invited: isInvited,
  media: {
    async startCamera() {
      if (samples.length) { await camera.startSample(`samples/${samples[0]}`); camera.track(); return; }
      await camera.start();
      camera.track();
      screen?.note("Loading. Press Sign or Space until then.");
      vision.start().catch((e) => {
        console.warn("Vision models did not load:", e instanceof Error ? e.message : e);
        // Without head direction nothing can wait for anyone.
        controller.setFacing(true);
        screen?.note("I can't follow head direction here. Press Sign or Space.");
      });
    },
    stopCamera() { vision.stop(); recorder.stop(); camera.stop(); },
    setStreaming: (on, behind) => camera.setStreaming(on, behind), setRecording: (on) => recorder.enable(on),
    startMic: () => mixer.startMic(), stopMic: () => mixer.stopMic(),
    playHousemate: (t) => mixer.playHousemate(t), playSpeech: (b) => mixer.playSpeech(b),
    clipBegin: () => recorder.begin(), clipTake: () => recorder.take(), clipDrop: () => recorder.drop(),
    stop() { vision.stop(); recorder.stop(); camera.end(); mixer.close(); },
  },
};
const controller             = new Controller(deps);
const sampleSigner = samples.length ? new SampleSigner(controller, camera, samples) : null;

function setLook(mode             ) { look = mode; if (mode !== "camera") controller.setFacing(mode === "facing"); }

/** `again` really tries the same thing again. Without it the button leads to the first page. */
function message(title        , body        , again             ) {
  root.replaceChildren(h("main", { className: "consent" }, storedBadge(), h("h1", {}, title), h("p", {}, body),
    h("div", { className: "row" }, h("button", { type: "button", on: { click: () => (again ?? showEntry)() } }, again ? "Try again" : "Other ways in"), h("button", { type: "button", id: "watch", on: { click: () => void watch() } }, "Watch a recorded session"))));
}

/** Three ways in. Nothing is asked for and nothing is sent before one of them is chosen. */
function showEntry() {
  dropKey(); screen = null; look = "camera";
  document.body.dataset.status = "consent";
  root.replaceChildren(entryPage({ onWatch: () => void watch(), onKey: () => void showConsent("key"), onCode: () => void showConsent("code") }));
}
function dropKey() { own?.forget(); own = null; }
/** Hangs up while the key still works, then starts the page anew: nothing of the key is left in memory. */
async function forgetKey() {
  await Promise.race([controller.leave(), new Promise((ok) => { setTimeout(ok, 1500); })]);
  dropKey(); forgetAccessCode(); forgetInvitation(); location.reload();
}
/** Back to the field, with the reason next to it. The person agreed a moment ago, on this page: the boxes stay as they were. */
let agreedCamera = false;
async function codeRefused() {
  const why = accessCode() ? "That code was not accepted. Check it and try again." : "Enter your access code to start.";
  const wasInvited = isInvited();
  forgetAccessCode(); forgetInvitation(); screen = null;
  await controller.backToConsent();
  // Whoever came with a community's link never saw a code, so there is nothing to type again.
  if (wasInvited) { document.body.dataset.status = "consent"; return message(...REFUSED); }
  await showConsent("code", { camera: agreedCamera, why });
}

/** From a used-up code to the visitor's own key. The code is not needed there. */
async function useKey() {
  forgetAccessCode(); forgetInvitation(); screen = null;
  await controller.backToConsent();
  await showConsent("key");
}
async function openInvited() {
  document.body.dataset.status = "consent";
  root.replaceChildren(h("p", { className: "loading" }, "Opening your invitation"));
  const fault = await openInvitation();
  if (fault) return message(...FAULTS[fault], fault === "offline" ? () => void openInvited() : undefined);
  await showConsent("code");
}

async function showConsent(way     , refused                                   ) {
  screen = null; look = "camera";
  document.body.dataset.status = "consent";
  if (way === "code" && !(refused && health)) {
    root.replaceChildren(h("p", { className: "loading" }, "Opening Eyeline"));
    try { health = await server.health(); } catch { health = null; }
    if (!health?.ready) return message("Access codes don't work right now", "Our server is not reachable or not set up. Your own Sign-Speak key and the recorded session work without it.", () => void showConsent("code"));
  } else if (way === "key") health = null;
  const mock = way === "code" && health?.mode === "mock";
  // While someone reads the page. A failure shows up when the camera starts.
  void vision.prepare().catch(() => {});
  root.replaceChildren(consentCard({
    way, mock, sample: samples.length > 0, askCode: !accessCode() && (!samples.length || !!refused), refused, invited: way === "code" && isInvited(), onBack: showEntry,
    onStart: async ({ camera: useCamera, ticked, secret }) => {
      if (typeof RTCPeerConnection === "undefined" || !HTMLCanvasElement.prototype.captureStream) return "This browser can't run the live version. Try the newest Chrome, Edge or Safari, or watch the recorded session.";
      mixer.open();
      if (way === "key") {
        const mine = new DirectApi(secret);
        try { await mine.check(); } catch (e) { const f = e              ; if (f.code === "bad_key") return "Sign-Speak did not accept this key. Please check it."; if (f.status === 0) return "Sign-Speak can't be reached. Please check the connection."; if (f.status === 403) return "Sign-Speak knows this key but does not allow it here. It has to be a secret key with access to IRIS 5."; }
        own = mine;
      } else if (secret) setAccessCode(secret);
      agreedCamera = ticked;
      tape = taping ? new TapeRecorder(systemClock, mock ? "mock" : "live") : null;
      const c = tape ? tape.controls(controller) : controller;
      const top = h("div", { id: "top-bands" },
        mock ? mockBand(controller, () => (channel instanceof MockChannel ? channel : null), setLook) : null,
        own ? band("own-key", "Your own Sign-Speak key is in use.", "It is only in this page's memory.", ["Forget key", () => void forgetKey()]) : null,
        samples.length ? band("sample", "Sign-Speak's avatar is used as camera input.", "This tests our plumbing. It says nothing about accuracy with real signers.") : null,
        tape ? band("recorded", "Recording this visit's events.", "No picture and no sound are in the file.", ["Save the recording", saveTape]) : null);
      screen = new HomeScreen(c, { video: camera.video, topBands: top, mock, signer: samples.length ? STAND_IN : null, onZoom: (on) => camera.setManualZoom(on) });
      root.replaceChildren(screen.el);
      screen.render(controller.view());
      screen.el.querySelector             ("#stage") .focus();
      void controller.start({ camera: useCamera, guide: !samples.length, code: own ? undefined : accessCode() || undefined, scenario: params.get("scenario") ?? undefined });
      return null;
    },
  }));
}

function saveTape() {
  const a = h("a", { href: URL.createObjectURL(new Blob([tape .text(new Date().toISOString().slice(0, 10))], { type: "application/x-ndjson" })), download: "session.jsonl" });
  a.click();
}

/** The recorded session: the same screens, driven by a file. Asks for nothing and sends nothing. */
async function watch() {
  await controller.leave();
  screen = null;
  const file = await fetch("recorded/session.jsonl").then((r) => (r.ok ? r.text() : null)).catch(() => null);
  if (!file) return message("The recorded session did not load", "Please check the connection and try again.", () => void watch());
  const t = parseTape(file);
  const live = t.head.source === "live", madeOn = new Date(`${t.head.made}T12:00:00`).toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric" });
  let over = false;
  // The recording has its own clock, so that a reader can stop it and go on when they are ready.
  const clock = new ManualClock(Date.now());
  let paused = false, skipping = false;
  let last = performance.now();
  /** The moment on the screen, how much longer it stays, and whether to stop at the next one. */
  let beat         = "connect", linger = 0, stopNext = false;
  const timer = setInterval(() => {
    const now = performance.now(), ms = Math.min(200, now - last); last = now;
    if (paused || skipping) return;
    if (linger > 0) { linger -= ms; return; }
    clock.advance(beat === "connect" ? ms * 4 : ms); // nobody needs to watch a connection being made
  }, 50);
  const stop = (on         ) => { paused = on; setText(pause, on ? "Resume" : "Pause"); person.pause(on); };
  const signer = RECORDED_SIGNER;
  const noteVideo = fetch(signer.clips.note).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
  const player             = new Controller(tapeDeps(t, clock, () => player, () => { over = true; stopNext = false; stop(false); end.replaceChildren(more("The recording is over.")); const had = [pause, next].includes(document.activeElement                     ); pause.hidden = next.hidden = true; setText(again, "Watch again"); setText(leaveIt, "Back to the start"); person.finish(); if (had) again.focus(); },
    () => noteVideo));
  // A phone has room for two words more than the title: that there is no sound. The rest is in `more`, which it leaves out.
  const more = (text        ) => h("span", { className: "more" }, text);
  const end = h("span", {}, more(live ? `Made on ${madeOn}, with Sign-Speak's avatar. ` : "Simulated recognition. "), "No sound.", more(" Looks away are scripted, some waits are shorter or longer."));
  const leave = () => { void player.leave(); location.reload(); };
  const pause = h("button", { type: "button", id: "pause", on: { click: () => { stopNext = false; stop(!paused); } } }, "Pause");
  const next = h("button", { type: "button", id: "next-step", on: { click: () => void skip() } }, "Next step");
  /** Runs quickly to the next moment and waits there for as long as the reader wants. Signing is played, not stopped at its first picture. */
  const skip = async () => {
    if (skipping) return;
    skipping = true; stopNext = false; stop(false);
    const from = beat;
    for (let ms = 0; ms < 30_000 && !over && (beat === from || PASSING.has(beat)); ms += 50) { clock.advance(50); await new Promise((ok) => { setTimeout(ok); }); }
    skipping = false; last = performance.now();
    if (over) return;
    linger = 0; stopNext = SIGNING.has(beat);
    if (!stopNext) stop(true);
  };
  const again = h("button", { type: "button", id: "replay", on: { click: () => { off(); clearInterval(timer); void player.leave(); void watch(); } } }, "Start over");
  const leaveIt = h("button", { type: "button", id: "leave-recording", on: { click: leave } }, "Leave");
  const person = new AtTheScreen({ clips: signer.clips, rest: signer.rest, label: signer.simulated, buttons: [pause, next, again, leaveIt] });
  const el = new HomeScreen(player, { video: document.createElement("video"), recorded: true, signer: signer.simulated, person: person.el,
    topBands: h("div", { id: "top-bands" }, h("div", { className: "band recorded", role: "region", "aria-label": "Recorded session" }, h("strong", {}, "Recorded session, not live."), end)) });
  root.replaceChildren(el.el);
  el.el.addEventListener("click", (e) => { if (!person.el.contains(e.target        )) person.hint(); });
  const off = player.subscribe((v) => {
    if (over) return;
    el.render(v); person.update(v);
    const id = person.beat;
    if (id === beat) return;
    beat = id; linger = skipping ? 0 : LINGER[id] ?? 0;
    if (stopNext) { stopNext = false; stop(true); }
  });
  el.el.querySelector             ("#stage") .focus();
  void player.start({ camera: true, guide: true });
}

let cameraOn = false;
controller.subscribe((v) => {
  // A simulated head direction chosen before the camera was ready applies once it is.
  if (v.facts.camera !== cameraOn) { cameraOn = v.facts.camera; if (cameraOn && look !== "camera") queueMicrotask(() => setLook(look)); }
  if (v.phase === "home") screen?.render(v); else if (screen) { forgetAccessCode(); forgetInvitation(); showEntry(); } // "Erase all" also forgets the access code
  camera.steady(v.facts.turn !== "none");
  sampleSigner?.onView(v);
  // During the visit the simulation reads the sentence of the step, however often someone signs.
  if (channel instanceof MockChannel) channel.setExpected(({ answer: SENTENCES.answer, note: SENTENCES.note, ask: SENTENCES.ask }                                    )[v.guide]?.sign ?? null);
});

document.addEventListener("keydown", (e) => {
  if (!screen || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  const c = tape ? tape.controls(controller) : controller;
  const t = e.target               ;
  if (e.key === "Escape") { const o = controller.view().card?.options.find((x) => x.id === "close" || x.id === "cancel"); if ((!o || t.closest('#panel, [data-key="more"]')) && screen.closePanel()) return; if (o) c.pick(o.id); return; }
  if (!screen.shortcuts || t.closest("input, select, textarea")) return;
  if (e.key === " " && !t.closest("button, a, summary")) { e.preventDefault(); c.toggleTurn(); }
  else if (/^[123]$/.test(e.key)) c.choose(Number(e.key));
});
// A link pasted into a tab that is already open only changes the part after #.
window.addEventListener("hashchange", () => { const p = new URLSearchParams(location.hash.slice(1)); if (p.has("k") || /invite/i.test(location.hash)) location.reload(); });
window.addEventListener("pagehide", () => { void controller.leave(); dropKey(); });
document.addEventListener("visibilitychange", () => controller.setHidden(document.hidden));
if (invitation) void openInvited(); else if (accessCode() || samples.length || params.has("scenario")) void showConsent("code"); else showEntry();
