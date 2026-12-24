/**
 * The visitor's access code. It lives in the memory of the page. Browsers write `history.state` and `sessionStorage`
 * to disk within seconds, and removing a value there does not remove it from their files (tried in Chrome 159). So nothing is stored during
 * a visit: the code is put into `sessionStorage` only when the page goes away, and the next page of this tab takes it
 * out at once. A reload keeps it. "Erase all" and a refused code leave nothing to put away.
 */
const NAME = "eyeline-code";
let code = "";

export const accessCode = () => code;
export const setAccessCode = (c        ) => { code = c; };
export function forgetAccessCode() { code = ""; try { sessionStorage.removeItem(NAME); } catch { /* storage is blocked */ } }

/** The code of the link, or the one this tab had before a reload. */
export function openAccessCode(fromLink               ) {
  let kept = "";
  try { kept = sessionStorage.getItem(NAME) ?? ""; sessionStorage.removeItem(NAME); } catch { /* storage is blocked: a reload asks again */ }
  code = fromLink ?? kept;
  addEventListener("pagehide", () => { if (code) try { sessionStorage.setItem(NAME, code); } catch { /* a reload asks again */ } });
  addEventListener("pageshow", (e) => { if (e.persisted) try { sessionStorage.removeItem(NAME); } catch { /* nothing was kept */ } });
}
