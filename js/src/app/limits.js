/**
 * Why our server gives no live time, in words for the person at the screen: what happened, that it is not their
 * doing, and when it works again. `reason` comes with the refusal (server/README.md). Null: no words of our own for it.
 */
                                                                                                                                                                                                     

/** Days are counted in UTC, so this says when that is here. */
export function freshAt(now        , zone         )         {
  const at = new Date((Math.floor(now / 86_400_000) + 1) * 86_400_000);
  return `at midnight UTC, ${at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", ...(zone ? { timeZone: zone } : {}) })} here`;
}
export function limitNotice(reason               , o                                                                                                                                          )                     {
  const later = `Try again tomorrow: the count starts anew ${freshAt(o.now)}.`, what = o.clips ? "short clips" : "live time";
  switch (reason) {
    // The budget may be spent, or we closed it by hand: the server gives one reason for both.
    case "budget_used_up": return o.invited
      ? { title: "There is no live time for invitations right now", body: "It may open again later. That is not your doing." }
      : { title: "Live time is used up", body: "We pay for a fixed amount of live time, and everyone with a code like yours shares it. It is used up now. That is not your doing." };
    case "daily_pool": return { title: "Today's live time for invitations is used up", body: `Everyone who came with an invitation link shares a part of our live time each day. That is not your doing. ${later}` };
    case "daily_limit": case "daily_sessions": return o.invited
      ? { title: `No ${what} left today with the codes I tried`, body: `Many people share this invitation. Open the invitation link again to try others, or come back tomorrow: the count starts anew ${freshAt(o.now)}.`, clips: !o.clips, again: o.clips }
      : { title: `This code has used its ${what} for today`, body: `${later} If you came with a community's invitation link, open it again: it may still have time.`, clips: !o.clips, again: o.clips };
    case "daily_visitor": return { title: `You have used your ${what} for today`, body: `Everyone on your internet connection counts together. ${later}`, clips: !o.clips, again: o.clips };
    case "live_closed": return { title: "Live use is paused right now", body: `We paused it for everyone${o.invited ? " who came with an invitation link" : ""}. It is not your doing. Please try again later.` };
    case "counter_unseen": return { title: "Live use is paused for a moment", body: "Our server can't check how much live time is left. Try again in a few minutes.", clips: true, again: true };
    case "hang_up_pending": return { title: "A live place is still being freed", body: "Try again in a minute.", clips: true, again: true };
    default: return null;
  }
}

/** After "Keep going" was refused: why, and what comes after this turn. */
export function notLonger(reason               , now        )         {
  const saved = "Everything you saved stays.";
  switch (reason) {
    case "others_waiting": return `Somebody is waiting for a live place. ${saved} You can connect again after this turn ends.`;
    case "daily_limit": case "daily_visitor": case "daily_pool": return `The live time for today is used up after this turn. ${saved} It starts anew ${freshAt(now)}.`;
    case "budget_used_up": case "live_closed": return `There is no more live time after this turn. ${saved} You can go on typing.`;
    default: return `${saved} You can connect again after it ends.`;
  }
}
