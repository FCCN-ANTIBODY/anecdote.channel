// THE MEET AS ONE RUNTIME PRIMITIVE (anecdote.channel#107).

import { greeting as makeGreeting, meetOffer, receiveMeet, exchangeReceipt, transcriptIds } from "./meet.mjs";
import { packGreeting, unpackGreeting, packMeetOffer, meetFrames, unpackMeetOffer } from "./meet-carrier.mjs";
import { carrierSession, fountainTransfer } from "./carrier.mjs";

// Open a meet. `hold` = { satchel, quells }; `greeting` = { pins, scopes } (meet.greeting()).
export async function openMeet({ hold = { satchel: [], quells: [] }, greeting = makeGreeting(), identity,
                                 receiveOpts = {}, ts = new Date().toISOString(), blockSize = 256 } = {}) {
  if (!identity) throw new Error("meet-session: an identity is required to sign the meet");

  const helloEnv = await packGreeting(greeting, identity);
  const helloStream = await fountainTransfer(helloEnv, { blockSize });
  let helloCursor = 0;

  const helloCatch = carrierSession({});
  const tradeCatch = carrierSession({});
  let helloDone = false, tradeDone = false;
  let myOffer = null, tradeWire = null, outcome = null;

  function phase() { return tradeDone ? "done" : helloDone ? "trade" : "hello"; }

  // What to display this pass. Two async lines make a meet actually converge.
  function show(count = 24) {
    const frames = [];
    if (!tradeDone) { frames.push(...helloStream.frames(count, helloCursor)); helloCursor += count; }
    if (tradeWire) frames.push(...tradeWire.burst(count));
    return frames;
  }

  // Feed a caught frame: peer's hello first (until I have it), then peer's trade.
  async function feed(frameStr) {
    if (!helloDone) {
      const snap = await helloCatch.feed(frameStr);
      if (snap.complete) {
        const res = await helloCatch.result();
        const peerGreeting = (res.ok && unpackGreeting(res.transfers[0] && res.transfers[0].verify)) || makeGreeting();
        myOffer = meetOffer(hold, { pins: greeting.pins || [], peerGreeting });
        tradeWire = await meetFrames(await packMeetOffer(myOffer, identity), { blockSize });
        helloDone = true;
      }
      return { phase: phase() };
    }
    if (!tradeDone) {
      const snap = await tradeCatch.feed(frameStr);
      if (snap.complete) {
        const unpacked = unpackMeetOffer(await tradeCatch.result());
        if (!unpacked.ok) return { phase: phase(), error: unpacked.errors };   // not a trade — stay, keep catching
        const theirOffer = unpacked.offer;
        const after = await receiveMeet(hold, theirOffer, { pins: greeting.pins || [], ...receiveOpts });
        const sent = await transcriptIds(myOffer);
        const received = await transcriptIds(theirOffer);
        const receipt = await exchangeReceipt({ peer: unpacked.by, ts, sent, received }, identity);
        outcome = { hold: { satchel: after.satchel, quells: after.quells }, peer: unpacked.by,
                    transcript: { sent, received }, receipt, diagnostics: after };
        tradeDone = true;
      }
      return { phase: phase() };
    }
    return { phase: "done" };
  }

  return {
    show,
    feed,
    state: () => ({ phase: phase(), done: tradeDone }),
    outcome: () => outcome,   // null until done
  };
}
