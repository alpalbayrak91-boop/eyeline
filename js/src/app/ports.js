/** Everything the controller needs from the outside. Tests pass fakes; the page passes the real ones. */
                                                                   
                                                      
                                                                        
                                             

export class ApiFailure extends Error {
  status        ; code        ;
  /** Our waiting line: which ticket is ours, its place, and the longest wait. */
  line                                                             ;
  /** How long to wait before asking again, when the server said so. */
  retryMs               ;
  /** Why our own server refused: `budget_used_up`, `daily_limit` ... (server/README.md). */
  reason               ;
  constructor(status        , code        , message        , extra                                                                                       = {}) {
    super(message); this.status = status; this.code = code;
    this.line = typeof extra.ticket === "string" && typeof extra.position === "number" ? { ticket: extra.ticket, position: extra.position, waitMs: Number(extra.retry_after_ms) || 0 } : null;
    this.retryMs = Number(extra.retry_after_ms) || null;
    this.reason = typeof extra.reason === "string" ? extra.reason : null;
  }
}

                      
                                                                                                           
                                                                                                                                                                                                
                                      
                                                                                      
 

/** Short clip mode: one recorded sentence at a time, without a live place. */
                          
                                                                                         
                                                                                                                                                                                                            
 

/** A recording as it comes from the browser. It starts a little before the signing. */
                                                           
/** A signed note's own video. Times are seconds in the video. */
                                                            

                        
                                                                          
                               
                     
                                                                                                                      
                                                     
                                                                                             
                                  
                            
                  
                                                                                                       
                                             
                                                                                                      
                                              
                                                                                
                    
                                                                                     
                                      
                   
               
 

                            
                                                                               
                                     
                                            
                                                                                 
                                          
                                  
                                            
                                        
                                                                               
                            
                                                           
                         
 

/** Turns a sentence into actions, on this device. */
                                                                                        

/** What a person did, as written into a recorded session. Where they looked is never written down. `call` is a controller method: a button, a key, a hand. */
                         
                                                   
                                                       

                                                           
