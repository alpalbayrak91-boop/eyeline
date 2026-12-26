import { FRAMING_TEXT,                                   } from "../app/cards.js";
                                                             
import { clockText, formatDuration } from "../core/household.js";
                                             
                                                      
                                                         
import { ownVideo } from "./own-video.js";
import { storedBadge } from "./consent.js";
import { h, icon, Region, setText,               } from "./dom.js";

const ICONS                                = {
  off: "camera_off", connecting: "spin", away: "away", watching: "eye", signing: "hand", reading: "dots",
  check: "question", done: "check", waiting_line: "bubble", speaking: "speaker", trouble: "alert",
};
const time = (t        ) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const who = (l      ) => (l.kind === "signed" ? "Signed or typed" : l.speaker ? `${l.speaker} said (simulated housemate)` : "Someone said");
/** Says why two sentences are offered: the one with another person in it, and the one that was read. */
const whoText = ([other, read]                  ) => { const w = (s        ) => /\b(?:I|you|he|she)\b/i.exec(s)?.[0].replace(/^i$/, "I") ?? "", low = (s        ) => (s === "I" ? s : s.toLowerCase()); return `I read "${low(w(read))}". Pointing can also mean "${low(w(other))}". Nothing is said until you choose.`; };
const WILL_ICON                                   = { done: "check", confirm: "question", said: "speaker", not_said: "alert", undone: "check", failed: "alert", unclear: "question" };

export class HomeScreen {
           el             ;
  #c            ;
  #frame = h("div", { id: "frame", "aria-hidden": "true" });
  #pill = h("p", { id: "status" });
  #pillRegion = new Region(this.#pill);
  #band = h("div", { id: "bands" });
  #bandRegion = new Region(this.#band);
  #left = h("span", {});
  #card = h("div", { id: "card", "aria-live": "polite" });
  #cardRegion = new Region(this.#card);
  #partial = h("p", { id: "partial" });
  #partialRegion = new Region(this.#partial);
  #heard = h("section", { id: "heard", "aria-label": "Live captions" });
  #heardRegion = new Region(this.#heard);
  #idle = h("div", { id: "idle" });
  #idleRegion = new Region(this.#idle);
  #log = h("ol", { id: "log-lines", tabindex: "0", "aria-label": "House log" });
  #logRegion = new Region(this.#log);
  #strip = h("div", { id: "controls" });
  #stripRegion = new Region(this.#strip);
  #panel = h("div", { id: "panel" });
  #panelRegion = new Region(this.#panel);
  #open                                   = null;
  #signer                     = null;
  #holdBox = h("div", { id: "hold-away" });
  #holdRegion = new Region(this.#holdBox);
  #eraseBox = h("div", { id: "log-foot" });
  #eraseRegion = new Region(this.#eraseBox);
  #timerText = new Map                     ();
  #self             ;
  #sendText = h("span", { className: "sending" });
  #view              = null;
  #recorded = false;
  #logHeight = -1;
  #mock = false;
  shortcuts = true;
  #zoomed = false;
  #onZoom                                     ;

