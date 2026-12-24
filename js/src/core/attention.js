/**
 * Which spoken lines should wait for this person? Runs only after they turned on "Hold what is said while I look away".
 *
 * Input is head direction, not eye tracking. It stays in this object's memory: nothing here is stored or sent.
 * Letting readers pause captions or mark their place follows Lasecki, Kushalnagar and Bigham (2014).
 */
                                                                      
export const ATTENTION_DEFAULTS                   = { msPerWord: 300, minMs: 1200 };

                                                                
                                                                                                         

export const wordCount = (text        ) => (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;

export class Attention {
  #o                  ;
  #lines = new Map                                           ();
  #facing = false;
  #facingSince = 0;
  #last = 0;
  #visible                     = null;

  constructor(options                            = {}) { this.#o = { ...ATTENTION_DEFAULTS, ...options }; }

  needMs(text        ) { return Math.max(this.#o.minMs, wordCount(text) * this.#o.msPerWord); }

  add(id        , text        , now        ) {
    this.#accrue(now);
    this.#lines.set(id, { id, at: now, needMs: this.needMs(text), seenMs: 0, state: this.#facing ? "fresh" : "held", shownAt: now });
  }

  /**
   * `since` is when the head actually turned. The gate reports a turn late on purpose
   * (hysteresis), so time counted after `since` is taken back.
   */
  setFacing(facing         , now        , since = now) {
    this.#accrue(now);
    if (facing === this.#facing) return;
    if (!facing) {
      for (const l of this.#lines.values()) {
        if (l.state === "dismissed") continue;
        if (l.state === "fresh") l.state = "held";
        if (!this.#isVisible(l.id)) continue;
        const over = now - Math.max(since, l.shownAt, this.#facingSince);
        if (over > 0 && l.seenMs > 0) {
          l.seenMs = Math.max(0, l.seenMs - over);
          if (l.state === "seen" && l.seenMs < l.needMs) l.state = "held";
        }
      }
    }
    this.#facing = facing;
    if (facing) this.#facingSince = now;
  }

  /** Lines currently on screen. `null` means all of them. */
  setVisible(ids                         , now        ) {
    this.#accrue(now);
    const next = ids ? new Set(ids) : null;
    for (const l of this.#lines.values()) if (!this.#isVisible(l.id) && (!next || next.has(l.id))) l.shownAt = now;
    this.#visible = next;
  }

  tick(now        ) { this.#accrue(now); }
  dismiss(id        ) { const l = this.#lines.get(id); if (l && l.state !== "seen") l.state = "dismissed"; }
  dismissAll() { for (const l of this.#lines.values()) this.dismiss(l.id); }
  remove(id        ) { this.#lines.delete(id); }
  clear() { this.#lines.clear(); }
  get(id        )                          { return this.#lines.get(id); }
  /** Oldest first. */
  held()                { return [...this.#lines.values()].filter((l) => l.state === "held").sort((a, b) => a.at - b.at); }

  #isVisible(id        ) { return this.#visible === null || this.#visible.has(id); }

  #accrue(now        ) {
    const from = this.#last;
    this.#last = Math.max(this.#last, now);
    if (!this.#facing) return;
    for (const l of this.#lines.values()) {
      // A line that was read keeps counting: a turn reported late takes a moment back, and that must not undo a long look.
      if (l.state === "dismissed" || !this.#isVisible(l.id)) continue;
      l.seenMs += Math.max(0, now - Math.max(from, l.shownAt));
      if (l.seenMs >= l.needMs) l.state = "seen";
    }
  }
}
