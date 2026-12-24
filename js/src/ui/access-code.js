/**
 * The visitor's access code. It lives in the memory of the page. Browsers write `history.state` and `sessionStorage`
 * to disk within seconds, and removing a value there does not remove it from their files (tried in Chrome 159). So nothing is stored during
 * a visit: the code is put into `sessionStorage` only when the page goes away, and the next page of this tab takes it
 * out at once. A reload keeps it. "Erase all" and a refused code leave nothing to put away.
 */
const NAME = "eyeline-code", LINKED = "eyeline-code-from-link";
/** Whether the code came out of a community's link. Then the visitor never saw it, and no sentence may ask them to type it. */
let code = "", linked = false;

export const accessCode = () => code;
export const isInvited = () => linked;
export const setAccessCode = (c        , byLink = false) => { code = c; linked = byLink; };
export function forgetAccessCode() { code = ""; linked = false; try { takeOut(); } catch { /* storage is blocked */ } }

const takeOut = () => { const kept = [sessionStorage.getItem(NAME) ?? "", sessionStorage.getItem(LINKED) === "1"]         ; sessionStorage.removeItem(NAME); sessionStorage.removeItem(LINKED); return kept; };
/** The code of the link, or the one this tab had before a reload. */
export function openAccessCode(fromLink               ) {
  let kept                             = ["", false];
  try { kept = takeOut(); } catch { /* storage is blocked: a reload asks again */ }
  [code, linked] = fromLink !== null ? [fromLink, false] : kept;
  addEventListener("pagehide", () => { if (code) try { sessionStorage.setItem(NAME, code); if (linked) sessionStorage.setItem(LINKED, "1"); } catch { /* a reload asks again */ } });
  addEventListener("pageshow", (e) => { if (e.persisted) try { takeOut(); } catch { /* nothing was kept */ } });
}
