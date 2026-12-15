import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { exchangeFor, LSE, marketHoursLine, marketStatus, US } from "./market-hours";

const at = (iso: string) => new Date(iso);

describe("exchangeFor", () => {
  it("reads Trading 212 tickers", () => {
    assert.equal(exchangeFor("ANT_US_EQ"), US);
    assert.equal(exchangeFor("VWRPl_EQ"), LSE);
    assert.equal(exchangeFor("VWRPl"), LSE);
  });
  it("reads manual London suffixes and known ETFs", () => {
    assert.equal(exchangeFor("VWRP.L"), LSE);
    assert.equal(exchangeFor("VWRP.LON"), LSE);
    assert.equal(exchangeFor("VAGP"), LSE); // catalog ETF
    assert.equal(exchangeFor("VT"), US);
  });
  it("doesn't guess for unknown bare tickers", () => {
    assert.equal(exchangeFor("BARC"), null);
    assert.equal(exchangeFor("AAPL"), null);
  });
});

describe("marketStatus (times in UK time)", () => {
  it("London open mid-morning, US not yet open (winter: 14:30 UK)", () => {
    const now = at("2026-12-15T10:00:00Z"); // Tue, GMT
    assert.deepEqual(pick(marketStatus(LSE, now)), { open: true, next: "closes 16:30" });
    assert.deepEqual(pick(marketStatus(US, now)), { open: false, next: "opens 14:30" });
  });

  it("evening: London shut until tomorrow, US open until 21:00 UK", () => {
    const now = at("2026-12-15T20:41:00Z");
    assert.deepEqual(pick(marketStatus(LSE, now)), { open: false, next: "opens tomorrow 08:00" });
    assert.deepEqual(pick(marketStatus(US, now)), { open: true, next: "closes 21:00" });
  });

  it("Friday after the close: next open is Monday", () => {
    const now = at("2026-12-18T17:00:00Z");
    assert.deepEqual(pick(marketStatus(LSE, now)), { open: false, next: "opens Mon 08:00" });
  });

  it("Christmas Eve half day, then Christmas + Boxing Day substitute", () => {
    assert.deepEqual(pick(marketStatus(LSE, at("2026-12-24T11:00:00Z"))), { open: true, next: "closes 12:30" });
    // Thu 24 closes 12:30; Fri 25 and Mon 28 are holidays -> Tue 29
    assert.deepEqual(pick(marketStatus(LSE, at("2026-12-24T13:00:00Z"))), { open: false, next: "opens Tue 08:00" });
    // US: 13:00 New York early close = 18:00 UK; Fri 25 closed -> Mon 28
    assert.deepEqual(pick(marketStatus(US, at("2026-12-24T17:00:00Z"))), { open: true, next: "closes 18:00" });
    assert.deepEqual(pick(marketStatus(US, at("2026-12-24T18:30:00Z"))), { open: false, next: "opens Mon 14:30" });
  });

  it("New Year's Day closes both", () => {
    const now = at("2027-01-01T12:00:00Z"); // Friday
    assert.deepEqual(pick(marketStatus(LSE, now)), { open: false, next: "opens Mon 08:00" });
    assert.deepEqual(pick(marketStatus(US, now)), { open: false, next: "opens Mon 14:30" });
  });

  it("handles the weeks when US and UK clocks change on different dates", () => {
    // 15 Mar 2027: US already on summer time, UK not yet -> US opens 13:30 UK
    assert.deepEqual(pick(marketStatus(US, at("2027-03-15T10:00:00Z"))), { open: false, next: "opens 13:30" });
    // 1 Apr 2027: both on summer time -> back to 14:30 UK; London opens 08:00 BST (07:00 UTC)
    assert.deepEqual(pick(marketStatus(US, at("2027-04-01T10:00:00Z"))), { open: false, next: "opens 14:30" });
    assert.deepEqual(pick(marketStatus(LSE, at("2027-04-01T06:30:00Z"))), { open: false, next: "opens 08:00" });
    assert.deepEqual(pick(marketStatus(LSE, at("2027-04-01T07:05:00Z"))), { open: true, next: "closes 16:30" });
  });

  it("is open exactly at the open and closed exactly at the close", () => {
    assert.equal(marketStatus(LSE, at("2026-12-15T08:00:00Z")).open, true);
    assert.equal(marketStatus(LSE, at("2026-12-15T16:30:00Z")).open, false);
  });
});

describe("marketHoursLine", () => {
  it("formats the line shown on the dashboard and in the email", () => {
    const now = at("2026-12-15T10:00:00Z");
    assert.equal(marketHoursLine("VWRPl_EQ", now), "London Stock Exchange · Open now · closes 16:30");
    assert.equal(marketHoursLine("ANT_US_EQ", now), "US market · Closed · opens 14:30");
    assert.equal(marketHoursLine("BARC", now), null);
  });
});

function pick(s: { open: boolean; next: string }) {
  return { open: s.open, next: s.next };
}
