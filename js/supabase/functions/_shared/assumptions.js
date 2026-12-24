/**
 * Everything we assume about the Sign-Speak API lives in this one file.
 *
 * `status: "documented"` means the public docs or openapi/asyncapi say so.
 * `status: "measured"` means it held in our own tries on 23 December 2026 (laptop, avatar and synthetic sound as input).
 * `status: "failed"` means it did not hold; `ifWrong` is what the product does instead.
 * `status: "to_measure"` means nobody has tried it yet.
 * docs/API_NOTES.md is the human-readable version of the same list.
 */
export const API_BASE = "https://api.sign-speak.com/v1";
export const EVENTS_CHANNEL = "sign-speak-events";

/** Video we send. One canvas track for the whole call. */
export const VIDEO = { width: 640, height: 480, fps: 30 }         ;

/** Quiet time between the end of our own speech and `asr.unmute` (T6). 400 ms let our own words through in 2 of 4 tries, 800 ms in none of 4. */
export const UNMUTE_TAIL_MS = 1_200;

/** Playback starts this long before the sentence. `segment.start` is always about 0.3 and says nothing more (T7). */
export const PLAYBACK_LEAD_SEC = 0.4;

/** We give up on a final transcript after this long and offer repair. The slowest we saw took 4.45 s; after black pictures none comes at all (A5). */
export const FINAL_TIMEOUT_MS = 5_000;

/** After this long without `session.admitted` the page says it is still connecting (spec section 2). */
export const ADMIT_SLOW_MS = 12_000;

/** Our own cap on one spoken message, below the documented 4,096. */
export const SAY_MAX_CHARS = 200;

export const TTS = { model: "tts.1", voice: "default-female" }         ;
/**
 * One reading model for all four moments. The larger ones (view, gaze) read the same sentences, slower and at 1.6 to 2.4
 * times the price; the older ones read worse. REST is not more accurate than live and about ten times slower.
 */
export const READ = { model: "iris.5.glance", interim: "iris.5.glimpse", interimHz: 3 }         ;

                                                                   

/**
 * The session we mint. It cannot change after minting (`session_update_not_allowed`). No avatar in it: with slg and asr
 * together it signs, and bills, every caption by itself.
 */
export function sessionConfig(o                 = {}) {
  return {
    modalities: ["slr", "asr"],
    slr: {
      model: READ.model,
      fps: VIDEO.fps,
      interim: { model: READ.interim, rate_hz: READ.interimHz },
      ...(o.signActivityDetection ? { sign_activity_detection: { enabled: true, autotrigger: false } } : {}),
    },
    asr: { model: "asr.1" },
  };
}

/** Preview header. T2 failed (the "idle" event comes 2.8 to 4.2 s late), so it stays off. */
export const SAD_BETA = "sign-activity-detection";
export const SAD_ENABLED = false;
export const SECRET_TTL_SEC = 60;

                                                                                                                                                     

export const CHECKED               = [
  { id: "T1", what: "slr, asr and slg work in one session. The avatar signs and bills every caption until slg.disable, so slg is not in ours", where: "sessionConfig", status: "measured", ifWrong: "Drop slg from the session and use REST generations" },
  { id: "T2", what: "Sign Activity Detection tells when signing ends, without delay", where: "SAD_ENABLED", status: "failed", ifWrong: "It stays off" },
  { id: "T3", what: "Going from black frames to the camera keeps the first signs, with preroll and a lowest bit rate in the answer", where: "src/channel/live.ts", status: "measured", ifWrong: "Stream the camera for the whole session and change the consent text" },
  { id: "T4", what: "Muted asr and an idle connection use no input quota and no credit", where: "asr.mute right after admission", status: "measured", ifWrong: "Drop asr outside captions, shorten the lease" },
  { id: "T5", what: "A 5 s webm clip is translated within 6 s", where: "signspeak.ts translate", status: "failed", ifWrong: "Median about 12 s: no second reading; short clips are called slower. webm itself is accepted when recorded in one piece" },
  { id: "T6", what: "A 400 ms tail keeps our own speech out of asr", where: "UNMUTE_TAIL_MS", status: "failed", ifWrong: "1200 ms; the echo filter stays on. A loudspeaker in a room is not measured" },
  { id: "T7", what: "segment.start lines up with the local clip within 1 s", where: "PLAYBACK_LEAD_SEC", status: "measured", ifWrong: "Play from the start of the utterance" },
  { id: "A1", what: "asr.mute is accepted straight after session.admitted", where: "controller", status: "measured", ifWrong: "Wait for the first asr event" },
  { id: "A2", what: "A canvas captureStream track is accepted like a camera track", where: "media/camera.ts", status: "measured", ifWrong: "Send the camera track and stop it when away" },
  { id: "A3", what: "asr.transcript.done splits speech into sentence-sized lines", where: "attention", status: "measured", ifWrong: "Split lines by segment" },
  { id: "A4", what: "Signed commands come back as plain English close to our rules, for chosen sentences", where: "core/intents.ts", status: "measured", ifWrong: "Approval cards and numbered choices" },
  { id: "A5", what: "Empty signing yields slr.transcript.done with empty text, not silence", where: "FINAL_TIMEOUT_MS", status: "failed", ifWrong: "The timeout covers it" },
];
