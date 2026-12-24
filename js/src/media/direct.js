import { API_BASE, READ, SECRET_TTL_SEC, sessionConfig, TTS } from "../../supabase/functions/_shared/assumptions.js";
import { ApiFailure,                        } from "../app/ports.js";
import { retryAfter,                   } from "../channel/channel.js";

                                                       

/**
 * Sign-Speak straight from this page, with a key the visitor typed in. Our own server is not part of it: no place, no
 * budget, no access code. The key lives in this one field until `forget()` or until the tab closes. It is written
 * nowhere, and it goes only into the Authorization header of requests to Sign-Speak. Errors carry a code and no text,
 * because a service may repeat part of a key in its message.
 */
export class DirectApi                         {
  #key        ;
  #work = new Map              ();
  constructor(key        ) { this.#key = key.trim(); }

  /** A key has no spaces and only plain characters. Anything else would not even fit into a header. */
  static looksRight(key        )          { return /^[\x21-\x7e]{12,300}$/.test(key.trim()); }

  async #call(method        , path        , body           , headers                         = {}, keepalive = false)                    {
    if (!this.#key) throw new ApiFailure(401, "bad_key", "No key");
    let res          ;
    try { res = await fetch(API_BASE + path, { method, body, keepalive, credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer", redirect: "error", headers: { Authorization: `Bearer ${this.#key}`, ...headers } }); }
    catch { throw new ApiFailure(0, "network", "Sign-Speak can't be reached"); }
    if (res.ok) return res;
    const b = await res.json().catch(() => null)                                        ;
    throw new ApiFailure(res.status, res.status === 401 ? "bad_key" : b?.error?.code ?? "http", `HTTP ${res.status}`, { retry_after_ms: retryAfter(res.headers) ?? undefined });
  }
  async #json   (method        , path        , body          , headers                         = {})             {
    return (await this.#call(method, path, body === undefined ? undefined : JSON.stringify(body), body === undefined ? headers : { "Content-Type": "application/json", ...headers })).json()              ;
  }

  /** Lists the models: costs nothing and tells whether the key is accepted. */
  async check()                { await this.#call("GET", "/models"); }

  async session()                        {
    const s = await this.#json                                                                   ("POST", "/realtime/client_secrets", { expires_after_seconds: SECRET_TTL_SEC, session: sessionConfig() });
    return { transport: "webrtc", leaseId: "own", leaseSeconds: 1200, clientSecret: s.client_secret.value, iceServers: s.ice_servers };
  }
  /** There is no lease with your own key. The call ends when it is left alone, as always. */
  async beat() { return { remainingSeconds: 1200 }; }
  async end() { /* the call itself is hung up by its channel */ }
  /** The client secret of a call lasts a minute; the key can end the call at any time. */
  async hangUp(callId        ) { await this.#call("DELETE", `/realtime/calls/${encodeURIComponent(callId)}`, undefined, {}, true); }
  async say(o                  ) { return (await this.#call("POST", "/audio/speech", JSON.stringify({ model: TTS.model, input: o.text, voice: TTS.voice }), { "Content-Type": "application/json" })).arrayBuffer(); }

  async sendClip(o                ) {
    const form = new FormData();
    form.append("purpose", "input"); // must come before `file`
    form.append("file", o.file, o.file.type.includes("mp4") ? "clip.mp4" : "clip.webm");
    const f = await (await this.#call("POST", "/files", form)).json()                  ;
    const id = crypto.randomUUID();
    this.#work.set(id, { fileId: f.id, jobId: null });
    return { id };
  }
  async clipResult(id        )                                    {
    const w = this.#work.get(id), still = { status: "processing"         , text: null, segments: [] };
    if (!w) throw new ApiFailure(404, "not_found", "Unknown clip");
    try {
      if (!w.jobId) {
        const f = await this.#json                    ("GET", `/files/${encodeURIComponent(w.fileId)}`);
        if (f.status === "processing") return still;
        if (f.status !== "ready") { this.#drop(id); return { ...still, status: "failed" }; }
        w.jobId = (await this.#json                ("POST", "/sign/translations", { model: READ.model, input: { file_id: w.fileId } }, { "Idempotency-Key": id })).id;
        return still;
      }
      const t = await this.#json                                                                                                                                           ("GET", `/sign/translations/${encodeURIComponent(w.jobId)}`);
      if (t.status === "queued" || t.status === "in_progress") return still;
      this.#drop(id);
      return { status: t.status === "completed" ? "completed" : "failed", text: t.text, confidence: t.confidence, segments: t.segments ?? [] };
    } catch (e) {
      // A lost answer or a busy service: the page asks again in a moment. Anything else is over.
      if (e instanceof ApiFailure && (e.status === 0 || e.status === 409 || e.status === 429 || e.status >= 500)) return still;
      this.#drop(id); throw e;
    }
  }
  #drop(id        ) { const w = this.#work.get(id); this.#work.delete(id); if (w) void this.#call("DELETE", `/files/${encodeURIComponent(w.fileId)}`, undefined, {}, true).catch(() => {}); }

  /** Asks Sign-Speak to delete clips that are still there, then drops the key. */
  forget() { for (const id of [...this.#work.keys()]) this.#drop(id); this.#key = ""; }
  get empty() { return !this.#key; }
}
