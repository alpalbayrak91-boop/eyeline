                                               
import { h } from "./dom.js";

const once = (v                  , name        , ms = 4000) => new Promise      ((ok) => { const t = setTimeout(ok, ms); v.addEventListener(name, () => { clearTimeout(t); ok(); }, { once: true }); });

/**
 * Plays a signer's own recording from the second where the answer begins to where signing stopped.
 * Browser recordings often carry no length, which makes jumping inside them fail; the length is found first.
 */
export function ownVideo(ref         , load                                      , o                                                                                                                                                  )              {
  const v = h("video", { className: "own", "aria-label": o.label, playsinline: true, preload: "auto" });
  v.muted = true;
  const status = h("p", { className: "small" }, "Opening your video");
  const from = () => Math.max(0, Math.min(ref.from, Number.isFinite(v.duration) ? Math.max(0, v.duration - 0.2) : ref.from));
  const start = async (rate = 1) => {
    v.pause();
    v.currentTime = from(); await once(v, "seeked");
    v.playbackRate = rate; v.dataset.from = String(v.currentTime);
    await v.play().catch(() => {});
  };
  const again = h("button", { type: "button", disabled: true, "data-key": "again", on: { click: () => void start() } }, o.autoplay ? "Again" : "Play my signing");
  const slow = h("button", { type: "button", disabled: true, "data-key": "slow", on: { click: () => void start(0.5) } }, "0.5x");
  v.addEventListener("timeupdate", () => { if (ref.to !== undefined && v.currentTime >= ref.to && !v.paused) v.pause(); });
  const box = h("div", { className: "own-box" }, h("div", { className: "framed" }, o.above ? h("p", { className: "on-frame" }, o.above) : null, v), h("div", { className: "row" }, again, o.autoplay ? slow : null), status);
  void (async () => {
    const blob = await load(ref.id);
    if (!blob) { v.parentElement?.remove(); again.remove(); slow.remove(); status.textContent = "The video of this one is not here."; return; }
    const url = URL.createObjectURL(blob);
    v.src = url;
    if (v.readyState < 1) await once(v, "loadedmetadata", 8000);
    if (!Number.isFinite(v.duration)) { v.currentTime = 1e7; await once(v, "seeked"); }
    again.disabled = slow.disabled = false;
    status.remove();
    v.dataset.ready = "1";
    if (o.autoplay) await start(); else { v.currentTime = from(); }
    // The picture stays loaded in the element; the address is freed when the card is gone.
    const watch = setInterval(() => { if (!v.isConnected) { clearInterval(watch); URL.revokeObjectURL(url); } }, 2000);
  })();
  return box;
}
