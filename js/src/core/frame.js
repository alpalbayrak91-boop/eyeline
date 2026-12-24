                                     

/**
 * Which part of the camera picture goes out. When the signer stood far away (face narrower than about a ninth of
 * the picture) our tries came back empty, and the same pictures were read once they were cut around the signer.
 * Numbers are parts of the whole picture, 0 to 1.
 */
export const FRAME = { /** Below this face width the picture is cut. */ smallFace: 0.13, /** The face width we aim for. */ aim: 0.15, maxZoom: 3.2, /** Where the middle of the face goes, from the top. Hands need the room below. */ faceAt: 0.3 }         ;

/** The part to send, or null for the whole picture. Keeps the picture's shape, so both hands stay in for anyone signing at the usual height. */
export function cutFor(face            )             {
  if (!face || face.w <= 0 || face.w >= FRAME.smallFace) return null;
  const size = Math.max(1 / FRAME.maxZoom, Math.min(1, face.w / FRAME.aim));
  if (size > 0.95) return null;
  const keep = (v        ) => Math.min(1 - size, Math.max(0, v));
  return { x: keep(face.x + face.w / 2 - size / 2), y: keep(face.y + face.h / 2 - size * FRAME.faceAt), w: size, h: size };
}

/** Small movements do not move the picture; a new cut only replaces one that no longer fits. */
export function sameCut(a            , b            )          {
  if (!a || !b) return a === b;
  return Math.abs(a.w - b.w) < 0.12 * a.w && Math.abs(a.x - b.x) < 0.12 * a.w && Math.abs(a.y - b.y) < 0.12 * a.w;
}
