                                                              

/** What `POST /api/session` returns. `transport` alone decides which channel the page builds. */
                          
                                                                                  
                                                                                                       
                                                                                                                      
                                                          
                                                                   

/**
 * One live recognition session, real or simulated. The rest of the app sees only this.
 * Implementations deliver Sign-Speak's own event objects unchanged.
 */
                          
                                                            
                        
                                                     
                                   
                                                        
                                      
                         
                                                           
                          
 

/** Media handed to a channel once. Tracks are never replaced. */
                                                                                                

/** A Retry-After header in milliseconds. Browsers only show it when the service exposes it. */
export const retryAfter = (h         )                => { const n = Number(h.get("retry-after") || NaN); return Number.isFinite(n) && n >= 0 ? n * 1000 : null; };

/** Fan-out helper shared by the implementations. */
export class Listeners    {
  #set = new Set                ();
  add(cb                ) { this.#set.add(cb); return () => { this.#set.delete(cb); }; }
  emit(v   ) { for (const cb of [...this.#set]) cb(v); }
}

export class ChannelError extends Error {
  code        ;
  status        ;
  /** How long the service asked us to wait, when it said so. */
  retryMs               ;
  constructor(code        , message        , status = 0, retryMs                = null) { super(message); this.code = code; this.status = status; this.retryMs = retryMs; }
}
