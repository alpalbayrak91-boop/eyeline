import { DirectApi } from "../media/direct.js";
import { h, icon } from "./dom.js";

                                                                                                       
const link = (href        , text        ) => h("a", { href, target: "_blank", rel: "noopener noreferrer" }, text);

/** On every screen. It speaks of the house log only: what streams while you sign is said next to the camera. */
export const storedBadge = () => h("p", { className: "stored" }, icon("lock"), h("span", {}, "House log: ", h("strong", {}, "Stored on this device only")));

/** With the visitor's own key, or with a code from us. */
                                 

/** The first page. Each way says what it needs before anyone presses it. */
export function entryPage(o                                                                )              {
  const way = (id        , primary         , title        , text        , label        , fn            ) => h("section", { className: "way", "aria-labelledby": `${id}-title` },
    h("h2", { id: `${id}-title` }, title), h("p", {}, text), h("button", { type: "button", id, className: primary ? "primary" : "", on: { click: fn } }, label));
  return h("main", { className: "consent entry", "aria-labelledby": "entry-title" },
    h("div", { className: "consent-top" }, h("p", { className: "brand" }, "Eyeline"), storedBadge()),
    h("p", { className: "lead" }, "One screen for a home that signs and speaks."),
    h("p", {}, "See what was said while you were looking away. Answer it in ASL. Leave a signed note, ask for it later, and get your own video back."),
    h("h1", { id: "entry-title" }, "Three ways in"),
    h("div", { className: "ways" },
      way("watch", true, "Watch a recorded session", "No key, no camera. About a minute and a half; you can stop it and step through it.", "Watch", o.onWatch),
      way("way-key", false, "Use your own Sign-Speak API key", "For judges. The live version, with your camera. The key stays in this page and never reaches our server.", "Enter a key", o.onKey),
      way("way-code", false, "Use an access code", "For people we invited to try it. Runs on our server.", "Enter a code", o.onCode)),
    about());
}

