import test from "node:test";
import assert from "node:assert/strict";
import { buildSettlement, EXACT_SETTLEMENT_LIMIT } from "../js/settlement.js";

function assertSettles(entries, transfers) {
  const remaining = new Map(entries.map((entry) => [entry.memberId, entry.balanceMinor]));
  for (const transfer of transfers) {
    assert.ok(Number.isSafeInteger(transfer.amountMinor) && transfer.amountMinor > 0);
    assert.ok(remaining.get(transfer.from) < 0, "only debtors pay");
    assert.ok(remaining.get(transfer.to) > 0, "only creditors receive");
    remaining.set(transfer.from, remaining.get(transfer.from) + transfer.amountMinor);
    remaining.set(transfer.to, remaining.get(transfer.to) - transfer.amountMinor);
  }
  assert.ok([...remaining.values()].every((balance) => balance === 0));
}

test("exact settlement beats a greedy ordering that needs four transfers", () => {
  const entries = [
    { memberId: "d1", balanceMinor: -400 },
    { memberId: "d2", balanceMinor: -300 },
    { memberId: "d3", balanceMinor: -200 },
    { memberId: "c1", balanceMinor: 200 },
    { memberId: "c2", balanceMinor: 300 },
    { memberId: "c3", balanceMinor: 400 },
  ];
  const result = buildSettlement(entries);
  assert.equal(result.isOptimal, true);
  assert.equal(result.transfers.length, 3);
  assertSettles(entries, result.transfers);
});

test("settlement handles one debtor, one creditor, and an all settled group", () => {
  const pair = [{ memberId: "a", balanceMinor: -999 }, { memberId: "b", balanceMinor: 999 }];
  const result = buildSettlement(pair);
  assert.deepEqual(result.transfers, [{ from: "a", to: "b", amountMinor: 999 }]);
  assertSettles(pair, result.transfers);
  assert.deepEqual(buildSettlement([]).transfers, []);
  assert.deepEqual(buildSettlement([{ memberId: "a", balanceMinor: 0 }]).transfers, []);
});

test("exact solver supports the documented participant limit", () => {
  const entries = [
    ...Array.from({ length: 7 }, (_, index) => ({ memberId: `d${index}`, balanceMinor: -(index + 1) })),
    ...Array.from({ length: 7 }, (_, index) => ({ memberId: `c${index}`, balanceMinor: index + 1 })),
  ];
  const result = buildSettlement(entries);
  assert.equal(result.isOptimal, true);
  assert.equal(result.transfers.length, 7);
  assertSettles(entries, result.transfers);
});

test("large groups get a valid, explicitly non optimal fallback", () => {
  const entries = Array.from({ length: EXACT_SETTLEMENT_LIMIT + 2 }, (_, index) => ({
    memberId: `person-${index}`,
    balanceMinor: index < (EXACT_SETTLEMENT_LIMIT + 2) / 2 ? -100 : 100,
  }));
  const result = buildSettlement(entries);
  assert.equal(result.isOptimal, false);
  assert.equal(result.exactLimit, EXACT_SETTLEMENT_LIMIT);
  assertSettles(entries, result.transfers);
});

test("rejects balances that do not sum to zero", () => {
  assert.throws(() => buildSettlement([{ memberId: "a", balanceMinor: 10 }]), /add up to zero/);
});
