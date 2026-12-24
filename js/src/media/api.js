import { ApiFailure,                        } from "../app/ports.js";
import { retryAfter,                   } from "../channel/channel.js";

/** Our own Edge Function. Bodies go as plain text so the browser needs no preflight. */
export class HttpApi                         {
  #base        ;
  constructor(base        ) { this.#base = base.replace(/\/$/, ""); }
  #post(path        , body         , keepalive = false) { return this.#call(path, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "text/plain" }, keepalive }); }
  async #call(path        , init             )                    {
    let res          ;
    try { res = await fetch(this.#base + path, { credentials: "omit", ...init }); }
    catch { throw new ApiFailure(0, "network", "The server can't be reached."); }
    if (res.ok) return res;
    const b = await res.json().catch(() => null)                                                                                                                                        ;
    throw new ApiFailure(res.status, b?.error?.code ?? (res.status === 429 ? "rate_limited" : "http"), b?.error?.message ?? `HTTP ${res.status}`, { retry_after_ms: retryAfter(res.headers) ?? undefined, ...b?.error });
  }
  async health()                                                   { return (await fetch(`${this.#base}/health`, { credentials: "omit" })).json(); }
  async session(o                               ) { return (await this.#post("/session", o)).json()                         ; }
  async call(leaseId        , offer        ) { return (await this.#post("/call", { leaseId, offer })).json()                                                                           ; }
  async ice(leaseId        , fragment        ) { await this.#post("/call/ice", { leaseId, fragment }); }
  async beat(o                            ) { return (await this.#post("/lease/beat", o)).json()                           ; }
  async end(leaseId        ) { await this.#post("/lease/end", { leaseId }, true); }
  async say(o                           ) { return (await this.#post("/say", o)).arrayBuffer(); }
  async sendClip(o                                    ) {
    const form = new FormData();
    form.append("code", o.code); form.append("durationMs", String(Math.round(o.durationMs)));
    form.append("file", o.file, o.file.type.includes("mp4") ? "clip.mp4" : "clip.webm");
    return (await this.#call("/clip", { method: "POST", body: form })).json()                           ;
  }
  async clipResult(id        ) { return (await this.#call(`/clip/${encodeURIComponent(id)}`, { method: "GET" })).json()                                     ; }
}
