import { SENTENCES } from "../config/sentences.js";

/** What the simulated recognizer "reads". Shown in the page as simulated, never as a result. */
                                                                                                                                        
export const MOCK_UTTERANCES                  = [
  { id: "warmup", text: SENTENCES.warmup.sign },
  { id: "answer", text: SENTENCES.answer.sign },
  { id: "note", text: SENTENCES.note.sign },
  { id: "question", text: SENTENCES.ask.sign },
  { id: "remember", text: "Remember, the spare key is in the blue bowl." },
  { id: "timer", text: "Set a timer for ten minutes." },
  { id: "list", text: "Add olive oil to the list." },
  { id: "ask", text: "Ask her if she wants tea." },
  { id: "tell", text: "Tell her I'm going out for bread." },
  { id: "passport", text: "Where is the passport?" },
  { id: "unclear", text: "The blue one is better." },
  { id: "misread", text: "I graduated when I was 7 years old.", confidence: 0.17 },
  { id: "someone_else", text: "Tell her he will be late." },
  { id: "empty", text: "" },
];
/** Without a choice in the band, the simulation reads these in order: the guided visit first. */
export const IN_ORDER = 9;
export const DANA = SENTENCES.dana;

                                                                                                                                                                   
export const SCENARIOS             = ["default", "queue", "never_admitted", "waiting_timeout", "quota", "credits", "worker_error", "no_final", "slow_final", "say_error"];
export const asScenario = (s         )           => (SCENARIOS.includes(s            ) ? (s            ) : "default");
