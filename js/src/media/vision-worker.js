/** Runs the MediaPipe face and hand models off the main thread. Frames come in, points go out; nothing is kept. */
                                                     
import { toFace, toHand } from "./points.js";

                                                                                                                         
                       
                                                                      
                                                                                                                                                                      
                                                                                                              
 
                                                                                                         
                                                                                                                      

/** Center-50% second-pass window for distant signers missed by short-range BlazeFace. */
const ZOOM_CROP = { sx: 0.25, sy: 0.18, sw: 0.5, sh: 0.5 }         ;

const reply = (m            ) => (self                                                   ).postMessage(m);
let detect                                                     = null;

const MOVED = { by: 0.06, squares: 4 };

async function init(base        ) {
  const v = (await import(base + "vision_bundle.mjs"))               ;
  const files = await v.FilesetResolver.forVisionTasks(base + "wasm");
  const o = (model        , more        ) => ({ baseOptions: { modelAssetPath: base + model, delegate: "CPU" }, runningMode: "VIDEO", ...more });
  const face = await v.FaceLandmarker.createFromOptions(files, o("face_landmarker.task", { numFaces: 2, outputFacialTransformationMatrixes: true }));
  // The second look takes single pictures: following a face between two different views loses the smallest ones.
  const again = await v.FaceLandmarker.createFromOptions(files, { ...o("face_landmarker.task", { numFaces: 2, outputFacialTransformationMatrixes: true }), runningMode: "IMAGE" });
  const hand = await v.HandLandmarker.createFromOptions(files, o("hand_landmarker.task", { numHands: 2 }));
  const light = new OffscreenCanvas(16, 12).getContext("2d", { willReadFrequently: true }) ;
  let zoomCanvas                         = null;
  let zoomCtx                                           = null;
  // Small enough that camera noise averages out; a moving hand changes several of these squares.
  const small = new OffscreenCanvas(32, 24).getContext("2d", { willReadFrequently: true }) ;
  small.imageSmoothingQuality = "high";
  let before                      = null;
  const moved = (image             )          => {
    small.drawImage(image, 0, 0, 32, 24);
    const d = small.getImageData(0, 0, 32, 24).data, now = new Float32Array(768);
    let changed = 0;
    for (let i = 0; i < 768; i++) { now[i] = (d[i * 4] + 2 * d[i * 4 + 1] + d[i * 4 + 2]) / 1020; if (before && Math.abs(now[i] - before[i]) > MOVED.by) changed++; }
    before = now;
    return changed >= MOVED.squares;
  };
  let n = 0, luma = 0.5, lastFaceT = 0, lastHandT = 0;
  detect = (image, t) => {
    const tf = Math.max(t, lastFaceT + 1); lastFaceT = tf;
    const th = Math.max(t, lastHandT + 1); lastHandT = th;
    const f = face.detectForVideo(image, tf), h = hand.detectForVideo(image, th);
    if (n++ % 15 === 0) {
      light.drawImage(image, 0, 0, 16, 12);
      const d = light.getImageData(0, 0, 16, 12).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      luma = sum / (d.length / 4) / 255;
    }
    let faces = f.faceLandmarks.flatMap((p, i) => (f.facialTransformationMatrixes[i] ? [toFace(p, f.facialTransformationMatrixes[i].data)] : []));
    if (!faces.length && image.width >= 64 && image.height >= 48) {
      if (!zoomCanvas || zoomCanvas.width !== image.width || zoomCanvas.height !== image.height) {
        zoomCanvas = new OffscreenCanvas(image.width, image.height);
        zoomCtx = zoomCanvas.getContext("2d");
      }
      if (zoomCtx && zoomCanvas) {
        const { sx, sy, sw, sh } = ZOOM_CROP;
        zoomCtx.drawImage(image, image.width * sx, image.height * sy, image.width * sw, image.height * sh, 0, 0, zoomCanvas.width, zoomCanvas.height);
        const f2 = again.detect(zoomCanvas);
        faces = f2.faceLandmarks.flatMap((p, i) => {
          const mat = f2.facialTransformationMatrixes[i];
          if (!mat) return [];
          const mapped = p.map((pt) => ({ x: sx + pt.x * sw, y: sy + pt.y * sh, z: pt.z !== undefined ? pt.z * sw : undefined }));
          return [toFace(mapped, mat.data)];
        });
      }
    }
    return { t, faces, hands: h.landmarks.map(toHand), luma, moved: moved(image) };
  };
}

self.addEventListener("message", (e) => {
  const m = (e                          ).data;
  if (m.type === "init") init(m.base).then(() => reply({ type: "ready" }), (err) => reply({ type: "failed", message: String(err?.message ?? err) }));
  else {
    let sample         = { t: m.t, faces: [], hands: [] };
    try { if (detect) sample = detect(m.image, m.t); } catch (err) { reply({ type: "failed", message: String((err         )?.message ?? err) }); return; } finally { m.image.close(); }
    reply({ type: "sample", sample });
  }
});
