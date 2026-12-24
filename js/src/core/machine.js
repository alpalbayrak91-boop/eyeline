/**
 * The channel state: what the frame around the screen shows, and whether camera pixels may leave.
 * A handful of facts go in; the frame is always computed from them, so it cannot get stuck.
 */
                                                                                                                                                          

                        
                                                    
                  
                  
                                                                                       
                                                    
                                         
                  
                                     
                
                                                         
                
                                                    
                    
                    
                                                    
                    
 
export const INITIAL        = { conn: "idle", camera: false, facing: false, turn: "none", asking: false, done: false, held: false, timerDue: false, speaking: false, thinking: false };

                   
                                                                                      
                                                                         
                                                                                                      
                                                                                                   
                                                                                                               

export function canStartTurn(f       )          {
  return f.conn === "ready" && f.camera && !f.speaking && (f.turn === "none" || f.turn === "reading");
}

export function reduce(f       , i       )        {
  switch (i.type) {
    case "connect": return { ...f, conn: "connecting", turn: "none" };
    case "admitted": return f.conn === "connecting" ? { ...f, conn: "ready" } : f;
    case "lost": return { ...f, conn: "trouble", turn: "none", speaking: false, thinking: false, done: false };
    case "closed": return { ...f, conn: "idle", turn: "none", speaking: false, thinking: false, done: false };
    case "camera": return i.on ? { ...f, camera: true } : { ...f, camera: false, facing: false, turn: "none" };
    case "facing": return f.camera ? { ...f, facing: i.facing } : f;
    case "turn_start": return canStartTurn(f) ? { ...f, turn: "starting", done: false } : f;
    case "slr_started": return f.turn === "starting" ? { ...f, turn: "signing" } : f;
    case "turn_stop": return f.turn === "starting" || f.turn === "signing" ? { ...f, turn: "reading" } : f;
    case "turn_result": return f.turn === "reading" ? { ...f, turn: "none" } : f;
    case "ask": return { ...f, asking: i.open, done: i.open ? false : f.done };
    case "done": return { ...f, done: i.on };
    case "held": return { ...f, held: i.any };
    case "timer_due": return { ...f, timerDue: i.on };
    case "speaking": return { ...f, speaking: i.on };
    case "thinking": return { ...f, thinking: i.on };
  }
}

export function frameStatus(f       )              {
  if (f.conn === "trouble") return "trouble";
  if (f.speaking) return "speaking";
  if (f.turn === "starting" || f.turn === "signing") return "signing";
  if (f.turn === "reading" || (f.thinking && f.turn === "none")) return "reading";
  if (f.asking) return "check";
  if (f.done) return "done";
  if (!f.facing && (f.held || f.timerDue)) return "waiting_line";
  if (f.conn === "connecting") return "connecting";
  if (!f.camera || f.conn === "idle") return "off";
  return f.facing ? "watching" : "away";
}

/**
 * True when real camera pixels may be drawn into the outgoing track: only while someone signs. Otherwise it carries
 * black. Where the head points plays no part: it turns away in the middle of ordinary signing.
 */
export function mayStream(f       )          {
  return f.conn === "ready" && f.camera && !f.speaking && (f.turn === "starting" || f.turn === "signing");
}
/** True while this device should keep the last seconds of the camera, for the start of a signed note. Nothing leaves. */
export function mayRecord(f       )          { return mayStream(f) || (f.conn === "ready" && f.camera && !f.speaking && f.facing); }

export const FRAME_WORDS                              = {
  off: "Camera off",
  connecting: "Connecting",
  away: "You are looking away",
  watching: "Ready. Go ahead",
  signing: "Reading your signing",
  reading: "One moment",
  check: "Check this",
  done: "Done",
  waiting_line: "Something was said",
  speaking: "Speaking",
  trouble: "Not connected. Type instead",
};
export const TIMER_WORDS = "A timer finished";
