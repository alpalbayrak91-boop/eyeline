/**
 * An invitation for a community: `invite/<id>.json` next to the page holds a set of access codes, encrypted with a word
 * that is only in the link (`#invite=<id>.<word>`). The browser never sends that part of a link to a server.
 * server/tools/invite.ts makes the file.
 */
                                                                                            
                                                                              

/** Nothing here looks like something else. 20 of them are 99 bits. */
export const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
export const WORD_LENGTH = 20, ROUNDS = 200_000;
export const ID = /^[a-z0-9]{2,20}$/;

const bytes = (b64        ) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
export async function inviteKey(word        , salt                         , rounds        , use                       )                     {
  const raw = await crypto.subtle.importKey("raw", new TextEncoder().encode(word), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: rounds }, raw, { name: "AES-GCM", length: 256 }, false, [use]);
}
/** The id is sealed in, so that one community's file cannot stand in for another's. */
export const sealedWith = (id        ) => new TextEncoder().encode(`eyeline invite 1|${id}`);

export function parseInvite(link        )                                      {
  const m = /^([a-z0-9]{2,20})\.([a-z0-9]{16,64})$/.exec(link.trim());
  return m && { id: m[1], word: m[2] };
}
/** The codes in the file, or null when the word or the file is wrong. */
export async function openInvite(file         , id        , word        )                           {
  try {
    const f = file              ;
    if (f.v !== 1 || !Number.isInteger(f.rounds) || f.rounds < 1 || f.rounds > 2_000_000) return null;
    const key = await inviteKey(word, bytes(f.salt), f.rounds, "decrypt");
    const { codes } = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(f.iv), additionalData: sealedWith(id) }, key, bytes(f.data))))                       ;
    return Array.isArray(codes) && codes.length > 0 && codes.every((c) => typeof c === "string" && /^[\w-]{8,100}$/.test(c)) ? codes : null;
  } catch { return null; }
}