/** Shown before anything starts. Both boxes begin empty, except when only the code was wrong. */
export function consentCard(o                                                                                                                                                                                                                                                                                                                                                                                                            )              {
  const adult = h("input", { type: "checkbox", id: "agree-terms" });
  const camera = h("input", { type: "checkbox", id: "agree-camera" });
  const own = o.way === "key", guest = !own && !o.mock, field = own || o.askCode;
  // Not a password field: the browser would offer to save it. The letters are covered by the style sheet.
  const secret = h("input", { type: "text", id: "secret", className: own ? "covered" : "", autocomplete: "off", autocapitalize: "off", spellcheck: "false", "data-1p-ignore": "", "data-lpignore": "true", "aria-describedby": "secret-about secret-problem" });
  const problem = h("p", { className: "problem", id: "secret-problem", role: "alert" });
  if (o.refused) { adult.checked = true; camera.checked = o.refused.camera; }
  const start = h("button", { type: "button", className: "primary", on: { click: () => void go(true) } }, o.sample ? "Start with the synthetic signer" : "Start with my camera");
  const without = h("button", { type: "button", on: { click: () => void go(false) } }, "Start without a camera");
  const why = h("p", { className: "small", role: "status" });
  const filled = () => !own || DirectApi.looksRight(secret.value);
  let busy = false;
  const sync = () => {
    start.disabled = busy || !(adult.checked && camera.checked && filled()); without.disabled = busy || !adult.checked || !filled();
    why.textContent = busy ? "One moment" : !filled() ? "Enter your key to start." : start.disabled ? (o.sample || !adult.checked ? "Tick both boxes to start." : "Tick the second box to start with your camera.") : "";
  };
  const go = async (useCamera         ) => {
    const value = secret.value.trim();
    busy = true; problem.textContent = ""; sync();
    const wrong = await o.onStart({ camera: useCamera, secret: value });
    // Once it works, the key is only where the requests are made.
    if (!wrong) { secret.value = ""; return; }
    busy = false; problem.textContent = wrong; sync(); secret.focus();
  };
  for (const e of [adult, camera]) e.addEventListener("change", sync);
  secret.addEventListener("input", () => { problem.textContent = ""; sync(); }); sync();
  const fact = (name                            , title        , text        ) => h("li", {}, icon(name), h("span", {}, h("strong", {}, title), " ", text));
  // Once the field is on the page, so that the reason is read out and the cursor is there.
  const refused = o.refused;
  if (refused) setTimeout(() => { problem.textContent = refused.why; secret.focus(); });
  return h("main", { className: "consent", "aria-labelledby": "consent-title" },
    h("div", { className: "consent-top" }, h("p", { className: "brand" }, "Eyeline"), storedBadge()),
    h("p", { className: "lead" }, "One screen for a home that signs and speaks."),
    o.mock && h("p", { className: "mock-note" }, "Simulated recognition: no picture leaves this device. The text below describes the live version."),
    h("div", { className: "consent-two" },
      h("section", {},
        h("h1", { id: "consent-title" }, "Before you start"),
        h("ul", { className: "facts" },
          fact("camera", "Camera.", "Your picture leaves this device only while you sign. It goes to Sign-Speak, which reads ASL."),
          fact("away", "Face direction.", "Worked out on this device. Not stored, not sent."),
          fact("speaker", "Sound.", "Captions start off."),
          fact("alert", "Sign-Speak", "keeps what it gets and may train its AI with it."),
          guest ? fact("trash", "Your choice.", "Taking part is up to you, and you can stop at any time. You can ask us to have the data of your try deleted: tell the person who invited you the day and time.") : null)),
      h("section", { className: "agree" },
        field ? h("div", { className: "secret" }, h("label", { for: "secret" }, own ? "Your Sign-Speak API key" : "Access code"), secret, problem,
          h("p", { className: "small", id: "secret-about" }, own ? "It goes straight from this page to api.sign-speak.com and nowhere else. It is not saved, and our server never sees it. Closing or reloading the tab removes it. Live use counts on your Sign-Speak account." : o.mock ? "The simulated version works without one." : "It is in the invitation you got from us. This page keeps it in its memory, also when you reload. \"Erase all and leave\" removes it.")) : null,
        h("label", { className: "check", for: "agree-terms" }, adult, h("span", {}, "I am 18 or older and agree to Sign-Speak's ", link("https://www.sign-speak.com/legal/customer", "EULA"), " and ", link("https://www.sign-speak.com/legal/privacy", "Privacy Policy"), ".")),
        h("label", { className: "check", for: "agree-camera" }, camera, h("span", {}, guest ? "I take part by choice, and I agree to this camera use." : "I agree to this camera use.")),
        h("div", { className: "row" }, start, o.sample ? null : without), why,
        h("button", { type: "button", id: "back", className: "quiet", on: { click: o.onBack } }, "Other ways in"))),
    h("details", {}, h("summary", {}, "What goes where, in full"),
      h("ul", {},
        h("li", {}, "With Captions on, the microphone sends this room's speech to Sign-Speak. Everyone in the room should agree first."),
        h("li", {}, "While you sign, the frame is thick and blue and the words next to your picture say \"Sending your picture\". It starts about half a second before your hands go up. At every other moment a black picture goes out."),
        h("li", {}, "Messages you approve go to Sign-Speak as text, to be spoken."),
        h("li", {}, "Short clip mode sends one video per sentence, after you finish it. Switching the camera off while you sign throws that clip away."),
        h("li", {}, "The file is deleted at Sign-Speak afterwards. Its records of translations and generated speech stay there; we can't delete them."),
        h("li", {}, "What your sentence means, and which note answers a question, is worked out on this device. No other company gets your words."),
        own ? h("li", {}, "With your own key, our server is not part of the live version. This page talks to Sign-Speak directly. A key made only for this, and deleted afterwards, is the careful way.") : null,
        guest ? h("li", {}, "Your access code stays in this page's memory and goes only to our server. Reloading or closing the tab hands it to the browser's storage for this tab, so that a reload does not ask again. \"Erase all and leave\" removes it. A link that carries the code may stay in your browser's history.") : null,
        h("li", {}, "The recorded session needs no camera and sends nothing."))),
    about());
}

const about = () => h("details", {}, h("summary", {}, "About Eyeline"),
      h("p", {}, "\"Hold what is said while I look away\" is off until you turn it on. It uses the direction of your face, not your eyes. That is worked out on this device, not stored and not sent."),
      h("p", {}, "This is an AI prototype and it makes mistakes. It works in ASL and English, for short sessions, not all day."),
      h("p", {}, "It does not replace family members learning ASL, or interpreters. For medical, legal or emergency situations, use a qualified interpreter."));
