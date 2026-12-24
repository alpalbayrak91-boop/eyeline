import { h } from "./dom.js";

/** A label that stays on screen for as long as it is true. */
export const band = (kind        , title        , text        , action                       )              =>
  h("div", { className: `band ${kind}`, role: "region", "aria-label": title }, h("strong", {}, title), h("span", {}, text), action ? h("button", { type: "button", on: { click: action[1] } }, action[0]) : null);
