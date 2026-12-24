/** What our own tries with the live service taught us (23 December 2026). Values that differ from the documents live here. */

/**
 * After black frames the browser's bandwidth estimate falls to about 30 kbps, and most pictures of the first
 * sentence were never sent. These two lines in the answer keep the encoder from going that low.
 */
export const VIDEO_KBPS = { min: 500, start: 1200 }         ;

/** Adds the lowest and first bit rate to the first video format of an SDP answer. Leaves anything unexpected alone. */
export function keepVideoRate(sdp        , rate                                 = VIDEO_KBPS)         {
  const pt = /^a=rtpmap:(\d+) (?:VP8|VP9|H264|AV1)\/90000\s*$/im.exec(sdp)?.[1];
  if (!pt || /x-google-min-bitrate/.test(sdp)) return sdp;
  const extra = `x-google-min-bitrate=${rate.min};x-google-start-bitrate=${rate.start}`;
  const fmtp = new RegExp(`^(a=fmtp:${pt} [^\\r\\n]*)`, "m");
  return fmtp.test(sdp) ? sdp.replace(fmtp, `$1;${extra}`) : sdp.replace(new RegExp(`^(a=rtpmap:${pt} [^\\r\\n]*)(\\r?\\n)`, "m"), `$1$2a=fmtp:${pt} ${extra}$2`);
}

/**
 * On a completely silent track the last spoken line never became final. A very soft noise, which nobody in the
 * room hears because it only goes into the call, ended it within about a second.
 */
export const FLOOR_GAIN = 0.001;

/** Pictures from before `slr.start` that belong to the sentence. 0.8 s at 30 a second: with less, the first signs got lost when the start came late. */
export const PREROLL_FRAMES = 24;
/**
 * Between two sentences only black leaves this device, and a hand that goes up is noticed about half a second late.
 * So the call gets the picture a little behind real time: from this long before the movement began. Most of that is
 * hidden in the wait at the end of a sentence (hands down for 1.2 s).
 */
export const LEAD_MS = 350;
export const MOST_BEHIND_MS = 1700;
/** When less than this part of the signing was counted by the service, pictures were lost on the way and the reading was wrong. */
export const ARRIVED_BELOW = 0.7;

/** Readings below this are shown as a question first. Not enough alone: a wrong reading once scored 0.98. */
export const UNSURE_BELOW = 0.75;
