/** Time is injected everywhere so tests can run minutes of behaviour instantly. */
                        
                
                                                         
                                                
 

export const systemClock        = {
  now: () => Date.now(),
  after(ms, fn) { const t = setTimeout(fn, ms); return () => clearTimeout(t); },
};

/** Deterministic clock for tests. */
export class ManualClock                  {
  #t        ;
  #jobs                                                = [];
  #seq = 0;
  constructor(start = 1_000_000) { this.#t = start; }
  now() { return this.#t; }
  after(ms        , fn            ) {
    const job = { at: this.#t + Math.max(0, ms), seq: this.#seq++, fn };
    this.#jobs.push(job);
    return () => { this.#jobs = this.#jobs.filter((j) => j !== job); };
  }
  advance(ms        ) {
    const end = this.#t + ms;
    for (;;) {
      const next = this.#jobs.filter((j) => j.at <= end).sort((a, b) => a.at - b.at || a.seq - b.seq)[0];
      if (!next) break;
      this.#jobs = this.#jobs.filter((j) => j !== next);
      this.#t = next.at;
      next.fn();
    }
    this.#t = end;
  }
  /** Advances in steps, yielding to promises between them. */
  async run(ms        , step = 50) {
    for (let left = ms; left > 0; left -= step) { this.advance(Math.min(step, left)); await flush(); }
  }
}

export async function flush() { for (let i = 0; i < 12; i++) await Promise.resolve(); }
