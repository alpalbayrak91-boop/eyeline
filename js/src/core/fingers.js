                                       

/**
 * Counts 1, 2 and 3 from 21 hand points (MediaPipe order), on this device.
 *
 * ASL shapes: 1 is the index finger, 2 is index and middle, 3 is thumb, index and middle.
 * Index, middle and ring together is close to ASL W or 6, so it is not accepted as 3.
 */
                              

const angle = (a       , b       , c       ) => {
  const v1 = [a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0)], v2 = [c.x - b.x, c.y - b.y, (c.z ?? 0) - (b.z ?? 0)];
  const dot = v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2];
  return (Math.acos(Math.max(-1, Math.min(1, dot / ((Math.hypot(...v1) * Math.hypot(...v2)) || 1)))) * 180) / Math.PI;
};
const dist = (a       , b       ) => Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));

                                                                                                            

/** `aspect` is image width / height; without it, normalized points are stretched. */
export function extendedFingers(raw         , aspect = 1)           {
  const p = raw.map((q) => ({ x: q.x * aspect, y: q.y, z: (q.z ?? 0) * aspect }));
  const wrist = p[0], palm = dist(p[0], p[9]) || 1;
  const finger = (mcp        ) =>
    angle(p[mcp], p[mcp + 1], p[mcp + 3]) > 150 && dist(p[mcp + 3], wrist) > dist(p[mcp + 1], wrist) * 1.1;
  // A thumb is out when it is straight and its tip is well away from the index knuckle.
  const thumb = angle(p[2], p[3], p[4]) > 150 && dist(p[4], p[5]) > palm * 0.5 && dist(p[4], p[9]) > palm * 0.6;
  return { thumb, index: finger(5), middle: finger(9), ring: finger(13), pinky: finger(17) };
}

export function countFingers(landmarks         , aspect = 1)               {
  if (landmarks.length !== 21) return null;
  const f = extendedFingers(landmarks, aspect);
  if (!f.index || f.ring || f.pinky) return null;
  if (f.middle) return f.thumb ? 3 : 2;
  return f.thumb ? null : 1; // thumb and index is L, not a number
}

/** A count must be held still for `holdMs`. Short dropouts are forgiven. */
export class FingerHold {
  #holdMs        ;
  #graceMs        ;
  #value               = null;
  #since = 0;
  #lastSeen = 0;
  #armed = true;
  constructor(holdMs = 600, graceMs = 150) { this.#holdMs = holdMs; this.#graceMs = graceMs; }
  reset() { this.#value = null; this.#armed = true; }
  update(value              , t        )                                                                  {
    if (value !== null && value === this.#value) this.#lastSeen = t;
    else if (value !== null) { this.#value = value; this.#since = this.#lastSeen = t; this.#armed = true; }
    else if (t - this.#lastSeen > this.#graceMs) { this.#value = null; this.#armed = true; }
    if (this.#value === null) return { value: null, progress: 0, chosen: null };
    const progress = Math.min(1, (t - this.#since) / this.#holdMs);
    if (progress >= 1 && this.#armed) { this.#armed = false; return { value: this.#value, progress: 1, chosen: this.#value }; }
    return { value: this.#value, progress: this.#armed ? progress : 0, chosen: null };
  }
}
