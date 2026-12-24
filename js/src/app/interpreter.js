import { interpret } from "../core/intents.js";
                                              

/** Rules only. A language model can wrap this: call it when `clarify.kind` is "what", then pass its actions through `verify`. */
export const rulesInterpreter              = async (text, ctx) => interpret(text, ctx);
