                                                         

/** Head direction from MediaPipe's 4x4 face matrix (column-major), in degrees. */
export function headDirection(m                   )                                 {
  const x = m[8], y = m[9], z = m[10], deg = 180 / Math.PI;
  return { yaw: Math.atan2(x, z) * deg, pitch: Math.atan2(-y, Math.hypot(x, z)) * deg };
}
export function toFace(points         , matrix                   )       {
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
  for (const p of points) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return { ...headDirection(matrix), box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
}
export const toHand = (l         )       => ({ center: { x: (l[0].x + l[9].x) / 2, y: (l[0].y + l[9].y) / 2 }, landmarks: l });
