/**
 * A community's link: `#invite=<id>.<word>`. The page opens the community's set of codes on this device and takes one
 * by chance; from there on it is an ordinary access code. The others stay in this page's memory only, in case that one
 * has no time left today. Nothing of the link or the other codes is stored, so after a reload only the code in use is left.
 */
import { ApiFailure } from "../app/ports.js";
import { openInvite, parseInvite,                  } from "../core/invite.js";
import { accessCode, setAccessCode } from "./access-code.js";
export { isInvited } from "./access-code.js";

const CHANGES = 3;
let link = "", spare           = [], changes = 0;

/**
 * Takes the invitation out of the address options. True when there was one, also when a messenger changed the link so that it can't be
 * read any more (`#Invite=`, `#invite%3D`): then all options go, because the word is somewhere in them.
 */
export function takeInvitation(params                 )          {
  let given = params.get("invite");
  if (given === null && /invite/i.test(String(params))) { given = ""; for (const k of [...params.keys()]) params.delete(k); }
  if (given === null) return false;
  params.delete("invite"); link = given; setAccessCode("");
  return true;
}
/** Null once a code is in use. */
export async function openInvitation()                              {
  const l = parseInvite(link);
  if (!l) return forget("bad_link");
  let file         ;
  try {
    const r = await fetch(`invite/${l.id}.json`, { cache: "no-cache", credentials: "omit" });
    if (r.status === 404) return forget("not_found");
    if (!r.ok) return "offline";
    file = await r.json();
  } catch { return "offline"; }
  const codes = await openInvite(file, l.id, l.word);
  if (!codes) return forget("wrong_word");
  link = ""; spare = codes; changes = 0; take();
  return null;
}
function forget(why             ) { forgetInvitation(); return why; }
export function forgetInvitation() { link = ""; spare = []; }

function take() {
  const [i] = crypto.getRandomValues(new Uint32Array(1));
  setAccessCode(spare.splice(i % spare.length, 1)[0], true);
}
/** Asks with the code in use. When its time for today is used up, or this one code has ended, goes on with another code of the invitation, three times at most in one visit. */
export async function withSpareCode   (ask                              )             {
  for (;;) try { return await ask(accessCode()); }
  catch (e) {
    if (!(e instanceof ApiFailure) || !(e.code === "bad_code" || /^daily_(?:limit|sessions)$/.test(e.reason ?? "")) || !spare.length || changes >= CHANGES) throw e;
    changes++; take();
  }
}

export const FAULTS                                        = {
  bad_link: ["This invitation link is not complete", "Part of it may have been cut off. Copy the whole link from the message you got it in, and open it again."],
  not_found: ["This invitation is over, or its link is not complete", "Ask the person who posted it for a new link. The recorded session works without one."],
  wrong_word: ["This invitation link does not fit", "A letter may be missing or changed. Copy the whole link from the message you got it in, and open it again."],
  offline: ["The invitation did not load", "Please check the connection and try again."],
};
export const REFUSED                   = ["This invitation doesn't work any more", "Our server did not accept its codes. Open the link once more. If that does not help, ask the person who posted it for a new one. The recorded session works without it."];
