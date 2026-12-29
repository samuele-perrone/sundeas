import assert from "node:assert/strict";
import { it } from "node:test";
import { mentioned, parseCommand } from "./telegram-command";

const U = { MSFT: "Microsoft", V: "Visa", COST: "Costco", MCD: "McDonald's", AMD: "AMD" };

it("recognises commands with or without a slash or bot name", () => {
  assert.equal(parseCommand("/dips@sam_signals_bot").kind, "dips");
  assert.equal(parseCommand("Any new buys?").kind, "buys");
  assert.deepEqual(parseCommand("why is AMD a sell?"), { kind: "ask", question: "why is AMD a sell?" });
});

it("finds companies by ticker or name without matching everyday words", () => {
  assert.deepEqual(mentioned("msft?", U), ["MSFT"]);
  assert.deepEqual(mentioned("is microsoft better than McDonald's", U), ["MSFT", "MCD"]);
  assert.deepEqual(mentioned("what does it cost to buy", U), []);
  assert.deepEqual(mentioned("V", U), ["V"]);
});
