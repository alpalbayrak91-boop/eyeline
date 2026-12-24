/**
 * Said wherever a synthetic signer is in the picture. It takes the place of the person at the screen; it is not a
 * part of the product. `full` stays at the top of the screen, `frame` and `short` stand right above each picture.
 */
export const STAND_IN = {
  full: "The signer is computer-made. It takes the place of a person at home, who signs in front of the screen.",
  frame: "Stand-in. In real use, this is your own video.",
  short: "Computer-made signer",
}         ;
                                          

/**
 * The signer in the recorded session. When a person who signs ASL gives written consent, put their videos in
 * `static/recorded/`, change the files here, and set `simulated` to null. Nothing else has to change.
 * `clips` are the videos that were in front of the camera when the session was recorded, `rest` is the picture between them.
 */
export const RECORDED_SIGNER                                                                                                        = {
  clips: { answer: "recorded/answer.mp4", note: "recorded/note.mp4", ask: "recorded/ask.mp4" },
  rest: "recorded/rest.jpg",
  simulated: STAND_IN,
};
