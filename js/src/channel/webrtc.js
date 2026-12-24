import { API_BASE, EVENTS_CHANNEL } from "../../supabase/functions/_shared/assumptions.js";
import { ChannelError, Listeners, retryAfter,                                 } from "./channel.js";
import { keepVideoRate } from "./live.js";
                                                              

/** The call as our own server opens it (POST /call). Hanging up is part of giving the place back. */
                                                                                                                                                                
                                                                                                                                                                                                                                                                                                                                                     

/**
 * A live Sign-Speak call. Follows https://docs.sign-speak.com/guides/realtime.md.
 * Tested in a browser against a local peer connection, and used by hand against the real service (docs/API_NOTES.md).
 */
export class WebRtcChannel                    {
           transport = "webrtc"         ;
  #o               ;
  #pc                           = null;
  #events                        = null;
  #url             = null;
  #callId                = null;
  #pending                             = [];
  #out = new Listeners             ();
  #queue           = [];
  #closed = false;

  constructor(options               ) { this.#o = options; }
  callId() { return this.#callId; }
  onEvent(cb                          ) { return this.#out.add(cb); }

  async open() {
    const { media, iceServers, clientSecret, door } = this.#o;
    const base = this.#o.apiBase ?? API_BASE;
    const pc = (this.#pc = new RTCPeerConnection({ iceServers }));
    const events = (this.#events = pc.createDataChannel(EVENTS_CHANNEL));
    events.onopen = () => { for (const m of this.#queue.splice(0)) events.send(m); };
    events.onmessage = (m) => { let e             ; try { e = JSON.parse(m.data          ); } catch { return; } this.#out.emit(e); };
    // The server reads the first media section as audio and the second as video.
    if (media.audio) pc.addTrack(media.audio); else pc.addTransceiver("audio");
    if (media.video) pc.addTrack(media.video); else pc.addTransceiver("video");
    pc.onicecandidate = ({ candidate }) => { this.#pending.push(candidate); if (this.#callId) this.#soon(!candidate); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === "failed") this.#lost(); };
    events.onclose = () => this.#lost();

    if (door) {
      const offer = await pc.createOffer();
      let r                                       ;
      try { r = await door.call(offer.sdp ); } catch (e) { await this.close(); throw e; }
      if (this.#closed) return;
      this.#callId = r.callId;
      // The relays have to be known before the browser starts to look for ways out.
      pc.setConfiguration({ iceServers: r.iceServers });
      await pc.setLocalDescription(offer);
      await pc.setRemoteDescription({ type: "answer", sdp: keepVideoRate(r.answer) });
      return this.#soon(false);
    }
    await pc.setLocalDescription(await pc.createOffer());
    const res = await fetch(`${base}/realtime/calls`, {
      method: "POST",
      headers: { Authorization: `Bearer ${clientSecret}`, "Content-Type": "application/sdp" },
      body: pc.localDescription .sdp,
    });
    if (res.status !== 201) {
      const body = await res.json().catch(() => null)                                                          ;
      await this.close();
      throw new ChannelError(body?.error?.code ?? (res.status === 429 ? "rate_limited" : "call_failed"), body?.error?.message ?? `HTTP ${res.status}`, res.status, retryAfter(res.headers));
    }
    this.#url = new URL(res.headers.get("Location") , base);
    this.#callId = this.#url.pathname.split("/").pop() ?? null;
    await pc.setRemoteDescription({ type: "answer", sdp: keepVideoRate(await res.text()) });
    this.#soon(false);
  }

  send(event             ) {
    const id = event.event_id ?? crypto.randomUUID();
    const text = JSON.stringify({ ...event, event_id: id });
    if (this.#events?.readyState === "open") this.#events.send(text);
    else if (!this.#closed) this.#queue.push(text);
    return id;
  }

  async close() {
    if (this.#closed) return;
    this.#closed = true;
    if (this.#o.hangUp && this.#callId) await this.#o.hangUp(this.#callId).catch(() => {});
    else if (this.#url) await fetch(this.#url, { method: "DELETE", headers: { Authorization: `Bearer ${this.#o.clientSecret}` }, keepalive: true }).catch(() => {});
    this.#pc?.close();
  }

  /** The browser lost the call. Reported as the contract's own end event so callers have one path. */
  #lost() {
    if (this.#closed) return;
    this.#closed = true;
    this.#out.emit({ type: "session.ended", event_id: "local_lost", client_event_id: null, reason: "worker_error" });
    this.#pc?.close();
  }

  /** Candidates come in a burst; one message carries them all. */
  #gather                                       = null;
  #soon(now         ) {
    if (this.#gather) clearTimeout(this.#gather);
    this.#gather = setTimeout(() => { this.#gather = null; void this.#trickle(); }, now ? 0 : 250);
  }
  /** Candidates as an SDP fragment (RFC 8840). */
  async #trickle() {
    if (!this.#pending.length || !this.#callId || !this.#pc) return;
    const byMid = new Map                  ();
    let done = false;
    for (const c of this.#pending.splice(0)) {
      if (!c || !c.candidate) { done = true; continue; }
      const mid = c.sdpMid ?? "0";
      byMid.set(mid, [...(byMid.get(mid) ?? []), `a=${c.candidate}`]);
    }
    const lines           = [];
    for (const [mid, list] of byMid) {
      const kind = this.#pc.getTransceivers().find((t) => t.mid === mid)?.receiver.track.kind ?? "audio";
      lines.push(`m=${kind} 9 UDP/TLS/RTP/SAVPF 0`, `a=mid:${mid}`, ...list);
    }
    if (done) lines.push("a=end-of-candidates");
    if (this.#o.door) return void await this.#o.door.ice(lines.join("\r\n") + "\r\n").catch(() => {});
    await fetch(this.#url , {
      method: "PATCH",
      headers: { Authorization: `Bearer ${this.#o.clientSecret}`, "Content-Type": "application/trickle-ice-sdpfrag" },
      body: lines.join("\r\n") + "\r\n",
    }).catch(() => {});
  }
}
