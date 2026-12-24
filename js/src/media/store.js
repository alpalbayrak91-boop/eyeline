                                                       
import { EMPTY,                } from "../core/household.js";
                                             

export const DB_NAME = "eyeline";
/** Judge visits: anything older than this is removed the next time the page opens. */
const KEEP_MS = 24 * 3_600_000;

const done =    (r               ) => new Promise   ((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

/** Everything the home saves, in this browser only. `clips` holds the signer's own video of each note. */
export class BrowserStore                      {
  #db                              = null;

  open()                       {
    this.#db ??= new Promise((ok, no) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore("lines", { keyPath: "id" }); r.result.createObjectStore("clips", { keyPath: "id" }); r.result.createObjectStore("state"); };
      r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); this.#db = null; }; ok(r.result); };
      r.onerror = () => { this.#db = null; no(r.error); };
    });
    return this.#db;
  }
  async #in(name        , mode                    ) { return (await this.open()).transaction(name, mode).objectStore(name); }

  async load() {
    const old = Date.now() - KEEP_MS;
    const all = await done((await this.#in("lines", "readonly")).getAll()                      );
    const lines = all.filter((l) => l.at >= old).sort((a, b) => a.at - b.at);
    if (lines.length < all.length) { const s = await this.#in("lines", "readwrite"); for (const l of all) if (l.at < old) s.delete(l.id); }
    // A clip whose note is gone goes too, for example after a reload in the middle of undoing.
    const kept = new Set(lines.map((l) => l.clipId)), clips = await this.#in("clips", "readwrite");
    for (const id of await done(clips.getAllKeys())) if (!kept.has(id          )) clips.delete(id);
    const saved = await done((await this.#in("state", "readonly")).get("household")                                                            );
    const hold = await done((await this.#in("state", "readonly")).get("holdAway")                                                          );
    return { lines, household: saved && saved.at >= old ? saved.value : EMPTY, holdAway: !!hold && hold.at >= old && hold.value };
  }
  async putLine(line      ) { await done((await this.#in("lines", "readwrite")).put(line)); }
  async putHousehold(value           ) { await done((await this.#in("state", "readwrite")).put({ at: Date.now(), value }, "household")); }
  async putHoldAway(value         ) { await done((await this.#in("state", "readwrite")).put({ at: Date.now(), value }, "holdAway")); }
  async putClip(c      ) { await done((await this.#in("clips", "readwrite")).put(c)); }
  async getClip(id        ) { return (await done((await this.#in("clips", "readonly")).get(id)                                )) ?? null; }
  async deleteClip(id        ) { await done((await this.#in("clips", "readwrite")).delete(id)); }
  async eraseLog() { for (const name of ["lines", "clips"]) await done((await this.#in(name, "readwrite")).clear()); }
  async erase() {
    const db = await this.#db?.catch(() => null);
    db?.close();
    this.#db = null;
    await new Promise      ((ok, no) => { const r = indexedDB.deleteDatabase(DB_NAME); r.onsuccess = () => ok(); r.onerror = () => no(r.error); });
  }
}