  constructor(c            , o                                                                                                                                                                                                                                                                                                                                                                                          ) {
    this.#signer = o.signer ?? null;
    this.#mock = !!o.mock;
    // Nothing in a recording can be pressed: it would leave the recorded path.
    this.#c = o.recorded ? new Proxy(c, { get: (t, k) => { const v = Reflect.get(t, k, t); return typeof v !== "function" ? v : k === "clip" ? v.bind(t) : () => {}; } }) : c;
    if (o.recorded) for (const e of [this.#strip, this.#holdBox, this.#eraseBox, this.#panel]) e.inert = true;
    this.#recorded = !!o.recorded;
    o.video.setAttribute("aria-label", "Your camera, mirrored");
    this.#onZoom = o.onZoom;
    this.#self = h("figure", { id: "self", hidden: true }, h("div", { className: "framed" }, o.signer ? h("p", { className: "on-frame" }, o.signer.short) : null, o.video), h("figcaption", {}, h("span", { id: "self-tip" }, "Raise your hands to sign"), this.#sendText));
    this.el = h("div", { id: "home", className: o.recorded ? "recorded" : "" },
      this.#frame,
      h("header", {}, h("h1", {}, "Eyeline"), this.#pill, storedBadge(), o.signer ? h("p", { id: "stand-in" }, h("strong", {}, "Stand-in. "), o.signer.full) : null),
      o.topBands, this.#band,
      h("main", { id: "stage", tabindex: "-1", "aria-label": "Stage" }, this.#card, this.#heard, this.#partial, this.#idle),
      h("aside", { id: "log", "aria-labelledby": "log-title" }, h("h2", { id: "log-title" }, "House log"), this.#holdBox, this.#log, this.#eraseBox),
      o.person ? h("footer", { id: "strip", className: "watching" }, o.person) : h("footer", { id: "strip", hidden: !!o.recorded }, this.#self, h("div", { id: "strip-main" }, this.#strip, this.#panel)));
  }

  note(text        ) { setText(this.#self.querySelector("#self-tip") , text); }

  /** Escape closes an open panel first. True when there was one. */
  closePanel()          {
    if (!this.#open) return false;
    this.#toggle(this.#open);
    this.#strip.querySelector             ('[data-key="more"]')?.focus();
    return true;
  }

  render(v      ) {
    // A question needs the room; an open panel makes way for it.
    if (v.facts.asking && v.card?.id !== this.#view?.card?.id) this.#open = null;
    this.#view = v;
    document.body.dataset.status = v.status;
    this.#pillRegion.render(v.status + v.statusWord, () => [icon(ICONS[v.status]), h("span", {}, v.statusWord)]);
    this.#renderBands(v);
    this.#renderCard(v);
    const guess = v.facts.turn === "signing" || v.facts.turn === "reading" ? v.partial : "";
    this.#partialRegion.render(guess, () => (guess ? [h("span", { className: "small" }, "First guess, not final"), h("span", {}, guess)] : []));
    this.#renderHeard(v);
    this.#renderIdle(v);
    this.#renderLog(v);
    this.#renderStrip(v);
    this.#self.hidden = !v.facts.camera || this.#recorded;
    setText(this.#sendText, v.transport === "clip" && !this.#mock ? "Only signed clips are sent" : v.streaming ? (this.#mock ? "Picture in use (stays here)" : "Sending your picture") : "Camera picture not sent");
  }

  // ---- card ----

  #renderCard(v      ) {
    const card = v.card;
    const again = this.#cardRegion.render(JSON.stringify([card, card?.kind === "held" ? v.lines.filter((l) => card.lineIds.includes(l.id)).length : 0, v.facts.speaking]), () => (card ? [this.#cardView(card, v)] : []), card?.id ?? "");
    if (again && card?.kind === "type") this.#card.querySelector                  ("input")?.focus();
    else if (again && !card && document.activeElement === document.body) this.el.querySelector             ("#stage")?.focus();
    // Text that has to scroll can also be scrolled with the keyboard.
    const body = this.#card.querySelector             (".body");
    if (body && body.scrollHeight > body.clientHeight + 1) { body.tabIndex = 0; body.setAttribute("role", "group"); body.setAttribute("aria-label", "The text of this card"); } else body?.removeAttribute("tabindex");
    for (const b of this.#card.querySelectorAll             ("[data-n]")) b.style.setProperty("--hold", v.hold && String(v.hold.value) === b.dataset.n ? String(v.hold.progress) : "0");
  }

  #button = (o        , extra = "")              =>
    h("button", { type: "button", className: `${o.n ? "numbered" : ""} ${o.first ? "first" : extra}`.trim(), "data-key": o.id, "data-n": o.n, on: { click: () => this.#c.pick(o.id) } },
      o.n ? h("span", { className: "n", "aria-hidden": "true" }, String(o.n)) : null, h("span", {}, o.n ? h("span", { className: "vh" }, `${o.n}. `) : null, o.label));

  #options(card      , list = false)                     {
    if (!card.options.length) return null;
    const n = card.options.filter((o) => o.n), rest = card.options.filter((o) => !o.n);
    return h("div", { className: list ? "options list" : "options" }, h("div", { className: "row" }, n.map((o) => this.#button(o))), h("div", { className: "row" }, rest.map((o) => this.#button(o, "quiet"))));
  }

  #canHear = (v      ) => v.facts.conn === "ready" && (v.transport === "mock" || v.transport === "webrtc");

  #cardView(card      , v      )              {
    const find = (id        ) => v.lines.find((l) => l.id === id);
    /** `foot` stays in view: the words that will be spoken, saved or used, right above the buttons that do it. */
    const box = (kind        , body                 , ...foot                 ) => h("section", { className: `card ${kind}`, "data-card": kind }, card.kicker && !this.#recorded ? h("p", { className: "kicker" }, card.kicker) : null, h("div", { className: "body" }, ...body), h("div", { className: "foot" }, ...foot));
    switch (card.kind) {
      case "held": {
        const all = card.lineIds.map(find).filter((l)            => !!l);
        const shown = card.showAll ? all : all.slice(-3);
        return box("held", [h("h2", {}, icon("bubble"), card.away ? "Said while you were looking away" : "Just said"),
          h("ul", {}, shown.map((l) => h("li", {}, h("p", { className: "big" }, `"${l.text}"`), h("p", { className: "small" }, `${who(l)}, ${time(l.at)}`)))),
          card.hint ? h("p", { className: "hint" }, card.hint) : null], this.#options(card));
      }
      case "act": {
        const that = card.that && find(card.that.lineId), open = card.will.find((w) => w.status === "confirm"), rest = card.will.filter((w) => w !== open);
        // One sentence can answer two lines: then each part says which one it belongs to.
        const split = new Set(card.will.flatMap((w) => w.about ?? [])).size > 1;
        const other = that && card.that .canChange && !v.facts.speaking ? h("button", { type: "button", className: "quiet", "data-key": "that", on: { click: () => this.#c.changeThat() } }, "Not this one") : null;
        const about = (w      ) => { const l = split && w.about ? find(w.about) : undefined; return l ? h("p", { className: "small about" }, h("span", {}, `Answers: "${l.text}"`), l === that ? other : null) : null; };
        const saying = v.facts.speaking;
        return box("act", [
          h("div", { className: rest.length ? "two" : "" },
            h("div", {}, h("h2", {}, "I read"), h("p", { className: "big" }, card.readText), card.clip ? ownVideo(card.clip, (id) => this.#c.clip(id), { autoplay: false, label: this.#signer?.frame ?? "Your signing", above: this.#signer?.short }) : null),
            rest.length ? h("div", {}, h("h2", {}, open ? "Already done" : "What happened"), h("ul", { className: "will" }, rest.map((w) => this.#will(w, v, about(w))))) : null),
          that && !split ? h("p", { className: "chip" }, h("span", {}, `You answered: "${that.text}"`), other) : null,
          card.will.some((w) => w.status === "said") ? h("p", { className: "small" }, "Speech can't be taken back. You can say a correction.") : null],
          open?.either ? h("div", { "data-status": "confirm" }, h("h2", {}, open.person ? `Which one should I say to ${open.person}?` : "Which one should I say?"), h("p", {}, whoText(open.either))) :
          open ? h("div", { "data-status": "confirm" }, saying ? h("h2", {}, icon("speaker"), open.label.replace(/^Say/, "Saying").replace(/^Ask/, "Asking").replace(/:$/, " now:")) : h("h2", {}, `I will ${open.label[0].toLowerCase()}${open.label.slice(1)}`), h("p", { className: "big" }, `"${open.message ?? open.note ?? ""}"`), about(open)) : null, v.facts.speaking ? null : this.#options(card));
      }
      case "choice":
        return box("choice", [h("h2", { className: "big" }, card.title), card.body ? h("p", {}, card.body) : null], card.quote ? h("p", { className: "quote" }, h("span", { className: "small" }, "I read"), ` "${card.quote}"`) : null, this.#options(card, true));
      case "notice":
        return box(`notice ${card.tone}`, [h("h2", { className: "big" }, card.title), card.body ? h("p", {}, card.body) : null, card.steps ? h("ol", { className: "steps" }, card.steps.map((s, i) => h("li", {}, icon((["lock", "camera", "spin"]         )[i] ?? "check"), h("span", {}, `${i + 1}. ${s}`)))) : null], this.#options(card));
      case "playback": {
        const l = find(card.lineId);
        if (!l) return box("notice", [h("h2", { className: "big" }, "This note was deleted")], this.#options(card));
        return box("playback", [card.query ? h("p", { className: "small" }, `You asked: "${card.query}"`) : null,
          h("div", { className: card.clip ? "two" : "" }, card.clip ? ownVideo(card.clip, (id) => this.#c.clip(id), { autoplay: true, label: this.#signer?.frame ?? "Your own signing, from this note", above: this.#signer?.frame }) : null,
            h("div", {}, h("h2", {}, icon(l.kind === "said" ? "bubble" : "hand"), l.kind === "said" ? who(l) : l.use === "message" ? "You had me say" : "Your note"), h("p", { className: "big" }, `"${l.keep ?? l.text}"`), h("p", { className: "small" }, time(l.at)),
              l.use === "note" && !card.clip ? h("p", { className: "small" }, "There is no video with this note.") : null)),
          card.footnote ? h("p", { className: "hint" }, card.footnote) : null], this.#options(card));
      }
      case "nothing": {
        const near = card.options.filter((o) => o.n).length > (card.clip ? 1 : 0), l = card.lineId ? find(card.lineId) : undefined;
        return box("nothing", [h("h2", { className: "big" }, card.empty ? "Nothing is kept here yet" : "I can't find it"), h("p", { className: "small" }, `You asked: "${card.query}"`),
          l && card.clip ? h("div", { className: "two" }, ownVideo(card.clip, (id) => this.#c.clip(id), { autoplay: true, label: this.#signer?.frame ?? "Your own signing, from this note", above: this.#signer?.frame }),
            h("div", {}, h("h2", {}, icon("hand"), card.newest ? "Your newest note" : "The closest note I have"), h("p", { className: "big" }, `"${l.keep ?? l.text}"`), h("p", { className: "small" }, time(l.at)))) : null,
          near ? h("p", {}, l && card.clip ? "Or one of these:" : card.newest ? "Your newest notes:" : "The closest lines I have:") : null], this.#options(card, true));
      }
      case "framing":
        return box("framing", [h("h2", { className: "big" }, FRAMING_TEXT[card.framing])], this.#options(card));
      case "type": {
        const input = h("input", { type: "text", id: "typed", maxlength: 200, autocomplete: "off", value: card.value, "data-key": "typed" });
        return box("type", [h("form", { on: { submit: (e) => { e.preventDefault(); void this.#c.submitTyped(input.value); } } },
          h("label", { className: "big", for: "typed" }, card.title), card.quote ? h("p", { className: "small" }, card.quote) : null, h("div", { className: "row" }, input, h("button", { type: "submit", className: "primary" }, "OK")))], this.#options(card, true));
      }
    }
  }
  #will(w      , v      , about             )              {
    const word                                 = { done: "Done", confirm: "Waiting for you", said: "Said", not_said: w.note ? "Not saved" : "Not said", undone: "Undone", failed: "Not done", unclear: "Unclear" };
    return h("li", { "data-status": w.status }, icon(WILL_ICON[w.status]),
      h("div", {}, h("p", { className: "small" }, w.message && w.status === "said" ? w.label.replace(/^Say/, "Said").replace(/^Ask/, "Asked") : w.message || (w.note && w.status !== "done") ? `${word[w.status]}. ${w.label}` : word[w.status]), h("p", { className: "big" }, w.message ? `"${w.message}"` : w.note && w.status !== "done" ? `"${w.note}"` : w.label), about, h("div", { className: "row" },
      w.fixable && !v.facts.speaking && w.status !== "undone" && w.status !== "confirm" && w.status !== "not_said" ? h("button", { type: "button", className: "quiet", "data-key": `fix-${w.id}`, on: { click: () => this.#c.fix(w.id) } }, "Fix this part") : null,
      w.undoId ? h("button", { type: "button", "data-key": `undo-${w.undoId}`, on: { click: () => this.#c.undoLast(w.undoId) } }, "Undo") : null)));
  }

  // ---- everything else ----

  #renderHeard(v      ) {
    const x = v.heard, line = x?.lineId ? v.lines.find((l) => l.id === x.lineId) : undefined;
    const doubled = v.card?.kind === "held" && !!line && v.card.lineIds.includes(line.id);
    // For the person who speaks: the one they talk to is not looking. It asks the speaker to adapt, not the signer.
    const away = v.facts.camera && !v.facts.facing && v.facts.turn === "none";
    this.#heardRegion.render(x && !doubled ? JSON.stringify([x, away, v.holdAway]) : "", () => (x && !doubled ? [
      away ? h("p", { className: "big", id: "speaker-tip" }, v.holdAway ? "Not looking yet. Your words are held here." : "Not looking yet. Get their attention, or wait.") : null,
      h("p", { className: "small" }, line ? who(line) : "Someone is speaking"), h("p", { className: "live" }, x.text)] : []));
  }
  #renderIdle(v      ) {
    const show = !v.card && !v.heard && v.facts.turn !== "signing" && v.facts.turn !== "reading" && !v.facts.speaking;
    const tip = !v.facts.camera ? "Type, or turn the camera on to sign." : v.facts.conn === "ready" ? "Raise a hand and sign, or press Sign." : "";
    this.#idleRegion.render(show ? `${time(v.now)}|${tip}|${v.household.list.map((i) => i.text).join()}` : "", () => (show ? [
      h("p", { className: "clock" }, time(v.now)),
      tip ? h("p", {}, tip) : null,
      h("div", { className: "tiles", inert: this.#recorded },
        h("button", { type: "button", "data-key": "tile-list", on: { click: () => this.#toggle("list") } }, h("span", { className: "small" }, "List"), h("span", {}, v.household.list.length ? `${v.household.list.slice(0, 4).map((i) => i.text).join(", ")}${v.household.list.length > 4 ? ", and more" : ""}` : "Empty"))),
    ] : []));
  }

  #renderBands(v      ) {
    const ending = v.leaseRemainingMs !== null && v.leaseRemainingMs < 45_000 && v.facts.conn === "ready", clips = v.transport === "clip";
    const dana = v.captions.dana, slow = v.serviceSlow && v.facts.conn === "ready";
    this.#bandRegion.render([v.captions.on, ending, clips, !!dana, slow].join(), () => [slow && h("div", { className: "band", role: "region", "aria-label": "Slow service" },
      h("span", {}, "Sign-Speak is answering slowly right now. It is not your signing. You can wait, type, or watch the recorded session from the first page.")),
    dana && h("div", { className: "band captions", role: "region", "aria-label": "Captions" }, h("span", {}, "Captions on for Dana only. Your microphone is off. ", this.#left)),
    clips && h("div", { className: "band", role: "region", "aria-label": "Short clip mode" },
      h("span", {}, this.#mock ? "Short clips, slower. Simulated: your clip stays here." : `${v.full ? "All live places are in use. " : ""}Short clips, slower. Each clip is sent after you finish signing, with a few seconds from before it.`),
      h("button", { type: "button", "data-key": "live", on: { click: () => void this.#c.connect() } }, "Try to go live")),
    ending && h("div", { className: "band", role: "region", "aria-label": "Live time" },
      h("span", {}, "This live turn ends soon."),
      h("button", { type: "button", "data-key": "more", on: { click: () => void this.#c.keepGoing() } }, "Keep going")),
    ...(v.captions.on ? [h("div", { className: "band captions", role: "region", "aria-label": "Captions" },
      h("span", {}, "Captions on. This room is being transcribed. ", this.#left),
      h("button", { type: "button", "data-key": "cap-more", on: { click: () => this.#c.extendCaptions() } }, "Keep on"),
      h("button", { type: "button", "data-key": "cap-off", on: { click: () => this.#c.captionsOff() } }, "Turn off"))] : [])]);
    setText(this.#left, dana ? (dana.remainingMs === null ? "Until she has finished." : clockText(dana.remainingMs)) : clockText(v.captions.remainingMs));
  }

  #renderLog(v      ) {
    const changed = this.#logRegion.render(JSON.stringify([v.lines.map((l) => [l.id, l.note, l.clipId]), v.heldIds, v.undoable]), () =>
      v.lines.length ? v.lines.flatMap((l) => [
        h("li", { "data-kind": l.kind, className: v.heldIds.includes(l.id) ? "held" : "" }, icon(l.kind === "said" ? "bubble" : "hand"),
          h("div", {}, h("p", { className: "small" }, `${who(l)}, ${time(l.at)}${v.heldIds.includes(l.id) ? ". Said while you were looking away" : ""}`), h("p", {}, l.text), l.note ? h("p", { className: "small" }, l.note) : null,
            l.clipId ? h("button", { type: "button", className: "play", "data-key": `play-${l.id}`, "aria-label": `Play my signing: ${l.keep ?? l.text}`, on: { click: () => this.#c.playLine(l.id) } }, icon("play"), h("span", {}, "Play my signing")) : null,
            v.undoable.filter((u) => u.lineId === l.id).slice(0, 1).map((u) => h("button", { type: "button", className: "quiet", "data-key": `log-undo-${u.id}`, on: { click: () => this.#c.undoLast(u.id) } }, "Undo")))),
      ]) : [h("li", { className: "small" }, "Nothing said or signed yet.")]);
    if (changed && !this.#recorded) this.#log.scrollTop = this.#log.scrollHeight;
    this.#holdRegion.render([v.holdAway, v.facts.camera, v.heldIds.length].join(), () => [
      h("button", { type: "button", role: "switch", "aria-checked": String(v.holdAway), "data-key": "hold-away", disabled: !v.facts.camera && !v.holdAway, title: "Uses the direction of your face, on this device only", on: { click: () => this.#c.setHoldAway(!v.holdAway) } }, h("span", { className: "knob", "aria-hidden": "true" }), h("span", {}, "Hold what is said while I look away"), h("strong", {}, v.holdAway ? "On" : "Off")),
      v.heldIds.length ? h("button", { type: "button", "data-key": "held", on: { click: () => this.#c.openHeld() } }, `Show what waits (${v.heldIds.length})`) : null]);
    this.#eraseRegion.render(String(!!v.lines.length), () => [h("button", { type: "button", className: "quiet", "data-key": "erase-log", disabled: !v.lines.length, on: { click: () => void this.#c.eraseLog() } }, icon("trash"), h("span", {}, "Erase house log"))]);
    // After the boxes around the list have their size: they decide where its top edge falls.
    if (this.#recorded && (changed || this.#log.clientHeight !== this.#logHeight)) this.#clearEdge();
  }
  /**
   * A recording moves its log by itself, so the reader should not meet the lower half of a line at the top: the list ends with the newest
   * row, and a line of writing or a button of which less than half would show under the top edge goes out of sight, with that much room
   * below the newest row. What could be read stays where it was: nothing of an older row is given up to make the list start with a whole row.
   */
  #clearEdge() {
    const log = this.#log;
    log.style.paddingBottom = ""; log.scrollTop = log.scrollHeight;
    this.#logHeight = log.clientHeight;
    const edge = log.getBoundingClientRect().top;
    let to = edge, end = edge;
    for (const e of log.querySelectorAll("p, button")) {
      const r = e.getBoundingClientRect(), line = (e.tagName === "P" && parseFloat(getComputedStyle(e).lineHeight)) || r.height, into = (to - r.top) % line;
      end = r.bottom;
      // The edge is inside this one, past the middle of a line of it (a button is one line).
      if (to - r.top > 1 && r.bottom > to + 1 && into > line / 2) to = Math.min(r.bottom, to - into + line);
    }
    const by = Math.ceil(to - edge);
    // Never the end of the newest row: that stays in view, as before.
    if (by > 0 && to < end - 1) { log.style.paddingBottom = `${(parseFloat(getComputedStyle(log).paddingBottom) || 0) + by}px`; log.scrollTop += by; }
  }

  #renderStrip(v      ) {
    const turn = v.facts.turn === "signing" || v.facts.turn === "starting";
    const timers = v.household.timers, list = v.household.list;
    const b = (key        , label        , fn            , o                          = {}) => h("button", { type: "button", "data-key": key, on: { click: fn }, ...o }, label);
    const more = ["timer", "list", "more"].includes(this.#open ?? "");
    this.#stripRegion.render(JSON.stringify([turn, this.#canHear(v), v.facts.camera, v.facts.conn, v.facts.speaking, v.captions.on, !!v.captions.dana, more]), () => [
      v.facts.conn === "idle" || v.facts.conn === "trouble" ? b("connect", "Go live", () => void this.#c.connect(), { className: "primary" }) :
      b("sign", turn ? "I'm done signing" : "Sign", () => this.#c.toggleTurn(), { className: "primary", disabled: !(v.facts.conn === "ready" && v.facts.camera && !v.facts.speaking) }),
      b("type", "Type", () => this.#c.openTyping()),
      b("note", "Leave a note", () => this.#c.leaveNote(), { disabled: turn || v.facts.speaking }),
      b("camera", v.facts.camera ? "Camera on" : "Camera off", () => void this.#c.setCamera(!v.facts.camera), { "aria-pressed": String(v.facts.camera) }),
      b("captions", v.captions.on ? "Captions on" : v.captions.dana ? "Captions: Dana" : "Captions off", () => this.#c.toggleCaptions(), { "aria-pressed": String(v.captions.on), disabled: v.facts.conn !== "ready" }),
      b("more", more ? "Close" : "More", () => this.#toggle(more ? this.#open  : "more"), { "aria-expanded": String(more), "aria-controls": "panel" }),
    ]);
    const menu = () => h("section", { "aria-label": "More", className: "menu" },
      b("timer", `Timer (${timers.length})`, () => this.#toggle("timer"), { "aria-expanded": String(this.#open === "timer"), "aria-controls": "panel" }),
      b("list", `List (${list.length})`, () => this.#toggle("list"), { "aria-expanded": String(this.#open === "list"), "aria-controls": "panel" }),
      b("dana", "Dana (simulated)", () => this.#c.hearDana(), { disabled: !this.#canHear(v) || turn || v.facts.speaking }),
      b("tour", "Tour", () => { this.#open = null; this.#c.startTour(); }, { disabled: v.facts.conn !== "ready" || turn || v.facts.speaking }),
      b("keys", this.shortcuts ? "Keys on" : "Keys off", () => { this.shortcuts = !this.shortcuts; if (this.#view) this.render(this.#view); }, { "aria-pressed": String(this.shortcuts), title: "Space to sign, 1 2 3 to choose, Esc to close" }),
      this.#onZoom ? b("zoom", this.#zoomed ? "Zoom in on" : "Zoom in off", () => { this.#zoomed = !this.#zoomed; this.#onZoom (this.#zoomed); this.render(this.#view ); }, { "aria-pressed": String(this.#zoomed), title: "For signing from far away, when the page does not zoom in by itself" }) : null,
      b("fingers", v.fingers ? "Finger numbers on" : "Finger numbers off", () => this.#c.setFingers(!v.fingers), { "aria-pressed": String(v.fingers), title: "Hold up 1, 2 or 3 fingers to choose a numbered answer" }),
      b("erase", "Erase all and leave", () => this.#c.askErase()));
    this.#panelRegion.render(JSON.stringify([this.#open, this.#open === "timer" ? timers.map((t) => [t.id, t.label]) : this.#open === "list" ? list : [timers.length, list.length, turn, this.#canHear(v), v.facts.speaking, v.facts.conn, this.shortcuts, v.fingers, this.#zoomed]]), () => (this.#open === "more" ? [menu()] : this.#open === "timer" ? [this.#timerPanel(v)] : this.#open === "list" ? [this.#listPanel(v)] : []));
    for (const t of timers) { const el = this.#timerText.get(t.id); if (el) setText(el, clockText(t.endsAt - v.now)); }
  }
  #toggle(p                           ) { this.#open = this.#open === p ? null : p; if (this.#view) this.render(this.#view); }

  #timerPanel(v      ) {
    this.#timerText.clear();
    const minutes = h("input", { type: "number", min: 1, max: 600, value: 10, id: "minutes", "data-key": "minutes" });
    return h("section", { "aria-label": "Timers" },
      h("ul", {}, v.household.timers.map((t) => { const left = h("strong", {}, clockText(t.endsAt - v.now)); this.#timerText.set(t.id, left); return h("li", {}, left, h("span", {}, t.label || formatDuration(t.durationMs)), h("button", { type: "button", "aria-label": `Cancel timer ${t.label || formatDuration(t.durationMs)}`, on: { click: () => this.#c.cancelTimer(t.id) } }, "Cancel")); })),
      h("form", { className: "row", on: { submit: (e) => { e.preventDefault(); const m = Number(minutes.value); if (m > 0 && m <= 600) this.#c.addTimer(m * 60_000); } } }, h("label", { for: "minutes" }, "Minutes"), minutes, h("button", { type: "submit" }, "Start timer")));
  }
  #listPanel(v      ) {
    const item = h("input", { type: "text", maxlength: 60, id: "item", autocomplete: "off", "data-key": "item" });
    return h("section", { "aria-label": "List" },
      h("ul", {}, v.household.list.map((i) => h("li", {}, h("span", {}, i.text), h("button", { type: "button", "aria-label": `Remove ${i.text}`, on: { click: () => this.#c.removeListItem(i.text) } }, "Remove")))),
      h("form", { className: "row", on: { submit: (e) => { e.preventDefault(); if (item.value.trim()) this.#c.addListItem(item.value); } } }, h("label", { for: "item" }, "New item"), item, h("button", { type: "submit" }, "Add")));
  }
}
