                                               
                                                 

                         
             
                
                                                                      
                
                                 
                  
 
                       
             
                
                                                                                     
                                                             
                   
                                                                                                                                            
                            
                                                                          
                
                         
                                                                
                 
                  
                                                                             
                    
                  
 
/** The signer's own video. `from` and `to` are seconds in it. */
                                                                  
                                                                                                                                
                  
                                                                                                                                                                     
                                                                                                                                           
                                                                             
                                                                                                                    
                                                                                                   
                                                                                                                                                                                                                                                                                      
                                                                 
                                                                                              
/** What the next words are: a sentence for the house, a message, a note, or only the wrong part of an action. */
                                                                

export const FRAMING_TEXT                                         = {
  dark: "Too dark to read signing",
  too_close: "Move back so both hands show",
  two_people: "I see two people. Who is signing?",
  no_face: "I can't see your face",
};
/** The state is "check" when a card waits for a numbered answer. */
export const isAsking = (c             )          => !!c && c.options.some((o) => o.n !== undefined);
