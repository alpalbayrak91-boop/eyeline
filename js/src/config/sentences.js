/**
 * The sentences of the guided visit, in one place. Change them here only: the page, the simulation,
 * the recorded session and the tests all read this file. Sentences are picked by how well Sign-Speak
 * read them in our own tries with its avatar as the signer, which says nothing about real signers.
 */
export const SENTENCES = {
  /** The simulated housemate. `static/audio/dana.mp3` must say exactly `line`. */
  dana: { name: "Dana", line: "Can you add milk to the list? What time will you be home?" },
  /** What the simulation reads during the warm-up. A person may sign anything. */
  warmup: { sign: "Hello, nice to meet you." },
  answer: { sign: "Add that, and tell her I will be late.", added: "milk", spoken: "I will be late." },
  note: { sign: "The spare key is in the blue bowl." },
  ask: { sign: "Where did I put the extra key?" },
}         ;
