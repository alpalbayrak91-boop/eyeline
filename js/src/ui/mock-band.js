                                                       
                                                      
import { MOCK_UTTERANCES } from "../channel/script.js";
import { h } from "./dom.js";

/** Always visible in mock mode and cannot be closed. Also lets a visitor pick what the simulation "reads". */
export function mockBand(c            , channel                          , onLook                                              )              {
  const say = h("select", { id: "mock-say", on: { change: () => { if (say.value !== "script") channel()?.setNext(say.value); } } },
    h("option", { value: "script" }, "in order"), MOCK_UTTERANCES.map((u) => h("option", { value: u.text }, u.text || "(nothing readable)")));
  const look = h("select", { id: "mock-look", on: { change: () => onLook(look.value            ) } },
    h("option", { value: "camera" }, "follow the camera"), h("option", { value: "facing" }, "facing the screen"), h("option", { value: "away" }, "looking away"));
  return h("div", { className: "band mock", role: "region", "aria-label": "Simulation" },
    h("strong", {}, "Simulated recognition. Not a live result."),
    h("label", { for: "mock-say" }, "Next signing reads as"), say,
    h("label", { for: "mock-look" }, "Head direction"), look);
}
